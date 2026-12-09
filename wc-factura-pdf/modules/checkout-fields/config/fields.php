<?php
/**
 * ============================================================================
 *  Kodkulla Checkout Field Editor - CONFIGURACIÓN DE CAMPOS
 * ============================================================================
 *
 *  ESTE ES EL ÚNICO ARCHIVO QUE NECESITAS TOCAR.
 *
 *  Estructura:
 *
 *  'grupos' => [
 *      'id_del_grupo' => [
 *          'title'    => 'Título visible del bloque',   (opcional)
 *          'section'  => 'order',                       (dónde se pinta)
 *          'priority' => 100,                           (orden entre grupos)
 *          'enabled'  => true,                          (on/off rápido)
 *          'show_if'  => [...],                         (condición para TODO el grupo)
 *          'fields'   => [ 'id_campo' => [ ...opciones... ] ],
 *      ],
 *  ]
 *
 * ---------------------------------------------------------------------------
 *  'section' (dónde aparece el grupo)
 * ---------------------------------------------------------------------------
 *  Secciones estándar (se integran en el array de WooCommerce):
 *    'billing'   -> dentro de "Detalles de facturación"
 *    'shipping'  -> dentro de "Dirección de envío"
 *    'order'     -> dentro de "Información adicional" (junto a las notas)
 *    'account'   -> junto a los campos de creación de cuenta
 *
 *  Secciones por hook (se pintan en un punto concreto de la plantilla):
 *    'before_customer_details', 'after_customer_details',
 *    'after_billing', 'after_shipping',
 *    'before_order_notes', 'after_order_notes', 'before_payment'
 *
 *  En el checkout en BLOQUES el mapeo es automático:
 *    billing/shipping/after_billing/after_shipping -> 'address'
 *    account                                       -> 'contact'
 *    el resto                                      -> 'order'
 *  Se puede forzar con 'blocks_location' => 'contact'|'address'|'order'.
 *
 * ---------------------------------------------------------------------------
 *  Opciones de cada campo
 * ---------------------------------------------------------------------------
 *  'type'        text | textarea | select | radio | checkbox | email | tel |
 *                number | date | password | country | state
 *  'label'       Etiqueta visible.
 *  'placeholder' Texto de ayuda dentro del input.
 *  'description' Texto pequeño bajo el campo.
 *  'required'    true | false. Si el campo es condicional, solo se exige
 *                cuando está visible.
 *  'default'     Valor por defecto.
 *  'options'     ['valor' => 'Etiqueta'] para select / radio.
 *  'priority'    Orden dentro del grupo (10, 20, 30...).
 *  'class'       Clases del contenedor. Útiles: 'form-row-wide',
 *                'form-row-first', 'form-row-last'.
 *  'maxlength'   Largo máximo.
 *  'pattern'     Expresión regular HTML5 (también se valida en servidor).
 *  'validate'    'rut' | 'email' | 'phone' | 'number' | 'url' | callable
 *                (o un array con varios).
 *  'sanitize'    'text' | 'textarea' | 'email' | 'rut' | 'digits' | callable
 *  'error_message' Mensaje propio si falla la validación de formato.
 *  'show_if'     Condición de visibilidad (ver abajo).
 *  'classic'     false para no mostrarlo en el checkout clásico.
 *  'blocks'      false para no mostrarlo en el checkout en bloques.
 *  'show_in_admin' / 'show_in_email' / 'show_in_order'
 *                Dónde se muestra el valor guardado (por defecto, en los tres).
 *
 * ---------------------------------------------------------------------------
 *  'show_if' - campos condicionales ("según cosa")
 * ---------------------------------------------------------------------------
 *  Forma corta (una sola condición):
 *      'show_if' => [ 'field' => 'tipo_documento', 'value' => 'factura' ],
 *
 *  Forma larga (varias condiciones):
 *      'show_if' => [
 *          'relation' => 'AND',   // AND | OR
 *          'rules'    => [
 *              [ 'field' => 'tipo_documento', 'compare' => '=',  'value' => 'factura' ],
 *              [ 'field' => 'pais',           'compare' => 'in', 'value' => [ 'CL', 'AR' ] ],
 *          ],
 *      ],
 *
 *  'compare' admite: '=', '!=', 'in', 'not_in', 'empty', 'not_empty', 'contains'.
 *  El campo que se referencia en 'field' debe existir en esta configuración
 *  (puede estar en otro grupo, pero debe compartir sección en el checkout
 *  en bloques para que la condición se evalúe en el servidor).
 *
 * ---------------------------------------------------------------------------
 *  Cómo modificar sin editar este archivo
 * ---------------------------------------------------------------------------
 *  1) Copia este archivo a tu tema como  checkfiedit-fields.php  (en la raíz
 *     del tema o tema hijo). Si existe, tiene prioridad sobre este.
 *  2) O usa el filtro desde functions.php:
 *
 *     add_filter( 'checkfiedit_fields_config', function ( $config ) {
 *         $config['groups']['facturacion']['fields']['empresa_giro']['required'] = false;
 *         return $config;
 *     } );
 *
 * ============================================================================
 *
 * @package CheckFiEdit
 */

