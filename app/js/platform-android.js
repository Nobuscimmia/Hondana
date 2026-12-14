// Adattatore Android (Capacitor): stesse funzioni di platform.js, fatte con i plugin nativi.
// Usa il ponte grezzo window.Capacitor.Plugins, così l'app resta fatta di moduli non impacchettati
// esattamente come su PC.
import { geminiIdentify, geminiTest, claudeIdentify, claudeTest } from './ai-web.js';

const Cap = () => window.Capacitor;
const P = name => {
  const p = Cap()?.Plugins?.[name];
  if (!p) throw new Error(`Funzione non disponibile su questo telefono (${name})`);
  return p;
};
const FS = () => P('Filesystem');
const DATA = 'DATA';

export const isAndroid = !!Cap()?.isNativePlatform?.() && Cap()?.getPlatform?.() === 'android';

let coversBase = '';

const safeId = id => String(id || 'x').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'x';
const COVER_NAME = /^[a-z0-9_-]+\.(jpg|png|webp|gif)$/i;
const extFor = type => /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : /gif/.test(type) ? 'gif' : 'jpg';

export async function init() {
  await FS().mkdir({ path: 'covers', directory: DATA, recursive: true }).catch(() => {});
  await FS().mkdir({ path: 'backups', directory: DATA, recursive: true }).catch(() => {});
  const { uri } = await FS().getUri({ path: 'covers', directory: DATA });
  coversBase = Cap().convertFileSrc(uri).replace(/\/+$/, '');
  let version = 'android';
  try { version = (await P('App').getInfo()).version; } catch { }
  return { coversDir: '', dataDir: 'Archivio dell\'app sul telefono', version, dev: {} };
}

export const coverUrl = name => coversBase ? `${coversBase}/${encodeURIComponent(name)}` : '';

// ---------- archivio ----------
export async function loadDb() {
  try { return (await FS().readFile({ path: 'hondana.json', directory: DATA, encoding: 'utf8' })).data; }
  catch { return null; }
}

export async function saveDb(text) {
  const day = new Date().toISOString().slice(0, 10);
  try {
    await FS().stat({ path: `backups/hondana-${day}.json`, directory: DATA });
  } catch {
    // copia di sicurezza del giorno (quella precedente all'ultima modifica)
    try { await FS().copy({ from: 'hondana.json', to: `backups/hondana-${day}.json`, directory: DATA, toDirectory: DATA }); } catch { }
    pruneBackups();
  }
  await FS().writeFile({ path: 'hondana.json', data: text, directory: DATA, encoding: 'utf8' });
}

async function pruneBackups() {
  try {
    const { files } = await FS().readdir({ path: 'backups', directory: DATA });
    const names = files.map(f => f.name || f).filter(n => n.startsWith('hondana-')).sort();
    for (const n of names.slice(0, Math.max(0, names.length - 14))) await FS().deleteFile({ path: `backups/${n}`, directory: DATA });
  } catch { }
}

// ---------- rete (nativa: niente blocchi CORS) ----------
async function http(url, { method = 'GET', headers = {}, data, binary = false } = {}) {
  const res = await P('CapacitorHttp').request({
    url, method, data,
    headers: { 'User-Agent': 'Hondana/1.0 (collection tracker)', ...headers },
    responseType: binary ? 'blob' : 'json',
    connectTimeout: 15000, readTimeout: 30000,
  });
  if (res.status === 429) throw new Error('Troppe ricerche: riprova tra un minuto');
  if (res.status < 200 || res.status >= 300) {
    const msg = typeof res.data === 'object' ? (res.data?.error?.message || res.data?.message) : '';
    throw Object.assign(new Error(msg || 'Errore ' + res.status), { status: res.status, body: res.data });
  }
  return res;
}
const contentType = res => {
  const h = res.headers || {};
  return h['Content-Type'] || h['content-type'] || '';
};

export async function getJson(url) {
  const res = await http(url, { headers: { Accept: 'application/json' } });
  return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
}

export async function postJson(url, body, headers = {}) {
  const res = await http(url, { method: 'POST', data: body, headers: { 'Content-Type': 'application/json', ...headers } });
  return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
}

