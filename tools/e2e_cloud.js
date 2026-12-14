// Test della sincronizzazione contro un finto Supabase in memoria (nessuna rete).
// Uso: HONDANA_PROFILE=cloudtest HONDANA_DEMO=1 HONDANA_JS="$(cat tools/e2e_cloud.js)" ...
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let clock = Date.parse('2026-11-09T10:00:00Z');
  const tick = () => new Date(clock += 7).toISOString();

  // ---------- finto Supabase ----------
  const server = { series: new Map(), settings: null, files: new Map(), listeners: [], users: { 'test@hondana.it': 'segreta1' } };
  const notify = () => server.listeners.forEach(cb => setTimeout(() => cb({}), 10));
  server.edit = (id, fn) => { const r = server.series.get(id); fn(r); r.updated_at = tick(); notify(); };
  server.insert = (row) => { server.series.set(row.id, { user_id: 'u1', deleted: false, ...row, updated_at: tick() }); notify(); };

  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select'; }
    select(_c, o) { if (this.op !== 'upsert') this.op = 'select'; this.head = o?.head; return this; }
    order() { return this; } limit() { return this; }
    range(a, b) { this.r = [a, b]; return this; }
    gt(c, v) { this.f.push(x => x[c] > v); return this; }
    eq(c, v) { this.f.push(x => x[c] === v); return this; }
    maybeSingle() { this.single = true; return this; }
    upsert(rows) { this.op = 'upsert'; this.rows = [].concat(rows); return this; }
    then(res, rej) { try { res(this.run()); } catch (e) { rej(e); } }
    run() {
      const clone = o => JSON.parse(JSON.stringify(o));
      if (this.t === 'series') {
        if (this.op === 'upsert') { this.rows.forEach(r => server.series.set(r.id, { ...clone(r), updated_at: tick() })); server.pushes = (server.pushes || 0) + 1; return { data: null, error: null }; }
        let rows = [...server.series.values()].filter(x => this.f.every(fn => fn(x))).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
        if (this.head) return { count: rows.length, data: null, error: null };
        if (this.r) rows = rows.slice(this.r[0], this.r[1] + 1);
        return { data: clone(rows), error: null };
      }
      if (this.op === 'upsert') { server.settings = { data: clone(this.rows[0].data), updated_at: tick() }; return { data: { updated_at: server.settings.updated_at }, error: null }; }
      return { data: server.settings ? clone(server.settings) : null, error: null };
    }
  }
  let session = null, authCb = () => {};
  window.supabase = {
    createClient: () => ({
      auth: {
        getSession: async () => ({ data: { session } }),
        onAuthStateChange: cb => { authCb = cb; return { data: { subscription: { unsubscribe() {} } } }; },
        signInWithPassword: async ({ email, password }) => server.users[email] === password
          ? (session = { user: { id: 'u1', email } }, authCb('SIGNED_IN', session), { data: { session }, error: null })
          : { data: {}, error: { message: 'Invalid login credentials' } },
        signUp: async () => ({ data: { session: null }, error: null }),
        signOut: async () => { session = null; authCb('SIGNED_OUT', null); return { error: null }; },
      },
      from: t => new Q(t),
      channel: () => ({ on(_a, _b, cb) { server.listeners.push(cb); return this; }, subscribe() { return this; } }),
      removeChannel: async () => { server.listeners = []; },
      storage: { from: () => ({
        upload: async (p, blob) => { server.files.set(p, blob); return { error: null }; },
        download: async p => server.files.has(p) ? { data: server.files.get(p), error: null } : { data: null, error: { message: 'Object not found' } },
      }) },
    }),
  };

  // ---------- test ----------
  const C = await import('./js/cloud.js');
  const S = await import('./js/store.js');
  const P = await import('./js/platform.js');
  const db = () => S.db;
  const waitOk = async () => { for (let i = 0; i < 100; i++) { await sleep(100); if (C.getStatus().state === 'ok' || C.getStatus().state === 'error') return C.getStatus().state; } return 'timeout'; };
  const log = {};
  const check = (name, cond, extra) => { log[name] = cond ? 'OK' : `FALLITO ${extra ?? ''}`; };

  // copertina locale su una serie, per provare il caricamento dei file
  const op = db().series.find(s => s.title === 'One Piece');
  const c = document.createElement('canvas'); c.width = 200; c.height = 300;
  const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 200, 300);
  op.cover = await P.saveCoverData(c.toDataURL('image/jpeg', 0.9), op.id);

  db().settings.cloudUrl = 'https://finto.supabase.co';
  db().settings.cloudKey = 'sb_publishable_finta_chiave_di_prova';
  await C.initCloud();
  check('1 avvio senza accesso', C.getStatus().state === 'signedOut', C.getStatus().state);

  let bad = await C.signIn('test@hondana.it', 'sbagliata').catch(e => e.message);
  check('2 password sbagliata', bad === 'Email o password sbagliate', bad);

  await C.signIn('test@hondana.it', 'segreta1');
  check('3 chiede se unire i dati locali', C.needsChoice());
  await C.connect({ keepLocal: true });
  check('4 primo caricamento', (await waitOk()) === 'ok' && server.series.size === 10, `${C.getStatus().state} ${C.getStatus().message} righe=${server.series.size}`);
  check('5 copertina caricata nel cloud', server.files.has(`u1/${op.cover.slice(6)}`));
  check('6 impostazioni caricate', server.settings?.data?.currency === '€');

  // il "telefono" modifica One Piece
  server.edit(op.id, r => { r.data.notes = 'scritto dal telefono'; r.data.updatedAt = new Date(Date.now() + 60000).toISOString(); });
  await sleep(1200); await waitOk();
  check('7 modifica dal telefono arriva', S.getSeries(op.id)?.notes === 'scritto dal telefono', S.getSeries(op.id)?.notes);

  // il "telefono" cancella Tex
  const tex = db().series.find(s => s.title === 'Tex');
  server.edit(tex.id, r => { r.deleted = true; r.data = {}; });
  await sleep(1200); await waitOk();
  check('8 cancellazione dal telefono arriva', !S.getSeries(tex.id));

  // modifica locale -> va nel cloud
  const ber = db().series.find(s => s.title === 'Berserk');
  ber.rating = 2; S.commit();
  await sleep(3200); await waitOk();
  check('9 modifica locale caricata', server.series.get(ber.id)?.data.rating === 2, server.series.get(ber.id)?.data.rating);

  // cancellazione locale -> tombstone nel cloud
  const mon = db().series.find(s => s.title === 'Monster');
  await S.removeSeries(mon.id);
  await sleep(3200); await waitOk();
  check('10 cancellazione locale nel cloud', server.series.get(mon.id)?.deleted === true);

  // il "telefono" aggiunge una serie con copertina
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  server.files.set('u1/tel123-abc.png', blob);
  server.insert({ id: 'tel123', data: { id: 'tel123', title: 'Dragon Ball', category: 'manga', cover: 'local:tel123-abc.png', volumes: { 1: { owned: true } }, createdAt: tick(), updatedAt: tick() } });
  await sleep(1200); await waitOk();
  const files = await P.listCovers();
  check('11 serie nuova dal telefono', S.getSeries('tel123')?.title === 'Dragon Ball');
  check('12 copertina scaricata dal cloud', files.includes('tel123-abc.png'));

  // impostazioni cambiate sul telefono
  server.settings = { data: { currency: '$', defaultPrice: db().settings.defaultPrice }, updated_at: tick() };
  await C.syncNow(); await waitOk();
  check('13 valuta dal telefono', db().settings.currency === '$', db().settings.currency);

  // nessun caricamento inutile quando non cambia niente
  const before = server.pushes;
  await C.syncNow(); await waitOk();
  check('14 nessun invio inutile', server.pushes === before, `${before} -> ${server.pushes}`);

  // conflitto: modificata in entrambi. Prima vince il PC (modifica più recente)...
  const cs = db().series.find(s => s.title === 'Saga');
  server.edit(cs.id, r => { r.data.notes = 'telefono prima'; r.data.updatedAt = new Date(Date.now() - 5000).toISOString(); });
  cs.notes = 'PC dopo';
  await C.syncNow(); await waitOk();
  check('15a conflitto: vince il PC (più recente)', S.getSeries(cs.id).notes === 'PC dopo' && server.series.get(cs.id).data.notes === 'PC dopo', `${S.getSeries(cs.id).notes} / ${server.series.get(cs.id).data.notes}`);
  // ...poi il telefono modifica dopo il PC e vince lui
  S.getSeries(cs.id).notes = 'PC di nuovo';
  server.edit(cs.id, r => { r.data.notes = 'telefono dopo'; r.data.updatedAt = new Date(Date.now() + 60000).toISOString(); });
  await C.syncNow(); await waitOk();
  check('15b conflitto: vince il telefono (più recente)', S.getSeries(cs.id).notes === 'telefono dopo', S.getSeries(cs.id).notes);

  if (window.__KEEP) { location.hash = '#/account'; await sleep(1500); return log; }
  const n = db().series.length;
  await C.signOut();
  check('16 uscita: dati restano sul PC', db().series.length === n && C.getStatus().state === 'signedOut');
  log.stato = C.getStatus().message || C.getStatus().state;
  return log;
})()
