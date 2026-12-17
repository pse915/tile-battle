// 세계 설계도: 코스·지형 높이·유적 자리. three.js 없이 순수 계산만 해서 node로도 검사할 수 있음
// 좌표: x = 동쪽(m), z = 남쪽(m), y = 높이. 유적은 실제 방향대로 놓고 사이 거리만 줄였음
import { LAKE } from './lake.js';
export { LAKE };

export const ROAD_W = 6.5; // 길 절반 너비
export const STEP = 2; // 길 표본 간격
export const LAKE_Y = 48;
export const POND_Y = 38.6;
export const RIVER_Y = 36.5;
export const WORLD = { x0: -2560, z0: -1536, x1: 2560, z1: 1792, cell: 4 };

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

// ---- 길 제어점 [x, z, 높이] ----
const M = [
  [-1600, 30, 41], [-1400, 32, 41], [-1180, 28, 41], [-1000, 10, 41], [-820, -40, 42], [-640, -110, 43],
  [-430, -165, 46], [-230, -240, 50], [-75, -345, 52], [-10, -470, 52], [5, -600, 52], [55, -725, 52],
  [190, -800, 52], [350, -730, 52.5], [480, -610, 53], [590, -480, 53], [670, -365, 53], [695, -245, 53], [735, -120, 54],
  [850, 10, 57], [1020, 70, 66], [1190, 10, 80], [1330, -110, 95], [1490, -120, 108], [1580, 10, 120], [1500, 130, 132],
  [1420, 250, 143], [1530, 360, 150], [1690, 340, 143], [1810, 440, 130], [1780, 590, 112], [1650, 660, 98], [1560, 760, 84],
  [1400, 830, 72], [1180, 800, 62], [960, 690, 55], [720, 620, 50], [460, 650, 48], [200, 730, 46], [-80, 720, 45],
  [-340, 620, 44], [-560, 570, 43], [-800, 600, 42], [-1040, 660, 42], [-1210, 635, 42], [-1288, 535, 43],
  [-1290, 430, 44], [-1290, 340, 44], [-1298, 240, 42.6], [-1375, 168, 42], [-1500, 152, 41.5], [-1640, 146, 41], [-1728, 86, 41], [-1700, 38, 41],
];
const A = [[-505, -75, 44.5], [-425, 60, 44.5], [-425, 220, 44.5], [-470, 380, 44], [-560, 500, 43.5], [-680, 570, 42.6]];
const B = [[690, 5, 54], [545, 45, 53], [385, 45, 52], [262, -45, 52], [222, -190, 52], [150, -330, 52], [55, -395, 52], [3, -490, 52]];

export const COURSES = [
  { id: 'grand', name: '서라벌 대순환', desc: '첨성대에서 보문호, 토함산, 불국사를 지나 월정교까지', laps: 1, pts: M, startAt: [-1500, 30] },
  { id: 'old', name: '천년고도', desc: '대릉원과 동궁과 월지, 월정교를 도는 시내 코스', laps: 3, pts: [...M.slice(0, 6), ...A, ...M.slice(42)], startAt: [-1500, 30] },
  { id: 'lake', name: '보문호 한 바퀴', desc: '벚꽃길이 이어지는 빠른 호숫가 코스', laps: 3, pts: [...B, ...M.slice(10, 19)], startAt: [440, 50] },
];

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
  const P = { n, ds, length: total, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n), nx: new Float32Array(n), nz: new Float32Array(n), k: new Float32Array(n), slope: new Float32Array(n) };
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * ds;
    while (cum[j + 1] < s) j++;
    const a = raw[j % raw.length], b = raw[(j + 1) % raw.length], t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    P.x[i] = lerp(a[0], b[0], t); P.z[i] = lerp(a[1], b[1], t); P.y[i] = lerp(a[2], b[2], t);
  }
  finishPath(P);
  return P;
}
function finishPath(P) {
  const { n, ds } = P;
  const h = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    const dx = P.x[b] - P.x[a], dz = P.z[b] - P.z[a], l = Math.hypot(dx, dz) || 1;
    P.tx[i] = dx / l; P.tz[i] = dz / l; P.nx[i] = -P.tz[i]; P.nz[i] = P.tx[i];
    P.slope[i] = (P.y[b] - P.y[a]) / (2 * ds);
    h[i] = Math.atan2(P.tx[i], P.tz[i]);
  }
  // 곡률: 양수 = 오른쪽으로 굽음
  for (let i = 0; i < n; i++) {
    let d = h[(i + 4) % n] - h[(i + n - 4) % n];
    d = Math.atan2(Math.sin(d), Math.cos(d));
    P.k[i] = -d / (8 * ds);
  }
}

