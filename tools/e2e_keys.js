// Prova: chiavi salvate mentre si scrive, pulsante "Prova", ricerca ISBN sul web, avvisi nell'aggiunta rapida.
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 30000) => { for (let t = 0; t < ms; t += 250) { const v = fn(); if (v) return v; await sleep(250); } return null; };
  const S = await import('./js/store.js');
  const log = {};
  location.hash = '#/settings'; await sleep(700);
  const g = document.querySelector('[data-key="geminiKey"]');
  g.value = '  AIzaFINTA-chiave-di-prova-123  ';
  g.dispatchEvent(new Event('input')); await sleep(700);           // nessun "change": salvata lo stesso
  log.salvataMentreScrivi = S.db.settings.geminiKey;
  log.statoChiave = document.querySelector('[data-status="geminiKey"]').innerText;
  document.querySelector('[data-test="gemini"]').click();
  await until(() => !document.querySelector('[data-test="gemini"]').disabled);
  log.provaGemini = document.querySelector('[data-status="geminiKey"]').innerText;
  const c = document.querySelector('[data-key="claudeKey"]');
  c.value = 'sk-ant-finta'; c.dispatchEvent(new Event('change'));
  document.querySelector('[data-test="claude"]').click();
  await until(() => !document.querySelector('[data-test="claude"]').disabled);
  log.provaClaude = document.querySelector('[data-status="claudeKey"]').innerText;

  const { searchEngine, lookupIsbn } = await import('./js/isbn.js');
  log.ricercaWeb = await searchEngine('9788869613166').catch(e => 'errore: ' + e.message);
  log.lookup = await lookupIsbn('9788869613166').then(r => ({ fonte: r.found?.source, titolo: r.found?.fullTitle, errori: r.errors }));

  // aggiunta rapida con AI senza chiave Claude: avviso visibile nella verifica
  S.db.settings.aiProvider = 'claude'; S.db.settings.claudeKey = '';
  const { openQuickAdd } = await import('./js/views/quickAdd.js');
  openQuickAdd({ mode: 'cover' }); await sleep(500);
  const cv = document.createElement('canvas'); cv.width = 300; cv.height = 450; cv.getContext('2d').fillRect(0, 0, 300, 450);
  const dt = new DataTransfer(); dt.items.add(new File([await new Promise(r => cv.toBlob(r, 'image/png'))], 'foto.png', { type: 'image/png' }));
  document.querySelector('[data-drop]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  await until(() => document.querySelector('.qa-review'));
  log.avvisoAI = document.querySelector('.qa-review .qa-note')?.innerText;
  return log;
})()
