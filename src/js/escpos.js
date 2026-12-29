/* FrontPOS Lite — команды ESC/POS для термопринтеров (прямая печать без драйвера) */
(function () {
  'use strict';
  const E = {};

  // Кириллица в CP866 и Windows-1251
  const RU = 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя';
  const CP866 = {}, CP1251 = {};
  for (let i = 0; i < 32; i++) { CP866[RU[i]] = 0x80 + i; CP1251[RU[i]] = 0xC0 + i; }
  for (let i = 0; i < 16; i++) { CP866[RU[32 + i]] = 0xA0 + i; CP1251[RU[32 + i]] = 0xE0 + i; }
  for (let i = 16; i < 32; i++) { CP866[RU[32 + i]] = 0xE0 + (i - 16); CP1251[RU[32 + i]] = 0xE0 + i; }
  Object.assign(CP866, { 'Ё': 0xF0, 'ё': 0xF1, '№': 0xFC, '·': 0xFA });
  Object.assign(CP1251, { 'Ё': 0xA8, 'ё': 0xB8, '№': 0xB9, '·': 0xB7, '«': 0xAB, '»': 0xBB, '—': 0x97, '–': 0x96 });
  // Узбекские буквы — ближайшие русские (в кодовых страницах их нет)
  const SUBST = { 'Ў': 'У', 'ў': 'у', 'Қ': 'К', 'қ': 'к', 'Ғ': 'Г', 'ғ': 'г', 'Ҳ': 'Х', 'ҳ': 'х', 'ʻ': "'", 'ʼ': "'", '‘': "'", '’': "'", '“': '"', '”': '"', '«': '"', '»': '"', '—': '-', '–': '-', '−': '-', '×': 'x', '\u202F': ' ', '\u00A0': ' ' };
  const TABLE = { cp866: 17, cp1251: 46 };

  function encoder(enc) {
    const map = enc === 'cp1251' ? CP1251 : CP866;
    return (str) => {
      const out = [];
      for (let ch of String(str)) {
        if (map[ch] == null && SUBST[ch] != null) ch = SUBST[ch];
        for (const c of ch) {
          const code = c.charCodeAt(0);
          if (code < 0x80) out.push(code);
          else if (map[c] != null) out.push(map[c]);
          else out.push(0x3F);
        }
      }
      return out;
    };
  }

  class Doc {
    constructor(st) {
      this.st = st; this.b = [];
      this.cols = +st.receiptWidth === 58 ? 32 : 48;
      this.enc = encoder(st.escEncoding === 'cp1251' ? 'cp1251' : 'cp866');
      const table = st.escCodeTable !== '' && st.escCodeTable != null ? +st.escCodeTable : TABLE[st.escEncoding] || 17;
      this.raw(0x1B, 0x40);                         // ESC @ — сброс
      if (st.escNoKanji !== false) this.raw(0x1C, 0x2E); // FS . — выключить китайский режим (XPrinter и др.)
      this.raw(0x1B, 0x74, table & 0xFF);           // ESC t n — кодовая таблица
      this.raw(0x1B, 0x52, 0x00);                   // ESC R 0 — международный набор
    }
    raw(...a) { this.b.push(...a); return this; }
    text(s) { this.b.push(...this.enc(s)); return this; }
    ln(s = '') { return this.text(s).raw(0x0A); }
    align(a) { return this.raw(0x1B, 0x61, a === 'c' ? 1 : a === 'r' ? 2 : 0); }
    bold(on) { return this.raw(0x1B, 0x45, on ? 1 : 0); }
    size(w, h) { return this.raw(0x1D, 0x21, ((w - 1) << 4) | (h - 1)); }
    hr(c = '-') { return this.ln(c.repeat(this.cols)); }
    wrap(s, width = this.cols) {
      const out = []; let line = '';
      for (const w of String(s).split(/\s+/)) {
        if (!w) continue;
        if ((line + ' ' + w).trim().length <= width) line = (line + ' ' + w).trim();
        else { if (line) out.push(line); let x = w; while (x.length > width) { out.push(x.slice(0, width)); x = x.slice(width); } line = x; }
      }
      if (line) out.push(line);
      return out;
    }
    pair(a, b, width = this.cols) {
      a = String(a); b = String(b);
      if (a.length + b.length + 1 > width) { this.ln(a); return this.ln(' '.repeat(Math.max(0, width - b.length)) + b); }
      return this.ln(a + ' '.repeat(width - a.length - b.length) + b);
    }
    center(s) { this.align('c'); this.wrap(s).forEach(l => this.ln(l)); return this.align('l'); }
    finish(drawer) {
      const st = this.st;
      this.raw(0x1B, 0x64, Math.max(0, Math.min(10, +st.escFeed || 4))); // ESC d n — прогон
      if (st.escCut !== false) this.raw(0x1D, 0x56, 0x42, 0x00);         // GS V 66 0 — отрезка
      if (drawer && st.escDrawer) this.raw(0x1B, 0x70, 0x00, 0x19, 0xFA); // ESC p — денежный ящик
      return new Uint8Array(this.b);
    }
  }

  const m = (n) => U.money(n).replace(/\u202F/g, ' ');
  const q = (n) => U.qty(n).replace(/\u202F/g, ' ');

  function head(d, st) {
    d.align('c').bold(true).size(2, 2);
    d.wrap(st.shopName || 'Магазин', Math.floor(d.cols / 2)).forEach(l => d.ln(l));
    d.size(1, 1).bold(false);
    [st.legalName, st.inn ? 'ИНН ' + st.inn : '', st.address, st.phone ? 'Тел.: ' + st.phone : ''].filter(Boolean).forEach(x => d.wrap(x).forEach(l => d.ln(l)));
    d.align('l');
  }

  E.receipt = (sale) => {
    const st = S.settings(); const d = new Doc(st);
    const ret = sale.type === 'return';
    head(d, st); d.hr();
    d.align('c').bold(true).ln(`${ret ? 'ЧЕК ВОЗВРАТА' : 'ТОВАРНЫЙ ЧЕК'} № ${sale.no}`).bold(false);
    if (ret) d.ln(`по чеку № ${sale.refNo}`);
    d.align('l').pair(U.dateTime(sale.at), `Смена № ${sale.shiftNo || '-'}`).hr();
    for (const l of sale.lines) {
      d.wrap(l.name).forEach(x => d.ln(x));
      d.pair(`  ${q(l.qty)} ${l.unit} x ${m(l.price)}`, m(l.sum));
    }
    d.hr();
    if (sale.discount) { d.pair('Сумма без скидки', m(sale.subtotal)); d.pair('Скидка', '-' + m(sale.discount)); }
    d.bold(true).size(1, 2).pair(ret ? 'К ВОЗВРАТУ' : 'ИТОГО', m(sale.total)).size(1, 1).bold(false);
    const p = sale.pay;
    if (ret) d.pair(p.method === 'card' ? 'Возврат на карту' : 'Возврат наличными', m(sale.total));
    else {
      if (p.cash) d.pair('Наличные', m(p.given || p.cash));
      if (p.card) d.pair('Банковская карта', m(p.card));
      if (p.change) d.bold(true).pair('Сдача', m(p.change)).bold(false);
    }
    d.hr().pair('Кассир', sale.cashier || '');
    if (st.receiptFooter && !ret) { d.ln(); d.bold(true).center(st.receiptFooter).bold(false); }
    d.center('Нефискальный документ');
    return d.finish(!ret && p.cash > 0);
  };

  E.shiftReport = (shift, sum) => {
    const st = S.settings(); const d = new Doc(st); const t = sum || shift.totals;
    head(d, st); d.hr();
    d.align('c').bold(true).ln(shift.closedAt ? 'ОТЧЁТ О ЗАКРЫТИИ СМЕНЫ' : 'ПРОМЕЖУТОЧНЫЙ ОТЧЁТ').bold(false).ln(`Смена № ${shift.no}`).align('l').hr();
    d.pair('Открыта', U.dateTime(shift.openedAt));
    d.pair(shift.closedAt ? 'Закрыта' : 'Сформирован', U.dateTime(shift.closedAt || new Date()));
    d.pair('Кассир', shift.cashier || '').hr();
    d.pair('Чеков продажи', String(t.count)).pair('Выручка', m(t.gross)).pair('В т.ч. скидки', m(t.discount));
    d.pair('Чеков возврата', String(t.returns)).pair('Сумма возвратов', m(t.refunds)).hr('=');
    d.bold(true).pair('ИТОГО ЗА СМЕНУ', m(t.net)).bold(false).hr();
    d.pair('Наличные (продажи)', m(t.cash)).pair('Карта (продажи)', m(t.card));
    d.pair('Наличные (возвраты)', (t.refundCash ? '-' : '') + m(t.refundCash)).pair('Карта (возвраты)', (t.refundCard ? '-' : '') + m(t.refundCard)).hr();
    d.pair('Размен на начало', m(shift.openingCash || 0)).bold(true).pair('Наличных в кассе', m(t.cashInDrawer)).bold(false).hr();
    d.ln().ln('Кассир ____________________');
    return d.finish(false);
  };

  E.test = () => {
    const st = S.settings(); const d = new Doc(st);
    d.align('c').bold(true).size(2, 2).ln('FrontPOS Lite').size(1, 1).bold(false).ln('Пробная печать').align('l').hr();
    d.ln('Кириллица: АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ');
    d.ln('абвгдеёжзийклмнопрстуфхцчшщъыьэюя');
    d.ln('Ўзбек: Ўғил, Қизил, Ҳаво');
    d.pair('Ширина ленты', st.receiptWidth + ' мм').pair('Символов в строке', String(d.cols));
    d.pair('Кодировка', st.escEncoding === 'cp1251' ? 'Windows-1251' : 'CP866');
    d.pair('Кодовая таблица', String(st.escCodeTable !== '' && st.escCodeTable != null ? st.escCodeTable : TABLE[st.escEncoding] || 17));
    d.hr().pair('Итого', '12 500').ln().center('Если текст читается — всё настроено');
    return d.finish(true);
  };

  E.defaultTable = (enc) => TABLE[enc] || 17;
  window.E = E;
})();
