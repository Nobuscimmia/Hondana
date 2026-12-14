// Hondana 本棚 — processo principale Electron.
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, Menu, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { identifyCover, testKey } = require('./ai.cjs');

if (process.env.HONDANA_PROFILE) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Hondana-' + process.env.HONDANA_PROFILE));
}

const dataDir = () => app.getPath('userData');
const dbFile = () => path.join(dataDir(), 'hondana.json');
const coversDir = () => path.join(dataDir(), 'covers');
const backupsDir = () => path.join(dataDir(), 'backups');

let win;

function ensureDirs() {
  fs.mkdirSync(coversDir(), { recursive: true });
  fs.mkdirSync(backupsDir(), { recursive: true });
}

function writeAtomic(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

// Una copia di sicurezza al giorno, tenute le ultime 14.
function dailyBackup() {
  try {
    const name = `hondana-${new Date().toISOString().slice(0, 10)}.json`;
    const target = path.join(backupsDir(), name);
    if (!fs.existsSync(target) && fs.existsSync(dbFile())) fs.copyFileSync(dbFile(), target);
    const all = fs.readdirSync(backupsDir()).filter(f => f.startsWith('hondana-')).sort();
    for (const f of all.slice(0, Math.max(0, all.length - 14))) fs.unlinkSync(path.join(backupsDir(), f));
  } catch { /* il backup automatico non deve mai bloccare il salvataggio */ }
}

function safeId(id) {
  return String(id || 'x').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'x';
}

function removeOldCovers(id, keep) {
  const prefix = safeId(id) + '-';
  for (const f of fs.readdirSync(coversDir())) {
    if (f.startsWith(prefix) && f !== keep) {
      try { fs.unlinkSync(path.join(coversDir(), f)); } catch { }
    }
  }
}

function extFor(type) {
  if (/png/.test(type)) return 'png';
  if (/webp/.test(type)) return 'webp';
  if (/gif/.test(type)) return 'gif';
  return 'jpg';
}

function saveCoverBuffer(id, buf, type) {
  const name = `${safeId(id)}-${Date.now().toString(36)}.${extFor(type)}`;
  fs.writeFileSync(path.join(coversDir(), name), buf);
  removeOldCovers(id, name);
  return name;
}

ipcMain.handle('app:info', () => ({
  dataDir: dataDir(),
  coversDir: coversDir(),
  version: app.getVersion(),
  dev: { demo: process.env.HONDANA_DEMO === '1', lanRole: process.env.HONDANA_LAN_ROLE || '' },
}));

ipcMain.handle('db:load', () => {
  try { return fs.readFileSync(dbFile(), 'utf8'); } catch { return null; }
});

ipcMain.handle('db:save', (_e, text) => {
  if (typeof text !== 'string' || !text.startsWith('{')) throw new Error('Dati non validi');
  dailyBackup();
  writeAtomic(dbFile(), text);
  return true;
});

ipcMain.handle('cover:download', async (_e, url, id) => {
  if (!/^https:\/\//i.test(url)) throw new Error('URL non valido');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Hondana/1.0' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const type = res.headers.get('content-type') || '';
    if (!/^image\//.test(type)) throw new Error('Non è un\'immagine');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1500) throw new Error('Immagine vuota');
    return saveCoverBuffer(id, buf, type);
  } finally {
    clearTimeout(timer);
  }
});

ipcMain.handle('cover:saveData', (_e, dataUrl, id) => {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(dataUrl || '');
  if (!m) throw new Error('Immagine non valida');
  return saveCoverBuffer(id, Buffer.from(m[2], 'base64'), m[1]);
});

// Accesso ai file delle copertine per la sincronizzazione cloud.
const COVER_NAME = /^[a-z0-9_-]+\.(jpg|png|webp|gif)$/i;
ipcMain.handle('cover:list', () => fs.readdirSync(coversDir()).filter(f => COVER_NAME.test(f)));
ipcMain.handle('cover:read', (_e, name) => {
  if (!COVER_NAME.test(name || '')) throw new Error('Nome non valido');
  const p = path.join(coversDir(), name);
  return fs.existsSync(p) ? fs.readFileSync(p).toString('base64') : null;
});
ipcMain.handle('cover:write', (_e, name, b64) => {
  if (!COVER_NAME.test(name || '') || typeof b64 !== 'string') throw new Error('Dati non validi');
  writeAtomic(path.join(coversDir(), name), Buffer.from(b64, 'base64'));
  return true;
});

ipcMain.handle('cover:delete', (_e, id, withVolumes = false) => {
  removeOldCovers(id, null);
  if (withVolumes) {
    const prefix = safeId(id) + '_v';
    for (const f of fs.readdirSync(coversDir())) {
      if (f.startsWith(prefix)) { try { fs.unlinkSync(path.join(coversDir(), f)); } catch { } }
    }
  }
  return true;
});

// Riconoscimento della copertina da foto (le chiavi restano sul PC dell'utente).
ipcMain.handle('ai:identify', (_e, dataUrl, opts) => identifyCover(dataUrl, opts));
ipcMain.handle('ai:test', (_e, provider, key) => testKey(provider, key));

// Pagina web come testo, solo dal motore di ricerca usato per trovare un ISBN che le banche dati non conoscono.
ipcMain.handle('net:getText', async (_e, url) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.hostname !== 'html.duckduckgo.com') throw new Error('Indirizzo non consentito');
  // Rete di Chromium (come un browser): il motore di ricerca rifiuta le connessioni di Node. Due tentativi.
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await net.fetch(u.toString(), { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', 'Accept-Language': 'it-IT,it;q=0.9' } });
      if (!res.ok) throw new Error('Errore ' + res.status);
      return await res.text();
    } catch (e) {
      last = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw last;
});

// Anteprima di immagini che i siti non lasciano mostrare direttamente (es. MangaDex).
ipcMain.handle('net:imageData', async (_e, url) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.hostname !== 'uploads.mangadex.org') throw new Error('Indirizzo non consentito');
  const res = await fetch(u, { headers: { 'User-Agent': 'Hondana/1.0 (collection tracker)' } });
  if (!res.ok) throw new Error('Errore ' + res.status);
  const type = res.headers.get('content-type') || 'image/jpeg';
  return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
});

