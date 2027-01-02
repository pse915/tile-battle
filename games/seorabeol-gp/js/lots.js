// 건물 사이 빈터(로드뷰): 철망 두른 풀밭, 흰 칸 그은 주차장, 텃밭, 자재 마당, 쌈지 공원, 비닐하우스. 그리고 살림집 담장과 마당 살림
import * as THREE from 'three';
import { mat } from './gfx.js';
import { PHOTO } from './photo.js';
import { uvOf, WH } from './street.js';

export const WEED = 0, PARK = 1, GARDEN = 2, YARD = 3, GREEN = 4, HOUSE = 5, PAINT = 9;
const STEP = 2.5, L0 = 11.7, LMAX = 38, W = [1, 1, 1], GY = { old: 1, grand: 1, lake: 1 };
// 지도마다 로드뷰에서 본 빈터 비율: [풀밭, 주차장, 텃밭, 자재 마당, 공원, 비닐하우스]
const MIX = { tongyeong: [30, 26, 16, 14, 10, 4], jungnim: [22, 36, 0, 10, 32, 0], gohyeon: [36, 22, 14, 14, 10, 4], sadeung: [30, 10, 28, 12, 6, 14], hansando: [38, 8, 32, 8, 4, 10], geoga: [36, 14, 22, 12, 8, 8], old: [14, 32, 12, 12, 30, 0], grand: [26, 28, 18, 8, 14, 6], lake: [14, 36, 6, 4, 40, 0] };

