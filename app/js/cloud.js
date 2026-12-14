// Account e sincronizzazione con Supabase.
// Gli stessi dati su PC e telefono: ogni modifica viene caricata pochi secondi dopo,
// e le modifiche fatte altrove arrivano subito (tempo reale) o al prossimo controllo.
import * as P from './platform.js';
import { CLOUD } from './cloud-config.js';
import { db, commit, flush } from './store.js';
import { emptySyncState, planPush, applyRemote, coverFiles, seriesHash, settingsHash, syncedSettings } from './core/sync.js';

const BUCKET = 'covers';
const PAGE = 500;

let client = null;
let session = null;
let channel = null;
let pushTimer = null;
let pollTimer = null;
let running = false;
let again = false;
let status = { state: 'off', message: '', lastSync: null, email: '' };
const listeners = new Set();

export const onStatus = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const getStatus = () => status;
function setStatus(patch) {
  status = { ...status, ...patch, email: session?.user?.email || '' };
  for (const fn of listeners) fn(status);
  window.dispatchEvent(new Event('hondana:cloud'));
}

export function cloudConfig() {
  return { url: (db.settings.cloudUrl || CLOUD.url || '').trim().replace(/\/+$/, ''), key: (db.settings.cloudKey || CLOUD.key || '').trim() };
}
export const isConfigured = () => { const c = cloudConfig(); return !!(c.url && c.key); };
export const isSignedIn = () => !!session;
export const currentUser = () => session?.user || null;

function ensureState() {
  if (!db.sync) db.sync = emptySyncState();
  return db.sync;
}

// Avvio (all'apertura dell'app o dopo aver cambiato server).
export async function initCloud() {
  stopSync();
  client = null;
  session = null;
  if (!isConfigured()) { setStatus({ state: 'off', message: '' }); return; }
  if (!window.supabase?.createClient) { setStatus({ state: 'error', message: 'Libreria cloud non caricata' }); return; }
  const { url, key } = cloudConfig();
  try {
    client = window.supabase.createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'hondana-auth' },
    });
  } catch (e) {
    setStatus({ state: 'error', message: 'Indirizzo del server non valido' });
    return;
  }
  const { data } = await client.auth.getSession();
  session = data.session;
  client.auth.onAuthStateChange((event, s) => {
    session = s;
    // Niente chiamate a Supabase dentro questo callback: le rimando.
    if (event === 'SIGNED_OUT') setTimeout(() => { stopSync(); setStatus({ state: 'signedOut', message: '' }); }, 0);
    else setStatus({});
  });
  if (session && ensureState().userId === session.user.id) startSync();
  else setStatus({ state: session ? 'needsChoice' : 'signedOut' });
}

function friendly(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'Email o password sbagliate';
  if (/Email not confirmed/i.test(m)) return 'Devi prima confermare l\'email: controlla la posta (anche lo spam)';
  if (/User already registered/i.test(m)) return 'Esiste già un account con questa email: accedi';
  if (/Password should be at least/i.test(m)) return 'La password deve avere almeno 6 caratteri';
  if (/rate limit|too many/i.test(m)) return 'Troppi tentativi: riprova tra qualche minuto';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Nessuna connessione con il server';
  if (/relation .* does not exist|schema cache/i.test(m)) return 'Il database non è pronto: esegui lo script supabase/schema.sql';
  if (/row-level security/i.test(m)) return 'Permesso negato dal server (regole del database)';
  return m || 'Errore sconosciuto';
}

export async function signUp(email, password) {
  if (!client) throw new Error('Server cloud non configurato');
  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw new Error(friendly(error));
  session = data.session;
  return { needsConfirm: !data.session };
}

export async function signIn(email, password) {
  if (!client) throw new Error('Server cloud non configurato');
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(friendly(error));
  session = data.session;
  return session.user;
}

// Password dimenticata: Supabase manda un'email con un codice (il modello dell'email deve contenere {{ .Token }}).
export async function sendPasswordReset(email) {
  if (!client) throw new Error('Server cloud non configurato');
  const { error } = await client.auth.resetPasswordForEmail(email);
  if (error) throw new Error(friendly(error));
}

