import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react'
import './index.css'
import { AppProvider, useApp } from '@/hooks/app-context'
import { Layout } from '@/components/layout'
import { LicenseGate } from '@/components/license'
import { AppPinLock, PinGate, PinProvider } from '@/components/pin'
import { StudentsPage } from '@/pages/students'
import { StudentPage } from '@/pages/student'
import { LessonFormPage } from '@/pages/lesson-form'
import { SendPage } from '@/pages/send'
import { PendingPage } from '@/pages/pending'
import { SettingsPage } from '@/pages/settings'
import { TodoPage } from '@/pages/todo'
import { HelpPage } from '@/pages/help'
import { SummaryPage } from '@/pages/summary'
import { StatsYearPage } from '@/pages/stats-year'
import { StatsOverallPage } from '@/pages/stats-overall'
import { useModules, useModuleEnabled } from '@/modules'
import type { ModuleId, PinArea } from '@shared/types'

/**
 * Avisos con el estilo del Sonner de shadcn/ui: tarjeta neutra con borde, ícono, título y
 * descripción en gris (como el componente Alert), en lugar de fondos de color.
 */
function ThemedToaster() {
  const { settings } = useApp()
  // el nombre de la ventana (el que se ve en la barra de tareas) es el de la academia
  React.useEffect(() => {
    document.title = settings.academyName.trim() || 'Academia'
  }, [settings.academyName])
  return (
    <Toaster
      position="bottom-right"
      theme={settings.theme}
      closeButton
      className="toaster group"
      style={{ '--normal-bg': 'var(--popover)', '--normal-text': 'var(--popover-foreground)', '--normal-border': 'var(--border)', '--border-radius': 'var(--radius)' } as React.CSSProperties}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />
      }}
      toastOptions={{
        classNames: {
          title: 'font-medium',
          description: '!text-muted-foreground',
          actionButton: '!bg-primary !text-primary-foreground !font-medium',
          error: '!text-destructive [&_[data-description]]:!text-destructive/90'
        }
      }}
    />
  )
}

/** Pantalla de un módulo apagado: se vuelve a Alumnos (por si quedó en el historial o en un atajo). */
function OnlyIf({ module, children }: { module: ModuleId; children: React.ReactNode }) {
  return useModuleEnabled(module) ? children : <Navigate to="/" replace />
}

/** Qué parte protegida por el PIN es cada pantalla de un módulo. */
const MODULE_ROUTE_AREA: Record<string, PinArea> = { agenda: 'agenda', pruebas: 'agenda', permisos: 'permits', pagos: 'payments', contabilidad: 'accounting' }

/** Atajo: la pantalla, detrás del PIN si esa parte lo pide. */
const pin = (area: PinArea | null, el: React.ReactNode) => <PinGate area={area}>{el}</PinGate>

function App() {
  const { ready } = useApp()
  const modules = useModules()
  if (!ready) return null
  return (
    <HashRouter>
      <LicenseGate>
      <AppPinLock>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={pin('students', <StudentsPage />)} />
          <Route path="alumnos/:ci" element={pin('students', <StudentPage />)} />
          <Route path="alumnos/:ci/clases/nueva" element={pin('students', <LessonFormPage />)} />
          <Route path="clases/:id/editar" element={pin('students', <LessonFormPage />)} />
          <Route path="clases/:id/enviar" element={pin('students', <SendPage />)} />
          <Route path="envios" element={<OnlyIf module="sends">{pin('sends', <PendingPage />)}</OnlyIf>} />
          {modules.flatMap((m) => m.routes ?? []).map((r) => (
            <Route key={r.path} path={r.path} element={pin(MODULE_ROUTE_AREA[r.path] ?? null, r.element)} />
          ))}
          <Route path="estadisticas" element={<OnlyIf module="stats">{pin('stats', <Outlet />)}</OnlyIf>}>
            <Route index element={<Navigate to="mes" replace />} />
            <Route path="mes" element={<SummaryPage />} />
            <Route path="anio" element={<StatsYearPage />} />
            <Route path="general" element={<StatsOverallPage />} />
          </Route>
          {/* la ruta vieja del resumen del mes */}
          <Route path="resumen" element={<Navigate to="/estadisticas/mes" replace />} />
          <Route path="para-hacer" element={pin('todo', <TodoPage />)} />
          <Route path="configuracion" element={pin('settings', <SettingsPage />)} />
          <Route path="ayuda" element={<HelpPage />} />
        </Route>
      </Routes>
      </AppPinLock>
      </LicenseGate>
      <ThemedToaster />
    </HashRouter>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider>
      <PinProvider>
        <App />
      </PinProvider>
    </AppProvider>
  </React.StrictMode>
)
