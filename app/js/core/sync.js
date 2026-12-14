// Regole della sincronizzazione con il cloud (pure, testabili senza rete).
//
// Ogni serie è una riga nel cloud. Per sapere cosa è cambiato su questo dispositivo
// teniamo l'impronta (hash) di ogni serie com'era all'ultima sincronizzazione:
// - impronta diversa      -> modificata qui, va caricata
// - impronta senza serie  -> cancellata qui, va cancellata anche nel cloud
// - conflitto (modificata qui E nel cloud) -> vince la modifica più recente.
import { normalizeSeries } from './model.js';

export function emptySyncState() {
  return { userId: null, lastPull: null, hashes: {}, uploaded: {}, settingsHash: null, settingsAt: null };
}

function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  }
  return JSON.stringify(v ?? null);
}

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36) + ':' + str.length.toString(36);
}

// L'ora di modifica non conta nell'impronta: conta solo il contenuto.
export function seriesHash(s) {
  const { updatedAt, ...rest } = s;
  return fnv1a(stable(rest));
}

export const SYNCED_SETTINGS = ['currency', 'defaultPrice', 'readingGoal'];
export function syncedSettings(settings) {
  return Object.fromEntries(SYNCED_SETTINGS.map(k => [k, settings[k]]));
}
export const settingsHash = settings => fnv1a(stable(syncedSettings(settings)));

// Cosa caricare: serie nuove o modificate, e cancellazioni.
export function planPush(series, state) {
  const upserts = series.filter(s => state.hashes[s.id] !== seriesHash(s));
  const ids = new Set(series.map(s => s.id));
  const deletes = Object.keys(state.hashes).filter(id => !ids.has(id));
  return { upserts, deletes };
}

// Applica le righe arrivate dal cloud. Modifica `state.hashes`; restituisce la nuova lista.
export function applyRemote(series, rows, state) {
  const byId = new Map(series.map(s => [s.id, s]));
  const fresh = [];
  let changed = 0;
  for (const row of rows) {
    const local = byId.get(row.id);
    const localHash = local ? seriesHash(local) : null;
    const dirty = !!local && state.hashes[row.id] !== localHash;
    if (row.deleted) {
      if (!local) { delete state.hashes[row.id]; continue; }
      // Cancellata altrove: la tolgo, a meno che qui non sia stata modificata nel frattempo.
      if (!dirty) { byId.delete(row.id); delete state.hashes[row.id]; changed++; }
      continue;
    }
    // Già sincronizzata e cancellata qui: la cancellazione verrà caricata, non la riprendo.
    if (!local && row.id in state.hashes) continue;
    const remote = normalizeSeries({ ...row.data, id: row.id });
    const remoteHash = seriesHash(remote);
    if (local && remoteHash === localHash) { state.hashes[row.id] = remoteHash; continue; }
    // In caso di conflitto la copia del cloud vince solo se è davvero più recente.
    if (!local || !dirty || (remote.updatedAt || '') > (local.updatedAt || '')) {
      if (!local) fresh.push(remote);
      byId.set(row.id, remote);
      state.hashes[row.id] = remoteHash;
      changed++;
    }
  }
  const out = [...fresh];
  for (const s of series) if (byId.has(s.id)) out.push(byId.get(s.id));
  return { series: out, changed };
}

// Nomi dei file di copertina locali usati da una serie (copertina della serie e dei volumi).
export function coverFiles(s) {
  const out = [];
  if (s.cover?.startsWith('local:')) out.push(s.cover.slice(6));
  for (const v of Object.values(s.volumes || {})) {
    if (v.cover?.startsWith('local:')) out.push(v.cover.slice(6));
    // copertine delle altre versioni dello stesso numero (Variant, Limited…)
    for (const x of v.versions || []) if (x.cover?.startsWith('local:')) out.push(x.cover.slice(6));
  }
  return out;
}
