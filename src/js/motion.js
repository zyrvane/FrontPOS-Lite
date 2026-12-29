/* FrontPOS Lite — анимации: перелёт товара в чек, счётчики, переключатели, индикатор меню */
(function () {
  'use strict';
  const M = {};
  const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Короткий «перелёт» карточки товара в чек */
  M.fly = (from, to) => {
    if (reduce() || !from || !to) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const g = document.createElement('div');
    g.className = 'fly-ghost';
    g.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px`;
    document.body.appendChild(g);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + 40 - (a.top + a.height / 2);
    g.animate([
      { transform: 'translate(0,0) scale(1)', opacity: .85 },
      { transform: `translate(${dx * .55}px,${dy * .35 - 40}px) scale(.55)`, opacity: .7, offset: .55 },
      { transform: `translate(${dx}px,${dy}px) scale(.2)`, opacity: 0 }
    ], { duration: 420, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => g.remove();
    from.animate([{ transform: 'scale(.96)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
  };

  /** Плавный счёт чисел в элементах [data-count] */
  M.countUp = (root) => {
    if (reduce()) return;
    root.querySelectorAll('[data-count]').forEach(el => {
      const to = +el.dataset.count || 0; if (!to) return;
      const t0 = performance.now(), dur = 700;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
        el.textContent = U.money(to * e);
        if (k < 1) requestAnimationFrame(step); else el.textContent = U.money(to);
      };
      requestAnimationFrame(step);
    });
  };

  /** Ползунок у переключателей .seg — двигается к активной кнопке */
  function syncSeg(seg, animate) {
    const on = seg.querySelector(':scope > button.on'); let th = seg.querySelector(':scope > .seg-thumb');
    if (!on) { if (th) th.style.opacity = 0; return; }
    if (!th) { th = document.createElement('span'); th.className = 'seg-thumb'; seg.prepend(th); animate = false; }
    th.style.transition = animate && !reduce() ? '' : 'none';
    th.style.opacity = 1;
    th.style.width = on.offsetWidth + 'px'; th.style.height = on.offsetHeight + 'px';
    th.style.transform = `translate(${on.offsetLeft}px,${on.offsetTop}px)`;
    if (!animate) { void th.offsetWidth; th.style.transition = ''; }
    seg.classList.add('has-thumb');
  }
  M.segs = (root = document) => root.querySelectorAll('.seg').forEach(s => syncSeg(s, false));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.seg > button'); if (!b) return;
    const seg = b.parentElement;
    requestAnimationFrame(() => { if (document.contains(seg)) syncSeg(seg, true); else M.segs(); });
  });
  const mo = new MutationObserver(() => { cancelAnimationFrame(mo.t); mo.t = requestAnimationFrame(() => M.segs()); });
  M.watch = () => mo.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', () => M.segs());

  /** Индикатор активного пункта меню */
  M.nav = (animate = true) => {
    const rail = document.querySelector('.rail nav'); if (!rail) return;
    const on = rail.querySelector('.nav-item.on'); const ind = rail.querySelector('.nav-ind');
    if (!on || !ind) return;
    ind.style.transition = animate && !reduce() ? '' : 'none';
    ind.style.transform = `translateY(${on.offsetTop}px)`; ind.style.height = on.offsetHeight + 'px';
    ind.style.opacity = 1;
  };

  window.M = M;
})();
