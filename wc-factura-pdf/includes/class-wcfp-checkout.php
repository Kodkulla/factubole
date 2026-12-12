<?php
/**
 * Checkout: datos de la factura autocompletados con el RUT.
 *
 * Funciona sobre el checkout clásico de WooCommerce (el que usan Breakdance /
 * Oxygen y la mayoría de los temas). No mueve ni reemplaza elementos.
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Checkout.
 */
class WCFP_Checkout {

	const NONCE = 'wcfp_checkout';

	/** Consultas de RUT permitidas por visitante cada 10 minutos. */
	const RATE_LIMIT = 15;

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ), 30 );
		add_action( 'wp_ajax_wcfp_rut_lookup', array( __CLASS__, 'ajax_rut_lookup' ) );
		add_action( 'wp_ajax_nopriv_wcfp_rut_lookup', array( __CLASS__, 'ajax_rut_lookup' ) );
		add_filter( 'woocommerce_get_country_locale', array( __CLASS__, 'city_label' ), 99 );
	}

	/**
	 * ¿Mostrar "Crear una cuenta" justo después del correo?
	 *
	 * @return bool
	 */
	public static function account_after_email() {
		return (bool) (int) wcfp_opt( 'checkout_account_after_email', 1 );
	}

	/**
	 * Etiqueta "Ciudad / Comuna" para el campo Ciudad en Chile.
	 *
	 * Solo cambia el texto que se ve: el campo sigue siendo billing_city /
	 * shipping_city, así que BlueX (que lo convierte en una lista de comunas),
	 * los couriers y el despacho por comuna lo leen igual que antes. Se pone en
	 * el "locale" de Chile para que WooCommerce no lo vuelva a "Ciudad" cuando
	 * refresca el formulario con JavaScript.
	 *
	 * @param array $locale Locale por país.
	 * @return array
	 */
	public static function city_label( $locale ) {
		$label = trim( (string) wcfp_opt( 'checkout_city_label', 'Ciudad / Comuna' ) );
		if ( '' === $label || ! is_array( $locale ) ) {
			return $locale;
		}
		if ( ! isset( $locale['CL'] ) || ! is_array( $locale['CL'] ) ) {
			$locale['CL'] = array();
		}
		$locale['CL']['city'] = array_merge( isset( $locale['CL']['city'] ) ? (array) $locale['CL']['city'] : array(), array( 'label' => $label ) );
		return $locale;
	}

	/**
	 * ¿Autocompletar con el RUT? (requiere el token de Wasabil).
	 *
	 * @return bool
	 */
	public static function lookup_enabled() {
		return (bool) (int) wcfp_opt( 'checkout_rut_lookup', 1 ) && WCFP_Wasabil_API::has_token();
	}

	/**
	 * Nombre del input del checkout clásico para un dato del receptor.
	 *
	 * @param string $key Clave del campo (empresa_rut, billing_company...).
	 * @return string
	 */
	public static function input_name( $key ) {
		if ( class_exists( 'CheckFiEdit_Registry', false ) && CheckFiEdit_Registry::get_field( $key ) ) {
			return CheckFiEdit_Registry::classic_name( $key );
		}
		return ltrim( (string) $key, '_' );
	}

	/**
	 * Scripts en el checkout.
	 */
	public static function enqueue() {
		if ( ! function_exists( 'is_checkout' ) || ! is_checkout() || is_wc_endpoint_url() ) {
			return;
		}
		$lookup  = self::lookup_enabled();
		$account = self::account_after_email() && ! is_user_logged_in();
		if ( ! $lookup && ! $account ) {
			return;
		}
		$map    = WCFP_Wasabil::field_map();
		$fields = array();
		foreach ( array( 'tipo', 'rut', 'name', 'giro', 'address', 'comuna' ) as $k ) {
			$fields[ $k ] = self::input_name( $map[ $k ] );
		}

		wp_enqueue_style( 'wcfp-checkout', WC_FACTURA_PDF_URL . 'assets/checkout.css', array(), WC_FACTURA_PDF_VERSION );
		wp_enqueue_script( 'wcfp-checkout', WC_FACTURA_PDF_URL . 'assets/checkout.js', array( 'jquery' ), WC_FACTURA_PDF_VERSION, true );
		wp_localize_script(
			'wcfp-checkout',
			'wcfpCheckout',
			array(
				'ajaxUrl' => admin_url( 'admin-ajax.php' ),
				'nonce'   => wp_create_nonce( self::NONCE ),
				'lookup'  => $lookup,
				'account' => $account,
				'fields'  => $fields,
				'color'   => wcfp_color(),
				'i18n'    => array(
					'rutInvalid'   => __( 'El RUT no es válido. Revísalo (ej: 12.345.678-5).', 'wc-factura-pdf' ),
					'searching'    => __( 'Buscando los datos de la empresa en el SII...', 'wc-factura-pdf' ),
					'found'        => __( 'Completamos los datos de la empresa con el SII. Revísalos.', 'wc-factura-pdf' ),
					'notFound'     => __( 'No encontramos ese RUT en el SII: completa los datos a mano.', 'wc-factura-pdf' ),
					'pickGiro'     => __( 'Tu empresa tiene varios giros: elige el que corresponda.', 'wc-factura-pdf' ),
				),
			)
		);
	}

	/**
	 * AJAX: datos públicos del SII por RUT.
	 */
	public static function ajax_rut_lookup() {
		if ( ! check_ajax_referer( self::NONCE, 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'Recarga la pagina e intenta de nuevo.' ), 403 );
		}
		if ( ! self::lookup_enabled() ) {
			wp_send_json_error( array( 'message' => 'off' ), 404 );
		}
		$rut = wcfp_rut_format( sanitize_text_field( wp_unslash( $_POST['rut'] ?? '' ) ) );
		if ( ! wcfp_rut_valid( $rut ) ) {
			wp_send_json_error( array( 'message' => 'RUT invalido.' ), 400 );
		}

		// Límite por visitante: el endpoint es público.
		$ip    = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
		$bkey  = 'wcfp_rutl_' . md5( $ip );
		$count = (int) get_transient( $bkey );
		if ( $count >= self::RATE_LIMIT ) {
			wp_send_json_error( array( 'message' => 'Demasiadas consultas. Completa los datos a mano.' ), 429 );
		}
		set_transient( $bkey, $count + 1, 10 * MINUTE_IN_SECONDS );

		$res = WCFP_Wasabil_API::sii_lookup( $rut );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( array( 'message' => $res->get_error_message() ), 'wcfp_sii_404' === $res->get_error_code() ? 404 : 502 );
		}
		wp_send_json_success(
			array(
				'rut'     => $res['rut'],
				'name'    => $res['name'],
				'address' => $res['address'],
				'comuna'  => $res['comuna'],
				'giros'   => $res['giros'],
			)
		);
	}
}
