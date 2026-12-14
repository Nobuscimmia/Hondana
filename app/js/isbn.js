// Dati di un volume a partire dall'ISBN.
// Fonti in ordine: Google Books (serve una chiave gratuita: senza, Google blocca tutti), OpenLibrary
// (due indici diversi) e, se nessuno lo conosce, il motore di ricerca DuckDuckGo (titoli delle librerie online).
import { getJson, getText } from './platform.js';
import { cleanSeriesTitle, extractVolumeNumber, PUBLISHERS, titleSimilarity, stripHtml } from './core/model.js';

// Indovina il tipo dall'editore (Star Comics -> manga, Bonelli -> fumetti, Marvel -> comics, Adelphi -> libri…).
// Alcuni editori fanno sia fumetti sia libri (Mondadori, Feltrinelli, Rizzoli): lì decidono le categorie del libro.
export function guessCategory(publisher, categories = []) {
  const cats = categories.join(' ').toLowerCase();
  if (/manga/.test(cats)) return 'manga';
  const comicsCat = /comic|graphic|fumett/.test(cats);
  const bookCat = !comicsCat && /fiction|novel|literar|biograph|histor|poetry|essay|philosoph|science|cooking|travel|self-help|religion|business|psycholog|politic|romanz|narrativ|saggi|letteratura/.test(cats);
  // per ogni tipo, il nome di editore più lungo che corrisponde ("Rizzoli Lizard" batte "Rizzoli")
  const pub = String(publisher || '').toLowerCase();
  const hits = !pub ? [] : Object.entries(PUBLISHERS).map(([cat, list]) => {
    const len = Math.max(0, ...list.filter(p => titleSimilarity(p, publisher) >= 0.6 || pub.includes(p.toLowerCase())).map(p => p.length));
    return { cat, len };
  }).filter(h => h.len > 0);
  if (hits.length === 1) return hits[0].cat;
  if (hits.length > 1) {
    if (bookCat && hits.some(h => h.cat === 'libri')) return 'libri';
    const comics = hits.filter(h => h.cat !== 'libri');
    if (comicsCat && comics.length) return comics[0].cat;
    const best = Math.max(...hits.map(h => h.len));
    const top = hits.filter(h => h.len === best);
    // a pari merito (Mondadori, Feltrinelli…) senza altri indizi è più probabile un libro
    return top.some(h => h.cat === 'libri') && !comicsCat ? 'libri' : top[0].cat;
  }
  if (comicsCat) return 'comics';
  if (bookCat) return 'libri';
  return '';
}

function fromTitle(full) {
  return { series_title: cleanSeriesTitle(full), volume_number: extractVolumeNumber(full) };
}

async function google(isbn, key) {
  const k = key ? `&key=${encodeURIComponent(key)}` : '';
  const res = await getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}${k}`);
  const v = res.items?.[0]?.volumeInfo;
  if (!v) return null;
  const full = [v.title, v.subtitle].filter(Boolean).join(' ');
  const img = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || '';
  return {
    ...fromTitle(full),
    fullTitle: full,
    publisher: v.publisher || '',
    authors: (v.authors || []).join(', '),
    language: v.language === 'it' ? 'Italiano' : v.language === 'en' ? 'Inglese' : '',
    description: stripHtml(v.description || '').slice(0, 1200),
    category: guessCategory(v.publisher, v.categories || []),
    coverUrl: img ? img.replace(/^http:/, 'https:').replace('&edge=curl', '').replace('zoom=1', 'zoom=0') + '&fife=w800' : '',
    source: 'Google Books',
  };
}

async function openlib(isbn) {
  const res = await getJson(`https://openlibrary.org/search.json?isbn=${isbn}&fields=title,subtitle,author_name,publisher,cover_i,language&limit=1`);
  let d = res.docs?.[0];
  if (!d) {
    // secondo indice: la scheda dell'edizione
    const ed = await getJson(`https://openlibrary.org/isbn/${isbn}.json`).catch(() => null);
    if (!ed?.title) return null;
    d = { title: ed.title, subtitle: ed.subtitle, publisher: ed.publishers, cover_i: ed.covers?.[0] };
  }
  const full = [d.title, d.subtitle].filter(Boolean).join(' ');
  const publisher = (d.publisher || [])[0] || '';
  return {
    ...fromTitle(full),
    fullTitle: full,
    publisher,
    authors: (d.author_name || []).slice(0, 3).join(', '),
    language: (d.language || []).includes('ita') ? 'Italiano' : '',
    category: guessCategory(publisher),
    coverUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '',
    source: 'OpenLibrary',
  };
}

