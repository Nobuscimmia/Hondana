// Regole della sincronizzazione diretta PC ↔ telefono sulla stessa rete Wi-Fi
// (pure, testabili senza rete). Il PC fa da centro e non tiene memoria dei telefoni:
// è il telefono che ricorda com'era ogni serie l'ultima volta che si sono parlati (base),
// e da lì capisce chi ha cambiato cosa:
// - uguale da entrambe le parti        -> niente da fare
// - cambiata solo sul PC               -> la prendo dal PC
// - cambiata solo qui                  -> la mando al PC
// - cambiata da entrambe le parti      -> vince la modifica più recente (a parità, il PC)
// - sparita da una parte e non toccata dall'altra -> cancellata anche dall'altra
// - sparita da una parte ma modificata dall'altra -> la modifica vince, la serie resta
import { seriesHash, settingsHash, syncedSettings } from './sync.js';
import { normalizeSeries } from './model.js';

export const LAN_PORT = 47833;

export function emptyLanBase() {
  return { series: {}, settings: null };
}

// Confronto delle due librerie. Non modifica niente: restituisce cosa fare.
export function planMerge(localSeries, remoteSeries, base = emptyLanBase(), localSettings = null, remoteSettings = null) {
  const B = base.series || {};
  const L = new Map(localSeries.map(s => [s.id, s]));
  const R = new Map(remoteSeries.map(s => [s.id, normalizeSeries({ ...s })]));
  const ids = new Set([...L.keys(), ...R.keys(), ...Object.keys(B)]);
  const plan = { take: [], drop: [], upserts: [], deletes: [], base: {}, localHash: {}, settings: null, settingsBase: base.settings ?? null };

  for (const id of ids) {
    const l = L.get(id), r = R.get(id), b = B[id];
    const hl = l ? seriesHash(l) : null;
    const hr = r ? seriesHash(r) : null;
    if (l) plan.localHash[id] = hl;
    const lDirty = hl !== (b ?? null);
    const rDirty = hr !== (b ?? null);

    if (l && r) {
      if (hl === hr) { plan.base[id] = hl; continue; }
      if (!lDirty) { plan.take.push(r); plan.base[id] = hr; continue; }
      if (!rDirty) { plan.upserts.push({ data: l, expect: hr }); plan.base[id] = hl; continue; }
      // modificata da entrambe le parti: vince la più recente, a parità il PC
      if ((l.updatedAt || '') > (r.updatedAt || '')) { plan.upserts.push({ data: l, expect: hr }); plan.base[id] = hl; }
      else { plan.take.push(r); plan.base[id] = hr; }
      continue;
    }
    if (l && !r) {
      if (b === undefined) { plan.upserts.push({ data: l, expect: null }); plan.base[id] = hl; }   // nuova qui
      else if (lDirty) { plan.upserts.push({ data: l, expect: null }); plan.base[id] = hl; }      // cancellata sul PC ma modificata qui
      else plan.drop.push(id);                                                                     // cancellata sul PC
      continue;
    }
    if (!l && r) {
      if (b === undefined) { plan.take.push(r); plan.base[id] = hr; }                              // nuova sul PC
      else if (rDirty) { plan.take.push(r); plan.base[id] = hr; }                                  // cancellata qui ma modificata sul PC
      else plan.deletes.push({ id, expect: hr });                                                  // cancellata qui
    }
    // né qui né sul PC: dimenticata
  }

  // impostazioni condivise (valuta, prezzi predefiniti, obiettivo di lettura)
  if (localSettings && remoteSettings) {
    const hl = settingsHash(localSettings), hr = settingsHash(remoteSettings), hb = base.settings ?? null;
    if (hl === hr) plan.settingsBase = hl;
    else if (hl === hb || hr !== hb) { plan.settings = { action: 'take', data: syncedSettings(remoteSettings) }; plan.settingsBase = hr; }
    else { plan.settings = { action: 'push', data: syncedSettings(localSettings), expect: hr }; plan.settingsBase = hl; }
  }
  return plan;
}

