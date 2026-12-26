/*!
 * calendar-tab.js — the تقویم tab: a Jalali calendar with a 3D perspective wheel of months.
 *
 * The current month is a plane rotated in 3D space; the previous and next months sit behind it with
 * reduced depth, so the year reads as one continuous surface. Swiping sideways (pointer, wheel, arrow
 * keys or the buttons) rolls the wheel. Day cells carry depth (a raised number over a shadowed disc),
 * and the plane tilts a few degrees toward the pointer — one rAF loop that stops when the tab is hidden,
 * off screen, or the reader asked for reduced motion.
 *
 * Data: date arithmetic in calendar.js; lunar holidays from docs/data/calendar.json (app.js calls
 * setLunar); notes and deadlines in localStorage under ilt:cal:*. Nothing leaves the browser.
 */
(function () {
  'use strict';

  var J = window.Jalali;
  if (!J) return;
  var doc = document;

  function el(tag, props, kids) {
    var e = doc.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v == null) return;
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c != null) e.append(c); });
    return e;
  }
  function fa(n) { return J.toFa(n); }
  function keyOf(d) { return d.jy + '-' + d.jm + '-' + d.jd; }
  function store(key, value) {
    try {
      if (value === undefined) { var v = localStorage.getItem('ilt:cal:' + key); return v ? JSON.parse(v) : null; }
      localStorage.setItem('ilt:cal:' + key, JSON.stringify(value));
      return true;
    } catch (e) {
      // A full or blocked storage must not lose the reader's note silently: say it once, keep the text.
      if (!store.warned) {
        store.warned = true;
        if (window.console) console.warn('ilt:cal storage unavailable:', e && e.name, e && e.message);
      }
      return false;
    }
  }

  var state = { jy: 0, jm: 0, selected: null, events: {}, reduced: false };
  var stage, detail, yearBox, raf = 0, live = false, noteDraft = '';

  // ── celebration: a short spark burst, only on reduced-motion: off ────────
  var sparkCanvas = null;
  function celebrate() {
    if (state.reduced || !stage) return;
    var r = stage.getBoundingClientRect();
    if (!sparkCanvas) {
      sparkCanvas = el('canvas', { class: 'cal-spark', 'aria-hidden': 'true' });
      stage.append(sparkCanvas);
    }
    var c = sparkCanvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    var ctx = c.getContext('2d'), colors = ['#f5a524', '#1e5aa8', '#1f7a4d', '#b42318', '#7c3aed'], parts = [];
    for (var i = 0; i < 80; i++) {
      var a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 5;
      parts.push({ x: c.width / 2, y: c.height / 2, vx: Math.cos(a) * v * dpr, vy: Math.sin(a) * v * dpr, life: 1, c: colors[i % 5], s: (2 + Math.random() * 3) * dpr });
    }
    c.classList.add('on');
    var t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, c.width, c.height);
      parts.forEach(function (p) { p.x += p.vx; p.y += p.vy; p.vy += 0.14 * dpr; p.life -= 0.014; });
      parts = parts.filter(function (p) { return p.life > 0; });
      parts.forEach(function (p) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.s, p.s); });
      if (parts.length && t - t0 < 1500) requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, c.width, c.height); c.classList.remove('on'); }
    })(t0);
  }

  // ── rendering ─────────────────────────────────────────────────────────────
  function cellButton(date) {
    var k = keyOf(date), hol = J.holidays(date), off = J.isDayOff(date), fri = J.weekday(J.jalaliToJdn(date.jy, date.jm, date.jd)) === 6;
    var ev = state.events[k] || [], today = J.today();
    var isToday = today.jy === date.jy && today.jm === date.jm && today.jd === date.jd;
    var cls = 'cal-cell' + (off ? ' holiday' : hol.length ? ' occasion' : '') + (isToday ? ' today' : '') + (ev.length ? ' has-events' : '');
    var label = J.formatDate(date) + (hol.length ? ' — ' + hol.map(function (h) { return h.title; }).join('، ') : '') + (ev.length ? ' — ' + ev.length + ' یادداشت' : '');
    var b = el('button', { type: 'button', class: cls, role: 'gridcell', 'data-day': date.jd, 'aria-label': label, tabindex: '-1' });
    b.append(el('span', { class: 'cal-num', text: fa(date.jd) }));
    if (hol.length) b.append(el('span', { class: 'cal-flag' + (off ? '' : ' soft'), 'aria-hidden': 'true' }));
    if (ev.length) b.append(el('span', { class: 'cal-dot', 'aria-hidden': 'true' }));
    if (hol.length) b.title = hol.map(function (h) { return h.title; }).join(' · ');
    b.addEventListener('click', function () { if (isToday) celebrate(); select(date); });
    return b;
  }

  function livePlane(d) {
    var plane = el('div', { class: 'cal-plane' });
    plane.append(
      el('div', { class: 'cal-month-label', text: J.MONTHS[d.jm - 1] + ' ' + fa(d.jy) }),
      weekRow(),
      el('div', { class: 'cal-grid', role: 'grid', 'aria-label': J.MONTHS[d.jm - 1] + ' ' + fa(d.jy) },
        J.grid(d.jy, d.jm).map(function (day) {
          return day ? cellButton({ jy: d.jy, jm: d.jm, jd: day }) : el('div', { class: 'cal-cell empty', 'aria-hidden': 'true' });
        }))
    );
    plane.addEventListener('keydown', onGridKey);
    return plane;
  }

  function weekRow() {
    var w = el('div', { class: 'cal-week', 'aria-hidden': 'true' });
    J.WEEK.forEach(function (name, i) { w.append(el('span', { class: i === 6 ? 'cal-fri' : '', text: name })); });
    return w;
  }

  function ghostPlane(offset) {
    var d = J.addMonths({ jy: state.jy, jm: state.jm, jd: 1 }, offset);
    var box = el('div', { class: 'cal-face ' + (offset < 0 ? 'prev' : 'next'), role: 'button', tabindex: '-1',
      'aria-label': J.MONTHS[d.jm - 1] + ' ' + fa(d.jy), title: J.MONTHS[d.jm - 1] + ' ' + fa(d.jy) });
    box.append(el('div', { class: 'cal-month-label', text: J.MONTHS[d.jm - 1] }));
    var dots = el('div', { class: 'cal-dots', 'aria-hidden': 'true' });
    var start = J.weekday(J.jalaliToJdn(d.jy, d.jm, 1)), len = J.monthLength(d.jy, d.jm);
    for (var i = 0; i < 42; i++) {
      var day = i - start + 1, on = day >= 1 && day <= len;
      var hol = on && J.isDayOff({ jy: d.jy, jm: d.jm, jd: day });
      dots.append(el('i', { class: (on ? '' : 'off ') + (hol ? 'hol' : '') }));
    }
    box.append(dots);
    return box;
  }

  function renderStage() {
    var prev = ghostPlane(-1), next = ghostPlane(1), main = livePlane({ jy: state.jy, jm: state.jm });
    stage.replaceChildren(prev, main, next);
    prev.addEventListener('click', function () { shift(-1); });
    next.addEventListener('click', function () { shift(1); });
    var sel = main.querySelector('.cal-cell[data-day="' + (state.selected && state.selected.jm === state.jm && state.selected.jy === state.jy ? state.selected.jd : -1) + '"]');
    if (sel) { sel.classList.add('selected'); sel.tabIndex = 0; }
    markToday();
  }

  function markToday() {
    var t = J.today();
    var label = doc.getElementById('cal-month-title');
    if (label) label.textContent = J.MONTHS[state.jm - 1] + ' ' + fa(state.jy);
    var y = doc.getElementById('cal-year-label');
    if (y) y.textContent = fa(state.jy);
    var nav = doc.querySelector('.cal-year-nav');
    if (nav) nav.classList.toggle('is-current', state.jy === t.jy);
  }

  function renderYear() {
    if (!yearBox) return;
    var today = J.today();
    yearBox.replaceChildren(el('div', { class: 'cal-year', role: 'list', 'aria-label': 'ماه‌های سال ' + fa(state.jy) },
      J.MONTHS.map(function (name, i) {
        var jm = i + 1, len = J.monthLength(state.jy, jm), start = J.weekday(J.jalaliToJdn(state.jy, jm, 1));
        var mini = el('div', { class: 'cal-mini', 'aria-hidden': 'true' });
        for (var x = 0; x < start; x++) mini.append(el('i', { class: 'off' }));
        for (var day = 1; day <= len; day++) {
          var off = J.isDayOff({ jy: state.jy, jm: jm, jd: day });
          var now = today.jy === state.jy && today.jm === jm && today.jd === day;
          mini.append(el('i', { class: (off ? 'hol ' : '') + (now ? 'today' : '') }));
        }
        return el('button', { type: 'button', class: 'cal-month-card' + (jm === state.jm ? ' active' : ''), role: 'listitem',
          'aria-current': jm === state.jm ? 'true' : null, onclick: function () { go({ jy: state.jy, jm: jm }); } },
          [el('span', { class: 'cal-month-name', text: name }), mini]);
      })));
  }

  function fillDetail(keepTyping) {
    if (!detail) return;
    var d = state.selected || J.today(), g = J.gregorian(d), h = J.hijri(d), k = keyOf(d);
    var wd = J.WEEK[J.weekday(J.jalaliToJdn(d.jy, d.jm, d.jd))], hol = J.holidays(d), ev = state.events[k] || [];
    var left = J.remaining(d, J.today());
    var when = left === 0 ? 'امروز' : left > 0 ? fa(left) + ' روز آینده' : fa(-left) + ' روز گذشته';
    var focusNote = !!keepTyping;
    detail.replaceChildren(
      el('div', { class: 'cal-detail-day' }, [
        el('span', { class: 'cal-detail-num', text: fa(d.jd) }),
        el('span', { class: 'cal-detail-month', text: J.MONTHS[d.jm - 1] + ' ' + fa(d.jy) })
      ]),
      el('p', { class: 'cal-detail-sub', text: wd + ' · ' + J.season(d.jm) + ' · ' + when }),
      el('dl', { class: 'cal-convert' }, [
        el('dt', { text: 'شمسی' }), el('dd', { text: J.formatDate(d) }),
        el('dt', { text: 'میلادی' }), el('dd', { text: g.gy + '/' + ('0' + g.gm).slice(-2) + '/' + ('0' + g.gd).slice(-2) }),
        el('dt', { text: 'قمری' }), el('dd', { text: fa(h.hy) + '/' + fa(h.hm) + '/' + fa(h.hd) + ' · ' + J.HIJRI[h.hm - 1] })
      ]),
      hol.length ? el('div', { class: 'cal-chips' }, hol.map(function (x) { return el('span', { class: 'cal-chip' + (x.kind === 'official' ? '' : ' soft'), text: x.title }); })) : null,
      el('form', { class: 'cal-note-form', onsubmit: function (e) { e.preventDefault(); addEvent(k); } }, [
        el('label', { class: 'sr', for: 'cal-note', text: 'یادداشت این روز' }),
        el('input', { id: 'cal-note', type: 'text', maxlength: '140', value: noteDraft || '', placeholder: 'یادداشت، جلسه، مهلت را بنویسید', autocomplete: 'off',
          oninput: function () { noteDraft = this.value; }, onkeydown: function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addEvent(keyOf(state.selected || J.today())); } } }),
        el('button', { class: 'btn soft', type: 'submit', text: 'افزودن' })
      ]),
      ev.length ? el('ul', { class: 'cal-events' }, ev.map(function (text, i) {
        return el('li', null, [
          el('span', { text: text }),
          el('button', { type: 'button', class: 'cal-del', 'aria-label': 'حذف: ' + text, text: '×', onclick: function () { removeEvent(k, i); } })
        ]);
      })) : null,
      el('details', { class: 'cal-deadline' }, [
        el('summary', { text: 'شمارش مهلت از این روز' }),
        el('div', { class: 'cal-tools' }, [
          el('input', { id: 'cal-days', type: 'number', min: '1', max: '365', value: '10', inputmode: 'numeric', 'aria-label': 'تعداد روز' }),
          el('button', { type: 'button', class: 'btn soft', text: 'افزودن مهلت', onclick: function () { var n = J.toEn((doc.getElementById('cal-days') || {}).value || '0'); if (+n > 0) addDeadline(d, Math.min(365, +n)); } })
        ]),
        el('p', { class: 'cal-hint', text: 'این ابزار فقط روزهای تقویمی را می‌شمارد؛ مبدأ (روز ابلاغ، صدور یا تقدیم) و استثناهای قانونی را جدول مهلت‌ها تعیین می‌کند.' })
      ]),
      el('p', { class: 'cal-hint', text: 'یادداشت‌ها فقط در این مرورگر ذخیره می‌شوند و با پاک‌کردن دادهٔ مرورگر از بین می‌روند.' })
    );
    // A day chosen by the reader starts with the note field focused: typing goes straight into the day.
    var note = detail.querySelector('#cal-note');
    if (focusNote && note) { try { note.focus({ preventScroll: true }); } catch (_) { note.focus(); } }
  }

  function addEvent(k) {
    var input = doc.getElementById('cal-note'), text = input && input.value.trim();
    if (!text) { if (input) input.focus(); return; }
    if (!pushEvent(k, text) && input) input.value = text;   // saving failed: the text stays for a retry
  }
  function addDeadline(d, n) {
    var end = J.addDays(d, n);
    pushEvent(keyOf(end), 'مهلت ' + fa(n) + ' روزه از ' + J.formatDate(d));
    go({ jy: end.jy, jm: end.jm });
    select(end, false);
  }
  function pushEvent(k, text) {
    (state.events[k] = state.events[k] || []).push(text.slice(0, 140));
    var saved = store('events', state.events);
    refreshCell(k, 1);
    fillDetail();
    return saved;
  }
  function removeEvent(k, i) {
    if (!state.events[k]) return;
    state.events[k].splice(i, 1);
    if (!state.events[k].length) delete state.events[k];
    store('events', state.events);
    refreshCell(k, -1);
    fillDetail();
  }
  function refreshCell(k, delta) {
    var parts = k.split('-');
    if (+parts[0] !== state.jy || +parts[1] !== state.jm) return;
    var cell = stage && stage.querySelector('.cal-cell[data-day="' + parts[2] + '"]');
    if (!cell) return;
    var count = (state.events[k] || []).length;
    cell.classList.toggle('has-events', count > 0);
    var dot = cell.querySelector('.cal-dot');
    if (count && !dot) cell.append(el('span', { class: 'cal-dot', 'aria-hidden': 'true' }));
    if (!count && dot) dot.remove();
    cell.setAttribute('aria-label', cell.getAttribute('aria-label').replace(/ — \d+ یادداشت$/, '') + (count ? ' — ' + fa(count) + ' یادداشت' : ''));
  }

  // ── navigation ────────────────────────────────────────────────────────────
  function shift(n) {
    var d = J.addMonths({ jy: state.jy, jm: state.jm, jd: 1 }, n);
    go({ jy: d.jy, jm: d.jm });
  }
  // Set while go() redraws the stage: the click that opened this day belongs to the old cell, so the
  // day's selected state is marked on the redrawn cell by go() itself.
  function go(d) {
    state.jy = d.jy; state.jm = d.jm;
    store('view', { jy: state.jy, jm: state.jm });
    renderStage();
    renderYear();
    markToday();
    if (state.selected && state.selected.jy === state.jy && state.selected.jm === state.jm) {
      var now = stage.querySelector('.cal-cell[data-day="' + state.selected.jd + '"]');
      if (now) { now.classList.add('selected'); now.tabIndex = 0; }
    }
    fillDetail();
  }
  function select(date, focus) {
    state.selected = date;
    // The day itself is marked after the stage is in its month, never on a cell about to be replaced.
    if (date.jy !== state.jy || date.jm !== state.jm) { go({ jy: date.jy, jm: date.jm }); if (focus) { var c = stage.querySelector('.cal-cell.selected'); if (c) c.focus(); } return; }
    Array.prototype.forEach.call(stage.querySelectorAll('.cal-cell.selected'), function (c) { c.classList.remove('selected'); c.tabIndex = -1; });
    var cell = stage.querySelector('.cal-cell[data-day="' + date.jd + '"]');
    if (cell) { cell.classList.add('selected'); cell.tabIndex = 0; if (focus) cell.focus(); }
    fillDetail(focus);
  }
  function onGridKey(e) {
    var focus = doc.activeElement && doc.activeElement.closest && doc.activeElement.closest('.cal-cell[data-day]');
    if (!focus && !/^(Arrow|Home|End|Page)/.test(e.key)) return;
    var day = focus ? +focus.dataset.day : (state.selected ? state.selected.jd : 1);
    var moved = { jy: state.jy, jm: state.jm, jd: day };
    var step = { ArrowLeft: 1, ArrowRight: -1, ArrowUp: -7, ArrowDown: 7 };
    if (step[e.key]) {
      e.preventDefault();
      var nd = J.addDays(moved, step[e.key]);
      if (nd.jm !== state.jm || nd.jy !== state.jy) go({ jy: nd.jy, jm: nd.jm });
      select(nd, true);
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault(); shift(e.key === 'PageUp' ? -1 : 1);
      var keep = state.selected || { jy: state.jy, jm: state.jm, jd: 1 };
      select({ jy: state.jy, jm: state.jm, jd: Math.min(keep.jd, J.monthLength(state.jy, state.jm)) }, true);
    } else if (e.key === 'Home') { e.preventDefault(); select({ jy: state.jy, jm: state.jm, jd: 1 }, true); }
    else if (e.key === 'End') { e.preventDefault(); select({ jy: state.jy, jm: state.jm, jd: J.monthLength(state.jy, state.jm) }, true); }
    else if (e.key === 'Enter' || e.key === ' ') {
      if (focus) { e.preventDefault(); select({ jy: state.jy, jm: state.jm, jd: day }, true); }
    }
  }

  // ── pointer tilt + swipe ──────────────────────────────────────────────────
  var tilt = { x: 0, y: 0 }, target = { x: 0, y: 0 }, drag = null;
  function applyTransform() {
    if (stage) stage.style.transform = 'rotateX(' + (tilt.y + 7).toFixed(2) + 'deg) rotateY(' + tilt.x.toFixed(2) + 'deg)';
  }
  function loop() {
    tilt.x += (target.x - tilt.x) * 0.09;
    tilt.y += (target.y - tilt.y) * 0.09;
    applyTransform();
    if (Math.abs(target.x - tilt.x) > 0.02 || Math.abs(target.y - tilt.y) > 0.02) raf = requestAnimationFrame(loop);
    else raf = 0;
  }
  function wake() { if (!raf && !state.reduced && live) raf = requestAnimationFrame(loop); }
  function plane() { return stage && stage.querySelector('.cal-plane'); }

  function wireStage() {
    stage.addEventListener('pointermove', function (e) {
      if (state.reduced) return;
      var box = stage.getBoundingClientRect();
      if (drag) {
        var dx = e.clientX - drag.x, p = plane();
        if (p) p.style.transform = 'translateX(' + dx + 'px) rotateY(' + (dx * 0.05).toFixed(2) + 'deg)';
        return;
      }
      target.x = ((e.clientX - box.left) / box.width - 0.5) * -7;
      target.y = ((e.clientY - box.top) / box.height - 0.5) * 5;
      wake();
    });
    stage.addEventListener('pointerleave', function () { target.x = target.y = 0; wake(); });
    stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.cal-face')) return;
      drag = { x: e.clientX, w: Math.max(48, Math.min(110, stage.clientWidth * 0.16)) };
      stage.classList.add('dragging');
      try { stage.setPointerCapture(e.pointerId); } catch (_) { /* pointer capture is optional */ }
    });
    function release(e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, threshold = drag.w;
      drag = null;
      stage.classList.remove('dragging');
      var p = plane();
      if (p) p.style.transform = '';
      if (Math.abs(dx) > threshold) shift(dx > 0 ? -1 : 1);   // RTL: dragging right reveals the previous month
    }
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', function () { drag = null; stage.classList.remove('dragging'); var p = plane(); if (p) p.style.transform = ''; });
    stage.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) < Math.abs(e.deltaY) * 0.6) return;
      e.preventDefault();
      var now = performance.now();
      if (now - (stage._wheel || 0) < 350) return;
      stage._wheel = now;
      shift(e.deltaX > 0 ? -1 : 1);
    }, { passive: false });
  }

  // ── date converter: one date in, the other two calendars and the working-day span out ──
  function converterCard() {
    var out = el('div', { class: 'cal-conv-out', 'aria-live': 'polite' });
    var input = el('input', { id: 'cal-conv-in', type: 'text', inputmode: 'numeric', maxlength: '12', placeholder: '۱۴۰۵/۰۹/۳۰',
      autocomplete: 'off', 'aria-describedby': 'cal-conv-help' });
    var kind = el('select', { id: 'cal-conv-kind', 'aria-label': 'مبدأ تاریخ' }, [
      el('option', { value: 'jalali', text: 'شمسی' }), el('option', { value: 'latin', text: 'میلادی' }), el('option', { value: 'hijri', text: 'قمری' })
    ]);
    function run() {
      var raw = (input.value || '').trim(), d = null, from = kind.value;
      if (!raw) { out.replaceChildren(el('p', { class: 'cal-hint', text: 'تاریخ را به شکل سال/ماه/روز بنویسید؛ ارقام فارسی و لاتین هر دو پذیرفته است.' })); return; }
      if (from === 'jalali') d = J.parse(raw);
      else if (from === 'latin') d = fromGregorian(raw);
      else d = fromHijri(raw);
      input.classList.toggle('bad', !d);
      input.setAttribute('aria-invalid', d ? 'false' : 'true');
      if (!d) {
        var converted = from === 'jalali' ? J.parseGregorian(raw) : null;
        out.replaceChildren(el('p', { class: 'cal-hint', text: converted ?
          'این شکل تاریخ شمسی نیست؛ گویا تاریخ میلادی است: ' + J.formatDate(converted) + ' (برای محاسبه، مبدأ را «میلادی» کنید).' :
          'تاریخ درست خوانده نشد یا چنین روزی در تقویم نیست.' }));
        return;
      }
      var g = J.gregorian(d), h = J.hijri(d), wd = J.WEEK[J.weekday(J.jalaliToJdn(d.jy, d.jm, d.jd))];
      out.replaceChildren(
        el('dl', { class: 'cal-convert' }, [
          el('dt', { text: 'شمسی' }), el('dd', { text: J.formatDate(d) + ' · ' + wd }),
          el('dt', { text: 'میلادی' }), el('dd', { text: g.gy + '/' + ('0' + g.gm).slice(-2) + '/' + ('0' + g.gd).slice(-2) + (' · ' + J.WEEK[(J.weekday(J.jalaliToJdn(d.jy, d.jm, d.jd)) - 2 + 7) % 7]) }),
          el('dt', { text: 'قمری' }), el('dd', { text: J.toFa(h.hy) + '/' + J.toFa(h.hm) + '/' + J.toFa(h.hd) + ' · ' + J.HIJRI[h.hm - 1] })
        ]),
        el('div', { class: 'cal-weekdays' }, J.WEEK.map(function (name, i) {
          var target = addWeekday(d, i);
          return el('button', { type: 'button', class: 'btn ghost', title: J.formatDate(target),
            'aria-label': 'نزدیک‌ترین ' + name + ': ' + J.formatDate(target),
            onclick: function () { show(target); } },
            [el('span', { text: (i === J.weekday(J.jalaliToJdn(d.jy, d.jm, d.jd)) ? 'این ' : '') + name }), el('b', { text: fa(target.jd) + ' ' + J.MONTHS[target.jm - 1] })]);
        })),
        el('button', { type: 'button', class: 'btn soft', text: 'دیدن این روز در تقویم', onclick: function () { go({ jy: d.jy, jm: d.jm }); select(d, true); } })
      );
    }
    function numbers(raw) {
      var parts = J.toEn(raw).split(/[^0-9]+/).filter(Boolean).map(Number);
      return parts.length === 3 ? parts : null;
    }
    function fromGregorian(raw) {
      var p = numbers(raw);
      if (!p || p[0] < 622 || p[0] > 2200) return null;
      var g = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
      if (g.getUTCFullYear() !== p[0] || g.getUTCMonth() + 1 !== p[1] || g.getUTCDate() !== p[2]) return null;
      return J.gregorianToJalali(p[0], p[1], p[2]);
    }
    function fromHijri(raw) {
      var p = numbers(raw);
      if (!p || p[0] < 1300 || p[0] > 1600 || p[1] < 1 || p[1] > 12 || p[2] < 1 || p[2] > 30) return null;
      return J.jdnToJalali(J.hijriToJdn(p[0], p[1], p[2]));
    }
    function addWeekday(date, wd) {
      var now = J.weekday(J.jalaliToJdn(date.jy, date.jm, date.jd));
      var delta = (wd - now + 7) % 7;
      return J.addDays(date, delta);
    }
    function show(date) { input.value = J.formatDate(date); kind.value = 'jalali'; run(); }
    input.addEventListener('input', run);
    kind.addEventListener('change', run);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
    run();
    return el('section', { class: 'card cal-conv', 'aria-labelledby': 'cal-conv-h' }, [
      el('h2', { id: 'cal-conv-h', text: 'تبدیل تاریخ' }),
      el('div', { class: 'cal-conv-form' }, [kind, input]),
      out,
      el('p', { id: 'cal-conv-help', class: 'cal-hint', text: 'روزهای هفته از شمسی محاسبه می‌شوند؛ دکمهٔ هر روز همان روز هفته را در تاریخ مبدأ نشان می‌دهد. تاریخ قمری جدولی و تقریبی است.' })
    ]);
  }

  // ── mount ─────────────────────────────────────────────────────────────────
  function mount(root) {
    root.classList.add('cal-tab');
    state.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var saved = store('view') || {}, now = J.today();
    state.jy = saved.jy || now.jy;
    state.jm = saved.jm && saved.jm >= 1 && saved.jm <= 12 ? saved.jm : now.jm;
    state.selected = { jy: state.jy, jm: state.jm, jd: 1 };
    state.events = store('events') || {};

    var head = el('div', { class: 'cal-head' }, [
      el('div', { class: 'cal-nav' }, [
        el('button', { type: 'button', class: 'btn ghost', id: 'cal-prev', 'aria-label': 'ماه قبل', text: '‹' }),
        el('button', { type: 'button', class: 'btn soft', id: 'cal-today', text: 'امروز' }),
        el('button', { type: 'button', class: 'btn ghost', id: 'cal-next', 'aria-label': 'ماه بعد', text: '›' })
      ]),
      el('div', { class: 'cal-title', id: 'cal-month-title', 'aria-live': 'polite' }, []),
      el('div', { class: 'cal-year-nav' }, [
        el('button', { type: 'button', class: 'btn ghost', id: 'cal-year-prev', 'aria-label': 'سال قبل', text: '»' }),
        el('span', { id: 'cal-year-label' }, []),
        el('button', { type: 'button', class: 'btn ghost', id: 'cal-year-next', 'aria-label': 'سال بعد', text: '«' })
      ]),
      el('form', { class: 'cal-jump', onsubmit: function (e) { e.preventDefault(); jumpTo(); } }, [
        el('label', { class: 'sr', for: 'cal-jump', text: 'رفتن به سال و ماه شمسی' }),
        el('input', { id: 'cal-jump', type: 'text', inputmode: 'numeric', maxlength: '10', placeholder: '۱۴۰۵/۰۹/۳۰', autocomplete: 'off' }),
        el('button', { type: 'submit', class: 'btn ghost', text: 'برو' })
      ])
    ]);
    stage = el('div', { class: 'cal-stage', role: 'group', 'aria-label': 'تقویم ماه؛ با کلیدهای جهت بین روزها حرکت کنید' });
    detail = el('aside', { class: 'card cal-detail' });
    yearBox = el('div', { class: 'cal-year-wrap' });
    var converter = converterCard();

    root.replaceChildren(
      head,
      el('div', { class: 'cal-layout' }, [stage, detail]),
      converter,
      yearBox,
      el('p', { class: 'fine cal-source', text: 'تبدیل تاریخ‌ها حسابی است و سال کبیسهٔ رسمی ایران را رعایت می‌کند. تاریخ قمری تقریبی است و با رؤیت هلال یک روز اختلاف دارد. تعطیلات قمری برای سال‌هایی می‌آید که تقویم رسمی‌شان منتشر شده باشد.' })
    );

    doc.getElementById('cal-prev').addEventListener('click', function () { shift(-1); });
    doc.getElementById('cal-next').addEventListener('click', function () { shift(1); });
    doc.getElementById('cal-today').addEventListener('click', function () { go(J.today()); select(J.today()); });
    doc.getElementById('cal-year-prev').addEventListener('click', function () { go({ jy: state.jy - 1, jm: state.jm }); });
    doc.getElementById('cal-year-next').addEventListener('click', function () { go({ jy: state.jy + 1, jm: state.jm }); });

    function jumpTo() {
      var input = doc.getElementById('cal-jump'), raw = J.toEn(input.value || '').replace(/[^\d/]/g, '');
      // "1405/07/15" jumps to its month and selects the day; "1405/07" to the month; "1405" to the same month.
      // Parsed by hand: the groups of a regex must not depend on how a "/" happens to be grouped.
      var parts = String(J.toEn(input.value || '')).trim().split('/').filter(function (x) { return x !== ''; });
      var m = parts.length && parts[0].length === 4 && parts.length <= 3 && parts.every(function (x) { return /^\d{1,4}$/.test(x); })
        ? [input.value, parts[0], parts[1], parts[2]] : null;
      input.classList.toggle('bad', !m);
      if (!m) { input.setAttribute('aria-invalid', 'true'); return; }
      input.removeAttribute('aria-invalid');
      var jm = m[2] ? Math.min(12, Math.max(1, +m[2])) : state.jm;
      go({ jy: +m[1], jm: jm });
      if (m[3]) select({ jy: +m[1], jm: jm, jd: Math.min(+m[3], J.monthLength(+m[1], jm)) });
    }
    // A typed date is applied on Enter (and when the field loses focus after typing).
    var jumpInput = doc.getElementById('cal-jump');
    jumpInput.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); jumpTo(); } });
    jumpInput.addEventListener('change', function () { if (jumpInput.value.trim()) jumpTo(); });

    renderStage();
    renderYear();
    markToday();
    fillDetail();
    wireStage();
    live = true;
    applyTransform();

    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) { live = entries[0].isIntersecting; if (live) wake(); }, { threshold: 0.04 }).observe(stage);
    }
    doc.addEventListener('visibilitychange', function () { live = !doc.hidden; if (live) wake(); });
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      var onMotion = function (e) { state.reduced = e.matches; if (state.reduced) { target.x = target.y = 0; applyTransform(); } else wake(); };
      mq.addEventListener ? mq.addEventListener('change', onMotion) : mq.addListener && mq.addListener(onMotion);
    }
  }

  window.CalendarTab = {
    mount: mount,
    setLunar: function (data) {
      var note = doc.querySelector('.cal-source');
      if (note && data && data.source) note.textContent = 'منبع تعطیلات و مناسبت‌های قمری: ' + data.source + '. ' + note.textContent;
      return J.setLunar(data);
    },
    refresh: function () { if (stage) { renderStage(); renderYear(); markToday(); fillDetail(); } }
  };
})();