export async function confirmPasswordReset(email, code, newPassword) {
  if (!client) throw new Error('Server cloud non configurato');
  const { data, error } = await client.auth.verifyOtp({ email, token: code.trim(), type: 'recovery' });
  if (error) throw new Error(/expired|invalid|otp/i.test(error.message) ? 'Codice non valido o scaduto: chiedine uno nuovo' : friendly(error));
  session = data.session;
  const { error: e2 } = await client.auth.updateUser({ password: newPassword });
  if (e2) throw new Error(/different from the old/i.test(e2.message) ? 'La nuova password deve essere diversa da quella vecchia' : friendly(e2));
  return session.user;
}

// Primo collegamento di questo dispositivo all'account: se qui ci sono già dei dati,
// l'utente sceglie se unirli all'account o tenere solo quelli dell'account.
export const needsChoice = () => !!session && ensureState().userId !== session.user.id && db.series.length > 0;

export async function connect({ keepLocal = true } = {}) {
  if (!session) return;
  const st = ensureState();
  if (st.userId !== session.user.id) {
    db.sync = { ...emptySyncState(), userId: session.user.id };
    if (!keepLocal) db.series = [];
    commit({ fromSync: true });
    await flush();
  }
  startSync();
}

export async function signOut() {
  stopSync();
  if (client) await client.auth.signOut().catch(() => {});
  session = null;
  // I dati restano su questo PC; le impronte si azzerano, così niente viene cancellato dal cloud per errore.
  db.sync = emptySyncState();
  commit({ fromSync: true });
  setStatus({ state: 'signedOut', message: '', lastSync: null });
}

function startSync() {
  stopSync();
  const uid = session.user.id;
  setStatus({ state: 'syncing', message: '' });
  channel = client.channel('hondana-series')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'series', filter: `user_id=eq.${uid}` }, () => schedule(800))
    .subscribe();
  pollTimer = setInterval(() => schedule(0), 5 * 60 * 1000);
  window.addEventListener('hondana:changed', onLocalChange);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', onFocus);
  syncNow();
}

function stopSync() {
  clearTimeout(pushTimer);
  clearInterval(pollTimer);
  pollTimer = null;
  window.removeEventListener('hondana:changed', onLocalChange);
  window.removeEventListener('focus', onFocus);
  window.removeEventListener('online', onFocus);
  if (channel && client) client.removeChannel(channel).catch?.(() => {});
  channel = null;
}

const onLocalChange = () => schedule(2500);
const onFocus = () => schedule(300);

function schedule(ms) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(syncNow, ms);
}

