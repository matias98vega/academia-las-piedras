import type {
  AppInfo,
  CatalogItem,
  CatalogKind,
  ChannelResult,
  LessonInput,
  Lesson,
  PendingSend,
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
  catalogSave(kind: CatalogKind, item: { id?: number; name: string; active?: boolean }): Promise<CatalogItem>
  catalogReorder(kind: CatalogKind, ids: number[]): Promise<void>
  /** Si el registro ya se usó, se desactiva en lugar de borrarse. */
  catalogDelete(kind: CatalogKind, id: number): Promise<'deleted' | 'deactivated'>

  studentsList(query: StudentQuery): Promise<StudentSummary[]>
  studentGet(ci: string): Promise<StudentDetail | null>
  studentSave(input: StudentInput, originalCi?: string): Promise<Student>
  studentDelete(ci: string): Promise<void>
  packageAdd(ci: string, quantity: number, note: string): Promise<void>
  packageDelete(id: number): Promise<void>

  lessonGet(id: number): Promise<Lesson | null>
  lessonSave(input: LessonInput): Promise<number>
  lessonDelete(id: number): Promise<void>

  templatesList(): Promise<Template[]>
  templateSave(t: { id?: number; name: string; body: string; isDefault: boolean }): Promise<Template>
  templateDelete(id: number): Promise<void>

  messageBuild(lessonId: number, templateId?: number): Promise<string>
  pendingSends(): Promise<PendingSend[]>
  sendWhatsApp(lessonId: number, text: string): Promise<ChannelResult>
  copyText(text: string): Promise<void>
  markSent(lessonId: number, channel: string): Promise<void>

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
