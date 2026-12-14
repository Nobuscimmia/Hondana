(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (sel, ms = 20000) => { for (let t = 0; t < ms; t += 200) { const el = document.querySelector(sel); if (el) return el; await sleep(200); } return null; };
  const log = {};
  // apro la scheda di Berserk e il pulsante "Aggiungi in serie"
  const { db } = await import('./js/store.js');
  const b = db.series.find(s => s.title === 'Berserk');
  location.hash = '#/series/' + b.id; await sleep(500);
  document.querySelector('[data-quick]').click(); await sleep(400);
  log.prefilledNumber = document.querySelector('[data-num]').value;
  document.querySelector('[data-num]').value = '5';
  document.querySelector('[data-nophoto]').click();
  await until('.qa-review');
  log.candidates = [...document.querySelectorAll('.qa-cover')].map(c => c.innerText.replace(/\n/g, ' | '));
  log.status = document.querySelector('.qa-warn, .qa-ok')?.innerText;
  if (window.__SHOT_REVIEW) return log;
  document.querySelector('[data-save="close"]').click();
  await sleep(3000);
  log.vol5 = b.volumes[5];
  // vista copertine
  document.querySelector('[data-view="covers"]').click(); await sleep(300);
  log.coverCards = document.querySelectorAll('.vcard[data-vn]').length;
  log.cardsWithOwnCover = document.querySelectorAll('.vcard[data-vn]:not(.generic)').length;
  return log;
})()
