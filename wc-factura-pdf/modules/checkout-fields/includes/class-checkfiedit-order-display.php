<?php
/**
 * Muestra los valores guardados en admin, emails y área de cliente.
 *
 * Los campos enviados desde el checkout en bloques ya los pinta WooCommerce
 * por su cuenta, así que aquí solo se muestran los guardados por el checkout
 * clásico para no duplicar filas.
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Salida de los valores del pedido.
 */
class CheckFiEdit_Order_Display {

	/**
	 * Engancha todo.
	 */
	public static function init() {
		add_action( 'woocommerce_admin_order_data_after_billing_address', array( __CLASS__, 'admin_order' ), 10, 1 );
		add_filter( 'woocommerce_email_order_meta_fields', array( __CLASS__, 'email_fields' ), 10, 3 );
		add_action( 'woocommerce_order_details_after_order_table', array( __CLASS__, 'order_details' ), 10, 1 );
	}

	/**
	 * Devuelve los pares etiqueta => valor guardados en el checkout clásico.
	 *
	 * @param WC_Order $order   Pedido.
	 * @param string   $context admin|email|order.
	 * @return array
	 */
	public static function get_rows( $order, $context = 'admin' ) {
		$rows = array();

		if ( ! $order instanceof WC_Order ) {
			return $rows;
		}

		$flag = 'show_in_' . $context;

		foreach ( CheckFiEdit_Registry::get_fields() as $key => $field ) {
			if ( isset( $field[ $flag ] ) && ! $field[ $flag ] ) {
				continue;
			}

			$value = $order->get_meta( CheckFiEdit_Registry::meta_key( $key ), true );

			if ( '' === $value || null === $value ) {
				continue;
			}

			$rows[ $key ] = array(
				'label' => $field['label'],
				'value' => CheckFiEdit_Registry::value_label( $field, $value ),
			);
		}

		/**
		 * Filtra las filas mostradas para un pedido.
		 *
		 * @param array    $rows    Filas etiqueta/valor.
		 * @param WC_Order $order   Pedido.
		 * @param string   $context Contexto de salida.
		 */
		return apply_filters( 'checkfiedit_order_rows', $rows, $order, $context );
	}

	/**
	 * Ficha del pedido en el escritorio.
	 *
	 * @param WC_Order $order Pedido.
	 */
	public static function admin_order( $order ) {
		$rows = self::get_rows( $order, 'admin' );

		if ( empty( $rows ) ) {
			return;
		}

		echo '<div class="checkfiedit-admin-fields"><h3>' . esc_html__( 'Campos adicionales del checkout', 'checkfiedit' ) . '</h3>';

		foreach ( $rows as $row ) {
			echo '<p><strong>' . esc_html( $row['label'] ) . ':</strong> ' . esc_html( $row['value'] ) . '</p>';
		}

		echo '</div>';
	}

	/**
	 * Filas añadidas a los emails de WooCommerce.
	 *
	 * @param array    $fields      Campos existentes.
	 * @param bool     $sent_to_admin Si el email va al administrador.
	 * @param WC_Order $order       Pedido.
	 * @return array
	 */
	public static function email_fields( $fields, $sent_to_admin, $order ) {
		foreach ( self::get_rows( $order, 'email' ) as $key => $row ) {
			$fields[ 'checkfiedit_' . $key ] = array(
				'label' => $row['label'],
				'value' => $row['value'],
			);
		}

		return $fields;
	}

	/**
	 * Detalle del pedido en "Mi cuenta" y en la página de agradecimiento.
	 *
	 * @param WC_Order $order Pedido.
	 */
	public static function order_details( $order ) {
		$rows = self::get_rows( $order, 'order' );

		if ( empty( $rows ) ) {
			return;
		}

		echo '<section class="checkfiedit-order-fields"><h2>' . esc_html__( 'Datos adicionales', 'checkfiedit' ) . '</h2><table class="woocommerce-table shop_table checkfiedit-order-table"><tbody>';

		foreach ( $rows as $row ) {
			echo '<tr><th>' . esc_html( $row['label'] ) . '</th><td>' . esc_html( $row['value'] ) . '</td></tr>';
		}

		echo '</tbody></table></section>';
	}
}
