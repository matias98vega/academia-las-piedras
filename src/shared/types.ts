// Tipos compartidos entre el proceso principal (base de datos) y la interfaz.

/** Listas configurables desde la app. Agregar una nueva es sumar su nombre acá y una tabla en las migraciones. */
export const CATALOG_KINDS = ['categories', 'instructors', 'class_types', 'eval_items', 'vehicles', 'exam_instances', 'expense_categories', 'income_categories', 'payment_methods', 'partners'] as const
export type CatalogKind = (typeof CATALOG_KINDS)[number]

export const CATALOG_LABELS: Record<CatalogKind, { plural: string; singular: string; placeholder: string }> = {
  categories: { plural: 'Categorías', singular: 'categoría', placeholder: 'Nueva categoría…' },
  instructors: { plural: 'Instructores', singular: 'instructor', placeholder: 'Nuevo instructor…' },
  class_types: { plural: 'Tipos de clase', singular: 'tipo de clase', placeholder: 'Nuevo tipo de clase…' },
  eval_items: { plural: 'Ítems de evaluación', singular: 'ítem', placeholder: 'Nuevo ítem…' },
  vehicles: { plural: 'Vehículos', singular: 'vehículo', placeholder: 'Nuevo vehículo…' },
  exam_instances: { plural: 'Instancias de prueba', singular: 'instancia', placeholder: 'Sigla de la instancia nueva (ej. RP/Prac)…' },
  expense_categories: { plural: 'Tipos de egreso', singular: 'tipo de egreso', placeholder: 'Nuevo tipo de egreso…' },
  income_categories: { plural: 'Tipos de ingreso', singular: 'tipo de ingreso', placeholder: 'Nuevo tipo de ingreso…' },
  payment_methods: { plural: 'Medios de pago', singular: 'medio de pago', placeholder: 'Nuevo medio de pago (ej. BBVA, Visa, Mercado Pago)…' },
  partners: { plural: 'Socios', singular: 'socio', placeholder: 'Nombre del socio…' }
}

/** Cómo se cobró: sale del medio de pago (Configuración → Contabilidad). */
export type MethodKind = 'cash' | 'transfer' | 'debit' | 'credit' | 'other'

export const METHOD_KIND_LABELS: Record<MethodKind, string> = {
  cash: 'Contado',
  debit: 'Débito',
  credit: 'Crédito',
  transfer: 'Transferencia',
  other: 'Otro'
}

/** Los tipos en el orden en que se muestran. */
export const METHOD_KINDS = Object.keys(METHOD_KIND_LABELS) as MethodKind[]

/** Lee la lista de tipos guardada ("debit,credit"); sin ninguno válido, "otro". */
export function parseMethodKinds(v: unknown): MethodKind[] {
  const list = String(v ?? '').split(',')
  const kinds = METHOD_KINDS.filter((k) => list.includes(k))
  return kinds.length ? kinds : ['other']
}

/** Con tarjeta se anota el número del comprobante del POS. */
export function methodHasVoucher(kind: MethodKind | undefined): boolean {
  return kind === 'debit' || kind === 'credit'
}

export interface CatalogItem {
  id: number
  name: string
  active: boolean
  sort: number
  /** Solo vehículos: categorías para las que se usa (vacío = todas). */
  categoryIds?: number[]
  /** Solo instancias de prueba (el nombre es la sigla, ej. "RP/Prac"): qué significa. */
  description?: string
  /** Solo instancias de prueba: qué rinde el alumno en esa instancia. */
  examMode?: ExamMode
  /** Solo medios de pago: para qué tipos sirve (una tarjeta sirve para débito y crédito). */
  methodKinds?: MethodKind[]
}

export type ThemeMode = 'light' | 'dark' | 'system'

/** Módulos que se pueden prender y apagar. Apagar uno oculta sus pantallas; los datos se conservan. */
export const MODULE_IDS = ['agenda', 'permits', 'payments', 'accounting', 'sends', 'stats'] as const
export type ModuleId = (typeof MODULE_IDS)[number]