/** 길가에서 안쪽으로 비어 있는 땅을 찾아 구획으로 나눔 → world.lots, world.lotAt(x, z) */
export function planLots({ world, map, r, wall, street, wet }) {
  const lots = world.lots = [], hash = new Map(), mixOf = MIX[map.id] || MIX.tongyeong, tmp = {};
  const spots = [...Object.values(map.spots || {}).flat().map((q) => [q[0], q[1], 24]), ...(map.places || []).filter((q) => q.r).map((q) => [q.x, q.z, q.r * (map.scale || 1) + 4]), ...(map.hanok || []).map((h) => [h.x, h.z, h.src.r + 3])].filter((q) => Number.isFinite(q[0]));
  const SH = new Map(), sk = (x, z) => Math.floor(x / 48) * 8192 + Math.floor(z / 48); for (const q of spots) { const R = Math.ceil(q[2] / 48); for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const k = sk(q[0] + i * 48, q[1] + j * 48); (SH.get(k) || SH.set(k, []).get(k)).push(q); } }
  const held = (x, z) => (SH.get(sk(x, z)) || []).some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2]);
  world.lotAt = (x, z) => { for (const t of hash.get(Math.floor(x / 40) * 8192 + Math.floor(z / 40)) || []) { let ins = false; const g = t.poly; for (let i = 0, j = g.length - 1; i < g.length; j = i++) { const a = g[i], b = g[j]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) ins = !ins; } if (ins) return t; } return null; };
  for (const rd of world.roads) {
    const p = rd.path, T = (rd.to - rd.from) * p.ds, N = Math.floor(T / STEP) - 2;
    for (const sg of [-1, 1]) {
      const at = (s, l) => { const q = rd.from + s / p.ds, a = p.at(Math.floor(q)), b = p.at(Math.floor(q) + 1), f = q - Math.floor(q), m = (A) => A[a] + (A[b] - A[a]) * f; return [m(p.x) + m(p.nx) * sg * l, m(p.z) + m(p.nz) * sg * l]; };
      const D = new Float32Array(N), B = new Array(N), Z = new Uint8Array(N);
      for (let c = 4; c < N - 4; c++) {
        const s = c * STEP, i = p.at(Math.round(rd.from + s / p.ds)); if (p.kind?.[i]) continue;
        const e0 = at(s, L0), h0 = world.heightAt(...e0), w1 = at(s + 1, 25), w0 = at(s, 25); if (Math.hypot(w1[0] - w0[0], w1[1] - w0[1]) < 0.72) continue; // 급하게 굽은 안쪽은 칸이 좁아짐
        if (Math.abs(world.ground(...e0, world.near(...e0, tmp)) - h0) > 0.5) continue;
        let d = 0, pv = h0, bh = null, sl = 0;
        for (let l = L0; l <= LMAX; l += 1.5) { const [x, z] = at(s, l), y = world.heightAt(x, z), [w, h] = wall(x, z); if (w < 1.1) { bh = h; break; } if (street(x, z) < 1.3 || world.roadDist(x, z) < Math.min(l - 3.6, 15) || wet(x, z) || held(x, z) || Math.abs(y - pv) > 1.7) break; if (Math.abs(y - pv) > 0.42 || Math.abs(y - h0) > 2.2) { if (d > L0 + 5) break; sl = 1; } d = l; pv = y; } if (sl) d = Math.min(d, L0 + 20);
        // 시가지이거나 둘레에 집이 있는 곳만. 들판·숲은 그대로 둠
        const u = map.urban ? map.urban(...at(s, 16)) : 0; if (u < 0.13 || (map.tombH && map.tombH(...at(s, 20)) > 0.05)) d = 0;
        D[c] = d > L0 + 2.9 ? d : 0; B[c] = bh; Z[c] = sl;
      }
      for (let c = 0; c < N;) {
        if (!D[c]) { c++; continue; }
        let e = c; while (e < N && D[e] && Z[e] === Z[c] && Math.abs(D[e] - D[Math.max(c, e - 1)]) < 12) e++;
        const run = e - c; const slope = Z[c]; if (run < 3) { c = e; continue; }
        const n = run <= 16 ? run : Math.min(run, 8 + Math.floor(r() * 9)), end = run - n < 4 ? c + Math.min(run, 20) : c + n;
        const cs = []; for (let k = c; k < end; k++) cs.push(Math.min(D[Math.max(c, k - 1)], D[k], D[Math.min(end - 1, k + 1)])); // 칸 k의 깊이
        c = end; const len = cs.length * STEP, dep = cs.reduce((a, b) => a + b, 0) / cs.length - L0, s0 = (end - cs.length) * STEP; if (dep < 2.8) continue;
        const back = B.slice(end - cs.length, end).filter(Boolean), shop = back.filter((h) => h.kind === 2).length > back.length * 0.35 && back.length > cs.length * 0.3, u = map.urban(...at(s0 + len / 2, 16));
        const w = mixOf.slice(); if (shop) { w[0] = w[2] = w[3] = w[5] = 0; w[1] *= 3; } if (dep < 7) w[1] = shop ? w[1] : 0, (w[5] = 0); if (dep < 14 || len < 14) w[5] = 0; if (len < 12) w[3] = 0; if (u > 0.4) w[5] = 0; if (u > 0.75) w[2] *= 0.6;
        let q = r() * w.reduce((a, b) => a + b, 0), t = 0; while (t < 5 && (q -= w[t]) > 0) t++; if (shop && dep < 6) t = GREEN; if (slope) t = WEED;
        const poly = []; for (let k = 0; k <= cs.length; k++) poly.push(at(s0 + (k - 0.5) * STEP, L0)); for (let k = cs.length; k >= 0; k--) poly.push(at(s0 + (k - 0.5) * STEP, Math.min(cs[Math.min(k, cs.length - 1)], cs[Math.max(0, k - 1)]) + 0.4));
        const lot = { t, rd, sg, s0: s0 - STEP / 2, len, dep, cs, at, poly, shop, slope, seed: r() }; lots.push(lot);
        const ks = new Set(poly.map(([x, z]) => Math.floor(x / 40) * 8192 + Math.floor(z / 40))); const m = at(s0 + len / 2, L0 + dep / 2); ks.add(Math.floor(m[0] / 40) * 8192 + Math.floor(m[1] / 40)); for (const k of ks) (hash.get(k) || hash.set(k, []).get(k)).push(lot);
      }
    }
  }
}

