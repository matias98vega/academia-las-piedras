import { METHOD_KIND_LABELS, METHOD_KINDS, type MethodKind } from '@shared/types'
import { cn } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { CatalogEditor } from '@/components/catalog-editor'
import { Field } from '@/components/field'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

/** Cómo se pagó: el tipo (contado, débito…) y con qué (Efectivo, Visa, BBVA…). */
export interface MethodChoice {
  kind: MethodKind | ''
  method: string
}

/** Medios de pago activos (Configuración → Pagos y paquetes), con los tipos para los que sirve cada uno. */
export function usePaymentMethods(current?: string) {
  const { catalogs } = useApp()
  const all = catalogs.payment_methods
  const kindsOf = (name: string): MethodKind[] => all.find((m) => m.name === name)?.methodKinds ?? []
  const list = all.filter((m) => m.active || m.name === current)
  /** Tipos que tienen al menos un medio activo, en orden. */
  const kinds = METHOD_KINDS.filter((k) => all.some((m) => m.active && (m.methodKinds ?? ['other']).includes(k)))
  /** Medios activos que sirven para ese tipo (y el ya elegido, aunque esté apagado o sea de otro tipo). */
  const optionsFor = (kind: MethodKind | '', keep?: string): string[] => {
    const names = kind ? all.filter((m) => m.active && (m.methodKinds ?? ['other']).includes(kind)).map((m) => m.name) : []
    if (keep && !names.includes(keep)) names.push(keep)
    return names
  }
  /** Lo que se elige de entrada: el primer tipo (contado) y su primer medio. */
  const initial = (): MethodChoice => {
    const kind = kinds[0] ?? ''
    return { kind, method: optionsFor(kind)[0] ?? '' }
  }
  /** Lo guardado; si es de antes y no tiene tipo, el primero del medio. */
  const choice = (method: string, kind?: MethodKind): MethodChoice => (method ? { kind: kind ?? kindsOf(method)[0] ?? 'other', method } : initial())
  return { list, first: list[0]?.name ?? '', kindsOf, kinds, optionsFor, initial, choice }
}

/** Cómo se llama el segundo paso según el tipo. */
function methodLabel(kind: MethodKind | ''): string {
  if (kind === 'debit' || kind === 'credit') return 'Tarjeta'
  if (kind === 'transfer') return 'Banco o billetera'
  return 'Medio'
}

/** Si el selector del medio se ve (con un solo medio para ese tipo, como Efectivo, no hace falta). */
export function methodPickerHasSelect(methods: ReturnType<typeof usePaymentMethods>, value: MethodChoice): boolean {
  return methods.optionsFor(value.kind, value.method).length > 1
}

/**
 * Forma de pago en dos pasos: primero el tipo (Contado, Débito, Crédito, Transferencia) y después,
 * si hay más de uno, con qué (Visa o Mastercard; BBVA, Itaú, BROU o Mercado Pago). Va adentro de una
 * grilla de dos columnas: el tipo ocupa las dos y el medio una.
 */
export function MethodPicker({ value, onChange, label = 'Forma de pago' }: { value: MethodChoice; onChange: (v: MethodChoice) => void; label?: string }) {
  const methods = usePaymentMethods(value.method)
  const kinds = value.kind && !methods.kinds.includes(value.kind) ? METHOD_KINDS.filter((k) => k === value.kind || methods.kinds.includes(k)) : methods.kinds
  const options = methods.optionsFor(value.kind, value.method)

  function pickKind(kind: MethodKind) {
    const opts = methods.optionsFor(kind)
    onChange({ kind, method: opts.includes(value.method) ? value.method : (opts[0] ?? '') })
  }

  if (!kinds.length) {
    return <p className="col-span-2 rounded-md border border-dashed p-3 text-sm text-muted-foreground">Primero agregá los medios de pago en Configuración → Pagos y paquetes.</p>
  }
  return (
    <>
      <Field label={label} className="col-span-2">
        <ToggleGroup type="single" variant="outline" className="flex w-full" value={value.kind} onValueChange={(v) => v && pickKind(v as MethodKind)} aria-label={label}>
          {kinds.map((k) => (
            <ToggleGroupItem key={k} value={k} className={cn('flex-auto px-3', TOGGLE_ON_PRIMARY)}>
              {k === 'transfer' ? 'Transfer' : METHOD_KIND_LABELS[k]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      {options.length > 1 && (
        <Field label={methodLabel(value.kind)}>
          <Select value={value.method} onValueChange={(method) => onChange({ ...value, method })}>
            <SelectTrigger>
              <SelectValue placeholder="Elegí…" />
            </SelectTrigger>
            <SelectContent>
              {options.map((n) => (
                <SelectItem key={n} value={n}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
    </>
  )
}

/** Selector de un medio de pago, sin el tipo (depósitos: de dónde sale y a dónde va). Si el guardado ya no está en la lista, igual se muestra. */
export function MethodSelect({ value, onChange, exclude, id }: { value: string; onChange: (v: string) => void; exclude?: string; id?: string }) {
  const { list } = usePaymentMethods(value)
  const options = list.map((m) => m.name).filter((n) => n !== exclude)
  if (value && !options.includes(value)) options.push(value)
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id}>
        <SelectValue placeholder="Elegí…" />
      </SelectTrigger>
      <SelectContent>
        {options.map((n) => (
          <SelectItem key={n} value={n}>
            {n}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Tarjeta de Configuración con la lista de medios de pago (va en Pagos, o en Contabilidad si Pagos está apagado). */
export function PaymentMethodsCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Medios de pago</CardTitle>
        <CardDescription>
          Por dónde entra y sale la plata: efectivo, cada tarjeta, cada banco, Mercado Pago… Al cobrar se elige primero la forma (contado, débito, crédito,
          transferencia) y después el medio que sirve para esa forma: una tarjeta como Visa sirve para débito y crédito, un banco para transferencia. Con débito y
          crédito se pide el Nº de comprobante del POS. La contabilidad suma por medio y por forma. Si le cambiás el nombre a uno, cambia también en lo ya cargado.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <CatalogEditor kind="payment_methods" />
      </CardContent>
    </Card>
  )
}
