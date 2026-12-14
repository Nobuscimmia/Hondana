// Viste elenco: Mancanti (lista della spesa), Da leggere, Wishlist.
import { db, commit } from '../store.js';
import { esc, coverHtml, toast, catBadge } from '../ui.js';
import { icon } from '../icons.js';
import { CATEGORIES, CAT_IDS, seriesStats, formatRanges, formatMoney, sortSeries, setVolumes, ownedNumbers, releaseList, loanList, readingLog, today, lastMonths } from '../core/model.js';
import { saveText, shareText, isAndroid } from '../platform.js';
import { promptDialog } from '../ui.js';
import { cardHtml, emptyState } from './common.js';
import { openAddSeries } from './addSeries.js';

let missCat = 'all';

export function renderMissing(root, _p, refresh) {
  const cur = db.settings.currency;
  const items = sortSeries(db.series.filter(s => s.trackMissing && !s.wishlist && (missCat === 'all' || s.category === missCat)), 'title')
    .map(s => ({ s, st: seriesStats(s, db.settings) }))
    .filter(x => x.st.missing.length);
  const total = items.reduce((a, x) => a + x.st.missing.length, 0);
  const cost = items.reduce((a, x) => a + x.st.missingCost, 0);

  const listText = () => items.map(({ s, st }) =>
    `${s.title}${s.edition ? ` (${s.edition})` : ''} — ${CATEGORIES[s.category].short} ${formatRanges(st.missing)}`).join('\n');

  root.innerHTML = `
  <div class="view-pad">
    <div class="page-head">
      <div><h1>Mancanti</h1><p class="muted">La tua lista della spesa: i buchi nelle serie che segui.</p></div>
      <div class="head-actions">
        <button class="btn ghost" data-copy ${items.length ? '' : 'disabled'}>${icon('share')} Condividi</button>
        <button class="btn ghost" data-export ${items.length ? '' : 'disabled'}>${icon('download')} Esporta .txt</button>
      </div>
    </div>
    <div class="tabs">
      <button class="tab ${missCat === 'all' ? 'on' : ''}" data-cat="all">Tutto</button>
      ${CAT_IDS.map(c => `<button class="tab tab-${c} ${missCat === c ? 'on' : ''}" data-cat="${c}">${icon(c, 15)} ${esc(CATEGORIES[c].label)}</button>`).join('')}
    </div>
    ${items.length ? `
      <div class="summary-strip">
        <div><b>${total.toLocaleString('it-IT')}</b><span>numeri mancanti</span></div>
        <div><b>${items.length}</b><span>serie incomplete</span></div>
        <div><b>${formatMoney(cost, cur)}</b><span>costo stimato</span></div>
      </div>
      <div class="miss-rows">
        ${items.map(({ s, st }) => `
          <div class="miss-row">
            <a href="#/series/${s.id}">${coverHtml(s, 'mini')}</a>
            <div class="miss-main">
              <a class="row-title" href="#/series/${s.id}">${esc(s.title)}</a>
              <div class="row-sub">${catBadge(s.category)}<span>${esc([s.publisher, s.edition].filter(Boolean).join(' · '))}</span></div>
              <div class="miss-nums">${esc(CATEGORIES[s.category].short)} ${esc(formatRanges(st.missing))}</div>
            </div>
            <div class="miss-side">
              <b>${st.missing.length}</b><span>${formatMoney(st.missingCost, cur)}</span>
              <button class="btn sm" data-got="${s.id}" title="Segna come preso il primo mancante">${icon('check', 14)} Preso ${esc(CATEGORIES[s.category].short)} ${st.missing[0]}</button>
            </div>
          </div>`).join('')}
      </div>`
    : emptyState({ title: 'Nessun mancante', text: 'Le serie che segui sono complete fin dove sono uscite. Quando escono nuovi numeri, aggiungili dalla scheda della serie.', art: 'checkCircle' })}
  </div>`;

  root.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { missCat = b.dataset.cat; refresh(); });
  root.querySelector('[data-copy]').onclick = () => share('Mi mancano', listText());
  root.querySelector('[data-export]').onclick = async () => {
    const p = await saveText(`Hondana — mancanti al ${new Date().toLocaleDateString('it-IT')}\n\n${listText()}\n`, 'Hondana-mancanti.txt', 'txt');
    if (p) toast('Lista esportata');
  };
  root.querySelectorAll('[data-got]').forEach(b => b.onclick = () => {
    const s = db.series.find(x => x.id === b.dataset.got);
    const n = seriesStats(s, db.settings).missing[0];
    setVolumes(s, [n], { owned: true }, db.settings);
    commit();
    toast(`${s.title} ${CATEGORIES[s.category].short} ${n} aggiunto`);
    refresh();
  });
}

