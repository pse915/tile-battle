// 숫자 블록 타일 그림 — 외부 이미지 없이 캔버스로 직접 그림 (독창적 디자인)
// 타일 크기·모양·질감은 타일 배틀과 같은 방식: 상아색 둥근 블록(RoundedBox) + 앞면 CanvasTexture
// 같은 캔버스 그림을 3D 텍스처와 DOM <img>(dataURL)에 같이 씀
import { THREE, roundRect, toonMat } from '../../../shared/table3d.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COLORS, JOKER_KIND, kindNum, kindColor } from './rules.js';

export const TILE_W = 0.7;
export const TILE_H = 1.0;
export const TILE_D = 0.24;
export const TILE_RATIO = TILE_H / TILE_W;

const FACE_W = 256;
const FACE_H = 366;
const FONT = '"Jua", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

// ---------- 꽃 무늬 (색맹 배려: 꽃마다 모양이 다름) ----------
/** 동백: 둥근 꽃잎 5장 / 개나리: 길쭉한 꽃잎 4장(십자) / 수국: 작은 꽃 4송이 마름모 / 제비꽃: 위로 뾰족한 꽃잎 3장(삼각) */
function flowerPass(ctx, c, cx, cy, size, outline) {
  const fill = () => {
    if (outline) ctx.stroke();
    ctx.fill();
  };
  const paint = (v) => (ctx.fillStyle = outline || v);
  const col = COLORS[c].color;
  const r = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  paint(col);
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = size * 0.1;
    ctx.lineJoin = 'round';
  }
  if (c === 0) {
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.42, 0, Math.PI * 2);
      fill();
    }
    paint('#ffd34d');
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
    fill();
  } else if (c === 1) {
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.5, r * 0.24, r * 0.5, 0, 0, Math.PI * 2);
      fill();
      ctx.restore();
    }
    paint('#fff6d0');
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
    fill();
  } else if (c === 2) {
    const pts = [
      [0, -0.55],
      [0.55, 0],
      [0, 0.55],
      [-0.55, 0],
    ];
    for (const [x, y] of pts) {
      ctx.save();
      ctx.translate(x * r, y * r);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.17, r * 0.13, r * 0.19, 0, 0, Math.PI * 2);
        fill();
      }
      ctx.restore();
    }
    paint('rgba(255,255,255,.85)');
    for (const [x, y] of pts) {
      ctx.beginPath();
      ctx.arc(x * r, y * r, r * 0.07, 0, Math.PI * 2);
      fill();
    }
  } else {
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(r * 0.55, -r * 0.45, 0, -r * 0.98);
      ctx.quadraticCurveTo(-r * 0.55, -r * 0.45, 0, 0);
      fill();
      ctx.restore();
    }
    paint('#fff');
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
    fill();
  }
  ctx.restore();
}

/** outline 색을 주면 꽃 모양 그대로 두꺼운 테두리를 먼저 그림 (카툰) */
export function drawFlower(ctx, c, cx, cy, size, outline = null) {
  if (outline) flowerPass(ctx, c, cx, cy, size, outline);
  flowerPass(ctx, c, cx, cy, size, null);
}

