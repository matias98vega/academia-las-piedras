import type { UpdaterStatus } from '../shared/types'

declare global {
  interface Window {
    bridge: {
      invoke: (method: string, args: unknown[]) => Promise<unknown>
      /** Colores de los botones de Windows en la barra de título (fondo y símbolos, en #rrggbb). */
      setTitleBarColors?: (color: string, symbolColor: string) => void
      onUpdaterStatus: (cb: (s: UpdaterStatus) => void) => () => void
      onDataReset: (cb: () => void) => () => void
    }
  }
}

export {}
