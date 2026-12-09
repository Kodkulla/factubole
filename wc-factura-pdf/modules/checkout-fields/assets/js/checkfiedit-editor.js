/**
 * CheckFiEdit - editor visual de campos del checkout.
 *
 * App sin dependencias de build: estado en memoria, render completo en cada
 * cambio y guardado contra la REST API del plugin.
 */
( function ( wp, $ ) {
	'use strict';

	var boot = window.CheckFiEditEditor || {};
	var schema = boot.schema || {};
	var i18n = boot.i18n || {};

	var state = {
		groups: ( boot.state && boot.state.groups ) || [],
		source: ( boot.state && boot.state.source ) || {},
		dirty: false,
		saving: false,
		notice: null,
		open: {},        // grupos desplegados
		editing: null,   // { group: idx, field: idx } del campo abierto
		importing: false,
		preview: {}      // valores del panel de previsualización
	};

	var root = document.getElementById( 'checkfiedit-editor' );

	// ---------------------------------------------------------------- utils

	function esc( value ) {
		return String( value === undefined || value === null ? '' : value )
			.replace( /&/g, '&amp;' )
			.replace( /</g, '&lt;' )
			.replace( />/g, '&gt;' )
			.replace( /"/g, '&quot;' )
			.replace( /'/g, '&#39;' );
	}

	function slugify( text, fallback ) {
		var slug = String( text || '' )
			.toLowerCase()
			.normalize( 'NFD' )
			.replace( /[\u0300-\u036f]/g, '' )
			.replace( /[^a-z0-9]+/g, '_' )
			.replace( /^_+|_+$/g, '' );

		return slug || fallback;
	}

	/**
	 * Genera una clave que no choque con ninguna otra del formulario.
	 *
	 * @param {string} base    Clave deseada.
	 * @param {string} exclude Clave propia, que no cuenta como choque.
	 * @return {string} Clave libre.
	 */
	function uniqueFieldKey( base, exclude ) {
		var taken = {};

		state.groups.forEach( function ( group ) {
			group.fields.forEach( function ( field ) {
				if ( field.key !== exclude ) {
					taken[ field.key ] = true;
				}
			} );
		} );

		var candidate = base;
		var n = 2;

		while ( taken[ candidate ] ) {
			candidate = base + '_' + n;
			n++;
		}

		return candidate;
	}

	function uniqueGroupId( base, exclude ) {
		var taken = {};

		state.groups.forEach( function ( group ) {
			if ( group.id !== exclude ) {
				taken[ group.id ] = true;
			}
		} );

		var candidate = base;
		var n = 2;

		while ( taken[ candidate ] ) {
			candidate = base + '_' + n;
			n++;
		}

		return candidate;
	}

	function select( name, options, current, attrs ) {
		var html = '<select ' + ( attrs || '' ) + ' data-field="' + esc( name ) + '">';

		Object.keys( options ).forEach( function ( value ) {
			html += '<option value="' + esc( value ) + '"' +
				( String( current ) === value ? ' selected' : '' ) + '>' +
				esc( options[ value ] ) + '</option>';
		} );

		return html + '</select>';
	}

	function markDirty() {
		state.dirty = true;
	}

	// ------------------------------------------------------------- plantillas

	function renderToolbar() {
		var source = state.source || {};
		var badge = '';

		if ( 'database' === source.type ) {
			badge = '<span class="checkfiedit-badge checkfiedit-badge--db">' + esc( source.label ) + '</span>';
		} else {
			badge = '<span class="checkfiedit-badge">' + esc( source.label ) +
				( source.path ? ' <code>' + esc( source.path ) + '</code>' : '' ) + '</span>';
		}

		return '<div class="checkfiedit-toolbar">' +
			'<div class="checkfiedit-toolbar__left">' +
				'<button type="button" class="button button-primary" data-action="save"' +
					( state.saving ? ' disabled' : '' ) + '>' +
					( state.saving ? 'Guardando…' : 'Guardar cambios' ) + '</button>' +
				'<button type="button" class="button" data-action="add-group">Añadir grupo</button>' +
				( state.dirty ? '<span class="checkfiedit-dirty">' + esc( i18n.unsaved ) + '</span>' : '' ) +
			'</div>' +
			'<div class="checkfiedit-toolbar__right">' +
				'<span class="checkfiedit-source">Fuente activa: ' + badge + '</span>' +
				'<button type="button" class="button-link" data-action="export">Exportar</button>' +
				'<button type="button" class="button-link" data-action="import">Importar</button>' +
				( boot.checkoutUrl
					? '<a class="button-link" href="' + esc( boot.checkoutUrl ) + '" target="_blank" rel="noopener">Ver el checkout</a>'
					: '' ) +
				( 'database' === source.type
					? '<button type="button" class="button-link checkfiedit-danger" data-action="reset">Volver al archivo</button>'
					: '' ) +
			'</div>' +
		'</div>' +
		( state.importing
			? '<div class="checkfiedit-import">' +
				'<p><label for="checkfiedit-import-json">' + esc( i18n.importPrompt ) + '</label></p>' +
				'<textarea id="checkfiedit-import-json" data-import-json rows="8" ' +
					'placeholder=\'{"groups": [ ... ]}\'></textarea>' +
				'<p><button type="button" class="button button-primary" data-action="import-apply">Importar</button> ' +
				'<button type="button" class="button" data-action="import-cancel">Cancelar</button></p>' +
			'</div>'
			: '' );
	}

	function renderNotice() {
		if ( ! state.notice ) {
			return '';
		}

		return '<div class="notice notice-' + esc( state.notice.type ) + ' is-dismissible checkfiedit-notice">' +
			'<p>' + esc( state.notice.text ) + '</p></div>';
	}

	function renderConditions( conditions, scope, currentKey ) {
		var rules = ( conditions && conditions.rules ) || [];
		var available = {};

		// Solo se puede depender de campos que existan y no de uno mismo.
		state.groups.forEach( function ( group ) {
			group.fields.forEach( function ( field ) {
				if ( field.key !== currentKey ) {
					available[ field.key ] = ( field.label || field.key ) + ' (' + field.key + ')';
				}
			} );
		} );

		var html = '<div class="checkfiedit-conditions" data-scope="' + esc( scope ) + '">';

		if ( ! Object.keys( available ).length ) {
			return html + '<p class="description">Crea al menos otro campo para poder condicionar este.</p></div>';
		}

		if ( rules.length > 1 ) {
			html += '<p class="checkfiedit-conditions__relation">Se cumple ' +
				select( 'relation', { AND: 'todas las reglas', OR: 'alguna regla' },
					( conditions && conditions.relation ) || 'AND', 'data-cond-relation="1"' ) +
			'</p>';
		}

		rules.forEach( function ( rule, index ) {
			var needsValue = -1 === [ 'empty', 'not_empty' ].indexOf( rule.compare );

			html += '<div class="checkfiedit-rule" data-rule="' + index + '">' +
				select( 'field', available, rule.field, 'data-cond="field"' ) +
				select( 'compare', schema.comparisons, rule.compare, 'data-cond="compare"' ) +
				( needsValue
					? '<input type="text" data-cond="value" value="' + esc( rule.value ) + '" placeholder="valor">'
					: '' ) +
				'<button type="button" class="button-link checkfiedit-danger" data-action="remove-rule">Quitar</button>' +
			'</div>';
		} );

		html += '<button type="button" class="button button-small" data-action="add-rule">Añadir condición</button>';

		return html + '</div>';
	}

	function renderFieldEditor( field, groupIndex, fieldIndex ) {
		var hasOptions = -1 !== [ 'select', 'radio' ].indexOf( field.type );
		var isCheckbox = 'checkbox' === field.type;
		var blocksType = boot.blocksApi ? mapBlocksType( field.type ) : null;
		var html = '<div class="checkfiedit-field-editor" data-group="' + groupIndex + '" data-field-index="' + fieldIndex + '">';

		html += '<div class="checkfiedit-grid">' +
			'<label>Etiqueta<input type="text" data-field="label" value="' + esc( field.label ) + '"></label>' +
			'<label>Clave (identificador)<input type="text" data-field="key" value="' + esc( field.key ) + '">' +
				'<span class="description">Meta key: <code>' + esc( field.meta_key || ( '_checkfiedit_' + field.key ) ) + '</code></span></label>' +
			'<label>Tipo' + select( 'type', schema.types, field.type ) +
				( blocksType && blocksType !== field.type
					? '<span class="description">En el checkout en bloques se muestra como <code>' + esc( blocksType ) + '</code>.</span>'
					: '' ) + '</label>' +
			'<label>Ancho' + select( 'width', schema.widths, field.width ) + '</label>' +
		'</div>';

		html += '<div class="checkfiedit-grid">' +
			( isCheckbox ? '' : '<label>Marcador de posición<input type="text" data-field="placeholder" value="' + esc( field.placeholder ) + '"></label>' ) +
			'<label>Texto de ayuda<input type="text" data-field="description" value="' + esc( field.description ) + '"></label>' +
			'<label>Valor por defecto<input type="text" data-field="default" value="' + esc( field.default ) + '"></label>' +
		'</div>';

		if ( hasOptions ) {
			html += '<div class="checkfiedit-options"><h4>Opciones</h4>';

			( field.options || [] ).forEach( function ( option, index ) {
				html += '<div class="checkfiedit-option" data-option="' + index + '">' +
					'<input type="text" data-option-part="value" value="' + esc( option.value ) + '" placeholder="valor">' +
					'<input type="text" data-option-part="label" value="' + esc( option.label ) + '" placeholder="Etiqueta visible">' +
					'<button type="button" class="button-link checkfiedit-danger" data-action="remove-option">Quitar</button>' +
				'</div>';
			} );

			html += '<button type="button" class="button button-small" data-action="add-option">Añadir opción</button></div>';
		}

		html += '<div class="checkfiedit-grid">' +
			'<label><input type="checkbox" data-field="required"' + ( field.required ? ' checked' : '' ) + '> Obligatorio</label>' +
			'<label>Validación' + select( 'validate', $.extend( { '': 'Sin validación' }, schema.validators ),
				( field.validate && field.validate[0] ) || '' ) + '</label>' +
			'<label>Saneado' + select( 'sanitize', schema.sanitizers, field.sanitize ) + '</label>' +
			'<label>Largo máximo<input type="number" min="0" data-field="maxlength" value="' + esc( field.maxlength || '' ) + '"></label>' +
		'</div>';

		html += '<label class="checkfiedit-wide">Mensaje de error propio' +
			'<input type="text" data-field="error_message" value="' + esc( field.error_message ) + '" placeholder="Se usa cuando falla la validación"></label>';

		html += '<div class="checkfiedit-section"><h4>Mostrar este campo si…</h4>' +
			renderConditions( field.show_if, 'field', field.key ) + '</div>';

		html += '<div class="checkfiedit-section"><h4>Dónde aparece</h4><div class="checkfiedit-flags">' +
			flagBox( 'classic', 'Checkout clásico', field.classic ) +
			flagBox( 'blocks', 'Checkout en bloques', field.blocks ) +
			flagBox( 'show_in_admin', 'Ficha del pedido', field.show_in_admin ) +
			flagBox( 'show_in_email', 'Emails', field.show_in_email ) +
			flagBox( 'show_in_order', 'Detalle del cliente', field.show_in_order ) +
		'</div></div>';

		html += '<p class="checkfiedit-field-editor__footer">' +
			'<button type="button" class="button" data-action="close-field">Cerrar</button> ' +
			'<button type="button" class="button-link checkfiedit-danger" data-action="delete-field">Eliminar campo</button>' +
		'</p>';

		return html + '</div>';
	}

	function flagBox( name, label, checked ) {
		return '<label><input type="checkbox" data-field="' + esc( name ) + '"' +
			( checked ? ' checked' : '' ) + '> ' + esc( label ) + '</label>';
	}

	function mapBlocksType( type ) {
		if ( -1 !== [ 'select', 'radio', 'country', 'state' ].indexOf( type ) ) {
			return 'select';
		}

		return 'checkbox' === type ? 'checkbox' : 'text';
	}

	function renderFieldRow( field, groupIndex, fieldIndex ) {
		var open = state.editing &&
			state.editing.group === groupIndex &&
			state.editing.field === fieldIndex;

		var badges = '';

		if ( field.required ) {
			badges += '<span class="checkfiedit-tag">obligatorio</span>';
		}

		if ( field.show_if && field.show_if.rules && field.show_if.rules.length ) {
			badges += '<span class="checkfiedit-tag checkfiedit-tag--cond">condicional</span>';
		}

		if ( ! field.classic || ! field.blocks ) {
			badges += '<span class="checkfiedit-tag">' + ( field.classic ? 'solo clásico' : 'solo bloques' ) + '</span>';
		}

		return '<li class="checkfiedit-field-row' + ( open ? ' is-open' : '' ) + '" data-field-index="' + fieldIndex + '">' +
			'<div class="checkfiedit-field-row__head">' +
				'<span class="checkfiedit-handle" title="Arrastra para ordenar">⠿</span>' +
				'<button type="button" class="checkfiedit-field-row__title" data-action="toggle-field">' +
					esc( field.label || field.key ) +
					'<code>' + esc( field.key ) + '</code>' +
				'</button>' +
				'<span class="checkfiedit-field-row__type">' + esc( schema.types[ field.type ] || field.type ) + '</span>' +
				badges +
				'<span class="checkfiedit-field-row__actions">' +
					'<button type="button" class="button-link" data-action="move-field-up" title="Subir">↑</button>' +
					'<button type="button" class="button-link" data-action="move-field-down" title="Bajar">↓</button>' +
					'<button type="button" class="button-link" data-action="duplicate-field" title="Duplicar">⧉</button>' +
				'</span>' +
			'</div>' +
			( open ? renderFieldEditor( field, groupIndex, fieldIndex ) : '' ) +
		'</li>';
	}

	function renderGroup( group, index ) {
		var open = !! state.open[ group.id ];

		var html = '<div class="checkfiedit-group' + ( group.enabled ? '' : ' is-disabled' ) + '" data-group="' + index + '">';

		html += '<div class="checkfiedit-group__head">' +
			'<button type="button" class="checkfiedit-group__toggle" data-action="toggle-group">' +
				'<span class="checkfiedit-caret">' + ( open ? '▾' : '▸' ) + '</span>' +
				esc( group.title || group.id ) +
			'</button>' +
			'<span class="checkfiedit-tag">' + esc( schema.sections[ group.section ] || group.section ) + '</span>' +
			'<span class="checkfiedit-tag">' + group.fields.length + ' campos</span>' +
			'<span class="checkfiedit-group__actions">' +
				'<label class="checkfiedit-switch"><input type="checkbox" data-action="toggle-enabled"' +
					( group.enabled ? ' checked' : '' ) + '> Activo</label>' +
				'<button type="button" class="button-link" data-action="move-group-up" title="Subir">↑</button>' +
				'<button type="button" class="button-link" data-action="move-group-down" title="Bajar">↓</button>' +
				'<button type="button" class="button-link checkfiedit-danger" data-action="delete-group">Eliminar</button>' +
			'</span>' +
		'</div>';

		if ( open ) {
			html += '<div class="checkfiedit-group__body">';

			html += '<div class="checkfiedit-grid">' +
				'<label>Título<input type="text" data-group-field="title" value="' + esc( group.title ) + '"></label>' +
				'<label>Identificador<input type="text" data-group-field="id" value="' + esc( group.id ) + '"></label>' +
				'<label class="checkfiedit-wide">Dónde se muestra' +
					select( 'section', schema.sections, group.section, 'data-group-field="section"' ) + '</label>' +
			'</div>';

			html += '<label class="checkfiedit-wide">Descripción<input type="text" data-group-field="description" value="' +
				esc( group.description ) + '"></label>';

			html += '<div class="checkfiedit-section"><h4>Mostrar todo el grupo si…</h4>' +
				renderConditions( group.show_if, 'group', null ) + '</div>';

			html += '<h4 class="checkfiedit-fields-title">Campos</h4>';
			html += '<ul class="checkfiedit-fields" data-group="' + index + '">';

			group.fields.forEach( function ( field, fieldIndex ) {
				html += renderFieldRow( field, index, fieldIndex );
			} );

			html += '</ul>';
			html += '<button type="button" class="button" data-action="add-field">Añadir campo</button>';
			html += '</div>';
		}

		return html + '</div>';
	}

	function renderPreview() {
		var visibleGroups = state.groups.filter( function ( group ) {
			return group.enabled && group.fields.length;
		} );

		if ( ! visibleGroups.length ) {
			return '';
		}

		var html = '<div class="checkfiedit-preview"><h2>Vista previa</h2>' +
			'<p class="description">Reproduce las condiciones tal y como las verá el cliente. ' +
			'No guarda nada: es solo para probar la lógica.</p>';

		visibleGroups.forEach( function ( group ) {
			var groupVisible = evaluate( group.show_if );

			html += '<div class="checkfiedit-preview__group"' + ( groupVisible ? '' : ' hidden' ) + '>';

			if ( group.title ) {
				html += '<h3>' + esc( group.title ) + '</h3>';
			}

			group.fields.forEach( function ( field ) {
				var visible = groupVisible && evaluate( field.show_if );
				var value = state.preview[ field.key ] === undefined ? field.default : state.preview[ field.key ];

				html += '<div class="checkfiedit-preview__field"' + ( visible ? '' : ' hidden' ) + '>' +
					'<label>' + esc( field.label || field.key ) +
					( field.required ? ' <span class="checkfiedit-required">*</span>' : '' ) + '</label>' +
					previewInput( field, value ) +
					( field.description ? '<span class="description">' + esc( field.description ) + '</span>' : '' ) +
				'</div>';
			} );

			html += '</div>';
		} );

		return html + '</div>';
	}

	function previewInput( field, value ) {
		var name = 'data-preview="' + esc( field.key ) + '"';

		if ( 'select' === field.type || 'country' === field.type || 'state' === field.type ) {
			var options = { '': field.placeholder || 'Selecciona una opción' };

			( field.options || [] ).forEach( function ( option ) {
				options[ option.value ] = option.label;
			} );

			return select( 'preview', options, value, name );
		}

		if ( 'radio' === field.type ) {
			var groupName = ' name="checkfiedit-preview-' + esc( field.key ) + '" ';

			return ( field.options || [] ).map( function ( option ) {
				return '<label class="checkfiedit-preview__radio">' +
					'<input type="radio" ' + groupName + name + ' value="' + esc( option.value ) + '"' +
					( String( value ) === option.value ? ' checked' : '' ) + '> ' + esc( option.label ) + '</label>';
			} ).join( '' );
		}

		if ( 'checkbox' === field.type ) {
			return '<input type="checkbox" ' + name + ' value="1"' + ( '1' === String( value ) ? ' checked' : '' ) + '>';
		}

		if ( 'textarea' === field.type ) {
			return '<textarea ' + name + ' placeholder="' + esc( field.placeholder ) + '">' + esc( value ) + '</textarea>';
		}

		return '<input type="' + esc( field.type ) + '" ' + name +
			' value="' + esc( value ) + '" placeholder="' + esc( field.placeholder ) + '">';
	}

	/**
	 * Evalúa las condiciones contra los valores de la vista previa.
	 * Réplica exacta de la lógica del servidor.
	 *
	 * @param {Object} conditions Condiciones.
	 * @return {boolean} Si el elemento es visible.
	 */
	function evaluate( conditions ) {
		var rules = ( conditions && conditions.rules ) || [];

		if ( ! rules.length ) {
			return true;
		}

		var results = rules.map( function ( rule ) {
			var current = state.preview[ rule.field ];

			if ( current === undefined ) {
				var source = null;

				state.groups.forEach( function ( group ) {
					group.fields.forEach( function ( field ) {
						if ( field.key === rule.field ) {
							source = field;
						}
					} );
				} );

				current = source ? source.default : '';
			}

			current = String( current === undefined || current === null ? '' : current );

			var list = String( rule.value || '' ).split( ',' ).map( function ( item ) {
				return item.trim();
			} );

			switch ( rule.compare ) {
				case '!=':
					return current !== String( rule.value );
				case 'in':
					return -1 !== list.indexOf( current );
				case 'not_in':
					return -1 === list.indexOf( current );
				case 'empty':
					return '' === current || '0' === current;
				case 'not_empty':
					return '' !== current && '0' !== current;
				case 'contains':
					return '' !== String( rule.value ) && -1 !== current.indexOf( String( rule.value ) );
				default:
					return current === String( rule.value );
			}
		} );

		return 'OR' === ( conditions.relation || 'AND' )
			? results.some( Boolean )
			: results.every( Boolean );
	}

	function render() {
		if ( ! root ) {
			return;
		}

		var html = renderNotice() + renderToolbar();

		if ( ! state.groups.length ) {
			html += '<div class="checkfiedit-empty"><p>Todavía no hay grupos de campos.</p>' +
				'<button type="button" class="button button-primary" data-action="add-group">Crear el primer grupo</button></div>';
		} else {
			html += '<div class="checkfiedit-groups">';

			state.groups.forEach( function ( group, index ) {
				html += renderGroup( group, index );
			} );

			html += '</div>';
		}

		html += renderPreview();

		root.innerHTML = html;
		initSortables();
	}

	function initSortables() {
		if ( ! $ || ! $.fn || ! $.fn.sortable ) {
			return;
		}

		$( root ).find( '.checkfiedit-fields' ).sortable( {
			handle: '.checkfiedit-handle',
			axis: 'y',
			update: function ( event, ui ) {
				var groupIndex = parseInt( $( this ).data( 'group' ), 10 );
				var from = parseInt( ui.item.data( 'field-index' ), 10 );
				var to = ui.item.index();

				var fields = state.groups[ groupIndex ].fields;
				fields.splice( to, 0, fields.splice( from, 1 )[0] );

				state.editing = null;
				markDirty();
				render();
			}
		} );
	}

	// -------------------------------------------------------------- acciones

	function findContext( element ) {
		var groupEl = element.closest( '[data-group]' );
		var fieldEl = element.closest( '[data-field-index]' );

		return {
			group: groupEl ? parseInt( groupEl.getAttribute( 'data-group' ), 10 ) : null,
			field: fieldEl ? parseInt( fieldEl.getAttribute( 'data-field-index' ), 10 ) : null
		};
	}

	function newField() {
		return {
			key: uniqueFieldKey( 'campo', null ),
			type: 'text',
			label: i18n.newField || 'Campo nuevo',
			placeholder: '',
			description: '',
			default: '',
			required: false,
			priority: 10,
			width: 'form-row-wide',
			maxlength: 0,
			minlength: 0,
			pattern: '',
			autocomplete: '',
			validate: [],
			sanitize: 'text',
			error_message: '',
			options: [],
			show_if: { relation: 'AND', rules: [] },
			classic: true,
			blocks: true,
			show_in_admin: true,
			show_in_email: true,
			show_in_order: true
		};
	}

	function move( list, index, delta ) {
		var target = index + delta;

		if ( target < 0 || target >= list.length ) {
			return false;
		}

		var item = list.splice( index, 1 )[0];
		list.splice( target, 0, item );

		return true;
	}

	var actions = {
		'add-group': function () {
			var id = uniqueGroupId( 'grupo', null );

			state.groups.push( {
				id: id,
				title: i18n.newGroup || 'Grupo nuevo',
				description: '',
				section: 'order',
				priority: 100 + state.groups.length * 10,
				enabled: true,
				blocks_location: 'order',
				show_if: { relation: 'AND', rules: [] },
				fields: []
			} );

			state.open[ id ] = true;
			markDirty();
		},

		'toggle-group': function ( context ) {
			var id = state.groups[ context.group ].id;
			state.open[ id ] = ! state.open[ id ];
		},

		'delete-group': function ( context ) {
			if ( ! window.confirm( i18n.confirmDelete ) ) {
				return false;
			}

			state.groups.splice( context.group, 1 );
			state.editing = null;
			markDirty();
		},

		'move-group-up': function ( context ) {
			if ( ! move( state.groups, context.group, -1 ) ) {
				return false;
			}
			markDirty();
		},

		'move-group-down': function ( context ) {
			if ( ! move( state.groups, context.group, 1 ) ) {
				return false;
			}
			markDirty();
		},

		'add-field': function ( context ) {
			var field = newField();
			state.groups[ context.group ].fields.push( field );
			state.editing = {
				group: context.group,
				field: state.groups[ context.group ].fields.length - 1
			};
			markDirty();
		},

		'toggle-field': function ( context ) {
			var same = state.editing &&
				state.editing.group === context.group &&
				state.editing.field === context.field;

			state.editing = same ? null : { group: context.group, field: context.field };
		},

		'close-field': function () {
			state.editing = null;
		},

		'delete-field': function ( context ) {
			if ( ! window.confirm( i18n.confirmDelete ) ) {
				return false;
			}

			state.groups[ context.group ].fields.splice( context.field, 1 );
			state.editing = null;
			markDirty();
		},

		'duplicate-field': function ( context ) {
			var source = state.groups[ context.group ].fields[ context.field ];
			var copy = JSON.parse( JSON.stringify( source ) );

			copy.key = uniqueFieldKey( source.key, null );
			copy.label = source.label + ' (copia)';

			state.groups[ context.group ].fields.splice( context.field + 1, 0, copy );
			state.editing = { group: context.group, field: context.field + 1 };
			markDirty();
		},

		'move-field-up': function ( context ) {
			if ( ! move( state.groups[ context.group ].fields, context.field, -1 ) ) {
				return false;
			}
			state.editing = null;
			markDirty();
		},

		'move-field-down': function ( context ) {
			if ( ! move( state.groups[ context.group ].fields, context.field, 1 ) ) {
				return false;
			}
			state.editing = null;
			markDirty();
		},

		'add-option': function ( context ) {
			state.groups[ context.group ].fields[ context.field ].options.push( { value: '', label: '' } );
			markDirty();
		},

		'remove-option': function ( context, element ) {
			var index = parseInt( element.closest( '[data-option]' ).getAttribute( 'data-option' ), 10 );
			state.groups[ context.group ].fields[ context.field ].options.splice( index, 1 );
			markDirty();
		},

		'add-rule': function ( context, element ) {
			var target = conditionTarget( context, element );

			if ( ! target ) {
				return false;
			}

			var first = null;

			state.groups.forEach( function ( group ) {
				group.fields.forEach( function ( field ) {
					if ( ! first && field.key !== ( target.ownKey || null ) ) {
						first = field.key;
					}
				} );
			} );

			if ( ! first ) {
				return false;
			}

			target.conditions.rules.push( { field: first, compare: '=', value: '' } );
			markDirty();
		},

		'remove-rule': function ( context, element ) {
			var target = conditionTarget( context, element );
			var index = parseInt( element.closest( '[data-rule]' ).getAttribute( 'data-rule' ), 10 );

			if ( ! target ) {
				return false;
			}

			target.conditions.rules.splice( index, 1 );
			markDirty();
		},

		save: function () {
			save();
			return false;
		},

		reset: function () {
			if ( ! window.confirm( i18n.confirmReset ) ) {
				return false;
			}

			request( '/reset', {} );
			return false;
		},

		export: function () {
			var json = JSON.stringify( { groups: state.groups }, null, '\t' );
			var blob = new window.Blob( [ json ], { type: 'application/json' } );
			var url = window.URL.createObjectURL( blob );
			var link = document.createElement( 'a' );

			link.href = url;
			link.download = 'checkfiedit-campos.json';
			document.body.appendChild( link );
			link.click();
			document.body.removeChild( link );
			window.URL.revokeObjectURL( url );

			return false;
		},

		import: function () {
			state.importing = ! state.importing;
		},

		'import-cancel': function () {
			state.importing = false;
		},

		'import-apply': function () {
			var textarea = root.querySelector( '[data-import-json]' );

			try {
				var parsed = JSON.parse( textarea ? textarea.value : '' );

				if ( ! parsed || ! Array.isArray( parsed.groups ) ) {
					throw new Error( 'formato' );
				}

				state.groups = parsed.groups;
				state.editing = null;
				state.importing = false;
				markDirty();
				state.notice = {
					type: 'success',
					text: 'Configuración importada. Revísala y pulsa Guardar cambios.'
				};
			} catch ( error ) {
				state.notice = { type: 'error', text: i18n.importError };
			}
		}
	};

	/**
	 * Localiza el objeto de condiciones sobre el que actúa un control.
	 *
	 * @param {Object}      context Índices de grupo y campo.
	 * @param {HTMLElement} element Elemento pulsado.
	 * @return {Object|null} Contenedor de condiciones y clave propia.
	 */
	function conditionTarget( context, element ) {
		var wrapper = element.closest( '.checkfiedit-conditions' );

		if ( ! wrapper || context.group === null ) {
			return null;
		}

		var group = state.groups[ context.group ];

		if ( 'group' === wrapper.getAttribute( 'data-scope' ) ) {
			group.show_if = group.show_if || { relation: 'AND', rules: [] };

			return { conditions: group.show_if, ownKey: null };
		}

		if ( context.field === null ) {
			return null;
		}

		var field = group.fields[ context.field ];
		field.show_if = field.show_if || { relation: 'AND', rules: [] };

		return { conditions: field.show_if, ownKey: field.key };
	}

	// ---------------------------------------------------------------- eventos

	function onClick( event ) {
		var trigger = event.target.closest( '[data-action]' );

		if ( ! trigger || ! root.contains( trigger ) ) {
			return;
		}

		var name = trigger.getAttribute( 'data-action' );

		if ( 'toggle-enabled' === name ) {
			return; // Lo gestiona onChange.
		}

		var handler = actions[ name ];

		if ( ! handler ) {
			return;
		}

		event.preventDefault();

		if ( false === handler( findContext( trigger ), trigger ) ) {
			return;
		}

		render();
	}

	function onChange( event ) {
		var element = event.target;

		if ( ! root.contains( element ) ) {
			return;
		}

		var context = findContext( element );

		// Vista previa: no toca la configuración.
		if ( element.hasAttribute( 'data-preview' ) ) {
			var key = element.getAttribute( 'data-preview' );

			state.preview[ key ] = 'checkbox' === element.type
				? ( element.checked ? '1' : '' )
				: element.value;

			render();
			return;
		}

		if ( 'toggle-enabled' === element.getAttribute( 'data-action' ) ) {
			state.groups[ context.group ].enabled = element.checked;
			markDirty();
			render();
			return;
		}

		if ( element.hasAttribute( 'data-group-field' ) ) {
			updateGroupField( context, element );
			return;
		}

		if ( element.hasAttribute( 'data-cond' ) || element.hasAttribute( 'data-cond-relation' ) ) {
			updateCondition( context, element );
			return;
		}

		if ( element.hasAttribute( 'data-option-part' ) ) {
			updateOption( context, element );
			return;
		}

		if ( element.hasAttribute( 'data-field' ) ) {
			updateField( context, element );
		}
	}

	function updateGroupField( context, element ) {
		var group = state.groups[ context.group ];
		var name = element.getAttribute( 'data-group-field' );

		if ( 'id' === name ) {
			var previous = group.id;
			group.id = uniqueGroupId( slugify( element.value, 'grupo' ), previous );

			if ( state.open[ previous ] ) {
				delete state.open[ previous ];
				state.open[ group.id ] = true;
			}
		} else {
			group[ name ] = element.value;
		}

		markDirty();
		render();
	}

	function updateOption( context, element ) {
		var index = parseInt( element.closest( '[data-option]' ).getAttribute( 'data-option' ), 10 );
		var option = state.groups[ context.group ].fields[ context.field ].options[ index ];

		option[ element.getAttribute( 'data-option-part' ) ] = element.value;

		// El valor guardado sale de la etiqueta si aún está vacío.
		if ( 'label' === element.getAttribute( 'data-option-part' ) && ! option.value ) {
			option.value = slugify( element.value, '' );
		}

		markDirty();
	}

	function updateCondition( context, element ) {
		var target = conditionTarget( context, element );

		if ( ! target ) {
			return;
		}

		if ( element.hasAttribute( 'data-cond-relation' ) ) {
			target.conditions.relation = element.value;
			markDirty();
			render();
			return;
		}

		var index = parseInt( element.closest( '[data-rule]' ).getAttribute( 'data-rule' ), 10 );
		var rule = target.conditions.rules[ index ];

		rule[ element.getAttribute( 'data-cond' ) ] = element.value;

		markDirty();
		render();
	}

	function updateField( context, element ) {
		var field = state.groups[ context.group ].fields[ context.field ];
		var name = element.getAttribute( 'data-field' );
		var value = 'checkbox' === element.type ? element.checked : element.value;

		if ( 'key' === name ) {
			var previous = field.key;
			var next = uniqueFieldKey( slugify( value, 'campo' ), previous );

			// Las condiciones que apuntaban a este campo siguen su nueva clave.
			state.groups.forEach( function ( group ) {
				[ group.show_if ].concat( group.fields.map( function ( item ) {
					return item.show_if;
				} ) ).forEach( function ( conditions ) {
					( ( conditions && conditions.rules ) || [] ).forEach( function ( rule ) {
						if ( rule.field === previous ) {
							rule.field = next;
						}
					} );
				} );
			} );

			field.key = next;
			field.meta_key = '_checkfiedit_' + next;
		} else if ( 'validate' === name ) {
			field.validate = value ? [ value ] : [];
		} else if ( 'maxlength' === name ) {
			field.maxlength = parseInt( value, 10 ) || 0;
		} else if ( 'label' === name ) {
			field.label = value;

			// Una clave todavía autogenerada sigue a la etiqueta.
			if ( /^campo(_\d+)?$/.test( field.key ) && value ) {
				field.key = uniqueFieldKey( slugify( value, 'campo' ), field.key );
				field.meta_key = '_checkfiedit_' + field.key;
			}
		} else {
			field[ name ] = value;
		}

		markDirty();

		// Estos cambios alteran la estructura del formulario.
		if ( -1 !== [ 'key', 'type', 'label', 'required', 'classic', 'blocks' ].indexOf( name ) ) {
			render();
		}
	}

	// --------------------------------------------------------------- guardado

	function request( path, body ) {
		state.saving = true;
		state.notice = null;
		render();

		wp.apiFetch( {
			url: boot.root + path,
			method: 'POST',
			data: body
		} ).then( function ( response ) {
			state.groups = response.groups || [];
			state.source = response.source || state.source;
			state.dirty = false;
			state.saving = false;
			state.editing = null;
			state.notice = { type: 'success', text: response.notice || 'Hecho.' };
			render();
		} ).catch( function ( error ) {
			state.saving = false;
			state.notice = {
				type: 'error',
				text: ( error && error.message ) || i18n.saveError
			};
			render();
		} );
	}

	function save() {
		request( '/config', { groups: state.groups } );
	}

	// ----------------------------------------------------------------- inicio

	if ( root ) {
		root.addEventListener( 'click', onClick );
		root.addEventListener( 'change', onChange );
		root.addEventListener( 'input', function ( event ) {
			// El texto se refleja al escribir, sin re-render por tecla.
			if ( event.target.matches( 'input[type="text"], input[type="number"], textarea' ) &&
				! event.target.hasAttribute( 'data-preview' ) ) {
				onChangeQuiet( event );
			}
		} );

		window.addEventListener( 'beforeunload', function ( event ) {
			if ( state.dirty ) {
				event.preventDefault();
				event.returnValue = i18n.leaveWarning;
				return i18n.leaveWarning;
			}
		} );

		render();
	}

	/**
	 * Actualiza el estado al escribir sin volver a pintar, para no perder el
	 * foco ni la posición del cursor.
	 *
	 * @param {Event} event Evento de entrada.
	 */
	function onChangeQuiet( event ) {
		var element = event.target;
		var context = findContext( element );

		if ( element.hasAttribute( 'data-group-field' ) ) {
			var name = element.getAttribute( 'data-group-field' );

			if ( 'id' !== name ) {
				state.groups[ context.group ][ name ] = element.value;
				markDirty();
			}

			return;
		}

		if ( element.hasAttribute( 'data-option-part' ) ) {
			updateOption( context, element );
			return;
		}

		if ( element.hasAttribute( 'data-cond' ) ) {
			var target = conditionTarget( context, element );
			var ruleEl = element.closest( '[data-rule]' );

			if ( target && ruleEl ) {
				var index = parseInt( ruleEl.getAttribute( 'data-rule' ), 10 );
				target.conditions.rules[ index ][ element.getAttribute( 'data-cond' ) ] = element.value;
				markDirty();
			}

			return;
		}

		if ( element.hasAttribute( 'data-field' ) && context.field !== null ) {
			var field = state.groups[ context.group ].fields[ context.field ];
			var fieldName = element.getAttribute( 'data-field' );

			if ( 'key' === fieldName || 'label' === fieldName ) {
				return; // Necesitan re-render; se aplican en el evento change.
			}

			if ( 'maxlength' === fieldName ) {
				field.maxlength = parseInt( element.value, 10 ) || 0;
			} else {
				field[ fieldName ] = element.value;
			}

			markDirty();
		}
	}
} )( window.wp, window.jQuery );
