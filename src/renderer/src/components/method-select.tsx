import { METHOD_KIND_LABELS, type MethodKind } from '@shared/types'
import { useApp } from '@/hooks/app-context'
import { CatalogEditor } from '@/components/catalog-editor'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Medios de pago activos (Configuración → Contabilidad), con el tipo de cada uno. */
export function usePaymentMethods(current?: string) {
  const { catalogs } = useApp()
  const all = catalogs.payment_methods
  const list = all.filter((m) => m.active || m.name === current)
  const kindOf = (name: string): MethodKind | undefined => all.find((m) => m.name === name)?.methodKind
  return { list, first: list[0]?.name ?? '', kindOf }
}

/** Selector del medio de pago. Si el guardado ya no está en la lista, igual se muestra. */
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
        {options.map((n) => {
          const kind = list.find((m) => m.name === n)?.methodKind
          return (
            <SelectItem key={n} value={n}>
              {n}
              {kind && kind !== 'other' && METHOD_KIND_LABELS[kind] !== n && <span className="text-muted-foreground"> · {METHOD_KIND_LABELS[kind]}</span>}
            </SelectItem>
          )
        })}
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
          Por dónde entra y sale la plata: efectivo, cada banco, cada tarjeta, Mercado Pago… Se elige uno en cada pago y en cada movimiento, y la contabilidad suma
          por medio. El tipo (contado, transferencia, débito, crédito) va en el informe; con débito y crédito se pide el Nº de comprobante del POS. Si le cambiás el
          nombre a uno, cambia también en los pagos ya cargados.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <CatalogEditor kind="payment_methods" />
      </CardContent>
    </Card>
  )
}
