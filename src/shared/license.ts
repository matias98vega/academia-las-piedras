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

/** Estado del abono según el servidor. */
export type LicenseStatus = 'active' | 'payment_issue' | 'suspended'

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
  /** Instalación nueva sin datos: hay que activarla para empezar. */
  | 'needs_activation'
  /** Ya tenía datos de antes de las licencias (o se liberó el equipo): funciona, con un aviso para activarla. */
  | 'pending'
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
  /** Para el estado 'pending': días que faltan del plazo para activarla (0 = ya pasó; sigue funcionando). */
  pendingDaysLeft: number | null
  lastCheck: string | null
  lastError: string | null
  /** Días que le quedan a la licencia sin conectarse (para avisar antes de que se bloquee). */
  offlineDaysLeft: number | null
}

/** Días que tiene para activarla una instalación que ya tenía datos; después se bloquea. */
export const PENDING_DAYS = 30
/** Días de gracia si la licencia no los trae. */
export const DEFAULT_GRACE_DAYS = 15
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
  /** Si la base ya tiene alumnos (instalación de antes de las licencias, o restaurada). */
  hasData: boolean
  /** Desde cuándo está sin licencia teniendo datos (ISO). */
  unlicensedSince: string | null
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
    pendingDaysLeft: null,
    lastCheck: i.lastCheck,
    lastError: i.lastError,
    offlineDaysLeft: null
  }
  if (!i.enabled) return base

  const now = i.now.getTime()
  const p = i.payload
  const info = p ? { ...base, academyName: p.academyName, plan: p.plan, paidUntil: p.paidUntil, graceUntil: p.graceUntil } : base

  // el reloj de la computadora no puede ir para atrás de lo que ya se vio (ni de cuando se firmó la licencia)
  const seen = Math.max(i.lastSeen ? Date.parse(i.lastSeen) : 0, p ? Date.parse(p.issuedAt) : 0)
  if (seen && now < seen - CLOCK_TOLERANCE_MS) return { ...info, state: 'clock', blocked: true }

  if (!p) {
    if (!i.hasData) return { ...base, state: 'needs_activation', blocked: true }
    const since = i.unlicensedSince ? Date.parse(i.unlicensedSince) : now
    const left = Math.max(0, PENDING_DAYS - Math.floor((now - since) / DAY))
    return { ...base, state: 'pending', pendingDaysLeft: left, blocked: left === 0 }
  }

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
  return !view.blocked
}
