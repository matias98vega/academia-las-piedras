import * as React from 'react'
import { toast } from 'sonner'
import { FolderOpenIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react'
import type { AppInfo, Settings, Template } from '@shared/types'
import { buildContext, renderTemplate, TEMPLATE_VARIABLES, unknownVariables } from '@shared/message'
import { parseNumber } from '@shared/format'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useUpdater } from '@/hooks/use-updater'
import { PageHeader } from '@/components/layout'
import { CatalogEditor } from '@/components/catalog-editor'
import { WhatsAppPreview } from '@/components/whatsapp-preview'
import { Field } from '@/components/field'
import { NumberInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'

const SECTIONS = [
  { id: 'general', label: 'General' },
  { id: 'templates', label: 'Plantillas de mensaje' },
  { id: 'eval_items', label: 'Ítems de evaluación' },
  { id: 'instructors', label: 'Instructores' },
  { id: 'class_types', label: 'Tipos de clase' },
  { id: 'categories', label: 'Categorías' },
  { id: 'backup', label: 'Respaldos' },
  { id: 'updates', label: 'Actualizaciones' }
] as const
type SectionId = (typeof SECTIONS)[number]['id']

// ---------------- General ----------------

function GeneralSection() {
  const { settings, saveSettings } = useApp()
  const [form, setForm] = React.useState<Settings>(settings)
  const fmt = (n: number) => String(n).replace('.', ',')
  const [scale, setScale] = React.useState({ min: fmt(settings.scoreMin), max: fmt(settings.scoreMax), step: fmt(settings.scoreStep) })
  React.useEffect(() => {
    setForm(settings)
    setScale({ min: fmt(settings.scoreMin), max: fmt(settings.scoreMax), step: fmt(settings.scoreStep) })
  }, [settings])
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm((f) => ({ ...f, [k]: v }))

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const scoreMin = parseNumber(scale.min)
    const scoreMax = parseNumber(scale.max)
    const scoreStep = parseNumber(scale.step)
    if (!(scoreMin >= 0) || !(scoreMin < scoreMax) || !(scoreStep > 0) || scoreMax > 100) {
      toast.error('Revisá la escala: el mínimo tiene que ser menor que el máximo y el paso mayor a 0.')
      return
    }
    if (!form.countryCode) {
      toast.error('Falta el código de país.')
      return
    }
    await saveSettings({ ...form, scoreMin, scoreMax, scoreStep })
    toast.success('Configuración guardada')
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Academia</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Nombre de la academia" htmlFor="an" hint="Aparece en la app y al final de los mensajes">
            <Input id="an" value={form.academyName} onChange={(e) => set('academyName', e.target.value)} />
          </Field>
          <Field label="Clases contratadas por defecto" htmlFor="dc" hint="Valor inicial al crear un alumno">
            <NumberInput id="dc" value={String(form.defaultContractedClasses)} onValueChange={(v) => set('defaultContractedClasses', Number(v.slice(0, 3)) || 0)} />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Escala de puntuación</CardTitle>
          <CardDescription>Cambiarla no modifica las notas ya cargadas.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-3 gap-4">
          <Field label="Nota mínima" htmlFor="smin">
            <NumberInput id="smin" decimals value={scale.min} onValueChange={(v) => setScale((x) => ({ ...x, min: v }))} />
          </Field>
          <Field label="Nota máxima" htmlFor="smax">
            <NumberInput id="smax" decimals value={scale.max} onValueChange={(v) => setScale((x) => ({ ...x, max: v }))} />
          </Field>
          <Field label="De a cuánto sube" htmlFor="sstep" hint="0,5 permite notas como 2,5">
            <NumberInput id="sstep" decimals value={scale.step} onValueChange={(v) => setScale((x) => ({ ...x, step: v }))} />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>WhatsApp</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Abrir los chats en">
            <Select value={form.whatsappTarget} onValueChange={(v) => set('whatsappTarget', v as Settings['whatsappTarget'])}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="web">WhatsApp Web (navegador)</SelectItem>
                <SelectItem value="desktop">App de WhatsApp para Windows</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Código de país" htmlFor="cc" hint="Se agrega a los celulares que no lo tienen (Uruguay: 598)">
            <NumberInput id="cc" value={form.countryCode} onValueChange={(v) => set('countryCode', v.slice(0, 3))} />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Apariencia</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Tema">
            <Select value={form.theme} onValueChange={(v) => set('theme', v as Settings['theme'])}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="light">Claro</SelectItem>
                <SelectItem value="dark">Oscuro</SelectItem>
                <SelectItem value="system">Según el sistema</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </CardContent>
      </Card>
      <div className="flex justify-end">
        <Button type="submit">Guardar cambios</Button>
      </div>
    </form>
  )
}

