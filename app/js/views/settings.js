import { db, commit, replaceDb, flush } from '../store.js';
import { esc, toast, confirmDialog } from '../ui.js';
import { icon } from '../icons.js';
import { CATEGORIES, CAT_IDS, toCsv, demoSeries } from '../core/model.js';
import * as P from '../platform.js';
import { applyTheme } from '../app.js';
import { isSignedIn } from '../cloud.js';
import { openImport } from './importTable.js';

export function loadDemo() {
  db.series.push(...demoSeries());
  commit();
  toast('Dati di esempio caricati: puoi eliminarli dalle Impostazioni');
}

function keyStatus(v) {
  return v ? `<i class="ok">●</i> Salvata (${esc(v.slice(0, 4))}…, ${v.length} caratteri)` : '<i class="err">○</i> Nessuna chiave';
}

export function render(root, _p, refresh) {
  const st = db.settings;
  const info = P.getInfo();
  root.innerHTML = `
  <div class="view-pad narrow">
    <div class="page-head"><div><h1>Impostazioni</h1></div></div>

    <section class="panel">
      <div class="panel-head"><h2>${icon('sun')} Aspetto</h2></div>
      <div class="set-row"><div><b>Tema</b><span>Scuro, chiaro o come Windows</span></div>
        <div class="seg">${[['dark', 'Scuro'], ['light', 'Chiaro'], ['system', 'Sistema']].map(([k, v]) => `<button data-theme-btn="${k}" class="${st.theme === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
      <div class="set-row"><div><b>Dimensione copertine</b><span>Nella libreria e nella wishlist</span></div>
        <div class="seg">${[['s', 'Piccole'], ['m', 'Medie'], ['l', 'Grandi']].map(([k, v]) => `<button data-size="${k}" class="${(st.cardSize || 'm') === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
    </section>

    <section class="panel">
      <div class="panel-head"><h2>${icon('wallet')} Prezzi</h2></div>
      <div class="set-row"><div><b>Valuta</b><span>Usata in tutta l'app</span></div>
        <select class="select" data-cur>${['€', '$', '£', '¥', 'CHF '].map(c => `<option ${st.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      ${CAT_IDS.map(c => `<div class="set-row"><div><b>Prezzo predefinito · ${esc(CATEGORIES[c].label)}</b><span>Se una serie non ha il prezzo di copertina</span></div>
        <input class="input price-in" data-price="${c}" inputmode="decimal" value="${String(st.defaultPrice[c]).replace('.', ',')}"></div>`).join('')}
    </section>

    <section class="panel">
      <div class="panel-head"><h2>${icon('camera')} Riconoscimento copertine (Aggiunta rapida)</h2></div>
      <div class="set-row"><div><b>Intelligenza artificiale</b><span>Legge titolo e numero dalla foto della copertina. Gemini ha un piano gratuito; Claude è a pagamento (circa 1 centesimo a foto) ma più preciso.</span></div>
        <div class="seg">${[['gemini', 'Gemini (gratis)'], ['claude', 'Claude']].map(([k, v]) => `<button data-ai="${k}" class="${(st.aiProvider || 'gemini') === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
      <div class="set-row key-row"><div><b>Chiave Gemini</b><span>Gratuita: aistudio.google.com → “Get API key”. Incollala qui (Ctrl+V o tasto destro → Incolla).</span><span class="key-status" data-status="geminiKey">${keyStatus(st.geminiKey)}</span></div>
        <div class="btns key-pair"><input class="input key-in" data-key="geminiKey" type="password" placeholder="AIza…" value="${esc(st.geminiKey || '')}"><button class="btn sm" data-test="gemini">Prova</button></div></div>
      <div class="set-row key-row"><div><b>Chiave Claude</b><span>Da platform.claude.com → API keys (serve credito prepagato).</span><span class="key-status" data-status="claudeKey">${keyStatus(st.claudeKey)}</span></div>
        <div class="btns key-pair"><input class="input key-in" data-key="claudeKey" type="password" placeholder="sk-ant-…" value="${esc(st.claudeKey || '')}"><button class="btn sm" data-test="claude">Prova</button></div></div>
      <p class="muted sm key-note">Le chiavi restano su questo dispositivo (non vanno nel cloud): inseriscile anche sull'altro, PC o telefono.</p>
      <div class="set-row"><div><b>Chiave Comic Vine (facoltativa)</b><span>Copertine dei singoli albi americani. Gratuita su comicvine.gamespot.com/api.</span></div>
        <input class="input key-in" data-key="comicVineKey" type="password" placeholder="facoltativa" value="${esc(st.comicVineKey || '')}"></div>
    </section>

    <section class="panel">
      <div class="panel-head"><h2>${icon('globe')} Ricerca online</h2></div>
      <div class="set-row"><div><b>Chiave Google Books (facoltativa)</b><span>Senza chiave Google limita le ricerche giornaliere e l'app passa da sola a OpenLibrary. Una chiave gratuita si crea su console.cloud.google.com (API “Books”).</span></div>
        <input class="input key-in" data-gkey type="password" placeholder="AIza…" value="${esc(st.googleKey || '')}"></div>
      <div class="set-row"><div><b>Chiavi eBay (facoltative)</b><span>Per stimare il valore dell'usato dagli annunci eBay Italia. Gratuite su developer.ebay.com → Application Keys (Production): App ID e Cert ID.</span></div>
        <div class="btns key-pair"><input class="input key-in" data-key="ebayAppId" placeholder="App ID" value="${esc(st.ebayAppId || '')}"><input class="input key-in" data-key="ebayCertId" type="password" placeholder="Cert ID" value="${esc(st.ebayCertId || '')}"></div></div>
    </section>

    <section class="panel">
      <div class="panel-head"><h2>${icon('diary')} Lettura</h2></div>
      <div class="set-row"><div><b>Obiettivo dell'anno</b><span>Quanti volumi vuoi leggere quest'anno (0 = nessun obiettivo). Lo vedi nella Panoramica e nel Diario.</span></div>
        <input class="input price-in" data-goal inputmode="numeric" value="${st.readingGoal || ''}" placeholder="es. 100"></div>
    </section>

    <section class="panel">
      <div class="panel-head"><h2>${icon('folder')} Dati e backup</h2></div>
      <div class="set-row"><div><b>Backup completo</b><span>Un file .hondana con libreria e copertine, da tenere al sicuro o spostare su un altro PC</span></div>
        <div class="btns"><button class="btn" data-export>${icon('download', 16)} Esporta</button><button class="btn ghost" data-import>${icon('upload', 16)} Ripristina</button></div></div>
      <div class="set-row"><div><b>Importa da Excel o CSV</b><span>Carica un elenco che hai già: riconosco le colonne (titolo, editore, numeri posseduti…) e unisco le serie che hai già.</span></div>
        <button class="btn" data-importtable>${icon('import', 16)} Importa</button></div>
      <div class="set-row"><div><b>Esporta in Excel</b><span>Tabella CSV con tutte le serie (si apre con Excel e si può reimportare)</span></div>
        <button class="btn ghost" data-csv>${icon('table', 16)} Esporta CSV</button></div>
      ${P.isDesktop ? `<div class="set-row"><div><b>Cartella dei dati</b><span class="mono">${esc(info.dataDir)}</span><span>Copia di sicurezza automatica ogni giorno (ultimi 14 giorni) in “backups”.</span></div>
        <button class="btn ghost" data-folder>${icon('folder', 16)} Apri</button></div>` : ''}
      <div class="set-row"><div><b>Dati di esempio</b><span>Aggiunge 10 serie finte per provare l'app</span></div>
        <button class="btn ghost" data-demo>${icon('sparkles', 16)} Aggiungi</button></div>
      <div class="set-row danger-row"><div><b>Cancella tutto</b><span>Elimina ogni serie dalla libreria. Fai prima un backup!</span></div>
        <button class="btn danger" data-wipe>${icon('trash', 16)} Cancella</button></div>
    </section>

    <section class="panel about">
      <div class="brand big"><span class="brand-mark">本</span><div><b>Hondana</b><span>versione ${esc(info.version)}</span></div></div>
      <p class="muted">Ricerca online gratuita con AniList, Google Books, OpenLibrary e Wikipedia. I tuoi dati restano sul tuo PC.</p>
      <p class="muted sm">Scorciatoie: <kbd>Ctrl</kbd>+<kbd>K</kbd> cerca · <kbd>Ctrl</kbd>+<kbd>N</kbd> nuova serie</p>
    </section>
  </div>`;

  root.querySelectorAll('[data-theme-btn]').forEach(b => b.onclick = () => { st.theme = b.dataset.themeBtn; applyTheme(); commit({ silent: true }); refresh(); });
  root.querySelectorAll('[data-size]').forEach(b => b.onclick = () => { st.cardSize = b.dataset.size; commit({ silent: true }); refresh(); });
  root.querySelector('[data-cur]').onchange = e => { st.currency = e.target.value; commit({ silent: true }); };
  root.querySelectorAll('[data-price]').forEach(inp => inp.onchange = () => {
    const v = Number(inp.value.replace(',', '.'));
    if (Number.isFinite(v) && v >= 0) { st.defaultPrice[inp.dataset.price] = v; commit({ silent: true }); toast('Prezzo salvato'); }
    else inp.value = String(st.defaultPrice[inp.dataset.price]).replace('.', ',');
  });
  root.querySelectorAll('[data-ai]').forEach(b => b.onclick = () => { st.aiProvider = b.dataset.ai; commit({ silent: true }); refresh(); });
  // Le chiavi si salvano mentre scrivi/incolli (prima solo all'uscita dal campo: si potevano perdere).
  root.querySelectorAll('[data-key]').forEach(inp => {
    let t;
    const save = (announce) => {
      const v = inp.value.replace(/\s+/g, '');
      if (v !== inp.value) inp.value = v;
      if ((st[inp.dataset.key] || '') === v) return;
      st[inp.dataset.key] = v;
      commit({ silent: true });
      const el = root.querySelector(`[data-status="${inp.dataset.key}"]`);
      if (el) el.innerHTML = keyStatus(v);
      if (announce) toast(v ? 'Chiave salvata' : 'Chiave rimossa');
    };
    inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => save(false), 400); });
    inp.addEventListener('change', () => { clearTimeout(t); save(true); });
  });
  root.querySelectorAll('[data-test]').forEach(b => b.onclick = async () => {
    const provider = b.dataset.test;
    const field = provider === 'claude' ? 'claudeKey' : 'geminiKey';
    const inp = root.querySelector(`[data-key="${field}"]`);
    const key = inp.value.replace(/\s+/g, '');
    if (!key) { toast('Incolla prima la chiave', 'err'); inp.focus(); return; }
    st[field] = key; commit({ silent: true });
    const el = root.querySelector(`[data-status="${field}"]`);
    b.disabled = true; b.textContent = '…';
    try {
      const msg = await P.testAiKey(provider, key);
      el.innerHTML = `<i class="ok">✓</i> ${esc(msg)}`;
      if (!st.aiProvider || (st.aiProvider !== provider && !st[provider === 'claude' ? 'geminiKey' : 'claudeKey'])) {
        st.aiProvider = provider; commit({ silent: true });
        root.querySelectorAll('[data-ai]').forEach(x => x.classList.toggle('on', x.dataset.ai === provider));
      }
      toast(msg);
    } catch (e) {
      el.innerHTML = `<i class="err">✕</i> ${esc(e.message)}`;
      toast(e.message, 'err', 6000);
    }
    b.disabled = false; b.textContent = 'Prova';
  });
  root.querySelector('[data-gkey]').onchange = e => { st.googleKey = e.target.value.trim(); commit({ silent: true }); toast(st.googleKey ? 'Chiave salvata' : 'Chiave rimossa'); };
  root.querySelector('[data-export]').onclick = async () => {
    await flush();
    try { const p = await P.exportBackup(JSON.stringify(db)); if (p) toast('Backup salvato'); }
    catch (e) { toast('Backup non riuscito: ' + e.message, 'err'); }
  };
  root.querySelector('[data-import]').onclick = async () => {
    const ok = await confirmDialog('La libreria attuale verrà sostituita da quella del backup.', { title: 'Ripristinare un backup?', ok: 'Scegli file' });
    if (!ok) return;
    try {
      const text = await P.importBackup();
      if (!text) return;
      const keys = Object.fromEntries(['geminiKey', 'claudeKey', 'comicVineKey', 'googleKey', 'ebayAppId', 'ebayCertId', 'aiProvider'].map(k => [k, st[k]]));
      const incoming = JSON.parse(text);
      incoming.settings = { ...(incoming.settings || {}), ...Object.fromEntries(Object.entries(keys).filter(([, v]) => v)) };
      replaceDb(incoming);
      await flush();
      toast(`Backup ripristinato: ${db.series.length} serie`);
      refresh();
    } catch (e) { toast('File non valido: ' + e.message, 'err'); }
  };
  root.querySelector('[data-importtable]').onclick = () => openImport(refresh);
  root.querySelector('[data-goal]').onchange = e => {
    const n = parseInt(e.target.value, 10);
    st.readingGoal = Number.isFinite(n) && n > 0 ? n : 0;
    commit({ silent: true });
    toast(st.readingGoal ? `Obiettivo: ${st.readingGoal} volumi` : 'Obiettivo tolto');
  };
  root.querySelector('[data-csv]').onclick = async () => {
    const p = await P.saveText(toCsv(db), `Hondana-${new Date().toISOString().slice(0, 10)}.csv`, 'csv');
    if (p) toast('CSV esportato');
  };
  root.querySelector('[data-folder]')?.addEventListener('click', () => P.openData());
  root.querySelector('[data-demo]').onclick = () => { loadDemo(); refresh(); };
  root.querySelector('[data-wipe]').onclick = async () => {
    const ok = await confirmDialog(`Verranno eliminate ${db.series.length} serie${isSignedIn() ? ', anche dal tuo account cloud e dagli altri dispositivi' : ''}. Nella cartella dei dati resta solo la copia automatica di inizio giornata.`, { title: 'Cancellare tutta la libreria?', ok: 'Cancella tutto', danger: true });
    if (!ok) return;
    db.series = [];
    commit();
    toast('Libreria svuotata');
    refresh();
  };
}
