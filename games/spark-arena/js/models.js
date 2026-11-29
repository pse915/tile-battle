// 번개 광장 캐릭터 모형: 코드로 만드는 2등신 툰 캐릭터.
// 부위(몸통·머리·눈·팔·다리)마다 도형을 한 덩어리로 합쳐서(정점 색) 캐릭터 하나에 그리기 15번 안팎.
// 앞쪽은 -Z, 위는 +Y. 움직임은 뼈대 없이 부위 그룹을 돌려서 냄(animateModel).
import { THREE } from '../../../shared/table3d.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { charById } from './data/characters.js';

export const TEAM_HEX = [0x3d8bfd, 0xf03e3e];
const INK = 0x22223a;
const HEAD_R = 0.28;
const HEAD_Y = 0.86;
const PI = Math.PI;

// 밝은 툰: 그림자도 너무 어둡지 않게 3단
let ramp = null;
function charRamp() {
  if (ramp) return ramp;
  const d = new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]);
  ramp = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  return ramp;
}

// 외곽선: 법선 방향으로 부풀린 뒷면 (합친 도형에도 두께가 고르게)
let outlineMat = null;
function getOutlineMat() {
  if (outlineMat) return outlineMat;
  outlineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  outlineMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.022;');
  };
  return outlineMat;
}

