import type { TemplateKind } from '@shared/types'
import { useApp } from '@/hooks/app-context'
import type { AppModule } from './types'
import { agendaModule } from './agenda'
import { permitsModule } from './permits'
import { paymentsModule } from './payments'

/** Todos los módulos opcionales, en el orden en que aparecen en el menú. */
export const MODULES: AppModule[] = [agendaModule, permitsModule, paymentsModule]

/** Plantillas que existen sin importar los módulos. */
const CORE_TEMPLATE_KINDS: TemplateKind[] = ['lesson']

export function useModules(): AppModule[] {
  const { settings } = useApp()
  return MODULES.filter((m) => settings.modules[m.id] !== false)
}

export { useModuleEnabled } from './enabled'

export function useTemplateKinds(): TemplateKind[] {
  return [...CORE_TEMPLATE_KINDS, ...useModules().flatMap((m) => m.templateKinds ?? [])]
}
