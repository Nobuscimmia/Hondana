// Scheda di una serie: informazioni, statistiche e griglia dei volumi.
import { db, commit, getSeries, updateSeries, removeSeries, cacheCoverFor } from '../store.js';
import { esc, coverHtml, coverColor, catBadge, stars, progressRing, toast, confirmDialog, modal, promptDialog, pickImageFile } from '../ui.js';
import { icon } from '../icons.js';
import { CADENCES, advanceRelease, today, CATEGORIES, READING, PUB_STATUS, seriesStats, gridSize, stateOf, cycleState, applyState, setVolumes, parseRanges, formatRanges, formatMoney, volumePrice, ownedNumbers, VERSION_NAMES, isRegular, versionLabel, volumeCopies } from '../core/model.js';
import { openSeriesForm } from './seriesForm.js';
import { openAddSeries } from './addSeries.js';
import { saveCoverData, coverSrc } from '../platform.js';
import { emptyState } from './common.js';
import { openQuickAdd } from './quickAdd.js';
import { hasEbay, estimateFromEbay } from '../ebay.js';
import { srcOf } from '../platform.js';

let volView = 'grid';
const TOUCH = matchMedia('(pointer: coarse)').matches;

const STATE_LABEL = { none: 'Mancante', owned: 'Posseduto', read: 'Posseduto e letto', readOnly: 'Letto (non posseduto)' };

