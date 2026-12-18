// Licencia de esta instalación: la guarda, la verifica y la renueva con el servidor de licencias.
//
// Se guarda en un archivo aparte (licencia.json en la carpeta de datos), NO en la base: la base
// viaja en los respaldos, y copiar un respaldo a otra computadora no tiene que copiar la licencia.
// Además la licencia dice para qué equipo es (deviceId), así copiar el archivo tampoco sirve.
//
// Sin internet usa la última licencia guardada. Si el abono vence (pasados los días de gracia), si
// pasa mucho sin conectarse o si el reloj se atrasó, la interfaz se bloquea hasta resolverlo (ver
// computeLicenseView en src/shared/license.ts). Los datos nunca se tocan.

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { computeLicenseView, normalizeCode, splitToken, type LicensePayload, type LicenseView } from '@shared/license'
import { TERMS_VERSION } from '@shared/legal'

/** Cada cuánto se renueva la licencia con el servidor mientras la app está abierta. */
const REFRESH_EVERY_MS = 12 * 60 * 60 * 1000
const REQUEST_TIMEOUT_MS = 15_000

interface LicenseFile {
  deviceId: string
  token: string | null
  lastCheck: string | null
  lastError: string | null
  /** El momento más tardío en que se usó la app, para notar si después se atrasó el reloj. */
  lastSeen: string | null
}

/** Cada cuánto se guarda lastSeen (no hace falta escribir el archivo a cada rato). */
const LAST_SEEN_STEP_MS = 60 * 60 * 1000

export interface LicenseManagerOptions {
  /** Ruta de licencia.json. */
  file: string
  /** Dirección del servidor de licencias. Vacía = licencias apagadas. */
  serverUrl: string
  /** Clave pública Ed25519 del servidor (SPKI en base64). Vacía = licencias apagadas. */
  publicKey: string
  appVersion: string
  deviceName: string
  onChange?: (view: LicenseView) => void
  fetchImpl?: typeof fetch
  now?: () => Date
}

export class LicenseError extends Error {}

export class LicenseManager {
  private data: LicenseFile
  private readonly enabled: boolean
  private readonly key: crypto.KeyObject | null
  private timer: NodeJS.Timeout | null = null
  private readonly fetch: typeof fetch
  private readonly now: () => Date

  constructor(private readonly o: LicenseManagerOptions) {
    this.fetch = o.fetchImpl ?? fetch
    this.now = o.now ?? (() => new Date())
    this.key = o.publicKey ? crypto.createPublicKey({ key: Buffer.from(o.publicKey, 'base64'), format: 'der', type: 'spki' }) : null
    this.enabled = Boolean(o.serverUrl && this.key)
    this.data = this.load()
  }

  get deviceId(): string {
    return this.data.deviceId
  }

  /** Licencia guardada, solo si la firma es válida y es para esta computadora. */
  payload(): LicensePayload | null {
    return this.verify(this.data.token)
  }

  view(): LicenseView {
    const payload = this.payload()
    // se anota hasta dónde llegó el reloj; si después aparece atrasado, se bloquea hasta verificar
    const now = this.now().getTime()
    const seen = this.data.lastSeen ? Date.parse(this.data.lastSeen) : 0
    if (this.enabled && now > seen + LAST_SEEN_STEP_MS) {
      this.data.lastSeen = new Date(now).toISOString()
      this.save()
    }
    return computeLicenseView({
      enabled: this.enabled,
      payload,
      now: this.now(),
      lastSeen: this.data.lastSeen,
      lastCheck: this.data.lastCheck,
      lastError: this.data.lastError
    })
  }

  private blockedCache: { at: number; blocked: boolean } | null = null

  /** Si la app está bloqueada (se recalcula como mucho una vez por minuto: lo consulta cada pedido). */
  isBlocked(): boolean {
    const now = Date.now()
    if (!this.blockedCache || now - this.blockedCache.at > 60_000) this.blockedCache = { at: now, blocked: this.view().blocked }
    return this.blockedCache.blocked
  }

  /** Canjea el código de activación de la academia. `acceptTerms`: marcó que acepta los términos y la privacidad vigentes. */
  async activate(code: string, acceptTerms = false): Promise<LicenseView> {
    this.requireEnabled()
    const normalized = normalizeCode(code)
    if (!normalized) throw new LicenseError('El código tiene 12 letras y números, como ABCD-EFGH-JKMN. Revisalo.')
    const res = await this.call('/v1/activate', { code: normalized, deviceId: this.data.deviceId, deviceName: this.o.deviceName, appVersion: this.o.appVersion, ...(acceptTerms ? { termsVersion: TERMS_VERSION } : {}) })
    this.accept(res)
    return this.changed()
  }

  /** Acepta los términos y la privacidad vigentes (los primeros, o una versión nueva). */
  async acceptTerms(): Promise<LicenseView> {
    this.requireEnabled()
    const current = this.payload()
    if (!current) throw new LicenseError('Primero activá la licencia.')
    const res = await this.call('/v1/terms', { academyId: current.academyId, deviceId: this.data.deviceId, version: TERMS_VERSION })
    this.accept(res)
    return this.changed()
  }

