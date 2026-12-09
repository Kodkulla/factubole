<?php
/**
 * Instalación y actualización de la tabla y opciones.
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Instalador.
 */
class WCFP_Install {

	/**
	 * Valores por defecto de las opciones (sin prefijo).
	 *
	 * @return array
	 */
	public static function defaults() {
		return array(
			'color'                 => '#00A651',
			'tipo_documento'        => 'factura',
			'email_from_name'       => get_bloginfo( 'name' ),
			'email_from_address'    => get_option( 'admin_email' ),
			'email_style'           => 'woocommerce',
			'email_subject'         => '[{shop}] Tu {tipo} del pedido #{numero} esta lista',
			'email_header_title'    => '{tipo} lista',
			'email_intro'           => 'Hola {nombre}, la {tipo} de tu pedido #{numero} en {shop} ya esta disponible. La encontraras adjunta en este correo como archivo PDF.',
			'email_subject_nc'      => '[{shop}] Nota de credito del pedido #{numero}',
			'email_header_title_nc' => 'Nota de credito emitida',
			'email_intro_nc'        => 'Hola {nombre}, emitimos una nota de credito asociada a tu pedido #{numero} en {shop}. La encontraras adjunta en este correo como archivo PDF.',
			'email_footer_extra'    => '',
			'email_footer_copy'     => '',
			'email_color_header'    => '',
			'email_color_bg'        => '#f7f7f7',
			'email_color_body'      => '#ffffff',
			'email_color_text'      => '#333333',
			'email_custom_logo'     => '',
			'delete_after_days'     => 0,
			'compress'              => 0,
			'compress_quality'      => 'printer',
			'dte_factura'           => 33,
			'dte_boleta'            => 39,
			'dte_nota_credito'      => 61,
			'wasabil_enabled'       => 0,
			'wasabil_api_base'      => 'https://api.wasabil.com/api',
			'wasabil_api_key'       => '',
			'wasabil_webhook_email' => 1,
			'wasabil_webhook_token' => '',
			'wasabil_webhook_secret' => '',
			'wasabil_auto_status'   => '',
			'wasabil_send_email'    => 0,
			'wasabil_company_giro_id'    => '',
			'wasabil_company_address_id' => '',
			'wasabil_shipping_name' => 'Despacho',
		);
	}

	/**
	 * Activación.
	 */
	public static function install() {
		self::create_table();
		foreach ( self::defaults() as $k => $v ) {
			add_option( 'wc_factura_pdf_' . $k, $v );
		}
		if ( '' === (string) wcfp_opt( 'wasabil_webhook_token', '' ) ) {
			wcfp_set_opt( 'wasabil_webhook_token', wp_generate_password( 32, false, false ) );
		}
		if ( ! wp_next_scheduled( 'wc_factura_pdf_auto_cleanup' ) ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', 'wc_factura_pdf_auto_cleanup' );
		}
		update_option( 'wc_factura_pdf_db_version', WC_FACTURA_PDF_VERSION );
	}

	/**
	 * Actualiza si cambió la versión.
	 */
	public static function maybe_upgrade() {
		if ( version_compare( (string) get_option( 'wc_factura_pdf_db_version', '0' ), WC_FACTURA_PDF_VERSION, '>=' ) ) {
			return;
		}
		self::install();
	}

	/**
	 * Desactivación.
	 */
	public static function deactivate() {
		wp_clear_scheduled_hook( 'wc_factura_pdf_auto_cleanup' );
	}

	/**
	 * Crea o actualiza la tabla (compatible con las versiones 1.x y 2.x).
	 */
	public static function create_table() {
		global $wpdb;
		$table = wcfp_table();
		$cc    = $wpdb->get_charset_collate();

		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		dbDelta(
			"CREATE TABLE $table (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  order_id bigint(20) unsigned NOT NULL,
  attachment_id bigint(20) unsigned NOT NULL,
  filename varchar(255) NOT NULL,
  filesize bigint(20) DEFAULT 0,
  tipo varchar(20) DEFAULT 'factura',
  folio varchar(40) DEFAULT '',
  source varchar(20) DEFAULT 'manual',
  ref_id bigint(20) unsigned DEFAULT 0,
  refund_id bigint(20) unsigned DEFAULT 0,
  motivo varchar(255) DEFAULT '',
  wasabil_uuid varchar(64) DEFAULT '',
  doc_date date DEFAULT NULL,
  uploaded_at datetime DEFAULT CURRENT_TIMESTAMP,
  email_sent tinyint(1) DEFAULT 0,
  email_error text DEFAULT NULL,
  PRIMARY KEY  (id),
  KEY order_id (order_id),
  KEY tipo_folio (tipo,folio),
  KEY wasabil_uuid (wasabil_uuid)
) $cc;"
		);
	}
}
