/**
 * CheckFiEdit - campos condicionales en el checkout clásico.
 *
 * Muestra u oculta los campos según las reglas configuradas en show_if y
 * ajusta la marca de obligatorio. La validación real ocurre en el servidor.
 */
( function ( $ ) {
	'use strict';

	var data = window.CheckFiEditData || {};
	var conditions = data.conditions || {};

	/**
	 * Lee el valor actual de un campo del checkout por su nombre.
	 *
	 * @param {string} name Nombre del input.
	 * @return {string} Valor normalizado.
	 */
	function getValue( name ) {
		var $inputs = $( '[name="' + name + '"], [name="' + name + '[]"]' );

		if ( ! $inputs.length ) {
			return '';
		}

		var type = ( $inputs.attr( 'type' ) || '' ).toLowerCase();

		if ( 'checkbox' === type ) {
			return $inputs.filter( ':checked' ).length ? '1' : '';
		}

		if ( 'radio' === type ) {
			var $checked = $inputs.filter( ':checked' );
			return $checked.length ? String( $checked.val() ) : '';
		}

		var value = $inputs.first().val();

		return null === value || undefined === value ? '' : String( value );
	}

	/**
	 * Evalúa una regla suelta.
	 *
	 * @param {Object} rule Regla.
	 * @return {boolean} Resultado.
	 */
	function matchRule( rule ) {
		var current = getValue( rule.field );
		var value = rule.value;

		switch ( rule.compare ) {
			case '!=':
				return current !== String( value );
			case 'in':
				return -1 !== ( value || [] ).map( String ).indexOf( current );
			case 'not_in':
				return -1 === ( value || [] ).map( String ).indexOf( current );
			case 'empty':
				return '' === current || '0' === current;
			case 'not_empty':
				return '' !== current && '0' !== current;
			case 'contains':
				return '' !== String( value ) && -1 !== current.indexOf( String( value ) );
			default:
				return current === String( value );
		}
	}

	/**
	 * Evalúa un conjunto de condiciones.
	 *
	 * @param {Object} condition Condiciones normalizadas.
	 * @return {boolean} True si el campo debe verse.
	 */
	function isVisible( condition ) {
		var rules = condition.rules || [];
		var visible;

		if ( ! rules.length ) {
			visible = true;
		} else if ( 'OR' === condition.relation ) {
			visible = rules.some( matchRule );
		} else {
			visible = rules.every( matchRule );
		}

		( condition.groups || [] ).forEach( function ( group ) {
			visible = visible && isVisible( group );
		} );

		return visible;
	}

	/**
	 * Aplica el estado visible/oculto a un campo.
	 *
	 * @param {string}  name    Nombre del input.
	 * @param {boolean} visible Si debe verse.
	 */
	function apply( name, visible ) {
		var $row = $( '#' + name + '_field' );

		if ( ! $row.length ) {
			return;
		}

		$row.toggleClass( 'checkfiedit-hidden', ! visible );

		var $inputs = $row.find( 'input, select, textarea' );

		// Un campo oculto no debe bloquear el envío del formulario.
		$inputs.prop( 'disabled', ! visible );

		if ( ! $row.hasClass( 'checkfiedit-conditional-required' ) ) {
			return;
		}

		// La etiqueta ya viene con el asterisco desde el servidor; aquí solo se
		// activa la validación del navegador cuando el campo está a la vista.
		$row.toggleClass( 'validate-required', visible );
		$inputs.attr( 'aria-required', visible ? 'true' : 'false' );
	}

	/**
	 * Recalcula todos los campos condicionales.
	 */
	function refresh() {
		Object.keys( conditions ).forEach( function ( name ) {
			apply( name, isVisible( conditions[ name ] ) );
		} );
	}

	/**
	 * Nombres de los campos que controlan alguna condición.
	 *
	 * @return {Array} Lista de nombres.
	 */
	function controllers() {
		var names = [];

		function collect( condition ) {
			( condition.rules || [] ).forEach( function ( rule ) {
				if ( -1 === names.indexOf( rule.field ) ) {
					names.push( rule.field );
				}
			} );
			( condition.groups || [] ).forEach( collect );
		}

		Object.keys( conditions ).forEach( function ( name ) {
			collect( conditions[ name ] );
		} );

		return names;
	}

	$( function () {
		if ( ! Object.keys( conditions ).length ) {
			return;
		}

		var selector = controllers()
			.map( function ( name ) {
				return '[name="' + name + '"]';
			} )
			.join( ', ' );

		if ( selector ) {
			$( document.body ).on( 'change input', selector, refresh );
		}

		// El checkout se repinta al cambiar envío, cupones o método de pago.
		$( document.body ).on( 'updated_checkout country_to_state_changed', refresh );

		refresh();
	} );
} )( jQuery );
