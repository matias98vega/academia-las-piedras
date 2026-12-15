import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { BellIcon, ExternalLinkIcon, PlusIcon } from 'lucide-react'
import type { DebtRow } from '@shared/types'
import { formatCi, formatDate } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { useAsync } from '@/hooks/use-async'
import { PageHeader } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Hint, hintText } from '@/components/ui/tooltip'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TablePagination, usePagination } from '@/components/table-pagination'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { StudentMessageDialog, type StudentMessageTarget } from '@/components/student-message-dialog'
import { PaymentDialog, type PaymentTarget } from './payment-dialog'
import { RollingNumber } from '@/components/ui/rolling-number'

export function PaymentsPage() {
  const { settings } = useApp()
  const navigate = useNavigate()
  const { data = [], loading, reload } = useAsync(() => api.debts(), [])
  const pages = usePagination(data, 'deudores')
  const [target, setTarget] = React.useState<PaymentTarget | null>(null)
  const [msg, setMsg] = React.useState<StudentMessageTarget | null>(null)
  const money = (n: number) => formatMoney(n, settings.currency)
  const total = data.reduce((a, d) => a + d.balance, 0)

  const pay = (d: DebtRow) => setTarget({ ci: d.studentCi, name: d.studentName, balance: d.balance })
  const remind = (d: DebtRow) => setMsg({ kind: 'payment', ci: d.studentCi, name: d.studentName })

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Pagos"
        description="Registrá los pagos de cualquier alumno y seguí quién debe."
        actions={
          <Button onClick={() => setTarget({ ci: '', name: '', balance: 0 })}>
            <PlusIcon /> Registrar pago
          </Button>
        }
      />
      <div className="grid grid-cols-3 gap-4">
        <Card className="gap-1 py-5">
          <CardHeader className="px-5">
            <CardDescription>Total por cobrar</CardDescription>
            <CardTitle className="text-2xl">
              <RollingNumber value={money(total)} />
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="gap-1 py-5">
          <CardHeader className="px-5">
            <CardDescription>Alumnos que deben</CardDescription>
            <CardTitle className="text-2xl">
              <RollingNumber value={data.length} />
            </CardTitle>
          </CardHeader>
        </Card>
      </div>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Deudores</h2>
        <p className="text-sm text-muted-foreground">Alumnos que todavía deben parte de sus clases. Clic derecho sobre uno para más opciones.</p>
      </div>
      <div className="-mt-3 overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Alumno</TableHead>
              <TableHead>Cédula</TableHead>
              <TableHead className="text-right">
                <Hint label="Lo que suman las clases contratadas">
                  <span className={hintText}>Total</span>
                </Hint>
              </TableHead>
              <TableHead className="text-right">Pagado</TableHead>
              <TableHead className="text-right">Debe</TableHead>
              <TableHead>Último pago</TableHead>
              <TableHead>
                <Hint label="Último recordatorio de pago mandado por WhatsApp">
                  <span className={hintText}>Último aviso</span>
                </Hint>
              </TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pages.rows.map((d) => (
              <ContextMenu key={d.studentCi}>
                <ContextMenuTrigger asChild>
                  <TableRow className="data-[state=open]:bg-muted">
                    <TableCell className="pl-4 font-medium">{d.studentName}</TableCell>
                    <TableCell className="text-muted-foreground">{formatCi(d.studentCi)}</TableCell>
                    <TableCell className="text-right">{money(d.charged)}</TableCell>
                    <TableCell className="text-right">{money(d.paid)}</TableCell>
                    <TableCell className="text-right font-medium text-warning">{money(d.balance)}</TableCell>
                    <TableCell className="text-muted-foreground">{d.lastPaymentDate ? formatDate(d.lastPaymentDate) : '—'}</TableCell>
                    <TableCell className="text-muted-foreground">{d.lastNoticeAt ? formatDate(d.lastNoticeAt.slice(0, 10)) : '—'}</TableCell>
                    <TableCell className="pr-4 text-right">
                      <div className="flex justify-end gap-1">
                        {/* el span deja ver el aviso aunque el botón esté desactivado */}
                        <Hint label={d.studentPhone ? 'Mandarle un recordatorio de pago por WhatsApp' : 'No se puede: falta el celular del alumno'}>
                          <span className="inline-flex">
                            <Button size="sm" variant="outline" disabled={!d.studentPhone} onClick={() => remind(d)}>
                              <BellIcon /> Recordar
                            </Button>
                          </span>
                        </Hint>
                        <Hint label="Registrar un pago de este alumno">
                          <Button size="sm" onClick={() => pay(d)}>
                            <PlusIcon /> Cobrar
                          </Button>
                        </Hint>
                      </div>
                    </TableCell>
                  </TableRow>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-56">
                  <ContextMenuLabel>{d.studentName}</ContextMenuLabel>
                  <ContextMenuItem onSelect={() => pay(d)}>
                    <PlusIcon /> Registrar pago
                  </ContextMenuItem>
                  <ContextMenuItem disabled={!d.studentPhone} onSelect={() => remind(d)}>
                    <BellIcon /> Recordar por WhatsApp
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem onSelect={() => navigate(`/alumnos/${d.studentCi}`)}>
                    <ExternalLinkIcon /> Ver ficha
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            ))}
            {!loading && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                  Nadie debe nada. El saldo aparece cuando una contratación de clases tiene precio.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <TablePagination p={pages} noun={['deudor', 'deudores']} />
      <PaymentDialog target={target} onOpenChange={(o) => !o && setTarget(null)} onSaved={reload} />
      <StudentMessageDialog target={msg} onOpenChange={(o) => !o && setMsg(null)} onSent={reload} />
    </div>
  )
}
