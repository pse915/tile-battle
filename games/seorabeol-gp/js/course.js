// 세계 만들기의 바탕: 길 계산, 지형에 길 내기, 난간. 지도마다 다른 값은 maps/ 안에 있음
// three.js 없이 순수 계산만 해서 node로도 검사할 수 있음. 좌표: x = 동쪽(m), z = 남쪽(m), y = 높이

export const ROAD_W = 6.5; // 길 절반 너비
export const STEP = 2; // 길 표본 간격

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const ss = (a, b, v) => ((v = clamp((v - a) / (b - a))), v * v * (3 - 2 * v));
const lerp = (a, b, t) => a + (b - a) * t;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
export function fbm(x, y, o = 4) {
  let a = 0.5, s = 0;
  for (; o--; a *= 0.5) (s += a * noise(x, y)), (x = x * 2.03 + 17.1), (y = y * 2.03 + 9.7);
  return s;
}

// 구심 매개변수 캣멀롬 — 이웃한 네 점이 같으면 코스가 달라도 똑같은 길이 나옴
function spline(pts) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    const t = [0];
    for (let k = 1; k < 4; k++) t[k] = t[k - 1] + Math.sqrt(Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
    for (let q = 0; q < 60; q++) {
      const u = lerp(t[1], t[2], q / 60), r = [];
      for (let c = 0; c < 3; c++) {
        const L = (a, b, ta, tb) => a + ((b - a) * (u - ta)) / (tb - ta);
        const a1 = L(p[0][c], p[1][c], t[0], t[1]), a2 = L(p[1][c], p[2][c], t[1], t[2]), a3 = L(p[2][c], p[3][c], t[2], t[3]);
        r.push(L(L(a1, a2, t[0], t[2]), L(a2, a3, t[1], t[3]), t[1], t[2]));
      }
      out.push(r);
    }
  }
  return out;
}

/** 닫힌 길 하나를 2m 간격 표본으로. 법선 (nx,nz)은 진행 방향의 오른쪽 */
export function buildPath(pts, start) {
  let raw = spline(pts);
  if (start) {
    let b = 0, bd = 1e9;
    raw.forEach((p, i) => { const d = Math.hypot(p[0] - start[0], p[1] - start[1]); if (d < bd) (bd = d), (b = i); });
    raw = [...raw.slice(b), ...raw.slice(0, b)];
  }
  const cum = [0];
  for (let i = 1; i <= raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i % raw.length][0] - raw[i - 1][0], raw[i % raw.length][1] - raw[i - 1][1]));
  const total = cum.at(-1), n = Math.round(total / STEP), ds = total / n;
  const P = { n, ds, length: total, open: false, s0: 0, lapN: n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n), nx: new Float32Array(n), nz: new Float32Array(n), k: new Float32Array(n), slope: new Float32Array(n) };
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * ds;
    while (cum[j + 1] < s) j++;
    const a = raw[j % raw.length], b = raw[(j + 1) % raw.length], t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    P.x[i] = lerp(a[0], b[0], t); P.z[i] = lerp(a[1], b[1], t); P.y[i] = lerp(a[2], b[2], t);
  }
  finishPath(P);
  return P;
}
/** 표본 배열로 이미 만들어진 길. open: 출발과 도착이 다른 길 (s0 출발선, fin 도착선 표본) */
export function rawPath(x, y, z, kind, { open = false, s0 = 0, fin = x.length } = {}) {
  const n = x.length, f = () => new Float32Array(n);
  // 저장할 때 10cm로 반올림한 흔들림을 펴서 차선이 구불거리지 않게 함
  const even = (a) => { for (let t = 0; t < 4; t++) { const b = Float32Array.from(a); for (let i = open ? 1 : 0; i < (open ? n - 1 : n); i++) b[i] = (a[(i + n - 1) % n] + a[i] * 2 + a[(i + 1) % n]) / 4; a = b; } return a; };
  x = even(x); y = even(y); z = even(z);
  let len = 0; for (let i = open ? 1 : 0; i < n; i++) { const a = (i + n - 1) % n; len += Math.hypot(x[i] - x[a], z[i] - z[a]); }
  return finishPath({ n, ds: len / (open ? n - 1 : n), length: open ? (len * (fin - s0)) / (n - 1) : len, open, s0: open ? s0 : 0, lapN: open ? fin - s0 : n, kind, x, y, z, tx: f(), tz: f(), nx: f(), nz: f(), k: f(), slope: f() });
}
function finishPath(P) {
  const { n, ds, open } = P, at = (P.at = open ? (i) => (i < 0 ? 0 : i >= n ? n - 1 : i) : (i) => ((i % n) + n) % n);
  const h = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = at(i - 1), b = at(i + 1), k = open && (i === 0 || i === n - 1) ? 1 : 2;
    const dx = P.x[b] - P.x[a], dz = P.z[b] - P.z[a], l = Math.hypot(dx, dz) || 1;
    P.tx[i] = dx / l; P.tz[i] = dz / l; P.nx[i] = -P.tz[i]; P.nz[i] = P.tx[i];
    P.slope[i] = (P.y[b] - P.y[a]) / (k * ds);
    h[i] = Math.atan2(P.tx[i], P.tz[i]);
  }
  // 곡률: 양수 = 오른쪽으로 굽음
  for (let i = 0; i < n; i++) {
    let d = h[at(i + 4)] - h[at(i - 4)];
    d = Math.atan2(Math.sin(d), Math.cos(d));
    P.k[i] = -d / (8 * ds);
  }
  return P;
}

