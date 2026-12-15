/**
 * ==================================================================
 *  VENTAS: MERCADO LIBRE + WOOCOMMERCE  →  GOOGLE SHEETS   (v5)
 * ==================================================================
 *  INSTALACIÓN / ACTUALIZACIÓN
 *  1. En tu planilla: Extensiones → Apps Script. Borra lo que haya,
 *     pega este código completo y guarda (ícono de disquete).
 *  2. Zona horaria Santiago en Apps Script (⚙️ Configuración del
 *     proyecto) y en la planilla (Archivo → Configuración).
 *  3. Recarga la planilla y usa el menú "Ventas". La primera vez Google pide
 *     permiso de nuevo (la v5 crea copias en tu Drive al descargar meses).
 *
 *  AL PASAR DE LA v4 A LA v5: las hojas Ventas ML, Ventas Woo y Ventas directas
 *  cambian de columnas (se agrega "Situación"), así que el script las rehace solo:
 *  la hoja antigua queda guardada como "... (anterior fecha)" y todo pasa a la
 *  nueva. Lo que tenías en Notas se separa: CANCELACIÓN / DEVOLUCIÓN, CLIENTE
 *  QUIERE FACTURA y CAMBIO DE PRODUCTO van a Situación; el resto queda en Notas.
 *  Cuando revises que está todo, puedes borrar las hojas "(anterior ...)".
 *
 *  SINCRONIZAR: "Sincronizar todo", "Sincronizar solo Mercado Libre" o
 *  "Sincronizar solo WooCommerce". La automática (cada hora) sincroniza todo.
 *  Las hojas se escriben de forma segura: nunca se borra una hoja para volver
 *  a escribirla, y una venta que ya está en la hoja no desaparece.
 *
 *  HOJAS
 *  - Ventas ML y Ventas Woo: una fila por producto vendido, agrupadas
 *    por mes (lo más reciente arriba). Una venta cancelada o devuelta queda
 *    en su misma fila, en rojo, con Costo total y Ganancia en 0.
 *  - Historial de costos (solo Mercado Libre y WooCommerce): cada producto
 *    vendido se agrega solo. Columnas:
 *    Plataforma | SKU / ID | Producto | Costo unitario | Vigente desde |
 *    Estado | Origen del costo | Actualizado el.
 *    "Vigente desde" = "Todas las ventas" → ese costo aplica a todas las
 *    ventas. Si el costo cambia, va otra fila con el mismo SKU, el costo
 *    nuevo y la fecha desde la que rige.
 *    Estado (lo pone el script): Vigente (el que se usa hoy), Anterior
 *    (en gris: solo para ventas antiguas) o Falta costo (fila en rojo).
 *    Origen: "PMP planilla de costos" (traído de la otra planilla, con
 *    cuántas compras usa el PMP), "Costo pack", "Escrito a mano" (lo
 *    escribiste tú aquí o en una hoja de ventas). "Actualizado el" = cuándo
 *    se trajo o escribió ese costo.
 *    Los costos de Mercado Libre y WooCommerce se traen solos desde la
 *    planilla de costos (ver CONEXIÓN más abajo).
 *  - Ventas directas: hoja que llenas a mano (Fecha, Cliente, Producto,
 *    Cantidad, Cantidad total, Precio unit., Venta total, Medio de pago,
 *    Envío, Costo total, Ganancia, Documento, Folio, Boleta/Factura anulada,
 *    Situación, Notas, Pérdida). Es totalmente independiente: no lee ni escribe
 *    el Historial de costos ni la planilla de costos. El Costo total lo escribes
 *    tú en cada venta (cada venta puede tener su propio precio y costo).
 *  - Resumen: ventas, costos, devoluciones, cancelaciones y ganancia por mes.
 *
 *  COMISIONES WOOCOMMERCE: Mercado Pago = comisión real de cada pago;
 *  Flow = % promedio (3% por defecto); Transferencia directa = 0%.
 *
 *  ENVÍOS WOOCOMMERCE: "Envío cobrado" = lo que pagó el cliente por el envío (sale
 *  solo del pedido, con IVA; va en el primer producto del pedido). Es solo para saberlo:
 *  ese dinero se le paga al courier, así que no es ganancia.
 *  "Envío (costo)" = lo que te costó despacharlo, solo si fue distinto (lo escribes tú,
 *  ej. cuando por un atraso lo mandaste por otro courier más rápido). Si lo escribes,
 *  la diferencia con el Envío cobrado se resta (o se suma, si salió más barato).
 *  Si lo dejas vacío, el envío no afecta la ganancia.
 *
 *  SIGNOS (todo se guarda en positivo; el script resta o suma):
 *  Ganancia = Venta − Comisión − Cargos envío + Bonificaciones − Costo total
 *  En Woo: Ganancia = Venta − Comisión − Costo total − (Envío (costo) − Envío cobrado)
 *  (lo último solo si escribiste un Envío (costo); vacío = el envío no cuenta)
 *  En ML, Cargos y Bonificaciones salen del cobro real de la venta (lo que
 *  recibes en Mercado Pago). En Flex se suma tu costo de despacho (2.800 por
 *  defecto) y la "Bonificación por envío" que ML paga aparte (valor del envío
 *  menos la parte que te corresponde pagar).
 *
 *  SITUACIÓN Y NOTAS (en las tres hojas de ventas)
 *  - Situación: desplegable con el estado de la venta para ti:
 *      CANCELACIÓN / DEVOLUCIÓN → la venta queda en rojo, ganancia 0. Si la
 *        cancelación viene de ML o Woo, el script la pone solo.
 *      CLIENTE QUIERE FACTURA → en naranjo (y Documento/Folio mientras no sea
 *        Factura). No afecta la ganancia. En Woo llega solo si el cliente pidió
 *        factura en el checkout.
 *      CAMBIO DE PRODUCTO → toda la fila en azul. No afecta la ganancia.
 *      REEMBOLSO PARCIAL → lo pone el script en Woo (el monto y la nota de
 *        crédito quedan en "Detalle anulación / reembolso").
 *  - Notas: texto libre. Escribe lo que quieras: el script nunca lo cambia.
 *
 *  EN LAS HOJAS DE VENTAS TAMBIÉN PUEDES EDITAR
 *  - Costo unit. (se guarda en el Historial).
 *  - Pérdida / costo extra: lo que perdiste por cosas que la planilla no ve
 *    (ej. una devolución en que ML te descontó envíos u otros cargos). Escríbelo
 *    en positivo: se resta de la Ganancia. En una venta cancelada/devuelta la
 *    Ganancia queda en −Pérdida (en vez de 0). El Resumen lo muestra aparte.
 *  - Boleta/Factura anulada: el documento que anulaste (al cambiar boleta por
 *    factura, o en una devolución con nota de crédito). En ML y en Woo se llena
 *    solo: devolución con NC → Documento "Nota de crédito", Folio = NC y aquí la
 *    boleta o factura anulada.
 *  - Cargo envío y Bonificación (si los corriges a mano, no se pisan).
 *  - En Woo, los pedidos con retiro en local se pintan en verde claro (toda la
 *    fila) hasta que el pedido quede "Completado".
 *  - En Woo: Documento, Folio y Boleta/Factura anulada se llenan solos con las
 *    boletas, facturas y notas de crédito que adjuntas o emites en la tienda con
 *    el plugin Kodkulla Facturas (versión 4.5 o superior). Si un pedido no tiene
 *    documentos en la tienda, puedes escribirlos a mano. Envío (costo) sigue
 *    siendo manual. Los pedidos sin documento se pintan en naranjo.
 *    Para completar los pedidos que ya estaban en la hoja: menú Ventas →
 *    "Traer boletas y facturas de WooCommerce" (una vez).
 *  No agregues filas a mano en Ventas ML ni Ventas Woo: se reordenan solas.
 *
 *  MESES (menú Ventas → Meses)
 *  - Congelar: eliges el último mes a congelar y ese mes y todos los anteriores
 *    quedan fijos: la sincronización no los vuelve a tocar (ni pedidos, ni
 *    cobros, ni costos del Historial). Sus bandas dicen "🔒 congelado". Puedes
 *    seguir escribiendo a mano en ellos. Para descongelar, elige un mes anterior
 *    o escribe "ninguno".
 *  - Descargar: crea en tu Drive (en la misma carpeta de la planilla) una copia
 *    solo con los meses que elijas (Ventas ML, Ventas Woo, Ventas directas y
 *    Resumen, con sus colores) y te da el enlace para bajarla en Excel.
 *  - Eliminar: borra de las hojas de ventas todos los meses hasta el que elijas
 *    (para empezar un año de cero en la misma planilla). Esos meses quedan
 *    congelados y la fecha de inicio pasa al mes siguiente, así la
 *    sincronización nunca los vuelve a traer. Descárgalos antes.
 *    Ej. empezar 2027 de cero: Congelar hasta 12/2026 → Descargar 01/2026-12/2026
 *    → Eliminar hasta 12/2026.
 *
 *  CONEXIÓN CON LA PLANILLA DE COSTOS (cada una sigue en su propio Google Sheets)
 *  1. Menú Ventas → "Conectar planilla de costos" y pega la dirección de la
 *     planilla de costos.
 *  2. Una sola vez: "Pasar WooCommerce de ID a SKU". Desde ahora WooCommerce
 *     se guarda con el SKU (igual que Mercado Libre); si un producto no tiene
 *     SKU en WooCommerce, queda con su ID.
 *  3. "Traer costos de la planilla de costos". Después corre solo en cada
 *     sincronización (también la automática).
 *  Se usa el PMP con IVA de las hojas Costos y Packs, buscado por SKU.
 *  Cuando el PMP cambia, se agrega en el Historial una fila con el costo nuevo
 *  y "Vigente desde" = hoy: las ventas anteriores mantienen su costo. Si un
 *  producto vendido no tenía costo, se completa y aplica a todas sus ventas.
 *  Un costo que cambies a mano aquí se respeta hasta que el PMP vuelva a
 *  cambiar en la planilla de costos. Ventas directas no se conecta.
 * ==================================================================
 */

// ---------------- Configuración general ----------------
const HOJA_COSTOS = 'Historial de costos';
const HOJA_RESUMEN = 'Resumen';
const HOJA_DIRECTAS = 'Ventas directas';

const ML_API = 'https://api.mercadolibre.com';
const ML_AUTH = 'https://auth.mercadolibre.cl/authorization';

const PLAT_ML = 'Mercado Libre';
const PLAT_WC = 'WooCommerce';
const PLAT_DIR = 'Ventas directas'; // solo para el Resumen y los colores: Ventas directas no usa el Historial

const FECHA_INICIO_DEFECTO = new Date(2026, 9, 1); // 01/10/2026
const COSTO_FLEX_DEFECTO = 2800;                   // lo que te cuesta despachar un Flex

// Planilla de costos (otro Google Sheets): de ahí se leen los PMP por SKU
const COSTOS_CON_IVA = true; // el Historial guarda costos con IVA (como lo venías haciendo); false = netos
// hoja, primera fila de datos. Columnas: A = SKU, C = PMP neto, D = PMP c/IVA
const COSTOS_HOJAS = [['Costos', 6], ['Packs', 5]];

// Cancelaciones y devoluciones se tratan igual: "CANCELACIÓN / DEVOLUCIÓN"
const MARCA_ANULADA = 'CANCELACIÓN / DEVOLUCIÓN';
const MARCA_DEV = 'CLIENTE DEVOLUCIÓN'; // marcas de versiones anteriores (se siguen reconociendo)
const MARCA_CAN = 'CLIENTE CANCELÓ';
const ESTADO_ANULADA = 'Cancelada / devuelta';
const DOC_NC = 'Nota de crédito';
const OPCIONES_DOCUMENTO = ['Boleta', 'Factura', DOC_NC, 'Sin factura'];
// estados que el script escribe en Ventas ML (también válidos en el desplegable)
const OPCIONES_DOCUMENTO_ML = OPCIONES_DOCUMENTO.concat(['Adjunta (sin folio)', 'N/D (ver en ML)']);
const MARCA_FACTURA = 'CLIENTE QUIERE FACTURA'; // recordatorio: no anula la venta
const MARCA_CAMBIO = 'CAMBIO DE PRODUCTO';       // fila completa en azul; no anula la venta
const COLOR_CAMBIO = '#cfe2f3', COLOR_CAMBIO_TXT = '#0b5394';
// Historial de costos: columnas, textos y colores
const HC = { PLAT: 1, LLAVE: 2, PRODUCTO: 3, COSTO: 4, DESDE: 5, ESTADO: 6, ORIGEN: 7, FECHA: 8 };
const HIST_COLS = 8;
const HIST_ENCABEZADOS = ['Plataforma', 'SKU / ID', 'Producto (referencia)', 'Costo unitario', 'Vigente desde',
  'Estado', 'Origen del costo', 'Actualizado el'];
const VIGENTE_TODAS = 'Todas las ventas';            // "Vigente desde" sin fecha: aplica a todas las ventas
const ORIGEN_PMP = 'PMP planilla de costos';
const ORIGEN_PACK = 'Costo pack · planilla de costos';
const ORIGEN_MANO = 'Escrito a mano';
const COLOR_PLATAFORMA = { 'Mercado Libre': '#fce5cd', 'WooCommerce': '#d9d2e9' };
const HIST_COLOR = {
  fondo: ['#ffffff', '#f3f6f9'], costo: ['#eef7f0', '#dcefe2'],
  rojo: '#f4c7c3', rojoTxt: '#a50e0e', anterior: '#f1f3f4', anteriorTxt: '#9aa0a6',
  vigente: '#137333', mano: '#1967d2', directas: '#5f6368', programado: '#1967d2', gris: '#80868b',
  grupo: { producto: '#37474f', costo: '#137333', origen: '#1a73e8' }, borde: '#7a8088', bordeSuave: '#e1e4e8'
};
const ORDEN_PLATAFORMA = { 'Mercado Libre': 0, 'WooCommerce': 1 };
const PLATS_HISTORIAL = [PLAT_ML, PLAT_WC]; // el Historial de costos es solo de Mercado Libre y WooCommerce
const COLOR_RETIRO = '#d9ead3'; // Woo: retiro en local pendiente → fila verde claro (hasta "Completado")
const SIT_PARCIAL = 'REEMBOLSO PARCIAL';           // lo pone el script en Woo
// Situación: desplegable (Notas queda para texto libre)
const OPCIONES_SITUACION = [MARCA_ANULADA, MARCA_FACTURA, MARCA_CAMBIO, SIT_PARCIAL];
const OPCIONES_SITUACION_DIR = [MARCA_ANULADA, MARCA_FACTURA, MARCA_CAMBIO];
const COLOR_PARCIAL = '#fce8b2';                // amarillo: REEMBOLSO PARCIAL
const COLOR_FACTURA = '#f6b26b';                // naranjo: "CLIENTE QUIERE FACTURA"
const COLOR_NC = '#e06666', COLOR_NC_TXT = '#ffffff'; // rojo: Documento "Nota de crédito"

const DIAS_REVISION_FACTURAS = 60;
const VENTANA_ML_DIAS = 3;
const TIEMPO_MAX_MS = 4 * 60 * 1000;   // deja 2 minutos para escribir las hojas (Google corta a los 6)
const TIEMPO_ML_MS = 2.5 * 60 * 1000;  // lectura de pedidos ML cuando también se sincroniza WooCommerce
// Lo que escribes tú: si lo cambias mientras corre una sincronización, se respeta tu cambio
const CAMPOS_MANUALES = {
  'Mercado Libre': ['situacion', 'notas', 'perdida', 'doc', 'folio', 'boletaAnulada', 'cargoEnvio', 'bonif', 'bonifOrigen'],
  'WooCommerce': ['situacion', 'notas', 'perdida', 'doc', 'folio', 'boletaAnulada', 'cargoEnvio']
};
const CAMPOS_DINERO_EDITABLES = ['cant', 'precio', 'venta', 'comision', 'envioCobrado', 'cargoEnvio', 'bonif', 'perdida'];

const TIPOS_DTE = {
  '33': 'Factura', '34': 'Factura exenta', '39': 'Boleta', '41': 'Boleta exenta',
  '56': 'Nota de débito', '61': 'Nota de crédito'
};
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO',
  'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const ORDEN_TIPO = { VENTA: 0, ANULADA: 1 };
const CAMPOS_NUM = ['cant', 'precio', 'venta', 'comision', 'envioCobrado', 'cargoEnvio', 'bonif', 'perdida'];

const FORMATO_DINERO = '"$"#,##0;[Red]-"$"#,##0';
// Temática verde. Filas alternadas blanco / gris claro para leer más fácil.
const COLOR = {
  banda: '#1e5631', bandaTxt: '#ffffff', tintes: ['#ffffff', '#f2f2f2'],
  rojaFondo: '#fde2e2', rojaTxt: '#c00000', amarillo: '#fff3b0', naranjo: '#ffe0b2',
  total: '#e2efda', encabezado: '#a9d08e', encabezadoTxt: '#0b2e13', pestana: '#1e5631',
  inicioMes: '#c6e0b4'
};
// Tonalidad de cada hoja: Mercado Libre verde, WooCommerce morado, Ventas directas gris
const TEMA = {
  'Mercado Libre': { encabezado: '#a9d08e', encabezadoTxt: '#0b2e13', banda: '#1e5631', bandaTxt: '#ffffff',
    tintes: ['#ffffff', '#f2f2f2'], pestana: '#1e5631', resumen: '#eaf4e4' },
  'WooCommerce': { encabezado: '#b4a7d6', encabezadoTxt: '#20124d', banda: '#351c75', bandaTxt: '#ffffff',
    tintes: ['#ffffff', '#efeaf7'], pestana: '#674ea7', resumen: '#efeaf7' },
  'Ventas directas': { encabezado: '#b7b7b7', encabezadoTxt: '#000000', banda: '#434343', bandaTxt: '#ffffff',
    tintes: ['#ffffff', '#f3f3f3'], pestana: '#666666', resumen: '#f3f3f3', inicioMes: '#d9d9d9' }
};
const SIN_NOMBRE = '—'; // cuando aún no se consigue el nombre del cliente
const MOTIVO_MANUAL = 'Marcada a mano en Situación';
const UMBRAL_ENVIO_GRATIS = 19990; // bajo este monto, ML bonifica el envío Flex completo
const VERSION_COBRO = 10;
const VERSION_TEMA = '5.1';         // colores, reglas y listas de las hojas: se aplican una vez por versión
const HORAS_COSTOS = 3;             // la sincronización automática trae la planilla de costos cada 3 horas           // si cambia la forma de calcular, las ventas recientes se recalculan

// ---------------- Columnas de cada hoja ----------------
// [campo, título, formato, extra]   formato: fecha|mes|texto|dinero|entero   extra: formula|oculto
const ESQ = {};
ESQ[PLAT_ML] = crearEsquema('Ventas ML', [
  ['fecha', 'Fecha', 'fecha'], ['producto', 'Producto'], ['cliente', 'Cliente'], ['pedido', 'N° venta', 'texto'],
  ['llave', 'SKU / ID', 'texto'], ['cant', 'Cantidad', 'entero'], ['precio', 'Precio unit.', 'dinero'],
  ['venta', 'Venta', 'dinero'], ['comision', 'Comisión ML', 'dinero'],
  ['cargoEnvio', 'Cargos envío', 'dinero'], ['bonif', 'Bonificaciones', 'dinero'], ['bonifOrigen', 'Origen bonif.'],
  ['costoU', 'Costo unit.', 'dinero'], ['costoT', 'Costo total', 'dinero', 'formula'],
  ['ganancia', 'Ganancia', 'dinero', 'formula'], ['modo', 'Modo envío'], ['estado', 'Estado'],
  ['doc', 'Documento'], ['folio', 'Folio', 'texto'], ['boletaAnulada', 'Boleta/Factura anulada', 'texto'],
  ['situacion', 'Situación'], ['notas', 'Notas', 'texto'],
  ['perdida', 'Pérdida / costo extra', 'dinero'],
  ['anulFecha', 'Fecha anulación / reembolso', 'fecha'], ['anulMotivo', 'Detalle anulación / reembolso'],
  ['mes', 'Mes', 'mes', 'oculto'], ['envioId', 'ID envío', 'texto', 'oculto'],
  ['pagos', 'ID pago', 'texto', 'oculto'], ['detalle', 'Detalle cobro (API)', 'texto', 'oculto'],
  ['id', 'ID fila', 'texto', 'oculto'],
  ['tipo', 'Tipo fila', null, 'oculto']
]);
ESQ[PLAT_WC] = crearEsquema('Ventas Woo', [
  ['fecha', 'Fecha', 'fecha'], ['producto', 'Producto'], ['cliente', 'Cliente'], ['pedido', 'N° pedido', 'texto'],
  ['llave', 'SKU / ID', 'texto'], ['cant', 'Cantidad', 'entero'], ['precio', 'Precio unit.', 'dinero'],
  ['venta', 'Venta', 'dinero'], ['medio', 'Medio de pago'], ['comision', 'Comisión pasarela', 'dinero'],
  ['envioCobrado', 'Envío cobrado', 'dinero'], ['cargoEnvio', 'Envío (costo)', 'dinero'],
  ['costoU', 'Costo unit.', 'dinero'], ['costoT', 'Costo total', 'dinero', 'formula'],
  ['ganancia', 'Ganancia', 'dinero', 'formula'], ['modo', 'Método envío'], ['estado', 'Estado'],
  ['doc', 'Documento'], ['folio', 'Folio', 'texto'], ['boletaAnulada', 'Boleta/Factura anulada', 'texto'],
  ['situacion', 'Situación'], ['notas', 'Notas', 'texto'],
  ['perdida', 'Pérdida / costo extra', 'dinero'],
  ['anulFecha', 'Fecha anulación / reembolso', 'fecha'], ['anulMotivo', 'Detalle anulación / reembolso'],
  ['mes', 'Mes', 'mes', 'oculto'], ['id', 'ID fila', 'texto', 'oculto'], ['tipo', 'Tipo fila', null, 'oculto']
]);

function crearEsquema(hoja, defs) {
  const campos = defs.map(d => ({ k: d[0], t: d[1], f: d[2] || null, formula: d[3] === 'formula', oculto: d[3] === 'oculto' }));
  const col = {};
  campos.forEach((c, i) => { col[c.k] = i; });
  return { hoja: hoja, campos: campos, col: col, n: campos.length };
}

function esquemaPorHoja(nombre) {
  return [PLAT_ML, PLAT_WC].map(p => ESQ[p]).find(e => e.hoja === nombre) || null;
}
function platDeEsquema(esq) { return esq === ESQ[PLAT_ML] ? PLAT_ML : PLAT_WC; }

// ==================================================================
//  MENÚ Y TRIGGERS SIMPLES
// ==================================================================
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('Ventas')
    .addItem('Sincronizar todo', 'sincronizar')
    .addItem('Sincronizar solo Mercado Libre', 'sincronizarML')
    .addItem('Sincronizar solo WooCommerce', 'sincronizarWoo')
    .addSeparator()
    .addItem('1. Configurar Mercado Libre', 'mlConfigurar')
    .addItem('2. Conectar Mercado Libre', 'mlConectar')
    .addItem('3. Configurar WooCommerce', 'wcConfigurar')
    .addItem('4. Fecha desde la que cargar ventas', 'configurarFechaInicio')
    .addItem('5. Activar sincronización automática (cada hora)', 'activarAutomatico')
    .addSeparator()
    .addItem('Conectar planilla de costos', 'conectarPlanillaCostos')
    .addItem('Traer costos de la planilla de costos', 'traerCostos')
    .addItem('Pasar WooCommerce de ID a SKU (una vez)', 'wooIdASku')
    .addItem('Traer boletas y facturas de WooCommerce', 'wcTraerDocumentos')
    .addSeparator()
    .addItem('Costo de despacho Flex', 'configurarCostoFlex')
    .addItem('Comisiones WooCommerce por medio de pago', 'configurarComisionesWoo')
    .addItem('Recalcular costos', 'recalcularCostos')
    .addItem('Reordenar hojas y resumen', 'reordenar')
    .addItem('Resincronizar todo (desde la fecha de inicio)', 'resincronizarTodo')
    .addItem('Recuperar ventas WooCommerce', 'recuperarVentasWoo')
    .addItem('Desactivar sincronización automática', 'desactivarAutomatico')
    .addSeparator()
    .addSubMenu(ui.createMenu('Meses (congelar, descargar, eliminar)')
      .addItem('Congelar meses', 'congelarMeses')
      .addItem('Descargar meses (copia en Drive y Excel)', 'descargarMeses')
      .addItem('Eliminar meses', 'eliminarMeses')
      .addSeparator()
      .addItem('Empezar de cero desde una fecha', 'empezarDeCero'))
    .addSeparator()
    .addItem('Actualizar hojas a esta versión', 'actualizarHojas')
    .addItem('Diagnóstico (si algo falla o se agota)', 'diagnostico')
    .addToUi();
  // Al abrir solo se arma el menú: Google corta lo que corre al abrir a los 30 segundos y sin mostrar
  // errores, así que la actualización de las hojas se hace desde el menú (o en la sincronización).
  try { if (hojasPorActualizar_().length) avisarActualizacion_(); } catch (e) { console.error(e); }
}

/** Hojas de ventas cuyas columnas no son las de esta versión (o que no existen). */
function hojasPorActualizar_() {
  const ss = SpreadsheetApp.getActive();
  const faltan = [];
  [PLAT_ML, PLAT_WC].forEach(p => {
    const esq = ESQ[p], sh = ss.getSheetByName(esq.hoja);
    const enc = sh ? sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String) : [];
    if (enc.slice(0, esq.n).join('|') !== esq.campos.map(c => c.t).join('|')) faltan.push(esq.hoja);
  });
  const dir = ss.getSheetByName(HOJA_DIRECTAS);
  if (!dir || !directasTieneFormatoActual(dir)) faltan.push(HOJA_DIRECTAS);
  // una actualización que quedó a medias (hoja con títulos pero sin ventas todavía)
  const p = props();
  [ESQ[PLAT_ML].hoja, ESQ[PLAT_WC].hoja, HOJA_DIRECTAS].forEach(h => {
    if (faltan.indexOf(h) < 0 && p.getProperty('MIGRACION ' + h) === 'pendiente') faltan.push(h);
  });
  return faltan;
}

/** true si el error es porque Google tardó demasiado (la operación se puede volver a intentar). */
function esTiempoAgotado_(e) {
  return /tiempo de espera|timed out|time.?out|tard[óo] demasiado/i.test(String(e && e.message || e));
}

/**
 * Menú: muestra qué tan pesada está la planilla, qué documento es cada ID y cuánto tarda cada cosa.
 * Sirve para saber por qué Google se agota ("Se ha agotado el tiempo de espera del servicio Hojas de cálculo").
 */
