// Mercado Pago: suscripciones (preapproval) y sus notificaciones.
//
// ⚠ A VERIFICAR contra la documentación oficial antes de usar en producción
// (mercadopago.com.uy/developers): este archivo se escribió sin poder abrir esas páginas.
// Lo que hay que confirmar está marcado con "VERIFICAR". Todo lo de Mercado Pago está acá, así
// que si algo cambia se corrige en un solo lugar; el resto del servidor solo usa estas funciones.

const API = 'https://api.mercadopago.com'

export interface Preapproval {
  id: string
  status: string // VERIFICAR: pending | authorized | paused | cancelled
  external_reference?: string
  init_point?: string
  next_payment_date?: string // ISO
}

export interface AuthorizedPayment {
  id: number | string
  preapproval_id: string // VERIFICAR nombre del campo
  status?: string
  debit_date?: string // VERIFICAR
  payment?: { id?: number; status?: string } // VERIFICAR: status 'approved' cuando se cobró
}

export type MpFetch = typeof fetch

async function mp<T>(fetcher: MpFetch, token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetcher(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const json = (await res.json().catch(() => ({}))) as T & { message?: string }
  if (!res.ok) throw new Error(`Mercado Pago respondió ${res.status}: ${json.message ?? 'sin detalle'}`)
  return json
}

/**
 * Crea la suscripción mensual de una academia y devuelve el link para que pague.
 * VERIFICAR: campos obligatorios de POST /preapproval (payer_email, back_url, status 'pending'),
 * y si currency_id 'UYU' es el correcto para Uruguay.
 */
export function createPreapproval(
  fetcher: MpFetch,
  token: string,
  a: { academyId: string; academyName: string; email: string; amount: number; currency: string; backUrl: string }
): Promise<Preapproval> {
  return mp<Preapproval>(fetcher, token, 'POST', '/preapproval', {
    reason: `Abono mensual de la app — ${a.academyName}`,
    external_reference: a.academyId,
    payer_email: a.email,
    back_url: a.backUrl,
    status: 'pending',
    auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: a.amount, currency_id: a.currency }
  })
}

/**
 * Cambia el monto de los próximos cobros de una suscripción (la racha bajó o subió el precio).
 * VERIFICAR: PUT /preapproval/{id} con auto_recurring.transaction_amount (y si exige currency_id);
 * Mercado Pago puede limitar cuánto se sube el monto sin que la persona lo vuelva a autorizar.
 */
export function updatePreapprovalAmount(fetcher: MpFetch, token: string, id: string, amount: number, currency: string): Promise<Preapproval> {
  return mp<Preapproval>(fetcher, token, 'PUT', `/preapproval/${encodeURIComponent(id)}`, {
    auto_recurring: { transaction_amount: amount, currency_id: currency }
  })
}

export function getPreapproval(fetcher: MpFetch, token: string, id: string): Promise<Preapproval> {
  return mp<Preapproval>(fetcher, token, 'GET', `/preapproval/${encodeURIComponent(id)}`)
}

export function getAuthorizedPayment(fetcher: MpFetch, token: string, id: string): Promise<AuthorizedPayment> {
  return mp<AuthorizedPayment>(fetcher, token, 'GET', `/authorized_payments/${encodeURIComponent(id)}`)
}

/**
 * Valida que la notificación venga de Mercado Pago.
 * VERIFICAR: encabezado x-signature "ts=…,v1=…", texto firmado
 * "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" con HMAC-SHA256 (hex) y la clave secreta
 * de webhooks; data.id en minúsculas si es alfanumérico.
 */
export async function verifyWebhookSignature(opts: { signature: string | null; requestId: string | null; dataId: string; secret: string }): Promise<boolean> {
  if (!opts.signature || !opts.secret) return false
  const parts = Object.fromEntries(
    opts.signature.split(',').map((p) => {
      const [k, ...v] = p.trim().split('=')
      return [k, v.join('=')]
    })
  )
  const ts = parts.ts
  const v1 = parts.v1
  if (!ts || !v1) return false
  let manifest = `id:${/^[a-z0-9]+$/i.test(opts.dataId) ? opts.dataId.toLowerCase() : opts.dataId};`
  if (opts.requestId) manifest += `request-id:${opts.requestId};`
  manifest += `ts:${ts};`
  const expected = await hmacHex(opts.secret, manifest)
  return timingSafeEqualHex(expected, v1)
}

export async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Tipo y id de la notificación (VERIFICAR: llegan en la URL como ?type=…&data.id=… y también en el cuerpo). */
export function notificationTarget(url: URL, body: Record<string, unknown>): { type: string; dataId: string } | null {
  const data = (body.data ?? {}) as Record<string, unknown>
  const type = String(url.searchParams.get('type') ?? url.searchParams.get('topic') ?? body.type ?? body.topic ?? '')
  const dataId = String(url.searchParams.get('data.id') ?? data.id ?? url.searchParams.get('id') ?? '')
  if (!type || !dataId) return null
  return { type, dataId }
}
