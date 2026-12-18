// Accesos directos de Windows con el nombre y el ícono que eligió la academia (Configuración → Escritorio).
// El instalador crea "Gestión de la Academia" en el escritorio y el menú Inicio (y lo vuelve a crear en
// cada actualización); la app los renombra y les pone el ícono al aplicar el cambio y cada vez que abre.

import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { app, BrowserWindow, shell } from 'electron'
import { appDisplayName, buildIco } from '@shared/desktop'

/** El mismo id que el instalador les pone a sus accesos directos (agrupa la ventana en la barra de tareas). */
const APP_ID = 'uy.academialaspiedras.puntuaciones'
const ICON_PREFIX = 'icono-escritorio-'

/** El .ico con el logo de la academia, si se armó uno (está en la carpeta de datos). */
export function desktopIconFile(dataDir: string): string | null {
  try {
    const f = fs.readdirSync(dataDir).find((n) => n.startsWith(ICON_PREFIX) && n.endsWith('.ico'))
    return f ? path.join(dataDir, f) : null
  } catch {
    return null
  }
}

/**
 * Guarda el .ico. El nombre lleva un resumen del contenido: Windows guarda los íconos en caché por
 * archivo, así que uno nuevo con el mismo nombre podía seguir mostrando el viejo.
 */
export function saveDesktopIcon(dataDir: string, pngs: Buffer[]): string {
  const ico = Buffer.from(buildIco(pngs))
  const file = path.join(dataDir, `${ICON_PREFIX}${createHash('sha256').update(ico).digest('hex').slice(0, 10)}.ico`)
  removeDesktopIcons(dataDir, file)
  fs.writeFileSync(file, ico)
  return file
}

export function removeDesktopIcons(dataDir: string, except?: string): void {
  for (const n of fs.readdirSync(dataDir)) {
    const f = path.join(dataDir, n)
    if (n.startsWith(ICON_PREFIX) && n.endsWith('.ico') && f !== except) fs.rmSync(f, { force: true })
  }
}

/** Solo en la app instalada en Windows (en desarrollo, el ejecutable es el de Electron). */
export function desktopSupported(): boolean {
  return app.isPackaged && process.platform === 'win32'
}

function isOurs(lnk: string): boolean {
  try {
    return path.resolve(shell.readShortcutLink(lnk).target).toLowerCase() === path.resolve(process.execPath).toLowerCase()
  } catch {
    return false
  }
}

function shortcutsIn(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((n) => n.toLowerCase().endsWith('.lnk'))
      .map((n) => path.join(dir, n))
      .filter(isOurs)
  } catch {
    return []
  }
}

/**
 * Deja un solo acceso directo nuestro en el escritorio y en el menú Inicio, con el nombre y el ícono
 * elegidos (también borra el que el instalador vuelve a crear al actualizar). Los anclados a la barra de
 * tareas solo cambian el ícono: si se les cambia el nombre, Windows los desancla.
 * `createDesktop`: si no hay ninguno en el escritorio, lo crea (al aplicar desde Configuración).
 */
export function syncShortcuts(o: { name: string; icon: string | null; createDesktop: boolean; strict: boolean }): void {
  const name = appDisplayName(o.name)
  const appData = app.getPath('appData')
  const options = {
    target: process.execPath,
    cwd: path.dirname(process.execPath),
    icon: o.icon ?? process.execPath,
    iconIndex: 0,
    appUserModelId: APP_ID,
    description: name
  }
  const places = [
    { dir: app.getPath('desktop'), create: o.createDesktop, label: 'el escritorio' },
    { dir: path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'), create: false, label: 'el menú Inicio' }
  ]
  for (const p of places) {
    const ours = shortcutsIn(p.dir)
    if (!ours.length && !p.create) continue
    const wanted = path.join(p.dir, `${name}.lnk`)
    if (fs.existsSync(wanted) && !ours.some((f) => f.toLowerCase() === wanted.toLowerCase())) {
      if (o.strict) throw new Error(`Ya hay otro acceso directo que se llama “${name}” en ${p.label}. Elegí otro nombre.`)
      continue
    }
    if (!shell.writeShortcutLink(wanted, 'create', options)) {
      if (o.strict) throw new Error(`No se pudo cambiar el acceso directo en ${p.label}.`)
      continue
    }
    for (const f of ours) if (f.toLowerCase() !== wanted.toLowerCase()) fs.rmSync(f, { force: true })
  }
  // anclados a la barra de tareas: solo el ícono
  for (const f of shortcutsIn(path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar'))) {
    shell.writeShortcutLink(f, 'update', { target: process.execPath, icon: options.icon, iconIndex: 0 })
  }
}

/** El ícono de la ventana (el que se ve en la barra de tareas mientras está abierta). */
export function applyWindowIcon(icon: string | null): void {
  if (!icon) return
  for (const w of BrowserWindow.getAllWindows()) w.setIcon(icon)
}
