// Finestra di importazione da Excel o CSV, con anteprima e scelta delle colonne.
import { modal, esc, toast } from '../ui.js';
import { icon } from '../icons.js';
import { db, commit } from '../store.js';
import { CATEGORIES, CAT_IDS } from '../core/model.js';
import { parseCsv, detectMapping, rowsToSeries, mergeImported, FIELDS } from '../core/importing.js';
import { readXlsx } from '../xlsx.js';

export function openImport(onDone) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.csv,.xlsx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    try {
      const rows = /\.xlsx$/i.test(f.name) ? await readXlsx(await f.arrayBuffer()) : parseCsv(await f.text());
      if (rows.length < 2) { toast('Il file non contiene righe da importare', 'err'); return; }
      showPreview(f.name, rows, onDone);
    } catch (e) {
      toast('File non leggibile: ' + e.message, 'err', 5000);
    }
  };
  inp.click();
}

export function showPreview(name, rows, onDone) {
  const headers = rows[0].map(h => String(h || '').trim());
  const data = rows.slice(1);
  let mapping = detectMapping(headers);
  let category = 'manga';

  const m = modal({
    title: 'Importa ' + name,
    wide: true,
    cls: 'import-modal',
    body: `
      <p class="muted sm">${data.length} righe. Controlla a cosa corrisponde ogni colonna: le ho riconosciute dai nomi, puoi correggerle.</p>
      <div class="field"><span>Tipo, se la tabella non lo dice</span>
        <div class="seg wide" data-cats>${CAT_IDS.map(c => `<button type="button" class="cat-${c} ${c === category ? 'on' : ''}" data-cat="${c}">${icon(c, 15)} ${esc(CATEGORIES[c].label)}</button>`).join('')}</div></div>
      <div class="import-map" data-map></div>
      <div class="import-preview" data-preview></div>`,
    footer: `<button class="btn ghost" data-cancel>Annulla</button><button class="btn primary" data-go>${icon('import')} Importa</button>`,
  });

  const draw = () => {
    m.el.querySelector('[data-map]').innerHTML = headers.map((h, i) => `
      <label class="map-row"><span title="${esc(h)}">${esc(h || `Colonna ${i + 1}`)}</span>
        <select class="select" data-col="${i}">${Object.entries(FIELDS).map(([k, v]) => `<option value="${k}" ${mapping[i] === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
        <em>${esc(String(data[0]?.[i] ?? '').slice(0, 40))}</em></label>`).join('');
    const { series } = rowsToSeries(data.slice(0, 5), mapping, { category });
    m.el.querySelector('[data-preview]').innerHTML = mapping.includes('title')
      ? `<b>Anteprima</b><ul>${series.map(s => `<li>${icon(s.category, 14)} <b>${esc(s.title)}</b>${s.edition ? ` (${esc(s.edition)})` : ''} — ${Object.values(s.volumes).filter(v => v.owned).length} posseduti</li>`).join('')}</ul>`
      : `<p class="auth-msg err">Scegli quale colonna contiene il titolo.</p>`;
    m.el.querySelectorAll('[data-col]').forEach(sel => sel.onchange = () => {
      const i = +sel.dataset.col;
      if (sel.value) mapping = mapping.map((v, k) => (k !== i && v === sel.value ? '' : v));
      mapping[i] = sel.value;
      draw();
    });
  };
  m.el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
    category = b.dataset.cat;
    m.el.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  m.el.querySelector('[data-cancel]').onclick = () => m.close();
  m.el.querySelector('[data-go]').onclick = () => {
    if (!mapping.includes('title')) { toast('Scegli la colonna del titolo', 'err'); return; }
    const { series, skipped } = rowsToSeries(data, mapping, { category });
    const r = mergeImported(db.series, series);
    commit();
    m.close();
    toast(`Importate ${r.added} serie nuove${r.merged ? `, ${r.merged} unite a quelle che avevi` : ''}${skipped ? ` (${skipped} righe senza titolo saltate)` : ''}`, 'ok', 5000);
    onDone?.();
  };
  draw();
}
