// Servidor de licencias de la app (Cloudflare Worker + D1).
//
// Rutas que usa la app (sin usuario ni contraseña: la academia se identifica con su código al
// activar y después con su id + el id de la computadora, que es un uuid al azar):
//   POST /v1/activate   { code, deviceId, deviceName, appVersion } → { token }
//   POST /v1/refresh    { academyId, deviceId, appVersion }        → { token }
//   POST /v1/release    { academyId, deviceId }                    → { ok }
//   POST /v1/checkout   { academyId, deviceId, email? }            → { url }  (Mercado Pago; sin email guardado → 409 needsEmail)
// Mercado Pago:
//   POST /v1/mercadopago   notificaciones (webhook)
//   GET  /gracias          adonde vuelve la academia después de pagar
// Panel (encabezado Authorization: Bearer <ADMIN_TOKEN>):
//   GET    /admin/academies            (sin las dadas de baja; ?archived=only | all)
//   POST   /admin/academies            { name, phone?, rut?, email?, plan?, price?, streak? (false = precio fijo, sin racha), maxDevices?, billing?, trialDays?, force? }
//                                        (si ya hay una con el mismo celular, RUT o nombre, responde 409: ¿ya tuvo la prueba?)
//   GET    /admin/academies/:id
//   PATCH  /admin/academies/:id        { name?, phone?, rut?, email?, plan?, price?, streak?, maxDevices?, billing?, paidUntil?, suspended?, newCode?,
//                                        resetStreak?, registerPayment?: { months?, date?, amount?, note?, requestId? },  (pago por transferencia)
//                                        modules?: { accounting: false, … } | null, updates?: { paused?, channel? }, notes?, archived?, test? }
//                                        (test: de prueba; no cuenta en summary, payments ni events, salvo con ?test=include o ?academy=)
//   GET    /admin/academies/:id/payments
//   DELETE /admin/academies/:id/payments/:paymentId   anula un pago cargado a mano (?paidUntil=YYYY-MM-DD para decir cómo queda)
//   POST   /admin/academies/:id/mercadopago/cancel    cancela la suscripción (no tiene vuelta atrás)
//   GET    /admin/payments             ?from= &to= &source= &academy= &limit= &cursor=
//   GET    /admin/events               ?kind= &academy= &limit= &cursor=
//   GET    /admin/summary              ?days= (vencimientos próximos)
//   GET    /admin/config | /admin/modules
//   DELETE /admin/academies/:id/devices/:deviceId
//   POST   /admin/academies/:id/mercadopago   consulta a Mercado Pago la suscripción y sus cobros, y registra los que falten
// Todos los días (cron de wrangler.toml): registra cobros que no llegaron por aviso y pone al día
// el monto de las suscripciones según la racha.
//
// Racha de suscripción: cuantos más meses seguidos pagos, menos cuesta el abono (STREAK_TIERS, ver
// streakPricing en rules.ts). Se pierde si la academia queda suspendida o se suspende a mano.
//
// Los errores van con { error: "mensaje en español" } para que la app los muestre tal cual.

import type { LicensePayload, LicenseStreak } from '../../src/shared/license'
import { licenseModules, normalizeCode } from '../../src/shared/license'
import { MODULE_IDS } from '../../src/shared/types'
import { LEGAL_DOCS, legalDocHtml, TERMS_VERSION } from '../../src/shared/legal'
import { signLicense } from './sign'
import { academyStatus, addDays, config, extendPaidUntil, isUuid, newCode, safeEqual, streakMonths, streakPricing, todayUy, type StreakPayment } from './rules'
import {
  createPreapproval,
  getAuthorizedPayment,
  getPreapproval,
  notificationTarget,
  cancelPreapproval,
  searchAuthorizedPayments,
  updatePreapprovalAmount,
  verifyWebhookSignature,
  type AuthorizedPayment,
  type MpFetch,
  type Preapproval
} from './mercadopago'
import { configView, listEvents, listPayments, modulesView, summary } from './panel'
import { HttpError } from './http'
import type { AcademyRow, DeviceRow, Env, PaymentRow } from './types'

export interface Deps {
  now: () => Date
  /** Para hablar con Mercado Pago (en los tests se reemplaza). */
  fetch: MpFetch
}

const realDeps = (): Deps => ({ now: () => new Date(), fetch: (...a) => fetch(...a) })

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    return handle(req, env, realDeps())
  },
  /** Cron diario: si una racha se perdió (o subió de escalón sin aviso), corrige el monto en Mercado Pago. */
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(dailyJob(env, realDeps()))
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

