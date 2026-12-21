// Historia de la academia para la demo web: unos 14 meses de alumnos, clases, faltas, pruebas,
// pagos y gastos, así las estadísticas y la contabilidad tienen con qué mostrarse.
// Se carga una sola vez al arrancar la demo de cero (después de loadDemoData), con nombres
// inventados para los instructores y los vehículos. Todo determinístico (misma semilla, mismos datos).
import { addDays, weekdayIndex } from '@shared/agenda'
import type { Store } from '@main/db'
import type { Repo } from '@main/repo'
import { DEMO_MARK } from '@main/demo'

const INSTRUCTORS = ['Gonzalo', 'Natalia', 'Rodrigo']
const VEHICLES: [string, string[]][] = [
  ['VW Gol', ['A', 'B']],
  ['Honda Wave', ['G1', 'G2', 'G3']],
  ['Chevrolet Onix', ['A', 'B']]
]
const PARTNERS = ['Fernanda Rivas', 'Pablo Rivas']

const FIRST = [
  'Agustina', 'Mateo', 'Florencia', 'Santiago', 'Micaela', 'Nicolás', 'Paula', 'Federico', 'Carolina', 'Facundo',
  'Rocío', 'Ignacio', 'Julieta', 'Emiliano', 'Victoria', 'Tomás', 'Antonella', 'Leandro', 'Brenda', 'Maximiliano',
  'Josefina', 'Thiago', 'Milagros', 'Gastón', 'Belén', 'Andrés', 'Romina', 'Sebastián', 'Natalia', 'Franco',
  'Ana Laura', 'Rodrigo', 'Lorena', 'Matías', 'Ximena', 'Germán', 'Valeria', 'Alejandro', 'Daniela', 'Pablo',
  'Eugenia', 'Marcos', 'Celeste', 'Hernán', 'Sabrina', 'Ezequiel', 'Melina', 'Cristian', 'Lucía', 'Bruno'
]
const LAST = [
  'Álvarez', 'Benítez', 'Cabrera', 'Duarte', 'Espinosa', 'Ferreira', 'García', 'Hernández', 'Ibarra', 'Jiménez',
  'López', 'Méndez', 'Núñez', 'Olivera', 'Pintos', 'Quintana', 'Ramos', 'Sosa', 'Techera', 'Umpiérrez',
  'Vázquez', 'Correa', 'De León', 'Bentancor', 'Machado', 'Rosas', 'Cardozo', 'Píriz', 'Silveira', 'Morales'
]
const COMMENTS = [
  '',
  'Buen avance, más seguro en las rotondas.',
  'Repasar señalización antes de doblar.',
  '',
  'Le cuesta el arranque en repecho.',
  'Muy buena clase.',
  'Practicar estacionamiento en paralelo.',
  '',
  'Mejoró mucho la marcha atrás.',
  'Atento a la preferencia en los cruces.'
]
const W = [2, 9, 8, 7, 6, 3, 4]
function ci(body: number): string {
  const b = String(body).padStart(7, '0')
  const s = b.split('').reduce((a, n, i) => a + Number(n) * W[i], 0)
  return String(body) + ((10 - (s % 10)) % 10)
}
/** Alumnos nuevos por mes: más en el verano (diciembre a marzo), menos en el invierno. */
const PER_MONTH = [6, 6, 5, 5, 4, 4, 4, 4, 5, 5, 5, 6] // enero … diciembre

export function loadDemoHistory(repo: Repo, store: Store, today: string): void {
  // mientras se carga, no se guarda en cada paso (miles de escrituras): una sola vez al final
  const save = store.save.bind(store)
  store.save = () => {}
  try {
    build(repo, store, today)
  } finally {
    store.save = save
  }
  store.save()
}