/** 곡률을 줄이는 주행 라인(오른쪽 + 오프셋)과 그 라인의 안전 속도 */
export function racingLine(P, { lim = 4.1, grip = 11, accel = 7, brake = 10, vmax = 88 } = {}) {
  const { n } = P, off = new Float32Array(n);
  // 길 폭 안에서 고무줄을 당기듯 반복해서 펴 줌. 큰 간격부터 좁혀야 빨리 수렴함
  for (const g of [48, 32, 20, 12, 6, 3, 1])
    for (let it = 0; it < 70; it++)
      for (let i = 0; i < n; i++) {
        const a = (i + n - g) % n, b = (i + g) % n;
        const mx = (P.x[a] + P.nx[a] * off[a] + P.x[b] + P.nx[b] * off[b]) / 2 - P.x[i];
        const mz = (P.z[a] + P.nz[a] * off[a] + P.z[b] + P.nz[b] * off[b]) / 2 - P.z[i];
        off[i] += (clamp(mx * P.nx[i] + mz * P.nz[i], -lim, lim) - off[i]) * 0.5;
      }
  const L = { ...P, x: new Float32Array(n), z: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n), nx: new Float32Array(n), nz: new Float32Array(n), k: new Float32Array(n), slope: new Float32Array(n) };
  for (let i = 0; i < n; i++) (L.x[i] = P.x[i] + P.nx[i] * off[i]), (L.z[i] = P.z[i] + P.nz[i] * off[i]);
  finishPath(L);
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.abs(L.k[i]);
    v[i] = Math.min(vmax, Math.sqrt(grip / Math.max(k - 0.00055 * grip * 0.1, 1e-5)));
  }
  for (let r = 0; r < 2; r++) for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * brake * P.ds));
  const cap = v.slice(); // 가속 한계를 빼고 "여기서 이 속도 아래여야 함" — 추천 라인 색에 씀
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const p = (i + n - 1) % n; v[i] = Math.min(v[i], Math.sqrt(v[p] ** 2 + 2 * accel * (1 - (v[p] / 95) ** 2) * P.ds)); }
  return { off, v, cap, k: L.k };
}

// ---- 유적과 명소. r: 나무를 비워 둘 반지름 ----
export const PLACES = [
  { id: 'cheomseongdae', name: '첨성대', x: -1250, z: 92, r: 34, era: '신라 선덕여왕 때', info: '하늘의 움직임을 살피던 곳으로 알려진 천문대예요. 높이는 약 9m, 국보로 지정되어 있어요.' },
  { id: 'daereungwon', name: '대릉원', x: -1430, z: -110, r: 150, era: '신라', info: '신라 왕과 귀족의 큰 무덤이 모여 있어요. 천마도가 나온 천마총도 이곳에 있어요.' },
  { id: 'wolji', name: '동궁과 월지', x: -940, z: 100, r: 78, era: '674년 무렵', info: '신라 왕자가 지내던 별궁과 연못이에요. 밤에 물에 비친 누각이 아름답기로 이름났어요.' },
  { id: 'bunhwangsa', name: '분황사 모전석탑', x: -655, z: -172, r: 34, era: '634년', info: '돌을 벽돌처럼 다듬어 쌓은 탑이에요. 지금은 3층만 남아 있어요.' },
  { id: 'bomun', name: '보문호', x: 30, z: -560, r: 0, era: '', info: '호수를 따라 벚나무 길이 이어지는 경주의 대표 관광지예요.' },
  { id: 'hwangnyongwon', name: '황룡원 중도타워', x: 820, z: -190, r: 46, era: '현대', info: '사라진 황룡사 9층 목탑을 본떠 지은 현대 건물이에요.' },
  { id: 'tower', name: '경주타워', x: 800, z: 130, r: 48, era: '2007년', info: '유리 건물 한가운데를 황룡사 9층 목탑 모양으로 비워 둔 전망대예요.' },
  { id: 'toham', name: '토함산', x: 1560, z: 395, r: 0, era: '', info: '경주 동쪽의 산이에요. 산자락에 불국사와 석굴암이 있고 해돋이로 이름났어요.' },
  { id: 'bulguksa', name: '불국사', x: 1330, z: 925, r: 88, era: '751년 무렵 다시 지음', info: '다보탑과 석가탑이 있는 절이에요. 석굴암과 함께 유네스코 세계유산이에요.' },
  { id: 'woljeonggyo', name: '월정교', x: -1290, z: 385, r: 20, era: '760년', info: '신라 궁궐 월성과 남쪽을 잇던 다리예요. 2018년에 지금 모습으로 다시 세웠어요. 실제로는 걸어서만 건널 수 있어요.' },
  { id: 'gyochon', name: '교촌 한옥마을', x: -1440, z: 225, r: 0, era: '', info: '향교가 있던 마을이에요. 기와집과 돌담길이 남아 있어요.' },
];

