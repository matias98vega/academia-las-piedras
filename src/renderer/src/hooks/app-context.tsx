import * as React from 'react'
import type { CatalogItem, CatalogKind, Settings } from '@shared/types'
import { CATALOG_KINDS, DEFAULT_SETTINGS } from '@shared/types'
import { api } from '@/lib/api'

type Catalogs = Record<CatalogKind, CatalogItem[]>

interface AppContextValue {
  settings: Settings
  saveSettings: (patch: Partial<Settings>) => Promise<void>
  /** Para métodos que devuelven la configuración ya guardada (como el PIN). */
  applySettings: (s: Settings) => void
  /** Listas completas (incluye inactivos, para poder mostrar nombres de datos viejos). */
  catalogs: Catalogs
  refreshCatalogs: () => Promise<void>
  /** Cambia cuando se restaura un respaldo: las pantallas recargan sus datos. */
  dataVersion: number
  /** Sube cuando la base se reemplaza entera (deshacer, restaurar respaldo): las pantallas se vuelven a armar. */
  resetVersion: number
  /** Avisar que cambiaron turnos/clases para refrescar contadores (barra lateral, calendario). */
  bump: () => void
  ready: boolean
}

const AppContext = React.createContext<AppContextValue | null>(null)

const EMPTY = Object.fromEntries(CATALOG_KINDS.map((k) => [k, []])) as unknown as Catalogs

function applyTheme(mode: Settings['theme']) {
  const dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = React.useState<Settings>(DEFAULT_SETTINGS)
  const [catalogs, setCatalogs] = React.useState<Catalogs>(EMPTY)
  const [dataVersion, setDataVersion] = React.useState(0)
  const [resetVersion, setResetVersion] = React.useState(0)
  const [ready, setReady] = React.useState(false)

  const refreshCatalogs = React.useCallback(async () => {
    const lists = await Promise.all(CATALOG_KINDS.map((k) => api.catalogList(k, true)))
    setCatalogs(Object.fromEntries(CATALOG_KINDS.map((k, i) => [k, lists[i]])) as unknown as Catalogs)
  }, [])

  const load = React.useCallback(async () => {
    const s = await api.settingsGet()
    setSettings(s)
    await refreshCatalogs()
    setReady(true)
  }, [refreshCatalogs])

  React.useEffect(() => {
    void load()
    return window.bridge.onDataReset(() => {
      void load()
      setDataVersion((v) => v + 1)
      setResetVersion((v) => v + 1)
    })
  }, [load])

  // si la licencia cambia los módulos habilitados, el menú se acomoda sin reabrir la app
  React.useEffect(() => window.bridge.onLicenseStatus?.(() => void api.settingsGet().then(setSettings).catch(() => undefined)), [])

  React.useEffect(() => {
    applyTheme(settings.theme)
    void api.setNativeTheme(settings.theme)
    if (settings.theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const fn = () => applyTheme('system')
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [settings.theme])

  const bump = React.useCallback(() => setDataVersion((v) => v + 1), [])

  const saveSettings = React.useCallback(async (patch: Partial<Settings>) => {
    setSettings(await api.settingsSet(patch))
  }, [])

  return (
    <AppContext.Provider value={{ settings, saveSettings, applySettings: setSettings, catalogs, refreshCatalogs, dataVersion, resetVersion, bump, ready }}>{children}</AppContext.Provider>
  )
}

/** La configuración, o la de fábrica si se usa fuera del AppProvider (pantallas de la licencia). */
export function useSettingsOrDefault(): Settings {
  return React.useContext(AppContext)?.settings ?? DEFAULT_SETTINGS
}

export function useApp(): AppContextValue {
  const ctx = React.useContext(AppContext)
  if (!ctx) throw new Error('useApp fuera de AppProvider')
  return ctx
}
