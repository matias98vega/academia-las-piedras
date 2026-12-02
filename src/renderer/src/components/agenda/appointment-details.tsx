import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { AwardIcon, BellIcon, ClipboardPenIcon, MessageCircleIcon, PencilIcon, RotateCcwIcon, Trash2Icon, UserXIcon, XCircleIcon } from 'lucide-react'
import type { Appointment } from '@shared/types'
import { EXAM_MODE_LABELS } from '@shared/types'
import { ExamInstanceBadge } from './exam-instance-badge'
import { endTime, longDayLabel } from '@shared/agenda'
import { formatCi, formatPhone, formatDate, todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { useSticky } from '@/hooks/use-sticky'
import { cancelConfirmOptions, notifyDeleted, notifyWithUndo, statusChangedMessage } from '@/lib/undo'
import { useConfirm } from '@/components/confirm'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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

export function StatusBadge({ a }: { a: Appointment }) {
  if (a.status === 'cancelled') return <Badge variant="secondary">Cancelado</Badge>
  if (a.status === 'no_show') return <Badge variant="destructive">No vino</Badge>
  if (a.kind === 'exam' && a.examResult === 'passed') return <Badge variant="success">Aprobó</Badge>
  if (a.kind === 'exam' && a.examResult === 'failed') return <Badge variant="destructive">No aprobó</Badge>
  if (a.kind === 'exam' && a.date < todayIso()) return <Badge variant="warning">Falta el resultado</Badge>
  if (a.status === 'done') return <Badge variant="success">Clase cargada</Badge>
  return <Badge variant="outline">Agendado</Badge>
}

/** "No aprobó el práctico", "No aprobó" o "Aprobó". */
export function examResultLabel(a: Appointment): string {
  if (a.examResult === 'passed') return 'Aprobó'
  if (a.examResult !== 'failed') return 'Sin cargar'
  if (!a.examFailedPart) return 'No aprobó'
  return a.examFailedPart === 'both' ? 'No aprobó ninguna de las dos partes' : `No aprobó el ${a.examFailedPart === 'theory' ? 'teórico' : 'práctico'}`
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  )
}

const sentLabel = (iso: string | null) => (iso ? `Enviado ${formatDate(iso.slice(0, 10), true)}` : 'Sin enviar')

