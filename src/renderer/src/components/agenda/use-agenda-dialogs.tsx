import * as React from 'react'
import { toast } from 'sonner'
import type { Appointment, AppointmentInput, AppointmentStatus } from '@shared/types'
import { api } from '@/lib/api'
import { cancelConfirmOptions, notifyDeleted, notifyWithUndo, statusChangedMessage } from '@/lib/undo'
import { useConfirm } from '@/components/confirm'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useSticky } from '@/hooks/use-sticky'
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
import { AppointmentDialog, type AppointmentDraft } from './appointment-dialog'
import { AppointmentDetails } from './appointment-details'
import { MessageDialog, type AppointmentMessageKind } from './message-dialog'
import { ExamResultDialog } from './exam-result-dialog'
import { NoShowDialog } from './no-show-dialog'
import { StudentMessageDialog, type StudentMessageTarget } from '@/components/student-message-dialog'
import { useNavigate } from 'react-router-dom'

export interface AgendaActions {
  newAppointment: (d: AppointmentDraft) => void
  showDetails: (a: Appointment) => void
  sendMessage: (a: Appointment, kind: AppointmentMessageKind) => void
  edit: (a: Appointment) => void
  setStatus: (a: Appointment, status: AppointmentStatus) => Promise<void>
  /** Cambio rápido (instructor, vehículo…) sin abrir el formulario. */
  quickChange: (a: Appointment, patch: Partial<AppointmentInput>) => Promise<void>
  confirmDelete: (a: Appointment) => void
  /** Cargar (o cambiar) si aprobó la prueba. */
  examResult: (a: Appointment) => void
  /** "No vino": registrar la falta. */
  markNoShow: (a: Appointment) => void
}

/** Agrupa los diálogos y acciones de la agenda (nuevo/editar turno, detalle, WhatsApp, cancelar, eliminar). */
export function useAgendaDialogs(onChanged: () => void): AgendaActions & { element: React.ReactNode } {
  const { bump } = useApp()
  const [confirm, confirmElement] = useConfirm()
  const [draft, setDraft] = React.useState<AppointmentDraft | null>(null)
  const [formOpen, setFormOpen] = React.useState(false)
  const [detail, setDetail] = React.useState<Appointment | null>(null)
  const [msg, setMsg] = React.useState<{ a: Appointment; kind: AppointmentMessageKind; series?: Appointment[] } | null>(null)
  const [toDelete, setToDelete] = React.useState<Appointment | null>(null)
  const deleting = useSticky(toDelete) // para que el título no desaparezca mientras se cierra
  const [resultFor, setResultFor] = React.useState<Appointment | null>(null)
  const [noShowFor, setNoShowFor] = React.useState<Appointment | null>(null)
  const [congrats, setCongrats] = React.useState<StudentMessageTarget | null>(null)
  const navigate = useNavigate()

  const changed = React.useCallback(() => {
    bump()
    onChanged()
  }, [bump, onChanged])

  const actions: AgendaActions = {
    newAppointment: (d) => {
      setDraft(d)
      setFormOpen(true)
    },
    showDetails: (a) => setDetail(a),
    sendMessage: (a, kind) => setMsg({ a, kind }),
    edit: (a) => {
      setDetail(null)
      setDraft({ ...a })
      setFormOpen(true)
    },
    setStatus: async (a, status) => {
      try {
        if (status === 'cancelled' && !(await confirm(cancelConfirmOptions(a)))) return
        await api.appointmentSetStatus(a.id, status)
        notifyWithUndo(statusChangedMessage(a, status), changed)
        changed()
      } catch (e) {
        toast.error(errorMessage(e))
      }
    },
    quickChange: async (a, patch) => {
      try {
        await api.appointmentSave({
          id: a.id,
          kind: a.kind,
          examMode: a.examMode,
          studentCi: a.studentCi,
          date: a.date,
          start: a.start,
          duration: a.duration,
          categoryId: a.categoryId,
          instructorId: a.instructorId,
          vehicleId: a.vehicleId,
          classTypeId: a.classTypeId,
          notes: a.notes,
          ...patch
        })
        notifyWithUndo('Turno actualizado', changed)
        changed()
      } catch (e) {
        toast.error(errorMessage(e))
      }
    },
    confirmDelete: (a) => setToDelete(a),
    markNoShow: (a) => {
      setDetail(null)
      setNoShowFor(a)
    },
    examResult: (a) => {
      setDetail(null)
      setResultFor(a)
    }
  }

  const element = (
    <>
      {confirmElement}
      <AppointmentDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        draft={draft}
        onSaved={(a, notify, series) => {
          changed()
          if (notify) setMsg({ a, kind: 'appointment', series })
        }}
      />
      <AppointmentDetails
        appointment={detail}
        onOpenChange={(o) => !o && setDetail(null)}
        onEdit={actions.edit}
        onMessage={(a, kind) => {
          setDetail(null)
          setMsg({ a, kind })
        }}
        onExamResult={actions.examResult}
        onNoShow={actions.markNoShow}
        onChanged={onChanged}
      />
      <NoShowDialog appointment={noShowFor} onOpenChange={(o) => !o && setNoShowFor(null)} onSaved={changed} />
      <ExamResultDialog
        appointment={resultFor}
        onOpenChange={(o) => !o && setResultFor(null)}
        onSaved={({ a, congratulate }) => {
          changed()
          if (congratulate) setCongrats({ kind: 'exam_passed', ci: a.studentCi, name: a.studentName, ref: String(a.id) })
          else if (a.examResult === 'failed')
            // no se reagenda: primero suele tomar más clases
            toast('¿Le sumás clases de repaso?', {
              description: 'La próxima prueba la podés agendar cuando esté listo.',
              action: { label: 'Sumar clases', onClick: () => navigate(`/alumnos/${a.studentCi}?sumar=${a.categoryId ?? ''}`) }
            })
        }}
      />
      <StudentMessageDialog target={congrats} onOpenChange={(o) => !o && setCongrats(null)} onSent={onChanged} />
      <MessageDialog appointment={msg?.a ?? null} series={msg?.series} kind={msg?.kind ?? 'appointment'} onOpenChange={(o) => !o && setMsg(null)} onSent={onChanged} />
      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar el turno de {deleting?.studentName}?</AlertDialogTitle>
            <AlertDialogDescription>Si el alumno no va a venir, es mejor “Cancelar turno”, así queda registrado. Eliminar lo borra del todo.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction
              destructive
              onClick={async () => {
                if (!toDelete) return
                await api.appointmentDelete(toDelete.id)
                notifyDeleted('Turno eliminado')
                setToDelete(null)
                changed()
              }}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )

  return { element, ...actions }
}
