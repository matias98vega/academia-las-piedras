import * as React from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CalendarPlusIcon, ClipboardCheckIcon, ChevronRightIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, SendIcon, Trash2Icon } from 'lucide-react'
import type { Lesson, StudentDetail } from '@shared/types'
import { formatCi, formatDate, formatPhone, formatScore, todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useAsync } from '@/hooks/use-async'
import { PageHeader } from '@/components/layout'
import { AnimatedHeight } from '@/components/animated-height'
import { StudentDialog } from '@/components/student-dialog'
import { Field } from '@/components/field'
import { NumberInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardAction } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAgendaDialogs } from '@/components/agenda/use-agenda-dialogs'
import { StatusBadge } from '@/components/agenda/appointment-details'
import { AppointmentContextMenu } from '@/components/agenda/appointment-menu'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { endTime, dayLabel } from '@shared/agenda'
import type { Appointment } from '@shared/types'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'

function ScoreCell({ value }: { value: number | null | undefined }) {
  return <span className={cn(value === null || value === undefined ? 'text-muted-foreground/60' : 'font-medium')}>{formatScore(value)}</span>
}

function LessonMenu({ lesson, onDelete }: { lesson: Lesson; onDelete: (l: Lesson) => void }) {
  const navigate = useNavigate()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7" aria-label={`Opciones de la clase ${lesson.number}`}>
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => navigate(`/clases/${lesson.id}/enviar`)}>
          <SendIcon /> {lesson.sends.length ? 'Reenviar' : 'Revisar y enviar'}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate(`/clases/${lesson.id}/editar`)}>
          <PencilIcon /> Editar clase
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => onDelete(lesson)}>
          <Trash2Icon /> Eliminar clase
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Clic derecho sobre una clase: enviar, editar o eliminar. */
function LessonContextMenu({ lesson, onDelete, children }: { lesson: Lesson; onDelete: (l: Lesson) => void; children: React.ReactNode }) {
  const navigate = useNavigate()
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <ContextMenuLabel>
          Clase {lesson.number} · {formatDate(lesson.date, true)}
        </ContextMenuLabel>
        <ContextMenuItem onSelect={() => navigate(`/clases/${lesson.id}/enviar`)}>
          <SendIcon /> {lesson.sends.length ? 'Reenviar resumen' : 'Revisar y enviar'}
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => navigate(`/clases/${lesson.id}/editar`)}>
          <PencilIcon /> Editar clase
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive" onSelect={() => onDelete(lesson)}>
          <Trash2Icon /> Eliminar clase…
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

