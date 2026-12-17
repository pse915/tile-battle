// 경주 지도: 코스·지형·유적 자리. 유적은 실제 방향대로 놓고 사이 거리만 줄였음
import { LAKE } from '../lake.js';
import { buildPath, shareRoads, ss, rng, noise, fbm } from '../course.js';
export { LAKE };

export const LAKE_Y = 48;
export const POND_Y = 38.6;
export const RIVER_Y = 36.5;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;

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

const LIST = {
  grand: { pts: M, startAt: [-1500, 30] },
  old: { pts: [...M.slice(0, 6), ...A, ...M.slice(42)], startAt: [-1500, 30] },
  lake: { pts: [...B, ...M.slice(10, 19)], startAt: [440, 50] },
};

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

const padHeight = (p) => ({ cheomseongdae: 40.8, daereungwon: 40.8, wolji: 40.4, bunhwangsa: 43, hwangnyongwon: 53.6, tower: 56, bulguksa: 72.5 })[p.id];


const onBridge = (x, z) => x > -1306 && x < -1274 && z > 350 && z < 420;
const WATERS = [{ y: LAKE_Y, box: [30, -760, 680, 0], st: 6 }, { y: POND_Y, box: [-1030, 20, -850, 180], st: 4 }, { y: RIVER_Y, box: [-2560, 340, -780, 560], st: 6 }];

