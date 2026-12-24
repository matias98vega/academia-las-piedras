import * as React from 'react'
import { toast } from 'sonner'
import { FolderOpenIcon, ImageIcon, PlusIcon, RefreshCwIcon, RotateCcwIcon, Trash2Icon } from 'lucide-react'
import type { AppInfo, Settings, Template } from '@shared/types'
import { buildAppointmentContext, buildContext, renderTemplate, TEMPLATE_KINDS, unknownVariablesFor } from '@shared/message'
import type { TemplateKind, WorkDay } from '@shared/types'
import { WEEKDAYS, toMinutes } from '@shared/agenda'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useModules, useTemplateKinds } from '@/modules'
import { MODULE_IDS, MODULE_INFO, type ModuleId } from '@shared/types'
import { parseNumber } from '@shared/format'
import { api } from '@/lib/api'
import { notifyDeleted } from '@/lib/undo'
import { useConfirm } from '@/components/confirm'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useUpdater } from '@/hooks/use-updater'
import { PageHeader } from '@/components/layout'
import { TodoSettings } from '@/components/todo-sections'
import { CatalogEditor } from '@/components/catalog-editor'
import { ShortcutSettings } from '@/components/shortcut-settings'
import { SecuritySection } from '@/components/security-settings'
import { DesktopSection } from '@/components/desktop-settings'
import { LicenseSection, useLicense } from '@/components/license'
import { useLocation } from 'react-router-dom'
import { WhatsAppPreview } from '@/components/whatsapp-preview'
import { Field } from '@/components/field'
import { AcademyLogo, logoFromFile } from '@/components/academy-logo'
import { NumberInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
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

const CORE_SECTIONS = [
  { id: 'general', label: 'General' },
  { id: 'desktop', label: 'Nombre e ícono' },
  { id: 'modules', label: 'Módulos' },
  { id: 'todo', label: 'Pendientes' },
  { id: 'templates', label: 'Plantillas de mensaje' },
  { id: 'eval_items', label: 'Ítems de evaluación' },
  { id: 'instructors', label: 'Instructores' },
  { id: 'class_types', label: 'Tipos de clase' },
  { id: 'categories', label: 'Categorías' }
]
const END_SECTIONS = [
  { id: 'security', label: 'Seguridad' },
  { id: 'shortcuts', label: 'Atajos de teclado' },
  { id: 'backup', label: 'Respaldos' },
  { id: 'updates', label: 'Actualizaciones' }
]
const CATALOG_SECTIONS = ['eval_items', 'instructors', 'class_types', 'categories'] as const

// ---------------- Módulos ----------------

function ModulesSection() {
  const { settings, saveSettings } = useApp()
  const { view } = useLicense()
  const included = (id: ModuleId) => view.modules?.[id] !== false
  return (
    <Card>
      <CardHeader>
        <CardTitle>Módulos</CardTitle>
        <CardDescription>Prendé solo lo que la academia usa. Apagar un módulo oculta sus pantallas y botones, pero no borra sus datos: al volver a prenderlo, está todo como estaba.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col">
        {MODULE_IDS.map((id) => (
          <label key={id} className="flex items-center gap-4 border-b py-3.5 last:border-0">
            <Switch
              checked={settings.modules[id] !== false}
              disabled={!included(id)}
              onCheckedChange={async (v) => {
                await saveSettings({ modules: { ...settings.modules, [id]: v } })
                toast.success(`${MODULE_INFO[id].name}: ${v ? 'activado' : 'desactivado'}`)
              }}
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{MODULE_INFO[id].name}</span>
              <span className="text-sm text-muted-foreground">{MODULE_INFO[id].description}</span>
              {!included(id) && <span className="text-sm text-muted-foreground">No está incluido en tu licencia. Los datos que ya tenías se conservan.</span>}
            </span>
          </label>
        ))}
      </CardContent>
    </Card>
  )
}

// ---------------- General ----------------

/** Logo de la academia: arriba del menú, en las pantallas de la licencia y en la ficha en PDF. Se guarda al elegirlo. */
function LogoField() {
  const { settings, saveSettings } = useApp()
  const input = React.useRef<HTMLInputElement>(null)
  const [busy, setBusy] = React.useState(false)
  const save = async (academyLogo: string, ok: string) => {
    setBusy(true)
    try {
      await saveSettings({ academyLogo })
      toast.success(ok)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const choose = async (file: File | undefined) => {
    if (!file) return
    try {
      await save(await logoFromFile(file), 'Logo guardado')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  return (
    <div className="col-span-2 flex items-center gap-4">
      <AcademyLogo className="size-16" />
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Logo</span>
        <span className="text-sm text-muted-foreground">
          {settings.academyLogo ? 'Aparece arriba del menú y en la ficha en PDF.' : 'Sin logo se ven las iniciales de la academia.'}
        </span>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
            <ImageIcon /> {settings.academyLogo ? 'Cambiar logo…' : 'Elegir logo…'}
          </Button>
          {settings.academyLogo && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void save('', 'Logo quitado')}>
              Quitar
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            void choose(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}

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
    // el logo se guarda aparte, apenas se elige (acá podría estar viejo)
    await saveSettings({ ...form, academyLogo: settings.academyLogo, scoreMin, scoreMax, scoreStep })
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
          <Field label="Nº de alumno" hint="Un número propio para cada alumno, como el de las planillas de papel. Va al registrarlo, en la lista y en la contabilidad.">
            <label className="flex h-9 items-center gap-3 text-sm">
              <Switch checked={form.studentNumbers} onCheckedChange={(v) => set('studentNumbers', v)} />
              {form.studentNumbers ? 'Se usa' : 'No se usa'}
            </label>
          </Field>
          <LogoField />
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
          <Field label="Botón “Copiar texto”" hint="Para pegar el mensaje a mano en otro lado. Normalmente no hace falta.">
            <label className="flex h-9 items-center gap-3 text-sm">
              <Switch checked={form.showCopyButton} onCheckedChange={(v) => set('showCopyButton', v)} />
              {form.showCopyButton ? 'Se muestra' : 'Oculto'}
            </label>
          </Field>
          <Field label="Código de país" htmlFor="cc" hint="Se agrega a los celulares que no lo tienen (Uruguay: 598)">
            <NumberInput id="cc" value={form.countryCode} onValueChange={(v) => set('countryCode', v.slice(0, 3))} />
          </Field>
          <Field
            label="Comentario del instructor"
            hint={
              form.shareInstructorComment
                ? 'Va en el resumen de la clase que se le manda al alumno.'
                : 'Queda para uso interno: se ve en la ficha, pero no se manda al alumno.'
            }
          >
            <label className="flex h-9 items-center gap-3 text-sm">
              <Switch checked={form.shareInstructorComment} onCheckedChange={(v) => set('shareInstructorComment', v)} />
              {form.shareInstructorComment ? 'Se manda al alumno' : 'Solo uso interno'}
            </label>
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
          <Field label="Scroll suave" hint="Con la ruedita del mouse la pantalla se desliza en vez de saltar, como al deslizar el dedo en el celular.">
            <label className="flex h-9 items-center gap-3 text-sm">
              <Switch checked={form.smoothScroll} onCheckedChange={(v) => set('smoothScroll', v)} />
              {form.smoothScroll ? 'Prendido' : 'Apagado'}
            </label>
          </Field>
          <Field label="Selección que se desliza" hint="La opción elegida (Mes / Año, forma de pago, pestañas, el menú) se marca con una pastilla que viaja de una a otra.">
            <label className="flex h-9 items-center gap-3 text-sm">
              <Switch checked={form.slidingSelection} onCheckedChange={(v) => set('slidingSelection', v)} />
              {form.slidingSelection ? 'Prendida' : 'Apagada'}
            </label>
          </Field>
          <Field label="Números que ruedan" hint="Los totales y contadores giran como un cuentakilómetros al aparecer y al cambiar.">
            <label className="flex h-9 items-center gap-3 text-sm">
              <Switch checked={form.rollingNumbers} onCheckedChange={(v) => set('rollingNumbers', v)} />
              {form.rollingNumbers ? 'Prendidos' : 'Apagados'}
            </label>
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
  instructor: 'Gonzalo',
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

const SAMPLE_PAYMENT = { nombre: 'Lucía', apellido: 'Fernández', saldo: '$ 2.400', total: '$ 12.000', pagado: '$ 9.600' }
const SAMPLE_PERMIT = { nombre: 'Lucía', apellido: 'Fernández', categoria: 'A', vence: '07/12/2026', cuando_vence: 'vence en 9 días' }
const SAMPLE_PASSED = { nombre: 'Lucía', apellido: 'Fernández', categoria: 'A', fecha: '28/11/2026' }

const SAMPLE_APPOINTMENT = buildAppointmentContext(
  { date: '2026-11-29', start: '10:00', duration: 60, instructorName: 'Gonzalo', vehicleName: 'Auto', classTypeName: 'Normal', categoryName: 'A', notes: '', firstName: 'Lucía', lastName: 'Fernández' },
  '',
  '2026-11-28'
)

function TemplatesSection() {
  const kinds = useTemplateKinds()
  const [kind, setKind] = React.useState<TemplateKind>('lesson')
  return (
    <div className="flex flex-col gap-4">
      <Tabs value={kind} onValueChange={(v) => setKind(v as TemplateKind)}>
        <TabsList className="h-auto flex-wrap justify-start">
          {kinds.map((k) => (
            <TabsTrigger key={k} value={k} className="flex-none">
              {TEMPLATE_KINDS[k].label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <p className="text-sm text-muted-foreground">{TEMPLATE_KINDS[kind].description}</p>
      <div key={kind} className="animate-fade">
        <TemplatesEditor kind={kind} />
      </div>
    </div>
  )
}

function TemplatesEditor({ kind }: { kind: TemplateKind }) {
  const { settings } = useApp()
  const [list, setList] = React.useState<Template[]>([])
  const [selected, setSelected] = React.useState<number | 'new' | null>(null)
  const [name, setName] = React.useState('')
  const [body, setBody] = React.useState('')
  const [isDefault, setIsDefault] = React.useState(false)
  const ref = React.useRef<HTMLTextAreaElement>(null)
  const [confirm, confirmElement] = useConfirm()

  const load = React.useCallback(async () => {
    const t = await api.templatesList(kind)
    setList(t)
    return t
  }, [kind])

  React.useEffect(() => {
    void load().then((t) => t[0] && pick(t[0]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pick(t: Template | 'new') {
    if (t === 'new') {
      setSelected('new')
      setName(`Nueva ${TEMPLATE_KINDS[kind].label.toLowerCase()}`)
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
      const saved = await api.templateSave({ id: selected === 'new' ? undefined : (selected ?? undefined), kind, name, body, isDefault })
      await load()
      pick(saved)
      toast.success('Plantilla guardada')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function remove() {
    if (typeof selected !== 'number') return
    if (!(await confirm({ title: `¿Eliminar la plantilla «${name}»?` }))) return
    try {
      await api.templateDelete(selected)
      const t = await load()
      if (t[0]) pick(t[0])
      notifyDeleted('Plantilla eliminada')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  /** Las plantillas que vienen con la app no se borran: se vuelven a su texto original. */
  async function reset() {
    if (typeof selected !== 'number') return
    const ok = await confirm({
      title: '¿Restablecer la plantilla original?',
      description: 'Se pierden los cambios que le hicieron a esta plantilla y vuelve al texto que trae la app.',
      action: 'Restablecer'
    })
    if (!ok) return
    try {
      const t = await api.templateReset(selected)
      await load()
      pick(t)
      notifyDeleted('Plantilla restablecida')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const unknown = unknownVariablesFor(kind, body)
  const sample =
    kind === 'lesson'
      ? // si el comentario es de uso interno, la vista previa lo muestra como le llega al alumno: sin él
        { ...SAMPLE, comentario: settings.shareInstructorComment ? SAMPLE.comentario : '' }
      : kind === 'payment'
        ? SAMPLE_PAYMENT
        : kind === 'permit'
          ? SAMPLE_PERMIT
          : kind === 'exam_passed'
            ? SAMPLE_PASSED
            : SAMPLE_APPOINTMENT
  const preview = renderTemplate(body, { ...sample, academia: settings.academyName })
  const builtin = typeof selected === 'number' && !!list.find((t) => t.id === selected)?.builtin

  return (
    <div className="flex flex-col gap-4">
      {confirmElement}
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
              {TEMPLATE_KINDS[kind].variables.map((v) => (
                <Hint key={v.key} label={`${v.description} · clic para insertarla`}>
                  <button type="button" onClick={() => insert(v.key)} className="rounded-md border bg-muted/50 px-2 py-0.5 font-mono text-xs hover:bg-accent">
                    {`{${v.key}}`}
                  </button>
                </Hint>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={isDefault} onCheckedChange={setIsDefault} /> Usar por defecto
              </label>
              <div className="flex gap-2">
                {typeof selected === 'number' &&
                  (builtin ? (
                    <Hint label="Viene con la app: no se puede borrar, pero se puede volver a su texto original">
                      <Button variant="ghost" onClick={reset}>
                        <RotateCcwIcon /> Restablecer
                      </Button>
                    </Hint>
                  ) : (
                    <Button variant="ghost" onClick={remove}>
                      <Trash2Icon /> Eliminar
                    </Button>
                  ))}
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

// ---------------- Datos de prueba ----------------

function DemoCard() {
  const { bump, refreshCatalogs } = useApp()
  const [confirm, confirmElement] = useConfirm()
  const [loaded, setLoaded] = React.useState<boolean | null>(null)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => {
    void api.demoStatus().then(setLoaded)
  }, [])
  async function run(load: boolean) {
    if (!load && !(await confirm({ title: '¿Quitar los datos de prueba?', description: 'Se borran los alumnos de prueba con sus clases, turnos y pagos. Los alumnos reales no se tocan.', action: 'Quitar' }))) return
    setBusy(true)
    try {
      if (load) {
        await api.demoLoad()
        toast.success('Se cargaron 8 alumnos de prueba con clases y turnos.')
      } else {
        const n = await api.demoRemove()
        notifyDeleted(`Se borraron ${n} alumnos de prueba con sus clases y turnos.`, () => void api.demoStatus().then(setLoaded))
      }
      setLoaded(load)
      await refreshCatalogs()
      bump()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Datos de prueba</CardTitle>
        <CardDescription>
          Alumnos inventados, con clases y turnos, para probar la app o mostrarla. Quedan marcados como “Alumno de prueba” y se borran con un clic, sin tocar los
          alumnos reales.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {confirmElement}
        {loaded ? (
          <Button variant="outline" disabled={busy} onClick={() => run(false)}>
            <Trash2Icon /> Quitar datos de prueba
          </Button>
        ) : (
          <Button variant="outline" disabled={busy || loaded === null} onClick={() => run(true)}>
            Cargar datos de prueba
          </Button>
        )}
      </CardContent>
    </Card>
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
      <DemoCard />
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
        <CardDescription>
          La app busca y descarga las versiones nuevas sola. Cuando hay una lista, aparece “Reiniciar para actualizar” abajo a la izquierda: la app se cierra y se
          vuelve a abrir actualizada, sin instalar nada a mano. Si no se toca, se actualiza al cerrarla.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="text-sm">
          {status.state in text && text[status.state]}
          {status.state === 'available' && `Hay una versión nueva: v${status.version}. Se está descargando…`}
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
          {status.state === 'downloaded' && <Button onClick={() => api.updaterInstall()}>Reiniciar para actualizar</Button>}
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
  categories: 'Categorías de licencia. Un alumno puede tener cursos de varias categorías (por ejemplo, auto y moto).',
  vehicles: 'Los autos y motos de la academia. Un vehículo no puede estar en dos clases al mismo tiempo.'
}

export function SettingsPage() {
  const location = useLocation()
  const [section, setSection] = React.useState<string>((location.state as { section?: string } | null)?.section ?? 'general')
  // el aviso de la licencia abre directo esa sección (también si ya estaba en Configuración)
  const askedSection = (location.state as { section?: string } | null)?.section
  React.useEffect(() => {
    if (askedSection) setSection(askedSection)
  }, [askedSection, location.key])
  const modules = useModules()
  const moduleSections = modules.flatMap((m) => m.settings ?? [])
  // "Licencia" solo aparece si esta versión usa licencias
  const license = useLicense()
  const licenseSections = license.view.state === 'disabled' ? [] : [{ id: 'license', label: 'Licencia' }]
  const SECTIONS = [...CORE_SECTIONS, ...moduleSections, ...END_SECTIONS, ...licenseSections]
  const active = SECTIONS.some((s) => s.id === section) ? section : 'general'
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
                active === s.id && 'bg-accent font-medium text-accent-foreground'
              )}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <div key={active} className="min-w-0 flex-1 animate-enter">
          {active === 'general' && <GeneralSection />}
          {active === 'desktop' && <DesktopSection />}
          {active === 'modules' && <ModulesSection />}
          {active === 'todo' && <TodoSettings />}
          {active === 'templates' && <TemplatesSection />}
          {moduleSections.find((s) => s.id === active)?.element}
          {(CATALOG_SECTIONS as readonly string[]).includes(active) && (
            <Card>
              <CardHeader>
                <CardTitle>{SECTIONS.find((s) => s.id === active)?.label}</CardTitle>
              </CardHeader>
              <CardContent>
                <CatalogEditor key={active} kind={active as (typeof CATALOG_SECTIONS)[number]} help={CATALOG_HELP[active]} />
              </CardContent>
            </Card>
          )}
          {active === 'security' && <SecuritySection />}
          {active === 'shortcuts' && <ShortcutSettings />}
          {active === 'backup' && <BackupSection />}
          {active === 'updates' && <UpdatesSection />}
          {active === 'license' && <LicenseSection />}
        </div>
      </div>
    </div>
  )
}
