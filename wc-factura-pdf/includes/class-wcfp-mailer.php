<?php
/**
 * Correo al cliente con el documento adjunto.
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Mailer.
 */
class WCFP_Mailer {

	/**
	 * Envía el correo de un documento.
	 *
	 * @param WC_Order $order Pedido.
	 * @param object   $doc   Fila de la tabla.
	 * @return true|string True o mensaje de error.
	 */
	public static function send( $order, $doc ) {
		$customer_email = $order->get_billing_email();
		if ( ! is_email( $customer_email ) ) {
			return 'Email de cliente no valido.';
		}
		$pdf_path = get_attached_file( (int) $doc->attachment_id );
		if ( ! $pdf_path || ! file_exists( $pdf_path ) ) {
			return 'PDF no encontrado en servidor.';
		}

		$body    = self::build_body( $order, $doc );
		$subject = self::subject( $order, $doc );

		$from_name    = (string) wcfp_opt( 'email_from_name', get_bloginfo( 'name' ) );
		$from_address = (string) wcfp_opt( 'email_from_address', get_option( 'admin_email' ) );
		$headers      = array( 'Content-Type: text/html; charset=UTF-8' );
		if ( is_email( $from_address ) ) {
			$headers[] = 'From: ' . wp_specialchars_decode( $from_name, ENT_QUOTES ) . ' <' . $from_address . '>';
			$headers[] = 'Reply-To: ' . $from_address;
		}

		$err = '';
		$cap = function ( $e ) use ( &$err ) {
			$err = $e->get_error_message();
		};
		add_action( 'wp_mail_failed', $cap );
		$sent = wp_mail( $customer_email, $subject, $body, $headers, array( $pdf_path ) );
		remove_action( 'wp_mail_failed', $cap );

		if ( $sent ) {
			return true;
		}
		return $err ? $err : 'wp_mail() retorno false. Configura WP Mail SMTP.';
	}

	/**
	 * Asunto.
	 *
	 * @param WC_Order $order Pedido.
	 * @param object   $doc   Documento.
	 * @return string
	 */
	public static function subject( $order, $doc ) {
		$is_nc = 'nota_credito' === $doc->tipo;
		$def   = WCFP_Install::defaults();
		$key   = $is_nc ? 'email_subject_nc' : 'email_subject';
		return wcfp_parse( wcfp_opt( $key, $def[ $key ] ), $order, $doc->tipo, $doc->folio );
	}

