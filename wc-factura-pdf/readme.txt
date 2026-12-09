=== WC Boleta & Factura PDF ===
Contributors: martemys
Tags: woocommerce, factura, boleta, nota de credito, pdf, wasabil, sii
Requires at least: 5.8
Tested up to: 6.9
Requires PHP: 7.4
WC requires at least: 6.0
WC tested up to: 9.5
Stable tag: 3.0.0
License: GPLv2 or later

Adjunta boletas, facturas y notas de credito PDF a pedidos de WooCommerce, notifica al cliente por correo e integra Wasabil. Parte de la suite Kodkulla.

== Descripcion ==

Desde el pedido puedes adjuntar un PDF de **Factura**, **Boleta** o **Nota de credito**:

* Subiendo el archivo, pegando una URL o trayendolo de **Wasabil** por su folio.
* Con folio, para identificar el documento y evitar duplicados.
* Las notas de credito indican el documento que modifican, el motivo y, si quieres, el reembolso de WooCommerce asociado.
* El cliente recibe un correo con el PDF adjunto y el detalle de la compra. Las NC tienen su propia plantilla.
* El cliente ve y descarga sus documentos en Mi cuenta > Pedidos.

== Caracteristicas ==

* Metabox en el pedido (compatible con HPOS)
* Factura, boleta y nota de credito, con folio
* NC con referencia a la factura o boleta, motivo y reembolso asociado
* Integracion con Wasabil: importar por folio o webhook automatico
* Adjuntar desde una URL
* Correo personalizable: asunto, titulo, intro, pie, colores, logo y dos estilos
* Columna "Documentos" en la lista de pedidos y en Mi cuenta
* Listado de documentos con filtro por tipo, busqueda por pedido, folio o archivo, y borrado masivo
* Auto-eliminacion programada y compresion con Ghostscript
* Diagnostico: prueba de correo, estado de la tabla, de la suite y de Wasabil
* Menu en Kodkulla, con respaldo en WooCommerce

== Instalacion ==

1. Sube la carpeta `wc-factura-pdf` a `/wp-content/plugins/`.
2. Activalo desde Plugins.
3. Ve a **Kodkulla > Boletas / Facturas** para ajustar colores, correo y Wasabil.

Si ya tenias la version 2.x, los documentos guardados se conservan: la tabla `wp_wc_facturas_pdf` y las opciones `wc_factura_pdf_*` se actualizan solas.

== Wasabil ==

En Kodkulla > Boletas / Facturas > Wasabil:

1. Activa la integracion.
2. **Importar por folio:** ingresa la URL base de la API, tu API key, la cabecera de autenticacion y el endpoint del PDF (`{tipo_dte}`, `{folio}` y `{tipo}` se reemplazan). Usa "Probar descarga" con un folio real. Despues, en el pedido elige el origen "Wasabil", escribe el folio y pulsa Adjuntar.
3. **Webhook automatico:** copia la URL del webhook (incluye un token secreto) y configurala en Wasabil o en una automatizacion (Make, Zapier, n8n). Envia `order_number`, `tipo_dte` (33, 39 o 61), `folio` y `pdf_url` o `pdf_base64`. La seccion "Ultimas llamadas recibidas" muestra los campos que llegaron, para ajustar el mapeo.

== Suite Kodkulla (contrato compartido) ==

`includes/kodkulla/kodkulla-loader.php` y `includes/kodkulla/class-kodkulla-suite.php` deben ser **identicos** en todos los plugins Kodkulla (version 1.0.1). Si otro plugin Kodkulla ya tiene esos archivos, copialos sobre estos.

* Registro: `kodkulla_suite_register( '1.0.1', __DIR__ . '/includes/kodkulla/class-kodkulla-suite.php' )`
* Arranque: `plugins_loaded` prioridad 3 > `Kodkulla_Suite::init()` > `do_action( 'kodkulla_suite_loaded', Kodkulla_Suite::VERSION )`
* Pagina: `Kodkulla_Suite::register_plugin( array( 'slug', 'name', 'callback', ... ) )`
* Menu padre `kodkulla` en `admin_menu` prioridad 9

Respaldo: si falta la carpeta, o la copia ganadora no expone la API, la pagina se publica bajo WooCommerce (admin_menu prioridad 999) y se muestra un aviso.

== Registro de cambios ==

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
