// Sezione Libri: tipo, prezzo predefinito, riconoscimento dall'editore e dall'import.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, CAT_IDS, normalizeSeries, migrate, globalStats, emptyDb } from '../app/js/core/model.js';
import { guessCategoryText } from '../app/js/core/importing.js';

test('Libri è una sezione come le altre', () => {
  assert.ok(CAT_IDS.includes('libri'));
  assert.equal(CATEGORIES.libri.label, 'Libri');
  assert.equal(normalizeSeries({ title: 'Il nome della rosa', category: 'libri' }).category, 'libri');
  const db = migrate({ series: [{ title: 'Il nome della rosa', category: 'libri', volumes: { 1: { owned: true } } }], settings: { defaultPrice: { manga: 6 } } });
  assert.equal(db.settings.defaultPrice.libri, 16, 'le librerie vecchie ricevono il prezzo dei libri');
  assert.equal(db.settings.defaultPrice.manga, 6, 'senza toccare gli altri');
  const g = globalStats(db);
  assert.equal(g.byCategory.libri.series, 1);
  assert.equal(emptyDb().settings.defaultPrice.libri, 16);
});

test('import da Excel/CSV: la colonna Tipo riconosce i libri', () => {
  assert.equal(guessCategoryText('Libro', 'manga'), 'libri');
  assert.equal(guessCategoryText('Romanzo', 'manga'), 'libri');
  assert.equal(guessCategoryText('Saggistica', 'manga'), 'libri');
  assert.equal(guessCategoryText('Fumetto italiano', 'manga'), 'fumetti');
  assert.equal(guessCategoryText('Manga', 'libri'), 'manga');
});