/** 무덤 언덕 [x, z, 반지름, 높이] */
export const TOMBS = [
  [-1540, -95, 46, 21], [-1600, -150, 34, 14], [-1462, -70, 30, 12], [-1395, -120, 38, 17], [-1320, -75, 26, 10], [-1480, -190, 40, 16],
  [-1330, -180, 33, 13], [-1655, -60, 27, 11], [-1245, -110, 24, 9], [-1400, -40, 17, 6], [-1580, -250, 38, 17], [-1660, -230, 25, 9], [-1120, 95, 20, 7], [-1165, 130, 15, 5],
];
/** 한옥 [x, z, 방향, 폭] — 교촌마을·황리단길 느낌의 마을 */
export const HOUSES = (() => {
  const r = rng(77), out = [];
  const rows = [[-1640, 205, 11, 21], [-1640, 240, 12, 22], [-1640, 276, 11, 23], [-1660, 98, 4, 21], [-1430, 112, 4, 24], [-1250, 590, 3, -24], [-200, 560, 5, 26], [560, 720, 5, 27], [-860, 690, 5, 25]];
  for (const [x, z, n, dx] of rows) for (let i = 0; i < n; i++) if (r() > 0.1) out.push([x + i * dx + r() * 4, z + r() * 5, (r() < 0.25 ? Math.PI / 2 : 0) + (r() - 0.5) * 0.12, 9 + r() * 5]);
  return out;
})();
export const RIVER = [[-2560, 470], [-2200, 420], [-1800, 408], [-1500, 385], [-1290, 385], [-1060, 400], [-900, 455], [-840, 520]];

const inLake = (x, z) => {
  let c = false;
  for (let i = 0, j = LAKE.length - 1; i < LAKE.length; j = i++) {
    const [xi, zi] = LAKE[i], [xj, zj] = LAKE[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const polyDist = (P, x, z, closed) => {
  let m = 1e9;
  for (let i = closed ? 0 : 1; i < P.length; i++) {
    const a = P[(i + P.length - 1) % P.length], b = P[i], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz));
    m = Math.min(m, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z));
  }
  return m;
};
/** 호숫가까지 거리(물 안은 음수). 멀면 큰 값 */
export const lakeDist = (x, z) => (x < -60 || x > 760 || z < -850 || z > 90 ? 99 : polyDist(LAKE, x, z, true) * (inLake(x, z) ? -1 : 1));
export const riverDist = (x, z) => (z < 300 || z > 620 || x > -720 ? 99 : polyDist(RIVER, x, z) - 13);
export const pondDist = (x, z) => {
  const a = Math.atan2(z - 100, x + 940), d = Math.hypot((x + 940) / 1.18, z - 100);
  const isle = Math.min(Math.hypot(x + 915, z - 92) - 9, Math.hypot(x + 962, z - 118) - 6);
  return Math.max(d - 44 - 5 * Math.sin(a * 3 + 1) - 3 * Math.sin(a * 7), -isle);
};