/** 땅에 붙는 바닥과 그 위 물건 */
export function fillLots(X) {
  const { scene, world, map, r, gy, bag, add, put, cars, wall, SMALL } = X, gj = GY[map.id], cells = new Map(); world.weeds = []; world.lotTrees = []; world.lotBush = [];
  const H = (q) => world.heightAt(...q);
  const quad = (A, B, C, D, t, uv, lift = 0.045, col = 1) => { const k = Math.floor(A[0] / 240) + ',' + Math.floor(A[1] / 240), g = cells.get(k) || cells.set(k, { P: [], U: [], T: [] }).get(k), Q = [A, B, C, D]; const a = [B[0] - A[0], B[1] - A[1]], b = [D[0] - A[0], D[1] - A[1]], up = a[1] * b[0] - a[0] * b[1] > 0; for (const i of up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { g.P.push(Q[i][0], H(Q[i]) + lift, Q[i][1]); g.U.push(...uv[i]); g.T.push(t, col); } };
  /** 길을 따라 두 점 사이 담·울타리. K: 철망0 쇠1 벽돌2 산울타리3 가설판4 */
  const fence = (A, B, K, h) => { const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, ya = gy(...A), yb = gy(...B), l = Math.hypot(B[0] - A[0], B[1] - A[1]); if (l < 0.3 || Math.abs(ya - yb) > 0.9) return; const nx = -(B[1] - A[1]) / l, nz = (B[0] - A[0]) / l, b = bag(mx, mz).at(0, 0, 0, 0), uv = K === 4 ? uvOf(384, 1296, 128, 240) : uvOf(K * 256, 700, 256, 160), c = K === 4 ? [0.86, 0.87, 0.87] : W; const f = (o, s) => b.quad([[A[0] + nx * o, ya - 0.1, A[1] + nz * o], [B[0] + nx * o, yb - 0.1, B[1] + nz * o], [B[0] + nx * o, yb + h, B[1] + nz * o], [A[0] + nx * o, ya + h, A[1] + nz * o]], [nx * s, 0.1, nz * s], c, uv); if (K === 0 || K === 1) f(0, 1); else { const t = K === 3 ? 0.3 : K === 4 ? 0.04 : 0.09; f(-t, -1); f(t, 1); b.quad([[A[0] - nx * t, ya + h, A[1] - nz * t], [B[0] - nx * t, yb + h, B[1] - nz * t], [B[0] + nx * t, yb + h, B[1] + nz * t], [A[0] + nx * t, ya + h, A[1] + nz * t]], [0, 1, 0], K === 2 ? [0.55, 0.54, 0.51] : K === 4 ? [0.6, 0.6, 0.6] : W, K === 3 ? uvOf(768, 760, 256, 60) : WH); } };
  const curb = (A, B) => { const ya = gy(...A), yb = gy(...B), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = -(B[1] - A[1]) / l, nz = (B[0] - A[0]) / l, t = 0.1, h = 0.2, b = bag(A[0], A[1]).at(0, 0, 0, 0), v = (q, o, y) => [q[0] + nx * o, y, q[1] + nz * o], c = [0.6, 0.59, 0.56]; for (const s of [-1, 1]) b.quad([v(A, s * t, ya - 0.1), v(B, s * t, yb - 0.1), v(B, s * t, yb + h), v(A, s * t, ya + h)], [nx * s, 0.1, nz * s], c); b.quad([v(A, -t, ya + h), v(B, -t, yb + h), v(B, t, yb + h), v(A, t, ya + h)], [0, 1, 0], c); };
  for (const lot of world.lots) {
    const { t, s0, len, cs, at, rd, sg, shop } = lot, n = cs.length, p = rd.path, pi = p.at(Math.round(rd.from + (s0 + len / 2) / p.ds)), a = Math.atan2(-p.nx[pi] * sg, -p.nz[pi] * sg);
    const dk = (k) => Math.min(cs[Math.max(0, Math.min(n - 1, k))], cs[Math.max(0, Math.min(n - 1, k - 1))]) + 0.4, da = (u) => { const k = Math.max(0, Math.min(n - 1, Math.floor(u / STEP))), f = u / STEP - k; return dk(k) + (dk(k + 1) - dk(k)) * f; }; // 칸 경계 k의 깊이
    const P = (u, l) => at(s0 + u, l), ang = (u) => { const i = p.at(Math.round(rd.from + (s0 + u) / p.ds)); return Math.atan2(-p.nx[i] * sg, -p.nz[i] * sg); };
    for (let k = 0; k < n; k++) { const M = Math.max(2, Math.round((cs[k] - L0) / 3)); for (let j = 0; j < M; j++) { const f = (q, e) => L0 + (dk(q) - L0) * (e / M), c = [[k, j], [k + 1, j], [k + 1, j + 1], [k, j + 1]].map(([q, e]) => [P(q * STEP, f(q, e)), [q * STEP, f(q, e) - L0]]); quad(...c.map((e) => e[0]), t === HOUSE ? YARD : t, c.map((e) => e[1]), 0.045, lot.seed); } }
    /** 빈터 안 물건 놓기: u 길을 따라, l 길에서 안으로 */
    const item = (name, u, l, rot = 0, q = 0.8, arg) => { const [x, z] = P(u, l); if (wall(x, z)[0] < q * 0.8 || l + q > da(u) + 0.3) return false; add(name, x, z, ang(u) + rot, gy(x, z), arg); put(x, z, q); return true; };
    const front = (K, h, gap = -1, gw = 4) => { for (let u = 0; u < len - 0.1; u += STEP) { if (gap >= 0 && u + STEP > gap - gw / 2 && u < gap + gw / 2) continue; fence(P(u, L0 + 0.15), P(u + STEP, L0 + 0.15), K, h); } };
    const sides = (K, h) => { for (const u of [0.05, len - 0.05]) for (let l = L0 + 0.15, e = da(u) - 0.2; l < e - 0.5; l += 2.6) fence(P(u, l), P(u, Math.min(e, l + 2.6)), K, h); };
    const rear = (K, h) => { for (let k = 0; k < n; k++) fence(P(k * STEP, dk(k) - 0.15), P((k + 1) * STEP, dk(k + 1) - 0.15), K, h); };
    const base = () => { for (let u = 0; u < len - 0.1; u += STEP) curb(P(u, L0 + 0.1), P(u + STEP, L0 + 0.1)); };
    const scatter = (m, f) => { for (let i = 0; i < m; i++) { const u = r() * len, l = L0 + 0.5 + r() * Math.max(0.5, da(u) - L0 - 0.9); f(u, l, P(u, l)); } }, area = len * lot.dep;
    const weed = (q, s, d) => world.weeds.push({ x: q[0], z: q[1], y: H(q) - 0.04, s, a: r() * 6.28, d, c: 0.75 + r() * 0.5 });
    const tree = (q, k, s) => world.lotTrees.push({ k, x: q[0], z: q[1], y: H(q) - 0.1, s, a: r() * 6.28, c: 0.8 + r() * 0.35 }), bush = (q, s) => world.lotBush.push({ x: q[0], z: q[1], y: H(q) - 0.15, s, a: r() * 6.28, c: 0.6 + r() * 0.5 });
    if (t === WEED) {
      const K = lot.slope ? (r() < 0.5 ? 2 : -1) : r() < 0.72 ? 0 : r() < 0.5 ? 3 : -1; base(); if (lot.slope && K > 0) front(2, 0.8); else if (K >= 0) { front(K, K ? 1 : 1.5); sides(0, 1.5); rear(r() < 0.5 ? 0 : 2, 1.4); }
      const dry = 0.35 + r() * 0.5; scatter(Math.min(520, area * 1.15), (u, l, q) => weed(q, 0.55 + r() * 0.75, r() < dry ? 1 : 0)); scatter(area / (lot.slope ? 11 : 45), (u, l, q) => bush(q, 0.45 + r() * 0.5)); if (r() < 0.45) scatter(1 + area / 220, (u, l, q) => wall(...q)[0] > 2.5 && l > L0 + 3 && tree(q, 2, 0.4 + r() * 0.25));
      if (!lot.slope && r() < 0.35) item('hang', len * (0.3 + r() * 0.4), L0 - 0.15, 0, 0.3, 5); if (r() < 0.3) item('heap', len * r(), L0 + 4, r() * 6, 1.6);
    } else if (t === PARK) {
      // 안쪽 벽을 따라 한 줄, 깊으면 길 쪽에도 한 줄. 차는 칸 안에만
      const two = lot.dep > 17, gate = 1 + Math.floor(r() * (n - 2)), line = (A, B, w) => { const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = (-(B[1] - A[1]) / l) * w / 2, nz = ((B[0] - A[0]) / l) * w / 2, m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], f = (q, s) => [q[0] + nx * s, q[1] + nz * s], uv = [[0, 0], [1, 0], [1, 1], [0, 1]]; quad(f(A, -1), f(m, -1), f(m, 1), f(A, 1), PAINT, uv, 0.06); quad(f(m, -1), f(B, -1), f(B, 1), f(m, 1), PAINT, uv, 0.06); };
      const fill = gj ? 0.5 : 0.42, bay = (k, far, L, dir) => { const u = (k + 0.5) * STEP; line(P(k * STEP, far), P(k * STEP, far + dir * L), 0.11); line(P((k + 1) * STEP, far), P((k + 1) * STEP, far + dir * L), 0.11); line(P(k * STEP, far), P((k + 1) * STEP, far), 0.11); const c = P(u, far + (dir * L) / 2); if (wall(...c)[0] < 1.3) return; item('stopper', u, far + dir * 0.55, 0, 0.2); if (r() < fill) { cars.push({ x: c[0], z: c[1], a: ang(u) + (r() < 0.65 ? 0 : Math.PI) + (r() - 0.5) * 0.05, t: Math.floor(r() * 5), up: 0.04, c: ['#e9eaea', '#f2f2f0', '#f2f2f0', '#16181a', '#2a2d30', '#4b4f54', '#8d9296', '#a9adb0', '#1f2f4c', '#6c1f1c', '#b9a98c'][Math.floor(r() * 11)] }); put(...c, 1.3); } };
      for (let k = 0; k < n; k++) { const far = Math.min(dk(k), dk(k + 1)) - 0.35; if (far - L0 > 5.4) bay(k, far, 5, -1); if (two && Math.abs(k - gate) > 1) bay(k, L0 + 0.9, 5, 1); }
      for (let u = 1.2; u < len; u += 2.1) if (Math.abs(u / STEP - gate - 0.5) > 1.2 && !shop) item('bollard', u, L0 - 0.05, 0, 0.1);
      if (!shop) { rear(r() < 0.5 ? 2 : 0, 1.5); sides(r() < 0.5 ? 2 : 3, 1.1); } item('psign', (gate - 0.9) * STEP, L0 + 0.1, 0, 0.3);
      if (gj && r() < 0.75) item('totem', gate < n / 2 ? len - 1.6 : 1.6, L0 + 1.1, 0, 1.1); else if (shop) { item('planter', 1, L0 + 0.5, 0, 0.6); if (r() < 0.6) item('banner', len - 1, L0 + 0.5, 0, 0.5); }
    } else if (t === GARDEN) {
      const K = r() < 0.55 ? 0 : r() < 0.5 ? 2 : -1; base(); if (K >= 0) { front(K, K ? 0.7 : 1.3); sides(K, 1.2); } const shed = lot.dep > 8 && r() < 0.55 && item('house3', 3.2, da(3.2) - 2.4, 0, 2);
      const crop = Math.floor(lot.seed * 977) % 3; for (let l = L0 + 1.3; l < LMAX; l += 1.3) for (let u = 0.8; u < len - 0.5; u += 0.75) if (l < da(u) - 0.8 && r() < 0.86 && !(shed && u < 6 && l > da(3.2) - 4.4)) weed(P(u + (r() - 0.5) * 0.15, l), [0.34, 0.46, 0.62][crop] + r() * 0.14, 2 + crop);
      if (r() < 0.6) item('tank', len - 1.6, da(len - 1.6) - 1.4, 0, 0.9); if (r() < 0.5) item('crates', len - 3, L0 + 1, 0, 0.6); if (r() < 0.6) tree(P(len * 0.8, Math.max(L0 + 2, da(len * 0.8) - 2)), 2, 0.42);
    } else if (t === YARD) {
      const board = r() < 0.5, gate = len * (0.3 + r() * 0.4); if (board) { front(4, 2.8, gate, 5); sides(4, 2.8); if (r() < 0.6) { const u = gate > len / 2 ? gate / 2 - 1 : (gate + len) / 2 + 1, q = P(u, L0); bag(...q).at(q[0], gy(...q), q[1], ang(u)).box(4.2, 0.6, 0.03, 0, 1.3, 0.05, W, uvOf(384, 1028 + Math.floor(r() * 4) * 66, 512, 64)); } } else { front(0, 1.6, gate, 5); sides(0, 1.6); }
      rear(2, 1.5); let u = 3.6; while (u < len - 3) { const l = da(u) - 1.9; if (l > L0 + 2 && item('container', u, l, 0, 2.4)) u += 6.6; else u += 2.5; if (r() < 0.35) u += 3; }
      scatter(4 + area / 40, (u, l) => l > L0 + 1.5 && X.clear(...P(u, l), 1) && Math.abs(u - gate) > 2.5 && item(['pallets', 'pipes', 'tires', 'heap', 'crates', 'pallets'][Math.floor(r() * 6)], u, l, r() * 3, 1)); for (let u = 0.4; u < len; u += 0.9) for (const l of [L0 + 0.4, da(u) - 0.5]) if (r() < 0.55) weed(P(u, l), 0.4 + r() * 0.4, r() < 0.5 ? 1 : 0);
    } else if (t === GREEN) {
      base(); if (!shop && r() < 0.5) rear(3, 1.1); if (gj && r() < 0.6) front(1, 0.9, len / 2, 3);
      for (let u = 0.9; u < len - 0.5; u += 1.15) if (Math.abs(u - len / 2) > 1.7 && r() < 0.85) item('shrub', u, L0 + 0.85, r() * 6, 0.5);
      if (lot.dep > 6.5 && len > 10) { if (r() < 0.55) item('arbor', len * 0.3, L0 + lot.dep * 0.6, 0, 2); for (const f of [0.55, 0.75]) item('bench', len * f, L0 + lot.dep * 0.55, 0, 0.9); }
      if (r() < 0.6) item('stone', len * 0.15, L0 + 2.2, r() * 6, 0.9); scatter(1 + area / 60, (u, l, q) => l > L0 + 2.4 && wall(...q)[0] > 2.2 && X.clear(...q, 1.4) && (put(...q, 1.6), tree(q, r() < (gj ? 0.7 : 0.45) ? 1 : 2, 0.42 + r() * 0.24))); scatter(area / 7, (u, l, q) => weed(q, 0.22 + r() * 0.18, 0));
    } else {
      base(); const w = 6.4; for (let u = w / 2; u < len - w / 2 + 0.3; u += w) { const d = Math.min(da(u - 2.7), da(u), da(u + 2.7)) - L0 - 2.2; if (d > 7) { const [x, z] = P(u, L0 + 1.6); add('greenhouse', x, z, ang(u), gy(x, z), Math.min(d, 20)); } } for (let u = 0.3; u < len; u += 0.7) weed(P(u, L0 + 0.5), 0.4 + r() * 0.4, r() < 0.6 ? 1 : 0); sides(0, 1.3);
    }
  }
  const M = mat({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, roughness: 0.94 }, {
    vh: 'attribute vec2 aT; varying vec2 vT, vL;', v: 'vT = aT; vL = uv;', fh: `varying vec2 vT, vL; uniform vec3 uGrassA, uGrassB, uFloor; ${PHOTO}`,
    color: `{ int t = int(vT.x + .5); vec2 p = vW.xz, dx = dFdx(p), dy = dFdy(p), lx = dFdx(vL), ly = dFdy(vL); vec4 a = texture2D(uNoise, p * .09), b = texture2D(uNoise, p * .47); float far = smoothstep(.05, .35, max(length(dx), length(dy))); vec3 c;
      if (t == ${PAINT}) c = vec3(.66) * (.62 + .5 * b.r);
      else if (t == ${PARK}) { float l = dot(phg(p, dx, dy, 2.6, 0), vec3(.33)); c = mix(vec3(.095, .098, .104), vec3(.17, .168, .162), fract(vT.y * 7.3)) * (.55 + .5 * l) * (.8 + .42 * a.g); c *= 1. - .35 * smoothstep(.56, .7, a.r) * smoothstep(.35, .7, b.g); c = mix(c, vec3(.045), smoothstep(.012, .002, abs(a.b - .5)) * .7 * (1. - far)); }
      else if (t == ${GARDEN}) { float w = abs(fract((vL.y - 1.3) / 1.3 + .5) - .5) * 2., m = step(.55, fract(vT.y * 5.7)); c = vec3(.17, .112, .062) * phg(p, dx, dy, 2.2, 7) * mix(.42 + .9 * smoothstep(.95, .25, w), .8, far); c = mix(c, vec3(.03, .031, .034) * (.7 + .9 * b.g), m * smoothstep(.62, .5, w) * .9); }
      else if (t == ${YARD} || t == ${HOUSE}) { float g = dot(phg(p, dx, dy, 1.3, 7), vec3(.33)); c = mix(vec3(.25, .235, .205), vec3(.3, .295, .28), a.g) * (.5 + .55 * g) * (.8 + .4 * b.r); c = mix(c, vec3(.16, .13, .09), smoothstep(.5, .68, a.r) * .6); c = mix(c, mix(uGrassA, vec3(.22, .2, .08), .5), smoothstep(.62, .72, b.b * .5 + a.b * .6) * .6); }
      else if (t == ${GREEN}) { c = mix(uGrassA, uGrassB, smoothstep(.35, .7, a.g)) * phg(p, dx, dy, 2.6, 1) * .95; }
      else { vec3 s = vec3(.2, .155, .09) * phg(p, dx, dy, 2.4, 7); c = mix(s, mix(mix(uGrassA, uGrassB, a.r), vec3(.34, .27, .13), .35 + .5 * fract(vT.y * 3.1)) * phg(p, dx, dy, 2.9, 1), smoothstep(.3, .55, a.g * .6 + b.g * .45)); }
      diffuseColor.rgb = c * mix(1., .6, uWet * .8); }`,
    rough: `roughnessFactor = mix(.94, .5, uWet * step(.5, vT.x) * step(vT.x, 1.5));`,
  });
  for (const g of cells.values()) { const q = new THREE.BufferGeometry(), N = new Float32Array(g.P.length); for (let i = 0; i < g.P.length; i += 9) { const v = (k) => new THREE.Vector3(g.P[i + k], g.P[i + k + 1], g.P[i + k + 2]), A = v(0), m = v(3).sub(A).cross(v(6).sub(A)).normalize(); for (let k = 0; k < 9; k += 3) m.toArray(N, i + k); } q.setAttribute('position', new THREE.Float32BufferAttribute(g.P, 3)); q.setAttribute('normal', new THREE.BufferAttribute(N, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(g.U, 2)); q.setAttribute('aT', new THREE.Float32BufferAttribute(g.T, 2)); q.computeBoundingSphere(); const m = new THREE.Mesh(q, M); m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 1; scene.add(m); }
  world.lotFence = fence;
}

/** 길에서 보이는 살림집 둘레 담장과 마당 살림 */
export function houseYards(X) {
  const { world, map, r, wall, street, wet, gy, bag, add, clear, put } = X, gj = GY[map.id], K = new Set(), key = (x, z) => Math.round(x / 2) + ',' + Math.round(z / 2); let made = 0;
  for (const h of map.houses) {
    if (!(h.kind === 0 || h.kind === 6) || h.lv > 2 || h.r > 13 || made > 900) continue; const rd = world.roadDist(h.x, h.z); if (rd > 52 + h.r || r() < 0.18) continue;
    // 가장 긴 변에 맞춘 네모를 2.3m 넓힌 담
    let L = 0, e = [1, 0]; h.p.forEach((q, i) => { const w = h.p[(i + 1) % h.p.length], d = Math.hypot(w[0] - q[0], w[1] - q[1]); if (d > L) (L = d), (e = [(w[0] - q[0]) / d, (w[1] - q[1]) / d]); });
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const q of h.p) { const a = (q[0] - h.x) * e[0] + (q[1] - h.z) * e[1], b = -(q[0] - h.x) * e[1] + (q[1] - h.z) * e[0]; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const o = 1.9 + r() * 1.2, q = (a, b) => [h.x + a * e[0] - b * e[1], h.z + a * e[1] + b * e[0]], C = [q(a0 - o, b0 - o), q(a1 + o, b0 - o), q(a1 + o, b1 + o), q(a0 - o, b1 + o)], S = [];
    for (let s = 0; s < 4; s++) { const A = C[s], B = C[(s + 1) % 4], d = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(2, Math.round(d / 2.4)); for (let i = 0; i < n; i++) { const f = (t) => [A[0] + ((B[0] - A[0]) * t) / n, A[1] + ((B[1] - A[1]) * t) / n], P = f(i), Q = f(i + 1), m = f(i + 0.5); if ([P, Q, m].some((v) => wall(...v)[0] < 0.35 || street(...v) < 0.5 || world.roadDist(...v) < 11.4 || wet(...v) || world.lotAt(...v)) || Math.abs(gy(...P) - gy(...Q)) > 0.9 || K.has(key(...m))) continue; S.push([P, Q, m]); } }
    if (S.length < 3) continue; made++; for (const s of S) K.add(key(...s[2]));
    // 대문: 골목이나 길에 가장 가까운 칸
    let g = 0, gd = 1e9; S.forEach((s, i) => { const d = Math.min(street(...s[2]), world.roadDist(...s[2]) - 11); if (d < gd) (gd = d), (g = i); });
    const T = gj ? (r() < 0.75 ? 1 : 0) : Math.floor(r() * 3), H = 1.25 + r() * 0.45, col = [[0.55, 0.54, 0.5], [0.8, 0.77, 0.69], [0.66, 0.66, 0.62]][T].map((v) => v * (0.85 + r() * 0.25)), ca = Math.cos, Hh = H;
    S.forEach(([P, Q, m], i) => { const ya = gy(...P), yb = gy(...Q), l = Math.hypot(Q[0] - P[0], Q[1] - P[1]), nx = -(Q[1] - P[1]) / l, nz = (Q[0] - P[0]) / l, b = bag(...m).at(0, 0, 0, 0), v = (A, k, y) => [A[0] + nx * k, y, A[1] + nz * k];
      if (i === g) { const c = [[0.1, 0.25, 0.5], [0.12, 0.35, 0.25], [0.35, 0.16, 0.1], [0.5, 0.5, 0.5]][Math.floor(r() * 4)], a = Math.atan2(nx, nz), B = bag(...m).at(m[0], Math.min(ya, yb), m[1], a); for (const s of [-1, 1]) { B.box(0.3, 2, 0.3, s * (l / 2 - 0.1), 0, 0, col); B.box(l / 2 - 0.3, 1.75, 0.05, s * (l / 4 - 0.1), 0.05, 0, c); } if (gj) B.box(l + 0.7, 0.16, 0.9, 0, 2, 0, [0.1, 0.105, 0.11]); return; }
      const uv = T === 0 ? uvOf(512, 712, 256, 140) : WH, c = T === 0 ? W : col; for (const s of [-1, 1]) { b.quad([v(P, s * 0.09, ya - 0.3), v(Q, s * 0.09, yb - 0.3), v(Q, s * 0.09, yb + Hh), v(P, s * 0.09, ya + Hh)], [nx * s, 0.08, nz * s], c, uv); if (T) b.quad([v(P, s * 0.1, ya - 0.3), v(Q, s * 0.1, yb - 0.3), v(Q, s * 0.1, yb + 0.25), v(P, s * 0.1, ya + 0.25)], [nx * s, 0.08, nz * s], c.map((z) => z * 0.62)); }
      const w = gj ? 0.3 : 0.14, top = gj ? [0.1, 0.105, 0.11] : [0.5, 0.49, 0.46], y = gj ? 0.2 : 0.06; if (gj) for (const s of [-1, 1]) b.quad([v(P, s * w, ya + Hh - 0.02), v(Q, s * w, yb + Hh - 0.02), v(Q, 0, yb + Hh + y), v(P, 0, ya + Hh + y)], [nx * s * 0.6, 0.8, nz * s * 0.6], top); else { b.quad([v(P, -w, ya + Hh + y), v(Q, -w, yb + Hh + y), v(Q, w, yb + Hh + y), v(P, w, ya + Hh + y)], [0, 1, 0], top); for (const s of [-1, 1]) b.quad([v(P, s * w, ya + Hh), v(Q, s * w, yb + Hh), v(Q, s * w, yb + Hh + y), v(P, s * w, ya + Hh + y)], [nx * s, 0, nz * s], top); } });
    // 담 안 살림: 장독대, 빨래 건조대, 물통, 화분
    for (const s of S) { if (r() > 0.2 || s === S[g]) continue; const dx = h.x - s[2][0], dz = h.z - s[2][1], d = Math.hypot(dx, dz), x = s[2][0] + (dx / d) * 1, z = s[2][1] + (dz / d) * 1; if (wall(x, z)[0] < 0.55 || !clear(x, z, 0.8)) continue; add(['jars', 'laundry', 'tank', 'pot', 'pot', 'crates', 'planter'][Math.floor(r() * 7)], x, z, Math.atan2(-dx, -dz)); put(x, z, 0.9); if (r() < 0.35 && wall(x, z)[0] > 1) world.lotTrees.push({ k: 2, x, z, y: gy(x, z) - 0.1, s: 0.34 + r() * 0.14, a: r() * 6, c: 0.9 }); }
  }
  // 벽 밑에 난 풀과 벽에 기대 둔 살림
  for (const h of map.houses) { if (h.lv > 9 || world.roadDist(h.x, h.z) > 34 + h.r) continue; h.p.forEach((A, i) => { const B = h.p[(i + 1) % h.p.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]); if (l < 1.5) return; let nx = (B[1] - A[1]) / l, nz = -(B[0] - A[0]) / l; if (nx * ((A[0] + B[0]) / 2 - h.x) + nz * ((A[1] + B[1]) / 2 - h.z) < 0) (nx = -nx), (nz = -nz);
    for (let d = 0.5; d < l - 0.4; d += 0.8) { const x = A[0] + ((B[0] - A[0]) * d) / l, z = A[1] + ((B[1] - A[1]) * d) / l, q = [x + nx * 0.2, z + nz * 0.2], far = [x + nx * 1, z + nz * 1]; if (world.roadDist(...q) < 11 || street(...q) < 0.1 || wall(...far)[0] < 0.6) continue; if (r() < (h.kind === 2 ? 0.16 : 0.4)) world.weeds.push({ x: q[0], z: q[1], y: world.heightAt(...q) - 0.05, s: 0.2 + r() * 0.35, a: r() * 6, d: r() < 0.4 ? 1 : 0, c: 0.8 + r() * 0.4 });
      if (r() < 0.05 && clear(...far, 0.9) && street(...far) > 0.8 && !world.lotAt(...far)) { add((h.kind === 2 ? ['pot', 'planter', 'crates', 'pot'] : ['crates', 'pot', 'trash', 'tank', 'pot', 'pallets', 'bin', 'planter'])[Math.floor(r() * (h.kind === 2 ? 4 : 8))], ...far, Math.atan2(nx, nz)); put(...far, 0.9); } } }); }
  world.yards = made;
}
