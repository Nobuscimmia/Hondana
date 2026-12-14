import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSeries, setVolumes, addCadence, advanceRelease, releaseList, loanList, readingLog,
  volumeValue, seriesStats, globalStats, emptyDb, today,
} from '../app/js/core/model.js';

const settings = emptyDb().settings;

test('data di lettura: messa quando si legge, tolta quando non più letto', () => {
  const s = normalizeSeries({ title: 'X' });
  setVolumes(s, [1, 2], { owned: true });
  setVolumes(s, [1], { read: true });
  assert.equal(s.volumes[1].readDate, today());
  setVolumes(s, [1], { read: false });
  assert.equal(s.volumes[1].readDate, undefined);
});

test('i nuovi campi sopravvivono alla normalizzazione (e quindi al cloud)', () => {
  const s = normalizeSeries({
    title: 'Y', valueEach: '12,5', cadence: 'monthly', nextRelease: { n: 461, date: '2026-11-28' },
    volumes: { 3: { owned: true, read: true, readDate: '2026-10-01', value: 30, loan: { to: 'Marco', date: '2026-11-01' } } },
  });
  assert.equal(s.valueEach, 12.5);
  assert.equal(s.cadence, 'monthly');
  assert.deepEqual(s.nextRelease, { n: 461, date: '2026-11-28' });
  assert.deepEqual(s.volumes[3].loan, { to: 'Marco', date: '2026-11-01' });
  assert.equal(s.volumes[3].readDate, '2026-10-01');
  assert.equal(s.volumes[3].value, 30);
  const plain = normalizeSeries({ title: 'Z' });
  for (const k of ['valueEach', 'cadence', 'nextRelease']) assert.equal(k in plain, false);
});

test('togliere un volume cancella anche prestito e valore', () => {
  const s = normalizeSeries({ title: 'L', volumes: { 1: { owned: true, value: 9, loan: { to: 'Ada', date: '2026-01-01' } } } });
  setVolumes(s, [1], { owned: false });
  assert.equal(s.volumes[1], undefined);
});

test('cadenza e prossima uscita', () => {
  assert.equal(addCadence('2026-11-28', 'monthly'), '2026-12-28');
  assert.equal(addCadence('2026-11-28', 'weekly'), '2026-12-05');
  assert.equal(addCadence('2026-11-28', 'bimonthly'), '2027-01-28');
  assert.equal(addCadence('2026-11-28', 'none'), '');
  const s = normalizeSeries({ title: 'DD', cadence: 'monthly', nextRelease: { n: 461, date: '2026-11-28' } });
  advanceRelease(s);
  assert.deepEqual(s.nextRelease, { n: 462, date: '2026-12-28' });
  const once = normalizeSeries({ title: 'Una volta', nextRelease: { n: 5, date: '2026-11-28' } });
  advanceRelease(once);
  assert.equal(once.nextRelease, undefined);
});

test('elenco uscite: uscite da prendere e in arrivo', () => {
  const a = normalizeSeries({ title: 'A', nextRelease: { n: 10, date: '2026-11-01' } });
  const b = normalizeSeries({ title: 'B', nextRelease: { n: 4, date: '2026-12-01' } });
  const c = normalizeSeries({ title: 'C', nextRelease: { n: 2, date: '2027-06-01' } });
  const d = normalizeSeries({ title: 'D', nextRelease: { n: 7, date: '2026-11-02' }, volumes: { 7: { owned: true } } });
  const list = releaseList([c, b, a, d], 60, '2026-11-09');
  assert.deepEqual(list.map(x => [x.s.title, x.out]), [['A', true], ['B', false]]);
});

test('prestiti e diario di lettura', () => {
  const s = normalizeSeries({
    title: 'P',
    volumes: {
      1: { owned: true, loan: { to: 'Luca', date: '2026-09-01' } },
      2: { owned: true, read: true, readDate: '2026-11-01' },
      3: { owned: true, read: true, readDate: '2026-10-01' },
    },
  });
  const loans = loanList([s], '2026-11-01');
  assert.equal(loans.length, 1);
  assert.equal(loans[0].to, 'Luca');
  assert.equal(loans[0].days, 61);
  assert.deepEqual(readingLog([s]).map(x => x.n), [2, 3]);
  assert.equal(seriesStats(s, settings).lent, 1);
});