export function renderToRead(root, _p, refresh) {
  const items = sortSeries(db.series, 'updated')
    .map(s => ({ s, st: seriesStats(s, db.settings) }))
    .filter(x => x.st.unread > 0)
    .sort((a, b) => (b.s.readingStatus === 'reading') - (a.s.readingStatus === 'reading'));
  const total = items.reduce((a, x) => a + x.st.unread, 0);

  root.innerHTML = `
  <div class="view-pad">
    <div class="page-head"><div><h1>Da leggere</h1><p class="muted">${total.toLocaleString('it-IT')} numeri che hai sullo scaffale ma non hai ancora letto.</p></div></div>
    ${items.length ? `<div class="miss-rows">${items.map(({ s, st }) => {
      const unread = ownedNumbers(s).filter(n => !s.volumes[n].read);
      const u = CATEGORIES[s.category];
      return `<div class="miss-row">
        <a href="#/series/${s.id}">${coverHtml(s, 'mini')}</a>
        <div class="miss-main">
          <a class="row-title" href="#/series/${s.id}">${esc(s.title)}</a>
          <div class="row-sub">${catBadge(s.category)}<span>${st.ownedRead}/${st.owned} letti</span></div>
          <div class="bar"><span style="width:${(st.readPct * 100).toFixed(1)}%;background:var(--ok)"></span></div>
          <div class="miss-nums">Da leggere: ${esc(u.short)} ${esc(formatRanges(unread))}</div>
        </div>
        <div class="miss-side"><div class="side-count"><b>${st.unread}</b><span>da leggere</span></div>
          <button class="btn sm primary" data-read="${s.id}" data-n="${st.nextToRead}">${icon('check', 14)} Letto ${esc(u.short)} ${st.nextToRead}</button></div>
      </div>`;
    }).join('')}</div>`
    : emptyState({ title: 'Tutto letto!', text: 'Non hai arretrati: ogni numero che possiedi è stato letto.', art: 'eye' })}
  </div>`;

  root.querySelectorAll('[data-read]').forEach(b => b.onclick = () => {
    const s = db.series.find(x => x.id === b.dataset.read);
    setVolumes(s, [+b.dataset.n], { read: true }, db.settings);
    if (s.readingStatus === 'plan') s.readingStatus = 'reading';
    const st = seriesStats(s, db.settings);
    if (st.complete && !st.unread) s.readingStatus = 'completed';
    commit();
    refresh();
  });
}

export function renderWishlist(root) {
  const items = sortSeries(db.series.filter(s => s.wishlist), 'added');
  root.innerHTML = `
  <div class="view-pad">
    <div class="page-head">
      <div><h1>Wishlist</h1><p class="muted">Serie che vuoi iniziare o regalarti.</p></div>
      <div class="head-actions">
        ${items.length ? `<button class="btn ghost" data-share>${icon('share')} Condividi</button>` : ''}
        <button class="btn primary" data-add>${icon('plus')} Aggiungi</button>
      </div>
    </div>
    ${items.length ? `<div class="grid cards size-${db.settings.cardSize || 'm'}">${items.map(cardHtml).join('')}</div>`
    : emptyState({ title: 'La wishlist è vuota', text: 'Quando aggiungi una serie spunta “Nella wishlist”, oppure usa il segnalibro nella scheda della serie.', art: 'bookmark' })}
  </div>`;
  root.querySelector('[data-add]').onclick = () => openAddSeries({ wishlist: true });
  root.querySelector('[data-share]')?.addEventListener('click', () => share('La mia wishlist di fumetti',
    items.map(s => `• ${s.title}${s.edition ? ` (${s.edition})` : ''}${s.publisher ? ` — ${s.publisher}` : ''}`).join('\n')));
}

