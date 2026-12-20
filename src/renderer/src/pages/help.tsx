import type { ModuleId } from '@shared/types'
import * as React from 'react'
import { FileDownIcon, LightbulbIcon, RouteIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn, errorMessage } from '@/lib/utils'
import { api } from '@/lib/api'
import { academyLogoDataUrl } from '@/components/academy-logo'
import { LegalDocButtons, useLegalDoc } from '@/components/legal'
import { SHORTCUT_ACTIONS, shortcutLabel } from '@shared/shortcuts'
import { useShortcuts } from '@/hooks/use-shortcuts'
import { useApp } from '@/hooks/app-context'
import { PageHeader } from '@/components/layout'
import { useTour } from '@/components/tour'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import inicio from '@/assets/help/inicio.webp'
import alumnos from '@/assets/help/alumnos.webp'
import ficha from '@/assets/help/ficha.webp'
import clase from '@/assets/help/clase.webp'
import enviar from '@/assets/help/enviar.webp'
import agenda from '@/assets/help/agenda.webp'
import agendarClase from '@/assets/help/agendar-clase.webp'
import agendarPrueba from '@/assets/help/agendar-prueba.webp'
import pruebas from '@/assets/help/pruebas.webp'
import instancias from '@/assets/help/instancias.webp'
import disponibilidad from '@/assets/help/disponibilidad.webp'
import paraHacer from '@/assets/help/para-hacer.webp'
import paraHacerConfig from '@/assets/help/para-hacer-config.webp'
import permisos from '@/assets/help/permisos.webp'
import pagos from '@/assets/help/pagos.webp'
import contabilidad from '@/assets/help/contabilidad.webp'
import plantillas from '@/assets/help/plantillas.webp'
import estadisticas from '@/assets/help/estadisticas.webp'
import modulos from '@/assets/help/modulos.webp'
import respaldos from '@/assets/help/respaldos.webp'

// ---------- piezas ----------

/** Captura de pantalla (modo oscuro). Al tocarla se ve en grande. */
function Shot({ src, alt }: { src: string; alt: string }) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      {/* el marco toma el tamaño de la captura (no la estira); si es muy chica, se agranda hasta un mínimo */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group w-fit max-w-full self-start overflow-hidden rounded-lg border bg-black shadow-sm transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        aria-label={`Ver en grande: ${alt}`}
      >
        <img src={src} alt={alt} loading="lazy" className="block h-auto max-w-full min-w-[min(100%,26rem)] transition-transform duration-300 group-hover:scale-[1.01]" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* ocupa toda la ventana (transparente) y la captura va centrada lo más grande posible; tocarla la cierra */}
        <DialogContent
          movable={false}
          className="h-[calc(100vh-3rem)] max-h-none w-[calc(100vw-3rem)] max-w-none place-items-center border-0 bg-transparent p-0 shadow-none sm:max-w-none"
          onClick={() => setOpen(false)}
        >
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          <DialogDescription className="sr-only">Captura de pantalla</DialogDescription>
          <img src={src} alt={alt} className="max-h-full max-w-full min-w-[min(100%,32rem)] cursor-zoom-out rounded-lg border object-contain shadow-2xl" />
        </DialogContent>
      </Dialog>
    </>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm leading-relaxed font-normal text-muted-foreground [&_b]:font-medium [&_b]:text-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:text-foreground">{children}</CardContent>
    </Card>
  )
}

/** Pasos numerados. */
function Steps({ children }: { children: React.ReactNode }) {
  return <ol className="ml-5 flex list-decimal flex-col gap-1.5 marker:text-muted-foreground">{children}</ol>
}

/** Lista de puntos. */
function Points({ children }: { children: React.ReactNode }) {
  return <ul className="ml-5 flex list-disc flex-col gap-1.5 marker:text-muted-foreground">{children}</ul>
}

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-lg border bg-muted/40 px-4 py-3">
      <LightbulbIcon className="mt-0.5 size-4 shrink-0 text-brand-orange" />
      <div>{children}</div>
    </div>
  )
}

const H = ({ children }: { children: React.ReactNode }) => <h3 className="pt-2 text-sm font-semibold text-foreground">{children}</h3>

/** El atajo actual de una acción (puede haberse cambiado en Configuración). */
function Sc({ id }: { id: string }) {
  const label = shortcutLabel(useShortcuts()[id])
  return label ? <Kbd>{label}</Kbd> : <span className="italic">sin atajo</span>
}

