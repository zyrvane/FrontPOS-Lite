/* FrontPOS Lite — общие компоненты: карточка товара, поиск товара, поставщик */
(function () {
  'use strict';
  const { esc, money, qty, $, h } = U;
  const C = {};

  C.catOptions = (sel, withEmpty = true) =>
    (withEmpty ? `<option value="">Без категории</option>` : '') +
    S.core.categories.map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');

  C.supOptions = (sel) => `<option value="">Выберите поставщика</option>` +
    S.core.suppliers.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');

  C.stockBadge = (p) => {
    if (p.stock <= 0) return `<span class="badge danger">${qty(p.stock)} ${esc(p.unit)}</span>`;
    if (p.minStock && p.stock <= p.minStock) return `<span class="badge warn">${qty(p.stock)} ${esc(p.unit)}</span>`;
    return `<span class="num">${qty(p.stock)} <span class="faint">${esc(p.unit)}</span></span>`;
  };

  /** Карточка товара. Возвращает Promise<product|null> */
  C.productForm = (p, preset = {}) => new Promise((resolve) => {
    const isNew = !p;
    const v = Object.assign({ name: '', barcode: '', sku: '', categoryId: '', unit: 'шт', cost: '', price: '', minStock: '', stock: '' }, p || {}, preset);
    let result = null;
    const markup = (c, pr) => (c > 0 && pr > 0 ? U.pct((pr / c - 1) * 100) : '—');
    U.modal({
      title: isNew ? 'Новый товар' : 'Карточка товара', size: 'wide',
      body: `<form class="stack" id="pf" autocomplete="off">
        <div class="field"><label for="f-name">Наименование</label><input class="input" id="f-name" name="name" value="${esc(v.name)}" placeholder="Например, Молоко 3,2% 1 л" autofocus></div>
        <div class="grid-3">
          <div class="field span-2"><label for="f-bc">Штрихкод</label>
            <div class="row"><div class="input-group" style="flex:1">${icon('scan-barcode')}<input class="input" id="f-bc" name="barcode" value="${esc(v.barcode)}" placeholder="Отсканируйте или введите"></div>
            <button type="button" class="btn" data-gen title="Создать внутренний штрихкод EAN-13">Создать</button></div></div>
          <div class="field"><label for="f-unit">Единица</label><select class="select" id="f-unit" name="unit">${S.UNITS.map(u => `<option ${u === v.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
        </div>
        <div class="grid-3">
          <div class="field"><label for="f-cat">Категория</label>
            <div class="row"><select class="select" id="f-cat" name="categoryId" style="flex:1">${C.catOptions(v.categoryId)}</select>
            <button type="button" class="btn icon" data-newcat title="Новая категория">${icon('plus')}</button></div></div>
          <div class="field"><label for="f-cost">Закупочная цена</label><div class="input-group"><input class="input num" id="f-cost" name="cost" value="${v.cost === '' ? '' : U.money(v.cost)}" inputmode="decimal" style="padding-right:44px"><span class="suffix">сум</span></div></div>
          <div class="field"><label for="f-price">Цена продажи</label><div class="input-group"><input class="input num" id="f-price" name="price" value="${v.price === '' ? '' : U.money(v.price)}" inputmode="decimal" style="padding-right:44px"><span class="suffix">сум</span></div>
            <div class="hint">Наценка: <b id="f-mk">${markup(v.cost, v.price)}</b></div></div>
        </div>
        <div class="grid-3">
          <div class="field"><label for="f-min">Минимальный остаток</label><input class="input num" id="f-min" name="minStock" value="${v.minStock || ''}" inputmode="decimal"><div class="hint">Ниже — товар подсветится</div></div>
          ${isNew ? `<div class="field"><label for="f-stock">Начальный остаток</label><input class="input num" id="f-stock" name="stock" value="${v.stock || ''}" inputmode="decimal"><div class="hint">Обычно оформляется приходом</div></div>`
                  : `<div class="field"><span class="lbl">Текущий остаток</span><div style="height:40px;display:flex;align-items:center;font-weight:750;font-size:16px">${qty(p.stock)} ${esc(p.unit)}</div><div class="hint">Меняется только документами и продажами</div></div>`}
          <div class="field"><label for="f-sku">Код / артикул</label><input class="input" id="f-sku" name="sku" value="${esc(v.sku || '')}"><div class="hint">Для поиска и импорта</div></div>
        </div>
      </form>`,
      foot: `${!isNew ? `<button class="btn danger" data-del>${icon('trash-2')}Удалить</button>` : ''}<span class="grow"></span>
        <button class="btn" data-no>Отмена</button><button class="btn primary" data-ok>${icon('check')}${isNew ? 'Создать товар' : 'Сохранить'}</button>`,
      onMount: (el, close) => {
        const f = $('#pf', el);
        const upd = () => { $('#f-mk', el).textContent = markup(U.parse(f.cost.value), U.parse(f.price.value)); };
        f.cost.addEventListener('input', upd); f.price.addEventListener('input', upd);
        [f.cost, f.price].forEach(i => i.addEventListener('blur', () => { if (i.value) i.value = U.money(U.parse(i.value)); }));
        $('[data-gen]', el).onclick = () => { f.barcode.value = S.genBarcode(); };
        $('[data-newcat]', el).onclick = async () => {
          const name = await U.prompt('Новая категория', { text: true, label: 'Название', ok: 'Создать' });
          if (!name) return;
          try { const c = S.saveCategory(name); f.categoryId.innerHTML = C.catOptions(c.id); } catch (e) { U.toast(e.message, 'err'); }
        };
        f.barcode.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); f.cost.focus(); } });
        const save = () => {
          try {
            result = S.saveProduct({ id: p && p.id, name: f.name.value, barcode: f.barcode.value, sku: f.sku.value, categoryId: f.categoryId.value, unit: f.unit.value,
              cost: f.cost.value, price: f.price.value, minStock: f.minStock.value, stock: f.stock ? f.stock.value : 0 });
            U.toast(isNew ? 'Товар создан' : 'Изменения сохранены');
            close();
          } catch (e) { U.toast(e.message, 'err'); }
        };
        f.addEventListener('submit', (e) => { e.preventDefault(); save(); });
        $('[data-ok]', el).onclick = save;
        $('[data-no]', el).onclick = () => close();
        const del = $('[data-del]', el);
        if (del) del.onclick = async () => {
          const used = S.productUsed(p.id);
          if (await U.confirm('Удалить товар?', used ? `«${esc(p.name)}» встречается в документах или чеках, поэтому он будет перемещён в архив и скрыт из списков.` : `«${esc(p.name)}» будет удалён без возможности восстановления.`, 'Удалить', true)) {
            S.deleteProduct(p.id); U.toast('Товар удалён'); result = null; close();
          }
        };
      },
      onClose: () => resolve(result)
    });
  });

  /**
   * Поиск товара с выпадающим списком.
   * opts: { onPick(p), onCreate(query) — показать пункт «Создать товар», keepValue }
   */
  C.picker = (input, opts) => {
    const box = input.closest('.picker') || (() => { const w = h('<div class="picker"></div>'); input.parentNode.insertBefore(w, input); w.appendChild(input); return w; })();
    let list = null, items = [], idx = 0;
    const closeList = () => { if (list) { list.remove(); list = null; } };
    const render = () => {
      const q = input.value.trim();
      items = S.search(q, 12);
      if (!list) { list = h('<div class="picker-list"></div>'); box.appendChild(list); }
      idx = Math.min(idx, Math.max(0, items.length - 1 + (opts.onCreate && q ? 1 : 0)));
      list.innerHTML = (items.length ? items.map((p, i) => `<div class="picker-item ${i === idx ? 'on' : ''}" data-i="${i}">
          <div class="a">${esc(p.name)}</div><div class="p num">${money(p.price)}</div>
          <div class="b">${esc(p.barcode || 'без штрихкода')}</div><div class="b" style="text-align:right">остаток ${qty(p.stock)} ${esc(p.unit)}</div></div>`).join('')
        : `<div class="picker-empty">Ничего не найдено</div>`) +
        (opts.onCreate && q ? `<div class="picker-create ${idx === items.length ? 'on' : ''}" data-create>${icon('plus')}Создать товар «${esc(q)}»</div>` : '');
    };
    const pick = (i) => {
      if (i === items.length && opts.onCreate) { const q = input.value.trim(); closeList(); input.value = ''; opts.onCreate(q); return; }
      const p = items[i]; if (!p) return;
      closeList(); if (!opts.keepValue) input.value = ''; opts.onPick(p);
    };
    input.addEventListener('input', () => { idx = 0; render(); });
    input.addEventListener('focus', () => { if (input.value || opts.openOnFocus) render(); });
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) closeList(); }, 160));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const q = input.value.trim();
        const exact = S.byBarcode(q);
        if (exact) { closeList(); input.value = ''; opts.onPick(exact); return; }
        if (/^\d{8,14}$/.test(q) && opts.onCreate) { closeList(); input.value = ''; opts.onCreate(q, true); return; }
        if (list) pick(idx); else render();
      } else if (e.key === 'ArrowDown') { e.preventDefault(); if (!list) render(); idx = Math.min(idx + 1, items.length - (opts.onCreate && input.value.trim() ? 0 : 1)); render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); render(); }
      else if (e.key === 'Escape' && list) { e.stopPropagation(); closeList(); }
    });
    box.addEventListener('mousedown', (e) => {
      const it = e.target.closest('[data-i]'); const cr = e.target.closest('[data-create]');
      if (it) { e.preventDefault(); pick(+it.dataset.i); }
      if (cr) { e.preventDefault(); pick(items.length); }
    });
    return { close: closeList };
  };

  C.supplierForm = (s) => new Promise((resolve) => {
    let result = null; const v = s || {};
    U.modal({
      title: s ? 'Поставщик' : 'Новый поставщик',
      body: `<form class="stack" id="sf" autocomplete="off">
        <div class="field"><label>Название организации</label><input class="input" name="name" value="${esc(v.name || '')}" placeholder="ООО «…»" autofocus></div>
        <div class="grid-2"><div class="field"><label>ИНН</label><input class="input" name="inn" value="${esc(v.inn || '')}" inputmode="numeric"></div>
        <div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(v.phone || '')}" placeholder="+998"></div></div>
        <div class="field"><label>Адрес</label><input class="input" name="address" value="${esc(v.address || '')}"></div>
        <div class="field"><label>Контактное лицо</label><input class="input" name="contact" value="${esc(v.contact || '')}"></div></form>`,
      foot: `${s ? `<button class="btn danger" data-del>${icon('trash-2')}Удалить</button>` : ''}<span class="grow"></span><button class="btn" data-no>Отмена</button><button class="btn primary" data-ok>${icon('check')}Сохранить</button>`,
      onMount: (el, close) => {
        const f = $('#sf', el);
        const save = () => { try { result = S.saveSupplier({ id: s && s.id, name: f.name.value, inn: f.inn.value, phone: f.phone.value, address: f.address.value, contact: f.contact.value }); close(); } catch (e) { U.toast(e.message, 'err'); } };
        f.addEventListener('submit', (e) => { e.preventDefault(); save(); });
        $('[data-ok]', el).onclick = save; $('[data-no]', el).onclick = () => close();
        const del = $('[data-del]', el);
        if (del) del.onclick = async () => {
          if (!await U.confirm('Удалить поставщика?', esc(s.name), 'Удалить', true)) return;
          try { S.deleteSupplier(s.id); close(); } catch (e) { U.toast(e.message, 'err'); }
        };
      },
      onClose: () => resolve(result)
    });
  });

  window.C = C;
})();
