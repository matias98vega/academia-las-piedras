import type { TourStep } from '@/components/tour'

/**
 * Los pasos del recorrido guiado (ver `components/tour.tsx`). Cada `target` es el `data-tour`
 * de una parte de la pantalla: las entradas del menú son `nav:<ruta>`. Las de un módulo
 * apagado no están en pantalla y el recorrido las saltea solo.
 */
export function tourSteps(academyName: string): TourStep[] {
  return [
    {
      title: academyName ? `¡Hola, ${academyName}!` : '¡Hola!',
      body: 'Te muestro en un minuto dónde está cada cosa. Podés avanzar con las flechas del teclado o con los botones, y salir cuando quieras con Esc.'
    },
    {
      target: 'nav:/para-hacer',
      title: 'Pendientes',
      body: 'Todo lo pendiente en un solo lugar: recordatorios, clases para reagendar, resultados de pruebas, pagos por recordar… Cada cosa tiene su botón para resolverla. El número representa la cantidad de pendientes.'
    },
    {
      target: 'nav:/',
      title: 'Alumnos',
      body: 'La lista de alumnos. Se buscan por cédula o por nombre, y desde acá se registra uno nuevo. Tocando un alumno abrís su ficha: sus cursos, clases, notas y pagos.'
    },
    {
      target: 'nav:/agenda',
      title: 'Agenda',
      body: 'Las clases y las pruebas de cada día, con una columna por instructor. Tocá un horario libre para agendar y uno ocupado para ver el detalle.'
    },
    {
      target: 'nav:/pruebas',
      title: 'Pruebas',
      body: 'Como la pizarra de la pared: las pruebas agendadas que todavía no tienen resultado, juntas por fecha.'
    },
    {
      target: 'nav:/permisos',
      title: 'Permisos',
      body: 'Cuándo se vence el permiso de práctica de cada alumno, con aviso antes de que pase.'
    },
    {
      target: 'nav:/pagos',
      title: 'Pagos',
      body: 'Lo cobrado, quién debe y cuánto. Desde acá se registra un pago y se le recuerda al alumno por WhatsApp.'
    },
    {
      target: 'nav:/contabilidad',
      title: 'Contabilidad',
      body: 'Los gastos y otros ingresos de la academia junto con los cobros a alumnos. El botón "Exportar" arma el informe en PDF o Excel para la contadora.'
    },
    {
      target: 'nav:/envios',
      title: 'Envíos pendientes',
      body: 'Los resúmenes de clase que todavía no le mandaste al alumno. Se abren en WhatsApp con el mensaje ya escrito; vos lo revisás y lo enviás.'
    },
    {
      target: 'estadisticas',
      title: 'Estadísticas',
      body: 'Resúmenes del mes, del año y desde el principio: clases por instructor (para pagarles), uso de los vehículos, alumnos nuevos, % de aprobados y lo cobrado.'
    },
    {
      target: 'buscar',
      title: 'Buscar',
      body: 'Para ir rápido a un alumno o a cualquier pantalla: escribí parte del nombre o la cédula. También se abre con Ctrl+K.'
    },
    {
      target: 'menu',
      title: 'Achicar el menú',
      body: 'Si necesitás más lugar, el menú se achica y quedan solo los íconos (Ctrl+B). Al pasar el mouse por uno se ve su nombre y su atajo.'
    },
    {
      target: 'nav:/ayuda',
      title: 'Ayuda',
      body: 'Cómo hacer cada cosa, paso a paso y con capturas (F1). Desde ahí también podés volver a hacer este recorrido.'
    },
    {
      target: 'nav:/configuracion',
      title: 'Configuración',
      body: 'El nombre y el logo de la academia, los instructores y vehículos, los horarios, las plantillas de los mensajes, los módulos que usás, los respaldos y la licencia.'
    },
    {
      title: '¡Listo!',
      body: 'Eso es todo. Si algo no queda claro, en Ayuda está explicado con más detalle.'
    }
  ]
}
