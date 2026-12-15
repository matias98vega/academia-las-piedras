import * as React from 'react'
import { toast } from 'sonner'
import { GripVerticalIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CATALOG_LABELS, EXAM_MODE_LABELS, METHOD_KIND_LABELS, METHOD_KINDS, type CatalogItem, type CatalogKind, type ExamMode, type MethodKind } from '@shared/types'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useConfirm } from '@/components/confirm'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { notifyDeleted } from '@/lib/undo'

function Row({ item, kind, onChanged }: { item: CatalogItem; kind: CatalogKind; onChanged: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  const [name, setName] = React.useState(item.name)
  React.useEffect(() => setName(item.name), [item.name])
  const [description, setDescription] = React.useState(item.description ?? '')
  React.useEffect(() => setDescription(item.description ?? ''), [item.description])

  const { catalogs } = useApp()
  const [confirm, confirmElement] = useConfirm()
  async function save(patch: Partial<CatalogItem>) {
    try {
      await api.catalogSave(kind, {
        id: item.id,
        name: patch.name ?? item.name,
        active: patch.active ?? item.active,
        categoryIds: patch.categoryIds,
        description: patch.description,
        examMode: patch.examMode,
        methodKinds: patch.methodKinds
      })
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
      setName(item.name)
      setDescription(item.description ?? '')
    }
  }

  async function remove() {
    if (!(await confirm({ title: `¿Eliminar «${item.name}»?`, description: 'Si ya se usó en clases o turnos guardados, queda desactivado en lugar de borrarse.' }))) return
    try {
      const r = await api.catalogDelete(kind, item.id)
      notifyDeleted(r === 'deleted' ? `«${item.name}» eliminado` : 'Ya se usó en datos guardados, así que quedó desactivado en lugar de borrarse.')
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }


  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('relative flex flex-col gap-2 border-b bg-card py-2 last:border-0', !item.active && 'opacity-60', isDragging && 'z-10 rounded-md opacity-90 shadow-lg ring-1 ring-border')}
    >
    {confirmElement}
    <div className="flex items-center gap-2">
      <Hint label="Arrastrá para cambiar el orden" side="left" open={isDragging ? false : undefined}>
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing"
          aria-label={`Mover ${item.name}`}
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon className="size-4" />
        </button>
      </Hint>
      <Input
        className={kind === 'exam_instances' ? 'w-32 font-medium' : 'flex-1'}
        aria-label={kind === 'exam_instances' ? 'Sigla' : 'Nombre'}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() !== item.name && save({ name })}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {kind === 'exam_instances' && (
        <Input
          className="flex-1"
          aria-label="Qué significa"
          placeholder="Qué significa (ej. Repite el práctico)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => description.trim() !== (item.description ?? '') && save({ description })}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      )}
      <label className="flex w-28 items-center gap-2 text-sm text-muted-foreground">
        <Switch checked={item.active} onCheckedChange={(v) => save({ active: v })} />
        {item.active ? 'Activo' : 'Inactivo'}
      </label>
      <Hint label="Eliminar">
        <Button variant="ghost" size="icon" onClick={remove} aria-label={`Eliminar ${item.name}`}>
          <Trash2Icon />
        </Button>
      </Hint>
    </div>
    {kind === 'vehicles' && (
      <div className="flex flex-wrap items-center gap-1.5 pl-9 text-xs text-muted-foreground">
        Se usa para:
        <ToggleGroup
          type="multiple"
          variant="outline"
          size="sm"
          className="gap-1"
          value={(item.categoryIds ?? []).map(String)}
          onValueChange={(v) => void save({ categoryIds: v.map(Number) })}
          aria-label="Categorías en que se usa"
        >
          {catalogs.categories
            .filter((c) => c.active)
            .map((c) => (
              <ToggleGroupItem key={c.id} value={String(c.id)} className={cn('h-6 min-w-6 px-2 text-xs', TOGGLE_ON_PRIMARY)}>
                {c.name}
              </ToggleGroupItem>
            ))}
        </ToggleGroup>
        {!(item.categoryIds ?? []).length && <span>(todas las categorías)</span>}
      </div>
    )}
    {kind === 'exam_instances' && (
      <div className="flex flex-wrap items-center gap-1.5 pl-9 text-xs text-muted-foreground">
        Rinde:
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          className="gap-1"
          value={item.examMode ?? 'theory_practice'}
          onValueChange={(v) => v && void save({ examMode: v as ExamMode })}
          aria-label="Qué rinde"
        >
          {(Object.keys(EXAM_MODE_LABELS) as ExamMode[]).map((m) => (
            <ToggleGroupItem key={m} value={m} className={cn('h-6 px-2 text-xs', TOGGLE_ON_PRIMARY)}>
              {EXAM_MODE_LABELS[m]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    )}
    {kind === 'payment_methods' && (
      <div className="flex flex-wrap items-center gap-1.5 pl-9 text-xs text-muted-foreground">
        Sirve para:
        <ToggleGroup
          type="multiple"
          variant="outline"
          size="sm"
          className="gap-1"
          value={item.methodKinds ?? ['other']}
          onValueChange={(v) => v.length > 0 && void save({ methodKinds: v as MethodKind[] })}
          aria-label="Para qué tipos de pago sirve"
        >
          {METHOD_KINDS.map((m) => (
            <ToggleGroupItem key={m} value={m} className={cn('h-6 px-2 text-xs', TOGGLE_ON_PRIMARY)}>
              {METHOD_KIND_LABELS[m]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    )}
    </div>
  )
}

export function CatalogEditor({ kind, help }: { kind: CatalogKind; help?: string }) {
  const { catalogs, refreshCatalogs } = useApp()
  const list = catalogs[kind]
  const [newName, setNewName] = React.useState('')

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim()) return
    try {
      await api.catalogSave(kind, { name: newName })
      setNewName('')
      await refreshCatalogs()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  // orden local mientras se guarda, para que la fila no "salte" al soltarla
  const [order, setOrder] = React.useState<CatalogItem[] | null>(null)
  React.useEffect(() => setOrder(null), [list])
  const items = order ?? list
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))

  async function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const from = items.findIndex((i) => i.id === active.id)
    const to = items.findIndex((i) => i.id === over.id)
    const next = arrayMove(items, from, to)
    setOrder(next)
    try {
      await api.catalogReorder(kind, next.map((i) => i.id))
      await refreshCatalogs()
    } catch (e) {
      setOrder(null)
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {help && <p className="text-sm text-muted-foreground">{help}</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={onDragEnd} accessibility={{ screenReaderInstructions: { draggable: 'Para mover, apretá espacio, usá las flechas y volvé a apretar espacio para soltar.' } }}>
        <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <div className="flex flex-col">
            {items.map((item) => (
              <Row key={item.id} item={item} kind={kind} onChanged={refreshCatalogs} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <form onSubmit={add} className="flex gap-2">
        <Input placeholder={CATALOG_LABELS[kind].placeholder} value={newName} onChange={(e) => setNewName(e.target.value)} />
        <Button type="submit" variant="outline">
          <PlusIcon /> Agregar
        </Button>
      </form>
    </div>
  )
}
