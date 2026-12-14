import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRanges, formatRanges, normalizeSeries, setVolumes, seriesStats, missingNumbers, migrate,
  cycleState, applyState, stateOf, globalStats, filterSeries, sortSeries, cleanSeriesTitle,
  mapAniList, mapGoogleBooks, dedupeResults, toCsv, emptyDb, demoSeries, gridSize, lastMonths,
} from '../app/js/core/model.js';

const settings = emptyDb().settings;

test('parseRanges e formatRanges', () => {
  assert.deepEqual(parseRanges('1-3, 5 7-8'), [1, 2, 3, 5, 7, 8]);
  assert.deepEqual(parseRanges('5-3'), [3, 4, 5]);
  assert.deepEqual(parseRanges('abc, 2'), [2]);
  assert.deepEqual(parseRanges(''), []);
  assert.equal(formatRanges([1, 2, 3, 5, 7, 8]), '1-3, 5, 7-8');
  assert.equal(formatRanges([]), '');
});

test('statistiche di una serie', () => {
  const s = normalizeSeries({ title: 'X', totalVolumes: 10, price: 5 });
  setVolumes(s, parseRanges('1-6, 8'), { owned: true });
  setVolumes(s, parseRanges('1-4'), { read: true });
  const st = seriesStats(s, settings);
  assert.equal(st.owned, 7);
  assert.equal(st.ownedRead, 4);
  assert.equal(st.unread, 3);
  assert.deepEqual(st.missing, [7, 9, 10]);
  assert.equal(st.spent, 35);
  assert.equal(st.missingCost, 15);
  assert.equal(st.nextToRead, 5);
  assert.equal(st.complete, false);
  setVolumes(s, [7, 9, 10], { owned: true });
  assert.equal(seriesStats(s, settings).complete, true);
});

test('mancanti senza totale = buchi fino al massimo posseduto', () => {
  const s = normalizeSeries({ title: 'Y' });
  setVolumes(s, [1, 2, 5], { owned: true });
  assert.deepEqual(missingNumbers(s), [3, 4]);
  assert.equal(gridSize(s), 5);
});

test('prezzo predefinito per categoria', () => {
  const s = normalizeSeries({ title: 'Z', category: 'fumetti' });
  setVolumes(s, [1, 2], { owned: true });
  assert.equal(seriesStats(s, settings).spent, settings.defaultPrice.fumetti * 2);
  s.volumes[1].price = 10;
  assert.equal(seriesStats(s, settings).spent, 10 + settings.defaultPrice.fumetti);
});

test('ciclo stati della cella', () => {
  const s = normalizeSeries({ title: 'C' });
  let st = cycleState(s.volumes[3]);
  assert.equal(st, 'owned');
  applyState(s, 3, st);
  assert.equal(stateOf(s.volumes[3]), 'owned');
  st = cycleState(s.volumes[3]);
  applyState(s, 3, st);
  assert.equal(stateOf(s.volumes[3]), 'read');
  applyState(s, 3, cycleState(s.volumes[3]));
  assert.equal(s.volumes[3], undefined);
  applyState(s, 4, 'readOnly');
  assert.equal(stateOf(s.volumes[4]), 'readOnly');
  assert.equal(seriesStats(s, settings).owned, 0);
});

test('togliere un volume cancella data e prezzo', () => {
  const s = normalizeSeries({ title: 'D' });
  setVolumes(s, [1], { owned: true });
  assert.ok(s.volumes[1].date);
  s.volumes[1].price = 3;
  setVolumes(s, [1], { owned: false });
  assert.equal(s.volumes[1], undefined);
});

test('nuovi numeri oltre il totale alzano il totale (serie in corso)', () => {
  const s = normalizeSeries({ title: 'E', totalVolumes: 5 });
  setVolumes(s, [7], { owned: true });
  assert.equal(s.totalVolumes, 7);
  const c = normalizeSeries({ title: 'F', totalVolumes: 5, pubStatus: 'completed' });
  setVolumes(c, [7], { owned: true });
  assert.equal(c.totalVolumes, 5);
});

test('migrate tollera dati mancanti o sporchi', () => {
  const db = migrate({ series: [{ title: 'A', category: 'boh', volumes: { 1: { owned: 1 }, x: { owned: 1 }, 2: {} } }] });
  assert.equal(db.series[0].category, 'manga');
  assert.deepEqual(Object.keys(db.series[0].volumes), ['1']);
  assert.equal(db.settings.currency, '€');
  assert.deepEqual(migrate(null).series, []);
});

test('statistiche globali, filtri e ordinamento', () => {
  const db = { ...emptyDb(), series: demoSeries() };
  const g = globalStats(db);
  assert.equal(g.series, 10);
  assert.ok(g.owned > 400);
  assert.equal(g.byCategory.fumetti.series, 3);
  assert.ok(g.byPublisher['Sergio Bonelli Editore'] > 0);
  assert.equal(filterSeries(db.series, { cat: 'comics', settings }).length, 3);
  assert.equal(filterSeries(db.series, { q: 'oda', settings }).length, 1);
  assert.equal(filterSeries(db.series, { q: 'bonelli dylan', settings }).length, 1);
  assert.ok(filterSeries(db.series, { filter: 'complete', settings }).some(s => s.title === 'Monster'));
  assert.equal(sortSeries(db.series, 'title')[0].title, 'Absolute Batman');
  assert.equal(sortSeries(db.series, 'owned')[0].title, 'Dylan Dog');
});

