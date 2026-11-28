import { Link } from 'react-router-dom'
import { SendIcon } from 'lucide-react'
import { formatCi, formatDate } from '@shared/format'
import { api } from '@/lib/api'
import { useAsync } from '@/hooks/use-async'
import { PageHeader } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function PendingPage() {
  const { data = [], loading } = useAsync(() => api.pendingSends(), [])
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader title="Envíos pendientes" description="Clases cargadas que todavía no se le mandaron al alumno." />
      <div className="rounded-lg border">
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
            {data.map((p) => (
              <TableRow key={p.lessonId}>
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
    </div>
  )
}
