// Tipos mínimos de Cloudflare Workers y D1 que usa el servidor (así no hace falta instalar
// @cloudflare/workers-types para el typecheck del proyecto).

export interface D1Result<T = Record<string, unknown>> {
  results: T[]
  meta?: { changes?: number }
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>
  run(): Promise<D1Result>
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>
}

export interface Env {
  DB: D1Database
  /** Clave privada Ed25519 (PKCS8 en base64). Secreto: `wrangler secret put LICENSE_PRIVATE_KEY`. */
  LICENSE_PRIVATE_KEY: string
  /** Para el panel de administración. Secreto. */
  ADMIN_TOKEN: string
  /** Access token de Mercado Pago (producción o prueba). Secreto. */
  MP_ACCESS_TOKEN?: string
  /** Clave secreta de las notificaciones (webhooks) de Mercado Pago. Secreto. */
  MP_WEBHOOK_SECRET?: string
  /** Dirección pública de este servidor, sin barra al final (para la vuelta de Mercado Pago). */
  PUBLIC_URL?: string
  /** Días de gracia si falla un cobro, antes de suspender. */
  GRACE_DAYS?: string
  /** Computadoras por academia si no se indica otra cosa. */
  DEFAULT_MAX_DEVICES?: string
  /** Días que vale una licencia sin volver a conectarse. */
  OFFLINE_DAYS?: string
  /** Moneda de Mercado Pago (UYU). */
  CURRENCY?: string
  /** Precio del abono si no se indica otro al crear la academia. */
  DEFAULT_PRICE?: string
  /** Escalones de la racha: "meses:descuento%" separados por coma, ej. "3:5,6:10,12:15". */
  STREAK_TIERS?: string
}

export interface AcademyRow {
  id: string
  name: string
  email: string
  phone: string
  rut: string
  plan: string
  code: string
  max_devices: number
  billing: 'mercadopago' | 'manual' | 'free'
  price: number
  paid_until: string | null
  suspended: number
  mp_preapproval_id: string | null
  mp_status: string | null
  /** 1 = con racha de suscripción; 0 = paga siempre `price` (precio fijo). */
  streak_enabled: number
  /** Último monto que se le puso a la suscripción de Mercado Pago. */
  mp_amount: number | null
  /** Desde cuándo cuenta la racha (ISO); los cobros registrados antes no suman. null = desde siempre. */
  streak_from: string | null
  terms_version: string | null
  terms_accepted_at: string | null
  /** JSON con los módulos deshabilitados, ej. {"accounting":false}; null = todos habilitados. */
  modules: string | null
  updates_paused: number
  update_channel: string
  notes: string
  /** 1 = de prueba: funciona igual, pero no cuenta en el resumen, los pagos ni la actividad del panel. */
  is_test: number
  archived_at: string | null
  created_at: string
  updated_at: string
}

export interface PaymentRow {
  id: string
  academy_id: string
  source: 'mercadopago' | 'manual'
  months: number
  payment_date: string
  paid_until_after: string
  paid_until_before: string | null
  /** null = no se sabe (cobros de antes de guardar el monto). */
  amount: number | null
  note: string
  at: string
}

export interface DeviceRow {
  academy_id: string
  device_id: string
  device_name: string
  app_version: string
  activated_at: string
  last_seen: string
}
