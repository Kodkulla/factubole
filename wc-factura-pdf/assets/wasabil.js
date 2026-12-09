/* WC Boleta & Factura PDF — caja "Emitir en Wasabil" */
(function ($) {
	'use strict';

	var D = window.wcfpData || {};
	var pollTimer = null;
	var polls = 0;

	function box() { return $('#wcfp-wasabil-wrap'); }

	function msg(text, ok) {
		var $m = $('#wcfp-w-msg');
		$m.stop(true, true).css('color', ok ? (D.color || '#00A651') : '#c00').text(text).show();
	}

	function tipo() { return $('#wcfp-w-tipo').val(); }
	function mode() { return $('input[name="wcfp-w-mode"]:checked').val() || 'total'; }

	function toggle() {
		var t = tipo();
		$('.wcfp-w-sec').each(function () {
			var f = String($(this).data('for')).split(' ');
			$(this).toggle(f.indexOf(t) !== -1);
		});
		$('#wcfp-w-partial').toggle(mode() === 'parcial');
		var labels = { factura: 'Emitir factura', boleta: 'Emitir boleta', nota_credito: 'Emitir nota de credito' };
		$('#wcfp-w-btn').text(labels[t] || 'Emitir en Wasabil');
	}

	function refresh(d) {
		if (d.pending_html !== undefined) { $('#wcfp-w-pending').html(d.pending_html); }
		if (d.list_html) { $('#wc-factura-pdf-list').html(d.list_html); }
		if (d.ref_html) { $('#wcfp-ref').html(d.ref_html); }
		if (d.wref_html) { $('#wcfp-w-ref').html(d.wref_html); }
		if (d.has_tax) {
			box().attr('data-has-tax', '1');
			if (tipo() !== 'nota_credito') { $('#wcfp-w-tipo').val('nota_credito'); toggle(); }
		}
		schedule(d.has_pending);
	}

	function post(action, data, $btn, label) {
		data = $.extend({
			action: action,
			order_id: box().data('order-id'),
			nonce: $('#wcfp_w_nonce').val()
		}, data);
		if ($btn) { $btn.prop('disabled', true).text('Procesando...'); }
		return $.post(D.ajaxUrl || window.ajaxurl, data).done(function (r) {
			if (r && r.success) {
				msg(r.data.message, true);
				refresh(r.data);
			} else {
				msg(r && r.data ? r.data : 'Error desconocido.', false);
			}
		}).fail(function (x) {
			msg('Error de red: ' + x.status, false);
		}).always(function () {
			if ($btn && label) { $btn.prop('disabled', false).text(label); }
		});
	}

	// Mientras haya emisiones en curso, revisa sola cada 10 s (máx. 2 min).
	function schedule(hasPending) {
		clearTimeout(pollTimer);
		if (!hasPending || polls >= 12) { return; }
		pollTimer = setTimeout(function () {
			polls++;
			var $b = $('.wcfp-w-check').first();
			if ($b.length) {
				$.post(D.ajaxUrl || window.ajaxurl, {
					action: 'wcfp_wasabil_check',
					order_id: box().data('order-id'),
					nonce: $('#wcfp_w_nonce').val(),
					uuid: $b.data('uuid')
				}).done(function (r) {
					if (r && r.success) {
						if (r.data.attached) { msg(r.data.message, true); }
						refresh(r.data);
					}
				});
			}
		}, 10000);
	}

	$(document).on('change', '#wcfp-w-tipo, input[name="wcfp-w-mode"]', toggle);

	$(document).on('change', '#wcfp-w-refund', function () {
		var $o = $(this).find(':selected');
		if ($o.data('amount')) { $('#wcfp-w-amount').val(Math.round(parseFloat($o.data('amount')))); }
		if ($o.data('reason') && !$('#wcfp-w-motivo').val()) { $('#wcfp-w-motivo').val($o.data('reason')); }
	});

	$(document).on('click', '#wcfp-w-btn', function (e) {
		e.preventDefault();
		var t = tipo();
		var label = $('#wcfp-w-tipo option:selected').text();
		if (t === 'nota_credito') {
			if (!parseInt($('#wcfp-w-ref').val(), 10)) { msg('Elige el documento que modifica la nota de credito.', false); return; }
			if (mode() === 'parcial' && !(parseFloat($('#wcfp-w-amount').val()) > 0)) { msg('Indica el monto a acreditar.', false); return; }
		}
		if (!window.confirm('Emitir ' + label + ' en Wasabil?\n\nSe usara un folio real y se enviara al SII.')) { return; }
		post('wcfp_wasabil_emit', {
			tipo: t,
			rut: $('#wcfp-w-rut').val(),
			name: $('#wcfp-w-name').val(),
			giro: $('#wcfp-w-giro').val(),
			address: $('#wcfp-w-address').val(),
			comuna: $('#wcfp-w-comuna').val(),
			email: $('#wcfp-w-email').val(),
			ref_id: $('#wcfp-w-ref').val() || 0,
			mode: mode(),
			refund_id: $('#wcfp-w-refund').val() || 0,
			amount: $('#wcfp-w-amount').val() || 0,
			motivo: $('#wcfp-w-motivo').val(),
			send_email: $('#wcfp-w-send-email').is(':checked') ? 1 : 0
		}, $(this), $(this).text()).done(function () { polls = 0; });
	});

	$(document).on('click', '.wcfp-w-check', function () {
		post('wcfp_wasabil_check', { uuid: $(this).data('uuid') }, $(this), 'Revisar estado');
	});
	$(document).on('click', '.wcfp-w-retry', function () {
		post('wcfp_wasabil_retry', { uuid: $(this).data('uuid') }, $(this), 'Reintentar');
	});
	$(document).on('click', '.wcfp-w-dismiss', function () {
		if (!window.confirm('Dejar de seguir esta emision en el pedido? (No borra nada en Wasabil)')) { return; }
		post('wcfp_wasabil_dismiss', { uuid: $(this).data('uuid') }, $(this), '×');
	});

	$(function () {
		if (!box().length) { return; }
		toggle();
		schedule($('#wcfp-w-pending .wcfp-w-check').length > 0);
	});
}(jQuery));
