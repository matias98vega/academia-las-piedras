// Licencia por academia: tipos y reglas que comparten la app y el servidor de licencias.
//
// El servidor firma la licencia (Ed25519) con una clave privada que solo tiene él; la app trae la
// clave pública y la verifica sin internet. La licencia es un texto "datos.firma" (los dos en
// base64url): los datos son el JSON de LicensePayload.
//
// Acá no hay criptografía (la app la verifica con node:crypto en el proceso main y el servidor la
// firma con WebCrypto), solo el formato y las reglas para saber qué mostrar.
//
// Si no se paga, la app se bloquea: pasado el vencimiento hay días de gracia (con aviso) y después
// queda bloqueada hasta que se pague. Bloqueada solo deja pagar, verificar y exportar un respaldo
// (los datos son de la academia). La app calcula el vencimiento con las fechas de la licencia,
// así que se bloquea a tiempo aunque no se conecte; y si pasa OFFLINE días sin conectarse, o si
// la fecha de la computadora se atrasó, también se bloquea hasta verificar.

import { TERMS_VERSION } from './legal'
import { MODULE_IDS, type ModuleId } from './types'

export type LicenseBilling = 'mercadopago' | 'manual' | 'free'

/**
 * Módulos que la academia tiene habilitados (se eligen en el panel). Uno en false no se puede
 * prender desde la app; los demás los prende y apaga la academia en Configuración → Módulos.
 */
export type LicenseModules = Record<ModuleId, boolean>

/** De qué versiones se entera la app: las publicadas, o también las de prueba. */
export type UpdateChannel = 'stable' | 'beta'

export interface LicenseUpdates {
  /** No buscar ni instalar versiones nuevas (se pausa en el panel). */
  paused: boolean
  channel: UpdateChannel
}

/** Completa los módulos: lo que no se dice (o no se entiende) queda habilitado. */
export function licenseModules(v: unknown): LicenseModules {
  const given = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return Object.fromEntries(MODULE_IDS.map((id) => [id, given[id] !== false])) as LicenseModules
}

/** Estado del abono según el servidor. */
export type LicenseStatus = 'active' | 'payment_issue' | 'suspended'

/** Un escalón de la racha: desde `months` meses seguidos pagos, el abono tiene `discount` % menos. */
export interface StreakTier {
  months: number
  discount: number
  /** Lo que se paga por mes en ese escalón. */
  price: number
}

/**
 * Racha de suscripción: cuantos más meses seguidos pagos, menos cuesta el abono (hasta un tope).
 * Cada cobro aprobado suma sus meses (la prueba no cuenta). Se pierde si la academia queda
 * suspendida (pasados los días de gracia) o se suspende a mano; pagar durante la gracia la conserva.
 */
export interface LicenseStreak {
  /** Meses seguidos pagos. */
  months: number
  /** Abono sin descuento. */
  basePrice: number
  /** Descuento actual (%). */
  discount: number
  /** Lo que se paga por mes ahora. */
  price: number
  currency: string
  /** Todos los escalones, del primero (sin descuento) al tope. */
  tiers: StreakTier[]
}

export interface LicensePayload {
  v: 1
  academyId: string
  academyName: string
  plan: string
  status: LicenseStatus
  /** Hasta qué día está pago (YYYY-MM-DD). null = sin fecha (por ejemplo, sin cargo). */
  paidUntil: string | null
  /** Si falló el cobro: hasta qué día sigue sin suspenderse (YYYY-MM-DD). */
  graceUntil: string | null
  /** Días de gracia después de paidUntil (para calcularlo sin conexión). */
  graceDays?: number
  /** Racha y precio del abono (no viene si es sin cargo). */
  streak?: LicenseStreak | null
  /** Cómo paga: por Mercado Pago, por transferencia o sin cargo. */
  billing?: LicenseBilling
  /** El email de su cuenta de Mercado Pago, si ya lo dio (para no volver a pedirlo). */
  payerEmail?: string | null
  /** Versión de los términos y la privacidad que aceptó la academia (TERMS_VERSION), y cuándo (ISO). */
  termsVersion?: string | null
  termsAcceptedAt?: string | null
  /** Módulos habilitados (las licencias viejas no lo traen: todos). */
  modules?: LicenseModules
  /** Cómo se actualiza (las licencias viejas no lo traen: normal). */
  updates?: LicenseUpdates
  /** La computadora a la que se le dio esta licencia. */
  deviceId: string
  /** Cuándo la firmó el servidor (ISO). */
  issuedAt: string
  /** Hasta cuándo vale sin volver a conectarse (ISO). Pasada esa fecha la app pide conectarse. */
  validUntil: string
}