// Prezzi degli annunci eBay (Italia) per stimare il valore dell'usato. Chiavi dello sviluppatore dell'utente.
let ebayToken = { key: '', token: '', until: 0 };
ipcMain.handle('ebay:prices', async (_e, query, appId, certId) => {
  if (!appId || !certId) throw new Error('Mancano le chiavi eBay');
  const key = appId + ':' + certId;
  if (ebayToken.key !== key || Date.now() > ebayToken.until) {
    const res = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(key).toString('base64') },
      body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(res.status === 401 ? 'Chiavi eBay non valide' : 'eBay: ' + (body.error_description || res.status));
    ebayToken = { key, token: body.access_token, until: Date.now() + (body.expires_in - 60) * 1000 };
  }
  const url = 'https://api.ebay.com/buy/browse/v1/item_summary/search?limit=50&q=' + encodeURIComponent(query) +
    '&filter=' + encodeURIComponent('buyingOptions:{FIXED_PRICE},price:[1..500],priceCurrency:EUR');
  const res = await fetch(url, { headers: { Authorization: 'Bearer ' + ebayToken.token, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_IT' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('eBay: ' + (body.errors?.[0]?.message || res.status));
  return (body.itemSummaries || []).map(i => Number(i.price?.value)).filter(Boolean);
});

// Proxy JSON per le fonti che non accettano richieste dalla pagina (CORS).
const PROXY_HOSTS = new Set(['api.mangadex.org', 'comicvine.gamespot.com', 'www.googleapis.com', 'openlibrary.org']);
ipcMain.handle('net:getJson', async (_e, url) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !PROXY_HOSTS.has(u.hostname)) throw new Error('Indirizzo non consentito');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(u, { signal: ctrl.signal, headers: { 'User-Agent': 'Hondana/1.0 (collection tracker)', Accept: 'application/json' } });
    if (res.status === 429) throw new Error('Troppe ricerche: riprova tra un minuto');
    if (!res.ok) throw new Error('Errore ' + res.status);
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('La ricerca ci sta mettendo troppo');
    throw e;
  } finally {
    clearTimeout(timer);
  }
});

// Backup completo: database + copertine in un unico file .hondana
ipcMain.handle('backup:export', async () => {
  const stamp = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Esporta backup',
    defaultPath: path.join(app.getPath('documents'), `Hondana-backup-${stamp}.hondana`),
    filters: [{ name: 'Backup Hondana', extensions: ['hondana'] }],
  });
  if (canceled || !filePath) return null;
  const db = fs.existsSync(dbFile()) ? JSON.parse(fs.readFileSync(dbFile(), 'utf8')) : null;
  // Le chiavi personali delle API non finiscono nei backup da condividere.
  if (db?.settings) for (const k of ['geminiKey', 'claudeKey', 'comicVineKey', 'googleKey', 'ebayAppId', 'ebayCertId']) delete db.settings[k];
  // niente stato della sincronizzazione né chiavi del collegamento Wi-Fi
  if (db) { delete db.sync; delete db.lan; }
  const covers = {};
  for (const f of fs.readdirSync(coversDir())) covers[f] = fs.readFileSync(path.join(coversDir(), f)).toString('base64');
  fs.writeFileSync(filePath, JSON.stringify({ format: 'hondana-backup', version: 1, createdAt: new Date().toISOString(), db, covers }));
  return filePath;
});

