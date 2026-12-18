import builtinLogo from '@/assets/logo.png'
import appIcon from '@/assets/app-icon.png'
import { useApp } from '@/hooks/app-context'
import { cn } from '@/lib/utils'

/** De dónde sale la imagen del logo guardado ('' = sin logo). */
export function academyLogoSrc(logo: string): string | null {
  if (logo === 'builtin') return builtinLogo
  return logo.startsWith('data:image/') ? logo : null
}

/** Iniciales para cuando la academia no tiene logo ("Academia del Centro" → "AC"). */
export function academyInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2 || /^[A-ZÁÉÍÓÚÑ]/.test(w))
  const letters = (words.length ? words : name.trim().split(/\s+/)).map((w) => w[0] ?? '').join('')
  return letters.slice(0, 2).toUpperCase() || 'A'
}

/** El logo de la academia, redondo; sin logo, un círculo con sus iniciales (sin nombre, el ícono del programa). */
export function AcademyLogo({ className }: { className?: string }) {
  const { settings } = useApp()
  const src = academyLogoSrc(settings.academyLogo)
  // instalación nueva, sin activar todavía (ni nombre ni logo): el ícono del programa
  if (!src && !settings.academyName.trim()) return <img src={appIcon} alt="" className={cn('shrink-0 rounded-[22%] object-contain', className)} />
  if (src) return <img src={src} alt="" className={cn('shrink-0 object-contain', settings.academyLogo === 'builtin' ? 'rounded-full' : 'rounded-md', className)} />
  return (
    <div
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground [container-type:size]',
        className
      )}
    >
      <span className="text-[40cqh] leading-none">{academyInitials(settings.academyName)}</span>
    </div>
  )
}

/** El logo como data URL, para la ficha en PDF (null = sin logo: va solo el nombre). */
export async function academyLogoDataUrl(logo: string): Promise<string | null> {
  if (logo.startsWith('data:image/')) return logo
  if (logo !== 'builtin') return null
  try {
    const blob = await (await fetch(builtinLogo)).blob()
    return await new Promise((resolve) => {
      const r = new FileReader()
      r.onload = () => resolve(typeof r.result === 'string' ? r.result : null)
      r.onerror = () => resolve(null)
      r.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

/** Achica la imagen elegida (hasta 320 px de lado) y la devuelve como PNG en data URL. */
export async function logoFromFile(file: File): Promise<string> {
  if (!/^image\//.test(file.type)) throw new Error('Elegí una imagen (PNG, JPG o WEBP).')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {
      throw new Error('No se pudo abrir esa imagen.')
    })
    const scale = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No se pudo procesar la imagen.')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}
