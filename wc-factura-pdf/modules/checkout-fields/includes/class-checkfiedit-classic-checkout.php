<?php
/**
 * Integración con el checkout clásico (shortcode [woocommerce_checkout]).
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Pinta, valida y guarda los campos en el checkout clásico.
 */
class CheckFiEdit_Classic_Checkout {

	/**
	 * Tipo interno usado para los títulos de grupo.
	 */
	const HEADING_TYPE = 'checkfiedit_heading';

	/**
	 * Engancha todo.
	 */
	public static function init() {
		add_filter( 'woocommerce_checkout_fields', array( __CLASS__, 'add_fields' ), 20 );
		add_filter( 'woocommerce_form_field', array( __CLASS__, 'render_custom_types' ), 10, 4 );

		foreach ( CheckFiEdit_Registry::HOOK_SECTIONS as $section => $hook ) {
			add_action(
				$hook,
				static function () use ( $section ) {
					CheckFiEdit_Classic_Checkout::render_hook_section( $section );
				},
				20
			);
		}

		add_action( 'woocommerce_after_checkout_validation', array( __CLASS__, 'validate' ), 10, 2 );
		add_action( 'woocommerce_checkout_create_order', array( __CLASS__, 'save' ), 10, 2 );
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue_assets' ) );
	}

	/**
	 * Inyecta los campos en las secciones estándar de WooCommerce.
	 *
	 * @param array $fields Campos del checkout.
	 * @return array
	 */
	public static function add_fields( $fields ) {
		foreach ( CheckFiEdit_Registry::get_groups() as $group ) {
			if ( ! in_array( $group['section'], CheckFiEdit_Registry::STANDARD_SECTIONS, true ) ) {
				continue;
			}

			$section = $group['section'];

			if ( ! isset( $fields[ $section ] ) ) {
				$fields[ $section ] = array();
			}

			if ( '' !== $group['title'] ) {
				$fields[ $section ][ self::heading_name( $group['id'] ) ] = array(
					'type'     => self::HEADING_TYPE,
					'label'    => $group['title'],
					'heading'  => $group['title'],
					'text'     => $group['description'],
					'group'    => $group['id'],
					'required' => false,
					'class'    => array( 'checkfiedit-heading-row', 'form-row-wide' ),
					'priority' => $group['priority'],
				);
			}

			foreach ( $group['fields'] as $field ) {
				if ( ! $field['classic'] ) {
					continue;
				}

				$fields[ $section ][ CheckFiEdit_Registry::classic_name( $field['key'] ) ] = self::to_wc_args( $field, $group );
			}
		}

		return $fields;
	}

	/**
	 * Pinta los grupos asignados a secciones por hook.
	 *
	 * @param string $section Sección.
	 */
	public static function render_hook_section( $section ) {
		$groups = CheckFiEdit_Registry::get_groups_for_section( $section );

		if ( empty( $groups ) ) {
			return;
		}

		$checkout = WC()->checkout();

		foreach ( $groups as $group ) {
			echo '<div class="checkfiedit-group checkfiedit-group--' . esc_attr( $group['id'] ) . '">';

			if ( '' !== $group['title'] ) {
				echo '<h3 class="checkfiedit-group__title">' . esc_html( $group['title'] ) . '</h3>';
			}

			if ( '' !== $group['description'] ) {
				echo '<p class="checkfiedit-group__description">' . esc_html( $group['description'] ) . '</p>';
			}

			foreach ( $group['fields'] as $field ) {
				if ( ! $field['classic'] ) {
					continue;
				}

				$name = CheckFiEdit_Registry::classic_name( $field['key'] );

				woocommerce_form_field(
					$name,
					self::to_wc_args( $field, $group ),
					$checkout->get_value( $name )
				);
			}

			echo '</div>';
		}
	}

