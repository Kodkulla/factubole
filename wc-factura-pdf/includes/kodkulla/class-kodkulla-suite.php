<?php
/**
 * Menú compartido "Kodkulla Plugins".
 *
 * Librería común a todos los plugins de la suite. No la edites en un plugin
 * suelto: cambia la copia de referencia, sube la versión y replícala, porque
 * en ejecución gana la copia con la versión más alta.
 *
 * @package Kodkulla
 */

defined( 'ABSPATH' ) || exit;

if ( class_exists( 'Kodkulla_Suite' ) ) {
	return;
}

/**
 * Registro de plugins de la suite y menú del escritorio.
 */
class Kodkulla_Suite {

	/**
	 * Versión de esta copia de la librería.
	 */
	const VERSION = '1.0.1';

	/**
	 * Slug del menú de primer nivel.
	 */
	const MENU_SLUG = 'kodkulla';

	/**
	 * Autor de la suite.
	 */
	const AUTHOR = 'Kodkulla';

	/**
	 * Sitio web de la suite.
	 */
	const AUTHOR_URL = 'https://kodkulla.cl';

	/**
	 * Plugins registrados, indexados por slug.
	 *
	 * @var array
	 */
	protected static $plugins = array();

	/**
	 * Engancha el menú.
	 */
	public static function init() {
		// Prioridad 9: el menú padre existe antes de que WordPress procese
		// los submenús que registran otros plugins en la prioridad 10.
		add_action( 'admin_menu', array( __CLASS__, 'admin_menu' ), 9 );
		add_action( 'admin_head', array( __CLASS__, 'menu_styles' ) );
	}

	/**
	 * Añade un plugin al menú de la suite.
	 *
	 * @param array $args {
	 *     @type string   $slug        Obligatorio. Slug único del plugin.
	 *     @type string   $name        Obligatorio. Nombre visible.
	 *     @type string   $menu_title  Título en el menú. Por defecto, $name.
	 *     @type string   $description Descripción corta para el panel.
	 *     @type string   $version     Versión del plugin.
	 *     @type string   $capability  Capacidad requerida. Por defecto manage_options.
	 *     @type callable $callback    Función que pinta la página.
	 *     @type string   $icon        Emoji o dashicon para la tarjeta del panel.
	 *     @type string   $docs_url    Enlace a documentación.
	 * }
	 * @return bool True si se ha registrado.
	 */
	public static function register_plugin( array $args ) {
		if ( empty( $args['slug'] ) || empty( $args['name'] ) ) {
			return false;
		}

		$slug = sanitize_key( $args['slug'] );

		self::$plugins[ $slug ] = wp_parse_args(
			$args,
			array(
				'slug'        => $slug,
				'menu_title'  => $args['name'],
				'description' => '',
				'version'     => '',
				'capability'  => 'manage_options',
				'callback'    => null,
				'icon'        => '',
				'docs_url'    => '',
				'position'    => 10,
			)
		);

		return true;
	}

	/**
	 * Plugins registrados.
	 *
	 * @return array
	 */
	public static function get_plugins() {
		$plugins = self::$plugins;

		uasort(
			$plugins,
			static function ( $a, $b ) {
				return (int) $a['position'] <=> (int) $b['position'];
			}
		);

		return $plugins;
	}

	/**
	 * Capacidad del menú padre: la primera que tenga el usuario actual.
	 *
	 * Así un gestor de tienda ve el menú aunque no sea administrador.
	 *
	 * @return string
	 */
	protected static function parent_capability() {
		foreach ( self::get_plugins() as $plugin ) {
			if ( current_user_can( $plugin['capability'] ) ) {
				return $plugin['capability'];
			}
		}

		return 'manage_options';
	}

