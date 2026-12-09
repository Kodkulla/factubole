<?php
/**
 * Integración con Wasabil: emitir boletas, facturas y notas de crédito desde
 * el pedido, recibir el PDF por webhook (o consultando el estado) y adjuntarlo.
 *
 * Flujo de emisión:
 *  1. POST /documents con issue:true, idempotency_key estable por pedido y
 *     notification_url apuntando al webhook de esta tienda.
 *  2. El documento queda "Procesando" hasta que responde el SII. Se guarda
 *     como pendiente en el pedido.
 *  3. Al quedar "Emitido", Wasabil llama al webhook (o lo detecta la consulta
 *     programada de respaldo); se descarga el PDF, se adjunta y se avisa al
 *     cliente.
 *
 * Precios: WooCommerce guarda los precios de la tienda con IVA incluido. Se
 * envían con price_includes_taxes:true para que Wasabil respete el total
 * cobrado y calcule el neto (en facturas el default de Wasabil es false, por
 * eso antes se sumaba el IVA dos veces).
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

	const REST_NS        = 'wcfp/v1';
	const REST_ROUTE     = '/wasabil';
	const LOG_OPTION     = 'wc_factura_pdf_wasabil_log';
	const PENDING_META   = '_wcfp_wasabil_pending';
	const UUID_META      = '_wcfp_wasabil_uuid';
	const POLL_HOOK      = 'wcfp_wasabil_poll';
	const AUTO_EMIT_HOOK = 'wcfp_wasabil_auto_emit';

	/** Esperas entre consultas de estado (segundos). */
	const POLL_DELAYS = array( 60, 120, 300, 600, 1800, 3600, 10800, 21600, 43200, 86400 );

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'rest_api_init', array( __CLASS__, 'register_routes' ) );
		add_action( self::POLL_HOOK, array( __CLASS__, 'poll' ), 10, 3 );
		add_action( self::AUTO_EMIT_HOOK, array( __CLASS__, 'auto_emit' ), 10, 1 );
		add_action( 'woocommerce_order_status_changed', array( __CLASS__, 'maybe_schedule_auto_emit' ), 10, 3 );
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
	 * ¿Activa y con token?
	 *
	 * @return bool
	 */
	public static function has_api() {
		return self::is_enabled() && WCFP_Wasabil_API::has_token();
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

	/* ---------------------------------------------------------------
	   Datos del pedido
	   --------------------------------------------------------------- */

	/**
	 * Claves de los campos del checkout para cada dato del receptor.
	 *
	 * @return array
	 */
	public static function field_map() {
		$defaults = array(
			'tipo'    => 'tipo_documento',
			'rut'     => 'empresa_rut',
			'name'    => 'empresa_razon_social',
			'giro'    => 'empresa_giro',
			'address' => 'empresa_direccion',
			'comuna'  => 'empresa_municipio',
			'email'   => 'empresa_contacto_email',
		);
		$saved = wcfp_opt( 'wasabil_fields', array() );
		$map   = array();
		foreach ( $defaults as $k => $v ) {
			$map[ $k ] = ( is_array( $saved ) && ! empty( $saved[ $k ] ) ) ? sanitize_text_field( $saved[ $k ] ) : $v;
		}
		return $map;
	}

	/**
	 * Datos del receptor tal como los dejó el cliente en el checkout.
	 *
	 * @param WC_Order $order Pedido.
	 * @return array tipo, rut, name, giro, address, comuna, email, phone.
	 */
	public static function receiver_data( $order ) {
		$m   = self::field_map();
		$val = function ( $k ) use ( $order, $m ) {
			return trim( wcfp_checkout_value( $order, $m[ $k ] ) );
		};

		$tipo_raw = $val( 'tipo' );
		$tipo     = ( false !== stripos( remove_accents( $tipo_raw ), 'factura' ) ) ? 'factura' : 'boleta';

		$fb   = array(); // Datos tomados de la facturación de WooCommerce, no de la empresa.
		$name = $val( 'name' );
		if ( '' === $name ) {
			$fb[] = 'name';
			$name = $order->get_billing_company() ? $order->get_billing_company() : trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() );
		}
		$address = $val( 'address' );
		if ( '' === $address ) {
			$fb[] = 'address';
			$address = trim( $order->get_billing_address_1() . ' ' . $order->get_billing_address_2() );
		}
		$comuna = $val( 'comuna' );
		if ( '' === $comuna && 'empresa_municipio' === $m['comuna'] ) {
			// Nombre usado en la 4.0.0.
			$comuna = trim( wcfp_checkout_value( $order, 'empresa_comuna' ) );
		}
		if ( '' === $comuna ) {
			$fb[]   = 'comuna';
			$comuna = self::billing_comuna( $order );
		}
		$email = $val( 'email' );
		if ( ! is_email( $email ) ) {
			$email = $order->get_billing_email();
		}

		return array(
			'tipo'           => $tipo,
			'tipo_explicito' => '' !== $tipo_raw,
			'rut'            => wcfp_rut_format( $val( 'rut' ) ),
			'name'           => $name,
			'giro'           => $val( 'giro' ),
			'address'        => $address,
			'comuna'         => $comuna,
			'email'          => $email,
			'phone'          => $order->get_billing_phone(),
			'fallback'       => $fb,
		);
	}

	/**
	 * Completa con los datos públicos del SII lo que falte de una factura.
	 *
	 * En el checkout el cliente puede dejar solo el RUT (y el giro): razón
	 * social, dirección y comuna se toman del SII a través de Wasabil.
	 *
	 * @param array $rec Receptor (receiver_data()).
	 * @return array Con 'sii' => true si se usó el SII y 'giros' con las opciones.
	 */
	public static function complete_receiver( array $rec ) {
		if ( ! wcfp_rut_valid( $rec['rut'] ?? '' ) || ! WCFP_Wasabil_API::has_token() ) {
			return $rec;
		}
		$fb    = isset( $rec['fallback'] ) && is_array( $rec['fallback'] ) ? $rec['fallback'] : array();
		$empty = function ( $k ) use ( $rec, $fb ) {
			return '' === trim( (string) ( $rec[ $k ] ?? '' ) ) || in_array( $k, $fb, true );
		};
		$comuna_ok = ! $empty( 'comuna' ) && WCFP_Wasabil_API::match_comuna( $rec['comuna'] );
		if ( ! $empty( 'name' ) && ! $empty( 'giro' ) && ! $empty( 'address' ) && $comuna_ok ) {
			return $rec;
		}
		$sii = WCFP_Wasabil_API::sii_lookup( $rec['rut'] );
		if ( is_wp_error( $sii ) ) {
			return $rec;
		}
		$rec['giros'] = $sii['giros'];
		$rec['sii']   = array();
		foreach ( array( 'name', 'address' ) as $k ) {
			if ( $empty( $k ) && '' !== $sii[ $k ] ) {
				$rec[ $k ]     = $sii[ $k ];
				$rec['sii'][] = $k;
			}
		}
		if ( $empty( 'giro' ) && ! empty( $sii['giros'] ) ) {
			$rec['giro']  = $sii['giros'][0];
			$rec['sii'][] = 'giro';
		}
		// La comuna del SII acompaña a la dirección del SII; también reemplaza
		// una comuna escrita que no es válida.
		if ( '' !== $sii['comuna'] && ( ! $comuna_ok || in_array( 'address', $rec['sii'], true ) ) ) {
			$rec['comuna'] = $sii['comuna'];
			$rec['sii'][]  = 'comuna';
		}
		$rec['fallback'] = array_values( array_diff( $fb, $rec['sii'] ) );
		return $rec;
	}

	/**
	 * Comuna de los datos de facturación de WooCommerce.
	 *
	 * Según el plugin de courier o de despacho, la comuna queda en "Ciudad" o
	 * en el selector de región/comuna (state). Se usa la primera que sea una
	 * comuna válida del SII; si ninguna lo es, la ciudad tal cual.
	 *
	 * @param WC_Order $order Pedido.
	 * @return string
	 */
	public static function billing_comuna( $order ) {
		$city  = (string) $order->get_billing_city();
		$state = (string) $order->get_billing_state();
		$tries = array( $city );
		// El selector "state" solo sirve si un courier lo reemplazó por comunas.
		// Con las regiones estándar de WooCommerce se ignora: seis regiones se
		// llaman igual que una comuna (Valparaíso, Antofagasta, Coquimbo...).
		if ( '' !== $state && ! in_array( $state, self::wc_region_codes(), true ) ) {
			$country = $order->get_billing_country() ? $order->get_billing_country() : 'CL';
			$states  = WC()->countries ? WC()->countries->get_states( $country ) : array();
			if ( is_array( $states ) && isset( $states[ $state ] ) ) {
				$tries[] = html_entity_decode( (string) $states[ $state ], ENT_QUOTES, 'UTF-8' );
			}
			$tries[] = $state;
		}
		foreach ( $tries as $t ) {
			if ( '' !== trim( $t ) && WCFP_Wasabil_API::match_comuna( $t ) ) {
				return $t;
			}
		}
		return $city;
	}

	/**
	 * Códigos de las regiones de Chile que trae WooCommerce (CL-RM, CL-VS...).
	 *
	 * @return string[]
	 */
	public static function wc_region_codes() {
		static $codes = null;
		if ( null === $codes ) {
			$codes = array();
			$file  = function_exists( 'WC' ) ? WC()->plugin_path() . '/i18n/states.php' : '';
			if ( $file && is_readable( $file ) ) {
				$all = include $file;
				if ( is_array( $all ) && ! empty( $all['CL'] ) ) {
					$codes = array_map( 'strval', array_keys( $all['CL'] ) );
				}
			}
		}
		return $codes;
	}

	/**
	 * Líneas del documento a partir del pedido, con precios CON IVA.
	 *
	 * @param WC_Order $order Pedido.
	 * @return array|WP_Error
	 */
	public static function build_details( $order ) {
		$decimals = (int) wc_get_price_decimals();
		$lines    = array();
		$with_sku = 'name' !== wcfp_opt( 'wasabil_line_name', 'sku' );

		$add = function ( $name, $gross, $qty, $code = '' ) use ( &$lines, $decimals, $with_sku ) {
			$gross = round( (float) $gross, $decimals );
			$qty   = (float) $qty;
			if ( $gross <= 0 || $qty <= 0 ) {
				return;
			}
			$unit = $gross / $qty;
			// Si el precio unitario no es exacto (p. ej. un descuento repartido),
			// se envía la línea completa con cantidad 1 para no descuadrar el total.
			$suffix = '';
			if ( abs( round( $unit, $decimals ) * $qty - $gross ) > 0.0001 ) {
				$suffix = ' (x' . wc_format_decimal( $qty ) . ')';
				$unit   = $gross;
				$qty    = 1;
			}
			// El SII admite 80 caracteres en el nombre de la línea. Con el SKU
			// adelante el producto se identifica aunque el nombre se corte, y el
			// nombre completo va en la descripción (que no tiene ese límite).
			$code   = trim( (string) $code );
			$full   = trim( (string) $name );
			$prefix = ( $with_sku && '' !== $code ) ? $code . ' - ' : '';
			$len    = function ( $t ) {
				return function_exists( 'mb_strlen' ) ? mb_strlen( $t ) : strlen( $t );
			};
			$cut    = function ( $t, $n ) {
				return function_exists( 'mb_substr' ) ? mb_substr( $t, 0, $n ) : substr( $t, 0, $n );
			};
			$room   = 80 - $len( $prefix ) - $len( $suffix );
			$short  = $full;
			if ( $len( $full ) > $room ) {
				$short = rtrim( $cut( $full, max( 1, $room - 3 ) ) ) . '...';
			}
			$line = array(
				'name'     => $cut( $prefix . $short . $suffix, 80 ),
				'price'    => round( $unit, $decimals ),
				'quantity' => $qty,
			);
			if ( $short !== $full ) {
				$line['description'] = $full;
			}
			if ( '' !== $code ) {
				$line['code'] = substr( $code, 0, 35 );
			}
			$lines[] = $line;
		};

		foreach ( $order->get_items() as $item ) {
			$product = $item->get_product();
			$add(
				$item->get_name(),
				(float) $item->get_total() + (float) $item->get_total_tax(),
				$item->get_quantity(),
				$product ? $product->get_sku() : ''
			);
		}
		foreach ( $order->get_items( 'fee' ) as $fee ) {
			$gross = (float) $fee->get_total() + (float) $fee->get_total_tax();
			if ( $gross < 0 ) {
				return new WP_Error( 'wcfp_negative_fee', 'El pedido tiene un cargo negativo ("' . $fee->get_name() . '"). Wasabil no acepta lineas negativas: emite este documento manualmente.' );
			}
			$add( $fee->get_name(), $gross, 1 );
		}
		$ship_gross = (float) $order->get_shipping_total() + (float) $order->get_shipping_tax();
		if ( $ship_gross > 0 ) {
			$label = (string) wcfp_opt( 'wasabil_shipping_name', 'Despacho' );
			$names = array();
			foreach ( $order->get_items( 'shipping' ) as $sh ) {
				$names[] = $sh->get_name();
			}
			$add( trim( $label . ( $names ? ': ' . implode( ', ', $names ) : '' ) ), $ship_gross, 1 );
		}

		if ( ! $lines ) {
			return new WP_Error( 'wcfp_no_lines', 'El pedido no tiene lineas con monto para emitir.' );
		}
		return $lines;
	}

	/**
	 * Total de las líneas.
	 *
	 * @param array $lines Líneas.
	 * @return float
	 */
	public static function lines_total( array $lines ) {
		$t = 0;
		foreach ( $lines as $l ) {
			$t += $l['price'] * $l['quantity'];
		}
		return $t;
	}

	/**
	 * Clave de idempotencia estable para una operación del pedido.
	 *
	 * @param WC_Order $order  Pedido.
	 * @param string   $suffix Sufijo.
	 * @return string
	 */
	public static function idempotency_key( $order, $suffix = '' ) {
		$host = (string) wp_parse_url( home_url(), PHP_URL_HOST );
		return substr( 'wc:' . $host . ':' . $order->get_id() . ( $suffix ? ':' . $suffix : '' ), 0, 191 );
	}

	/* ---------------------------------------------------------------
	   Emisión
	   --------------------------------------------------------------- */

	/**
	 * Arma el body de POST /documents.
	 *
	 * @param WC_Order $order Pedido.
	 * @param string   $tipo  factura|boleta|nota_credito.
	 * @param array    $in    Datos del formulario (receptor, NC).
	 * @return array|WP_Error
	 */
	public static function build_body( $order, $tipo, array $in = array() ) {
		$types = wcfp_types();
		if ( ! isset( $types[ $tipo ] ) ) {
			return new WP_Error( 'wcfp_tipo', 'Tipo de documento no valido.' );
		}
		$dte  = (int) $types[ $tipo ]['dte'];
		$body = array(
			'sii_document_type_id' => $dte,
			'issue'                => true,
			'invoice_reference'    => (string) $order->get_order_number(),
			'origin'               => substr( (string) wp_parse_url( home_url(), PHP_URL_HOST ), 0, 100 ),
			'notification_url'     => self::webhook_url(),
			'notify_all'           => true,
		);
		foreach ( array( 'company_giro_id', 'company_address_id' ) as $k ) {
			$v = absint( wcfp_opt( 'wasabil_' . $k, '' ) );
			if ( $v ) {
				$body[ $k ] = $v;
			}
		}

		$given = array_filter(
			$in,
			function ( $v ) {
				return is_scalar( $v ) && '' !== trim( (string) $v );
			}
		);
		$rec   = wp_parse_args( $given, self::receiver_data( $order ) );
		// Lo que se escribió en la caja del pedido manda: no es un dato de respaldo.
		$rec['fallback'] = array_values( array_diff( $rec['fallback'], array_keys( $given ) ) );
		if ( 'factura' === $tipo ) {
			$rec = self::complete_receiver( $rec );
		}

		if ( 'nota_credito' === $tipo ) {
			return self::build_nc_body( $order, $body, $in );
		}

		$lines = self::build_details( $order );
		if ( is_wp_error( $lines ) ) {
			return $lines;
		}
		$body['details']              = $lines;
		$body['price_includes_taxes'] = true;
		$body['currency_symbol']      = 'CLP';
		$body['idempotency_key']      = self::idempotency_key( $order );

		if ( 'factura' === $tipo ) {
			$errors = array();
			if ( ! wcfp_rut_valid( $rec['rut'] ) ) {
				$errors[] = 'RUT invalido o vacio';
			}
			foreach ( array( 'name' => 'razon social', 'giro' => 'giro', 'address' => 'direccion', 'comuna' => 'comuna' ) as $k => $label ) {
				if ( '' === trim( (string) $rec[ $k ] ) ) {
					$errors[] = 'falta ' . $label;
				}
			}
			$comuna = null;
			if ( '' !== trim( (string) $rec['comuna'] ) ) {
				$comuna = WCFP_Wasabil_API::match_comuna( $rec['comuna'] );
				if ( ! $comuna && WCFP_Wasabil_API::locations() ) {
					$errors[] = 'la comuna "' . $rec['comuna'] . '" no es una comuna valida del SII';
				}
			}
			if ( $errors ) {
				return new WP_Error( 'wcfp_receiver', 'Datos de factura incompletos: ' . implode( '; ', $errors ) . '.' );
			}
			$body['payment_method']   = 'contado';
			$body['receiver_rut']     = wcfp_rut_format( $rec['rut'] );
			$body['receiver_name']    = wcfp_cut( $rec['name'], 100 );
			$body['receiver_giro']    = wcfp_cut( $rec['giro'], 80 );
			$body['receiver_address'] = wcfp_cut( $rec['address'], 70 );
			$body['receiver_comuna']  = $comuna ? $comuna['comuna'] : $rec['comuna'];
			if ( $comuna && $comuna['main_city'] ) {
				$body['receiver_city'] = $comuna['main_city'];
			}
			if ( $rec['phone'] ) {
				$body['receiver_contact'] = wcfp_cut( $rec['phone'], 80 );
			}
		}

		if ( (int) wcfp_opt( 'wasabil_send_email', 0 ) && is_email( $rec['email'] ) ) {
			$body['send_email']     = true;
			$body['receiver_email'] = $rec['email'];
		} elseif ( 'factura' === $tipo && is_email( $rec['email'] ) ) {
			$body['receiver_email'] = $rec['email'];
		}

		return $body;
	}

	/**
	 * Body de una nota de crédito.
	 *
	 * @param WC_Order $order Pedido.
	 * @param array    $body  Campos comunes.
	 * @param array    $in    ref_id, mode (total|parcial), amount, motivo, refund_id.
	 * @return array|WP_Error
	 */
	private static function build_nc_body( $order, array $body, array $in ) {
		$ref = ! empty( $in['ref_id'] ) ? WCFP_Documents::get( absint( $in['ref_id'] ) ) : null;
		if ( ! $ref || (int) $ref->order_id !== $order->get_id() || 'nota_credito' === $ref->tipo ) {
			return new WP_Error( 'wcfp_nc_ref', 'Elige la factura o boleta que modifica la nota de credito.' );
		}
		if ( '' === (string) $ref->folio ) {
			return new WP_Error( 'wcfp_nc_folio', 'El documento referenciado no tiene folio. Editalo o vuelve a adjuntarlo indicando su folio.' );
		}
		$types   = wcfp_types();
		$ref_dte = (int) $types[ $ref->tipo ]['dte'];
		$motivo  = trim( (string) ( $in['motivo'] ?? '' ) );
		$mode    = ( 'parcial' === ( $in['mode'] ?? '' ) ) ? 'parcial' : 'total';

		$body['references'] = array(
			array(
				'document_type' => (string) $ref_dte,
				'folio'         => (string) $ref->folio,
				'date'          => WCFP_Documents::doc_date( $ref ),
				'reason'        => substr( '' !== $motivo ? $motivo : ( 'total' === $mode ? 'Anula documento' : 'Devolucion parcial' ), 0, 90 ),
				'code'          => 'total' === $mode ? 1 : 3,
			),
		);

		if ( 'total' === $mode ) {
			$body['idempotency_key'] = self::idempotency_key( $order, 'nc-total-' . $ref->id );
			return $body;
		}

		$gross = round( (float) ( $in['amount'] ?? 0 ), wc_get_price_decimals() );
		if ( $gross <= 0 ) {
			return new WP_Error( 'wcfp_nc_amount', 'Indica el monto (con IVA) a acreditar.' );
		}
		$exempt = in_array( $ref_dte, array( 34, 41 ), true );
		$net    = $exempt ? $gross : round( $gross / 1.19, 4 );

		$body['details'] = array(
			array(
				'name'     => substr( ( '' !== $motivo ? $motivo : 'Devolucion' ) . ' - pedido #' . $order->get_order_number(), 0, 80 ),
				'price'    => $net,
				'quantity' => 1,
			),
		);
		if ( ! $exempt ) {
			// Fija el total exacto con IVA (Wasabil solo ajusta el redondeo).
			$body['total_amount'] = (int) round( $gross );
		}
		$refund_id               = absint( $in['refund_id'] ?? 0 );
		$suffix                  = $refund_id ? 'nc-r' . $refund_id : 'nc-' . $ref->id . '-' . (int) round( $gross );
		$body['idempotency_key'] = self::idempotency_key( $order, $suffix );
		return $body;
	}

	/**
	 * Emite un documento en Wasabil para el pedido.
	 *
	 * @param WC_Order $order Pedido.
	 * @param string   $tipo  Tipo.
	 * @param array    $in    Datos del formulario; send_email (correo propio al adjuntar).
	 * @return array|WP_Error [ message, uuid, status ]
	 */
	public static function emit( $order, $tipo, array $in = array() ) {
		if ( ! self::has_api() ) {
			return new WP_Error( 'wcfp_wasabil_off', 'Activa la integracion y guarda el token de Wasabil.' );
		}
		if ( 'nota_credito' !== $tipo && self::has_tax_document( $order, $tipo ) ) {
			return new WP_Error( 'wcfp_already', 'Este pedido ya tiene una ' . strtolower( wcfp_label( $tipo ) ) . ' emitida o en proceso.' );
		}

		$body = self::build_body( $order, $tipo, $in );
		if ( is_wp_error( $body ) ) {
			return $body;
		}
		$body = apply_filters( 'wcfp_wasabil_document_body', $body, $order, $tipo, $in );

		$doc = WCFP_Wasabil_API::create_document( $body );
		if ( is_wp_error( $doc ) ) {
			$order->add_order_note( 'Wasabil: no se pudo emitir la ' . strtolower( wcfp_label( $tipo ) ) . '. ' . $doc->get_error_message(), false, true );
			return $doc;
		}

		$uuid = (string) $doc['uuid'];
		self::set_pending(
			$order,
			$uuid,
			array(
				'tipo'       => $tipo,
				'ref_id'     => absint( $in['ref_id'] ?? 0 ),
				'refund_id'  => absint( $in['refund_id'] ?? 0 ),
				'motivo'     => sanitize_text_field( (string) ( $in['motivo'] ?? '' ) ),
				'send_email' => ! empty( $in['send_email'] ),
				'status'     => isset( $doc['status_id'] ) ? (int) $doc['status_id'] : WCFP_Wasabil_API::STATUS_PROCESSING,
				'error'      => '',
				'created'    => time(),
				'total'      => isset( $doc['current_ntotal'] ) ? $doc['current_ntotal'] : null,
			)
		);
		$total_txt = isset( $doc['current_ntotal'] ) ? ' Total: ' . wp_strip_all_tags( wc_price( $doc['current_ntotal'], array( 'currency' => 'CLP' ) ) ) . '.' : '';
		$order->add_order_note( 'Wasabil: ' . wcfp_label( $tipo ) . ' enviada a emision.' . $total_txt . ' Esperando respuesta del SII.', false, true );

		$result = self::process_document( $doc, $order );
		if ( ! is_wp_error( $result ) && 'attached' === $result['state'] ) {
			return array( 'message' => $result['message'], 'uuid' => $uuid, 'status' => WCFP_Wasabil_API::STATUS_ISSUED );
		}
		self::schedule_poll( $order->get_id(), $uuid, 0 );

		return array(
			'message' => wcfp_label( $tipo ) . ' enviada a Wasabil. Se adjuntara sola cuando el SII la acepte (normalmente en segundos o minutos).',
			'uuid'    => $uuid,
			'status'  => isset( $doc['status_id'] ) ? (int) $doc['status_id'] : WCFP_Wasabil_API::STATUS_PROCESSING,
		);
	}

	/**
	 * ¿El pedido ya tiene factura o boleta (adjunta o en proceso)?
	 *
	 * @param WC_Order $order Pedido.
	 * @param string   $tipo  Tipo a emitir (se bloquea cualquiera de los dos).
	 * @return bool
	 */
	public static function has_tax_document( $order, $tipo = '' ) {
		foreach ( WCFP_Documents::for_order( $order->get_id() ) as $d ) {
			if ( in_array( $d->tipo, array( 'factura', 'boleta' ), true ) ) {
				return true;
			}
		}
		foreach ( self::get_pending( $order ) as $p ) {
			if ( in_array( $p['tipo'], array( 'factura', 'boleta' ), true ) && WCFP_Wasabil_API::STATUS_FAILED !== (int) $p['status'] ) {
				return true;
			}
		}
		return false;
	}

	/* ---------------------------------------------------------------
	   Pendientes
	   --------------------------------------------------------------- */

	/**
	 * Emisiones en curso del pedido.
	 *
	 * @param WC_Order $order Pedido.
	 * @return array uuid => datos.
	 */
	public static function get_pending( $order ) {
		$p = $order->get_meta( self::PENDING_META, true );
		return is_array( $p ) ? $p : array();
	}

	/**
	 * Guarda (o borra, con null) una emisión en curso.
	 *
	 * @param WC_Order   $order Pedido.
	 * @param string     $uuid  UUID.
	 * @param array|null $data  Datos.
	 */
	public static function set_pending( $order, $uuid, $data ) {
		$p      = self::get_pending( $order );
		$exists = isset( $p[ $uuid ] );
		if ( null === $data ) {
			unset( $p[ $uuid ] );
			foreach ( $order->get_meta( self::UUID_META, false ) as $meta ) {
				if ( $meta->value === $uuid ) {
					$order->delete_meta_data_by_mid( $meta->id );
				}
			}
		} else {
			$p[ $uuid ] = isset( $p[ $uuid ] ) ? array_merge( $p[ $uuid ], $data ) : $data;
			if ( ! $exists ) {
				$order->add_meta_data( self::UUID_META, $uuid, false );
			}
		}
		if ( $p ) {
			$order->update_meta_data( self::PENDING_META, $p );
		} else {
			$order->delete_meta_data( self::PENDING_META );
		}
		$order->save();
	}

	/**
	 * Pedido que tiene en curso un uuid.
	 *
	 * @param string $uuid UUID.
	 * @return WC_Order|null
	 */
	public static function order_by_uuid( $uuid ) {
		$uuid = (string) $uuid;
		if ( '' === $uuid ) {
			return null;
		}
		$hpos = class_exists( '\Automattic\WooCommerce\Utilities\OrderUtil' ) && \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled();
		if ( $hpos ) {
			$orders = wc_get_orders(
				array(
					'limit'      => 1,
					'type'       => 'shop_order',
					'meta_query' => array( // phpcs:ignore WordPress.DB.SlowDBQuery
						array(
							'key'   => self::UUID_META,
							'value' => $uuid,
						),
					),
				)
			);
			return $orders ? $orders[0] : null;
		}
		$ids = get_posts(
			array(
				'post_type'      => 'shop_order',
				'post_status'    => 'any',
				'posts_per_page' => 1,
				'fields'         => 'ids',
				'meta_key'       => self::UUID_META, // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value'     => $uuid, // phpcs:ignore WordPress.DB.SlowDBQuery
			)
		);
		return $ids ? wc_get_order( $ids[0] ) : null;
	}

	/**
	 * Programa una consulta de estado.
	 *
	 * @param int    $order_id Pedido.
	 * @param string $uuid     UUID.
	 * @param int    $attempt  Intento.
	 */
	public static function schedule_poll( $order_id, $uuid, $attempt ) {
		$delays = self::POLL_DELAYS;
		if ( $attempt >= count( $delays ) ) {
			return;
		}
		$args = array( (int) $order_id, (string) $uuid, (int) $attempt );
		if ( ! wp_next_scheduled( self::POLL_HOOK, $args ) ) {
			wp_schedule_single_event( time() + $delays[ $attempt ], self::POLL_HOOK, $args );
		}
	}

	/**
	 * Consulta programada del estado de una emisión (respaldo del webhook).
	 *
	 * @param int    $order_id Pedido.
	 * @param string $uuid     UUID.
	 * @param int    $attempt  Intento.
	 */
	public static function poll( $order_id, $uuid, $attempt = 0 ) {
		$res = self::check( $order_id, $uuid );
		if ( is_wp_error( $res ) || in_array( $res['state'], array( 'waiting', 'error' ), true ) ) {
			self::schedule_poll( $order_id, $uuid, (int) $attempt + 1 );
		}
	}

	/**
	 * Revisa ahora el estado de una emisión y adjunta el PDF si ya está.
	 *
	 * @param int    $order_id Pedido.
	 * @param string $uuid     UUID.
	 * @return array|WP_Error
	 */
	public static function check( $order_id, $uuid ) {
		$order = wc_get_order( $order_id );
		if ( ! $order ) {
			return new WP_Error( 'wcfp_order', 'Pedido no encontrado.' );
		}
		$pending = self::get_pending( $order );
		if ( ! isset( $pending[ $uuid ] ) ) {
			return array( 'state' => 'done', 'message' => 'Esta emision ya no esta pendiente.' );
		}
		$doc = WCFP_Wasabil_API::get_document( $uuid );
		if ( is_wp_error( $doc ) ) {
			return $doc;
		}
		return self::process_document( $doc, $order );
	}

	/**
	 * Reintenta emitir un documento Fallido o Pendiente.
	 *
	 * @param WC_Order $order Pedido.
	 * @param string   $uuid  UUID.
	 * @return array|WP_Error
	 */
	public static function retry( $order, $uuid ) {
		$pending = self::get_pending( $order );
		if ( ! isset( $pending[ $uuid ] ) ) {
			return new WP_Error( 'wcfp_pending', 'Esta emision ya no esta pendiente.' );
		}
		$doc = WCFP_Wasabil_API::issue( $uuid );
		if ( is_wp_error( $doc ) ) {
			return $doc;
		}
		self::set_pending( $order, $uuid, array( 'status' => WCFP_Wasabil_API::STATUS_PROCESSING, 'error' => '' ) );
		$order->add_order_note( 'Wasabil: se reintento la emision de la ' . strtolower( wcfp_label( $pending[ $uuid ]['tipo'] ) ) . '.', false, true );
		self::schedule_poll( $order->get_id(), $uuid, 0 );
		return array( 'state' => 'waiting', 'message' => 'Reenviado a emision.' );
	}

	/**
	 * Descarta una emisión pendiente (solo en el pedido; no toca Wasabil).
	 *
	 * @param WC_Order $order Pedido.
	 * @param string   $uuid  UUID.
	 */
	public static function dismiss( $order, $uuid ) {
		self::set_pending( $order, $uuid, null );
		$order->add_order_note( 'Wasabil: se descarto el seguimiento de la emision ' . $uuid . '.', false, true );
	}

	/**
	 * Procesa un documento de Wasabil (respuesta, webhook o consulta).
	 *
	 * @param array         $doc   Documento.
	 * @param WC_Order|null $order Pedido (si se conoce).
	 * @return array|WP_Error [ state: attached|duplicate|waiting|failed|ignored, message ]
	 */
	public static function process_document( array $doc, $order = null ) {
		$uuid = isset( $doc['uuid'] ) ? (string) $doc['uuid'] : '';
		if ( '' === $uuid ) {
			return new WP_Error( 'wcfp_wasabil_fmt', 'Documento sin uuid.' );
		}
		if ( ! empty( $doc['received'] ) ) {
			return array( 'state' => 'ignored', 'message' => 'Documento recibido (de proveedor): se ignora.' );
		}
		$existing = WCFP_Documents::find_by_uuid( $uuid );
		if ( ! $order ) {
			$order = self::order_by_uuid( $uuid );
		}
		if ( ! $order && $existing ) {
			$order = wc_get_order( (int) $existing->order_id );
		}
		if ( ! $order && ! empty( $doc['invoice_reference'] ) ) {
			$order = wcfp_find_order( $doc['invoice_reference'] );
		}
		if ( ! $order ) {
			return array( 'state' => 'ignored', 'message' => 'Documento sin pedido asociado (invoice_reference "' . ( $doc['invoice_reference'] ?? '' ) . '").' );
		}
		$pending = self::get_pending( $order );
		$p       = isset( $pending[ $uuid ] ) ? $pending[ $uuid ] : null;
		if ( $existing ) {
			if ( $p ) {
				self::set_pending( $order, $uuid, null );
			}
			return array( 'state' => 'duplicate', 'message' => 'El documento ya estaba adjunto.', 'document_id' => (int) $existing->id );
		}

		$tipo   = wcfp_type_from_dte( $doc['sii_document_type_id'] ?? 0 );
		$tipo   = $p ? $p['tipo'] : $tipo;
		$status = (int) ( $doc['status_id'] ?? 0 );

		if ( '' === $tipo ) {
			return array( 'state' => 'ignored', 'message' => 'Tipo de documento ' . (int) ( $doc['sii_document_type_id'] ?? 0 ) . ' no se adjunta a pedidos.' );
		}

		if ( WCFP_Wasabil_API::STATUS_FAILED === $status ) {
			$err = trim( ( $doc['display_error'] ?? '' ) . ( ! empty( $doc['error_code'] ) ? ' (' . $doc['error_code'] . ')' : '' ) );
			if ( $p && ( WCFP_Wasabil_API::STATUS_FAILED !== (int) $p['status'] || $p['error'] !== $err ) ) {
				self::set_pending( $order, $uuid, array( 'status' => $status, 'error' => $err ) );
				$order->add_order_note( 'Wasabil: la ' . strtolower( wcfp_label( $tipo ) ) . ' fue rechazada. ' . $err . ' Corrige y usa "Reintentar" en el pedido.', false, true );
			}
			return array( 'state' => 'failed', 'message' => 'Emision fallida: ' . $err );
		}

		if ( WCFP_Wasabil_API::STATUS_ISSUED !== $status ) {
			if ( $p && (int) $p['status'] !== $status ) {
				self::set_pending( $order, $uuid, array( 'status' => $status ) );
			}
			return array( 'state' => 'waiting', 'message' => 'Estado en Wasabil: ' . WCFP_Wasabil_API::status_label( $status ) . '.' );
		}

		// Emitido: descargar y adjuntar.
		$bytes = WCFP_Wasabil_API::download_pdf( $doc );
		if ( is_wp_error( $bytes ) ) {
			return array( 'state' => 'error', 'message' => $bytes->get_error_message() );
		}

		$ref_id = $p ? (int) $p['ref_id'] : 0;
		$motivo = $p ? $p['motivo'] : '';
		if ( 'nota_credito' === $tipo && ! empty( $doc['references'] ) && is_array( $doc['references'] ) ) {
			foreach ( $doc['references'] as $r ) {
				if ( ! $ref_id && ! empty( $r['folio'] ) ) {
					foreach ( WCFP_Documents::for_order( $order->get_id() ) as $d ) {
						if ( 'nota_credito' !== $d->tipo && (string) $d->folio === (string) $r['folio'] ) {
							$ref_id = (int) $d->id;
							break;
						}
					}
				}
				if ( '' === $motivo && ! empty( $r['reason'] ) ) {
					$motivo = (string) $r['reason'];
				}
			}
		}

		$result = WCFP_Documents::create_from_bytes(
			$order,
			$bytes,
			array(
				'tipo'         => $tipo,
				'folio'        => (string) ( $doc['folio'] ?? '' ),
				'source'       => $p ? 'emitido' : 'webhook',
				'ref_id'       => $ref_id,
				'refund_id'    => $p ? (int) $p['refund_id'] : 0,
				'motivo'       => $motivo,
				'send_email'   => $p ? ! empty( $p['send_email'] ) : (bool) (int) wcfp_opt( 'wasabil_webhook_email', 1 ),
				'wasabil_uuid' => $uuid,
				'doc_date'     => (string) ( $doc['document_date'] ?? '' ),
			)
		);

		if ( is_wp_error( $result ) ) {
			if ( 'wcfp_duplicate' === $result->get_error_code() ) {
				$data = $result->get_error_data();
				if ( ! empty( $data['id'] ) ) {
					global $wpdb;
					$wpdb->update( wcfp_table(), array( 'wasabil_uuid' => $uuid ), array( 'id' => (int) $data['id'] ) );
				}
				if ( $p ) {
					self::set_pending( $order, $uuid, null );
				}
				return array( 'state' => 'duplicate', 'message' => $result->get_error_message() );
			}
			return array( 'state' => 'error', 'message' => $result->get_error_message() );
		}

		if ( $p ) {
			self::set_pending( $order, $uuid, null );
		}
		return array( 'state' => 'attached', 'message' => $result['message'], 'document_id' => $result['id'] );
	}

	/* ---------------------------------------------------------------
	   Importar por folio (emitido directamente en Wasabil)
	   --------------------------------------------------------------- */

	/**
	 * Trae de Wasabil un documento ya emitido y lo adjunta.
	 *
	 * @param WC_Order $order Pedido.
	 * @param string   $tipo  Tipo.
	 * @param string   $folio Folio.
	 * @param array    $args  ref_id, refund_id, motivo, send_email.
	 * @return array|WP_Error
	 */
	public static function import_by_folio( $order, $tipo, $folio, array $args = array() ) {
		if ( ! self::has_api() ) {
			return new WP_Error( 'wcfp_wasabil_off', 'Activa la integracion y guarda el token de Wasabil.' );
		}
		$types = wcfp_types();
		$dtes  = array( (int) $types[ $tipo ]['dte'] );
		// Tambien la variante exenta / afecta.
		$alt = array( 33 => 34, 34 => 33, 39 => 41, 41 => 39 );
		if ( isset( $alt[ $dtes[0] ] ) ) {
			$dtes[] = $alt[ $dtes[0] ];
		}
		$doc = null;
		foreach ( $dtes as $dte ) {
			$doc = WCFP_Wasabil_API::find_by_folio( $dte, $folio );
			if ( ! is_wp_error( $doc ) ) {
				break;
			}
		}
		if ( is_wp_error( $doc ) ) {
			return $doc;
		}
		if ( WCFP_Wasabil_API::STATUS_ISSUED !== (int) ( $doc['status_id'] ?? 0 ) ) {
			return new WP_Error( 'wcfp_wasabil_state', 'Ese documento esta en estado "' . WCFP_Wasabil_API::status_label( $doc['status_id'] ?? 0 ) . '" en Wasabil; todavia no tiene PDF.' );
		}
		$existing = WCFP_Documents::find_by_uuid( $doc['uuid'] );
		if ( $existing ) {
			return new WP_Error( 'wcfp_duplicate', 'Ese documento ya esta adjunto al pedido #' . $existing->order_id . '.' );
		}
		$bytes = WCFP_Wasabil_API::download_pdf( $doc );
		if ( is_wp_error( $bytes ) ) {
			return $bytes;
		}
		return WCFP_Documents::create_from_bytes(
			$order,
			$bytes,
			array_merge(
				$args,
				array(
					'tipo'         => $tipo,
					'folio'        => (string) $doc['folio'],
					'source'       => 'wasabil',
					'wasabil_uuid' => $doc['uuid'],
					'doc_date'     => (string) ( $doc['document_date'] ?? '' ),
				)
			)
		);
	}

	/* ---------------------------------------------------------------
	   Emisión automática
	   --------------------------------------------------------------- */

	/**
	 * Programa la emisión automática al cambiar de estado.
	 *
	 * @param int    $order_id Pedido.
	 * @param string $from     Estado anterior.
	 * @param string $to       Estado nuevo.
	 */
	public static function maybe_schedule_auto_emit( $order_id, $from, $to ) {
		$status = (string) wcfp_opt( 'wasabil_auto_status', '' );
		if ( '' === $status || $status !== $to || ! self::has_api() ) {
			return;
		}
		if ( ! wp_next_scheduled( self::AUTO_EMIT_HOOK, array( (int) $order_id ) ) ) {
			wp_schedule_single_event( time() + 5, self::AUTO_EMIT_HOOK, array( (int) $order_id ) );
		}
	}

	/**
	 * Emisión automática: boleta o factura según lo que eligió el cliente.
	 *
	 * @param int $order_id Pedido.
	 */
	public static function auto_emit( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order || ! self::has_api() || self::has_tax_document( $order ) ) {
			return;
		}
		$rec = self::receiver_data( $order );
		$res = self::emit( $order, $rec['tipo'], array( 'send_email' => (bool) (int) wcfp_opt( 'wasabil_webhook_email', 1 ) ) );
		if ( is_wp_error( $res ) && 'wcfp_wasabil_api' !== $res->get_error_code() ) {
			// Los errores de la API ya dejan su nota en emit().
			$order->add_order_note( 'Wasabil (emision automatica): ' . $res->get_error_message(), false, true );
		}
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
	 * Autoriza el webhook: token propio o firma HMAC de Wasabil.
	 *
	 * @param WP_REST_Request $request Petición.
	 * @return bool|WP_Error
	 */
	public static function check_token( $request ) {
		$given = (string) $request->get_param( 'token' );
		foreach ( array( 'x_wcfp_token', 'x_webhook_token' ) as $h ) {
			if ( '' === $given ) {
				$given = (string) $request->get_header( $h );
			}
		}
		if ( '' === $given && preg_match( '/^Bearer\s+(.+)$/i', (string) $request->get_header( 'authorization' ), $m ) ) {
			$given = trim( $m[1] );
		}
		if ( '' !== $given && hash_equals( self::token(), $given ) ) {
			return true;
		}
		if ( self::valid_signature( (string) $request->get_header( 'x_wasabil_signature' ), (string) $request->get_body() ) ) {
			return true;
		}
		return new WP_Error( 'wcfp_forbidden', 'Token o firma invalidos.', array( 'status' => 401 ) );
	}

	/**
	 * Verifica X-Wasabil-Signature: t=<ts>,v1=HMAC-SHA256(secreto, "<t>.<cuerpo>").
	 *
	 * @param string $header Cabecera.
	 * @param string $raw    Cuerpo crudo.
	 * @return bool
	 */
	public static function valid_signature( $header, $raw ) {
		$secret = (string) wcfp_opt( 'wasabil_webhook_secret', '' );
		if ( '' === $secret || '' === $header ) {
			return false;
		}
		$parts = array();
		foreach ( explode( ',', $header ) as $kv ) {
			$kv = explode( '=', trim( $kv ), 2 );
			if ( 2 === count( $kv ) ) {
				$parts[ $kv[0] ] = $kv[1];
			}
		}
		if ( empty( $parts['t'] ) || empty( $parts['v1'] ) || abs( time() - (int) $parts['t'] ) > 300 ) {
			return false;
		}
		return hash_equals( hash_hmac( 'sha256', $parts['t'] . '.' . $raw, $secret ), $parts['v1'] );
	}

	/**
	 * Procesa el webhook.
	 *
	 * Dos formatos:
	 *  1. El de Wasabil: el documento completo (uuid, sii_document_type_id,
	 *     status_id, folio, document_pdf_url, invoice_reference...). El pedido
	 *     se encuentra por la emisión en curso o por invoice_reference = n° de
	 *     pedido (si emites en la app de Wasabil, escribe el n° de pedido en
	 *     "Referencia" y se adjunta solo).
	 *  2. Genérico (Make, Zapier, n8n): order_number, tipo/tipo_dte, folio,
	 *     pdf_url o pdf_base64, referencia_folio y motivo para NC.
	 *
	 * @param WP_REST_Request $request Petición.
	 * @return WP_REST_Response
	 */
	public static function handle_webhook( $request ) {
		if ( ! self::is_enabled() ) {
			return self::reply( 503, 'La integracion con Wasabil esta desactivada en la tienda.' );
		}

		$raw_body = (string) $request->get_body();
		$params   = (array) $request->get_json_params();
		if ( ! $params ) {
			$params = (array) $request->get_body_params();
		}
		$params = array_merge( (array) $request->get_query_params(), $params );
		unset( $params['token'] );

		$doc = WCFP_Wasabil_API::unwrap_document( $params );
		if ( $doc && isset( $doc['sii_document_type_id'] ) ) {
			return self::handle_wasabil_document( $doc, $params );
		}
		return self::handle_generic( $params, $raw_body );
	}

	/**
	 * Webhook con el documento de Wasabil.
	 *
	 * @param array $doc    Documento.
	 * @param array $params Datos recibidos.
	 * @return WP_REST_Response
	 */
	private static function handle_wasabil_document( array $doc, array $params ) {
		self::log(
			array(
				'time'   => current_time( 'mysql' ),
				'keys'   => self::summarize(
					array(
						'uuid'                 => $doc['uuid'],
						'sii_document_type_id' => $doc['sii_document_type_id'] ?? '',
						'status_id'            => $doc['status_id'] ?? '',
						'folio'                => $doc['folio'] ?? '',
						'invoice_reference'    => $doc['invoice_reference'] ?? '',
					)
				),
				'binary' => false,
			)
		);
		$res = self::process_document( $doc );
		if ( is_wp_error( $res ) ) {
			return self::reply( 400, $res->get_error_message() );
		}
		// "error" (p. ej. no se pudo descargar el PDF): 500 para que Wasabil reintente.
		$code = 'error' === $res['state'] ? 500 : ( 'attached' === $res['state'] ? 201 : 200 );
		return self::reply( $code, $res['message'], array( 'state' => $res['state'] ) );
	}

	/**
	 * Webhook genérico (automatizaciones).
	 *
	 * @param array  $params   Datos.
	 * @param string $raw_body Cuerpo crudo.
	 * @return WP_REST_Response
	 */
	private static function handle_generic( array $params, $raw_body ) {
		$binary_pdf = ( false !== strpos( substr( $raw_body, 0, 1024 ), '%PDF' ) ) ? $raw_body : '';

		$order_ref = self::find_value( $params, array( 'order_id', 'orderId', 'order_number', 'orderNumber', 'woocommerce_order', 'pedido', 'numero_pedido', 'orden', 'external_id', 'externalId', 'external_reference', 'invoice_reference', 'referencia', 'reference' ) );
		if ( null === $order_ref ) {
			$text = self::find_value( $params, array( 'observaciones', 'observacion', 'glosa', 'comentario', 'comentarios', 'notas', 'notes', 'nota' ) );
			if ( is_string( $text ) && preg_match( '/(?:pedido|orden|order)\s*(?:n[°ºo]\.?\s*)?#?\s*(\d+)/i', $text, $m ) ) {
				$order_ref = $m[1];
			}
		}
		$order = null !== $order_ref ? wcfp_find_order( $order_ref ) : null;

		$tipo_raw = self::find_value( $params, array( 'tipo_dte', 'dte', 'sii_document_type_id', 'tipo', 'tipo_documento', 'document_type', 'documentType', 'type' ) );
		$tipo     = null !== $tipo_raw ? wcfp_normalize_type( $tipo_raw ) : '';
		$folio    = (string) self::find_value( $params, array( 'folio', 'numero', 'number', 'document_number', 'numero_documento' ) );

		self::log(
			array(
				'time'   => current_time( 'mysql' ),
				'keys'   => self::summarize( $params ),
				'binary' => '' !== $binary_pdf,
			)
		);

		if ( ! $order ) {
			return self::reply( 404, 'No se encontro el pedido' . ( null !== $order_ref ? ' "' . $order_ref . '"' : ' (no vino order_id / order_number / pedido)' ) . '.' );
		}
		if ( '' === $tipo ) {
			return self::reply( 400, 'Tipo de documento no reconocido (usa tipo=factura|boleta|nota_credito o tipo_dte=33|39|61).' );
		}

		$folio = substr( preg_replace( '/[^0-9A-Za-z\-]/', '', $folio ), 0, 40 );
		if ( $folio ) {
			$dup = WCFP_Documents::find_by_folio( $order->get_id(), $tipo, $folio );
			if ( $dup ) {
				return self::reply( 200, 'El documento ya estaba adjunto.', array( 'document_id' => (int) $dup->id, 'duplicate' => true ) );
			}
		}

		$ref_id = 0;
		if ( 'nota_credito' === $tipo ) {
			$others    = array_values(
				array_filter(
					WCFP_Documents::for_order( $order->get_id() ),
					function ( $d ) {
						return 'nota_credito' !== $d->tipo;
					}
				)
			);
			$ref_folio = (string) self::find_value( $params, array( 'referencia_folio', 'ref_folio', 'folio_referencia', 'reference_folio' ) );
			foreach ( $others as $d ) {
				if ( '' !== $ref_folio && (string) $d->folio === $ref_folio ) {
					$ref_id = (int) $d->id;
				}
			}
			if ( '' === $ref_folio && 1 === count( $others ) ) {
				$ref_id = (int) $others[0]->id;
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

		if ( '' !== $binary_pdf ) {
			$result = WCFP_Documents::create_from_bytes( $order, $binary_pdf, $args );
		} else {
			$bytes = self::extract_pdf( $params );
			if ( is_wp_error( $bytes ) && $folio && self::has_api() ) {
				$result = self::import_by_folio( $order, $tipo, $folio, $args );
			} elseif ( is_wp_error( $bytes ) ) {
				return self::reply( 400, $bytes->get_error_message() );
			} else {
				$result = WCFP_Documents::create_from_bytes( $order, $bytes, $args );
			}
		}

		if ( is_wp_error( $result ) ) {
			$data = $result->get_error_data();
			if ( 'wcfp_duplicate' === $result->get_error_code() ) {
				return self::reply( 200, $result->get_error_message(), array( 'document_id' => isset( $data['id'] ) ? (int) $data['id'] : 0, 'duplicate' => true ) );
			}
			return self::reply( 400, $result->get_error_message() );
		}
		return self::reply(
			201,
			$result['message'],
			array(
				'document_id' => $result['id'],
				'order_id'    => $order->get_id(),
				'email_sent'  => $result['email_sent'],
			)
		);
	}

	/**
	 * PDF de un payload genérico: base64 o URL.
	 *
	 * @param array $data Datos.
	 * @return string|WP_Error
	 */
	public static function extract_pdf( array $data ) {
		$b64 = self::find_value( $data, array( 'pdf_base64', 'pdfBase64', 'base64', 'pdf', 'file', 'archivo' ) );
		if ( is_string( $b64 ) && '' !== $b64 && ! preg_match( '#^https?://#i', $b64 ) ) {
			$raw = base64_decode( preg_replace( '#^data:application/pdf;base64,#i', '', $b64 ), true ); // phpcs:ignore
			if ( $raw && false !== strpos( substr( $raw, 0, 1024 ), '%PDF' ) ) {
				return $raw;
			}
		}
		$link = self::find_value( $data, array( 'pdf_url', 'pdfUrl', 'url_pdf', 'document_pdf_url', 'public_pdf_url', 'download_url', 'downloadUrl', 'pdf_link', 'url', 'link', 'pdf', 'file' ) );
		if ( is_string( $link ) && preg_match( '#^https?://#i', $link ) ) {
			$bytes = WCFP_Documents::download( $link );
			if ( is_wp_error( $bytes ) ) {
				return $bytes;
			}
			if ( false === strpos( substr( $bytes, 0, 1024 ), '%PDF' ) ) {
				return new WP_Error( 'wcfp_pdf_fmt', 'El enlace entregado no devolvio un PDF.' );
			}
			return $bytes;
		}
		return new WP_Error( 'wcfp_pdf_missing', 'No vino el PDF (pdf_url o pdf_base64).' );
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
			if ( isset( $data[ $k ] ) && is_scalar( $data[ $k ] ) && '' !== (string) $data[ $k ] ) {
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

	/**
	 * Respuesta del webhook (y registro del resultado).
	 *
	 * @param int    $status  HTTP.
	 * @param string $message Mensaje.
	 * @param array  $extra   Extra.
	 * @return WP_REST_Response
	 */
	private static function reply( $status, $message, array $extra = array() ) {
		$log = get_option( self::LOG_OPTION, array() );
		if ( is_array( $log ) && $log && ! isset( $log[0]['status'] ) ) {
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
	 * Resumen de campos recibidos (sin contenido largo), para diagnóstico.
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
				$s           = is_bool( $v ) ? ( $v ? 'true' : 'false' ) : (string) $v;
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
