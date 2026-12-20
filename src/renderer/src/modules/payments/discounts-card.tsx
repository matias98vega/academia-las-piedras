import * as React from 'react'
import { toast } from 'sonner'
import { PlusIcon, XIcon } from 'lucide-react'
import { cleanDiscountPercents, formatPercent, MAX_DISCOUNT_PERCENTS, roundPercent, validDiscountPercent } from '@shared/discount'
import { parseNumber, sanitizeNumberInput } from '@shared/format'
import { useApp } from '@/hooks/app-context'
import { errorMessage } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'

/** Configuración → Pagos y paquetes → Descuentos: los porcentajes que se ofrecen al registrar un pago. */
export function DiscountsCard() {
  const { settings, saveSettings } = useApp()
  const [draft, setDraft] = React.useState('')
  const list = settings.discountPercents
  const value = parseNumber(draft)
  const full = list.length >= MAX_DISCOUNT_PERCENTS
  const repeated = validDiscountPercent(value) && list.includes(roundPercent(value))

  async function save(next: number[]) {
    try {
      await saveSettings({ discountPercents: cleanDiscountPercents(next) })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function add() {
    if (!validDiscountPercent(value) || repeated || full) return
    await save([...list, value])
    setDraft('')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Descuentos</CardTitle>
        <CardDescription>
          Los porcentajes que se ofrecen al registrar un pago. Se escribe el monto base, se elige el descuento y se cobra lo que queda; el descuento también salda
          la deuda. Al cobrar siempre se puede poner otro porcentaje con “Otro”.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {list.length === 0 && <span className="text-sm text-muted-foreground">No hay descuentos en la lista.</span>}
          {list.map((p) => (
            <span key={p} className="inline-flex animate-fade items-center gap-1 rounded-full border bg-muted/50 py-1 pr-1 pl-3 text-sm font-medium">
              {formatPercent(p)}
              <Button
                variant="ghost"
                size="icon"
                className="size-6 rounded-full"
                aria-label={`Quitar ${formatPercent(p)}`}
                onClick={() => void save(list.filter((x) => x !== p))}
              >
                <XIcon />
              </Button>
            </span>
          ))}
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <InputGroup className="w-28">
            <InputGroupInput
              aria-label="Nuevo descuento"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Ej.: 20"
              value={draft}
              disabled={full}
              onChange={(e) => setDraft(sanitizeNumberInput(e.target.value, true).slice(0, 5))}
            />
            <InputGroupAddon align="inline-end">%</InputGroupAddon>
          </InputGroup>
          <Button type="submit" variant="outline" disabled={!validDiscountPercent(value) || repeated || full}>
            <PlusIcon /> Agregar
          </Button>
          <span className="text-sm text-muted-foreground">
            {full ? `Hasta ${MAX_DISCOUNT_PERCENTS} descuentos.` : repeated ? 'Ya está en la lista.' : draft && !validDiscountPercent(value) ? 'Mayor a 0 y menor a 100.' : ''}
          </span>
        </form>
      </CardContent>
    </Card>
  )
}