ipcMain.handle('backup:import', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Importa backup',
    filters: [{ name: 'Backup Hondana', extensions: ['hondana', 'json'] }],
    properties: ['openFile'],
  });
  if (canceled || !filePaths?.length) return null;
  const raw = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
  const db = raw.format === 'hondana-backup' ? raw.db : raw;
  if (!db || !Array.isArray(db.series)) throw new Error('Il file non è un backup di Hondana');
  if (raw.covers) {
    for (const [name, b64] of Object.entries(raw.covers)) {
      if (/^[a-z0-9_-]+\.(jpg|png|webp|gif)$/i.test(name)) fs.writeFileSync(path.join(coversDir(), name), Buffer.from(b64, 'base64'));
    }
  }
  return JSON.stringify(db);
});

ipcMain.handle('file:saveText', async (_e, text, defaultName, ext) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (canceled || !filePath) return null;
  fs.writeFileSync(filePath, text, 'utf8');
  return filePath;
});

ipcMain.handle('shell:openData', () => shell.openPath(dataDir()));
ipcMain.handle('shell:openExternal', (_e, url) => {
  if (/^https:\/\//i.test(url)) shell.openExternal(url);
});

ipcMain.handle('theme:set', (_e, mode) => {
  if (!win) return;
  const dark = mode === 'dark' || (mode === 'system' && nativeTheme.shouldUseDarkColors);
  try {
    win.setTitleBarOverlay({ color: '#00000000', symbolColor: dark ? '#e8eaf2' : '#1b2030', height: 44 });
  } catch { }
  win.setBackgroundColor(dark ? '#0b0d12' : '#f3f4f8');
});

// ---------- Collegamento Wi-Fi con il telefono ----------
// Il PC apre un piccolo server sulla rete di casa. Il telefono si abbina una volta (QR o codice a 6 cifre)
// e riceve una chiave; da lì in poi ogni richiesta deve portarla. Le serie le gestisce la finestra
// (che ha la libreria in memoria): qui passano solo le richieste e i file delle copertine.
const http = require('http');
const os = require('os');
const crypto = require('crypto');

const LAN_PORT = Number(process.env.HONDANA_LAN_PORT) || 47833;
const LAN_HOST = process.env.HONDANA_LAN_HOST || '0.0.0.0';   // le prove automatiche usano 127.0.0.1
let lanServer = null;
let lanCfg = { tokens: [], pair: null, pcId: '', name: '' };
let lanWrong = 0;
let lanSeq = 0;
const lanWait = new Map();

function isPrivateIp(ip) {
  ip = String(ip || '').replace(/^::ffff:/, '');
  if (ip === '::1') return true;
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n))) return /^f[cd]|^fe80:/i.test(ip);
  return p[0] === 10 || p[0] === 127 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254);
}

// Indirizzi del PC sulla rete di casa: prima il Wi-Fi/Ethernet vero, in fondo le schede virtuali.
function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || !isPrivateIp(a.address) || a.address.startsWith('169.254.')) continue;
      const virtual = /vethernet|virtual|vmware|vbox|hyper-v|wsl|docker|loopback|bluetooth|tailscale|zerotier|vpn|tap|nordlynx|wireguard|proton|mullvad/i.test(name);
      out.push({ address: a.address, name, score: (virtual ? 0 : 10) + (a.address.startsWith('192.168.') ? 2 : 0) });
    }
  }
  return out.sort((x, y) => y.score - x.score).map(({ address, name }) => ({ address, name }));
}

