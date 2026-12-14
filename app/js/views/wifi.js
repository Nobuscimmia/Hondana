// Collegamento Wi-Fi tra PC e telefono.
// Sul PC: attiva il collegamento, mostra il QR e il codice, elenca i telefoni abbinati.
// Sul telefono: inquadra il QR (o scrivi indirizzo e codice), poi stato e "Sincronizza ora".
import * as P from '../platform.js';
import { esc, toast, modal } from '../ui.js';
import { icon } from '../icons.js';
import * as LAN from '../lan.js';
import { parsePairUri, parseHostInput } from '../core/lansync.js';

function when(iso) {
  if (!iso) return 'mai';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? `oggi alle ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : d.toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
}

let qrLib = null;
function loadQr() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  if (!qrLib) qrLib = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/qrcode.js';
    s.onload = () => resolve(window.qrcode);
    s.onerror = () => { qrLib = null; reject(new Error('Libreria del QR non caricata')); };
    document.head.appendChild(s);
  });
  return qrLib;
}

export function render(root, _p, refresh) {
  const role = LAN.lanRole();
  if (role === 'host') return renderHost(root, refresh);
  if (role === 'phone') return renderPhone(root, refresh);
  root.innerHTML = `<div class="view-pad narrow"><div class="page-head"><div><h1>Collegamento Wi-Fi</h1></div></div>
    <section class="panel"><p class="muted">Il collegamento Wi-Fi funziona nell'app per PC e per telefono.</p></section></div>`;
}

