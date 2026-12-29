/* FrontPOS Lite — обзор: показатели дня, график, лидеры продаж, остатки */
(function () {
  'use strict';
  const { esc, money, qty, $ } = U;
  let root = null;

  function dayStats(from, to) {
    const r = { gross: 0, ref: 0, count: 0, profit: 0, items: {} };
    for (const s of S.allSales()) {
      const t = new Date(s.at); if (t < from || t >= to) continue;
      const k = s.type === 'sale' ? 1 : -1;
      if (k > 0) { r.gross += s.total; r.count++; } else r.ref += s.total;
      for (const l of s.lines) {
        r.profit += k * ((l.sum - l.disc) - l.cost * l.qty);
        const it = r.items[l.productId] || (r.items[l.productId] = { name: l.name, unit: l.unit, qty: 0, sum: 0 });
        it.qty += k * l.qty; it.sum += k * (l.sum - l.disc);
      }
    }
    r.net = r.gross - r.ref;
    return r;
  }

  function chart(days) {
    const W = 640, H = 200, pl = 8, pr = 8, pt = 16, pb = 26;
    const max = Math.max(1, ...days.map(d => d.v));
    const step = (W - pl - pr) / days.length; const bw = Math.min(30, step * .62);
    const y = (v) => pt + (H - pt - pb) * (1 - v / max);
    const bars = days.map((d, i) => {
      const x = pl + i * step + (step - bw) / 2; const top = y(d.v); const h = H - pb - top;
      return `<g class="bar ${d.today ? 'today' : ''}"><rect x="${x}" y="${top}" width="${bw}" height="${Math.max(h, d.v ? 2 : 0)}" rx="5" style="--d:${i * 25}ms"><title>${U.date(d.d)} — ${money(d.v)} сум</title></rect>
        <text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${d.d.getDate()}</text></g>`;
    }).join('');
    const grid = [0.25, 0.5, 0.75, 1].map(f => `<line x1="${pl}" x2="${W - pr}" y1="${y(max * f)}" y2="${y(max * f)}"/>`).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Выручка за 14 дней"><g class="grid">${grid}</g>${bars}</svg>`;
  }

  function render(anim) {
    const t0 = U.startOfDay(new Date()); const t1 = U.addDays(t0, 1);
    const today = dayStats(t0, t1); const yest = dayStats(U.addDays(t0, -1), t0);
    const month = dayStats(new Date(t0.getFullYear(), t0.getMonth(), 1), t1);
    const days = []; for (let i = 13; i >= 0; i--) { const a = U.addDays(t0, -i); days.push({ d: a, v: dayStats(a, U.addDays(a, 1)).net, today: i === 0 }); }
    const avg = today.count ? today.gross / today.count : 0;
    const delta = (a, b) => { if (!b) return ''; const p = (a / b - 1) * 100; return `<span class="delta ${p >= 0 ? 'up' : 'down'}">${icon(p >= 0 ? 'trending-up' : 'trending-down')}${U.pct(Math.abs(p))}</span>`; };
    const top = Object.values(month.items).filter(i => i.sum > 0).sort((a, b) => b.sum - a.sum).slice(0, 7);
    const topMax = top.length ? top[0].sum : 1;
    const low = S.products().filter(p => p.minStock && p.stock <= p.minStock).sort((a, b) => a.stock / (a.minStock || 1) - b.stock / (b.minStock || 1)).slice(0, 8);
    const docs = S.docs.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    const sh = S.core.shift;
    const h = new Date().getHours();
    const hello = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';

    root.innerHTML = `<div class="page dash">
      <div class="page-head"><div><h1>${hello}${S.settings().cashier && S.settings().cashier !== 'Кассир' ? ', ' + esc(S.settings().cashier) : ''}</h1>
        <div class="sub">${U.dateLong(new Date())}, ${U.dow(new Date())} · ${sh ? `смена № ${sh.no} открыта в ${U.time(sh.openedAt)}` : 'смена закрыта'}</div></div>
        <span class="grow"></span><button class="btn primary lg" data-nav="pos">${icon('shopping-cart')}Открыть кассу</button></div>
      <div class="kpis kpis-4">
        <div class="kpi accent"><div class="k">${icon('wallet')}Выручка сегодня</div><div class="v num" data-count="${today.net}">${money(today.net)}</div><div class="s">${delta(today.net, yest.net)} к вчера</div></div>
        <div class="kpi"><div class="k">${icon('receipt')}Чеков</div><div class="v num" data-count="${today.count}">${today.count}</div><div class="s">вчера ${yest.count}</div></div>
        <div class="kpi"><div class="k">${icon('calculator')}Средний чек</div><div class="v num" data-count="${avg}">${money(avg)}</div><div class="s">сум</div></div>
        <div class="kpi"><div class="k">${icon('trending-up')}Валовая прибыль</div><div class="v num" data-count="${today.profit}">${money(today.profit)}</div><div class="s">за месяц ${money(month.profit)}</div></div>
      </div>
      <div class="dash-grid">
        <div class="panel"><div class="panel-head"><h3>Выручка за 14 дней</h3><span class="grow"></span><span class="muted num">за месяц <b>${money(month.net)}</b> сум</span></div>${chart(days)}</div>
        <div class="panel"><div class="panel-head"><h3>Лидеры месяца</h3></div>
          ${top.length ? `<div class="top-list">${top.map((t, i) => `<div class="top-row"><span class="rank">${i + 1}</span><div class="grow"><div class="nm">${esc(t.name)}</div><div class="bar-bg"><span style="width:${Math.max(4, t.sum / topMax * 100)}%"></span></div></div><div class="r"><b class="num">${money(t.sum)}</b><div class="faint num">${qty(t.qty)} ${esc(t.unit)}</div></div></div>`).join('')}</div>`
            : `<div class="empty sm">${icon('chart-column')}<p>Продаж в этом месяце ещё не было</p></div>`}</div>
        <div class="panel"><div class="panel-head"><h3>Заканчиваются</h3><span class="grow"></span>${low.length ? `<button class="btn sm" id="dash-in">${icon('package-plus')}Приход</button>` : ''}</div>
          ${low.length ? `<div class="low-list">${low.map(p => `<div class="low-row" data-id="${p.id}"><span class="grow">${esc(p.name)}</span>${C.stockBadge(p)}<span class="faint num" style="width:70px;text-align:right">мин. ${qty(p.minStock)}</span></div>`).join('')}</div>`
            : `<div class="empty sm">${icon('circle-check')}<p>Все остатки в норме</p></div>`}</div>
        <div class="panel"><div class="panel-head"><h3>Последние документы</h3><span class="grow"></span><button class="btn sm ghost" data-nav="docs">Все${icon('chevron-right')}</button></div>
          ${docs.length ? `<div class="low-list">${docs.map(d => `<div class="low-row"><span class="doc-type ${d.type}"><span class="glyph">${icon(S.DOC_TYPES[d.type].icon)}</span></span><span class="grow"><b>${S.docNo(d)}</b> <span class="faint">${U.date(d.date)}</span></span><span class="num">${money(S.docTotals(d).sum)}</span>${d.status === 'posted' ? '' : '<span class="badge">черновик</span>'}</div>`).join('')}</div>`
            : `<div class="empty sm">${icon('file-text')}<p>Документов пока нет</p></div>`}</div>
      </div></div>`;
    const din = $('#dash-in', root);
    if (din) din.onclick = () => {
      const d = S.newDoc('in');
      d.lines = low.map(p => ({ productId: p.id, qty: Math.max(1, U.q3((p.minStock || 0) * 2 - p.stock)), cost: p.cost, price: p.price }));
      App.go('docs'); setTimeout(() => V.docs.openDoc(d), 20);
    };
    U.on($('.page', root), 'click', '.low-row[data-id]', (e, t) => C.productForm(S.product(t.dataset.id)));
    if (anim && window.M && M.countUp) M.countUp(root);
  }

  window.V = window.V || {};
  V.dashboard = {
    title: 'Обзор',
    mount(el) { root = el; render(true); },
    unmount() { root = null; },
    refresh() { if (root) render(); }
  };
})();
