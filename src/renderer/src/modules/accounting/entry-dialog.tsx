import * as React from 'react'
import { toast } from 'sonner'
import { ENTRY_KIND_LABELS, type AccountingEntry, type EntryKind } from '@shared/accounting'
import { parseNumber, todayIso } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useSticky } from '@/hooks/use-sticky'
import { Field } from '@/components/field'
import { DatePicker } from '@/components/date-picker'
import { NumberInput } from '@/components/inputs'
import { MethodPicker, MethodSelect, methodPickerHasSelect, usePaymentMethods, type MethodChoice } from '@/components/method-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Qué se abre: un movimiento nuevo de un tipo, o uno que ya existe para editarlo. */
export type EntryTarget = { kind: EntryKind; entry?: AccountingEntry }

const NO_CATEGORY = 'none'

const DESCRIPTIONS: Record<EntryKind, string> = {
  expense: 'Un gasto de la academia: combustible, sueldos, alquiler…',
  income: 'Un ingreso que no es el pago de un alumno (esos se cargan en Pagos).',
  deposit: 'Plata que pasa de un medio a otro, por ejemplo el efectivo que se lleva al banco. No es ingreso ni egreso.',
  withdrawal: 'Lo que se lleva un socio. No cuenta como egreso de la academia.'
}