/** Lo que ve la interfaz. */
export type LicenseState =
  /** Licencias apagadas en esta versión (sin servidor configurado o en modo desarrollo). */
  | 'disabled'
  /** Sin licencia (instalación nueva, o se liberó la computadora): hay que activarla para usarla. */
  | 'needs_activation'
  | 'active'
  | 'payment_issue'
  | 'suspended'
  /** Hace mucho que no se conecta para renovar la licencia. */
  | 'stale'
  /** La fecha de la computadora está atrasada respecto de la última vez que se usó. */
  | 'clock'

export interface LicenseView {
  state: LicenseState
  /** La app no se puede usar (solo pagar, verificar o exportar un respaldo). */
  blocked: boolean
  academyName: string | null
  plan: string | null
  paidUntil: string | null
  graceUntil: string | null
  lastCheck: string | null
  lastError: string | null
  /** Días que le quedan a la licencia sin conectarse (para avisar antes de que se bloquee). */
  offlineDaysLeft: number | null
  /** Racha y precio del abono, si la licencia los trae. */
  streak: LicenseStreak | null
  /** Cómo paga (null si la licencia no lo dice). */
  billing: LicenseBilling | null
  /** Email de su cuenta de Mercado Pago, si ya lo dio. */
  payerEmail: string | null
  /** Qué versión de los términos aceptó y cuándo (ISO). */
  termsVersion: string | null
  termsAcceptedAt: string | null
  /** Módulos habilitados por la licencia (null = todos). */
  modules: LicenseModules | null
  updates: LicenseUpdates
  /** Hay que aceptar los términos vigentes (los primeros o una versión nueva) para seguir usándola. */
  termsPending: boolean
}

/** El escalón en el que está la racha y el siguiente (null si ya llegó al tope). */
export function streakStep(s: LicenseStreak): { current: StreakTier | null; next: StreakTier | null } {
  const sorted = [...s.tiers].sort((a, b) => a.months - b.months)
  let current: StreakTier | null = null
  for (const t of sorted) if (t.months <= s.months) current = t
  return { current, next: sorted.find((t) => t.months > s.months) ?? null }
}

/** Días de gracia si la licencia no los trae. */
export const DEFAULT_GRACE_DAYS = 7
/** Cuánto se tolera que el reloj vaya para atrás (cambio de hora, ajuste) antes de sospechar. */
const CLOCK_TOLERANCE_MS = 24 * 60 * 60 * 1000

// ---------------- Códigos de activación ----------------

/** Sin letras ni números que se confunden (0/O, 1/I/L). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 12

/** "abcd efgh-ijkl" → "ABCD-EFGH-IJKL"; null si no tiene la forma de un código. */
export function normalizeCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (raw.length !== CODE_LENGTH) return null
  if ([...raw].some((c) => !CODE_ALPHABET.includes(c))) return null
  return raw.match(/.{4}/g)!.join('-')
}

// ---------------- Formato del texto firmado ----------------

export function base64UrlEncode(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlDecode(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  const bin = atob(b64)
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

/** La parte que se firma: los datos en base64url. */
export function encodePayload(payload: LicensePayload): string {
  return base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)))
}

