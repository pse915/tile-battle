// 통영·거제 지도: 실제 길·해안선·높이·건물 자료(../../maps/*.json, tools/gp-maps.mjs가 만듦)를 세계 설계도로 바꿈
// 높이는 바다가 40이 되게 올려 둠 (안개와 난간 규칙이 경주와 같은 높이에서 맞음)
import { applyLooks } from '../looks.js';
import { rawPath, ss, rng, noise, fbm, RAIL_AT } from '../course.js';

export const SEA = 40;
const NARROW = { tongyeong: [[650, 1290], [1670, 2510]], jungnim: [[0, 160], [1775, 99999]], hansando: [[0, 99999]], gohyeon: [[1100, 1730]] };
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
const bytes = (s) => { if (typeof Buffer !== 'undefined') { const b = Buffer.from(s, 'base64'); return new Uint8Array(b); } const t = atob(s), o = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) o[i] = t.charCodeAt(i); return o; };
const plain = (s) => new Int16Array(bytes(s).buffer);
const sum = (s, k) => { const d = plain(s), o = new Float32Array(d.length); let p = 0; for (let i = 0; i < d.length; i++) o[i] = (p += d[i]) * k; return o; };
const bil = (d, w, h, u, v) => { u = clamp(u, 0, w - 1.001); v = clamp(v, 0, h - 1.001); const i = u | 0, j = v | 0, q = j * w + i; return lerp(lerp(d[q], d[q + 1], u - i), lerp(d[q + w], d[q + w + 1], u - i), v - j); };

