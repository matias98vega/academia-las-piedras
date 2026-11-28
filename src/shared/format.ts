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

// ---------- validaciones de entrada ----------

/** Lo que se puede tipear en una cédula: dígitos, puntos y guion (máximo 8 dígitos). */
export function sanitizeCiInput(raw: string): string {
  let digits = 0
  let out = ''
  for (const ch of raw) {
    if (/\d/.test(ch)) {
      if (digits >= 8) continue
      digits++
      out += ch
    } else if (ch === '.' || ch === '-') out += ch
  }
  return out
}

/** Devuelve el error a mostrar, o null si la cédula es válida. */
export function validateCi(ci: string): string | null {
  const d = normalizeCi(ci)
  if (!d) return 'Falta la cédula.'
  if (d.length < 7) return 'La cédula tiene que tener 7 u 8 dígitos (incluido el verificador).'
  if (d.length > 8) return 'La cédula tiene como máximo 8 dígitos.'
  if (!isValidUyCi(d)) return 'El dígito verificador no coincide. Revisá la cédula.'
  return null
}

/** Lo que se puede tipear en un celular: dígitos, espacios, guiones y un "+" al principio. */
export function sanitizePhoneInput(raw: string): string {
  const plus = raw.trimStart().startsWith('+')
  const rest = raw.replace(/[^\d\s-]/g, '').replace(/\s{2,}/g, ' ')
  const digits = rest.replace(/\D/g, '')
  if (digits.length > 15) return (plus ? '+' : '') + rest.slice(0, rest.length - (digits.length - 15))
  return (plus ? '+' : '') + rest.trimStart()
}

/** Devuelve el error a mostrar, o null si el celular sirve para WhatsApp. Vacío es válido (es opcional). */
export function validatePhone(phone: string, countryCode = '598'): string | null {
  if (!phone.trim()) return null
  const n = normalizePhone(phone, countryCode)
  if (!n) return 'Número incompleto.'
  if (countryCode === '598' && n.startsWith('598')) {
    if (!/^9\d{7}$/.test(n.slice(3))) return 'Tiene que ser un celular uruguayo: 09X XXX XXX.'
    return null
  }
  if (n.length < 10 || n.length > 15) return 'Número internacional inválido.'
  return null
}

/** Para mostrar: "59898026977" o "098026977" → "098 026 977"; los extranjeros quedan con "+". */
export function formatPhone(phone: string, countryCode = '598'): string {
  const n = normalizePhone(phone, countryCode)
  if (!n) return phone
  if (countryCode === '598' && /^5989\d{7}$/.test(n)) {
    const local = '0' + n.slice(3)
    return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`
  }
  return '+' + n
}

/** Filtra lo que se tipea en un campo numérico. */
export function sanitizeNumberInput(raw: string, decimals: boolean): string {
  if (!decimals) return raw.replace(/\D/g, '')
  const cleaned = raw.replace(/[^\d.,]/g, '')
  const i = cleaned.search(/[.,]/)
  if (i === -1) return cleaned
  return cleaned.slice(0, i + 1) + cleaned.slice(i + 1).replace(/[.,]/g, '')
}

/** "2,5" → 2.5; "" → NaN */
export function parseNumber(raw: string | number): number {
  if (typeof raw === 'number') return raw
  if (!raw.trim()) return NaN
  return Number(raw.replace(',', '.'))
}
