import type { ModuleId } from './types'

/**
 * Atajos de teclado. Cada acción tiene uno de fábrica; en Configuración → Atajos de teclado se
 * cambian (se guardan en `settings.shortcuts`: id → combinación, o null = sin atajo).
 * Una combinación se escribe "Ctrl+Alt+Shift+Tecla" (en ese orden), ej. "Ctrl+4", "F1", "Alt+ArrowLeft".
 */
export interface ShortcutAction {
  id: string
  label: string
  /** Pantalla a la que lleva (las acciones de navegación). */
  to?: string
  /** Si es de un módulo, solo funciona con el módulo prendido. */
  module?: ModuleId
  default: string | null
  group: 'Pantallas' | 'General'
}

// En el orden del menú: Ctrl+1, Ctrl+2… siguen ese orden.
export const SHORTCUT_ACTIONS: ShortcutAction[] = [
  { id: 'nav.todo', label: 'Pendientes', to: '/para-hacer', default: 'Ctrl+1', group: 'Pantallas' },
  { id: 'nav.students', label: 'Alumnos', to: '/', default: 'Ctrl+2', group: 'Pantallas' },
  { id: 'nav.agenda', label: 'Agenda', to: '/agenda', module: 'agenda', default: 'Ctrl+3', group: 'Pantallas' },
  { id: 'nav.exams', label: 'Pruebas', to: '/pruebas', module: 'agenda', default: 'Ctrl+4', group: 'Pantallas' },
  { id: 'nav.permits', label: 'Permisos', to: '/permisos', module: 'permits', default: 'Ctrl+5', group: 'Pantallas' },
  { id: 'nav.payments', label: 'Pagos', to: '/pagos', module: 'payments', default: 'Ctrl+6', group: 'Pantallas' },
  { id: 'nav.accounting', label: 'Contabilidad', to: '/contabilidad', module: 'accounting', default: 'Ctrl+9', group: 'Pantallas' },
  { id: 'nav.sends', label: 'Envíos pendientes', to: '/envios', module: 'sends', default: 'Ctrl+7', group: 'Pantallas' },
  { id: 'nav.statsMonth', label: 'Resumen del mes', to: '/estadisticas/mes', module: 'stats', default: 'Ctrl+8', group: 'Pantallas' },
  { id: 'nav.statsYear', label: 'Resumen del año', to: '/estadisticas/anio', module: 'stats', default: null, group: 'Pantallas' },
  { id: 'nav.statsOverall', label: 'Resumen general', to: '/estadisticas/general', module: 'stats', default: null, group: 'Pantallas' },
  { id: 'nav.help', label: 'Ayuda', to: '/ayuda', default: 'F1', group: 'Pantallas' },
  { id: 'nav.settings', label: 'Configuración', to: '/configuracion', default: 'Ctrl+0', group: 'Pantallas' },
  { id: 'search', label: 'Buscar un alumno o una pantalla', default: 'Ctrl+K', group: 'General' },
  { id: 'toggleMenu', label: 'Achicar o agrandar el menú', default: 'Ctrl+B', group: 'General' },
  { id: 'back', label: 'Volver a la pantalla anterior', default: 'Alt+ArrowLeft', group: 'General' }
]

/** Combinaciones que no se pueden usar: son las de copiar, pegar, deshacer… al escribir. */
export const RESERVED_SHORTCUTS = ['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+Shift+Z', 'Ctrl+W', 'Ctrl+R', 'Ctrl+Shift+I', 'F5', 'F11', 'F12', 'Alt+F4']

/** El atajo de cada acción, con los cambios guardados encima de los de fábrica. */
export function resolveShortcuts(saved: Record<string, string | null> | undefined): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const a of SHORTCUT_ACTIONS) out[a.id] = saved && a.id in saved ? saved[a.id] : a.default
  return out
}

const KEY_NAMES: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ' ': 'Espacio',
  Escape: 'Esc',
  Delete: 'Supr',
  Backspace: 'Retroceso',
  Enter: 'Enter',
  Tab: 'Tab',
  PageUp: 'RePág',
  PageDown: 'AvPág',
  Home: 'Inicio',
  End: 'Fin',
  Insert: 'Insert'
}

/** "Alt+ArrowLeft" → "Alt+←" (para mostrar). */
export function shortcutLabel(combo: string | null | undefined): string {
  if (!combo) return ''
  const parts = combo.split('+')
  const key = parts.pop()!
  return [...parts, KEY_NAMES[key] ?? key].join('+')
}

/** La tecla apretada, sin importar la distribución del teclado (Shift+1 sigue siendo "1"). */
function keyOf(e: Pick<KeyboardEvent, 'key' | 'code'>): string | null {
  const { code, key } = e
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (/^Numpad\d$/.test(code)) return code.slice(6)
  if (/^F\d{1,2}$/.test(key)) return key
  if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock', 'Dead', 'Unidentified'].includes(key)) return null
  if (key.length === 1) return key.toUpperCase()
  return key
}

/** La combinación de una tecla apretada ("Ctrl+Shift+P"), o null si es solo un modificador. */
export function comboFromEvent(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string | null {
  const key = keyOf(e)
  if (!key) return null
  const mods = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : ''].filter(Boolean)
  return [...mods, key].join('+')
}

/**
 * Por qué no sirve esa combinación (o null si sirve): tiene que llevar Ctrl o Alt (si no, se
 * dispararía al escribir), salvo las teclas F.
 */
export function shortcutProblem(combo: string): string | null {
  const parts = combo.split('+')
  const key = parts[parts.length - 1]
  const fKey = /^F\d{1,2}$/.test(key)
  if (!fKey && !parts.includes('Ctrl') && !parts.includes('Alt')) return 'Usá Ctrl o Alt junto con otra tecla (o una tecla F1…F12), así no se dispara al escribir.'
  if (RESERVED_SHORTCUTS.includes(combo)) return `${shortcutLabel(combo)} se usa para otra cosa (copiar, pegar, deshacer…). Elegí otra combinación.`
  if (['Escape', 'Tab', 'Enter'].includes(key)) return 'Esa tecla se usa para moverse por la app. Elegí otra combinación.'
  return null
}
