// Test "versioni dello stesso numero": n. 1 Regular + Variant + Limited, prezzo nell'aggiunta rapida.
// Uso: HONDANA_PROFILE=<nuovo> HONDANA_DEMO=1 HONDANA_SHOT=<file.png> HONDANA_SHOT_DELAY=45000 HONDANA_JS="$(cat tools/e2e_versions.js)"
// Per gli screenshot: window.__STOP = 'editor' | 'grid' | 'covers' | 'qa' | 'stats'
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 25000) => { for (let t = 0; t < ms; t += 150) { const v = fn(); if (v) return v; await sleep(150); } return null; };
  const $ = (q, el = document) => el.querySelector(q);
  const $$ = (q, el = document) => [...el.querySelectorAll(q)];
  const type = (el, v, ev = 'input') => { el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); };
  const log = {};
  const S = await import('./js/store.js');
  const { openQuickAdd } = await import('./js/views/quickAdd.js');
  const s = S.db.series.find(x => x.title === 'Absolute Batman');

  // 1) scheda del n. 1: aggiungo Variant (6 €) e Limited (25 €, vale 40 €)
  location.hash = '#/series/' + s.id; await sleep(600);
  $('[data-grid] [data-n="1"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await until(() => $('[data-addver]'));
  log.emptyHint = !!$('.ver-empty');
  $('[data-addver]').click();
  let row = $$('.ver-row').at(-1);
  log.firstSuggested = $('[data-k=label]', row).value;
  type($('[data-k=price]', row), '6');
  $('[data-addver]').click();
  row = $$('.ver-row').at(-1);
  log.secondSuggested = $('[data-k=label]', row).value;
  type($('[data-k=label]', row), 'Limited');
  type($('[data-k=price]', row), '25');
  type($('[data-k=value]', row), '40');
  if (window.__STOP === 'editor') return log;
  $('.modal [data-ok]').click();
  await sleep(500);
  log.saved = (s.volumes[1].versions || []).map(x => [x.label, x.price, x.value ?? null]);
  log.badge = $('[data-grid] [data-n="1"] .vol-x')?.textContent;
  log.statsLabel = $$('[data-stats] .stat-ring label')[0]?.textContent;
  if (window.__STOP === 'grid') return log;

  // 2) vista copertine: una scheda per versione
  $('[data-view="covers"]').click(); await sleep(400);
  log.coverCards1 = $$('[data-vn="1"]').map(c => $('.vcard-ver', c)?.textContent || '(nessuna etichetta)');
  if (window.__STOP === 'covers') return log;
  $('[data-view="grid"]').click(); await sleep(300);

  // 3) aggiunta rapida in serie: n. 2 Variant a 7 €
  openQuickAdd({ series: s });
  await sleep(400);
  $('[data-num]').value = '2';
  $('[data-nophoto]').click();
  await until(() => $('.qa-review') && !$('.qa-busy'));
  log.qaStatusRegular = $('[data-status]').innerText.replace(/\s+/g, ' ');
  type($('[data-f="version"]'), 'Variant');
  log.qaStatusVariant = $('[data-status]').innerText.replace(/\s+/g, ' ');
  type($('[data-f="price"]'), '7', 'change');
  log.qaPricePlaceholder = $('[data-f="price"]').placeholder;
  if (window.__STOP === 'qa') return log;
  $('[data-save="close"]').click();
  await sleep(2500);
  log.vol2 = { main: s.volumes[2].variant ?? 'Regular', versions: (s.volumes[2].versions || []).map(x => [x.label, x.price]) };

  // 4) numero che non ho, solo la Limited: diventa la copia principale, col prezzo
  openQuickAdd({ series: s });
  await sleep(400);
  $('[data-num]').value = '9';
  $('[data-nophoto]').click();
  await until(() => $('.qa-review') && !$('.qa-busy'));
  type($('[data-f="version"]'), 'Limited');
  log.qaStatusNew = $('[data-status]').innerText.replace(/\s+/g, ' ');
  type($('[data-f="price"]'), '12,50', 'change');
  $('[data-save="close"]').click();
  await sleep(2500);
  log.vol9 = { variant: s.volumes[9]?.variant, price: s.volumes[9]?.price };

  // 5) clic che toglierebbe il n. 1: chiede prima (e annullando resta tutto)
  location.hash = '#/library'; await sleep(300);
  location.hash = '#/series/' + s.id; await sleep(600);
  $('[data-grid] [data-n="1"]').click(); await sleep(200);   // posseduto -> letto
  $('[data-grid] [data-n="1"]').click(); await sleep(400);   // letto -> mancante?
  log.confirmAsked = $$('.confirm-text').map(x => x.textContent)[0] || null;
  $('[data-no]')?.click(); await sleep(300);
  log.stillThere = (s.volumes[1]?.versions || []).length;

  // 6) statistiche
  const { globalStats, seriesStats } = await import('./js/core/model.js');
  const g = globalStats(S.db);
  const st = seriesStats(s, S.db.settings);
  log.stats = { versions: g.versions, seriesVersions: st.versions, seriesSpent: st.spent };
  location.hash = '#/stats'; await sleep(600);
  log.statsTile = $$('.stat-tiles .tile')[1]?.innerText.replace(/\s+/g, ' ');
  if (window.__STOP === 'stats') return log;
  return log;
})()
