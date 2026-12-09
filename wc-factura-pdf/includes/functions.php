<?php
/**
 * Funciones auxiliares.
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Lee una opción del plugin.
 *
 * @param string $key     Clave sin prefijo.
 * @param mixed  $default Valor por defecto.
 * @return mixed
 */
function wcfp_opt( $key, $default = '' ) {
	return get_option( 'wc_factura_pdf_' . $key, $default );
}

/**
 * Guarda una opción del plugin.
 *
 * @param string $key   Clave sin prefijo.
 * @param mixed  $value Valor.
 */
function wcfp_set_opt( $key, $value ) {
	update_option( 'wc_factura_pdf_' . $key, $value );
}

/**
 * Nombre de la tabla de documentos.
 *
 * @return string
 */
function wcfp_table() {
	global $wpdb;
	return $wpdb->prefix . 'wc_facturas_pdf';
}

/**
 * Color de la empresa.
 *
 * @return string
 */
function wcfp_color() {
	$c = sanitize_hex_color( (string) wcfp_opt( 'color', '#00A651' ) );
	return $c ? $c : '#00A651';
}

/**
 * Tipos de documento soportados.
 *
 * @return array<string,array{label:string,plural:string,short:string,dte:int}>
 */
function wcfp_types() {
	$types = array(
		'factura'      => array(
			'label'  => 'Factura',
			'plural' => 'Facturas',
			'short'  => 'Factura',
			'dte'    => (int) wcfp_opt( 'dte_factura', 33 ),
		),
		'boleta'       => array(
			'label'  => 'Boleta',
			'plural' => 'Boletas',
			'short'  => 'Boleta',
			'dte'    => (int) wcfp_opt( 'dte_boleta', 39 ),
		),
		'nota_credito' => array(
			'label'  => 'Nota de crédito',
			'plural' => 'Notas de crédito',
			'short'  => 'NC',
			'dte'    => (int) wcfp_opt( 'dte_nota_credito', 61 ),
		),
	);
	return apply_filters( 'wcfp_document_types', $types );
}

/**
 * ¿Es un tipo válido?
 *
 * @param string $tipo Tipo.
 * @return bool
 */
function wcfp_is_type( $tipo ) {
	return is_string( $tipo ) && array_key_exists( $tipo, wcfp_types() );
}

/**
 * Tipo por defecto (ajustes).
 *
 * @return string
 */
function wcfp_tipo() {
	$t = (string) wcfp_opt( 'tipo_documento', 'factura' );
	return in_array( $t, array( 'factura', 'boleta' ), true ) ? $t : 'factura';
}

/**
 * Etiqueta legible de un tipo.
 *
 * @param string $tipo Tipo (vacío = por defecto).
 * @return string
 */
function wcfp_label( $tipo = '' ) {
	if ( '' === $tipo ) {
		$tipo = wcfp_tipo();
	}
	$types = wcfp_types();
	return isset( $types[ $tipo ] ) ? $types[ $tipo ]['label'] : ucfirst( str_replace( '_', ' ', $tipo ) );
}

/**
 * Etiqueta corta (para insignias).
 *
 * @param string $tipo Tipo.
 * @return string
 */
function wcfp_short_label( $tipo ) {
	$types = wcfp_types();
	return isset( $types[ $tipo ] ) ? $types[ $tipo ]['short'] : ucfirst( $tipo );
}

/**
 * Tipo interno a partir de un código DTE del SII (33, 39, 61...).
 *
 * @param int|string $code Código.
 * @return string Tipo o cadena vacía.
 */
function wcfp_type_from_dte( $code ) {
	$code = (int) $code;
	foreach ( wcfp_types() as $key => $t ) {
		if ( (int) $t['dte'] === $code ) {
			return $key;
		}
	}
	// Equivalencias habituales: exentas.
	$map = array(
		33 => 'factura',
		34 => 'factura',
		39 => 'boleta',
		41 => 'boleta',
		61 => 'nota_credito',
	);
	return isset( $map[ $code ] ) ? $map[ $code ] : '';
}

/**
 * Normaliza un tipo que viene de fuera (texto libre o código DTE).
 *
 * @param mixed $raw Valor.
 * @return string Tipo o cadena vacía.
 */
function wcfp_normalize_type( $raw ) {
	if ( is_numeric( $raw ) ) {
		return wcfp_type_from_dte( $raw );
	}
	$raw = strtolower( remove_accents( trim( (string) $raw ) ) );
	$raw = str_replace( array( '-', ' ' ), '_', $raw );
	if ( wcfp_is_type( $raw ) ) {
		return $raw;
	}
	if ( false !== strpos( $raw, 'credito' ) || 'nc' === $raw ) {
		return 'nota_credito';
	}
	if ( false !== strpos( $raw, 'boleta' ) ) {
		return 'boleta';
	}
	if ( false !== strpos( $raw, 'factura' ) ) {
		return 'factura';
	}
	return '';
}

/**
 * Reemplaza tokens en plantillas.
 *
 * @param string   $tpl   Plantilla.
 * @param WC_Order $order Pedido.
 * @param string   $tipo  Tipo del documento.
 * @param string   $folio Folio (opcional).
 * @return string
 */
function wcfp_parse( $tpl, $order, $tipo, $folio = '' ) {
	$created = $order->get_date_created();
	return str_replace(
		array( '{shop}', '{tipo}', '{numero}', '{nombre}', '{fecha}', '{folio}' ),
		array(
			get_bloginfo( 'name' ),
			wcfp_label( $tipo ),
			$order->get_order_number(),
			trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() ),
			$created ? $created->date_i18n( 'd/m/Y' ) : '',
			(string) $folio,
		),
		(string) $tpl
	);
}

