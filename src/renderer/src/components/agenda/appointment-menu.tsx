import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AwardIcon,
  BellIcon,
  CalendarPlusIcon,
  CarIcon,
  ClipboardCheckIcon,
  ClipboardPenIcon,
  ExternalLinkIcon,
  InfoIcon,
  MessageCircleIcon,
  PencilIcon,
  RotateCcwIcon,
  Trash2Icon,
  UserIcon,
  UserXIcon,
  XCircleIcon
} from 'lucide-react'
import type { Appointment } from '@shared/types'
import { findConflicts } from '@shared/agenda'
import { todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import type { AgendaActions } from './use-agenda-dialogs'

/** Clic derecho sobre un turno (agenda, ficha del alumno). */
export function AppointmentContextMenu({ a, actions, children }: { a: Appointment; actions: AgendaActions; children: React.ReactNode }) {
  const navigate = useNavigate()
  const { catalogs } = useApp()
  const [sameDay, setSameDay] = React.useState<Appointment[]>([])

  const isExam = a.kind === 'exam'
  const scheduled = a.status === 'scheduled'
  const busy = (over: Partial<Appointment>) => findConflicts(sameDay, { ...a, ...over })
  const vehicles = catalogs.vehicles.filter((v) => v.active && (!a.categoryId || !v.categoryIds?.length || v.categoryIds.includes(a.categoryId)))

  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) void api.appointmentsList({ from: a.date, to: a.date }).then(setSameDay)
      }}
    >
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-60">
        <ContextMenuLabel>
          {isExam ? 'Prueba' : 'Clase'} de {a.studentName}
        </ContextMenuLabel>
        <ContextMenuItem onSelect={() => actions.showDetails(a)}>
          <InfoIcon /> Ver detalle
        </ContextMenuItem>
        {scheduled && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem disabled={!a.studentPhone} onSelect={() => actions.sendMessage(a, 'appointment')}>
              <MessageCircleIcon /> {a.confirmationSentAt ? 'Reenviar confirmación' : 'Enviar confirmación'}
            </ContextMenuItem>
            <ContextMenuItem disabled={!a.studentPhone} onSelect={() => actions.sendMessage(a, 'reminder')}>
              <BellIcon /> Enviar recordatorio
            </ContextMenuItem>
            {!isExam && a.date <= todayIso() && (
              <ContextMenuItem onSelect={() => navigate(`/alumnos/${a.studentCi}/clases/nueva?turno=${a.id}${a.categoryId ? `&cat=${a.categoryId}` : ''}`)}>
                <ClipboardPenIcon /> Cargar las notas
              </ContextMenuItem>
            )}
            {a.date <= todayIso() && (
              <ContextMenuItem onSelect={() => actions.markNoShow(a)}>
                <UserXIcon /> No vino…
              </ContextMenuItem>
            )}
            <ContextMenuSeparator />
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <UserIcon /> Cambiar instructor
              </ContextMenuSubTrigger>
              <ContextMenuSubContent>
                <ContextMenuRadioGroup
                  value={String(a.instructorId ?? '')}
                  onValueChange={(v) => void actions.quickChange(a, { instructorId: v ? Number(v) : null })}
                >
                  {catalogs.instructors
                    .filter((i) => i.active)
                    .map((i) => {
                      const taken = i.id !== a.instructorId && !!busy({ instructorId: i.id }).instructor
                      return (
                        <ContextMenuRadioItem key={i.id} value={String(i.id)} disabled={taken}>
                          {i.name}
                          {taken && <span className="ml-auto text-xs text-muted-foreground">ocupado</span>}
                        </ContextMenuRadioItem>
                      )
                    })}
                </ContextMenuRadioGroup>
              </ContextMenuSubContent>
            </ContextMenuSub>
            {vehicles.length > 1 && (
              <ContextMenuSub>
                <ContextMenuSubTrigger>
                  <CarIcon /> Cambiar vehículo
                </ContextMenuSubTrigger>
                <ContextMenuSubContent>
                  <ContextMenuRadioGroup value={String(a.vehicleId ?? '')} onValueChange={(v) => void actions.quickChange(a, { vehicleId: Number(v) })}>
                    {vehicles.map((v) => {
                      const taken = v.id !== a.vehicleId && !!busy({ vehicleId: v.id }).vehicle
                      return (
                        <ContextMenuRadioItem key={v.id} value={String(v.id)} disabled={taken}>
                          {v.name}
                          {taken && <span className="ml-auto text-xs text-muted-foreground">ocupado</span>}
                        </ContextMenuRadioItem>
                      )
                    })}
                  </ContextMenuRadioGroup>
                </ContextMenuSubContent>
              </ContextMenuSub>
            )}
            <ContextMenuItem onSelect={() => actions.edit(a)}>
              <PencilIcon /> Editar…
            </ContextMenuItem>
          </>
        )}
        {isExam && a.status !== 'cancelled' && a.status !== 'no_show' && a.date <= todayIso() && (
          <ContextMenuItem onSelect={() => actions.examResult(a)}>
            <AwardIcon /> {a.examResult ? 'Cambiar el resultado…' : 'Cargar el resultado…'}
          </ContextMenuItem>
        )}
        <ContextMenuItem onSelect={() => navigate(`/alumnos/${a.studentCi}`)}>
          <ExternalLinkIcon /> Ver ficha del alumno
        </ContextMenuItem>
        <ContextMenuSeparator />
        {scheduled && (
          <ContextMenuItem onSelect={() => void actions.setStatus(a, 'cancelled')}>
            <XCircleIcon /> Cancelar turno
          </ContextMenuItem>
        )}
        {a.status === 'cancelled' && (
          <ContextMenuItem onSelect={() => void actions.setStatus(a, 'scheduled')}>
            <RotateCcwIcon /> Reactivar turno
          </ContextMenuItem>
        )}
        {a.status === 'no_show' && (
          <ContextMenuItem onSelect={() => void actions.setStatus(a, 'scheduled')}>
            <RotateCcwIcon /> Quitar la falta
          </ContextMenuItem>
        )}
        <ContextMenuItem variant="destructive" onSelect={() => actions.confirmDelete(a)}>
          <Trash2Icon /> Eliminar…
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** Clic derecho sobre un hueco libre o un día: agendar clase o prueba. */
export function NewAppointmentContextMenu({
  label,
  onClass,
  onExam,
  extra,
  children
}: {
  label: string
  onClass: () => void
  onExam: () => void
  extra?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <ContextMenuLabel>{label}</ContextMenuLabel>
        <ContextMenuItem onSelect={onClass}>
          <CalendarPlusIcon /> Agendar clase
        </ContextMenuItem>
        <ContextMenuItem onSelect={onExam}>
          <ClipboardCheckIcon /> Agendar prueba
        </ContextMenuItem>
        {extra}
      </ContextMenuContent>
    </ContextMenu>
  )
}
