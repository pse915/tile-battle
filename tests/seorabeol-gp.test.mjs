// 그랑프리 코스 검사: node tests/seorabeol-gp.test.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildWorld, racingLine, ROAD_W } from '../games/seorabeol-gp/js/course.js';
import { COURSES, idsOf, loadMap } from '../games/seorabeol-gp/js/maps/index.js';

const worlds = {}, at = [];
for (const c of COURSES) {
  if (!worlds[c.map]) worlds[c.map] = await buildWorld(await loadMap(c.map), idsOf(c.map));
  const w = worlds[c.map], p = w.paths[idsOf(c.map).indexOf(c.id)], L = racingLine(p);
  at.push({ w, p });
  let t = 0, minR = 1e9, steep = 0, gap = 0;
  for (let i = 0; i < p.n; i++) {
    if (i >= p.s0 && i < p.s0 + p.lapN) t += p.ds / L.v[i];
    if (!p.open || (i > 4 && i < p.n - 5)) minR = Math.min(minR, 1 / Math.abs(p.k[i] || 1e-9));
    steep = Math.max(steep, Math.abs(p.slope[i]));
    if (w.map.inland) { // 경주: 길이 고분을 넘거나 호수에 잠기면 안 됨
      assert.ok(w.map.tombH(p.x[i], p.z[i]) < 0.3, `${c.id}: 길이 고분 위를 지남 ${i}`);
      if (p.kind?.[i] !== 1) assert.ok(w.map.waterAt(p.x[i], p.z[i]) < p.y[i] - 0.3, `${c.id}: 길이 물에 잠김 ${i}`);
    }
    gap = Math.max(gap, Math.abs(w.ground(p.x[i], p.z[i]) - p.y[i]));
  }
  console.log(c.name, `${(p.length / 1000).toFixed(2)}km`, `예상 ${t.toFixed(0)}초`, `최소 반지름 ${minR.toFixed(0)}m`, `경사 ${(steep * 100).toFixed(0)}%`);
  assert.ok(gap < 0.6, `${c.id}: 길 높이가 ${gap.toFixed(2)}m 어긋남`);
  assert.ok(minR > 12 && steep < 0.2, c.id);
  assert.ok(Math.abs(p.length / 1000 - c.km) < 0.15, `${c.id}: 목록의 거리와 다름 ${p.length}`);
}
for (const w of Object.values(worlds)) for (const q of w.places) assert.ok(q.info && q.name);
console.log('그랑프리: 코스·지형 통과');

