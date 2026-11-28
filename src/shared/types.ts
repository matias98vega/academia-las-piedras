// Tipos compartidos entre el proceso principal (base de datos) y la interfaz.

/** Listas configurables desde la app. Agregar una nueva es sumar su nombre acá y una tabla en las migraciones. */
export const CATALOG_KINDS = ['categories', 'instructors', 'class_types', 'eval_items', 'vehicles'] as const
export type CatalogKind = (typeof CATALOG_KINDS)[number]

export const CATALOG_LABELS: Record<CatalogKind, { plural: string; singular: string }> = {
  categories: { plural: 'Categorías', singular: 'categoría' },
  instructors: { plural: 'Instructores', singular: 'instructor' },
  class_types: { plural: 'Tipos de clase', singular: 'tipo de clase' },
  eval_items: { plural: 'Ítems de evaluación', singular: 'ítem' },
  vehicles: { plural: 'Vehículos', singular: 'vehículo' }
}

export interface CatalogItem {
  id: number
  name: string
  active: boolean
  sort: number
  /** Solo vehículos: categorías para las que se usa (vacío = todas). */
  categoryIds?: number[]
}

export type ThemeMode = 'light' | 'dark' | 'system'

/** Horario de un día de la semana (lunes = posición 0). */
export interface WorkDay {
  open: boolean
  start: string // "08:00"
  end: string // "20:00"
}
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
  workingHours: WorkDay[]
  defaultDuration: number // minutos
  agendaStep: number // minutos entre horarios posibles
  showCopyButton: boolean // botón "Copiar texto" junto a "Abrir chat de WhatsApp"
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
  backupKeep: 30,
  workingHours: [
    { open: true, start: '08:00', end: '20:00' },
    { open: true, start: '08:00', end: '20:00' },
    { open: true, start: '08:00', end: '20:00' },
    { open: true, start: '08:00', end: '20:00' },
    { open: true, start: '08:00', end: '20:00' },
    { open: true, start: '08:00', end: '13:00' },
    { open: false, start: '08:00', end: '13:00' }
  ],
  defaultDuration: 60,
  agendaStep: 30,
  showCopyButton: false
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

/** Un curso = las clases de una categoría (ej. auto o moto). Un alumno puede tener varios. */
export interface Course {
  categoryId: number
  categoryName: string
  contracted: number
  done: number
}

export interface StudentSummary extends Student {
  categoryName: string | null
  courses: Course[]
  lessonsDone: number
  classesContracted: number
  lastLessonDate: string | null
  lastLessonType: string | null
  pendingSend: boolean
  lastSendAt: string | null
}

export interface ClassPackage {
  id: number
  categoryId: number | null
  categoryName: string | null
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
  categoryId: number | null
  categoryName: string | null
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
  categoryId: number | null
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
  courses: Course[]
  classesContracted: number
  lessons: Lesson[] // ordenadas por número de clase
}

export type TemplateKind = 'lesson' | 'appointment' | 'exam' | 'reminder'

export interface Template {
  id: number
  kind: TemplateKind
  name: string
  body: string
  isDefault: boolean
}

export type AppointmentStatus = 'scheduled' | 'done' | 'cancelled'

/** class = clase de manejo; exam = prueba para la licencia. */
export type AppointmentKind = 'class' | 'exam'
/** theory_practice = teórico y práctico (primera vez); practice = solo práctico. */
export type ExamMode = 'theory_practice' | 'practice'

export const EXAM_MODE_LABELS: Record<ExamMode, string> = {
  theory_practice: 'Teórico y práctico',
  practice: 'Solo práctico'
}

export interface Appointment {
  id: number
  kind: AppointmentKind
  examMode: ExamMode | null
  studentCi: string
  studentName: string
  studentPhone: string
  date: string // YYYY-MM-DD
  start: string // HH:MM
  duration: number // minutos
  categoryId: number | null
  categoryName: string | null
  instructorId: number | null
  instructorName: string | null
  vehicleId: number | null
  vehicleName: string | null
  classTypeId: number | null
  classTypeName: string | null
  notes: string
  status: AppointmentStatus
  lessonId: number | null
  confirmationSentAt: string | null
  reminderSentAt: string | null
}

export interface AppointmentInput {
  id?: number
  kind?: AppointmentKind
  examMode?: ExamMode | null
  studentCi: string
  date: string
  start: string
  duration: number
  categoryId: number | null
  instructorId: number | null
  vehicleId: number | null
  classTypeId: number | null
  notes: string
}

export interface PendingSend {
  lessonId: number
  studentCi: string
  studentName: string
  number: number
  date: string
  categoryName: string | null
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
