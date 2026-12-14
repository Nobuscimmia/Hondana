// Modello dati e logica pura di Hondana (nessun DOM: testabile con node --test).

export const DB_VERSION = 1;

export const CATEGORIES = {
  manga:   { id: 'manga',   label: 'Manga',            unit: 'Volume', units: 'volumi', short: 'Vol.' },
  comics:  { id: 'comics',  label: 'Comics USA',       unit: 'Albo',   units: 'albi',   short: '#'    },
  fumetti: { id: 'fumetti', label: 'Fumetti italiani', unit: 'Numero', units: 'numeri', short: 'N.'   },
  libri:   { id: 'libri',   label: 'Libri',            unit: 'Volume', units: 'volumi', short: 'Vol.' },
};
export const CAT_IDS = Object.keys(CATEGORIES);

export const READING = {
  reading:   'In lettura',
  plan:      'Da leggere',
  completed: 'Finito',
  paused:    'In pausa',
  dropped:   'Abbandonato',
};

export const PUB_STATUS = {
  ongoing:   'In corso',
  completed: 'Concluso',
  hiatus:    'In pausa',
  cancelled: 'Interrotto',
  upcoming:  'In uscita',
};

export const PUBLISHERS = {
  manga: ['Star Comics', 'Planet Manga', 'J-POP', 'Edizioni BD', 'GOEN', 'Dynit', 'Flashbook', 'Hikari', 'Magic Press', 'Toshokan', 'Shueisha', 'Kodansha', 'Shogakukan', 'Viz Media'],
  comics: ['Panini Comics', 'Marvel', 'DC Comics', 'Image Comics', 'Dark Horse', 'IDW', 'BOOM! Studios', 'Saldapress', 'Panini DC Italia', 'RW Lion', 'Editoriale Cosmo'],
  fumetti: ['Sergio Bonelli Editore', 'Panini Disney', 'Astorina', 'Bao Publishing', 'Tunué', 'Coconino Press', 'Editoriale Cosmo', 'Star Comics', 'Mondadori', 'Feltrinelli Comics', 'Edizioni Npe', 'Rizzoli Lizard'],
  libri: ['Mondadori', 'Einaudi', 'Feltrinelli', 'Adelphi', 'Rizzoli', 'Garzanti', 'Bompiani', 'Salani', 'Newton Compton', 'Sellerio', 'Neri Pozza', 'Fazi', 'Longanesi', 'Sperling & Kupfer', 'Piemme', 'Giunti', 'Laterza', 'Il Mulino', 'Penguin', 'HarperCollins'],
};

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function emptyDb() {
  return {
    version: DB_VERSION,
    series: [],
    settings: {
      theme: 'dark',
      currency: '€',
      defaultPrice: { manga: 5.9, comics: 4.5, fumetti: 4.4, libri: 16 },
      cardSize: 'm',
    },
  };
}

export function migrate(raw) {
  const base = emptyDb();
  if (!raw || typeof raw !== 'object') return base;
  const db = { ...base, ...raw };
  db.settings = { ...base.settings, ...(raw.settings || {}) };
  db.settings.defaultPrice = { ...base.settings.defaultPrice, ...((raw.settings || {}).defaultPrice || {}) };
  db.series = Array.isArray(raw.series) ? raw.series.map(normalizeSeries) : [];
  db.version = DB_VERSION;
  return db;
}

export function normalizeSeries(p = {}) {
  const now = new Date().toISOString();
  const s = {
    id: p.id || uid(),
    category: CATEGORIES[p.category] ? p.category : 'manga',
    title: String(p.title || 'Senza titolo').trim(),
    originalTitle: p.originalTitle || '',
    authors: p.authors || '',
    publisher: p.publisher || '',
    edition: p.edition || '',
    language: p.language || 'Italiano',
    totalVolumes: toIntOrNull(p.totalVolumes),
    pubStatus: PUB_STATUS[p.pubStatus] ? p.pubStatus : 'ongoing',
    readingStatus: READING[p.readingStatus] ? p.readingStatus : 'plan',
    price: toNumOrNull(p.price),
    genres: Array.isArray(p.genres) ? p.genres : splitList(p.genres),
    tags: Array.isArray(p.tags) ? p.tags : splitList(p.tags),
    notes: p.notes || '',
    description: p.description || '',
    rating: Math.max(0, Math.min(5, Number(p.rating) || 0)),
    favorite: !!p.favorite,
    wishlist: !!p.wishlist,
    trackMissing: p.trackMissing !== false,
    cover: p.cover || '',
    coverUrl: p.coverUrl || '',
    color: p.color || '',
    year: toIntOrNull(p.year),
    source: p.source || null,
    volumes: {},
    createdAt: p.createdAt || now,
    updatedAt: p.updatedAt || now,
  };
  // Codici a barre associati alla serie (testate da edicola): solo se presenti.
  if (Array.isArray(p.barcodes) && p.barcodes.length) s.barcodes = [...new Set(p.barcodes.map(String))];
  // Titoli con cui la serie è stata riconosciuta (foto, codici a barre): solo se presenti.
  if (Array.isArray(p.aliases) && p.aliases.length) s.aliases = [...new Set(p.aliases.map(String))].slice(-20);
  // Campi facoltativi: salvati solo se presenti (così le serie che non li usano non cambiano).
  const valueEach = toNumOrNull(p.valueEach);
  if (valueEach != null) s.valueEach = valueEach;
  if (CADENCES[p.cadence] && p.cadence !== 'none') s.cadence = p.cadence;
  if (p.nextRelease && (p.nextRelease.date || p.nextRelease.n != null)) {
    s.nextRelease = { n: toIntOrNull(p.nextRelease.n), date: String(p.nextRelease.date || '').slice(0, 10) };
  }
  for (const [k, v] of Object.entries(p.volumes || {})) {
    const n = parseInt(k, 10);
    if (!Number.isFinite(n) || n < 0) continue;
    const vol = {};
    if (v.owned) vol.owned = true;
    if (v.read) vol.read = true;
    if (v.price != null && v.price !== '') vol.price = Number(v.price);
    if (v.date) vol.date = v.date;
    if (v.note) vol.note = v.note;
    // Nome della copia principale: true (vecchie librerie) = "Variant"; "Regular" non si salva.
    if (v.variant) {
      const label = typeof v.variant === 'string' ? v.variant.trim().slice(0, 40) : '';
      if (!isRegular(label) || v.variant === true) vol.variant = label || true;
    }
    if (v.cover) vol.cover = v.cover;
    if (v.isbn) vol.isbn = String(v.isbn);
    if (v.readDate && vol.read) vol.readDate = String(v.readDate).slice(0, 10);
    if (v.value != null && v.value !== '' && Number.isFinite(Number(v.value))) vol.value = Number(v.value);
    if (v.loan?.to && vol.owned) vol.loan = { to: String(v.loan.to), date: String(v.loan.date || '').slice(0, 10) };
    // Altre versioni dello stesso numero (Variant, Limited…): solo se il numero lo possiedi.
    if (vol.owned && Array.isArray(v.versions)) {
      const list = v.versions.map(normalizeVersion).filter(Boolean);
      if (list.length) vol.versions = list;
    }
    if (vol.owned || vol.read) s.volumes[n] = vol;
  }
  return s;
}

