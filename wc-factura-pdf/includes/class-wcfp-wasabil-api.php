<?php
/**
 * Cliente de la API REST de Wasabil (https://app.wasabil.com/llms.txt).
 *
 * - URL base: https://api.wasabil.com/api
 * - Auth: Authorization: Bearer {token} (un token = una empresa).
 * - Todas las respuestas: { success, status, error, errorCode, validation, data }.
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * API de Wasabil.
 */
class WCFP_Wasabil_API {

	const DEFAULT_BASE     = 'https://api.wasabil.com/api';
	const LOCATIONS_OPTION = 'wc_factura_pdf_wasabil_locations';

	/** Estados de un documento en Wasabil. */
	const STATUS_PROCESSING = 2;
	const STATUS_ISSUED     = 3;
	const STATUS_FAILED     = 4;
	const STATUS_PENDING    = 6;

	/**
	 * Nombre legible de un estado.
	 *
	 * @param int $status Estado.
	 * @return string
	 */
	public static function status_label( $status ) {
		$labels = array(
			self::STATUS_PROCESSING => 'Procesando',
			self::STATUS_ISSUED     => 'Emitido',
			self::STATUS_FAILED     => 'Fallido',
			self::STATUS_PENDING    => 'Pendiente',
		);
		return isset( $labels[ (int) $status ] ) ? $labels[ (int) $status ] : 'Enviando';
	}

	/**
	 * URL base configurada.
	 *
	 * @return string
	 */
	public static function base() {
		$base = trim( (string) wcfp_opt( 'wasabil_api_base', self::DEFAULT_BASE ) );
		// La URL de las versiones anteriores del plugin era un ejemplo, no la real.
		if ( '' === $base || false !== strpos( $base, 'app.wasabil.com' ) ) {
			$base = self::DEFAULT_BASE;
		}
		return untrailingslashit( $base );
	}

	/**
	 * Token de la API.
	 *
	 * @return string
	 */
	public static function token() {
		return trim( (string) wcfp_opt( 'wasabil_api_key', '' ) );
	}

	/**
	 * ¿Hay token?
	 *
	 * @return bool
	 */
	public static function has_token() {
		return '' !== self::token();
	}

