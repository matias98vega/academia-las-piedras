// Datos de prueba para mostrar y probar la app. Todo lo que se crea queda marcado
// (notas internas del alumno = DEMO_MARK) para poder borrarlo después sin tocar datos reales.

import { addDays, nextOpenDay } from '@shared/agenda'
import type { Repo } from './repo'

export const DEMO_MARK = 'Alumno de prueba'

const W = [2, 9, 8, 7, 6, 3, 4]
/** Agrega el dígito verificador a un número de cédula. */
function ci(body: number): string {
  const b = String(body).padStart(7, '0')
  const s = b.split('').reduce((a, n, i) => a + Number(n) * W[i], 0)
  return String(body) + ((10 - (s % 10)) % 10)
}

const COMMENTS = [
  'No controla bien el vehículo todavía.',
  'Mejoró el arranque. Repetir señalización.',
  '',
  'Buen manejo en calle de doble sentido.',
  'Practicar más el atraque.',
  'Muy buena clase, se lo nota más seguro.',
  'Cuidado con la preferencia en los cruces.',
  '',
  'Listo para la evaluación.',
  'Repasar marcha atrás en pista.'
]

// cédula, nombre, apellido, categoría, celular, clases contratadas, clases hechas, último resumen enviado
const STUDENTS: [number, string, string, string, string, number, number, boolean][] = [
  [4512337, 'Lucía', 'Fernández', 'A', '099 123 456', 20, 6, false],
  [5203118, 'Martín', 'Silva', 'A', '098 555 111', 10, 9, true],
  [3987650, 'Sofía', 'Rodríguez', 'B', '091 234 567', 10, 2, false],
  [6011442, 'Bruno', 'Pereira', 'G1', '094 876 543', 5, 5, true],
  [4776209, 'Valentina', 'Gómez', 'A', '097 333 222', 10, 9, true],
  [5640871, 'Diego', 'Martínez', 'A', '092 444 888', 10, 1, true],
  [5333120, 'Camila', 'Suárez', 'A', '', 10, 0, true],
  [4890556, 'Joaquín', 'Acosta', 'A', '095 111 999', 10, 4, false]
]

export function hasDemoData(repo: Repo): boolean {
  return repo.studentsList({ status: 'all' }).some((s) => s.notes === DEMO_MARK)
}

export function removeDemoData(repo: Repo): number {
  const demo = repo.studentsList({ status: 'all' }).filter((s) => s.notes === DEMO_MARK)
  for (const s of demo) repo.studentDelete(s.ci)
  return demo.length
}

