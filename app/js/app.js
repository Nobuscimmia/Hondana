// Avvio, layout e navigazione.
import * as P from './platform.js';
import * as store from './store.js';
import { db } from './store.js';
import { icon } from './icons.js';
import { esc, hasModal, closeTopModal, modal } from './ui.js';
import { CATEGORIES, CAT_IDS, filterSeries, globalStats, releaseList } from './core/model.js';
import * as home from './views/home.js';
import * as library from './views/library.js';
import * as series from './views/series.js';
import * as stats from './views/stats.js';
import * as settings from './views/settings.js';
import { renderMissing, renderToRead, renderWishlist, renderReleases, renderLoans, renderDiary } from './views/lists.js';
import { openAddSeries } from './views/addSeries.js';
import { openQuickAdd } from './views/quickAdd.js';
import * as account from './views/account.js';
import * as cloud from './cloud.js';
import * as wifi from './views/wifi.js';
import * as LAN from './lan.js';

const ROUTES = {
  home: home.render,
  library: library.render,
  series: series.render,
  missing: renderMissing,
  toread: renderToRead,
  wishlist: renderWishlist,
  releases: renderReleases,
  loans: renderLoans,
  diary: renderDiary,
  stats: stats.render,
  settings: settings.render,
  account: account.render,
  wifi: wifi.render,
};

const media = window.matchMedia('(prefers-color-scheme: dark)');

