import { CalculatorIcon } from 'lucide-react'
import { CatalogEditor } from '@/components/catalog-editor'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { AppModule } from '../types'
import { AccountingPage } from './page'

function AccountingSettings() {
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Tipos de egreso</CardTitle>
          <CardDescription>En qué gasta la academia. Se elige uno al registrar cada egreso y con ellos se arma el resumen.</CardDescription>
        </CardHeader>
        <CardContent>
          <CatalogEditor kind="expense_categories" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Tipos de ingreso</CardTitle>
          <CardDescription>Ingresos que no son pagos de alumnos (esos se suman solos, como “Cobros a alumnos”).</CardDescription>
        </CardHeader>
        <CardContent>
          <CatalogEditor kind="income_categories" />
        </CardContent>
      </Card>
    </div>
  )
}

export const accountingModule: AppModule = {
  id: 'accounting',
  nav: [{ to: '/contabilidad', label: 'Contabilidad', icon: CalculatorIcon }],
  routes: [{ path: 'contabilidad', element: <AccountingPage /> }],
  settings: [{ id: 'accounting', label: 'Contabilidad', element: <AccountingSettings /> }]
}
