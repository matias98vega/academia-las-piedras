// Canales de envío. Hoy solo WhatsApp (abriendo el chat con el texto ya escrito, sin API).
// Para sumar email u otro canal: implementar la interfaz Channel y agregarlo a CHANNELS.

import { shell } from 'electron'
import { normalizePhone } from '@shared/format'
import type { ChannelResult, Settings, Student } from '@shared/types'

export interface Channel {
  id: string
  label: string
  /** ¿El alumno tiene lo necesario para este canal? */
  available(student: Student, settings: Settings): boolean
  send(student: Student, text: string, settings: Settings): Promise<ChannelResult>
}

export const whatsapp: Channel = {
  id: 'whatsapp',
  label: 'WhatsApp',
  available: (s, settings) => normalizePhone(s.phone, settings.countryCode) !== null,
  async send(student, text, settings) {
    const phone = normalizePhone(student.phone, settings.countryCode)
    if (!phone) return { ok: false, error: 'El alumno no tiene un celular válido cargado.' }
    const encoded = encodeURIComponent(text)
    const url =
      settings.whatsappTarget === 'desktop'
        ? `whatsapp://send?phone=${phone}&text=${encoded}`
        : `https://web.whatsapp.com/send?phone=${phone}&text=${encoded}`
    try {
      await shell.openExternal(url)
      return { ok: true }
    } catch (e) {
      const msg =
        settings.whatsappTarget === 'desktop'
          ? 'No se pudo abrir la app de WhatsApp. ¿Está instalada? Podés cambiar a WhatsApp Web en Configuración.'
          : String((e as Error).message)
      return { ok: false, error: msg }
    }
  }
}

export const CHANNELS: Channel[] = [whatsapp]
