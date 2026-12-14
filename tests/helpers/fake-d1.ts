// Una base D1 de Cloudflare de mentira, sobre sql.js (el mismo SQLite que usa la app), para
// probar el servidor de licencias sin subirlo.

import fs from 'node:fs'
import { createRequire } from 'node:module'
import initSqlJs, { type Database } from 'sql.js'
import type { D1Database, D1PreparedStatement, D1Result } from '../../server/src/types'

const require = createRequire(import.meta.url)

class Stmt implements D1PreparedStatement {
  constructor(
    private readonly db: Database,
    private readonly sql: string,
    private readonly params: unknown[] = []
  ) {}
  bind(...values: unknown[]): D1PreparedStatement {
    return new Stmt(this.db, this.sql, values.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v)))
  }
  private rows<T>(): T[] {
    const st = this.db.prepare(this.sql)
    try {
      st.bind(this.params as never)
      const out: T[] = []
      while (st.step()) out.push(st.getAsObject() as T)
      return out
    } finally {
      st.free()
    }
  }
  async first<T>(): Promise<T | null> {
    return this.rows<T>()[0] ?? null
  }
  async all<T>(): Promise<D1Result<T>> {
    return { results: this.rows<T>() }
  }
  async run(): Promise<D1Result> {
    this.rows()
    return { results: [], meta: { changes: this.db.getRowsModified() } }
  }
}

export async function fakeD1(): Promise<D1Database> {
  const SQL = await initSqlJs({ locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm') })
  const db = new SQL.Database()
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(fs.readFileSync(new URL('../../server/schema.sql', import.meta.url), 'utf8'))
  return {
    prepare: (sql) => new Stmt(db, sql),
    batch: async (stmts) => Promise.all(stmts.map((s) => s.run()))
  }
}