export function coastMap(J) {
  const { x0, z0, x1, z1, cell, scale } = J, B = { x0, z0, x1, z1, cell };
  const dem = sum(J.h.d, 0.1), sd = sum(J.sd.d, 0.5), far = sum(J.far.d, 1);
  { const n = J.far.n, f0 = far.slice(); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const q = j * n + i, L = [-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1].map((o) => f0[q + o]).sort((a, b) => a - b); if (f0[q] > L[7] + 60) far[q] = L[5]; } } // 높이 자료에 튄 점(바늘 같은 산)을 눌러 줌
  const demAt = (x, z) => bil(dem, J.h.w, J.h.h, (x - x0) / J.h.st, (z - z0) / J.h.st);
  const shore = (x, z) => (x < x0 || z < z0 || x > x1 || z > z1 ? 99 : bil(sd, J.sd.w, J.sd.h, (x - x0) / J.sd.st, (z - z0) / J.sd.st));
  const P = J.path, y = sum(P.y, 0.02); for (let i = 0; i < y.length; i++) y[i] += SEA;
  const kind = bytes(P.k), LN = P.l ? bytes(P.l) : null, path = rawPath(sum(P.x, 1 / 6), y, sum(P.z, 1 / 6), kind, { open: J.open, s0: J.s0, fin: J.fin });

  // ---- 내륙(경주): 호수마다 물높이, 고분 언덕 ----
  const inland = !!J.inland, lakes = (J.lakes || []).map((l) => { const d = plain(l.p), g = []; for (let i = 0; i < d.length; i += 2) g.push([d[i] / 2, d[i + 1] / 2]); const b = [Math.min(...g.map((p) => p[0])), Math.min(...g.map((p) => p[1])), Math.max(...g.map((p) => p[0])), Math.max(...g.map((p) => p[1]))]; return { y: SEA + l.y, name: l.name, g, b, big: (b[2] - b[0]) * (b[3] - b[1]) > 40000 }; });
  const lakeNear = (x, z, pad = 0) => lakes.find((l) => x > l.b[0] - pad && x < l.b[2] + pad && z > l.b[1] - pad && z < l.b[3] + pad);
  const TB = new Map(), tombs = []; for (let i = 0; i < (J.tombs || []).length; i += 4) { const t = { x: J.tombs[i], z: J.tombs[i + 1], r: J.tombs[i + 2], h: J.tombs[i + 3] }; tombs.push(t); for (let a = Math.floor((t.x - t.r) / 64); a <= Math.floor((t.x + t.r) / 64); a++) for (let c = Math.floor((t.z - t.r) / 64); c <= Math.floor((t.z + t.r) / 64); c++) (TB.get(a * 4099 + c) || TB.set(a * 4099 + c, []).get(a * 4099 + c)).push(t); }
  /** 고분 높이: 가운데가 둥글게 솟고 가장자리는 잔디밭으로 부드럽게 */
  const tombH = (x, z) => { const L = TB.get(Math.floor(x / 64) * 4099 + Math.floor(z / 64)); if (!L) return 0; let m = 0; for (const t of L) { const q = Math.hypot(x - t.x, z - t.z) / t.r; if (q < 1.08) m = Math.max(m, t.h * Math.pow(Math.max(0, 1 - q * q), 0.75) + 0.25 * ss(1.08, 0.9, q)); } return m; };
  // 땅 쓰임새: 1 잔디·유적·공원, 2 논밭, 3 숲, 4 주택가, 5 주차장 (OSM 면을 칸에 칠한 것)
  const LU = new Uint8Array(J.sd.w * J.sd.h); if (J.lu) { const d = plain(J.lu); for (let i = 0, o = 0; i < d.length; i += 2) { LU.fill(d[i], o, o + d[i + 1]); o += d[i + 1]; } }
  const landAt = (x, z) => LU[clamp(Math.round((z - z0) / J.sd.st), 0, J.sd.h - 1) * J.sd.w + clamp(Math.round((x - x0) / J.sd.st), 0, J.sd.w - 1)];
  const walls = (J.walls || []).map((w) => { const d = plain(w), g = []; for (let i = 0; i < d.length; i += 2) g.push([d[i] / 5, d[i + 1] / 5]); return g; });
  // ---- 건물과 골목 풀기 ----
  const houses = [], streets = [], b = plain(J.bld), s = plain(J.streets);
  for (let i = 0; i < b.length; i += 3 + b[i + 2] * 2) { const p = []; for (let k = 0; k < b[i + 2]; k++) p.push([b[i + 3 + k * 2] / 5, b[i + 4 + k * 2] / 5]); houses.push({ kind: b[i], lv: b[i + 1], p, x: p.reduce((a, q) => a + q[0], 0) / p.length, z: p.reduce((a, q) => a + q[1], 0) / p.length }); }
  // 공공데이터: 실제 가게(건물마다 [층, 이름, 업종]), 신호등, 횡단보도. 1층에 가게가 있는 건물은 상가 모양으로
  if (J.shops) { const d = plain(J.shops.d); for (let i = 0; i < d.length; i += 4) { const h = houses[d[i]]; if (h) (h.shops ||= []).push({ f: d[i + 1], n: J.shops.names[d[i + 2]], c: d[i + 3] }); } }
  for (const h of houses) if (h.shops?.some((q) => q.f === 1 && q.c !== 10) && h.kind !== 1 && h.kind !== 3) { h.kind = 2; h.lv = Math.max(h.lv, ...h.shops.filter((q) => q.c !== 10).map((q) => q.f)); }
  applyLooks(J.id, houses);
  const pts = (s, k) => { const d = s ? plain(s) : [], o = []; for (let i = 0; i < d.length; i += k) o.push(Array.from(d.subarray(i, i + k))); return o; };
  const signals = pts(J.sig, 4).map(([x, z, t, n]) => ({ x: x / 5, z: z / 5, t, n })), cross = pts(J.cw, 2).map(([x, z]) => ({ x: x / 5, z: z / 5 }));
  // 한옥(6)과 옛 건물(7)은 기와지붕으로 따로 빚음: 가장 긴 변의 방향과 폭
  const hanok = []; for (let i = houses.length; i--; ) { const h = houses[i]; if (h.kind < 6) continue; houses.splice(i, 1);
    let L = 0, a = 0; h.p.forEach((q, k) => { const e = h.p[(k + 1) % h.p.length], l = Math.hypot(e[0] - q[0], e[1] - q[1]); if (l > L) (L = l), (a = Math.atan2(e[0] - q[0], e[1] - q[1])); });
    const ux = Math.sin(a), uz = Math.cos(a), pr = h.p.map((q) => [(q[0] - h.x) * ux + (q[1] - h.z) * uz, (q[0] - h.x) * uz - (q[1] - h.z) * ux]), w = Math.max(...pr.map((q) => q[0])) - Math.min(...pr.map((q) => q[0])), d = Math.max(...pr.map((q) => q[1])) - Math.min(...pr.map((q) => q[1]));
    if (w > 3 && d > 3) hanok.push({ x: h.x, z: h.z, a: a - Math.PI / 2, w: Math.min(w, 40), d: Math.min(d, 24), hall: h.kind === 7, src: h }); }
  // 따로 빚어 세우는 명소 자리의 건물은 뺌
  for (let i = houses.length; i--; ) { const h = houses[i], r = Math.max(...h.p.map((q) => Math.hypot(q[0] - h.x, q[1] - h.z))); if (J.places.some((q) => q.r && Math.hypot(q.x - h.x, q.z - h.z) < q.r * 0.8 * scale + r * 0.6)) houses.splice(i, 1); }
  for (let i = 0; i < s.length; i += 2 + s[i + 1] * 2) { const p = []; for (let k = 0; k < s[i + 1]; k++) p.push([s[i + 2 + k * 2] / 5, s[i + 3 + k * 2] / 5]); streets.push({ w: s[i] / 10, p }); }
  // 골목 가장자리까지 거리 무늬 (128이 길 가장자리, 한 칸 5cm). 땅 셰이더가 이걸로 골목을 그림
  const st = cell / 2, tw = (x1 - x0) / st, th = (z1 - z0) / st, tex = new Uint8Array(tw * th), K = 20;
  const near = (p, q, r, f) => {
    const dx = q[0] - p[0], dz = q[1] - p[1], L = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.floor((Math.min(p[0], q[0]) - r - x0) / st)), i1 = Math.min(tw - 1, Math.ceil((Math.max(p[0], q[0]) + r - x0) / st)), j0 = Math.max(0, Math.floor((Math.min(p[1], q[1]) - r - z0) / st)), j1 = Math.min(th - 1, Math.ceil((Math.max(p[1], q[1]) + r - z0) / st));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = x0 + (i + 0.5) * st, z = z0 + (j + 0.5) * st, t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / L); f(j * tw + i, Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z)); }
  };
  for (const r of streets) for (let i = 1; i < r.p.length; i++) near(r.p[i - 1], r.p[i], r.w / 2 + 6, (o, d) => { const v = clamp(128 - (d - r.w / 2) * K, 0, 255); if (v > tex[o]) tex[o] = v; });
  const street = (x, z) => { const i = Math.floor((x - x0) / st), j = Math.floor((z - z0) / st); return i < 0 || j < 0 || i >= tw || j >= th ? 9 : (128 - tex[j * tw + i]) / K; };
  // 시가지 정도 (8m쯤 칸)
  const uc = cell * 2, uw = (x1 - x0) / uc + 1, uh = (z1 - z0) / uc + 1, ub = new Float32Array(uw * uh), occ = new Uint8Array(uw * uh);
  for (const h of [...houses, ...hanok.map((q) => q.src)]) {
    const r = Math.max(...h.p.map((q) => Math.hypot(q[0] - h.x, q[1] - h.z))), R = r + 24, i0 = Math.max(0, Math.floor((h.x - R - x0) / uc)), i1 = Math.min(uw - 1, (h.x + R - x0) / uc), j0 = Math.max(0, Math.floor((h.z - R - z0) / uc)), j1 = Math.min(uh - 1, (h.z + R - z0) / uc);
    h.r = r;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(x0 + i * uc - h.x, z0 + j * uc - h.z), o = j * uw + i; ub[o] = Math.min(1, ub[o] + (1 - ss(r * 0.6, R, d)) * (h.kind ? 0.55 : 0.34)); if (d < r + 5) occ[o] = 1; }
  }
  const urban = (x, z) => bil(ub, uw, uh, (x - x0) / uc, (z - z0) / uc), busy = (x, z) => occ[clamp(Math.round((z - z0) / uc), 0, uh - 1) * uw + clamp(Math.round((x - x0) / uc), 0, uw - 1)] > 0;

  // ---- 물길 ----
  const rv = J.rivers.map((r) => { const p = []; for (let i = 0; i < r.p.length; i += 2) p.push([r.p[i], r.p[i + 1]]); return { w: r.w, p }; });
  const river = (x, z) => { let m = 99; for (const r of rv) for (let i = 1; i < r.p.length; i++) { const p = r.p[i - 1], q = r.p[i]; if (Math.abs(x - (p[0] + q[0]) / 2) > 140 + Math.abs(q[0] - p[0]) / 2 || Math.abs(z - (p[1] + q[1]) / 2) > 140 + Math.abs(q[1] - p[1]) / 2) continue; const dx = q[0] - p[0], dz = q[1] - p[1], t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1)); m = Math.min(m, Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z) - r.w / 2); } return m; };
  const fields = { hansando: 0.4, sadeung: 0.62, gohyeon: 0.5, geoga: 0.3, old: 0.45, grand: 0.5, lake: 0.3 }[J.id] || 0;

  for (const q of J.places) if (q.id === 'hs-turtle') for (let d = 0; d < 600; d += 5) { const a = d * 0.7, x = q.x - d * 0.2 + Math.cos(a) * d, z = q.z + Math.sin(a) * d; if (shore(x, z) < -20) { q.x = x; q.z = z; break; } } // 등대는 물 위 암초에
  const map = {
    id: J.id, data: J, coast: true, bounds: B, places: J.places, spots: J.spots, houses, streets, rivers: rv, spans: J.spans, sea: SEA, scale, quay: true, urban, street, river, busy,
    real: !!J.shops, signals, cross, inland, lakes, tombs, tombH, walls, hanok, rot: ((J.rot || 0) * Math.PI) / 180,
    tex: { data: tex, w: tw, h: th }, demAt,
    waters: inland ? lakes.map((l) => ({ y: l.y, poly: l.g, lim: [x0, z0, x1, z1], box: [l.b[0] - 8, l.b[1] - 8, l.b[2] + 8, l.b[3] + 8], st: clamp(Math.max(l.b[2] - l.b[0], l.b[3] - l.b[1]) / 50, 1.5, cell * 2), sea: false })) : [{ y: SEA, box: [x0, z0, x1, z1], st: cell * 2, sea: true }],
    layout: () => ({ paths: [path], roads: [{ path, from: 0, to: path.open ? path.n - 1 : path.n, closed: !path.open }] }),
    natural(x, z, rd = 999) {
      const d = shore(x, z), e = demAt(x, z);
      if (inland) {
        const lk = d < 18 ? lakeNear(x, z, 24) : null;
        if (d < 0 && lk) return lk.y - 0.45 - Math.min(lk.big ? 9 : 1.4, -d * 0.22);
        let h = SEA + e + (e > J.wood ? (fbm(x / 60, z / 60, 3) - 0.45) * Math.min(7, (e - J.wood) * 0.25) : 0);
        if (lk) h = Math.max(h, lk.y + 0.35 + d * 0.05 * ss(0, 18, d));
        if (rv.length) { const q = river(x, z); if (q < 9) h -= 3 * ss(6, 0, q); }
        return h + tombH(x, z);
      }
      // 마을과 길가 바다는 축대, 나머지는 완만한 바닷가
      const wall = Math.max(ss(60, 30, rd), ss(0.15, 0.5, urban(x, z)), ss(0.42, 0.55, noise(x / 170, z / 170)));
      if (d < 0) return SEA - 0.5 - Math.min(13, -d * 0.2) - wall * 2.2 * ss(0.5, -3, d);
      let h = SEA + lerp(Math.min(e + 0.3, 0.15 + d * 0.15), Math.max(e, 1.6) * ss(-1, 4, d), wall) + (e > 14 ? (fbm(x / 60, z / 60, 3) - 0.45) * Math.min(9, (e - 14) * 0.3) : 0);
      if (rv.length) { const q = river(x, z); if (q < 9) h -= 3 * ss(6, 0, q); }
      return h;
    },
    bank: (x, z, rd) => (shore(x, z) < 1 ? 1 - ss(9.6, 12, rd) : 1),
    shore, waterAt: (x, z) => (shore(x, z) < 0 ? (inland ? lakeNear(x, z, 4)?.y ?? -99 : SEA) : -99),
    rail(p, i, at, w) {
      const k = kind[i]; if (k) return k === 1 ? 4 : 3;
      const a = at(11), c = at(17), e = at(24);
      if (Math.min(street(...a), street(...at(14))) < 0.5) return 3; // 교차로와 골목 입구는 실제처럼 트여 보이게: 보이지 않는 벽만
      if (Math.min(shore(...a), shore(...c), shore(...e)) < 2) return urban(p.x[i], p.z[i]) > 0.3 ? 2 : 1;
      if (Math.max(urban(...c), urban(...e)) > 0.3) return 3; // 시내: 로드뷰처럼 보도가 트여 있음 (보이지 않는 벽만)
      return p.y[i] > SEA + 22 || w.heightAt(...at(20)) < p.y[i] - 2.5 || rv.length && river(...c) < 4 ? 1 : 0;
    },
    deck: (p, i) => kind[i] > 0, noLamp: (x, z, i) => kind[i] === 2,
    // 한 방향 차로 수: 로드뷰로 확인한 왕복 2차로 구간(실제 거리 m). 나머지는 왕복 4차로
    lanes: (p, i) => LN ? Math.min(2, LN[i]) : ((NARROW[J.id] || []).some(([a, b]) => i * p.ds >= a * scale && i * p.ds < b * scale) ? 1 : 2),
    poles: J.id !== 'jungnim', // 죽림 신도시는 전선을 땅에 묻어 전봇대가 없음
    mix(w, x, z) {
      const tb = inland && tombH(x, z) > 0.05, h = w.heightAt(x, z) - SEA - (inland ? J.wood : 0), rd = w.roadDist(x, z), u = urban(x, z), d = shore(x, z), sl = Math.abs(w.heightAt(x + 8, z) - w.heightAt(x - 8, z)) + Math.abs(w.heightAt(x, z + 8) - w.heightAt(x, z - 8));
      if (tb) return [0, 0, 0, 0]; // 고분은 잔디
      const lu = inland ? landAt(x, z) : 0, sm = ss(-0.5, 1.5, street(x, z)), road = ss(10, 20, rd);
      if (lu === 1) return [0, 0, 0, sm]; // 유적지·공원 잔디밭
      if (lu === 5) return [1, 0, 0, 0];
      if (lu === 2) { const f = road * ss(1.5, 3.5, d); return [0, 0, f, (1 - f) * sm]; }
      if (lu === 3) { const f = road * ss(4, 10, d); return [0, f, 0, (1 - f * 0.6) * sm]; }
      let pave = Math.max(ss(0.12, 0.5, u), d < 14 && !inland ? 1 - ss(3, 14, d) : 0);
      for (const q of J.places) if (q.r) pave = Math.max(pave, 1 - ss(q.r * 0.6 * scale, q.r * 0.95 * scale, Math.hypot(x - q.x, z - q.z)));
      const forest = Math.max(ss(9, 22, h + (noise(x / 40, z / 40) - 0.5) * 12), ss(2.5, 5, sl)) * (1 - u) * ss(10, 20, rd) * ss(4, 10, d) * (1 - pave);
      const field = fields && lu !== 4 && sl < 2.2 && rd > 13 && u < 0.2 ? ss(1 - fields, 1.08 - fields, noise(x / 110 + 5, z / 80) * 0.6 + 0.4 * noise(x / 400, z / 400 + 3) + 0.14) * (1 - forest) * ss(13, 20, rd) * ss(10, 24, d) * (1 - ss(0.05, 0.2, u)) : 0;
      return [pave, forest, field, (1 - pave) * (1 - forest * 0.6) * (1 - field) * ss(-0.5, 1.5, street(x, z))];
    },
    far: (x, z) => SEA + bil(far, J.far.n, J.far.n, (x - J.far.x) / J.far.st, (z - J.far.z) / J.far.st),
    plant(w) {
      const r = rng(77), T = [[], [], [], []], put = (k, x, z, sc = 1) => T[k].push({ x, z, y: w.heightAt(x, z) - 0.15, s: sc * (0.82 + r() * 0.4), a: r() * 6.28, c: 0.78 + r() * 0.42 });
      const free = (x, z, pad) => w.roadDist(x, z) > 9.8 && shore(x, z) > 2.5 && !(inland && tombH(x, z) > 0) && street(x, z) > 1 && !busy(x, z) && river(x, z) > 2 && !J.places.some((q) => q.r && Math.hypot(q.x - x, q.z - z) < q.r * scale + pad);
      // 로드뷰에서 본 가로수: 시내는 은행나무·느티나무가 드문드문, 섬과 바닷길은 소나무, 벚나무는 가끔
      const main = { tongyeong: 3, jungnim: 2, hansando: 1, gohyeon: 3, geoga: 2, sadeung: 0, old: 3, lake: 0, grand: 0 }[J.id] ?? 2, alt = { tongyeong: 2, jungnim: 3, hansando: 2, gohyeon: 2, geoga: 1, sadeung: 2, old: 0, lake: 2, grand: 2 }[J.id] ?? 1;
      for (let i = 3; i < path.n - 3; i++) for (const g of [-1, 1]) {
        if (kind[i] || (i + (g > 0 ? 2 : 0)) % (urban(path.x[i], path.z[i]) > 0.3 ? 14 : 6)) continue;
        const l = g * (10.5 + r() * 0.7), x = path.x[i] + path.nx[i] * l, z = path.z[i] + path.nz[i] * l;
        if (w.roadDist(x, z) > 9.8 && shore(x, z) > 2.5 && street(x, z) > 0.6 && !houses.some((h) => Math.hypot(h.x - x, h.z - z) < h.r * 0.75 + 1.2)) put(Math.floor(i / 220) % 3 === 2 ? alt : main, x, z, 0.82);
      }
      // 길에서 바로 보이는 산비탈은 숲답게 빽빽하게
      for (let i = 4, left = 9000; i < path.n - 4 && left > 0; i++) for (const g of [-1, 1]) {
        if (kind[i] > 1) continue;
        const l = g * (i % 2 ? 15.5 + 45 * r() : 19 + 125 * r()), x = path.x[i] + path.nx[i] * l, z = path.z[i] + path.nz[i] * l; if (x < x0 + 30 || x > x1 - 30 || z < z0 + 30 || z > z1 - 30 || shore(x, z) < 4) continue;
        const h = w.heightAt(x, z) - SEA - (inland ? J.wood : 0), sl = Math.abs(w.heightAt(x + 8, z) - w.heightAt(x - 8, z)) + Math.abs(w.heightAt(x, z + 8) - w.heightAt(x, z - 8));
        if (r() > Math.max(ss(9, 22, h), ss(2.5, 5, sl)) || w.roadDist(x, z) < 14 || !free(x, z, 5)) continue;
        put(r() < 0.5 ? 1 : r() < 0.7 ? 2 : 3, x, z, 0.85 + r() * 0.4); left--;
      }
      // 숲 가장자리 덤불: 길가 비탈의 맨땅을 덮음
      T.bush = [];
      for (let i = 2; i < path.n - 2 && T.bush.length < 16000; i++) for (const g of [-1, 1]) for (let k = 0; k < 5; k++) {
        if (kind[i] > 1) continue;
        const l = g * (12.6 + 26 * r() ** 1.5), x = path.x[i] + path.nx[i] * l + (r() - 0.5) * 2, z = path.z[i] + path.nz[i] * l + (r() - 0.5) * 2; if (x < x0 + 30 || x > x1 - 30 || z < z0 + 30 || z > z1 - 30 || shore(x, z) < 3) continue;
        const y = w.heightAt(x, z), h = y - SEA - (inland ? J.wood : 0), sl = Math.abs(w.heightAt(x + 5, z) - w.heightAt(x - 5, z)) + Math.abs(w.heightAt(x, z + 5) - w.heightAt(x, z - 5));
        if (r() > Math.max(ss(10, 24, h) * 0.8, ss(1.6, 3.6, sl)) * (0.55 + noise(x / 30, z / 30)) || urban(x, z) > 0.4 || w.roadDist(x, z) < 12.2 || !free(x, z, 3)) continue;
        T.bush.push({ x, z, y: y - 0.25, s: 0.7 + r() * 0.9, a: r() * 6.28, c: 0.6 + r() * 0.5 });
      }
      const A = (x1 - x0) * (z1 - z0), N = Math.min(150000, A / 130), cap = 36000; let made = 0;
      for (let n = 0; n < N && made < cap; n++) {
        const x = x0 + 30 + r() * (x1 - x0 - 60), z = z0 + 30 + r() * (z1 - z0 - 60); if (shore(x, z) < 3) continue;
        const rd = w.roadDist(x, z), h = w.heightAt(x, z) - SEA - (inland ? J.wood : 0), sl = Math.abs(w.heightAt(x + 8, z) - w.heightAt(x - 8, z)) + Math.abs(w.heightAt(x, z + 8) - w.heightAt(x, z - 8)), q = noise(x / 85, z / 85);
        const lu = inland ? landAt(x, z) : 0, wood = lu === 3 ? 1 : lu === 2 || lu === 5 || lu === 4 ? 0 : Math.max(ss(9, 22, h), ss(2, 5, sl)) * (lu === 1 ? 0.25 : 1), p = Math.max(wood * (0.35 + q * 0.8), lu ? 0.012 : 0.05 * q);
        if (r() > p || rd < 15 || !free(x, z, 5) || (urban(x, z) > 0.5 && wood < 0.5)) continue;
        put(r() < 0.6 ? 1 : r() < 0.75 ? 2 : r() < 0.6 ? 0 : 3, x, z, 1.05); made++;
      }
      return T;
    },
  };
  return map;
}
