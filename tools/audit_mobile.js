// Giro di controllo della grafica da telefono (Electron con HONDANA_SIZE=360x780).
// Simula la modalità Android (classe + margini di sistema), visita ogni pagina e finestra,
// fa uno screenshot di ciascuna e riporta gli elementi che escono dallo schermo.
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  document.documentElement.classList.add('android');
  document.documentElement.style.setProperty('--safe-area-inset-top', '28px');
  document.documentElement.style.setProperty('--safe-area-inset-bottom', '24px');
  const S = await import('./js/store.js');
  const close = () => document.querySelectorAll('.modal-wrap [data-close]').forEach(b => b.click());

  const overflow = () => {
    const W = innerWidth, out = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (el.closest('.hscroll, .tabs, .chips, .qa-covers')) continue;
      if (r.right > W + 1 || r.left < -1) {
        const p = el.parentElement?.getBoundingClientRect();
        if (p && (p.right > W + 1 || p.left < -1)) continue;
        const cls = typeof el.className === 'string' && el.className ? '.' + el.className.split(' ').filter(Boolean).slice(0, 2).join('.') : el.tagName.toLowerCase();
        out.push(`${cls} ${Math.round(r.left)}..${Math.round(r.right)}`);
      }
    }
    return out.slice(0, 6);
  };

  const steps = [
    ['home', () => { location.hash = '#/home'; }],
    ['library', () => { location.hash = '#/library'; }],
    ['library-list', () => document.querySelector('[data-layout=list]')?.click()],
    ['series', () => { document.querySelector('[data-layout=grid]')?.click(); location.hash = '#/series/' + S.db.series.find(s => s.title === 'Berserk').id; }],
    ['series-vols', () => document.querySelector('.vol-block')?.scrollIntoView()],
    ['series-covers', () => document.querySelector('[data-view=covers]')?.click()],
    ['vol-edit', () => { document.querySelector('[data-view=grid]')?.click(); setTimeout(() => document.querySelector('.vol[data-n="3"]')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })), 200); }],
    ['series-form', () => { close(); setTimeout(() => document.querySelector('[data-edit]')?.click(), 300); }],
    ['toread', () => { close(); location.hash = '#/toread'; }],
    ['missing', () => { location.hash = '#/missing'; }],
    ['wishlist', () => { location.hash = '#/wishlist'; }],
    ['stats', () => { location.hash = '#/stats'; }],
    ['settings', () => { location.hash = '#/settings'; }],
    ['account', () => { location.hash = '#/account'; }],
    ['add-online', () => { location.hash = '#/library'; setTimeout(() => document.querySelector('.page-head [data-add]')?.click(), 300); }],
    ['quick', () => { close(); setTimeout(() => document.querySelector('[data-mquick]')?.click(), 300); }],
    ['more', () => { close(); setTimeout(() => document.querySelector('[data-mmore]')?.click(), 300); }],
  ];
  const report = {};
  for (const [name, fn] of steps) {
    fn();
    await sleep(900);
    await window.hondana.devShot('m-' + name);
    report[name] = overflow();
  }
  close();
  return report;
})()
