// Test del codice a barre su PC (Electron): lettura da immagine, ISBN, testata da edicola.
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 25000) => { for (let t = 0; t < ms; t += 200) { const v = fn(); if (v) return v; await sleep(200); } return null; };
  const log = {};
  const { decodeImage } = await import('./js/barcodeScan.js');
  const { openQuickAdd } = await import('./js/views/quickAdd.js');
  const S = await import('./js/store.js');

  // 1) immagine di un EAN-13 generata con ZXing, poi letta
  // disegno un EAN-13 secondo lo standard (codifiche L/G/R e parità dalla prima cifra)
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const G = L.map(p => [...p].map(b => b === '1' ? '0' : '1').reverse().join(''));
  const R = L.map(p => [...p].map(b => b === '1' ? '0' : '1').join(''));
  const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const ean = '9781569319017';
  let bits = '101';
  for (let i = 1; i <= 6; i++) bits += (PAR[+ean[0]][i - 1] === 'L' ? L : G)[+ean[i]];
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += R[+ean[i]];
  bits += '101';
  const c = document.createElement('canvas'); c.width = 95 * 6 + 120; c.height = 320;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  [...bits].forEach((b, i) => { if (b === '1') g.fillRect(60 + i * 6, 30, 6, 260); });
  log.letturaImmagine = await decodeImage(c.toDataURL('image/png'));

  // 2) ISBN scritto a mano -> scheda precompilata
  openQuickAdd({ mode: 'barcode' });
  await sleep(400);
  const code = document.querySelector('[data-code]');
  code.value = '9781569319017';
  document.querySelector('[data-code-go]').click();
  await until(() => document.querySelector('.qa-review'));
  log.isbn = {
    titoloTrovato: document.querySelector('.qa-isbn')?.innerText,
    serie: document.querySelector('[data-series]')?.selectedOptions[0]?.innerText,
    numero: document.querySelector('.qa [data-n]')?.value,
    copertine: [...document.querySelectorAll('.qa-cover')].map(x => x.innerText.replace(/\n/g, ' | ')).slice(0, 4),
  };
  document.querySelector('[data-close-qa]').click();
  await sleep(400);

  // 3) Dylan Dog da edicola: prima volta la associo, la seconda la riconosce da sola
  const dd = S.db.series.find(s => s.title === 'Dylan Dog');
  openQuickAdd({ mode: 'barcode' });
  await sleep(400);
  document.querySelector('[data-code]').value = '977031784700110459';
  document.querySelector('[data-code-go]').click();
  await until(() => document.querySelector('.qa-review'));
  log.edicola1 = { nota: !!document.querySelector('.qa-review .qa-note'), numero: document.querySelector('.qa [data-n]').value };
  const sel = document.querySelector('[data-series]');
  sel.value = dd.id; sel.dispatchEvent(new Event('change'));
  await until(() => document.querySelector('.qa-review [data-series]')?.value === dd.id);
  document.querySelector('[data-save="next"]').click();
  await until(() => document.querySelector('[data-code]'));
  log.edicola1.salvato459 = !!dd.volumes[459]?.owned;
  log.edicola1.codiceRicordato = (dd.barcodes || []).join(',');
  document.querySelector('[data-code]').value = '977031784700110460';
  document.querySelector('[data-code-go]').click();
  await until(() => document.querySelector('.qa-review'));
  log.edicola2 = {
    serie: document.querySelector('.qa-ok, .qa-warn')?.innerText,
    numero: document.querySelector('.qa [data-n]').value,
  };
  return log;
})()
