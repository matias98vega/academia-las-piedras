import * as React from 'react'
import { toast } from 'sonner'
import { PlusIcon, Trash2Icon } from 'lucide-react'
import type { PricePackage } from '@shared/types'
import { parseNumber } from '@shared/format'
import { api } from '@/lib/api'
import { notifyDeleted } from '@/lib/undo'
import { useConfirm } from '@/components/confirm'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { NumberInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

type Draft = Omit<PricePackage, 'id' | 'sort'> & { id?: number }

function Row({ pkg, onChanged }: { pkg: PricePackage; onChanged: () => void }) {
  const { catalogs, settings, bump } = useApp()
  const [name, setName] = React.useState(pkg.name)
  const [qty, setQty] = React.useState(String(pkg.quantity))
  const [price, setPrice] = React.useState(String(pkg.price).replace('.', ','))
  const [confirm, confirmElement] = useConfirm()
  React.useEffect(() => {
    setName(pkg.name)
    setQty(String(pkg.quantity))
    setPrice(String(pkg.price).replace('.', ','))
  }, [pkg])

  async function save(patch: Partial<Draft>) {
    try {
      await api.pricePackageSave({
        id: pkg.id,
        name,
        quantity: Number(qty) || 1,
        price: parseNumber(price) || 0,
        perClass: pkg.perClass,
        categoryIds: pkg.categoryIds,
        active: pkg.active,
        ...patch
      })
      bump()
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  const blurSave = () => void save({})
  const enter = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()

  return (
    <div className={cn('flex flex-col gap-2 border-b py-3 last:border-0', !pkg.active && 'opacity-60')}>
      <div className="flex items-center gap-2">
        <Input className="flex-1" value={name} onChange={(e) => setName(e.target.value)} onBlur={blurSave} onKeyDown={enter} aria-label="Nombre del paquete" />
        {!pkg.perClass && (
          <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <NumberInput className="w-16" value={qty} onValueChange={(v) => setQty(v.slice(0, 3))} onBlur={blurSave} onKeyDown={enter} aria-label="Clases" />
            clases
          </label>
        )}
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
          {settings.currency}
          <NumberInput className="w-28" decimals value={price} onValueChange={(v) => setPrice(v.slice(0, 10))} onBlur={blurSave} onKeyDown={enter} aria-label="Precio" />
          {pkg.perClass && 'por clase'}
        </label>
        <label className="flex w-24 items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={pkg.active} onCheckedChange={(v) => save({ active: v })} />
          {pkg.active ? 'Activo' : 'Inactivo'}
        </label>
        <Hint label="Borrar el paquete (lo ya vendido no cambia)">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Borrar ${pkg.name}`}
            onClick={async () => {
              if (!(await confirm({ title: `¿Borrar el paquete «${pkg.name}»?`, description: 'Las clases que ya se vendieron con este paquete no cambian.' }))) return
              await api.pricePackageDelete(pkg.id)
              notifyDeleted('Paquete borrado')
              bump()
              onChanged()
            }}
          >
            <Trash2Icon />
          </Button>
        </Hint>
        {confirmElement}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        Para:
        {catalogs.categories
          .filter((c) => c.active)
          .map((c) => {
            const on = pkg.categoryIds.includes(c.id)
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => save({ categoryIds: on ? pkg.categoryIds.filter((x) => x !== c.id) : [...pkg.categoryIds, c.id] })}
                className={cn(
                  'rounded-md border px-2 py-0.5 font-medium transition-colors',
                  on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent hover:text-accent-foreground'
                )}
              >
                {c.name}
              </button>
            )
          })}
        {!pkg.categoryIds.length && <span>(todas las categorías)</span>}
      </div>
    </div>
  )
}

/** Configuración → Pagos: los paquetes que vende la academia. */
export function PackagesEditor() {
  const { dataVersion } = useApp()
  const [list, setList] = React.useState<PricePackage[]>([])
  const load = React.useCallback(() => void api.pricePackagesList(true).then(setList), [])
  React.useEffect(load, [load, dataVersion])

  async function add(perClass: boolean) {
    try {
      await api.pricePackageSave({
        name: perClass ? 'Clase suelta' : `Paquete ${list.filter((p) => !p.perClass).length ? '' : '10 '}clases`.replace('  ', ' '),
        quantity: perClass ? 1 : 10,
        price: 0,
        perClass,
        categoryIds: [],
        active: true
      })
      load()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col">
        {list.map((p) => (
          <Row key={p.id} pkg={p} onChanged={load} />
        ))}
        {!list.length && <p className="py-2 text-sm text-muted-foreground">Todavía no hay paquetes. Agregá los que vende la academia, por ejemplo “Paquete 10 clases”.</p>}
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => add(false)}>
          <PlusIcon /> Agregar paquete
        </Button>
        <Button variant="outline" onClick={() => add(true)}>
          <PlusIcon /> Agregar clase suelta
        </Button>
      </div>
    </div>
  )
}
