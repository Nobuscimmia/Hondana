// Collegamento Wi-Fi tra PC e telefono: la libreria si allinea direttamente sulla rete di casa,
// senza internet e senza account. Il PC fa da centro (server nel processo principale di Electron);
// il telefono si abbina una volta (QR o codice a 6 cifre) e poi si sincronizza da solo
// quando i due sono sulla stessa rete Wi-Fi e Hondana è aperto sul PC.
import * as P from './platform.js';
import { db, commit, flush } from './store.js';
import { seriesHash, syncedSettings, settingsHash, coverFiles } from './core/sync.js';
import { planMerge, finishMerge, applyIncoming, emptyLanBase, LAN_PORT, pairUri, subnetHosts } from './core/lansync.js';

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const nowIso = () => new Date().toISOString();

let status = { role: null, state: 'off', message: '', progress: '', info: null, lastSync: null, lastResult: null };
const listeners = new Set();
export const onLanStatus = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const getLanStatus = () => status;
function setStatus(patch) {
  status = { ...status, ...patch };
  for (const fn of listeners) fn(status);
  window.dispatchEvent(new Event('hondana:lan'));
}

function L() {
  if (!db.lan || typeof db.lan !== 'object') db.lan = {};
  return db.lan;
}
const save = () => commit({ silent: true, fromSync: true });

// Chi fa cosa: il PC fa da centro, il telefono si collega. (HONDANA_LAN_ROLE=client per provare il telefono sul PC.)
export function lanRole() {
  const dev = P.getInfo().dev?.lanRole;
  if (dev === 'client') return 'phone';
  if (P.lanHost) return 'host';
  return P.canLanConnect() ? 'phone' : null;
}

// ---------- ora di modifica ----------
// Molte modifiche (voto, note, stato dei volumi) non cambiano l'ora di modifica della serie:
// la segno io appena noto il cambiamento, così nei conflitti vince davvero la modifica più recente.
const seen = new Map();
function rememberAll() { for (const s of db.series) seen.set(s.id, seriesHash(s)); }
function stampEdits() {
  const now = nowIso();
  for (const s of db.series) {
    const h = seriesHash(s);
    const old = seen.get(s.id);
    if (old !== undefined && old !== h && (s.updatedAt || '') < now) s.updatedAt = now;
    seen.set(s.id, h);
  }
}
let stampTimer = null;
function scheduleStamp() { clearTimeout(stampTimer); stampTimer = setTimeout(stampEdits, 250); }
function flushStamp() { if (stampTimer) { clearTimeout(stampTimer); stampTimer = null; stampEdits(); } }

// ---------- avvio ----------
export async function initLan() {
  rememberAll();
  window.addEventListener('hondana:changed', scheduleStamp);
  // modifiche arrivate dal cloud: non sono modifiche fatte qui, le prendo per buone senza timbrarle
  window.addEventListener('hondana:refresh', () => { flushStamp(); rememberAll(); });
  const role = lanRole();
  setStatus({ role });
  if (role === 'host') {
    P.lanHost.onRequest(onHostRequest);
    P.lanHost.onEvent(ev => { if (ev.type === 'pairLocked') { pairing = null; setStatus({ pairLocked: true }); } });
    if (L().server) await startHost().catch(e => setStatus({ state: 'error', message: e.message }));
  } else if (role === 'phone' && isPaired()) {
    startClient();
  }
}

// =====================================================================
// PC: fa da centro
// =====================================================================
let pairing = null;           // { code, until, uri }
let lastPersist = 0;

export const hostDevices = () => (L().devices || []).slice();
export const currentPairing = () => (pairing && Date.now() < pairing.until ? pairing : null);

function hostConfig() {
  const l = L();
  if (!l.pcId) l.pcId = newId();
  return { tokens: (l.devices || []).map(d => d.token), pcId: l.pcId };
}

export async function startHost() {
  const info = await P.lanHost.start(hostConfig());
  if (!L().server) { L().server = true; save(); }
  setStatus({ role: 'host', state: 'on', info, message: '', pairLocked: false });
  return info;
}

export async function stopHost() {
  await P.lanHost.stop();
  pairing = null;
  L().server = false;
  save();
  setStatus({ state: 'off', info: null, message: '' });
}

export async function refreshHostInfo() {
  if (!P.lanHost) return null;
  const info = await P.lanHost.info();
  setStatus({ info: info.running ? info : null });
  return info;
}

