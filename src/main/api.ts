// Implementación de la API que usa la interfaz (ver src/shared/api.ts).

import { studentSheetFileName, studentSheetHtml } from '@shared/student-sheet'
import { applyWindowIcon, desktopSupported, removeDesktopIcons, saveDesktopIcon, syncShortcuts } from './desktop'
import { cleanAppName } from '@shared/desktop'
import { accountingSheetFileName, accountingSheetHtml, type AccountingSheet } from '@shared/accounting-sheet'
import { accountingWorkbook, accountingXlsxFileName } from '@shared/accounting-xlsx'
import { consentSheetHtml, CONSENT_FILE_NAME } from '@shared/legal'
import { buildXlsx } from './xlsx'
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, clipboard, dialog, nativeTheme, shell } from 'electron'
import type { Api } from '@shared/api'
import { IPC_DATA_RESET } from '@shared/api'
import type { Store } from './db'
import type { Repo } from './repo'
import { whatsapp } from './channels'
import { runBackup } from './backup'
import { hasDemoData, loadDemoData, removeDemoData } from './demo'
import { todayIso } from '@shared/format'
import { checkForUpdates, downloadUpdate, getUpdaterStatus, installUpdate } from './updater'
import type { LicenseManager } from './license'

export interface ApiDeps {
  store: Store
  repo: Repo
  wasmPath: string
  backupDir: string
  license: LicenseManager
}

/**
 * Convierte una página HTML en PDF con el motor de la app (ventana oculta, sin JavaScript).
 * Se escribe a un archivo temporal en vez de un data: URL porque el logo la hace pesada.
 */
async function htmlToPdf(html: string): Promise<Buffer> {
  const tmp = path.join(app.getPath('temp'), `academia-ficha-${process.pid}-${Date.now()}.html`)
  fs.writeFileSync(tmp, html, 'utf8')
  const bw = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true } })
  try {
    await bw.loadFile(tmp)
    return await bw.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate:
        '<div style="width:100%;font-size:8px;color:#737373;padding:0 12mm;text-align:right;font-family:Segoe UI,sans-serif">Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>'
    })
  } finally {
    bw.destroy()
    fs.rmSync(tmp, { force: true })
  }
}

