// Textos legales: términos y condiciones, política de privacidad y el consentimiento que la
// academia les hace firmar a sus alumnos. Los usan la app (pantalla de activación, Configuración →
// Licencia, Ayuda) y el servidor de licencias (páginas /terminos y /privacidad).
//
// BORRADOR para que lo revise un abogado. Marco: Ley 18.331 de Protección de Datos Personales
// (con los cambios de la Ley 19.670 y el Decreto 64/020), Decreto 414/009, Ley 17.250 de
// Relaciones de Consumo y Ley 9.739 de Derechos de Autor (software, Ley 17.616).
//
// Si se cambia algo de fondo en los términos o la privacidad: subir TERMS_VERSION. La app les
// vuelve a pedir la aceptación a todas las academias (el servidor guarda qué versión aceptó cada
// una y cuándo). Un arreglo de redacción que no cambia nada no necesita versión nueva.

/** Versión vigente de los términos y la política de privacidad (fecha en que entró en vigencia). */
export const TERMS_VERSION = '2026-12-18'

export const LEGAL_CONTACT = {
  name: 'Matías Vega',
  email: 'matias98vega@gmail.com',
  country: 'República Oriental del Uruguay'
}

/** El nombre del producto en los documentos. */
export const PRODUCT_NAME = 'Academia (app de gestión para academias de manejo)'

export interface LegalSection {
  heading: string
  paragraphs: string[]
}

export interface LegalDoc {
  id: 'terminos' | 'privacidad'
  title: string
  intro: string
  sections: LegalSection[]
}

const fecha = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

