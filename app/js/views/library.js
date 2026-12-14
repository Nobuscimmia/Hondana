import { db, commit } from '../store.js';
import { esc } from '../ui.js';
import { icon } from '../icons.js';
import { CATEGORIES, CAT_IDS, filterSeries, sortSeries, SORTS } from '../core/model.js';
import { cardHtml, rowHtml, emptyState } from './common.js';
import { openAddSeries } from './addSeries.js';

export const libState = { q: '', filter: 'all', sort: 'updated', layout: 'grid' };

const FILTERS = {
  all: 'Tutte',
  reading: 'In lettura',
  unread: 'Da leggere',
  incomplete: 'Con buchi',
  complete: 'Complete',
  favorite: 'Preferite',
};

export function render(root, params) {
  const cat = CATEGORIES[params[0]] ? params[0] : 'all';
  if (db.settings.librarySort) libState.sort = db.settings.librarySort;
  if (db.settings.libraryLayout) libState.layout = db.settings.libraryLayout;

  const draw = () => {
    const list = sortSeries(filterSeries(db.series, { cat, q: libState.q, filter: libState.filter, settings: db.settings }), libState.sort, db.settings);
    const count = c => filterSeries(db.series, { cat: c, settings: db.settings }).length;
    root.innerHTML = `
    <div class="view-pad">
      <div class="page-head">
        <div>
          <h1>${cat === 'all' ? 'Libreria' : esc(CATEGORIES[cat].label)}</h1>
          <p class="muted">${list.length} serie${libState.q ? ` per “${esc(libState.q)}”` : ''}</p>
        </div>
        <button class="btn primary" data-add>${icon('plus')} Aggiungi serie</button>
      </div>

      <div class="tabs">
        <a class="tab ${cat === 'all' ? 'on' : ''}" href="#/library">Tutto <span>${count('all')}</span></a>
        ${CAT_IDS.map(c => `<a class="tab tab-${c} ${cat === c ? 'on' : ''}" href="#/library/${c}">${icon(c, 15)} ${esc(CATEGORIES[c].label)} <span>${count(c)}</span></a>`).join('')}
      </div>

      <div class="toolbar">
        <div class="chips">
          ${Object.entries(FILTERS).map(([k, v]) => `<button class="chip ${libState.filter === k ? 'on' : ''}" data-filter="${k}">${esc(v)}</button>`).join('')}
        </div>
        <div class="toolbar-right">
          <label class="search-inline">${icon('search', 16)}<input data-q placeholder="Filtra…" value="${esc(libState.q)}"></label>
          <select class="select" data-sort>${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${libState.sort === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
          <div class="seg">
            <button class="${libState.layout === 'grid' ? 'on' : ''}" data-layout="grid" title="Griglia">${icon('grid', 16)}</button>
            <button class="${libState.layout === 'list' ? 'on' : ''}" data-layout="list" title="Elenco">${icon('list', 16)}</button>
          </div>
        </div>
      </div>

      ${list.length
        ? (libState.layout === 'grid'
          ? `<div class="grid cards size-${db.settings.cardSize || 'm'}">${list.map(cardHtml).join('')}</div>`
          : `<div class="rows">${list.map(rowHtml).join('')}</div>`)
        : emptyState({
          title: libState.q || libState.filter !== 'all' ? 'Nessuna serie trovata' : 'Ancora niente qui',
          text: libState.q || libState.filter !== 'all' ? 'Prova a cambiare filtro o ricerca.' : 'Aggiungi la tua prima serie: la cerchiamo online per te.',
          action: `<button class="btn primary" data-add>${icon('plus')} Aggiungi serie</button>`,
        })}
    </div>`;

    root.querySelectorAll('[data-add]').forEach(b => b.onclick = () => openAddSeries({ category: cat === 'all' ? undefined : cat }));
    root.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => { libState.filter = b.dataset.filter; draw(); });
    root.querySelector('[data-sort]').onchange = e => { libState.sort = e.target.value; db.settings.librarySort = libState.sort; commit({ silent: true }); draw(); };
    root.querySelectorAll('[data-layout]').forEach(b => b.onclick = () => { libState.layout = b.dataset.layout; db.settings.libraryLayout = libState.layout; commit({ silent: true }); draw(); });
    const qi = root.querySelector('[data-q]');
    qi.oninput = () => {
      libState.q = qi.value;
      const pos = qi.selectionStart;
      draw();
      const n = root.querySelector('[data-q]');
      n.focus(); n.setSelectionRange(pos, pos);
      const top = document.querySelector('#global-search');
      if (top) top.value = libState.q;
    };
  };
  draw();
}
