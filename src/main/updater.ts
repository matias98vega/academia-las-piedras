// Actualizaciones automáticas desde GitHub Releases.
// La app busca versiones nuevas al abrir y cada 4 horas y las descarga sola, en segundo plano.
// Cuando está lista, aparece "Reiniciar para actualizar": la app se cierra, se actualiza sin mostrar
// ningún instalador y se vuelve a abrir. Si no se toca el botón, se actualiza sola al cerrar la app.

import { app, BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdaterStatus } from '@shared/types'
import { IPC_UPDATER_EVENT } from '@shared/api'

const { autoUpdater } = electronUpdater

let status: UpdaterStatus = { state: 'idle' }

function emit(next: UpdaterStatus): void {
  status = next
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC_UPDATER_EVENT, status)
}

export function getUpdaterStatus(): UpdaterStatus {
  return status
}

/** Lo que dice la licencia de las actualizaciones. */
export interface UpdatePolicy {
  /** Se pueden buscar e instalar (no con el abono suspendido, ni si se pausaron desde el panel). */
  allowed: boolean
  paused: boolean
  /** También las versiones de prueba. */
  beta: boolean
}

let policy: () => UpdatePolicy = () => ({ allowed: true, paused: false, beta: false })

/** Acomoda el actualizador a la licencia: al arrancar, antes de cada búsqueda y cuando la licencia cambia. */
export function syncUpdaterPolicy(): UpdatePolicy {
  const p = policy()
  if (app.isPackaged) {
    autoUpdater.allowPrerelease = p.beta
    // si ya había una descargada, tampoco se instala al cerrar
    autoUpdater.autoInstallOnAppQuit = p.allowed
  }
  return p
}

export function initUpdater(fromLicense?: () => UpdatePolicy): void {
  if (fromLicense) policy = fromLicense
  if (!app.isPackaged) {
    status = { state: 'disabled', message: 'Las actualizaciones solo funcionan en la app instalada.' }
    return
  }
  autoUpdater.autoDownload = true
  syncUpdaterPolicy()

  autoUpdater.on('checking-for-update', () => {
    // si ya hay algo descargado o disponible, no se pisa ese estado
    if (status.state !== 'downloaded' && status.state !== 'available') emit({ state: 'checking' })
  })
  autoUpdater.on('update-available', (info) => emit({ state: 'available', version: info.version }))
  autoUpdater.on('update-not-available', () => emit({ state: 'not-available' }))
  autoUpdater.on('download-progress', (p) => emit({ state: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => emit({ state: 'downloaded', version: info.version }))
  autoUpdater.on('error', (err) => {
    // sin internet no es un problema: se reintenta en el próximo chequeo
    const offline = /ENOTFOUND|ETIMEDOUT|ECONNREFUSED|ERR_INTERNET_DISCONNECTED|net::/i.test(String(err?.message))
    emit({ state: 'error', message: offline ? 'Sin conexión a internet.' : String(err?.message ?? err) })
  })

  const check = () => (syncUpdaterPolicy().allowed ? autoUpdater.checkForUpdates().catch(() => undefined) : undefined)
  setTimeout(check, 5_000)
  setInterval(check, 4 * 60 * 60 * 1000)
}

export async function checkForUpdates(): Promise<void> {
  if (!app.isPackaged) return
  const p = syncUpdaterPolicy()
  if (!p.allowed) {
    emit({ state: 'error', message: p.paused ? 'Las actualizaciones están en pausa para esta academia.' : 'Las actualizaciones están pausadas porque el abono está suspendido.' })
    return
  }
  await autoUpdater.checkForUpdates().catch(() => undefined)
}

export async function downloadUpdate(): Promise<void> {
  if (!app.isPackaged || !syncUpdaterPolicy().allowed) return
  emit({ state: 'downloading', percent: 0 })
  await autoUpdater.downloadUpdate().catch((e) => emit({ state: 'error', message: String(e?.message ?? e) }))
}

export function installUpdate(): void {
  // isSilent = true: sin pantallas de instalación; isForceRunAfter = true: vuelve a abrir la app sola
  if (status.state === 'downloaded' && syncUpdaterPolicy().allowed) autoUpdater.quitAndInstall(true, true)
}