// ---- 물리와 AI: 차종마다 혼자 한 바퀴, 여덟 대가 함께 한 바퀴 ----
import { newBody, place, stepCar } from '../games/seorabeol-gp/js/physics.js';
import { Tracker, aiDrive, bump, steerHelp } from '../games/seorabeol-gp/js/driver.js';
import { CARS as SPEC } from '../games/seorabeol-gp/js/specs.js';
import { MAKERS } from '../games/seorabeol-gp/js/specs.js';
assert.deepEqual([...new Set(SPEC.map((c) => c.mk))].filter((m) => !MAKERS.includes(m)), [], '회사 고르기 목록에 없는 회사');
assert.equal(new Set(SPEC.map((c) => c.id)).size, SPEC.length, '같은 차가 두 번');
const none = () => {};
function run(k, specs, laps = 1, dt = 1 / 120) {
  const { w, p } = at[k], line = racingLine(p);
  const cars = specs.map((C, i) => { const b = newBody(C); place(b, p, p.at(p.s0 - 5 - i * 4), i % 2 ? 3 : -3, w); const tr = new Tracker(p, -5 - i * 4); return { b, tr, line, skill: 0.97 - i * 0.015, bias: 0, wob: 0, stuck: 0, inp: { steer: 0, throttle: 0, brake: 0 }, resets: 0, hits: 0, time: 0, top: 0 }; });
  for (let t = 0; t < 900 && cars.some((c) => !c.time); t += dt) {
    for (const c of cars) {
      if (aiDrive(c, cars, dt)) { c.resets++; c.stuck = 0; place(c.b, p, c.tr.i, 0, w); }
      stepCar(c.b, c.inp, dt, w, none); c.tr.update(c.b);
      c.top = Math.max(c.top, c.b.vx); if (c.b.hit > 2) { c.hits++; if (process.env.V) console.log('  hit', c.tr.i, c.b.hit.toFixed(1), (c.b.vx*3.6).toFixed(0), p.x[c.tr.i].toFixed(0), p.z[c.tr.i].toFixed(0), c.b.slip.toFixed(2)); }
      assert.ok(Number.isFinite(c.b.x + c.b.vx + c.b.r), '계산이 깨짐');
      if (!c.time && c.tr.total >= p.lapN * laps) c.time = t;
    }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) bump(cars[i].b, cars[j].b);
  }
  return cars;
}
// 차가 많아 한 대씩 도는 검사는 여덟 묶음으로 나눠 동시에 돌림(빠뜨리는 조합 없음)
const solo = [...COURSES.keys()].flatMap((k) => (k < 3 ? SPEC : [SPEC[(k + 1) % 4], SPEC[3]]).map((C) => [k, C])), PARTS = 8, part = process.env.GP_PART;
if (part !== undefined) {
  const bad = [];
  solo.forEach(([k, C], i) => {
    if (i % PARTS !== +part) return;
    const [c] = run(k, [C]);
    console.log(COURSES[k].name, C.name, `${(c.time || 0).toFixed(1)}초`, `최고 ${(c.top * 3.6).toFixed(0)}km/h`, `부딪힘 ${c.hits}`, `되돌림 ${c.resets}`);
    if (!(c.time > 0 && c.resets === 0)) bad.push(`${COURSES[k].name} ${C.id}`);
  });
  if (bad.length) console.log('완주 실패:', bad.join(', '));
  process.exit(bad.length ? 1 : 0);
}
const outs = await Promise.all(Array.from({ length: PARTS }, (_, i) => new Promise((ok) => execFile(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, GP_PART: String(i) }, maxBuffer: 1e8 }, (err, out, er) => ok({ err, out, er })))));
const lines = outs.flatMap((o) => o.out.split('\n').filter((l) => l.includes('되돌림')));
console.log(lines.join('\n'));
assert.ok(outs.every((o) => !o.err), outs.map((o) => (o.err ? (o.out.match(/완주 실패:.*/) || [o.er])[0] : '')).filter(Boolean).join('\n'));
assert.equal(lines.length, solo.length, '빠진 주행 검사');
const pack = run(1, Array.from({ length: 8 }, (_, i) => SPEC[i % SPEC.length]));
console.log('8대 경주', pack.map((c) => `${c.time.toFixed(0)}초/${c.resets}`).join(' '));
assert.ok(pack.every((c) => c.time > 0) && pack.reduce((s, c) => s + c.resets, 0) <= 2);
console.log('그랑프리: 물리·AI 통과');

