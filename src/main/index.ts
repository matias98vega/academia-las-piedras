import path from 'node:path'
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, shell, dialog } from 'electron'
import { API_METHODS, LICENSE_BLOCKED_METHODS, IPC_INVOKE, IPC_LICENSE_EVENT, IPC_TITLEBAR, TITLEBAR_HEIGHT, UNDOABLE_METHODS, type Api } from '@shared/api'
import type { ThemeMode } from '@shared/types'
import { Store } from './db'
import { Repo } from './repo'
import { createApi } from './api'
import { initUpdater } from './updater'
import { runBackup } from './backup'
import { LicenseManager } from './license'
import { LICENSE_IN_DEV, LICENSE_PUBLIC_KEY, LICENSE_SERVER_URL } from './license-config'
import { updatesAllowed } from '@shared/license'
import os from 'node:os'
import fs from 'node:fs'

// Fechas y textos del sistema en español (ej. el selector de fecha muestra dd/mm/aaaa).
app.commandLine.appendSwitch('lang', 'es-UY')

// En desarrollo, datos aparte: así no se toca la base real de la app instalada
// y las dos pueden estar abiertas a la vez. Va antes del bloqueo de instancia,
// que depende de esta carpeta.
if (!app.isPackaged) app.setPath('userData', `${app.getPath('userData')} (dev)`)

// Hasta la 0.21 la app se llamaba "Academia Las Piedras" y sus datos (la base, los respaldos
// automáticos, la licencia) estaban en una carpeta con ese nombre. La primera vez que abre con el
// nombre nuevo, la carpeta se muda entera: así sigue todo igual y no queda nada duplicado.
// Va antes del bloqueo de instancia, que crea la carpeta nueva.
moveOldDataFolder()

function moveOldDataFolder(): void {
  const target = app.getPath('userData')
  const old = path.join(app.getPath('appData'), app.isPackaged ? 'Academia Las Piedras' : 'Academia Las Piedras (dev)')
  if (fs.existsSync(target) || !fs.existsSync(old)) return
  try {
    fs.renameSync(old, target)
  } catch {
    // si no se puede mover (un archivo en uso), se copia y la vieja queda de respaldo
    try {
      fs.cpSync(old, target, { recursive: true })
    } catch (e) {
      console.error('No se pudo mudar la carpeta de datos', e)
    }
  }
}

// Una sola instancia abierta a la vez (evita que dos ventanas escriban la misma base).
if (!app.requestSingleInstanceLock()) app.quit()

function wasmPath(): string {
  // En la app instalada el .wasm queda fuera del asar (ver asarUnpack en package.json).
  const p = require.resolve('sql.js/dist/sql-wasm.wasm')
  return p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`)
}

let mainWindow: BrowserWindow | null = null

/** Colores iniciales de la barra (los mismos que --sidebar y --foreground); después los manda el renderer. */
function titleBarColors(theme: ThemeMode): { color: string; symbolColor: string } {
  const dark = theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors)
  return dark ? { color: '#141417', symbolColor: '#fafafa' } : { color: '#fafafa', symbolColor: '#09090b' }
}

function createWindow(theme: ThemeMode): void {
  mainWindow = new BrowserWindow({
    // Barra de título propia (la dibuja la app, con el buscador). Los botones de minimizar,
    // maximizar y cerrar siguen siendo los de Windows (acomodar ventanas, bordes redondeados).
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...titleBarColors(theme), height: TITLEBAR_HEIGHT - 1 },
    backgroundColor: titleBarColors(theme).color,
    width: 1280,
    height: 820,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: 'Gestión de la Academia',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  mainWindow.once('ready-to-show', () => mainWindow?.show())

  // Cualquier link externo se abre en el navegador, nunca dentro de la app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !url.startsWith(process.env.ELECTRON_RENDERER_URL ?? '\0')) e.preventDefault()
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app.whenReady().then(async () => {
  if (app.isPackaged) Menu.setApplicationMenu(null)

  const dataDir = app.getPath('userData')
  const dbFile = path.join(dataDir, 'academia.db')
  const backupDir = path.join(dataDir, 'respaldos')

  let store: Store
  try {
    store = await Store.open(dbFile, wasmPath())
  } catch (e) {
    dialog.showErrorBox('No se pudo abrir la base de datos', String((e as Error).message))
    app.quit()
    return
  }
  const repo = new Repo(store)
  // En desarrollo, licencias apagadas salvo que se configure un servidor de prueba (ver license-config.ts).
  const licensed = app.isPackaged || LICENSE_IN_DEV
  const license = new LicenseManager({
    file: path.join(dataDir, 'licencia.json'),
    serverUrl: licensed ? LICENSE_SERVER_URL : '',
    publicKey: LICENSE_PUBLIC_KEY,
    appVersion: app.getVersion(),
    deviceName: os.hostname(),
    onChange: (view) => {
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC_LICENSE_EVENT, view)
    }
  })
  const api = createApi({ store, repo, wasmPath: wasmPath(), backupDir, license })

  ipcMain.handle(IPC_INVOKE, async (_e, method: keyof Api, args: unknown[]) => {
    if (!API_METHODS.includes(method)) throw new Error(`Método desconocido: ${String(method)}`)
    // con la licencia bloqueada solo se puede pagar, verificar, activar o sacar un respaldo
    if (license.isBlocked() && !LICENSE_BLOCKED_METHODS.includes(method)) throw new Error('La app está bloqueada: revisá la licencia.')
    const fn = api[method] as (...a: unknown[]) => Promise<unknown>
    // los borrados guardan una copia antes, para poder "Deshacer" desde el aviso
    if (!UNDOABLE_METHODS.includes(method)) return fn(...(args ?? []))
    const before = store.checkpoint()
    const result = await fn(...(args ?? []))
    store.setUndo(before)
    return result
  })

  // respaldo diario al abrir
  const backup = () => {
    try {
      const s = repo.settingsGet()
      runBackup(dbFile, backupDir, s.backupFolder, s.backupKeep)
    } catch {
      /* un respaldo fallido no debe impedir usar la app */
    }
  }
  backup()
  app.on('before-quit', backup)

  ipcMain.on(IPC_TITLEBAR, (e, colors: { color: string; symbolColor: string }) => {
    BrowserWindow.fromWebContents(e.sender)?.setTitleBarOverlay({ ...colors, height: TITLEBAR_HEIGHT - 1 })
  })
  createWindow(repo.settingsGet().theme)
  initUpdater(() => updatesAllowed(license.view()))
  license.start()
})

app.on('window-all-closed', () => app.quit())