test('la wishlist non conta in libreria', () => {
  const db = emptyDb();
  db.series.push(normalizeSeries({ title: 'Voglio', wishlist: true }));
  assert.equal(globalStats(db).series, 0);
  assert.equal(globalStats(db).wishlist, 1);
  assert.equal(filterSeries(db.series, { settings }).length, 0);
  assert.equal(filterSeries(db.series, { filter: 'wishlist', settings }).length, 1);
});

test('titolo serie ripulito dal numero di volume', () => {
  assert.equal(cleanSeriesTitle('One Piece. Vol. 12'), 'One Piece');
  assert.equal(cleanSeriesTitle('Naruto vol. 3'), 'Naruto');
  assert.equal(cleanSeriesTitle('Dylan Dog n. 45'), 'Dylan Dog');
  assert.equal(cleanSeriesTitle('Batman #12'), 'Batman');
  assert.equal(cleanSeriesTitle('Berserk 7'), 'Berserk');
  assert.equal(cleanSeriesTitle('Monster'), 'Monster');
});

test('mapper AniList e Google Books', () => {
  const m = mapAniList({
    id: 1, title: { english: 'Berserk', romaji: 'Berserk', native: 'ベルセルク' }, volumes: 42, status: 'HIATUS',
    genres: ['Action'], startDate: { year: 1989 }, coverImage: { extraLarge: 'https://x/y.jpg', color: '#a12' },
    description: 'Guts<br>is <i>angry</i>', staff: { edges: [{ role: 'Story & Art', node: { name: { full: 'Kentaro Miura' } } }] },
  });
  assert.equal(m.title, 'Berserk');
  assert.equal(m.originalTitle, 'ベルセルク');
  assert.equal(m.authors, 'Kentaro Miura');
  assert.equal(m.pubStatus, 'hiatus');
  assert.equal(m.totalVolumes, 42);
  assert.equal(m.description, 'Guts\nis angry');

  const items = [
    { id: 'a', volumeInfo: { title: 'One Piece. Vol. 1', authors: ['Eiichiro Oda'], publisher: 'Star Comics', imageLinks: { thumbnail: 'http://books.google.com/x&edge=curl' } } },
    { id: 'b', volumeInfo: { title: 'One Piece. Vol. 2', authors: ['Eiichiro Oda'] } },
  ].map(i => mapGoogleBooks(i, 'manga'));
  const d = dedupeResults(items);
  assert.equal(d.length, 1);
  assert.equal(d[0].hits, 2);
  assert.equal(d[0].coverUrl, 'https://books.google.com/x');
});

test('export CSV', () => {
  const db = { ...emptyDb(), series: demoSeries() };
  const csv = toCsv(db);
  assert.ok(csv.startsWith('﻿Categoria;Titolo'));
  assert.equal(csv.split('\r\n').length, 11);
  assert.ok(csv.includes('Dylan Dog'));
});

test('lastMonths', () => {
  assert.deepEqual(lastMonths(3, new Date(2026, 0, 15)), ['2025-11', '2025-12', '2026-01']);
});

import { extractVolumeNumber, titleSimilarity, matchSeries } from '../app/js/core/model.js';

test('numero del volume dal titolo', () => {
  assert.equal(extractVolumeNumber('One Piece. Vol. 12'), 12);
  assert.equal(extractVolumeNumber('Dylan Dog n. 401'), 401);
  assert.equal(extractVolumeNumber('Batman #45'), 45);
  assert.equal(extractVolumeNumber('Berserk 7'), 7);
  assert.equal(extractVolumeNumber('Berserk Collection Serie Nera vol.3'), 3);
  assert.equal(extractVolumeNumber('Monster'), null);
});

test('somiglianza titoli e abbinamento serie', () => {
  assert.equal(titleSimilarity('L\'Attacco dei Giganti', "l'attacco dei giganti"), 1);
  assert.ok(titleSimilarity('One Piece New Edition', 'One Piece') >= 0.8);
  assert.ok(titleSimilarity('Naruto', 'Boruto') < 0.5);
  const list = [
    normalizeSeries({ title: 'One Piece', category: 'manga' }),
    normalizeSeries({ title: 'Berserk', category: 'manga', edition: 'Collection Serie Nera' }),
    normalizeSeries({ title: 'Berserk', category: 'manga', edition: 'Deluxe' }),
    normalizeSeries({ title: 'Dylan Dog', category: 'fumetti' }),
  ];
  assert.equal(matchSeries(list, { title: 'ONE PIECE', category: 'manga' }).series.title, 'One Piece');
  assert.equal(matchSeries(list, { title: 'Berserk', category: 'manga', edition: 'Deluxe' }).series.edition, 'Deluxe');
  assert.equal(matchSeries(list, { title: 'Dylan Dog', category: 'fumetti' }).series.title, 'Dylan Dog');
  assert.equal(matchSeries(list, { title: 'Chainsaw Man', category: 'manga' }), null);
});

test('le copertine dei volumi sopravvivono al salvataggio e spariscono se il volume si toglie', () => {
  const s = normalizeSeries({ title: 'X', volumes: { 3: { owned: true, cover: 'local:x_v3-a.jpg' } } });
  assert.equal(s.volumes[3].cover, 'local:x_v3-a.jpg');
  setVolumes(s, [3], { owned: false });
  assert.equal(s.volumes[3], undefined);
});
