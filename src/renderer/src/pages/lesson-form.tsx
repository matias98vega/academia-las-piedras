import * as React from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { AlertTriangleIcon, ChevronRightIcon, CopyIcon } from 'lucide-react'
import { useModuleEnabled } from '@/modules/enabled'
import type { Lesson, StudentDetail } from '@shared/types'
import { formatScore, parseNumber, scoreOptions, todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { PageHeader } from '@/components/layout'
import { Field } from '@/components/field'
import { NumberInput } from '@/components/inputs'
import { DatePicker } from '@/components/date-picker'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'

const SKIP = 'skip'

/** Número que le toca a la próxima clase de esa categoría. */
function nextNumber(d: StudentDetail, categoryId: number | null): number {
  return d.lessons.filter((l) => (l.categoryId ?? null) === categoryId).reduce((m, x) => Math.max(m, x.number), 0) + 1
}

export function LessonFormPage() {
  const params = useParams()
  const navigate = useNavigate()
  const { catalogs, settings } = useApp()
  const editId = params.id ? Number(params.id) : undefined
  const [search] = useSearchParams()
  const turnoId = search.get('turno') ? Number(search.get('turno')) : undefined
  const catParam = search.get('cat') ? Number(search.get('cat')) : undefined
  const { bump } = useApp()
  const [categoryId, setCategoryId] = React.useState('')

  const [detail, setDetail] = React.useState<StudentDetail | null>(null)
  const [lesson, setLesson] = React.useState<Lesson | null>(null)
  const [number, setNumber] = React.useState('1')
  const [date, setDate] = React.useState(todayIso())
  const [typeId, setTypeId] = React.useState('')
  const [instructorId, setInstructorId] = React.useState('')
  const [hours, setHours] = React.useState('1')
  const [comment, setComment] = React.useState('')
  const [scores, setScores] = React.useState<Record<number, string>>({})
  const [saving, setSaving] = React.useState(false)

  // carga inicial
  React.useEffect(() => {
    let alive = true
    ;(async () => {
      let ci = params.ci ?? ''
      let l: Lesson | null = null
      if (editId) {
        l = await api.lessonGet(editId)
        if (!l) return
        ci = l.studentCi
      }
      const d = await api.studentGet(ci)
      if (!alive || !d) return
      setDetail(d)
      setLesson(l)
      if (l) {
        setNumber(String(l.number))
        setDate(l.date)
        setTypeId(l.classTypeId ? String(l.classTypeId) : '')
        setInstructorId(l.instructorId ? String(l.instructorId) : '')
        setHours(String(l.hours))
        setComment(l.comment)
        setScores(Object.fromEntries(l.scores.map((s) => [s.itemId, s.score === null ? SKIP : String(s.score)])))
        setCategoryId(l.categoryId ? String(l.categoryId) : '')
      } else {
        const appt = turnoId ? await api.appointmentGet(turnoId) : null
        const pending = d.courses.find((c) => c.categoryId && c.done < c.contracted)
        const cat = appt?.categoryId ?? catParam ?? (pending?.categoryId || d.courses[0]?.categoryId || d.student.categoryId)
        setCategoryId(cat ? String(cat) : '')
        setNumber(String(nextNumber(d, cat ?? null)))
        setTypeId(String(appt?.classTypeId ?? catalogs.class_types.find((c) => c.active)?.id ?? ''))
        setInstructorId(String(appt?.instructorId ?? catalogs.instructors.find((c) => c.active)?.id ?? ''))
        if (appt) {
          setDate(appt.date)
          setHours(String(appt.duration / 60).replace('.', ','))
        }
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, params.ci, turnoId, catalogs.class_types, catalogs.instructors])

  const options = scoreOptions(settings.scoreMin, settings.scoreMax, settings.scoreStep)
  // ítems activos, más los inactivos que ya tenga esta clase
  const items = catalogs.eval_items.filter((i) => i.active || (lesson?.scores.some((s) => s.itemId === i.id) ?? false))

  const previous = React.useMemo(() => {
    if (!detail) return null
    const n = Number(number)
    return (
      [...detail.lessons]
        .filter((l) => l.id !== editId && l.number < n && String(l.categoryId ?? '') === categoryId)
        .sort((a, b) => b.number - a.number)[0] ?? null
    )
  }, [detail, number, editId, categoryId])

  const duplicate = detail?.lessons.some((l) => l.number === Number(number) && l.id !== editId && String(l.categoryId ?? '') === categoryId)
  const numberError = !number || Number(number) < 1 ? 'Poné un número de clase' : duplicate ? 'Ya hay una clase con ese número' : undefined
  const hoursValue = parseNumber(hours)
  const hoursError = !(hoursValue > 0) || hoursValue > 12 ? 'Entre 0,5 y 12' : undefined
  const dateError = !date ? 'Falta la fecha' : undefined
  const categoryError = !categoryId ? 'Elegí la categoría' : undefined
  const permitsOn = useModuleEnabled('permits')
  const [permitWarning, setPermitWarning] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!permitsOn || !detail || !categoryId || !date) return setPermitWarning(null)
    void api.permitWarning(detail.student.ci, Number(categoryId), date).then(setPermitWarning)
  }, [permitsOn, detail, categoryId, date])
  const formInvalid = !!(numberError || hoursError || dateError || categoryError)
  const missing = items.filter((i) => scores[i.id] === undefined).length

  function copyPrevious() {
    if (!previous) return
    setScores(Object.fromEntries(previous.scores.map((s) => [s.itemId, s.score === null ? SKIP : String(s.score)])))
    toast.info(`Se copiaron las notas de la clase ${previous.number}. Ajustá lo que cambió.`)
  }

  async function save(thenSend: boolean) {
    if (!detail) return
    setSaving(true)
    try {
      const id = await api.lessonSave({
        id: editId,
        studentCi: detail.student.ci,
        number: Number(number),
        date,
        categoryId: categoryId ? Number(categoryId) : null,
        classTypeId: typeId ? Number(typeId) : null,
        instructorId: instructorId ? Number(instructorId) : null,
        hours: parseNumber(hours),
        comment,
        // los ítems sin elegir se guardan como "no se practicó"
        scores: items.map((i) => ({ itemId: i.id, score: !scores[i.id] || scores[i.id] === SKIP ? null : Number(scores[i.id]) }))
      })
      if (turnoId) await api.appointmentSetStatus(turnoId, 'done', id)
      bump()
      toast.success(editId ? 'Clase actualizada' : 'Clase guardada')
      navigate(thenSend ? `/clases/${id}/enviar` : `/alumnos/${detail.student.ci}`, { replace: true })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  if (!detail) return null
  const name = `${detail.student.firstName} ${detail.student.lastName}`

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-8 py-8">
      <PageHeader
        breadcrumb={
          <>
            <Link to="/" className="hover:text-foreground">
              Alumnos
            </Link>
            <ChevronRightIcon className="size-3.5" />
            <Link to={`/alumnos/${detail.student.ci}`} className="hover:text-foreground">
              {name}
            </Link>
            <ChevronRightIcon className="size-3.5" />
            <span className="text-foreground">{editId ? `Editar clase ${lesson?.number ?? ''}` : 'Cargar clase'}</span>
          </>
        }
        title={editId ? `Editar clase ${lesson?.number ?? ''}` : 'Cargar clase'}
        description={(() => {
          const c = detail.courses.find((x) => String(x.categoryId) === categoryId)
          return c ? `${name} · Categoría ${c.categoryName}: ${c.done} de ${c.contracted} clases hechas` : name
        })()}
      />

      <Card>
        <CardHeader>
          <CardTitle>Datos de la clase</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-7 gap-4">
          <Field label="Categoría" error={categoryError}>
            <Select
              value={categoryId}
              onValueChange={(v) => {
                setCategoryId(v)
                if (!editId) setNumber(String(nextNumber(detail, Number(v))))
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Elegir" />
              </SelectTrigger>
              <SelectContent>
                {catalogs.categories
                  .filter((c) => c.active || String(c.id) === categoryId)
                  .map((c) => {
                    const course = detail.courses.find((x) => x.categoryId === c.id)
                    return (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                        {course ? ` · ${course.done}/${course.contracted}` : ''}
                      </SelectItem>
                    )
                  })}
              </SelectContent>
            </Select>
          </Field>
          <Field label="N° de clase" htmlFor="num" error={numberError}>
            <NumberInput id="num" value={number} onValueChange={(v) => setNumber(v.slice(0, 3))} />
          </Field>
          <Field label="Fecha" htmlFor="date" error={dateError} className="col-span-2">
            <DatePicker id="date" value={date} onChange={setDate} aria-invalid={!!dateError} />
          </Field>
          <Field label="Tipo">
            <Select value={typeId} onValueChange={setTypeId}>
              <SelectTrigger>
                <SelectValue placeholder="Elegir" />
              </SelectTrigger>
              <SelectContent>
                {catalogs.class_types
                  .filter((c) => c.active || String(c.id) === typeId)
                  .map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Instructor">
            <Select value={instructorId} onValueChange={setInstructorId}>
              <SelectTrigger>
                <SelectValue placeholder="Elegir" />
              </SelectTrigger>
              <SelectContent>
                {catalogs.instructors
                  .filter((c) => c.active || String(c.id) === instructorId)
                  .map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Horas" htmlFor="hrs" error={hoursError}>
            <NumberInput id="hrs" decimals value={hours} onValueChange={(v) => setHours(v.slice(0, 4))} />
          </Field>
        </CardContent>
      </Card>

      {permitWarning && (
        <Alert variant="warning" className="animate-fade">
          <AlertTriangleIcon />
          <AlertTitle>El permiso de práctica estaba vencido</AlertTitle>
          <AlertDescription>{permitWarning} Para esa fecha ya no estaba vigente.</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Puntuaciones</CardTitle>
          <CardDescription>
            Escala de {formatScore(settings.scoreMin)} a {formatScore(settings.scoreMax)}. Lo que no se elija queda como “No se practicó”.
          </CardDescription>
          {previous && (
            <CardAction>
              <Button variant="outline" size="sm" onClick={copyPrevious}>
                <CopyIcon /> Copiar notas de la clase {previous.number}
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-x-10 gap-y-1">
          {items.map((it) => {
            const prev = previous?.scores.find((s) => s.itemId === it.id)
            const value = scores[it.id]
            return (
              <div key={it.id} className="flex items-center justify-between gap-4 border-b py-2">
                <div className="flex flex-col">
                  <span className="text-sm">{it.name}</span>
                  {prev && <span className="text-xs text-muted-foreground">Clase anterior: {formatScore(prev.score)}</span>}
                </div>
                <Select value={value ?? ''} onValueChange={(v) => setScores((s) => ({ ...s, [it.id]: v }))}>
                  <SelectTrigger className={cn('w-44 shrink-0', (!value || value === SKIP) && 'text-muted-foreground')} aria-label={it.name}>
                    <SelectValue placeholder="No se practicó" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SKIP}>No se practicó</SelectItem>
                    <SelectSeparator />
                    {options.map((o) => (
                      <SelectItem key={o} value={String(o)}>
                        {formatScore(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Comentario del instructor</CardTitle>
          <CardDescription>
            {settings.shareInstructorComment
              ? 'Se incluye en el mensaje al alumno.'
              : 'Uso interno: no se manda al alumno (se cambia en Configuración → General → WhatsApp).'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Ej.: Mejoró el control en arranque. Seguir practicando cambio de frente." />
        </CardContent>
      </Card>

      <div className="flex items-center justify-end gap-2 pb-4">
        {missing > 0 && <span className="mr-auto text-sm text-muted-foreground">{missing} ítems sin nota quedan como “No se practicó”.</span>}
        <Button variant="outline" asChild>
          <Link to={`/alumnos/${detail.student.ci}`}>Cancelar</Link>
        </Button>
        <Button variant="outline" disabled={saving || formInvalid} onClick={() => save(false)}>
          Guardar sin enviar
        </Button>
        <Button disabled={saving || formInvalid} onClick={() => save(true)}>
          Guardar y revisar envío
        </Button>
      </div>
    </div>
  )
}
