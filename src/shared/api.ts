import type { TodoList } from './todo'
import type { LicenseView } from './license'
import type { AccountingEntry, AccountingEntryInput, AccountingReport } from './accounting'
import type {
  PinCheckResult,
  MethodKind,
  PaymentInput,
  ExamMode,
  AppInfo,
  CatalogItem,
  CatalogKind,
  ChannelResult,
  LessonInput,
  Lesson,
  PendingSend,
  Appointment,
  AppointmentInput,
  AppointmentStatus,
  ExamFailedPart,
  ExamResult,
  StudentMessageKind,
  MonthSummary,
  OverallSummary,
  YearSummary,
  TemplateKind,
  DebtRow,
  Payment,
  Permit,
  PermitAlert,
  PricePackage,
  Settings,
  Student,
  StudentDetail,
  StudentInput,
  StudentSummary,
  Template,
  ThemeMode,
  UpdaterStatus, InstructorAbsence, InstructorAbsenceInput } from './types'

export interface StudentQuery {
  search?: string
  categoryId?: number | null
  status?: 'active' | 'inactive' | 'all'
}

/**
 * Todo lo que la interfaz puede pedirle al proceso principal.
 * Para agregar una función: declararla acá e implementarla en src/main/api.ts.
 */
export interface Api {
  appInfo(): Promise<AppInfo>
  setNativeTheme(mode: ThemeMode): Promise<void>

  settingsGet(): Promise<Settings>
  settingsSet(patch: Partial<Settings>): Promise<Settings>
  /** PIN (Configuración → Seguridad): revisarlo, ponerlo o cambiarlo (lo activa), apagarlo. */
  pinCheck(pin: string): Promise<PinCheckResult>
  pinSet(pin: string, current?: string): Promise<Settings>
  pinDisable(current: string): Promise<Settings>
  /**
   * Nombre e ícono del programa en el escritorio, el menú Inicio y la barra de tareas. `pngs`: el logo en los
   * tamaños de DESKTOP_ICON_SIZES (src/shared/desktop.ts), para `icon: 'academy'`. Guarda la elección y, en la
   * app instalada, cambia los accesos directos (`applied`: false en modo desarrollo).
   */
  desktopApply(input: { name: string; icon: 'app' | 'academy'; pngs?: string[] }): Promise<{ settings: Settings; applied: boolean }>
  /** "Me olvidé el PIN": con el código de activación de la licencia (se comprueba en el servidor) se quita el PIN. */
  pinReset(code: string): Promise<Settings>

  catalogList(kind: CatalogKind, includeInactive?: boolean): Promise<CatalogItem[]>
  catalogSave(
    kind: CatalogKind,
    item: { id?: number; name: string; active?: boolean; categoryIds?: number[]; description?: string; examMode?: ExamMode; methodKinds?: MethodKind[] }
  ): Promise<CatalogItem>
  catalogReorder(kind: CatalogKind, ids: number[]): Promise<void>
  /** Si el registro ya se usó, se desactiva en lugar de borrarse. */
  catalogDelete(kind: CatalogKind, id: number): Promise<'deleted' | 'deactivated'>

  studentsList(query: StudentQuery): Promise<StudentSummary[]>
  studentGet(ci: string): Promise<StudentDetail | null>
  studentSave(input: StudentInput & { initialPrice?: number | null; initialPackageName?: string | null; certDate?: string | null }, originalCi?: string): Promise<Student>
  studentDelete(ci: string): Promise<void>
  packageAdd(ci: string, categoryId: number, quantity: number, note: string, price?: number | null, packageName?: string | null): Promise<void>
  packageSetPrice(id: number, price: number | null): Promise<void>
  packageDelete(id: number): Promise<void>

  lessonGet(id: number): Promise<Lesson | null>
  lessonSave(input: LessonInput): Promise<number>
  lessonDelete(id: number): Promise<void>

