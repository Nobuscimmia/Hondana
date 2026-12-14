// Importazione di una tabella (CSV o Excel) nella libreria. Logica pura, testabile.
import { normalizeSeries, parseRanges, setVolumes, READING, PUB_STATUS, CATEGORIES, normTitle } from './model.js';

// Campi in cui si può mappare una colonna.
export const FIELDS = {
  '': '— ignora —',
  title: 'Titolo della serie',
  category: 'Tipo (manga / comics / fumetti / libri)',
  ownedRanges: 'Numeri posseduti (es. 1-12, 15)',
  ownedCount: 'Quanti ne possiedi (da 1 a N)',
  readRanges: 'Numeri letti (es. 1-5)',
  readCount: 'Quanti ne hai letti (da 1 a N)',
  totalVolumes: 'Numeri usciti',
  publisher: 'Editore',
  authors: 'Autori',
  edition: 'Edizione',
  originalTitle: 'Titolo originale',
  price: 'Prezzo di copertina',
  readingStatus: 'Stato di lettura',
  pubStatus: 'Stato di pubblicazione',
  rating: 'Voto',
  favorite: 'Preferita',
  notes: 'Note',
};

// Parole con cui di solito si chiamano le colonne (in italiano e inglese).
const SYNONYMS = {
  title: ['titolo', 'title', 'serie', 'series', 'nome', 'opera', 'fumetto', 'manga'],
  category: ['categoria', 'tipo', 'type', 'category', 'tipologia'],
  ownedRanges: ['numeri posseduti', 'volumi posseduti', 'numeri', 'volumi', 'volumes', 'issues', 'owned volumes', 'possiedo', 'ho'],
  ownedCount: ['posseduti', 'quantita', 'quanti', 'n posseduti', 'owned', 'count', 'copie'],
  readRanges: ['numeri letti', 'volumi letti'],
  readCount: ['letti', 'read'],
  totalVolumes: ['usciti', 'totale', 'volumi usciti', 'numeri usciti', 'total', 'tot'],
  publisher: ['editore', 'publisher', 'casa editrice', 'edizioni'],
  authors: ['autore', 'autori', 'author', 'authors', 'disegnatore', 'sceneggiatore'],
  edition: ['edizione', 'edition', 'variante', 'versione'],
  originalTitle: ['titolo originale', 'original title'],
  price: ['prezzo', 'price', 'costo', 'prezzo di copertina', 'prezzo copertina'],
  readingStatus: ['stato lettura', 'stato di lettura', 'lettura', 'reading status'],
  pubStatus: ['stato pubblicazione', 'stato di pubblicazione', 'pubblicazione', 'status'],
  rating: ['voto', 'rating', 'stelle', 'valutazione'],
  favorite: ['preferito', 'preferita', 'favorite', 'preferiti'],
  notes: ['note', 'notes', 'commenti', 'commento'],
};

const clean = s => normTitle(s);

// Per ogni intestazione propone il campo più probabile (ogni campo usato una volta sola).
export function detectMapping(headers) {
  const used = new Set();
  const scored = [];
  headers.forEach((h, i) => {
    const n = clean(h);
    for (const [field, words] of Object.entries(SYNONYMS)) {
      for (const w of words) {
        const cw = clean(w);
        let score = 0;
        if (n === cw) score = 3;
        else if (cw.length > 3 && (n.startsWith(cw + ' ') || n.endsWith(' ' + cw))) score = 1;
        if (score) scored.push({ i, field, score: score + cw.length / 100 });
      }
    }
  });
  scored.sort((a, b) => b.score - a.score);
  const map = headers.map(() => '');
  for (const { i, field } of scored) {
    if (map[i] || used.has(field)) continue;
    map[i] = field;
    used.add(field);
  }
  return map;
}

// CSV con separatore , o ; (scelto da solo), virgolette, a capo dentro le celle, BOM.
export function parseCsv(text) {
  text = String(text || '').replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim()));
}

const num = v => {
  const s = String(v ?? '').replace(/[€$£\s]/g, '');
  if (!s) return null;
  const n = Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};
