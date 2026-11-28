// Utilidades de formato y validación usadas en la interfaz y en el proceso principal.

/** Deja solo los dígitos de una cédula: "4.512.337-1" → "45123371". */
export function normalizeCi(ci: string): string {
  return ci.replace(/\D/g, '')
}

/** Formato uruguayo: "45123371" → "4.512.337-1". Si no son 7-8 dígitos, la devuelve tal cual. */
export function formatCi(ci: string): string {
  const d = normalizeCi(ci)
  if (d.length < 7 || d.length > 8) return ci
  const body = d.slice(0, -1)
  const check = d.slice(-1)
  const withDots = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${withDots}-${check}`
}

/** Dígito verificador de la cédula uruguaya. */
export function isValidUyCi(ci: string): boolean {
  const d = normalizeCi(ci)
  if (d.length < 7 || d.length > 8) return false
  const body = d.slice(0, -1).padStart(7, '0')
  const weights = [2, 9, 8, 7, 6, 3, 4]
  const sum = body.split('').reduce((acc, n, i) => acc + Number(n) * weights[i], 0)
  const check = (10 - (sum % 10)) % 10
  return check === Number(d.slice(-1))
}

/**
 * Pasa un celular al formato internacional que usa WhatsApp, sin "+".
 * "099 123 456" → "59899123456". Si ya tiene código de país, lo respeta.
 */
export function normalizePhone(phone: string, countryCode = '598'): string | null {
  const trimmed = phone.trim()
  if (!trimmed) return null
  let d = trimmed.replace(/\D/g, '')
  if (!d) return null
  if (trimmed.startsWith('+') || trimmed.startsWith('00')) {
    d = d.replace(/^00/, '')
    return d.length >= 8 ? d : null
  }
  if (d.startsWith(countryCode) && d.length > countryCode.length + 7) return d
  d = d.replace(/^0+/, '')
  if (d.length < 7) return null
  return countryCode + d
}

/** 2.5 → "2,5"; null → "—" */
export function formatScore(score: number | null | undefined): string {
  if (score === null || score === undefined) return '—'
  return Number.isInteger(score) ? String(score) : String(score).replace('.', ',')
}

/** Valores posibles de nota según la configuración (ej. 1, 1.5, … 10). */
export function scoreOptions(min: number, max: number, step: number): number[] {
  const out: number[] = []
  const s = step > 0 ? step : 1
  for (let v = min; v <= max + 1e-9; v += s) out.push(Math.round(v * 100) / 100)
  return out
}

/** "2026-11-27" → "27/11/2026" (o "27/11" con short). */
export function formatDate(iso: string | null | undefined, short = false): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  if (!y || !m || !d) return iso
  return short ? `${d}/${m}` : `${d}/${m}/${y}`
}

export function todayIso(): string {
  const now = new Date()
  const off = now.getTimezoneOffset()
  return new Date(now.getTime() - off * 60000).toISOString().slice(0, 10)
}

export function fullName(s: { firstName: string; lastName: string }): string {
  return `${s.firstName} ${s.lastName}`.trim()
}
