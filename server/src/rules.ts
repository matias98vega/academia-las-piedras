// Reglas puras del servidor (sin base ni red): estado del abono, fechas y códigos.

import { addDays, CODE_ALPHABET, CODE_LENGTH, todayUy, type LicenseStatus } from '../../src/shared/license'

export { addDays, todayUy }
import type { AcademyRow, Env } from './types'

/** Valores de fábrica de lo que todavía se puede decidir (se cambian en wrangler.toml, sin tocar código). */
export const DEFAULTS = { graceDays: 15, maxDevices: 1, offlineDays: 30, currency: 'UYU', price: 1800 }

export function config(env: Env) {
  const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d)
  return {
    graceDays: num(env.GRACE_DAYS, DEFAULTS.graceDays),
    maxDevices: Math.max(1, num(env.DEFAULT_MAX_DEVICES, DEFAULTS.maxDevices)),
    offlineDays: Math.max(1, num(env.OFFLINE_DAYS, DEFAULTS.offlineDays)),
    currency: env.CURRENCY || DEFAULTS.currency,
    price: num(env.DEFAULT_PRICE, DEFAULTS.price)
  }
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
 * - suspendida a mano → suspendida;
 * - sin cargo → al día, sin vencimiento;
 * - pagada hasta hoy o después → al día;
 * - venció hace menos de los días de gracia → falló el cobro (sigue todo, con aviso);
 * - venció hace más → suspendida (la app sigue funcionando, sin actualizaciones).
 */
export function academyStatus(a: Pick<AcademyRow, 'billing' | 'paid_until' | 'suspended'>, today: string, graceDays: number): { status: LicenseStatus; paidUntil: string | null; graceUntil: string | null } {
  if (a.suspended) return { status: 'suspended', paidUntil: a.paid_until, graceUntil: null }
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