function diagnostico() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const p = props();
  const L = [];
  const miles = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  L.push('DOCUMENTOS (compara con el ID que aparece en el error)');
  L.push('  Esta planilla de ventas:  ' + ss.getId());
  L.push('  Planilla de costos:       ' + (p.getProperty('COSTOS_ID') || '(no conectada)'));
  L.push('');
  L.push('ÚLTIMO CORTE POR TIEMPO:  ' + (p.getProperty('ULTIMO_CORTE') || 'ninguno registrado'));
  L.push('');
  L.push('HOJAS (filas × columnas = celdas · filas con datos · reglas de formato condicional)');
  let total = 0;
  ss.getSheets().forEach(h => {
    const celdas = h.getMaxRows() * h.getMaxColumns();
    total += celdas;
    let reglas = 0;
    try { reglas = h.getConditionalFormatRules().length; } catch (e) { reglas = '?'; }
    L.push('  ' + h.getName() + ': ' + miles(h.getMaxRows()) + ' × ' + h.getMaxColumns() + ' = ' + miles(celdas) +
      ' · ' + miles(h.getLastRow()) + ' con datos · ' + reglas + ' reglas');
  });
  L.push('  TOTAL: ' + miles(total) + ' celdas (Google permite 10.000.000; sobre ~2.000.000 todo se pone lento)');
  L.push('');
  L.push('TIEMPOS');
  const medir = (nombre, fn) => {
    const a = Date.now();
    try { fn(); L.push('  ' + nombre + ': ' + (Date.now() - a) + ' ms'); }
    catch (e) { L.push('  ' + nombre + ': FALLÓ a los ' + (Date.now() - a) + ' ms → ' + String(e.message || e).slice(0, 160)); }
  };
  medir('Leer Ventas ML', () => leerRegistros(PLAT_ML));
  medir('Leer Ventas Woo', () => leerRegistros(PLAT_WC));
  medir('Leer el Historial de costos', () => leerHistorial());
  medir('Escribir y guardar una celda', () => {
    const r = ss.getSheetByName(HOJA_RESUMEN) || ss.getSheets()[0];
    r.getRange(1, 12).setValue('diagnóstico');
    SpreadsheetApp.flush();
    r.getRange(1, 12).clearContent();
    SpreadsheetApp.flush();
  });
  if (p.getProperty('COSTOS_ID')) medir('Abrir la planilla de costos', () => SpreadsheetApp.openById(p.getProperty('COSTOS_ID')).getSheets().length);
  L.push('');
  L.push('Normal: cada tiempo bajo 2.000 ms. Si "Escribir y guardar" tarda mucho, la planilla de ventas está pesada');
  L.push('(muchas celdas, fórmulas o reglas: revisa las hojas más grandes). Si lo lento es abrir la de costos, es esa planilla.');
  const html = '<pre style="font:12px/1.5 monospace;white-space:pre-wrap">' + escaparHtml_(L.join('\n')) + '</pre>';
  ui.showModalDialog(HtmlService.createHtmlOutput(html).setWidth(760).setHeight(560), 'Diagnóstico');
}

function avisarActualizacion_() {
  SpreadsheetApp.getActive().toast('Hay que actualizar las hojas a la nueva versión: menú Ventas → ' +
    '"Actualizar hojas a esta versión". Tus datos están a salvo.', 'Ventas', 30);
}

/** Menú: pasa las hojas a las columnas de esta versión (con todos sus datos). */
function actualizarHojas() {
  const ui = SpreadsheetApp.getUi();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  let antes;
  try {
    antes = hojasPorActualizar_();
    asegurarHojas();
    construirResumen();
  } catch (e) {
    if (esTiempoAgotado_(e)) {
      ui.alert('Google tardó demasiado en responder y cortó la actualización a la mitad.\n\n' +
        'Tus datos están a salvo (siguen en las hojas "(anterior ...)"). Vuelve a usar "Actualizar hojas a esta ' +
        'versión": sigue donde quedó. Si se repite, espera unos minutos y vuelve a intentarlo.');
      return;
    }
    throw e;
  } finally {
    lock.releaseLock();
  }
  const n = { ml: leerRegistros(PLAT_ML).length, woo: leerRegistros(PLAT_WC).length, dir: directasFilas().length };
  ui.alert((antes.length ? 'Listo: se actualizaron ' + antes.join(', ') + '.' : 'Las hojas ya estaban actualizadas.') + '\n\n' +
    'Ventas ML: ' + n.ml + ' filas · Ventas Woo: ' + n.woo + ' filas · Ventas directas: ' + n.dir + ' ventas.\n\n' +
    'Las hojas antiguas quedaron como "... (anterior fecha)". Cuando revises que está todo, puedes borrarlas.' +
    (props().getProperty('WC_ULTIMA') ? '' : '\n\nWooCommerce se volverá a leer en la próxima sincronización para completar "Envío cobrado".'));
}

function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const hoja = e.range.getSheet();
    const nombre = hoja.getName();
    if (nombre === HOJA_COSTOS) {
      const lock = tomarLock(5000);
      if (lock === false) { aviso('Hay una sincronización en curso: los costos se recalcularán al terminar.'); return; }
      try { marcarEdicionHistorial_(e.range); pintarHistorial(); recalcularCostos(); construirResumen(); }
      finally { if (lock) lock.releaseLock(); }
      return;
    }
    if (nombre === HOJA_DIRECTAS) { if (directasOnEdit(hoja, e.range) !== false) construirResumen(); return; }
    const esq = esquemaPorHoja(nombre);
    if (!esq || e.range.getRow() < 2) return;
    const lock = tomarLock(5000);
    if (lock === false) {
      aviso('Hay una sincronización en curso. Tu cambio quedó guardado; si no se ve reflejado, vuelve a hacerlo en unos minutos.');
      return;
    }
    try { alEditarVentas(e, hoja, esq); } finally { if (lock) lock.releaseLock(); }
  } catch (err) {
    console.error(err);
  }
}

/** Bloqueo para no editar una hoja mientras otra ejecución la está escribiendo.
 *  Devuelve el bloqueo, null si no se pudo usar el servicio, o false si está ocupado. */
function tomarLock(ms) {
  let lock;
  try { lock = LockService.getScriptLock(); } catch (e) { return null; }
  try { return lock.tryLock(ms) ? lock : false; } catch (e) { return null; }
}

/** Lo que pasa al editar una hoja de ventas (Ventas ML o Ventas Woo). */
function alEditarVentas(e, hoja, esq) {
  const c1 = e.range.getColumn(), c2 = e.range.getLastColumn();
  const toca = (k) => c1 <= esq.col[k] + 1 && c2 >= esq.col[k] + 1;
  // Notas es texto libre: editarla no recalcula nada. Situación sí (colores y anulaciones).
  const tocaCosto = toca('costoU'), tocaMarca = toca('situacion');
  const plat = platDeEsquema(esq);

  const tocaDinero = CAMPOS_DINERO_EDITABLES.some(k => (k in esq.col) && toca(k));
  const tocaDoc = toca('doc') || toca('folio') || toca('boletaAnulada');

  if (tocaDoc && !tocaMarca && !tocaCosto && !tocaDinero) {
    // Documento / Folio / Boleta-Factura anulada: se copian a todos los productos del mismo pedido
    if (propagarDocumento(esq, hoja, e.range)) reconstruir(plat, leerRegistros(plat));
    return;
  }

  if (tocaCosto) aprenderCostos(plat, hoja, e.range);
  if (tocaMarca) {
    reconstruir(plat, leerRegistros(plat));
  } else if (tocaCosto) {
    recalcularCostos();
  } else if (tocaDinero) {
    if ('bonifOrigen' in esq.col && (toca('bonif') || toca('cargoEnvio'))) marcarEnvioManual(esq, hoja, e.range);
    if (plat === PLAT_WC && toca('cargoEnvio') && moverEnvioCostoWoo(esq, hoja, e.range)) {
      recalcularFilas(esq, hoja, 2, hoja.getLastRow() - 1); // se movió a otra fila del mismo pedido
    } else {
      recalcularFilas(esq, hoja, e.range.getRow(), e.range.getNumRows());
    }
  } else {
    return;
  }
  construirResumen();
}

// ==================================================================
//  SINCRONIZACIÓN PRINCIPAL
// ==================================================================
function sincronizar() { sincronizarPlataformas([PLAT_ML, PLAT_WC]); } // "Sincronizar todo" y la automática
function sincronizarML() { sincronizarPlataformas([PLAT_ML]); }
function sincronizarWoo() { sincronizarPlataformas([PLAT_WC]); }

/**
 * Sincroniza las plataformas indicadas. Hasta dónde se leyó cada plataforma se guarda recién
 * DESPUÉS de escribir las hojas: si Google corta el script antes, la próxima vez se vuelve a
 * leer lo mismo y no se pierde nada.
 */
