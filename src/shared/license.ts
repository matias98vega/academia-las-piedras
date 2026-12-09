// Licencia por academia: tipos y reglas que comparten la app y el servidor de licencias.
//
// El servidor firma la licencia (Ed25519) con una clave privada que solo tiene él; la app trae la
// clave pública y la verifica sin internet. La licencia es un texto "datos.firma" (los dos en
// base64url): los datos son el JSON de LicensePayload.
//
// Acá no hay criptografía (la app la verifica con node:crypto en el proceso main y el servidor la
// firma con WebCrypto), solo el formato y las reglas para saber qué mostrar.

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

export interface LicenseView {
  state: LicenseState
  academyName: string | null
  plan: string | null
  paidUntil: string | null
  graceUntil: string | null
  /** Para el estado 'pending': días que faltan del plazo para activarla (0 = ya pasó; sigue funcionando). */
  pendingDaysLeft: number | null
  lastCheck: string | null
  lastError: string | null
}

/** Días que tiene para activarla una instalación que ya tenía datos (la app sigue funcionando después). */
export const PENDING_DAYS = 30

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
  lastCheck: string | null
  lastError: string | null
}

export function computeLicenseView(i: LicenseViewInput): LicenseView {
  const base: LicenseView = {
    state: 'disabled',
    academyName: null,
    plan: null,
    paidUntil: null,
    graceUntil: null,
    pendingDaysLeft: null,
    lastCheck: i.lastCheck,
    lastError: i.lastError
  }
  if (!i.enabled) return base

  const p = i.payload
  if (!p) {
    if (!i.hasData) return { ...base, state: 'needs_activation' }
    const since = i.unlicensedSince ? Date.parse(i.unlicensedSince) : i.now.getTime()
    const used = Math.floor((i.now.getTime() - since) / DAY)
    return { ...base, state: 'pending', pendingDaysLeft: Math.max(0, PENDING_DAYS - used) }
  }

  const info = { ...base, academyName: p.academyName, plan: p.plan, paidUntil: p.paidUntil, graceUntil: p.graceUntil }
  if (i.now.getTime() > Date.parse(p.validUntil)) return { ...info, state: 'stale' }
  return { ...info, state: p.status }
}

/** Si la app tiene que buscar actualizaciones con esta licencia. */
export function updatesAllowed(view: LicenseView): boolean {
  return view.state !== 'suspended'
}
