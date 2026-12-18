import * as React from 'react'
import { usePinLocked } from '@/components/pin'
import { Link, useNavigate } from 'react-router-dom'
import { PlusIcon, SearchIcon, UsersIcon } from 'lucide-react'
import type { StudentQuery } from '@shared/api'
import { formatCi, formatDate, formatPhone } from '@shared/format'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { useAsync } from '@/hooks/use-async'
import { PageHeader } from '@/components/layout'
import { StudentDialog } from '@/components/student-dialog'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table'
import { TablePagination, usePagination } from '@/components/table-pagination'
import { SortableHead, useSort } from '@/components/sortable-head'
import { useAgendaDialogs } from '@/components/agenda/use-agenda-dialogs'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { BellIcon, WalletIcon, ArchiveIcon, ArchiveRestoreIcon, CalendarPlusIcon, ClipboardCheckIcon, ClipboardPenIcon, CopyIcon, ExternalLinkIcon, SendIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn, errorMessage } from '@/lib/utils'
import { notifyWithUndo } from '@/lib/undo'
import { useModuleEnabled } from '@/modules/enabled'
import { PermitBadge } from '@/modules/permits/permit-badge'
import { PaymentDialog, type PaymentTarget } from '@/modules/payments/payment-dialog'
import { StudentMessageDialog, type StudentMessageTarget } from '@/components/student-message-dialog'
import { formatMoney } from '@shared/message'
import type { StudentSummary } from '@shared/types'

type SortKey = 'num' | 'ci' | 'name' | 'cat' | 'classes' | 'last' | 'phone' | 'send' | 'balance'

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true })

/** Comparadores por columna. Los vacíos van siempre al final. */
const COMPARE: Record<SortKey, (a: StudentSummary, b: StudentSummary) => number> = {
  num: (a, b) => (!a.fileNumber ? 1 : 0) - (!b.fileNumber ? 1 : 0) || collator.compare(a.fileNumber, b.fileNumber),
  ci: (a, b) => Number(a.ci) - Number(b.ci),
  name: (a, b) => collator.compare(`${a.firstName} ${a.lastName}`, `${b.firstName} ${b.lastName}`),
  cat: (a, b) => collator.compare(catNames(a), catNames(b)),
  classes: (a, b) => a.lessonsDone - b.lessonsDone || a.classesContracted - b.classesContracted,
  last: (a, b) => (a.lastLessonDate ?? '').localeCompare(b.lastLessonDate ?? ''),
  phone: (a, b) => collator.compare(a.phone, b.phone),
  send: (a, b) => Number(b.pendingSend) - Number(a.pendingSend) || (a.lastSendAt ?? '').localeCompare(b.lastSendAt ?? ''),
  balance: (a, b) => a.charged - a.paid - (b.charged - b.paid)
}

function catNames(s: StudentSummary): string {
  return s.courses.length ? s.courses.map((c) => c.categoryName).join(' ') : (s.categoryName ?? '')
}

const EMPTY: Partial<Record<SortKey, (s: StudentSummary) => boolean>> = {
  cat: (s) => !catNames(s),
  last: (s) => !s.lastLessonDate,
  phone: (s) => !s.phone,
  send: (s) => !s.pendingSend && !s.lastSendAt
}

function sortStudents(list: StudentSummary[], key: SortKey | null, dir: 'asc' | 'desc'): StudentSummary[] {
  if (!key) return list
  const isEmpty = EMPTY[key]
  const sign = dir === 'asc' ? 1 : -1
  return [...list].sort((a, b) => {
    if (isEmpty) {
      const ea = isEmpty(a)
      const eb = isEmpty(b)
      if (ea !== eb) return ea ? 1 : -1
    }
    return sign * COMPARE[key](a, b) || collator.compare(a.lastName, b.lastName)
  })
}