function sincronizarPlataformas(plats) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) { aviso('Ya hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  const t0 = Date.now();
  const errores = [];
  const hacerML = plats.indexOf(PLAT_ML) >= 0, hacerWC = plats.indexOf(PLAT_WC) >= 0;
  let pendiente = false;
  try {
    paso_('revisar las hojas');
    if (hojasPorActualizar_().length) {
      // Actualizar las hojas ya es bastante trabajo para una ejecución: los pedidos se sincronizan en la próxima.
      asegurarHojas();
      construirResumen();
      aviso('Las hojas se actualizaron a la nueva versión. Vuelve a sincronizar (o espera la automática) para traer los pedidos.');
      return;
    }
    asegurarHojas();
    paso_('leer las hojas de ventas');
    const ctx = crearContexto([].concat(hacerML ? leerRegistros(PLAT_ML) : [], hacerWC ? leerRegistros(PLAT_WC) : []));
    ctx.limiteML = hacerWC ? TIEMPO_ML_MS : TIEMPO_MAX_MS - 60 * 1000;

    paso_('leer Mercado Libre');
    if (hacerML) {
      let mlListo = false, cobrosListo = false;
      try { mlListo = mlSincronizar(ctx, t0); } catch (e) { errores.push('Mercado Libre: ' + e.message); }
      try { cobrosListo = mlCalcularCobros(ctx, t0); } catch (e) { errores.push('Cobros ML: ' + e.message); }
      if (props().getProperty('FORZAR_DESDE') && mlListo && cobrosListo) ctx.prop.FORZAR_DESDE = null;
      if (!mlListo || !cobrosListo) pendiente = true;
      try { mlCompletarNombres(ctx, t0); } catch (e) { errores.push('Nombres ML: ' + e.message); }
      try { mlCompletarAnulaciones(ctx, t0); } catch (e) { errores.push('Anulaciones ML: ' + e.message); }
    }
    paso_('leer WooCommerce');
    if (hacerWC) {
      try { if (!wcSincronizar(ctx, t0)) pendiente = true; } catch (e) { errores.push('WooCommerce: ' + e.message); }
    }
    if (hacerML) {
      try { mlRevisarFacturas(ctx, t0); } catch (e) { errores.push('Facturas ML: ' + e.message); }
    }

    const todos = Array.from(ctx.regs.values());
    paso_('agregar productos nuevos al Historial de costos');
    agregarSkusNuevos(todos);
    if (costosToca_()) {
      paso_('traer la planilla de costos');
      try { traerCostosDePlanilla_(); } catch (e) { errores.push('Planilla de costos: ' + e.message); }
    }
    paso_('ordenar el Historial de costos');
    ordenarHistorial();
    plats.forEach(p => { paso_('escribir la hoja ' + ESQ[p].hoja); reconstruir(p, todos.filter(r => r.plat === p), ctx.orig); });
    guardarPendientes(ctx); // recién ahora: las hojas ya están escritas

    const marca = Utilities.formatDate(new Date(), zona(), 'dd/MM/yyyy HH:mm') + (errores.length ? ' (con errores)' : '');
    if (hacerML) props().setProperty('ULTIMA_SYNC_ML', marca);
    if (hacerWC) props().setProperty('ULTIMA_SYNC_WC', marca);
    paso_('armar el Resumen');
    construirResumen();

    const nombre = hacerML && hacerWC ? 'Sincronización' : (hacerML ? 'Mercado Libre' : 'WooCommerce');
    const estado = (pendiente || props().getProperty('FORZAR_DESDE'))
      ? nombre + ': quedaron ventas por cargar. Vuelve a usar el mismo botón (o espera la automática) hasta que diga "completa".'
      : nombre + ' completa.';
    aviso(errores.length ? 'Errores:\n' + errores.join('\n') + '\n' + estado : estado);
  } catch (e) {
    if (!esTiempoAgotado_(e)) throw e;
    // Google tardó demasiado: no se guardó hasta dónde se leyó, así que la próxima vez se vuelve a leer lo mismo
    registrarCorte_(e);
    aviso('Google tardó demasiado en responder mientras se iba a ' + PASO_ + '. No se perdió nada: se reintenta en la ' +
      'próxima sincronización. Si se repite, usa Ventas → Diagnóstico.');
  } finally {
    lock.releaseLock();
  }
}

let PASO_ = 'empezar';
/** Anota qué está haciendo la sincronización (para decir dónde se cortó, si Google tarda demasiado). */
function paso_(t) { PASO_ = t; }

/** Guarda cuándo y dónde se cortó la última vez (lo muestra el Diagnóstico). */
function registrarCorte_(e) {
  const txt = Utilities.formatDate(new Date(), zona(), 'dd/MM/yyyy HH:mm') + ' · al ' + PASO_ + ' · ' +
    String(e && e.message || e).slice(0, 300);
  props().setProperty('ULTIMO_CORTE', txt);
  console.error('Corte: ' + txt);
}

/**
 * ¿Toca traer la planilla de costos en esta sincronización? Abrir otra planilla es de lo que más tarda,
 * así que la automática la trae cada HORAS_COSTOS horas (y si falló, espera una hora antes de reintentar).
 * "Traer costos de la planilla de costos" (menú) la trae siempre.
 */
function costosToca_() {
  const p = props();
  if (!p.getProperty('COSTOS_ID')) return false;
  const ultima = Number(p.getProperty('COSTOS_TS') || 0), intento = Number(p.getProperty('COSTOS_INTENTO_TS') || 0);
  if (Date.now() - intento < 3600e3) return false;
  return Date.now() - ultima >= HORAS_COSTOS * 3600e3;
}

/** Guarda hasta dónde se sincronizó (se llama después de escribir las hojas). */
function guardarPendientes(ctx) {
  const p = props();
  Object.keys(ctx.prop).forEach(k => {
    if (ctx.prop[k] === null) p.deleteProperty(k); else p.setProperty(k, String(ctx.prop[k]));
  });
  ctx.prop = {};
}

/**
 * Cuando escribes Documento, Folio o Boleta/Factura anulada en un producto, se copia a los demás
 * productos del mismo pedido (lo escribes una sola vez por pedido). Devuelve true si copió algo.
 */
function propagarDocumento(esq, sh, rango) {
  const ultima = sh.getLastRow();
  if (ultima < 2) return false;
  const c = esq.col;
  const vals = sh.getRange(2, 1, ultima - 1, esq.n).getValues();
  const desde = Math.max(rango.getRow(), 2) - 2, hasta = rango.getLastRow() - 2;
  const nuevos = {}; // pedido → [doc, folio, anulada]
  for (let i = desde; i <= hasta && i < vals.length; i++) {
    const f = vals[i];
    if (!f[c.id]) continue;
    nuevos[String(f[c.pedido])] = [f[c.doc], f[c.folio], f[c.boletaAnulada]];
  }
  let cambio = false;
  vals.forEach((f, i) => {
    const v = nuevos[String(f[c.pedido])];
    if (!f[c.id] || !v || (i >= desde && i <= hasta)) return;
    if (f[c.doc] === v[0] && String(f[c.folio]) === String(v[1]) && String(f[c.boletaAnulada]) === String(v[2])) return;
    sh.getRange(i + 2, c.doc + 1, 1, 3).setValues([v]);
    cambio = true;
  });
  return cambio;
}

/**
 * Woo: el Envío cobrado está en la fila de un solo producto del pedido. Si escribes el Envío (costo) en la
 * fila de otro producto del mismo pedido, se mueve a esa fila (así la diferencia se calcula contra lo
 * que pagó el cliente). Devuelve true si movió algo.
 */
function moverEnvioCostoWoo(esq, sh, rango) {
  const c = esq.col;
  const ultima = sh.getLastRow();
  if (ultima < 2) return false;
  const vals = sh.getRange(2, 1, ultima - 1, esq.n).getValues();
  const desde = Math.max(rango.getRow(), 2) - 2, hasta = rango.getLastRow() - 2;
  let movio = false;
  for (let i = desde; i <= hasta && i < vals.length; i++) {
    const f = vals[i];
    if (!f[c.id] || f[c.cargoEnvio] === '' || num(f[c.envioCobrado]) > 0) continue;
    const j = vals.findIndex(g => g[c.id] && String(g[c.pedido]) === String(f[c.pedido]) && num(g[c.envioCobrado]) > 0);
    if (j < 0) continue; // pedido sin envío cobrado (envío gratis o retiro): el costo queda donde lo escribiste
    sh.getRange(j + 2, c.cargoEnvio + 1).setValue(f[c.cargoEnvio]);
    sh.getRange(i + 2, c.cargoEnvio + 1).setValue('');
    vals[j][c.cargoEnvio] = f[c.cargoEnvio];
    vals[i][c.cargoEnvio] = '';
    movio = true;
  }
  return movio;
}

/** Si escribes Cargos o Bonificaciones a mano, Origen pasa a "Manual" y el script no los vuelve a cambiar.
 *  Si borras la bonificación, vuelve a calcularse sola en la próxima sincronización. */
function marcarEnvioManual(esq, sh, rango) {
  const fila = Math.max(rango.getRow(), 2);
  const n = rango.getLastRow() - fila + 1;
  if (n <= 0) return;
  const vals = sh.getRange(fila, 1, n, esq.n).getValues();
  const c = esq.col;
  sh.getRange(fila, c.bonifOrigen + 1, n, 1).setValues(vals.map(f => {
    if (!f[c.id]) return [f[c.bonifOrigen]];
    if (f[c.bonif] === '' && f[c.cargoEnvio] === '') return [''];
    return ['Manual'];
  }));
}

/**
 * Vuelve a leer todas las ventas desde la fecha de inicio y recalcula cobros, cargos y
 * bonificaciones. Se conserva lo que escribiste a mano: costos, Notas, folios de Woo y
 * bonificaciones "Manual".
 */
function resincronizarTodo() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.alert('Resincronizar todo',
    'Se volverán a leer todas las ventas desde la fecha de inicio y se recalcularán cargos y bonificaciones.\n' +
    'Lo que escribiste a mano (costos, Notas, bonificaciones "Manual", folios de Woo) se mantiene.\n\n¿Continuar?',
    ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  const p = props();
  p.deleteProperty('ML_ULTIMA');
  p.deleteProperty('WC_ULTIMA');
  p.deleteProperty('WC_CURSOR');
  p.setProperty('FORZAR_DESDE', String(Date.now()));
  sincronizar();
}

// ==================================================================
//  RECUPERAR VENTAS WOOCOMMERCE
// ==================================================================
/**
 * 1) Recupera de inmediato las filas desde cualquier copia de la hoja que esté en esta planilla
 *    (ej. "Copia de Ventas Woo" traída desde el historial de versiones, o "Ventas Woo (anterior ...)"),
 *    incluido lo escrito a mano: Documento, Folio, Notas, Envío, Pérdida.
 * 2) Vuelve a descargar todos los pedidos de WooCommerce desde la fecha de inicio.
 */
function recuperarVentasWoo() {
  const ui = SpreadsheetApp.getUi();
  const copias = hojasCopia(PLAT_WC);
  const texto = 'Se volverán a descargar todos los pedidos de WooCommerce desde la fecha de inicio.\n\n' +
    (copias.length
      ? 'Lo escrito a mano (Documento, Folio, Notas, Envío, Pérdida) se recuperará desde: ' +
        copias.map(h => '"' + h.getName() + '"').join(', ') + '.'
      : 'No encontré ninguna copia antigua de "Ventas Woo" en esta planilla: los pedidos vuelven, pero lo ' +
        'escrito a mano (Documento, Folio, Notas, Envío, Pérdida) no. Si quieres recuperarlo, primero trae una ' +
        'copia de la hoja desde el historial de versiones y vuelve a usar esta opción.') +
    '\n\n¿Continuar?';
  if (ui.alert('Recuperar ventas WooCommerce', texto, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  try {
    asegurarHojas();
    const registros = combinarCopias(PLAT_WC, leerRegistros(PLAT_WC));
    if (registros.length) reconstruir(PLAT_WC, registros);
    const p = props();
    p.deleteProperty('WC_ULTIMA');
    p.deleteProperty('WC_CURSOR');
  } finally {
    lock.releaseLock();
  }
  sincronizarWoo();
}

/** Hojas de esta planilla que son copias de la hoja de ventas de una plataforma. */
function hojasCopia(plat) {
  const nombre = ESQ[plat].hoja;
  return SpreadsheetApp.getActive().getSheets()
    .filter(h => h.getName() !== nombre && h.getName().indexOf(nombre) >= 0);
}

/** Agrega las filas que faltan y completa lo escrito a mano desde las copias de la hoja. */
function combinarCopias(plat, registros) {
  const porId = new Map(registros.map(r => [r.id, r]));
  const vacio = v => v === '' || v === null || v === undefined;
  hojasCopia(plat).forEach(h => {
    leerHojaAntigua(h, plat).forEach(c => {
      if (!esFecha(c.fecha)) return;
      const r = porId.get(c.id);
      if (!r) { registros.push(c); porId.set(c.id, c); return; }
      (CAMPOS_MANUALES[plat] || []).forEach(k => { if (vacio(r[k]) && !vacio(c[k])) r[k] = c[k]; });
    });
  });
  return registros;
}

function crearContexto(registros) {
  const regs = new Map();
  const envios = new Map();
  registros.forEach(r => {
    regs.set(r.id, r);
    if (r.plat === PLAT_ML && r.tipo === 'VENTA' && r.envioId) {
      const actual = envios.get(r.envioId);
      // el "dueño" del envío es la fila que tiene el detalle de la API (ahí va el cargo)
      if (!actual || (r.detalle && !actual.tieneDetalle)) {
        envios.set(r.envioId, { modo: r.modo, dueno: r.id, fresco: false, tieneDetalle: !!r.detalle });
      }
    }
  });
  // copia de lo que escribiste a mano al empezar (para respetar cambios hechos durante la sincronización)
  const orig = {};
  registros.forEach(r => {
    const m = {};
    (CAMPOS_MANUALES[r.plat] || []).forEach(k => { m[k] = r[k]; });
    orig[r.id] = m;
  });
  return { regs: regs, envios: envios, pedidosTocados: new Set(), cachePagos: {}, prop: {}, orig: orig };
}

// ==================================================================
//  MERCADO LIBRE: CONFIGURACIÓN Y TOKENS
// ==================================================================
function mlConfigurar() {
  const p = props();
  const id = pedir('Mercado Libre (1/3)', 'Client ID (App ID) de tu aplicación:', p.getProperty('ML_CLIENT_ID'));
  if (id === null) return;
  const secret = pedir('Mercado Libre (2/3)', 'Client Secret (Clave secreta):', p.getProperty('ML_CLIENT_SECRET'), true);
  if (secret === null) return;
  const redirect = pedir('Mercado Libre (3/3)',
    'Redirect URI, exactamente igual a la de tu app (si no la cambiaste, deja https://www.google.com):',
    p.getProperty('ML_REDIRECT') || 'https://www.google.com');
  if (redirect === null) return;
  p.setProperties({ ML_CLIENT_ID: id, ML_CLIENT_SECRET: secret, ML_REDIRECT: redirect });
  SpreadsheetApp.getUi().alert('Listo. Ahora usa "2. Conectar Mercado Libre".');
}

function mlConectar() {
  const p = props();
  const id = p.getProperty('ML_CLIENT_ID'), redirect = p.getProperty('ML_REDIRECT');
  if (!id || !redirect) { SpreadsheetApp.getUi().alert('Primero completa "1. Configurar Mercado Libre".'); return; }
  const url = ML_AUTH + '?response_type=code&client_id=' + encodeURIComponent(id) +
    '&redirect_uri=' + encodeURIComponent(redirect);
  const html =
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">' +
    '<p><b>Paso 1.</b> Abre este enlace, inicia sesión con tu cuenta vendedora y autoriza:</p>' +
    '<p><a href="' + url.replace(/&/g, '&amp;') + '" target="_blank">Autorizar en Mercado Libre</a></p>' +
    '<p><b>Paso 2.</b> Te llevará a otra página. Copia la dirección completa de la barra del navegador ' +
    '(contiene <code>code=TG-...</code>) y pégala aquí. Tienes unos minutos antes de que caduque.</p>' +
    '<input id="u" style="width:100%;padding:6px" placeholder="https://www.google.com/?code=TG-...">' +
    '<p><button id="b" onclick="enviar()">Conectar</button> <span id="m"></span></p>' +
    '<script>function enviar(){var m=document.getElementById("m");m.textContent="Conectando...";' +
    'google.script.run.withSuccessHandler(function(t){m.textContent=t;})' +
    '.withFailureHandler(function(e){m.textContent="Error: "+e.message;})' +
    '.mlCanjearCodigo(document.getElementById("u").value);}</script></div>';
  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setWidth(520).setHeight(330), 'Conectar Mercado Libre');
}

function mlCanjearCodigo(texto) {
  const p = props();
  const m = String(texto || '').match(/[?&]code=([^&#\s]+)/);
  const code = m ? decodeURIComponent(m[1]) : String(texto || '').trim();
  if (!code) throw new Error('No encontré el código en lo que pegaste.');
  const j = mlPostToken({
    grant_type: 'authorization_code',
    client_id: p.getProperty('ML_CLIENT_ID'),
    client_secret: p.getProperty('ML_CLIENT_SECRET'),
    code: code,
    redirect_uri: p.getProperty('ML_REDIRECT')
  });
  if (!j.refresh_token) {
    throw new Error('Mercado Libre no entregó refresh token. Revisa que tu app tenga activado el acceso offline.');
  }
  mlGuardarTokens(j);
  return 'Conectado ✅ (usuario ' + j.user_id + '). Cierra esta ventana y usa "Sincronizar todo".';
}

function mlPostToken(payload) {
  const res = UrlFetchApp.fetch(ML_API + '/oauth/token', {
    method: 'post', payload: payload, muteHttpExceptions: true,
    headers: { accept: 'application/json' }
  });
  const texto = res.getContentText();
  if (res.getResponseCode() !== 200) {
    throw new Error('Mercado Libre rechazó la conexión (' + res.getResponseCode() + '): ' + texto.slice(0, 300));
  }
  return JSON.parse(texto);
}

function mlGuardarTokens(j) {
  const p = props();
  p.setProperties({
    ML_ACCESS: j.access_token,
    ML_REFRESH: j.refresh_token || p.getProperty('ML_REFRESH'),
    ML_EXPIRA: String(Date.now() + (Number(j.expires_in) || 21600) * 1000),
    ML_USER_ID: String(j.user_id || p.getProperty('ML_USER_ID'))
  });
}

function mlAccessToken(forzar) {
  const p = props();
  const access = p.getProperty('ML_ACCESS');
  const expira = Number(p.getProperty('ML_EXPIRA') || 0);
  if (!forzar && access && Date.now() < expira - 5 * 60 * 1000) return access;
  const refresh = p.getProperty('ML_REFRESH');
  if (!refresh) throw new Error('Mercado Libre no está conectado.');
  const j = mlPostToken({
    grant_type: 'refresh_token',
    client_id: p.getProperty('ML_CLIENT_ID'),
    client_secret: p.getProperty('ML_CLIENT_SECRET'),
    refresh_token: refresh
  });
  mlGuardarTokens(j); // el refresh token rota: se guarda el nuevo cada vez
  return j.access_token;
}

function mlGet(ruta, extra) {
  let token = mlAccessToken(false);
  for (let intento = 0; intento < 4; intento++) {
    const headers = Object.assign({ Authorization: 'Bearer ' + token }, extra || {});
    const url = /^https?:\/\//.test(ruta) ? ruta : ML_API + ruta;
    const res = UrlFetchApp.fetch(url, { headers: headers, muteHttpExceptions: true });
    const code = res.getResponseCode();
    if (code === 401 && intento === 0) { token = mlAccessToken(true); continue; }
    if (code === 429 || code >= 500) { Utilities.sleep(1500 * (intento + 1)); continue; }
    let json = null;
    try { json = JSON.parse(res.getContentText()); } catch (e) { /* respuesta no JSON */ }
    return { code: code, json: json, res: res };
  }
  return { code: 0, json: null, res: null };
}

// ==================================================================
//  MERCADO LIBRE: PEDIDOS
// ==================================================================
function mlSincronizar(ctx, t0) {
  const p = props();
  if (!p.getProperty('ML_REFRESH')) return true;
  const usuario = p.getProperty('ML_USER_ID');
  const limite = ctx.limiteML || TIEMPO_ML_MS;
  const ahora = new Date();
  let desde = new Date(p.getProperty('ML_ULTIMA') || fechaInicio().toISOString());
  desde = new Date(desde.getTime() - 10 * 60 * 1000); // pequeño traslape por seguridad

  while (desde < ahora) {
    if (Date.now() - t0 > limite) return false;
    const hasta = new Date(Math.min(desde.getTime() + VENTANA_ML_DIAS * 864e5, ahora.getTime()));
    const ordenes = mlBuscarOrdenes(usuario, desde, hasta, t0, limite);
    if (ordenes === null) return false;
    for (const o of ordenes) {
      if (Date.now() - t0 > limite) return false;
      // pedidos creados antes de la fecha de inicio no se cargan aunque se modifiquen después
      if (new Date(o.date_created) < fechaInicio()) continue;
      mlProcesarOrden(o, ctx);
    }
    ctx.prop.ML_ULTIMA = hasta.toISOString(); // se guarda después de escribir la hoja
    desde = hasta;
  }
  return true; // quedó al día
}

function mlBuscarOrdenes(usuario, desde, hasta, t0, limite) {
  const todas = [];
  let offset = 0;
  while (true) {
    const ruta = '/orders/search?seller=' + usuario +
      '&order.date_last_updated.from=' + encodeURIComponent(isoML(desde)) +
      '&order.date_last_updated.to=' + encodeURIComponent(isoML(hasta)) +
      '&sort=date_asc&limit=50&offset=' + offset;
    const r = mlGet(ruta);
    if (r.code !== 200 || !r.json) {
      throw new Error('no pude buscar pedidos (' + r.code + '): ' + JSON.stringify(r.json || '').slice(0, 200));
    }
    const res = r.json.results || [];
    res.forEach(o => todas.push(o));
    const total = (r.json.paging && r.json.paging.total) || 0;
    offset += 50;
    if (res.length === 0 || offset >= total) break;
    if (Date.now() - t0 > (limite || TIEMPO_ML_MS)) return null;
  }
  return todas;
}

function mlProcesarOrden(o, ctx) {
  if (estaCongelado(new Date(o.date_created))) return; // mes congelado: no se toca
  const pagos = o.payments || [];
  const reembolsado = o.status === 'cancelled' || o.status === 'partially_refunded' ||
    pagos.some(pg => pg.status === 'refunded' || pg.status === 'charged_back');
  const pagadoAlgunaVez = o.status === 'paid' ||
    pagos.some(pg => ['approved', 'refunded', 'charged_back'].indexOf(pg.status) >= 0);
  const items = o.order_items || [];
  const ids = items.map(it => mlIdFila(o, it));
  const yaExiste = ids.some(id => ctx.regs.has(id));
  if (!yaExiste && !pagadoAlgunaVez) return; // pedidos nunca pagados no se registran

  const fecha = new Date(o.date_created);
  const pedido = String(o.pack_id || o.id);
  let entregado = (o.tags || []).indexOf('delivered') >= 0;

  // Envío: se consulta una vez por corrida (solo para saber el modo y si se entregó)
  const sid = o.shipping && o.shipping.id ? String(o.shipping.id) : '';
  let info = sid ? ctx.envios.get(sid) : null;
  if (sid && (!info || !info.fresco)) {
    const s = mlGet('/shipments/' + sid, { 'x-format-new': 'true' });
    if (s.json) {
      const tipoLog = s.json.logistic_type || (s.json.logistic && s.json.logistic.type) || '';
      const lt = s.json.lead_time || {};
      const so = s.json.shipping_option || {};
      info = { modo: mlModo(tipoLog), dueno: info ? info.dueno : ids[0], fresco: true,
        valorLista: Number(lt.list_cost || so.list_cost || s.json.base_cost || 0) || 0,
        entregado: s.json.status === 'delivered', tieneDetalle: info ? info.tieneDetalle : false };
      ctx.envios.set(sid, info);
    }
  }
  if (info && info.entregado) entregado = true;
  const modo = sid ? ((info && info.modo) || '') : 'A convenir';
  const estado = reembolsado ? ESTADO_ANULADA
    : (entregado ? 'Entregado' : (o.status === 'paid' ? 'Pagado' : String(o.status || '')));
  let cliente = mlNombreComprador(o.buyer);
  if (!cliente) {
    const anterior = (ctx.regs.get(ids[0]) || {}).cliente;
    cliente = (anterior && anterior !== SIN_NOMBRE) ? anterior : (mlNombreFacturacion(o.id) || SIN_NOMBRE);
  }
  const idsPago = pagos.filter(pg => ['approved', 'refunded', 'charged_back'].indexOf(pg.status) >= 0)
    .map(pg => String(pg.id)).filter(Boolean);

  items.forEach((it, i) => {
    const id = ids[i];
    const prev = ctx.regs.get(id);
    const item = it.item || {};
    const cant = Math.abs(Number(it.quantity) || 0);
    const precio = Math.abs(Number(it.unit_price) || 0);
    const r = prev || {
      plat: PLAT_ML, tipo: 'VENTA', id: id, doc: '', folio: '', situacion: '', notas: '',
      costoU: '', cargoEnvio: 0, bonif: 0, detalle: '', pagos: ''
    };
    r.fecha = fecha;
    r.pedido = pedido;
    r.producto = item.title || '';
    r.cliente = cliente;
    r.llave = String(item.seller_sku || item.seller_custom_field ||
      ((item.id || '') + (item.variation_id ? '-' + item.variation_id : '')));
    r.cant = cant;
    r.precio = precio;
    r.venta = cant * precio;
    r.comision = Math.abs(Number(it.sale_fee) || 0) * cant; // sale_fee viene por unidad
    if (modo) r.modo = modo;
    r.envioId = sid;
    r.estado = estado;
    if (idsPago.length) r.pagos = idsPago.join(',');
    ctx.regs.set(id, r);
  });
  ctx.pedidosTocados.add(pedido);
  // Si se canceló o devolvió, la misma fila queda en rojo con ganancia 0 (ver aplicarAnulaciones)
  if (reembolsado) {
    const anul = mlDatosAnulacion(o, entregado);
    ids.forEach(id => {
      const r = ctx.regs.get(id);
      if (anul.fecha && (!esFecha(r.anulFecha) || r.anulMotivo === MOTIVO_MANUAL)) r.anulFecha = anul.fecha;
      r.anulMotivo = anul.motivo;
    });
  }
}

/** Cuándo y por qué se anuló una venta (cancelación o devolución). */
function mlDatosAnulacion(o, entregado) {
  const cd = o.cancel_detail || {};
  const pagoDev = (o.payments || []).find(pg => pg.status === 'refunded' || pg.status === 'charged_back') || {};
  const fecha = cd.date || pagoDev.date_last_modified || o.date_closed || o.last_updated || o.date_last_updated || '';
  const quien = { buyer: 'lo pidió el comprador', seller: 'la canceló el vendedor', mediator: 'por reclamo/mediación' }[cd.requested_by] || '';
  const desc = traducirMotivo(cd.description);
  let motivo = [desc, quien].filter(Boolean).join(' · ');
  if (!motivo) motivo = entregado ? 'Devuelta tras la entrega' : 'Cancelada antes de la entrega';
  return { fecha: fecha ? new Date(fecha) : '', motivo: motivo };
}

/** ML a veces entrega el motivo en inglés: "There is a mediation with status cancel_purchase". */
function traducirMotivo(texto) {
  return String(texto || '').replace(/There is a mediation with status (\w+)/i, (_, st) => 'Mediación: ' + ({
    cancel_purchase: 'el comprador canceló la compra', return: 'devolución',
    refund: 'reembolso', cancel_sale: 'venta cancelada' }[st] || st));
}

/** Completa fecha y motivo de anulación leyendo el pedido completo (ventas anuladas sin ese dato). */
function mlCompletarAnulaciones(ctx, t0) {
  if (!props().getProperty('ML_REFRESH')) return;
  const porOrden = new Map();
  for (const r of ctx.regs.values()) {
    if (r.plat !== PLAT_ML || !esAnulacionDeAPI(r) || estaCongelado(r.fecha)) continue;
    if (r.anulMotivo && r.anulMotivo !== MOTIVO_MANUAL && esFecha(r.anulFecha)) continue;
    const m = String(r.id).match(/^ML-(\d+)-/);
    if (!m) continue;
    if (!porOrden.has(m[1])) porOrden.set(m[1], []);
    porOrden.get(m[1]).push(r);
  }
  let consultas = 0;
  for (const [orden, filas] of porOrden) {
    if (consultas >= 30 || Date.now() - t0 > TIEMPO_MAX_MS) return;
    consultas++;
    const res = mlGet('/orders/' + orden);
    if (res.code !== 200 || !res.json) continue;
    const entregado = (res.json.tags || []).indexOf('delivered') >= 0;
    const anul = mlDatosAnulacion(res.json, entregado);
    filas.forEach(r => { r.anulFecha = anul.fecha; r.anulMotivo = anul.motivo; });
  }
}

function mlIdFila(o, it) {
  const item = it.item || {};
  return 'ML-' + o.id + '-' + (item.id || '') + (item.variation_id ? '-' + item.variation_id : '');
}

function mlModo(t) {
  if (t === 'fulfillment') return 'Full';
  if (t === 'self_service') return 'Flex';
  if (['cross_docking', 'drop_off', 'xd_drop_off'].indexOf(t) >= 0) return 'Normal';
  if (!t || t === 'not_specified') return 'A convenir';
  return t;
}

// ==================================================================
//  MERCADO LIBRE: CARGOS Y BONIFICACIONES (desde el cobro real)
// ==================================================================
/**
 * Para cada venta (o pack) compara lo que recibes en Mercado Pago con
 * Venta − Comisión:
 *   - si recibes MÁS, la diferencia es Bonificación (ej: los $289 del detalle de ML)
 *   - si recibes MENOS, la diferencia es un Cargo (ej: envío que ML te cobra)
 * En Flex se suma tu costo fijo de despacho a los Cargos.
 * Todo queda en positivo; la fórmula de Ganancia resta cargos y suma bonificaciones.
 */
function mlCalcularCobros(ctx, t0) {
  if (!props().getProperty('ML_REFRESH')) return true;
  const forzarDesde = Number(props().getProperty('FORZAR_DESDE') || 0); // "Resincronizar todo"
  // Además de los pedidos de esta corrida, recalcula los recientes calculados con una versión anterior
  const limite = Date.now() - 30 * 864e5;
  const porPedido = new Map();
  for (const r of ctx.regs.values()) {
    if (r.plat !== PLAT_ML || esAnulada(r) || estaCongelado(r.fecha)) continue;
    if (!porPedido.has(r.pedido)) porPedido.set(r.pedido, []);
    porPedido.get(r.pedido).push(r);
  }

  for (const [pedido, filas] of porPedido) {
    if (Date.now() - t0 > TIEMPO_MAX_MS) return false;
    filas.sort((a, b) => a.id.localeCompare(b.id));
    const dueno = filas.find(f => String(f.detalle).indexOf('cobro') === 0) || filas[0];
    const det0 = parsearCobro(dueno.detalle);
    const esFlex = filas.some(f => f.modo === 'Flex');
    const flexSinEnvio = esFlex && (!det0 || !det0.bruto);
    const antiguo = det0 && String(dueno.detalle).indexOf('v=' + VERSION_COBRO) < 0;
    const forzado = forzarDesde && (!det0 || (det0.t || 0) < forzarDesde);
    const pendiente = ((!det0 || flexSinEnvio || antiguo) && dueno.fecha.getTime() >= limite) || forzado;
    if (!ctx.pedidosTocados.has(pedido) && !pendiente) continue;

    const idsPago = new Set();
    filas.forEach(f => String(f.pagos || '').split(',').filter(Boolean).forEach(id => idsPago.add(id)));
    if (!idsPago.size) continue;
    let neto = 0, pagoEnvio = 0, completo = true;
    idsPago.forEach(id => {
      if (!(id in ctx.cachePagos)) ctx.cachePagos[id] = mlLeerNetoPago(id);
      const pg = ctx.cachePagos[id];
      if (pg === null) { completo = false; return; }
      neto += pg.neto;
      pagoEnvio += pg.envio || 0; // envío que pagó el comprador: ML te lo abona aparte
    });
    if (!completo) continue; // se reintenta en la próxima sincronización

    const base = filas.reduce((s, f) => s + num(f.venta) - num(f.comision), 0);
    const ventaTotal = filas.reduce((s, f) => s + num(f.venta), 0);
    const det = { neto: Math.round(neto), base: Math.round(base), flex: esFlex ? costoFlex() : 0,
      bruto: 0, vendedor: 0, comprador: 0, venta: Math.round(ventaTotal),
      // Envío pagado por el comprador: en Flex ya viene dentro del neto (lo recibes tú porque tú despachas);
      // en envío normal ML lo abona aparte, así que hay que sumarlo.
      pagoEnvio: esFlex ? 0 : Math.round(pagoEnvio) };
    if (esFlex && dueno.envioId) {
      const c = mlCostosEnvio(dueno.envioId, ctx);
      if (c) { det.bruto = c.bruto; det.vendedor = c.vendedor; det.comprador = c.comprador; }
    }
    filas.forEach(f => {
      if (!esEnvioAutomatico(f)) return; // la escribiste tú: no se toca
      if (f === dueno) {
        const calc = calcularCobro(det);
        f.cargoEnvio = calc.cargo;
        f.bonif = calc.bonif;
        f.bonifOrigen = esFlex ? (det.bruto ? 'Estimada' : 'Completar a mano') : '';
        f.detalle = serializarCobro(det);
      } else {
        f.cargoEnvio = 0;
        f.bonif = 0;
        f.bonifOrigen = '';
        f.detalle = '';
      }
    });
  }
  return true;
}

/** Lo que efectivamente recibes por un pago (neto de Mercado Pago). null si no se pudo leer. */
function mlLeerNetoPago(id) {
  return mlLeerPagoMP(id); // { bruto, neto, envio } o null
}

/** Monto cobrado y neto recibido de un pago de Mercado Pago (usa la conexión de Mercado Libre). */
function mlLeerPagoMP(id) {
  if (!props().getProperty('ML_REFRESH')) return null;
  const mp = mlGet('https://api.mercadopago.com/v1/payments/' + id);
  if (mp.code === 200 && mp.json && mp.json.transaction_details &&
      mp.json.transaction_details.net_received_amount !== undefined) {
    return { bruto: Number(mp.json.transaction_amount) || 0, neto: Number(mp.json.transaction_details.net_received_amount) || 0,
      envio: Math.abs(Number(mp.json.shipping_amount) || 0) };
  }
  const col = mlGet('/collections/' + id);
  const j = col.json && (col.json.collection || col.json);
  if (col.code === 200 && j && j.net_received_amount !== undefined) {
    return { bruto: Number(j.transaction_amount) || 0, neto: Number(j.net_received_amount) || 0,
      envio: Math.abs(Number(j.shipping_cost || j.shipping_amount) || 0) };
  }
  return null;
}

/**
 * Cargos   = costo fijo Flex (2.800) + lo que ML te descontó del cobro (si recibiste menos que Venta − Comisión).
 * Bonific. = lo que recibiste de más en el cobro + en Flex, la "Bonificación por envío" estimada:
 *   - venta bajo $19.990 (o no te toca pagar nada del envío): ML bonifica el valor completo del envío (ej: 2.990)
 *   - venta desde $19.990: la mitad del valor del envío − tu parte (6.180/2 − 2.781 = 309)
 * Si la bonificación no calza, escríbela a mano en la celda: queda como "Manual" y no se vuelve a tocar.
 */
function calcularCobro(d) {
  // lo que recibes (neto de Mercado Pago + envío pagado por el comprador) contra Venta − Comisión.
  // Normal: pack de $25.690: neto 17.305 + envío del comprador 3.021 − (25.690 − 3.455) = −1.909 → cargo $1.909
  // Flex: neto 11.473 (ya incluye los 2.990 del comprador) − (10.900 − 2.417) = 2.990 → bonificación $2.990
  const dif = d.neto + (d.pagoEnvio || 0) - d.base;
  let bonifEnvio = 0;
  if (d.flex && d.bruto) {
    const vend = d.vendedor || 0;
    const completo = vend === 0 || (d.venta && d.venta < UMBRAL_ENVIO_GRATIS);
    bonifEnvio = completo ? Math.max(0, d.bruto - (d.comprador || 0))
      : Math.max(0, Math.round(d.bruto / 2) - vend - (d.comprador || 0));
  }
  return {
    cargo: Math.round(Math.abs(d.flex) + (dif < 0 ? -dif : 0)),
    bonif: Math.round((dif > 0 ? dif : 0) + bonifEnvio)
  };
}

function serializarCobro(d) {
  return ['cobro', 'neto=' + d.neto, 'base=' + d.base, 'flex=' + d.flex, 'envio=' + (d.bruto || 0),
    'vendedor=' + (d.vendedor || 0), 'comprador=' + (d.comprador || 0), 'venta=' + (d.venta || 0),
    'pagoEnvio=' + (d.pagoEnvio || 0),
    'v=' + VERSION_COBRO, 't=' + Date.now()].join(' | ');
}

function parsearCobro(texto) {
  const t = String(texto || '');
  if (t.indexOf('cobro') !== 0) return null;
  const v = {};
  t.split(' | ').slice(1).forEach(p => { const kv = p.split('='); v[kv[0]] = Number(kv[1]) || 0; });
  return { neto: v.neto || 0, base: v.base || 0, flex: v.flex || 0, bruto: v.envio || 0,
    vendedor: v.vendedor || 0, comprador: v.comprador || 0, venta: v.venta || 0, t: v.t || 0,
    pagoEnvio: v.pagoEnvio || 0 };
}

/** Costos de un envío: valor total, parte que paga el vendedor y parte que paga el comprador. */
function mlCostosEnvio(sid, ctx) {
  const info = ctx.envios.get(String(sid)) || {};
  if (info.costos) return info.costos;
  const r = mlGet('/shipments/' + sid + '/costs', { 'x-format-new': 'true' });
  if (r.code !== 200 || !r.json) return null;
  const c = r.json;
  const vend = (c.senders && c.senders[0]) || {};
  let bruto = Number(c.gross_amount) || Number(c.list_cost) || Number(vend.list_cost) || 0;
  if (!bruto) bruto = info.valorLista || 0;
  if (!bruto) {
    // respaldo: el valor del envío también viene en el detalle del envío
    const s = mlGet('/shipments/' + sid, { 'x-format-new': 'true' });
    const j = s.json || {};
    bruto = Number((j.lead_time && j.lead_time.list_cost) || (j.shipping_option && j.shipping_option.list_cost) ||
      j.base_cost || (j.lead_time && j.lead_time.cost)) || 0;
  }
  const costos = {
    bruto: Math.abs(bruto),
    vendedor: Math.abs(Number(vend.cost) || 0),
    comprador: Math.abs(Number(c.receiver && c.receiver.cost) || 0)
  };
  info.costos = costos;
  ctx.envios.set(String(sid), info);
  return costos;
}

/** Reintenta el nombre de los clientes que quedaron con "—" (ventas de los últimos 30 días). */
function mlCompletarNombres(ctx, t0) {
  if (!props().getProperty('ML_REFRESH')) return;
  const limite = Date.now() - 30 * 864e5;
  const porOrden = new Map();
  for (const r of ctx.regs.values()) {
    if (r.plat !== PLAT_ML || (r.cliente && r.cliente !== SIN_NOMBRE) || estaCongelado(r.fecha)) continue;
    const m = String(r.id).match(/^ML-(\d+)-/);
    if (!m) continue;
    if (r.tipo === 'VENTA' && r.fecha.getTime() < limite) continue;
    if (!porOrden.has(m[1])) porOrden.set(m[1], []);
    porOrden.get(m[1]).push(r);
  }
  let consultas = 0;
  for (const [orden, filas] of porOrden) {
    if (consultas >= 40 || Date.now() - t0 > TIEMPO_MAX_MS) return;
    consultas++;
    const nombre = mlNombreFacturacion(orden);
    filas.forEach(r => { r.cliente = nombre || SIN_NOMBRE; });
  }
}

/** Nombre del comprador desde el pedido (si Mercado Libre lo entrega). */
function mlNombreComprador(b) {
  if (!b) return '';
  return [b.first_name, b.last_name].filter(Boolean).join(' ').trim();
}

/** Nombre desde los datos de facturación del pedido (respaldo si el pedido no trae el nombre). */
function mlNombreFacturacion(orderId) {
  const r = mlGet('/orders/' + orderId + '/billing_info', { 'x-version': '2' });
  if (r.code !== 200 || !r.json) return '';
  const j = r.json;
  const bi = (j.buyer && j.buyer.billing_info) || j.billing_info || {};
  let nombre = [bi.name, bi.last_name].filter(Boolean).join(' ').trim();
  if (!nombre && bi.additional_info) {
    const dato = t => (bi.additional_info.find(a => a.type === t) || {}).value || '';
    nombre = dato('BUSINESS_NAME') || [dato('FIRST_NAME'), dato('LAST_NAME')].filter(Boolean).join(' ');
  }
  return String(nombre || '').trim();
}

/** true si los cargos/bonificaciones los pone el script (false si los escribiste tú: Origen "Manual"). */
function esEnvioAutomatico(r) {
  return String(r.bonifOrigen || '') !== 'Manual';
}
// ==================================================================
//  MERCADO LIBRE: BOLETAS Y FACTURAS (nombres de archivo de Wasabil)
// ==================================================================
function mlRevisarFacturas(ctx, t0) {
  if (!props().getProperty('ML_REFRESH')) return;
  const limiteVenta = Date.now() - DIAS_REVISION_FACTURAS * 864e5;
  const limiteRoja = limiteVenta - 60 * 864e5; // las notas de crédito pueden llegar más tarde
  const porPedido = new Map();

  for (const r of ctx.regs.values()) {
    if (r.plat !== PLAT_ML || estaCongelado(r.fecha)) continue;
    const t = r.fecha.getTime();
    // ventas sin boleta, anuladas sin nota de crédito, o que esperan factura
    const esperaFactura = tieneSituacion(r, MARCA_FACTURA) && r.doc !== 'Factura';
    const pendiente = !r.folio
      ? (t >= limiteVenta && (r.doc === '' || r.doc === 'Sin factura'))
      : ((esAnulada(r) && r.doc !== DOC_NC && t >= limiteRoja) || (esperaFactura && t >= limiteRoja));
    if (!pendiente) continue;
    if (!porPedido.has(r.pedido)) porPedido.set(r.pedido, []);
    porPedido.get(r.pedido).push(r);
  }

  for (const [pedido, filas] of porPedido) {
    if (Date.now() - t0 > TIEMPO_MAX_MS) return;
    const res = mlGet('/packs/' + pedido + '/fiscal_documents');
    if (res.code === 0) continue; // error temporal: se reintenta en la próxima corrida
    let docs = [];
    if (res.code === 200 && res.json) {
      docs = res.json.fiscal_documents || [];
    } else if (res.code !== 404) {
      // p. ej. ventas Full en Chile, donde la API no permite leer este recurso
      filas.forEach(r => { if (r.tipo === 'VENTA' && !r.doc) r.doc = 'N/D (ver en ML)'; });
      continue;
    }

    const leidos = docs.map(d => parsearDoc(mlNombreDoc(pedido, d))).filter(Boolean);
    leidos.sort((a, b) => (b.pedido === pedido) - (a.pedido === pedido)); // los del mismo pedido primero
    const factura = leidos.find(d => d.tipo === '33' || d.tipo === '34');
    const boleta = leidos.find(d => d.tipo === '39' || d.tipo === '41');
    const nc = leidos.find(d => d.tipo === '61');
    const venta = factura || boleta; // si hay factura, manda la factura

    filas.forEach(r => {
      if (factura && boleta) {
        // se cambió la boleta por factura: la boleta queda como anulada (con su nota de crédito si existe)
        r.folio = factura.folio;
        r.doc = TIPOS_DTE[factura.tipo];
        if (!r.boletaAnulada) r.boletaAnulada = TIPOS_DTE[boleta.tipo] + ' ' + boleta.folio + (nc ? ' (NC ' + nc.folio + ')' : '');
        return;
      }
      if (!r.folio) {
        if (venta) { r.folio = venta.folio; r.doc = TIPOS_DTE[venta.tipo]; }
        else if (docs.length && !leidos.length) r.doc = 'Adjunta (sin folio)';
        else r.doc = 'Sin factura';
      }
      if (nc && esAnulada(r) && r.doc !== DOC_NC) {
        // devolución con nota de crédito: la NC queda como documento y la boleta/factura como anulada
        if (r.folio && !r.boletaAnulada) r.boletaAnulada = (r.doc || 'Boleta') + ' ' + r.folio;
        r.doc = DOC_NC;
        r.folio = nc.folio;
      }
    });
  }
}

/** Obtiene el nombre del archivo; si la lista no lo trae, lo lee del encabezado de descarga. */
function mlNombreDoc(pedido, d) {
  if (typeof d === 'string') d = { id: d };
  const nombre = d.filename || d.file_name || d.name || '';
  if (nombre || !d.id) return String(nombre);
  const r = mlGet('/packs/' + pedido + '/fiscal_documents/' + d.id);
  if (!r.res) return '';
  const h = r.res.getHeaders();
  const cd = h['Content-Disposition'] || h['content-disposition'] || '';
  const m = String(cd).match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  return m ? decodeURIComponent(m[1]) : '';
}

/**
 * Formato de Wasabil: [pack_]<pedido>_<folio>_<tipo DTE>_<código>.pdf|xml
 * Ej: pack_2000015447866573_29587_39_20261000205737.pdf → folio 29587, Boleta
 */
function parsearDoc(nombre) {
  const m = String(nombre || '').match(/(\d{6,})_(\d+)_(\d{2})_\d+/);
  if (!m || !TIPOS_DTE[m[3]]) return null;
  return { pedido: m[1], folio: m[2], tipo: m[3] };
}

// ==================================================================
//  WOOCOMMERCE
// ==================================================================
function wcConfigurar() {
  const p = props();
  const ui = SpreadsheetApp.getUi();
  const url = pedir('WooCommerce (1/4)', 'Dirección de tu tienda (ej: https://mitienda.cl):', p.getProperty('WC_URL'));
  if (url === null) return;
  const key = pedir('WooCommerce (2/4)', 'Consumer key (empieza con ck_):', p.getProperty('WC_KEY'), true);
  if (key === null) return;
  const secret = pedir('WooCommerce (3/4)', 'Consumer secret (empieza con cs_):', p.getProperty('WC_SECRET'), true);
  if (secret === null) return;
  p.setProperties({ WC_URL: url.replace(/\/+$/, ''), WC_KEY: key, WC_SECRET: secret });
  if (!wcPedirTasas()) return;
  const res = UrlFetchApp.fetch(wcUrl({ per_page: 1 }), { muteHttpExceptions: true });
  ui.alert(res.getResponseCode() === 200
    ? 'Conexión con WooCommerce OK ✅'
    : 'WooCommerce respondió ' + res.getResponseCode() + '. Revisa la dirección y las claves.\n\n' +
      res.getContentText().slice(0, 300));
}

/** Comisiones por medio de pago. Transferencia directa siempre es 0%. */
function wcPedirTasas() {
  const p = props();
  const flow = pedir('Comisiones WooCommerce (1/4)', 'Flow: comisión en % SIN IVA (ej: 3):', p.getProperty('WC_PCT_FLOW') || '3');
  if (flow === null) return false;
  const iva = pedir('Comisiones WooCommerce (2/4)', '¿Sumar IVA (19%) a la comisión de Flow? Escribe si o no:',
    p.getProperty('WC_FLOW_IVA') === '0' ? 'no' : 'si');
  if (iva === null) return false;
  const mp = pedir('Comisiones WooCommerce (3/4)',
    'Mercado Pago: se lee la comisión real de cada pago. Este % se usa solo si no se puede leer (ej: 3.8):',
    p.getProperty('WC_PCT_MP') || '3.8');
  if (mp === null) return false;
  const otro = pedir('Comisiones WooCommerce (4/4)', 'Otros medios de pago, en % (0 si no aplica):', p.getProperty('WC_PCT_OTRO') || '0');
  if (otro === null) return false;
  const n = t => String(Math.abs(Number(String(t).replace(',', '.'))) || 0);
  p.setProperties({ WC_PCT_FLOW: n(flow), WC_PCT_MP: n(mp), WC_PCT_OTRO: n(otro),
    WC_FLOW_IVA: /^n/i.test(String(iva).trim()) ? '0' : '1' });
  return true;
}

function configurarComisionesWoo() {
  if (wcPedirTasas()) SpreadsheetApp.getUi().alert('Listo. Se aplican desde la próxima sincronización.');
}

function wcTasas() {
  const p = props();
  return {
    flow: Number(p.getProperty('WC_PCT_FLOW') || 3),
    flowIva: p.getProperty('WC_FLOW_IVA') !== '0', // por defecto 3% + IVA
    mp: Number(p.getProperty('WC_PCT_MP') || 3.8),
    otro: Number(p.getProperty('WC_PCT_OTRO') || p.getProperty('WC_COMISION_PCT') || 0)
  };
}

function wcUrl(params) {
  const p = props();
  const base = (p.getProperty('WC_URL') || '').replace(/\/+$/, '');
  const q = Object.assign({}, params, {
    consumer_key: p.getProperty('WC_KEY'), consumer_secret: p.getProperty('WC_SECRET')
  });
  return base + '/wp-json/wc/v3/orders?' +
    Object.keys(q).map(k => k + '=' + encodeURIComponent(q[k])).join('&');
}

/**
 * Lee los pedidos modificados desde la última sincronización, en páginas de 100.
 * Si se acaba el tiempo, guarda en qué página quedó y la próxima vez sigue desde ahí.
 * Devuelve true si quedó al día.
 */
function wcSincronizar(ctx, t0) {
  const p = props();
  if (!p.getProperty('WC_URL') || !p.getProperty('WC_KEY')) return true;
  const tasas = wcTasas();
  let cur = null;
  try { cur = JSON.parse(p.getProperty('WC_CURSOR') || 'null'); } catch (e) { cur = null; }
  if (!cur || !cur.desde) {
    let desde = new Date(p.getProperty('WC_ULTIMA') || fechaInicio().toISOString());
    desde = new Date(desde.getTime() - 10 * 60 * 1000);
    cur = { desde: desde.toISOString(), pagina: 1, inicio: new Date().toISOString() };
  }
  let leidos = 0, conPlugin = false;

  while (true) {
    if (Date.now() - t0 > TIEMPO_MAX_MS) {
      ctx.prop.WC_CURSOR = JSON.stringify(cur); // se sigue desde aquí la próxima vez
      return false;
    }
    const res = UrlFetchApp.fetch(wcUrl({
      per_page: 100, page: cur.pagina, orderby: 'date', order: 'asc', dates_are_gmt: 'true',
      modified_after: Utilities.formatDate(new Date(cur.desde), 'GMT', "yyyy-MM-dd'T'HH:mm:ss")
    }), { muteHttpExceptions: true, headers: { accept: 'application/json' } });
    if (res.getResponseCode() !== 200) {
      throw new Error('respondió ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
    }
    const lista = JSON.parse(res.getContentText());
    lista.forEach(o => {
      leidos++;
      if (Object.prototype.hasOwnProperty.call(o, 'kodkulla_documentos')) conPlugin = true;
      wcProcesarOrden(o, ctx, tasas);
    });
    if (lista.length < 100) break;
    cur.pagina++;
  }
  ctx.prop.WC_ULTIMA = cur.inicio; // se guarda después de escribir la hoja
  ctx.prop.WC_CURSOR = null;
  // ¿La tienda entrega los folios? (plugin Kodkulla Facturas 4.5 o superior)
  if (leidos) ctx.prop.WC_FOLIOS = conPlugin ? 'si' : 'no';
  return true;
}

function wcProcesarOrden(o, ctx, tasas) {
  const st = o.status;
  const items = o.line_items || [];
  const ids = items.map(li => 'WC-' + o.id + '-' + li.id);
  const yaExiste = ids.some(id => ctx.regs.has(id));
  const pagado = !!o.date_paid || ['processing', 'completed', 'refunded'].indexOf(st) >= 0;
  const noCuenta = ['pending', 'failed', 'checkout-draft', 'on-hold', 'trash'].indexOf(st) >= 0;
  if (!yaExiste && (!pagado || noCuenta)) return;

  const fecha = o.date_created_gmt ? new Date(o.date_created_gmt + 'Z') : new Date(o.date_created);
  if (estaCongelado(fecha)) return; // mes congelado: no se toca
  if (!yaExiste && fecha < fechaInicio()) return;
  const nuevas = new Set(ids.filter(id => !ctx.regs.has(id))); // filas que aún no estaban en la hoja
  const modo = (o.shipping_lines && o.shipping_lines[0] && o.shipping_lines[0].method_title) || '';
  const estados = {
    processing: 'En proceso', completed: 'Completado', refunded: ESTADO_ANULADA,
    cancelled: ESTADO_ANULADA, 'on-hold': 'En espera'
  };
  const parcial = st !== 'refunded' && (o.refunds || []).length > 0;
  const pago = wcComisionPedido(o, tasas);
  // Envío que pagó el cliente (con IVA). Va en el primer producto del pedido, como la comisión del envío.
  const envioCliente = Math.round(Math.abs(Number(o.shipping_total) || 0) + Math.abs(Number(o.shipping_tax) || 0));
  const totalLineas = items.reduce((s, li) => s + Math.abs(Number(li.total) || 0) + Math.abs(Number(li.total_tax) || 0), 0);
  let repartido = 0;

  items.forEach((li, i) => {
    const id = ids[i];
    const prev = ctx.regs.get(id);
    const cant = Math.abs(Number(li.quantity) || 0);
    const venta = Math.abs(Number(li.total) || 0) + Math.abs(Number(li.total_tax) || 0);
    const r = prev || {
      plat: PLAT_WC, tipo: 'VENTA', id: id, doc: '', folio: '', situacion: '', notas: '', costoU: '', cargoEnvio: ''
    };
    r.fecha = fecha;
    r.pedido = String(o.number || o.id);
    r.producto = li.name || '';
    const bi = o.billing || {};
    r.cliente = [bi.first_name, bi.last_name].filter(Boolean).join(' ').trim() || bi.company || SIN_NOMBRE;
    // SKU (el mismo que en Mercado Libre); si el producto no tiene SKU en WooCommerce, su ID
    r.llave = String(li.sku || '').trim() || String(li.variation_id || li.product_id || '');
    r.cant = cant;
    r.precio = cant ? venta / cant : 0;
    r.venta = venta;
    // la comisión del pedido se reparte entre sus productos según su valor
    const parte = i === items.length - 1 ? pago.comision - repartido
      : Math.round(pago.comision * (totalLineas ? venta / totalLineas : (i === 0 ? 1 : 0)));
    repartido += parte;
    r.comision = Math.max(0, parte);
    r.envioCobrado = i === 0 ? envioCliente : 0;
    r.medio = pago.medio;
    r.modo = modo;
    r.estado = parcial ? 'Reembolso parcial' : (estados[st] || st);
    ctx.regs.set(id, r);
  });

  if (st === 'cancelled' || st === 'refunded') {
    const motivo = ((o.refunds || []).map(rf => rf.reason).filter(Boolean).join(' · ')) ||
      (st === 'cancelled' ? 'Pedido cancelado' : 'Reembolso total');
    ids.forEach(id => {
      const r = ctx.regs.get(id);
      if (!esFecha(r.anulFecha)) r.anulFecha = wcFechaReembolso(o, ctx); // fecha real del reembolso (como en ML)
      r.anulMotivo = motivo;
    });
  }

  // Boleta, factura y nota de crédito: las entrega el plugin Kodkulla Facturas de la tienda
  const docs = wcAplicarDocumentos(o, ids, ctx, nuevas);

  // Reembolso parcial: se descuenta del primer producto. Situación = REEMBOLSO PARCIAL (si no elegiste otra)
  // y el monto, el motivo y la nota de crédito quedan en "Detalle anulación / reembolso" (Notas no se toca).
  ids.forEach(id => {
    const r = ctx.regs.get(id);
    if (r && !parcial && r.situacion === SIT_PARCIAL) r.situacion = ''; // ya no tiene reembolsos
  });
  if (parcial && ids.length) {
    const total = o.refunds.reduce((sum, rf) => sum + Math.abs(Number(rf.total) || 0), 0);
    const base = ctx.regs.get(ids[0]);
    base.venta = Math.max(0, num(base.venta) - total);
    const motivos = o.refunds.map(rf => String(rf.reason || '').trim()).filter(Boolean);
    const ncs = docs.ncParcial.filter(n => n.folio).map(n => 'NC ' + n.folio);
    base.anulMotivo = ['Reembolso parcial $' + Math.round(total)].concat(motivos, ncs).join(' · ');
    if (!esFecha(base.anulFecha)) base.anulFecha = wcFechaReembolso(o, ctx);
    if (!String(base.situacion || '').trim()) base.situacion = SIT_PARCIAL;
  }
}

/**
 * Fecha real del reembolso de un pedido (la del último reembolso; como en ML, que entrega la fecha de la
 * cancelación). Si no hay reembolsos o no se puede leer, la fecha de modificación del pedido.
 * Se consulta una sola vez por pedido y solo cuando hace falta (la fecha queda guardada en la hoja).
 */
function wcFechaReembolso(o, ctx) {
  const porDefecto = o.date_modified_gmt ? new Date(o.date_modified_gmt + 'Z') : new Date();
  if (!(o.refunds || []).length) return porDefecto;
  ctx.fechasReembolso = ctx.fechasReembolso || {};
  if (!(o.id in ctx.fechasReembolso)) {
    let fecha = porDefecto;
    try {
      const t = wcApi_('orders/' + o.id + '/refunds', { per_page: 50 })
        .map(rf => (rf.date_created_gmt ? Date.parse(rf.date_created_gmt + 'Z') : NaN)).filter(x => !isNaN(x));
      if (t.length) fecha = new Date(Math.max.apply(null, t));
    } catch (e) { /* se usa la fecha de modificación */ }
    ctx.fechasReembolso[o.id] = fecha;
  }
  return ctx.fechasReembolso[o.id];
}

/**
 * Documentos del pedido según Kodkulla Facturas (campo "kodkulla_documentos" de la API de pedidos),
 * del más antiguo al más reciente. Lista vacía si la tienda no los entrega.
 */
function wcLeerDocumentos(o) {
  const lista = Array.isArray(o.kodkulla_documentos) ? o.kodkulla_documentos : [];
  return lista.map(d => {
    const clase = String(d.tipo || '');
    const dte = String(d.tipo_dte || '');
    const ref = d.referencia || null;
    return {
      id: Number(d.id) || 0, clase: clase, dte: dte,
      folio: String(d.folio == null ? '' : d.folio).trim(),
      etiqueta: clase === 'nota_credito' ? DOC_NC : (TIPOS_DTE[dte] || String(d.etiqueta || '')),
      ref: ref ? { clase: String(ref.tipo || ''), folio: String(ref.folio == null ? '' : ref.folio).trim() } : null,
      reembolso: Number(d.reembolso_id) || 0
    };
  }).filter(d => ['factura', 'boleta', 'nota_credito'].indexOf(d.clase) >= 0)
    .sort((a, b) => a.id - b.id);
}

/**
 * Llena Documento, Folio y Boleta/Factura anulada con lo que tiene la tienda (misma lógica que en ML):
 *  - boleta cambiada por factura → Documento Factura, su folio, y la boleta (con su NC) como anulada;
 *  - pedido cancelado o reembolsado con nota de crédito → Documento "Nota de crédito", folio de la NC,
 *    y el documento que anula en Boleta/Factura anulada;
 *  - si el pedido no tiene documentos en la tienda, no se toca lo que escribiste a mano.
 * Si el cliente pidió factura en el checkout, el pedido nuevo llega con Situación = CLIENTE QUIERE FACTURA.
 * Devuelve las notas de crédito de un reembolso parcial (para el detalle del reembolso).
 */
function wcAplicarDocumentos(o, ids, ctx, nuevas) {
  const fact = o.kodkulla_facturacion || {};
  if (fact.solicitado === 'factura') {
    ids.forEach(id => {
      const r = ctx.regs.get(id);
      if (r && nuevas.has(id) && !String(r.situacion || '').trim()) r.situacion = MARCA_FACTURA;
    });
  }

  const docs = wcLeerDocumentos(o);
  if (!docs.length) return { ncParcial: [] };
  const ultimo = clase => docs.filter(d => d.clase === clase).pop() || null;
  const factura = ultimo('factura'), boleta = ultimo('boleta');
  const ncs = docs.filter(d => d.clase === 'nota_credito');
  const nc = ncs.length ? ncs[ncs.length - 1] : null;
  const venta = factura || boleta; // si hay factura, manda la factura
  const texto = d => (d ? (d.etiqueta + (d.folio ? ' ' + d.folio : '')) : '');
  const apunta = (n, d) => !!(n && d && n.ref && n.ref.folio && n.ref.folio === d.folio && n.ref.clase === d.clase);
  const anulada = o.status === 'cancelled' || o.status === 'refunded';

  let anuladoTxt = '';
  if (anulada && nc) {
    // el documento que anula la NC (si la NC no lo indica, la boleta/factura del pedido)
    const anul = docs.find(d => d.clase !== 'nota_credito' && apunta(nc, d)) || venta;
    anuladoTxt = texto(anul);
  } else if (factura && boleta) {
    const ncBoleta = ncs.find(n => apunta(n, boleta));
    anuladoTxt = texto(boleta) + (ncBoleta && ncBoleta.folio ? ' (NC ' + ncBoleta.folio + ')' : '');
  }

  ids.forEach(id => {
    const r = ctx.regs.get(id);
    if (!r) return;
    if (anulada && nc) {
      r.doc = DOC_NC;
      r.folio = nc.folio;
      r.boletaAnulada = anuladoTxt;
    } else if (venta) {
      r.doc = venta.etiqueta;
      r.folio = venta.folio;
      if (anuladoTxt) r.boletaAnulada = anuladoTxt;
    } else if (nc) {
      r.doc = DOC_NC;
      r.folio = nc.folio;
    }
  });

  // NC de un reembolso parcial: la ligada a un reembolso o la que apunta a la boleta/factura vigente
  const ncParcial = anulada ? [] : ncs.filter(n => n.reembolso || (venta && apunta(n, venta)));
  return { ncParcial: ncParcial };
}

/**
 * Menú: vuelve a leer los pedidos de WooCommerce desde la fecha de inicio para completar Documento y Folio
 * de los que ya estaban en la hoja. Los pedidos nuevos, y los que cambian (por ejemplo, cuando adjuntas
 * o emites una boleta), llegan solos con cada sincronización.
 */
function wcTraerDocumentos() {
  const ui = SpreadsheetApp.getUi();
  if (!props().getProperty('WC_URL') || !props().getProperty('WC_KEY')) {
    ui.alert('Primero usa "3. Configurar WooCommerce".');
    return;
  }
  const r = ui.alert('Traer boletas y facturas de WooCommerce',
    'Se volverán a leer los pedidos de WooCommerce desde la fecha de inicio para completar Documento, Folio y ' +
    'Boleta/Factura anulada con lo que tiene el plugin Kodkulla Facturas de la tienda.\n\n' +
    'En los pedidos que no tienen documentos en la tienda, se mantiene lo que escribiste a mano.\n\n¿Continuar?',
    ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  const p = props();
  p.deleteProperty('WC_ULTIMA');
  p.deleteProperty('WC_CURSOR');
  sincronizarWoo();
  if (p.getProperty('WC_FOLIOS') === 'no') {
    ui.alert('La tienda todavía no entrega los folios. Actualiza el plugin Kodkulla Facturas a la versión 4.5 o superior ' +
      'y vuelve a usar esta opción.');
  }
}

/**
 * Comisión del pedido según el medio de pago:
 * - Mercado Pago: comisión real del pago (monto − lo que recibes). Si no se puede leer, usa el %.
 * - Flow: % promedio configurado. - Transferencia directa: 0. - Otros: % configurado.
 */
function wcComisionPedido(o, tasas) {
  const metodo = String(o.payment_method || '').toLowerCase();
  const titulo = String(o.payment_method_title || '');
  const t = titulo.toLowerCase();
  const total = Math.abs(Number(o.total) || 0);
  if (metodo.indexOf('mercado') >= 0 || metodo.indexOf('mercadopago') >= 0 || t.indexOf('mercado pago') >= 0) {
    for (const id of wcIdsPagoMP(o)) {
      const pg = mlLeerPagoMP(id);
      if (pg) return { medio: 'Mercado Pago', comision: Math.round(Math.max(0, pg.bruto - pg.neto)) };
    }
    return { medio: 'Mercado Pago (estimado ' + tasas.mp + '%)', comision: Math.round(total * tasas.mp / 100) };
  }
  if (metodo.indexOf('flow') >= 0 || t.indexOf('flow') >= 0) {
    // Flow: % + IVA (3% + 19% de IVA = 3,57% del total)
    const efectivo = tasas.flow * (tasas.flowIva ? 1.19 : 1);
    return { medio: 'Flow (' + tasas.flow + '%' + (tasas.flowIva ? ' + IVA' : '') + ')',
      comision: Math.round(total * efectivo / 100) };
  }
  if (metodo === 'bacs' || t.indexOf('transferencia') >= 0) return { medio: 'Transferencia', comision: 0 };
  if (!metodo && !titulo) return { medio: '', comision: 0 };
  return { medio: titulo || metodo, comision: Math.round(total * tasas.otro / 100) };
}

/** IDs del pago de Mercado Pago guardados por el plugin en el pedido. */
function wcIdsPagoMP(o) {
  const ids = [];
  const agregar = v => String(v || '').split(/[\s,;]+/).forEach(x => { if (/^\d{6,}$/.test(x) && ids.indexOf(x) < 0) ids.push(x); });
  agregar(o.transaction_id);
  (o.meta_data || []).forEach(m => {
    if (/mercado.?pago|payment.?id/i.test(String(m.key))) agregar(typeof m.value === 'object' ? JSON.stringify(m.value) : m.value);
  });
  return ids.slice(0, 3);
}

// ==================================================================
//  DEVOLUCIONES Y CANCELACIONES
// ==================================================================
/** true si la Situación dice CANCELACIÓN / DEVOLUCIÓN (o una marca antigua). */
function esMarcaAnulada(texto) {
  const t = String(texto || '').toUpperCase();
  return [MARCA_ANULADA, MARCA_CAN, MARCA_DEV].some(m => t.indexOf(m.toUpperCase()) >= 0);
}

/** true si la Situación de la fila incluye esa marca. */
function tieneSituacion(r, marca) {
  return String(r.situacion || '').toUpperCase().indexOf(String(marca).toUpperCase()) >= 0;
}

/** 'ANULADA' (cancelada o devuelta) o '' según la Situación que elegiste o el estado del pedido. */
function tipoAnulacion(r) {
  if (esMarcaAnulada(r.situacion)) return 'ANULADA';
  return esAnulacionDeAPI(r) ? 'ANULADA' : '';
}

function esAnulada(r) { return tipoAnulacion(r) !== ''; }

/** true si la anulación la informó ML/Woo (no solo una marca a mano en Situación). */
function esAnulacionDeAPI(r) {
  return [ESTADO_ANULADA, 'Cancelado', 'Devuelto', 'Reembolsado'].indexOf(String(r.estado || '')) >= 0;
}

/** Pedido de Woo con reembolso parcial (sigue vigente; el detalle queda en la columna de reembolso). */
function esReembolsoParcial(r) { return String(r.estado || '') === 'Reembolso parcial'; }

/**
 * Separa el texto de la antigua columna Notas (v4 y anteriores):
 * - las marcas (CANCELACIÓN / DEVOLUCIÓN, CLIENTE QUIERE FACTURA, CAMBIO DE PRODUCTO) van a Situación;
 * - lo que escribía el script ("Reembolso parcial $5980", "NC 901") va al detalle del reembolso;
 * - todo lo demás queda en Notas, tal cual.
 */
function separarNotas(texto) {
  const marcas = [[MARCA_ANULADA, MARCA_ANULADA], [MARCA_CAN, MARCA_ANULADA], [MARCA_DEV, MARCA_ANULADA],
    [MARCA_CAMBIO, MARCA_CAMBIO], [MARCA_FACTURA, MARCA_FACTURA]];
  const sit = [], notas = [], detalle = [];
  String(texto || '').split(/\s+·\s+/).map(p => p.trim()).filter(Boolean).forEach(p => {
    const u = p.toUpperCase();
    const m = marcas.find(x => u.indexOf(x[0].toUpperCase()) === 0);
    if (m) {
      if (sit.indexOf(m[1]) < 0) sit.push(m[1]);
      const resto = p.slice(m[0].length).replace(/^[\s:·,\-–—]+/, '').trim();
      if (resto) notas.push(resto);
    } else if (/^reembolso parcial \$\s?[\d.,]+$/i.test(p) || /^NC \d+$/i.test(p)) {
      detalle.push(p);
    } else {
      notas.push(p);
    }
  });
  const orden = [MARCA_ANULADA, MARCA_CAMBIO, MARCA_FACTURA];
  sit.sort((x, y) => orden.indexOf(x) - orden.indexOf(y));
  return { situacion: sit.join(' · '), notas: notas.join(' · '), detalle: detalle.join(' · ') };
}

/**
 * Una venta cancelada o devuelta se queda en una sola fila, en rojo, con sus montos a la vista
 * pero con Costo total y Ganancia en 0 (no suma a la ganancia del mes).
 * Si la cancelación la informó ML/Woo, Situación queda en CANCELACIÓN / DEVOLUCIÓN.
 * También limpia las filas rojas duplicadas de versiones anteriores.
 */
function aplicarAnulaciones(registros) {
  const porId = new Map(registros.map(r => [r.id, r]));
  const salida = [];
  registros.forEach(r => {
    const m = String(r.id).match(/^(.*)-(DEV|CAN|REF)$/);
    if (m) {
      // fila roja antigua: se elimina y su marca pasa a la venta original
      const base = porId.get(m[1]);
      if (base && !esAnulada(base) && m[2] !== 'REF') base.situacion = MARCA_ANULADA;
      return;
    }
    salida.push(r);
  });
  salida.forEach(r => {
    // marcas antiguas ("CLIENTE CANCELÓ", "CLIENTE DEVOLUCIÓN") → la actual
    const sit = String(r.situacion || '');
    const antigua = [MARCA_CAN, MARCA_DEV].find(m => sit.toUpperCase().indexOf(m) >= 0);
    if (antigua) r.situacion = sit.replace(new RegExp(antigua, 'i'), MARCA_ANULADA);
    const tipo = tipoAnulacion(r);
    r.tipo = tipo || 'VENTA';
    if (tipo) {
      // fecha y motivo: los entrega ML/Woo; si la marcaste tú, queda la fecha en que la marcaste
      if (!esAnulacionDeAPI(r)) {
        if (!esFecha(r.anulFecha)) r.anulFecha = new Date();
        if (!r.anulMotivo) r.anulMotivo = MOTIVO_MANUAL;
      } else {
        if (r.anulMotivo === MOTIVO_MANUAL) {
          r.anulFecha = ''; // la informó ML/Woo: se completa con el dato real en la próxima sincronización
          r.anulMotivo = '';
        }
        if (!esMarcaAnulada(r.situacion)) r.situacion = MARCA_ANULADA;
        r.estado = ESTADO_ANULADA;
      }
      r.anulMotivo = traducirMotivo(r.anulMotivo);
    } else if (!esReembolsoParcial(r)) {
      r.anulFecha = '';
      r.anulMotivo = '';
    }
  });
  registros.length = 0;
  salida.forEach(r => registros.push(r));
}

// ==================================================================
//  COSTOS
// ==================================================================
function leerHistorial() {
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_COSTOS);
  const mapa = {};
  if (!sh || sh.getLastRow() < 2) return mapa;
  sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach(f => {
    const plat = String(f[0]).trim(), llave = String(f[1]).trim();
    if (!plat || !llave || f[3] === '' || isNaN(Number(f[3]))) return;
    const t = esFecha(f[4]) ? f[4].getTime() : 0; // sin fecha = aplica siempre
    const k = plat + '|' + llave;
    (mapa[k] = mapa[k] || []).push({ t: t, costo: Math.abs(Number(f[3])) });
  });
  Object.keys(mapa).forEach(k => mapa[k].sort((a, b) => a.t - b.t));
  return mapa;
}

function buscarCosto(mapa, plat, llave, fecha) {
  const lista = mapa[plat + '|' + String(llave).trim()];
  if (!lista || !lista.length) return '';
  const t = esFecha(fecha) ? fecha.getTime() : 0;
  let costo = lista[0].costo; // si la venta es anterior a todo el historial, usa el primer costo
  for (const e of lista) { if (e.t <= t) costo = e.costo; else break; }
  return costo;
}

function aplicarCostos(registros, mapa) {
  registros.forEach(r => {
    if (estaCongelado(r.fecha)) return; // mes congelado: se queda con el costo que tenía
    r.costoU = r.llave ? buscarCosto(mapa, r.plat, r.llave, r.fecha) : '';
  });
}

/** Agrega al Historial cada producto vendido que todavía no esté, con el costo vacío. */
function agregarSkusNuevos(registros) {
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_COSTOS);
  if (!sh) return;
  const ultima = sh.getLastRow();
  const existentes = new Set();
  if (ultima >= 2) {
    sh.getRange(2, 1, ultima - 1, 2).getValues()
      .forEach(f => existentes.add(String(f[0]).trim() + '|' + String(f[1]).trim()));
  }
  const nuevas = [];
  registros.forEach(r => {
    const llave = String(r.llave || '').trim();
    if (r.tipo !== 'VENTA' || !llave) return;
    const k = r.plat + '|' + llave;
    if (existentes.has(k)) return;
    existentes.add(k);
    nuevas.push([r.plat, llave, r.producto, '', '']);
  });
  if (!nuevas.length) return;
  const inicio = Math.max(ultima, 1) + 1;
  sh.getRange(inicio, 2, nuevas.length, 1).setNumberFormat('@');
  sh.getRange(inicio, 1, nuevas.length, 5).setValues(nuevas);
  pintarHistorial();
}

/**
 * Da formato al Historial (se llama cada vez que cambia):
 * - Estado de cada fila: Vigente (el costo que se usa hoy), Anterior (solo ventas antiguas, en gris),
 *   Falta costo (fila en rojo) o "Desde dd/mm/aaaa" si la fecha todavía no llega.
 * - Plataforma con su color, filas alternadas por producto, costo en verde y línea entre plataformas.
 * - "Vigente desde" vacío se muestra como "Todas las ventas".
 */
function pintarHistorial() {
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_COSTOS);
  if (!sh || sh.getLastRow() < 2) return;
  const n = sh.getLastRow() - 1;
  const vals = sh.getRange(2, 1, n, HIST_COLS).getValues();
  const hoy = inicioDia(new Date()).getTime();
  const tz = zona();
  const tieneCosto = v => v !== '' && v !== null && !isNaN(Number(v));
  const tDe = f => (esFecha(f[HC.DESDE - 1]) ? f[HC.DESDE - 1].getTime() : 0);
  const fmt = t => Utilities.formatDate(new Date(t), tz, 'dd/MM/yyyy');

  // Estado por producto (misma regla que buscarCosto: gana la última fila con fecha <= hoy)
  const estado = vals.map(() => '');
  const grupos = {};
  vals.forEach((f, i) => {
    const llave = String(f[HC.LLAVE - 1]).trim();
    if (!llave) return;
    const k = String(f[HC.PLAT - 1]).trim() + '|' + llave;
    (grupos[k] = grupos[k] || []).push(i);
  });
  Object.keys(grupos).forEach(k => {
    const idx = grupos[k];
    const con = idx.filter(i => tieneCosto(vals[i][HC.COSTO - 1])).sort((a, b) => tDe(vals[a]) - tDe(vals[b]));
    idx.forEach(i => { if (!tieneCosto(vals[i][HC.COSTO - 1])) estado[i] = con.length ? 'Vacía (no se usa)' : 'Falta costo'; });
    if (!con.length) return;
    let vig = 0;
    con.forEach((i, j) => { if (tDe(vals[i]) <= hoy) vig = j; });
    con.forEach((i, j) => {
      if (j === vig) { estado[i] = 'Vigente'; return; }
      if (j > vig) { estado[i] = 'Desde ' + fmt(tDe(vals[i])); return; }
      const sig = tDe(vals[con[j + 1]]);
      estado[i] = sig > tDe(vals[i]) ? 'Anterior · hasta ' + fmt(sig - 864e5) : 'Anterior (reemplazado)';
    });
  });

  const fondos = [], colores = [], pesos = [], estilos = [], desde = [];
  let banda = 0, antes = null, platAntes = null;
  const cortes = [];
  vals.forEach((f, i) => {
    const plat = String(f[HC.PLAT - 1]).trim();
    const k = plat + '|' + String(f[HC.LLAVE - 1]).trim();
    if (plat !== platAntes) { if (i > 0) cortes.push(i + 2); banda = 0; platAntes = plat; antes = k; }
    else if (k !== antes) { banda++; antes = k; }
    const z = banda % 2;
    const st = estado[i];
    const fila = Array(HIST_COLS).fill(HIST_COLOR.fondo[z]);
    const color = Array(HIST_COLS).fill('#202124');
    const peso = Array(HIST_COLS).fill('normal');
    const estilo = Array(HIST_COLS).fill('normal');
    fila[HC.COSTO - 1] = HIST_COLOR.costo[z];
    color[HC.FECHA - 1] = HIST_COLOR.gris;
    peso[HC.LLAVE - 1] = 'bold';
    const origen = String(f[HC.ORIGEN - 1]);
    color[HC.ORIGEN - 1] = origen.indexOf('PMP') === 0 || origen.indexOf('Costo pack') === 0 ? HIST_COLOR.vigente
      : (origen.indexOf(ORIGEN_MANO) === 0 ? HIST_COLOR.mano : HIST_COLOR.directas);
    if (st === 'Falta costo') {
      for (let c = 1; c < HIST_COLS; c++) { fila[c] = HIST_COLOR.rojo; color[c] = HIST_COLOR.rojoTxt; }
      peso[HC.ESTADO - 1] = 'bold';
    } else if (st.indexOf('Anterior') === 0 || st.indexOf('Vacía') === 0) {
      for (let c = 1; c < HIST_COLS; c++) { fila[c] = HIST_COLOR.anterior; color[c] = HIST_COLOR.anteriorTxt; estilo[c] = 'italic'; }
      peso[HC.LLAVE - 1] = 'normal';
    } else if (st === 'Vigente') {
      peso[HC.COSTO - 1] = 'bold';
      peso[HC.ESTADO - 1] = 'bold';
      color[HC.ESTADO - 1] = HIST_COLOR.vigente;
    } else if (st) {
      color[HC.ESTADO - 1] = HIST_COLOR.programado;
    }
    // Plataforma: siempre con su color
    fila[HC.PLAT - 1] = COLOR_PLATAFORMA[plat] || '#ffffff';
    color[HC.PLAT - 1] = '#202124';
    peso[HC.PLAT - 1] = 'bold';
    estilo[HC.PLAT - 1] = 'normal';
    // "Vigente desde" vacío → "Todas las ventas"
    let d = f[HC.DESDE - 1];
    if (String(f[HC.LLAVE - 1]).trim() && !esFecha(d)) d = VIGENTE_TODAS;
    if (d === VIGENTE_TODAS && st === 'Vigente') estilo[HC.DESDE - 1] = 'italic';
    desde.push([d]);
    fondos.push(fila); colores.push(color); pesos.push(peso); estilos.push(estilo);
  });

  const rango = sh.getRange(2, 1, n, HIST_COLS);
  rango.setBackgrounds(fondos).setFontColors(colores).setFontWeights(pesos).setFontStyles(estilos);
  sh.getRange(2, HC.ESTADO, n, 1).setValues(estado.map(x => [x]));
  if (desde.some((x, i) => x[0] !== vals[i][HC.DESDE - 1])) sh.getRange(2, HC.DESDE, n, 1).setValues(desde);

  // Divisiones: líneas suaves entre columnas, marcadas entre grupos y entre plataformas
  const BS = SpreadsheetApp.BorderStyle;
  const max = Math.min(sh.getMaxRows(), n + 101); // las filas usadas y un margen (no toda la hoja)
  sh.getRange(1, 1, max, HIST_COLS).setBorder(false, false, false, false, false, false);
  sh.getRange(1, 1, n + 1, HIST_COLS).setBorder(null, null, true, null, true, null, HIST_COLOR.bordeSuave, BS.SOLID);
  [HC.COSTO, HC.ORIGEN].forEach(c => sh.getRange(1, c, n + 1, 1).setBorder(null, true, null, null, null, null, HIST_COLOR.borde, BS.SOLID_MEDIUM));
  sh.getRange(1, HIST_COLS, n + 1, 1).setBorder(null, null, null, true, null, null, HIST_COLOR.borde, BS.SOLID_MEDIUM);
  sh.getRange(1, 1, 1, HIST_COLS).setBorder(null, null, true, null, null, null, HIST_COLOR.borde, BS.SOLID_MEDIUM);
  cortes.forEach(r => sh.getRange(r, 1, 1, HIST_COLS).setBorder(true, null, null, null, null, null, '#3c4043', BS.SOLID_MEDIUM));
  props().setProperty('HIST_PINTADO', Utilities.formatDate(new Date(), zona(), 'yyyy-MM-dd'));
}

/** Si escribes un costo directo en el Historial, queda como "Escrito a mano" con la fecha de hoy. */
function marcarEdicionHistorial_(rango) {
  if (rango.getColumn() > HC.COSTO || rango.getLastColumn() < HC.COSTO) return;
  const sh = rango.getSheet();
  const f1 = Math.max(rango.getRow(), 2);
  const nf = rango.getLastRow() - f1 + 1;
  if (nf <= 0) return;
  const costos = sh.getRange(f1, HC.COSTO, nf, 1).getValues();
  const ahora = new Date();
  sh.getRange(f1, HC.ORIGEN, nf, 2).setValues(costos.map(c => (c[0] === '' ? ['', ''] : [ORIGEN_MANO, ahora])));
}

/**
 * Ordena el Historial: primero Mercado Libre, luego WooCommerce y al final Ventas directas;
 * dentro de cada una por producto y fecha. Los costos de Ventas directas se mantienen aparte
 * (los escribes tú y no se conectan con la planilla de costos).
 */
function ordenarHistorial() {
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_COSTOS);
  if (!sh || sh.getLastRow() < 2) return;
  const n = sh.getLastRow() - 1;
  let filas = sh.getRange(2, 1, n, HIST_COLS).getValues()
    .filter(f => String(f[0]).trim() || String(f[1]).trim() || String(f[2]).trim() || f[3] !== '');

  filas.sort((a, b) => {
    const pa = ORDEN_PLATAFORMA[String(a[0]).trim()], pb = ORDEN_PLATAFORMA[String(b[0]).trim()];
    return ((pa === undefined ? 9 : pa) - (pb === undefined ? 9 : pb)) ||
      String(a[2]).localeCompare(String(b[2])) ||
      ((esFecha(a[4]) ? a[4].getTime() : 0) - (esFecha(b[4]) ? b[4].getTime() : 0));
  });
  if (!filas.length) return;
  const igual = filas.length === n && JSON.stringify(filas) === JSON.stringify(sh.getRange(2, 1, n, HIST_COLS).getValues());
  if (igual) {
    // ya está ordenado: solo se repinta una vez al día (el Estado "Vigente" / "Desde" depende de la fecha)
    if (props().getProperty('HIST_PINTADO') !== Utilities.formatDate(new Date(), zona(), 'yyyy-MM-dd')) pintarHistorial();
    return;
  }
  // primero se escribe encima y después se limpia lo que sobra (nunca se deja el Historial vacío)
  sh.getRange(2, 2, filas.length, 1).setNumberFormat('@');
  sh.getRange(2, 1, filas.length, HIST_COLS).setValues(filas.map(f => [f[0], String(f[1])].concat(f.slice(2))));
  if (filas.length < n) sh.getRange(2 + filas.length, 1, n - filas.length, HIST_COLS).clearContent();
  pintarHistorial();
}

/** Cuando escribes un costo en una hoja de ventas, se guarda en el Historial. */
function aprenderCostos(plat, hoja, rango) {
  const esq = ESQ[plat];
  const hist = SpreadsheetApp.getActive().getSheetByName(HOJA_COSTOS);
  const mapa = leerHistorial();
  const filas = hoja.getRange(rango.getRow(), 1, rango.getNumRows(), esq.n).getValues();
  const nuevas = [];
  const vacias = {};
  if (hist.getLastRow() >= 2) {
    hist.getRange(2, 1, hist.getLastRow() - 1, 4).getValues().forEach((f, i) => {
      const k = String(f[0]).trim() + '|' + String(f[1]).trim();
      if (f[3] === '' && !(k in vacias)) vacias[k] = i + 2;
    });
  }
  filas.forEach(f => {
    const costo = f[esq.col.costoU];
    if (!f[esq.col.id] || costo === '' || isNaN(Number(costo))) return;
    // en un mes congelado el costo queda solo en esa venta (no cambia el Historial ni otras ventas)
    if (esFecha(f[esq.col.fecha]) && estaCongelado(f[esq.col.fecha])) return;
    const llave = String(f[esq.col.llave]).trim();
    if (!llave) return;
    const valor = Math.abs(Number(costo));
    const k = plat + '|' + llave;
    if (!mapa[k] && vacias[k]) {
      // Primer costo del producto: se completa la fila existente (sin fecha = aplica siempre)
      hist.getRange(vacias[k], 4).setValue(valor);
      hist.getRange(vacias[k], HC.ORIGEN, 1, 2).setValues([[ORIGEN_MANO + ' (en ' + esq.hoja + ')', new Date()]]);
      mapa[k] = [{ t: 0, costo: valor }];
      delete vacias[k];
      return;
    }
    const fecha = esFecha(f[esq.col.fecha]) ? f[esq.col.fecha] : new Date();
    const desde = mapa[k] ? inicioDia(fecha) : '';
    const producto = String(f[esq.col.producto]).replace(/^CLIENTE (DEVOLUCIÓN|CANCELÓ)( \(parcial\))? — /, '');
    nuevas.push([plat, llave, producto, valor, desde, '', ORIGEN_MANO + ' (en ' + esq.hoja + ')', new Date()]);
    (mapa[k] = mapa[k] || []).push({ t: desde ? desde.getTime() : 0, costo: valor });
  });
  if (nuevas.length) {
    const ini = hist.getLastRow() + 1;
    hist.getRange(ini, 2, nuevas.length, 1).setNumberFormat('@');
    hist.getRange(ini, 1, nuevas.length, HIST_COLS).setValues(nuevas);
  }
  pintarHistorial();
}

function recalcularCostos() {
  const mapa = leerHistorial();
  [PLAT_ML, PLAT_WC].forEach(plat => {
    const esq = ESQ[plat];
    const sh = SpreadsheetApp.getActive().getSheetByName(esq.hoja);
    if (!sh || sh.getLastRow() < 2) return;
    const n = sh.getLastRow() - 1;
    const vals = sh.getRange(2, 1, n, esq.n).getValues();
    const c = esq.col;
    const costos = vals.map(f => {
      if (!f[c.id]) return [f[c.costoU]];
      if (esFecha(f[c.fecha]) && estaCongelado(f[c.fecha])) return [f[c.costoU]]; // mes congelado
      if (!String(f[c.llave]).trim()) return [''];
      return [buscarCosto(mapa, plat, String(f[c.llave]), f[c.fecha])];
    });
    sh.getRange(2, c.costoU + 1, n, 1).setValues(costos);
    sh.getRange(2, c.costoT + 1, n, 2).setValues(vals.map((f, i) => {
      if (!f[c.id]) return [f[c.costoT], f[c.ganancia]];
      const r = {};
      esq.campos.forEach((campo, j) => { r[campo.k] = f[j]; });
      r.costoU = costos[i][0];
      const calc = calcularFila(r);
      return [calc.costoT, calc.ganancia];
    }));
    const vecino = sh.getRange(2, c.venta + 1, n, 1).getBackgrounds();
    sh.getRange(2, c.costoU + 1, n, 1).setBackgrounds(vals.map((f, i) =>
      [(f[c.id] && f[c.tipo] === 'VENTA' && costos[i][0] === '') ? COLOR.amarillo : vecino[i][0]]));
  });
}

// ==================================================================
//  HOJAS DE VENTAS: LECTURA Y RECONSTRUCCIÓN
// ==================================================================
function leerRegistros(plat) {
  const esq = ESQ[plat];
  const sh = SpreadsheetApp.getActive().getSheetByName(esq.hoja);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, esq.n).getValues()
    .filter(f => String(f[esq.col.id]).trim() !== '')
    .map(f => {
      const r = { plat: plat };
      esq.campos.forEach((c, i) => {
        if (c.formula || c.k === 'mes') return;
        let v = f[i];
        if (c.k === 'fecha') v = esFecha(v) ? v : new Date(v);
        else if (c.f === 'fecha') v = esFecha(v) ? v : '';
        else if (CAMPOS_NUM.indexOf(c.k) >= 0) v = (v === '' ? '' : num(v));
        else if (c.k !== 'costoU') v = String(v);
        r[c.k] = v;
      });
      if (!r.tipo) r.tipo = 'VENTA';
      if (r.anulMotivo === 'Marcada a mano en Notas') r.anulMotivo = MOTIVO_MANUAL; // texto de la v4
      return r;
    });
}

/**
 * Escribe la hoja de ventas de una plataforma a partir de `registros`.
 * opciones.reemplazar: la hoja queda solo con estos registros (lo usa "Eliminar meses"); si no,
 * se agregan las filas que ya están en la hoja y no vienen en la lista (nunca se pierde una venta).
 */
function reconstruir(plat, registros, orig, opciones) {
  const esq = ESQ[plat];
  const sh = SpreadsheetApp.getActive().getSheetByName(esq.hoja);
  const tz = zona();
  const c = esq.col;
  const reemplazar = !!(opciones && opciones.reemplazar);

  if (!reemplazar) unirConHoja(plat, registros, orig); // ninguna venta que ya esté en la hoja se pierde
  aplicarAnulaciones(registros);
  aplicarCostos(registros, leerHistorial());
  registros.forEach(r => {
    if (!r.cliente) r.cliente = SIN_NOMBRE;
    // folio antiguo "29494 / NC 812": la NC pasa a Folio y la boleta a Boleta/Factura anulada
    const nc = String(r.folio || '').match(/^(\d+) \/ NC (\d+)$/);
    if (nc) {
      if (!r.boletaAnulada) r.boletaAnulada = (r.doc && r.doc !== DOC_NC ? r.doc : 'Boleta') + ' ' + nc[1];
      r.doc = DOC_NC;
      r.folio = nc[2];
    }
    // texto antiguo "CLIENTE ... — producto" en Producto: se deja solo el producto
    const m = String(r.producto).match(/^CLIENTE (?:DEVOLUCIÓN|CANCELÓ)(?: \(parcial\))? — (.*)$/);
    if (m) r.producto = m[1];
  });
  if (plat === PLAT_WC) {
    // WooCommerce: Documento y Folio vienen de Kodkulla Facturas (o los escribes tú si el pedido no tiene
    // documentos en la tienda); solo se limpian textos que ponían versiones anteriores del script
    registros.forEach(r => { if (r.doc === 'Ingresado' || r.doc === 'Sin factura') r.doc = ''; });
  }

  const seg = r => Math.floor(r.fecha.getTime() / 1000);
  registros.sort((a, b) =>
    (seg(b) - seg(a)) ||
    String(a.pedido).localeCompare(String(b.pedido)) ||
    ((ORDEN_TIPO[a.tipo] || 0) - (ORDEN_TIPO[b.tipo] || 0)) ||
    a.id.localeCompare(b.id));

  const llena = v => Array(esq.n).fill(v);
  const valores = [], fondos = [], colores = [], pesos = [];
  // Las filas se alternan blanco/gris por pedido: todos los productos de un mismo pedido
  // (o pack de ML) comparten color, y el color cambia cuando empieza otro pedido.
  let mesActual = null, grupoEnMes = -1, pedidoActual = null, docPedido = null;
  registros.forEach(r => {
    const clave = Utilities.formatDate(r.fecha, tz, 'yyyy-MM');
    if (clave !== mesActual) {
      mesActual = clave;
      grupoEnMes = -1;
      pedidoActual = null;
      const fila = llena('');
      // como texto (si no, Sheets lo convierte en fecha)
      fila[0] = "'" + etiquetaMes(r.fecha, tz) + (estaCongelado(r.fecha) ? '   🔒 congelado' : '');
      valores.push(fila);
      fondos.push(llena(TEMA[plat].banda));
      colores.push(llena(TEMA[plat].bandaTxt));
      pesos.push(llena('bold'));
    }
    const n = valores.length + 2;
    valores.push(registroAFila(esq, r, n, tz));
    const roja = r.tipo !== 'VENTA';
    const cambio = !roja && tieneSituacion(r, MARCA_CAMBIO);
    let primeroDelPedido = false;
    if (String(r.pedido) !== pedidoActual) {
      pedidoActual = String(r.pedido); grupoEnMes++; primeroDelPedido = true;
      docPedido = [String(r.doc || ''), String(r.folio || ''), String(r.boletaAnulada || '')];
    }
    const retiro = plat === PLAT_WC && !roja && !cambio &&
      /recogida|retiro|pickup/i.test(String(r.modo || '')) && r.estado !== 'Completado';
    const fondo = llena(roja ? COLOR.rojaFondo : (cambio ? COLOR_CAMBIO : (retiro ? COLOR_RETIRO : TEMA[plat].tintes[grupoEnMes % 2])));
    if (!roja && (r.costoU === '' || r.costoU === null || r.costoU === undefined)) fondo[c.costoU] = COLOR.amarillo;
    if (!roja && (r.doc === 'Sin factura' || (plat === PLAT_WC && !r.doc && !r.folio))) fondo[c.doc] = COLOR.naranjo;
    const color = llena(roja ? COLOR.rojaTxt : (cambio ? COLOR_CAMBIO_TXT : '#000000'));
    const peso = llena(roja ? 'bold' : 'normal');
    // CLIENTE QUIERE FACTURA: Situación siempre en naranjo (para recordar por qué cambió el documento)
    // y Documento/Folio también en naranjo mientras todavía no sea Factura
    if (!roja && tieneSituacion(r, MARCA_FACTURA)) {
      fondo[c.situacion] = COLOR_FACTURA;
      if (r.doc !== 'Factura') { fondo[c.doc] = COLOR_FACTURA; fondo[c.folio] = COLOR_FACTURA; }
    }
    // REEMBOLSO PARCIAL: Situación en amarillo
    if (!roja && tieneSituacion(r, SIT_PARCIAL)) fondo[c.situacion] = COLOR_PARCIAL;
    // WooCommerce: retiro en local pendiente → toda la fila verde claro, Método envío y Estado en negrita
    if (retiro) { peso[c.modo] = 'bold'; peso[c.estado] = 'bold'; }
    // Nota de crédito: solo la celda Documento en rojo
    if (String(r.doc) === DOC_NC) { fondo[c.doc] = COLOR_NC; color[c.doc] = COLOR_NC_TXT; peso[c.doc] = 'bold'; }
    // Mismo documento que el primer producto del pedido: se muestra en gris claro (es repetido)
    if (!primeroDelPedido && !roja && docPedido) {
      [['doc', 0], ['folio', 1], ['boletaAnulada', 2]].forEach(([k, j]) => {
        if (String(r[k] || '') && String(r[k] || '') === docPedido[j] && fondo[c[k]] !== COLOR_NC) color[c[k]] = '#b0b0b0';
      });
    }
    fondos.push(fondo);
    colores.push(color);
    pesos.push(peso);
  });

  // Escritura segura: primero se sobrescriben las filas y recién después se limpia lo que sobra
  // abajo. Nunca se borra la hoja antes de escribir (si Google cortaba el script justo entre
  // borrar y escribir, la hoja quedaba vacía).
  if (!valores.length) {
    if (reemplazar && sh.getMaxRows() > 1) {
      const todo = sh.getRange(2, 1, sh.getMaxRows() - 1, esq.n);
      todo.clear();
      todo.clearDataValidations();
    }
    return;
  }
  const N = valores.length;
  if (sh.getMaxRows() < N + 1) sh.insertRowsAfter(sh.getMaxRows(), N + 1 - sh.getMaxRows());
  const rango = sh.getRange(2, 1, N, esq.n);
  rango.clearDataValidations();
  esq.campos.forEach((campo, i) => {
    if (campo.f === 'texto') sh.getRange(2, i + 1, N, 1).setNumberFormat('@');
  });
  escribirConFormulas(sh, 2, valores);
  const sobra = sh.getMaxRows() - (N + 1);
  if (sobra > 0) {
    const abajo = sh.getRange(N + 2, 1, sobra, esq.n);
    abajo.clear();
    abajo.clearDataValidations();
  }
  rango.setBackgrounds(fondos);
  rango.setFontColors(colores);
  rango.setFontWeights(pesos);
  const formatos = { fecha: 'dd/MM/yyyy', mes: 'mmmm yyyy', entero: '0', dinero: FORMATO_DINERO };
  esq.campos.forEach((campo, i) => {
    if (formatos[campo.f]) sh.getRange(2, i + 1, N, 1).setNumberFormat(formatos[campo.f]);
  });
  sh.getRange(2, c.producto + 1, N, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.getRange(2, c.modo + 1, N, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  // Documento: Boleta, Factura o Nota de crédito (acepta otro texto)
  sh.getRange(2, c.doc + 1, N, 1).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(plat === PLAT_ML ? OPCIONES_DOCUMENTO_ML : OPCIONES_DOCUMENTO, true)
    .setAllowInvalid(true).build());
  // Situación: desplegable con los estados (acepta otro texto). Notas: texto libre, sin desplegable.
  sh.getRange(2, c.situacion + 1, N, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(OPCIONES_SITUACION, true)
      .setAllowInvalid(true).build());
  sh.getRange(2, c.notas + 1, N, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
}

/**
 * Une la lista a escribir con lo que ya está en la hoja:
 * - una venta que está en la hoja y no viene en la lista se mantiene (nunca se pierden filas);
 * - si escribiste algo a mano mientras corría una sincronización, se respeta tu cambio.
 */
function unirConHoja(plat, registros, orig) {
  const enHoja = leerRegistros(plat);
  if (!enHoja.length) return;
  const porId = new Map(registros.map(r => [r.id, r]));
  const manuales = CAMPOS_MANUALES[plat] || [];
  const txt = v => (v === '' || v === null || v === undefined) ? '' : String(v);
  enHoja.forEach(h => {
    const r = porId.get(h.id);
    if (!r) { registros.push(h); porId.set(h.id, h); return; }
    if (r === h) return;
    const o = orig && orig[h.id];
    manuales.forEach(k => {
      if (o) { if (txt(h[k]) !== txt(o[k])) r[k] = h[k]; }   // lo cambiaste durante la sincronización
      else if (txt(r[k]) === '' && txt(h[k]) !== '') r[k] = h[k];
    });
  });
}

/** Costo total y ganancia calculados por el script (sin fórmulas: así no dependen del idioma de la planilla). */
function calcularFila(r) {
  const perdida = Math.abs(num(r.perdida));
  // canceladas y devueltas: no suman costo ni venta; solo cuenta la pérdida que anotes
  if (r.tipo && r.tipo !== 'VENTA') return { costoT: 0, ganancia: perdida ? -perdida : 0 };
  const tieneCosto = r.costoU !== '' && r.costoU !== null && r.costoU !== undefined && !isNaN(Number(r.costoU));
  const costoT = tieneCosto ? num(r.cant) * Number(r.costoU) : '';
  const ganancia = num(r.venta) - num(r.comision) - envioQueCuesta(r) + num(r.bonif) - num(costoT) - perdida;
  return { costoT: costoT, ganancia: Math.round(ganancia) };
}

/**
 * Lo que el envío le resta a la ganancia de una venta.
 * - Mercado Libre: los Cargos envío (salen del cobro real; las bonificaciones se suman aparte).
 * - WooCommerce: lo que paga el cliente por el envío se le paga al courier, así que no es ganancia.
 *   Solo cuenta la diferencia cuando escribes el Envío (costo): si te salió más caro que lo que pagó
 *   el cliente (ej. otro courier más rápido) resta la diferencia; si salió más barato, suma.
 *   Con Envío (costo) vacío, el envío no afecta la ganancia.
 */
function envioQueCuesta(r) {
  const esWoo = r.plat === PLAT_WC || Object.prototype.hasOwnProperty.call(r, 'envioCobrado');
  if (!esWoo) return num(r.cargoEnvio);
  if (r.cargoEnvio === '' || r.cargoEnvio === null || r.cargoEnvio === undefined) return 0;
  return num(r.cargoEnvio) - num(r.envioCobrado);
}

/** Recalcula Costo total y Ganancia de algunas filas (cuando editas montos a mano). */
function recalcularFilas(esq, sh, fila, n) {
  const desde = Math.max(fila, 2);
  const cuantas = fila + n - desde;
  if (cuantas <= 0) return;
  const vals = sh.getRange(desde, 1, cuantas, esq.n).getValues();
  const c = esq.col;
  const salida = vals.map(f => {
    if (!f[c.id]) return [f[c.costoT], f[c.ganancia]];
    const r = {};
    esq.campos.forEach((campo, i) => { r[campo.k] = f[i]; });
    const calc = calcularFila(r);
    return [calc.costoT, calc.ganancia];
  });
  sh.getRange(desde, c.costoT + 1, cuantas, 2).setValues(salida);
}

function registroAFila(esq, r, n, tz) {
  const calc = calcularFila(r);
  return esq.campos.map(c => {
    let v;
    if (c.formula) v = calc[c.k];
    else if (c.k === 'mes') v = mesFecha(r.fecha, tz);
    else v = r[c.k];
    return (v === undefined || v === null) ? '' : v;
  });
}

// ==================================================================
//  RESUMEN
// ==================================================================
function construirResumen() {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(HOJA_RESUMEN);
  const tz = zona();
  sh.clear();
  const enc = ['Mes', 'Plataforma', 'Ventas', 'Costos', 'Cancel. / devol. ($)', 'N° cancel. / devol.', 'Pérdidas', 'Ganancia'];
  sh.getRange(1, 1, 1, enc.length).setValues([enc]).setFontWeight('bold')
    .setBackground(COLOR.encabezado).setFontColor(COLOR.encabezadoTxt);
  const pr = props();
  const cong = congeladoHasta();
  sh.getRange(1, 10, 5, 1).setValues([['Última sincronización'],
    ['Mercado Libre: ' + (pr.getProperty('ULTIMA_SYNC_ML') || pr.getProperty('ULTIMA_SYNC') || '-')],
    ['WooCommerce: ' + (pr.getProperty('ULTIMA_SYNC_WC') || pr.getProperty('ULTIMA_SYNC') || '-') +
      (pr.getProperty('WC_FOLIOS') === 'no' ? ' · folios: falta actualizar Kodkulla Facturas en la tienda' : '')],
    ['Planilla de costos: ' + (pr.getProperty('ULTIMA_SYNC_COSTOS') || '-')],
    ['Meses congelados: ' + (cong ? 'hasta ' + textoMes(cong).toLowerCase() : 'ninguno')]]);
  sh.getRange(1, 10).setFontWeight('bold');
  sh.setFrozenRows(1);

  // Totales calculados por el script a partir de las tres hojas de ventas
  const datos = {}; // clave mes → { fecha, [plataforma]: acumulado }
  // Ventas y Ganancia solo cuentan ventas vigentes; cancelaciones/devoluciones se muestran aparte
  // Pérdidas (lo anotado en "Pérdida / costo extra") se muestran aparte y se restan de la ganancia
  const vacio = () => ({ ventas: 0, anu: 0, nanu: 0, perdidas: 0, ganancia: 0 });
  const acum = (fecha, plat, tipo, venta, ganancia, perdida) => {
    const k = Utilities.formatDate(fecha, tz, 'yyyy-MM');
    if (!datos[k]) datos[k] = { fecha: fecha };
    const a = datos[k][plat] = datos[k][plat] || vacio();
    if (tipo && tipo !== 'VENTA') { a.anu += venta; a.nanu++; } else a.ventas += venta;
    a.ganancia += ganancia; // en anuladas es −pérdida
    a.perdidas += Math.abs(perdida || 0);
  };
  [PLAT_ML, PLAT_WC].forEach(p => leerRegistros(p).forEach(r => {
    if (!esFecha(r.fecha) || /-(DEV|CAN|REF)$/.test(r.id)) return;
    r.tipo = tipoAnulacion(r) || 'VENTA';
    acum(r.fecha, p, r.tipo, num(r.venta), calcularFila(r).ganancia, num(r.perdida));
  }));
  directasFilas().forEach(d => acum(d.fecha, 'Ventas directas', d.tipo, d.venta, d.ganancia, d.perdida));

  const claves = Object.keys(datos).sort().reverse();
  if (!claves.length) return;
  const valores = [], fondos = [], colores = [], pesos = [];
  const fila9 = v => Array(8).fill(v);
  const filaDe = (fechaMes, nombre, a) => {
    a = a || vacio();
    // Costos = comisiones + envíos − bonificaciones + costo de productos (sin las pérdidas, que van aparte)
    const costos = a.ventas - a.ganancia - a.perdidas;
    return [fechaMes, nombre, a.ventas, Math.round(costos), a.anu, a.nanu, a.perdidas, a.ganancia];
  };
  claves.forEach(k => {
    const fechaMes = mesFecha(datos[k].fecha, tz);
    const banda = fila9('');
    banda[0] = "'" + etiquetaMes(datos[k].fecha, tz) + (estaCongelado(datos[k].fecha) ? '   🔒 congelado' : '');
    valores.push(banda); fondos.push(fila9(COLOR.banda)); colores.push(fila9(COLOR.bandaTxt)); pesos.push(fila9('bold'));
    const filas = [PLAT_ML, PLAT_WC, 'Ventas directas'].map(p => filaDe(fechaMes, p, datos[k][p]));
    filas.forEach(f => {
      valores.push(f); fondos.push(fila9(TEMA[f[1]].resumen)); colores.push(fila9('#000000')); pesos.push(fila9('normal'));
    });
    const total = [fechaMes, 'TOTAL'];
    for (let c = 2; c < 8; c++) total.push(filas.reduce((s, f) => s + f[c], 0));
    valores.push(total); fondos.push(fila9(COLOR.total)); colores.push(fila9('#000000')); pesos.push(fila9('bold'));
  });

  const N = valores.length;
  const rango = sh.getRange(2, 1, N, 8);
  escribirConFormulas(sh, 2, valores);
  rango.setBackgrounds(fondos);
  rango.setFontColors(colores);
  rango.setFontWeights(pesos);
  sh.getRange(2, 1, N, 1).setNumberFormat('mmmm yyyy');
  [3, 4, 5, 7, 8].forEach(col => sh.getRange(2, col, N, 1).setNumberFormat(FORMATO_DINERO));
  sh.getRange(2, 6, N, 1).setNumberFormat('0');
  sh.autoResizeColumns(1, 11);
}

/**
 * Escribe valores y fórmulas por separado: las fórmulas van con setFormulas, que no depende
 * de la configuración regional de la planilla (con setValues, en Chile salían como #ERROR!).
 */
function escribirConFormulas(sh, fila, matriz) {
  if (!matriz.length) return;
  const nc = matriz[0].length;
  const esF = v => typeof v === 'string' && v.charAt(0) === '=';
  sh.getRange(fila, 1, matriz.length, nc).setValues(matriz.map(f => f.map(v => (esF(v) ? '' : v))));
  for (let c = 0; c < nc; c++) {
    let i = 0;
    while (i < matriz.length) {
      if (!esF(matriz[i][c])) { i++; continue; }
      let j = i;
      while (j < matriz.length && esF(matriz[j][c])) j++;
      sh.getRange(fila + i, c + 1, j - i, 1).setFormulas(matriz.slice(i, j).map(f => [f[c]]));
      i = j;
    }
  }
}

function reordenar() {
  asegurarHojas();
  const todos = leerRegistros(PLAT_ML).concat(leerRegistros(PLAT_WC));
  agregarSkusNuevos(todos);
  ordenarHistorial();
  [PLAT_ML, PLAT_WC].forEach(p => reconstruir(p, todos.filter(r => r.plat === p)));
  construirResumen();
}

// ==================================================================
//  CREACIÓN DE HOJAS
// ==================================================================
function asegurarHojas() {
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName(HOJA_RESUMEN)) ss.insertSheet(HOJA_RESUMEN, 0);
  // Cada hoja se actualiza y se guarda por separado: si Google corta la ejecución a la mitad, la próxima
  // vez se sigue donde quedó (los datos siguen en la hoja "(anterior ...)" hasta que la nueva quedó lista).
  [[PLAT_ML, 'ML_ULTIMA'], [PLAT_WC, 'WC_ULTIMA']].forEach(([plat, prop], idx) => asegurarHojaVentas_(ss, plat, prop, idx));
  if (!ss.getSheetByName(HOJA_COSTOS)) {
    props().deleteProperty('TEMA_VERSION');
    const sh = ss.insertSheet(HOJA_COSTOS);
    sh.getRange(1, 1, 1, HIST_COLS).setValues([HIST_ENCABEZADOS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A2:A').setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(PLATS_HISTORIAL, true).build());
    sh.getRange('B2:B').setNumberFormat('@');
    sh.getRange('D2:D').setNumberFormat(FORMATO_DINERO);
    sh.getRange('E2:E').setNumberFormat('dd/MM/yyyy');
    sh.setColumnWidth(3, 320);
  }

  const dirExistente = ss.getSheetByName(HOJA_DIRECTAS);
  const claveDir = 'MIGRACION ' + HOJA_DIRECTAS;
  if (!dirExistente) {
    crearHojaDirectas(ss);
  } else if (!directasTieneFormatoActual(dirExistente)) {
    props().setProperty(claveDir, 'pendiente');
    migrarDirectas(ss, dirExistente);
  } else if (props().getProperty(claveDir) !== 'lista' && dirExistente.getLastRow() <= 1) {
    // quedó a medias: la hoja nueva tiene títulos pero no ventas → se completan desde la copia "(anterior ...)"
    const copia = mejorCopiaDirectas_();
    if (copia) escribirDirectasDesde_(dirExistente, copia);
  }
  props().setProperty(claveDir, 'lista');
  SpreadsheetApp.flush();
  quitarDirectasDelHistorial_();
  borrarCopiasVacias_();
  // colores, reglas y listas: solo cuando cambia la versión o se crea una hoja (hacerlo en cada
  // sincronización recorre todas las filas y hace que Google tarde más)
  if (props().getProperty('TEMA_VERSION') !== VERSION_TEMA) {
    paso_('aplicar colores y formatos');
    aplicarTema(ss);
    props().setProperty('TEMA_VERSION', VERSION_TEMA);
  }
}

/**
 * Deja una hoja de ventas (ML o Woo) con las columnas de esta versión y todas sus ventas.
 * Guarda en las propiedades "MIGRACION <hoja>" = pendiente / lista, para poder retomar si se corta.
 */
function asegurarHojaVentas_(ss, plat, prop, idx) {
  const esq = ESQ[plat];
  const p = props();
  const clave = 'MIGRACION ' + esq.hoja;
  const existente = ss.getSheetByName(esq.hoja);
  let datos = [], fuenteEnc = null;
  if (existente) {
    // v3: la columna de WooCommerce ahora guarda el SKU (solo cambia el título, no se rehace la hoja)
    renombrarEncabezados_(existente, { 'ID producto': 'SKU / ID' });
    const enc = existente.getRange(1, 1, 1, Math.max(existente.getLastColumn(), 1)).getValues()[0].map(String);
    if (enc.slice(0, esq.n).join('|') === esq.campos.map(c => c.t).join('|')) {
      // ya tiene las columnas de esta versión. ¿Quedó a medias una actualización? (títulos, pero sin ventas)
      if (p.getProperty(clave) !== 'lista' && existente.getLastRow() <= 1) {
        const mejor = mejorCopia_(plat);
        if (mejor) pasarDatos_(plat, prop, mejor.datos, mejor.enc);
      }
      p.setProperty(clave, 'lista');
      return;
    }
    if (existente.getLastRow() === 0) {
      // hoja completamente vacía (sin títulos): quedó así porque una actualización se cortó.
      // Sus datos están en la copia "(anterior ...)": se toman de ahí y la hoja vacía se quita.
      const mejor = mejorCopia_(plat);
      if (mejor) { datos = mejor.datos; fuenteEnc = mejor.enc; }
      ss.deleteSheet(existente);
    } else {
      // Las columnas cambiaron con una actualización del script: la hoja antigua se guarda con otro
      // nombre y se crea una nueva con todos sus datos.
      datos = leerHojaAntigua(existente, plat);
      fuenteEnc = enc;
      existente.setName(nombreLibre_(esq.hoja + ' (anterior ' + Utilities.formatDate(new Date(), zona(), 'dd-MM HH:mm') + ')'));
    }
  }
  p.setProperty(clave, 'pendiente');
  p.deleteProperty('TEMA_VERSION'); // hoja nueva: se le aplican los colores al final
  const sh = ss.insertSheet(esq.hoja, Math.min(idx + 1, ss.getSheets().length));
  asegurarColumnas_(sh, esq.n); // una hoja nueva trae 26 columnas (A a Z)
  sh.getRange(1, 1, 1, esq.n).setValues([esq.campos.map(c => c.t)])
    .setFontWeight('bold').setBackground(COLOR.encabezado).setWrap(true);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(2);
  sh.setColumnWidth(esq.col.fecha + 1, 90);
  sh.setColumnWidth(esq.col.producto + 1, 320);
  sh.setColumnWidth(esq.col.situacion + 1, 190);
  sh.setColumnWidth(esq.col.notas + 1, 260);
  sh.setColumnWidth(esq.col.anulMotivo + 1, 260);
  const primerOculto = esq.campos.findIndex(c => c.oculto);
  sh.hideColumns(primerOculto + 1, esq.n - primerOculto);
  SpreadsheetApp.flush();
  pasarDatos_(plat, prop, datos, fuenteEnc);
  p.setProperty(clave, 'lista');
}

/**
 * Escribe en la hoja nueva las ventas que venían de la hoja anterior.
 * Si no hay ventas, la hoja se vuelve a cargar desde la fecha de inicio; si vienen de una versión
 * anterior, la sincronización sigue desde donde iba (salvo Woo sin "Envío cobrado": se vuelve a leer
 * para completarlo, sin tocar lo escrito a mano).
 */
function pasarDatos_(plat, prop, datos, enc) {
  const p = props();
  datos = datos.filter(r => esFecha(r.fecha)); // una fila sin fecha válida no se puede ordenar (queda en la copia)
  if (datos.length) {
    reconstruir(plat, datos);
    SpreadsheetApp.flush();
  }
  const releer = plat === PLAT_WC && enc && enc.indexOf('Envío cobrado') < 0;
  if (!datos.length || releer) {
    p.deleteProperty(prop);
    if (plat === PLAT_WC) p.deleteProperty('WC_CURSOR');
  }
}

/** Colores de encabezados y pestañas según la hoja (se aplica también a hojas ya creadas). */
function aplicarTema(ss) {
  [PLAT_ML, PLAT_WC].forEach(plat => {
    const esq = ESQ[plat], t = TEMA[plat];
    const sh = ss.getSheetByName(esq.hoja);
    if (!sh) return;
    sh.getRange(1, 1, 1, esq.n).setBackground(t.encabezado).setFontColor(t.encabezadoTxt).setFontWeight('bold');
    sh.setTabColor(t.pestana);
  });
  const hist = ss.getSheetByName(HOJA_COSTOS);
  if (hist) temaHistorial_(hist);
  const res = ss.getSheetByName(HOJA_RESUMEN);
  if (res) res.setTabColor('#0b2e13');
  const dir = ss.getSheetByName(HOJA_DIRECTAS);
  if (dir) estiloDirectas(dir);
}

/** Encabezado por grupos (como la planilla de costos), formatos de columna y anchos. */
function temaHistorial_(sh) {
  if (sh.getMaxColumns() < HIST_COLS) sh.insertColumnsAfter(sh.getMaxColumns(), HIST_COLS - sh.getMaxColumns());
  const enc = sh.getRange(1, 1, 1, HIST_COLS);
  const nuevo = enc.getValues()[0].join('|') !== HIST_ENCABEZADOS.join('|');
  if (nuevo) enc.setValues([HIST_ENCABEZADOS]);
  enc.setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
  sh.getRange(1, 1, 1, 3).setBackground(HIST_COLOR.grupo.producto);
  sh.getRange(1, 4, 1, 3).setBackground(HIST_COLOR.grupo.costo);
  sh.getRange(1, 7, 1, 2).setBackground(HIST_COLOR.grupo.origen);
  sh.setTabColor('#548235');
  sh.setFrozenRows(1);
  sh.setHiddenGridlines(true);
  const filas = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, HC.PLAT, filas, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(PLATS_HISTORIAL, true).build())
    .setHorizontalAlignment('center').setFontSize(9);
  sh.getRange(2, HC.LLAVE, filas, 1).setNumberFormat('@');
  sh.getRange(2, HC.PRODUCTO, filas, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.getRange(2, HC.COSTO, filas, 1).setNumberFormat(FORMATO_DINERO);
  sh.getRange(2, HC.DESDE, filas, 1).setNumberFormat('dd/MM/yyyy').setHorizontalAlignment('center');
  sh.getRange(2, HC.ESTADO, filas, 1).setFontSize(9);
  sh.getRange(2, HC.ORIGEN, filas, 1).setFontSize(9).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.getRange(2, HC.FECHA, filas, 1).setNumberFormat('dd/MM/yyyy HH:mm').setFontSize(9).setHorizontalAlignment('center');
  if (nuevo || props().getProperty('HIST_FORMATO') !== '2') {
    sh.getRange(1, HC.DESDE).setNote('"Todas las ventas" = el costo aplica a todas las ventas de ese producto.\n' +
      'Si el costo cambia, se agrega otra fila con la fecha desde la que rige.');
    sh.getRange(1, HC.ESTADO).setNote('Lo pone el script:\nVigente = el costo que se usa hoy.\n' +
      'Anterior = solo para ventas antiguas (en gris).\nFalta costo = no está en la planilla de costos ni lo escribiste (en rojo).');
    sh.getRange(1, HC.ORIGEN).setNote('De dónde salió el costo: PMP de la planilla de costos (y con cuántas compras), ' +
      'costo de un pack, o escrito a mano.');
    sh.setRowHeight(1, 34);
    [120, 210, 320, 105, 120, 165, 270, 125].forEach((w, i) => sh.setColumnWidth(i + 1, w));
    props().setProperty('HIST_FORMATO', '2');
    pintarHistorial();
  }
}

/** Una hoja nueva trae 26 columnas (A a Z): si hacen falta más, se agregan antes de escribir. */
function asegurarColumnas_(sh, n) {
  if (sh.getMaxColumns() < n) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns());
}

/** Nombre de hoja que no exista todavía (agrega " 2", " 3"... si hace falta). */
function nombreLibre_(nombre) {
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName(nombre)) return nombre;
  for (let i = 2; ; i++) if (!ss.getSheetByName(nombre + ' ' + i)) return nombre + ' ' + i;
}

/** La copia "(anterior ...)" de una hoja de ventas con más ventas: {datos, enc} o null. */
function mejorCopia_(plat) {
  let mejor = null;
  hojasCopia(plat).forEach(h => {
    if (h.getLastRow() < 2) return;
    const datos = leerHojaAntigua(h, plat);
    if (!mejor || datos.length > mejor.datos.length) {
      mejor = { datos: datos, enc: h.getRange(1, 1, 1, Math.max(h.getLastColumn(), 1)).getValues()[0].map(String) };
    }
  });
  return mejor && mejor.datos.length ? mejor : null;
}

/** Quita las hojas "(anterior ...)" completamente vacías (las dejó una actualización que se cortó). */
function borrarCopiasVacias_() {
  const ss = SpreadsheetApp.getActive();
  let borradas = 0;
  ss.getSheets().forEach(h => {
    // de a pocas por ejecución: borrar muchas hojas de una vez puede hacer que Google tarde demasiado
    if (borradas >= 8 || !/ \(anterior /.test(h.getName()) || h.getLastRow() !== 0 || ss.getSheets().length <= 1) return;
    ss.deleteSheet(h);
    borradas++;
  });
  if (borradas) SpreadsheetApp.flush();
}

/**
 * Ventas directas ya no usa el Historial de costos: se quitan del Historial sus filas (las de la
 * plataforma "Ventas directas"). Se hace una sola vez; los costos de cada venta directa siguen en
 * su propia fila de Ventas directas (Costo total).
 */
function quitarDirectasDelHistorial_() {
  const p = props();
  if (p.getProperty('HIST_SIN_DIRECTAS') === '1') return;
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_COSTOS);
  if (sh && sh.getLastRow() >= 2) {
    const n = sh.getLastRow() - 1;
    const vals = sh.getRange(2, 1, n, HIST_COLS).getValues();
    const quedan = vals.filter(f => String(f[HC.PLAT - 1]).trim() !== PLAT_DIR);
    if (quedan.length < vals.length) {
      // primero se escribe encima y después se limpia lo que sobra (el Historial nunca queda vacío a medias)
      if (quedan.length) {
        sh.getRange(2, HC.LLAVE, quedan.length, 1).setNumberFormat('@');
        sh.getRange(2, 1, quedan.length, HIST_COLS).setValues(quedan);
      }
      sh.getRange(2 + quedan.length, 1, n - quedan.length, HIST_COLS).clearContent();
      pintarHistorial();
    }
  }
  p.setProperty('HIST_SIN_DIRECTAS', '1');
}

/** Lee una hoja de una versión anterior usando los títulos de sus columnas. */
function leerHojaAntigua(sh, plat) {
  const esq = ESQ[plat];
  if (sh.getLastRow() < 2) return [];
  const alias = { 'Cargo envío': 'cargoEnvio', 'Bonificación envío': 'bonif', 'Detalle envío (API)': 'detalle',
    'Marcar': 'marcar', 'Boleta anulada': 'boletaAnulada', 'ID producto': 'llave',
    'Fecha anulación': 'anulFecha', 'Motivo anulación': 'anulMotivo' };
  const porTitulo = {};
  esq.campos.forEach(c => { porTitulo[c.t] = c.k; });
  const enc = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  const campoDe = enc.map(t => porTitulo[t] || alias[t] || null);
  const iId = campoDe.indexOf('id');
  if (iId < 0) return [];
  const conSituacion = campoDe.indexOf('situacion') >= 0; // v5 en adelante
  return sh.getRange(2, 1, sh.getLastRow() - 1, enc.length).getValues()
    .filter(f => String(f[iId]).trim() !== '')
    .map(f => {
      const r = { plat: plat, cliente: '', medio: '' };
      campoDe.forEach((k, i) => {
        if (!k || k === 'mes' || k === 'costoT' || k === 'ganancia') return;
        let v = f[i];
        if (k === 'fecha') v = esFecha(v) ? v : new Date(v);
        else if (k === 'anulFecha') v = esFecha(v) ? v : '';
        else if (CAMPOS_NUM.indexOf(k) >= 0) v = (v === '' ? '' : num(v));
        else if (k !== 'costoU' && k !== 'anulFecha') v = String(v);
        r[k] = v;
      });
      if (!r.tipo) r.tipo = 'VENTA';
      // la antigua columna Marcar y las marcas de Notas pasan a Situación; el resto de Notas queda en Notas
      const texto = [r.marcar, r.notas].filter(x => String(x || '').trim()).join(' · ');
      delete r.marcar;
      if (!conSituacion) {
        const sep = separarNotas(texto);
        r.situacion = sep.situacion;
        r.notas = sep.notas;
        if (sep.detalle) r.anulMotivo = r.anulMotivo ? r.anulMotivo + ' · ' + sep.detalle : sep.detalle;
        if (!r.situacion && esReembolsoParcial(r)) r.situacion = SIT_PARCIAL;
      }
      if (r.anulMotivo === 'Marcada a mano en Notas') r.anulMotivo = MOTIVO_MANUAL;
      return r;
    });
}

// ==================================================================
//  MESES: CONGELAR, DESCARGAR Y ELIMINAR
// ==================================================================
let CONGELADO_ = null; // 'yyyy-MM' del último mes congelado ('' = ninguno); se lee una vez por ejecución

/** Último mes congelado ('yyyy-MM') o '' si no hay meses congelados. */
function congeladoHasta() {
  if (CONGELADO_ === null) CONGELADO_ = props().getProperty('CONGELADO_HASTA') || '';
  return CONGELADO_;
}

function guardarCongelado_(clave) {
  if (clave) props().setProperty('CONGELADO_HASTA', clave); else props().deleteProperty('CONGELADO_HASTA');
  CONGELADO_ = clave || '';
}

/** 'yyyy-MM' de una fecha, en la zona horaria de la planilla. */
function claveMes(fecha) { return Utilities.formatDate(fecha, zona(), 'yyyy-MM'); }

/** true si la venta es de un mes congelado (la sincronización no la toca). */
function estaCongelado(fecha) {
  const h = congeladoHasta();
  return !!h && esFecha(fecha) && claveMes(fecha) <= h;
}

/** 'yyyy-MM' → 'ENERO 2027'. */
function textoMes(clave) {
  const p = String(clave).split('-');
  return MESES[Number(p[1]) - 1] + ' ' + p[0];
}

/** 'yyyy-MM' → '01/2027'. */
function mmAaaa(clave) { const p = String(clave).split('-'); return p[1] + '/' + p[0]; }

/** Lee un mes escrito como 1/2027, 01/2027, 01-2027 o 2027-01. Devuelve 'yyyy-MM' o null. */
function leerMes(txt) {
  const t = String(txt || '').trim();
  let m = t.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{4})$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return m[2] + '-' + ('0' + m[1]).slice(-2);
  m = t.match(/^(\d{4})\s*[\/\-.]\s*(\d{1,2})$/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return m[1] + '-' + ('0' + m[2]).slice(-2);
  return null;
}

/** Lee "01/2027" o "10/2026 - 12/2026" (también con "a" o "hasta"). Devuelve {desde, hasta} o null. */
function leerRangoMeses(txt) {
  const partes = String(txt || '').split(/\s+(?:a|al|hasta)\s+|\s*[–—]\s*|\s+-\s+|\s*-\s*(?=\d{1,2}\s*\/)/i).filter(Boolean);
  if (partes.length === 1) { const k = leerMes(partes[0]); return k ? { desde: k, hasta: k } : null; }
  if (partes.length !== 2) return null;
  let d = leerMes(partes[0]), h = leerMes(partes[1]);
  if (!d || !h) return null;
  if (d > h) { const x = d; d = h; h = x; }
  return { desde: d, hasta: h };
}

/** Primer día del mes siguiente a 'yyyy-MM'. */
function inicioMesSiguiente(clave) {
  const p = String(clave).split('-');
  return new Date(Number(p[0]), Number(p[1]), 1, 0, 0, 0);
}

/** Meses que tienen ventas en las hojas: [{clave, ml, woo, dir}] del más antiguo al más reciente. */
function mesesEnPlanilla_() {
  const cuenta = {};
  const sumar = (fecha, k) => {
    if (!esFecha(fecha)) return;
    const c = claveMes(fecha);
    (cuenta[c] = cuenta[c] || { clave: c, ml: 0, woo: 0, dir: 0 })[k]++;
  };
  leerRegistros(PLAT_ML).forEach(r => sumar(r.fecha, 'ml'));
  leerRegistros(PLAT_WC).forEach(r => sumar(r.fecha, 'woo'));
  directasFilas().forEach(d => sumar(d.fecha, 'dir'));
  return Object.keys(cuenta).sort().map(k => cuenta[k]);
}

/** Texto con los meses de la planilla, para mostrarlo en los mensajes. */
function listaMeses_(meses) {
  if (!meses.length) return '(la planilla no tiene ventas)';
  const h = congeladoHasta();
  return meses.map(m => mmAaaa(m.clave) + (h && m.clave <= h ? ' 🔒' : '')).join(', ');
}

/**
 * Menú: congela los meses hasta el que elijas (incluido). Esos meses no se vuelven a sincronizar:
 * ni pedidos nuevos o modificados, ni cobros, ni costos del Historial. Se puede seguir escribiendo a mano.
 */
function congelarMeses() {
  const ui = SpreadsheetApp.getUi();
  const actual = congeladoHasta();
  const meses = mesesEnPlanilla_();
  const txt = pedir('Congelar meses',
    'Un mes congelado queda fijo: la sincronización ya no lo vuelve a tocar (pedidos, cobros, costos). ' +
    'Puedes seguir escribiendo a mano en él.\n\n' +
    'Escribe el ÚLTIMO mes a congelar (mm/aaaa): se congela ese mes y todos los anteriores.\n' +
    'Para descongelar todo escribe: ninguno\n\n' +
    'Ahora: ' + (actual ? 'congelado hasta ' + mmAaaa(actual) : 'nada congelado') + '\n' +
    'Meses en la planilla: ' + listaMeses_(meses),
    actual ? mmAaaa(actual) : '');
  if (txt === null) return;
  let clave = '';
  if (!/^ningun/i.test(String(txt).trim())) {
    clave = leerMes(txt);
    if (!clave) { ui.alert('No entendí el mes. Escríbelo como mm/aaaa, por ejemplo 12/2026.'); return; }
    if (clave >= claveMes(new Date()) && ui.alert('Congelar meses',
      mmAaaa(clave) + ' todavía no termina: las ventas que entren después no se van a cargar en ese mes.\n\n¿Congelar igual?',
      ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  }
  if (clave === actual) { ui.alert('No hay cambios.'); return; }
  if (actual && (!clave || clave < actual) && ui.alert('Descongelar',
    (clave ? 'Los meses posteriores a ' + mmAaaa(clave) : 'Todos los meses') + ' vuelven a sincronizarse: ' +
    'los pedidos que cambiaron en ML o Woo se actualizarán y los costos del Historial se volverán a aplicar.\n\n¿Continuar?',
    ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  try {
    guardarCongelado_(clave);
    asegurarHojas();
    [PLAT_ML, PLAT_WC].forEach(p => reconstruir(p, leerRegistros(p)));
    construirResumen();
  } finally {
    lock.releaseLock();
  }
  ui.alert(clave ? 'Listo: congelado hasta ' + mmAaaa(clave) + ' (incluido). Sus bandas dicen "🔒 congelado".'
    : 'Listo: no hay meses congelados.');
}

/**
 * Menú: crea en tu Drive una copia de los meses elegidos (Ventas ML, Ventas Woo, Ventas directas y Resumen,
 * con sus colores) y entrega el enlace para descargarla en Excel. La planilla original no cambia.
 */
function descargarMeses() {
  const ui = SpreadsheetApp.getUi();
  const meses = mesesEnPlanilla_();
  if (!meses.length) { ui.alert('La planilla no tiene ventas para descargar.'); return; }
  const txt = pedir('Descargar meses',
    'Qué meses quieres descargar? Un mes (mm/aaaa) o un rango (mm/aaaa - mm/aaaa).\n' +
    'Ejemplo: 01/2026 - 12/2026\n\nMeses en la planilla: ' + listaMeses_(meses), '');
  if (txt === null) return;
  const rango = leerRangoMeses(txt);
  if (!rango) { ui.alert('No entendí los meses. Ejemplo: 01/2026 - 12/2026, o un solo mes: 03/2026.'); return; }
  const n = meses.filter(m => m.clave >= rango.desde && m.clave <= rango.hasta);
  if (!n.length) { ui.alert('No hay ventas entre ' + mmAaaa(rango.desde) + ' y ' + mmAaaa(rango.hasta) + '.'); return; }

  aviso('Preparando la copia...');
  const copia = crearCopiaMeses_(rango.desde, rango.hasta);
  const html =
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6">' +
    '<p>Copia lista: <b>' + escaparHtml_(copia.nombre) + '</b><br>' +
    '<span style="color:#5f6368">' + copia.filas + ' ventas · quedó guardada en tu Drive' +
    (copia.carpeta ? ' (carpeta "' + escaparHtml_(copia.carpeta) + '")' : '') + '</span></p>' +
    '<p><a href="' + copia.xlsx + '" target="_blank" style="display:inline-block;padding:8px 14px;background:#1e5631;' +
    'color:#fff;border-radius:4px;text-decoration:none">Descargar en Excel</a> &nbsp; ' +
    '<a href="' + copia.url + '" target="_blank">Abrir la copia en Google Sheets</a></p></div>';
  ui.showModalDialog(HtmlService.createHtmlOutput(html).setWidth(480).setHeight(190), 'Descargar meses');
}

function escaparHtml_(t) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Crea la planilla copia con los meses desde/hasta ('yyyy-MM'). Devuelve {id, url, xlsx, nombre, filas, carpeta}. */
function crearCopiaMeses_(desde, hasta) {
  const ss = SpreadsheetApp.getActive();
  const bonito = k => { const t = textoMes(k); return t.charAt(0) + t.slice(1).toLowerCase(); }; // "Octubre 2026"
  const nombre = ss.getName() + ' · ' + (desde === hasta ? bonito(desde) : bonito(desde) + ' a ' + bonito(hasta));
  const destino = SpreadsheetApp.create(nombre);
  const enRango = k => !!k && k >= desde && k <= hasta;
  let filas = 0;

  // Ventas ML y Ventas Woo: cada fila es del mes de su fecha; la banda del mes, del mes de la fila de abajo
  [PLAT_ML, PLAT_WC].forEach(plat => {
    const esq = ESQ[plat];
    const sh = ss.getSheetByName(esq.hoja);
    if (!sh) return;
    const copia = copiarHoja_(sh, destino);
    const n = copia.getLastRow() - 1;
    if (n < 1) return;
    const vals = copia.getRange(2, 1, n, esq.n).getValues();
    const claves = vals.map(f => (String(f[esq.col.id]).trim() && esFecha(f[esq.col.fecha]) ? claveMes(f[esq.col.fecha]) : null));
    for (let i = claves.length - 2; i >= 0; i--) if (claves[i] === null) claves[i] = claves[i + 1];
    filas += vals.filter((f, i) => String(f[esq.col.id]).trim() && enRango(claves[i])).length;
    borrarFilasFuera_(copia, claves.map(enRango));
  });

  // Ventas directas: por la fecha de cada venta
  const dir = ss.getSheetByName(HOJA_DIRECTAS);
  if (dir) {
    const copia = copiarHoja_(dir, destino);
    const n = copia.getLastRow() - 1;
    if (n >= 1) {
      const fechas = copia.getRange(2, DIR.FECHA, n, 1).getValues();
      const queda = fechas.map(f => esFecha(f[0]) && enRango(claveMes(f[0])));
      filas += queda.filter(Boolean).length;
      borrarFilasFuera_(copia, queda);
    }
  }

  // Resumen: las filas de cada mes tienen la fecha del mes en la columna A; la banda, el nombre del mes
  const res = ss.getSheetByName(HOJA_RESUMEN);
  if (res) {
    const copia = copiarHoja_(res, destino);
    copia.getRange(1, 10, Math.min(copia.getMaxRows(), 10), 1).clearContent(); // datos de sincronización
    const n = copia.getLastRow() - 1;
    if (n >= 1) {
      const col = copia.getRange(2, 1, n, 1).getValues();
      const claves = col.map(f => (esFecha(f[0]) ? claveMes(f[0]) : null));
      for (let i = claves.length - 2; i >= 0; i--) if (claves[i] === null) claves[i] = claves[i + 1];
      borrarFilasFuera_(copia, claves.map(enRango));
    }
  }

  // La hoja vacía con que nace la planilla nueva
  destino.getSheets().forEach(h => { if (h.getName() !== HOJA_RESUMEN && !/^Ventas /.test(h.getName())) destino.deleteSheet(h); });

  // A la misma carpeta de la planilla
  let carpeta = '';
  try {
    const padres = DriveApp.getFileById(ss.getId()).getParents();
    if (padres.hasNext()) {
      const f = padres.next();
      DriveApp.getFileById(destino.getId()).moveTo(f);
      carpeta = f.getName();
    }
  } catch (e) { /* queda en "Mi unidad" */ }

  return { id: destino.getId(), url: destino.getUrl(), nombre: nombre, filas: filas, carpeta: carpeta,
    xlsx: 'https://docs.google.com/spreadsheets/d/' + destino.getId() + '/export?format=xlsx' };
}

/** Copia una hoja a otra planilla con el mismo nombre (colores, formatos y columnas ocultas incluidos). */
function copiarHoja_(sh, destino) {
  const copia = sh.copyTo(destino);
  copia.setName(sh.getName());
  return copia;
}

/**
 * Borra las filas de datos (desde la fila 2) cuyo `queda[i]` es false, en bloques y de abajo hacia arriba
 * (así no se corren las filas que faltan por revisar).
 */
function borrarFilasFuera_(sh, queda) {
  let i = queda.length - 1;
  while (i >= 0) {
    if (queda[i]) { i--; continue; }
    let j = i;
    while (j - 1 >= 0 && !queda[j - 1]) j--;
    const desde = j + 2, cuantas = i - j + 1;
    if (desde === 2 && cuantas >= sh.getMaxRows() - 1) {
      sh.getRange(2, 1, cuantas, sh.getMaxColumns()).clear(); // no se puede borrar todas las filas
    } else {
      sh.deleteRows(desde, cuantas);
    }
    i = j - 1;
  }
}

/**
 * Menú: elimina de Ventas ML, Ventas Woo y Ventas directas todas las ventas desde el comienzo hasta el mes
 * elegido (incluido), para empezar de cero en la misma planilla. Esos meses quedan congelados y la fecha
 * de inicio pasa al mes siguiente: la sincronización nunca los vuelve a traer. El Historial de costos no cambia.
 */
function eliminarMeses() {
  const ui = SpreadsheetApp.getUi();
  const meses = mesesEnPlanilla_();
  if (!meses.length) { ui.alert('La planilla no tiene ventas.'); return; }
  const txt = pedir('Eliminar meses',
    'Se eliminan de Ventas ML, Ventas Woo y Ventas directas todas las ventas desde el comienzo hasta el mes ' +
    'que escribas (incluido). Antes descárgalos: Ventas → Meses → Descargar meses.\n\n' +
    'Meses en la planilla: ' + listaMeses_(meses) + '\n\nÚltimo mes a eliminar (mm/aaaa):', '');
  if (txt === null) return;
  const clave = leerMes(txt);
  if (!clave) { ui.alert('No entendí el mes. Escríbelo como mm/aaaa, por ejemplo 12/2026.'); return; }
  if (clave >= claveMes(new Date())) { ui.alert('Solo se pueden eliminar meses que ya terminaron.'); return; }
  const afectados = meses.filter(m => m.clave <= clave);
  if (!afectados.length) { ui.alert('No hay ventas hasta ' + mmAaaa(clave) + '.'); return; }
  const tot = afectados.reduce((a, m) => ({ ml: a.ml + m.ml, woo: a.woo + m.woo, dir: a.dir + m.dir }), { ml: 0, woo: 0, dir: 0 });
  const conf = ui.prompt('Confirmar eliminación',
    'Se eliminarán las ventas de: ' + afectados.map(m => mmAaaa(m.clave)).join(', ') + '\n' +
    '(' + tot.ml + ' filas de Mercado Libre, ' + tot.woo + ' de WooCommerce y ' + tot.dir + ' de Ventas directas).\n\n' +
    'Esos meses quedan congelados y la fecha de inicio pasa a ' +
    Utilities.formatDate(inicioMesSiguiente(clave), zona(), 'dd/MM/yyyy') + ', así no vuelven a cargarse.\n' +
    'Esto no se puede deshacer desde el menú (sí desde Archivo → Historial de versiones).\n\n' +
    'Escribe ELIMINAR para confirmar:', ui.ButtonSet.OK_CANCEL);
  if (conf.getSelectedButton() !== ui.Button.OK || conf.getResponseText().trim().toUpperCase() !== 'ELIMINAR') {
    ui.alert('No se eliminó nada.');
    return;
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  try {
    asegurarHojas();
    // primero congelar: así, aunque Google cortara el script a la mitad, nada de esos meses vuelve a cargarse
    if (congeladoHasta() < clave) guardarCongelado_(clave);
    const inicio = inicioMesSiguiente(clave);
    if (fechaInicio() < inicio) props().setProperty('FECHA_INICIO', inicio.toISOString());
    [PLAT_ML, PLAT_WC].forEach(p => {
      const quedan = leerRegistros(p).filter(r => !esFecha(r.fecha) || claveMes(r.fecha) > clave);
      reconstruir(p, quedan, null, { reemplazar: true });
    });
    directasEliminarHasta_(clave);
    construirResumen();
  } finally {
    lock.releaseLock();
  }
  ui.alert('Listo: se eliminaron las ventas hasta ' + mmAaaa(clave) + '.\n\n' +
    'Quedan congelados hasta ' + mmAaaa(congeladoHasta()) + ' y la fecha de inicio es ' +
    Utilities.formatDate(fechaInicio(), zona(), 'dd/MM/yyyy') + '. El Historial de costos no cambió.');
}

/**
 * Menú: borra Ventas ML y Ventas Woo (y sus copias "(anterior ...)"), y deja todo listo para volver a cargar
 * las ventas de Mercado Libre y WooCommerce desde la fecha que elijas. Opcionalmente también Ventas directas.
 * No toca el Historial de costos ni la conexión con la planilla de costos.
 * Las hojas antiguas se borran de a 10 por vez (borrar muchas de una vez hace que Google tarde demasiado):
 * si quedan, se vuelve a usar la misma opción y sigue sin preguntar de nuevo.
 */
function empezarDeCero() {
  const ui = SpreadsheetApp.getUi();
  const p = props();
  const ss = SpreadsheetApp.getActive();
  let pendiente = p.getProperty('REINICIO_PENDIENTE'); // '' (no) | 'ml-woo' | 'todo'
  let fecha = null;
  if (!pendiente) {
    const txt = pedir('Empezar de cero',
      'Se borran las hojas Ventas ML y Ventas Woo (y todas sus copias "(anterior ...)") y se vuelven a cargar ' +
      'las ventas de Mercado Libre y WooCommerce desde la fecha que elijas.\n\n' +
      'No se tocan el Historial de costos ni la conexión con la planilla de costos.\n\n' +
      'Desde qué fecha cargar ventas (dd/mm/aaaa):', '01/12/2026');
    if (txt === null) return;
    const m = String(txt).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) { ui.alert('Formato no válido. Usa dd/mm/aaaa, por ejemplo 01/12/2026.'); return; }
    fecha = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 0, 0, 0);
    const dir = pedir('Empezar de cero', '¿También borrar Ventas directas? Esa hoja la llenas a mano: lo que borres ' +
      'no se puede volver a cargar. Escribe si o no:', 'no');
    if (dir === null) return;
    const conDirectas = /^s/i.test(String(dir).trim());
    const conf = ui.prompt('Confirmar',
      'Se borrarán Ventas ML, Ventas Woo' + (conDirectas ? ', Ventas directas' : '') + ' y sus copias "(anterior ...)".\n' +
      'Lo que escribiste a mano en ellas (Situación, Notas, costos de envío, etc.) se pierde.\n' +
      'Después se cargan las ventas desde el ' + m[1] + '/' + m[2] + '/' + m[3] + ' con "Sincronizar todo".\n\n' +
      'Escribe BORRAR para confirmar:', ui.ButtonSet.OK_CANCEL);
    if (conf.getSelectedButton() !== ui.Button.OK || conf.getResponseText().trim().toUpperCase() !== 'BORRAR') {
      ui.alert('No se borró nada.');
      return;
    }
    pendiente = conDirectas ? 'todo' : 'ml-woo';
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  let quedan = 0;
  try {
    const hojas = [ESQ[PLAT_ML].hoja, ESQ[PLAT_WC].hoja].concat(pendiente === 'todo' ? [HOJA_DIRECTAS] : []);
    if (fecha) {
      // 1) fecha de inicio y sincronización desde cero
      p.setProperty('FECHA_INICIO', fecha.toISOString());
      ['ML_ULTIMA', 'WC_ULTIMA', 'WC_CURSOR', 'FORZAR_DESDE'].forEach(k => p.deleteProperty(k));
      guardarCongelado_('');
      // 2) hojas nuevas y vacías en lugar de las actuales
      hojas.forEach(n => { const h = ss.getSheetByName(n); if (h && ss.getSheets().length > 1) ss.deleteSheet(h); });
      SpreadsheetApp.flush();
      [[PLAT_ML, 'ML_ULTIMA'], [PLAT_WC, 'WC_ULTIMA']].forEach(([plat, prop], idx) => asegurarHojaVentas_(ss, plat, prop, idx));
      if (pendiente === 'todo') crearHojaDirectas(ss);
      hojas.forEach(n => p.setProperty('MIGRACION ' + n, 'lista')); // nada que recuperar de las copias
      p.setProperty('REINICIO_PENDIENTE', pendiente);
      SpreadsheetApp.flush();
    }
    // 3) copias "(anterior ...)" de esas hojas: de a 10 por vez
    const copias = ss.getSheets().filter(h => hojas.some(n => h.getName() !== n && h.getName().indexOf(n + ' (') === 0));
    copias.slice(0, 10).forEach(h => { if (ss.getSheets().length > 1) ss.deleteSheet(h); });
    SpreadsheetApp.flush();
    quedan = Math.max(0, copias.length - 10);
    if (!quedan) {
      p.deleteProperty('REINICIO_PENDIENTE');
      asegurarHojas();
      construirResumen();
    }
  } catch (e) {
    if (esTiempoAgotado_(e)) {
      ui.alert('Google tardó demasiado en responder. Vuelve a usar "Empezar de cero desde una fecha": sigue donde quedó ' +
        '(no vuelve a preguntar).');
      return;
    }
    throw e;
  } finally {
    lock.releaseLock();
  }
  ui.alert(quedan
    ? 'Se borraron 10 hojas antiguas y quedan ' + quedan + '. Vuelve a usar "Empezar de cero desde una fecha" para seguir ' +
      '(no vuelve a preguntar).'
    : 'Listo: las hojas quedaron vacías y la fecha de inicio es ' + Utilities.formatDate(fechaInicio(), zona(), 'dd/MM/yyyy') +
      '.\n\nAhora usa "Sincronizar todo". Puede que tengas que usarlo varias veces hasta que diga "Sincronización completa" ' +
      '(cada vez carga lo que alcanza en unos minutos). La sincronización automática también va avanzando sola.');
}

/** Quita de Ventas directas las ventas con fecha hasta el mes `clave` (las filas sin fecha se mantienen). */
function directasEliminarHasta_(clave) {
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_DIRECTAS);
  if (!sh || sh.getLastRow() < 2 || !directasTieneFormatoActual(sh)) return;
  const n = sh.getLastRow() - 1;
  const vals = sh.getRange(2, 1, n, DIR_NCOLS).getValues();
  const quedan = vals.filter(f => !esFecha(f[DIR.FECHA - 1]) || claveMes(f[DIR.FECHA - 1]) > clave);
  if (quedan.length === vals.length) return;
  // se escribe encima y después se limpia lo que sobra (los colores son reglas de la hoja: no se pierden)
  if (quedan.length) sh.getRange(2, 1, quedan.length, DIR_NCOLS).setValues(quedan);
  sh.getRange(2 + quedan.length, 1, n - quedan.length, DIR_NCOLS).clearContent();
}

// ==================================================================
//  AJUSTES Y AUTOMATIZACIÓN
// ==================================================================
function configurarFechaInicio() {
  const ui = SpreadsheetApp.getUi();
  const actual = Utilities.formatDate(fechaInicio(), zona(), 'dd/MM/yyyy');
  const txt = pedir('Fecha de inicio',
    'Desde qué fecha cargar ventas (dd/mm/aaaa). Las siguientes sincronizaciones volverán a revisar desde esa fecha:',
    actual);
  if (txt === null) return;
  const m = txt.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) { ui.alert('Formato no válido. Usa dd/mm/aaaa, por ejemplo 01/10/2026.'); return; }
  const fecha = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 0, 0, 0);
  const p = props();
  p.setProperty('FECHA_INICIO', fecha.toISOString());
  p.deleteProperty('ML_ULTIMA');
  p.deleteProperty('WC_ULTIMA');
  p.deleteProperty('WC_CURSOR');
  ui.alert('Listo. Usa "Sincronizar todo".');
}

function configurarCostoFlex() {
  const ui = SpreadsheetApp.getUi();
  const txt = pedir('Costo de despacho Flex',
    'Cuánto te cuesta despachar cada envío Flex (solo números, ej: 2800). Se aplica a los envíos que se lean desde ahora:',
    String(costoFlex()));
  if (txt === null) return;
  const v = Math.abs(Number(String(txt).replace(/[^\d.,-]/g, '').replace(',', '.')));
  if (isNaN(v)) { ui.alert('Valor no válido.'); return; }
  props().setProperty('FLEX_COSTO', String(v));
  ui.alert('Listo: ' + v + ' por envío Flex.');
}

function activarAutomatico() {
  desactivarAutomatico(true);
  ScriptApp.newTrigger('sincronizar').timeBased().everyHours(1).create();
  SpreadsheetApp.getUi().alert('Sincronización automática activada: se ejecutará cada hora.');
}

function desactivarAutomatico(silencioso) {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sincronizar')
    .forEach(t => ScriptApp.deleteTrigger(t));
  if (silencioso !== true) SpreadsheetApp.getUi().alert('Sincronización automática desactivada.');
}

// ==================================================================
//  UTILIDADES
// ==================================================================
function props() { return PropertiesService.getScriptProperties(); }
let ZONA_ = null; // se lee una vez por ejecución (se usa en cada fila)
function zona() { if (!ZONA_) ZONA_ = SpreadsheetApp.getActive().getSpreadsheetTimeZone(); return ZONA_; }
function esFecha(x) { return !!x && typeof x.getTime === 'function' && !isNaN(x.getTime()); }
function num(x) { return (x === '' || x === null || x === undefined || isNaN(Number(x))) ? 0 : Number(x); }

function costoFlex() {
  const v = props().getProperty('FLEX_COSTO');
  return v === null || v === '' ? COSTO_FLEX_DEFECTO : Number(v);
}

function fechaInicio() {
  const guardada = props().getProperty('FECHA_INICIO');
  return guardada ? new Date(guardada) : FECHA_INICIO_DEFECTO;
}

function letra(i) {
  let s = '', n = i + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function isoML(d) {
  return Utilities.formatDate(d, 'GMT', "yyyy-MM-dd'T'HH:mm:ss.SSS") + '-00:00';
}

/** Primer día del mes a mediodía: así la fecha no cambia de mes por diferencias de zona horaria. */
function mesFecha(fecha, tz) {
  const y = Number(Utilities.formatDate(fecha, tz, 'yyyy'));
  const m = Number(Utilities.formatDate(fecha, tz, 'MM'));
  return new Date(y, m - 1, 1, 12, 0, 0);
}

function etiquetaMes(fecha, tz) {
  const m = Number(Utilities.formatDate(fecha, tz, 'MM'));
  return MESES[m - 1] + ' ' + Utilities.formatDate(fecha, tz, 'yyyy');
}

function inicioDia(fecha) {
  const tz = zona();
  return new Date(
    Number(Utilities.formatDate(fecha, tz, 'yyyy')),
    Number(Utilities.formatDate(fecha, tz, 'MM')) - 1,
    Number(Utilities.formatDate(fecha, tz, 'dd')), 0, 0, 0);
}

function pedir(titulo, mensaje, actual, secreto) {
  const ui = SpreadsheetApp.getUi();
  const extra = actual ? (secreto ? '\n(Ya hay uno guardado: deja vacío para mantenerlo)' : '\n(Actual: ' + actual + ')') : '';
  const r = ui.prompt(titulo, mensaje + extra, ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  const t = r.getResponseText().trim();
  return t || actual || '';
}

function aviso(texto) {
  try { SpreadsheetApp.getActive().toast(texto, 'Ventas', 10); } catch (e) { console.log(texto); }
}

// ==================================================================
//  VENTAS DIRECTAS (hoja manual, independiente del Historial de costos)
// ==================================================================
// Visibles: A Fecha | B Cliente | C Producto | D Cantidad | E Cantidad total (unidades) | F Precio unit. |
//           G Venta total | H Medio de pago | I Envío (costo) | J Costo total | K Ganancia | L Documento |
//           M Folio | N Boleta/Factura anulada | O Situación | P Notas | Q Pérdida / costo extra
// Ocultas:  R Comisión | S Anulada
// Ganancia = Venta total − Comisión − Envío − Costo total − Pérdida
// (si en Situación dice CANCELACIÓN / DEVOLUCIÓN, la Ganancia es −Pérdida).
// Costo total: lo escribes tú en cada venta. Esta hoja no lee ni escribe el Historial de costos
// ni la planilla de costos: cada venta directa tiene su propio precio y su propio costo.
const DIR = { FECHA: 1, CLIENTE: 2, PRODUCTO: 3, CANT: 4, CANT_TOTAL: 5, PRECIO: 6, VENTA: 7, MEDIO: 8,
  ENVIO: 9, COSTO_T: 10, GANANCIA: 11, DOC: 12, FOLIO: 13, BOLETA_ANULADA: 14, SITUACION: 15, NOTAS: 16,
  PERDIDA: 17, COMISION: 18, ANULADA: 19 };
const DIR_NCOLS = 19;
const DIR_VISIBLES = 17;
const DIR_ENCABEZADOS = ['Fecha', 'Cliente', 'Producto', 'Cantidad', 'Cantidad total', 'Precio unit.',
  'Venta total', 'Medio de pago', 'Envío (costo)', 'Costo total', 'Ganancia', 'Documento', 'Folio',
  'Boleta/Factura anulada', 'Situación', 'Notas', 'Pérdida / costo extra', 'Comisión', 'Anulada'];

function directasTieneFormatoActual(sh) {
  const enc = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), DIR_NCOLS)).getValues()[0].map(String);
  return enc.slice(0, DIR_NCOLS).join('|') === DIR_ENCABEZADOS.join('|') && !enc.slice(DIR_NCOLS).some(Boolean);
}

function crearHojaDirectas(ss, posicion) {
  const sh = ss.insertSheet(HOJA_DIRECTAS, posicion !== undefined ? posicion : Math.min(3, ss.getSheets().length));
  props().deleteProperty('TEMA_VERSION');
  asegurarColumnas_(sh, DIR_NCOLS);
  sh.getRange(1, 1, 1, DIR_NCOLS).setValues([DIR_ENCABEZADOS]);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(3);
  sh.setColumnWidth(DIR.CLIENTE, 180);
  sh.setColumnWidth(DIR.PRODUCTO, 300);
  sh.setColumnWidth(DIR.SITUACION, 190);
  sh.setColumnWidth(DIR.NOTAS, 260);
  sh.hideColumns(DIR_VISIBLES + 1, DIR_NCOLS - DIR_VISIBLES);

  const filas = sh.getMaxRows() - 1;
  const r = col => sh.getRange(2, col, filas, 1);
  r(DIR.FECHA).setNumberFormat('dd/MM/yyyy');
  r(DIR.CANT).setNumberFormat('0');
  r(DIR.CANT_TOTAL).setNumberFormat('0');
  [DIR.PRECIO, DIR.VENTA, DIR.ENVIO, DIR.COSTO_T, DIR.GANANCIA, DIR.PERDIDA, DIR.COMISION]
    .forEach(c => r(c).setNumberFormat(FORMATO_DINERO));
  r(DIR.FOLIO).setNumberFormat('@');
  r(DIR.BOLETA_ANULADA).setNumberFormat('@');
  r(DIR.NOTAS).setNumberFormat('@');
  r(DIR.MEDIO).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(['Efectivo', 'Transferencia', 'Débito / Crédito', 'Mercado Pago', 'Otro'], true)
    .setAllowInvalid(true).build());
  estiloDirectas(sh);
  return sh;
}

/** Colores: encabezado gris, filas alternadas, primera venta del mes destacada y anuladas en rojo. */
function estiloDirectas(sh) {
  if (!directasTieneFormatoActual(sh)) return;
  const filas = Math.max(sh.getMaxRows() - 1, 1);
  const t = TEMA[PLAT_DIR];
  sh.getRange(1, 1, 1, DIR_NCOLS).setFontWeight('bold').setBackground(t.encabezado)
    .setFontColor(t.encabezadoTxt).setWrap(true);
  sh.setTabColor(t.pestana);
  sh.getRange(2, DIR.PRODUCTO, filas, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.getRange(2, DIR.CLIENTE, filas, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.getRange(2, DIR.NOTAS, filas, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP).clearDataValidations();
  sh.getRange(2, DIR.DOC, filas, 1).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(OPCIONES_DOCUMENTO.concat(['Sin documento']), true).setAllowInvalid(true).build());
  sh.getRange(2, DIR.SITUACION, filas, 1).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(OPCIONES_SITUACION_DIR, true).setAllowInvalid(true).build());
  const todo = sh.getRange(2, 1, filas, DIR_VISIBLES);
  const col = n => letra(n - 1); // letra de una columna de esta hoja
  const L = col(DIR.DOC), O = col(DIR.SITUACION), S = col(DIR.ANULADA), J = col(DIR.COSTO_T);
  // Reglas sin comas (funcionan con cualquier configuración regional)
  // (el orden importa: la primera regla que se cumple define el color de cada celda)
  sh.setConditionalFormatRules([
    // Nota de crédito: solo la celda Documento en rojo
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$' + L + '2="' + DOC_NC + '"')
      .setBackground(COLOR_NC).setFontColor(COLOR_NC_TXT).setBold(true)
      .setRanges([sh.getRange(2, DIR.DOC, filas, 1)]).build(),
    // CLIENTE QUIERE FACTURA: Situación siempre en naranjo
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$' + O + '2="' + MARCA_FACTURA + '"')
      .setBackground(COLOR_FACTURA).setRanges([sh.getRange(2, DIR.SITUACION, filas, 1)]).build(),
    // ... y Documento/Folio en naranjo mientras no sea Factura
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=($' + O + '2="' + MARCA_FACTURA + '")*($' + L + '2<>"Factura")')
      .setBackground(COLOR_FACTURA).setRanges([sh.getRange(2, DIR.DOC, filas, 2)]).build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$' + S + '2=TRUE')
      .setBackground(COLOR.rojaFondo).setFontColor(COLOR.rojaTxt).setBold(true).setRanges([todo]).build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=ISNUMBER($A2)*($C2<>"")*($' + J + '2="")')
      .setBackground(COLOR.amarillo).setRanges([sh.getRange(2, DIR.COSTO_T, filas, 1)]).build(),
    // CAMBIO DE PRODUCTO: toda la fila en azul
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$' + O + '2="' + MARCA_CAMBIO + '"')
      .setBackground(COLOR_CAMBIO).setFontColor(COLOR_CAMBIO_TXT).setRanges([todo]).build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=ISNUMBER($A2)*((YEAR($A2)*12+MONTH($A2))<>(YEAR(N($A1))*12+MONTH(N($A1))))')
      .setBackground(t.inicioMes).setBold(true).setRanges([todo]).build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=ISEVEN(ROW())')
      .setBackground(t.tintes[1]).setRanges([todo]).build()
  ]);
}

/**
 * Pasa una hoja de Ventas directas de una versión anterior al formato nuevo (no se pierde nada):
 * la hoja antigua queda guardada como "Ventas directas (anterior ...)". El Costo total que se veía
 * queda escrito en cada venta; las marcas de Notas pasan a Situación y el resto queda en Notas.
 */
function migrarDirectas(ss, vieja) {
  const pos = vieja.getIndex() - 1;
  let origen = vieja;
  if (vieja.getLastRow() === 0) {
    // hoja completamente vacía: quedó así porque una actualización se cortó; los datos están en la copia
    origen = mejorCopiaDirectas_();
    ss.deleteSheet(vieja);
  } else {
    vieja.setName(nombreLibre_(HOJA_DIRECTAS + ' (anterior ' + Utilities.formatDate(new Date(), zona(), 'dd-MM HH:mm') + ')'));
  }
  const sh = crearHojaDirectas(ss, pos);
  SpreadsheetApp.flush();
  if (origen) escribirDirectasDesde_(sh, origen);
  return sh;
}

/** La copia "Ventas directas (anterior ...)" con más filas, o null. */
function mejorCopiaDirectas_() {
  let mejor = null;
  SpreadsheetApp.getActive().getSheets().forEach(h => {
    const n = h.getName();
    if (n === HOJA_DIRECTAS || n.indexOf(HOJA_DIRECTAS) < 0 || h.getLastRow() < 2) return;
    if (!mejor || h.getLastRow() > mejor.getLastRow()) mejor = h;
  });
  return mejor;
}

/** Escribe en la hoja de Ventas directas (formato actual) las ventas de otra hoja, de cualquier versión. */
function escribirDirectasDesde_(sh, vieja) {
  const ultima = vieja.getLastRow(), cols = Math.max(vieja.getLastColumn(), 1);
  const enc = vieja.getRange(1, 1, 1, cols).getValues()[0].map(String);
  const filas = ultima >= 2 ? vieja.getRange(2, 1, ultima - 1, cols).getValues() : [];
  const col = t => enc.indexOf(t);
  const dato = (f, t) => (col(t) >= 0 ? f[col(t)] : '');
  const conSituacion = col('Situación') >= 0;
  const salida = filas
    .filter(f => esFecha(dato(f, 'Fecha')) || String(dato(f, 'Producto')).trim())
    .map(f => {
      const n = Array(DIR_NCOLS).fill('');
      const cant = dato(f, 'Cantidad');
      let venta = dato(f, 'Venta total') !== '' ? dato(f, 'Venta total') : dato(f, 'Venta');
      let precio = dato(f, 'Precio unit.');
      if (venta === '' && cant !== '' && precio !== '') venta = num(cant) * num(precio);
      if (precio === '' && venta !== '' && num(cant)) precio = Math.round(num(venta) / num(cant));
      // Situación y Notas: en versiones anteriores todo iba en Notas (y antes, la anulación en "Estado")
      let sit = String(dato(f, 'Situación') || ''), notas = String(dato(f, 'Notas') || '');
      if (!conSituacion) {
        const sep = separarNotas(notas);
        sit = sep.situacion;
        notas = [sep.notas, sep.detalle].filter(Boolean).join(' · ');
        if (esMarcaAnulada(String(dato(f, 'Estado'))) && !esMarcaAnulada(sit)) sit = sit ? MARCA_ANULADA + ' · ' + sit : MARCA_ANULADA;
      }
      // "Documento / Folio" antiguo: si es un número va a Folio; si no, a Documento
      let doc = dato(f, 'Documento'), folio = dato(f, 'Folio');
      const df = String(dato(f, 'Documento / Folio')).trim();
      if (df) { if (/^\d+$/.test(df)) folio = folio || df; else doc = doc || df; }
      n[DIR.FECHA - 1] = dato(f, 'Fecha');
      n[DIR.CLIENTE - 1] = dato(f, 'Cliente');
      n[DIR.PRODUCTO - 1] = dato(f, 'Producto');
      n[DIR.CANT - 1] = cant;
      n[DIR.CANT_TOTAL - 1] = dato(f, 'Cantidad total') !== '' ? dato(f, 'Cantidad total') : cant;
      n[DIR.PRECIO - 1] = precio;
      n[DIR.VENTA - 1] = venta;
      n[DIR.MEDIO - 1] = dato(f, 'Medio de pago');
      n[DIR.ENVIO - 1] = dato(f, 'Envío (costo)');
      n[DIR.COSTO_T - 1] = dato(f, 'Costo total'); // el costo que se veía queda fijo en la venta
      n[DIR.DOC - 1] = doc;
      n[DIR.FOLIO - 1] = String(folio || '');
      n[DIR.BOLETA_ANULADA - 1] = String(dato(f, 'Boleta/Factura anulada') || dato(f, 'Boleta anulada') || '');
      n[DIR.SITUACION - 1] = sit;
      n[DIR.NOTAS - 1] = notas;
      n[DIR.PERDIDA - 1] = dato(f, 'Pérdida / costo extra');
      n[DIR.COMISION - 1] = dato(f, 'Comisión');
      const calc = directasCalcular(n);
      n[DIR.GANANCIA - 1] = calc.ganancia;
      n[DIR.ANULADA - 1] = calc.anulada;
      return n;
    });
  if (!salida.length) return;
  if (sh.getMaxRows() < salida.length + 1) sh.insertRowsAfter(sh.getMaxRows(), salida.length + 1 - sh.getMaxRows());
  sh.getRange(2, 1, salida.length, DIR_NCOLS).setValues(salida);
  SpreadsheetApp.flush();
}

/** Ganancia y si está anulada, para una fila (f = arreglo de la fila). El Costo total es el que escribiste. */
function directasCalcular(f) {
  const v = col => f[col - 1];
  const anulada = esMarcaAnulada(v(DIR.SITUACION));
  let ganancia = '';
  if (esFecha(v(DIR.FECHA)) || v(DIR.VENTA) !== '') {
    const perdida = Math.abs(num(v(DIR.PERDIDA)));
    ganancia = anulada ? (perdida ? -perdida : 0)
      : Math.round(num(v(DIR.VENTA)) - num(v(DIR.COMISION)) - num(v(DIR.ENVIO)) - num(v(DIR.COSTO_T)) - perdida);
  }
  return { ganancia: ganancia, anulada: anulada };
}

/** Al editar: fecha automática, Precio unit. ↔ Venta total, y Ganancia. */
function directasOnEdit(sh, rango) {
  if (!directasTieneFormatoActual(sh)) return;
  const fila1 = Math.max(rango.getRow(), 2);
  const nFilas = rango.getLastRow() - fila1 + 1;
  if (nFilas <= 0) return;
  const c1 = rango.getColumn(), c2 = rango.getLastColumn();
  const toca = col => c1 <= col && c2 >= col;
  // Notas es texto libre: escribir ahí no recalcula nada
  if (c1 === DIR.NOTAS && c2 === DIR.NOTAS) return false;
  const vals = sh.getRange(fila1, 1, nFilas, DIR_NCOLS).getValues();

  vals.forEach((f, i) => {
    const fila = fila1 + i;
    const set = (col, valor) => { f[col - 1] = valor; sh.getRange(fila, col).setValue(valor); };
    const nombre = String(f[DIR.PRODUCTO - 1]).trim();
    const vacia = !nombre && f[DIR.VENTA - 1] === '' && f[DIR.CANT - 1] === '';
    if (vacia && !esFecha(f[DIR.FECHA - 1])) {
      sh.getRange(fila, DIR.GANANCIA).setValue('');
      sh.getRange(fila, DIR.ANULADA).setValue('');
      return;
    }
    // Fecha automática: al escribir un producto con la fecha vacía, se pone la de hoy
    if (nombre && f[DIR.FECHA - 1] === '') set(DIR.FECHA, inicioDia(new Date()));
    // Cantidades: si no pones Cantidad total, se usa la misma Cantidad (1 producto = 1 unidad)
    if (toca(DIR.CANT) && f[DIR.CANT - 1] !== '' && f[DIR.CANT_TOTAL - 1] === '') set(DIR.CANT_TOTAL, f[DIR.CANT - 1]);
    // Precios: Precio unit. × Cantidad = Venta total (o al revés si escribes el total)
    const q = num(f[DIR.CANT - 1]);
    if ((toca(DIR.PRECIO) || toca(DIR.CANT)) && f[DIR.PRECIO - 1] !== '' && q) {
      set(DIR.VENTA, Math.round(num(f[DIR.PRECIO - 1]) * q));
    } else if (toca(DIR.VENTA) && f[DIR.VENTA - 1] !== '' && q) {
      set(DIR.PRECIO, Math.round(num(f[DIR.VENTA - 1]) / q));
    }
    const calc = directasCalcular(f);
    sh.getRange(fila, DIR.GANANCIA).setValue(calc.ganancia);
    sh.getRange(fila, DIR.ANULADA).setValue(calc.anulada);
  });
}

/** Filas de ventas directas para el Resumen. */
function directasFilas() {
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_DIRECTAS);
  if (!sh || sh.getLastRow() < 2 || !directasTieneFormatoActual(sh)) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, DIR_NCOLS).getValues()
    .filter(f => esFecha(f[DIR.FECHA - 1]))
    .map(f => {
      const calc = directasCalcular(f);
      return { fecha: f[DIR.FECHA - 1], tipo: calc.anulada ? 'ANULADA' : 'VENTA', venta: num(f[DIR.VENTA - 1]),
        ganancia: num(calc.ganancia), perdida: Math.abs(num(f[DIR.PERDIDA - 1])) };
    });
}

