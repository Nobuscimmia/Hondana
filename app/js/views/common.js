import { esc, coverHtml, coverColor, catBadge, plural } from '../ui.js';
import { icon } from '../icons.js';
import { CATEGORIES, seriesStats, PUB_STATUS, READING, formatMoney } from '../core/model.js';
import { db } from '../store.js';

export function progressText(s, st) {
  const u = CATEGORIES[s.category];
  return st.total ? `${st.owned}/${st.total} ${u.units}` : plural(st.owned, u.unit.toLowerCase(), u.units);
}

export function cardHtml(s) {
  const st = seriesStats(s, db.settings);
  return `
  <a class="card" href="#/series/${s.id}" style="--glow:${coverColor(s)}" data-id="${s.id}">
    <div class="card-cover">
      ${coverHtml(s)}
      <span class="card-cat cat-${s.category}" title="${esc(CATEGORIES[s.category].label)}">${icon(s.category, 13)}</span>
      ${s.favorite ? `<span class="card-fav">${icon('heart', 14)}</span>` : ''}
      ${st.complete ? `<span class="card-complete">${icon('check', 13)} Completa</span>` : ''}
      ${s.wishlist && !st.owned ? `<span class="card-complete wish">${icon('bookmark', 13)} Wishlist</span>` : ''}
    </div>
    <div class="card-body">
      <div class="card-title" title="${esc(s.title)}">${esc(s.title)}</div>
      <div class="card-meta">${esc(s.publisher || s.authors || CATEGORIES[s.category].label)}</div>
      <div class="bar"><span style="width:${(st.completion * 100).toFixed(1)}%"></span></div>
      <div class="card-foot"><span>${progressText(s, st)}</span>${st.unread ? `<span class="pill-soft" title="Posseduti ma non letti">${st.unread} da leggere</span>` : ''}</div>
    </div>
  </a>`;
}

export function rowHtml(s) {
  const st = seriesStats(s, db.settings);
  return `
  <a class="row" href="#/series/${s.id}">
    ${coverHtml(s, 'mini')}
    <div class="row-main">
      <div class="row-title">${esc(s.title)} ${s.favorite ? `<span class="fav-i">${icon('heart', 13)}</span>` : ''}</div>
      <div class="row-sub">${catBadge(s.category)} <span>${esc([s.publisher, s.edition].filter(Boolean).join(' · '))}</span></div>
    </div>
    <div class="row-col"><span class="k">Stato</span>${esc(READING[s.readingStatus])}</div>
    <div class="row-col"><span class="k">Serie</span>${esc(PUB_STATUS[s.pubStatus])}</div>
    <div class="row-col wide"><span class="k">${progressText(s, st)}</span><div class="bar"><span style="width:${(st.completion * 100).toFixed(1)}%"></span></div></div>
    <div class="row-col"><span class="k">Spesa</span>${formatMoney(st.spent, db.settings.currency)}</div>
  </a>`;
}

export function emptyState({ title, text, action = '', art = 'library' }) {
  return `<div class="empty">
    <div class="empty-art">${icon(art, 46)}</div>
    <h3>${esc(title)}</h3>
    <p>${esc(text)}</p>
    ${action}
  </div>`;
}
