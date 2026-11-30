// 번개 광장 맵 그리기: 테마별 바닥(타일·잡티·벽 그림자를 미리 칠함)·둥근 벽·나무 상자·뭉게 풀숲·물·바깥 장식.
// 모두 인스턴싱이라 맵 크기와 상관없이 그리기 횟수가 거의 같다.
import { THREE, toonMat } from '../../../shared/table3d.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const INK = 0x1e2a3a;
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

// ground: [타일 A, 타일 B, 잡티], sky, wall [몸 밝음, 몸 어두움], top, crate, bush, water, out(바깥 땅), deco
export const THEMES = {
  park: { ground: ['#9ccf6e', '#8fc362', '#b6de86'], sky: 0x9fd8ef, wall: [0xc9a27e, 0xa9825f], top: 0x74b05a, crate: 0xe0a458, bush: 0x2f9e44, water: 0x4dabf7, out: '#7cb35a', deco: 'tree' },
  town: { ground: ['#d9ccad', '#cbbd9c', '#e8dcc0'], sky: 0xbfe3f2, wall: [0xd0705e, 0xb25a4a], top: 0xefe2c4, crate: 0xd9a066, bush: 0x45a047, water: 0x4dabf7, out: '#a9b48a', deco: 'lamp' },
  cave: { ground: ['#8f8aa8', '#827d9c', '#a39fbb'], sky: 0x3c3752, wall: [0x6f6890, 0x585276], top: 0x9775fa, crate: 0xb08968, bush: 0x20c997, water: 0x3bc9db, out: '#4f4a66', deco: 'crystal' },
  beach: { ground: ['#f2dfa7', '#ead597', '#fbedc4'], sky: 0x8fdcf5, wall: [0xb8bec6, 0x99a1ab], top: 0xf8f9fa, crate: 0xd9a066, bush: 0x40c057, water: 0x22b8cf, out: '#efd99a', deco: 'palm' },
  desert: { ground: ['#e3b778', '#d8aa69', '#efc994'], sky: 0xf6d9a8, wall: [0xd9955a, 0xbd7a43], top: 0xf0b877, crate: 0xc08552, bush: 0x8fae3e, water: 0x4dabf7, out: '#d6a466', deco: 'cactus' },
};

// 칸마다 고정된 값(0~1): 같은 맵은 언제나 같은 모양
const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** 바닥 텍스처: 맵 한 장에 맞춰 직접 칠함 (벽·상자 아래 부드러운 그림자, 물가 거품까지) */
function groundTexture(map, th, cells) {
  const P = 24;
  const { w, h } = map;
  const c = document.createElement('canvas');
  c.width = w * P;
  c.height = h * P;
  const g = c.getContext('2d');
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      g.fillStyle = (x + y) % 2 ? th.ground[1] : th.ground[0];
      g.fillRect(x * P, y * P, P, P);
      // 잡티 (풀잎·자갈·모래알)
      const n = 2 + Math.floor(hash(x, y) * 3);
      g.fillStyle = th.ground[2];
      for (let i = 0; i < n; i++) {
        const px = x * P + hash(x * 7 + i, y * 3) * (P - 5);
        const py = y * P + hash(x * 5, y * 11 + i) * (P - 4);
        if (th.deco === 'tree' || th.deco === 'palm') g.fillRect(px, py, 2, 4), g.fillRect(px + 3, py + 1, 2, 3);
        else g.fillRect(px, py, 3, 3);
      }
    }
  // 타일 경계에 아주 옅은 줄 → 칸이 읽힘
  g.fillStyle = 'rgba(0,0,0,.05)';
  for (let x = 0; x <= w; x++) g.fillRect(x * P, 0, 1, h * P);
  for (let y = 0; y <= h; y++) g.fillRect(0, y * P, w * P, 1);
  // 벽·상자 그림자 (해가 오른쪽 위 → 그림자는 왼쪽 아래로 살짝)
  g.filter = 'blur(5px)';
  g.fillStyle = 'rgba(20,30,40,.32)';
  for (const q of cells['#']) g.fillRect(q.x * P - 5, q.y * P + 2, P + 4, P + 6);
  g.fillStyle = 'rgba(20,30,40,.22)';
  for (const q of cells.x) g.fillRect(q.x * P - 3, q.y * P + 3, P, P + 2);
  g.filter = 'none';
  // 물가 거품
  g.strokeStyle = 'rgba(255,255,255,.75)';
  g.lineWidth = 3;
  const isW = (x, y) => map.rows[y]?.[x] === '~';
  for (const q of cells['~']) {
    const x0 = q.x * P;
    const y0 = q.y * P;
    g.beginPath();
    if (!isW(q.x, q.y - 1)) g.moveTo(x0, y0 - 1), g.lineTo(x0 + P, y0 - 1);
    if (!isW(q.x, q.y + 1)) g.moveTo(x0, y0 + P + 1), g.lineTo(x0 + P, y0 + P + 1);
    if (!isW(q.x - 1, q.y)) g.moveTo(x0 - 1, y0), g.lineTo(x0 - 1, y0 + P);
    if (!isW(q.x + 1, q.y)) g.moveTo(x0 + P + 1, y0), g.lineTo(x0 + P + 1, y0 + P);
    g.stroke();
  }
  // 골대 칸 줄무늬
  for (const q of cells['=']) {
    g.fillStyle = '#ffd43b';
    g.fillRect(q.x * P, q.y * P, P, P);
    g.fillStyle = '#f59f00';
    for (let i = -P; i < P; i += 8) {
      g.beginPath();
      g.moveTo(q.x * P + i, q.y * P + P);
      g.lineTo(q.x * P + i + 4, q.y * P + P);
      g.lineTo(q.x * P + i + 4 + P, q.y * P);
      g.lineTo(q.x * P + i + P, q.y * P);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 인스턴스 메시 + (선택) 같은 자리의 외곽선 */
function instanced(world, geo, mat, items, { outline = 0, shadow = true, colors = null } = {}) {
  const n = Math.max(1, items.length);
  const m = new THREE.InstancedMesh(geo, mat, n);
  const o = outline ? new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }), n) : null;
  items.forEach((it, i) => {
    _e.set(0, it.ry || 0, 0);
    _q.setFromEuler(_e);
    _s.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1);
    _m.compose(_v.set(it.x, it.y, it.z), _q, _s);
    m.setMatrixAt(i, _m);
    if (colors) m.setColorAt(i, _c.setHex(colors[i]));
    if (o) {
      _s.multiplyScalar(1 + outline);
      _m.compose(_v, _q, _s);
      o.setMatrixAt(i, _m);
    }
  });
  m.count = items.length;
  m.castShadow = shadow;
  m.receiveShadow = true;
  world.add(m);
  if (o) {
    o.count = items.length;
    o.raycast = () => {};
    world.add(o);
  }
  m.userData.parts = o ? [m, o] : [m];
  return m;
}