export const MODULE_INFO: Record<ModuleId, { name: string; description: string }> = {
  agenda: { name: 'Agenda', description: 'Calendario de clases y pruebas, confirmaciones y recordatorios por WhatsApp.' },
  permits: { name: 'Permisos de práctica', description: 'Vencimiento del permiso (180 días desde el certificado médico) y avisos.' },
  payments: { name: 'Pagos', description: 'Precio de las clases contratadas, pagos, saldo de cada alumno y recordatorios de pago.' },
  accounting: { name: 'Contabilidad', description: 'Gastos de la academia y otros ingresos, con el resultado de cada mes y el resumen para la contadora.' },
  sends: { name: 'Envíos pendientes', description: 'Lista de clases cargadas que todavía no se le mandaron al alumno y la columna «Notificación» en Alumnos.' },
  stats: { name: 'Estadísticas', description: 'Resumen del mes, del año y general, con gráficos.' }
}

/** Resultado de revisar el PIN. `waitSeconds` > 0: demasiados errores, no se puede probar hasta que pase ese tiempo. */
export interface PinCheckResult {
  ok: boolean
  waitSeconds: number
}

/** Partes de la app que se pueden proteger con el PIN (Configuración → Seguridad), en el orden del menú. */
export const PIN_AREAS = ['todo', 'students', 'agenda', 'permits', 'payments', 'accounting', 'sends', 'stats', 'settings'] as const
export type PinArea = (typeof PIN_AREAS)[number]

export const PIN_AREA_INFO: Record<PinArea, { name: string; description: string; module?: ModuleId }> = {
  todo: { name: 'Pendientes', description: 'La lista de cosas por hacer.' },
  students: { name: 'Alumnos', description: 'La lista, las fichas y la carga de clases.' },
  agenda: { name: 'Agenda y Pruebas', description: 'El calendario de clases y la pizarra de pruebas.', module: 'agenda' },
  permits: { name: 'Permisos', description: 'Los vencimientos de los permisos de práctica.', module: 'permits' },
  payments: { name: 'Pagos', description: 'Cobros, saldos y deudores (también la tarjeta de pagos en la ficha).', module: 'payments' },
  accounting: { name: 'Contabilidad', description: 'Gastos, ingresos y el informe para la contadora.', module: 'accounting' },
  sends: { name: 'Envíos pendientes', description: 'Las clases que falta mandarle al alumno.', module: 'sends' },
  stats: { name: 'Estadísticas', description: 'Resúmenes del mes, del año y general (incluye lo cobrado).', module: 'stats' },
  settings: { name: 'Configuración', description: 'Para que nadie cambie la configuración, restaure un respaldo ni borre los datos de prueba.' }
}

/** Horario de un día de la semana (lunes = posición 0). */
export interface WorkDay {
  open: boolean
  start: string // "08:00"
  end: string // "20:00"
}
export type WhatsAppTarget = 'web' | 'desktop'

/** Secciones de la pantalla "Pendientes" (el orden de fábrica es este). */
export const TODO_SECTION_IDS = ['reschedule', 'examResults', 'reminders', 'permits', 'lessonSends', 'confirmations', 'congrats', 'debts', 'waiting'] as const
export type TodoSectionId = (typeof TODO_SECTION_IDS)[number]
export interface TodoSectionSetting {
  id: TodoSectionId
  /** Se marca en naranja (lo que conviene resolver primero). */
  highlight: boolean
}