// ---------- Versioni dello stesso numero: n. 1 Regular, n. 1 Variant, n. 1 Limited… ----------
// La copia principale è il volume (s.volumes[n], nome in .variant, "Regular" se vuoto);
// le altre stanno in s.volumes[n].versions = [{ id, label, cover, price, value, date, note, isbn }].
export const VERSION_NAMES = ['Regular', 'Variant', 'Limited', 'Variant B', 'Variant C', 'Metal', 'Foil', 'Blank', 'Sketch', 'Virgin', 'Edizione speciale', 'Prima ristampa', 'Autografato'];
export const isRegular = label => !String(label || '').trim() || /^(regular|normale|standard|base)$/i.test(String(label).trim());
export const versionLabel = v => typeof v?.variant === 'string' ? v.variant : v?.variant ? 'Variant' : 'Regular';
const sameLabel = (a, b) => String(a || 'Regular').trim().toLowerCase() === String(b || 'Regular').trim().toLowerCase();
const newVersionId = () => 'x' + Math.random().toString(36).slice(2, 8);

function normalizeVersion(x) {
  const label = String(x?.label || '').trim().slice(0, 40);
  if (!label) return null;
  const out = { id: String(x.id || newVersionId()).replace(/[^a-z0-9]/gi, '').slice(0, 12) || newVersionId(), label };
  if (x.cover) out.cover = x.cover;
  if (x.price != null && x.price !== '' && Number.isFinite(Number(x.price))) out.price = Number(x.price);
  if (x.value != null && x.value !== '' && Number.isFinite(Number(x.value))) out.value = Number(x.value);
  if (x.date) out.date = String(x.date).slice(0, 10);
  if (x.note) out.note = String(x.note);
  if (x.isbn) out.isbn = String(x.isbn);
  return out;
}

// Tutte le copie che possiedi di un numero: prima la principale, poi le altre versioni.
export function volumeCopies(s, n) {
  const v = s.volumes[n];
  if (!v?.owned) return [];
  return [{ main: true, id: '', label: versionLabel(v), cover: v.cover, price: v.price, value: v.value, date: v.date, isbn: v.isbn },
    ...(v.versions || [])];
}

// La copia di quel numero con quel nome (principale o versione), se ce l'hai.
export function findCopy(s, n, label) {
  const v = s.volumes[n];
  if (!v?.owned) return null;
  if (sameLabel(versionLabel(v), label)) return v;
  return (v.versions || []).find(x => sameLabel(x.label, label)) || null;
}

// Aggiunge una copia di un numero. Se il numero non ce l'hai diventa la copia principale (col suo nome);
// se ce l'hai già con lo stesso nome restituisce quella; altrimenti è una nuova versione.
// Restituisce { copy, isNew, isVersion }: copy è l'oggetto salvato, su cui scrivere copertina, prezzo ecc.
export function addCopy(s, n, { label = '' } = {}, settings) {
  const name = String(label || '').trim().slice(0, 40);
  const v = s.volumes[n];
  if (!v?.owned) {
    setVolumes(s, [n], { owned: true }, settings);
    const vol = s.volumes[n];
    if (isRegular(name)) delete vol.variant; else vol.variant = name;
    return { copy: vol, isNew: true, isVersion: false };
  }
  const existing = findCopy(s, n, isRegular(name) ? 'Regular' : name);
  if (existing) return { copy: existing, isNew: false, isVersion: existing !== v };
  const copy = { id: newVersionId(), label: isRegular(name) ? 'Regular' : name, date: today() };
  v.versions = [...(v.versions || []), copy];
  s.updatedAt = new Date().toISOString();
  return { copy, isNew: true, isVersion: true };
}