export const TERMS: LegalDoc = {
  id: 'terminos',
  title: 'Términos y condiciones de uso',
  intro:
    `Estos términos regulan el uso de la app de gestión para academias de manejo (en adelante, "la App") que ofrece ${LEGAL_CONTACT.name} ` +
    `(en adelante, "el Proveedor") a cada academia que la contrata (en adelante, "la Academia"). Al activar la App, la Academia declara ` +
    `que los leyó y los acepta. Vigentes desde el ${fecha(TERMS_VERSION)}.`,
  sections: [
    {
      heading: '1. Qué se contrata',
      paragraphs: [
        'El Proveedor le otorga a la Academia una licencia de uso de la App, no exclusiva e intransferible, mientras la suscripción esté vigente. La licencia es para una computadora por academia; para cambiar de computadora se libera la anterior desde Configuración → Licencia.',
        'La App es un programa que se instala en la computadora de la Academia. No se vende el programa ni su código: el software y sus actualizaciones son del Proveedor y están protegidos por la Ley 9.739 de Derechos de Autor. No se permite copiarlo, revenderlo, sublicenciarlo ni modificarlo para evitar la licencia.'
      ]
    },
    {
      heading: '2. Prueba gratis',
      paragraphs: [
        'Al darse de alta, la Academia puede usar la App sin costo durante el período de prueba que se le indique, sin dar una tarjeta. La prueba es una sola por academia. Si al terminarla no se paga la suscripción, la App se bloquea como se explica en el punto 4, sin ningún cargo.'
      ]
    },
    {
      heading: '3. Precio y forma de pago',
      paragraphs: [
        'La suscripción es mensual. El precio vigente de la Academia se ve en Configuración → Licencia. Se paga por Mercado Pago, con débito automático todos los meses, o por transferencia, según lo acordado al darse de alta.',
        'Racha: cuantos más meses seguidos paga la Academia, menor es el precio mensual, según los escalones que se ven en Configuración → Licencia. Si la suscripción queda suspendida por falta de pago, la racha vuelve a empezar. Las academias con un precio fijo acordado no tienen racha.',
        'Si el Proveedor cambia el precio, lo avisa en la App con al menos 30 días de anticipación. La Academia puede cancelar antes de que el cambio empiece a regir, sin ningún costo.',
        'El Proveedor emite la factura que corresponda por cada cobro.'
      ]
    },
    {
      heading: '4. Falta de pago',
      paragraphs: [
        'Si un mes no se paga, la App sigue funcionando durante 7 días de gracia y muestra un aviso. Pasados esos días, la App se bloquea hasta que se pague. Pagar durante la gracia mantiene la racha.',
        'Aun bloqueada, la Academia siempre puede exportar un respaldo completo de sus datos desde la pantalla de bloqueo: los datos son de la Academia y nunca se borran por falta de pago.',
        'La App también se bloquea si pasan 30 días sin conectarse a internet para verificar la licencia, o si la fecha de la computadora está atrasada. Se desbloquea sola al conectarse o al corregir la fecha.'
      ]
    },
    {
      heading: '5. Cancelación',
      paragraphs: [
        'La Academia puede cancelar la suscripción cuando quiera, sin plazo de aviso previo y sin costo: desde su cuenta de Mercado Pago, o escribiéndole al Proveedor. La App sigue funcionando hasta el final del período ya pagado. No se devuelve el mes en curso.',
        'El Proveedor puede dar de baja la suscripción con 30 días de aviso, o en el momento si la Academia usa la App de forma contraria a estos términos o a la ley. En los dos casos, la Academia conserva sus datos y puede exportarlos.'
      ]
    },
    {
      heading: '6. Los datos de la Academia y de sus alumnos',
      paragraphs: [
        'Todo lo que la Academia carga en la App (alumnos, clases, notas, agenda, pagos, contabilidad) queda guardado solamente en su computadora y en los respaldos que ella elija. El Proveedor no recibe esos datos ni tiene acceso a ellos.',
        'Por eso, la Academia es la responsable de esa base de datos según la Ley 18.331: le corresponde inscribirla ante la Unidad Reguladora y de Control de Datos Personales (URCDP), informarles a sus alumnos y pedirles su consentimiento, y atender sus pedidos de acceso, corrección o borrado. La App trae un modelo de consentimiento y una guía en Ayuda → Datos personales.',
        'Los mensajes de WhatsApp los envía la Academia desde su propia cuenta: la App solo deja el texto escrito. La Academia es responsable de lo que envía y a quién.',
        'Los datos que el Proveedor sí guarda (los de la Academia como cliente, para la licencia y el cobro) se explican en la Política de privacidad.'
      ]
    },
    {
      heading: '7. Ayuda con la instalación',
      paragraphs: [
        'Si la Academia lo pide, el Proveedor puede ayudar a instalar o configurar la App, en persona o a distancia. Durante esa ayuda el Proveedor podría ver datos de alumnos en pantalla; en ese caso actúa como encargado de tratamiento (Ley 18.331) y se compromete a: usar esos datos solo para la tarea pedida, no copiarlos ni guardarlos, no comunicarlos a nadie y mantenerlos en reserva aun después de terminada la relación.',
        'La ayuda a distancia se hace solo con el permiso de la Academia en cada ocasión, con una herramienta que ella misma abre y puede cortar en cualquier momento.'
      ]
    },
    {
      heading: '8. Respaldos y seguridad',
      paragraphs: [
        'La App hace respaldos automáticos en la carpeta que se elija en Configuración → Respaldos. Guardarlos en un lugar seguro (por ejemplo, un disco externo o una carpeta en la nube) es responsabilidad de la Academia, igual que cuidar el acceso a la computadora (usuario con contraseña, antivirus y sistema al día).',
        'El Proveedor recomienda revisar de vez en cuando que los respaldos se estén haciendo.'
      ]
    },
    {
      heading: '9. Actualizaciones y soporte',
      paragraphs: [
        'La App se actualiza sola, sin costo adicional, mientras la suscripción esté vigente. Las actualizaciones pueden agregar, cambiar o quitar funciones; si se quita una función importante, se avisa antes.',
        `Las consultas y problemas se atienden por email (${LEGAL_CONTACT.email}) en días hábiles.`
      ]
    },
    {
      heading: '10. Garantía y responsabilidad',
      paragraphs: [
        'El Proveedor pone su mejor esfuerzo para que la App funcione bien y corrige los errores que se le informen en un plazo razonable. No garantiza que la App funcione sin interrupciones ni errores, ni que sirva para un fin distinto de la gestión de una academia de manejo.',
        'En la medida en que la ley lo permita, el Proveedor no responde por daños indirectos ni por lucro cesante, ni por la pérdida de datos que se hubiera evitado con un respaldo, y su responsabilidad total queda limitada a lo pagado por la Academia en los últimos 12 meses. Esto no se aplica a los daños causados con dolo o culpa grave del Proveedor.'
      ]
    },
    {
      heading: '11. Cambios en estos términos',
      paragraphs: [
        'Si el Proveedor cambia estos términos, lo avisa en la App y la Academia tiene que aceptarlos de nuevo para seguir usándola. Si no está de acuerdo, puede cancelar sin costo. El silencio de la Academia no se toma como aceptación.'
      ]
    },
    {
      heading: '12. Ley aplicable',
      paragraphs: [
        `Estos términos se rigen por las leyes de la ${LEGAL_CONTACT.country}. Cualquier diferencia se intentará resolver primero de buena fe entre las partes; si no se logra, quedan competentes los tribunales de la República.`,
        `Contacto: ${LEGAL_CONTACT.name}, ${LEGAL_CONTACT.email}.`
      ]
    }
  ]
}

