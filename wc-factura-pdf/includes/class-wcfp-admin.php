<?php
/**
 * Página de administración (Kodkulla > Facturas, o WooCommerce como respaldo).
 *
 * @package WC_Factura_PDF
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Admin.
 */
class WCFP_Admin {

	/**
	 * Hooks.
	 */
	public static function init() {
		add_filter( 'plugin_action_links_' . plugin_basename( WC_FACTURA_PDF_FILE ), array( __CLASS__, 'action_links' ) );
	}

	/**
	 * Enlace "Ajustes" en la lista de plugins.
	 *
	 * @param array $links Enlaces.
	 * @return array
	 */
	public static function action_links( $links ) {
		array_unshift( $links, '<a href="' . esc_url( self::url() ) . '">Ajustes</a>' );
		return $links;
	}

	/**
	 * URL de una pestaña.
	 *
	 * @param string $tab  Pestaña.
	 * @param array  $args Argumentos extra.
	 * @return string
	 */
	public static function url( $tab = 'docs', array $args = array() ) {
		return add_query_arg( array_merge( array( 'page' => WC_FACTURA_PDF_SLUG, 'tab' => $tab ), $args ), admin_url( 'admin.php' ) );
	}

	/**
	 * Botón primario con el color de la empresa.
	 *
	 * @param string $name  Nombre.
	 * @param string $label Texto.
	 */
	private static function button( $name, $label ) {
		$c = wcfp_color();
		echo '<button type="submit" name="' . esc_attr( $name ) . '" class="button button-primary" style="background:' . esc_attr( $c ) . ';border-color:' . esc_attr( $c ) . ';">' . esc_html( $label ) . '</button>';
	}

