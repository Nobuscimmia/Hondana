// Lettore minimo di file Excel (.xlsx): primo foglio, testo e numeri. Niente librerie esterne:
// un .xlsx è uno ZIP di file XML, che apro con DecompressionStream del browser.

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Legge l'indice dello ZIP (central directory) e restituisce { nome: () => Promise<testo> }.
function zipEntries(buf) {
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Il file non è un Excel valido');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = {};
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    files[name] = async () => {
      const lnl = dv.getUint16(local + 26, true), lel = dv.getUint16(local + 28, true);
      const data = new Uint8Array(buf, local + 30 + lnl + lel, size);
      return dec.decode(method === 8 ? await inflateRaw(data) : data);
    };
    p += 46 + nameLen + extraLen + commLen;
  }
  return files;
}

const colIndex = ref => {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

// Restituisce le righe del primo foglio come array di array di stringhe.
export async function readXlsx(arrayBuffer) {
  const files = zipEntries(arrayBuffer);
  const xml = async name => files[name] ? new DOMParser().parseFromString(await files[name](), 'application/xml') : null;
  const shared = [];
  const ss = await xml('xl/sharedStrings.xml');
  if (ss) for (const si of ss.getElementsByTagName('si')) shared.push([...si.getElementsByTagName('t')].map(t => t.textContent).join(''));

  // primo foglio secondo il workbook (di solito sheet1.xml)
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = await xml('xl/workbook.xml'), rels = await xml('xl/_rels/workbook.xml.rels');
  const firstSheet = wb?.getElementsByTagName('sheet')[0];
  const rid = firstSheet?.getAttribute('r:id') || firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  if (rid && rels) {
    for (const r of rels.getElementsByTagName('Relationship')) {
      if (r.getAttribute('Id') === rid) { sheetPath = 'xl/' + r.getAttribute('Target').replace(/^\/?xl\//, '').replace(/^\//, ''); break; }
    }
  }
  const sheet = await xml(sheetPath);
  if (!sheet) throw new Error('Foglio non trovato nel file Excel');
  const rows = [];
  for (const row of sheet.getElementsByTagName('row')) {
    const out = [];
    for (const c of row.getElementsByTagName('c')) {
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let val = v;
      if (t === 's') val = shared[+v] ?? '';
      else if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map(x => x.textContent).join('');
      else if (t === 'b') val = v === '1' ? 'sì' : '';
      out[colIndex(c.getAttribute('r') || '')] = val;
    }
    rows.push(Array.from(out, x => x ?? ''));
  }
  return rows.filter(r => r.some(x => String(x).trim()));
}
