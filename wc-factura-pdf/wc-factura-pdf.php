<?php
/**
 * Plugin Name:          Kodkulla Facturas
 * Plugin URI:           https://kodkulla.cl
 * Description:          Boletas, facturas y notas de crédito para WooCommerce: campos de facturación en el checkout, emisión en Wasabil desde el pedido (precios con IVA incluido), PDF adjunto, correo al cliente y descarga en Mi Cuenta.
 * Version:              4.5.0
 * Author:               Kodkulla
 * Author URI:           https://kodkulla.cl
 * License:              GPL-2.0+
 * Text Domain:          wc-factura-pdf
 * Requires at least:    5.8
 * Requires PHP:         7.4
 * WC requires at least: 6.0
 * WC tested up to:      9.5
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'WC_FACTURA_PDF_VERSION', '4.5.0' );
define( 'WC_FACTURA_PDF_FILE', __FILE__ );
define( 'WC_FACTURA_PDF_DIR', plugin_dir_path( __FILE__ ) );
define( 'WC_FACTURA_PDF_URL', plugin_dir_url( __FILE__ ) );
define( 'WC_FACTURA_PDF_SLUG', 'wc-factura-pdf' );

require_once WC_FACTURA_PDF_DIR . 'includes/functions.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-install.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-documents.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-mailer.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-order-ui.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-my-account.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-wasabil-api.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-wasabil.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-checkout.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-order-api.php';
require_once WC_FACTURA_PDF_DIR . 'includes/class-wcfp-admin.php';

/* Campos del checkout (antes el plugin CheckFiEdit). */
require_once WC_FACTURA_PDF_DIR . 'modules/checkout-fields/module.php';

/* ================================================================
   CONVIVENCIA CON "KODKULLA DESPACHO POR COMUNA CHILE"
   ================================================================
   Ese plugin calcula el envío leyendo cualquier campo del checkout cuyo
   nombre contenga "comuna", "city", "state"... Los datos de la empresa para
   la factura (razón social, dirección, comuna tributaria) no son la
   dirección de entrega: se sacan de su detección para que nunca cambien la
   tarifa de despacho. */
add_filter(
	'kdc_detector_candidates',
	function ( $candidates ) {
		if ( ! is_array( $candidates ) ) {
			return $candidates;
		}
		return array_values(
			array_filter(
				$candidates,
				function ( $c ) {
					$key = isset( $c['key'] ) ? (string) $c['key'] : '';
					return ! preg_match( '#checkfiedit[_/\-]empresa[_\-]#i', $key );
				}
			)
		);
	},
	5
);

/* ================================================================
   INSTALACIÓN / ACTUALIZACIÓN
   ================================================================ */
register_activation_hook( __FILE__, array( 'WCFP_Install', 'install' ) );
register_deactivation_hook( __FILE__, array( 'WCFP_Install', 'deactivate' ) );
add_action( 'plugins_loaded', array( 'WCFP_Install', 'maybe_upgrade' ), 5 );

/* Compatibilidad HPOS. */
add_action(
	'before_woocommerce_init',
	function () {
		if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', __FILE__, true );
		}
	}
);

/* ================================================================
   ARRANQUE (requiere WooCommerce)
   ================================================================ */
add_action(
	'plugins_loaded',
	function () {
		if ( ! class_exists( 'WooCommerce' ) ) {
			add_action(
				'admin_notices',
				function () {
					echo '<div class="notice notice-error"><p><strong>Kodkulla Facturas</strong> requiere WooCommerce activo.</p></div>';
				}
			);
			return;
		}
		WCFP_Documents::init();
		WCFP_Order_UI::init();
		WCFP_My_Account::init();
		WCFP_Wasabil::init();
		WCFP_Checkout::init();
		WCFP_Order_Api::init();
		WCFP_Admin::init();

		if ( ! empty( $GLOBALS['wcfp_checkfiedit_standalone'] ) ) {
			add_action(
				'admin_notices',
				function () {
					if ( ! current_user_can( 'activate_plugins' ) ) {
						return;
					}
					echo '<div class="notice notice-warning"><p><strong>Kodkulla Facturas</strong> ya incluye los campos del checkout de <strong>CheckFiEdit</strong>. Desactiva el plugin CheckFiEdit independiente: la configuracion y los datos de los pedidos se mantienen.</p></div>';
				}
			);
		}
	},
	20
);