  /** Pide la licencia actualizada. Sin internet no es un error: queda la que había. */
  async refresh(): Promise<LicenseView> {
    const current = this.payload()
    if (!this.enabled || !current) return this.view()
    try {
      const res = await this.call('/v1/refresh', { academyId: current.academyId, deviceId: this.data.deviceId, appVersion: this.o.appVersion })
      this.accept(res)
    } catch (e) {
      if (e instanceof RevokedError) {
        // se liberó este equipo desde el panel (o se dio de baja la academia): queda sin licencia,
        // con los datos intactos, bloqueada hasta activarla de nuevo
        this.data.token = null
      }
      this.data.lastError = (e as Error).message
      this.data.lastCheck = this.now().toISOString()
      this.save()
    }
    return this.changed()
  }

  /** Libera esta computadora (por ejemplo, antes de cambiar de notebook). */
  async release(): Promise<LicenseView> {
    this.requireEnabled()
    const current = this.payload()
    if (current) await this.call('/v1/release', { academyId: current.academyId, deviceId: this.data.deviceId })
    // liberada, esta computadora queda bloqueada hasta activarla de nuevo
    this.data.token = null
    this.data.lastError = null
    this.save()
    return this.changed()
  }

  /** Link de Mercado Pago para pagar o cambiar la tarjeta. */
  async payLink(email?: string): Promise<string> {
    this.requireEnabled()
    const current = this.payload()
    if (!current) throw new LicenseError('Primero activá la licencia.')
    const res = await this.call('/v1/checkout', { academyId: current.academyId, deviceId: this.data.deviceId, ...(email ? { email } : {}) })
    if (typeof res.url !== 'string' || !/^https:\/\//.test(res.url)) throw new LicenseError('El servidor no devolvió un link de pago.')
    // para que la próxima vez el email ya aparezca cargado
    if (email && email !== current.payerEmail) void this.refresh()
    return res.url
  }

  /** Renueva al abrir y cada 12 horas. */
  start(): void {
    if (!this.enabled || this.timer) return
    setTimeout(() => void this.refresh(), 3_000)
    this.timer = setInterval(() => void this.refresh(), REFRESH_EVERY_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  // ---------------- interno ----------------

  private changed(): LicenseView {
    const v = this.view()
    this.blockedCache = { at: Date.now(), blocked: v.blocked }
    this.o.onChange?.(v)
    return v
  }

  private requireEnabled(): void {
    if (!this.enabled) throw new LicenseError('Esta versión de la app no usa licencias.')
  }

  private accept(res: Record<string, unknown>): void {
    const token = typeof res.token === 'string' ? res.token : null
    if (!this.verify(token)) throw new LicenseError('La licencia que mandó el servidor no es válida.')
    this.data.token = token
    // el servidor tiene la hora buena: si el reloj estaba mal y se corrigió, vuelve a valer desde acá
    this.data.lastSeen = this.now().toISOString()
    this.data.lastCheck = this.now().toISOString()
    this.data.lastError = null
    this.save()
  }

  private verify(token: string | null): LicensePayload | null {
    if (!token || !this.key) return null
    const parts = splitToken(token)
    if (!parts) return null
    const ok = crypto.verify(null, Buffer.from(parts.signed, 'ascii'), this.key, Buffer.from(parts.signature))
    if (!ok || parts.payload.deviceId !== this.data.deviceId) return null
    return parts.payload
  }

  private async call(route: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    let res: Response
    try {
      res = await this.fetch(new URL(route, this.o.serverUrl).toString(), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
    } catch {
      throw new LicenseError('Sin conexión con el servidor de licencias. Revisá internet y probá de nuevo.')
    }
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (res.ok) return json
    const message = typeof json.error === 'string' ? json.error : `El servidor de licencias respondió con un error (${res.status}).`
    if (json.revoked === true) throw new RevokedError(message)
    throw new LicenseError(message)
  }

  private load(): LicenseFile {
    try {
      const d = JSON.parse(fs.readFileSync(this.o.file, 'utf8')) as Partial<LicenseFile>
      if (typeof d.deviceId === 'string' && d.deviceId) {
        return {
          deviceId: d.deviceId,
          token: d.token ?? null,
          lastCheck: d.lastCheck ?? null,
          lastError: d.lastError ?? null,
          lastSeen: d.lastSeen ?? null
        }
      }
    } catch {
      /* primera vez, o archivo roto: se arma uno nuevo */
    }
    const fresh: LicenseFile = { deviceId: crypto.randomUUID(), token: null, lastCheck: null, lastError: null, lastSeen: null }
    this.data = fresh
    this.save()
    return fresh
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.o.file), { recursive: true })
    const tmp = `${this.o.file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8')
    fs.renameSync(tmp, this.o.file)
  }
}

class RevokedError extends LicenseError {}