// ---------- 도형 모음 → 한 메시 ----------
const _e = new THREE.Euler();
const _mm = new THREE.Matrix4();
const _qq = new THREE.Quaternion();
const _col = new THREE.Color();
class Part {
  constructor() {
    this.geos = [];
  }
  put(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    _mm.compose(new THREE.Vector3(x, y, z), _qq.setFromEuler(_e.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(_mm);
    _col.setHex(color);
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set([_col.r, _col.g, _col.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.geos.push(g);
    return this;
  }
  sph(r, color, x, y, z, sx = 1, sy = sx, sz = sx, seg = 14) {
    return this.put(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 4)), color, x, y, z, 0, 0, 0, sx, sy, sz);
  }
  box(w, h, d, color, x, y, z, rx = 0, ry = 0, rz = 0, round = 0.04) {
    return this.put(new RoundedBoxGeometry(w, h, d, 2, Math.min(round, w / 2.1, h / 2.1, d / 2.1)), color, x, y, z, rx, ry, rz);
  }
  cyl(rt, rb, h, color, x, y, z, rx = 0, ry = 0, rz = 0, seg = 12) {
    return this.put(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, rx, ry, rz);
  }
  cone(r, h, color, x, y, z, rx = 0, ry = 0, rz = 0, seg = 8) {
    return this.put(new THREE.ConeGeometry(r, h, seg), color, x, y, z, rx, ry, rz);
  }
  cap(r, len, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    return this.put(new THREE.CapsuleGeometry(r, len, 4, 10), color, x, y, z, rx, ry, rz);
  }
  torus(R, t, color, x, y, z, rx = 0, ry = 0, rz = 0, arc = PI * 2) {
    return this.put(new THREE.TorusGeometry(R, t, 6, 16, arc), color, x, y, z, rx, ry, rz);
  }
  mesh(mat, outline = true) {
    if (!this.geos.length) return null;
    const geo = mergeGeometries(this.geos);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    if (outline) {
      const o = new THREE.Mesh(geo, getOutlineMat());
      o.raycast = () => {};
      m.add(o);
    }
    return m;
  }
}

// 머리 겉면 위의 점 (머리 중심 기준) — 눈·볼·입 붙이기
const onHead = (x, y, r = HEAD_R) => -Math.sqrt(Math.max(0.0001, r * r - x * x - y * y));

// ---------- 얼굴 ----------
// mood: 'happy' | 'brave' | 'calm' | 'sly' | 'sleepy'
function face(k, o = {}) {
  const { x = 0.1, y = 0.0, size = 1, iris = 0x1b1b2f, mood = 'happy', blush = 0xff8fa3, mouth = true, glow = false, r = HEAD_R, browColor = 0x3b2a20 } = o;
  const E = k.eyes;
  for (const sx of [-1, 1]) {
    const ex = sx * x;
    const z = onHead(ex, y, r);
    if (!glow) E.sph(0.072 * size, 0xffffff, ex, y, z + 0.012, 0.85, mood === 'sleepy' ? 0.55 : 1.15, 0.45);
    E.sph(0.048 * size, glow ? 0xffe066 : iris, ex + sx * 0.004, y - 0.006, z - 0.012, 0.9, glow ? 0.7 : 1.1, 0.5);
    if (!glow) E.sph(0.017 * size, 0xffffff, ex + 0.016, y + 0.024 * size, z - 0.03);
    // 눈썹
    const tilt = { brave: -0.45, sly: -0.25, calm: 0.05, happy: 0.2, sleepy: 0.1 }[mood];
    E.box(0.085 * size, 0.022, 0.02, browColor, ex, y + 0.105 * size, z + 0.01, 0, 0, sx * tilt, 0.01);
    if (blush) k.head.sph(0.045, blush, sx * (x + 0.07), y - 0.075, onHead(sx * (x + 0.07), y - 0.075, r) + 0.02, 1, 0.6, 0.3);
  }
  if (mouth) {
    const my = y - 0.11;
    if (mood === 'brave' || mood === 'sly') k.head.box(0.07, 0.016, 0.02, 0x5a2030, 0, my, onHead(0, my, r) + 0.004, 0, 0, mood === 'sly' ? 0.25 : 0, 0.008);
    else k.head.torus(0.03, 0.011, 0x5a2030, 0, my + 0.012, onHead(0, my, r) + 0.006, 0, 0, PI, PI);
  }
}

// ---------- 공통 몸 ----------
function baseBody(k, o = {}) {
  const { body, belly, legs = true, hands = body, feet = body, torsoScale = 1, headColor = body, muzzle = belly, headR = HEAD_R } = o;
  const T = k.torso;
  T.sph(0.21, body, 0, 0.4, 0, 1.05 * torsoScale, 1.08, 0.95 * torsoScale);
  if (belly != null) T.sph(0.15, belly, 0, 0.38, -0.1 * torsoScale, 1.1 * torsoScale, 1.15, 0.6);
  k.head.sph(headR, headColor, 0, 0, 0, 1.06, 1, 1, 18);
  if (muzzle != null) k.head.sph(0.13, muzzle, 0, -0.09, onHead(0, -0.09, headR) + 0.07, 1.25, 0.8, 0.55);
  for (const [P, sx] of [[k.armL, -1], [k.armR, 1]]) {
    P.cap(0.055, 0.1, body, 0, -0.06, 0, 0, 0, sx * 0.2);
    P.sph(0.07, hands, sx * 0.015, -0.15, -0.01);
  }
  if (legs)
    for (const P of [k.legL, k.legR]) {
      P.cap(0.06, 0.06, body, 0, -0.06, 0);
      P.sph(0.08, feet, 0, -0.14, -0.03, 1, 0.7, 1.3);
    }
}
const ears = (k, color, inner, kind, sp = 0.17, h = 0.2) => {
  for (const sx of [-1, 1]) {
    if (kind === 'round') {
      k.head.sph(0.09, color, sx * sp, 0.22, 0.02, 1, 1, 0.6);
      if (inner) k.head.sph(0.05, inner, sx * sp, 0.215, -0.02, 1, 1, 0.4);
    } else {
      k.head.cone(0.085, h, color, sx * sp, 0.2 + h * 0.35, 0.02, 0, 0, -sx * 0.32, 4);
      if (inner) k.head.cone(0.05, h * 0.65, inner, sx * sp, 0.19 + h * 0.3, -0.02, 0, 0, -sx * 0.32, 4);
    }
  }
};
// 오른손(armR)에 든 물건 — 손 위치 기준
const HAND = [0.015, -0.15, -0.01];

// ---------- 캐릭터 24명 ----------
const BUILD = {
  // 탱커
  lid(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, torsoScale: 1.2 });
    ears(k, L.body, 0x3a2f28, 'pointy', 0.18, 0.16);
    k.head.box(0.42, 0.11, 0.08, 0x3a2f28, 0, 0.0, -0.235, 0, 0, 0, 0.05); // 눈가 무늬
    face(k, { mood: 'brave', iris: 0x1b1b2f });
    for (let i = 0; i < 4; i++) k.torso.sph(0.075 - i * 0.004, i % 2 ? 0x3a2f28 : L.body, 0, 0.3 + i * 0.03, 0.24 + i * 0.07); // 줄무늬 꼬리
    k.armL.cyl(0.24, 0.24, 0.05, L.item, -0.03, -0.12, -0.12, PI / 2, 0, 0, 20).sph(0.05, 0x3a3f45, -0.03, -0.12, -0.16); // 솥뚜껑 방패
    k.armR.cyl(0.02, 0.02, 0.32, 0xb08050, ...HAND, PI / 2.4, 0, 0).sph(0.07, L.item, 0.015, -0.1, -0.17, 1, 0.5, 1); // 국자
  },
  bell(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, torsoScale: 1.25 });
    ears(k, L.body, L.belly, 'round', 0.2);
    face(k, { mood: 'calm' });
    k.head.sph(0.035, 0x2b2b2b, 0, -0.07, onHead(0, -0.07) - 0.04);
    k.armR.cone(0.16, 0.24, L.item, 0.02, -0.22, -0.04, 0, 0, 0, 14).sph(0.04, 0x8a6d1f, 0.02, -0.34, -0.04).torus(0.04, 0.012, 0x8a6d1f, 0.02, -0.08, -0.04); // 큰 종
  },
  snail(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, torsoScale: 1.1 });
    for (const sx of [-1, 1]) k.head.cyl(0.018, 0.022, 0.18, L.body, sx * 0.09, 0.3, 0, 0, 0, sx * -0.2).sph(0.045, L.body, sx * 0.11, 0.39, 0);
    face(k, { mood: 'calm', size: 0.95 });
    for (let i = 0; i < 3; i++) k.torso.torus(0.2 - i * 0.055, 0.07 - i * 0.012, i % 2 ? 0x8a5a2b : L.item, 0, 0.5 + i * 0.03, 0.2, 0, PI / 2, 0); // 철갑 껍데기
    k.torso.sph(0.06, L.item, 0, 0.56, 0.2);
    k.armR.cyl(0.05, 0.05, 0.3, 0x7d8a96, ...HAND, PI / 2, 0, 0).cyl(0.07, 0.07, 0.06, 0x495057, 0.015, -0.15, -0.16, PI / 2, 0, 0);
  },
  boar(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, torsoScale: 1.25 });
    ears(k, L.body, L.belly, 'pointy', 0.2, 0.13);
    face(k, { mood: 'brave', mouth: false, y: 0.03 });
    k.head.cyl(0.075, 0.085, 0.09, 0xd9a1a1, 0, -0.08, onHead(0, -0.08) - 0.03, PI / 2, 0, 0).sph(0.016, 0x5a2030, -0.03, -0.08, onHead(0, -0.08) - 0.08).sph(0.016, 0x5a2030, 0.03, -0.08, onHead(0, -0.08) - 0.08);
    for (const sx of [-1, 1]) k.head.cone(0.022, 0.09, 0xfff8e1, sx * 0.09, -0.11, -0.23, 0, 0, sx * 0.4, 6);
    k.head.cyl(0.2, 0.22, 0.07, L.item, 0, 0.22, 0.02, -0.15, 0, 0, 16).box(0.24, 0.025, 0.14, L.item, 0, 0.2, -0.14, -0.15, 0, 0, 0.01); // 배달 모자
    k.torso.box(0.3, 0.26, 0.2, 0xc8a26a, 0, 0.5, 0.2, 0, 0, 0, 0.03); // 등 짐
  },
  // 돌격
  frog(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, muzzle: null });
    for (const sx of [-1, 1]) k.head.sph(0.1, L.body, sx * 0.12, 0.2, -0.08);
    face(k, { x: 0.12, y: 0.21, mood: 'happy', size: 1.05, r: 0.36, blush: 0xff8fa3 });
    k.head.torus(0.08, 0.013, 0x2b5a2b, 0, -0.06, -0.24, 0.2, 0, PI, PI);
    k.armR.cyl(0.05, 0.06, 0.3, L.item, 0.015, -0.15, -0.12, PI / 2, 0, 0).sph(0.1, 0xffd43b, 0.015, -0.08, 0.02).cyl(0.025, 0.025, 0.06, 0xffffff, 0.015, -0.15, -0.3, PI / 2, 0, 0); // 물총+물통
  },
  fox(k, L) {
    baseBody(k, { body: L.body, belly: L.belly });
    ears(k, L.body, 0x3a2f28, 'pointy', 0.16, 0.26);
    face(k, { mood: 'sly', iris: 0x5c3317 });
    k.head.sph(0.03, 0x2b2b2b, 0, -0.07, onHead(0, -0.07) - 0.07);
    k.torso.sph(0.12, L.body, 0, 0.3, 0.26, 1, 1, 1.6).sph(0.07, L.belly, 0, 0.32, 0.42); // 꼬리
    k.armR.cyl(0.06, 0.06, 0.34, 0xe03131, 0.015, -0.12, -0.1, PI / 2.2, 0, 0).cone(0.07, 0.12, 0xffd43b, 0.015, -0.09, -0.32, -PI / 2.2, 0, 0); // 폭죽 통
  },
  robot(k, L) {
    baseBody(k, { body: L.body, belly: null, muzzle: null, headColor: L.body, headR: 0.001 });
    k.head.geos.length = 0;
    k.head.box(0.5, 0.42, 0.42, L.body, 0, 0, 0, 0, 0, 0, 0.09);
    k.head.box(0.38, 0.24, 0.02, 0x23303d, 0, 0.0, -0.21, 0, 0, 0, 0.04); // 화면 얼굴
    k.eyes.box(0.07, 0.09, 0.02, 0x63e6be, -0.08, 0.02, -0.225, 0, 0, 0, 0.02).box(0.07, 0.09, 0.02, 0x63e6be, 0.08, 0.02, -0.225, 0, 0, 0, 0.02);
    k.eyes.torus(0.035, 0.01, 0x63e6be, 0, -0.06, -0.225, 0, 0, PI, PI);
    k.head.cyl(0.012, 0.012, 0.16, 0x495057, 0, 0.28, 0).sph(0.04, L.item, 0, 0.37, 0);
    k.torso.box(0.14, 0.12, 0.02, L.item, 0, 0.42, -0.2, 0, 0, 0, 0.02);
    k.armR.box(0.05, 0.3, 0.05, 0xadb5bd, 0.015, -0.2, -0.05, 0.4, 0, 0, 0.02).torus(0.05, 0.02, 0xadb5bd, 0.015, -0.35, -0.11, 0.4, 0, 0, PI * 1.5); // 스패너
  },
  penguin(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, muzzle: null, feet: 0xffa94d, hands: L.body });
    k.head.sph(0.2, L.belly, 0, -0.03, -0.12, 1.1, 1, 0.8);
    face(k, { mood: 'brave', x: 0.09, iris: 0x1b1b2f, mouth: false });
    k.head.cone(0.05, 0.11, 0xffa94d, 0, -0.08, onHead(0, -0.08) - 0.05, -PI / 2, 0, 0);
    k.torso.torus(0.17, 0.05, 0xe03131, 0, 0.58, 0, PI / 2, 0, 0).box(0.07, 0.18, 0.04, 0xe03131, 0.1, 0.48, -0.15, 0, 0, 0.2, 0.02); // 목도리
    k.armR.cyl(0.06, 0.07, 0.28, L.item, 0.015, -0.15, -0.12, PI / 2, 0, 0).cone(0.06, 0.12, 0xd0ebff, 0.015, -0.15, -0.32, -PI / 2, 0, 0, 6); // 얼음총
  },
  // 저격
  plane(k, L) {
    const skin = 0xffe0c2;
    baseBody(k, { body: L.body, belly: null, muzzle: null, headColor: skin, hands: skin, feet: 0x6b4226 });
    k.head.sph(0.29, 0x5c3d2e, 0, 0.06, 0.04, 1.08, 0.95, 1); // 머리카락
    k.head.box(0.42, 0.1, 0.06, 0x5c3d2e, 0, 0.17, -0.22, 0.3, 0, 0, 0.04); // 앞머리
    for (const sx of [-1, 1]) k.head.sph(0.1, 0x5c3d2e, sx * 0.3, 0.0, 0.08).sph(0.04, L.item, sx * 0.26, 0.1, 0.06); // 양갈래
    face(k, { mood: 'happy', iris: 0x2b6cb0 });
    k.torso.cone(0.27, 0.3, L.body, 0, 0.3, 0, 0, 0, 0, 14); // 원피스
    k.armR.cone(0.12, 0.42, L.item, 0.015, -0.12, -0.14, -PI / 2, 0, 0, 3).box(0.3, 0.01, 0.12, L.item, 0.015, -0.12, -0.08, 0, 0, 0, 0.004); // 종이비행기
  },
  owl(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, muzzle: null });
    for (const sx of [-1, 1]) {
      k.head.cone(0.06, 0.16, L.body, sx * 0.17, 0.27, 0.02, 0, 0, -sx * 0.5, 4);
      k.head.sph(0.11, L.belly, sx * 0.1, 0.0, -0.2, 1, 1, 0.4);
    }
    face(k, { mood: 'calm', size: 1.25, iris: 0x7048e8, blush: null, mouth: false });
    k.head.cone(0.035, 0.08, 0xffa94d, 0, -0.08, -0.29, PI * 0.6, 0, 0, 4);
    k.armR.cyl(0.04, 0.06, 0.5, 0x5c4033, 0.015, -0.12, -0.18, PI / 2, 0, 0).cyl(0.07, 0.07, 0.03, L.item, 0.015, -0.12, -0.42, PI / 2, 0, 0); // 망원 화살통
    k.head.cone(0.05, 0.08, L.item, 0.0, 0.33, 0.0, 0, 0, 0, 5); // 별 장식
  },
  squirrel(k, L) {
    baseBody(k, { body: L.body, belly: L.belly });
    ears(k, L.body, L.belly, 'pointy', 0.16, 0.15);
    face(k, { mood: 'happy', iris: 0x3b2314 });
    k.head.sph(0.03, 0x3b2314, 0, -0.06, onHead(0, -0.06) - 0.07);
    k.torso.cap(0.13, 0.34, L.body, 0, 0.55, 0.3, -0.3, 0, 0).sph(0.15, L.body, 0, 0.82, 0.24); // 큰 꼬리
    k.armR.cyl(0.015, 0.015, 0.16, 0x8a5a2b, 0.015, -0.2, -0.05).cyl(0.015, 0.015, 0.12, 0x8a5a2b, -0.03, -0.32, -0.05, 0, 0, 0.4).cyl(0.015, 0.015, 0.12, 0x8a5a2b, 0.06, -0.32, -0.05, 0, 0, -0.4).sph(0.05, L.item, 0.015, -0.12, -0.12, 1, 1.3, 1); // 새총+솔방울
  },
  lizard(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, muzzle: null });
    face(k, { mood: 'sly', x: 0.13, size: 1.15, iris: 0x2f9e44 });
    for (let i = 0; i < 4; i++) k.head.cone(0.04, 0.08, 0xff922b, 0, 0.26 - i * 0.02, -0.05 + i * 0.09, -0.3 + i * 0.3, 0, 0, 4); // 볏
    k.torso.torus(0.1, 0.04, L.body, 0, 0.22, 0.3, 0, PI / 2, 0, PI * 1.6); // 말린 꼬리
    k.armR.box(0.22, 0.15, 0.1, 0x343a40, 0.015, -0.12, -0.14, 0, 0, 0, 0.03).cyl(0.045, 0.05, 0.07, 0x868e96, 0.015, -0.12, -0.22, PI / 2, 0, 0).box(0.05, 0.03, 0.04, 0xfff3bf, -0.06, -0.03, -0.14); // 사진기
  },
  // 투척
  pot(k, L) {
    baseBody(k, { body: L.belly, belly: null, muzzle: null, headColor: L.belly, hands: L.belly, feet: L.body });
    k.torso.geos.length = 0;
    k.torso.cyl(0.26, 0.19, 0.4, L.body, 0, 0.36, 0, 0, 0, 0, 16).cyl(0.29, 0.29, 0.08, L.item, 0, 0.58, 0, 0, 0, 0, 16); // 화분
    face(k, { mood: 'happy', iris: 0x2b2b2b });
    k.head.cone(0.09, 0.28, 0x3f9b39, 0.1, 0.33, 0, 0, 0, -0.5, 5).cone(0.08, 0.24, 0x52b947, -0.1, 0.3, 0.02, 0, 0, 0.6, 5).sph(0.05, 0xff6b9a, 0, 0.32, 0);
    k.armR.sph(0.09, 0x2f9e44, ...HAND).cone(0.03, 0.06, 0xffd43b, 0.015, -0.06, -0.01); // 덩굴 폭탄
  },
  mole(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, hands: 0xffc9c9 });
    face(k, { mood: 'happy', x: 0.085, size: 0.8, iris: 0x1b1b2f });
    k.head.sph(0.045, 0xff8fab, 0, -0.06, onHead(0, -0.06) - 0.04);
    k.head.sph(0.3, L.hat ?? 0xfab005, 0, 0.08, 0.02, 1.05, 0.7, 1.05).box(0.08, 0.06, 0.04, 0xfff3bf, 0, 0.22, -0.24, 0, 0, 0, 0.02); // 안전모+등
    k.armR.cyl(0.018, 0.018, 0.36, 0x8a5a2b, ...HAND, 0.3, 0, 0).cyl(0.025, 0.025, 0.26, 0x868e96, 0.015, 0.02, -0.06, 0, 0, PI / 2); // 곡괭이
  },
  baker(k, L) {
    baseBody(k, { body: L.body, belly: L.belly });
    ears(k, L.body, 0xffc9c9, 'pointy', 0.17, 0.15);
    face(k, { mood: 'happy', iris: 0x3b5bdb });
    k.head.cyl(0.17, 0.15, 0.08, 0xffffff, 0, 0.27, 0.02).sph(0.17, 0xffffff, 0, 0.37, 0.02, 1.15, 0.8, 1.15); // 요리사 모자
    k.torso.cyl(0.18, 0.22, 0.24, 0xffffff, 0, 0.33, -0.02, 0, 0, 0, 14); // 앞치마
    k.armR.cap(0.07, 0.14, L.item, ...HAND, PI / 2, 0, 0.3); // 바게트
  },
  octo(k, L) {
    baseBody(k, { body: L.body, belly: null, muzzle: null, legs: false, headR: 0.32 });
    k.torso.geos.length = 0;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      k.torso.cap(0.06, 0.18, L.body, Math.cos(a) * 0.15, 0.12, Math.sin(a) * 0.15, Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
    }
    k.torso.sph(0.2, L.body, 0, 0.32, 0, 1.1, 0.9, 1.1);
    face(k, { mood: 'happy', r: 0.32, size: 1.1, iris: 0x5f3dc4 });
    k.head.cyl(0.2, 0.24, 0.05, L.item, 0.03, 0.3, 0.02, 0, 0, -0.2, 16).sph(0.03, L.item, 0.06, 0.34, 0.02); // 베레모
    k.armR.cyl(0.02, 0.02, 0.32, 0x8a5a2b, ...HAND, PI / 2.5, 0, 0).cone(0.035, 0.08, 0x5f3dc4, 0.015, -0.1, -0.18, -PI / 2.5, 0, 0); // 붓
  },
  // 지원
  bunny(k, L) {
    baseBody(k, { body: L.body, belly: L.belly });
    for (const sx of [-1, 1]) k.head.cap(0.06, 0.28, L.body, sx * 0.1, 0.38, 0.02, 0, 0, sx * -0.15).cap(0.03, 0.22, 0xffc9c9, sx * 0.1, 0.38, -0.02, 0, 0, sx * -0.15);
    face(k, { mood: 'happy', iris: 0xc2255c });
    k.armR.cyl(0.11, 0.08, 0.12, 0xc8a26a, 0.015, -0.22, -0.04, 0, 0, 0, 12).torus(0.09, 0.012, 0xc8a26a, 0.015, -0.14, -0.04, 0, PI / 2, 0, PI).sph(0.05, L.item, 0.0, -0.15, -0.04).sph(0.04, 0x8ce99a, 0.05, -0.15, -0.02); // 약초 바구니
  },
  turtle(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, torsoScale: 1.2 });
    face(k, { mood: 'calm', iris: 0x1b1b2f });
    k.torso.sph(0.27, 0x2b8a3e, 0, 0.44, 0.1, 1.05, 1.0, 0.85); // 등껍질
    for (let i = 0; i < 5; i++) k.torso.sph(0.06, 0x8ce99a, Math.cos(i * 1.26) * 0.13, 0.44 + Math.sin(i * 1.26) * 0.13, 0.31, 1, 1, 0.3);
    k.torso.cyl(0.15, 0.15, 0.13, L.item, 0, 0.36, -0.2, PI / 2, 0, 0, 16).cyl(0.152, 0.152, 0.02, 0xffffff, 0, 0.36, -0.27, PI / 2, 0, 0, 16); // 북
    k.armR.cyl(0.015, 0.015, 0.26, 0xb08050, ...HAND, PI / 2.5, 0, 0).sph(0.035, 0xffffff, 0.015, -0.1, -0.18);
    k.armL.cyl(0.015, 0.015, 0.26, 0xb08050, -0.015, -0.15, -0.01, PI / 2.5, 0, 0).sph(0.035, 0xffffff, -0.015, -0.1, -0.18);
  },
  bee(k, L) {
    baseBody(k, { body: L.body, belly: null, muzzle: null, hands: L.belly, feet: L.belly });
    for (let i = 0; i < 2; i++) k.torso.torus(0.19 - i * 0.02, 0.035, L.belly, 0, 0.36 + i * 0.1, 0, PI / 2, 0, 0);
    for (const sx of [-1, 1]) {
      k.head.cyl(0.01, 0.01, 0.16, L.belly, sx * 0.09, 0.32, 0, 0, 0, -sx * 0.3).sph(0.035, L.belly, sx * 0.13, 0.4, 0);
      k.torso.sph(0.16, 0xe7f5ff, sx * 0.2, 0.62, 0.18, 0.4, 1, 0.7); // 날개
    }
    face(k, { mood: 'happy', iris: 0x1b1b2f });
    k.head.cyl(0.2, 0.22, 0.06, 0x1c7ed6, 0, 0.24, 0.03, -0.1, 0, 0, 16).box(0.22, 0.02, 0.12, 0x1c7ed6, 0, 0.22, -0.13, -0.1, 0, 0, 0.01); // 우체부 모자
    k.armR.box(0.2, 0.14, 0.06, L.item, 0.015, -0.2, -0.04, 0, 0, 0.1, 0.02).box(0.2, 0.05, 0.065, 0xe03131, 0.015, -0.16, -0.04, 0, 0, 0.1, 0.01); // 편지
  },
  lamp(k, L) {
    baseBody(k, { body: L.body, belly: null, muzzle: null, legs: false, hands: L.body });
    k.torso.geos.length = 0;
    k.torso.cone(0.27, 0.5, L.body, 0, 0.32, 0, 0, 0, 0, 16);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      k.torso.sph(0.08, L.body, Math.cos(a) * 0.22, 0.08, Math.sin(a) * 0.22);
    }
    face(k, { mood: 'sleepy', iris: 0x343a40 });
    k.armR.cyl(0.008, 0.008, 0.1, 0x343a40, 0.015, -0.18, -0.01).cyl(0.07, 0.07, 0.03, 0x343a40, 0.015, -0.24, -0.01).sph(0.075, L.item, 0.015, -0.32, -0.01, 1, 1.2, 1).cyl(0.06, 0.07, 0.03, 0x343a40, 0.015, -0.42, -0.01); // 등불
  },
  // 암살
  shadow(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, muzzle: null });
    ears(k, L.body, L.item, 'pointy', 0.17, 0.2);
    face(k, { mood: 'brave', glow: true, blush: null, mouth: false, size: 1.1 });
    k.head.box(0.5, 0.1, 0.1, 0x7048e8, 0, -0.1, -0.22, 0, 0, 0, 0.04); // 복면
    k.torso.box(0.1, 0.3, 0.04, 0x7048e8, 0.1, 0.55, 0.18, 0.4, 0, 0.3, 0.02); // 휘날리는 끈
    k.torso.cap(0.04, 0.34, L.body, 0, 0.42, 0.26, -0.8, 0, 0); // 꼬리
    for (let i = 0; i < 3; i++) k.armR.cone(0.018, 0.14, L.item, -0.03 + i * 0.03, -0.2, -0.08, -PI / 2.3, 0, 0, 4); // 발톱
  },
  crane(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, muzzle: null, hands: L.body, feet: 0x343a40 });
    k.head.cyl(0.06, 0.06, 0.03, L.item, 0, 0.27, 0.02, 0, 0, 0, 8); // 붉은 정수리
    face(k, { mood: 'sly', iris: 0x1b1b2f, mouth: false });
    k.head.cone(0.035, 0.22, 0x495057, 0, -0.05, -0.36, -PI / 2, 0, 0, 4); // 긴 부리
    for (const sx of [-1, 1]) k.torso.cone(0.16, 0.34, L.body, sx * 0.24, 0.48, 0.08, 0.3, 0, sx * 1.1, 3); // 종이 날개
    k.armR.cone(0.16, 0.05, L.item, 0.015, -0.2, -0.05, 0, 0, 0, 5).cone(0.16, 0.05, 0xffffff, 0.015, -0.2, -0.049, 0, PI / 5, 0, 5); // 접은 부채
  },
  bat(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, muzzle: null });
    ears(k, L.body, L.belly, 'pointy', 0.18, 0.3);
    face(k, { mood: 'sly', iris: 0xe03131 });
    for (const sx of [-1, 1]) k.head.cone(0.015, 0.04, 0xffffff, sx * 0.025, -0.14, onHead(0, -0.12) + 0.01, PI, 0, 0, 4); // 송곳니
    for (const [P, sx] of [[k.armL, -1], [k.armR, 1]]) P.cone(0.22, 0.42, L.belly, sx * 0.17, -0.06, 0.02, 0, 0, sx * 1.2, 3); // 날개 팔
    k.torso.box(0.2, 0.16, 0.1, L.item, -0.15, 0.36, 0.08, 0, 0, 0.2, 0.03); // 배달 가방
  },
  crab(k, L) {
    baseBody(k, { body: L.body, belly: L.belly, muzzle: null, torsoScale: 1.25 });
    for (const sx of [-1, 1]) k.head.cyl(0.02, 0.025, 0.16, L.body, sx * 0.1, 0.3, 0, 0, 0, -sx * 0.15).sph(0.07, 0xffffff, sx * 0.12, 0.4, 0);
    k.eyes.sph(0.04, 0x1b1b2f, -0.12, 0.4, -0.05).sph(0.04, 0x1b1b2f, 0.12, 0.4, -0.05);
    face(k, { mood: 'brave', mouth: true, size: 0.001, blush: 0xff8787 });
    for (const [P, sx] of [[k.armL, -1], [k.armR, 1]]) P.sph(0.12, L.body, sx * 0.02, -0.18, -0.06, 1, 0.8, 1.2).cone(0.06, 0.16, L.body, sx * 0.05, -0.18, -0.22, -PI / 2, 0, sx * 0.4, 6).cone(0.05, 0.12, L.item, -sx * 0.03, -0.18, -0.2, -PI / 2, 0, -sx * 0.4, 6); // 집게
    for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) k.torso.cap(0.025, 0.12, L.body, sx * 0.27, 0.22, -0.06 + i * 0.08, 0, 0, sx * 1.1);
  },
};

