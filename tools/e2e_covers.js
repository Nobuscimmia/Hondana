(async () => {
  const { findVolumeCovers } = await import('./js/covers.js');
  const P = await import('./js/platform.js');
  const out = {};
  for (const q of [
    { title: 'Berserk', n: 5, category: 'manga' },
    { title: 'One Piece', n: 100, category: 'manga' },
    { title: 'Vagabond', n: 3, category: 'manga' },
    { title: 'Batman', n: 1, category: 'comics' },
    { title: 'Dylan Dog', n: 401, category: 'fumetti' },
  ]) {
    const r = await findVolumeCovers(q);
    out[`${q.title} ${q.n}`] = { found: r.candidates.length, top: r.candidates.slice(0, 3).map(c => `${c.source} | ${c.label} | ${c.score.toFixed(2)}`), errors: r.errors };
  }
  for (const provider of ['gemini', 'claude']) {
    try { await P.identifyCover('data:image/jpeg;base64,' + btoa('x'.repeat(3000)), { provider, key: 'chiave-finta' }); out[provider] = 'nessun errore?'; }
    catch (e) { out[provider] = e.message.replace(/^Error invoking remote method 'ai:identify': (Error: )?/, ''); }
  }
  return out;
})()
