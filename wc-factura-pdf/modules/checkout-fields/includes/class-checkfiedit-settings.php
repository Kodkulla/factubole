<?php
/**
 * Almacenamiento de la configuración editada visualmente.
 *
 * Precedencia de fuentes, de mayor a menor:
 *   1. Filtro checkfiedit_fields_config (código, siempre la última palabra).
 *   2. Editor visual, guardado en la opción checkfiedit_config.
 *   3. checkfiedit-fields.php en el tema.
 *   4. config/fields.php del plugin.
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Lectura, saneado y escritura de la configuración.
 */
class CheckFiEdit_Settings {

	/**
	 * Opción donde vive la configuración del editor visual.
	 */
	const OPTION = 'checkfiedit_config';

	/**
	 * Capacidad necesaria para editar los campos.
	 */
	const CAPABILITY = 'manage_woocommerce';

	/**
	 * ¿Hay configuración guardada desde el editor visual?
	 *
	 * @return bool
	 */
	public static function has_stored_config() {
		return is_array( get_option( self::OPTION, null ) );
	}

	/**
	 * Configuración guardada en la base de datos.
	 *
	 * @return array|null
	 */
	public static function get_stored_config() {
		$stored = get_option( self::OPTION, null );

		return is_array( $stored ) && isset( $stored['groups'] ) ? $stored : null;
	}

	/**
	 * Guarda la configuración ya saneada.
	 *
	 * @param array $config Configuración cruda venida del editor.
	 * @return array Configuración saneada tal y como se ha guardado.
	 */
	public static function save( array $config ) {
		$clean = self::sanitize_config( $config );

		update_option( self::OPTION, $clean, false );
		CheckFiEdit_Registry::flush();

		/**
		 * Se dispara tras guardar la configuración desde el editor visual.
		 *
		 * @param array $clean Configuración guardada.
		 */
		do_action( 'checkfiedit_config_saved', $clean );

		return $clean;
	}

	/**
	 * Descarta lo guardado y vuelve a la configuración del archivo.
	 */
	public static function reset() {
		delete_option( self::OPTION );
		CheckFiEdit_Registry::flush();
	}

	/**
	 * Describe la fuente activa, para mostrarla en el editor.
	 *
	 * @return array
	 */
	public static function get_source_info() {
		$theme_file = CheckFiEdit_Registry::locate_theme_config();

		if ( self::has_stored_config() ) {
			return array(
				'type'  => 'database',
				'label' => __( 'Editor visual (base de datos)', 'checkfiedit' ),
				'path'  => '',
			);
		}

		if ( $theme_file ) {
			return array(
				'type'  => 'theme',
				'label' => __( 'Archivo del tema', 'checkfiedit' ),
				'path'  => 'checkfiedit-fields.php',
			);
		}

		return array(
			'type'  => 'plugin',
			'label' => __( 'Archivo del plugin', 'checkfiedit' ),
			'path'  => 'config/fields.php',
		);
	}

