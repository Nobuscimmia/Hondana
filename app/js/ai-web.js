// Riconoscimento copertina fatto dalla pagina (usato sul telefono): Gemini o Claude.
// Stesso prompt e stessi campi di ai.cjs (PC): se cambi uno, cambia anche l'altro.

const MODELS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
const CATS = ['manga', 'comics', 'fumetti', 'libri'];
const FIELDS = ['found', 'category', 'series_title', 'volume_number', 'issue_title', 'publisher', 'authors', 'edition', 'cover_variant', 'language', 'confidence'];

const GEMINI_SCHEMA = {
  type: 'OBJECT',
  properties: {
    found: { type: 'BOOLEAN' },
    category: { type: 'STRING', enum: CATS },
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
  required: FIELDS,
};

// Stesso schema in JSON Schema standard, per Claude.
const CLAUDE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: FIELDS,
  properties: {
    found: { type: 'boolean', description: 'false se la foto non mostra la copertina di un fumetto' },
    category: { type: 'string', enum: CATS },
    series_title: { type: 'string', description: 'titolo della serie, senza numero di volume' },
    volume_number: { anyOf: [{ type: 'integer' }, { type: 'null' }], description: 'numero del volume/albo, null se non visibile' },
    issue_title: { type: 'string' },
    publisher: { type: 'string' },
    authors: { type: 'string' },
    edition: { type: 'string', description: 'edizione della serie, es. Deluxe, Ultimate, Perfect; vuoto se edizione normale' },
    cover_variant: { type: 'string', description: "se questa copertina è una variant o un'edizione speciale del numero (scritte come Variant, Limited, Metal, Foil, Blank, Sketch, Virgin, Edizione limitata…) scrivi quale, es. \"Variant\" o \"Limited\"; stringa vuota se è la copertina normale" },
    language: { type: 'string' },
    confidence: { type: 'number', description: 'da 0 a 1' },
  },
};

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

// Controllo dei campi come fa zod su PC.
function validate(o) {
  if (!o || typeof o !== 'object') throw new Error('Risposta dell\'AI non leggibile');
  return {
    found: !!o.found,
    category: CATS.includes(o.category) ? o.category : 'manga',
    series_title: String(o.series_title || ''),
    volume_number: Number.isInteger(o.volume_number) ? o.volume_number : null,
    issue_title: String(o.issue_title || ''),
    publisher: String(o.publisher || ''),
    authors: String(o.authors || ''),
    edition: String(o.edition || ''),
    cover_variant: String(o.cover_variant || ''),
    language: String(o.language || ''),
    confidence: Number(o.confidence) || 0,
  };
}

const splitDataUrl = dataUrl => {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(dataUrl || '');
  if (!m) throw new Error('Immagine non valida');
  return { mediaType: m[1].toLowerCase(), data: m[2] };
};

// ---------- Gemini ----------
export async function geminiIdentify(dataUrl, key, hint, postJson) {
  if (!key) throw new Error('Manca la chiave di Gemini: aggiungila in Impostazioni');
  const img = splitDataUrl(dataUrl);
  let last = null;
  for (const model of MODELS) {
    try {
      const body = await postJson(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        contents: [{ parts: [{ inline_data: { mime_type: img.mediaType, data: img.data } }, { text: prompt(hint) }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: GEMINI_SCHEMA, temperature: 0 },
      }, { 'x-goog-api-key': key });
      const text = body?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      return validate(JSON.parse(text));
    } catch (e) {
      if ([404, 429, 503].includes(e.status) || e instanceof SyntaxError) { last = new Error(`Gemini (${model}): ${e.message}`); continue; }
      if (e.status === 400 && /API key/i.test(e.message)) throw new Error('Chiave Gemini non valida');
      if (e.status === 403) throw new Error('Gemini: la chiave non ha accesso (attiva l\'API "Generative Language" sul progetto Google della chiave)');
      throw e;
    }
  }
  throw last || new Error('Gemini non disponibile');
}

export async function geminiTest(key, getJsonWithHeaders) {
  try {
    const body = await getJsonWithHeaders('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', { 'x-goog-api-key': key });
    const flash = (body.models || []).filter(m => /flash/.test(m.name)).length;
    return `Chiave Gemini valida (${flash} modelli Flash disponibili)`;
  } catch (e) {
    if (e.status === 400) throw new Error('Chiave Gemini non valida: ricopiala da aistudio.google.com');
    if (e.status === 403) throw new Error('La chiave esiste ma non può usare Gemini: creala da aistudio.google.com → Get API key');
    throw e;
  }
}

// ---------- Claude (SDK ufficiale, caricato solo quando serve) ----------
async function claudeClient(key) {
  const [{ default: Anthropic }, { betaJSONSchemaOutputFormat }] = await Promise.all([
    import('../vendor/anthropic/index.mjs'),
    import('../vendor/anthropic/helpers/beta/json-schema.mjs'),
  ]);
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90_000 });
  return { Anthropic, client, betaJSONSchemaOutputFormat };
}

function claudeError(Anthropic, e) {
  if (e instanceof Anthropic.AuthenticationError) return new Error('Chiave Claude non valida: ricopiala da platform.claude.com → API keys');
  if (e instanceof Anthropic.PermissionDeniedError) return new Error('Claude: la chiave non ha i permessi (credito esaurito o account da verificare?)');
  if (e instanceof Anthropic.RateLimitError) return new Error('Claude: troppe richieste, riprova tra poco');
  if (e instanceof Anthropic.APIConnectionError) return new Error('Claude non raggiungibile: controlla la connessione');
  if (e instanceof Anthropic.APIError) return new Error(`Claude: errore ${e.status ?? ''} ${e.message}`.trim());
  return e;
}

export async function claudeIdentify(dataUrl, key, hint) {
  if (!key) throw new Error('Manca la chiave di Claude: aggiungila in Impostazioni');
  const img = splitDataUrl(dataUrl);
  const { Anthropic, client, betaJSONSchemaOutputFormat } = await claudeClient(key);
  try {
    const res = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaJSONSchemaOutputFormat(CLAUDE_SCHEMA) },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } },
          { type: 'text', text: prompt(hint) },
        ],
      }],
    });
    if (res.stop_reason === 'refusal') throw new Error('Claude non ha voluto analizzare questa immagine');
    return validate(res.parsed_output);
  } catch (e) {
    throw claudeError(Anthropic, e);
  }
}

export async function claudeTest(key) {
  const { Anthropic, client } = await claudeClient(key);
  try {
    await client.models.retrieve('claude-opus-5-5');
    return 'Chiave Claude valida';
  } catch (e) {
    if (e instanceof Anthropic.NotFoundError) return 'Chiave Claude valida, ma il modello usato da Hondana non è disponibile per questo account';
    throw claudeError(Anthropic, e);
  }
}
