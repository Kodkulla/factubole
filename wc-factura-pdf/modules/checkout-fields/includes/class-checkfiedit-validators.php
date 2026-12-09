<?php
/**
 * Saneado y validación de valores.
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Validadores y sanitizadores reutilizables.
 */
class CheckFiEdit_Validators {

	/**
	 * Sanea un valor según la definición del campo.
	 *
	 * @param mixed $value Valor crudo.
	 * @param array $field Campo normalizado.
	 * @return string
	 */
	public static function sanitize( $value, array $field ) {
		if ( 'checkbox' === $field['type'] ) {
			return ( '1' === (string) $value || 'yes' === $value || true === $value ) ? '1' : '';
		}

		if ( is_array( $value ) ) {
			$value = reset( $value );
		}

		$value = is_scalar( $value ) ? (string) $value : '';
		$rule  = $field['sanitize'];

		if ( is_callable( $rule ) && ! is_string( $rule ) ) {
			return (string) call_user_func( $rule, $value, $field );
		}

		switch ( $rule ) {
			case 'rut':
				$value = self::format_rut( $value );
				break;
			case 'email':
				$value = sanitize_email( $value );
				break;
			case 'textarea':
				$value = sanitize_textarea_field( $value );
				break;
			case 'digits':
				$value = preg_replace( '/\D/', '', $value );
				break;
			case 'url':
				$value = esc_url_raw( $value );
				break;
			case 'text':
			default:
				$value = sanitize_text_field( $value );
				break;
		}

		if ( $field['maxlength'] > 0 ) {
			$value = function_exists( 'mb_substr' ) ? mb_substr( $value, 0, $field['maxlength'] ) : substr( $value, 0, $field['maxlength'] );
		}

		/**
		 * Permite ajustar el valor saneado de cualquier campo.
		 *
		 * @param string $value Valor saneado.
		 * @param array  $field Campo normalizado.
		 */
		return apply_filters( 'checkfiedit_sanitize_value', $value, $field );
	}

	/**
	 * Valida el formato de un valor no vacío.
	 *
	 * @param mixed $value Valor ya saneado.
	 * @param array $field Campo normalizado.
	 * @return string Mensaje de error, o cadena vacía si es válido.
	 */
	public static function validate( $value, array $field ) {
		$value = is_scalar( $value ) ? (string) $value : '';

		if ( '' === $value ) {
			return '';
		}

		$label = $field['label'];
		$error = '';

		if ( $field['minlength'] > 0 && strlen( $value ) < $field['minlength'] ) {
			/* translators: 1: etiqueta del campo, 2: número de caracteres. */
			$error = sprintf( __( '%1$s debe tener al menos %2$d caracteres.', 'checkfiedit' ), $label, $field['minlength'] );
		}

		if ( '' === $error && '' !== $field['pattern'] && ! preg_match( '/^(?:' . str_replace( '/', '\/', $field['pattern'] ) . ')$/u', $value ) ) {
			/* translators: %s: etiqueta del campo. */
			$error = sprintf( __( 'El formato de %s no es válido.', 'checkfiedit' ), $label );
		}

		if ( '' === $error && ! empty( $field['options'] ) && in_array( $field['type'], array( 'select', 'radio' ), true ) && ! isset( $field['options'][ $value ] ) ) {
			/* translators: %s: etiqueta del campo. */
			$error = sprintf( __( 'Selecciona una opción válida en %s.', 'checkfiedit' ), $label );
		}

		if ( '' === $error ) {
			foreach ( $field['validate'] as $rule ) {
				$error = self::run_rule( $rule, $value, $field );
				if ( '' !== $error ) {
					break;
				}
			}
		}

		if ( '' !== $error && '' !== $field['error_message'] ) {
			$error = $field['error_message'];
		}

		/**
		 * Permite añadir validación propia a cualquier campo.
		 *
		 * @param string $error Mensaje de error actual ('' si es válido).
		 * @param string $value Valor saneado.
		 * @param array  $field Campo normalizado.
		 */
		return apply_filters( 'checkfiedit_validate_value', $error, $value, $field );
	}