	/**
	 * Sanea una configuración completa venida de una petición.
	 *
	 * Todo lo que no esté en las listas blancas se descarta. Los validadores y
	 * sanitizadores por callable solo pueden definirse desde PHP: desde la
	 * interfaz únicamente se aceptan los nombres integrados.
	 *
	 * @param array $config Configuración cruda.
	 * @return array
	 */
	public static function sanitize_config( array $config ) {
		$groups = isset( $config['groups'] ) && is_array( $config['groups'] ) ? $config['groups'] : array();
		$clean  = array();
		$used   = array();

		foreach ( $groups as $group_id => $group ) {
			if ( ! is_array( $group ) ) {
				continue;
			}

			// El editor envía listas; el id real viaja dentro del grupo.
			$id = isset( $group['id'] ) ? sanitize_key( $group['id'] ) : sanitize_key( $group_id );

			if ( '' === $id || isset( $clean[ $id ] ) ) {
				$id = self::unique_key( $id ? $id : 'grupo', $clean );
			}

			$section = isset( $group['section'] ) ? (string) $group['section'] : 'order';

			if ( ! in_array( $section, CheckFiEdit_Registry::STANDARD_SECTIONS, true ) && ! isset( CheckFiEdit_Registry::HOOK_SECTIONS[ $section ] ) ) {
				$section = 'order';
			}

			$clean_group = array(
				'title'       => isset( $group['title'] ) ? sanitize_text_field( $group['title'] ) : '',
				'description' => isset( $group['description'] ) ? sanitize_text_field( $group['description'] ) : '',
				'section'     => $section,
				'priority'    => isset( $group['priority'] ) ? (int) $group['priority'] : 100,
				'enabled'     => ! empty( $group['enabled'] ),
				'fields'      => array(),
			);

			if ( ! empty( $group['blocks_location'] ) && in_array( $group['blocks_location'], array( 'contact', 'address', 'order' ), true ) ) {
				$clean_group['blocks_location'] = $group['blocks_location'];
			}

			$show_if = self::sanitize_conditions( isset( $group['show_if'] ) ? $group['show_if'] : null );

			if ( $show_if ) {
				$clean_group['show_if'] = $show_if;
			}

			$fields = isset( $group['fields'] ) && is_array( $group['fields'] ) ? $group['fields'] : array();

			foreach ( $fields as $field_key => $field ) {
				if ( ! is_array( $field ) ) {
					continue;
				}

				$key = isset( $field['key'] ) ? sanitize_key( $field['key'] ) : sanitize_key( $field_key );

				if ( '' === $key || isset( $used[ $key ] ) ) {
					$key = self::unique_key( $key ? $key : 'campo', $used );
				}

				$used[ $key ] = true;

				$clean_group['fields'][ $key ] = self::sanitize_field( $field );
			}

			$clean[ $id ] = $clean_group;
		}

		return array( 'groups' => $clean );
	}

	/**
	 * Sanea un campo suelto.
	 *
	 * @param array $field Campo crudo.
	 * @return array
	 */
	protected static function sanitize_field( array $field ) {
		$type = isset( $field['type'] ) ? (string) $field['type'] : 'text';

		if ( ! in_array( $type, CheckFiEdit_Registry::FIELD_TYPES, true ) ) {
			$type = 'text';
		}

		$clean = array(
			'type'          => $type,
			'label'         => isset( $field['label'] ) ? sanitize_text_field( $field['label'] ) : '',
			'placeholder'   => isset( $field['placeholder'] ) ? sanitize_text_field( $field['placeholder'] ) : '',
			'description'   => isset( $field['description'] ) ? sanitize_text_field( $field['description'] ) : '',
			'default'       => isset( $field['default'] ) ? sanitize_text_field( $field['default'] ) : '',
			'required'      => ! empty( $field['required'] ),
			'priority'      => isset( $field['priority'] ) ? (int) $field['priority'] : 10,
			'error_message' => isset( $field['error_message'] ) ? sanitize_text_field( $field['error_message'] ) : '',
		);

		$width  = isset( $field['width'] ) ? (string) $field['width'] : 'form-row-wide';
		$widths = array( 'form-row-wide', 'form-row-first', 'form-row-last' );

		$clean['class'] = array( in_array( $width, $widths, true ) ? $width : 'form-row-wide' );

		foreach ( array( 'maxlength', 'minlength' ) as $numeric ) {
			$length = isset( $field[ $numeric ] ) ? (int) $field[ $numeric ] : 0;

			// Un valor de 0 o negativo significa "sin límite": no se guarda.
			if ( $length > 0 ) {
				$clean[ $numeric ] = $length;
			}
		}

		if ( ! empty( $field['pattern'] ) ) {
			$pattern = (string) $field['pattern'];
			// Una expresión regular inválida rompería la validación del checkout.
			if ( false !== @preg_match( '/^(?:' . str_replace( '/', '\/', $pattern ) . ')$/u', '' ) ) { // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
				$clean['pattern'] = $pattern;
			}
		}

		if ( ! empty( $field['autocomplete'] ) ) {
			$clean['autocomplete'] = sanitize_text_field( $field['autocomplete'] );
		}

		$validators = array( 'rut', 'email', 'phone', 'number', 'url' );
		$raw_rules  = isset( $field['validate'] ) ? (array) $field['validate'] : array();
		$rules      = array();

		foreach ( $raw_rules as $rule ) {
			if ( is_string( $rule ) && in_array( $rule, $validators, true ) ) {
				$rules[] = $rule;
			}
		}

		if ( $rules ) {
			$clean['validate'] = array_values( array_unique( $rules ) );
		}

		$sanitizers = array( 'text', 'textarea', 'email', 'rut', 'digits', 'url' );
		$sanitize   = isset( $field['sanitize'] ) ? (string) $field['sanitize'] : 'text';

		$clean['sanitize'] = in_array( $sanitize, $sanitizers, true ) ? $sanitize : 'text';

		if ( in_array( $type, array( 'select', 'radio' ), true ) ) {
			$options = array();
			$raw     = isset( $field['options'] ) && is_array( $field['options'] ) ? $field['options'] : array();

			foreach ( $raw as $option_key => $option ) {
				// El editor manda [{value,label}]; el archivo manda ['valor'=>'Etiqueta'].
				if ( is_array( $option ) ) {
					$value = isset( $option['value'] ) ? sanitize_text_field( $option['value'] ) : '';
					$label = isset( $option['label'] ) ? sanitize_text_field( $option['label'] ) : '';
				} else {
					$value = sanitize_text_field( $option_key );
					$label = sanitize_text_field( $option );
				}

				if ( '' === $value ) {
					continue;
				}

				$options[ $value ] = '' !== $label ? $label : $value;
			}

			$clean['options'] = $options;
		}

		foreach ( array( 'classic', 'blocks', 'show_in_admin', 'show_in_email', 'show_in_order' ) as $flag ) {
			$clean[ $flag ] = ! isset( $field[ $flag ] ) || ! empty( $field[ $flag ] );
		}

		$show_if = self::sanitize_conditions( isset( $field['show_if'] ) ? $field['show_if'] : null );

		if ( $show_if ) {
			$clean['show_if'] = $show_if;
		}

		return $clean;
	}

