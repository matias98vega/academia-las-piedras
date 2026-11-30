import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import './index.css'
import { AppProvider, useApp } from '@/hooks/app-context'
import { Layout } from '@/components/layout'
import { StudentsPage } from '@/pages/students'
import { StudentPage } from '@/pages/student'
import { LessonFormPage } from '@/pages/lesson-form'
import { SendPage } from '@/pages/send'
import { PendingPage } from '@/pages/pending'
import { SettingsPage } from '@/pages/settings'
import { useModules } from '@/modules'

function ThemedToaster() {
  const { settings } = useApp()
  return <Toaster position="bottom-right" theme={settings.theme} richColors closeButton />
}

function App() {
  const { ready } = useApp()
  const modules = useModules()
  if (!ready) return null
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<StudentsPage />} />
          <Route path="alumnos/:ci" element={<StudentPage />} />
          <Route path="alumnos/:ci/clases/nueva" element={<LessonFormPage />} />
          <Route path="clases/:id/editar" element={<LessonFormPage />} />
          <Route path="clases/:id/enviar" element={<SendPage />} />
          <Route path="envios" element={<PendingPage />} />
          {modules.flatMap((m) => m.routes ?? []).map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
          <Route path="configuracion" element={<SettingsPage />} />
        </Route>
      </Routes>
      <ThemedToaster />
    </HashRouter>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </React.StrictMode>
)
