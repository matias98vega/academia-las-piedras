import type { UpdaterStatus } from '../shared/types'

declare global {
  interface Window {
    bridge: {
      invoke: (method: string, args: unknown[]) => Promise<unknown>
      onUpdaterStatus: (cb: (s: UpdaterStatus) => void) => () => void
      onDataReset: (cb: () => void) => () => void
    }
  }
}

export {}
