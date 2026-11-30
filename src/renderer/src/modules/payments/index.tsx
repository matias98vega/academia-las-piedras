import * as React from 'react'
import { toast } from 'sonner'
import { WalletIcon } from 'lucide-react'
import { parseNumber } from '@shared/format'
import { useApp } from '@/hooks/app-context'
import { Field } from '@/components/field'
import { NumberInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { AppModule } from '../types'
import { PaymentsPage } from './page'
import { PaymentsSection } from './student-section'

function PaymentSettings() {
  const { settings, saveSettings } = useApp()
  const [currency, setCurrency] = React.useState(settings.currency)
  const [price, setPrice] = React.useState(settings.classPrice ? String(settings.classPrice) : '')
  React.useEffect(() => {
    setCurrency(settings.currency)
    setPrice(settings.classPrice ? String(settings.classPrice) : '')
  }, [settings])
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pagos</CardTitle>
        <CardDescription>El saldo de cada alumno es el precio de sus clases contratadas menos lo que pagó.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Moneda" htmlFor="cur" hint="Símbolo que se muestra: $, US$, …">
            <Input id="cur" value={currency} onChange={(e) => setCurrency(e.target.value.slice(0, 4))} />
          </Field>
          <Field label="Precio por clase" htmlFor="cp" hint="Para sugerir el precio al contratar clases. Vacío = no sugerir.">
            <NumberInput id="cp" decimals value={price} onValueChange={(v) => setPrice(v.slice(0, 9))} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button
            onClick={async () => {
              await saveSettings({ currency: currency.trim() || '$', classPrice: parseNumber(price) || 0 })
              toast.success('Guardado')
            }}
          >
            Guardar cambios
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export const paymentsModule: AppModule = {
  id: 'payments',
  nav: [{ to: '/pagos', label: 'Pagos', icon: WalletIcon }],
  routes: [{ path: 'pagos', element: <PaymentsPage /> }],
  settings: [{ id: 'payments', label: 'Pagos', element: <PaymentSettings /> }],
  studentSections: [PaymentsSection],
  templateKinds: ['payment']
}
