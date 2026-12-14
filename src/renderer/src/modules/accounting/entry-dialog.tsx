import * as React from 'react'
import { toast } from 'sonner'
import { ENTRY_KIND_LABELS, type AccountingEntry, type EntryKind } from '@shared/accounting'
import { PAYMENT_METHODS } from '@shared/types'
import { parseNumber, todayIso } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useSticky } from '@/hooks/use-sticky'
import { Field } from '@/components/field'
import { DatePicker } from '@/components/date-picker'
import { NumberInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Qué se abre: un movimiento nuevo de un tipo, o uno que ya existe para editarlo. */
export type EntryTarget = { kind: EntryKind; entry?: AccountingEntry }

const NO_CATEGORY = 'none'

export function EntryDialog({ target, onOpenChange, onSaved }: { target: EntryTarget | null; onOpenChange: (o: boolean) => void; onSaved?: () => void }) {
  const { settings, catalogs } = useApp()
  const shown = useSticky(target)
  const [kind, setKind] = React.useState<EntryKind>('expense')
  const [date, setDate] = React.useState(todayIso())
  const [amount, setAmount] = React.useState('')
  const [categoryId, setCategoryId] = React.useState(NO_CATEGORY)
  const [description, setDescription] = React.useState('')
  const [method, setMethod] = React.useState(PAYMENT_METHODS[0])
  const [note, setNote] = React.useState('')

  React.useEffect(() => {
    if (!target) return
    const e = target.entry
    setKind(e?.kind ?? target.kind)
    setDate(e?.date ?? todayIso())
    setAmount(e ? String(e.amount).replace('.', ',') : '')
    setCategoryId(e?.categoryId ? String(e.categoryId) : NO_CATEGORY)
    setDescription(e?.description ?? '')
    setMethod(e?.method || PAYMENT_METHODS[0])
    setNote(e?.note ?? '')
  }, [target])

  // los tipos activos de la lista que corresponde (y el del movimiento, aunque se haya desactivado)
  const list = catalogs[kind === 'income' ? 'income_categories' : 'expense_categories'].filter((c) => c.active || String(c.id) === categoryId)
  const value = parseNumber(amount)
  const editing = !!shown?.entry
  const label = ENTRY_KIND_LABELS[kind].singular.toLowerCase()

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
        categoryId: categoryId === NO_CATEGORY ? null : Number(categoryId),
        description,
        method,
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${label}` : `Registrar ${label}`}</DialogTitle>
          <DialogDescription>
            {kind === 'expense' ? 'Un gasto de la academia: combustible, sueldos, alquiler…' : 'Un ingreso que no es el pago de un alumno (esos se cargan en Pagos).'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          {editing && (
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
          <Field label="Tipo" className="col-span-2">
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger className={cn(categoryId === NO_CATEGORY && 'text-muted-foreground')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CATEGORY}>Sin tipo</SelectItem>
                {list.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Detalle" htmlFor="acc-desc" className="col-span-2">
            <Input
              id="acc-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 200))}
              placeholder={kind === 'expense' ? 'Ej.: nafta del auto 2, factura 1234' : 'Ej.: venta de manual'}
            />
          </Field>
          <Field label="Forma de pago">
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Nota (opcional)" htmlFor="acc-note">
            <Input id="acc-note" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={!(value > 0) || !date}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