// Toglie una versione (non la copia principale).
export function removeVersion(s, n, id) {
  const v = s.volumes[n];
  if (!v?.versions) return;
  v.versions = v.versions.filter(x => x.id !== id);
  if (!v.versions.length) delete v.versions;
  s.updatedAt = new Date().toISOString();
}

// Numero e versione di un ISBN già visto in questa serie.
export function copyByIsbn(s, isbn) {
  for (const [k, v] of Object.entries(s.volumes || {})) {
    if (v.isbn === isbn) return { n: +k, label: versionLabel(v) };
    const x = (v.versions || []).find(c => c.isbn === isbn);
    if (x) return { n: +k, label: x.label };
  }
  return null;
}

const versionCount = s => Object.values(s.volumes).reduce((sum, v) => sum + (v.owned ? (v.versions?.length || 0) : 0), 0);

// Ogni quanto esce un nuovo numero (per le prossime uscite).
export const CADENCES = {
  none: { label: 'Non so / irregolare', days: 0 },
  weekly: { label: 'Settimanale', days: 7 },
  biweekly: { label: 'Quindicinale', days: 14 },
  monthly: { label: 'Mensile', months: 1 },
  bimonthly: { label: 'Bimestrale', months: 2 },
  quarterly: { label: 'Trimestrale', months: 3 },
  fourmonthly: { label: 'Quadrimestrale', months: 4 },
  semiannual: { label: 'Semestrale', months: 6 },
};

export function addCadence(dateStr, cadence) {
  const c = CADENCES[cadence];
  if (!c || (!c.days && !c.months) || !dateStr) return '';
  const d = new Date(dateStr + 'T12:00:00');
  if (c.days) d.setDate(d.getDate() + c.days);
  else d.setMonth(d.getMonth() + c.months);
  return d.toISOString().slice(0, 10);
}

// Dopo aver preso il numero in uscita: passa al successivo (data spostata secondo la cadenza).
export function advanceRelease(s) {
  if (!s.nextRelease) return s;
  const n = s.nextRelease.n != null ? s.nextRelease.n + 1 : null;
  const date = addCadence(s.nextRelease.date, s.cadence);
  if (date) s.nextRelease = { n, date };
  else delete s.nextRelease;
  return s;
}

