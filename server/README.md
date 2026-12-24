# Servidor de licencias

Le da a cada academia su licencia y lleva el estado del abono (Mercado Pago, transferencia o sin
cargo). Es un Worker de Cloudflare con una base D1 (SQLite). Con pocas academias entra en el plan
gratuito.

La app lo usa recién cuando se completa `src/main/license-config.ts`. Hasta entonces las licencias
están apagadas y la app funciona igual que antes.

## Cómo funciona

- Cada academia tiene un **código de activación** (`ABCD-EFGH-JKMN`). La app lo canjea una vez por
  computadora y recibe una **licencia firmada** (Ed25519) que dice qué academia es, el estado del
  abono y hasta cuándo vale sin conectarse (30 días).
- La app verifica la firma sin internet con la clave pública. Nadie puede editar la licencia, y
  copiarla a otra computadora no sirve, porque dice para qué computadora es.
- La app la renueva sola al abrirse y cada 12 horas.
- **Estado del abono:** al día mientras `paid_until` sea hoy o después. Si vence, pasa a "falló el
  cobro" durante `GRACE_DAYS` días (con aviso) y después a suspendida: **la app se bloquea** hasta
  que se pague. Bloqueada, solo deja pagar, verificar y exportar un respaldo de los datos (son de
  la academia). La app calcula el vencimiento con las fechas de la licencia, así que se bloquea a
  tiempo aunque no se conecte. También se bloquea si pasa 30 días sin verificar o si se atrasa el
  reloj de la computadora.
- **Cobros:** cada cobro aprobado paga un mes. Si se paga durante la gracia, el mes sigue desde el
  vencimiento anterior: los días de gracia se descuentan, no son días gratis. Si se vuelve a pagar
  después de estar suspendida, arranca desde el día del pago. Cada cobro se registra una sola vez
  (tabla `payments`), aunque Mercado Pago lo avise dos veces.
- **Transferencias** (`billing: manual`): se registran desde el panel con `registerPayment`, que
  sigue la misma regla.

Las reglas están en `src/rules.ts`; la licencia y lo que muestra la app, en `../src/shared/license.ts`.
Los tests (`../tests/license.test.ts`) prueban el servidor y la app juntos, con una base de mentira y
firmas reales: `npm test` desde la raíz.

## Valores configurables

Ninguno de estos valores toca el código: todos se cambian en `wrangler.toml`.

| Qué | Dónde | Valor de partida |
| --- | --- | --- |
| Computadoras por academia | `DEFAULT_MAX_DEVICES` (y por academia en el panel) | 1 (la base es local) |
| Días de gracia si falla un cobro | `GRACE_DAYS` | 7 |
| Monto del abono sin descuento | `DEFAULT_PRICE` (y por academia en el panel) | 2100 |
| Escalones de la racha | `STREAK_TIERS` ("meses:descuento %") | `3:5,6:10,12:15` |
| Moneda | `CURRENCY` | UYU |

## Racha de suscripción

Cuantos más meses seguidos pagos, menos cuesta el abono. Con los valores de partida:

| Meses seguidos | Abono |
| --- | --- |
| 0 a 2 | $ 2.100 |
| 3 a 5 | $ 1.995 (5 % menos) |
| 6 a 11 | $ 1.890 (10 % menos) |
| 12 o más | $ 1.785 (15 % menos, tope) |

- Cada cobro aprobado suma sus meses (un pago por transferencia de 3 meses suma 3). La prueba no cuenta.
- Pagar dentro de los días de gracia conserva la racha. Si la academia queda suspendida (pasó la
  gracia sin pagar) o se suspende a mano desde el panel, la racha vuelve a 0.
- `"resetStreak": true` en el PATCH del panel la reinicia a mano.
- **Precio fijo, sin racha** para una academia en particular: `"price": 1200, "streak": false` al
  darla de alta (o en un PATCH). Paga siempre ese monto y la app no le muestra la racha.
