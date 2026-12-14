// Codici a barre dei fumetti (logica pura, testabile).
//
// - ISBN (EAN-13 che inizia con 978/979): volumi in libreria, manga, cartonati.
//   Identifica l'edizione esatta: si cerca su Google Books / OpenLibrary.
// - Codice da edicola (EAN-13 che inizia con 977, derivato dall'ISSN): albi Bonelli, Disney,
//   Diabolik… È lo stesso per tutta la testata; il numero dell'albo sta nell'estensione a
//   2 o 5 cifre stampata accanto. La testata la riconosciamo perché l'utente l'ha già
//   associata una volta a una serie (s.barcodes).

const digits = s => String(s || '').replace(/\D/g, '');

export function ean13Valid(code) {
  const d = digits(code);
  if (d.length !== 13) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += (+d[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === +d[12];
}

export function isbn10Valid(code) {
  const s = String(code || '').replace(/[^0-9Xx]/g, '').toUpperCase();
  if (s.length !== 10) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (s[i] === 'X' ? 10 : +s[i]) * (10 - i);
  return sum % 11 === 0;
}

export function isbn10to13(code) {
  const s = String(code || '').replace(/[^0-9Xx]/g, '').slice(0, 9);
  const body = '978' + s;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += (+body[i]) * (i % 2 ? 3 : 1);
  return body + ((10 - (sum % 10)) % 10);
}

// ISSN di 8 cifre ricavato da un EAN 977 (le cifre 4-10 + cifra di controllo).
export function issnFromEan(ean) {
  const d = digits(ean);
  if (!d.startsWith('977') || d.length < 13) return '';
  const base = d.slice(3, 10);
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += (+base[i]) * (8 - i);
  const c = (11 - (sum % 11)) % 11;
  return `${base.slice(0, 4)}-${base.slice(4)}${c === 10 ? 'X' : c}`;
}

// Estensione a 5 cifre degli albi da edicola: spesso "1" o "0" + numero (es. 10401 -> 401).
// Con 2 cifre è di solito il numero dell'albo modulo 100 o il mese: la teniamo come indizio.
export function issueFromAddon(addon) {
  const a = digits(addon);
  if (a.length === 5) {
    const n = parseInt(a.slice(1), 10);
    return n > 0 ? n : null;
  }
  if (a.length === 2) return parseInt(a, 10) || null;
  return null;
}

// Interpreta quello che ha letto lo scanner: "9788822601311", "977112468500110401", "977... 10401"…
export function parseBarcode(raw) {
  const text = String(raw || '').trim();
  const d = digits(text);
  if (/^[0-9]{9}[0-9Xx]$/.test(text.replace(/[-\s]/g, '')) && isbn10Valid(text)) {
    return { kind: 'isbn', isbn: isbn10to13(text), raw: text };
  }
  if (d.length >= 13) {
    const main = d.slice(0, 13);
    const addon = d.length === 15 || d.length === 18 ? d.slice(13) : '';
    if (ean13Valid(main)) {
      if (main.startsWith('978') || main.startsWith('979')) return { kind: 'isbn', isbn: main, addon, raw: text };
      if (main.startsWith('977')) return { kind: 'periodical', ean: main, issn: issnFromEan(main), addon, issue: issueFromAddon(addon), raw: text };
      return { kind: 'ean', ean: main, addon, raw: text };
    }
  }
  if (d.length === 12) return { kind: 'ean', ean: '0' + d, addon: '', raw: text };   // UPC-A (comics americani)
  return { kind: 'unknown', raw: text };
}

// Chiave con cui ricordiamo una testata: per gli albi da edicola il codice senza l'estensione.
export const barcodeKey = p => p.kind === 'periodical' || p.kind === 'ean' ? p.ean : (p.isbn || '');

// Serie della libreria già associata a questo codice (testata da edicola o ISBN già visto).
export function seriesForBarcode(list, parsed) {
  const key = barcodeKey(parsed);
  if (!key) return null;
  for (const s of list) {
    if ((s.barcodes || []).includes(key)) return s;
    if (parsed.kind === 'isbn' && Object.values(s.volumes || {}).some(v => v.isbn === parsed.isbn || (v.versions || []).some(x => x.isbn === parsed.isbn))) return s;
  }
  return null;
}