export function loadDemoData(repo: Repo, today: string): void {
  if (hasDemoData(repo)) throw new Error('Los datos de prueba ya están cargados.')
  const existing = new Set(repo.studentsList({ status: 'all' }).map((s) => s.ci))
  const cats = Object.fromEntries(repo.catalogList('categories', true).map((c) => [c.name, c.id]))
  const firstCat = repo.catalogList('categories')[0]?.id ?? null
  const cat = (name: string) => cats[name] ?? firstCat
  const items = repo.catalogList('eval_items')
  const instructors = repo.catalogList('instructors')
  const types = repo.catalogList('class_types')
  const vehicles = repo.catalogList('vehicles')
  const maneuvers = new Set(['Cambio de frente', 'Atraque', 'Marcha atrás'])
  const typeFor = (k: number) => (([3, 8, 13].includes(k) ? types[1] : [4, 9, 14].includes(k) ? types[2] : types[0]) ?? types[0])?.id ?? null
  // paquetes de ejemplo (solo si la academia todavía no cargó los suyos)
  if (!repo.pricePackagesList(true).length) {
    const auto = [cats['A'], cats['B']].filter(Boolean) as number[]
    const moto = [cats['G1']].filter(Boolean) as number[]
    const pk = (name: string, quantity: number, price: number, perClass: boolean, categoryIds: number[]) =>
      repo.pricePackageSave({ name, quantity, price, perClass, categoryIds, active: true })
    pk('Paquete 5 clases', 5, 3500, false, auto)
    pk('Paquete 10 clases', 10, 6000, false, auto)
    pk('Paquete 20 clases', 20, 11000, false, auto)
    pk('Clase suelta', 1, 750, true, auto)
    pk('Paquete 5 clases moto', 5, 2500, false, moto)
    pk('Clase suelta moto', 1, 550, true, moto)
  }
  const priceFor = (catName: string, n: number): [number, string] => {
    const moto = catName === 'G1'
    if (moto) return n === 5 ? [2500, 'Paquete 5 clases moto'] : [n * 550, 'Clase suelta moto']
    return n === 5 ? [3500, 'Paquete 5 clases'] : n === 10 ? [6000, 'Paquete 10 clases'] : n === 20 ? [11000, 'Paquete 20 clases'] : [n * 750, 'Clase suelta']
  }
  let seed = 7
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280

  for (const [body, first, last, catName, phone, contracted, done, lastSent] of STUDENTS) {
    const id = ci(body)
    if (existing.has(id)) continue // por las dudas, nunca pisar un alumno real
    const [price, packageName] = priceFor(catName, contracted)
    // certificado médico de hace entre 60 y 175 días
    const certAgo = [175, 120, 60, 168, 150, 90, 30, 185][STUDENTS.findIndex((x) => x[0] === body)] ?? 90
    repo.studentSave({
      ci: id,
      firstName: first,
      lastName: last,
      categoryId: cat(catName),
      phone,
      email: '',
      notes: DEMO_MARK,
      active: true,
      initialClasses: contracted,
      initialPrice: price,
      initialPackageName: packageName,
      certDate: addDays(today, -certAgo)
    })
    // pagos: unos pagaron todo, otros una parte y otros nada
    const paidShare = [0.5, 1, 0, 1, 0.8, 0.3, 1, 0][STUDENTS.findIndex((x) => x[0] === body)] ?? 0
    if (paidShare > 0) {
      repo.paymentSave({ studentCi: id, date: addDays(today, -done * 2 - 2), amount: Math.round((price * paidShare) / 50) * 50, method: paidShare === 1 ? 'Transferencia' : 'Efectivo', note: paidShare === 1 ? '' : 'Seña' })
    }
    for (let k = 1; k <= done; k++) {
      const date = addDays(today, -(done - k) * 2 - 1)
      const type = typeFor(k)
      const level = Math.min(10, 1 + k * 0.6)
      const lessonId = repo.lessonSave({
        studentCi: id,
        number: k,
        date,
        categoryId: cat(catName),
        classTypeId: type,
        instructorId: instructors[k % instructors.length]?.id ?? null,
        hours: 1,
        comment: COMMENTS[(k + body) % COMMENTS.length],
        scores: items.map((it) => ({
          itemId: it.id,
          score: maneuvers.has(it.name) && k < 4 ? null : Math.round(Math.max(1, Math.min(10, level + (rnd() - 0.5) * 2)) * 2) / 2
        }))
      })
      if (k < done || lastSent) repo.markSent(lessonId, 'whatsapp')
    }
  }

  // Valentina además hace el curso de moto
  const vale = ci(4776209)
  if (!existing.has(vale) && cats['G1']) {
    repo.packageAdd(vale, cats['G1'], 5, 'Curso de moto', 3000)
    repo.permitSave(vale, cats['G1'], addDays(today, -40), null)
    for (let k = 1; k <= 2; k++) {
      const lid = repo.lessonSave({
        studentCi: vale,
        number: k,
        date: addDays(today, -4 + k),
        categoryId: cats['G1'],
        classTypeId: types[0]?.id ?? null,
        instructorId: instructors[1]?.id ?? instructors[0]?.id ?? null,
        hours: 1,
        comment: k === 1 ? 'Primera clase de moto: buen equilibrio.' : '',
        scores: items.map((it) => ({ itemId: it.id, score: maneuvers.has(it.name) ? null : 2 + k }))
      })
      repo.markSent(lid, 'whatsapp')
    }
  }

  // agenda: el próximo día hábil bien cargado y algunos turnos los días siguientes
  const hours = repo.settingsGet().workingHours
  const d1 = nextOpenDay(today, hours)
  const d2 = nextOpenDay(d1, hours)
  const d3 = nextOpenDay(d2, hours)
  const veh = (i: number) => vehicles[i]?.id ?? vehicles[0]?.id ?? null
  const ins = (i: number) => instructors[i]?.id ?? instructors[0]?.id ?? null
  const plan: [number, string, string, number, number, number, string, boolean][] = [
    // alumno, día, hora, duración, instructor, vehículo, categoría, confirmado
    [4512337, d1, '08:00', 60, 0, 0, 'A', true],
    [5203118, d1, '09:00', 60, 0, 0, 'A', true],
    [4776209, d1, '09:00', 60, 1, 1, 'G1', true],
    [3987650, d1, '10:30', 90, 1, 0, 'B', false],
    [4890556, d1, '12:00', 60, 0, 0, 'A', true],
    [6011442, d1, '14:00', 60, 1, 1, 'G1', true],
    [5640871, d1, '15:00', 60, 0, 0, 'A', false],
    [5333120, d2, '10:00', 60, 0, 0, 'A', false],
    [4512337, d2, '09:00', 60, 1, 0, 'A', true],
    [5203118, d3, '11:00', 60, 0, 0, 'A', false]
  ]
  // pruebas: Bruno ya terminó moto (solo práctico) y Martín rinde por primera vez.
  // Ya pasaron: Diego no aprobó el práctico la semana pasada y a Valentina le falta cargar el resultado.
  const exams: [number, string, string, number, number, string, 'theory_practice' | 'practice', 'failed'?][] = [
    [6011442, d1, '11:00', 60, 1, 'G1', 'practice'],
    [5203118, d2, '08:00', 90, 0, 'A', 'theory_practice'],
    [5640871, addDays(today, -7), '09:00', 90, 0, 'A', 'theory_practice', 'failed'],
    [4776209, addDays(today, -1), '08:00', 90, 1, 'A', 'theory_practice']
  ]
  // la instancia como en la pizarra: primera vez (teórico y práctico) o repite el práctico
  const instances = repo.catalogList('exam_instances')
  const instanceFor = (mode: 'theory_practice' | 'practice') => instances.find((x) => x.name === (mode === 'practice' ? 'RP/Prac' : 'Pv'))?.id ?? null
  for (const [body, date, start, duration, i, catName, examMode, result] of exams) {
    const id = ci(body)
    if (existing.has(id)) continue
    const cid = cat(catName)
    const vehicle = vehicles.find((v) => !v.categoryIds?.length || (cid !== null && v.categoryIds.includes(cid)))
    try {
      const a = repo.appointmentSave({ kind: 'exam', examMode, examInstanceId: instanceFor(examMode), studentCi: id, date, start, duration, categoryId: cid, instructorId: ins(i), vehicleId: vehicle?.id ?? null, classTypeId: null, notes: 'Presentarse 15 minutos antes, con la cédula' })
      repo.appointmentMarkSent(a.id, 'appointment')
      if (result) repo.examSetResult(a.id, result, 'practice', false, today)
    } catch {
      /* se saltea si choca */
    }
  }
  for (const [body, date, start, duration, i, v, catName, confirmed] of plan) {
    const id = ci(body)
    if (existing.has(id)) continue
    try {
      const a = repo.appointmentSave({ studentCi: id, date, start, duration, categoryId: cat(catName), instructorId: ins(i), vehicleId: veh(v), classTypeId: types[0]?.id ?? null, notes: '' })
      if (confirmed) repo.appointmentMarkSent(a.id, 'appointment')
    } catch {
      /* si choca con un turno real, ese turno de prueba se saltea */
    }
  }
}
