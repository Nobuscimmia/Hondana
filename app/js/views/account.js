// Account cloud: accesso, stato della sincronizzazione, server.
import { db, commit } from '../store.js';
import { esc, toast, modal } from '../ui.js';
import { icon } from '../icons.js';
import * as C from '../cloud.js';
import { CLOUD } from '../cloud-config.js';
import { statusLine } from './wifi.js';
import { lanRole } from '../lan.js';

function when(iso) {
  if (!iso) return 'mai';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? `oggi alle ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : d.toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
}

const STATE_TEXT = {
  ok: 'Sincronizzato',
  syncing: 'Sincronizzazione in corso…',
  error: 'Errore di sincronizzazione',
  offline: 'Offline: sincronizzo appena torna la connessione',
  signedOut: 'Non collegato',
  needsChoice: 'In attesa di una scelta',
  off: 'Cloud non configurato',
};

export function render(root, _p, refresh) {
  const st = C.getStatus();
  const configured = C.isConfigured();
  const user = C.currentUser();
  const fromFile = !!(CLOUD.url && CLOUD.key);

  const serverPanel = `
    <details class="panel server-panel" ${configured ? '' : 'open'}>
      <summary><h2>${icon('settings')} Server${configured ? ` <span class="muted sm">${esc(C.cloudConfig().url.replace(/^https:\/\//, ''))}</span>` : ''}</h2></summary>
      ${fromFile ? '<p class="muted sm">Il server è già impostato nell\'app. Cambialo qui solo se usi un tuo progetto Supabase.</p>' : ''}
      <ol class="steps">
        <li>Crea un progetto gratuito su <b>supabase.com</b> (regione Central EU).</li>
        <li>In <b>SQL Editor</b> incolla il file <code>supabase/schema.sql</code> di Hondana e premi <b>Run</b>.</li>
        <li>In <b>Project Settings → API Keys</b> copia il <b>Project URL</b> e la chiave <b>anon / publishable</b> (mai la “secret”).</li>
      </ol>
      <div class="form-grid">
        <label class="field span2"><span>Project URL</span><input class="input" data-url placeholder="https://xxxx.supabase.co" value="${esc(db.settings.cloudUrl || '')}"></label>
        <label class="field span2"><span>Chiave anon / publishable</span><input class="input" data-key type="password" placeholder="eyJ… oppure sb_publishable_…" value="${esc(db.settings.cloudKey || '')}"></label>
      </div>
      <div class="btns" style="margin-top:12px"><button class="btn primary" data-save-server>${icon('check')} Prova e salva</button>
        ${db.settings.cloudUrl ? '<button class="btn ghost" data-clear-server>Rimuovi</button>' : ''}</div>
    </details>`;

  let main;
  if (!configured) {
    main = `<section class="panel account-hero">
      <div class="acc-ic">${icon('cloud', 34)}</div>
      <div><h2>Un account per tutti i tuoi dispositivi</h2>
      <p class="muted">Con l'account la tua libreria è la stessa sul PC e sul telefono: ogni modifica arriva da sola sull'altro dispositivo, senza sincronizzare a mano. Per attivarlo serve collegare il server qui sotto (si fa una volta sola).</p></div>
    </section>`;
  } else if (!user) {
    main = `<section class="panel auth-card">
      <div class="acc-ic">${icon('user', 30)}</div>
      <h2>Accedi a Hondana</h2>
      <p class="muted">Stesso account sul PC e sul telefono: la libreria resta allineata da sola.</p>
      <form class="auth-form" data-auth>
        <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="email" required></label>
        <label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="current-password" minlength="6" required></label>
        <p class="auth-msg" data-msg></p>
        <div class="auth-btns">
          <button class="btn primary lg" data-mode="in">${icon('user')} Accedi</button>
          <button class="btn lg" data-mode="up" type="button">Crea account</button>
          <button class="link-btn forgot" data-forgot type="button">Password dimenticata?</button>
        </div>
      </form>
      <form class="auth-form" data-reset hidden>
        <p class="muted sm" data-reset-help>Scrivi la tua email: ti mando un codice per scegliere una nuova password.</p>
        <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="email" required></label>
        <div data-step2 hidden>
          <label class="field"><span>Codice ricevuto via email</span><input class="input lg" name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="123456"></label>
          <label class="field"><span>Nuova password</span><input class="input" name="password" type="password" autocomplete="new-password" minlength="6"></label>
        </div>
        <p class="auth-msg" data-rmsg></p>
        <div class="auth-btns">
          <button class="btn primary lg" data-send>${icon('bell')} Mandami il codice</button>
          <button class="btn primary lg" data-confirm hidden>${icon('check')} Cambia password ed entra</button>
          <button class="link-btn forgot" data-back-login type="button">Torna all'accesso</button>
        </div>
      </form>
      ${st.state === 'error' ? `<p class="auth-msg err">${esc(st.message)}</p>` : ''}
    </section>`;
  } else if (st.state === 'needsChoice' || C.needsChoice()) {
    main = `<section class="panel auth-card">
      <div class="acc-ic">${icon('cloud', 30)}</div>
      <h2>Collego questo PC a ${esc(user.email)}</h2>
      <p class="muted">Su questo PC ci sono già ${db.series.length} serie. Cosa ne faccio?</p>
      <div class="choice">
        <button class="choice-btn" data-choice="merge">${icon('layers', 22)}<b>Unisci all'account</b><span>Le serie di questo PC si aggiungono a quelle dell'account. Consigliato.</span></button>
        <button class="choice-btn" data-choice="replace">${icon('cloud', 22)}<b>Usa solo l'account</b><span>Questo PC prende solo i dati dell'account; le serie locali vengono tolte da qui.</span></button>
      </div>
    </section>`;
  } else {
    main = `<section class="panel acc-card">
      <div class="acc-head">
        <div class="avatar">${esc((user.email || '?')[0].toUpperCase())}</div>
        <div><b>${esc(user.email)}</b><span class="sync-state s-${st.state}"><i></i>${esc(STATE_TEXT[st.state] || st.state)}</span></div>
      </div>
      ${st.message ? `<p class="auth-msg err">${esc(st.message)}</p>` : ''}
      <div class="acc-stats">
        <div><span>Ultima sincronizzazione</span><b>${esc(when(st.lastSync))}</b></div>
        <div><span>Serie su questo PC</span><b>${db.series.length}</b></div>
        <div><span>Serie nel cloud</span><b data-remote>…</b></div>
      </div>
      <div class="btns">
        <button class="btn primary" data-sync ${st.state === 'syncing' ? 'disabled' : ''}>${icon('refresh', 16)} Sincronizza ora</button>
        <button class="btn ghost" data-logout>${icon('logout', 16)} Esci</button>
      </div>
      <p class="muted sm">Si sincronizzano serie, volumi, note, prezzi, copertine, valuta e prezzi predefiniti. Le chiavi delle AI e il tema restano su questo dispositivo.</p>
    </section>`;
  }

  root.innerHTML = `<div class="view-pad narrow">
    <div class="page-head"><div><h1>Account</h1><p class="muted">Sincronizzazione tra PC e telefono</p></div></div>
    <a class="panel wifi-link" href="#/wifi"><span class="wl-ic">${icon('wifi', 22)}</span><div><b>${lanRole() === 'phone' ? 'PC via Wi-Fi' : 'Telefono via Wi-Fi'}: senza internet e senza account</b><span>${esc(statusLine())}</span></div>${icon('chevron')}</a>
    ${main}
    ${serverPanel}
  </div>`;

  // --- server
  root.querySelector('[data-save-server]').onclick = async () => {
    const url = root.querySelector('[data-url]').value.trim().replace(/\/+$/, '');
    const key = root.querySelector('[data-key]').value.trim();
    if (!/^https:\/\/.+/.test(url) || key.length < 20) { toast('Controlla indirizzo e chiave', 'err'); return; }
    if (/service_role|sb_secret_/i.test(key) || /"role":"service_role"/.test(atobSafe(key.split('.')[1]))) {
      toast('Questa è la chiave segreta: usa quella anon / publishable', 'err', 5000); return;
    }
    const b = root.querySelector('[data-save-server]');
    b.disabled = true;
    try {
      await C.checkServer(url, key);
      db.settings.cloudUrl = url;
      db.settings.cloudKey = key;
      commit({ silent: true, fromSync: true });
      await C.initCloud();
      toast('Server collegato');
      refresh();
    } catch (e) {
      toast(e.message, 'err', 5000);
      b.disabled = false;
    }
  };
  root.querySelector('[data-clear-server]')?.addEventListener('click', async () => {
    delete db.settings.cloudUrl; delete db.settings.cloudKey;
    commit({ silent: true, fromSync: true });
    await C.initCloud();
    refresh();
  });

  // --- accesso
  const form = root.querySelector('[data-auth]');
  if (form) {
    const msg = root.querySelector('[data-msg]');
    const go = async mode => {
      const email = form.email.value.trim(), password = form.password.value;
      if (!email || password.length < 6) { msg.textContent = 'Inserisci email e una password di almeno 6 caratteri'; msg.className = 'auth-msg err'; return; }
      form.querySelectorAll('button').forEach(b => { b.disabled = true; });
      msg.className = 'auth-msg'; msg.textContent = mode === 'up' ? 'Creo l\'account…' : 'Accesso…';
      try {
        if (mode === 'up') {
          const r = await C.signUp(email, password);
          if (r.needsConfirm) {
            msg.className = 'auth-msg ok';
            msg.textContent = 'Account creato! Ti ho mandato un\'email: apri il link di conferma, poi torna qui e premi Accedi.';
            form.querySelectorAll('button').forEach(b => { b.disabled = false; });
            return;
          }
        } else {
          await C.signIn(email, password);
        }
        await afterLogin(refresh);
      } catch (e) {
        msg.className = 'auth-msg err'; msg.textContent = e.message;
        form.querySelectorAll('button').forEach(b => { b.disabled = false; });
      }
    };
    form.addEventListener('submit', e => { e.preventDefault(); go('in'); });
    form.querySelector('[data-mode="up"]').onclick = () => go('up');

    // password dimenticata: codice via email + nuova password
    const reset = root.querySelector('[data-reset]');
    const rmsg = reset.querySelector('[data-rmsg]');
    const say = (t, cls = '') => { rmsg.className = 'auth-msg ' + cls; rmsg.textContent = t; };
    form.querySelector('[data-forgot]').onclick = () => {
      reset.email.value = form.email.value.trim();
      form.hidden = true; reset.hidden = false;
      setTimeout(() => reset.email.focus(), 50);
    };
    reset.querySelector('[data-back-login]').onclick = () => { reset.hidden = true; form.hidden = false; };
    reset.addEventListener('submit', e => e.preventDefault());
    reset.querySelector('[data-send]').onclick = async () => {
      const email = reset.email.value.trim();
      if (!/.+@.+\..+/.test(email)) { say('Scrivi un\'email valida', 'err'); return; }
      say('Invio…');
      try {
        await C.sendPasswordReset(email);
        reset.querySelector('[data-step2]').hidden = false;
        reset.querySelector('[data-send]').hidden = true;
        reset.querySelector('[data-confirm]').hidden = false;
        reset.querySelector('[data-reset-help]').textContent = 'Ti ho mandato un\'email (guarda anche nello spam): copia qui il codice e scegli la nuova password.';
        say('');
        setTimeout(() => reset.code.focus(), 50);
      } catch (e) { say(e.message, 'err'); }
    };
    reset.querySelector('[data-confirm]').onclick = async () => {
      const email = reset.email.value.trim(), code = reset.code.value, pw = reset.password.value;
      if (!code.trim()) { say('Scrivi il codice dell\'email', 'err'); return; }
      if (pw.length < 6) { say('La password deve avere almeno 6 caratteri', 'err'); return; }
      say('Controllo…');
      try {
        await C.confirmPasswordReset(email, code, pw);
        toast('Password cambiata');
        await afterLogin(refresh);
      } catch (e) { say(e.message, 'err'); }
    };
  }

  root.querySelectorAll('[data-choice]').forEach(b => b.onclick = async () => {
    await C.connect({ keepLocal: b.dataset.choice === 'merge' });
    toast('Collegato: sincronizzo la libreria');
    refresh();
  });

  root.querySelector('[data-sync]')?.addEventListener('click', () => C.syncNow());
  root.querySelector('[data-logout]')?.addEventListener('click', async () => {
    const ok = await askLogout();
    if (!ok) return;
    await C.signOut();
    toast('Disconnesso: i dati restano su questo PC');
    refresh();
  });

  const rc = root.querySelector('[data-remote]');
  if (rc) C.remoteCount().then(n => { if (rc.isConnected) rc.textContent = n == null ? '—' : String(n); });
}

async function afterLogin(refresh) {
  if (C.needsChoice()) { refresh(); return; }
  await C.connect({ keepLocal: true });
  toast('Accesso effettuato');
  refresh();
}

function askLogout() {
  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title: 'Uscire dall\'account?',
      body: '<p class="confirm-text">La libreria resta su questo PC ma smette di sincronizzarsi. Puoi rientrare quando vuoi.</p>',
      footer: '<button class="btn ghost" data-no>Annulla</button><button class="btn danger" data-yes>Esci</button>',
      onClose: () => { if (!done) resolve(false); },
    });
    m.el.querySelector('[data-no]').onclick = () => { done = true; resolve(false); m.close(); };
    m.el.querySelector('[data-yes]').onclick = () => { done = true; resolve(true); m.close(); };
  });
}

function atobSafe(s) {
  try { return atob((s || '').replace(/-/g, '+').replace(/_/g, '/')); } catch { return ''; }
}