	/**
	 * Construye el menú.
	 */
	public static function admin_menu() {
		if ( empty( self::$plugins ) ) {
			return;
		}

		$capability = self::parent_capability();

		add_menu_page(
			__( 'Kodkulla Plugins', 'kodkulla' ),
			__( 'Kodkulla', 'kodkulla' ),
			$capability,
			self::MENU_SLUG,
			array( __CLASS__, 'render_dashboard' ),
			self::menu_icon(),
			56
		);

		// Renombra el primer submenú, que WordPress duplica del padre.
		add_submenu_page(
			self::MENU_SLUG,
			__( 'Kodkulla Plugins', 'kodkulla' ),
			__( 'Panel', 'kodkulla' ),
			$capability,
			self::MENU_SLUG,
			array( __CLASS__, 'render_dashboard' )
		);

		foreach ( self::get_plugins() as $plugin ) {
			if ( ! is_callable( $plugin['callback'] ) ) {
				continue;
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
	 * Icono del menú en SVG embebido.
	 *
	 * @return string
	 */
	protected static function menu_icon() {
		$svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path fill="black" d="M3 2h3v6.2L11.1 2H15l-5.4 6.6L15.4 18h-3.7L7.6 10.9 6 12.8V18H3V2z"/></svg>';

		return 'data:image/svg+xml;base64,' . base64_encode( $svg ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode
	}

	/**
	 * Un poco de aire en el icono del menú.
	 */
	public static function menu_styles() {
		echo '<style>#adminmenu .toplevel_page_' . esc_attr( self::MENU_SLUG ) . ' .wp-menu-image img{width:20px;height:20px;padding:7px 0 0;opacity:.7}</style>';
	}

	/**
	 * Panel de la suite.
	 */
	public static function render_dashboard() {
		if ( ! current_user_can( self::parent_capability() ) ) {
			return;
		}

		echo '<div class="wrap kodkulla-dashboard">';
		echo '<h1>' . esc_html__( 'Kodkulla Plugins', 'kodkulla' ) . '</h1>';
		echo '<p class="description">' . esc_html__( 'Plugins de la suite instalados en este sitio.', 'kodkulla' ) . '</p>';

		echo '<div class="kodkulla-cards">';

		foreach ( self::get_plugins() as $plugin ) {
			if ( ! current_user_can( $plugin['capability'] ) ) {
				continue;
			}

			$url = admin_url( 'admin.php?page=' . rawurlencode( $plugin['slug'] ) );

			echo '<div class="kodkulla-card">';
			echo '<h2>';

			if ( $plugin['icon'] ) {
				echo '<span class="kodkulla-card__icon">' . esc_html( $plugin['icon'] ) . '</span> ';
			}

			echo esc_html( $plugin['name'] ) . '</h2>';

			if ( $plugin['version'] ) {
				echo '<p class="kodkulla-card__version">v' . esc_html( $plugin['version'] ) . '</p>';
			}

			if ( $plugin['description'] ) {
				echo '<p>' . esc_html( $plugin['description'] ) . '</p>';
			}

			echo '<p><a class="button button-primary" href="' . esc_url( $url ) . '">' . esc_html__( 'Abrir', 'kodkulla' ) . '</a>';

			if ( $plugin['docs_url'] ) {
				echo ' <a class="button" href="' . esc_url( $plugin['docs_url'] ) . '" target="_blank" rel="noopener">' . esc_html__( 'Documentación', 'kodkulla' ) . '</a>';
			}

			echo '</p></div>';
		}

		echo '</div>';

		echo '<p class="kodkulla-credits">' . sprintf(
			/* translators: 1: nombre del autor, 2: enlace a su sitio web. */
			esc_html__( 'Suite desarrollada por %1$s · %2$s', 'kodkulla' ),
			'<strong>' . esc_html( self::AUTHOR ) . '</strong>',
			'<a href="' . esc_url( self::AUTHOR_URL ) . '" target="_blank" rel="noopener">' .
				esc_html( str_replace( 'https://', '', self::AUTHOR_URL ) ) . '</a>'
		) . '</p>';

		echo '<style>
			.kodkulla-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;margin-top:20px;max-width:1100px}
			.kodkulla-card{background:#fff;border:1px solid #dcdcde;border-radius:6px;padding:16px 20px}
			.kodkulla-card h2{margin:0 0 4px;font-size:16px}
			.kodkulla-card__version{margin:0 0 8px;color:#787c82;font-size:12px}
			.kodkulla-credits{margin-top:24px;color:#787c82;font-size:12px}
		</style>';

		echo '</div>';
	}
}