function sameSecret(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function askWindow(op, payload, token) {
  return new Promise((resolve, reject) => {
    if (!win || win.isDestroyed()) { reject(new Error('Hondana non è pronto')); return; }
    const id = ++lanSeq;
    const timer = setTimeout(() => { lanWait.delete(id); reject(new Error('Hondana non risponde')); }, 30000);
    lanWait.set(id, { resolve, reject, timer });
    win.webContents.send('lan:request', { id, op, payload, token });
  });
}
ipcMain.handle('lan:reply', (_e, id, ok, data) => {
  const w = lanWait.get(id);
  if (!w) return;
  clearTimeout(w.timer);
  lanWait.delete(id);
  if (ok) w.resolve(data); else w.reject(new Error(String(data || 'Errore')));
});

function lanSend(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

function readBody(req, limit = 40 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Richiesta troppo grande'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      try { resolve(text ? JSON.parse(text) : {}); } catch { reject(Object.assign(new Error('Dati non validi'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

async function lanHandle(req, res) {
  try {
    if (!isPrivateIp(req.socket.remoteAddress)) return lanSend(res, 403, { error: 'Solo dalla rete di casa' });
    const url = new URL(req.url, 'http://hondana');
    const route = url.pathname.replace(/\/+$/, '') || '/';

    // abbinamento: codice a 6 cifre mostrato sul PC, valido pochi minuti, 5 tentativi
    if (route === '/pair' && req.method === 'POST') {
      const body = await readBody(req, 64 * 1024);
      const pair = lanCfg.pair;
      if (!pair || Date.now() > pair.until) return lanSend(res, 410, { error: 'Codice scaduto: aprilo di nuovo sul PC' });
      if (!sameSecret(String(body.code || '').replace(/\D/g, ''), pair.code)) {
        lanWrong++;
        if (lanWrong >= 5) { lanCfg.pair = null; lanWrong = 0; win?.webContents.send('lan:event', { type: 'pairLocked' }); }
        return lanSend(res, 401, { error: 'Codice sbagliato' });
      }
      lanWrong = 0;
      lanCfg.pair = null;   // un codice vale per un solo telefono
      const token = crypto.randomBytes(24).toString('base64url');
      lanCfg.tokens = [...lanCfg.tokens, token];
      const device = String(body.device || 'Telefono').slice(0, 60);
      await askWindow('paired', { token, device });
      return lanSend(res, 200, { token, pcId: lanCfg.pcId, name: lanCfg.name });
    }

    const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!auth || !lanCfg.tokens.some(t => sameSecret(t, auth))) return lanSend(res, 401, { app: 'hondana', error: 'Telefono non abbinato a questo PC' });

    if (route === '/hello') return lanSend(res, 200, { app: 'hondana', v: 1, pcId: lanCfg.pcId, name: lanCfg.name });
    if (route === '/state' && req.method === 'GET') return lanSend(res, 200, await askWindow('state', null, auth));
    if (route === '/apply' && req.method === 'POST') return lanSend(res, 200, await askWindow('apply', await readBody(req), auth));
    if (route === '/covers' && req.method === 'GET') return lanSend(res, 200, { names: fs.readdirSync(coversDir()).filter(f => COVER_NAME.test(f)) });
    const m = /^\/cover\/([^/]+)$/.exec(route);
    if (m) {
      const name = decodeURIComponent(m[1]);
      if (!COVER_NAME.test(name)) return lanSend(res, 400, { error: 'Nome non valido' });
      const p = path.join(coversDir(), name);
      if (req.method === 'GET') return fs.existsSync(p) ? lanSend(res, 200, { b64: fs.readFileSync(p).toString('base64') }) : lanSend(res, 404, { error: 'Copertina assente' });
      if (req.method === 'PUT') {
        const body = await readBody(req);
        if (typeof body.b64 !== 'string' || !body.b64) return lanSend(res, 400, { error: 'Immagine vuota' });
        writeAtomic(p, Buffer.from(body.b64, 'base64'));
        return lanSend(res, 200, { ok: true });
      }
    }
    if (route === '/bye' && req.method === 'POST') { await askWindow('bye', null, auth); lanCfg.tokens = lanCfg.tokens.filter(t => t !== auth); return lanSend(res, 200, { ok: true }); }
    return lanSend(res, 404, { error: 'Richiesta sconosciuta' });
  } catch (e) {
    return lanSend(res, e.status || 500, { error: e.message || 'Errore' });
  }
}

ipcMain.handle('lan:start', (_e, cfg) => new Promise((resolve, reject) => {
  lanCfg = { ...lanCfg, ...cfg, name: cfg?.name || os.hostname() };
  const info = () => ({ running: true, port: LAN_PORT, name: lanCfg.name, addresses: lanAddresses() });
  if (lanServer) { resolve(info()); return; }
  const srv = http.createServer(lanHandle);
  srv.keepAliveTimeout = 5000;
  srv.once('error', e => {
    lanServer = null;
    reject(new Error(e.code === 'EADDRINUSE' ? `La porta ${LAN_PORT} è già usata da un altro programma (forse un'altra finestra di Hondana)` : e.message));
  });
  srv.listen(LAN_PORT, LAN_HOST, () => { lanServer = srv; console.log(`LAN_READY ${LAN_HOST}:${LAN_PORT}`); resolve(info()); });
}));
ipcMain.handle('lan:config', (_e, cfg) => { lanCfg = { ...lanCfg, ...cfg }; if ('pair' in (cfg || {})) lanWrong = 0; return true; });
ipcMain.handle('lan:stop', () => new Promise(resolve => {
  if (!lanServer) { resolve(true); return; }
  lanServer.close(() => resolve(true));
  lanServer.closeAllConnections?.();
  lanServer = null;
}));
ipcMain.handle('lan:info', () => ({ running: !!lanServer, port: LAN_PORT, name: lanCfg.name || os.hostname(), addresses: lanAddresses() }));

// Lato "telefono" sul PC (prove automatiche, o un secondo PC): richieste verso un PC della rete di casa.
ipcMain.handle('lan:fetch', (_e, { method = 'GET', url, token, body, timeout = 8000 }) => new Promise((resolve, reject) => {
  const u = new URL(url);
  if (u.protocol !== 'http:' || !isPrivateIp(u.hostname)) { reject(new Error('Solo indirizzi della rete di casa')); return; }
  const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const req = http.request({
    method, hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search, timeout,
    headers: { Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) },
  }, res => {
    const chunks = [];
    res.on('data', c => chunks.push(c));
    res.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch { }
      resolve({ status: res.statusCode, data: json });
    });
  });
  req.on('timeout', () => req.destroy(Object.assign(new Error('Il PC non risponde'), { code: 'ETIMEDOUT' })));
  req.on('error', e => reject(new Error(/ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH/.test(e.code || e.message) ? 'Il PC non risponde' : e.message)));
  if (data) req.write(data);
  req.end();
}));