- Los descuentos se aplican sobre el precio de cada academia (`price`), redondeados a pesos.
- Cuando el precio cambia, el servidor actualiza el monto de la suscripción de Mercado Pago
  (`PUT /preapproval/{id}`), después de cada cobro y en un cron diario (`[triggers]` de
  `wrangler.toml`), que es el que nota cuando una racha se perdió. Si Mercado Pago no lo acepta,
  queda en el historial como `mp_amount_error` y se reintenta al día siguiente.
- La app recibe la racha en la licencia y la muestra en Configuración → Licencia y en el aviso de
  gracia ("Pagalo antes del … para no perder tu racha de N meses").

- **Repositorio:** la carpeta `server/` no depende del resto de la app, salvo
  `src/shared/license.ts`. Para pasarla a un repositorio aparte, copiá esa carpeta y ese archivo.

## Subirlo (una sola vez)

Hace falta una cuenta gratuita de Cloudflare. Desde esta carpeta (`server/`):

1. **Entrar:**
   `npx wrangler login`
2. **Crear la base** y copiar el `database_id` que muestra en `wrangler.toml`:
   `npx wrangler d1 create licencias`
3. **Crear las tablas:**
   `npx wrangler d1 execute licencias --remote --file=schema.sql`
4. **Generar las claves** (desde la raíz del proyecto):
   `node scripts/licencia-claves.mjs`
5. **Cargar los secretos** (cada comando pide el valor):
   - `npx wrangler secret put LICENSE_PRIVATE_KEY`: la clave privada del paso 4.
   - `npx wrangler secret put ADMIN_TOKEN`: una contraseña larga para el panel. Por ejemplo:
     `node -e "console.log(crypto.randomUUID()+crypto.randomUUID())"`
   - `npx wrangler secret put MP_ACCESS_TOKEN`: el access token de Mercado Pago. En Mercado Pago:
     Tus integraciones → la aplicación → Credenciales. Empezá con el de prueba.
   - `npx wrangler secret put MP_WEBHOOK_SECRET`: la clave secreta de las notificaciones (Tus
     integraciones → Webhooks).
6. **Subirlo:**
   `npx wrangler deploy`
   Muestra la dirección (`https://academia-licencias.<tu-cuenta>.workers.dev`). Ponela en
   `PUBLIC_URL` de `wrangler.toml` y volvé a correr `npx wrangler deploy`.
7. **Notificaciones de Mercado Pago:** en Tus integraciones → Webhooks, la URL es
   `<PUBLIC_URL>/v1/mercadopago`, con los eventos de suscripciones (planes y pagos recurrentes).
8. **En la app:** completar `src/main/license-config.ts` con la dirección y la clave pública, y
   publicar una versión.

## Términos y condiciones y privacidad

Los textos están en `src/shared/legal.ts` (los usan la app y el servidor). El servidor los publica en
`/terminos` y `/privacidad`, y guarda qué versión aceptó cada academia y cuándo (`terms_version`,
`terms_accepted_at` y un evento `terms` en el historial): es la constancia de la aceptación.

- Al activar, la app manda la versión aceptada (`termsVersion` en `/v1/activate`).
- Una instalación que ya estaba activada (o una versión nueva de los términos) los acepta con `POST /v1/terms`.
- Si se cambia algo de fondo, subir `TERMS_VERSION`: todas las academias tienen que aceptarlos de nuevo.

**Orden para publicar:** primero agregar las columnas y desplegar el servidor, después publicar la app.
Si la app nueva habla con un servidor viejo, pide aceptar los términos y no puede registrarlo.

```bash
npx wrangler d1 execute licencias --remote --command="ALTER TABLE academies ADD COLUMN terms_version TEXT"
npx wrangler d1 execute licencias --remote --command="ALTER TABLE academies ADD COLUMN terms_accepted_at TEXT"
npx wrangler deploy
```

