import * as React from 'react'
import { toast } from 'sonner'
import type { Course, Permit } from '@shared/types'
import { addDays, permitExpiry } from '@shared/agenda'
import { formatDate } from '@shared/format'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Field } from '@/components/field'
import { DatePicker } from '@/components/date-picker'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Cargar o editar el permiso de práctica de un curso. */
export function PermitDialog({
  open,
  onOpenChange,
  ci,
  courses,
  defaultCategory,
  permit,
  onSaved
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  ci: string
  courses: Course[]
  defaultCategory: number | null
  permit: Permit | null
  onSaved: () => void
}) {
  const { settings, catalogs, bump } = useApp()
  const [cat, setCat] = React.useState('')
  const [cert, setCert] = React.useState('')
  const [manual, setManual] = React.useState(false)
  const [override, setOverride] = React.useState('')

  React.useEffect(() => {
    if (!open) return
    setCat(String(permit?.categoryId ?? defaultCategory ?? courses[0]?.categoryId ?? ''))
    setCert(permit?.certDate ?? '')
    setManual(!!permit?.expiresOverride)
    setOverride(permit?.expiresOverride ?? '')
  }, [open, permit, defaultCategory, courses])

  const choices = courses.length ? catalogs.categories.filter((c) => courses.some((x) => x.categoryId === c.id)) : catalogs.categories.filter((c) => c.active)
  const expires = cert ? permitExpiry(cert, manual && override ? override : null, settings.permitDays) : ''

  async function save() {
    try {
      await api.permitSave(ci, Number(cat), cert, manual && override ? override : null)
      toast.success('Permiso guardado')
      bump()
      onOpenChange(false)
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Permiso de práctica</DialogTitle>
          <DialogDescription>Vale {settings.permitDays} días desde la fecha del certificado médico, o hasta el vencimiento del trámite si es antes.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {choices.length > 1 && (
            <Field label="Categoría">
              <Select value={cat} onValueChange={setCat} disabled={!!permit}>
                <SelectTrigger>
                  <SelectValue placeholder="Elegir" />
                </SelectTrigger>
                <SelectContent>
                  {choices.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label="Fecha de certificación médica" hint="Figura en el permiso de la Intendencia">
            <DatePicker value={cert} onChange={setCert} />
          </Field>
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={manual} onCheckedChange={setManual} />
            Vence en otra fecha (por ejemplo, la del trámite PUNC)
          </label>
          {manual && (
            <Field label="Fecha de vencimiento" className="animate-fade">
              <DatePicker value={override} onChange={setOverride} placeholder={cert ? formatDate(addDays(cert, settings.permitDays)) : 'Elegir fecha'} />
            </Field>
          )}
          {expires && (
            <p className="animate-fade rounded-md bg-muted px-3 py-2 text-sm">
              Vence el <span className="font-medium">{formatDate(expires)}</span>
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={!cert || !cat || (manual && !override)}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
