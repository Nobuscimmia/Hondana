import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSeries, setVolumes } from '../app/js/core/model.js';
import { emptySyncState, seriesHash, planPush, applyRemote, coverFiles, settingsHash } from '../app/js/core/sync.js';

const mk = (p) => normalizeSeries({ title: 'S', ...p });
const row = (s, extra = {}) => ({ id: s.id, data: JSON.parse(JSON.stringify(s)), deleted: false, ...extra });
const markSynced = (list, st) => list.forEach(s => { st.hashes[s.id] = seriesHash(s); });

test('l\'impronta ignora updatedAt e l\'ordine delle chiavi', () => {
  const a = mk({ id: 'a', title: 'X' });
  const b = JSON.parse(JSON.stringify(a));
  b.updatedAt = '2030-01-01T00:00:00Z';
  const reordered = Object.fromEntries(Object.entries(b).reverse());
  assert.equal(seriesHash(a), seriesHash(reordered));
  setVolumes(b, [1], { owned: true });
  assert.notEqual(seriesHash(a), seriesHash(b));
});

test('planPush: nuove, modificate e cancellate', () => {
  const st = emptySyncState();
  const a = mk({ id: 'a' }), b = mk({ id: 'b' }), c = mk({ id: 'c' });
  markSynced([a, b, c], st);
  setVolumes(b, [3], { owned: true });          // modificata
  const d = mk({ id: 'd' });                     // nuova
  const plan = planPush([a, b, d], st);          // c cancellata
  assert.deepEqual(plan.upserts.map(s => s.id), ['b', 'd']);
  assert.deepEqual(plan.deletes, ['c']);
});

test('applyRemote: aggiunge, aggiorna e cancella senza toccare le modifiche locali', () => {
  const st = emptySyncState();
  const a = mk({ id: 'a', title: 'A' }), b = mk({ id: 'b', title: 'B' }), c = mk({ id: 'c', title: 'C' });
  markSynced([a, b, c], st);
  const a2 = { ...JSON.parse(JSON.stringify(a)), title: 'A cambiato' };
  const n = mk({ id: 'n', title: 'Nuova' });
  const { series, changed } = applyRemote([a, b, c], [row(a2), row(n), { id: 'c', deleted: true, data: {} }], st);
  assert.equal(changed, 3);
  assert.deepEqual(series.map(s => s.title), ['Nuova', 'A cambiato', 'B']);
  assert.equal(st.hashes.c, undefined);
  assert.deepEqual(planPush(series, st), { upserts: [], deletes: [] });
});

test('conflitto: vince la modifica più recente', () => {
  const st = emptySyncState();
  const local = mk({ id: 'x', title: 'Locale', updatedAt: '2026-01-02T00:00:00Z' });
  markSynced([local], st);
  local.notes = 'modificata qui';                              // modifica locale non ancora caricata
  const older = { ...JSON.parse(JSON.stringify(local)), notes: 'remota vecchia', updatedAt: '2026-01-01T00:00:00Z' };
  let r = applyRemote([local], [row(older)], st);
  assert.equal(r.series[0].notes, 'modificata qui');
  assert.equal(planPush(r.series, st).upserts.length, 1);     // la locale verrà caricata
  const newer = { ...older, notes: 'remota nuova', updatedAt: '2026-01-05T00:00:00Z' };
  r = applyRemote(r.series, [row(newer)], st);
  assert.equal(r.series[0].notes, 'remota nuova');
});

test('cancellata nel cloud ma modificata qui: resta e verrà ricaricata', () => {
  const st = emptySyncState();
  const s = mk({ id: 'k' });
  markSynced([s], st);
  s.notes = 'nuova nota';
  const r = applyRemote([s], [{ id: 'k', deleted: true, data: {} }], st);
  assert.equal(r.series.length, 1);
  assert.equal(planPush(r.series, st).upserts.length, 1);
});

test('primo accesso: copie identiche non creano conflitti né caricamenti', () => {
  const st = emptySyncState();               // nessuna impronta: dispositivo appena collegato
  const s = mk({ id: 'z', title: 'Uguale' });
  const r = applyRemote([s], [row(s)], st);
  assert.equal(r.changed, 0);
  assert.deepEqual(planPush(r.series, st), { upserts: [], deletes: [] });
});

test('file di copertina e impronta delle impostazioni', () => {
  const s = mk({ id: 'c1', cover: 'local:c1-a.jpg', volumes: { 2: { owned: true, cover: 'local:c1_v2-b.jpg' }, 3: { owned: true, cover: 'https://x/y.jpg' } } });
  assert.deepEqual(coverFiles(s), ['c1-a.jpg', 'c1_v2-b.jpg']);
  assert.equal(settingsHash({ currency: '€', defaultPrice: { manga: 5 }, theme: 'dark' }), settingsHash({ currency: '€', defaultPrice: { manga: 5 }, theme: 'light' }));
});

test('cancellata qui: il cloud non la fa ricomparire prima che la cancellazione sia caricata', () => {
  const st = emptySyncState();
  const a = mk({ id: 'a' }), b = mk({ id: 'b' });
  markSynced([a, b], st);
  const r = applyRemote([a], [row(a), row(b)], st);   // b cancellata qui, nel cloud c'è ancora
  assert.deepEqual(r.series.map(s => s.id), ['a']);
  assert.deepEqual(planPush(r.series, st).deletes, ['b']);
});
