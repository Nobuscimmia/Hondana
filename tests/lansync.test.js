// Sincronizzazione diretta PC ↔ telefono sulla stessa rete Wi-Fi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSeries } from '../app/js/core/model.js';
import { seriesHash, settingsHash } from '../app/js/core/sync.js';
import { planMerge, finishMerge, applyIncoming, emptyLanBase, pairUri, parsePairUri, parseHostInput, isLanHost, subnetHosts } from '../app/js/core/lansync.js';

const mk = (id, title, extra = {}) => normalizeSeries({ id, title, updatedAt: '2026-12-01T10:00:00.000Z', ...extra });
const clone = x => JSON.parse(JSON.stringify(x));

// Un giro completo: il telefono confronta, il PC applica, il telefono finisce.
function round(phone, pc, base, phoneSettings = null, pcSettings = null) {
  const plan = planMerge(phone, clone(pc), base, phoneSettings, pcSettings);
  const inc = applyIncoming(pc, clone({ upserts: plan.upserts, deletes: plan.deletes }));
  const fin = finishMerge(phone, plan, base, inc.conflicts);
  return { phone: fin.series, pc: inc.series, base: fin.base, plan, conflicts: inc.conflicts };
}

test('primo collegamento: le due librerie si uniscono', () => {
  const both = mk('b', 'Berserk');
  const r = round([mk('p', 'Solo telefono'), both], [both, mk('c', 'Solo PC')], emptyLanBase());
  assert.deepEqual(r.phone.map(s => s.id).sort(), ['b', 'c', 'p']);
  assert.deepEqual(r.pc.map(s => s.id).sort(), ['b', 'c', 'p']);
  assert.equal(r.conflicts.length, 0);
  // il giro dopo non c'è più niente da fare
  const again = planMerge(r.phone, clone(r.pc), r.base);
  assert.equal(again.take.length + again.drop.length + again.upserts.length + again.deletes.length, 0);
});

test('modifica da una parte sola: passa all\'altra', () => {
  let { phone, pc, base } = round([mk('a', 'Akira')], [], emptyLanBase());
  // sul telefono
  phone = clone(phone); phone[0].rating = 5;
  ({ phone, pc, base } = round(phone, pc, base));
  assert.equal(pc[0].rating, 5);
  // sul PC
  pc = clone(pc); pc[0].notes = 'prestato a Luca';
  ({ phone, pc, base } = round(phone, pc, base));
  assert.equal(phone[0].notes, 'prestato a Luca');
  assert.equal(phone[0].rating, 5);
});

test('cancellazioni: si propagano, ma una modifica vince su una cancellazione', () => {
  let { phone, pc, base } = round([mk('a', 'Akira'), mk('b', 'Blame!')], [], emptyLanBase());
  // cancellata sul telefono -> sparisce dal PC
  ({ phone, pc, base } = round(phone.filter(s => s.id !== 'a'), pc, base));
  assert.deepEqual(pc.map(s => s.id), ['b']);
  // cancellata sul PC -> sparisce dal telefono
  ({ phone, pc, base } = round(phone, [], base));
  assert.deepEqual(phone.map(s => s.id), []);
  // cancellata sul PC ma modificata sul telefono -> resta e torna sul PC
  ({ phone, pc, base } = round([mk('c', 'Claymore')], [], base));
  const edited = clone(phone); edited[0].rating = 4;
  ({ phone, pc, base } = round(edited, [], base));
  assert.equal(pc[0].rating, 4);
});

test('modificata da entrambe le parti: vince la più recente', () => {
  let { phone, pc, base } = round([mk('a', 'Akira')], [], emptyLanBase());
  const p1 = clone(phone); p1[0].rating = 2; p1[0].updatedAt = '2026-12-10T10:00:00.000Z';
  const c1 = clone(pc); c1[0].rating = 5; c1[0].updatedAt = '2026-12-10T11:00:00.000Z';
  let r = round(p1, c1, base);
  assert.equal(r.phone[0].rating, 5); assert.equal(r.pc[0].rating, 5);
  const p2 = clone(r.phone); p2[0].rating = 1; p2[0].updatedAt = '2026-12-11T10:00:00.000Z';
  const c2 = clone(r.pc); c2[0].rating = 3; c2[0].updatedAt = '2026-12-10T12:00:00.000Z';
  r = round(p2, c2, r.base);
  assert.equal(r.phone[0].rating, 1); assert.equal(r.pc[0].rating, 1);
});