// =====================================================================
// PC
// =====================================================================
function renderHost(root, refresh) {
  const st = LAN.getLanStatus();
  const on = st.state === 'on' && st.info;
  const devices = LAN.hostDevices();
  const addr = on ? (st.info.addresses || []) : [];

  const head = `<div class="page-head"><div><h1>Telefono via Wi-Fi</h1>
    <p class="muted">PC e telefono si parlano direttamente sulla rete di casa: niente internet, niente account.</p></div></div>`;

  if (!on) {
    root.innerHTML = `<div class="view-pad narrow">${head}
      <section class="panel wifi-hero">
        <div class="acc-ic">${icon('wifi', 34)}</div>
        <div><h2>Collega il telefono a questo PC</h2>
          <p class="muted">Una volta abbinati, ogni volta che telefono e PC sono sulla stessa rete Wi-Fi la libreria si allinea da sola: serie, volumi, versioni, note, prezzi e copertine.</p>
          ${st.state === 'error' ? `<p class="auth-msg err">${esc(st.message)}</p>` : ''}
          <div class="btns"><button class="btn primary lg" data-on>${icon('wifi', 18)} Attiva il collegamento Wi-Fi</button></div>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>${icon('checkCircle')} Come funziona</h2></div>
        <ol class="steps">
          <li>Premi <b>Attiva il collegamento Wi-Fi</b>: compare un codice QR.</li>
          <li>Sul telefono apri Hondana → <b>Altro</b> → <b>PC via Wi-Fi</b> → <b>Inquadra il codice del PC</b>.</li>
          <li>Fatto. Il PC deve avere Hondana aperto; il collegamento si riattiva da solo a ogni avvio.</li>
        </ol>
        ${devices.length ? `<p class="muted sm">${devices.length === 1 ? 'C\'è già un telefono abbinato' : `Ci sono già ${devices.length} telefoni abbinati`}: riattivando il collegamento ripartono da soli.</p>` : ''}
      </section>
    </div>`;
    root.querySelector('[data-on]').onclick = async e => {
      e.currentTarget.disabled = true;
      try { await LAN.startHost(); refresh(); }
      catch (err) { toast(err.message, 'err', 6000); refresh(); }
    };
    return;
  }

  const main = addr[0];
  const other = addr.slice(1);
  root.innerHTML = `<div class="view-pad narrow">${head}
    <section class="panel wifi-pair">
      <div class="qr-box" data-qr><span class="muted sm">Preparo il codice…</span></div>
      <div class="pair-info">
        <h2>Inquadralo con il telefono</h2>
        <p class="muted">Sul telefono apri Hondana → <b>Altro</b> → <b>PC via Wi-Fi</b> → <b>Inquadra il codice del PC</b>.</p>
        <div class="pair-manual">
          <span class="muted sm">Oppure scrivi sul telefono</span>
          <div class="pair-fields">
            <div><span>Indirizzo del PC</span><b data-addr>${main ? esc(main.address) : '—'}</b></div>
            <div><span>Codice</span><b class="pair-code" data-code>······</b></div>
          </div>
          <span class="muted sm" data-until></span>
        </div>
        <div class="btns"><button class="btn ghost" data-newcode>${icon('refresh', 16)} Nuovo codice</button></div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head"><h2>${icon('phone')} Telefoni abbinati</h2></div>
      ${devices.length ? `<div class="dev-list">${devices.map(d => `
        <div class="dev-row">
          <div class="dev-ic">${icon('phone', 20)}</div>
          <div class="dev-txt"><b>${esc(d.name)}</b>
            <span>${d.lastSync ? `Ultima sincronizzazione ${esc(when(d.lastSync))}${d.lastCount ? ` · ${d.lastCount} ${d.lastCount === 1 ? 'modifica ricevuta' : 'modifiche ricevute'}` : ''}` : `Abbinato ${esc(when(d.pairedAt))}`}${d.lastSeen ? ` · visto ${esc(when(d.lastSeen))}` : ''}</span></div>
          <button class="btn ghost sm" data-forget="${esc(d.id)}">Scollega</button>
        </div>`).join('')}</div>`
        : '<p class="muted">Nessun telefono ancora: inquadra il codice qui sopra con Hondana sul telefono.</p>'}
    </section>

    <section class="panel">
      <div class="panel-head"><h2>${icon('wifi')} Collegamento attivo</h2></div>
      <p>Questo PC (<b>${esc(st.info.name || 'PC')}</b>) aspetta il telefono su <b>${main ? esc(main.address) : 'nessuna rete'}</b>${main ? ` <span class="muted sm">(${esc(main.name)})</span>` : ''}.</p>
      ${other.length ? `<p class="muted sm">Altri indirizzi: ${other.map(a => `${esc(a.address)} (${esc(a.name)})`).join(', ')}</p>` : ''}
      ${!main ? '<p class="auth-msg err">Il PC non sembra collegato a nessuna rete: collegalo al Wi-Fi o al cavo di casa.</p>' : ''}
      ${addr.some(x => /nordlynx|nordvpn|vpn|wireguard|proton|mullvad|openvpn/i.test(x.name)) ? '<p class="muted sm"><b>VPN accesa:</b> se il telefono non trova il PC, nella VPN consenti i dispositivi della rete locale (in NordVPN: Impostazioni → Connessione → disattiva «Invisibilità sulla LAN»).</p>' : ''}
      <p class="muted sm">Se il telefono non trova il PC: la prima volta Windows chiede se Hondana può usare la rete, rispondi <b>Consenti</b>. La rete di casa deve essere impostata come <b>privata</b> (Impostazioni di Windows → Rete e Internet → Wi-Fi → la tua rete → Rete privata).</p>
      <div class="btns"><button class="btn ghost" data-off>${icon('x', 16)} Disattiva</button></div>
    </section>
  </div>`;

  const qrEl = root.querySelector('[data-qr]');
  const codeEl = root.querySelector('[data-code]');
  const untilEl = root.querySelector('[data-until]');
  let ticking = null;

  const show = async p => {
    codeEl.textContent = p.code.slice(0, 3) + ' ' + p.code.slice(3);
    try {
      const qrcode = await loadQr();
      const qr = qrcode(0, 'M');
      qr.addData(p.uri);
      qr.make();
      qrEl.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 3, scalable: true, alt: 'Codice QR per abbinare il telefono' });
    } catch (e) { qrEl.innerHTML = `<span class="auth-msg err">${esc(e.message)}</span>`; }
    clearInterval(ticking);
    const tick = async () => {
      if (!untilEl.isConnected) { clearInterval(ticking); return; }
      const left = p.until - Date.now();
      if (left <= 0) { clearInterval(ticking); show(await LAN.ensurePairCode()); return; }
      const m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
      untilEl.textContent = `Il codice vale per un solo telefono, ancora ${m}:${String(s).padStart(2, '0')}`;
    };
    tick();
    ticking = setInterval(tick, 1000);
  };
  LAN.ensurePairCode().then(show).catch(e => toast(e.message, 'err'));

  root.querySelector('[data-newcode]').onclick = async () => show(await LAN.newPairCode());
  root.querySelector('[data-off]').onclick = async () => { await LAN.stopHost(); toast('Collegamento Wi-Fi disattivato'); refresh(); };
  root.querySelectorAll('[data-forget]').forEach(b => b.onclick = async () => {
    const d = devices.find(x => x.id === b.dataset.forget);
    if (!(await confirmBox('Scollegare il telefono?', `<b>${esc(d?.name || 'Il telefono')}</b> non potrà più sincronizzarsi con questo PC finché non lo abbini di nuovo. I dati restano su entrambi.`, 'Scollega'))) return;
    await LAN.forgetDevice(b.dataset.forget);
    toast('Telefono scollegato');
    refresh();
  });
}

