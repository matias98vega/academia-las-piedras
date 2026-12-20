import * as React from 'react'
import { toast } from 'sonner'
import { CheckIcon } from 'lucide-react'
import { appDisplayName, cleanAppName, DEFAULT_APP_NAME, DESKTOP_ICON_SIZES } from '@shared/desktop'
import type { AppInfo } from '@shared/types'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { academyLogoSrc } from '@/components/academy-logo'
import appIcon from '@/assets/app-icon.png'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** El logo en cada tamaño del .ico, centrado en un cuadrado transparente (si no es cuadrado, no se deforma). */
async function iconPngs(src: string): Promise<string[]> {
  const img = new Image()
  img.src = src
  await img.decode()
  return DESKTOP_ICON_SIZES.map((size) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No se pudo armar el ícono.')
    const scale = Math.min(size / img.naturalWidth, size / img.naturalHeight)
    const w = img.naturalWidth * scale
    const h = img.naturalHeight * scale
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h)
    return canvas.toDataURL('image/png')
  })
}

/** Configuración → Escritorio: cómo se llama el programa y qué ícono tiene en Windows. */
export function DesktopSection() {
  const { settings, applySettings } = useApp()
  const [name, setName] = React.useState(settings.desktopName)
  const [icon, setIcon] = React.useState(settings.desktopIcon)
  const [busy, setBusy] = React.useState(false)
  const [info, setInfo] = React.useState<AppInfo | null>(null)
  React.useEffect(() => {
    void api.appInfo().then(setInfo)
  }, [])

  const logo = academyLogoSrc(settings.academyLogo)
  const academy = settings.academyName.trim()
  const suggestion = academy ? `Gestión ${academy}` : ''
  const shownName = appDisplayName(name)
  const shownIcon = icon === 'academy' && logo ? logo : appIcon
  const changed = cleanAppName(name) !== settings.desktopName || icon !== settings.desktopIcon

  const apply = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const useLogo = icon === 'academy' && !!logo
      const res = await api.desktopApply({ name, icon: useLogo ? 'academy' : 'app', pngs: useLogo ? await iconPngs(logo) : undefined })
      applySettings(res.settings)
      setName(res.settings.desktopName)
      if (res.applied)
        toast.success('Listo', {
          description: `El acceso directo del escritorio y el del menú Inicio ahora se llaman “${appDisplayName(res.settings.desktopName)}”. Si el ícono no cambia enseguida, Windows lo actualiza en un rato.`
        })
      else toast.success('Guardado', { description: 'En modo desarrollo no se tocan los accesos directos: se aplica en la app instalada.' })
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nombre e ícono del programa</CardTitle>
        <CardDescription>
          Cómo aparece la app en el escritorio, en el menú Inicio y en la barra de tareas de Windows. Así cada academia la tiene con su nombre y su logo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={apply} className="flex gap-8">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <Field label="Nombre" hint={`Vacío: “${DEFAULT_APP_NAME}”.`}>
              <Input value={name} maxLength={60} placeholder={DEFAULT_APP_NAME} onChange={(e) => setName(e.target.value)} />
              {suggestion && cleanAppName(name) !== suggestion && (
                <button type="button" className="w-fit text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => setName(suggestion)}>
                  Usar “{suggestion}”
                </button>
              )}
            </Field>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Ícono</span>
              <div className="grid grid-cols-2 gap-3">
                <IconOption selected={icon === 'app'} onSelect={() => setIcon('app')} src={appIcon} label="El del programa" />
                <IconOption
                  selected={icon === 'academy' && !!logo}
                  disabled={!logo}
                  onSelect={() => setIcon('academy')}
                  src={logo}
                  label="El logo de la academia"
                  hint={logo ? undefined : 'Primero elegí un logo en General.'}
                />
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Cambia los accesos directos que ya están (y crea el del escritorio si lo borraron). Si la app está anclada a la barra de tareas, ahí cambia el ícono.
              {info && !info.isPackaged && ' En modo desarrollo solo se guarda: los accesos directos se cambian en la app instalada.'}
            </p>
            <div>
              <Button type="submit" disabled={busy || !changed}>
                Aplicar
              </Button>
            </div>
          </div>
          <DesktopPreview name={shownName} icon={shownIcon} />
        </form>
      </CardContent>
    </Card>
  )
}

function IconOption({ selected, disabled, onSelect, src, label, hint }: { selected: boolean; disabled?: boolean; onSelect: () => void; src: string | null; label: string; hint?: string }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'relative flex items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent',
        selected && 'border-primary ring-1 ring-primary'
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted">{src && <img src={src} alt="" className="size-8 object-contain" />}</span>
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </span>
      {selected && <CheckIcon className="absolute top-2 right-2 size-4 text-primary" />}
    </button>
  )
}

/** Cómo se ve en el escritorio: el ícono con el nombre abajo, sobre un fondo como el de Windows. */
function DesktopPreview({ name, icon }: { name: string; icon: string }) {
  return (
    <div className="flex w-56 shrink-0 flex-col gap-2">
      <span className="text-sm font-medium">Así se ve</span>
      <div className="flex h-44 items-start justify-center rounded-lg bg-[radial-gradient(circle_at_30%_20%,#3b82c4,#0b3a6e_60%,#06213f)] p-4">
        <div className="flex w-24 flex-col items-center gap-1 rounded px-1 py-1.5 hover:bg-white/15">
          <img src={icon} alt="" className="size-12 object-contain drop-shadow" />
          <span className="line-clamp-2 text-center text-xs leading-tight text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">{name}</span>
        </div>
      </div>
    </div>
  )
}
