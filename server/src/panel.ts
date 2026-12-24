// Consultas del panel de administración (solo lectura): cobros, actividad, resumen y configuración.
// Los cambios (alta, edición, pagos, suscripción) están en index.ts.

import { MODULE_IDS, MODULE_INFO } from '../../src/shared/types'
import { TERMS_VERSION } from '../../src/shared/legal'
import { HttpError } from './http'
import { addDays, config } from './rules'
import type { Env, PaymentRow } from './types'

const DATE = /^\d{4}-\d{2}-\d{2}$/

function pageSize(q: URLSearchParams): number {
  const raw = q.get('limit')
  if (raw === null) return 50
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 200) throw new HttpError(400, '"limit" va de 1 a 200.')
  return n
}

/** Las academias de prueba no cuentan, salvo que se pidan (?test=include). */
const withTests = (q: URLSearchParams) => q.get('test') === 'include'

export function configView(env: Env) {
  const c = config(env)
  return {
    graceDays: c.graceDays,
    offlineDays: c.offlineDays,
    defaultPrice: c.price,
    defaultMaxDevices: c.maxDevices,
    defaultTrialDays: 30,
    currency: c.currency,
    streakTiers: c.streakTiers,
    termsVersion: TERMS_VERSION,
    mercadoPagoReady: Boolean(env.MP_ACCESS_TOKEN && env.MP_WEBHOOK_SECRET)
  }
}

export function modulesView() {
  return { modules: MODULE_IDS.map((id) => ({ id, ...MODULE_INFO[id] })) }
}