/** 새싹(조커): 흙더미에서 올라온 떡잎 두 장 */
export function drawSprout(ctx, cx, cy, size) {
  const s = size / 100;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#8a5a35';
  ctx.beginPath();
  ctx.ellipse(0, 38 * s, 42 * s, 13 * s, 0, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = '#3f9a3a';
  ctx.lineWidth = 7 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 34 * s);
  ctx.quadraticCurveTo(-4 * s, 5 * s, 2 * s, -14 * s);
  ctx.stroke();
  const leaf = (dir) => {
    ctx.save();
    ctx.translate(2 * s, -14 * s);
    ctx.scale(dir, 1);
    ctx.fillStyle = dir > 0 ? '#5cc24f' : '#48ad3e';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(10 * s, -30 * s, 40 * s, -34 * s, 46 * s, -20 * s);
    ctx.bezierCurveTo(40 * s, -2 * s, 14 * s, 6 * s, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath();
    ctx.moveTo(4 * s, -3 * s);
    ctx.quadraticCurveTo(22 * s, -16 * s, 40 * s, -19 * s);
    ctx.stroke();
    ctx.restore();
  };
  leaf(1);
  leaf(-1);
  ctx.restore();
}

/** 새싹 친구(조커): 동그란 얼굴 + 머리 위 떡잎 두 장 — 우리 게임 오리지널 */
function drawBuddy(ctx, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  // 떡잎
  ctx.strokeStyle = '#2f7a2b';
  ctx.lineWidth = r * 0.12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.95);
  ctx.lineTo(0, -r * 1.25);
  ctx.stroke();
  for (const d of [1, -1]) {
    ctx.save();
    ctx.translate(0, -r * 1.22);
    ctx.scale(d, 1);
    ctx.fillStyle = d > 0 ? '#5cc24f' : '#43a63a';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(r * 0.15, -r * 0.5, r * 0.7, -r * 0.55, r * 0.78, -r * 0.3);
    ctx.bezierCurveTo(r * 0.65, 0, r * 0.25, r * 0.08, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  // 얼굴
  ctx.fillStyle = '#ffd84d';
  ctx.strokeStyle = '#1f2430';
  ctx.lineWidth = r * 0.12;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1f2430';
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(d * r * 0.36, -r * 0.15, r * 0.11, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,120,120,.6)';
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(d * r * 0.6, r * 0.2, r * 0.15, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#1f2430';
  ctx.lineWidth = r * 0.1;
  ctx.beginPath();
  ctx.arc(0, r * 0.12, r * 0.36, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.restore();
}

/** 타일 앞면: 흰 둥근 사각 + 크고 굵은 숫자 + 아래 작은 원 안의 꽃 모양(색맹 배려) */
export function drawFace(ctx, kind, w = FACE_W, h = FACE_H) {
  ctx.save();
  ctx.scale(w / FACE_W, h / FACE_H);
  // 옆면 그림자 띠 → 흰 앞면
  ctx.fillStyle = '#c9ccd6';
  ctx.fillRect(0, 0, FACE_W, FACE_H);
  ctx.fillStyle = '#e9ebf1';
  roundRect(ctx, 6, 6, FACE_W - 12, FACE_H - 12, 34);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, 10, 8, FACE_W - 20, FACE_H - 26, 30);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (kind >= JOKER_KIND) {
    drawBuddy(ctx, FACE_W / 2, 214, 78);
  } else {
    const c = kindColor(kind);
    const n = kindNum(kind);
    const col = COLORS[c].color;
    // 크고 굵은 숫자 (같은 색 테두리로 획을 두껍게)
    ctx.font = `bold ${n >= 10 ? 156 : 184}px ${FONT}`;
    if (n >= 10) {
      ctx.save();
      ctx.translate(FACE_W / 2, 0);
      ctx.scale(0.86, 1);
      ctx.translate(-FACE_W / 2, 0);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 9;
    ctx.strokeText(String(n), FACE_W / 2, 140);
    ctx.fillStyle = col;
    ctx.fillText(String(n), FACE_W / 2, 140);
    if (n >= 10) ctx.restore();
    // 6과 9 헷갈리지 않게 밑줄
    if (n === 6 || n === 9) {
      roundRect(ctx, FACE_W / 2 - 36, 222, 72, 11, 5);
      ctx.fill();
    }
    // 아래쪽 작은 원 + 꽃 모양 (모양으로도 색 구분)
    ctx.fillStyle = COLORS[c].light;
    ctx.beginPath();
    ctx.arc(FACE_W / 2, 284, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 5;
    ctx.stroke();
    drawFlower(ctx, c, FACE_W / 2, 284, 56);
  }
  ctx.restore();
}

/** 뒷면: 초록 격자 울타리 + 가운데 꽃 문양 */
export function drawBack(ctx, w = FACE_W, h = FACE_H) {
  ctx.save();
  ctx.scale(w / FACE_W, h / FACE_H);
  ctx.fillStyle = '#2e2a52';
  ctx.fillRect(0, 0, FACE_W, FACE_H);
  ctx.fillStyle = '#58b86a';
  roundRect(ctx, 12, 12, FACE_W - 24, FACE_H - 24, 30);
  ctx.fill();
  ctx.save();
  roundRect(ctx, 12, 12, FACE_W - 24, FACE_H - 24, 30);
  ctx.clip();
  ctx.strokeStyle = '#6fcb7e';
  ctx.lineWidth = 10;
  for (let x = -FACE_H; x < FACE_W + FACE_H; x += 56) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + FACE_H, FACE_H);
    ctx.moveTo(x + FACE_H, 0);
    ctx.lineTo(x, FACE_H);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#fffaf0';
  ctx.beginPath();
  ctx.arc(FACE_W / 2, FACE_H / 2, 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2e2a52';
  ctx.lineWidth = 8;
  ctx.stroke();
  // 네 가지 꽃이 한 송이씩
  [0, 1, 2, 3].forEach((c, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 2;
    drawFlower(ctx, c, FACE_W / 2 + Math.cos(a) * 32, FACE_H / 2 + Math.sin(a) * 32, 40, '#2e2a52');
  });
  ctx.restore();
}

// ---------- DOM 이미지 (dataURL 캐시) ----------
const urlCache = new Map();
function canvasUrl(key, draw, w, h) {
  if (!urlCache.has(key)) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    urlCache.set(key, c.toDataURL());
  }
  return urlCache.get(key);
}
/** 종류(0~52) → 앞면 그림 주소 */
export const faceUrl = (kind) => canvasUrl('f' + kind, (ctx, w, h) => drawFace(ctx, Number(kind), w, h), 160, 229);
export const backUrl = () => canvasUrl('back', drawBack, 160, 229);

// ---------- 3D ----------
let geometry = null;
let bodyMat = null;
let backMat = null;

function makeTexture(draw) {
  const c = document.createElement('canvas');
  c.width = FACE_W;
  c.height = FACE_H;
  draw(c.getContext('2d'), FACE_W, FACE_H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function shared() {
  if (geometry) return;
  geometry = new RoundedBoxGeometry(TILE_W, TILE_H, TILE_D, 3, 0.07);
  bodyMat = toonMat(0xeef0f5);
  backMat = toonMat(0xffffff, { map: makeTexture(drawBack) });
}

/** 양쪽 모두 뒷면인 타일 (남의 받침대, 뽑을 더미) */
export function backMesh() {
  shared();
  const m = new THREE.Mesh(geometry, [bodyMat, bodyMat, bodyMat, bodyMat, backMat, backMat]);
  m.castShadow = true;
  return m;
}

// ---------- 앞면 타일: 아틀라스 텍스처 한 장 + 종류별 공유 지오메트리 (타일 하나 = 그리기 1번) ----------
// 칸 크기: 고해상도 앞면(256×366) + 위아래 여백. 8칸 × 7줄 = 앞면 53종 + 뒷면 1
const CELL_W = 256;
const CELL_H = 384;
const COLS = 8;
const ROWS = 7;
const BACK_CELL = 53;
let atlasMat = null;
const kindGeos = new Map();

function atlas() {
  if (atlasMat) return atlasMat;
  const c = document.createElement('canvas');
  c.width = CELL_W * COLS;
  c.height = CELL_H * ROWS;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c9ccd6';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let k = 0; k <= BACK_CELL; k++) {
    const x = (k % COLS) * CELL_W;
    const y = Math.floor(k / COLS) * CELL_H + (CELL_H - FACE_H) / 2;
    ctx.save();
    ctx.translate(x, y);
    if (k === BACK_CELL) drawBack(ctx);
    else drawFace(ctx, k);
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  atlasMat = toonMat(0xffffff, { map: t });
  return atlasMat;
}

/** 칸 k의 앞면 영역 uv (아틀라스는 위가 v=1) */
function cellUv(k) {
  const W = CELL_W * COLS;
  const H = CELL_H * ROWS;
  const x0 = ((k % COLS) * CELL_W) / W;
  const x1 = ((k % COLS) * CELL_W + FACE_W) / W;
  const top = Math.floor(k / COLS) * CELL_H + (CELL_H - FACE_H) / 2;
  return { x0, x1, v1: 1 - top / H, v0: 1 - (top + FACE_H) / H };
}

/** 종류별 지오메트리: 앞(+z)은 그 종류 칸, 뒤(-z)는 뒷면 칸, 옆은 회색 한 점 → 재질 하나로 합침 */
function kindGeo(kind) {
  if (kindGeos.has(kind)) return kindGeos.get(kind);
  shared();
  const g = geometry.clone();
  const uv = g.attributes.uv;
  const front = cellUv(kind);
  const back = cellUv(BACK_CELL);
  const side = { u: 2 / (CELL_W * COLS), v: 1 - 2 / (CELL_H * ROWS) };
  const done = new Set();
  for (const grp of g.groups) {
    for (let i = grp.start; i < grp.start + grp.count; i++) {
      const vi = g.index ? g.index.getX(i) : i;
      if (done.has(vi)) continue;
      done.add(vi);
      const u = uv.getX(vi);
      const v = uv.getY(vi);
      if (grp.materialIndex === 4) uv.setXY(vi, front.x0 + u * (front.x1 - front.x0), front.v0 + v * (front.v1 - front.v0));
      else if (grp.materialIndex === 5) uv.setXY(vi, back.x0 + u * (back.x1 - back.x0), back.v0 + v * (back.v1 - back.v0));
      else uv.setXY(vi, side.u, side.v);
    }
  }
  uv.needsUpdate = true;
  g.clearGroups();
  kindGeos.set(kind, g);
  return g;
}

/** 앞면 타일 (앞면이 +z). 같은 종류끼리 지오메트리, 모든 타일이 재질 하나를 같이 씀 */
export function tileMesh(kind) {
  const m = new THREE.Mesh(kindGeo(kind), atlas());
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
