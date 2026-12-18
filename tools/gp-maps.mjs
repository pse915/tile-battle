// 그랑프리의 통영·거제 지도 자료 만들기: node tools/gp-maps.mjs <받은 자료를 둘 폴더> [지도 id…]
//  길·해안선·건물: OpenStreetMap 기여자(ODbL), 땅 높이: Terrarium 표고 타일(Mapzen/AWS, SRTM 등 공개 자료)
//  결과: games/seorabeol-gp/maps/<id>.json (숫자 배열은 차이값으로 줄여 base64로 담음)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { MAPS } from './gp-maps.config.mjs';

const RAW = process.argv[2], ONLY = process.argv.slice(3);
if (!RAW && !process.env.GPLIB) { console.log('받은 자료를 둘 폴더를 적어 주세요.'); process.exit(1); }
const OUT = new URL('../games/seorabeol-gp/maps/', import.meta.url);
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(path.join(RAW, 'tiles'), { recursive: true });
const UA = { 'User-Agent': 'map-study/1.0' }, sleep = (t) => new Promise((r) => setTimeout(r, t));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- 자료 받기
async function osm(id, b) {
  const f = path.join(RAW, `${id}.osm.json`);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f));
  const N = new Map(), W = new Map();
  const get = async (x0, y0, x1, y1) => {
    const r = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${[x0, y0, x1, y1].map((v) => v.toFixed(5))}`, { headers: UA });
    if (r.status === 400) { const x = (x0 + x1) / 2, y = (y0 + y1) / 2; for (const q of [[x0, y0, x, y], [x, y0, x1, y], [x0, y, x, y1], [x, y, x1, y1]]) await get(...q); return; }
    if (!r.ok) throw Error(`OSM ${r.status}`);
    for (const e of (await r.json()).elements) if (e.type !== 'relation') (e.type === 'node' ? N : W).set(e.id, e);
    await sleep(1500);
  };
  await get(...b);
  const d = { b, W: [...W.values()].filter((w) => w.tags).map((w) => ({ id: w.id, t: w.tags, g: w.nodes.map((n) => N.get(n)).filter(Boolean).map((n) => [n.lon, n.lat]) })) };
  // 횡단보도·신호등·유적 같은 점도 남김
  d.N = [...N.values()].filter((n) => n.tags && (/crossing|traffic_signals/.test(n.tags.highway || '') || n.tags.historic || n.tags.natural === 'peak')).map((n) => ({ t: n.tags, g: [n.lon, n.lat] }));
  fs.writeFileSync(f, JSON.stringify(d));
  return d;
}
const tiles = new Map();
async function tile(z, x, y) {
  const k = `${z}_${x}_${y}`;
  if (tiles.has(k)) return tiles.get(k);
  const f = path.join(RAW, 'tiles', `${k}.png`);
  if (!fs.existsSync(f)) { const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, { headers: UA }); if (!r.ok) throw Error(`높이 타일 ${k}: ${r.status}`); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); }
  const t = png(fs.readFileSync(f)), h = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) h[i] = t.d[i * t.c] * 256 + t.d[i * t.c + 1] + t.d[i * t.c + 2] / 256 - 32768;
  tiles.set(k, h);
  return h;
}
/** 8비트 RGB(A) PNG만 풀기 */
function png(b) {
  let o = 8, w, h, c; const I = [];
  while (o < b.length) {
    const l = b.readUInt32BE(o), t = b.toString('latin1', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + l);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || ![2, 6].includes(d[9])) throw Error('모르는 PNG'); c = d[9] === 6 ? 4 : 3; }
    if (t === 'IDAT') I.push(d);
    o += l + 12;
  }
  const r = zlib.inflateSync(Buffer.concat(I)), s = w * c, d = new Uint8Array(s * h);
  for (let y = 0, p = 0; y < h; y++) {
    const f = r[p++];
    for (let i = 0; i < s; i++) {
      const a = i >= c ? d[y * s + i - c] : 0, u = y ? d[(y - 1) * s + i] : 0, q = y && i >= c ? d[(y - 1) * s + i - c] : 0;
      let v = 0;
      if (f === 1) v = a; else if (f === 2) v = u; else if (f === 3) v = (a + u) >> 1; else if (f === 4) { const e = a + u - q, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - q); v = pa <= pb && pa <= pc ? a : pb <= pc ? u : q; }
      d[y * s + i] = r[p++] + v;
    }
  }
  return { d, c };
}
async function elev(lon, lat, z) {
  const n = 2 ** z, X = ((lon + 180) / 360) * n * 256 - 0.5, s = Math.sin((lat * Math.PI) / 180), Y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n * 256 - 0.5, i = Math.floor(X), j = Math.floor(Y);
  const at = async (a, b) => (await tile(z, a >> 8, b >> 8))[(b & 255) * 256 + (a & 255)];
  return lerp(lerp(await at(i, j), await at(i + 1, j), X - i), lerp(await at(i, j + 1), await at(i + 1, j + 1), X - i), Y - j);
}

// ---------------------------------------------------------------- 공공데이터 (RAW/pub 폴더)
//  shops.csv: 소상공인시장진흥공단 상가(상권)정보, <시>-light.csv: 전국신호등표준데이터, <시>-cross.csv: 전국횡단보도표준데이터 (공공데이터포털, 이용 제한 없음)
const CITY = { ty: '통영시', gj: '거제시', gy: '경주시' }, pubs = new Map();
const csv = (f) => {
  if (!fs.existsSync(f)) return [];
  const t = fs.readFileSync(f, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const split = (l) => { const o = []; let c = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };
  const h = split(t[0]); return t.slice(1).map((l) => { const v = split(l); return Object.fromEntries(h.map((k, i) => [k, v[i]])); });
};
const CAT = { 음식: 1, 소매: 2, 교육: 3, 보건의료: 4, '수리·개인': 5, 숙박: 6, '예술·스포츠': 7, 부동산: 8, '과학·기술': 9, '시설관리·임대': 9 };
function readPub(RAW, city) {
  if (pubs.has(city)) return pubs.get(city);
  const dir = path.join(RAW, 'pub'), name = CITY[city];
  const shops = csv(path.join(dir, 'shops.csv')).filter((r) => r['시군구명'] === name).map((r) => {
    const fl = String(r['층정보'] || '').trim(), f = /^(B|지하)/i.test(fl) ? -1 : parseInt(fl, 10) || 1;
    return { n: (r['상호명'] || '').replace(/\s+/g, ' ').trim().slice(0, 14), f, c: CAT[r['상권업종대분류명']] || 0, lon: +r['경도'], lat: +r['위도'] };
  }).filter((s) => s.n && s.f > 0 && s.f < 30 && s.lon && s.lat);
  // t: 1 차량, 2 보행자, 3 점멸. n: 등 개수
  const lights = csv(path.join(dir, `${city}-light.csv`)).map((r) => ({ lon: +r['경도'], lat: +r['위도'], t: /^황색$/.test(r['신호등화순서']) ? 3 : r['신호등구분'] === '2' ? 2 : 1, n: clamp(+r['신호등색종류'] || 3, 1, 5) })).filter((r) => r.lon && r.lat);
  const cross = csv(path.join(dir, `${city}-cross.csv`)).map((r) => ({ lon: +r['경도'], lat: +r['위도'] })).filter((r) => r.lon && r.lat);
  const o = { shops, lights, cross }; pubs.set(city, o);
  console.log(`   ${name} 가게 ${shops.length}, 신호등 ${lights.length}, 횡단보도 ${cross.length}`);
  return o;
}

// ---------------------------------------------------------------- 길 찾기
export function route(W, pts, { only = /trunk|primary|secondary|tertiary|residential|unclassified|living_street/, dir } = {}) {
  const K = Math.cos((34.9 * Math.PI) / 180) * 111320, N = 111320, cost = { trunk: 0.8, primary: 0.8, secondary: 0.85, tertiary: 0.9, residential: 1.15, unclassified: 1.05, living_street: 1.3 };
  const G = new Map(), P = new Map(), key = (p) => p[0].toFixed(7) + ',' + p[1].toFixed(7), add = (a, b, c, w) => (G.get(a) || G.set(a, []).get(a)).push([b, c, w]);
  for (const w of W) {
    const h = w.t.highway || '', one = w.t.oneway === 'yes';
    if (!only.test(h) || w.g.length < 2) continue;
    if (dir && one && (w.g.at(-1)[0] - w.g[0][0]) * dir[0] + (w.g.at(-1)[1] - w.g[0][1]) * dir[1] < 0) continue; // 반대쪽 차로
    const c0 = cost[h.replace('_link', '')] * (/_link/.test(h) ? 1.3 : 1);
    for (let i = 1; i < w.g.length; i++) {
      const a = key(w.g[i - 1]), b = key(w.g[i]), d = Math.hypot((w.g[i][0] - w.g[i - 1][0]) * K, (w.g[i][1] - w.g[i - 1][1]) * N);
      P.set(a, w.g[i - 1]); P.set(b, w.g[i]); add(a, b, d * c0, w); add(b, a, d * c0 * (one ? 40 : 1), w);
    }
  }
  const near = (p) => { let m = 1e9, k; for (const [q, v] of P) { const d = Math.hypot((v[0] - p[0]) * K, (v[1] - p[1]) * N); if (d < m) (m = d), (k = q); } if (m > 70) console.log('   경유지가 길에서', m | 0, 'm', p.join()); return k; };
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const s = near(pts[i - 1]), e = near(pts[i]), D = new Map([[s, 0]]), F = new Map(), H = [[0, s]], done = new Set();
    while (H.length) {
      let b = 0; for (let j = 1; j < H.length; j++) if (H[j][0] < H[b][0]) b = j;
      const [d, u] = H.splice(b, 1)[0]; if (done.has(u)) continue; done.add(u); if (u === e) break;
      for (const [v, c, w] of G.get(u)) { const n = d + c; if (n < (D.get(v) ?? 1e12)) { D.set(v, n); F.set(v, [u, w]); H.push([n, v]); } }
    }
    if (!D.has(e)) throw Error(`길이 끊김: 경유지 ${i}`);
    if (s === e) continue;
    const r = []; let k = e;
    while (k !== s) { r.push({ k, p: P.get(k), w: F.get(k)[1] }); k = F.get(k)[0]; }
    r.push({ k: s, p: P.get(s), w: r.at(-1).w }); r.reverse(); out.push(...(out.length ? r.slice(1) : r));
  }
  // 되돌아 나오는 곁가지 지우기
  for (let ch = 1; ch; ) { ch = 0; for (let i = 1; i + 1 < out.length; i++) if (out[i - 1].k === out[i + 1].k) { out.splice(i, 2); ch = 1; break; } }
  return out;
}

// ---------------------------------------------------------------- 숫자 담기
/** 앞 값과의 차이만 담음 */
const pack = (a) => { const o = new Int16Array(a.length); let p = 0; for (let i = 0; i < a.length; i++) { const v = Math.round(a[i]); if (Math.abs(v - p) > 32767) throw Error(`숫자가 너무 큼(${v - p}): 지도 가운데(center)를 코스 쪽으로 옮겨 주세요`); o[i] = v - p; p = v; } return Buffer.from(o.buffer).toString('base64'); };
/** 종류가 섞인 숫자는 그대로 */
const plain = (a) => Buffer.from(Int16Array.from(a, (v) => { if (v > 32767 || v < -32768) throw Error('좌표가 너무 큼'); return v; }).buffer).toString('base64');
const gauss = (a, s, closed) => {
  const n = a.length, R = Math.ceil(s * 3), k = []; let t = 0;
  for (let i = -R; i <= R; i++) t += k[i + R] = Math.exp((-i * i) / (2 * s * s));
  return a.map((_, i) => { let v = 0; for (let j = -R; j <= R; j++) v += k[j + R] * a[closed ? (i + j + n * 9) % n : clamp(i + j, 0, n - 1)]; return v / t; });
};
/** 거의 곧은 점은 버림 */
const thin = (p, e) => {
  if (p.length < 3) return p;
  let m = 0, k = 0; const [a, b] = [p[0], p.at(-1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  for (let i = 1; i < p.length - 1; i++) { const q = l > 0.01 ? Math.abs((p[i][0] - a[0]) * dz - (p[i][1] - a[1]) * dx) / l : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (q > m) (m = q), (k = i); }
  return m < e ? [a, b] : [...thin(p.slice(0, k + 1), e).slice(0, -1), ...thin(p.slice(k), e)];
};

/** 한 방향 차로 수 (1~3). 표시가 없으면 길 등급으로 어림 */
const lanesOf = (t) => { const n = +t.lanes; if (n) return clamp(t.oneway === 'yes' ? n : Math.round(n / 2), 1, 3); return /trunk|primary/.test(t.highway) ? 2 : 1; };
async function make(id, C) {
  const d = await osm(C.src || id, C.bbox), sc = C.scale || 1;
  const [lon0, lat0] = C.center, KX = Math.cos((lat0 * Math.PI) / 180) * 111320 * sc, KZ = 111320 * sc, ro = ((C.rot || 0) * Math.PI) / 180, cs = Math.cos(ro), sn = Math.sin(ro);
  const xz = ([lon, lat]) => { const x = (lon - lon0) * KX, z = -(lat - lat0) * KZ; return [x * cs - z * sn, x * sn + z * cs]; };
  const ll = (x, z) => [lon0 + (x * cs + z * sn) / KX, lat0 - (-x * sn + z * cs) / KZ];

  // ---- 코스 ----
  const closed = !!C.closed, q = route(d.W, C.pts, C.route).map((r) => ({ p: xz(r.p), w: r.w })), cum = [0];
  if (process.env.GPDBG) { const o = []; let L = 0; for (let i = 1; i < q.length; i++) { const nm = (q[i].w.t.name || '?') + '/' + q[i].w.t.highway + (q[i].w.t.lanes ? '/' + q[i].w.t.lanes : ''); L += Math.hypot(q[i].p[0] - q[i - 1].p[0], q[i].p[1] - q[i - 1].p[1]); if (o.at(-1)?.[0] !== nm) o.push([nm, Math.round(L), ll(...q[i].p).map((v) => v.toFixed(4)).join(",")]); } console.log(o.map((v) => v.join('@')).join(' → ')); }
  if (closed && Math.hypot(q[0].p[0] - q.at(-1).p[0], q[0].p[1] - q.at(-1).p[1]) < 1) q.pop();
  if (C.trim) for (let t = C.trim; t > 0 && q.length > 9; ) { const [a, b] = q, l = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]); if (l <= t) q.shift(); else q[0] = { p: [lerp(a.p[0], b.p[0], t / l), lerp(a.p[1], b.p[1], t / l)], w: b.w }; t -= l; }
  const m = q.length, tot = closed ? m : m - 1;
  for (let i = 1; i <= tot; i++) cum.push(cum[i - 1] + Math.hypot(q[i % m].p[0] - q[i - 1].p[0], q[i % m].p[1] - q[i - 1].p[1]));
  let n = Math.round(cum.at(-1) / 2), X = [], Z = [], T = [];
  for (let i = 0, j = 0; i < n; i++) {
    const s = (i * cum.at(-1)) / (closed ? n : n - 1);
    while (j < tot - 1 && cum[j + 1] < s) j++;
    const a = q[j].p, b = q[(j + 1) % m].p, t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1), w = q[(j + 1) % m].w;
    X.push(lerp(a[0], b[0], t)); Z.push(lerp(a[1], b[1], t)); T.push((w.t.tunnel ? 2 : w.t.bridge ? 1 : 0) + 4 * lanesOf(w.t));
  }
  // 매끈하게: 반지름이 모자란 굽이만 더 폄
  X = gauss(X, 5, closed); Z = gauss(Z, 5, closed);
  const id2 = (i) => (closed ? (i + n * 9) % n : clamp(i, 0, n - 1)), minR = C.minR || 26;
  for (let it = 0; it < 1500; it++) {
    const hot = new Uint8Array(n); let bad = 0;
    for (let i = closed ? 0 : 5; i < (closed ? n : n - 5); i++) {
      const a = id2(i - 4), b = id2(i + 4), h1 = Math.atan2(X[i] - X[a], Z[i] - Z[a]), h2 = Math.atan2(X[b] - X[i], Z[b] - Z[i]), e = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1));
      if (Math.abs(e) / 8 > 1 / minR) { bad++; for (let k = -14; k <= 14; k++) hot[id2(i + k)] = 1; }
    }
    if (!bad) break;
    const A = X.slice(), B = Z.slice();
    for (let i = 0; i < n; i++) if (hot[i]) { X[i] = (A[id2(i - 2)] + A[i] + A[id2(i + 2)]) / 3; Z[i] = (B[id2(i - 2)] + B[i] + B[id2(i + 2)]) / 3; }
  }
  { // 펴면서 들쭉날쭉해진 간격을 다시 2m로
    const c = [0], N = closed ? n : n - 1; for (let i = 1; i <= N; i++) c.push(c[i - 1] + Math.hypot(X[i % n] - X[i - 1], Z[i % n] - Z[i - 1]));
    const k = Math.round(c.at(-1) / 2), A = [], B = [], K = [];
    for (let i = 0, j = 0; i < k; i++) { const s = (i * c.at(-1)) / (closed ? k : k - 1); while (j < N - 1 && c[j + 1] < s) j++; const t = (s - c[j]) / (c[j + 1] - c[j] || 1), b = (j + 1) % n; A.push(lerp(X[j], X[b], t)); B.push(lerp(Z[j], Z[b], t)); K.push(T[t < 0.5 ? j : b]); }
    n = k; X = gauss(A, 1.5, closed); Z = gauss(B, 1.5, closed); T = K;
    if (C.cut) { const [p, q] = C.cut.map((v) => v >> 1), e = n - q; X = X.slice(p, e); Z = Z.slice(p, e); T = T.slice(p, e); n = e - p; } // 양 끝의 갈고리 모양 잘라냄
  }
  const near = (o) => { const p = xz(o); let b = 0, bd = 1e9; for (let i = 0; i < n; i++) { const e = Math.hypot(X[i] - p[0], Z[i] - p[1]); if (e < bd) (bd = e), (b = i); } return [b, bd]; };
  const roadNear = (x, z) => { let v = 1e12, b = 0; for (let i = 0; i < n; i += 3) { const e = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (e < v) (v = e), (b = i); } for (let i = Math.max(0, b - 3); i < Math.min(n, b + 4); i++) { const e = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (e < v) (v = e), (b = i); } return [b, Math.sqrt(v)]; };
  const roadDist = (x, z) => { let v = 1e12; for (let i = 0; i < n; i += 3) { const e = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (e < v) v = e; } return Math.sqrt(v); };

  // ---- 세계 크기 (조각 64칸 단위) ----
  const cell = C.cell || 4, U = 64 * cell, pad = C.pad || 480;
  const fit = (a) => { const lo = Math.min(...a) - pad, hi = Math.max(...a) + pad, k = Math.ceil((hi - lo) / U), s = Math.round(((lo + hi) / 2 - (k * U) / 2) / cell) * cell; return [s, s + k * U]; };
  const inc = (C.include || []).map(xz), [x0, x1] = fit([...X, ...inc.map((p) => p[0])]), [z0, z1] = fit([...Z, ...inc.map((p) => p[1])]), inside = (x, z, g = 0) => x > x0 - g && x < x1 + g && z > z0 - g && z < z1 + g;

  // ---- 해안선까지 거리 (땅 +, 바다 -), 8m 칸쯤 ----
  const CS = cell * 2, cw = (x1 - x0) / CS + 1, cd = (z1 - z0) / CS + 1, SD = new Float32Array(cw * cd).fill(999), SG = new Int8Array(cw * cd), PR = new Float32Array(cw * cd);
  for (const w of d.W) if (w.t.natural === 'coastline') {
    const g = w.g.map(xz);
    for (let i = 1; i < g.length; i++) {
      const [ax, az] = g[i - 1], [bx, bz] = g[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      if (!L2 || (!inside(ax, az, 400) && !inside(bx, bz, 400))) continue;
      const lim = (v, hi) => clamp(v, 0, hi), i0 = lim(Math.floor((Math.min(ax, bx) - x0 - 70) / CS), cw), i1 = lim(Math.ceil((Math.max(ax, bx) - x0 + 70) / CS), cw - 1), j0 = lim(Math.floor((Math.min(az, bz) - z0 - 70) / CS), cd), j1 = lim(Math.ceil((Math.max(az, bz) - z0 + 70) / CS), cd - 1);
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        const x = x0 + k * CS, z = z0 + j * CS, t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1), e = Math.hypot(ax + dx * t - x, az + dz * t - z), o = j * cw + k;
        if (e > 70) continue;
        // 꼭짓점에서 거리가 같으면 선에 더 곧게 선 쪽을 믿음. OSM 해안선은 진행 방향 왼쪽이 땅
        const cr = (x - ax) * dz - (z - az) * dx, l = Math.abs(cr) / Math.sqrt(L2);
        if (e < SD[o] - 0.02 || (e < SD[o] + 0.02 && l > PR[o])) { SD[o] = Math.min(SD[o], e); PR[o] = l; SG[o] = cr > 0 ? 1 : -1; }
      }
    }
  }
  const lakes = [];
  if (C.inland) {
    const inPoly = (g, x, z) => { let c = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) if (g[i][1] > z !== g[j][1] > z && x < ((g[j][0] - g[i][0]) * (z - g[i][1])) / (g[j][1] - g[i][1]) + g[i][0]) c = !c; return c; };
    for (const w of d.W) {
      if (!(w.t.natural === 'water' || w.t.landuse === 'reservoir') || w.t.water === 'river' || w.g.length < 4 || w.g[0][0] !== w.g.at(-1)[0]) continue;
      const g = w.g.map(xz); if (!g.some((p) => inside(...p, 200))) continue;
      let a = 0; g.forEach((p, i) => { const r = g[(i + 1) % g.length]; a += p[0] * r[1] - r[0] * p[1]; }); a = Math.abs(a / 2) / sc / sc; if (a < (C.minLake || 250)) continue;
      const bx = [Math.min(...g.map((p) => p[0])), Math.min(...g.map((p) => p[1])), Math.max(...g.map((p) => p[0])), Math.max(...g.map((p) => p[1]))];
      lakes.push({ g, b: bx, a, name: w.t.name || '' });
      for (let i = 1; i < g.length; i++) {
        const [ax, az] = g[i - 1], [bx2, bz] = g[i], dx = bx2 - ax, dz = bz - az, L2 = dx * dx + dz * dz; if (!L2) continue;
        const lim = (v, hi) => clamp(v, 0, hi), i0 = lim(Math.floor((Math.min(ax, bx2) - x0 - 70) / CS), cw), i1 = lim(Math.ceil((Math.max(ax, bx2) - x0 + 70) / CS), cw - 1), j0 = lim(Math.floor((Math.min(az, bz) - z0 - 70) / CS), cd), j1 = lim(Math.ceil((Math.max(az, bz) - z0 + 70) / CS), cd - 1);
        for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const x = x0 + k * CS, z = z0 + j * CS, t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1), e = Math.hypot(ax + dx * t - x, az + dz * t - z), o = j * cw + k; if (e < 70 && e < SD[o]) SD[o] = e; }
      }
    }
    for (let j = 0; j < cd; j++) for (let k = 0; k < cw; k++) { const o = j * cw + k; if (SD[o] > 70) continue; const x = x0 + k * CS, z = z0 + j * CS; SG[o] = lakes.some((l) => x > l.b[0] && x < l.b[2] && z > l.b[1] && z < l.b[3] && inPoly(l.g, x, z)) ? -1 : 1; }
  }
  { // 해안에서 먼 칸은 이웃에서 번져 채움
    let st = []; for (let o = 0; o < SG.length; o++) if (SG[o]) st.push(o);
    if (!st.length) SG.fill(1);
    while (st.length) { const nx = []; for (const o of st) { const i = o % cw, j = (o / cw) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= cw || v >= cd) continue; const p = v * cw + u; if (!SG[p]) (SG[p] = SG[o]), nx.push(p); } } st = nx; }
  }
  const sd = Array.from(SD, (v, i) => Math.round(clamp(v, 0, 63) * SG[i] * 2)); // 0.5m 단위
  // ---- 땅 쓰임새 (OSM 면): 1 잔디·유적·공원, 2 논밭, 3 숲, 4 주택가, 5 주차장. 같은 칸 크기로 칠하고 [값, 개수]로 줄임 ----
  const LU = new Uint8Array(cw * cd);
  if (C.inland) {
    const cls = (t) => t.amenity === 'parking' ? 5 : t.historic === 'archaeological_site' || t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'pitch' || t.leisure === 'golf_course' || /grass|village_green|cemetery/.test(t.landuse || '') || /grass/.test(t.natural || '') ? 1 : /forest/.test(t.landuse || '') || /wood|scrub/.test(t.natural || '') ? 3 : /farmland|orchard|meadow|greenhouse/.test(t.landuse || '') ? 2 : /residential|commercial|retail|religious/.test(t.landuse || '') ? 4 : 0;
    const order = [4, 2, 3, 1, 5];
    for (const c of order) for (const w of d.W) {
      if (w.g.length < 4 || w.g[0][0] !== w.g.at(-1)[0] || w.g[0][1] !== w.g.at(-1)[1] || cls(w.t) !== c) continue;
      const g = w.g.map(xz); if (!g.some((p) => inside(...p, 300))) continue;
      const i0 = clamp(Math.floor((Math.min(...g.map((p) => p[0])) - x0) / CS), 0, cw - 1), i1 = clamp(Math.ceil((Math.max(...g.map((p) => p[0])) - x0) / CS), 0, cw - 1), j0 = clamp(Math.floor((Math.min(...g.map((p) => p[1])) - z0) / CS), 0, cd - 1), j1 = clamp(Math.ceil((Math.max(...g.map((p) => p[1])) - z0) / CS), 0, cd - 1);
      for (let j = j0; j <= j1; j++) { // 한 줄씩 가로지르는 점을 모아 칠함
        const z = z0 + j * CS, xs = [];
        for (let a = 0, b = g.length - 1; a < g.length; b = a++) if (g[a][1] > z !== g[b][1] > z) xs.push(g[a][0] + ((z - g[a][1]) * (g[b][0] - g[a][0])) / (g[b][1] - g[a][1]));
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(i0, Math.ceil((xs[k] - x0) / CS)); i <= Math.min(i1, Math.floor((xs[k + 1] - x0) / CS)); i++) LU[j * cw + i] = c;
      }
    }
  }
  const rle = []; for (let i = 0; i < LU.length; ) { let k = i; while (k < LU.length && LU[k] === LU[i] && k - i < 32767) k++; rle.push(LU[i], k - i); i = k; }
  const sdAt = (x, z) => sd[clamp(Math.round((z - z0) / CS), 0, cd - 1) * cw + clamp(Math.round((x - x0) / CS), 0, cw - 1)] / 2;

  // ---- 땅 높이 ----
  const HS = cell * 4, hw = (x1 - x0) / HS + 1, hd = (z1 - z0) / HS + 1, H = new Float32Array(hw * hd);
  for (let j = 0; j < hd; j++) for (let i = 0; i < hw; i++) H[j * hw + i] = (C.inland ? (await elev(...ll(x0 + i * HS, z0 + j * HS), 14)) - C.base : Math.max(0, await elev(...ll(x0 + i * HS, z0 + j * HS), 14))) * sc;
  for (let it = 0; it < (C.blur ?? 2); it++) {
    const A = H.slice();
    for (let j = 0; j < hd; j++) for (let i = 0; i < hw; i++) { let s = 0, w = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= hw || v >= hd) continue; const k = (a ? 1 : 2) * (b ? 1 : 2); s += A[v * hw + u] * k; w += k; } H[j * hw + i] = s / w; }
  }
  const hAt = (x, z) => { const u = clamp((x - x0) / HS, 0, hw - 1.001), v = clamp((z - z0) / HS, 0, hd - 1.001), i = u | 0, j = v | 0, o = j * hw + i; return lerp(lerp(H[o], H[o + 1], u - i), lerp(H[o + hw], H[o + hw + 1], u - i), v - j); };
  for (const l of lakes) { const v = []; for (let i = 0; i < l.g.length; i += Math.max(1, Math.floor(l.g.length / 60))) v.push(await elev(...ll(...l.g[i]), 14)); v.sort((a, b) => a - b); l.y = +((v[Math.floor(v.length * 0.25)] - C.base) * sc - 0.4).toFixed(2); }
  // 바깥 둘레 산과 섬 (200m 칸, 12km)
  const FS = 200, FR = 12000, fn = (FR * 2) / FS + 1, fx = (x0 + x1) / 2 - FR, fz = (z0 + z1) / 2 - FR, F = [];
  for (let j = 0; j < fn; j++) for (let i = 0; i < fn; i++) { const v = await elev(...ll(fx + i * FS, fz + j * FS), 11); F.push(C.inland ? (v - C.base) * sc : v < 2.5 ? -8 : v * sc); }

  // ---- 길 높이: 다리와 굴은 양 끝 사이를 잇고, 지정한 높이를 지나게 ----
  let Y = X.map((x, i) => Math.max(C.minY ?? (C.inland ? -999 : 2.6), hAt(x, Z[i])));
  const fix = new Map();
  for (const o of C.heights || []) { const [i, e] = near(o); if (e > 60) console.log('   높이 표시가 길에서', e | 0, 'm', o.join()); fix.set(i, o[2] * sc); }
  const LN = T.map((v) => v >> 2); T = T.map((v) => v & 3);
  for (let i = 0; i < n; i++) if (T[i] && !T[id2(i - 1)]) { let e = i; while (e < n && T[e]) e++; if ((e - i) * 2 < (C.minSpan || 26)) for (let k = i; k < e; k++) T[k] = 0; i = e; }
  const keys = [], fk = [...fix.keys()].sort((a, b) => a - b), hold = (i) => C.heights?.length > 4 && i > fk[0] && i < fk.at(-1); // 지정한 높이가 촘촘하면 그 사이는 모두 그 높이를 따름
  for (let i = 0; i < n; i++) if (fix.has(i)) keys.push([i, fix.get(i)]); else if (!T[i] && !hold(i)) keys.push([i, Y[i]]);
  for (let k = 0, i = 0; i < n; i++) {
    while (k < keys.length - 1 && keys[k + 1][0] <= i) k++;
    const a = keys[k], b = keys[Math.min(k + 1, keys.length - 1)], t = b[0] > a[0] ? clamp((i - a[0]) / (b[0] - a[0]), 0, 1) : 0;
    Y[i] = lerp(a[1], b[1], b[0] - a[0] > 40 ? (t * t * (3 - 2 * t) + t) / 2 : t);
  }
  Y = gauss(Y, C.ySmooth || 18, closed);
  for (let it = 0, l = (C.maxSlope || 0.085) * 2; it < 30000; it++) {
    let bad = 0;
    for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n, e = Y[j] - Y[i]; if (Math.abs(e) > l + 1e-3) { const c = (Math.abs(e) - l) * 0.5 * Math.sign(e); Y[i] += c; Y[j] -= c; bad++; } }
    if (!bad) break;
  }
  Y = gauss(Y, 9, closed);

  // ---- 골목과 이웃 다리 ----
  const cls = { motorway: 11, trunk: 10.5, primary: 10, secondary: 9, tertiary: 8, residential: 6, unclassified: 5.5, living_street: 5, service: 4 }, ws = Math.max(sc, 0.8), streets = [], spans = [];
  for (const w of d.W) {
    const h = (w.t.highway || '').replace('_link', ''), wd = cls[h];
    if (!wd || w.t.tunnel || w.t.area === 'yes' || (h === 'service' && w.t.service && w.t.service !== 'alley')) continue;
    const g = w.g.map(xz); let run = [];
    if (w.t.bridge) {
      let L = 0; for (let i = 1; i < g.length; i++) L += Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]);
      if (L > 60 && g.every((p) => inside(...p, -20)) && g.some((p) => roadDist(...p) > 19)) spans.push({ name: w.t.name || '', w: +(wd * ws + 2).toFixed(1), p: g.flatMap((p) => p.map(Math.round)) });
      continue;
    }
    const push = () => { let L = 0; for (let i = 1; i < run.length; i++) L += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]); if (L > 14) streets.push({ w: wd * ws, p: run }); run = []; };
    for (let i = 0; i < g.length; i++) {
      const L = i ? Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]) : 0, k = Math.max(1, Math.ceil(L / 6));
      for (let s = i ? 1 : k; s <= k; s++) {
        const p = i ? [lerp(g[i - 1][0], g[i][0], s / k), lerp(g[i - 1][1], g[i][1], s / k)] : g[0], nr = roadDist(...p);
        if (!inside(...p, -12) || nr < 9.4 || nr > (C.reach || 620) || sdAt(...p) < 1.5) { push(); continue; }
        run.push(p);
      }
    }
    push();
  }
  // 코스와 나란히 바짝 붙은 길(중앙분리대 반대쪽 차로)은 뺌
  const ok = streets.filter((s) => { let c = 0; for (const p of s.p) if (roadDist(...p) < 17) c++; return c < 9 || c / s.p.length < 0.5; }), ST = [];
  for (const s of ok) { const p = thin(s.p, 0.5); ST.push(Math.round(s.w * 10), p.length, ...p.flatMap((v) => [Math.round(v[0] * 5), Math.round(v[1] * 5)])); }

  // ---- 건물: [종류, 층, 꼭짓점 수, x, z(0.2m) …]. 종류 0 집, 1 아파트, 2 상가, 3 공공, 4 공장, 5 창고 ----
  const B = [], KIND = { apartments: 1, dormitory: 1, commercial: 2, retail: 2, hotel: 2, office: 2, hospital: 3, school: 3, kindergarten: 3, public: 3, university: 3, church: 3, stadium: 3, industrial: 4, warehouse: 4, shed: 5, barn: 5, house: 0, detached: 0, residential: 0 };
  let nb = 0; const BN = [], PUBN = /학교|시청|군청|구청|청사|사무소|행정복지센터|주민센터|우체국|경찰서|파출소|지구대|소방서|안전센터|병원|의원|보건소|도서관|박물관|미술관|문화원|체육관|교회|성당|역사|터미널|은행|농협|수협|신협|새마을금고|마트|호텔|모텔|아파트|빌라|타워|센터|회관/;
  // 브이월드 건물(도로명주소 건물 윤곽·층수·이름 + 건축물정보 용도·높이)이 있으면 OSM 건물 대신 씀. OSM은 옛 건물(사찰·유적)만 남김
  const vwFile = `${RAW}/${C.src || id}.vw.json`, VW = fs.existsSync(vwFile) && JSON.parse(fs.readFileSync(vwFile, 'utf8'));
  let BW = d.W;
  if (VW) {
    const IG = new Map(), cellOf = (x, y) => Math.floor(x * 2000) * 100003 + Math.floor(y * 2000); // 약 50m 칸
    for (const r of VW.I) { const k = cellOf(r[0], r[1]); (IG.get(k) || IG.set(k, []).get(k)).push(r); }
    const inP = (g, x, y) => { let c = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) if (g[i][1] > y !== g[j][1] > y && x < ((g[j][0] - g[i][0]) * (y - g[i][1])) / (g[j][1] - g[i][1]) + g[i][0]) c = !c; return c; };
    const USE = { '01': 'house', '02': 'apartments', '03': 'retail', '04': 'commercial', '05': 'public', '06': 'church', '07': 'retail', '08': 'public', '09': 'hospital', '10': 'school', '11': 'kindergarten', '12': 'public', '13': 'stadium', '14': 'office', '15': 'hotel', '16': 'commercial', '17': 'industrial', '18': 'warehouse', '19': 'industrial', '20': 'industrial', '21': 'barn' };
    BW = VW.S.map(([fl, name, g], i) => {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of g) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      let best = null;
      for (let a = Math.floor(x0 * 2000); a <= Math.floor(x1 * 2000); a++) for (let b = Math.floor(y0 * 2000); b <= Math.floor(y1 * 2000); b++) for (const r of IG.get(a * 100003 + b) || []) if (inP(g, r[0], r[1]) && (!best || r[4] > best[4] || (r[4] === best[4] && r[3] > best[3]))) best = r;
      const u = best?.[2]?.slice(0, 2) || '', lv = fl || best?.[4] || (best?.[3] ? best[3] / 3 : 0), nm = name || best?.[5] || '';
      let b = USE[u] || 'yes'; if (b === 'apartments' && lv < 5) b = 'house'; if (b === 'church' && /사$|암$|사 /.test(nm)) b = 'temple';
      return { id: i, t: { building: b, ...(lv ? { 'building:levels': String(Math.round(lv)) } : {}), ...(best?.[3] ? { height: String(best[3]) } : {}), ...(nm ? { name: nm } : {}) }, g };
    });
    for (const w of d.W) if (w.t.building && (w.t.historic || ['temple', 'shrine', 'pagoda'].includes(w.t.building))) BW.push(w);
    console.log(`   브이월드 건물 ${VW.S.length}채 (용도·높이 맞춤 ${BW.filter((w) => w.t.height).length})`);
  }
  for (const w of BW) {
    const t = w.t;
    if (!t.building || ['roof', 'construction', 'greenhouse', 'ruins'].includes(t.building) || w.g.length < 4) continue;
    let g = thin(w.g.map(xz), 0.45); g.pop(); if (g.length < 3 || g.length > 40) continue;
    // 길가 첫 줄 건물: 길(반폭 6.5m)과 보도 3m 안으로 들어온 꼭짓점만 바깥으로 밀어 앞벽을 보도에 맞춤 (실제 거리처럼 건물이 길에 붙음)
    if (VW) { const FR = 9.7; g = g.map((p) => { const [i, dd] = roadNear(...p); if (dd >= FR) return p; const ux = (p[0] - X[i]) / (dd || 1), uz = (p[1] - Z[i]) / (dd || 1); return [X[i] + ux * FR, Z[i] + uz * FR]; }); }
    let a = 0, mx = 0, mz = 0; g.forEach((p, i) => { const r = g[(i + 1) % g.length]; a += p[0] * r[1] - r[0] * p[1]; mx += p[0]; mz += p[1]; });
    mx /= g.length; mz /= g.length; if (a > 0) g.reverse(); a = Math.abs(a / 2) / sc / sc;
    const nr = Math.min(roadDist(mx, mz), ...g.map((p) => roadDist(...p)));
    if (nr < (VW ? 9.5 : 12.2) || nr > (C.reach || 620) || !inside(mx, mz, -30) || a < 18) continue;
    const name = t.name || ''; if ((C.skip || []).some((s) => name.includes(s))) continue;
    let k = KIND[t.building] ?? (a > 170 ? 2 : 0), lv = +(t['building:levels'] || 0) || (t.height ? parseFloat(t.height) / 3 : 0);
    if (/아파트|푸르지오|자이|힐스|더샵|e편한/.test(name) && (lv > 4 || !lv)) k = 1;
    if (!lv) lv = k === 1 ? C.apt || 15 : k === 2 ? (a > 250 ? 4 : 3) : k === 3 ? 4 : k === 0 ? 1 + (w.id % 3 === 0) : 1;
    if (k === 0 && lv > 5) k = a > 250 ? 1 : 2;
    if (k === 5 && lv > 2) k = 2;
    if (t.historic || ['temple', 'shrine', 'pagoda'].includes(t.building) || (k !== 1 && k !== 4 && lv <= 2 && (C.hanok || []).some(([x, y, r]) => Math.hypot(...xz([x, y]).map((v, i) => v - [mx, mz][i])) < r * sc))) k = t.historic || t.building === 'temple' ? 7 : 6; // 6 한옥, 7 옛 건물(전각)
    if (name && (k === 1 || k === 3 || PUBN.test(name)) && nr < 160) BN.push([nb, name.slice(0, 14), k, Math.round(lv)]);
    B.push(k, Math.min(45, Math.round(lv)), g.length, ...g.flatMap((p) => [Math.round(p[0] * 5), Math.round(p[1] * 5)])); nb++;
  }
  // ---- 공공데이터: 가게(소상공인 상가정보), 신호등·횡단보도(전국 표준데이터). 위치는 그대로, 가게는 들어 있는 건물에 붙임 ----
  const G = new Map(), put = (x, z, r) => { for (let i = Math.floor((x - r) / 4); i <= (x + r) / 4; i++) for (let j = Math.floor((z - r) / 4); j <= (z + r) / 4; j++) G.set(i * 10007 + j, 1); }, hit = (x, z) => G.has(Math.floor(x / 4) * 10007 + Math.floor(z / 4));
  for (const t of streets) for (let i = 1; i < t.p.length; i++) for (let k = 0; k <= 3; k++) put(lerp(t.p[i - 1][0], t.p[i][0], k / 3), lerp(t.p[i - 1][1], t.p[i][1], k / 3), t.w / 2);
  const polys = () => { const o = []; for (let i = 0; i < B.length; i += 3 + B[i + 2] * 2) { const g = []; for (let k = 0; k < B[i + 2]; k++) g.push([B[i + 3 + k * 2] / 5, B[i + 4 + k * 2] / 5]); o.push(g); } return o; };
  const mark = (g) => { g.forEach((p, k) => { const e = g[(k + 1) % g.length], L = Math.hypot(e[0] - p[0], e[1] - p[1]); for (let d = 0; d <= L; d += 3) put(lerp(p[0], e[0], d / (L || 1)), lerp(p[1], e[1], d / (L || 1)), 1); }); put(g.reduce((a, p) => a + p[0], 0) / g.length, g.reduce((a, p) => a + p[1], 0) / g.length, 5); };
  for (const g of polys()) mark(g);
  const pub = C.city && readPub(RAW, C.city), SH = [], NAMES = [], SIG = [], CW = [];
  let made = 0, shopB = 0;
  if (pub) {
    const lines = [{ p: X.map((x, i) => [x, Z[i]]) }, ...streets];
    const facing = (x, z) => { let b = null, bd = 1e9; for (const l of lines) for (let i = 1; i < l.p.length; i++) { const a = l.p[i - 1], c = l.p[i]; if (Math.abs(a[0] - x) > 90 && Math.abs(c[0] - x) > 90) continue; const dx = c[0] - a[0], dz = c[1] - a[1], L2 = dx * dx + dz * dz || 1, t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1), e = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); if (e < bd) { bd = e; const L = Math.sqrt(L2); b = [dx / L, dz / L, a[0] + dx * t, a[1] + dz * t]; } } return b; };
    const inPoly = (g, x, z) => { let c = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) if (g[i][1] > z !== g[j][1] > z && x < ((g[j][0] - g[i][0]) * (z - g[i][1])) / (g[j][1] - g[i][1]) + g[i][0]) c = !c; return c; };
    const edge = (g, x, z) => { let m = 1e9; g.forEach((p, k) => { const e = g[(k + 1) % g.length], dx = e[0] - p[0], dz = e[1] - p[1], t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); m = Math.min(m, Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z)); }); return m; };
    // 가게: 길에서 45m 안. 들어 있는 건물이 자료에 없으면 그 자리에 작은 상가를 세움
    const S0 = pub.shops.map((s) => ({ ...s, q: xz([s.lon, s.lat]) })).filter((s) => inside(...s.q, -20) && roadDist(...s.q) < 45 * Math.max(sc, 0.8));
    let P = polys(); const own = new Map();
    for (const s of S0) {
      let b = -1, bd = 7;
      P.forEach((g, k) => { if (Math.abs(g[0][0] - s.q[0]) > 120 || Math.abs(g[0][1] - s.q[1]) > 120) return; const e = inPoly(g, ...s.q) ? 0 : edge(g, ...s.q); if (e < bd) (bd = e), (b = k); });
      if (b < 0) {
        const f = facing(...s.q); if (!f) continue;
        const [ux, uz, fx, fz] = f, w = 9, dp = 11; let nx = s.q[0] - fx, nz = s.q[1] - fz; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
        let cx = s.q[0], cz = s.q[1]; const need = (roadDist(cx, cz) < 30 ? 13.2 : 4.5) + dp / 2; if (nl < need) { cx = fx + nx * need; cz = fz + nz * need; }
        const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx + (ux * u * w) / 2 + (nx * v * dp) / 2, cz + (uz * u * w) / 2 + (nz * v * dp) / 2]);
        let bad = q.some((p) => roadDist(...p) < 12.4 || sdAt(...p) < 3 || !inside(...p, -30));
        for (let u = 0.15; u < 1 && !bad; u += 0.2) for (let v = 0.2; v < 1; v += 0.25) if (hit(q[0][0] + (q[1][0] - q[0][0]) * u + (q[3][0] - q[0][0]) * v, q[0][1] + (q[1][1] - q[0][1]) * u + (q[3][1] - q[0][1]) * v)) { bad = true; break; }
        if (bad) continue;
        let ar = 0; q.forEach((p, k) => { const e = q[(k + 1) % 4]; ar += p[0] * e[1] - e[0] * p[1]; }); if (ar > 0) q.reverse();
        B.push(2, clamp(Math.max(2, s.f), 2, 5), 4, ...q.flatMap((p) => [Math.round(p[0] * 5), Math.round(p[1] * 5)])); mark(q); P.push(q); b = P.length - 1; shopB++;
      }
      const L = own.get(b) || own.set(b, []).get(b); if (L.some((o) => o.n === s.n)) continue; L.push(s);
    }
    // 학교·시청·아파트처럼 이름 있는 건물은 이름판(종류 10). 아파트는 꼭대기, 나머지는 3층 높이까지
    for (const [b, n, k, lv] of BN) { let i = NAMES.indexOf(n); if (i < 0) i = NAMES.push(n) - 1; SH.push(b, clamp(k === 1 ? lv : Math.min(lv, 3), 1, 29), i, 10); }
    for (const [b, L] of own) for (const s of L.slice(0, 14)) { let k = NAMES.indexOf(s.n); if (k < 0) k = NAMES.push(s.n) - 1; SH.push(b, s.f, k, s.c); }
    // 신호등과 횡단보도: 길 가운데에서 24m 안
    for (const r of pub.lights) { const q = xz([r.lon, r.lat]); if (roadDist(...q) < 24 * Math.max(sc, 0.8)) SIG.push(Math.round(q[0] * 5), Math.round(q[1] * 5), r.t, r.n); }
    // 표준데이터에 빠진 교차로는 OSM 신호 교차로 점으로 채움 (차량 신호등 하나)
    const LQ = pub.lights.map((r) => xz([r.lon, r.lat]));
    for (const o of d.N || []) if (o.t.highway === 'traffic_signals') { const q = xz(o.g); if (roadDist(...q) < 20 * Math.max(sc, 0.8) && LQ.every((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 40)) { SIG.push(Math.round(q[0] * 5), Math.round(q[1] * 5), 1, 3); LQ.push(q); } }
    for (const r of pub.cross.length ? pub.cross : (d.N || []).filter((o) => o.t.highway === 'crossing').map((o) => ({ lon: o.g[0], lat: o.g[1] }))) { const q = xz([r.lon, r.lat]); if (roadDist(...q) < 16 * Math.max(sc, 0.8)) CW.push(Math.round(q[0] * 5), Math.round(q[1] * 5)); }
  }
  // 건물 자료가 비어 있는 곳은 골목을 따라 집과 가게를 채움 (자리는 어림한 것)
  if (C.fill && !VW) {
    for (const o of C.places || []) if (o.r) put(...xz(o.at), o.r * sc);
    for (const o of C.clear || []) put(...xz(o), o[2] * sc);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, zones = C.fill.map((z) => ({ ...z, c: xz(z.at), r: z.r * sc }));
    const lines = [...streets.map((t) => ({ p: t.p, off: t.w / 2 + 2.5 })), { p: X.map((x, i) => [x, Z[i]]), off: 13, K: T }];
    for (const l of lines) for (const sg of [-1, 1]) {
      let next = 4, s = 0;
      for (let i = 1; i < l.p.length; i++) {
        const [a, b] = [l.p[i - 1], l.p[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); s += d; if (s < next || !d || l.K?.[i]) continue;
        const zn = zones.find((q) => Math.hypot(q.c[0] - a[0], q.c[1] - a[1]) < q.r); if (!zn || rnd() > zn.p) { next = s + 8; continue; }
        const house = zn.house || hAt(...a) > 15 || rnd() < 0.3, w = house ? 8 + rnd() * 4 : 9 + rnd() * 8, dp = house ? 7 + rnd() * 3 : 9 + rnd() * 5, ux = (b[0] - a[0]) / d, uz = (b[1] - a[1]) / d, nx = -uz * sg, nz = ux * sg, o = l.off + dp / 2, cx0 = b[0] + nx * o, cz0 = b[1] + nz * o;
        next = s + w + 1 + rnd() * 2.5;
        const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx0 + (ux * u * w) / 2 + (nx * v * dp) / 2, cz0 + (uz * u * w) / 2 + (nz * v * dp) / 2]);
        let bad = roadDist(cx0, cz0) < 12.6 + dp / 2 || roadDist(cx0, cz0) > 460 || !inside(cx0, cz0, -30) || q.some((p) => sdAt(...p) < 5 || roadDist(...p) < 12.2) || Math.max(...q.map((p) => hAt(...p))) - Math.min(...q.map((p) => hAt(...p))) > 4.5 || (zn.top && hAt(cx0, cz0) > zn.top);
        for (let u = 0.15; u < 1 && !bad; u += 0.175) for (let v = 0.2; v < 1; v += 0.2) if (hit(q[0][0] + (q[1][0] - q[0][0]) * u + (q[3][0] - q[0][0]) * v, q[0][1] + (q[1][1] - q[0][1]) * u + (q[3][1] - q[0][1]) * v)) { bad = true; break; }
        if (bad) continue;
        let ar = 0; q.forEach((p, k) => { const e = q[(k + 1) % 4]; ar += p[0] * e[1] - e[0] * p[1]; }); if (ar > 0) q.reverse();
        B.push(house ? 0 : 2, house ? 1 + (rnd() < 0.4) : 2 + Math.floor(rnd() * 3.6), 4, ...q.flatMap((p) => [Math.round(p[0] * 5), Math.round(p[1] * 5)])); made++;
        put(cx0, cz0, Math.min(w, dp) / 2 - 1); for (const p of q) put(lerp(cx0, p[0], 0.7), lerp(cz0, p[1], 0.7), 1);
      }
    }
  }
  // 고분: OSM 무덤 윤곽의 넓이로 반지름, 높이는 반지름의 절반쯤 (봉황대 22m, 천마총 12.7m)
  const tombs = [];
  for (const w of d.W) if (w.t.historic === 'tomb' && w.g.length > 3) {
    const g = w.g.map(xz); let a = 0, mx = 0, mz = 0; g.forEach((p, i) => { const r = g[(i + 1) % g.length]; a += p[0] * r[1] - r[0] * p[1]; mx += p[0] / g.length; mz += p[1] / g.length; });
    const r = Math.sqrt(Math.abs(a / 2) / Math.PI); if (r < 4 || r > 70 || !inside(mx, mz, -10) || roadDist(mx, mz) < r + 9) continue;
    tombs.push(Math.round(mx), Math.round(mz), Math.round(r * 10) / 10, Math.round(Math.min(23 * sc, r * 0.5) * 10) / 10);
  }
  // 돌담: 길에서 80m 안
  const walls = [];
  for (const w of d.W) if (C.inland && w.t.barrier === 'wall' && w.g.length > 1) { const g = thin(w.g.map(xz), 0.4).filter((p) => inside(...p, -10)); if (g.length > 1 && g.some((p) => roadDist(...p) < 80) && g.every((p) => roadDist(...p) > 8.5)) walls.push(g.flatMap((p) => p.map((v) => Math.round(v * 5)))); }
  const rivers = [];
  for (const r of C.rivers || []) for (const w of d.W) if (w.t.waterway && w.t.name === r.name) { const g = w.g.map(xz).filter((p) => inside(...p, -8) && roadDist(...p) < 900); if (g.length > 1) rivers.push({ w: r.w, p: thin(g, 0.6).flatMap((p) => p.map(Math.round)) }); }

  const places = (C.places || []).map((p) => { const [x, z] = xz(p.at); return { id: p.id, name: p.name, x: Math.round(x), z: Math.round(z), r: p.r || 0, era: p.era || '', info: p.info }; });
  const spots = Object.fromEntries(Object.entries(C.spots || {}).map(([k, v]) => [k, v.map((p) => xz(p).map(Math.round))])), file = new URL(`${id}.json`, OUT);
  fs.writeFileSync(file, JSON.stringify({
    id, cell, x0, z0, x1, z1, open: !closed, s0: closed ? 0 : 45, fin: closed ? n : n - Math.round((C.run || 320) / 2), scale: sc, rot: C.rot || 0,
    h: { st: HS, w: hw, h: hd, d: pack(Array.from(H, (v) => v * 10)) }, sd: { st: CS, w: cw, h: cd, d: pack(sd) }, far: { st: FS, n: fn, x: fx, z: fz, d: pack(F) },
    path: { n, x: pack(X.map((v) => v * 6)), z: pack(Z.map((v) => v * 6)), y: pack(Y.map((v) => v * 50)), k: Buffer.from(T).toString('base64'), ...(C.osmLanes ? { l: Buffer.from(LN).toString('base64') } : {}) },
    streets: plain(ST), bld: plain(B), spans, rivers, places, spots,
    ...(C.inland ? { lu: plain(rle), inland: true, base: C.base, wood: C.wood ?? 30, lakes: lakes.map((l) => ({ y: l.y, name: l.name, p: plain(l.g.flatMap((p) => p.map((v) => Math.round(v * 2)))) })), tombs, walls: walls.map((g) => plain(g)) } : {}),
    ...(pub ? { shops: { names: NAMES, d: plain(SH) }, sig: plain(SIG), cw: plain(CW) } : {}),
  }));
  if (pub) console.log(`   가게 ${SH.length / 4}곳(이름 ${NAMES.length}), 가게 때문에 세운 건물 ${shopB}, 신호등 ${SIG.length / 4}, 횡단보도 ${CW.length / 2}`);

  let L = 0, ms = 0, mr = 1e9, wet = 0; const runs = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n; L += Math.hypot(X[j] - X[i], Z[j] - Z[i]); ms = Math.max(ms, Math.abs(Y[j] - Y[i]) / 2); }
  for (let i = 4; i < n - 4; i++) { const a = Math.atan2(X[i] - X[i - 4], Z[i] - Z[i - 4]), b = Math.atan2(X[i + 4] - X[i], Z[i + 4] - Z[i]); mr = Math.min(mr, 8 / Math.max(1e-6, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))))); }
  for (let i = 0; i < n; i++) { if (!T[i] && sdAt(X[i], Z[i]) < 8) wet++; if (T[i] && (!i || T[i - 1] !== T[i])) { let e = i; while (e < n && T[e] === T[i]) e++; runs.push(`${T[i] === 1 ? '다리' : '굴'} ${i * 2}~${e * 2}m`); } }
  console.log(`${id} ${(L / 1000).toFixed(2)}km, 세계 ${x1 - x0}×${z1 - z0}m (${(((x1 - x0) * (z1 - z0)) / cell / cell / 1e6).toFixed(2)}M칸), 최소 반지름 ${mr.toFixed(0)}, 경사 ${(ms * 100).toFixed(1)}%, 높이 ${Math.min(...Y).toFixed(0)}~${Math.max(...Y).toFixed(0)}, 건물 ${nb}+${made}, 골목 ${ok.length}, 이웃 다리 ${spans.map((s) => s.name || '?')}, 바닷가 ${wet * 2}m, ${(fs.statSync(file).size / 1024).toFixed(0)}KB (압축 ${(zlib.gzipSync(fs.readFileSync(file)).length / 1024).toFixed(0)}KB)\n   ${runs.join(', ')}`);
}

if (!process.env.GPLIB) for (const [id, C] of Object.entries(MAPS)) if (!ONLY.length || ONLY.includes(id)) await make(id, C);
