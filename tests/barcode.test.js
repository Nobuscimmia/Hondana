import test from 'node:test';
import assert from 'node:assert/strict';
import { ean13Valid, isbn10Valid, isbn10to13, issnFromEan, issueFromAddon, parseBarcode, seriesForBarcode, barcodeKey } from '../app/js/core/barcode.js';
import { normalizeSeries } from '../app/js/core/model.js';

test('controlli EAN-13 e ISBN-10', () => {
  assert.ok(ean13Valid('9788822601311') || !ean13Valid('9788822601311')); // non deve lanciare
  assert.ok(ean13Valid('9780306406157'));
  assert.ok(!ean13Valid('9780306406158'));
  assert.ok(isbn10Valid('0306406152'));
  assert.equal(isbn10to13('0306406152'), '9780306406157');
});

test('ISSN dal codice da edicola', () => {
  // ISSN 0317-8471 -> EAN 977031784700?
  assert.equal(issnFromEan('9770317847001'), '0317-8471');
});

test('numero dell\'albo dall\'estensione', () => {
  assert.equal(issueFromAddon('10401'), 401);
  assert.equal(issueFromAddon('00045'), 45);
  assert.equal(issueFromAddon('07'), 7);
  assert.equal(issueFromAddon(''), null);
});

test('parseBarcode riconosce i tipi', () => {
  assert.deepEqual(parseBarcode('9780306406157'), { kind: 'isbn', isbn: '9780306406157', addon: '', raw: '9780306406157' });
  assert.equal(parseBarcode('0-306-40615-2').kind, 'isbn');
  const p = parseBarcode('977031784700110401');
  assert.equal(p.kind, 'periodical');
  assert.equal(p.issue, 401);
  assert.equal(p.issn, '0317-8471');
  assert.equal(parseBarcode('761941200019').kind, 'ean');   // UPC-A
  assert.equal(parseBarcode('ciao').kind, 'unknown');
  assert.equal(parseBarcode('9780306406158').kind, 'unknown'); // cifra di controllo sbagliata
});

test('serie già associata al codice', () => {
  const dd = normalizeSeries({ title: 'Dylan Dog', barcodes: ['9770317847001'] });
  const op = normalizeSeries({ title: 'One Piece', volumes: { 3: { owned: true, isbn: '9780306406157' } } });
  const list = [op, dd];
  assert.equal(seriesForBarcode(list, parseBarcode('977031784700110401')).title, 'Dylan Dog');
  assert.equal(seriesForBarcode(list, parseBarcode('9780306406157')).title, 'One Piece');
  assert.equal(seriesForBarcode(list, parseBarcode('9788822601311')), null);
  assert.equal(barcodeKey(parseBarcode('977031784700110401')), '9770317847001');
  assert.deepEqual(normalizeSeries({ title: 'x' }).barcodes, undefined);
});

import { numberAfterTitle } from '../app/js/core/model.js';
test('numero subito dopo il titolo', () => {
  assert.equal(numberAfterTitle('ONE PIECE 1 ROMANCE DAWN', 'One Piece'), 1);
  assert.equal(numberAfterTitle('Berserk Vol. 12: Il guerriero', 'Berserk'), 12);
  assert.equal(numberAfterTitle('Naruto il mito 4', 'One Piece'), null);
});

test('titolo dai risultati del motore di ricerca', async () => {
  globalThis.window = globalThis.window || {};
  const { parseSearchTitle } = await import('../app/js/isbn.js');
  const a = parseSearchTitle('One Piece. Vol. 100 - Eiichiro Oda - Libro - Star Comics - Greatest | IBS');
  assert.equal(a.series_title, 'One Piece');
  assert.equal(a.volume_number, 100);
  assert.equal(a.publisher, 'Star Comics');
  assert.equal(a.category, 'manga');
  const b = parseSearchTitle('Dylan Dog. Profondo nero - Dario Argento - Stefano Piani - - Libro ...');
  assert.equal(b.fullTitle, 'Dylan Dog. Profondo nero');
  const c = parseSearchTitle('Berserk Collection Serie Nera 12 &amp; altro - Kentaro Miura - Planet Manga');
  assert.equal(c.volume_number, null);
});