	/**
	 * Traduce un campo normalizado a los argumentos de woocommerce_form_field().
	 *
	 * @param array $field Campo normalizado.
	 * @param array $group Grupo normalizado.
	 * @return array
	 */
	protected static function to_wc_args( array $field, array $group ) {
		$conditional = CheckFiEdit_Conditions::has_rules( $field['show_if'] );

		$class = $field['class'];
		$class[] = 'checkfiedit-field';
		$class[] = 'checkfiedit-field--' . $field['key'];

		if ( $conditional ) {
			$class[] = 'checkfiedit-conditional';
			if ( $field['required'] ) {
				// El asterisco y la clase validate-required los pone el JS al
				// mostrarse: así WooCommerce no exige un campo oculto.
				$class[] = 'checkfiedit-conditional-required';
			}
		}

		$args = array(
			'type'              => $field['type'],
			'label'             => $field['label'],
			'placeholder'       => $field['placeholder'],
			'description'       => $field['description'],
			'required'          => $conditional ? false : $field['required'],
			'class'             => $class,
			'priority'          => $group['priority'] + $field['priority'],
			'default'           => $field['default'],
			'clear'             => $field['clear'],
			'custom_attributes' => array(),
			'checkfiedit_key'   => $field['key'],
		);

		if ( ! empty( $field['options'] ) ) {
			$options = $field['options'];

			if ( 'select' === $field['type'] && '' === (string) $field['default'] ) {
				$options = array( '' => $field['placeholder'] ? $field['placeholder'] : __( 'Selecciona una opción', 'checkfiedit' ) ) + $options;
			}

			$args['options'] = $options;
		}

		if ( $field['maxlength'] > 0 ) {
			$args['custom_attributes']['maxlength'] = $field['maxlength'];
		}

		if ( '' !== $field['pattern'] ) {
			$args['custom_attributes']['pattern'] = $field['pattern'];
		}

		if ( '' !== $field['autocomplete'] ) {
			$args['autocomplete'] = $field['autocomplete'];
		}

		// WooCommerce añade sus propias clases de validación en el navegador
		// para estos tipos; la validación real sigue siendo la del servidor.
		$native = array_intersect( array_filter( $field['validate'], 'is_string' ), array( 'email', 'phone', 'postcode', 'state' ) );

		if ( ! empty( $native ) ) {
			$args['validate'] = array_values( $native );
		}

		if ( 'checkbox' === $field['type'] ) {
			unset( $args['placeholder'] );
		}

		/**
		 * Ajusta los argumentos pasados a woocommerce_form_field().
		 *
		 * @param array $args  Argumentos.
		 * @param array $field Campo normalizado.
		 */
		return apply_filters( 'checkfiedit_classic_field_args', $args, $field );
	}

	/**
	 * Corrige la etiqueta de los campos condicionales obligatorios.
	 *
	 * A los condicionales se les pasa required => false para que WooCommerce no
	 * exija en el servidor un campo que puede estar oculto. El efecto colateral
	 * es que WooCommerce les añade «(opcional)» a la etiqueta. Aquí se cambia
	 * ese texto por el asterisco de obligatorio: cuando el campo está oculto no
	 * lo ve nadie, y cuando se muestra la etiqueta ya es la correcta.
	 *
	 * @param string $html HTML generado por WooCommerce.
	 * @param string $key  Clave del campo.
	 * @param array  $args Argumentos.
	 * @return string
	 */
	protected static function fix_conditional_label( $html, $key, $args ) {
		if ( empty( $args['class'] ) || ! in_array( 'checkfiedit-conditional-required', (array) $args['class'], true ) ) {
			return $html;
		}

		$optional = '<span class="optional">(' . esc_html__( 'optional', 'woocommerce' ) . ')</span>';
		$required = '<abbr class="required" title="' . esc_attr__( 'obligatorio', 'checkfiedit' ) . '">*</abbr>';

		if ( false !== strpos( $html, $optional ) ) {
			return str_replace( $optional, $required, $html );
		}

		// Si el tema o la traducción cambian ese marcado, se quita por patrón.
		$stripped = preg_replace( '#<span class="optional">.*?</span>#s', $required, $html, 1 );

		return null === $stripped ? $html : $stripped;
	}

