// Aggiunta di una serie: ricerca online o inserimento manuale.
import { modal, esc, toast } from '../ui.js';
import { icon } from '../icons.js';
import { CATEGORIES, CAT_IDS, PUB_STATUS, setVolumes, seriesStats } from '../core/model.js';
import { search, SOURCES, SOURCES_BY_CAT, setGoogleKey } from '../online.js';
import { db, addSeries, commit, cacheCoverFor, updateSeries } from '../store.js';
import { openSeriesForm } from './seriesForm.js';

let lastCat = 'manga';

export function openAddSeries({ category, query = '', pickCoverFor = null, wishlist = false } = {}) {
  let cat = pickCoverFor?.category || category || lastCat;
  let source = SOURCES_BY_CAT[cat][0];
  let results = [];
  let seq = 0;

  const m = modal({
    title: pickCoverFor ? 'Cerca una copertina' : 'Aggiungi una serie',
    wide: true,
    cls: 'add-modal',
    body: `
      ${pickCoverFor ? '' : `<div class="seg wide big" data-cats>${CAT_IDS.map(c => `<button class="cat-${c}" data-cat="${c}">${icon(c, 17)} ${esc(CATEGORIES[c].label)}</button>`).join('')}</div>`}
      <div class="add-search">
        <label class="search-big">${icon('search', 20)}<input data-q placeholder="Titolo, autore o ISBN…" value="${esc(query || pickCoverFor?.title || '')}"></label>
        ${pickCoverFor ? '' : `<button class="btn ghost" data-manual>${icon('edit')} Inserisci a mano</button>`}
      </div>
      <div class="chips" data-sources></div>
      <div class="results" data-results></div>`,
  });

  const el = m.el;
  const q = el.querySelector('[data-q]');
  const resultsEl = el.querySelector('[data-results]');

  const drawSources = () => {
    el.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('on', b.dataset.cat === cat));
    el.querySelector('[data-sources]').innerHTML = SOURCES_BY_CAT[cat].map(k =>
      `<button class="chip ${k === source ? 'on' : ''}" data-src="${k}" title="${esc(SOURCES[k].hint)}">${icon('globe', 13)} ${esc(SOURCES[k].label)}</button>`).join('');
    el.querySelectorAll('[data-src]').forEach(b => b.onclick = () => { source = b.dataset.src; drawSources(); run(); });
  };

  const drawResults = () => {
    if (!results.length) {
      resultsEl.innerHTML = q.value.trim()
        ? `<div class="results-empty">${icon('search', 30)}<p>Nessun risultato su ${esc(SOURCES[source].label)}. Prova un'altra fonte qui sopra${pickCoverFor ? '' : ' o inseriscila a mano'}.</p></div>`
        : `<div class="results-empty">${icon('sparkles', 30)}<p>Scrivi un titolo: troviamo copertina, autori e numero di volumi.</p></div>`;
      return;
    }
    resultsEl.innerHTML = results.map((r, i) => `
      <button class="result" data-i="${i}">
        <div class="cover">${r.coverUrl ? `<img src="${esc(r.coverUrl)}" alt="" loading="lazy">` : ''}<span class="noimg-ic">${icon('image', 26)}</span></div>
        <div class="result-body">
          <b>${esc(r.title)}</b>
          ${r.originalTitle ? `<span class="muted sm">${esc(r.originalTitle)}</span>` : ''}
          <span class="sm">${esc([r.authors, r.publisher].filter(Boolean).join(' · ') || r.subtitle || '')}</span>
          <span class="result-tags">
            ${r.origin ? `<i>${esc(r.origin)}</i>` : ''}${r.format ? `<i>${esc(r.format)}</i>` : ''}
            ${r.totalVolumes ? `<i>${r.totalVolumes} vol.</i>` : ''}
            ${r.pubStatus && r.source?.type === 'anilist' ? `<i>${esc(PUB_STATUS[r.pubStatus])}</i>` : ''}
            ${r.year ? `<i>${r.year}</i>` : ''}
            ${r.hits > 1 ? `<i>${r.hits} edizioni</i>` : ''}
          </span>
        </div>
      </button>`).join('');
    resultsEl.querySelectorAll('[data-i]').forEach(b => b.onclick = () => choose(results[+b.dataset.i]));
  };

  const run = async () => {
    const term = q.value.trim();
    const my = ++seq;
    if (!term) { results = []; drawResults(); return; }
    resultsEl.innerHTML = `<div class="results-loading">${Array.from({ length: 8 }, () => '<div class="skel"></div>').join('')}</div>`;
    setGoogleKey(db.settings.googleKey);
    try {
      const r = await search(source, term, cat);
      if (my !== seq) return;
      results = r;
      drawResults();
    } catch (e) {
      if (my !== seq) return;
      // Google Books ha un limite giornaliero per IP: passo a OpenLibrary da solo.
      if (source === 'google') {
        try {
          const r = await search('openlib', term, cat);
          if (my !== seq) return;
          results = r;
          drawResults();
          resultsEl.insertAdjacentHTML('afterbegin', `<div class="results-note">${icon('globe', 15)} Google Books non risponde (${esc(e.message)}): risultati da OpenLibrary. Puoi aggiungere una chiave Google gratuita nelle Impostazioni.</div>`);
          return;
        } catch { /* mostro l'errore originale */ }
      }
      resultsEl.innerHTML = `<div class="results-empty err">${icon('x', 30)}<p>${esc(e.message || 'Ricerca non riuscita')}</p></div>`;
    }
  };

  const choose = r => {
    if (pickCoverFor) {
      if (!r.coverUrl) { toast('Questo risultato non ha copertina', 'err'); return; }
      const s = updateSeries(pickCoverFor.id, { coverUrl: r.coverUrl, cover: r.coverUrl, color: r.color || pickCoverFor.color });
      m.close();
      cacheCoverFor(s).then(() => window.dispatchEvent(new Event('hondana:refresh')));
      window.dispatchEvent(new Event('hondana:refresh'));
      return;
    }
    const initial = { ...r, category: cat, cover: r.coverUrl, readingStatus: 'plan', wishlist };
    delete initial.hits;
    openSeriesForm({ initial, isNew: true, onSave: (data, extra) => { m.close(); create({ ...initial, ...data }, extra); } });
  };

  let timer;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 450); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(timer); run(); } });
  el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
    cat = b.dataset.cat; lastCat = cat; source = SOURCES_BY_CAT[cat][0]; drawSources(); run();
  });
  el.querySelector('[data-manual]')?.addEventListener('click', () => {
    openSeriesForm({ initial: { category: cat, title: q.value.trim(), wishlist }, isNew: true, onSave: (data, extra) => { m.close(); create(data, extra); } });
  });

  drawSources();
  if (q.value.trim()) run(); else drawResults();
  setTimeout(() => { q.focus(); q.select(); }, 60);
}

function create(data, extra) {
  const dup = db.series.find(s => s.title.toLowerCase() === data.title.toLowerCase() && s.category === data.category && (s.edition || '') === (data.edition || ''));
  const s = addSeries(data);
  if (extra.owned?.length) setVolumes(s, extra.owned, { owned: true }, db.settings);
  if (extra.read?.length) setVolumes(s, extra.read, { read: true }, db.settings);
  const st = seriesStats(s, db.settings);
  if (extra.read?.length && s.readingStatus === 'plan') s.readingStatus = st.complete && !st.unread ? 'completed' : 'reading';
  commit();
  cacheCoverFor(s).then(() => window.dispatchEvent(new Event('hondana:refresh')));
  toast(dup ? `Aggiunta (avevi già “${s.title}”: controlla l'edizione)` : `“${s.title}” aggiunta alla libreria`);
  location.hash = `#/series/${s.id}`;
}
