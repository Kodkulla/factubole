/* Kodkulla Facturas — metabox del pedido */
(function ($) {
	'use strict';

	var D = window.wcfpData || {};
	var T = D.i18n || {};

	function wrap() { return $('#wc-factura-pdf-wrap'); }

	function msg(text, type) {
		var $m = $('#wc-factura-pdf-msg');
		$m.stop(true, true)
			.css('color', type === 'success' ? (D.color || '#00A651') : '#c00')
			.text(text)
			.show();
		setTimeout(function () { $m.fadeOut(400); }, 8000);
	}

	function refresh(data) {
		if (data.list_html) { $('#wc-factura-pdf-list').html(data.list_html); }
		if (data.ref_html) { $('#wcfp-ref').html(data.ref_html); }
	}

	function origin() { return $('input[name="wcfp-origen"]:checked').val() || 'file'; }

	function toggleNc() {
		$('#wcfp-nc-fields').toggle($('#wc-factura-tipo').val() === 'nota_credito');
	}

	$(document).on('change', '#wc-factura-tipo', toggleNc);
	$(toggleNc);

	$(document).on('change', 'input[name="wcfp-origen"]', function () {
		var o = origin();
		$('.wcfp-origin-panel').each(function () {
			$(this).toggle($(this).data('origin') === o);
		});
	});

	$(document).on('change', '#wc_factura_pdf_file', function () {
		$('#wc-factura-pdf-filename').text(this.files.length ? this.files[0].name : T.noFile);
	});

	$(document).on('click', '#wc-factura-pdf-btn', function (e) {
		e.preventDefault();
		var o = origin();
		var fd = new FormData();
		var fi = document.getElementById('wc_factura_pdf_file');

		if (o === 'file') {
			if (!fi || !fi.files || !fi.files.length) { msg(T.pickFile, 'error'); return; }
			var file = fi.files[0];
			if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) { msg(T.onlyPdf, 'error'); return; }
			fd.append('pdf_file', file, file.name);
		} else if (o === 'url') {
			var url = $.trim($('#wcfp-url').val());
			if (!url) { msg(T.needUrl, 'error'); return; }
			fd.append('url', url);
		} else if (o === 'wasabil') {
			if (!$.trim($('#wc-factura-folio').val())) { msg(T.needFolio, 'error'); return; }
		}

		fd.append('action', 'wcfp_attach');
		fd.append('order_id', wrap().data('order-id'));
		fd.append('nonce', $('#wc_factura_pdf_nonce').val());
		fd.append('origen', o);
		fd.append('tipo', $('#wc-factura-tipo').val() || '');
		fd.append('folio', $.trim($('#wc-factura-folio').val() || ''));
		fd.append('ref_id', $('#wcfp-ref').val() || 0);
		fd.append('refund_id', $('#wcfp-refund').val() || 0);
		fd.append('motivo', $.trim($('#wcfp-motivo').val() || ''));
		fd.append('send_email', $('#wc-factura-send-email').is(':checked') ? 1 : 0);
		fd.append('compress', $('#wc-factura-compress').is(':checked') ? 1 : 0);

		var $btn = $(this);
		$btn.prop('disabled', true).text(T.working);
		if (o === 'file') { $('#wc-factura-pdf-progress').show(); }

		$.ajax({
			url: D.ajaxUrl || window.ajaxurl,
			type: 'POST',
			data: fd,
			processData: false,
			contentType: false,
			xhr: function () {
				var x = new window.XMLHttpRequest();
				x.upload.addEventListener('progress', function (ev) {
					if (ev.lengthComputable) {
						var p = Math.round(ev.loaded / ev.total * 100);
						$('#wc-factura-pdf-bar').css('width', p + '%').text(p + '%');
					}
				});
				return x;
			},
			success: function (r) {
				if (r && r.success) {
					msg(r.data.message, 'success');
					refresh(r.data);
					if (fi) { fi.value = ''; }
					$('#wc-factura-pdf-filename').text(T.noFile);
					$('#wcfp-url, #wc-factura-folio, #wcfp-motivo').val('');
				} else {
					msg((r && r.data) || T.unknown, 'error');
				}
			},
			error: function (x) { msg(T.netError + x.status, 'error'); },
			complete: function () {
				$btn.prop('disabled', false).text(T.attach);
				$('#wc-factura-pdf-progress').hide();
				$('#wc-factura-pdf-bar').css('width', '0%').text('');
			}
		});
	});

	$(document).on('click', '.wcfp-resend-btn', function (e) {
		e.preventDefault();
		var $btn = $(this), old = $btn.text();
		$btn.prop('disabled', true).text(T.sending);
		$.post(D.ajaxUrl || window.ajaxurl, {
			action: 'wcfp_resend',
			factura_id: $btn.data('fid'),
			order_id: wrap().data('order-id'),
			nonce: $('#wc_factura_pdf_nonce').val()
		}, function (r) {
			if (r && r.success) { msg(r.data.message, 'success'); refresh(r.data); }
			else { msg((r && r.data) || T.unknown, 'error'); $btn.prop('disabled', false).text(old); }
		}).fail(function (x) { msg(T.netError + x.status, 'error'); $btn.prop('disabled', false).text(old); });
	});

	$(document).on('click', '.wcfp-delete-btn', function (e) {
		e.preventDefault();
		if (!window.confirm(T.confirmDel)) { return; }
		var $btn = $(this);
		$btn.prop('disabled', true);
		$.post(D.ajaxUrl || window.ajaxurl, {
			action: 'wcfp_delete',
			factura_id: $btn.data('fid'),
			order_id: wrap().data('order-id'),
			nonce: $('#wc_factura_pdf_nonce').val()
		}, function (r) {
			if (r && r.success) { msg(r.data.message, 'success'); refresh(r.data); }
			else { msg((r && r.data) || T.unknown, 'error'); $btn.prop('disabled', false); }
		}).fail(function (x) { msg(T.netError + x.status, 'error'); $btn.prop('disabled', false); });
	});
})(jQuery);
