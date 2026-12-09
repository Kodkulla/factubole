<?php
/**
 * Pantalla del editor visual de campos.
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Página de administración, colgada del menú Kodkulla Plugins.
 */
class CheckFiEdit_Admin {

	/**
	 * Slug de la página.
	 */
	const PAGE = 'checkfiedit';

	/**
	 * Engancha todo.
	 */
	public static function init() {
		// La suite arranca en plugins_loaded:3 y este init corre en la 10, así
		// que lo normal es que la librería ya esté cargada y su acción ya haya
		// pasado. El hook queda como red de seguridad si cargara más tarde.
		if ( class_exists( 'Kodkulla_Suite' ) ) {
			self::register_in_suite();
		} else {
			add_action( 'kodkulla_suite_loaded', array( __CLASS__, 'register_in_suite' ) );
		}

		// 999: después de que la suite (prioridad 9) haya publicado su menú.
		add_action( 'admin_menu', array( __CLASS__, 'fallback_menu' ), 999 );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
		add_filter( 'plugin_action_links_' . CHECKFIEDIT_BASENAME, array( __CLASS__, 'action_links' ) );
	}

	/**
	 * Se cuelga del menú compartido de la suite.
	 */
	public static function register_in_suite() {
		if ( ! class_exists( 'Kodkulla_Suite', false ) || ! is_callable( array( 'Kodkulla_Suite', 'register_plugin' ) ) ) {
			return;
		}

		// Si la copia ganadora de la suite es incompatible, se contiene el error
		// y la página se publica en WooCommerce (fallback_menu).
		try {
			Kodkulla_Suite::register_plugin(
			array(
				'slug'        => self::PAGE,
				'name'        => __( 'Campos del checkout', 'checkfiedit' ),
				'menu_title'  => __( 'Campos del checkout', 'checkfiedit' ),
				'description' => __( 'Agrega, edita y condiciona los campos del checkout (Boleta / Factura con RUT, razón social, giro y comuna). Incluido en WC Boleta & Factura PDF.', 'checkfiedit' ),
				'version'     => CHECKFIEDIT_VERSION,
				'capability'  => CheckFiEdit_Settings::CAPABILITY,
				'callback'    => array( __CLASS__, 'render' ),
				'icon'        => '🧾',
				'position'    => 10,
			)
			);
		} catch ( \Throwable $e ) {
			return;
		}
	}

	/**
	 * Si la librería de la suite no ha cargado, la página sigue accesible
	 * desde el menú de WooCommerce.
	 */
	public static function fallback_menu() {
		if ( function_exists( 'wcfp_menu_page_exists' ) && wcfp_menu_page_exists( self::PAGE ) ) {
			return;
		}

		add_submenu_page(
			'woocommerce',
			__( 'Campos del checkout', 'checkfiedit' ),
			__( 'Campos del checkout', 'checkfiedit' ),
			CheckFiEdit_Settings::CAPABILITY,
			self::PAGE,
			array( __CLASS__, 'render' )
		);
	}

	/**
	 * Enlace directo desde la lista de plugins.
	 *
	 * @param array $links Enlaces existentes.
	 * @return array
	 */
	public static function action_links( $links ) {
		array_unshift(
			$links,
			'<a href="' . esc_url( admin_url( 'admin.php?page=' . self::PAGE ) ) . '">' . esc_html__( 'Campos', 'checkfiedit' ) . '</a>'
		);

		return $links;
	}

	/**
	 * ¿Estamos en la pantalla del editor?
	 *
	 * @param string $hook Hook de la pantalla actual.
	 * @return bool
	 */
	protected static function is_editor_screen( $hook ) {
		return false !== strpos( (string) $hook, self::PAGE );
	}

	/**
	 * Carga los assets del editor.
	 *
	 * @param string $hook Hook de la pantalla actual.
	 */
	public static function enqueue( $hook ) {
		if ( ! self::is_editor_screen( $hook ) || ! current_user_can( CheckFiEdit_Settings::CAPABILITY ) ) {
			return;
		}

		wp_enqueue_style(
			'checkfiedit-editor',
			CHECKFIEDIT_URL . 'assets/css/checkfiedit-editor.css',
			array( 'wp-components' ),
			CHECKFIEDIT_VERSION
		);

		wp_enqueue_script(
			'checkfiedit-editor',
			CHECKFIEDIT_URL . 'assets/js/checkfiedit-editor.js',
			array( 'wp-api-fetch', 'jquery-ui-sortable' ),
			CHECKFIEDIT_VERSION,
			true
		);

		wp_localize_script(
			'checkfiedit-editor',
			'CheckFiEditEditor',
			array(
				'root'       => esc_url_raw( rest_url( CheckFiEdit_Rest::NS ) ),
				'state'      => CheckFiEdit_Rest::build_payload(),
				'schema'     => self::editor_schema(),
				'blocksApi'  => CheckFiEdit_Blocks_Checkout::is_available(),
				'checkoutUrl' => wc_get_checkout_url(),
				'i18n'       => self::strings(),
			)
		);
	}

