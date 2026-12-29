/* FrontPOS Lite — экран кассы */
(function () {
  'use strict';
  const { esc, money, qty, $, $$, round, q3 } = U;

  const state = { cart: { lines: [], discount: null }, sel: -1, cat: '', query: '', lastSale: null };
  let root = null;

  const subtotal = () => state.cart.lines.reduce((a, l) => a + U.lineSum(l.qty, l.price), 0);
  const discount = () => S.cartDiscount(state.cart, subtotal());
  const total = () => round(subtotal() - discount());

  function filtered() {
    let list = state.query ? S.search(state.query, 120) : S.products();
    if (state.cat) list = list.filter(p => p.categoryId === state.cat);
    if (!state.query) list = list.slice().sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    return list.slice(0, 160);
  }

  function renderShell(el) {
    el.innerHTML = `<div class="pos">
      <section class="pos-left">
        <div class="pos-search">${icon('search')}
          <input class="input" id="pos-q" placeholder="Сканируйте штрихкод или ищите по названию" autocomplete="off" spellcheck="false" aria-label="Поиск товара">
          <button class="search-clear" id="pos-x" title="Очистить поиск (Esc)" hidden>${icon('x')}</button>
          <div class="scan-hint">${icon('scan-barcode')}<span class="kbd">F2</span></div>
        </div>
        <div class="chips" id="pos-chips"></div>
        <div class="tiles" id="pos-tiles"></div>
      </section>
      <section class="receipt-col"><div class="receipt" aria-label="Текущий чек">
        <div class="receipt-head"><span class="t">Чек</span><span class="n" id="pos-no"></span><span class="grow"></span>
          <button class="btn sm ghost icon" id="pos-reprint" title="Напечатать последний чек">${icon('printer')}</button>
          <button class="btn sm ghost icon" id="pos-clear" title="Очистить чек (F8)">${icon('trash-2')}</button></div>
        <div class="lines" id="pos-lines"></div>
        <div class="receipt-foot">
          <div id="pos-totals"></div>
          <div class="receipt-actions">
            <button class="btn" id="pos-disc">${icon('percent')}Скидка <span class="kbd">F6</span></button>
            <button class="btn" id="pos-hold">${icon('pause')}Отложить <span class="kbd">F7</span></button>
            <button class="btn" id="pos-held">${icon('clock')}<span id="pos-held-n">Отложенные</span></button>
          </div>
          <button class="btn pay pay-btn" id="pos-pay"><span>Оплатить</span><span class="kbd">F9</span></button>
          <div class="hotkeys"><span><b class="kbd">F4</b>количество</span><span><b class="kbd">↑↓</b>выбор строки</span><span><b class="kbd">+ −</b>изменить</span><span><b class="kbd">Del</b>удалить</span><span><b class="kbd">3*код</b>умножить</span></div>
        </div>
      </div></section></div>`;

    const q = $('#pos-q', el);
    q.addEventListener('input', () => { state.query = q.value.trim().replace(/^\d+([.,]\d+)?\*/, ''); syncClear(); renderTiles(); });
    $('#pos-x', el).onclick = () => { resetSearch(); focusSearch(); };
    q.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submitSearch(); }
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !q.value) { e.preventDefault(); moveSel(e.key === 'ArrowDown' ? 1 : -1); }
      else if (!q.value && (e.key === '+' || e.key === '-')) { e.preventDefault(); bump(e.key === '+' ? 1 : -1); }
      else if (!q.value && e.key === 'Delete') { e.preventDefault(); removeLine(state.sel); }
      else if (e.key === 'Escape' && q.value) { e.stopPropagation(); resetSearch(); }
    });
    U.on(el, 'click', '.chip', (e, t) => { state.cat = t.dataset.cat; renderChips(); renderTiles(); });
    U.on(el, 'click', '.tile', (e, t) => {
      const p = S.product(t.dataset.id); if (!p) return;
      if (window.M && M.fly) M.fly(t, $('#pos-lines', el));
      addProduct(p);
      if (state.query) resetSearch();
    });
    U.on(el, 'click', '.line', (e, t) => {
      const i = +t.dataset.i;
      if (e.target.closest('[data-plus]')) bump(1, i);
      else if (e.target.closest('[data-minus]')) bump(-1, i);
      else if (e.target.closest('[data-rm]')) removeLine(i);
      else if (e.target.closest('.q')) { state.sel = i; editQty(); }
      else { state.sel = i; renderLines(); }
    });
    $('#pos-pay', el).onclick = pay;
    $('#pos-disc', el).onclick = editDiscount;
    $('#pos-hold', el).onclick = hold;
    $('#pos-held', el).onclick = showHeld;
    $('#pos-clear', el).onclick = clearCart;
    $('#pos-reprint', el).onclick = () => { const s = state.lastSale; if (s) P.preview(P.receipt(s), `Чек № ${s.no}`, { receipt: true, escpos: () => E.receipt(s) }); };
  }

  function syncClear() { const x = root && $('#pos-x', root); if (x) x.hidden = !$('#pos-q', root).value; }
  function resetSearch() {
    const q = root && $('#pos-q', root); if (!q) return;
    q.value = ''; state.query = ''; syncClear(); renderTiles();
  }

  function renderChips() {
    const cats = S.core.categories;
    $('#pos-chips', root).innerHTML = `<button class="chip ${!state.cat ? 'on' : ''}" data-cat="">Все товары</button>` +
      cats.map(c => `<button class="chip ${state.cat === c.id ? 'on' : ''}" data-cat="${c.id}"><span class="sw" style="background:${c.color}"></span>${esc(c.name)}</button>`).join('');
  }

  function renderTiles() {
    const list = filtered();
    const box = $('#pos-tiles', root);
    if (!S.products().length) {
      box.innerHTML = `<div class="empty" style="grid-column:1/-1">${icon('package')}<h4>Товаров пока нет</h4><p>Добавьте товары в каталог или оформите приходную накладную — они сразу появятся здесь.</p>
        <button class="btn primary" data-nav="products">${icon('plus')}Перейти к товарам</button></div>`;
      return;
    }
    if (!list.length) { box.innerHTML = `<div class="empty" style="grid-column:1/-1">${icon('search')}<h4>Ничего не найдено</h4><p>Проверьте название или отсканируйте штрихкод ещё раз.</p></div>`; return; }
    box.innerHTML = list.map(p => {
      const c = S.category(p.categoryId);
      const cls = p.stock <= 0 ? 'out' : (p.minStock && p.stock <= p.minStock ? 'low' : '');
      return `<button class="tile" data-id="${p.id}" style="--cat:${c ? c.color : 'transparent'}">
        <span class="name">${esc(p.name)}</span>
        <span class="foot"><span class="price num">${money(p.price)}</span><span class="stock ${cls}">${qty(p.stock)} ${esc(p.unit)}</span></span></button>`;
    }).join('');
  }

  function renderLines() {
    const box = $('#pos-lines', root);
    const L = state.cart.lines;
    $('#pos-no', root).textContent = `№ ${S.core.counters.sale + 1}`;
    if (!L.length) {
      box.innerHTML = `<div class="lines-empty">${icon('scan-barcode')}<b>Чек пуст</b><span>Отсканируйте товар или выберите его слева</span></div>`;
    } else {
      if (state.sel >= L.length) state.sel = L.length - 1;
      box.innerHTML = L.map((l, i) => {
        const p = S.product(l.productId) || { name: '?', unit: '' };
        return `<div class="line ${i === state.sel ? 'sel' : ''}" data-i="${i}">
          <div class="nm">${esc(p.name)}</div><div class="sum num">${money(U.lineSum(l.qty, l.price))}</div>
          <div class="meta"><span class="num">${money(l.price)} за ${esc(p.unit)}</span></div>
          <div class="ctrl"><span class="qty-step"><button data-minus aria-label="Меньше">${icon('minus')}</button><span class="q num">${qty(l.qty)}</span><button data-plus aria-label="Больше">${icon('plus')}</button></span>
          <button class="rm" data-rm title="Удалить строку">${icon('x')}</button></div></div>`;
      }).join('');
      const s = $('.line.sel', box); if (s) s.scrollIntoView({ block: 'nearest' });
    }
    const sub = subtotal(), d = discount();
    const items = L.length;
    $('#pos-totals', root).innerHTML = `
      <div class="tot-row"><span>${items} ${U.plural(items, 'позиция', 'позиции', 'позиций')}</span><b class="num">${money(sub)}</b></div>
      ${d ? `<div class="tot-row disc"><span>Скидка${state.cart.discount.type === 'pct' ? ' ' + U.pct(state.cart.discount.value) : ''}</span><b class="num">−${money(d)}</b></div>` : ''}
      <div class="grand"><span class="lbl">К оплате</span><span class="val num">${money(total())}<small>сум</small></span></div>`;
    $('#pos-pay', root).disabled = !L.length;
    $('#pos-reprint', root).disabled = !state.lastSale;
    const n = S.core.held.length;
    $('#pos-held-n', root).textContent = n ? `Отложено: ${n}` : 'Отложенные';
    $('#pos-held', root).disabled = !n;
  }

  // ---------- Действия ----------
  async function addProduct(p, q) {
    if (q == null && S.isFractional(p)) {
      q = await U.prompt(p.name, { label: `Количество, ${p.unit}`, suffix: p.unit, hint: `Цена ${money(p.price)} сум за ${p.unit}` });
      if (!q || q <= 0) return focusSearch();
    }
    q = q || 1;
    if (!S.settings().allowNegative) {
      const inCart = state.cart.lines.filter(l => l.productId === p.id).reduce((a, l) => a + l.qty, 0);
      if (q3(p.stock - inCart - q) < 0) { U.toast(`Недостаточно остатка: «${esc(p.name)}»`, 'warn'); return; }
    }
    const i = state.cart.lines.findIndex(l => l.productId === p.id && l.price === p.price);
    if (i >= 0) { state.cart.lines[i].qty = q3(state.cart.lines[i].qty + q); state.sel = i; }
    else { state.cart.lines.push({ productId: p.id, qty: q3(q), price: p.price }); state.sel = state.cart.lines.length - 1; }
    if (p.price <= 0) U.toast(`У товара «${esc(p.name)}» не указана цена`, 'warn');
    renderLines();
    focusSearch();
  }

  async function submitSearch() {
    const inp = $('#pos-q', root);
    let raw = inp.value.trim(); if (!raw) return;
    let mult = null;
    const m = /^(\d+(?:[.,]\d+)?)\*(.*)$/.exec(raw);
    if (m) { mult = U.parse(m[1]); raw = m[2].trim(); if (!raw) return; }
    const exact = S.byBarcode(raw);
    const clear = () => resetSearch();
    if (exact) { clear(); return addProduct(exact, mult); }
    const list = filtered();
    if (list.length === 1) { clear(); return addProduct(list[0], mult); }
    if (/^\d{6,14}$/.test(raw)) {
      clear();
      if (await U.confirm('Товар не найден', `Штрихкод <b>${esc(raw)}</b> отсутствует в каталоге. Создать новый товар с этим штрихкодом?`, 'Создать товар')) {
        const p = await C.productForm(null, { barcode: raw });
        if (p) addProduct(p, mult);
      }
      focusSearch();
    }
  }

  function moveSel(d) {
    const n = state.cart.lines.length; if (!n) return;
    state.sel = Math.max(0, Math.min(n - 1, (state.sel < 0 ? n : state.sel) + d));
    renderLines();
  }
  function bump(d, i = state.sel) {
    const l = state.cart.lines[i]; if (!l) return;
    const p = S.product(l.productId);
    const step = S.isFractional(p) ? 0.1 : 1;
    l.qty = q3(l.qty + d * step);
    state.sel = i;
    if (l.qty <= 0) return removeLine(i);
    renderLines();
  }
  function removeLine(i) {
    if (i < 0 || !state.cart.lines[i]) return;
    state.cart.lines.splice(i, 1);
    state.sel = Math.min(i, state.cart.lines.length - 1);
    renderLines(); focusSearch();
  }
  async function editQty() {
    const l = state.cart.lines[state.sel]; if (!l) return;
    const p = S.product(l.productId);
    const v = await U.prompt(p.name, { label: `Количество, ${p.unit}`, value: qty(l.qty).replace(/\u202F/g, ''), suffix: p.unit });
    if (v == null) return focusSearch();
    if (v <= 0) removeLine(state.sel); else { l.qty = q3(v); renderLines(); }
    focusSearch();
  }
  function editDiscount() {
    if (!state.cart.lines.length) return;
    const cur = state.cart.discount || { type: 'pct', value: 0 };
    let type = cur.type;
    U.modal({
      title: 'Скидка на чек', size: 'narrow',
      body: `<div class="stack"><div class="seg" id="dt"><button data-t="pct" class="${type === 'pct' ? 'on' : ''}">Процент</button><button data-t="sum" class="${type === 'sum' ? 'on' : ''}">Сумма</button></div>
        <div class="input-group"><input class="input big-input" id="dv" value="${cur.value || ''}" inputmode="decimal" style="padding-right:60px" autocomplete="off"><span class="suffix" id="ds">${type === 'pct' ? '%' : 'сум'}</span></div>
        <div class="row wrap" id="dq">${[3, 5, 10, 15, 20].map(v => `<button class="btn sm" data-v="${v}">${v}%</button>`).join('')}</div>
        <div class="muted" id="dp"></div></div>`,
      foot: `<button class="btn" data-clear>Убрать скидку</button><span class="grow"></span><button class="btn primary" data-ok>Применить</button>`,
      onMount: (el, close) => {
        const inp = $('#dv', el);
        const prev = () => {
          const d = S.cartDiscount({ discount: { type, value: U.parse(inp.value) } }, subtotal());
          $('#dp', el).innerHTML = `Скидка <b class="num">${money(d)}</b> сум, к оплате <b class="num">${money(subtotal() - d)}</b> сум`;
        };
        U.on(el, 'click', '[data-t]', (e, t) => { type = t.dataset.t; $$('#dt button', el).forEach(b => b.classList.toggle('on', b === t)); $('#ds', el).textContent = type === 'pct' ? '%' : 'сум'; $('#dq', el).style.display = type === 'pct' ? '' : 'none'; prev(); inp.focus(); });
        U.on(el, 'click', '[data-v]', (e, t) => { inp.value = t.dataset.v; prev(); });
        inp.addEventListener('input', prev); prev();
        $('#dq', el).style.display = type === 'pct' ? '' : 'none';
        const ok = () => { const v = U.parse(inp.value); state.cart.discount = v > 0 ? { type, value: type === 'pct' ? Math.min(100, v) : v } : null; close(); renderLines(); };
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
        $('[data-ok]', el).onclick = ok;
        $('[data-clear]', el).onclick = () => { state.cart.discount = null; close(); renderLines(); };
      },
      onClose: focusSearch
    });
  }
  async function hold() {
    if (!state.cart.lines.length) return;
    S.hold(state.cart, '');
    state.cart = { lines: [], discount: null }; state.sel = -1;
    renderLines(); U.toast('Чек отложен'); focusSearch();
  }
  function showHeld() {
    if (!S.core.held.length) return;
    U.modal({
      title: 'Отложенные чеки',
      body: `<div class="stack" style="gap:8px">${S.core.held.map(hd => {
        const sum = hd.cart.lines.reduce((a, l) => a + l.qty * l.price, 0) - S.cartDiscount(hd.cart, hd.cart.lines.reduce((a, l) => a + l.qty * l.price, 0));
        const names = hd.cart.lines.slice(0, 3).map(l => (S.product(l.productId) || {}).name).filter(Boolean).join(', ');
        return `<div class="panel" style="padding:12px 14px;display:flex;gap:12px;align-items:center">
          <div style="flex:1;min-width:0"><div class="cell-title">${U.time(hd.at)} — ${hd.cart.lines.length} ${U.plural(hd.cart.lines.length, 'позиция', 'позиции', 'позиций')}</div>
          <div class="cell-sub" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(names)}</div></div>
          <b class="num">${money(sum)}</b>
          <button class="btn sm primary" data-take="${hd.id}">${icon('play')}Вернуть</button>
          <button class="btn sm icon danger" data-drop="${hd.id}" title="Удалить">${icon('trash-2')}</button></div>`;
      }).join('')}</div>`,
      onMount: (el, close) => {
        U.on(el, 'click', '[data-take]', (e, t) => {
          if (state.cart.lines.length) S.hold(state.cart, '');
          state.cart = S.unhold(t.dataset.take); state.sel = state.cart.lines.length - 1; close(); renderLines();
        });
        U.on(el, 'click', '[data-drop]', (e, t) => { S.unhold(t.dataset.drop); close(); renderLines(); if (S.core.held.length) showHeld(); });
      },
      onClose: focusSearch
    });
  }
  async function clearCart() {
    if (!state.cart.lines.length) return;
    if (await U.confirm('Очистить чек?', 'Все позиции текущего чека будут удалены.', 'Очистить', true)) {
      state.cart = { lines: [], discount: null }; state.sel = -1; renderLines();
    }
    focusSearch();
  }

  // ---------- Оплата ----------
  function suggestions(t) {
    const out = new Set([t]);
    [1000, 5000, 10000, 50000, 100000, 200000].forEach(step => { const v = Math.ceil(t / step) * step; if (v > t) out.add(v); });
    [50000, 100000, 200000, 500000].forEach(v => { if (v > t) out.add(v); });
    return Array.from(out).sort((a, b) => a - b).slice(0, 8);
  }

  function pay() {
    if (!state.cart.lines.length) return;
    const due = total();
    let method = 'cash';
    let printIt = !!S.settings().autoPrint;
    U.modal({
      title: 'Оплата', size: 'wide', sticky: true,
      body: `<div class="pay-due"><div class="lbl">К оплате</div><div class="val num">${money(due)} <small>сум</small></div></div>
        <div class="methods">
          <button class="method on" data-m="cash">${icon('banknote')}Наличные <span class="kbd">F1</span></button>
          <button class="method" data-m="card">${icon('credit-card')}Карта <span class="kbd">F2</span></button>
          <button class="method" data-m="mixed">${icon('wallet')}Смешанная <span class="kbd">F3</span></button>
        </div>
        <div id="pm-body"></div>
        <label class="check" style="margin-top:18px"><input type="checkbox" id="pm-print" ${printIt ? 'checked' : ''}>Напечатать чек</label>`,
      foot: `<button class="btn lg" data-no>Отмена</button><button class="btn lg pay" data-ok style="min-width:240px">${icon('check')}Провести оплату <span class="kbd">Enter</span></button>`,
      onMount: (el, close) => {
        const body = $('#pm-body', el);
        const okBtn = $('[data-ok]', el);
        const state2 = { given: '', card: '' };
        const calc = () => {
          if (method === 'card') return { ok: true, change: 0 };
          const given = U.parse(state2.given);
          if (method === 'cash') {
            if (!state2.given) return { ok: true, change: 0, exact: true };
            return { ok: given >= due, change: round(given - due) };
          }
          const card = Math.min(U.parse(state2.card), due); const need = round(due - card);
          if (!state2.given && need === 0) return { ok: true, change: 0 };
          return { ok: given >= need, change: round(given - need), need };
        };
        const refresh = () => {
          const r = calc();
          const cb = $('.change-box', body);
          if (cb) {
            cb.className = 'change-box ' + (r.ok ? (r.change > 0 ? 'ok' : '') : 'short');
            $('.lbl', cb).textContent = r.ok ? 'Сдача' : 'Не хватает';
            $('.val', cb).textContent = money(Math.abs(r.change));
          }
          const needEl = $('#pm-need', body); if (needEl && r.need != null) needEl.textContent = money(r.need);
          okBtn.disabled = !r.ok;
        };
        const draw = () => {
          $$('.method', el).forEach(b => b.classList.toggle('on', b.dataset.m === method));
          if (method === 'cash') {
            body.innerHTML = `<div class="field"><label for="pm-given">Получено от покупателя</label>
              <input class="input big-input num" id="pm-given" inputmode="decimal" placeholder="${money(due)}" autocomplete="off" value="${state2.given}"></div>
              <div class="bills">${suggestions(due).map((v, i) => `<button class="btn" data-bill="${v}">${i === 0 ? 'Без сдачи' : money(v)}</button>`).join('')}</div>
              <div class="change-box"><span class="lbl">Сдача</span><span class="val num">0</span></div>`;
          } else if (method === 'card') {
            body.innerHTML = `<div class="change-box"><span class="lbl">Оплата картой на терминале</span><span class="val num">${money(due)}</span></div>
              <p class="muted" style="margin:10px 0 0">Проведите оплату на банковском терминале и подтвердите, когда платёж пройдёт.</p>`;
          } else {
            body.innerHTML = `<div class="grid-2"><div class="field"><label for="pm-card">Картой</label><input class="input big-input num" id="pm-card" inputmode="decimal" autocomplete="off" value="${state2.card}"></div>
              <div class="field"><label for="pm-given">Наличными получено <span class="faint">(нужно <span id="pm-need" class="num">${money(due)}</span>)</span></label><input class="input big-input num" id="pm-given" inputmode="decimal" autocomplete="off" value="${state2.given}"></div></div>
              <div class="change-box"><span class="lbl">Сдача</span><span class="val num">0</span></div>`;
          }
          const g = $('#pm-given', body), c = $('#pm-card', body);
          if (g) g.addEventListener('input', () => { state2.given = g.value; refresh(); });
          if (c) c.addEventListener('input', () => { state2.card = c.value; refresh(); });
          [g, c].forEach(i => i && i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); confirmPay(); } }));
          refresh();
          setTimeout(() => { const f = c || g; if (f) f.focus(); else okBtn.focus(); }, 20);
        };
        U.on(el, 'click', '[data-m]', (e, t) => { method = t.dataset.m; draw(); });
        U.on(body, 'click', '[data-bill]', (e, t) => { state2.given = String(t.dataset.bill); const g = $('#pm-given', body); g.value = money(+t.dataset.bill); refresh(); okBtn.focus(); });
        $('#pm-print', el).addEventListener('change', (e) => { printIt = e.target.checked; });
        $('[data-no]', el).onclick = () => close();
        const confirmPay = () => {
          const r = calc(); if (!r.ok) return U.toast('Внесённой суммы недостаточно', 'warn');
          let payObj;
          if (method === 'card') payObj = { method: 'card' };
          else if (method === 'cash') payObj = { method: 'cash', cash: state2.given ? U.parse(state2.given) : due };
          else payObj = { method: 'mixed', card: U.parse(state2.card), cash: state2.given ? U.parse(state2.given) : round(due - Math.min(U.parse(state2.card), due)) };
          try {
            const sale = S.commitSale(state.cart, payObj);
            state.lastSale = sale;
            state.cart = { lines: [], discount: null }; state.sel = -1;
            renderLines(); renderTiles();
            if (printIt) P.print(P.receipt(sale), { receipt: true, escpos: () => E.receipt(sale) });
            App.refreshShift();
            success(el, sale, close);
          } catch (e) { U.toast(e.message, 'err'); }
        };
        okBtn.onclick = confirmPay;
        el.addEventListener('keydown', (e) => {
          if (el.classList.contains('paid')) return;
          if (e.key === 'F1') { e.preventDefault(); method = 'cash'; draw(); }
          else if (e.key === 'F2') { e.preventDefault(); method = 'card'; draw(); }
          else if (e.key === 'F3') { e.preventDefault(); method = 'mixed'; draw(); }
        });
        draw();
      },
      onClose: focusSearch
    });
  }

  /** Экран «Оплачено» внутри окна оплаты */
  function success(el, sale, close) {
    el.classList.add('paid');
    const m = $('.modal', el);
    m.innerHTML = `<div class="pay-success">
      <svg class="pay-check" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg>
      <div class="ps-title">Оплачено</div>
      <div class="ps-sub">Чек № ${sale.no} · ${money(sale.total)} сум · ${sale.pay.method === 'card' ? 'картой' : sale.pay.method === 'mixed' ? 'смешанная оплата' : 'наличными'}</div>
      ${sale.pay.change ? `<div class="ps-change"><span>Сдача</span><b class="num">${money(sale.pay.change)} <small>сум</small></b></div>` : ''}
      <button class="btn primary lg" data-done>Новый чек <span class="kbd">Enter</span></button></div>`;
    let done = false;
    const fin = () => { if (done) return; done = true; document.removeEventListener('keydown', onK, true); close(); };
    const onK = (e) => { if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fin(); } };
    document.addEventListener('keydown', onK, true);
    $('[data-done]', m).onclick = fin;
    setTimeout(() => $('[data-done]', m) && $('[data-done]', m).focus(), 30);
    setTimeout(fin, sale.pay.change ? 6000 : 2600);
  }

  function focusSearch() { const q = root && $('#pos-q', root); if (q && !U.modalOpen()) q.focus(); }

  window.V = window.V || {};
  V.pos = {
    title: 'Касса',
    mount(el) { root = el; state.query = ''; renderShell(el); renderChips(); renderTiles(); renderLines(); setTimeout(focusSearch, 30); },
    unmount() { root = null; },
    refresh() { if (!root) return; renderChips(); renderTiles(); renderLines(); },
    onKey(e) {
      if (U.modalOpen()) return;
      const k = e.key;
      if (k === 'F2') { e.preventDefault(); focusSearch(); }
      else if (k === 'F4') { e.preventDefault(); editQty(); }
      else if (k === 'F6') { e.preventDefault(); editDiscount(); }
      else if (k === 'F7') { e.preventDefault(); hold(); }
      else if (k === 'F8') { e.preventDefault(); clearCart(); }
      else if (k === 'F9') { e.preventDefault(); pay(); }
      else if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      else if (k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) { focusSearch(); }
      else if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); moveSel(k === 'ArrowDown' ? 1 : -1); }
      else if (k === 'Delete') removeLine(state.sel);
    },
    hasCart: () => state.cart.lines.length > 0
  };
})();
