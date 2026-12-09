<?php
/**
 * Kodkulla Suite — cargador compartido.
 *
 * CONTRATO COMPARTIDO: este archivo debe ser idéntico en todos los plugins
 * Kodkulla. Cada plugin registra su copia embebida de la clase con
 * kodkulla_suite_register( $version, $ruta_de_la_clase ); en plugins_loaded
 * (prioridad 3) se carga la copia de mayor versión y se llama a
 * Kodkulla_Suite::init(), que avisa con do_action( 'kodkulla_suite_loaded' ).
 *
 * @package Kodkulla
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! isset( $GLOBALS['kodkulla_suite_sources'] ) || ! is_array( $GLOBALS['kodkulla_suite_sources'] ) ) {
	$GLOBALS['kodkulla_suite_sources'] = array();
}

if ( ! function_exists( 'kodkulla_suite_register' ) ) {
	/**
	 * Registra una copia candidata de la clase Kodkulla_Suite.
	 *
	 * @param string $version    Versión de la copia (debe coincidir con Kodkulla_Suite::VERSION de esa copia).
	 * @param string $class_file Ruta absoluta a class-kodkulla-suite.php (no al cargador).
	 */
	function kodkulla_suite_register( $version, $class_file ) {
		if ( ! is_string( $version ) || '' === $version || ! is_string( $class_file ) || '' === $class_file ) {
			return;
		}
		$GLOBALS['kodkulla_suite_sources'][ $class_file ] = $version;
	}
}

if ( ! function_exists( 'kodkulla_suite_pick_source' ) ) {
	/**
	 * Devuelve la ruta de la copia con mayor versión que exista en disco.
	 *
	 * @return string Ruta o cadena vacía.
	 */
	function kodkulla_suite_pick_source() {
		$best_file    = '';
		$best_version = '0';
		$sources      = isset( $GLOBALS['kodkulla_suite_sources'] ) ? (array) $GLOBALS['kodkulla_suite_sources'] : array();
		foreach ( $sources as $file => $version ) {
			if ( ! is_readable( $file ) ) {
				continue;
			}
			if ( '' === $best_file || version_compare( $version, $best_version, '>' ) ) {
				$best_file    = $file;
				$best_version = $version;
			}
		}
		return $best_file;
	}
}

if ( ! function_exists( 'kodkulla_suite_boot' ) ) {
	/**
	 * Carga la copia ganadora y arranca la suite. Se ejecuta una sola vez.
	 */
	function kodkulla_suite_boot() {
		static $done = false;
		if ( $done ) {
			return;
		}
		$done = true;

		if ( ! class_exists( 'Kodkulla_Suite', false ) ) {
			$file = kodkulla_suite_pick_source();
			if ( '' === $file ) {
				return;
			}
			require_once $file;
		}

		if ( class_exists( 'Kodkulla_Suite', false ) && is_callable( array( 'Kodkulla_Suite', 'init' ) ) ) {
			Kodkulla_Suite::init();
		}
	}

	add_action( 'plugins_loaded', 'kodkulla_suite_boot', 3 );
}
