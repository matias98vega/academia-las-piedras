import * as React from 'react'
import { toast } from 'sonner'
import type { Appointment, AppointmentInput, AppointmentStatus } from '@shared/types'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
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

export interface AgendaActions {
  newAppointment: (d: AppointmentDraft) => void
  showDetails: (a: Appointment) => void
  sendMessage: (a: Appointment, kind: AppointmentMessageKind) => void
  edit: (a: Appointment) => void
  setStatus: (a: Appointment, status: AppointmentStatus) => Promise<void>
  /** Cambio rápido (instructor, vehículo…) sin abrir el formulario. */
  quickChange: (a: Appointment, patch: Partial<AppointmentInput>) => Promise<void>
  confirmDelete: (a: Appointment) => void
}

/** Agrupa los diálogos y acciones de la agenda (nuevo/editar turno, detalle, WhatsApp, cancelar, eliminar). */
export function useAgendaDialogs(onChanged: () => void): AgendaActions & { element: React.ReactNode } {
  const { bump } = useApp()
  const [draft, setDraft] = React.useState<AppointmentDraft | null>(null)
  const [formOpen, setFormOpen] = React.useState(false)
  const [detail, setDetail] = React.useState<Appointment | null>(null)
  const [msg, setMsg] = React.useState<{ a: Appointment; kind: AppointmentMessageKind } | null>(null)
  const [toDelete, setToDelete] = React.useState<Appointment | null>(null)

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
        await api.appointmentSetStatus(a.id, status)
        toast.success(status === 'cancelled' ? 'Turno cancelado' : 'Turno reactivado')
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
        toast.success('Turno actualizado')
        changed()
      } catch (e) {
        toast.error(errorMessage(e))
      }
    },
    confirmDelete: (a) => setToDelete(a)
  }

  const element = (
    <>
      <AppointmentDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        draft={draft}
        onSaved={(a, notify) => {
          changed()
          if (notify) setMsg({ a, kind: 'appointment' })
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
        onChanged={onChanged}
      />
      <MessageDialog appointment={msg?.a ?? null} kind={msg?.kind ?? 'appointment'} onOpenChange={(o) => !o && setMsg(null)} onSent={onChanged} />
      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar el turno de {toDelete?.studentName}?</AlertDialogTitle>
            <AlertDialogDescription>Si el alumno no va a venir, es mejor “Cancelar turno”, así queda registrado. Eliminar lo borra del todo.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction
              destructive
              onClick={async () => {
                if (!toDelete) return
                await api.appointmentDelete(toDelete.id)
                toast.success('Turno eliminado')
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
