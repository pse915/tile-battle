// 그랑프리 코스 검사: node tests/seorabeol-gp.test.mjs
import assert from 'node:assert/strict';
import { buildWorld, racingLine, ROAD_W } from '../games/seorabeol-gp/js/course.js';
import { COURSES, idsOf, loadMap } from '../games/seorabeol-gp/js/maps/index.js';
import { lakeDist, pondDist, TOMBS } from '../games/seorabeol-gp/js/maps/gyeongju.js';

const worlds = {}, at = [];
for (const c of COURSES) {
  if (!worlds[c.map]) worlds[c.map] = await buildWorld(await loadMap(c.map), idsOf(c.map));
  const w = worlds[c.map], p = w.paths[idsOf(c.map).indexOf(c.id)], L = racingLine(p);
  at.push({ w, p });
  let t = 0, minR = 1e9, steep = 0, lake = 99, tomb = 99, gap = 0;
  for (let i = 0; i < p.n; i++) {
    if (i >= p.s0 && i < p.s0 + p.lapN) t += p.ds / L.v[i];
    if (!p.open || (i > 4 && i < p.n - 5)) minR = Math.min(minR, 1 / Math.abs(p.k[i] || 1e-9));
    steep = Math.max(steep, Math.abs(p.slope[i]));
    if (c.map === 'gyeongju') {
      lake = Math.min(lake, lakeDist(p.x[i], p.z[i]));
      assert.ok(pondDist(p.x[i], p.z[i]) > ROAD_W + 4, `${c.id}: 연못과 길이 겹침`);
      for (const q of TOMBS) tomb = Math.min(tomb, Math.hypot(q[0] - p.x[i], q[1] - p.z[i]) - q[2]);
    }
    gap = Math.max(gap, Math.abs(w.ground(p.x[i], p.z[i]) - p.y[i]));
  }
  console.log(c.name, `${(p.length / 1000).toFixed(2)}km`, `예상 ${t.toFixed(0)}초`, `최소 반지름 ${minR.toFixed(0)}m`, `경사 ${(steep * 100).toFixed(0)}%`);
  assert.ok(gap < 0.6, `${c.id}: 길 높이가 ${gap.toFixed(2)}m 어긋남`);
  assert.ok(minR > 17.5 && steep < 0.2 && lake > ROAD_W + 3 && tomb > ROAD_W, c.id);
  assert.ok(Math.abs(p.length / 1000 - c.km) < 0.15, `${c.id}: 목록의 거리와 다름 ${p.length}`);
}
for (const w of Object.values(worlds)) for (const q of w.places) assert.ok(q.info && q.name);
console.log('그랑프리: 코스·지형 통과');

// ---- 물리와 AI: 차종마다 혼자 한 바퀴, 여덟 대가 함께 한 바퀴 ----
import { newBody, place, stepCar } from '../games/seorabeol-gp/js/physics.js';
import { Tracker, aiDrive, bump, steerHelp } from '../games/seorabeol-gp/js/driver.js';
import { CARS as SPEC } from '../games/seorabeol-gp/js/specs.js';
const none = () => {};
function run(k, specs, laps = 1, dt = 1 / 120) {
  const { w, p } = at[k], line = racingLine(p);
  const cars = specs.map((C, i) => { const b = newBody(C); place(b, p, p.at(p.s0 - 5 - i * 4), i % 2 ? 3 : -3, w); const tr = new Tracker(p, -5 - i * 4); return { b, tr, line, skill: 0.97 - i * 0.015, bias: 0, wob: 0, stuck: 0, inp: { steer: 0, throttle: 0, brake: 0 }, resets: 0, hits: 0, time: 0, top: 0 }; });
  for (let t = 0; t < 420 && cars.some((c) => !c.time); t += dt) {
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
for (const k of COURSES.keys()) for (const C of k < 3 ? SPEC : [SPEC[(k + 1) % 4], SPEC[3]]) {
  const [c] = run(k, [C]);
  console.log(COURSES[k].name, C.name, `${c.time.toFixed(1)}초`, `최고 ${(c.top * 3.6).toFixed(0)}km/h`, `부딪힘 ${c.hits}`, `되돌림 ${c.resets}`);
  assert.ok(c.time > 0 && c.resets === 0, '완주 실패');
}
const pack = run(1, Array.from({ length: 8 }, (_, i) => SPEC[i % SPEC.length]));
console.log('8대 경주', pack.map((c) => `${c.time.toFixed(0)}초/${c.resets}`).join(' '));
assert.ok(pack.every((c) => c.time > 0) && pack.reduce((s, c) => s + c.resets, 0) <= 2);
console.log('그랑프리: 물리·AI 통과');

// ---- 자판으로 서툴게 모는 사람(반응 0.15~0.25초, 켜고 끄기만 하는 조향)도 길을 벗어나지 않아야 함 ----
import { Input } from '../games/seorabeol-gp/js/input.js';
function human(k, C, { delay = 0.15, cut = 0.85, dead = 0.04, assist = 2, wet = 0, laps = 1 } = {}) {
  const { w, p: P } = at[k], L = racingLine(P), b = newBody(C), tr = new Tracker(P, -5); place(b, P, P.at(P.s0 - 5), 0, w);
  const I = Object.assign(Object.create(Input.prototype), { k: { up: true }, t: {}, steer: 0, ts: null, padPrev: {} }), inp = {}, q = [];
  let off = 0, rst = 0, hit = 0, spin = 0, T = 0, mx = 0, lost = 0;
  for (; T < 400 && tr.total < P.lapN * laps; T += 1 / 60) {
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
  assert.ok(r.rst === 0 && r.off < 1 && r.T < 260, '사람이 몰기 어려움');
}
// 드리프트: 1초 미끄러뜨린 뒤 놓으면 스스로 자세를 되찾아야 함
for (const C of SPEC) {
  const b = newBody(C), { w, p: P } = at[0]; place(b, P, 40, 0, w); b.vx = 30; let max = 0;
  for (let s = 0; s < 420; s++) { const on = s < 110; stepCar(b, { steer: on ? 0.8 : 0, throttle: 1, brake: 0, hand: on }, 1 / 120, w, none, 0, 2); max = Math.max(max, Math.abs(Math.atan2(b.vy, Math.abs(b.vx)))); }
  const end = Math.abs(Math.atan2(b.vy, Math.abs(b.vx)));
  console.log('드리프트', C.name, `최대 ${(max * 57.3).toFixed(0)}도`, `끝 ${(end * 57.3).toFixed(0)}도`, `${(b.vx * 3.6).toFixed(0)}km/h`);
  assert.ok(max > 0.25 && max < 1.4 && end < 0.12 && b.vx > 5);
}
console.log('그랑프리: 조작감 통과');
