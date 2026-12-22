/**
 * ==================================================================
 *  VENTAS: MERCADO LIBRE + WOOCOMMERCE  →  GOOGLE SHEETS   (v6)
 * ==================================================================
 *  La v6 es para una PLANILLA NUEVA y es mucho más liviana que la v5:
 *  - Los colores son reglas de cada hoja (se crean una sola vez): sincronizar solo escribe valores.
 *  - Solo se escribe lo que cambió: un pedido nuevo agrega sus filas, no se reescribe la hoja entera.
 *  - Si Google tarda demasiado, la sincronización se corta sin perder nada y sigue en la próxima.
 *
 *  INSTALACIÓN (planilla nueva)
 *  0. En la planilla ANTERIOR: Ventas → "Desactivar sincronización automática". Si las dos siguen
 *     sincronizando, se pelean la conexión con Mercado Libre.
 *  1. Crea una planilla nueva en Google Drive. Archivo → Configuración → zona horaria Santiago.
 *  2. Extensiones → Apps Script: borra lo que haya, pega este código completo y guarda (disquete).
 *     En ⚙️ Configuración del proyecto, zona horaria Santiago.
 *  3. Recarga la planilla y usa el menú Ventas:
 *     "1. Configuración": claves de Mercado Libre y WooCommerce, fecha desde la que cargar ventas,
 *        comisiones, costo Flex y planilla de costos. Las claves las puedes copiar desde la planilla
 *        anterior: Extensiones → Apps Script → ⚙️ Configuración del proyecto → Propiedades del script
 *        (ML_CLIENT_ID, ML_CLIENT_SECRET, ML_REDIRECT, WC_URL, WC_KEY, WC_SECRET).
 *     "2. Conectar Mercado Libre".
 *     "3. Importar desde la planilla anterior" (opcional): trae el Historial de costos, las Ventas
 *        directas y lo que escribiste a mano en Ventas ML / Ventas Woo (Situación, Notas, Documento,
 *        Folio, envíos, pérdidas) desde la fecha de inicio. La planilla anterior no se modifica.
 *     "Sincronizar todo": repítelo hasta que diga "completa" (cada vez carga lo que alcanza).
 *     "4. Activar sincronización automática (cada hora)".
 *
 *  HOJAS
 *  - Ventas ML y Ventas Woo: una fila por producto vendido, agrupadas por mes (lo más reciente
 *    arriba). Una venta cancelada o devuelta queda en su misma fila, en rojo, con Costo total y
 *    Ganancia en 0. No agregues filas a mano en estas dos hojas: las ordena el script.
 *  - Historial de costos (solo Mercado Libre y WooCommerce): cada producto vendido se agrega solo.
 *    "Vigente desde" = "Todas las ventas" → ese costo aplica a todas las ventas. Si el costo cambia,
 *    va otra fila con el mismo SKU, el costo nuevo y la fecha desde la que rige.
 *    Estado (lo pone el script): Vigente, Anterior (gris), Falta costo (rojo) o "Desde dd/mm/aaaa".
 *    Origen: "PMP planilla de costos", "Costo pack" o "Escrito a mano".
 *  - Ventas directas: la llenas a mano. Es independiente del Historial y de la planilla de costos:
 *    el Costo total lo escribes tú en cada venta. Para subir muchas de una vez: menú Ventas →
 *    "Pegar ventas directas" (revisa los datos antes de guardar y trae el texto para pedírselas a una IA).
 *  - Resumen: ventas, costos, cancelaciones/devoluciones, pérdidas y ganancia por mes.
 *
 *  COMISIONES WOOCOMMERCE: Mercado Pago = comisión real de cada pago; Flow = % (3% + IVA por
 *  defecto); Transferencia = 0%.
 *
 *  ENVÍOS WOOCOMMERCE: "Envío cobrado" = lo que pagó el cliente (va en el primer producto del
 *  pedido). Es solo para saberlo: ese dinero es del courier, no es ganancia. "Envío (costo)" lo
 *  escribes tú solo si el despacho costó distinto (ej. otro courier): entonces la diferencia con el
 *  Envío cobrado se resta (o se suma, si salió más barato). Vacío = el envío no afecta la ganancia.
 *
 *  GANANCIA (todo se guarda en positivo; el script resta o suma)
 *  ML:  Venta − Comisión − Cargos envío + Bonificaciones − Costo total − Pérdida
 *  Woo: Venta − Comisión − Costo total − (Envío (costo) − Envío cobrado) − Pérdida
 *  En ML, Cargos y Bonificaciones salen del cobro real de Mercado Pago. En Flex se suma tu costo de
 *  despacho (2.800 por defecto) y la bonificación por envío que ML paga aparte.
 *
 *  SITUACIÓN Y NOTAS (en las tres hojas de ventas)
 *  - Situación (desplegable): CANCELACIÓN / DEVOLUCIÓN (fila roja, ganancia 0; si viene de ML o Woo
 *    la pone el script), CLIENTE QUIERE FACTURA (naranjo; la pones tú cuando ya se emitió boleta y
 *    el cliente la quiere cambiar por factura: el script nunca la pone), CAMBIO DE PRODUCTO (fila
 *    azul), CLIENTE CAMBIA MÉTODO DE ENVÍO (celda celeste) y REEMBOLSO PARCIAL (la pone el script en Woo).
 *  - Notas: texto libre. El script nunca la cambia.
 *
 *  PUEDES EDITAR en Ventas ML / Ventas Woo: Costo unit. (se guarda en el Historial), Pérdida / costo
 *  extra, Documento, Folio y Boleta/Factura anulada (se copian a los demás productos del pedido),
 *  Cargos envío y Bonificaciones en ML (quedan "Manual"), Envío (costo) en Woo, Situación y Notas.
 *  En Woo, Documento y Folio llegan solos desde el plugin Kodkulla Facturas (4.5 o superior).
 *
 *  MESES (menú Ventas → Meses): Congelar (la sincronización ya no toca esos meses), Descargar (copia
 *  en Drive + Excel) y Eliminar (borra meses ya descargados para empezar un año de cero).
 *
 *  PLANILLA DE COSTOS: se lee el PMP con IVA de las hojas Costos y Packs, por SKU. Cuando el PMP
 *  cambia, se agrega una fila al Historial vigente desde hoy (las ventas anteriores no cambian).
 *  La sincronización la lee cada 3 horas, y al momento si se vendió un producto nuevo;
 *  "Traer costos" la lee cuando quieras.
 * ==================================================================
 */

// ---------------- Configuración general ----------------
const VERSION = '6.2';
const FORMATO_HOJAS = '6.1'; // si cambian listas, colores o columnas fijas: la próxima sincronización los actualiza sola
const HOJA_ML = 'Ventas ML';
const HOJA_WC = 'Ventas Woo';
const HOJA_COSTOS = 'Historial de costos';
const HOJA_RESUMEN = 'Resumen';
const HOJA_DIRECTAS = 'Ventas directas';

const ML_API = 'https://api.mercadolibre.com';
const ML_AUTH = 'https://auth.mercadolibre.cl/authorization';

const PLAT_ML = 'Mercado Libre';
const PLAT_WC = 'WooCommerce';
const PLAT_DIR = 'Ventas directas'; // solo para el Resumen y los colores

const FECHA_INICIO_DEFECTO = new Date(2026, 11, 1); // 01/12/2026
const COSTO_FLEX_DEFECTO = 2800;

// Planilla de costos (otro Google Sheets): hoja y primera fila de datos. A = SKU, C = PMP neto, D = PMP c/IVA
const COSTOS_CON_IVA = true;
const COSTOS_HOJAS = [['Costos', 6], ['Packs', 5]];
const HORAS_COSTOS = 3; // la sincronización automática lee la planilla de costos cada 3 horas

// Situación, documentos y estados
const MARCA_ANULADA = 'CANCELACIÓN / DEVOLUCIÓN';
const MARCA_FACTURA = 'CLIENTE QUIERE FACTURA';
const MARCA_CAMBIO = 'CAMBIO DE PRODUCTO';
const MARCA_ENVIO = 'CLIENTE CAMBIA MÉTODO DE ENVÍO';
const SIT_PARCIAL = 'REEMBOLSO PARCIAL';
const MARCAS_ANTIGUAS = ['CLIENTE DEVOLUCIÓN', 'CLIENTE CANCELÓ']; // versiones anteriores (al importar)
const OPCIONES_SITUACION = [MARCA_ANULADA, MARCA_FACTURA, MARCA_CAMBIO, MARCA_ENVIO, SIT_PARCIAL];
const OPCIONES_SITUACION_DIR = [MARCA_ANULADA, MARCA_FACTURA, MARCA_CAMBIO, MARCA_ENVIO];
const ESTADO_ANULADA = 'Cancelada / devuelta';
const DOC_NC = 'Nota de crédito';
const OPCIONES_DOCUMENTO = ['Boleta', 'Factura', DOC_NC, 'Sin factura'];
const OPCIONES_DOCUMENTO_ML = OPCIONES_DOCUMENTO.concat(['Adjunta (sin folio)', 'N/D (ver en ML)']);
const MOTIVO_MANUAL = 'Marcada a mano en Situación';
const SIN_NOMBRE = '—';
const TIPOS_DTE = { '33': 'Factura', '34': 'Factura exenta', '39': 'Boleta', '41': 'Boleta exenta',
  '56': 'Nota de débito', '61': 'Nota de crédito' };
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO',
  'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

// Mercado Libre
const DIAS_REVISION_FACTURAS = 60;
const VENTANA_ML_DIAS = 3;
const UMBRAL_ENVIO_GRATIS = 19990; // bajo este monto, ML bonifica el envío Flex completo
const VERSION_COBRO = 10;          // si cambia la forma de calcular, las ventas recientes se recalculan

// Tiempos (Google corta cada ejecución a los 6 minutos)
const TIEMPO_MAX_MS = 4 * 60 * 1000;  // leer pedidos; deja tiempo para escribir las hojas
const TIEMPO_ML_MS = 2.5 * 60 * 1000; // Mercado Libre cuando también se sincroniza WooCommerce

// Lo que escribes tú: si lo cambias mientras corre una sincronización, se respeta tu cambio
const CAMPOS_MANUALES = {
  'Mercado Libre': ['situacion', 'notas', 'perdida', 'doc', 'folio', 'boletaAnulada', 'cargoEnvio', 'bonif', 'bonifOrigen'],
  'WooCommerce': ['situacion', 'notas', 'perdida', 'doc', 'folio', 'boletaAnulada', 'cargoEnvio']
};
const CAMPOS_NUM = ['cant', 'precio', 'venta', 'comision', 'envioCobrado', 'cargoEnvio', 'bonif', 'perdida'];
const CAMPOS_DINERO_EDITABLES = CAMPOS_NUM;

// Filas de las hojas: margen de filas vacías al final y de a cuántas se agregan
const FILAS_CRECER = 500;
const COLUMNAS_FIJAS = 4; // Ventas ML, Ventas Woo y Ventas directas: fijas de la A a la D
const FILAS_MARGEN = 300;

// ---------------- Colores ----------------
const FORMATO_DINERO = '"$"#,##0;[Red]-"$"#,##0';
const COLOR = { rojaFondo: '#fde2e2', rojaTxt: '#c00000', amarillo: '#fff3b0', naranjo: '#ffe0b2',
  total: '#e2efda', encabezado: '#a9d08e', encabezadoTxt: '#0b2e13', banda: '#1e5631', bandaTxt: '#ffffff' };
const COLOR_CAMBIO = '#cfe2f3', COLOR_CAMBIO_TXT = '#0b5394';
const COLOR_RETIRO = '#d9ead3';  // Woo: retiro en local pendiente (hasta "Completado")
const COLOR_PARCIAL = '#fce8b2';
const COLOR_FACTURA = '#f6b26b';
const COLOR_ENVIO = '#a2d9e0';
const COLOR_NC = '#e06666', COLOR_NC_TXT = '#ffffff';
const COLOR_REPETIDO = '#b0b0b0'; // documento igual al del producto de arriba (mismo pedido)
const TEMA = {
  'Mercado Libre': { encabezado: '#a9d08e', encabezadoTxt: '#0b2e13', banda: '#1e5631', bandaTxt: '#ffffff',
    tintes: ['#ffffff', '#f2f2f2'], pestana: '#1e5631', resumen: '#eaf4e4' },
  'WooCommerce': { encabezado: '#b4a7d6', encabezadoTxt: '#20124d', banda: '#351c75', bandaTxt: '#ffffff',
    tintes: ['#ffffff', '#efeaf7'], pestana: '#674ea7', resumen: '#efeaf7' },
  'Ventas directas': { encabezado: '#b7b7b7', encabezadoTxt: '#000000', banda: '#434343', bandaTxt: '#ffffff',
    tintes: ['#ffffff', '#f3f3f3'], pestana: '#666666', resumen: '#f3f3f3', inicioMes: '#d9d9d9' }
};
// Estilo de cada fila (columna oculta "Estilo"): las reglas de color de la hoja lo leen
const EST = { PAR: 0, IMPAR: 1, BANDA: 2, ANULADA: 3, CAMBIO: 4, RETIRO: 5 };

// ---------------- Columnas de las hojas de ventas ----------------
// [campo, título, formato, extra]   formato: fecha|texto|dinero|entero   extra: calc (lo calcula el script) | oculto
const ESQ = {};
ESQ[PLAT_ML] = crearEsquema(HOJA_ML, [
  ['fecha', 'Fecha', 'fecha'], ['producto', 'Producto'], ['cliente', 'Cliente'], ['pedido', 'N° venta', 'texto'],
  ['llave', 'SKU / ID', 'texto'], ['cant', 'Cantidad', 'entero'], ['precio', 'Precio unit.', 'dinero'],
  ['venta', 'Venta', 'dinero'], ['comision', 'Comisión ML', 'dinero'],
  ['cargoEnvio', 'Cargos envío', 'dinero'], ['bonif', 'Bonificaciones', 'dinero'], ['bonifOrigen', 'Origen bonif.'],
  ['costoU', 'Costo unit.', 'dinero'], ['costoT', 'Costo total', 'dinero', 'calc'],
  ['ganancia', 'Ganancia', 'dinero', 'calc'], ['modo', 'Modo envío'], ['estado', 'Estado'],
  ['doc', 'Documento'], ['folio', 'Folio', 'texto'], ['boletaAnulada', 'Boleta/Factura anulada', 'texto'],
  ['situacion', 'Situación'], ['notas', 'Notas', 'texto'], ['perdida', 'Pérdida / costo extra', 'dinero'],
  ['anulFecha', 'Fecha anulación / reembolso', 'fecha'], ['anulMotivo', 'Detalle anulación / reembolso'],
  ['envioId', 'ID envío', 'texto', 'oculto'], ['pagos', 'ID pago', 'texto', 'oculto'],
  ['detalle', 'Detalle cobro (API)', 'texto', 'oculto'], ['id', 'ID fila', 'texto', 'oculto'],
  ['estilo', 'Estilo', 'entero', 'oculto']
]);
ESQ[PLAT_WC] = crearEsquema(HOJA_WC, [
  ['fecha', 'Fecha', 'fecha'], ['producto', 'Producto'], ['cliente', 'Cliente'], ['pedido', 'N° pedido', 'texto'],
  ['llave', 'SKU / ID', 'texto'], ['cant', 'Cantidad', 'entero'], ['precio', 'Precio unit.', 'dinero'],
  ['venta', 'Venta', 'dinero'], ['medio', 'Medio de pago'], ['comision', 'Comisión pasarela', 'dinero'],
  ['envioCobrado', 'Envío cobrado', 'dinero'], ['cargoEnvio', 'Envío (costo)', 'dinero'],
  ['costoU', 'Costo unit.', 'dinero'], ['costoT', 'Costo total', 'dinero', 'calc'],
  ['ganancia', 'Ganancia', 'dinero', 'calc'], ['modo', 'Método envío'], ['estado', 'Estado'],
  ['doc', 'Documento'], ['folio', 'Folio', 'texto'], ['boletaAnulada', 'Boleta/Factura anulada', 'texto'],
  ['situacion', 'Situación'], ['notas', 'Notas', 'texto'], ['perdida', 'Pérdida / costo extra', 'dinero'],
  ['anulFecha', 'Fecha anulación / reembolso', 'fecha'], ['anulMotivo', 'Detalle anulación / reembolso'],
  ['id', 'ID fila', 'texto', 'oculto'], ['estilo', 'Estilo', 'entero', 'oculto']
]);

function crearEsquema(hoja, defs) {
  const campos = defs.map(d => ({ k: d[0], t: d[1], f: d[2] || null, calc: d[3] === 'calc', oculto: d[3] === 'oculto' }));
  const col = {};
  campos.forEach((c, i) => { col[c.k] = i; });
  const visibles = campos.findIndex(c => c.oculto);
  return { hoja: hoja, campos: campos, col: col, n: campos.length, visibles: visibles < 0 ? campos.length : visibles };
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
    .addItem('Pegar ventas directas (varias de una vez)', 'pegarDirectas')
    .addSeparator()
    .addItem('1. Configuración', 'configurar')
    .addItem('2. Conectar Mercado Libre', 'mlConectar')
    .addItem('3. Importar desde la planilla anterior', 'importarPlanillaAnterior')
    .addItem('4. Activar sincronización automática (cada hora)', 'activarAutomatico')
    .addItem('Desactivar sincronización automática', 'desactivarAutomatico')
    .addSeparator()
    .addItem('Traer costos de la planilla de costos', 'traerCostos')
    .addItem('Traer boletas y facturas de WooCommerce', 'wcTraerDocumentos')
    .addItem('Recalcular costos y resumen', 'recalcularTodo')
    .addItem('Resincronizar todo (desde la fecha de inicio)', 'resincronizarTodo')
    .addSeparator()
    .addSubMenu(ui.createMenu('Meses (congelar, descargar, eliminar)')
      .addItem('Congelar meses', 'congelarMeses')
      .addItem('Descargar meses (copia en Drive y Excel)', 'descargarMeses')
      .addItem('Eliminar meses', 'eliminarMeses'))
    .addSeparator()
    .addItem('Reparar formato de las hojas', 'repararFormato')
    .addItem('Diagnóstico (si algo falla o se agota)', 'diagnostico')
    .addToUi();
  // Al abrir solo se arma el menú (Google corta lo que corre al abrir a los 30 segundos).
  try {
    const p = props();
    if (!p.getProperty('ML_CLIENT_ID') && !p.getProperty('WC_URL')) {
      SpreadsheetApp.getActive().toast('Para empezar: menú Ventas → "1. Configuración".', 'Ventas', 15);
    }
  } catch (e) { console.error(e); }
}

