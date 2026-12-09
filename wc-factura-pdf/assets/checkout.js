/* Kodkulla Facturas — checkout: autocompletar la factura con el RUT */
(function ($) {
	'use strict';

	var C = window.wcfpCheckout || {};
	var T = C.i18n || {};
	var F = C.fields || {};

	function byName(name) {
		return name ? $('form.checkout [name="' + name + '"]') : $();
	}

	/* ------------------------------------------------------------------
	   RUT
	   ------------------------------------------------------------------ */

	function rutClean(v) {
		return String(v || '').replace(/[^0-9kK]/g, '').toUpperCase();
	}

	function rutValid(v) {
		var r = rutClean(v);
		if (r.length < 2) { return false; }
		var body = r.slice(0, -1), dv = r.slice(-1), sum = 0, mul = 2;
		for (var i = body.length - 1; i >= 0; i--) {
			sum += parseInt(body.charAt(i), 10) * mul;
			mul = mul === 7 ? 2 : mul + 1;
		}
		var res = 11 - (sum % 11);
		var exp = res === 11 ? '0' : (res === 10 ? 'K' : String(res));
		return /^\d+$/.test(body) && exp === dv;
	}

	function rutFormat(v) {
		var r = rutClean(v);
		if (r.length < 2) { return v; }
		var body = r.slice(0, -1), dv = r.slice(-1);
		return body.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + dv;
	}

	function note($input, text, ok) {
		var $row = $input.closest('.form-row');
		var $n = $row.find('.wcfp-note');
		if (!text) { $n.remove(); return; }
		if (!$n.length) { $n = $('<span class="wcfp-note" role="status"></span>').appendTo($row); }
		$n.text(text).toggleClass('wcfp-note--ok', !!ok).toggleClass('wcfp-note--err', ok === false);
	}

	var lastRut = '';
	var filled = {}; // valores puestos por el autocompletado (se pueden sobrescribir).

	function setIfFree(key, value) {
		var $f = byName(F[key]);
		if (!$f.length || !value) { return; }
		var cur = $.trim($f.val() || '');
		if (cur === '' || cur === filled[key]) {
			$f.val(value).trigger('change');
			filled[key] = value;
		}
	}

	function giroOptions(giros) {
		var $g = byName(F.giro);
		if (!$g.length || !giros || !giros.length) { return; }
		var id = 'wcfp-giros-list';
		$('#' + id).remove();
		var $dl = $('<datalist id="' + id + '"></datalist>');
		$.each(giros, function (i, g) { $dl.append($('<option>').attr('value', g)); });
		$g.attr('list', id).after($dl);
		setIfFree('giro', giros[0]);
		note($g, giros.length > 1 ? T.pickGiro : '');
	}

	function lookup($rut) {
		var val = $rut.val();
		if (!rutClean(val)) { note($rut, ''); return; }
		if (!rutValid(val)) { note($rut, T.rutInvalid, false); return; }
		$rut.val(rutFormat(val));
		var r = rutClean(val);
		if (!C.lookup || r === lastRut) { if (!C.lookup) { note($rut, ''); } return; }
		lastRut = r;
		note($rut, T.searching);
		$.post(C.ajaxUrl, { action: 'wcfp_rut_lookup', nonce: C.nonce, rut: val }).done(function (res) {
			if (!res || !res.success) { note($rut, T.notFound); return; }
			var d = res.data;
			setIfFree('name', d.name);
			setIfFree('address', d.address);
			setIfFree('comuna', d.comuna);
			giroOptions(d.giros);
			note($rut, T.found, true);
		}).fail(function (x) {
			note($rut, (x.status === 404 || x.status === 400) ? T.notFound : '');
		});
	}

	if (F.rut) {
		$(document.body).on('change blur', 'form.checkout [name="' + F.rut + '"]', function () {
			lookup($(this));
		});
	}
}(jQuery));