  templatesList(kind?: TemplateKind): Promise<Template[]>
  templateSave(t: { id?: number; kind: TemplateKind; name: string; body: string; isDefault: boolean }): Promise<Template>
  templateDelete(id: number): Promise<void>
  /** Vuelve una plantilla de fábrica a su texto original. */
  templateReset(id: number): Promise<Template>

  messageBuild(lessonId: number, templateId?: number): Promise<string>
  pendingSends(): Promise<PendingSend[]>
  sendWhatsApp(lessonId: number, text: string): Promise<ChannelResult>
  copyText(text: string): Promise<void>
  markSent(lessonId: number, channel: string): Promise<void>

  appointmentsList(q: { from: string; to: string; studentCi?: string; includeCancelled?: boolean }): Promise<Appointment[]>
  appointmentCounts(from: string, to: string): Promise<Record<string, number>>
  appointmentGet(id: number): Promise<Appointment | null>
  appointmentSave(input: AppointmentInput): Promise<Appointment>
  /** Ausencias de instructores que tocan ese rango (sin rango: las vigentes y futuras). */
  absencesList(range?: { from: string; to: string }): Promise<InstructorAbsence[]>
  absenceSave(input: InstructorAbsenceInput): Promise<InstructorAbsence>
  absenceDelete(id: number): Promise<void>
  /** Turnos agendados que caen dentro de esa ausencia (para avisar antes de guardarla). */
  absenceClashes(input: InstructorAbsenceInput): Promise<Appointment[]>
  /** Clases agendadas de hoy en adelante que caen en una ausencia de su instructor. */
  appointmentsInAbsences(): Promise<{ appointment: Appointment; absence: InstructorAbsence }[]>
  /** Todo lo pendiente (pantalla "Pendientes"). */
  todoList(): Promise<TodoList>
  /** Turno que se repite: uno por fecha, todos o ninguno. */
  appointmentSaveSeries(input: AppointmentInput, dates: string[]): Promise<Appointment[]>
  /** Confirmación de una serie (todas las fechas en un mensaje). */
  appointmentSeriesMessage(ids: number[]): Promise<string>
  /** Manda la confirmación de una serie y la marca enviada en todos sus turnos. */
  appointmentSeriesSendWhatsApp(ids: number[], text: string): Promise<ChannelResult>
  appointmentSeriesMarkSent(ids: number[]): Promise<void>
  appointmentSetStatus(id: number, status: AppointmentStatus, lessonId?: number | null): Promise<void>
  appointmentDelete(id: number): Promise<void>
  appointmentMessage(id: number, kind: 'appointment' | 'reminder', templateId?: number): Promise<string>
  appointmentSendWhatsApp(id: number, kind: 'appointment' | 'reminder', text: string): Promise<ChannelResult>
  appointmentMarkSent(id: number, kind: 'appointment' | 'reminder'): Promise<void>
  /** "No vino": charge = descuenta una clase contratada. Se revierte con appointmentSetStatus(id, 'scheduled'). */
  appointmentMarkNoShow(id: number, charge: boolean): Promise<Appointment>
  /** Resultado de una prueba; null lo borra. finish = marcar al alumno como finalizado. */
  examSetResult(id: number, result: ExamResult | null, failedPart?: ExamFailedPart | null, finish?: boolean): Promise<Appointment>
  examStats(from: string, to: string): Promise<{ passed: number; failed: number }>
  /** Resumen del mes (YYYY-MM): clases por instructor, vehículos, alumnos nuevos, pruebas, faltas, cobrado. */
  monthSummary(month: string): Promise<MonthSummary>
  /** Resumen del año: totales, mes a mes, por instructor y por categoría. */
  yearSummary(year: number): Promise<YearSummary>
  /** Resumen general, desde el primer dato cargado. */
  overallSummary(): Promise<OverallSummary>

