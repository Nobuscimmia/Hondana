// Stato dell'applicazione in memoria + salvataggio automatico.
import * as P from './platform.js';
import { migrate, normalizeSeries, emptyDb, demoSeries } from './core/model.js';
import { emptySyncState } from './core/sync.js';

export let db = emptyDb();
const listeners = new Set();
let saveTimer = null;

export async function load() {
  const text = await P.loadDb();
  let raw = null;
  try { raw = text ? JSON.parse(text) : null; } catch (e) { console.error('Database illeggibile', e); }
  db = migrate(raw);
  db.sync = { ...emptySyncState(), ...(raw?.sync || {}) };
  // collegamento Wi-Fi: abbinamenti e confronto dell'ultima volta (mai nei backup né nel cloud)
  db.lan = raw?.lan && typeof raw.lan === 'object' ? raw.lan : {};
  if (!db.series.length && P.getInfo().dev?.demo) db.series = demoSeries();
  return db;
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// fromSync: modifica arrivata dal cloud, non va rimandata al cloud.
export function commit({ silent = false, fromSync = false } = {}) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 350);
  if (!silent) for (const fn of listeners) fn();
  if (!fromSync) window.dispatchEvent(new Event('hondana:changed'));
}

export async function flush() {
  clearTimeout(saveTimer);
  saveTimer = null;
  await P.saveDb(JSON.stringify(db));
}

window.addEventListener('beforeunload', () => { if (saveTimer) flush(); });

export const getSeries = id => db.series.find(s => s.id === id);

export function addSeries(partial) {
  const s = normalizeSeries(partial);
  db.series.unshift(s);
  commit();
  return s;
}

export function updateSeries(id, patch) {
  const s = getSeries(id);
  if (!s) return null;
  Object.assign(s, patch, { updatedAt: new Date().toISOString() });
  commit();
  return s;
}

export async function removeSeries(id) {
  db.series = db.series.filter(s => s.id !== id);
  await P.deleteCover(id, true);
  commit();
}

// Ripristino di un backup: col cloud (o col PC via Wi-Fi) attivo i dati del backup si UNISCONO
// a quelli dell'altra parte (le impronte si azzerano, quindi niente viene cancellato per errore).
export function replaceDb(raw) {
  const userId = db.sync?.userId || null;
  const lan = db.lan || {};
  db = migrate(raw);
  db.sync = { ...emptySyncState(), userId };
  // gli abbinamenti Wi-Fi restano; il confronto riparte da zero, così il PC non perde niente
  db.lan = { ...lan, base: null };
  commit();
}

// Scarica la copertina in locale in background e aggiorna la serie.
export async function cacheCoverFor(s) {
  if (!s.coverUrl || (s.cover && s.cover.startsWith('local:'))) return;
  const c = await P.cacheCover(s.coverUrl, s.id);
  if (c && getSeries(s.id)) { s.cover = c; commit(); }
}
