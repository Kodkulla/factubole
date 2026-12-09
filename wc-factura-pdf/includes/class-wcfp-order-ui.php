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
		add_action( 'wp_ajax_wcfp_wasabil_emit', array( __CLASS__, 'ajax_wasabil_emit' ) );
		add_action( 'wp_ajax_wcfp_wasabil_check', array( __CLASS__, 'ajax_wasabil_check' ) );
		add_action( 'wp_ajax_wcfp_wasabil_retry', array( __CLASS__, 'ajax_wasabil_retry' ) );
		add_action( 'wp_ajax_wcfp_wasabil_dismiss', array( __CLASS__, 'ajax_wasabil_dismiss' ) );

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
		if ( WCFP_Wasabil::is_enabled() ) {
			wp_enqueue_script( 'wcfp-wasabil', WC_FACTURA_PDF_URL . 'assets/wasabil.js', array( 'jquery', 'wcfp-admin' ), WC_FACTURA_PDF_VERSION, true );
		}
	}

	/**
	 * Registra los metaboxes.
	 */
	public static function add_metabox() {
		foreach ( array_unique( array( 'shop_order', wc_factura_pdf_screen_id() ) ) as $screen ) {
			add_meta_box( 'wc_factura_pdf_metabox', '&#129534; Adjuntar boleta / factura / NC a mano', array( __CLASS__, 'render_metabox' ), $screen, 'side', 'high' );
			if ( WCFP_Wasabil::is_enabled() ) {
				add_meta_box( 'wcfp_wasabil_metabox', '&#9889; Emitir en Wasabil', array( __CLASS__, 'render_wasabil_metabox' ), $screen, 'normal', 'high' );
			}
		}
	}

	/**
	 * Tipo sugerido para el pedido (lo que eligió el cliente en el checkout).
	 *
	 * @param WC_Order $order Pedido.
	 * @return string
	 */
	public static function suggested_type( $order ) {
		$rec = WCFP_Wasabil::receiver_data( $order );
		return $rec['tipo_explicito'] ? $rec['tipo'] : wcfp_tipo();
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
		$sugg     = self::suggested_type( $order );
		?>
		<div id="wc-factura-pdf-wrap" class="wcfp-box" data-order-id="<?php echo esc_attr( $order_id ); ?>" style="--wcfp-color:<?php echo esc_attr( $color ); ?>;">
			<input type="hidden" id="wc_factura_pdf_nonce" value="<?php echo esc_attr( wp_create_nonce( 'wc_factura_pdf_ajax_' . $order_id ) ); ?>">

			<div id="wc-factura-pdf-list"><?php echo self::list_html( $order_id ); // phpcs:ignore ?></div>

			<label class="wcfp-lbl" for="wc-factura-tipo">Tipo de documento</label>
			<select id="wc-factura-tipo" class="wcfp-field">
				<?php foreach ( wcfp_types() as $key => $t ) : ?>
					<option value="<?php echo esc_attr( $key ); ?>" <?php selected( $sugg, $key ); ?>><?php echo esc_html( $t['label'] ); ?></option>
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
					<p class="wcfp-muted" style="margin:0 0 8px;">Para un documento que emitiste directamente en la app de Wasabil: escribe arriba su folio y el plugin lo busca y descarga el PDF. Tip: si al emitir pones el n&deg; de pedido en "Referencia", se adjunta solo.</p>
				</div>
			<?php endif; ?>

			<div id="wc-factura-pdf-progress" class="wcfp-progress" style="display:none;"><div id="wc-factura-pdf-bar"></div></div>

			<label class="wcfp-check">
				<input type="checkbox" id="wc-factura-send-email" value="1" checked> Enviar correo al cliente
			</label>
			<?php $gs_ok = '' !== WCFP_Documents::ghostscript_path(); ?>
			<label class="wcfp-check" <?php echo $gs_ok ? '' : 'title="Ghostscript no esta instalado en el servidor"'; ?>>
				<input type="checkbox" id="wc-factura-compress" value="1" <?php checked( $gs_ok && (int) wcfp_opt( 'compress', 0 ) ); ?> <?php disabled( ! $gs_ok ); ?>> Comprimir el PDF<?php echo $gs_ok ? '' : ' (no disponible en este servidor)'; ?>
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
			'compress'   => ! empty( $_POST['compress'] ),
		);
		$origen = sanitize_key( wp_unslash( $_POST['origen'] ?? 'file' ) );

		if ( 'url' === $origen ) {
			$args['source'] = 'url';
			$result         = WCFP_Documents::create_from_url( $order, esc_url_raw( wp_unslash( $_POST['url'] ?? '' ) ), $args );
		} elseif ( 'wasabil' === $origen ) {
			if ( '' === $args['folio'] ) {
				wp_send_json_error( 'Indica el folio del documento emitido en Wasabil.' );
			}
			$result = WCFP_Wasabil::import_by_folio( $order, $tipo, $args['folio'], $args );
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

	/* ---------------------------------------------------------------
	   Emitir en Wasabil
	   --------------------------------------------------------------- */

	/**
	 * Metabox "Emitir en Wasabil".
	 *
	 * @param WP_Post|WC_Order $post_or_order Objeto.
	 */
	public static function render_wasabil_metabox( $post_or_order ) {
		$order = ( $post_or_order instanceof WC_Order ) ? $post_or_order : wc_get_order( $post_or_order->ID );
		if ( ! $order ) {
			return;
		}
		$order_id = $order->get_id();
		if ( ! WCFP_Wasabil_API::has_token() ) {
			echo '<p>Falta el token de la API. <a href="' . esc_url( admin_url( 'admin.php?page=wc-factura-pdf&tab=wasabil' ) ) . '">Configurar Wasabil</a>.</p>';
			return;
		}
		$rec     = WCFP_Wasabil::receiver_data( $order );
		$has_tax = WCFP_Wasabil::has_tax_document( $order );
		$tipo    = $has_tax ? 'nota_credito' : self::suggested_type( $order );
		if ( 'factura' === $tipo ) {
			$rec = WCFP_Wasabil::complete_receiver( $rec );
		}
		$sii_labels = array( 'name' => 'razon social', 'giro' => 'giro', 'address' => 'direccion', 'comuna' => 'comuna' );
		$from_sii   = array_intersect_key( $sii_labels, array_flip( isset( $rec['sii'] ) ? (array) $rec['sii'] : array() ) );
		$comunas = WCFP_Wasabil_API::locations();
		$match   = '' !== $rec['comuna'] ? WCFP_Wasabil_API::match_comuna( $rec['comuna'] ) : null;
		$refunds = $order->get_refunds();
		?>
		<div id="wcfp-wasabil-wrap" class="wcfp-box wcfp-wbox" data-order-id="<?php echo esc_attr( $order_id ); ?>" data-has-tax="<?php echo $has_tax ? '1' : '0'; ?>" style="--wcfp-color:<?php echo esc_attr( wcfp_color() ); ?>;">
			<input type="hidden" id="wcfp_w_nonce" value="<?php echo esc_attr( wp_create_nonce( 'wc_factura_pdf_ajax_' . $order_id ) ); ?>">

			<div id="wcfp-w-pending"><?php echo self::pending_html( $order ); // phpcs:ignore ?></div>

			<div class="wcfp-wgrid">
				<div>
					<label class="wcfp-lbl" for="wcfp-w-tipo">Documento a emitir</label>
					<select id="wcfp-w-tipo" class="wcfp-field">
						<?php foreach ( wcfp_types() as $key => $t ) : ?>
							<option value="<?php echo esc_attr( $key ); ?>" <?php selected( $tipo, $key ); ?>><?php echo esc_html( $t['label'] . ' (' . $t['dte'] . ')' ); ?></option>
						<?php endforeach; ?>
					</select>
					<?php if ( $rec['tipo_explicito'] ) : ?>
						<p class="wcfp-muted">El cliente pidio <strong><?php echo esc_html( strtolower( wcfp_label( $rec['tipo'] ) ) ); ?></strong> en el checkout.</p>
					<?php endif; ?>
					<?php if ( $has_tax ) : ?>
						<p class="wcfp-muted">Este pedido ya tiene boleta o factura: solo se puede emitir una nota de credito.</p>
					<?php endif; ?>

					<div class="wcfp-w-sec" data-for="factura">
						<p class="wcfp-lbl">Receptor de la factura</p>
						<?php if ( $from_sii ) : ?>
							<p class="wcfp-muted">&#10003; Completado con los datos del SII: <?php echo esc_html( implode( ', ', $from_sii ) ); ?>. Revisalo antes de emitir.</p>
						<?php endif; ?>
						<label class="wcfp-lbl" for="wcfp-w-rut">RUT</label>
						<input type="text" id="wcfp-w-rut" class="wcfp-field" value="<?php echo esc_attr( $rec['rut'] ); ?>" placeholder="12.345.678-5">
						<?php if ( '' !== $rec['rut'] && ! wcfp_rut_valid( $rec['rut'] ) ) : ?>
							<span class="wcfp-err">RUT invalido: revisalo.</span>
						<?php endif; ?>
						<label class="wcfp-lbl" for="wcfp-w-name">Razon social</label>
						<input type="text" id="wcfp-w-name" class="wcfp-field" maxlength="100" value="<?php echo esc_attr( $rec['name'] ); ?>">
						<label class="wcfp-lbl" for="wcfp-w-giro">Giro</label>
						<input type="text" id="wcfp-w-giro" class="wcfp-field" maxlength="80" value="<?php echo esc_attr( $rec['giro'] ); ?>"<?php echo ! empty( $rec['giros'] ) ? ' list="wcfp-giros"' : ''; ?>>
						<?php if ( ! empty( $rec['giros'] ) ) : ?>
							<datalist id="wcfp-giros">
								<?php foreach ( $rec['giros'] as $g ) : ?>
									<option value="<?php echo esc_attr( $g ); ?>"></option>
								<?php endforeach; ?>
							</datalist>
							<?php if ( count( $rec['giros'] ) > 1 ) : ?>
								<span class="wcfp-muted">La empresa tiene <?php echo (int) count( $rec['giros'] ); ?> giros en el SII: elige otro en la lista si corresponde.</span>
							<?php endif; ?>
						<?php endif; ?>
						<label class="wcfp-lbl" for="wcfp-w-address">Direccion</label>
						<input type="text" id="wcfp-w-address" class="wcfp-field" maxlength="70" value="<?php echo esc_attr( $rec['address'] ); ?>">
						<label class="wcfp-lbl" for="wcfp-w-comuna">Comuna</label>
						<input type="text" id="wcfp-w-comuna" class="wcfp-field" list="wcfp-comunas" value="<?php echo esc_attr( $match ? $match['comuna'] : $rec['comuna'] ); ?>" autocomplete="off">
						<?php if ( $comunas ) : ?>
							<datalist id="wcfp-comunas">
								<?php foreach ( $comunas as $c ) : ?>
									<option value="<?php echo esc_attr( $c['comuna'] ); ?>"></option>
								<?php endforeach; ?>
							</datalist>
							<?php if ( '' !== $rec['comuna'] && ! $match ) : ?>
								<span class="wcfp-err">"<?php echo esc_html( $rec['comuna'] ); ?>" no es una comuna del SII: elige una de la lista.</span>
							<?php endif; ?>
						<?php endif; ?>
					</div>

					<label class="wcfp-lbl" for="wcfp-w-email">Correo del receptor</label>
					<input type="email" id="wcfp-w-email" class="wcfp-field" value="<?php echo esc_attr( $rec['email'] ); ?>">

					<div class="wcfp-w-sec" data-for="nota_credito">
						<p class="wcfp-lbl">Nota de credito</p>
						<label class="wcfp-lbl" for="wcfp-w-ref">Documento que modifica</label>
						<select id="wcfp-w-ref" class="wcfp-field"><?php echo self::wasabil_ref_options_html( $order_id ); // phpcs:ignore ?></select>
						<div class="wcfp-origins">
							<label><input type="radio" name="wcfp-w-mode" value="total" checked> Anula todo el documento</label>
							<label><input type="radio" name="wcfp-w-mode" value="parcial"> Devolucion parcial (monto)</label>
						</div>
						<div id="wcfp-w-partial" style="display:none;">
							<?php if ( $refunds ) : ?>
								<label class="wcfp-lbl" for="wcfp-w-refund">Reembolso</label>
								<select id="wcfp-w-refund" class="wcfp-field">
									<option value="0" data-amount="">&mdash; Ninguno &mdash;</option>
									<?php foreach ( $refunds as $refund ) : ?>
										<option value="<?php echo esc_attr( $refund->get_id() ); ?>" data-amount="<?php echo esc_attr( abs( (float) $refund->get_amount() ) ); ?>" data-reason="<?php echo esc_attr( $refund->get_reason() ); ?>">
											<?php echo esc_html( wp_strip_all_tags( wc_price( abs( (float) $refund->get_amount() ), array( 'currency' => $order->get_currency() ) ) ) . ( $refund->get_reason() ? ' - ' . $refund->get_reason() : '' ) ); ?>
										</option>
									<?php endforeach; ?>
								</select>
							<?php endif; ?>
							<label class="wcfp-lbl" for="wcfp-w-amount">Monto a acreditar (con IVA)</label>
							<input type="number" id="wcfp-w-amount" class="wcfp-field" min="1" step="1">
						</div>
						<label class="wcfp-lbl" for="wcfp-w-motivo">Motivo</label>
						<input type="text" id="wcfp-w-motivo" class="wcfp-field" maxlength="90" placeholder="Ej: Devolucion de producto">
					</div>
				</div>

				<div>
					<div class="wcfp-w-sec" data-for="factura boleta">
						<p class="wcfp-lbl">Detalle que se enviara</p>
						<?php echo self::lines_preview_html( $order ); // phpcs:ignore ?>
					</div>

					<label class="wcfp-check">
						<input type="checkbox" id="wcfp-w-send-email" value="1" <?php checked( (int) wcfp_opt( 'wasabil_webhook_email', 1 ), 1 ); ?>> Enviar mi correo con el PDF al cliente cuando se emita
					</label>
					<?php if ( (int) wcfp_opt( 'wasabil_send_email', 0 ) ) : ?>
						<p class="wcfp-muted">Wasabil tambien enviara su propio correo al receptor.</p>
					<?php endif; ?>

					<button type="button" id="wcfp-w-btn" class="button button-primary wcfp-btn">Emitir en Wasabil</button>
					<div id="wcfp-w-msg" class="wcfp-msg" style="display:none;"></div>
					<p class="wcfp-muted">Emitir usa un folio real y se informa al SII: revisa los datos antes. Si repites el clic no se emite dos veces.</p>
				</div>
			</div>
		</div>
		<?php
	}

	/**
	 * Vista previa de las líneas (precios con IVA incluido).
	 *
	 * @param WC_Order $order Pedido.
	 * @return string
	 */
	public static function lines_preview_html( $order ) {
		$lines = WCFP_Wasabil::build_details( $order );
		if ( is_wp_error( $lines ) ) {
			return '<p class="wcfp-err">' . esc_html( $lines->get_error_message() ) . '</p>';
		}
		$cur  = array( 'currency' => $order->get_currency() );
		$html = '<table class="widefat striped wcfp-lines"><thead><tr><th>Item</th><th>Cant.</th><th>Precio c/IVA</th></tr></thead><tbody>';
		foreach ( $lines as $l ) {
			$html .= '<tr><td>' . esc_html( $l['name'] ) . '</td><td>' . esc_html( wc_format_decimal( $l['quantity'] ) ) . '</td><td>' . wp_kses_post( wc_price( $l['price'], $cur ) ) . '</td></tr>';
		}
		$total = WCFP_Wasabil::lines_total( $lines );
		$html .= '</tbody><tfoot><tr><th colspan="2">Total</th><th>' . wp_kses_post( wc_price( $total, $cur ) ) . '</th></tr></tfoot></table>';
		if ( abs( $total - (float) $order->get_total() ) >= 1 ) {
			$html .= '<p class="wcfp-err">Ojo: el total del detalle no coincide con el total del pedido (' . wp_kses_post( wc_price( $order->get_total(), $cur ) ) . ').</p>';
		}
		$html .= '<p class="wcfp-muted">Se envian con IVA incluido (price_includes_taxes): Wasabil calcula el neto y el total del documento coincide con lo cobrado.</p>';
		return $html;
	}

	/**
	 * Documentos referenciables por una NC emitida en Wasabil (con folio).
	 *
	 * @param int $order_id Pedido.
	 * @return string
	 */
	public static function wasabil_ref_options_html( $order_id ) {
		$html = '';
		foreach ( WCFP_Documents::for_order( $order_id ) as $doc ) {
			if ( 'nota_credito' === $doc->tipo || '' === (string) $doc->folio ) {
				continue;
			}
			$html .= '<option value="' . esc_attr( $doc->id ) . '">' . esc_html( WCFP_Documents::describe( $doc ) ) . '</option>';
		}
		return '' === $html ? '<option value="0">&mdash; Adjunta primero la boleta o factura (con folio) &mdash;</option>' : $html;
	}

	/**
	 * Emisiones en curso.
	 *
	 * @param WC_Order $order Pedido.
	 * @return string
	 */
	public static function pending_html( $order ) {
		$pending = WCFP_Wasabil::get_pending( $order );
		if ( ! $pending ) {
			return '';
		}
		$html = '<p class="wcfp-lbl" style="margin-top:0;">En proceso en Wasabil</p><ul class="wcfp-list">';
		foreach ( $pending as $uuid => $p ) {
			$failed = WCFP_Wasabil_API::STATUS_FAILED === (int) $p['status'];
			$html  .= '<li class="wcfp-item wcfp-t-' . esc_attr( $p['tipo'] ) . '">';
			$html  .= '<span class="wcfp-badge">' . esc_html( wcfp_short_label( $p['tipo'] ) ) . '</span> ';
			$html  .= '<strong class="' . ( $failed ? 'wcfp-err' : '' ) . '">' . esc_html( WCFP_Wasabil_API::status_label( $p['status'] ) ) . '</strong>';
			$html  .= ' <span class="wcfp-muted">' . esc_html( date_i18n( 'd/m/Y H:i', (int) $p['created'] ) ) . ' &middot; ' . esc_html( substr( $uuid, 0, 8 ) ) . '</span>';
			if ( ! empty( $p['error'] ) ) {
				$html .= '<br><span class="wcfp-err">' . esc_html( $p['error'] ) . '</span>';
			}
			$html .= '<br><button type="button" class="button wcfp-mini wcfp-w-check" data-uuid="' . esc_attr( $uuid ) . '">Revisar estado</button> ';
			if ( $failed || WCFP_Wasabil_API::STATUS_PENDING === (int) $p['status'] ) {
				$html .= '<button type="button" class="button wcfp-mini wcfp-w-retry" data-uuid="' . esc_attr( $uuid ) . '">Reintentar</button> ';
			}
			$html .= '<button type="button" class="button wcfp-mini wcfp-danger wcfp-w-dismiss" data-uuid="' . esc_attr( $uuid ) . '" title="Dejar de seguir (no borra nada en Wasabil)">&times;</button>';
			$html .= '</li>';
		}
		return $html . '</ul>';
	}

	/**
	 * Respuesta AJAX de Wasabil (pendientes + lista de documentos).
	 *
	 * @param WC_Order $order   Pedido.
	 * @param string   $message Mensaje.
	 * @param array    $extra   Extra.
	 */
	private static function respond_wasabil( $order, $message, array $extra = array() ) {
		$order = wc_get_order( $order->get_id() );
		wp_send_json_success(
			array_merge(
				array(
					'message'      => $message,
					'pending_html' => self::pending_html( $order ),
					'list_html'    => self::list_html( $order->get_id() ),
					'ref_html'     => self::ref_options_html( $order->get_id() ),
					'wref_html'    => self::wasabil_ref_options_html( $order->get_id() ),
					'has_tax'      => WCFP_Wasabil::has_tax_document( $order ),
					'has_pending'  => (bool) WCFP_Wasabil::get_pending( $order ),
				),
				$extra
			)
		);
	}

	/**
	 * AJAX: emitir en Wasabil.
	 */
	public static function ajax_wasabil_emit() {
		$order = self::ajax_order();
		// phpcs:disable WordPress.Security.NonceVerification -- verificado en ajax_order().
		$tipo = sanitize_key( wp_unslash( $_POST['tipo'] ?? '' ) );
		if ( ! wcfp_is_type( $tipo ) ) {
			wp_send_json_error( 'Tipo de documento no valido.' );
		}
		$in = array( 'send_email' => ! empty( $_POST['send_email'] ) );
		foreach ( array( 'rut', 'name', 'giro', 'address', 'comuna', 'motivo', 'mode' ) as $k ) {
			if ( isset( $_POST[ $k ] ) ) {
				$in[ $k ] = sanitize_text_field( wp_unslash( $_POST[ $k ] ) );
			}
		}
		if ( isset( $_POST['email'] ) ) {
			$in['email'] = sanitize_email( wp_unslash( $_POST['email'] ) );
		}
		$in['ref_id']    = absint( $_POST['ref_id'] ?? 0 );
		$in['refund_id'] = absint( $_POST['refund_id'] ?? 0 );
		$in['amount']    = (float) wc_format_decimal( wp_unslash( $_POST['amount'] ?? 0 ) );
		// phpcs:enable

		$res = WCFP_Wasabil::emit( $order, $tipo, $in );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( $res->get_error_message() );
		}
		self::respond_wasabil( $order, $res['message'], array( 'attached' => WCFP_Wasabil_API::STATUS_ISSUED === (int) $res['status'] ) );
	}

	/**
	 * UUID enviado por AJAX.
	 *
	 * @return string
	 */
	private static function ajax_uuid() {
		return preg_replace( '/[^A-Za-z0-9\-]/', '', (string) wp_unslash( $_POST['uuid'] ?? '' ) ); // phpcs:ignore
	}

	/**
	 * AJAX: revisar estado.
	 */
	public static function ajax_wasabil_check() {
		$order = self::ajax_order();
		$res   = WCFP_Wasabil::check( $order->get_id(), self::ajax_uuid() );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( $res->get_error_message() );
		}
		self::respond_wasabil( $order, $res['message'], array( 'attached' => 'attached' === $res['state'] ) );
	}

	/**
	 * AJAX: reintentar emisión.
	 */
	public static function ajax_wasabil_retry() {
		$order = self::ajax_order();
		$res   = WCFP_Wasabil::retry( $order, self::ajax_uuid() );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( $res->get_error_message() );
		}
		self::respond_wasabil( $order, $res['message'] );
	}

	/**
	 * AJAX: dejar de seguir una emisión.
	 */
	public static function ajax_wasabil_dismiss() {
		$order = self::ajax_order();
		WCFP_Wasabil::dismiss( $order, self::ajax_uuid() );
		self::respond_wasabil( $order, 'Emision descartada del pedido.' );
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