// ==================================================================
//  CONEXIÓN CON LA PLANILLA DE COSTOS (otro Google Sheets)
// ==================================================================
/** Menú: guarda la planilla de costos de donde se leen los PMP. */
function conectarPlanillaCostos() {
  const ui = SpreadsheetApp.getUi();
  const p = props();
  const actual = p.getProperty('COSTOS_ID');
  const txt = pedir('Planilla de costos',
    'Pega la dirección (URL) de tu planilla de costos de Google Sheets:',
    actual ? 'https://docs.google.com/spreadsheets/d/' + actual : '');
  if (txt === null) return;
  const m = String(txt).match(/\/d\/([a-zA-Z0-9_-]{20,})/) || String(txt).trim().match(/^([a-zA-Z0-9_-]{20,})$/);
  if (!m) { ui.alert('No reconocí la dirección. Cópiala completa desde la barra del navegador.'); return; }
  let ext, pmp;
  try {
    ext = SpreadsheetApp.openById(m[1]);
    pmp = leerPmpExterno_(ext);
  } catch (e) {
    ui.alert('No pude leer esa planilla: ' + e.message);
    return;
  }
  p.setProperty('COSTOS_ID', m[1]);
  ui.alert('Conectada: "' + ext.getName() + '" (' + Object.keys(pmp).length + ' SKU con PMP).\n\n' +
    'Si tus ventas de WooCommerce todavía tienen el ID de producto, usa primero "Pasar WooCommerce de ID a SKU". ' +
    'Después usa "Traer costos de la planilla de costos".');
}

