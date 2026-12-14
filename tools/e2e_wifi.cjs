// Prova del collegamento Wi-Fi con DUE Hondana aperti insieme sullo stesso PC:
//   A = il PC (dati di esempio, server su 127.0.0.1 così Windows non chiede niente al firewall)
//   B = fa la parte del telefono (HONDANA_LAN_ROLE=client, finestra stretta come un telefono)
// B si abbina scrivendo indirizzo e codice nel modulo, poi si controllano i due versi della
// sincronizzazione, le copertine, le cancellazioni e i rifiuti.
// Uso: node tools/e2e_wifi.cjs <cartella per gli screenshot>
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const electron = require('electron');

const root = path.join(__dirname, '..');
const shots = path.resolve(process.argv[2] || path.join(root, 'build', 'e2e'));
fs.mkdirSync(shots, { recursive: true });
const PORT = 47899;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

for (const p of ['wifiPC', 'wifiPhone']) fs.rmSync(path.join(process.env.APPDATA, 'Hondana-' + p), { recursive: true, force: true });

function run(name, env) {
  const child = spawn(electron, ['.'], { cwd: root, env: { ...process.env, ...env } });
  let out = '';
  const result = new Promise(resolve => {
    child.stdout.on('data', d => {
      out += d;
      const m = /JS_(RESULT|ERROR) (.*)/.exec(out);
      if (m) resolve(m[1] === 'RESULT' ? JSON.parse(m[2]) : { error: m[2] });
    });
  });
  child.stderr.on('data', d => { if (/Uncaught|TypeError|ReferenceError/.test(String(d))) process.stderr.write(`[${name}] ${d}`); });
  const exited = new Promise(resolve => child.on('exit', resolve));
  return { result, exited };
}

const PC_JS = `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const L = await import('./js/lan.js');
  const S = await import('./js/store.js');
  const P = await import('./js/platform.js');
  document.querySelector('[data-on]').click();
  // il codice come lo legge una persona sullo schermo (dopo che la pagina si è assestata)
  let code = null;
  for (let i = 0; i < 100 && !code; i++) { await sleep(100); const t = (document.querySelector('[data-code]')?.textContent || '').replace(/\\D/g, ''); if (t.length === 6) code = t; }
  await sleep(1200);
  const shown = (document.querySelector('[data-code]')?.textContent || '').replace(/\\D/g, '');
  if (shown !== code || L.currentPairing()?.code !== code) return { error: 'codice cambiato: schermo ' + code + ' -> ' + shown + ', PC ' + L.currentPairing()?.code };
  // quando il "telefono" ha fatto il primo giro, modifico una serie sul PC e le do una copertina nuova
  (async () => {
    for (let i = 0; i < 400; i++) { await sleep(100); if (L.hostDevices()[0]?.lastSync) break; }
    const s = S.db.series[1];
    S.updateSeries(s.id, { notes: 'scritto sul PC' });
    s.cover = await P.saveCoverData('${PNG}', s.id);
    S.commit();
  })();
  await sleep(300);
  return { code, qr: !!document.querySelector('[data-qr] svg'), series: S.db.series.length };
})()`;