// =====================================================================
// Telefono
// =====================================================================
const PHONE_STATE = {
  ok: ['s-ok', 'Collegato'],
  syncing: ['s-syncing', 'Sincronizzo…'],
  away: ['s-offline', 'Il PC non risponde'],
  error: ['s-error', 'Errore'],
  unpaired: ['s-error', 'Da abbinare di nuovo'],
  off: ['s-off', 'Non collegato'],
};

function renderPhone(root, refresh) {
  const st = LAN.getLanStatus();
  const p = LAN.peer();
  const head = `<div class="page-head"><div><h1>PC via Wi-Fi</h1>
    <p class="muted">Telefono e PC si parlano direttamente sulla rete di casa: niente internet, niente account.</p></div></div>`;

  if (!p) {
    const canScan = P.hasQrScanner();
    root.innerHTML = `<div class="view-pad narrow">${head}
      <section class="panel wifi-hero">
        <div class="acc-ic">${icon('monitor', 32)}</div>
        <div><h2>Collega questo telefono al PC</h2>
          <p class="muted">Sul PC apri Hondana → <b>Telefono via Wi-Fi</b> (nella barra a sinistra) → <b>Attiva il collegamento Wi-Fi</b>: compare un codice QR. Telefono e PC devono essere sulla stessa rete Wi-Fi.</p>
        </div>
      </section>
      <section class="panel pair-phone">
        ${canScan ? `<button class="btn primary lg wide" data-scan>${icon('qr', 20)} Inquadra il codice del PC</button>
        <div class="or-line"><span>oppure scrivi quello che vedi sul PC</span></div>` : ''}
        <form class="form-grid" data-manual autocomplete="off">
          <label class="field"><span>Indirizzo del PC</span><input class="input" name="host" inputmode="decimal" placeholder="192.168.1.20"></label>
          <label class="field"><span>Codice</span><input class="input pair-code-in" name="code" inputmode="numeric" maxlength="7" placeholder="123 456"></label>
          <p class="auth-msg span2" data-msg></p>
          <div class="btns span2"><button class="btn ${canScan ? '' : 'primary'} lg">${icon('link', 18)} Collega</button></div>
        </form>
      </section>
    </div>`;
    const msg = root.querySelector('[data-msg]');
    const say = (t, cls = '') => { msg.className = 'auth-msg span2 ' + cls; msg.textContent = t; };
    const doPair = async (args, btn) => {
      if (btn) btn.disabled = true;
      say('Cerco il PC…');
      try {
        const peer = await LAN.pair(args);
        toast(`Collegato a ${peer.name}`);
        refresh();
      } catch (e) {
        say(e.message, 'err');
        if (btn) btn.disabled = false;
      }
    };
    root.querySelector('[data-scan]')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      try {
        const text = await P.scanQr();
        if (!text) return;
        const info = parsePairUri(text);
        if (!info) { say('Questo non è il codice di Hondana: sul PC apri Telefono via Wi-Fi', 'err'); return; }
        doPair(info, btn);
      } catch (err) {
        if (!/cancel|annull|Failed to scan/i.test(err.message)) say(err.message, 'err');
      }
    });
    root.querySelector('[data-manual]').addEventListener('submit', e => {
      e.preventDefault();
      const f = e.currentTarget;
      const where = parseHostInput(f.host.value);
      const code = f.code.value.replace(/\D/g, '');
      if (!where) { say('Scrivi l\'indirizzo come lo vedi sul PC, per esempio 192.168.1.20', 'err'); return; }
      if (code.length !== 6) { say('Il codice ha 6 cifre', 'err'); return; }
      doPair({ hosts: [where.host], port: where.port, code }, f.querySelector('button'));
    });
    return;
  }

  const [cls, label] = PHONE_STATE[st.state] || PHONE_STATE.off;
  const r = st.lastResult;
  root.innerHTML = `<div class="view-pad narrow">${head}
    <section class="panel acc-card">
      <div class="acc-head">
        <div class="avatar">${icon('monitor', 22)}</div>
        <div><b>${esc(p.name || 'PC')}</b><span class="sync-state ${cls}"><i></i>${esc(st.progress || label)}</span></div>
      </div>
      ${st.message && st.state !== 'ok' ? `<p class="auth-msg ${st.state === 'away' ? '' : 'err'}">${esc(st.message)}</p>` : ''}
      <div class="acc-stats">
        <div><span>Ultima sincronizzazione</span><b>${esc(when(LAN.lastSyncAt() || st.lastSync))}</b></div>
        <div><span>Indirizzo del PC</span><b>${esc(p.host || '—')}</b></div>
        ${r ? `<div><span>Ultimo giro</span><b>${r.sent} inviate · ${r.received} ricevute</b></div>` : ''}
      </div>
      <div class="btns">
        <button class="btn primary" data-sync ${st.state === 'syncing' ? 'disabled' : ''}>${icon('refresh', 16)} Sincronizza ora</button>
        <button class="btn ghost" data-unpair>${icon('x', 16)} Scollega</button>
      </div>
      <p class="muted sm">Si allinea da solo quando apri Hondana e ogni minuto mentre è aperto, se il PC ha Hondana aperto ed è sulla stessa rete Wi-Fi. Si sincronizzano serie, volumi, versioni, note, prezzi e copertine; le chiavi delle AI e il tema restano su ogni dispositivo.</p>
      ${st.state === 'unpaired' ? `<div class="btns"><button class="btn primary" data-repair>${icon('qr', 16)} Abbina di nuovo</button></div>` : ''}
    </section>
  </div>`;
  root.querySelector('[data-sync]').onclick = () => LAN.syncNow({ deep: true });
  const unpair = async () => { await LAN.unpair(); refresh(); };
  root.querySelector('[data-repair]')?.addEventListener('click', unpair);
  root.querySelector('[data-unpair]').onclick = async () => {
    if (!(await confirmBox('Scollegare dal PC?', 'Il telefono smette di sincronizzarsi con il PC. I dati restano su entrambi; puoi abbinarli di nuovo quando vuoi.', 'Scollega'))) return;
    await unpair();
    toast('Scollegato dal PC');
  };
}