function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const hoja = e.range.getSheet();
    const nombre = hoja.getName();
    if (nombre === HOJA_DIRECTAS) {
      if (directasOnEdit(hoja, e.range) !== false) construirResumen_();
      return;
    }
    const esq = esquemaPorHoja(nombre);
    if (nombre !== HOJA_COSTOS && (!esq || e.range.getLastRow() < 2)) return;
    if (!hojasCompatibles_()) return;
    const lock = tomarLock(5000);
    if (lock === false) {
      aviso('Hay una sincronización en curso. Tu cambio quedó guardado; si no se ve reflejado, vuelve a hacerlo en unos minutos.');
      return;
    }
    try {
      if (nombre === HOJA_COSTOS) alEditarHistorial_(e.range);
      else alEditarVentas_(e.range, hoja, esq);
    } finally { if (lock) lock.releaseLock(); }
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

// ==================================================================
//  SINCRONIZACIÓN PRINCIPAL
// ==================================================================
function sincronizar() { sincronizarPlataformas([PLAT_ML, PLAT_WC]); } // "Sincronizar todo" y la automática
function sincronizarML() { sincronizarPlataformas([PLAT_ML]); }
function sincronizarWoo() { sincronizarPlataformas([PLAT_WC]); }

/**
 * Sincroniza las plataformas indicadas. Hasta dónde se leyó cada plataforma se guarda recién DESPUÉS
 * de escribir las hojas: si Google corta antes, la próxima vez se vuelve a leer lo mismo y no se pierde nada.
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
    if (!asegurarHojas()) return;
    paso_('leer las hojas de ventas');
    const lect = {};
    lect[PLAT_ML] = leerVentas_(PLAT_ML);
    lect[PLAT_WC] = leerVentas_(PLAT_WC);
    const ctx = crearContexto([].concat(hacerML ? lect[PLAT_ML].regs : [], hacerWC ? lect[PLAT_WC].regs : []));
    ctx.limiteML = hacerWC ? TIEMPO_ML_MS : TIEMPO_MAX_MS - 60 * 1000;

    if (hacerML) {
      paso_('leer Mercado Libre');
      let mlListo = false, cobrosListo = false;
      try { mlListo = mlSincronizar(ctx, t0); } catch (e) { if (esCorteHojas_(e)) throw e; errores.push('Mercado Libre: ' + e.message); }
      try { cobrosListo = mlCalcularCobros(ctx, t0); } catch (e) { if (esCorteHojas_(e)) throw e; errores.push('Cobros ML: ' + e.message); }
      if (props().getProperty('FORZAR_DESDE') && mlListo && cobrosListo) ctx.prop.FORZAR_DESDE = null;
      if (!mlListo || !cobrosListo) pendiente = true;
      try { mlCompletarNombres(ctx, t0); } catch (e) { errores.push('Nombres ML: ' + e.message); }
      try { mlCompletarAnulaciones(ctx, t0); } catch (e) { errores.push('Anulaciones ML: ' + e.message); }
    }
    if (hacerWC) {
      paso_('leer WooCommerce');
      try { if (!wcSincronizar(ctx, t0)) pendiente = true; } catch (e) { if (esCorteHojas_(e)) throw e; errores.push('WooCommerce: ' + e.message); }
    }
    if (hacerML) {
      paso_('revisar boletas y facturas de Mercado Libre');
      try { mlRevisarFacturas(ctx, t0); } catch (e) { errores.push('Facturas ML: ' + e.message); }
    }

    const todos = Array.from(ctx.regs.values());
    paso_('actualizar el Historial de costos');
    const hist = leerHistorial_();
    const skusNuevos = agregarSkusNuevos_(hist.filas, todos);
    if (costosToca_(skusNuevos > 0)) {
      paso_('leer la planilla de costos');
      try { traerCostos_(hist.filas); } catch (e) { errores.push('Planilla de costos: ' + e.message); }
      paso_('actualizar el Historial de costos');
    }
    procesarHistorial_(hist.filas, true);
    escribirHistorial_(hist, hist.filas);
    const mapa = mapaCostos_(hist.filas);

    const finales = {};
    plats.forEach(p => {
      paso_('escribir la hoja ' + ESQ[p].hoja);
      finales[p] = escribirVentas_(p, todos.filter(r => r.plat === p), { orig: ctx.orig, mapa: mapa });
    });
    guardarPendientes(ctx); // recién ahora: las hojas ya están escritas

    const marca = Utilities.formatDate(new Date(), zona(), 'dd/MM/yyyy HH:mm') + (errores.length ? ' (con errores)' : '');
    if (hacerML) props().setProperty('ULTIMA_SYNC_ML', marca);
    if (hacerWC) props().setProperty('ULTIMA_SYNC_WC', marca);
    paso_('armar el Resumen');
    construirResumen_(finales[PLAT_ML] || lect[PLAT_ML].regs, finales[PLAT_WC] || lect[PLAT_WC].regs);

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
      'próxima sincronización. Si se repite seguido, usa Ventas → Diagnóstico.');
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

/** true si el error es porque Google tardó demasiado (la operación se puede volver a intentar). */
function esTiempoAgotado_(e) {
  return /tiempo de espera|timed out|time.?out|tard[óo] demasiado|service unavailable|servicio no disponible/i
    .test(String(e && e.message || e));
}

/** true si Google tardó demasiado con la planilla (no con Mercado Libre o WooCommerce). */
function esCorteHojas_(e) {
  return esTiempoAgotado_(e) && /hojas de c[aá]lculo|spreadsheet|documento|document/i.test(String(e && e.message || e));
}

/**
 * Hace una operación de lectura o escritura de la planilla y, si Google tarda demasiado, la reintenta
 * hasta 2 veces más (esperando un poco). Solo para operaciones que se pueden repetir sin problema
 * (leer, escribir valores), nunca para insertar o borrar filas.
 */
function reintentar_(fn) {
  for (let i = 0; ; i++) {
    try { return fn(); } catch (e) {
      if (!esTiempoAgotado_(e) || i >= 2) throw e;
      Utilities.sleep(2000 * (i + 1));
    }
  }
}

/**
 * ¿Toca leer la planilla de costos en esta sincronización? Abrir otra planilla es de lo que más tarda,
 * así que la automática la lee cada HORAS_COSTOS horas, o antes si se vendió un producto que no estaba en el
 * Historial (para que tenga su costo de inmediato). Si falló, espera una hora antes de reintentar.
 */
function costosToca_(hayNuevos) {
  const p = props();
  if (!p.getProperty('COSTOS_ID')) return false;
  const ultima = Number(p.getProperty('COSTOS_TS') || 0), intento = Number(p.getProperty('COSTOS_INTENTO_TS') || 0);
  if (Date.now() - intento < 3600e3) return false;
  return !!hayNuevos || Date.now() - ultima >= HORAS_COSTOS * 3600e3;
}

