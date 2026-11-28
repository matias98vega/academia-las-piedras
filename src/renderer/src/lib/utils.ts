import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function errorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  // Electron agrega un prefijo técnico a los errores que vienen del proceso principal
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}