test('il PC rifiuta una modifica fatta su una versione vecchia (cambiata nel frattempo)', () => {
  const { phone, pc, base } = round([mk('a', 'Akira')], [], emptyLanBase());
  const p1 = clone(phone); p1[0].rating = 2;
  const plan = planMerge(p1, clone(pc), base);
  const pcNow = clone(pc); pcNow[0].notes = 'cambiata sul PC mentre il telefono parlava';
  const inc = applyIncoming(pcNow, clone({ upserts: plan.upserts, deletes: plan.deletes }));
  assert.deepEqual(inc.conflicts, ['a']);
  assert.equal(inc.series[0].notes, 'cambiata sul PC mentre il telefono parlava');
  const fin = finishMerge(p1, plan, base, inc.conflicts);
  // la base resta quella vecchia: al giro dopo il conflitto si risolve
  assert.equal(fin.base.series.a, base.series.a);
  const again = round(fin.series, inc.series, fin.base);
  assert.equal(again.conflicts.length, 0);
  assert.equal(seriesHash(again.phone[0]), seriesHash(again.pc[0]));
});

test('una modifica fatta sul telefono durante il giro non viene persa', () => {
  const { phone, pc, base } = round([mk('a', 'Akira')], [], emptyLanBase());
  const c1 = clone(pc); c1[0].rating = 5;
  const plan = planMerge(phone, clone(c1), base);
  const during = clone(phone); during[0].notes = 'scritta mentre sincronizzavo';
  const fin = finishMerge(during, plan, base, []);
  assert.equal(fin.series[0].notes, 'scritta mentre sincronizzavo');
  assert.equal(fin.changed, 0);
});

test('impostazioni condivise: valuta e prezzi passano dalla parte giusta', () => {
  const phoneS = { currency: '€', defaultPrice: { manga: 5.9 }, readingGoal: 50 };
  const pcS = { currency: '€', defaultPrice: { manga: 5.9 }, readingGoal: 50 };
  let plan = planMerge([], [], emptyLanBase(), phoneS, pcS);
  assert.equal(plan.settings, null);
  const base = { series: {}, settings: plan.settingsBase };
  plan = planMerge([], [], base, { ...phoneS, readingGoal: 80 }, pcS);
  assert.equal(plan.settings.action, 'push');
  assert.equal(plan.settings.data.readingGoal, 80);
  assert.equal(plan.settings.expect, settingsHash(pcS));
  plan = planMerge([], [], base, phoneS, { ...pcS, currency: '$' });
  assert.equal(plan.settings.action, 'take');
  assert.equal(plan.settings.data.currency, '$');
});

test('codice QR e indirizzi', () => {
  const uri = pairUri({ pcId: 'pc1', name: 'DESKTOP-ANDREA', code: '482913', hosts: ['192.168.1.23', '10.0.0.4'] });
  const p = parsePairUri(uri);
  assert.equal(p.code, '482913'); assert.equal(p.port, 47833); assert.equal(p.name, 'DESKTOP-ANDREA');
  assert.deepEqual(p.hosts, ['192.168.1.23', '10.0.0.4']);
  assert.equal(parsePairUri('https://example.com'), null);
  assert.equal(parsePairUri('hondana:pair?a=8.8.8.8&c=123456'), null, 'solo indirizzi di casa');
  assert.deepEqual(parseHostInput(' 192.168.1.23:5000 '), { host: '192.168.1.23', port: 5000 });
  assert.deepEqual(parseHostInput('192.168.1.23'), { host: '192.168.1.23', port: 47833 });
  assert.equal(parseHostInput('google.com'), null);
  assert.equal(isLanHost('172.20.1.1'), true); assert.equal(isLanHost('172.40.1.1'), false);
  assert.equal(subnetHosts('192.168.1.23').length, 253);
});