/* ================================================================
   SUITE KODKULLA (contrato compartido) + FALLBACK DEFENSIVO
   ================================================================ */
$wcfp_kodkulla_loader = WC_FACTURA_PDF_DIR . 'includes/kodkulla/kodkulla-loader.php';
$wcfp_kodkulla_class  = WC_FACTURA_PDF_DIR . 'includes/kodkulla/class-kodkulla-suite.php';

if ( is_readable( $wcfp_kodkulla_loader ) && is_readable( $wcfp_kodkulla_class ) ) {
	require_once $wcfp_kodkulla_loader;

	if ( function_exists( 'kodkulla_suite_register' ) ) {
		kodkulla_suite_register( '1.0.1', $wcfp_kodkulla_class );
	}

	add_action(
		'kodkulla_suite_loaded',
		function () {
			if ( ! class_exists( 'WooCommerce' ) ) {
				return;
			}
			try {
				if ( class_exists( 'Kodkulla_Suite', false ) && is_callable( array( 'Kodkulla_Suite', 'register_plugin' ) ) ) {
					Kodkulla_Suite::register_plugin(
						array(
							'slug'        => WC_FACTURA_PDF_SLUG,
							'name'        => 'Kodkulla Facturas',
							'menu_title'  => 'Facturas',
							'description' => 'Adjunta boletas, facturas y notas de crédito PDF a los pedidos, con correo al cliente e integración con Wasabil.',
							'version'     => WC_FACTURA_PDF_VERSION,
							'capability'  => 'manage_woocommerce',
							'callback'    => array( 'WCFP_Admin', 'render_page' ),
							'icon'        => '🧾',
							'position'    => 20,
						)
					);
				} else {
					$GLOBALS['wcfp_suite_error'] = 'La copia activa de Kodkulla_Suite no expone register_plugin().';
				}
			} catch ( \Throwable $e ) {
				$GLOBALS['wcfp_suite_error'] = $e->getMessage();
			}
		}
	);
} else {
	$GLOBALS['wcfp_suite_missing'] = true;
}

/**
 * Fallback: al final de admin_menu, si ningún menú muestra la página del
 * plugin, se publica bajo WooCommerce. Activar este plugin nunca deja el
 * admin sin menú.
 */
add_action(
	'admin_menu',
	function () {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return;
		}
		if ( wcfp_menu_page_exists( WC_FACTURA_PDF_SLUG ) ) {
			return;
		}
		$GLOBALS['wcfp_menu_fallback'] = true;
		add_submenu_page(
			'woocommerce',
			'Kodkulla Facturas',
			'Kodkulla Facturas',
			'manage_woocommerce',
			WC_FACTURA_PDF_SLUG,
			array( 'WCFP_Admin', 'render_page' )
		);
	},
	999
);

/**
 * ¿Hay algún submenú que ya muestre este slug?
 *
 * @param string $slug Slug de la página.
 * @return bool
 */
function wcfp_menu_page_exists( $slug ) {
	global $submenu, $menu;
	foreach ( (array) $submenu as $items ) {
		foreach ( (array) $items as $item ) {
			if ( isset( $item[2] ) && $item[2] === $slug ) {
				return true;
			}
		}
	}
	foreach ( (array) $menu as $item ) {
		if ( isset( $item[2] ) && $item[2] === $slug ) {
			return true;
		}
	}
	return false;
}

add_action(
	'admin_notices',
	function () {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			return;
		}
		if ( ! empty( $GLOBALS['wcfp_suite_missing'] ) ) {
			echo '<div class="notice notice-warning"><p><strong>Kodkulla Facturas:</strong> falta la carpeta <code>includes/kodkulla/</code>. El plugin funciona igual y su página está en <em>WooCommerce &rarr; Boletas/Facturas PDF</em>.</p></div>';
		} elseif ( ! empty( $GLOBALS['wcfp_suite_error'] ) && ! empty( $GLOBALS['wcfp_menu_fallback'] ) ) {
			echo '<div class="notice notice-warning"><p><strong>Kodkulla Facturas:</strong> no se pudo registrar en el menú Kodkulla (' . esc_html( $GLOBALS['wcfp_suite_error'] ) . '). La página está en <em>WooCommerce &rarr; Boletas/Facturas PDF</em>.</p></div>';
		}
	}
);