const decodeEntities = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');

// Dal titolo di un risultato ("One Piece. Vol. 100 - Eiichiro Oda - Libro - Star Comics | IBS") ai dati utili.
export function parseSearchTitle(raw) {
  const t = decodeEntities(raw).replace(/\s*[|–]\s*(IBS|Amazon|Feltrinelli|Mondadori Store|Libraccio|LaFeltrinelli|Hoepli|eBay|Star Comics|Panini|Bonelli).*$/i, '').trim();
  const parts = t.split(/\s+-\s+/).map(x => x.trim()).filter(Boolean);
  const full = (parts[0] || t).replace(/^Amazon\.it:\s*/i, '').replace(/\s*:\s*(Libro|Libri|Fumetti).*$/i, '').trim();
  const allPubs = Object.values(PUBLISHERS).flat();
  const publisher = allPubs.find(p => t.toLowerCase().includes(p.toLowerCase())) || '';
  return { ...fromTitle(full), fullTitle: full, publisher, category: guessCategory(publisher) };
}

export async function searchEngine(isbn) {
  const html = await getText(`https://html.duckduckgo.com/html/?q=${isbn}`);
  // Ogni risultato: titolo + indirizzo + estratto. Lo accetto solo se il codice compare davvero
  // nell'indirizzo o nell'estratto (altrimenti il motore di ricerca può proporre libri a caso).
  const chunks = html.split('class="result__a"').slice(1);
  for (const chunk of chunks) {
    const title = (chunk.match(/^[^>]*>([\s\S]*?)<\/a>/)?.[1] || '').replace(/<[^>]+>/g, '').trim();
    const body = decodeEntities(chunk.slice(0, 3000)).replace(/<[^>]+>/g, ' ').replace(/[-\s]/g, '');
    if (!title || title.length < 5 || /isbn|codice|ean\b|barcode/i.test(title)) continue;
    if (!body.includes(isbn) && !body.includes(isbn.slice(3, 12))) continue;
    return { ...parseSearchTitle(title), source: 'ricerca web' };
  }
  return null;
}

// Restituisce i dati trovati (unendo le fonti) oppure null; `errors` dice cosa non ha funzionato.
export async function lookupIsbn(isbn, { googleKey = '' } = {}) {
  const errors = [];
  const [g, o] = await Promise.allSettled([google(isbn, googleKey), openlib(isbn)]);
  if (g.status === 'rejected') errors.push(/429|troppe/i.test(g.reason?.message || '') && !googleKey ? 'google-quota' : 'google');
  let a = g.status === 'fulfilled' ? g.value : null;
  let b = o.status === 'fulfilled' ? o.value : null;
  if (!a && !b) {
    const w = await searchEngine(isbn).catch(() => null);
    if (w) a = w;
  }
  if (!a && !b) return { found: null, errors };
  const best = a || b;
  const other = a ? b : null;
  return {
    errors,
    found: {
      ...best,
      volume_number: best.volume_number ?? other?.volume_number ?? null,
      publisher: best.publisher || other?.publisher || '',
      authors: best.authors || other?.authors || '',
      category: best.category || other?.category || '',
      covers: [a?.coverUrl && { url: a.coverUrl, source: a.source }, b?.coverUrl && { url: b.coverUrl, source: 'OpenLibrary' }].filter(Boolean),
    },
  };
}