/**
 * Tamaño legible.
 *
 * @param int|string $bytes Bytes.
 * @return string
 */
function wc_factura_pdf_format_bytes( $bytes ) {
	$b = (int) $bytes;
	if ( $b >= 1048576 ) {
		return round( $b / 1048576, 2 ) . ' MB';
	}
	if ( $b >= 1024 ) {
		return round( $b / 1024, 1 ) . ' KB';
	}
	return $b . ' B';
}

/**
 * ID de pantalla de edición de pedido (HPOS o clásico).
 *
 * @return string
 */
function wc_factura_pdf_screen_id() {
	return function_exists( 'wc_get_page_screen_id' ) ? wc_get_page_screen_id( 'shop-order' ) : 'shop_order';
}

/**
 * URL de edición de un pedido.
 *
 * @param int $order_id ID.
 * @return string
 */
function wcfp_order_edit_url( $order_id ) {
	$order = wc_get_order( $order_id );
	if ( $order && method_exists( $order, 'get_edit_order_url' ) ) {
		return $order->get_edit_order_url();
	}
	return admin_url( 'post.php?post=' . absint( $order_id ) . '&action=edit' );
}

/**
 * Busca un pedido por ID o número de pedido (compatible con plugins de
 * numeración secuencial que guardan _order_number).
 *
 * @param mixed $ref Referencia ("1234", "#1234", 1234).
 * @return WC_Order|null
 */
function wcfp_find_order( $ref ) {
	$ref = trim( (string) $ref );
	$ref = ltrim( $ref, '#' );
	if ( '' === $ref ) {
		return null;
	}

	$found = apply_filters( 'wcfp_find_order', null, $ref );
	if ( $found instanceof WC_Order ) {
		return $found;
	}

	foreach ( array( '_order_number', '_order_number_formatted', '_alg_wc_full_custom_order_number' ) as $meta_key ) {
		$orders = wc_get_orders(
			array(
				'limit'      => 1,
				'meta_key'   => $meta_key, // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value' => $ref, // phpcs:ignore WordPress.DB.SlowDBQuery
				'type'       => 'shop_order',
			)
		);
		if ( ! empty( $orders ) ) {
			return $orders[0];
		}
	}

	if ( ctype_digit( $ref ) ) {
		$order = wc_get_order( (int) $ref );
		if ( $order instanceof WC_Order && 'shop_order_refund' !== $order->get_type() ) {
			return $order;
		}
	}
	return null;
}

/**
 * Limpia un RUT: solo dígitos y K.
 *
 * @param string $rut RUT.
 * @return string
 */
function wcfp_rut_clean( $rut ) {
	return strtoupper( preg_replace( '/[^0-9kK]/', '', (string) $rut ) );
}

/**
 * Formatea un RUT como 76123456-0.
 *
 * @param string $rut RUT.
 * @return string
 */
function wcfp_rut_format( $rut ) {
	$c = wcfp_rut_clean( $rut );
	return strlen( $c ) < 2 ? $c : substr( $c, 0, -1 ) . '-' . substr( $c, -1 );
}

/**
 * Valida un RUT chileno (módulo 11).
 *
 * @param string $rut RUT.
 * @return bool
 */
function wcfp_rut_valid( $rut ) {
	$c   = wcfp_rut_clean( $rut );
	$num = substr( $c, 0, -1 );
	$dv  = substr( $c, -1 );
	if ( strlen( $num ) < 7 || strlen( $num ) > 9 || ! ctype_digit( $num ) ) {
		return false;
	}
	$sum = 0;
	$mul = 2;
	for ( $i = strlen( $num ) - 1; $i >= 0; $i-- ) {
		$sum += (int) $num[ $i ] * $mul;
		$mul  = 7 === $mul ? 2 : $mul + 1;
	}
	$r   = 11 - ( $sum % 11 );
	$exp = 11 === $r ? '0' : ( 10 === $r ? 'K' : (string) $r );
	return $exp === $dv;
}

/**
 * Valor de un campo del checkout (módulo Campos del checkout) o de una meta
 * del pedido con ese nombre.
 *
 * @param WC_Order $order Pedido.
 * @param string   $key   Clave del campo o meta key.
 * @return string
 */
function wcfp_checkout_value( $order, $key ) {
	$key = trim( (string) $key );
	if ( '' === $key || ! $order instanceof WC_Order ) {
		return '';
	}
	if ( function_exists( 'checkfiedit_get_value' ) ) {
		$v = checkfiedit_get_value( $order, $key );
		if ( '' !== $v ) {
			return $v;
		}
	}
	if ( is_callable( array( $order, 'get_' . $key ) ) && 0 === strpos( $key, 'billing_' ) ) {
		$v = (string) call_user_func( array( $order, 'get_' . $key ) );
		if ( '' !== $v ) {
			return $v;
		}
	}
	foreach ( array( $key, '_' . ltrim( $key, '_' ) ) as $meta ) {
		$v = $order->get_meta( $meta, true );
		if ( is_scalar( $v ) && '' !== (string) $v ) {
			return (string) $v;
		}
	}
	return '';
}

/**
 * Corta un texto a N caracteres (no bytes: no rompe tildes ni eñes).
 *
 * @param string $s Texto.
 * @param int    $n Largo máximo.
 * @return string
 */
function wcfp_cut( $s, $n ) {
	$s = trim( (string) $s );
	return function_exists( 'mb_substr' ) ? mb_substr( $s, 0, $n, 'UTF-8' ) : substr( $s, 0, $n );
}
