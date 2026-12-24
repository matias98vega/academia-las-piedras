// Licencias: las reglas compartidas, el servidor y la app hablando entre sí con firmas reales.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { computeLicenseView, normalizeCode, splitToken, encodePayload, streakStep, updatesAllowed, type LicensePayload } from '../src/shared/license'
import { academyStatus, addMonths, extendPaidUntil, newCode, parseStreakTiers, streakMonths, streakPricing, todayUy, type StreakPayment } from '../server/src/rules'
import { handle, syncAllAmounts } from '../server/src/index'
import { TERMS_VERSION } from '../src/shared/legal'
import { hmacHex, preapprovalReason } from '../server/src/mercadopago'
import type { Env } from '../server/src/types'
import { LicenseManager } from '../src/main/license'
import { fakeD1 } from './helpers/fake-d1'

// ---------------- reglas ----------------

describe('códigos de activación', () => {
  it('acepta minúsculas, espacios y guiones', () => {
    expect(normalizeCode(' abcd efgh-jkmn ')).toBe('ABCD-EFGH-JKMN')
  })
  it('rechaza largo equivocado y letras que se confunden', () => {
    expect(normalizeCode('ABCD-EFGH')).toBeNull()
    expect(normalizeCode('ABCD-EFGH-JKM0')).toBeNull() // 0 no está en el alfabeto
    expect(normalizeCode('ABCD-EFGH-JKMI')).toBeNull() // I tampoco
  })
  it('los códigos nuevos tienen la forma correcta y no se repiten', () => {
    const codes = new Set(Array.from({ length: 200 }, () => newCode()))
    expect(codes.size).toBe(200)
    for (const c of codes) expect(normalizeCode(c)).toBe(c)
  })
})

describe('estado del abono', () => {
  const base = { billing: 'mercadopago' as const, suspended: 0 }
  it('al día hasta la fecha pagada inclusive', () => {
    expect(academyStatus({ ...base, paid_until: '2026-12-10' }, '2026-12-10', 15).status).toBe('active')
  })
  it('falló el cobro durante los días de gracia, y después suspendida', () => {
    const s = academyStatus({ ...base, paid_until: '2026-12-10' }, '2026-12-11', 15)
    expect(s).toMatchObject({ status: 'payment_issue', graceUntil: '2026-12-25' })
    expect(academyStatus({ ...base, paid_until: '2026-12-10' }, '2026-12-25', 15).status).toBe('payment_issue')
    expect(academyStatus({ ...base, paid_until: '2026-12-10' }, '2026-12-26', 15).status).toBe('suspended')
  })
  it('sin cargo siempre al día; suspendida a mano pisa todo', () => {
    expect(academyStatus({ billing: 'free', suspended: 0, paid_until: null }, '2030-01-01', 15).status).toBe('active')
    expect(academyStatus({ ...base, suspended: 1, paid_until: '2099-01-01' }, '2026-12-10', 15).status).toBe('suspended')
  })
  it('sumar meses respeta el fin de mes', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
  })
  it('un cobro durante la gracia sigue desde el vencimiento (la gracia no es gratis)', () => {
    expect(extendPaidUntil('2026-12-10', '2026-12-20', 15)).toBe('2027-01-10')
    expect(extendPaidUntil('2026-12-10', '2026-12-25', 15)).toBe('2027-01-10') // último día de gracia
    expect(extendPaidUntil('2026-12-10', '2026-12-05', 15)).toBe('2027-01-10') // pagó antes
  })
  it('si vuelve después de estar suspendida, arranca desde el día del pago', () => {
    expect(extendPaidUntil('2026-12-10', '2026-12-26', 15)).toBe('2027-01-26')
    expect(extendPaidUntil(null, '2026-12-26', 15)).toBe('2027-01-26')
    expect(extendPaidUntil('2026-12-10', '2027-03-01', 15, 3)).toBe('2027-06-01')
  })
  it('la fecha de hoy es la de Uruguay', () => {
    // 01:00 UTC del 10/12 todavía es 9/12 en Montevideo (UTC−3)
    expect(todayUy(new Date('2026-12-10T01:00:00Z'))).toBe('2026-12-09')
  })
})

describe('racha de suscripción', () => {
  const tiers = parseStreakTiers('3:5,6:10,12:15')
  // cobros mensuales seguidos desde el 10/01/2027 (cada uno extiende un mes desde el vencimiento)
  const monthly = (n: number, from = '2027-01-10'): StreakPayment[] =>
    Array.from({ length: n }, (_, i) => ({ payment_date: addMonths(from, i), months: 1, paid_until_after: addMonths(from, i + 1), at: `${addMonths(from, i)}T12:00:00Z` }))

  it('lee los escalones y descarta lo que no entiende', () => {
    expect(tiers).toEqual([
      { months: 3, discount: 5 },
      { months: 6, discount: 10 },
      { months: 12, discount: 15 }
    ])
    expect(parseStreakTiers('12:15, x, 3:5, 0:50, 6:0')).toEqual([
      { months: 3, discount: 5 },
      { months: 12, discount: 15 }
    ])
    expect(parseStreakTiers('')).toEqual([])
  })
  it('precios con base 2100: 2100, 1995, 1890 y 1785 de tope', () => {
    const price = (m: number) => streakPricing(2100, m, tiers, 'UYU').price
    expect([0, 1, 2, 3, 5, 6, 11, 12, 40].map(price)).toEqual([2100, 2100, 2100, 1995, 1995, 1890, 1890, 1785, 1785])
    const s = streakPricing(2100, 4, tiers, 'UYU')
    expect(s).toMatchObject({ months: 4, discount: 5, basePrice: 2100 })
    expect(streakStep(s).next).toEqual({ months: 6, discount: 10, price: 1890 })
    expect(streakStep(streakPricing(2100, 12, tiers, 'UYU')).next).toBeNull()
  })
  it('cuenta los meses seguidos; un pago de varios meses suma todos', () => {
    expect(streakMonths([], 7)).toBe(0)
    expect(streakMonths(monthly(5), 7)).toBe(5)
    const three: StreakPayment = { payment_date: '2027-06-10', months: 3, paid_until_after: '2027-09-10', at: '2027-06-10T12:00:00Z' }
    expect(streakMonths([...monthly(5), three], 7)).toBe(8)
  })
  it('pagar dentro de la gracia conserva la racha; después de la gracia empieza de nuevo', () => {
    const late = (date: string, until: string): StreakPayment => ({ payment_date: date, months: 1, paid_until_after: until, at: `${date}T12:00:00Z` })
    // venció el 10/06 y pagó el 17/06 (último día de gracia)
    expect(streakMonths([...monthly(5), late('2027-06-17', '2027-07-10')], 7)).toBe(6)
    // pagó el 18/06: estuvo suspendida, arranca de cero con ese pago
    expect(streakMonths([...monthly(5), late('2027-06-18', '2027-07-18')], 7)).toBe(1)
  })
  it('los cobros registrados antes de reiniciarla a mano no cuentan', () => {
    expect(streakMonths(monthly(5), 7, '2027-03-15T00:00:00Z')).toBe(2)
  })
})