// ---------- copertine ----------
function b64ToBlob(b64, name) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = name.split('.').pop().toLowerCase();
  return new Blob([bytes], { type: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/jpeg' });
}
async function blobToB64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function uploadCovers(series, uid, st) {
  if (!P.hasCoverFiles()) return;
  for (const name of [...new Set(series.flatMap(coverFiles))]) {
    if (st.uploaded[name]) continue;
    const b64 = await P.readCover(name);
    if (!b64) continue;
    const { error } = await client.storage.from(BUCKET).upload(`${uid}/${name}`, b64ToBlob(b64, name), { upsert: true, cacheControl: '31536000' });
    if (error && !/already exists|Duplicate/i.test(error.message)) throw error;
    st.uploaded[name] = 1;
  }
}

async function downloadMissingCovers(uid, st) {
  if (!P.hasCoverFiles()) return 0;
  const have = new Set(await P.listCovers());
  let got = 0;
  for (const name of [...new Set(db.series.flatMap(coverFiles))]) {
    if (have.has(name)) continue;
    const { data, error } = await client.storage.from(BUCKET).download(`${uid}/${name}`);
    if (error || !data) continue;          // magari l'altro dispositivo non l'ha ancora caricata
    await P.writeCover(name, await blobToB64(data));
    st.uploaded[name] = 1;
    got++;
  }
  return got;
}

// ---------- sincronizzazione ----------
// Molte modifiche (voto, note, stato) non aggiornano l'ora di modifica della serie:
// la segno io appena noto il cambiamento, così nei conflitti vince davvero la modifica più recente.
// Solo per serie già sincronizzate: per quelle mai caricate conta l'ora che hanno.
const stamped = new Map();
function markLocalEdits(st) {
  const now = new Date().toISOString();
  for (const s of db.series) {
    if (!(s.id in st.hashes)) continue;
    const h = seriesHash(s);
    if (h !== st.hashes[s.id] && h !== stamped.get(s.id)) {
      if ((s.updatedAt || '') < now) s.updatedAt = now;
      stamped.set(s.id, h);
    }
  }
}

export async function syncNow() {
  if (!client || !session) return;
  if (running) { again = true; return; }
  running = true;
  setStatus({ state: 'syncing', message: '' });
  const uid = session.user.id;
  const st = ensureState();
  let changed = 0;
  markLocalEdits(st);
  try {
    // 1) scarico quello che è cambiato altrove (con 30 s di margine)
    const since = st.lastPull ? new Date(new Date(st.lastPull).getTime() - 30_000).toISOString() : null;
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      let q = client.from('series').select('id,data,deleted,updated_at').order('updated_at', { ascending: true }).range(from, from + PAGE - 1);
      if (since) q = q.gt('updated_at', since);
      const { data, error } = await q;
      if (error) throw error;
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    if (rows.length) {
      const r = applyRemote(db.series, rows, st);
      db.series = r.series;
      changed += r.changed;
      const last = rows[rows.length - 1].updated_at;
      if (!st.lastPull || last > st.lastPull) st.lastPull = last;
    }

    // impostazioni condivise
    const { data: srow, error: serr } = await client.from('user_settings').select('data,updated_at').maybeSingle();
    if (serr) throw serr;
    const localSettingsDirty = st.settingsHash !== null && settingsHash(db.settings) !== st.settingsHash;
    if (srow && srow.updated_at !== st.settingsAt && !localSettingsDirty) {
      Object.assign(db.settings, syncedSettings({ ...db.settings, ...srow.data }));
      st.settingsHash = settingsHash(db.settings);
      st.settingsAt = srow.updated_at;
      changed++;
    }

    // 2) carico le mie modifiche
    const plan = planPush(db.series, st);
    if (plan.upserts.length) {
      await uploadCovers(plan.upserts, uid, st);
      for (let i = 0; i < plan.upserts.length; i += 100) {
        const chunk = plan.upserts.slice(i, i + 100).map(s => ({ s, hash: seriesHash(s), data: JSON.parse(JSON.stringify(s)) }));
        const { error } = await client.from('series').upsert(chunk.map(c => ({ user_id: uid, id: c.s.id, data: c.data, deleted: false })), { onConflict: 'user_id,id' });
        if (error) throw error;
        for (const c of chunk) st.hashes[c.s.id] = c.hash;
      }
    }
    if (plan.deletes.length) {
      const { error } = await client.from('series').upsert(plan.deletes.map(id => ({ user_id: uid, id, data: {}, deleted: true })), { onConflict: 'user_id,id' });
      if (error) throw error;
      for (const id of plan.deletes) delete st.hashes[id];
    }
    if (st.settingsHash !== settingsHash(db.settings)) {
      const { data: saved, error } = await client.from('user_settings')
        .upsert({ user_id: uid, data: syncedSettings(db.settings) }, { onConflict: 'user_id' }).select('updated_at').maybeSingle();
      if (error) throw error;
      st.settingsHash = settingsHash(db.settings);
      st.settingsAt = saved?.updated_at || st.settingsAt;
    }

    // 3) copertine arrivate da altri dispositivi
    changed += await downloadMissingCovers(uid, st);

    commit({ fromSync: true, silent: !changed });
    if (changed) window.dispatchEvent(new Event('hondana:refresh'));
    setStatus({ state: 'ok', message: '', lastSync: new Date().toISOString() });
  } catch (e) {
    console.warn('Sincronizzazione non riuscita', e);
    commit({ fromSync: true, silent: true });
    setStatus({ state: navigator.onLine ? 'error' : 'offline', message: friendly(e) });
  } finally {
    running = false;
    if (again) { again = false; schedule(500); }
  }
}

// Quante serie ci sono nel cloud per questo account.
export async function remoteCount() {
  if (!client || !session) return null;
  const { count, error } = await client.from('series').select('id', { count: 'exact', head: true }).eq('deleted', false);
  return error ? null : count;
}

// Prova il server: risponde e il database è pronto?
export async function checkServer(url, key) {
  const c = window.supabase.createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.from('series').select('id', { head: true, count: 'exact' }).limit(1);
  if (error) throw new Error(friendly(error));
  return true;
}
