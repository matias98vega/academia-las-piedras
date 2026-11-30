import * as React from 'react'
import { useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { FileBadgeIcon } from 'lucide-react'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { Field } from '@/components/field'
import { NumberInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { AppModule } from '../types'
import { PermitsPage } from './page'
import { PermitSection } from './student-section'

function usePermitAlertCount(): number {
  const { dataVersion, settings } = useApp()
  const location = useLocation()
  const [n, setN] = React.useState(0)
  React.useEffect(() => {
    void api.permitAlerts().then((l) => setN(l.filter((p) => !p.lastNoticeAt || p.daysLeft < 0).length))
  }, [location.pathname, dataVersion, settings.permitDays, settings.permitWarnDays])
  return n
}

function PermitSettings() {
  const { settings, saveSettings } = useApp()
  const [days, setDays] = React.useState(String(settings.permitDays))
  const [warn, setWarn] = React.useState(String(settings.permitWarnDays))
  React.useEffect(() => {
    setDays(String(settings.permitDays))
    setWarn(String(settings.permitWarnDays))
  }, [settings])
  return (
    <Card>
      <CardHeader>
        <CardTitle>Permisos de práctica</CardTitle>
        <CardDescription>El permiso de la Intendencia vale 180 días corridos desde la fecha de certificación médica.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Días de validez" htmlFor="pd">
            <NumberInput id="pd" value={days} onValueChange={(v) => setDays(v.slice(0, 3))} />
          </Field>
          <Field label="Avisar cuando falten" htmlFor="pw" hint="Días antes del vencimiento">
            <NumberInput id="pw" value={warn} onValueChange={(v) => setWarn(v.slice(0, 3))} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button
            onClick={async () => {
              if (!(Number(days) > 0)) return toast.error('Los días de validez tienen que ser más de 0.')
              await saveSettings({ permitDays: Number(days), permitWarnDays: Number(warn) || 0 })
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

export const permitsModule: AppModule = {
  id: 'permits',
  nav: [{ to: '/permisos', label: 'Permisos', icon: FileBadgeIcon, useBadge: usePermitAlertCount }],
  routes: [{ path: 'permisos', element: <PermitsPage /> }],
  settings: [{ id: 'permits', label: 'Permisos de práctica', element: <PermitSettings /> }],
  studentSections: [PermitSection],
  templateKinds: ['permit']
}