/** 길을 내기 전 자연 지형 */
export function baseHeight(x, z) {
  let h = 40.4 + 11 * ss(-520, -60, x) + (noise(x / 90, z / 90) - 0.5) * 2.2 * ss(0, 1, 1);
  const rim = Math.max(ss(1000, 1750, z), ss(-950, -1600, z), ss(-1980, -2700, x) * 0.8, ss(1950, 2600, x));
  const toham = Math.exp(-(((x - 1640) / 520) ** 2 + ((z - 260) / 470) ** 2));
  const hill = Math.exp(-(((x - 350) / 300) ** 2 + ((z - 330) / 150) ** 2)) * 46 + Math.exp(-(((x + 700) / 260) ** 2 + ((z - 320) / 90) ** 2)) * 22;
  const m = rim + toham * 0.55;
  if (m > 0.001) {
    const r = 1 - Math.abs(fbm(x / 620 + 3, z / 620, 4) * 2.1 - 1);
    h += rim * (70 + 330 * r * r) + toham * (118 + 70 * fbm(x / 210, z / 210, 4));
    h += Math.min(1, m) * (fbm(x / 70, z / 70, 3) - 0.45) * 22;
  }
  return h + hill * (0.7 + 0.5 * noise(x / 60, z / 60));
}

/** 코스·지형·난간을 모두 만들어 돌려줌. onStep(0~1)은 진행 표시용 */
export async function buildWorld(onStep = () => {}) {
  const paths = COURSES.map((c) => buildPath(c.pts, c.startAt));
  // 길 리본: 대순환 전체 + 다른 코스에서 대순환과 겹치지 않는 구간
  const roads = [{ path: paths[0], from: 0, to: paths[0].n, closed: true }];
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
  const { x0, z0, x1, z1, cell } = WORLD, W = (x1 - x0) / cell + 1, D = (z1 - z0) / cell + 1;
  const H = new Float32Array(W * D), RD = new Float32Array(W * D).fill(999), RY = new Float32Array(W * D), NEAR = new Int32Array(W * D).fill(-1);
  onStep(0.05);
  roads.forEach((r, ri) => {
    const R = 22;
    for (let s = r.from; s < r.to; s++) {
      const i = s % r.path.n, px = r.path.x[i], pz = r.path.z[i], ci = Math.round((px - x0) / cell), cj = Math.round((pz - z0) / cell);
      // 길 근처는 촘촘히, 먼 곳은 네 표본마다 한 번만
      const rad = s % 4 ? 6 : R;
      for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
        const a = ci + di, b = cj + dj;
        if (a < 0 || b < 0 || a >= W || b >= D) continue;
        const d = Math.hypot(x0 + a * cell - px, z0 + b * cell - pz), q = b * W + a;
        if (d < RD[q]) (RD[q] = d), (RY[q] = r.path.y[i]), (NEAR[q] = ri * 65536 + i);
      }
    }
  });
  onStep(0.15);
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < W; i++) {
      const x = x0 + i * cell, z = z0 + j * cell, q = j * W + i;
      let h = baseHeight(x, z);
      for (const p of PLACES) {
        if (!p.r || p.id === 'woljeonggyo') continue;
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < p.r + 50) h = lerp(p.y ?? (p.y = padHeight(p)), h, ss(p.r * 0.85, p.r + 50, d));
      }
      const ld = lakeDist(x, z);
      if (ld < 40) h = ld < 0 ? LAKE_Y - 0.6 - 7 * ss(0, -40, ld) : lerp(LAKE_Y + 0.5 + ld * 0.11, h, ss(10, 40, ld));
      const pd = Math.abs(x + 940) < 120 && Math.abs(z - 100) < 100 ? pondDist(x, z) : 99;
      if (pd < 14) h = pd < 0 ? POND_Y - 1.6 * ss(1, -8, pd) - 0.4 : Math.max(POND_Y + 1.1, lerp(POND_Y + 1.2, h, ss(0, 14, pd)));
      const vd = riverDist(x, z);
      if (vd < 26) h = lerp(RIVER_Y - 1.8 * ss(2, -8, vd) + ss(0, 4, vd) * 0.6, h, ss(3, 26, vd));
      const rd = RD[q];
      const diff = Math.abs(h - RY[q]), reach = clamp(14 + diff * 2, 16, 72);
      const bridge = x > -1306 && x < -1274 && z > 350 && z < 420;
      // 다리 둘레에서는 강이 끊기지 않게 길 둑을 올리지 않음
      const bank = z > 345 && z < 425 && Math.abs(x + 1290) < 110 ? ss(3, 14, vd) : 1;
      if (rd < 12 + reach && !bridge) h = lerp(h, lerp(RY[q] - 0.35, h, ss(ROAD_W + 3.5, ROAD_W + 4 + reach, rd)), bank);
      for (const t of TOMBS) {
        const d = Math.hypot(x - t[0], z - t[1]);
        if (d < t[2]) { const u = 1 - (d / t[2]) ** 2; h += t[3] * Math.pow(u, 1.15); }
      }
      H[q] = h;
    }
    if (j % 80 === 0) (onStep(0.15 + (0.45 * j) / D), await new Promise((r) => setTimeout(r)));
  }
  roads.forEach((r, i) => (r.lift = 0.018 * i)); // 겹치는 길이 깜빡이지 않게 조금씩 띄움
  const world = { paths, roads, H, RD, NEAR, W, D };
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
    return lerp(top, t, ss(ROAD_W + 0.8, ROAD_W + 4.5, Math.abs(n.lat)));
  };
  world.houses = HOUSES.filter(([x, z]) => world.roadDist(x, z) > 18 && riverDist(x, z) > 8 && PLACES.every((p) => !p.r || Math.hypot(p.x - x, p.z - z) > p.r + 8) && TOMBS.every((t) => Math.hypot(t[0] - x, t[1] - z) > t[2] + 9));
  buildRails(world);
  onStep(0.62);
  return world;
}
const TMP = {};
const padHeight = (p) => ({ cheomseongdae: 40.8, daereungwon: 40.8, wolji: 40.4, bunhwangsa: 43, hwangnyongwon: 53.6, tower: 56, bulguksa: 72.5 })[p.id];