export function createApi({ store, repo, wasmPath, backupDir, license }: ApiDeps): Api {
  const win = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]

  /** Pregunta dónde guardar (en Documentos de entrada); null si se canceló. */
  async function askSavePath(title: string, name: string, filter: { name: string; extensions: string[] }): Promise<string | null> {
    const opts = { title, defaultPath: path.join(app.getPath('documents'), name), filters: [filter] }
    const w = win()
    const res = await (w ? dialog.showSaveDialog(w, opts) : dialog.showSaveDialog(opts))
    return res.canceled || !res.filePath ? null : res.filePath
  }

  /** Datos del informe contable de un mes ("2026-11") o un año ("2026"). */
  function accountingSheet(unit: 'month' | 'year', period: string, logo: string | null): AccountingSheet {
    if (unit === 'month' ? !/^\d{4}-\d{2}$/.test(period) : !/^\d{4}$/.test(period)) throw new Error('Período inválido.')
    const [from, to] = unit === 'month' ? [`${period}-01`, `${period}-31`] : [`${period}-01-01`, `${period}-12-31`]
    const settings = repo.settingsGet()
    return {
      academy: settings.academyName,
      logo: logo && /^data:image\/(png|jpeg);base64,/.test(logo) ? logo : null,
      currency: settings.currency,
      generatedOn: new Date().toLocaleDateString('sv-SE'),
      unit,
      period,
      showNumbers: settings.studentNumbers,
      report: repo.accountingReport(from, to)
    }
  }

  return {
    async appInfo() {
      return { version: app.getVersion(), dataPath: path.dirname(store.file), isPackaged: app.isPackaged }
    },
    async setNativeTheme(mode) {
      nativeTheme.themeSource = mode
    },

    async settingsGet() {
      return repo.settingsGet()
    },
    async settingsSet(patch) {
      return repo.settingsSet(patch)
    },

    async catalogList(kind, includeInactive) {
      return repo.catalogList(kind, includeInactive)
    },
    async catalogSave(kind, item) {
      return repo.catalogSave(kind, item)
    },
    async catalogReorder(kind, ids) {
      repo.catalogReorder(kind, ids)
    },
    async catalogDelete(kind, id) {
      return repo.catalogDelete(kind, id)
    },

    async studentsList(q) {
      return repo.studentsList(q)
    },
    async studentGet(ci) {
      return repo.studentGet(ci)
    },
    async studentSave(input, originalCi) {
      return repo.studentSave(input, originalCi)
    },
    async studentDelete(ci) {
      repo.studentDelete(ci)
    },
    async packageAdd(ci, categoryId, q, note, price, packageName) {
      repo.packageAdd(ci, categoryId, q, note, price ?? null, packageName ?? null)
    },
    async packageSetPrice(id, price) {
      repo.packageSetPrice(id, price)
    },
    async packageDelete(id) {
      repo.packageDelete(id)
    },

    async lessonGet(id) {
      return repo.lessonGet(id)
    },
    async lessonSave(input) {
      return repo.lessonSave(input)
    },
    async lessonDelete(id) {
      repo.lessonDelete(id)
    },

    async templatesList(kind) {
      return repo.templatesList(kind)
    },
    async templateSave(t) {
      return repo.templateSave(t)
    },
    async templateDelete(id) {
      repo.templateDelete(id)
    },
    async templateReset(id) {
      return repo.templateReset(id)
    },
    async undo() {
      store.undo()
      repo.onDbReplaced() // la conexión es nueva: hay que volver a registrar la función de búsqueda
      // que todas las pantallas vuelvan a cargar los datos (igual que al restaurar un respaldo)
      for (const bw of BrowserWindow.getAllWindows()) bw.webContents.send(IPC_DATA_RESET)
    },

    async messageBuild(lessonId, templateId) {
      return repo.messageBuild(lessonId, templateId)
    },
    async pendingSends() {
      return repo.pendingSends()
    },
    async sendWhatsApp(lessonId, text) {
      const lesson = repo.lessonGet(lessonId)
      if (!lesson) return { ok: false, error: 'La clase no existe.' }
      const student = repo.studentGet(lesson.studentCi)!.student
      const result = await whatsapp.send(student, text, repo.settingsGet())
      if (result.ok) repo.markSent(lessonId, whatsapp.id, text)
      return result
    },
    async copyText(text) {
      clipboard.writeText(text)
    },
    async markSent(lessonId, channel) {
      repo.markSent(lessonId, channel)
    },

    async appointmentsList(q) {
      return repo.appointmentsList(q)
    },
    async appointmentCounts(from, to) {
      return repo.appointmentCounts(from, to)
    },
    async appointmentGet(id) {
      return repo.appointmentGet(id)
    },
    async appointmentSave(input) {
      return repo.appointmentSave(input)
    },
    async appointmentSetStatus(id, status, lessonId) {
      repo.appointmentSetStatus(id, status, lessonId)
    },
    async appointmentDelete(id) {
      repo.appointmentDelete(id)
    },
    async appointmentMessage(id, kind, templateId) {
      return repo.appointmentMessage(id, kind, templateId)
    },
    async appointmentSendWhatsApp(id, kind, text) {
      const a = repo.appointmentGet(id)
      if (!a) return { ok: false, error: 'El turno no existe.' }
      const student = repo.studentGet(a.studentCi)!.student
      const result = await whatsapp.send(student, text, repo.settingsGet())
      if (result.ok) repo.appointmentMarkSent(id, kind)
      return result
    },
    async appointmentMarkSent(id, kind) {
      repo.appointmentMarkSent(id, kind)
    },
    async absencesList(range) {
      return repo.absencesList(range)
    },
    async absenceSave(input) {
      return repo.absenceSave(input)
    },
    async absenceDelete(id) {
      repo.absenceDelete(id)
    },
    async absenceClashes(input) {
      return repo.absenceClashes(input)
    },
    async appointmentsInAbsences() {
      return repo.appointmentsInAbsences()
    },
    async todoList() {
      return repo.todoList()
    },
    async appointmentSaveSeries(input, dates) {
      return repo.appointmentSaveSeries(input, dates)
    },
    async appointmentSeriesMessage(ids) {
      return repo.appointmentSeriesMessage(ids)
    },
    async appointmentSeriesSendWhatsApp(ids, text) {
      const a = ids.length ? repo.appointmentGet(ids[0]) : null
      if (!a) return { ok: false, error: 'Los turnos no existen.' }
      const student = repo.studentGet(a.studentCi)!.student
      const result = await whatsapp.send(student, text, repo.settingsGet())
      if (result.ok) for (const id of ids) repo.appointmentMarkSent(id, 'appointment')
      return result
    },
    async appointmentSeriesMarkSent(ids) {
      for (const id of ids) repo.appointmentMarkSent(id, 'appointment')
    },
    async appointmentMarkNoShow(id, charge) {
      return repo.appointmentMarkNoShow(id, charge)
    },
    async examSetResult(id, result, failedPart, finish) {
      return repo.examSetResult(id, result, failedPart ?? null, !!finish)
    },
    async examStats(from, to) {
      return repo.examStats(from, to)
    },
    async monthSummary(month) {
      return repo.monthSummary(month)
    },
    async yearSummary(year) {
      return repo.yearSummary(year)
    },
    async overallSummary() {
      return repo.overallSummary()
    },

    async paymentsList(ci) {
      return repo.paymentsList(ci)
    },
    async paymentSave(p) {
      repo.paymentSave(p)
    },
    async paymentDelete(id) {
      repo.paymentDelete(id)
    },
    async accountingReport(from, to) {
      return repo.accountingReport(from, to)
    },
    async accountingSave(e) {
      return repo.accountingSave(e)
    },
    async accountingDelete(id) {
      repo.accountingDelete(id)
    },
    async debts() {
      return repo.debts()
    },
    async permitsList(ci) {
      return repo.permitsList(ci)
    },
    async permitSave(ci, categoryId, certDate, override) {
      repo.permitSave(ci, categoryId, certDate, override)
    },
    async permitDelete(ci, categoryId) {
      repo.permitDelete(ci, categoryId)
    },
    async permitAlerts() {
      return repo.permitAlerts()
    },
    async permitWarning(ci, categoryId, date) {
      return repo.permitWarning(ci, categoryId, date)
    },
    async studentMessage(kind, ci, ref) {
      return repo.studentMessage(kind, ci, ref ?? '')
    },
    async studentSendWhatsApp(kind, ci, text, ref) {
      const d = repo.studentGet(ci)
      if (!d) return { ok: false, error: 'El alumno no existe.' }
      const result = await whatsapp.send(d.student, text, repo.settingsGet())
      if (result.ok) repo.studentMarkSent(ci, kind, ref ?? '')
      return result
    },
    async studentMarkSent(kind, ci, ref) {
      repo.studentMarkSent(ci, kind, ref ?? '')
    },

    async pricePackagesList(includeInactive) {
      return repo.pricePackagesList(includeInactive)
    },
    async pricePackageSave(p) {
      return repo.pricePackageSave(p)
    },
    async pricePackageDelete(id) {
      repo.pricePackageDelete(id)
    },

    async demoStatus() {
      return hasDemoData(repo)
    },
    async demoLoad() {
      loadDemoData(repo, todayIso())
    },
    async demoRemove() {
      return removeDemoData(repo)
    },

    async backupNow() {
      const s = repo.settingsGet()
      const r = runBackup(store.file, backupDir, s.backupFolder, s.backupKeep)
      if (r.externalError) throw new Error(`Se guardó el respaldo local, pero falló la carpeta externa: ${r.externalError}`)
      return r.local
    },
    async backupChooseFolder() {
      const w = win()
      const res = await (w
        ? dialog.showOpenDialog(w, { title: 'Carpeta para respaldos', properties: ['openDirectory', 'createDirectory'] })
        : dialog.showOpenDialog({ title: 'Carpeta para respaldos', properties: ['openDirectory', 'createDirectory'] }))
      if (res.canceled || !res.filePaths[0]) return null
      repo.settingsSet({ backupFolder: res.filePaths[0] })
      return res.filePaths[0]
    },
    async backupExport() {
      const opts = {
        title: 'Exportar respaldo',
        defaultPath: `academia-respaldo-${new Date().toISOString().slice(0, 10)}.db`,
        filters: [{ name: 'Respaldo', extensions: ['db'] }]
      }
      const w = win()
      const res = await (w ? dialog.showSaveDialog(w, opts) : dialog.showSaveDialog(opts))
      if (res.canceled || !res.filePath) return null
      store.save()
      fs.copyFileSync(store.file, res.filePath)
      return res.filePath
    },
    async backupRestore() {
      const opts = {
        title: 'Restaurar respaldo',
        properties: ['openFile' as const],
        filters: [{ name: 'Respaldo', extensions: ['db'] }]
      }
      const w = win()
      const res = await (w ? dialog.showOpenDialog(w, opts) : dialog.showOpenDialog(opts))
      if (res.canceled || !res.filePaths[0]) return false
      // antes de pisar, se guarda una copia de lo actual
      runBackup(store.file, path.join(backupDir, 'antes-de-restaurar'), '', 10)
      await store.replaceWith(new Uint8Array(fs.readFileSync(res.filePaths[0])), wasmPath)
      repo.onDbReplaced()
      for (const bw of BrowserWindow.getAllWindows()) bw.webContents.send(IPC_DATA_RESET)
      return true
    },
    async openDataFolder() {
      await shell.openPath(path.dirname(store.file))
    },
    async studentPdf(ci, categoryId, logo) {
      // el logo lo manda el renderer: solo se acepta una imagen embebida
      const sheet = { ...repo.studentSheet(ci, categoryId), logo: logo && /^data:image\/(png|jpeg);base64,/.test(logo) ? logo : null }
      const opts = {
        title: 'Guardar la ficha en PDF',
        defaultPath: path.join(app.getPath('documents'), studentSheetFileName(sheet)),
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      }
      const w = win()
      const res = await (w ? dialog.showSaveDialog(w, opts) : dialog.showSaveDialog(opts))
      if (res.canceled || !res.filePath) return null
      fs.writeFileSync(res.filePath, await htmlToPdf(studentSheetHtml(sheet)))
      return res.filePath
    },
    async accountingPdf(unit, period, logo) {
      const sheet = accountingSheet(unit, period, logo)
      const file = await askSavePath('Guardar el informe en PDF', accountingSheetFileName(sheet), { name: 'PDF', extensions: ['pdf'] })
      if (!file) return null
      fs.writeFileSync(file, await htmlToPdf(accountingSheetHtml(sheet)))
      return file
    },
    async accountingXlsx(unit, period) {
      const sheet = accountingSheet(unit, period, null)
      const file = await askSavePath('Guardar el informe en Excel', accountingXlsxFileName(sheet), { name: 'Excel', extensions: ['xlsx'] })
      if (!file) return null
      fs.writeFileSync(file, buildXlsx(accountingWorkbook(sheet)))
      return file
    },
    async openPdf(file) {
      if (!/\.(pdf|xlsx)$/i.test(file) || !fs.existsSync(file)) throw new Error('No se encontró el archivo.')
      const err = await shell.openPath(file)
      if (err) throw new Error(err)
    },

    async updaterStatus() {
      return getUpdaterStatus()
    },
    async updaterCheck() {
      await checkForUpdates()
    },
    async updaterDownload() {
      await downloadUpdate()
    },
    async updaterInstall() {
      installUpdate()
    },

    async desktopApply(input) {
      const dataDir = path.dirname(store.file)
      const icon = input?.icon === 'academy' ? 'academy' : 'app'
      let iconFile: string | null = null
      if (icon === 'academy') {
        const pngs = (Array.isArray(input.pngs) ? input.pngs : []).map((u) => {
          if (typeof u !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(u) || u.length > 2_000_000) throw new Error('El ícono no es válido.')
          return Buffer.from(u.slice(u.indexOf(',') + 1), 'base64')
        })
        iconFile = saveDesktopIcon(dataDir, pngs)
      }
      const name = cleanAppName(String(input?.name ?? ''))
      if (desktopSupported()) {
        syncShortcuts({ name, icon: iconFile, createDesktop: true, strict: true })
        applyWindowIcon(iconFile)
      }
      // con el ícono del programa, el .ico del logo ya no hace falta
      if (icon === 'app') removeDesktopIcons(dataDir)
      return { settings: repo.settingsSet({ desktopName: name, desktopIcon: icon }), applied: desktopSupported() }
    },
    async pinCheck(pin) {
      return repo.pinCheck(pin)
    },
    async pinSet(pin, current) {
      return repo.pinSet(pin, current)
    },
    async pinDisable(current) {
      return repo.pinDisable(current)
    },
    async pinReset(code) {
      if (license.view().state !== 'disabled') {
        // el código se canjea de nuevo en esta misma computadora (no ocupa otra) y tiene que ser de esta academia
        const before = license.payload()?.academyId
        await license.activate(code)
        if (before && license.payload()?.academyId !== before) throw new Error('Ese código es de otra academia.')
      }
      repo.pinClear()
      return repo.settingsGet()
    },

    async licenseStatus() {
      return license.view()
    },
    async licenseActivate(code, acceptTerms) {
      if (acceptTerms !== true) throw new Error('Para activar la app hay que aceptar los términos y condiciones y la política de privacidad.')
      const view = await license.activate(code, true)
      // el nombre de la academia sale de la licencia
      const name = license.payload()?.academyName
      if (name && repo.settingsGet().academyName !== name) repo.settingsSet({ academyName: name })
      return view
    },
    async licenseRefresh() {
      return license.refresh()
    },
    async licenseRelease() {
      return license.release()
    },
    async licenseAcceptTerms() {
      return license.acceptTerms()
    },
    async legalConsentPdf(logo) {
      const html = consentSheetHtml({ academyName: repo.settingsGet().academyName, logo: logo && /^data:image\/(png|jpeg);base64,/.test(logo) ? logo : null })
      const file = await askSavePath('Guardar el consentimiento en PDF', CONSENT_FILE_NAME, { name: 'PDF', extensions: ['pdf'] })
      if (!file) return null
      fs.writeFileSync(file, await htmlToPdf(html))
      return file
    },
    async licensePay(email?: string) {
      await shell.openExternal(await license.payLink(typeof email === 'string' ? email : undefined))
    }
  }
}