/** Guarda hasta dónde se sincronizó (se llama después de escribir las hojas). */
function guardarPendientes(ctx) {
  const p = props();
  Object.keys(ctx.prop).forEach(k => {
    if (ctx.prop[k] === null) p.deleteProperty(k); else p.setProperty(k, String(ctx.prop[k]));
  });
  ctx.prop = {};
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

/**
 * Vuelve a leer todas las ventas desde la fecha de inicio y recalcula cobros, cargos y bonificaciones.
 * Se conserva lo que escribiste a mano.
 */
function resincronizarTodo() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.alert('Resincronizar todo',
    'Se volverán a leer todas las ventas desde la fecha de inicio y se recalcularán cargos y bonificaciones.\n' +
    'Lo que escribiste a mano (costos, Situación, Notas, bonificaciones "Manual", folios) se mantiene.\n\n¿Continuar?',
    ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  const p = props();
  ['ML_ULTIMA', 'WC_ULTIMA', 'WC_CURSOR'].forEach(k => p.deleteProperty(k));
  p.setProperty('FORZAR_DESDE', String(Date.now()));
  sincronizar();
}


// ==================================================================
//  MERCADO LIBRE: CONFIGURACIÓN Y TOKENS
// ==================================================================

function mlConectar() {
  const p = props();
  const id = p.getProperty('ML_CLIENT_ID'), redirect = p.getProperty('ML_REDIRECT');
  if (!id || !redirect) { SpreadsheetApp.getUi().alert('Primero completa Mercado Libre en "1. Configuración".'); return; }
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
        const nuevo = serializarCobro(det);
        const sinHora = t => String(t || '').replace(/ \| t=\d+$/, '');
        if (sinHora(nuevo) !== sinHora(f.detalle) || forzado) f.detalle = nuevo; // si no cambió nada, la fila queda igual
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
  const docs = wcAplicarDocumentos(o, ids, ctx);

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
 * No toca Situación: CLIENTE QUIERE FACTURA la pones tú (cuando hay boleta y el cliente quiere factura).
 * Devuelve las notas de crédito de un reembolso parcial (para el detalle del reembolso).
 */
function wcAplicarDocumentos(o, ids, ctx) {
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
    ui.alert('Primero completa WooCommerce en "1. Configuración".');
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
/** true si la Situación dice CANCELACIÓN / DEVOLUCIÓN (o una marca de versiones anteriores). */
function esMarcaAnulada(texto) {
  const t = String(texto || '').toUpperCase();
  return [MARCA_ANULADA].concat(MARCAS_ANTIGUAS).some(m => t.indexOf(m.toUpperCase()) >= 0);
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
 * Una venta cancelada o devuelta se queda en su fila, en rojo, con Costo total y Ganancia en 0.
 * Si la cancelación la informó ML/Woo, Situación queda en CANCELACIÓN / DEVOLUCIÓN.
 * Si la marcaste tú, queda la fecha en que la marcaste.
 */
function aplicarAnulaciones(registros) {
  registros.forEach(r => {
    const sit = String(r.situacion || '');
    const antigua = MARCAS_ANTIGUAS.find(m => sit.toUpperCase().indexOf(m) >= 0);
    if (antigua) r.situacion = sit.replace(new RegExp(antigua, 'i'), MARCA_ANULADA);
    const tipo = tipoAnulacion(r);
    r.tipo = tipo || 'VENTA';
    if (tipo) {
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
}

/**
 * Separa el texto de la antigua columna Notas (v4 y anteriores, al importar):
 * - las marcas (CANCELACIÓN / DEVOLUCIÓN, CLIENTE QUIERE FACTURA, CAMBIO DE PRODUCTO) van a Situación;
 * - lo que escribía el script ("Reembolso parcial $5980", "NC 901") va al detalle del reembolso;
 * - todo lo demás queda en Notas, tal cual.
 */
function separarNotas(texto) {
  const marcas = [[MARCA_ANULADA, MARCA_ANULADA], [MARCAS_ANTIGUAS[1], MARCA_ANULADA], [MARCAS_ANTIGUAS[0], MARCA_ANULADA],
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

// ==================================================================
//  GANANCIA
// ==================================================================
/** Costo total y ganancia (los calcula el script: no hay fórmulas en la hoja). */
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
 * - WooCommerce: lo que paga el cliente por el envío es del courier, así que no es ganancia.
 *   Solo cuenta la diferencia cuando escribes el Envío (costo). Vacío = el envío no afecta.
 */
function envioQueCuesta(r) {
  const esWoo = r.plat === PLAT_WC || Object.prototype.hasOwnProperty.call(r, 'envioCobrado');
  if (!esWoo) return num(r.cargoEnvio);
  if (r.cargoEnvio === '' || r.cargoEnvio === null || r.cargoEnvio === undefined) return 0;
  return num(r.cargoEnvio) - num(r.envioCobrado);
}

// ==================================================================
//  HISTORIAL DE COSTOS
// ==================================================================
// A Plataforma | B SKU / ID | C Producto | D Costo unitario | E Vigente desde | F Estado | G Origen | H Actualizado el
// I Grupo (oculta: filas alternadas por producto, la leen las reglas de color)
const HC = { PLAT: 1, LLAVE: 2, PRODUCTO: 3, COSTO: 4, DESDE: 5, ESTADO: 6, ORIGEN: 7, FECHA: 8, GRUPO: 9 };
const HIST_COLS = 9;
const HIST_VISIBLES = 8;
const HIST_ENCABEZADOS = ['Plataforma', 'SKU / ID', 'Producto (referencia)', 'Costo unitario', 'Vigente desde',
  'Estado', 'Origen del costo', 'Actualizado el', 'Grupo'];
const VIGENTE_TODAS = 'Todas las ventas';
const ORIGEN_PMP = 'PMP planilla de costos';
const ORIGEN_PACK = 'Costo pack · planilla de costos';
const ORIGEN_MANO = 'Escrito a mano';
const PLATS_HISTORIAL = [PLAT_ML, PLAT_WC];
const ORDEN_PLATAFORMA = { 'Mercado Libre': 0, 'WooCommerce': 1 };
const HIST_COLOR = {
  fondo: ['#ffffff', '#f3f6f9'], costo: ['#eef7f0', '#dcefe2'], rojo: '#f4c7c3', rojoTxt: '#a50e0e',
  anterior: '#f1f3f4', anteriorTxt: '#9aa0a6', vigente: '#137333', mano: '#1967d2', programado: '#1967d2',
  gris: '#80868b', plataforma: { 'Mercado Libre': '#fce5cd', 'WooCommerce': '#d9d2e9' },
  grupo: { producto: '#37474f', costo: '#137333', origen: '#1a73e8' }
};

/** Lee el Historial: {sh, vals (como está en la hoja), filas (copia sin filas vacías), ultima}. */
function leerHistorial_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_COSTOS);
  const ultima = sh ? sh.getLastRow() : 0;
  const vals = ultima >= 2 ? reintentar_(() => sh.getRange(2, 1, ultima - 1, HIST_COLS).getValues()) : [];
  const filas = vals.filter(f => String(f[0]).trim() || String(f[1]).trim() || String(f[2]).trim() || f[3] !== '')
    .map(f => f.slice());
  return { sh: sh, vals: vals, filas: filas, ultima: ultima };
}

const tieneCostoH_ = v => v !== '' && v !== null && v !== undefined && !isNaN(Number(v));
const tDesde_ = f => (esFecha(f[HC.DESDE - 1]) ? f[HC.DESDE - 1].getTime() : 0);

/** Costos por plataforma|SKU, ordenados por "Vigente desde" (0 = todas las ventas). */
function mapaCostos_(filas) {
  const mapa = {};
  filas.forEach(f => {
    const plat = String(f[0]).trim(), llave = String(f[1]).trim();
    if (!plat || !llave || !tieneCostoH_(f[3])) return;
    const k = plat + '|' + llave;
    (mapa[k] = mapa[k] || []).push({ t: tDesde_(f), costo: Math.abs(Number(f[3])) });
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

/** Agrega al Historial (en memoria) cada producto vendido que todavía no esté, con el costo vacío. */
/** Agrega al Historial los productos vendidos que no estaban. Devuelve cuántos agregó. */
function agregarSkusNuevos_(filas, registros) {
  let n = 0;
  const existentes = new Set(filas.map(f => String(f[0]).trim() + '|' + String(f[1]).trim()));
  registros.forEach(r => {
    const llave = String(r.llave || '').trim();
    if (r.tipo !== 'VENTA' || !llave || PLATS_HISTORIAL.indexOf(r.plat) < 0) return;
    const k = r.plat + '|' + llave;
    if (existentes.has(k)) return;
    existentes.add(k);
    filas.push([r.plat, llave, r.producto, '', '', '', '', '', '']);
    n++;
  });
  return n;
}

/**
 * Deja el Historial (en memoria) listo para escribir: lo ordena (si `ordenar`), y calcula Estado,
 * "Vigente desde" ("Todas las ventas" si no tiene fecha) y el grupo (filas alternadas por producto).
 */
function procesarHistorial_(filas, ordenar) {
  if (ordenar) {
    filas.sort((a, b) => {
      const pa = ORDEN_PLATAFORMA[String(a[0]).trim()], pb = ORDEN_PLATAFORMA[String(b[0]).trim()];
      return ((pa === undefined ? 9 : pa) - (pb === undefined ? 9 : pb)) ||
        String(a[2]).localeCompare(String(b[2])) || String(a[1]).localeCompare(String(b[1])) || (tDesde_(a) - tDesde_(b));
    });
  }
  const hoy = inicioDia(new Date()).getTime();
  const fmt = t => Utilities.formatDate(new Date(t), zona(), 'dd/MM/yyyy');
  const grupos = {};
  filas.forEach((f, i) => {
    const llave = String(f[HC.LLAVE - 1]).trim();
    if (!llave) { f[HC.ESTADO - 1] = ''; return; }
    const k = String(f[HC.PLAT - 1]).trim() + '|' + llave;
    (grupos[k] = grupos[k] || []).push(i);
  });
  // Estado por producto (misma regla que buscarCosto: gana la última fila con fecha <= hoy)
  Object.keys(grupos).forEach(k => {
    const idx = grupos[k];
    const con = idx.filter(i => tieneCostoH_(filas[i][HC.COSTO - 1])).sort((a, b) => tDesde_(filas[a]) - tDesde_(filas[b]));
    idx.forEach(i => { if (!tieneCostoH_(filas[i][HC.COSTO - 1])) filas[i][HC.ESTADO - 1] = con.length ? 'Vacía (no se usa)' : 'Falta costo'; });
    if (!con.length) return;
    let vig = 0;
    con.forEach((i, j) => { if (tDesde_(filas[i]) <= hoy) vig = j; });
    con.forEach((i, j) => {
      if (j === vig) { filas[i][HC.ESTADO - 1] = 'Vigente'; return; }
      if (j > vig) { filas[i][HC.ESTADO - 1] = 'Desde ' + fmt(tDesde_(filas[i])); return; }
      const sig = tDesde_(filas[con[j + 1]]);
      filas[i][HC.ESTADO - 1] = sig > tDesde_(filas[i]) ? 'Anterior · hasta ' + fmt(sig - 864e5) : 'Anterior (reemplazado)';
    });
  });
  let grupo = 0, antes = null;
  filas.forEach(f => {
    const k = String(f[HC.PLAT - 1]).trim() + '|' + String(f[HC.LLAVE - 1]).trim();
    if (antes !== null && k !== antes) grupo++;
    antes = k;
    f[HC.GRUPO - 1] = grupo % 2;
    if (String(f[HC.LLAVE - 1]).trim() && !esFecha(f[HC.DESDE - 1])) f[HC.DESDE - 1] = VIGENTE_TODAS;
    while (f.length < HIST_COLS) f.push('');
  });
  return filas;
}

/** Escribe el Historial solo si cambió (valores; los colores son reglas de la hoja). */
function escribirHistorial_(hist, filas) {
  const sh = hist.sh;
  const N = filas.length;
  const iguales = N === hist.vals.length && filas.every((f, i) => filaIgual_(f, hist.vals[i]));
  if (iguales) return false;
  if (N) {
    asegurarFilasHoja_(sh, N + 2, () => formatoHistorial_(sh));
    reintentar_(() => sh.getRange(2, 1, N, HIST_COLS).setValues(filas.map(f => f.slice(0, HIST_COLS))));
  }
  if (hist.ultima > N + 1) reintentar_(() => sh.getRange(N + 2, 1, hist.ultima - N - 1, HIST_COLS).clearContent());
  hist.vals = filas.map(f => f.slice(0, HIST_COLS));
  hist.ultima = N + 1;
  return true;
}

/** Si escribes un costo directo en el Historial: queda "Escrito a mano" con la fecha de hoy, y se recalcula todo. */
function alEditarHistorial_(rango) {
  const sh = rango.getSheet();
  if (rango.getLastRow() < 2) return;
  if (rango.getColumn() <= HC.COSTO && rango.getLastColumn() >= HC.COSTO) {
    const f1 = Math.max(rango.getRow(), 2);
    const nf = rango.getLastRow() - f1 + 1;
    const costos = sh.getRange(f1, HC.COSTO, nf, 1).getValues();
    const ahora = new Date();
    sh.getRange(f1, HC.ORIGEN, nf, 2).setValues(costos.map(c => (c[0] === '' ? ['', ''] : [ORIGEN_MANO, ahora])));
  }
  const hist = leerHistorial_();
  procesarHistorial_(hist.filas, false); // sin reordenar mientras escribes
  escribirHistorial_(hist, hist.filas);
  recalcularVentas_(mapaCostos_(hist.filas));
  construirResumen_();
}

/** Cuando escribes un Costo unit. en una hoja de ventas, se guarda en el Historial. */
function aprenderCostos_(plat, filasEditadas) {
  const esq = ESQ[plat];
  const hist = leerHistorial_();
  const filas = hist.filas;
  const mapa = mapaCostos_(filas);
  filasEditadas.forEach(f => {
    const costo = f[esq.col.costoU];
    if (!f[esq.col.id] || esBanda_(String(f[esq.col.id])) || costo === '' || isNaN(Number(costo))) return;
    // en un mes congelado el costo queda solo en esa venta (no cambia el Historial ni otras ventas)
    if (esFecha(f[esq.col.fecha]) && estaCongelado(f[esq.col.fecha])) return;
    const llave = String(f[esq.col.llave]).trim();
    if (!llave) return;
    const valor = Math.abs(Number(costo));
    const k = plat + '|' + llave;
    const origen = ORIGEN_MANO + ' (en ' + esq.hoja + ')';
    if (!mapa[k]) {
      // primer costo del producto: se completa su fila (sin fecha = aplica a todas las ventas)
      const vacia = filas.find(h => String(h[0]).trim() + '|' + String(h[1]).trim() === k && !tieneCostoH_(h[3]));
      if (vacia) { vacia[3] = valor; vacia[4] = ''; vacia[6] = origen; vacia[7] = new Date(); }
      else filas.push([plat, llave, f[esq.col.producto], valor, '', '', origen, new Date(), '']);
      mapa[k] = [{ t: 0, costo: valor }];
      return;
    }
    const fecha = esFecha(f[esq.col.fecha]) ? f[esq.col.fecha] : new Date();
    const desde = inicioDia(fecha);
    if (buscarCosto(mapa, plat, llave, fecha) === valor) return; // ya era ese costo
    const mismaFecha = filas.find(h => String(h[0]).trim() + '|' + String(h[1]).trim() === k && tDesde_(h) === desde.getTime());
    if (mismaFecha) { mismaFecha[3] = valor; mismaFecha[6] = origen; mismaFecha[7] = new Date(); }
    else filas.push([plat, llave, f[esq.col.producto], valor, desde, '', origen, new Date(), '']);
    (mapa[k] = mapa[k] || []).push({ t: desde.getTime(), costo: valor });
    mapa[k].sort((a, b) => a.t - b.t);
  });
  procesarHistorial_(filas, true);
  escribirHistorial_(hist, filas);
  return mapaCostos_(filas);
}

/**
 * Vuelve a aplicar los costos del Historial a las hojas de ventas: solo escribe Costo unit., Costo total y
 * Ganancia, y solo en las filas que cambiaron.
 */
function recalcularVentas_(mapa, plats) {
  (plats || [PLAT_ML, PLAT_WC]).forEach(plat => {
    const esq = ESQ[plat], c = esq.col;
    const lect = leerVentas_(plat);
    if (!lect.vals.length) return;
    let primera = -1, ultima = -1;
    const nuevos = lect.vals.map((f, i) => {
      const actual = [f[c.costoU], f[c.costoT], f[c.ganancia]];
      if (!lect.ids[i] || esBanda_(lect.ids[i])) return actual;
      const r = filaARegistro_(esq, plat, f);
      if (!esFecha(r.fecha)) return actual;
      if (!estaCongelado(r.fecha)) r.costoU = r.llave ? buscarCosto(mapa, plat, r.llave, r.fecha) : '';
      const calc = calcularFila(r);
      const nuevo = [r.costoU, calc.costoT, calc.ganancia];
      if (!filaIgual_(nuevo, actual)) { if (primera < 0) primera = i; ultima = i; }
      return nuevo;
    });
    if (primera < 0) return;
    const bloque = nuevos.slice(primera, ultima + 1);
    reintentar_(() => lect.sh.getRange(2 + primera, c.costoU + 1, bloque.length, 3).setValues(bloque));
  });
}

// ==================================================================
//  HOJAS DE VENTAS: LEER Y ESCRIBIR
// ==================================================================
// Cómo se escriben (para que Google no se agote):
// - Los colores son reglas de la hoja que leen los valores y la columna oculta "Estilo": se crean una vez.
// - Se compara lo que hay en la hoja con lo que debe quedar y se escribe solo lo distinto. Un pedido nuevo
//   se agrega insertando sus filas donde van (arriba, bajo la banda de su mes) sin reescribir el resto.
// - Si la hoja quedó desordenada o con filas sueltas, se reescribe completa (solo valores).

function hojaVentas_(plat) { return SpreadsheetApp.getActive().getSheetByName(ESQ[plat].hoja); }
function esBanda_(id) { return String(id).indexOf('MES-') === 0; }

/** Lee una hoja de ventas: {sh, vals (filas tal cual), ids, regs (ventas), ultima}. */
function leerVentas_(plat) {
  const esq = ESQ[plat];
  const sh = hojaVentas_(plat);
  const ultima = sh ? sh.getLastRow() : 0;
  const vals = ultima >= 2 ? reintentar_(() => sh.getRange(2, 1, ultima - 1, esq.n).getValues()) : [];
  const ids = vals.map(f => String(f[esq.col.id]).trim());
  const regs = [];
  vals.forEach((f, i) => {
    if (!ids[i] || esBanda_(ids[i])) return;
    const r = filaARegistro_(esq, plat, f);
    if (esFecha(r.fecha)) regs.push(r);
  });
  return { sh: sh, vals: vals, ids: ids, regs: regs, ultima: ultima };
}

function filaARegistro_(esq, plat, f) {
  const r = { plat: plat };
  esq.campos.forEach((c, i) => {
    if (c.calc || c.k === 'estilo') return;
    let v = f[i];
    if (c.k === 'fecha') v = esFecha(v) ? v : (v === '' || v === null || v === undefined ? null : new Date(v));
    else if (c.f === 'fecha') v = esFecha(v) ? v : '';
    else if (CAMPOS_NUM.indexOf(c.k) >= 0) v = (v === '' || v === null || v === undefined ? '' : num(v));
    else if (c.k !== 'costoU') v = (v === null || v === undefined) ? '' : String(v);
    r[c.k] = v;
  });
  r.tipo = tipoAnulacion(r) || 'VENTA';
  return r;
}

function registroAFila_(esq, r, estilo) {
  const calc = calcularFila(r);
  return esq.campos.map(c => {
    let v;
    if (c.calc) v = calc[c.k];
    else if (c.k === 'estilo') v = estilo;
    else v = r[c.k];
    return (v === undefined || v === null) ? '' : v;
  });
}

/** Estilo de la fila (columna oculta): lo usan las reglas de color. */
function estiloDe_(plat, r, par) {
  if (r.tipo !== 'VENTA') return EST.ANULADA;
  if (tieneSituacion(r, MARCA_CAMBIO)) return EST.CAMBIO;
  if (plat === PLAT_WC && /recogida|retiro|pickup/i.test(String(r.modo || '')) && r.estado !== 'Completado') return EST.RETIRO;
  return par ? EST.IMPAR : EST.PAR;
}

/** Lo más reciente arriba; los productos de un mismo pedido juntos. */
function ordenarRegistros_(registros) {
  const seg = r => Math.floor(r.fecha.getTime() / 1000);
  registros.sort((a, b) => (seg(b) - seg(a)) || String(a.pedido).localeCompare(String(b.pedido)) ||
    String(a.id).localeCompare(String(b.id)));
}

/** Las filas que debe tener la hoja, en orden, con una banda por mes: [{id, fila}]. */
function filasDeseadas_(plat, registros) {
  const esq = ESQ[plat];
  ordenarRegistros_(registros);
  // filas alternadas por pedido, contadas desde abajo dentro de cada mes: un pedido nuevo arriba (o uno
  // atrasado al medio) no cambia el color de los demás meses
  const par = new Map();
  let grupo = -1, pedidoAnt = null, mesAnt = null;
  for (let i = registros.length - 1; i >= 0; i--) {
    const p = String(registros[i].pedido), m = claveMes(registros[i].fecha);
    if (m !== mesAnt) { grupo = -1; mesAnt = m; pedidoAnt = null; }
    if (p !== pedidoAnt) { grupo++; pedidoAnt = p; }
    par.set(registros[i].id, grupo % 2);
  }
  const out = [];
  let mes = null;
  registros.forEach(r => {
    const k = claveMes(r.fecha);
    if (k !== mes) { mes = k; out.push(filaBanda_(esq, k)); }
    out.push({ id: r.id, fila: registroAFila_(esq, r, estiloDe_(plat, r, par.get(r.id))) });
  });
  return out;
}

function filaBanda_(esq, clave) {
  const fila = Array(esq.n).fill('');
  // con apóstrofo: si no, Sheets convierte "DICIEMBRE 2026" en una fecha
  fila[esq.col.fecha] = "'" + textoMes(clave) + (claveCongelada_(clave) ? '   🔒 congelado' : '');
  fila[esq.col.id] = 'MES-' + clave;
  fila[esq.col.estilo] = EST.BANDA;
  return { id: 'MES-' + clave, fila: fila };
}

/**
 * Escribe la hoja de ventas de una plataforma con `registros`. Antes vuelve a leer la hoja:
 * - una venta que está en la hoja y no viene en la lista se mantiene (nunca se pierden filas),
 *   salvo con opciones.reemplazar (lo usa "Eliminar meses");
 * - si escribiste algo a mano mientras corría una sincronización, se respeta tu cambio (opciones.orig).
 * opciones.mapa: costos del Historial (si no viene, se lee). Devuelve los registros escritos.
 */
function escribirVentas_(plat, registros, opciones) {
  opciones = opciones || {};
  const esq = ESQ[plat];
  const actual = leerVentas_(plat);
  if (!opciones.reemplazar) unirConHoja_(plat, registros, actual.regs, opciones.orig);
  registros = registros.filter(r => esFecha(r.fecha));
  aplicarAnulaciones(registros);
  aplicarCostos(registros, opciones.mapa || mapaCostos_(leerHistorial_().filas));
  registros.forEach(r => { if (!r.cliente) r.cliente = SIN_NOMBRE; });
  const deseado = filasDeseadas_(plat, registros);
  if (opciones.todo) reescribirVentas_(actual.sh, esq, plat, deseado, actual.ultima);
  else aplicarFilas_(actual.sh, esq, plat, actual, deseado);
  return registros;
}

/** Junta la lista a escribir con lo que ya está en la hoja (ver escribirVentas_). */
function unirConHoja_(plat, registros, enHoja, orig) {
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

/**
 * Deja la hoja igual a `deseado` escribiendo lo mínimo:
 * si las filas que ya estaban siguen en el mismo orden, inserta las nuevas donde van y escribe solo las
 * filas nuevas o cambiadas; si no (se quitaron filas, o la hoja quedó desordenada), la reescribe completa.
 */
function aplicarFilas_(sh, esq, plat, actual, deseado) {
  const N = deseado.length;
  const pos = new Map();
  let ordenado = actual.vals.length > 0;
  actual.ids.forEach((id, i) => { if (!id || pos.has(id)) ordenado = false; else pos.set(id, i); });
  if (ordenado) {
    const quedan = new Set(deseado.map(d => d.id));
    if (actual.ids.some(id => !quedan.has(id))) ordenado = false;
  }
  if (ordenado) {
    let ult = -1;
    for (const d of deseado) {
      if (!pos.has(d.id)) continue;
      if (pos.get(d.id) < ult) { ordenado = false; break; }
      ult = pos.get(d.id);
    }
  }
  if (!ordenado) return reescribirVentas_(sh, esq, plat, deseado, actual.ultima);

  // 1) Filas nuevas: se insertan filas vacías donde van, de abajo hacia arriba
  const bloques = [];
  let nuevas = 0;
  deseado.forEach(d => {
    if (!pos.has(d.id)) { nuevas++; return; }
    if (nuevas) { bloques.push({ antes: pos.get(d.id), n: nuevas }); nuevas = 0; }
  });
  const forzar = new Set();
  for (let b = bloques.length - 1; b >= 0; b--) {
    const antes = bloques[b].antes, n = bloques[b].n;
    if (antes === 0) {
      // arriba de todo: se insertan bajo la primera fila (así quedan dentro de las reglas de color)
      // y esa primera fila se vuelve a escribir en su nueva posición
      sh.insertRowsBefore(3, n);
      forzar.add(actual.ids[0]);
      formatoFilasVentas_(sh, esq, plat, 3, n);
    } else {
      sh.insertRowsBefore(2 + antes, n);
      formatoFilasVentas_(sh, esq, plat, 2 + antes, n);
    }
  }
  // las filas nuevas que van al final usan las filas vacías de abajo
  asegurarFilasHoja_(sh, N + 2, () => formatoVentas_(sh, esq, plat));
  // 2) Se escriben solo las filas nuevas y las que cambiaron
  const sucias = [];
  deseado.forEach((d, i) => {
    if (!pos.has(d.id) || forzar.has(d.id) || !filaIgual_(d.fila, actual.vals[pos.get(d.id)])) sucias.push(i);
  });
  escribirBloques_(sh, esq.n, deseado, sucias);
  return sucias.length;
}

/** Reescribe toda la hoja (solo valores) y limpia lo que sobra abajo. */
function reescribirVentas_(sh, esq, plat, deseado, ultima) {
  const N = deseado.length;
  asegurarFilasHoja_(sh, N + 2, () => formatoVentas_(sh, esq, plat));
  for (let i = 0; i < N; i += 2000) {
    const filas = deseado.slice(i, i + 2000).map(d => d.fila);
    reintentar_(() => sh.getRange(2 + i, 1, filas.length, esq.n).setValues(filas));
  }
  if (ultima > N + 1) reintentar_(() => sh.getRange(N + 2, 1, ultima - N - 1, esq.n).clearContent());
  achicarHoja_(sh, N + 1);
  return N;
}

/** Escribe las filas de `deseado` cuyos índices están en `idx`, en pocos bloques. */
function escribirBloques_(sh, ncols, deseado, idx) {
  if (!idx.length) return 0;
  let bloques = [];
  idx.forEach(i => {
    const b = bloques[bloques.length - 1];
    if (b && i - b.fin <= 3) b.fin = i; else bloques.push({ ini: i, fin: i });
  });
  if (bloques.length > 25) bloques = [{ ini: bloques[0].ini, fin: bloques[bloques.length - 1].fin }];
  bloques.forEach(b => {
    const filas = deseado.slice(b.ini, b.fin + 1).map(d => d.fila);
    reintentar_(() => sh.getRange(2 + b.ini, 1, filas.length, ncols).setValues(filas));
  });
  return bloques.length;
}

/** true si dos filas tienen los mismos valores (fechas al segundo, números a 2 decimales, texto sin espacios). */
function filaIgual_(a, b) {
  if (!b) return false;
  for (let i = 0; i < a.length; i++) if (normCelda_(a[i]) !== normCelda_(b[i])) return false;
  return true;
}

function normCelda_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return isFinite(v) ? String(Math.round(v * 100) / 100) : '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (esFecha(v)) return 'D' + Math.round(v.getTime() / 1000);
  let s = String(v);
  if (s.charAt(0) === "'") s = s.slice(1);
  s = s.trim();
  if (/^-?\d{1,15}(\.\d+)?$/.test(s)) return String(Math.round(Number(s) * 100) / 100); // "123" = 123
  return s;
}

/** Que la hoja tenga al menos `total` filas (con sus formatos y reglas de color). */
function asegurarFilasHoja_(sh, total, reformatear) {
  const max = sh.getMaxRows();
  if (max >= total) return;
  sh.insertRowsAfter(max, Math.max(total - max, FILAS_CRECER));
  if (reformatear) reformatear();
}

/** Si sobran muchas filas vacías al final (por ejemplo, después de eliminar meses), se quitan. */
function achicarHoja_(sh, ultimaUsada) {
  const sobra = sh.getMaxRows() - ultimaUsada - FILAS_MARGEN;
  if (sobra > FILAS_CRECER) sh.deleteRows(ultimaUsada + FILAS_MARGEN + 1, sobra);
}

/**
 * Al editar Ventas ML o Ventas Woo: se recalculan solo las filas editadas (y las del mismo pedido),
 * sin reescribir la hoja. Notas es texto libre: editarla no recalcula nada.
 */
function alEditarVentas_(rango, sh, esq) {
  const plat = platDeEsquema(esq), c = esq.col;
  const c1 = rango.getColumn(), c2 = rango.getLastColumn();
  const toca = k => (k in c) && c1 <= c[k] + 1 && c2 >= c[k] + 1;
  if (c1 === c2 && toca('notas')) return;
  const tocaCosto = toca('costoU'), tocaSit = toca('situacion');
  const tocaDinero = CAMPOS_DINERO_EDITABLES.some(toca);
  const tocaDoc = toca('doc') || toca('folio') || toca('boletaAnulada');
  if (!tocaCosto && !tocaSit && !tocaDinero && !tocaDoc) return;
  const ultima = sh.getLastRow();
  const f1 = Math.max(rango.getRow(), 2), f2 = Math.min(rango.getLastRow(), ultima);
  if (f2 < f1) return;
  // los productos de un mismo pedido están juntos: basta leer las filas de alrededor
  const w1 = Math.max(2, f1 - 40), w2 = Math.min(ultima, f2 + 40);
  const vals = sh.getRange(w1, 1, w2 - w1 + 1, esq.n).getValues();
  const antes = vals.map(f => f.slice());
  const e1 = f1 - w1, e2 = f2 - w1;
  const esVenta = f => { const id = String(f[c.id]).trim(); return !!id && !esBanda_(id); };

  // Documento / Folio / Boleta-Factura anulada: se copian a los demás productos del mismo pedido
  if (tocaDoc) {
    const nuevos = {};
    for (let i = e1; i <= e2; i++) {
      if (esVenta(vals[i])) nuevos[String(vals[i][c.pedido])] = [vals[i][c.doc], vals[i][c.folio], vals[i][c.boletaAnulada]];
    }
    vals.forEach((f, i) => {
      const v = nuevos[String(f[c.pedido])];
      if (!v || !esVenta(f) || (i >= e1 && i <= e2)) return;
      f[c.doc] = v[0]; f[c.folio] = v[1]; f[c.boletaAnulada] = v[2];
    });
  }
  // ML: Cargos o Bonificaciones a mano → Origen "Manual" (no se vuelven a calcular). Si los borras, vuelven a calcularse.
  if (plat === PLAT_ML && (toca('bonif') || toca('cargoEnvio'))) {
    for (let i = e1; i <= e2; i++) {
      const f = vals[i];
      if (esVenta(f)) f[c.bonifOrigen] = (f[c.bonif] === '' && f[c.cargoEnvio] === '') ? '' : 'Manual';
    }
  }
  // Woo: Envío (costo) escrito en otro producto del pedido → pasa a la fila que tiene el Envío cobrado
  if (plat === PLAT_WC && toca('cargoEnvio')) {
    for (let i = e1; i <= e2; i++) {
      const f = vals[i];
      if (!esVenta(f) || f[c.cargoEnvio] === '' || num(f[c.envioCobrado]) > 0) continue;
      const j = vals.findIndex(g => esVenta(g) && String(g[c.pedido]) === String(f[c.pedido]) && num(g[c.envioCobrado]) > 0);
      if (j < 0) continue; // pedido sin envío cobrado: el costo queda donde lo escribiste
      vals[j][c.cargoEnvio] = f[c.cargoEnvio];
      f[c.cargoEnvio] = '';
    }
  }
  // Costo unit.: se guarda en el Historial (y se aplica a las demás ventas de ese producto)
  const mapa = tocaCosto ? aprenderCostos_(plat, vals.slice(e1, e2 + 1)) : null;

  // Cada fila: anulación según Situación, Costo total y Ganancia
  vals.forEach((f, i) => {
    if (!esVenta(f)) return;
    const r = filaARegistro_(esq, plat, f);
    if (!esFecha(r.fecha)) return;
    aplicarAnulaciones([r]);
    let estilo = f[c.estilo];
    if (r.tipo !== 'VENTA') estilo = EST.ANULADA;
    else if (tieneSituacion(r, MARCA_CAMBIO)) estilo = EST.CAMBIO;
    else if (estilo === EST.ANULADA || estilo === EST.CAMBIO || estilo === '') estilo = paridadVecina_(vals, i, c);
    vals[i] = registroAFila_(esq, r, estilo);
  });
  const cambiadas = [];
  vals.forEach((f, i) => { if (!filaIgual_(f, antes[i])) cambiadas.push(i); });
  if (cambiadas.length) {
    const a = cambiadas[0], b = cambiadas[cambiadas.length - 1];
    sh.getRange(w1 + a, 1, b - a + 1, esq.n).setValues(vals.slice(a, b + 1));
  }
  if (mapa) recalcularVentas_(mapa, [plat]);
  construirResumen_();
}

/** Color alterno de una fila que vuelve a ser venta normal: el de otro producto del mismo pedido. */
function paridadVecina_(vals, i, c) {
  const pedido = String(vals[i][c.pedido]);
  const otra = vals.find((g, j) => j !== i && String(g[c.pedido]) === pedido && (g[c.estilo] === EST.PAR || g[c.estilo] === EST.IMPAR));
  return otra ? otra[c.estilo] : EST.PAR;
}

// ==================================================================
//  RESUMEN
// ==================================================================
const RES_COLS = 8;
const RES_ENCABEZADOS = ['Mes', 'Plataforma', 'Ventas', 'Costos', 'Cancel. / devol. ($)', 'N° cancel. / devol.', 'Pérdidas', 'Ganancia'];

/** Arma el Resumen (solo escribe si cambió). Si no se entregan las ventas, se leen de las hojas. */
function construirResumen_(regsML, regsWC) {
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_RESUMEN);
  if (!sh) return;
  const tz = zona();
  if (!regsML) regsML = leerVentas_(PLAT_ML).regs;
  if (!regsWC) regsWC = leerVentas_(PLAT_WC).regs;

  // Ventas y Ganancia solo cuentan ventas vigentes; cancelaciones/devoluciones se muestran aparte.
  // Pérdidas (lo anotado en "Pérdida / costo extra") se muestran aparte y se restan de la ganancia.
  const datos = {};
  const vacio = () => ({ ventas: 0, anu: 0, nanu: 0, perdidas: 0, ganancia: 0 });
  const acum = (fecha, plat, tipo, venta, ganancia, perdida) => {
    const k = claveMes(fecha);
    if (!datos[k]) datos[k] = { fecha: fecha };
    const a = datos[k][plat] = datos[k][plat] || vacio();
    if (tipo && tipo !== 'VENTA') { a.anu += venta; a.nanu++; } else a.ventas += venta;
    a.ganancia += ganancia; // en anuladas es −pérdida
    a.perdidas += Math.abs(perdida || 0);
  };
  [[PLAT_ML, regsML], [PLAT_WC, regsWC]].forEach(([p, regs]) => regs.forEach(r => {
    if (!esFecha(r.fecha)) return;
    const x = Object.assign({}, r, { tipo: tipoAnulacion(r) || 'VENTA' });
    acum(r.fecha, p, x.tipo, num(r.venta), calcularFila(x).ganancia, num(r.perdida));
  }));
  directasFilas().forEach(d => acum(d.fecha, PLAT_DIR, d.tipo, d.venta, d.ganancia, d.perdida));

  const filas = [];
  Object.keys(datos).sort().reverse().forEach(k => {
    const fechaMes = mesFecha(datos[k].fecha, tz);
    const banda = Array(RES_COLS).fill('');
    banda[0] = "'" + textoMes(k) + (claveCongelada_(k) ? '   🔒 congelado' : '');
    filas.push(banda);
    const tres = [PLAT_ML, PLAT_WC, PLAT_DIR].map(p => {
      const a = datos[k][p] || vacio();
      // Costos = comisiones + envíos − bonificaciones + costo de productos (sin las pérdidas, que van aparte)
      return [fechaMes, p, a.ventas, Math.round(a.ventas - a.ganancia - a.perdidas), a.anu, a.nanu, a.perdidas, a.ganancia];
    });
    tres.forEach(f => filas.push(f));
    const total = [fechaMes, 'TOTAL'];
    for (let c = 2; c < RES_COLS; c++) total.push(tres.reduce((s, f) => s + f[c], 0));
    filas.push(total);
  });

  const ultima = sh.getLastRow();
  const actual = ultima >= 2 ? reintentar_(() => sh.getRange(2, 1, ultima - 1, RES_COLS).getValues()) : [];
  const igual = filas.length <= actual.length && filas.every((f, i) => filaIgual_(f, actual[i])) &&
    actual.slice(filas.length).every(f => f.every(v => v === ''));
  if (!igual) {
    asegurarFilasHoja_(sh, filas.length + 2, () => formatoResumen_(sh));
    if (filas.length) reintentar_(() => sh.getRange(2, 1, filas.length, RES_COLS).setValues(filas));
    if (actual.length > filas.length) {
      reintentar_(() => sh.getRange(2 + filas.length, 1, actual.length - filas.length, RES_COLS).clearContent());
    }
  }
  const pr = props();
  const cong = congeladoHasta();
  const info = [['Última sincronización'],
    ['Mercado Libre: ' + (pr.getProperty('ULTIMA_SYNC_ML') || '-')],
    ['WooCommerce: ' + (pr.getProperty('ULTIMA_SYNC_WC') || '-') +
      (pr.getProperty('WC_FOLIOS') === 'no' ? ' · folios: falta actualizar Kodkulla Facturas en la tienda' : '')],
    ['Planilla de costos: ' + (pr.getProperty('ULTIMA_SYNC_COSTOS') || '-')],
    ['Meses congelados: ' + (cong ? 'hasta ' + textoMes(cong).toLowerCase() : 'ninguno')]];
  const infoActual = sh.getRange(1, 10, 5, 1).getValues();
  if (!info.every((f, i) => filaIgual_(f, infoActual[i]))) sh.getRange(1, 10, 5, 1).setValues(info);
}

// ==================================================================
//  CREACIÓN Y FORMATO DE LAS HOJAS
// ==================================================================
const FORMATOS = { fecha: 'dd/MM/yyyy', entero: '0', dinero: FORMATO_DINERO, texto: '@' };

/**
 * Crea las hojas que falten (con sus formatos y reglas de color). Devuelve false si la planilla tiene
 * hojas de una versión anterior (la v6 es para una planilla nueva).
 */
function asegurarHojas(silencioso) {
  const ss = SpreadsheetApp.getActive();
  const problema = hojasIncompatibles_();
  if (problema) {
    if (!silencioso) avisoFuerte_(problema);
    return false;
  }
  let creo = false;
  if (!ss.getSheetByName(HOJA_RESUMEN)) { crearResumen_(ss); creo = true; }
  [PLAT_ML, PLAT_WC].forEach((p, i) => { if (!hojaVentas_(p)) { crearHojaVentas_(ss, p, i + 1); creo = true; } });
  if (!ss.getSheetByName(HOJA_DIRECTAS)) { crearHojaDirectas(ss); creo = true; }
  if (!ss.getSheetByName(HOJA_COSTOS)) { crearHistorial_(ss); creo = true; }
  if (creo) {
    quitarHojasVacias_(ss);
    SpreadsheetApp.flush();
  }
  if (props().getProperty('FORMATO_HOJAS') !== FORMATO_HOJAS) {
    actualizarFormato_(ss);
    props().setProperty('FORMATO_HOJAS', FORMATO_HOJAS);
  }
  return true;
}

/**
 * Una sola vez al pegar una versión nueva: pone al día las listas de Situación, las reglas de color y las
 * columnas fijas (no toca anchos ni datos), y quita de Ventas Woo los CLIENTE QUIERE FACTURA que la v6.0
 * ponía sola.
 */
function actualizarFormato_(ss) {
  [PLAT_ML, PLAT_WC].forEach(p => {
    const esq = ESQ[p], sh = hojaVentas_(p);
    sh.setFrozenColumns(COLUMNAS_FIJAS);
    sh.getRange(2, esq.col.situacion + 1, sh.getMaxRows() - 1, 1).setDataValidation(listaDesplegable_(OPCIONES_SITUACION));
    sh.setConditionalFormatRules(reglasVentas_(sh, esq, p));
  });
  const d = ss.getSheetByName(HOJA_DIRECTAS);
  if (directasTieneFormatoActual(d)) {
    d.setFrozenColumns(COLUMNAS_FIJAS);
    d.getRange(2, DIR.SITUACION, d.getMaxRows() - 1, 1).setDataValidation(listaDesplegable_(OPCIONES_SITUACION_DIR));
    d.setConditionalFormatRules(reglasDirectas_(d));
  }
  const c = ESQ[PLAT_WC].col, w = leerVentas_(PLAT_WC);
  let quitadas = 0;
  const sit = w.vals.map(f => {
    const sobra = facturaSinBoleta_(f[c.situacion], f[c.doc], f[c.boletaAnulada]) && !(esFecha(f[c.fecha]) && estaCongelado(f[c.fecha]));
    if (sobra) quitadas++;
    return [sobra ? '' : f[c.situacion]];
  });
  if (quitadas) reintentar_(() => w.sh.getRange(2, c.situacion + 1, sit.length, 1).setValues(sit));
}

/** CLIENTE QUIERE FACTURA en una venta que nunca tuvo boleta: no corresponde (era una marca automática). */
function facturaSinBoleta_(situacion, doc, boletaAnulada) {
  return String(situacion || '').trim() === MARCA_FACTURA && !/^boleta/i.test(String(doc || '').trim()) &&
    !String(boletaAnulada || '').trim();
}

let INCOMPATIBLE_ = null;
/** '' si las hojas que existen tienen las columnas de esta versión; si no, el mensaje para el usuario. */
function hojasIncompatibles_() {
  if (INCOMPATIBLE_ !== null) return INCOMPATIBLE_;
  const ss = SpreadsheetApp.getActive();
  const esperadas = {};
  esperadas[HOJA_ML] = ESQ[PLAT_ML].campos.map(c => c.t);
  esperadas[HOJA_WC] = ESQ[PLAT_WC].campos.map(c => c.t);
  esperadas[HOJA_DIRECTAS] = DIR_ENCABEZADOS;
  esperadas[HOJA_COSTOS] = HIST_ENCABEZADOS.slice(0, HIST_VISIBLES);
  const malas = Object.keys(esperadas).filter(nombre => {
    const sh = ss.getSheetByName(nombre);
    if (!sh || sh.getLastRow() === 0) return false;
    const n = esperadas[nombre].length;
    const enc = reintentar_(() => sh.getRange(1, 1, 1, Math.min(Math.max(sh.getLastColumn(), 1), sh.getMaxColumns())).getValues())[0].map(String);
    return enc.slice(0, n).join('|') !== esperadas[nombre].join('|') || (nombre !== HOJA_COSTOS && enc.slice(n).some(Boolean));
  });
  INCOMPATIBLE_ = malas.length
    ? 'Esta planilla tiene hojas de una versión anterior del script (' + malas.join(', ') + ') y la v6 es para una ' +
      'planilla NUEVA (no transforma hojas antiguas: eso era lo que hacía que Google se agotara).\n\n' +
      'Crea una planilla nueva en Google Drive, pega ahí este script y usa Ventas → "3. Importar desde la planilla ' +
      'anterior" para traer tus datos. En esta planilla puedes volver a pegar la versión anterior.'
    : '';
  return INCOMPATIBLE_;
}
function hojasCompatibles_() { return !hojasIncompatibles_(); }

/** Una planilla nueva trae "Hoja 1": si está vacía, se quita (ya están las hojas del script). */
function quitarHojasVacias_(ss) {
  ss.getSheets().forEach(h => {
    if (/^(Hoja|Sheet)\s?\d+$/i.test(h.getName()) && h.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(h);
  });
}

/** Deja la hoja con exactamente n columnas (una hoja nueva trae 26: de la A a la Z). */
function ajustarColumnas_(sh, n) {
  const max = sh.getMaxColumns();
  if (max < n) sh.insertColumnsAfter(max, n - max);
  else if (max > n) sh.deleteColumns(n + 1, max - n);
}

function a1_(fila, col, nf, nc) {
  return letra(col - 1) + fila + ':' + letra(col + (nc || 1) - 2) + (fila + nf - 1);
}

function listaDesplegable_(opciones) {
  return SpreadsheetApp.newDataValidation().requireValueInList(opciones, true).setAllowInvalid(true).build();
}

/** Arma una regla de color. fmt: {bg, color, bold, italic} */
function regla_(formula, rangos, fmt) {
  let b = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula).setRanges(rangos);
  if (fmt.bg) b = b.setBackground(fmt.bg);
  if (fmt.color) b = b.setFontColor(fmt.color);
  if (fmt.bold) b = b.setBold(true);
  if (fmt.italic) b = b.setItalic(true);
  return b.build();
}

function crearHojaVentas_(ss, plat, idx) {
  const esq = ESQ[plat];
  const sh = ss.insertSheet(esq.hoja, Math.min(idx, ss.getSheets().length));
  ajustarColumnas_(sh, esq.n);
  sh.getRange(1, 1, 1, esq.n).setValues([esq.campos.map(c => c.t)]);
  formatoVentas_(sh, esq, plat);
  return sh;
}

/** Encabezado, anchos, formatos de columna, listas y reglas de color de Ventas ML / Ventas Woo. */
function formatoVentas_(sh, esq, plat) {
  const t = TEMA[plat];
  sh.getRange(1, 1, 1, esq.n).setFontWeight('bold').setBackground(t.encabezado).setFontColor(t.encabezadoTxt)
    .setWrap(true).setVerticalAlignment('middle');
  sh.setFrozenRows(1);
  sh.setFrozenColumns(COLUMNAS_FIJAS);
  sh.setTabColor(t.pestana);
  [['fecha', 90], ['producto', 320], ['cliente', 160], ['situacion', 190], ['notas', 260], ['anulMotivo', 260]]
    .forEach(([k, w]) => sh.setColumnWidth(esq.col[k] + 1, w));
  sh.hideColumns(esq.visibles + 1, esq.n - esq.visibles);
  formatoFilasVentas_(sh, esq, plat, 2, sh.getMaxRows() - 1);
  sh.setConditionalFormatRules(reglasVentas_(sh, esq, plat));
}

/** Formatos de número, ajuste de texto y listas de un bloque de filas. */
function formatoFilasVentas_(sh, esq, plat, fila, n) {
  if (n < 1) return;
  const porFormato = {};
  esq.campos.forEach((c, i) => {
    const f = FORMATOS[c.f];
    if (f) (porFormato[f] = porFormato[f] || []).push(a1_(fila, i + 1, n));
  });
  Object.keys(porFormato).forEach(f => sh.getRangeList(porFormato[f]).setNumberFormat(f));
  sh.getRangeList(['producto', 'cliente', 'modo', 'notas', 'anulMotivo'].map(k => a1_(fila, esq.col[k] + 1, n)))
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.getRange(fila, esq.col.doc + 1, n, 1).setDataValidation(
    listaDesplegable_(plat === PLAT_ML ? OPCIONES_DOCUMENTO_ML : OPCIONES_DOCUMENTO));
  sh.getRange(fila, esq.col.situacion + 1, n, 1).setDataValidation(listaDesplegable_(OPCIONES_SITUACION));
}

/**
 * Reglas de color de Ventas ML / Ventas Woo. Sin comas en las fórmulas (funcionan con cualquier
 * configuración regional). El orden importa: en cada celda manda la primera regla que se cumple.
 */
function reglasVentas_(sh, esq, plat) {
  const t = TEMA[plat];
  const filas = sh.getMaxRows() - 1;
  const L = k => letra(esq.col[k]);
  const col = (k, n) => sh.getRange(2, esq.col[k] + 1, filas, n || 1);
  const todo = sh.getRange(2, 1, filas, esq.visibles);
  const E = '$' + L('estilo') + '2', S = '$' + L('situacion') + '2', D = '$' + L('doc') + '2';
  const F = '$' + L('folio') + '2', ID = '$' + L('id') + '2', P = '$' + L('pedido');
  const dRel = L('doc'); // relativa: en Folio y Boleta/Factura anulada compara su propia columna
  const repetido = '=(' + P + '2=' + P + '1)*(' + dRel + '2=' + dRel + '1)*(' + dRel + '2<>"")';
  const reglas = [
    // banda del mes
    regla_('=' + E + '=' + EST.BANDA, [todo], { bg: t.banda, color: t.bandaTxt, bold: true }),
    // Nota de crédito: solo la celda Documento en rojo
    regla_('=' + D + '="' + DOC_NC + '"', [col('doc')], { bg: COLOR_NC, color: COLOR_NC_TXT, bold: true }),
    // cancelada / devuelta: toda la fila en rojo
    regla_('=(' + E + '=' + EST.ANULADA + ')+(' + S + '="' + MARCA_ANULADA + '")', [todo],
      { bg: COLOR.rojaFondo, color: COLOR.rojaTxt, bold: true }),
    // CLIENTE QUIERE FACTURA (Situación) y Documento/Folio mientras no sea Factura
    regla_('=' + S + '="' + MARCA_FACTURA + '"', [col('situacion')], { bg: COLOR_FACTURA }),
    regla_('=' + S + '="' + SIT_PARCIAL + '"', [col('situacion')], { bg: COLOR_PARCIAL }),
    regla_('=' + S + '="' + MARCA_ENVIO + '"', [col('situacion')], { bg: COLOR_ENVIO }),
    regla_('=(' + S + '="' + MARCA_FACTURA + '")*(' + D + '<>"Factura")', [col('doc', 2)], { bg: COLOR_FACTURA }),
    // sin documento
    plat === PLAT_ML
      ? regla_('=' + D + '="Sin factura"', [col('doc')], { bg: COLOR.naranjo })
      : regla_('=(' + D + '="")*(' + F + '="")*(' + ID + '<>"")', [col('doc')], { bg: COLOR.naranjo }),
    // falta el costo
    regla_('=($' + L('costoU') + '2="")*(' + ID + '<>"")', [col('costoU')], { bg: COLOR.amarillo }),
    // CAMBIO DE PRODUCTO: toda la fila en azul
    regla_('=(' + E + '=' + EST.CAMBIO + ')+(' + S + '="' + MARCA_CAMBIO + '")', [todo], { bg: COLOR_CAMBIO, color: COLOR_CAMBIO_TXT })
  ];
  if (plat === PLAT_WC) {
    // retiro en local pendiente: fila verde, Método envío y Estado en negrita
    reglas.push(regla_('=' + E + '=' + EST.RETIRO, [col('modo', 2)], { bg: COLOR_RETIRO, bold: true }));
    reglas.push(regla_('=' + E + '=' + EST.RETIRO, [todo], { bg: COLOR_RETIRO }));
  }
  // mismo documento que el producto de arriba (mismo pedido): en gris claro
  reglas.push(regla_(repetido + '*(' + E + '=' + EST.IMPAR + ')', [col('doc', 3)], { bg: t.tintes[1], color: COLOR_REPETIDO }));
  reglas.push(regla_(repetido, [col('doc', 3)], { color: COLOR_REPETIDO }));
  // filas alternadas por pedido
  reglas.push(regla_('=' + E + '=' + EST.IMPAR, [todo], { bg: t.tintes[1] }));
  return reglas;
}

// ---------------- Resumen ----------------
function crearResumen_(ss) {
  const sh = ss.insertSheet(HOJA_RESUMEN, 0);
  ajustarColumnas_(sh, 10);
  sh.getRange(1, 1, 1, RES_COLS).setValues([RES_ENCABEZADOS]);
  formatoResumen_(sh);
  return sh;
}

function formatoResumen_(sh) {
  const filas = sh.getMaxRows() - 1;
  sh.getRange(1, 1, 1, RES_COLS).setFontWeight('bold').setBackground(COLOR.encabezado).setFontColor(COLOR.encabezadoTxt);
  sh.getRange(1, 10).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.setTabColor('#0b2e13');
  [150, 130, 110, 110, 130, 120, 100, 110, 30, 430].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.getRange(2, 1, filas, 1).setNumberFormat('mmmm yyyy');
  sh.getRangeList([a1_(2, 3, filas, 3), a1_(2, 7, filas, 2)]).setNumberFormat(FORMATO_DINERO);
  sh.getRange(2, 6, filas, 1).setNumberFormat('0');
  const todo = sh.getRange(2, 1, filas, RES_COLS);
  sh.setConditionalFormatRules([
    regla_('=$B2="TOTAL"', [todo], { bg: COLOR.total, bold: true }),
    regla_('=($A2<>"")*($B2="")', [todo], { bg: COLOR.banda, color: COLOR.bandaTxt, bold: true }),
    regla_('=$B2="' + PLAT_ML + '"', [todo], { bg: TEMA[PLAT_ML].resumen }),
    regla_('=$B2="' + PLAT_WC + '"', [todo], { bg: TEMA[PLAT_WC].resumen }),
    regla_('=$B2="' + PLAT_DIR + '"', [todo], { bg: TEMA[PLAT_DIR].resumen })
  ]);
}

// ---------------- Historial de costos ----------------
function crearHistorial_(ss) {
  const sh = ss.insertSheet(HOJA_COSTOS);
  ajustarColumnas_(sh, HIST_COLS);
  sh.getRange(1, 1, 1, HIST_COLS).setValues([HIST_ENCABEZADOS]);
  formatoHistorial_(sh);
  return sh;
}

function formatoHistorial_(sh) {
  const filas = sh.getMaxRows() - 1;
  const enc = sh.getRange(1, 1, 1, HIST_VISIBLES);
  enc.setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
  sh.getRange(1, 1, 1, 3).setBackground(HIST_COLOR.grupo.producto);
  sh.getRange(1, 4, 1, 3).setBackground(HIST_COLOR.grupo.costo);
  sh.getRange(1, 7, 1, 2).setBackground(HIST_COLOR.grupo.origen);
  sh.setTabColor('#548235');
  sh.setFrozenRows(1);
  sh.setHiddenGridlines(true);
  sh.setRowHeight(1, 34);
  [120, 210, 320, 105, 120, 165, 270, 125].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.hideColumns(HC.GRUPO, 1);
  sh.getRange(1, HC.DESDE).setNote('"Todas las ventas" = el costo aplica a todas las ventas de ese producto.\n' +
    'Si el costo cambia, se agrega otra fila con la fecha desde la que rige.');
  sh.getRange(1, HC.ESTADO).setNote('Lo pone el script:\nVigente = el costo que se usa hoy.\n' +
    'Anterior = solo para ventas antiguas (en gris).\nFalta costo = no está en la planilla de costos ni lo escribiste (en rojo).');
  sh.getRange(1, HC.ORIGEN).setNote('De dónde salió el costo: PMP de la planilla de costos (y con cuántas compras), ' +
    'costo de un pack, o escrito a mano.');
  const c = (col, n) => sh.getRange(2, col, filas, n || 1);
  c(HC.PLAT).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(PLATS_HISTORIAL, true).build())
    .setHorizontalAlignment('center').setFontSize(9);
  c(HC.LLAVE).setNumberFormat('@').setFontWeight('bold');
  c(HC.PRODUCTO).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  c(HC.COSTO).setNumberFormat(FORMATO_DINERO);
  c(HC.DESDE).setNumberFormat('dd/MM/yyyy').setHorizontalAlignment('center');
  c(HC.ESTADO).setFontSize(9);
  c(HC.ORIGEN).setFontSize(9).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  c(HC.FECHA).setNumberFormat('dd/MM/yyyy HH:mm').setFontSize(9).setHorizontalAlignment('center').setFontColor(HIST_COLOR.gris);
  const resto = c(HC.LLAVE, HIST_VISIBLES - 1);
  const F = '$F2', I = '$I2';
  sh.setConditionalFormatRules([
    regla_('=' + F + '="Falta costo"', [resto], { bg: HIST_COLOR.rojo, color: HIST_COLOR.rojoTxt, bold: true }),
    regla_('=(LEFT(' + F + ')="A")+(' + F + '="Vacía (no se usa)")', [resto],
      { bg: HIST_COLOR.anterior, color: HIST_COLOR.anteriorTxt, italic: true }),
    regla_('=$A2="' + PLAT_ML + '"', [c(HC.PLAT)], { bg: HIST_COLOR.plataforma[PLAT_ML], bold: true }),
    regla_('=$A2="' + PLAT_WC + '"', [c(HC.PLAT)], { bg: HIST_COLOR.plataforma[PLAT_WC], bold: true }),
    regla_('=(' + F + '="Vigente")*(' + I + '=1)', [c(HC.COSTO)], { bg: HIST_COLOR.costo[1], bold: true }),
    regla_('=' + F + '="Vigente"', [c(HC.COSTO)], { bg: HIST_COLOR.costo[0], bold: true }),
    regla_('=' + I + '=1', [c(HC.COSTO)], { bg: HIST_COLOR.costo[1] }),
    regla_('=$B2<>""', [c(HC.COSTO)], { bg: HIST_COLOR.costo[0] }),
    regla_('=(' + F + '="Vigente")*(' + I + '=1)', [c(HC.ESTADO)], { bg: HIST_COLOR.fondo[1], color: HIST_COLOR.vigente, bold: true }),
    regla_('=' + F + '="Vigente"', [c(HC.ESTADO)], { color: HIST_COLOR.vigente, bold: true }),
    regla_('=(LEFT(' + F + ')="D")*(' + I + '=1)', [c(HC.ESTADO)], { bg: HIST_COLOR.fondo[1], color: HIST_COLOR.programado }),
    regla_('=LEFT(' + F + ')="D"', [c(HC.ESTADO)], { color: HIST_COLOR.programado }),
    regla_('=' + I + '=1', [resto], { bg: HIST_COLOR.fondo[1] })
  ]);
}

/** Menú: vuelve a dar formato a todas las hojas y reescribe Ventas ML y Ventas Woo (por si algo se desordenó). */
function repararFormato() {
  const ui = SpreadsheetApp.getUi();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  try {
    if (!asegurarHojas()) return;
    const ss = SpreadsheetApp.getActive();
    [PLAT_ML, PLAT_WC].forEach(p => {
      const esq = ESQ[p], sh = hojaVentas_(p);
      ajustarColumnas_(sh, esq.n);
      sh.getRange(1, 1, 1, esq.n).setValues([esq.campos.map(c => c.t)]);
      formatoVentas_(sh, esq, p);
    });
    formatoHistorial_(ss.getSheetByName(HOJA_COSTOS));
    formatoResumen_(ss.getSheetByName(HOJA_RESUMEN));
    formatoDirectas_(ss.getSheetByName(HOJA_DIRECTAS));
    const hist = leerHistorial_();
    procesarHistorial_(hist.filas, true);
    hist.vals = []; // se escribe sí o sí
    escribirHistorial_(hist, hist.filas);
    const mapa = mapaCostos_(hist.filas);
    const fin = {};
    [PLAT_ML, PLAT_WC].forEach(p => { fin[p] = escribirVentas_(p, leerVentas_(p).regs, { mapa: mapa, todo: true }); });
    construirResumen_(fin[PLAT_ML], fin[PLAT_WC]);
  } catch (e) {
    if (!esTiempoAgotado_(e)) throw e;
    registrarCorte_(e);
    ui.alert('Google tardó demasiado en responder. Vuelve a intentarlo en unos minutos.');
    return;
  } finally {
    lock.releaseLock();
  }
  ui.alert('Listo: formatos, colores y orden de las hojas revisados.');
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

/** true si el mes 'yyyy-MM' está congelado. */
function claveCongelada_(clave) {
  const h = congeladoHasta();
  return !!h && clave <= h;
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
  leerVentas_(PLAT_ML).regs.forEach(r => sumar(r.fecha, 'ml'));
  leerVentas_(PLAT_WC).regs.forEach(r => sumar(r.fecha, 'woo'));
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
    if (!asegurarHojas()) return;
    guardarCongelado_(clave);
    const mapa = mapaCostos_(leerHistorial_().filas);
    const fin = {};
    [PLAT_ML, PLAT_WC].forEach(p => { fin[p] = escribirVentas_(p, leerVentas_(p).regs, { mapa: mapa }); });
    construirResumen_(fin[PLAT_ML], fin[PLAT_WC]);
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
    const ids = vals.map(f => String(f[esq.col.id]).trim());
    // cada venta es del mes de su fecha; la banda del mes dice su mes en el ID ("MES-2026-12")
    const claves = vals.map((f, i) => (esBanda_(ids[i]) ? ids[i].slice(4) : (ids[i] && esFecha(f[esq.col.fecha]) ? claveMes(f[esq.col.fecha]) : null)));
    filas += vals.filter((f, i) => ids[i] && !esBanda_(ids[i]) && enRango(claves[i])).length;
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
    if (!asegurarHojas()) return;
    // primero congelar: así, aunque Google cortara el script a la mitad, nada de esos meses vuelve a cargarse
    if (congeladoHasta() < clave) guardarCongelado_(clave);
    const inicio = inicioMesSiguiente(clave);
    if (fechaInicio() < inicio) props().setProperty('FECHA_INICIO', inicio.toISOString());
    const mapa = mapaCostos_(leerHistorial_().filas);
    const fin = {};
    [PLAT_ML, PLAT_WC].forEach(p => {
      const quedan = leerVentas_(p).regs.filter(r => claveMes(r.fecha) > clave);
      fin[p] = escribirVentas_(p, quedan, { reemplazar: true, mapa: mapa });
    });
    directasEliminarHasta_(clave);
    construirResumen_(fin[PLAT_ML], fin[PLAT_WC]);
  } finally {
    lock.releaseLock();
  }
  ui.alert('Listo: se eliminaron las ventas hasta ' + mmAaaa(clave) + '.\n\n' +
    'Quedan congelados hasta ' + mmAaaa(congeladoHasta()) + ' y la fecha de inicio es ' +
    Utilities.formatDate(fechaInicio(), zona(), 'dd/MM/yyyy') + '. El Historial de costos no cambió.');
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

function crearHojaDirectas(ss) {
  const sh = ss.insertSheet(HOJA_DIRECTAS, Math.min(3, ss.getSheets().length));
  ajustarColumnas_(sh, DIR_NCOLS);
  sh.getRange(1, 1, 1, DIR_NCOLS).setValues([DIR_ENCABEZADOS]);
  formatoDirectas_(sh);
  return sh;
}

/**
 * Formatos, listas y colores (reglas de la hoja): encabezado gris, filas alternadas, primera venta del mes
 * destacada, anuladas en rojo. Se aplica al crear la hoja y cuando la hoja crece (filas agregadas abajo).
 */
function formatoDirectas_(sh) {
  if (!directasTieneFormatoActual(sh)) return;
  const filas = Math.max(sh.getMaxRows() - 1, 1);
  const t = TEMA[PLAT_DIR];
  sh.getRange(1, 1, 1, DIR_NCOLS).setFontWeight('bold').setBackground(t.encabezado)
    .setFontColor(t.encabezadoTxt).setWrap(true);
  sh.setTabColor(t.pestana);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(COLUMNAS_FIJAS);
  sh.setColumnWidth(DIR.CLIENTE, 180);
  sh.setColumnWidth(DIR.PRODUCTO, 300);
  sh.setColumnWidth(DIR.SITUACION, 190);
  sh.setColumnWidth(DIR.NOTAS, 260);
  sh.hideColumns(DIR_VISIBLES + 1, DIR_NCOLS - DIR_VISIBLES);
  const r = (col, n) => sh.getRange(2, col, filas, n || 1);
  r(DIR.FECHA).setNumberFormat('dd/MM/yyyy');
  r(DIR.CANT, 2).setNumberFormat('0');
  sh.getRangeList([DIR.PRECIO, DIR.VENTA, DIR.ENVIO, DIR.COSTO_T, DIR.GANANCIA, DIR.PERDIDA, DIR.COMISION]
    .map(c => a1_(2, c, filas))).setNumberFormat(FORMATO_DINERO);
  sh.getRangeList([DIR.FOLIO, DIR.BOLETA_ANULADA, DIR.NOTAS].map(c => a1_(2, c, filas))).setNumberFormat('@');
  sh.getRangeList([DIR.PRODUCTO, DIR.CLIENTE, DIR.NOTAS].map(c => a1_(2, c, filas)))
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  r(DIR.MEDIO).setDataValidation(listaDesplegable_(DIR_MEDIOS));
  r(DIR.DOC).setDataValidation(listaDesplegable_(DIR_DOCUMENTOS));
  r(DIR.SITUACION).setDataValidation(listaDesplegable_(OPCIONES_SITUACION_DIR));
  sh.setConditionalFormatRules(reglasDirectas_(sh));
  props().setProperty('DIR_FILAS_FORMATO', String(sh.getMaxRows()));
}

/** Reglas de color de Ventas directas. */
function reglasDirectas_(sh) {
  const filas = Math.max(sh.getMaxRows() - 1, 1);
  const t = TEMA[PLAT_DIR];
  const r = (c, n) => sh.getRange(2, c, filas, n || 1);
  const todo = sh.getRange(2, 1, filas, DIR_VISIBLES);
  const col = n => letra(n - 1); // letra de una columna de esta hoja
  const L = col(DIR.DOC), O = col(DIR.SITUACION), S = col(DIR.ANULADA), J = col(DIR.COSTO_T);
  // Reglas sin comas (funcionan con cualquier configuración regional). En cada celda manda la primera que se cumple.
  return [
    // Nota de crédito: solo la celda Documento en rojo
    regla_('=$' + L + '2="' + DOC_NC + '"', [r(DIR.DOC)], { bg: COLOR_NC, color: COLOR_NC_TXT, bold: true }),
    // CLIENTE QUIERE FACTURA: Situación en naranjo, y Documento/Folio mientras no sea Factura
    regla_('=$' + O + '2="' + MARCA_FACTURA + '"', [r(DIR.SITUACION)], { bg: COLOR_FACTURA }),
    regla_('=($' + O + '2="' + MARCA_FACTURA + '")*($' + L + '2<>"Factura")', [r(DIR.DOC, 2)], { bg: COLOR_FACTURA }),
    // CLIENTE CAMBIA MÉTODO DE ENVÍO: celda Situación en celeste
    regla_('=$' + O + '2="' + MARCA_ENVIO + '"', [r(DIR.SITUACION)], { bg: COLOR_ENVIO }),
    // anulada (CANCELACIÓN / DEVOLUCIÓN en Situación): toda la fila en rojo
    regla_('=N($' + S + '2)+($' + O + '2="' + MARCA_ANULADA + '")', [todo], { bg: COLOR.rojaFondo, color: COLOR.rojaTxt, bold: true }),
    // falta el Costo total
    regla_('=ISNUMBER($A2)*($C2<>"")*($' + J + '2="")', [r(DIR.COSTO_T)], { bg: COLOR.amarillo }),
    // CAMBIO DE PRODUCTO: toda la fila en azul
    regla_('=$' + O + '2="' + MARCA_CAMBIO + '"', [todo], { bg: COLOR_CAMBIO, color: COLOR_CAMBIO_TXT }),
    // primera venta de cada mes
    regla_('=ISNUMBER($A2)*((YEAR($A2)*12+MONTH($A2))<>(YEAR(N($A1))*12+MONTH(N($A1))))', [todo], { bg: t.inicioMes, bold: true }),
    regla_('=ISEVEN(ROW())', [todo], { bg: t.tintes[1] })
  ];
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

/**
 * Al editar: fecha automática, Cantidad total, Precio unit. ↔ Venta total, y Ganancia.
 * Solo se escriben las celdas que cambian (así no se pisan fórmulas que hayas escrito en otras celdas).
 */
function directasOnEdit(sh, rango) {
  if (!directasTieneFormatoActual(sh)) return false;
  const fila1 = Math.max(rango.getRow(), 2);
  const nFilas = rango.getLastRow() - fila1 + 1;
  if (nFilas <= 0) return false;
  const c1 = rango.getColumn(), c2 = rango.getLastColumn();
  const toca = col => c1 <= col && c2 >= col;
  // si agregaste filas al final de la hoja, se les dan los mismos formatos y colores
  if (sh.getMaxRows() > Number(props().getProperty('DIR_FILAS_FORMATO') || 0)) formatoDirectas_(sh);
  // Notas es texto libre: escribir ahí no recalcula nada
  if (c1 === DIR.NOTAS && c2 === DIR.NOTAS) return false;
  const vals = sh.getRange(fila1, 1, nFilas, DIR_NCOLS).getValues();
  const cambios = {}; // columna → {fila: valor}
  vals.forEach((f, i) => {
    const fila = fila1 + i;
    const set = (col, valor) => {
      if (normCelda_(f[col - 1]) === normCelda_(valor) && typeof f[col - 1] === typeof valor) return;
      f[col - 1] = valor;
      (cambios[col] = cambios[col] || {})[fila] = valor;
    };
    const nombre = String(f[DIR.PRODUCTO - 1]).trim();
    const vacia = !nombre && f[DIR.VENTA - 1] === '' && f[DIR.CANT - 1] === '';
    if (vacia && !esFecha(f[DIR.FECHA - 1])) {
      set(DIR.GANANCIA, '');
      set(DIR.ANULADA, '');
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
    set(DIR.GANANCIA, calc.ganancia);
    set(DIR.ANULADA, calc.anulada);
  });
  // se escriben de a tramos de filas seguidas, por columna
  Object.keys(cambios).forEach(col => {
    const filas = Object.keys(cambios[col]).map(Number).sort((a, b) => a - b);
    let i = 0;
    while (i < filas.length) {
      let j = i;
      while (j + 1 < filas.length && filas[j + 1] === filas[j] + 1) j++;
      sh.getRange(filas[i], Number(col), j - i + 1, 1).setValues(filas.slice(i, j + 1).map(x => [cambios[col][x]]));
      i = j + 1;
    }
  });
  return Object.keys(cambios).length > 0 || toca(DIR.VENTA) || toca(DIR.COSTO_T) || toca(DIR.SITUACION) ||
    toca(DIR.PERDIDA) || toca(DIR.FECHA) || toca(DIR.ENVIO) || toca(DIR.COMISION);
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

// ---------------- Pegar varias ventas directas de una vez ----------------
const DIR_MEDIOS = ['Efectivo', 'Transferencia', 'Débito / Crédito', 'Mercado Pago', 'Otro'];
const DIR_DOCUMENTOS = OPCIONES_DOCUMENTO.concat(['Sin documento']);
const DIR_COLS_PEGAR = 13; // de Fecha (A) a Folio (M)
const DIR_TEXTO_IA = [
  'Convierte estas ventas a filas separadas por el signo | dentro de un bloque de código, sin encabezados ni explicaciones.',
  'Una fila por producto, ordenadas de la fecha más antigua a la más nueva.',
  'Cada fila tiene exactamente 13 datos (12 signos |), en este orden:',
  'Fecha|Cliente|Producto|Cantidad|Cantidad total|Precio unitario|Venta total|Medio de pago|Envío|Costo total|Ganancia|Documento|Folio',
  '',
  'Reglas:',
  '- Fecha: AAAA-MM-DD.',
  '- Montos: solo números, sin $ ni puntos (14000).',
  '- Venta total: total de ese producto con IVA incluido.',
  '- Precio unitario y Ganancia: siempre vacíos.',
  '- Cantidad total: igual a Cantidad, salvo que sea un pack (1 pack de 3 = 3).',
  '- Medio de pago: Efectivo, Transferencia, Débito / Crédito, Mercado Pago u Otro.',
  '- Documento: Boleta, Factura, Nota de crédito o Sin documento.',
  '- Envío y Costo total: lo que me costó a mí; si no aparece, vacío.',
  '- Si un dato no aparece o no se lee bien, déjalo vacío pero conserva su signo |. No inventes nada.',
  'Ejemplo: 2026-12-05|Juan Pérez|Toner 85A|2|2||14000|Transferencia||8000||Boleta|30512',
  'Después del bloque, dime qué filas tienen datos dudosos o faltantes.'
].join('\n');

/** Menú: ventana para pegar muchas ventas directas (por ejemplo, las que entrega una IA desde un escaneo). */
function pegarDirectas() {
  const html = '<style>body{font:13px Arial,sans-serif;margin:0}textarea{width:100%;box-sizing:border-box;font:12px monospace;white-space:pre}' +
    'button{margin:8px 8px 8px 0;padding:8px 14px;background:#434343;color:#fff;border:0;border-radius:4px;cursor:pointer}' +
    'button:disabled{opacity:.4;cursor:default}button.sec{background:#e0e0e0;color:#000}table{border-collapse:collapse;width:100%;font-size:12px}' +
    'td,th{border:1px solid #ddd;padding:3px 5px;text-align:left;vertical-align:top}th{background:#f3f3f3}' +
    '.error{background:#fde2e2}.repetida{background:#e0e0e0}.aviso{background:#fff3b0}#m{white-space:pre-wrap;margin:6px 0;font-weight:bold}</style>' +
    '<details><summary style="cursor:pointer">Texto para pedirle las ventas a la IA</summary><textarea id="ia" rows="9" readonly>' + escaparHtml_(DIR_TEXTO_IA) +
    '</textarea><button class="sec" onclick="copiar()">Copiar texto</button></details>' +
    '<p style="margin:8px 0 4px">Pega aquí las ventas (una por línea):</p><textarea id="t" rows="9" oninput="cambio()"></textarea>' +
    '<button id="r" onclick="revisar()">1. Revisar</button><button id="g" onclick="guardar()" disabled>2. Guardar</button>' +
    '<label id="lr" style="display:none"><input type="checkbox" id="rep" onchange="boton()"> guardar también las repetidas</label>' +
    '<div id="m"></div><div id="v"></div><script>' +
    'var R=null,$=function(i){return document.getElementById(i)};' +
    'function copiar(){$("ia").select();document.execCommand("copy")}' +
    'function cambio(){R=null;$("g").disabled=true;$("v").textContent="";$("m").textContent="";$("lr").style.display="none";$("rep").checked=false}' +
    'function n(){return R?R.buenas+($("rep").checked?R.repetidas:0):0}' +
    'function boton(){$("g").disabled=!n();$("g").textContent="2. Guardar"+(n()?" "+n()+" ventas":"")}' +
    'function falla(e){$("m").textContent="Error: "+e.message;$("r").disabled=false;$("t").disabled=false;boton()}' +
    'function revisar(){cambio();$("m").textContent="Revisando...";$("r").disabled=true;$("t").disabled=true;' +
    'google.script.run.withSuccessHandler(ver).withFailureHandler(falla).revisarDirectasPegadas($("t").value)}' +
    'function ver(x){R=x;$("r").disabled=false;$("t").disabled=false;$("m").textContent=x.texto;$("lr").style.display=x.repetidas?"":"none";' +
    'var t=document.createElement("table"),f=function(c,tag,k){var tr=t.insertRow();if(k)tr.className=k;c.forEach(function(s){var d=document.createElement(tag);d.textContent=s;tr.appendChild(d)})};' +
    'if(x.filas.length)f(["Línea","Fecha","Cliente","Producto","Cant.","Venta","Costo","Documento","Revisión"],"th");' +
    'x.filas.forEach(function(q){f(q.celdas,"td",q.estado)});$("v").textContent="";$("v").appendChild(t);boton()}' +
    'function guardar(){$("g").disabled=true;$("r").disabled=true;$("t").disabled=true;$("m").textContent="Guardando...";' +
    'google.script.run.withSuccessHandler(function(s){$("t").value="";$("t").disabled=false;$("r").disabled=false;cambio();boton();$("m").textContent=s})' +
    '.withFailureHandler(falla).guardarDirectasPegadas($("t").value,$("rep").checked)}</script>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(900).setHeight(620), 'Pegar ventas directas');
}

/** Lo que muestra la ventana antes de guardar (no escribe nada). */
function revisarDirectasPegadas(texto) {
  const xs = leerDirectasPegadas_(texto, hojaDirectasParaPegar_());
  const n = e => xs.filter(x => x.estado === e).length;
  const buenas = n('ok') + n('aviso'), total = xs.filter(x => x.estado === 'ok' || x.estado === 'aviso').reduce((s, x) => s + num(x.fila[DIR.VENTA - 1]), 0);
  const partes = [buenas + ' ventas listas para guardar, por $' + String(total).replace(/\B(?=(\d{3})+(?!\d))/g, '.')];
  if (n('aviso')) partes.push(n('aviso') + ' de ellas con algo para mirar (amarillo)');
  if (n('repetida')) partes.push(n('repetida') + ' ya estaban en la planilla (gris): no se guardan');
  if (n('error')) partes.push(n('error') + ' con error (rojo): no se guardan. Corrígelas arriba y vuelve a revisar');
  return { buenas: buenas, repetidas: n('repetida'), texto: xs.length ? partes.join('\n') : 'No encontré ventas en el texto.',
    filas: xs.map(x => {
      const v = c => String(x.fila[c - 1]);
      const f = x.fila[DIR.FECHA - 1];
      return { estado: x.estado, celdas: [String(x.linea), esFecha(f) ? Utilities.formatDate(f, zona(), 'dd/MM/yyyy') : String(f), v(DIR.CLIENTE), v(DIR.PRODUCTO),
        v(DIR.CANT), v(DIR.VENTA), v(DIR.COSTO_T), (v(DIR.DOC) + ' ' + v(DIR.FOLIO)).trim(), x.notas.join(' · ')] };
    }) };
}

/** Agrega las ventas pegadas al final de Ventas directas. Las filas con error nunca se guardan. */
function guardarDirectasPegadas(texto, conRepetidas) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.');
  try {
    const sh = hojaDirectasParaPegar_();
    const xs = leerDirectasPegadas_(texto, sh);
    const filas = xs.filter(x => x.estado === 'ok' || x.estado === 'aviso' || (conRepetidas && x.estado === 'repetida')).map(x => x.fila);
    if (!filas.length) return 'No había ventas para guardar.';
    filas.sort((a, b) => a[DIR.FECHA - 1].getTime() - b[DIR.FECHA - 1].getTime());
    const desde = ultimaDirecta_(filasDirectasHoja_(sh)) + 1;
    if (sh.getMaxRows() < desde + filas.length) {
      sh.insertRowsAfter(sh.getMaxRows(), desde + filas.length - sh.getMaxRows() + FILAS_CRECER);
      formatoDirectas_(sh);
    }
    // con apóstrofo: un texto que empieza con = o + no se convierte en fórmula
    const seguro = v => (typeof v === 'string' && /^[=+]/.test(v) ? "'" + v : v);
    reintentar_(() => sh.getRange(desde, 1, filas.length, DIR_NCOLS).setValues(filas.map(f => f.map(seguro))));
    let extra = '';
    try { construirResumen_(); } catch (e) { extra = '\nEl Resumen no se alcanzó a actualizar: se actualiza en la próxima sincronización.'; }
    return 'Listo: ' + filas.length + ' ventas guardadas en las filas ' + desde + ' a ' + (desde + filas.length - 1) + ' de Ventas directas.' + extra;
  } finally {
    lock.releaseLock();
  }
}

function hojaDirectasParaPegar_() {
  const problema = hojasIncompatibles_();
  if (problema) throw new Error(problema);
  asegurarHojas(true);
  const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_DIRECTAS);
  if (!directasTieneFormatoActual(sh)) throw new Error('la hoja Ventas directas no tiene las columnas originales.');
  return sh;
}

function filasDirectasHoja_(sh) {
  const u = sh.getLastRow();
  return u >= 2 ? reintentar_(() => sh.getRange(2, 1, u - 1, DIR_NCOLS).getValues()) : [];
}

/** Última fila de la hoja con algo escrito en las columnas visibles (1 si no hay ventas). */
function ultimaDirecta_(vals) {
  for (let i = vals.length - 1; i >= 0; i--) if (vals[i].slice(0, DIR_VISIBLES).some(v => v !== '')) return i + 2;
  return 1;
}

/**
 * Convierte el texto pegado en filas de Ventas directas: [{linea, fila, estado: ok|aviso|repetida|error, notas}].
 * Acepta datos separados por tabulación, | o ; (también una tabla con | a los lados).
 */
function leerDirectasPegadas_(texto, sh) {
  const enHoja = filasDirectasHoja_(sh);
  const limpio = t => String(t === null || t === undefined ? '' : t).trim().replace(/\s+/g, ' ').toLowerCase();
  const clave = f => [esFecha(f[DIR.FECHA - 1]) ? claveDia_(f[DIR.FECHA - 1]) : '', limpio(f[DIR.CLIENTE - 1]), limpio(f[DIR.PRODUCTO - 1]),
    normCelda_(f[DIR.CANT - 1]), normCelda_(f[DIR.VENTA - 1]), limpio(f[DIR.FOLIO - 1])].join('|');
  const claveFolio = f => (String(f[DIR.FOLIO - 1]).trim() ? limpio(f[DIR.DOC - 1]) + ' ' + limpio(f[DIR.FOLIO - 1]) : '');
  const ya = new Set(enHoja.map(clave)), folios = new Set(enHoja.map(claveFolio).filter(Boolean));
  const vistas = new Set();
  const hoy = new Date();
  const out = [];
  String(texto || '').split(/\r?\n/).forEach((lin, i) => {
    if (!lin.trim() || /^\s*```/.test(lin) || /^[\s|:;\-]+$/.test(lin)) return;
    const sep = lin.indexOf('\t') >= 0 ? '\t' : (lin.indexOf('|') >= 0 ? '|' : ';');
    let c = lin.split(sep).map(x => x.trim());
    if (sep === '|' && c.length === DIR_COLS_PEGAR + 2 && !c[0] && !c[c.length - 1]) c = c.slice(1, -1); // tabla con | a los lados
    if (/^fecha$/i.test(c[0])) return; // encabezado
    const errores = [], avisos = [];
    while (c.length > DIR_COLS_PEGAR && !c[c.length - 1]) c.pop();
    if (c.length !== DIR_COLS_PEGAR) errores.push('tiene ' + c.length + ' datos y deben ser ' + DIR_COLS_PEGAR);
    while (c.length < DIR_COLS_PEGAR) c.push('');
    const v = col => c[col - 1];
    const n = Array(DIR_NCOLS).fill('');
    const monto = (col, nombre) => {
      const x = numeroPegado_(v(col));
      if (x === null) { errores.push(nombre + ' no es un número: "' + v(col) + '"'); return v(col); }
      if (x < 0) errores.push(nombre + ' es negativo');
      return x;
    };
    n[DIR.CLIENTE - 1] = v(DIR.CLIENTE);
    n[DIR.PRODUCTO - 1] = v(DIR.PRODUCTO);
    const fecha = fechaPegada_(v(DIR.FECHA));
    n[DIR.FECHA - 1] = fecha || v(DIR.FECHA);
    if (!fecha) errores.push(v(DIR.FECHA) ? 'fecha no válida' : 'falta la fecha');
    else if (claveDia_(fecha) > claveDia_(hoy)) avisos.push('fecha futura');
    else if (hoy.getTime() - fecha.getTime() > 366 * 864e5) avisos.push('fecha de hace más de un año');
    if (!v(DIR.PRODUCTO)) errores.push('falta el producto');
    const cant = monto(DIR.CANT, 'Cantidad'), precio = monto(DIR.PRECIO, 'Precio unit.');
    let venta = monto(DIR.VENTA, 'Venta total');
    if (venta === '' && num(cant) && num(precio)) venta = Math.round(num(cant) * num(precio));
    if (venta === '') errores.push('falta la Venta total');
    else if (num(cant) && num(precio) && Math.abs(num(cant) * num(precio) - num(venta)) > num(cant)) {
      avisos.push('Precio × Cantidad no da la Venta total: se usa la Venta total');
    }
    if (cant === '') avisos.push('falta la Cantidad');
    n[DIR.CANT - 1] = cant;
    const cantTotal = monto(DIR.CANT_TOTAL, 'Cantidad total');
    n[DIR.CANT_TOTAL - 1] = cantTotal === '' ? cant : cantTotal;
    n[DIR.VENTA - 1] = venta;
    n[DIR.PRECIO - 1] = num(cant) && venta !== '' ? Math.round(num(venta) / num(cant)) : precio;
    n[DIR.ENVIO - 1] = monto(DIR.ENVIO, 'Envío');
    n[DIR.COSTO_T - 1] = monto(DIR.COSTO_T, 'Costo total');
    if (n[DIR.COSTO_T - 1] === '') avisos.push('falta el costo');
    n[DIR.MEDIO - 1] = opcionPegada_(v(DIR.MEDIO), DIR_MEDIOS);
    if (n[DIR.MEDIO - 1] && DIR_MEDIOS.indexOf(n[DIR.MEDIO - 1]) < 0) avisos.push('medio de pago fuera de la lista: ' + v(DIR.MEDIO));
    n[DIR.DOC - 1] = opcionPegada_(v(DIR.DOC), DIR_DOCUMENTOS);
    if (n[DIR.DOC - 1] && DIR_DOCUMENTOS.indexOf(n[DIR.DOC - 1]) < 0) errores.push('documento no reconocido: "' + v(DIR.DOC) + '" (¿datos corridos?)');
    n[DIR.FOLIO - 1] = v(DIR.FOLIO);
    if (/^(boleta|factura|nota)/i.test(n[DIR.DOC - 1]) && !v(DIR.FOLIO)) avisos.push('falta el folio');
    if (v(DIR.FOLIO) && !/^\d+$/.test(v(DIR.FOLIO))) avisos.push('el folio no es solo números');
    const calc = directasCalcular(n);
    n[DIR.GANANCIA - 1] = calc.ganancia;
    n[DIR.ANULADA - 1] = calc.anulada;
    let estado = errores.length ? 'error' : 'ok';
    if (estado === 'ok') {
      const k = clave(n);
      if (ya.has(k)) { estado = 'repetida'; avisos.unshift('ya está en la planilla'); }
      else {
        if (vistas.has(k)) avisos.unshift('igual a otra línea de esta misma lista');
        const kf = claveFolio(n);
        if (kf && folios.has(kf)) avisos.unshift('ese folio ya está en la planilla');
        if (avisos.length) estado = 'aviso';
      }
      vistas.add(k);
    }
    out.push({ linea: i + 1, fila: n, estado: estado, notas: errores.concat(avisos) });
  });
  return out;
}

/** "$14.000", "14,000", "14000" → 14000; vacío → ''; si no es un número → null. */
function numeroPegado_(t) {
  let s = String(t || '').replace(/[$\s]/g, '');
  if (s === '' || s === '-') return '';
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** AAAA-MM-DD, DD/MM/AAAA, DD-MM-AA → fecha; null si no existe. */
function fechaPegada_(t) {
  let m = String(t || '').match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/), y, mes, d;
  if (m) { y = +m[1]; mes = +m[2]; d = +m[3]; } else {
    m = String(t || '').match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})$/);
    if (!m) return null;
    d = +m[1]; mes = +m[2]; y = +m[3]; if (y < 100) y += 2000;
  }
  const f = new Date(y, mes - 1, d, 12); // a mediodía: el día no cambia por diferencias de zona horaria
  return f.getFullYear() === y && f.getMonth() === mes - 1 && f.getDate() === d ? f : null;
}

/** El valor de la lista que corresponde (sin importar mayúsculas ni tildes); si no hay, el texto tal cual. */
function opcionPegada_(t, lista) {
  const n = x => String(x).normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase();
  const k = n(t);
  if (!k) return String(t || '');
  const alias = { debito: 'Débito / Crédito', credito: 'Débito / Crédito', tarjeta: 'Débito / Crédito', tarjetadedebito: 'Débito / Crédito',
    tarjetadecredito: 'Débito / Crédito', transferenciabancaria: 'Transferencia', boletaelectronica: 'Boleta', facturaelectronica: 'Factura' };
  return lista.find(o => n(o) === k) || (lista.indexOf(alias[k]) >= 0 ? alias[k] : String(t));
}

// ==================================================================
//  CONFIGURACIÓN (una sola ventana)
// ==================================================================
/** Menú: ventana con todos los datos de conexión y ajustes. */
function configurar() {
  const p = props();
  const v = k => p.getProperty(k) || '';
  const d = {
    fecha: Utilities.formatDate(fechaInicio(), zona(), 'dd/MM/yyyy'),
    mlId: v('ML_CLIENT_ID'), mlSecreto: !!v('ML_CLIENT_SECRET'), mlRedirect: v('ML_REDIRECT') || 'https://www.google.com',
    mlConectado: !!v('ML_REFRESH'),
    wcUrl: v('WC_URL'), wcKey: !!v('WC_KEY'), wcSecret: !!v('WC_SECRET'),
    flow: v('WC_PCT_FLOW') || '3', flowIva: v('WC_FLOW_IVA') !== '0', mp: v('WC_PCT_MP') || '3.8', otro: v('WC_PCT_OTRO') || '0',
    flex: String(costoFlex()), costos: v('COSTOS_ID') ? 'https://docs.google.com/spreadsheets/d/' + v('COSTOS_ID') : ''
  };
  const e = escaparHtml_;
  const campo = (id, titulo, valor, extra) => '<label>' + titulo + '<input id="' + id + '" value="' + e(valor || '') + '" ' + (extra || '') + '></label>';
  const secreto = (id, titulo, guardado) => campo(id, titulo, '', 'type="password" autocomplete="off" placeholder="' +
    (guardado ? 'ya hay uno guardado: deja vacío para mantenerlo' : '') + '"');
  const html =
    '<style>body{font:13px Arial,sans-serif;margin:0}h3{margin:14px 0 4px;color:#1e5631;font-size:14px}' +
    'label{display:block;margin:5px 0;color:#333}input{display:block;width:100%;box-sizing:border-box;padding:5px;margin-top:2px}' +
    'input[type=checkbox]{display:inline;width:auto;margin-right:6px}.fila{display:flex;gap:10px}.fila label{flex:1}' +
    '.nota{color:#666;font-size:12px}button{margin-top:12px;padding:8px 16px;background:#1e5631;color:#fff;border:0;border-radius:4px;cursor:pointer}' +
    '#m{white-space:pre-wrap;margin-top:10px;padding:8px;background:#f1f3f4;display:none}</style>' +
    '<h3>Ventas</h3>' + campo('fecha', 'Cargar ventas desde (dd/mm/aaaa)', d.fecha) +
    '<h3>Mercado Libre ' + (d.mlConectado ? '✅ conectado' : '') + '</h3>' +
    campo('mlId', 'Client ID (App ID)', d.mlId) + secreto('mlSecreto', 'Client Secret', d.mlSecreto) +
    campo('mlRedirect', 'Redirect URI (igual a la de tu app)', d.mlRedirect) +
    '<h3>WooCommerce</h3>' + campo('wcUrl', 'Dirección de la tienda (ej: https://mitienda.cl)', d.wcUrl) +
    '<div class="fila">' + secreto('wcKey', 'Consumer key (ck_...)', d.wcKey) + secreto('wcSecret', 'Consumer secret (cs_...)', d.wcSecret) + '</div>' +
    '<h3>Comisiones WooCommerce y despacho Flex</h3><div class="fila">' +
    campo('flow', 'Flow % (sin IVA)', d.flow) + campo('mp', 'Mercado Pago % (respaldo)', d.mp) + campo('otro', 'Otros medios %', d.otro) + '</div>' +
    '<label><input type="checkbox" id="flowIva"' + (d.flowIva ? ' checked' : '') + '>Sumar IVA (19%) a la comisión de Flow</label>' +
    '<div class="nota">Mercado Pago usa la comisión real de cada pago; el % solo si no se puede leer. Transferencia = 0%.</div>' +
    campo('flex', 'Costo de despacho de cada envío Flex', d.flex) +
    '<h3>Planilla de costos (opcional)</h3>' + campo('costos', 'Dirección (URL) de la planilla de costos', d.costos) +
    '<button id="b" onclick="guardar()">Guardar</button><div id="m"></div>' +
    '<script>function guardar(){var ids=["fecha","mlId","mlSecreto","mlRedirect","wcUrl","wcKey","wcSecret","flow","mp","otro","flex","costos"];' +
    'var d={};ids.forEach(function(i){d[i]=document.getElementById(i).value;});d.flowIva=document.getElementById("flowIva").checked;' +
    'var m=document.getElementById("m"),b=document.getElementById("b");m.style.display="block";m.textContent="Guardando y probando la conexión...";b.disabled=true;' +
    'google.script.run.withSuccessHandler(function(t){m.textContent=t;b.disabled=false;})' +
    '.withFailureHandler(function(e){m.textContent="Error: "+e.message;b.disabled=false;}).guardarConfiguracion(d);}</script>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(560).setHeight(680), 'Configuración');
}

/** Guarda lo de la ventana Configuración. Devuelve un mensaje con lo que quedó listo y lo que falta. */
function guardarConfiguracion(d) {
  d = d || {};
  const p = props();
  const t = x => String(x === null || x === undefined ? '' : x).trim();
  const msgs = [];
  const m = t(d.fecha).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) throw new Error('La fecha debe ser dd/mm/aaaa (ej: 01/12/2026).');
  const fecha = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 0, 0, 0);
  const antes = p.getProperty('FECHA_INICIO');
  if (!antes || new Date(antes).getTime() !== fecha.getTime()) {
    p.setProperty('FECHA_INICIO', fecha.toISOString());
    ['ML_ULTIMA', 'WC_ULTIMA', 'WC_CURSOR'].forEach(k => p.deleteProperty(k));
  }
  msgs.push('Ventas desde el ' + Utilities.formatDate(fecha, zona(), 'dd/MM/yyyy') + '.');

  const set = {};
  if (t(d.mlId)) set.ML_CLIENT_ID = t(d.mlId);
  if (t(d.mlSecreto)) set.ML_CLIENT_SECRET = t(d.mlSecreto);
  set.ML_REDIRECT = t(d.mlRedirect) || 'https://www.google.com';
  if (t(d.wcUrl)) set.WC_URL = t(d.wcUrl).replace(/\/+$/, '');
  if (t(d.wcKey)) set.WC_KEY = t(d.wcKey);
  if (t(d.wcSecret)) set.WC_SECRET = t(d.wcSecret);
  const pct = (x, def) => { const n = Math.abs(Number(t(x).replace(',', '.'))); return String(t(x) === '' || isNaN(n) ? def : n); };
  set.WC_PCT_FLOW = pct(d.flow, 3);
  set.WC_PCT_MP = pct(d.mp, 3.8);
  set.WC_PCT_OTRO = pct(d.otro, 0);
  set.WC_FLOW_IVA = d.flowIva === false ? '0' : '1';
  const flex = t(d.flex).replace(/\D/g, ''); // pesos: "2.800" = 2800
  if (flex !== '') set.FLEX_COSTO = String(Number(flex));
  p.setProperties(set);

  if (t(d.costos)) {
    const id = idDeUrl_(d.costos);
    if (!id) msgs.push('⚠️ No reconocí la dirección de la planilla de costos (cópiala completa desde el navegador).');
    else if (id === SpreadsheetApp.getActive().getId()) msgs.push('⚠️ Esa es esta misma planilla: pega la de COSTOS.');
    else if (id !== p.getProperty('COSTOS_ID')) {
      try {
        const ext = reintentar_(() => SpreadsheetApp.openById(id));
        const pmp = leerPmpExterno_(ext);
        p.setProperty('COSTOS_ID', id);
        ['COSTOS_TS', 'COSTOS_INTENTO_TS'].forEach(k => p.deleteProperty(k));
        msgs.push('Planilla de costos: "' + ext.getName() + '" (' + Object.keys(pmp).length + ' SKU con PMP). ' +
          'Se lee en la próxima sincronización.');
      } catch (e) {
        msgs.push('⚠️ No pude leer la planilla de costos: ' + e.message);
      }
    } else {
      msgs.push('Planilla de costos: conectada.');
    }
  } else if (p.getProperty('COSTOS_ID')) {
    p.deleteProperty('COSTOS_ID');
    msgs.push('Planilla de costos: desconectada.');
  }

  if (p.getProperty('WC_URL') && p.getProperty('WC_KEY') && p.getProperty('WC_SECRET')) {
    try {
      const res = UrlFetchApp.fetch(wcUrl({ per_page: 1 }), { muteHttpExceptions: true });
      msgs.push(res.getResponseCode() === 200 ? 'WooCommerce: conexión OK ✅'
        : '⚠️ WooCommerce respondió ' + res.getResponseCode() + ': revisa la dirección y las claves.');
    } catch (e) {
      msgs.push('⚠️ WooCommerce: ' + e.message);
    }
  } else {
    msgs.push('WooCommerce: faltan datos (dirección, consumer key y consumer secret).');
  }
  msgs.push(p.getProperty('ML_REFRESH') ? 'Mercado Libre: conectado ✅'
    : (p.getProperty('ML_CLIENT_ID') && p.getProperty('ML_CLIENT_SECRET')
      ? 'Mercado Libre: ahora cierra esta ventana y usa "2. Conectar Mercado Libre".' : 'Mercado Libre: faltan Client ID y Client Secret.'));
  const problema = hojasIncompatibles_();
  if (problema) msgs.push('\n⚠️ ' + problema);
  else asegurarHojas(true);
  return msgs.join('\n');
}

function activarAutomatico() {
  desactivarAutomatico(true);
  ScriptApp.newTrigger('sincronizar').timeBased().everyHours(1).create();
  SpreadsheetApp.getUi().alert('Sincronización automática activada: se ejecutará cada hora.\n\n' +
    'Recuerda desactivarla en la planilla anterior (si no, las dos se pelean la conexión con Mercado Libre).');
}

function desactivarAutomatico(silencioso) {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sincronizar')
    .forEach(t => ScriptApp.deleteTrigger(t));
  if (silencioso !== true) SpreadsheetApp.getUi().alert('Sincronización automática desactivada.');
}

// ==================================================================
//  PLANILLA DE COSTOS (otro Google Sheets)
// ==================================================================
/** Menú: trae los costos ahora y recalcula las ventas. */
function traerCostos() {
  const ui = SpreadsheetApp.getUi();
  if (!props().getProperty('COSTOS_ID')) { ui.alert('Primero pega la dirección de la planilla de costos en "1. Configuración".'); return; }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  let r;
  try {
    if (!asegurarHojas()) return;
    const hist = leerHistorial_();
    agregarSkusNuevos_(hist.filas, leerVentas_(PLAT_ML).regs.concat(leerVentas_(PLAT_WC).regs));
    r = traerCostos_(hist.filas);
    procesarHistorial_(hist.filas, true);
    escribirHistorial_(hist, hist.filas);
    recalcularVentas_(mapaCostos_(hist.filas));
    construirResumen_();
  } catch (e) {
    if (esTiempoAgotado_(e)) { registrarCorte_(e); ui.alert('Google tardó demasiado en responder. Vuelve a intentarlo en unos minutos.'); return; }
    ui.alert('No pude traer los costos: ' + e.message);
    return;
  } finally {
    lock.releaseLock();
  }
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

/** Menú: vuelve a aplicar los costos del Historial a todas las ventas y rehace el Resumen. */
function recalcularTodo() {
  const ui = SpreadsheetApp.getUi();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  try {
    if (!asegurarHojas()) return;
    const hist = leerHistorial_();
    procesarHistorial_(hist.filas, true);
    escribirHistorial_(hist, hist.filas);
    recalcularVentas_(mapaCostos_(hist.filas));
    construirResumen_();
  } catch (e) {
    if (!esTiempoAgotado_(e)) throw e;
    registrarCorte_(e);
    ui.alert('Google tardó demasiado en responder. Vuelve a intentarlo en unos minutos.');
    return;
  } finally {
    lock.releaseLock();
  }
  aviso('Costos y Resumen recalculados.');
}

/**
 * Lee el PMP de cada SKU en la planilla de costos y lo pasa al Historial en memoria (`filas`):
 * - producto sin costo: se completa (aplica a todas sus ventas);
 * - PMP distinto al costo vigente: fila nueva vigente desde hoy (las ventas anteriores no cambian);
 * - si el PMP no cambió desde la última vez, no se toca (así se respeta un costo que cambiaste a mano).
 * Devuelve {ok, llenadas, cambios, iguales, sinCosto}.
 */
function traerCostos_(filas) {
  const p = props();
  const id = p.getProperty('COSTOS_ID');
  if (!id) return { ok: false, llenadas: 0, cambios: 0, iguales: 0, sinCosto: [] };
  p.setProperty('COSTOS_INTENTO_TS', String(Date.now()));
  const ext = reintentar_(() => SpreadsheetApp.openById(id));
  const fuente = {};
  const pmp = leerPmpExterno_(ext, fuente);
  const origenDe = origenesPmp_(ext);
  const ahora = new Date();
  const hoy = inicioDia(ahora);
  const anterior = leerMapaGrande_('COSTOS_SYNC'); // PMP traído la vez anterior, por SKU
  const res = { ok: true, llenadas: 0, cambios: 0, iguales: 0, sinCosto: [] };

  const grupos = {};
  filas.forEach((f, i) => {
    const plat = String(f[0]).trim(), llave = String(f[1]).trim();
    if (PLATS_HISTORIAL.indexOf(plat) < 0 || !llave) return;
    const k = plat + '|' + llave;
    if (!grupos[k]) grupos[k] = { plat: plat, llave: llave, producto: f[2], filas: [] };
    grupos[k].filas.push({ i: i, costo: f[3], t: tDesde_(f) });
  });
  Object.keys(grupos).forEach(k => {
    const g = grupos[k];
    const sku = normSku_(g.llave);
    const c = pmp[sku];
    const origen = origenDe(fuente[sku]);
    const marcar = i => { filas[i][HC.ORIGEN - 1] = origen; filas[i][HC.FECHA - 1] = ahora; };
    const conCosto = g.filas.filter(x => tieneCostoH_(x.costo)).sort((a, b) => a.t - b.t);
    if (c === undefined) {
      if (!conCosto.length) res.sinCosto.push(g.plat + ': ' + g.llave);
      return;
    }
    if (!conCosto.length) {
      const i = g.filas[0].i;
      filas[i][HC.COSTO - 1] = c; // producto sin costo: aplica a todas sus ventas
      filas[i][HC.DESDE - 1] = '';
      marcar(i);
      res.llenadas++;
      return;
    }
    const vigente = conCosto[conCosto.length - 1];
    if (Math.round(Number(vigente.costo)) === c) {
      res.iguales++;
      if (!String(filas[vigente.i][HC.ORIGEN - 1]).trim()) marcar(vigente.i);
      return;
    }
    if (anterior[sku] === c) { res.iguales++; return; } // lo cambiaste a mano y el PMP no se movió
    if (vigente.t === hoy.getTime()) {
      filas[vigente.i][HC.COSTO - 1] = c; // ya había una fila de hoy: se actualiza en vez de agregar otra
      marcar(vigente.i);
    } else {
      filas.push([g.plat, g.llave, g.producto, c, hoy, '', origen, ahora, '']);
    }
    res.cambios++;
  });
  guardarMapaGrande_('COSTOS_SYNC', pmp);
  p.setProperty('ULTIMA_SYNC_COSTOS', Utilities.formatDate(new Date(), zona(), 'dd/MM/yyyy HH:mm'));
  p.setProperty('COSTOS_TS', String(Date.now()));
  p.deleteProperty('COSTOS_INTENTO_TS');
  return res;
}

/** PMP por SKU de la planilla de costos (hojas Costos y Packs). Si das `fuente`, anota de qué hoja salió cada SKU. */
function leerPmpExterno_(ext, fuente) {
  const col = COSTOS_CON_IVA ? 3 : 2; // índice: C = PMP neto, D = PMP c/IVA
  const out = {};
  COSTOS_HOJAS.forEach(([nombre, primera]) => {
    const sh = ext.getSheetByName(nombre);
    if (!sh || sh.getLastRow() < primera) return;
    reintentar_(() => sh.getRange(primera, 1, sh.getLastRow() - primera + 1, 4).getValues()).forEach(f => {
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

// ==================================================================
//  IMPORTAR DESDE LA PLANILLA ANTERIOR
// ==================================================================
/**
 * Menú: trae desde la planilla anterior (que no se modifica):
 * - el Historial de costos completo (con los costos escritos a mano);
 * - Ventas directas desde la fecha de inicio;
 * - de Ventas ML y Ventas Woo, las ventas desde la fecha de inicio con lo que escribiste a mano.
 * Se hace por partes: si Google tarda demasiado, se vuelve a usar y sigue donde quedó.
 */
function importarPlanillaAnterior() {
  const ui = SpreadsheetApp.getUi();
  const p = props();
  let est = null;
  try { est = JSON.parse(p.getProperty('IMPORTACION') || 'null'); } catch (e) { est = null; }
  if (!est || !est.id) {
    const txt = pedir('Importar desde la planilla anterior', 'Pega la dirección (URL) de tu planilla anterior de ventas:', '');
    if (txt === null) return;
    const id = idDeUrl_(txt);
    if (!id) { ui.alert('No reconocí la dirección. Cópiala completa desde la barra del navegador.'); return; }
    if (id === SpreadsheetApp.getActive().getId()) { ui.alert('Esa es esta misma planilla: pega la dirección de la planilla ANTERIOR.'); return; }
    const desde = Utilities.formatDate(fechaInicio(), zona(), 'dd/MM/yyyy');
    const r = ui.alert('Importar desde la planilla anterior',
      'Se traerán de la planilla anterior (que no se modifica):\n\n' +
      '• El Historial de costos completo (incluidos los costos que escribiste a mano).\n' +
      '• Ventas directas desde el ' + desde + '.\n' +
      '• De Ventas ML y Ventas Woo, las ventas desde el ' + desde + ' con lo que escribiste a mano ' +
      '(Situación, Notas, Documento, Folio, envíos, pérdidas).\n\n' +
      'La fecha se cambia en "1. Configuración". ¿Continuar?', ui.ButtonSet.YES_NO);
    if (r !== ui.Button.YES) return;
    est = { id: id, hechos: [], resumen: [] };
    p.setProperty('IMPORTACION', JSON.stringify(est));
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { ui.alert('Hay una sincronización en curso. Espera unos minutos y vuelve a intentarlo.'); return; }
  try {
    if (!asegurarHojas()) return;
    paso_('abrir la planilla anterior');
    const vieja = reintentar_(() => SpreadsheetApp.openById(est.id));
    const partes = [['historial', () => importarHistorial_(vieja)], ['directas', () => importarDirectas_(vieja)],
      ['ml', () => importarVentas_(vieja, PLAT_ML)], ['woo', () => importarVentas_(vieja, PLAT_WC)]];
    partes.forEach(([nombre, fn]) => {
      if (est.hechos.indexOf(nombre) >= 0) return;
      paso_('importar ' + nombre);
      est.resumen.push(fn());
      est.hechos.push(nombre);
      p.setProperty('IMPORTACION', JSON.stringify(est));
    });
    paso_('armar el Resumen');
    construirResumen_();
    p.deleteProperty('IMPORTACION');
  } catch (e) {
    if (esTiempoAgotado_(e)) {
      registrarCorte_(e);
      ui.alert('Google tardó demasiado en responder (al ' + PASO_ + '). Lo importado hasta ahora quedó guardado: ' +
        'vuelve a usar "3. Importar desde la planilla anterior" y sigue donde quedó.');
      return;
    }
    p.deleteProperty('IMPORTACION');
    ui.alert('No pude importar: ' + e.message + '\n\nRevisa que la dirección sea la de tu planilla anterior y que tengas acceso a ella.');
    return;
  } finally {
    lock.releaseLock();
  }
  ui.alert('Importación lista.\n\n' + est.resumen.join('\n') + '\n\nAhora usa "Sincronizar todo" (repítelo hasta que diga ' +
    '"completa"): las ventas importadas se actualizan con lo que hay en Mercado Libre y WooCommerce, sin perder lo ' +
    'que escribiste a mano.');
}

/** La hoja de la planilla anterior con ese nombre (o su copia con más filas, si la original quedó vacía). */
function hojaAnterior_(vieja, nombre) {
  const exacta = vieja.getSheetByName(nombre);
  if (exacta && exacta.getLastRow() >= 2) return exacta;
  let mejor = exacta;
  vieja.getSheets().forEach(h => {
    const n = h.getName();
    if (n === nombre || (n.indexOf(nombre + ' (') !== 0 && n !== 'Copia de ' + nombre)) return;
    if (!mejor || h.getLastRow() > mejor.getLastRow()) mejor = h;
  });
  return mejor;
}

function importarHistorial_(vieja) {
  const sh = hojaAnterior_(vieja, HOJA_COSTOS);
  if (!sh || sh.getLastRow() < 2) return '• Historial de costos: no lo encontré en la planilla anterior.';
  const vals = reintentar_(() => sh.getRange(2, 1, sh.getLastRow() - 1, Math.min(8, sh.getMaxColumns())).getValues());
  const hist = leerHistorial_();
  const filas = hist.filas;
  const clave = f => String(f[0]).trim() + '|' + String(f[1]).trim() + '|' + tDesde_(f);
  const existentes = new Map(filas.map((f, i) => [clave(f), i]));
  let n = 0;
  vals.forEach(f => {
    const plat = String(f[0]).trim(), llave = String(f[1]).trim();
    if (PLATS_HISTORIAL.indexOf(plat) < 0 || !llave) return; // Ventas directas ya no usa el Historial
    const fila = [plat, llave, f[2], tieneCostoH_(f[3]) ? Math.abs(Number(f[3])) : '', esFecha(f[4]) ? f[4] : '', '',
      String(f[6] || ''), esFecha(f[7]) ? f[7] : '', ''];
    const k = clave(fila);
    if (existentes.has(k)) {
      const actual = filas[existentes.get(k)];
      if (!tieneCostoH_(actual[3]) && tieneCostoH_(fila[3])) { filas[existentes.get(k)] = fila; n++; }
      return;
    }
    filas.push(fila);
    existentes.set(k, filas.length - 1);
    n++;
  });
  procesarHistorial_(filas, true);
  escribirHistorial_(hist, filas);
  recalcularVentas_(mapaCostos_(filas));
  return '• Historial de costos: ' + n + ' filas importadas.';
}

function importarDirectas_(vieja) {
  const sh = hojaAnterior_(vieja, HOJA_DIRECTAS);
  if (!sh || sh.getLastRow() < 2) return '• Ventas directas: no había ventas en la planilla anterior.';
  const cols = Math.max(sh.getLastColumn(), 1);
  const enc = reintentar_(() => sh.getRange(1, 1, 1, cols).getValues()[0].map(String));
  const datos = reintentar_(() => sh.getRange(2, 1, sh.getLastRow() - 1, cols).getValues());
  const inicio = fechaInicio().getTime();
  const nuevas = filasDirectasDesde_(enc, datos).filter(f => esFecha(f[DIR.FECHA - 1]) && f[DIR.FECHA - 1].getTime() >= inicio);
  const dir = SpreadsheetApp.getActive().getSheetByName(HOJA_DIRECTAS);
  const ultima = dir.getLastRow();
  const clave = f => [esFecha(f[DIR.FECHA - 1]) ? claveDia_(f[DIR.FECHA - 1]) : '', String(f[DIR.CLIENTE - 1]).trim(),
    String(f[DIR.PRODUCTO - 1]).trim(), normCelda_(f[DIR.VENTA - 1])].join('|');
  const ya = new Set(ultima >= 2 ? dir.getRange(2, 1, ultima - 1, DIR_NCOLS).getValues().map(clave) : []);
  const agregar = nuevas.filter(f => !ya.has(clave(f)));
  if (agregar.length) {
    agregar.sort((a, b) => a[DIR.FECHA - 1].getTime() - b[DIR.FECHA - 1].getTime());
    if (dir.getMaxRows() < ultima + agregar.length + 1) {
      dir.insertRowsAfter(dir.getMaxRows(), ultima + agregar.length + 1 - dir.getMaxRows() + FILAS_CRECER);
      formatoDirectas_(dir);
    }
    reintentar_(() => dir.getRange(Math.max(ultima, 1) + 1, 1, agregar.length, DIR_NCOLS).setValues(agregar));
  }
  return '• Ventas directas: ' + agregar.length + ' ventas importadas' +
    (nuevas.length > agregar.length ? ' (' + (nuevas.length - agregar.length) + ' ya estaban)' : '') + '.';
}

/** Convierte filas de Ventas directas de cualquier versión anterior al formato actual. */
function filasDirectasDesde_(enc, filas) {
  const col = t => enc.indexOf(t);
  const dato = (f, t) => (col(t) >= 0 ? f[col(t)] : '');
  const conSituacion = col('Situación') >= 0;
  return filas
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
}

/**
 * Ventas ML / Ventas Woo: las ventas desde la fecha de inicio. Las que ya están en esta planilla se
 * completan con lo escrito a mano en la anterior; las que no están, se agregan (la sincronización las
 * actualiza después con lo que hay en Mercado Libre o WooCommerce).
 */
function importarVentas_(vieja, plat) {
  const esq = ESQ[plat];
  const sh = hojaAnterior_(vieja, esq.hoja);
  if (!sh || sh.getLastRow() < 2) return '• ' + esq.hoja + ': no había ventas en la planilla anterior.';
  const cols = Math.max(sh.getLastColumn(), 1);
  const enc = reintentar_(() => sh.getRange(1, 1, 1, cols).getValues()[0].map(String));
  const datos = reintentar_(() => sh.getRange(2, 1, sh.getLastRow() - 1, cols).getValues());
  const inicio = fechaInicio().getTime();
  const importadas = registrosAntiguos_(plat, enc, datos)
    .filter(r => esFecha(r.fecha) && r.fecha.getTime() >= inicio && !estaCongelado(r.fecha));
  const lect = leerVentas_(plat);
  const porId = new Map(lect.regs.map(r => [r.id, r]));
  const vacio = v => v === '' || v === null || v === undefined;
  let nuevas = 0, completadas = 0;
  importadas.forEach(v => {
    const r = porId.get(v.id);
    if (!r) { lect.regs.push(v); porId.set(v.id, v); nuevas++; return; }
    let cambio = false;
    const campos = (CAMPOS_MANUALES[plat] || []).filter(k => plat !== PLAT_ML || ['cargoEnvio', 'bonif', 'bonifOrigen'].indexOf(k) < 0);
    campos.forEach(k => { if (vacio(r[k]) && !vacio(v[k])) { r[k] = v[k]; cambio = true; } });
    if (plat === PLAT_ML && v.bonifOrigen === 'Manual') {
      r.cargoEnvio = v.cargoEnvio; r.bonif = v.bonif; r.bonifOrigen = 'Manual'; cambio = true;
    }
    if (cambio) completadas++;
  });
  escribirVentas_(plat, lect.regs, {});
  return '• ' + esq.hoja + ': ' + nuevas + ' ventas importadas' + (completadas ? ', ' + completadas + ' completadas con lo escrito a mano' : '') + '.';
}

/** Lee filas de una hoja de ventas de cualquier versión anterior (por los títulos de sus columnas). */
function registrosAntiguos_(plat, enc, datos) {
  const esq = ESQ[plat];
  const alias = { 'Cargo envío': 'cargoEnvio', 'Bonificación envío': 'bonif', 'Detalle envío (API)': 'detalle',
    'Marcar': 'marcar', 'Boleta anulada': 'boletaAnulada', 'ID producto': 'llave',
    'Fecha anulación': 'anulFecha', 'Motivo anulación': 'anulMotivo' };
  const porTitulo = {};
  esq.campos.forEach(c => { porTitulo[c.t] = c.k; });
  const campoDe = enc.map(t => porTitulo[t] || alias[t] || null);
  const iId = campoDe.indexOf('id');
  if (iId < 0) return [];
  const conSituacion = campoDe.indexOf('situacion') >= 0;
  return datos
    .filter(f => String(f[iId]).trim() !== '' && !/-(DEV|CAN|REF)$/.test(String(f[iId]).trim()) && !esBanda_(String(f[iId]).trim()))
    .map(f => {
      const r = { plat: plat, cliente: '', medio: '', situacion: '', notas: '' };
      campoDe.forEach((k, i) => {
        if (!k || k === 'costoT' || k === 'ganancia' || k === 'estilo') return;
        let v = f[i];
        if (k === 'fecha') v = esFecha(v) ? v : (v === '' ? null : new Date(v));
        else if (k === 'anulFecha') v = esFecha(v) ? v : '';
        else if (CAMPOS_NUM.indexOf(k) >= 0) v = (v === '' ? '' : num(v));
        else if (k !== 'costoU') v = String(v);
        r[k] = v;
      });
      // la antigua columna Marcar y las marcas de Notas pasan a Situación; el resto de Notas queda en Notas
      if (!conSituacion) {
        const sep = separarNotas([r.marcar, r.notas].filter(x => String(x || '').trim()).join(' · '));
        r.situacion = sep.situacion;
        r.notas = sep.notas;
        if (sep.detalle) r.anulMotivo = r.anulMotivo ? r.anulMotivo + ' · ' + sep.detalle : sep.detalle;
        if (!r.situacion && esReembolsoParcial(r)) r.situacion = SIT_PARCIAL;
      }
      delete r.marcar;
      if (r.anulMotivo === 'Marcada a mano en Notas') r.anulMotivo = MOTIVO_MANUAL;
      // folio antiguo "29494 / NC 812": la NC pasa a Folio y la boleta a Boleta/Factura anulada
      const nc = String(r.folio || '').match(/^(\d+) \/ NC (\d+)$/);
      if (nc) {
        if (!r.boletaAnulada) r.boletaAnulada = (r.doc && r.doc !== DOC_NC ? r.doc : 'Boleta') + ' ' + nc[1];
        r.doc = DOC_NC;
        r.folio = nc[2];
      }
      if (plat === PLAT_WC && (r.doc === 'Ingresado' || r.doc === 'Sin factura')) r.doc = '';
      if (plat === PLAT_WC && facturaSinBoleta_(r.situacion, r.doc, r.boletaAnulada)) r.situacion = '';
      r.tipo = tipoAnulacion(r) || 'VENTA';
      return r;
    });
}

// ==================================================================
//  DIAGNÓSTICO
// ==================================================================
/** Menú: qué tan pesada está la planilla, qué documento es cada ID y cuánto tarda cada cosa. */
function diagnostico() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const p = props();
  const L = [];
  const miles = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  L.push('VERSIÓN DEL SCRIPT: ' + VERSION);
  L.push('');
  L.push('DOCUMENTOS (compara con el ID que aparece en un error)');
  L.push('  Esta planilla de ventas:  ' + ss.getId());
  L.push('  Planilla de costos:       ' + (p.getProperty('COSTOS_ID') || '(no conectada)'));
  L.push('');
  L.push('ÚLTIMO CORTE POR TIEMPO:  ' + (p.getProperty('ULTIMO_CORTE') || 'ninguno registrado'));
  L.push('CONEXIONES:  Mercado Libre ' + (p.getProperty('ML_REFRESH') ? 'conectado' : 'sin conectar') + ' · WooCommerce ' +
    (p.getProperty('WC_URL') ? p.getProperty('WC_URL') : 'sin configurar') + ' · ventas desde ' +
    Utilities.formatDate(fechaInicio(), zona(), 'dd/MM/yyyy') + ' · automática ' +
    (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'sincronizar') ? 'activada' : 'desactivada'));
  const problema = hojasIncompatibles_();
  if (problema) L.push('⚠️ ' + problema);
  L.push('');
  L.push('HOJAS (filas × columnas = celdas · filas con datos)');
  let total = 0;
  ss.getSheets().forEach(h => {
    const celdas = h.getMaxRows() * h.getMaxColumns();
    total += celdas;
    L.push('  ' + h.getName() + ': ' + miles(h.getMaxRows()) + ' × ' + h.getMaxColumns() + ' = ' + miles(celdas) +
      ' · ' + miles(h.getLastRow()) + ' con datos');
  });
  L.push('  TOTAL: ' + miles(total) + ' celdas (Google permite 10.000.000)');
  L.push('');
  L.push('TIEMPOS');
  const medir = (nombre, fn) => {
    const a = Date.now();
    try { fn(); L.push('  ' + nombre + ': ' + (Date.now() - a) + ' ms'); }
    catch (e) { L.push('  ' + nombre + ': FALLÓ a los ' + (Date.now() - a) + ' ms → ' + String(e.message || e).slice(0, 160)); }
  };
  if (!problema) {
    medir('Leer Ventas ML', () => leerVentas_(PLAT_ML));
    medir('Leer Ventas Woo', () => leerVentas_(PLAT_WC));
    medir('Leer el Historial de costos', () => leerHistorial_());
  }
  medir('Escribir y guardar una celda', () => {
    const r = ss.getSheetByName(HOJA_RESUMEN) || ss.getSheets()[0];
    const c = r.getRange(1, Math.min(12, r.getMaxColumns()));
    const antes = c.getValue();
    c.setValue('diagnóstico');
    SpreadsheetApp.flush();
    c.setValue(antes);
    SpreadsheetApp.flush();
  });
  if (p.getProperty('COSTOS_ID')) medir('Abrir la planilla de costos', () => SpreadsheetApp.openById(p.getProperty('COSTOS_ID')).getSheets().length);
  L.push('');
  L.push('Normal: cada tiempo bajo 2.000 ms. Si "Escribir y guardar" tarda mucho, es esta planilla;');
  L.push('si lo lento es abrir la de costos, es esa planilla.');
  const html = '<pre style="font:12px/1.5 monospace;white-space:pre-wrap">' + escaparHtml_(L.join('\n')) + '</pre>';
  ui.showModalDialog(HtmlService.createHtmlOutput(html).setWidth(760).setHeight(560), 'Diagnóstico');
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

/** Desde qué fecha se cargan las ventas (se cambia en "1. Configuración"). Por defecto, 01/12/2026. */
function fechaInicio() {
  const guardada = props().getProperty('FECHA_INICIO');
  const d = guardada ? new Date(guardada) : null;
  return esFecha(d) ? d : FECHA_INICIO_DEFECTO;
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

function inicioDia(fecha) {
  const tz = zona();
  return new Date(
    Number(Utilities.formatDate(fecha, tz, 'yyyy')),
    Number(Utilities.formatDate(fecha, tz, 'MM')) - 1,
    Number(Utilities.formatDate(fecha, tz, 'dd')), 0, 0, 0);
}

/** "2026-12-05": el día de una fecha en la zona de la planilla. */
function claveDia_(fecha) { return Utilities.formatDate(fecha, zona(), 'yyyy-MM-dd'); }

/** ID de un Google Sheets a partir de su dirección (o el ID solo). */
function idDeUrl_(txt) {
  const s = String(txt || '').trim();
  const m = s.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{30,}$/.test(s) ? s : '';
}

function pedir(titulo, mensaje, actual, secreto) {
  const ui = SpreadsheetApp.getUi();
  const extra = actual ? (secreto ? '\n(Ya hay uno guardado: deja vacío para mantenerlo)' : '\n(Actual: ' + actual + ')') : '';
  const r = ui.prompt(titulo, mensaje + extra, ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  const t = r.getResponseText().trim();
  return t || actual || '';
}

/** Mensaje corto abajo a la derecha (no bloquea, funciona también en la sincronización automática). */
function aviso(texto) {
  try { SpreadsheetApp.getActive().toast(texto, 'Ventas', 10); } catch (e) { console.log(texto); }
}

/** Mensaje que hay que leer: ventana si se usó desde el menú; si no (automática), aviso y registro. */
function avisoFuerte_(texto) {
  try { SpreadsheetApp.getUi().alert(texto); }
  catch (e) { aviso(texto); console.log(texto); }
}