/** Menú: trae los costos ahora y recalcula las ventas. */
function traerCostos() {
  const ui = SpreadsheetApp.getUi();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  let r;
  try {
    asegurarHojas();
    r = traerCostosDePlanilla_();
    if (r.ok) { ordenarHistorial(); recalcularCostos(); construirResumen(); }
  } finally {
    lock.releaseLock();
  }
  if (!r.ok) { ui.alert(r.motivo); return; }
  let msg = 'Costos traídos de la planilla de costos (PMP ' + (COSTOS_CON_IVA ? 'con' : 'sin') + ' IVA).\n\n' +
    '• Productos que no tenían costo y se completaron: ' + r.llenadas + '\n' +
    '• Productos con costo nuevo (vigente desde hoy): ' + r.cambios + '\n' +
    '• Productos sin cambios: ' + r.iguales;
  if (r.sinCosto.length) {
    msg += '\n\nVendidos que siguen sin costo (no están en la planilla de costos o no tienen PMP): ' + r.sinCosto.length +
      '\n' + r.sinCosto.slice(0, 12).join('\n') + (r.sinCosto.length > 12 ? '\n…' : '');
  }
  ui.alert(msg);
}

/**
 * Lee el PMP de cada SKU en la planilla de costos y lo pasa al Historial (solo Mercado Libre y WooCommerce):
 * - producto sin costo: se completa (aplica a todas sus ventas);
 * - PMP distinto al costo vigente: fila nueva con "Vigente desde" = hoy (las ventas anteriores no cambian);
 * - si el PMP no cambió desde la última vez, no se toca (así se respeta un costo que cambiaste a mano).
 * Devuelve {ok, motivo, llenadas, cambios, iguales, sinCosto}.
 */