	/**
	 * Ejecuta una regla de validación concreta.
	 *
	 * @param mixed  $rule  Nombre de regla o callable.
	 * @param string $value Valor.
	 * @param array  $field Campo normalizado.
	 * @return string
	 */
	protected static function run_rule( $rule, $value, array $field ) {
		$label = $field['label'];

		if ( is_callable( $rule ) && ! ( is_string( $rule ) && in_array( $rule, array( 'rut', 'email', 'phone', 'number', 'url' ), true ) ) ) {
			$result = call_user_func( $rule, $value, $field );

			if ( is_wp_error( $result ) ) {
				return $result->get_error_message();
			}

			if ( is_string( $result ) && '' !== $result ) {
				return $result;
			}

			if ( false === $result ) {
				/* translators: %s: etiqueta del campo. */
				return sprintf( __( 'El valor de %s no es válido.', 'checkfiedit' ), $label );
			}

			return '';
		}

		switch ( $rule ) {
			case 'rut':
				if ( ! self::is_valid_rut( $value ) ) {
					/* translators: %s: etiqueta del campo. */
					return sprintf( __( '%s no es un RUT válido. Revisa el dígito verificador.', 'checkfiedit' ), $label );
				}
				break;

			case 'email':
				if ( ! is_email( $value ) ) {
					/* translators: %s: etiqueta del campo. */
					return sprintf( __( '%s debe ser un email válido.', 'checkfiedit' ), $label );
				}
				break;

			case 'phone':
				if ( ! preg_match( '/^[\d\s\+\-\(\)\.]{6,20}$/', $value ) ) {
					/* translators: %s: etiqueta del campo. */
					return sprintf( __( '%s debe ser un teléfono válido.', 'checkfiedit' ), $label );
				}
				break;

			case 'number':
				if ( ! is_numeric( $value ) ) {
					/* translators: %s: etiqueta del campo. */
					return sprintf( __( '%s debe ser un número.', 'checkfiedit' ), $label );
				}
				break;

			case 'url':
				if ( ! filter_var( $value, FILTER_VALIDATE_URL ) ) {
					/* translators: %s: etiqueta del campo. */
					return sprintf( __( '%s debe ser una URL válida.', 'checkfiedit' ), $label );
				}
				break;
		}

		return '';
	}

	/**
	 * Deja el RUT en dígitos + dígito verificador, en mayúscula.
	 *
	 * @param string $rut RUT crudo.
	 * @return string Ej.: 761234567
	 */
	public static function clean_rut( $rut ) {
		return strtoupper( preg_replace( '/[^0-9kK]/', '', (string) $rut ) );
	}

	/**
	 * Devuelve el RUT en formato 76123456-7.
	 *
	 * @param string $rut RUT crudo.
	 * @return string
	 */
	public static function format_rut( $rut ) {
		$clean = self::clean_rut( $rut );

		if ( strlen( $clean ) < 2 ) {
			return $clean;
		}

		return substr( $clean, 0, -1 ) . '-' . substr( $clean, -1 );
	}

	/**
	 * Valida un RUT chileno con el algoritmo módulo 11.
	 *
	 * Acepta cualquier formato de entrada (12.345.678-5, 12345678-5, 123456785).
	 *
	 * @param string $rut RUT en cualquier formato.
	 * @return bool
	 */
	public static function is_valid_rut( $rut ) {
		$clean = self::clean_rut( $rut );

		$dv     = substr( $clean, -1 );
		$number = substr( $clean, 0, -1 );

		// El módulo 11 valida también números de una cifra, pero un RUT real
		// tiene entre 7 y 8 dígitos de cuerpo.
		if ( strlen( $number ) < 7 || strlen( $number ) > 9 ) {
			return false;
		}

		if ( ! ctype_digit( $number ) || ! preg_match( '/^[0-9K]$/', $dv ) ) {
			return false;
		}

		$sum        = 0;
		$multiplier = 2;

		for ( $i = strlen( $number ) - 1; $i >= 0; $i-- ) {
			$sum       += (int) $number[ $i ] * $multiplier;
			$multiplier = ( 7 === $multiplier ) ? 2 : $multiplier + 1;
		}

		$remainder = 11 - ( $sum % 11 );

		if ( 11 === $remainder ) {
			$expected = '0';
		} elseif ( 10 === $remainder ) {
			$expected = 'K';
		} else {
			$expected = (string) $remainder;
		}

		return $expected === $dv;
	}
}