/** 곡률을 줄이는 주행 라인(오른쪽 + 오프셋)과 그 라인의 안전 속도 */
export function racingLine(P, { lim = 4.1, grip = 11, accel = 7, brake = 10, vmax = 88 } = {}) {
  const { n, open, at } = P, off = new Float32Array(n);
  // 길 폭 안에서 고무줄을 당기듯 반복해서 펴 줌. 큰 간격부터 좁혀야 빨리 수렴함
  for (const g0 of [48, 32, 20, 12, 6, 3, 1])
    for (let it = 0; it < 70; it++)
      for (let i = 0; i < n; i++) {
        const g = open ? Math.min(g0, i, n - 1 - i) : g0; if (!g) continue;
        const a = at(i - g), b = at(i + g);
        const mx = (P.x[a] + P.nx[a] * off[a] + P.x[b] + P.nx[b] * off[b]) / 2 - P.x[i];
        const mz = (P.z[a] + P.nz[a] * off[a] + P.z[b] + P.nz[b] * off[b]) / 2 - P.z[i];
        off[i] += (clamp(mx * P.nx[i] + mz * P.nz[i], -lim, lim) - off[i]) * 0.5;
      }
  const f = () => new Float32Array(n), L = { ...P, x: f(), z: f(), tx: f(), tz: f(), nx: f(), nz: f(), k: f(), slope: f() };
  for (let i = 0; i < n; i++) (L.x[i] = P.x[i] + P.nx[i] * off[i]), (L.z[i] = P.z[i] + P.nz[i] * off[i]);
  finishPath(L);
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.abs(L.k[i]);
    v[i] = Math.min(vmax, Math.sqrt(grip / Math.max(k - 0.00055 * grip * 0.1, 1e-5)));
  }
  if (open) for (let i = n - 14; i < n; i++) v[i] = 0.5; // 길 끝에서는 멈춤
  for (let r = 0; r < 2; r++) for (let i = n - 1 - (open ? 1 : 0); i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[at(i + 1)] ** 2 + 2 * brake * P.ds));
  const cap = v.slice(); // 가속 한계를 빼고 "여기서 이 속도 아래여야 함" — 추천 라인 색에 씀
  for (let r = 0; r < 2; r++) for (let i = open ? 1 : 0; i < n; i++) { const p = at(i - 1); v[i] = Math.min(v[i], Math.sqrt(v[p] ** 2 + 2 * accel * (1 - (v[p] / 95) ** 2) * P.ds)); }
  return { off, v, cap, k: L.k };
}