// ---------- 조립 ----------
export function buildModel(chId, team) {
  const ch = charById(chId);
  const L = ch.look;
  const k = { torso: new Part(), head: new Part(), eyes: new Part(), armL: new Part(), armR: new Part(), legL: new Part(), legR: new Part() };
  (BUILD[ch.id] || BUILD.frog)(k, L);
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: charRamp() });
  const eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const g = new THREE.Group();
  const rig = new THREE.Group(); // 통통 튀기·찌그러짐 (발밑이 기준점)
  g.add(rig);
  const torso = k.torso.mesh(mat);
  if (torso) rig.add(torso);
  const head = new THREE.Group();
  head.position.y = HEAD_Y;
  rig.add(head);
  const headMesh = k.head.mesh(mat);
  if (headMesh) head.add(headMesh);
  const eyes = k.eyes.mesh(eyeMat, false);
  if (eyes) head.add(eyes);
  const limb = (part, x, y) => {
    const grp = new THREE.Group();
    grp.position.set(x, y, 0);
    const m = part.mesh(mat);
    if (m) grp.add(m);
    rig.add(grp);
    return grp;
  };
  const armL = limb(k.armL, -0.23, 0.55);
  const armR = limb(k.armR, 0.23, 0.55);
  const legL = limb(k.legL, -0.1, 0.2);
  const legR = limb(k.legR, 0.1, 0.2);
  // 발밑 그림자 원 + 팀 고리
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
  blob.rotation.x = -PI / 2;
  blob.position.y = 0.02;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 28), new THREE.MeshBasicMaterial({ color: TEAM_HEX[team], transparent: true, opacity: 0.9 }));
  ring.rotation.x = -PI / 2;
  ring.position.y = 0.03;
  g.add(blob, ring);
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.72, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.25, depthWrite: false }));
  bubble.position.y = 0.6;
  bubble.visible = false;
  const frost = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 24), new THREE.MeshBasicMaterial({ color: 0x74c0fc, transparent: true, opacity: 0.85 }));
  frost.rotation.x = -PI / 2;
  frost.position.y = 0.05;
  frost.visible = false;
  g.add(bubble, frost);
  g.userData = { body: rig, rig, head, eyes, armL, armR, legL, legR, ring, bubble, frost, mat, role: ch.role, legs: k.legL.geos.length > 0, t: Math.random() * 10, kick: 0, flash: 0, blink: 2 + Math.random() * 3, pose: 'idle' };
  return g;
}

