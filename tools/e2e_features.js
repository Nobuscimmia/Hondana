// Prova delle funzioni nuove (Electron, profilo con dati di esempio).
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const S = await import('./js/store.js');
  const M = await import('./js/core/model.js');
  const log = {};
  const shot = n => window.hondana.devShot('f-' + n);
  const by = t => S.db.series.find(s => s.title === t);

  // 1) Home: promemoria
  location.hash = '#/home'; await sleep(700);
  log.promemoria = [...document.querySelectorAll('.remind b')].map(b => b.innerText);
  await shot('home');

  // 2) Uscite: "Preso" fa avanzare la prossima uscita
  location.hash = '#/releases'; await sleep(700);
  await shot('releases');
  const dd = by('Dylan Dog');
  const before = { ...dd.nextRelease };
  document.querySelector(`[data-got="${dd.id}"]`)?.click(); await sleep(500);
  log.uscita = { prima: before, dopo: dd.nextRelease, preso459: !!dd.volumes[459]?.owned };

  // 3) Prestiti: restituito
  location.hash = '#/loans'; await sleep(700);
  await shot('loans');
  const ber = by('Berserk');
  document.querySelector(`[data-back="${ber.id}"]`)?.click(); await sleep(400);
  log.prestito = { restituito: !ber.volumes[3].loan, rimasti: M.loanList(S.db.series).length };

  // 4) Obiettivo e diario
  S.db.settings.readingGoal = 300; S.commit();
  location.hash = '#/diary'; await sleep(700);
  log.diario = { gruppi: document.querySelectorAll('.diary-row').length, obiettivo: document.querySelector('.goal-main b')?.innerText };
  await shot('diary');

  // 5) Scheda serie su PC (nuova disposizione) e statistiche
  location.hash = '#/series/' + by('Dylan Dog').id; await sleep(800);
  log.serieExtra = document.querySelector('.detail-extra')?.innerText.replace(/\n/g, ' ');
  await shot('series');
  location.hash = '#/stats'; await sleep(700);
  document.querySelector('[data-m=read]')?.click(); await sleep(500);
  log.statLetture = document.querySelector('.panel-head h2')?.innerText;
  await shot('stats');

  // 6) Importazione da CSV
  const { showPreview } = await import('./js/views/importTable.js');
  const { parseCsv } = await import('./js/core/importing.js');
  const csv = 'Serie;Editore;Numeri posseduti;Tipo\nVagabond;Planet Manga;1-10;manga\nBerserk;Planet Manga;31-33;manga\nZagor;Sergio Bonelli Editore;1-5;fumetti';
  const n0 = S.db.series.length;
  showPreview('prova.csv', parseCsv(csv), () => {}); await sleep(500);
  await shot('import');
  log.importColonne = [...document.querySelectorAll('.import-modal [data-col]')].map(s => s.value);
  document.querySelector('.import-modal [data-go]').click(); await sleep(400);
  log.import = { nuove: S.db.series.length - n0, berserk: M.ownedNumbers(by('Berserk')).slice(-3), zagor: by('Zagor')?.category };

  // 7) Excel vero: costruisco uno .xlsx (zip compresso) e lo rileggo
  const { readXlsx } = await import('./js/xlsx.js');
  const enc = new TextEncoder();
  const deflate = async txt => new Uint8Array(await new Response(new Blob([enc.encode(txt)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const files = {
    'xl/workbook.xml': '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Fumetti" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="x"/></Relationships>',
    'xl/sharedStrings.xml': '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Titolo</t></si><si><t>Posseduti</t></si><si><t>One Punch-Man</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>12</v></c></row></sheetData></worksheet>',
  };
  const parts = [], central = [];
  let offset = 0;
  for (const [name, txt] of Object.entries(files)) {
    const data = await deflate(txt), nm = enc.encode(name);
    const local = new Uint8Array(30 + nm.length); const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, 8, true); lv.setUint32(18, data.length, true); lv.setUint16(26, nm.length, true); local.set(nm, 30);
    const cen = new Uint8Array(46 + nm.length); const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, 8, true); cv.setUint32(20, data.length, true); cv.setUint16(28, nm.length, true); cv.setUint32(42, offset, true); cen.set(nm, 46);
    parts.push(local, data); central.push(cen); offset += local.length + data.length;
  }
  const cenSize = central.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(10, central.length, true); ev.setUint32(12, cenSize, true); ev.setUint32(16, offset, true);
  const zip = await new Blob([...parts, ...central, end]).arrayBuffer();
  log.excel = await readXlsx(zip);
  return log;
})()
