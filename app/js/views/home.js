import { db, commit } from '../store.js';
import { esc, coverHtml, coverColor, toast } from '../ui.js';
import { icon } from '../icons.js';
import { CATEGORIES, CAT_IDS, globalStats, seriesStats, formatMoney, sortSeries, formatRanges, setVolumes, ownedNumbers, releaseList, loanList, today } from '../core/model.js';
import { cardHtml, emptyState } from './common.js';
import { openAddSeries } from './addSeries.js';
import { loadDemo } from './settings.js';
import * as LAN from '../lan.js';

// Promemoria: uscite, prestiti da farsi restituire, obiettivo di lettura (solo se c'è qualcosa).
// Novità della versione: una scheda che porta dove sta la funzione nuova (si chiude con la ×).
export const NEWS_ID = 'v1.2';
function newsCard() {
  if ((db.settings.seenNews || []).includes(NEWS_ID)) return '';
  const wifiDone = LAN.isPaired() || LAN.hostDevices().length > 0;
  const where = LAN.lanRole() === 'phone' ? 'Altro → PC via Wi-Fi' : 'Telefono via Wi-Fi, nella barra a sinistra';
  return `<a class="remind news" href="#/${wifiDone ? 'library/libri' : 'wifi'}"><span class="remind-ic hot">${icon('sparkles', 20)}</span><div>
      <b>Novità: ${wifiDone ? 'la sezione Libri' : 'PC e telefono via Wi-Fi, senza account'}</b>
      <span>${wifiDone ? 'Romanzi, saggi e manuali accanto a manga, comics e fumetti' : `Si allineano da soli sulla rete di casa · ${where}`}${wifiDone ? '' : ' · e c\'è la nuova sezione Libri'}</span></div>
      <button class="icon-btn news-x" data-news-x title="Chiudi">${icon('x', 16)}</button></a>`;
}

function reminders() {
  const cards = [];
  const news = newsCard();
  if (news) cards.push(news);
  const rel = releaseList(db.series, 7);
  if (rel.length) {
    const out = rel.filter(x => x.out);
    const first = out[0] || rel[0];
    const u = CATEGORIES[first.s.category];
    cards.push(`<a class="remind" href="#/releases"><span class="remind-ic hot">${icon('bell', 20)}</span><div>
      <b>${out.length ? (out.length === 1 ? 'È uscito un numero' : `Sono usciti ${out.length} numeri`) : `${rel.length} in uscita questa settimana`}</b>
      <span>${esc(first.s.title)}${first.n != null ? ` ${esc(u.short)} ${first.n}` : ''}${rel.length > 1 ? ` e altr${rel.length - 1 === 1 ? 'o' : 'i'} ${rel.length - 1}` : ''}</span></div></a>`);
  }
  const late = loanList(db.series).filter(l => l.days > 30);
  if (late.length) {
    const l = late[0];
    cards.push(`<a class="remind" href="#/loans"><span class="remind-ic warn">${icon('user', 20)}</span><div>
      <b>Da farsi restituire</b><span>${esc(l.to)} ha ${esc(l.s.title)} ${esc(CATEGORIES[l.s.category].short)} ${l.n} da ${l.days} giorni${late.length > 1 ? ` (e altri ${late.length - 1})` : ''}</span></div></a>`);
  }
  const goal = db.settings.readingGoal;
  if (goal) {
    const g = globalStats(db);
    const pct = Math.min(1, g.readThisYear / goal);
    cards.push(`<a class="remind" href="#/diary"><span class="remind-ic ok">${icon('target', 20)}</span><div>
      <b>${g.readThisYear} / ${goal} letti nel ${today().slice(0, 4)}</b><span>Obiettivo al ${Math.round(pct * 100)}%</span>
      <div class="bar thin"><span style="width:${(pct * 100).toFixed(1)}%;background:var(--ok)"></span></div></div></a>`);
  }
  return cards.length ? `<section class="reminders">${cards.join('')}</section>` : '';
}

