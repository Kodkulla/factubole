<?php
/**
 * Almacenamiento de documentos (PDF + registro en la tabla).
 *
 * Todas las vías de entrada (subida manual, URL, Wasabil, webhook) pasan por
 * WCFP_Documents::create_from_file().
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Documentos.
 */
class WCFP_Documents {

	/** Tamaño máximo aceptado. */
	const MAX_BYTES = 52428800; // 50 MB.

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'wc_factura_pdf_auto_cleanup', array( __CLASS__, 'auto_cleanup' ) );
	}

	/* ---------------------------------------------------------------
	   Lectura
	   --------------------------------------------------------------- */

	/**
	 * Un documento por ID.
	 *
	 * @param int $id ID.
	 * @return object|null
	 */
	public static function get( $id ) {
		global $wpdb;
		$t = wcfp_table();
		return $wpdb->get_row( $wpdb->prepare( "SELECT * FROM $t WHERE id=%d", $id ) ); // phpcs:ignore
	}

	/**
	 * Documentos de un pedido.
	 *
	 * @param int    $order_id Pedido.
	 * @param string $tipo     Filtrar por tipo (opcional).
	 * @return object[]
	 */
	public static function for_order( $order_id, $tipo = '' ) {
		global $wpdb;
		$t = wcfp_table();
		if ( $tipo ) {
			return (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM $t WHERE order_id=%d AND tipo=%s ORDER BY uploaded_at DESC, id DESC", $order_id, $tipo ) ); // phpcs:ignore
		}
		return (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM $t WHERE order_id=%d ORDER BY uploaded_at DESC, id DESC", $order_id ) ); // phpcs:ignore
	}

	/**
	 * Cuenta documentos de un pedido.
	 *
	 * @param int $order_id Pedido.
	 * @return int
	 */
	public static function count_for_order( $order_id ) {
		global $wpdb;
		$t = wcfp_table();
		return (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM $t WHERE order_id=%d", $order_id ) ); // phpcs:ignore
	}

	/**
	 * Busca un documento por tipo + folio en un pedido.
	 *
	 * @param int    $order_id Pedido.
	 * @param string $tipo     Tipo.
	 * @param string $folio    Folio.
	 * @return object|null
	 */
	public static function find_by_folio( $order_id, $tipo, $folio ) {
		if ( '' === (string) $folio ) {
			return null;
		}
		global $wpdb;
		$t = wcfp_table();
		return $wpdb->get_row( $wpdb->prepare( "SELECT * FROM $t WHERE order_id=%d AND tipo=%s AND folio=%s LIMIT 1", $order_id, $tipo, $folio ) ); // phpcs:ignore
	}

	/**
	 * Busca un documento por su UUID de Wasabil.
	 *
	 * @param string $uuid UUID.
	 * @return object|null
	 */
	public static function find_by_uuid( $uuid ) {
		if ( '' === (string) $uuid ) {
			return null;
		}
		global $wpdb;
		$t = wcfp_table();
		return $wpdb->get_row( $wpdb->prepare( "SELECT * FROM $t WHERE wasabil_uuid=%s LIMIT 1", $uuid ) ); // phpcs:ignore
	}

	/**
	 * Fecha del documento (YYYY-MM-DD), con respaldo en la fecha de subida.
	 *
	 * @param object $doc Fila.
	 * @return string
	 */
	public static function doc_date( $doc ) {
		if ( ! empty( $doc->doc_date ) && '0000-00-00' !== $doc->doc_date ) {
			return $doc->doc_date;
		}
		return gmdate( 'Y-m-d', strtotime( $doc->uploaded_at ) );
	}

	/**
	 * Texto corto que identifica un documento ("Factura N° 123" o nombre de archivo).
	 *
	 * @param object $doc Fila.
	 * @return string
	 */
	public static function describe( $doc ) {
		$label = wcfp_label( $doc->tipo );
		return ! empty( $doc->folio ) ? $label . ' N° ' . $doc->folio : $label . ' (' . $doc->filename . ')';
	}

	/* ---------------------------------------------------------------
	   Creación
	   --------------------------------------------------------------- */

	/**
	 * Crea un documento a partir de un archivo temporal.
	 *
	 * @param WC_Order $order Pedido.
	 * @param string   $tmp   Ruta del archivo temporal (se mueve o elimina).
	 * @param array    $args  tipo, folio, source, ref_id, refund_id, motivo, send_email.
	 * @return array|WP_Error  [ id, filename, email_sent, email_error, message ]
	 */
	public static function create_from_file( $order, $tmp, array $args ) {
		$args = wp_parse_args(
			$args,
			array(
				'tipo'       => wcfp_tipo(),
				'folio'      => '',
				'source'     => 'manual',
				'ref_id'     => 0,
				'refund_id'  => 0,
				'motivo'     => '',
				'send_email' => false,
				'wasabil_uuid' => '',
				'doc_date'   => '',
				// null = usar el ajuste general; true / false = decidir en este adjunto.
				'compress'   => null,
			)
		);

		if ( ! $order instanceof WC_Order ) {
			self::cleanup_tmp( $tmp );
			return new WP_Error( 'wcfp_order', 'Pedido no encontrado.' );
		}
		if ( ! wcfp_is_type( $args['tipo'] ) ) {
			self::cleanup_tmp( $tmp );
			return new WP_Error( 'wcfp_tipo', 'Tipo de documento no valido.' );
		}

		$check = self::validate_pdf( $tmp );
		if ( is_wp_error( $check ) ) {
			self::cleanup_tmp( $tmp );
			return $check;
		}

		$order_id = $order->get_id();
		$tipo     = $args['tipo'];
		$folio    = substr( preg_replace( '/[^0-9A-Za-z\-]/', '', (string) $args['folio'] ), 0, 40 );

		if ( $folio ) {
			$dup = self::find_by_folio( $order_id, $tipo, $folio );
			if ( $dup ) {
				self::cleanup_tmp( $tmp );
				return new WP_Error( 'wcfp_duplicate', wcfp_label( $tipo ) . ' N° ' . $folio . ' ya esta adjunta a este pedido.', array( 'id' => (int) $dup->id ) );
			}
		}

		// Referencia (solo para notas de crédito, y debe ser del mismo pedido).
		$ref_id = 0;
		if ( 'nota_credito' === $tipo && $args['ref_id'] ) {
			$ref = self::get( absint( $args['ref_id'] ) );
			if ( $ref && (int) $ref->order_id === $order_id && 'nota_credito' !== $ref->tipo ) {
				$ref_id = (int) $ref->id;
			}
		}
		$refund_id = 0;
		if ( 'nota_credito' === $tipo && $args['refund_id'] ) {
			$refund = wc_get_order( absint( $args['refund_id'] ) );
			if ( $refund && 'shop_order_refund' === $refund->get_type() && (int) $refund->get_parent_id() === $order_id ) {
				$refund_id = $refund->get_id();
			}
		}

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';

		$slug     = str_replace( '_', '-', $tipo );
		$new_name = sanitize_file_name(
			$slug
			. ( $folio ? '-' . $folio : '' )
			. '-pedido-' . $order->get_order_number()
			. '-' . strtolower( wp_generate_password( 8, false, false ) )
			. '.pdf'
		);

		$file_array = array(
			'name'     => $new_name,
			'type'     => 'application/pdf',
			'tmp_name' => $tmp,
			'error'    => 0,
			'size'     => filesize( $tmp ),
		);

		$title         = wcfp_label( $tipo ) . ( $folio ? ' N° ' . $folio : '' ) . ' - Pedido #' . $order->get_order_number();
		$attachment_id = media_handle_sideload( $file_array, $order_id, $title );
		if ( is_wp_error( $attachment_id ) ) {
			self::cleanup_tmp( $tmp );
			return new WP_Error( 'wcfp_save', 'Error al guardar: ' . $attachment_id->get_error_message() );
		}

		$pdf_path = get_attached_file( $attachment_id );
		$filename = $pdf_path ? wp_basename( $pdf_path ) : $new_name;
		$do_compress = null === $args['compress'] ? (bool) (int) wcfp_opt( 'compress', 0 ) : (bool) $args['compress'];
		$comp_info   = false;
		$size_before = ( $pdf_path && file_exists( $pdf_path ) ) ? filesize( $pdf_path ) : 0;
		if ( $do_compress && $pdf_path && file_exists( $pdf_path ) ) {
			$comp_info = self::compress_file( $pdf_path );
			clearstatcache( true, $pdf_path );
		}
		$filesize = ( $pdf_path && file_exists( $pdf_path ) ) ? filesize( $pdf_path ) : 0;

		global $wpdb;
		$ok = $wpdb->insert(
			wcfp_table(),
			array(
				'order_id'      => $order_id,
				'attachment_id' => $attachment_id,
				'filename'      => $filename,
				'filesize'      => $filesize,
				'tipo'          => $tipo,
				'folio'         => $folio,
				'source'        => sanitize_key( $args['source'] ),
				'ref_id'        => $ref_id,
				'refund_id'     => $refund_id,
				'motivo'        => substr( sanitize_text_field( (string) $args['motivo'] ), 0, 255 ),
				'wasabil_uuid'  => substr( preg_replace( '/[^a-zA-Z0-9\-]/', '', (string) $args['wasabil_uuid'] ), 0, 64 ),
				'doc_date'      => preg_match( '/^\d{4}-\d{2}-\d{2}$/', (string) $args['doc_date'] ) ? $args['doc_date'] : current_time( 'Y-m-d' ),
				'uploaded_at'   => current_time( 'mysql' ),
				'email_sent'    => 0,
			),
			array( '%d', '%d', '%s', '%d', '%s', '%s', '%s', '%d', '%d', '%s', '%s', '%s', '%s', '%d' )
		);
		if ( false === $ok ) {
			wp_delete_attachment( $attachment_id, true );
			return new WP_Error( 'wcfp_db', 'Error en BD: ' . $wpdb->last_error );
		}
		$doc_id = (int) $wpdb->insert_id;

		$email_sent  = false;
		$email_error = '';
		if ( $args['send_email'] ) {
			$res = self::send_email( $doc_id );
			if ( true === $res ) {
				$email_sent = true;
			} else {
				$email_error = (string) $res;
			}
		}

		$doc_txt  = wcfp_label( $tipo ) . ( $folio ? ' N° ' . $folio : '' );
		$origin   = array(
			'manual'  => '',
			'url'     => ' (desde URL)',
			'wasabil' => ' (desde Wasabil)',
			'emitido' => ' (emitida en Wasabil)',
			'webhook' => ' (webhook Wasabil)',
		);
		$origin_t = isset( $origin[ $args['source'] ] ) ? $origin[ $args['source'] ] : '';
		$note     = $doc_txt . ' adjunta' . $origin_t . ': ' . $filename . '.';
		$comp_txt = '';
		if ( $do_compress ) {
			$comp_txt = $comp_info
				? ' Comprimido de ' . size_format( $size_before ) . ' a ' . size_format( $filesize ) . '.'
				: ' No se pudo comprimir (se dejo el original).';
			$note    .= $comp_txt;
		}
		if ( $ref_id ) {
			$note .= ' Referencia: ' . self::describe( self::get( $ref_id ) ) . '.';
		}
		if ( $args['send_email'] ) {
			$note .= $email_sent ? ' Correo enviado.' : ' ERROR correo: ' . $email_error;
		} else {
			$note .= ' Sin correo.';
		}
		$order->add_order_note( $note, false, true );

		if ( $args['send_email'] && ! $email_sent ) {
			$msg = $doc_txt . ' adjunta, pero el correo fallo: ' . $email_error;
		} elseif ( $email_sent ) {
			$msg = $doc_txt . ' adjunta y correo enviado correctamente.';
		} else {
			$msg = $doc_txt . ' adjunta correctamente.';
		}
		$msg .= $comp_txt;

		do_action( 'wcfp_document_created', $doc_id, $order, $args );

		return array(
			'id'          => $doc_id,
			'filename'    => $filename,
			'email_sent'  => $email_sent,
			'email_error' => $email_error,
			'message'     => $msg,
			'compressed'  => (bool) $comp_info,
			'size_before' => $size_before,
			'size_after'  => $filesize,
		);
	}

	/**
	 * Crea un documento desde bytes en memoria.
	 *
	 * @param WC_Order $order Pedido.
	 * @param string   $bytes Contenido del PDF.
	 * @param array    $args  Ver create_from_file().
	 * @return array|WP_Error
	 */
	public static function create_from_bytes( $order, $bytes, array $args ) {
		if ( ! is_string( $bytes ) || '' === $bytes ) {
			return new WP_Error( 'wcfp_empty', 'El PDF recibido esta vacio.' );
		}
		if ( strlen( $bytes ) > self::MAX_BYTES ) {
			return new WP_Error( 'wcfp_size', 'El archivo supera 50 MB.' );
		}
		require_once ABSPATH . 'wp-admin/includes/file.php';
		$tmp = wp_tempnam( 'wcfp.pdf' );
		if ( ! $tmp || false === file_put_contents( $tmp, $bytes ) ) { // phpcs:ignore
			return new WP_Error( 'wcfp_tmp', 'No se pudo escribir el archivo temporal.' );
		}
		return self::create_from_file( $order, $tmp, $args );
	}

	/**
	 * Descarga un PDF por URL y lo adjunta.
	 *
	 * @param WC_Order $order   Pedido.
	 * @param string   $url     URL del PDF.
	 * @param array    $args    Ver create_from_file().
	 * @param array    $headers Cabeceras HTTP extra.
	 * @return array|WP_Error
	 */
	public static function create_from_url( $order, $url, array $args, array $headers = array() ) {
		$bytes = self::download( $url, $headers );
		if ( is_wp_error( $bytes ) ) {
			return $bytes;
		}
		return self::create_from_bytes( $order, $bytes, $args );
	}

	/**
	 * Descarga un archivo remoto.
	 *
	 * @param string $url     URL.
	 * @param array  $headers Cabeceras.
	 * @param bool   $trusted Host de confianza (API configurada por el administrador): no aplica el filtro de URLs seguras.
	 * @return string|WP_Error
	 */
	public static function download( $url, array $headers = array(), $trusted = false ) {
		$url = esc_url_raw( trim( (string) $url ), array( 'http', 'https' ) );
		if ( ! $url ) {
			return new WP_Error( 'wcfp_url', 'URL no valida.' );
		}
		$fn  = $trusted ? 'wp_remote_get' : 'wp_safe_remote_get';
		$res = $fn(
			$url,
			array(
				'timeout'             => 45,
				'headers'             => $headers,
				'limit_response_size' => self::MAX_BYTES + 1,
				'redirection'         => 5,
			)
		);
		if ( is_wp_error( $res ) ) {
			return new WP_Error( 'wcfp_http', 'No se pudo descargar: ' . $res->get_error_message() );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		if ( $code < 200 || $code >= 300 ) {
			return new WP_Error( 'wcfp_http', 'La descarga respondio HTTP ' . $code . '.' );
		}
		return (string) wp_remote_retrieve_body( $res );
	}

	/**
	 * Valida que sea un PDF.
	 *
	 * @param string $path Ruta.
	 * @return true|WP_Error
	 */
	public static function validate_pdf( $path ) {
		if ( ! $path || ! is_readable( $path ) ) {
			return new WP_Error( 'wcfp_file', 'No se recibio el archivo.' );
		}
		$size = filesize( $path );
		if ( $size <= 0 ) {
			return new WP_Error( 'wcfp_file', 'El archivo esta vacio.' );
		}
		if ( $size > self::MAX_BYTES ) {
			return new WP_Error( 'wcfp_size', 'El archivo supera 50 MB.' );
		}
		$fh = fopen( $path, 'rb' ); // phpcs:ignore
		$head = $fh ? fread( $fh, 1024 ) : ''; // phpcs:ignore
		if ( $fh ) {
			fclose( $fh ); // phpcs:ignore
		}
		if ( false === strpos( (string) $head, '%PDF' ) ) {
			return new WP_Error( 'wcfp_notpdf', 'El archivo no es un PDF valido.' );
		}
		return true;
	}

	/**
	 * Borra un temporal.
	 *
	 * @param string $tmp Ruta.
	 */
	private static function cleanup_tmp( $tmp ) {
		if ( $tmp && file_exists( $tmp ) && ! is_uploaded_file( $tmp ) ) {
			wp_delete_file( $tmp );
		}
	}

	/* ---------------------------------------------------------------
	   Acciones
	   --------------------------------------------------------------- */

	/**
	 * Envía (o reenvía) el correo de un documento y guarda el resultado.
	 *
	 * @param int $doc_id Documento.
	 * @return true|string
	 */
	public static function send_email( $doc_id ) {
		global $wpdb;
		$doc = self::get( $doc_id );
		if ( ! $doc ) {
			return 'Documento no encontrado.';
		}
		$order = wc_get_order( (int) $doc->order_id );
		if ( ! $order ) {
			return 'Pedido no encontrado.';
		}
		$res = WCFP_Mailer::send( $order, $doc );
		if ( true === $res ) {
			$wpdb->update( wcfp_table(), array( 'email_sent' => 1, 'email_error' => null ), array( 'id' => $doc->id ) );
		} else {
			$wpdb->update( wcfp_table(), array( 'email_error' => (string) $res ), array( 'id' => $doc->id ) );
		}
		return $res;
	}

	/**
	 * Elimina un documento (archivo + registro).
	 *
	 * @param int  $doc_id   Documento.
	 * @param bool $add_note Añadir nota al pedido.
	 * @return bool
	 */
	public static function delete( $doc_id, $add_note = true ) {
		global $wpdb;
		$doc = self::get( $doc_id );
		if ( ! $doc ) {
			return false;
		}
		wp_delete_attachment( (int) $doc->attachment_id, true );
		$wpdb->delete( wcfp_table(), array( 'id' => $doc->id ) );
		// Las NC que apuntaban a este documento quedan sin referencia.
		$wpdb->update( wcfp_table(), array( 'ref_id' => 0 ), array( 'ref_id' => $doc->id ) );
		if ( $add_note ) {
			$order = wc_get_order( (int) $doc->order_id );
			if ( $order ) {
				$order->add_order_note( 'Documento eliminado: ' . self::describe( $doc ) . ' - ' . $doc->filename, false, true );
			}
		}
		do_action( 'wcfp_document_deleted', (int) $doc->id, (int) $doc->order_id );
		return true;
	}

	/**
	 * Limpieza automática diaria.
	 */
	public static function auto_cleanup() {
		$days = (int) wcfp_opt( 'delete_after_days', 0 );
		if ( $days <= 0 ) {
			return;
		}
		global $wpdb;
		$t     = wcfp_table();
		$limit = gmdate( 'Y-m-d H:i:s', current_time( 'timestamp' ) - $days * DAY_IN_SECONDS ); // phpcs:ignore
		$ids   = $wpdb->get_col( $wpdb->prepare( "SELECT id FROM $t WHERE uploaded_at < %s", $limit ) ); // phpcs:ignore
		foreach ( $ids as $id ) {
			self::delete( (int) $id, false );
		}
	}

	/**
	 * Ruta de Ghostscript, si existe.
	 *
	 * @return string
	 */
	public static function ghostscript_path() {
		if ( ! function_exists( 'shell_exec' ) || false !== stripos( (string) ini_get( 'disable_functions' ), 'shell_exec' ) ) {
			return '';
		}
		$gs = shell_exec( 'command -v gs 2>/dev/null' ); // phpcs:ignore
		return $gs ? trim( $gs ) : '';
	}

	/**
	 * Comprime un PDF con Ghostscript (si está disponible).
	 *
	 * @param string $path Ruta.
	 * @return bool
	 */
	public static function compress_file( $path ) {
		$gs = self::ghostscript_path();
		if ( ! $gs || ! file_exists( $path ) || ! function_exists( 'exec' ) ) {
			return false;
		}
		// printer = 300 dpi: conserva legible el timbre electronico (codigo PDF417)
		// de las facturas y boletas. ebook (150 dpi) y screen (72 dpi) ahorran mas
		// pero pueden dejar el timbre dificil de escanear.
		$quality = (string) wcfp_opt( 'compress_quality', 'printer' );
		$quality = in_array( $quality, array( 'printer', 'ebook', 'screen' ), true ) ? $quality : 'printer';
		$before  = filesize( $path );
		$tmp     = $path . '.tmp.pdf';
		@exec( escapeshellcmd( $gs ) . ' -sDEVICE=pdfwrite -dCompatibilityLevel=1.4 -dPDFSETTINGS=/' . $quality . ' -dNOPAUSE -dQUIET -dBATCH -sOutputFile=' . escapeshellarg( $tmp ) . ' ' . escapeshellarg( $path ) . ' 2>/dev/null' ); // phpcs:ignore
		$ok = false;
		if ( file_exists( $tmp ) && filesize( $tmp ) > 0 && filesize( $tmp ) < $before ) {
			$head = (string) file_get_contents( $tmp, false, null, 0, 1024 ); // phpcs:ignore
			$ok   = false !== strpos( $head, '%PDF' );
		}
		if ( $ok && @rename( $tmp, $path ) ) { // phpcs:ignore
			return array( 'before' => $before, 'after' => filesize( $path ) );
		}
		if ( file_exists( $tmp ) ) {
			wp_delete_file( $tmp );
		}
		return false;
	}
}
