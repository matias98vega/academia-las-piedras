// Respaldos de la base de datos.
// Se hace una copia por día en la carpeta de datos y, si está configurada, otra en una carpeta externa
// (por ejemplo una carpeta de Google Drive o un pendrive).

import fs from 'node:fs'
import path from 'node:path'

function stamp(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function copyInto(dbFile: string, folder: string, keep: number): string {
  fs.mkdirSync(folder, { recursive: true })
  const target = path.join(folder, `academia-respaldo-${stamp()}.db`)
  fs.copyFileSync(dbFile, target)
  // borrar los más viejos
  const files = fs
    .readdirSync(folder)
    .filter((f) => /^academia-respaldo-\d{4}-\d{2}-\d{2}\.db$/.test(f))
    .sort()
  for (const f of files.slice(0, Math.max(0, files.length - keep))) fs.rmSync(path.join(folder, f), { force: true })
  return target
}

/** Devuelve la ruta del respaldo local y avisa (sin cortar) si falló la carpeta externa. */
export function runBackup(dbFile: string, localFolder: string, externalFolder: string, keep: number): { local: string; externalError?: string } {
  const local = copyInto(dbFile, localFolder, keep)
  if (externalFolder) {
    try {
      copyInto(dbFile, externalFolder, keep)
    } catch (e) {
      return { local, externalError: String((e as Error).message) }
    }
  }
  return { local }
}