  paymentsList(ci: string): Promise<Payment[]>
  paymentSave(p: PaymentInput): Promise<void>
  paymentDelete(id: number): Promise<void>
  accountingReport(from: string, to: string): Promise<AccountingReport>
  /** Informe para la contadora en PDF (mes "2026-11" o año "2026"); devuelve dónde se guardó, o null si se canceló. */
  accountingPdf(unit: 'month' | 'year', period: string, logo: string | null): Promise<string | null>
  /** El mismo informe en Excel. */
  accountingXlsx(unit: 'month' | 'year', period: string): Promise<string | null>
  accountingSave(e: AccountingEntryInput): Promise<AccountingEntry>
  accountingDelete(id: number): Promise<void>
  debts(): Promise<DebtRow[]>

  permitsList(ci: string): Promise<Permit[]>
  permitSave(ci: string, categoryId: number, certDate: string, expiresOverride: string | null): Promise<void>
  permitDelete(ci: string, categoryId: number): Promise<void>
  permitAlerts(): Promise<PermitAlert[]>
  permitWarning(ci: string, categoryId: number | null, date: string): Promise<string | null>

  studentMessage(kind: StudentMessageKind, ci: string, ref?: string): Promise<string>
  studentSendWhatsApp(kind: StudentMessageKind, ci: string, text: string, ref?: string): Promise<ChannelResult>
  studentMarkSent(kind: StudentMessageKind, ci: string, ref?: string): Promise<void>

  pricePackagesList(includeInactive?: boolean): Promise<PricePackage[]>
  pricePackageSave(p: Omit<PricePackage, 'id' | 'sort'> & { id?: number }): Promise<PricePackage>
  pricePackageDelete(id: number): Promise<void>

  demoStatus(): Promise<boolean>
  demoLoad(): Promise<void>
  demoRemove(): Promise<number>

  backupNow(): Promise<string>
  backupChooseFolder(): Promise<string | null>
  backupExport(): Promise<string | null>
  backupRestore(): Promise<boolean>
  openDataFolder(): Promise<void>
  /** Ficha del alumno en PDF: pregunta dónde guardarla. Devuelve la ruta, o null si se canceló. */
  studentPdf(ci: string, categoryId: number | null, logo: string | null): Promise<string | null>
  /** Abre un PDF o Excel que guardó la app (ficha, informe contable), con el programa de Windows. */
  openPdf(file: string): Promise<void>

  updaterStatus(): Promise<UpdaterStatus>
  updaterCheck(): Promise<void>
  updaterDownload(): Promise<void>
  updaterInstall(): Promise<void>

  /** Licencia de esta instalación (ver src/shared/license.ts). */
  licenseStatus(): Promise<LicenseView>
  /** Canjea el código de activación de la academia. */
  licenseActivate(code: string, acceptTerms: boolean): Promise<LicenseView>
  /** Acepta los términos y la privacidad vigentes (src/shared/legal.ts) y deja constancia en el servidor. */
  licenseAcceptTerms(): Promise<LicenseView>
  /** Hoja de consentimiento para que firmen los alumnos (Ley 18.331), en PDF. Devuelve dónde se guardó. */
  legalConsentPdf(logo: string | null): Promise<string | null>
  /** Pide la licencia actualizada al servidor (sin internet, devuelve la que había). */
  licenseRefresh(): Promise<LicenseView>
  /** Libera esta computadora (para activar la licencia en otra). */
  licenseRelease(): Promise<LicenseView>
  /** Abre Mercado Pago en el navegador para pagar el abono o cambiar la tarjeta. */
  /** Abre el pago en Mercado Pago. `email`: el de su cuenta de Mercado Pago (se pide la primera vez). */
  licensePay(email?: string): Promise<void>

  /** Deshace el último borrado (si después no hubo otros cambios). */
  undo(): Promise<void>
}

export type ApiMethod = keyof Api

