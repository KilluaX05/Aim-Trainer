'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/core.js');
const DAY = C.DAY, NOW = new Date(2026, 5, 20, 12).getTime();
let id = 0;
const run = (o = {}) => C.cleanRun({ id: 'r' + id++, t: NOW, mode: 'gridshot', dur: 60, diff: 1, score: 6000, acc: 90, shots: 100, hits: 90, streak: 9, gapMs: 600, x: {}, ...o });
const many = (n, o) => Array.from({ length: n }, (_, i) => run({ t: NOW - (n - i) * 60000, ...o }));

test('cm/360 coincide con Valorant y es reversible', () => {
  assert.ok(Math.abs(C.cm360(0.4, 800) - 40.82) < 0.01);
  assert.ok(Math.abs(C.sensFromCm(C.cm360(0.35, 1600), 1600) - 0.35) < 1e-9);
});
test('importa códigos de mira y rechaza basura', () => {
  const c = C.parseCrosshair('0;s;1;P;c;5;h;0;0l;4;0o;2;0a;1;0f;0;1b;0;S;c;1');
  assert.deepEqual([c.color, c.len, c.gap, c.outline], ['#00ffff', 4, 2, false]);
  assert.equal(C.parseCrosshair('hola'), null);
  assert.equal(C.parseCrosshair(''), null);
});
test('partidas importadas inválidas se descartan y las repetidas no se duplican', () => {
  const a = run();
  const bad = [null, {}, { ...a, id: '<img>' }, { ...a, id: 'z', mode: '__proto__' }, { ...a, id: 'y', score: 'x' }, { ...a, id: 'w', dur: 0 }];
  const m = C.mergeRuns([a], [...bad, a, run()]);
  assert.equal(m.added, 1); assert.equal(m.runs.length, 2);
  assert.equal(C.cleanSettings({ sens: 'a', ch: { color: 'red;x' } }).ch.color, '#00ff66');
});
test('30 s y 60 s con el mismo ritmo dan el mismo nivel', () => assert.equal(C.rate('micro', 3000, 30), C.rate('micro', 6000, 60)));
test('el avance compara con las tres primeras partidas y exige seis', () => {
  assert.equal(C.profile(many(5)).skills.gridshot.delta, null);
  const p = C.profile([...many(3, { t: NOW - DAY, score: 3000 }), ...many(5, { score: 9000 })]);
  assert.ok(p.skills.gridshot.delta > 40); assert.equal(p.progress, p.skills.gridshot.delta);
});
test('racha de días', () => {
  assert.equal(C.dayStreak([run({ t: NOW - DAY }), run({ t: NOW - 2 * DAY }), run({ t: NOW - 4 * DAY })], NOW), 2);
  assert.equal(C.dayStreak([run({ t: NOW - 3 * DAY })], NOW), 0);
});
test('detecta fallos concretos', () => {
  const ids = r => C.insights(r).map(i => i.id);
  assert.ok(ids(many(5, { x: { over: 8, under: 1 } })).includes('over'));
  assert.ok(ids(many(5, { x: { over: 1, under: 8 } })).includes('under'));
  const s = C.insights(many(5, { x: { nL: 20, nR: 20, tL: 16000, tR: 12000 } })).find(i => i.id === 'side');
  assert.equal(s.mod.side, 'left');
  assert.ok(ids(many(3, { mode: 'counter', shots: 20, x: { mv: 9 } })).includes('moving'));
  assert.ok(ids(many(3, { mode: 'flash', x: { fN: 10, fD: 3 } })).includes('flash'));
  assert.ok(ids(many(3, { mode: 'preaim', x: { pN: 20, pE: 40, pY: -30 } })).includes('height'));
  assert.ok(ids(many(3, { mode: 'entry', x: { wN: 10, die: 6 } })).includes('entry'));
  assert.deepEqual(C.insights([]), []);
});
test('el plan prioriza lo no medido y luego lo más flojo', () => {
  const p0 = C.buildPlan([], 10, NOW);
  assert.equal(p0.items.length, 10); assert.equal(p0.items[0].mode, 'gridshot');
  assert.equal(new Set(p0.items.map(i => i.mode)).size, C.MODE_IDS.length);
  const runs = C.MODE_IDS.flatMap(m => many(5, { mode: m, score: m === 'recoil' ? 1200 : C.MODES[m].hi * 0.8 }));
  const p = C.buildPlan(runs, 10, NOW), n = p.items.filter(i => i.mode === 'recoil').length;
  assert.ok(n >= 3); assert.ok(p.items[0].goal > 0);
});
