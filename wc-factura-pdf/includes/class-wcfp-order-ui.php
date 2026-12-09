<?php
/**
 * Interfaz en el pedido: metabox, AJAX y columna en la lista de pedidos.
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * UI del pedido.
 */
class WCFP_Order_UI {

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'add_meta_boxes', array( __CLASS__, 'add_metabox' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue' ) );

		add_action( 'wp_ajax_wcfp_attach', array( __CLASS__, 'ajax_attach' ) );
		add_action( 'wp_ajax_wcfp_resend', array( __CLASS__, 'ajax_resend' ) );
		add_action( 'wp_ajax_wcfp_delete', array( __CLASS__, 'ajax_delete' ) );

		add_filter( 'manage_edit-shop_order_columns', array( __CLASS__, 'add_column' ) );
		add_filter( 'manage_woocommerce_page_wc-orders_columns', array( __CLASS__, 'add_column' ) );
		add_action( 'manage_shop_order_posts_custom_column', array( __CLASS__, 'column_content' ), 10, 2 );
		add_action( 'manage_woocommerce_page_wc-orders_custom_column', array( __CLASS__, 'column_content' ), 10, 2 );
	}

	/**
	 * ¿Estamos en la pantalla de edición de pedido?
	 *
	 * @return bool
	 */
	private static function is_order_screen() {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen ) {
			return false;
		}
		return in_array( $screen->id, array( 'shop_order', wc_factura_pdf_screen_id(), 'woocommerce_page_wc-orders' ), true );
	}

	/**
	 * Scripts y estilos.
	 */
	public static function enqueue() {
		if ( ! self::is_order_screen() ) {
			return;
		}
		wp_enqueue_style( 'wcfp-admin', WC_FACTURA_PDF_URL . 'assets/admin.css', array(), WC_FACTURA_PDF_VERSION );
		wp_enqueue_script( 'wcfp-admin', WC_FACTURA_PDF_URL . 'assets/admin.js', array( 'jquery' ), WC_FACTURA_PDF_VERSION, true );
		wp_localize_script(
			'wcfp-admin',
			'wcfpData',
			array(
				'ajaxUrl' => admin_url( 'admin-ajax.php' ),
				'color'   => wcfp_color(),
				'i18n'    => array(
					'noFile'     => 'Ningun archivo seleccionado',
					'pickFile'   => 'Debes seleccionar un archivo PDF primero.',
					'onlyPdf'    => 'Solo se permiten archivos PDF.',
					'needUrl'    => 'Pega la URL del PDF.',
					'needFolio'  => 'Indica el folio del documento emitido en Wasabil.',
					'working'    => 'Procesando...',
					'attach'     => 'Adjuntar documento',
					'sending'    => 'Enviando...',
					'resend'     => 'Reenviar',
					'confirmDel' => 'Eliminar este documento del servidor?',
					'netError'   => 'Error de red: ',
					'unknown'    => 'Error desconocido.',
				),
			)
		);
	}

	/**
	 * Registra el metabox.
	 */
	public static function add_metabox() {
		foreach ( array_unique( array( 'shop_order', wc_factura_pdf_screen_id() ) ) as $screen ) {
			add_meta_box( 'wc_factura_pdf_metabox', '&#129534; Boleta / Factura / NC', array( __CLASS__, 'render_metabox' ), $screen, 'side', 'high' );
		}
	}

	/**
	 * Contenido del metabox.
	 *
	 * @param WP_Post|WC_Order $post_or_order Objeto.
	 */
	public static function render_metabox( $post_or_order ) {
		$order = ( $post_or_order instanceof WC_Order ) ? $post_or_order : wc_get_order( $post_or_order->ID );
		if ( ! $order ) {
			return;
		}
		$order_id = $order->get_id();
		$color    = wcfp_color();
		$wasabil  = WCFP_Wasabil::is_enabled();
		?>
		<div id="wc-factura-pdf-wrap" class="wcfp-box" data-order-id="<?php echo esc_attr( $order_id ); ?>" style="--wcfp-color:<?php echo esc_attr( $color ); ?>;">
			<input type="hidden" id="wc_factura_pdf_nonce" value="<?php echo esc_attr( wp_create_nonce( 'wc_factura_pdf_ajax_' . $order_id ) ); ?>">

			<div id="wc-factura-pdf-list"><?php echo self::list_html( $order_id ); // phpcs:ignore ?></div>

			<label class="wcfp-lbl" for="wc-factura-tipo">Tipo de documento</label>
			<select id="wc-factura-tipo" class="wcfp-field">
				<?php foreach ( wcfp_types() as $key => $t ) : ?>
					<option value="<?php echo esc_attr( $key ); ?>" <?php selected( wcfp_tipo(), $key ); ?>><?php echo esc_html( $t['label'] ); ?></option>
				<?php endforeach; ?>
			</select>

			<label class="wcfp-lbl" for="wc-factura-folio">Folio <span class="wcfp-muted">(opcional<?php echo $wasabil ? '; obligatorio para Wasabil' : ''; ?>)</span></label>
			<input type="text" id="wc-factura-folio" class="wcfp-field" placeholder="Ej: 12345" autocomplete="off">

			<div id="wcfp-nc-fields" style="display:none;">
				<label class="wcfp-lbl" for="wcfp-ref">Documento que modifica</label>
				<select id="wcfp-ref" class="wcfp-field"><?php echo self::ref_options_html( $order_id ); // phpcs:ignore ?></select>

				<?php $refunds = $order->get_refunds(); ?>
				<?php if ( $refunds ) : ?>
					<label class="wcfp-lbl" for="wcfp-refund">Reembolso asociado</label>
					<select id="wcfp-refund" class="wcfp-field">
						<option value="0">&mdash; Ninguno &mdash;</option>
						<?php foreach ( $refunds as $refund ) : ?>
							<?php $rd = $refund->get_date_created(); ?>
							<option value="<?php echo esc_attr( $refund->get_id() ); ?>">
								<?php echo esc_html( wp_strip_all_tags( wc_price( abs( (float) $refund->get_amount() ), array( 'currency' => $order->get_currency() ) ) ) . ( $rd ? ' - ' . $rd->date_i18n( 'd/m/Y' ) : '' ) . ( $refund->get_reason() ? ' - ' . $refund->get_reason() : '' ) ); ?>
							</option>
						<?php endforeach; ?>
					</select>
				<?php endif; ?>

				<label class="wcfp-lbl" for="wcfp-motivo">Motivo</label>
				<input type="text" id="wcfp-motivo" class="wcfp-field" maxlength="255" placeholder="Ej: Devolucion de producto">
			</div>

			<label class="wcfp-lbl">Origen del PDF</label>
			<div class="wcfp-origins">
				<label><input type="radio" name="wcfp-origen" value="file" checked> Archivo</label>
				<label><input type="radio" name="wcfp-origen" value="url"> URL</label>
				<?php if ( $wasabil ) : ?>
					<label><input type="radio" name="wcfp-origen" value="wasabil"> Wasabil</label>
				<?php endif; ?>
			</div>

			<div class="wcfp-origin-panel" data-origin="file">
				<label for="wc_factura_pdf_file" class="button wcfp-pick">&#128193; Elegir PDF</label>
				<span id="wc-factura-pdf-filename" class="wcfp-muted">Ningun archivo seleccionado</span>
				<input type="file" id="wc_factura_pdf_file" accept="application/pdf,.pdf" class="wcfp-hidden-file">
			</div>
			<div class="wcfp-origin-panel" data-origin="url" style="display:none;">
				<input type="url" id="wcfp-url" class="wcfp-field" placeholder="https://.../documento.pdf">
			</div>
			<?php if ( $wasabil ) : ?>
				<div class="wcfp-origin-panel" data-origin="wasabil" style="display:none;">
					<p class="wcfp-muted" style="margin:0 0 8px;">Emite el documento en Wasabil, escribe aqui su folio y el plugin descargara el PDF.</p>
				</div>
			<?php endif; ?>

			<div id="wc-factura-pdf-progress" class="wcfp-progress" style="display:none;"><div id="wc-factura-pdf-bar"></div></div>

			<label class="wcfp-check">
				<input type="checkbox" id="wc-factura-send-email" value="1" checked> Enviar correo al cliente
			</label>

			<button type="button" id="wc-factura-pdf-btn" class="button button-primary wcfp-btn">Adjuntar documento</button>
			<div id="wc-factura-pdf-msg" class="wcfp-msg" style="display:none;"></div>
			<p class="wcfp-muted" style="margin:8px 0 0;">El PDF queda en el servidor y disponible en "Mi cuenta" del cliente.</p>
		</div>
		<?php
	}

	/**
	 * Opciones del selector de documento referenciado (para NC).
	 *
	 * @param int $order_id Pedido.
	 * @return string
	 */
	public static function ref_options_html( $order_id ) {
		$html = '<option value="0">&mdash; Sin referencia &mdash;</option>';
		foreach ( WCFP_Documents::for_order( $order_id ) as $doc ) {
			if ( 'nota_credito' === $doc->tipo ) {
				continue;
			}
			$html .= '<option value="' . esc_attr( $doc->id ) . '">' . esc_html( WCFP_Documents::describe( $doc ) ) . '</option>';
		}
		return $html;
	}

	/**
	 * Lista de documentos del pedido.
	 *
	 * @param int $order_id Pedido.
	 * @return string
	 */
	public static function list_html( $order_id ) {
		$rows = WCFP_Documents::for_order( $order_id );
		if ( empty( $rows ) ) {
			return '<p class="wcfp-muted" style="margin:0 0 10px;">Aun no hay documentos adjuntos.</p>';
		}

		$html = '<p class="wcfp-lbl" style="margin-top:0;">Documentos adjuntos</p><ul class="wcfp-list">';
		foreach ( $rows as $f ) {
			$url  = wp_get_attachment_url( (int) $f->attachment_id );
			$size = $f->filesize ? ' &middot; ' . esc_html( wc_factura_pdf_format_bytes( $f->filesize ) ) : '';
			if ( $f->email_sent ) {
				$st = '<span class="wcfp-ok">&#10003; Enviado</span>';
			} elseif ( $f->email_error ) {
				$st = '<span class="wcfp-err" title="' . esc_attr( $f->email_error ) . '">&#10007; Error correo</span>';
			} else {
				$st = '<span class="wcfp-muted">Sin correo</span>';
			}
			$btn_label = $f->email_sent ? 'Reenviar' : 'Enviar';
			$resend    = '<button type="button" class="button wcfp-resend-btn wcfp-mini" data-fid="' . esc_attr( $f->id ) . '">' . $btn_label . '</button>';
			$delete    = '<button type="button" class="button wcfp-delete-btn wcfp-mini wcfp-danger" data-fid="' . esc_attr( $f->id ) . '" title="Eliminar">&#128465;</button>';

			$name = ! empty( $f->folio ) ? 'N° ' . $f->folio : $f->filename;

			$html .= '<li class="wcfp-item wcfp-t-' . esc_attr( $f->tipo ) . '">';
			$html .= '<span class="wcfp-badge">' . esc_html( wcfp_short_label( $f->tipo ) ) . '</span>';
			$html .= $url
				? '<a href="' . esc_url( $url ) . '" target="_blank" rel="noopener" title="' . esc_attr( $f->filename ) . '"><strong>' . esc_html( $name ) . '</strong></a>'
				: '<span class="wcfp-err">&#9888; ' . esc_html( $name ) . '</span>';
			if ( 'nota_credito' === $f->tipo && ! empty( $f->ref_id ) ) {
				$ref = WCFP_Documents::get( (int) $f->ref_id );
				if ( $ref ) {
					$html .= '<br><span class="wcfp-muted">Ref: ' . esc_html( WCFP_Documents::describe( $ref ) ) . '</span>';
				}
			}
			if ( ! empty( $f->motivo ) ) {
				$html .= '<br><span class="wcfp-muted">Motivo: ' . esc_html( $f->motivo ) . '</span>';
			}
			$html .= '<br><span class="wcfp-muted">' . esc_html( date_i18n( 'd/m/Y H:i', strtotime( $f->uploaded_at ) ) ) . $size;
			if ( 'manual' !== $f->source && ! empty( $f->source ) ) {
				$html .= ' &middot; ' . esc_html( 'webhook' === $f->source ? 'Wasabil (auto)' : ucfirst( $f->source ) );
			}
			$html .= '</span>';
			$html .= '<br>' . $st . ' ' . $resend . $delete . '</li>';
		}
		return $html . '</ul>';
	}

	/**
	 * Verifica nonce, permisos y pedido de una petición AJAX.
	 *
	 * @return WC_Order
	 */
	private static function ajax_order() {
		$order_id = absint( $_POST['order_id'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( ! $order_id ) {
			wp_send_json_error( 'ID de pedido invalido.' );
		}
		if ( ! check_ajax_referer( 'wc_factura_pdf_ajax_' . $order_id, 'nonce', false ) ) {
			wp_send_json_error( 'Nonce invalido. Recarga la pagina.' );
		}
		if ( ! current_user_can( 'edit_shop_orders' ) ) {
			wp_send_json_error( 'Sin permisos.' );
		}
		$order = wc_get_order( $order_id );
		if ( ! $order ) {
			wp_send_json_error( 'Pedido no encontrado.' );
		}
		return $order;
	}

	/**
	 * Respuesta estándar con la lista actualizada.
	 *
	 * @param int    $order_id Pedido.
	 * @param string $message  Mensaje.
	 */
	private static function respond( $order_id, $message ) {
		wp_send_json_success(
			array(
				'message'   => $message,
				'list_html' => self::list_html( $order_id ),
				'ref_html'  => self::ref_options_html( $order_id ),
			)
		);
	}

	/**
	 * AJAX: adjuntar documento (archivo, URL o Wasabil).
	 */
	public static function ajax_attach() {
		$order = self::ajax_order();
		// phpcs:disable WordPress.Security.NonceVerification -- verificado en ajax_order().
		$tipo = sanitize_key( wp_unslash( $_POST['tipo'] ?? '' ) );
		if ( ! wcfp_is_type( $tipo ) ) {
			$tipo = wcfp_tipo();
		}
		$args   = array(
			'tipo'       => $tipo,
			'folio'      => sanitize_text_field( wp_unslash( $_POST['folio'] ?? '' ) ),
			'ref_id'     => absint( $_POST['ref_id'] ?? 0 ),
			'refund_id'  => absint( $_POST['refund_id'] ?? 0 ),
			'motivo'     => sanitize_text_field( wp_unslash( $_POST['motivo'] ?? '' ) ),
			'send_email' => ! empty( $_POST['send_email'] ),
		);
		$origen = sanitize_key( wp_unslash( $_POST['origen'] ?? 'file' ) );

		if ( 'url' === $origen ) {
			$args['source'] = 'url';
			$result         = WCFP_Documents::create_from_url( $order, esc_url_raw( wp_unslash( $_POST['url'] ?? '' ) ), $args );
		} elseif ( 'wasabil' === $origen ) {
			if ( '' === $args['folio'] ) {
				wp_send_json_error( 'Indica el folio del documento emitido en Wasabil.' );
			}
			$args['source'] = 'wasabil';
			$bytes          = WCFP_Wasabil::fetch_pdf( $tipo, $args['folio'] );
			$result         = is_wp_error( $bytes ) ? $bytes : WCFP_Documents::create_from_bytes( $order, $bytes, $args );
		} else {
			if ( empty( $_FILES['pdf_file'] ) || UPLOAD_ERR_OK !== (int) $_FILES['pdf_file']['error'] ) {
				$code = isset( $_FILES['pdf_file']['error'] ) ? (int) $_FILES['pdf_file']['error'] : '?';
				wp_send_json_error( 'Error al recibir archivo (cod:' . $code . '). Revisa upload_max_filesize e intenta de nuevo.' );
			}
			$tmp = $_FILES['pdf_file']['tmp_name']; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
			if ( ! is_uploaded_file( $tmp ) ) {
				wp_send_json_error( 'Archivo no valido.' );
			}
			$args['source'] = 'manual';
			$result         = WCFP_Documents::create_from_file( $order, $tmp, $args );
		}
		// phpcs:enable

		if ( is_wp_error( $result ) ) {
			wp_send_json_error( $result->get_error_message() );
		}
		self::respond( $order->get_id(), $result['message'] );
	}

	/**
	 * AJAX: enviar / reenviar correo.
	 */
	public static function ajax_resend() {
		$order = self::ajax_order();
		$fid   = absint( $_POST['factura_id'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification
		$doc   = WCFP_Documents::get( $fid );
		if ( ! $doc || (int) $doc->order_id !== $order->get_id() ) {
			wp_send_json_error( 'Documento no encontrado.' );
		}
		$res = WCFP_Documents::send_email( $fid );
		if ( true !== $res ) {
			wp_send_json_error( 'Error: ' . $res );
		}
		$order->add_order_note( 'Correo enviado al cliente: ' . WCFP_Documents::describe( $doc ) . '.', false, true );
		self::respond( $order->get_id(), 'Correo enviado.' );
	}

	/**
	 * AJAX: eliminar documento.
	 */
	public static function ajax_delete() {
		$order = self::ajax_order();
		$fid   = absint( $_POST['factura_id'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification
		$doc   = WCFP_Documents::get( $fid );
		if ( ! $doc || (int) $doc->order_id !== $order->get_id() ) {
			wp_send_json_error( 'Documento no encontrado.' );
		}
		WCFP_Documents::delete( $fid );
		self::respond( $order->get_id(), 'Documento eliminado del servidor.' );
	}

	/**
	 * Columna en la lista de pedidos.
	 *
	 * @param array $cols Columnas.
	 * @return array
	 */
	public static function add_column( $cols ) {
		$new = array();
		foreach ( $cols as $k => $v ) {
			$new[ $k ] = $v;
			if ( 'order_status' === $k ) {
				$new['wcfp_col'] = 'Documentos';
			}
		}
		if ( ! isset( $new['wcfp_col'] ) ) {
			$new['wcfp_col'] = 'Documentos';
		}
		return $new;
	}

	/**
	 * Contenido de la columna.
	 *
	 * @param string       $col Columna.
	 * @param int|WC_Order $row Pedido.
	 */
	public static function column_content( $col, $row ) {
		if ( 'wcfp_col' !== $col ) {
			return;
		}
		$oid  = is_object( $row ) ? $row->get_id() : (int) $row;
		$docs = WCFP_Documents::for_order( $oid );
		if ( ! $docs ) {
			echo '<span style="color:#ccc;">&#8212;</span>';
			return;
		}
		$by = array();
		foreach ( $docs as $d ) {
			$by[ $d->tipo ] = isset( $by[ $d->tipo ] ) ? $by[ $d->tipo ] + 1 : 1;
		}
		$out = array();
		foreach ( $by as $tipo => $n ) {
			$color = 'nota_credito' === $tipo ? '#b32d2e' : wcfp_color();
			$out[] = '<span style="display:inline-block;margin:1px 2px 1px 0;padding:1px 6px;border-radius:3px;background:' . esc_attr( $color ) . ';color:#fff;font-size:11px;">' . esc_html( wcfp_short_label( $tipo ) ) . ( $n > 1 ? ' &times;' . (int) $n : '' ) . '</span>';
		}
		echo implode( '', $out ); // phpcs:ignore
	}
}