	/**
	 * Listas de opciones que ofrece el editor.
	 *
	 * @return array
	 */
	protected static function editor_schema() {
		$sections = array(
			'billing'                 => __( 'Facturación (dentro del bloque de datos de facturación)', 'checkfiedit' ),
			'shipping'                => __( 'Envío (dentro de la dirección de envío)', 'checkfiedit' ),
			'order'                   => __( 'Información adicional (junto a las notas del pedido)', 'checkfiedit' ),
			'account'                 => __( 'Cuenta (junto a la creación de cuenta)', 'checkfiedit' ),
			'before_customer_details' => __( 'Antes de los datos del cliente', 'checkfiedit' ),
			'after_customer_details'  => __( 'Después de los datos del cliente', 'checkfiedit' ),
			'after_billing'           => __( 'Después del formulario de facturación', 'checkfiedit' ),
			'after_shipping'          => __( 'Después del formulario de envío', 'checkfiedit' ),
			'before_order_notes'      => __( 'Antes de las notas del pedido', 'checkfiedit' ),
			'after_order_notes'       => __( 'Después de las notas del pedido', 'checkfiedit' ),
			'before_payment'          => __( 'Antes de los métodos de pago', 'checkfiedit' ),
		);

		$types = array(
			'text'     => __( 'Texto', 'checkfiedit' ),
			'textarea' => __( 'Área de texto', 'checkfiedit' ),
			'select'   => __( 'Desplegable', 'checkfiedit' ),
			'radio'    => __( 'Opciones (radio)', 'checkfiedit' ),
			'checkbox' => __( 'Casilla', 'checkfiedit' ),
			'email'    => __( 'Email', 'checkfiedit' ),
			'tel'      => __( 'Teléfono', 'checkfiedit' ),
			'number'   => __( 'Número', 'checkfiedit' ),
			'date'     => __( 'Fecha', 'checkfiedit' ),
			'password' => __( 'Contraseña', 'checkfiedit' ),
			'country'  => __( 'País', 'checkfiedit' ),
			'state'    => __( 'Región / provincia', 'checkfiedit' ),
		);

		return array(
			'sections'   => $sections,
			'types'      => $types,
			'widths'     => array(
				'form-row-wide'  => __( 'Ancho completo', 'checkfiedit' ),
				'form-row-first' => __( 'Media columna (izquierda)', 'checkfiedit' ),
				'form-row-last'  => __( 'Media columna (derecha)', 'checkfiedit' ),
			),
			'validators' => array(
				'rut'    => __( 'RUT chileno (módulo 11)', 'checkfiedit' ),
				'email'  => __( 'Email', 'checkfiedit' ),
				'phone'  => __( 'Teléfono', 'checkfiedit' ),
				'number' => __( 'Número', 'checkfiedit' ),
				'url'    => __( 'URL', 'checkfiedit' ),
			),
			'sanitizers' => array(
				'text'     => __( 'Texto plano', 'checkfiedit' ),
				'textarea' => __( 'Texto multilínea', 'checkfiedit' ),
				'email'    => __( 'Email', 'checkfiedit' ),
				'rut'      => __( 'RUT (normaliza a 12345678-5)', 'checkfiedit' ),
				'digits'   => __( 'Solo dígitos', 'checkfiedit' ),
				'url'      => __( 'URL', 'checkfiedit' ),
			),
			'comparisons' => array(
				'='         => __( 'es igual a', 'checkfiedit' ),
				'!='        => __( 'no es igual a', 'checkfiedit' ),
				'in'        => __( 'está entre (separa con comas)', 'checkfiedit' ),
				'not_in'    => __( 'no está entre (separa con comas)', 'checkfiedit' ),
				'empty'     => __( 'está vacío', 'checkfiedit' ),
				'not_empty' => __( 'no está vacío', 'checkfiedit' ),
				'contains'  => __( 'contiene', 'checkfiedit' ),
			),
		);
	}

	/**
	 * Textos del editor.
	 *
	 * @return array
	 */
	protected static function strings() {
		return array(
			'unsaved'        => __( 'Tienes cambios sin guardar.', 'checkfiedit' ),
			'leaveWarning'   => __( 'Hay cambios sin guardar. ¿Seguro que quieres salir?', 'checkfiedit' ),
			'saveError'      => __( 'No se han podido guardar los cambios.', 'checkfiedit' ),
			'confirmDelete'  => __( '¿Eliminar este elemento? Los pedidos ya realizados conservan sus datos.', 'checkfiedit' ),
			'confirmReset'   => __( 'Se descartará todo lo editado aquí y se volverá a la configuración del archivo. ¿Continuar?', 'checkfiedit' ),
			'importPrompt'   => __( 'Pega aquí el JSON exportado:', 'checkfiedit' ),
			'importError'    => __( 'El JSON no es válido.', 'checkfiedit' ),
			'newGroup'       => __( 'Grupo nuevo', 'checkfiedit' ),
			'newField'       => __( 'Campo nuevo', 'checkfiedit' ),
		);
	}

	/**
	 * Pinta el contenedor del editor.
	 */
	public static function render() {
		if ( ! current_user_can( CheckFiEdit_Settings::CAPABILITY ) ) {
			wp_die( esc_html__( 'No tienes permiso para ver esta página.', 'checkfiedit' ) );
		}

		echo '<div class="wrap checkfiedit-wrap">';
		echo '<h1 class="wp-heading-inline">' . esc_html__( 'Campos del checkout', 'checkfiedit' ) . '</h1>';

		if ( ! CheckFiEdit_Blocks_Checkout::is_available() ) {
			echo '<div class="notice notice-warning"><p>' . esc_html__( 'Tu versión de WooCommerce no admite campos adicionales en el checkout en bloques (hace falta 8.9 o superior). Los campos solo se mostrarán en el checkout clásico.', 'checkfiedit' ) . '</p></div>';
		}

		echo '<div id="checkfiedit-editor" class="checkfiedit-editor">';
		echo '<p class="checkfiedit-loading">' . esc_html__( 'Cargando el editor…', 'checkfiedit' ) . '</p>';
		echo '</div>';

		echo '<noscript><div class="notice notice-error"><p>' . esc_html__( 'El editor de campos necesita JavaScript.', 'checkfiedit' ) . '</p></div></noscript>';

		echo '</div>';
	}
}
