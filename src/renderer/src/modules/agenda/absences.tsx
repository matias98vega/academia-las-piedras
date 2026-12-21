import * as React from 'react'
import { toast } from 'sonner'
import { CalendarOffIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import type { InstructorAbsence } from '@shared/types'
import { absenceHours, absenceWhen } from '@shared/agenda'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { notifyDeleted } from '@/lib/undo'
import { useApp } from '@/hooks/app-context'
import { AbsenceDialog, type AbsenceDraft } from '@/components/agenda/absence-dialog'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

/** Configuración → Disponibilidad: ausencias de los instructores (vigentes y futuras). */
export function AbsencesSettings() {
  const { dataVersion, bump } = useApp()
  const [list, setList] = React.useState<InstructorAbsence[] | null>(null)
  const [draft, setDraft] = React.useState<AbsenceDraft | null>(null)
  const reload = React.useCallback(() => void api.absencesList().then(setList), [])
  React.useEffect(reload, [reload, dataVersion])

  async function remove(a: InstructorAbsence) {
    try {
      await api.absenceDelete(a.id)
      notifyDeleted(`Ausencia de ${a.instructorName} eliminada`, reload)
      bump()
      reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Disponibilidad de instructores</CardTitle>
        <CardDescription>
          Licencias, vacaciones o días que no trabajan. En esos horarios la agenda no ofrece al instructor y aparecen rayados en su columna.
        </CardDescription>
        <CardAction>
          <Button size="sm" onClick={() => setDraft({})}>
            <PlusIcon /> Agregar ausencia
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col">
        {list && list.length === 0 && (
          <Empty className="py-8">
            <EmptyHeader>
              <EmptyMedia>
                <CalendarOffIcon />
              </EmptyMedia>
              <EmptyTitle>No hay ausencias cargadas</EmptyTitle>
              <EmptyDescription>Por ejemplo: vacaciones de Gonzalo del 15 al 31, o Natalia no trabaja los sábados.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {list?.map((a) => (
          <div key={a.id} className="flex items-center gap-4 border-b py-3 last:border-0">
            <span className="w-28 shrink-0 truncate font-medium">{a.instructorName}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
              <span>
                {absenceWhen(a)} · {absenceHours(a)}
              </span>
              {a.reason && <span className="truncate text-muted-foreground">{a.reason}</span>}
            </div>
            <Hint label="Editar">
              <Button variant="ghost" size="icon" aria-label={`Editar ausencia de ${a.instructorName}`} onClick={() => setDraft(a)}>
                <PencilIcon />
              </Button>
            </Hint>
            <Hint label="Eliminar">
              <Button variant="ghost" size="icon" aria-label={`Eliminar ausencia de ${a.instructorName}`} onClick={() => void remove(a)}>
                <Trash2Icon />
              </Button>
            </Hint>
          </div>
        ))}
      </CardContent>
      <AbsenceDialog
        draft={draft}
        onOpenChange={(o) => !o && setDraft(null)}
        onSaved={() => {
          bump()
          reload()
        }}
      />
    </Card>
  )
}