describe('qué muestra la app', () => {
  const payload: LicensePayload = {
    v: 1,
    academyId: 'a',
    academyName: 'Academia X',
    plan: 'Abono mensual',
    status: 'active',
    paidUntil: '2027-01-10',
    graceUntil: null,
    deviceId: 'd',
    issuedAt: '2026-12-10T12:00:00Z',
    validUntil: '2027-01-09T12:00:00Z',
    graceDays: 7
  }
  const input = { enabled: true, payload: null, now: new Date('2026-12-10T12:00:00Z'), lastCheck: null, lastError: null }

  it('apagadas: como antes, sin bloquear', () => {
    expect(computeLicenseView({ ...input, enabled: false })).toMatchObject({ state: 'disabled', blocked: false })
  })
  it('sin licencia (con datos o sin): pide activar, sin plazo', () => {
    expect(computeLicenseView(input)).toMatchObject({ state: 'needs_activation', blocked: true })
  })
  it('al día y con gracia funciona; suspendida se bloquea', () => {
    expect(computeLicenseView({ ...input, payload })).toMatchObject({ state: 'active', blocked: false, offlineDaysLeft: 30 })
    expect(computeLicenseView({ ...input, payload: { ...payload, status: 'payment_issue' } })).toMatchObject({ state: 'payment_issue', blocked: false })
    expect(computeLicenseView({ ...input, payload: { ...payload, status: 'suspended' } })).toMatchObject({ state: 'suspended', blocked: true })
  })
  it('vence sola sin conectarse: gracia después de la fecha pagada y bloqueo al terminar', () => {
    const long = { ...payload, validUntil: '2027-12-31T00:00:00Z' }
    expect(computeLicenseView({ ...input, payload: long, now: new Date('2027-01-11T15:00:00Z') })).toMatchObject({ state: 'payment_issue', graceUntil: '2027-01-17', blocked: false })
    expect(computeLicenseView({ ...input, payload: long, now: new Date('2027-01-18T15:00:00Z') })).toMatchObject({ state: 'suspended', blocked: true })
  })
  it('sin conectarse más de 30 días se bloquea hasta verificar', () => {
    expect(computeLicenseView({ ...input, payload, now: new Date('2027-01-10T00:00:00Z') })).toMatchObject({ state: 'stale', blocked: true })
  })
  it('si atrasan el reloj se bloquea', () => {
    // la licencia se firmó el 10/12: con la computadora en 01/12 no vale
    expect(computeLicenseView({ ...input, payload, now: new Date('2026-12-01T12:00:00Z') })).toMatchObject({ state: 'clock', blocked: true })
    // ni volver atrás de la última vez que se usó
    expect(computeLicenseView({ ...input, payload, lastSeen: '2026-12-20T12:00:00Z', now: new Date('2026-12-15T12:00:00Z') })).toMatchObject({ state: 'clock', blocked: true })
    // unas horas para atrás (cambio de hora) no es problema
    expect(computeLicenseView({ ...input, payload, lastSeen: '2026-12-10T18:00:00Z', now: new Date('2026-12-10T13:00:00Z') }).blocked).toBe(false)
  })
})

// ---------------- servidor + app ----------------

const ADMIN = 'clave-del-panel'
const MP_SECRET = 'secreto-webhook'

function keys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
  return {
    pub: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    priv: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
  }
}