export interface Settings {
  /** Nombre de la academia (la licencia lo trae al activarla). Vacío en una instalación nueva. */
  academyName: string
  /**
   * Logo de la academia: '' = sin logo (se ven sus iniciales), 'builtin' = el de Academia Las Piedras
   * que viene con la app, o una imagen 'data:image/png;base64,…' elegida en Configuración.
   */
  academyLogo: string
  scoreMin: number
  scoreMax: number
  scoreStep: number
  defaultContractedClasses: number
  countryCode: string
  whatsappTarget: WhatsAppTarget
  theme: ThemeMode
  /** Ruedita del mouse con desplazamiento suave (deslizar en vez de saltar). */
  smoothScroll: boolean
  /** La opción elegida (selectores, pestañas, menú) se marca con una pastilla que se desliza. */
  slidingSelection: boolean
  /** Los números grandes ruedan como un cuentakilómetros al cambiar. */
  rollingNumbers: boolean
  /** Ya vio (o salteó) el recorrido guiado que aparece la primera vez. */
  tourDone: boolean
  backupFolder: string
  backupKeep: number
  workingHours: WorkDay[]
  defaultDuration: number // minutos
  agendaStep: number // minutos entre horarios posibles
  showCopyButton: boolean // botón "Copiar texto" junto a "Abrir chat de WhatsApp"
  /** Si el comentario del instructor va en el resumen al alumno. Apagado = queda para uso interno. */
  shareInstructorComment: boolean
  /** Al marcar que un alumno no vino, si por defecto se le descuenta la clase. */
  noShowChargesClass: boolean
  modules: Record<ModuleId, boolean>
  permitDays: number // validez del permiso desde el certificado médico
  permitWarnDays: number // avisar cuando falten estos días
  currency: string // símbolo de moneda, ej. "$"
  classPrice: number // precio sugerido por clase (0 = sin sugerencia)
  /** Pantalla "Pendientes": orden de las secciones y cuáles se destacan en naranja. */
  todoSections: TodoSectionSetting[]
  /** Atajos de teclado cambiados (id de la acción → combinación, null = sin atajo). Ver src/shared/shortcuts.ts. */
  shortcuts: Record<string, string | null>
  /** Nº del alumno (el de las planillas de papel) al registrarlo, en la lista y en la contabilidad. */
  studentNumbers: boolean
  /** PIN de 4 números (Configuración → Seguridad). Se prende con `pinSet` y se apaga con `pinDisable`, nunca con settingsSet. */
  pinEnabled: boolean
  /** Pedir el PIN al abrir la app. */
  pinOnOpen: boolean
  /** En qué partes se pide. */
  pinAreas: Record<PinArea, boolean>
  /** Minutos sin usar la app para volver a pedirlo (0 = hasta cerrarla). */
  pinRelockMinutes: number
  /** Nombre del programa en el escritorio y el menú Inicio ('' = "Gestión de la Academia"). Configuración → Escritorio. */
  desktopName: string
  /** Ícono del acceso directo y de la barra de tareas: el del programa o el logo de la academia. */
  desktopIcon: 'app' | 'academy'
  /** Descuentos que se ofrecen al registrar un pago (porcentajes). Ver src/shared/discount.ts. */
  discountPercents: number[]
}

export const DEFAULT_SETTINGS: Settings = {
  academyName: '',
  academyLogo: '',
  scoreMin: 1,
  scoreMax: 10,
  scoreStep: 0.5,
  defaultContractedClasses: 10,
  countryCode: '598',
  whatsappTarget: 'web',
  theme: 'system',
  smoothScroll: true,
  slidingSelection: true,
  rollingNumbers: true,
  tourDone: false,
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
  showCopyButton: false,
  shareInstructorComment: false,
  noShowChargesClass: false,
  modules: { agenda: true, permits: true, payments: true, accounting: true, sends: true, stats: true },
  permitDays: 180,
  permitWarnDays: 20,
  currency: '$',
  classPrice: 0,
  todoSections: TODO_SECTION_IDS.map((id) => ({ id, highlight: id === 'reschedule' || id === 'examResults' })),
  shortcuts: {},
  studentNumbers: false,
  pinEnabled: false,
  pinOnOpen: false,
  pinAreas: { todo: false, students: false, agenda: false, permits: false, payments: true, accounting: true, sends: false, stats: true, settings: true },
  pinRelockMinutes: 5,
  desktopName: '',
  desktopIcon: 'app',
  discountPercents: [10, 15]
}

/** El orden guardado, sin repetidos ni secciones que ya no existen, y con las nuevas al final. */
export function todoSectionsOrder(saved: TodoSectionSetting[] | undefined): TodoSectionSetting[] {
  const out: TodoSectionSetting[] = []
  for (const s of saved ?? []) {
    if ((TODO_SECTION_IDS as readonly string[]).includes(s?.id) && !out.some((o) => o.id === s.id)) out.push({ id: s.id, highlight: !!s.highlight })
  }
  for (const d of DEFAULT_SETTINGS.todoSections) if (!out.some((o) => o.id === d.id)) out.push(d)
  return out
}

export interface Student {
  ci: string // solo dígitos, es el identificador
  /** Nº del alumno en las planillas de la academia (opcional; se prende en Configuración → General). */
  fileNumber: string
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
  /** Sin el campo, al editar se conserva el que tenía. */
  fileNumber?: string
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
  /** Faltas que descontaron clase (ya están sumadas en done). */
  missed: number
}

export interface StudentSummary extends Student {
  categoryName: string | null
  courses: Course[]
  /** Pagos: total a cobrar (suma de precios de las contrataciones) y total pagado. */
  charged: number
  paid: number
  /** Permisos: el vencimiento más cercano entre sus permisos cargados. */
  permitExpires: string | null
  lessonsDone: number
  classesContracted: number
  lastLessonDate: string | null
  lastLessonType: string | null
  pendingSend: boolean
  lastSendAt: string | null
  /** Faltas (turnos marcados como "no vino"). */
  noShows: number
}