function build(repo: Repo, store: Store, today: string): void {
  let seed = 20261
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]

  // ---------- instructores, vehículos y socios inventados ----------
  const oldIns = repo.catalogList('instructors', true)
  INSTRUCTORS.forEach((name, i) => repo.catalogSave('instructors', { id: oldIns[i]?.id, name, active: true }))
  const cats = Object.fromEntries(repo.catalogList('categories', true).map((c) => [c.name, c.id]))
  const oldVeh = repo.catalogList('vehicles', true)
  VEHICLES.forEach(([name, cs], i) =>
    repo.catalogSave('vehicles', { id: oldVeh[i]?.id, name, active: true, categoryIds: cs.map((c) => cats[c]).filter(Boolean) as number[] })
  )
  if (!repo.catalogList('partners', true).length) PARTNERS.forEach((name) => repo.catalogSave('partners', { name, active: true }))
  const ins = repo.catalogList('instructors').map((x) => x.id)
  const veh = repo.catalogList('vehicles').map((x) => x.id) // [Gol, Wave, Onix]
  const items = repo.catalogList('eval_items')
  const types = repo.catalogList('class_types')
  const instances = repo.catalogList('exam_instances')
  const instance = (name: string) => instances.find((x) => x.name === name)?.id ?? null
  const maneuvers = new Set(['Cambio de frente', 'Atraque', 'Marcha atrás'])

  // ---------- agenda ocupada: no repetir instructor, vehículo ni alumno a la misma hora ----------
  const used = new Set<string>()
  const free = (keys: string[]) => keys.every((k) => !used.has(k))
  const take = (keys: string[]) => keys.forEach((k) => used.add(k))
  for (const a of repo.appointmentsList({ from: addDays(today, -500), to: addDays(today, 60) })) {
    const from = Number(a.start.slice(0, 2))
    for (let h = from; h * 60 < from * 60 + Number(a.start.slice(3, 5)) + a.duration; h++) {
      const hh = String(h).padStart(2, '0')
      take([`i${a.instructorId}|${a.date}|${hh}`, `v${a.vehicleId}|${a.date}|${hh}`])
    }
    take([`s${a.studentCi}|${a.date}`])
  }
  const isOpen = (d: string) => weekdayIndex(d) < 6
  /** Un horario libre ese día para ese instructor y vehículo (o null). */
  const slot = (date: string, instructor: number, vehicle: number, student: string, hours = 1): string | null => {
    const last = (weekdayIndex(date) === 5 ? 13 : 20) - hours
    const start = 8 + Math.floor(rnd() * (last - 7))
    for (let k = 0; k <= last - 8; k++) {
      const h = 8 + ((start - 8 + k) % (last - 7))
      const hh = String(h).padStart(2, '0')
      const keys = [`s${student}|${date}`]
      for (let x = 0; x < hours; x++) {
        const hx = String(h + x).padStart(2, '0')
        keys.push(`i${instructor}|${date}|${hx}`, `v${vehicle}|${date}|${hx}`)
      }
      if (free(keys)) {
        take(keys)
        return `${hh}:00`
      }
    }
    return null
  }
  const nextOpen = (d: string) => {
    let x = d
    while (!isOpen(x)) x = addDays(x, 1)
    return x
  }

  // ---------- alumnos mes a mes ----------
  const start = addDays(today, -420)
  const existing = new Set(repo.studentsList({ status: 'all' }).map((s) => s.ci))
  const methods: [string, 'cash' | 'transfer' | 'debit' | 'credit'][] = [
    ['Efectivo', 'cash'],
    ['Efectivo', 'cash'],
    ['BROU', 'transfer'],
    ['BBVA', 'transfer'],
    ['Itaú', 'transfer'],
    ['Mercado Pago', 'transfer'],
    ['Visa', 'credit'],
    ['Mastercard', 'debit']
  ]
  let body = 4_100_000
  let n = 0
  let voucher = 104_200
  const classesByMonthIns = new Map<string, number>()

  for (let month = start.slice(0, 7); month <= today.slice(0, 7); month = addDays(`${month}-28`, 7).slice(0, 7)) {
    const mm = Number(month.slice(5, 7))
    const count = PER_MONTH[mm - 1] + Math.floor(rnd() * 3) - 1
    for (let s = 0; s < count; s++) {
      const joined = `${month}-${String(1 + Math.floor(rnd() * 27)).padStart(2, '0')}`
      if (joined < start || joined > addDays(today, -3)) continue
      body += 1000 + Math.floor(rnd() * 90_000)
      const id = ci(body)
      if (existing.has(id)) continue
      const first = FIRST[n % FIRST.length]
      const last = `${LAST[(n * 7) % LAST.length]}${rnd() < 0.3 ? ' ' + pick(LAST) : ''}`
      n++
      const r = rnd()
      const catName = r < 0.72 ? 'A' : r < 0.82 ? 'B' : 'G1'
      const moto = catName === 'G1'
      const cid = cats[catName] ?? cats['A']
      const qr = rnd()
      const [qty, price, pkg] = moto
        ? qr < 0.7 ? [5, 2500, 'Paquete 5 clases moto'] : [3, 1650, 'Clase suelta moto']
        : qr < 0.5 ? [10, 6000, 'Paquete 10 clases'] : qr < 0.75 ? [20, 11000, 'Paquete 20 clases'] : qr < 0.92 ? [5, 3500, 'Paquete 5 clases'] : [4, 3000, 'Clase suelta']
      repo.studentSave({
        ci: id,
        firstName: first,
        lastName: last,
        categoryId: cid,
        phone: `09${1 + Math.floor(rnd() * 9)} ${String(100 + Math.floor(rnd() * 900))} ${String(100 + Math.floor(rnd() * 900))}`,
        email: '',
        notes: DEMO_MARK,
        active: true,
        initialClasses: qty,
        initialPrice: price,
        initialPackageName: pkg,
        certDate: addDays(joined, -Math.floor(rnd() * 20))
      })
      const stamp = `${joined}T${String(9 + Math.floor(rnd() * 9)).padStart(2, '0')}:15:00.000Z`
      store.run('UPDATE students SET created_at = ?, updated_at = ? WHERE ci = ?', [stamp, stamp, id])

      // pagos: al contado (a veces con descuento) o en dos veces
      const [method, kind] = pick(methods)
      const pay = (date: string, amount: number, note: string, discount: number | null = null) => {
        if (date > today) return
        repo.paymentSave({
          studentCi: id,
          date,
          amount,
          method,
          methodKind: kind,
          categoryId: cid,
          note,
          voucher: kind === 'debit' || kind === 'credit' ? String(voucher++) : '',
          baseAmount: discount ? amount : null,
          discountPercent: discount
        })
      }
      const pr = rnd()
      if (pr < 0.2) pay(joined, price, '', rnd() < 0.6 ? 10 : 15)
      else if (pr < 0.65) pay(joined, price, '')
      else {
        pay(joined, Math.round(price / 2 / 50) * 50, 'Seña')
        pay(addDays(joined, 14 + Math.floor(rnd() * 10)), price - Math.round(price / 2 / 50) * 50, 'Saldo')
      }

      // clases: dos o tres por semana con su instructor (a veces lo cubre otro)
      const main = ins[Math.floor(rnd() * ins.length)]
      const vehicleFor = (i: number) => (moto ? veh[1] : i === ins[2] ? veh[2] : veh[0])
      let date = nextOpen(addDays(joined, 1 + Math.floor(rnd() * 4)))
      let number = 0
      let lastClass = joined
      for (let k = 1; k <= qty; k++) {
        if (date >= today) break
        const instructor = rnd() < 0.15 ? pick(ins) : main
        const time = slot(date, instructor, vehicleFor(instructor), id)
        if (time) {
          const appt = repo.appointmentSave({ studentCi: id, date, start: time, duration: 60, categoryId: cid, instructorId: instructor, vehicleId: vehicleFor(instructor), classTypeId: types[0]?.id ?? null, notes: '' })
          repo.appointmentMarkSent(appt.id, 'appointment')
          if (rnd() < 0.05) {
            // no vino: a veces se le descuenta la clase
            repo.appointmentMarkNoShow(appt.id, rnd() < 0.5, today)
          } else {
            number++
            const level = Math.min(10, 2 + (number / qty) * 7.5)
            const lessonId = repo.lessonSave({
              studentCi: id,
              number,
              date,
              categoryId: cid,
              classTypeId: (number === qty ? types[1] : number % 4 === 0 ? types[2] : types[0])?.id ?? null,
              instructorId: instructor,
              hours: 1,
              comment: pick(COMMENTS),
              scores: items.map((it) => ({
                itemId: it.id,
                score: maneuvers.has(it.name) && number < 3 ? null : Math.round(Math.max(1, Math.min(10, level + (rnd() - 0.5) * 2.5)) * 2) / 2
              }))
            })
            repo.markSent(lessonId, 'whatsapp')
            repo.appointmentSetStatus(appt.id, 'done', lessonId)
            lastClass = date
            const key = `${date.slice(0, 7)}|${instructor}`
            classesByMonthIns.set(key, (classesByMonthIns.get(key) ?? 0) + 1)
          }
        }
        date = nextOpen(addDays(date, 2 + Math.floor(rnd() * 3)))
      }
      // los que siguen con clases: la próxima ya agendada (algunos quedan "sin próxima clase")
      if (number < qty && date >= today && rnd() < 0.8) {
        for (let k = 0; k < 2 && number + k < qty; k++) {
          const d = k === 0 ? date : nextOpen(addDays(date, 2 + Math.floor(rnd() * 2)))
          const time = slot(d, main, vehicleFor(main), id)
          if (!time) continue
          const appt = repo.appointmentSave({ studentCi: id, date: d, start: time, duration: 60, categoryId: cid, instructorId: main, vehicleId: vehicleFor(main), classTypeId: types[0]?.id ?? null, notes: '' })
          if (rnd() < 0.7) repo.appointmentMarkSent(appt.id, 'appointment')
        }
        continue
      }
      // clases sueltas: hace más de un mes que terminaron, quedan como finalizados
      if (qty < 5) {
        if (number >= qty && lastClass < addDays(today, -30)) store.run('UPDATE students SET active = 0 WHERE ci = ?', [id])
        continue
      }

      // prueba: los que terminaron las clases hace más de una semana ya rindieron
      if (number < qty - 1) continue
      const examDate = nextOpen(addDays(lastClass, 5 + Math.floor(rnd() * 6)))
      if (examDate > addDays(today, -2)) continue
      const exam = (d: string, mode: 'theory_practice' | 'practice', inst: string) => {
        const t = slot(d, main, vehicleFor(main), id, 2)
        if (!t) return null
        const a = repo.appointmentSave({ kind: 'exam', examMode: mode, examInstanceId: instance(inst), studentCi: id, date: d, start: t, duration: 90, categoryId: cid, instructorId: main, vehicleId: vehicleFor(main), classTypeId: null, notes: 'Presentarse 15 minutos antes, con la cédula' })
        repo.appointmentMarkSent(a.id, 'appointment')
        return a
      }
      const first1 = exam(examDate, moto ? 'practice' : 'theory_practice', moto ? 'Pv/St' : 'Pv')
      if (!first1) continue
      if (rnd() < 0.72) {
        repo.examSetResult(first1.id, 'passed', null, true, today)
        continue
      }
      // no aprobó: unas clases más y vuelve a rendir
      const part = rnd() < 0.75 ? 'practice' : 'theory'
      repo.examSetResult(first1.id, 'failed', part, false, today)
      const retry = nextOpen(addDays(examDate, 14 + Math.floor(rnd() * 10)))
      if (retry > addDays(today, -2)) continue
      if (part === 'practice') {
        repo.packageAdd(id, cid, 2, 'Clases extra antes de repetir', moto ? 1100 : 1500, 'Clase suelta')
        pay(addDays(examDate, 2), moto ? 1100 : 1500, 'Clases extra')
      }
      const second = exam(retry, part === 'practice' ? 'practice' : 'theory_practice', part === 'practice' ? 'RP/Prac' : 'RP/Teo')
      if (second) repo.examSetResult(second.id, rnd() < 0.85 ? 'passed' : 'failed', 'practice', true, today)
    }
  }

  // los resúmenes se mandaron el día de la clase (no hoy)
  store.run("UPDATE sends SET sent_at = (SELECT date FROM lessons WHERE lessons.id = sends.lesson_id) || 'T21:00:00.000Z' WHERE sent_at > (SELECT date FROM lessons WHERE lessons.id = sends.lesson_id) || 'T23:59'")

  // ---------- contabilidad: gastos e ingresos de cada mes ----------
  const exp = Object.fromEntries(repo.catalogList('expense_categories', true).map((c) => [c.name, c.id]))
  const inc = Object.fromEntries(repo.catalogList('income_categories', true).map((c) => [c.name, c.id]))
  const partners = repo.catalogList('partners').map((p) => p.id)
  const entry = (kind: 'income' | 'expense' | 'deposit' | 'withdrawal', date: string, amount: number, category: string | number | null, description: string, method: string, extra: { toMethod?: string; invoice?: string } = {}) => {
    if (date > today) return
    const categoryId = typeof category === 'number' ? category : category ? ((kind === 'income' ? inc : exp)[category] ?? null) : null
    try {
      repo.accountingSave({ kind, date, amount: Math.round(amount), categoryId, description, method, note: '', ...extra })
    } catch {
      /* si falta el tipo, se saltea */
    }
  }
  let invoice = 2310
  for (let month = start.slice(0, 7); month <= today.slice(0, 7); month = addDays(`${month}-28`, 7).slice(0, 7)) {
    const d = (day: number) => `${month}-${String(day).padStart(2, '0')}`
    const fuel = () => 900 + rnd() * 700
    for (const day of [3, 10, 17, 24]) entry('expense', d(day), fuel(), 'Combustible', pick(['ANCAP Las Piedras', 'Estación DUCSA', 'ANCAP ruta 5']), 'Visa', { invoice: `A-${invoice++}` })
    entry('expense', d(5), 7500, 'Alquiler', 'Alquiler del local', 'BROU')
    entry('expense', d(8), 1800 + rnd() * 600, 'Luz, agua e internet', 'UTE, OSE y Antel', 'Mercado Pago')
    entry('expense', d(8), 690, 'Teléfono', 'Celular de la academia', 'Mercado Pago')
    entry('expense', d(12), 3900, 'Impuestos y aportes (BPS, DGI)', 'Aportes BPS', 'BROU')
    // honorarios: por clase dada el mes anterior
    const prev = addDays(`${month}-01`, -1).slice(0, 7)
    INSTRUCTORS.forEach((name, i) => {
      const classes = classesByMonthIns.get(`${prev}|${ins[i]}`) ?? 0
      if (classes) entry('expense', d(2), classes * 130, 'Sueldos y honorarios', `Honorarios ${name} (${classes} clases)`, 'BBVA')
    })
    if (rnd() < 0.35) entry('expense', d(15 + Math.floor(rnd() * 10)), 1500 + rnd() * 4000, 'Mantenimiento y reparaciones', pick(['Service del Gol', 'Cubiertas Onix', 'Service de la moto', 'Pastillas de freno', 'Cambio de aceite']), 'Efectivo', { invoice: `B-${invoice++}` })
    if (['01', '04', '07', '10'].includes(month.slice(5))) entry('expense', d(6), 6200, 'Seguros', 'Seguro de los vehículos (trimestre)', 'BBVA')
    if (rnd() < 0.4) entry('expense', d(20), 700 + rnd() * 1100, 'Publicidad', pick(['Publicidad en Instagram', 'Volantes', 'Cartel nuevo']), 'Mercado Pago')
    if (rnd() < 0.5) entry('expense', d(9), 300 + rnd() * 700, 'Útiles y papelería', 'Planillas e impresiones', 'Efectivo')
    entry('expense', d(28), 180 + rnd() * 120, 'Comisiones bancarias', 'Comisión mensual', 'BROU')
    for (let k = 0; k < 2 + Math.floor(rnd() * 4); k++) entry('income', d(4 + Math.floor(rnd() * 22)), 1500, 'Alquiler de vehículo para examen', 'Auto para la prueba', 'Efectivo')
    if (rnd() < 0.5) entry('income', d(18), 450, 'Venta de material', 'Manual del conductor', 'Efectivo')
    entry('deposit', d(26), 15000 + Math.round(rnd() * 10) * 1000, null, 'Depósito del efectivo', 'Efectivo', { toMethod: 'BROU' })
    if (partners.length && rnd() < 0.6) entry('withdrawal', d(27), 8000 + Math.round(rnd() * 8) * 1000, pick(partners), 'Retiro', 'BROU')
  }
}
