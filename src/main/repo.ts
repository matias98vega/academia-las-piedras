// Acceso a datos. No depende de Electron, así se puede probar con vitest.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { cleanAppName } from '@shared/desktop'
import { cleanDiscountPercents, discountedAmount, paymentCredit, roundPercent, validDiscountPercent } from '@shared/discount'
import { METHOD_KINDS, MODULE_IDS, parseMethodKinds, type ExamMode, type ModuleId, type InstructorAbsence, type PinCheckResult, type InstructorAbsenceInput, type MethodKind, type PaymentInput } from '@shared/types'
import type { StudentSheet } from '@shared/student-sheet'
import type { StudentQuery } from '@shared/api'
import {
  lastTwelveMonths,
  NO_CATEGORY_LABEL,
  STUDENT_PAYMENTS_LABEL,
  type AccountingEntry,
  type AccountingEntryInput,
  type AccountingPayment,
  type AccountingReport,
  type CategoryTotal,
  type EntryKind
} from '@shared/accounting'
import { formatDate, normalizeCi, validateCi, validatePhone } from '@shared/format'
import { buildAppointmentContext, buildContext, FACTORY_TEMPLATES, formatMoney, permitWhenLabel, renderTemplate, type ScoreLine } from '@shared/message'
import { findConflicts, conflictMessages, toMinutes, dateToIso, daysBetween, permitExpiry, dayLabel, joinList, seriesDayLabel, absenceAt, absenceMessage, addDays, nextOpenDay, studentsWithoutNextClass } from '@shared/agenda'
import { CONFIRM_AHEAD_DAYS, CONGRATS_WITHIN_DAYS, DEBT_REMIND_EVERY_DAYS, type TodoList } from '@shared/todo'
import {
  CATALOG_KINDS,
  DEFAULT_SETTINGS,
  type CatalogItem,
  type CatalogKind,
  type ClassPackage,
  type Lesson,
  type LessonInput,
  type PendingSend,
  type Send,
  type Settings,
  type Student,
  type StudentDetail,
  type StudentInput,
  type StudentSummary,
  type Template,
  type TemplateKind,
  type Appointment,
  type AppointmentInput,
  type AppointmentStatus,
  type Course,
  type DebtRow,
  type Payment,
  type Permit,
  type PermitAlert,
  type PricePackage,
  type ExamResult,
  type ExamFailedPart,
  type StudentMessageKind,
  type MonthSummary,
  type OverallSummary,
  type StatsByName,
  type StatsPeriod,
  type YearSummary
} from '@shared/types'
import type { Row, Store } from './db'

const now = () => new Date().toISOString()

const emptyPeriod = (key: string): StatsPeriod => ({ key, lessons: 0, hours: 0, newStudents: 0, examsPassed: 0, examsFailed: 0, noShows: 0, collected: 0 })

/** Suma varios períodos en uno. */
function sumPeriods(key: string, list: StatsPeriod[]): StatsPeriod {
  const t = emptyPeriod(key)
  for (const p of list) {
    t.lessons += p.lessons
    t.hours += p.hours
    t.newStudents += p.newStudents
    t.examsPassed += p.examsPassed
    t.examsFailed += p.examsFailed
    t.noShows += p.noShows
    t.collected += p.collected
  }
  return t
}

function assertKind(kind: CatalogKind): void {
  if (!CATALOG_KINDS.includes(kind)) throw new Error(`Lista desconocida: ${kind}`)
}

/**
 * Columnas que referencian cada lista, para saber si un registro está en uso. `where` filtra las filas
 * (accounting_entries usa category_id para tres listas); `byName` = la columna guarda el nombre, no el id.
 */
const CATALOG_USAGE: Record<CatalogKind, { table: string; column: string; where?: string; byName?: boolean }[]> = {
  categories: [
    { table: 'students', column: 'category_id' },
    { table: 'payments', column: 'category_id' },
    { table: 'class_packages', column: 'category_id' },
    { table: 'lessons', column: 'category_id' },
    { table: 'appointments', column: 'category_id' }
  ],
  instructors: [
    { table: 'lessons', column: 'instructor_id' },
    { table: 'appointments', column: 'instructor_id' }
  ],
  class_types: [
    { table: 'lessons', column: 'class_type_id' },
    { table: 'appointments', column: 'class_type_id' }
  ],
  eval_items: [{ table: 'lesson_scores', column: 'item_id' }],
  vehicles: [{ table: 'appointments', column: 'vehicle_id' }],
  exam_instances: [{ table: 'appointments', column: 'exam_instance_id' }],
  expense_categories: [{ table: 'accounting_entries', column: 'category_id', where: "kind = 'expense'" }],
  income_categories: [{ table: 'accounting_entries', column: 'category_id', where: "kind = 'income'" }],
  payment_methods: [
    { table: 'payments', column: 'method', byName: true },
    { table: 'accounting_entries', column: 'method', byName: true },
    { table: 'accounting_entries', column: 'to_method', byName: true }
  ],
  partners: [{ table: 'accounting_entries', column: 'category_id', where: "kind = 'withdrawal'" }]
}

/** Logo de la academia: vacío, el que viene con la app, o una imagen PNG/JPG embebida (no muy pesada). */
function validLogo(v: unknown): boolean {
  return v === '' || v === 'builtin' || (typeof v === 'string' && v.length <= 700_000 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v))
}

export class Repo {
  constructor(private s: Store) {}

  // ---------- configuración ----------