export const gyeongju = {
  id: 'gyeongju', bounds: { x0: -2560, z0: -1536, x1: 2560, z1: 1792, cell: 4 }, places: PLACES, waters: WATERS, base: baseHeight,
  layout(ids) { const paths = ids.map((id) => buildPath(LIST[id].pts, LIST[id].startAt)); return { paths, roads: shareRoads(paths) }; },
  /** 길을 내기 전 높이: 유적 터, 호수, 연못, 강까지 */
  natural(x, z) {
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
    return h;
  },
  /** 길 둑을 얼마나 쌓을지. 다리 둘레에서는 강이 끊기지 않게 쌓지 않음 */
  bank: (x, z) => (onBridge(x, z) ? 0 : z > 345 && z < 425 && Math.abs(x + 1290) < 110 ? ss(3, 14, riverDist(x, z)) : 1),
  after(x, z, h) { for (const t of TOMBS) { const d = Math.hypot(x - t[0], z - t[1]); if (d < t[2]) { const u = 1 - (d / t[2]) ** 2; h += t[3] * Math.pow(u, 1.15); } } return h; },
  shore: (x, z) => lakeDist(x, z),
  waterAt: (x, z) => (lakeDist(x, z) < 0 ? LAKE_Y : x > -1040 && x < -840 && z > 20 && z < 180 ? POND_Y : z > 330 && z < 560 && x < -780 ? RIVER_Y : -99),
  ready(w) { w.houses = HOUSES.filter(([x, z]) => w.roadDist(x, z) > 18 && riverDist(x, z) > 8 && PLACES.every((p) => !p.r || Math.hypot(p.x - x, p.z - z) > p.r + 8) && TOMBS.every((t) => Math.hypot(t[0] - x, t[1] - z) > t[2] + 9)); },
  rail(p, i, at) {
    if (Math.abs(p.x[i] + 1290) < 8 && p.z[i] > 334 && p.z[i] < 436) return 3; // 월정교 기둥: 보이지 않는 난간
    if (p.y[i] > 60) return 1;
    if (lakeDist(...at(26)) < 6 || lakeDist(...at(16)) < 6) return 2;
    return riverDist(...at(14)) < 4 ? 2 : 0;
  },
  /** 길 리본이 월정교 위에서는 다리 폭까지만 */
  deck: (p, i) => Math.abs(p.x[i] + 1290) < 12 && p.z[i] > 345 && p.z[i] < 426,
  noLamp: (x, z) => Math.abs(x + 1290) < 14 && z > 330 && z < 440,
  /** 바닥 종류 [포장·흙길, 숲 바닥, 논밭, 풀] */
  mix(w, x, z) {
    let pave = 0, field = 0;
    for (const p of PLACES) if (p.r && p.id !== 'daereungwon' && p.id !== 'woljeonggyo') pave = Math.max(pave, 1 - ss(p.r * 0.5, p.r * 0.8, Math.hypot(x - p.x, z - p.z)));
    if (Math.abs(x + 1440) < 260 && Math.abs(z - 235) < 70) pave = Math.max(pave, 0.75);
    const h = w.heightAt(x, z), rd = w.roadDist(x, z);
    let forest = ss(56, 82, h + (noise(x / 40, z / 40) - 0.5) * 24) * ss(12, 26, rd);
    if (h < 58 && z > 500 && rd > 24 && x > -1150 && x < 1150) field = ss(0.42, 0.5, noise(x / 130 + 5, z / 90)) * ss(22, 34, rd);
    const d = Math.min(lakeDist(x, z), riverDist(x, z) + 6);
    if (d < 7) pave = Math.max(pave, 1 - ss(1, 7, d));
    for (const t of TOMBS) if (Math.hypot(x - t[0], z - t[1]) < t[2] + 2) pave = field = forest = 0;
    return [pave, forest, field, (1 - pave) * (1 - forest * 0.6) * (1 - field)];
  },
  far(x, z) {
    const d = Math.hypot(x, z), r = 1 - Math.abs(fbm(x / 1500 + 8, z / 1500, 4) * 2.1 - 1);
    return Math.max(0, baseHeight(x, z) * (1 - ss(2500, 4200, d))) + ss(1900, 4600, d) * (90 + 700 * r * r * r) - (d < 3400 ? 14 : 0);
  },
  /** 나무 자리 정하기 */
  plant(world) {
    const r = rng(2024), T = [[], [], [], []];
    const free = (x, z, pad = 0) => {
      if (world.roadDist(x, z) < 9.8 || lakeDist(x, z) < 2.5 || riverDist(x, z) < 2 || (Math.abs(x + 940) < 120 && Math.abs(z - 100) < 110 && pondDist(x, z) < 3)) return false;
      for (const p of PLACES) if (p.r && p.id !== 'daereungwon' && Math.hypot(x - p.x, z - p.z) < p.r * 0.86 + pad) return false;
      for (const t of TOMBS) if (Math.hypot(x - t[0], z - t[1]) < t[2] + 2) return false;
      for (const h of world.houses) if (Math.hypot(x - h[0], z - h[1]) < 9.5) return false;
      return true;
    };
    const put = (k, x, z, s = 1) => { T[k].push({ x, z, y: world.heightAt(x, z) - 0.15, s: s * (0.82 + r() * 0.4), a: r() * 6.28, c: 0.78 + r() * 0.42 }); };
    // 가로수
    for (const road of world.roads) {
      const p = road.path;
      for (let s = road.from; s < road.to; s += 1) for (const sg of [-1, 1]) {
        const i = s % p.n, x0 = p.x[i], z0 = p.z[i], y = p.y[i];
        const lakeside = x0 > -160 && x0 < 800 && z0 < 90, town = x0 < -520 && z0 < 300;
        const gap = y > 64 ? 9 : lakeside ? 5 : town ? 6 : 7;
        if ((s + (sg > 0 ? 2 : 0)) % gap) continue;
        const lat = sg * (y > 64 ? 11 + r() * 5 : 10.6 + r() * 0.8), x = x0 + p.nx[i] * lat, z = z0 + p.nz[i] * lat;
        if (!free(x, z, 4)) continue;
        const k = y > 64 ? (r() < 0.55 ? 2 : 1) : lakeside ? 0 : town ? (r() < 0.86 ? 0 : 1) : x0 > 900 ? 2 : Math.floor(s / 160) % 2 ? 3 : 0;
        put(k, x, z, k === 0 ? 1.06 : 0.95);
      }
    }
    // 대릉원 솔숲, 호숫가 둘레, 산
    const { x0, z0, x1, z1 } = gyeongju.bounds;
    for (let n = 0; n < 125000; n++) {
      const x = x0 + 40 + r() * (x1 - x0 - 80), z = z0 + 40 + r() * (z1 - z0 - 80), h = world.heightAt(x, z), q = noise(x / 85, z / 85);
      const mount = h > 60 ? Math.min(1, (h - 56) / 26) : 0;
      const grove = Math.hypot(x + 1430, z + 120) < 260 ? 0.2 : lakeDist(x, z) < 30 ? 0.5 : 0.045;
      if (r() > Math.max(mount * (0.35 + q * 0.9), grove * q * 1.6)) continue;
      const rd = world.roadDist(x, z);
      if (rd < 17 || !free(x, z, 6)) continue;
      if (h < LAKE_Y + 0.4 && lakeDist(x, z) < 1) continue;
      const pine = mount > 0.2 ? 0.5 : 0.62;
      put(r() < pine ? 1 : lakeDist(x, z) < 30 ? 0 : r() < 0.82 ? 2 : 3, x, z, mount ? 1.12 : 1);
    }
    return T;
  },
};
