import type {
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
  TemplateKind,
  Settings,
  Student,
  StudentDetail,
  StudentInput,
  StudentSummary,
  Template,
  ThemeMode,
  UpdaterStatus
} from './types'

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

  catalogList(kind: CatalogKind, includeInactive?: boolean): Promise<CatalogItem[]>
  catalogSave(kind: CatalogKind, item: { id?: number; name: string; active?: boolean; categoryIds?: number[] }): Promise<CatalogItem>
  catalogReorder(kind: CatalogKind, ids: number[]): Promise<void>
  /** Si el registro ya se usó, se desactiva en lugar de borrarse. */
  catalogDelete(kind: CatalogKind, id: number): Promise<'deleted' | 'deactivated'>

  studentsList(query: StudentQuery): Promise<StudentSummary[]>
  studentGet(ci: string): Promise<StudentDetail | null>
  studentSave(input: StudentInput, originalCi?: string): Promise<Student>
  studentDelete(ci: string): Promise<void>
  packageAdd(ci: string, categoryId: number, quantity: number, note: string): Promise<void>
  packageDelete(id: number): Promise<void>

  lessonGet(id: number): Promise<Lesson | null>
  lessonSave(input: LessonInput): Promise<number>
  lessonDelete(id: number): Promise<void>

  templatesList(kind?: TemplateKind): Promise<Template[]>
  templateSave(t: { id?: number; kind: TemplateKind; name: string; body: string; isDefault: boolean }): Promise<Template>
  templateDelete(id: number): Promise<void>

  messageBuild(lessonId: number, templateId?: number): Promise<string>
  pendingSends(): Promise<PendingSend[]>
  sendWhatsApp(lessonId: number, text: string): Promise<ChannelResult>
  copyText(text: string): Promise<void>
  markSent(lessonId: number, channel: string): Promise<void>

  appointmentsList(q: { from: string; to: string; studentCi?: string; includeCancelled?: boolean }): Promise<Appointment[]>
  appointmentCounts(from: string, to: string): Promise<Record<string, number>>
  appointmentGet(id: number): Promise<Appointment | null>
  appointmentSave(input: AppointmentInput): Promise<Appointment>
  appointmentSetStatus(id: number, status: AppointmentStatus, lessonId?: number | null): Promise<void>
  appointmentDelete(id: number): Promise<void>
  appointmentMessage(id: number, kind: 'appointment' | 'reminder', templateId?: number): Promise<string>
  appointmentSendWhatsApp(id: number, kind: 'appointment' | 'reminder', text: string): Promise<ChannelResult>
  appointmentMarkSent(id: number, kind: 'appointment' | 'reminder'): Promise<void>

  demoStatus(): Promise<boolean>
  demoLoad(): Promise<void>
  demoRemove(): Promise<number>

  backupNow(): Promise<string>
  backupChooseFolder(): Promise<string | null>
  backupExport(): Promise<string | null>
  backupRestore(): Promise<boolean>
  openDataFolder(): Promise<void>

  updaterStatus(): Promise<UpdaterStatus>
  updaterCheck(): Promise<void>
  updaterDownload(): Promise<void>
  updaterInstall(): Promise<void>
}

export type ApiMethod = keyof Api

export const API_METHODS: ApiMethod[] = [
  'appInfo',
  'setNativeTheme',
  'settingsGet',
  'settingsSet',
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
  'messageBuild',
  'pendingSends',
  'sendWhatsApp',
  'copyText',
  'markSent',
  'appointmentsList',
  'appointmentCounts',
  'appointmentGet',
  'appointmentSave',
  'appointmentSetStatus',
  'appointmentDelete',
  'appointmentMessage',
  'appointmentSendWhatsApp',
  'appointmentMarkSent',
  'demoStatus',
  'demoLoad',
  'demoRemove',
  'backupNow',
  'backupChooseFolder',
  'backupExport',
  'backupRestore',
  'openDataFolder',
  'updaterStatus',
  'updaterCheck',
  'updaterDownload',
  'updaterInstall'
]

export const IPC_INVOKE = 'api:invoke'
export const IPC_UPDATER_EVENT = 'updater:status'
export const IPC_DATA_RESET = 'data:reset'