	/**
	 * Pinta los títulos de grupo y ajusta las etiquetas condicionales.
	 *
	 * @param string $html  HTML generado por WooCommerce.
	 * @param string $key   Clave del campo.
	 * @param array  $args  Argumentos.
	 * @param mixed  $value Valor.
	 * @return string
	 */
	public static function render_custom_types( $html, $key, $args, $value ) {
		if ( ! isset( $args['type'] ) || self::HEADING_TYPE !== $args['type'] ) {
			return self::fix_conditional_label( $html, $key, $args );
		}

		// form-row + data-priority: el JS de direcciones de WooCommerce reordena
		// las filas por prioridad, y sin esto el título saltaría al inicio.
		$priority = isset( $args['priority'] ) ? (int) $args['priority'] : 0;
		$out      = '<div class="form-row form-row-wide checkfiedit-group-heading" id="' . esc_attr( $key ) . '_field" data-priority="' . esc_attr( $priority ) . '">';

		if ( ! empty( $args['heading'] ) ) {
			$out .= '<h3 class="checkfiedit-group__title">' . esc_html( $args['heading'] ) . '</h3>';
		}

		if ( ! empty( $args['text'] ) ) {
			$out .= '<p class="checkfiedit-group__description">' . esc_html( $args['text'] ) . '</p>';
		}

		return $out . '</div>';
	}