// Applica al telefono la parte del piano che lo riguarda, dopo che il PC ha risposto.
// `conflicts`: serie che il PC ha rifiutato perché cambiate nel frattempo (riprovo al giro dopo).
// Se l'utente ha modificato una serie mentre parlavo col PC, la sua modifica resta.
export function finishMerge(localSeries, plan, oldBase = emptyLanBase(), conflicts = []) {
  const keepOld = new Set(conflicts);
  const byId = new Map(localSeries.map(s => [s.id, s]));
  const fresh = [];
  let changed = 0;
  for (const r of plan.take) {
    const cur = byId.get(r.id);
    const now = cur ? seriesHash(cur) : null;
    if (now !== (plan.localHash[r.id] ?? null)) { keepOld.add(r.id); continue; }
    if (!cur) fresh.push(r);
    byId.set(r.id, r);
    changed++;
  }
  for (const id of plan.drop) {
    const cur = byId.get(id);
    if (!cur) continue;
    if (seriesHash(cur) !== plan.localHash[id]) { keepOld.add(id); continue; }
    byId.delete(id);
    changed++;
  }
  const series = [...fresh];
  for (const s of localSeries) if (byId.has(s.id)) series.push(byId.get(s.id));

  const base = { series: { ...plan.base }, settings: plan.settingsBase };
  for (const id of keepOld) {
    const old = oldBase.series?.[id];
    if (old === undefined) delete base.series[id]; else base.series[id] = old;
  }
  return { series, base, changed };
}

// Il PC riceve le modifiche del telefono. Applica solo quelle fatte sulla versione che il telefono
// aveva visto: se nel frattempo la serie è cambiata sul PC, la rifiuta (il telefono riprova).
export function applyIncoming(series, { upserts = [], deletes = [] } = {}) {
  const byId = new Map(series.map(s => [s.id, s]));
  const fresh = [];
  const conflicts = [];
  const changedIds = [];
  for (const u of upserts) {
    const s = normalizeSeries({ ...u.data });
    const cur = byId.get(s.id);
    const h = cur ? seriesHash(cur) : null;
    if (h !== (u.expect ?? null)) { conflicts.push(s.id); continue; }
    if (!cur) fresh.push(s);
    byId.set(s.id, s);
    changedIds.push(s.id);
  }
  for (const d of deletes) {
    const cur = byId.get(d.id);
    if (!cur) continue;
    if (seriesHash(cur) !== d.expect) { conflicts.push(d.id); continue; }
    byId.delete(d.id);
    changedIds.push(d.id);
  }
  const out = [...fresh];
  for (const s of series) if (byId.has(s.id)) out.push(byId.get(s.id));
  return { series: out, conflicts, changedIds };
}

// ---------- codice di abbinamento ----------
// Il PC mostra un QR con: hondana:pair?v=1&id=<pc>&n=<nome>&p=<porta>&c=<codice>&a=<ip1>,<ip2>
export function pairUri({ pcId, name, port = LAN_PORT, code, hosts = [] }) {
  const q = new URLSearchParams({ v: '1', id: pcId, n: name || 'PC', p: String(port), c: code, a: hosts.join(',') });
  return 'hondana:pair?' + q.toString();
}

export function parsePairUri(text) {
  const m = /^hondana:pair\?(.+)$/i.exec(String(text || '').trim());
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const hosts = (q.get('a') || '').split(',').map(h => h.trim()).filter(isLanHost);
  const port = Number(q.get('p')) || LAN_PORT;
  const code = (q.get('c') || '').replace(/\D/g, '');
  if (!hosts.length || code.length !== 6) return null;
  return { pcId: q.get('id') || '', name: q.get('n') || 'PC', port, code, hosts };
}

// Indirizzo scritto a mano: "192.168.1.20" oppure "192.168.1.20:47833".
export function parseHostInput(text) {
  const m = /^\s*(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{2,5}))?\s*$/.exec(String(text || ''));
  if (!m || !isLanHost(m[1])) return null;
  return { host: m[1], port: m[2] ? Number(m[2]) : LAN_PORT };
}

// Solo indirizzi della rete di casa (e il PC stesso per le prove).
export function isLanHost(ip) {
  const p = String(ip || '').split('.').map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return p[0] === 10 || p[0] === 127 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254);
}

// Gli altri indirizzi della stessa rete (x.y.z.1 … x.y.z.254), per ritrovare il PC se ha cambiato indirizzo.
export function subnetHosts(ip) {
  const p = String(ip).split('.');
  if (p.length !== 4) return [];
  const out = [];
  for (let i = 1; i < 255; i++) { const h = `${p[0]}.${p[1]}.${p[2]}.${i}`; if (h !== ip) out.push(h); }
  return out;
}