	/**
	 * Hace una llamada a la API.
	 *
	 * @param string     $method GET|POST|PUT|DELETE.
	 * @param string     $path   Ruta, p. ej. /documents.
	 * @param array|null $body   Cuerpo JSON.
	 * @param array      $query  Query string.
	 * @param array      $opts   raw (devuelve el cuerpo sin decodificar), timeout.
	 * @return array|string|WP_Error Respuesta decodificada (o cuerpo crudo).
	 */
	public static function request( $method, $path, $body = null, array $query = array(), array $opts = array() ) {
		if ( ! self::has_token() ) {
			return new WP_Error( 'wcfp_wasabil_token', 'Falta el token de la API de Wasabil (Kodkulla > Boletas / Facturas > Wasabil).' );
		}
		$url = self::base() . '/' . ltrim( $path, '/' );
		if ( $query ) {
			$url = add_query_arg( array_map( 'rawurlencode', $query ), $url );
		}
		$args = array(
			'method'              => strtoupper( $method ),
			'timeout'             => isset( $opts['timeout'] ) ? (int) $opts['timeout'] : 30,
			'headers'             => array(
				'Authorization' => 'Bearer ' . self::token(),
				'Accept'        => empty( $opts['raw'] ) ? 'application/json' : 'application/pdf, application/json;q=0.5',
			),
			'limit_response_size' => WCFP_Documents::MAX_BYTES + 1,
		);
		if ( null !== $body ) {
			$args['headers']['Content-Type'] = 'application/json';
			$args['body']                    = wp_json_encode( $body );
		}

		$res = wp_remote_request( $url, $args );
		if ( is_wp_error( $res ) ) {
			return new WP_Error( 'wcfp_wasabil_http', 'No se pudo conectar con Wasabil: ' . $res->get_error_message(), array( 'retry' => true ) );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$raw  = (string) wp_remote_retrieve_body( $res );

		if ( ! empty( $opts['raw'] ) && $code >= 200 && $code < 300 ) {
			return $raw;
		}

		$json = json_decode( $raw, true );
		if ( $code >= 200 && $code < 300 && is_array( $json ) && ( ! isset( $json['success'] ) || $json['success'] ) ) {
			return $json;
		}

		return self::error_from( $code, is_array( $json ) ? $json : array(), $raw );
	}

	/**
	 * Convierte una respuesta fallida en WP_Error legible.
	 *
	 * @param int    $code HTTP.
	 * @param array  $json Respuesta.
	 * @param string $raw  Cuerpo crudo.
	 * @return WP_Error
	 */
	private static function error_from( $code, array $json, $raw ) {
		$msg = isset( $json['error'] ) && is_string( $json['error'] ) && '' !== $json['error'] ? $json['error'] : '';
		if ( ! empty( $json['validation'] ) && is_array( $json['validation'] ) ) {
			$parts = array();
			foreach ( $json['validation'] as $field => $err ) {
				$parts[] = $field . ': ' . ( is_array( $err ) ? implode( ', ', $err ) : $err );
			}
			$msg = trim( ( $msg ? $msg . ' ' : '' ) . implode( '; ', $parts ) );
		}
		if ( 401 === $code ) {
			$msg = 'Wasabil rechazo el token (HTTP 401). Revisa el token en los ajustes.';
		}
		if ( '' === $msg ) {
			$msg = 'Wasabil respondio HTTP ' . $code . ( $raw ? ': ' . wp_html_excerpt( wp_strip_all_tags( $raw ), 200, '...' ) : '' );
		}
		return new WP_Error(
			'wcfp_wasabil_api',
			$msg,
			array(
				'status'     => $code,
				'errorCode'  => isset( $json['errorCode'] ) ? $json['errorCode'] : '',
				'validation' => isset( $json['validation'] ) ? $json['validation'] : null,
				'retry'      => $code >= 500 || 409 === $code,
			)
		);
	}

	/**
	 * Extrae el documento de una respuesta (tolera data y data.data).
	 *
	 * @param mixed $json Respuesta.
	 * @return array|null
	 */
	public static function unwrap_document( $json ) {
		if ( ! is_array( $json ) ) {
			return null;
		}
		if ( isset( $json['uuid'] ) ) {
			return $json;
		}
		$d = isset( $json['data'] ) ? $json['data'] : null;
		for ( $i = 0; $i < 3 && is_array( $d ); $i++ ) {
			if ( isset( $d['uuid'] ) ) {
				return $d;
			}
			$d = isset( $d['data'] ) ? $d['data'] : null;
		}
		return null;
	}

	/* ---------------------------------------------------------------
	   Endpoints
	   --------------------------------------------------------------- */

	/**
	 * GET /whoami.
	 *
	 * @return array|WP_Error
	 */
	public static function whoami() {
		$res = self::request( 'GET', '/whoami' );
		return is_wp_error( $res ) ? $res : ( isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : $res );
	}

	/**
	 * POST /documents. Reintenta con la misma idempotency_key si hay timeout, 5xx o 409.
	 *
	 * @param array $body Cuerpo.
	 * @return array|WP_Error Documento.
	 */
	public static function create_document( array $body ) {
		$delays = array( 0, 2, 5 );
		$res    = null;
		foreach ( $delays as $i => $delay ) {
			if ( $delay ) {
				sleep( $delay );
			}
			$res = self::request( 'POST', '/documents', $body, array(), array( 'timeout' => 60 ) );
			if ( ! is_wp_error( $res ) ) {
				break;
			}
			$data = $res->get_error_data();
			if ( empty( $data['retry'] ) || empty( $body['idempotency_key'] ) ) {
				return $res;
			}
		}
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$doc = self::unwrap_document( $res );
		return $doc ? $doc : new WP_Error( 'wcfp_wasabil_fmt', 'Wasabil no devolvio el documento creado.' );
	}

	/**
	 * GET /documents/{uuid}.
	 *
	 * @param string $uuid UUID.
	 * @return array|WP_Error
	 */
	public static function get_document( $uuid ) {
		$res = self::request( 'GET', '/documents/' . rawurlencode( $uuid ) );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$doc = self::unwrap_document( $res );
		return $doc ? $doc : new WP_Error( 'wcfp_wasabil_fmt', 'Respuesta inesperada de Wasabil.' );
	}

	/**
	 * GET /documents/{uuid}/status.
	 *
	 * @param string $uuid UUID.
	 * @return array|WP_Error
	 */
	public static function get_status( $uuid ) {
		$res = self::request( 'GET', '/documents/' . rawurlencode( $uuid ) . '/status' );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		return isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : $res;
	}

	/**
	 * POST /documents/{uuid}/issue (reintentar un Pendiente o Fallido).
	 *
	 * @param string $uuid UUID.
	 * @return array|WP_Error
	 */
	public static function issue( $uuid ) {
		$res = self::request( 'POST', '/documents/' . rawurlencode( $uuid ) . '/issue', array() );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$doc = self::unwrap_document( $res );
		return $doc ? $doc : $res;
	}

	/**
	 * Busca un documento emitido por tipo SII y folio.
	 *
	 * @param int    $dte   Código SII.
	 * @param string $folio Folio.
	 * @return array|WP_Error Documento completo.
	 */
	public static function find_by_folio( $dte, $folio ) {
		$res = self::request(
			'POST',
			'/documents/query',
			array(
				'folio'               => (int) $folio,
				'siiDocumentTypeCode' => (string) (int) $dte,
				'received'            => false,
				'perPage'             => 5,
			)
		);
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$items = array();
		if ( isset( $res['data']['list']['items'] ) && is_array( $res['data']['list']['items'] ) ) {
			$items = $res['data']['list']['items'];
		} elseif ( isset( $res['data']['items'] ) && is_array( $res['data']['items'] ) ) {
			$items = $res['data']['items'];
		}
		foreach ( $items as $item ) {
			if ( isset( $item['uuid'] ) && ( ! isset( $item['folio'] ) || (string) $item['folio'] === (string) $folio ) ) {
				return self::get_document( $item['uuid'] );
			}
		}
		return new WP_Error( 'wcfp_wasabil_404', 'Wasabil no tiene un documento tipo ' . (int) $dte . ' con folio ' . $folio . '.' );
	}

	/**
	 * Descarga el PDF de un documento emitido.
	 *
	 * Primero por el endpoint autenticado GET /documents/{uuid}/pdf; si falla,
	 * por document_pdf_url (pública, protegida por el uuid).
	 *
	 * @param array $doc Documento (uuid y, opcional, document_pdf_url).
	 * @return string|WP_Error Bytes del PDF.
	 */
	public static function download_pdf( array $doc ) {
		$errors = array();
		if ( ! empty( $doc['uuid'] ) && self::has_token() ) {
			$raw = self::request( 'GET', '/documents/' . rawurlencode( $doc['uuid'] ) . '/pdf', null, array(), array( 'raw' => true, 'timeout' => 60 ) );
			if ( is_string( $raw ) && false !== strpos( substr( $raw, 0, 1024 ), '%PDF' ) ) {
				return $raw;
			}
			if ( is_wp_error( $raw ) ) {
				$errors[] = $raw->get_error_message();
			}
		}
		foreach ( array( 'document_pdf_url', 'public_pdf_url' ) as $k ) {
			if ( ! empty( $doc[ $k ] ) ) {
				$bytes = WCFP_Documents::download( $doc[ $k ], array(), true );
				if ( is_string( $bytes ) && false !== strpos( substr( $bytes, 0, 1024 ), '%PDF' ) ) {
					return $bytes;
				}
				$errors[] = is_wp_error( $bytes ) ? $bytes->get_error_message() : 'La URL del PDF no devolvio un PDF.';
			}
		}
		return new WP_Error( 'wcfp_wasabil_pdf', 'No se pudo descargar el PDF de Wasabil' . ( $errors ? ': ' . implode( ' / ', array_unique( $errors ) ) : '.' ) );
	}

	/* ---------------------------------------------------------------
	   Datos públicos del SII por RUT
	   --------------------------------------------------------------- */

	/**
	 * POST /sii-pub: razón social, dirección, comuna, ciudad y giros de un RUT.
	 *
	 * Se guarda una semana por RUT (también los "no encontrado", un día) para
	 * no repetir la consulta en cada intento del checkout.
	 *
	 * @param string $rut RUT en cualquier formato.
	 * @return array|WP_Error [rut, name, address, comuna, city, giros[]]
	 */
	public static function sii_lookup( $rut ) {
		$rut = wcfp_rut_format( $rut );
		if ( ! wcfp_rut_valid( $rut ) ) {
			return new WP_Error( 'wcfp_rut', 'RUT invalido.' );
		}
		$key    = 'wcfp_sii_' . md5( $rut );
		$cached = get_transient( $key );
		if ( is_array( $cached ) ) {
			return empty( $cached['not_found'] ) ? $cached : new WP_Error( 'wcfp_sii_404', 'El SII no tiene datos para ese RUT.' );
		}
		$res = self::request( 'POST', '/sii-pub', array( 'rut' => $rut, 'allowSandboxRut' => true ), array(), array( 'timeout' => 15 ) );
		if ( is_wp_error( $res ) ) {
			$data = $res->get_error_data();
			if ( isset( $data['status'] ) && in_array( (int) $data['status'], array( 404, 422 ), true ) ) {
				set_transient( $key, array( 'not_found' => true ), DAY_IN_SECONDS );
				return new WP_Error( 'wcfp_sii_404', 'El SII no tiene datos para ese RUT.' );
			}
			return $res;
		}
		$d = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : array();
		if ( empty( $d['name'] ) ) {
			set_transient( $key, array( 'not_found' => true ), DAY_IN_SECONDS );
			return new WP_Error( 'wcfp_sii_404', 'El SII no tiene datos para ese RUT.' );
		}
		$giros = array();
		if ( ! empty( $d['actecos'] ) && is_array( $d['actecos'] ) ) {
			foreach ( $d['actecos'] as $a ) {
				if ( ! empty( $a['name'] ) ) {
					$giros[] = self::nice( $a['name'] );
				}
			}
		}
		if ( ! $giros && ! empty( $d['giro'] ) ) {
			$giros[] = self::nice( $d['giro'] );
		}
		$comuna = isset( $d['comuna'] ) ? (string) $d['comuna'] : '';
		$match  = '' !== $comuna ? self::match_comuna( $comuna ) : null;
		$out    = array(
			'rut'     => $rut,
			'name'    => trim( (string) $d['name'] ),
			'address' => isset( $d['address'] ) ? self::nice( $d['address'], true ) : '',
			'comuna'  => $match ? $match['comuna'] : self::nice( $comuna, true ),
			'city'    => $match && $match['main_city'] ? $match['main_city'] : ( isset( $d['city'] ) ? self::nice( $d['city'], true ) : '' ),
			'giros'   => array_values( array_unique( $giros ) ),
		);
		set_transient( $key, $out, WEEK_IN_SECONDS );
		return $out;
	}

	/**
	 * El SII entrega todo en mayúsculas: "AV. EJEMPLO 1234" -> "Av. Ejemplo 1234"
	 * (con $title) o "VENTA AL POR MAYOR" -> "Venta al por mayor".
	 *
	 * @param string $s     Texto.
	 * @param bool   $title Mayúscula en cada palabra.
	 * @return string
	 */
	public static function nice( $s, $title = false ) {
		$s = trim( preg_replace( '/\s+/', ' ', (string) $s ) );
		if ( '' === $s || ! function_exists( 'mb_convert_case' ) || mb_strtoupper( $s, 'UTF-8' ) !== $s ) {
			return $s;
		}
		if ( $title ) {
			return mb_convert_case( $s, MB_CASE_TITLE, 'UTF-8' );
		}
		return mb_strtoupper( mb_substr( $s, 0, 1, 'UTF-8' ), 'UTF-8' ) . mb_strtolower( mb_substr( $s, 1, null, 'UTF-8' ), 'UTF-8' );
	}

	/* ---------------------------------------------------------------
	   Comunas
	   --------------------------------------------------------------- */

	/**
	 * Comunas válidas (GET /locations), guardadas una semana.
	 *
	 * @param bool $refresh Forzar recarga.
	 * @return array Lista de [comuna, main_city].
	 */
	public static function locations( $refresh = false ) {
		$cached = get_option( self::LOCATIONS_OPTION, array() );
		if ( ! $refresh && is_array( $cached ) && ! empty( $cached['items'] ) && ( time() - (int) $cached['time'] ) < WEEK_IN_SECONDS ) {
			return $cached['items'];
		}
		if ( ! self::has_token() ) {
			return is_array( $cached ) && ! empty( $cached['items'] ) ? $cached['items'] : array();
		}
		$res = self::request( 'GET', '/locations' );
		if ( is_wp_error( $res ) || empty( $res['data'] ) || ! is_array( $res['data'] ) ) {
			return is_array( $cached ) && ! empty( $cached['items'] ) ? $cached['items'] : array();
		}
		$items = array();
		foreach ( $res['data'] as $row ) {
			if ( ! empty( $row['comuna'] ) ) {
				$items[] = array(
					'comuna'    => (string) $row['comuna'],
					'main_city' => isset( $row['main_city'] ) ? (string) $row['main_city'] : '',
				);
			}
		}
		if ( $items ) {
			update_option( self::LOCATIONS_OPTION, array( 'time' => time(), 'items' => $items ), false );
		}
		return $items;
	}

	/**
	 * Normaliza un texto para comparar comunas (sin tildes ni mayúsculas).
	 *
	 * @param string $s Texto.
	 * @return string
	 */
	public static function norm( $s ) {
		$s = strtolower( remove_accents( (string) $s ) );
		$s = preg_replace( '/[^a-z0-9 ]+/', ' ', $s );
		return trim( preg_replace( '/\s+/', ' ', $s ) );
	}

	/**
	 * Encuentra la comuna oficial a partir de un texto libre.
	 *
	 * @param string $text Texto ("nunoa", "Ñuñoa, Santiago"...).
	 * @return array|null [comuna, main_city] o null.
	 */
	public static function match_comuna( $text ) {
		$needle = self::norm( $text );
		if ( '' === $needle ) {
			return null;
		}
		$list = self::locations();
		foreach ( $list as $row ) {
			if ( self::norm( $row['comuna'] ) === $needle ) {
				return $row;
			}
		}
		// "Providencia, Santiago" / "Comuna de Ñuñoa".
		foreach ( preg_split( '/\s*[,\-\/]\s*/', (string) $text ) as $part ) {
			$p = preg_replace( '/^comuna de /', '', self::norm( $part ) );
			foreach ( $list as $row ) {
				if ( '' !== $p && self::norm( $row['comuna'] ) === $p ) {
					return $row;
				}
			}
		}
		return null;
	}
}
