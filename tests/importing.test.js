import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, detectMapping, rowsToSeries, mergeImported, guessCategoryText } from '../app/js/core/importing.js';
import { normalizeSeries, toCsv, emptyDb, demoSeries, ownedNumbers } from '../app/js/core/model.js';

test('CSV con ; virgolette e a capo', () => {
  const rows = parseCsv('﻿Titolo;Note\r\n"One Piece";"bello, ""molto""\nsecondo rigo"\r\nBerserk;\r\n');
  assert.deepEqual(rows, [['Titolo', 'Note'], ['One Piece', 'bello, "molto"\nsecondo rigo'], ['Berserk', '']]);
  assert.deepEqual(parseCsv('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
});

test('riconoscimento delle colonne', () => {
  const m = detectMapping(['Serie', 'Editore', 'Numeri posseduti', 'Posseduti', 'Letti', 'Prezzo', 'Boh']);
  assert.deepEqual(m, ['title', 'publisher', 'ownedRanges', 'ownedCount', 'readCount', 'price', '']);
  assert.deepEqual(detectMapping(['Title', 'Author', 'Volumes']), ['title', 'authors', 'ownedRanges']);
});

test('righe -> serie: intervalli, conteggi, tipo, prezzo', () => {
  const rows = [
    ['Dylan Dog', 'Fumetti italiani', '1-3, 10', '', '4,40 €', 'sì'],
    ['Naruto', 'manga', '', '5', '', ''],
    ['', 'manga', '1', '', '', ''],
  ];
  const map = ['title', 'category', 'ownedRanges', 'ownedCount', 'price', 'favorite'];
  const { series, skipped } = rowsToSeries(rows, map, { category: 'comics' });
  assert.equal(skipped, 1);
  assert.equal(series[0].category, 'fumetti');
  assert.deepEqual(ownedNumbers(series[0]), [1, 2, 3, 10]);
  assert.equal(series[0].price, 4.4);
  assert.equal(series[0].favorite, true);
  assert.deepEqual(ownedNumbers(series[1]), [1, 2, 3, 4, 5]);
  assert.equal(guessCategoryText('Comics USA', 'manga'), 'comics');
  assert.equal(guessCategoryText('', 'fumetti'), 'fumetti');
});

test('il CSV esportato da Hondana si reimporta', () => {
  const db = { ...emptyDb(), series: demoSeries() };
  const rows = parseCsv(toCsv(db));
  const map = detectMapping(rows[0]);
  const { series } = rowsToSeries(rows.slice(1), map);
  assert.equal(series.length, 10);
  const dd = series.find(s => s.title === 'Dylan Dog');
  const orig = db.series.find(s => s.title === 'Dylan Dog');
  assert.equal(dd.category, 'fumetti');
  assert.deepEqual(ownedNumbers(dd), ownedNumbers(orig));
  assert.equal(dd.publisher, 'Sergio Bonelli Editore');
});

test('unione con la libreria: stessa serie aggiunge i numeri', () => {
  const lib = [normalizeSeries({ title: 'Berserk', category: 'manga', volumes: { 1: { owned: true, read: true } } })];
  const imp = rowsToSeries([['Berserk', '1-3'], ['Vagabond', '1-2']], ['title', 'ownedRanges'], { category: 'manga' }).series;
  const r = mergeImported(lib, imp);
  assert.deepEqual(r, { added: 1, merged: 1 });
  assert.deepEqual(ownedNumbers(lib.find(s => s.title === 'Berserk')), [1, 2, 3]);
  assert.equal(lib.find(s => s.title === 'Berserk').volumes[1].read, true);   // i dati già presenti restano
});

test('senza edizione si unisce all\'unica serie con lo stesso titolo', () => {
  const lib = [normalizeSeries({ title: 'Berserk', category: 'manga', edition: 'Collection Serie Nera', volumes: { 1: { owned: true } } })];
  const imp = rowsToSeries([['Berserk', '31-32']], ['title', 'ownedRanges'], { category: 'manga' }).series;
  assert.deepEqual(mergeImported(lib, imp), { added: 0, merged: 1 });
  assert.deepEqual(ownedNumbers(lib[0]), [1, 31, 32]);
  // due edizioni con lo stesso titolo: non indovino, creo una serie nuova
  const lib2 = [normalizeSeries({ title: 'Berserk', category: 'manga', edition: 'A' }), normalizeSeries({ title: 'Berserk', category: 'manga', edition: 'B' })];
  assert.deepEqual(mergeImported(lib2, rowsToSeries([['Berserk', '1']], ['title', 'ownedRanges']).series), { added: 1, merged: 0 });
});
