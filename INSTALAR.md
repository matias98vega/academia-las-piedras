# Instalar Gestión de la Academia

Guía para dejar la app funcionando en la computadora de la academia (Windows 10 u 11).
Lleva unos 5 minutos y no hace falta saber de computación.

## 1. Descargar el instalador

1. En la computadora, abrí esta página: **https://github.com/matias98vega/academia-actualizaciones/releases/latest**
2. En la sección **Assets**, hacé clic en **`Gestion-de-la-Academia-Setup-X.Y.Z.exe`** (los números son la versión).
3. Esperá a que termine la descarga.

## 2. Instalar

1. Abrí el archivo descargado.
2. Puede aparecer un aviso azul: **"Windows protegió su PC"**. Es normal, porque la app no está firmada con un certificado pago.
   Hacé clic en **"Más información"** y después en **"Ejecutar de todas formas"**.
3. Seguí los pasos del instalador con **Siguiente** hasta **Finalizar**.
4. Queda un acceso directo **Gestión de la Academia** en el escritorio y en el menú Inicio.

## 3. Activar

Al abrirla por primera vez pide el **código de activación** de la academia (como `ABCD-EFGH-JKMN`) y que aceptes los términos y condiciones. Necesita internet y se hace una sola vez en esa computadora.

## 4. Primera configuración

Abrí la app y andá a **Configuración**:

- **General → Nombre y logo**: el nombre viene con la licencia y aparece al final de cada mensaje; el logo se elige ahí.
- **General → Abrir los chats en**: elegí **WhatsApp Web** (navegador) o **App de WhatsApp para Windows**, según cuál usen.
- **Respaldos → Carpeta extra para respaldos**: elegí una carpeta de **Google Drive** u **OneDrive**. Así, aunque se rompa la notebook, los datos quedan guardados en la nube.
- **Instructores, Ítems de evaluación, Tipos de clase y Categorías** vienen cargados con valores iniciales. Se pueden cambiar cuando quieran.

## 5. WhatsApp

La app no manda los mensajes sola: **abre el chat del alumno con el mensaje ya escrito** y la coordinadora toca **Enviar**.

- Si usan **WhatsApp Web**, la primera vez hay que vincularlo escaneando el código QR con el celular de la academia, en el navegador predeterminado de la notebook. Después queda vinculado.
- Si usan la **app de WhatsApp para Windows**, tiene que estar instalada e iniciada con la cuenta de la academia.

## 6. Actualizaciones

La app descarga sola las versiones nuevas. Cuando una está lista, aparece abajo a la izquierda el botón **"Reiniciar para actualizar"**:
la app se cierra y en unos segundos se vuelve a abrir actualizada, sin pantallas de instalación. Si no se toca el botón, se actualiza sola al cerrarla. Los datos no se tocan.

La computadora no necesita estar prendida todo el tiempo: la app busca actualizaciones cada vez que se abre (si hay internet).

## ¿Dónde quedan los datos?

En `C:\Users\<usuario>\AppData\Roaming\Gestión de la Academia\academia.db`, más una copia diaria en la carpeta `respaldos` de ese mismo lugar.
Desde **Configuración → Respaldos** se puede abrir esa carpeta, exportar un respaldo o restaurar uno.

**Para pasar todo a otra computadora:** en la vieja, *Exportar respaldo*; en la nueva, instalar la app y *Restaurar respaldo* con ese archivo.

Desinstalar la app **no** borra los datos.