// ---------- 움직임 ----------
// 상태: walking(bool), dashing, pose('idle'|'win'|'lose'). 공격·피격은 kickModel/hitModel로 신호만 줌.
export function kickModel(m) {
  if (m) m.userData.kick = 1;
}
export function hitModel(m) {
  if (!m) return;
  m.userData.flash = 1;
  m.userData.squash = 1;
}
export function animateModel(m, dt, { walking = false, dashing = false } = {}) {
  const u = m.userData;
  u.t += dt;
  const t = u.t;
  u.walk = (u.walk || 0) + (walking ? dt * 13 : 0);
  const w = u.walk;
  const R = u.rig;
  // 걷기: 통통 튀며 좌우로 살짝 기울기, 팔다리 흔들기
  const run = walking ? 1 : 0;
  u.run = (u.run || 0) + (run - (u.run || 0)) * Math.min(1, dt * 10);
  const r = u.run;
  const bounce = Math.abs(Math.sin(w)) * 0.09 * r;
  const breathe = Math.sin(t * 2.4) * 0.015 * (1 - r);
  let sq = u.squash || 0;
  u.squash = Math.max(0, sq - dt * 5);
  sq = Math.sin(sq * PI) * 0.25;
  R.position.y = bounce;
  R.scale.set(1 + sq * 0.6 - breathe * 0.5, 1 - sq + breathe + (walking ? (Math.abs(Math.cos(w)) - 0.5) * 0.06 : 0), 1 + sq * 0.6);
  R.rotation.z = Math.sin(w) * 0.07 * r;
  R.rotation.x = dashing ? -0.45 : R.rotation.x * 0.8 + (-0.12 * r) * 0.2;
  const swing = Math.sin(w) * 0.8 * r;
  if (u.legs) {
    u.legL.rotation.x = swing;
    u.legR.rotation.x = -swing;
  } else R.position.y += Math.sin(t * 3) * 0.04; // 다리 없는 캐릭터는 둥실둥실
  // 공격 반동: 오른팔이 앞으로 뻗었다가 돌아옴, 몸이 살짝 뒤로
  u.kick = Math.max(0, u.kick - dt * 5);
  const kick = Math.sin(u.kick * PI);
  u.armR.rotation.x = -swing * 0.8 - kick * 1.3 - (u.role === 'sniper' ? 0.5 : 0.3);
  u.armL.rotation.x = swing * 0.8 - (u.role === 'tank' ? 0.4 : 0);
  u.armR.rotation.z = 0;
  u.armL.rotation.z = 0;
  R.position.z = kick * 0.08;
  u.head.rotation.x = Math.sin(t * 2.4) * 0.03 + kick * 0.15;
  u.head.rotation.z = Math.sin(w) * 0.05 * r;
  // 깜빡이기
  u.blink -= dt;
  if (u.eyes) u.eyes.scale.y = u.blink < 0.12 ? 0.15 : 1;
  if (u.blink < 0) u.blink = 2 + Math.random() * 3;
  // 맞으면 하얗게 번쩍
  u.flash = Math.max(0, u.flash - dt * 6);
  u.mat.emissive.setScalar(u.flash * 0.8);
  // 승리·패배 포즈
  if (u.pose === 'win') {
    const j = Math.abs(Math.sin(t * 6));
    R.position.y = j * 0.25;
    u.armL.rotation.z = -2.6;
    u.armR.rotation.z = 2.6;
    u.armL.rotation.x = u.armR.rotation.x = 0;
    u.head.rotation.x = -0.2;
  } else if (u.pose === 'lose') {
    u.head.rotation.x = 0.45;
    u.armL.rotation.x = u.armR.rotation.x = 0.3;
    R.scale.y = 0.95;
  }
}
