<?php
/**
 * Mi Cuenta: columna y sección de documentos en el pedido del cliente.
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Mi Cuenta.
 */
class WCFP_My_Account {

	/**
	 * Hooks.
	 */
	public static function init() {
		add_filter( 'woocommerce_my_account_my_orders_columns', array( __CLASS__, 'add_column' ) );
		add_action( 'woocommerce_my_account_my_orders_column_wcfp_docs', array( __CLASS__, 'column' ) );
		add_action( 'woocommerce_view_order', array( __CLASS__, 'section' ), 20 );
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
			if ( 'order-actions' === $k ) {
				$new['wcfp_docs'] = 'Documentos';
			}
			$new[ $k ] = $v;
		}
		if ( ! isset( $new['wcfp_docs'] ) ) {
			$new['wcfp_docs'] = 'Documentos';
		}
		return $new;
	}

	/**
	 * Contenido de la columna.
	 *
	 * @param WC_Order $order Pedido.
	 */
	public static function column( $order ) {
		$c = WCFP_Documents::count_for_order( $order->get_id() );
		if ( $c ) {
			$url = $order->get_view_order_url();
			echo '<a href="' . esc_url( $url ) . '#wcfp-section" style="color:' . esc_attr( wcfp_color() ) . ';font-weight:600;">&#128196; Ver (' . (int) $c . ')</a>';
		} else {
			echo '<span style="color:#ccc;">&#8212;</span>';
		}
	}

	/**
	 * Sección "Tus documentos" en ver pedido.
	 *
	 * @param int $order_id Pedido.
	 */
	public static function section( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order || ! is_user_logged_in() || (int) $order->get_customer_id() !== get_current_user_id() ) {
			return;
		}
		$docs = WCFP_Documents::for_order( $order_id );
		if ( empty( $docs ) ) {
			return;
		}
		$color = wcfp_color();
		$days  = (int) wcfp_opt( 'delete_after_days', 0 );
		?>
		<section id="wcfp-section" style="margin-top:30px;">
			<h2 style="color:<?php echo esc_attr( $color ); ?>;font-size:20px;border-bottom:2px solid <?php echo esc_attr( $color ); ?>;padding-bottom:8px;margin-bottom:16px;">&#128196; Tus documentos</h2>
			<table class="shop_table" style="width:100%;border-collapse:collapse;font-size:14px;">
				<thead><tr>
					<th style="padding:10px 14px;text-align:left;">Tipo</th>
					<th style="padding:10px 14px;text-align:left;">Documento</th>
					<th style="padding:10px 14px;text-align:center;">Fecha</th>
					<?php if ( $days > 0 ) : ?><th style="padding:10px 14px;text-align:center;">Disponible hasta</th><?php endif; ?>
					<th style="padding:10px 14px;text-align:center;">Descargar</th>
				</tr></thead>
				<tbody>
				<?php foreach ( $docs as $f ) : ?>
					<?php
					$path   = get_attached_file( (int) $f->attachment_id );
					$url    = wp_get_attachment_url( (int) $f->attachment_id );
					$ok     = $url && $path && file_exists( $path );
					$exp    = $days > 0 ? date_i18n( 'd/m/Y', strtotime( $f->uploaded_at ) + $days * DAY_IN_SECONDS ) : '';
					$is_nc  = 'nota_credito' === $f->tipo;
					$bcolor = $is_nc ? '#b32d2e' : $color;
					?>
					<tr>
						<td style="padding:10px 14px;"><span style="background:<?php echo esc_attr( $bcolor ); ?>;color:#fff;font-size:11px;padding:2px 7px;border-radius:3px;white-space:nowrap;"><?php echo esc_html( wcfp_label( $f->tipo ) ); ?></span></td>
						<td style="padding:10px 14px;font-size:13px;">
							<?php echo esc_html( ! empty( $f->folio ) ? 'N° ' . $f->folio : $f->filename ); ?>
							<?php
							if ( $is_nc && ! empty( $f->ref_id ) ) {
								$ref = WCFP_Documents::get( (int) $f->ref_id );
								if ( $ref ) {
									echo '<br><small style="color:#777;">Modifica: ' . esc_html( WCFP_Documents::describe( $ref ) ) . '</small>';
								}
							}
							?>
						</td>
						<td style="padding:10px 14px;text-align:center;"><?php echo esc_html( date_i18n( 'd/m/Y', strtotime( $f->uploaded_at ) ) ); ?></td>
						<?php if ( $days > 0 ) : ?><td style="padding:10px 14px;text-align:center;font-size:12px;color:#777;"><?php echo esc_html( $exp ); ?></td><?php endif; ?>
						<td style="padding:10px 14px;text-align:center;">
							<?php if ( $ok ) : ?>
								<a href="<?php echo esc_url( $url ); ?>" download target="_blank" rel="noopener" style="display:inline-block;padding:6px 14px;background:<?php echo esc_attr( $color ); ?>;color:#fff;border-radius:3px;text-decoration:none;font-size:13px;">&#11123; Descargar</a>
							<?php else : ?>
								<span style="color:#999;font-size:12px;">No disponible</span>
							<?php endif; ?>
						</td>
					</tr>
				<?php endforeach; ?>
				</tbody>
			</table>
			<?php if ( $days > 0 ) : ?>
				<p style="margin:10px 0 0;font-size:12px;color:#999;">&#8505; Los documentos estan disponibles <?php echo (int) $days; ?> dias. Tambi&eacute;n los encontraras en el correo que recibiste.</p>
			<?php endif; ?>
		</section>
		<?php
	}
}