defined( 'ABSPATH' ) || exit;

return array(

	'groups' => array(

		/**
		 * ------------------------------------------------------------------
		 * EJEMPLO PRINCIPAL: Boleta / Factura
		 * ------------------------------------------------------------------
		 * Si el cliente elige "Factura" aparecen los datos de la empresa.
		 * Si elige "Boleta" quedan ocultos y no se exigen ni se guardan.
		 */
		'facturacion' => array(
			'title'           => __( 'Boleta o factura', 'checkfiedit' ),
			'description'     => __( 'Si necesitas factura, con tu RUT completamos los datos de la empresa.', 'checkfiedit' ),
			// Al final de los datos de facturación, con su propio título: así
			// queda en el primer paso del checkout y WooCommerce lo valida.
			'section'         => 'billing',
			'priority'        => 200,
			// En el checkout de bloques no hay sección propia: va con el pedido.
			'blocks_location' => 'order',
			'enabled'  => true,
			'fields'   => array(

				'tipo_documento' => array(
					'type'     => 'radio',
					'label'    => __( '¿Qué documento necesitas?', 'checkfiedit' ),
					'required' => true,
					'default'  => 'boleta',
					'priority' => 10,
					'class'    => array( 'form-row-wide' ),
					'options'  => array(
						'boleta'  => __( 'Boleta', 'checkfiedit' ),
						'factura' => __( 'Factura', 'checkfiedit' ),
					),
				),

				'empresa_razon_social' => array(
					'type'        => 'text',
					'label'       => __( 'Razón social', 'checkfiedit' ),
					'placeholder' => __( 'Comercializadora Ejemplo SpA', 'checkfiedit' ),
					'required'    => true,
					'priority'    => 20,
					'class'       => array( 'form-row-wide' ),
					'show_if'     => array(
						'field' => 'tipo_documento',
						'value' => 'factura',
					),
				),

				'empresa_rut' => array(
					'type'          => 'text',
					'label'         => __( 'RUT de la empresa', 'checkfiedit' ),
					'placeholder'   => __( '76123456-0', 'checkfiedit' ),
					'description'   => __( 'Con guion y dígito verificador.', 'checkfiedit' ),
					'required'      => true,
					'priority'    => 15,
					'class'         => array( 'form-row-wide' ),
					'maxlength'     => 12,
					'sanitize'      => 'rut',
					'validate'      => 'rut',
					'error_message' => __( 'El RUT de la empresa no es válido. Revisa el dígito verificador.', 'checkfiedit' ),
					'show_if'       => array(
						'field' => 'tipo_documento',
						'value' => 'factura',
					),
				),

				'empresa_giro' => array(
					'type'        => 'text',
					'label'       => __( 'Giro', 'checkfiedit' ),
					'placeholder' => __( 'Venta al por menor', 'checkfiedit' ),
					'required'    => true,
					'priority'    => 40,
					'class'       => array( 'form-row-wide' ),
					'show_if'     => array(
						'field' => 'tipo_documento',
						'value' => 'factura',
					),
				),

				'empresa_direccion' => array(
					'type'        => 'text',
					'label'       => __( 'Dirección de facturación', 'checkfiedit' ),
					'placeholder' => __( 'Calle 123, Comuna, Ciudad', 'checkfiedit' ),
					'required'    => false,
					'priority'    => 50,
					'class'       => array( 'form-row-wide' ),
					'show_if'     => array(
						'field' => 'tipo_documento',
						'value' => 'factura',
					),
				),

				// La clave NO debe contener "comuna", "city", "ciudad", "state",
				// "district" ni "localidad": el plugin Kodkulla Despacho por Comuna
				// lee cualquier campo con esos nombres para calcular el envio, y
				// esta es la comuna de la empresa, no la de entrega.
				'empresa_municipio' => array(
					'type'        => 'text',
					'label'       => __( 'Comuna de facturación', 'checkfiedit' ),
					'placeholder' => __( 'Providencia', 'checkfiedit' ),
					'description' => __( 'La comuna del domicilio tributario de la empresa.', 'checkfiedit' ),
					'required'    => true,
					'priority'    => 55,
					'class'       => array( 'form-row-wide' ),
					'show_if'     => array(
						'field' => 'tipo_documento',
						'value' => 'factura',
					),
				),

				'empresa_contacto_email' => array(
					'type'          => 'email',
					'label'         => __( 'Email para recibir la factura', 'checkfiedit' ),
					'required'      => false,
					'priority'      => 60,
					'class'         => array( 'form-row-wide' ),
					'sanitize'      => 'email',
					'validate'      => 'email',
					'error_message' => __( 'Escribe un email válido para el envío de la factura.', 'checkfiedit' ),
					'show_if'       => array(
						'field' => 'tipo_documento',
						'value' => 'factura',
					),
				),
			),
		),

		/**
		 * ------------------------------------------------------------------
		 * EJEMPLO 2 (desactivado): preferencias de entrega
		 * ------------------------------------------------------------------
		 * Cambia 'enabled' => true para verlo en el checkout.
		 * Muestra un checkbox que abre un textarea condicional.
		 */
		'entrega' => array(
			'title'    => __( 'Preferencias de entrega', 'checkfiedit' ),
			'section'  => 'order',
			'priority' => 200,
			'enabled'  => false,
			'fields'   => array(

				'fecha_preferida' => array(
					'type'     => 'date',
					'label'    => __( 'Fecha preferida de entrega', 'checkfiedit' ),
					'required' => false,
					'priority' => 10,
					'class'    => array( 'form-row-wide' ),
				),

				'tiene_instrucciones' => array(
					'type'     => 'checkbox',
					'label'    => __( 'Quiero dejar instrucciones especiales', 'checkfiedit' ),
					'required' => false,
					'priority' => 20,
					'class'    => array( 'form-row-wide' ),
				),

				'instrucciones' => array(
					'type'        => 'textarea',
					'label'       => __( 'Instrucciones para el repartidor', 'checkfiedit' ),
					'placeholder' => __( 'Timbre roto, llamar al llegar...', 'checkfiedit' ),
					'required'    => true,
					'priority'    => 30,
					'class'       => array( 'form-row-wide' ),
					'sanitize'    => 'textarea',
					'show_if'     => array(
						'field'   => 'tiene_instrucciones',
						'compare' => '=',
						'value'   => '1',
					),
				),
			),
		),

		/**
		 * ------------------------------------------------------------------
		 * EJEMPLO 3 (desactivado): campo extra en facturación
		 * ------------------------------------------------------------------
		 * Muestra cómo poner un campo dentro de la sección de facturación
		 * y condicionarlo a otro campo del mismo grupo.
		 */
		'datos_extra' => array(
			'title'    => __( 'Datos adicionales', 'checkfiedit' ),
			'section'  => 'billing',
			'priority' => 300,
			'enabled'  => false,
			'fields'   => array(

				'es_empresa' => array(
					'type'     => 'select',
					'label'    => __( 'Tipo de cliente', 'checkfiedit' ),
					'required' => true,
					'default'  => 'persona',
					'priority' => 10,
					'class'    => array( 'form-row-wide' ),
					'options'  => array(
						'persona' => __( 'Persona natural', 'checkfiedit' ),
						'empresa' => __( 'Empresa', 'checkfiedit' ),
					),
				),

				'orden_de_compra' => array(
					'type'      => 'text',
					'label'     => __( 'N.º de orden de compra', 'checkfiedit' ),
					'required'  => false,
					'priority'  => 20,
					'maxlength' => 40,
					'class'     => array( 'form-row-wide' ),
					'show_if'   => array(
						'field' => 'es_empresa',
						'value' => 'empresa',
					),
				),
			),
		),
	),
);