async function share(title, text) {
  try {
    const r = await shareText(title, `${title} (da Hondana)\n\n${text}`);
    if (r === 'copied') toast('Lista copiata: incollala dove vuoi (WhatsApp, email…)');
  } catch (e) {
    if (!/cancel/i.test(e.message || '')) toast('Condivisione non riuscita', 'err');
  }
}

const fmtDate = d => new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });

// ---------- Uscite ----------
export function renderReleases(root, _p, refresh) {
  const list = releaseList(db.series, 120);
  const out = list.filter(x => x.out), soon = list.filter(x => !x.out);
  const withoutDate = db.series.filter(s => !s.wishlist && s.pubStatus === 'ongoing' && !s.nextRelease?.date).length;
  const row = x => {
    const u = CATEGORIES[x.s.category];
    return `<div class="miss-row ${x.out ? 'rel-out' : ''}">
      <a href="#/series/${x.s.id}">${coverHtml(x.s, 'mini')}</a>
      <div class="miss-main">
        <a class="row-title" href="#/series/${x.s.id}">${esc(x.s.title)}${x.n != null ? ` ${esc(u.short)} ${x.n}` : ''}</a>
        <div class="row-sub">${catBadge(x.s.category)}<span>${esc(x.s.publisher || '')}</span></div>
        <div class="miss-nums">${icon('bell', 13)} ${x.out ? 'Uscito ' : 'Esce '}${esc(fmtDate(x.date))}</div>
      </div>
      <div class="miss-side">${x.n != null
        ? `<button class="btn sm ${x.out ? 'primary' : ''}" data-got="${x.s.id}" data-n="${x.n}">${icon('check', 14)} Preso</button>`
        : `<a class="btn sm" href="#/series/${x.s.id}">Apri</a>`}</div>
    </div>`;
  };
  root.innerHTML = `
  <div class="view-pad">
    <div class="page-head"><div><h1>Uscite</h1><p class="muted">I prossimi numeri delle serie che segui.</p></div></div>
    ${out.length ? `<h2 class="list-h">Già usciti, da prendere</h2><div class="miss-rows">${out.map(row).join('')}</div>` : ''}
    ${soon.length ? `<h2 class="list-h">In arrivo</h2><div class="miss-rows">${soon.map(row).join('')}</div>` : ''}
    ${!list.length ? emptyState({ title: 'Nessuna uscita in programma', text: 'Apri una serie in corso e tocca “Imposta la prossima uscita”: data, numero e ogni quanto esce (mensile, bimestrale…). Poi l\'app tiene il calendario da sola.', art: 'bell' }) : ''}
    ${withoutDate ? `<p class="muted sm list-foot">${withoutDate} serie in corso non hanno ancora una data di uscita.</p>` : ''}
  </div>`;
  root.querySelectorAll('[data-got]').forEach(b => b.onclick = () => {
    const s = db.series.find(x => x.id === b.dataset.got);
    setVolumes(s, [+b.dataset.n], { owned: true }, db.settings);   // passa da solo all'uscita successiva
    commit();
    toast(`${s.title} ${CATEGORIES[s.category].short} ${b.dataset.n} aggiunto`);
    refresh();
  });
}

