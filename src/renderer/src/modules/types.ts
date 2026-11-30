import type * as React from 'react'
import type { Course, ModuleId, StudentDetail, TemplateKind } from '@shared/types'

export interface StudentSectionProps {
  detail: StudentDetail
  /** Curso elegido en la ficha (auto, moto…), si hay. */
  course: Course | null
  reload: () => void
}

export interface NavEntry {
  to: string
  label: string
  icon: React.ElementType
  /** Número a mostrar al lado (0 = nada). Se vuelve a calcular al navegar. */
  useBadge?: () => number
}

/**
 * Un módulo agrega pantallas, entradas en el menú, secciones de configuración y tarjetas en la ficha del alumno.
 * Para crear uno nuevo: sumar su id a MODULE_IDS (src/shared/types.ts), escribir su definición y agregarla a MODULES.
 */
export interface AppModule {
  id: ModuleId
  nav?: NavEntry[]
  routes?: { path: string; element: React.ReactNode }[]
  settings?: { id: string; label: string; element: React.ReactNode }[]
  /** Tarjetas que se agregan en la ficha del alumno, en este orden. */
  studentSections?: React.ComponentType<StudentSectionProps>[]
  templateKinds?: TemplateKind[]
}