	/**
	 * Construye el HTML del correo.
	 *
	 * @param WC_Order $order Pedido.
	 * @param object   $doc   Documento.
	 * @return string
	 */
	public static function build_body( $order, $doc ) {
		$tipo  = $doc->tipo;
		$folio = isset( $doc->folio ) ? (string) $doc->folio : '';
		$is_nc = 'nota_credito' === $tipo;
		$def   = WCFP_Install::defaults();

		$label_cap = wcfp_label( $tipo );
		$shop_name = get_bloginfo( 'name' );
		$color     = wcfp_color();
		$style     = wcfp_opt( 'email_style', 'woocommerce' );

		$k_title      = $is_nc ? 'email_header_title_nc' : 'email_header_title';
		$k_intro      = $is_nc ? 'email_intro_nc' : 'email_intro';
		$header_title = wcfp_parse( wcfp_opt( $k_title, $def[ $k_title ] ), $order, $tipo, $folio );
		$intro        = wcfp_parse( wcfp_opt( $k_intro, $def[ $k_intro ] ), $order, $tipo, $folio );
		$footer_extra = wcfp_parse( (string) wcfp_opt( 'email_footer_extra', '' ), $order, $tipo, $folio );
		$footer_copy  = (string) wcfp_opt( 'email_footer_copy', '' );

		$c_header = sanitize_hex_color( (string) wcfp_opt( 'email_color_header', '' ) );
		$c_header = $c_header ? $c_header : $color;
		$c_bg     = sanitize_hex_color( (string) wcfp_opt( 'email_color_bg', '#f7f7f7' ) ) ?: '#f7f7f7';
		$c_body   = sanitize_hex_color( (string) wcfp_opt( 'email_color_body', '#ffffff' ) ) ?: '#ffffff';
		$c_text   = sanitize_hex_color( (string) wcfp_opt( 'email_color_text', '#333333' ) ) ?: '#333333';

		// Logo: personalizado > WooCommerce > ninguno.
		$logo_url    = (string) wcfp_opt( 'email_custom_logo', '' );
		if ( ! $logo_url ) {
			$wc_logo  = get_option( 'woocommerce_email_header_image', '' );
			$logo_url = is_numeric( $wc_logo ) ? (string) wp_get_attachment_url( (int) $wc_logo ) : (string) $wc_logo;
		}
		$logo_html = $logo_url ? '<img src="' . esc_url( $logo_url ) . '" alt="' . esc_attr( $shop_name ) . '" style="max-width:200px;margin-bottom:14px;">' : '';

		// Aviso de eliminación.
		$days        = (int) wcfp_opt( 'delete_after_days', 0 );
		$expiry_html = '';
		if ( $days > 0 ) {
			$del_date    = date_i18n( 'd/m/Y', strtotime( $doc->uploaded_at ) + $days * DAY_IN_SECONDS );
			$expiry_html = '<table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:18px;"><tr><td style="background:#fff8e1;border-left:4px solid #f9a825;border-radius:0 3px 3px 0;padding:12px 16px;font-size:13px;color:#795548;">'
				. '<strong>Nota:</strong> La copia en nuestros servidores estara disponible hasta el <strong>' . esc_html( $del_date ) . '</strong> (' . (int) $days . ' dias). El PDF siempre quedara <strong>adjunto en este correo</strong>.'
				. '</td></tr></table>';
		}

		// Banner.
		$doc_title   = $label_cap . ( $folio ? ' N&deg; ' . esc_html( $folio ) : '' );
		$banner_html = '<table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-bottom:24px;"><tr>'
			. '<td style="background:' . esc_attr( $c_header ) . '18;border-left:4px solid ' . esc_attr( $c_header ) . ';border-radius:0 3px 3px 0;padding:13px 17px;">'
			. '<p style="margin:0;color:' . esc_attr( $c_header ) . ';font-weight:bold;font-size:14px;">&#128196; ' . $doc_title . ' adjunta como PDF en este correo.</p>'
			. '</td></tr></table>';

		// Bloque de nota de crédito.
		$nc_html = '';
		if ( $is_nc ) {
			$rows = array();
			if ( ! empty( $doc->ref_id ) ) {
				$ref = WCFP_Documents::get( (int) $doc->ref_id );
				if ( $ref ) {
					$rows[] = array( 'Documento que modifica', esc_html( WCFP_Documents::describe( $ref ) ) );
				}
			}
			if ( ! empty( $doc->motivo ) ) {
				$rows[] = array( 'Motivo', esc_html( $doc->motivo ) );
			}
			if ( ! empty( $doc->refund_id ) ) {
				$refund = wc_get_order( (int) $doc->refund_id );
				if ( $refund ) {
					$rows[] = array( 'Monto', wc_price( abs( (float) $refund->get_amount() ), array( 'currency' => $order->get_currency() ) ) );
				}
			}
			if ( $rows ) {
				$nc_html = '<table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-bottom:22px;font-size:13px;border:1px solid ' . esc_attr( $c_header ) . '55;border-radius:3px;">';
				$nc_html .= '<tr><td colspan="2" style="padding:9px 14px;background:' . esc_attr( $c_header ) . '12;font-weight:bold;color:' . esc_attr( $c_header ) . ';">Detalle de la nota de cr&eacute;dito</td></tr>';
				foreach ( $rows as $r ) {
					$nc_html .= '<tr><td style="padding:8px 14px;width:45%;border-top:1px solid #eee;"><strong>' . esc_html( $r[0] ) . ':</strong></td><td style="padding:8px 14px;border-top:1px solid #eee;">' . $r[1] . '</td></tr>';
				}
				$nc_html .= '</table>';
			}
		}

		// Productos.
		$items_html = '';
		foreach ( $order->get_items() as $item ) {
			$product  = $item->get_product();
			$sku      = ( $product && $product->get_sku() ) ? '<br><small style="color:#999;">SKU: ' . esc_html( $product->get_sku() ) . '</small>' : '';
			$img_html = '';
			if ( $product && $product->get_image_id() ) {
				$src = wp_get_attachment_image_url( $product->get_image_id(), array( 48, 48 ) );
				if ( $src ) {
					$img_html = '<img src="' . esc_url( $src ) . '" width="38" height="38" style="border-radius:3px;vertical-align:middle;margin-right:8px;">';
				}
			}
			$items_html .= '<tr>'
				. '<td style="padding:10px 12px;border-top:1px solid #eee;vertical-align:middle;">' . $img_html . esc_html( $item->get_name() ) . $sku . '</td>'
				. '<td style="padding:10px 12px;border-top:1px solid #eee;text-align:center;vertical-align:middle;">' . esc_html( $item->get_quantity() ) . '</td>'
				. '<td style="padding:10px 12px;border-top:1px solid #eee;text-align:right;vertical-align:middle;">' . $order->get_formatted_line_subtotal( $item ) . '</td>'
				. '</tr>';
		}

		// Totales.
		$cur    = array( 'currency' => $order->get_currency() );
		$totals = array( array( 'Subtotal', wc_price( $order->get_subtotal(), $cur ), false ) );
		foreach ( $order->get_items( 'fee' ) as $fee ) {
			$totals[] = array( esc_html( $fee->get_name() ), wc_price( $fee->get_total(), $cur ), false );
		}
		if ( $order->get_total_discount() > 0 ) {
			$totals[] = array( 'Descuento', '-' . wc_price( $order->get_total_discount(), $cur ), false );
		}
		if ( $order->get_shipping_total() > 0 ) {
			$ship = '';
			foreach ( $order->get_items( 'shipping' ) as $sh ) {
				$ship = ' <small style="color:#999;">(' . esc_html( $sh->get_name() ) . ')</small>';
			}
			$totals[] = array( 'Envio' . $ship, wc_price( $order->get_shipping_total(), $cur ), false );
		}
		foreach ( $order->get_tax_totals() as $tc ) {
			$totals[] = array( esc_html( $tc->label ), wc_price( $tc->amount, $cur ), false );
		}
		if ( $order->get_total_refunded() > 0 ) {
			$totals[] = array( 'Reembolsado', '-' . wc_price( $order->get_total_refunded(), $cur ), false );
		}
		$totals[] = array( 'Total', wc_price( $order->get_total(), $cur ), true );

		$totals_html = '';
		foreach ( $totals as $t ) {
			$bg           = $t[2] ? 'background:#f5f5f5;' : '';
			$lbl          = $t[2] ? '<strong>' . $t[0] . '</strong>' : $t[0];
			$val          = $t[2] ? '<strong>' . $t[1] . '</strong>' : $t[1];
			$totals_html .= '<tr style="' . $bg . '"><th colspan="2" style="' . $bg . 'padding:9px 12px;text-align:left;font-weight:normal;border-top:1px solid #eee;">' . $lbl . '</th><td style="' . $bg . 'padding:9px 12px;text-align:right;border-top:1px solid #eee;">' . $val . '</td></tr>';
		}

		$billing_parts = array_filter(
			array(
				$order->get_billing_address_1(),
				$order->get_billing_address_2(),
				$order->get_billing_city(),
				$order->get_billing_state(),
				$order->get_billing_country(),
			)
		);
		$billing_addr = implode( ', ', $billing_parts );
		$shop_url     = home_url();
		$footer_text  = $footer_copy ? $footer_copy : get_option( 'woocommerce_email_footer_text', $shop_name );
		$footer_text  = str_replace( array( '{site_title}', '{site_url}' ), array( $shop_name, $shop_url ), (string) $footer_text );
		$created      = $order->get_date_created();

		$info_html = '<table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-bottom:22px;font-size:13px;background:#f9f9f9;border-radius:3px;">'
			. '<tr><td style="padding:9px 14px;width:50%;"><strong>N&deg; Pedido:</strong> #' . esc_html( $order->get_order_number() ) . '</td>'
			. '<td style="padding:9px 14px;"><strong>Fecha:</strong> ' . esc_html( $created ? $created->date_i18n( 'd/m/Y' ) : '' ) . '</td></tr>'
			. '<tr><td style="padding:9px 14px;"><strong>Estado:</strong> ' . esc_html( wc_get_order_status_name( $order->get_status() ) ) . '</td>'
			. '<td style="padding:9px 14px;"><strong>Pago:</strong> ' . esc_html( $order->get_payment_method_title() ) . '</td></tr>'
			. ( $billing_addr ? '<tr><td colspan="2" style="padding:9px 14px;"><strong>Direcci&oacute;n:</strong> ' . esc_html( $billing_addr ) . '</td></tr>' : '' )
			. '</table>';

		$table_html = '<h2 style="color:' . esc_attr( $c_header ) . ';font-family:Arial,sans-serif;font-size:17px;font-weight:bold;border-bottom:2px solid ' . esc_attr( $c_header ) . ';padding-bottom:8px;margin:0 0 4px;">Detalle de la compra</h2>'
			. '<table cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size:13px;border-collapse:collapse;margin-bottom:4px;">'
			. '<thead><tr>'
			. '<th style="padding:10px 12px;background:' . esc_attr( $c_header ) . ';color:#fff;text-align:left;">Producto</th>'
			. '<th style="padding:10px 12px;background:' . esc_attr( $c_header ) . ';color:#fff;text-align:center;width:55px;">Cant.</th>'
			. '<th style="padding:10px 12px;background:' . esc_attr( $c_header ) . ';color:#fff;text-align:right;width:95px;">Precio</th>'
			. '</tr></thead>'
			. '<tbody>' . $items_html . '</tbody>'
			. '<tfoot>' . $totals_html . '</tfoot></table>';

		$inner_content = '<p style="margin:0 0 18px;">' . wp_kses_post( $intro ) . '</p>'
			. $banner_html . $nc_html . $info_html . $table_html . $expiry_html
			. ( $footer_extra ? '<p style="margin:20px 0 0;font-size:13px;color:#555;">' . wp_kses_post( $footer_extra ) . '</p>' : '' )
			. '<p style="margin:20px 0 0;font-size:12px;color:#aaa;">Si tienes dudas, resp&oacute;ndenos este correo.</p>';

		$footer_html = wp_kses_post( wpautop( wptexturize( $footer_text ) ) );

		ob_start();
		if ( 'custom' !== $style ) :
			?>
<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:<?php echo esc_attr( $c_bg ); ?>;">
<div style="background:<?php echo esc_attr( $c_bg ); ?>;padding:50px 0;">
<table border="0" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center">
			<?php if ( $logo_html ) : ?><div style="text-align:center;margin-bottom:14px;"><?php echo $logo_html; // phpcs:ignore ?></div><?php endif; ?>
<table border="0" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;background:<?php echo esc_attr( $c_body ); ?>;border:1px solid #dedede;border-radius:3px;">
<tr><td style="background:<?php echo esc_attr( $c_header ); ?>;border-radius:3px 3px 0 0;padding:34px 48px;">
	<h1 style="font-family:Arial,sans-serif;font-size:28px;font-weight:300;margin:0;color:#fff;"><?php echo esc_html( $header_title ); ?> &#10003;</h1>
</td></tr>
<tr><td style="padding:40px 48px;">
	<div style="color:<?php echo esc_attr( $c_text ); ?>;font-family:Arial,sans-serif;font-size:14px;line-height:1.7;">
		<?php echo $inner_content; // phpcs:ignore ?>
	</div>
</td></tr>
<tr><td style="background:#f5f5f5;border-top:1px solid #eee;border-radius:0 0 3px 3px;padding:18px 48px;text-align:center;">
<div style="margin:0;font-family:Arial,sans-serif;font-size:12px;color:#8a8a8a;line-height:1.5;">
			<?php echo $footer_html; // phpcs:ignore ?>
<a href="<?php echo esc_url( $shop_url ); ?>" style="color:<?php echo esc_attr( $c_header ); ?>;"><?php echo esc_html( $shop_url ); ?></a>
</div></td></tr>
</table></td></tr></table></div></body></html>
			<?php
		else :
			?>
<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width">
<style>
body{margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;background:<?php echo esc_attr( $c_bg ); ?>;}
.wrap{max-width:620px;margin:40px auto;background:<?php echo esc_attr( $c_body ); ?>;border-radius:6px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.1);}
.hd{background:<?php echo esc_attr( $c_header ); ?>;padding:32px 40px;text-align:center;}
.hd h1{margin:0;color:#fff;font-size:26px;font-weight:300;}
.bd{padding:36px 40px;color:<?php echo esc_attr( $c_text ); ?>;font-size:14px;line-height:1.7;}
.ft{background:#f5f5f5;border-top:1px solid #eee;text-align:center;padding:18px 40px;font-size:12px;color:#8a8a8a;}
</style></head>
<body>
<div class="wrap">
			<?php if ( $logo_html ) : ?><div style="text-align:center;padding:20px 0 0;"><?php echo $logo_html; // phpcs:ignore ?></div><?php endif; ?>
<div class="hd"><h1><?php echo esc_html( $header_title ); ?> &#10003;</h1></div>
<div class="bd"><?php echo $inner_content; // phpcs:ignore ?></div>
<div class="ft">
			<?php echo $footer_html; // phpcs:ignore ?>
<a href="<?php echo esc_url( $shop_url ); ?>" style="color:<?php echo esc_attr( $c_header ); ?>;"><?php echo esc_html( $shop_url ); ?></a>
</div>
</div></body></html>
			<?php
		endif;
		return (string) ob_get_clean();
	}
}
