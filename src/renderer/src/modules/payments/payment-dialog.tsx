import * as React from 'react'
import { toast } from 'sonner'
import { methodHasVoucher, type Course, type Payment, type StudentSummary } from '@shared/types'
import { StudentPicker } from '@/components/agenda/student-picker'
import { MethodPicker, methodPickerHasSelect, usePaymentMethods, type MethodChoice } from '@/components/method-select'
import { parseNumber, sanitizeNumberInput, todayIso } from '@shared/format'
import { formatMoney } from '@shared/message'
import { discountedAmount, formatPercent, validDiscountPercent } from '@shared/discount'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useSticky } from '@/hooks/use-sticky'
import { Field } from '@/components/field'
import { DatePicker } from '@/components/date-picker'
import { NumberInput } from '@/components/inputs'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export interface PaymentTarget {
  /** Vacío = se elige el alumno en el diálogo. */
  ci: string
  name: string
  /** Saldo actual, para sugerir el monto. */
  balance: number
  payment?: Payment
}

export function PaymentDialog({ target, onOpenChange, onSaved }: { target: PaymentTarget | null; onOpenChange: (o: boolean) => void; onSaved?: () => void }) {
  const { settings, bump, catalogs } = useApp()
  const methods = usePaymentMethods()
  const [date, setDate] = React.useState(todayIso())
  const [amount, setAmount] = React.useState('')
  const [method, setMethod] = React.useState<MethodChoice>({ kind: '', method: '' })
  const [note, setNote] = React.useState('')
  const [voucher, setVoucher] = React.useState('')
  const [invoice, setInvoice] = React.useState('')
  // 'none', uno de la lista ('10') u 'other' (se escribe en customPercent)
  const [discount, setDiscount] = React.useState('none')
  const [customPercent, setCustomPercent] = React.useState('')
  const [categoryId, setCategoryId] = React.useState('')
  const [courses, setCourses] = React.useState<Course[]>([])
  const [mainCategory, setMainCategory] = React.useState<number | null>(null)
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
    setAmount(p ? String(p.baseAmount ?? p.amount).replace('.', ',') : target.balance > 0 ? String(target.balance).replace('.', ',') : '')
    const pct = p?.discountPercent ?? null
    const listed = pct !== null && settings.discountPercents.includes(pct)
    setDiscount(pct === null ? 'none' : listed ? String(pct) : 'other')
    setCustomPercent(pct !== null && !listed ? String(pct).replace('.', ',') : '')
    setMethod(p ? methods.choice(p.method, p.methodKind) : methods.initial())
    setNote(p?.note ?? '')
    setVoucher(p?.voucher ?? '')
    setInvoice(p?.invoice ?? '')
    setCategoryId(p?.categoryId ? String(p.categoryId) : '')
    setStudent(null)
    setCourses([])
    setMainCategory(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  // los cursos del alumno, para saber a cuál va el pago (auto, moto…)
  React.useEffect(() => {
    if (!target?.ci) return
    let live = true
    void api.studentGet(target.ci).then((d) => {
      if (!live || !d) return
      setCourses(d.courses)
      setMainCategory(d.student.categoryId)
    })
    return () => {
      live = false
    }
  }, [target])
  React.useEffect(() => {
    if (!student) return
    setCourses(student.courses)
    setMainCategory(student.categoryId)
  }, [student])

  // categorías posibles: las de sus cursos; si no tiene, todas las activas
  const courseCats = courses.filter((c) => c.categoryId).map((c) => ({ id: c.categoryId, name: c.categoryName }))
  const options = courseCats.length ? courseCats : catalogs.categories.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name }))
  React.useEffect(() => {
    if (categoryId || !options.length) return
    const pick = options.length === 1 ? options[0].id : options.some((o) => o.id === mainCategory) ? mainCategory : null
    if (pick) setCategoryId(String(pick))
  }, [options, categoryId, mainCategory])
  const withVoucher = methodHasVoucher(method.kind || undefined)
  // la nota ocupa las dos columnas si quedaría sola en su fila
  const halfFields = (methodPickerHasSelect(methods, method) ? 1 : 0) + (withVoucher ? 1 : 0) + 1

  // al elegir alumno, sugerir lo que debe
  React.useEffect(() => {
    if (student && student.charged - student.paid > 0) setAmount(String(student.charged - student.paid).replace('.', ','))
  }, [student])

  const base = parseNumber(amount)
  const percent = discount === 'none' ? null : discount === 'other' ? parseNumber(customPercent) : Number(discount)
  const percentOk = percent === null || validDiscountPercent(percent)
  const withDiscount = percent !== null && percentOk
  const value = withDiscount ? discountedAmount(base, percent) : base
  const discountOptions = settings.discountPercents

  async function save() {
    if (!target) return
    try {
      await api.paymentSave({
        id: target.payment?.id,
        studentCi: ci,
        date,
        amount: value,
        baseAmount: withDiscount ? base : null,
        discountPercent: withDiscount ? percent : null,
        method: method.method,
        methodKind: method.kind || undefined,
        note,
        categoryId: categoryId ? Number(categoryId) : null,
        voucher: withVoucher ? voucher : '',
        invoice
      })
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
      <DialogContent className="sm:max-w-lg">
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
          <Field label={`Monto base (${settings.currency})`} htmlFor="pay-amount">
            <NumberInput id="pay-amount" decimals autoFocus={!pickStudent} value={amount} onValueChange={(v) => setAmount(v.slice(0, 10))} />
          </Field>
          <Field label="Fecha">
            <DatePicker value={date} onChange={setDate} />
          </Field>
          <Field label="Descuento" className="col-span-2">
            <ToggleGroup type="single" variant="outline" className="flex w-full" value={discount} onValueChange={(v) => v && setDiscount(v)}>
              <ToggleGroupItem value="none" className={cn('flex-1', TOGGLE_ON_PRIMARY)}>
                Sin descuento
              </ToggleGroupItem>
              {discountOptions.map((d) => (
                <ToggleGroupItem key={d} value={String(d)} className={cn('flex-1', TOGGLE_ON_PRIMARY)}>
                  {formatPercent(d)}
                </ToggleGroupItem>
              ))}
              <ToggleGroupItem value="other" className={cn('flex-1', TOGGLE_ON_PRIMARY)}>
                Otro
              </ToggleGroupItem>
            </ToggleGroup>
          </Field>
          {discount !== 'none' && (
            <div className="col-span-2 flex min-h-14 animate-fade items-center justify-between gap-3 rounded-md bg-muted/60 px-4 py-2 text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                {discount === 'other' && (
                  <InputGroup className="w-24 bg-background text-foreground">
                    <InputGroupInput
                      aria-label="Porcentaje de descuento"
                      inputMode="decimal"
                      autoComplete="off"
                      autoFocus
                      placeholder="Ej.: 20"
                      value={customPercent}
                      onChange={(e) => setCustomPercent(sanitizeNumberInput(e.target.value, true).slice(0, 5))}
                      aria-invalid={customPercent !== '' && !percentOk}
                    />
                    <InputGroupAddon align="inline-end">%</InputGroupAddon>
                  </InputGroup>
                )}
                {withDiscount && base > 0 ? (
                  <span>
                    {discount === 'other' ? '' : `${formatPercent(percent)} de ${formatMoney(base, settings.currency)}: `}descuento de {formatMoney(base - value, settings.currency)}
                  </span>
                ) : (
                  <span>{!(base > 0) ? 'Escribí el monto base.' : discount === 'other' ? 'Mayor a 0 y menor a 100.' : ''}</span>
                )}
              </div>
              {withDiscount && base > 0 && (
                <span className="shrink-0">
                  Queda en <span className="text-lg font-semibold">{formatMoney(value, settings.currency)}</span>
                </span>
              )}
            </div>
          )}
          {options.length > 1 && (
            <Field label="Curso" className="col-span-2">
              <ToggleGroup type="single" variant="outline" className="flex w-full" value={categoryId} onValueChange={(v) => v && setCategoryId(v)}>
                {options.map((o) => (
                  <ToggleGroupItem key={o.id} value={String(o.id)} className={cn('flex-1', TOGGLE_ON_PRIMARY)}>
                    {o.name}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>
          )}
          <MethodPicker value={method} onChange={setMethod} />
          {withVoucher && (
            <Field label="Nº de comprobante" htmlFor="pay-voucher">
              <Input id="pay-voucher" value={voucher} onChange={(e) => setVoucher(e.target.value.slice(0, 30))} placeholder="El del POS" />
            </Field>
          )}
          <Field label="Nº de factura (opcional)" htmlFor="pay-invoice">
            <Input id="pay-invoice" value={invoice} onChange={(e) => setInvoice(e.target.value.slice(0, 30))} />
          </Field>
          <Field label="Nota (opcional)" htmlFor="pay-note" className={cn(halfFields % 2 === 0 && 'col-span-2')}>
            <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: seña" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={!(value > 0) || !percentOk || !date || !ci || !method.method}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