function lerpHex(a, b, k) {
  return _c.setHex(a).lerp(new THREE.Color(b), k).getHex();
}

/** 장식 모양: [아래 부분, 윗 부분] 지오메트리와 색 */
function decoParts(kind) {
  switch (kind) {
    case 'lamp': {
      const pole = new THREE.CylinderGeometry(0.07, 0.09, 1.8, 6).translate(0, 0.9, 0);
      return [pole, 0x495057, new THREE.SphereGeometry(0.22, 10, 8).translate(0, 1.9, 0), 0xfff3bf, true];
    }
    case 'crystal': {
      const rock = new THREE.DodecahedronGeometry(0.5, 0).translate(0, 0.25, 0);
      return [rock, 0x5c5577, new THREE.OctahedronGeometry(0.4, 0).scale(0.7, 1.8, 0.7).translate(0, 0.9, 0), 0x9775fa, true];
    }
    case 'palm': {
      const trunk = new THREE.CylinderGeometry(0.09, 0.15, 1.8, 6).translate(0, 0.9, 0);
      const leaves = [];
      for (let i = 0; i < 5; i++) leaves.push(new THREE.ConeGeometry(0.2, 1.1, 4).rotateZ(Math.PI / 2.4).translate(0.45, 1.8, 0).rotateY((i / 5) * Math.PI * 2));
      return [trunk, 0xa47148, mergeGeometries(leaves), 0x37b24d, false];
    }
    case 'cactus': {
      const body = new THREE.CapsuleGeometry(0.22, 0.9, 3, 8).translate(0, 0.7, 0);
      const arms = mergeGeometries([new THREE.CapsuleGeometry(0.12, 0.35, 3, 6).translate(0.36, 0.95, 0), new THREE.CapsuleGeometry(0.12, 0.3, 3, 6).translate(-0.36, 0.75, 0), new THREE.CylinderGeometry(0.12, 0.12, 0.36, 6).rotateZ(Math.PI / 2).translate(0, 0.72, 0)]);
      return [body, 0x5c940d, arms, 0x74b816, false];
    }
    default: {
      const trunk = new THREE.CylinderGeometry(0.12, 0.16, 0.8, 6).translate(0, 0.4, 0);
      const crown = mergeGeometries([new THREE.IcosahedronGeometry(0.62, 1).translate(0, 1.15, 0), new THREE.IcosahedronGeometry(0.45, 1).translate(0.3, 1.5, 0.1)]);
      return [trunk, 0x8d6748, crown, 0x40a347, false];
    }
  }
}