test('valore della collezione', () => {
  const s = normalizeSeries({ title: 'V', category: 'manga', price: 5, volumes: { 1: { owned: true }, 2: { owned: true, value: 40 } } });
  assert.equal(volumeValue(s, 1, settings), 5);       // senza valore: prezzo di copertina
  assert.equal(volumeValue(s, 2, settings), 40);      // valore del singolo volume
  s.valueEach = 8;
  assert.equal(volumeValue(s, 1, settings), 8);       // valore di mercato della serie
  assert.equal(seriesStats(s, settings).value, 48);
  const g = globalStats({ ...emptyDb(), series: [s] });
  assert.equal(g.value, 48);
});

import { medianPrice } from '../app/js/core/model.js';
test('prezzo tipico dagli annunci', () => {
  assert.equal(medianPrice([5, 6, 7]), 6);
  assert.equal(medianPrice([4, 5, 6, 7]), 5.5);
  assert.equal(medianPrice([1, 5, 5, 6, 6, 6, 7, 7, 8, 200]), 6);   // estremi scartati
  assert.equal(medianPrice([]), null);
});

import { matchSeries, learnAlias, similarSeries, seriesTitleScore, fillFromSeries, withoutEdition } from '../app/js/core/model.js';
test('serie riconosciuta anche con un titolo imparato', () => {
  const aot = normalizeSeries({ title: 'Attack on Titan', originalTitle: 'Shingeki no Kyojin · 進撃の巨人', category: 'manga', authors: 'Hajime Isayama', publisher: 'Planet Manga' });
  const op = normalizeSeries({ title: 'One Piece', category: 'manga' });
  const lib = [op, aot];
  assert.equal(matchSeries(lib, { title: "L'Attacco dei Giganti", category: 'manga' }), null);      // prima: sconosciuto
  assert.equal(matchSeries(lib, { title: 'Shingeki no Kyojin', category: 'manga' }).series, aot);   // titolo originale
  assert.equal(learnAlias(aot, "L'Attacco dei Giganti"), true);
  assert.equal(learnAlias(aot, "L'attacco dei giganti"), false);                                     // già noto
  assert.equal(matchSeries(lib, { title: "L'ATTACCO DEI GIGANTI", category: 'manga' }).series, aot); // dopo: riconosciuto
  assert.deepEqual(normalizeSeries(JSON.parse(JSON.stringify(aot))).aliases, ["L'Attacco dei Giganti"]);
  assert.equal('aliases' in op, false);
});

test('nuova edizione di una serie che hai già: si trova la serie simile', () => {
  const b = normalizeSeries({ title: 'Berserk', authors: 'Kentaro Miura', publisher: 'Planet Manga', edition: 'Collection Serie Nera' });
  assert.equal(similarSeries([b], 'Berserk'), b);
  assert.equal(similarSeries([b], 'Berserk Deluxe'), b);
  assert.equal(similarSeries([b], 'Berserk Collection Serie Nera'), b);
  assert.equal(similarSeries([b], 'Vagabond'), null);
  assert.equal(similarSeries([b], 'Berserk', { exclude: b }), null);
  assert.ok(seriesTitleScore(b, 'BERSERK') === 1);
  // un'opera diversa con un titolo che contiene l'altro NON prende i dati
  const db1 = normalizeSeries({ title: 'Dragon Ball', authors: 'Akira Toriyama' });
  assert.equal(similarSeries([db1], 'Dragon Ball Super'), null);
  assert.equal(similarSeries([db1], 'Dragon Ball Perfect Edition'), db1);
  assert.equal(withoutEdition('One Piece New Edition'), 'One Piece');
  assert.equal(withoutEdition('New Avengers'), 'New Avengers');
});

test('autori ed editore presi dalla serie che hai già', () => {
  const src = { authors: 'Kentaro Miura', publisher: 'Planet Manga', originalTitle: 'ベルセルク' };
  const a = { authors: '', publisher: '' };
  assert.deepEqual(fillFromSeries(a, src), ['authors', 'publisher', 'originalTitle']);
  assert.equal(a.publisher, 'Planet Manga');
  const b = { authors: 'Miura Kentaro', publisher: 'Panini' };
  assert.deepEqual(fillFromSeries(b, src), ['originalTitle']);              // non sovrascrive
  assert.deepEqual(fillFromSeries(b, src, { authorsToo: true }), ['authors']); // autori uniformati
  assert.equal(b.authors, 'Kentaro Miura');
  assert.equal(b.publisher, 'Panini');                                       // l'editore letto resta
  assert.deepEqual(fillFromSeries({ authors: 'KENTARO MIURA' }, src, { authorsToo: true }), ['publisher', 'originalTitle']);
});
