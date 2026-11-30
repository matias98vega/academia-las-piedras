import * as React from 'react'
import { Link } from 'react-router-dom'
import type { MonthSummary } from '@shared/types'
import { longDayLabel } from '@shared/agenda'
import { formatDate, todayIso } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { useModuleEnabled } from '@/modules/enabled'
import { PageHeader } from '@/components/layout'
import { ColumnChart, hoursLabel, monthLabel, PeriodNav, shiftMonth, Stat, StatGrid } from '@/components/stats'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

/** Estadísticas → Resumen del mes: lo que pasó en la academia, para cerrar el mes y pagarle a los instructores. */
export function SummaryPage() {
  const { settings, dataVersion } = useApp()
  const agendaOn = useModuleEnabled('agenda')
  const paymentsOn = useModuleEnabled('payments')
  const current = todayIso().slice(0, 7)
  const [month, setMonth] = React.useState(current)
  const [data, setData] = React.useState<MonthSummary | null>(null)

  React.useEffect(() => {
    void api.monthSummary(month).then(setData)
  }, [month, dataVersion])

  const totalExams = data ? data.exams.passed + data.exams.failed : 0

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        breadcrumb={[{ label: 'Estadísticas' }, { label: 'Resumen del mes' }]}
        title="Resumen del mes"
        description="Clases dadas por instructor, uso de los vehículos, alumnos nuevos y más."
        actions={
          <PeriodNav
            unit="Mes"
            label={monthLabel(month)}
            onPrev={() => setMonth((m) => shiftMonth(m, -1))}
            onNext={() => setMonth((m) => shiftMonth(m, 1))}
            canNext={month < current}
            onCurrent={month !== current ? () => setMonth(current) : undefined}
            currentLabel="Este mes"
          />
        }
      />

      {data && (
        <div key={month} className="flex animate-fade flex-col gap-6">
          {/* las tarjetas se reparten en una fila (son 2 a 5, según los módulos prendidos) */}
          <StatGrid>
            <Stat label="Clases dadas" value={data.lessons} detail={data.lessons ? hoursLabel(data.hours) : 'Ninguna cargada'} />
            <Stat label="Alumnos nuevos" value={data.newStudents.length} />
            {agendaOn && (
              <Stat
                label="Pruebas aprobadas"
                value={totalExams ? `${data.exams.passed} de ${totalExams}` : '—'}
                detail={totalExams ? `${Math.round((data.exams.passed / totalExams) * 100)}% aprobó` : 'Sin resultados cargados'}
              />
            )}
            {agendaOn && <Stat label="Faltas" value={data.noShows} detail="Turnos en que el alumno no vino" />}
            {paymentsOn && <Stat label="Cobrado" value={formatMoney(data.collected, settings.currency)} detail="Suma de los pagos del mes" />}
          </StatGrid>

          {data.lessons > 0 && (
            <Card className="gap-3">
              <CardHeader>
                <CardTitle>Clases por día</CardTitle>
                <CardDescription>Clases con notas cargadas cada día de {monthLabel(month)}.</CardDescription>
              </CardHeader>
              <CardContent>
                <ColumnChart
                  data={data.byDay}
                  xKey="date"
                  yKey="lessons"
                  label="Clases"
                  tickFormatter={(d) => String(Number(d.slice(8)))}
                  labelFormatter={(d) => <span className="capitalize">{longDayLabel(d)}</span>}
                  className="h-48"
                />
              </CardContent>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="gap-3">
              <CardHeader>
                <CardTitle>Clases por instructor</CardTitle>
                <CardDescription>Clases con notas cargadas en el mes, para pagarle a cada uno.</CardDescription>
              </CardHeader>
              <CardContent>
                {data.byInstructor.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Instructor</TableHead>
                        <TableHead className="text-right">Clases</TableHead>
                        <TableHead className="text-right">Horas</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.byInstructor.map((r) => (
                        <TableRow key={r.name}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.lessons}</TableCell>
                          <TableCell className="text-right tabular-nums">{hoursLabel(r.hours)}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="font-medium hover:bg-transparent">
                        <TableCell>Total</TableCell>
                        <TableCell className="text-right tabular-nums">{data.lessons}</TableCell>
                        <TableCell className="text-right tabular-nums">{hoursLabel(data.hours)}</TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                ) : (
                  <p className="text-sm text-muted-foreground">No hay clases cargadas en {monthLabel(month)}.</p>
                )}
              </CardContent>
            </Card>

            {agendaOn && (
              <Card className="gap-3">
                <CardHeader>
                  <CardTitle>Uso de los vehículos</CardTitle>
                  <CardDescription>Turnos de la agenda (clases y pruebas) que ya pasaron, sin cancelados ni faltas.</CardDescription>
                </CardHeader>
                <CardContent>
                  {data.byVehicle.length ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Vehículo</TableHead>
                          <TableHead className="text-right">Turnos</TableHead>
                          <TableHead className="text-right">Horas</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.byVehicle.map((r) => (
                          <TableRow key={r.name}>
                            <TableCell className="font-medium">{r.name}</TableCell>
                            <TableCell className="text-right tabular-nums">{r.turns}</TableCell>
                            <TableCell className="text-right tabular-nums">{hoursLabel(r.hours)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <p className="text-sm text-muted-foreground">Ningún turno con vehículo en {monthLabel(month)}.</p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          <Card className="gap-3">
            <CardHeader>
              <CardTitle>Alumnos nuevos</CardTitle>
              <CardDescription>Los que se anotaron en {monthLabel(month)}.</CardDescription>
            </CardHeader>
            <CardContent>
              {data.newStudents.length ? (
                <div className="flex flex-col">
                  {data.newStudents.map((s) => (
                    <div key={s.ci} className="flex items-center gap-4 border-b py-2 text-sm last:border-0">
                      <span className="w-24 text-muted-foreground tabular-nums">{formatDate(s.date)}</span>
                      <Link to={`/alumnos/${s.ci}`} className="font-medium hover:underline">
                        {s.name}
                      </Link>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Nadie se anotó en {monthLabel(month)}.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