export function AppointmentDetails({
  appointment,
  onOpenChange,
  onEdit,
  onMessage,
  onExamResult,
  onNoShow,
  onChanged
}: {
  appointment: Appointment | null
  onOpenChange: (o: boolean) => void
  onEdit: (a: Appointment) => void
  onMessage: (a: Appointment, kind: 'appointment' | 'reminder') => void
  onExamResult: (a: Appointment) => void
  onNoShow: (a: Appointment) => void
  onChanged: () => void
}) {
  const navigate = useNavigate()
  const { settings, bump } = useApp()
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const [confirm, confirmElement] = useConfirm()
  const a = useSticky(appointment) // al cerrar sigue mostrando el turno hasta que termina la animación

  async function setStatus(status: Appointment['status']) {
    if (!a) return
    try {
      if (status === 'cancelled' && !(await confirm(cancelConfirmOptions(a)))) return
      await api.appointmentSetStatus(a.id, status)
      notifyWithUndo(statusChangedMessage(a, status), onChanged)
      bump()
      onChanged()
      onOpenChange(false)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function remove() {
    if (!a) return
    await api.appointmentDelete(a.id)
    notifyDeleted('Turno eliminado')
    bump()
    onChanged()
    onOpenChange(false)
  }

  const isPastOrToday = !!a && a.date <= todayIso()

  return (
    <>
      <Dialog open={!!appointment} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          {a && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  {a.studentName} <StatusBadge a={a} />
                  {a.kind === 'exam' && (
                    <Badge className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">Prueba</Badge>
                  )}
                </DialogTitle>
                <DialogDescription>
                  {longDayLabel(a.date)} · {a.start} a {endTime(a.start, a.duration)}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col">
                <Row label="Cédula">{formatCi(a.studentCi)}</Row>
                <Row label="Celular">{a.studentPhone ? formatPhone(a.studentPhone, settings.countryCode) : <span className="text-warning">Sin celular</span>}</Row>
                <Row label="Categoría">{a.categoryName ?? '—'}</Row>
                {a.kind === 'exam' && (
                  <Row label="Prueba">
                    <span className="flex items-center gap-2">
                      <ExamInstanceBadge a={a} />
                      {a.examInstanceDescription ?? (a.examMode ? EXAM_MODE_LABELS[a.examMode] : '—')}
                    </span>
                  </Row>
                )}
                {a.kind === 'exam' && isPastOrToday && a.status !== 'cancelled' && a.status !== 'no_show' && <Row label="Resultado">{examResultLabel(a)}</Row>}
                {a.status === 'no_show' && <Row label="Falta">{a.noShowCharged ? 'No vino · se descontó la clase' : 'No vino · no se descontó la clase'}</Row>}
                <Row label={a.kind === 'exam' ? 'Lo acompaña' : 'Instructor'}>{a.instructorName ?? 'Sin asignar'}</Row>
                <Row label="Vehículo">{a.vehicleName ?? 'Sin vehículo'}</Row>
                {a.kind !== 'exam' && <Row label="Tipo">{a.classTypeName ?? '—'}</Row>}
                {a.notes && <Row label="Notas">{a.notes}</Row>}
                <Row label="Confirmación">{sentLabel(a.confirmationSentAt)}</Row>
                <Row label="Recordatorio">{sentLabel(a.reminderSentAt)}</Row>
              </div>
              {a.status === 'scheduled' && (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant={a.confirmationSentAt ? 'outline' : 'default'} disabled={!a.studentPhone} onClick={() => onMessage(a, 'appointment')}>
                    <MessageCircleIcon /> {a.confirmationSentAt ? 'Reenviar confirmación' : 'Enviar confirmación'}
                  </Button>
                  <Button variant="outline" disabled={!a.studentPhone} onClick={() => onMessage(a, 'reminder')}>
                    <BellIcon /> Recordatorio
                  </Button>
                  {isPastOrToday && a.kind !== 'exam' && (
                    <Button
                      variant="outline"
                      className="col-span-2"
                      onClick={() => navigate(`/alumnos/${a.studentCi}/clases/nueva?turno=${a.id}${a.categoryId ? `&cat=${a.categoryId}` : ''}`)}
                    >
                      <ClipboardPenIcon /> Cargar las notas de esta clase
                    </Button>
                  )}
                </div>
              )}
              {a.kind === 'exam' && isPastOrToday && a.status !== 'cancelled' && a.status !== 'no_show' && (
                <Button variant={a.examResult ? 'outline' : 'default'} onClick={() => onExamResult(a)}>
                  <AwardIcon /> {a.examResult ? 'Cambiar el resultado' : 'Cargar el resultado'}
                </Button>
              )}
              {a.status === 'done' && a.lessonId && (
                <Button variant="outline" onClick={() => navigate(`/clases/${a.lessonId}/enviar`)}>
                  Ver el resumen de la clase
                </Button>
              )}
              <DialogFooter className="flex-wrap gap-y-2 sm:justify-between">
                <div className="flex flex-wrap gap-1">
                  <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                    <Trash2Icon /> Eliminar
                  </Button>
                  {a.status === 'scheduled' && (
                    <Button variant="ghost" size="sm" onClick={() => setStatus('cancelled')}>
                      <XCircleIcon /> Cancelar turno
                    </Button>
                  )}
                  {a.status === 'scheduled' && isPastOrToday && (
                    <Button variant="ghost" size="sm" onClick={() => onNoShow(a)}>
                      <UserXIcon /> No vino
                    </Button>
                  )}
                  {a.status === 'cancelled' && (
                    <Button variant="ghost" size="sm" onClick={() => setStatus('scheduled')}>
                      <RotateCcwIcon /> Reactivar
                    </Button>
                  )}
                  {a.status === 'no_show' && (
                    <Button variant="ghost" size="sm" onClick={() => setStatus('scheduled')}>
                      <RotateCcwIcon /> Quitar la falta
                    </Button>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => navigate(`/alumnos/${a.studentCi}`)}>
                    Ver ficha
                  </Button>
                  {a.status === 'scheduled' && (
                    <Button size="sm" onClick={() => onEdit(a)}>
                      <PencilIcon /> Editar
                    </Button>
                  )}
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      {confirmElement}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este turno?</AlertDialogTitle>
            <AlertDialogDescription>Si el alumno no va a venir, es mejor “Cancelar turno”, así queda registrado. Eliminar lo borra del todo.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction destructive onClick={remove}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