function ScoresTable({ lessons, onDelete }: { lessons: Lesson[]; onDelete: (l: Lesson) => void }) {
  const { catalogs } = useApp()
  const usedIds = new Set(lessons.flatMap((l) => l.scores.map((s) => s.itemId)))
  const items = catalogs.eval_items.filter((i) => i.active || usedIds.has(i.id))
  const score = (l: Lesson, itemId: number) => {
    const s = l.scores.find((x) => x.itemId === itemId)
    return s ? s.score : undefined
  }

  if (!lessons.length) {
    return <p className="px-6 py-10 text-center text-sm text-muted-foreground">Todavía no hay clases cargadas.</p>
  }

  return (
    <Tabs defaultValue="items" className="gap-0">
      <div className="flex items-center justify-end border-b px-6 pb-4">
        <TabsList>
          <TabsTrigger value="items">Ítems × clases</TabsTrigger>
          <TabsTrigger value="sheet">Como la planilla</TabsTrigger>
        </TabsList>
      </div>
      <AnimatedHeight>
      <TabsContent value="items">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="sticky left-0 z-10 bg-card pl-6">Ítem</TableHead>
              {lessons.map((l) => (
                <LessonContextMenu key={l.id} lesson={l} onDelete={onDelete}>
                <TableHead className="text-center data-[state=open]:bg-muted">
                  <div className="flex items-center justify-center gap-1 py-1">
                    <div className="flex flex-col items-center leading-tight">
                      <span className="text-foreground">
                        Clase {l.number} · {formatDate(l.date, true)}
                      </span>
                      <span className="text-xs">
                        {l.classTypeName ?? '—'} · {l.instructorName ?? '—'}
                      </span>
                    </div>
                    <LessonMenu lesson={l} onDelete={onDelete} />
                  </div>
                </TableHead>
                </LessonContextMenu>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((it) => (
              <TableRow key={it.id}>
                <TableCell className="sticky left-0 z-10 bg-card pl-6 text-muted-foreground">{it.name}</TableCell>
                {lessons.map((l) => (
                  <TableCell key={l.id} className="text-center">
                    <ScoreCell value={score(l, it.id)} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TabsContent>
      <TabsContent value="sheet">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="sticky left-0 z-10 bg-card pl-6">N°</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Instructor</TableHead>
              {items.map((it) => (
                <TableHead key={it.id} className="max-w-28 text-center text-xs leading-tight whitespace-normal">
                  {it.name}
                </TableHead>
              ))}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lessons.map((l) => (
              <LessonContextMenu key={l.id} lesson={l} onDelete={onDelete}>
              <TableRow className="data-[state=open]:bg-muted">
                <TableCell className="sticky left-0 z-10 bg-card pl-6 font-medium">{l.number}</TableCell>
                <TableCell>{formatDate(l.date, true)}</TableCell>
                <TableCell>{l.classTypeName}</TableCell>
                <TableCell>{l.instructorName}</TableCell>
                {items.map((it) => (
                  <TableCell key={it.id} className="text-center">
                    <ScoreCell value={score(l, it.id)} />
                  </TableCell>
                ))}
                <TableCell>
                  <LessonMenu lesson={l} onDelete={onDelete} />
                </TableCell>
              </TableRow>
              </LessonContextMenu>
            ))}
          </TableBody>
        </Table>
      </TabsContent>
      </AnimatedHeight>
    </Tabs>
  )
}

function AddClassesDialog({
  open,
  onOpenChange,
  ci,
  defaultCategory,
  onDone
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  ci: string
  defaultCategory: number | null
  onDone: (categoryId: number) => void
}) {
  const { catalogs } = useApp()
  const [qty, setQty] = React.useState('5')
  const [note, setNote] = React.useState('')
  const [cat, setCat] = React.useState('')
  React.useEffect(() => {
    if (open) {
      setQty('5')
      setNote('')
      setCat(defaultCategory ? String(defaultCategory) : '')
    }
  }, [open, defaultCategory])
  async function save(e: React.FormEvent) {
    e.preventDefault()
    try {
      await api.packageAdd(ci, Number(cat), Number(qty), note)
      toast.success(`Se sumaron ${qty} clases`)
      onOpenChange(false)
      onDone(Number(cat))
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={save} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>Sumar clases contratadas</DialogTitle>
            <DialogDescription>Para cuando el alumno contrata más clases, o empieza un curso de otra categoría (por ejemplo, moto).</DialogDescription>
          </DialogHeader>
          <Field label="Categoría">
            <Select value={cat} onValueChange={setCat}>
              <SelectTrigger>
                <SelectValue placeholder="Elegir" />
              </SelectTrigger>
              <SelectContent>
                {catalogs.categories
                  .filter((c) => c.active || String(c.id) === cat)
                  .map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Cantidad" htmlFor="qty">
            <NumberInput id="qty" value={qty} onValueChange={(v) => setQty(v.slice(0, 3))} autoFocus />
          </Field>
          <Field label="Nota (opcional)" htmlFor="note">
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: pago en efectivo" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!(Number(qty) > 0) || !cat}>
              Sumar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function StudentPage() {
  const { ci = '' } = useParams()
  const navigate = useNavigate()
  const { settings } = useApp()
  const { data: detail, loading, reload } = useAsync(() => api.studentGet(ci), [ci])
  const [editing, setEditing] = React.useState(false)
  const [adding, setAdding] = React.useState(false)
  const [toDelete, setToDelete] = React.useState<Lesson | null>(null)
  const [deletingStudent, setDeletingStudent] = React.useState(false)
  const [courseId, setCourseId] = React.useState<number | null>(null)
  const [upcoming, setUpcoming] = React.useState<Appointment[]>([])
  const [apTick, setApTick] = React.useState(0)
  const agenda = useAgendaDialogs(() => setApTick((t) => t + 1))
  React.useEffect(() => {
    void api.appointmentsList({ from: todayIso(), to: '2999-12-31', studentCi: ci, includeCancelled: false }).then(setUpcoming)
  }, [ci, apTick])

  if (loading && !detail) return null
  if (!detail) {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-muted-foreground">
        No se encontró el alumno.
        <Button variant="outline" asChild>
          <Link to="/">Volver a alumnos</Link>
        </Button>
      </div>
    )
  }

  const { student } = detail
  // curso elegido (auto, moto…); si hay uno solo, ese
  const course = detail.courses.find((c) => c.categoryId === courseId) ?? detail.courses[0] ?? null
  const lessons = course ? detail.lessons.filter((l) => (l.categoryId ?? 0) === course.categoryId) : detail.lessons
  const contracted = course?.contracted ?? 0
  const done = lessons.length
  const last = [...lessons].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number)[0]
  const remaining = contracted - done
  const catParam = course?.categoryId ? `?cat=${course.categoryId}` : ''

  async function deleteLesson() {
    if (!toDelete) return
    try {
      await api.lessonDelete(toDelete.id)
      toast.success(`Clase ${toDelete.number} eliminada`)
      reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
    setToDelete(null)
  }

  async function deleteStudent() {
    try {
      await api.studentDelete(student.ci)
      toast.success('Alumno eliminado')
      navigate('/')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        breadcrumb={
          <>
            <Link to="/" className="hover:text-foreground">
              Alumnos
            </Link>
            <ChevronRightIcon className="size-3.5" />
            <span className="text-foreground">
              {student.firstName} {student.lastName}
            </span>
          </>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            {student.firstName} {student.lastName}
            {(detail.courses.length ? detail.courses.map((c) => c.categoryName) : detail.categoryName ? [detail.categoryName] : []).map((n) => (
              <Badge key={n} variant="outline">
                Categoría {n}
              </Badge>
            ))}
            {!student.active && <Badge variant="secondary">Finalizado</Badge>}
          </span>
        }
        description={
          <span className="flex flex-wrap gap-x-5 gap-y-1">
            <span>CI {formatCi(student.ci)}</span>
            <span>{student.phone ? formatPhone(student.phone, settings.countryCode) : <span className="text-warning">Sin celular cargado</span>}</span>
            {student.notes && <span className="italic">{student.notes}</span>}
          </span>
        }
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>
              Editar datos
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Más opciones">
                  <MoreHorizontalIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setAdding(true)}>
                  <PlusIcon /> Sumar clases o nuevo curso
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => agenda.newAppointment({ kind: 'exam', studentCi: student.ci, categoryId: course?.categoryId || undefined })}>
                  <ClipboardCheckIcon /> Agendar prueba
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={() => setDeletingStudent(true)}>
                  <Trash2Icon /> Eliminar alumno
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" onClick={() => agenda.newAppointment({ studentCi: student.ci, categoryId: course?.categoryId || undefined })}>
              <CalendarPlusIcon /> Agendar
            </Button>
            <Button asChild>
              <Link to={`/alumnos/${student.ci}/clases/nueva${catParam}`}>
                <PlusIcon /> Cargar clase
              </Link>
            </Button>
          </>
        }
      />

      {detail.courses.length > 1 && (
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">Curso</span>
          <Tabs value={String(course?.categoryId)} onValueChange={(v) => setCourseId(Number(v))}>
            <TabsList>
              {detail.courses.map((c) => (
                <TabsTrigger key={c.categoryId} value={String(c.categoryId)}>
                  Categoría {c.categoryName}
                  <span className="text-xs text-muted-foreground">
                    {c.done}/{c.contracted}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      )}

      <div key={course?.categoryId ?? 'all'} className="grid animate-fade grid-cols-3 gap-4">
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardDescription>Clases realizadas</CardDescription>
            <CardTitle className="text-2xl">
              {done} <span className="text-sm font-normal text-muted-foreground">de {contracted}</span>
            </CardTitle>
            <CardAction>
              <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
                <PlusIcon /> Sumar
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="px-5">
            <Progress value={contracted ? (done / contracted) * 100 : 0} />
          </CardContent>
        </Card>
        <Card className="gap-1.5 py-5">
          <CardHeader className="px-5">
            <CardDescription>Última clase</CardDescription>
            <CardTitle className="text-lg">{last ? `${formatDate(last.date, true)} · ${last.classTypeName ?? 'Clase'}` : '—'}</CardTitle>
          </CardHeader>
          <CardContent className="px-5 text-sm text-muted-foreground">{last ? `Clase ${last.number} · ${last.instructorName ?? 'sin instructor'}` : 'Sin clases todavía'}</CardContent>
        </Card>
        <Card className="gap-1.5 py-5">
          <CardHeader className="px-5">
            <CardDescription>Clases restantes</CardDescription>
            <CardTitle className={cn('text-lg', remaining < 0 && 'text-warning')}>{remaining >= 0 ? remaining : `${-remaining} de más`}</CardTitle>
          </CardHeader>
          <CardContent className="px-5 text-sm text-muted-foreground">
            {remaining <= 0 ? 'Se pueden sumar más desde “Sumar”' : `de ${contracted} contratadas`}
          </CardContent>
        </Card>
      </div>

      <Card className="gap-4 overflow-hidden pb-0">
        <CardHeader>
          <CardTitle>Puntuaciones por clase{course && detail.courses.length > 1 ? ` · Categoría ${course.categoryName}` : ''}</CardTitle>
        </CardHeader>
        <ScoresTable key={course?.categoryId ?? 'all'} lessons={lessons} onDelete={setToDelete} />
      </Card>

      <Card className="gap-2">
        <CardHeader>
          <CardTitle>Próximas clases y pruebas</CardTitle>
          <CardAction className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => agenda.newAppointment({ kind: 'exam', studentCi: student.ci, categoryId: course?.categoryId || undefined })}>
              <ClipboardCheckIcon /> Agendar prueba
            </Button>
            <Button variant="ghost" size="sm" onClick={() => agenda.newAppointment({ studentCi: student.ci, categoryId: course?.categoryId || undefined })}>
              <CalendarPlusIcon /> Agendar clase
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col">
          {upcoming.map((a) => (
            <AppointmentContextMenu key={a.id} a={a} actions={agenda}>
            <button
              type="button"
              onClick={() => agenda.showDetails(a)}
              className="flex animate-fade items-center gap-4 rounded-md border-b px-1 py-2.5 text-left text-sm transition-colors last:border-0 hover:bg-accent/50"
            >
              <span className="w-32 shrink-0 capitalize">{dayLabel(a.date)}</span>
              <span className="w-28 shrink-0 text-muted-foreground">
                {a.start} a {endTime(a.start, a.duration)}
              </span>
              <span className="flex-1 text-muted-foreground">
                {a.kind === 'exam' && (
                  <Badge className="mr-2 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
                    Prueba {a.examMode === 'theory_practice' ? 'teórica y práctica' : 'práctica'}
                  </Badge>
                )}
                {[a.instructorName, a.vehicleName, a.categoryName && `Cat. ${a.categoryName}`].filter(Boolean).join(' · ')}
              </span>
              {a.confirmationSentAt ? <Badge variant="success">Confirmado</Badge> : <Badge variant="warning">Sin confirmar</Badge>}
              <StatusBadge a={a} />
            </button>
            </AppointmentContextMenu>
          ))}
          {!upcoming.length && <p className="py-2 text-sm text-muted-foreground">No tiene clases agendadas.</p>}
        </CardContent>
      </Card>

      <Card className="gap-2">
        <CardHeader>
          <CardTitle>Comentarios y envíos</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col">
          {[...lessons].reverse().map((l) => (
            <LessonContextMenu key={l.id} lesson={l} onDelete={setToDelete}>
            <div className="flex items-center gap-4 rounded-md border-b py-3 last:border-0 data-[state=open]:bg-muted/60">
              <span className="w-36 shrink-0 text-sm text-muted-foreground">
                Clase {l.number} · {formatDate(l.date, true)}
              </span>
              <span className={cn('flex-1 text-sm', !l.comment && 'text-muted-foreground')}>{l.comment || 'Sin comentario'}</span>
              {l.sends.length ? (
                <Badge variant="success">Enviado {formatDate(l.sends[l.sends.length - 1].sentAt.slice(0, 10), true)}</Badge>
              ) : (
                <Badge variant="warning">Pendiente</Badge>
              )}
              <Button variant={l.sends.length ? 'ghost' : 'outline'} size="sm" asChild>
                <Link to={`/clases/${l.id}/enviar`}>
                  <SendIcon /> {l.sends.length ? 'Reenviar' : 'Enviar'}
                </Link>
              </Button>
            </div>
            </LessonContextMenu>
          ))}
          {!lessons.length && <p className="py-4 text-sm text-muted-foreground">Sin clases todavía.</p>}
        </CardContent>
      </Card>

      {detail.packages.length > 0 && (
        <Card className="gap-2">
          <CardHeader>
            <CardTitle>Clases contratadas</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col">
            {detail.packages.map((p) => (
              <div key={p.id} className="flex items-center gap-4 border-b py-2.5 text-sm last:border-0">
                <span className="w-24 text-muted-foreground">{formatDate(p.date)}</span>
                <span className="w-24">{p.categoryName ? `Categoría ${p.categoryName}` : '—'}</span>
                <span className="w-24 font-medium">
                  {p.quantity > 0 ? '+' : ''}
                  {p.quantity} clases
                </span>
                <span className="flex-1 text-muted-foreground">{p.note}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label="Quitar"
                  onClick={async () => {
                    await api.packageDelete(p.id)
                    reload()
                  }}
                >
                  <Trash2Icon />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <StudentDialog
        open={editing}
        onOpenChange={setEditing}
        student={student}
        onSaved={(s) => (s.ci !== student.ci ? navigate(`/alumnos/${s.ci}`, { replace: true }) : reload())}
      />
      <AddClassesDialog
        open={adding}
        onOpenChange={setAdding}
        ci={student.ci}
        defaultCategory={course?.categoryId || student.categoryId}
        onDone={(cat) => {
          setCourseId(cat)
          reload()
        }}
      />
      {agenda.element}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar la clase {toDelete?.number}?</AlertDialogTitle>
            <AlertDialogDescription>Se borran sus puntuaciones y el historial de envíos. No se puede deshacer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction destructive onClick={deleteLesson}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deletingStudent} onOpenChange={setDeletingStudent}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar a {student.firstName} {student.lastName}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borran todas sus clases y puntuaciones. No se puede deshacer. Si solo terminó el curso, mejor marcalo como “Finalizado” desde Editar datos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction destructive onClick={deleteStudent}>
              Eliminar alumno
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
