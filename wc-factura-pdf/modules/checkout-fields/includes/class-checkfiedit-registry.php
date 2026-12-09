<?php
/**
 * Carga y normaliza la configuración de campos.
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
 * Registro central de grupos y campos.
 */
class CheckFiEdit_Registry {

	/**
	 * Grupos normalizados (cache en memoria).
	 *
	 * @var array|null
	 */
	protected static $groups = null;

	/**
	 * Campos aplanados: clave => definición.
	 *
	 * @var array|null
	 */
	protected static $fields = null;

	/**
	 * Secciones que se inyectan en el array de WooCommerce.
	 *
	 * @var string[]
	 */
	const STANDARD_SECTIONS = array( 'billing', 'shipping', 'order', 'account' );

	/**
	 * Secciones que se pintan enganchadas a un hook de la plantilla.
	 *
	 * @var array<string,string>
	 */
	const HOOK_SECTIONS = array(
		'before_customer_details' => 'woocommerce_checkout_before_customer_details',
		'after_customer_details'  => 'woocommerce_checkout_after_customer_details',
		'after_billing'           => 'woocommerce_after_checkout_billing_form',
		'after_shipping'          => 'woocommerce_after_checkout_shipping_form',
		'before_order_notes'      => 'woocommerce_before_order_notes',
		'after_order_notes'       => 'woocommerce_after_order_notes',
		'before_payment'          => 'woocommerce_review_order_before_payment',
	);

	/**
	 * Tipos de campo aceptados.
	 *
	 * @var string[]
	 */
	const FIELD_TYPES = array(
		'text',
		'textarea',
		'select',
		'radio',
		'checkbox',
		'email',
		'tel',
		'number',
		'date',
		'password',
		'country',
		'state',
	);

	/**
	 * Limpia la cache interna (útil en tests o tras cambiar el filtro).
	 */
	public static function flush() {
		self::$groups = null;
		self::$fields = null;
	}

	/**
	 * Lee el archivo de configuración, aplicando overrides de tema y filtro.
	 *
	 * @return array
	 */
	protected static function load_config() {
		$config = array( 'groups' => array() );
		$stored = class_exists( 'CheckFiEdit_Settings' ) ? CheckFiEdit_Settings::get_stored_config() : null;

		if ( is_array( $stored ) ) {
			// Lo guardado en el editor visual manda sobre los archivos.
			$config = $stored;
		} else {
			$theme_file = self::locate_theme_config();
			$file       = $theme_file ? $theme_file : CHECKFIEDIT_PATH . 'config/fields.php';

			if ( is_readable( $file ) ) {
				$loaded = include $file;
				if ( is_array( $loaded ) ) {
					$config = $loaded;
				}
			}
		}

		/**
		 * Permite modificar la configuración completa sin editar archivos del plugin.
		 *
		 * @param array $config Configuración cruda.
		 */
		$config = apply_filters( 'checkfiedit_fields_config', $config );

		if ( ! is_array( $config ) || empty( $config['groups'] ) || ! is_array( $config['groups'] ) ) {
			return array( 'groups' => array() );
		}

		return $config;
	}

	/**
	 * Busca checkfiedit-fields.php en el tema hijo o padre.
	 *
	 * @return string Ruta absoluta o cadena vacía.
	 */
	public static function locate_theme_config() {
		foreach ( array( get_stylesheet_directory(), get_template_directory() ) as $dir ) {
			$candidate = trailingslashit( $dir ) . 'checkfiedit-fields.php';
			if ( is_readable( $candidate ) ) {
				return $candidate;
			}
		}

		return '';
	}

	/**
	 * Devuelve los grupos normalizados y activos, ordenados por prioridad.
	 *
	 * @param bool $include_disabled Incluir grupos con 'enabled' => false.
	 * @return array
	 */
	public static function get_groups( $include_disabled = false ) {
		if ( null === self::$groups ) {
			self::$groups = self::normalize( self::load_config() );
		}

		if ( $include_disabled ) {
			return self::$groups;
		}

		return array_filter(
			self::$groups,
			static function ( $group ) {
				return ! empty( $group['enabled'] );
			}
		);
	}

