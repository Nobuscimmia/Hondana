// Aggiunta rapida: copertina (foto + AI) oppure codice a barre (ISBN / codice da edicola)
// -> copertina migliore -> salvataggio. Pensata per inserire tanti albi di fila.
// Su PC usa la webcam (e ZXing per i codici); sul telefono la fotocamera e il lettore ML Kit.
import { modal, esc, toast, shrinkImage, readFileAsDataUrl } from '../ui.js';
import { icon } from '../icons.js';
import { db, commit, addSeries, getSeries } from '../store.js';
import { CATEGORIES, CAT_IDS, matchSeries, sortSeries, titleSimilarity, gridSize, numberAfterTitle, similarSeries, fillFromSeries, learnAlias, seriesTitleScore, addCopy, findCopy, copyByIsbn, isRegular, versionLabel, VERSION_NAMES, volumePrice } from '../core/model.js';
import { parseBarcode, seriesForBarcode, barcodeKey } from '../core/barcode.js';
import { identifyCover, canIdentify, cacheCover, saveCoverData, imagePreview, isAndroid, hasNativeScanner, scanBarcode } from '../platform.js';
import { decodeVideo, decodeImage, scannerReady } from '../barcodeScan.js';
import { lookupIsbn } from '../isbn.js';
import { findVolumeCovers } from '../covers.js';
import { search } from '../online.js';

const aiKey = () => (db.settings.aiProvider === 'claude' ? db.settings.claudeKey : db.settings.geminiKey) || '';
const KIND_LABEL = { isbn: 'ISBN', periodical: 'Codice da edicola', ean: 'Codice a barre' };

function nextNumber(s) {
  const nums = Object.keys(s.volumes).map(Number);
  return (nums.length ? Math.max(...nums) : 0) + 1;
}

// Dalla copertina o dal titolo dell'ISBN: "Variant", "Limited"… (vuoto = Regular).
const VARIANT_RE = /\b(variant(?:\s+cover)?|limited(?:\s+edition)?|edizione\s+limitata|metal|foil|blank|sketch|virgin)\b/i;
const variantFromText = t => {
  const m = VARIANT_RE.exec(String(t || ''));
  if (!m) return '';
  const w = m[1].toLowerCase();
  return w.startsWith('variant') ? 'Variant' : w.startsWith('limited') || w.startsWith('edizione') ? 'Limited' : w[0].toUpperCase() + w.slice(1);
};
const parsePrice = t => { const x = String(t ?? '').trim(); if (!x) return null; const v = Number(x.replace(',', '.').replace(/[^\d.]/g, '')); return Number.isFinite(v) ? v : null; };

