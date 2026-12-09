<?php
/**
 * Integración con el checkout en bloques (Additional Checkout Fields API).
 *
 * Requiere WooCommerce 8.9 o superior.
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Registra los campos en el checkout en bloques.
 */
class CheckFiEdit_Blocks_Checkout {

	/**
	 * Mapa id_de_bloques => clave interna, para resolver callbacks.
	 *
	 * @var array<string,string>
	 */
	protected static $key_map = array();

	/**
	 * Engancha todo.
	 */
	public static function init() {
		add_action( 'woocommerce_init', array( __CLASS__, 'register_fields' ) );

		foreach ( array( 'contact', 'address', 'order' ) as $location ) {
			add_action(
				'woocommerce_blocks_validate_location_' . $location . '_fields',
				array( __CLASS__, 'validate_location' ),
				10,
				3
			);
		}
	}

	/**
	 * ¿Está disponible la API de campos adicionales?
	 *
	 * @return bool
	 */
	public static function is_available() {
		return function_exists( 'woocommerce_register_additional_checkout_field' );
	}

	/**
	 * Registra cada campo configurado.
	 */
	public static function register_fields() {
		if ( ! self::is_available() ) {
			return;
		}

		foreach ( CheckFiEdit_Registry::get_groups() as $group ) {
			foreach ( $group['fields'] as $field ) {
				if ( ! $field['blocks'] ) {
					continue;
				}

				$options = self::build_options( $field, $group );

				if ( empty( $options ) ) {
					continue;
				}

				self::$key_map[ $options['id'] ] = $field['key'];

				woocommerce_register_additional_checkout_field( $options );
			}
		}
	}

	/**
	 * Construye el array que espera woocommerce_register_additional_checkout_field().
	 *
	 * @param array $field Campo normalizado.
	 * @param array $group Grupo normalizado.
	 * @return array
	 */
	protected static function build_options( array $field, array $group ) {
		$key = $field['key'];

		$options = array(
			'id'       => CheckFiEdit_Registry::blocks_id( $key ),
			'label'    => $field['label'],
			'location' => $group['blocks_location'],
			'type'     => self::map_type( $field['type'] ),
			'required' => $field['required'],
		);

		if ( 'select' === $options['type'] ) {
			$choices = array();

			foreach ( $field['options'] as $value => $label ) {
				$choices[] = array(
					'value' => (string) $value,
					'label' => (string) $label,
				);
			}

			if ( empty( $choices ) ) {
				// Un select sin opciones rompería el bloque: mejor no registrarlo.
				return array();
			}

			$options['options'] = $choices;

			if ( '' !== $field['placeholder'] ) {
				$options['placeholder'] = $field['placeholder'];
			}
		}

		if ( 'checkbox' === $options['type'] && '' !== $field['error_message'] ) {
			$options['error_message'] = $field['error_message'];
		}

		$attributes = self::build_attributes( $field, $options['type'] );

		if ( ! empty( $attributes ) ) {
			$options['attributes'] = $attributes;
		}

		// Lógica condicional: oculto mientras no se cumpla show_if, y
		// obligatorio solo cuando se cumple.
		if ( CheckFiEdit_Conditions::has_rules( $field['show_if'] ) ) {
			$hidden = CheckFiEdit_Conditions::to_hidden_schema( $field['show_if'] );

			if ( $hidden ) {
				$options['hidden'] = $hidden;
			}

			if ( $field['required'] ) {
				$visible = CheckFiEdit_Conditions::to_visible_schema( $field['show_if'] );

				if ( $visible ) {
					$options['required'] = $visible;
				}
			}
		}

		$options['sanitize_callback'] = static function ( $value ) use ( $key ) {
			return CheckFiEdit_Blocks_Checkout::sanitize_value( $value, $key );
		};

		$options['validate_callback'] = static function ( $value ) use ( $key ) {
			return CheckFiEdit_Blocks_Checkout::validate_value( $value, $key );
		};

		/**
		 * Ajusta las opciones de registro del campo en el checkout en bloques.
		 *
		 * @param array $options Opciones para la API de WooCommerce.
		 * @param array $field   Campo normalizado.
		 */
		return apply_filters( 'checkfiedit_blocks_field_options', $options, $field );
	}