// Nuovo codice a 6 cifre (valido 10 minuti, per un solo telefono) e il QR che lo contiene.
export async function newPairCode() {
  const info = status.info || await refreshHostInfo();
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  const code = String(n).padStart(6, '0');
  const until = Date.now() + 10 * 60 * 1000;
  await P.lanHost.config({ pair: { code, until } });
  const hosts = (info?.addresses || []).map(a => a.address).slice(0, 4);
  pairing = { code, until, uri: pairUri({ pcId: L().pcId, name: info?.name, port: info?.port || LAN_PORT, code, hosts }) };
  setStatus({ pairLocked: false });
  return pairing;
}

// Il codice valido se c'è, altrimenti uno nuovo: uno solo alla volta, anche se la pagina
// si ridisegna mentre lo sto creando (altrimenti lo schermo e il PC potrebbero avere codici diversi).
let pairingBusy = null;
export function ensurePairCode() {
  const cur = currentPairing();
  if (cur && !status.pairLocked) return Promise.resolve(cur);
  if (!pairingBusy) pairingBusy = newPairCode().finally(() => { pairingBusy = null; });
  return pairingBusy;
}

export async function forgetDevice(id) {
  L().devices = (L().devices || []).filter(d => d.id !== id);
  save();
  await flush();
  await P.lanHost.config(hostConfig());
  setStatus({});
}

async function onHostRequest({ id, op, payload, token }) {
  try { P.lanHost.reply(id, true, await hostOp(op, payload, token)); }
  catch (e) { console.warn('Richiesta dal telefono non riuscita', op, e); P.lanHost.reply(id, false, e.message || String(e)); }
}

async function hostOp(op, payload, token) {
  const l = L();
  const dev = (l.devices || []).find(d => d.token === token);
  if (op === 'paired') {
    const d = { id: newId(), name: payload.device || 'Telefono', token: payload.token, pairedAt: nowIso(), lastSeen: nowIso(), lastSync: null };
    l.devices = [...(l.devices || []), d];
    pairing = null;
    save();
    await flush();
    setStatus({ lastEvent: { type: 'paired', name: d.name, at: Date.now() } });
    return true;
  }
  if (!dev) throw new Error('Telefono sconosciuto');
  dev.lastSeen = nowIso();
  if (Date.now() - lastPersist > 10 * 60 * 1000) { lastPersist = Date.now(); save(); }

  if (op === 'state') {
    flushStamp();
    stampEdits();
    setStatus({});
    return { series: db.series, settings: syncedSettings(db.settings), pcId: l.pcId, name: status.info?.name || '' };
  }
  if (op === 'apply') {
    flushStamp();
    stampEdits();
    const r = applyIncoming(db.series, payload || {});
    let changed = r.changedIds.length;
    if (changed) {
      db.series = r.series;
      for (const sid of r.changedIds) {
        const s = db.series.find(x => x.id === sid);
        if (s) seen.set(sid, seriesHash(s)); else seen.delete(sid);
      }
    }
    let settingsConflict = false;
    if (payload?.settings) {
      if (settingsHash(db.settings) === payload.settings.expect) { Object.assign(db.settings, syncedSettings({ ...db.settings, ...payload.settings.data })); changed++; }
      else settingsConflict = true;
    }
    dev.lastSync = nowIso();
    dev.lastCount = changed;
    lastPersist = Date.now();
    if (changed) {
      commit();                                   // come una modifica fatta qui: se c'è l'account, va anche nel cloud
      window.dispatchEvent(new Event('hondana:refresh'));
    } else save();
    setStatus({ lastEvent: { type: 'sync', name: dev.name, count: changed, at: Date.now() } });
    return { conflicts: r.conflicts, settingsConflict };
  }
  if (op === 'bye') {
    l.devices = (l.devices || []).filter(d => d.token !== token);
    save();
    setStatus({});
    return true;
  }
  throw new Error('Richiesta sconosciuta');
}

// =====================================================================
// Telefono: si collega al PC
// =====================================================================
let pushTimer = null;
let pollTimer = null;
let running = false;
let again = null;
let retries = 0;
let resumeHooked = false;

export const isPaired = () => !!L().peer?.token;
export const peer = () => L().peer || null;
export const lastSyncAt = () => L().lastSync || null;

class LanError extends Error {
  constructor(message, { status = 0, net = false } = {}) { super(message); this.status = status; this.net = net; }
}

async function call(host, port, method, path, { token, body, timeout = 8000 } = {}) {
  let r;
  try { r = await P.lanFetch({ method, url: `http://${host}:${port}${path}`, token, body, timeout }); }
  catch (e) { throw new LanError(e.message || 'Il PC non risponde', { net: true }); }
  if (r.status === 200) return r.data || {};
  if (!r.status) throw new LanError('Il PC non risponde', { net: true });
  throw new LanError(r.data?.error || `Errore ${r.status}`, { status: r.status });
}
const peerCall = (host, method, path, opts = {}) => call(host, peer().port || LAN_PORT, method, path, { token: peer().token, ...opts });

