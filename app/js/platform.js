// Ponte verso il dispositivo:
// - PC: processo principale di Electron (window.hondana)
// - telefono: plugin Capacitor (platform-android.js)
// - browser (solo anteprima di sviluppo): localStorage
import * as AND from './platform-android.js';

const E = window.hondana;
const A = AND.isAndroid ? AND : null;
const LS_KEY = 'hondana.db';
let info = { coversDir: '', dataDir: '', version: 'web', dev: {} };

export const isDesktop = !!E;
export const isAndroid = !!A;

// Gli errori che arrivano dal processo principale hanno un prefisso tecnico: lo tolgo.
const clean = e => new Error(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
const ipc = async (fn) => { try { return await fn(); } catch (e) { throw clean(e); } };

export async function init() {
  if (E) info = await E.info();
  else if (A) info = await A.init();
  else info.dev = { demo: new URLSearchParams(location.search).has('demo') };
  return info;
}
export const getInfo = () => info;

export async function loadDb() {
  if (E) return E.loadDb();
  if (A) return A.loadDb();
  try { return localStorage.getItem(LS_KEY); } catch { return null; }
}

export async function saveDb(text) {
  if (E) return E.saveDb(text);
  if (A) return A.saveDb(text);
  try { localStorage.setItem(LS_KEY, text); } catch (e) { console.warn('Salvataggio locale fallito', e); }
}

function fileUrl(dir, name) {
  const p = (dir + '/' + name).replace(/\\/g, '/');
  return 'file:///' + p.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:');
}

export function srcOf(ref, fallback = '') {
  if (!ref) return fallback;
  if (ref.startsWith('local:')) {
    const name = ref.slice(6);
    if (A) return A.coverUrl(name) || fallback;
    return info.coversDir ? fileUrl(info.coversDir, name) : fallback;
  }
  return ref;
}
export function coverSrc(s) {
  return s ? srcOf(s.cover, s.coverUrl || '') : '';
}

// JSON da fonti senza CORS: su PC passa dal processo principale, sul telefono dalla rete nativa.
export async function getJson(url) {
  if (E) return ipc(() => E.getJson(url));
  if (A) return A.getJson(url);
  const res = await fetch(url);
  if (!res.ok) throw new Error('Errore ' + res.status);
  return res.json();
}

// Anteprima di un'immagine protetta (MangaDex non si lascia mostrare direttamente).
export async function imagePreview(url) {
  if (!url.startsWith('https://uploads.mangadex.org/')) return url;
  if (A) return A.imagePreview(url);
  if (!E) return url;
  try { return await E.imageData(url); } catch { return url; }
}

export const canIdentify = () => !!E || !!A;
export async function identifyCover(dataUrl, opts) {
  if (E) return ipc(() => E.identifyCover(dataUrl, opts));
  if (A) return A.identifyCover(dataUrl, opts);
  throw new Error("Il riconoscimento con foto funziona nell'app per PC e per telefono");
}

// Verifica una chiave AI (senza consumare crediti).
export async function testAiKey(provider, key) {
  if (E) return ipc(() => E.testAiKey(provider, key));
  if (A) return A.testAiKey(provider, key);
  throw new Error("La prova della chiave funziona nell'app per PC e per telefono");
}

// Pagina del motore di ricerca (per gli ISBN che le banche dati non conoscono).
export async function getText(url) {
  if (E) return ipc(() => E.getText(url));
  if (A) return A.getText(url);
  const res = await fetch(url);
  return res.text();
}

// Lettore nativo di codici a barre (solo telefono). Su PC si legge dalla webcam (barcodeScan.js).
export const hasNativeScanner = () => !!A;
export async function scanBarcode() {
  if (!A) throw new Error('Lettore nativo non disponibile');
  return A.scanBarcode();
}

// Scarica la copertina in locale (offline). Nel browser resta l'URL remoto.
export async function cacheCover(url, id) {
  if (!url) return '';
  if (!E && !A) return url;
  try { return 'local:' + (E ? await E.downloadCover(url, id) : await A.cacheCover(url, id)); }
  catch (e) { console.warn('Copertina non scaricata', url, e); return url; }
}

export async function saveCoverData(dataUrl, id) {
  if (E) return 'local:' + await E.saveCoverData(dataUrl, id);
  if (A) return 'local:' + await A.saveCoverData(dataUrl, id);
  return dataUrl;
}

export async function deleteCover(id, withVolumes = false) {
  if (E) await E.deleteCover(id, withVolumes);
  else if (A) await A.deleteCover(id, withVolumes);
}

// File delle copertine, per caricarle e scaricarle dal cloud (nel browser non ci sono file).
export const hasCoverFiles = () => !!E || !!A;
export async function listCovers() { return E ? ipc(() => E.listCovers()) : A ? A.listCovers() : []; }
export async function readCover(name) { return E ? ipc(() => E.readCover(name)) : A ? A.readCover(name) : null; }
export async function writeCover(name, b64) { if (E) await ipc(() => E.writeCover(name, b64)); else if (A) await A.writeCover(name, b64); }

function downloadBlob(text, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return name;
}

export async function exportBackup(dbText) {
  if (E) return E.exportBackup();
  if (A) return A.exportBackup(dbText);
  return downloadBlob(JSON.stringify({ format: 'hondana-backup', version: 1, db: JSON.parse(dbText), covers: {} }), 'Hondana-backup.hondana', 'application/json');
}

export async function importBackup() {
  if (E) return E.importBackup();
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = A ? '*/*' : '.hondana,.json';
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      const raw = JSON.parse(await f.text());
      resolve(JSON.stringify(raw.format === 'hondana-backup' ? raw.db : raw));
    };
    inp.click();
  });
}

