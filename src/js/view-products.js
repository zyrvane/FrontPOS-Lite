/* FrontPOS Lite — каталог товаров, категории, импорт и экспорт CSV */
(function () {
  'use strict';
  const { esc, money, qty, $, $$ } = U;
  let root = null;
  const st = { q: '', cat: '', filter: 'all', sort: 'name', limit: 200 };

  function list() {
    let l = st.q ? S.search(st.q, 100000) : S.products().slice();
    if (st.cat) l = l.filter(p => (p.categoryId || '') === (st.cat === '-' ? '' : st.cat));
    if (st.filter === 'low') l = l.filter(p => p.stock > 0 && p.minStock && p.stock <= p.minStock);
    if (st.filter === 'out') l = l.filter(p => p.stock <= 0);
    if (st.filter === 'noprice') l = l.filter(p => !p.price);
    if (!st.q || st.sort !== 'name') {
      const k = st.sort;
      l.sort((a, b) => k === 'stock' ? a.stock - b.stock : k === 'price' ? b.price - a.price : a.name.localeCompare(b.name, 'ru'));
    }
    return l;
  }

  function render() {
    const all = S.products();
    const low = all.filter(p => p.stock > 0 && p.minStock && p.stock <= p.minStock).length;
    const out = all.filter(p => p.stock <= 0).length;
    const noprice = all.filter(p => !p.price).length;
    const valCost = all.reduce((a, p) => a + Math.max(0, p.stock) * p.cost, 0);
    const valRet = all.reduce((a, p) => a + Math.max(0, p.stock) * p.price, 0);
    root.innerHTML = `<div class="page">
      <div class="page-head"><div><h1>Товары</h1><div class="sub">${all.length} ${U.plural(all.length, 'товар', 'товара', 'товаров')} · остаток по закупу <b class="num">${money(valCost)}</b> · в ценах продажи <b class="num">${money(valRet)}</b> сум</div></div>
        <span class="grow"></span>
        <button class="btn" id="p-cats">${icon('folder')}Категории</button>
        <div class="menu-wrap"><button class="btn" id="p-more">${icon('ellipsis')}Ещё</button></div>
        <button class="btn primary lg" id="p-new">${icon('plus')}Новый товар</button></div>
      <div class="row wrap" style="margin-bottom:12px">
        <div class="input-group" style="width:340px">${icon('search')}<input class="input" id="p-q" placeholder="Название, штрихкод или код" value="${esc(st.q)}" autocomplete="off"></div>
        <select class="select" id="p-cat" style="width:220px"><option value="">Все категории</option><option value="-" ${st.cat === '-' ? 'selected' : ''}>Без категории</option>${S.core.categories.map(c => `<option value="${c.id}" ${st.cat === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <div class="seg" id="p-f">
          <button data-f="all" class="${st.filter === 'all' ? 'on' : ''}">Все</button>
          <button data-f="low" class="${st.filter === 'low' ? 'on' : ''}">Заканчиваются <span class="count">${low}</span></button>
          <button data-f="out" class="${st.filter === 'out' ? 'on' : ''}">Нет в наличии <span class="count">${out}</span></button>
          ${noprice ? `<button data-f="noprice" class="${st.filter === 'noprice' ? 'on' : ''}">Без цены <span class="count">${noprice}</span></button>` : ''}
        </div>
        <span class="grow" style="flex:1"></span>
        <select class="select" id="p-sort" style="width:190px" aria-label="Сортировка">
          <option value="name" ${st.sort === 'name' ? 'selected' : ''}>По названию</option><option value="stock" ${st.sort === 'stock' ? 'selected' : ''}>По остатку</option><option value="price" ${st.sort === 'price' ? 'selected' : ''}>По цене</option></select>
      </div>
      <div id="p-body"></div></div>`;
    const page = $('.page', root);
    $('#p-new', root).onclick = async () => { await C.productForm(); };
    $('#p-cats', root).onclick = categories;
    $('#p-more', root).onclick = (e) => moreMenu(e.currentTarget);
    const q = $('#p-q', root);
    q.addEventListener('input', U.debounce(() => { st.q = q.value; st.limit = 200; renderBody(); }, 120));
    q.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; st.q = ''; renderBody(); }
      if (e.key === 'Enter') { const p = S.byBarcode(q.value.trim()); if (p) { e.preventDefault(); C.productForm(p); } }
    });
    $('#p-cat', root).onchange = (e) => { st.cat = e.target.value; renderBody(); };
    $('#p-sort', root).onchange = (e) => { st.sort = e.target.value; renderBody(); };
    U.on(page, 'click', '[data-f]', (e, t) => { st.filter = t.dataset.f; $$('#p-f button', root).forEach(b => b.classList.toggle('on', b === t)); renderBody(); });
    renderBody();
  }

  function renderBody() {
    const box = U.fresh($('#p-body', root));
    const l = list();
    if (!S.products().length) {
      box.innerHTML = `<div class="panel empty">${icon('package')}<h4>Каталог пуст</h4><p>Создайте товар вручную, импортируйте список из CSV или оформите приходную накладную.</p>
        <div class="row" style="justify-content:center"><button class="btn primary" data-a="new">${icon('plus')}Новый товар</button><button class="btn" data-a="imp">${icon('file-up')}Импорт CSV</button></div></div>`;
      U.on(box, 'click', '[data-a]', (e, t) => t.dataset.a === 'new' ? C.productForm() : importCsv());
      return;
    }
    if (!l.length) { box.innerHTML = `<div class="panel empty">${icon('search')}<h4>Ничего не найдено</h4><p>Измените запрос или фильтр.</p></div>`; return; }
    const shown = l.slice(0, st.limit);
    box.innerHTML = `<div class="table-wrap"><div class="table-scroll"><table class="t">
      <thead><tr><th>Наименование</th><th>Штрихкод</th><th>Категория</th><th class="r">Закуп</th><th class="r">Цена</th><th class="r">Наценка</th><th class="r">Остаток</th></tr></thead>
      <tbody>${shown.map(p => {
        const c = S.category(p.categoryId);
        const mk = p.cost > 0 && p.price > 0 ? U.pct((p.price / p.cost - 1) * 100) : '—';
        return `<tr class="click" data-id="${p.id}"><td><div class="cell-title">${esc(p.name)}</div>${p.sku ? `<div class="cell-sub">код ${esc(p.sku)}</div>` : ''}</td>
          <td class="num faint">${esc(p.barcode)}</td>
          <td>${c ? `<span class="cat-tag"><span class="sw" style="background:${c.color}"></span>${esc(c.name)}</span>` : '<span class="faint">—</span>'}</td>
          <td class="r num">${money(p.cost)}</td><td class="r num cell-title">${p.price ? money(p.price) : '<span class="badge warn">нет цены</span>'}</td><td class="r num faint">${mk}</td>
          <td class="r">${C.stockBadge(p)}</td></tr>`;
      }).join('')}</tbody></table></div>
      ${l.length > shown.length ? `<div class="table-more"><button class="btn" data-more>Показать ещё (${l.length - shown.length})</button></div>` : ''}</div>`;
    U.on(box, 'click', 'tr[data-id]', (e, t) => C.productForm(S.product(t.dataset.id)));
    U.on(box, 'click', '[data-more]', () => { st.limit += 300; renderBody(); });
  }

  function moreMenu(anchor) {
    U.menu(anchor, [
      { icon: 'file-up', label: 'Импорт из CSV', run: importCsv },
      { icon: 'file-down', label: 'Экспорт в CSV', run: exportCsv },
      { icon: 'printer', label: 'Ведомость остатков', run: () => P.preview(P.stockList(list()), 'Ведомость остатков') },
      { icon: 'tag', label: 'Переоценка выбранных', run: () => { App.go('docs'); setTimeout(() => V.docs.open('rv'), 30); } }
    ]);
  }

  // ---------- Категории ----------
  function categories() {
    const draw = (el) => {
      const cnt = (id) => S.products().filter(p => p.categoryId === id).length;
      $('#cl', el).innerHTML = S.core.categories.length ? S.core.categories.map(c => `<div class="cat-row" data-id="${c.id}">
          <span class="sw" style="background:${c.color}"></span><span class="grow">${esc(c.name)}</span><span class="faint num">${cnt(c.id)}</span>
          <button class="btn sm ghost icon" data-ren title="Переименовать">${icon('pencil')}</button><button class="btn sm ghost icon danger" data-del title="Удалить">${icon('trash-2')}</button></div>`).join('')
        : `<div class="muted" style="padding:10px 2px">Категорий пока нет</div>`;
    };
    U.modal({
      title: 'Категории товаров',
      body: `<div class="row" style="margin-bottom:12px"><input class="input" id="cn" placeholder="Новая категория" style="flex:1"><button class="btn primary" id="ca">${icon('plus')}Добавить</button></div><div id="cl" class="stack" style="gap:4px"></div>`,
      onMount: (el) => {
        draw(el);
        const add = () => { try { S.saveCategory($('#cn', el).value); $('#cn', el).value = ''; draw(el); } catch (e) { U.toast(e.message, 'err'); } };
        $('#ca', el).onclick = add;
        $('#cn', el).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
        U.on(el, 'click', '[data-ren]', async (e, t) => {
          const id = t.closest('[data-id]').dataset.id; const c = S.category(id);
          const n = await U.prompt('Переименовать категорию', { text: true, label: 'Название', value: c.name, ok: 'Сохранить' });
          if (n) { S.saveCategory(n, id); draw(el); }
        });
        U.on(el, 'click', '[data-del]', async (e, t) => {
          const id = t.closest('[data-id]').dataset.id; const c = S.category(id);
          if (await U.confirm('Удалить категорию?', `Товары категории «${esc(c.name)}» останутся без категории.`, 'Удалить', true)) { S.deleteCategory(id); draw(el); }
        });
      },
      onClose: () => root && render()
    });
  }

  // ---------- CSV ----------
  const HEAD = ['Наименование', 'Штрихкод', 'Код', 'Категория', 'Ед. изм.', 'Закупочная цена', 'Цена продажи', 'Мин. остаток', 'Остаток'];

  async function exportCsv() {
    const rows = [HEAD].concat(S.products().map(p => {
      const c = S.category(p.categoryId);
      return [p.name, p.barcode, p.sku || '', c ? c.name : '', p.unit, p.cost, p.price, p.minStock || '', p.stock];
    }));
    const ok = await App.saveText(`Товары ${U.isoDay(new Date())}.csv`, U.csvBuild(rows), [{ name: 'CSV', extensions: ['csv'] }]);
    if (ok) U.toast('Список товаров сохранён');
  }

  function mapHeader(h) {
    const idx = {};
    h.forEach((x, i) => {
      const n = U.norm(x);
      if (idx.name == null && /наимен|номенкл|товар|назв/.test(n)) idx.name = i;
      else if (idx.barcode == null && /штрих|barcode|ean/.test(n)) idx.barcode = i;
      else if (idx.sku == null && /^код|артикул|sku/.test(n)) idx.sku = i;
      else if (idx.cat == null && /катег|групп/.test(n)) idx.cat = i;
      else if (idx.unit == null && /^ед|единиц/.test(n)) idx.unit = i;
      else if (idx.cost == null && /закуп|себест/.test(n)) idx.cost = i;
      else if (idx.price == null && /цена|розн/.test(n)) idx.price = i;
      else if (idx.min == null && /мин/.test(n)) idx.min = i;
      else if (idx.stock == null && /остат|кол/.test(n)) idx.stock = i;
    });
    return idx;
  }

  async function importCsv() {
    const f = await App.openText([{ name: 'CSV', extensions: ['csv', 'txt', 'tsv'] }]);
    if (!f) return;
    let text = f.text;
    if (/\t/.test(text.split(/\r?\n/)[0] || '')) text = text.split(/\r?\n/).map(l => l.split('\t').map(v => /[";]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(';')).join('\n');
    const rows = U.csvParse(text);
    if (rows.length < 2) return U.toast('Файл пуст или не распознан', 'err');
    const ix = mapHeader(rows[0]);
    if (ix.name == null) return U.toast('Не найдена колонка «Наименование»', 'err');
    const catByName = {}; S.core.categories.forEach(c => { catByName[U.norm(c.name)] = c.id; });
    let added = 0, updated = 0, skipped = 0;
    const get = (r, k) => (ix[k] != null ? String(r[ix[k]] || '').trim() : '');
    for (const r of rows.slice(1)) {
      const name = get(r, 'name'); if (!name) { skipped++; continue; }
      const barcode = get(r, 'barcode').replace(/\s/g, ''); const sku = get(r, 'sku');
      let catId = null; const cn = get(r, 'cat');
      if (cn) { catId = catByName[U.norm(cn)]; if (!catId) { catId = S.saveCategory(cn).id; catByName[U.norm(cn)] = catId; } }
      const ex = (barcode && S.byBarcode(barcode)) || (sku && S.products().find(p => p.sku === sku)) || S.products().find(p => U.norm(p.name) === U.norm(name));
      const unitRaw = get(r, 'unit').toLowerCase().replace('.', '');
      const unit = S.UNITS.includes(unitRaw) ? unitRaw : (ex ? ex.unit : 'шт');
      const data = {
        id: ex ? ex.id : null, name, barcode: barcode || (ex ? ex.barcode : ''), sku: sku || (ex ? ex.sku || '' : ''),
        categoryId: catId || (ex ? ex.categoryId : null), unit,
        cost: ix.cost != null && get(r, 'cost') !== '' ? get(r, 'cost') : (ex ? ex.cost : 0),
        price: ix.price != null && get(r, 'price') !== '' ? get(r, 'price') : (ex ? ex.price : 0),
        minStock: ix.min != null && get(r, 'min') !== '' ? get(r, 'min') : (ex ? ex.minStock : 0),
        stock: ex ? 0 : get(r, 'stock')
      };
      try { S.saveProduct(data); ex ? updated++ : added++; } catch (e) { skipped++; }
    }
    U.toast(`Импорт завершён: добавлено ${added}, обновлено ${updated}${skipped ? `, пропущено ${skipped}` : ''}`, 'ok', 5000);
    render();
  }

  window.V = window.V || {};
  V.products = {
    title: 'Товары',
    mount(el) { root = el; render(); },
    unmount() { root = null; },
    refresh() { if (root) { const q = document.activeElement && document.activeElement.id === 'p-q'; render(); if (q) { const i = $('#p-q', root); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } },
    importCsv, exportCsv,
    onKey(e) { if (U.modalOpen()) return; if (e.key === 'Insert' || (e.ctrlKey && e.key.toLowerCase() === 'n')) { e.preventDefault(); C.productForm(); } if (e.key === 'F2' || (e.ctrlKey && e.key.toLowerCase() === 'f')) { e.preventDefault(); $('#p-q', root).focus(); } }
  };
})();
