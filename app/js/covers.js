// Cerca online la copertina di un singolo volume/albo, da più fonti in parallelo.
import { getJson } from './platform.js';
import { titleSimilarity, extractVolumeNumber, cleanSeriesTitle } from './core/model.js';

const LOCALE_SCORE = { it: 0.97, en: 0.86, ja: 0.88 };

async function mangadex(title, n, alt) {
  const base = 'https://api.mangadex.org';
  const rating = '&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica';
  const found = [];
  for (const q of [title, alt].filter(Boolean)) {
    const res = await getJson(`${base}/manga?title=${encodeURIComponent(q)}&limit=8&order[relevance]=desc${rating}`);
    for (const m of res.data || []) {
      const names = [...Object.values(m.attributes.title || {}), ...(m.attributes.altTitles || []).flatMap(o => Object.values(o))];
      const sim = Math.max(...names.map(x => Math.max(titleSimilarity(x, title), alt ? titleSimilarity(x, alt) : 0)));
      found.push({ id: m.id, sim });
    }
    if (found.some(f => f.sim >= 0.95)) break;
  }
  const best = found.sort((a, b) => b.sim - a.sim)[0];
  if (!best || best.sim < 0.75) return [];
  const covers = [];
  for (let offset = 0; offset < 500; offset += 100) {
    const res = await getJson(`${base}/cover?manga[]=${best.id}&limit=100&offset=${offset}&order[volume]=asc`);
    covers.push(...(res.data || []).filter(c => c.attributes.volume === String(n)));
    if (offset + 100 >= (res.total || 0)) break;
    const last = res.data?.[res.data.length - 1]?.attributes.volume;
    if (last && parseFloat(last) > n) break;
  }
  return covers
    .map(c => ({
      url: `https://uploads.mangadex.org/covers/${best.id}/${c.attributes.fileName}.512.jpg`,
      full: `https://uploads.mangadex.org/covers/${best.id}/${c.attributes.fileName}`,
      source: 'MangaDex',
      label: { it: 'Edizione italiana', ja: 'Edizione giapponese', en: 'Edizione inglese' }[c.attributes.locale] || `Edizione ${c.attributes.locale}`,
      score: (LOCALE_SCORE[c.attributes.locale] || 0.8) * best.sim,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}

function sameVolume(volTitle, title, n) {
  return extractVolumeNumber(volTitle) === n && titleSimilarity(cleanSeriesTitle(volTitle), title) >= 0.6;
}

async function google(title, n, category, key, publisher) {
  const lang = category === 'comics' ? '' : '&langRestrict=it';
  const k = key ? `&key=${encodeURIComponent(key)}` : '';
  const res = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(`${title} ${n}`)}&maxResults=30&printType=books${lang}${k}`);
  return (res.items || []).flatMap(it => {
    const v = it.volumeInfo || {};
    const full = [v.title, v.subtitle].filter(Boolean).join(' ');
    const img = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail;
    if (!img || !(sameVolume(v.title, title, n) || sameVolume(full, title, n))) return [];
    const samePub = publisher && v.publisher && titleSimilarity(v.publisher, publisher) > 0.5;
    return [{
      url: img.replace(/^http:/, 'https:').replace('&edge=curl', '').replace('zoom=1', 'zoom=0') + '&fife=w800',
      source: 'Google Books',
      label: [v.publisher, v.publishedDate?.slice(0, 4)].filter(Boolean).join(' · ') || 'Google Books',
      score: samePub ? 0.95 : 0.88,
    }];
  }).slice(0, 4);
}

async function openlib(title, n) {
  const res = await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(`${title} ${n}`)}&limit=30&fields=title,cover_i,publisher,first_publish_year`);
  return (res.docs || [])
    .filter(d => d.cover_i && sameVolume(d.title, title, n))
    .map(d => ({
      url: `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`,
      source: 'OpenLibrary',
      label: [(d.publisher || [])[0], d.first_publish_year].filter(Boolean).join(' · ') || 'OpenLibrary',
      score: 0.8,
    }))
    .slice(0, 3);
}

async function comicvine(title, n, key) {
  const base = 'https://comicvine.gamespot.com/api';
  const res = await getJson(`${base}/search/?api_key=${encodeURIComponent(key)}&format=json&resources=volume&limit=10&field_list=id,name,count_of_issues,publisher&query=${encodeURIComponent(title)}`);
  const vols = (res.results || [])
    .map(v => ({ ...v, sim: titleSimilarity(v.name, title) }))
    .filter(v => v.sim >= 0.75 && (!v.count_of_issues || v.count_of_issues >= n))
    .sort((a, b) => b.sim - a.sim || (b.count_of_issues || 0) - (a.count_of_issues || 0))
    .slice(0, 3);
  const out = [];
  for (const v of vols) {
    const iss = await getJson(`${base}/issues/?api_key=${encodeURIComponent(key)}&format=json&limit=3&field_list=image,issue_number,cover_date&filter=volume:${v.id},issue_number:${n}`);
    for (const i of iss.results || []) {
      const url = i.image?.original_url || i.image?.medium_url;
      if (url) out.push({ url, source: 'Comic Vine', label: [v.publisher?.name, i.cover_date?.slice(0, 4)].filter(Boolean).join(' · ') || v.name, score: 0.92 * v.sim });
    }
  }
  return out;
}

// Restituisce [{url, source, label, score}] ordinati dal più probabile.
export async function findVolumeCovers({ title, n, category, originalTitle = '', publisher = '', googleKey = '', comicVineKey = '' }) {
  if (!title || !n) return { candidates: [], errors: [] };
  const jobs = [
    ['Google Books', google(title, n, category, googleKey, publisher)],
    ['OpenLibrary', openlib(title, n)],
  ];
  if (category === 'manga') jobs.unshift(['MangaDex', mangadex(title, n, originalTitle.split(' · ')[0])]);
  if (comicVineKey && category !== 'manga') jobs.unshift(['Comic Vine', comicvine(title, n, comicVineKey)]);
  const settled = await Promise.allSettled(jobs.map(j => j[1]));
  const candidates = [];
  const errors = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') candidates.push(...r.value);
    else errors.push(`${jobs[i][0]}: ${r.reason?.message || 'errore'}`);
  });
  const seen = new Set();
  return {
    candidates: candidates.sort((a, b) => b.score - a.score).filter(c => !seen.has(c.url) && seen.add(c.url)),
    errors,
  };
}
