/* FrontPOS Lite — настройки: магазин, чек, печать, данные, о программе */
(function () {
  'use strict';
  const { esc, $, $$ } = U;
  let root = null;
  let tab = 'shop';
  const APP = window.native;

  const field = (id, label, val, attrs = '', hint = '') => `<div class="field"><label for="${id}">${label}</label><input class="input" id="${id}" data-k="${id}" value="${esc(val == null ? '' : val)}" ${attrs}>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  const sw = (id, label, on, hint = '') => `<label class="switch-row"><span><b>${label}</b>${hint ? `<span>${hint}</span>` : ''}</span><span class="switch"><input type="checkbox" data-k="${id}" ${on ? 'checked' : ''}><i></i></span></label>`;

  function render() {
    const st = S.settings();
    const tabs = [['shop', 'store', 'Магазин'], ['receipt', 'receipt', 'Чек и печать'], ['work', 'sliders-horizontal', 'Работа'], ['data', 'database', 'Данные'], ['about', 'info', 'О программе']];
    root.innerHTML = `<div class="page settings">
      <div class="page-head"><div><h1>Настройки</h1><div class="sub">Изменения сохраняются автоматически</div></div></div>
      <div class="set-layout"><nav class="set-nav">${tabs.map(([k, ic, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${icon(ic)}${n}</button>`).join('')}</nav>
      <div class="set-body" id="set-body"></div></div></div>`;
    U.on($('.page', root), 'click', '[data-tab]', (e, t) => { tab = t.dataset.tab; $$('.set-nav button', root).forEach(b => b.classList.toggle('on', b === t)); body(); });
    body();
  }

  function body() {
    const st = S.settings();
    const box = U.fresh($('#set-body', root));
    if (tab === 'shop') {
      box.innerHTML = `<div class="panel"><div class="panel-head"><h3>Реквизиты</h3></div><p class="muted" style="margin-top:0">Печатаются в чеках и документах.</p>
        <div class="grid-2">${field('shopName', 'Название магазина', st.shopName)}${field('legalName', 'Юридическое лицо', st.legalName, 'placeholder="ООО «…» или ИП …"')}
        ${field('inn', 'ИНН', st.inn, 'inputmode="numeric"')}${field('phone', 'Телефон', st.phone)}</div>
        ${field('address', 'Адрес', st.address)}</div>
        <div class="panel"><div class="panel-head"><h3>Ответственные лица</h3></div><p class="muted" style="margin-top:0">Подставляются в подписи документов и в чек.</p>
        <div class="grid-3">${field('director', 'Руководитель', st.director, 'placeholder="Фамилия И. О."')}${field('storekeeper', 'Кладовщик', st.storekeeper, 'placeholder="Фамилия И. О."')}${field('cashier', 'Кассир', st.cashier)}</div></div>`;
    } else if (tab === 'receipt') {
      const mode = st.printMode || 'driver';
      box.innerHTML = `<div class="panel"><div class="panel-head"><h3>Чек</h3><span class="grow"></span><button class="btn sm" id="r-prev">${icon('eye')}Образец чека</button></div>
        <div class="grid-2"><div class="field"><label>Ширина ленты</label><div class="seg" id="r-w"><button data-w="80" class="${+st.receiptWidth !== 58 ? 'on' : ''}">80 мм</button><button data-w="58" class="${+st.receiptWidth === 58 ? 'on' : ''}">58 мм</button></div></div>
        ${field('receiptFooter', 'Текст внизу чека', st.receiptFooter)}</div>
        ${sw('autoPrint', 'Печатать чек после оплаты', st.autoPrint, 'Можно отключить в окне оплаты для отдельного чека')}</div>
        <div class="panel"><div class="panel-head"><h3>Принтер чеков</h3></div>
        <div class="seg" id="r-mode" style="margin-bottom:12px"><button data-m="driver" class="${mode === 'driver' ? 'on' : ''}">${icon('printer')}Через драйвер</button><button data-m="raw" class="${mode === 'raw' ? 'on' : ''}">${icon('zap')}ESC/POS в принтер Windows</button><button data-m="net" class="${mode === 'net' ? 'on' : ''}">${icon('network')}ESC/POS по сети</button></div>
        <p class="muted" style="margin-top:0;font-size:13px">${mode === 'driver' ? 'Чек печатается как документ через окно печати Windows. Подходит для любого принтера.'
          : mode === 'raw' ? 'Команды отправляются прямо в очередь принтера Windows — без окна печати, мгновенно. Рекомендуется для термопринтеров (XPrinter, Rongta, Epson и др.).'
          : 'Команды отправляются на IP-адрес принтера (порт 9100) — для сетевых термопринтеров.'}</p>
        ${mode === 'raw' ? `<div class="row"><div class="field" style="flex:1"><label>Принтер</label><select class="select" id="r-printer"><option value="">Загрузка списка…</option></select></div><button class="btn" id="r-ref" style="align-self:flex-end" title="Обновить список">${icon('refresh-cw')}</button></div>` : ''}
        ${mode === 'net' ? `<div class="grid-2">${field('printerHost', 'IP-адрес принтера', st.printerHost, 'placeholder="192.168.1.100"')}${field('printerPort', 'Порт', st.printerPort, 'inputmode="numeric"')}</div>` : ''}
        ${mode !== 'driver' ? `<div class="grid-2"><div class="field"><label>Кодировка</label><select class="select" data-k="escEncoding"><option value="cp866" ${st.escEncoding !== 'cp1251' ? 'selected' : ''}>CP866 (DOS, рекомендуется)</option><option value="cp1251" ${st.escEncoding === 'cp1251' ? 'selected' : ''}>Windows-1251</option></select></div>
          ${field('escCodeTable', 'Номер кодовой таблицы', st.escCodeTable, `inputmode="numeric" placeholder="${E.defaultTable(st.escEncoding)}"`, `По умолчанию ${E.defaultTable(st.escEncoding)}. Если вместо букв «кракозябры» — попробуйте 7, 17, 46 или 59.`)}</div>
          <div class="grid-2">${field('escFeed', 'Прогон бумаги перед отрезкой, строк', st.escFeed, 'inputmode="numeric"')}<div></div></div>
          ${sw('escCut', 'Отрезать чек', st.escCut !== false)}
          ${sw('escNoKanji', 'Отключать китайский режим', st.escNoKanji !== false, 'Нужно для XPrinter и похожих принтеров — иначе печатаются иероглифы')}
          ${sw('escDrawer', 'Открывать денежный ящик', st.escDrawer, 'При оплате наличными, если ящик подключён к принтеру')}` : ''}
        <div class="row" style="margin-top:12px"><button class="btn primary" id="r-test">${icon('printer')}Пробная печать</button></div></div>`;
      U.on(box, 'click', '[data-w]', (e, t) => { set('receiptWidth', +t.dataset.w); });
      U.on(box, 'click', '[data-m]', (e, t) => { set('printMode', t.dataset.m); body(); });
      $('#r-prev', box).onclick = () => { const s = sample(); P.preview(P.receipt(s), 'Образец чека', { receipt: true, escpos: () => E.receipt(s) }); };
      $('#r-test', box).onclick = test;
      if (mode === 'raw') loadPrinters(box);
    } else if (tab === 'work') {
      box.innerHTML = `<div class="panel"><div class="panel-head"><h3>Продажа и остатки</h3></div>
        ${sw('allowNegative', 'Разрешить продажу в минус', st.allowNegative, 'Если товар пришёл, но приход ещё не оформлен. Отключите для строгого учёта.')}</div>
        <div class="panel"><div class="panel-head"><h3>Оформление</h3></div>
        <div class="seg" id="w-theme"><button data-t="light" class="${st.theme !== 'dark' ? 'on' : ''}">${icon('sun')}Светлая</button><button data-t="dark" class="${st.theme === 'dark' ? 'on' : ''}">${icon('moon')}Тёмная</button></div></div>
        <div class="panel"><div class="panel-head"><h3>Горячие клавиши кассы</h3></div><div class="keys">
          ${[['F2', 'Поиск / сканер'], ['F4', 'Количество'], ['F6', 'Скидка'], ['F7', 'Отложить чек'], ['F8', 'Очистить чек'], ['F9', 'Оплата'], ['Ctrl+1…6', 'Разделы программы'], ['Ctrl+S', 'Сохранить документ'], ['Ctrl+Enter', 'Провести документ']].map(([k, n]) => `<div><span class="kbd">${k}</span>${n}</div>`).join('')}</div></div>`;
      U.on(box, 'click', '[data-t]', (e, t) => { set('theme', t.dataset.t); App.applyTheme(); });
    } else if (tab === 'data') {
      box.innerHTML = `<div class="panel"><div class="panel-head"><h3>Резервная копия</h3></div>
        <p class="muted" style="margin-top:0">Программа каждый день сама сохраняет копию данных и хранит последние 30. Вы можете сохранить копию вручную — например, на флешку.</p>
        <div class="row wrap"><button class="btn primary" id="d-exp">${icon('download')}Сохранить копию в файл</button><button class="btn" id="d-imp">${icon('upload')}Восстановить из файла</button>
        ${APP ? `<button class="btn" id="d-dir">${icon('folder-open')}Открыть папку данных</button>` : ''}</div>
        ${APP ? `<div class="faint" id="d-path" style="margin-top:10px;font-size:12.5px"></div>` : ''}</div>
        <div class="panel"><div class="panel-head"><h3>Товары</h3></div><div class="row wrap"><button class="btn" id="d-csvi">${icon('file-up')}Импорт CSV</button><button class="btn" id="d-csve">${icon('file-down')}Экспорт CSV</button></div></div>
        <div class="panel danger-zone"><div class="panel-head"><h3>Сброс</h3></div><p class="muted" style="margin-top:0">Удаляет все товары, документы, чеки и настройки. Перед сбросом сохраните копию.</p>
        <button class="btn danger" id="d-reset">${icon('trash-2')}Удалить все данные</button></div>`;
      $('#d-exp', box).onclick = async () => { if (await App.saveText(`FrontPOS ${U.isoDay(new Date())}.json`, S.exportAll(), [{ name: 'Резервная копия', extensions: ['json'] }])) U.toast('Копия сохранена'); };
      $('#d-imp', box).onclick = async () => {
        const f = await App.openText([{ name: 'Резервная копия', extensions: ['json'] }]); if (!f) return;
        if (!await U.confirm('Восстановить данные?', 'Текущие данные будут заменены данными из файла.', 'Восстановить', true)) return;
        try { S.importAll(f.text); await S.flush(); U.toast('Данные восстановлены'); App.reload(); } catch (e) { U.toast(e.message, 'err'); }
      };
      $('#d-csvi', box).onclick = () => V.products.importCsv();
      $('#d-csve', box).onclick = () => V.products.exportCsv();
      const dir = $('#d-dir', box); if (dir) dir.onclick = () => APP.openDataDir();
      const pth = $('#d-path', box); if (pth) APP.dataDir().then(p => { pth.textContent = 'Папка данных: ' + p; }).catch(() => {});
      $('#d-reset', box).onclick = async () => {
        if (!await U.confirm('Удалить все данные?', 'Это действие нельзя отменить. Резервные копии в папке данных сохранятся.', 'Удалить всё', true)) return;
        const w = await U.prompt('Подтверждение', { text: true, label: 'Введите слово УДАЛИТЬ', ok: 'Удалить' });
        if (String(w || '').trim().toUpperCase() !== 'УДАЛИТЬ') return U.toast('Сброс отменён', 'info');
        await S.resetAll(); App.reload();
      };
    } else if (tab === 'about') {
      box.innerHTML = `<div class="panel about">
        <div class="about-head"><img src="assets/logo.svg" alt="" width="64" height="64"><div><h2>FrontPOS Lite</h2><div class="muted">Версия <span id="ab-v">${App.VERSION}</span> · касса для небольших магазинов</div></div></div>
        <p>Продажи, приход, возврат поставщику, списание, пересортица и переоценка — с печатными формами документов. Без фискализации и ЕГАИС, без интернета и подписок: данные хранятся на этом компьютере.</p>
        <div class="about-meta">
          <div><span class="faint">Автор</span><b>zyrvane</b></div>
          <div><span class="faint">Разработка</span><b class="ai">${icon('sparkles')}Сделано с помощью Claude AI</b></div>
          <div><span class="faint">Ядро</span><b>Rust · Tauri 2</b></div>
        </div>
        <div class="row wrap" style="margin-top:14px"><button class="btn" data-url="https://github.com/zyrvane/FrontPOS-Lite">${icon('code-xml')}Исходный код</button><button class="btn" data-url="https://zyrvane.github.io/FrontPOS-Lite/">${icon('globe')}Сайт программы</button></div></div>`;
      U.on(box, 'click', '[data-url]', (e, t) => App.openUrl(t.dataset.url));
    }
    // автосохранение полей
    U.on(box, 'input', 'input.input[data-k]', U.debounce((e, t) => set(t.dataset.k, t.value), 300));
    U.on(box, 'change', 'input.input[data-k]', (e, t) => set(t.dataset.k, t.value));
    U.on(box, 'change', 'input[type=checkbox][data-k]', (e, t) => set(t.dataset.k, t.checked));
    U.on(box, 'change', 'select[data-k]', (e, t) => { set(t.dataset.k, t.value); if (t.dataset.k === 'escEncoding') { set('escCodeTable', ''); body(); } });
  }

  const NUM = new Set(['printerPort', 'escFeed', 'receiptWidth']);
  function set(k, v) {
    const st = S.settings();
    if (NUM.has(k)) v = Math.round(U.parse(v));
    if (k === 'escCodeTable') v = String(v).trim() === '' ? '' : Math.max(0, Math.min(255, Math.round(U.parse(v))));
    if (st[k] === v) return;
    st[k] = v; S.touch('core');
    if (k === 'shopName') App.refreshBrand();
  }

  async function loadPrinters(box) {
    const sel = $('#r-printer', box); if (!sel) return;
    const st = S.settings();
    if (!APP) { sel.innerHTML = '<option value="">Доступно только в программе для Windows</option>'; return; }
    try {
      const list = await APP.listPrinters();
      sel.innerHTML = `<option value="">Выберите принтер</option>` + list.map(n => `<option ${n === st.receiptPrinter ? 'selected' : ''}>${esc(n)}</option>`).join('') +
        (st.receiptPrinter && !list.includes(st.receiptPrinter) ? `<option selected>${esc(st.receiptPrinter)}</option>` : '');
    } catch (e) { sel.innerHTML = `<option value="">${esc(String(e))}</option>`; }
    sel.onchange = () => set('receiptPrinter', sel.value);
    const r = $('#r-ref', box); if (r) r.onclick = () => loadPrinters(box);
  }

  async function test() {
    const st = S.settings();
    if (st.printMode === 'raw' || st.printMode === 'net') {
      try { await P.printRaw(E.test()); U.toast('Пробный чек отправлен на принтер'); }
      catch (e) { U.toast('Печать не выполнена: ' + esc(e.message || e), 'err', 6000); }
    } else { const s = sample(); P.print(P.receipt(s), { receipt: true }); }
  }

  function sample() {
    const p = S.products().slice(0, 3);
    const lines = (p.length ? p : [{ id: 'x', name: 'Товар для примера', unit: 'шт', price: 12500, cost: 0 }]).map((x, i) => ({ productId: x.id, name: x.name, unit: x.unit, barcode: '', qty: i + 1, price: x.price || 1000, cost: 0, sum: (i + 1) * (x.price || 1000), disc: 0 }));
    const total = lines.reduce((a, l) => a + l.sum, 0);
    return { id: 'sample', type: 'sale', no: 1, at: new Date().toISOString(), shiftNo: 1, cashier: S.settings().cashier, lines, subtotal: total, discount: 0, total, pay: { method: 'cash', cash: total, card: 0, given: Math.ceil(total / 10000) * 10000, change: Math.ceil(total / 10000) * 10000 - total }, returned: {} };
  }

  window.V = window.V || {};
  V.settings = {
    title: 'Настройки',
    mount(el) { root = el; render(); },
    unmount() { root = null; },
    refresh() { /* поля обновляются сами */ },
    open(t) { tab = t; if (root) render(); }
  };
})();