export async function handle(req: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(req.url)
  try {
    const route = `${req.method} ${url.pathname.replace(/\/+$/, '') || '/'}`
    if (route === 'POST /v1/activate') return json(await activate(env, deps, await body(req)))
    if (route === 'POST /v1/refresh') return json(await refresh(env, deps, await body(req)))
    if (route === 'POST /v1/release') return json(await release(env, deps, await body(req)))
    if (route === 'POST /v1/checkout') return json(await checkout(env, deps, await body(req)))
    if (route === 'POST /v1/terms') return json(await acceptTerms(env, deps, await body(req)))
    if (route === 'GET /terminos' || route === 'GET /privacidad') return htmlPage(legalDocHtml(LEGAL_DOCS[route === 'GET /terminos' ? 'terminos' : 'privacidad']))
    if (route === 'POST /v1/mercadopago') return json(await mercadoPagoWebhook(req, url, env, deps))
    if (route === 'GET /gracias') return thanksPage()
    if (url.pathname.startsWith('/admin/')) {
      requireAdmin(req, env)
      return json(await admin(req, url, env, deps))
    }
    if (route === 'GET /') return json({ ok: true })
    throw new HttpError(404, 'No existe.')
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status)
    console.error(e)
    return json({ error: 'Error del servidor de licencias. Probá de nuevo en un rato.' }, 500)
  }
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json()
    if (b && typeof b === 'object' && !Array.isArray(b)) return b as Record<string, unknown>
  } catch {
    /* cae abajo */
  }
  throw new HttpError(400, 'Pedido inválido.')
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const digits = (v: unknown, max = 20) => str(v, 60).replace(/\D/g, '').slice(0, max)
/** Celular para comparar: los últimos 8 dígitos (099 123 456, 59899123456 y 99123456 son el mismo). */
const phoneKey = (phone: string) => (phone.length >= 8 ? phone.slice(-8) : phone)
/** Nombre para comparar: sin mayúsculas, tildes ni espacios de más. */
const nameKey = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Academias ya dadas de alta con el mismo celular, RUT o nombre (para no dar dos veces la prueba). */
async function sameAcademy(env: Env, c: { name: string; phone: string; rut: string }): Promise<{ id: string; name: string; createdAt: string; match: string }[]> {
  const rows = (await env.DB.prepare('SELECT id, name, phone, rut, created_at FROM academies').all<Pick<AcademyRow, 'id' | 'name' | 'phone' | 'rut' | 'created_at'>>()).results
  const out: { id: string; name: string; createdAt: string; match: string }[] = []
  for (const r of rows) {
    const match =
      c.phone && r.phone && phoneKey(c.phone) === phoneKey(r.phone)
        ? 'el mismo celular'
        : c.rut && r.rut && c.rut === r.rut
          ? 'el mismo RUT'
          : nameKey(c.name) === nameKey(r.name)
            ? 'el mismo nombre'
            : null
    if (match) out.push({ id: r.id, name: r.name, createdAt: r.created_at.slice(0, 10), match })
  }
  return out
}

// ---------------- Base ----------------

const getAcademy = (env: Env, id: string) => env.DB.prepare('SELECT * FROM academies WHERE id = ?').bind(id).first<AcademyRow>()
const getDevice = (env: Env, academyId: string, deviceId: string) =>
  env.DB.prepare('SELECT * FROM devices WHERE academy_id = ? AND device_id = ?').bind(academyId, deviceId).first<DeviceRow>()

function logEvent(env: Env, deps: Deps, academyId: string, kind: string, detail = '') {
  return env.DB.prepare('INSERT INTO events (academy_id, kind, detail, at) VALUES (?, ?, ?, ?)').bind(academyId, kind, detail, deps.now().toISOString()).run()
}

// ---------------- Licencia ----------------

/** Racha y precio del abono de una academia (null si es sin cargo o tiene precio fijo, sin racha). */
async function academyStreak(env: Env, deps: Deps, a: AcademyRow): Promise<LicenseStreak | null> {
  if (a.billing === 'free' || !a.streak_enabled) return null
  const cfg = config(env)
  const st = academyStatus(a, todayUy(deps.now()), cfg.graceDays)
  const payments = (await env.DB.prepare('SELECT payment_date, months, paid_until_after, at FROM payments WHERE academy_id = ?').bind(a.id).all<StreakPayment>()).results
  // suspendida (por no pagar o a mano): la racha se perdió
  const months = st.status === 'suspended' ? 0 : streakMonths(payments, cfg.graceDays, a.streak_from)
  return streakPricing(a.price || cfg.price, months, cfg.streakTiers, cfg.currency)
}

/** Lo que paga por mes: con la racha, o el precio fijo de la academia si no tiene racha. */
async function academyPrice(env: Env, deps: Deps, a: AcademyRow): Promise<number> {
  return (await academyStreak(env, deps, a))?.price ?? (a.price || config(env).price)
}

/** Módulos habilitados de una academia, completos. */
function academyModules(a: AcademyRow) {
  try {
    return licenseModules(a.modules ? JSON.parse(a.modules) : null)
  } catch {
    return licenseModules(null)
  }
}

const academyUpdates = (a: AcademyRow) => ({ paused: Boolean(a.updates_paused), channel: a.update_channel === 'beta' ? ('beta' as const) : ('stable' as const) })

/** Tiene una suscripción de Mercado Pago que todavía puede cobrar. */
const mpAlive = (a: AcademyRow) => Boolean(a.mp_preapproval_id && a.mp_status !== 'cancelled')

async function issue(env: Env, deps: Deps, a: AcademyRow, deviceId: string): Promise<{ token: string }> {
  const cfg = config(env)
  const now = deps.now()
  const st = academyStatus(a, todayUy(now), cfg.graceDays)
  const streak = await academyStreak(env, deps, a)
  const payload: LicensePayload = {
    v: 1,
    academyId: a.id,
    academyName: a.name,
    plan: a.plan,
    status: st.status,
    paidUntil: st.paidUntil,
    graceUntil: st.graceUntil,
    graceDays: cfg.graceDays,
    streak,
    billing: a.billing,
    payerEmail: a.billing === 'mercadopago' && a.email ? a.email : null,
    termsVersion: a.terms_version ?? null,
    termsAcceptedAt: a.terms_accepted_at ?? null,
    modules: academyModules(a),
    updates: academyUpdates(a),
    deviceId,
    issuedAt: now.toISOString(),
    validUntil: new Date(now.getTime() + cfg.offlineDays * 24 * 60 * 60 * 1000).toISOString()
  }
  return { token: await signLicense(payload, env.LICENSE_PRIVATE_KEY) }
}

