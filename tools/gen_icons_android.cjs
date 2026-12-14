// Icone e schermata di avvio Android, disegnate come l'icona del PC.
// Uso: npx electron tools/gen_icons_android.cjs
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const res = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const MIPMAPS = { 'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96, 'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192 };
const FOREGROUNDS = { 'mipmap-mdpi': 108, 'mipmap-hdpi': 162, 'mipmap-xhdpi': 216, 'mipmap-xxhdpi': 324, 'mipmap-xxxhdpi': 432 };

const GRAD = 'linear-gradient(135deg,#8b6bff 0%,#c86bff 45%,#ff5f9e 100%)';
const kanji = size => `<span style="position:relative;font:700 ${size}px/1 'Yu Gothic UI','Meiryo',sans-serif;color:#fff;text-shadow:0 ${size * 0.05}px ${size * 0.12}px rgba(60,10,90,.45);margin-top:-${size * 0.04}px">本</span>`;
const shine = `<div style="position:absolute;inset:0;background:radial-gradient(70% 60% at 25% 15%,rgba(255,255,255,.35),transparent 60%)"></div>`;

const PAGES = {
  // icona quadrata con angoli arrotondati (launcher vecchi)
  icon: `<div style="width:512px;height:512px;border-radius:112px;display:grid;place-items:center;position:relative;overflow:hidden;background:${GRAD}">${shine}${kanji(330)}</div>`,
  // icona rotonda
  round: `<div style="width:512px;height:512px;border-radius:50%;display:grid;place-items:center;position:relative;overflow:hidden;background:${GRAD}">${shine}${kanji(300)}</div>`,
  // primo piano dell'icona adattiva: tutto il quadrato, il kanji nella zona sicura centrale
  foreground: `<div style="width:512px;height:512px;display:grid;place-items:center;position:relative;overflow:hidden;background:${GRAD}">${shine}${kanji(230)}</div>`,
  // schermata di avvio
  splash: `<div style="width:1280px;height:1280px;display:grid;place-items:center;background:#0b0d12"><div style="width:300px;height:300px;border-radius:72px;display:grid;place-items:center;position:relative;overflow:hidden;background:${GRAD};box-shadow:0 30px 80px rgba(139,107,255,.45)">${shine}${kanji(190)}</div></div>`,
};

let win = null;
async function render(html, w, h) {
  if (!win) win = new BrowserWindow({ width: 1280, height: 1280, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  win.setContentSize(w, h);
  const file = require('path').join(require('os').tmpdir(), 'hondana-icon.html');
  fs.writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:transparent">${html}</body></html>`);
  await win.loadFile(file);
  await new Promise(r => setTimeout(r, 500));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
  return img.resize({ width: w, height: h });
}

function cover(master, w, h) {
  const { width: mw, height: mh } = master.getSize();
  const k = Math.max(w / mw, h / mh);
  const s = master.resize({ width: Math.ceil(mw * k), height: Math.ceil(mh * k), quality: 'best' });
  const z = s.getSize();
  return s.crop({ x: Math.floor((z.width - w) / 2), y: Math.floor((z.height - h) / 2), width: w, height: h });
}
const save = (img, file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, img.toPNG()); };

app.whenReady().then(async () => { try {
  const icon = await render(PAGES.icon, 512, 512);
  const round = await render(PAGES.round, 512, 512);
  const fg = await render(PAGES.foreground, 512, 512);
  const splash = await render(PAGES.splash, 1280, 1280);
  for (const [dir, size] of Object.entries(MIPMAPS)) {
    save(icon.resize({ width: size, quality: 'best' }), path.join(res, dir, 'ic_launcher.png'));
    save(round.resize({ width: size, quality: 'best' }), path.join(res, dir, 'ic_launcher_round.png'));
  }
  for (const [dir, size] of Object.entries(FOREGROUNDS)) save(fg.resize({ width: size, quality: 'best' }), path.join(res, dir, 'ic_launcher_foreground.png'));
  fs.writeFileSync(path.join(res, 'drawable', 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">\n  <path android:fillColor="#B26BFF" android:pathData="M0,0h108v108h-108z"/>\n</vector>\n');
  let n = 0;
  for (const dir of fs.readdirSync(res)) {
    const file = path.join(res, dir, 'splash.png');
    if (!fs.existsSync(file)) continue;
    const { width, height } = nativeImage.createFromPath(file).getSize();
    save(cover(splash, width, height), file);
    n++;
  }
  console.log('icone e', n, 'schermate di avvio scritte');
  } catch (e) { console.error('ERRORE', e); }
  app.quit();
});
