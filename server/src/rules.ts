// Reglas puras del servidor (sin base ni red): estado del abono, fechas y códigos.

import { addDays, CODE_ALPHABET, CODE_LENGTH, todayUy, type LicenseStatus, type LicenseStreak, type StreakTier } from '../../src/shared/license'

export { addDays, todayUy }
import type { AcademyRow, Env } from './types'

/** Valores de fábrica de lo que todavía se puede decidir (se cambian en wrangler.toml, sin tocar código). */
export const DEFAULTS = { graceDays: 7, maxDevices: 1, offlineDays: 30, currency: 'UYU', price: 2100, streakTiers: '3:5,6:10,12:15' }

export function config(env: Env) {
  const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d)
  return {
    graceDays: num(env.GRACE_DAYS, DEFAULTS.graceDays),
    maxDevices: Math.max(1, num(env.DEFAULT_MAX_DEVICES, DEFAULTS.maxDevices)),
    offlineDays: Math.max(1, num(env.OFFLINE_DAYS, DEFAULTS.offlineDays)),
    currency: env.CURRENCY || DEFAULTS.currency,
    price: num(env.DEFAULT_PRICE, DEFAULTS.price),
    streakTiers: parseStreakTiers(env.STREAK_TIERS ?? DEFAULTS.streakTiers)
  }
}

// ---------------- Racha de suscripción ----------------

/**
 * "3:5,6:10,12:15" → desde 3 meses seguidos 5 % menos, desde 6 un 10 %, desde 12 un 15 % (tope).
 * Lo que no se entiende se ignora; "" = sin racha.
 */
export function parseStreakTiers(text: string): { months: number; discount: number }[] {
  const out: { months: number; discount: number }[] = []
  for (const part of text.split(',')) {
    const m = /^\s*(\d+)\s*:\s*(\d+(?:\.\d+)?)\s*$/.exec(part)
    if (!m) continue
    const months = Number(m[1])
    const discount = Math.min(100, Number(m[2]))
    if (months >= 1 && discount > 0) out.push({ months, discount })
  }
  return out.sort((a, b) => a.months - b.months)
}

export interface StreakPayment {
  payment_date: string
  months: number
  paid_until_after: string
  /** Cuándo se registró (ISO). */
  at: string
}

/**
 * Meses seguidos pagos según los cobros registrados. Un cobro hecho después de la gracia del
 * anterior (la academia estuvo suspendida) empieza la racha de nuevo. La prueba no cuenta porque
 * no es un cobro. Los cobros registrados antes de `since` (la racha se reinició a mano) no cuentan.
 */
export function streakMonths(payments: StreakPayment[], graceDays: number, since: string | null = null): number {
  const list = payments.filter((p) => !since || p.at > since).sort((a, b) => (a.payment_date === b.payment_date ? a.at.localeCompare(b.at) : a.payment_date.localeCompare(b.payment_date)))
  let streak = 0
  let prevUntil = ''
  for (const p of list) {
    if (prevUntil && p.payment_date > addDays(prevUntil, graceDays)) streak = 0
    streak += Math.max(0, p.months)
    if (p.paid_until_after > prevUntil) prevUntil = p.paid_until_after
  }
  return streak
}

/** Precio con descuento, redondeado a pesos enteros. */
export function discounted(base: number, discount: number): number {
  return Math.round((base * (100 - discount)) / 100)
}

/** Racha, descuento y precio del abono. `months` ya tiene en cuenta si la racha se perdió. */
export function streakPricing(base: number, months: number, tiers: { months: number; discount: number }[], currency: string): LicenseStreak {
  const all: StreakTier[] = [{ months: 0, discount: 0, price: base }, ...tiers.map((t) => ({ ...t, price: discounted(base, t.discount) }))]
  let current = all[0]
  for (const t of all) if (t.months <= months) current = t
  return { months, basePrice: base, discount: current.discount, price: current.price, currency, tiers: all }
}

/** Suma meses respetando fin de mes (31/01 + 1 mes = 28/02 o 29/02). */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const target = new Date(Date.UTC(y, m - 1 + months, 1, 12))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12)).getUTCDate()
  target.setUTCDate(Math.min(d, last))
  return target.toISOString().slice(0, 10)
}

/**
 * Hasta cuándo queda pago después de un cobro de `months` meses hecho el día `paymentDate`.
 * - Si paga antes del vencimiento o durante la gracia, el período sigue desde el vencimiento
 *   anterior: los días de gracia que usó se descuentan (no son días gratis).
 * - Si vuelve después de estar suspendida (o nunca había pagado), arranca desde el día del pago.
 */
export function extendPaidUntil(paidUntil: string | null, paymentDate: string, graceDays: number, months = 1): string {
  if (paidUntil && paymentDate <= addDays(paidUntil, graceDays)) return addMonths(paidUntil, months)
  return addMonths(paymentDate, months)
}

/** La fecha más tardía (null cuenta como "nunca"). */
export function laterDate(a: string | null, b: string | null): string | null {
  if (!a) return b
  if (!b) return a
  return a > b ? a : b
}

/**
 * Estado del abono:
 * - suspendida a mano o dada de baja → suspendida;
 * - sin cargo → al día, sin vencimiento;
 * - pagada hasta hoy o después → al día;
 * - venció hace menos de los días de gracia → falló el cobro (sigue todo, con aviso);
 * - venció hace más → suspendida (la app sigue funcionando, sin actualizaciones).
 */
export function academyStatus(a: Pick<AcademyRow, 'billing' | 'paid_until' | 'suspended'> & { archived_at?: string | null }, today: string, graceDays: number): { status: LicenseStatus; paidUntil: string | null; graceUntil: string | null } {
  if (a.suspended || a.archived_at) return { status: 'suspended', paidUntil: a.paid_until, graceUntil: null }
  if (a.billing === 'free') return { status: 'active', paidUntil: null, graceUntil: null }
  if (a.paid_until && today <= a.paid_until) return { status: 'active', paidUntil: a.paid_until, graceUntil: null }
  const from = a.paid_until ?? today
  const graceUntil = addDays(from, graceDays)
  if (today <= graceUntil) return { status: 'payment_issue', paidUntil: a.paid_until, graceUntil }
  return { status: 'suspended', paidUntil: a.paid_until, graceUntil: null }
}

/** Código nuevo al azar, ABCD-EFGH-JKMN. */
export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  // 256 no es múltiplo de 31: se descartan los valores que harían más probable alguna letra
  const limit = 256 - (256 % CODE_ALPHABET.length)
  const out: string[] = []
  let pool = bytes
  let i = 0
  while (out.length < CODE_LENGTH) {
    if (i >= pool.length) {
      pool = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
      i = 0
    }
    const b = pool[i++]
    if (b < limit) out.push(CODE_ALPHABET[b % CODE_ALPHABET.length])
  }
  return out.join('').match(/.{4}/g)!.join('-')
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID.test(v)
}

/** Comparación que tarda lo mismo sea cual sea la diferencia (para el token del panel). */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}