## Actualizar una base que ya existe (panel de administración)

Una sola vez, y **antes** de desplegar (el servidor anterior sigue andando con las columnas nuevas; el
nuevo sin ellas no puede registrar pagos):

```bash
npx wrangler d1 execute licencias --remote --file=migrations/2026-12-panel.sql
npx wrangler d1 execute licencias --remote --file=migrations/2026-12-pruebas.sql
npx wrangler deploy
```

## Panel (por ahora, con curl)

Todas las llamadas llevan `-H "Authorization: Bearer $ADMIN_TOKEN"`.

```sh
S=https://academia-licencias.<tu-cuenta>.workers.dev
A="Authorization: Bearer $ADMIN_TOKEN"

# Alta de una academia: devuelve su código de activación. Arranca con 30 días de prueba, sin tarjeta.
curl -s -X POST $S/admin/academies -H "$A" -H 'content-type: application/json' \
  -d '{"name":"Academia del Centro","phone":"099 123 456","email":"centro@example.com"}'
# opcionales: "rut", "billing": "mercadopago" | "manual" | "free", "price": 2100,
#             "streak": false (precio fijo, sin racha),
#             "maxDevices": 2, "trialDays": 30 (días de prueba antes del primer cobro)
# Una prueba por academia: si ya hay una con el mismo celular, RUT o nombre, responde 409 y
# dice cuál. Si ya tuvo la prueba, mandá "trialDays": 0; si es otra academia, "force": true.

# Lista con estado y computadoras
curl -s $S/admin/academies -H "$A"

# Detalle con el historial
curl -s $S/admin/academies/<id> -H "$A"

# Registrar un pago por transferencia (1 mes por defecto; la fecha por defecto es hoy)
curl -s -X PATCH $S/admin/academies/<id> -H "$A" -H 'content-type: application/json' \
  -d '{"registerPayment":{"months":1,"date":"2027-01-12","amount":2100,"note":"transferencia BROU"}}'
# "requestId" (un uuid): si el pedido se repite, no lo registra dos veces

# Cambiar el plan, suspender, dar un código nuevo o corregir la fecha a mano
curl -s -X PATCH $S/admin/academies/<id> -H "$A" -H 'content-type: application/json' \
  -d '{"suspended":true}'
#   campos: name, email, plan, price, maxDevices, billing, paidUntil, suspended (true/false), newCode (true),
#           streak (false: precio fijo, sin racha), resetStreak (true: la racha vuelve a 0). Suspender a mano también la reinicia.
#   El detalle y la lista traen "streak": meses seguidos, descuento y precio actual.

# Si un cobro de Mercado Pago no aparece (el aviso no llegó): preguntarle a Mercado Pago y registrar lo que falte
curl -s -X POST $S/admin/academies/<id>/mercadopago -H "$A"
# (también lo hace solo el cron diario, y la app al tocar "Verificar" cuando no figura al día)

# Cancelar la suscripción de Mercado Pago (no tiene vuelta atrás). Pasar "billing" a "manual" o "free"
# NO la cancela: mientras "mpActive" sea true puede seguir cobrando.
curl -s -X POST $S/admin/academies/<id>/mercadopago/cancel -H "$A"

# Pagos (de una academia, o de todas con filtros y totales) y anular uno cargado a mano por error
curl -s $S/admin/academies/<id>/payments -H "$A"
curl -s "$S/admin/payments?from=2026-12-01&to=2026-12-31&source=manual&limit=50" -H "$A"
curl -s -X DELETE "$S/admin/academies/<id>/payments/<paymentId>" -H "$A"
#   si no es el último cobro, o la fecha se corrigió después, pide ?paidUntil=YYYY-MM-DD

# Módulos habilitados, actualizaciones, notas internas y dar de baja (sin borrar nada)
curl -s -X PATCH $S/admin/academies/<id> -H "$A" -H 'content-type: application/json' \
  -d '{"modules":{"accounting":false},"updates":{"paused":false,"channel":"beta"},"notes":"…","archived":false}'

# Academia de prueba: funciona igual, pero no cuenta en el resumen, los pagos ni la actividad
# (en el alta también: "test":true). Para incluirlas: ?test=include
curl -s -X PATCH $S/admin/academies/<id> -H "$A" -H 'content-type: application/json' -d '{"test":true}'

# Resumen, actividad, configuración y lista de módulos
curl -s $S/admin/summary -H "$A"
curl -s "$S/admin/events?kind=payment,payment_void&limit=50" -H "$A"
curl -s $S/admin/config -H "$A"
curl -s $S/admin/modules -H "$A"

# Liberar una computadora (por ejemplo, si se rompió la notebook)
curl -s -X DELETE $S/admin/academies/<id>/devices/<deviceId> -H "$A"
```

