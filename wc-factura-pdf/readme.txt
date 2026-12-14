=== Kodkulla Facturas ===
Contributors: kodkulla
Tags: woocommerce, factura, boleta, nota de credito, pdf, wasabil, sii
Requires at least: 5.8
Tested up to: 6.9
Requires PHP: 7.4
WC requires at least: 6.0
WC tested up to: 9.5
Stable tag: 4.5.0
License: GPLv2 or later

Boletas, facturas y notas de credito para WooCommerce: campos de facturacion en el checkout, emision en Wasabil, PDF adjunto (tambien a mano), correo al cliente. Parte de la suite Kodkulla.

== Descripcion ==

Boletas, facturas y notas de credito para WooCommerce, de punta a punta:

* **Checkout:** el cliente elige boleta o factura y, si es factura, deja RUT (validado), razon social, giro, direccion, comuna y correo. Es el modulo "Campos del checkout" (antes el plugin CheckFiEdit), que funciona en el checkout clasico y en el de bloques.
* **Emitir en Wasabil desde el pedido:** la caja "Emitir en Wasabil" arma el documento con esos datos y lo emite por la API. Cuando el SII lo acepta, el PDF se adjunta solo y se envia al cliente.
* **Adjuntar a mano:** subiendo el PDF, pegando una URL o trayendo por folio un documento emitido en la app de Wasabil.
* **Notas de credito:** anulacion total o devolucion parcial, con referencia al documento que modifican, motivo y reembolso de WooCommerce asociado.
* El cliente recibe un correo con el PDF y el detalle de la compra, y ve sus documentos en Mi cuenta > Pedidos.

== Caracteristicas ==

* Campos del checkout configurables con condiciones (clasico y bloques)
* Autocompletado de la factura con el RUT (datos del SII)
* Emision en Wasabil: boleta (39), factura (33) y nota de credito (61)
* Precios enviados con IVA incluido (`price_includes_taxes`): el total del documento es igual a lo cobrado
* Comuna validada contra la lista oficial de Wasabil, aunque el cliente la escriba sin tildes
* Emision automatica opcional al cambiar el estado del pedido
* PDF adjunto por webhook (con token o firma HMAC) y, de respaldo, por consulta programada del estado
* Reintento de emisiones rechazadas sin duplicar folios (idempotency_key por pedido)
* Importar por folio lo emitido en la app de Wasabil; adjuntar desde archivo o URL
* Correo personalizable: asunto, titulo, intro, pie, colores, logo y dos estilos
* Columna "Documentos" en la lista de pedidos y en Mi cuenta
* Listado de documentos con filtros, busqueda y borrado masivo
* Auto-eliminacion programada y compresion con Ghostscript
* Compatible con HPOS; menu en Kodkulla con respaldo en WooCommerce

== Instalacion ==

1. Sube la carpeta `wc-factura-pdf` a `/wp-content/plugins/` y activalo.
2. **Si tenias el plugin CheckFiEdit, desactivalo:** este plugin ya lo incluye y usa la misma configuracion y los mismos datos de pedidos.
3. Ve a **Kodkulla > Campos del checkout** para revisar los campos y a **Kodkulla > Facturas** para el correo y Wasabil.

Al actualizar desde 2.x o 3.x, los documentos guardados se conservan: la tabla y las opciones se actualizan solas.

== Wasabil ==

En Kodkulla > Facturas > Wasabil:

1. Activa la integracion y pega un token creado en https://app.wasabil.com/api-tokens. Pulsa "Probar token": tambien carga las comunas.
2. Revisa "Campos del checkout": de que campo sale cada dato de la factura. Por defecto, los del modulo integrado.
3. En el pedido, en la caja **Emitir en Wasabil**, revisa los datos (se pueden corregir ahi mismo) y pulsa Emitir. El documento aparece "En proceso" y se adjunta solo al ser aceptado.
4. Opcional: emision automatica al pasar el pedido a un estado (por ejemplo, Completado).

Para pruebas usa una cuenta sandbox de Wasabil (RUT 99999999-K): no consume folios reales.

Si emites en la app de Wasabil, pon el n° de pedido en "Referencia" y registra la URL del webhook en Wasabil > Webhooks (con su secreto en los ajustes), o adjuntalo por folio desde el pedido.

**Por que antes la factura salia con el IVA sumado dos veces:** los precios de la tienda ya incluyen IVA, y Wasabil, en facturas, asume por defecto que el precio es neto. Ahora se envia `price_includes_taxes: true` y Wasabil calcula el neto a partir del precio con IVA.

== Planilla de ventas (Google Sheets) ==

La planilla de ventas lee los pedidos con la API de WooCommerce. Desde la 4.5.0 cada pedido trae el campo `kodkulla_documentos`, asi que Documento, Folio y Boleta/Factura anulada se llenan solos. El script actualizado esta en `google-sheets/ventas-apps-script.gs` del repositorio.

== Convivencia con Kodkulla Despacho por Comuna Chile ==

El plugin de despacho calcula la tarifa leyendo los campos del checkout cuyo nombre contiene "comuna", "city", "state", etc. Los datos de la empresa para la factura no son la direccion de entrega, asi que:

* El campo de comuna de la empresa se llama `empresa_municipio` (la etiqueta sigue siendo "Comuna de facturacion").
* Los campos `empresa_*` se excluyen de su deteccion con el filtro `kdc_detector_candidates`, aunque se renombren en el editor.

No se modifica nada del plugin de despacho, ni las regiones, ni el campo Ciudad, ni las tarifas.