// Abbinamento con il codice del PC (dal QR o scritto a mano).
export async function pair({ hosts, port = LAN_PORT, code }) {
  let lastErr = null;
  for (const host of hosts) {
    try {
      const r = await call(host, port, 'POST', '/pair', { body: { code, device: P.deviceName() }, timeout: 6000 });
      if (!r.token) throw new LanError('Risposta del PC non valida');
      const l = L();
      l.peer = { token: r.token, pcId: r.pcId, name: r.name || 'PC', host, hosts: [host, ...hosts.filter(h => h !== host)], port, pairedAt: nowIso() };
      l.base = emptyLanBase();
      l.lastSync = null;
      save();
      await flush();
      setStatus({ role: 'phone', state: 'syncing', message: '' });
      startClient();
      return l.peer;
    } catch (e) {
      lastErr = e;
      if (!e.net) throw e;          // codice sbagliato o scaduto: inutile provare gli altri indirizzi
    }
  }
  throw new LanError(lastErr?.net !== false
    ? 'Non trovo il PC: controlla che sia acceso con Hondana aperto e che telefono e PC siano sulla stessa rete Wi-Fi'
    : lastErr.message, { net: true });
}

export async function unpair() {
  const p = peer();
  stopClient();
  if (p) peerCall(p.host, 'POST', '/bye', { timeout: 3000 }).catch(() => {});
  const l = L();
  delete l.peer;
  l.base = null;
  l.lastSync = null;
  save();
  await flush();
  setStatus({ state: 'off', message: '', lastSync: null, lastResult: null });
}

// `known`: indirizzo già usato con questo PC. Lì un rifiuto vuol dire che il PC ha scollegato il telefono;
// durante la ricerca nella rete invece può essere un altro PC con Hondana, e lo salto.
async function hello(host, timeout, known = false) {
  try {
    const r = await peerCall(host, 'GET', '/hello', { timeout });
    return r.app === 'hondana' && (!peer().pcId || r.pcId === peer().pcId);
  } catch (e) {
    if (known && e.status === 401) throw e;
    return false;
  }
}

// Trova il PC: prima gli indirizzi conosciuti, poi (se serve) tutta la rete di casa,
// nel caso il router gli abbia dato un indirizzo nuovo.
async function findPc(deep) {
  const p = peer();
  const known = [...new Set([p.host, ...(p.hosts || [])].filter(Boolean))];
  for (const h of known) if (await hello(h, 2500, true)) return h;
  if (!deep) return null;
  setStatus({ progress: 'Cerco il PC nella rete…' });
  const candidates = [...new Set(known.flatMap(subnetHosts))].filter(h => !known.includes(h));
  for (let i = 0; i < candidates.length; i += 32) {
    const batch = candidates.slice(i, i + 32);
    const found = await Promise.all(batch.map(async h => (await hello(h, 900)) ? h : null));
    const h = found.find(Boolean);
    if (h) { p.host = h; p.hosts = [h, ...known].slice(0, 6); save(); return h; }
  }
  return null;
}

function startClient() {
  stopClient();
  window.addEventListener('hondana:changed', onLocalChange);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onVisible);
  if (!resumeHooked) { resumeHooked = true; P.onResume(() => { if (isPaired()) schedule(400); }); }
  pollTimer = setInterval(() => { if (document.visibilityState !== 'hidden') schedule(0); }, 60 * 1000);
  setStatus({ role: 'phone' });
  schedule(600, { deep: true });
}

function stopClient() {
  clearTimeout(pushTimer);
  clearInterval(pollTimer);
  pollTimer = null;
  window.removeEventListener('hondana:changed', onLocalChange);
  document.removeEventListener('visibilitychange', onVisible);
  window.removeEventListener('focus', onVisible);
}

const onLocalChange = () => schedule(2500);
const onVisible = () => { if (document.visibilityState !== 'hidden') schedule(400); };
function schedule(ms, opts = {}) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => syncNow(opts), ms);
}