## Academia Las Piedras: el código junto con la actualización

No hay plazo para activarla: sin licencia la app pide el código al abrir, aunque ya tenga datos
(los datos quedan como estaban y se pueden exportar desde esa pantalla). Por eso, **antes** de
publicar la versión que trae las licencias:

1. Dar de alta Las Piedras en el panel con su precio fijo y sin racha:
   `{"name":"Academia Las Piedras","phone":"…","price":1200,"streak":false,"trialDays":0}`
   (el email de Mercado Pago lo ponen ellos en la app al pagar)
   (con `"billing":"manual"` si paga por transferencia; `trialDays` según cuándo querés que empiece a pagar).
2. Pasarle el código a la coordinadora, para que lo cargue cuando la app se lo pida al actualizarse.

## Mercado Pago: lo verificado y lo que falta

`src/mercadopago.ts` se revisó contra la documentación de mercadopago.com.uy/developers
(suscripciones sin plan y webhooks) y el validador de firmas del SDK oficial:

- `POST /preapproval` sin plan y con `status: "pending"`: la academia elige la tarjeta en el
  checkout (`init_point`). `reason` admite hasta 60 caracteres (se recorta). `UYU` es la moneda.
- **El email tiene que ser el de la cuenta de Mercado Pago de la academia**: Mercado Pago rechaza
  el pago si `payer_email` no coincide con quien paga. No hace falta pedirlo al darla de alta: la
  app lo pregunta al tocar "Pagar" (`/v1/checkout` con `email`) y queda guardado. Si lo cambian
  antes de completar el pago, la suscripción pendiente se cancela y se arma otra.
- `PUT /preapproval/{id}` con `auto_recurring.transaction_amount` cambia el monto de los próximos
  cobros (la racha).
- Un cobro cuenta solo si `payment.status` es `approved`. El `status: "processed"` del cobro
  también significa "se agotaron los reintentos", así que no alcanza.
- Notificaciones: tópicos `subscription_preapproval` y `subscription_authorized_payment`; firma
  `x-signature` (`ts=…,v1=…`), HMAC-SHA256 en hex sobre `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`.
  Hay que responder 200 en menos de 22 segundos; si no, Mercado Pago reintenta.
- Si un aviso no llega, el servidor lo recupera consultando `GET /authorized_payments/search?preapproval_id=…`
  (cron diario, "Verificar" en la app cuando no está al día, o `POST /admin/academies/<id>/mercadopago`).
- **Para probar:** Suscripciones no tiene credenciales de prueba. Se usan dos cuentas de prueba
  (vendedor y comprador, de Uruguay): el Access Token de **producción** de una aplicación creada
  dentro del vendedor de prueba, el webhook configurado en esa aplicación (modo productivo) y el
  email del comprador de prueba (`test_user_<User ID>@testuser.com`).

Lo que falta: una prueba completa con las credenciales y las tarjetas de prueba de Mercado Pago
(crear la suscripción, pagarla, ver que la academia quede al día y que el monto cambie con la racha).
