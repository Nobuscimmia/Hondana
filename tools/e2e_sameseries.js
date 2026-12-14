// Test "stessa serie": autori ed editore presi dalla serie che hai già, titoli imparati.
// Uso: HONDANA_PROFILE=<nuovo> HONDANA_DEMO=1 HONDANA_SHOT=<file.png> HONDANA_SHOT_DELAY=30000 HONDANA_JS="$(cat tools/e2e_sameseries.js)"
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 20000) => { for (let t = 0; t < ms; t += 150) { const v = fn(); if (v) return v; await sleep(150); } return null; };
  const $ = s => document.querySelector(s);
  const log = {};
  const S = await import('./js/store.js');
  const { openSeriesForm } = await import('./js/views/seriesForm.js');
  const { openQuickAdd } = await import('./js/views/quickAdd.js');
  const set = (el, v, ev = 'change') => { el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); };

  // 1) Nuova serie a mano: "Berserk Deluxe" prende i dati di Berserk
  openSeriesForm({ initial: { category: 'manga', title: '' }, isNew: true, onSave: d => { log.formSaved = d; } });
  await sleep(300);
  const f = $('.series-form');
  set(f.title, 'Berserk Deluxe');
  log.form1 = { authors: f.authors.value, publisher: f.publisher.value, note: $('[data-fill-note]').hidden ? '' : $('[data-fill-note]').innerText };
  if (window.__STOP === 'form') return log;
  // cambio idea: un titolo che non ho -> i campi messi da me si svuotano
  set(f.title, 'Vagabond');
  log.form2 = { authors: f.authors.value, publisher: f.publisher.value, noteHidden: $('[data-fill-note]').hidden };
  // scrivo io gli autori: restano miei, l'editore arriva dalla serie
  set(f.authors, 'Autore scritto da me', 'input');
  set(f.title, 'Monster');
  log.form3 = { authors: f.authors.value, publisher: f.publisher.value, note: $('[data-fill-note]').innerText };
  // due opere con titoli simili (Batman / Absolute Batman): ognuna prende i suoi dati
  f.authors.value = ''; f.publisher.value = '';
  set(f.title, 'Absolute Batman Deluxe');
  log.form4 = { authors: f.authors.value, publisher: f.publisher.value };
  set(f.title, 'Batman Deluxe');
  log.form5 = { authors: f.authors.value, publisher: f.publisher.value };
  $('.modal [data-cancel]').click();
  await sleep(300);

  // 2) Aggiunta rapida, un'altra edizione: "Berserk Deluxe" -> Nuova serie con autori ed editore di Berserk
  const code = (c, title, n) => (async () => {
    openQuickAdd({ mode: 'barcode' });
    await sleep(300);
    $('[data-code]').value = c;
    $('[data-code-go]').click();
    await until(() => $('.qa-review'));
    set($('[data-f="series_title"]'), title);
    $('.qa [data-n]').value = String(n);
    $('[data-research]').click();
    await sleep(600);
    await until(() => $('.qa-review') && !$('.qa-busy'));
  })();
  await code('761941200015', 'Berserk Deluxe', 3);
  log.qa1 = { serie: $('[data-series]').selectedOptions[0].innerText, notes: [...document.querySelectorAll('.qa-note')].map(n => n.innerText) };
  set($('[data-series]'), '__new');
  await sleep(600);
  await until(() => $('.qa-review') && !$('.qa-busy'));
  log.qa2 = {
    serie: $('[data-series]').selectedOptions[0].innerText,
    authors: $('[data-f="authors"]')?.value, publisher: $('[data-f="publisher"]')?.value,
    notes: [...document.querySelectorAll('.qa-note')].map(n => n.innerText),
  };
  if (window.__STOP === 'qa_new') return log;
  $('[data-save="close"]').click();
  await sleep(2500);
  const nb = S.db.series.find(s => s.title === 'Berserk Deluxe');
  log.qaSaved = nb && { authors: nb.authors, publisher: nb.publisher, owned: Object.keys(nb.volumes).filter(k => nb.volumes[k].owned), barcodes: nb.barcodes };

  // 3) Titolo diverso scelto a mano: lo ricorda e la volta dopo riconosce la serie da sola
  await code('761941300014', 'Chensò Man', 7);
  log.qa3 = { serie: $('[data-series]').selectedOptions[0].innerText };
  const cm = S.db.series.find(s => s.title === 'Chainsaw Man');
  set($('[data-series]'), cm.id);
  await sleep(600);
  await until(() => $('.qa-review') && !$('.qa-busy'));
  log.qa4 = { notes: [...document.querySelectorAll('.qa-note')].map(n => n.innerText), from: $('.qa-isbn')?.innerText };
  if (window.__STOP === 'qa_alias') return log;
  $('[data-save="close"]').click();
  await sleep(2500);
  log.aliases = cm.aliases;
  await code('761941400013', 'chenso man', 8);
  log.qa5 = { serie: $('[data-series]').selectedOptions[0].innerText, ok: $('.qa-ok')?.innerText };
  $('[data-close-qa]').click();
  return log;
})()