function createWindow() {
  ensureDirs();
  // Dev: HONDANA_SIZE=360x780 per provare la grafica da telefono.
  const [devW, devH] = (process.env.HONDANA_SIZE || '').split('x').map(Number);
  win = new BrowserWindow({
    width: devW || 1360,
    height: devH || 860,
    minWidth: devW ? 300 : 380,
    minHeight: 560,
    backgroundColor: '#0b0d12',
    title: 'Hondana',
    icon: path.join(__dirname, 'app', 'assets', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#e8eaf2', height: 44 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: !process.env.HONDANA_SHOT,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'app', 'index.html'), { hash: process.env.HONDANA_ROUTE || '' });
  win.once('ready-to-show', () => { if (!process.env.HONDANA_SHOT) win.show(); });

  // I link esterni si aprono nel browser di sistema.
  // Menu del tasto destro (Taglia / Copia / Incolla): senza, non si poteva incollare col mouse.
  win.webContents.on('context-menu', (_e, p) => {
    const items = [];
    if (p.isEditable) {
      items.push(
        { role: 'cut', label: 'Taglia', enabled: p.editFlags.canCut },
        { role: 'copy', label: 'Copia', enabled: p.editFlags.canCopy },
        { role: 'paste', label: 'Incolla', enabled: p.editFlags.canPaste },
        { type: 'separator' },
        { role: 'selectAll', label: 'Seleziona tutto' },
      );
    } else if (p.selectionText && p.selectionText.trim()) {
      items.push({ role: 'copy', label: 'Copia' });
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); if (/^https:\/\//i.test(url)) shell.openExternal(url); }
  });

  // Dev: HONDANA_SHOT=<file.png> fa uno screenshot ed esce.
  if (process.env.HONDANA_SHOT) {
    // più screenshot in sequenza dallo script di prova (solo nella cartella dello screenshot finale)
    ipcMain.handle('dev:shot', async (_e, name) => {
      const file = path.join(path.dirname(process.env.HONDANA_SHOT), String(name).replace(/[^a-z0-9_-]/gi, '') + '.png');
      fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG());
      return file;
    });
    win.webContents.once('did-finish-load', () => {
      win.webContents.insertCSS('*,*::before,*::after{animation:none!important;transition:none!important}');
      if (process.env.HONDANA_JS) setTimeout(() => win.webContents.executeJavaScript(process.env.HONDANA_JS)
        .then(r => { if (r !== undefined) console.log('JS_RESULT ' + JSON.stringify(r)); })
        .catch(e => console.log('JS_ERROR ' + e.message)), 900);
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.HONDANA_SHOT, img.toPNG());
        app.exit(0);
      }, Number(process.env.HONDANA_SHOT_DELAY || 2500));
    });
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
