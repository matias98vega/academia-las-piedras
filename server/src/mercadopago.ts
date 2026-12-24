// Mercado Pago: suscripciones (preapproval) y sus notificaciones.
//
// Revisado contra la documentación de mercadopago.com.uy/developers (referencia de suscripciones
// y webhooks) y el validador de firmas del SDK oficial (`mercadopago` 3.7) en diciembre de 2026.
// Todo lo de Mercado Pago está acá, así que si algo cambia se corrige en un solo lugar; el resto
// del servidor solo usa estas funciones. Falta una prueba completa con credenciales de prueba.

const API = 'https://api.mercadopago.com'

export interface Preapproval {
  id: string
  /** pending (sin medio de pago) | authorized | paused | cancelled (no tiene vuelta atrás) */
  status: string
  external_reference?: string
  init_point?: string
  next_payment_date?: string // ISO
}

export interface AuthorizedPayment {
  id: number | string
  preapproval_id: string
  /**
   * scheduled | processed | recycling | cancelled. Ojo: processed es "cobrado o que excedió los
   * reintentos", así que no dice si se cobró; eso lo dice payment.status.
   */
  status?: string
  /** Fecha en que se intenta (o intentó) el cobro. */
  debit_date?: string
  /** Monto del cobro. */
  transaction_amount?: number | string
  /** El pago del cobro: status 'approved' = aprobado y acreditado (también rejected, pending, refunded…). */
  payment?: { id?: number; status?: string; status_detail?: string }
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

/** Lo que ve quien paga en el checkout y en los avisos: Mercado Pago acepta hasta 60 caracteres. */
export function preapprovalReason(academyName: string): string {
  const text = `Abono de la app — ${academyName.trim()}`
  return text.length <= 60 ? text : `${text.slice(0, 59).trimEnd()}…`
}

/**
 * Crea la suscripción mensual de una academia (sin plan, status pending: la academia elige la
 * tarjeta en el checkout de init_point) y devuelve el link para que pague. Mercado Pago rechaza el
 * pago si payer_email no es el email de la cuenta de Mercado Pago con la que paga.
 */
export function createPreapproval(
  fetcher: MpFetch,
  token: string,
  a: { academyId: string; academyName: string; email: string; amount: number; currency: string; backUrl: string }
): Promise<Preapproval> {
  return mp<Preapproval>(fetcher, token, 'POST', '/preapproval', {
    reason: preapprovalReason(a.academyName),
    external_reference: a.academyId,
    payer_email: a.email,
    back_url: a.backUrl,
    status: 'pending',
    auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: a.amount, currency_id: a.currency }
  })
}

/** Cambia el monto de los próximos cobros de una suscripción (la racha bajó o subió el precio). */
export function updatePreapprovalAmount(fetcher: MpFetch, token: string, id: string, amount: number, currency: string): Promise<Preapproval> {
  return mp<Preapproval>(fetcher, token, 'PUT', `/preapproval/${encodeURIComponent(id)}`, {
    auto_recurring: { transaction_amount: amount, currency_id: currency }
  })
}

/** Cancela una suscripción (no tiene vuelta atrás). Se usa con las que quedaron pendientes con un email equivocado. */
export function cancelPreapproval(fetcher: MpFetch, token: string, id: string): Promise<Preapproval> {
  return mp<Preapproval>(fetcher, token, 'PUT', `/preapproval/${encodeURIComponent(id)}`, { status: 'cancelled' })
}

export function getPreapproval(fetcher: MpFetch, token: string, id: string): Promise<Preapproval> {
  return mp<Preapproval>(fetcher, token, 'GET', `/preapproval/${encodeURIComponent(id)}`)
}

export function getAuthorizedPayment(fetcher: MpFetch, token: string, id: string): Promise<AuthorizedPayment> {
  return mp<AuthorizedPayment>(fetcher, token, 'GET', `/authorized_payments/${encodeURIComponent(id)}`)
}

/**
 * Los cobros de una suscripción, paginados con offset. No se manda limit: Mercado Pago rechaza
 * valores que no le gustan ("Invalid value for limit") y la documentación no dice el máximo, así
 * que se usa su tamaño de página.
 */
export function searchAuthorizedPayments(
  fetcher: MpFetch,
  token: string,
  preapprovalId: string,
  offset = 0
): Promise<{ paging?: { total?: number; offset?: number; limit?: number }; results?: AuthorizedPayment[] }> {
  const q = new URLSearchParams({ preapproval_id: preapprovalId })
  if (offset) q.set('offset', String(offset))
  return mp(fetcher, token, 'GET', `/authorized_payments/search?${q}`)
}

/**
 * Valida que la notificación venga de Mercado Pago, como WebhookSignatureValidator del SDK
 * oficial: encabezado x-signature "ts=…,v1=…" y HMAC-SHA256 (hex) con la clave secreta de los
 * webhooks sobre "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" (lo que falte se omite).
 */
export async function verifyWebhookSignature(opts: { signature: string | null; requestId: string | null; dataId: string; secret: string }): Promise<boolean> {
  if (!opts.signature || !opts.secret) return false
  const parts = Object.fromEntries(
    opts.signature.split(',').map((p) => {
      const [k, ...v] = p.split('=')
      return [k.trim().toLowerCase(), v.join('=').trim()]
    })
  )
  const ts = parts.ts
  const v1 = parts.v1
  if (!ts || !v1) return false
  const dataId = opts.dataId.trim()
  const requestId = opts.requestId?.trim()
  let manifest = dataId ? `id:${dataId};` : ''
  if (requestId) manifest += `request-id:${requestId};`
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

/** Tipo y id de la notificación (llegan en la URL como ?type=…&data.id=…, que es lo que se firma, y también en el cuerpo). */
export function notificationTarget(url: URL, body: Record<string, unknown>): { type: string; dataId: string } | null {
  const data = (body.data ?? {}) as Record<string, unknown>
  const type = String(url.searchParams.get('type') ?? url.searchParams.get('topic') ?? body.type ?? body.topic ?? '')
  const dataId = String(url.searchParams.get('data.id') ?? data.id ?? url.searchParams.get('id') ?? '')
  if (!type || !dataId) return null
  return { type, dataId }
}
