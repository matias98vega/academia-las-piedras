import * as React from 'react'
import type { CatalogItem, CatalogKind, Settings } from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/types'
import { api } from '@/lib/api'

interface Catalogs {
  categories: CatalogItem[]
  instructors: CatalogItem[]
  class_types: CatalogItem[]
  eval_items: CatalogItem[]
  vehicles: CatalogItem[]
  exam_instances: CatalogItem[]
}

interface AppContextValue {
  settings: Settings
  saveSettings: (patch: Partial<Settings>) => Promise<void>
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

const EMPTY: Catalogs = { categories: [], instructors: [], class_types: [], eval_items: [], vehicles: [], exam_instances: [] }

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
    const kinds: CatalogKind[] = ['categories', 'instructors', 'class_types', 'eval_items', 'vehicles', 'exam_instances']
    const lists = await Promise.all(kinds.map((k) => api.catalogList(k, true)))
    setCatalogs({ categories: lists[0], instructors: lists[1], class_types: lists[2], eval_items: lists[3], vehicles: lists[4], exam_instances: lists[5] })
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
    <AppContext.Provider value={{ settings, saveSettings, catalogs, refreshCatalogs, dataVersion, resetVersion, bump, ready }}>{children}</AppContext.Provider>
  )
}

export function useApp(): AppContextValue {
  const ctx = React.useContext(AppContext)
  if (!ctx) throw new Error('useApp fuera de AppProvider')
  return ctx
}