/** Cobros, del más nuevo al más viejo. Los totales son de todo lo filtrado, no solo de la página. */
export async function listPayments(env: Env, q: URLSearchParams) {
  const where: string[] = []
  const args: unknown[] = []
  for (const [name, op] of [['from', '>='], ['to', '<=']] as const) {
    const v = q.get(name)
    if (!v) continue
    if (!DATE.test(v)) throw new HttpError(400, `"${name}" va como AAAA-MM-DD.`)
    where.push(`p.payment_date ${op} ?`)
    args.push(v)
  }
  const source = q.get('source')
  if (source) {
    if (source !== 'mercadopago' && source !== 'manual') throw new HttpError(400, '"source" es "mercadopago" o "manual".')
    where.push('p.source = ?')
    args.push(source)
  }
  const academy = q.get('academy')
  if (academy) {
    where.push('p.academy_id = ?')
    args.push(academy)
  } else if (!withTests(q)) where.push('a.is_test = 0')
  const sql = (extra: string[] = []) => ([...where, ...extra].length ? `WHERE ${[...where, ...extra].join(' AND ')}` : '')
  const totals = (await env.DB.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(p.amount), 0) AS amount, COUNT(*) - COUNT(p.amount) AS withoutAmount FROM payments p JOIN academies a ON a.id = p.academy_id ${sql()}`)
    .bind(...args)
    .first<{ count: number; amount: number; withoutAmount: number }>())!

  const limit = pageSize(q)
  const cursor = q.get('cursor')
  const after: string[] = []
  const afterArgs: unknown[] = []
  if (cursor) {
    const m = /^(\d{4}-\d{2}-\d{2})_(\d+)$/.exec(cursor)
    if (!m) throw new HttpError(400, 'El cursor no es válido.')
    after.push('(p.payment_date < ? OR (p.payment_date = ? AND p.rowid < ?))')
    afterArgs.push(m[1], m[1], Number(m[2]))
  }
  const rows = (
    await env.DB.prepare(
      `SELECT p.rowid AS row, p.id, p.academy_id, a.name AS academy_name, p.source, p.months, p.amount, p.payment_date, p.paid_until_before, p.paid_until_after, p.note, p.at
       FROM payments p JOIN academies a ON a.id = p.academy_id ${sql(after)} ORDER BY p.payment_date DESC, p.rowid DESC LIMIT ?`
    )
      .bind(...args, ...afterArgs, limit + 1)
      .all<PaymentRow & { row: number; academy_name: string }>()
  ).results
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return {
    payments: page.map(({ row: _row, ...p }) => p),
    totals: { ...totals, currency: config(env).currency },
    nextCursor: rows.length > limit ? `${last.payment_date}_${last.row}` : null
  }
}

/** Actividad de todas las academias (o de una), de lo más nuevo a lo más viejo. */
export async function listEvents(env: Env, q: URLSearchParams) {
  const where: string[] = []
  const args: unknown[] = []
  const kinds = (q.get('kind') ?? '').split(',').map((k) => k.trim()).filter(Boolean).slice(0, 20)
  if (kinds.length) {
    where.push(`e.kind IN (${kinds.map(() => '?').join(', ')})`)
    args.push(...kinds)
  }
  const academy = q.get('academy')
  if (academy) {
    where.push('e.academy_id = ?')
    args.push(academy)
  } else if (!withTests(q)) where.push('COALESCE(a.is_test, 0) = 0')
  const cursor = q.get('cursor')
  if (cursor) {
    if (!/^\d+$/.test(cursor)) throw new HttpError(400, 'El cursor no es válido.')
    where.push('e.id < ?')
    args.push(Number(cursor))
  }
  const limit = pageSize(q)
  const rows = (
    await env.DB.prepare(
      `SELECT e.id, e.academy_id, a.name AS academy_name, e.kind, e.detail, e.at FROM events e LEFT JOIN academies a ON a.id = e.academy_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY e.id DESC LIMIT ?`
    )
      .bind(...args, limit + 1)
      .all<{ id: number; academy_id: string; academy_name: string | null; kind: string; detail: string; at: string }>()
  ).results
  const page = rows.slice(0, limit)
  return { events: page, nextCursor: rows.length > limit ? String(page[page.length - 1].id) : null }
}

/** Lo que el resumen usa de cada academia (lo arma academyView en index.ts). */
interface SummaryAcademy {
  id: string
  name: string
  billing: string
  status: 'active' | 'payment_issue' | 'suspended'
  paid_until: string | null
  graceUntil: string | null
  monthlyPrice: number
  archived: boolean
  test: boolean
  mpActive: boolean
}

/** Inicio del panel: cuántas hay en cada estado, lo que entra por mes y lo que hay que mirar. */
export async function summary(env: Env, now: Date, today: string, every: SummaryAcademy[], q: URLSearchParams) {
  const all = withTests(q) ? every : every.filter((a) => !a.test)
  const noTests = withTests(q) ? '' : 'AND COALESCE(a.is_test, 0) = 0'
  const days = q.get('days') === null ? 7 : Number(q.get('days'))
  if (!Number.isInteger(days) || days < 1 || days > 90) throw new HttpError(400, '"days" va de 1 a 90.')
  const live = all.filter((a) => !a.archived)
  const paidOnce = new Set((await env.DB.prepare('SELECT DISTINCT academy_id FROM payments').all<{ academy_id: string }>()).results.map((r) => r.academy_id))
  // de prueba: todavía no pagó nunca y no se le venció
  const onTrial = (a: SummaryAcademy) => a.billing !== 'free' && a.status === 'active' && !paidOnce.has(a.id)
  const paying = live.filter((a) => a.billing !== 'free' && a.status !== 'suspended' && !onTrial(a))
  const trial = live.filter(onTrial)
  const sum = (list: SummaryAcademy[]) => list.reduce((n, a) => n + a.monthlyPrice, 0)
  const brief = (a: SummaryAcademy) => ({ id: a.id, name: a.name, billing: a.billing, status: a.status, paid_until: a.paid_until, graceUntil: a.graceUntil, monthlyPrice: a.monthlyPrice })
  const byDate = (x: SummaryAcademy, y: SummaryAcademy) => String(x.paid_until).localeCompare(String(y.paid_until))

  const month = today.slice(0, 7)
  const collected = (await env.DB.prepare(
    `SELECT COUNT(*) AS count, COALESCE(SUM(p.amount), 0) AS amount, COUNT(*) - COUNT(p.amount) AS withoutAmount FROM payments p JOIN academies a ON a.id = p.academy_id WHERE p.payment_date >= ? AND p.payment_date <= ? ${noTests}`
  )
    .bind(`${month}-01`, `${month}-31`)
    .first<{ count: number; amount: number; withoutAmount: number }>())!
  const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString()
  const mpErrors = (
    await env.DB.prepare(
      `SELECT e.id, e.academy_id, a.name AS academy_name, e.kind, e.detail, e.at FROM events e LEFT JOIN academies a ON a.id = e.academy_id WHERE e.kind IN ('mp_amount_error', 'mp_reconcile_error') AND e.at >= ? ${noTests} ORDER BY e.id DESC LIMIT 20`
    )
      .bind(since)
      .all()
  ).results

  return {
    today,
    currency: config(env).currency,
    counts: {
      total: live.length,
      active: live.filter((a) => a.status === 'active').length,
      paymentIssue: live.filter((a) => a.status === 'payment_issue').length,
      suspended: live.filter((a) => a.status === 'suspended').length,
      trial: trial.length,
      free: live.filter((a) => a.billing === 'free').length,
      archived: all.length - live.length,
      test: every.filter((a) => a.test).length
    },
    // "paying": las que ya pagaron alguna vez o están en gracia; "trial": lo que sumarían las de prueba si siguen
    expectedMonthly: { paying: sum(paying), trial: sum(trial) },
    collectedThisMonth: collected,
    upcoming: live.filter((a) => a.billing !== 'free' && a.status === 'active' && a.paid_until && a.paid_until <= addDays(today, days)).sort(byDate).map(brief),
    inGrace: live.filter((a) => a.status === 'payment_issue').sort(byDate).map(brief),
    // ya no paga por Mercado Pago, pero la suscripción sigue viva y puede cobrarle
    mpLeftover: all.filter((a) => a.mpActive && a.billing !== 'mercadopago').map(brief),
    mpErrors
  }
}
