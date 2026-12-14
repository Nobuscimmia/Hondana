// Riconoscimento della copertina da foto: Gemini (gratuito, predefinito) o Claude.
const Anthropic = require('@anthropic-ai/sdk');
const { betaZodOutputFormat } = require('@anthropic-ai/sdk/helpers/beta/zod');
const { z } = require('zod');

const CoverInfo = z.object({
  found: z.boolean().describe('false se la foto non mostra la copertina di un fumetto'),
  category: z.enum(['manga', 'comics', 'fumetti', 'libri']),
  series_title: z.string().describe('titolo della serie, senza numero di volume'),
  volume_number: z.number().int().nullable().describe('numero del volume/albo, null se non visibile'),
  issue_title: z.string().describe('titolo del singolo albo se presente, altrimenti stringa vuota'),
  publisher: z.string(),
  authors: z.string(),
  edition: z.string().describe('edizione della serie, es. Deluxe, Ultimate, Perfect; vuoto se edizione normale'),
  cover_variant: z.string().describe("se questa copertina è una variant o un'edizione speciale del numero (scritte come Variant, Limited, Metal, Foil, Blank, Sketch, Virgin, Edizione limitata…) scrivi quale, es. \"Variant\" o \"Limited\"; stringa vuota se è la copertina normale"),
  language: z.string(),
  confidence: z.number().describe('da 0 a 1'),
});

function prompt(hint) {
  return [
    'Questa è la foto della copertina di un fumetto della collezione di un lettore italiano:',
    'può essere un manga, un comic americano o un fumetto italiano (Bonelli, Disney, Diabolik, graphic novel…).',
    'Leggi la copertina e indica la serie, il numero del volume o albo, l\'editore e gli autori.',
    'category: "manga" per manga/manhwa/manhua, "comics" per fumetti americani o supereroi, "fumetti" per fumetti italiani o europei, "libri" per libri senza fumetti (romanzi, saggi, manuali, libri per ragazzi).',
    'series_title: il titolo della serie così come è scritto in copertina (edizione italiana se è italiana), senza il numero.',
    'volume_number: solo se il numero si legge davvero in copertina o sul dorso; non inventarlo.',
    'cover_variant: solo se in copertina si legge che è una variant/limited/edizione speciale di quel numero (es. "Variant", "Limited", "Metal"); altrimenti stringa vuota.',
    'Usa stringhe vuote per ciò che non si vede.',
    hint ? `Indizio: il lettore dice che appartiene alla serie "${hint}". Concentrati soprattutto sul numero.` : '',
  ].filter(Boolean).join('\n');
}

function splitDataUrl(dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(dataUrl || '');
  if (!m) throw new Error('Immagine non valida');
  return { mediaType: m[1].toLowerCase(), data: m[2] };
}

async function withClaude(img, key, hint) {
  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 90_000 });
  try {
    const res = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(CoverInfo) },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } },
          { type: 'text', text: prompt(hint) },
        ],
      }],
    });
    if (res.stop_reason === 'refusal') throw new Error('Claude non ha voluto analizzare questa immagine');
    if (!res.parsed_output) throw new Error('Risposta di Claude non leggibile');
    return res.parsed_output;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Chiave Claude non valida');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Claude: troppe richieste, riprova tra poco');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Claude non raggiungibile: controlla la connessione');
    if (e instanceof Anthropic.APIError) throw new Error(`Claude: errore ${e.status ?? ''} ${e.message}`.trim());
    throw e;
  }
}

// Google spegne i modelli vecchi senza preavviso: provo una catena dal più recente.
const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];

const GEMINI_SCHEMA = {
  type: 'OBJECT',
  properties: {
    found: { type: 'BOOLEAN' },
    category: { type: 'STRING', enum: ['manga', 'comics', 'fumetti', 'libri'] },
    series_title: { type: 'STRING' },
    volume_number: { type: 'INTEGER', nullable: true },
    issue_title: { type: 'STRING' },
    publisher: { type: 'STRING' },
    authors: { type: 'STRING' },
    edition: { type: 'STRING' },
    cover_variant: { type: 'STRING' },
    language: { type: 'STRING' },
    confidence: { type: 'NUMBER' },
  },
  required: ['found', 'category', 'series_title', 'volume_number', 'issue_title', 'publisher', 'authors', 'edition', 'cover_variant', 'language', 'confidence'],
};

async function withGemini(img, key, hint) {
  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 60_000);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts: [{ inline_data: { mime_type: img.mediaType, data: img.data } }, { text: prompt(hint) }] }],
          generationConfig: { responseMimeType: 'application/json', responseSchema: GEMINI_SCHEMA, temperature: 0 },
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 404 || res.status === 429 || res.status === 503) {
        lastErr = new Error(`Gemini (${model}): ${body.error?.message || res.status}`);
        continue;
      }
      if (!res.ok) {
        if (res.status === 400 && /API key/i.test(body.error?.message || '')) throw new Error('Chiave Gemini non valida');
        throw new Error(`Gemini: ${body.error?.message || res.status}`);
      }
      const text = body.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      return CoverInfo.parse(JSON.parse(text));
    } catch (e) {
      if (e.name === 'AbortError') { lastErr = new Error('Gemini non ha risposto in tempo'); continue; }
      if (e instanceof SyntaxError || e instanceof z.ZodError) { lastErr = new Error('Risposta di Gemini non leggibile'); continue; }
      throw e;
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr || new Error('Gemini non disponibile');
}

// Verifica una chiave senza consumare crediti (elenco/dettaglio dei modelli).
async function testKey(provider, key) {
  key = String(key || '').trim();
  if (!key) throw new Error('Scrivi prima la chiave');
  if (provider === 'claude') {
    const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 30_000 });
    try {
      await client.models.retrieve('claude-opus-5-5');
      return 'Chiave Claude valida';
    } catch (e) {
      if (e instanceof Anthropic.NotFoundError) return 'Chiave Claude valida, ma il modello usato da Hondana non è disponibile per questo account';
      if (e instanceof Anthropic.AuthenticationError) throw new Error('Chiave Claude non valida: ricopiala da platform.claude.com → API keys');
      if (e instanceof Anthropic.PermissionDeniedError) throw new Error('Claude: la chiave non ha i permessi (credito esaurito o account da verificare?)');
      if (e instanceof Anthropic.APIConnectionError) throw new Error('Claude non raggiungibile: controlla la connessione');
      if (e instanceof Anthropic.APIError) throw new Error(`Claude: errore ${e.status ?? ''} ${e.message}`.trim());
      throw e;
    }
  }
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', { headers: { 'x-goog-api-key': key } });
  const body = await res.json().catch(() => ({}));
  if (res.status === 400) throw new Error('Chiave Gemini non valida: ricopiala da aistudio.google.com');
  if (res.status === 403) throw new Error('La chiave esiste ma non può usare Gemini: creala da aistudio.google.com → Get API key');
  if (!res.ok) throw new Error('Gemini: ' + (body.error?.message || res.status));
  const flash = (body.models || []).filter(m => /flash/.test(m.name)).length;
  return `Chiave Gemini valida (${flash} modelli Flash disponibili)`;
}

async function identifyCover(dataUrl, { provider = 'gemini', key = '', hint = '' } = {}) {
  if (!key) throw new Error('Manca la chiave dell\'AI: aggiungila in Impostazioni');
  const img = splitDataUrl(dataUrl);
  return provider === 'claude' ? withClaude(img, key, hint) : withGemini(img, key, hint);
}

module.exports = { identifyCover, testKey };