// ---------------- Plantillas ----------------

const SAMPLE = buildContext({
  firstName: 'Lucía',
  lastName: 'Fernández',
  number: 5,
  date: '2026-11-28',
  classType: 'Normal',
  instructor: 'Enzo',
  hours: 1,
  comment: 'Mejoró el control en arranque. Seguir practicando cambio de frente.',
  lessonsDone: 5,
  classesContracted: 20,
  scoreMax: 10,
  academy: '',
  scores: [
    { item: 'Manejo del vehículo', score: 3, previous: 2.5 },
    { item: 'Señalización', score: 2.5, previous: 2.5 },
    { item: 'Cambio de frente', score: 1.5, previous: 1 },
    { item: 'Atraque', score: null, previous: 1 }
  ]
})

function TemplatesSection() {
  const { settings } = useApp()
  const [list, setList] = React.useState<Template[]>([])
  const [selected, setSelected] = React.useState<number | 'new' | null>(null)
  const [name, setName] = React.useState('')
  const [body, setBody] = React.useState('')
  const [isDefault, setIsDefault] = React.useState(false)
  const ref = React.useRef<HTMLTextAreaElement>(null)

  const load = React.useCallback(async () => {
    const t = await api.templatesList()
    setList(t)
    return t
  }, [])

  React.useEffect(() => {
    void load().then((t) => t[0] && pick(t[0]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pick(t: Template | 'new') {
    if (t === 'new') {
      setSelected('new')
      setName('Nueva plantilla')
      setBody(list.find((x) => x.isDefault)?.body ?? '')
      setIsDefault(false)
    } else {
      setSelected(t.id)
      setName(t.name)
      setBody(t.body)
      setIsDefault(t.isDefault)
    }
  }

  function insert(key: string) {
    const el = ref.current
    const token = `{${key}}`
    if (!el) return setBody((b) => b + token)
    const start = el.selectionStart
    const end = el.selectionEnd
    const next = body.slice(0, start) + token + body.slice(end)
    setBody(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }

  async function save() {
    try {
      const saved = await api.templateSave({ id: selected === 'new' ? undefined : (selected ?? undefined), name, body, isDefault })
      await load()
      pick(saved)
      toast.success('Plantilla guardada')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function remove() {
    if (typeof selected !== 'number') return
    try {
      await api.templateDelete(selected)
      const t = await load()
      if (t[0]) pick(t[0])
      toast.success('Plantilla eliminada')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const unknown = unknownVariables(body)
  const preview = renderTemplate(body, { ...SAMPLE, academia: settings.academyName })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {list.map((t) => (
          <Button key={t.id} variant={selected === t.id ? 'secondary' : 'ghost'} size="sm" onClick={() => pick(t)}>
            {t.name}
            {t.isDefault && <Badge variant="outline">Predeterminada</Badge>}
          </Button>
        ))}
        <Button variant="ghost" size="sm" onClick={() => pick('new')}>
          <PlusIcon /> Nueva
        </Button>
      </div>
      {selected !== null && (
        <div className="grid grid-cols-2 gap-6">
          <div className="flex flex-col gap-4">
            <Field label="Nombre" htmlFor="tn">
              <Input id="tn" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field
              label="Texto"
              htmlFor="tb"
              error={unknown.length ? `Variables desconocidas: ${unknown.map((u) => `{${u}}`).join(', ')}` : undefined}
              hint="*texto* = negrita · _texto_ = cursiva · [[ … ]] = se omite si alguna variable de adentro está vacía"
            >
              <Textarea ref={ref} id="tb" className="min-h-80 font-mono text-[13px]" value={body} onChange={(e) => setBody(e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  title={v.description}
                  onClick={() => insert(v.key)}
                  className="rounded-md border bg-muted/50 px-2 py-0.5 font-mono text-xs hover:bg-accent"
                >
                  {`{${v.key}}`}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={isDefault} onCheckedChange={setIsDefault} /> Usar por defecto
              </label>
              <div className="flex gap-2">
                {typeof selected === 'number' && (
                  <Button variant="ghost" onClick={remove}>
                    <Trash2Icon /> Eliminar
                  </Button>
                )}
                <Button onClick={save}>Guardar plantilla</Button>
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Vista previa con datos de ejemplo</span>
            <div className="rounded-lg border bg-muted/50 p-4">
              <WhatsAppPreview text={preview} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------- Respaldos ----------------

function BackupSection() {
  const { settings, saveSettings } = useApp()
  const [info, setInfo] = React.useState<AppInfo | null>(null)
  const [confirmRestore, setConfirmRestore] = React.useState(false)
  const [keep, setKeep] = React.useState(String(settings.backupKeep))
  React.useEffect(() => setKeep(String(settings.backupKeep)), [settings.backupKeep])
  React.useEffect(() => {
    void api.appInfo().then(setInfo)
  }, [])

  const run = (fn: () => Promise<unknown>, ok: string) => async () => {
    try {
      const r = await fn()
      if (r !== null && r !== false) toast.success(ok)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Respaldo automático</CardTitle>
          <CardDescription>Todos los días al abrir y al cerrar la app se guarda una copia de los datos.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Field label="Carpeta extra para respaldos" hint="Recomendado: una carpeta de Google Drive o OneDrive, así los datos quedan también fuera de la notebook.">
            <div className="flex gap-2">
              <Input readOnly value={settings.backupFolder || 'Sin configurar'} className={cn(!settings.backupFolder && 'text-muted-foreground')} />
              <Button variant="outline" onClick={run(() => api.backupChooseFolder().then(async (r) => (r && (await saveSettings({ backupFolder: r }), r))), 'Carpeta configurada')}>
                <FolderOpenIcon /> Elegir
              </Button>
              {settings.backupFolder && (
                <Button variant="ghost" onClick={() => saveSettings({ backupFolder: '' })}>
                  Quitar
                </Button>
              )}
            </div>
          </Field>
          <Field label="Cantidad de copias a guardar" htmlFor="keep" className="w-60">
            <NumberInput id="keep" value={keep} onValueChange={(v) => setKeep(v.slice(0, 3))} onBlur={() => saveSettings({ backupKeep: Math.max(3, Number(keep) || 30) })} />
          </Field>
          <div className="flex gap-2">
            <Button variant="outline" onClick={run(() => api.backupNow(), 'Respaldo guardado')}>
              Hacer un respaldo ahora
            </Button>
            <Button variant="ghost" onClick={() => api.openDataFolder()}>
              <FolderOpenIcon /> Abrir carpeta de datos
            </Button>
          </div>
          {info && <p className="text-xs text-muted-foreground">Datos en: {info.dataPath}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Exportar o restaurar</CardTitle>
          <CardDescription>Para pasar los datos a otra computadora o recuperar una copia.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button variant="outline" onClick={run(() => api.backupExport(), 'Respaldo exportado')}>
            Exportar respaldo…
          </Button>
          <Button variant="outline" onClick={() => setConfirmRestore(true)}>
            Restaurar respaldo…
          </Button>
        </CardContent>
      </Card>
      <AlertDialog open={confirmRestore} onOpenChange={setConfirmRestore}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Restaurar un respaldo?</AlertDialogTitle>
            <AlertDialogDescription>
              Los datos actuales se reemplazan por los del archivo que elijas. Antes se guarda una copia de lo actual en la carpeta “antes-de-restaurar”.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={run(() => api.backupRestore(), 'Respaldo restaurado')}>Elegir archivo</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ---------------- Actualizaciones ----------------

function UpdatesSection() {
  const status = useUpdater()
  const [info, setInfo] = React.useState<AppInfo | null>(null)
  React.useEffect(() => {
    void api.appInfo().then(setInfo)
  }, [])
  const text: Record<string, string> = {
    idle: 'Todavía no se buscaron actualizaciones.',
    checking: 'Buscando actualizaciones…',
    'not-available': 'Tenés la última versión.'
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Versión {info?.version}</CardTitle>
        <CardDescription>La app busca versiones nuevas sola al abrirse. Cuando haya una, aparece un botón “Actualizar” abajo a la izquierda.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="text-sm">
          {status.state in text && text[status.state]}
          {status.state === 'available' && `Hay una versión nueva: v${status.version}.`}
          {status.state === 'downloading' && (
            <div className="flex flex-col gap-2">
              Descargando… {status.percent}% <Progress value={status.percent} />
            </div>
          )}
          {status.state === 'downloaded' && `La versión v${status.version} está lista para instalarse.`}
          {status.state === 'error' && <span className="text-destructive">No se pudo buscar: {status.message}</span>}
          {status.state === 'disabled' && <span className="text-muted-foreground">{status.message}</span>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={status.state === 'disabled' || status.state === 'checking'} onClick={() => api.updaterCheck()}>
            <RefreshCwIcon /> Buscar ahora
          </Button>
          {status.state === 'available' && <Button onClick={() => api.updaterDownload()}>Descargar v{status.version}</Button>}
          {status.state === 'downloaded' && <Button onClick={() => api.updaterInstall()}>Reiniciar e instalar</Button>}
        </div>
      </CardContent>
    </Card>
  )
}

// ---------------- Página ----------------

const CATALOG_HELP: Record<string, string> = {
  eval_items: 'Los ítems que se puntúan en cada clase. Si uno ya se usó, al borrarlo queda desactivado para no perder el historial.',
  instructors: 'Los instructores que aparecen al cargar una clase.',
  class_types: 'Por ejemplo: Normal, Evaluación, Pista.',
  categories: 'Categorías de licencia.'
}

export function SettingsPage() {
  const [section, setSection] = React.useState<SectionId>('general')
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader title="Configuración" />
      <div className="flex gap-8">
        <nav className="flex w-52 shrink-0 flex-col gap-0.5">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              className={cn(
                'rounded-md px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
                section === s.id && 'bg-accent font-medium text-accent-foreground'
              )}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <div key={section} className="min-w-0 flex-1 animate-enter">
          {section === 'general' && <GeneralSection />}
          {section === 'templates' && <TemplatesSection />}
          {(section === 'eval_items' || section === 'instructors' || section === 'class_types' || section === 'categories') && (
            <Card>
              <CardHeader>
                <CardTitle>{SECTIONS.find((s) => s.id === section)?.label}</CardTitle>
              </CardHeader>
              <CardContent>
                <CatalogEditor key={section} kind={section} help={CATALOG_HELP[section]} />
              </CardContent>
            </Card>
          )}
          {section === 'backup' && <BackupSection />}
          {section === 'updates' && <UpdatesSection />}
        </div>
      </div>
    </div>
  )
}
