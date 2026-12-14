// Prepara la cartella www/ per Capacitor: copia app/ così com'è (gli stessi moduli del PC).
// Da eseguire prima di ogni `npx cap sync android`.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const www = path.join(root, 'www');
const nm = path.join(root, 'node_modules');

fs.rmSync(www, { recursive: true, force: true });
fs.cpSync(path.join(root, 'app'), www, { recursive: true });

// Copia solo i moduli ES (.mjs) di un pacchetto, mantenendo le cartelle.
function copyMjs(from, to) {
  let n = 0;
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name), dst = path.join(to, entry.name);
    if (entry.isDirectory()) { if (entry.name !== 'node_modules') n += copyMjs(src, dst); }
    else if (entry.name.endsWith('.mjs')) { fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(src, dst); n++; }
  }
  return n;
}

// SDK ufficiale di Claude per il riconoscimento delle copertine sul telefono (sul PC lo usa il processo principale).
const vendor = path.join(www, 'vendor');
const nSdk = copyMjs(path.join(nm, '@anthropic-ai', 'sdk'), path.join(vendor, 'anthropic'));
const nOtel = copyMjs(path.join(nm, '@opentelemetry', 'api', 'dist'), path.join(vendor, 'otel'));
// I webhook non servono nell'app: modulo vuoto al posto di "standardwebhooks" (che esiste solo in formato Node).
fs.writeFileSync(path.join(vendor, 'standardwebhooks.mjs'),
  "export class Webhook { constructor() { throw new Error('Webhook non disponibili in Hondana'); } }\n");

const index = path.join(www, 'index.html');
let html = fs.readFileSync(index, 'utf8');
// La CSP del PC blocca il ponte nativo di Capacitor: sul telefono la tolgo.
html = html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
html = html.replace('<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
// Dove trovare le dipendenze dell'SDK (nomi di pacchetto -> file copiati qui sopra).
const importMap = { imports: { '@opentelemetry/api': './vendor/otel/index.mjs', standardwebhooks: './vendor/standardwebhooks.mjs' } };
html = html.replace('<link rel="stylesheet"', `<script type="importmap">${JSON.stringify(importMap)}</script>\n  <link rel="stylesheet"`);
fs.writeFileSync(index, html);

console.log(`www/ pronta (${nSdk} file SDK Claude, ${nOtel} file opentelemetry):`, fs.readdirSync(www).join(', '));