export function StudentsPage() {
  const { catalogs, settings } = useApp()
  const navigate = useNavigate()
  const [search, setSearch] = React.useState('')
  const [debounced, setDebounced] = React.useState('')
  const [category, setCategory] = React.useState('all')
  const [status, setStatus] = React.useState<NonNullable<StudentQuery['status']>>('active')
  const [creating, setCreating] = React.useState(false)

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 150)
    return () => clearTimeout(t)
  }, [search])

  const [sort, toggleSort] = useSort<SortKey>('orden-alumnos')
  const { data: rawStudents = [], loading, reload } = useAsync(
    () => api.studentsList({ search: debounced, status, categoryId: category === 'all' ? null : Number(category) }),
    [debounced, status, category]
  )
  const students = React.useMemo(() => sortStudents(rawStudents, sort.key, sort.dir), [rawStudents, sort])
  const pages = usePagination(students, 'alumnos', `${debounced}|${status}|${category}|${sort.key}|${sort.dir}`)
  const agenda = useAgendaDialogs(reload)
  const agendaOn = useModuleEnabled('agenda')
  // con Pagos protegido por el PIN, la columna "Debe" no se ve hasta ingresarlo
  const paymentsOn = useModuleEnabled('payments') && !usePinLocked('payments')
  const permitsOn = useModuleEnabled('permits')
  const sendsOn = useModuleEnabled('sends')
  const [payTarget, setPayTarget] = React.useState<PaymentTarget | null>(null)
  const [msg, setMsg] = React.useState<StudentMessageTarget | null>(null)

  async function openPendingSend(s: StudentSummary) {
    const p = (await api.pendingSends()).find((x) => x.studentCi === s.ci)
    if (p) navigate(`/clases/${p.lessonId}/enviar`)
  }

  async function toggleActive(s: StudentSummary) {
    try {
      await api.studentSave(
        { ci: s.ci, firstName: s.firstName, lastName: s.lastName, categoryId: s.categoryId, phone: s.phone, email: s.email, notes: s.notes, active: !s.active },
        s.ci
      )
      notifyWithUndo(s.active ? `${s.firstName} quedó como finalizado` : `${s.firstName} volvió a activos`, reload)
      reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Alumnos"
        description="Buscá por cédula o nombre para ver la ficha o cargar una clase. Clic derecho sobre un alumno para más opciones."
        actions={
          <Button onClick={() => setCreating(true)}>
            <PlusIcon /> Nuevo alumno
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <InputGroup className="min-w-72 flex-1">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            autoFocus
            placeholder={settings.studentNumbers ? 'Buscar por cédula, Nº o nombre…' : 'Buscar por cédula o nombre…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && students.length === 1) navigate(`/alumnos/${students[0].ci}`)
            }}
          />
        </InputGroup>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las categorías</SelectItem>
            {catalogs.categories.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                Categoría {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Activos</SelectItem>
            <SelectItem value="inactive">Finalizados</SelectItem>
            <SelectItem value="all">Todos</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              {settings.studentNumbers && <SortableHead label="Nº" sortKey="num" sort={sort} onSort={toggleSort} className="w-16 pl-4" />}
              <SortableHead label="Cédula" sortKey="ci" sort={sort} onSort={toggleSort} className={settings.studentNumbers ? undefined : 'pl-4'} />
              <SortableHead label="Nombre" sortKey="name" sort={sort} onSort={toggleSort} />
              <SortableHead label="Clases" sortKey="classes" sort={sort} onSort={toggleSort} hint="Clases hechas / contratadas, por categoría" />
              <SortableHead label="Última clase" sortKey="last" sort={sort} onSort={toggleSort} />
              <SortableHead label="WhatsApp" sortKey="phone" sort={sort} onSort={toggleSort} />
              {sendsOn && (
              <SortableHead
                label="Notificación"
                sortKey="send"
                sort={sort}
                onSort={toggleSort}
                hint="Resumen de la última clase por WhatsApp: «Pendiente» si todavía no se mandó; si no, la fecha del último envío"
              />
              )}
              {paymentsOn && <SortableHead label="Debe" sortKey="balance" sort={sort} onSort={toggleSort} hint="Lo contratado menos lo pagado" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pages.rows.map((s) => {
              const courses = s.courses.length ? s.courses : [{ categoryId: s.categoryId ?? 0, categoryName: s.categoryName ?? '', contracted: s.classesContracted, done: s.lessonsDone }]
              return (
                <ContextMenu key={s.ci}>
                <ContextMenuTrigger asChild>
                <TableRow className="cursor-default data-[state=open]:bg-muted" onClick={() => navigate(`/alumnos/${s.ci}`)}>
                  {settings.studentNumbers && <TableCell className="pl-4 font-medium tabular-nums">{s.fileNumber || <span className="text-muted-foreground">—</span>}</TableCell>}
                  <TableCell className={cn('text-muted-foreground', !settings.studentNumbers && 'pl-4')}>{formatCi(s.ci)}</TableCell>
                  {/* El aviso va debajo del nombre (y no al lado) para que la tabla entre en la ventana. */}
                  <TableCell className="font-medium">
                    <div className="flex flex-col items-start gap-1">
                      <Link to={`/alumnos/${s.ci}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>
                        {s.firstName} {s.lastName}
                      </Link>
                      {!s.active && <Badge variant="secondary">Finalizado</Badge>}
                      {permitsOn && s.active && s.permitExpires && <PermitBadge expires={s.permitExpires} showOk={false} />}
                      {s.noShows > 0 && <Badge variant="secondary">{s.noShows === 1 ? "1 falta" : `${s.noShows} faltas`}</Badge>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1.5">
                      {courses.map((c) => (
                        <div key={c.categoryId} className="flex items-center gap-2">
                          {c.categoryName && (
                            <Badge variant="outline" className="min-w-8">
                              {c.categoryName}
                            </Badge>
                          )}
                          <Progress value={c.contracted ? (c.done / c.contracted) * 100 : 0} className="w-12" />
                          <span className="text-xs text-muted-foreground">
                            {c.done} / {c.contracted}
                          </span>
                        </div>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {s.lastLessonDate ? (
                      <div className="flex flex-col">
                        <span>{formatDate(s.lastLessonDate)}</span>
                        {s.lastLessonType && <span className="text-xs">{s.lastLessonType}</span>}
                      </div>
                    ) : (
                      'Sin clases'
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{s.phone ? formatPhone(s.phone, settings.countryCode) : <span className="text-warning">Falta</span>}</TableCell>
                  {sendsOn && (
                  <TableCell>
                    {s.pendingSend ? (
                      <Badge variant="warning">Pendiente</Badge>
                    ) : s.lastSendAt ? (
                      <span className="text-xs text-muted-foreground">{formatDate(s.lastSendAt.slice(0, 10))}</span>
                    ) : null}
                  </TableCell>
                  )}
                  {paymentsOn && (
                    <TableCell className={s.charged - s.paid > 0 ? 'font-medium text-warning' : 'text-muted-foreground'}>
                      {s.charged - s.paid > 0 ? formatMoney(s.charged - s.paid, settings.currency) : s.charged ? 'Al día' : '—'}
                    </TableCell>
                  )}
                </TableRow>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-60">
                  <ContextMenuLabel>
                    {s.firstName} {s.lastName}
                  </ContextMenuLabel>
                  <ContextMenuItem onSelect={() => navigate(`/alumnos/${s.ci}`)}>
                    <ExternalLinkIcon /> Ver ficha
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={() => navigate(`/alumnos/${s.ci}/clases/nueva`)}>
                    <ClipboardPenIcon /> Cargar clase
                  </ContextMenuItem>
                  {agendaOn && (
                    <>
                      <ContextMenuSeparator />
                      <ContextMenuItem onSelect={() => agenda.newAppointment({ studentCi: s.ci })}>
                        <CalendarPlusIcon /> Agendar clase
                      </ContextMenuItem>
                      <ContextMenuItem onSelect={() => agenda.newAppointment({ studentCi: s.ci, kind: 'exam' })}>
                        <ClipboardCheckIcon /> Agendar prueba
                      </ContextMenuItem>
                    </>
                  )}
                  {paymentsOn && (
                    <>
                      <ContextMenuSeparator />
                      <ContextMenuItem onSelect={() => setPayTarget({ ci: s.ci, name: `${s.firstName} ${s.lastName}`, balance: s.charged - s.paid })}>
                        <WalletIcon /> Registrar pago
                      </ContextMenuItem>
                      <ContextMenuItem
                        disabled={!(s.charged - s.paid > 0) || !s.phone}
                        onSelect={() => setMsg({ kind: 'payment', ci: s.ci, name: `${s.firstName} ${s.lastName}` })}
                      >
                        <BellIcon /> Recordar pago
                      </ContextMenuItem>
                    </>
                  )}
                  <ContextMenuSeparator />
                  <ContextMenuItem disabled={!s.pendingSend} onSelect={() => void openPendingSend(s)}>
                    <SendIcon /> Enviar resumen pendiente
                  </ContextMenuItem>
                  <ContextMenuItem
                    onSelect={async () => {
                      await api.copyText(formatCi(s.ci))
                      toast.success('Cédula copiada')
                    }}
                  >
                    <CopyIcon /> Copiar cédula
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem onSelect={() => void toggleActive(s)}>
                    {s.active ? <ArchiveIcon /> : <ArchiveRestoreIcon />} {s.active ? 'Marcar como finalizado' : 'Volver a activo'}
                  </ContextMenuItem>
                </ContextMenuContent>
                </ContextMenu>
              )
            })}
            {!loading && students.length === 0 && (
              <TableRow>
                <TableCell colSpan={(paymentsOn ? 7 : 6) + (settings.studentNumbers ? 1 : 0)} className="hover:bg-transparent">
                  <Empty className="py-10">
                    <EmptyHeader>
                      <EmptyMedia>{debounced ? <SearchIcon /> : <UsersIcon />}</EmptyMedia>
                      <EmptyTitle>{debounced ? 'No hay alumnos que coincidan' : 'Todavía no hay alumnos'}</EmptyTitle>
                      <EmptyDescription>{debounced ? settings.studentNumbers ? 'Probá con otra parte del nombre, la cédula o el Nº.' : 'Probá con otra parte del nombre o con la cédula.' : 'Creá el primero con “Nuevo alumno”.'}</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <TablePagination p={pages} noun={['alumno', 'alumnos']} />
      <StudentDialog open={creating} onOpenChange={setCreating} onSaved={(s) => navigate(`/alumnos/${s.ci}`)} />
      {agenda.element}
      <PaymentDialog target={payTarget} onOpenChange={(o) => !o && setPayTarget(null)} onSaved={reload} />
      <StudentMessageDialog target={msg} onOpenChange={(o) => !o && setMsg(null)} />
    </div>
  )
}