/** Separa "datos.firma". No verifica la firma (eso lo hace quien tiene la clave). */
export function splitToken(token: string): { signed: string; payload: LicensePayload; signature: Uint8Array } | null {
  const parts = token.trim().split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  try {
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as LicensePayload
    if (payload?.v !== 1 || typeof payload.academyId !== 'string' || typeof payload.deviceId !== 'string') return null
    return { signed: parts[0], payload, signature: base64UrlDecode(parts[1]) }
  } catch {
    return null
  }
}

// ---------------- Fechas ----------------

/** Fecha (YYYY-MM-DD) en Uruguay. */
export function todayUy(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montevideo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// ---------------- Qué mostrar ----------------

const DAY = 24 * 60 * 60 * 1000

export interface LicenseViewInput {
  enabled: boolean
  /** Licencia ya verificada (firma y equipo), o null. */
  payload: LicensePayload | null
  now: Date
  /** El momento más tardío en que se usó la app (ISO), para notar si el reloj se atrasó. */
  lastSeen?: string | null
  lastCheck: string | null
  lastError: string | null
}

export function computeLicenseView(i: LicenseViewInput): LicenseView {
  const base: LicenseView = {
    state: 'disabled',
    blocked: false,
    academyName: null,
    plan: null,
    paidUntil: null,
    graceUntil: null,
    lastCheck: i.lastCheck,
    lastError: i.lastError,
    offlineDaysLeft: null,
    streak: null,
    billing: null,
    payerEmail: null,
    termsVersion: null,
    termsAcceptedAt: null,
    modules: null,
    updates: { paused: false, channel: 'stable' },
    termsPending: false
  }
  if (!i.enabled) return base

  const now = i.now.getTime()
  const p = i.payload
  const info = p ? { ...base, academyName: p.academyName, plan: p.plan, paidUntil: p.paidUntil, graceUntil: p.graceUntil, streak: p.streak ?? null, billing: p.billing ?? null, payerEmail: p.payerEmail ?? null, termsVersion: p.termsVersion ?? null, termsAcceptedAt: p.termsAcceptedAt ?? null, modules: p.modules ? licenseModules(p.modules) : null, updates: { paused: p.updates?.paused === true, channel: p.updates?.channel === 'beta' ? ('beta' as const) : ('stable' as const) }, termsPending: p.termsVersion !== TERMS_VERSION } : base

  // el reloj de la computadora no puede ir para atrás de lo que ya se vio (ni de cuando se firmó la licencia)
  const seen = Math.max(i.lastSeen ? Date.parse(i.lastSeen) : 0, p ? Date.parse(p.issuedAt) : 0)
  if (seen && now < seen - CLOCK_TOLERANCE_MS) return { ...info, state: 'clock', blocked: true }

  // sin licencia no se usa, tenga datos o no (los datos se pueden exportar igual)
  if (!p) return { ...base, state: 'needs_activation', blocked: true }

  const validUntil = Date.parse(p.validUntil)
  const offlineDaysLeft = Math.max(0, Math.ceil((validUntil - now) / DAY))
  if (p.status === 'suspended') return { ...info, state: 'suspended', blocked: true, offlineDaysLeft }

  // vencimiento calculado con las fechas de la licencia: funciona aunque no se conecte.
  // Va antes que "sin conectarse": si no pagó, lo que tiene que hacer es pagar.
  let status: LicenseStatus = p.status
  let graceUntil = p.graceUntil
  if (p.paidUntil) {
    const today = todayUy(i.now)
    if (today > p.paidUntil) {
      graceUntil = addDays(p.paidUntil, p.graceDays ?? DEFAULT_GRACE_DAYS)
      if (today > graceUntil) return { ...info, state: 'suspended', blocked: true, graceUntil: null, offlineDaysLeft }
      status = 'payment_issue'
    }
  }
  if (now > validUntil) return { ...info, state: 'stale', blocked: true, offlineDaysLeft: 0 }
  return { ...info, state: status, graceUntil: status === 'payment_issue' ? graceUntil : info.graceUntil, offlineDaysLeft }
}

/** Si la app tiene que buscar actualizaciones con esta licencia. */
export function updatesAllowed(view: LicenseView): boolean {
  return !view.blocked && !view.updates.paused
}