	/**
	 * Devuelve todos los campos activos aplanados: clave => definición.
	 *
	 * @return array
	 */
	public static function get_fields() {
		if ( null === self::$fields ) {
			$fields = array();
			foreach ( self::get_groups() as $group ) {
				foreach ( $group['fields'] as $key => $field ) {
					$fields[ $key ] = $field;
				}
			}
			self::$fields = $fields;
		}

		return self::$fields;
	}

	/**
	 * Devuelve un campo por su clave.
	 *
	 * @param string $key Clave del campo.
	 * @return array|null
	 */
	public static function get_field( $key ) {
		$fields = self::get_fields();

		return isset( $fields[ $key ] ) ? $fields[ $key ] : null;
	}

	/**
	 * Grupos de una sección concreta.
	 *
	 * @param string $section Sección.
	 * @return array
	 */
	public static function get_groups_for_section( $section ) {
		return array_filter(
			self::get_groups(),
			static function ( $group ) use ( $section ) {
				return $group['section'] === $section;
			}
		);
	}

	/**
	 * Normaliza toda la configuración.
	 *
	 * @param array $config Configuración cruda.
	 * @return array
	 */
	protected static function normalize( array $config ) {
		$groups = array();

		foreach ( $config['groups'] as $group_id => $group ) {
			if ( ! is_array( $group ) ) {
				continue;
			}

			$group_id = sanitize_key( $group_id );
			$section  = isset( $group['section'] ) ? (string) $group['section'] : 'order';

			if ( ! in_array( $section, self::STANDARD_SECTIONS, true ) && ! isset( self::HOOK_SECTIONS[ $section ] ) ) {
				$section = 'order';
			}

			$normalized = array(
				'id'              => $group_id,
				'title'           => isset( $group['title'] ) ? (string) $group['title'] : '',
				'description'     => isset( $group['description'] ) ? (string) $group['description'] : '',
				'section'         => $section,
				'priority'        => isset( $group['priority'] ) ? (int) $group['priority'] : 100,
				'enabled'         => ! isset( $group['enabled'] ) || (bool) $group['enabled'],
				'blocks_location' => self::resolve_blocks_location( $section, $group ),
				'show_if'         => CheckFiEdit_Conditions::normalize( isset( $group['show_if'] ) ? $group['show_if'] : null ),
				'fields'          => array(),
			);

			$fields = isset( $group['fields'] ) && is_array( $group['fields'] ) ? $group['fields'] : array();

			foreach ( $fields as $field_key => $field ) {
				if ( ! is_array( $field ) ) {
					continue;
				}

				$field_key = sanitize_key( $field_key );
				if ( '' === $field_key ) {
					continue;
				}

				$normalized['fields'][ $field_key ] = self::normalize_field( $field_key, $field, $normalized );
			}

			uasort(
				$normalized['fields'],
				static function ( $a, $b ) {
					return $a['priority'] <=> $b['priority'];
				}
			);

			$groups[ $group_id ] = $normalized;
		}

		uasort(
			$groups,
			static function ( $a, $b ) {
				return $a['priority'] <=> $b['priority'];
			}
		);

		return $groups;
	}

	/**
	 * Decide la ubicación del grupo en el checkout en bloques.
	 *
	 * @param string $section Sección clásica.
	 * @param array  $group   Grupo crudo.
	 * @return string contact|address|order
	 */
	protected static function resolve_blocks_location( $section, array $group ) {
		if ( ! empty( $group['blocks_location'] ) && in_array( $group['blocks_location'], array( 'contact', 'address', 'order' ), true ) ) {
			return $group['blocks_location'];
		}

		switch ( $section ) {
			case 'billing':
			case 'shipping':
			case 'after_billing':
			case 'after_shipping':
				return 'address';
			case 'account':
				return 'contact';
			default:
				return 'order';
		}
	}

