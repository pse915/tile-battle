// 그랑프리 통영·거제 코스 검증: 게임 길을 실제 위도·경도로 되돌려 OSM 도로와 맞대 봄
// node tools/gp-check.mjs <gp-maps.mjs가 받은 자료 폴더> <결과 폴더> [지도 id…]  → 벗어난 구간, 다리·굴 차이, 길 이름 출력
import fs from 'node:fs';
import { loadMap } from '../games/seorabeol-gp/js/maps/index.js';
import { MAPS } from './gp-maps.config.mjs';
const GEO = process.argv[2], OUT = process.argv[3], ids = process.argv.slice(4);
const res = {};
for (const id of ids) {
  const C = MAPS[id], sc = C.scale || 1, [lon0, lat0] = C.center, KX = Math.cos(lat0 * Math.PI / 180) * 111320 * sc, KZ = 111320 * sc, ro = (C.rot || 0) * Math.PI / 180, cs = Math.cos(ro), sn = Math.sin(ro);
  const ll = (X, Z) => { const x = X * cs + Z * sn, z = -X * sn + Z * cs; return [lon0 + x / KX, lat0 - z / KZ]; };
  const m = await loadMap(id), p = m.layout().paths[0];
  const d = JSON.parse(fs.readFileSync(`${GEO}/${C.src}.osm.json`));
  const roads = d.W.filter((w) => w.t.highway && !/footway|path|steps|cycleway|track|service|pedestrian|construction|proposed/.test(w.t.highway));
  const mx = Math.cos(lat0 * Math.PI / 180) * 111320, mz = 111320;
  // 격자에 도로 토막 넣기
  const G = new Map(), cell = 0.0015, key = (a, b) => `${Math.floor(a / cell)},${Math.floor(b / cell)}`;
  for (const w of roads) for (let i = 1; i < w.g.length; i++) { const a = w.g[i - 1], b = w.g[i]; const s = { a, b, w }, K = new Set(), n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 3)) + 1; for (let k = 0; k <= n; k++) K.add(key(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)); for (const q of K) (G.get(q) || G.set(q, []).get(q)).push(s); }
  const near = (lon, lat) => { let best = { d: 1e9 }; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const s of G.get(`${Math.floor(lon / cell) + dx},${Math.floor(lat / cell) + dy}`) || []) {
    const ax = (s.a[0] - lon) * mx, ay = (s.a[1] - lat) * mz, bx = (s.b[0] - lon) * mx, by = (s.b[1] - lat) * mz, vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / (vx * vx + vy * vy || 1))), dd = Math.hypot(ax + vx * t, ay + vy * t);
    if (dd < best.d) best = { d: dd, w: s.w }; } return best; };
  const pts = [], bad = [];
  const last = p.open ? p.n - 1 : p.n;
  for (let i = 0; i < last; i++) {
    const [lon, lat] = ll(p.x[i], p.z[i]), n = near(lon, lat), t = n.w?.t || {};
    const real = t.tunnel ? 2 : t.bridge ? 1 : 0, game = p.kind?.[i] || 0;
    pts.push({ i, s: Math.round(i * p.ds / sc), lon: +lon.toFixed(6), lat: +lat.toFixed(6), d: +n.d.toFixed(1), name: t.name || t.ref || '', hw: t.highway, lanes: t.lanes || '', real, game, hd: Math.atan2(p.tx[i], -p.tz[i]) });
  }
  const ds = pts.map((q) => q.d).sort((a, b) => a - b), pc = (f) => ds[Math.floor(f * (ds.length - 1))];
  // 8m 넘게 벗어난 구간
  let run = null; for (const q of pts) { if (q.d > 8) { if (!run) run = { from: q.s, to: q.s, max: q.d, at: q }; run.to = q.s; if (q.d > run.max) { run.max = q.d; run.at = q; } } else if (run) { bad.push(run); run = null; } } if (run) bad.push(run);
  let kr = null; const kb = []; for (const q of pts) { const mis = (q.real > 0) !== (q.game > 0) || (q.real && q.game && q.real !== q.game); if (mis) { if (!kr) kr = { from: q.s, to: q.s, real: q.real, game: q.game, at: q }; kr.to = q.s; } else if (kr) { kb.push(kr); kr = null; } } if (kr) kb.push(kr);
  const names = []; for (const q of pts) { const nm = q.name || '(이름 없음)'; if (!names.length || names.at(-1).n !== nm) names.push({ n: nm, from: q.s, lanes: q.lanes, hw: q.hw }); }
  res[id] = { km: +(pts.at(-1).s / 1000).toFixed(2), sc, p50: pc(0.5), p95: pc(0.95), max: ds.at(-1), off: bad.map((b) => ({ from: b.from, to: b.to, max: b.max, lat: b.at.lat, lon: b.at.lon })), kindMismatch: kb.filter((k) => k.to - k.from > 15).map((k) => ({ from: k.from, to: k.to, real: k.real, game: k.game, lat: k.at.lat, lon: k.at.lon })), roads: names.filter((x, i, a) => i === a.length - 1 || a[i + 1].from - x.from > 40) };
  fs.writeFileSync(`${OUT}/${id}.pts.json`, JSON.stringify(pts.filter((q) => q.i % 10 === 0)));
}
console.log(JSON.stringify(res, null, 1));