export async function imagePreview(url) {
  try {
    const res = await http(url, { binary: true });
    return `data:${contentType(res) || 'image/jpeg'};base64,${res.data}`;
  } catch { return url; }
}

// ---------- copertine ----------
async function removeOld(id, keep) {
  const prefix = safeId(id) + '-';
  for (const n of await listCovers()) {
    if (n.startsWith(prefix) && n !== keep) await FS().deleteFile({ path: `covers/${n}`, directory: DATA }).catch(() => {});
  }
}
async function saveB64(id, b64, type) {
  const name = `${safeId(id)}-${Date.now().toString(36)}.${extFor(type)}`;
  await FS().writeFile({ path: `covers/${name}`, data: b64, directory: DATA, recursive: true });
  await removeOld(id, name);
  return name;
}

export async function cacheCover(url, id) {
  const res = await http(url, { binary: true });
  const type = contentType(res);
  if (type && !/^image\//.test(type)) throw new Error('Non è un\'immagine');
  if (!res.data || res.data.length < 2000) throw new Error('Immagine vuota');
  return saveB64(id, res.data, type);
}

export async function saveCoverData(dataUrl, id) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(dataUrl || '');
  if (!m) throw new Error('Immagine non valida');
  return saveB64(id, m[2], m[1]);
}

export async function deleteCover(id, withVolumes) {
  await removeOld(id, null);
  if (withVolumes) {
    const prefix = safeId(id) + '_v';
    for (const n of await listCovers()) if (n.startsWith(prefix)) await FS().deleteFile({ path: `covers/${n}`, directory: DATA }).catch(() => {});
  }
}

export async function listCovers() {
  try {
    const { files } = await FS().readdir({ path: 'covers', directory: DATA });
    return files.map(f => f.name || f).filter(n => COVER_NAME.test(n));
  } catch { return []; }
}
export async function readCover(name) {
  if (!COVER_NAME.test(name)) return null;
  try { return (await FS().readFile({ path: `covers/${name}`, directory: DATA })).data; } catch { return null; }
}
export async function writeCover(name, b64) {
  if (!COVER_NAME.test(name)) throw new Error('Nome non valido');
  await FS().writeFile({ path: `covers/${name}`, data: b64, directory: DATA, recursive: true });
}

// ---------- file da condividere ----------
async function share(name, data, encoding) {
  await FS().writeFile({ path: name, data, directory: 'CACHE', ...(encoding ? { encoding } : {}) });
  const { uri } = await FS().getUri({ path: name, directory: 'CACHE' });
  await P('Share').share({ title: name, url: uri, dialogTitle: 'Salva o invia' });
  return name;
}
export async function exportBackup(dbText) {
  // Sul telefono il backup non contiene le copertine (con l'account sono già nel cloud).
  const stamp = new Date().toISOString().slice(0, 10);
  const db = JSON.parse(dbText);
  // come sul PC: niente chiavi personali, stato della sincronizzazione o chiavi del collegamento Wi-Fi
  if (db.settings) for (const k of ['geminiKey', 'claudeKey', 'comicVineKey', 'googleKey', 'ebayAppId', 'ebayCertId']) delete db.settings[k];
  delete db.sync; delete db.lan;
  return share(`Hondana-backup-${stamp}.hondana`, JSON.stringify({ format: 'hondana-backup', version: 1, db, covers: {} }), 'utf8');
}
export async function shareText(title, text) {
  await P('Share').share({ title, text, dialogTitle: title });
}
export async function saveText(text, name) {
  return share(name, text, 'utf8');
}

// ---------- AI e codici a barre ----------
export async function identifyCover(dataUrl, { provider, key, hint } = {}) {
  if (provider === 'claude') return claudeIdentify(dataUrl, key, hint);
  return geminiIdentify(dataUrl, key, hint, postJson);
}

export async function testAiKey(provider, key) {
  if (provider === 'claude') return claudeTest(key);
  return geminiTest(key, async (url, headers) => {
    const res = await http(url, { headers: { Accept: 'application/json', ...headers } });
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  });
}