// Uscite: già uscite (da prendere) e in arrivo entro `days` giorni.
export function releaseList(series, days = 60, now = today()) {
  const limit = new Date(new Date(now + 'T12:00:00').getTime() + days * 86400000).toISOString().slice(0, 10);
  const out = [];
  for (const s of series) {
    const r = s.nextRelease;
    if (!r?.date) continue;
    if (r.n != null && s.volumes[r.n]?.owned) continue;
    if (r.date <= limit) out.push({ s, n: r.n, date: r.date, out: r.date <= now });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Volumi prestati, dal prestito più vecchio.
export function loanList(series, now = today()) {
  const out = [];
  for (const s of series) {
    for (const [n, v] of Object.entries(s.volumes)) {
      if (!v.loan) continue;
      const days = v.loan.date ? Math.round((new Date(now) - new Date(v.loan.date)) / 86400000) : null;
      out.push({ s, n: +n, to: v.loan.to, date: v.loan.date, days });
    }
  }
  return out.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}

// Letture registrate (volumi con data di lettura).
export function readingLog(series) {
  const out = [];
  for (const s of series) {
    for (const [n, v] of Object.entries(s.volumes)) if (v.read && v.readDate) out.push({ s, n: +n, date: v.readDate });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.n - b.n);
}

// Prezzo pagato o valore delle altre versioni di un numero. Senza prezzo vale quello del numero;
// senza valore vale quanto l'hai pagata (una Limited vale almeno quanto costa), poi come la serie.
export function versionsTotal(s, n, settings, what) {
  const list = s.volumes[n]?.versions || [];
  if (!list.length) return 0;
  const base = volumePrice(s, n, settings);
  return list.reduce((sum, x) => sum + (what === 'price'
    ? (x.price ?? base)
    : (x.value ?? x.price ?? s.valueEach ?? base)), 0);
}

// Valore stimato di un volume: valore indicato > valore di mercato della serie > prezzo pagato/di copertina.
export function volumeValue(s, n, settings) {
  const v = s.volumes[n];
  if (v?.value != null) return v.value;
  if (s.valueEach != null) return s.valueEach;
  return volumePrice(s, n, settings);
}

function toIntOrNull(v) {
  if (v === '' || v == null) return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function toNumOrNull(v) {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
export function splitList(v) {
  if (!v) return [];
  return String(v).split(',').map(x => x.trim()).filter(Boolean);
}

// "1-12, 15, 20-22" -> [1..12, 15, 20, 21, 22]
export function parseRanges(str, max = 10000) {
  const out = new Set();
  for (const part of String(str || '').split(/[,;\s]+/)) {
    if (!part) continue;
    const m = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (m) {
      let a = +m[1], b = +m[2];
      if (a > b) [a, b] = [b, a];
      b = Math.min(b, a + max);
      for (let i = a; i <= b; i++) out.add(i);
    } else if (/^\d+$/.test(part)) {
      out.add(+part);
    }
  }
  return [...out].sort((a, b) => a - b);
}

// [1,2,3,5,7,8] -> "1-3, 5, 7-8"
export function formatRanges(nums) {
  const a = [...new Set(nums)].sort((x, y) => x - y);
  const parts = [];
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    parts.push(i === j ? String(a[i]) : `${a[i]}-${a[j]}`);
    i = j;
  }
  return parts.join(', ');
}

export function ownedNumbers(s) {
  return Object.keys(s.volumes).filter(k => s.volumes[k].owned).map(Number).sort((a, b) => a - b);
}
export function readNumbers(s) {
  return Object.keys(s.volumes).filter(k => s.volumes[k].read).map(Number).sort((a, b) => a - b);
}

export function volumePrice(s, n, settings) {
  const v = s.volumes[n];
  if (v && v.price != null) return v.price;
  if (s.price != null) return s.price;
  return settings?.defaultPrice?.[s.category] ?? 0;
}

// Quanti numeri mostrare nella griglia della serie.
export function gridSize(s) {
  const nums = Object.keys(s.volumes).map(Number);
  const maxKnown = nums.length ? Math.max(...nums) : 0;
  return Math.max(s.totalVolumes || 0, maxKnown, 1);
}

export function missingNumbers(s) {
  const owned = new Set(ownedNumbers(s));
  const limit = s.totalVolumes || (owned.size ? Math.max(...owned) : 0);
  const out = [];
  for (let i = 1; i <= limit; i++) if (!owned.has(i)) out.push(i);
  return out;
}

export function seriesStats(s, settings) {
  const owned = ownedNumbers(s);
  const read = readNumbers(s);
  const total = s.totalVolumes || null;
  const missing = missingNumbers(s);
  const spent = owned.reduce((sum, n) => sum + volumePrice(s, n, settings) + versionsTotal(s, n, settings, 'price'), 0);
  const value = owned.reduce((sum, n) => sum + volumeValue(s, n, settings) + versionsTotal(s, n, settings, 'value'), 0);
  const versions = versionCount(s);
  const lent = owned.filter(n => s.volumes[n].loan).length;
  const missingCost = missing.reduce((sum, n) => sum + volumePrice(s, n, settings), 0);
  const ownedRead = owned.filter(n => s.volumes[n].read);
  const nextToRead = owned.find(n => !s.volumes[n].read) ?? null;
  const denom = total || (owned.length ? Math.max(...owned) : 0);
  return {
    owned: owned.length,
    read: read.length,
    ownedRead: ownedRead.length,
    unread: owned.length - ownedRead.length,
    total,
    missing,
    missingCost,
    spent,
    value,
    lent,
    versions,
    nextToRead,
    complete: !!total && missing.length === 0 && owned.length >= total,
    completion: denom ? Math.min(1, owned.length / denom) : 0,
    readPct: owned.length ? ownedRead.length / owned.length : 0,
  };
}

// Applica una modifica a un insieme di numeri. patch: {owned?:bool, read?:bool}
export function setVolumes(s, nums, patch, settings) {
  const d = today();
  for (const n of nums) {
    const cur = { ...(s.volumes[n] || {}) };
    if (patch.owned === true && !cur.owned) { cur.owned = true; if (!cur.date) cur.date = d; }
    if (patch.owned === false) { delete cur.owned; delete cur.date; delete cur.price; delete cur.variant; delete cur.cover; delete cur.loan; delete cur.value; delete cur.versions; }
    if (patch.read === true && !cur.read) { cur.read = true; if (!cur.readDate) cur.readDate = d; }
    if (patch.read === false) { delete cur.read; delete cur.readDate; }
    if (cur.owned || cur.read) s.volumes[n] = cur; else delete s.volumes[n];
  }
  // Preso il numero in uscita: la prossima uscita passa al successivo.
  if (patch.owned === true && s.nextRelease?.n != null && nums.includes(s.nextRelease.n)) advanceRelease(s);
  if (s.totalVolumes && nums.length) {
    const mx = Math.max(...nums);
    if (mx > s.totalVolumes && s.pubStatus !== 'completed') s.totalVolumes = mx;
  }
  s.updatedAt = new Date().toISOString();
  return s;
}

// Ciclo dello stato di una cella: vuoto -> posseduto -> posseduto+letto -> vuoto
export function cycleState(v) {
  if (!v || (!v.owned && !v.read)) return 'owned';
  if (v.owned && !v.read) return 'read';
  return 'none';
}
export function stateOf(v) {
  if (!v) return 'none';
  if (v.owned && v.read) return 'read';
  if (v.owned) return 'owned';
  if (v.read) return 'readOnly';
  return 'none';
}
export function applyState(s, n, state) {
  if (state === 'owned') setVolumes(s, [n], { owned: true, read: false });
  else if (state === 'read') setVolumes(s, [n], { owned: true, read: true });
  else if (state === 'readOnly') setVolumes(s, [n], { owned: false, read: true });
  else setVolumes(s, [n], { owned: false, read: false });
}

export function globalStats(db) {
  const settings = db.settings;
  const lib = db.series.filter(s => !s.wishlist || ownedNumbers(s).length);
  const byCategory = Object.fromEntries(CAT_IDS.map(c => [c, { series: 0, owned: 0, read: 0, spent: 0, missing: 0, complete: 0 }]));
  const byPublisher = {};
  const byReading = Object.fromEntries(Object.keys(READING).map(k => [k, 0]));
  const byMonth = {};
  const readByMonth = {};
  const year = today().slice(0, 4);
  let owned = 0, read = 0, spent = 0, missing = 0, missingCost = 0, complete = 0, unread = 0, value = 0, lent = 0, readThisYear = 0, versions = 0;
  for (const s of lib) {
    const st = seriesStats(s, settings);
    const c = byCategory[s.category];
    c.series++; c.owned += st.owned; c.read += st.ownedRead; c.spent += st.spent;
    if (s.trackMissing) { c.missing += st.missing.length; missing += st.missing.length; missingCost += st.missingCost; }
    if (st.complete) { c.complete++; complete++; }
    owned += st.owned; read += st.ownedRead; spent += st.spent; unread += st.unread; value += st.value; lent += st.lent; versions += st.versions;
    for (const v of Object.values(s.volumes)) {
      if (!v.read || !v.readDate) continue;
      const m = v.readDate.slice(0, 7);
      readByMonth[m] = (readByMonth[m] || 0) + 1;
      if (v.readDate.startsWith(year)) readThisYear++;
    }
    byReading[s.readingStatus] = (byReading[s.readingStatus] || 0) + 1;
    const pub = s.publisher || 'Senza editore';
    byPublisher[pub] = (byPublisher[pub] || 0) + st.owned;
    for (const n of ownedNumbers(s)) {
      const date = s.volumes[n].date;
      if (!date) continue;
      const m = date.slice(0, 7);
      byMonth[m] = byMonth[m] || { count: 0, spent: 0 };
      byMonth[m].count++;
      byMonth[m].spent += volumePrice(s, n, settings);
    }
    for (const n of ownedNumbers(s)) {
      for (const x of s.volumes[n].versions || []) {
        if (!x.date) continue;
        const m = x.date.slice(0, 7);
        byMonth[m] = byMonth[m] || { count: 0, spent: 0 };
        byMonth[m].count++;
        byMonth[m].spent += x.price ?? volumePrice(s, n, settings);
      }
    }
  }
  return {
    series: lib.length, owned, read, unread, spent, missing, missingCost, complete, value, lent, readThisYear, versions,
    wishlist: db.series.filter(s => s.wishlist).length,
    byCategory, byPublisher, byReading, byMonth, readByMonth,
  };
}

export function lastMonths(count, from = new Date()) {
  const out = [];
  const d = new Date(from.getFullYear(), from.getMonth(), 1);
  for (let i = count - 1; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function norm(str) {
  return String(str || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function filterSeries(list, { cat = 'all', q = '', filter = 'all', settings } = {}) {
  const nq = norm(q).trim();
  return list.filter(s => {
    if (cat !== 'all' && s.category !== cat) return false;
    if (filter === 'wishlist') { if (!s.wishlist) return false; }
    else if (s.wishlist && !ownedNumbers(s).length) return false;
    if (filter === 'favorite' && !s.favorite) return false;
    if (filter === 'reading' && s.readingStatus !== 'reading') return false;
    if (filter === 'complete' || filter === 'incomplete') {
      const st = seriesStats(s, settings);
      if (filter === 'complete' && !st.complete) return false;
      if (filter === 'incomplete' && (st.complete || !st.missing.length)) return false;
    }
    if (filter === 'unread' && !seriesStats(s, settings).unread) return false;
    if (nq) {
      const hay = norm([s.title, s.originalTitle, s.authors, s.publisher, s.edition, s.tags.join(' '), s.genres.join(' ')].join(' '));
      if (!nq.split(/\s+/).every(w => hay.includes(w))) return false;
    }
    return true;
  });
}

export const SORTS = {
  updated:    'Modificati di recente',
  added:      'Aggiunti di recente',
  title:      'Titolo A-Z',
  owned:      'Più volumi',
  completion: 'Completamento',
  rating:     'Voto',
};

export function sortSeries(list, key = 'updated', settings) {
  const a = [...list];
  const byTitle = (x, y) => x.title.localeCompare(y.title, 'it', { numeric: true, sensitivity: 'base' });
  switch (key) {
    case 'title': return a.sort(byTitle);
    case 'added': return a.sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    case 'owned': return a.sort((x, y) => ownedNumbers(y).length - ownedNumbers(x).length || byTitle(x, y));
    case 'completion': return a.sort((x, y) => seriesStats(y, settings).completion - seriesStats(x, settings).completion || byTitle(x, y));
    case 'rating': return a.sort((x, y) => y.rating - x.rating || byTitle(x, y));
    default: return a.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
  }
}

export function formatMoney(v, cur = '€') {
  const n = Number(v) || 0;
  const s = n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return cur === '€' ? `${s} €` : `${cur}${s}`;
}

// Toglie "Vol. 12", "n. 3", "#45" ecc. dal titolo di un singolo volume per ottenere la serie.
export function cleanSeriesTitle(t) {
  return String(t || '')
    .replace(/\s*[\(\[][^)\]]*(vol|n\.|nr|#|tomo|volume|book)[^)\]]*[\)\]]\s*$/i, '')
    .replace(/[\s.,:;\-–]*\b(vol(ume)?|tomo|n\.?|nr\.?|numero|book|issue)\s*\.?\s*\d+.*$/i, '')
    .replace(/\s*#\s*\d+.*$/, '')
    .replace(/[\s.,:;\-–]+\d{1,4}$/, '')
    .trim() || String(t || '').trim();
}

// Numero del volume nel titolo di un'edizione: "One Piece. Vol. 12" -> 12, "Batman #45" -> 45.
export function extractVolumeNumber(t) {
  const s = String(t || '');
  const m = s.match(/\b(?:vol(?:ume)?|tomo|n|nr|numero|book|issue|no)\.?\s*(\d{1,4})\b/i) || s.match(/#\s*(\d{1,4})\b/) || s.match(/[\s.,:;\-–]+(\d{1,4})\s*$/);
  return m ? parseInt(m[1], 10) : null;
}

export function normTitle(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' e ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(the|il|lo|la|i|gli|le|un|una)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

// Numero subito dopo il titolo della serie: "ONE PIECE 1 ROMANCE DAWN" -> 1 (se la serie è "One Piece").
export function numberAfterTitle(full, seriesTitle) {
  const f = normTitle(full), t = normTitle(seriesTitle);
  if (!t || !f.startsWith(t)) return null;
  const m = f.slice(t.length).match(/^\s*(?:vol|volume|n|nr|numero|tomo|no)?\s*(\d{1,4})\b/);
  return m ? parseInt(m[1], 10) : null;
}

// Somiglianza 0..1 tra titoli (parole in comune, con bonus se uno contiene l'altro).
export function titleSimilarity(a, b) {
  const x = normTitle(a), y = normTitle(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const wa = new Set(x.split(' ')), wb = new Set(y.split(' '));
  const common = [...wa].filter(w => wb.has(w)).length;
  const jac = common / new Set([...wa, ...wb]).size;
  const contains = (' ' + x + ' ').includes(' ' + y + ' ') || (' ' + y + ' ').includes(' ' + x + ' ');
  return Math.min(1, contains ? Math.max(jac, 0.8) : jac);
}

// Tutti i nomi con cui una serie può comparire: titolo, titoli originali, titoli imparati (alias).
export function seriesNames(s) {
  return [s.title, ...String(s.originalTitle || '').split(' · '), ...(s.aliases || [])].filter(Boolean);
}

// Quanto un titolo corrisponde a una serie (il nome più somigliante; titolo principale leggermente favorito).
export function seriesTitleScore(s, title) {
  return Math.max(...seriesNames(s).map((n, i) => titleSimilarity(n, title) * (i === 0 ? 1 : 0.97)));
}

// Ricorda un titolo con cui la serie è stata riconosciuta (se è davvero diverso da quelli noti).
export function learnAlias(s, title) {
  const t = String(title || '').trim();
  if (!t || t.length > 120 || seriesTitleScore(s, t) >= 0.95) return false;
  s.aliases = [...(s.aliases || []), t].slice(-20);
  return true;
}

// Parole che indicano solo l'edizione ("Berserk Deluxe" è sempre Berserk).
const EDITION_WORDS = /\b(?:deluxe|perfect|kanzenban|omnibus|definitive|variant|collection|collector'?s|complete|full colou?r|serie nera)(?:\s+(?:edition|edizione))?\b|\b(?:nuova|new|special|speciale)\s+(?:edition|edizione)\b|\b(?:edition|edizione)\b/gi;
export const withoutEdition = t => String(t || '').replace(EDITION_WORDS, ' ').replace(/\s+/g, ' ').trim() || String(t || '');

// Serie della libreria con lo stesso titolo (anche in un'altra edizione): per riempire autori ed editore.
// Soglia alta: "Dragon Ball Super" NON deve prendere i dati di "Dragon Ball".
export function similarSeries(list, title, { exclude = null, min = 0.9 } = {}) {
  if (!title) return null;
  const t = withoutEdition(title);
  let best = null;
  for (const s of list) {
    if (s === exclude || (exclude && s.id === exclude.id)) continue;
    const score = Math.max(...seriesNames(s).map((n, i) => titleSimilarity(withoutEdition(n), t) * (i === 0 ? 1 : 0.97)));
    if (score >= min && (!best || score > best.score)) best = { series: s, score };
  }
  return best?.series || null;
}

// Prende autori, editore e titolo originale da una serie che hai già, solo nei campi vuoti.
// Con authorsToo anche gli autori diversi vengono sostituiti (sono gli stessi in ogni edizione:
// così restano scritti sempre allo stesso modo). Restituisce i campi presi.
export function fillFromSeries(data, src, { authorsToo = false } = {}) {
  const took = [];
  if (!src || !data) return took;
  if (src.authors && (!data.authors || (authorsToo && normTitle(data.authors) !== normTitle(src.authors)))) { data.authors = src.authors; took.push('authors'); }
  if (src.publisher && !data.publisher) { data.publisher = src.publisher; took.push('publisher'); }
  if (src.originalTitle && !data.originalTitle) { data.originalTitle = src.originalTitle; took.push('originalTitle'); }
  return took;
}

// Trova la serie della libreria che corrisponde a quanto letto in copertina.
export function matchSeries(list, { title, category, edition } = {}) {
  let best = null;
  for (const s of list) {
    let score = seriesTitleScore(s, title);
    if (category && s.category === category) score += 0.05;
    if (edition && s.edition && titleSimilarity(s.edition, edition) > 0.5) score += 0.1;
    if (!best || score > best.score) best = { series: s, score };
  }
  return best && best.score >= 0.6 ? best : null;
}

export function stripHtml(s) {
  return String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
}

const ANILIST_STATUS = { FINISHED: 'completed', RELEASING: 'ongoing', HIATUS: 'hiatus', CANCELLED: 'cancelled', NOT_YET_RELEASED: 'upcoming' };

const GENRE_IT = {
  Action: 'Azione', Adventure: 'Avventura', Comedy: 'Commedia', Drama: 'Drammatico', Fantasy: 'Fantasy',
  Horror: 'Horror', 'Mahou Shoujo': 'Majokko', Mecha: 'Mecha', Music: 'Musica', Mystery: 'Mistero',
  Psychological: 'Psicologico', Romance: 'Sentimentale', 'Sci-Fi': 'Fantascienza', 'Slice of Life': 'Slice of life',
  Sports: 'Sport', Supernatural: 'Soprannaturale', Thriller: 'Thriller', Ecchi: 'Ecchi',
};

export function mapAniList(m) {
  const staff = (m.staff?.edges || []);
  const authors = [...new Set(staff.filter(e => /^(story|art|original)/i.test(e.role || '') && !/assist|touch|lettering|translat/i.test(e.role || '')).map(e => e.node?.name?.full).filter(Boolean))];
  return {
    category: 'manga',
    title: m.title?.english || m.title?.romaji || m.title?.native || '',
    originalTitle: [m.title?.romaji, m.title?.native].filter(x => x && x !== (m.title?.english || m.title?.romaji)).join(' · '),
    authors: (authors.length ? authors : staff.map(e => e.node?.name?.full).filter(Boolean).slice(0, 2)).join(', '),
    totalVolumes: m.volumes || null,
    pubStatus: ANILIST_STATUS[m.status] || 'ongoing',
    genres: (m.genres || []).map(g => GENRE_IT[g] || g),
    year: m.startDate?.year || null,
    coverUrl: m.coverImage?.extraLarge || m.coverImage?.large || '',
    color: m.coverImage?.color || '',
    description: stripHtml(m.description).slice(0, 1200),
    format: m.format === 'ONE_SHOT' ? 'One shot' : m.format === 'NOVEL' ? 'Light novel' : '',
    origin: m.countryOfOrigin === 'KR' ? 'Manhwa' : m.countryOfOrigin === 'CN' ? 'Manhua' : '',
    source: { type: 'anilist', id: m.id },
  };
}

export function mapGoogleBooks(item, category) {
  const v = item.volumeInfo || {};
  const img = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || '';
  const isbn = (v.industryIdentifiers || []).find(x => /ISBN/.test(x.type))?.identifier || '';
  return {
    category,
    title: cleanSeriesTitle(v.title),
    volumeTitle: [v.title, v.subtitle].filter(Boolean).join(' — '),
    authors: (v.authors || []).join(', '),
    publisher: v.publisher || '',
    year: v.publishedDate ? parseInt(v.publishedDate, 10) || null : null,
    coverUrl: img.replace(/^http:/, 'https:').replace('&edge=curl', ''),
    description: stripHtml(v.description).slice(0, 1200),
    language: v.language === 'it' ? 'Italiano' : v.language === 'en' ? 'Inglese' : v.language === 'ja' ? 'Giapponese' : '',
    isbn,
    source: { type: 'googlebooks', id: item.id },
  };
}

export function mapOpenLibrary(doc, category) {
  return {
    category,
    title: cleanSeriesTitle(doc.title),
    volumeTitle: doc.title,
    authors: (doc.author_name || []).slice(0, 3).join(', '),
    publisher: (doc.publisher || [])[0] || '',
    year: doc.first_publish_year || null,
    coverUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : '',
    source: { type: 'openlibrary', id: doc.key },
  };
}

export function mapWikipedia(page, category) {
  let thumb = page.thumbnail?.source || '';
  if (thumb.startsWith('//')) thumb = 'https:' + thumb;
  return {
    category,
    title: page.title.replace(/\s*\((fumetto|serie a fumetti|comics?|comic book|manga)\)\s*$/i, ''),
    description: (page.extract || '').slice(0, 1200),
    subtitle: page.description || '',
    coverUrl: thumb,
    source: { type: 'wikipedia', id: page.pageid },
  };
}

// Raggruppa i risultati per titolo serie (Google Books restituisce un risultato per volume).
export function dedupeResults(list) {
  const seen = new Map();
  for (const r of list) {
    const key = norm(r.title).replace(/[^a-z0-9]/g, '');
    if (!key) continue;
    if (!seen.has(key)) seen.set(key, { ...r, hits: 1 });
    else {
      const cur = seen.get(key);
      cur.hits++;
      if (!cur.coverUrl && r.coverUrl) cur.coverUrl = r.coverUrl;
      if (!cur.publisher && r.publisher) cur.publisher = r.publisher;
      if (!cur.description && r.description) cur.description = r.description;
    }
  }
  return [...seen.values()];
}

const CSV_COLS = ['Categoria', 'Titolo', 'Titolo originale', 'Autori', 'Editore', 'Edizione', 'Stato pubblicazione', 'Stato lettura', 'Usciti', 'Posseduti', 'Numeri posseduti', 'Letti', 'Mancanti', 'Spesa', 'Voto', 'Preferito', 'Wishlist', 'Note', 'Versioni'];

export function toCsv(db) {
  const esc = v => {
    const s = String(v ?? '');
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [CSV_COLS];
  for (const s of sortSeries(db.series, 'title')) {
    const st = seriesStats(s, db.settings);
    rows.push([
      CATEGORIES[s.category].label, s.title, s.originalTitle, s.authors, s.publisher, s.edition,
      PUB_STATUS[s.pubStatus], READING[s.readingStatus], s.totalVolumes ?? '', st.owned,
      formatRanges(ownedNumbers(s)), st.ownedRead, formatRanges(st.missing),
      st.spent.toFixed(2).replace('.', ','), s.rating || '', s.favorite ? 'sì' : '', s.wishlist ? 'sì' : '', s.notes,
      ownedNumbers(s).filter(n => s.volumes[n].variant || s.volumes[n].versions).map(n => `${n}: ${volumeCopies(s, n).map(c => c.label).join(', ')}`).join('; '),
    ]);
  }
  return '﻿' + rows.map(r => r.map(esc).join(';')).join('\r\n');
}

export function demoSeries() {
  const mk = (p, ownedR, readR) => {
    const s = normalizeSeries(p);
    setVolumes(s, parseRanges(ownedR), { owned: true });
    setVolumes(s, parseRanges(readR), { read: true });
    const months = lastMonths(10);
    ownedNumbers(s).forEach((n, i) => { s.volumes[n].date = months[(i * 3 + s.title.length) % months.length] + '-12'; });
    // letture distribuite sugli ultimi mesi, come se fossero state segnate nel tempo
    readNumbers(s).forEach((n, i) => { s.volumes[n].readDate = months[(i * 7 + s.title.length * 3) % months.length] + '-' + String(5 + (i % 20)).padStart(2, '0'); });
    return s;
  };
  const list = [
    mk({ category: 'manga', title: 'One Piece', authors: 'Eiichiro Oda', publisher: 'Star Comics', edition: 'Regular', totalVolumes: 110, pubStatus: 'ongoing', readingStatus: 'reading', price: 4.9, rating: 5, favorite: true, genres: ['Avventura', 'Shōnen'], color: '#e4a15d' }, '1-72, 75-80', '1-60'),
    mk({ category: 'manga', title: 'Berserk', authors: 'Kentaro Miura', publisher: 'Planet Manga', edition: 'Collection Serie Nera', totalVolumes: 42, pubStatus: 'ongoing', readingStatus: 'reading', price: 7, rating: 5, color: '#a1281f' }, '1-30', '1-24'),
    mk({ category: 'manga', title: 'Chainsaw Man', authors: 'Tatsuki Fujimoto', publisher: 'Planet Manga', totalVolumes: 19, readingStatus: 'reading', price: 5.5, rating: 4, color: '#e85d3b' }, '1-15', '1-15'),
    mk({ category: 'manga', title: 'Monster', authors: 'Naoki Urasawa', publisher: 'Planet Manga', edition: 'Deluxe', totalVolumes: 9, pubStatus: 'completed', readingStatus: 'completed', price: 15, rating: 5, color: '#4b6a8c' }, '1-9', '1-9'),
    mk({ category: 'comics', title: 'Saga', authors: 'Brian K. Vaughan, Fiona Staples', publisher: 'Bao Publishing', totalVolumes: 11, readingStatus: 'reading', price: 15, rating: 5, color: '#5a3e85' }, '1-6, 8', '1-6'),
    mk({ category: 'comics', title: 'Batman', authors: 'Tom King', publisher: 'Panini DC Italia', edition: 'Rebirth', totalVolumes: 85, readingStatus: 'paused', price: 4.5, rating: 3, color: '#2f3d55' }, '1-40', '1-22'),
    mk({ category: 'comics', title: 'Absolute Batman', authors: 'Scott Snyder, Nick Dragotta', publisher: 'Panini DC Italia', totalVolumes: 14, readingStatus: 'plan', price: 4.9, color: '#3a3a3a' }, '1-6', ''),
    mk({ category: 'fumetti', title: 'Dylan Dog', authors: 'Tiziano Sclavi', publisher: 'Sergio Bonelli Editore', edition: 'Serie regolare', totalVolumes: 460, readingStatus: 'reading', price: 4.4, rating: 5, favorite: true, color: '#b3261e' }, '1-120, 200-250, 400-458', '1-110'),
    mk({ category: 'fumetti', title: 'Tex', authors: 'G. L. Bonelli, Aurelio Galleppini', publisher: 'Sergio Bonelli Editore', totalVolumes: 770, readingStatus: 'plan', price: 4.4, color: '#c27c2c' }, '700-770', '700-712'),
    mk({ category: 'fumetti', title: 'Rat-Man Collection', authors: 'Leo Ortolani', publisher: 'Panini Comics', totalVolumes: 122, pubStatus: 'completed', readingStatus: 'completed', price: 3.5, rating: 5, color: '#f2c94c' }, '1-122', '1-122'),
  ];
  // uscite e prestiti di esempio, con date vicine a oggi
  const day = k => new Date(Date.now() + k * 86400000).toISOString().slice(0, 10);
  const by = t => list.find(s => s.title === t);
  Object.assign(by('Dylan Dog'), { cadence: 'monthly', nextRelease: { n: 459, date: day(-2) } });
  Object.assign(by('Tex'), { cadence: 'monthly', nextRelease: { n: 771, date: day(9) } });
  Object.assign(by('Chainsaw Man'), { cadence: 'bimonthly', nextRelease: { n: 16, date: day(25) } });
  by('Berserk').volumes[3].loan = { to: 'Marco', date: day(-45) };
  by('Saga').volumes[2].loan = { to: 'Giulia', date: day(-5) };
  by('Monster').valueEach = 22;
  return list;
}

// Prezzo "tipico" da una lista di annunci: mediana dopo aver tolto il 15% più basso e più alto.
export function medianPrice(values) {
  const v = values.map(Number).filter(x => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const cut = Math.floor(v.length * 0.15);
  const core = v.length > 6 ? v.slice(cut, v.length - cut) : v;
  const mid = Math.floor(core.length / 2);
  const m = core.length % 2 ? core[mid] : (core[mid - 1] + core[mid]) / 2;
  return Math.round(m * 100) / 100;
}
