// Ricerca online gratuita, senza chiavi: AniList, Google Books, OpenLibrary, Wikipedia.
import { mapAniList, mapGoogleBooks, mapOpenLibrary, mapWikipedia, dedupeResults } from './core/model.js';

export const SOURCES = {
  anilist:    { label: 'AniList',      hint: 'Database manga, manhwa e light novel' },
  google:     { label: 'Google Books', hint: 'Edizioni italiane e internazionali, anche per ISBN' },
  wiki_it:    { label: 'Wikipedia IT', hint: 'Testate italiane (Bonelli, Disney, Diabolik…)' },
  wiki_en:    { label: 'Wikipedia EN', hint: 'Serie e personaggi americani' },
  openlib:    { label: 'OpenLibrary',  hint: 'Catalogo libri aperto' },
};

export const SOURCES_BY_CAT = {
  manga:   ['anilist', 'google', 'openlib'],
  comics:  ['google', 'wiki_en', 'openlib'],
  fumetti: ['wiki_it', 'google', 'openlib'],
  libri:   ['google', 'openlib', 'wiki_it'],
};

let googleKey = '';
export function setGoogleKey(k) { googleKey = String(k || '').trim(); }

async function getJson(url, opts = {}, ms = 10000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (res.status === 429) throw new Error('Troppe ricerche: riprova tra un minuto');
    if (!res.ok) throw new Error('Errore ' + res.status);
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('La ricerca ci sta mettendo troppo');
    if (e instanceof TypeError) throw new Error('Nessuna connessione');
    throw e;
  } finally {
    clearTimeout(t);
  }
}

const ANILIST_QUERY = `query($s:String){Page(perPage:24){media(search:$s,type:MANGA,sort:SEARCH_MATCH){
  id title{romaji english native} volumes chapters status format countryOfOrigin startDate{year} genres
  coverImage{extraLarge large color} description(asHtml:false)
  staff(perPage:6){edges{role node{name{full}}}}}}}`;

async function anilist(q) {
  const data = await getJson('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: ANILIST_QUERY, variables: { s: q } }),
  });
  return (data.data?.Page?.media || []).map(mapAniList);
}

async function google(q, cat) {
  const isbn = q.replace(/[-\s]/g, '');
  const query = /^\d{10}(\d{3})?$/.test(isbn) ? `isbn:${isbn}` : q;
  const lang = cat === 'comics' ? '' : '&langRestrict=it';
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=40&printType=books${lang}${googleKey ? `&key=${encodeURIComponent(googleKey)}` : ''}`);
  return dedupeResults((data.items || []).map(it => mapGoogleBooks(it, cat)));
}

async function openlib(q, cat) {
  const data = await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=30&fields=key,title,author_name,publisher,cover_i,first_publish_year`);
  return dedupeResults((data.docs || []).map(d => mapOpenLibrary(d, cat)));
}

async function wiki(q, cat, lang) {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search` +
    `&gsrsearch=${encodeURIComponent(q + (lang === 'it' ? ' fumetto' : ' comic'))}&gsrlimit=16` +
    `&prop=pageimages|extracts|description&exintro=1&explaintext=1&exsentences=3&piprop=thumbnail&pithumbsize=600&pilicense=any`;
  const data = await getJson(url);
  const pages = Object.values(data.query?.pages || {}).sort((a, b) => a.index - b.index);
  return pages.map(p => mapWikipedia(p, cat));
}

export async function search(source, q, cat) {
  q = q.trim();
  if (!q) return [];
  switch (source) {
    case 'anilist': return anilist(q);
    case 'google': return google(q, cat);
    case 'openlib': return openlib(q, cat);
    case 'wiki_it': return wiki(q, cat, 'it');
    case 'wiki_en': return wiki(q, cat, 'en');
    default: return [];
  }
}
