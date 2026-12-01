import type { ExamFailedPart, ExamMode, ExamResult } from './types'
import { EXAM_FAILED_PART_LABELS, EXAM_MODE_LABELS } from './types'
import { formatCi, formatDate, formatPhone, formatScore } from './format'

/**
 * Ficha del alumno para imprimir o mandar en PDF: datos, avance del curso, la planilla de notas
 * (una fila por clase, una columna por ítem, como la planilla de papel) y las pruebas.
 * El proceso main la convierte en PDF con printToPDF (ver `studentPdf` en src/main/api.ts).
 */
export interface StudentSheet {
  academy: string
  /** Logo como data URL (lo manda el renderer); sin logo, va solo el nombre. */
  logo: string | null
  countryCode: string
  generatedOn: string // YYYY-MM-DD
  student: { ci: string; firstName: string; lastName: string; phone: string; active: boolean }
  categoryName: string | null
  course: { done: number; contracted: number; missed: number } | null
  permitExpires: string | null
  scoreMin: number
  scoreMax: number
  items: { id: number; name: string }[]
  lessons: {
    number: number
    date: string
    classTypeName: string | null
    instructorName: string | null
    scores: Record<number, number | null>
    comment: string
  }[]
  exams: { date: string; mode: ExamMode | null; result: ExamResult | null; failedPart: ExamFailedPart | null }[]
  /** Si se muestran los comentarios del instructor (en la configuración son internos por defecto). */
  showComments: boolean
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Promedio de los puntajes cargados de un ítem (los "no se practicó" no cuentan). */
export function itemAverage(sheet: StudentSheet, itemId: number): number | null {
  const vals = sheet.lessons.map((l) => l.scores[itemId]).filter((v): v is number => typeof v === 'number')
  if (!vals.length) return null
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10
}

/** Nombre de archivo sugerido: "Ficha - Lucía Fernández (A).pdf" */
export function studentSheetFileName(sheet: StudentSheet): string {
  const name = `${sheet.student.firstName} ${sheet.student.lastName}`.replace(/[\\/:*?"<>|]/g, '').trim()
  return `Ficha - ${name}${sheet.categoryName ? ` (${sheet.categoryName})` : ''}.pdf`
}

export function studentSheetHtml(sheet: StudentSheet): string {
  const s = sheet.student
  const used = sheet.items.filter((it) => sheet.lessons.some((l) => l.scores[it.id] !== undefined))
  const items = used.length ? used : sheet.items
  const cell = (v: number | null | undefined) => (v === undefined || v === null ? '<span class="na">—</span>' : esc(formatScore(v)))
  const facts: [string, string][] = [
    ['Cédula', formatCi(s.ci)],
    ['Celular', s.phone ? formatPhone(s.phone, sheet.countryCode) : '—'],
    ['Categoría', sheet.categoryName ?? '—'],
    ['Clases', sheet.course ? `${sheet.course.done} de ${sheet.course.contracted}${sheet.course.missed ? ` (${sheet.course.missed} por faltas)` : ''}` : String(sheet.lessons.length)],
    ...(sheet.permitExpires ? ([[sheet.permitExpires < sheet.generatedOn ? 'Permiso venció' : 'Permiso vence', formatDate(sheet.permitExpires)]] as [string, string][]) : []),
    ['Estado', s.active ? 'Activo' : 'Finalizado']
  ]
  const progress = sheet.course && sheet.course.contracted ? Math.min(100, Math.round((sheet.course.done / sheet.course.contracted) * 100)) : null

  const table = sheet.lessons.length
    ? `<table class="grid">
  <thead><tr>
    <th class="n">N°</th><th class="d">Fecha</th><th class="t">Tipo</th><th class="t">Instructor</th>
    ${items.map((it) => `<th class="it"><div>${esc(it.name)}</div></th>`).join('')}
  </tr></thead>
  <tbody>
    ${sheet.lessons
      .map(
        (l) => `<tr>
      <td class="n">${l.number}</td><td class="d">${esc(formatDate(l.date, true))}</td>
      <td class="t">${esc(l.classTypeName ?? '—')}</td><td class="t">${esc(l.instructorName ?? '—')}</td>
      ${items.map((it) => `<td class="sc">${cell(l.scores[it.id])}</td>`).join('')}
    </tr>`
      )
      .join('')}
  </tbody>
  <tfoot><tr>
    <td colspan="4" class="avg-label">Promedio</td>
    ${items.map((it) => `<td class="sc">${cell(itemAverage(sheet, it.id))}</td>`).join('')}
  </tr></tfoot>
</table>
<p class="note">Escala de ${esc(formatScore(sheet.scoreMin))} a ${esc(formatScore(sheet.scoreMax))}. "—" = ese día no se practicó.</p>`
    : '<p class="empty">Todavía no hay clases cargadas.</p>'

  const comments = sheet.showComments ? sheet.lessons.filter((l) => l.comment.trim()) : []
  const exams = sheet.exams.filter((e) => e.result)

  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>${esc(studentSheetFileName(sheet).replace(/\.pdf$/, ''))}</title>
<style>
  @page { size: A4 landscape; margin: 12mm 12mm 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; color: #171717; font-size: 10.5px; line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  header { display: flex; align-items: center; gap: 14px; padding-bottom: 10px; border-bottom: 1.5px solid #171717; }
  header img { width: 52px; height: 52px; border-radius: 50%; }
  header .academy { font-size: 15px; font-weight: 700; }
  header .doc { color: #525252; font-size: 11px; }
  header .date { margin-left: auto; color: #737373; text-align: right; }
  .student { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin: 14px 0 12px; }
  .student h1 { margin: 0; font-size: 22px; letter-spacing: -0.01em; }
  .facts { display: flex; flex-wrap: wrap; gap: 6px 22px; margin-top: 6px; }
  .facts div { display: flex; flex-direction: column; }
  .facts span { color: #737373; font-size: 9px; text-transform: uppercase; letter-spacing: .04em; }
  .facts b { font-size: 11.5px; font-weight: 600; }
  .progress { width: 190px; flex-shrink: 0; }
  .progress .bar { height: 6px; border-radius: 3px; background: #e5e5e5; overflow: hidden; margin-top: 4px; }
  .progress .bar i { display: block; height: 100%; background: #171717; }
  .progress span { color: #525252; }
  h2 { font-size: 12px; margin: 16px 0 6px; }
  table { border-collapse: collapse; width: 100%; }
  .grid th, .grid td { border: 1px solid #d4d4d4; padding: 4px 5px; }
  .grid thead th { background: #f5f5f5; font-weight: 600; font-size: 9px; vertical-align: bottom; text-align: left; }
  .grid th.it { text-align: center; }
  .grid th.it div { max-width: 62px; margin: 0 auto; line-height: 1.15; }
  .grid td.sc { text-align: center; font-weight: 600; font-variant-numeric: tabular-nums; }
  .grid td.n { text-align: center; width: 28px; font-weight: 600; }
  .grid td.d { white-space: nowrap; width: 46px; }
  .grid td.t { white-space: nowrap; color: #404040; }
  .grid tfoot td { background: #f5f5f5; }
  .grid .avg-label { font-weight: 600; text-align: right; }
  .grid tr { break-inside: avoid; }
  .na { color: #a3a3a3; font-weight: 400; }
  .note, .empty { color: #737373; margin: 6px 0 0; }
  .list { margin: 0; padding: 0; list-style: none; }
  .list li { padding: 4px 0; border-bottom: 1px solid #e5e5e5; break-inside: avoid; }
  .list li b { display: inline-block; min-width: 92px; }
  .passed { color: #15803d; font-weight: 600; }
  .failed { color: #b45309; font-weight: 600; }
  .cols { display: flex; gap: 28px; }
  .cols > section { flex: 1; min-width: 0; }
</style></head>
<body>
  <header>
    ${sheet.logo ? `<img src="${sheet.logo}" alt="">` : ''}
    <div><div class="academy">${esc(sheet.academy || 'Academia de manejo')}</div><div class="doc">Ficha del alumno</div></div>
    <div class="date">Generada el ${esc(formatDate(sheet.generatedOn))}</div>
  </header>
  <div class="student">
    <div>
      <h1>${esc(`${s.firstName} ${s.lastName}`)}</h1>
      <div class="facts">${facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
    </div>
    ${progress !== null ? `<div class="progress"><span>Avance del curso: ${progress}%</span><div class="bar"><i style="width:${progress}%"></i></div></div>` : ''}
  </div>
  <h2>Puntuaciones por clase</h2>
  ${table}
  ${
    exams.length || comments.length
      ? `<div class="cols">
    ${
      exams.length
        ? `<section><h2>Pruebas</h2><ul class="list">${exams
            .map(
              (e) =>
                `<li><b>${esc(formatDate(e.date))}</b> ${esc(e.mode ? EXAM_MODE_LABELS[e.mode] : 'Prueba')} · ${
                  e.result === 'passed'
                    ? '<span class="passed">Aprobó</span>'
                    : `<span class="failed">No aprobó</span>${e.failedPart ? ` (${esc(EXAM_FAILED_PART_LABELS[e.failedPart].toLowerCase())})` : ''}`
                }</li>`
            )
            .join('')}</ul></section>`
        : ''
    }
    ${
      comments.length
        ? `<section><h2>Comentarios del instructor</h2><ul class="list">${comments
            .map((l) => `<li><b>Clase ${l.number} · ${esc(formatDate(l.date, true))}</b> ${esc(l.comment.trim())}</li>`)
            .join('')}</ul></section>`
        : ''
    }
  </div>`
      : ''
  }
</body></html>`
}
