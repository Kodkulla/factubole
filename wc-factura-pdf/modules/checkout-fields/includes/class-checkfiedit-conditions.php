<?php
/**
 * Motor de condiciones (show_if).
 *
 * Se usa en tres sitios:
 *  - Servidor, checkout clásico: decide si un campo se valida y se guarda.
 *  - Cliente, checkout clásico: se envía a JS para mostrar/ocultar.
 *  - Checkout en bloques: se traduce a JSON Schema para 'hidden' y 'required'.
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Normaliza y evalúa condiciones de visibilidad.
 */
class CheckFiEdit_Conditions {

	/**
	 * Operadores admitidos.
	 *
	 * @var string[]
	 */
	const COMPARISONS = array( '=', '!=', 'in', 'not_in', 'empty', 'not_empty', 'contains' );

	/**
	 * Convierte cualquier forma admitida en ['relation' => 'AND', 'rules' => [...]].
	 *
	 * @param mixed $raw Condición cruda.
	 * @return array
	 */
	public static function normalize( $raw ) {
		$empty = array(
			'relation' => 'AND',
			'rules'    => array(),
		);

		if ( empty( $raw ) || ! is_array( $raw ) ) {
			return $empty;
		}

		// Forma corta: ['field' => 'x', 'value' => 'y'].
		if ( isset( $raw['field'] ) ) {
			$raw = array( 'rules' => array( $raw ) );
		}

		// Lista simple de reglas: [ ['field'=>...], ['field'=>...] ].
		if ( ! isset( $raw['rules'] ) && isset( $raw[0] ) ) {
			$relation = isset( $raw['relation'] ) ? $raw['relation'] : 'AND';
			$raw      = array(
				'relation' => $relation,
				'rules'    => array_values(
					array_filter(
						$raw,
						static function ( $item ) {
							return is_array( $item ) && isset( $item['field'] );
						}
					)
				),
			);
		}

		if ( empty( $raw['rules'] ) || ! is_array( $raw['rules'] ) ) {
			return $empty;
		}

		$rules = array();

		foreach ( $raw['rules'] as $rule ) {
			if ( ! is_array( $rule ) || empty( $rule['field'] ) ) {
				continue;
			}

			$compare = isset( $rule['compare'] ) ? (string) $rule['compare'] : '=';
			if ( ! in_array( $compare, self::COMPARISONS, true ) ) {
				$compare = '=';
			}

			$value = isset( $rule['value'] ) ? $rule['value'] : '';

			// 'in'/'not_in' siempre trabajan con arrays; el resto con escalares.
			if ( in_array( $compare, array( 'in', 'not_in' ), true ) ) {
				$value = array_map( 'strval', (array) $value );
			} elseif ( is_array( $value ) ) {
				// Azúcar sintáctico: 'value' => ['a','b'] con '=' equivale a 'in'.
				$compare = ( '!=' === $compare ) ? 'not_in' : 'in';
				$value   = array_map( 'strval', $value );
			} else {
				$value = self::scalar_to_string( $value );
			}

			$rules[] = array(
				'field'   => sanitize_key( $rule['field'] ),
				'compare' => $compare,
				'value'   => $value,
			);
		}

		if ( empty( $rules ) ) {
			return $empty;
		}

		$relation = isset( $raw['relation'] ) && 'OR' === strtoupper( (string) $raw['relation'] ) ? 'OR' : 'AND';

		return array(
			'relation' => $relation,
			'rules'    => $rules,
		);
	}

	/**
	 * Combina dos condiciones normalizadas con AND.
	 *
	 * Se usa para heredar la condición del grupo en cada uno de sus campos.
	 *
	 * @param array $outer Condición del grupo.
	 * @param array $inner Condición del campo.
	 * @return array
	 */
	public static function merge( array $outer, array $inner ) {
		if ( empty( $outer['rules'] ) ) {
			return $inner;
		}

		if ( empty( $inner['rules'] ) ) {
			return $outer;
		}

		// Con relaciones distintas no se puede aplanar sin cambiar la semántica,
		// así que la del grupo se aplica en JS/servidor como bloque aparte.
		if ( $outer['relation'] === $inner['relation'] && 'AND' === $inner['relation'] ) {
			return array(
				'relation' => 'AND',
				'rules'    => array_merge( $outer['rules'], $inner['rules'] ),
			);
		}

		return array(
			'relation' => 'AND',
			'rules'    => $inner['rules'],
			'groups'   => array( $outer ),
		);
	}

