// Più versioni dello stesso numero: n. 1 Regular, n. 1 Variant, n. 1 Limited…
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSeries, addCopy, findCopy, volumeCopies, removeVersion, copyByIsbn, seriesStats, globalStats, setVolumes, versionLabel, toCsv } from '../app/js/core/model.js';
import { parseBarcode, seriesForBarcode } from '../app/js/core/barcode.js';

const settings = { defaultPrice: { manga: 5, comics: 4, fumetti: 4 }, currency: 'EUR' };

test('n. 1 Regular, Variant e Limited restano tutti', () => {
  const s = normalizeSeries({ title: 'Absolute Batman', category: 'comics', price: 4.9 });
  const a = addCopy(s, 1, { label: '' }, settings);
  assert.equal(a.isNew, true); assert.equal(a.isVersion, false);
  assert.equal(versionLabel(s.volumes[1]), 'Regular');
  const b = addCopy(s, 1, { label: 'Variant' }, settings);
  b.copy.price = 6;
  const c = addCopy(s, 1, { label: 'Limited' }, settings);
  c.copy.price = 25; c.copy.value = 40;
  assert.equal(b.isVersion, true);
  assert.deepEqual(volumeCopies(s, 1).map(x => x.label), ['Regular', 'Variant', 'Limited']);
  // la stessa versione non si duplica
  const again = addCopy(s, 1, { label: 'variant' }, settings);
  assert.equal(again.isNew, false); assert.equal(again.copy, b.copy);
  assert.equal(addCopy(s, 1, { label: 'Regular' }, settings).copy, s.volumes[1]);
  // conteggi: il numero conta una volta, la spesa e il valore tutte le copie
  const st = seriesStats(s, settings);
  assert.equal(st.owned, 1);
  assert.equal(st.versions, 2);
  assert.equal(st.spent, 4.9 + 6 + 25);
  assert.equal(st.value, 4.9 + 6 + 40);
  assert.equal(globalStats({ series: [s], settings }).versions, 2);
  // sopravvive al salvataggio
  const back = normalizeSeries(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(volumeCopies(back, 1).map(x => [x.label, x.price ?? null]), [['Regular', null], ['Variant', 6], ['Limited', 25]]);
  assert.ok(toCsv({ series: [s], settings }).includes('1: Regular, Variant, Limited'));
  // tolgo una versione
  removeVersion(s, 1, c.copy.id);
  assert.deepEqual(volumeCopies(s, 1).map(x => x.label), ['Regular', 'Variant']);
});

test('se hai solo la variant, è lei la copia principale', () => {
  const s = normalizeSeries({ title: 'Saga', category: 'comics' });
  const r = addCopy(s, 3, { label: 'Variant' }, settings);
  assert.equal(r.isVersion, false);
  assert.equal(s.volumes[3].variant, 'Variant');
  assert.equal(findCopy(s, 3, 'Variant'), s.volumes[3]);
  // poi prendo anche la regular: diventa un'altra versione
  const r2 = addCopy(s, 3, { label: 'Regular' }, settings);
  assert.equal(r2.isVersion, true);
  assert.deepEqual(volumeCopies(s, 3).map(x => x.label), ['Variant', 'Regular']);
});

test('vecchie librerie: variant:true resta "Variant"; Regular non si salva', () => {
  const s = normalizeSeries({ title: 'X', volumes: { 1: { owned: true, variant: true }, 2: { owned: true, variant: 'Regular' }, 3: { owned: true, variant: 'Metal' } } });
  assert.equal(versionLabel(s.volumes[1]), 'Variant');
  assert.equal('variant' in s.volumes[2], false);
  assert.equal(versionLabel(s.volumes[3]), 'Metal');
  // versioni senza nome scartate, numero non posseduto = niente versioni
  const t = normalizeSeries({ title: 'Y', volumes: { 1: { owned: true, versions: [{ label: '' }, { label: 'Foil', price: '7' }] }, 2: { read: true, versions: [{ label: 'Foil' }] } } });
  assert.deepEqual(t.volumes[1].versions.map(x => [x.label, x.price]), [['Foil', 7]]);
  assert.equal('versions' in t.volumes[2], false);
});

test('togliere il numero toglie anche le sue versioni', () => {
  const s = normalizeSeries({ title: 'Z' });
  addCopy(s, 1, {}, settings); addCopy(s, 1, { label: 'Variant' }, settings);
  setVolumes(s, [1], { owned: false, read: false }, settings);
  assert.equal(s.volumes[1], undefined);
});

test('ISBN di una variant: riconosce serie, numero e versione', () => {
  const s = normalizeSeries({ title: 'One Piece', category: 'manga' });
  addCopy(s, 100, {}, settings).copy.isbn = '9781569319017';
  addCopy(s, 100, { label: 'Variant' }, settings).copy.isbn = '9780306406157';
  assert.deepEqual(copyByIsbn(s, '9780306406157'), { n: 100, label: 'Variant' });
  assert.deepEqual(copyByIsbn(s, '9781569319017'), { n: 100, label: 'Regular' });
  assert.equal(seriesForBarcode([s], parseBarcode('9780306406157')), s);
});
