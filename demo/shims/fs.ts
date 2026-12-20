// node:fs en la demo web: la base vive en memoria y se guarda en el navegador (IndexedDB).
// Store.open lee con existsSync/readFileSync y Store.save escribe con writeFileSync + renameSync.
let initial: Uint8Array | null = null
let onWrite: ((bytes: Uint8Array) => void) | null = null

export function demoFsSetup(bytes: Uint8Array | null, write: (bytes: Uint8Array) => void): void {
  initial = bytes
  onWrite = write
}

const fs = {
  existsSync: (file: string) => !file.endsWith('.tmp') && initial !== null,
  readFileSync: () => {
    if (!initial) throw new Error('No hay datos guardados.')
    return initial
  },
  writeFileSync: (_file: string, data: Uint8Array) => {
    onWrite?.(new Uint8Array(data))
  },
  renameSync: () => {},
  mkdirSync: () => {},
  copyFileSync: () => {},
  rmSync: () => {}
}
export default fs
export const { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync, copyFileSync, rmSync } = fs