  settingsGet(): Settings {
    const rows = this.s.all<{ key: string; value: string }>('SELECT key, value FROM settings')
    const out: Settings = { ...DEFAULT_SETTINGS }
    for (const { key, value } of rows) {
      if (!(key in DEFAULT_SETTINGS)) continue
      try {
        const parsed = JSON.parse(value)
        const def = (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[key]
        ;(out as unknown as Record<string, unknown>)[key] =
          def && typeof def === 'object' && !Array.isArray(def) && parsed && typeof parsed === 'object' ? { ...def, ...parsed } : parsed
      } catch {
        /* valor corrupto: se ignora y queda el predeterminado */
      }
    }
    // el PIN se guarda aparte (`pinHash`, fuera de Settings); sin él no hay PIN que pedir
    if (out.pinEnabled && !this.pinHash()) out.pinEnabled = false
    // un módulo que la licencia no incluye se ve apagado, aunque la academia lo tenga prendido
    if (this.licensed) for (const id of MODULE_IDS) if (this.licensed[id] === false) out.modules = { ...out.modules, [id]: false }
    return out
  }

  /** Módulos que incluye la licencia (null = todos). No se guarda en la base: viene con la licencia. */
  private licensed: Partial<Record<ModuleId, boolean>> | null = null

  setLicensedModules(modules: Partial<Record<ModuleId, boolean>> | null): void {
    this.licensed = modules
  }

  /** Lo que eligió la academia; en un módulo que la licencia no incluye se conserva lo que tenía, para cuando vuelva. */
  private modulesToSave(next: Settings['modules']): Settings['modules'] {
    const limits = this.licensed
    if (!limits) return next
    this.licensed = null
    const own = this.settingsGet().modules
    this.licensed = limits
    const out = { ...next }
    for (const id of MODULE_IDS) if (limits[id] === false) out[id] = own[id]
    return out
  }

  settingsSet(patch: Partial<Settings>): Settings {
    this.s.transaction(() => {
      for (const [key, raw] of Object.entries(patch)) {
        const value = key === 'desktopName' ? cleanAppName(String(raw ?? '')) : key === 'discountPercents' ? cleanDiscountPercents(raw) : key === 'modules' && raw ? this.modulesToSave(raw as Settings['modules']) : raw
        if (!(key in DEFAULT_SETTINGS) || value === undefined || key === 'pinEnabled') continue
        if (key === 'desktopIcon' && value !== 'app' && value !== 'academy') continue
        if (key === 'pinRelockMinutes' && !(Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 240)) continue
        if (key === 'academyLogo' && !validLogo(value)) throw new Error('El logo tiene que ser una imagen PNG o JPG de hasta 500 KB.')
        this.s.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
          key,
          JSON.stringify(value)
        ])
      }
    })
    return this.settingsGet()
  }

  // ---------- PIN (Configuración → Seguridad) ----------
  // Se guarda como "sal:hash" (scrypt) en la tabla settings, con la clave `pinHash`, que no es parte
  // de Settings: así nunca viaja a la interfaz. Viaja en los respaldos, como el resto de la configuración.

  private pinFails = { count: 0, until: 0 }

  private pinHash(): string | null {
    const row = this.s.get<{ value: string }>("SELECT value FROM settings WHERE key = 'pinHash'")
    try {
      const v = row ? JSON.parse(row.value) : null
      return typeof v === 'string' && /^[0-9a-f]{32}:[0-9a-f]{64}$/.test(v) ? v : null
    } catch {
      return null
    }
  }

  private pinMatches(pin: string): boolean {
    const stored = this.pinHash()
    if (!stored || typeof pin !== 'string' || !/^\d{4}$/.test(pin)) return false
    const [salt, hash] = stored.split(':')
    return timingSafeEqual(scryptSync(pin, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'))
  }

  /** Revisa el PIN. Después de 5 errores seguidos hay que esperar 30 segundos por cada intento. */
  // No tira errores: la espera es una respuesta normal y la interfaz la muestra con una cuenta regresiva.
  pinCheck(pin: string, now = Date.now()): PinCheckResult {
    const wait = () => ({ ok: false, waitSeconds: Math.max(0, Math.ceil((this.pinFails.until - now) / 1000)) })
    if (!this.pinHash()) return { ok: true, waitSeconds: 0 }
    if (this.pinFails.until > now) return wait() // mientras espera, ni se revisa ni cuenta
    if (this.pinMatches(pin)) {
      this.pinFails = { count: 0, until: 0 }
      return { ok: true, waitSeconds: 0 }
    }
    this.pinFails.count++
    if (this.pinFails.count >= 5) this.pinFails.until = now + 30_000
    return wait()
  }

  /** Pone (o cambia) el PIN y lo activa. Si ya había uno, hay que dar el actual. */
  pinSet(pin: string, current?: string): Settings {
    if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw new Error('El PIN tiene que ser de 4 números.')
    if (this.pinHash() && !this.pinCheck(current ?? '').ok) throw new Error('El PIN actual no es correcto.')
    const salt = randomBytes(16)
    const value = `${salt.toString('hex')}:${scryptSync(pin, salt, 32).toString('hex')}`
    this.s.transaction(() => {
      for (const [key, v] of [['pinHash', value], ['pinEnabled', true]] as const) {
        this.s.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(v)])
      }
    })
    return this.settingsGet()
  }

  /** Apaga el PIN (y lo borra). Hay que dar el actual. */
  pinDisable(current: string): Settings {
    if (this.pinHash() && !this.pinCheck(current).ok) throw new Error('El PIN no es correcto.')
    this.pinClear()
    return this.settingsGet()
  }

  /** Borra el PIN sin pedirlo (lo usa "Me olvidé el PIN", después de comprobar el código de activación). */
  pinClear(): void {
    this.s.transaction(() => {
      this.s.run("DELETE FROM settings WHERE key = 'pinHash'")
      this.s.run("INSERT INTO settings (key, value) VALUES ('pinEnabled', 'false') ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    })
    this.pinFails = { count: 0, until: 0 }
  }

  // ---------- listas configurables ----------

  catalogList(kind: CatalogKind, includeInactive = false): CatalogItem[] {
    assertKind(kind)
    const where = includeInactive ? '' : 'WHERE active = 1'
    return this.s.all<Row>(`SELECT * FROM ${kind} ${where} ORDER BY sort, id`).map((r) => {
      const item: CatalogItem = { id: Number(r.id), name: String(r.name), active: !!r.active, sort: Number(r.sort) }
      if (kind === 'vehicles') item.categoryIds = String(r.category_ids ?? '').split(',').filter(Boolean).map(Number)
      if (kind === 'exam_instances') {
        item.description = String(r.description ?? '')
        item.examMode = r.exam_mode === 'practice' ? 'practice' : 'theory_practice'
      }
      if (kind === 'payment_methods') item.methodKinds = parseMethodKinds(r.method_kinds)
      return item
    })
  }

  catalogSave(
    kind: CatalogKind,
    item: { id?: number; name: string; active?: boolean; categoryIds?: number[]; description?: string; examMode?: ExamMode; methodKinds?: MethodKind[] }
  ): CatalogItem {
    assertKind(kind)
    const name = item.name.trim()
    if (!name) throw new Error('El nombre no puede quedar vacío.')
    const dup = this.s.get(`SELECT id FROM ${kind} WHERE lower(name) = lower(?) AND id IS NOT ?`, [name, item.id ?? null])
    if (dup) throw new Error(`Ya existe "${name}".`)
    return this.s.transaction(() => {
      let id = item.id
      if (id) {
        // los pagos guardan el nombre del medio: si se le cambia el nombre, se cambia en todos
        const before = kind === 'payment_methods' ? this.s.get<{ name: string }>('SELECT name FROM payment_methods WHERE id = ?', [id])?.name : undefined
        if (before !== undefined && before !== name) {
          this.s.run('UPDATE payments SET method = ? WHERE method = ?', [name, before])
          this.s.run('UPDATE accounting_entries SET method = ? WHERE method = ?', [name, before])
          this.s.run('UPDATE accounting_entries SET to_method = ? WHERE to_method = ?', [name, before])
        }
        this.s.run(`UPDATE ${kind} SET name = ?, active = ? WHERE id = ?`, [name, item.active === false ? 0 : 1, id])
      } else {
        const max = this.s.get<{ m: number | null }>(`SELECT MAX(sort) AS m FROM ${kind}`)?.m ?? -1
        this.s.run(`INSERT INTO ${kind} (name, active, sort) VALUES (?, ?, ?)`, [name, item.active === false ? 0 : 1, Number(max) + 1])
        id = this.s.lastId()
      }
      if (kind === 'vehicles' && item.categoryIds) {
        this.s.run('UPDATE vehicles SET category_ids = ? WHERE id = ?', [item.categoryIds.join(','), id])
      }
      if (kind === 'exam_instances') {
        if (item.description !== undefined) this.s.run('UPDATE exam_instances SET description = ? WHERE id = ?', [item.description.trim(), id])
        if (item.examMode) this.s.run('UPDATE exam_instances SET exam_mode = ? WHERE id = ?', [item.examMode === 'practice' ? 'practice' : 'theory_practice', id])
      }
      if (kind === 'payment_methods' && item.methodKinds) {
        if (!item.methodKinds.length) throw new Error('Elegí al menos un tipo.')
        if (item.methodKinds.some((k) => !METHOD_KINDS.includes(k))) throw new Error('Tipo de medio de pago desconocido.')
        this.s.run('UPDATE payment_methods SET method_kinds = ? WHERE id = ?', [METHOD_KINDS.filter((k) => item.methodKinds!.includes(k)).join(','), id])
      }
      return this.catalogList(kind, true).find((c) => c.id === id)!
    })
  }

  catalogReorder(kind: CatalogKind, ids: number[]): void {
    assertKind(kind)
    this.s.transaction(() => ids.forEach((id, i) => this.s.run(`UPDATE ${kind} SET sort = ? WHERE id = ?`, [i, id])))
  }

  catalogDelete(kind: CatalogKind, id: number): 'deleted' | 'deactivated' {
    assertKind(kind)
    const name = this.s.get<{ name: string }>(`SELECT name FROM ${kind} WHERE id = ?`, [id])?.name ?? ''
    const used = CATALOG_USAGE[kind].some((u) =>
      this.s.get(`SELECT 1 FROM ${u.table} WHERE ${u.column} = ?${u.where ? ` AND ${u.where}` : ''} LIMIT 1`, [u.byName ? name : id])
    )
    return this.s.transaction(() => {
      if (used) {
        this.s.run(`UPDATE ${kind} SET active = 0 WHERE id = ?`, [id])
        return 'deactivated' as const
      }
      this.s.run(`DELETE FROM ${kind} WHERE id = ?`, [id])
      return 'deleted' as const
    })
  }

  // ---------- alumnos ----------

  private mapStudent(r: Row): Student {
    return {
      ci: String(r.ci),
      fileNumber: String(r.file_number ?? ''),
      firstName: String(r.first_name),
      lastName: String(r.last_name),
      categoryId: r.category_id === null ? null : Number(r.category_id),
      phone: String(r.phone ?? ''),
      email: String(r.email ?? ''),
      notes: String(r.notes ?? ''),
      active: !!r.active,
      createdAt: String(r.created_at)
    }
  }

  studentsList(q: StudentQuery): StudentSummary[] {
    const where: string[] = []
    const params: (string | number)[] = []
    const status = q.status ?? 'active'
    if (status !== 'all') where.push(`s.active = ${status === 'active' ? 1 : 0}`)
    if (q.categoryId) {
      where.push(`(s.category_id = ? OR EXISTS (SELECT 1 FROM class_packages p WHERE p.student_ci = s.ci AND p.category_id = ?)
        OR EXISTS (SELECT 1 FROM lessons l WHERE l.student_ci = s.ci AND l.category_id = ?))`)
      params.push(q.categoryId, q.categoryId, q.categoryId)
    }
    const search = (q.search ?? '').trim()
    if (search) {
      const digits = normalizeCi(search)
      const looksLikeCi = /^[\d.\s-]+$/.test(search)
      if (looksLikeCi) {
        // búsqueda por cédula (con o sin puntos y guion) o por el Nº de las planillas
        where.push("(s.ci LIKE ? OR (s.file_number <> '' AND s.file_number = ?))")
        params.push(`%${digits}%`, search.trim())
      } else {
        // búsqueda por nombre: cada palabra tiene que aparecer en nombre o apellido, sin importar tildes
        this.ensureNormFunction()
        const terms = search
          .toLowerCase()
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .split(/\s+/)
          .filter(Boolean)
        for (const t of terms) {
          where.push(`(norm(s.first_name) || ' ' || norm(s.last_name)) LIKE ?`)
          params.push(`%${t}%`)
        }
      }
    }
    const sql = `
      SELECT s.*, c.name AS category_name,
        (SELECT COUNT(*) FROM lessons l WHERE l.student_ci = s.ci) AS lessons_done,
        (SELECT COALESCE(SUM(quantity), 0) FROM class_packages p WHERE p.student_ci = s.ci) AS contracted,
        (SELECT l.date FROM lessons l WHERE l.student_ci = s.ci ORDER BY l.date DESC, l.number DESC LIMIT 1) AS last_date,
        (SELECT t.name FROM lessons l LEFT JOIN class_types t ON t.id = l.class_type_id WHERE l.student_ci = s.ci ORDER BY l.date DESC, l.number DESC LIMIT 1) AS last_type,
        (SELECT COUNT(*) FROM lessons l WHERE l.student_ci = s.ci AND NOT EXISTS (SELECT 1 FROM sends x WHERE x.lesson_id = l.id)) AS pending,
        (SELECT MAX(x.sent_at) FROM sends x JOIN lessons l ON l.id = x.lesson_id WHERE l.student_ci = s.ci) AS last_send,
        (SELECT COALESCE(SUM(price), 0) FROM class_packages p WHERE p.student_ci = s.ci) AS charged,
        (SELECT COALESCE(SUM(COALESCE(base_amount, amount)), 0) FROM payments y WHERE y.student_ci = s.ci) AS paid,
        (SELECT COUNT(*) FROM appointments a WHERE a.student_ci = s.ci AND a.status = 'no_show') AS no_shows
      FROM students s LEFT JOIN categories c ON c.id = s.category_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY s.active DESC, last_date IS NULL, last_date DESC, s.last_name, s.first_name`
    const courses = this.coursesByStudent()
    const permits = this.permitsByStudent()
    return this.s.all<Row>(sql, params).map((r) => ({
      ...this.mapStudent(r),
      categoryName: (r.category_name as string) ?? null,
      courses: courses.get(String(r.ci)) ?? [],
      charged: Number(r.charged),
      paid: Number(r.paid),
      permitExpires: (permits.get(String(r.ci)) ?? []).map((p) => p.expires).sort()[0] ?? null,
      lessonsDone: Number(r.lessons_done),
      classesContracted: Number(r.contracted),
      lastLessonDate: (r.last_date as string) ?? null,
      lastLessonType: (r.last_type as string) ?? null,
      pendingSend: Number(r.pending) > 0,
      lastSendAt: (r.last_send as string) ?? null,
      noShows: Number(r.no_shows ?? 0)
    }))
  }

  private normReady = false
  /** Llamar después de restaurar un respaldo (la conexión es nueva). */
  onDbReplaced(): void {
    this.normReady = false
  }
  /** Función SQL para buscar sin importar tildes ni mayúsculas. */
  private ensureNormFunction(): void {
    if (this.normReady) return
    this.s.db.create_function('norm', (v: unknown) =>
      String(v ?? '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
    )
    this.normReady = true
  }

  /** Cursos (clases contratadas y hechas por categoría) de todos los alumnos, o de uno. */
  private coursesByStudent(onlyCi?: string): Map<string, Course[]> {
    const filter = onlyCi ? 'WHERE x.student_ci = ?' : ''
    const params = onlyCi ? [onlyCi] : []
    // las faltas que "descuentan clase" cuentan como una clase usada (done) y se informan aparte (missed)
    const rows = this.s.all<{ ci: string; cat: number | null; name: string | null; sort: number | null; contracted: number; done: number; missed: number }>(
      `SELECT x.student_ci AS ci, x.category_id AS cat, c.name AS name, c.sort AS sort,
              SUM(x.contracted) AS contracted, SUM(x.done) AS done, SUM(x.missed) AS missed
       FROM (
         SELECT student_ci, category_id, quantity AS contracted, 0 AS done, 0 AS missed FROM class_packages
         UNION ALL
         SELECT student_ci, category_id, 0, 1, 0 FROM lessons
         UNION ALL
         SELECT student_ci, category_id, 0, 1, 1 FROM appointments WHERE status = 'no_show' AND no_show_charged = 1
       ) x LEFT JOIN categories c ON c.id = x.category_id
       ${filter}
       GROUP BY x.student_ci, x.category_id
       ORDER BY c.sort, c.id`,
      params
    )
    const map = new Map<string, Course[]>()
    for (const r of rows) {
      const list = map.get(r.ci) ?? []
      list.push({
        categoryId: r.cat === null ? 0 : Number(r.cat),
        categoryName: r.name ?? 'Sin categoría',
        contracted: Number(r.contracted),
        done: Number(r.done),
        missed: Number(r.missed)
      })
      map.set(r.ci, list)
    }
    return map
  }

  studentGet(ciRaw: string): StudentDetail | null {
    const ci = normalizeCi(ciRaw)
    const r = this.s.get<Row>(
      'SELECT s.*, c.name AS category_name FROM students s LEFT JOIN categories c ON c.id = s.category_id WHERE s.ci = ?',
      [ci]
    )
    if (!r) return null
    const packages: ClassPackage[] = this.s
      .all<Row>('SELECT p.*, c.name AS category_name FROM class_packages p LEFT JOIN categories c ON c.id = p.category_id WHERE p.student_ci = ? ORDER BY p.date, p.id', [ci])
      .map((p) => ({
        id: Number(p.id),
        categoryId: p.category_id === null ? null : Number(p.category_id),
        categoryName: (p.category_name as string) ?? null,
        quantity: Number(p.quantity),
        date: String(p.date),
        note: String(p.note ?? ''),
        price: p.price === null || p.price === undefined ? null : Number(p.price),
        packageName: (p.package_name as string) || null
      }))
    const lessonIds = this.s.all<{ id: number }>('SELECT id FROM lessons WHERE student_ci = ? ORDER BY number, date, id', [ci])
    return {
      student: this.mapStudent(r),
      categoryName: (r.category_name as string) ?? null,
      packages,
      courses: this.coursesByStudent(ci).get(ci) ?? [],
      classesContracted: packages.reduce((a, p) => a + p.quantity, 0),
      lessons: lessonIds.map((l) => this.lessonGet(Number(l.id))!),
      noShows: Number(this.s.get<{ n: number }>("SELECT COUNT(*) AS n FROM appointments WHERE student_ci = ? AND status = 'no_show'", [ci])?.n ?? 0)
    }
  }

  studentSave(input: StudentInput & { initialPrice?: number | null; initialPackageName?: string | null; certDate?: string | null }, originalCi?: string): Student {
    const ci = normalizeCi(input.ci)
    const ciError = validateCi(input.ci)
    if (ciError) throw new Error(ciError)
    if (!input.firstName.trim() || !input.lastName.trim()) throw new Error('Nombre y apellido son obligatorios.')
    if (/\d/.test(input.firstName + input.lastName)) throw new Error('El nombre y el apellido no pueden tener números.')
    const phoneError = validatePhone(input.phone, this.settingsGet().countryCode)
    if (phoneError) throw new Error(`Celular: ${phoneError}`)
    const orig = originalCi ? normalizeCi(originalCi) : undefined
    if (ci !== orig && this.s.get('SELECT 1 FROM students WHERE ci = ?', [ci])) {
      throw new Error('Ya hay un alumno con esa cédula.')
    }
    const fileNumber = input.fileNumber === undefined ? undefined : input.fileNumber.trim().slice(0, 20)
    if (fileNumber) {
      const other = this.s.get<Row>('SELECT first_name, last_name FROM students WHERE file_number = ? AND ci IS NOT ?', [fileNumber, orig ?? null])
      if (other) throw new Error(`El Nº ${fileNumber} ya es de ${other.first_name} ${other.last_name}.`)
    }
    const t = now()
    const values = [
      ci,
      input.firstName.trim(),
      input.lastName.trim(),
      input.categoryId,
      input.phone.trim(),
      input.email.trim(),
      input.notes.trim(),
      input.active ? 1 : 0
    ]
    this.s.transaction(() => {
      if (orig) {
        this.s.run(
          `UPDATE students SET ci = ?, first_name = ?, last_name = ?, category_id = ?, phone = ?, email = ?, notes = ?, active = ?, updated_at = ? WHERE ci = ?`,
          [...values, t, orig]
        )
        if (fileNumber !== undefined) this.s.run('UPDATE students SET file_number = ? WHERE ci = ?', [fileNumber, ci])
      } else {
        this.s.run(
          `INSERT INTO students (ci, first_name, last_name, category_id, phone, email, notes, active, created_at, updated_at, file_number) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          [...values, t, t, fileNumber ?? '']
        )
        const initial = Math.max(0, Math.floor(input.initialClasses ?? 0))
        if (initial > 0) {
          this.s.run('INSERT INTO class_packages (student_ci, category_id, quantity, date, note, price, package_name) VALUES (?, ?, ?, ?, ?, ?, ?)', [
            ci,
            input.categoryId,
            initial,
            t.slice(0, 10),
            'Contratación inicial',
            input.initialPrice && input.initialPrice > 0 ? input.initialPrice : null,
            input.initialPackageName?.trim() || null
          ])
        }
        if (input.certDate && input.categoryId) {
          this.s.run('INSERT INTO permits (student_ci, category_id, cert_date) VALUES (?, ?, ?)', [ci, input.categoryId, input.certDate])
        }
      }
    })
    return this.studentGet(ci)!.student
  }

  studentDelete(ci: string): void {
    this.s.transaction(() => this.s.run('DELETE FROM students WHERE ci = ?', [normalizeCi(ci)]))
  }

  packageAdd(ci: string, categoryId: number, quantity: number, note: string, price: number | null = null, packageName: string | null = null): void {
    const q = Math.floor(quantity)
    if (!q) throw new Error('La cantidad no puede ser 0.')
    if (!categoryId) throw new Error('Elegí la categoría.')
    this.s.transaction(() =>
      this.s.run('INSERT INTO class_packages (student_ci, category_id, quantity, date, note, price, package_name) VALUES (?, ?, ?, ?, ?, ?, ?)', [
        normalizeCi(ci),
        categoryId,
        q,
        now().slice(0, 10),
        note.trim(),
        price !== null && price > 0 ? price : null,
        packageName?.trim() || null
      ])
    )
  }

  packageDelete(id: number): void {
    this.s.transaction(() => this.s.run('DELETE FROM class_packages WHERE id = ?', [id]))
  }

  // ---------- clases ----------

  lessonGet(id: number): Lesson | null {
    const r = this.s.get<Row>(
      `SELECT l.*, t.name AS type_name, i.name AS instructor_name, c.name AS category_name FROM lessons l
       LEFT JOIN categories c ON c.id = l.category_id
       LEFT JOIN class_types t ON t.id = l.class_type_id
       LEFT JOIN instructors i ON i.id = l.instructor_id WHERE l.id = ?`,
      [id]
    )
    if (!r) return null
    const scores = this.s
      .all<Row>('SELECT item_id, score FROM lesson_scores WHERE lesson_id = ?', [id])
      .map((x) => ({ itemId: Number(x.item_id), score: x.score === null ? null : Number(x.score) }))
    const sends: Send[] = this.s
      .all<Row>('SELECT id, lesson_id, channel, sent_at FROM sends WHERE lesson_id = ? ORDER BY sent_at', [id])
      .map((x) => ({ id: Number(x.id), lessonId: Number(x.lesson_id), channel: String(x.channel), sentAt: String(x.sent_at) }))
    return {
      id: Number(r.id),
      studentCi: String(r.student_ci),
      number: Number(r.number),
      date: String(r.date),
      categoryId: r.category_id === null ? null : Number(r.category_id),
      categoryName: (r.category_name as string) ?? null,
      classTypeId: r.class_type_id === null ? null : Number(r.class_type_id),
      classTypeName: (r.type_name as string) ?? null,
      instructorId: r.instructor_id === null ? null : Number(r.instructor_id),
      instructorName: (r.instructor_name as string) ?? null,
      hours: Number(r.hours),
      comment: String(r.comment ?? ''),
      scores,
      sends
    }
  }

  lessonSave(input: LessonInput): number {
    const ci = normalizeCi(input.studentCi)
    if (!this.s.get('SELECT 1 FROM students WHERE ci = ?', [ci])) throw new Error('El alumno no existe.')
    if (!input.date) throw new Error('Falta la fecha.')
    if (!input.categoryId) throw new Error('Elegí la categoría (auto, moto…).')
    if (!Number.isInteger(input.number) || input.number < 1) throw new Error('El número de clase tiene que ser un entero mayor a 0.')
    if (!(input.hours > 0) || input.hours > 12) throw new Error('Las horas tienen que estar entre 0 y 12.')
    const settings = this.settingsGet()
    for (const sc of input.scores) {
      if (sc.score !== null && (sc.score < settings.scoreMin || sc.score > settings.scoreMax)) {
        throw new Error(`Hay una nota fuera de la escala (${settings.scoreMin} a ${settings.scoreMax}).`)
      }
    }
    const t = now()
    return this.s.transaction(() => {
      let id = input.id
      const vals = [ci, input.number, input.date, input.categoryId, input.classTypeId, input.instructorId, input.hours, input.comment.trim()]
      if (id) {
        this.s.run(
          'UPDATE lessons SET student_ci = ?, number = ?, date = ?, category_id = ?, class_type_id = ?, instructor_id = ?, hours = ?, comment = ?, updated_at = ? WHERE id = ?',
          [...vals, t, id]
        )
        this.s.run('DELETE FROM lesson_scores WHERE lesson_id = ?', [id])
      } else {
        this.s.run(
          'INSERT INTO lessons (student_ci, number, date, category_id, class_type_id, instructor_id, hours, comment, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
          [...vals, t, t]
        )
        id = this.s.lastId()
      }
      for (const sc of input.scores) {
        this.s.run('INSERT INTO lesson_scores (lesson_id, item_id, score) VALUES (?, ?, ?)', [id, sc.itemId, sc.score])
      }
      return id
    })
  }

  lessonDelete(id: number): void {
    this.s.transaction(() => this.s.run('DELETE FROM lessons WHERE id = ?', [id]))
  }

  // ---------- plantillas y mensajes ----------

  templatesList(kind: TemplateKind = 'lesson'): Template[] {
    return this.s
      .all<Row>('SELECT * FROM templates WHERE kind = ? ORDER BY is_default DESC, name', [kind])
      .map((r) => ({
        id: Number(r.id),
        kind: String(r.kind) as TemplateKind,
        name: String(r.name),
        body: String(r.body),
        isDefault: !!r.is_default,
        builtin: !!r.builtin
      }))
  }

  /** Vuelve una plantilla de fábrica a su nombre y texto originales. */
  templateReset(id: number): Template {
    const row = this.s.get<{ kind: string; builtin: number }>('SELECT kind, builtin FROM templates WHERE id = ?', [id])
    if (!row) throw new Error('La plantilla no existe.')
    if (!row.builtin) throw new Error('Solo se pueden restablecer las plantillas que vienen con la app.')
    const kind = row.kind as TemplateKind
    const factory = FACTORY_TEMPLATES[kind]
    this.s.transaction(() => this.s.run('UPDATE templates SET name = ?, body = ? WHERE id = ?', [factory.name, factory.body, id]))
    return this.templatesList(kind).find((t) => t.id === id)!
  }

  templateSave(t: { id?: number; kind: TemplateKind; name: string; body: string; isDefault: boolean }): Template {
    if (!t.name.trim()) throw new Error('La plantilla necesita un nombre.')
    if (!t.body.trim()) throw new Error('La plantilla está vacía.')
    const id = this.s.transaction(() => {
      if (t.isDefault) this.s.run('UPDATE templates SET is_default = 0 WHERE kind = ?', [t.kind])
      if (t.id) {
        this.s.run('UPDATE templates SET name = ?, body = ?, is_default = ? WHERE id = ?', [t.name.trim(), t.body, t.isDefault ? 1 : 0, t.id])
        return t.id
      }
      this.s.run('INSERT INTO templates (name, body, is_default, kind) VALUES (?, ?, ?, ?)', [t.name.trim(), t.body, t.isDefault ? 1 : 0, t.kind])
      return this.s.lastId()
    })
    this.ensureDefaultTemplate(t.kind)
    return this.templatesList(t.kind).find((x) => x.id === id)!
  }

  templateDelete(id: number): void {
    const row = this.s.get<{ kind: string; builtin: number }>('SELECT kind, builtin FROM templates WHERE id = ?', [id])
    if (!row) return
    if (row.builtin) throw new Error('Esta plantilla viene con la app: no se puede borrar, pero se puede restablecer.')
    const kind = row.kind as TemplateKind
    if (this.templatesList(kind).length <= 1) throw new Error('Tiene que quedar al menos una plantilla de este tipo.')
    this.s.transaction(() => this.s.run('DELETE FROM templates WHERE id = ?', [id]))
    this.ensureDefaultTemplate(kind)
  }

  private ensureDefaultTemplate(kind: TemplateKind): void {
    if (!this.s.get('SELECT 1 FROM templates WHERE is_default = 1 AND kind = ?', [kind])) {
      this.s.transaction(() =>
        this.s.run('UPDATE templates SET is_default = 1 WHERE id = (SELECT MIN(id) FROM templates WHERE kind = ?)', [kind])
      )
    }
  }

  messageBuild(lessonId: number, templateId?: number): string {
    const lesson = this.lessonGet(lessonId)
    if (!lesson) throw new Error('La clase no existe.')
    const detail = this.studentGet(lesson.studentCi)!
    const settings = this.settingsGet()
    const templates = this.templatesList('lesson')
    const template = templates.find((t) => t.id === templateId) ?? templates.find((t) => t.isDefault) ?? templates[0]
    const items = this.catalogList('eval_items', true)

    // clases anteriores a esta, de la más reciente a la más vieja
    const sameCourse = detail.lessons.filter((l) => l.categoryId === lesson.categoryId)
    const earlier = sameCourse
      .filter((l) => l.id !== lesson.id && (l.number < lesson.number || (l.number === lesson.number && l.date < lesson.date)))
      .sort((a, b) => b.number - a.number || b.date.localeCompare(a.date))

    const scores: ScoreLine[] = items
      .filter((it) => lesson.scores.some((s) => s.itemId === it.id))
      .map((it) => {
        const score = lesson.scores.find((s) => s.itemId === it.id)!.score
        let previous: number | null = null
        for (const l of earlier) {
          const p = l.scores.find((s) => s.itemId === it.id)
          if (p && p.score !== null) {
            previous = p.score
            break
          }
        }
        return { item: it.name, score, previous }
      })

    const lessonsDone = sameCourse.filter((l) => l.number <= lesson.number).length
    const course = detail.courses.find((c) => c.categoryId === (lesson.categoryId ?? 0))
    const ctx = buildContext({
      firstName: detail.student.firstName,
      lastName: detail.student.lastName,
      number: lesson.number,
      date: lesson.date,
      classType: lesson.classTypeName ?? '',
      category: lesson.categoryName ?? '',
      instructor: lesson.instructorName ?? '',
      hours: lesson.hours,
      // apagado: el comentario es de uso interno y no va en el mensaje
      comment: settings.shareInstructorComment ? lesson.comment : '',
      lessonsDone,
      classesContracted: course?.contracted ?? detail.classesContracted,
      scoreMax: settings.scoreMax,
      academy: settings.academyName,
      scores
    })
    return renderTemplate(template?.body ?? '', ctx)
  }

  markSent(lessonId: number, channel: string, body = ''): void {
    this.s.transaction(() =>
      this.s.run('INSERT INTO sends (lesson_id, channel, body, sent_at) VALUES (?, ?, ?, ?)', [lessonId, channel, body, now()])
    )
  }

  pendingSends(): PendingSend[] {
    return this.s
      .all<Row>(
        `SELECT l.id, l.student_ci, l.number, l.date, s.first_name, s.last_name, s.phone, t.name AS type_name, i.name AS instructor_name, c.name AS category_name
         FROM lessons l JOIN students s ON s.ci = l.student_ci
         LEFT JOIN categories c ON c.id = l.category_id
         LEFT JOIN class_types t ON t.id = l.class_type_id
         LEFT JOIN instructors i ON i.id = l.instructor_id
         WHERE NOT EXISTS (SELECT 1 FROM sends x WHERE x.lesson_id = l.id)
         ORDER BY l.date DESC, l.id DESC`
      )
      .map((r) => ({
        lessonId: Number(r.id),
        studentCi: String(r.student_ci),
        studentName: `${r.first_name} ${r.last_name}`,
        number: Number(r.number),
        date: String(r.date),
        categoryName: (r.category_name as string) ?? null,
        classTypeName: (r.type_name as string) ?? null,
        instructorName: (r.instructor_name as string) ?? null,
        hasPhone: String(r.phone ?? '').trim() !== ''
      }))
  }

  // ---------- agenda ----------

  private mapAppointment(r: Row): Appointment {
    return {
      id: Number(r.id),
      kind: (String(r.kind ?? 'class') as Appointment['kind']) || 'class',
      examMode: (r.exam_mode as Appointment['examMode']) ?? null,
      examInstanceId: r.exam_instance_id == null ? null : Number(r.exam_instance_id),
      examInstanceName: (r.instance_name as string) ?? null,
      examInstanceDescription: (r.instance_description as string) ?? null,
      studentCi: String(r.student_ci),
      studentName: `${r.first_name} ${r.last_name}`,
      studentPhone: String(r.phone ?? ''),
      date: String(r.date),
      start: String(r.start),
      duration: Number(r.duration),
      categoryId: r.category_id === null ? null : Number(r.category_id),
      categoryName: (r.category_name as string) ?? null,
      instructorId: r.instructor_id === null ? null : Number(r.instructor_id),
      instructorName: (r.instructor_name as string) ?? null,
      vehicleId: r.vehicle_id === null ? null : Number(r.vehicle_id),
      vehicleName: (r.vehicle_name as string) ?? null,
      classTypeId: r.class_type_id === null ? null : Number(r.class_type_id),
      classTypeName: (r.type_name as string) ?? null,
      notes: String(r.notes ?? ''),
      status: String(r.status) as AppointmentStatus,
      lessonId: r.lesson_id === null ? null : Number(r.lesson_id),
      confirmationSentAt: (r.confirmation_at as string) ?? null,
      reminderSentAt: (r.reminder_at as string) ?? null,
      examResult: (r.exam_result as Appointment['examResult']) ?? null,
      examFailedPart: (r.exam_failed_part as Appointment['examFailedPart']) ?? null,
      congratsSentAt: (r.congrats_at as string) ?? null,
      noShowCharged: !!r.no_show_charged
    }
  }

  private static APPT_SELECT = `
    SELECT a.*, s.first_name, s.last_name, s.phone, i.name AS instructor_name, v.name AS vehicle_name, t.name AS type_name, c.name AS category_name, x.name AS instance_name, x.description AS instance_description,
      (SELECT MAX(sent_at) FROM appointment_messages m WHERE m.appointment_id = a.id AND m.kind = 'appointment') AS confirmation_at,
      (SELECT MAX(sent_at) FROM appointment_messages m WHERE m.appointment_id = a.id AND m.kind = 'reminder') AS reminder_at,
      (SELECT MAX(sent_at) FROM student_messages sm WHERE sm.student_ci = a.student_ci AND sm.kind = 'exam_passed' AND sm.ref = CAST(a.id AS TEXT)) AS congrats_at
    FROM appointments a
    JOIN students s ON s.ci = a.student_ci
    LEFT JOIN instructors i ON i.id = a.instructor_id
    LEFT JOIN vehicles v ON v.id = a.vehicle_id
    LEFT JOIN class_types t ON t.id = a.class_type_id
    LEFT JOIN categories c ON c.id = a.category_id
    LEFT JOIN exam_instances x ON x.id = a.exam_instance_id`

  appointmentsList(q: { from: string; to: string; studentCi?: string; includeCancelled?: boolean }): Appointment[] {
    const where = ['a.date >= ?', 'a.date <= ?']
    const params: (string | number)[] = [q.from, q.to]
    if (q.studentCi) {
      where.push('a.student_ci = ?')
      params.push(normalizeCi(q.studentCi))
    }
    if (!q.includeCancelled) where.push("a.status != 'cancelled'")
    return this.s.all<Row>(`${Repo.APPT_SELECT} WHERE ${where.join(' AND ')} ORDER BY a.date, a.start`, params).map((r) => this.mapAppointment(r))
  }

  appointmentGet(id: number): Appointment | null {
    const r = this.s.get<Row>(`${Repo.APPT_SELECT} WHERE a.id = ?`, [id])
    return r ? this.mapAppointment(r) : null
  }

  /** Cantidad de turnos activos por día en un rango (para los puntos del calendario). */
  appointmentCounts(from: string, to: string): Record<string, number> {
    const rows = this.s.all<{ date: string; n: number }>(
      "SELECT date, COUNT(*) AS n FROM appointments WHERE date >= ? AND date <= ? AND status != 'cancelled' GROUP BY date",
      [from, to]
    )
    return Object.fromEntries(rows.map((r) => [r.date, Number(r.n)]))
  }

  appointmentSave(input: AppointmentInput): Appointment {
    const ci = this.checkAppointment(input)
    const id = this.s.transaction(() => this.writeAppointment(input, ci))
    return this.appointmentGet(id)!
  }

  /**
   * Turno que se repite (ej. todos los martes a las 18 por 5 semanas): crea uno por fecha, todos
   * o ninguno. Si alguna fecha choca con otro turno, no se crea nada y el error dice cuál.
   */
  appointmentSaveSeries(input: AppointmentInput, dates: string[]): Appointment[] {
    if (input.id) throw new Error('Una serie solo se puede crear, no editar.')
    const list = [...new Set(dates)].sort()
    if (!list.length) throw new Error('Elegí al menos una fecha.')
    if (list.length > 60) throw new Error('Son demasiadas fechas de una vez (máximo 60).')
    let ci = ''
    for (const date of list) {
      try {
        ci = this.checkAppointment({ ...input, date })
      } catch (e) {
        throw new Error(`El ${dayLabel(date)}: ${(e as Error).message}`)
      }
    }
    const ids = this.s.transaction(() => list.map((date) => this.writeAppointment({ ...input, date }, ci)))
    return ids.map((id) => this.appointmentGet(id)!)
  }

  // ---------- disponibilidad de instructores ----------

  private mapAbsence(r: Row): InstructorAbsence {
    let weekdays: number[] | null = null
    try {
      const w = r.weekdays ? JSON.parse(String(r.weekdays)) : null
      weekdays = Array.isArray(w) && w.length ? w.map(Number) : null
    } catch {
      weekdays = null
    }
    return {
      id: Number(r.id),
      instructorId: Number(r.instructor_id),
      instructorName: String(r.instructor_name ?? ''),
      from: String(r.date_from),
      to: r.date_to ? String(r.date_to) : null,
      weekdays,
      start: r.start ? String(r.start) : null,
      end: r.end ? String(r.end) : null,
      reason: String(r.reason ?? '')
    }
  }

  /** Ausencias que tocan ese rango de fechas (sin rango: todas las que no terminaron antes de hoy). */
  absencesList(range?: { from: string; to: string }): InstructorAbsence[] {
    const from = range?.from ?? dateToIso(new Date())
    const to = range?.to ?? '9999-12-31'
    return this.s
      .all<Row>(
        `SELECT x.*, i.name AS instructor_name FROM instructor_absences x JOIN instructors i ON i.id = x.instructor_id
         WHERE x.date_from <= ? AND (x.date_to IS NULL OR x.date_to >= ?) ORDER BY x.date_from, i.sort, i.id`,
        [to, from]
      )
      .map((r) => this.mapAbsence(r))
  }

  absenceSave(input: InstructorAbsenceInput): InstructorAbsence {
    if (!this.s.get('SELECT 1 FROM instructors WHERE id = ?', [input.instructorId])) throw new Error('Elegí el instructor.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.from)) throw new Error('Falta la fecha de inicio.')
    if (input.to !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(input.to) || input.to < input.from)) throw new Error('La fecha de fin tiene que ser igual o posterior a la de inicio.')
    const weekdays = input.weekdays?.length ? [...new Set(input.weekdays.map(Number))].filter((d) => d >= 0 && d <= 6).sort() : null
    if (!weekdays && input.to === null) throw new Error('Falta hasta cuándo.')
    const hasHours = !!input.start || !!input.end
    if (hasHours && (!/^\d{2}:\d{2}$/.test(input.start ?? '') || !/^\d{2}:\d{2}$/.test(input.end ?? '') || toMinutes(input.end!) <= toMinutes(input.start!)))
      throw new Error('La hora de fin tiene que ser después de la de inicio.')
    const vals = [input.instructorId, input.from, input.to, weekdays ? JSON.stringify(weekdays) : null, hasHours ? input.start : null, hasHours ? input.end : null, input.reason.trim()]
    const id = this.s.transaction(() => {
      if (input.id) {
        this.s.run('UPDATE instructor_absences SET instructor_id = ?, date_from = ?, date_to = ?, weekdays = ?, start = ?, end = ?, reason = ? WHERE id = ?', [...vals, input.id])
        return input.id
      }
      this.s.run('INSERT INTO instructor_absences (instructor_id, date_from, date_to, weekdays, start, end, reason, created_at) VALUES (?,?,?,?,?,?,?,?)', [...vals, now()])
      return this.s.lastId()
    })
    return this.absencesList({ from: '0000-01-01', to: '9999-12-31' }).find((a) => a.id === id)!
  }

  absenceDelete(id: number): void {
    this.s.transaction(() => this.s.run('DELETE FROM instructor_absences WHERE id = ?', [id]))
  }

  /**
   * Todo lo pendiente para la pantalla "Pendientes". `nowMin` = minutos desde medianoche (lo de
   * hoy que ya empezó no necesita recordatorio ni confirmación). Respeta los módulos apagados.
   */
  todoList(today = dateToIso(new Date()), nowMin = new Date().getHours() * 60 + new Date().getMinutes()): TodoList {
    const settings = this.settingsGet()
    const on = (m: keyof typeof settings.modules) => settings.modules[m] !== false
    const started = (a: Appointment) => a.date < today || (a.date === today && toMinutes(a.start) <= nowMin)
    const agenda = on('agenda')
    const upcoming = agenda ? this.appointmentsList({ from: today, to: addDays(today, 730) }).filter((a) => a.status === 'scheduled') : []
    const reschedule = agenda ? this.appointmentsInAbsences(today, nowMin) : []
    const rescheduleIds = new Set(reschedule.map((r) => r.appointment.id))
    const nextDay = nextOpenDay(today, settings.workingHours)
    const reminders = upcoming.filter((a) => (a.date === today || a.date === nextDay) && !started(a) && !a.reminderSentAt && !!a.studentPhone && !rescheduleIds.has(a.id))
    const reminderIds = new Set(reminders.map((a) => a.id))
    const confirmations = upcoming.filter(
      (a) =>
        a.date <= addDays(today, CONFIRM_AHEAD_DAYS) &&
        !started(a) &&
        !a.confirmationSentAt &&
        !!a.studentPhone &&
        !reminderIds.has(a.id) &&
        !rescheduleIds.has(a.id)
    )
    const recentExams = agenda ? this.appointmentsList({ from: addDays(today, -180), to: today }).filter((a) => a.kind === 'exam') : []
    const examResults = recentExams.filter((a) => a.status === 'scheduled' && !a.examResult && started(a))
    const congrats = recentExams.filter(
      (a) => a.examResult === 'passed' && !a.congratsSentAt && !!a.studentPhone && a.date >= addDays(today, -CONGRATS_WITHIN_DAYS)
    )
    const debtLimit = addDays(today, -DEBT_REMIND_EVERY_DAYS)
    return {
      reschedule,
      examResults,
      reminders,
      permits: on('permits') ? this.permitAlerts(today).filter((p) => !p.lastNoticeAt || p.daysLeft < 0) : [],
      lessonSends: on('sends') ? this.pendingSends() : [],
      confirmations,
      congrats,
      debts: on('payments') ? this.debts().filter((d) => d.balance > 0 && (!d.lastNoticeAt || d.lastNoticeAt.slice(0, 10) <= debtLimit)) : [],
      waiting: agenda ? studentsWithoutNextClass(this.studentsList({ status: 'active' }), upcoming, today) : []
    }
  }

  /**
   * Clases agendadas (de hoy en adelante) que caen en una ausencia de su instructor: hay que
   * reagendarlas o pasarlas a otro instructor. Para el panel "Clases para reagendar" de la Agenda.
   */
  appointmentsInAbsences(
    today = dateToIso(new Date()),
    nowMin = new Date().getHours() * 60 + new Date().getMinutes()
  ): { appointment: Appointment; absence: InstructorAbsence }[] {
    const absences = this.absencesList({ from: today, to: '9999-12-31' })
    if (!absences.length) return []
    const horizon = addDays(today, 366)
    const last = absences.reduce((m, a) => {
      const end = a.to === null || a.to > horizon ? horizon : a.to
      return end > m ? end : m
    }, today)
    return this.appointmentsList({ from: today, to: last }).flatMap((a) => {
      // las de hoy que ya empezaron no se pueden reagendar
      if (a.status !== 'scheduled' || (a.date === today && toMinutes(a.start) <= nowMin)) return []
      const absence = absenceAt(absences, a.instructorId, a.date, a.start, a.duration)
      return absence ? [{ appointment: a, absence }] : []
    })
  }

  /** Turnos agendados que quedan dentro de una ausencia (para avisar y reasignarlos). */
  absenceClashes(input: InstructorAbsenceInput, today = dateToIso(new Date())): Appointment[] {
    const from = input.from < today ? today : input.from
    const to = input.to ?? addDays(from, 366)
    if (to < from) return []
    const probe: InstructorAbsence = { ...input, id: input.id ?? 0, instructorName: '', weekdays: input.weekdays?.length ? input.weekdays : null }
    return this.appointmentsList({ from, to }).filter(
      (a) => a.status === 'scheduled' && a.instructorId === input.instructorId && !!absenceAt([probe], a.instructorId, a.date, a.start, a.duration)
    )
  }

  /** Valida un turno (alumno, fecha, hora, duración y que el horario esté libre); devuelve la cédula normalizada. */
  private checkAppointment(input: AppointmentInput): string {
    const ci = normalizeCi(input.studentCi)
    if (!this.s.get('SELECT 1 FROM students WHERE ci = ?', [ci])) throw new Error('Elegí un alumno.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('Falta la fecha.')
    if (!/^\d{2}:\d{2}$/.test(input.start)) throw new Error('Falta la hora.')
    if (!(input.duration >= 15) || input.duration > 480) throw new Error('La duración tiene que estar entre 15 minutos y 8 horas.')
    if (toMinutes(input.start) + input.duration > 24 * 60) throw new Error('El turno no puede pasar de la medianoche.')
    const sameDay = this.appointmentsList({ from: input.date, to: input.date })
    const msgs = conflictMessages(findConflicts(sameDay, { ...input, studentCi: ci }))
    if (msgs.length) throw new Error(msgs.join(' '))
    const away = absenceAt(this.absencesList({ from: input.date, to: input.date }), input.instructorId, input.date, input.start, input.duration)
    if (away) throw new Error(absenceMessage(away))
    return ci
  }

  /** Inserta o actualiza el turno (sin validar ni abrir transacción: eso lo hace quien llama). */
  private writeAppointment(input: AppointmentInput, ci: string): number {
    const t = now()
    const kind = input.kind === 'exam' ? 'exam' : 'class'
    // la instancia (primera vez, repite práctico…) decide qué rinde
    const instance = kind === 'exam' && input.examInstanceId ? this.catalogList('exam_instances', true).find((x) => x.id === input.examInstanceId) : undefined
    if (kind === 'exam' && input.examInstanceId && !instance) throw new Error('Esa instancia de prueba ya no existe.')
    const examMode = kind === 'exam' ? (instance?.examMode ?? (input.examMode === 'theory_practice' ? 'theory_practice' : 'practice')) : null
    // sin definir = se deja la que tenía (los cambios rápidos, como mover el turno, no la mandan)
    const instanceId = kind === 'exam' ? input.examInstanceId : null
    const vals = [ci, input.date, input.start, Math.round(input.duration), input.categoryId, input.instructorId, input.vehicleId, input.classTypeId, input.notes.trim(), kind, examMode]
    if (input.id) {
      this.s.run(
        'UPDATE appointments SET student_ci = ?, date = ?, start = ?, duration = ?, category_id = ?, instructor_id = ?, vehicle_id = ?, class_type_id = ?, notes = ?, kind = ?, exam_mode = ?, updated_at = ? WHERE id = ?',
        [...vals, t, input.id]
      )
      if (instanceId !== undefined) this.s.run('UPDATE appointments SET exam_instance_id = ? WHERE id = ?', [instanceId, input.id])
      return input.id
    }
    this.s.run(
      'INSERT INTO appointments (student_ci, date, start, duration, category_id, instructor_id, vehicle_id, class_type_id, notes, kind, exam_mode, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [...vals, t, t]
    )
    const id = this.s.lastId()
    if (instanceId) this.s.run('UPDATE appointments SET exam_instance_id = ? WHERE id = ?', [instanceId, id])
    return id
  }

  appointmentSetStatus(id: number, status: AppointmentStatus, lessonId?: number | null): void {
    if (!['scheduled', 'done', 'cancelled'].includes(status)) throw new Error('Estado inválido.') // la falta va por appointmentMarkNoShow
    const current = this.appointmentGet(id)
    if (!current) throw new Error('El turno no existe.')
    if (status === 'scheduled' && current.status === 'cancelled') {
      // al reactivar, el horario tiene que seguir libre
      const msgs = conflictMessages(findConflicts(this.appointmentsList({ from: current.date, to: current.date }), current))
      if (msgs.length) throw new Error(msgs.join(' '))
    }
    // si deja de ser una falta (ej. "Quitar la falta"), ya no descuenta clase
    this.s.transaction(() =>
      this.s.run('UPDATE appointments SET status = ?, lesson_id = COALESCE(?, lesson_id), no_show_charged = 0, updated_at = ? WHERE id = ?', [
        status,
        lessonId ?? null,
        now(),
        id
      ])
    )
  }

  /**
   * Marca que el alumno no vino a un turno que ya pasó (o es hoy). `charge` = la falta descuenta
   * una de las clases contratadas de esa categoría (no aplica a pruebas ni a turnos sin categoría).
   */
  appointmentMarkNoShow(id: number, charge: boolean, today = dateToIso(new Date())): Appointment {
    const a = this.appointmentGet(id)
    if (!a) throw new Error('El turno no existe.')
    if (a.status !== 'scheduled') throw new Error('Solo se puede marcar la falta en un turno agendado.')
    if (a.date > today) throw new Error('El turno todavía no pasó.')
    const charged = charge && a.kind === 'class' && a.categoryId !== null
    this.s.transaction(() =>
      this.s.run("UPDATE appointments SET status = 'no_show', no_show_charged = ?, updated_at = ? WHERE id = ?", [charged ? 1 : 0, now(), id])
    )
    return this.appointmentGet(id)!
  }

  /**
   * Registra (o corrige) el resultado de una prueba. Con resultado, el turno queda como hecho;
   * con null se borra el resultado y vuelve a agendado. `finish` marca al alumno como finalizado.
   */
  examSetResult(id: number, result: ExamResult | null, failedPart: ExamFailedPart | null = null, finish = false, today = dateToIso(new Date())): Appointment {
    const a = this.appointmentGet(id)
    if (!a) throw new Error('El turno no existe.')
    if (a.kind !== 'exam') throw new Error('Ese turno no es una prueba.')
    if (a.status === 'cancelled') throw new Error('La prueba está cancelada.')
    if (result && a.date > today) throw new Error('La prueba todavía no se hizo.')
    if (result && !['passed', 'failed'].includes(result)) throw new Error('Resultado inválido.')
    // la parte que no aprobó solo tiene sentido si rindió teórico y práctico
    const part = result === 'failed' && a.examMode === 'theory_practice' ? (failedPart ?? 'practice') : null
    if (part && !['theory', 'practice', 'both'].includes(part)) throw new Error('Parte inválida.')
    this.s.transaction(() => {
      this.s.run('UPDATE appointments SET exam_result = ?, exam_failed_part = ?, status = ?, updated_at = ? WHERE id = ?', [
        result,
        part,
        result ? 'done' : 'scheduled',
        now(),
        id
      ])
      if (result === 'passed' && finish) this.s.run('UPDATE students SET active = 0, updated_at = ? WHERE ci = ?', [now(), a.studentCi])
    })
    return this.appointmentGet(id)!
  }

  /**
   * Resumen de un mes: clases por instructor (para pagarles), uso de vehículos, alumnos nuevos,
   * pruebas, faltas y lo cobrado. `today` limita el uso de vehículos a turnos que ya pasaron.
   */
  monthSummary(month: string, today = dateToIso(new Date())): MonthSummary {
    if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Mes inválido.')
    const from = `${month}-01`
    const to = `${month}-31` // alcanza para comparar fechas ISO dentro del mes
    const upTo = today < to ? today : to
    const byInstructor = this.s
      .all<{ name: string | null; lessons: number; hours: number }>(
        `SELECT i.name AS name, COUNT(*) AS lessons, COALESCE(SUM(l.hours), 0) AS hours
         FROM lessons l LEFT JOIN instructors i ON i.id = l.instructor_id
         WHERE l.date >= ? AND l.date <= ?
         GROUP BY l.instructor_id ORDER BY lessons DESC, i.name`,
        [from, to]
      )
      .map((r) => ({ name: r.name ?? 'Sin instructor', lessons: Number(r.lessons), hours: Number(r.hours) }))
    const byVehicle = this.s
      .all<{ name: string; turns: number; minutes: number }>(
        `SELECT v.name AS name, COUNT(*) AS turns, COALESCE(SUM(a.duration), 0) AS minutes
         FROM appointments a JOIN vehicles v ON v.id = a.vehicle_id
         WHERE a.date >= ? AND a.date <= ? AND a.status IN ('scheduled', 'done')
         GROUP BY a.vehicle_id ORDER BY turns DESC, v.name`,
        [from, upTo]
      )
      .map((r) => ({ name: r.name, turns: Number(r.turns), hours: Number(r.minutes) / 60 }))
    const newStudents = this.s
      .all<{ ci: string; first_name: string; last_name: string; created_at: string }>(
        'SELECT ci, first_name, last_name, created_at FROM students WHERE substr(created_at, 1, 7) = ? ORDER BY created_at',
        [month]
      )
      .map((r) => ({ ci: String(r.ci), name: `${r.first_name} ${r.last_name}`, date: String(r.created_at).slice(0, 10) }))
    const noShows = Number(
      this.s.get<{ n: number }>("SELECT COUNT(*) AS n FROM appointments WHERE status = 'no_show' AND date >= ? AND date <= ?", [from, to])?.n ?? 0
    )
    const collected = Number(this.s.get<{ t: number }>('SELECT COALESCE(SUM(amount), 0) AS t FROM payments WHERE date >= ? AND date <= ?', [from, to])?.t ?? 0)
    const perDay = new Map(
      this.s.all<{ d: string; n: number }>('SELECT date AS d, COUNT(*) AS n FROM lessons WHERE date >= ? AND date <= ? GROUP BY date', [from, to]).map((r) => [String(r.d), Number(r.n)])
    )
    const [y, m] = month.split('-').map(Number)
    const days = new Date(y, m, 0).getDate()
    const byDay = Array.from({ length: days }, (_, i) => {
      const date = `${month}-${String(i + 1).padStart(2, '0')}`
      return { date, lessons: perDay.get(date) ?? 0 }
    })
    return {
      month,
      lessons: byInstructor.reduce((a, r) => a + r.lessons, 0),
      hours: byInstructor.reduce((a, r) => a + r.hours, 0),
      byInstructor,
      byVehicle,
      newStudents,
      exams: this.examStats(from, to),
      noShows,
      collected,
      byDay
    }
  }

  /** Cuántas pruebas aprobaron y cuántas no, entre dos fechas (para el porcentaje de aprobados). */
  examStats(from: string, to: string): { passed: number; failed: number } {
    const r = this.s.get<{ passed: number; failed: number }>(
      `SELECT COALESCE(SUM(exam_result = 'passed'), 0) AS passed, COALESCE(SUM(exam_result = 'failed'), 0) AS failed
       FROM appointments WHERE kind = 'exam' AND status != 'cancelled' AND date >= ? AND date <= ?`,
      [from, to]
    )
    return { passed: Number(r?.passed ?? 0), failed: Number(r?.failed ?? 0) }
  }

  /**
   * Números agrupados por mes (`len` 7, "YYYY-MM") o por año (`len` 4, "YYYY") entre dos fechas.
   * Solo devuelve los períodos que tienen algo.
   */
  private statsSeries(from: string, to: string, len: 4 | 7): Map<string, StatsPeriod> {
    const map = new Map<string, StatsPeriod>()
    const at = (key: string): StatsPeriod => {
      let p = map.get(key)
      if (!p) map.set(key, (p = emptyPeriod(key)))
      return p
    }
    const range = [from, to]
    for (const r of this.s.all<{ k: string; n: number; h: number }>(
      `SELECT substr(date, 1, ${len}) AS k, COUNT(*) AS n, COALESCE(SUM(hours), 0) AS h FROM lessons WHERE date >= ? AND date <= ? GROUP BY k`,
      range
    )) {
      at(r.k).lessons = Number(r.n)
      at(r.k).hours = Number(r.h)
    }
    for (const r of this.s.all<{ k: string; n: number }>(
      `SELECT substr(created_at, 1, ${len}) AS k, COUNT(*) AS n FROM students WHERE substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ? GROUP BY k`,
      range
    ))
      at(r.k).newStudents = Number(r.n)
    for (const r of this.s.all<{ k: string; passed: number; failed: number; noshow: number }>(
      `SELECT substr(date, 1, ${len}) AS k,
         COALESCE(SUM(kind = 'exam' AND status != 'cancelled' AND exam_result = 'passed'), 0) AS passed,
         COALESCE(SUM(kind = 'exam' AND status != 'cancelled' AND exam_result = 'failed'), 0) AS failed,
         COALESCE(SUM(status = 'no_show'), 0) AS noshow
       FROM appointments WHERE date >= ? AND date <= ? GROUP BY k`,
      range
    )) {
      at(r.k).examsPassed = Number(r.passed)
      at(r.k).examsFailed = Number(r.failed)
      at(r.k).noShows = Number(r.noshow)
    }
    for (const r of this.s.all<{ k: string; t: number }>(
      `SELECT substr(date, 1, ${len}) AS k, COALESCE(SUM(amount), 0) AS t FROM payments WHERE date >= ? AND date <= ? GROUP BY k`,
      range
    ))
      at(r.k).collected = Number(r.t)
    return map
  }

  /** Clases y horas por instructor o por categoría entre dos fechas. */
  private statsBy(column: 'instructor_id' | 'category_id', from: string, to: string): StatsByName[] {
    const table = column === 'instructor_id' ? 'instructors' : 'categories'
    return this.s
      .all<{ name: string | null; n: number; h: number }>(
        `SELECT t.name AS name, COUNT(*) AS n, COALESCE(SUM(l.hours), 0) AS h
         FROM lessons l LEFT JOIN ${table} t ON t.id = l.${column}
         WHERE l.date >= ? AND l.date <= ?
         GROUP BY l.${column} ORDER BY n DESC, t.name`,
        [from, to]
      )
      .map((r) => ({ name: r.name ?? (column === 'instructor_id' ? 'Sin instructor' : 'Sin categoría'), lessons: Number(r.n), hours: Number(r.h) }))
  }

  /** Primera fecha con algún dato (alumno, clase, turno o pago), o null si la base está vacía. */
  private firstDataDate(): string | null {
    const r = this.s.get<{ d: string | null }>(
      `SELECT MIN(d) AS d FROM (
         SELECT MIN(substr(created_at, 1, 10)) AS d FROM students
         UNION ALL SELECT MIN(date) FROM lessons
         UNION ALL SELECT MIN(date) FROM appointments
         UNION ALL SELECT MIN(date) FROM payments)`
    )
    return r?.d ? String(r.d) : null
  }

  /** Resumen de un año: totales, los 12 meses, y clases por instructor y por categoría. */
  yearSummary(year: number): YearSummary {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error('Año inválido.')
    const from = `${year}-01-01`
    const to = `${year}-12-31`
    const series = this.statsSeries(from, to, 7)
    const months = Array.from({ length: 12 }, (_, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`
      return series.get(key) ?? emptyPeriod(key)
    })
    const first = this.firstDataDate()
    return {
      year,
      totals: sumPeriods(String(year), months),
      months,
      byInstructor: this.statsBy('instructor_id', from, to),
      byCategory: this.statsBy('category_id', from, to),
      firstYear: first ? Math.min(Number(first.slice(0, 4)), year) : year
    }
  }

  /** Resumen general: desde el primer dato cargado hasta hoy. */
  overallSummary(today = dateToIso(new Date())): OverallSummary {
    const since = this.firstDataDate()
    const from = since ?? today
    const to = '9999-12-31'
    const series = this.statsSeries(from, to, 4)
    const years: StatsPeriod[] = []
    for (let y = Number(from.slice(0, 4)); y <= Number(today.slice(0, 4)); y++) years.push(series.get(String(y)) ?? emptyPeriod(String(y)))
    const monthly = this.statsSeries(from, to, 7)
    const months: StatsPeriod[] = []
    for (let d = new Date(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, 1); dateToIso(d).slice(0, 7) <= today.slice(0, 7); d.setMonth(d.getMonth() + 1)) {
      const key = dateToIso(d).slice(0, 7)
      months.push(monthly.get(key) ?? emptyPeriod(key))
    }
    const st = this.s.get<{ total: number; active: number }>('SELECT COUNT(*) AS total, COALESCE(SUM(active), 0) AS active FROM students')
    const total = Number(st?.total ?? 0)
    const active = Number(st?.active ?? 0)
    const lessonsByCat = this.statsBy('category_id', from, to)
    const studentsByCat = new Map(
      this.s
        .all<{ name: string | null; n: number }>(
          `SELECT c.name AS name, COUNT(DISTINCT x.ci) AS n FROM (
             SELECT student_ci AS ci, category_id AS cat FROM class_packages
             UNION SELECT student_ci, category_id FROM lessons) x
           LEFT JOIN categories c ON c.id = x.cat GROUP BY x.cat`
        )
        .map((r) => [r.name ?? 'Sin categoría', Number(r.n)])
    )
    const byCategory = [...new Set([...lessonsByCat.map((c) => c.name), ...studentsByCat.keys()])]
      .map((name) => {
        const l = lessonsByCat.find((c) => c.name === name)
        return { name, lessons: l?.lessons ?? 0, hours: l?.hours ?? 0, students: studentsByCat.get(name) ?? 0 }
      })
      .sort((a, b) => b.students - a.students || b.lessons - a.lessons)
    const avg = this.s.get<{ avg: number | null }>(
      `SELECT AVG(n) AS avg FROM (
         SELECT (SELECT COUNT(*) FROM lessons l WHERE l.student_ci = a.student_ci
                   AND (a.category_id IS NULL OR l.category_id = a.category_id) AND l.date <= a.date) AS n
         FROM appointments a WHERE a.kind = 'exam' AND a.exam_result = 'passed' AND a.status != 'cancelled')`
    )
    return {
      totals: sumPeriods('total', years),
      years,
      months,
      students: { total, active, finished: total - active },
      byCategory,
      byInstructor: this.statsBy('instructor_id', from, to),
      avgLessonsToPass: avg?.avg == null ? null : Number(avg.avg),
      since
    }
  }

  appointmentDelete(id: number): void {
    this.s.transaction(() => this.s.run('DELETE FROM appointments WHERE id = ?', [id]))
  }

  appointmentMessage(id: number, kind: 'appointment' | 'reminder', templateId?: number, today = dateToIso(new Date())): string {
    const a = this.appointmentGet(id)
    if (!a) throw new Error('El turno no existe.')
    const st = this.studentGet(a.studentCi)!.student
    const templateKind = kind === 'appointment' && a.kind === 'exam' ? 'exam' : kind
    const templates = this.templatesList(templateKind)
    const template = templates.find((t) => t.id === templateId) ?? templates.find((t) => t.isDefault) ?? templates[0]
    const ctx = buildAppointmentContext({ ...a, firstName: st.firstName, lastName: st.lastName }, this.settingsGet().academyName, today)
    return renderTemplate(template?.body ?? '', ctx)
  }

  /**
   * Confirmación de varios turnos juntos (una serie): la plantilla de confirmación del primero,
   * con todas las fechas en {dia}, {fecha} y {cuando} ("martes 02/12, 09/12 y 16/12").
   */
  appointmentSeriesMessage(ids: number[], today = dateToIso(new Date())): string {
    const list = ids.map((id) => this.appointmentGet(id)).filter((a): a is Appointment => !!a).sort((a, b) => a.date.localeCompare(b.date))
    if (!list.length) throw new Error('Los turnos no existen.')
    if (list.length === 1) return this.appointmentMessage(list[0].id, 'appointment', undefined, today)
    const first = list[0]
    const st = this.studentGet(first.studentCi)!.student
    const templates = this.templatesList(first.kind === 'exam' ? 'exam' : 'appointment')
    const template = templates.find((t) => t.isDefault) ?? templates[0]
    const days = seriesDayLabel(list.map((a) => a.date))
    const ctx = {
      ...buildAppointmentContext({ ...first, firstName: st.firstName, lastName: st.lastName }, this.settingsGet().academyName, today),
      dia: days,
      fecha: joinList(list.map((a) => formatDate(a.date))),
      cuando: `el ${days}`
    }
    // la plantilla habla de "tu clase": con varias fechas queda en plural
    return renderTemplate(template?.body ?? '', ctx).replace(/\btu clase\b/g, 'tus clases')
  }

  appointmentMarkSent(id: number, kind: 'appointment' | 'reminder'): void {
    this.s.transaction(() => this.s.run('INSERT INTO appointment_messages (appointment_id, kind, sent_at) VALUES (?, ?, ?)', [id, kind, now()]))
  }

  // ---------- pagos ----------

  packageSetPrice(id: number, price: number | null): void {
    this.s.transaction(() => this.s.run('UPDATE class_packages SET price = ? WHERE id = ?', [price !== null && price > 0 ? price : null, id]))
  }

  paymentsList(ci: string): Payment[] {
    return this.s
      .all<Row>('SELECT y.*, c.name AS category_name FROM payments y LEFT JOIN categories c ON c.id = y.category_id WHERE y.student_ci = ? ORDER BY y.date DESC, y.id DESC', [
        normalizeCi(ci)
      ])
      .map((r) => ({
        id: Number(r.id),
        studentCi: String(r.student_ci),
        date: String(r.date),
        amount: Number(r.amount),
        method: String(r.method),
        methodKind: parseMethodKinds(r.method_kind)[0],
        note: String(r.note),
        categoryId: r.category_id === null || r.category_id === undefined ? null : Number(r.category_id),
        categoryName: (r.category_name as string) ?? null,
        voucher: String(r.voucher ?? ''),
        invoice: String(r.invoice ?? ''),
        baseAmount: r.base_amount === null || r.base_amount === undefined ? null : Number(r.base_amount),
        discountPercent: r.discount_percent === null || r.discount_percent === undefined ? null : Number(r.discount_percent)
      }))
  }

  /** El tipo con que se pagó: el elegido, o si no viene, el primero para el que sirve el medio. */
  private methodKindFor(method: string, kind: MethodKind | undefined): MethodKind {
    if (kind) {
      if (!METHOD_KINDS.includes(kind)) throw new Error('Tipo de pago desconocido.')
      return kind
    }
    const r = this.s.get<{ k: string }>('SELECT method_kinds AS k FROM payment_methods WHERE lower(name) = lower(?)', [method])
    return parseMethodKinds(r?.k)[0]
  }

  /**
   * Sin categoría, el pago va al curso del alumno si tiene uno solo (o a su categoría principal), así
   * la contabilidad separa auto y moto aunque se registre desde un lugar que no pregunta.
   */
  private defaultPaymentCategory(ci: string): number | null {
    const courses = (this.coursesByStudent(ci).get(ci) ?? []).filter((c) => c.categoryId)
    if (courses.length === 1) return courses[0].categoryId
    const r = this.s.get<{ c: number | null }>('SELECT category_id AS c FROM students WHERE ci = ?', [ci])
    return r?.c ?? null
  }

  paymentSave(p: PaymentInput): void {
    // con descuento, lo cobrado sale del monto base y el porcentaje
    let base: number | null = null
    let percent: number | null = null
    if (p.discountPercent !== undefined && p.discountPercent !== null) {
      if (!validDiscountPercent(p.discountPercent)) throw new Error('El descuento tiene que ser mayor a 0 % y menor a 100 %.')
      if (!(typeof p.baseAmount === 'number' && p.baseAmount > 0)) throw new Error('Falta el monto base.')
      base = p.baseAmount
      percent = roundPercent(p.discountPercent)
      p = { ...p, amount: discountedAmount(base, percent) }
    }
    if (!(p.amount > 0)) throw new Error('El monto tiene que ser mayor a 0.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) throw new Error('Falta la fecha.')
    const ci = normalizeCi(p.studentCi)
    if (!this.s.get('SELECT 1 FROM students WHERE ci = ?', [ci])) throw new Error('El alumno no existe.')
    if (p.categoryId && !this.s.get('SELECT 1 FROM categories WHERE id = ?', [p.categoryId])) throw new Error('Esa categoría ya no existe.')
    const voucher = (p.voucher ?? '').trim().slice(0, 30)
    const invoice = (p.invoice ?? '').trim().slice(0, 30)
    this.s.transaction(() => {
      if (p.id) {
        const before = this.s.get<{ c: number | null; m: string; k: string }>('SELECT category_id AS c, method AS m, method_kind AS k FROM payments WHERE id = ?', [p.id])
        const category = p.categoryId === undefined ? (before?.c ?? null) : p.categoryId
        // sin tipo y con el mismo medio, se conserva el que tenía
        const kind = p.methodKind === undefined && before?.m === p.method ? parseMethodKinds(before.k)[0] : this.methodKindFor(p.method, p.methodKind)
        this.s.run('UPDATE payments SET date = ?, amount = ?, base_amount = ?, discount_percent = ?, method = ?, method_kind = ?, note = ?, category_id = ?, voucher = ?, invoice = ? WHERE id = ?', [
          p.date,
          p.amount,
          base,
          percent,
          p.method,
          kind,
          p.note.trim(),
          category,
          voucher,
          invoice,
          p.id
        ])
      } else {
        const category = p.categoryId ?? this.defaultPaymentCategory(ci)
        this.s.run('INSERT INTO payments (student_ci, date, amount, base_amount, discount_percent, method, method_kind, note, created_at, category_id, voucher, invoice) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [
          ci,
          p.date,
          p.amount,
          base,
          percent,
          p.method,
          this.methodKindFor(p.method, p.methodKind),
          p.note.trim(),
          now(),
          category,
          voucher,
          invoice
        ])
      }
    })
  }

  paymentDelete(id: number): void {
    this.s.transaction(() => this.s.run('DELETE FROM payments WHERE id = ?', [id]))
  }

  // ---------- contabilidad ----------

  private mapEntry(r: Row): AccountingEntry {
    const kinds: EntryKind[] = ['income', 'expense', 'deposit', 'withdrawal']
    const kind = kinds.includes(r.kind as EntryKind) ? (r.kind as EntryKind) : 'expense'
    return {
      id: Number(r.id),
      kind,
      date: String(r.date),
      amount: Number(r.amount),
      categoryId: r.category_id === null ? null : Number(r.category_id),
      categoryName: r.category_name === null || r.category_name === undefined ? (kind === 'withdrawal' ? 'Sin socio' : kind === 'deposit' ? '' : 'Sin tipo') : String(r.category_name),
      description: String(r.description ?? ''),
      method: String(r.method ?? ''),
      methodKind: parseMethodKinds(r.method_kind)[0],
      toMethod: String(r.to_method ?? ''),
      invoice: String(r.invoice ?? ''),
      note: String(r.note ?? '')
    }
  }

  /** Movimientos cargados (egresos, otros ingresos, depósitos y retiros) entre dos fechas, del más nuevo al más viejo. */
  accountingEntries(from: string, to: string): AccountingEntry[] {
    return this.s
      .all<Row>(
        `SELECT e.*, CASE e.kind WHEN 'income' THEN ic.name WHEN 'expense' THEN ec.name WHEN 'withdrawal' THEN pa.name END AS category_name
         FROM accounting_entries e
         LEFT JOIN income_categories ic ON e.kind = 'income' AND ic.id = e.category_id
         LEFT JOIN expense_categories ec ON e.kind = 'expense' AND ec.id = e.category_id
         LEFT JOIN partners pa ON e.kind = 'withdrawal' AND pa.id = e.category_id
         WHERE e.date >= ? AND e.date <= ?
         ORDER BY e.date DESC, e.id DESC`,
        [from, to]
      )
      .map((r) => this.mapEntry(r))
  }

  accountingSave(e: AccountingEntryInput): AccountingEntry {
    if (!['income', 'expense', 'deposit', 'withdrawal'].includes(e.kind)) throw new Error('Movimiento desconocido.')
    if (!(e.amount > 0)) throw new Error('El monto tiene que ser mayor a 0.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) throw new Error('Falta la fecha.')
    const table = e.kind === 'income' ? 'income_categories' : e.kind === 'expense' ? 'expense_categories' : e.kind === 'withdrawal' ? 'partners' : null
    const categoryId = table ? e.categoryId : null
    if (table && categoryId !== null && !this.s.get(`SELECT 1 FROM ${table} WHERE id = ?`, [categoryId])) {
      throw new Error(e.kind === 'withdrawal' ? 'Ese socio ya no existe.' : 'Ese tipo ya no existe.')
    }
    if (e.kind === 'withdrawal' && categoryId === null) throw new Error('Elegí qué socio retiró la plata.')
    const toMethod = e.kind === 'deposit' ? (e.toMethod ?? '').trim() : ''
    if (e.kind === 'deposit') {
      if (!e.method || !toMethod) throw new Error('Elegí de dónde sale y a dónde va la plata.')
      if (e.method === toMethod) throw new Error('El depósito tiene que ir a otro medio.')
    }
    const invoice = e.kind === 'income' || e.kind === 'expense' ? (e.invoice ?? '').trim().slice(0, 30) : ''
    const methodKind = this.methodKindFor(e.method, e.kind === 'deposit' ? undefined : e.methodKind)
    const values = [e.kind, e.date, Math.round(e.amount * 100) / 100, categoryId, e.description.trim(), e.method, methodKind, toMethod, invoice, e.note.trim(), now()]
    const id = this.s.transaction(() => {
      if (e.id) {
        if (!this.s.get('SELECT 1 FROM accounting_entries WHERE id = ?', [e.id])) throw new Error('Ese movimiento ya no existe.')
        this.s.run(
          'UPDATE accounting_entries SET kind = ?, date = ?, amount = ?, category_id = ?, description = ?, method = ?, method_kind = ?, to_method = ?, invoice = ?, note = ?, updated_at = ? WHERE id = ?',
          [...values, e.id]
        )
        return e.id
      }
      this.s.run(
        'INSERT INTO accounting_entries (kind, date, amount, category_id, description, method, method_kind, to_method, invoice, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        [...values, now()]
      )
      return this.s.lastId()
    })
    return this.accountingEntries(e.date, e.date).find((x) => x.id === id)!
  }

  accountingDelete(id: number): void {
    this.s.transaction(() => this.s.run('DELETE FROM accounting_entries WHERE id = ?', [id]))
  }

  /** Pagos de alumnos entre dos fechas, con lo que la contadora necesita ver de cada uno. */
  private accountingPayments(from: string, to: string): AccountingPayment[] {
    return this.s
      .all<Row>(
        `SELECT y.*, s.first_name, s.last_name, s.file_number, c.name AS category_name,
           (SELECT COALESCE(p.package_name, p.quantity || ' clases') FROM class_packages p
             WHERE p.student_ci = y.student_ci AND p.quantity > 0
               AND (p.category_id IS y.category_id OR y.category_id IS NULL)
             -- el último contratado hasta el pago; si pagó antes de contratar (una seña), el primero
             ORDER BY p.date <= y.date DESC, CASE WHEN p.date <= y.date THEN p.date END DESC, p.date, p.id DESC LIMIT 1) AS package_label
         FROM payments y
         JOIN students s ON s.ci = y.student_ci
         LEFT JOIN categories c ON c.id = y.category_id
         WHERE y.date >= ? AND y.date <= ?
         ORDER BY y.date, y.id`,
        [from, to]
      )
      .map((r) => ({
        id: Number(r.id),
        date: String(r.date),
        studentCi: String(r.student_ci),
        studentName: `${r.first_name} ${r.last_name}`,
        fileNumber: String(r.file_number ?? ''),
        categoryName: (r.category_name as string) ?? NO_CATEGORY_LABEL,
        packageLabel: String(r.package_label ?? ''),
        amount: Number(r.amount),
        method: String(r.method ?? ''),
        methodKind: parseMethodKinds(r.method_kind)[0],
        voucher: String(r.voucher ?? ''),
        invoice: String(r.invoice ?? ''),
        note: String(r.note ?? '')
      }))
  }

  /**
   * Ingresos, egresos y resultado entre dos fechas, por tipo, con los movimientos y los 12 meses
   * que terminan en el mes de `to` (para el gráfico). Los pagos de alumnos cuentan como ingreso
   * si el módulo Pagos está prendido. Depósitos y retiros de socios no cambian el resultado.
   */
  accountingReport(from: string, to: string): AccountingReport {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error('Período inválido.')
    const withPayments = this.settingsGet().modules.payments !== false
    const entries = this.accountingEntries(from, to)
    const payments = withPayments ? this.accountingPayments(from, to) : []
    const studentPayments = payments.reduce((a, p) => a + p.amount, 0)
    const byCategory = (kind: 'income' | 'expense'): CategoryTotal[] => {
      const totals = new Map<string, number>()
      for (const e of entries) if (e.kind === kind) totals.set(e.categoryName, (totals.get(e.categoryName) ?? 0) + e.amount)
      return [...totals].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total)
    }
    const sum = (kind: EntryKind) => entries.filter((e) => e.kind === kind).reduce((a, e) => a + e.amount, 0)
    const otherIncome = sum('income')
    const expense = sum('expense')
    const incomeByCategory = byCategory('income')
    if (studentPayments > 0) incomeByCategory.push({ name: STUDENT_PAYMENTS_LABEL, total: studentPayments })
    incomeByCategory.sort((a, b) => b.total - a.total)

    // mes a mes (los 12 que terminan en el mes de `to`)
    const months = lastTwelveMonths(to.slice(0, 7))
    const first = `${months[0]}-01`
    const last = `${months[11]}-31`
    const perMonth = new Map(months.map((m) => [m, { income: 0, expense: 0 }]))
    for (const r of this.s.all<Row>(
      `SELECT substr(date, 1, 7) AS m, kind, SUM(amount) AS t FROM accounting_entries WHERE date >= ? AND date <= ? AND kind IN ('income', 'expense') GROUP BY m, kind`,
      [first, last]
    )) {
      const row = perMonth.get(String(r.m))
      if (row) row[r.kind === 'income' ? 'income' : 'expense'] += Number(r.t)
    }
    if (withPayments) {
      for (const r of this.s.all<Row>(`SELECT substr(date, 1, 7) AS m, SUM(amount) AS t FROM payments WHERE date >= ? AND date <= ? GROUP BY m`, [first, last])) {
        const row = perMonth.get(String(r.m))
        if (row) row.income += Number(r.t)
      }
    }
    const round = (n: number) => Math.round(n * 100) / 100
    const income = round(studentPayments + otherIncome)
    const methods = this.catalogList('payment_methods', true)
    return {
      from,
      to,
      studentPayments: round(studentPayments),
      otherIncome: round(otherIncome),
      income,
      expense: round(expense),
      result: round(income - expense),
      incomeByCategory: incomeByCategory.map((c) => ({ ...c, total: round(c.total) })),
      expenseByCategory: byCategory('expense').map((c) => ({ ...c, total: round(c.total) })),
      months: months.map((m) => {
        const v = perMonth.get(m)!
        return { month: m, income: round(v.income), expense: round(v.expense), result: round(v.income - v.expense) }
      }),
      entries,
      withdrawals: round(sum('withdrawal')),
      payments,
      categoryOrder: this.catalogList('categories', true).map((c) => c.name),
      methodKinds: Object.fromEntries(methods.map((m) => [m.name, m.methodKinds ?? ['other']])),
      methodOrder: methods.map((m) => m.name)
    }
  }

  /** Alumnos que deben plata (saldo > 0), de mayor a menor. */
  debts(): DebtRow[] {
    return this.s
      .all<Row>(
        `SELECT s.ci, s.first_name, s.last_name, s.phone,
           (SELECT COALESCE(SUM(price), 0) FROM class_packages p WHERE p.student_ci = s.ci) AS charged,
           (SELECT COALESCE(SUM(COALESCE(base_amount, amount)), 0) FROM payments y WHERE y.student_ci = s.ci) AS paid,
           (SELECT MAX(date) FROM payments y WHERE y.student_ci = s.ci) AS last_payment,
           (SELECT MAX(sent_at) FROM student_messages m WHERE m.student_ci = s.ci AND m.kind = 'payment') AS last_notice
         FROM students s`
      )
      .map((r) => ({
        studentCi: String(r.ci),
        studentName: `${r.first_name} ${r.last_name}`,
        studentPhone: String(r.phone ?? ''),
        charged: Number(r.charged),
        paid: Number(r.paid),
        balance: Number(r.charged) - Number(r.paid),
        lastPaymentDate: (r.last_payment as string) ?? null,
        lastNoticeAt: (r.last_notice as string) ?? null
      }))
      .filter((d) => d.balance > 0.009)
      .sort((a, b) => b.balance - a.balance)
  }

  // ---------- permisos de práctica ----------

  private mapPermit(r: Row, validDays: number): Permit {
    const override = (r.expires_override as string) || null
    return {
      studentCi: String(r.student_ci),
      categoryId: Number(r.category_id),
      categoryName: String(r.category_name ?? ''),
      certDate: String(r.cert_date),
      expiresOverride: override,
      expires: permitExpiry(String(r.cert_date), override, validDays)
    }
  }

  private permitsByStudent(): Map<string, Permit[]> {
    const days = this.settingsGet().permitDays
    const map = new Map<string, Permit[]>()
    for (const r of this.s.all<Row>('SELECT p.*, c.name AS category_name FROM permits p LEFT JOIN categories c ON c.id = p.category_id')) {
      const p = this.mapPermit(r, days)
      map.set(p.studentCi, [...(map.get(p.studentCi) ?? []), p])
    }
    return map
  }

  permitsList(ci: string): Permit[] {
    return this.permitsByStudent().get(normalizeCi(ci)) ?? []
  }

  permitSave(ci: string, categoryId: number, certDate: string, expiresOverride: string | null): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(certDate)) throw new Error('Falta la fecha del certificado médico.')
    if (!categoryId) throw new Error('Falta la categoría.')
    this.s.transaction(() =>
      this.s.run(
        `INSERT INTO permits (student_ci, category_id, cert_date, expires_override) VALUES (?, ?, ?, ?)
         ON CONFLICT(student_ci, category_id) DO UPDATE SET cert_date = excluded.cert_date, expires_override = excluded.expires_override`,
        [normalizeCi(ci), categoryId, certDate, expiresOverride || null]
      )
    )
  }

  permitDelete(ci: string, categoryId: number): void {
    this.s.transaction(() => this.s.run('DELETE FROM permits WHERE student_ci = ? AND category_id = ?', [normalizeCi(ci), categoryId]))
  }

  /** Permisos de alumnos activos que vencen dentro del aviso, o ya vencidos. */
  permitAlerts(today = dateToIso(new Date())): PermitAlert[] {
    const { permitDays, permitWarnDays } = this.settingsGet()
    return this.s
      .all<Row>(
        `SELECT p.*, c.name AS category_name, s.first_name, s.last_name, s.phone,
           (SELECT MAX(sent_at) FROM student_messages m WHERE m.student_ci = p.student_ci AND m.kind = 'permit' AND m.ref = CAST(p.category_id AS TEXT)) AS last_notice
         FROM permits p JOIN students s ON s.ci = p.student_ci LEFT JOIN categories c ON c.id = p.category_id
         WHERE s.active = 1`
      )
      .map((r) => {
        const p = this.mapPermit(r, permitDays)
        return {
          ...p,
          studentName: `${r.first_name} ${r.last_name}`,
          studentPhone: String(r.phone ?? ''),
          daysLeft: daysBetween(today, p.expires),
          lastNoticeAt: (r.last_notice as string) ?? null
        }
      })
      .filter((p) => p.daysLeft <= permitWarnDays)
      .sort((a, b) => a.daysLeft - b.daysLeft)
  }

  /**
   * Datos de la ficha en PDF de un alumno (sin el logo, que lo pone el renderer). Con categoría,
   * solo las clases, pruebas y permiso de ese curso (como se ve en la ficha de la app).
   */
  studentSheet(ciRaw: string, categoryId: number | null, today = dateToIso(new Date())): Omit<StudentSheet, 'logo'> {
    const d = this.studentGet(ciRaw)
    if (!d) throw new Error('No se encontró el alumno.')
    const settings = this.settingsGet()
    const lessons = categoryId === null ? d.lessons : d.lessons.filter((l) => (l.categoryId ?? 0) === categoryId)
    const course = categoryId === null ? null : (d.courses.find((c) => c.categoryId === categoryId) ?? null)
    const usedIds = new Set(lessons.flatMap((l) => l.scores.map((s) => s.itemId)))
    const items = this.catalogList('eval_items', true)
      .filter((i) => i.active || usedIds.has(i.id))
      .map((i) => ({ id: i.id, name: i.name }))
    const permit =
      settings.modules.permits !== false && categoryId !== null ? (this.permitsList(d.student.ci).find((p) => p.categoryId === categoryId) ?? null) : null
    const exams =
      settings.modules.agenda !== false
        ? this.appointmentsList({ from: '2000-01-01', to: '2999-12-31', studentCi: d.student.ci }).filter(
            (a) => a.kind === 'exam' && (categoryId === null || a.categoryId === categoryId)
          )
        : []
    return {
      academy: settings.academyName,
      countryCode: settings.countryCode,
      generatedOn: today,
      student: { ci: d.student.ci, firstName: d.student.firstName, lastName: d.student.lastName, phone: d.student.phone, active: d.student.active },
      categoryName: course?.categoryName ?? (categoryId === null ? d.categoryName : null),
      course: course ? { done: course.done, contracted: course.contracted, missed: course.missed } : null,
      permitExpires: permit?.expires ?? null,
      scoreMin: settings.scoreMin,
      scoreMax: settings.scoreMax,
      items,
      lessons: lessons.map((l) => ({
        number: l.number,
        date: l.date,
        classTypeName: l.classTypeName,
        instructorName: l.instructorName,
        scores: Object.fromEntries(l.scores.map((s) => [s.itemId, s.score])),
        comment: l.comment
      })),
      exams: exams.map((a) => ({ date: a.date, mode: a.examMode, result: a.examResult, failedPart: a.examFailedPart })),
      showComments: settings.shareInstructorComment
    }
  }

  /** ¿El permiso de ese curso está vencido en esa fecha? Devuelve el aviso o null. */
  permitWarning(ci: string, categoryId: number | null, date: string, today = dateToIso(new Date())): string | null {
    if (!categoryId) return null
    const p = this.permitsList(ci).find((x) => x.categoryId === categoryId)
    if (!p || date <= p.expires) return null
    const label = `El permiso de práctica (categoría ${p.categoryName})`
    const expires = p.expires.split('-').reverse().join('/')
    const daysLeft = daysBetween(today, p.expires)
    // si ya está vencido hoy se dice así, como en la pantalla de Permisos: "venció hace 6 días"
    if (daysLeft < 0) return `${label} ${permitWhenLabel(daysLeft)} (${expires}).`
    return `${label} vence el ${expires}, antes de esa fecha.`
  }

  // ---------- mensajes al alumno (pago, permiso) ----------

  studentMessage(kind: StudentMessageKind, ci: string, ref = '', today = dateToIso(new Date())): string {
    const d = this.studentGet(ci)
    if (!d) throw new Error('El alumno no existe.')
    const settings = this.settingsGet()
    const templates = this.templatesList(kind)
    const template = templates.find((t) => t.isDefault) ?? templates[0]
    const base = { nombre: d.student.firstName, apellido: d.student.lastName, academia: settings.academyName.trim() }
    let ctx: Record<string, string>
    if (kind === 'payment') {
      const charged = d.packages.reduce((a, p) => a + (p.price ?? 0), 0)
      const paid = this.paymentsList(ci).reduce((a, p) => a + paymentCredit(p), 0)
      ctx = { ...base, saldo: formatMoney(charged - paid, settings.currency), total: formatMoney(charged, settings.currency), pagado: formatMoney(paid, settings.currency) }
    } else if (kind === 'exam_passed') {
      // ref = id del turno de la prueba
      const a = this.appointmentGet(Number(ref))
      ctx = { ...base, categoria: a?.categoryName ?? '', fecha: a ? a.date.split('-').reverse().join('/') : '' }
    } else {
      const p = this.permitsList(ci).find((x) => String(x.categoryId) === ref) ?? this.permitsList(ci)[0]
      if (!p) throw new Error('El alumno no tiene un permiso cargado.')
      ctx = { ...base, categoria: p.categoryName, vence: p.expires.split('-').reverse().join('/'), cuando_vence: permitWhenLabel(daysBetween(today, p.expires)) }
    }
    return renderTemplate(template?.body ?? '', ctx)
  }

  studentMarkSent(ci: string, kind: string, ref = ''): void {
    this.s.transaction(() => this.s.run('INSERT INTO student_messages (student_ci, kind, ref, sent_at) VALUES (?, ?, ?, ?)', [normalizeCi(ci), kind, ref, now()]))
  }

  // ---------- paquetes de clases ----------

  pricePackagesList(includeInactive = false): PricePackage[] {
    return this.s
      .all<Row>(`SELECT * FROM price_packages ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY sort, id`)
      .map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        quantity: Number(r.quantity),
        price: Number(r.price),
        perClass: !!r.per_class,
        categoryIds: String(r.category_ids ?? '').split(',').filter(Boolean).map(Number),
        active: !!r.active,
        sort: Number(r.sort)
      }))
  }

  pricePackageSave(p: Omit<PricePackage, 'id' | 'sort'> & { id?: number }): PricePackage {
    const name = p.name.trim()
    if (!name) throw new Error('El paquete necesita un nombre.')
    if (!(p.price >= 0)) throw new Error('El precio no puede ser negativo.')
    const quantity = p.perClass ? 1 : Math.floor(p.quantity)
    if (!(quantity >= 1)) throw new Error('La cantidad de clases tiene que ser al menos 1.')
    const vals = [name, quantity, p.price, p.perClass ? 1 : 0, p.categoryIds.join(','), p.active ? 1 : 0]
    const id = this.s.transaction(() => {
      if (p.id) {
        this.s.run('UPDATE price_packages SET name = ?, quantity = ?, price = ?, per_class = ?, category_ids = ?, active = ? WHERE id = ?', [...vals, p.id])
        return p.id
      }
      const max = this.s.get<{ m: number | null }>('SELECT MAX(sort) AS m FROM price_packages')?.m ?? -1
      this.s.run('INSERT INTO price_packages (name, quantity, price, per_class, category_ids, active, sort) VALUES (?,?,?,?,?,?,?)', [...vals, Number(max) + 1])
      return this.s.lastId()
    })
    return this.pricePackagesList(true).find((x) => x.id === id)!
  }

  pricePackageDelete(id: number): void {
    // las contrataciones guardan su propio nombre y precio, así que borrar el paquete no las afecta
    this.s.transaction(() => this.s.run('DELETE FROM price_packages WHERE id = ?', [id]))
  }
}