	/**
	 * Normaliza un campo.
	 *
	 * @param string $key   Clave del campo.
	 * @param array  $field Definición cruda.
	 * @param array  $group Grupo ya normalizado.
	 * @return array
	 */
	protected static function normalize_field( $key, array $field, array $group ) {
		$type = isset( $field['type'] ) ? (string) $field['type'] : 'text';
		if ( ! in_array( $type, self::FIELD_TYPES, true ) ) {
			$type = 'text';
		}

		$options = array();
		if ( isset( $field['options'] ) && is_array( $field['options'] ) ) {
			foreach ( $field['options'] as $value => $label ) {
				$options[ (string) $value ] = (string) $label;
			}
		}

		$class = array();
		if ( isset( $field['class'] ) ) {
			$class = is_array( $field['class'] ) ? $field['class'] : array( $field['class'] );
			$class = array_map( 'sanitize_html_class', $class );
		}
		if ( empty( $class ) ) {
			$class = array( 'form-row-wide' );
		}

		$show_if = CheckFiEdit_Conditions::normalize( isset( $field['show_if'] ) ? $field['show_if'] : null );
		$show_if = CheckFiEdit_Conditions::merge( $group['show_if'], $show_if );

		$validate = isset( $field['validate'] ) ? $field['validate'] : array();
		$validate = is_array( $validate ) && ! is_callable( $validate ) ? $validate : array( $validate );
		$validate = array_values( array_filter( $validate ) );

		return array(
			'key'             => $key,
			'group'           => $group['id'],
			'section'         => $group['section'],
			'blocks_location' => $group['blocks_location'],
			'type'            => $type,
			'label'           => isset( $field['label'] ) ? (string) $field['label'] : $key,
			'placeholder'     => isset( $field['placeholder'] ) ? (string) $field['placeholder'] : '',
			'description'     => isset( $field['description'] ) ? (string) $field['description'] : '',
			'default'         => isset( $field['default'] ) ? $field['default'] : '',
			'required'        => ! empty( $field['required'] ),
			'options'         => $options,
			'priority'        => isset( $field['priority'] ) ? (int) $field['priority'] : 10,
			'class'           => $class,
			'clear'           => isset( $field['clear'] ) ? (bool) $field['clear'] : in_array( 'form-row-last', $class, true ),
			'maxlength'       => isset( $field['maxlength'] ) ? (int) $field['maxlength'] : 0,
			'minlength'       => isset( $field['minlength'] ) ? (int) $field['minlength'] : 0,
			'pattern'         => isset( $field['pattern'] ) ? (string) $field['pattern'] : '',
			'autocomplete'    => isset( $field['autocomplete'] ) ? (string) $field['autocomplete'] : '',
			'validate'        => $validate,
			'sanitize'        => isset( $field['sanitize'] ) ? $field['sanitize'] : 'text',
			'error_message'   => isset( $field['error_message'] ) ? (string) $field['error_message'] : '',
			'show_if'         => $show_if,
			'classic'         => ! isset( $field['classic'] ) || (bool) $field['classic'],
			'blocks'          => ! isset( $field['blocks'] ) || (bool) $field['blocks'],
			'show_in_admin'   => ! isset( $field['show_in_admin'] ) || (bool) $field['show_in_admin'],
			'show_in_email'   => ! isset( $field['show_in_email'] ) || (bool) $field['show_in_email'],
			'show_in_order'   => ! isset( $field['show_in_order'] ) || (bool) $field['show_in_order'],
		);
	}

	/**
	 * Nombre del input en el checkout clásico.
	 *
	 * @param string $key Clave del campo.
	 * @return string
	 */
	public static function classic_name( $key ) {
		return CHECKFIEDIT_NAMESPACE . '_' . $key;
	}

	/**
	 * Identificador del campo en el checkout en bloques (namespace/nombre).
	 *
	 * @param string $key Clave del campo.
	 * @return string
	 */
	public static function blocks_id( $key ) {
		return CHECKFIEDIT_NAMESPACE . '/' . str_replace( '_', '-', $key );
	}

	/**
	 * Meta key usada al guardar desde el checkout clásico.
	 *
	 * @param string $key Clave del campo.
	 * @return string
	 */
	public static function meta_key( $key ) {
		return '_' . CHECKFIEDIT_NAMESPACE . '_' . $key;
	}

	/**
	 * Etiqueta legible de un valor (resuelve options de select/radio).
	 *
	 * @param array  $field Campo normalizado.
	 * @param string $value Valor guardado.
	 * @return string
	 */
	public static function value_label( array $field, $value ) {
		if ( 'checkbox' === $field['type'] ) {
			return ( '1' === (string) $value || true === $value )
				? __( 'Sí', 'checkfiedit' )
				: __( 'No', 'checkfiedit' );
		}

		if ( ! empty( $field['options'] ) && isset( $field['options'][ (string) $value ] ) ) {
			return $field['options'][ (string) $value ];
		}

		return (string) $value;
	}
}