export async function syncNow({ deep = false } = {}) {
  if (!isPaired()) return;
  if (running) { again = { deep: deep || again?.deep }; return; }
  running = true;
  setStatus({ state: 'syncing', message: '', progress: '' });
  const l = L();
  let conflicted = false;
  try {
    const host = await findPc(deep);
    if (!host) {
      setStatus({ state: 'away', message: `${peer().name || 'Il PC'} non risponde: accendilo con Hondana aperto, sulla stessa rete Wi-Fi del telefono`, progress: '' });
      return;
    }
    flushStamp();
    stampEdits();
    const state = await peerCall(host, 'GET', '/state', { timeout: 30000 });
    const base = l.base && l.base.series ? l.base : emptyLanBase();
    const plan = planMerge(db.series, state.series || [], base, db.settings, state.settings || null);

    // 1) copertine che il PC non ha ancora
    if (plan.upserts.length && P.hasCoverFiles()) {
      const have = new Set((await peerCall(host, 'GET', '/covers')).names || []);
      const need = [...new Set(plan.upserts.flatMap(u => coverFiles(u.data)))].filter(n => !have.has(n));
      for (let i = 0; i < need.length; i++) {
        setStatus({ progress: `Mando le copertine al PC ${i + 1}/${need.length}` });
        const b64 = await P.readCover(need[i]);
        if (b64) await peerCall(host, 'PUT', '/cover/' + encodeURIComponent(need[i]), { body: { b64 }, timeout: 30000 });
      }
    }

    // 2) le mie modifiche al PC
    let res = { conflicts: [], settingsConflict: false };
    const pushSettings = plan.settings?.action === 'push';
    if (plan.upserts.length || plan.deletes.length || pushSettings) {
      setStatus({ progress: 'Mando le modifiche al PC…' });
      res = await peerCall(host, 'POST', '/apply', {
        timeout: 60000,
        body: {
          upserts: plan.upserts.map(u => ({ data: JSON.parse(JSON.stringify(u.data)), expect: u.expect })),
          deletes: plan.deletes,
          settings: pushSettings ? { data: plan.settings.data, expect: plan.settings.expect } : null,
        },
      });
    }

    // 3) le modifiche del PC qui
    flushStamp();
    const fin = finishMerge(db.series, plan, base, res.conflicts || []);
    let changed = fin.changed;
    db.series = fin.series;
    for (const r of plan.take) { const s = db.series.find(x => x.id === r.id); if (s) seen.set(s.id, seriesHash(s)); }
    for (const sid of plan.drop) if (!db.series.some(x => x.id === sid)) seen.delete(sid);
    if (plan.settings?.action === 'take') { Object.assign(db.settings, syncedSettings({ ...db.settings, ...plan.settings.data })); changed++; }
    if (res.settingsConflict) fin.base.settings = base.settings;
    l.base = fin.base;
    l.peer.host = host;
    if (state.name) l.peer.name = state.name;

    // 4) copertine arrivate dal PC
    if (P.hasCoverFiles()) {
      const local = new Set(await P.listCovers());
      const want = [...new Set(db.series.flatMap(coverFiles))].filter(n => !local.has(n));
      if (want.length) {
        const remote = new Set((await peerCall(host, 'GET', '/covers')).names || []);
        const get = want.filter(n => remote.has(n));
        for (let i = 0; i < get.length; i++) {
          setStatus({ progress: `Ricevo le copertine ${i + 1}/${get.length}` });
          try {
            const r = await peerCall(host, 'GET', '/cover/' + encodeURIComponent(get[i]), { timeout: 30000 });
            if (r.b64) { await P.writeCover(get[i], r.b64); changed++; }
          } catch (e) { if (e.net) throw e; }
        }
      }
    }

    l.lastSync = nowIso();
    commit({ fromSync: true, silent: !changed });
    if (changed) window.dispatchEvent(new Event('hondana:refresh'));
    const sent = plan.upserts.length + plan.deletes.length - (res.conflicts || []).length + (pushSettings && !res.settingsConflict ? 1 : 0);
    conflicted = (res.conflicts || []).length > 0 || res.settingsConflict;
    setStatus({ state: 'ok', message: '', progress: '', lastSync: l.lastSync, lastResult: { sent, received: fin.changed } });
  } catch (e) {
    console.warn('Sincronizzazione Wi-Fi non riuscita', e);
    commit({ fromSync: true, silent: true });
    if (e.status === 401) setStatus({ state: 'unpaired', message: 'Il PC non riconosce più questo telefono: abbinalo di nuovo', progress: '' });
    else setStatus({ state: e.net ? 'away' : 'error', message: e.net ? `${peer()?.name || 'Il PC'} non risponde: accendilo con Hondana aperto, sulla stessa rete Wi-Fi del telefono` : e.message, progress: '' });
  } finally {
    running = false;
    // il PC ha rifiutato qualcosa perché cambiato nel frattempo: riprovo subito (al massimo 3 volte)
    if (conflicted && retries < 3) { retries++; schedule(800); }
    else { if (!conflicted) retries = 0; if (again) { const o = again; again = null; schedule(500, o); } }
  }
}