/** La tabla de atajos, con los que están configurados ahora. */
function ShortcutsTable() {
  const shortcuts = useShortcuts()
  const { settings } = useApp()
  const rows = SHORTCUT_ACTIONS.filter((a) => shortcuts[a.id] && (!a.module || settings.modules[a.module] !== false))
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2.5">
      {rows.map((a) => (
        <React.Fragment key={a.id}>
          <Kbd className="justify-self-start">{shortcutLabel(shortcuts[a.id])}</Kbd>
          <span>{a.label}</span>
        </React.Fragment>
      ))}
    </div>
  )
}

// ---------- secciones ----------

interface HelpSection {
  id: string
  label: string
  /** Si depende de un módulo, se oculta cuando está apagado. */
  module?: ModuleId
  body: React.ReactNode
}

const SECTIONS: HelpSection[] = [
  {
    id: 'inicio',
    label: 'Primeros pasos',
    body: (
      <Section title="Primeros pasos">
        <p>La app guarda los alumnos, sus clases y notas, la agenda, las pruebas, los pagos y los mensajes por WhatsApp. Todo queda en esta computadora (con respaldos automáticos).</p>
        <Shot src={inicio} alt="La pantalla principal con el menú a la izquierda" />
        <Points>
          <li>
            <b>El menú</b> de la izquierda lleva a cada pantalla. Los números al lado son cosas pendientes (por ejemplo, recordatorios sin mandar).
          </li>
          <li>
            <b>El buscador</b> de arriba (<Sc id="search" />) encuentra alumnos por nombre o cédula, y también pantallas.
          </li>
          <li>
            <b>Volver</b> está en la cabecera de cada pantalla (también <Sc id="back" /> o el botón “atrás” del mouse).
          </li>
          <li>
            El botón de la cabecera (o <Sc id="toggleMenu" />) achica el menú para tener más lugar.
          </li>
          <li>
            <b>Clic derecho</b> sobre casi cualquier cosa (un alumno, un turno, una clase) muestra más opciones.
          </li>
        </Points>
        <Tip>
          Si borrás o cambiás algo por error, el aviso que aparece abajo a la derecha trae <b>Deshacer</b>. Se puede usar mientras no hagas otro cambio.
        </Tip>
      </Section>
    )
  },
  {
    id: 'alumnos',
    label: 'Alumnos',
    body: (
      <Section title="Alumnos">
        <Shot src={alumnos} alt="La lista de alumnos" />
        <H>Agregar un alumno</H>
        <Steps>
          <li>
            En <b>Alumnos</b>, tocá <b>Nuevo alumno</b>.
          </li>
          <li>Completá la cédula (se controla el dígito verificador), el nombre y el celular (09X XXX XXX).</li>
          <li>Elegí la categoría (A, B, G1…) y cuántas clases contrató.</li>
        </Steps>
        <p>
          Si la academia usa un <b>Nº de alumno</b> (como el de las planillas de papel), se prende en <b>Configuración → General</b>: aparece al registrarlo
          (sugiere el siguiente), en la lista, en la ficha y en el informe para la contadora, y se puede buscar por él.
        </p>
        <H>Buscar y filtrar</H>
        <p>Escribí parte del nombre o de la cédula. Arriba se puede filtrar por categoría y ver los activos, los finalizados o todos. Las columnas se ordenan tocando su título.</p>
        <H>La ficha del alumno</H>
        <Shot src={ficha} alt="La ficha de un alumno" />
        <Points>
          <li>Arriba: clases realizadas, la última clase y las que le quedan.</li>
          <li>
            <b>Puntuaciones por clase</b>: todas sus notas, en tabla o <b>como la planilla</b> de papel.
          </li>
          <li>
            <b>Sumar</b> (o <b>⋯ → Sumar clases o nuevo curso</b>): más clases, o un curso de otra categoría (por ejemplo, empezó auto y ahora moto). Cada curso lleva sus clases aparte.
          </li>
          <li>
            <b>⋯ → Ficha en PDF</b>: todo el curso en una hoja para imprimir o mandar.
          </li>
        </Points>
        <H>Cuando termina</H>
        <p>
          Clic derecho sobre el alumno en la lista → <b>Marcar como finalizado</b>. No se borra nada: deja de aparecer entre los activos y se puede volver a activar.
        </p>
      </Section>
    )
  },
  {
    id: 'clases',
    label: 'Cargar una clase',
    body: (
      <Section title="Cargar una clase y mandarle el resumen">
        <Steps>
          <li>
            En la ficha del alumno, tocá <b>Cargar clase</b> (o clic derecho sobre el alumno en la lista).
          </li>
          <li>Revisá la categoría, la fecha, el tipo de clase, el instructor y las horas.</li>
          <li>
            Poné la nota de cada ítem, de 1 a 10. Lo que no se elija queda como <b>“No se practicó”</b>.
          </li>
          <li>
            Guardá. La app te lleva a <b>Revisar y enviar</b>.
          </li>
        </Steps>
        <Shot src={clase} alt="El formulario para cargar una clase" />
        <Tip>
          En la planilla de papel, “—” o “/” quiere decir que ese ítem no se practicó, y “2/5” es 2,5. <b>Copiar notas de la clase …</b> trae las notas de la última vez, para
          cambiar solo lo que mejoró.
        </Tip>
        <H>Mandar el resumen por WhatsApp</H>
        <Shot src={enviar} alt="Revisar y enviar el resumen de la clase" />
        <Points>
          <li>El mensaje se arma solo, con las notas comparadas con la clase anterior (↑ subió, ↓ bajó).</li>
          <li>
            <b>Abrir chat de WhatsApp</b> abre la conversación con el texto ya escrito: revisalo y mandalo desde WhatsApp.
          </li>
          <li>
            <b>Editar texto</b> cambia el mensaje solo para este envío.
          </li>
          <li>
            Si lo mandaste por otro lado, <b>Marcar como enviado</b>.
          </li>
          <li>
            Los resúmenes que faltan mandar quedan en <b>Envíos pendientes</b> y en <b>Pendientes</b>.
          </li>
        </Points>
      </Section>
    )
  },
  {
    id: 'agenda',
    label: 'Agenda',
    module: 'agenda',
    body: (
      <Section title="Agenda">
        <Shot src={agenda} alt="La agenda del día con una columna por instructor" />
        <p>
          Una columna por instructor. El calendario de la izquierda marca con puntitos los días con turnos (naranja: falta confirmar). Debajo están los <b>recordatorios</b> de hoy y
          del próximo día hábil, con su botón <b>Enviar</b>.
        </p>
        <H>Agendar una clase</H>
        <Steps>
          <li>
            Tocá un espacio libre en la columna del instructor, o <b>Agendar clase</b>.
          </li>
          <li>Elegí el alumno: la categoría y el vehículo se completan solos.</li>
          <li>Elegí la hora: los horarios ocupados (del instructor, del vehículo o del alumno) aparecen marcados.</li>
          <li>
            <b>Guardar y avisar</b> abre WhatsApp con la confirmación para el alumno.
          </li>
        </Steps>
        <Shot src={agendarClase} alt="El diálogo para agendar una clase" />
        <H>Clases que se repiten</H>
        <p>
          En <b>Agendar clase</b>, activá <b>Repetir: Cada semana</b>, marcá los días y cuántas semanas. Abajo se ven las fechas: las que chocan con otro turno quedan tachadas y no se
          agendan; las demás se pueden sacar tocándolas. La confirmación lleva todas las fechas en un solo mensaje.
        </p>
        <H>Cambiar, cancelar o marcar una falta</H>
        <Points>
          <li>Tocá un turno para ver el detalle, o hacé clic derecho para cambiar el instructor o el vehículo, editarlo o cancelarlo.</li>
          <li>
            <b>Cancelar turno</b> pide confirmación y queda en la agenda como cancelado (se puede reactivar).
          </li>
          <li>
            <b>No vino</b> (en un turno que ya pasó): pregunta si se le descuenta la clase.
          </li>
          <li>
            <b>Eliminar</b> lo borra del todo. Si el alumno no va a venir, es mejor cancelar, así queda registrado.
          </li>
        </Points>
        <Tip>
          La tarjeta <b>Sin próxima clase</b> de la Agenda muestra a los alumnos que tienen clases contratadas y nada agendado: conviene contactarlos.
        </Tip>
      </Section>
    )
  },
  {
    id: 'pruebas',
    label: 'Pruebas',
    module: 'agenda',
    body: (
      <Section title="Pruebas">
        <H>Agendar una prueba</H>
        <Steps>
          <li>
            En la Agenda tocá <b>Agendar prueba</b> (o en la ficha del alumno, <b>⋯ → Agendar prueba</b>).
          </li>
          <li>
            Elegí el alumno y la <b>instancia</b>. Abajo te recuerda cómo le fue en la última prueba, para elegir bien.
          </li>
          <li>Fecha, hora y quién lo acompaña.</li>
        </Steps>
        <Shot src={agendarPrueba} alt="El diálogo para agendar una prueba" />
        <H>Las instancias</H>
        <p>Son las siglas que se anotaban en la pizarra. Cada una dice qué rinde el alumno:</p>
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2">
          {(
            [
              ['Pv', 'Primera vez (teórico y práctico)'],
              ['Pv/St', 'Primera vez sin teórico (solo el práctico)'],
              ['RP/Prac', 'Repite el práctico'],
              ['RP/Teo', 'Repite el teórico (y después hace el práctico)'],
              ['PD/Prac', 'Pendiente el práctico']
            ] as const
          ).map(([s, d]) => (
            <React.Fragment key={s}>
              <Badge variant="outline" className="justify-self-start font-semibold">
                {s}
              </Badge>
              <span className="text-muted-foreground">{d}</span>
            </React.Fragment>
          ))}
        </div>
        <p>
          Se cambian, se agregan o se ordenan en <b>Configuración → Instancias de prueba</b>.
        </p>
        <Shot src={instancias} alt="Configuración de las instancias de prueba" />
        <H>La pantalla Pruebas</H>
        <Shot src={pruebas} alt="La pantalla Pruebas" />
        <p>Es la pizarra de la pared: las pruebas que vienen, juntas por fecha, con la instancia de cada alumno.</p>
        <H>Después de la prueba</H>
        <Points>
          <li>
            <b>Cargar el resultado</b>: clic derecho sobre la prueba, en su detalle o desde <b>Pendientes</b>. Al cargarlo, sale de la pantalla Pruebas.
          </li>
          <li>
            <b>Aprobó</b>: ofrece mandarle la felicitación por WhatsApp y marcarlo como finalizado.
          </li>
          <li>
            <b>No aprobó</b>: se anota qué parte le faltó y ofrece sumarle clases antes de la próxima.
          </li>
        </Points>
      </Section>
    )
  },
  {
    id: 'disponibilidad',
    label: 'Ausencias de instructores',
    module: 'agenda',
    body: (
      <Section title="Ausencias de instructores">
        <p>
          Para licencias, vacaciones o los días que un instructor no trabaja. Se cargan en <b>Configuración → Disponibilidad</b>, o tocando el nombre del instructor arriba de su
          columna en la Agenda.
        </p>
        <Shot src={disponibilidad} alt="Configuración de la disponibilidad de los instructores" />
        <Points>
          <li>Por fechas (del 10 al 20 de enero) o de cada semana (por ejemplo, no trabaja los sábados).</li>
          <li>Todo el día o solo unas horas, con el motivo.</li>
          <li>En la Agenda se ve como una franja rayada, y en esos horarios no se le puede agendar.</li>
          <li>
            Si ya tenía clases en ese tiempo, la app avisa. Esas clases quedan marcadas en naranja y aparecen en <b>Clases para reagendar</b> (en la Agenda y en Pendientes), con un
            botón para cambiarlas.
          </li>
        </Points>
      </Section>
    )
  },
  {
    id: 'para-hacer',
    label: 'Pendientes',
    body: (
      <Section title="Pendientes">
        <p>Todo lo que está pendiente, en un solo lugar. Cada fila tiene su botón para resolverlo; cuando se resuelve, desaparece.</p>
        <Shot src={paraHacer} alt="La pantalla Pendientes" />
        <p>
          Incluye clases para reagendar, resultados de pruebas por cargar, recordatorios, permisos por vencer, resúmenes de clase sin mandar, confirmaciones, felicitaciones, pagos
          por recordar y alumnos sin próxima clase.
        </p>
        <H>Elegir el orden</H>
        <p>
          En <b>Configuración → Pendientes</b> se arrastran las secciones desde la manija ⠿ para cambiar el orden. <b>Destacar</b> las marca en naranja.
        </p>
        <Shot src={paraHacerConfig} alt="Configuración del orden de Pendientes" />
      </Section>
    )
  },
  {
    id: 'permisos',
    label: 'Permisos de práctica',
    module: 'permits',
    body: (
      <Section title="Permisos de práctica">
        <Points>
          <li>
            El permiso se carga en la ficha del alumno (tarjeta <b>Permiso de práctica</b>) con la fecha del certificado médico. Vence a los 180 días; si tiene otra fecha (por ejemplo,
            un trámite especial), se puede poner a mano.
          </li>
          <li>
            La pantalla <b>Permisos</b> muestra los vencidos y los que vencen pronto, con <b>Avisar</b> para mandarle el aviso por WhatsApp.
          </li>
          <li>Al agendar o cargar una clase, la app avisa si el permiso está vencido.</li>
        </Points>
        <Shot src={permisos} alt="La pantalla de permisos de práctica" />
        <p>
          Cuántos días antes avisar se elige en <b>Configuración → Permisos de práctica</b>.
        </p>
      </Section>
    )
  },
  {
    id: 'pagos',
    label: 'Pagos y paquetes',
    module: 'payments',
    body: (
      <Section title="Pagos y paquetes">
        <Points>
          <li>
            Los paquetes (por ejemplo, 10 clases) y el precio de la clase suelta se cargan en <b>Configuración → Pagos y paquetes</b>, por categoría.
          </li>
          <li>Al sumarle clases a un alumno se elige el paquete. Si después cambia el precio, lo que ya se vendió queda igual.</li>
          <li>
            <b>Registrar pago</b>: en la ficha o con clic derecho sobre el alumno. Se elige la forma de pago (contado, débito, crédito o
            transferencia) y después con qué: la tarjeta (Visa, Mastercard…) o el banco (BBVA, Itaú, BROU, Mercado Pago…). Si el alumno hace auto y moto, también a
            qué curso va. Con tarjeta se anota el Nº de comprobante del POS; el Nº de factura es opcional.
          </li>
          <li>
            <b>Descuentos</b>: al registrar un pago se escribe el <b>monto base</b> y se elige el descuento (de fábrica 10 % y 15 %, u “Otro” para escribir
            cualquier porcentaje). Abajo se ve en cuánto queda, que es lo que se cobra y lo que suma la contabilidad. El descuento también salda la deuda: si debía
            $ 1.200 y paga $ 1.080 con el 10 %, queda al día. La lista de descuentos se cambia en <b>Configuración → Pagos y paquetes → Descuentos</b>.
          </li>
          <li>
            La pantalla <b>Pagos</b> muestra quiénes deben y cuánto, con <b>Recordar</b> para mandarle el recordatorio por WhatsApp.
          </li>
        </Points>
        <Shot src={pagos} alt="La pantalla de pagos con los deudores" />
      </Section>
    )
  },
  {
    id: 'contabilidad',
    label: 'Contabilidad',
    module: 'accounting',
    body: (
      <Section title="Contabilidad">
        <Points>
          <li>
            <b>Registrar egreso</b>: cada gasto de la academia (combustible, sueldos, alquiler…), con su tipo, el detalle, la forma de pago (y la tarjeta o el banco) y,
            si hay, el Nº de factura.
          </li>
          <li>
            <b>Registrar ingreso</b>: lo que entra y no es el pago de un alumno (trámites, venta de material…). Los pagos de los alumnos se suman solos como
            “Cobros a alumnos”, separados por curso (auto, moto…).
          </li>
          <li>
            <b>Otros movimientos</b>: los <b>depósitos</b> (plata que pasa de un medio a otro, por ejemplo el efectivo que se lleva al banco) y los{' '}
            <b>retiros de los socios</b>. Ninguno cuenta como ingreso ni egreso, así que no cambian el resultado.
          </li>
          <li>
            Arriba se elige el mes o el año: ingresos, egresos y el resultado, un gráfico mes a mes, en qué se gastó y cuánto entró y salió por cada medio de pago.
          </li>
          <li>Abajo están los movimientos; se editan o se borran con los botones o con clic derecho.</li>
          <li>
            <b>Exportar</b>: el informe del mes o del año para la contadora, en <b>PDF</b> o en <b>Excel</b>. Trae el resumen, los totales por medio de pago y el
            detalle de cada cobro (con el Nº del alumno, el paquete, el comprobante y la factura), cada egreso, los depósitos y los retiros.
          </li>
          <li>
            Los medios de pago (efectivo, cada banco, cada tarjeta…) se configuran en <b>Configuración → Pagos y paquetes</b>, cada uno con las formas para las que sirve
            (una tarjeta, para débito y crédito); los socios y los tipos de egreso y de
            ingreso, en <b>Configuración → Contabilidad</b>.
          </li>
        </Points>
        <Shot src={contabilidad} alt="La pantalla de contabilidad con el resultado del mes" />
      </Section>
    )
  },
  {
    id: 'mensajes',
    label: 'Mensajes y plantillas',
    body: (
      <Section title="Mensajes y plantillas">
        <p>
          Todos los mensajes de WhatsApp salen de una plantilla: resumen de clase, confirmación de clase y de prueba, recordatorio, felicitación, vencimiento de permiso y
          recordatorio de pago. Se editan en <b>Configuración → Plantillas de mensaje</b>, con una vista previa al lado.
        </p>
        <Shot src={plantillas} alt="El editor de plantillas de mensaje" />
        <Points>
          <li>
            Lo que va entre llaves se reemplaza por el dato: <code>{'{nombre}'}</code>, <code>{'{fecha}'}</code>, <code>{'{hora}'}</code>… La lista completa está debajo del texto.
          </li>
          <li>
            Lo que va entre <code>[[ ]]</code> se saca entero si algún dato de adentro está vacío (por ejemplo, el comentario del instructor).
          </li>
          <li>
            <code>*texto*</code> sale en negrita y <code>_texto_</code> en cursiva en WhatsApp.
          </li>
          <li>
            Las plantillas que vienen con la app no se borran, pero se pueden <b>restablecer</b> a su texto original. Las que crees vos sí se borran.
          </li>
        </Points>
      </Section>
    )
  },
  {
    id: 'estadisticas',
    label: 'Estadísticas',
    module: 'stats',
    body: (
      <Section title="Estadísticas">
        <Shot src={estadisticas} alt="El resumen del mes" />
        <Points>
          <li>
            <b>Resumen del mes</b>: clases y horas por instructor (para pagarles), clases por día, uso de los vehículos, alumnos nuevos, pruebas, faltas y lo cobrado.
          </li>
          <li>
            <b>Resumen del año</b>: mes a mes. Tocá una tarjeta para cambiar lo que muestra el gráfico.
          </li>
          <li>
            <b>Resumen general</b>: desde el primer dato. Alumnos, clases por mes, por categoría y cuántas clases toman en promedio hasta aprobar.
          </li>
        </Points>
      </Section>
    )
  },
  {
    id: 'configuracion',
    label: 'Configuración y módulos',
    body: (
      <Section title="Configuración y módulos">
        <Shot src={modulos} alt="Configuración de los módulos" />
        <Points>
          <li>
            <b>Módulos</b>: Agenda, Permisos, Pagos, Envíos pendientes y Estadísticas se pueden apagar si no se usan. Apagarlos no borra nada.
          </li>
          <li>
            <b>Listas</b> (ítems de evaluación, instructores, tipos de clase, categorías, vehículos): se ordenan arrastrando desde la manija ⠿. Si algo ya se usó, al borrarlo queda
            desactivado para no perder el historial.
          </li>
          <li>
            <b>Agenda y horarios</b>: los días y horas en que se trabaja, la duración de las clases y si las faltas descuentan clase.
          </li>
          <li>
            <b>General → Apariencia</b>: modo claro u oscuro y el scroll suave.
          </li>
          <li>
            <b>Atajos de teclado</b>: cambiar el atajo de cada pantalla o acción (ver la sección Atajos de teclado de esta ayuda).
          </li>
        </Points>
      </Section>
    )
  },
  {
    id: 'respaldos',
    label: 'Respaldos y Deshacer',
    body: (
      <Section title="Respaldos y Deshacer">
        <Points>
          <li>Todos los días, al abrir y al cerrar la app, se guarda una copia de los datos.</li>
          <li>
            En <b>Configuración → Respaldos</b> conviene elegir una <b>carpeta extra</b> de Google Drive o OneDrive, así los datos quedan también fuera de la notebook.
          </li>
          <li>
            <b>Exportar</b> guarda una copia donde quieras; <b>Restaurar</b> vuelve a una copia anterior o pasa los datos a otra computadora.
          </li>
          <li>
            <b>Datos de prueba</b>: carga alumnos inventados para practicar o mostrar la app, y se quitan con un clic sin tocar los reales.
          </li>
        </Points>
        <Shot src={respaldos} alt="Configuración de respaldos" />
        <Tip>
          Después de borrar, cancelar o cambiar algo, el aviso trae <b>Deshacer</b> durante unos segundos. Funciona mientras no se haga otro cambio después.
        </Tip>
      </Section>
    )
  },
  {
    id: 'atajos',
    label: 'Atajos de teclado',
    body: (
      <Section title="Atajos de teclado">
        <ShortcutsTable />
        <p>Al pasar el mouse por el menú también se ve el atajo de cada pantalla.</p>
        <H>Cambiarlos</H>
        <Steps>
          <li>
            Andá a <b>Configuración → Atajos de teclado</b>.
          </li>
          <li>Tocá el atajo que querés cambiar y apretá la combinación nueva (Esc para cancelar).</li>
          <li>
            Tiene que llevar <b>Ctrl</b> o <b>Alt</b>, o ser una tecla <b>F1…F12</b>, así no se dispara al escribir. Si la combinación ya era de otra acción, se le quita a esa.
          </li>
        </Steps>
        <p>
          La <b>×</b> deja una acción sin atajo y <b>Restablecer todos</b> vuelve a los de fábrica.
        </p>
      </Section>
    )
  },
  {
    id: 'escritorio',
    label: 'Nombre e ícono',
    body: (
      <Section title="Nombre e ícono del programa">
        <p>
          El acceso directo del escritorio y del menú Inicio se puede llamar como quieran (por ejemplo, “Gestión Academia del Sur”) y llevar el logo de la academia en lugar del
          volante.
        </p>
        <Steps>
          <li>
            Andá a <b>Configuración → Nombre e ícono</b>.
          </li>
          <li>Escribí el nombre (vacío queda “Gestión de la Academia”) y elegí el ícono. A la derecha se ve cómo va a quedar.</li>
          <li>
            Tocá <b>Aplicar</b>. Si la app está anclada a la barra de tareas, ahí cambia el ícono. Windows puede tardar un rato en mostrar el ícono nuevo.
          </li>
        </Steps>
        <p>Al actualizarse, la app vuelve a dejar el nombre y el ícono elegidos.</p>
      </Section>
    )
  },
  {
    id: 'seguridad',
    label: 'Seguridad (PIN)',
    body: (
      <Section title="Seguridad (PIN)">
        <p>
          Un PIN de 4 números para que nadie más entre a las partes que elijas, por ejemplo si la computadora queda sola en la recepción. Viene apagado.
        </p>
        <H>Activarlo</H>
        <Steps>
          <li>
            Andá a <b>Configuración → Seguridad</b> y prendé <b>Activar uso de PIN</b>.
          </li>
          <li>Escribí los 4 números dos veces. Anotalo en un lugar seguro.</li>
          <li>
            Elegí dónde se pide: <b>al abrir la app</b> y en cada parte (de entrada: Pagos, Contabilidad, Estadísticas y Configuración).
          </li>
        </Steps>
        <p>
          Con el PIN puesto una vez, todo queda abierto hasta que pase un rato sin usar la app (se elige en <b>Volver a pedirlo después de</b>) o hasta que toques el{' '}
          <b>candado</b> de arriba, al lado del buscador. Con Pagos protegido, tampoco se ven los saldos en Alumnos, en Pendientes ni en la ficha.
        </p>
        <Tip>
          ¿Se olvidaron el PIN? En la pantalla donde se pide, tocá <b>Me olvidé el PIN</b> e ingresá el código de activación de la licencia: se comprueba por internet y se quita el
          PIN.
        </Tip>
      </Section>
    )
  },
  {
    id: 'datos',
    label: 'Datos personales',
    body: <PersonalDataHelp />
  },
  {
    id: 'actualizaciones',
    label: 'Actualizaciones',
    body: (
      <Section title="Actualizaciones">
        <p>
          La app se actualiza sola: baja la versión nueva mientras se usa y la instala al cerrarla. Cuando hay una lista, aparece un botón arriba de Ayuda para reiniciar en el
          momento. En <b>Configuración → Actualizaciones</b> se ve la versión y se puede buscar a mano.
        </p>
      </Section>
    )
  }
]

