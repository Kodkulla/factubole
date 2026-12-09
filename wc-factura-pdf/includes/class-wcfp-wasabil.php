<?php
/**
 * Integración con Wasabil.
 *
 * Dos vías:
 *  1. Importar por folio: el administrador emite en Wasabil, escribe el folio
 *     en el pedido y el plugin descarga el PDF desde la API (endpoint
 *     configurable en Ajustes > Wasabil).
 *  2. Webhook: Wasabil (o una automatización tipo Make/Zapier) hace POST a
 *     /wp-json/wcfp/v1/wasabil con el pedido, tipo, folio y el PDF (URL o
 *     base64) y el documento queda adjunto al pedido automáticamente.
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Wasabil.
 */
class WCFP_Wasabil {

	const REST_NS    = 'wcfp/v1';
	const REST_ROUTE = '/wasabil';
	const LOG_OPTION = 'wc_factura_pdf_wasabil_log';

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'rest_api_init', array( __CLASS__, 'register_routes' ) );
	}

	/**
	 * ¿Integración activa?
	 *
	 * @return bool
	 */
	public static function is_enabled() {
		return (bool) (int) wcfp_opt( 'wasabil_enabled', 0 );
	}

	/**
	 * ¿Hay credenciales para llamar a la API?
	 *
	 * @return bool
	 */
	public static function has_api() {
		return '' !== trim( (string) wcfp_opt( 'wasabil_api_base', '' ) ) && '' !== trim( (string) wcfp_opt( 'wasabil_api_key', '' ) );
	}

	/**
	 * Token del webhook (se crea si no existe).
	 *
	 * @return string
	 */
	public static function token() {
		$t = (string) wcfp_opt( 'wasabil_webhook_token', '' );
		if ( '' === $t ) {
			$t = wp_generate_password( 32, false, false );
			wcfp_set_opt( 'wasabil_webhook_token', $t );
		}
		return $t;
	}

	/**
	 * URL del webhook, con el token.
	 *
	 * @return string
	 */
	public static function webhook_url() {
		return add_query_arg( 'token', self::token(), rest_url( self::REST_NS . self::REST_ROUTE ) );
	}

	/**
	 * Cabeceras de autenticación de la API.
	 *
	 * @return array
	 */
	public static function auth_headers() {
		$key = trim( (string) wcfp_opt( 'wasabil_api_key', '' ) );
		if ( '' === $key ) {
			return array();
		}
		$header = trim( (string) wcfp_opt( 'wasabil_auth_header', 'Authorization' ) );
		$header = '' !== $header ? $header : 'Authorization';
		$prefix = trim( (string) wcfp_opt( 'wasabil_auth_prefix', 'Bearer' ) );
		return array(
			$header  => ( '' !== $prefix ? $prefix . ' ' : '' ) . $key,
			'Accept' => 'application/pdf, application/json;q=0.9, */*;q=0.5',
		);
	}

	/**
	 * Construye la URL del PDF para un tipo y folio.
	 *
	 * @param string $tipo  Tipo interno.
	 * @param string $folio Folio.
	 * @return string
	 */
	public static function pdf_url( $tipo, $folio ) {
		$types = wcfp_types();
		$dte   = isset( $types[ $tipo ] ) ? (int) $types[ $tipo ]['dte'] : 0;
		$base  = untrailingslashit( trim( (string) wcfp_opt( 'wasabil_api_base', '' ) ) );
		$path  = trim( (string) wcfp_opt( 'wasabil_pdf_endpoint', '/documents/{tipo_dte}/{folio}/pdf' ) );
		$path  = str_replace(
			array( '{tipo_dte}', '{folio}', '{tipo}' ),
			array( rawurlencode( (string) $dte ), rawurlencode( (string) $folio ), rawurlencode( $tipo ) ),
			$path
		);
		if ( preg_match( '#^https?://#i', $path ) ) {
			return $path;
		}
		return $base . '/' . ltrim( $path, '/' );
	}

	/**
	 * Descarga el PDF de un documento emitido en Wasabil.
	 *
	 * Acepta respuestas binarias (application/pdf) o JSON con el PDF en base64
	 * o con una URL de descarga.
	 *
	 * @param string $tipo  Tipo interno.
	 * @param string $folio Folio.
	 * @return string|WP_Error Bytes del PDF.
	 */
	public static function fetch_pdf( $tipo, $folio ) {
		if ( ! self::is_enabled() ) {
			return new WP_Error( 'wcfp_wasabil_off', 'La integracion con Wasabil esta desactivada.' );
		}
		if ( ! self::has_api() ) {
			return new WP_Error( 'wcfp_wasabil_cfg', 'Configura la URL de la API y la API key de Wasabil en Kodkulla > Boletas / Facturas > Wasabil.' );
		}
		$url = self::pdf_url( $tipo, $folio );
		$res = wp_remote_get(
			$url,
			array(
				'timeout'             => 45,
				'headers'             => self::auth_headers(),
				'limit_response_size' => WCFP_Documents::MAX_BYTES + 1,
			)
		);
		if ( is_wp_error( $res ) ) {
			return new WP_Error( 'wcfp_wasabil_http', 'Wasabil no respondio: ' . $res->get_error_message() );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$body = (string) wp_remote_retrieve_body( $res );
		if ( 401 === $code || 403 === $code ) {
			return new WP_Error( 'wcfp_wasabil_auth', 'Wasabil rechazo la API key (HTTP ' . $code . ').' );
		}
		if ( 404 === $code ) {
			return new WP_Error( 'wcfp_wasabil_404', 'Wasabil no encontro ' . wcfp_label( $tipo ) . ' N° ' . $folio . ' (HTTP 404). Revisa el folio, el tipo y el endpoint configurado.' );
		}
		if ( $code < 200 || $code >= 300 ) {
			return new WP_Error( 'wcfp_wasabil_http', 'Wasabil respondio HTTP ' . $code . ': ' . wp_html_excerpt( wp_strip_all_tags( $body ), 200, '...' ) );
		}
		return self::extract_pdf( $body, $url );
	}

	/**
	 * Obtiene los bytes del PDF a partir de una respuesta (binaria o JSON).
	 *
	 * @param string $body    Cuerpo.
	 * @param string $api_url URL de origen (para descargas del mismo host con auth).
	 * @return string|WP_Error
	 */
	public static function extract_pdf( $body, $api_url = '' ) {
		if ( false !== strpos( substr( $body, 0, 1024 ), '%PDF' ) ) {
			return $body;
		}
		$json = json_decode( $body, true );
		if ( ! is_array( $json ) ) {
			return new WP_Error( 'wcfp_wasabil_fmt', 'La respuesta de Wasabil no es un PDF ni JSON.' );
		}

		$b64 = self::find_value( $json, array( 'pdf_base64', 'pdfBase64', 'base64', 'pdf', 'file', 'archivo', 'content', 'contenido' ) );
		if ( is_string( $b64 ) && '' !== $b64 && ! preg_match( '#^https?://#i', $b64 ) ) {
			$b64 = preg_replace( '#^data:application/pdf;base64,#i', '', $b64 );
			$raw = base64_decode( $b64, true ); // phpcs:ignore
			if ( $raw && false !== strpos( substr( $raw, 0, 1024 ), '%PDF' ) ) {
				return $raw;
			}
		}

		$link = self::find_value( $json, array( 'pdf_url', 'pdfUrl', 'url_pdf', 'download_url', 'downloadUrl', 'pdf_link', 'url', 'link', 'pdf', 'file' ) );
		if ( is_string( $link ) && preg_match( '#^https?://#i', $link ) ) {
			$headers   = array();
			$same_host = $api_url && wp_parse_url( $link, PHP_URL_HOST ) === wp_parse_url( $api_url, PHP_URL_HOST );
			if ( $same_host ) {
				$headers = self::auth_headers();
			}
			$bytes = WCFP_Documents::download( $link, $headers, $same_host );
			if ( is_wp_error( $bytes ) ) {
				return $bytes;
			}
			if ( false === strpos( substr( $bytes, 0, 1024 ), '%PDF' ) ) {
				return new WP_Error( 'wcfp_wasabil_fmt', 'El enlace entregado por Wasabil no devolvio un PDF.' );
			}
			return $bytes;
		}

		return new WP_Error( 'wcfp_wasabil_fmt', 'No se encontro el PDF en la respuesta de Wasabil (campos buscados: pdf_base64, pdf, pdf_url, url...).' );
	}

	/**
	 * Busca la primera clave presente (recursivo, hasta 4 niveles).
	 *
	 * @param array $data  Datos.
	 * @param array $keys  Claves en orden de preferencia.
	 * @param int   $depth Profundidad.
	 * @return mixed|null
	 */
	public static function find_value( $data, array $keys, $depth = 0 ) {
		if ( ! is_array( $data ) || $depth > 4 ) {
			return null;
		}
		foreach ( $keys as $k ) {
			if ( isset( $data[ $k ] ) && ( is_scalar( $data[ $k ] ) ) && '' !== (string) $data[ $k ] ) {
				return $data[ $k ];
			}
		}
		foreach ( $data as $v ) {
			if ( is_array( $v ) ) {
				$found = self::find_value( $v, $keys, $depth + 1 );
				if ( null !== $found ) {
					return $found;
				}
			}
		}
		return null;
	}

	/* ---------------------------------------------------------------
	   Webhook
	   --------------------------------------------------------------- */

	/**
	 * Rutas REST.
	 */
	public static function register_routes() {
		register_rest_route(
			self::REST_NS,
			self::REST_ROUTE,
			array(
				array(
					'methods'             => 'POST',
					'callback'            => array( __CLASS__, 'handle_webhook' ),
					'permission_callback' => array( __CLASS__, 'check_token' ),
				),
				array(
					'methods'             => 'GET',
					'callback'            => function () {
						return new WP_REST_Response( array( 'ok' => true, 'service' => 'wcfp-wasabil', 'enabled' => self::is_enabled() ), 200 );
					},
					'permission_callback' => array( __CLASS__, 'check_token' ),
				),
			)
		);
	}

	/**
	 * Valida el token del webhook.
	 *
	 * @param WP_REST_Request $request Petición.
	 * @return bool|WP_Error
	 */
	public static function check_token( $request ) {
		$given = (string) $request->get_param( 'token' );
		if ( '' === $given ) {
			$given = (string) $request->get_header( 'x_wcfp_token' );
		}
		if ( '' === $given ) {
			$given = (string) $request->get_header( 'x_webhook_token' );
		}
		if ( '' === $given ) {
			$auth = (string) $request->get_header( 'authorization' );
			if ( preg_match( '/^Bearer\s+(.+)$/i', $auth, $m ) ) {
				$given = trim( $m[1] );
			}
		}
		if ( '' !== $given && hash_equals( self::token(), $given ) ) {
			return true;
		}
		return new WP_Error( 'wcfp_forbidden', 'Token invalido.', array( 'status' => 401 ) );
	}

	/**
	 * Procesa el webhook.
	 *
	 * Campos aceptados (también anidados, p. ej. dentro de "data" o "documento"):
	 *  - Pedido: order_id, order_number, pedido, numero_pedido, orden, external_id, referencia, reference
	 *    (o el texto "pedido #123" en observaciones/glosa/notas).
	 *  - Tipo: tipo, tipo_documento, document_type, tipo_dte, dte (33/34 factura, 39/41 boleta, 61 NC).
	 *  - Folio: folio, numero, number.
	 *  - PDF: pdf_base64 / pdf (base64) o pdf_url / url. Si no viene y hay API configurada, se descarga por folio.
	 *  - NC: referencia_folio (folio del documento que modifica), motivo / razon.
	 *  - send_email: 1/0 (por defecto, el ajuste del plugin).
	 *  También se acepta el PDF binario en el cuerpo (Content-Type: application/pdf) con los datos en la URL.
	 *
	 * @param WP_REST_Request $request Petición.
	 * @return WP_REST_Response
	 */
	public static function handle_webhook( $request ) {
		if ( ! self::is_enabled() ) {
			return self::reply( 503, 'La integracion con Wasabil esta desactivada en la tienda.', array() );
		}

		$raw_body = (string) $request->get_body();
		$params   = (array) $request->get_json_params();
		if ( ! $params ) {
			$params = (array) $request->get_body_params();
		}
		$params = array_merge( (array) $request->get_query_params(), $params );
		unset( $params['token'] );

		$binary_pdf = ( false !== strpos( substr( $raw_body, 0, 1024 ), '%PDF' ) ) ? $raw_body : '';

		// Pedido.
		$order_ref = self::find_value( $params, array( 'order_id', 'orderId', 'order_number', 'orderNumber', 'woocommerce_order', 'pedido', 'numero_pedido', 'orden', 'external_id', 'externalId', 'external_reference', 'referencia', 'reference' ) );
		if ( null === $order_ref ) {
			$text = self::find_value( $params, array( 'observaciones', 'observacion', 'glosa', 'comentario', 'comentarios', 'notas', 'notes', 'nota' ) );
			if ( is_string( $text ) && preg_match( '/(?:pedido|orden|order)\s*(?:n[°ºo]\.?\s*)?#?\s*(\d+)/i', $text, $m ) ) {
				$order_ref = $m[1];
			}
		}
		$order = null !== $order_ref ? wcfp_find_order( $order_ref ) : null;

		// Tipo y folio.
		$tipo_raw = self::find_value( $params, array( 'tipo_dte', 'dte', 'tipo', 'tipo_documento', 'document_type', 'documentType', 'type' ) );
		$tipo     = null !== $tipo_raw ? wcfp_normalize_type( $tipo_raw ) : '';
		$folio    = (string) self::find_value( $params, array( 'folio', 'numero', 'number', 'document_number', 'numero_documento' ) );

		self::log(
			array(
				'time'      => current_time( 'mysql' ),
				'keys'      => self::summarize( $params ),
				'order_ref' => (string) $order_ref,
				'tipo'      => $tipo,
				'folio'     => $folio,
				'binary'    => '' !== $binary_pdf,
			)
		);

		if ( ! $order ) {
			return self::reply( 404, 'No se encontro el pedido' . ( null !== $order_ref ? ' "' . $order_ref . '"' : ' (no vino order_id / order_number / pedido)' ) . '.', $params );
		}
		if ( '' === $tipo ) {
			return self::reply( 400, 'Tipo de documento no reconocido (usa tipo=factura|boleta|nota_credito o tipo_dte=33|39|61).', $params );
		}

		$folio = substr( preg_replace( '/[^0-9A-Za-z\-]/', '', $folio ), 0, 40 );
		if ( $folio ) {
			$dup = WCFP_Documents::find_by_folio( $order->get_id(), $tipo, $folio );
			if ( $dup ) {
				return self::reply( 200, 'El documento ya estaba adjunto.', $params, array( 'document_id' => (int) $dup->id, 'duplicate' => true ) );
			}
		}

		// Referencia de NC.
		$ref_id = 0;
		if ( 'nota_credito' === $tipo ) {
			$ref_folio = (string) self::find_value( $params, array( 'referencia_folio', 'ref_folio', 'folio_referencia', 'reference_folio' ) );
			if ( '' !== $ref_folio ) {
				foreach ( WCFP_Documents::for_order( $order->get_id() ) as $d ) {
					if ( 'nota_credito' !== $d->tipo && (string) $d->folio === $ref_folio ) {
						$ref_id = (int) $d->id;
						break;
					}
				}
			} else {
				// Si el pedido tiene un único documento tributario, se toma como referencia.
				$candidates = array_values(
					array_filter(
						WCFP_Documents::for_order( $order->get_id() ),
						function ( $d ) {
							return 'nota_credito' !== $d->tipo;
						}
					)
				);
				if ( 1 === count( $candidates ) ) {
					$ref_id = (int) $candidates[0]->id;
				}
			}
		}

		$send = self::find_value( $params, array( 'send_email', 'enviar_correo' ) );
		$args = array(
			'tipo'       => $tipo,
			'folio'      => $folio,
			'source'     => 'webhook',
			'ref_id'     => $ref_id,
			'motivo'     => (string) self::find_value( $params, array( 'motivo', 'razon', 'reason', 'glosa_referencia' ) ),
			'send_email' => null === $send ? (bool) (int) wcfp_opt( 'wasabil_webhook_email', 1 ) : filter_var( $send, FILTER_VALIDATE_BOOLEAN ),
		);

		// PDF.
		if ( '' !== $binary_pdf ) {
			$result = WCFP_Documents::create_from_bytes( $order, $binary_pdf, $args );
		} else {
			$bytes = self::extract_pdf( (string) wp_json_encode( $params ) );
			if ( is_wp_error( $bytes ) && $folio && self::has_api() ) {
				$bytes = self::fetch_pdf( $tipo, $folio );
			}
			if ( is_wp_error( $bytes ) ) {
				return self::reply( 400, $bytes->get_error_message(), $params );
			}
			$result = WCFP_Documents::create_from_bytes( $order, $bytes, $args );
		}

		if ( is_wp_error( $result ) ) {
			$data = $result->get_error_data();
			if ( 'wcfp_duplicate' === $result->get_error_code() ) {
				return self::reply( 200, $result->get_error_message(), $params, array( 'document_id' => isset( $data['id'] ) ? (int) $data['id'] : 0, 'duplicate' => true ) );
			}
			return self::reply( 400, $result->get_error_message(), $params );
		}

		return self::reply(
			201,
			$result['message'],
			$params,
			array(
				'document_id' => $result['id'],
				'order_id'    => $order->get_id(),
				'email_sent'  => $result['email_sent'],
			)
		);
	}

	/**
	 * Respuesta del webhook (y registro del resultado).
	 *
	 * @param int    $status  HTTP.
	 * @param string $message Mensaje.
	 * @param array  $params  Datos recibidos.
	 * @param array  $extra   Extra.
	 * @return WP_REST_Response
	 */
	private static function reply( $status, $message, $params, array $extra = array() ) {
		$log = get_option( self::LOG_OPTION, array() );
		if ( is_array( $log ) && $log ) {
			$log[0]['status']  = $status;
			$log[0]['message'] = $message;
			update_option( self::LOG_OPTION, $log, false );
		}
		return new WP_REST_Response(
			array_merge(
				array(
					'ok'      => $status >= 200 && $status < 300,
					'message' => $message,
				),
				$extra
			),
			$status
		);
	}

	/**
	 * Resumen de campos recibidos (sin el contenido del PDF), para diagnóstico.
	 *
	 * @param array  $data   Datos.
	 * @param string $prefix Prefijo.
	 * @return array
	 */
	private static function summarize( $data, $prefix = '' ) {
		$out = array();
		foreach ( (array) $data as $k => $v ) {
			$key = $prefix . $k;
			if ( is_array( $v ) ) {
				$out = array_merge( $out, self::summarize( $v, $key . '.' ) );
			} else {
				$s           = (string) $v;
				$out[ $key ] = strlen( $s ) > 80 ? '[' . strlen( $s ) . ' caracteres]' : $s;
			}
			if ( count( $out ) > 40 ) {
				break;
			}
		}
		return $out;
	}

	/**
	 * Guarda las últimas 15 llamadas al webhook.
	 *
	 * @param array $entry Entrada.
	 */
	private static function log( array $entry ) {
		$log = get_option( self::LOG_OPTION, array() );
		$log = is_array( $log ) ? $log : array();
		array_unshift( $log, $entry );
		update_option( self::LOG_OPTION, array_slice( $log, 0, 15 ), false );
	}

	/**
	 * Últimas llamadas.
	 *
	 * @return array
	 */
	public static function get_log() {
		$log = get_option( self::LOG_OPTION, array() );
		return is_array( $log ) ? $log : array();
	}
}
