import * as React from 'react'
import type { PricePackage } from '@shared/types'
import { parseNumber } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { useModuleEnabled } from '@/modules/enabled'
import { Field } from '@/components/field'
import { NumberInput } from '@/components/inputs'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'

export interface ContractValue {
  qty: string
  price: string
  packageName: string | null
}

const CUSTOM = 'custom'
const money = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

/** Paquetes que se pueden vender para esa categoría. */
export function usePricePackages(categoryId: number | null): PricePackage[] {
  const { dataVersion } = useApp()
  const [all, setAll] = React.useState<PricePackage[]>([])
  React.useEffect(() => {
    void api.pricePackagesList().then(setAll)
  }, [dataVersion])
  return all.filter((p) => !categoryId || !p.categoryIds.length || p.categoryIds.includes(categoryId))
}

/**
 * Cantidad de clases y precio de una contratación. Con el módulo Pagos prendido, se elige un paquete
 * (completa cantidad y precio) o "Personalizado". Sin Pagos, solo la cantidad.
 */
export function ContractFields({
  categoryId,
  value,
  onChange,
  autoFocus
}: {
  categoryId: number | null
  value: ContractValue
  onChange: (v: ContractValue) => void
  autoFocus?: boolean
}) {
  const { settings } = useApp()
  const paymentsOn = useModuleEnabled('payments')
  const packages = usePricePackages(categoryId)
  const [selected, setSelected] = React.useState(CUSTOM)
  const pkg = packages.find((p) => String(p.id) === selected) ?? null

  // si cambia la categoría y el paquete elegido ya no corresponde, pasa a personalizado
  React.useEffect(() => {
    if (selected !== CUSTOM && !pkg) setSelected(CUSTOM)
  }, [selected, pkg])

  // al abrir, si hay un paquete con el mismo nombre que el valor actual, marcarlo
  React.useEffect(() => {
    const match =
      packages.find((p) => p.name === value.packageName) ??
      (!value.packageName && !value.price ? packages.find((p) => !p.perClass && p.quantity === Number(value.qty)) : undefined)
    if (match && match.name === value.packageName) setSelected(String(match.id))
    else if (match) pick(String(match.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packages.length])

  function pick(id: string) {
    setSelected(id)
    const p = packages.find((x) => String(x.id) === id)
    if (!p) return onChange({ ...value, packageName: null })
    const qty = p.perClass ? Math.max(1, Number(value.qty) || 1) : p.quantity
    onChange({ qty: String(qty), price: money(p.perClass ? p.price * qty : p.price), packageName: p.name })
  }

  function changeQty(raw: string) {
    const qty = raw.slice(0, 3)
    if (pkg?.perClass) return onChange({ ...value, qty, price: money(pkg.price * (Number(qty) || 0)) })
    if (pkg && Number(qty) !== pkg.quantity) {
      // tocar la cantidad de un paquete fijo lo convierte en personalizado
      setSelected(CUSTOM)
      return onChange({ ...value, qty, packageName: null })
    }
    onChange({ ...value, qty })
  }

  const showPicker = paymentsOn && packages.length > 0
  return (
    <>
      {showPicker && (
        <Field
          label="Paquete"
          className="col-span-2"
          hint={
            pkg?.perClass
              ? `${formatMoney(pkg.price, settings.currency)} cada clase. Elegí cuántas.`
              : pkg
                ? 'El precio se puede ajustar (por ejemplo, un descuento).'
                : 'Elegí un paquete o cargá la cantidad y el precio a mano.'
          }
        >
          <Select value={selected} onValueChange={pick}>
            <SelectTrigger autoFocus={autoFocus}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {packages.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.name} · {formatMoney(p.price, settings.currency)}
                  {p.perClass ? ' por clase' : ''}
                </SelectItem>
              ))}
              <SelectSeparator />
              <SelectItem value={CUSTOM}>Personalizado…</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      )}
      <Field label="Clases" htmlFor="cf-qty" hint={!paymentsOn ? 'Después se pueden sumar más' : undefined}>
        <NumberInput id="cf-qty" value={value.qty} onValueChange={changeQty} autoFocus={autoFocus && !showPicker} />
      </Field>
      {paymentsOn && (
        <Field label={`Precio total (${settings.currency})`} htmlFor="cf-price" hint={!showPicker ? 'Opcional. Es lo que el alumno va a deber.' : undefined}>
          <NumberInput id="cf-price" decimals value={value.price} onValueChange={(v) => onChange({ ...value, price: v.slice(0, 10) })} />
        </Field>
      )}
    </>
  )
}

export const contractPrice = (v: ContractValue) => parseNumber(v.price) || null
