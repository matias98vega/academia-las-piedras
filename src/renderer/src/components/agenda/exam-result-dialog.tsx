import * as React from 'react'
import { toast } from 'sonner'
import { CheckIcon, XIcon } from 'lucide-react'
import type { Appointment, ExamFailedPart, ExamResult } from '@shared/types'
import { EXAM_FAILED_PART_LABELS } from '@shared/types'
import { longDayLabel } from '@shared/agenda'
import { api } from '@/lib/api'
import { useSticky } from '@/hooks/use-sticky'
import { notifyWithUndo } from '@/lib/undo'
import { useConfirm } from '@/components/confirm'
import { cn, errorMessage } from '@/lib/utils'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export interface ExamResultSaved {
  a: Appointment
  /** Aprobó y se pidió mandar la felicitación. */
  congratulate: boolean
}

/**
 * Cargar si el alumno aprobó o no la prueba.
 * - Aprobó: se puede marcar como finalizado y mandarle una felicitación.
 * - No aprobó: no se reagenda (primero suele tomar más clases); la app recuerda qué parte
 *   le falta para que la próxima prueba ya salga como "solo práctico" si el teórico lo aprobó.
 */
export function ExamResultDialog({
  appointment,
  onOpenChange,
  onSaved
}: {
  appointment: Appointment | null
  onOpenChange: (o: boolean) => void
  onSaved: (r: ExamResultSaved) => void
}) {
  const a = useSticky(appointment) // al cerrar sigue mostrando la prueba hasta que termina la animación
  const [result, setResult] = React.useState<ExamResult | null>(null)
  const [part, setPart] = React.useState<ExamFailedPart>('practice')
  const [finish, setFinish] = React.useState(true)
  const [congratulate, setCongratulate] = React.useState(true)
  /** Otra categoría con clases sin usar: entonces no conviene finalizarlo. */
  const [otherCourse, setOtherCourse] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [confirm, confirmElement] = useConfirm()

  React.useEffect(() => {
    if (!a) return
    setResult(a.examResult)
    setPart(a.examFailedPart ?? 'practice')
    setCongratulate(!!a.studentPhone && !a.congratsSentAt)
    setOtherCourse(null)
    setFinish(true)
    void api.studentGet(a.studentCi).then((d) => {
      const other = d?.courses.find((c) => c.categoryId !== a.categoryId && c.done < c.contracted)
      setOtherCourse(other ? other.categoryName : null)
      setFinish(!other)
    })
  }, [a])

  async function save() {
    if (!a || !result) return
    setBusy(true)
    try {
      const saved = await api.examSetResult(a.id, result, result === 'failed' ? part : null, result === 'passed' && finish)
      notifyWithUndo(result === 'passed' ? `¡${a.studentName.split(' ')[0]} aprobó! 🎉` : 'Resultado guardado')
      onOpenChange(false)
      onSaved({ a: saved, congratulate: result === 'passed' && congratulate && !!a.studentPhone })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function clear() {
    if (!a) return
    if (!(await confirm({ title: '¿Borrar el resultado?', description: 'La prueba vuelve a quedar sin resultado, como si no se hubiera cargado.', action: 'Borrar resultado' }))) return
    await api.examSetResult(a.id, null)
    notifyWithUndo('Se borró el resultado')
    onOpenChange(false)
    onSaved({ a: { ...a, examResult: null, examFailedPart: null, status: 'scheduled' }, congratulate: false })
  }

  const bothParts = a?.examMode === 'theory_practice'

  return (
    <>
    {confirmElement}
    <Dialog open={!!appointment} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {a && (
          <>
            <DialogHeader>
              <DialogTitle>Resultado de la prueba</DialogTitle>
              <DialogDescription>
                {a.studentName} · {longDayLabel(a.date)}
                {a.categoryName && ` · categoría ${a.categoryName}`}
              </DialogDescription>
            </DialogHeader>

            <ToggleGroup
              type="single"
              variant="outline"
              size="lg"
              className="grid w-full grid-cols-2"
              value={result ?? ''}
              onValueChange={(v) => v && setResult(v as ExamResult)}
              aria-label="Resultado"
            >
              <ToggleGroupItem
                value="passed"
                className="data-[state=on]:border-success data-[state=on]:bg-success/10 data-[state=on]:text-success data-[state=on]:hover:bg-success/15 data-[state=on]:hover:text-success"
              >
                <CheckIcon /> Aprobó
              </ToggleGroupItem>
              <ToggleGroupItem
                value="failed"
                className="data-[state=on]:border-destructive data-[state=on]:bg-destructive/10 data-[state=on]:text-destructive data-[state=on]:hover:bg-destructive/15 data-[state=on]:hover:text-destructive"
              >
                <XIcon /> No aprobó
              </ToggleGroupItem>
            </ToggleGroup>

            {result === 'passed' && (
              <div className="flex animate-fade flex-col gap-3 rounded-md border p-3">
                <label className="flex items-start gap-3 text-sm">
                  <Switch checked={finish} onCheckedChange={setFinish} className="mt-0.5" />
                  <span className="flex flex-col gap-0.5">
                    Marcar al alumno como finalizado
                    <span className="text-xs text-muted-foreground">
                      {otherCourse
                        ? `Todavía tiene clases de la categoría ${otherCourse}: quizás conviene dejarlo activo.`
                        : 'Deja de aparecer en la lista de activos. Se puede volver a activar.'}
                    </span>
                  </span>
                </label>
                <label className={cn('flex items-start gap-3 text-sm', !a.studentPhone && 'opacity-60')}>
                  <Switch checked={congratulate && !!a.studentPhone} onCheckedChange={setCongratulate} disabled={!a.studentPhone} className="mt-0.5" />
                  <span className="flex flex-col gap-0.5">
                    Mandarle una felicitación por WhatsApp
                    <span className="text-xs text-muted-foreground">
                      {!a.studentPhone ? 'No tiene celular cargado.' : a.congratsSentAt ? 'Ya se le mandó una.' : 'Antes de mandarla vas a poder revisar el texto.'}
                    </span>
                  </span>
                </label>
              </div>
            )}

            {result === 'failed' && (
              <div className="flex animate-fade flex-col gap-3 rounded-md border p-3">
                {bothParts && (
                  <Field label="¿Qué no aprobó?">
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      size="sm"
                      className="grid w-full grid-cols-3"
                      value={part}
                      onValueChange={(v) => v && setPart(v as ExamFailedPart)}
                      aria-label="Qué no aprobó"
                    >
                      {(Object.keys(EXAM_FAILED_PART_LABELS) as ExamFailedPart[]).map((p) => (
                        <ToggleGroupItem key={p} value={p} className={TOGGLE_ON_PRIMARY}>
                          {EXAM_FAILED_PART_LABELS[p]}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </Field>
                )}
                <p className="text-sm text-muted-foreground">
                  No se agenda nada todavía: primero puede tomar más clases.{' '}
                  {bothParts && part === 'practice'
                    ? 'Cuando le agendes la próxima prueba, va a salir como “solo práctico”, porque el teórico ya lo aprobó.'
                    : 'Cuando le agendes la próxima prueba, va a salir como “teórico y práctico”.'}
                </p>
              </div>
            )}

            <DialogFooter className="sm:justify-between">
              {a.examResult ? (
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={clear}>
                  Borrar resultado
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  Cancelar
                </Button>
                <Button onClick={save} disabled={!result || busy}>
                  Guardar
                </Button>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
    </>
  )
}
