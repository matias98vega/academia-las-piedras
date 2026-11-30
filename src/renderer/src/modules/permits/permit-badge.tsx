import { daysBetween } from '@shared/agenda'
import { todayIso } from '@shared/format'
import { permitWhenLabel } from '@shared/message'
import { useApp } from '@/hooks/app-context'
import { Badge } from '@/components/ui/badge'

/** Estado del permiso: vencido (rojo), por vencer (naranja) o vigente. */
export function PermitBadge({ expires, showOk = true }: { expires: string; showOk?: boolean }) {
  const { settings } = useApp()
  const days = daysBetween(todayIso(), expires)
  const label = permitWhenLabel(days)
  if (days < 0) return <Badge variant="destructive">Permiso {label}</Badge>
  if (days <= settings.permitWarnDays) return <Badge variant="warning">Permiso {label}</Badge>
  return showOk ? <Badge variant="outline">Vigente · {label}</Badge> : null
}
