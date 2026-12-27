/*!
 * calendar-tab.js — the تقویم tab: a Jalali calendar with a 3D month wheel.
 *
 * One month is drawn at a time; the months before and after are a light card (name and a dot grid) that curls
 * back in the depth of the stage, and the whole wheel turns while rolling to another month. Day cells sit on
 * a soft shadow and the selected day lifts off the page. Motion is one transform per frame (composited), stops
 * when the tab is hidden, off screen, or the reader asked for reduced motion.
 *
 * Data: date arithmetic in calendar.js; lunar holidays from docs/data/calendar.json (app.js calls setLunar);
 * notes in localStorage under ilt:cal:*. Nothing leaves the browser.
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
  // replaceChildren(null) would insert the text "null"; optional parts are filtered here.
  function fill(node) {
    var kids = Array.prototype.slice.call(arguments, 1).filter(function (c) { return c != null; });
    node.replaceChildren.apply(node, kids);
    return node;
  }
  function keyOf(d) { return d.jy + '-' + d.jm + '-' + d.jd; }
  function store(key, value) {
    try {
      if (value === undefined) { var v = localStorage.getItem('ilt:cal:' + key); return v ? JSON.parse(v) : null; }
      localStorage.setItem('ilt:cal:' + key, JSON.stringify(value));
      return true;
    } catch (e) {
      if (!store.warned) {
        store.warned = true;
        if (window.console) console.warn('ilt:cal storage unavailable:', e && e.name);
      }
      return false;
    }
  }

  var state = { jy: 1405, jm: 1, selected: null, events: {}, reduced: false, rolling: false };
  var stage, wheel, detail, yearBox, noteDraft = '';
  var PLATES = { prev: null, main: null, next: null };

  // ── one month plate ───────────────────────────────────────────────────────
  // Full names on a wide screen, one or two letters on a phone where seven columns are ~40px wide.
  var SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
  function weekRow() {
    var w = el('div', { class: 'cal-week', 'aria-hidden': 'true' });
    J.WEEK.forEach(function (name, i) {
      w.append(el('span', { class: i === 6 ? 'cal-fri' : '', title: name },
        [el('b', { class: 'long', text: name }), el('b', { class: 'short', text: SHORT[i] })]));
    });
    return w;
  }

  function dayCell(date) {
    var k = keyOf(date), occ = J.holidays(date), off = J.isDayOff(date);
    var ev = state.events[k] || [], today = J.today();
    var isToday = today.jy === date.jy && today.jm === date.jm && today.jd === date.jd;
    var isSel = state.selected && keyOf(state.selected) === k;
    var cls = 'cal-cell' + (off ? ' off' : occ.length ? ' occasion' : '') + (isToday ? ' today' : '') +
      (ev.length ? ' noted' : '') + (isSel ? ' selected' : '');
    var names = occ.map(function (o) { return o.title; });
    var b = el('button', { type: 'button', class: cls, role: 'gridcell', 'data-day': date.jd,
      'aria-label': J.formatDate(date) + ': ' + J.WEEK[J.weekday(J.jalaliToJdn(date.jy, date.jm, date.jd))] +
        (names.length ? '، ' + names.join('، ') : '') + (ev.length ? '، ' + fa(ev.length) + ' یادداشت' : ''),
      'aria-selected': isSel ? 'true' : 'false', tabindex: '-1',
      title: names.join(' · ') || null }, [el('span', { class: 'n', text: fa(date.jd) })]);
    if (ev.length) b.append(el('i', { class: 'dot', 'aria-hidden': 'true' }));
    if (names.length) b.append(el('i', { class: 'mark', 'aria-hidden': 'true' }));
    b.addEventListener('click', function (e) {
      if (window.__traceClick) console.log('CELLCLICK ' + date.jd + ' trusted=' + e.isTrusted);
      if (isToday) celebrate();
      try { select(date, true); } catch (err) { if (window.__traceClick) console.log('SELECTERR ' + err.message + ' @ ' + (err.stack || '').split('\n')[1]); }
    });
    return b;
  }

  function plate(d) {
    var grid = el('div', { class: 'cal-grid', role: 'grid', 'aria-label': J.MONTHS[d.jm - 1] + ' ' + fa(d.jy) });
    J.grid(d.jy, d.jm).forEach(function (day) {
      grid.append(day ? dayCell({ jy: d.jy, jm: d.jm, jd: day }) : el('div', { class: 'cal-cell empty', 'aria-hidden': 'true' }));
    });
    var p = el('section', { class: 'cal-plate' }, [
      el('header', { class: 'cal-plate-head' }, [
        el('span', { class: 'cal-month', text: J.MONTHS[d.jm - 1] }),
        el('span', { class: 'cal-year', text: fa(d.jy) }),
        el('span', { class: 'cal-count', text: fa(J.monthLength(d.jy, d.jm)) + ' روز' })
      ]),
      weekRow(),
      grid
    ]);
    return p;
  }

  // The neighbouring months sit beside the plate as narrow spines: the name of the month, turned on its side,
  // so the wheel reads as three cards in a row and a tap on a spine rolls to that month. They never overlap
  // the days and they are always visible, on a phone as well.
  function wing(offset) {
    var d = J.addMonths({ jy: state.jy, jm: state.jm, jd: 1 }, offset);
    var side = offset < 0 ? 'prev' : 'next';
    var b = el('button', { type: 'button', class: 'cal-wing ' + side, 'aria-label': 'رفتن به ' + J.MONTHS[d.jm - 1] + ' ' + fa(d.jy),
      title: J.MONTHS[d.jm - 1] + ' ' + fa(d.jy) });
    b.append(
      el('span', { class: 'cal-wing-name', text: J.MONTHS[d.jm - 1] }),
      el('span', { class: 'cal-wing-year', text: fa(d.jy) })
    );
    b.addEventListener('click', function () { roll(offset < 0 ? -1 : 1); });
    return b;
  }

  // The yearly holiday data arrives after the first drawing. It only changes the marks and colours of the
  // days already on screen, so those are updated in place: the cells keep their identity and their focus.
  function applyHolidays() {
    if (!PLATES.main) return;
    var jy = state.jy, jm = state.jm;
    Array.prototype.forEach.call(PLATES.main.querySelectorAll('.cal-cell[data-day]'), function (cell) {
      var d = { jy: jy, jm: jm, jd: +cell.getAttribute('data-day') };
      var occ = J.holidays(d), off = J.isDayOff(d);
      cell.classList.toggle('off', off);
      cell.classList.toggle('occasion', !off && occ.length > 0);
      var mark = cell.querySelector('.mark');
      if (occ.length && !mark) cell.append(el('i', { class: 'mark', 'aria-hidden': 'true' }));
      if (!occ.length && mark) mark.remove();
      var names = occ.map(function (o) { return o.title; });
      cell.setAttribute('aria-label', J.formatDate(d) + ': ' + J.WEEK[J.weekday(J.jalaliToJdn(jy, jm, d.jd))] +
        (names.length ? '، ' + names.join('، ') : '') + ((state.events[keyOf(d)] || []).length ? '، ' + fa(state.events[keyOf(d)].length) + ' یادداشت' : ''));
      cell.title = names.join(' · ');
    });
  }

  // ── the wheel ─────────────────────────────────────────────────────────────
  function renderWheel() {
    PLATES.main = plate({ jy: state.jy, jm: state.jm });
    PLATES.prev = wing(-1);
    PLATES.next = wing(1);
    wheel.replaceChildren(PLATES.prev, PLATES.main, PLATES.next);
    applyTilt();

  }

  // A roll turns the wheel: the old month leaves on the side it belongs to, the new one arrives from the
  // other side. Only transform and opacity move, so the browser composites it; reduced motion just swaps.
  function roll(step, done) {
    if (!step) { if (done) done(); return; }
    var d = J.addMonths({ jy: state.jy, jm: state.jm, jd: 1 }, step);
    var dir = step > 0 ? 1 : -1;                    // 1 = later month
    state.jy = d.jy; state.jm = d.jm;
    store('view', { jy: state.jy, jm: state.jm });
    var finish = function () { renderWheel(); renderYear(); markHeader(); fillDetail(); if (done) done(); };
    if (state.reduced || !PLATES.main) { finish(); return; }
    var old = PLATES.main;
    old.classList.add('leaving');
    old.style.setProperty('--turn', String(dir));
    wheel.classList.add('rolling');
    var swapped = false;
    var swap = function () {
      if (swapped) return;
      swapped = true;
      renderWheel(); renderYear(); markHeader(); fillDetail();
      var fresh = PLATES.main;
      if (fresh) {
        fresh.classList.add('arriving');
        fresh.style.setProperty('--turn', String(-dir));
        requestAnimationFrame(function () { requestAnimationFrame(function () { fresh.classList.remove('arriving'); }); });
      }
      wheel.classList.remove('rolling');
      if (done) done();
    };
    old.addEventListener('transitionend', function onEnd(e) {
      if (e.propertyName !== 'opacity' && e.propertyName !== 'transform') return;
      old.removeEventListener('transitionend', onEnd);
      swap();
    });
    setTimeout(swap, 170);   // a slow frame still finishes the turn
  }

  function markHeader() {
    var m = doc.getElementById('cal-month-title');
    if (m) m.textContent = J.MONTHS[state.jm - 1] + ' ' + fa(state.jy);
    var y = doc.getElementById('cal-year-label');
    if (y) y.textContent = fa(state.jy);
  }

  var pendingFocus = false;
  function select(date, focus) {
    if (window.__traceClick) console.log('SEL-IN ' + date.jd + ' jak=' + (state.jy + '/' + state.jm) + ' prev=' + (state.selected && state.selected.jd));
    state.selected = date;
    pendingFocus = !!focus;
    if (date.jy !== state.jy || date.jm !== state.jm) {
      state.jy = date.jy; state.jm = date.jm;
      store('view', { jy: state.jy, jm: state.jm });
    }
    // The drawn plate always reflects the selected day: the day is marked by redrawing the month, never on a
    // cell that is about to be replaced, so a click, a jump or an arrow key all end in the same state.
    renderWheel();
    renderYear();
    markHeader();
    fillDetail();          // the focus stays on the day cell, never jumps into the note field
    if (window.__traceClick) console.log('SEL-OUT state=' + state.selected.jd + ' panel=' + (P && P.big.textContent) + ' selectedCell=' + (PLATES.main && PLATES.main.querySelector('.cal-cell.selected') && PLATES.main.querySelector('.cal-cell.selected').getAttribute('data-day')));
    if (pendingFocus) {
      pendingFocus = false;
      // The stage is never redrawn, so it is the one element that can hold the keyboard across a redraw;
      // the day under it is the selected one and the arrow keys move from there.
      try { stage.focus({ preventScroll: true }); } catch (_) { stage.focus(); }
    }
  }

  // The day panel is built once and only its texts and lists are updated afterwards: the note field never
  // moves under the reader's cursor, whatever redraws happen around it.
  var P = null;
  function buildPanel() {
    var big = el('span', { class: 'cal-big' }), month = el('span', { class: 'cal-detail-month' });
    var when = el('p', { class: 'cal-detail-when' });
    var ddl = el('dd'), ddm = el('dd'), ddh = el('dd');
    var chips = el('ul', { class: 'cal-chips' });
    var input = el('input', { id: 'cal-note', name: 'cal-note', type: 'text', maxlength: '140', autocomplete: 'off',
      placeholder: 'یادداشت این روز…', 'aria-label': 'یادداشت این روز',
      oninput: function () { noteDraft = this.value; },
      onkeydown: function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addEvent(keyOf(state.selected || J.today())); } } });
    var form = el('form', { class: 'cal-note', onsubmit: function (e) { e.preventDefault(); addEvent(keyOf(state.selected || J.today())); } }, [
      el('label', { class: 'sr', for: 'cal-note', text: 'یادداشت این روز' }),
      input,
      el('button', { type: 'submit', class: 'btn soft', text: 'افزودن' })
    ]);
    var events = el('ul', { class: 'cal-events' });
    var days = el('input', { id: 'cal-days', type: 'number', min: '1', max: '365', value: '10', inputmode: 'numeric', 'aria-label': 'تعداد روز' });
    var deadline = el('div', { class: 'cal-deadline' }, [
      el('label', { for: 'cal-days', text: 'شمارش مهلت از این روز (به روز)' }),
      el('div', { class: 'cal-days-row' }, [
        days,
        el('button', { type: 'button', class: 'btn ghost', text: 'افزودن مهلت', onclick: function () {
          var n = J.toEn((days.value || '0')); if (+n > 0) addDeadline(state.selected || J.today(), Math.min(365, +n));
        } })
      ]),
      el('p', { class: 'cal-hint', text: 'فقط روزهای تقویم شمرده می‌شوند؛ مبدأ و استثناها را با جدول مهلت‌ها بسنجید.' })
    ]);
    fill(detail,
      el('div', { class: 'cal-detail-top' }, [big, month]),
      when,
      el('dl', { class: 'cal-convert' }, [
        el('dt', { text: 'شمسی' }), ddl,
        el('dt', { text: 'میلادی' }), ddm,
        el('dt', { text: 'قمری' }), ddh
      ]),
      chips, form, events, deadline);
    P = { big: big, month: month, when: when, ddl: ddl, ddm: ddm, ddh: ddh, chips: chips, input: input, events: events, days: days };
  }

  function fillDetail(keepTyping) {
    if (!detail) return;
    if (!P) buildPanel();
    var d = state.selected || J.today(), g = J.gregorian(d), h = J.hijri(d), k = keyOf(d);
    var wd = J.WEEK[J.weekday(J.jalaliToJdn(d.jy, d.jm, d.jd))], occ = J.holidays(d), ev = state.events[k] || [];
    var left = J.remaining(d, J.today());
    var when = left === 0 ? 'امروز' : left > 0 ? fa(left) + ' روز آینده' : fa(-left) + ' روز گذشته';
    P.big.textContent = fa(d.jd);
    P.month.textContent = J.MONTHS[d.jm - 1] + ' ' + fa(d.jy);
    P.when.textContent = wd + ' · ' + J.season(d.jm) + ' · ' + when;
    P.ddl.textContent = J.formatDate(d);
    P.ddm.textContent = g.gy + '/' + ('0' + g.gm).slice(-2) + '/' + ('0' + g.gd).slice(-2);
    P.ddh.textContent = fa(h.hy) + '/' + fa(h.hm) + '/' + fa(h.hd) + ' · ' + J.HIJRI[h.hm - 1];
    P.chips.hidden = !occ.length;
    fill(P.chips, occ.map(function (o) { return el('li', { class: o.kind === 'official' ? 'off' : '', text: o.title }); }));
    P.events.hidden = !ev.length;
    fill(P.events, ev.map(function (text, i) {
      return el('li', null, [el('span', { text: text }),
        el('button', { type: 'button', class: 'cal-del', 'aria-label': 'حذف یادداشت: ' + text, text: '×', onclick: function () { removeEvent(k, i); } })]);
    }));
    if (noteDraft && doc.activeElement !== P.input) P.input.value = noteDraft;
    if (keepTyping && doc.activeElement !== P.input) { try { P.input.focus({ preventScroll: true }); } catch (_) { P.input.focus(); } }
  }

  function addEvent(k) {
    var input = doc.getElementById('cal-note'), text = input && input.value.trim();
    if (!text) { if (input) input.focus(); return; }
    pushEvent(k, text);
  }
  function addDeadline(d, n) {
    var end = J.addDays(d, n);
    if (pushEvent(keyOf(end), 'مهلت ' + fa(n) + ' روزه از ' + J.formatDate(d))) select(end);
  }
  function pushEvent(k, text) {
    (state.events[k] = state.events[k] || []).push(text.slice(0, 140));
    var saved = store('events', state.events);
    noteDraft = '';
    if (P) P.input.value = '';
    if (!saved) { (state.events[k]).pop(); if (!state.events[k].length) delete state.events[k]; }
    renderWheel(); fillDetail();
    return saved;
  }
  function removeEvent(k, i) {
    if (!state.events[k]) return;
    state.events[k].splice(i, 1);
    if (!state.events[k].length) delete state.events[k];
    store('events', state.events);
    renderWheel(); fillDetail();
  }

  // ── keyboard ──────────────────────────────────────────────────────────────
  function onKey(e) {
    var cell = doc.activeElement && doc.activeElement.closest && doc.activeElement.closest('.cal-cell[data-day]');
    if (!cell && !/^(Arrow|Home|End|Page)/.test(e.key)) return;
    var day = cell ? +cell.getAttribute('data-day') : (state.selected && state.selected.jy === state.jy && state.selected.jm === state.jm ? state.selected.jd : 1);
    var step = { ArrowLeft: 1, ArrowRight: -1, ArrowUp: -7, ArrowDown: 7 };
    if (step[e.key]) {
      e.preventDefault();
      var nd = J.addDays({ jy: state.jy, jm: state.jm, jd: day }, step[e.key]);
      select(nd);
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      roll(e.key === 'PageUp' ? -1 : 1, function () {
        var d = { jy: state.jy, jm: state.jm, jd: Math.min(day, J.monthLength(state.jy, state.jm)) };
        select(d, true);
      });
    } else if (e.key === 'Home') { e.preventDefault(); select({ jy: state.jy, jm: state.jm, jd: 1 }, true); }
    else if (e.key === 'End') { e.preventDefault(); select({ jy: state.jy, jm: state.jm, jd: J.monthLength(state.jy, state.jm) }, true); }
    else if (e.key === 'Enter' || e.key === ' ') { if (cell) { e.preventDefault(); if (cell.tagName === 'BUTTON') cell.click(); } }
  }

  // ── tilt (a few degrees, one transform per frame) ─────────────────────────
  var tilt = { x: 0, y: 0 }, aim = { x: 0, y: 0 }, raf = 0, live = false;
  function applyTilt() {
    if (!wheel) return;
    wheel.style.setProperty('--tilt-x', tilt.x.toFixed(2) + 'deg');
    wheel.style.setProperty('--tilt-y', tilt.y.toFixed(2) + 'deg');
  }
  function loop() {
    tilt.x += (aim.x - tilt.x) * 0.12;
    tilt.y += (aim.y - tilt.y) * 0.12;
    applyTilt();
    if (Math.abs(aim.x - tilt.x) > 0.02 || Math.abs(aim.y - tilt.y) > 0.02) raf = requestAnimationFrame(loop);
    else raf = 0;
  }
  function wake() { if (!raf && !state.reduced && live) raf = requestAnimationFrame(loop); }

  function wireStage() {
    // A press is not a swipe: the pointer is captured only after the finger or mouse really moves sideways,
    // so a tap on a day stays a tap and the day button receives its click.
    var swipe = null, justSwiped = false;

    stage.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;          // right/middle button is not a gesture
      if (e.target.closest('.cal-wing')) return;                      // the spines have their own click
      swipe = { x: e.clientX, y: e.clientY, id: e.pointerId, active: false,
        threshold: Math.max(36, stage.clientWidth * 0.12) };
    });

    stage.addEventListener('pointermove', function (e) {
      if (swipe) {
        var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
        if (!swipe.active) {
          if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) return;   // still a press or a vertical scroll
          swipe.active = true;
          stage.classList.add('dragging');
          try { stage.setPointerCapture(swipe.id); } catch (_) { /* optional */ }
        }
        wheel.style.setProperty('--drag', (dx * 0.9) + 'px');
        return;
      }
      if (state.reduced || e.pointerType === 'touch') return;          // a finger scrolls, it does not tilt
      var r = stage.getBoundingClientRect();
      aim.x = ((e.clientX - r.left) / r.width - 0.5) * -6;
      aim.y = ((e.clientY - r.top) / r.height - 0.5) * 5;
      wake();
    });

    stage.addEventListener('pointerleave', function () { aim.x = aim.y = 0; wake(); });

    function endSwipe(e) {
      if (!swipe) return;
      var s = swipe; swipe = null;
      stage.classList.remove('dragging');
      wheel.style.setProperty('--drag', '0px');
      if (!s.active) return;                                           // a tap: leave the click alone
      var dx = (e && typeof e.clientX === 'number' ? e.clientX : s.x) - s.x;
      justSwiped = true;
      setTimeout(function () { justSwiped = false; }, 0);              // the click that follows a swipe is ignored
      if (Math.abs(dx) > s.threshold) roll(dx > 0 ? -1 : 1);
    }
    stage.addEventListener('pointerup', endSwipe);
    stage.addEventListener('pointercancel', endSwipe);

    stage.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 0.6) return;
      e.preventDefault();
      var now = performance.now();
      if (stage._wheel && now - stage._wheel < 420) return;
      stage._wheel = now;
      roll(e.deltaX > 0 ? -1 : 1);
    }, { passive: false });

    stage.addEventListener('click', function (e) {
      if (window.__traceClick) console.log('STAGECLICK target=' + (e.target.className || e.target.tagName) + ' phase=' + e.eventPhase + ' swiped=' + justSwiped);
      if (justSwiped) { e.stopPropagation(); e.preventDefault(); return; }
      if (e.target.closest('.cal-wing.prev')) { roll(-1); return; }
      if (e.target.closest('.cal-wing.next')) { roll(1); }
    }, true);
  }

  function celebrate() {
    if (state.reduced) return;
    var r = stage.getBoundingClientRect();
    var c = el('canvas', { class: 'cal-spark', 'aria-hidden': 'true' });
    stage.append(c);
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    var ctx = c.getContext('2d'), colors = ['#f59e0b', '#2563eb', '#059669', '#dc2626'], parts = [];
    for (var i = 0; i < 60; i++) {
      var a = Math.random() * Math.PI * 2, v = 1.6 + Math.random() * 4;
      parts.push({ x: c.width / 2, y: c.height * 0.42, vx: Math.cos(a) * v * dpr, vy: Math.sin(a) * v * dpr, life: 1, s: (1.5 + Math.random() * 2) * dpr, c: colors[i % 4] });
    }
    if (!ctx) { c.remove(); return; }
    var t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, c.width, c.height);
      parts.forEach(function (p) { p.x += p.vx; p.y += p.vy; p.vy += 0.1 * dpr; p.life -= 0.015; });
      parts = parts.filter(function (p) { return p.life > 0; });
      parts.forEach(function (p) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.s, p.s); });
      if (parts.length && t - t0 < 1400) requestAnimationFrame(frame);
      else c.remove();
    })(t0);
  }

  // ── year strip ────────────────────────────────────────────────────────────
  function renderYear() {
    if (!yearBox) return;
    var today = J.today();
    yearBox.replaceChildren.apply(yearBox, J.MONTHS.map(function (name, i) {
      var jm = i + 1, len = J.monthLength(state.jy, jm), start = J.weekday(J.jalaliToJdn(state.jy, jm, 1));
      var mini = el('div', { class: 'cal-mini', 'aria-hidden': 'true' });
      for (var x = 0; x < start; x++) mini.append(el('i', { class: 'off' }));
      for (var day = 1; day <= len; day++) {
        var hol = J.isDayOff({ jy: state.jy, jm: jm, jd: day });
        var now = today.jy === state.jy && today.jm === jm && today.jd === day;
        mini.append(el('i', { class: (hol ? 'off-day ' : '') + (now ? 'today' : '') }));
      }
      return el('button', { type: 'button', class: 'cal-month-card' + (jm === state.jm ? ' active' : ''), role: 'listitem',
        'aria-current': jm === state.jm ? 'true' : null, 'aria-label': name + ' ' + fa(state.jy),
        onclick: function () { select({ jy: state.jy, jm: jm, jd: 1 }); } },
        [el('span', { class: 'cal-month-name', text: name }), mini]);
    }));
  }

  // ── date converter ────────────────────────────────────────────────────────
  function converter() {
    var out = el('div', { class: 'cal-conv-out', 'aria-live': 'polite' });
    var input = el('input', { id: 'cal-conv-in', type: 'text', inputmode: 'numeric', maxlength: '12', placeholder: '۱۴۰۵/۰۹/۳۰', autocomplete: 'off', 'aria-label': 'تاریخ برای تبدیل' });
    var kind = el('select', { id: 'cal-conv-kind', 'aria-label': 'مبدأ تاریخ' }, [
      el('option', { value: 'jalali', text: 'شمسی' }), el('option', { value: 'latin', text: 'میلادی' }), el('option', { value: 'hijri', text: 'قمری' })]);
    function numbers(raw) {
      var p = String(J.toEn(raw)).split(/[^0-9]+/).filter(Boolean).map(Number);
      return p.length === 3 ? p : null;
    }
    function run() {
      var raw = (input.value || '').trim(), d = null, from = kind.value;
      if (!raw) { out.replaceChildren(el('p', { class: 'cal-hint', text: 'تاریخ را مثل ۱۴۰۵/۰۹/۳۰ بنویسید؛ ارقام فارسی و لاتین هر دو پذیرفته است.' })); return; }
      if (from === 'jalali') d = J.parse(raw);
      else {
        var p = numbers(raw);
        if (p) d = from === 'latin' ? (p[0] >= 622 && p[0] <= 2200 ? J.gregorianToJalali(p[0], p[1], p[2]) : null) : J.jdnToJalali(J.hijriToJdn(p[0], p[1], p[2]));
      }
      input.classList.toggle('bad', !d);
      input.setAttribute('aria-invalid', d ? 'false' : 'true');
      if (!d) { out.replaceChildren(el('p', { class: 'cal-hint', text: 'تاریخ درست خوانده نشد یا چنین روزی در تقویم نیست.' })); return; }
      var g = J.gregorian(d), h = J.hijri(d), wd = J.weekday(J.jalaliToJdn(d.jy, d.jm, d.jd));
      fill(out,
        el('dl', { class: 'cal-convert' }, [
          el('dt', { text: 'شمسی' }), el('dd', { text: J.formatDate(d) + ' · ' + J.WEEK[wd] }),
          el('dt', { text: 'میلادی' }), el('dd', { text: g.gy + '/' + ('0' + g.gm).slice(-2) + '/' + ('0' + g.gd).slice(-2) + ' · ' + J.WEEK[(wd - 2 + 7) % 7] }),
          el('dt', { text: 'قمری' }), el('dd', { text: fa(h.hy) + '/' + fa(h.hm) + '/' + fa(h.hd) + ' · ' + J.HIJRI[h.hm - 1] })
        ]),
        el('div', { class: 'cal-weekdays' }, J.WEEK.map(function (name, i) {
          var delta = (i - wd + 7) % 7, target = J.addDays(d, delta);
          return el('button', { type: 'button', class: 'cal-wd', 'aria-label': (delta ? 'نزدیک‌ترین ' : 'همین ') + name + ': ' + J.formatDate(target), onclick: function () { input.value = J.formatDate(target); kind.value = 'jalali'; run(); } },
            [el('span', { text: name }), el('b', { text: fa(target.jd) }), el('em', { text: J.MONTHS[target.jm - 1] })]);
        })),
        el('button', { type: 'button', class: 'btn ghost cal-see', text: 'دیدن این روز در تقویم', onclick: function () { select(d); stage.scrollIntoView({ block: 'nearest' }); } })
      );
    }
    input.addEventListener('input', run);
    kind.addEventListener('change', run);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
    run();
    return el('section', { class: 'cal-conv', 'aria-labelledby': 'cal-conv-h' }, [
      el('h2', { id: 'cal-conv-h', text: 'تبدیل تاریخ' }),
      el('div', { class: 'cal-conv-form' }, [kind, input]),
      out,
      el('p', { class: 'cal-hint', text: 'روزهای هفته از تاریخ شمسی محاسبه می‌شوند. تاریخ قمری جدولی و تقریبی است.' })
    ]);
  }

  // ── mount ─────────────────────────────────────────────────────────────────
  function mount(root) {
    root.classList.add('cal-tab');
    state.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var saved = store('view') || {}, now = J.today();
    state.jy = saved.jy || now.jy;
    state.jm = saved.jm >= 1 && saved.jm <= 12 ? saved.jm : now.jm;
    state.selected = { jy: state.jy, jm: state.jm, jd: 1 };
    state.events = store('events') || {};

    var nav = el('div', { class: 'cal-head' }, [
      el('div', { class: 'cal-monthbar' }, [
        el('button', { type: 'button', class: 'cal-arrow', id: 'cal-prev', 'aria-label': 'ماه قبل', text: '›' }),
        el('h2', { class: 'cal-month-title', id: 'cal-month-title', 'aria-live': 'polite' }),
        el('button', { type: 'button', class: 'cal-arrow', id: 'cal-next', 'aria-label': 'ماه بعد', text: '‹' })
      ]),
      el('div', { class: 'cal-tools' }, [
        el('div', { class: 'cal-year-nav' }, [
          el('button', { type: 'button', class: 'cal-arrow', id: 'cal-year-prev', 'aria-label': 'سال قبل', text: '»' }),
          el('span', { id: 'cal-year-label' }),
          el('button', { type: 'button', class: 'cal-arrow', id: 'cal-year-next', 'aria-label': 'سال بعد', text: '«' })
        ]),
        el('button', { type: 'button', class: 'cal-today', id: 'cal-today', text: 'امروز' }),
        el('form', { class: 'cal-jump', onsubmit: function (e) { e.preventDefault(); jump(); } }, [
          el('label', { class: 'sr', for: 'cal-jump', text: 'رفتن به تاریخ شمسی' }),
          el('input', { id: 'cal-jump', type: 'text', inputmode: 'numeric', maxlength: '10', placeholder: '۱۴۰۵/۰۹/۳۰', autocomplete: 'off' }),
          el('button', { type: 'submit', class: 'cal-jump-go', text: 'برو' })
        ])
      ])
    ]);

    stage = el('div', { class: 'cal-stage', role: 'group', tabindex: '0', 'aria-label': 'تقویم ماه؛ با کلیدهای جهت بین روزها حرکت کنید' });
    stage.addEventListener('keydown', onKey);
    wheel = el('div', { class: 'cal-wheel' });
    stage.append(wheel);
    detail = el('aside', { class: 'cal-detail', 'aria-label': 'روز انتخاب‌شده' });
    yearBox = el('div', { class: 'cal-months', role: 'list', 'aria-label': 'ماه‌های سال' });

    root.replaceChildren(
      nav,
      el('div', { class: 'cal-layout' }, [
        el('div', { class: 'cal-main' }, [stage, converter(), yearBox]),
        detail
      ]),
      el('p', { class: 'fine cal-source', text: 'تبدیل تاریخ‌ها حسابی است و سال کبیسهٔ رسمی ایران را رعایت می‌کند. تاریخ قمری تقریبی است و با رؤیت هلال یک روز اختلاف دارد. تعطیلات قمری برای سال‌هایی می‌آید که تقویم رسمی‌شان منتشر شده باشد.' })
    );

    doc.getElementById('cal-prev').addEventListener('click', function () { roll(-1); });
    doc.getElementById('cal-next').addEventListener('click', function () { roll(1); });
    doc.getElementById('cal-today').addEventListener('click', function () { var t = J.today(); state.selected = t; state.jy = t.jy; state.jm = t.jm; store('view', { jy: t.jy, jm: t.jm }); renderWheel(); renderYear(); markHeader(); fillDetail(true); });
    doc.getElementById('cal-year-prev').addEventListener('click', function () { select({ jy: state.jy - 1, jm: state.jm, jd: 1 }); });
    doc.getElementById('cal-year-next').addEventListener('click', function () { select({ jy: state.jy + 1, jm: state.jm, jd: 1 }); });

    function jump() {
      var input = doc.getElementById('cal-jump'), parts = String(J.toEn(input.value || '')).trim().split('/').filter(function (x) { return x !== ''; });
      var ok = parts.length >= 1 && parts.length <= 3 && parts[0].length === 4 && parts.every(function (x) { return /^\d{1,4}$/.test(x); });
      input.classList.toggle('bad', !ok);
      input.setAttribute('aria-invalid', ok ? 'false' : 'true');
      if (!ok) return;
      var d = { jy: +parts[0], jm: parts[1] ? Math.min(12, Math.max(1, +parts[1])) : state.jm, jd: parts[2] ? Math.min(+parts[2], J.monthLength(+parts[0], Math.min(12, Math.max(1, +parts[1])))) : 1 };
      select(d);
    }
    var jumpInput = doc.getElementById('cal-jump');
    jumpInput.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); jump(); } });
    jumpInput.addEventListener('change', function () { if (jumpInput.value.trim()) jump(); });

    renderWheel(); renderYear(); markHeader(); fillDetail();
    wireStage();

    live = true;
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) { live = entries[0].isIntersecting; if (live) wake(); }, { threshold: 0.05 }).observe(stage);
    }
    doc.addEventListener('visibilitychange', function () { live = !doc.hidden; if (live) wake(); });
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      var onMotion = function (e) { state.reduced = e.matches; aim.x = aim.y = 0; tilt.x = tilt.y = 0; applyTilt(); };
      if (mq.addEventListener) mq.addEventListener('change', onMotion);
      else if (mq.addListener) mq.addListener(onMotion);
    }
  }

  window.CalendarTab = {
    mount: mount,
    setLunar: function (data) {
      var note = doc.querySelector('.cal-source');
      if (note && data && data.source) note.textContent = 'منبع تعطیلات و مناسبت‌های قمری: ' + data.source + '. ' + note.textContent;
      return J.setLunar(data);
    },
    refresh: function () {
      if (!wheel) return;
      applyHolidays();     // in place: no cell is replaced, so the keyboard and the note field stay put
      renderYear(); markHeader(); fillDetail();
    }
  };
})();