// Una riga per gli elenchi del menu Altro / Account.
export function statusLine() {
  const role = LAN.lanRole();
  const st = LAN.getLanStatus();
  if (role === 'host') {
    const n = LAN.hostDevices().length;
    if (st.state !== 'on') return n ? 'Spento: premi per riattivarlo' : 'Collega il telefono senza account';
    return n ? `Attivo · ${n} ${n === 1 ? 'telefono' : 'telefoni'}` : 'Attivo: inquadra il QR col telefono';
  }
  const p = LAN.peer();
  if (!p) return 'Collega il telefono al PC senza account';
  const [, label] = PHONE_STATE[st.state] || PHONE_STATE.off;
  return `${p.name || 'PC'} · ${st.state === 'ok' ? 'sincronizzato ' + when(LAN.lastSyncAt()) : label}`;
}

function confirmBox(title, html, yes) {
  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title,
      body: `<p class="confirm-text">${html}</p>`,
      footer: `<button class="btn ghost" data-no>Annulla</button><button class="btn danger" data-yes>${esc(yes)}</button>`,
      onClose: () => { if (!done) resolve(false); },
    });
    m.el.querySelector('[data-no]').onclick = () => { done = true; resolve(false); m.close(); };
    m.el.querySelector('[data-yes]').onclick = () => { done = true; resolve(true); m.close(); };
  });
}
