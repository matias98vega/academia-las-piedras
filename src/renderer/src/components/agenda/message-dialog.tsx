import * as React from 'react'
import { toast } from 'sonner'
import { CheckIcon, CopyIcon, MessageCircleIcon, PencilIcon } from 'lucide-react'
import type { Appointment } from '@shared/types'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useSticky } from '@/hooks/use-sticky'
import { WhatsAppPreview } from '@/components/whatsapp-preview'
import { AnimatedHeight } from '@/components/animated-height'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export type AppointmentMessageKind = 'appointment' | 'reminder'

/** Revisar y mandar por WhatsApp la confirmación o el recordatorio de un turno. */
export function MessageDialog({
  appointment,
  series,
  kind,
  onOpenChange,
  onSent
}: {
  appointment: Appointment | null
  /** Turnos que se repiten: una sola confirmación con todas las fechas. */
  series?: Appointment[]
  kind: AppointmentMessageKind
  onOpenChange: (o: boolean) => void
  onSent: () => void
}) {
  const { settings, bump } = useApp()
  const [text, setText] = React.useState('')
  const [editing, setEditing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  // el diálogo se abre recién cuando el mensaje está listo: si no, aparece vacío y crece (y salta)
  const [loadedFor, setLoadedFor] = React.useState<Appointment | null>(null)

  const ids = series && series.length > 1 ? series.map((a) => a.id) : null
  React.useEffect(() => {
    if (!appointment) return
    let alive = true
    ;(ids ? api.appointmentSeriesMessage(ids) : api.appointmentMessage(appointment.id, kind))
      .then((t) => {
        if (!alive) return
        setEditing(false)
        setText(t)
        setLoadedFor(appointment)
      })
      .catch((e) => {
        toast.error(errorMessage(e))
        onOpenChange(false)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointment, kind])

  const open = !!appointment && loadedFor === appointment
  // al cerrar se sigue mostrando lo último hasta que termina la animación
  const shown = useSticky(open ? appointment : null)

  async function send() {
    if (!appointment) return
    setBusy(true)
    try {
      const r = ids ? await api.appointmentSeriesSendWhatsApp(ids, text) : await api.appointmentSendWhatsApp(appointment.id, kind, text)
      if (r.ok) {
        toast.success('Se abrió el chat con el mensaje escrito. Solo falta tocar enviar en WhatsApp.')
        bump()
        onOpenChange(false)
        onSent()
      } else toast.error(r.error ?? 'No se pudo abrir WhatsApp.')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function markSent() {
    if (!appointment) return
    if (ids) await api.appointmentSeriesMarkSent(ids)
    else await api.appointmentMarkSent(appointment.id, kind)
    toast.success('Marcado como enviado')
    bump()
    onOpenChange(false)
    onSent()
  }

  const isExam = shown?.kind === 'exam'
  const title = kind === 'appointment' ? (isExam ? 'Confirmación de la prueba' : ids ? `Confirmación de las ${ids.length} clases` : 'Confirmación de la clase') : 'Recordatorio'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-x-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Para {shown?.studentName} · se abre {settings.whatsappTarget === 'desktop' ? 'la app de WhatsApp' : 'WhatsApp Web'} con este mensaje escrito.
          </DialogDescription>
        </DialogHeader>
        <AnimatedHeight>
          <div key={editing ? 'e' : 'p'} className="animate-fade rounded-lg bg-muted/50 p-4">
            {editing ? (
              <Textarea className="min-h-64 bg-card font-mono text-[13px]" value={text} onChange={(e) => setText(e.target.value)} />
            ) : (
              <WhatsAppPreview text={text} />
            )}
          </div>
        </AnimatedHeight>
        <DialogFooter className="flex-wrap items-center">
          <Button variant="ghost" size="sm" className="mr-auto" onClick={() => setEditing((e) => !e)}>
            <PencilIcon /> {editing ? 'Ver vista previa' : 'Editar texto'}
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={markSent}>
            <CheckIcon /> Marcar como enviado
          </Button>
          {settings.showCopyButton && (
            <Button
              variant="outline"
              onClick={async () => {
                await api.copyText(text)
                toast.success('Texto copiado')
              }}
            >
              <CopyIcon /> Copiar
            </Button>
          )}
          <Button onClick={send} disabled={busy || !text}>
            <MessageCircleIcon /> Abrir chat de WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
