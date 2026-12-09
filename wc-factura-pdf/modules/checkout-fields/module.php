<?php
/**
 * Módulo "Campos del checkout" (antes el plugin independiente CheckFiEdit).
 *
 * Se conservan las constantes, clases, meta keys (_checkfiedit_*), la opción
 * checkfiedit_config, el namespace REST y el slug de la página, para que los
 * pedidos y la configuración guardados con el plugin anterior sigan funcionando
 * sin migración.
 *
 * Si el plugin CheckFiEdit independiente sigue activo, este módulo no se carga
 * (sería código duplicado) y se avisa para desactivarlo.
 *
 * @package WC_Factura_PDF
 */

defined( 'ABSPATH' ) || exit;

if ( defined( 'CHECKFIEDIT_VERSION' ) || class_exists( 'CheckFiEdit_Registry', false ) ) {
	// El plugin independiente ya está cargado.
	$GLOBALS['wcfp_checkfiedit_standalone'] = true;
	return;
}

define( 'CHECKFIEDIT_VERSION', '1.1.0' );
define( 'CHECKFIEDIT_FILE', WC_FACTURA_PDF_FILE );
define( 'CHECKFIEDIT_PATH', __DIR__ . '/' );
define( 'CHECKFIEDIT_URL', WC_FACTURA_PDF_URL . 'modules/checkout-fields/' );
define( 'CHECKFIEDIT_BASENAME', plugin_basename( WC_FACTURA_PDF_FILE ) );

/**
 * Prefijo de nombres de campo y meta keys. No cambiarlo: los pedidos existentes
 * guardan sus datos con este prefijo.
 */
define( 'CHECKFIEDIT_NAMESPACE', 'checkfiedit' );

require_once CHECKFIEDIT_PATH . 'includes/class-checkfiedit-conditions.php';
require_once CHECKFIEDIT_PATH . 'includes/class-checkfiedit-validators.php';
require_once CHECKFIEDIT_PATH . 'includes/class-checkfiedit-registry.php';
require_once CHECKFIEDIT_PATH . 'includes/class-checkfiedit-classic-checkout.php';
require_once CHECKFIEDIT_PATH . 'includes/class-checkfiedit-blocks-checkout.php';
require_once CHECKFIEDIT_PATH . 'includes/class-checkfiedit-order-display.php';
require_once CHECKFIEDIT_PATH . 'includes/class-checkfiedit-settings.php';
require_once CHECKFIEDIT_PATH . 'includes/class-checkfiedit-rest.php';
require_once CHECKFIEDIT_PATH . 'includes/class-checkfiedit-admin.php';
require_once CHECKFIEDIT_PATH . 'includes/functions.php';

add_action(
	'plugins_loaded',
	function () {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return;
		}
		CheckFiEdit_Classic_Checkout::init();
		CheckFiEdit_Blocks_Checkout::init();
		CheckFiEdit_Order_Display::init();
		CheckFiEdit_Rest::init();
		if ( is_admin() ) {
			CheckFiEdit_Admin::init();
		}
	}
);