// Pagina web come testo (per cercare un ISBN sui motori di ricerca).
export async function getText(url) {
  const res = await P('CapacitorHttp').request({ url, method: 'GET', responseType: 'text', headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36' }, connectTimeout: 15000, readTimeout: 20000 });
  if (res.status < 200 || res.status >= 300) throw new Error('Errore ' + res.status);
  return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
}

// ---------- collegamento Wi-Fi con il PC ----------
// Rete nativa: niente blocchi del WebView verso http:// della rete di casa.
export async function lanFetch({ method = 'GET', url, token, body, timeout = 8000 }) {
  let res;
  try {
    res = await P('CapacitorHttp').request({
      url, method,
      headers: { Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { data: body } : {}),
      responseType: 'json',
      connectTimeout: timeout, readTimeout: Math.max(timeout, 30000),
    });
  } catch (e) {
    throw new Error(/timeout|timed out|connect|refused|unreachable|failed to/i.test(String(e?.message || e)) ? 'Il PC non risponde' : String(e?.message || e));
  }
  let data = res.data;
  if (typeof data === 'string') { try { data = data ? JSON.parse(data) : null; } catch { data = null; } }
  return { status: res.status, data };
}

export function deviceName() {
  const m = /Android [\d.]+;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?[;)]/.exec(navigator.userAgent || '');
  const model = m && m[1] && m[1] !== 'K' ? m[1].trim() : '';
  return model ? model.slice(0, 40) : 'Telefono Android';
}

export function onResume(cb) {
  try { P('App').addListener('resume', () => cb()); } catch { }
}

export async function scanBarcode(formats = ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E']) {
  const scanner = P('BarcodeScanner');
  // Il lettore di Google è un modulo che Android scarica la prima volta: aspetto che sia pronto.
  let available = true;
  try { ({ available } = await scanner.isGoogleBarcodeScannerModuleAvailable()); } catch { }
  if (!available) {
    await new Promise((resolve, reject) => {
      let handle;
      const done = (fn, arg) => { clearTimeout(timer); handle?.remove?.(); fn(arg); };
      const timer = setTimeout(() => done(reject, new Error('Il lettore di codici di Google non si è scaricato: controlla la connessione e il Play Store, poi riprova')), 90_000);
      scanner.addListener('googleBarcodeScannerModuleInstallProgress', ev => {
        if (ev.state === 4) done(resolve);                                   // COMPLETATO
        if (ev.state === 3 || ev.state === 5) done(reject, new Error('Installazione del lettore di codici di Google non riuscita: riprova'));
      }).then(h => { handle = h; });
      scanner.installGoogleBarcodeScannerModule().catch(e => done(reject, e));
    });
  }
  const { barcodes } = await scanner.scan({ formats });
  return barcodes?.[0]?.rawValue || null;
}

// ---------- eBay (stima del valore dell'usato) ----------
let ebayToken = { key: '', token: '', until: 0 };
export async function ebayPrices(query, appId, certId) {
  const key = appId + ':' + certId;
  if (ebayToken.key !== key || Date.now() > ebayToken.until) {
    const res = await P('CapacitorHttp').request({
      url: 'https://api.ebay.com/identity/v1/oauth2/token', method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(key) },
      data: { grant_type: 'client_credentials', scope: 'https://api.ebay.com/oauth/api_scope' },
    });
    if (res.status !== 200) throw new Error(res.status === 401 ? 'Chiavi eBay non valide' : 'eBay: errore ' + res.status);
    const body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    ebayToken = { key, token: body.access_token, until: Date.now() + (body.expires_in - 60) * 1000 };
  }
  const url = 'https://api.ebay.com/buy/browse/v1/item_summary/search?limit=50&q=' + encodeURIComponent(query) +
    '&filter=' + encodeURIComponent('buyingOptions:{FIXED_PRICE},price:[1..500],priceCurrency:EUR');
  const res = await http(url, { headers: { Authorization: 'Bearer ' + ebayToken.token, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_IT' } });
  const body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  return (body.itemSummaries || []).map(i => Number(i.price?.value)).filter(Boolean);
}

// ---------- sistema ----------
export function onBack(cb) {
  try { P('App').addListener('backButton', () => cb()); } catch { }
}
export function minimize() { try { P('App').minimizeApp(); } catch { } }

export function setTheme(dark) {
  try { P('SystemBars').setStyle({ style: dark ? 'DARK' : 'LIGHT' }); } catch { }
}
