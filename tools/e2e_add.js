(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const log = {};
  document.querySelector('.sidebar [data-add]').click(); await sleep(300);
  const q = document.querySelector('.add-modal [data-q]');
  q.value = 'Vagabond'; q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  for (let i = 0; i < 40 && !document.querySelector('.result'); i++) await sleep(250);
  const r = document.querySelector('.result');
  log.firstResult = r?.innerText.replace(/\n/g, ' | ');
  r.click(); await sleep(300);
  const f = document.querySelector('.series-form');
  log.form = { title: f.title.value, authors: f.authors.value, tot: f.totalVolumes.value, status: f.pubStatus.value, cover: !!f.coverUrl.value };
  f.owned.value = '1-20, 25'; f.read.value = '1-12'; f.publisher.value = 'Planet Manga';
  document.querySelector('.form-modal [data-save]').click(); await sleep(800);
  log.hash = location.hash;
  log.stats = document.querySelector('[data-stats]')?.innerText.replace(/\n/g, ' ');
  log.cells = { owned: document.querySelectorAll('.vol.owned').length, read: document.querySelectorAll('.vol.read').length, all: document.querySelectorAll('.vol[data-n]').length };
  log.reading = document.querySelector('[data-reading]').value;
  document.querySelector('.vol[data-n="21"]').click(); await sleep(50);
  document.querySelector('.vol[data-n="23"]').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); await sleep(50);
  log.afterShiftClick = document.querySelectorAll('.vol.owned, .vol.read').length;
  for (let i = 0; i < 30 && !document.querySelector('.detail-cover img'); i++) await sleep(250);
  log.coverSrc = document.querySelector('.detail-cover img')?.src.slice(0, 40);
  log.modals = document.querySelectorAll('.modal-wrap').length;
  return log;
})()