const yes = v => /^(s[iì]|yes|y|x|true|vero|1|★)$/i.test(String(v ?? '').trim());

export function guessCategoryText(v, fallback) {
  const t = clean(v);
  if (!t) return fallback;
  if (/manga|manhwa|manhua|giappon/.test(t)) return 'manga';
  if (/comic|usa|marvel|dc|americ|supereroi/.test(t)) return 'comics';
  if (/fumett|bonelli|disney|graphic/.test(t)) return 'fumetti';
  if (/libr|romanz|narrativ|saggi|novel|book|poesi|letteratur/.test(t)) return 'libri';
  if (/ital|europ/.test(t)) return 'fumetti';
  return fallback;
}

const reverse = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [clean(v), k]));
const READING_BY_LABEL = reverse(READING);
const PUB_BY_LABEL = reverse(PUB_STATUS);

// Righe -> serie. mapping[i] = campo della colonna i. Restituisce { series: [...], skipped }.
export function rowsToSeries(rows, mapping, { category = 'manga' } = {}) {
  const out = [];
  let skipped = 0;
  for (const r of rows) {
    const get = f => { const i = mapping.indexOf(f); return i >= 0 ? String(r[i] ?? '').trim() : ''; };
    const title = get('title');
    if (!title) { skipped++; continue; }
    const s = normalizeSeries({
      title,
      category: guessCategoryText(get('category'), category),
      publisher: get('publisher'),
      authors: get('authors'),
      edition: get('edition'),
      originalTitle: get('originalTitle'),
      totalVolumes: num(get('totalVolumes')),
      price: num(get('price')),
      notes: get('notes'),
      rating: Math.max(0, Math.min(5, Math.round(num(get('rating')) || 0))),
      favorite: yes(get('favorite')),
      readingStatus: READING_BY_LABEL[clean(get('readingStatus'))] || undefined,
      pubStatus: PUB_BY_LABEL[clean(get('pubStatus'))] || undefined,
    });
    const range = (txt, count) => {
      if (txt) return parseRanges(txt);
      const n = num(count);
      return n && n > 0 ? Array.from({ length: Math.min(5000, Math.round(n)) }, (_, k) => k + 1) : [];
    };
    const owned = range(get('ownedRanges'), get('ownedCount'));
    const read = range(get('readRanges'), get('readCount'));
    if (owned.length) setVolumes(s, owned, { owned: true });
    if (read.length) {
      setVolumes(s, read, { read: true });
      for (const n of read) delete s.volumes[n].readDate;   // data di lettura sconosciuta
    }
    out.push(s);
  }
  return { series: out, skipped };
}

// Unisce le serie importate alla libreria: stessa serie (titolo + tipo + edizione) = aggiunge i numeri.
export function mergeImported(library, imported) {
  const key = s => `${s.category}|${clean(s.title)}|${clean(s.edition)}`;
  const byKey = new Map(library.map(s => [key(s), s]));
  let added = 0, merged = 0;
  for (const s of imported) {
    let cur = byKey.get(key(s));
    // Senza edizione nella tabella: se in libreria c'è una sola serie con quel titolo, è quella.
    if (!cur && !clean(s.edition)) {
      const same = library.filter(x => x.category === s.category && clean(x.title) === clean(s.title));
      if (same.length === 1) cur = same[0];
    }
    if (!cur) { library.unshift(s); byKey.set(key(s), s); added++; continue; }
    for (const [n, v] of Object.entries(s.volumes)) cur.volumes[n] = { ...v, ...(cur.volumes[n] || {}) };
    for (const k of ['publisher', 'authors', 'originalTitle', 'notes']) if (!cur[k] && s[k]) cur[k] = s[k];
    if (!cur.totalVolumes && s.totalVolumes) cur.totalVolumes = s.totalVolumes;
    if (cur.price == null && s.price != null) cur.price = s.price;
    cur.updatedAt = new Date().toISOString();
    merged++;
  }
  return { added, merged };
}

export { CATEGORIES };