export const PRIVACY: LegalDoc = {
  id: 'privacidad',
  title: 'Política de privacidad',
  intro:
    `Esta política explica qué datos guarda ${LEGAL_CONTACT.name} (en adelante, "el Proveedor") sobre las academias que usan la App, ` +
    `para qué y cómo ejercer sus derechos según la Ley 18.331 de Protección de Datos Personales. Vigente desde el ${fecha(TERMS_VERSION)}.`,
  sections: [
    {
      heading: '1. Quién es el responsable',
      paragraphs: [
        `El responsable de la base de datos de clientes es ${LEGAL_CONTACT.name}, con contacto en ${LEGAL_CONTACT.email}.`,
        'Los datos de los alumnos que cada academia carga en la App no forman parte de esta base: quedan solo en la computadora de la academia, y la responsable de ellos es la academia (ver los Términos y condiciones, punto 6).'
      ]
    },
    {
      heading: '2. Qué datos se guardan',
      paragraphs: [
        'De la academia: el nombre, un celular de contacto, el RUT (si lo da), el email de su cuenta de Mercado Pago (si paga por ahí), el precio acordado y la forma de pago.',
        'De cada computadora activada: un identificador generado al azar por la App, el nombre de la computadora que da Windows, la versión de la App y la última vez que verificó la licencia.',
        'De los cobros: la fecha, los meses pagados y el número de la operación en Mercado Pago. El Proveedor no ve ni guarda datos de tarjetas: esos los maneja solo Mercado Pago.',
        'Un registro de lo que pasó con la licencia (activaciones, cobros, cambios), para poder ayudar si hay un problema.'
      ]
    },
    {
      heading: '3. Para qué se usan',
      paragraphs: [
        'Para dar la licencia y verificar que sigue vigente, cobrar la suscripción y emitir las facturas, calcular la racha, avisar sobre pagos o cambios, dar soporte y evitar que una misma academia use la prueba gratis más de una vez.',
        'No se usan para publicidad, no se venden y no se comparten con nadie fuera de lo que dice el punto 4.'
      ]
    },
    {
      heading: '4. Con quién se comparten',
      paragraphs: [
        'Cloudflare, Inc. aloja el servidor de licencias y su base de datos. Sus servidores pueden estar fuera de Uruguay (por ejemplo, en Estados Unidos).',
        'Mercado Pago procesa los cobros, con sus propios términos y su política de privacidad.',
        'GitHub, Inc. aloja las actualizaciones de la App: al buscar una actualización, la computadora se conecta a GitHub, que puede registrar su dirección IP.',
        'Al aceptar esta política, la academia consiente esa transferencia internacional de datos, necesaria para prestar el servicio (artículo 23 de la Ley 18.331).',
        'Además, el Proveedor entrega los datos que le pida una autoridad competente, cuando la ley lo obligue.'
      ]
    },
    {
      heading: '5. Cuánto tiempo se guardan',
      paragraphs: [
        'Mientras la academia use la App. Cuando termina la relación, los datos se borran a los 12 meses, salvo los de cobros y facturas, que se guardan por el plazo que exigen las normas tributarias.'
      ]
    },
    {
      heading: '6. Seguridad',
      paragraphs: [
        'La App y el servidor se comunican siempre cifrados (HTTPS). Las licencias van firmadas digitalmente para que no se puedan falsificar. Solo el Proveedor accede a la base de datos, con credenciales que no comparte.',
        'Si hubiera una vulneración de seguridad que afecte estos datos, el Proveedor avisará a las academias afectadas y a la URCDP, como pide el artículo 38 de la Ley 19.670.'
      ]
    },
    {
      heading: '7. Sus derechos',
      paragraphs: [
        `La academia (o quien la represente) puede pedir en cualquier momento ver qué datos hay sobre ella, corregirlos, actualizarlos o borrarlos, escribiendo a ${LEGAL_CONTACT.email}. Se responde dentro de los 5 días hábiles. Borrar los datos implica dar de baja la licencia.`,
        'Si no queda conforme con la respuesta, puede reclamar ante la Unidad Reguladora y de Control de Datos Personales (URCDP), en gub.uy.'
      ]
    },
    {
      heading: '8. Cambios en esta política',
      paragraphs: ['Si esta política cambia, se avisa en la App y se vuelve a pedir la aceptación, como dicen los Términos y condiciones (punto 11).']
    }
  ]
}

