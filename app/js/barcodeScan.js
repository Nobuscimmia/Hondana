// Lettura di codici a barre da webcam o foto con ZXing (usata su PC; sul telefono c'è ML Kit).
// Legge anche l'estensione a 2/5 cifre degli albi da edicola (il numero dell'albo).
const Z = () => window.ZXing;
let reader = null;

function getReader() {
  if (reader) return reader;
  const ZX = Z();
  if (!ZX) throw new Error('Lettore di codici a barre non caricato');
  const hints = new Map();
  hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E]);
  hints.set(ZX.DecodeHintType.TRY_HARDER, true);
  reader = new ZX.MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

function decodeOnce(canvas) {
  const ZX = Z();
  const r = getReader();
  try {
    const bmp = new ZX.BinaryBitmap(new ZX.HybridBinarizer(new ZX.HTMLCanvasElementLuminanceSource(canvas)));
    const res = r.decodeWithState(bmp);
    const ext = res.getResultMetadata()?.get(ZX.ResultMetadataType.UPC_EAN_EXTENSION);
    return ext ? `${res.getText()}${ext}` : res.getText();
  } catch {
    return null;
  } finally {
    r.reset();
  }
}

// Disegna una sorgente (video o immagine) su una tela, eventualmente ruotata di 90°.
function toCanvas(src, w, h, rotate = false, maxSide = 1400) {
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  const cw = Math.round(w * k), ch = Math.round(h * k);
  c.width = rotate ? ch : cw;
  c.height = rotate ? cw : ch;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (rotate) { g.translate(c.width, 0); g.rotate(Math.PI / 2); }
  g.drawImage(src, 0, 0, cw, ch);
  return c;
}

// Un fotogramma della webcam: prova dritto e ruotato.
let frame = 0;
export function decodeVideo(video) {
  if (!video?.videoWidth) return null;
  const w = video.videoWidth, h = video.videoHeight;
  // a turno: fotogramma intero, poi solo il centro a piena risoluzione (codici piccoli o lontani), dritto e ruotato
  const mode = frame++ % 3;
  if (mode === 0) return decodeOnce(toCanvas(video, w, h, false, 1280)) || decodeOnce(toCanvas(video, w, h, true, 1280));
  const c = document.createElement('canvas');
  const cw = Math.round(w * 0.6), ch = Math.round(h * 0.5);
  c.width = cw; c.height = ch;
  c.getContext('2d', { willReadFrequently: true }).drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
  return decodeOnce(mode === 1 ? c : toCanvas(c, cw, ch, true, 2000));
}

// Una foto (dataURL): prova a più dimensioni, dritta e ruotata.
export async function decodeImage(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  for (const size of [1400, 900, 2000]) {
    for (const rot of [false, true]) {
      const t = decodeOnce(toCanvas(img, img.naturalWidth, img.naturalHeight, rot, size));
      if (t) return t;
    }
  }
  return null;
}

export const scannerReady = () => !!Z();
