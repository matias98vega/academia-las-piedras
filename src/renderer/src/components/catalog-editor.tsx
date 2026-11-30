import * as React from 'react'
import { toast } from 'sonner'
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { CATALOG_LABELS, type CatalogItem, type CatalogKind } from '@shared/types'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useConfirm } from '@/components/confirm'
import { notifyDeleted } from '@/lib/undo'

function Row({ item, kind, first, last, onMove, onChanged }: { item: CatalogItem; kind: CatalogKind; first: boolean; last: boolean; onMove: (dir: -1 | 1) => void; onChanged: () => void }) {
  const [name, setName] = React.useState(item.name)
  React.useEffect(() => setName(item.name), [item.name])

  const { catalogs } = useApp()
  const [confirm, confirmElement] = useConfirm()
  async function save(patch: Partial<CatalogItem>) {
    try {
      await api.catalogSave(kind, { id: item.id, name: patch.name ?? item.name, active: patch.active ?? item.active, categoryIds: patch.categoryIds })
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
      setName(item.name)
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

  const toggleCategory = (id: number) => {
    const current = item.categoryIds ?? []
    void save({ categoryIds: current.includes(id) ? current.filter((x) => x !== id) : [...current, id] })
  }

  return (
    <div className={cn('flex flex-col gap-2 border-b py-2 last:border-0', !item.active && 'opacity-60')}>
    {confirmElement}
    <div className="flex items-center gap-2">
      <div className="flex flex-col">
        <Hint label="Subir en la lista" side="left">
          <Button variant="ghost" size="icon" className="size-5" disabled={first} onClick={() => onMove(-1)} aria-label="Subir">
            <ArrowUpIcon className="size-3.5" />
          </Button>
        </Hint>
        <Hint label="Bajar en la lista" side="left">
          <Button variant="ghost" size="icon" className="size-5" disabled={last} onClick={() => onMove(1)} aria-label="Bajar">
            <ArrowDownIcon className="size-3.5" />
          </Button>
        </Hint>
      </div>
      <Input
        className="flex-1"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() !== item.name && save({ name })}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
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
      <div className="flex flex-wrap items-center gap-1.5 pl-7 text-xs text-muted-foreground">
        Se usa para:
        {catalogs.categories
          .filter((c) => c.active)
          .map((c) => {
            const on = (item.categoryIds ?? []).includes(c.id)
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleCategory(c.id)}
                aria-pressed={on}
                className={cn(
                  'rounded-md border px-2 py-0.5 font-medium transition-colors',
                  on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent hover:text-accent-foreground'
                )}
              >
                {c.name}
              </button>
            )
          })}
        {!(item.categoryIds ?? []).length && <span>(todas las categorías)</span>}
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

  async function move(index: number, dir: -1 | 1) {
    const ids = list.map((i) => i.id)
    const j = index + dir
    ;[ids[index], ids[j]] = [ids[j], ids[index]]
    await api.catalogReorder(kind, ids)
    await refreshCatalogs()
  }

  return (
    <div className="flex flex-col gap-4">
      {help && <p className="text-sm text-muted-foreground">{help}</p>}
      <div className="flex flex-col">
        {list.map((item, i) => (
          <Row key={item.id} item={item} kind={kind} first={i === 0} last={i === list.length - 1} onMove={(d) => move(i, d)} onChanged={refreshCatalogs} />
        ))}
      </div>
      <form onSubmit={add} className="flex gap-2">
        <Input placeholder={`Nuevo ${CATALOG_LABELS[kind].singular}…`} value={newName} onChange={(e) => setNewName(e.target.value)} />
        <Button type="submit" variant="outline">
          <PlusIcon /> Agregar
        </Button>
      </form>
    </div>
  )
}