// ---- 자판으로 서툴게 모는 사람(반응 0.15~0.25초, 켜고 끄기만 하는 조향)도 길을 벗어나지 않아야 함 ----
import { Input } from '../games/seorabeol-gp/js/input.js';
function human(k, C, { delay = 0.15, cut = 0.85, dead = 0.04, assist = 2, wet = 0, laps = 1 } = {}) {
  const { w, p: P } = at[k], L = racingLine(P), b = newBody(C), tr = new Tracker(P, -5); place(b, P, P.at(P.s0 - 5), 0, w);
  const I = Object.assign(Object.create(Input.prototype), { k: { up: true }, t: {}, steer: 0, gas: 0, pg: 0, ts: null, padPrev: {} }), inp = {}, q = [];
  let off = 0, rst = 0, hit = 0, spin = 0, T = 0, mx = 0, lost = 0;
  for (; T < 700 && tr.total < P.lapN * laps; T += 1 / 60) {
    const v = Math.abs(b.vx), i = (tr.i + Math.round((7 + v * 0.55) / P.ds)) % P.n, x = P.x[i] + P.nx[i] * L.off[i] * 0.7, z = P.z[i] + P.nz[i] * L.off[i] * 0.7;
    let a = Math.atan2(x - b.x, z - b.z) - b.h; a = Math.atan2(Math.sin(a), Math.cos(a));
    let cap = 99; for (let d = 0; d < 70; d += 3) cap = Math.min(cap, Math.sqrt((L.cap[(tr.i + d) % P.n] * cut) ** 2 + 2 * 7 * Math.max(0, d * P.ds - v * 0.2)));
    q.push([a, cap]); const o = q.length > delay * 60 ? q.shift() : [0, 99];
    I.k.left = o[0] > dead; I.k.right = o[0] < -dead; I.k.down = v > o[1]; I.k.up = v <= o[1];
    I.read(1 / 60, inp, b.vx); steerHelp(inp, b, tr, assist, 1 / 60);
    for (let s = 0; s < 2; s++) { stepCar(b, inp, 1 / 120, w, () => {}, wet, assist); tr.update(b); if (b.hit > 2) hit++; }
    if (tr.off > 9) off += 1 / 60; if (b.slip > 0.5) spin += 1 / 60; mx = Math.max(mx, v);
    if (tr.off > 30 || b.inWater) { rst++; place(b, P, tr.i, 0, w); tr.off = 0; }
  }
  return { T, off, rst, hit, spin, mx };
}
for (const [k, c, o] of [[3, 3, {}], [5, 1, {}], [6, 0, {}], [8, 2, {}], [0, 0, {}], [1, 1, {}], [1, 2, {}], [2, 0, { delay: 0.25 }], [1, 0, { wet: 1 }]]) {
  const r = human(k, SPEC[c], o);
  console.log('사람 운전', COURSES[k].name, SPEC[c].name, `${r.T.toFixed(0)}초`, `벗어남 ${r.off.toFixed(1)}초`, JSON.stringify(o));
  assert.ok(r.rst === 0 && r.off < 1 && r.T < Math.max(260, COURSES[k].km * 26), '사람이 몰기 어려움'); // 긴 코스는 거리만큼 넉넉히
}
// 드리프트: 1초 미끄러뜨린 뒤 놓으면 스스로 자세를 되찾아야 함
for (const C of SPEC.filter((c) => !c.bike)) { // 바이크는 미끄러뜨리지 않음(안쪽으로 눕혀 돎)
  const b = newBody(C), { w, p: P } = at[0]; place(b, P, 40, 0, w); b.vx = 30; let max = 0;
  for (let s = 0; s < 420; s++) { const on = s < 110; stepCar(b, { steer: on ? 0.8 : 0, throttle: 1, brake: 0, hand: on }, 1 / 120, w, none, 0, 2); max = Math.max(max, Math.abs(Math.atan2(b.vy, Math.abs(b.vx)))); }
  const end = Math.abs(Math.atan2(b.vy, Math.abs(b.vx)));
  console.log('드리프트', C.name, `최대 ${(max * 57.3).toFixed(0)}도`, `끝 ${(end * 57.3).toFixed(0)}도`, `${(b.vx * 3.6).toFixed(0)}km/h`);
  assert.ok(max > 0.25 && max < 1.4 && end < 0.12 && b.vx > 5);
}
{ // 자판 스로틀은 부드럽게 오르고, 터치 가속 페달은 민 만큼, 자동 가속은 늘 끝까지, 브레이크를 밟으면 풀림
  const I = Object.assign(Object.create(Input.prototype), { k: { up: true }, t: {}, steer: 0, gas: 0, pg: 0, ts: null, padPrev: {} }), o = {}, go = (s) => { for (let i = 0; i < s * 60; i++) I.read(1 / 60, o, 10); return o.throttle; };
  assert.ok(go(0.1) < 0.3 && go(0.6) === 1); I.k = {}; assert.equal(go(0.4), 0);
  I.touch = true; I.auto = false; assert.equal(go(0.1), 0); I.pg = 0.4; assert.equal(go(0.1), 0.4); I.t.brake = true; assert.equal(go(0.1), 0);
  I.t = {}; I.auto = true; assert.equal(go(0.1), 1);
}
console.log('그랑프리: 조작감 통과');

