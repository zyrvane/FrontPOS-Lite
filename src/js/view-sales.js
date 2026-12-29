/* FrontPOS Lite — продажи: журнал чеков, возврат покупателю, смены */
(function () {
  'use strict';
  const { esc, money, qty, $, $$ } = U;
  let root = null;
  const st = { tab: 'checks', period: 'today', q: '', from: '', to: '', type: 'all' };

  function range() {
    const now = new Date(); const t0 = U.startOfDay(now);
    if (st.period === 'today') return [t0, null];
    if (st.period === 'yest') return [U.addDays(t0, -1), t0];
    if (st.period === '7') return [U.addDays(t0, -6), null];
    if (st.period === 'month') return [new Date(now.getFullYear(), now.getMonth(), 1), null];
    if (st.period === 'custom') return [st.from ? U.startOfDay(st.from) : null, st.to ? U.addDays(U.startOfDay(st.to), 1) : null];
    return [null, null];
  }

  function filtered() {
    const [a, b] = range();
    const q = st.q.trim();
    return S.allSales().filter(s => {
      const t = new Date(s.at);
      if (a && t < a) return false; if (b && t >= b) return false;
      if (st.type !== 'all' && s.type !== st.type) return false;
      if (q) {
        if (/^\d+$/.test(q)) return String(s.no) === q || s.lines.some(l => l.barcode === q);
        const n = U.norm(q); return s.lines.some(l => U.norm(l.name).includes(n));
      }
      return true;
    }).reverse();
  }

  function render() {
    const sh = S.core.shift;
    root.innerHTML = `<div class="page">
      <div class="page-head"><div><h1>Продажи</h1><div class="sub">Чеки, возвраты покупателей и кассовые смены</div></div><span class="grow"></span>
        ${sh ? `<button class="btn" id="sh-x">${icon('file-text')}Отчёт без закрытия</button><button class="btn primary" id="sh-z">${icon('lock')}Закрыть смену</button>`
             : `<button class="btn primary" id="sh-open">${icon('play')}Открыть смену</button>`}</div>
      <div class="row wrap" style="margin-bottom:14px">
        <div class="seg" id="s-tabs"><button data-tab="checks" class="${st.tab === 'checks' ? 'on' : ''}">${icon('receipt')}Чеки</button><button data-tab="shifts" class="${st.tab === 'shifts' ? 'on' : ''}">${icon('clock')}Смены</button></div>
        <span class="grow" style="flex:1"></span>
        ${st.tab === 'checks' ? `
        <div class="seg" id="s-per">${[['today', 'Сегодня'], ['yest', 'Вчера'], ['7', '7 дней'], ['month', 'Месяц'], ['all', 'Всё время'], ['custom', 'Период']].map(([k, n]) => `<button data-p="${k}" class="${st.period === k ? 'on' : ''}">${n}</button>`).join('')}</div>
        ${st.period === 'custom' ? `<input type="date" class="input" id="s-from" value="${st.from}" style="width:150px"><span class="faint">—</span><input type="date" class="input" id="s-to" value="${st.to}" style="width:150px">` : ''}
        <select class="select" id="s-type" style="width:150px"><option value="all">Все чеки</option><option value="sale" ${st.type === 'sale' ? 'selected' : ''}>Продажи</option><option value="return" ${st.type === 'return' ? 'selected' : ''}>Возвраты</option></select>
        <div class="input-group" style="width:230px">${icon('search')}<input class="input" id="s-q" placeholder="№ чека, штрихкод, товар" value="${esc(st.q)}"></div>` : ''}
      </div><div id="s-body"></div></div>`;
    const page = $('.page', root);
    U.on(page, 'click', '[data-tab]', (e, t) => { st.tab = t.dataset.tab; render(); });
    U.on(page, 'click', '[data-p]', (e, t) => { st.period = t.dataset.p; render(); });
    const bind = (id, ev, fn) => { const x = $(id, root); if (x) x.addEventListener(ev, fn); };
    bind('#s-from', 'change', (e) => { st.from = e.target.value; renderBody(); });
    bind('#s-to', 'change', (e) => { st.to = e.target.value; renderBody(); });
    bind('#s-type', 'change', (e) => { st.type = e.target.value; renderBody(); });
    bind('#s-q', 'input', U.debounce((e) => { st.q = e.target.value; renderBody(); }, 150));
    bind('#sh-open', 'click', openShift);
    bind('#sh-x', 'click', () => xReport());
    bind('#sh-z', 'click', closeShift);
    renderBody();
  }

  function renderBody() {
    const box = U.fresh($('#s-body', root));
    if (st.tab === 'shifts') return renderShifts(box);
    const list = filtered();
    const sales = list.filter(s => s.type === 'sale'), rets = list.filter(s => s.type === 'return');
    const gross = sales.reduce((a, s) => a + s.total, 0), ref = rets.reduce((a, s) => a + s.total, 0);
    const cash = sales.reduce((a, s) => a + s.pay.cash, 0) - rets.reduce((a, s) => a + s.pay.cash, 0);
    const card = sales.reduce((a, s) => a + s.pay.card, 0) - rets.reduce((a, s) => a + s.pay.card, 0);
    box.innerHTML = `<div class="kpis kpis-4" style="margin-bottom:14px">
        <div class="kpi"><div class="k">Выручка</div><div class="v num">${money(gross - ref)}</div><div class="s">${sales.length} ${U.plural(sales.length, 'чек', 'чека', 'чеков')}${rets.length ? ` · возвраты ${money(ref)}` : ''}</div></div>
        <div class="kpi"><div class="k">Средний чек</div><div class="v num">${money(sales.length ? gross / sales.length : 0)}</div><div class="s">сум</div></div>
        <div class="kpi"><div class="k">Наличные</div><div class="v num">${money(cash)}</div><div class="s">с учётом возвратов</div></div>
        <div class="kpi"><div class="k">Карта</div><div class="v num">${money(card)}</div><div class="s">с учётом возвратов</div></div></div>` +
      (list.length ? `<div class="table-wrap"><div class="table-scroll"><table class="t">
        <thead><tr><th>Чек</th><th>Дата и время</th><th>Товары</th><th>Оплата</th><th class="r">Скидка</th><th class="r">Сумма, сум</th><th></th></tr></thead>
        <tbody>${list.slice(0, 500).map(s => {
          const ret = s.type === 'return';
          const fully = !ret && s.lines.every(l => U.q3(l.qty - (s.returned[l.productId] || 0)) <= 0);
          const part = !ret && !fully && Object.keys(s.returned || {}).length;
          return `<tr class="click" data-id="${s.id}"><td class="cell-title num">${ret ? `<span class="badge danger">${icon('undo-2')}Возврат № ${s.no}</span>` : `№ ${s.no}`}</td>
            <td class="num">${U.date(s.at)} <span class="faint">${U.time(s.at)}</span></td>
            <td style="max-width:360px"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.lines.map(l => l.name).join(', '))}</div></td>
            <td>${payLabel(s.pay)}</td><td class="r num faint">${s.discount ? money(s.discount) : ''}</td>
            <td class="r num cell-title ${ret ? 'diff-neg' : ''}">${ret ? '−' : ''}${money(s.total)}</td>
            <td>${fully ? '<span class="badge">возвращён</span>' : part ? '<span class="badge warn">частичный возврат</span>' : ''}</td></tr>`;
        }).join('')}</tbody></table></div>${list.length > 500 ? '<div class="table-more faint">Показаны последние 500 чеков — уточните период</div>' : ''}</div>`
        : `<div class="panel empty">${icon('receipt')}<h4>Чеков нет</h4><p>За выбранный период продаж не было.</p></div>`);
    U.on(box, 'click', 'tr[data-id]', (e, t) => openSale(t.dataset.id));
  }

  const payLabel = (p) => p.method === 'card' ? `<span class="pay-tag">${icon('credit-card')}Карта</span>` : p.method === 'mixed' ? `<span class="pay-tag">${icon('wallet')}Смешанная</span>` : `<span class="pay-tag">${icon('banknote')}Наличные</span>`;

  function openSale(id) {
    const f = S.findSale(id); if (!f) return;
    const s = f.sale; const ret = s.type === 'return';
    const canRet = !ret && s.lines.some(l => U.q3(l.qty - (s.returned[l.productId] || 0)) > 0);
    U.modal({
      title: `${ret ? 'Чек возврата' : 'Чек'} № ${s.no}`, size: 'wide',
      body: `<div class="row wrap muted" style="gap:18px;margin-bottom:12px;font-size:13px"><span>${icon('calendar')} ${U.dateTime(s.at)}</span><span>Смена № ${s.shiftNo || '—'}</span><span>Кассир: ${esc(s.cashier || '—')}</span>${ret ? `<span>по чеку № ${s.refNo}</span>` : ''}</div>
        <div class="table-wrap"><table class="t"><thead><tr><th>Товар</th><th class="r">Кол-во</th><th class="r">Цена</th><th class="r">Скидка</th><th class="r">Сумма</th>${ret ? '' : '<th class="r">Возвращено</th>'}</tr></thead>
        <tbody>${s.lines.map(l => `<tr><td class="cell-title">${esc(l.name)}</td><td class="r num">${qty(l.qty)} ${esc(l.unit)}</td><td class="r num">${money(l.price)}</td><td class="r num faint">${l.disc ? money(l.disc) : ''}</td><td class="r num cell-title">${money(l.sum - l.disc)}</td>
          ${ret ? '' : `<td class="r num">${s.returned[l.productId] ? qty(s.returned[l.productId]) : ''}</td>`}</tr>`).join('')}</tbody></table></div>
        <div class="doc-totals" style="margin-top:12px">${s.discount ? `<span><span class="k">Без скидки</span><span class="v num">${money(s.subtotal)}</span></span><span><span class="k">Скидка</span><span class="v num">${money(s.discount)}</span></span>` : ''}
          <span><span class="k">${ret ? 'Возвращено' : 'Итого'}</span><span class="v big num">${money(s.total)} <span class="faint" style="font-size:14px">сум</span></span></span></div>
        <div class="muted" style="margin-top:6px;font-size:13px">${payLabel(s.pay)} ${s.pay.given ? ` · получено ${money(s.pay.given)}` : ''}${s.pay.change ? ` · сдача ${money(s.pay.change)}` : ''}</div>`,
      foot: `${canRet ? `<button class="btn danger" data-ret>${icon('undo-2')}Возврат</button>` : ''}<span class="grow"></span><button class="btn" data-print>${icon('printer')}Печать чека</button>`,
      onMount: (el, close) => {
        $('[data-print]', el).onclick = () => P.preview(P.receipt(s), `Чек № ${s.no}`, { receipt: true, escpos: () => E.receipt(s) });
        const r = $('[data-ret]', el); if (r) r.onclick = () => { close(); returnDialog(s); };
      }
    });
  }

  function returnDialog(s) {
    const left = (l) => U.q3(l.qty - (s.returned[l.productId] || 0));
    let method = s.pay.method === 'card' ? 'card' : 'cash';
    U.modal({
      title: `Возврат по чеку № ${s.no}`, size: 'wide',
      body: `<div class="table-wrap"><table class="t"><thead><tr><th style="width:36px"><input type="checkbox" id="ra" checked></th><th>Товар</th><th class="r">Можно вернуть</th><th class="r w-qty">Вернуть</th><th class="r">Сумма</th></tr></thead><tbody>
        ${s.lines.filter(l => left(l) > 0).map(l => `<tr data-pid="${l.productId}"><td><input type="checkbox" class="rc" checked></td><td class="cell-title">${esc(l.name)}</td><td class="r num">${qty(left(l))} ${esc(l.unit)}</td>
          <td class="r"><input class="input num rq" value="${String(left(l)).replace('.', ',')}" inputmode="decimal" style="width:90px"></td><td class="r num cell-title rs"></td></tr>`).join('')}</tbody></table></div>
        <div class="row" style="margin-top:14px"><span class="muted">Вернуть деньги:</span><div class="seg" id="rm"><button data-m="cash" class="${method === 'cash' ? 'on' : ''}">${icon('banknote')}Наличными</button><button data-m="card" class="${method === 'card' ? 'on' : ''}">${icon('credit-card')}На карту</button></div>
          <span class="grow" style="flex:1"></span><span class="muted">К возврату</span><b class="num" id="rt" style="font-size:22px"></b></div>`,
      foot: `<button class="btn" data-no>Отмена</button><button class="btn danger-solid" data-ok>${icon('undo-2')}Оформить возврат</button>`,
      onMount: (el, close) => {
        const items = () => { const o = {}; $$('tr[data-pid]', el).forEach(tr => { if ($('.rc', tr).checked) o[tr.dataset.pid] = U.parse($('.rq', tr).value); }); return o; };
        const calc = () => {
          let t = 0;
          $$('tr[data-pid]', el).forEach(tr => {
            const l = s.lines.find(x => x.productId === tr.dataset.pid); const q = $('.rc', tr).checked ? Math.min(U.parse($('.rq', tr).value), left(l)) : 0;
            const v = Math.round((l.sum - l.disc) * q / l.qty); t += v; $('.rs', tr).textContent = q ? money(v) : '';
          });
          $('#rt', el).textContent = money(t) + ' сум';
        };
        el.addEventListener('input', calc); el.addEventListener('change', calc);
        $('#ra', el).onchange = (e) => { $$('.rc', el).forEach(c => { c.checked = e.target.checked; }); calc(); };
        U.on(el, 'click', '[data-m]', (e, t) => { method = t.dataset.m; $$('#rm button', el).forEach(b => b.classList.toggle('on', b === t)); });
        $('[data-no]', el).onclick = () => close();
        $('[data-ok]', el).onclick = () => {
          try {
            const r = S.returnSale(s.id, items(), method);
            close(); U.toast(`Возврат № ${r.no} оформлен — ${money(r.total)} сум`);
            if (S.settings().autoPrint) P.print(P.receipt(r), { receipt: true, escpos: () => E.receipt(r) });
            App.refreshShift(); if (root) renderBody();
          } catch (e) { U.toast(e.message, 'err'); }
        };
        calc();
      }
    });
  }

  // ---------- Смены ----------
  function renderShifts(box) {
    const sh = S.core.shift;
    const cur = sh ? S.shiftSummary(sh) : null;
    box.innerHTML = (sh ? `<div class="panel shift-now" style="margin-bottom:14px">
        <div class="row"><span class="dot live"></span><b>Смена № ${sh.no} открыта</b><span class="muted">с ${U.dateTime(sh.openedAt)} · ${esc(sh.cashier || '')}</span></div>
        <div class="kpis kpis-4" style="margin-top:12px">
          <div class="kpi"><div class="k">Итого за смену</div><div class="v num">${money(cur.net)}</div><div class="s">${cur.count} ${U.plural(cur.count, 'чек', 'чека', 'чеков')}${cur.returns ? `, возвратов ${cur.returns}` : ''}</div></div>
          <div class="kpi"><div class="k">Наличные</div><div class="v num">${money(cur.cash - cur.refundCash)}</div><div class="s">продажи − возвраты</div></div>
          <div class="kpi"><div class="k">Карта</div><div class="v num">${money(cur.card - cur.refundCard)}</div><div class="s">продажи − возвраты</div></div>
          <div class="kpi"><div class="k">В денежном ящике</div><div class="v num">${money(cur.cashInDrawer)}</div><div class="s">размен ${money(sh.openingCash || 0)}</div></div></div></div>`
      : `<div class="panel empty" style="margin-bottom:14px">${icon('clock')}<h4>Смена закрыта</h4><p>Смена откроется автоматически при первой продаже или вручную.</p></div>`) +
      (S.core.shifts.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Смена</th><th>Открыта</th><th>Закрыта</th><th>Кассир</th><th class="r">Чеков</th><th class="r">Наличные</th><th class="r">Карта</th><th class="r">Итого, сум</th></tr></thead>
        <tbody>${S.core.shifts.slice(0, 200).map(x => `<tr class="click" data-sh="${x.id}"><td class="cell-title">№ ${x.no}</td><td class="num">${U.dateTime(x.openedAt)}</td><td class="num">${U.dateTime(x.closedAt)}</td><td>${esc(x.cashier || '')}</td>
          <td class="r num">${x.totals.count}</td><td class="r num">${money(x.totals.cash - x.totals.refundCash)}</td><td class="r num">${money(x.totals.card - x.totals.refundCard)}</td><td class="r num cell-title">${money(x.totals.net)}</td></tr>`).join('')}</tbody></table></div>` : '');
    U.on(box, 'click', '[data-sh]', (e, t) => {
      const x = S.core.shifts.find(z => z.id === t.dataset.sh);
      P.preview(P.shiftReport(x), `Отчёт смены № ${x.no}`, { receipt: true, escpos: () => E.shiftReport(x) });
    });
  }

  async function openShift() {
    const v = await U.prompt('Открыть смену', { label: 'Размен в кассе на начало смены', suffix: 'сум', value: '0', ok: 'Открыть смену' });
    if (v == null) return;
    S.openShift(v); U.toast(`Смена № ${S.core.shift.no} открыта`); App.refreshShift(); render();
  }
  function xReport() {
    const sh = S.core.shift; if (!sh) return;
    const sum = S.shiftSummary(sh);
    P.preview(P.shiftReport(sh, sum), `Промежуточный отчёт · смена № ${sh.no}`, { receipt: true, escpos: () => E.shiftReport(sh, sum) });
  }
  async function closeShift() {
    const sh = S.core.shift; if (!sh) return;
    if (V.pos.hasCart && V.pos.hasCart()) { if (!await U.confirm('В кассе открыт чек', 'Текущий чек не оплачен. Всё равно закрыть смену?', 'Закрыть смену')) return; }
    const sum = S.shiftSummary(sh);
    if (!await U.confirm(`Закрыть смену № ${sh.no}?`, `Итого за смену <b>${money(sum.net)}</b> сум, в денежном ящике <b>${money(sum.cashInDrawer)}</b> сум. Будет сформирован отчёт о закрытии.`, 'Закрыть смену')) return;
    const c = S.closeShift();
    U.toast(`Смена № ${c.no} закрыта`);
    App.refreshShift(); render();
    P.preview(P.shiftReport(c), `Отчёт о закрытии смены № ${c.no}`, { receipt: true, escpos: () => E.shiftReport(c) });
  }

  window.V = window.V || {};
  V.sales = {
    title: 'Продажи',
    mount(el) { root = el; render(); },
    unmount() { root = null; },
    refresh() { if (root && !(document.activeElement && document.activeElement.id === 's-q')) render(); },
    openShift, closeShift, xReport
  };
})();