	/**
	 * ¿Tiene condiciones?
	 *
	 * @param array $conditions Condición normalizada.
	 * @return bool
	 */
	public static function has_rules( array $conditions ) {
		return ! empty( $conditions['rules'] ) || ! empty( $conditions['groups'] );
	}

	/**
	 * Evalúa las condiciones contra un mapa de valores.
	 *
	 * @param array $conditions Condición normalizada.
	 * @param array $values     Mapa clave_de_campo => valor.
	 * @return bool True si el campo debe mostrarse.
	 */
	public static function is_visible( array $conditions, array $values ) {
		if ( ! self::has_rules( $conditions ) ) {
			return true;
		}

		$results = array();

		foreach ( $conditions['rules'] as $rule ) {
			$current   = isset( $values[ $rule['field'] ] ) ? $values[ $rule['field'] ] : '';
			$results[] = self::match_rule( $rule, $current );
		}

		$visible = 'OR' === $conditions['relation'] ? in_array( true, $results, true ) : ! in_array( false, $results, true );

		if ( ! empty( $conditions['groups'] ) ) {
			foreach ( $conditions['groups'] as $group_conditions ) {
				$visible = $visible && self::is_visible( $group_conditions, $values );
			}
		}

		return $visible;
	}

	/**
	 * Evalúa una regla suelta.
	 *
	 * @param array $rule    Regla normalizada.
	 * @param mixed $current Valor actual del campo controlador.
	 * @return bool
	 */
	protected static function match_rule( array $rule, $current ) {
		$current = is_array( $current ) ? array_map( 'strval', $current ) : self::scalar_to_string( $current );

		switch ( $rule['compare'] ) {
			case '!=':
				return $current !== $rule['value'];
			case 'in':
				return in_array( $current, (array) $rule['value'], true );
			case 'not_in':
				return ! in_array( $current, (array) $rule['value'], true );
			case 'empty':
				return '' === $current || '0' === $current;
			case 'not_empty':
				return '' !== $current && '0' !== $current;
			case 'contains':
				return '' !== (string) $rule['value'] && false !== strpos( $current, (string) $rule['value'] );
			case '=':
			default:
				return $current === $rule['value'];
		}
	}

	/**
	 * Convierte booleanos y números a la representación usada en los formularios.
	 *
	 * @param mixed $value Valor.
	 * @return string
	 */
	public static function scalar_to_string( $value ) {
		if ( is_bool( $value ) ) {
			return $value ? '1' : '';
		}

		if ( null === $value ) {
			return '';
		}

		return (string) $value;
	}

	/**
	 * Aplana las condiciones (incluidas las heredadas del grupo) en una sola lista.
	 *
	 * Solo es exacto cuando todo es AND; se usa para el checkout en bloques,
	 * donde las condiciones anidadas con relaciones mixtas no se traducen.
	 *
	 * @param array $conditions Condición normalizada.
	 * @return array
	 */
	public static function flatten( array $conditions ) {
		$flat = array(
			'relation' => $conditions['relation'],
			'rules'    => isset( $conditions['rules'] ) ? $conditions['rules'] : array(),
		);

		if ( ! empty( $conditions['groups'] ) && 'AND' === $flat['relation'] ) {
			foreach ( $conditions['groups'] as $group_conditions ) {
				if ( 'AND' === $group_conditions['relation'] ) {
					$flat['rules'] = array_merge( $flat['rules'], $group_conditions['rules'] );
				}
			}
		}

		return $flat;
	}

	/**
	 * Construye el JSON Schema que hace visible el campo (para 'required').
	 *
	 * @param array $conditions Condición normalizada.
	 * @return array|null
	 */
	public static function to_visible_schema( array $conditions ) {
		$flat = self::flatten( $conditions );

		if ( empty( $flat['rules'] ) ) {
			return null;
		}

		$schemas = array();

		foreach ( $flat['rules'] as $rule ) {
			$constraint = self::positive_constraint( $rule );
			if ( null === $constraint ) {
				continue;
			}
			// Exigimos que la propiedad exista: si falta, el campo no es requerido.
			$schemas[] = self::wrap_property( $rule['field'], $constraint, true );
		}

		if ( empty( $schemas ) ) {
			return null;
		}

		if ( 1 === count( $schemas ) ) {
			return $schemas[0];
		}

		return 'OR' === $flat['relation']
			? array( 'anyOf' => $schemas )
			: array( 'allOf' => $schemas );
	}