function traerCostosDePlanilla_() {
  const id = props().getProperty('COSTOS_ID');
  if (!id) return { ok: false, motivo: 'Primero usa "Conectar planilla de costos".' };
  props().setProperty('COSTOS_INTENTO_TS', String(Date.now()));
  const ext = SpreadsheetApp.openById(id);
  const fuente = {};
  const pmp = leerPmpExterno_(ext, fuente);
  const origenDe = origenesPmp_(ext);
  const ahora = new Date();
  const hist = SpreadsheetApp.getActive().getSheetByName(HOJA_COSTOS);
  const res = { ok: true, llenadas: 0, cambios: 0, iguales: 0, sinCosto: [] };
  if (!hist || hist.getLastRow() < 2) return res;
  const n = hist.getLastRow() - 1;
  const vals = hist.getRange(2, 1, n, HIST_COLS).getValues();
  const anterior = leerMapaGrande_('COSTOS_SYNC'); // PMP traído la vez anterior, por SKU
  const hoy = inicioDia(new Date());
  const tieneCosto = v => v !== '' && v !== null && !isNaN(Number(v));

  const grupos = {};
  vals.forEach((f, i) => {
    const plat = String(f[0]).trim(), llave = String(f[1]).trim();
    if ((plat !== PLAT_ML && plat !== PLAT_WC) || !llave) return; // Ventas directas no se conecta
    const k = plat + '|' + llave;
    if (!grupos[k]) grupos[k] = { plat: plat, llave: llave, producto: f[2], filas: [] };
    grupos[k].filas.push({ i: i, costo: f[3], t: esFecha(f[4]) ? f[4].getTime() : 0 });
  });

  const nuevas = [];
  let cambiado = false;
  Object.keys(grupos).forEach(k => {
    const g = grupos[k];
    const sku = normSku_(g.llave);
    const c = pmp[sku];
    const origen = origenDe(fuente[sku]);
    const marcar = i => { vals[i][HC.ORIGEN - 1] = origen; vals[i][HC.FECHA - 1] = ahora; };
    const conCosto = g.filas.filter(x => tieneCosto(x.costo)).sort((a, b) => a.t - b.t);
    if (c === undefined) {
      if (!conCosto.length) res.sinCosto.push(g.plat + ': ' + g.llave);
      return;
    }
    if (!conCosto.length) {
      vals[g.filas[0].i][3] = c; // producto nuevo sin costo: aplica a todas sus ventas
      vals[g.filas[0].i][4] = VIGENTE_TODAS;
      marcar(g.filas[0].i);
      res.llenadas++;
      cambiado = true;
      return;
    }
    const vigente = conCosto[conCosto.length - 1];
    if (Math.round(Number(vigente.costo)) === c) {
      res.iguales++;
      // ya era el PMP (por ejemplo, de antes de esta versión): se anota de dónde sale
      if (!String(vals[vigente.i][HC.ORIGEN - 1]).trim()) { marcar(vigente.i); cambiado = true; }
      return;
    }
    if (anterior[sku] === c) { res.iguales++; return; } // lo cambiaste a mano y el PMP no se movió
    if (vigente.t === hoy.getTime()) {
      vals[vigente.i][3] = c; // ya había una fila de hoy: se actualiza en vez de agregar otra
      marcar(vigente.i);
    } else {
      nuevas.push([g.plat, g.llave, g.producto, c, hoy, '', origen, ahora]);
    }
    res.cambios++;
    cambiado = true;
  });

  if (cambiado) hist.getRange(2, HC.COSTO, n, HIST_COLS - 3).setValues(vals.map(f => f.slice(3)));
  if (nuevas.length) {
    const ini = hist.getLastRow() + 1;
    hist.getRange(ini, 2, nuevas.length, 1).setNumberFormat('@');
    hist.getRange(ini, 1, nuevas.length, HIST_COLS).setValues(nuevas);
    hist.getRange(ini, 4, nuevas.length, 1).setNumberFormat(FORMATO_DINERO);
    hist.getRange(ini, 5, nuevas.length, 1).setNumberFormat('dd/MM/yyyy');
  }
  guardarMapaGrande_('COSTOS_SYNC', pmp);
  props().setProperty('ULTIMA_SYNC_COSTOS', Utilities.formatDate(new Date(), zona(), 'dd/MM/yyyy HH:mm'));
  props().setProperty('COSTOS_TS', String(Date.now()));
  props().deleteProperty('COSTOS_INTENTO_TS');
  if (cambiado || nuevas.length) pintarHistorial();
  return res;
}