/** 가장 가까운 길: 표본 번호, 옆으로 벗어난 거리(오른쪽 +), 길 높이 */
function nearRoad(w, x, z, out) {
  const { x0, z0, cell } = WORLD, i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
  out.road = null;
  if (i < 0 || j < 0 || i >= w.W || j >= w.D) return out;
  const c = w.NEAR[j * w.W + i];
  if (c < 0 || w.RD[j * w.W + i] > 26) return out;
  const r = w.roads[c >> 16], p = r.path, n = p.n;
  let b = c & 65535, bd = 1e9;
  for (let d = -5; d <= 5; d++) {
    const q = ((c & 65535) + d + n) % n, e = (p.x[q] - x) ** 2 + (p.z[q] - z) ** 2;
    if (e < bd) (bd = e), (b = q);
  }
  const along = (x - p.x[b]) * p.tx[b] + (z - p.z[b]) * p.tz[b];
  out.road = r; out.ri = c >> 16; out.i = b; out.along = along;
  out.lat = (x - p.x[b]) * p.nx[b] + (z - p.z[b]) * p.nz[b];
  out.y = p.y[b] + p.slope[b] * along;
  return out;
}

export const RAIL_AT = ROAD_W + 1.5;
/** 난간: 표본마다 좌/우 종류. 0 없음, 1 가드레일(산길), 2 돌 난간(호숫가·다리 앞), 3 월정교 기둥 */
function buildRails(w) {
  for (const r of w.roads) {
    const p = r.path;
    r.rail = [new Uint8Array(p.n), new Uint8Array(p.n)];
    for (let s = r.from; s < r.to; s++) {
      const i = s % p.n;
      for (const side of [0, 1]) {
        const sg = side ? 1 : -1, at = (d) => [p.x[i] + p.nx[i] * sg * d, p.z[i] + p.nz[i] * sg * d];
        const [ax, az] = at(26), [bx, bz] = at(RAIL_AT);
        let t = 0;
        if (Math.abs(p.x[i] + 1290) < 8 && p.z[i] > 334 && p.z[i] < 436) t = 3; // 월정교 기둥: 보이지 않는 난간
        else
        if (p.y[i] > 60) t = 1;
        else if (lakeDist(ax, az) < 6 || lakeDist(...at(16)) < 6) t = 2;
        else if (riverDist(...at(14)) < 4) t = 2;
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
