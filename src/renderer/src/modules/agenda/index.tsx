import * as React from 'react'
import { useLocation } from 'react-router-dom'
import { CalendarDaysIcon, ClipboardListIcon } from 'lucide-react'
import { nextOpenDay, toMinutes } from '@shared/agenda'
import { todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { AgendaPage } from '@/pages/agenda'
import { ExamsPage } from '@/pages/exams'
import { CatalogEditor } from '@/components/catalog-editor'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { AppModule } from '../types'
import { AgendaSettings } from './settings'
import { AbsencesSettings } from './absences'
import { ExamHistory, UpcomingAppointments } from './student-section'

/** Recordatorios pendientes: los de hoy que todavía no empezaron y los del próximo día hábil. */
function useReminderCount(): number {
  const { settings, dataVersion } = useApp()
  const location = useLocation()
  const [count, setCount] = React.useState(0)
  React.useEffect(() => {
    const today = todayIso()
    const next = nextOpenDay(today, settings.workingHours)
    const now = new Date()
    const nowMin = now.getHours() * 60 + now.getMinutes()
    void api.appointmentsList({ from: today, to: next }).then((l) =>
      setCount(
        l.filter(
          (a) =>
            (a.date === today ? toMinutes(a.start) > nowMin : a.date === next) && a.status === 'scheduled' && !a.reminderSentAt && a.studentPhone
        ).length
      )
    )
  }, [location.pathname, dataVersion, settings.workingHours])
  return count
}

function ExamInstancesSettings() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Instancias de prueba</CardTitle>
      </CardHeader>
      <CardContent>
        <CatalogEditor
          kind="exam_instances"
          help="Qué prueba da el alumno, como se anota en la pizarra: la sigla, qué significa y qué rinde. Al agendar una prueba se elige una, y se ve como etiqueta en Pruebas y en la Agenda."
        />
      </CardContent>
    </Card>
  )
}

function VehiclesSettings() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Vehículos</CardTitle>
      </CardHeader>
      <CardContent>
        <CatalogEditor kind="vehicles" help="Los autos y motos de la academia. Un vehículo no puede estar en dos clases al mismo tiempo." />
      </CardContent>
    </Card>
  )
}

export const agendaModule: AppModule = {
  id: 'agenda',
  nav: [{ to: '/agenda', label: 'Agenda', icon: CalendarDaysIcon, useBadge: useReminderCount },
    { to: '/pruebas', label: 'Pruebas', icon: ClipboardListIcon }
  ],
  routes: [
    { path: 'agenda', element: <AgendaPage /> },
    { path: 'pruebas', element: <ExamsPage /> }
  ],
  settings: [
    { id: 'agenda', label: 'Agenda y horarios', element: <AgendaSettings /> },
    { id: 'absences', label: 'Disponibilidad', element: <AbsencesSettings /> },
    { id: 'exam-instances', label: 'Instancias de prueba', element: <ExamInstancesSettings /> },
    { id: 'vehicles', label: 'Vehículos', element: <VehiclesSettings /> }
  ],
  studentSections: [UpcomingAppointments, ExamHistory],
  templateKinds: ['appointment', 'exam', 'reminder', 'exam_passed']
}
