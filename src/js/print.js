/* FrontPOS Lite — печатные формы: товарный чек, отчёт смены, документы А4 */
(function () {
  'use strict';
  const { esc, money, qty, dateLong, dateQuoted, dateTime } = U;
  const P = {};

  const FONTS = `
@font-face{font-family:'Manrope';font-weight:200 800;src:url('fonts/manrope-cyrillic-wght-normal.woff2') format('woff2-variations');unicode-range:U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116}
@font-face{font-family:'Manrope';font-weight:200 800;src:url('fonts/manrope-latin-wght-normal.woff2') format('woff2-variations');unicode-range:U+0000-00FF,U+2000-206F,U+2212}
@font-face{font-family:'Manrope';font-weight:200 800;src:url('fonts/manrope-cyrillic-ext-wght-normal.woff2') format('woff2-variations');unicode-range:U+0460-052F}
@font-face{font-family:'Manrope';font-weight:200 800;src:url('fonts/manrope-latin-ext-wght-normal.woff2') format('woff2-variations');unicode-range:U+0100-02BA}
@font-face{font-family:'PT Serif';font-weight:400;src:url('fonts/pt-serif-cyrillic-400-normal.woff2') format('woff2');unicode-range:U+0400-045F,U+2116}
@font-face{font-family:'PT Serif';font-weight:400;src:url('fonts/pt-serif-latin-400-normal.woff2') format('woff2');unicode-range:U+0000-00FF,U+2000-206F}
@font-face{font-family:'PT Serif';font-weight:700;src:url('fonts/pt-serif-cyrillic-700-normal.woff2') format('woff2');unicode-range:U+0400-045F,U+2116}
@font-face{font-family:'PT Serif';font-weight:700;src:url('fonts/pt-serif-latin-700-normal.woff2') format('woff2');unicode-range:U+0000-00FF,U+2000-206F}`;

  const wrap = (css, body, title) => `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>${esc(title || 'FrontPOS Lite')}</title><style>${FONTS}${css}</style></head><body>${body}</body></html>`;

  // ================= ЧЕК =================
  const receiptCss = (w) => `
@page{margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#fff}
body{width:${w === 58 ? 48 : 72}mm;margin:0 auto;padding:2mm 0 5mm;font-family:'Manrope',Arial,sans-serif;font-size:${w === 58 ? 10 : 11}px;color:#000;line-height:1.35;font-variant-numeric:tabular-nums}
.c{text-align:center}.r{text-align:right}.b{font-weight:800}
.shop{font-size:${w === 58 ? 14 : 16}px;font-weight:800;letter-spacing:-.01em}
.sm{font-size:.88em}
.hr{border-top:1px dashed #000;margin:6px 0}
.hr2{border-top:1.5px solid #000;margin:6px 0}
.ln{margin:4px 0}
.ln .n{font-weight:600}
.row{display:flex;justify-content:space-between;gap:8px}
.tot{font-size:${w === 58 ? 16 : 19}px;font-weight:800;margin:4px 0}
.title{font-weight:800;font-size:1.1em;margin:2px 0}
.note{font-size:.85em;margin-top:6px}
`;

  function receiptHead(st) {
    return `<div class="c"><div class="shop">${esc(st.shopName || 'Магазин')}</div>
      ${st.legalName ? `<div class="sm">${esc(st.legalName)}</div>` : ''}
      ${st.inn ? `<div class="sm">ИНН ${esc(st.inn)}</div>` : ''}
      ${st.address ? `<div class="sm">${esc(st.address)}</div>` : ''}
      ${st.phone ? `<div class="sm">Тел.: ${esc(st.phone)}</div>` : ''}</div>`;
  }

  P.receipt = (sale) => {
    const st = S.settings(); const w = +st.receiptWidth === 58 ? 58 : 80;
    const isRet = sale.type === 'return';
    const lines = sale.lines.map(l => `<div class="ln"><div class="n">${esc(l.name)}</div>
      <div class="row"><span>${qty(l.qty)} ${esc(l.unit)} × ${money(l.price)}</span><span class="b">${money(l.sum)}</span></div></div>`).join('');
    const pay = sale.pay;
    const payRows = isRet
      ? `<div class="row"><span>Возвращено ${pay.method === 'card' ? 'на карту' : 'наличными'}</span><span class="b">${money(sale.total)}</span></div>`
      : `${pay.cash ? `<div class="row"><span>Наличные</span><span>${money(pay.given || pay.cash)}</span></div>` : ''}
         ${pay.card ? `<div class="row"><span>Банковская карта</span><span>${money(pay.card)}</span></div>` : ''}
         ${pay.change ? `<div class="row b"><span>Сдача</span><span>${money(pay.change)}</span></div>` : ''}`;
    const body = `${receiptHead(st)}
      <div class="hr"></div>
      <div class="c title">${isRet ? 'Чек возврата' : 'Товарный чек'} № ${sale.no}</div>
      ${isRet ? `<div class="c sm">по чеку № ${sale.refNo}</div>` : ''}
      <div class="row sm"><span>${dateTime(sale.at)}</span><span>Смена № ${sale.shiftNo || '—'}</span></div>
      <div class="hr"></div>${lines}<div class="hr"></div>
      ${sale.discount ? `<div class="row"><span>Сумма без скидки</span><span>${money(sale.subtotal)}</span></div><div class="row"><span>Скидка</span><span>−${money(sale.discount)}</span></div>` : ''}
      <div class="row tot"><span>${isRet ? 'К возврату' : 'Итого'}</span><span>${money(sale.total)}</span></div>
      ${payRows}
      <div class="hr"></div>
      <div class="row sm"><span>Кассир</span><span>${esc(sale.cashier || '')}</span></div>
      ${st.receiptFooter && !isRet ? `<div class="c" style="margin-top:8px;font-weight:700">${esc(st.receiptFooter)}</div>` : ''}
      <div class="c note">Нефискальный документ</div>`;
    return wrap(receiptCss(w), body, 'Чек ' + sale.no);
  };

  P.shiftReport = (shift, sum) => {
    const st = S.settings(); const w = +st.receiptWidth === 58 ? 58 : 80;
    const t = sum || shift.totals;
    const row = (a, b, bold) => `<div class="row ${bold ? 'b' : ''}"><span>${a}</span><span>${b}</span></div>`;
    const body = `${receiptHead(st)}<div class="hr"></div>
      <div class="c title">${shift.closedAt ? 'Отчёт о закрытии смены' : 'Промежуточный отчёт'}</div>
      <div class="c">Смена № ${shift.no}</div>
      <div class="hr"></div>
      ${row('Открыта', dateTime(shift.openedAt))}
      ${shift.closedAt ? row('Закрыта', dateTime(shift.closedAt)) : row('Сформирован', dateTime(new Date()))}
      ${row('Кассир', esc(shift.cashier || ''))}
      <div class="hr"></div>
      ${row('Чеков продажи', t.count)}
      ${row('Выручка', money(t.gross))}
      ${row('В том числе скидки', money(t.discount))}
      ${row('Чеков возврата', t.returns)}
      ${row('Сумма возвратов', money(t.refunds))}
      <div class="hr2"></div>
      ${row('Итого за смену', money(t.net), true)}
      <div class="hr"></div>
      ${row('Наличные (продажи)', money(t.cash))}
      ${row('Карта (продажи)', money(t.card))}
      ${row('Наличные (возвраты)', (t.refundCash ? '−' : '') + money(t.refundCash))}
      ${row('Карта (возвраты)', (t.refundCard ? '−' : '') + money(t.refundCard))}
      <div class="hr"></div>
      ${row('Размен на начало', money(shift.openingCash || 0))}
      ${row('Наличных в кассе', money(t.cashInDrawer), true)}
      <div class="hr"></div>
      <div style="margin-top:14px">Кассир ____________________</div>
      <div class="c note">Нефискальный документ</div>`;
    return wrap(receiptCss(w), body, 'Смена ' + shift.no);
  };

  // ================= ДОКУМЕНТЫ А4 =================
  const docCss = `
@page{size:A4;margin:13mm 12mm 16mm 18mm}
*{box-sizing:border-box}
html,body{margin:0;background:#fff}
body{font-family:'Manrope',Arial,sans-serif;font-size:9.6pt;color:#111;line-height:1.38;font-variant-numeric:tabular-nums;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{max-width:180mm;margin:0 auto}
.top{display:flex;justify-content:space-between;gap:16mm;align-items:flex-start;padding-bottom:3.5mm;border-bottom:1.6pt solid #14212e}
.org .n{font-weight:800;font-size:11pt;letter-spacing:-.01em}
.org .d{color:#333;font-size:8.6pt}
.code{text-align:right;font-size:8pt;color:#444;white-space:nowrap}
.code b{display:block;font-size:9pt;color:#111}
.approve{font-size:9pt;min-width:62mm}
.approve .h{font-weight:800;letter-spacing:.06em;margin-bottom:2mm}
.approve .l{margin-top:4mm;border-bottom:.6pt solid #111;height:5mm}
.approve .s{font-size:7.6pt;color:#555;display:flex;justify-content:space-between}
h1{font-family:'PT Serif',Georgia,serif;font-size:16pt;text-align:center;margin:7mm 0 0;font-weight:700;letter-spacing:.01em}
.date{text-align:center;font-family:'PT Serif',Georgia,serif;font-size:11pt;margin:1mm 0 6mm}
.kv{width:100%;border-collapse:collapse;margin-bottom:5mm}
.kv td{padding:1.1mm 0;vertical-align:top}
.kv td.k{width:38mm;color:#444}
.kv td.v{font-weight:650;border-bottom:.5pt solid #bbb}
table.lines{width:100%;border-collapse:collapse;font-size:9pt}
table.lines th,table.lines td{border:.6pt solid #222;padding:1.4mm 1.8mm;vertical-align:top}
table.lines th{background:#eef1f5;font-weight:700;font-size:8.2pt;text-align:center;line-height:1.2}
table.lines td.n{text-align:center;color:#333;width:8mm}
table.lines td.r{text-align:right;white-space:nowrap}
table.lines td.c{text-align:center}
table.lines tr.total td{font-weight:800;background:#f6f7f9}
table.lines tr.sub th{font-size:7.6pt;font-weight:600}
table.lines thead{display:table-header-group}
table.lines tr{page-break-inside:avoid}
.sumline{margin-top:4mm}
.words{font-family:'PT Serif',Georgia,serif;font-style:italic;font-size:10.5pt;margin-top:1.5mm}
.note{margin-top:3mm;font-size:9pt}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:9mm 16mm;margin-top:11mm;page-break-inside:avoid}
.sign.one{grid-template-columns:1fr}
.sg .t{font-weight:700;margin-bottom:6mm}
.sg .line{display:flex;gap:4mm;align-items:flex-end}
.sg .line span{flex:1;border-bottom:.6pt solid #111;height:5mm;position:relative}
.sg .line span.w{flex:1.6}
.sg .line span i{position:absolute;bottom:.6mm;left:1mm;font-style:normal;font-size:8.6pt}
.sg .cap{display:flex;gap:4mm;font-size:7pt;color:#666}
.sg .cap span{flex:1;text-align:center}
.sg .cap span.w{flex:1.6}
.mp{margin-top:5mm;font-size:8.5pt;color:#444}
.foot{margin-top:10mm;padding-top:2mm;border-top:.5pt solid #ccc;font-size:7pt;color:#888;display:flex;justify-content:space-between}
.diffbox{margin-top:4mm;border:.6pt solid #222;padding:2.5mm 3.5mm;display:flex;justify-content:space-between;font-weight:700}
`;

  function orgBlock(st) {
    const name = st.legalName || st.shopName;
    return `<div class="org"><div class="n">${esc(name)}</div>
      ${st.legalName && st.shopName ? `<div class="d">${/^магазин/i.test(st.shopName.trim()) ? esc(st.shopName) : 'Магазин ' + (/[«"]/.test(st.shopName) ? esc(st.shopName) : '«' + esc(st.shopName) + '»')}</div>` : ''}
      <div class="d">${[st.inn ? 'ИНН ' + esc(st.inn) : '', esc(st.address || ''), st.phone ? 'тел. ' + esc(st.phone) : ''].filter(Boolean).join(', ')}</div></div>`;
  }
  const approveBlock = (st) => `<div class="approve"><div class="h">УТВЕРЖДАЮ</div>
    <div>Руководитель</div><div class="l"></div><div class="s"><span>подпись</span><span>${esc(st.director || 'Ф.И.О.')}</span></div>
    <div style="margin-top:2mm">«____» ________________ 20___ г.</div></div>`;

  const sig = (title, role, name) => `<div class="sg"><div class="t">${title}</div>
    <div class="line"><span>${role ? `<i>${esc(role)}</i>` : ''}</span><span></span><span class="w">${name ? `<i>${esc(name)}</i>` : ''}</span></div>
    <div class="cap"><span>должность</span><span>подпись</span><span class="w">расшифровка подписи</span></div></div>`;

  const qtyUnit = (p, q) => `${qty(q)}`;

  P.doc = (d) => {
    const st = S.settings();
    const T = S.DOC_TYPES[d.type];
    const no = S.docNo(d);
    const tot = S.docTotals(d);
    const sup = d.supplierId ? S.supplier(d.supplierId) : null;
    const pr = (id) => S.product(id) || { name: '(удалённый товар)', unit: '', barcode: '' };
    let top, title, kv = '', table = '', after = '', signs = '';
    const supText = sup ? `${esc(sup.name)}${sup.inn ? ', ИНН ' + esc(sup.inn) : ''}${sup.address ? ', ' + esc(sup.address) : ''}` : '—';
    const shopText = `${esc(st.legalName || st.shopName)}${st.inn ? ', ИНН ' + esc(st.inn) : ''}${st.address ? ', ' + esc(st.address) : ''}`;
    const sumLine = (count, sum) => `<div class="sumline">Всего наименований ${count}, на сумму <b>${money(sum, true)} сум</b></div>
      <div class="words">${U.moneyWords(sum)}</div>`;

    if (d.type === 'in' || d.type === 'ret' || d.type === 'wo') {
      const showRetail = d.type === 'in' && d.lines.some(l => l.price > 0);
      const rows = d.lines.map((l, i) => {
        const p = pr(l.productId);
        return `<tr><td class="n">${i + 1}</td><td>${esc(p.name)}${p.barcode && !p.barcode.includes('#') ? `<div style="font-size:7.4pt;color:#666">${esc(p.barcode)}</div>` : ''}</td>
          <td class="c">${esc(p.unit)}</td><td class="r">${qtyUnit(p, l.qty)}</td><td class="r">${money(l.cost, true)}</td><td class="r">${money(l.qty * l.cost, true)}</td>
          ${showRetail ? `<td class="r">${l.price ? money(l.price, true) : ''}</td>` : ''}</tr>`;
      }).join('');
      table = `<table class="lines"><thead><tr><th>№</th><th>Наименование товара</th><th style="width:14mm">Ед. изм.</th><th style="width:20mm">Кол-во</th>
        <th style="width:25mm">${d.type === 'wo' ? 'Учётная цена' : 'Цена'}</th><th style="width:28mm">Сумма</th>${showRetail ? '<th style="width:24mm">Цена продажи</th>' : ''}</tr></thead>
        <tbody>${rows}<tr class="total"><td></td><td>Итого</td><td></td><td class="r">${qty(tot.qty)}</td><td></td><td class="r">${money(tot.sum, true)}</td>${showRetail ? '<td></td>' : ''}</tr></tbody></table>`;
      after = sumLine(d.lines.length, tot.sum);
    }

    if (d.type === 'in') {
      top = `<div class="top">${orgBlock(st)}<div class="code"><b>${no}</b>Приход товаров</div></div>`;
      title = `Приходная накладная № ${no}`;
      kv = `<table class="kv"><tr><td class="k">Поставщик</td><td class="v">${supText}</td></tr>
        <tr><td class="k">Получатель</td><td class="v">${shopText}</td></tr>
        ${d.supplierDocNo ? `<tr><td class="k">Документ поставщика</td><td class="v">№ ${esc(d.supplierDocNo)}</td></tr>` : ''}
        ${d.comment ? `<tr><td class="k">Примечание</td><td class="v">${esc(d.comment)}</td></tr>` : ''}</table>`;
      signs = `<div class="sign">${sig('Сдал (поставщик)', '', '')}${sig('Принял (получатель)', 'Кладовщик', st.storekeeper)}</div>
        <div class="sign"><div class="mp">М.П.</div><div class="mp">М.П.</div></div>`;
    } else if (d.type === 'ret') {
      top = `<div class="top">${orgBlock(st)}<div class="code"><b>${no}</b>Возврат поставщику</div></div>`;
      title = `Возвратная накладная № ${no}`;
      kv = `<table class="kv"><tr><td class="k">Отправитель</td><td class="v">${shopText}</td></tr>
        <tr><td class="k">Получатель (поставщик)</td><td class="v">${supText}</td></tr>
        ${d.basis ? `<tr><td class="k">Основание</td><td class="v">${esc(d.basis)}</td></tr>` : ''}
        <tr><td class="k">Причина возврата</td><td class="v">${esc(d.comment || '—')}</td></tr></table>`;
      signs = `<div class="sign">${sig('Отпустил (магазин)', 'Кладовщик', st.storekeeper)}${sig('Получил (представитель поставщика)', '', '')}</div>
        <div class="sign"><div class="mp">М.П.</div><div class="mp">М.П.</div></div>`;
    } else if (d.type === 'wo') {
      top = `<div class="top">${orgBlock(st)}${approveBlock(st)}</div>`;
      title = `Акт о списании товаров № ${no}`;
      kv = `<table class="kv"><tr><td class="k">Причина списания</td><td class="v">${esc(d.reason || '—')}</td></tr>
        ${d.comment ? `<tr><td class="k">Обстоятельства</td><td class="v">${esc(d.comment)}</td></tr>` : ''}</table>
        <p style="margin:0 0 4mm">Комиссия в составе нижеподписавшихся произвела осмотр и установила, что перечисленные ниже товары
        не пригодны к реализации и подлежат списанию.</p>`;
      after += `<p class="note">Заключение комиссии: товары, указанные в акте, списать с учёта и утилизировать в установленном порядке.</p>`;
      signs = `<div class="sign one">${sig('Председатель комиссии', '', st.director)}${sig('Члены комиссии', '', '')}${sig('', '', '')}${sig('Материально ответственное лицо', 'Кладовщик', st.storekeeper)}</div>`;
    } else if (d.type === 'rg') {
      top = `<div class="top">${orgBlock(st)}${approveBlock(st)}</div>`;
      title = `Акт пересортицы товаров № ${no}`;
      const rows = d.lines.map((l, i) => {
        const a = pr(l.fromId), b = pr(l.toId);
        const sa = l.fromQty * l.fromCost, sb = l.toQty * l.toCost;
        return `<tr><td class="n">${i + 1}</td><td>${esc(a.name)}</td><td class="c">${esc(a.unit)}</td><td class="r">${qty(l.fromQty)}</td><td class="r">${money(l.fromCost, true)}</td><td class="r">${money(sa, true)}</td>
          <td>${esc(b.name)}</td><td class="c">${esc(b.unit)}</td><td class="r">${qty(l.toQty)}</td><td class="r">${money(l.toCost, true)}</td><td class="r">${money(sb, true)}</td>
          <td class="r">${money(sb - sa, true)}</td></tr>`;
      }).join('');
      kv = `${d.comment ? `<table class="kv"><tr><td class="k">Обстоятельства</td><td class="v">${esc(d.comment)}</td></tr></table>` : ''}
        <p style="margin:0 0 4mm">Комиссия установила пересортицу: недостача одних товаров возникла вследствие ошибочного учёта или
        отпуска вместо них других, сходных по наименованию товаров, по которым выявлены излишки.</p>`;
      table = `<table class="lines" style="font-size:8.2pt"><thead>
        <tr><th rowspan="2">№</th><th colspan="5">Недостача (списывается)</th><th colspan="5">Излишек (приходуется)</th><th rowspan="2" style="width:20mm">Разница, сум</th></tr>
        <tr class="sub"><th>Наименование</th><th>Ед.</th><th>Кол-во</th><th>Цена</th><th>Сумма</th><th>Наименование</th><th>Ед.</th><th>Кол-во</th><th>Цена</th><th>Сумма</th></tr></thead>
        <tbody>${rows}<tr class="total"><td></td><td colspan="2">Итого</td><td class="r">${qty(tot.qty)}</td><td></td><td class="r">${money(tot.sumFrom, true)}</td>
        <td colspan="2"></td><td class="r">${qty(d.lines.reduce((a, l) => a + (+l.toQty || 0), 0))}</td><td></td><td class="r">${money(tot.sumTo, true)}</td><td class="r">${money(tot.diff, true)}</td></tr></tbody></table>`;
      const dtext = tot.diff === 0 ? 'Стоимость недостачи и излишков совпадает' : tot.diff > 0 ? 'Излишек по стоимости превышает недостачу на' : 'Недостача по стоимости превышает излишек на';
      after = `<div class="diffbox"><span>${dtext}</span><span>${tot.diff === 0 ? '' : money(Math.abs(tot.diff), true) + ' сум'}</span></div>
        ${tot.diff !== 0 ? `<div class="words">${U.moneyWords(Math.abs(tot.diff))}</div>` : ''}
        <p class="note">Заключение комиссии: произвести взаимозачёт недостачи и излишков в количестве, указанном в акте.</p>`;
      signs = `<div class="sign one">${sig('Председатель комиссии', '', st.director)}${sig('Члены комиссии', '', '')}${sig('Материально ответственное лицо', 'Кладовщик', st.storekeeper)}</div>`;
    }

    if (d.type === 'rv') {
      top = `<div class="top">${orgBlock(st)}${approveBlock(st)}</div>`;
      title = `Акт переоценки товаров № ${no}`;
      const rows = d.lines.map((l, i) => {
        const p = pr(l.productId);
        const q = d.status === 'posted' ? l.qty : p.stock;
        const op = d.status === 'posted' ? l.oldPrice : p.price;
        return `<tr><td class="n">${i + 1}</td><td>${esc(p.name)}</td><td class="c">${esc(p.unit)}</td><td class="r">${qty(q)}</td>
          <td class="r">${money(op, true)}</td><td class="r">${money(l.price, true)}</td><td class="r">${money(q * op, true)}</td><td class="r">${money(q * l.price, true)}</td><td class="r">${money(q * (l.price - op), true)}</td></tr>`;
      });
      const sOld = d.lines.reduce((a, l) => { const p = pr(l.productId); const q = d.status === 'posted' ? l.qty : (p.stock || 0); return a + q * (d.status === 'posted' ? l.oldPrice : (p.price || 0)); }, 0);
      const sNew = d.lines.reduce((a, l) => { const p = pr(l.productId); const q = d.status === 'posted' ? l.qty : (p.stock || 0); return a + q * l.price; }, 0);
      const diff = sNew - sOld;
      kv = `${d.comment ? `<table class="kv"><tr><td class="k">Основание</td><td class="v">${esc(d.comment)}</td></tr></table>` : ''}
        <p style="margin:0 0 4mm">Комиссия произвела переоценку товаров, находящихся в магазине, и установила новые розничные цены согласно перечню.</p>`;
      table = `<table class="lines" style="font-size:8.6pt"><thead><tr><th>№</th><th>Наименование товара</th><th style="width:11mm">Ед.</th><th style="width:16mm">Остаток</th>
        <th style="width:20mm">Старая цена</th><th style="width:20mm">Новая цена</th><th style="width:24mm">Сумма по старой</th><th style="width:24mm">Сумма по новой</th><th style="width:22mm">Разница</th></tr></thead>
        <tbody>${rows.join('')}<tr class="total"><td></td><td colspan="5">Итого</td><td class="r">${money(sOld, true)}</td><td class="r">${money(sNew, true)}</td><td class="r">${money(diff, true)}</td></tr></tbody></table>`;
      after = `<div class="diffbox"><span>${diff === 0 ? 'Стоимость остатков не изменилась' : diff > 0 ? 'Дооценка остатков' : 'Уценка остатков'}</span><span>${diff === 0 ? '' : money(Math.abs(diff), true) + ' сум'}</span></div>
        ${diff !== 0 ? `<div class="words">${U.moneyWords(Math.abs(diff))}</div>` : ''}`;
      signs = `<div class="sign one">${sig('Председатель комиссии', '', st.director)}${sig('Члены комиссии', '', '')}${sig('Материально ответственное лицо', 'Кладовщик', st.storekeeper)}</div>`;
    }

    const status = d.status === 'posted' ? '' : '<div style="text-align:center;color:#b00;font-size:8.5pt;margin-top:-4mm;margin-bottom:4mm">Черновик — документ не проведён</div>';
    const body = `<div class="sheet">${top}<h1>${title}</h1><div class="date">от ${dateLong(d.date)}</div>${status}${kv}${table}${after}${signs}</div>
      <div class="foot"><span>${no}</span><span>Сформировано в FrontPOS Lite ${dateTime(new Date())}</span></div>`;
    return wrap(docCss, body, `${T.title} ${no}`);
  };

  P.stockList = (products) => {
    const st = S.settings();
    let sc = 0, sr = 0;
    const rows = products.map((p, i) => {
      sc += p.stock * p.cost; sr += p.stock * p.price;
      const c = S.category(p.categoryId);
      return `<tr><td class="n">${i + 1}</td><td>${esc(p.name)}</td><td>${esc(c ? c.name : '')}</td><td class="c">${esc(p.unit)}</td><td class="r">${qty(p.stock)}</td><td class="r">${money(p.cost, true)}</td><td class="r">${money(p.price, true)}</td><td class="r">${money(p.stock * p.cost, true)}</td></tr>`;
    }).join('');
    const body = `<div class="sheet"><div class="top">${orgBlock(st)}<div class="code"><b>Остатки</b>на ${dateTime(new Date())}</div></div>
      <h1>Ведомость остатков товаров</h1><div class="date">на ${dateLong(new Date())}</div>
      <table class="lines"><thead><tr><th>№</th><th>Наименование</th><th>Категория</th><th>Ед.</th><th>Остаток</th><th>Закуп. цена</th><th>Цена продажи</th><th>Сумма по закупу</th></tr></thead>
      <tbody>${rows}<tr class="total"><td></td><td colspan="6">Итого (в ценах продажи: ${money(sr, true)})</td><td class="r">${money(sc, true)}</td></tr></tbody></table>
      <div class="sign" style="margin-top:9mm">${sig('Ответственное лицо', 'Кладовщик', st.storekeeper)}</div></div>
      <div class="foot"><span>Ведомость остатков</span><span>Сформировано в FrontPOS Lite ${dateTime(new Date())}</span></div>`;
    return wrap(docCss, body, 'Остатки товаров');
  };

  // ================= Вывод =================
  const nat = () => window.native || null;
  P.canPdf = () => false;

  /** Печать HTML через системный диалог (WebView). Для чека — точный размер ленты. */
  function printHtml(html, opts = {}) {
    return new Promise((resolve) => {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0;visibility:hidden';
      document.body.appendChild(f);
      f.srcdoc = html;
      f.onload = async () => {
        const d = f.contentDocument;
        try { if (d.fonts) await d.fonts.ready; } catch (_) { /* */ }
        if (opts.receipt) {
          const w = +S.settings().receiptWidth === 58 ? 58 : 80;
          const h = Math.ceil(d.body.getBoundingClientRect().height * 25.4 / 96) + 6;
          const st = d.createElement('style');
          st.textContent = `@page{size:${w}mm ${Math.max(h, 60)}mm;margin:0}`;
          d.head.appendChild(st);
        }
        f.contentWindow.focus(); f.contentWindow.print();
        setTimeout(() => { f.remove(); resolve(); }, 1500);
      };
    });
  }

  /** ESC/POS напрямую в принтер (без драйвера): Windows-очередь или сеть */
  P.printRaw = async (bytes) => {
    const st = S.settings(); const n = nat();
    if (!n || !n.printRaw) throw new Error('Прямая печать доступна только в программе для Windows');
    if (st.printMode === 'net') {
      if (!st.printerHost) throw new Error('Укажите IP-адрес принтера в настройках');
      return n.printNet(st.printerHost, +st.printerPort || 9100, Array.from(bytes));
    }
    if (!st.receiptPrinter) throw new Error('Выберите принтер чеков в настройках');
    return n.printRaw(st.receiptPrinter, Array.from(bytes));
  };

  /**
   * opts.receipt — печать на ленту; opts.escpos — функция, возвращающая байты ESC/POS
   * (используется в режимах raw/net, иначе — печать HTML через драйвер)
   */
  P.print = async (html, opts = {}) => {
    const st = S.settings();
    if (opts.receipt && opts.escpos && (st.printMode === 'raw' || st.printMode === 'net')) {
      try { await P.printRaw(opts.escpos()); }
      catch (e) { U.toast('Печать не выполнена: ' + U.esc(e.message || e), 'err', 6000); }
      return;
    }
    await printHtml(html, opts);
  };

  /** Окно предпросмотра с кнопкой печати */
  P.preview = (html, title, opts = {}) => {
    const narrow = !!opts.receipt;
    const st = S.settings();
    const raw = narrow && opts.escpos && (st.printMode === 'raw' || st.printMode === 'net');
    U.modal({
      title: title || 'Предпросмотр', size: narrow ? '' : 'xwide',
      body: `<iframe class="preview-frame" style="${narrow ? 'background:#e9edf1' : ''}"></iframe>`,
      foot: `<span class="faint grow" style="font-size:12.5px">${narrow ? (raw ? 'Прямая печать ESC/POS, лента ' : 'Ширина ленты ') + st.receiptWidth + ' мм' : 'Формат А4 · для PDF выберите принтер «Microsoft Print to PDF»'}</span>
        <button class="btn primary" data-print>${icon('printer')}Печать</button>`,
      onMount: (el) => {
        const fr = U.$('iframe', el);
        fr.srcdoc = html;
        fr.onload = () => {
          const d = fr.contentDocument;
          const s = d.createElement('style');
          s.textContent = narrow
            ? 'html{background:#e9edf1}body{margin:16px auto;padding:3mm 4mm 6mm;box-sizing:content-box;background:#fff;box-shadow:0 6px 24px rgba(0,0,0,.18)}'
            : 'html{background:#8a96a3}body{background:#fff;width:210mm;min-height:297mm;margin:14px auto;padding:13mm 12mm 16mm 18mm;box-shadow:0 8px 30px rgba(0,0,0,.25)}';
          d.head.appendChild(s);
        };
        U.$('[data-print]', el).onclick = () => { P.print(html, opts); };
        setTimeout(() => U.$('[data-print]', el).focus(), 50);
      }
    });
  };

  window.P = P;
})();
