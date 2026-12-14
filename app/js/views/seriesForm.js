// Modulo di creazione / modifica di una serie.
import { modal, esc, coverHtml, toast } from '../ui.js';
import { icon } from '../icons.js';
import { CATEGORIES, CAT_IDS, READING, PUB_STATUS, PUBLISHERS, parseRanges, normalizeSeries, similarSeries } from '../core/model.js';
import { db } from '../store.js';
import { hasEbay, estimateFromEbay } from '../ebay.js';

export function openSeriesForm({ initial = {}, isNew = false, onSave }) {
  const s = normalizeSeries(initial);
  const cat = s.category;
  const pubs = [...new Set([...PUBLISHERS[cat], ...db.series.map(x => x.publisher).filter(Boolean)])];
  const defPrice = db.settings.defaultPrice[cat];

  const m = modal({
    title: isNew ? 'Nuova serie' : 'Modifica serie',
    wide: true,
    cls: 'form-modal',
    body: `
    <form class="series-form" autocomplete="off">
      <div class="form-side">
        ${coverHtml(s, 'form-cover')}
        <label class="field"><span>URL copertina</span><input class="input" name="coverUrl" value="${esc(s.coverUrl)}" placeholder="https://…"></label>
        ${s.description ? `<p class="form-desc">${esc(s.description.slice(0, 380))}${s.description.length > 380 ? '…' : ''}</p>` : ''}
      </div>
      <div class="form-main">
        <div class="field"><span>Tipo</span>
          <div class="seg wide" data-cats>${CAT_IDS.map(c => `<button type="button" class="${c === cat ? 'on' : ''} cat-${c}" data-cat="${c}">${icon(c, 15)} ${esc(CATEGORIES[c].label)}</button>`).join('')}</div>
        </div>
        <label class="field span2"><span>Titolo *</span><input class="input lg" name="title" value="${esc(s.title === 'Senza titolo' ? '' : s.title)}" required>
          ${isNew ? '<small class="fill-note" data-fill-note hidden></small>' : ''}</label>
        <label class="field"><span>Titolo originale</span><input class="input" name="originalTitle" value="${esc(s.originalTitle)}"></label>
        <label class="field"><span>Autori</span><input class="input" name="authors" value="${esc(s.authors)}"></label>
        <label class="field"><span>Editore</span><input class="input" name="publisher" list="pub-list" value="${esc(s.publisher)}">
          <datalist id="pub-list">${pubs.map(p => `<option value="${esc(p)}">`).join('')}</datalist></label>
        <label class="field"><span>Edizione</span><input class="input" name="edition" value="${esc(s.edition)}" placeholder="Regular, Deluxe, Ultimate…"></label>
        <label class="field"><span data-unit-label>${esc(CATEGORIES[cat].units[0].toUpperCase() + CATEGORIES[cat].units.slice(1))} usciti</span><input class="input" name="totalVolumes" type="number" min="0" value="${s.totalVolumes ?? ''}" placeholder="Sconosciuto"></label>
        <label class="field"><span>Prezzo di copertina</span><input class="input" name="price" inputmode="decimal" value="${s.price ?? ''}" placeholder="${String(defPrice).replace('.', ',')} (predefinito)"></label>
        <label class="field"><span>Valore di mercato a volume${hasEbay() ? ' <button type="button" class="link-btn" data-ebay>stima da eBay</button>' : ''}</span><input class="input" name="valueEach" inputmode="decimal" value="${s.valueEach != null ? String(s.valueEach).replace('.', ',') : ''}" placeholder="come il prezzo"></label>
        <label class="field"><span>Pubblicazione</span><select class="select" name="pubStatus">${Object.entries(PUB_STATUS).map(([k, v]) => `<option value="${k}" ${s.pubStatus === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="field"><span>La mia lettura</span><select class="select" name="readingStatus">${Object.entries(READING).map(([k, v]) => `<option value="${k}" ${s.readingStatus === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="field"><span>Lingua</span><input class="input" name="language" value="${esc(s.language)}"></label>
        <label class="field"><span>Generi</span><input class="input" name="genres" value="${esc(s.genres.join(', '))}" placeholder="Separati da virgola"></label>
        <label class="field span2"><span>Etichette</span><input class="input" name="tags" value="${esc(s.tags.join(', '))}" placeholder="es. scaffale 3, prima edizione, autografato"></label>
        ${isNew ? `<label class="field span2 owned-field"><span>Quali ${esc(CATEGORIES[cat].units)} hai già? <em>es. 1-12, 15, 20-22</em></span>
          <div class="owned-row"><input class="input" name="owned" placeholder="Lascia vuoto se non ne hai ancora"><button type="button" class="btn ghost sm" data-all>Tutti</button></div></label>
          <label class="field span2"><span>Già letti</span><input class="input" name="read" placeholder="es. 1-10"></label>` : ''}
        <label class="field span2"><span>Note</span><textarea class="input" name="notes" rows="3">${esc(s.notes)}</textarea></label>
        <div class="checks span2">
          <label class="check"><input type="checkbox" name="favorite" ${s.favorite ? 'checked' : ''}><span>${icon('heart', 15)} Preferita</span></label>
          <label class="check"><input type="checkbox" name="wishlist" ${s.wishlist ? 'checked' : ''}><span>${icon('bookmark', 15)} Nella wishlist</span></label>
          <label class="check"><input type="checkbox" name="trackMissing" ${s.trackMissing ? 'checked' : ''}><span>${icon('cart', 15)} Mostra nei mancanti</span></label>
        </div>
      </div>
    </form>`,
    footer: `<button class="btn ghost" data-cancel>Annulla</button><button class="btn primary" data-save>${icon('check')} ${isNew ? 'Aggiungi alla libreria' : 'Salva'}</button>`,
  });

  const form = m.el.querySelector('form');
  let category = cat;
  m.el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
    category = b.dataset.cat;
    m.el.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === b));
    const u = CATEGORIES[category].units;
    m.el.querySelector('[data-unit-label]').textContent = u[0].toUpperCase() + u.slice(1) + ' usciti';
    form.price.placeholder = String(db.settings.defaultPrice[category]).replace('.', ',') + ' (predefinito)';
  });
  m.el.querySelector('[data-all]')?.addEventListener('click', () => {
    const t = parseInt(form.totalVolumes.value, 10);
    if (t > 0) form.owned.value = `1-${t}`;
    else toast('Indica prima quanti ne sono usciti', 'err');
  });
  form.coverUrl.addEventListener('change', () => {
    const img = m.el.querySelector('.form-cover img');
    if (img) img.src = form.coverUrl.value;
    else if (form.coverUrl.value) m.el.querySelector('.form-cover').insertAdjacentHTML('beforeend', `<img src="${esc(form.coverUrl.value)}" alt="">`);
  });
  m.el.querySelector('[data-cancel]').onclick = () => m.close();

  // Nuova serie con lo stesso titolo di una che hai già (un'altra edizione): autori, editore e
  // titolo originale li prendo da lì, solo nei campi ancora vuoti (o riempiti da me poco fa).
  if (isNew) {
    const note = m.el.querySelector('[data-fill-note]');
    const filled = new Map(); // campo -> valore messo da me
    const fill = () => {
      const src = similarSeries(db.series, form.title.value.trim());
      const took = [];
      for (const k of ['authors', 'publisher', 'originalTitle']) {
        const el = form[k];
        const mine = filled.has(k) && el.value === filled.get(k);
        if (el.value && !mine) continue;               // scritto da te: non lo tocco
        if (src?.[k]) { el.value = src[k]; filled.set(k, src[k]); took.push(k); }
        else if (mine) { el.value = ''; filled.delete(k); }
      }
      if (src && took.length) {
        if (src.language && !form.language.value) form.language.value = src.language;
        const names = took.map(k => ({ authors: 'autori', publisher: 'editore', originalTitle: 'titolo originale' })[k]);
        const last = names.at(-1);
        const what = names.length > 1 ? `${names.slice(0, -1).join(', ')} ${/^[aeiou]/.test(last) ? 'ed' : 'e'} ${last}` : last;
        const taken = names.length > 1 || last === 'autori' ? 'presi' : 'preso';
        note.innerHTML = `${icon('library', 13)}<span>Hai già <b>${esc(src.title)}${src.edition ? ` (${esc(src.edition)})` : ''}</b>: ${what} ${taken} da lì.</span>`;
        note.hidden = false;
      } else note.hidden = true;
    };
    form.title.addEventListener('change', fill);
    form.title.addEventListener('input', () => { clearTimeout(fill.t); fill.t = setTimeout(fill, 450); });
    if (form.title.value) fill();
  }

  m.el.querySelector('[data-ebay]')?.addEventListener('click', async e => {
    e.preventDefault();
    const b = e.currentTarget;
    const q = [form.title.value, form.edition.value].filter(Boolean).join(' ');
    if (!q.trim()) { toast('Scrivi prima il titolo', 'err'); return; }
    b.textContent = 'cerco…';
    try {
      const r = await estimateFromEbay(q);
      form.valueEach.value = String(r.price).replace('.', ',');
      toast(`Prezzo tipico su eBay: ${String(r.price).replace('.', ',')} € (${r.count} annunci)`);
    } catch (err) { toast(err.message, 'err', 4500); }
    b.textContent = 'stima da eBay';
  });

  const save = () => {
    const f = new FormData(form);
    const title = String(f.get('title') || '').trim();
    if (!title) { form.title.focus(); toast('Il titolo è obbligatorio', 'err'); return; }
    const coverUrl = String(f.get('coverUrl') || '').trim();
    const data = {
      category,
      title,
      originalTitle: f.get('originalTitle').trim(),
      authors: f.get('authors').trim(),
      publisher: f.get('publisher').trim(),
      edition: f.get('edition').trim(),
      totalVolumes: f.get('totalVolumes') === '' ? null : parseInt(f.get('totalVolumes'), 10),
      price: f.get('price') === '' ? null : Number(String(f.get('price')).replace(',', '.').replace(/[^\d.]/g, '')) || null,
      valueEach: f.get('valueEach') === '' ? undefined : Number(String(f.get('valueEach')).replace(',', '.').replace(/[^\d.]/g, '')) || undefined,
      pubStatus: f.get('pubStatus'),
      readingStatus: f.get('readingStatus'),
      language: f.get('language').trim(),
      genres: f.get('genres').split(',').map(x => x.trim()).filter(Boolean),
      tags: f.get('tags').split(',').map(x => x.trim()).filter(Boolean),
      notes: f.get('notes'),
      favorite: !!f.get('favorite'),
      wishlist: !!f.get('wishlist'),
      trackMissing: !!f.get('trackMissing'),
      coverUrl,
    };
    if (coverUrl !== s.coverUrl) data.cover = coverUrl;
    const extra = isNew ? { owned: parseRanges(f.get('owned')), read: parseRanges(f.get('read')) } : {};
    m.close();
    onSave(data, extra);
  };
  m.el.querySelector('[data-save]').onclick = save;
  form.addEventListener('submit', e => { e.preventDefault(); save(); });
  setTimeout(() => form.title.focus(), 60);
}