export const LEGAL_DOCS = { terminos: TERMS, privacidad: PRIVACY } as const

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Página HTML del documento (el servidor la publica en /terminos y /privacidad). */
export function legalDocHtml(doc: LegalDoc): string {
  const body = doc.sections.map((s) => `<h2>${esc(s.heading)}</h2>${s.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}`).join('')
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(doc.title)}</title><style>
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#171717;margin:0;line-height:1.6}
main{max-width:44rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}h1{font-size:1.6rem;margin:0 0 .5rem}
h2{font-size:1.05rem;margin:2rem 0 .4rem}p{margin:.5rem 0;color:#404040}.intro{color:#525252}
</style></head><body><main><h1>${esc(doc.title)}</h1><p class="intro">${esc(doc.intro)}</p>${body}</main></body></html>`
}

// ---------------- Consentimiento de los alumnos ----------------

export interface ConsentInfo {
  academyName: string
  logo: string | null
}

/**
 * Hoja para que la academia le haga firmar a cada alumno al inscribirlo: la información que pide
 * el artículo 13 de la Ley 18.331 y el consentimiento (artículo 9), con lugar para la firma.
 * Lleva espacios en blanco para que la academia complete su RUT y su dirección.
 */
export function consentSheetHtml(c: ConsentInfo): string {
  const name = esc(c.academyName || '________________________________')
  const blank = (w: string) => `<span class="blank" style="width:${w}"></span>`
  const logo = c.logo ? `<img src="${c.logo}" alt="" class="logo">` : ''
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Consentimiento de datos personales</title><style>
@page{size:A4;margin:16mm 18mm}
body{font-family:"Segoe UI",system-ui,sans-serif;color:#171717;font-size:10.5pt;line-height:1.5;margin:0}
header{display:flex;align-items:center;gap:12px;border-bottom:1px solid #d4d4d4;padding-bottom:10px;margin-bottom:12px}
.logo{width:52px;height:52px;object-fit:contain}h1{font-size:14pt;margin:0}.sub{color:#525252;font-size:9.5pt}
h2{font-size:10.5pt;margin:12px 0 2px}p,li{margin:3px 0}ul{padding-left:18px;margin:4px 0}
.blank{display:inline-block;border-bottom:1px solid #737373;height:1em;vertical-align:bottom}
.box{border:1px solid #d4d4d4;border-radius:6px;padding:10px 12px;margin-top:14px}
.check{display:inline-block;width:11px;height:11px;border:1px solid #525252;border-radius:2px;margin-right:6px;vertical-align:-1px}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:30px}.sign div{border-top:1px solid #737373;padding-top:4px;font-size:9pt;color:#525252}
</style></head><body>
<header>${logo}<div><h1>Información y consentimiento sobre datos personales</h1><div class="sub">Ley N° 18.331 de Protección de Datos Personales</div></div></header>
<h2>Quién guarda sus datos</h2>
<p>${name}, RUT ${blank('34mm')}, con domicilio en ${blank('70mm')}, es la responsable de la base de datos de alumnos, que está inscripta (o en trámite) ante la Unidad Reguladora y de Control de Datos Personales (URCDP).</p>
<h2>Qué datos y para qué</h2>
<ul>
<li>Nombre, cédula de identidad, celular y, si corresponde, Nº de alumno.</li>
<li>Las clases contratadas y tomadas, la agenda, las evaluaciones del instructor, las pruebas y sus resultados.</li>
<li>La fecha del certificado médico, para controlar el vencimiento del permiso de práctica (no se guarda el certificado ni su contenido).</li>
<li>Los pagos realizados y el saldo.</li>
</ul>
<p>Se usan para organizar y dar el curso, controlar el avance, los pagos y los permisos, llevar la contabilidad de la academia, comunicarse con usted por WhatsApp (confirmaciones y recordatorios de clases, resúmenes, avisos de pago y de vencimiento del permiso) y conservar su historial por si más adelante hace otro curso en la academia (por ejemplo, de otra categoría).</p>
<h2>Quién los ve</h2>
<p>El personal de la academia y los instructores, para dar el curso. No se venden ni se comparten con terceros, salvo la información de pagos que corresponda presentar a la contadora y a los organismos públicos, o lo que pida una autoridad cuando la ley lo obligue. Los datos se guardan en la computadora de la academia.</p>
<h2>Cuánto tiempo</h2>
<p>Mientras dure el curso y después, para conservar su historial por si vuelve a hacer otro curso, hasta que usted pida que se borren. Los datos de los pagos se guardan, además, por el plazo que exijan las normas contables y tributarias.</p>
<h2>Sus derechos</h2>
<p>Puede pedir en cualquier momento ver sus datos, corregirlos, actualizarlos o que se borren, y retirar este consentimiento, en la academia o escribiendo a ${blank('60mm')}. Si no queda conforme, puede reclamar ante la URCDP (gub.uy). Dar los datos es voluntario, pero sin ellos (salvo el celular para WhatsApp) la academia no puede inscribirlo en el curso.</p>
<div class="box">
<p><span class="check"></span>Leí esta información y doy mi consentimiento para que ${name} trate mis datos personales para los fines indicados.</p>
<p><span class="check"></span>Acepto recibir mensajes de la academia por WhatsApp sobre mis clases, pagos y permiso de práctica.</p>
</div>
<div class="sign"><div>Firma</div><div>Aclaración y cédula</div></div>
<div class="sign" style="margin-top:22px"><div>Fecha</div><div>Si es menor de edad: firma, aclaración y cédula del padre, madre o tutor</div></div>
</body></html>`
}

export const CONSENT_FILE_NAME = 'Consentimiento de datos personales.pdf'
