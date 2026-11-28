import * as React from 'react'
import { toast } from 'sonner'
import { CheckIcon, CopyIcon, MessageCircleIcon, PencilIcon } from 'lucide-react'
import type { Appointment } from '@shared/types'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { WhatsAppPreview } from '@/components/whatsapp-preview'
import { AnimatedHeight } from '@/components/animated-height'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export type AppointmentMessageKind = 'appointment' | 'reminder'

/** Revisar y mandar por WhatsApp la confirmación o el recordatorio de un turno. */
export function MessageDialog({
  appointment,
  kind,
  onOpenChange,
  onSent
}: {
  appointment: Appointment | null
  kind: AppointmentMessageKind
  onOpenChange: (o: boolean) => void
  onSent: () => void
}) {
  const { settings, bump } = useApp()
  const [text, setText] = React.useState('')
  const [editing, setEditing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (!appointment) return
    setEditing(false)
    void api.appointmentMessage(appointment.id, kind).then(setText)
  }, [appointment, kind])

  async function send() {
    if (!appointment) return
    setBusy(true)
    try {
      const r = await api.appointmentSendWhatsApp(appointment.id, kind, text)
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
    await api.appointmentMarkSent(appointment.id, kind)
    toast.success('Marcado como enviado')
    bump()
    onOpenChange(false)
    onSent()
  }

  const isExam = appointment?.kind === 'exam'
  const title = kind === 'appointment' ? (isExam ? 'Confirmación de la prueba' : 'Confirmación de la clase') : 'Recordatorio'
  return (
    <Dialog open={!!appointment} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-x-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Para {appointment?.studentName} · se abre {settings.whatsappTarget === 'desktop' ? 'la app de WhatsApp' : 'WhatsApp Web'} con este mensaje escrito.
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