/**
 * Lo que tiene que hacer la academia por la Ley 18.331: los datos de los alumnos quedan en su
 * computadora y la responsable es ella. Con la hoja de consentimiento para imprimir.
 */
function PersonalDataHelp() {
  const { settings } = useApp()
  const legal = useLegalDoc()
  const [busy, setBusy] = React.useState(false)
  const consentPdf = async () => {
    setBusy(true)
    try {
      const file = await api.legalConsentPdf(await academyLogoDataUrl(settings.academyLogo))
      if (file) toast.success('Hoja de consentimiento guardada', { description: file, action: { label: 'Abrir', onClick: () => void api.openPdf(file) } })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section title="Datos personales">
      <p>
        Los datos de los alumnos (cédula, celular, clases, notas, pagos) se guardan <b>solo en esta computadora</b> y en los respaldos que elijas: no los recibe nadie más,
        tampoco quien hace la app. Por eso, según la <b>Ley 18.331 de Protección de Datos Personales</b>, la responsable de esos datos es la academia. Esto es lo que
        corresponde hacer:
      </p>
      <p>
        <b>1. Inscribir la base de datos.</b> En gub.uy, el trámite “Inscripción de bases de datos” de la Unidad Reguladora y de Control de Datos Personales (URCDP). Se hace en
        línea con un usuario gub.uy y no tiene costo. La base es la de alumnos; la finalidad, dar los cursos de manejo; y los datos, los que dice la hoja de consentimiento.
      </p>
      <p>
        <b>2. Informar a cada alumno y pedirle su consentimiento.</b> Descargá la hoja, completá a mano el RUT, la dirección y un contacto de la academia, y que la firme cada alumno
        al inscribirse (si es menor, también el padre, la madre o el tutor). Guardá las hojas firmadas. También incluye el permiso para escribirle por WhatsApp.
      </p>
      <div>
        <Button variant="outline" onClick={consentPdf} disabled={busy}>
          <FileDownIcon /> Descargar la hoja de consentimiento (PDF)
        </Button>
      </div>
      <p>
        <b>3. Si un alumno pide sus datos.</b> Tiene derecho a verlos, corregirlos o pedir que se borren, y hay que responderle dentro de los 5 días hábiles. Para darle sus datos:
        <b> Ficha en PDF</b> (en su ficha, menú “⋯”). Para corregirlos: <b>Editar</b>. Para borrarlo: en su ficha, menú “⋯” → <b>Eliminar alumno</b> (lo que haga falta para la
        contabilidad, como los pagos ya facturados, se puede guardar por el plazo que pida la ley).
      </p>
      <p>
        <b>4. Cuidar la computadora.</b> Un usuario de Windows con contraseña, el sistema y el antivirus al día, y los respaldos en un lugar seguro. Si la computadora o un
        respaldo se pierde o lo roban, hay que avisarles a la URCDP y a los alumnos afectados.
      </p>
      <Tip>
        Lo que guarda quien hace la app es solo lo necesario para la licencia y el cobro (el nombre de la academia, un contacto, la forma de pago). Está explicado en la política de
        privacidad.
      </Tip>
      <div className="flex flex-wrap gap-2">
        <LegalDocButtons open={legal.open} />
      </div>
      {legal.element}
    </Section>
  )
}

/** Ayuda: cómo se hace cada cosa, en secciones (como Configuración), con capturas. */
export function HelpPage() {
  const { settings } = useApp()
  const tour = useTour()
  const visible = SECTIONS.filter((s) => !s.module || settings.modules[s.module] !== false)
  const [section, setSection] = React.useState('inicio')
  const active = visible.find((s) => s.id === section) ?? visible[0]
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Ayuda"
        description="Cómo hacer cada cosa en la app. Tocá una captura para verla en grande."
        actions={
          <Button variant="outline" onClick={tour.start}>
            <RouteIcon /> Hacer el recorrido
          </Button>
        }
      />
      <div className="flex gap-8">
        <nav className="sticky top-4 flex w-52 shrink-0 flex-col gap-0.5 self-start">
          {visible.map((s) => (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              className={cn(
                'rounded-md px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
                active.id === s.id && 'bg-accent font-medium text-accent-foreground'
              )}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <div key={active.id} className="min-w-0 flex-1 animate-enter">
          {active.body}
        </div>
      </div>
    </div>
  )
}
