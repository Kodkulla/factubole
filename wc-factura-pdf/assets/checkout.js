/* WC Boleta & Factura PDF — checkout: autocompletar con el RUT y checkout por pasos */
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

	/* ------------------------------------------------------------------
	   Pasos
	   ------------------------------------------------------------------ */

	var steps = [];
	var current = 0;
	var reached = 0;

	function $form() { return $('form.checkout').first(); }

	function hasFields($el) {
		return $el.length && $el.find('input:not([type=hidden]), select, textarea').length > 0;
	}

	function buildSteps() {
		var $f = $form();
		var $cd = $f.find('#customer_details');
		var $review = $f.find('#order_review');
		if (!$cd.length || !$review.length) { return false; }

		var $c1 = $cd.find('.col-1').first();
		var $c2 = $cd.find('.col-2').first();
		if (!$c1.length) { return false; }

		steps = [{ label: T.stepData, $el: $c1 }];
		if (hasFields($c2)) {
			steps.push({ label: T.stepDelivery, $el: $c2 });
		} else if ($c2.length) {
			$c2.addClass('wcfp-step-empty');
		}
		var $pay = $review.add($f.find('#order_review_heading'));
		steps.push({ label: T.stepPay, $el: $pay, last: true });
		return steps.length > 1;
	}

	function nav() {
		var $ol = $('<ol class="wcfp-steps-nav" aria-label="Pasos del checkout"></ol>');
		$.each(steps, function (i, s) {
			$('<li><button type="button"><span class="wcfp-steps-num">' + (i + 1) + '</span><span class="wcfp-steps-label"></span></button></li>')
				.find('.wcfp-steps-label').text(s.label).end()
				.attr('data-step', i)
				.appendTo($ol);
		});
		return $ol;
	}

	function actions(i) {
		var $a = $('<div class="wcfp-step-actions"></div>');
		if (i > 0) { $('<button type="button" class="button wcfp-step-back"></button>').text(T.back).appendTo($a); }
		if (!steps[i].last) { $('<button type="button" class="button alt wcfp-step-next"></button>').text(T.next).appendTo($a); }
		return $a;
	}

	function show(i, scroll) {
		current = Math.max(0, Math.min(i, steps.length - 1));
		reached = Math.max(reached, current);
		$.each(steps, function (k, s) { s.$el.toggleClass('wcfp-step-hidden', k !== current); });
		$('.woocommerce-form-coupon-toggle, form.checkout_coupon').toggleClass('wcfp-step-hidden', !steps[current].last);
		$form().find('.wcfp-steps-nav li').each(function () {
			var k = parseInt($(this).attr('data-step'), 10);
			$(this).toggleClass('is-current', k === current).toggleClass('is-done', k < current)
				.find('button').prop('disabled', k > reached).attr('aria-current', k === current ? 'step' : null);
		});
		$form().attr('data-wcfp-step', current);
		if (steps[current].last) { $(document.body).trigger('update_checkout'); }
		if (scroll) {
			var top = $form().offset().top - 90;
			if ($(window).scrollTop() > top) { $('html, body').animate({ scrollTop: top }, 200); }
		}
	}

	function invalidRows($scope) {
		// Que WooCommerce marque sus propios campos.
		$scope.find('.input-text, select, input:checkbox').filter(':visible').trigger('validate');

		var bad = [];
		$scope.find('.form-row').filter(':visible').each(function () {
			var $row = $(this);
			var required = $row.hasClass('validate-required') || $row.find('abbr.required').length;
			var $inputs = $row.find('input:not([type=hidden]), select, textarea');
			if (!$inputs.length) { return; }
			var empty = false;
			if (required) {
				var $radios = $inputs.filter(':radio');
				var $checks = $inputs.filter(':checkbox');
				if ($radios.length) {
					empty = !$radios.filter(':checked').length;
				} else if ($checks.length) {
					empty = !$checks.filter(':checked').length;
				} else {
					empty = $.trim($inputs.first().val() || '') === '';
				}
			}
			var rutBad = F.rut && $inputs.is('[name="' + F.rut + '"]') && rutClean($inputs.val()) !== '' && !rutValid($inputs.val());
			if (empty || rutBad || $row.hasClass('woocommerce-invalid')) {
				$row.addClass('woocommerce-invalid woocommerce-invalid-required-field');
				bad.push($row);
			}
		});
		return bad;
	}

	function next() {
		var bad = invalidRows(steps[current].$el);
		var $msg = steps[current].$el.find('.wcfp-step-error');
		if (bad.length) {
			if (!$msg.length) { $msg = $('<p class="wcfp-step-error" role="alert"></p>').prependTo(steps[current].$el.find('.wcfp-step-actions').first()); }
			$msg.text(T.fix);
			bad[0].find('input:not([type=hidden]), select, textarea').first().trigger('focus');
			return;
		}
		$msg.remove();
		show(current + 1, true);
	}

	function stepOf($el) {
		for (var k = 0; k < steps.length; k++) {
			if (steps[k].$el.is($el) || steps[k].$el.has($el).length) { return k; }
		}
		return -1;
	}

	function initSteps() {
		var $f = $form();
		if (!C.steps || !$f.length || $f.hasClass('wcfp-steps-on') || !buildSteps()) { return; }
		$f.addClass('wcfp-steps-on');
		if (C.color) { $f[0].style.setProperty('--wcfp-step-color', C.color); }
		$f.prepend(nav());
		$.each(steps, function (i, s) {
			if (s.last) {
				$f.find('#order_review_heading').before(actions(i).addClass('wcfp-step-actions--top'));
				steps[i].$el = steps[i].$el.add($f.find('.wcfp-step-actions--top'));
			} else {
				s.$el.append(actions(i));
			}
		});

		$f.on('click', '.wcfp-step-next', function (e) { e.preventDefault(); next(); });
		$f.on('input change', 'input, select, textarea', function () {
			$(this).closest('.form-row').removeClass('woocommerce-invalid woocommerce-invalid-required-field');
			steps[current].$el.find('.wcfp-step-error').remove();
		});
		$f.on('click', '.wcfp-step-back', function (e) { e.preventDefault(); show(current - 1, true); });
		$f.on('click', '.wcfp-steps-nav button', function (e) {
			e.preventDefault();
			var k = parseInt($(this).closest('li').attr('data-step'), 10);
			if (k < current) { show(k, true); } else if (k === current + 1) { next(); } else if (k <= reached) { show(k, true); }
		});
		// Enter en un campo de un paso intermedio avanza en vez de enviar el pedido.
		$f.on('keydown', 'input', function (e) {
			if (e.key === 'Enter' && !steps[current].last && !$(this).is(':submit')) { e.preventDefault(); next(); }
		});
		// Si el pedido vuelve con errores, ir al paso del primer campo con problema.
		$(document.body).on('checkout_error', function () {
			var $first = $f.find('.woocommerce-invalid').filter(function () { return stepOf($(this)) > -1; }).first();
			if (!$first.length) {
				var id = $('.woocommerce-error li[data-id]').first().attr('data-id');
				if (id) { $first = $('#' + id.replace(/([^\w-])/g, '\\$1')); }
			}
			var k = $first.length ? stepOf($first) : -1;
			if (k > -1 && k !== current) { show(k, false); }
		});
		show(0, false);
	}

	$(initSteps);
	// Algunos builders pintan el checkout después de cargar la página.
	$(document.body).on('init_checkout updated_checkout', initSteps);
}(jQuery));
