import * as React from 'react'
import { toast } from 'sonner'
import type { Payment, StudentSummary } from '@shared/types'
import { StudentPicker } from '@/components/agenda/student-picker'
import { PAYMENT_METHODS } from '@shared/types'
import { parseNumber, todayIso } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useSticky } from '@/hooks/use-sticky'
import { Field } from '@/components/field'
import { DatePicker } from '@/components/date-picker'
import { NumberInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export interface PaymentTarget {
  /** Vacío = se elige el alumno en el diálogo. */
  ci: string
  name: string
  /** Saldo actual, para sugerir el monto. */
  balance: number
  payment?: Payment
}

export function PaymentDialog({ target, onOpenChange, onSaved }: { target: PaymentTarget | null; onOpenChange: (o: boolean) => void; onSaved?: () => void }) {
  const { settings, bump } = useApp()
  const [date, setDate] = React.useState(todayIso())
  const [amount, setAmount] = React.useState('')
  const [method, setMethod] = React.useState(PAYMENT_METHODS[0])
  const [note, setNote] = React.useState('')
  const [student, setStudent] = React.useState<StudentSummary | null>(null)
  // lo que se muestra sigue igual mientras el diálogo se cierra (si no, el título cambia y el cuadro salta)
  const shown = useSticky(target)
  const pickStudent = !!shown && !shown.ci
  const ci = shown?.ci || student?.ci || ''
  const balance = shown?.ci ? shown.balance : student ? student.charged - student.paid : 0
  const name = shown?.ci ? shown.name : student ? `${student.firstName} ${student.lastName}` : ''

  React.useEffect(() => {
    if (!target) return
    const p = target.payment
    setDate(p?.date ?? todayIso())
    setAmount(p ? String(p.amount).replace('.', ',') : target.balance > 0 ? String(target.balance).replace('.', ',') : '')
    setMethod(p?.method || PAYMENT_METHODS[0])
    setNote(p?.note ?? '')
    setStudent(null)
  }, [target])

  // al elegir alumno, sugerir lo que debe
  React.useEffect(() => {
    if (student && student.charged - student.paid > 0) setAmount(String(student.charged - student.paid).replace('.', ','))
  }, [student])

  const value = parseNumber(amount)

  async function save() {
    if (!target) return
    try {
      await api.paymentSave({ id: target.payment?.id, studentCi: ci, date, amount: value, method, note })
      toast.success(target.payment ? 'Pago actualizado' : `Pago de ${formatMoney(value, settings.currency)} registrado`)
      bump()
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
          <DialogTitle>{shown?.payment ? 'Editar pago' : 'Registrar pago'}</DialogTitle>
          <DialogDescription>
            {pickStudent && !student ? 'Buscá al alumno por cédula o nombre.' : name}
            {name && balance > 0 && !shown?.payment ? ` · debe ${formatMoney(balance, settings.currency)}` : ''}
            {name && student && balance <= 0 ? ' · no tiene deuda' : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          {pickStudent && (
            <Field label="Alumno" className="col-span-2">
              <StudentPicker value={student} onChange={setStudent} autoFocus />
            </Field>
          )}
          <Field label={`Monto (${settings.currency})`} htmlFor="pay-amount">
            <NumberInput id="pay-amount" decimals autoFocus={!pickStudent} value={amount} onValueChange={(v) => setAmount(v.slice(0, 10))} />
          </Field>
          <Field label="Fecha">
            <DatePicker value={date} onChange={setDate} />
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
          <Field label="Nota (opcional)" htmlFor="pay-note">
            <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: seña" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={!(value > 0) || !date || !ci}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