export interface ClassPackage {
  id: number
  categoryId: number | null
  categoryName: string | null
  quantity: number
  date: string
  note: string
  /** Precio total de esta contratación (null = sin precio). */
  price: number | null
  /** Nombre del paquete elegido al contratar (ej. "Paquete 10 clases"), si se eligió uno. */
  packageName: string | null
}

/** Paquete que vende la academia. Con perClass, el precio es por clase y la cantidad se elige al contratar. */
export interface PricePackage {
  id: number
  name: string
  quantity: number
  price: number
  perClass: boolean
  categoryIds: number[] // vacío = sirve para todas las categorías
  active: boolean
  sort: number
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
  /** Faltas (turnos marcados como "no vino"). */
  noShows: number
}

export type TemplateKind = 'lesson' | 'appointment' | 'exam' | 'reminder' | 'payment' | 'permit' | 'exam_passed'

/** Avisos al alumno que no son de una clase ni de un turno. */
export type StudentMessageKind = 'payment' | 'permit' | 'exam_passed'

export interface Payment {
  id: number
  studentCi: string
  date: string
  amount: number
  method: string
  /** Cómo se cobró con ese medio: contado, débito, crédito, transferencia… */
  methodKind: MethodKind
  note: string
  /** Curso (categoría) al que corresponde el pago, para separar auto y moto en la contabilidad. */
  categoryId: number | null
  categoryName: string | null
  /** Nº del comprobante del POS (pagos con tarjeta). */
  voucher: string
  /** Nº de la factura, si se hizo. */
  invoice: string
  /** Con descuento: el monto antes del descuento y el porcentaje (`amount` es lo cobrado). Sin descuento, null. */
  baseAmount: number | null
  discountPercent: number | null
}

export interface PaymentInput {
  id?: number
  studentCi: string
  date: string
  amount: number
  method: string
  /** Sin dato: el primer tipo del medio. */
  methodKind?: MethodKind
  note: string
  categoryId?: number | null
  voucher?: string
  invoice?: string
  /** Con descuento: el monto base y el porcentaje; `amount` se recalcula con ellos. */
  baseAmount?: number | null
  discountPercent?: number | null
}

export interface Permit {
  studentCi: string
  categoryId: number
  categoryName: string
  certDate: string // fecha del certificado médico
  /** Fecha de vencimiento manual (por ejemplo, la del trámite PUNC). null = certificado + días de validez. */
  expiresOverride: string | null
  expires: string
}

export interface PermitAlert extends Permit {
  studentName: string
  studentPhone: string
  daysLeft: number
  lastNoticeAt: string | null
}

export interface DebtRow {
  studentCi: string
  studentName: string
  studentPhone: string
  charged: number
  paid: number
  balance: number
  lastPaymentDate: string | null
  lastNoticeAt: string | null
}

export interface Template {
  id: number
  kind: TemplateKind
  name: string
  body: string
  isDefault: boolean
  /** Viene con la app: no se puede borrar, solo restablecer. */
  builtin: boolean
}

/** no_show = el alumno no vino (falta). */
export type AppointmentStatus = 'scheduled' | 'done' | 'cancelled' | 'no_show'

/**
 * Ausencia de un instructor (licencia, vacaciones, día libre, trámite). La agenda no ofrece esos
 * horarios. Puede ser:
 * - por fechas: del `from` al `to` (un solo día: from = to);
 * - todas las semanas: `weekdays` (0 = lunes … 6 = domingo), desde `from` y hasta `to` (null = sin fin).
 * Sin `start`/`end` es todo el día; con horas, solo esa franja.
 */
export interface InstructorAbsence {
  id: number
  instructorId: number
  instructorName: string
  from: string
  to: string | null
  weekdays: number[] | null
  start: string | null
  end: string | null
  reason: string
}
export type InstructorAbsenceInput = Omit<InstructorAbsence, 'id' | 'instructorName'> & { id?: number }

/** class = clase de manejo; exam = prueba para la licencia. */
export type AppointmentKind = 'class' | 'exam'
/** theory_practice = teórico y práctico (primera vez); practice = solo práctico. */
export type ExamMode = 'theory_practice' | 'practice'

export const EXAM_MODE_LABELS: Record<ExamMode, string> = {
  theory_practice: 'Teórico y práctico',
  practice: 'Solo práctico'
}