/** PMP por SKU de la planilla de costos (hojas Costos y Packs). Si das `fuente`, anota de qué hoja salió cada SKU. */
function leerPmpExterno_(ext, fuente) {
  const col = COSTOS_CON_IVA ? 3 : 2; // índice: C = PMP neto, D = PMP c/IVA
  const out = {};
  COSTOS_HOJAS.forEach(([nombre, primera]) => {
    const sh = ext.getSheetByName(nombre);
    if (!sh || sh.getLastRow() < primera) return;
    sh.getRange(primera, 1, sh.getLastRow() - primera + 1, 4).getValues().forEach(f => {
      const sku = normSku_(f[0]);
      const v = f[col];
      if (sku && v !== '' && !isNaN(Number(v)) && Number(v) > 0) {
        out[sku] = Math.round(Number(v));
        if (fuente) fuente[sku] = nombre;
      }
    });
  });
  if (!Object.keys(out).length) throw new Error('no encontré PMP en las hojas Costos y Packs de la planilla de costos.');
  return out;
}

/** Texto de "Origen del costo" según la hoja: incluye con o sin IVA y cuántas compras usa el PMP. */
function origenesPmp_(ext) {
  let compras = '';
  try {
    const sh = ext.getSheetByName('Costos');
    const v = sh ? Number(sh.getRange('C2').getValue()) : 0;
    if (v >= 1 && v <= 10) compras = ' · últ. ' + v + (v === 1 ? ' compra' : ' compras');
  } catch (e) { /* sin el dato, solo se omite */ }
  const iva = COSTOS_CON_IVA ? 'c/IVA' : 'neto';
  return hoja => (hoja === 'Packs' ? ORIGEN_PACK + ' (' + iva + ')' : ORIGEN_PMP + ' (' + iva + compras + ')');
}

