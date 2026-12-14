import { db } from '../store.js';
import { esc } from '../ui.js';
import { icon } from '../icons.js';
import { CATEGORIES, CAT_IDS, READING, globalStats, formatMoney, lastMonths } from '../core/model.js';
import { hbars, columns, segments, dataTable, bindTooltips } from '../charts.js';
import { emptyState } from './common.js';

const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const READING_COLORS = { reading: 'var(--comics)', plan: 'var(--muted-2)', completed: 'var(--fumetti)', paused: 'var(--warn)', dropped: 'var(--manga)' };

let metric = 'count';

export function render(root, _p, refresh) {
  if (!db.series.length) {
    root.innerHTML = `<div class="view-pad">${emptyState({ title: 'Ancora nessuna statistica', text: 'Aggiungi qualche serie e qui vedrai quanto leggi, quanto spendi e cosa ti manca.', art: 'chart' })}</div>`;
    return;
  }
  const g = globalStats(db);
  const cur = db.settings.currency;
  const months = lastMonths(12);
  const monthCols = months.map(m => {
    const x = g.byMonth[m] || { count: 0, spent: 0 };
    const [y, mm] = m.split('-');
    const label = `${MONTHS[+mm - 1]} ${y}`;
    const r = g.readByMonth[m] || 0;
    if (metric === 'read') return { label, short: MONTHS[+mm - 1], value: r, display: `${r} letti` };
    return metric === 'count'
      ? { label, short: MONTHS[+mm - 1], value: x.count, display: `${x.count} acquistati` }
      : { label, short: MONTHS[+mm - 1], value: x.spent, display: formatMoney(x.spent, cur) };
  });
  const diff = g.value - g.spent;
  const pubs = Object.entries(g.byPublisher).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const catRows = CAT_IDS.map(c => ({ label: CATEGORIES[c].label, value: g.byCategory[c].owned, color: `var(--${c})` }));
  const spentRows = CAT_IDS.map(c => ({ label: CATEGORIES[c].label, value: g.byCategory[c].spent, display: formatMoney(g.byCategory[c].spent, cur), color: `var(--${c})` }));
  const readRows = CAT_IDS.map(c => {
    const x = g.byCategory[c];
    const pct = x.owned ? Math.round(x.read / x.owned * 100) : 0;
    return { label: CATEGORIES[c].label, value: pct, display: `${pct}%`, color: `var(--${c})` };
  });
  const copies = g.owned + (g.versions || 0);   // ogni variant è una copia comprata
  const avg = copies ? g.spent / copies : 0;

  root.innerHTML = `
  <div class="view-pad">
    <div class="page-head"><div><h1>Statistiche</h1><p class="muted">Come cresce la tua libreria.</p></div></div>

    <div class="stat-tiles">
      <div class="tile"><span>${icon('library')} Serie</span><b>${g.series}</b><small>${g.complete} complete</small></div>
      <div class="tile"><span>${icon('book')} Volumi</span><b>${g.owned.toLocaleString('it-IT')}</b><small>${g.read.toLocaleString('it-IT')} letti${g.versions ? ` · +${g.versions.toLocaleString('it-IT')} ${g.versions === 1 ? 'versione' : 'versioni'}` : ''}</small></div>
      <div class="tile"><span>${icon('wallet')} Spesa totale</span><b>${formatMoney(g.spent, cur)}</b><small>${formatMoney(avg, cur)} in media</small></div>
      <div class="tile"><span>${icon('euro')} Valore stimato</span><b>${formatMoney(g.value, cur)}</b><small class="${diff >= 0 ? 'up' : 'down'}">${Math.abs(diff) < 0.005 ? 'pari alla spesa' : `${diff > 0 ? '+' : '−'}${formatMoney(Math.abs(diff), cur)} rispetto alla spesa`}</small></div>
      <div class="tile"><span>${icon('cart')} Per completare</span><b>${formatMoney(g.missingCost, cur)}</b><small>${g.missing.toLocaleString('it-IT')} mancanti</small></div>
    </div>

    <section class="panel">
      <div class="panel-head">
        <h2>${metric === 'read' ? 'Letture' : 'Acquisti'} negli ultimi 12 mesi</h2>
        <div class="seg sm">
          <button class="${metric === 'count' ? 'on' : ''}" data-m="count">Volumi</button>
          <button class="${metric === 'spent' ? 'on' : ''}" data-m="spent">Spesa</button>
          <button class="${metric === 'read' ? 'on' : ''}" data-m="read">Letture</button>
        </div>
      </div>
      ${columns(monthCols, { color: metric === 'read' ? 'var(--ok)' : 'var(--accent)', fmt: v => `${Math.round(v)}` })}
      ${dataTable(['Mese', metric === 'count' ? 'Volumi' : metric === 'read' ? 'Letti' : 'Spesa'], monthCols.map(c => [c.label, c.display]))}
    </section>

    <div class="panels-2">
      <section class="panel"><div class="panel-head"><h2>Volumi per tipo</h2></div>${hbars(catRows, { unit: 'volumi' })}</section>
      <section class="panel"><div class="panel-head"><h2>Spesa per tipo</h2></div>${hbars(spentRows)}</section>
      <section class="panel"><div class="panel-head"><h2>Quanto hai letto</h2></div>${hbars(readRows, { unit: 'dei posseduti' })}</section>
      <section class="panel"><div class="panel-head"><h2>Stato di lettura delle serie</h2></div>
        ${segments(Object.keys(READING).map(k => ({ label: READING[k], value: g.byReading[k] || 0, color: READING_COLORS[k] })))}
      </section>
      <section class="panel span2"><div class="panel-head"><h2>Editori più presenti</h2><span class="muted sm">volumi posseduti</span></div>
        ${pubs.length ? hbars(pubs.map(([label, value]) => ({ label, value })), { unit: 'volumi', color: 'var(--accent)' }) : '<p class="muted">Nessun editore indicato.</p>'}
      </section>
    </div>
  </div>`;

  root.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { metric = b.dataset.m; refresh(); });
  bindTooltips(root);
}
