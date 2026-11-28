import * as React from 'react'
import type { Appointment } from '@shared/types'
import { useApp } from '@/hooks/app-context'
import { AppointmentDialog, type AppointmentDraft } from './appointment-dialog'
import { AppointmentDetails } from './appointment-details'
import { MessageDialog, type AppointmentMessageKind } from './message-dialog'

/** Agrupa los diálogos de la agenda (nuevo/editar turno, detalle y envío por WhatsApp). */
export function useAgendaDialogs(onChanged: () => void) {
  const { bump } = useApp()
  const [draft, setDraft] = React.useState<AppointmentDraft | null>(null)
  const [formOpen, setFormOpen] = React.useState(false)
  const [detail, setDetail] = React.useState<Appointment | null>(null)
  const [msg, setMsg] = React.useState<{ a: Appointment; kind: AppointmentMessageKind } | null>(null)

  const element = (
    <>
      <AppointmentDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        draft={draft}
        onSaved={(a, notify) => {
          bump()
          onChanged()
          if (notify) setMsg({ a, kind: 'appointment' })
        }}
      />
      <AppointmentDetails
        appointment={detail}
        onOpenChange={(o) => !o && setDetail(null)}
        onEdit={(a) => {
          setDetail(null)
          setDraft({ ...a })
          setFormOpen(true)
        }}
        onMessage={(a, kind) => {
          setDetail(null)
          setMsg({ a, kind })
        }}
        onChanged={onChanged}
      />
      <MessageDialog appointment={msg?.a ?? null} kind={msg?.kind ?? 'appointment'} onOpenChange={(o) => !o && setMsg(null)} onSent={onChanged} />
    </>
  )

  return {
    element,
    newAppointment: (d: AppointmentDraft) => {
      setDraft(d)
      setFormOpen(true)
    },
    showDetails: (a: Appointment) => setDetail(a),
    sendMessage: (a: Appointment, kind: AppointmentMessageKind) => setMsg({ a, kind })
  }
}