function normSku_(s) { return String(s == null ? '' : s).trim().toUpperCase().replace(/\s+/g, ' '); }

/** Guarda un objeto grande en las propiedades del script (en partes de 7.000 caracteres). */
function guardarMapaGrande_(pref, obj) {
  const p = props();
  const txt = JSON.stringify(obj);
  const partes = [];
  for (let i = 0; i < txt.length; i += 7000) partes.push(txt.slice(i, i + 7000));
  const antes = Number(p.getProperty(pref + '_N') || 0);
  const set = {};
  partes.forEach((t, i) => { set[pref + '_' + i] = t; });
  set[pref + '_N'] = String(partes.length);
  p.setProperties(set);
  for (let i = partes.length; i < antes; i++) p.deleteProperty(pref + '_' + i);
}

function leerMapaGrande_(pref) {
  const p = props();
  const n = Number(p.getProperty(pref + '_N') || 0);
  if (!n) return {};
  let txt = '';
  for (let i = 0; i < n; i++) txt += p.getProperty(pref + '_' + i) || '';
  try { return JSON.parse(txt); } catch (e) { return {}; }
}

// ==================================================================
//  WOOCOMMERCE: PASAR DE ID DE PRODUCTO A SKU (se usa una vez)
// ==================================================================
/**
 * Las ventas de WooCommerce se guardaban con el ID del producto. Esto reemplaza ese ID por el SKU
 * (leído de tu tienda) en "Ventas Woo" y en el Historial de costos, sin tocar costos ni fechas.
 * Las ventas nuevas ya llegan con el SKU.
 */
function wooIdASku() {
  const ui = SpreadsheetApp.getUi();
  if (!props().getProperty('WC_URL') || !props().getProperty('WC_KEY')) {
    ui.alert('Primero usa "3. Configurar WooCommerce".');
    return;
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  let enVentas = 0, enHistorial = 0, sinSku = {}, costos = null;
  try {
    asegurarHojas();
    const ss = SpreadsheetApp.getActive();
    const mapa = wcMapaIdSku_();
    const esNum = v => /^\d+$/.test(String(v).trim());

    const esq = ESQ[PLAT_WC];
    const sh = ss.getSheetByName(esq.hoja);
    if (sh && sh.getLastRow() >= 2) {
      const n = sh.getLastRow() - 1;
      const ids = sh.getRange(2, esq.col.id + 1, n, 1).getValues();
      const rg = sh.getRange(2, esq.col.llave + 1, n, 1);
      const nuevos = rg.getValues().map((f, i) => {
        const v = String(f[0]).trim();
        if (!ids[i][0] || !esNum(v)) return [f[0]];
        if (mapa[v]) { enVentas++; return [mapa[v]]; }
        sinSku[v] = 1;
        return [f[0]];
      });
      rg.setNumberFormat('@');
      rg.setValues(nuevos);
    }

    const hist = ss.getSheetByName(HOJA_COSTOS);
    if (hist && hist.getLastRow() >= 2) {
      const n = hist.getLastRow() - 1;
      const rg = hist.getRange(2, 1, n, 2);
      const filas = rg.getValues().map(f => {
        const v = String(f[1]).trim();
        if (String(f[0]).trim() !== PLAT_WC || !esNum(v)) return f;
        if (mapa[v]) { enHistorial++; return [f[0], mapa[v]]; }
        sinSku[v] = 1;
        return f;
      });
      hist.getRange(2, 2, n, 1).setNumberFormat('@');
      rg.setValues(filas);
    }

    if (props().getProperty('COSTOS_ID')) {
      try { costos = traerCostosDePlanilla_(); } catch (e) { costos = { ok: false, motivo: e.message }; }
    }
    ordenarHistorial();
    recalcularCostos();
    construirResumen();
  } finally {
    lock.releaseLock();
  }
  const faltan = Object.keys(sinSku);
  ui.alert('Listo: WooCommerce ahora usa SKU.\n\n' +
    '• Ventas Woo actualizadas: ' + enVentas + '\n' +
    '• Filas del Historial actualizadas: ' + enHistorial +
    (faltan.length ? '\n\nEstos ID no tienen SKU en tu tienda (quedan con el ID): ' + faltan.slice(0, 15).join(', ') +
      (faltan.length > 15 ? '…' : '') : '') +
    (costos && costos.ok ? '\n\nTambién se trajeron los costos de la planilla de costos.' : ''));
}

/** ID de producto y de variación → SKU, leído de la API de WooCommerce. */
function wcMapaIdSku_() {
  const t0 = Date.now();
  const mapa = {};
  const variables = [];
  for (let pag = 1; pag <= 200; pag++) {
    const lista = wcApi_('products', { per_page: 100, page: pag, status: 'any' });
    lista.forEach(pr => {
      if (pr.sku) mapa[String(pr.id)] = String(pr.sku).trim();
      if (pr.type === 'variable') variables.push(pr.id);
    });
    if (lista.length < 100) break;
  }
  variables.forEach(id => {
    if (Date.now() - t0 > TIEMPO_MAX_MS) throw new Error('se acabó el tiempo leyendo variaciones; vuelve a usar la opción.');
    for (let pag = 1; pag <= 20; pag++) {
      const vs = wcApi_('products/' + id + '/variations', { per_page: 100, page: pag });
      vs.forEach(v => { if (v.sku) mapa[String(v.id)] = String(v.sku).trim(); });
      if (vs.length < 100) break;
    }
  });
  return mapa;
}

function wcApi_(ruta, params) {
  const p = props();
  const base = (p.getProperty('WC_URL') || '').replace(/\/+$/, '');
  const q = Object.assign({}, params || {}, { consumer_key: p.getProperty('WC_KEY'), consumer_secret: p.getProperty('WC_SECRET') });
  const url = base + '/wp-json/wc/v3/' + ruta + '?' + Object.keys(q).map(k => k + '=' + encodeURIComponent(q[k])).join('&');
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { accept: 'application/json' } });
  if (res.getResponseCode() !== 200) {
    throw new Error('WooCommerce respondió ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
  }
  return JSON.parse(res.getContentText());
}

/** Cambia títulos de columna en la fila 1 sin tocar los datos. */
function renombrarEncabezados_(sh, cambios) {
  const nc = Math.max(sh.getLastColumn(), 1);
  const rg = sh.getRange(1, 1, 1, nc);
  const enc = rg.getValues()[0];
  let cambio = false;
  const nuevo = enc.map(t => {
    if (Object.prototype.hasOwnProperty.call(cambios, String(t))) { cambio = true; return cambios[String(t)]; }
    return t;
  });
  if (cambio) rg.setValues([nuevo]);
}