/** 길 리본: 첫 코스 전체 + 다른 코스에서 첫 코스와 겹치지 않는 구간 */
export function shareRoads(paths) {
  const roads = [{ path: paths[0], from: 0, to: paths[0].open ? paths[0].n - 1 : paths[0].n, closed: !paths[0].open }];
  for (const p of paths.slice(1)) {
    const far = new Uint8Array(p.n);
    for (let i = 0; i < p.n; i++) {
      let m = 1e9;
      for (let j = 0; j < paths[0].n; j++) { const d = (p.x[i] - paths[0].x[j]) ** 2 + (p.z[i] - paths[0].z[j]) ** 2; if (d < m) m = d; }
      far[i] = m > 1.3 ** 2 ? 1 : 0;
    }
    let a = 0;
    while (far[a]) a++;
    for (let k = 0; k < p.n; k++) {
      const i = (a + k) % p.n;
      if (!far[i]) continue;
      let l = 0;
      while (far[(i + l) % p.n]) l++;
      if (l > 20) roads.push({ path: p, from: i, to: i + l, closed: false });
      k += l;
    }
  }
  return roads;
}

/** 코스·지형·난간을 모두 만들어 돌려줌. onStep(0~1)은 진행 표시용 */
export async function buildWorld(map, ids, onStep = () => {}) {
  const { paths, roads } = map.layout(ids), B = map.bounds, { x0, z0, x1, z1, cell } = B;
  const W = (x1 - x0) / cell + 1, D = (z1 - z0) / cell + 1;
  const H = new Float32Array(W * D), RD = new Float32Array(W * D).fill(999), RY = new Float32Array(W * D), NEAR = new Int32Array(W * D).fill(-1);
  const world = { map, bounds: B, places: map.places, paths, roads, H, RD, NEAR, W, D };
  onStep(0.05);
  roads.forEach((r, ri) => {
    const R = Math.ceil(88 / cell), K = Math.ceil(24 / cell);
    for (let s = r.from; s <= (r.closed ? r.to - 1 : r.to); s++) {
      const i = s % r.path.n, px = r.path.x[i], pz = r.path.z[i], ci = Math.round((px - x0) / cell), cj = Math.round((pz - z0) / cell);
      // 길 근처는 촘촘히, 먼 곳은 네 표본마다 한 번만
      const rad = s % 4 ? K : R;
      for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
        const a = ci + di, b = cj + dj;
        if (a < 0 || b < 0 || a >= W || b >= D) continue;
        const d = Math.hypot(x0 + a * cell - px, z0 + b * cell - pz), q = b * W + a;
        if (d < RD[q]) (RD[q] = d), (RY[q] = r.path.y[i]), (NEAR[q] = ri * 65536 + i);
      }
    }
  });
  onStep(0.15);
  const quay = map.quay ? 5 : 16;
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < W; i++) {
      const x = x0 + i * cell, z = z0 + j * cell, q = j * W + i, rd = RD[q];
      let h = map.natural(x, z, rd);
      const kind = NEAR[q] < 0 ? 0 : roads[NEAR[q] >> 16].path.kind?.[NEAR[q] & 65535] || 0;
      if (kind === 1) { if (rd < 13) h = Math.min(h, RY[q] - 1.4); } // 다리 밑
      else if (kind === 2) { if (rd < 30) h = Math.max(h, lerp(RY[q] + 10, h, ss(13, 30, rd))); } // 굴 위는 늘 흙으로 덮음
      else {
        const diff = Math.abs(h - RY[q]), reach = clamp((map.quay ? 6 : 14) + diff * 2, quay, 72), bank = map.bank(x, z, rd);
        if (bank && rd < 12 + reach) h = lerp(h, lerp(RY[q] - 0.35, h, ss(ROAD_W + 3.5, ROAD_W + 4 + reach, rd)), bank);
      }
      H[q] = map.after ? map.after(x, z, h) : h;
    }
    if (j % 80 === 0) (onStep(0.15 + (0.45 * j) / D), await new Promise((r) => setTimeout(r)));
  }
  roads.forEach((r, i) => (r.lift = 0.018 * i)); // 겹치는 길이 깜빡이지 않게 조금씩 띄움
  world.heightAt = (x, z) => {
    const u = clamp((x - x0) / cell, 0, W - 1.001), v = clamp((z - z0) / cell, 0, D - 1.001), i = u | 0, j = v | 0, q = j * W + i;
    return lerp(lerp(H[q], H[q + 1], u - i), lerp(H[q + W], H[q + W + 1], u - i), v - j);
  };
  world.roadDist = (x, z) => {
    const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
    return i < 0 || j < 0 || i >= W || j >= D ? 999 : RD[j * W + i];
  };
  world.near = (x, z, out = {}) => nearRoad(world, x, z, out);
  world.ground = (x, z, n = world.near(x, z, TMP)) => {
    const t = world.heightAt(x, z);
    if (!n.road) return t;
    const c = n.lat / 6.5, top = n.y + n.road.lift + (c * c < 1 ? 0.05 * (1 - c * c) : 0); // 그려진 노면(가운데가 5cm 볼록)과 같은 높이
    if (n.kind) return Math.abs(n.lat) < 10 ? top : t; // 다리와 굴은 가장자리까지 평평함
    return lerp(top, t, ss(ROAD_W + 0.8, ROAD_W + 4.5, Math.abs(n.lat)));
  };
  world.shore = map.shore; world.waterAt = map.waterAt;
  // 굴 어귀 (tx, tz는 굴 안쪽 방향)와 굴 위 땅
  world.portals = [];
  for (const r of roads) if (r.path.kind) { const p = r.path, k = p.kind; for (let i = 1; i < p.n; i++) if ((k[i] === 2) !== (k[i - 1] === 2)) { const s = k[i] === 2 ? 1 : -1; world.portals.push({ i: s > 0 ? i : i - 1, s, x: p.x[i], y: p.y[i], z: p.z[i], slope: p.slope[i] * s, tx: p.tx[i] * s, tz: p.tz[i] * s }); } }
  world.covered = (q) => NEAR[q] >= 0 && roads[NEAR[q] >> 16].path.kind?.[NEAR[q] & 65535] === 2;
  map.ready?.(world);
  buildRails(world);
  onStep(0.62);
  return world;
}
const TMP = {};

