import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { BellIcon, ExternalLinkIcon, PencilIcon } from 'lucide-react'
import type { PermitAlert } from '@shared/types'
import { formatCi, formatDate } from '@shared/format'
import { api } from '@/lib/api'
import { useSticky } from '@/hooks/use-sticky'
import { useApp } from '@/hooks/app-context'
import { useAsync } from '@/hooks/use-async'
import { PageHeader } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TablePagination, usePagination } from '@/components/table-pagination'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { StudentMessageDialog, type StudentMessageTarget } from '@/components/student-message-dialog'
import { PermitBadge } from './permit-badge'
import { PermitDialog } from './permit-dialog'

export function PermitsPage() {
  const { settings } = useApp()
  const navigate = useNavigate()
  const { data = [], loading, reload } = useAsync(() => api.permitAlerts(), [])
  const pages = usePagination(data, 'permisos')
  const [msg, setMsg] = React.useState<StudentMessageTarget | null>(null)
  const [editing, setEditing] = React.useState<PermitAlert | null>(null)
  const editingShown = useSticky(editing) // el diálogo mantiene los datos mientras se cierra

  const notify = (p: PermitAlert) => setMsg({ kind: 'permit', ci: p.studentCi, name: p.studentName, ref: String(p.categoryId) })

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Permisos de práctica"
        description={`Alumnos activos con el permiso vencido o que vence en los próximos ${settings.permitWarnDays} días. Clic derecho sobre una fila para más opciones.`}
      />
      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Alumno</TableHead>
              <TableHead>Cédula</TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead>Certificado</TableHead>
              <TableHead>Vence</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Último aviso</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pages.rows.map((p) => (
              <ContextMenu key={`${p.studentCi}-${p.categoryId}`}>
                <ContextMenuTrigger asChild>
                  <TableRow className="data-[state=open]:bg-muted">
                    <TableCell className="pl-4 font-medium">{p.studentName}</TableCell>
                    <TableCell className="text-muted-foreground">{formatCi(p.studentCi)}</TableCell>
                    <TableCell>{p.categoryName}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(p.certDate)}</TableCell>
                    <TableCell>{formatDate(p.expires)}</TableCell>
                    <TableCell>
                      <PermitBadge expires={p.expires} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{p.lastNoticeAt ? formatDate(p.lastNoticeAt.slice(0, 10)) : '—'}</TableCell>
                    <TableCell className="pr-4 text-right">
                      <Button size="sm" variant={p.lastNoticeAt ? 'outline' : 'default'} disabled={!p.studentPhone} onClick={() => notify(p)}>
                        <BellIcon /> {p.studentPhone ? 'Avisar' : 'Sin celular'}
                      </Button>
                    </TableCell>
                  </TableRow>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-56">
                  <ContextMenuLabel>{p.studentName}</ContextMenuLabel>
                  <ContextMenuItem disabled={!p.studentPhone} onSelect={() => notify(p)}>
                    <BellIcon /> Avisar por WhatsApp
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={() => setEditing(p)}>
                    <PencilIcon /> Editar permiso
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem onSelect={() => navigate(`/alumnos/${p.studentCi}`)}>
                    <ExternalLinkIcon /> Ver ficha
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            ))}
            {!loading && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                  Ningún permiso vencido ni por vencer. Los permisos se cargan desde la ficha de cada alumno.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <TablePagination p={pages} noun={['permiso', 'permisos']} />
      <StudentMessageDialog target={msg} onOpenChange={(o) => !o && setMsg(null)} onSent={reload} />
      <PermitDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        ci={editingShown?.studentCi ?? ''}
        courses={[]}
        defaultCategory={editingShown?.categoryId ?? null}
        permit={editingShown}
        onSaved={reload}
      />
    </div>
  )
}