/**
 * 맵 전체를 world 그룹에 만든다.
 * 돌려주는 값: { boxes, boxCells, bushes, bushMat, tick(t) }
 */
export function buildArena(world, scene, map) {
  const th = THEMES[map.theme] || THEMES.park;
  const { w, h, rows } = map;
  scene.background.setHex(th.sky);
  scene.fog = new THREE.Fog(th.sky, 34, 70);

  const cells = { '#': [], x: [], '"': [], '~': [], B: [], R: [], '=': [], '^': [], v: [], '<': [], '>': [] };
  rows.forEach((row, y) => [...row].forEach((ch, x) => cells[ch]?.push({ x, y })));

  // 바닥 + 바깥 땅
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: groundTexture(map, th, cells) }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(w / 2, 0, h / 2);
  ground.receiveShadow = true;
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(w + 60, h + 60), new THREE.MeshLambertMaterial({ color: th.out }));
  outside.rotation.x = -Math.PI / 2;
  outside.position.set(w / 2, -0.62, h / 2);
  // 경기장 둘레 턱 (바깥 땅보다 한 단 높음 → 무대처럼 보임)
  const rim = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 0.62, h + 1.6), toonMat(lerpHex(th.wall[1], 0x000000, 0.15)));
  rim.position.set(w / 2, -0.34, h / 2);
  world.add(ground, outside, rim);

  // 울타리: 기둥과 가로대 모두 인스턴싱
  const posts = [];
  for (let x = 0; x <= w; x += 1) for (const z of [-0.35, h + 0.35]) posts.push({ x, y: 0.35, z });
  for (let z = 1; z < h; z += 1) for (const x of [-0.35, w + 0.35]) posts.push({ x, y: 0.35, z });
  instanced(world, new RoundedBoxGeometry(0.28, 0.7, 0.28, 1, 0.06), toonMat(th.crate), posts, { outline: 0.12 });
  const rails = [
    { x: w / 2, y: 0.5, z: -0.35, sx: w + 0.7, sy: 1, sz: 1 },
    { x: w / 2, y: 0.5, z: h + 0.35, sx: w + 0.7, sy: 1, sz: 1 },
    { x: -0.35, y: 0.5, z: h / 2, sx: h + 0.7, sy: 1, sz: 1, ry: Math.PI / 2 },
    { x: w + 0.35, y: 0.5, z: h / 2, sx: h + 0.7, sy: 1, sz: 1, ry: Math.PI / 2 },
  ];
  instanced(world, new THREE.BoxGeometry(1, 0.12, 0.12), toonMat(lerpHex(th.crate, 0xffffff, 0.2)), rails, { shadow: false });

  // 벽: 둥근 몸통(색·높이 살짝씩 다름) + 윗면 덮개
  const wallItems = cells['#'].map((q) => {
    const k = hash(q.x, q.y);
    return { x: q.x + 0.5, y: 0, z: q.y + 0.5, sy: 1 + k * 0.14, k };
  });
  const wallGeo = new RoundedBoxGeometry(0.98, 1.1, 0.98, 2, 0.1).translate(0, 0.55, 0);
  instanced(world, wallGeo, toonMat(0xffffff), wallItems, { outline: 0.05, colors: wallItems.map((it) => lerpHex(th.wall[0], th.wall[1], it.k)) });
  const capGeo = new RoundedBoxGeometry(1.0, 0.2, 1.0, 2, 0.08).translate(0, 1.15, 0);
  const capItems = wallItems.map((it) => ({ x: it.x, y: (it.sy - 1) * 1.1, z: it.z, k: it.k }));
  instanced(world, capGeo, toonMat(0xffffff), capItems, { shadow: false, colors: capItems.map((it) => lerpHex(th.top, 0x000000, it.k * 0.12)) });

  // 나무 상자: 몸통 + 가장자리 띠(어두운 색) — 부서지면 둘 다 지움
  const boxCells = cells.x.map((q) => ({ ...q }));
  const boxItems = cells.x.map((q) => ({ x: q.x + 0.5, y: 0, z: q.y + 0.5, ry: (hash(q.x, q.y) - 0.5) * 0.25 }));
  const boxes = instanced(world, new RoundedBoxGeometry(0.84, 0.8, 0.84, 1, 0.05).translate(0, 0.4, 0), toonMat(th.crate), boxItems, { outline: 0.06 });
  const bandGeo = mergeGeometries([
    new THREE.BoxGeometry(0.88, 0.1, 0.88).translate(0, 0.08, 0),
    new THREE.BoxGeometry(0.88, 0.1, 0.88).translate(0, 0.72, 0),
  ]);
  const bands = instanced(world, bandGeo, toonMat(lerpHex(th.crate, 0x5c3a1e, 0.45)), boxItems, { shadow: false });
  boxes.userData.parts.push(...bands.userData.parts);

  // 풀숲: 둥근 덩어리 셋을 합친 뭉게 모양, 칸마다 돌림·크기·색이 조금씩 다름
  const bushGeo = mergeGeometries([new THREE.IcosahedronGeometry(0.42, 1).translate(-0.18, 0.4, 0.1), new THREE.IcosahedronGeometry(0.4, 1).translate(0.2, 0.42, -0.08), new THREE.IcosahedronGeometry(0.36, 1).translate(0.02, 0.68, 0.05)]);
  const bushMat = toonMat(0xffffff);
  bushMat.transparent = true;
  const bushItems = cells['"'].map((q) => {
    const k = hash(q.x + 17, q.y);
    return { x: q.x + 0.5, y: 0, z: q.y + 0.5, ry: k * Math.PI * 2, s: 0.95 + k * 0.2, k };
  });
  const bushes = instanced(world, bushGeo, bushMat, bushItems, { shadow: false, colors: bushItems.map((it) => lerpHex(th.bush, 0x000000, it.k * 0.15)) });

  // 물: 살짝 내려앉은 면, 색이 천천히 일렁임
  const waterMat = new THREE.MeshLambertMaterial({ color: th.water, emissive: 0x0b4f6c, emissiveIntensity: 0.3, transparent: true, opacity: 0.9 });
  instanced(world, new THREE.BoxGeometry(1, 0.06, 1), waterMat, cells['~'].map((q) => ({ x: q.x + 0.5, y: -0.01, z: q.y + 0.5 })), { shadow: false });

  // 팀 시작 칸
  const TEAM = [0x3d8bfd, 0xf03e3e];
  for (const [k, team] of [['B', 0], ['R', 1]])
    instanced(world, new THREE.CylinderGeometry(0.42, 0.42, 0.04, 20), new THREE.MeshBasicMaterial({ color: TEAM[team], transparent: true, opacity: 0.45 }), cells[k].map((q) => ({ x: q.x + 0.5, y: 0.02, z: q.y + 0.5 })), { shadow: false });

  // 점프대
  const padDir = { '^': [0, -1], v: [0, 1], '<': [-1, 0], '>': [1, 0] };
  const pads = [];
  const arrows = [];
  for (const k of Object.keys(padDir))
    for (const q of cells[k]) {
      pads.push({ x: q.x + 0.5, y: 0.06, z: q.y + 0.5 });
      arrows.push({ x: q.x + 0.5, y: 0.14, z: q.y + 0.5, ry: Math.atan2(-padDir[k][0], -padDir[k][1]) });
    }
  instanced(world, new THREE.CylinderGeometry(0.44, 0.48, 0.12, 18), toonMat(0x22b8cf), pads, { outline: 0.07, shadow: false });
  instanced(world, new THREE.ConeGeometry(0.2, 0.36, 3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }), arrows, { shadow: false });

  // 바깥 장식: 경기장 둘레 띠에 테마 소품
  const [aGeo, aCol, bGeo, bCol, glow] = decoParts(th.deco);
  const deco = [];
  const place = (x, z, k) => deco.push({ x, y: -0.62, z, ry: k * 6.28, s: 0.85 + k * 0.5 });
  for (let x = -2; x <= w + 2; x += 1.7) {
    const k1 = hash(Math.round(x * 10), 1);
    const k2 = hash(Math.round(x * 10), 2);
    if (k1 > 0.25) place(x + k1 * 0.6, -1.6 - k1 * 1.2, k1);
    if (k2 > 0.25) place(x + k2 * 0.6, h + 1.6 + k2 * 1.2, k2);
  }
  for (let z = 0; z <= h; z += 1.7) {
    const k1 = hash(3, Math.round(z * 10));
    const k2 = hash(4, Math.round(z * 10));
    if (k1 > 0.25) place(-1.6 - k1 * 1.2, z + k1 * 0.6, k1);
    if (k2 > 0.25) place(w + 1.6 + k2 * 1.2, z + k2 * 0.6, k2);
  }
  instanced(world, aGeo, toonMat(aCol), deco, { outline: 0.05, shadow: false });
  instanced(world, bGeo, glow ? new THREE.MeshBasicMaterial({ color: bCol }) : toonMat(bCol), deco, { outline: glow ? 0 : 0.05, shadow: false });

  const baseWater = new THREE.Color(th.water);
  return {
    boxes,
    boxCells,
    bushes,
    bushMat,
    tick(t) {
      waterMat.color.copy(baseWater).offsetHSL(0, 0, Math.sin(t * 1.6) * 0.04);
      waterMat.emissiveIntensity = 0.25 + Math.sin(t * 2.3) * 0.1;
    },
  };
}
