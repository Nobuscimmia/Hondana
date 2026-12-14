// Genera app/assets/icon.png (512px). Uso: npx electron tools/gen_icon.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const html = `<!doctype html><html><body style="margin:0;background:transparent">
<div style="width:512px;height:512px;border-radius:116px;display:grid;place-items:center;position:relative;overflow:hidden;
  background:linear-gradient(135deg,#8b6bff 0%,#c86bff 45%,#ff5f9e 100%);">
  <div style="position:absolute;inset:0;background:radial-gradient(70% 60% at 25% 15%,rgba(255,255,255,.35),transparent 60%)"></div>
  <div style="position:absolute;left:0;right:0;bottom:0;height:46%;background:linear-gradient(to top,rgba(40,10,80,.35),transparent)"></div>
  <span style="position:relative;font:700 330px/1 'Yu Gothic UI','Meiryo',sans-serif;color:#fff;text-shadow:0 18px 40px rgba(60,10,90,.45);margin-top:-14px">本</span>
</div></body></html>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise(r => setTimeout(r, 600));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  const out = path.join(__dirname, '..', 'app', 'assets');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'icon.png'), img.resize({ width: 512, height: 512 }).toPNG());
  console.log('icon.png scritta');
  app.quit();
});
