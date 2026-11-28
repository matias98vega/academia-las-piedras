import * as React from 'react'
import { toast } from 'sonner'
import type { Student } from '@shared/types'
import { formatCi, isValidUyCi, normalizeCi, normalizePhone } from '@shared/format'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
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
  const [firstName, setFirstName] = React.useState('')
  const [lastName, setLastName] = React.useState('')
  const [categoryId, setCategoryId] = React.useState<string>('none')
  const [phone, setPhone] = React.useState('')
  const [notes, setNotes] = React.useState('')
  const [active, setActive] = React.useState(true)
  const [classes, setClasses] = React.useState('')
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (!open) return
    setCi(student ? formatCi(student.ci) : '')
    setFirstName(student?.firstName ?? '')
    setLastName(student?.lastName ?? '')
    setCategoryId(student?.categoryId ? String(student.categoryId) : String(catalogs.categories.find((c) => c.active)?.id ?? 'none'))
    setPhone(student?.phone ?? '')
    setNotes(student?.notes ?? '')
    setActive(student?.active ?? true)
    setClasses(String(settings.defaultContractedClasses))
  }, [open, student, catalogs.categories, settings.defaultContractedClasses])

  const ciDigits = normalizeCi(ci)
  const ciWarning = ciDigits.length >= 7 && !isValidUyCi(ciDigits) ? 'El dígito verificador no coincide. Revisala (se puede guardar igual).' : undefined
  const waPhone = phone.trim() ? normalizePhone(phone, settings.countryCode) : null

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const saved = await api.studentSave(
        {
          ci,
          firstName,
          lastName,
          categoryId: categoryId === 'none' ? null : Number(categoryId),
          phone,
          email: student?.email ?? '',
          notes,
          active,
          initialClasses: editing ? undefined : Number(classes) || 0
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
            <Field label="Cédula" htmlFor="ci" error={ciWarning} hint="Con o sin puntos y guion">
              <Input id="ci" autoFocus value={ci} onChange={(e) => setCi(e.target.value)} onBlur={() => setCi(formatCi(ci))} placeholder="1.234.567-8" required />
            </Field>
            <Field label="Categoría">
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin categoría</SelectItem>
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
            <Field label="Nombre" htmlFor="fn">
              <Input id="fn" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
            </Field>
            <Field label="Apellido" htmlFor="ln">
              <Input id="ln" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
            </Field>
            <Field
              label="Celular (WhatsApp)"
              htmlFor="ph"
              hint={phone.trim() ? (waPhone ? `Se usará +${waPhone}` : 'Número incompleto') : 'Sin celular no se puede enviar por WhatsApp'}
            >
              <Input id="ph" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="099 123 456" />
            </Field>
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
              <Field label="Clases contratadas" htmlFor="cl" hint="Después se pueden sumar más">
                <Input id="cl" type="number" min={0} value={classes} onChange={(e) => setClasses(e.target.value)} />
              </Field>
            )}
            <Field label="Notas internas" className="col-span-2" hint="No se envían al alumno">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {editing ? 'Guardar cambios' : 'Crear alumno'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
