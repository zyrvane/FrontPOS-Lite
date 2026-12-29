/* FrontPOS Lite — данные и бизнес-логика.
   Все изменения остатков проходят через проведение документов или продажи/возвраты. */
(function () {
  'use strict';
  const { round, q3, uid, monthKey } = U;

  const DOC_TYPES = {
    in:  { code: 'ПН', title: 'Приходная накладная', short: 'Приход', icon: 'package-plus', counter: 'in' },
    ret: { code: 'ВН', title: 'Возвратная накладная', short: 'Возврат поставщику', icon: 'undo-2', counter: 'ret' },
    wo:  { code: 'АС', title: 'Акт списания', short: 'Списание', icon: 'package-minus', counter: 'wo' },
    rg:  { code: 'АП', title: 'Акт пересортицы', short: 'Пересортица', icon: 'arrow-left-right', counter: 'rg' },
    rv:  { code: 'ПЦ', title: 'Акт переоценки', short: 'Переоценка', icon: 'tag', counter: 'rv' }
  };
  const WO_REASONS = ['Истёк срок годности', 'Порча', 'Бой', 'Брак', 'Недостача', 'Для нужд магазина', 'Прочее'];
  const UNITS = ['шт', 'кг', 'л', 'уп', 'м', 'пач', 'бут', 'бл'];
  const FRACTIONAL = new Set(['кг', 'л', 'м']);
  const CAT_COLORS = ['#2552b5', '#13744b', '#b7791f', '#7c4dbd', '#b23a48', '#0f7a8a', '#9c5a2e', '#4a6741', '#5b6b8a', '#a1456f'];
  const OLD_CAT_COLORS = ['#0e7c86', '#d98f22', '#7a5af5', '#2c8a57', '#c4453b', '#3d7bd9', '#b5568f', '#6b7d2a', '#8a6b4a', '#4a5a6b'];

  const defaultSettings = () => ({
    shopName: 'Мой магазин',
    legalName: '',
    inn: '',
    address: '',
    phone: '',
    director: '',
    storekeeper: '',
    cashier: 'Кассир',
    receiptFooter: 'Спасибо за покупку!',
    receiptWidth: 80,
    autoPrint: false,
    silentPrint: false,
    receiptPrinter: '',
    allowNegative: true,
    theme: 'light',
    // печать: 'driver' — через драйвер Windows, 'raw' — ESC/POS в принтер Windows, 'net' — ESC/POS по сети
    printMode: 'driver',
    printerHost: '',
    printerPort: 9100,
    escEncoding: 'cp866',
    escCodeTable: '',
    escCut: true,
    escNoKanji: true,
    escDrawer: false,
    escFeed: 4
  });

  const emptyCore = () => ({
    version: 1,
    settings: defaultSettings(),
    products: [],
    categories: [],
    suppliers: [],
    counters: { sale: 0, saleRet: 0, ret: 0, in: 0, wo: 0, rg: 0, rv: 0, shift: 0, barcode: 0 },
    shift: null,
    shifts: [],
    held: []
  });

  const S = {
    core: emptyCore(),
    docs: [],
    sales: {},          // { 'YYYY-MM': [sale] }
    dirty: new Set(),
    listeners: new Set(),
    firstRun: false,
    DOC_TYPES, WO_REASONS, UNITS, FRACTIONAL, CAT_COLORS
  };

  // ---------- Хранение ----------
  const LS = 'frontpos-lite:';
  const backend = window.native && window.native.isApp ? {
    async load() { return window.native.load(); },
    async save(part, json) { return window.native.save(part, json); }
  } : {
    async load() {
      const out = { core: null, docs: null, sales: {} };
      try {
        out.core = JSON.parse(localStorage.getItem(LS + 'core') || 'null');
        out.docs = JSON.parse(localStorage.getItem(LS + 'docs') || 'null');
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i); const m = /^frontpos-lite:sales-(\d{4}-\d{2})$/.exec(k);
          if (m) out.sales[m[1]] = JSON.parse(localStorage.getItem(k) || '[]');
        }
      } catch (e) { console.warn('localStorage недоступен', e); }
      return out;
    },
    async save(part, json) { try { localStorage.setItem(LS + part, json); } catch (e) { console.warn(e); } return true; }
  };

  S.load = async () => {
    const d = await backend.load();
    S.firstRun = !d.core;
    const core = Object.assign(emptyCore(), d.core || {});
    core.settings = Object.assign(defaultSettings(), core.settings || {});
    core.counters = Object.assign(emptyCore().counters, core.counters || {});
    core.categories.forEach((c, i) => { const k = OLD_CAT_COLORS.indexOf(c.color); if (k >= 0) c.color = CAT_COLORS[k]; });
    // ранние версии нумеровали возвраты покупателей общим счётчиком с возвратами поставщику
    if (!d.core || !d.core.counters || d.core.counters.saleRet == null) {
      let mx = 0; for (const m in (d.sales || {})) for (const x of d.sales[m]) if (x.type === 'return') mx = Math.max(mx, x.no || 0);
      core.counters.saleRet = mx;
    }
    S.core = core;
    S.docs = d.docs || [];
    S.sales = d.sales || {};
  };

  let saving = Promise.resolve();
  const flushNow = async () => {
    const parts = Array.from(S.dirty); S.dirty.clear();
    for (const p of parts) {
      let data;
      if (p === 'core') data = S.core;
      else if (p === 'docs') data = S.docs;
      else data = S.sales[p.slice(6)] || [];
      try { await backend.save(p, JSON.stringify(data)); }
      catch (e) { console.error(e); S.dirty.add(p); U.toast('Не удалось сохранить данные: ' + e.message, 'err', 6000); }
    }
  };
  const scheduleSave = U.debounce(() => { saving = saving.then(flushNow); }, 250);
  S.flush = () => { saving = saving.then(flushNow); return saving; };
  S.touch = (...parts) => { parts.forEach(p => S.dirty.add(p)); scheduleSave(); S.emit(parts); };
  S.subscribe = (fn) => { S.listeners.add(fn); return () => S.listeners.delete(fn); };
  S.emit = (parts) => S.listeners.forEach(fn => { try { fn(parts); } catch (e) { console.error(e); } });

  // ---------- Справочники ----------
  S.settings = () => S.core.settings;
  S.products = () => S.core.products.filter(p => !p.archived);
  S.product = (id) => S.core.products.find(p => p.id === id);
  S.byBarcode = (code) => {
    code = String(code || '').trim(); if (!code) return null;
    return S.core.products.find(p => !p.archived && (p.barcode === code || (p.barcodes || []).includes(code))) || null;
  };
  S.category = (id) => S.core.categories.find(c => c.id === id);
  S.supplier = (id) => S.core.suppliers.find(s => s.id === id);
  S.isFractional = (p) => p && FRACTIONAL.has(p.unit);

  S.search = (q, limit = 50) => {
    q = U.norm(q); const list = S.products();
    if (!q) return list.slice(0, limit);
    const words = q.split(/\s+/);
    const res = [];
    for (const p of list) {
      const hay = U.norm(p.name) + ' ' + (p.barcode || '') + ' ' + (p.sku || '');
      if (p.barcode && p.barcode === q) { res.unshift(p); continue; }
      if (words.every(w => hay.includes(w))) res.push(p);
      if (res.length >= limit * 2) break;
    }
    // начинающиеся с запроса — выше
    res.sort((a, b) => (U.norm(b.name).startsWith(q) ? 1 : 0) - (U.norm(a.name).startsWith(q) ? 1 : 0));
    return res.slice(0, limit);
  };

  S.genBarcode = () => {
    // Внутренний EAN-13 с префиксом 200 (для товаров без заводского штрихкода)
    let code;
    do {
      S.core.counters.barcode++;
      const d12 = '200' + String(S.core.counters.barcode).padStart(9, '0');
      code = d12 + U.ean13Check(d12);
    } while (S.byBarcode(code));
    S.touch('core');
    return code;
  };

  S.saveProduct = (data) => {
    const p = data.id ? S.product(data.id) : null;
    const clean = {
      name: String(data.name || '').trim(),
      barcode: String(data.barcode || '').trim(),
      sku: String(data.sku || '').trim(),
      categoryId: data.categoryId || null,
      unit: data.unit || 'шт',
      cost: round(U.parse(data.cost), 2),
      price: round(U.parse(data.price), 2),
      minStock: q3(U.parse(data.minStock))
    };
    if (!clean.name) throw new Error('Укажите наименование товара');
    if (clean.barcode) {
      const other = S.byBarcode(clean.barcode);
      if (other && (!p || other.id !== p.id)) throw new Error(`Штрихкод уже используется: «${other.name}»`);
    }
    if (p) Object.assign(p, clean, { updatedAt: new Date().toISOString() });
    else {
      const np = Object.assign({ id: uid(), stock: q3(U.parse(data.stock)), createdAt: new Date().toISOString(), archived: false }, clean);
      S.core.products.push(np);
      S.touch('core');
      return np;
    }
    S.touch('core');
    return p;
  };

  S.productUsed = (id) => {
    if (S.docs.some(d => d.lines.some(l => l.productId === id || l.fromId === id || l.toId === id))) return true;
    for (const m in S.sales) if (S.sales[m].some(s => s.lines.some(l => l.productId === id))) return true;
    return false;
  };
  S.deleteProduct = (id) => {
    const p = S.product(id); if (!p) return;
    if (S.productUsed(id)) { p.archived = true; p.barcode = p.barcode ? p.barcode + '#arch' : ''; }
    else S.core.products = S.core.products.filter(x => x.id !== id);
    S.touch('core');
  };

  S.saveCategory = (name, id) => {
    name = String(name || '').trim(); if (!name) throw new Error('Введите название категории');
    if (id) { const c = S.category(id); if (c) c.name = name; }
    else {
      const color = CAT_COLORS[S.core.categories.length % CAT_COLORS.length];
      const c = { id: uid(), name, color }; S.core.categories.push(c); S.touch('core'); return c;
    }
    S.touch('core');
  };
  S.deleteCategory = (id) => {
    S.core.categories = S.core.categories.filter(c => c.id !== id);
    S.core.products.forEach(p => { if (p.categoryId === id) p.categoryId = null; });
    S.touch('core');
  };

  S.saveSupplier = (data) => {
    const name = String(data.name || '').trim(); if (!name) throw new Error('Введите название поставщика');
    const clean = { name, inn: (data.inn || '').trim(), phone: (data.phone || '').trim(), address: (data.address || '').trim(), contact: (data.contact || '').trim() };
    if (data.id) { Object.assign(S.supplier(data.id), clean); S.touch('core'); return S.supplier(data.id); }
    const s = Object.assign({ id: uid() }, clean); S.core.suppliers.push(s); S.touch('core'); return s;
  };
  S.deleteSupplier = (id) => {
    if (S.docs.some(d => d.supplierId === id)) throw new Error('Поставщик указан в документах — удалить нельзя');
    S.core.suppliers = S.core.suppliers.filter(s => s.id !== id); S.touch('core');
  };

  // ---------- Смена ----------
  S.openShift = (openingCash = 0) => {
    if (S.core.shift) return S.core.shift;
    S.core.counters.shift++;
    S.core.shift = { id: uid(), no: S.core.counters.shift, openedAt: new Date().toISOString(), cashier: S.settings().cashier, openingCash: round(openingCash) };
    S.touch('core');
    return S.core.shift;
  };
  S.shiftSales = (shiftId) => {
    const out = [];
    for (const m in S.sales) for (const s of S.sales[m]) if (s.shiftId === shiftId) out.push(s);
    return out.sort((a, b) => a.at.localeCompare(b.at));
  };
  S.shiftSummary = (shift) => {
    const list = S.shiftSales(shift.id);
    const r = { shift, count: 0, returns: 0, gross: 0, refunds: 0, discount: 0, cash: 0, card: 0, refundCash: 0, refundCard: 0, profit: 0 };
    for (const s of list) {
      if (s.type === 'sale') {
        r.count++; r.gross += s.total; r.discount += s.discount; r.cash += s.pay.cash; r.card += s.pay.card;
        r.profit += s.lines.reduce((a, l) => a + (l.sum - l.disc) - l.cost * l.qty, 0);
      } else {
        r.returns++; r.refunds += s.total; r.refundCash += s.pay.cash; r.refundCard += s.pay.card;
        r.profit -= s.lines.reduce((a, l) => a + (l.sum - l.disc) - l.cost * l.qty, 0);
      }
    }
    r.net = round(r.gross - r.refunds);
    r.cashInDrawer = round((shift.openingCash || 0) + r.cash - r.refundCash);
    return r;
  };
  S.closeShift = () => {
    const sh = S.core.shift; if (!sh) return null;
    const sum = S.shiftSummary(sh);
    const closed = Object.assign({}, sh, {
      closedAt: new Date().toISOString(),
      totals: { count: sum.count, returns: sum.returns, gross: round(sum.gross), refunds: round(sum.refunds), net: sum.net, cash: round(sum.cash), card: round(sum.card), refundCash: round(sum.refundCash), refundCard: round(sum.refundCard), discount: round(sum.discount), profit: round(sum.profit), cashInDrawer: sum.cashInDrawer }
    });
    S.core.shifts.unshift(closed);
    S.core.shift = null;
    S.touch('core');
    return closed;
  };

  // ---------- Продажи ----------
  S.allSales = () => {
    const out = [];
    Object.keys(S.sales).sort().forEach(m => out.push(...S.sales[m]));
    return out;
  };
  S.findSale = (id) => {
    for (const m in S.sales) { const s = S.sales[m].find(x => x.id === id); if (s) return { sale: s, month: m }; }
    return null;
  };

  /** Распределяет скидку чека по строкам пропорционально сумме */
  function allocateDiscount(lines, discount) {
    const sub = lines.reduce((a, l) => a + l.sum, 0);
    let left = Math.round(discount);
    lines.forEach((l, i) => {
      const d = i === lines.length - 1 ? left : Math.round(sub ? discount * l.sum / sub : 0);
      l.disc = Math.max(0, Math.min(d, l.sum)); left -= l.disc;
    });
  }

  /** cart: {lines:[{productId, qty, price}], discount:{type:'pct'|'sum', value}} ; pay: {method, cash, card} */
  S.commitSale = (cart, pay) => {
    if (!cart.lines.length) throw new Error('Чек пустой');
    const st = S.settings();
    const shift = S.core.shift || S.openShift(0);
    const lines = cart.lines.map(l => {
      const p = S.product(l.productId);
      return { productId: p.id, name: p.name, unit: p.unit, barcode: p.barcode, qty: q3(l.qty), price: round(l.price), cost: round(p.cost || 0), sum: U.lineSum(l.qty, l.price), disc: 0 };
    });
    const subtotal = round(lines.reduce((a, l) => a + l.sum, 0));
    const discount = S.cartDiscount(cart, subtotal);
    allocateDiscount(lines, discount);
    const total = round(subtotal - discount);
    if (!st.allowNegative) {
      for (const l of lines) {
        const p = S.product(l.productId);
        if (q3(p.stock - l.qty) < 0) throw new Error(`Недостаточно остатка: «${p.name}» (есть ${U.qty(p.stock)} ${p.unit})`);
      }
    }
    // pay.cash — сколько наличных осталось в кассе, pay.given — сколько дал покупатель
    let payRec;
    if (pay.method === 'card') payRec = { method: 'card', cash: 0, card: total, given: 0, change: 0 };
    else if (pay.method === 'mixed') {
      const card = Math.min(round(pay.card || 0), total); const need = round(total - card); const given = round(pay.cash || 0);
      if (given < need) throw new Error('Внесённой суммы недостаточно');
      payRec = { method: 'mixed', cash: need, card, given, change: round(given - need) };
    } else {
      const given = round(pay.cash || 0);
      if (given < total) throw new Error('Внесённой суммы недостаточно');
      payRec = { method: 'cash', cash: total, card: 0, given, change: round(given - total) };
    }
    S.core.counters.sale++;
    const sale = {
      id: uid(), type: 'sale', no: S.core.counters.sale, at: new Date().toISOString(), shiftId: shift.id, shiftNo: shift.no,
      cashier: st.cashier, lines, subtotal, discount, total, pay: payRec, returned: {}
    };
    for (const l of lines) { const p = S.product(l.productId); p.stock = q3(p.stock - l.qty); }
    const mk = monthKey(sale.at);
    (S.sales[mk] = S.sales[mk] || []).push(sale);
    S.touch('core', 'sales-' + mk);
    return sale;
  };
  S.cartDiscount = (cart, subtotal) => {
    const d = cart.discount; if (!d || !d.value) return 0;
    const v = d.type === 'pct' ? subtotal * Math.min(100, d.value) / 100 : Math.min(subtotal, d.value);
    return Math.max(0, Math.round(v));
  };

  /** Возврат от покупателя по чеку. items: {productId: qty} */
  S.returnSale = (saleId, items, method = 'cash') => {
    const f = S.findSale(saleId); if (!f) throw new Error('Чек не найден');
    const orig = f.sale;
    const lines = [];
    for (const l of orig.lines) {
      const want = q3(items[l.productId] || 0); if (want <= 0) continue;
      const left = q3(l.qty - (orig.returned[l.productId] || 0));
      if (want > left) throw new Error(`Нельзя вернуть больше, чем продано: «${l.name}»`);
      const k = want / l.qty;
      // остаток строки возвращается целиком, чтобы сумма возвратов совпала с суммой продажи
      const full = q3(left - want) === 0;
      const doneQ = orig.returned[l.productId] || 0;
      const sum = full ? l.sum - Math.round(l.sum * doneQ / l.qty) : Math.round(l.sum * k);
      const disc = full ? l.disc - Math.round(l.disc * doneQ / l.qty) : Math.round(l.disc * k);
      lines.push({ productId: l.productId, name: l.name, unit: l.unit, barcode: l.barcode, qty: want, price: l.price, cost: l.cost, sum, disc });
    }
    if (!lines.length) throw new Error('Отметьте товары для возврата');
    const shift = S.core.shift || S.openShift(0);
    const total = round(lines.reduce((a, l) => a + l.sum - l.disc, 0));
    S.core.counters.saleRet++;
    const ret = {
      id: uid(), type: 'return', no: S.core.counters.saleRet, at: new Date().toISOString(), shiftId: shift.id, shiftNo: shift.no,
      cashier: S.settings().cashier, refOf: orig.id, refNo: orig.no, lines,
      subtotal: round(lines.reduce((a, l) => a + l.sum, 0)), discount: round(lines.reduce((a, l) => a + l.disc, 0)), total,
      pay: { method, cash: method === 'cash' ? total : 0, card: method === 'card' ? total : 0, change: 0 }
    };
    for (const l of lines) {
      orig.returned[l.productId] = q3((orig.returned[l.productId] || 0) + l.qty);
      const p = S.product(l.productId); if (p) p.stock = q3(p.stock + l.qty);
    }
    const mk = monthKey(ret.at);
    (S.sales[mk] = S.sales[mk] || []).push(ret);
    S.touch('core', 'sales-' + mk, 'sales-' + f.month);
    return ret;
  };

  // ---------- Отложенные чеки ----------
  S.hold = (cart, label) => {
    S.core.held.push({ id: uid(), at: new Date().toISOString(), label: label || '', cart: JSON.parse(JSON.stringify(cart)) });
    S.touch('core');
  };
  S.unhold = (id) => {
    const h = S.core.held.find(x => x.id === id); if (!h) return null;
    S.core.held = S.core.held.filter(x => x.id !== id); S.touch('core'); return h.cart;
  };

  // ---------- Документы ----------
  S.doc = (id) => S.docs.find(d => d.id === id);
  S.docNo = (d) => `${DOC_TYPES[d.type].code}-${String(d.no).padStart(6, '0')}`;
  S.newDoc = (type) => ({
    id: null, type, no: null, date: new Date().toISOString(), status: 'draft',
    supplierId: null, supplierDocNo: '', basis: '', reason: type === 'wo' ? WO_REASONS[0] : '', comment: '', lines: []
  });
  S.docTotals = (d) => {
    const r = { count: d.lines.length, qty: 0, sum: 0, sumFrom: 0, sumTo: 0, retail: 0, sumOld: 0 };
    for (const l of d.lines) {
      if (d.type === 'rv') {
        const q = U.parse(l.qty);
        r.qty += q; r.sumOld += q * U.parse(l.oldPrice); r.sum += q * U.parse(l.price);
      } else if (d.type === 'rg') {
        r.sumFrom += U.parse(l.fromQty) * U.parse(l.fromCost);
        r.sumTo += U.parse(l.toQty) * U.parse(l.toCost);
        r.qty += U.parse(l.fromQty);
      } else {
        r.qty += U.parse(l.qty);
        r.sum += U.parse(l.qty) * U.parse(l.cost);
        if (d.type === 'in') r.retail += U.parse(l.qty) * U.parse(l.price || 0);
      }
    }
    r.qty = q3(r.qty); r.sum = round(r.sum); r.sumFrom = round(r.sumFrom); r.sumTo = round(r.sumTo); r.retail = round(r.retail);
    r.sumOld = round(r.sumOld);
    r.diff = d.type === 'rv' ? round(r.sum - r.sumOld) : round(r.sumTo - r.sumFrom);
    if (d.type === 'rg') r.sum = r.sumFrom;
    return r;
  };

  function validateDoc(d) {
    if (!d.lines.length) throw new Error('Добавьте хотя бы одну строку');
    if ((d.type === 'in' || d.type === 'ret') && !d.supplierId) throw new Error('Выберите поставщика');
    d.lines.forEach((l, i) => {
      const n = i + 1;
      if (d.type === 'rv') {
        if (!l.productId) throw new Error(`Строка ${n}: товар не выбран`);
        if (U.parse(l.price) <= 0) throw new Error(`Строка ${n}: укажите новую цену`);
      } else if (d.type === 'rg') {
        if (!l.fromId || !l.toId) throw new Error(`Строка ${n}: выберите оба товара`);
        if (l.fromId === l.toId) throw new Error(`Строка ${n}: товары должны отличаться`);
        if (U.parse(l.fromQty) <= 0 || U.parse(l.toQty) <= 0) throw new Error(`Строка ${n}: количество должно быть больше нуля`);
      } else {
        if (!l.productId) throw new Error(`Строка ${n}: товар не выбран`);
        if (U.parse(l.qty) <= 0) throw new Error(`Строка ${n}: количество должно быть больше нуля`);
        if (U.parse(l.cost) < 0) throw new Error(`Строка ${n}: цена не может быть отрицательной`);
      }
    });
  }

  function normalizeLines(d) {
    d.lines = d.lines.map(l => {
      if (d.type === 'rv') { const o = { productId: l.productId, qty: q3(U.parse(l.qty)), oldPrice: round(U.parse(l.oldPrice)), price: round(U.parse(l.price)) }; if (l.prev != null) o.prev = l.prev; return o; }
      if (d.type === 'rg') return { fromId: l.fromId, toId: l.toId, fromQty: q3(U.parse(l.fromQty)), toQty: q3(U.parse(l.toQty)), fromCost: round(U.parse(l.fromCost)), toCost: round(U.parse(l.toCost)) };
      const o = { productId: l.productId, qty: q3(U.parse(l.qty)), cost: round(U.parse(l.cost)) };
      if (d.type === 'in') o.price = round(U.parse(l.price));
      if (l.prev) o.prev = l.prev;
      return o;
    });
  }

  S.saveDoc = (d) => {
    if (d.status === 'posted') throw new Error('Проведённый документ нельзя изменить. Сначала отмените проведение.');
    normalizeLines(d);
    d.total = S.docTotals(d).sum;
    d.updatedAt = new Date().toISOString();
    if (!d.id) {
      d.id = uid();
      S.core.counters[d.type]++;
      d.no = S.core.counters[d.type];
      d.createdAt = d.updatedAt;
      S.docs.unshift(d);
      S.touch('core', 'docs');
    } else {
      const i = S.docs.findIndex(x => x.id === d.id);
      if (i >= 0) S.docs[i] = d; else S.docs.unshift(d);
      S.touch('docs');
    }
    return d;
  };

  /** Изменения остатков документа: [{p, delta}] */
  function movements(d, sign) {
    const mv = [];
    for (const l of d.lines) {
      if (d.type === 'in') mv.push({ id: l.productId, delta: sign * l.qty });
      else if (d.type === 'ret' || d.type === 'wo') mv.push({ id: l.productId, delta: -sign * l.qty });
      else if (d.type === 'rg') { mv.push({ id: l.fromId, delta: -sign * l.fromQty }); mv.push({ id: l.toId, delta: sign * l.toQty }); }
    }
    return mv;
  }
  function checkStock(mv) {
    if (S.settings().allowNegative) return;
    const agg = {};
    mv.forEach(m => { agg[m.id] = (agg[m.id] || 0) + m.delta; });
    for (const id in agg) {
      const p = S.product(id);
      if (p && q3(p.stock + agg[id]) < 0) throw new Error(`Недостаточно остатка: «${p.name}» (есть ${U.qty(p.stock)} ${p.unit})`);
    }
  }

  S.postDoc = (d) => {
    validateDoc(d);
    if (d.status !== 'posted') S.saveDoc(d);
    const mv = movements(d, +1);
    checkStock(mv);
    for (const m of mv) { const p = S.product(m.id); if (p) p.stock = q3(p.stock + m.delta); }
    if (d.type === 'rv') {
      for (const l of d.lines) {
        const p = S.product(l.productId); if (!p) continue;
        l.prev = p.price; l.oldPrice = p.price; l.qty = p.stock; p.price = l.price;
      }
    }
    if (d.type === 'in') {
      // запоминаем прежние цены, чтобы корректно отменить проведение
      for (const l of d.lines) {
        const p = S.product(l.productId); if (!p) continue;
        l.prev = { cost: p.cost, price: p.price };
        if (l.cost > 0) p.cost = l.cost;
        if (l.price > 0) p.price = l.price;
      }
    }
    d.status = 'posted';
    d.postedAt = new Date().toISOString();
    S.touch('core', 'docs');
    return d;
  };

  S.unpostDoc = (d) => {
    if (d.status !== 'posted') return d;
    const mv = movements(d, -1);
    checkStock(mv);
    for (const m of mv) { const p = S.product(m.id); if (p) p.stock = q3(p.stock + m.delta); }
    if (d.type === 'rv') {
      for (const l of d.lines) {
        const p = S.product(l.productId);
        if (p && l.prev != null && p.price === l.price) p.price = l.prev;
        delete l.prev;
      }
    }
    if (d.type === 'in') {
      for (const l of d.lines) {
        const p = S.product(l.productId); if (!p || !l.prev) continue;
        if (p.cost === l.cost) p.cost = l.prev.cost;
        if (l.price > 0 && p.price === l.price) p.price = l.prev.price;
        delete l.prev;
      }
    }
    d.status = 'draft';
    d.postedAt = null;
    S.touch('core', 'docs');
    return d;
  };

  S.deleteDoc = (id) => {
    const d = S.doc(id); if (!d) return;
    if (d.status === 'posted') throw new Error('Сначала отмените проведение');
    S.docs = S.docs.filter(x => x.id !== id);
    S.touch('docs');
  };

  S.copyDoc = (d) => {
    const n = S.newDoc(d.type);
    Object.assign(n, { supplierId: d.supplierId, reason: d.reason, comment: d.comment, basis: d.basis });
    n.lines = JSON.parse(JSON.stringify(d.lines)).map(l => { delete l.prev; return l; });
    return n;
  };

  // ---------- Резервные копии ----------
  S.exportAll = () => JSON.stringify({ app: 'FrontPOS Lite', exportedAt: new Date().toISOString(), core: S.core, docs: S.docs, sales: S.sales });
  S.importAll = (json) => {
    const d = JSON.parse(json);
    if (!d || d.app !== 'FrontPOS Lite' || !d.core) throw new Error('Это не резервная копия FrontPOS Lite');
    S.core = Object.assign(emptyCore(), d.core);
    S.core.settings = Object.assign(defaultSettings(), d.core.settings || {});
    S.docs = d.docs || [];
    S.sales = d.sales || {};
    S.touch('core', 'docs', ...Object.keys(S.sales).map(m => 'sales-' + m));
  };
  S.resetAll = async () => {
    if (window.native && window.native.wipe) await window.native.wipe();
    else { try { Object.keys(localStorage).filter(k => k.startsWith(LS)).forEach(k => localStorage.removeItem(k)); } catch (e) { /* */ } }
    S.core = emptyCore(); S.docs = []; S.sales = {}; S.dirty.clear();
  };

  // ---------- Демо-данные ----------
  S.seedDemo = () => {
    const cats = ['Напитки', 'Молочные продукты', 'Бакалея', 'Сладости', 'Хлеб', 'Бытовая химия', 'Овощи и фрукты'];
    const cid = {}; cats.forEach(n => { cid[n] = S.saveCategory(n).id; });
    const items = [
      ['Coca-Cola 1,5 л', 'Напитки', 'шт', 9800, 13000, '5449000000286'],
      ['Вода Hydrolife 1 л', 'Напитки', 'шт', 2300, 3500, '4780000000017'],
      ['Сок Bliss яблоко 1 л', 'Напитки', 'шт', 11000, 15000, '4780000000024'],
      ['Чай Ahmad Earl Grey 100 пак.', 'Напитки', 'уп', 31000, 42000, '0054881005019'],
      ['Молоко Musaffo 3,2% 1 л', 'Молочные продукты', 'шт', 10500, 13500, '4780000000031'],
      ['Кефир Nestle 2,5% 0,9 л', 'Молочные продукты', 'шт', 11200, 14500, '4780000000048'],
      ['Сметана 20% 400 г', 'Молочные продукты', 'шт', 12800, 16500, '4780000000055'],
      ['Сыр Российский', 'Молочные продукты', 'кг', 78000, 98000, '2000000000015'],
      ['Рис девзира', 'Бакалея', 'кг', 21000, 26000, '2000000000022'],
      ['Мука высший сорт 2 кг', 'Бакалея', 'шт', 14500, 18000, '4780000000062'],
      ['Масло подсолнечное 1 л', 'Бакалея', 'шт', 17500, 21500, '4780000000079'],
      ['Сахар', 'Бакалея', 'кг', 11800, 14000, '2000000000039'],
      ['Макароны Makfa 450 г', 'Бакалея', 'шт', 8900, 11500, '4600000000016'],
      ['Шоколад Alpen Gold 85 г', 'Сладости', 'шт', 9200, 12000, '7622210000017'],
      ['Печенье Юбилейное 112 г', 'Сладости', 'шт', 5600, 7500, '4600000000023'],
      ['Конфеты Рахат ассорти', 'Сладости', 'кг', 64000, 82000, '2000000000046'],
      ['Лепёшка', 'Хлеб', 'шт', 3000, 4000, '2000000000053'],
      ['Батон нарезной', 'Хлеб', 'шт', 3800, 5000, '2000000000060'],
      ['Средство Fairy 450 мл', 'Бытовая химия', 'шт', 15500, 19900, '8001090000017'],
      ['Порошок Ariel 3 кг', 'Бытовая химия', 'уп', 78000, 96000, '8001090000024'],
      ['Яблоки', 'Овощи и фрукты', 'кг', 9000, 13000, '2000000000077'],
      ['Картофель', 'Овощи и фрукты', 'кг', 4200, 6000, '2000000000084'],
      ['Помидоры', 'Овощи и фрукты', 'кг', 12000, 17000, '2000000000091'],
      ['Бананы', 'Овощи и фрукты', 'кг', 16500, 22000, '2000000000107']
    ];
    const ids = items.map(([name, cat, unit, cost, price, barcode]) => S.saveProduct({ name, categoryId: cid[cat], unit, cost, price, barcode, minStock: unit === 'кг' ? 5 : 6, stock: 0 }).id);
    const sup1 = S.saveSupplier({ name: 'ООО «Savdo Distribution»', inn: '305123456', phone: '+998 74 223-45-67', address: 'ул. Бабура, 18' });
    const sup2 = S.saveSupplier({ name: 'ЧП «Fresh Market Opt»', inn: '307654321', phone: '+998 90 555-12-34', address: 'Оптовый рынок, павильон 7' });
    // Приход
    const now = new Date();
    const mkDoc = (type, daysAgo, patch, lines) => {
      const d = S.newDoc(type); Object.assign(d, patch); d.date = U.addDays(now, -daysAgo).toISOString(); d.lines = lines;
      S.saveDoc(d); S.postDoc(d); return d;
    };
    mkDoc('in', 15, { supplierId: sup1.id, supplierDocNo: '1187' }, ids.slice(0, 20).map((id, i) => {
      const p = S.product(id); return { productId: id, qty: S.isFractional(p) ? 25 : 30 + (i % 4) * 6, cost: p.cost, price: p.price };
    }));
    mkDoc('in', 9, { supplierId: sup2.id, supplierDocNo: 'FM-0342' }, ids.slice(20).map(id => { const p = S.product(id); return { productId: id, qty: 40, cost: p.cost, price: p.price }; }));
    mkDoc('wo', 4, { reason: 'Истёк срок годности', comment: 'Плановая проверка сроков' }, [
      { productId: ids[5], qty: 2, cost: S.product(ids[5]).cost }, { productId: ids[6], qty: 1, cost: S.product(ids[6]).cost }]);
    mkDoc('ret', 3, { supplierId: sup1.id, basis: 'Приходная накладная ПН-000001', comment: 'Повреждённая упаковка' }, [
      { productId: ids[2], qty: 3, cost: S.product(ids[2]).cost }]);
    mkDoc('rg', 2, { comment: 'Выявлено при выкладке товара' }, [
      { fromId: ids[13], toId: ids[14], fromQty: 4, toQty: 5, fromCost: S.product(ids[13]).cost, toCost: S.product(ids[14]).cost }]);
    // Продажи за 14 дней
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const realNow = Date.now;
    for (let day = 13; day >= 0; day--) {
      const base = U.startOfDay(U.addDays(now, -day));
      const n = 6 + Math.floor(rnd() * 9) - (day === 0 ? 3 : 0);
      S.core.shift = null; S.openShift(200000); S.core.shift.openedAt = new Date(base.getTime() + 8 * 3600e3).toISOString();
      for (let k = 0; k < n; k++) {
        const t = new Date(base.getTime() + (8.5 + (k / n) * 12 + rnd() * 0.5) * 3600e3);
        if (t.getTime() > realNow()) break;
        const lines = []; const cnt = 1 + Math.floor(rnd() * 4);
        for (let j = 0; j < cnt; j++) {
          const p = S.product(ids[Math.floor(rnd() * ids.length)]);
          if (lines.some(l => l.productId === p.id)) continue;
          lines.push({ productId: p.id, qty: S.isFractional(p) ? q3(0.3 + rnd() * 1.5) : 1 + Math.floor(rnd() * 2), price: p.price });
        }
        const cart = { lines, discount: rnd() > 0.85 ? { type: 'pct', value: 5 } : null };
        const sub = lines.reduce((a, l) => a + l.qty * l.price, 0); const tot = sub - S.cartDiscount(cart, round(sub));
        const card = rnd() > 0.55;
        const sale = S.commitSale(cart, card ? { method: 'card' } : { method: 'cash', cash: Math.ceil(tot / 5000) * 5000 });
        sale.at = t.toISOString();
        // переносим в правильный месяц
        const mkNow = monthKey(new Date()); const mkT = monthKey(t);
        if (mkNow !== mkT) { S.sales[mkNow] = S.sales[mkNow].filter(s => s !== sale); (S.sales[mkT] = S.sales[mkT] || []).push(sale); S.touch('sales-' + mkT); }
      }
      if (day > 0) { const c = S.closeShift(); c.closedAt = new Date(base.getTime() + 21 * 3600e3).toISOString(); }
    }
    Object.keys(S.sales).forEach(m => S.sales[m].sort((a, b) => a.at.localeCompare(b.at)));
    S.touch('core', 'docs', ...Object.keys(S.sales).map(m => 'sales-' + m));
  };

  window.S = S;
})();