describe('servidor de licencias con la app', () => {
  let env: Env
  let pub: string
  let now: Date
  let mpCalls: { method: string; url: string; body?: unknown }[]
  let mpResponses: Record<string, unknown>
  let dir: string

  const deps = () => ({
    now: () => now,
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url)
      mpCalls.push({ method: init?.method ?? 'GET', url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      const key = `${init?.method ?? 'GET'} ${u.replace('https://api.mercadopago.com', '')}`
      if (!(key in mpResponses)) return new Response(JSON.stringify({ message: 'no encontrado' }), { status: 404 })
      return new Response(JSON.stringify(mpResponses[key]), { status: 200 })
    }) as typeof fetch
  })
  const server = (req: Request) => handle(req, env, deps())
  const adminCall = async (method: string, route: string, body?: unknown) => {
    const res = await server(new Request(`https://lic.test${route}`, { method, headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }))
    return { status: res.status, data: (await res.json()) as Record<string, any> }
  }
  const app = (name: string) =>
    new LicenseManager({
      file: path.join(dir, name, 'licencia.json'),
      serverUrl: 'https://lic.test',
      publicKey: pub,
      appVersion: '0.18.0',
      deviceName: name,
      now: () => now,
      fetchImpl: ((url: string | URL | Request, init?: RequestInit) => server(new Request(String(url), init))) as typeof fetch
    })

  beforeEach(async () => {
    const k = keys()
    pub = k.pub
    now = new Date('2026-12-10T15:00:00Z')
    mpCalls = []
    mpResponses = {}
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'licencias-'))
    env = { DB: await fakeD1(), LICENSE_PRIVATE_KEY: k.priv, ADMIN_TOKEN: ADMIN, MP_ACCESS_TOKEN: 'TEST-token', MP_WEBHOOK_SECRET: MP_SECRET, PUBLIC_URL: 'https://lic.test' }
  })

  async function newAcademy(extra: Record<string, unknown> = {}) {
    const r = await adminCall('POST', '/admin/academies', { name: 'Academia del Centro', email: 'centro@example.com', ...extra })
    expect(r.status).toBe(200)
    return r.data.academy as { id: string; code: string; paid_until: string; max_devices: number }
  }

  it('el panel pide su clave', async () => {
    const res = await server(new Request('https://lic.test/admin/academies'))
    expect(res.status).toBe(401)
  })

  it('crea la academia con 30 días para configurar el pago y 1 computadora', async () => {
    const a = await newAcademy()
    expect(a.paid_until).toBe('2027-01-09')
    expect(a.max_devices).toBe(1)
    expect(normalizeCode(a.code)).toBe(a.code)
  })

  it('activa, verifica la firma y muestra el estado', async () => {
    const a = await newAcademy()
    const pc = app('notebook')
    expect(pc.view().state).toBe('needs_activation')
    const v = await pc.activate(a.code.toLowerCase().replace(/-/g, ' '))
    expect(v).toMatchObject({ state: 'active', academyName: 'Academia del Centro', paidUntil: '2027-01-09' })
    // queda guardada y se lee de nuevo al abrir la app
    expect(app('notebook').view().state).toBe('active')
  })

  it('términos: se aceptan al activar y queda la constancia; una instalación vieja los acepta después', async () => {
    const a = await newAcademy()
    // activada sin aceptarlos (una app de antes): la app los pide
    const old = app('vieja')
    expect((await old.activate(a.code)).termsPending).toBe(true)
    const v = await old.acceptTerms()
    expect(v).toMatchObject({ termsPending: false, termsVersion: TERMS_VERSION, termsAcceptedAt: now.toISOString() })
    const ev = await adminCall('GET', `/admin/academies/${a.id}`)
    expect(ev.data.academy).toMatchObject({ terms_version: TERMS_VERSION, terms_accepted_at: now.toISOString() })
    expect(JSON.stringify(ev.data.events)).toMatch(/Aceptó los términos/)

    // la app nueva los acepta al activar
    const b = await newAcademy({ name: 'Academia Norte', phone: '098 111 222' })
    const fresh = await app('nueva').activate(b.code, true)
    expect(fresh).toMatchObject({ termsPending: false, termsVersion: TERMS_VERSION })

    // una versión vieja de los términos no se acepta
    const res = await server(new Request('https://lic.test/v1/terms', { method: 'POST', body: JSON.stringify({ academyId: a.id, deviceId: old.deviceId, version: '2000-01-01' }) }))
    expect(res.status).toBe(409)
  })

  it('publica los términos y la política de privacidad', async () => {
    for (const [p, title] of [['/terminos', 'Términos y condiciones de uso'], ['/privacidad', 'Política de privacidad']]) {
      const res = await server(new Request(`https://lic.test${p}`))
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toMatch(/text\/html/)
      expect(await res.text()).toContain(title)
    }
  })

  it('una prueba por academia: avisa si el celular, el RUT o el nombre ya existen', async () => {
    await newAcademy({ phone: '099 123 456' })
    // el mismo celular escrito de otra forma
    const again = await adminCall('POST', '/admin/academies', { name: 'Otra Academia', phone: '+598 99123456' })
    expect(again.status).toBe(409)
    expect(again.data.error).toMatch(/Academia del Centro \(el mismo celular/)
    expect(again.data.error).toMatch(/trialDays/)
    // el mismo nombre con otras mayúsculas y tildes
    expect((await adminCall('POST', '/admin/academies', { name: 'ACADÉMIA  del centro' })).status).toBe(409)
    // sin prueba, o confirmando que es otra academia, se crea
    const noTrial = await adminCall('POST', '/admin/academies', { name: 'Otra Academia', phone: '099123456', trialDays: 0 })
    expect(noTrial.status).toBe(200)
    expect(noTrial.data.academy.paid_until).toBe('2026-12-10')
    expect((await adminCall('POST', '/admin/academies', { name: 'Academia del Centro', force: true })).status).toBe(200)
    // el RUT es opcional; si se carga, también se compara
    await adminCall('POST', '/admin/academies', { name: 'Academia Norte', rut: '21.234.567.0019', trialDays: 0 })
    expect((await adminCall('POST', '/admin/academies', { name: 'Norte Conductores', rut: '212345670019' })).status).toBe(409)
    expect((await adminCall('POST', '/admin/academies', { name: 'Academia Sur', phone: '098 765 432' })).status).toBe(200)
  })

  it('un código equivocado da un mensaje claro', async () => {
    await newAcademy()
    await expect(app('pc').activate('ABCD-EFGH-JKMN')).rejects.toThrow(/no corresponde a ninguna academia/)
    await expect(app('pc').activate('123')).rejects.toThrow(/12 letras y números/)
  })

  it('respeta el límite de computadoras y deja liberar una', async () => {
    const a = await newAcademy()
    const first = app('pc1')
    await first.activate(a.code)
    await expect(app('pc2').activate(a.code)).rejects.toThrow(/ya tiene 1 computadora activada/)
    await first.release()
    // liberada queda bloqueada (con sus datos) hasta activarla de nuevo
    expect(first.view()).toMatchObject({ state: 'needs_activation', blocked: true })
    expect((await app('pc2').activate(a.code)).state).toBe('active')
  })

  it('reactivar la misma computadora no ocupa otro lugar', async () => {
    const a = await newAcademy({ maxDevices: 1 })
    const pc = app('pc')
    await pc.activate(a.code)
    await pc.activate(a.code)
    expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy.devices).toHaveLength(1)
  })

  it('una licencia copiada a otra computadora o modificada no sirve', async () => {
    const a = await newAcademy()
    await app('original').activate(a.code)
    const original = JSON.parse(fs.readFileSync(path.join(dir, 'original', 'licencia.json'), 'utf8'))

    // copiar el archivo a otra computadora: la licencia es para otro deviceId
    const other = app('otra')
    const otherFile = path.join(dir, 'otra', 'licencia.json')
    const otherData = JSON.parse(fs.readFileSync(otherFile, 'utf8'))
    fs.writeFileSync(otherFile, JSON.stringify({ ...otherData, token: original.token }))
    expect(app('otra').view().state).toBe('needs_activation')
    void other

    // cambiar los datos (por ejemplo, la fecha de pago) rompe la firma
    const parts = splitToken(original.token)!
    const forged = `${encodePayload({ ...parts.payload, paidUntil: '2099-12-31' })}.${original.token.split('.')[1]}`
    fs.writeFileSync(path.join(dir, 'original', 'licencia.json'), JSON.stringify({ ...original, token: forged }))
    expect(app('original').view().state).toBe('needs_activation')
  })

  it('pasa a "falló el cobro" y después a suspendida; la app se entera al renovar', async () => {
    const a = await newAcademy()
    const pc = app('pc')
    await pc.activate(a.code)
    now = new Date('2027-01-12T15:00:00Z') // venció el 09/01
    expect((await pc.refresh()).state).toBe('payment_issue')
    expect(pc.view().graceUntil).toBe('2027-01-16')
    now = new Date('2027-01-17T15:00:00Z')
    expect(await pc.refresh()).toMatchObject({ state: 'suspended', blocked: true })
  })

  it('se bloquea al vencer aunque no se conecte', async () => {
    const a = await newAcademy()
    const pc = app('pc')
    await pc.activate(a.code)
    now = new Date('2027-01-17T15:00:00Z') // venció el 09/01 y la gracia terminó el 16/01
    expect(pc.view()).toMatchObject({ state: 'suspended', blocked: true })
  })


  it('sin internet guarda la última licencia; a los 30 días pide conectarse', async () => {
    const a = await newAcademy({ billing: 'free' })
    await app('pc').activate(a.code)
    const offline = new LicenseManager({
      file: path.join(dir, 'pc', 'licencia.json'),
      serverUrl: 'https://lic.test',
      publicKey: pub,
      appVersion: '0.18.0',
      deviceName: 'pc',
      now: () => now,
      fetchImpl: (async () => {
        throw new Error('sin red')
      }) as typeof fetch
    })
    const v = await offline.refresh()
    expect(v.state).toBe('active')
    expect(v.lastError).toMatch(/Sin conexión/)
    now = new Date('2027-01-10T16:00:00Z')
    expect(offline.view()).toMatchObject({ state: 'stale', blocked: true })
  })

  it('si se libera la computadora desde el panel, queda sin licencia pero con sus datos', async () => {
    const a = await newAcademy()
    const pc = new LicenseManager({
      file: path.join(dir, 'pc', 'licencia.json'),
      serverUrl: 'https://lic.test',
      publicKey: pub,
      appVersion: '0.18.0',
      deviceName: 'pc',
      now: () => now,
      fetchImpl: ((url: string | URL | Request, init?: RequestInit) => server(new Request(String(url), init))) as typeof fetch
    })
    await pc.activate(a.code)
    await adminCall('DELETE', `/admin/academies/${a.id}/devices/${pc.deviceId}`)
    const v = await pc.refresh()
    expect(v).toMatchObject({ state: 'needs_activation', blocked: true })
    expect(v.lastError).toMatch(/se liberó/)
  })

  it('un pago por transferencia desde el panel sigue la misma regla', async () => {
    const a = await newAcademy({ billing: 'manual', trialDays: 0 })
    now = new Date('2026-12-15T15:00:00Z') // dentro de los 7 días de gracia
    const r = await adminCall('PATCH', `/admin/academies/${a.id}`, { registerPayment: { months: 2, note: 'transferencia BROU' } })
    expect(r.data.academy.paid_until).toBe('2027-02-10')
    const detail = await adminCall('GET', `/admin/academies/${a.id}`)
    expect(detail.data.events.some((e: { kind: string }) => e.kind === 'payment')).toBe(true)
  })

  it('el panel puede suspender a mano y cambiar el código', async () => {
    const a = await newAcademy()
    const pc = app('pc')
    await pc.activate(a.code)
    const r = await adminCall('PATCH', `/admin/academies/${a.id}`, { suspended: true, newCode: true })
    expect(r.data.academy.code).not.toBe(a.code)
    expect(await pc.refresh()).toMatchObject({ state: 'suspended', blocked: true })
    await expect(app('otra').activate(a.code)).rejects.toThrow(/no corresponde/)
  })

  describe('panel', () => {
    const patch = (id: string, body: unknown) => adminCall('PATCH', `/admin/academies/${id}`, body)

    it('todas las rutas nuevas piden la clave', async () => {
      for (const r of ['config', 'modules', 'payments', 'events', 'summary']) expect((await server(new Request(`https://lic.test/admin/${r}`))).status).toBe(401)
    })

    it('configuración y módulos', async () => {
      expect((await adminCall('GET', '/admin/config')).data).toMatchObject({ graceDays: 7, defaultPrice: 2100, currency: 'UYU', mercadoPagoReady: true, streakTiers: [{ months: 3, discount: 5 }, { months: 6, discount: 10 }, { months: 12, discount: 15 }] })
      expect((await adminCall('GET', '/admin/modules')).data.modules.map((m: { id: string }) => m.id)).toEqual(['agenda', 'permits', 'payments', 'accounting', 'sends', 'stats'])
    })

    it('los pagos guardan el monto, se listan por páginas con el total y no se duplican con requestId', async () => {
      const a = await newAcademy({ billing: 'manual', trialDays: 0 })
      const b = await newAcademy({ name: 'Otra', billing: 'manual', trialDays: 0 })
      const requestId = crypto.randomUUID()
      const pay = { registerPayment: { date: '2026-12-10', amount: 2100, requestId } }
      expect((await patch(a.id, pay)).data.academy.paid_until).toBe('2027-01-10')
      expect((await patch(a.id, pay)).data.academy.paid_until).toBe('2027-01-10')
      await patch(b.id, { registerPayment: { date: '2026-12-09', amount: 1200 } })
      await patch(b.id, { registerPayment: { date: '2026-12-10' } }) // sin monto: no se inventa
      const p1 = (await adminCall('GET', '/admin/payments?limit=2')).data
      expect(p1.totals).toEqual({ count: 3, amount: 3300, withoutAmount: 1, currency: 'UYU' })
      const p2 = (await adminCall('GET', `/admin/payments?limit=2&cursor=${p1.nextCursor}`)).data
      expect([...p1.payments, ...p2.payments].map((p: any) => [p.academy_name, p.amount])).toEqual([['Otra', null], ['Academia del Centro', 2100], ['Otra', 1200]])
      expect(p2.nextCursor).toBeNull()
      expect((await adminCall('GET', '/admin/payments?from=2026-12-10&source=manual')).data.totals.count).toBe(2)
      expect((await adminCall('GET', `/admin/academies/${a.id}/payments`)).data.payments).toHaveLength(1)
      expect((await adminCall('GET', '/admin/payments?from=ayer')).status).toBe(400)
    })

    it('un pago mal cargado no cambia nada', async () => {
      const a = await newAcademy({ billing: 'manual', trialDays: 0 })
      for (const p of [{ months: 0 }, { date: '2026-02-30' }, { amount: -5 }, { requestId: 'x' }]) expect((await patch(a.id, { name: 'Cambiado', registerPayment: p })).status).toBe(400)
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy).toMatchObject({ name: 'Academia del Centro', paid_until: '2026-12-10' })
    })

    it('anular un pago a mano deja el vencimiento como estaba; si no es el último, pide la fecha', async () => {
      const a = await newAcademy({ billing: 'manual', trialDays: 0 })
      await patch(a.id, { registerPayment: { amount: 2100 } })
      await patch(a.id, { registerPayment: { months: 2, amount: 4200 } })
      const list = async () => (await adminCall('GET', `/admin/academies/${a.id}/payments`)).data.payments as { id: string; months: number }[]
      const [last, first] = await list()
      const del = (id: string, q = '') => adminCall('DELETE', `/admin/academies/${a.id}/payments/${id}${q}`)
      expect(await del(first.id)).toMatchObject({ status: 409, data: { needsPaidUntil: true } })
      expect((await del(last.id)).data.academy).toMatchObject({ paid_until: '2027-01-10', streak: { months: 1 } })
      expect((await del(first.id, '?paidUntil=2026-12-20')).data.academy.paid_until).toBe('2026-12-20')
      expect(await list()).toHaveLength(0)
      expect((await del(first.id)).status).toBe(404)
      expect((await adminCall('GET', '/admin/events?kind=payment_void')).data.events).toHaveLength(2)
    })

    it('los módulos y las actualizaciones viajan en la licencia', async () => {
      const a = await newAcademy()
      const pc = app('pc')
      expect((await pc.activate(a.code)).modules).toMatchObject({ accounting: true, stats: true })
      const r = await patch(a.id, { modules: { accounting: false }, updates: { paused: true, channel: 'beta' }, notes: ' Paga en efectivo ' })
      expect(r.data.academy).toMatchObject({ modules: { accounting: false, agenda: true }, updates: { paused: true, channel: 'beta' }, notes: 'Paga en efectivo' })
      const v = await pc.refresh()
      expect(v).toMatchObject({ state: 'active', modules: { accounting: false, agenda: true }, updates: { paused: true, channel: 'beta' } })
      expect(updatesAllowed(v)).toBe(false)
      // se cambia solo lo que viene
      await patch(a.id, { modules: { stats: false }, updates: { paused: false } })
      expect(await pc.refresh()).toMatchObject({ modules: { accounting: false, stats: false }, updates: { paused: false, channel: 'beta' } })
      expect((await patch(a.id, { modules: null })).data.academy.modules.accounting).toBe(true)
      expect((await patch(a.id, { modules: { inventado: false } })).status).toBe(400)
      expect((await patch(a.id, { updates: { channel: 'nightly' } })).status).toBe(400)
    })

    it('dar de baja: sale de la lista, se bloquea y se puede volver atrás', async () => {
      const a = await newAcademy()
      const pc = app('pc')
      await pc.activate(a.code)
      expect((await patch(a.id, { archived: true })).data.academy).toMatchObject({ archived: true, status: 'suspended' })
      expect(await pc.refresh()).toMatchObject({ state: 'suspended', blocked: true })
      await expect(pc.payLink()).rejects.toThrow(/dada de baja/)
      await expect(app('otra').activate(a.code)).rejects.toThrow(/dada de baja/)
      const names = async (q = '') => (await adminCall('GET', `/admin/academies${q}`)).data.academies.length
      expect([await names(), await names('?archived=only'), await names('?archived=all')]).toEqual([0, 1, 1])
      await patch(a.id, { archived: false })
      expect((await pc.refresh()).state).toBe('active')
    })

    it('cancela la suscripción; si Mercado Pago falla, no la da por cancelada', async () => {
      const a = await newAcademy()
      const pc = app('pc')
      await pc.activate(a.code)
      const cancel = () => adminCall('POST', `/admin/academies/${a.id}/mercadopago/cancel`)
      expect((await cancel()).status).toBe(409)
      mpResponses['POST /preapproval'] = { id: 'pre9', status: 'pending', init_point: 'https://www.mercadopago.com.uy/9' }
      await pc.payLink()
      expect((await patch(a.id, { archived: true })).status).toBe(409)
      // pasarla a transferencia no la cancela: el resumen lo avisa
      expect((await patch(a.id, { billing: 'manual' })).data.academy.mpActive).toBe(true)
      expect((await adminCall('GET', '/admin/summary')).data.mpLeftover).toHaveLength(1)
      expect((await cancel()).status).toBe(502)
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy.mpActive).toBe(true)
      mpResponses['PUT /preapproval/pre9'] = { id: 'pre9', status: 'cancelled' }
      expect((await cancel()).data.academy).toMatchObject({ mpActive: false, mp_status: 'cancelled' })
      expect((await adminCall('GET', '/admin/summary')).data.mpLeftover).toHaveLength(0)
    })

    it('resumen: estados, ingreso esperado y lo que vence', async () => {
      await newAcademy({ name: 'De prueba' })
      await newAcademy({ name: 'Sin cargo', billing: 'free' })
      const paid = await newAcademy({ name: 'Paga', billing: 'manual', trialDays: 0, price: 1200, streak: false })
      await patch(paid.id, { registerPayment: { amount: 1200 } })
      await newAcademy({ name: 'Vencida', billing: 'manual', trialDays: 0 })
      now = new Date('2026-12-12T15:00:00Z')
      const s = (await adminCall('GET', '/admin/summary?days=30')).data
      expect(s.counts).toEqual({ total: 4, active: 3, paymentIssue: 1, suspended: 0, trial: 1, free: 1, archived: 0, test: 0 })
      expect(s.expectedMonthly).toEqual({ paying: 1200 + 2100, trial: 2100 })
      expect(s.collectedThisMonth).toEqual({ count: 1, amount: 1200, withoutAmount: 0 })
      expect(s.upcoming.map((x: { name: string }) => x.name)).toEqual(['De prueba', 'Paga'])
      expect(s.inGrace.map((x: { name: string }) => x.name)).toEqual(['Vencida'])
    })

    it('las academias de prueba no cuentan en el resumen, los pagos ni la actividad', async () => {
      const a = await newAcademy({ name: 'Real', billing: 'manual', trialDays: 0 })
      const t = await newAcademy({ name: 'De prueba', billing: 'manual', trialDays: 0, test: true })
      for (const x of [a, t]) await patch(x.id, { registerPayment: { amount: 2100 } })
      const get = async (q: string) => (await adminCall('GET', q)).data
      expect((await get('/admin/academies')).academies.map((x: any) => [x.name, x.test])).toEqual([['De prueba', true], ['Real', false]])
      expect(await get('/admin/summary')).toMatchObject({ counts: { total: 1, active: 1, test: 1 }, expectedMonthly: { paying: 2100 }, collectedThisMonth: { count: 1, amount: 2100 } })
      expect((await get('/admin/summary?test=include')).counts.total).toBe(2)
      expect((await get('/admin/payments')).totals.count).toBe(1)
      expect((await get('/admin/payments?test=include')).totals.count).toBe(2)
      // en su ficha se ve todo
      expect((await get(`/admin/academies/${t.id}/payments`)).totals.count).toBe(1)
      expect((await get('/admin/events')).events.every((e: any) => e.academy_name === 'Real')).toBe(true)
      expect((await patch(t.id, { test: 'sí' })).status).toBe(400)
      expect((await patch(t.id, { test: false })).data.academy.test).toBe(false)
      expect((await get('/admin/summary')).counts).toMatchObject({ total: 2, test: 0 })
    })

    it('la actividad se pagina y se filtra por academia', async () => {
      const a = await newAcademy()
      await newAcademy({ name: 'Otra' })
      await patch(a.id, { notes: 'x' })
      const e1 = (await adminCall('GET', '/admin/events?limit=2')).data
      expect(e1.events.map((e: any) => [e.kind, e.academy_name])).toEqual([['update', 'Academia del Centro'], ['create', 'Otra']])
      expect((await adminCall('GET', `/admin/events?limit=2&cursor=${e1.nextCursor}`)).data).toMatchObject({ events: [{ kind: 'create' }], nextCursor: null })
      expect((await adminCall('GET', `/admin/events?academy=${a.id}&kind=create,payment`)).data.events).toHaveLength(1)
    })
  })

  describe('Mercado Pago', () => {
    it('crea la suscripción con el monto y la moneda, y guarda su id', async () => {
      const a = await newAcademy()
      const pc = app('pc')
      await pc.activate(a.code)
      mpResponses['POST /preapproval'] = { id: 'pre123', status: 'pending', init_point: 'https://www.mercadopago.com.uy/subscriptions/checkout?preapproval_id=pre123' }
      expect(await pc.payLink()).toMatch(/^https:\/\/www\.mercadopago/)
      const sent = mpCalls[0].body as Record<string, any>
      expect(sent).toMatchObject({ external_reference: a.id, payer_email: 'centro@example.com', back_url: 'https://lic.test/gracias' })
      expect(sent.auto_recurring).toMatchObject({ frequency: 1, frequency_type: 'months', transaction_amount: 2100, currency_id: 'UYU' })
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy.mp_preapproval_id).toBe('pre123')
    })

    it('el email de Mercado Pago se pide al pagar, no al dar de alta', async () => {
      const a = await newAcademy({ email: '' })
      const pc = app('pc')
      await pc.activate(a.code)
      expect(pc.view()).toMatchObject({ billing: 'mercadopago', payerEmail: null })
      await expect(pc.payLink()).rejects.toThrow(/Falta el email de tu cuenta de Mercado Pago/)
      await expect(pc.payLink('no-es-un-email')).rejects.toThrow(/no es válido/)
      mpResponses['POST /preapproval'] = { id: 'pre1', status: 'pending', init_point: 'https://www.mercadopago.com.uy/1' }
      expect(await pc.payLink('Centro@Example.com')).toBe('https://www.mercadopago.com.uy/1')
      expect((mpCalls.at(-1)!.body as any).payer_email).toBe('centro@example.com')
      // la app se entera del email (para que la próxima vez aparezca cargado)
      expect((await pc.refresh()).payerEmail).toBe('centro@example.com')

      // vuelve a tocar "Pagar" con el mismo email: la misma suscripción pendiente
      mpResponses['GET /preapproval/pre1'] = { id: 'pre1', status: 'pending', init_point: 'https://www.mercadopago.com.uy/1', external_reference: a.id }
      expect(await pc.payLink('centro@example.com')).toBe('https://www.mercadopago.com.uy/1')

      // estaba mal el email: se cancela la pendiente y se arma otra con el nuevo
      mpResponses['PUT /preapproval/pre1'] = { id: 'pre1', status: 'cancelled' }
      mpResponses['POST /preapproval'] = { id: 'pre2', status: 'pending', init_point: 'https://www.mercadopago.com.uy/2' }
      expect(await pc.payLink('otro@example.com')).toBe('https://www.mercadopago.com.uy/2')
      const put = mpCalls.find((c) => c.method === 'PUT')!
      expect(put.body).toEqual({ status: 'cancelled' })
      expect((mpCalls.at(-1)!.body as any).payer_email).toBe('otro@example.com')
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy).toMatchObject({ email: 'otro@example.com', mp_preapproval_id: 'pre2' })
    })

    it('con la suscripción ya autorizada, cambiar el email no arma otra (solo cambia la tarjeta)', async () => {
      const a = await newAcademy({ email: 'centro@example.com' })
      const pc = app('pc')
      await pc.activate(a.code)
      mpResponses['POST /preapproval'] = { id: 'pre1', status: 'pending', init_point: 'https://www.mercadopago.com.uy/1' }
      await pc.payLink()
      mpResponses['GET /preapproval/pre1'] = { id: 'pre1', status: 'authorized', init_point: 'https://www.mercadopago.com.uy/1', external_reference: a.id }
      expect(await pc.payLink('otro@example.com')).toBe('https://www.mercadopago.com.uy/1')
      expect(mpCalls.filter((c) => c.method === 'POST')).toHaveLength(1)
      expect(mpCalls.filter((c) => c.method === 'PUT')).toHaveLength(0)
    })

    it('por transferencia no hay link de pago ni se pide email', async () => {
      const a = await newAcademy({ billing: 'manual' })
      const pc = app('pc')
      await pc.activate(a.code)
      expect(pc.view()).toMatchObject({ billing: 'manual', payerEmail: null })
      await expect(pc.payLink('x@example.com')).rejects.toThrow(/transferencia/)
    })

    async function notify(type: string, id: string, secret = MP_SECRET) {
      const ts = String(Math.floor(now.getTime() / 1000))
      const requestId = 'req-1'
      const v1 = await hmacHex(secret, `id:${id};request-id:${requestId};ts:${ts};`)
      return server(
        new Request(`https://lic.test/v1/mercadopago?type=${type}&data.id=${id}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': requestId },
          body: JSON.stringify({ type, action: 'created', data: { id } })
        })
      )
    }

    it('un cobro aprobado dentro de la gracia paga desde el vencimiento y la app queda al día', async () => {
      const a = await newAcademy({ trialDays: 0 })
      const pc = app('pc')
      await pc.activate(a.code)
      now = new Date('2026-12-15T15:00:00Z')
      expect((await pc.refresh()).state).toBe('payment_issue')

      mpResponses['GET /authorized_payments/777'] = { id: 777, preapproval_id: 'pre123', debit_date: '2026-12-15T10:00:00Z', transaction_amount: 2100, payment: { status: 'approved' } }
      mpResponses['GET /preapproval/pre123'] = { id: 'pre123', status: 'authorized', external_reference: a.id }
      expect((await notify('subscription_authorized_payment', '777')).status).toBe(200)
      expect((await adminCall('GET', '/admin/payments')).data.payments[0].amount).toBe(2100)

      const v = await pc.refresh()
      // venció el 10/12 y pagó el 15/12: el mes va del 10/12 al 10/01 (los 5 días de gracia se descuentan)
      expect(v).toMatchObject({ state: 'active', paidUntil: '2027-01-10' })
    })

    it('si Mercado Pago avisa dos veces el mismo cobro, se cuenta una sola vez', async () => {
      const a = await newAcademy({ trialDays: 0 })
      mpResponses['GET /authorized_payments/777'] = { id: 777, preapproval_id: 'pre123', debit_date: '2026-12-10T10:00:00Z', payment: { status: 'approved' } }
      mpResponses['GET /preapproval/pre123'] = { id: 'pre123', status: 'authorized', external_reference: a.id }
      await notify('subscription_authorized_payment', '777')
      await notify('subscription_authorized_payment', '777')
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy.paid_until).toBe('2027-01-10')
    })

    it('volviendo a pagar después de suspendida, se desbloquea desde el día del pago', async () => {
      const a = await newAcademy({ trialDays: 0 })
      const pc = app('pc')
      await pc.activate(a.code)
      now = new Date('2027-01-05T15:00:00Z')
      expect(await pc.refresh()).toMatchObject({ state: 'suspended', blocked: true })
      mpResponses['GET /authorized_payments/900'] = { id: 900, preapproval_id: 'pre123', debit_date: '2027-01-05T15:00:00Z', payment: { status: 'approved' } }
      mpResponses['GET /preapproval/pre123'] = { id: 'pre123', status: 'authorized', external_reference: a.id }
      await notify('subscription_authorized_payment', '900')
      expect(await pc.refresh()).toMatchObject({ state: 'active', blocked: false, paidUntil: '2027-02-05' })
    })

    it('rechaza notificaciones sin la firma correcta y no toca nada', async () => {
      const a = await newAcademy({ trialDays: 0 })
      mpResponses['GET /authorized_payments/777'] = { id: 777, preapproval_id: 'pre123', payment: { status: 'approved' } }
      mpResponses['GET /preapproval/pre123'] = { id: 'pre123', status: 'authorized', external_reference: a.id }
      expect((await notify('subscription_authorized_payment', '777', 'otra-clave')).status).toBe(401)
      expect(mpCalls).toHaveLength(0)
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy.paid_until).toBe('2026-12-10')
    })

    it('la racha baja el abono, cambia el monto en Mercado Pago y se pierde al quedar suspendida', async () => {
      const a = await newAcademy({ trialDays: 0 })
      const pc = app('pc')
      await pc.activate(a.code)
      expect(pc.view().streak).toMatchObject({ months: 0, price: 2100, discount: 0 })

      mpResponses['POST /preapproval'] = { id: 'pre123', status: 'pending', init_point: 'https://www.mercadopago.com.uy/x' }
      mpResponses['GET /preapproval/pre123'] = { id: 'pre123', status: 'authorized', external_reference: a.id }
      mpResponses['PUT /preapproval/pre123'] = { id: 'pre123', status: 'authorized' }
      await pc.payLink()
      // tres cobros mensuales, el día que vence cada mes
      for (let i = 0; i < 3; i++) {
        const date = addMonths('2026-12-10', i)
        now = new Date(`${date}T15:00:00Z`)
        mpResponses[`GET /authorized_payments/${100 + i}`] = { id: 100 + i, preapproval_id: 'pre123', debit_date: `${date}T10:00:00Z`, payment: { status: 'approved' } }
        await notify('subscription_authorized_payment', String(100 + i))
      }
      const puts = () => mpCalls.filter((c) => c.method === 'PUT').map((c) => (c.body as any).auto_recurring.transaction_amount)
      // los dos primeros cobros no cambian el monto; al tercero baja a 1995
      expect(puts()).toEqual([1995])
      const v = await pc.refresh()
      expect(v.streak).toMatchObject({ months: 3, price: 1995, discount: 5, basePrice: 2100 })
      expect(v.paidUntil).toBe('2027-03-10')
      const detail = await adminCall('GET', `/admin/academies/${a.id}`)
      expect(detail.data.academy).toMatchObject({ mp_amount: 1995, streak: { months: 3, price: 1995 } })
      expect(detail.data.events.some((e: { kind: string }) => e.kind === 'mp_amount')).toBe(true)

      // no paga más: durante la gracia la conserva, y al quedar suspendida se pierde
      now = new Date('2027-03-15T15:00:00Z')
      await syncAllAmounts(env, deps())
      expect(puts()).toEqual([1995])
      expect((await pc.refresh()).streak?.months).toBe(3)
      now = new Date('2027-03-18T15:00:00Z')
      await syncAllAmounts(env, deps())
      expect(puts()).toEqual([1995, 2100])
      // vuelve a pagar: la racha arranca de nuevo desde 1
      mpResponses['GET /authorized_payments/200'] = { id: 200, preapproval_id: 'pre123', debit_date: '2027-03-18T10:00:00Z', payment: { status: 'approved' } }
      await notify('subscription_authorized_payment', '200')
      expect((await pc.refresh()).streak).toMatchObject({ months: 1, price: 2100 })
      expect(puts()).toEqual([1995, 2100])
    })

    it('una academia con precio fijo paga siempre lo mismo, sin racha', async () => {
      const a = await newAcademy({ trialDays: 0, price: 1200, streak: false })
      const pc = app('pc')
      await pc.activate(a.code)
      expect(pc.view().streak).toBeNull()
      mpResponses['POST /preapproval'] = { id: 'pre123', status: 'pending', init_point: 'https://www.mercadopago.com.uy/x' }
      mpResponses['GET /preapproval/pre123'] = { id: 'pre123', status: 'authorized', external_reference: a.id }
      mpResponses['PUT /preapproval/pre123'] = { id: 'pre123', status: 'authorized' }
      await pc.payLink()
      expect((mpCalls[0].body as any).auto_recurring.transaction_amount).toBe(1200)
      for (let i = 0; i < 12; i++) {
        const date = addMonths('2026-12-10', i)
        now = new Date(`${date}T15:00:00Z`)
        mpResponses[`GET /authorized_payments/${300 + i}`] = { id: 300 + i, preapproval_id: 'pre123', debit_date: `${date}T10:00:00Z`, payment: { status: 'approved' } }
        await notify('subscription_authorized_payment', String(300 + i))
      }
      // un año seguido pagando y el monto nunca cambió
      expect(mpCalls.filter((c) => c.method === 'PUT')).toHaveLength(0)
      const detail = (await adminCall('GET', `/admin/academies/${a.id}`)).data.academy
      expect(detail).toMatchObject({ streak: null, streak_enabled: false, monthlyPrice: 1200, paid_until: '2027-12-10' })
      // si después se le activa la racha, el monto pasa al del escalón (12 meses: 15 % menos de 1200)
      await adminCall('PATCH', `/admin/academies/${a.id}`, { streak: true })
      expect(mpCalls.filter((c) => c.method === 'PUT').map((c) => (c.body as any).auto_recurring.transaction_amount)).toEqual([1020])
    })

    it('suspender a mano hace perder la racha; sin cargo no tiene racha', async () => {
      const a = await newAcademy({ billing: 'manual', trialDays: 0 })
      for (let i = 0; i < 6; i++) {
        now = new Date(`${addMonths('2026-12-10', i)}T15:00:00Z`)
        await adminCall('PATCH', `/admin/academies/${a.id}`, { registerPayment: { months: 1 } })
      }
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy.streak).toMatchObject({ months: 6, price: 1890 })
      await adminCall('PATCH', `/admin/academies/${a.id}`, { suspended: true })
      await adminCall('PATCH', `/admin/academies/${a.id}`, { suspended: false })
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy.streak).toMatchObject({ months: 0, price: 2100 })

      const free = await newAcademy({ name: 'Academia Libre', billing: 'free' })
      const pc = app('libre')
      await pc.activate(free.code)
      expect(pc.view().streak).toBeNull()
    })

    it('"processed" sin pago aprobado (se agotaron los reintentos) no cuenta como cobro', async () => {
      const a = await newAcademy({ trialDays: 0 })
      mpResponses['GET /authorized_payments/779'] = { id: 779, preapproval_id: 'pre123', status: 'processed', retry_attempt: 4, payment: { id: 1, status: 'rejected' } }
      mpResponses['GET /preapproval/pre123'] = { id: 'pre123', status: 'authorized', external_reference: a.id }
      expect((await notify('subscription_authorized_payment', '779')).status).toBe(200)
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy.paid_until).toBe('2026-12-10')
    })

    it('el motivo de la suscripción no pasa de 60 caracteres', () => {
      expect(preapprovalReason('Academia del Centro')).toBe('Abono de la app — Academia del Centro')
      const long = preapprovalReason('Academia de Conductores Profesionales de la Costa de Oro y Canelones')
      expect(long.length).toBeLessThanOrEqual(60)
      expect(long.endsWith('…')).toBe(true)
    })

    it('si el aviso no llega, "verificar" le pregunta a Mercado Pago y registra el cobro (una sola vez)', async () => {
      const a = await newAcademy({ trialDays: 0 })
      const pc = app('pc')
      await pc.activate(a.code)
      mpResponses['POST /preapproval'] = { id: 'pre123', status: 'pending', init_point: 'https://www.mercadopago.com.uy/x' }
      await pc.payLink()
      // pagó, pero Mercado Pago nunca avisó (webhook mal configurado)
      mpResponses['GET /preapproval/pre123'] = { id: 'pre123', status: 'authorized', external_reference: a.id }
      mpResponses['GET /authorized_payments/search?preapproval_id=pre123'] = {
        paging: { total: 2, offset: 0, limit: 12 },
        results: [
          { id: 501, preapproval_id: 'pre123', status: 'processed', debit_date: '2026-12-10T12:00:00Z', payment: { id: 9, status: 'approved' } },
          { id: 502, preapproval_id: 'pre123', status: 'scheduled', debit_date: '2027-01-10T12:00:00Z' }
        ]
      }
      const v = await pc.refresh()
      expect(v).toMatchObject({ state: 'active', paidUntil: '2027-01-10' })
      const detail = (await adminCall('GET', `/admin/academies/${a.id}`)).data
      expect(detail.academy.mp_status).toBe('authorized')
      expect(detail.events.some((e: { kind: string }) => e.kind === 'mp_reconcile')).toBe(true)
      // ya al día: verificar de nuevo no vuelve a preguntar; y el panel no lo cuenta dos veces
      const calls = mpCalls.length
      await pc.refresh()
      expect(mpCalls.length).toBe(calls)
      const again = await adminCall('POST', `/admin/academies/${a.id}/mercadopago`)
      expect(again.status).toBe(200)
      expect(again.data.academy.paid_until).toBe('2027-01-10')
    })

    it('un cobro rechazado no extiende el pago', async () => {
      const a = await newAcademy({ trialDays: 0 })
      mpResponses['GET /authorized_payments/778'] = { id: 778, preapproval_id: 'pre123', payment: { status: 'rejected' } }
      mpResponses['GET /preapproval/pre123'] = { id: 'pre123', status: 'authorized', external_reference: a.id }
      expect((await notify('subscription_authorized_payment', '778')).status).toBe(200)
      expect((await adminCall('GET', `/admin/academies/${a.id}`)).data.academy.paid_until).toBe('2026-12-10')
    })
  })
})