/** 가장 가까운 길: 표본 번호, 옆으로 벗어난 거리(오른쪽 +), 길 높이, 종류(0 땅, 1 다리, 2 굴) */
function nearRoad(w, x, z, out) {
  const { x0, z0, cell } = w.bounds, i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
  out.road = null; out.kind = 0;
  if (i < 0 || j < 0 || i >= w.W || j >= w.D) return out;
  const c = w.NEAR[j * w.W + i];
  if (c < 0 || w.RD[j * w.W + i] > 26) return out;
  const r = w.roads[c >> 16], p = r.path;
  let b = c & 65535, bd = 1e9;
  for (let d = -5; d <= 5; d++) {
    const q = p.at((c & 65535) + d), e = (p.x[q] - x) ** 2 + (p.z[q] - z) ** 2;
    if (e < bd) (bd = e), (b = q);
  }
  const along = (x - p.x[b]) * p.tx[b] + (z - p.z[b]) * p.tz[b];
  out.road = r; out.ri = c >> 16; out.i = b; out.along = along; if (p.kind) out.kind = p.kind[b];
  out.lat = (x - p.x[b]) * p.nx[b] + (z - p.z[b]) * p.nz[b];
  out.y = p.y[b] + p.slope[b] * along;
  return out;
}

export const RAIL_AT = ROAD_W + 1.5;
/** 난간: 표본마다 좌/우 종류. 0 없음, 1 가드레일, 2 돌 난간, 3 보이지 않는 벽(기둥·굴), 4 다리 난간, 5 보행자 울타리, 6 물통 방호벽 */
function buildRails(w) {
  for (const r of w.roads) {
    const p = r.path;
    r.rail = [new Uint8Array(p.n), new Uint8Array(p.n)];
    for (let s = r.from; s < r.to; s++) {
      const i = s % p.n;
      for (const side of [0, 1]) {
        const sg = side ? 1 : -1, at = (d) => [p.x[i] + p.nx[i] * sg * d, p.z[i] + p.nz[i] * sg * d], [bx, bz] = at(RAIL_AT);
        let t = w.map.rail(p, i, at, w);
        if (t) for (const o of w.roads) {
          if (o === r) continue;
          for (let k = o.from; k < o.to; k += 2) { const q = k % o.path.n; if (Math.hypot(o.path.x[q] - bx, o.path.z[q] - bz) < ROAD_W + 5) { t = 0; break; } }
        }
        r.rail[side][i] = t;
      }
    }
    // 토막 난 난간은 지움
    for (const a of r.rail) for (let i = 0, run = 0; i <= p.n; i++) {
      if (i < p.n && a[i]) run++;
      else { if (run && run < 8) for (let k = i - run; k < i; k++) a[k] = 0; run = 0; }
    }
  }
}