export async function saveText(text, name, ext) {
  if (E) return E.saveText(text, name, ext);
  if (A) return A.saveText(text, name);
  return downloadBlob(text, name, ext === 'csv' ? 'text/csv' : 'text/plain');
}

// Condividi un testo: sul telefono il menu di Android (WhatsApp, Telegram…), su PC lo copia.
export async function shareText(title, text) {
  if (A) { await A.shareText(title, text); return 'shared'; }
  await navigator.clipboard.writeText(text);
  return 'copied';
}

// Prezzi degli annunci eBay (servono le chiavi da sviluppatore dell'utente).
export async function ebayPrices(query, appId, certId) {
  if (E) return ipc(() => E.ebayPrices(query, appId, certId));
  if (A) return A.ebayPrices(query, appId, certId);
  throw new Error("La stima da eBay funziona nell'app per PC e per telefono");
}

// ---------- collegamento Wi-Fi PC ↔ telefono ----------
// Il PC fa da centro (server nel processo principale); il telefono si collega.
export const lanHost = E ? {
  start: cfg => ipc(() => E.lanStart(cfg)),
  stop: () => ipc(() => E.lanStop()),
  config: cfg => ipc(() => E.lanConfig(cfg)),
  info: () => ipc(() => E.lanInfo()),
  reply: (id, ok, data) => E.lanReply(id, ok, data),
  onRequest: cb => E.onLanRequest(cb),
  onEvent: cb => E.onLanEvent(cb),
} : null;
export const canLanConnect = () => !!E || !!A;
// { method, url, token, body, timeout } -> { status, data }
export async function lanFetch(opts) {
  if (E) return ipc(() => E.lanFetch(opts));
  if (A) return A.lanFetch(opts);
  throw new Error("Il collegamento Wi-Fi funziona nell'app per PC e per telefono");
}
export const deviceName = () => A ? A.deviceName() : 'Hondana per PC';
export function onResume(cb) { if (A) A.onResume(cb); }
export const hasQrScanner = () => !!A;
export async function scanQr() {
  if (!A) throw new Error('Lettore nativo non disponibile');
  return A.scanBarcode(['QR_CODE']);
}

export function openData() { if (E) E.openData(); }
export function openExternal(url) { if (E) E.openExternal(url); else window.open(url, '_blank', 'noopener'); }
export function setTheme(mode, dark) { if (E) E.setTheme(mode); else if (A) A.setTheme(dark); }
export function onBack(cb) { if (A) A.onBack(cb); }
export function minimize() { if (A) A.minimize(); }