	/**
	 * Traduce el tipo configurado al tipo admitido por la API de bloques.
	 *
	 * La API solo acepta text, select y checkbox.
	 *
	 * @param string $type Tipo configurado.
	 * @return string
	 */
	public static function map_type( $type ) {
		switch ( $type ) {
			case 'select':
			case 'radio':
			case 'country':
			case 'state':
				return 'select';
			case 'checkbox':
				return 'checkbox';
			default:
				return 'text';
		}
	}

	/**
	 * Atributos HTML admitidos por la API (no aplican a los select).
	 *
	 * @param array  $field       Campo normalizado.
	 * @param string $blocks_type Tipo mapeado.
	 * @return array
	 */
	protected static function build_attributes( array $field, $blocks_type ) {
		if ( 'select' === $blocks_type ) {
			return array();
		}

		$attributes = array();

		if ( '' !== $field['autocomplete'] ) {
			$attributes['autocomplete'] = $field['autocomplete'];
		}

		if ( 'checkbox' === $blocks_type ) {
			return $attributes;
		}

		if ( $field['maxlength'] > 0 ) {
			$attributes['maxLength'] = $field['maxlength'];
		}

		if ( '' !== $field['pattern'] ) {
			$attributes['pattern'] = $field['pattern'];
		}

		if ( '' !== $field['description'] ) {
			$attributes['title'] = $field['description'];
		}

		return $attributes;
	}

	/**
	 * Saneado delegado en el sanitizador común.
	 *
	 * @param mixed  $value Valor enviado.
	 * @param string $key   Clave interna del campo.
	 * @return mixed
	 */
	public static function sanitize_value( $value, $key ) {
		$field = CheckFiEdit_Registry::get_field( $key );

		if ( ! $field ) {
			return $value;
		}

		if ( 'checkbox' === $field['type'] ) {
			// La API trabaja con booleanos en los checkbox.
			return (bool) $value;
		}

		return CheckFiEdit_Validators::sanitize( $value, $field );
	}

	/**
	 * Validación de formato de un campo suelto.
	 *
	 * @param mixed  $value Valor saneado.
	 * @param string $key   Clave interna del campo.
	 * @return WP_Error|void
	 */
	public static function validate_value( $value, $key ) {
		$field = CheckFiEdit_Registry::get_field( $key );

		if ( ! $field || is_bool( $value ) ) {
			return;
		}

		$message = CheckFiEdit_Validators::validate( $value, $field );

		if ( '' !== $message ) {
			return new WP_Error( 'checkfiedit_invalid_' . $key, $message );
		}
	}

	/**
	 * Refuerza en el servidor la obligatoriedad condicional.
	 *
	 * El esquema JSON ya oculta y exige el campo en el navegador; esto cubre
	 * el caso de peticiones directas a la Store API.
	 *
	 * @param WP_Error $errors Errores acumulados.
	 * @param array    $fields Valores enviados en esa ubicación.
	 * @param string   $group  billing, shipping u other.
	 */
	public static function validate_location( $errors, $fields, $group ) {
		if ( ! is_wp_error( $errors ) || ! is_array( $fields ) ) {
			return;
		}

		// Los valores llegan con el id de bloques: se traducen a claves internas.
		$values = array();

		foreach ( $fields as $blocks_id => $value ) {
			if ( ! isset( self::$key_map[ $blocks_id ] ) ) {
				continue;
			}

			$values[ self::$key_map[ $blocks_id ] ] = CheckFiEdit_Conditions::scalar_to_string( $value );
		}

		foreach ( $values as $key => $value ) {
			$field = CheckFiEdit_Registry::get_field( $key );

			if ( ! $field || ! $field['required'] || ! CheckFiEdit_Conditions::has_rules( $field['show_if'] ) ) {
				continue;
			}

			// Solo se puede decidir si el campo controlador viaja en el mismo grupo.
			foreach ( $field['show_if']['rules'] as $rule ) {
				if ( ! array_key_exists( $rule['field'], $values ) ) {
					continue 2;
				}
			}

			if ( CheckFiEdit_Conditions::is_visible( $field['show_if'], $values ) && '' === $value ) {
				$errors->add(
					'checkfiedit_required_' . $key,
					sprintf(
						/* translators: %s: etiqueta del campo. */
						__( '%s es un campo obligatorio.', 'checkfiedit' ),
						$field['label']
					)
				);
			}
		}
	}
}
