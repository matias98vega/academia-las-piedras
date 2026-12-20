import * as React from 'react'
import { toast } from 'sonner'
import { WalletIcon } from 'lucide-react'
import { useApp } from '@/hooks/app-context'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { AppModule } from '../types'
import { PaymentsPage } from './page'
import { PaymentsSection } from './student-section'
import { PackagesEditor } from './packages-editor'
import { DiscountsCard } from './discounts-card'
import { PaymentMethodsCard } from '@/components/method-select'

function PaymentSettings() {
  const { settings, saveSettings } = useApp()
  const [currency, setCurrency] = React.useState(settings.currency)
  React.useEffect(() => setCurrency(settings.currency), [settings.currency])
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Paquetes de clases</CardTitle>
          <CardDescription>
            Lo que vende la academia. Al contratar clases se elige uno y se completan solos la cantidad y el precio. Marcá para qué categorías es cada uno (por
            ejemplo, auto o moto). La “clase suelta” tiene precio por clase y la cantidad se elige al contratar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PackagesEditor />
        </CardContent>
      </Card>
      <DiscountsCard />
      <PaymentMethodsCard />
      <Card>
        <CardHeader>
          <CardTitle>Moneda</CardTitle>
        </CardHeader>
        <CardContent>
          <Field label="Símbolo" htmlFor="cur" hint="$, US$, …">
            <div className="flex gap-2">
              <Input id="cur" className="w-40" value={currency} onChange={(e) => setCurrency(e.target.value.slice(0, 4))} />
              <Button
                variant="outline"
                onClick={async () => {
                  await saveSettings({ currency: currency.trim() || '$' })
                  toast.success('Guardado')
                }}
              >
                Guardar
              </Button>
            </div>
          </Field>
        </CardContent>
      </Card>
    </div>
  )
}

export const paymentsModule: AppModule = {
  id: 'payments',
  nav: [{ to: '/pagos', label: 'Pagos', icon: WalletIcon }],
  routes: [{ path: 'pagos', element: <PaymentsPage /> }],
  settings: [{ id: 'payments', label: 'Pagos y paquetes', element: <PaymentSettings /> }],
  studentSections: [PaymentsSection],
  templateKinds: ['payment']
}