export function render(root, params, refresh) {
  const s = getSeries(params[0]);
  if (!s) {
    root.innerHTML = `<div class="view-pad">${emptyState({ title: 'Serie non trovata', text: 'Forse è stata eliminata.', action: '<a class="btn primary" href="#/library">Torna alla libreria</a>' })}</div>`;
    return;
  }
  const u = CATEGORIES[s.category];
  const cur = db.settings.currency;
  let lastClicked = null;

  root.innerHTML = `
  <div class="detail" style="--glow:${coverColor(s)}">
    <div class="detail-backdrop">${coverSrc(s) ? `<img src="${esc(coverSrc(s))}" alt="">` : ''}</div>
    <div class="view-pad">
      <button class="back" data-back>${icon('back', 16)} Indietro</button>
      <section class="detail-head">
        <button class="detail-cover" data-cover title="Cambia copertina">${coverHtml(s)}<span class="cover-edit">${icon('image', 16)} Cambia</span></button>
        <div class="detail-info">
          <div class="detail-badges">${catBadge(s.category)}<span class="pill">${esc(PUB_STATUS[s.pubStatus])}</span>${s.edition ? `<span class="pill">${esc(s.edition)}</span>` : ''}${s.wishlist ? `<span class="pill wish">${icon('bookmark', 12)} Wishlist</span>` : ''}</div>
          <h1>${esc(s.title)}</h1>
          ${s.originalTitle ? `<p class="orig">${esc(s.originalTitle)}</p>` : ''}
          <p class="detail-meta">${esc([s.authors, s.publisher, s.year, s.language].filter(Boolean).join(' · '))}</p>
          ${s.genres.length || s.tags.length ? `<div class="tags">${s.genres.map(g => `<span class="tag">${esc(g)}</span>`).join('')}${s.tags.map(g => `<span class="tag own">#${esc(g)}</span>`).join('')}</div>` : ''}
        </div>
          <div class="detail-actions">
            <select class="select reading" data-reading>${Object.entries(READING).map(([k, v]) => `<option value="${k}" ${s.readingStatus === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
            <span data-rating>${stars(s.rating, true)}</span>
            <button class="icon-btn ${s.favorite ? 'on-fav' : ''}" data-fav title="Preferita">${icon('heart')}</button>
            <button class="icon-btn ${s.wishlist ? 'on' : ''}" data-wish title="Wishlist">${icon('bookmark')}</button>
            <button class="btn ghost sm" data-edit>${icon('edit', 15)} Modifica</button>
            <button class="icon-btn danger" data-del title="Elimina serie">${icon('trash')}</button>
          </div>
          <div class="detail-extra" data-extra></div>
        <div class="detail-stats" data-stats></div>
      </section>

      <section class="block vol-block">
        <div class="block-head">
          <div class="vol-title">
            <h2>${esc(u.units[0].toUpperCase() + u.units.slice(1))}</h2>
            <div class="seg sm"><button data-view="grid" class="${volView === 'grid' ? 'on' : ''}">${icon('grid', 14)} Numeri</button><button data-view="covers" class="${volView === 'covers' ? 'on' : ''}">${icon('image', 14)} Copertine</button></div>
            <button class="btn sm primary" data-quick>${icon('camera', 15)} Aggiungi in serie</button>
          </div>
          <div class="legend">
            <span class="lg"><i class="sw owned"></i>Posseduto</span>
            <span class="lg"><i class="sw read"></i>Letto</span>
            <span class="lg"><i class="sw readOnly"></i>Letto, non mio</span>
            <span class="lg"><i class="sw none"></i>Mancante</span>
          </div>
        </div>
        <div class="vol-tools">
          <input class="input" data-range placeholder="Numeri, es. 1-12, 15">
          <button class="btn sm" data-act="owned">${icon('check', 14)} Posseduti</button>
          <button class="btn sm" data-act="read">${icon('eye', 14)} Letti</button>
          <button class="btn sm ghost" data-act="unread">Non letti</button>
          <button class="btn sm ghost" data-act="remove">${icon('x', 14)} Togli</button>
          <button class="btn sm ghost" data-act="lend">${icon('user', 14)} Presta</button>
          <span class="spacer"></span>
          <button class="btn sm ghost" data-next>${icon('plus', 14)} Nuovo uscito</button>
          <button class="btn sm ghost" data-allread title="Segna come letti tutti quelli che hai">${icon('eye', 14)} Letti tutti</button>
        </div>
        <p class="hint">${TOUCH
          ? 'Tocca un numero: <b>posseduto → letto → mancante</b>. <b>Tieni premuto</b> per prezzo, data, note, valore e prestito.'
          : 'Clic su un numero: <b>posseduto → letto → mancante</b>. Maiusc+clic per un intervallo. Clic destro per prezzo, data, note, valore e prestito.'}</p>
        <div class="vol-grid" data-grid></div>
      </section>

      <div class="two-col">
        <section class="block">
          <div class="block-head"><h2>Note</h2></div>
          <textarea class="input notes" data-notes rows="5" placeholder="Dove l'hai comprato, condizioni, edizioni speciali…">${esc(s.notes)}</textarea>
        </section>
        ${s.description ? `<section class="block"><div class="block-head"><h2>Trama</h2></div><p class="desc">${esc(s.description)}</p></section>` : ''}
      </div>
    </div>
  </div>`;

  const statsEl = root.querySelector('[data-stats]');
  const gridEl = root.querySelector('[data-grid]');

  const drawStats = () => {
    const st = seriesStats(s, db.settings);
    const totalTxt = st.total ? `di ${st.total}` : `<button class="link-btn" data-settotal title="Quanti ne sono usciti?">usciti: ?</button>`;
    statsEl.innerHTML = `
      <div class="stat-ring">${progressRing(st.completion, 76, 7, 'var(--accent)')}<div><b>${st.owned}</b><span>${totalTxt}</span></div><label>Posseduti${st.versions ? ` · +${st.versions} ${st.versions === 1 ? 'versione' : 'versioni'}` : ''}</label></div>
      <div class="stat-ring">${progressRing(st.readPct, 76, 7, 'var(--ok)')}<div><b>${st.ownedRead}</b><span>di ${st.owned}</span></div><label>Letti</label></div>
      <div class="stat-box"><span>Spesa</span><b>${formatMoney(st.spent, cur)}</b>${Math.abs(st.value - st.spent) > 0.005 ? `<small class="${st.value >= st.spent ? 'up' : 'down'}">vale ${formatMoney(st.value, cur)}</small>` : ''}</div>
      <div class="stat-box"><span>Mancanti</span><b>${st.missing.length}</b>${st.missing.length ? `<small>${formatMoney(st.missingCost, cur)}</small>` : ''}</div>`;
  };

  // Riga sotto le azioni: prossima uscita e prestiti.
  const drawExtra = () => {
    const el = root.querySelector('[data-extra]');
    const r = s.nextRelease;
    const lent = Object.entries(s.volumes).filter(([, v]) => v.loan);
    const fmt = d => new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
    el.innerHTML = `
      <button class="extra-chip ${r?.date && r.date <= today() ? 'hot' : ''}" data-release>${icon('bell', 15)}
        ${r?.date ? `Prossima uscita: <b>${r.n != null ? esc(u.short) + ' ' + r.n + ' · ' : ''}${fmt(r.date)}</b>${r.date <= today() ? ' · uscito!' : ''}` : 'Imposta la prossima uscita'}</button>
      ${lent.length ? `<a class="extra-chip warn" href="#/loans">${icon('user', 15)} In prestito: <b>${lent.map(([n, v]) => `${esc(u.short)} ${n} a ${esc(v.loan.to)}`).slice(0, 2).join(', ')}${lent.length > 2 ? ` e altri ${lent.length - 2}` : ''}</b></a>` : ''}`;
    el.querySelector('[data-release]').onclick = () => editRelease();
  };

  const editRelease = () => {
    const r = s.nextRelease || {};
    const nums = Object.keys(s.volumes).map(Number);
    const m = modal({
      title: 'Prossima uscita',
      body: `<div class="form-grid">
        <label class="field"><span>Numero</span><input class="input" type="number" min="0" inputmode="numeric" name="n" value="${r.n ?? (nums.length ? Math.max(...nums) + 1 : 1)}"></label>
        <label class="field"><span>Data di uscita</span><input class="input" type="date" name="date" value="${esc(r.date || '')}"></label>
        <label class="field span2"><span>Esce ogni…</span><select class="select" name="cadence">${Object.entries(CADENCES).map(([k, c]) => `<option value="${k}" ${(s.cadence || 'none') === k ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
        <p class="muted sm span2">Quando segni come posseduto il numero in uscita, passo da solo al successivo spostando la data secondo la cadenza. Le uscite di tutte le serie le trovi in “Uscite”.</p>
      </div>`,
      footer: `${s.nextRelease ? '<button class="btn ghost" data-clear>Rimuovi</button>' : ''}<span class="spacer"></span><button class="btn ghost" data-cancel>Annulla</button><button class="btn primary" data-ok>${icon('check')} Salva</button>`,
    });
    m.el.querySelector('[data-cancel]').onclick = () => m.close();
    m.el.querySelector('[data-clear]')?.addEventListener('click', () => { delete s.nextRelease; delete s.cadence; s.updatedAt = new Date().toISOString(); commit(); m.close(); drawExtra(); });
    m.el.querySelector('[data-ok]').onclick = () => {
      const date = m.el.querySelector('[name=date]').value;
      const n = parseInt(m.el.querySelector('[name=n]').value, 10);
      const cadence = m.el.querySelector('[name=cadence]').value;
      if (!date) { toast('Indica la data di uscita', 'err'); return; }
      s.nextRelease = { n: Number.isFinite(n) ? n : null, date };
      if (cadence !== 'none') s.cadence = cadence; else delete s.cadence;
      s.updatedAt = new Date().toISOString();
      commit(); m.close(); drawExtra();
      toast('Uscita salvata');
    };
  };

  const cellHtml = n => {
    const v = s.volumes[n];
    const state = stateOf(v);
    const nv = v?.owned ? (v.versions?.length || 0) : 0;
    const extra = [v?.variant ? 'variant' : '', v?.note ? 'noted' : '', v?.loan ? 'lent' : '', nv ? 'multi' : ''].join(' ');
    const vers = v?.owned && (v.variant || nv) ? ` · ${volumeCopies(s, n).map(c => c.label).join(', ')}` : '';
    return `<button class="vol ${state} ${extra}" data-n="${n}" title="${esc(`${u.short} ${n} — ${STATE_LABEL[state]}${vers}${v?.price != null ? ` · ${formatMoney(v.price, cur)}` : ''}${v?.loan ? ` · prestato a ${v.loan.to}` : ''}${v?.note ? ` · ${v.note}` : ''}`)}">${n}${nv ? `<i class="vol-x">+${nv}</i>` : ''}</button>`;
  };

  const coverCard = (n, copy = null, many = false) => {
    const v = s.volumes[n];
    const own = srcOf(copy ? copy.cover : v?.cover);
    const img = own || srcOf(v?.cover) || coverSrc(s);
    const label = copy && (many || !isRegular(copy.label)) ? copy.label : '';
    return `<button class="vcard ${stateOf(v)} ${own ? '' : 'generic'}" data-vn="${n}" title="${esc(`${u.short} ${n}${label ? ` · ${label}` : ''} — ${STATE_LABEL[stateOf(v)]}`)}">
      <span class="cover">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<span class="vcard-ph">${esc(s.title)}</span>`}</span>
      <em>${esc(u.short)} ${n}</em>${label ? `<small class="vcard-ver">${esc(label)}</small>` : ''}${v?.read ? `<i class="vcard-read">${icon('eye', 12)}</i>` : ''}
    </button>`;
  };
  const coverCards = n => {
    const copies = volumeCopies(s, n);
    return copies.length ? copies.map(c => coverCard(n, c, copies.length > 1)).join('') : coverCard(n);
  };

  const drawGrid = () => {
    gridEl.classList.toggle('covers', volView === 'covers');
    if (volView === 'covers') {
      const nums = Object.keys(s.volumes).map(Number).sort((a, b) => a - b);
      gridEl.innerHTML = nums.map(coverCards).join('') +
        `<button class="vcard add" data-quickcard><span class="cover">${icon('camera', 28)}<b>Aggiungi in serie</b></span></button>`;
      return;
    }
    const size = gridSize(s);
    let html = '';
    for (let i = 1; i <= size; i++) html += cellHtml(i);
    html += `<button class="vol add" data-addnext title="Aggiungi il prossimo">${icon('plus', 14)}</button>`;
    gridEl.innerHTML = html;
  };

  const updateCells = nums => {
    for (const n of nums) {
      const old = gridEl.querySelector(`[data-n="${n}"]`);
      if (old) old.outerHTML = cellHtml(n);
    }
    if (nums.some(n => !gridEl.querySelector(`[data-n="${n}"]`))) drawGrid();
    drawStats();
    drawExtra();
    autoStatus();
    commit();
  };

  // Se ho letto tutto ciò che ho e la serie è completa, la segno come finita.
  const autoStatus = () => {
    const st = seriesStats(s, db.settings);
    const sel = root.querySelector('[data-reading]');
    if (st.ownedRead > 0 && s.readingStatus === 'plan') s.readingStatus = 'reading';
    if (st.complete && st.unread === 0 && st.ownedRead > 0 && s.readingStatus === 'reading') s.readingStatus = 'completed';
    sel.value = s.readingStatus;
  };

  gridEl.addEventListener('click', e => {
    if (e.target.closest('[data-addnext]')) { addNext(); return; }
    if (e.target.closest('[data-quickcard]')) { openQuickAdd({ series: s }); return; }
    const card = e.target.closest('[data-vn]');
    if (card) { editVolume(+card.dataset.vn); return; }
    const b = e.target.closest('[data-n]');
    if (!b) return;
    const n = +b.dataset.n;
    const next = cycleState(s.volumes[n]);
    if (!e.shiftKey && (next === 'none' || next === 'readOnly') && s.volumes[n]?.versions?.length) {
      lastClicked = n;
      confirmDialog(`Del ${u.short} ${n} hai anche ${volumeCopies(s, n).slice(1).map(c => c.label).join(', ')}: togliendolo spariscono tutte le versioni.`, { title: 'Togliere il numero?', ok: 'Togli', danger: true })
        .then(ok => { if (ok) { applyState(s, n, next); updateCells([n]); } });
      return;
    }
    if (e.shiftKey && lastClicked != null && lastClicked !== n) {
      const target = stateOf(s.volumes[lastClicked]);
      const [a, z] = [Math.min(lastClicked, n), Math.max(lastClicked, n)];
      const nums = [];
      for (let i = a; i <= z; i++) { applyState(s, i, target); nums.push(i); }
      updateCells(nums);
    } else {
      applyState(s, n, next);
      updateCells([n]);
    }
    lastClicked = n;
  });

  let pressTimer = null, pressed = false, lastEditAt = 0;
  const openEdit = n => { if (Date.now() - lastEditAt < 800) return; lastEditAt = Date.now(); editVolume(n); };
  gridEl.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-n]');
    if (!b || e.pointerType === 'mouse') return;
    pressed = false;
    pressTimer = setTimeout(() => { pressed = true; navigator.vibrate?.(20); openEdit(+b.dataset.n); }, 480);
  });
  const cancelPress = () => clearTimeout(pressTimer);
  gridEl.addEventListener('pointerup', cancelPress);
  gridEl.addEventListener('pointercancel', cancelPress);
  gridEl.addEventListener('pointermove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 6) cancelPress(); });
  gridEl.addEventListener('click', e => { if (pressed) { e.stopImmediatePropagation(); e.preventDefault(); pressed = false; } }, true);
  gridEl.addEventListener('contextmenu', e => {
    const b = e.target.closest('[data-n]');
    if (!b) return;
    e.preventDefault();
    openEdit(+b.dataset.n);
  });

  const money = x => x != null ? String(x).replace('.', ',') : '';
  const toNum = t => { t = String(t || '').trim(); return t ? (Number(t.replace(',', '.').replace(/[^\d.]/g, '')) || 0) : undefined; };

  const editVolume = n => {
    const v = s.volumes[n] || {};
    // altre versioni dello stesso numero (Variant, Limited…), modificate qui e salvate con "Salva"
    let vers = (v.versions || []).map(x => ({ ...x }));
    const m = modal({
      title: `${s.title} — ${u.short} ${n}`,
      cls: 'vol-modal',
      body: `
        <div class="vol-edit">
        <button type="button" class="vol-edit-cover" data-vcover title="Cambia copertina">
          <span class="cover">${srcOf(v.cover) ? `<img src="${esc(srcOf(v.cover))}" alt="">` : `<span class="vol-edit-ph">${icon('camera', 26)}</span>`}</span>
          <small>${v.cover ? 'Cambia copertina' : 'Aggiungi copertina'}</small>
        </button>
        <div class="form-grid">
          <div class="field span2"><span>Stato</span>
            <div class="seg wide" data-st>${['none', 'owned', 'read', 'readOnly'].map(k => `<button type="button" data-v="${k}" class="${stateOf(v) === k ? 'on' : ''}">${STATE_LABEL[k]}</button>`).join('')}</div></div>
          <label class="field"><span>Versione</span><input class="input" name="variant" list="ver-names" value="${v.variant ? esc(versionLabel(v)) : ''}" placeholder="Regular"></label>
          <label class="field"><span>Prezzo pagato</span><input class="input" name="price" inputmode="decimal" value="${money(v.price)}" placeholder="${money(volumePrice(s, n, db.settings))}"></label>
          <label class="field"><span>Data acquisto</span><input class="input" type="date" name="date" value="${esc(v.date || '')}"></label>
          <label class="field"><span>Valore attuale${hasEbay() ? ' <button type="button" class="link-btn" data-ebay>eBay</button>' : ''}</span><input class="input" name="value" inputmode="decimal" value="${money(v.value)}" placeholder="come la serie"></label>
          <label class="field"><span>Letto il</span><input class="input" type="date" name="readDate" value="${esc(v.readDate || '')}"></label>
          <label class="field"><span>Prestato a</span><input class="input" name="loanTo" value="${esc(v.loan?.to || '')}" placeholder="nessuno"></label>
          <label class="field"><span>Dal</span><input class="input" type="date" name="loanDate" value="${esc(v.loan?.date || today())}"></label>
          <label class="field span2"><span>Note</span><input class="input" name="note" value="${esc(v.note || '')}" placeholder="Prima ristampa, autografato, condizioni…"></label>
          <div class="field span2 ver-field" data-verfield>
            <span>Altre versioni di questo numero</span>
            <div class="ver-list" data-vers></div>
            <button type="button" class="btn ghost sm ver-add" data-addver>${icon('plus', 14)} Aggiungi una versione</button>
          </div>
          <datalist id="ver-names">${VERSION_NAMES.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
        </div>
        </div>`,
      footer: `<button class="btn ghost" data-cancel>Annulla</button><button class="btn primary" data-ok>${icon('check')} Salva</button>`,
    });
    let state = stateOf(v);
    const verField = m.el.querySelector('[data-verfield]');
    const listEl = m.el.querySelector('[data-vers]');
    const showVers = () => { verField.hidden = !(state === 'owned' || state === 'read'); };
    const drawVers = () => {
      listEl.innerHTML = vers.map(x => `
        <div class="ver-row" data-id="${esc(x.id)}">
          <button type="button" class="ver-cover" data-vercover title="Copertina di questa versione">${srcOf(x.cover) ? `<img src="${esc(srcOf(x.cover))}" alt="">` : icon('camera', 16)}</button>
          <input class="input" data-k="label" list="ver-names" value="${esc(x.label || '')}" placeholder="Variant" aria-label="Versione">
          <input class="input" data-k="price" inputmode="decimal" value="${money(x.price)}" placeholder="Prezzo" aria-label="Prezzo pagato">
          <input class="input" data-k="value" inputmode="decimal" value="${money(x.value)}" placeholder="Valore" aria-label="Valore attuale">
          <button type="button" class="icon-btn danger" data-delver title="Togli questa versione">${icon('trash', 15)}</button>
        </div>`).join('') || `<p class="muted sm ver-empty">Hai anche la variant, la limited o un'altra edizione di questo numero? Aggiungila qui: ognuna ha copertina, prezzo e valore.</p>`;
    };
    const rowOf = el => vers.find(x => x.id === el.closest('[data-id]')?.dataset.id);
    listEl.addEventListener('input', e => {
      const x = rowOf(e.target);
      const k = e.target.dataset.k;
      if (!x || !k) return;
      if (k === 'label') x.label = e.target.value; else x[k] = toNum(e.target.value);
    });
    listEl.addEventListener('click', async e => {
      const x = rowOf(e.target);
      if (!x) return;
      if (e.target.closest('[data-delver]')) { vers = vers.filter(y => y !== x); drawVers(); return; }
      if (e.target.closest('[data-vercover]')) {
        const data = await pickImageFile();
        if (!data) return;
        x.cover = await saveCoverData(data, `${s.id}_v${n}_${x.id}`);
        drawVers();
      }
    });
    m.el.querySelector('[data-addver]').onclick = () => {
      const mainLabel = (m.el.querySelector('[name=variant]').value.trim() || 'Regular').toLowerCase();
      const used = new Set([mainLabel, ...vers.map(x => String(x.label).toLowerCase())]);
      const label = VERSION_NAMES.find(x => !used.has(x.toLowerCase())) || '';
      vers.push({ id: 'x' + Math.random().toString(36).slice(2, 8), label, date: today() });
      drawVers();
      listEl.querySelector('.ver-row:last-child [data-k=label]')?.select();
    };
    m.el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
      state = b.dataset.v;
      m.el.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === b));
      showVers();
    });
    m.el.querySelector('[data-ebay]')?.addEventListener('click', async e => {
      e.preventDefault();
      const b = e.currentTarget;
      b.textContent = '…';
      try {
        const r = await estimateFromEbay(`${s.title} ${s.edition || ''} ${n}`);
        m.el.querySelector('[name=value]').value = String(r.price).replace('.', ',');
        toast(`Prezzo tipico su eBay: ${String(r.price).replace('.', ',')} € (${r.count} annunci)`);
      } catch (err) { toast(err.message, 'err', 4500); }
      b.textContent = 'eBay';
    });
    m.el.querySelector('[data-cancel]').onclick = () => m.close();

    const apply = () => {
      applyState(s, n, state);
      const vol = s.volumes[n];
      if (vol && vol.owned) {
        const price = m.el.querySelector('[name=price]').value.trim();
        if (price) vol.price = Number(price.replace(',', '.')) || 0; else delete vol.price;
        const date = m.el.querySelector('[name=date]').value;
        if (date) vol.date = date;
        const note = m.el.querySelector('[name=note]').value.trim();
        if (note) vol.note = note; else delete vol.note;
        const ver = m.el.querySelector('[name=variant]').value.trim().slice(0, 40);
        if (isRegular(ver)) delete vol.variant; else vol.variant = ver;
        const value = m.el.querySelector('[name=value]').value.trim();
        if (value) vol.value = Number(value.replace(',', '.')) || 0; else delete vol.value;
        const to = m.el.querySelector('[name=loanTo]').value.trim();
        if (to) vol.loan = { to, date: m.el.querySelector('[name=loanDate]').value || today() }; else delete vol.loan;
        const list = vers.map(x => ({ ...x, label: String(x.label || '').trim().slice(0, 40) })).filter(x => x.label);
        for (const x of list) for (const k of ['price', 'value']) if (x[k] == null) delete x[k];
        if (list.length) vol.versions = list; else delete vol.versions;
      }
      if (vol?.read) {
        const rd = m.el.querySelector('[name=readDate]').value;
        if (rd) vol.readDate = rd;
      }
      s.updatedAt = new Date().toISOString();
    };
    const done = () => { m.close(); updateCells([n]); drawExtra(); };
    // Copertina della copia principale: aggiunta rapida (foto o ricerca online) con lo stesso nome di versione.
    m.el.querySelector('[data-vcover]').onclick = () => {
      if (state === 'owned' || state === 'read') { apply(); done(); } else m.close();
      openQuickAdd({ series: s, number: n, version: s.volumes[n]?.owned ? versionLabel(s.volumes[n]) : '' });
    };
    m.el.querySelector('[data-ok]').onclick = async () => {
      const losing = !(state === 'owned' || state === 'read') && (v.versions?.length || vers.length);
      if (losing && !(await confirmDialog(`Togliendo il ${u.short} ${n} spariscono anche le sue altre versioni.`, { title: 'Togliere il numero?', ok: 'Togli', danger: true }))) return;
      apply();
      done();
    };
    drawVers();
    showVers();
  };

  const addNext = () => {
    const nums = Object.keys(s.volumes).map(Number);
    const n = Math.max(s.totalVolumes || 0, nums.length ? Math.max(...nums) : 0) + 1;
    if (!s.totalVolumes || n > s.totalVolumes) s.totalVolumes = n;
    setVolumes(s, [n], { owned: true }, db.settings);
    drawGrid(); drawStats(); drawExtra(); commit();
    toast(`${u.short} ${n} aggiunto`);
  };

  const rangeInput = root.querySelector('[data-range]');
  root.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    const nums = parseRanges(rangeInput.value);
    if (!nums.length) { toast('Scrivi quali numeri, es. 1-10, 12', 'err'); rangeInput.focus(); return; }
    const act = b.dataset.act;
    if (act === 'lend') {
      const own = nums.filter(n => s.volumes[n]?.owned);
      if (!own.length) { toast('Puoi prestare solo numeri che possiedi', 'err'); return; }
      promptDialog(`A chi presti ${esc(u.short)} ${formatRanges(own)}?`, { title: 'Presta', placeholder: 'Nome' }).then(to => {
        if (!to?.trim()) return;
        for (const n of own) s.volumes[n].loan = { to: to.trim(), date: today() };
        s.updatedAt = new Date().toISOString();
        drawGrid(); drawStats(); drawExtra(); commit();
        toast(`Prestati a ${to.trim()}`);
        rangeInput.value = '';
      });
      return;
    }
    if (act === 'owned') setVolumes(s, nums, { owned: true }, db.settings);
    if (act === 'read') setVolumes(s, nums, { read: true }, db.settings);
    if (act === 'unread') setVolumes(s, nums, { read: false }, db.settings);
    if (act === 'remove') {
      const withVers = nums.filter(n => s.volumes[n]?.versions?.length);
      if (withVers.length) {
        confirmDialog(`${esc(u.short)} ${formatRanges(withVers)} ${withVers.length === 1 ? 'ha' : 'hanno'} anche altre versioni (variant…): togliendoli spariscono tutte.`, { title: 'Togliere i numeri?', ok: 'Togli', danger: true })
          .then(ok => {
            if (!ok) return;
            setVolumes(s, nums, { owned: false, read: false }, db.settings);
            drawGrid(); drawStats(); autoStatus(); commit();
            toast(`${formatRanges(nums)} aggiornati`);
            rangeInput.value = '';
          });
        return;
      }
      setVolumes(s, nums, { owned: false, read: false }, db.settings);
    }
    drawGrid(); drawStats(); autoStatus(); commit();
    toast(`${formatRanges(nums)} aggiornati`);
    rangeInput.value = '';
  });
  rangeInput.addEventListener('keydown', e => { if (e.key === 'Enter') root.querySelector('[data-act=owned]').click(); });
  root.querySelector('[data-next]').onclick = addNext;
  root.querySelector('[data-quick]').onclick = () => openQuickAdd({ series: s });
  root.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
    volView = b.dataset.view;
    root.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x === b));
    drawGrid();
  });
  statsEl.addEventListener('click', async e => {
    if (!e.target.closest('[data-settotal]')) return;
    const v = await promptDialog('Quanti ' + u.units + ' sono usciti finora? Lascia vuoto se non lo sai.', { title: 'Numeri usciti', placeholder: String(gridSize(s)) });
    if (v === null) return;
    const t = parseInt(v, 10);
    s.totalVolumes = Number.isFinite(t) && t > 0 ? Math.max(t, ...Object.keys(s.volumes).map(Number)) : null;
    commit(); drawStats(); drawGrid();
  });
  root.querySelector('[data-allread]').onclick = () => {
    setVolumes(s, ownedNumbers(s), { read: true }, db.settings);
    drawGrid(); drawStats(); autoStatus(); commit();
  };

  root.querySelector('[data-reading]').onchange = e => { s.readingStatus = e.target.value; s.updatedAt = new Date().toISOString(); commit(); };
  root.querySelector('[data-rating]').addEventListener('click', e => {
    const st = e.target.closest('[data-star]');
    if (!st) return;
    const n = +st.dataset.star;
    s.rating = s.rating === n ? 0 : n;
    root.querySelector('[data-rating]').innerHTML = stars(s.rating, true);
    commit();
  });
  root.querySelector('[data-fav]').onclick = e => { s.favorite = !s.favorite; e.currentTarget.classList.toggle('on-fav', s.favorite); commit(); };
  root.querySelector('[data-wish]').onclick = () => { s.wishlist = !s.wishlist; commit(); toast(s.wishlist ? 'Aggiunta alla wishlist' : 'Tolta dalla wishlist'); refresh(); };
  root.querySelector('[data-edit]').onclick = () => openSeriesForm({
    initial: s,
    onSave: data => {
      const coverChanged = data.cover !== undefined;
      updateSeries(s.id, data);
      if (coverChanged && data.cover) cacheCoverFor(s).then(refresh);
      refresh();
    },
  });
  root.querySelector('[data-del]').onclick = async () => {
    const ok = await confirmDialog(`“${s.title}” e tutti i suoi ${u.units} spariranno dalla libreria.`, { title: 'Eliminare la serie?', ok: 'Elimina', danger: true });
    if (!ok) return;
    await removeSeries(s.id);
    toast('Serie eliminata');
    location.hash = '#/library';
  };
  root.querySelector('[data-cover]').onclick = () => coverMenu(s, refresh);
  root.querySelector('[data-back]').onclick = () => { if (history.length > 1) history.back(); else location.hash = '#/library'; };

  let notesTimer;
  root.querySelector('[data-notes]').addEventListener('input', e => {
    clearTimeout(notesTimer);
    notesTimer = setTimeout(() => { s.notes = e.target.value; commit({ silent: true }); }, 400);
  });

  drawStats();
  drawGrid();
  drawExtra();
}

