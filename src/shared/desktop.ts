// Nombre e ícono del programa en el escritorio, el menú Inicio y la barra de tareas
// (Configuración → Escritorio). Lo de Windows está en src/main/desktop.ts; acá lo que se puede probar.

export const DEFAULT_APP_NAME = 'Gestión de la Academia'

/** Tamaños del ícono (.ico) que arma la app con el logo: Windows elige el que necesita en cada lugar. */
export const DESKTOP_ICON_SIZES = [16, 24, 32, 48, 64, 128, 256] as const

/** El nombre como puede ir en un archivo de Windows (el acceso directo se llama así). '' = el de fábrica. */
export function cleanAppName(name: string): string {
  const clean = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 60)
    .trim()
  // nombres que Windows no deja usar para archivos
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? '' : clean
}

/** El nombre que se usa: el elegido, o el de fábrica. */
export function appDisplayName(name: string): string {
  return cleanAppName(name) || DEFAULT_APP_NAME
}

/** Arma un .ico con imágenes PNG adentro (Windows Vista en adelante las lee así). */
export function buildIco(pngs: Uint8Array[]): Uint8Array {
  if (!pngs.length) throw new Error('Faltan las imágenes del ícono.')
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  const sizes = pngs.map((p) => {
    if (p.length < 24 || sig.some((b, i) => p[i] !== b)) throw new Error('El ícono tiene que ser PNG.')
    const dv = new DataView(p.buffer, p.byteOffset, p.byteLength)
    const w = dv.getUint32(16)
    const h = dv.getUint32(20)
    if (w < 1 || h < 1 || w > 256 || h > 256) throw new Error('El ícono puede tener hasta 256 × 256.')
    return { w, h }
  })
  const header = 6 + 16 * pngs.length
  const total = header + pngs.reduce((n, p) => n + p.length, 0)
  const out = new Uint8Array(total)
  const dv = new DataView(out.buffer)
  dv.setUint16(0, 0, true)
  dv.setUint16(2, 1, true) // 1 = ícono
  dv.setUint16(4, pngs.length, true)
  let offset = header
  pngs.forEach((p, i) => {
    const e = 6 + 16 * i
    out[e] = sizes[i].w === 256 ? 0 : sizes[i].w // 0 = 256
    out[e + 1] = sizes[i].h === 256 ? 0 : sizes[i].h
    out[e + 2] = 0 // sin paleta
    out[e + 3] = 0
    dv.setUint16(e + 4, 1, true) // planos
    dv.setUint16(e + 6, 32, true) // bits por píxel
    dv.setUint32(e + 8, p.length, true)
    dv.setUint32(e + 12, offset, true)
    out.set(p, offset)
    offset += p.length
  })
  return out
}
