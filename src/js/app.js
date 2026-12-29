/* FrontPOS Lite — оболочка приложения: навигация, заголовок окна, смена, тема, первый запуск */
(function () {
  'use strict';
  const { esc, $, $$ } = U;
  const NAT = window.native;

  const NAV = [
    { id: 'dashboard', icon: 'layout-dashboard', label: 'Обзор' },
    { id: 'pos', icon: 'shopping-cart', label: 'Касса' },
    { id: 'products', icon: 'package', label: 'Товары' },
    { id: 'docs', icon: 'file-text', label: 'Документы' },
    { id: 'sales', icon: 'receipt', label: 'Продажи' },
    { id: 'settings', icon: 'settings', label: 'Настройки' }
  ];

  const WIN_ICONS = {
    min: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5h8"/></svg>',
    max: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.2" y="2.2" width="7.6" height="7.6" rx="1.2"/></svg>',
    restore: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="3.8" width="6.2" height="6.2" rx="1.1"/><path d="M4 3.6V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-.6"/></svg>',
    close: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>'
  };

  const App = { VERSION: '2.0.0', current: null };
  let viewEl = null;

  const winControls = () => NAT ? `<div class="win-ctl" role="group" aria-label="Окно">
      <button data-win="min" title="Свернуть">${WIN_ICONS.min}</button>
      <button data-win="max" title="Развернуть">${WIN_ICONS.max}</button>
      <button data-win="close" class="close" title="Закрыть">${WIN_ICONS.close}</button></div>` : '';

  function bindWin(root) {
    if (!NAT) return;
    U.on(root, 'click', '[data-win]', async (e, t) => {
      const a = t.dataset.win;
      if (a === 'min') NAT.minimize();
      else if (a === 'max') { await NAT.toggleMaximize(); syncMax(); }
      else if (a === 'close') quit();
    });
    $$('[data-tauri-drag-region]', root).forEach(el => el.addEventListener('dblclick', (e) => { if (e.target === el) NAT.toggleMaximize().then(syncMax); }));
  }
  async function syncMax() {
    if (!NAT) return;
    try {
      const m = await NAT.isMaximized();
      document.documentElement.classList.toggle('maximized', m);
      $$('[data-win="max"]').forEach(b => { b.innerHTML = m ? WIN_ICONS.restore : WIN_ICONS.max; b.title = m ? 'Восстановить' : 'Развернуть'; });
    } catch (e) { /* */ }
  }
  let quitting = false;
  async function quit() {
    if (quitting) return; quitting = true;
    try { await S.flush(); } catch (e) { /* */ }
    NAT.close();
  }

  // ---------- Каркас ----------
  function shell() {
    document.body.innerHTML = `<div class="app">
      <aside class="rail">
        <div class="brand" data-tauri-drag-region><img src="assets/logo.svg" alt="" width="34" height="34"><div class="bt"><b>FrontPOS</b><span>Lite</span></div></div>
        <nav><span class="nav-ind"></span>${NAV.map((n, i) => `<button class="nav-item" data-go="${n.id}" title="${n.label} (Ctrl+${i + 1})">${icon(n.icon)}<span>${n.label}</span></button>`).join('')}</nav>
        <div class="rail-foot"><div class="shop-name" id="shop-name"></div><button class="nav-item sm" id="theme-t" title="Сменить тему">${icon('moon')}<span>Тема</span></button></div>
      </aside>
      <div class="main">
        <header class="topbar" data-tauri-drag-region>
          <div class="tb-title" data-tauri-drag-region id="tb-title"></div>
          <span class="grow" data-tauri-drag-region></span>
          <button class="shift-chip" id="shift-chip"></button>
          <div class="clock num" id="clock" data-tauri-drag-region></div>
          ${winControls()}
        </header>
        <main class="view-wrap"><div class="view" id="view"></div></main>
      </div></div>`;
    U.on($('.rail'), 'click', '[data-go]', (e, t) => App.go(t.dataset.go));
    $('#theme-t').onclick = () => { const st = S.settings(); st.theme = st.theme === 'dark' ? 'light' : 'dark'; S.touch('core'); App.applyTheme(); };
    $('#shift-chip').onclick = () => { App.go('sales'); };
    bindWin(document.body);
    viewEl = $('#view');
    tick(); setInterval(tick, 15000);
    App.refreshBrand(); App.refreshShift(); syncMax();
  }
  function tick() { const c = $('#clock'); if (c) c.innerHTML = `${U.time(new Date())}<span>${U.date(new Date())}</span>`; }

  App.go = (id) => {
    if (!V[id]) id = 'dashboard';
    if (App.current && V[App.current].unmount) V[App.current].unmount();
    App.current = id;
    const fresh = document.createElement('div'); fresh.className = 'view enter'; fresh.id = 'view';
    viewEl.replaceWith(fresh); viewEl = fresh;
    $$('.rail .nav-item[data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === id));
    $('#tb-title').textContent = V[id].title;
    V[id].mount(viewEl);
    if (window.M) { M.nav(); M.segs(viewEl); }
    setTimeout(() => viewEl.classList.remove('enter'), 400);
    try { sessionStorage.setItem('fp-view', id); } catch (e) { /* */ }
  };

  App.refreshShift = () => {
    const c = $('#shift-chip'); if (!c) return;
    const sh = S.core.shift;
    if (sh) {
      const sum = S.shiftSummary(sh);
      c.className = 'shift-chip open';
      c.innerHTML = `<span class="dot live"></span>Смена № ${sh.no}<b class="num">${U.money(sum.net)}</b>`;
      c.title = 'Смена открыта ' + U.dateTime(sh.openedAt);
    } else { c.className = 'shift-chip'; c.innerHTML = `<span class="dot"></span>Смена закрыта`; c.title = 'Смена откроется при первой продаже'; }
  };
  App.refreshBrand = () => { const n = $('#shop-name'); if (n) n.textContent = S.settings().shopName || ''; };
  App.applyTheme = () => {
    const dark = S.settings().theme === 'dark';
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('frontpos-lite:theme', JSON.stringify(dark ? 'dark' : 'light')); } catch (e) { /* */ }
    const t = $('#theme-t'); if (t) t.innerHTML = `${icon(dark ? 'sun' : 'moon')}<span>${dark ? 'Светлая' : 'Тёмная'}</span>`;
  };
  App.reload = () => location.reload();

  // ---------- Файлы ----------
  App.saveText = async (name, text, filters) => {
    if (NAT) { try { return await NAT.saveText(name, text, filters); } catch (e) { U.toast('Не удалось сохранить: ' + esc(e), 'err'); return false; } }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    return true;
  };
  App.openText = async (filters) => {
    if (NAT) { try { return await NAT.openText(filters); } catch (e) { U.toast('Не удалось открыть файл: ' + esc(e), 'err'); return null; } }
    return new Promise((res) => {
      const i = document.createElement('input'); i.type = 'file';
      i.accept = (filters || []).flatMap(f => f.extensions.map(x => '.' + x)).join(',');
      i.onchange = () => { const f = i.files[0]; if (!f) return res(null); const r = new FileReader(); r.onload = () => res({ name: f.name, text: r.result }); r.readAsText(f); };
      i.click();
    });
  };
  App.openUrl = (url) => { if (NAT) NAT.openUrl(url); else window.open(url, '_blank', 'noopener'); };

  // ---------- Первый запуск ----------
  function welcome() {
    return new Promise((resolve) => {
      document.body.innerHTML = `<div class="welcome">
        <div class="welcome-drag" data-tauri-drag-region>${winControls()}</div>
        <div class="wc-card">
          <img src="assets/logo.svg" alt="" width="72" height="72" class="wc-logo">
          <h1>FrontPOS Lite</h1>
          <p class="lead">Касса для небольшого магазина: продажи, приход, возвраты, списание, пересортица и переоценка — с аккуратными печатными документами.</p>
          <div class="wc-form">
            <div class="field"><label for="wc-name">Название магазина</label><input class="input big-input" id="wc-name" placeholder="Например, Магазин «Мадина»" autocomplete="off"></div>
            <div class="field"><label for="wc-cashier">Кассир</label><input class="input" id="wc-cashier" placeholder="Имя кассира" autocomplete="off"></div>
          </div>
          <div class="wc-actions">
            <button class="btn primary lg" data-start="empty">${icon('play')}Начать работу</button>
            <button class="btn lg" data-start="demo">${icon('sparkles')}Посмотреть на демо-данных</button>
          </div>
          <div class="wc-credit">zyrvane · ${icon('sparkles')}Сделано с помощью Claude AI</div>
        </div></div>`;
      document.documentElement.classList.add('on-welcome');
      bindWin(document.body); syncMax();
      setTimeout(() => $('#wc-name').focus(), 50);
      U.on(document.body, 'click', '[data-start]', (e, t) => {
        const st = S.settings();
        const name = $('#wc-name').value.trim(); const cashier = $('#wc-cashier').value.trim();
        if (t.dataset.start === 'demo') {
          Object.assign(st, { shopName: name || 'Магазин «Мадина»', legalName: 'ИП «Мадина Савдо»', inn: '301234567', address: 'ул. Навои, 45', phone: '+998 90 123-45-67', director: 'Каримов А. Р.', storekeeper: 'Юсупова Н. Б.', cashier: cashier || 'Дилноза' });
          S.seedDemo();
        } else Object.assign(st, { shopName: name || 'Мой магазин', cashier: cashier || 'Кассир' });
        S.touch('core');
        document.documentElement.classList.remove('on-welcome');
        resolve(t.dataset.start);
      });
    });
  }

  // ---------- Клавиатура ----------
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.shiftKey && !e.altKey && /^[1-6]$/.test(e.key) && !U.modalOpen()) { e.preventDefault(); App.go(NAV[+e.key - 1].id); return; }
    if (e.key === 'F5' || (e.ctrlKey && e.key.toLowerCase() === 'r') || (e.ctrlKey && e.key.toLowerCase() === 'p')) { e.preventDefault(); return; }
    const v = App.current && V[App.current];
    if (v && v.onKey) v.onKey(e);
  });
  document.addEventListener('click', (e) => { const t = e.target.closest('[data-nav]'); if (t) App.go(t.dataset.nav); });
  document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input,textarea')) e.preventDefault(); });

  // ---------- Запуск ----------
  async function start() {
    try { await S.load(); } catch (e) { document.body.innerHTML = `<div class="fatal"><h2>Не удалось загрузить данные</h2><p>${esc(e)}</p></div>`; return; }
    if (NAT) {
      try { App.VERSION = await NAT.version(); } catch (e) { /* */ }
      NAT.onCloseRequested(async () => { await S.flush(); });
      NAT.onResized(U.debounce(syncMax, 120));
    }
    App.applyTheme();
    if (S.firstRun) { const how = await welcome(); await S.flush(); shell(); App.go(how === 'demo' ? 'dashboard' : 'products'); }
    else { shell(); let last = null; try { last = sessionStorage.getItem('fp-view'); } catch (e) { /* */ } App.go(last || 'pos'); }
    S.subscribe(U.debounce((parts) => {
      App.refreshShift();
      const v = App.current && V[App.current];
      if (v && v.refresh) v.refresh(parts);
    }, 60));
    if (window.M) M.watch();
    window.addEventListener('resize', () => window.M && M.nav(false));
  }

  window.App = App;
  document.addEventListener('DOMContentLoaded', start);
})();
