import * as React from 'react'
import { resolveShortcuts, SHORTCUT_ACTIONS, shortcutLabel } from '@shared/shortcuts'
import { useApp } from '@/hooks/app-context'

/** El atajo de cada acción (id → combinación o null), con los cambios de Configuración. */
export function useShortcuts(): Record<string, string | null> {
  const { settings } = useApp()
  return React.useMemo(() => resolveShortcuts(settings.shortcuts), [settings.shortcuts])
}

/** Cómo se muestra el atajo de una pantalla ("Ctrl+3"), o undefined si no tiene. */
export function navShortcutLabel(map: Record<string, string | null>, to: string): string | undefined {
  const action = SHORTCUT_ACTIONS.find((a) => a.to === to)
  return (action && shortcutLabel(map[action.id])) || undefined
}
