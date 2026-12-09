<?php
/**
 * Kodkulla Suite — menú y panel compartido.
 *
 * CONTRATO COMPARTIDO: este archivo debe ser idéntico en todos los plugins
 * Kodkulla. Menú padre con slug "kodkulla" registrado en admin_menu
 * (prioridad 9). Los plugins se suman con Kodkulla_Suite::register_plugin()
 * (estático) dentro del hook 'kodkulla_suite_loaded'.
 *
 * @package Kodkulla
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! class_exists( 'Kodkulla_Suite', false ) ) {

	/**
	 * Suite de plugins Kodkulla.
	 */
	class Kodkulla_Suite {

		/** Versión de esta copia. Debe coincidir con la declarada en kodkulla_suite_register(). */
		const VERSION = '1.0.1';

		/** Slug del menú padre. */
		const MENU_SLUG = 'kodkulla';

		/** @var array<string,array> Plugins registrados, por slug. */
		private static $plugins = array();

		/** @var bool */
		private static $booted = false;

		/**
		 * Arranque (llamado por el cargador en plugins_loaded, prioridad 3).
		 */
		public static function init() {
			if ( self::$booted ) {
				return;
			}
			self::$booted = true;

			add_action( 'admin_menu', array( __CLASS__, 'register_menus' ), 9 );

			do_action( 'kodkulla_suite_loaded', self::VERSION );
		}

		/**
		 * Registra un plugin en la suite.
		 *
		 * Claves: slug y name (obligatorias), menu_title, description, version,
		 * capability, callback, icon, position.
		 *
		 * @param array $args Datos del plugin.
		 * @return bool
		 */
		public static function register_plugin( array $args ) {
			$args = wp_parse_args(
				$args,
				array(
					'slug'        => '',
					'name'        => '',
					'menu_title'  => '',
					'description' => '',
					'version'     => '',
					'capability'  => 'manage_options',
					'callback'    => null,
					'icon'        => '🧩',
					'position'    => 50,
				)
			);

			$slug = sanitize_key( $args['slug'] );
			if ( '' === $slug || '' === trim( (string) $args['name'] ) ) {
				return false;
			}

			$args['slug']       = $slug;
			$args['menu_title'] = '' !== $args['menu_title'] ? $args['menu_title'] : $args['name'];
			$args['capability'] = '' !== $args['capability'] ? $args['capability'] : 'manage_options';
			$args['position']   = (int) $args['position'];

			self::$plugins[ $slug ] = $args;
			return true;
		}

		/**
		 * Plugins registrados, ordenados por posición.
		 *
		 * @return array<string,array>
		 */
		public static function get_plugins() {
			$plugins = self::$plugins;
			uasort(
				$plugins,
				function ( $a, $b ) {
					if ( $a['position'] === $b['position'] ) {
						return strcasecmp( $a['name'], $b['name'] );
					}
					return $a['position'] < $b['position'] ? -1 : 1;
				}
			);
			return $plugins;
		}

		/**
		 * ¿Está registrado este slug?
		 *
		 * @param string $slug Slug.
		 * @return bool
		 */
		public static function has_plugin( $slug ) {
			return isset( self::$plugins[ sanitize_key( $slug ) ] );
		}

		/**
		 * Capacidad del menú padre: la primera capacidad registrada que tenga
		 * el usuario actual (así un gestor de tienda ve el menú).
		 *
		 * @return string
		 */
		public static function parent_capability() {
			foreach ( self::get_plugins() as $plugin ) {
				if ( current_user_can( $plugin['capability'] ) ) {
					return $plugin['capability'];
				}
			}
			return 'manage_options';
		}

		/**
		 * Registra el menú padre y los submenús (admin_menu, prioridad 9).
		 */
		public static function register_menus() {
			$cap = self::parent_capability();

			add_menu_page(
				'Kodkulla',
				'Kodkulla',
				$cap,
				self::MENU_SLUG,
				array( __CLASS__, 'render_dashboard' ),
				'dashicons-screenoptions',
				56
			);

			add_submenu_page( self::MENU_SLUG, 'Kodkulla', 'Panel', $cap, self::MENU_SLUG, array( __CLASS__, 'render_dashboard' ) );

			foreach ( self::get_plugins() as $plugin ) {
				if ( ! is_callable( $plugin['callback'] ) ) {
					continue; // Se muestra en el panel, pero sin submenú.
				}
				add_submenu_page(
					self::MENU_SLUG,
					$plugin['name'],
					$plugin['menu_title'],
					$plugin['capability'],
					$plugin['slug'],
					$plugin['callback']
				);
			}
		}

		/**
		 * Panel principal con las tarjetas de cada plugin.
		 */
		public static function render_dashboard() {
			$plugins = self::get_plugins();
			?>
			<div class="wrap">
				<h1>Kodkulla</h1>
				<p style="color:#646970;">Suite de plugins Kodkulla &middot; núcleo v<?php echo esc_html( self::VERSION ); ?></p>
				<?php if ( empty( $plugins ) ) : ?>
					<p>No hay plugins registrados.</p>
				<?php else : ?>
				<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;margin-top:16px;">
					<?php foreach ( $plugins as $plugin ) : ?>
						<?php
						$can  = current_user_can( $plugin['capability'] );
						$link = ( $can && is_callable( $plugin['callback'] ) ) ? admin_url( 'admin.php?page=' . $plugin['slug'] ) : '';
						?>
						<div style="background:#fff;border:1px solid #dcdcde;border-radius:8px;padding:18px 20px;">
							<div style="font-size:30px;line-height:1;margin-bottom:10px;"><?php echo esc_html( $plugin['icon'] ); ?></div>
							<h2 style="margin:0 0 4px;font-size:16px;"><?php echo esc_html( $plugin['name'] ); ?></h2>
							<?php if ( $plugin['version'] ) : ?>
								<p style="margin:0 0 8px;color:#a7aaad;font-size:12px;">v<?php echo esc_html( $plugin['version'] ); ?></p>
							<?php endif; ?>
							<?php if ( $plugin['description'] ) : ?>
								<p style="margin:0 0 12px;color:#50575e;font-size:13px;"><?php echo esc_html( $plugin['description'] ); ?></p>
							<?php endif; ?>
							<?php if ( $link ) : ?>
								<a class="button button-primary" href="<?php echo esc_url( $link ); ?>">Abrir</a>
							<?php endif; ?>
						</div>
					<?php endforeach; ?>
				</div>
				<?php endif; ?>
			</div>
			<?php
		}
	}
}