// ---- 변속기: 내연기관 차마다 실제 기어비가 있고, 그 차에 맞는 속도에서 단이 오르는지 ----
{
  const { GEARS, SOFT } = await import('../games/seorabeol-gp/js/gears.js');
  const { iceOf, gearbox } = await import('../games/seorabeol-gp/js/physics.js');
  const ids = new Set(SPEC.filter((c) => c.ice).map((c) => c.id));
  for (const id of Object.keys(GEARS)) assert.ok(ids.has(id), `${id}: 없는 차의 기어비`);
  // 속도를 조금씩 올리며 단이 오른 속도(km/h)를 모음
  const ups = (C, thr) => { const b = newBody(C), out = []; let g = 1; for (b.vx = 0; b.vx < C.vmax * 0.98; b.vx += 0.02) { gearbox(b, thr, 0, 1 / 60); if (b.gear !== g) { assert.equal(b.gear, g + 1, `${C.id}: 단이 오르내림`); g = b.gear; out.push(b.vx * 3.6); } } return out; };
  const seen = new Set(), tops = new Set();
  for (const C of SPEC) if (C.ice) {
    assert.ok(GEARS[C.id], `${C.id}: 기어비 없음`); const E = iceOf(C);
    if (E.cvt) { assert.equal(ups(C, 1).length, 0); continue; }
    for (let i = 1; i < E.k.length; i++) assert.ok(E.k[i] < E.k[i - 1], `${C.id}: ${i + 1}단이 아랫단보다 느림`);
    const hard = ups(C, 1), soft = ups(C, 0.25); assert.ok(soft.length >= hard.length && soft[0] <= hard[0], `${C.id}: 살살 밟을 때 더 늦게 변속`); seen.add(hard.map((v) => v.toFixed(1)).join());
    // 평소 운전 차는 끝까지 밟아도 140km/h 안에서 마지막 단에 들어가되 그 속도가 차마다 다르고, 스포츠카는 한계 가까이까지 끎
    if (E.calm) { assert.ok(hard.length === E.k.length - 1 && hard.at(-1) < 140, `${C.id}: 마지막 단이 너무 늦음 ${hard.map(Math.round)}`); tops.add(hard.at(-1).toFixed(1)); }
    else assert.ok(E.hi[0] >= E.red * 0.9, `${C.id}: 스포츠카가 너무 일찍 변속`);
    assert.ok(soft.length === E.k.length - 1, `${C.id}: 살살 몰면 마지막 단까지 못 감 ${soft.map(Math.round)}`);
  }
  for (const C of SPEC) if (C.bike && !iceOf(C).cvt) {
    const w = SOFT[C.id], E = iceOf(C); assert.equal(w?.length, E.k.length - 1, `${C.id}: 권장 변속 속도 개수`);
    ups(C, 0.05).forEach((v, i) => assert.ok(Math.abs(v - w[i]) < 3, `${C.id}: 살살 몰 때 ${i + 1}단 ${v}`));
  }
  assert.ok(tops.size > 150, `마지막 단에 드는 속도가 비슷함 ${tops.size}`);
  assert.ok(seen.size > 200, `차마다 변속 속도가 비슷함 ${seen.size}`);
  const c = ups(SPEC.find((q) => q.id === 'carnival'), 1); assert.ok(c[0] > 27 && c[0] < 38 && c[1] > 40 && c[1] < 52 && c.at(-1) > 90, `카니발 변속 속도 ${c}`);
  console.log('그랑프리: 변속기 통과');
}

// ---- 소리: 차마다 엔진 소리표가 있고, 밟으면 엔진이 실제로 커지는지(명령이 빠져 무음이 된 적이 있음) ----
{
  const { CAR_SOUND, CAR_RPM, engineLoop, engineOf } = await import('../games/seorabeol-gp/js/carsound.js');
  const ids = new Set(SPEC.map((c) => c.id));
  for (const id of Object.keys(CAR_SOUND)) assert.ok(ids.has(id), `${id}: 없는 차의 소리`);
  for (const C of SPEC) if (C.ice && !C.bike) assert.ok(CAR_SOUND[C.id], `${C.id}: 엔진 소리표 없음`);
  for (const p of new Set(Object.values(CAR_SOUND).map((p) => p))) {
    const d = engineLoop(16000, p, CAR_RPM[3]); let e = 0; for (const v of d) { assert.ok(Math.abs(v) <= 1); e += v * v; }
    assert.ok(Math.sqrt(e / d.length) > 0.2, '엔진 토막이 너무 작음');
  }
  const par = () => ({ value: 0, setTargetAtTime(v) { this.value = v; }, setValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ gain: par(), frequency: par(), detune: par(), Q: par(), playbackRate: par(), connect: (n) => n, start() {}, stop() {} });
  const old = globalThis.window;
  globalThis.window = { AudioContext: class { constructor() { this.sampleRate = 16000; this.currentTime = 0; this.destination = {}; } createGain() { return node(); } createBiquadFilter() { return node(); } createOscillator() { return node(); } createBufferSource() { return node(); } createBuffer(n, len) { return { getChannelData: () => new Float32Array(len), copyToChannel() {} }; } } };
  const { RaceAudio } = await import('../games/seorabeol-gp/js/audio.js');
  for (const id of ['stinger33', 'bmwm5', 'ioniq5n', 'model3', 'r1']) {
    const C = SPEC.find((c) => c.id === id), a = new RaceAudio(), b = newBody(C), g = () => (C.bike ? a.bk.g : engineOf(C) ? a.en.g : a.ev.bus).gain.value; a.unlock(); a.engine(true); b.vx = 25; b.erpm = 4000; b.rpm = 0.6; b.road = true;
    const go = (thr, brk) => { for (let i = 0; i < 40; i++) { a.ctx.currentTime += 1 / 60; a.drive(b, thr, brk); } return g(); };
    const off = go(0, 0), on = go(1, 0); assert.ok(off > 0.01 && on > off * 1.3 && on > 0.12, `${id}: 가속해도 엔진 소리가 안 커짐 ${off} ${on}`);
    go(0, 1); assert.ok(a.e.pad.g.gain.value > 0.05, `${id}: 브레이크 소리 없음`);
  }
  globalThis.window = old;
  console.log('그랑프리: 소리 통과');
}
