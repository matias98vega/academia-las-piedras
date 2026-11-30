import * as React from 'react'
import { toast } from 'sonner'
import { CheckIcon, CopyIcon, MessageCircleIcon, PencilIcon } from 'lucide-react'
import type { StudentMessageKind } from '@shared/types'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { WhatsAppPreview } from '@/components/whatsapp-preview'
import { AnimatedHeight } from '@/components/animated-height'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export interface StudentMessageTarget {
  kind: StudentMessageKind
  ci: string
  name: string
  /** Para permisos: la categoría. Para la felicitación: el id del turno de la prueba. */
  ref?: string
}

const TITLES: Record<StudentMessageKind, string> = {
  payment: 'Recordatorio de pago',
  permit: 'Aviso de vencimiento del permiso',
  exam_passed: 'Felicitación por aprobar'
}

/** Revisar y mandar por WhatsApp un aviso al alumno que no es de una clase (pago, permiso…). */
export function StudentMessageDialog({ target, onOpenChange, onSent }: { target: StudentMessageTarget | null; onOpenChange: (o: boolean) => void; onSent?: () => void }) {
  const { settings, bump } = useApp()
  const [text, setText] = React.useState('')
  const [editing, setEditing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (!target) return
    setEditing(false)
    api
      .studentMessage(target.kind, target.ci, target.ref)
      .then(setText)
      .catch((e) => {
        toast.error(errorMessage(e))
        onOpenChange(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const done = () => {
    bump()
    onOpenChange(false)
    onSent?.()
  }

  async function send() {
    if (!target) return
    setBusy(true)
    try {
      const r = await api.studentSendWhatsApp(target.kind, target.ci, text, target.ref)
      if (r.ok) {
        toast.success('Se abrió el chat con el mensaje escrito. Solo falta tocar enviar en WhatsApp.')
        done()
      } else toast.error(r.error ?? 'No se pudo abrir WhatsApp.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-x-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{target ? TITLES[target.kind] : ''}</DialogTitle>
          <DialogDescription>
            Para {target?.name} · se abre {settings.whatsappTarget === 'desktop' ? 'la app de WhatsApp' : 'WhatsApp Web'} con este mensaje escrito.
          </DialogDescription>
        </DialogHeader>
        <AnimatedHeight>
          <div key={editing ? 'e' : 'p'} className="animate-fade rounded-lg bg-muted/50 p-4">
            {editing ? (
              <Textarea className="min-h-56 bg-card font-mono text-[13px]" value={text} onChange={(e) => setText(e.target.value)} />
            ) : (
              <WhatsAppPreview text={text} />
            )}
          </div>
        </AnimatedHeight>
        <DialogFooter className="flex-wrap items-center">
          <Button variant="ghost" size="sm" className="mr-auto" onClick={() => setEditing((e) => !e)}>
            <PencilIcon /> {editing ? 'Ver vista previa' : 'Editar texto'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={async () => {
              if (!target) return
              await api.studentMarkSent(target.kind, target.ci, target.ref)
              toast.success('Marcado como enviado')
              done()
            }}
          >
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