export function applyTheme() {
  const mode = store.db.settings.theme || 'dark';
  const dark = mode === 'dark' || (mode === 'system' && media.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  P.setTheme(mode, dark);
}
media.addEventListener('change', applyTheme);

function shell() {
  document.body.innerHTML = `
  <div class="aurora"><i></i><i></i><i></i></div>
  <div class="app">
    <aside class="sidebar">
      <a class="brand" href="#/home"><span class="brand-mark">本</span><div><b>Hondana</b><span>本棚 · libreria</span></div></a>
      <button class="btn primary add-main" data-add>${icon('plus')} <span>Aggiungi</span></button>
      <button class="btn add-quick" data-quick-main title="Fotografa la copertina">${icon('camera')} <span>Aggiunta rapida</span></button>
      <nav class="nav" data-nav></nav>
      <a class="account-chip" href="#/account" data-account></a>
    </aside>
    <div class="main">
      <header class="topbar">
        <label class="search-top">${icon('search', 17)}<input id="global-search" placeholder="Cerca nella tua libreria…${P.isAndroid ? '' : '  (Ctrl+K)'}" autocomplete="off"></label>
        <div class="top-actions">
          <button class="icon-btn" data-theme-toggle title="Cambia tema">${icon('moon')}</button>
        </div>
      </header>
      <main id="view"></main>
    </div>
    <nav class="mobile-nav" data-mnav></nav>
  </div>`;
}

function navItem(route, label, ic, count, extraCls = '') {
  return `<a class="nav-item ${extraCls}" href="#/${route}" data-route="${route}">${icon(ic)}<span>${esc(label)}</span>${count != null ? `<em>${count}</em>` : ''}</a>`;
}

// Pallino verde accanto a "Telefono via Wi-Fi" quando il collegamento è attivo.
function lanOn() {
  const st = LAN.getLanStatus();
  return st.role === 'host' ? st.state === 'on' : LAN.isPaired() && st.state === 'ok';
}

function drawNav() {
  const g = globalStats(db);
  const lib = c => filterSeries(db.series, { cat: c, settings: db.settings }).length;
  document.querySelector('[data-nav]').innerHTML = `
    ${navItem('home', 'Panoramica', 'home')}
    ${navItem('library', 'Libreria', 'library', lib('all'))}
    <div class="nav-sub">
      ${CAT_IDS.map(c => navItem('library/' + c, CATEGORIES[c].label, c, lib(c), 'sub cat-' + c)).join('')}
    </div>
    <div class="nav-sep">Liste</div>
    ${navItem('toread', 'Da leggere', 'eye', g.unread || null)}
    ${navItem('missing', 'Mancanti', 'cart', g.missing || null)}
    ${navItem('wishlist', 'Wishlist', 'bookmark', g.wishlist || null)}
    ${navItem('releases', 'Uscite', 'bell', releaseList(db.series, 7).length || null)}
    ${navItem('loans', 'Prestiti', 'user', g.lent || null)}
    <div class="nav-sep">Altro</div>
    ${navItem('diary', 'Diario di lettura', 'diary')}
    ${navItem('stats', 'Statistiche', 'chart')}
    ${navItem('wifi', LAN.lanRole() === 'phone' ? 'PC via Wi-Fi' : 'Telefono via Wi-Fi', 'wifi', null, lanOn() ? 'lan-on' : '')}
    ${navItem('settings', 'Impostazioni', 'settings')}`;
  drawMobileNav(g);
  markActive();
}

// Barra in basso sul telefono: le voci principali + il pulsante centrale per l'aggiunta rapida.
function drawMobileNav(g) {
  const el = document.querySelector('[data-mnav]');
  if (!el) return;
  const top = (location.hash.replace(/^#\/?/, '') || 'home').split('/')[0];
  const item = (route, label, ic, badge) => `<a class="m-item ${top === route ? 'on' : ''}" href="#/${route}">${icon(ic, 22)}<span>${esc(label)}</span>${badge ? `<em>${badge > 999 ? '999+' : badge}</em>` : ''}</a>`;
  const moreOn = ['toread', 'wishlist', 'stats', 'settings', 'account', 'releases', 'loans', 'diary', 'wifi'].includes(top);
  el.innerHTML = `
    ${item('home', 'Home', 'home')}
    ${item('library', 'Libreria', 'library')}
    <button class="m-quick" data-mquick aria-label="Aggiunta rapida">${icon('camera', 26)}</button>
    ${item('missing', 'Mancanti', 'cart', g.missing)}
    <button class="m-item ${moreOn ? 'on' : ''}" data-mmore>${icon('more', 22)}<span>Altro</span></button>`;
}

function openMoreMenu() {
  const g = globalStats(db);
  const st = cloud.getStatus();
  const [, accLabel] = CHIP[st.state] || CHIP.off;
  const row = (route, ic, title, sub) => `<button data-go="${route}">${icon(ic)}<div><b>${esc(title)}</b><span>${esc(sub)}</span></div></button>`;
  const m = modal({
    title: 'Altro',
    body: `<div class="menu-list">
      <button data-add-online>${icon('search')}<div><b>Aggiungi cercando online</b><span>Titolo, autore o ISBN</span></div></button>
      ${row('toread', 'eye', 'Da leggere', g.unread ? `${g.unread} numeri sullo scaffale da leggere` : 'Niente arretrati')}
      ${row('releases', 'bell', 'Uscite', (() => { const r = releaseList(db.series, 7); return r.length ? `${r.length} in uscita questa settimana` : 'Calendario dei prossimi numeri'; })())}
      ${row('wishlist', 'bookmark', 'Wishlist', g.wishlist ? `${g.wishlist} serie` : 'Vuota')}
      ${row('loans', 'user', 'Prestiti', g.lent ? `${g.lent} volumi prestati` : 'Nessun prestito')}
      ${row('diary', 'diary', 'Diario di lettura', `${g.readThisYear} letti quest'anno`)}
      ${row('stats', 'chart', 'Statistiche', 'Acquisti, spesa, letture')}
      ${row('wifi', 'wifi', LAN.lanRole() === 'phone' ? 'PC via Wi-Fi' : 'Telefono via Wi-Fi', wifi.statusLine())}
      ${row('account', 'cloud', st.email || 'Account', accLabel)}
      ${row('settings', 'settings', 'Impostazioni', 'Tema, prezzi, AI, backup')}
    </div>`,
  });
  m.el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { m.close(); location.hash = '#/' + b.dataset.go; });
  m.el.querySelector('[data-add-online]').onclick = () => { m.close(); openAddSeries(); };
}

const CHIP = {
  ok: ['cloud', 'Sincronizzato'], syncing: ['refresh', 'Sincronizzo…'], error: ['cloudOff', 'Errore di sincronizzazione'],
  offline: ['cloudOff', 'Offline'], signedOut: ['user', 'Accedi per sincronizzare'], needsChoice: ['cloud', 'Completa il collegamento'],
  off: ['cloudOff', 'Account e sincronizzazione'],
};
function drawAccountChip() {
  const el = document.querySelector('[data-account]');
  if (!el) return;
  const st = cloud.getStatus();
  const [ic, label] = CHIP[st.state] || CHIP.off;
  el.className = `account-chip s-${st.state}`;
  el.title = st.message || label;
  el.innerHTML = `<span class="chip-ic">${icon(ic, 17)}<i></i></span><span class="chip-txt"><b>${esc(st.email || 'Account')}</b><small>${esc(label)}</small></span>`;
}

function markActive() {
  const h = location.hash.replace(/^#\//, '') || 'home';
  document.querySelectorAll('[data-route]').forEach(a => {
    const r = a.dataset.route;
    a.classList.toggle('on', h === r || (r !== 'library' && h.startsWith(r + '/')) || (r === 'library' && h === 'library'));
  });
}

let currentKey = '';
function route() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'home').split('/').map(decodeURIComponent);
  const name = ROUTES[parts[0]] ? parts[0] : 'home';
  const view = document.getElementById('view');
  const key = location.hash;
  const keepScroll = key === currentKey;
  const scroll = view.scrollTop;
  const refresh = () => { renderView(); };
  const renderView = () => {
    const y = view.scrollTop;
    ROUTES[name](view, parts.slice(1), refresh);
    view.scrollTop = y;
    drawNav();
  };
  ROUTES[name](view, parts.slice(1), refresh);
  view.scrollTop = keepScroll ? scroll : 0;
  if (!keepScroll) { view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); }
  currentKey = key;
  drawNav();
}

function wire() {
  document.querySelector('[data-add]').onclick = () => openAddSeries();
  document.querySelector('[data-quick-main]').onclick = () => openQuickAdd();
  document.querySelector('[data-mnav]').addEventListener('click', e => {
    if (e.target.closest('[data-mquick]')) openQuickAdd();
    else if (e.target.closest('[data-mmore]')) openMoreMenu();
  });
  document.querySelector('[data-theme-toggle]').onclick = () => {
    const isDark = document.documentElement.dataset.theme === 'dark';
    db.settings.theme = isDark ? 'light' : 'dark';
    applyTheme();
    store.commit({ silent: true });
    syncThemeIcon();
  };
  const gs = document.getElementById('global-search');
  gs.addEventListener('input', () => {
    library.libState.q = gs.value;
    if (!location.hash.startsWith('#/library')) location.hash = '#/library';
    else route();
    gs.focus();
  });
  window.addEventListener('hashchange', route);
  // Aggiornamenti dal cloud: se stai scrivendo in un campo, aspetto che tu esca dal campo.
  let pending = false;
  window.addEventListener('hondana:refresh', () => {
    const f = document.activeElement;
    if (f && f.closest('#view') && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) { pending = true; return; }
    route();
  });
  document.addEventListener('focusout', () => { if (pending) { pending = false; setTimeout(route, 50); } });
  window.addEventListener('hondana:cloud', () => {
    drawAccountChip();
    const f = document.activeElement;
    if (location.hash.startsWith('#/account') && !(f && /^(INPUT|TEXTAREA)$/.test(f.tagName))) route();
  });
  // collegamento Wi-Fi: aggiorno la barra e, se è aperta, la sua pagina
  window.addEventListener('hondana:lan', () => {
    drawNav();
    const f = document.activeElement;
    if (location.hash.startsWith('#/wifi') && !(f && /^(INPUT|TEXTAREA)$/.test(f.tagName))) route();
  });
  store.onChange(drawNav);
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); gs.focus(); gs.select(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !hasModal()) { e.preventDefault(); openAddSeries(); }
  });
}

function syncThemeIcon() {
  const b = document.querySelector('[data-theme-toggle]');
  if (b) b.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
}

async function boot() {
  await P.init();
  await store.load();
  applyTheme();
  shell();
  syncThemeIcon();
  wire();
  route();
  drawAccountChip();
  document.documentElement.classList.add('ready');
  cloud.initCloud().catch(e => console.warn('Cloud non avviato', e));
  LAN.initLan().catch(e => console.warn('Collegamento Wi-Fi non avviato', e));
  // Tasto indietro del telefono: chiude la finestra aperta, poi torna indietro, dalla home esce.
  P.onBack(() => {
    if (closeTopModal()) return;
    const h = location.hash.replace(/^#\/?/, '');
    if (h && h !== 'home') history.back(); else P.minimize();
  });
  if (P.isAndroid) document.documentElement.classList.add('android');
}

boot().catch(e => {
  console.error(e);
  document.body.innerHTML = `<pre style="color:#f88;padding:24px">Errore all'avvio: ${esc(e.stack || e.message)}</pre>`;
});
