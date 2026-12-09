<?php
/**
 * API pública del plugin.
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Devuelve el valor de uno de los campos del plugin en un pedido.
 *
 * Busca tanto en las meta del checkout clásico como en las que guarda la API
 * de campos adicionales del checkout en bloques.
 *
 * Ejemplo:
 *   $rut = checkfiedit_get_value( $order, 'empresa_rut' );
 *
 * @param WC_Order|int $order Pedido u ID de pedido.
 * @param string       $key   Clave del campo tal y como está en la configuración.
 * @return string Valor guardado, o cadena vacía.
 */
function checkfiedit_get_value( $order, $key ) {
	$order = is_numeric( $order ) ? wc_get_order( $order ) : $order;

	if ( ! $order instanceof WC_Order ) {
		return '';
	}

	$key = sanitize_key( $key );

	$candidates = array(
		CheckFiEdit_Registry::meta_key( $key ),
		'_wc_other/' . CheckFiEdit_Registry::blocks_id( $key ),
		'_wc_billing/' . CheckFiEdit_Registry::blocks_id( $key ),
		'_wc_shipping/' . CheckFiEdit_Registry::blocks_id( $key ),
	);

	foreach ( $candidates as $meta_key ) {
		$value = $order->get_meta( $meta_key, true );

		if ( '' !== $value && null !== $value ) {
			return is_bool( $value ) ? ( $value ? '1' : '' ) : (string) $value;
		}
	}

	return '';
}

/**
 * Devuelve la etiqueta legible del valor (resuelve las opciones de select/radio).
 *
 * @param WC_Order|int $order Pedido u ID de pedido.
 * @param string       $key   Clave del campo.
 * @return string
 */
function checkfiedit_get_label( $order, $key ) {
	$field = CheckFiEdit_Registry::get_field( sanitize_key( $key ) );
	$value = checkfiedit_get_value( $order, $key );

	if ( ! $field || '' === $value ) {
		return $value;
	}

	return CheckFiEdit_Registry::value_label( $field, $value );
}

/**
 * Devuelve todos los valores guardados de un pedido.
 *
 * @param WC_Order|int $order Pedido u ID de pedido.
 * @return array Mapa clave => valor (solo campos con valor).
 */
function checkfiedit_get_all_values( $order ) {
	$values = array();

	foreach ( array_keys( CheckFiEdit_Registry::get_fields() ) as $key ) {
		$value = checkfiedit_get_value( $order, $key );

		if ( '' !== $value ) {
			$values[ $key ] = $value;
		}
	}

	return $values;
}

/**
 * ¿El pedido pidió factura? Atajo del ejemplo incluido.
 *
 * @param WC_Order|int $order Pedido u ID de pedido.
 * @return bool
 */
function checkfiedit_is_factura( $order ) {
	return 'factura' === checkfiedit_get_value( $order, 'tipo_documento' );
}
