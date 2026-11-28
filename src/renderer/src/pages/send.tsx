import * as React from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CheckIcon, ChevronRightIcon, CopyIcon, MessageCircleIcon, PencilIcon, RotateCcwIcon } from 'lucide-react'
import type { Lesson, StudentDetail, Template } from '@shared/types'
import { formatDate, formatPhone, normalizePhone, validatePhone } from '@shared/format'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { PageHeader } from '@/components/layout'
import { AnimatedHeight } from '@/components/animated-height'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Muestra el formato de WhatsApp (*negrita*, _cursiva_) como se verá en el chat. */
function WhatsAppPreview({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_)/g)
  return (
    <div className="max-w-xl rounded-lg border bg-card px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap shadow-xs">
      {parts.map((p, i) =>
        /^\*[^*]+\*$/.test(p) ? (
          <strong key={i}>{p.slice(1, -1)}</strong>
        ) : /^_[^_]+_$/.test(p) ? (
          <em key={i}>{p.slice(1, -1)}</em>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      )}
    </div>
  )
}

export function SendPage() {
  const { id } = useParams()
  const lessonId = Number(id)
  const navigate = useNavigate()
  const { settings } = useApp()
  const [lesson, setLesson] = React.useState<Lesson | null>(null)
  const [detail, setDetail] = React.useState<StudentDetail | null>(null)
  const [templates, setTemplates] = React.useState<Template[]>([])
  const [templateId, setTemplateId] = React.useState<string>('')
  const [text, setText] = React.useState('')
  const [edited, setEdited] = React.useState(false)
  const [editing, setEditing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  const load = React.useCallback(async () => {
    const l = await api.lessonGet(lessonId)
    if (!l) return
    const [d, t] = await Promise.all([api.studentGet(l.studentCi), api.templatesList()])
    setLesson(l)
    setDetail(d)
    setTemplates(t)
    setTemplateId((cur) => cur || String(t.find((x) => x.isDefault)?.id ?? t[0]?.id ?? ''))
  }, [lessonId])

  React.useEffect(() => {
    void load()
  }, [load])

  const regenerate = React.useCallback(async () => {
    if (!templateId) return
    setText(await api.messageBuild(lessonId, Number(templateId)))
    setEdited(false)
  }, [lessonId, templateId])

  React.useEffect(() => {
    void regenerate()
  }, [regenerate])

  if (!lesson || !detail) return null
  const student = detail.student
  const name = `${student.firstName} ${student.lastName}`
  const phone = validatePhone(student.phone, settings.countryCode) ? null : normalizePhone(student.phone, settings.countryCode)

  async function openWhatsApp() {
    setBusy(true)
    try {
      const r = await api.sendWhatsApp(lessonId, text)
      if (r.ok) {
        toast.success('Se abrió el chat con el mensaje escrito. Solo falta tocar enviar en WhatsApp.')
        await load()
      } else toast.error(r.error ?? 'No se pudo abrir WhatsApp.')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    await api.copyText(text)
    toast.success('Texto copiado. Pegalo en el chat del alumno.')
  }

  async function markSent() {
    await api.markSent(lessonId, 'manual')
    toast.success('Marcado como enviado')
    await load()
  }

  async function nextPending() {
    const pending = await api.pendingSends()
    const next = pending.find((p) => p.lessonId !== lessonId)
    navigate(next ? `/clases/${next.lessonId}/enviar` : '/envios')
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        breadcrumb={
          <>
            <Link to="/" className="hover:text-foreground">
              Alumnos
            </Link>
            <ChevronRightIcon className="size-3.5" />
            <Link to={`/alumnos/${student.ci}`} className="hover:text-foreground">
              {name}
            </Link>
            <ChevronRightIcon className="size-3.5" />
            <span className="text-foreground">Envío · Clase {lesson.number}</span>
          </>
        }
        title="Revisar y enviar"
        description={`Clase ${lesson.number} del ${formatDate(lesson.date)} · ${lesson.classTypeName ?? ''} · ${lesson.instructorName ?? ''}`}
      />

      <div className="flex flex-wrap items-start gap-6">
        <Card className="min-w-0 flex-[2_1_520px] gap-0 overflow-hidden py-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <MessageCircleIcon className="size-4" /> Mensaje de WhatsApp
              {edited && <Badge variant="secondary">Editado</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <Select value={templateId} onValueChange={setTemplateId}>
                <SelectTrigger size="sm" className="w-56" aria-label="Plantilla">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {edited && (
                <Button variant="ghost" size="sm" onClick={regenerate}>
                  <RotateCcwIcon /> Volver a generar
                </Button>
              )}
              <Button variant={editing ? 'secondary' : 'outline'} size="sm" onClick={() => setEditing((e) => !e)}>
                <PencilIcon /> {editing ? 'Ver vista previa' : 'Editar texto'}
              </Button>
            </div>
          </div>
          <AnimatedHeight>
          <div key={editing ? 'edit' : 'preview'} className="animate-fade bg-muted/50 p-5">
            {editing ? (
              <Textarea
                className="min-h-96 bg-card font-mono text-[13px]"
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  setEdited(true)
                }}
              />
            ) : (
              <WhatsAppPreview text={text} />
            )}
          </div>
          </AnimatedHeight>
          <div className="border-t px-5 py-3 text-xs text-muted-foreground">
            Los cambios valen solo para este envío. Para cambiar el mensaje de todos, editá la plantilla en Configuración.
          </div>
        </Card>

        <div className="flex flex-[1_1_280px] flex-col gap-4">
          <Card className="gap-3">
            <CardHeader>
              <CardTitle>Destinatario</CardTitle>
              <CardDescription>{name}</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-2 text-sm">
              <span>
                WhatsApp
                <br />
                <span className="text-muted-foreground">{student.phone ? formatPhone(student.phone, settings.countryCode) : 'Sin celular'}</span>
              </span>
              {phone ? <Badge variant="success">Listo</Badge> : <Badge variant="warning">Falta el celular</Badge>}
            </CardContent>
          </Card>

          <Card className="gap-3">
            <CardContent className="flex flex-col gap-2">
              <Button size="lg" disabled={!phone || busy || !text} onClick={openWhatsApp}>
                <MessageCircleIcon /> Abrir chat de WhatsApp
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Abre {settings.whatsappTarget === 'desktop' ? 'la app de WhatsApp' : 'WhatsApp Web'} con el mensaje ya escrito.
              </p>
              <Button variant="outline" onClick={copy} disabled={!text}>
                <CopyIcon /> Copiar texto
              </Button>
              <Button variant="ghost" className="text-muted-foreground" onClick={markSent}>
                <CheckIcon /> Marcar como enviado
              </Button>
              {!phone && (
                <Button variant="link" asChild>
                  <Link to={`/alumnos/${student.ci}`}>Cargar el celular en la ficha</Link>
                </Button>
              )}
            </CardContent>
          </Card>

          <Card className="gap-3">
            <CardHeader>
              <CardTitle>Historial</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              {lesson.sends.length ? (
                lesson.sends.map((s) => (
                  <div key={s.id} className="flex justify-between text-muted-foreground">
                    <span>{s.channel === 'whatsapp' ? 'WhatsApp' : 'Marcado a mano'}</span>
                    <span>
                      {formatDate(s.sentAt.slice(0, 10))} {new Date(s.sentAt).toLocaleTimeString('es-UY', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))
              ) : (
                <span className="text-muted-foreground">Todavía no se envió.</span>
              )}
              {lesson.sends.length > 0 && (
                <Button variant="outline" size="sm" className="mt-2" onClick={nextPending}>
                  Siguiente envío pendiente
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