	/**
	 * Página principal (callback registrado en la suite).
	 */
	public static function render_page() {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( 'Sin permisos.' );
		}
		$tab  = sanitize_key( wp_unslash( $_GET['tab'] ?? 'docs' ) ); // phpcs:ignore WordPress.Security.NonceVerification
		$c    = wcfp_color();
		$tabs = array(
			'docs'        => '&#128196; Documentos',
			'ajustes'     => '&#9881; Ajustes',
			'correo'      => '&#9993; Correo',
			'wasabil'     => '&#128279; Wasabil',
			'diagnostico' => '&#128300; Diagnostico',
			'acerca'      => '&#9825; Acerca de',
		);
		if ( ! isset( $tabs[ $tab ] ) ) {
			$tab = 'docs';
		}
		?>
		<div class="wrap">
			<h1 style="display:flex;align-items:center;gap:8px;font-size:22px;">
				<span style="color:<?php echo esc_attr( $c ); ?>;font-size:26px;">&#129534;</span>
				Kodkulla Facturas
				<span style="font-size:12px;color:#aaa;font-weight:400;margin-left:2px;">v<?php echo esc_html( WC_FACTURA_PDF_VERSION ); ?></span>
			</h1>
			<nav class="nav-tab-wrapper" style="margin-bottom:20px;">
				<?php foreach ( $tabs as $key => $label ) : ?>
					<a href="<?php echo esc_url( self::url( $key ) ); ?>" class="nav-tab <?php echo $tab === $key ? 'nav-tab-active' : ''; ?>"><?php echo $label; // phpcs:ignore ?></a>
				<?php endforeach; ?>
			</nav>
			<?php
			call_user_func( array( __CLASS__, 'tab_' . $tab ) );
			?>
		</div>
		<?php
	}

	/* ---------------------------------------------------------------
	   Documentos
	   --------------------------------------------------------------- */

	/**
	 * Pestaña Documentos.
	 */
	public static function tab_docs() {
		global $wpdb;
		$c = wcfp_color();
		$t = wcfp_table();

		if ( isset( $_GET['del_doc'] ) && check_admin_referer( 'wcfp_del_' . absint( $_GET['del_doc'] ) ) ) {
			WCFP_Documents::delete( absint( $_GET['del_doc'] ) );
			echo '<div class="notice notice-success"><p>Documento eliminado.</p></div>';
		}
		if ( isset( $_POST['bulk_delete'] ) && check_admin_referer( 'wcfp_bulk' ) ) {
			$ids = array_map( 'absint', (array) ( $_POST['doc_ids'] ?? array() ) );
			foreach ( $ids as $id ) {
				WCFP_Documents::delete( $id );
			}
			if ( $ids ) {
				echo '<div class="notice notice-success"><p>' . count( $ids ) . ' documento(s) eliminado(s).</p></div>';
			}
		}

		// phpcs:disable WordPress.Security.NonceVerification
		$per    = 25;
		$page   = max( 1, absint( $_GET['paged'] ?? 1 ) );
		$search = sanitize_text_field( wp_unslash( $_GET['s'] ?? '' ) );
		$ftipo  = sanitize_key( wp_unslash( $_GET['ftipo'] ?? '' ) );
		// phpcs:enable

		$conds = array();
		if ( '' !== $search ) {
			$like    = '%' . $wpdb->esc_like( $search ) . '%';
			$conds[] = $wpdb->prepare( '(filename LIKE %s OR folio LIKE %s OR order_id=%d)', $like, $like, absint( ltrim( $search, '#' ) ) );
		}
		if ( wcfp_is_type( $ftipo ) ) {
			$conds[] = $wpdb->prepare( 'tipo=%s', $ftipo );
		}
		$where = $conds ? 'WHERE ' . implode( ' AND ', $conds ) : '';

		// phpcs:disable WordPress.DB.PreparedSQL
		$total = (int) $wpdb->get_var( "SELECT COUNT(*) FROM $t $where" );
		$rows  = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM $t $where ORDER BY uploaded_at DESC, id DESC LIMIT %d OFFSET %d", $per, ( $page - 1 ) * $per ) );
		$tsz   = (int) $wpdb->get_var( "SELECT SUM(filesize) FROM $t $where" );
		// phpcs:enable
		$pages = max( 1, (int) ceil( $total / $per ) );
		?>
		<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
			<div><strong><?php echo (int) $total; ?></strong> documento(s) &middot; Espacio: <strong><?php echo esc_html( wc_factura_pdf_format_bytes( $tsz ) ); ?></strong></div>
			<form method="get" style="display:flex;gap:6px;">
				<input type="hidden" name="page" value="<?php echo esc_attr( WC_FACTURA_PDF_SLUG ); ?>">
				<input type="hidden" name="tab" value="docs">
				<select name="ftipo">
					<option value="">Todos los tipos</option>
					<?php foreach ( wcfp_types() as $key => $tt ) : ?>
						<option value="<?php echo esc_attr( $key ); ?>" <?php selected( $ftipo, $key ); ?>><?php echo esc_html( $tt['plural'] ); ?></option>
					<?php endforeach; ?>
				</select>
				<input type="search" name="s" value="<?php echo esc_attr( $search ); ?>" placeholder="Pedido, folio o archivo..." class="regular-text">
				<button class="button">Buscar</button>
			</form>
		</div>
		<form method="post"><?php wp_nonce_field( 'wcfp_bulk' ); ?>
		<table class="wp-list-table widefat fixed striped" style="font-size:13px;">
			<thead><tr>
				<td style="width:28px;"><input type="checkbox" onchange="document.querySelectorAll('input[name=\'doc_ids[]\']').forEach(function(x){x.checked=this.checked}.bind(this))"></td>
				<th style="width:120px;">Tipo</th><th style="width:90px;">Folio</th><th style="width:90px;">Pedido</th><th>Archivo</th><th style="width:80px;">Tamaño</th><th style="width:120px;">Fecha</th><th style="width:90px;">Origen</th><th style="width:80px;">Correo</th><th style="width:90px;">Acciones</th>
			</tr></thead>
			<tbody>
			<?php if ( empty( $rows ) ) : ?>
				<tr><td colspan="10" style="text-align:center;padding:20px;color:#999;">No hay documentos aun.</td></tr>
			<?php else : ?>
				<?php foreach ( $rows as $f ) : ?>
					<?php
					$fu     = wp_get_attachment_url( (int) $f->attachment_id );
					$del    = wp_nonce_url( self::url( 'docs', array( 'del_doc' => $f->id ) ), 'wcfp_del_' . $f->id );
					$bcolor = 'nota_credito' === $f->tipo ? '#b32d2e' : $c;
					$origin = array(
						'manual'  => 'Subida',
						'url'     => 'URL',
						'wasabil' => 'Wasabil',
						'webhook' => 'Wasabil (auto)',
					);
					?>
					<tr>
						<td><input type="checkbox" name="doc_ids[]" value="<?php echo esc_attr( $f->id ); ?>"></td>
						<td><span style="background:<?php echo esc_attr( $bcolor ); ?>;color:#fff;font-size:10px;padding:2px 6px;border-radius:2px;"><?php echo esc_html( wcfp_label( $f->tipo ) ); ?></span></td>
						<td><?php echo $f->folio ? esc_html( $f->folio ) : '&mdash;'; ?></td>
						<td><a href="<?php echo esc_url( wcfp_order_edit_url( (int) $f->order_id ) ); ?>">#<?php echo esc_html( $f->order_id ); ?></a></td>
						<td style="word-break:break-all;"><?php echo $fu ? '<a href="' . esc_url( $fu ) . '" target="_blank" rel="noopener" style="color:' . esc_attr( $c ) . ';">' . esc_html( $f->filename ) . '</a>' : '<span style="color:#c00;">&#9888; ' . esc_html( $f->filename ) . '</span>'; ?></td>
						<td><?php echo $f->filesize ? esc_html( wc_factura_pdf_format_bytes( $f->filesize ) ) : '&mdash;'; ?></td>
						<td><?php echo esc_html( date_i18n( 'd/m/Y H:i', strtotime( $f->uploaded_at ) ) ); ?></td>
						<td><?php echo esc_html( isset( $origin[ $f->source ] ) ? $origin[ $f->source ] : (string) $f->source ); ?></td>
						<td>
							<?php
							if ( $f->email_sent ) {
								echo '<span style="color:' . esc_attr( $c ) . ';">&#10003; Enviado</span>';
							} elseif ( $f->email_error ) {
								echo '<span style="color:#c00;" title="' . esc_attr( $f->email_error ) . '">&#10007; Error</span>';
							} else {
								echo '<span style="color:#999;">&mdash;</span>';
							}
							?>
						</td>
						<td><a href="<?php echo esc_url( $del ); ?>" class="button button-small" style="color:#c00;border-color:#c00;" onclick="return confirm('Eliminar?')">&#128465; Borrar</a></td>
					</tr>
				<?php endforeach; ?>
			<?php endif; ?>
			</tbody>
		</table>
		<div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
			<button type="submit" name="bulk_delete" class="button" style="color:#c00;border-color:#c00;" onclick="return confirm('Eliminar seleccionados?')">&#128465; Eliminar seleccionados</button>
			<div>
				<?php if ( $pages > 1 ) : ?>
					<?php for ( $i = 1; $i <= $pages; $i++ ) : ?>
						<a href="<?php echo esc_url( self::url( 'docs', array( 'paged' => $i, 's' => $search, 'ftipo' => $ftipo ) ) ); ?>" class="button" style="<?php echo $i === $page ? 'background:' . esc_attr( $c ) . ';color:#fff;border-color:' . esc_attr( $c ) . ';' : ''; ?>"><?php echo (int) $i; ?></a>
					<?php endfor; ?>
				<?php endif; ?>
			</div>
		</div>
		</form>
		<?php
	}

	/* ---------------------------------------------------------------
	   Ajustes
	   --------------------------------------------------------------- */

	/**
	 * Pestaña Ajustes.
	 */
	public static function tab_ajustes() {
		if ( isset( $_POST['wcfp_save_gen'] ) && check_admin_referer( 'wcfp_save_gen' ) ) {
			$tipo = sanitize_key( wp_unslash( $_POST['tipo'] ?? 'factura' ) );
			wcfp_set_opt( 'color', sanitize_hex_color( wp_unslash( $_POST['color'] ?? '' ) ) ?: '#00A651' );
			wcfp_set_opt( 'tipo_documento', in_array( $tipo, array( 'factura', 'boleta' ), true ) ? $tipo : 'factura' );
			wcfp_set_opt( 'delete_after_days', absint( $_POST['delete_days'] ?? 0 ) );
			wcfp_set_opt( 'compress', isset( $_POST['compress'] ) ? 1 : 0 );
			$q = sanitize_key( wp_unslash( $_POST['compress_quality'] ?? 'printer' ) );
			wcfp_set_opt( 'compress_quality', in_array( $q, array( 'printer', 'ebook', 'screen' ), true ) ? $q : 'printer' );
			wcfp_set_opt( 'checkout_rut_lookup', isset( $_POST['checkout_rut_lookup'] ) ? 1 : 0 );
			wcfp_set_opt( 'checkout_account_after_email', isset( $_POST['checkout_account_after_email'] ) ? 1 : 0 );
			wcfp_set_opt( 'checkout_city_label', isset( $_POST['checkout_city_comuna'] ) ? 'Ciudad / Comuna' : '' );
			foreach ( array( 'factura', 'boleta', 'nota_credito' ) as $k ) {
				$v = absint( $_POST[ 'dte_' . $k ] ?? 0 );
				if ( $v ) {
					wcfp_set_opt( 'dte_' . $k, $v );
				}
			}
			echo '<div class="notice notice-success"><p>Ajustes guardados.</p></div>';
		}
		$c    = wcfp_color();
		$days = (int) wcfp_opt( 'delete_after_days', 0 );
		$comp = (int) wcfp_opt( 'compress', 0 );
		$tipo = wcfp_tipo();
		$gs   = WCFP_Documents::ghostscript_path();
		?>
		<form method="post" style="max-width:760px;"><?php wp_nonce_field( 'wcfp_save_gen' ); ?>
		<table class="form-table">
			<tr><th>Color de la empresa</th><td>
				<div style="display:flex;align-items:center;gap:12px;">
					<input type="color" name="color" value="<?php echo esc_attr( $c ); ?>" style="width:60px;height:36px;padding:2px;border:1px solid #ccc;border-radius:3px;cursor:pointer;" oninput="document.getElementById('chx').value=this.value;document.getElementById('cprev').style.background=this.value;">
					<input type="text" id="chx" value="<?php echo esc_attr( $c ); ?>" maxlength="7" style="width:90px;font-family:monospace;font-size:14px;" oninput="document.querySelector('input[name=color]').value=this.value;document.getElementById('cprev').style.background=this.value;">
					<span id="cprev" style="display:inline-block;width:36px;height:36px;border-radius:50%;background:<?php echo esc_attr( $c ); ?>;border:2px solid #ddd;"></span>
				</div>
				<p class="description">Usado en cabeceras, tablas, botones y acentos de toda la interfaz.</p>
			</td></tr>
			<tr><th>Tipo de documento por defecto</th><td>
				<label style="margin-right:20px;"><input type="radio" name="tipo" value="factura" <?php checked( $tipo, 'factura' ); ?>> Factura</label>
				<label><input type="radio" name="tipo" value="boleta" <?php checked( $tipo, 'boleta' ); ?>> Boleta</label>
				<p class="description">Se puede cambiar por pedido desde el metabox (incluida la opcion Nota de credito).</p>
			</td></tr>
			<tr><th>Codigos DTE (SII)</th><td>
				<label>Factura <input type="number" name="dte_factura" value="<?php echo esc_attr( wcfp_opt( 'dte_factura', 33 ) ); ?>" style="width:70px;"></label>&nbsp;&nbsp;
				<label>Boleta <input type="number" name="dte_boleta" value="<?php echo esc_attr( wcfp_opt( 'dte_boleta', 39 ) ); ?>" style="width:70px;"></label>&nbsp;&nbsp;
				<label>Nota de credito <input type="number" name="dte_nota_credito" value="<?php echo esc_attr( wcfp_opt( 'dte_nota_credito', 61 ) ); ?>" style="width:70px;"></label>
				<p class="description">Se usan para pedir el PDF a Wasabil. Si emites exentas, usa 34 (factura exenta) o 41 (boleta exenta).</p>
			</td></tr>
			<tr><th>Checkout</th><td>
				<label><input type="checkbox" name="checkout_rut_lookup" value="1" <?php checked( (int) wcfp_opt( 'checkout_rut_lookup', 1 ), 1 ); ?>> Al pedir factura, completar razon social, giro, direccion y comuna con el RUT (datos publicos del SII via Wasabil)</label><br>
				<label><input type="checkbox" name="checkout_account_after_email" value="1" <?php checked( (int) wcfp_opt( 'checkout_account_after_email', 1 ), 1 ); ?>> Mostrar "Crear una cuenta" justo despues del correo (cuando el correo va primero, como en Breakdance / Oxygen)</label><br>
				<label><input type="checkbox" name="checkout_city_comuna" value="1" <?php checked( '' !== (string) wcfp_opt( 'checkout_city_label', 'Ciudad / Comuna' ) ); ?>> Llamar "Ciudad / Comuna" al campo Ciudad (solo el texto: BlueX y los couriers no cambian)</label>
				<p class="description">Funciona con el checkout clasico de WooCommerce, que es el que usan Oxygen / Breakdance. El autocompletado necesita el token de Wasabil<?php echo WCFP_Wasabil_API::has_token() ? '' : ' (<strong>aun no configurado</strong>)'; ?>.</p>
			</td></tr>
			<tr><th>Auto-eliminar documentos</th><td>
				<select name="delete_days">
					<?php foreach ( array( 0 => 'Nunca', 30 => '30 dias', 60 => '60 dias', 90 => '90 dias', 180 => '180 dias', 365 => '1 año' ) as $v => $l ) : ?>
						<option value="<?php echo (int) $v; ?>" <?php selected( $days, $v ); ?>><?php echo esc_html( $l ); ?></option>
					<?php endforeach; ?>
				</select>
				<p class="description">El cron diario borra los PDF del servidor. El PDF queda adjunto en el correo del cliente.</p>
			</td></tr>
			<tr><th>Comprimir PDF</th><td>
				<label><input type="checkbox" name="compress" value="1" <?php checked( $comp, 1 ); ?> <?php disabled( '' === $gs ); ?>> Comprimir los PDF que se adjunten (a mano, por URL, de Wasabil y por webhook)</label>
				<p style="margin:8px 0 0;">Calidad:
					<select name="compress_quality">
						<option value="printer" <?php selected( wcfp_opt( 'compress_quality', 'printer' ), 'printer' ); ?>>Alta, 300 dpi (recomendada: el timbre del SII se sigue leyendo)</option>
						<option value="ebook" <?php selected( wcfp_opt( 'compress_quality', 'printer' ), 'ebook' ); ?>>Media, 150 dpi</option>
						<option value="screen" <?php selected( wcfp_opt( 'compress_quality', 'printer' ), 'screen' ); ?>>Baja, 72 dpi (el timbre puede no escanearse)</option>
					</select>
				</p>
				<p class="description"><?php echo $gs ? '<span style="color:' . esc_attr( $c ) . ';">&#10003; Ghostscript detectado: <code>' . esc_html( $gs ) . '</code></span>' : '<span style="color:#c00;">&#10007; Ghostscript no esta instalado en este servidor.</span> Pidele a tu hosting que lo instale (paquete <code>ghostscript</code>) o activa su funcion <code>exec</code>. Mientras tanto los PDF se guardan sin comprimir.'; ?> Si la compresion no reduce el tamano, se conserva el original.</p>
			</td></tr>
		</table>
		<?php self::button( 'wcfp_save_gen', 'Guardar ajustes' ); ?>
		</form>
		<?php
	}

	/* ---------------------------------------------------------------
	   Correo
	   --------------------------------------------------------------- */

	/**
	 * Pestaña Correo.
	 */
	public static function tab_correo() {
		$def = WCFP_Install::defaults();
		if ( isset( $_POST['wcfp_save_mail'] ) && check_admin_referer( 'wcfp_save_mail' ) ) {
			$fields = array(
				'email_from_name'       => 'text',
				'email_from_address'    => 'email',
				'email_style'           => 'style',
				'email_subject'         => 'text',
				'email_header_title'    => 'text',
				'email_intro'           => 'html',
				'email_subject_nc'      => 'text',
				'email_header_title_nc' => 'text',
				'email_intro_nc'        => 'html',
				'email_footer_extra'    => 'html',
				'email_footer_copy'     => 'html',
				'email_color_header'    => 'color',
				'email_color_bg'        => 'color',
				'email_color_body'      => 'color',
				'email_color_text'      => 'color',
				'email_custom_logo'     => 'url',
			);
			foreach ( $fields as $k => $type ) {
				$v = wp_unslash( $_POST[ $k ] ?? '' ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
				switch ( $type ) {
					case 'email':
						$v = sanitize_email( $v );
						break;
					case 'html':
						$v = wp_kses_post( $v );
						break;
					case 'color':
						$v = (string) sanitize_hex_color( $v );
						break;
					case 'url':
						$v = esc_url_raw( $v );
						break;
					case 'style':
						$v = in_array( $v, array( 'woocommerce', 'custom' ), true ) ? $v : 'woocommerce';
						break;
					default:
						$v = sanitize_text_field( $v );
				}
				wcfp_set_opt( $k, $v );
			}
			echo '<div class="notice notice-success"><p>Configuracion de correo guardada.</p></div>';
		}

		$c    = wcfp_color();
		$o    = function ( $k ) use ( $def ) {
			return wcfp_opt( $k, isset( $def[ $k ] ) ? $def[ $k ] : '' );
		};
		$fa   = (string) $o( 'email_from_address' );
		$ch   = (string) $o( 'email_color_header' );
		$ch   = $ch ? $ch : $c;
		$logo = (string) $o( 'email_custom_logo' );

		$site_domain = (string) wp_parse_url( home_url(), PHP_URL_HOST );
		$from_domain = strpos( $fa, '@' ) ? substr( strrchr( $fa, '@' ), 1 ) : '';
		$match       = $from_domain === $site_domain;
		?>
		<?php if ( ! $match && $from_domain ) : ?>
			<div class="notice notice-warning"><p>&#9888; El correo remitente (<code><?php echo esc_html( $fa ); ?></code>) tiene un dominio distinto al sitio (<code><?php echo esc_html( $site_domain ); ?></code>). Asegurate de tener SPF/DKIM configurados en ese dominio para evitar spam.</p></div>
		<?php endif; ?>

		<form method="post" style="max-width:800px;"><?php wp_nonce_field( 'wcfp_save_mail' ); ?>

		<h2 style="border-bottom:1px solid #eee;padding-bottom:8px;">&#128231; Remitente</h2>
		<table class="form-table">
			<tr><th>Nombre del remitente</th><td><input type="text" name="email_from_name" value="<?php echo esc_attr( $o( 'email_from_name' ) ); ?>" class="regular-text"></td></tr>
			<tr><th>Correo del remitente</th><td>
				<input type="email" name="email_from_address" value="<?php echo esc_attr( $fa ); ?>" class="regular-text">
				<p class="description">Dominio del sitio: <code><?php echo esc_html( $site_domain ); ?></code>
				<?php echo $from_domain ? ( $match ? '&nbsp;<span style="color:green;">&#10003; Coincide</span>' : '&nbsp;<span style="color:orange;">&#9888; Diferente</span>' ) : ''; ?></p>
			</td></tr>
		</table>

		<h2 style="border-bottom:1px solid #eee;padding-bottom:8px;margin-top:28px;">&#127912; Estilo visual</h2>
		<table class="form-table">
			<tr><th>Plantilla base</th><td>
				<label style="display:block;margin-bottom:10px;"><input type="radio" name="email_style" value="woocommerce" <?php checked( $o( 'email_style' ), 'woocommerce' ); ?>> <strong>Estilo WooCommerce</strong> &mdash; tabla clasica de emails de WC</label>
				<label><input type="radio" name="email_style" value="custom" <?php checked( $o( 'email_style' ), 'custom' ); ?>> <strong>Estilo personalizado</strong> &mdash; HTML limpio con CSS embebido</label>
			</td></tr>
			<tr><th>Logo del correo</th><td>
				<input type="url" name="email_custom_logo" value="<?php echo esc_attr( $logo ); ?>" class="large-text" placeholder="https://... (vacio = logo de WooCommerce)">
				<?php if ( $logo ) : ?><div style="margin-top:6px;"><img src="<?php echo esc_url( $logo ); ?>" alt="" style="max-height:50px;border:1px solid #eee;border-radius:3px;padding:4px;"></div><?php endif; ?>
			</td></tr>
			<?php
			$colors = array(
				'email_color_header' => array( 'Color del encabezado', $ch ),
				'email_color_bg'     => array( 'Color de fondo exterior', $o( 'email_color_bg' ) ),
				'email_color_body'   => array( 'Color de fondo del cuerpo', $o( 'email_color_body' ) ),
				'email_color_text'   => array( 'Color del texto', $o( 'email_color_text' ) ),
			);
			foreach ( $colors as $k => $info ) :
				?>
				<tr><th><?php echo esc_html( $info[0] ); ?></th><td>
					<input type="color" name="<?php echo esc_attr( $k ); ?>" value="<?php echo esc_attr( $info[1] ); ?>" style="width:50px;height:32px;padding:2px;border:1px solid #ccc;border-radius:3px;cursor:pointer;">
				</td></tr>
			<?php endforeach; ?>
		</table>

		<h2 style="border-bottom:1px solid #eee;padding-bottom:8px;margin-top:28px;">&#9997; Contenido: facturas y boletas</h2>
		<p style="color:#666;font-size:13px;">Tokens: <code>{shop}</code> tienda &middot; <code>{tipo}</code> Factura/Boleta/Nota de credito &middot; <code>{folio}</code> folio &middot; <code>{numero}</code> N° pedido &middot; <code>{nombre}</code> cliente &middot; <code>{fecha}</code> fecha del pedido</p>
		<table class="form-table">
			<tr><th>Asunto</th><td><input type="text" name="email_subject" value="<?php echo esc_attr( $o( 'email_subject' ) ); ?>" class="large-text"></td></tr>
			<tr><th>Titulo del encabezado</th><td><input type="text" name="email_header_title" value="<?php echo esc_attr( $o( 'email_header_title' ) ); ?>" class="large-text"></td></tr>
			<tr><th>Introduccion</th><td><textarea name="email_intro" rows="3" class="large-text"><?php echo esc_textarea( $o( 'email_intro' ) ); ?></textarea></td></tr>
		</table>

		<h2 style="border-bottom:1px solid #eee;padding-bottom:8px;margin-top:28px;">&#8617; Contenido: notas de credito</h2>
		<table class="form-table">
			<tr><th>Asunto</th><td><input type="text" name="email_subject_nc" value="<?php echo esc_attr( $o( 'email_subject_nc' ) ); ?>" class="large-text"></td></tr>
			<tr><th>Titulo del encabezado</th><td><input type="text" name="email_header_title_nc" value="<?php echo esc_attr( $o( 'email_header_title_nc' ) ); ?>" class="large-text"></td></tr>
			<tr><th>Introduccion</th><td>
				<textarea name="email_intro_nc" rows="3" class="large-text"><?php echo esc_textarea( $o( 'email_intro_nc' ) ); ?></textarea>
				<p class="description">El correo de la NC incluye ademas el documento que modifica, el motivo y el monto del reembolso asociado.</p>
			</td></tr>
		</table>

		<h2 style="border-bottom:1px solid #eee;padding-bottom:8px;margin-top:28px;">&#128221; Comun</h2>
		<table class="form-table">
			<tr><th>Mensaje adicional</th><td>
				<textarea name="email_footer_extra" rows="3" class="large-text"><?php echo esc_textarea( $o( 'email_footer_extra' ) ); ?></textarea>
				<p class="description">Debajo de la tabla de productos. Ej: garantia, agradecimiento.</p>
			</td></tr>
			<tr><th>Pie de correo</th><td>
				<textarea name="email_footer_copy" rows="2" class="large-text"><?php echo esc_textarea( $o( 'email_footer_copy' ) ); ?></textarea>
				<p class="description">Vacio = usa el pie configurado en WooCommerce &rarr; Ajustes &rarr; Emails.</p>
			</td></tr>
		</table>

		<?php self::button( 'wcfp_save_mail', 'Guardar configuracion de correo' ); ?>
		</form>
		<?php
	}

	/* ---------------------------------------------------------------
	   Wasabil
	   --------------------------------------------------------------- */

	/**
	 * Pestaña Wasabil.
	 */
	public static function tab_wasabil() {
		$notice = '';
		if ( isset( $_POST['wcfp_save_wasabil'] ) && check_admin_referer( 'wcfp_save_wasabil' ) ) {
			wcfp_set_opt( 'wasabil_enabled', isset( $_POST['wasabil_enabled'] ) ? 1 : 0 );
			wcfp_set_opt( 'wasabil_webhook_email', isset( $_POST['wasabil_webhook_email'] ) ? 1 : 0 );
			wcfp_set_opt( 'wasabil_send_email', isset( $_POST['wasabil_send_email'] ) ? 1 : 0 );
			$base = esc_url_raw( wp_unslash( $_POST['wasabil_api_base'] ?? '' ) );
			wcfp_set_opt( 'wasabil_api_base', $base ? untrailingslashit( $base ) : WCFP_Wasabil_API::DEFAULT_BASE );
			$key = trim( sanitize_text_field( wp_unslash( $_POST['wasabil_api_key'] ?? '' ) ) );
			if ( '' !== $key && '********' !== $key ) {
				wcfp_set_opt( 'wasabil_api_key', preg_replace( '/^Bearer\s+/i', '', $key ) );
			}
			if ( isset( $_POST['wasabil_api_key_clear'] ) ) {
				wcfp_set_opt( 'wasabil_api_key', '' );
			}
			$secret = trim( sanitize_text_field( wp_unslash( $_POST['wasabil_webhook_secret'] ?? '' ) ) );
			if ( '' !== $secret && '********' !== $secret ) {
				wcfp_set_opt( 'wasabil_webhook_secret', $secret );
			}
			if ( isset( $_POST['wasabil_webhook_secret_clear'] ) ) {
				wcfp_set_opt( 'wasabil_webhook_secret', '' );
			}
			$status = sanitize_key( wp_unslash( $_POST['wasabil_auto_status'] ?? '' ) );
			wcfp_set_opt( 'wasabil_auto_status', array_key_exists( 'wc-' . $status, wc_get_order_statuses() ) ? $status : '' );
			wcfp_set_opt( 'wasabil_company_giro_id', absint( $_POST['wasabil_company_giro_id'] ?? 0 ) ?: '' );
			wcfp_set_opt( 'wasabil_company_address_id', absint( $_POST['wasabil_company_address_id'] ?? 0 ) ?: '' );
			wcfp_set_opt( 'wasabil_line_name', 'name' === ( $_POST['wasabil_line_name'] ?? '' ) ? 'name' : 'sku' );
			wcfp_set_opt( 'wasabil_shipping_name', sanitize_text_field( wp_unslash( $_POST['wasabil_shipping_name'] ?? 'Despacho' ) ) ?: 'Despacho' );
			$fields = array();
			foreach ( array_keys( WCFP_Wasabil::field_map() ) as $k ) {
				$fields[ $k ] = sanitize_text_field( wp_unslash( $_POST['wasabil_fields'][ $k ] ?? '' ) );
			}
			wcfp_set_opt( 'wasabil_fields', $fields );
			$notice = '<div class="notice notice-success"><p>Ajustes de Wasabil guardados.</p></div>';
		}
		if ( isset( $_POST['wcfp_regen_token'] ) && check_admin_referer( 'wcfp_regen_token' ) ) {
			wcfp_set_opt( 'wasabil_webhook_token', wp_generate_password( 32, false, false ) );
			$notice = '<div class="notice notice-warning"><p>Token regenerado. Las emisiones nuevas usaran la URL nueva; si la pegaste en otro lado, actualizala.</p></div>';
		}
		if ( isset( $_POST['wcfp_clear_log'] ) && check_admin_referer( 'wcfp_clear_log' ) ) {
			delete_option( WCFP_Wasabil::LOG_OPTION );
		}
		if ( isset( $_POST['wcfp_test_wasabil'] ) && check_admin_referer( 'wcfp_test_wasabil' ) ) {
			$who = WCFP_Wasabil_API::whoami();
			if ( is_wp_error( $who ) ) {
				$notice = '<div class="notice notice-error"><p>&#10007; ' . esc_html( $who->get_error_message() ) . '</p></div>';
			} else {
				$company = WCFP_Wasabil::find_value( $who, array( 'company_name', 'business_name', 'razon_social', 'name' ) );
				$rut     = WCFP_Wasabil::find_value( $who, array( 'company_rut', 'rut' ) );
				$notice  = '<div class="notice notice-success"><p>&#10003; Conectado a Wasabil' . ( $company ? ': <strong>' . esc_html( $company ) . '</strong>' : '' ) . ( $rut ? ' (' . esc_html( $rut ) . ')' : '' ) . '.';
				if ( $rut && '99999999-K' === strtoupper( (string) $rut ) ) {
					$notice .= ' Es la empresa de <strong>pruebas (sandbox)</strong>: los documentos no van al SII.';
				}
				$n       = count( WCFP_Wasabil_API::locations( true ) );
				$notice .= ' ' . (int) $n . ' comunas cargadas.</p></div>';
			}
		}
		if ( isset( $_POST['wcfp_refresh_locations'] ) && check_admin_referer( 'wcfp_refresh_locations' ) ) {
			$n      = count( WCFP_Wasabil_API::locations( true ) );
			$notice = '<div class="notice notice-' . ( $n ? 'success' : 'error' ) . '"><p>' . ( $n ? (int) $n . ' comunas cargadas desde Wasabil.' : 'No se pudieron cargar las comunas: revisa el token.' ) . '</p></div>';
		}

		$enabled    = WCFP_Wasabil::is_enabled();
		$has_key    = WCFP_Wasabil_API::has_token();
		$has_secret = '' !== (string) wcfp_opt( 'wasabil_webhook_secret', '' );
		$hook       = WCFP_Wasabil::webhook_url();
		$log        = WCFP_Wasabil::get_log();
		$map        = WCFP_Wasabil::field_map();
		$locs       = get_option( WCFP_Wasabil_API::LOCATIONS_OPTION, array() );
		$n_locs     = is_array( $locs ) && ! empty( $locs['items'] ) ? count( $locs['items'] ) : 0;
		echo $notice; // phpcs:ignore
		?>
		<div style="max-width:900px;">
		<div style="background:#f0f6fc;border-left:4px solid #2271b1;padding:12px 16px;margin-bottom:18px;">
			<strong>Como funciona.</strong>
			<ol style="margin:8px 0 0 18px;">
				<li><strong>Emitir desde el pedido:</strong> la caja <em>Emitir en Wasabil</em> del pedido arma el documento con los datos del checkout (RUT, razon social, giro, direccion y comuna) y los productos <strong>con IVA incluido</strong>, de modo que el total del documento es igual a lo cobrado. Cuando el SII lo acepta, el PDF se adjunta solo.</li>
				<li><strong>Emitido en la app de Wasabil:</strong> pon el n&deg; de pedido en el campo <em>Referencia</em> al emitir y se adjunta solo; o en el pedido elige origen <em>Wasabil</em> y escribe el folio.</li>
				<li><strong>Automatico:</strong> opcionalmente, emite la boleta o factura (segun lo que eligio el cliente) al pasar el pedido a un estado.</li>
			</ol>
		</div>

		<form method="post"><?php wp_nonce_field( 'wcfp_save_wasabil' ); ?>
		<table class="form-table">
			<tr><th>Activar integracion</th><td><label><input type="checkbox" name="wasabil_enabled" value="1" <?php checked( $enabled ); ?>> Usar Wasabil</label></td></tr>
			<tr><th>Token de la API</th><td>
				<input type="password" name="wasabil_api_key" value="<?php echo $has_key ? '********' : ''; ?>" class="regular-text" autocomplete="new-password">
				<?php if ( $has_key ) : ?><label style="margin-left:8px;"><input type="checkbox" name="wasabil_api_key_clear" value="1"> Borrar</label><?php endif; ?>
				<p class="description">Crealo en <a href="https://app.wasabil.com/api-tokens" target="_blank" rel="noopener">app.wasabil.com/api-tokens</a>. Se envia como <code>Authorization: Bearer</code>. No se muestra una vez guardado.</p>
			</td></tr>
			<tr><th>URL de la API</th><td>
				<input type="url" name="wasabil_api_base" value="<?php echo esc_attr( WCFP_Wasabil_API::base() ); ?>" class="regular-text">
				<p class="description">Normalmente <code><?php echo esc_html( WCFP_Wasabil_API::DEFAULT_BASE ); ?></code>.</p>
			</td></tr>
			<tr><th>Emision automatica</th><td>
				<select name="wasabil_auto_status">
					<option value="">&mdash; No, solo manual &mdash;</option>
					<?php foreach ( wc_get_order_statuses() as $k => $label ) : ?>
						<?php $k = substr( $k, 3 ); ?>
						<option value="<?php echo esc_attr( $k ); ?>" <?php selected( wcfp_opt( 'wasabil_auto_status', '' ), $k ); ?>>Al pasar a "<?php echo esc_html( $label ); ?>"</option>
					<?php endforeach; ?>
				</select>
				<p class="description">Emite la boleta o la factura segun lo que eligio el cliente. Si a una factura le faltan datos, queda una nota en el pedido para emitirla a mano.</p>
			</td></tr>
			<tr><th>Correos</th><td>
				<label><input type="checkbox" name="wasabil_webhook_email" value="1" <?php checked( (int) wcfp_opt( 'wasabil_webhook_email', 1 ), 1 ); ?>> Enviar <strong>el correo de este plugin</strong> con el PDF cuando el documento llegue de Wasabil</label><br>
				<label><input type="checkbox" name="wasabil_send_email" value="1" <?php checked( (int) wcfp_opt( 'wasabil_send_email', 0 ), 1 ); ?>> Que <strong>Wasabil</strong> tambien envie su correo al receptor</label>
			</td></tr>
			<tr><th>Nombre de los productos</th><td>
				<select name="wasabil_line_name">
					<option value="sku" <?php selected( wcfp_opt( 'wasabil_line_name', 'sku' ), 'sku' ); ?>>SKU - nombre (recomendado)</option>
					<option value="name" <?php selected( wcfp_opt( 'wasabil_line_name', 'sku' ), 'name' ); ?>>Solo el nombre</option>
				</select>
				<p class="description">El SII admite 80 caracteres por linea. Con el SKU adelante el producto se reconoce aunque el nombre se corte; el nombre completo va en la descripcion de la linea. El SKU tambien se envia como codigo del producto.</p>
			</td></tr>
			<tr><th>Nombre de la linea de envio</th><td><input type="text" name="wasabil_shipping_name" value="<?php echo esc_attr( wcfp_opt( 'wasabil_shipping_name', 'Despacho' ) ); ?>" class="regular-text"></td></tr>
			<tr><th>Giro / sucursal emisora</th><td>
				ID giro <input type="number" min="0" name="wasabil_company_giro_id" value="<?php echo esc_attr( wcfp_opt( 'wasabil_company_giro_id', '' ) ); ?>" style="width:100px;">
				&nbsp;ID direccion <input type="number" min="0" name="wasabil_company_address_id" value="<?php echo esc_attr( wcfp_opt( 'wasabil_company_address_id', '' ) ); ?>" style="width:100px;">
				<p class="description">Opcional. Vacio = los predeterminados de tu empresa en Wasabil.</p>
			</td></tr>
			<tr><th>Secreto de firma del webhook</th><td>
				<input type="password" name="wasabil_webhook_secret" value="<?php echo $has_secret ? '********' : ''; ?>" class="regular-text" autocomplete="new-password">
				<?php if ( $has_secret ) : ?><label style="margin-left:8px;"><input type="checkbox" name="wasabil_webhook_secret_clear" value="1"> Borrar</label><?php endif; ?>
				<p class="description">Opcional. Si configuras un webhook en Wasabil (Configuracion &rarr; Webhooks), pega aqui su secreto para verificar la firma <code>X-Wasabil-Signature</code>. Las emisiones hechas desde el pedido no lo necesitan: usan la URL con token.</p>
			</td></tr>
		</table>

		<h2 style="margin-top:20px;border-bottom:1px solid #eee;padding-bottom:8px;">Campos del checkout</h2>
		<p class="description">De que campo del checkout sale cada dato de la factura. Los nombres por defecto son los del modulo <em>Campos del checkout</em>; tambien acepta claves de meta (<code>_billing_rut</code>) o campos de otros plugins. Si un dato no esta, se usa el de facturacion de WooCommerce (empresa o nombre, direccion, ciudad, correo).</p>
		<table class="form-table">
			<?php
			$labels = array(
				'tipo'    => 'Boleta o factura',
				'rut'     => 'RUT',
				'name'    => 'Razon social',
				'giro'    => 'Giro',
				'address' => 'Direccion',
				'comuna'  => 'Comuna',
				'email'   => 'Correo para la factura',
			);
			foreach ( $labels as $k => $label ) :
				?>
				<tr><th><?php echo esc_html( $label ); ?></th><td><input type="text" name="wasabil_fields[<?php echo esc_attr( $k ); ?>]" value="<?php echo esc_attr( $map[ $k ] ); ?>" class="regular-text code"></td></tr>
			<?php endforeach; ?>
		</table>
		<?php self::button( 'wcfp_save_wasabil', 'Guardar ajustes de Wasabil' ); ?>
		</form>

		<h2 style="margin-top:30px;border-bottom:1px solid #eee;padding-bottom:8px;">Probar conexion</h2>
		<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
			<form method="post"><?php wp_nonce_field( 'wcfp_test_wasabil' ); ?>
				<button type="submit" name="wcfp_test_wasabil" class="button" <?php disabled( ! $has_key ); ?>>Probar token</button>
			</form>
			<form method="post"><?php wp_nonce_field( 'wcfp_refresh_locations' ); ?>
				<button type="submit" name="wcfp_refresh_locations" class="button" <?php disabled( ! $has_key ); ?>>Actualizar comunas</button>
			</form>
			<span class="description"><?php echo $n_locs ? esc_html( $n_locs . ' comunas en cache.' ) : 'Comunas aun no cargadas.'; ?> Para pruebas usa una cuenta sandbox (RUT 99999999-K): no consume folios reales.</span>
		</div>

		<h2 style="margin-top:30px;border-bottom:1px solid #eee;padding-bottom:8px;">Webhook</h2>
		<p>Las emisiones hechas desde el pedido ya le indican a Wasabil esta URL. Tambien puedes registrarla en Wasabil &rarr; Webhooks para adjuntar los documentos que emitas desde la app (con el n&deg; de pedido en <em>Referencia</em>), o usarla desde Make, Zapier o n8n.</p>
		<input type="text" readonly value="<?php echo esc_attr( $hook ); ?>" class="large-text code" onclick="this.select();">
		<details style="margin:10px 0;">
			<summary style="cursor:pointer;font-weight:600;">Formato generico (automatizaciones)</summary>
			<table class="widefat striped" style="margin-top:8px;font-size:12px;">
				<tr><th style="width:170px;">Pedido</th><td><code>order_number</code>, <code>order_id</code>, <code>pedido</code>, <code>invoice_reference</code>, <code>referencia</code>. Tambien detecta "pedido #123" en <code>observaciones</code> o <code>glosa</code>.</td></tr>
				<tr><th>Tipo</th><td><code>tipo</code> (factura, boleta, nota_credito) o <code>tipo_dte</code> (33/34, 39/41, 61)</td></tr>
				<tr><th>Folio</th><td><code>folio</code></td></tr>
				<tr><th>PDF</th><td><code>pdf_url</code> o <code>pdf_base64</code>; si no viene, se descarga de Wasabil por folio. Tambien acepta el PDF binario en el cuerpo.</td></tr>
				<tr><th>Nota de credito</th><td><code>referencia_folio</code> y <code>motivo</code></td></tr>
			</table>
<pre style="background:#f6f7f7;padding:10px;margin-top:8px;overflow:auto;">{ "order_number": "1234", "tipo_dte": 39, "folio": "5678", "pdf_url": "https://.../boleta.pdf" }</pre>
		</details>
		<form method="post" style="display:inline;"><?php wp_nonce_field( 'wcfp_regen_token' ); ?>
			<button type="submit" name="wcfp_regen_token" class="button" onclick="return confirm('Regenerar el token? La URL anterior dejara de funcionar.')">Regenerar token</button>
		</form>

		<h2 style="margin-top:30px;border-bottom:1px solid #eee;padding-bottom:8px;">Ultimas llamadas recibidas</h2>
		<?php if ( ! $log ) : ?>
			<p class="description">Aun no se han recibido llamadas al webhook.</p>
		<?php else : ?>
			<table class="widefat striped" style="font-size:12px;">
				<thead><tr><th style="width:130px;">Fecha</th><th style="width:60px;">HTTP</th><th>Resultado</th><th>Campos recibidos</th></tr></thead>
				<tbody>
				<?php foreach ( $log as $entry ) : ?>
					<tr>
						<td><?php echo esc_html( $entry['time'] ?? '' ); ?></td>
						<td><?php echo esc_html( $entry['status'] ?? '' ); ?></td>
						<td><?php echo esc_html( $entry['message'] ?? '' ); ?></td>
						<td><code style="font-size:11px;word-break:break-all;"><?php echo esc_html( wp_json_encode( $entry['keys'] ?? array(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) ); ?></code><?php echo ! empty( $entry['binary'] ) ? ' + PDF binario' : ''; ?></td>
					</tr>
				<?php endforeach; ?>
				</tbody>
			</table>
			<form method="post" style="margin-top:8px;"><?php wp_nonce_field( 'wcfp_clear_log' ); ?><button type="submit" name="wcfp_clear_log" class="button">Vaciar registro</button></form>
		<?php endif; ?>
		</div>
		<?php
	}

	/**
	 * Plugin SMTP activo, si se reconoce uno.
	 *
	 * @return string Nombre, o '' si no se detecta ninguno.
	 */
	public static function smtp_plugin() {
		$known = array(
			'FluentSMTP'     => defined( 'FLUENTMAIL' ) || defined( 'FLUENTMAIL_PLUGIN_FILE' ) || class_exists( 'FluentMail\\App\\App', false ) || function_exists( 'fluentMailInit' ),
			'WP Mail SMTP'   => defined( 'WPMS_PLUGIN_VER' ) || class_exists( 'WPMailSMTP\\Core', false ),
			'Post SMTP'      => defined( 'POST_SMTP_VER' ) || class_exists( 'PostmanOptions', false ),
			'Easy WP SMTP'   => defined( 'EASY_WP_SMTP_PLUGIN_FILE' ) || class_exists( 'EasyWPSMTP', false ),
			'SMTP Mailer'    => class_exists( 'SMTP_Mailer', false ),
			'Brevo / Sendinblue' => defined( 'SIB_VERSION' ) || class_exists( 'SIB_Manager', false ),
			'MailPoet'       => class_exists( 'MailPoet\\Mailer\\Mailer', false ),
		);
		// Por carpeta del plugin: no depende de constantes que cambien entre versiones.
		$slugs  = array(
			'FluentSMTP'   => 'fluent-smtp/',
			'WP Mail SMTP' => 'wp-mail-smtp',
			'Post SMTP'    => 'post-smtp/',
			'Easy WP SMTP' => 'easy-wp-smtp/',
		);
		$active = (array) get_option( 'active_plugins', array() );
		if ( is_multisite() ) {
			$active = array_merge( $active, array_keys( (array) get_site_option( 'active_sitewide_plugins', array() ) ) );
		}
		foreach ( $slugs as $name => $prefix ) {
			foreach ( $active as $file ) {
				if ( 0 === strpos( (string) $file, $prefix ) ) {
					return $name . ' activo';
				}
			}
		}
		foreach ( $known as $name => $is_active ) {
			if ( $is_active ) {
				return $name . ' activo';
			}
		}
		return '';
	}

	/* ---------------------------------------------------------------
	   Diagnóstico
	   --------------------------------------------------------------- */

	/**
	 * Pestaña Diagnóstico.
	 */
	public static function tab_diagnostico() {
		$c      = wcfp_color();
		$result = '';
		if ( isset( $_POST['wcfp_test'] ) && check_admin_referer( 'wcfp_test' ) ) {
			$to  = sanitize_email( wp_unslash( $_POST['test_email'] ?? '' ) );
			$err = '';
			$cap = function ( $e ) use ( &$err ) {
				$err = $e->get_error_message();
			};
			add_action( 'wp_mail_failed', $cap );
			$fa      = (string) wcfp_opt( 'email_from_address', get_option( 'admin_email' ) );
			$headers = array( 'Content-Type: text/html; charset=UTF-8' );
			if ( is_email( $fa ) ) {
				$headers[] = 'From: ' . wcfp_opt( 'email_from_name', get_bloginfo( 'name' ) ) . ' <' . $fa . '>';
			}
			$sent = wp_mail( $to, '[' . get_bloginfo( 'name' ) . '] Prueba Kodkulla Facturas', '<p style="font-family:Arial;font-size:14px;color:#333;">&#10003; Correo de prueba enviado correctamente desde <strong>' . esc_html( get_bloginfo( 'name' ) ) . '</strong>.</p>', $headers );
			remove_action( 'wp_mail_failed', $cap );
			$result = $sent
				? '<div class="notice notice-success inline"><p>&#10003; Enviado a <strong>' . esc_html( $to ) . '</strong>. Revisa bandeja y spam.</p></div>'
				: '<div class="notice notice-error inline"><p>&#10007; ' . esc_html( $err ? $err : 'wp_mail() retorno false.' ) . '</p></div>';
		}
		if ( isset( $_POST['wcfp_repair'] ) && check_admin_referer( 'wcfp_repair' ) ) {
			WCFP_Install::install();
			$result = '<div class="notice notice-success inline"><p>Tabla y opciones verificadas.</p></div>';
		}

		global $wpdb;
		$t    = wcfp_table();
		$t_ok = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $t ) ) === $t;
		$cols = $t_ok ? $wpdb->get_col( "SHOW COLUMNS FROM $t" ) : array(); // phpcs:ignore
		$gs   = WCFP_Documents::ghostscript_path();
		$ok   = function ( $txt ) use ( $c ) {
			return '<span style="color:' . esc_attr( $c ) . ';">&#10003; ' . $txt . '</span>';
		};
		$warn = function ( $txt ) {
			return '<span style="color:#b26200;">&#9888; ' . $txt . '</span>';
		};

		$suite = 'No cargada';
		if ( class_exists( 'Kodkulla_Suite', false ) ) {
			$suite = 'v' . ( defined( 'Kodkulla_Suite::VERSION' ) ? Kodkulla_Suite::VERSION : '?' );
			$ref   = new ReflectionClass( 'Kodkulla_Suite' );
			$suite .= ' &middot; <code style="font-size:11px;">' . esc_html( str_replace( ABSPATH, '', (string) $ref->getFileName() ) ) . '</code>';
		}
		$menu = ! empty( $GLOBALS['wcfp_menu_fallback'] ) ? $warn( 'WooCommerce (respaldo)' ) : $ok( 'Kodkulla' );
		?>
		<div style="max-width:760px;">
		<?php echo $result; // phpcs:ignore ?>
		<h2>Prueba de correo</h2>
		<form method="post" style="margin-bottom:24px;"><?php wp_nonce_field( 'wcfp_test' ); ?>
			<input type="email" name="test_email" value="<?php echo esc_attr( get_option( 'admin_email' ) ); ?>" class="regular-text" required>
			<?php self::button( 'wcfp_test', 'Enviar correo de prueba' ); ?>
		</form>
		<hr>
		<h2>Estado del sistema</h2>
		<table class="widefat striped">
			<tr><th style="width:220px;">Tabla BD</th><td><?php echo $t_ok ? $ok( 'Existe' ) : '<span style="color:#c00;">&#10007; No existe</span>'; // phpcs:ignore ?></td></tr>
			<tr><th>Columnas</th><td style="font-size:12px;"><?php echo $t_ok ? esc_html( implode( ', ', $cols ) ) : '&mdash;'; ?></td></tr>
			<tr><th>Version BD</th><td><?php echo esc_html( get_option( 'wc_factura_pdf_db_version', '-' ) ); ?></td></tr>
			<tr><th>Suite Kodkulla</th><td><?php echo $suite; // phpcs:ignore ?></td></tr>
			<tr><th>Menu</th><td><?php echo $menu; // phpcs:ignore ?></td></tr>
			<tr><th>Wasabil</th><td><?php echo WCFP_Wasabil::is_enabled() ? ( WCFP_Wasabil::has_api() ? $ok( 'Activo con token' ) : $warn( 'Activo sin token (solo webhook)' ) ) : '<span style="color:#999;">Desactivado</span>'; // phpcs:ignore ?></td></tr>
			<tr><th>Campos del checkout</th><td><?php echo ! empty( $GLOBALS['wcfp_checkfiedit_standalone'] ) ? $warn( 'Usando el plugin CheckFiEdit independiente: desactivalo, este plugin ya lo incluye' ) : ( class_exists( 'CheckFiEdit_Classic_Checkout', false ) ? $ok( 'Modulo integrado v' . esc_html( CHECKFIEDIT_VERSION ) ) : $warn( 'No cargado' ) ); // phpcs:ignore ?></td></tr>
			<tr><th>Remitente</th><td><?php echo esc_html( wcfp_opt( 'email_from_name', get_bloginfo( 'name' ) ) . ' <' . wcfp_opt( 'email_from_address', get_option( 'admin_email' ) ) . '>' ); ?></td></tr>
			<tr><th>Envio de correo (SMTP)</th><td><?php $smtp = self::smtp_plugin(); echo $smtp ? $ok( esc_html( $smtp ) ) : $warn( 'No se detecto un plugin SMTP: los correos salen con wp_mail() del servidor y pueden caer en spam' ); // phpcs:ignore ?></td></tr>
			<tr><th>Ghostscript</th><td><?php echo $gs ? $ok( esc_html( $gs ) ) : '<span style="color:#999;">No instalado</span>'; // phpcs:ignore ?></td></tr>
			<tr><th>PHP upload_max_filesize</th><td><?php echo esc_html( ini_get( 'upload_max_filesize' ) ); ?> (post_max_size: <?php echo esc_html( ini_get( 'post_max_size' ) ); ?>)</td></tr>
			<tr><th>Cron de limpieza</th><td><?php $n = wp_next_scheduled( 'wc_factura_pdf_auto_cleanup' ); echo $n ? esc_html( wp_date( 'd/m/Y H:i', $n ) ) : $warn( 'No programado' ); // phpcs:ignore ?></td></tr>
			<tr><th>Version plugin</th><td><?php echo esc_html( WC_FACTURA_PDF_VERSION ); ?></td></tr>
		</table>
		<form method="post" style="margin-top:12px;"><?php wp_nonce_field( 'wcfp_repair' ); ?>
			<button type="submit" name="wcfp_repair" class="button">Reparar tabla y opciones</button>
		</form>
		</div>
		<?php
	}

	/* ---------------------------------------------------------------
	   Acerca de
	   --------------------------------------------------------------- */

	/**
	 * Pestaña Acerca de.
	 */
	public static function tab_acerca() {
		$c = wcfp_color();
		?>
		<div style="max-width:640px;text-align:center;padding:40px 20px;">
			<div style="font-size:64px;margin-bottom:16px;">&#129534;</div>
			<h2 style="font-size:26px;color:<?php echo esc_attr( $c ); ?>;margin:0 0 6px;">Kodkulla Facturas</h2>
			<p style="font-size:15px;color:#555;margin:0 0 4px;">Version <?php echo esc_html( WC_FACTURA_PDF_VERSION ); ?></p>
			<p style="font-size:13px;color:#aaa;margin:0 0 28px;">Plugin para WooCommerce &middot; Suite Kodkulla</p>

			<div style="background:#f9f9f9;border:1px solid #eee;border-radius:8px;padding:28px 32px;margin-bottom:24px;text-align:left;">
				<p style="font-size:15px;font-weight:bold;color:#333;margin:0 0 6px;">&#127968; Desarrollado por <a href="https://kodkulla.cl" target="_blank" rel="noopener" style="color:<?php echo esc_attr( $c ); ?>;text-decoration:none;">Kodkulla.cl</a></p>
				<p style="font-size:13px;color:#777;margin:0;">Plugin personalizado para la gestion de documentos tributarios en WooCommerce.</p>
			</div>

			<div style="background:#f0faf4;border:1px solid #c3e6cb;border-radius:8px;padding:28px 32px;margin-bottom:24px;">
				<p style="font-size:28px;margin:0 0 10px;">&#9825;</p>
				<p style="font-size:18px;font-weight:bold;color:#333;margin:0 0 10px;">Hecho con amor con Claude</p>
				<p style="font-size:13px;color:#555;line-height:1.7;margin:0 0 16px;">
					Este plugin fue construido en conversacion directa con <strong>Claude</strong>, el asistente de inteligencia artificial de <strong>Anthropic</strong>.<br>
					Cada funcionalidad fue diseñada iterando y mejorando en dialogo continuo &mdash; de idea a plugin en produccion.
				</p>
				<a href="https://claude.ai" target="_blank" rel="noopener" style="display:inline-block;padding:10px 22px;background:<?php echo esc_attr( $c ); ?>;color:#fff;border-radius:4px;text-decoration:none;font-size:14px;font-weight:600;">Conoce a Claude &rarr;</a>
			</div>

			<div style="background:#fff;border:1px solid #eee;border-radius:8px;padding:24px 28px;text-align:left;">
				<h3 style="margin:0 0 12px;color:#333;font-size:15px;">&#10003; Lo que incluye este plugin</h3>
				<ul style="margin:0;padding-left:18px;font-size:13px;color:#555;line-height:2.1;">
					<li>Adjuntar boletas, facturas y notas de credito PDF a pedidos WooCommerce</li>
					<li>Folio por documento y referencia de la NC al documento que modifica</li>
					<li>NC vinculada a un reembolso de WooCommerce, con motivo y monto en el correo</li>
					<li>Emitir boletas, facturas y notas de credito en Wasabil desde el pedido, con precios con IVA incluido</li>
					<li>Emision automatica por estado del pedido y PDF adjunto solo al ser aceptado por el SII</li>
					<li>Importar por folio lo emitido en la app de Wasabil, o recibirlo por webhook</li>
					<li>Campos del checkout (boleta/factura, RUT, razon social, giro, direccion, comuna) integrados</li>
					<li>Adjuntar tambien desde una URL</li>
					<li>Correo con detalle completo: productos, totales, envio, impuestos</li>
					<li>Plantillas de correo separadas para facturas/boletas y para notas de credito</li>
					<li>Dos estilos de correo, colores y logo personalizables</li>
					<li>Gestion completa: filtrar, buscar, descargar, eliminar documentos</li>
					<li>Auto-eliminacion programada con aviso en el correo</li>
					<li>Seccion "Tus documentos" en la cuenta del cliente</li>
					<li>Compresion PDF con Ghostscript (si esta disponible)</li>
					<li>Compatible con WooCommerce HPOS y con la suite Kodkulla</li>
				</ul>
			</div>
		</div>
		<?php
	}
}
