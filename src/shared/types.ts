// Tipos compartidos entre el proceso principal (base de datos) y la interfaz.

/** Listas configurables desde la app. Agregar una nueva es sumar su nombre acá y una tabla en las migraciones. */
export const CATALOG_KINDS = ['categories', 'instructors', 'class_types', 'eval_items'] as const
export type CatalogKind = (typeof CATALOG_KINDS)[number]

export const CATALOG_LABELS: Record<CatalogKind, { plural: string; singular: string }> = {
  categories: { plural: 'Categorías', singular: 'categoría' },
  instructors: { plural: 'Instructores', singular: 'instructor' },
  class_types: { plural: 'Tipos de clase', singular: 'tipo de clase' },
  eval_items: { plural: 'Ítems de evaluación', singular: 'ítem' }
}

export interface CatalogItem {
  id: number
  name: string
  active: boolean
  sort: number
}

export type ThemeMode = 'light' | 'dark' | 'system'
export type WhatsAppTarget = 'web' | 'desktop'

export interface Settings {
  academyName: string
  scoreMin: number
  scoreMax: number
  scoreStep: number
  defaultContractedClasses: number
  countryCode: string
  whatsappTarget: WhatsAppTarget
  theme: ThemeMode
  backupFolder: string
  backupKeep: number
}

export const DEFAULT_SETTINGS: Settings = {
  academyName: 'Academia Las Piedras',
  scoreMin: 1,
  scoreMax: 10,
  scoreStep: 0.5,
  defaultContractedClasses: 10,
  countryCode: '598',
  whatsappTarget: 'web',
  theme: 'system',
  backupFolder: '',
  backupKeep: 30
}

export interface Student {
  ci: string // solo dígitos, es el identificador
  firstName: string
  lastName: string
  categoryId: number | null
  phone: string
  email: string // reservado para cuando se agregue el canal email
  notes: string
  active: boolean
  createdAt: string
}

export interface StudentInput {
  ci: string
  firstName: string
  lastName: string
  categoryId: number | null
  phone: string
  email: string
  notes: string
  active: boolean
  /** Solo al crear: cuántas clases contrató inicialmente. */
  initialClasses?: number
}

export interface StudentSummary extends Student {
  categoryName: string | null
  lessonsDone: number
  classesContracted: number
  lastLessonDate: string | null
  lastLessonType: string | null
  pendingSend: boolean
  lastSendAt: string | null
}

export interface ClassPackage {
  id: number
  quantity: number
  date: string
  note: string
}

export interface LessonScore {
  itemId: number
  /** null = ese día no se practicó */
  score: number | null
}

export interface Lesson {
  id: number
  studentCi: string
  number: number
  date: string // YYYY-MM-DD
  classTypeId: number | null
  classTypeName: string | null
  instructorId: number | null
  instructorName: string | null
  hours: number
  comment: string
  scores: LessonScore[]
  sends: Send[]
}

export interface LessonInput {
  id?: number
  studentCi: string
  number: number
  date: string
  classTypeId: number | null
  instructorId: number | null
  hours: number
  comment: string
  scores: LessonScore[]
}

export interface Send {
  id: number
  lessonId: number
  channel: string
  sentAt: string
}

export interface StudentDetail {
  student: Student
  categoryName: string | null
  packages: ClassPackage[]
  classesContracted: number
  lessons: Lesson[] // ordenadas por número de clase
}

export interface Template {
  id: number
  name: string
  body: string
  isDefault: boolean
}

export interface PendingSend {
  lessonId: number
  studentCi: string
  studentName: string
  number: number
  date: string
  classTypeName: string | null
  instructorName: string | null
  hasPhone: boolean
}

export interface AppInfo {
  version: string
  dataPath: string
  isPackaged: boolean
}

export type UpdaterStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'not-available' }
  | { state: 'downloading'; percent: number }
  | { state: 'downloaded'; version: string }
  | { state: 'error'; message: string }
  | { state: 'disabled'; message: string }

export interface ChannelResult {
  ok: boolean
  error?: string
}
