import { contextBridge, ipcRenderer } from 'electron'
import { IPC_DATA_RESET, IPC_INVOKE, IPC_LICENSE_EVENT, IPC_TITLEBAR, IPC_UPDATER_EVENT } from '@shared/api'
import type { UpdaterStatus } from '@shared/types'
import type { LicenseView } from '@shared/license'

const bridge = {
  invoke: (method: string, args: unknown[]) => ipcRenderer.invoke(IPC_INVOKE, method, args),
  setTitleBarColors: (color: string, symbolColor: string) => ipcRenderer.send(IPC_TITLEBAR, { color, symbolColor }),
  onUpdaterStatus: (cb: (s: UpdaterStatus) => void) => {
    const fn = (_: unknown, s: UpdaterStatus) => cb(s)
    ipcRenderer.on(IPC_UPDATER_EVENT, fn)
    return () => ipcRenderer.removeListener(IPC_UPDATER_EVENT, fn)
  },
  onLicenseStatus: (cb: (v: LicenseView) => void) => {
    const fn = (_: unknown, v: LicenseView) => cb(v)
    ipcRenderer.on(IPC_LICENSE_EVENT, fn)
    return () => ipcRenderer.removeListener(IPC_LICENSE_EVENT, fn)
  },
  onDataReset: (cb: () => void) => {
    const fn = () => cb()
    ipcRenderer.on(IPC_DATA_RESET, fn)
    return () => ipcRenderer.removeListener(IPC_DATA_RESET, fn)
  }
}

contextBridge.exposeInMainWorld('bridge', bridge)

export type Bridge = typeof bridge