export function openQuickAdd({ series = null, number = null, mode = null, version = '' } = {}) {
  let startVersion = isRegular(version) ? '' : version;   // versione già scelta (dalla scheda del volume)
  let stream = null;
  let scanTimer = null;
  let photo = null;          // dataURL della foto scattata
  let info = null;           // dati riconosciuti / modificati
  let code = null;           // codice a barre letto (parseBarcode)
  let extraCovers = [];      // copertine trovate dall'ISBN (le più affidabili)
  let notes = [];            // avvisi da mostrare nella schermata di verifica
  let candidates = [];
  let chosen = 'photo';      // indice candidato o 'photo'
  let added = 0;
  let busy = false;
  let capMode = mode || db.settings.quickMode || 'cover';   // 'cover' | 'barcode'
  const fixed = series ? getSeries(series.id) : null;

  const m = modal({
    title: fixed ? `Aggiungi in serie · ${fixed.title}` : 'Aggiunta rapida',
    wide: true,
    cls: 'quick-modal',
    body: `<div class="qa" data-qa></div>`,
    onClose: () => { stopScan(); stopCamera(); document.removeEventListener('paste', onPaste); },
  });
  const root = m.el.querySelector('[data-qa]');

  // ---------- webcam (PC) ----------
  async function startCamera(deviceId) {
    stopCamera();
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } } : { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: 'environment', advanced: [{ focusMode: 'continuous' }] },
        audio: false,
      });
      attachStream();
      const sel = root.querySelector('[data-cams]');
      if (sel && !sel.options.length) {
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
        if (cams.length > 1) {
          const cur = stream.getVideoTracks()[0]?.getSettings().deviceId;
          sel.innerHTML = cams.map((c, i) => `<option value="${esc(c.deviceId)}" ${c.deviceId === cur ? 'selected' : ''}>${esc(c.label || `Fotocamera ${i + 1}`)}</option>`).join('');
          sel.hidden = false;
        }
      }
    } catch (e) {
      toast(e.name === 'NotFoundError' ? 'Nessuna fotocamera trovata: usa “Scegli foto”' : 'Fotocamera non disponibile', 'err');
    }
  }
  function attachStream() {
    const v = root.querySelector('video');
    if (!v || !stream) return;
    v.srcObject = stream;
    v.play().catch(() => {});
    root.querySelector('[data-cam-wrap]')?.classList.add('live');
    if (capMode === 'barcode') startScan();
  }
  function stopCamera() {
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
  }
  function startScan() {
    stopScan();
    if (!scannerReady()) return;
    scanTimer = setInterval(() => {
      if (busy) return;
      const text = decodeVideo(root.querySelector('video'));
      if (text) { stopScan(); handleBarcode(text); }
    }, 280);
  }
  function stopScan() { clearInterval(scanTimer); scanTimer = null; }

  async function snap() {
    const v = root.querySelector('video');
    if (!stream || !v?.videoWidth) { await startCamera(); return; }
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    await usePhoto(c.toDataURL('image/jpeg', 0.92));
  }

  // Foto arrivata (scatto, file, incolla, trascina): in modalità codice cerco il codice, altrimenti la leggo.
  async function usePhoto(dataUrl) {
    if (capMode === 'barcode') {
      drawBusy('Cerco il codice a barre nella foto…');
      const text = await decodeImage(dataUrl).catch(() => null);
      if (text) return handleBarcode(text);
      toast('Nessun codice a barre trovato nella foto', 'err');
      drawCapture();
      return;
    }
    photo = await shrinkImage(dataUrl, 1400);
    await analyze();
  }
  async function onPaste(e) {
    const item = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/'));
    if (!item || busy) return;
    e.preventDefault();
    await usePhoto(await readFileAsDataUrl(item.getAsFile()));
  }
  document.addEventListener('paste', onPaste);

  function pickPhoto(camera) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    if (camera) inp.setAttribute('capture', 'environment');   // sul telefono apre direttamente la fotocamera
    inp.onchange = async () => { if (inp.files[0]) await usePhoto(await readFileAsDataUrl(inp.files[0])); };
    inp.click();
  }

  async function nativeScan() {
    drawBusy('Apro il lettore di codici…');
    try {
      const text = await scanBarcode();
      if (text) { await handleBarcode(text); return; }
    } catch (e) {
      // chiudere il lettore senza leggere nulla non è un errore
      if (!/cancel|failed to scan/i.test(e.message || '')) toast(e.message || 'Lettura non riuscita', 'err', 6000);
    }
    drawCapture();
  }

  // ---------- passo 1: scatto o lettura del codice ----------
  function drawCapture() {
    const keyMissing = capMode === 'cover' && (!aiKey() || !canIdentify());
    const numField = fixed ? `<label class="field"><span>Numero</span><input class="input lg" data-num type="number" min="0" inputmode="numeric" value="${number ?? nextNumber(fixed)}"></label>` : '';
    const modeSeg = `<div class="seg wide qa-mode">
        <button data-mode="cover" class="${capMode === 'cover' ? 'on' : ''}">${icon('camera', 15)} Copertina</button>
        <button data-mode="barcode" class="${capMode === 'barcode' ? 'on' : ''}">${icon('barcode', 15)} Codice a barre</button>
      </div>`;
    const counter = added ? `<div class="qa-count">${icon('check', 16)} ${added} aggiunt${added === 1 ? 'o' : 'i'} in questa sessione</div>` : '';
    const manual = capMode === 'barcode' ? `<label class="field"><span>Oppure scrivi il codice</span>
        <div class="owned-row"><input class="input" data-code inputmode="numeric" placeholder="978…"><button class="btn sm" data-code-go>${icon('search', 15)}</button></div></label>` : '';
    const aiNote = keyMissing ? `<div class="qa-note">${icon('sparkles', 16)}<div><b>Riconoscimento automatico spento.</b> Aggiungi una chiave AI gratuita (Google Gemini) in <a href="#/settings" data-go-settings>Impostazioni</a>: leggerà titolo e numero dalla foto. Senza chiave scegli tu serie e numero.</div></div>` : '';

    if (isAndroid) {
      root.innerHTML = `
        <div class="qa-mobile">
          ${counter}${modeSeg}${numField}
          ${capMode === 'cover'
            ? `<button class="qa-big" data-camera>${icon('camera', 34)}<b>Fotografa la copertina</b><span>L'AI legge serie e numero, poi cerco la copertina migliore</span></button>
               <button class="btn" data-gallery>${icon('image')} Scegli dalla galleria</button>`
            : `<button class="qa-big" data-native>${icon('barcode', 34)}<b>Leggi il codice a barre</b><span>Sul retro del volume: ISBN o codice da edicola</span></button>`}
          ${fixed ? `<button class="btn ghost" data-nophoto>${icon('search')} Senza foto: cerca la copertina del numero</button>` : ''}
          ${manual}${aiNote}
        </div>`;
      root.querySelector('[data-camera]')?.addEventListener('click', () => pickPhoto(true));
      root.querySelector('[data-gallery]')?.addEventListener('click', () => pickPhoto(false));
      root.querySelector('[data-native]')?.addEventListener('click', nativeScan);
    } else {
      root.innerHTML = `
        <div class="qa-capture">
          <div class="cam ${capMode === 'barcode' ? 'barcode' : ''}" data-cam-wrap data-drop>
            <video playsinline muted></video>
            <div class="cam-guide"><span></span></div>
            <div class="cam-empty">${icon(capMode === 'barcode' ? 'barcode' : 'camera', 40)}<b>${capMode === 'barcode' ? 'Inquadra il codice a barre' : 'Inquadra la copertina'}</b><span>oppure trascina qui una foto, o incollala con Ctrl+V</span></div>
            ${capMode === 'barcode' ? '<div class="cam-hint">Avvicina il retro del volume: lo leggo da solo</div>' : ''}
          </div>
          <div class="qa-side">
            ${counter}${modeSeg}${numField}
            <button class="btn primary lg" data-snap>${icon('camera')} ${capMode === 'barcode' ? 'Scatta il codice' : 'Scatta'}</button>
            <button class="btn" data-file>${icon('image')} Scegli foto…</button>
            ${fixed ? `<button class="btn ghost" data-nophoto>${icon('search')} Senza foto: cerca la copertina</button>` : ''}
            ${manual}
            <select class="select" data-cams hidden></select>
            ${aiNote}
            <p class="muted sm">${capMode === 'barcode'
              ? 'ISBN (libri e manga) e codici da edicola (Bonelli, Disney…). Il numero dell\'albo si legge dalle cifre piccole accanto al codice.'
              : 'Consiglio: copertina dritta, ben illuminata, che riempia il riquadro.'}</p>
          </div>
        </div>`;
      root.querySelector('[data-snap]')?.addEventListener('click', snap);
      root.querySelector('[data-file]').onclick = () => pickPhoto(false);
      root.querySelector('[data-cams]').onchange = e => startCamera(e.target.value);
      const drop = root.querySelector('[data-drop]');
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', async e => {
        e.preventDefault(); drop.classList.remove('over');
        const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
        if (f) await usePhoto(await readFileAsDataUrl(f));
      });
      if (stream) attachStream(); else startCamera();
    }

    root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
      capMode = b.dataset.mode;
      db.settings.quickMode = capMode;
      commit({ silent: true, fromSync: true });
      stopScan();
      drawCapture();
    });
    root.querySelector('[data-nophoto]')?.addEventListener('click', async () => {
      photo = null; code = null; extraCovers = []; notes = [];
      info = baseInfo();
      await lookupCovers();
    });
    const codeInp = root.querySelector('[data-code]');
    const goCode = () => { if (codeInp.value.trim()) handleBarcode(codeInp.value.trim()); };
    root.querySelector('[data-code-go]')?.addEventListener('click', goCode);
    codeInp?.addEventListener('keydown', e => { if (e.key === 'Enter') goCode(); });
    root.querySelector('[data-go-settings]')?.addEventListener('click', () => m.close());
  }

  function drawBusy(text) {
    root.innerHTML = `<div class="qa-busy">
      ${photo ? `<img src="${photo}" alt="">` : code ? `<div class="qa-code-big">${icon('barcode', 40)}<b>${esc(code.raw)}</b></div>` : ''}
      <div><span class="spinner"></span><b>${esc(text)}</b></div>
    </div>`;
  }

  function baseInfo() {
    const fixedNum = fixed ? parseInt(root.querySelector('[data-num]')?.value, 10) : NaN;
    return fixed
      ? { found: true, category: fixed.category, series_title: fixed.title, volume_number: Number.isFinite(fixedNum) ? fixedNum : null, publisher: fixed.publisher, authors: fixed.authors, edition: fixed.edition, version: startVersion, price: '' }
      : { found: false, category: 'manga', series_title: '', volume_number: null, publisher: '', authors: '', edition: '', version: '', price: '' };
  }

  // ---------- passo 2a: riconoscimento della foto ----------
  async function analyze() {
    busy = true;
    code = null; extraCovers = [];
    info = baseInfo();
    notes = [];
    if (!aiKey()) {
      const name = db.settings.aiProvider === 'claude' ? 'Claude' : 'Gemini';
      notes.push({ err: true, text: `Riconoscimento spento: manca la chiave di ${name} su questo dispositivo (Impostazioni → Riconoscimento copertine). Scegli tu serie e numero.` });
    } else if (canIdentify()) {
      drawBusy('Leggo la copertina…');
      try {
        const r = await identifyCover(photo, { provider: db.settings.aiProvider || 'gemini', key: aiKey(), hint: fixed?.title || '' });
        if (fixed) {
          if (r.volume_number != null) info.volume_number = r.volume_number;
        } else {
          info = { ...r, version: '', price: '' };
        }
        const ver = String(r.cover_variant || '').trim() || variantFromText(r.edition);
        if (ver && !isRegular(ver) && !startVersion) info.version = ver.slice(0, 40);
        if (!r.found) notes.push({ err: true, text: 'L\'AI non è sicura che sia una copertina: controlla serie e numero.' });
        else if (!r.series_title) notes.push({ err: true, text: 'L\'AI non è riuscita a leggere il titolo: scrivilo tu.' });
      } catch (e) {
        notes.push({ err: true, text: 'Riconoscimento non riuscito: ' + (e.message || 'errore sconosciuto') });
      }
    }
    await lookupCovers();
  }

  // ---------- passo 2b: codice a barre ----------
  async function handleBarcode(raw) {
    const p = parseBarcode(raw);
    if (p.kind === 'unknown') { toast(`Codice non riconosciuto: ${raw}`, 'err'); if (!isAndroid) drawCapture(); return; }
    busy = true;
    photo = null; code = p; extraCovers = []; notes = [];
    info = baseInfo();
    const known = fixed || seriesForBarcode(db.series, p);
    if (known && !fixed) {
      info = { ...info, seriesId: known.id, category: known.category, series_title: known.title, publisher: known.publisher, authors: known.authors, edition: known.edition };
    }
    if (p.kind === 'isbn') {
      drawBusy('Cerco il volume dall\'ISBN…');
      const res = await lookupIsbn(p.isbn, { googleKey: db.settings.googleKey }).catch(() => ({ found: null, errors: [] }));
      const r = res.found;
      if (res.errors.includes('google-quota') && !r) notes.push({ err: true, text: 'Google Books senza chiave è bloccato per tutti (quota esaurita): aggiungi una chiave gratuita in Impostazioni → Ricerca online per trovare molti più manga dall\'ISBN.' });
      if (r) {
        if (r.source === 'ricerca web') notes.push({ text: 'Trovato con una ricerca sul web: controlla che serie e numero siano giusti.' });
        if (!known) {
          info = { ...info, series_title: r.series_title, publisher: r.publisher, authors: r.authors, category: r.category || info.category, description: r.description };
        }
        const target = known || currentSeries();
        const num = r.volume_number ?? numberAfterTitle(r.fullTitle, target?.title || r.series_title) ?? (target?.originalTitle ? numberAfterTitle(r.fullTitle, target.originalTitle) : null);
        if (num != null) info.volume_number = num;
        info.isbnTitle = r.fullTitle;
        if (!info.version) info.version = variantFromText(r.fullTitle);
        extraCovers = r.covers.map(c => ({ ...c, label: 'Questa edizione (ISBN)', score: 1 }));
      } else if (!known) {
        notes.push({ err: true, text: `ISBN ${p.isbn} non trovato online: scegli tu serie e numero. Lo salvo sul volume, così la prossima volta lo riconosco.` });
      }
      const seen = known && copyByIsbn(known, p.isbn);
      if (seen) { info.volume_number = seen.n; info.version = isRegular(seen.label) ? '' : seen.label; }
    } else {
      // Codice da edicola: il numero viene dall'estensione; la testata da un'associazione già fatta.
      if (p.issue != null) info.volume_number = p.issue;
      else if (known) info.volume_number = info.volume_number ?? nextNumber(known);
      if (p.issue == null && !known) notes.push({ text: 'Il numero dell\'albo non si legge dal codice: scrivilo tu.' });
    }
    await lookupCovers();
  }

  async function lookupCovers() {
    busy = true;
    candidates = [...extraCovers];
    chosen = 'photo';
    const target = currentSeries();
    const title = target?.title || info.series_title;
    if (title && info.volume_number != null) {
      drawBusy('Cerco la copertina migliore…');
      const { candidates: c, errors } = await findVolumeCovers({
        title,
        originalTitle: target?.originalTitle || '',
        n: info.volume_number,
        category: target?.category || info.category,
        publisher: target?.publisher || info.publisher,
        googleKey: db.settings.googleKey,
        comicVineKey: db.settings.comicVineKey,
      });
      const seen = new Set(candidates.map(x => x.url));
      candidates.push(...c.filter(x => !seen.has(x.url)));
      if (errors.length) console.warn('Fonti copertine:', errors);
    }
    candidates = candidates.slice(0, 8);
    await Promise.all(candidates.map(async x => { x.preview = await imagePreview(x.url); }));
    if (candidates.length) chosen = 0;
    busy = false;
    drawReview();
  }

  function currentSeries() {
    if (fixed) return fixed;
    if (info.seriesId === '__new') return null;
    if (info.seriesId) return getSeries(info.seriesId);
    if (!info.series_title) return null;
    const hit = matchSeries(db.series, { title: info.series_title, category: info.category, edition: info.edition });
    if (hit) info.seriesId = hit.series.id;
    return hit?.series || null;
  }

  // Serie nuova con lo stesso titolo di una che hai già (un'altra edizione): autori ed editore da lì.
  // Lo faccio una volta per titolo, così non rimetto i dati se nel frattempo li hai corretti.
  function prefillFromLibrary() {
    if (!info.series_title) return null;
    if (info.filledFor !== info.series_title) {
      info.filledFor = info.series_title;
      const src = similarSeries(db.series, info.series_title);
      info.filledFrom = src && fillFromSeries(info, src, { authorsToo: true }).length ? src.id : null;
    }
    return info.filledFrom ? getSeries(info.filledFrom) : null;
  }

  // Cosa succede salvando: numero nuovo, nuova versione di un numero che hai, o copia che hai già.
  function statusHtml(target) {
    const n = info.volume_number;
    if (!target || n == null) return '';
    const ver = String(info.version || '').trim();
    const label = isRegular(ver) ? '' : ver;
    const v = target.volumes[n];
    const unit = CATEGORIES[target.category].short;
    if (findCopy(target, n, label || 'Regular')) {
      return `<span class="qa-warn">${icon('check', 14)} Lo hai già${label ? ` (${esc(label)})` : ''}: aggiorno copertina e prezzo</span>${!label ? `<small class="qa-sub">È una variant o una limited? Scrivilo in “Versione”.</small>` : ''}`;
    }
    if (v?.owned) return `<span class="qa-ok">${icon('plus', 14)} Nuova versione del ${esc(unit)} ${n}: ${esc(label || 'Regular')} (hai già ${esc(versionLabel(v))})</span>`;
    return `<span class="qa-ok">${icon('plus', 14)} Lo aggiungo a “${esc(target.title)}”${label ? ` · ${esc(label)}` : ''}</span>`;
  }

  function pricePlaceholder(target) {
    const n = info.volume_number;
    if (target && n != null) return String(volumePrice(target, n, db.settings)).replace('.', ',');
    const def = db.settings.defaultPrice?.[info.category];
    return def != null ? String(def).replace('.', ',') : 'Prezzo';
  }

  // ---------- passo 3: verifica e salvataggio ----------
  function drawReview() {
    const target = currentSeries();
    const n = info.volume_number;
    const options = sortSeries(db.series, 'title');
    const learnNote = code && code.kind !== 'isbn' && !fixed && !seriesForBarcode(db.series, code);
    const filledFrom = !fixed && !target ? prefillFromLibrary() : null;
    // Il titolo letto è diverso da quelli noti della serie scelta: lo ricorderò.
    const aliasNote = !fixed && target && info.series_title && seriesTitleScore(target, info.series_title) < 0.95;
    const fromSeries = target && !fixed ? [target.authors, target.publisher].filter(Boolean).join(' · ') : '';
    const addToSeries = target && !fixed ? [!target.authors && info.authors, !target.publisher && info.publisher].filter(Boolean).join(' · ') : '';
    root.innerHTML = `
      <div class="qa-review">
        <div class="qa-left">
          ${photo ? `<div class="qa-photo"><img src="${photo}" alt=""><span>La tua foto</span></div>`
            : code ? `<div class="qa-photo none code">${icon('barcode', 34)}<b>${esc(KIND_LABEL[code.kind] || 'Codice')}</b><span>${esc(code.isbn || code.ean || code.raw)}${code.addon ? ` · ${esc(code.addon)}` : ''}</span></div>`
            : `<div class="qa-photo none">${icon('image', 30)}<span>Nessuna foto</span></div>`}
          <button class="btn ghost sm" data-retake>${icon(code ? 'barcode' : 'camera', 15)} ${code ? 'Leggi un altro codice' : 'Rifai la foto'}</button>
        </div>
        <div class="qa-main">
          ${notes.map(n => `<div class="qa-note ${n.err ? 'bad' : ''}">${icon(n.err ? 'x' : 'sparkles', 16)}<div>${esc(n.text)}</div></div>`).join('')}
          ${info.isbnTitle ? `<p class="qa-isbn">${icon('book', 15)} ${esc(info.isbnTitle)}</p>` : ''}
          ${learnNote ? `<div class="qa-note">${icon('barcode', 16)}<div>Scegli la serie di questo codice: <b>la prossima volta la riconosco da sola</b>.</div></div>` : ''}
          ${aliasNote ? `<div class="qa-note">${icon('sparkles', 16)}<div>Ho letto “${esc(info.series_title)}”: ricorderò che è <b>${esc(target.title)}</b>, così la prossima volta la riconosco da sola.</div></div>` : ''}
          ${filledFrom ? `<div class="qa-note">${icon('library', 16)}<div>Hai già <b>${esc(filledFrom.title)}${filledFrom.edition ? ` (${esc(filledFrom.edition)})` : ''}</b>: autori ed editore li ho presi da lì. Correggili se questa edizione è diversa.</div></div>` : ''}
          <div class="form-grid">
            ${fixed ? '' : `
            <label class="field span2"><span>Serie</span>
              <select class="select wide-sel" data-series>
                <option value="__new" ${!target ? 'selected' : ''}>＋ Nuova serie${info.series_title ? `: ${esc(info.series_title)}` : ''}</option>
                ${options.map(s => `<option value="${s.id}" ${target?.id === s.id ? 'selected' : ''}>${esc(s.title)}${s.edition ? ` (${esc(s.edition)})` : ''} — ${esc(CATEGORIES[s.category].label)}</option>`).join('')}
              </select></label>
            ${!target ? `
              <label class="field span2"><span>Titolo della nuova serie</span><input class="input" data-f="series_title" value="${esc(info.series_title)}"></label>
              <div class="field span2"><span>Tipo</span><div class="seg wide" data-cats>${CAT_IDS.map(c => `<button type="button" class="cat-${c} ${info.category === c ? 'on' : ''}" data-cat="${c}">${icon(c, 15)} ${esc(CATEGORIES[c].label)}</button>`).join('')}</div></div>
              <label class="field"><span>Editore</span><input class="input" data-f="publisher" value="${esc(info.publisher)}"></label>
              <label class="field"><span>Autori</span><input class="input" data-f="authors" value="${esc(info.authors)}"></label>` : ''}`}
            <label class="field"><span>${esc(CATEGORIES[target?.category || info.category].unit)}</span>
              <div class="owned-row"><input class="input lg" type="number" min="0" inputmode="numeric" data-n value="${n ?? ''}" placeholder="?"><button class="btn ghost sm" data-research title="Cerca di nuovo le copertine per questo numero">${icon('search', 15)}</button></div></label>
            <div class="field"><span>&nbsp;</span><div data-status>${statusHtml(target)}</div></div>
            <label class="field"><span>Versione</span><input class="input" data-f="version" list="qa-ver-names" value="${esc(info.version || '')}" placeholder="Regular"></label>
            <label class="field"><span>Prezzo pagato</span><input class="input" data-f="price" inputmode="decimal" value="${esc(info.price ?? '')}" placeholder="${esc(pricePlaceholder(target))}"></label>
            <datalist id="qa-ver-names">${VERSION_NAMES.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
            ${fromSeries || addToSeries ? `<p class="qa-isbn span2">${icon('user', 15)} <span>${fromSeries ? `Autori ed editore della serie: <b>${esc(fromSeries)}</b>` : ''}${fromSeries && addToSeries ? ' · ' : ''}${addToSeries ? `aggiungo alla serie: <b>${esc(addToSeries)}</b>` : ''}</span></p>` : ''}
          </div>

          <div class="qa-covers-head"><h3>Copertina</h3><span class="muted sm">${candidates.length ? `${candidates.length} trovate online · scegli la migliore` : (n == null ? 'Indica il numero per cercarla online' : photo ? 'Nessuna trovata online: userò la tua foto' : 'Nessuna trovata online')}</span></div>
          <div class="qa-covers">
            ${candidates.map((c, i) => `
              <button class="qa-cover ${chosen === i ? 'on' : ''}" data-pick="${i}" title="${esc(c.source)}">
                <span class="cover"><img src="${esc(c.preview || c.url)}" alt="" loading="lazy"></span>
                <b>${esc(c.source)}</b><small>${esc(c.label || '')}</small>
              </button>`).join('')}
            ${photo ? `<button class="qa-cover ${chosen === 'photo' ? 'on' : ''}" data-pick="photo"><span class="cover"><img src="${photo}" alt=""></span><b>La tua foto</b><small>Ritagliata così com'è</small></button>` : ''}
          </div>
        </div>
      </div>
      <div class="qa-actions">
        <button class="btn ghost" data-close-qa>Chiudi</button>
        <span class="spacer"></span>
        <button class="btn" data-save="close">${icon('check')} Salva</button>
        <button class="btn primary" data-save="next">${icon(capMode === 'barcode' ? 'barcode' : 'camera')} Salva e ${capMode === 'barcode' ? 'leggi' : 'scatta'} il prossimo</button>
      </div>`;

    root.querySelector('[data-retake]').onclick = () => {
      photo = null; code = null;
      if (isAndroid && capMode === 'barcode') { drawCapture(); nativeScan(); } else drawCapture();
    };
    root.querySelector('[data-close-qa]').onclick = () => m.close();
    root.querySelector('[data-series]')?.addEventListener('change', e => {
      info.seriesId = e.target.value;
      if (info.seriesId !== '__new') {
        const s = getSeries(info.seriesId);
        info.category = s.category;
        if (code && code.kind !== 'isbn' && info.volume_number == null) info.volume_number = nextNumber(s);
      }
      lookupCovers();
    });
    root.querySelectorAll('[data-f]').forEach(inp => inp.addEventListener('change', () => { info[inp.dataset.f] = inp.value.trim(); }));
    // la versione cambia cosa succede salvando (nuova versione o copia che hai già)
    root.querySelector('[data-f="version"]').addEventListener('input', e => {
      info.version = e.target.value.trim();
      root.querySelector('[data-status]').innerHTML = statusHtml(currentSeries());
    });
    root.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
      info.category = b.dataset.cat;
      root.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === b));
    });
    const numInp = root.querySelector('[data-n]');
    numInp.addEventListener('input', () => {
      const v = parseInt(numInp.value, 10);
      info.volume_number = Number.isFinite(v) ? v : null;
      root.querySelector('[data-status]').innerHTML = statusHtml(currentSeries());
    });
    numInp.addEventListener('change', () => { const v = parseInt(numInp.value, 10); info.volume_number = Number.isFinite(v) ? v : null; lookupCovers(); });
    root.querySelector('[data-research]').onclick = () => {
      const t = root.querySelector('[data-f="series_title"]');
      if (t) info.series_title = t.value.trim();
      const v = parseInt(numInp.value, 10); info.volume_number = Number.isFinite(v) ? v : null;
      lookupCovers();
    };
    root.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      chosen = b.dataset.pick === 'photo' ? 'photo' : +b.dataset.pick;
      root.querySelectorAll('[data-pick]').forEach(x => x.classList.toggle('on', x === b));
    });
    root.querySelectorAll('[data-save]').forEach(b => b.onclick = () => save(b.dataset.save === 'next'));
  }

  async function save(again) {
    if (busy) return;
    root.querySelectorAll('[data-f]').forEach(inp => { info[inp.dataset.f] = inp.value.trim(); });
    const n = parseInt(root.querySelector('[data-n]').value, 10);
    if (!Number.isFinite(n)) { toast('Scrivi il numero del volume', 'err'); root.querySelector('[data-n]').focus(); return; }
    let s = currentSeries();
    if (!s && !info.series_title) { toast('Scrivi il titolo della serie', 'err'); return; }
    busy = true;
    drawBusy('Salvo…');
    try {
      let isNew = false;
      if (!s) {
        s = addSeries({ title: info.series_title, originalTitle: info.originalTitle || '', category: info.category, publisher: info.publisher, authors: info.authors, edition: info.edition, description: info.description || '', pubStatus: 'ongoing', readingStatus: 'plan' });
        isNew = true;
      } else {
        // Il titolo letto (foto o ISBN) diventa un nome noto della serie: la prossima volta la trovo da sola.
        if (!fixed && info.series_title) learnAlias(s, info.series_title);
        // Se alla serie mancano autori o editore, li prendo da quanto letto.
        fillFromSeries(s, { authors: info.authors, publisher: info.publisher });
      }
      const { copy: vol, isVersion } = addCopy(s, n, { label: info.version }, db.settings);
      const price = parsePrice(info.price);
      if (price != null) vol.price = price;
      if (code?.kind === 'isbn') vol.isbn = code.isbn;
      // Testata da edicola: ricordo il codice per riconoscerla da sola la prossima volta.
      if (code && code.kind !== 'isbn') {
        const key = barcodeKey(code);
        if (key && !(s.barcodes || []).includes(key)) s.barcodes = [...(s.barcodes || []), key];
      }
      const cand = chosen === 'photo' ? null : candidates[chosen];
      const volId = isVersion ? `${s.id}_v${n}_${vol.id}` : `${s.id}_v${n}`;
      if (cand) {
        const local = await cacheCover(cand.full || cand.url, volId);
        vol.cover = local.startsWith('local:') ? local : (await cacheCover(cand.url, volId)) || cand.url;
      } else if (photo) {
        vol.cover = await saveCoverData(photo, volId);
      }
      // La serie senza copertina prende quella del volume (meglio se è il n. 1).
      if (!isVersion && vol.cover && (!s.cover || (n === 1 && !s.coverUrl))) {
        s.cover = cand ? await cacheCover(cand.url, s.id) : await saveCoverData(photo, s.id);
        if (cand) s.coverUrl = cand.url;
      }
      s.updatedAt = new Date().toISOString();
      commit();
      if (isNew) enrichNewSeries(s);
      added++;
      const shown = isVersion ? vol.label : versionLabel(s.volumes[n]);
      toast(`${s.title} ${CATEGORIES[s.category].short} ${n}${isRegular(shown) ? '' : ` (${shown})`} aggiunto`);
      startVersion = '';
      window.dispatchEvent(new Event('hondana:refresh'));
      busy = false;
      if (again) {
        photo = null; info = null; candidates = []; code = null; extraCovers = []; notes = [];
        if (fixed) number = nextNumber(fixed);
        drawCapture();
        if (isAndroid && capMode === 'barcode') nativeScan();
      } else m.close();
    } catch (e) {
      busy = false;
      toast('Salvataggio non riuscito: ' + e.message, 'err', 4500);
      drawReview();
    }
  }

  drawCapture();
  if (isAndroid && capMode === 'barcode' && hasNativeScanner()) nativeScan();
}

// Per una serie appena creata, completa i dati dalla ricerca online (in background).
async function enrichNewSeries(s) {
  const source = { manga: 'anilist', comics: 'wiki_en', fumetti: 'wiki_it', libri: 'google' }[s.category];
  try {
    const res = await search(source, s.title, s.category);
    const best = res.find(r => titleSimilarity(r.title, s.title) >= 0.85 || (r.originalTitle && titleSimilarity(r.originalTitle, s.title) >= 0.85));
    if (!best) return;
    const cur = getSeries(s.id);
    if (!cur) return;
    for (const k of ['originalTitle', 'authors', 'description', 'color', 'year']) if (!cur[k] && best[k]) cur[k] = best[k];
    if (!cur.genres.length && best.genres?.length) cur.genres = best.genres;
    if (best.totalVolumes && !cur.totalVolumes) cur.totalVolumes = Math.max(best.totalVolumes, gridSize(cur));
    if (best.pubStatus && s.category === 'manga') cur.pubStatus = best.pubStatus;
    if (!cur.cover && best.coverUrl) { cur.coverUrl = best.coverUrl; cur.cover = await cacheCover(best.coverUrl, cur.id); }
    cur.source = best.source;
    commit();
    window.dispatchEvent(new Event('hondana:refresh'));
  } catch { /* i dati base restano comunque */ }
}