const phoneJs = code => `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 20000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return null; };
  const L = await import('./js/lan.js');
  const S = await import('./js/store.js');
  const P = await import('./js/platform.js');
  const log = {};
  // il telefono ha già una serie sua, con copertina
  const mine = S.addSeries({ title: 'Solo sul telefono', category: 'manga', totalVolumes: 3 });
  mine.cover = await P.saveCoverData('${PNG}', mine.id);
  S.commit();
  // 1) abbinamento dal modulo (indirizzo + codice), prima con un codice sbagliato
  location.hash = '#/wifi'; await sleep(500);
  const f = document.querySelector('[data-manual]');
  log.formShown = !!f && !!document.querySelector('.pair-phone');
  f.host.value = '127.0.0.1:${PORT}'; f.code.value = '000 000';
  f.requestSubmit();
  await until(() => /sbagliato/i.test(document.querySelector('[data-msg]')?.textContent || ''), 8000);
  log.wrongCode = document.querySelector('[data-msg]').textContent;
  const f2 = document.querySelector('[data-manual]');
  f2.code.value = '${code.slice(0, 3)} ${code.slice(3)}';
  f2.requestSubmit();
  await until(() => L.isPaired() && L.getLanStatus().state === 'ok' && L.lastSyncAt());
  log.paired = L.isPaired();
  log.afterPair = { series: S.db.series.length, status: L.getLanStatus().state, result: L.getLanStatus().lastResult };
  if (!L.isPaired() || L.getLanStatus().state !== 'ok') {
    const st = L.getLanStatus();
    return { ...log, failed: { state: st.state, message: st.message, progress: st.progress, form: document.querySelector('[data-msg]')?.textContent, hash: location.hash } };
  }
  const token = L.peer().token;
  const pc = async p => (await P.lanFetch({ url: 'http://127.0.0.1:${PORT}' + p, token })).data;
  let st = await pc('/state');
  log.pcAfterPair = { series: st.series.length, hasMine: st.series.some(s => s.title === 'Solo sul telefono') };
  log.pcGotMyCover = (await pc('/covers')).names.includes(mine.cover.slice(6));
  // 2) modifica sul telefono -> arriva sul PC
  const t = S.db.series.find(s => s.title !== 'Solo sul telefono' && !s.rating);
  S.updateSeries(t.id, { rating: 4 });
  await L.syncNow();
  st = await pc('/state');
  log.pcRating = st.series.find(s => s.id === t.id)?.rating;
  // 3) modifica sul PC (nota + copertina) -> arriva sul telefono
  const got = await until(async () => { await L.syncNow(); return S.db.series.find(s => s.notes === 'scritto sul PC'); }, 15000);
  log.phoneGotPcNote = !!got;
  log.phoneGotPcCover = !!got && got.cover?.startsWith('local:') && (await P.listCovers()).includes(got.cover.slice(6));
  // 4) cancellata sul telefono -> sparisce dal PC
  await S.removeSeries(mine.id);
  await L.syncNow();
  st = await pc('/state');
  log.pcDeleted = !st.series.some(s => s.id === mine.id);
  log.sameCount = st.series.length === S.db.series.length;
  // 5) chiave sbagliata: il PC rifiuta
  log.badToken = (await P.lanFetch({ url: 'http://127.0.0.1:${PORT}/hello', token: 'chiave-falsa' })).status;
  log.final = L.getLanStatus().state;
  location.hash = '#/wifi'; await sleep(200); location.hash = '#/home'; await sleep(200); location.hash = '#/wifi';
  await sleep(400);
  log.view = document.querySelector('.acc-card')?.innerText.replace(/\\s+/g, ' ').slice(0, 220);
  return log;
})()`;

(async () => {
  const A = run('PC', {
    HONDANA_PROFILE: 'wifiPC', HONDANA_DEMO: '1', HONDANA_LAN_HOST: '127.0.0.1', HONDANA_LAN_PORT: String(PORT),
    HONDANA_ROUTE: '/wifi', HONDANA_SHOT: path.join(shots, 'wifi_pc.png'), HONDANA_SHOT_DELAY: '38000', HONDANA_JS: PC_JS,
  });
  const a = await A.result;
  console.log('PC:', JSON.stringify(a));
  if (!a.code) { console.log('ERRORE: nessun codice sul PC'); process.exit(1); }
  const B = run('telefono', {
    HONDANA_PROFILE: 'wifiPhone', HONDANA_LAN_ROLE: 'client', HONDANA_SIZE: '400x860',
    HONDANA_SHOT: path.join(shots, 'wifi_phone.png'), HONDANA_SHOT_DELAY: '30000', HONDANA_JS: phoneJs(a.code),
  });
  const b = await B.result;
  console.log('TELEFONO:', JSON.stringify(b, null, 1));
  await Promise.all([A.exited, B.exited]);
  const ok = b.paired && b.pcAfterPair?.hasMine && b.pcGotMyCover && b.pcRating === 4 && b.phoneGotPcNote && b.phoneGotPcCover && b.pcDeleted && b.sameCount && b.badToken === 401 && /sbagliato/i.test(b.wrongCode || '');
  console.log(ok ? 'TUTTO OK' : 'QUALCOSA NON VA');
  process.exit(ok ? 0 : 1);
})();
