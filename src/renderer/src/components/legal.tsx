// Términos y condiciones y política de privacidad en la interfaz: el cuadro para leerlos, la
// casilla para aceptarlos al activar y el aviso cuando hay una versión nueva. Los textos están en
// src/shared/legal.ts.

import * as React from 'react'
import { toast } from 'sonner'
import { FileTextIcon, RefreshCwIcon, ShieldCheckIcon } from 'lucide-react'
import { LEGAL_DOCS, type LegalDoc } from '@shared/legal'
import type { LicenseView } from '@shared/license'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

type DocId = keyof typeof LEGAL_DOCS

function LegalDocBody({ doc }: { doc: LegalDoc }) {
  return (
    <div className="flex flex-col gap-4 text-sm leading-relaxed text-muted-foreground">
      <p>{doc.intro}</p>
      {doc.sections.map((s) => (
        <section key={s.heading} className="flex flex-col gap-1.5">
          <h3 className="font-medium text-foreground">{s.heading}</h3>
          {s.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </section>
      ))}
    </div>
  )
}

/** Abre un documento legal en un cuadro: `open('terminos')`. Hay que dibujar `element`. */
export function useLegalDoc(): { open: (id: DocId) => void; element: React.ReactNode } {
  const [id, setId] = React.useState<DocId | null>(null)
  const [last, setLast] = React.useState<DocId>('terminos') // mientras se cierra sigue mostrando el mismo
  const doc = LEGAL_DOCS[id ?? last]
  const element = (
    <Dialog open={id !== null} onOpenChange={(o) => !o && setId(null)}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 pt-6 pb-4">
          <DialogTitle>{doc.title}</DialogTitle>
          <DialogDescription className="sr-only">{doc.intro}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <LegalDocBody doc={doc} />
        </div>
        <DialogFooter className="border-t px-6 py-4">
          <Button onClick={() => setId(null)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
  return {
    open: (d) => {
      setLast(d)
      setId(d)
    },
    element
  }
}

const linkClass = 'font-medium text-foreground underline underline-offset-4 hover:text-foreground/80'

/** "Leí y acepto los términos y condiciones y la política de privacidad", con los dos para leer. */
export function TermsCheckbox({ checked, onCheckedChange, open }: { checked: boolean; onCheckedChange: (v: boolean) => void; open: (id: DocId) => void }) {
  return (
    <div className="flex items-start gap-2.5 text-sm text-muted-foreground">
      <Checkbox id="accept-terms" checked={checked} onCheckedChange={(v) => onCheckedChange(v === true)} className="mt-0.5" />
      <label htmlFor="accept-terms" className="leading-snug">
        Leí y acepto los{' '}
        <button type="button" className={linkClass} onClick={() => open('terminos')}>
          términos y condiciones
        </button>{' '}
        y la{' '}
        <button type="button" className={linkClass} onClick={() => open('privacidad')}>
          política de privacidad
        </button>
        .
      </label>
    </div>
  )
}

/** Botones para leer los dos documentos (Configuración → Licencia, Ayuda). */
export function LegalDocButtons({ open }: { open: (id: DocId) => void }) {
  return (
    <>
      <Button variant="outline" onClick={() => open('terminos')}>
        <FileTextIcon /> Términos y condiciones
      </Button>
      <Button variant="outline" onClick={() => open('privacidad')}>
        <ShieldCheckIcon /> Política de privacidad
      </Button>
    </>
  )
}

/**
 * Pide aceptar los términos vigentes cuando todavía no se aceptaron (una instalación activada
 * antes de que existieran) o cuando cambiaron. Sin aceptarlos no se sigue; si no hay internet
 * se puede dejar para la próxima vez que se abra la app.
 */
export function TermsUpdateDialog({ view }: { view: LicenseView }) {
  const [accepted, setAccepted] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const [later, setLater] = React.useState(false)
  const legal = useLegalDoc()
  const open = view.termsPending && !view.blocked && !later
  const changed = Boolean(view.termsVersion) // ya había aceptado otros: son términos nuevos

  const submit = async () => {
    setBusy(true)
    try {
      await api.licenseAcceptTerms()
      toast.success('¡Gracias! Quedó registrado.')
    } catch (e) {
      setFailed(true)
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Dialog open={open}>
        <DialogContent className="sm:max-w-md" showCloseButton={false} onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>{changed ? 'Actualizamos los términos y condiciones' : 'Términos y condiciones'}</DialogTitle>
            <DialogDescription>
              {changed
                ? 'Cambiaron los términos y condiciones o la política de privacidad de la app. Leelos y aceptalos para seguir usándola. Si no estás de acuerdo, podés cancelar la suscripción sin costo.'
                : 'Para seguir usando la app, leé y aceptá los términos y condiciones y la política de privacidad. Explican qué incluye la suscripción, cómo se cobra y qué pasa con tus datos.'}
            </DialogDescription>
          </DialogHeader>
          <TermsCheckbox checked={accepted} onCheckedChange={setAccepted} open={legal.open} />
          <DialogFooter>
            {failed && (
              <Button variant="ghost" onClick={() => setLater(true)} disabled={busy}>
                Ahora no
              </Button>
            )}
            <Button onClick={submit} disabled={!accepted || busy}>
              {busy && <RefreshCwIcon className="animate-spin" />} Aceptar y continuar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {legal.element}
    </>
  )
}