export function EntryDialog({ target, onOpenChange, onSaved }: { target: EntryTarget | null; onOpenChange: (o: boolean) => void; onSaved?: () => void }) {
  const { settings, catalogs } = useApp()
  const methods = usePaymentMethods()
  const shown = useSticky(target)
  const [kind, setKind] = React.useState<EntryKind>('expense')
  const [date, setDate] = React.useState(todayIso())
  const [amount, setAmount] = React.useState('')
  const [categoryId, setCategoryId] = React.useState(NO_CATEGORY)
  const [description, setDescription] = React.useState('')
  const [choice, setChoice] = React.useState<MethodChoice>({ kind: '', method: '' })
  const method = choice.method
  const setMethod = (m: string) => setChoice({ kind: methods.kindsOf(m)[0] ?? 'other', method: m })
  const [toMethod, setToMethod] = React.useState('')
  const [invoice, setInvoice] = React.useState('')
  const [note, setNote] = React.useState('')

  React.useEffect(() => {
    if (!target) return
    const e = target.entry
    const k = e?.kind ?? target.kind
    setKind(k)
    setDate(e?.date ?? todayIso())
    setAmount(e ? String(e.amount).replace('.', ',') : '')
    const partners = catalogs.partners.filter((p) => p.active)
    setCategoryId(e?.categoryId ? String(e.categoryId) : k === 'withdrawal' && partners.length === 1 ? String(partners[0].id) : NO_CATEGORY)
    setDescription(e?.description ?? '')
    // un depósito suele ser del efectivo al banco
    const cash = methods.list.find((m) => m.active && m.methodKinds?.includes('cash'))?.name
    setChoice(e ? methods.choice(e.method, e.methodKind) : k === 'deposit' && cash ? methods.choice(cash) : methods.initial())
    setToMethod(e?.toMethod || (k === 'deposit' ? (methods.list.find((m) => m.active && m.methodKinds?.includes('transfer'))?.name ?? '') : ''))
    setInvoice(e?.invoice ?? '')
    setNote(e?.note ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const isMove = kind === 'deposit' || kind === 'withdrawal'
  // la nota ocupa las dos columnas si quedaría sola en su fila
  const noteWide = kind === 'deposit' || ((methodPickerHasSelect(methods, choice) ? 1 : 0) + (isMove ? 0 : 1)) % 2 === 0
  // los tipos activos de la lista que corresponde (y el del movimiento, aunque se haya desactivado)
  const listKind = kind === 'income' ? 'income_categories' : kind === 'withdrawal' ? 'partners' : 'expense_categories'
  const list = catalogs[listKind].filter((c) => c.active || String(c.id) === categoryId)
  const value = parseNumber(amount)
  const editing = !!shown?.entry
  const label = ENTRY_KIND_LABELS[kind].singular.toLowerCase()
  const ready = value > 0 && !!date && !!method && (kind !== 'deposit' || (!!toMethod && toMethod !== method)) && (kind !== 'withdrawal' || categoryId !== NO_CATEGORY)

  function changeKind(k: EntryKind) {
    setKind(k)
    setCategoryId(NO_CATEGORY) // cada movimiento tiene su propia lista de tipos
  }

  async function save() {
    if (!target) return
    try {
      await api.accountingSave({
        id: target.entry?.id,
        kind,
        date,
        amount: value,
        categoryId: kind === 'deposit' || categoryId === NO_CATEGORY ? null : Number(categoryId),
        description: isMove ? '' : description,
        method,
        methodKind: kind === 'deposit' ? undefined : choice.kind || undefined,
        toMethod: kind === 'deposit' ? toMethod : '',
        invoice: isMove ? '' : invoice,
        note
      })
      toast.success(editing ? 'Movimiento actualizado' : `${ENTRY_KIND_LABELS[kind].singular} de ${formatMoney(value, settings.currency)} registrado`)
      onOpenChange(false)
      onSaved?.()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${label}` : kind === 'withdrawal' ? 'Registrar retiro de un socio' : `Registrar ${label}`}</DialogTitle>
          <DialogDescription>{DESCRIPTIONS[kind]}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          {editing && !isMove && (
            <Field label="Movimiento" className="col-span-2">
              <ToggleGroup type="single" variant="outline" className="grid w-full grid-cols-2" value={kind} onValueChange={(v) => v && changeKind(v as EntryKind)}>
                <ToggleGroupItem value="expense" className={TOGGLE_ON_PRIMARY}>
                  Egreso
                </ToggleGroupItem>
                <ToggleGroupItem value="income" className={TOGGLE_ON_PRIMARY}>
                  Ingreso
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>
          )}
          <Field label={`Monto (${settings.currency})`} htmlFor="acc-amount">
            <NumberInput id="acc-amount" decimals autoFocus value={amount} onValueChange={(v) => setAmount(v.slice(0, 12))} />
          </Field>
          <Field label="Fecha">
            <DatePicker value={date} onChange={setDate} />
          </Field>
          {kind === 'deposit' ? (
            <>
              <Field label="Sale de">
                <MethodSelect value={method} onChange={setMethod} />
              </Field>
              <Field label="Va a">
                <MethodSelect value={toMethod} onChange={setToMethod} exclude={method} />
              </Field>
            </>
          ) : (
            <>
              {kind === 'withdrawal' && !list.length ? (
                <p className="col-span-2 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
                  Primero agregá los socios en Configuración → Contabilidad.
                </p>
              ) : (
                <Field label={kind === 'withdrawal' ? 'Socio' : 'Tipo'} className="col-span-2">
                  <Select value={kind === 'withdrawal' && categoryId === NO_CATEGORY ? '' : categoryId} onValueChange={setCategoryId}>
                    <SelectTrigger className={cn(categoryId === NO_CATEGORY && 'text-muted-foreground')}>
                      <SelectValue placeholder="Elegí…" />
                    </SelectTrigger>
                    <SelectContent>
                      {kind !== 'withdrawal' && <SelectItem value={NO_CATEGORY}>Sin tipo</SelectItem>}
                      {list.map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              {!isMove && (
                <Field label="Detalle" htmlFor="acc-desc" className="col-span-2">
                  <Input
                    id="acc-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value.slice(0, 200))}
                    placeholder={kind === 'expense' ? 'Ej.: nafta del auto 2' : 'Ej.: venta de manual'}
                  />
                </Field>
              )}
              <MethodPicker value={choice} onChange={setChoice} label={kind === 'withdrawal' ? 'Cómo se lo llevó' : 'Forma de pago'} />
              {!isMove && (
                <Field label="Nº de factura (opcional)" htmlFor="acc-invoice">
                  <Input id="acc-invoice" value={invoice} onChange={(e) => setInvoice(e.target.value.slice(0, 30))} />
                </Field>
              )}
            </>
          )}
          <Field label="Nota (opcional)" htmlFor="acc-note" className={cn(noteWide && 'col-span-2')}>
            <Input id="acc-note" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder={kind === 'expense' ? 'Ej.: pago 3 meses, cuota 1/5' : undefined} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={!ready}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