// ---------- Prestiti ----------
export function renderLoans(root, _p, refresh) {
  const loans = loanList(db.series);
  const byPerson = {};
  for (const l of loans) (byPerson[l.to] = byPerson[l.to] || []).push(l);
  root.innerHTML = `
  <div class="view-pad">
    <div class="page-head"><div><h1>Prestiti</h1><p class="muted">${loans.length ? `${loans.length} volumi prestati a ${Object.keys(byPerson).length} persone.` : 'A chi hai prestato cosa.'}</p></div></div>
    ${loans.length ? Object.entries(byPerson).map(([to, list]) => `
      <section class="panel loan-person">
        <div class="panel-head"><h2>${icon('user')} ${esc(to)}</h2><span class="muted sm">${list.length} volum${list.length === 1 ? 'e' : 'i'}</span></div>
        ${list.map(l => `<div class="loan-row ${l.days > 30 ? 'late' : ''}">
          <a href="#/series/${l.s.id}">${coverHtml(l.s, 'mini')}</a>
          <div><b>${esc(l.s.title)} ${esc(CATEGORIES[l.s.category].short)} ${l.n}</b>
            <span>${l.date ? `dal ${esc(fmtDate(l.date))} · ${l.days} giorn${l.days === 1 ? 'o' : 'i'}` : ''}${l.days > 30 ? ' · da farsi restituire' : ''}</span></div>
          <button class="btn sm" data-back="${l.s.id}" data-n="${l.n}">${icon('check', 14)} Restituito</button>
        </div>`).join('')}
      </section>`).join('')
    : emptyState({ title: 'Nessun prestito', text: 'Nella scheda di una serie tieni premuto (o clic destro) su un volume e scrivi a chi lo presti. Oppure scrivi i numeri e premi “Presta”.', art: 'user' })}
  </div>`;
  root.querySelectorAll('[data-back]').forEach(b => b.onclick = () => {
    const s = db.series.find(x => x.id === b.dataset.back);
    delete s.volumes[b.dataset.n].loan;
    s.updatedAt = new Date().toISOString();
    commit();
    toast('Segnato come restituito');
    refresh();
  });
}

// ---------- Diario di lettura ----------
export function renderDiary(root, _p, refresh) {
  const log = readingLog(db.series);
  const year = today().slice(0, 4);
  const goal = db.settings.readingGoal || 0;
  const thisYear = log.filter(x => x.date.startsWith(year)).length;
  const months = {};
  for (const x of log) (months[x.date.slice(0, 7)] = months[x.date.slice(0, 7)] || []).push(x);
  const monthName = m => new Date(m + '-15').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  const groups = Object.entries(months).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12);
  root.innerHTML = `
  <div class="view-pad">
    <div class="page-head"><div><h1>Diario di lettura</h1><p class="muted">Cosa hai letto e quando.</p></div></div>
    <section class="panel goal-panel">
      <div class="goal-main">
        <span class="goal-ic">${icon('target', 22)}</span>
        <div><b>${thisYear}${goal ? ` / ${goal}` : ''}</b><span>${goal ? `letti nel ${year}: obiettivo al ${Math.min(100, Math.round(thisYear / goal * 100))}%` : `letti nel ${year}`}</span></div>
        <button class="btn sm ghost" data-goal>${goal ? 'Cambia obiettivo' : 'Fissa un obiettivo'}</button>
      </div>
      ${goal ? `<div class="bar"><span style="width:${Math.min(100, thisYear / goal * 100).toFixed(1)}%;background:var(--ok)"></span></div>` : ''}
    </section>
    ${groups.length ? groups.map(([m, list]) => {
      const bySeries = {};
      for (const x of list) (bySeries[x.s.id] = bySeries[x.s.id] || { s: x.s, nums: [] }).nums.push(x.n);
      return `<section class="block"><div class="block-head"><h2 class="cap">${esc(monthName(m))}</h2><span class="muted sm">${list.length} lett${list.length === 1 ? 'o' : 'i'}</span></div>
        <div class="miss-rows">${Object.values(bySeries).map(({ s, nums }) => `
          <a class="diary-row" href="#/series/${s.id}">${coverHtml(s, 'mini')}<div><b>${esc(s.title)}</b><span>${esc(CATEGORIES[s.category].short)} ${esc(formatRanges(nums))}</span></div><em>${nums.length}</em></a>`).join('')}</div></section>`;
    }).join('')
    : emptyState({ title: 'Il diario è vuoto', text: 'Ogni volta che segni un volume come letto, la data finisce qui. Puoi anche correggerla nella scheda del volume.', art: 'diary' })}
  </div>`;
  root.querySelector('[data-goal]').onclick = async () => {
    const v = await promptDialog(`Quanti volumi vuoi leggere nel ${year}?`, { title: 'Obiettivo di lettura', value: goal || '', placeholder: 'es. 100' });
    if (v === null) return;
    const n = parseInt(v, 10);
    db.settings.readingGoal = Number.isFinite(n) && n > 0 ? n : 0;
    commit();
    refresh();
  };
}
