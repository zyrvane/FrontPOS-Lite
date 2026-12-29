/* FrontPOS Lite — утилиты: форматирование, сумма прописью, DOM, модальные окна, уведомления */
(function () {
  'use strict';
  const U = {};

  // ---------- Числа и деньги ----------
  U.round = (n, d = 2) => { const f = Math.pow(10, d); return Math.round((+n || 0) * f + Number.EPSILON * f) / f; };
  U.q3 = (n) => U.round(n, 3);
  const groupFmt = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202F');
  /** 12500 -> "12 500", 12500.5 -> "12 500,50" */
  // Суммы в сумах — целые; копейки (тийины) показываются только по запросу
  U.money = (n, forceDec = false) => {
    n = forceDec ? U.round(n, 2) : Math.round(+n || 0);
    const neg = n < 0; n = Math.abs(n);
    const int = Math.floor(n); const dec = Math.round((n - int) * 100);
    let s = groupFmt(String(int));
    if (forceDec || dec) s += ',' + String(dec).padStart(2, '0');
    return (neg ? '−' : '') + s;
  };
  U.qty = (n) => {
    n = U.q3(n);
    const neg = n < 0; n = Math.abs(n);
    const [i, d] = String(n).split('.');
    return (neg ? '−' : '') + groupFmt(i) + (d ? ',' + d : '');
  };
  /** Разбор пользовательского ввода "12 500,5" -> 12500.5 */
  U.parse = (v) => {
    if (typeof v === 'number') return v;
    const s = String(v || '').replace(/[\s\u202F\u00A0]/g, '').replace(',', '.').replace(/[^\d.\-]/g, '');
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  };
  U.lineSum = (q, price) => Math.round((+q || 0) * (+price || 0));
  U.pct = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',') + '%';

  // ---------- Даты ----------
  const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  const DOW = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const pad = (n) => String(n).padStart(2, '0');
  U.d = (x) => (x instanceof Date ? x : new Date(x));
  U.date = (x) => { const d = U.d(x); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
  U.time = (x) => { const d = U.d(x); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  U.dateTime = (x) => U.date(x) + ' ' + U.time(x);
  U.dateLong = (x) => { const d = U.d(x); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()} г.`; };
  U.dateQuoted = (x) => { const d = U.d(x); return `«${pad(d.getDate())}» ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()} г.`; };
  U.monthName = (i) => MONTHS[i];
  U.monthShort = (i) => ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'][i];
  U.dow = (x) => DOW[U.d(x).getDay()];
  U.isoDay = (x) => { const d = U.d(x); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  U.monthKey = (x) => { const d = U.d(x); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  U.startOfDay = (x) => { const d = new Date(U.d(x)); d.setHours(0, 0, 0, 0); return d; };
  U.addDays = (x, n) => { const d = new Date(U.d(x)); d.setDate(d.getDate() + n); return d; };
  /** "2026-11-06" из <input type=date> -> ISO с текущим временем */
  U.fromInputDate = (s, keepTimeFrom) => {
    const [y, m, dd] = s.split('-').map(Number);
    const t = keepTimeFrom ? U.d(keepTimeFrom) : new Date();
    return new Date(y, m - 1, dd, t.getHours(), t.getMinutes(), t.getSeconds()).toISOString();
  };

  U.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  U.norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
  U.plural = (n, one, few, many) => {
    n = Math.abs(n) % 100; const n1 = n % 10;
    if (n > 10 && n < 20) return many;
    if (n1 > 1 && n1 < 5) return few;
    if (n1 === 1) return one;
    return many;
  };

  // ---------- Сумма прописью (рус.) ----------
  const ONES_M = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
  const ONES_F = ['', 'одна', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
  const TEENS = ['десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
  const TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
  const HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];
  const SCALES = [
    null,
    { f: true, forms: ['тысяча', 'тысячи', 'тысяч'] },
    { f: false, forms: ['миллион', 'миллиона', 'миллионов'] },
    { f: false, forms: ['миллиард', 'миллиарда', 'миллиардов'] },
    { f: false, forms: ['триллион', 'триллиона', 'триллионов'] }
  ];
  function triad(n, fem) {
    const out = []; const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), o = n % 10;
    if (h) out.push(HUNDREDS[h]);
    if (t === 1) out.push(TEENS[o]);
    else { if (t) out.push(TENS[t]); if (o) out.push((fem ? ONES_F : ONES_M)[o]); }
    return out.join(' ');
  }
  U.intToWords = (n) => {
    n = Math.floor(Math.abs(n));
    if (n === 0) return 'ноль';
    const parts = []; let i = 0;
    while (n > 0) {
      const tr = n % 1000;
      if (tr) {
        const sc = SCALES[i];
        let w = triad(tr, sc ? sc.f : false);
        if (sc) w += ' ' + U.plural(tr, ...sc.forms);
        parts.unshift(w);
      }
      n = Math.floor(n / 1000); i++;
    }
    return parts.join(' ');
  };
  /** "Сто двадцать три тысячи четыреста пятьдесят сум 00 тийин" */
  U.moneyWords = (amount) => {
    amount = U.round(amount, 2);
    const int = Math.floor(Math.abs(amount)); const dec = Math.round((Math.abs(amount) - int) * 100);
    const w = U.intToWords(int);
    return w.charAt(0).toUpperCase() + w.slice(1) + ' сум ' + String(dec).padStart(2, '0') + ' тийин';
  };

  // ---------- EAN-13 ----------
  U.ean13Check = (d12) => {
    let s = 0;
    for (let i = 0; i < 12; i++) s += (+d12[i]) * (i % 2 ? 3 : 1);
    return (10 - (s % 10)) % 10;
  };

  // ---------- DOM ----------
  U.$ = (sel, root = document) => root.querySelector(sel);
  U.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  U.h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  /** Заменяет элемент чистой копией — снимает все накопленные обработчики */
  U.fresh = (el) => { if (!el || !el.parentNode) return el; const c = el.cloneNode(true); el.parentNode.replaceChild(c, el); return c; };
  U.on = (root, ev, sel, fn) => root.addEventListener(ev, (e) => {
    const t = e.target.closest(sel);
    if (t && root.contains(t)) fn(e, t);
  });

  // ---------- Уведомления ----------
  U.toast = (msg, kind = 'ok', ms = 3200) => {
    let box = U.$('.toasts');
    if (!box) { box = U.h('<div class="toasts" role="status" aria-live="polite"></div>'); document.body.appendChild(box); }
    while (box.children.length >= 3) box.firstElementChild.remove();
    const ic = { ok: 'circle-check', err: 'triangle-alert', warn: 'triangle-alert', info: 'info' }[kind] || 'info';
    const el = U.h(`<div class="toast ${kind}"><span class="t-ic">${icon(ic)}</span><div class="t-msg">${msg}</div><span class="t-bar" style="animation-duration:${ms}ms"></span></div>`);
    box.appendChild(el);
    const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 240); };
    el.addEventListener('click', kill);
    setTimeout(kill, ms);
  };

  // ---------- Модальные окна ----------
  const stack = [];
  const modalHooks = new Set();
  U.modalOpen = () => stack.length > 0;
  U.onModalChange = (fn) => { modalHooks.add(fn); return () => modalHooks.delete(fn); };
  const fireModal = () => modalHooks.forEach(f => { try { f(stack.length); } catch (e) { /* */ } });
  /**
   * U.modal({title, body (html|Element), size, foot (html), onMount(el, close), onClose})
   * Возвращает {el, close}
   */
  U.modal = (o) => {
    const ov = U.h(`<div class="overlay"><div class="modal ${o.size || ''}" role="dialog" aria-modal="true">
      <div class="modal-head"><h2>${o.title || ''}</h2><button class="x" data-x aria-label="Закрыть">${icon('x')}</button></div>
      <div class="modal-body"></div>${o.foot != null ? `<div class="modal-foot">${o.foot}</div>` : ''}</div></div>`);
    const body = U.$('.modal-body', ov);
    if (typeof o.body === 'string') body.innerHTML = o.body; else if (o.body) body.appendChild(o.body);
    const prevFocus = document.activeElement;
    let closed = false;
    const close = (result) => {
      if (closed) return; closed = true;
      stack.splice(stack.indexOf(api), 1);
      ov.classList.add('closing');
      setTimeout(() => ov.remove(), 170);
      fireModal();
      document.removeEventListener('keydown', onKey, true);
      if (o.onClose) o.onClose(result);
      if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus();
    };
    const onKey = (e) => {
      if (stack[stack.length - 1] !== api) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      if (o.onKey) o.onKey(e);
    };
    const api = { el: ov, close };
    stack.push(api);
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('mousedown', (e) => { if (e.target === ov && !o.sticky) close(); });
    U.$('[data-x]', ov).addEventListener('click', () => close());
    document.body.appendChild(ov);
    fireModal();
    if (o.onMount) o.onMount(ov, close);
    const af = U.$('[autofocus]', ov) || U.$('input:not([type=checkbox]):not([readonly]), select, textarea', body);
    if (af) setTimeout(() => { af.focus(); if (af.select) af.select(); }, 20);
    return api;
  };

  U.confirm = (title, text, okLabel = 'Подтвердить', danger = false) => new Promise((res) => {
    let result = false;
    U.modal({
      title, size: 'narrow',
      body: `<p style="margin:0;color:var(--ink-2)">${text}</p>`,
      foot: `<button class="btn" data-no>Отмена</button><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-ok autofocus>${okLabel}</button>`,
      onMount: (el, close) => {
        U.$('[data-no]', el).onclick = () => close();
        U.$('[data-ok]', el).onclick = () => { result = true; close(); };
        setTimeout(() => U.$('[data-ok]', el).focus(), 30);
      },
      onClose: () => res(result)
    });
  });

  /** Ввод числа (количество, скидка и т.п.) */
  U.prompt = (title, opts = {}) => new Promise((res) => {
    let result = null;
    U.modal({
      title, size: 'narrow',
      body: `<div class="field">${opts.label ? `<label>${opts.label}</label>` : ''}
        <div class="input-group"><input class="input big-input" id="pv" value="${U.esc(opts.value ?? '')}" inputmode="decimal" autocomplete="off">
        ${opts.suffix ? `<span class="suffix">${opts.suffix}</span>` : ''}</div>
        ${opts.hint ? `<div class="hint">${opts.hint}</div>` : ''}</div>`,
      foot: `<button class="btn" data-no>Отмена</button><button class="btn primary" data-ok>${opts.ok || 'Готово'}</button>`,
      onMount: (el, close) => {
        const inp = U.$('#pv', el);
        if (opts.suffix) inp.style.paddingRight = '64px';
        const done = () => { result = opts.text ? inp.value : U.parse(inp.value); close(); };
        U.$('[data-ok]', el).onclick = done;
        U.$('[data-no]', el).onclick = () => close();
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
      },
      onClose: () => res(result)
    });
  });

  /** Выпадающее меню у кнопки: items [{icon,label,run,danger}] */
  U.menu = (anchor, items) => {
    const old = U.$('.dropdown'); if (old) old.remove();
    const r = anchor.getBoundingClientRect();
    const m = U.h(`<div class="dropdown" role="menu">${items.map((it, i) => `<button class="dd-item ${it.danger ? 'danger' : ''}" data-i="${i}" role="menuitem">${it.icon ? icon(it.icon) : ''}<span>${it.label}</span></button>`).join('')}</div>`);
    document.body.appendChild(m);
    const w = m.offsetWidth;
    m.style.top = (r.bottom + 6) + 'px';
    m.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
    const off = (e) => { if (!m.contains(e.target)) kill(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); kill(); } };
    const kill = () => { m.remove(); document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', key, true); };
    setTimeout(() => { document.addEventListener('mousedown', off, true); document.addEventListener('keydown', key, true); });
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { kill(); items[+b.dataset.i].run(); } });
    const f = U.$('button', m); if (f) f.focus();
  };

  // ---------- CSV ----------
  U.csvParse = (text) => {
    text = text.replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const sep = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = []; let cur = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === sep) { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); rows.push(row); row = []; cur = '';
      } else cur += c;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim() !== ''));
  };
  U.csvBuild = (rows) => '\uFEFF' + rows.map(r => r.map(v => {
    const s = String(v == null ? '' : v);
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(';')).join('\r\n');

  window.U = U;
})();
