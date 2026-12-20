import * as React from 'react'
import { METHOD_KIND_LABELS } from '@shared/types'
import { BellIcon, PencilIcon, PlusIcon, Trash2Icon, WalletIcon } from 'lucide-react'
import { formatDate } from '@shared/format'
import { paymentCredit, formatPercent } from '@shared/discount'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { notifyDeleted } from '@/lib/undo'
import { useConfirm } from '@/components/confirm'
import { cn } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useAsync } from '@/hooks/use-async'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StudentMessageDialog, type StudentMessageTarget } from '@/components/student-message-dialog'
import type { StudentSectionProps } from '../types'
import { PaymentDialog, type PaymentTarget } from './payment-dialog'

/** Ficha del alumno: total a cobrar, pagos y saldo. */
export function PaymentsSection({ detail, reload: reloadDetail }: StudentSectionProps) {
  const { settings, bump } = useApp()
  const ci = detail.student.ci
  const name = `${detail.student.firstName} ${detail.student.lastName}`
  const { data: payments = [], reload } = useAsync(() => api.paymentsList(ci), [ci])
  const [target, setTarget] = React.useState<PaymentTarget | null>(null)
  const [msg, setMsg] = React.useState<StudentMessageTarget | null>(null)
  const [confirm, confirmElement] = useConfirm()
  // con auto y moto se muestra a qué curso fue cada pago
  const multiCourse = detail.courses.filter((c) => c.categoryId).length > 1

  const charged = detail.packages.reduce((a, p) => a + (p.price ?? 0), 0)
  // el descuento también salda la deuda
  const paid = payments.reduce((a, p) => a + paymentCredit(p), 0)
  const discounts = payments.reduce((a, p) => a + paymentCredit(p) - p.amount, 0)
  const balance = charged - paid
  const money = (n: number) => formatMoney(n, settings.currency)
  const unpriced = detail.packages.filter((p) => p.price === null).length

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <WalletIcon className="size-4" /> Pagos
        </CardTitle>
        <CardAction className="flex gap-1">
          {balance > 0 && detail.student.phone && (
            <Button variant="outline" size="sm" onClick={() => setMsg({ kind: 'payment', ci, name })}>
              <BellIcon /> Recordar pago
            </Button>
          )}
          <Button size="sm" onClick={() => setTarget({ ci, name, balance })}>
            <PlusIcon /> Registrar pago
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-md bg-muted/60 px-4 py-3">
            <div className="text-xs text-muted-foreground">Total de las clases</div>
            <div className="text-lg font-semibold">{money(charged)}</div>
          </div>
          <div className="rounded-md bg-muted/60 px-4 py-3">
            <div className="text-xs text-muted-foreground">Pagado</div>
            <div className="text-lg font-semibold">{money(paid)}</div>
            {discounts > 0 && <div className="text-xs text-muted-foreground">con {money(discounts)} de descuento</div>}
          </div>
          <div className={cn('rounded-md px-4 py-3', balance > 0 ? 'bg-warning/10' : 'bg-success/10')}>
            <div className="text-xs text-muted-foreground">{balance > 0 ? 'Debe' : balance < 0 ? 'A favor' : 'Saldo'}</div>
            <div className={cn('text-lg font-semibold', balance > 0 ? 'text-warning' : 'text-success')}>{money(Math.abs(balance))}</div>
          </div>
        </div>
        {unpriced > 0 && (
          <p className="text-sm text-muted-foreground">
            {unpriced === 1 ? 'Hay una contratación sin precio' : `Hay ${unpriced} contrataciones sin precio`}: se completa en “Clases contratadas”, más abajo.
          </p>
        )}
        <div className="flex flex-col">
          {payments.map((p) => (
            <div key={p.id} className="flex animate-fade items-center gap-4 border-b py-2 text-sm last:border-0">
              <span className="w-24 text-muted-foreground">{formatDate(p.date)}</span>
              <span className="w-28 font-medium">{money(p.amount)}</span>
              <span className="w-40 truncate text-muted-foreground">
                {p.method}
                {p.methodKind !== 'other' && METHOD_KIND_LABELS[p.methodKind] !== p.method && <span className="text-xs"> · {METHOD_KIND_LABELS[p.methodKind]}</span>}
              </span>
              {multiCourse && <span className="w-12 text-muted-foreground">{p.categoryName ?? '—'}</span>}
              <span className="flex-1 truncate text-muted-foreground">
                {[p.discountPercent !== null && p.baseAmount !== null && `${formatPercent(p.discountPercent)} de descuento sobre ${money(p.baseAmount)}`, p.voucher && `Comprobante ${p.voucher}`, p.invoice && `Factura ${p.invoice}`, p.note].filter(Boolean).join(' · ')}
              </span>
              <Hint label="Editar pago">
                <Button variant="ghost" size="icon" className="size-7" aria-label="Editar pago" onClick={() => setTarget({ ci, name, balance, payment: p })}>
                  <PencilIcon />
                </Button>
              </Hint>
              <Hint label="Borrar pago">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label="Borrar pago"
                  onClick={async () => {
                    if (!(await confirm({ title: `¿Borrar el pago de ${money(p.amount)} del ${formatDate(p.date)}?`, description: 'Lo que debe el alumno vuelve a subir.' }))) return
                    await api.paymentDelete(p.id)
                    notifyDeleted('Pago borrado')
                    bump()
                    reload()
                  }}
                >
                  <Trash2Icon />
                </Button>
              </Hint>
            </div>
          ))}
          {!payments.length && <p className="text-sm text-muted-foreground">Todavía no hay pagos registrados.</p>}
        </div>
      </CardContent>
      {confirmElement}
      <PaymentDialog
        target={target}
        onOpenChange={(o) => !o && setTarget(null)}
        onSaved={() => {
          reload()
          reloadDetail()
        }}
      />
      <StudentMessageDialog target={msg} onOpenChange={(o) => !o && setMsg(null)} />
    </Card>
  )
}
