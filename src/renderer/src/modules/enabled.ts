import type { ModuleId } from '@shared/types'
import { useApp } from '@/hooks/app-context'

/** ¿Está prendido el módulo? (archivo aparte para que cualquier componente lo use sin importar todos los módulos) */
export function useModuleEnabled(id: ModuleId): boolean {
  const { settings } = useApp()
  return settings.modules[id] !== false
}
