import * as React from 'react'
import { toast } from 'sonner'
import { RotateCcwIcon, XIcon } from 'lucide-react'
import { MODULE_INFO } from '@shared/types'
import { comboFromEvent, SHORTCUT_ACTIONS, shortcutLabel, shortcutProblem, type ShortcutAction } from '@shared/shortcuts'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useShortcuts } from '@/hooks/use-shortcuts'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Kbd } from '@/components/ui/kbd'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** Configuración → Atajos de teclado: cambiar, quitar o restablecer el atajo de cada acción. */
export function ShortcutSettings() {
  const { settings, saveSettings } = useApp()
  const current = useShortcuts()
  const [recording, setRecording] = React.useState<string | null>(null)
  const saved = settings.shortcuts ?? {}
  const changed = Object.keys(saved).length > 0

  const save = React.useCallback(
    async (next: Record<string, string | null>, message?: string) => {
      try {
        await saveSettings({ shortcuts: next })
        if (message) toast.success(message)
      } catch (e) {
        toast.error(errorMessage(e))
      }
    },
    [saveSettings]
  )

  // grabando: la próxima combinación que se apriete es el atajo nuevo (Esc cancela)
  React.useEffect(() => {
    if (!recording) return
    const action = SHORTCUT_ACTIONS.find((a) => a.id === recording)!
    const onKey = (e: KeyboardEvent) => {
      // que no la tome ningún otro atajo ni el formulario
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) return setRecording(null)
      const combo = comboFromEvent(e)
      if (!combo) return // solo Ctrl, Alt o Shift: sigue esperando la otra tecla
      setRecording(null)
      const problem = shortcutProblem(combo)
      if (problem) return void toast.error(problem)
      if (current[action.id] === combo) return
      const next = { ...saved, [action.id]: combo }
      const other = SHORTCUT_ACTIONS.find((a) => a.id !== action.id && current[a.id] === combo)
      if (other) next[other.id] = null // una combinación hace una sola cosa
      void save(next, other ? `${shortcutLabel(combo)} ahora es para «${action.label}» (se le quitó a «${other.label}»).` : undefined)
    }
    const cancel = () => setRecording(null)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', cancel)
    }
  }, [recording, current, saved, save])

  function setOne(a: ShortcutAction, value: string | null | undefined) {
    const next = { ...saved }
    if (value === undefined || value === a.default) delete next[a.id]
    else next[a.id] = value
    void save(next)
  }

  const groups = ['Pantallas', 'General'] as const
  return (
    <Card>
      <CardHeader>
        <CardTitle>Atajos de teclado</CardTitle>
        <CardDescription>
          Tocá un atajo y apretá la combinación nueva (Esc para cancelar). Tiene que llevar Ctrl o Alt, o ser una tecla F1…F12. Si ya era de otra acción, se le quita a esa.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {groups.map((g) => (
          <div key={g} className="flex flex-col">
            <h3 className="mb-1 text-xs font-medium text-muted-foreground">{g}</h3>
            {SHORTCUT_ACTIONS.filter((a) => a.group === g).map((a) => {
              const combo = current[a.id]
              const isRecording = recording === a.id
              const custom = a.id in saved
              const off = a.module && settings.modules[a.module] === false
              return (
                <div key={a.id} className="flex items-center gap-3 border-b py-2 last:border-0">
                  <span className={cn('flex-1 text-sm', off && 'text-muted-foreground')}>
                    {a.label}
                    {off && <span className="ml-2 text-xs text-muted-foreground">(módulo {MODULE_INFO[a.module!].name} apagado)</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRecording(isRecording ? null : a.id)}
                    className={cn(
                      'flex h-8 min-w-36 items-center justify-center rounded-md border px-3 text-sm transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                      isRecording && 'animate-pulse border-primary ring-2 ring-primary/30'
                    )}
                    aria-label={`Cambiar el atajo de ${a.label}`}
                  >
                    {isRecording ? (
                      <span className="text-muted-foreground">Apretá las teclas…</span>
                    ) : combo ? (
                      <Kbd className="bg-transparent text-foreground">{shortcutLabel(combo)}</Kbd>
                    ) : (
                      <span className="text-muted-foreground">Sin atajo</span>
                    )}
                  </button>
                  <div className="flex w-16 justify-end gap-0.5">
                    {combo && (
                      <Hint label="Quitar el atajo">
                        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" onClick={() => setOne(a, null)} aria-label={`Quitar el atajo de ${a.label}`}>
                          <XIcon />
                        </Button>
                      </Hint>
                    )}
                    {custom && (
                      <Hint label={a.default ? `Volver al de fábrica (${shortcutLabel(a.default)})` : 'Volver al de fábrica (sin atajo)'}>
                        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" onClick={() => setOne(a, undefined)} aria-label={`Restablecer el atajo de ${a.label}`}>
                          <RotateCcwIcon />
                        </Button>
                      </Hint>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
        <div>
          <Button variant="outline" disabled={!changed} onClick={() => void save({}, 'Se restablecieron los atajos de fábrica')}>
            <RotateCcwIcon /> Restablecer todos
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
