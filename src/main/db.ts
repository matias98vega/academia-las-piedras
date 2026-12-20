// Base de datos local (SQLite vía sql.js, sin módulos nativos).
// Se guarda en un único archivo dentro de la carpeta de datos del usuario.

import fs from 'node:fs'
import path from 'node:path'
import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import {
  DEFAULT_APPOINTMENT_TEMPLATE,
  DEFAULT_EXAM_TEMPLATE,
  DEFAULT_REMINDER_TEMPLATE,
  DEFAULT_TEMPLATE,
  LEGACY_DEFAULT_TEMPLATES,
  LEGACY_REMINDER_TEMPLATES,
  DEFAULT_PAYMENT_TEMPLATE,
  DEFAULT_PERMIT_TEMPLATE,
  DEFAULT_EXAM_PASSED_TEMPLATE
} from '@shared/message'

export type Row = Record<string, SqlValue>

/**
 * Migraciones: cada entrada se aplica una sola vez, en orden.
 * Para cambiar el esquema en el futuro, agregar una entrada nueva al final (nunca editar las viejas).
 */
export const MIGRATIONS: ((db: Database) => void)[] = [
  (db) => {
    db.exec(`
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

      CREATE TABLE categories  (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE instructors (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE class_types (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE eval_items  (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);

      CREATE TABLE students (
        ci TEXT PRIMARY KEY,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        category_id INTEGER REFERENCES categories(id),
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE class_packages (
        id INTEGER PRIMARY KEY,
        student_ci TEXT NOT NULL REFERENCES students(ci) ON UPDATE CASCADE ON DELETE CASCADE,
        quantity INTEGER NOT NULL,
        date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE lessons (
        id INTEGER PRIMARY KEY,
        student_ci TEXT NOT NULL REFERENCES students(ci) ON UPDATE CASCADE ON DELETE CASCADE,
        number INTEGER NOT NULL,
        date TEXT NOT NULL,
        class_type_id INTEGER REFERENCES class_types(id),
        instructor_id INTEGER REFERENCES instructors(id),
        hours REAL NOT NULL DEFAULT 1,
        comment TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX lessons_student ON lessons(student_ci, number);

      CREATE TABLE lesson_scores (
        lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        item_id INTEGER NOT NULL REFERENCES eval_items(id),
        score REAL,
        PRIMARY KEY (lesson_id, item_id)
      );

      CREATE TABLE templates (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        body TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE sends (
        id INTEGER PRIMARY KEY,
        lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        channel TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        sent_at TEXT NOT NULL
      );
      CREATE INDEX sends_lesson ON sends(lesson_id);
    `)

    const seed = (table: string, names: string[]) =>
      names.forEach((n, i) => db.run(`INSERT INTO ${table} (name, sort) VALUES (?, ?)`, [n, i]))
    seed('categories', ['A', 'B', 'G1', 'G2', 'G3'])
    seed('instructors', ['Enzo', 'Mauro'])
    seed('class_types', ['Normal', 'Evaluación', 'Pista'])
    seed('eval_items', [
      'Manejo del vehículo',
      'Señalización',
      'Cambio de frente',
      'Atraque',
      'Marcha atrás',
      'Ceder el paso al peatón',
      'Respetar preferencia de cruce',
      'Obedecer cartel de Pare',
      'Obedecer cartel Ceda el paso',
      'Doblar a la izq. en calle doble sentido',
      'Doblar a la izq. en calle un sentido',
      'Arranque en repecho'
    ])
    db.run('INSERT INTO templates (name, body, is_default) VALUES (?, ?, 1)', ['Resumen de clase', LEGACY_DEFAULT_TEMPLATES[0]])
  },
  // v2: plantilla con emojis (solo reemplaza la original si nadie la editó)
  (db) => {
    for (const old of LEGACY_DEFAULT_TEMPLATES) db.run('UPDATE templates SET body = ? WHERE body = ?', [DEFAULT_TEMPLATE, old])
  },
  // v3: agenda (turnos, vehículos, plantillas por tipo)
  (db) => {
    db.exec(`
      CREATE TABLE vehicles (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);

      CREATE TABLE appointments (
        id INTEGER PRIMARY KEY,
        student_ci TEXT NOT NULL REFERENCES students(ci) ON UPDATE CASCADE ON DELETE CASCADE,
        date TEXT NOT NULL,
        start TEXT NOT NULL,
        duration INTEGER NOT NULL,
        category_id INTEGER REFERENCES categories(id),
        instructor_id INTEGER REFERENCES instructors(id),
        vehicle_id INTEGER REFERENCES vehicles(id),
        class_type_id INTEGER REFERENCES class_types(id),
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'scheduled',
        lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX appointments_date ON appointments(date, start);
      CREATE INDEX appointments_student ON appointments(student_ci, date);

      CREATE TABLE appointment_messages (
        id INTEGER PRIMARY KEY,
        appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        sent_at TEXT NOT NULL
      );

      ALTER TABLE templates ADD COLUMN kind TEXT NOT NULL DEFAULT 'lesson';

      -- cursos: cada contratación y cada clase pertenecen a una categoría (auto, moto…)
      ALTER TABLE class_packages ADD COLUMN category_id INTEGER REFERENCES categories(id);
      ALTER TABLE lessons ADD COLUMN category_id INTEGER REFERENCES categories(id);
      UPDATE class_packages SET category_id = (SELECT category_id FROM students s WHERE s.ci = class_packages.student_ci);
      UPDATE lessons SET category_id = (SELECT category_id FROM students s WHERE s.ci = lessons.student_ci);
    `)
    db.run("INSERT INTO vehicles (name, sort) VALUES ('Auto', 0), ('Moto', 1)")
    db.run("INSERT INTO templates (name, body, is_default, kind) VALUES ('Confirmación de turno', ?, 1, 'appointment')", [DEFAULT_APPOINTMENT_TEMPLATE])
    db.run("INSERT INTO templates (name, body, is_default, kind) VALUES ('Recordatorio', ?, 1, 'reminder')", [LEGACY_REMINDER_TEMPLATES[0]])
  },
  // v4: pruebas en la agenda y vehículos por categoría
  (db) => {
    db.exec(`
      ALTER TABLE appointments ADD COLUMN kind TEXT NOT NULL DEFAULT 'class';
      ALTER TABLE appointments ADD COLUMN exam_mode TEXT;
      ALTER TABLE vehicles ADD COLUMN category_ids TEXT NOT NULL DEFAULT '';
    `)
    // los vehículos de fábrica: el auto para las categorías A y B, la moto para las G
    const ids = (pattern: string) =>
      (db.exec(`SELECT id FROM categories WHERE name LIKE '${pattern}'`)[0]?.values ?? []).map((r) => String(r[0])).join(',')
    db.run("UPDATE vehicles SET category_ids = ? WHERE name = 'Auto'", [[ids('A'), ids('B')].filter(Boolean).join(',')])
    db.run("UPDATE vehicles SET category_ids = ? WHERE name = 'Moto'", [ids('G%')])
    db.run("INSERT INTO templates (name, body, is_default, kind) VALUES ('Confirmación de prueba', ?, 1, 'exam')", [DEFAULT_EXAM_TEMPLATE])
    for (const old of LEGACY_REMINDER_TEMPLATES) db.run("UPDATE templates SET body = ? WHERE kind = 'reminder' AND body = ?", [DEFAULT_REMINDER_TEMPLATE, old])
  },
  // v5: módulos de pagos y permisos de práctica
  (db) => {
    db.exec(`
      ALTER TABLE class_packages ADD COLUMN price REAL;

      CREATE TABLE payments (
        id INTEGER PRIMARY KEY,
        student_ci TEXT NOT NULL REFERENCES students(ci) ON UPDATE CASCADE ON DELETE CASCADE,
        date TEXT NOT NULL,
        amount REAL NOT NULL,
        method TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX payments_student ON payments(student_ci, date);

      CREATE TABLE permits (
        student_ci TEXT NOT NULL REFERENCES students(ci) ON UPDATE CASCADE ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES categories(id),
        cert_date TEXT NOT NULL,
        expires_override TEXT,
        PRIMARY KEY (student_ci, category_id)
      );

      -- avisos mandados al alumno que no son de una clase (pago, permiso…)
      CREATE TABLE student_messages (
        id INTEGER PRIMARY KEY,
        student_ci TEXT NOT NULL REFERENCES students(ci) ON UPDATE CASCADE ON DELETE CASCADE,
        kind TEXT NOT NULL,
        ref TEXT NOT NULL DEFAULT '',
        sent_at TEXT NOT NULL
      );
    `)
    db.run("INSERT INTO templates (name, body, is_default, kind) VALUES ('Recordatorio de pago', ?, 1, 'payment')", [DEFAULT_PAYMENT_TEMPLATE])
    db.run("INSERT INTO templates (name, body, is_default, kind) VALUES ('Vencimiento de permiso', ?, 1, 'permit')", [DEFAULT_PERMIT_TEMPLATE])
  },
  // v6: paquetes de clases con precio
  (db) => {
    db.exec(`
      CREATE TABLE price_packages (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        price REAL NOT NULL DEFAULT 0,
        per_class INTEGER NOT NULL DEFAULT 0,
        category_ids TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        sort INTEGER NOT NULL DEFAULT 0
      );
      ALTER TABLE class_packages ADD COLUMN package_name TEXT;
    `)
  },
  // v7: resultado de la prueba
  (db) => {
    db.exec(`
      ALTER TABLE appointments ADD COLUMN exam_result TEXT;
      ALTER TABLE appointments ADD COLUMN exam_failed_part TEXT;
    `)
    db.run("INSERT INTO templates (name, body, is_default, kind) VALUES ('Felicitación', ?, 1, 'exam_passed')", [DEFAULT_EXAM_PASSED_TEMPLATE])
  },
  // v8: plantillas de fábrica (no se borran, se restablecen): la primera de cada tipo
  (db) => {
    db.exec(`
      ALTER TABLE templates ADD COLUMN builtin INTEGER NOT NULL DEFAULT 0;
      UPDATE templates SET builtin = 1 WHERE id IN (SELECT MIN(id) FROM templates GROUP BY kind);
    `)
  },
  // v9: faltas ("no vino"): si la falta descontó una clase contratada
  (db) => {
    db.exec(`ALTER TABLE appointments ADD COLUMN no_show_charged INTEGER NOT NULL DEFAULT 0;`)
  },
  // v10: disponibilidad de instructores (licencias, vacaciones, días libres de todas las semanas)
  (db) => {
    db.exec(`
      CREATE TABLE instructor_absences (
        id INTEGER PRIMARY KEY,
        instructor_id INTEGER NOT NULL REFERENCES instructors(id) ON DELETE CASCADE,
        date_from TEXT NOT NULL,
        date_to TEXT,
        weekdays TEXT,
        start TEXT,
        end TEXT,
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_absences_instructor ON instructor_absences(instructor_id);
    `)
  },
  // v11: instancias de prueba (primera vez, repite práctico…), como las anotan en la pizarra
  (db) => {
    db.exec(`
      CREATE TABLE exam_instances (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        exam_mode TEXT NOT NULL DEFAULT 'theory_practice',
        active INTEGER NOT NULL DEFAULT 1,
        sort INTEGER NOT NULL DEFAULT 0
      );
      ALTER TABLE appointments ADD COLUMN exam_instance_id INTEGER REFERENCES exam_instances(id);
    `)
    const rows: [string, string, string][] = [
      ['Pv', 'Primera vez', 'theory_practice'],
      ['Pv/St', 'Primera vez sin teórico (solo da el práctico)', 'practice'],
      ['RP/Prac', 'Repite el práctico', 'practice'],
      ['RP/Teo', 'Repite el teórico', 'theory_practice'],
      ['PD/Prac', 'Pendiente el práctico', 'practice']
    ]
    rows.forEach(([name, description, mode], i) =>
      db.run('INSERT INTO exam_instances (name, description, exam_mode, sort) VALUES (?, ?, ?, ?)', [name, description, mode, i])
    )
  },
  // v12: nombre y logo de la academia configurables. Antes venían fijos de Academia Las Piedras:
  // una base que ya tiene alumnos es de ella, así que se le dejan guardados los suyos.
  (db) => {
    const students = Number(db.exec('SELECT COUNT(*) FROM students')[0]?.values[0]?.[0] ?? 0)
    if (students > 0) {
      db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('academyName', ?)`, [JSON.stringify('Academia Las Piedras')])
      db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('academyLogo', ?)`, [JSON.stringify('builtin')])
    }
  },
  // v13: contabilidad. Egresos de la academia e ingresos que no son pagos de alumnos (esos están en
  // payments), cada uno con su tipo (dos listas configurables).
  (db) => {
    db.exec(`
      CREATE TABLE expense_categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE income_categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE accounting_entries (
        id INTEGER PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
        date TEXT NOT NULL,
        amount REAL NOT NULL,
        category_id INTEGER,
        description TEXT NOT NULL DEFAULT '',
        method TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX accounting_entries_date ON accounting_entries(date);
    `)
    const expenses = [
      'Combustible',
      'Mantenimiento y reparaciones',
      'Seguros',
      'Patente y trámites de vehículos',
      'Sueldos y honorarios',
      'Alquiler',
      'Luz, agua e internet',
      'Teléfono',
      'Impuestos y aportes (BPS, DGI)',
      'Publicidad',
      'Útiles y papelería',
      'Comisiones bancarias',
      'Otros gastos'
    ]
    const incomes = ['Trámites', 'Venta de material', 'Alquiler de vehículo para examen', 'Otros ingresos']
    expenses.forEach((name, i) => db.run('INSERT INTO expense_categories (name, sort) VALUES (?, ?)', [name, i]))
    incomes.forEach((name, i) => db.run('INSERT INTO income_categories (name, sort) VALUES (?, ?)', [name, i]))
  },
  // v14: lo que pide la contadora. Nº de alumno (el de las planillas de papel), medios de pago
  // configurables (con su tipo: contado, transferencia, débito, crédito), categoría y comprobante en
  // cada pago, Nº de factura en pagos y movimientos, socios, y dos movimientos nuevos: depósitos (de un medio a otro) y retiros de socios.
  (db) => {
    const students = Number(db.exec('SELECT COUNT(*) FROM students')[0]?.values[0]?.[0] ?? 0)
    db.exec(`
      ALTER TABLE students ADD COLUMN file_number TEXT NOT NULL DEFAULT '';
      ALTER TABLE payments ADD COLUMN category_id INTEGER REFERENCES categories(id);
      ALTER TABLE payments ADD COLUMN voucher TEXT NOT NULL DEFAULT '';
      ALTER TABLE payments ADD COLUMN invoice TEXT NOT NULL DEFAULT '';
      ALTER TABLE payments ADD COLUMN method_kind TEXT NOT NULL DEFAULT 'other';
      UPDATE payments SET category_id = (SELECT s.category_id FROM students s WHERE s.ci = payments.student_ci);
      CREATE TABLE payment_methods (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, method_kinds TEXT NOT NULL DEFAULT 'other');
      CREATE TABLE partners (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE accounting_entries_new (
        id INTEGER PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('income', 'expense', 'deposit', 'withdrawal')),
        date TEXT NOT NULL,
        amount REAL NOT NULL,
        category_id INTEGER,
        description TEXT NOT NULL DEFAULT '',
        method TEXT NOT NULL DEFAULT '',
        method_kind TEXT NOT NULL DEFAULT 'other',
        to_method TEXT NOT NULL DEFAULT '',
        invoice TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO accounting_entries_new (id, kind, date, amount, category_id, description, method, note, created_at, updated_at)
        SELECT id, kind, date, amount, category_id, description, method, note, created_at, updated_at FROM accounting_entries;
      DROP TABLE accounting_entries;
      ALTER TABLE accounting_entries_new RENAME TO accounting_entries;
      CREATE INDEX accounting_entries_date ON accounting_entries(date);
    `)
    // cada medio dice para qué tipos sirve: al cobrar se elige el tipo y después el banco o la tarjeta
    const methods: [string, string, number][] = [
      ['Efectivo', 'cash', 1],
      ['Visa', 'debit,credit', 1],
      ['Mastercard', 'debit,credit', 1],
      ['BBVA', 'transfer', 1],
      ['Itaú', 'transfer', 1],
      ['BROU', 'transfer', 1],
      ['Mercado Pago', 'transfer', 1],
      ['Otro', 'other', 1]
    ]
    // los genéricos de antes quedan para lo ya cargado, pero apagados: ahora se elige el banco o la tarjeta
    const legacy: Record<string, string> = { transferencia: 'transfer', tarjeta: 'debit,credit' }
    const used = db.exec(`SELECT method FROM payments UNION SELECT method FROM accounting_entries UNION SELECT to_method FROM accounting_entries`)[0]?.values ?? []
    for (const [m] of used) {
      const name = String(m ?? '').trim()
      if (name && !methods.some(([n]) => n.toLowerCase() === name.toLowerCase())) methods.push([name, legacy[name.toLowerCase()] ?? 'other', legacy[name.toLowerCase()] ? 0 : 1])
    }
    methods.forEach(([name, kinds, active], i) => {
      db.run('INSERT INTO payment_methods (name, sort, method_kinds, active) VALUES (?, ?, ?, ?)', [name, i, kinds, active])
      // lo ya cargado toma el primer tipo de su medio (con "Tarjeta" no se sabe: queda débito)
      for (const table of ['payments', 'accounting_entries']) db.run(`UPDATE ${table} SET method_kind = ? WHERE lower(method) = lower(?)`, [kinds.split(',')[0], name])
    })
    // Las Piedras usa el Nº de las planillas; una academia nueva lo prende si quiere
    if (students > 0) db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('studentNumbers', 'true')`)
  },
  // 15: arregla las bases de desarrollo que corrieron un borrador de la 14 (un solo tipo por medio,
  // en `method_kind`, y sin el tipo en cada pago). En una base que corrió la 14 final no hace nada.
  (db) => {
    const columns = (table: string) => (db.exec(`PRAGMA table_info(${table})`)[0]?.values ?? []).map((r) => String(r[1]))
    if (columns('payment_methods').includes('method_kinds')) return
    db.run(`ALTER TABLE payment_methods ADD COLUMN method_kinds TEXT NOT NULL DEFAULT 'other'`)
    // el tipo viejo pasa a la lista; una tarjeta sirve para débito y crédito
    db.run(`UPDATE payment_methods SET method_kinds = CASE method_kind WHEN 'debit' THEN 'debit,credit' WHEN 'credit' THEN 'debit,credit' ELSE method_kind END`)
    for (const table of ['payments', 'accounting_entries']) {
      if (!columns(table).includes('method_kind')) db.run(`ALTER TABLE ${table} ADD COLUMN method_kind TEXT NOT NULL DEFAULT 'other'`)
    }
    const fixed: [string, string][] = [
      ['Efectivo', 'cash'],
      ['Visa', 'debit,credit'],
      ['Mastercard', 'debit,credit'],
      ['BBVA', 'transfer'],
      ['Itaú', 'transfer'],
      ['BROU', 'transfer'],
      ['Mercado Pago', 'transfer'],
      ['Otro', 'other']
    ]
    const legacy: Record<string, string> = { transferencia: 'transfer', tarjeta: 'debit,credit' }
    const max = Number(db.exec('SELECT COALESCE(MAX(sort), -1) FROM payment_methods')[0]?.values[0]?.[0] ?? -1)
    let sort = max + 1
    for (const [name, kinds] of fixed) {
      const has = db.exec('SELECT 1 FROM payment_methods WHERE lower(name) = lower(?)', [name])[0]
      if (has) db.run('UPDATE payment_methods SET method_kinds = ? WHERE lower(name) = lower(?)', [kinds, name])
      else db.run('INSERT INTO payment_methods (name, sort, method_kinds) VALUES (?, ?, ?)', [name, sort++, kinds])
    }
    // los genéricos de antes quedan para lo ya cargado, pero apagados (como en la 14)
    for (const [name, kinds] of Object.entries(legacy)) {
      db.run('UPDATE payment_methods SET method_kinds = ?, active = 0 WHERE lower(name) = ?', [kinds, name])
    }
    // lo ya cargado toma el primer tipo de su medio
    const methods = db.exec('SELECT name, method_kinds FROM payment_methods')[0]?.values ?? []
    for (const [name, kinds] of methods) {
      for (const table of ['payments', 'accounting_entries']) {
        db.run(`UPDATE ${table} SET method_kind = ? WHERE lower(method) = lower(?)`, [String(kinds).split(',')[0], String(name)])
      }
    }
  },
  // 16: descuentos en los pagos (monto antes del descuento y porcentaje; sin descuento quedan vacíos)
  (db) => {
    const columns = (db.exec('PRAGMA table_info(payments)')[0]?.values ?? []).map((r) => String(r[1]))
    if (!columns.includes('base_amount')) db.run('ALTER TABLE payments ADD COLUMN base_amount REAL')
    if (!columns.includes('discount_percent')) db.run('ALTER TABLE payments ADD COLUMN discount_percent REAL')
  }
]

export class Store {
  /** Cantidad de escrituras hechas (para saber si se puede deshacer). */
  private writes = 0
  /** Copia de la base antes del último borrado, para "Deshacer". */
  private undoPoint: { bytes: Uint8Array; after: number } | null = null

  private constructor(
    public db: Database,
    public readonly file: string,
    private readonly SQL: Awaited<ReturnType<typeof initSqlJs>>
  ) {}

  static async open(file: string, wasmPath: string): Promise<Store> {
    const SQL = await initSqlJs({ locateFile: () => wasmPath })
    const exists = fs.existsSync(file)
    const db = exists ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database()
    const store = new Store(db, file, SQL)
    store.migrate()
    store.save()
    return store
  }

  private migrate(): void {
    this.db.run('PRAGMA foreign_keys = ON')
    const current = Number(this.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0)
    for (let i = current; i < MIGRATIONS.length; i++) {
      this.transaction(() => {
        MIGRATIONS[i](this.db)
        this.db.run(`PRAGMA user_version = ${i + 1}`)
      }, false)
    }
  }

  all<T = Row>(sql: string, params: SqlValue[] = []): T[] {
    const stmt = this.db.prepare(sql)
    try {
      stmt.bind(params)
      const rows: T[] = []
      while (stmt.step()) rows.push(stmt.getAsObject() as T)
      return rows
    } finally {
      stmt.free()
    }
  }

  get<T = Row>(sql: string, params: SqlValue[] = []): T | undefined {
    return this.all<T>(sql, params)[0]
  }

  run(sql: string, params: SqlValue[] = []): void {
    this.writes++
    this.db.run(sql, params)
  }

  // ---------- Deshacer el último borrado ----------
  // Antes de borrar se guarda una copia de la base. "Deshacer" la vuelve a poner, pero solo si
  // después del borrado no hubo ninguna otra escritura (así nunca se pierde un cambio posterior).

  /** Guarda el punto al que se vuelve con undo(). Llamar justo antes de borrar. */
  checkpoint(): Uint8Array {
    const bytes = this.db.export()
    this.db.run('PRAGMA foreign_keys = ON') // export() las apaga
    return bytes
  }

  /** Después de borrar: deja disponible el "Deshacer" para ese borrado. */
  setUndo(bytes: Uint8Array): void {
    this.undoPoint = { bytes, after: this.writes }
  }

  canUndo(): boolean {
    return !!this.undoPoint && this.undoPoint.after === this.writes
  }

  undo(): void {
    if (!this.undoPoint) throw new Error('No hay nada para deshacer.')
    if (!this.canUndo()) {
      this.undoPoint = null
      throw new Error('Ya hubo otros cambios después del borrado: no se puede deshacer.')
    }
    const bytes = this.undoPoint.bytes
    this.undoPoint = null
    this.db.close()
    this.db = new this.SQL.Database(bytes)
    this.db.run('PRAGMA foreign_keys = ON')
    this.writes++
    this.save()
  }

  lastId(): number {
    return Number(this.get<{ id: number }>('SELECT last_insert_rowid() AS id')!.id)
  }

  /** Ejecuta fn dentro de una transacción y guarda en disco al terminar. */
  transaction<T>(fn: () => T, persist = true): T {
    this.writes++
    this.db.run('BEGIN')
    try {
      const result = fn()
      this.db.run('COMMIT')
      if (persist) this.save()
      return result
    } catch (e) {
      this.db.run('ROLLBACK')
      throw e
    }
  }

  /** Escritura atómica: primero a un temporal y después se renombra. */
  save(): void {
    const data = this.db.export()
    // export() apaga las claves foráneas en sql.js; las volvemos a prender
    this.db.run('PRAGMA foreign_keys = ON')
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    fs.writeFileSync(tmp, Buffer.from(data))
    fs.renameSync(tmp, this.file)
  }

  /** Reemplaza la base actual por otra (restaurar respaldo). */
  async replaceWith(bytes: Uint8Array, wasmPath: string): Promise<void> {
    const SQL = await initSqlJs({ locateFile: () => wasmPath })
    const candidate = new SQL.Database(bytes)
    // validación mínima: tiene que ser una base de esta app
    const ok = candidate.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='students'")
    if (!ok.length) {
      candidate.close()
      throw new Error('El archivo no es un respaldo válido de la app.')
    }
    this.db.close()
    this.db = candidate
    this.migrate()
    this.save()
  }
}