	/**
	 * Sanea un bloque de condiciones.
	 *
	 * @param mixed $raw Condiciones crudas.
	 * @return array|null Null si no hay ninguna regla utilizable.
	 */
	protected static function sanitize_conditions( $raw ) {
		if ( empty( $raw ) || ! is_array( $raw ) ) {
			return null;
		}

		$rules_raw = isset( $raw['rules'] ) && is_array( $raw['rules'] ) ? $raw['rules'] : array();
		$rules     = array();

		foreach ( $rules_raw as $rule ) {
			if ( ! is_array( $rule ) || empty( $rule['field'] ) ) {
				continue;
			}

			$compare = isset( $rule['compare'] ) ? (string) $rule['compare'] : '=';

			if ( ! in_array( $compare, CheckFiEdit_Conditions::COMPARISONS, true ) ) {
				$compare = '=';
			}

			$value = isset( $rule['value'] ) ? $rule['value'] : '';

			if ( is_array( $value ) ) {
				$value = array_values( array_map( 'sanitize_text_field', $value ) );
			} else {
				$value = sanitize_text_field( (string) $value );

				// El editor manda listas separadas por comas para in / not_in.
				if ( in_array( $compare, array( 'in', 'not_in' ), true ) ) {
					$value = array_values( array_filter( array_map( 'trim', explode( ',', $value ) ), 'strlen' ) );
				}
			}

			$rules[] = array(
				'field'   => sanitize_key( $rule['field'] ),
				'compare' => $compare,
				'value'   => $value,
			);
		}

		if ( empty( $rules ) ) {
			return null;
		}

		return array(
			'relation' => isset( $raw['relation'] ) && 'OR' === strtoupper( (string) $raw['relation'] ) ? 'OR' : 'AND',
			'rules'    => $rules,
		);
	}

	/**
	 * Genera una clave que no choque con las ya usadas.
	 *
	 * @param string $base Clave deseada.
	 * @param array  $used Mapa de claves ocupadas.
	 * @return string
	 */
	protected static function unique_key( $base, array $used ) {
		$base      = $base ? $base : 'campo';
		$candidate = $base;
		$suffix    = 2;

		while ( isset( $used[ $candidate ] ) ) {
			$candidate = $base . '_' . $suffix;
			++$suffix;
		}

		return $candidate;
	}
}
