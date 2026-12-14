<?php
/**
 * Documentos en la API REST de pedidos de WooCommerce.
 *
 * GET /wp-json/wc/v3/orders (y /orders/{id}) agrega:
 *
 *  - kodkulla_documentos: boletas, facturas y notas de crédito adjuntas al
 *    pedido, con su folio (lo que use cualquier integración: Google Sheets,
 *    ERP, etc.).
 *  - kodkulla_facturacion: lo que pidió el cliente en el checkout (boleta o
 *    factura) y los datos de la empresa.
 *
 * Además, al adjuntar o eliminar un documento se actualiza la "fecha de
 * modificación" del pedido: así quien lee los pedidos con modified_after (como
 * la planilla de ventas) vuelve a leerlo y ve el folio nuevo.
 *
 * Solo responde a quien ya tiene acceso a los pedidos por la API (claves de
 * WooCommerce con permiso de lectura): no expone nada nuevo al público.
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * API de pedidos.
 */
class WCFP_Order_Api {

	/**
	 * Hooks.
	 */
	public static function init() {
		add_filter( 'woocommerce_rest_prepare_shop_order_object', array( __CLASS__, 'add_to_response' ), 10, 3 );
		add_action( 'wcfp_document_created', array( __CLASS__, 'on_created' ), 20, 2 );
		add_action( 'wcfp_document_deleted', array( __CLASS__, 'on_deleted' ), 20, 2 );
	}

	/**
	 * Documentos de un pedido, del más antiguo al más reciente.
	 *
	 * @param int $order_id Pedido.
	 * @return array
	 */
	public static function documents( $order_id ) {
		$types = wcfp_types();
		$rows  = WCFP_Documents::for_order( (int) $order_id );
		$byid  = array();
		foreach ( $rows as $d ) {
			$byid[ (int) $d->id ] = $d;
		}
		$out = array();
		foreach ( array_reverse( $rows ) as $d ) {
			$ref = null;
			if ( ! empty( $d->ref_id ) && isset( $byid[ (int) $d->ref_id ] ) ) {
				$r   = $byid[ (int) $d->ref_id ];
				$ref = array(
					'tipo'     => (string) $r->tipo,
					'tipo_dte' => isset( $types[ $r->tipo ] ) ? (int) $types[ $r->tipo ]['dte'] : 0,
					'folio'    => (string) $r->folio,
				);
			}
			$out[] = array(
				'id'             => (int) $d->id,
				'tipo'           => (string) $d->tipo,
				'tipo_dte'       => isset( $types[ $d->tipo ] ) ? (int) $types[ $d->tipo ]['dte'] : 0,
				'etiqueta'       => wcfp_label( $d->tipo ),
				'folio'          => (string) $d->folio,
				'fecha'          => (string) WCFP_Documents::doc_date( $d ),
				'adjuntado'      => mysql_to_rfc3339( (string) $d->uploaded_at ),
				'origen'         => (string) $d->source,
				'referencia'     => $ref,
				'reembolso_id'   => (int) $d->refund_id,
				'motivo'         => (string) $d->motivo,
				'correo_enviado' => (bool) (int) $d->email_sent,
			);
		}
		return $out;
	}

	/**
	 * Agrega los campos a la respuesta de la API.
	 *
	 * @param WP_REST_Response $response Respuesta.
	 * @param WC_Order         $order    Pedido.
	 * @param WP_REST_Request  $request  Petición.
	 * @return WP_REST_Response
	 */
	public static function add_to_response( $response, $order, $request ) {
		if ( ! $response instanceof WP_REST_Response || ! $order instanceof WC_Order ) {
			return $response;
		}
		$data                         = $response->get_data();
		$data['kodkulla_documentos']  = self::documents( $order->get_id() );
		$rec                          = WCFP_Wasabil::receiver_data( $order );
		$data['kodkulla_facturacion'] = array(
			'solicitado'   => $rec['tipo_explicito'] ? $rec['tipo'] : '',
			'rut'          => 'factura' === $rec['tipo'] ? (string) $rec['rut'] : '',
			'razon_social' => 'factura' === $rec['tipo'] && ! in_array( 'name', (array) $rec['fallback'], true ) ? (string) $rec['name'] : '',
		);
		$response->set_data( $data );
		return $response;
	}

	/**
	 * Documento adjunto: el pedido figura como modificado.
	 *
	 * @param int      $doc_id Documento.
	 * @param WC_Order $order  Pedido.
	 */
	public static function on_created( $doc_id, $order ) {
		if ( $order instanceof WC_Order ) {
			self::touch( $order->get_id() );
		}
	}

	/**
	 * Documento eliminado: el pedido figura como modificado.
	 *
	 * @param int $doc_id   Documento.
	 * @param int $order_id Pedido.
	 */
	public static function on_deleted( $doc_id, $order_id ) {
		self::touch( (int) $order_id );
	}

	/**
	 * Actualiza la fecha de modificación del pedido (sin tocar nada más).
	 *
	 * Se usa una instancia nueva del pedido: solo cambia esa fecha, así no se
	 * pisa nada de lo que otra parte del código tenga en memoria.
	 *
	 * @param int $order_id Pedido.
	 */
	public static function touch( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order || 'shop_order_refund' === $order->get_type() ) {
			return;
		}
		$order->set_date_modified( time() );
		$order->save();
	}
}