function coverMenu(s, refresh) {
  const m = modal({
    title: 'Copertina',
    body: `<div class="menu-list">
      <button data-c="search">${icon('search')}<div><b>Cerca online</b><span>Scegli tra i risultati delle fonti gratuite</span></div></button>
      <button data-c="file">${icon('image')}<div><b>Da un file</b><span>Una foto o una scansione dal PC</span></div></button>
      <button data-c="url">${icon('link')}<div><b>Da un indirizzo web</b><span>Incolla il link di un'immagine</span></div></button>
      ${s.cover ? `<button data-c="remove" class="danger">${icon('trash')}<div><b>Rimuovi</b><span>Torna al segnaposto colorato</span></div></button>` : ''}
    </div>`,
  });
  m.el.querySelector('[data-c=search]').onclick = () => { m.close(); openAddSeries({ pickCoverFor: s }); };
  m.el.querySelector('[data-c=file]').onclick = async () => {
    m.close();
    const data = await pickImageFile();
    if (!data) return;
    s.cover = await saveCoverData(data, s.id);
    s.coverUrl = '';
    commit(); refresh();
  };
  m.el.querySelector('[data-c=url]').onclick = async () => {
    m.close();
    const url = await promptDialog('Indirizzo dell\'immagine', { title: 'Copertina da web', placeholder: 'https://…' });
    if (!url || !/^https?:\/\//.test(url.trim())) return;
    s.coverUrl = url.trim().replace(/^http:/, 'https:');
    s.cover = s.coverUrl;
    commit(); refresh();
    await cacheCoverFor(s); refresh();
  };
  m.el.querySelector('[data-c=remove]')?.addEventListener('click', () => {
    s.cover = ''; s.coverUrl = '';
    commit(); m.close(); refresh();
  });
}