async function activate(env: Env, deps: Deps, b: Record<string, unknown>) {
  const code = normalizeCode(str(b.code))
  const deviceId = b.deviceId
  if (!code || !isUuid(deviceId)) throw new HttpError(400, 'El código no es válido. Revisalo: tiene 12 letras y números.')
  const a = await env.DB.prepare('SELECT * FROM academies WHERE code = ?').bind(code).first<AcademyRow>()
  if (!a) throw new HttpError(404, 'Ese código no corresponde a ninguna academia. Revisalo o pedí uno nuevo.')
  if (a.archived_at) throw new HttpError(403, 'Esta academia está dada de baja. Escribinos para volver a activarla.')

  const now = deps.now().toISOString()
  const existing = await getDevice(env, a.id, deviceId)
  if (existing) {
    await env.DB.prepare('UPDATE devices SET last_seen = ?, app_version = ? WHERE academy_id = ? AND device_id = ?').bind(now, str(b.appVersion, 40), a.id, deviceId).run()
  } else {
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE academy_id = ?').bind(a.id).first<{ n: number }>()
    if ((count?.n ?? 0) >= a.max_devices) {
      throw new HttpError(
        409,
        `Esta academia ya tiene ${a.max_devices === 1 ? '1 computadora activada' : `${a.max_devices} computadoras activadas`}. ` +
          'Liberá una desde Configuración → Licencia en la otra computadora, o pedí que se libere.'
      )
    }
    await env.DB.prepare('INSERT INTO devices (academy_id, device_id, device_name, app_version, activated_at, last_seen) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(a.id, deviceId, str(b.deviceName, 80), str(b.appVersion, 40), now, now)
      .run()
    await logEvent(env, deps, a.id, 'activate', `${str(b.deviceName, 80)} (${deviceId})`)
  }
  // la app nueva manda la versión de los términos que se aceptó al activar (las viejas no mandan nada)
  if (b.termsVersion === TERMS_VERSION) return issue(env, deps, await recordTerms(env, deps, a, deviceId), deviceId)
  return issue(env, deps, a, deviceId)
}

/** Anota que la academia aceptó los términos y la privacidad vigentes (la prueba: versión, fecha y computadora). */
async function recordTerms(env: Env, deps: Deps, a: AcademyRow, deviceId: string): Promise<AcademyRow> {
  if (a.terms_version === TERMS_VERSION) return a
  const now = deps.now().toISOString()
  await env.DB.prepare('UPDATE academies SET terms_version = ?, terms_accepted_at = ?, updated_at = ? WHERE id = ?').bind(TERMS_VERSION, now, now, a.id).run()
  await logEvent(env, deps, a.id, 'terms', `Aceptó los términos y la privacidad ${TERMS_VERSION} (computadora ${deviceId})`)
  return { ...a, terms_version: TERMS_VERSION, terms_accepted_at: now }
}

/** La app pide aceptar los términos nuevos (o los primeros, en una instalación que ya estaba activada). */
async function acceptTerms(env: Env, deps: Deps, b: Record<string, unknown>) {
  const { a, deviceId } = await known(env, b)
  if (b.version !== TERMS_VERSION) throw new HttpError(409, 'Los términos cambiaron mientras tanto. Actualizá la app y aceptalos de nuevo.')
  return issue(env, deps, await recordTerms(env, deps, a, deviceId), deviceId)
}

/** Academia y computadora que piden algo; si se liberó o no existe, la app tiene que saberlo (revoked). */
async function known(env: Env, b: Record<string, unknown>): Promise<{ a: AcademyRow; deviceId: string }> {
  const academyId = b.academyId
  const deviceId = b.deviceId
  if (!isUuid(academyId) || !isUuid(deviceId)) throw new HttpError(400, 'Pedido inválido.')
  const a = await getAcademy(env, academyId)
  if (!a) throw new HttpError(403, 'La licencia de esta academia ya no existe. Pedí un código nuevo.', { revoked: true })
  if (!(await getDevice(env, a.id, deviceId))) throw new HttpError(403, 'Esta computadora se liberó. Activala de nuevo con el código de la academia.', { revoked: true })
  return { a, deviceId }
}

async function refresh(env: Env, deps: Deps, b: Record<string, unknown>) {
  const { a, deviceId } = await known(env, b)
  await env.DB.prepare('UPDATE devices SET last_seen = ?, app_version = ? WHERE academy_id = ? AND device_id = ?')
    .bind(deps.now().toISOString(), str(b.appVersion, 40), a.id, deviceId)
    .run()
  // "Ya pagué: verificar": si no figura al día, se le pregunta a Mercado Pago por si un aviso no llegó
  const st = academyStatus(a, todayUy(deps.now()), config(env).graceDays)
  if (a.billing === 'mercadopago' && a.mp_preapproval_id && (st.status !== 'active' || a.mp_status !== 'authorized')) {
    await reconcileMp(env, deps, a.id).catch((e) => logEvent(env, deps, a.id, 'mp_reconcile_error', e instanceof Error ? e.message : String(e)))
    return issue(env, deps, (await getAcademy(env, a.id))!, deviceId)
  }
  return issue(env, deps, a, deviceId)
}

async function release(env: Env, deps: Deps, b: Record<string, unknown>) {
  const { a, deviceId } = await known(env, b)
  await env.DB.prepare('DELETE FROM devices WHERE academy_id = ? AND device_id = ?').bind(a.id, deviceId).run()
  await logEvent(env, deps, a.id, 'release', deviceId)
  return { ok: true }
}

// ---------------- Mercado Pago ----------------

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Link para pagar con Mercado Pago. El email de la cuenta de Mercado Pago de la academia se pide
 * recién acá (la app lo pregunta al tocar "Pagar"), no al darla de alta: Mercado Pago lo exige
 * para crear la suscripción y rechaza el pago si no es el de quien paga.
 */
async function checkout(env: Env, deps: Deps, b: Record<string, unknown>) {
  const { a } = await known(env, b)
  if (a.archived_at) throw new HttpError(409, 'Esta academia está dada de baja. Escribinos para volver a activarla.')
  if (a.billing !== 'mercadopago') throw new HttpError(409, a.billing === 'free' ? 'Esta academia no paga abono.' : 'Esta academia paga por transferencia, no por Mercado Pago.')
  if (!env.MP_ACCESS_TOKEN) throw new HttpError(503, 'El cobro por Mercado Pago todavía no está configurado.')

  const email = str(b.email, 120).toLowerCase()
  if (email && !EMAIL.test(email)) throw new HttpError(400, 'Ese email no es válido.')
  const emailChanged = Boolean(email && email !== a.email.toLowerCase())
  if (emailChanged) {
    await env.DB.prepare('UPDATE academies SET email = ?, updated_at = ? WHERE id = ?').bind(email, deps.now().toISOString(), a.id).run()
    await logEvent(env, deps, a.id, 'email', email)
    a.email = email
  }

  // si ya tiene una suscripción viva, se manda a esa (para cambiar la tarjeta o ver los pagos).
  // Si todavía no la completó y cambió el email (el anterior estaba mal), se cancela y se hace otra.
  if (a.mp_preapproval_id && a.mp_status !== 'cancelled') {
    const pre = await getPreapproval(deps.fetch, env.MP_ACCESS_TOKEN, a.mp_preapproval_id).catch(() => null)
    if (pre && pre.status !== 'cancelled') {
      if (pre.status === 'pending' && emailChanged) {
        await cancelPreapproval(deps.fetch, env.MP_ACCESS_TOKEN, pre.id).catch(() => null)
        await logEvent(env, deps, a.id, 'mp_cancel', `${pre.id} (cambió el email)`)
      } else if (pre.init_point) return { url: pre.init_point }
    }
  }
  if (!a.email) throw new HttpError(409, 'Falta el email de tu cuenta de Mercado Pago.', { needsEmail: true })
  const cfg = config(env)
  // con la racha que tenga (si vuelve después de cancelar sin quedar suspendida, la conserva)
  const amount = await academyPrice(env, deps, a)
  const pre = await createPreapproval(deps.fetch, env.MP_ACCESS_TOKEN, {
    academyId: a.id,
    academyName: a.name,
    email: a.email,
    amount,
    currency: cfg.currency,
    backUrl: `${env.PUBLIC_URL ?? ''}/gracias`
  })
  await env.DB.prepare('UPDATE academies SET mp_preapproval_id = ?, mp_status = ?, mp_amount = ?, updated_at = ? WHERE id = ?')
    .bind(pre.id, pre.status ?? 'pending', amount, deps.now().toISOString(), a.id)
    .run()
  await logEvent(env, deps, a.id, 'mp_checkout', pre.id)
  if (!pre.init_point) throw new HttpError(502, 'Mercado Pago no devolvió el link de pago.')
  return { url: pre.init_point }
}

/**
 * Registra un cobro y extiende el pago (ver extendPaidUntil: los días de gracia usados se
 * descuentan). Si ese cobro ya estaba registrado (Mercado Pago a veces avisa dos veces), no hace nada.
 */
async function registerPayment(env: Env, deps: Deps, a: AcademyRow, p: { id: string; source: 'mercadopago' | 'manual'; months: number; date: string; amount: number | null; note?: string }): Promise<boolean> {
  const exists = await env.DB.prepare('SELECT id, amount FROM payments WHERE id = ?').bind(p.id).first<Pick<PaymentRow, 'id' | 'amount'>>()
  if (exists) {
    // los cobros de antes de guardar el monto lo completan cuando Mercado Pago lo vuelve a informar
    if (exists.amount === null && p.amount !== null) await env.DB.prepare('UPDATE payments SET amount = ? WHERE id = ?').bind(p.amount, p.id).run()
    return false
  }
  const cfg = config(env)
  const paidUntil = extendPaidUntil(a.paid_until, p.date, cfg.graceDays, p.months)
  const now = deps.now().toISOString()
  await env.DB.batch([
    env.DB.prepare('INSERT INTO payments (id, academy_id, source, months, payment_date, paid_until_after, paid_until_before, amount, note, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(
      p.id,
      a.id,
      p.source,
      p.months,
      p.date,
      paidUntil,
      a.paid_until,
      p.amount,
      p.note ?? '',
      now
    ),
    env.DB.prepare('UPDATE academies SET paid_until = ?, updated_at = ? WHERE id = ?').bind(paidUntil, now, a.id)
  ])
  await logEvent(env, deps, a.id, 'payment', `${p.source} ${p.date} · ${p.months} mes(es)${p.amount === null ? '' : ` · $ ${p.amount}`} · pago hasta ${paidUntil}`)
  return true
}

/**
 * Pone el monto de la suscripción de Mercado Pago en el precio que corresponde por la racha (si
 * cambió). Si Mercado Pago no lo acepta queda en el historial y se reintenta en el cron diario;
 * el cobro que se estaba registrando no se pierde por eso.
 */
async function syncMpAmount(env: Env, deps: Deps, academyId: string): Promise<void> {
  const a = await getAcademy(env, academyId)
  if (!a || a.billing !== 'mercadopago' || !a.mp_preapproval_id || a.mp_status === 'cancelled' || !env.MP_ACCESS_TOKEN) return
  const streak = await academyStreak(env, deps, a)
  const price = await academyPrice(env, deps, a)
  if (a.mp_amount === price) return
  try {
    await updatePreapprovalAmount(deps.fetch, env.MP_ACCESS_TOKEN, a.mp_preapproval_id, price, config(env).currency)
    await env.DB.prepare('UPDATE academies SET mp_amount = ?, updated_at = ? WHERE id = ?').bind(price, deps.now().toISOString(), a.id).run()
    const why = streak ? `racha de ${streak.months} meses, ${streak.discount} % de descuento` : 'precio fijo, sin racha'
    await logEvent(env, deps, a.id, 'mp_amount', `${a.mp_amount ?? '—'} → ${price} (${why})`)
  } catch (e) {
    await logEvent(env, deps, a.id, 'mp_amount_error', e instanceof Error ? e.message : String(e))
  }
}

/** Revisa el monto de todas las suscripciones de Mercado Pago (cron diario). */
export async function syncAllAmounts(env: Env, deps: Deps): Promise<void> {
  const rows = (await env.DB.prepare("SELECT id FROM academies WHERE billing = 'mercadopago' AND mp_preapproval_id IS NOT NULL").all<{ id: string }>()).results
  for (const r of rows) await syncMpAmount(env, deps, r.id)
}

/** Cron diario: cobros que no llegaron por aviso y montos según la racha. */
export async function dailyJob(env: Env, deps: Deps): Promise<void> {
  const rows = (await env.DB.prepare("SELECT id FROM academies WHERE billing = 'mercadopago' AND mp_preapproval_id IS NOT NULL").all<{ id: string }>()).results
  for (const r of rows) {
    await reconcileMp(env, deps, r.id).catch((e) => logEvent(env, deps, r.id, 'mp_reconcile_error', e instanceof Error ? e.message : String(e)))
  }
  await syncAllAmounts(env, deps)
}

/** Aplica lo que dice Mercado Pago de una suscripción (y de un cobro, si lo hubo) a su academia. */
async function applyPreapproval(env: Env, deps: Deps, pre: Preapproval, payment: { id: string; date: string; amount: number | null } | null) {
  const academyId = pre.external_reference
  if (!academyId) return
  const a = await getAcademy(env, academyId)
  if (!a) return
  await env.DB.prepare('UPDATE academies SET mp_preapproval_id = ?, mp_status = ?, updated_at = ? WHERE id = ?').bind(pre.id, pre.status, deps.now().toISOString(), a.id).run()
  if (payment) {
    if (await registerPayment(env, deps, a, { id: `mp-${payment.id}`, source: 'mercadopago', months: 1, date: payment.date.slice(0, 10), amount: payment.amount })) await syncMpAmount(env, deps, a.id)
  } else if (pre.status !== a.mp_status) await logEvent(env, deps, a.id, 'mp_status', pre.status)
}

/** Lo que se cobró, si Mercado Pago lo dice (no se estima con el precio del abono). */
function mpAmount(p: AuthorizedPayment): number | null {
  const n = Number(p.transaction_amount ?? NaN)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** El día (en Uruguay) de un cobro de Mercado Pago. */
const debitDay = (deps: Deps, debitDate: string | undefined) => todayUy(debitDate ? new Date(debitDate) : deps.now())

/**
 * Respaldo de las notificaciones: le pregunta a Mercado Pago el estado de la suscripción y todos
 * sus cobros, y registra los aprobados que falten (cada uno una sola vez). Sirve si un aviso no
 * llegó (webhook mal configurado, servidor caído). Lo usan la verificación de la app cuando no está
 * al día, el cron diario y el panel.
 */
async function reconcileMp(env: Env, deps: Deps, academyId: string): Promise<void> {
  const a = await getAcademy(env, academyId)
  if (!a || a.billing !== 'mercadopago' || !a.mp_preapproval_id || !env.MP_ACCESS_TOKEN) return
  const token = env.MP_ACCESS_TOKEN
  const pre = await getPreapproval(deps.fetch, token, a.mp_preapproval_id)
  if (pre.external_reference && pre.external_reference !== a.id) return // no es de esta academia
  await applyPreapproval(env, deps, { ...pre, external_reference: a.id }, null)

  const found: AuthorizedPayment[] = []
  for (let offset = 0, page = 0; page < 20; page++) {
    const r = await searchAuthorizedPayments(deps.fetch, token, a.mp_preapproval_id, offset)
    const results = r.results ?? []
    found.push(...results)
    offset += results.length
    if (!results.length || offset >= (r.paging?.total ?? 0)) break
  }
  // en orden, para que cada cobro extienda desde el anterior
  const approved = found.filter((p) => p.payment?.status === 'approved').sort((x, y) => String(x.debit_date ?? '').localeCompare(String(y.debit_date ?? '')))
  let added = 0
  for (const p of approved) {
    const current = (await getAcademy(env, a.id))!
    if (await registerPayment(env, deps, current, { id: `mp-${p.id}`, source: 'mercadopago', months: 1, date: debitDay(deps, p.debit_date), amount: mpAmount(p) })) added++
  }
  if (added) await logEvent(env, deps, a.id, 'mp_reconcile', `${added} cobro(s) que no habían llegado por aviso`)
  await syncMpAmount(env, deps, a.id)
}

async function mercadoPagoWebhook(req: Request, url: URL, env: Env, deps: Deps) {
  if (!env.MP_ACCESS_TOKEN || !env.MP_WEBHOOK_SECRET) throw new HttpError(503, 'Mercado Pago no está configurado.')
  const b = await req.json().catch(() => ({}) as Record<string, unknown>)
  const target = notificationTarget(url, b as Record<string, unknown>)
  if (!target) return { ok: true } // nada que hacer
  const valid = await verifyWebhookSignature({
    signature: req.headers.get('x-signature'),
    requestId: req.headers.get('x-request-id'),
    dataId: target.dataId,
    secret: env.MP_WEBHOOK_SECRET
  })
  if (!valid) throw new HttpError(401, 'Firma inválida.')

  // no se confía en el cuerpo: se consulta el estado real a Mercado Pago
  if (target.type === 'subscription_preapproval') {
    const pre = await getPreapproval(deps.fetch, env.MP_ACCESS_TOKEN, target.dataId)
    await applyPreapproval(env, deps, pre, null)
  } else if (target.type === 'subscription_authorized_payment') {
    const pay = await getAuthorizedPayment(deps.fetch, env.MP_ACCESS_TOKEN, target.dataId)
    const pre = await getPreapproval(deps.fetch, env.MP_ACCESS_TOKEN, pay.preapproval_id)
    // solo payment.status dice si se cobró ("processed" también es "excedió los reintentos")
    const approved = pay.payment?.status === 'approved'
    const date = debitDay(deps, pay.debit_date)
    await applyPreapproval(env, deps, pre, approved ? { id: String(pay.id), date, amount: mpAmount(pay) } : null)
  }
  return { ok: true }
}

function htmlPage(html: string): Response {
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' } })
}

function thanksPage(): Response {
  const html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Listo</title><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#171717">
<main style="max-width:28rem;text-align:center;padding:2rem"><h1 style="font-size:1.4rem">¡Listo!</h1>
<p style="color:#525252;line-height:1.5">Ya podés volver a la app. En unos minutos el abono aparece al día en Configuración → Licencia (o tocá “Verificar ahora”).</p></main></body></html>`
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

// ---------------- Panel ----------------

function requireAdmin(req: Request, env: Env) {
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!env.ADMIN_TOKEN || !got || !safeEqual(got, env.ADMIN_TOKEN)) throw new HttpError(401, 'No autorizado.')
}

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v

/** Módulos nuevos de una academia: se cambian solo los que vienen; null los habilita todos. */
function modulesPatch(a: AcademyRow, v: unknown): string | null {
  if (v === null) return null
  if (typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'Los módulos van como { "accounting": false }.')
  const next = academyModules(a)
  for (const [id, on] of Object.entries(v as Record<string, unknown>)) {
    if (!(MODULE_IDS as readonly string[]).includes(id)) throw new HttpError(400, `No existe el módulo "${id}".`)
    if (typeof on !== 'boolean') throw new HttpError(400, `El módulo "${id}" tiene que ser true o false.`)
    next[id as keyof typeof next] = on
  }
  // se guardan solo los apagados: un módulo que se agregue a la app más adelante arranca habilitado
  const off = Object.fromEntries(Object.entries(next).filter(([, on]) => !on))
  return Object.keys(off).length ? JSON.stringify(off) : null
}

function updatesPatch(v: unknown): Partial<Pick<AcademyRow, 'updates_paused' | 'update_channel'>> {
  if (!v || typeof v !== 'object') throw new HttpError(400, 'Las actualizaciones van como { "paused": false, "channel": "stable" }.')
  const u = v as { paused?: unknown; channel?: unknown }
  if (u.paused !== undefined && typeof u.paused !== 'boolean') throw new HttpError(400, '"paused" tiene que ser true o false.')
  if (u.channel !== undefined && u.channel !== 'stable' && u.channel !== 'beta') throw new HttpError(400, 'El canal es "stable" o "beta".')
  return { ...(u.paused === undefined ? {} : { updates_paused: u.paused ? 1 : 0 }), ...(u.channel === undefined ? {} : { update_channel: u.channel }) }
}

/** Un pago cargado a mano, revisado antes de tocar nada. Con `requestId` (uuid), repetir el pedido no lo registra dos veces. */
function manualPayment(v: unknown, today: string) {
  if (typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'El pago no es válido.')
  const p = v as Record<string, unknown>
  if (p.months !== undefined && !(Number.isInteger(p.months) && (p.months as number) >= 1 && (p.months as number) <= 36)) throw new HttpError(400, 'Los meses del pago van de 1 a 36.')
  if (p.date !== undefined && !isDate(p.date)) throw new HttpError(400, 'La fecha del pago no es válida.')
  if (p.amount !== undefined && p.amount !== null && !(typeof p.amount === 'number' && Number.isFinite(p.amount) && p.amount > 0)) throw new HttpError(400, 'El monto del pago tiene que ser mayor que 0.')
  if (p.requestId !== undefined && !isUuid(p.requestId)) throw new HttpError(400, '"requestId" tiene que ser un uuid.')
  return {
    id: `manual-${p.requestId ?? crypto.randomUUID()}`,
    source: 'manual' as const,
    months: (p.months as number | undefined) ?? 1,
    date: (p.date as string | undefined) ?? today,
    amount: (p.amount as number | null | undefined) ?? null,
    note: str(p.note)
  }
}

/**
 * Anula un pago cargado a mano por error y deja el vencimiento como estaba antes. Eso solo se sabe
 * si es el último cobro y nadie corrigió la fecha después; si no, hay que decir cómo queda (paidUntil).
 */
async function voidPayment(env: Env, deps: Deps, a: AcademyRow, paymentId: string, paidUntil: string | null): Promise<void> {
  const p = await env.DB.prepare('SELECT * FROM payments WHERE id = ? AND academy_id = ?').bind(paymentId, a.id).first<PaymentRow>()
  if (!p) throw new HttpError(404, 'No existe ese pago.')
  if (p.source !== 'manual') throw new HttpError(409, 'Los cobros de Mercado Pago no se anulan desde acá: se devuelven en Mercado Pago.')
  if (paidUntil !== null && !isDate(paidUntil)) throw new HttpError(400, 'La fecha de vencimiento no es válida.')
  const last = await env.DB.prepare('SELECT id FROM payments WHERE academy_id = ? ORDER BY at DESC, rowid DESC LIMIT 1').bind(a.id).first<{ id: string }>()
  if (!paidUntil && (last?.id !== p.id || a.paid_until !== p.paid_until_after || !p.paid_until_before)) {
    throw new HttpError(409, 'No se puede calcular solo cómo queda el vencimiento (hay cobros o cambios posteriores). Indicá hasta qué fecha queda paga.', { needsPaidUntil: true })
  }
  const until = paidUntil ?? p.paid_until_before
  await env.DB.batch([
    env.DB.prepare('DELETE FROM payments WHERE id = ?').bind(p.id),
    env.DB.prepare('UPDATE academies SET paid_until = ?, updated_at = ? WHERE id = ?').bind(until, deps.now().toISOString(), a.id)
  ])
  // queda en el historial todo lo que decía
  await logEvent(env, deps, a.id, 'payment_void', `${p.payment_date} · ${p.months} mes(es)${p.amount === null ? '' : ` · $ ${p.amount}`}${p.note ? ` · ${p.note}` : ''} · pago hasta ${until} (${p.id})`)
}

async function academyView(env: Env, deps: Deps, a: AcademyRow) {
  const cfg = config(env)
  const st = academyStatus(a, todayUy(deps.now()), cfg.graceDays)
  const devices = (await env.DB.prepare('SELECT * FROM devices WHERE academy_id = ? ORDER BY activated_at').bind(a.id).all<DeviceRow>()).results
  const { updates_paused, update_channel, is_test, ...row } = a
  return { ...row, test: Boolean(is_test), modules: academyModules(a), updates: academyUpdates(a), archived: Boolean(a.archived_at), mpActive: mpAlive(a), suspended: Boolean(a.suspended), status: st.status, graceUntil: st.graceUntil, streak_enabled: Boolean(a.streak_enabled), monthlyPrice: a.billing === 'free' ? 0 : await academyPrice(env, deps, a), streak: await academyStreak(env, deps, a), devices }
}

async function admin(req: Request, url: URL, env: Env, deps: Deps) {
  const parts = url.pathname.split('/').filter(Boolean) // ['admin', 'academies', id?, 'devices'?, deviceId?]
  if (parts.length === 2 && req.method === 'GET') {
    const today = todayUy(deps.now())
    if (parts[1] === 'config') return configView(env)
    if (parts[1] === 'modules') return modulesView()
    if (parts[1] === 'payments') return listPayments(env, url.searchParams)
    if (parts[1] === 'events') return listEvents(env, url.searchParams)
    if (parts[1] === 'summary') {
      const rows = (await env.DB.prepare('SELECT * FROM academies ORDER BY name').all<AcademyRow>()).results
      return summary(env, deps.now(), today, await Promise.all(rows.map((a) => academyView(env, deps, a))), url.searchParams)
    }
  }
  if (parts[1] !== 'academies') throw new HttpError(404, 'No existe.')
  const id = parts[2]
  const now = deps.now().toISOString()
  const cfg = config(env)

  if (!id && req.method === 'GET') {
    const which = url.searchParams.get('archived')
    const where = which === 'all' ? '' : which === 'only' ? 'WHERE archived_at IS NOT NULL' : 'WHERE archived_at IS NULL'
    const rows = (await env.DB.prepare(`SELECT * FROM academies ${where} ORDER BY name`).all<AcademyRow>()).results
    return { academies: await Promise.all(rows.map((a) => academyView(env, deps, a))) }
  }

  if (!id && req.method === 'POST') {
    const b = await body(req)
    const name = str(b.name, 120)
    if (!name) throw new HttpError(400, 'Falta el nombre de la academia.')
    const billing = b.billing === 'manual' || b.billing === 'free' ? b.billing : 'mercadopago'
    const trialDays = typeof b.trialDays === 'number' && b.trialDays >= 0 ? Math.floor(b.trialDays) : 30
    const phone = digits(b.phone)
    const rut = digits(b.rut)
    // una prueba por academia: si se parece a una que ya existe, se pregunta antes de darle otra
    if (billing !== 'free' && trialDays > 0 && b.force !== true) {
      const same = await sameAcademy(env, { name, phone, rut })
      if (same.length) {
        const list = same.map((s) => `${s.name} (${s.match}, alta el ${s.createdAt})`).join('; ')
        throw new HttpError(
          409,
          `Ya hay una academia parecida: ${list}. Si ya tuvo la prueba, creala con "trialDays":0; si es otra academia, mandá "force":true.`,
          { same }
        )
      }
    }
    const academy = {
      id: crypto.randomUUID(),
      code: newCode(),
      // primer período sin cobrar mientras configura el pago (trialDays, 30 por defecto)
      paid_until: billing === 'free' ? null : addDays(todayUy(deps.now()), trialDays)
    }
    await env.DB.prepare(
      'INSERT INTO academies (id, name, phone, rut, email, plan, code, max_devices, billing, price, streak_enabled, paid_until, is_test, suspended, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)'
    )
      .bind(
        academy.id,
        name,
        phone,
        rut,
        str(b.email, 120),
        str(b.plan, 60) || 'Abono mensual',
        academy.code,
        typeof b.maxDevices === 'number' && b.maxDevices >= 1 ? Math.floor(b.maxDevices) : cfg.maxDevices,
        billing,
        typeof b.price === 'number' && b.price >= 0 ? b.price : cfg.price,
        b.streak === false ? 0 : 1,
        academy.paid_until,
        b.test === true ? 1 : 0,
        now,
        now
      )
      .run()
    await logEvent(env, deps, academy.id, 'create', name)
    return { academy: await academyView(env, deps, (await getAcademy(env, academy.id))!) }
  }

  const a = id ? await getAcademy(env, id) : null
  if (!a) throw new HttpError(404, 'No existe esa academia.')

  if (parts.length === 3 && req.method === 'GET') {
    const events = (await env.DB.prepare('SELECT kind, detail, at FROM events WHERE academy_id = ? ORDER BY id DESC LIMIT 100').bind(a.id).all()).results
    return { academy: await academyView(env, deps, a), events }
  }

  if (parts.length === 3 && req.method === 'PATCH') {
    const b = await body(req)
    const next = { ...a }
    if (typeof b.name === 'string' && str(b.name, 120)) next.name = str(b.name, 120)
    if (typeof b.email === 'string') next.email = str(b.email, 120)
    if (typeof b.phone === 'string') next.phone = digits(b.phone)
    if (typeof b.rut === 'string') next.rut = digits(b.rut)
    if (typeof b.plan === 'string' && str(b.plan, 60)) next.plan = str(b.plan, 60)
    if (typeof b.price === 'number' && b.price >= 0) next.price = b.price
    if (typeof b.streak === 'boolean') next.streak_enabled = b.streak ? 1 : 0
    if (typeof b.maxDevices === 'number' && b.maxDevices >= 1) next.max_devices = Math.floor(b.maxDevices)
    if (b.billing === 'mercadopago' || b.billing === 'manual' || b.billing === 'free') next.billing = b.billing
    if (b.paidUntil === null || (typeof b.paidUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.paidUntil))) next.paid_until = b.paidUntil as string | null
    if (typeof b.suspended === 'boolean') next.suspended = b.suspended ? 1 : 0
    // suspenderla a mano le hace perder la racha, igual que quedar suspendida por no pagar
    if ((next.suspended && !a.suspended) || b.resetStreak === true) next.streak_from = now
    if (b.newCode === true) next.code = newCode()
    if (b.modules !== undefined) next.modules = modulesPatch(a, b.modules)
    if (b.updates !== undefined) Object.assign(next, updatesPatch(b.updates))
    if (b.notes !== undefined) {
      if (typeof b.notes !== 'string' || b.notes.length > 5000) throw new HttpError(400, 'Las notas tienen que ser un texto de hasta 5.000 letras.')
      next.notes = b.notes.trim()
    }
    if (b.test !== undefined) {
      if (typeof b.test !== 'boolean') throw new HttpError(400, '"test" tiene que ser true o false.')
      next.is_test = b.test ? 1 : 0
    }
    if (b.archived !== undefined) {
      if (typeof b.archived !== 'boolean') throw new HttpError(400, '"archived" tiene que ser true o false.')
      if (b.archived && !a.archived_at) {
        if (mpAlive(a)) throw new HttpError(409, 'Tiene una suscripción de Mercado Pago que puede seguir cobrando. Cancelala antes de darla de baja.', { mpActive: true })
        next.archived_at = now
        next.streak_from = now
      } else if (!b.archived) next.archived_at = null
    }
    const pay = b.registerPayment === undefined || b.registerPayment === null ? null : manualPayment(b.registerPayment, todayUy(deps.now()))
    await env.DB.prepare(
      'UPDATE academies SET name = ?, phone = ?, rut = ?, email = ?, plan = ?, price = ?, streak_enabled = ?, max_devices = ?, billing = ?, paid_until = ?, suspended = ?, code = ?, streak_from = ?, modules = ?, updates_paused = ?, update_channel = ?, notes = ?, is_test = ?, archived_at = ?, updated_at = ? WHERE id = ?'
    )
      .bind(next.name, next.phone, next.rut, next.email, next.plan, next.price, next.streak_enabled, next.max_devices, next.billing, next.paid_until, next.suspended, next.code, next.streak_from, next.modules, next.updates_paused, next.update_channel, next.notes, next.is_test, next.archived_at, now, a.id)
      .run()
    await logEvent(env, deps, a.id, 'update', JSON.stringify(b).slice(0, 500))
    if (pay) await registerPayment(env, deps, (await getAcademy(env, a.id))!, pay)
    // el precio, la suspensión o un pago pueden cambiar el monto de la suscripción
    await syncMpAmount(env, deps, a.id)
    return { academy: await academyView(env, deps, (await getAcademy(env, a.id))!) }
  }

  if (parts.length === 4 && parts[3] === 'mercadopago' && req.method === 'POST') {
    try {
      await reconcileMp(env, deps, a.id)
    } catch (e) {
      throw new HttpError(502, `Mercado Pago: ${e instanceof Error ? e.message : String(e)}`)
    }
    const events = (await env.DB.prepare('SELECT kind, detail, at FROM events WHERE academy_id = ? ORDER BY id DESC LIMIT 20').bind(a.id).all()).results
    return { academy: await academyView(env, deps, (await getAcademy(env, a.id))!), events }
  }

  if (parts.length === 5 && parts[3] === 'mercadopago' && parts[4] === 'cancel' && req.method === 'POST') {
    if (!a.mp_preapproval_id || a.mp_status === 'cancelled') throw new HttpError(409, 'Esta academia no tiene una suscripción de Mercado Pago para cancelar.')
    if (!env.MP_ACCESS_TOKEN) throw new HttpError(503, 'Mercado Pago no está configurado.')
    try {
      const pre = await cancelPreapproval(deps.fetch, env.MP_ACCESS_TOKEN, a.mp_preapproval_id)
      if (pre.status !== 'cancelled') throw new Error(`la suscripción quedó "${pre.status}"`)
    } catch (e) {
      throw new HttpError(502, `No se pudo cancelar. Mercado Pago: ${e instanceof Error ? e.message : String(e)}`)
    }
    await env.DB.prepare("UPDATE academies SET mp_status = 'cancelled', updated_at = ? WHERE id = ?").bind(now, a.id).run()
    await logEvent(env, deps, a.id, 'mp_cancel', `${a.mp_preapproval_id} (desde el panel)`)
    return { academy: await academyView(env, deps, (await getAcademy(env, a.id))!) }
  }

  if (parts.length === 4 && parts[3] === 'payments' && req.method === 'GET') {
    const q = new URLSearchParams(url.searchParams)
    q.set('academy', a.id)
    return listPayments(env, q)
  }

  if (parts.length === 5 && parts[3] === 'payments' && req.method === 'DELETE') {
    await voidPayment(env, deps, a, decodeURIComponent(parts[4]), url.searchParams.get('paidUntil'))
    await syncMpAmount(env, deps, a.id)
    return { academy: await academyView(env, deps, (await getAcademy(env, a.id))!) }
  }

  if (parts.length === 5 && parts[3] === 'devices' && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM devices WHERE academy_id = ? AND device_id = ?').bind(a.id, parts[4]).run()
    await logEvent(env, deps, a.id, 'release_admin', parts[4])
    return { academy: await academyView(env, deps, a) }
  }

  throw new HttpError(404, 'No existe.')
}