	/**
	 * Lee del POST los valores de todos los campos, ya saneados.
	 *
	 * WooCommerce ya ha verificado el nonce del checkout antes de que se
	 * disparen los hooks donde se usa esto.
	 *
	 * @param array $data Datos publicados que entrega WooCommerce.
	 * @return array Mapa clave_de_campo => valor.
	 */
	public static function collect_values( array $data = array() ) {
		$values = array();

		foreach ( CheckFiEdit_Registry::get_fields() as $key => $field ) {
			if ( ! $field['classic'] ) {
				continue;
			}

			$name = CheckFiEdit_Registry::classic_name( $key );
			$raw  = '';

			if ( array_key_exists( $name, $data ) ) {
				$raw = $data[ $name ];
			} elseif ( isset( $_POST[ $name ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Missing
				$raw = wp_unslash( $_POST[ $name ] ); // phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized
			}

			$values[ $key ] = CheckFiEdit_Validators::sanitize( $raw, $field );
		}

		return $values;
	}

	/**
	 * Valida los campos visibles.
	 *
	 * @param array    $data   Datos publicados.
	 * @param WP_Error $errors Errores acumulados.
	 */
	public static function validate( $data, $errors ) {
		$values = self::collect_values( is_array( $data ) ? $data : array() );

		foreach ( CheckFiEdit_Registry::get_fields() as $key => $field ) {
			if ( ! $field['classic'] ) {
				continue;
			}

			$conditional = CheckFiEdit_Conditions::has_rules( $field['show_if'] );

			if ( $conditional && ! CheckFiEdit_Conditions::is_visible( $field['show_if'], $values ) ) {
				continue;
			}

			$value = $values[ $key ];

			// Los campos no condicionales requeridos ya los valida WooCommerce.
			if ( $conditional && $field['required'] && '' === $value ) {
				$errors->add(
					'checkfiedit_required_' . $key,
					sprintf(
						/* translators: %s: etiqueta del campo. */
						__( '%s es un campo obligatorio.', 'checkfiedit' ),
						'<strong>' . esc_html( $field['label'] ) . '</strong>'
					)
				);
				continue;
			}

			$message = CheckFiEdit_Validators::validate( $value, $field );

			if ( '' !== $message ) {
				$errors->add( 'checkfiedit_invalid_' . $key, esc_html( $message ) );
			}
		}
	}

	/**
	 * Guarda los valores en el pedido (compatible con HPOS).
	 *
	 * @param WC_Order $order Pedido en construcción.
	 * @param array    $data  Datos publicados.
	 */
	public static function save( $order, $data ) {
		$values = self::collect_values( is_array( $data ) ? $data : array() );

		foreach ( CheckFiEdit_Registry::get_fields() as $key => $field ) {
			if ( ! $field['classic'] ) {
				continue;
			}

			$visible = CheckFiEdit_Conditions::is_visible( $field['show_if'], $values );
			$value   = $visible ? $values[ $key ] : '';

			if ( '' === $value ) {
				continue;
			}

			$order->update_meta_data( CheckFiEdit_Registry::meta_key( $key ), $value );
		}

		/**
		 * Se dispara tras guardar los campos en el pedido.
		 *
		 * @param WC_Order $order  Pedido.
		 * @param array    $values Mapa clave => valor.
		 */
		do_action( 'checkfiedit_after_save_order_fields', $order, $values );
	}

	/**
	 * Carga CSS y JS solo en el checkout clásico.
	 */
	public static function enqueue_assets() {
		if ( ! function_exists( 'is_checkout' ) || ! is_checkout() || is_order_received_page() ) {
			return;
		}

		$conditions = array();

		foreach ( CheckFiEdit_Registry::get_fields() as $key => $field ) {
			if ( ! $field['classic'] || ! CheckFiEdit_Conditions::has_rules( $field['show_if'] ) ) {
				continue;
			}

			$conditions[ CheckFiEdit_Registry::classic_name( $key ) ] = self::conditions_for_js( $field['show_if'] );
		}

		$headings = array();

		foreach ( CheckFiEdit_Registry::get_groups() as $group ) {
			if ( ! CheckFiEdit_Conditions::has_rules( $group['show_if'] ) || '' === $group['title'] ) {
				continue;
			}

			$headings[ self::heading_name( $group['id'] ) ] = self::conditions_for_js( $group['show_if'] );
		}

		wp_enqueue_style(
			'checkfiedit',
			CHECKFIEDIT_URL . 'assets/css/checkfiedit.css',
			array(),
			CHECKFIEDIT_VERSION
		);

		wp_enqueue_script(
			'checkfiedit',
			CHECKFIEDIT_URL . 'assets/js/checkfiedit-conditional.js',
			array( 'jquery' ),
			CHECKFIEDIT_VERSION,
			true
		);

		wp_localize_script(
			'checkfiedit',
			'CheckFiEditData',
			array(
				'prefix'     => CHECKFIEDIT_NAMESPACE . '_',
				'conditions' => (object) array_merge( $conditions, $headings ),
			)
		);
	}

	/**
	 * Convierte las condiciones a la forma que espera el JS (nombres de input).
	 *
	 * @param array $conditions Condición normalizada.
	 * @return array
	 */
	protected static function conditions_for_js( array $conditions ) {
		$out = array(
			'relation' => $conditions['relation'],
			'rules'    => array(),
			'groups'   => array(),
		);

		foreach ( $conditions['rules'] as $rule ) {
			$out['rules'][] = array(
				'field'   => CheckFiEdit_Registry::classic_name( $rule['field'] ),
				'compare' => $rule['compare'],
				'value'   => $rule['value'],
			);
		}

		if ( ! empty( $conditions['groups'] ) ) {
			foreach ( $conditions['groups'] as $group_conditions ) {
				$out['groups'][] = self::conditions_for_js( $group_conditions );
			}
		}

		return $out;
	}

	/**
	 * Nombre del pseudo-campo de título de un grupo.
	 *
	 * @param string $group_id Id del grupo.
	 * @return string
	 */
	protected static function heading_name( $group_id ) {
		return CHECKFIEDIT_NAMESPACE . '_heading_' . $group_id;
	}
}
