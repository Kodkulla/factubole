<?php
/**
 * Cargador de la librería compartida de Kodkulla Plugins.
 *
 * Todos los plugins de la suite incluyen una copia idéntica de este archivo y
 * de class-kodkulla-suite.php. En tiempo de ejecución gana la copia con la
 * versión más alta, y el menú "Kodkulla Plugins" se registra una sola vez sin
 * importar cuántos plugins de la suite estén activos ni en qué orden carguen.
 *
 * Para añadir un plugin nuevo a la suite:
 *   1. Copia la carpeta includes/kodkulla/ tal cual.
 *   2. En el arranque del plugin:
 *        require_once __DIR__ . '/includes/kodkulla/kodkulla-loader.php';
 *        kodkulla_suite_register( '1.0.0', __DIR__ . '/includes/kodkulla/class-kodkulla-suite.php' );
 *   3. Cuélgate del menú:
 *        add_action( 'kodkulla_suite_loaded', function () { Kodkulla_Suite::register_plugin( array( ... ) ); } );
 *
 * @package Kodkulla
 */

defined( 'ABSPATH' ) || exit;

if ( ! function_exists( 'kodkulla_suite_register' ) ) {

	/**
	 * Anota una copia candidata de la librería compartida.
	 *
	 * @param string $version Versión de esta copia.
	 * @param string $file    Ruta a class-kodkulla-suite.php.
	 */
	function kodkulla_suite_register( $version, $file ) {
		if ( ! isset( $GLOBALS['kodkulla_suite_sources'] ) ) {
			$GLOBALS['kodkulla_suite_sources'] = array();
			// Prioridad 3: antes de que los plugins de la suite arranquen (10).
			add_action( 'plugins_loaded', 'kodkulla_suite_boot', 3 );
		}

		$GLOBALS['kodkulla_suite_sources'][ (string) $version ] = $file;
	}

	/**
	 * Carga la copia más reciente y avisa a los plugins de la suite.
	 */
	function kodkulla_suite_boot() {
		if ( class_exists( 'Kodkulla_Suite' ) ) {
			return;
		}

		$sources = $GLOBALS['kodkulla_suite_sources'];
		uksort( $sources, 'version_compare' );
		$file = end( $sources );

		if ( ! $file || ! is_readable( $file ) ) {
			return;
		}

		require_once $file;

		if ( ! class_exists( 'Kodkulla_Suite' ) ) {
			return;
		}

		Kodkulla_Suite::init();

		/**
		 * Momento en que los plugins de la suite registran su página.
		 *
		 * @param string $version Versión de la librería que ha ganado.
		 */
		do_action( 'kodkulla_suite_loaded', Kodkulla_Suite::VERSION );
	}
}
