import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PlusIcon, SearchIcon } from 'lucide-react'
import type { StudentQuery } from '@shared/api'
import { formatCi, formatDate } from '@shared/format'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { useAsync } from '@/hooks/use-async'
import { PageHeader } from '@/components/layout'
import { StudentDialog } from '@/components/student-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function StudentsPage() {
  const { catalogs } = useApp()
  const navigate = useNavigate()
  const [search, setSearch] = React.useState('')
  const [debounced, setDebounced] = React.useState('')
  const [category, setCategory] = React.useState('all')
  const [status, setStatus] = React.useState<NonNullable<StudentQuery['status']>>('active')
  const [creating, setCreating] = React.useState(false)

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 150)
    return () => clearTimeout(t)
  }, [search])

  const { data: students = [], loading } = useAsync(
    () => api.studentsList({ search: debounced, status, categoryId: category === 'all' ? null : Number(category) }),
    [debounced, status, category]
  )

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Alumnos"
        description="Buscá por cédula o nombre para ver la ficha o cargar una clase."
        actions={
          <Button onClick={() => setCreating(true)}>
            <PlusIcon /> Nuevo alumno
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-72 flex-1">
          <SearchIcon className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input
            autoFocus
            className="pl-9"
            placeholder="Buscar por cédula o nombre…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && students.length === 1) navigate(`/alumnos/${students[0].ci}`)
            }}
          />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las categorías</SelectItem>
            {catalogs.categories.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                Categoría {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Activos</SelectItem>
            <SelectItem value="inactive">Finalizados</SelectItem>
            <SelectItem value="all">Todos</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Cédula</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Cat.</TableHead>
              <TableHead>Clases</TableHead>
              <TableHead>Última clase</TableHead>
              <TableHead>WhatsApp</TableHead>
              <TableHead>Envío</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {students.map((s) => {
              const pct = s.classesContracted ? (s.lessonsDone / s.classesContracted) * 100 : 0
              return (
                <TableRow key={s.ci} className="cursor-default" onClick={() => navigate(`/alumnos/${s.ci}`)}>
                  <TableCell className="pl-4 text-muted-foreground">{formatCi(s.ci)}</TableCell>
                  <TableCell className="font-medium">
                    <Link to={`/alumnos/${s.ci}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>
                      {s.firstName} {s.lastName}
                    </Link>
                    {!s.active && (
                      <Badge variant="secondary" className="ml-2">
                        Finalizado
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{s.categoryName && <Badge variant="outline">{s.categoryName}</Badge>}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <Progress value={pct} className="w-20" />
                      <span className="text-xs text-muted-foreground">
                        {s.lessonsDone} / {s.classesContracted}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {s.lastLessonDate ? `${formatDate(s.lastLessonDate)}${s.lastLessonType ? ` · ${s.lastLessonType}` : ''}` : 'Sin clases'}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{s.phone || <span className="text-warning">Falta</span>}</TableCell>
                  <TableCell>
                    {s.pendingSend ? (
                      <Badge variant="warning">Pendiente</Badge>
                    ) : s.lastSendAt ? (
                      <span className="text-xs text-muted-foreground">{formatDate(s.lastSendAt.slice(0, 10))}</span>
                    ) : null}
                  </TableCell>
                </TableRow>
              )
            })}
            {!loading && students.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                  {debounced ? 'No hay alumnos que coincidan con la búsqueda.' : 'Todavía no hay alumnos. Creá el primero con “Nuevo alumno”.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <StudentDialog open={creating} onOpenChange={setCreating} onSaved={(s) => navigate(`/alumnos/${s.ci}`)} />
    </div>
  )
}
