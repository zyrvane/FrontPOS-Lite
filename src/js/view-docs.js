/* FrontPOS Lite — складские документы: приход, возврат, списание, пересортица; поставщики */
(function () {
  'use strict';
  const { esc, money, qty, $, $$, round } = U;
  const T = S.DOC_TYPES;
  let root = null;
  const st = { tab: 'all', q: '', editing: null, dirty: false };

  const typeBadge = (t) => `<span class="doc-type ${t}"><span class="glyph">${icon(T[t].icon)}</span>${T[t].short}</span>`;
  const statusBadge = (d) => d.status === 'posted'
    ? `<span class="badge ok">${icon('check')}Проведён</span>`
    : `<span class="badge">${icon('pencil')}Черновик</span>`;

  // ================== СПИСОК ==================
  function renderList() {
    st.editing = null;
    const counts = { all: S.docs.length }; Object.keys(T).forEach(k => counts[k] = S.docs.filter(d => d.type === k).length);
    root.innerHTML = `<div class="page">
      <div class="page-head"><div><h1>Документы</h1><div class="sub">Приход, возврат поставщику, списание, пересортица и переоценка</div></div><span class="grow"></span>
        <button class="btn primary lg" id="d-new">${icon('plus')}Создать документ</button></div>
      <div class="row wrap" style="margin-bottom:14px">
        <div class="seg" id="d-tabs">
          <button data-tab="all" class="${st.tab === 'all' ? 'on' : ''}">Все <span class="count">${counts.all}</span></button>
          ${Object.keys(T).map(k => `<button data-tab="${k}" class="${st.tab === k ? 'on' : ''}">${T[k].short} <span class="count">${counts[k]}</span></button>`).join('')}
          <button data-tab="sup" class="${st.tab === 'sup' ? 'on' : ''}">${icon('truck')}Поставщики <span class="count">${S.core.suppliers.length}</span></button>
        </div><span class="grow" style="flex:1"></span>
        <div class="input-group" style="width:280px">${icon('search')}<input class="input" id="d-q" placeholder="${st.tab === 'sup' ? 'Поиск поставщика' : 'Номер, поставщик, товар'}" value="${esc(st.q)}"></div>
      </div>
      <div id="d-body"></div></div>`;
    $('#d-new', root).onclick = createDialog;
    U.on($('.page', root), 'click', '[data-tab]', (e, t) => { st.tab = t.dataset.tab; st.q = ''; renderList(); });
    const q = $('#d-q', root);
    q.addEventListener('input', U.debounce(() => { st.q = q.value; renderBody(); }, 120));
    renderBody();
  }

  function renderBody() {
    const box = U.fresh($('#d-body', root));
    if (st.tab === 'sup') return renderSuppliers(box);
    const q = U.norm(st.q);
    let list = S.docs.filter(d => st.tab === 'all' || d.type === st.tab);
    if (q) list = list.filter(d => {
      const sup = d.supplierId ? S.supplier(d.supplierId) : null;
      const names = d.lines.map(l => [l.productId, l.fromId, l.toId].map(id => id && S.product(id) ? S.product(id).name : '').join(' ')).join(' ');
      return U.norm(S.docNo(d) + ' ' + (sup ? sup.name : '') + ' ' + d.comment + ' ' + d.reason + ' ' + names).includes(q);
    });
    list = list.slice().sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no);
    if (!list.length) {
      box.innerHTML = `<div class="panel empty">${icon('file-text')}<h4>${q ? 'Документы не найдены' : 'Документов пока нет'}</h4>
        <p>${q ? 'Попробуйте изменить запрос.' : 'Начните с приходной накладной — так товары попадут на остаток.'}</p>
        ${q ? '' : `<button class="btn primary" data-create="${st.tab === 'all' ? 'in' : st.tab}">${icon('plus')}${T[st.tab === 'all' ? 'in' : st.tab].title}</button>`}</div>`;
      U.on(box, 'click', '[data-create]', (e, t) => openEditor(S.newDoc(t.dataset.create)));
      return;
    }
    box.innerHTML = `<div class="table-wrap"><div class="table-scroll"><table class="t">
      <thead><tr><th>Документ</th><th>Номер</th><th>Дата</th><th>Контрагент / основание</th><th class="r">Позиций</th><th class="r">Сумма, сум</th><th>Статус</th></tr></thead>
      <tbody>${list.map(d => {
        const sup = d.supplierId ? S.supplier(d.supplierId) : null;
        const who = d.type === 'wo' ? esc(d.reason) : d.type === 'rg' ? esc(d.comment || 'Пересортица') : d.type === 'rv' ? esc(d.comment || 'Переоценка') : esc(sup ? sup.name : '—');
        const tot = S.docTotals(d);
        return `<tr class="click" data-id="${d.id}"><td>${typeBadge(d.type)}</td><td class="cell-title num">${S.docNo(d)}</td><td class="num">${U.date(d.date)}</td>
          <td style="max-width:340px"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${who}</div></td>
          <td class="r num">${d.lines.length}</td><td class="r num cell-title">${money(d.type === 'rg' ? tot.sumFrom : tot.sum)}</td><td>${statusBadge(d)}</td></tr>`;
      }).join('')}</tbody></table></div></div>`;
    U.on(box, 'click', 'tr[data-id]', (e, t) => openEditor(JSON.parse(JSON.stringify(S.doc(t.dataset.id)))));
  }

  function renderSuppliers(box) {
    const q = U.norm(st.q);
    const list = S.core.suppliers.filter(s => !q || U.norm(s.name + ' ' + s.inn + ' ' + s.phone).includes(q));
    box.innerHTML = `<div class="row" style="margin-bottom:12px"><button class="btn" id="s-add">${icon('plus')}Новый поставщик</button></div>` +
      (list.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Поставщик</th><th>ИНН</th><th>Телефон</th><th>Адрес</th><th class="r">Документов</th><th class="r">Приход за всё время, сум</th></tr></thead><tbody>
        ${list.map(s => {
          const docs = S.docs.filter(d => d.supplierId === s.id);
          const inSum = docs.filter(d => d.type === 'in' && d.status === 'posted').reduce((a, d) => a + S.docTotals(d).sum, 0);
          return `<tr class="click" data-sid="${s.id}"><td class="cell-title">${esc(s.name)}${s.contact ? `<div class="cell-sub">${esc(s.contact)}</div>` : ''}</td><td class="num">${esc(s.inn)}</td><td class="num">${esc(s.phone)}</td><td>${esc(s.address)}</td><td class="r num">${docs.length}</td><td class="r num">${money(inSum)}</td></tr>`;
        }).join('')}</tbody></table></div>`
        : `<div class="panel empty">${icon('truck')}<h4>Поставщиков пока нет</h4><p>Добавьте поставщика, чтобы оформлять приход и возврат.</p></div>`);
    $('#s-add', box).onclick = async () => { await C.supplierForm(); renderList(); };
    U.on(box, 'click', 'tr[data-sid]', async (e, t) => { await C.supplierForm(S.supplier(t.dataset.sid)); renderList(); });
  }

  function createDialog() {
    const desc = {
      in: 'Поступление товара от поставщика. Увеличивает остаток и обновляет цены.',
      ret: 'Возврат товара поставщику. Уменьшает остаток.',
      wo: 'Порча, истёк срок, бой. Уменьшает остаток с указанием причины.',
      rg: 'Один товар оказался другим: недостача одного и излишек другого.',
      rv: 'Новые цены продажи сразу для всех товаров, категории или нескольких позиций.'
    };
    U.modal({
      title: 'Новый документ', size: 'wide',
      body: `<div class="create-grid">${Object.keys(T).map(k => `<button class="create-card" data-k="${k}"><span class="doc-type ${k}"><span class="glyph">${icon(T[k].icon)}</span></span>
        <span><b>${T[k].title}</b><span>${desc[k]}</span></span></button>`).join('')}</div>`,
      onMount: (el, close) => U.on(el, 'click', '[data-k]', (e, t) => { close(); openEditor(S.newDoc(t.dataset.k)); })
    });
  }

  // ================== РЕДАКТОР ==================
  function openEditor(d) {
    st.editing = d; st.dirty = false;
    renderEditor();
  }

  function renderEditor() {
    const d = st.editing;
    const posted = d.status === 'posted';
    const ro = posted ? 'disabled' : '';
    const t = T[d.type];
    const supField = (label) => `<div class="field span-2"><label>${label}</label><div class="row">
      <select class="select" id="e-sup" ${ro} style="flex:1">${C.supOptions(d.supplierId)}</select>
      ${posted ? '' : `<button class="btn icon" id="e-sup-add" title="Новый поставщик">${icon('plus')}</button>`}</div></div>`;
    let fields = `<div class="field"><label>Дата</label><input type="date" class="input" id="e-date" value="${U.isoDay(d.date)}" ${ro}></div>`;
    if (d.type === 'in') fields += supField('Поставщик') + `<div class="field"><label>№ накладной поставщика</label><input class="input" id="e-sdn" value="${esc(d.supplierDocNo)}" ${ro}></div>
      <div class="field span-2" style="grid-column:1/-1"><label>Примечание</label><input class="input" id="e-com" value="${esc(d.comment)}" ${ro}></div>`;
    if (d.type === 'ret') {
      const bases = S.docs.filter(x => x.type === 'in' && x.status === 'posted' && (!d.supplierId || x.supplierId === d.supplierId));
      fields += supField('Поставщик') + `<div class="field"><label>Основание</label><input class="input" id="e-basis" list="e-bases" value="${esc(d.basis)}" placeholder="Накладная, договор" ${ro}>
        <datalist id="e-bases">${bases.map(b => `<option value="Приходная накладная ${S.docNo(b)} от ${U.date(b.date)}">`).join('')}</datalist></div>
        <div class="field" style="grid-column:1/-1"><label>Причина возврата</label><input class="input" id="e-com" value="${esc(d.comment)}" placeholder="Брак, пересорт, истёк срок" ${ro}></div>`;
    }
    if (d.type === 'wo') fields += `<div class="field"><label>Причина списания</label><select class="select" id="e-reason" ${ro}>${S.WO_REASONS.map(r => `<option ${r === d.reason ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="field span-2"><label>Обстоятельства</label><input class="input" id="e-com" value="${esc(d.comment)}" placeholder="Что произошло" ${ro}></div>`;
    if (d.type === 'rv') fields += `<div class="field" style="grid-column:span 3"><label>Основание</label><input class="input" id="e-com" value="${esc(d.comment)}" placeholder="Например, изменение цен поставщика" ${ro}></div>`;
    if (d.type === 'rg') fields += `<div class="field" style="grid-column:span 3"><label>Обстоятельства</label><input class="input" id="e-com" value="${esc(d.comment)}" placeholder="Где и как выявлена пересортица" ${ro}></div>`;

    root.innerHTML = `<div class="page">
      <div class="doc-head">
        <button class="btn icon" id="e-back" title="К списку документов">${icon('chevron-right')}</button>
        <span class="doc-type ${d.type}"><span class="glyph">${icon(t.icon)}</span></span>
        <div><h1>${t.title}</h1><div class="no">${d.id ? S.docNo(d) : 'Новый документ'}</div></div>
        ${d.id ? statusBadge(d) : ''}
        <span class="grow"></span>
        ${d.id ? `<button class="btn" id="e-copy" title="Создать копию">${icon('copy')}Копия</button>` : ''}
        <button class="btn" id="e-print">${icon('printer')}Печать</button>
        ${posted
          ? `<button class="btn" id="e-unpost">${icon('lock-open')}Отменить проведение</button>`
          : `${d.id ? `<button class="btn danger icon" id="e-del" title="Удалить черновик">${icon('trash-2')}</button>` : ''}
             <button class="btn" id="e-save">${icon('check')}Сохранить</button>
             <button class="btn primary" id="e-post">${icon('circle-check')}Провести</button>`}
      </div>
      ${posted ? `<div class="posted-note">${icon('circle-check')}Документ проведён ${U.dateTime(d.postedAt)} — ${d.type === 'rv' ? 'цены изменены' : 'остатки изменены'}. Чтобы внести правки, отмените проведение.</div>` : ''}
      <div class="panel" style="margin-bottom:14px"><div class="doc-fields">${fields}</div></div>
      <div class="table-wrap" id="e-table"></div></div>`;

    $('#e-back', root).querySelector('svg').style.transform = 'rotate(180deg)';
    $('#e-back', root).onclick = back;
    $('#e-print', root).onclick = () => { collect(); P.preview(P.doc(d), `${t.title} ${d.id ? S.docNo(d) : ''}`, { name: `${t.title} ${d.id ? S.docNo(d) : ''}` }); };
    if (!posted) {
      $('#e-save', root).onclick = () => save(false);
      $('#e-post', root).onclick = () => save(true);
      const del = $('#e-del', root);
      if (del) del.onclick = async () => {
        if (!await U.confirm('Удалить черновик?', `${t.title} ${S.docNo(d)} будет удалён.`, 'Удалить', true)) return;
        S.deleteDoc(d.id); U.toast('Документ удалён'); renderList();
      };
      const sa = $('#e-sup-add', root);
      if (sa) sa.onclick = async () => { const s = await C.supplierForm(); if (s) { collect(); d.supplierId = s.id; renderEditor(); } };
      $$('.doc-fields input, .doc-fields select', root).forEach(i => i.addEventListener('change', () => { st.dirty = true; if (i.id === 'e-sup' && d.type === 'ret') { collect(); renderEditor(); } }));
    } else {
      $('#e-unpost', root).onclick = async () => {
        if (!await U.confirm('Отменить проведение?', 'Изменения остатков по этому документу будут отменены, документ станет черновиком.', 'Отменить проведение')) return;
        try { S.unpostDoc(S.doc(d.id)); st.editing = JSON.parse(JSON.stringify(S.doc(d.id))); U.toast('Проведение отменено'); renderEditor(); }
        catch (e) { U.toast(e.message, 'err'); }
      };
    }
    const cp = $('#e-copy', root);
    if (cp) cp.onclick = () => { openEditor(S.copyDoc(d)); U.toast('Создана копия документа — проверьте и сохраните'); };
    renderLines();
  }

  function collect() {
    const d = st.editing; if (d.status === 'posted') return;
    const v = (id) => { const e = $('#' + id, root); return e ? e.value : undefined; };
    const date = v('e-date'); if (date) d.date = U.fromInputDate(date, d.date);
    if (v('e-sup') !== undefined) d.supplierId = v('e-sup') || null;
    if (v('e-sdn') !== undefined) d.supplierDocNo = v('e-sdn');
    if (v('e-basis') !== undefined) d.basis = v('e-basis');
    if (v('e-reason') !== undefined) d.reason = v('e-reason');
    if (v('e-com') !== undefined) d.comment = v('e-com');
  }

  function renderLines() {
    const d = st.editing; const posted = d.status === 'posted';
    const box = U.fresh($('#e-table', root));
    const pr = (id) => S.product(id) || { name: '(удалён)', unit: '', stock: 0, barcode: '' };
    const numIn = (name, i, val, w) => posted ? `<span class="num">${name.toLowerCase().includes('qty') ? qty(val) : money(val)}</span>` :
      `<input class="input num" data-f="${name}" data-i="${i}" value="${val === '' || val == null ? '' : (name.toLowerCase().includes('qty') ? String(val).replace('.', ',') : U.money(val).replace(/\u202F/g, ' '))}" inputmode="decimal" style="${w ? 'width:' + w : ''}">`;
    let head, rows;
    if (d.type === 'rv') {
      head = `<tr><th class="c">№</th><th>Товар</th><th class="r">Остаток</th><th class="r w-price">Старая цена</th><th class="r w-price">Новая цена</th><th class="r w-qty">Изменение</th><th class="r w-sum">Разница по остатку</th><th class="w-x"></th></tr>`;
      rows = d.lines.map((l, i) => {
        const p = pr(l.productId);
        const q = posted ? l.qty : p.stock; const op = posted ? l.oldPrice : p.price;
        const np = U.parse(l.price); const ch = op ? (np / op - 1) * 100 : 0;
        const df = Math.round(q * (np - op));
        return `<tr><td class="idx">${i + 1}</td><td><div class="cell-title">${esc(p.name)}</div><div class="cell-sub">${esc((p.barcode || '').replace('#arch', ''))}</div></td>
          <td class="r">${C.stockBadge(Object.assign({}, p, { stock: q }))}</td><td class="r num faint">${money(op)}</td><td class="r">${numIn('price', i, l.price)}</td>
          <td class="r num ${ch > 0 ? 'diff-pos' : ch < 0 ? 'diff-neg' : ''}" data-ch="${i}">${op ? (ch > 0 ? '+' : '') + U.pct(ch) : '—'}</td>
          <td class="r num cell-title ${df > 0 ? 'diff-pos' : df < 0 ? 'diff-neg' : ''}" data-sum="${i}">${money(df)}</td>
          <td>${posted ? '' : `<button class="btn sm ghost icon" data-rm="${i}" title="Удалить строку">${icon('x')}</button>`}</td></tr>`;
      }).join('');
    } else if (d.type === 'rg') {
      head = `<tr><th class="c">№</th><th>Недостача — списывается</th><th class="r w-qty">Кол-во</th><th class="r w-price">Цена</th><th></th><th>Излишек — приходуется</th><th class="r w-qty">Кол-во</th><th class="r w-price">Цена</th><th class="r w-sum">Разница</th><th class="w-x"></th></tr>`;
      rows = d.lines.map((l, i) => {
        const a = l.fromId ? pr(l.fromId) : null, b = l.toId ? pr(l.toId) : null;
        const diff = round(U.parse(l.toQty) * U.parse(l.toCost) - U.parse(l.fromQty) * U.parse(l.fromCost));
        const cellP = (p, side) => p ? `<div class="cell-title">${esc(p.name)}</div><div class="cell-sub">остаток ${qty(p.stock)} ${esc(p.unit)}</div>`
          : (posted ? '—' : `<div class="picker"><input class="input" data-pick="${side}" data-i="${i}" placeholder="Найти товар" autocomplete="off"></div>`);
        return `<tr><td class="idx">${i + 1}</td><td>${cellP(a, 'from')}</td><td class="r">${numIn('fromQty', i, l.fromQty)}</td><td class="r">${numIn('fromCost', i, l.fromCost)}</td>
          <td class="rg-arrow">${icon('arrow-left-right')}</td><td>${cellP(b, 'to')}</td><td class="r">${numIn('toQty', i, l.toQty)}</td><td class="r">${numIn('toCost', i, l.toCost)}</td>
          <td class="r num cell-title ${diff > 0 ? 'diff-pos' : diff < 0 ? 'diff-neg' : ''}" data-sum="${i}">${money(diff)}</td>
          <td>${posted ? '' : `<button class="btn sm ghost icon" data-rm="${i}" title="Удалить строку">${icon('x')}</button>`}</td></tr>`;
      }).join('');
    } else {
      const isIn = d.type === 'in';
      head = `<tr><th class="c">№</th><th>Товар</th><th>Штрихкод</th><th class="r">Остаток</th><th class="r w-qty">Кол-во</th><th class="r w-price">${isIn ? 'Цена закупки' : 'Цена'}</th>${isIn ? '<th class="r w-price">Цена продажи</th>' : ''}<th class="r w-sum">Сумма</th><th class="w-x"></th></tr>`;
      rows = d.lines.map((l, i) => {
        const p = pr(l.productId);
        return `<tr><td class="idx">${i + 1}</td><td><div class="cell-title">${esc(p.name)}</div><div class="cell-sub">${esc(p.unit)}</div></td>
          <td class="num faint">${esc((p.barcode || '').replace('#arch', ''))}</td><td class="r">${C.stockBadge(p)}</td>
          <td class="r">${numIn('qty', i, l.qty)}</td><td class="r">${numIn('cost', i, l.cost)}</td>${isIn ? `<td class="r">${numIn('price', i, l.price)}</td>` : ''}
          <td class="r num cell-title" data-sum="${i}">${money(U.parse(l.qty) * U.parse(l.cost))}</td>
          <td>${posted ? '' : `<button class="btn sm ghost icon" data-rm="${i}" title="Удалить строку">${icon('x')}</button>`}</td></tr>`;
      }).join('');
    }
    const empty = !d.lines.length ? `<tr><td colspan="10"><div class="empty" style="padding:34px">${icon('scan-barcode')}<h4>Добавьте товары</h4><p>Отсканируйте штрихкод или найдите товар по названию в строке ниже.</p></div></td></tr>` : '';
    box.innerHTML = `<table class="t doc-lines"><thead>${head}</thead><tbody>${rows}${empty}</tbody></table>
      ${posted ? '' : `<div class="doc-add">
        ${d.type === 'rv'
          ? `<div class="picker"><div class="input-group">${icon('scan-barcode')}<input class="input" id="e-add" placeholder="Добавить товар: штрихкод или название" autocomplete="off"></div></div>
             <button class="btn" id="e-addall">${icon('layers')}Все товары</button>
             <button class="btn" id="e-addcat">${icon('folder')}Категория</button>
             <button class="btn primary" id="e-bulk" ${d.lines.length ? '' : 'disabled'}>${icon('percent')}Изменить цены</button>`
          : d.type === 'rg'
          ? `<button class="btn" id="e-addrow">${icon('plus')}Добавить строку пересортицы</button><span class="faint" style="font-size:12.5px">Слева — товар, которого не хватает; справа — товар, который оказался вместо него</span>`
          : `<div class="picker"><div class="input-group">${icon('scan-barcode')}<input class="input" id="e-add" placeholder="Сканируйте штрихкод или введите название товара" autocomplete="off"></div></div>
             <button class="btn" id="e-newprod">${icon('plus')}Новый товар</button>`}
      </div>`}
      <div class="doc-totals" id="e-tot"></div><div class="words" id="e-words"></div>`;
    updateTotals();
    if (posted) return;

    // ввод чисел
    U.on(box, 'input', 'input[data-f]', (e, t) => {
      const l = d.lines[+t.dataset.i]; l[t.dataset.f] = t.value; st.dirty = true;
      const sc = $(`[data-sum="${t.dataset.i}"]`, box);
      if (d.type === 'rv') {
        const p = S.product(l.productId) || {}; const op = p.price || 0; const np = U.parse(l.price);
        const df = Math.round((p.stock || 0) * (np - op)); const ch = op ? (np / op - 1) * 100 : 0;
        sc.textContent = money(df); sc.className = `r num cell-title ${df > 0 ? 'diff-pos' : df < 0 ? 'diff-neg' : ''}`;
        const cc = $(`[data-ch="${t.dataset.i}"]`, box); cc.textContent = op ? (ch > 0 ? '+' : '') + U.pct(ch) : '—'; cc.className = `r num ${ch > 0 ? 'diff-pos' : ch < 0 ? 'diff-neg' : ''}`;
      } else if (d.type === 'rg') { const df = round(U.parse(l.toQty) * U.parse(l.toCost) - U.parse(l.fromQty) * U.parse(l.fromCost)); sc.textContent = money(df); sc.className = `r num cell-title ${df > 0 ? 'diff-pos' : df < 0 ? 'diff-neg' : ''}`; }
      else sc.textContent = money(U.parse(l.qty) * U.parse(l.cost));
      updateTotals();
    });
    U.on(box, 'keydown', 'input[data-f]', (e, t) => {
      if (e.key === 'Enter') { e.preventDefault(); const add = $('#e-add', root); const inputs = $$('input[data-f]', box); const k = inputs.indexOf(t); if (inputs[k + 1]) inputs[k + 1].focus(); else if (add) add.focus(); }
    });
    U.on(box, 'focusin', 'input[data-f]', (e, t) => t.select());
    U.on(box, 'click', '[data-rm]', (e, t) => { d.lines.splice(+t.dataset.rm, 1); st.dirty = true; renderLines(); });

    const addInput = $('#e-add', root);
    if (addInput) {
      const createProd = async (q, isCode) => {
        const p = await C.productForm(null, isCode ? { barcode: q } : { name: q });
        if (p) addLine(p); else addInput.focus();
      };
      C.picker(addInput, d.type === 'rv' ? { onPick: addLine } : { onPick: addLine, onCreate: createProd });
      const np = $('#e-newprod', root); if (np) np.onclick = () => createProd('', false);
      setTimeout(() => addInput.focus(), 30);
    }
    if (d.type === 'rv') {
      const addMany = (list) => {
        const have = new Set(d.lines.map(l => l.productId)); let n = 0;
        list.forEach(p => { if (!have.has(p.id)) { d.lines.push({ productId: p.id, qty: p.stock, oldPrice: p.price, price: p.price }); n++; } });
        st.dirty = true; renderLines(); U.toast(n ? `Добавлено товаров: ${n}` : 'Эти товары уже в документе', n ? 'ok' : 'info');
      };
      $('#e-addall', root).onclick = () => addMany(S.products().slice().sort((a, b) => a.name.localeCompare(b.name, 'ru')));
      $('#e-addcat', root).onclick = () => pickCategory().then(cid => { if (cid !== null) addMany(S.products().filter(p => (p.categoryId || '') === cid).sort((a, b) => a.name.localeCompare(b.name, 'ru'))); });
      $('#e-bulk', root).onclick = bulkPrices;
    }
    const addRow = $('#e-addrow', root);
    if (addRow) addRow.onclick = () => { d.lines.push({ fromId: null, toId: null, fromQty: 1, toQty: 1, fromCost: 0, toCost: 0 }); renderLines(); const f = $$('[data-pick]', box).pop(); if (f) { const first = $(`[data-pick="from"][data-i="${d.lines.length - 1}"]`, box); (first || f).focus(); } };
    $$('[data-pick]', box).forEach(inp => {
      C.picker(inp, { openOnFocus: true, onPick: (p) => {
        const l = d.lines[+inp.dataset.i];
        if (inp.dataset.pick === 'from') { l.fromId = p.id; l.fromCost = p.cost; } else { l.toId = p.id; l.toCost = p.cost; }
        st.dirty = true; renderLines();
        const nxt = $(`[data-pick="to"][data-i="${inp.dataset.i}"]`, box); if (nxt) nxt.focus();
      } });
    });
  }

  function addLine(p) {
    const d = st.editing;
    const ex = d.lines.findIndex(l => l.productId === p.id);
    if (ex >= 0 && d.type !== 'rv') {
      d.lines[ex].qty = U.q3(U.parse(d.lines[ex].qty) + 1);
      renderLines();
      const inp = $(`input[data-f="qty"][data-i="${ex}"]`, root); if (inp) { inp.focus(); }
      return;
    }
    if (d.type === 'rv') {
      if (ex < 0) { d.lines.push({ productId: p.id, qty: p.stock, oldPrice: p.price, price: p.price }); st.dirty = true; }
      renderLines();
      const k = ex >= 0 ? ex : d.lines.length - 1;
      const inp = $(`input[data-f="price"][data-i="${k}"]`, root); if (inp) inp.focus();
      return;
    }
    const line = { productId: p.id, qty: 1, cost: p.cost || 0 };
    if (d.type === 'in') line.price = p.price || 0;
    d.lines.push(line); st.dirty = true;
    renderLines();
    const inp = $(`input[data-f="qty"][data-i="${d.lines.length - 1}"]`, root); if (inp) inp.focus();
  }

  function updateTotals() {
    const d = st.editing; const t = S.docTotals(d);
    const tot = $('#e-tot', root), w = $('#e-words', root);
    if (d.type === 'rv') {
      const posted = d.status === 'posted';
      let so = 0, sn = 0;
      d.lines.forEach(l => { const p = S.product(l.productId) || {}; const q = posted ? l.qty : (p.stock || 0); so += q * (posted ? l.oldPrice : (p.price || 0)); sn += q * U.parse(l.price); });
      const df = Math.round(sn - so);
      tot.innerHTML = `<span><span class="k">Позиций</span><span class="v num">${d.lines.length}</span></span><span><span class="k">Остаток по старым ценам</span><span class="v num">${money(so)}</span></span>
        <span><span class="k">По новым ценам</span><span class="v num">${money(sn)}</span></span>
        <span><span class="k">${df >= 0 ? 'Дооценка' : 'Уценка'}</span><span class="v big num ${df > 0 ? 'diff-pos' : df < 0 ? 'diff-neg' : ''}">${money(Math.abs(df))} <span class="faint" style="font-size:14px">сум</span></span></span>`;
      w.textContent = df ? U.moneyWords(Math.abs(df)) : '';
    } else if (d.type === 'rg') {
      tot.innerHTML = `<span><span class="k">Недостача</span><span class="v num">${money(t.sumFrom)}</span></span><span><span class="k">Излишек</span><span class="v num">${money(t.sumTo)}</span></span>
        <span><span class="k">Разница</span><span class="v big num ${t.diff > 0 ? 'diff-pos' : t.diff < 0 ? 'diff-neg' : ''}">${money(t.diff)} <span class="faint" style="font-size:14px">сум</span></span></span>`;
      w.textContent = t.diff ? U.moneyWords(Math.abs(t.diff)) : '';
    } else {
      tot.innerHTML = `<span><span class="k">Позиций</span><span class="v num">${d.lines.length}</span></span><span><span class="k">Количество</span><span class="v num">${qty(t.qty)}</span></span>
        ${d.type === 'in' && t.retail ? `<span><span class="k">В ценах продажи</span><span class="v num">${money(t.retail)}</span></span>` : ''}
        <span><span class="k">Итого</span><span class="v big num">${money(t.sum)} <span class="faint" style="font-size:14px">сум</span></span></span>`;
      w.textContent = t.sum ? U.moneyWords(t.sum) : '';
    }
  }

  function pickCategory() {
    return new Promise((res) => {
      let out = null;
      U.modal({
        title: 'Товары категории', size: 'narrow',
        body: `<div class="field"><label>Категория</label><select class="select" id="pc">${C.catOptions('', true)}</select></div>`,
        foot: `<button class="btn" data-no>Отмена</button><button class="btn primary" data-ok>Добавить</button>`,
        onMount: (el, close) => { $('[data-no]', el).onclick = () => close(); $('[data-ok]', el).onclick = () => { out = $('#pc', el).value; close(); }; },
        onClose: () => res(out)
      });
    });
  }

  /** Массовое изменение цен: на процент или на сумму, с округлением */
  function bulkPrices() {
    const d = st.editing;
    let mode = 'pct';
    U.modal({
      title: 'Изменить цены', size: 'narrow',
      body: `<div class="stack"><div class="seg" id="bm"><button data-m="pct" class="on">На процент</button><button data-m="sum">На сумму</button></div>
        <div class="input-group"><input class="input big-input" id="bv" placeholder="+10 или −5" inputmode="decimal" style="padding-right:60px" autocomplete="off"><span class="suffix" id="bs">%</span></div>
        <div class="field"><label>Округлить до</label><select class="select" id="br"><option value="1">1 сум</option><option value="100">100 сум</option><option value="500" selected>500 сум</option><option value="1000">1 000 сум</option></select></div>
        <div class="muted" style="font-size:13px">Применится ко всем ${d.lines.length} ${U.plural(d.lines.length, 'строке', 'строкам', 'строкам')} документа от текущей цены продажи.</div></div>`,
      foot: `<button class="btn" data-no>Отмена</button><button class="btn primary" data-ok>Применить</button>`,
      onMount: (el, close) => {
        U.on(el, 'click', '[data-m]', (e, t) => { mode = t.dataset.m; $$('#bm button', el).forEach(b => b.classList.toggle('on', b === t)); $('#bs', el).textContent = mode === 'pct' ? '%' : 'сум'; });
        const ok = () => {
          const raw = $('#bv', el).value.replace('−', '-'); const v = U.parse(raw); const r = +$('#br', el).value || 1;
          if (!v) return U.toast('Введите изменение', 'warn');
          d.lines.forEach(l => {
            const p = S.product(l.productId); const base = p ? p.price : U.parse(l.oldPrice);
            let np = mode === 'pct' ? base * (1 + v / 100) : base + v;
            np = Math.max(r, Math.round(np / r) * r);
            l.price = np;
          });
          st.dirty = true; close(); renderLines();
        };
        $('#bv', el).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
        $('[data-ok]', el).onclick = ok; $('[data-no]', el).onclick = () => close();
      }
    });
  }

  function save(post) {
    collect();
    const d = st.editing;
    try {
      if (post) {
        S.postDoc(d);
        U.toast(`${T[d.type].title} ${S.docNo(d)} ${d.type === 'in' || d.type === 'ret' ? 'проведена' : 'проведён'} — ${d.type === 'rv' ? 'цены обновлены' : 'остатки обновлены'}`);
      } else { S.saveDoc(d); U.toast('Черновик сохранён'); }
      st.dirty = false;
      st.editing = JSON.parse(JSON.stringify(S.doc(d.id)));
      renderEditor();
    } catch (e) {
      U.toast(e.message, 'err', 4500);
      // если документ был сохранён (получил id) — оставляем редактор открытым с актуальным номером
      if (d.id && S.doc(d.id)) { st.editing = JSON.parse(JSON.stringify(S.doc(d.id))); renderEditor(); }
    }
  }

  async function back() {
    if (st.editing && st.dirty && st.editing.status !== 'posted') {
      if (!await U.confirm('Выйти без сохранения?', 'Изменения в документе не сохранены.', 'Выйти', true)) return;
    }
    renderList();
  }

  window.V = window.V || {};
  V.docs = {
    title: 'Документы',
    mount(el) { root = el; if (st.editing) renderEditor(); else renderList(); },
    unmount() { if (st.editing && st.editing.status !== 'posted') collect(); root = null; },
    refresh(parts) { if (!root || st.editing) return; renderList(); },
    open(type) { if (!root) return; openEditor(S.newDoc(type)); },
    openDoc(d) { if (root) openEditor(d); },
    onKey(e) {
      if (U.modalOpen() || !st.editing) return;
      if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); if (st.editing.status !== 'posted') save(false); }
      if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); if (st.editing.status !== 'posted') save(true); }
    }
  };
})();
