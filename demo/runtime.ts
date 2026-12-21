// Demo web: la app entera corre en el navegador. Los datos (Repo sobre sql.js) viven en un Web
// Worker (demo/worker.ts), como el proceso main de Electron: así las consultas no frenan la
// pantalla. Acá queda el window.bridge que usa la interfaz y lo que solo puede hacer la página:
// avisos, imprimir, descargar y elegir un archivo.
import { toast } from 'sonner'
import type { Effect, Request, Response } from './worker'

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
let nextId = 1
const resetListeners = new Set<() => void>()

worker.onmessage = (e: MessageEvent<Response>) => {
  const { id, ok, result, error, effects } = e.data
  for (const fx of effects) run(fx)
  const w = waiting.get(id)
  if (!w) return
  waiting.delete(id)
  if (ok) w.resolve(result)
  else w.reject(new Error(error))
}
worker.onerror = (e) => console.error('No se pudo iniciar la demo', e.message)

function call(method: string, args: unknown[]): Promise<unknown> {
  const id = nextId++
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker.postMessage({ id, method, args } satisfies Request)
  })
}

/** Borra lo guardado en este navegador (la próxima vez arranca de cero). */
export async function resetDemo(): Promise<void> {
  await call('__reset', [])
}

// ---------- lo que pide el worker ----------
function run(fx: Effect): void {
  if (fx.type === 'toast') toast(fx.title, { description: fx.description, duration: fx.duration })
  else if (fx.type === 'print') printHtml(fx.html)
  else if (fx.type === 'download') download(fx.name, fx.data as BlobPart, fx.mime)
  else if (fx.type === 'reset') for (const fn of resetListeners) fn()
}

function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
/** En la app se guarda un PDF; acá se abre el diálogo de imprimir del navegador ("Guardar como PDF"). */
function printHtml(html: string): void {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  frame.srcdoc = html
  frame.onload = () => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    setTimeout(() => frame.remove(), 60_000)
  }
  document.body.appendChild(frame)
  toast('Se abre el diálogo de imprimir', { description: 'En la app instalada se guarda directo como PDF. Acá elegí “Guardar como PDF”.' })
}
function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

/** Métodos que necesitan algo de la página antes de ir al worker. */
const local: Record<string, (...a: unknown[]) => Promise<unknown>> = {
  copyText: async (text) => navigator.clipboard?.writeText(String(text)),
  backupRestore: async () => {
    const file = await pickFile('.db')
    if (!file) return false
    return call('backupRestore', [new Uint8Array(await file.arrayBuffer())])
  }
}

window.bridge = {
  invoke: (method: string, args: unknown[]) => (local[method] ? local[method](...(args ?? [])) : call(method, args ?? [])),
  setTitleBarColors: () => {},
  onUpdaterStatus: () => () => {},
  onLicenseStatus: () => () => {},
  onDataReset: (cb: () => void) => {
    resetListeners.add(cb)
    return () => resetListeners.delete(cb)
  }
} as unknown as typeof window.bridge
