// Demo web, la parte de los datos: corre en un Web Worker, como el proceso main de Electron.
// La misma lógica (Repo) sobre sql.js, con datos de prueba, sin servidor ni licencia. Lo de cada
// visitante queda en su navegador (IndexedDB). Así las consultas no frenan la pantalla.
// Lo que necesita la página (avisos, imprimir, descargar) vuelve como "efectos" (ver runtime.ts).
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url'
import { Store } from '@main/db'
import { Repo } from '@main/repo'
import { hasDemoData, loadDemoData, removeDemoData } from '@main/demo'
import { buildXlsx } from '@main/xlsx'
import { API_METHODS, UNDOABLE_METHODS, type Api } from '@shared/api'
import type { LicenseView } from '@shared/license'
import { studentSheetHtml } from '@shared/student-sheet'
import { accountingSheetHtml } from '@shared/accounting-sheet'
import { accountingWorkbook, accountingXlsxFileName } from '@shared/accounting-xlsx'
import { consentSheetHtml, TERMS_VERSION } from '@shared/legal'
import { todayIso } from '@shared/format'
import { demoFsSetup } from './shims/fs'
import { loadDemoHistory } from './history'

const DEMO_ACADEMY = 'Academia Demo'
const DB_NAME = 'gestion-academia-demo'
const KEY = 'db'
/** Pasados estos días se arranca de nuevo, así las fechas de los datos de prueba no quedan viejas. */
const KEEP_DAYS = 3

