// Piccoli strumenti di interfaccia: escape, modali, toast, copertine.
import { icon } from './icons.js';
import { coverSrc } from './platform.js';
import { CATEGORIES } from './core/model.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function hashHue(str) {
  let h = 0;
  for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}

// Copertina reale o segnaposto generato (gradiente + titolo).
export function coverHtml(s, cls = '') {
  const src = coverSrc(s);
  const hue = hashHue(s.title);
  const ph = `<div class="cover-ph" style="--h:${hue}"><span class="cover-ph-cat">${esc(CATEGORIES[s.category]?.label || '')}</span><span class="cover-ph-title">${esc(s.title)}</span></div>`;
  if (!src) return `<div class="cover ${cls}">${ph}</div>`;
  return `<div class="cover ${cls}">${ph}<img src="${esc(src)}" alt="" loading="lazy" decoding="async"></div>`;
}

export function coverColor(s) {
  return s.color || `hsl(${hashHue(s.title)} 60% 45%)`;
}

let modalStack = [];

export function modal({ title = '', body = '', footer = '', wide = false, cls = '', onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `
    <div class="modal ${wide ? 'wide' : ''} ${cls}" role="dialog" aria-modal="true">
      <header class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close title="Chiudi">${icon('x')}</button></header>
      <div class="modal-body">${body}</div>
      ${footer ? `<footer class="modal-foot">${footer}</footer>` : ''}
    </div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.classList.remove('open');
    modalStack = modalStack.filter(m => m !== api);
    setTimeout(() => wrap.remove(), 180);
    onClose?.();
  };
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  wrap.querySelector('[data-close]').addEventListener('click', close);
  const api = { el: wrap.querySelector('.modal'), close };
  modalStack.push(api);
  return api;
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modalStack.length) { e.preventDefault(); modalStack[modalStack.length - 1].close(); }
});
export const hasModal = () => modalStack.length > 0;
export function closeTopModal() { const m = modalStack[modalStack.length - 1]; if (m) { m.close(); return true; } return false; }

export function confirmDialog(message, { title = 'Sei sicuro?', ok = 'Conferma', danger = false } = {}) {
  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title,
      body: `<p class="confirm-text">${esc(message)}</p>`,
      footer: `<button class="btn ghost" data-no>Annulla</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(ok)}</button>`,
      onClose: () => { if (!done) resolve(false); },
    });
    m.el.querySelector('[data-no]').onclick = () => { done = true; resolve(false); m.close(); };
    m.el.querySelector('[data-yes]').onclick = () => { done = true; resolve(true); m.close(); };
    m.el.querySelector('[data-yes]').focus();
  });
}

export function promptDialog(message, { title = '', value = '', placeholder = '', ok = 'OK' } = {}) {
  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title,
      body: `<label class="field"><span>${esc(message)}</span><input class="input" value="${esc(value)}" placeholder="${esc(placeholder)}"></label>`,
      footer: `<button class="btn ghost" data-no>Annulla</button><button class="btn primary" data-yes>${esc(ok)}</button>`,
      onClose: () => { if (!done) resolve(null); },
    });
    const inp = m.el.querySelector('input');
    const yes = () => { done = true; resolve(inp.value); m.close(); };
    m.el.querySelector('[data-no]').onclick = () => { done = true; resolve(null); m.close(); };
    m.el.querySelector('[data-yes]').onclick = yes;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') yes(); });
    setTimeout(() => inp.focus(), 50);
  });
}

export function toast(msg, type = 'ok', ms = 2600) {
  let root = $('#toasts');
  if (!root) { root = document.createElement('div'); root.id = 'toasts'; document.body.appendChild(root); }
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `${icon(type === 'err' ? 'x' : 'check', 16)}<span>${esc(msg)}</span>`;
  root.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 250); }, ms);
}

export function progressRing(pct, size = 54, stroke = 5, color = 'var(--accent)') {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(1, pct)));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--track)" stroke-width="${stroke}" fill="none"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}" fill="none" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg>`;
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

// Riduce l'immagine a max 900px di lato per non gonfiare l'archivio.
export async function shrinkImage(dataUrl, max = 900) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}

export function pickImageFile() {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      resolve(await shrinkImage(await readFileAsDataUrl(f)));
    };
    inp.click();
  });
}

export function catBadge(cat) {
  return `<span class="cat-badge cat-${cat}">${icon(cat, 13)}${esc(CATEGORIES[cat].label)}</span>`;
}

export function stars(n, interactive = false) {
  let out = `<span class="stars ${interactive ? 'interactive' : ''}">`;
  for (let i = 1; i <= 5; i++) out += `<span class="star ${i <= n ? 'on' : ''}" data-star="${i}">${icon('star', 16)}</span>`;
  return out + '</span>';
}

export function plural(n, one, many) { return `${n.toLocaleString('it-IT')} ${n === 1 ? one : many}`; }

// Immagini rotte: tolte e sostituite dal segnaposto (niente handler inline, la CSP li blocca).
document.addEventListener('error', e => {
  const t = e.target;
  if (t && t.tagName === 'IMG') {
    t.parentNode?.classList.add('noimg');
    t.remove();
  }
}, true);