export function render(root, _params, refresh) {
  const lib = db.series;
  if (!lib.length) {
    root.innerHTML = `<div class="view-pad">${emptyState({
      title: 'La tua libreria è vuota',
      text: 'Aggiungi il primo manga, comic, fumetto o libro: cercalo online per avere copertina, autori e numero di volumi in automatico.',
      action: `<div class="empty-actions"><button class="btn primary lg" data-add>${icon('plus')} Aggiungi la prima serie</button>
               <button class="btn ghost" data-demo>${icon('sparkles')} Prova con dati di esempio</button></div>`,
    })}</div>`;
    root.querySelector('[data-add]').onclick = () => openAddSeries();
    root.querySelector('[data-demo]').onclick = () => { loadDemo(); refresh(); };
    return;
  }

  const g = globalStats(db);
  const cur = db.settings.currency;
  const readPct = g.owned ? Math.round((g.read / g.owned) * 100) : 0;

  const continueList = sortSeries(db.series.filter(s => {
    const st = seriesStats(s, db.settings);
    return st.nextToRead != null && s.readingStatus !== 'dropped';
  }), 'updated').sort((a, b) => (b.readingStatus === 'reading') - (a.readingStatus === 'reading')).slice(0, 8);

  const missingTop = db.series.filter(s => s.trackMissing && !s.wishlist)
    .map(s => ({ s, st: seriesStats(s, db.settings) }))
    .filter(x => x.st.missing.length)
    .sort((a, b) => a.st.missing.length - b.st.missing.length)
    .slice(0, 5);

  const recent = sortSeries(db.series.filter(s => !s.wishlist || ownedNumbers(s).length), 'added').slice(0, 12);

  root.innerHTML = `
  <div class="view-pad home">
    <section class="hero">
      <div class="hero-text">
        <span class="eyebrow">本棚 · La tua libreria</span>
        <h1>${g.owned.toLocaleString('it-IT')} <small>volumi sugli scaffali</small></h1>
        <p>${g.series} serie · ${g.complete} complete · ${g.unread.toLocaleString('it-IT')} ancora da leggere</p>
      </div>
      <div class="kpis">
        <div class="kpi"><span class="kpi-ic">${icon('eye')}</span><b>${readPct}%</b><span>letti</span></div>
        <div class="kpi"><span class="kpi-ic">${icon('wallet')}</span><b>${formatMoney(g.spent, cur)}</b><span>spesi</span></div>
        <div class="kpi"><span class="kpi-ic">${icon('cart')}</span><b>${g.missing.toLocaleString('it-IT')}</b><span>mancanti</span></div>
      </div>
    </section>

    <section class="cat-cards">
      ${CAT_IDS.map(c => {
        const x = g.byCategory[c];
        const pct = x.owned ? Math.round((x.read / x.owned) * 100) : 0;
        return `<a class="cat-card cat-${c}" href="#/library/${c}">
          <span class="cat-card-ic">${icon(c, 22)}</span>
          <div class="cat-card-txt"><b>${esc(CATEGORIES[c].label)}</b><span>${x.series} serie · ${x.owned.toLocaleString('it-IT')} ${CATEGORIES[c].units}</span></div>
          <div class="cat-card-side"><b>${pct}%</b><span>letti</span></div>
          <div class="bar thin"><span style="width:${pct}%"></span></div>
        </a>`;
      }).join('')}
    </section>

    ${reminders()}

    ${continueList.length ? `
    <section class="block">
      <div class="block-head"><h2>Continua a leggere</h2><a href="#/toread" class="link">Tutti ${icon('chevron', 14)}</a></div>
      <div class="hscroll">
        ${continueList.map(s => {
          const st = seriesStats(s, db.settings);
          const u = CATEGORIES[s.category];
          return `<div class="cont" style="--glow:${coverColor(s)}">
            <a href="#/series/${s.id}">${coverHtml(s)}</a>
            <div class="cont-body">
              <a class="cont-title" href="#/series/${s.id}">${esc(s.title)}</a>
              <span class="cont-sub">${st.ownedRead}/${st.owned} letti</span>
              <button class="btn sm primary" data-read="${s.id}" data-n="${st.nextToRead}">${icon('check', 14)} Letto ${u.short} ${st.nextToRead}</button>
            </div>
          </div>`;
        }).join('')}
      </div>
    </section>` : ''}

    <div class="two-col">
      <section class="block">
        <div class="block-head"><h2>Aggiunti di recente</h2><a href="#/library" class="link">Libreria ${icon('chevron', 14)}</a></div>
        <div class="grid cards sm">${recent.map(cardHtml).join('')}</div>
      </section>
      <section class="block side">
        <div class="block-head"><h2>Quasi complete</h2><a href="#/missing" class="link">Mancanti ${icon('chevron', 14)}</a></div>
        ${missingTop.length ? `<div class="miss-list">${missingTop.map(({ s, st }) => `
          <a class="miss-item" href="#/series/${s.id}">
            ${coverHtml(s, 'mini')}
            <div><b>${esc(s.title)}</b><span>Mancano: ${esc(formatRanges(st.missing).slice(0, 60))}</span></div>
            <em>${st.missing.length}</em>
          </a>`).join('')}</div>
          <div class="miss-total">Per completare tutto: <b>${formatMoney(g.missingCost, cur)}</b></div>`
        : `<p class="muted">Nessun buco nelle tue serie. Ottimo lavoro!</p>`}
      </section>
    </div>
  </div>`;

  root.querySelector('[data-news-x]')?.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    db.settings.seenNews = [...new Set([...(db.settings.seenNews || []), NEWS_ID])];
    commit({ silent: true });
    refresh();
  });
  root.querySelectorAll('[data-read]').forEach(b => b.onclick = () => {
    const s = db.series.find(x => x.id === b.dataset.read);
    const n = +b.dataset.n;
    setVolumes(s, [n], { read: true });
    if (s.readingStatus === 'plan') s.readingStatus = 'reading';
    const st = seriesStats(s, db.settings);
    if (st.complete && st.unread === 0) s.readingStatus = 'completed';
    commit();
    toast(`${s.title} ${CATEGORIES[s.category].short} ${n} segnato come letto`);
    refresh();
  });
}
