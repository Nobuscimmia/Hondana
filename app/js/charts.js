// Grafici SVG leggeri: barre orizzontali e colonne mensili con tooltip.
import { esc } from './ui.js';

let tip;
function tooltip() {
  if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; document.body.appendChild(tip); }
  return tip;
}
export function bindTooltips(root) {
  root.querySelectorAll('[data-tip]').forEach(el => {
    el.addEventListener('mouseenter', () => { const t = tooltip(); t.innerHTML = el.dataset.tip; t.classList.add('show'); });
    el.addEventListener('mousemove', e => {
      const t = tooltip();
      const x = Math.min(window.innerWidth - t.offsetWidth - 12, e.clientX + 14);
      t.style.transform = `translate(${x}px, ${e.clientY - t.offsetHeight - 10}px)`;
    });
    el.addEventListener('mouseleave', () => tooltip().classList.remove('show'));
  });
}

// rows: [{label, value, color?, display?}]  — una barra per riga, etichetta e valore diretti.
export function hbars(rows, { color = 'var(--accent)', unit = '' } = {}) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return `<div class="hbars">${rows.map(r => `
    <div class="hbar-row" data-tip="<b>${esc(r.label)}</b><br>${esc(r.display ?? r.value)} ${esc(unit)}">
      <span class="hbar-label">${esc(r.label)}</span>
      <span class="hbar-track"><span class="hbar-fill" style="width:${Math.max(1.5, (r.value / max) * 100)}%;background:${r.color || color}"></span></span>
      <span class="hbar-val">${esc(r.display ?? r.value.toLocaleString('it-IT'))}</span>
    </div>`).join('')}</div>`;
}

// cols: [{label, value, display}] — colonne verticali, base comune, griglia discreta.
export function columns(cols, { color = 'var(--accent)', height = 230, fmt = v => v } = {}) {
  const narrow = typeof innerWidth === 'number' && innerWidth < 720;
  const W = narrow ? 420 : 980, H = narrow ? 200 : height, padL = narrow ? 34 : 44, padB = 26, padT = 10;
  const max = Math.max(1, ...cols.map(c => c.value));
  const nice = niceMax(max);
  const bw = (W - padL) / cols.length;
  const barW = Math.max(6, Math.min(34, bw - 8));
  const y = v => padT + (H - padT - padB) * (1 - v / nice);
  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const v = (nice / 4) * i;
    grid += `<line x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${padL - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${esc(fmt(v))}</text>`;
  }
  const bars = cols.map((c, i) => {
    const x = padL + bw * i + (bw - barW) / 2;
    const top = y(c.value);
    const h = Math.max(0, H - padB - top);
    const r = Math.min(4, h);
    const path = h > 0 ? `M${x},${H - padB} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${H - padB} Z` : '';
    return `<g data-tip="<b>${esc(c.label)}</b><br>${esc(c.display ?? c.value)}">
      <rect x="${padL + bw * i}" y="${padT}" width="${bw}" height="${H - padT}" fill="transparent"/>
      ${path ? `<path d="${path}" fill="${color}" class="col"/>` : ''}
      <text x="${x + barW / 2}" y="${H - 8}" class="axis" text-anchor="middle">${esc(c.short ?? c.label)}</text>
    </g>`;
  }).join('');
  return `<svg class="cols" viewBox="0 0 ${W} ${H}" role="img">${grid}${bars}</svg>`;
}

function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// Barra segmentata (parti di un totale) con legenda.
export function segments(parts) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return `<div class="seg-bar">${parts.filter(p => p.value).map(p =>
    `<span style="flex:${p.value};background:${p.color}" data-tip="<b>${esc(p.label)}</b><br>${p.value} (${Math.round(p.value / total * 100)}%)"></span>`).join('')}</div>
    <div class="legend">${parts.map(p => `<span class="lg"><i style="background:${p.color}"></i>${esc(p.label)} <b>${p.value}</b></span>`).join('')}</div>`;
}

export function dataTable(headers, rows) {
  return `<details class="chart-table"><summary>Mostra tabella</summary><table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
}
