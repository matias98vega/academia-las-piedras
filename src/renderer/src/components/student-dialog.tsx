import * as React from 'react'
import { toast } from 'sonner'
import type { Student } from '@shared/types'
import { formatCi, normalizePhone, parseNumber, validateCi, validatePhone } from '@shared/format'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Button } from '@/components/ui/button'
import { CiInput, NameInput, NumberInput, PhoneInput } from '@/components/inputs'
import { DatePicker } from '@/components/date-picker'
import { ContractFields, contractPrice, type ContractValue } from '@/modules/payments/contract-fields'
import { useModuleEnabled } from '@/modules/enabled'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Field } from '@/components/field'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  student?: Student
  onSaved: (s: Student) => void
}

export function StudentDialog({ open, onOpenChange, student, onSaved }: Props) {
  const { catalogs, settings } = useApp()
  const editing = !!student
  const [ci, setCi] = React.useState('')
  const [fileNumber, setFileNumber] = React.useState('')
  const [firstName, setFirstName] = React.useState('')
  const [lastName, setLastName] = React.useState('')
  const [categoryId, setCategoryId] = React.useState<string>('')
  const [phone, setPhone] = React.useState('')
  const [notes, setNotes] = React.useState('')
  const [active, setActive] = React.useState(true)
  const [contract, setContract] = React.useState<ContractValue>({ qty: '', price: '', packageName: null })
  const [certDate, setCertDate] = React.useState('')
  const paymentsOn = useModuleEnabled('payments')
  const permitsOn = useModuleEnabled('permits')
  const [saving, setSaving] = React.useState(false)
  const [touched, setTouched] = React.useState<Record<string, boolean>>({})
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }))

  React.useEffect(() => {
    if (!open) return
    setCi(student ? formatCi(student.ci) : '')
    setFileNumber(student?.fileNumber ?? '')
    setFirstName(student?.firstName ?? '')
    setLastName(student?.lastName ?? '')
    setCategoryId(student?.categoryId ? String(student.categoryId) : String(catalogs.categories.find((c) => c.active)?.id ?? ''))
    // al editar, la categoría principal se conserva (los cursos se manejan desde la ficha)
    setPhone(student?.phone ?? '')
    setNotes(student?.notes ?? '')
    setActive(student?.active ?? true)
    setContract({ qty: String(settings.defaultContractedClasses), price: '', packageName: null })
    setCertDate('')
    setTouched({})
  }, [open, student, catalogs.categories, settings.defaultContractedClasses])

  // de ayuda: el que sigue al más alto que ya se usó
  const [nextNumber, setNextNumber] = React.useState('')
  React.useEffect(() => {
    if (!open || !settings.studentNumbers || editing) return setNextNumber('')
    void api.studentsList({ status: 'all' }).then((list) => {
      const max = Math.max(0, ...list.map((x) => (/^\d+$/.test(x.fileNumber) ? Number(x.fileNumber) : 0)))
      setNextNumber(max ? String(max + 1) : '')
    })
  }, [open, editing, settings.studentNumbers])

  const ciError = validateCi(ci)
  const phoneError = validatePhone(phone, settings.countryCode)
  const waPhone = phone.trim() && !phoneError ? normalizePhone(phone, settings.countryCode) : null
  const nameError = !firstName.trim() ? 'Falta el nombre.' : undefined
  const lastNameError = !lastName.trim() ? 'Falta el apellido.' : undefined
  const invalid = !!(ciError || phoneError || nameError || lastNameError || (!editing && categoryId === ''))

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (invalid) {
      setTouched({ ci: true, phone: true, fn: true, ln: true })
      return
    }
    setSaving(true)
    try {
      const saved = await api.studentSave(
        {
          ci,
          fileNumber: settings.studentNumbers ? fileNumber : undefined,
          firstName,
          lastName,
          categoryId: categoryId === '' ? null : Number(categoryId),
          phone,
          email: student?.email ?? '',
          notes,
          active,
          initialClasses: editing ? undefined : Number(contract.qty) || 0,
          initialPrice: !editing && paymentsOn ? contractPrice(contract) : null,
          initialPackageName: !editing && paymentsOn ? contract.packageName : null,
          certDate: !editing && permitsOn && certDate ? certDate : null
        },
        student?.ci
      )
      toast.success(editing ? 'Datos guardados' : 'Alumno creado')
      onSaved(saved)
      onOpenChange(false)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <form onSubmit={save} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar alumno' : 'Nuevo alumno'}</DialogTitle>
            <DialogDescription>La cédula identifica al alumno y sirve para buscarlo.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            {settings.studentNumbers ? (
              <div className="grid grid-cols-[5.5rem_1fr] gap-3">
                <Field label="Nº" htmlFor="fnum" hint="Opcional">
                  <Input id="fnum" value={fileNumber} onChange={(e) => setFileNumber(e.target.value.slice(0, 20))} placeholder={nextNumber} />
                </Field>
                <Field label="Cédula" htmlFor="ci" error={touched.ci ? ciError : undefined} hint="Con o sin puntos y guion">
                  <CiInput id="ci" autoFocus value={ci} onValueChange={setCi} onBlur={() => touch('ci')} placeholder="1.234.567-8" aria-invalid={!!(touched.ci && ciError)} />
                </Field>
              </div>
            ) : (
              <Field label="Cédula" htmlFor="ci" error={touched.ci ? ciError : undefined} hint="Con o sin puntos y guion">
                <CiInput id="ci" autoFocus value={ci} onValueChange={setCi} onBlur={() => touch('ci')} placeholder="1.234.567-8" aria-invalid={!!(touched.ci && ciError)} />
              </Field>
            )}
            {editing ? (
              <Field label="Estado" hint={active ? 'Aparece en la lista principal' : 'Queda archivado'}>
                <div className="flex h-9 items-center gap-3">
                  <Switch checked={active} onCheckedChange={setActive} id="act" />
                  <label htmlFor="act" className="text-sm">
                    {active ? 'Activo' : 'Finalizado'}
                  </label>
                </div>
              </Field>
            ) : (
            <Field label="Categoría del curso" hint="Auto, moto… Después se pueden sumar otros cursos">
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger>
                  <SelectValue placeholder="Elegir" />
                </SelectTrigger>
                <SelectContent>
                  {catalogs.categories
                    .filter((c) => c.active || String(c.id) === categoryId)
                    .map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
            )}
            <Field label="Nombre" htmlFor="fn" error={touched.fn ? nameError : undefined}>
              <NameInput id="fn" value={firstName} onValueChange={setFirstName} onBlur={() => touch('fn')} aria-invalid={!!(touched.fn && nameError)} />
            </Field>
            <Field label="Apellido" htmlFor="ln" error={touched.ln ? lastNameError : undefined}>
              <NameInput id="ln" value={lastName} onValueChange={setLastName} onBlur={() => touch('ln')} aria-invalid={!!(touched.ln && lastNameError)} />
            </Field>
            <Field
              label="Celular (WhatsApp)"
              htmlFor="ph"
              error={touched.phone ? (phoneError ?? undefined) : undefined}
              hint={waPhone ? `Se usará +${waPhone}` : 'Sin celular no se puede enviar por WhatsApp'}
            >
              <PhoneInput id="ph" value={phone} onValueChange={setPhone} onBlur={() => touch('phone')} placeholder="099 123 456" aria-invalid={!!(touched.phone && phoneError)} />
            </Field>
            {!editing && permitsOn && (
              <Field label="Certificación médica" hint="Fecha que figura en el permiso de práctica (opcional)">
                <DatePicker value={certDate} onChange={setCertDate} placeholder="Sin cargar" />
              </Field>
            )}
            {!editing && <ContractFields categoryId={categoryId ? Number(categoryId) : null} value={contract} onChange={setContract} />}
            <Field label="Notas internas" className="col-span-2" hint="No se envían al alumno">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || (invalid && Object.keys(touched).length > 0)}>
              {editing ? 'Guardar cambios' : 'Crear alumno'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