	/**
	 * Construye el JSON Schema que oculta el campo (para 'hidden').
	 *
	 * Es la negación de to_visible_schema(), pero expresada con restricciones
	 * negadas dentro de cada propiedad: así, cuando el campo controlador aún no
	 * tiene valor, el esquema encaja y el campo arranca oculto.
	 *
	 * @param array $conditions Condición normalizada.
	 * @return array|null
	 */
	public static function to_hidden_schema( array $conditions ) {
		$flat = self::flatten( $conditions );

		if ( empty( $flat['rules'] ) ) {
			return null;
		}

		$schemas = array();

		foreach ( $flat['rules'] as $rule ) {
			$constraint = self::negative_constraint( $rule );
			if ( null === $constraint ) {
				continue;
			}
			$schemas[] = self::wrap_property( $rule['field'], $constraint, false );
		}

		if ( empty( $schemas ) ) {
			return null;
		}

		if ( 1 === count( $schemas ) ) {
			return $schemas[0];
		}

		// Visible con AND  -> oculto si falla cualquiera (anyOf).
		// Visible con OR   -> oculto si fallan todas (allOf).
		return 'OR' === $flat['relation']
			? array( 'allOf' => $schemas )
			: array( 'anyOf' => $schemas );
	}

	/**
	 * Restricción JSON Schema que se cumple cuando la regla es verdadera.
	 *
	 * @param array $rule Regla normalizada.
	 * @return array|null
	 */
	protected static function positive_constraint( array $rule ) {
		switch ( $rule['compare'] ) {
			case '=':
				return array( 'const' => $rule['value'] );
			case '!=':
				return array( 'not' => array( 'const' => $rule['value'] ) );
			case 'in':
				return array( 'enum' => array_values( (array) $rule['value'] ) );
			case 'not_in':
				return array( 'not' => array( 'enum' => array_values( (array) $rule['value'] ) ) );
			case 'empty':
				return array( 'enum' => array( '', false, '0' ) );
			case 'not_empty':
				return array( 'not' => array( 'enum' => array( '', false, '0' ) ) );
			case 'contains':
				return array( 'pattern' => preg_quote( (string) $rule['value'], '' ) );
			default:
				return null;
		}
	}

	/**
	 * Restricción JSON Schema que se cumple cuando la regla es falsa.
	 *
	 * @param array $rule Regla normalizada.
	 * @return array|null
	 */
	protected static function negative_constraint( array $rule ) {
		switch ( $rule['compare'] ) {
			case '=':
				return array( 'not' => array( 'const' => $rule['value'] ) );
			case '!=':
				return array( 'const' => $rule['value'] );
			case 'in':
				return array( 'not' => array( 'enum' => array_values( (array) $rule['value'] ) ) );
			case 'not_in':
				return array( 'enum' => array_values( (array) $rule['value'] ) );
			case 'empty':
				return array( 'not' => array( 'enum' => array( '', false, '0' ) ) );
			case 'not_empty':
				return array( 'enum' => array( '', false, '0' ) );
			case 'contains':
				return array( 'not' => array( 'pattern' => preg_quote( (string) $rule['value'], '' ) ) );
			default:
				return null;
		}
	}

	/**
	 * Envuelve una restricción en la ruta del documento del checkout en bloques.
	 *
	 * Ruta usada: checkout.additional_fields.<namespace/campo>
	 *
	 * @param string $field_key  Clave del campo controlador.
	 * @param array  $constraint Restricción sobre el valor.
	 * @param bool   $require    Añadir 'required' en cada nivel.
	 * @return array
	 */
	protected static function wrap_property( $field_key, array $constraint, $require ) {
		$property = CheckFiEdit_Registry::blocks_id( $field_key );

		$additional_fields = array(
			'type'       => 'object',
			'properties' => array( $property => $constraint ),
		);

		$checkout = array(
			'type'       => 'object',
			'properties' => array( 'additional_fields' => $additional_fields ),
		);

		$root = array(
			'type'       => 'object',
			'properties' => array( 'checkout' => $checkout ),
		);

		if ( $require ) {
			$root['properties']['checkout']['properties']['additional_fields']['required'] = array( $property );
			$root['properties']['checkout']['required']                                    = array( 'additional_fields' );
			$root['required']                                                              = array( 'checkout' );
		}

		return $root;
	}
}