== Suite Kodkulla (contrato compartido) ==

`includes/kodkulla/kodkulla-loader.php` y `includes/kodkulla/class-kodkulla-suite.php` deben ser **identicos** en todos los plugins Kodkulla (version 1.0.1). Si otro plugin Kodkulla ya tiene esos archivos, copialos sobre estos.

* Registro: `kodkulla_suite_register( '1.0.1', __DIR__ . '/includes/kodkulla/class-kodkulla-suite.php' )`
* Arranque: `plugins_loaded` prioridad 3 > `Kodkulla_Suite::init()` > `do_action( 'kodkulla_suite_loaded', Kodkulla_Suite::VERSION )`
* Pagina: `Kodkulla_Suite::register_plugin( array( 'slug', 'name', 'callback', ... ) )`
* Menu padre `kodkulla` en `admin_menu` prioridad 9

Respaldo: si falta la carpeta, o la copia ganadora no expone la API, la pagina se publica bajo WooCommerce (admin_menu prioridad 999) y se muestra un aviso.

== Registro de cambios ==

= 4.5.0 =
* La API de pedidos de WooCommerce (/wp-json/wc/v3/orders) entrega las boletas, facturas y notas de credito de cada pedido (kodkulla_documentos: tipo, tipo DTE, folio, fecha, documento que modifica la NC, reembolso) y lo que pidio el cliente en el checkout (kodkulla_facturacion). Solo para quien ya tiene acceso a los pedidos por la API.
* Al adjuntar o eliminar un documento, el pedido queda como modificado: las integraciones que leen pedidos modificados (como la planilla de ventas en Google Sheets) traen el folio nuevo solas.

= 4.4.0 =
* "Crear una cuenta" aparece justo despues del correo. Breakdance / Oxygen sube el correo al inicio de la facturacion, pero WooCommerce pinta "Crear una cuenta" al final de todos los campos (despues de la seccion Boleta o factura). Se puede apagar en Ajustes > Checkout.
* El campo Ciudad se muestra como "Ciudad / Comuna" en Chile. Es solo el texto: el campo sigue siendo billing_city, asi que BlueX, los couriers y el despacho por comuna funcionan igual. Se puede apagar en Ajustes > Checkout.

= 4.3.0 =
* Se elimina el checkout por pasos. El checkout vuelve a ser el de tu tema / Breakdance; se conserva el autocompletado de la factura con el RUT.

= 4.2.1 =
* El diagnostico reconoce FluentSMTP (y WP Mail SMTP, Post SMTP, Easy WP SMTP) como plugin de correo; antes solo buscaba WP Mail SMTP.

= 4.2.0 =
* El plugin pasa a llamarse **Kodkulla Facturas** (Kodkulla.cl). La carpeta y los datos guardados no cambian: se actualiza encima.
* Adjuntar a mano (archivo, URL o folio de Wasabil) con casilla "Comprimir el PDF" por adjunto, para cuando la emision falla o se hizo fuera.
* Compresion con calidad configurable (300 dpi recomendada: el timbre del SII se sigue leyendo), valida que el resultado sea un PDF, conserva el original si no ahorra espacio e informa de cuanto se redujo. Tambien se aplica a lo que llega de Wasabil o por webhook.

= 4.1.0 =
* (Retirado en la 4.3.0) Checkout por pasos.
* Al pedir factura basta el RUT: razon social, giro (con la lista de giros de la empresa), direccion y comuna se completan con los datos publicos del SII via Wasabil. El cliente puede corregirlos.
* Al emitir, lo que falte de la factura tambien se completa con el SII.
* Seccion "Boleta o factura" propia, al final de los datos de facturacion, con el RUT primero.
* Lineas del documento con el SKU adelante ("SKU - nombre", 80 caracteres) y el nombre completo en la descripcion. Configurable.

= 4.0.1 =
* Compatibilidad con Kodkulla Despacho por Comuna Chile: la comuna de la empresa (factura) ya no puede cambiar la tarifa de despacho. El campo pasa a llamarse empresa_municipio y los datos de la empresa se excluyen de la deteccion de comuna del despacho.
* Si falta la comuna de la empresa, se usa la de facturacion; el selector de region estandar de WooCommerce nunca se toma como comuna.

= 4.0.0 =
* Integrado CheckFiEdit como modulo "Campos del checkout" (mismos datos y configuracion), con nuevo campo Comuna.
* Emision de boletas, facturas y notas de credito en Wasabil desde el pedido, con precios con IVA incluido.
* PDF adjunto automaticamente por webhook (token o firma HMAC) o consulta programada; reintento de emisiones fallidas.
* Emision automatica por estado del pedido.
* Importar por folio usando la API oficial de Wasabil (api.wasabil.com).
* Respaldo de menu tambien para la pagina Campos del checkout.

= 3.0.0 =
* Reconstruccion del plugin en archivos separados.
* Nuevo: nota de credito (referencia, motivo, reembolso asociado y plantilla de correo propia).
* Nuevo: folio por documento, con deteccion de duplicados.
* Nuevo: integracion con Wasabil (importar por folio y webhook).
* Nuevo: adjuntar desde una URL.
* Nuevo: menu en la suite Kodkulla, con respaldo en WooCommerce.
* Nombres de archivo con sufijo aleatorio, para que no se puedan adivinar.
* Nuevo: boton de envio de correo para documentos que se subieron sin correo.

= 2.1.0 =
* Version anterior (archivo unico).