export const API_METHODS: ApiMethod[] = [
  'appInfo',
  'setNativeTheme',
  'settingsGet',
  'settingsSet',
  'pinCheck',
  'pinSet',
  'pinDisable',
  'pinReset',
  'desktopApply',
  'catalogList',
  'catalogSave',
  'catalogReorder',
  'catalogDelete',
  'studentsList',
  'studentGet',
  'studentSave',
  'studentDelete',
  'packageAdd',
  'packageDelete',
  'lessonGet',
  'lessonSave',
  'lessonDelete',
  'templatesList',
  'templateSave',
  'templateDelete',
  'templateReset',
  'messageBuild',
  'pendingSends',
  'sendWhatsApp',
  'copyText',
  'markSent',
  'appointmentsList',
  'appointmentCounts',
  'appointmentGet',
  'appointmentSave',
  'absencesList',
  'absenceSave',
  'absenceDelete',
  'absenceClashes',
  'appointmentsInAbsences',
  'todoList',
  'appointmentSaveSeries',
  'appointmentSeriesMessage',
  'appointmentSeriesSendWhatsApp',
  'appointmentSeriesMarkSent',
  'appointmentSetStatus',
  'appointmentDelete',
  'absenceDelete',
  'appointmentMessage',
  'appointmentSendWhatsApp',
  'appointmentMarkSent',
  'appointmentMarkNoShow',
  'examSetResult',
  'examStats',
  'monthSummary',
  'yearSummary',
  'overallSummary',
  'packageSetPrice',
  'paymentsList',
  'paymentSave',
  'paymentDelete',
  'accountingReport',
  'accountingPdf',
  'accountingXlsx',
  'accountingSave',
  'accountingDelete',
  'debts',
  'permitsList',
  'permitSave',
  'permitDelete',
  'permitAlerts',
  'permitWarning',
  'studentMessage',
  'studentSendWhatsApp',
  'studentMarkSent',
  'pricePackagesList',
  'pricePackageSave',
  'pricePackageDelete',
  'demoStatus',
  'demoLoad',
  'demoRemove',
  'backupNow',
  'backupChooseFolder',
  'backupExport',
  'backupRestore',
  'openDataFolder',
  'studentPdf',
  'openPdf',
  'updaterStatus',
  'updaterCheck',
  'updaterDownload',
  'updaterInstall',
  'licenseStatus',
  'licenseActivate',
  'licenseRefresh',
  'licenseRelease',
  'licensePay',
  'licenseAcceptTerms',
  'legalConsentPdf',
  'undo'
]

/**
 * Lo único que se puede pedir con la app bloqueada por la licencia (abono vencido, sin verificar):
 * pagar, verificar, activar y sacar un respaldo de los datos, que son de la academia.
 */
export const LICENSE_BLOCKED_METHODS: ApiMethod[] = [
  'appInfo',
  'setNativeTheme',
  'settingsGet',
  'catalogList', // la app la carga al abrir (solo configuración, sin datos de alumnos)
  'licenseStatus',
  'licenseActivate',
  'licenseRefresh',
  'licenseRelease',
  'licensePay',
  'licenseAcceptTerms',
  'backupExport',
  'openDataFolder'
]

export const IPC_INVOKE = 'api:invoke'
export const IPC_UPDATER_EVENT = 'updater:status'
export const IPC_DATA_RESET = 'data:reset'
/** El main avisa cuando cambia el estado de la licencia. */
export const IPC_LICENSE_EVENT = 'license:status'
/** El renderer avisa los colores de la barra de título (los botones de Windows) al cambiar el tema. */
export const IPC_TITLEBAR = 'window:titlebar'
/** Alto de la barra de título propia (px), con su borde de abajo; los botones de Windows ocupan un píxel menos para no taparlo. */
export const TITLEBAR_HEIGHT = 40

/** Métodos que borran o pisan datos: antes se guarda una copia para poder "Deshacer". */
export const UNDOABLE_METHODS: ApiMethod[] = [
  'catalogDelete',
  'studentDelete',
  'packageDelete',
  'lessonDelete',
  'templateDelete',
  'templateReset',
  'appointmentDelete',
  'paymentDelete',
  'accountingDelete',
  'permitDelete',
  'pricePackageDelete',
  // no borran, pero cambian algo que conviene poder deshacer desde el aviso
  'absenceDelete',
  'appointmentSave',
  'appointmentSetStatus',
  'appointmentMarkNoShow',
  'examSetResult',
  'studentSave',
  'demoRemove'
]