export type ExamResult = 'passed' | 'failed'
/** Qué parte no aprobó (solo en una prueba de teórico y práctico). */
export type ExamFailedPart = 'theory' | 'practice' | 'both'

export const EXAM_FAILED_PART_LABELS: Record<ExamFailedPart, string> = {
  theory: 'El teórico',
  practice: 'El práctico',
  both: 'Los dos'
}

/**
 * Qué prueba le toca la próxima vez en una categoría, según la última que rindió:
 * - nunca rindió, o no aprobó el teórico → teórico y práctico;
 * - si no, solo práctico (el teórico ya lo tiene aprobado).
 */
export function nextExamMode(previous: Pick<Appointment, 'kind' | 'examMode' | 'examResult' | 'examFailedPart' | 'status' | 'date'>[]): ExamMode {
  const exams = previous.filter((a) => a.kind === 'exam' && a.status !== 'cancelled')
  const last = [...exams].sort((x, y) => x.date.localeCompare(y.date)).pop()
  if (!last) return 'theory_practice'
  if (last.examResult === 'failed' && last.examMode === 'theory_practice' && last.examFailedPart !== 'practice') return 'theory_practice'
  return 'practice'
}

export interface Appointment {
  id: number
  kind: AppointmentKind
  examMode: ExamMode | null
  /** Solo pruebas: la instancia (primera vez, repite práctico…), con su sigla y qué significa. */
  examInstanceId: number | null
  examInstanceName: string | null
  examInstanceDescription: string | null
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
  /** Solo pruebas: resultado registrado (null = todavía no se cargó). */
  examResult: ExamResult | null
  examFailedPart: ExamFailedPart | null
  /** Solo pruebas aprobadas: cuándo se le mandó la felicitación. */
  congratsSentAt: string | null
  /** Solo faltas: si la falta descontó una de las clases contratadas. */
  noShowCharged: boolean
}

export interface AppointmentInput {
  id?: number
  kind?: AppointmentKind
  examMode?: ExamMode | null
  /** Solo pruebas. Sin definir = no se cambia (al editar). Si viene, el examMode sale de la instancia. */
  examInstanceId?: number | null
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

/** Resumen de un mes (pantalla "Resumen"). */
/** Números de un período (un mes o un año) para las estadísticas. */
export interface StatsPeriod {
  /** YYYY-MM o YYYY */
  key: string
  /** Clases cargadas (con notas) y sus horas. */
  lessons: number
  hours: number
  newStudents: number
  examsPassed: number
  examsFailed: number
  noShows: number
  collected: number
}

export interface StatsByName {
  name: string
  lessons: number
  hours: number
}

/** Resumen del año: totales, mes a mes, y por instructor y categoría. */
export interface YearSummary {
  year: number
  totals: StatsPeriod
  /** Los 12 meses, de enero a diciembre (los que no llegaron, en cero). */
  months: StatsPeriod[]
  byInstructor: StatsByName[]
  byCategory: StatsByName[]
  /** Primer año con datos (para no ir más atrás). */
  firstYear: number
}

/** Resumen general: desde que se empezó a usar la app. */
export interface OverallSummary {
  totals: StatsPeriod
  /** Año por año, desde el primero con datos. */
  years: StatsPeriod[]
  /** Mes a mes, desde el primer mes con datos hasta este. */
  months: StatsPeriod[]
  students: { total: number; active: number; finished: number }
  /** Alumnos (con clases contratadas o cargadas) y clases por categoría. */
  byCategory: (StatsByName & { students: number })[]
  byInstructor: StatsByName[]
  /** Clases que tomó en promedio un alumno hasta aprobar la prueba de esa categoría. */
  avgLessonsToPass: number | null
  /** Fecha del primer dato cargado. */
  since: string | null
}

export interface MonthSummary {
  /** YYYY-MM */
  month: string
  /** Clases cargadas (con notas) en el mes y sus horas. */
  lessons: number
  hours: number
  /** Para pagarle a cada instructor: clases y horas cargadas. */
  byInstructor: { name: string; lessons: number; hours: number }[]
  /** Turnos (clases y pruebas) que ya pasaron, sin cancelados ni faltas, por vehículo. */
  byVehicle: { name: string; turns: number; hours: number }[]
  newStudents: { ci: string; name: string; date: string }[]
  exams: { passed: number; failed: number }
  noShows: number
  /** Total cobrado en el mes (suma de pagos). */
  collected: number
  /** Clases cargadas cada día del mes (todos los días, aunque sea cero). */
  byDay: { date: string; lessons: number }[]
}
