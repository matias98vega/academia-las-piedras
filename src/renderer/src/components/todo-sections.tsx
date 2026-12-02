import * as React from 'react'
import { toast } from 'sonner'
import {
  BellIcon,
  CalendarCheckIcon,
  CalendarX2Icon,
  ClipboardCheckIcon,
  FileBadgeIcon,
  GripVerticalIcon,
  PartyPopperIcon,
  SendIcon,
  UserRoundSearchIcon,
  WalletIcon
} from 'lucide-react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { MODULE_INFO, todoSectionsOrder, type ModuleId, type TodoSectionId, type TodoSectionSetting } from '@shared/types'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Hint } from '@/components/ui/tooltip'
import { Switch } from '@/components/ui/switch'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** Nombre, explicación e ícono de cada sección de "Para hacer" (pantalla y configuración). */
export const TODO_SECTION_META: Record<TodoSectionId, { title: string; description: string; icon: React.ElementType; module: ModuleId | null }> = {
  reschedule: {
    title: 'Clases para reagendar',
    description: 'Caen en una ausencia del instructor: cambiá el día o el instructor.',
    icon: CalendarX2Icon,
    module: 'agenda'
  },
  examResults: { title: 'Resultados de pruebas', description: 'Pruebas que ya pasaron y falta cargar si aprobó.', icon: ClipboardCheckIcon, module: 'agenda' },
  reminders: { title: 'Recordatorios', description: 'Clases de hoy y del próximo día hábil a las que no se les mandó el recordatorio.', icon: BellIcon, module: 'agenda' },
  permits: { title: 'Avisos de permiso', description: 'Permisos de práctica que vencen pronto o ya vencieron.', icon: FileBadgeIcon, module: 'permits' },
  lessonSends: { title: 'Resúmenes de clase', description: 'Clases cargadas que todavía no se le mandaron al alumno.', icon: SendIcon, module: 'sends' },
  confirmations: {
    title: 'Confirmaciones',
    description: 'Turnos de las próximas 2 semanas a los que todavía no se les mandó la confirmación al alumno por WhatsApp.',
    icon: CalendarCheckIcon,
    module: 'agenda'
  },
  congrats: { title: 'Felicitaciones', description: 'Aprobaron la prueba y todavía no se los felicitó.', icon: PartyPopperIcon, module: 'agenda' },
  debts: { title: 'Pagos por recordar', description: 'Deben algo y no se les recordó el pago en la última semana.', icon: WalletIcon, module: 'payments' },
  waiting: {
    title: 'Sin próxima clase',
    description: 'Tienen clases contratadas y nada agendado: conviene contactarlos.',
    icon: UserRoundSearchIcon,
    module: 'agenda'
  }
}

/** El orden y el destacado de las secciones, como están en la configuración. */
export function useTodoSections(): TodoSectionSetting[] {
  const { settings } = useApp()
  return React.useMemo(() => todoSectionsOrder(settings.todoSections), [settings.todoSections])
}

function SectionRow({ s, onHighlight }: { s: TodoSectionSetting; onHighlight: (v: boolean) => void }) {
  const { settings } = useApp()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: s.id })
  const meta = TODO_SECTION_META[s.id]
  const off = meta.module !== null && settings.modules[meta.module] === false
  const Icon = meta.icon
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('relative flex items-center gap-3 border-b bg-card py-3 last:border-0', isDragging && 'z-10 rounded-md opacity-90 shadow-lg ring-1 ring-border')}
    >
      <Hint label="Arrastrá para cambiar el orden" side="left" open={isDragging ? false : undefined}>
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing"
          aria-label={`Mover ${meta.title}`}
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon className="size-4" />
        </button>
      </Hint>
      <Icon className={cn('size-4 shrink-0', s.highlight ? 'text-warning' : 'text-muted-foreground')} />
      <span className={cn('flex min-w-0 flex-1 flex-col', off && 'opacity-60')}>
        <span className="text-sm font-medium">
          {meta.title}
          {off && <span className="ml-2 text-xs font-normal text-muted-foreground">(módulo {MODULE_INFO[meta.module!].name} apagado)</span>}
        </span>
        <span className="text-xs text-muted-foreground">{meta.description}</span>
      </span>
      <label className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
        <Switch checked={s.highlight} onCheckedChange={onHighlight} aria-label={`Destacar ${meta.title}`} />
        Destacar
      </label>
    </div>
  )
}

/** Configuración → Para hacer: el orden de las secciones (arrastrando) y cuáles se destacan. */
export function TodoSettings() {
  const { saveSettings } = useApp()
  const saved = useTodoSections()
  // orden local mientras se guarda, para que la fila no "salte" al soltarla
  const [order, setOrder] = React.useState<TodoSectionSetting[] | null>(null)
  React.useEffect(() => setOrder(null), [saved])
  const items = order ?? saved
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))

  async function save(next: TodoSectionSetting[]) {
    setOrder(next)
    try {
      await saveSettings({ todoSections: next })
    } catch (e) {
      setOrder(null)
      toast.error(errorMessage(e))
    }
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    void save(arrayMove(items, items.findIndex((i) => i.id === active.id), items.findIndex((i) => i.id === over.id)))
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Para hacer</CardTitle>
        <CardDescription>El orden en que aparecen los pendientes. Las destacadas se marcan en naranja: son las que conviene resolver primero.</CardDescription>
      </CardHeader>
      <CardContent>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragEnd={onDragEnd}
          accessibility={{ screenReaderInstructions: { draggable: 'Para mover, apretá espacio, usá las flechas y volvé a apretar espacio para soltar.' } }}
        >
          <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <div className="flex flex-col">
              {items.map((s) => (
                <SectionRow key={s.id} s={s} onHighlight={(v) => void save(items.map((x) => (x.id === s.id ? { ...x, highlight: v } : x)))} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </CardContent>
    </Card>
  )
}