// ---------- guardar en el navegador ----------
function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('kv')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await idb()
  return new Promise((resolve) => {
    const req = db.transaction('kv').objectStore('kv').get(key)
    req.onsuccess = () => resolve(req.result as T)
    req.onerror = () => resolve(undefined)
  })
}
async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await idb()
  await new Promise<void>((resolve) => {
    const tx = db.transaction('kv', 'readwrite')
    tx.objectStore('kv').put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}
async function resetDemo(): Promise<void> {
  try {
    await idbSet(KEY, null)
  } catch {
    /* sin IndexedDB (navegación privada estricta): no hay nada que borrar */
  }
}

let pending: Uint8Array | null = null
let timer: ReturnType<typeof setTimeout> | undefined
function persist(bytes: Uint8Array): void {
  pending = bytes
  clearTimeout(timer)
  timer = setTimeout(() => {
    const b = pending
    pending = null
    if (b) void idbSet(KEY, { bytes: b, day: todayIso() }).catch(() => {})
  }, 400)
}

// ---------- lo que hace la página ----------
export type Effect =
  | { type: 'toast'; title: string; description: string; duration?: number }
  | { type: 'print'; html: string }
  | { type: 'download'; name: string; data: Uint8Array; mime: string }
  | { type: 'reset' }
let effects: Effect[] = []
const download = (name: string, data: Uint8Array, mime: string) => effects.push({ type: 'download', name, data, mime })
const printHtml = (html: string) => effects.push({ type: 'print', html })
const toast = (title: string, o: { description: string; duration?: number }) => effects.push({ type: 'toast', title, ...o })
const notInDemo = (what: string) => () => {
  throw new Error(`${what} no está disponible en la demo web. En la app instalada sí.`)
}
const LOGO_OK = /^data:image\/(png|jpeg);base64,/

// ---------- la app ----------

async function start(): Promise<(method: string, args: unknown[]) => Promise<unknown>> {
  let saved: { bytes: Uint8Array; day: string } | null | undefined = null
  try {
    saved = await idbGet<{ bytes: Uint8Array; day: string } | null>(KEY)
  } catch {
    saved = null
  }
  const fresh = !saved || (Date.parse(todayIso()) - Date.parse(saved.day)) / 86_400_000 > KEEP_DAYS
  demoFsSetup(fresh ? null : saved!.bytes, persist)
  const store = await Store.open('/demo/academia.db', wasmUrl)
  const repo = new Repo(store)
  if (fresh) {
    loadDemoData(repo, todayIso())
    loadDemoHistory(repo, store, todayIso())
    repo.settingsSet({ academyName: DEMO_ACADEMY, academyLogo: '' })
  }

  const license: LicenseView = {
    state: 'active',
    blocked: false,
    academyName: DEMO_ACADEMY,
    plan: 'Demo web',
    paidUntil: null,
    graceUntil: null,
    lastCheck: new Date().toISOString(),
    lastError: null,
    offlineDaysLeft: null,
    streak: null,
    billing: 'free',
    payerEmail: null,
    termsVersion: TERMS_VERSION,
    termsAcceptedAt: new Date().toISOString(),
    modules: null,
    updates: { paused: false, channel: 'stable' },
    termsPending: false
  }
  const dataReset = () => {
    repo.onDbReplaced()
    effects.push({ type: 'reset' })
  }
  const whatsapp = async (text: string, mark: () => void) => {
    mark()
    toast('Mensaje listo para WhatsApp', {
      description: `En la app se abre WhatsApp con el texto ya escrito. En la demo no se manda nada:\n\n${text.length > 220 ? text.slice(0, 220) + '…' : text}`,
      duration: 9000
    })
    return { ok: true }
  }
  const accountingSheet = (unit: 'month' | 'year', period: string, logo: string | null) => {
    const [from, to] = unit === 'month' ? [`${period}-01`, `${period}-31`] : [`${period}-01-01`, `${period}-12-31`]
    const s = repo.settingsGet()
    return {
      academy: s.academyName,
      logo: logo && LOGO_OK.test(logo) ? logo : null,
      currency: s.currency,
      generatedOn: todayIso(),
      unit,
      period,
      showNumbers: s.studentNumbers,
      report: repo.accountingReport(from, to)
    }
  }

  const special: Partial<Record<keyof Api, (...a: never[]) => unknown>> = {
    appInfo: () => ({ version: __APP_VERSION__, dataPath: 'este navegador', isPackaged: true }),
    setNativeTheme: () => undefined,
    undo: () => {
      store.undo()
      dataReset()
    },
    sendWhatsApp: (lessonId: number, text: string) => whatsapp(text, () => repo.markSent(lessonId, 'whatsapp', text)),
    appointmentSendWhatsApp: (id: number, kind: 'appointment' | 'reminder', text: string) => whatsapp(text, () => repo.appointmentMarkSent(id, kind)),
    appointmentSeriesSendWhatsApp: (ids: number[], text: string) => whatsapp(text, () => ids.forEach((id) => repo.appointmentMarkSent(id, 'appointment'))),
    appointmentSeriesMarkSent: (ids: number[]) => ids.forEach((id) => repo.appointmentMarkSent(id, 'appointment')),
    studentSendWhatsApp: (kind: string, ci: string, text: string, ref?: string) =>
      whatsapp(text, () => repo.studentMarkSent(ci, kind as never, ref ?? '')),
    studentMessage: (kind: string, ci: string, ref?: string) => repo.studentMessage(kind as never, ci, ref ?? ''),
    examSetResult: (id: number, result: never, failedPart?: never, finish?: boolean) => repo.examSetResult(id, result, failedPart ?? null, !!finish),
    packageAdd: (ci: string, categoryId: number, q: number, note: string, price?: number | null, packageName?: string | null) =>
      repo.packageAdd(ci, categoryId, q, note, price ?? null, packageName ?? null),

    demoStatus: () => hasDemoData(repo),
    demoLoad: () => {
      loadDemoData(repo, todayIso())
      loadDemoHistory(repo, store, todayIso())
    },
    demoRemove: () => removeDemoData(repo),

    backupNow: notInDemo('El respaldo automático'),
    backupChooseFolder: notInDemo('Elegir una carpeta de respaldos'),
    openDataFolder: notInDemo('Abrir la carpeta de datos'),
    backupExport: () => {
      store.save()
      download(`academia-demo-${todayIso()}.db`, store.db.export(), 'application/octet-stream')
      store.db.run('PRAGMA foreign_keys = ON')
      return 'tus descargas'
    },
    // la página elige el archivo y manda los bytes
    backupRestore: async (bytes?: Uint8Array) => {
      if (!bytes) return false
      await store.replaceWith(bytes, wasmUrl)
      dataReset()
      return true
    },
    studentPdf: (ci: string, categoryId: number | null, logo: string | null) => {
      printHtml(studentSheetHtml({ ...repo.studentSheet(ci, categoryId), logo: logo && LOGO_OK.test(logo) ? logo : null }))
      return null
    },
    accountingPdf: (unit: 'month' | 'year', period: string, logo: string | null) => {
      printHtml(accountingSheetHtml(accountingSheet(unit, period, logo)))
      return null
    },
    accountingXlsx: (unit: 'month' | 'year', period: string) => {
      const sheet = accountingSheet(unit, period, null)
      download(accountingXlsxFileName(sheet), buildXlsx(accountingWorkbook(sheet)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      return null
    },
    legalConsentPdf: (logo: string | null) => {
      printHtml(consentSheetHtml({ academyName: repo.settingsGet().academyName, logo: logo && LOGO_OK.test(logo) ? logo : null }))
      return null
    },
    openPdf: () => undefined,

    updaterStatus: () => ({ state: 'idle' }),
    updaterCheck: () => undefined,
    updaterDownload: () => undefined,
    updaterInstall: () => undefined,

    desktopApply: (input: { name?: string; icon?: string }) => ({
      settings: repo.settingsSet({ desktopName: String(input?.name ?? ''), desktopIcon: input?.icon === 'academy' ? 'academy' : 'app' }),
      applied: false
    }),
    pinReset: () => {
      repo.pinClear()
      return repo.settingsGet()
    },

    licenseStatus: () => license,
    licenseActivate: () => license,
    licenseRefresh: () => license,
    licenseAcceptTerms: () => license,
    licenseRelease: notInDemo('Liberar la licencia'),
    licensePay: notInDemo('El pago del abono')
  }

  return async (method, args) => {
    if (!API_METHODS.includes(method as keyof Api)) throw new Error(`Método desconocido: ${method}`)
    const fn = (special[method as keyof Api] as ((...a: unknown[]) => unknown) | undefined) ??
      ((...a: unknown[]) => (repo as unknown as Record<string, (...x: unknown[]) => unknown>)[method](...a))
    if (!UNDOABLE_METHODS.includes(method as keyof Api)) return fn(...args)
    const before = store.checkpoint()
    const result = await fn(...args)
    store.setUndo(before)
    return result
  }
}

const ready = start()

export type Request = { id: number; method: string; args: unknown[] }
export type Response = { id: number; ok: boolean; result?: unknown; error?: string; effects: Effect[] }

self.onmessage = async (e: MessageEvent<Request>) => {
  const { id, method, args } = e.data
  let res: Response
  try {
    if (method === '__reset') {
      clearTimeout(timer)
      pending = null
      await resetDemo()
      res = { id, ok: true, effects: [] }
    } else {
      const call = await ready
      effects = []
      const result = await call(method, args)
      res = { id, ok: true, result, effects }
    }
  } catch (err) {
    res = { id, ok: false, error: err instanceof Error ? err.message : String(err), effects }
  }
  effects = []
  self.postMessage(res)
}
