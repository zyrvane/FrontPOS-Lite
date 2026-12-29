/* FrontPOS Lite — мост к ядру на Rust (Tauri). В браузере не используется — данные хранятся в localStorage. */
(function () {
  'use strict';
  const T = window.__TAURI__;
  if (!T || !T.core) return;
  const invoke = T.core.invoke;
  const win = () => T.window.getCurrentWindow();

  window.native = {
    isApp: true,
    load: () => invoke('db_load'),
    save: (part, json) => invoke('db_save', { part, json }),
    wipe: () => invoke('db_wipe'),
    dataDir: () => invoke('data_dir'),
    openDataDir: () => invoke('open_data_dir'),
    backupNow: () => invoke('backup_now'),
    listPrinters: () => invoke('list_printers'),
    printRaw: (printer, bytes) => invoke('print_raw', { printer, bytes }),
    printNet: (host, port, bytes) => invoke('print_net', { host, port, bytes }),
    openText: (filters) => invoke('open_text', { filters: filters || [] }),
    saveText: (name, text, filters) => invoke('save_text', { name, text, filters: filters || [] }),
    openUrl: (url) => invoke('open_url', { url }),
    version: () => T.app.getVersion(),
    minimize: () => win().minimize(),
    toggleMaximize: () => win().toggleMaximize(),
    isMaximized: () => win().isMaximized(),
    onResized: (fn) => win().onResized(fn),
    close: () => invoke('app_exit'),
    onCloseRequested: (fn) => win().onCloseRequested(fn)
  };
})();
