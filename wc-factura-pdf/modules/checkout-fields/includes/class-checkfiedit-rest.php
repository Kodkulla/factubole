<?php
/**
 * Endpoints REST del editor visual.
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

/**
 * API interna consumida por el editor.
 */
class CheckFiEdit_Rest {

	/**
	 * Namespace de la API.
	 */
	const NS = 'checkfiedit/v1';

	/**
	 * Engancha las rutas.
	 */
	public static function init() {
		add_action( 'rest_api_init', array( __CLASS__, 'register_routes' ) );
	}

	/**
	 * Registra las rutas.
	 */
	public static function register_routes() {
		register_rest_route(
			self::NS,
			'/config',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( __CLASS__, 'get_config' ),
					'permission_callback' => array( __CLASS__, 'can_edit' ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( __CLASS__, 'save_config' ),
					'permission_callback' => array( __CLASS__, 'can_edit' ),
					'args'                => array(
						'groups' => array(
							'required' => true,
							'type'     => 'array',
						),
					),
				),
			)
		);

		register_rest_route(
			self::NS,
			'/reset',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( __CLASS__, 'reset_config' ),
				'permission_callback' => array( __CLASS__, 'can_edit' ),
			)
		);
	}

	/**
	 * Solo quien puede gestionar la tienda toca los campos del checkout.
	 *
	 * @return bool|WP_Error
	 */
	public static function can_edit() {
		if ( current_user_can( CheckFiEdit_Settings::CAPABILITY ) ) {
			return true;
		}

		return new WP_Error(
			'checkfiedit_forbidden',
			__( 'No tienes permiso para editar los campos del checkout.', 'checkfiedit' ),
			array( 'status' => rest_authorization_required_code() )
		);
	}

	/**
	 * Devuelve la configuración activa en el formato que consume el editor.
	 *
	 * @return WP_REST_Response
	 */
	public static function get_config() {
		return rest_ensure_response( self::build_payload() );
	}

	/**
	 * Guarda la configuración recibida.
	 *
	 * @param WP_REST_Request $request Petición.
	 * @return WP_REST_Response
	 */
	public static function save_config( $request ) {
		CheckFiEdit_Settings::save( array( 'groups' => (array) $request->get_param( 'groups' ) ) );

		$payload           = self::build_payload();
		$payload['saved']  = true;
		$payload['notice'] = __( 'Campos guardados.', 'checkfiedit' );

		return rest_ensure_response( $payload );
	}

	/**
	 * Descarta lo guardado y vuelve al archivo.
	 *
	 * @return WP_REST_Response
	 */
	public static function reset_config() {
		CheckFiEdit_Settings::reset();

		$payload           = self::build_payload();
		$payload['saved']  = true;
		$payload['notice'] = __( 'Se ha restaurado la configuración del archivo.', 'checkfiedit' );

		return rest_ensure_response( $payload );
	}

	/**
	 * Estado completo que necesita el editor para pintarse.
	 *
	 * @return array
	 */
	public static function build_payload() {
		CheckFiEdit_Registry::flush();

		return array(
			'groups' => self::groups_for_editor(),
			'source' => CheckFiEdit_Settings::get_source_info(),
		);
	}

	/**
	 * Convierte los grupos normalizados al formato de listas que usa el editor.
	 *
	 * @return array
	 */
	protected static function groups_for_editor() {
		$groups = array();

		foreach ( CheckFiEdit_Registry::get_groups( true ) as $group ) {
			$fields = array();

			foreach ( $group['fields'] as $field ) {
				$options = array();

				foreach ( $field['options'] as $value => $label ) {
					$options[] = array(
						'value' => (string) $value,
						'label' => (string) $label,
					);
				}

				$width  = 'form-row-wide';
				$widths = array( 'form-row-first', 'form-row-last', 'form-row-wide' );

				foreach ( $widths as $candidate ) {
					if ( in_array( $candidate, $field['class'], true ) ) {
						$width = $candidate;
						break;
					}
				}

				$fields[] = array(
					'key'           => $field['key'],
					'type'          => $field['type'],
					'label'         => $field['label'],
					'placeholder'   => $field['placeholder'],
					'description'   => $field['description'],
					'default'       => (string) $field['default'],
					'required'      => (bool) $field['required'],
					'priority'      => (int) $field['priority'],
					'width'         => $width,
					'maxlength'     => (int) $field['maxlength'],
					'minlength'     => (int) $field['minlength'],
					'pattern'       => $field['pattern'],
					'autocomplete'  => $field['autocomplete'],
					// Los validadores por callable vienen de PHP y no se
					// pueden representar en la interfaz: se descartan aquí y
					// se conservan en el filtro que los define.
					'validate'      => array_values( array_filter( $field['validate'], 'is_string' ) ),
					'sanitize'      => is_string( $field['sanitize'] ) ? $field['sanitize'] : 'text',
					'error_message' => $field['error_message'],
					'options'       => $options,
					'show_if'       => self::conditions_for_editor( $field['show_if'] ),
					'classic'       => (bool) $field['classic'],
					'blocks'        => (bool) $field['blocks'],
					'show_in_admin' => (bool) $field['show_in_admin'],
					'show_in_email' => (bool) $field['show_in_email'],
					'show_in_order' => (bool) $field['show_in_order'],
					'blocks_type'   => CheckFiEdit_Blocks_Checkout::map_type( $field['type'] ),
					'meta_key'      => CheckFiEdit_Registry::meta_key( $field['key'] ),
				);
			}

			$groups[] = array(
				'id'              => $group['id'],
				'title'           => $group['title'],
				'description'     => $group['description'],
				'section'         => $group['section'],
				'priority'        => (int) $group['priority'],
				'enabled'         => (bool) $group['enabled'],
				'blocks_location' => $group['blocks_location'],
				'show_if'         => self::conditions_for_editor( $group['show_if'] ),
				'fields'          => $fields,
			);
		}

		return $groups;
	}

	/**
	 * Condiciones en el formato plano que maneja el editor.
	 *
	 * @param array $conditions Condición normalizada.
	 * @return array
	 */
	protected static function conditions_for_editor( array $conditions ) {
		$flat  = CheckFiEdit_Conditions::flatten( $conditions );
		$rules = array();

		foreach ( $flat['rules'] as $rule ) {
			$rules[] = array(
				'field'   => $rule['field'],
				'compare' => $rule['compare'],
				'value'   => is_array( $rule['value'] ) ? implode( ', ', $rule['value'] ) : (string) $rule['value'],
			);
		}

		return array(
			'relation' => $flat['relation'],
			'rules'    => $rules,
		);
	}
}
