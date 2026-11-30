import * as React from 'react'
import { BellIcon, FileBadgeIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { daysBetween } from '@shared/agenda'
import { formatDate, todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { notifyDeleted } from '@/lib/undo'
import { useConfirm } from '@/components/confirm'
import { useApp } from '@/hooks/app-context'
import { useAsync } from '@/hooks/use-async'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StudentMessageDialog, type StudentMessageTarget } from '@/components/student-message-dialog'
import type { StudentSectionProps } from '../types'
import { PermitBadge } from './permit-badge'
import { PermitDialog } from './permit-dialog'

/** Ficha del alumno: permiso de práctica del curso elegido. */
export function PermitSection({ detail, course }: StudentSectionProps) {
  const { settings, bump } = useApp()
  const ci = detail.student.ci
  const { data: permits = [], reload } = useAsync(() => api.permitsList(ci), [ci])
  const [editing, setEditing] = React.useState(false)
  const [msg, setMsg] = React.useState<StudentMessageTarget | null>(null)
  const [confirm, confirmElement] = useConfirm()
  const categoryId = course?.categoryId || detail.student.categoryId || null
  const permit = permits.find((p) => p.categoryId === categoryId) ?? (detail.courses.length <= 1 ? permits[0] : undefined) ?? null
  const days = permit ? daysBetween(todayIso(), permit.expires) : null
  const name = `${detail.student.firstName} ${detail.student.lastName}`

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileBadgeIcon className="size-4" /> Permiso de práctica
          {course && detail.courses.length > 1 && <span className="text-sm font-normal text-muted-foreground">· Categoría {course.categoryName}</span>}
        </CardTitle>
        <CardAction className="flex gap-1">
          {permit && days !== null && days <= settings.permitWarnDays && detail.student.phone && (
            <Button variant="outline" size="sm" onClick={() => setMsg({ kind: 'permit', ci, name, ref: String(permit.categoryId) })}>
              <BellIcon /> Avisar por WhatsApp
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            {permit ? <PencilIcon /> : <PlusIcon />} {permit ? 'Editar' : 'Cargar permiso'}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {permit ? (
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-sm">
            <span>
              <span className="text-muted-foreground">Certificado médico: </span>
              {formatDate(permit.certDate)}
            </span>
            <span>
              <span className="text-muted-foreground">Vence: </span>
              <span className="font-medium">{formatDate(permit.expires)}</span>
              {permit.expiresOverride && <span className="text-muted-foreground"> (fecha manual)</span>}
            </span>
            <PermitBadge expires={permit.expires} />
            <Hint label="Quitar permiso">
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto size-7"
                aria-label="Quitar permiso"
                onClick={async () => {
                  if (!(await confirm({ title: `¿Quitar el permiso de la categoría ${permit.categoryName}?`, description: 'La app deja de avisar cuando esté por vencer.', action: 'Quitar' }))) return
                  await api.permitDelete(ci, permit.categoryId)
                  notifyDeleted('Permiso quitado')
                  bump()
                  reload()
                }}
              >
                <Trash2Icon />
              </Button>
            </Hint>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Sin permiso cargado. Cargá la fecha del certificado médico para que la app avise antes del vencimiento.</p>
        )}
      </CardContent>
      <PermitDialog open={editing} onOpenChange={setEditing} ci={ci} courses={detail.courses} defaultCategory={categoryId} permit={permit} onSaved={reload} />
      <StudentMessageDialog target={msg} onOpenChange={(o) => !o && setMsg(null)} onSent={reload} />
      {confirmElement}
    </Card>
  )
}
