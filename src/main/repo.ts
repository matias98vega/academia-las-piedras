// Acceso a datos. No depende de Electron, así se puede probar con vitest.

import type { StudentQuery } from '@shared/api'
import { normalizeCi, validateCi, validatePhone } from '@shared/format'
import { buildContext, renderTemplate, type ScoreLine } from '@shared/message'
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
  type Template
} from '@shared/types'
import type { Row, Store } from './db'

const now = () => new Date().toISOString()

function assertKind(kind: CatalogKind): void {
  if (!CATALOG_KINDS.includes(kind)) throw new Error(`Lista desconocida: ${kind}`)
}

/** Columnas que referencian cada lista, para saber si un registro está en uso. */
const CATALOG_USAGE: Record<CatalogKind, { table: string; column: string }[]> = {
  categories: [{ table: 'students', column: 'category_id' }],
  instructors: [{ table: 'lessons', column: 'instructor_id' }],
  class_types: [{ table: 'lessons', column: 'class_type_id' }],
  eval_items: [{ table: 'lesson_scores', column: 'item_id' }]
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
        ;(out as unknown as Record<string, unknown>)[key] = JSON.parse(value)
      } catch {
        /* valor corrupto: se ignora y queda el predeterminado */
      }
    }
    return out
  }

  settingsSet(patch: Partial<Settings>): Settings {
    this.s.transaction(() => {
      for (const [key, value] of Object.entries(patch)) {
        if (!(key in DEFAULT_SETTINGS) || value === undefined) continue
        this.s.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
          key,
          JSON.stringify(value)
        ])
      }
    })
    return this.settingsGet()
  }

  // ---------- listas configurables ----------

  catalogList(kind: CatalogKind, includeInactive = false): CatalogItem[] {
    assertKind(kind)
    const where = includeInactive ? '' : 'WHERE active = 1'
    return this.s
      .all<Row>(`SELECT id, name, active, sort FROM ${kind} ${where} ORDER BY sort, id`)
      .map((r) => ({ id: Number(r.id), name: String(r.name), active: !!r.active, sort: Number(r.sort) }))
  }

  catalogSave(kind: CatalogKind, item: { id?: number; name: string; active?: boolean }): CatalogItem {
    assertKind(kind)
    const name = item.name.trim()
    if (!name) throw new Error('El nombre no puede quedar vacío.')
    const dup = this.s.get(`SELECT id FROM ${kind} WHERE lower(name) = lower(?) AND id IS NOT ?`, [name, item.id ?? null])
    if (dup) throw new Error(`Ya existe "${name}".`)
    return this.s.transaction(() => {
      let id = item.id
      if (id) {
        this.s.run(`UPDATE ${kind} SET name = ?, active = ? WHERE id = ?`, [name, item.active === false ? 0 : 1, id])
      } else {
        const max = this.s.get<{ m: number | null }>(`SELECT MAX(sort) AS m FROM ${kind}`)?.m ?? -1
        this.s.run(`INSERT INTO ${kind} (name, active, sort) VALUES (?, ?, ?)`, [name, item.active === false ? 0 : 1, Number(max) + 1])
        id = this.s.lastId()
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
    const used = CATALOG_USAGE[kind].some((u) => this.s.get(`SELECT 1 FROM ${u.table} WHERE ${u.column} = ? LIMIT 1`, [id]))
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
      where.push('s.category_id = ?')
      params.push(q.categoryId)
    }
    const search = (q.search ?? '').trim()
    if (search) {
      const digits = normalizeCi(search)
      const looksLikeCi = /^[\d.\s-]+$/.test(search)
      if (looksLikeCi) {
        // búsqueda por cédula (con o sin puntos y guion)
        where.push('s.ci LIKE ?')
        params.push(`%${digits}%`)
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
        (SELECT MAX(x.sent_at) FROM sends x JOIN lessons l ON l.id = x.lesson_id WHERE l.student_ci = s.ci) AS last_send
      FROM students s LEFT JOIN categories c ON c.id = s.category_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY s.active DESC, last_date IS NULL, last_date DESC, s.last_name, s.first_name`
    return this.s.all<Row>(sql, params).map((r) => ({
      ...this.mapStudent(r),
      categoryName: (r.category_name as string) ?? null,
      lessonsDone: Number(r.lessons_done),
      classesContracted: Number(r.contracted),
      lastLessonDate: (r.last_date as string) ?? null,
      lastLessonType: (r.last_type as string) ?? null,
      pendingSend: Number(r.pending) > 0,
      lastSendAt: (r.last_send as string) ?? null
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

  studentGet(ciRaw: string): StudentDetail | null {
    const ci = normalizeCi(ciRaw)
    const r = this.s.get<Row>(
      'SELECT s.*, c.name AS category_name FROM students s LEFT JOIN categories c ON c.id = s.category_id WHERE s.ci = ?',
      [ci]
    )
    if (!r) return null
    const packages: ClassPackage[] = this.s
      .all<Row>('SELECT * FROM class_packages WHERE student_ci = ? ORDER BY date, id', [ci])
      .map((p) => ({ id: Number(p.id), quantity: Number(p.quantity), date: String(p.date), note: String(p.note ?? '') }))
    const lessonIds = this.s.all<{ id: number }>('SELECT id FROM lessons WHERE student_ci = ? ORDER BY number, date, id', [ci])
    return {
      student: this.mapStudent(r),
      categoryName: (r.category_name as string) ?? null,
      packages,
      classesContracted: packages.reduce((a, p) => a + p.quantity, 0),
      lessons: lessonIds.map((l) => this.lessonGet(Number(l.id))!)
    }
  }

  studentSave(input: StudentInput, originalCi?: string): Student {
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
      } else {
        this.s.run(
          `INSERT INTO students (ci, first_name, last_name, category_id, phone, email, notes, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
          [...values, t, t]
        )
        const initial = Math.max(0, Math.floor(input.initialClasses ?? 0))
        if (initial > 0) {
          this.s.run('INSERT INTO class_packages (student_ci, quantity, date, note) VALUES (?, ?, ?, ?)', [
            ci,
            initial,
            t.slice(0, 10),
            'Contratación inicial'
          ])
        }
      }
    })
    return this.studentGet(ci)!.student
  }

  studentDelete(ci: string): void {
    this.s.transaction(() => this.s.run('DELETE FROM students WHERE ci = ?', [normalizeCi(ci)]))
  }

  packageAdd(ci: string, quantity: number, note: string): void {
    const q = Math.floor(quantity)
    if (!q) throw new Error('La cantidad no puede ser 0.')
    this.s.transaction(() =>
      this.s.run('INSERT INTO class_packages (student_ci, quantity, date, note) VALUES (?, ?, ?, ?)', [
        normalizeCi(ci),
        q,
        now().slice(0, 10),
        note.trim()
      ])
    )
  }

  packageDelete(id: number): void {
    this.s.transaction(() => this.s.run('DELETE FROM class_packages WHERE id = ?', [id]))
  }

  // ---------- clases ----------

  lessonGet(id: number): Lesson | null {
    const r = this.s.get<Row>(
      `SELECT l.*, t.name AS type_name, i.name AS instructor_name FROM lessons l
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
      const vals = [ci, input.number, input.date, input.classTypeId, input.instructorId, input.hours, input.comment.trim()]
      if (id) {
        this.s.run(
          'UPDATE lessons SET student_ci = ?, number = ?, date = ?, class_type_id = ?, instructor_id = ?, hours = ?, comment = ?, updated_at = ? WHERE id = ?',
          [...vals, t, id]
        )
        this.s.run('DELETE FROM lesson_scores WHERE lesson_id = ?', [id])
      } else {
        this.s.run(
          'INSERT INTO lessons (student_ci, number, date, class_type_id, instructor_id, hours, comment, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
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

  templatesList(): Template[] {
    return this.s
      .all<Row>('SELECT * FROM templates ORDER BY is_default DESC, name')
      .map((r) => ({ id: Number(r.id), name: String(r.name), body: String(r.body), isDefault: !!r.is_default }))
  }

  templateSave(t: { id?: number; name: string; body: string; isDefault: boolean }): Template {
    if (!t.name.trim()) throw new Error('La plantilla necesita un nombre.')
    if (!t.body.trim()) throw new Error('La plantilla está vacía.')
    const id = this.s.transaction(() => {
      if (t.isDefault) this.s.run('UPDATE templates SET is_default = 0')
      if (t.id) {
        this.s.run('UPDATE templates SET name = ?, body = ?, is_default = ? WHERE id = ?', [t.name.trim(), t.body, t.isDefault ? 1 : 0, t.id])
        return t.id
      }
      this.s.run('INSERT INTO templates (name, body, is_default) VALUES (?, ?, ?)', [t.name.trim(), t.body, t.isDefault ? 1 : 0])
      return this.s.lastId()
    })
    this.ensureDefaultTemplate()
    return this.templatesList().find((x) => x.id === id)!
  }

  templateDelete(id: number): void {
    if (this.templatesList().length <= 1) throw new Error('Tiene que quedar al menos una plantilla.')
    this.s.transaction(() => this.s.run('DELETE FROM templates WHERE id = ?', [id]))
    this.ensureDefaultTemplate()
  }

  private ensureDefaultTemplate(): void {
    if (!this.s.get('SELECT 1 FROM templates WHERE is_default = 1')) {
      this.s.transaction(() => this.s.run('UPDATE templates SET is_default = 1 WHERE id = (SELECT MIN(id) FROM templates)'))
    }
  }

  messageBuild(lessonId: number, templateId?: number): string {
    const lesson = this.lessonGet(lessonId)
    if (!lesson) throw new Error('La clase no existe.')
    const detail = this.studentGet(lesson.studentCi)!
    const settings = this.settingsGet()
    const templates = this.templatesList()
    const template = templates.find((t) => t.id === templateId) ?? templates.find((t) => t.isDefault) ?? templates[0]
    const items = this.catalogList('eval_items', true)

    // clases anteriores a esta, de la más reciente a la más vieja
    const earlier = detail.lessons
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

    const lessonsDone = detail.lessons.filter((l) => l.number <= lesson.number).length
    const ctx = buildContext({
      firstName: detail.student.firstName,
      lastName: detail.student.lastName,
      number: lesson.number,
      date: lesson.date,
      classType: lesson.classTypeName ?? '',
      instructor: lesson.instructorName ?? '',
      hours: lesson.hours,
      comment: lesson.comment,
      lessonsDone,
      classesContracted: detail.classesContracted,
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
        `SELECT l.id, l.student_ci, l.number, l.date, s.first_name, s.last_name, s.phone, t.name AS type_name, i.name AS instructor_name
         FROM lessons l JOIN students s ON s.ci = l.student_ci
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
        classTypeName: (r.type_name as string) ?? null,
        instructorName: (r.instructor_name as string) ?? null,
        hasPhone: String(r.phone ?? '').trim() !== ''
      }))
  }
}
