import { Link } from 'react-router-dom'
import { CheckIcon, ExternalLinkIcon, MessageCircleIcon, PencilIcon, SendIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import type { PendingSend } from '@shared/types'
import { useNavigate } from 'react-router-dom'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { formatCi, formatDate } from '@shared/format'
import { api } from '@/lib/api'
import { useAsync } from '@/hooks/use-async'
import { PageHeader } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TablePagination, usePagination } from '@/components/table-pagination'

export function PendingPage() {
  const { data = [], loading, reload } = useAsync(() => api.pendingSends(), [])
  const pages = usePagination(data, 'envios-pendientes')
  const navigate = useNavigate()
  const { bump } = useApp()

  async function sendDirect(p: PendingSend) {
    try {
      const text = await api.messageBuild(p.lessonId)
      const r = await api.sendWhatsApp(p.lessonId, text)
      if (r.ok) {
        toast.success('Se abrió el chat con el resumen escrito. Solo falta tocar enviar en WhatsApp.')
        bump()
        reload()
      } else toast.error(r.error ?? 'No se pudo abrir WhatsApp.')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function markSent(p: PendingSend) {
    await api.markSent(p.lessonId, 'manual')
    toast.success('Marcado como enviado')
    bump()
    reload()
  }
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader title="Envíos pendientes" description="Clases cargadas que todavía no se le mandaron al alumno. Clic derecho sobre una fila para más opciones." />
      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Fecha</TableHead>
              <TableHead>Alumno</TableHead>
              <TableHead>Cédula</TableHead>
              <TableHead>Clase</TableHead>
              <TableHead>Instructor</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pages.rows.map((p) => (
              <ContextMenu key={p.lessonId}>
              <ContextMenuTrigger asChild>
              <TableRow className="data-[state=open]:bg-muted">
                <TableCell className="pl-4">{formatDate(p.date)}</TableCell>
                <TableCell className="font-medium">
                  <Link to={`/alumnos/${p.studentCi}`} className="hover:underline">
                    {p.studentName}
                  </Link>
                  {!p.hasPhone && (
                    <Badge variant="warning" className="ml-2">
                      Sin celular
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">{formatCi(p.studentCi)}</TableCell>
                <TableCell>
                  {p.number} · {p.classTypeName ?? '—'}
                  {p.categoryName && (
                    <Badge variant="outline" className="ml-2">
                      {p.categoryName}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">{p.instructorName ?? '—'}</TableCell>
                <TableCell className="pr-4 text-right">
                  <Button size="sm" asChild>
                    <Link to={`/clases/${p.lessonId}/enviar`}>
                      <SendIcon /> Revisar y enviar
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
              </ContextMenuTrigger>
              <ContextMenuContent className="w-64">
                <ContextMenuLabel>
                  {p.studentName} · clase {p.number}
                </ContextMenuLabel>
                <ContextMenuItem onSelect={() => navigate(`/clases/${p.lessonId}/enviar`)}>
                  <SendIcon /> Revisar y enviar
                </ContextMenuItem>
                <ContextMenuItem disabled={!p.hasPhone} onSelect={() => void sendDirect(p)}>
                  <MessageCircleIcon /> Abrir WhatsApp sin revisar
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => void markSent(p)}>
                  <CheckIcon /> Marcar como enviado
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem onSelect={() => navigate(`/clases/${p.lessonId}/editar`)}>
                  <PencilIcon /> Editar clase
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => navigate(`/alumnos/${p.studentCi}`)}>
                  <ExternalLinkIcon /> Ver ficha
                </ContextMenuItem>
              </ContextMenuContent>
              </ContextMenu>
            ))}
            {!loading && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                  No hay envíos pendientes.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <TablePagination p={pages} noun={['envío pendiente', 'envíos pendientes']} />
    </div>
  )
}
