// 경주 유적과 길가 시설물. 모두 코드로 빚은 모양이고 재질별로 합쳐서 그림
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, canvasTex, BUMP } from './gfx.js';
import { rng } from './course.js';
import { PLACES, LAKE_Y } from './maps/gyeongju.js';

const UP = 'vec3 wn_ = inverseTransformDirection(normal, viewMatrix); totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .58, .26) * uNight * (.55 - .5 * wn_.y) * 1.5;';
const WARM = 'vec3(1., .6, .26)';

export const plain = (color, rough = 0.8, metal = 0, o = {}) => mat({ color, roughness: rough, metalness: metal, ...o }, { color: 'diffuseColor.rgb *= .82 + .3 * texture2D(uNoise, vec2(vW.x + vW.z, vW.y) * .35).r;', emis: UP });
export function materials() {
  const tileTex = canvasTex(64, 64, (c) => {
    const g = c.createLinearGradient(0, 0, 64, 0);
    [[0, '#17191d'], [0.12, '#2b2f35'], [0.3, '#4a5058'], [0.46, '#3a3f46'], [0.58, '#1d2024'], [0.78, '#2a2e34'], [1, '#17191d']].forEach(([a, b]) => g.addColorStop(a, b));
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    c.fillStyle = 'rgba(0,0,0,.38)'; c.fillRect(0, 0, 64, 6);
  });
  const dan = canvasTex(256, 64, (c) => {
    c.fillStyle = '#1f5a4a'; c.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 8; i++) {
      c.fillStyle = ['#b8372a', '#2a4f9a', '#d9962e', '#e9dfc6'][i % 4]; c.beginPath(); c.arc(16 + i * 32, 32, 11, 0, 7); c.fill();
      c.fillStyle = '#12372e'; c.fillRect(i * 32 - 2, 0, 4, 64);
    }
    c.fillStyle = '#7c2a20'; c.fillRect(0, 0, 256, 8); c.fillStyle = '#e0b04a'; c.fillRect(0, 56, 256, 4);
  });
  const win = canvasTex(128, 128, (c) => {
    c.fillStyle = '#f2e6c8'; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = '#4a2a1a'; c.lineWidth = 5;
    for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * 16, 0); c.lineTo(i * 16, 128); c.stroke(); }
    for (const y of [8, 20, 58, 70, 108, 120]) { c.beginPath(); c.moveTo(0, y); c.lineTo(128, y); c.stroke(); }
    c.lineWidth = 12; c.strokeRect(0, 0, 128, 128);
  });
  for (const t of [tileTex, dan, win]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const masonry = (c1, c2, rh, bw, k) => mat({ roughness: 0.93 }, {
    vh: 'varying vec2 vUv2;', v: 'vUv2 = uv;', fh: BUMP + 'varying vec2 vUv2; float mH;',
    color: `vec2 q = vUv2 / vec2(${bw}, ${rh}); float row = floor(q.y); q.x += fract(row * .37) ; vec2 f = fract(q); vec2 id = vec2(floor(q.x), row);
      float rn = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5); vec2 e = min(f, 1. - f) * vec2(${bw}, ${rh}); float mort = smoothstep(.0, .045, min(e.x, e.y));
      float nn = texture2D(uNoise, vUv2 * .4 + rn).r; mH = mort * .8 + nn * .5;
      diffuseColor.rgb = mix(vec3(${c1}), vec3(${c2}), rn * .6 + nn * .4) * (.45 + .55 * mort) * (.75 + .4 * nn);`,
    normal: `normal = bump(normal, mH, ${k} * smoothstep(90., 10., length(vViewPosition)));`, emis: UP,
  });
  return {
    tile: mat({ map: tileTex, roughness: 0.86, metalness: 0, side: THREE.DoubleSide }, { fh: BUMP, color: 'diffuseColor.rgb *= .75 + .5 * texture2D(uNoise, vW.xz * .13).r;', normal: 'normal = bump(normal, diffuseColor.g * 2.2, smoothstep(70., 8., length(vViewPosition)));' }),
    eave: mat({ map: dan, roughness: 0.75, side: THREE.DoubleSide }, { emis: UP }),
    red: plain('#8a2f22', 0.6), wood: plain('#4b3324', 0.75), white: plain('#e6ddca', 0.9), dark: plain('#0c0c0e', 0.6), gold: plain('#c79a45', 0.35, 0.8), brown: plain('#6e4a2c', 0.55, 0.1),
    win: mat({ map: win, roughness: 0.7 }, { emis: `totalEmissiveRadiance += diffuseColor.rgb * ${WARM} * smoothstep(.1, 1., uNight) * 2.6;` }),
    stone: masonry('.46,.43,.38', '.66,.62,.55', '.6', '1.2', '.9'), granite: plain('#bfb6a6', 0.9), brick: masonry('.17,.15,.13', '.34,.28,.23', '.16', '.42', '.8'),
    star: masonry('.5,.45,.38', '.68,.62,.53', '.45', '1.1', '1.'),
    glass: mat({ color: '#7fa3b8', roughness: 0.08, metalness: 0.75 }, { color: 'vec2 gq = vec2(vW.x + vW.z, vW.y) / vec2(1.9, 2.6); vec2 ge = abs(fract(gq) - .5); float fr = step(.465, max(ge.x, ge.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09), fr); float lit_ = step(.62, fract(sin(dot(floor(gq), vec2(12.9, 78.2))) * 43758.5)) * (1. - fr);', emis: `totalEmissiveRadiance += ${WARM} * lit_ * smoothstep(.2, 1., uNight) * .9;` }),
    glow: mat({ color: '#ffcf8a', roughness: 0.6 }, { emis: `totalEmissiveRadiance += ${WARM} * (.1 + 5. * smoothstep(.1, 1., uNight));` }),
  };
}

/** 부품을 모았다가 재질별로 한 덩어리로 합침 */
export class Kit {
  constructor() { this.b = {}; this.m = new THREE.Matrix4(); this.solids = []; }
  at(x, y, z, ry = 0, s = 1) { this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s)); return this; }
  add(k, g) { g = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); (this.b[k] ||= []).push(g.applyMatrix4(this.m)); return this; }
  /** 미터 단위 무늬 좌표를 가진 상자 (y는 바닥 기준) */
  box(k, w, h, d, x = 0, y = 0, z = 0, ry = 0, u = 1) {
    const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / u, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i) + h / 2) / u);
    return this.add(k, g.rotateY(ry).translate(x, y + h / 2, z));
  }
  cyl(k, r0, r1, h, x, y, z, n = 10) { return this.add(k, new THREE.CylinderGeometry(r1, r0, h, n).translate(x, y + h / 2, z)); }
  solid(x, z, r) { const v = new THREE.Vector3(x, 0, z).applyMatrix4(this.m); this.solids.push({ x: v.x, z: v.z, r }); return this; }
  flush(scene, M, shadow = true) {
    for (const [k, l] of Object.entries(this.b)) {
      const g = mergeGeometries(l); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, (M[k] ||= plain(k))); /* '#aabbcc'처럼 색 이름을 그대로 재질로 써도 됨 */ m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m);
    }
    this.b = {};
  }
}

/** 기와지붕. brk: 팔작지붕이 꺾이는 자리(2면 네모난 우진각) */
export function roof(K, w, d, h, y, { lift = 0.9, brk = 0.45, n = 12, ts = 0.42, x = 0, z = 0, ridge = 1 } = {}) {
  const W = w / 2, D = d / 2, bx = W - brk * D;
  const f = (px, pz) => {
    const a = 1 - Math.abs(pz) / D, b = (W - Math.abs(px)) / D, t = Math.max(0, Math.min(a, b < brk - 1e-4 ? b : 1));
    const cx = Math.abs(px) / W, cz = Math.abs(pz) / D;
    return { t, side: b < a && b < brk - 1e-4, e: lift * (cx ** 4 * cz ** 4 + 0.18 * cx ** 6 + 0.12 * cz ** 8) };
  };
  const top = (px, pz) => { const q = f(px, pz); return h * (0.6 * q.t + 0.4 * q.t * q.t) + q.e; };
  const xs = [], zs = [];
  for (let i = 0; i <= n; i++) xs.push(-W + (w * i) / n);
  if (brk < 1) for (const s of [-1, 1]) xs.push(s * bx, s * (bx + 0.02));
  xs.sort((a, b) => a - b);
  const m = 8; for (let j = 0; j <= m; j++) zs.push(-D + (d * j) / m);
  const P = [], U = [], P2 = [], U2 = [];
  const push = (A, B, p, uv) => { A.push(...p); B.push(...uv); };
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < m; j++) {
    const c = [[xs[i], zs[j]], [xs[i], zs[j + 1]], [xs[i + 1], zs[j]], [xs[i + 1], zs[j + 1]]], mid = f((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2);
    const diag = (xs[i] + xs[i + 1]) * (zs[j] + zs[j + 1]) > 0 ? [0, 1, 2, 2, 1, 3] : [0, 1, 3, 0, 3, 2];
    for (const k of diag) { const [a, b] = c[k]; push(P, U, [a, top(a, b), b], mid.side ? [b / ts, a / ts] : [a / ts, b / ts]); }
    for (const k of [...diag].reverse()) { const [a, b] = c[k], q = f(a, b); push(P2, U2, [a, q.e + h * 0.34 * Math.min(q.t, 0.6) - 0.24, b], mid.side ? [b / 3, a / 1.5] : [a / 3, b / 1.5]); }
  }
  const edge = (a, b) => { const t1 = top(...a), t2 = top(...b), e1 = f(...a).e - 0.24, e2 = f(...b).e - 0.24; for (const q of [[a, t1], [a, e1], [b, t2], [b, t2], [a, e1], [b, e2]]) push(P2, U2, [q[0][0], q[1], q[0][1]], [(q[0][0] + q[0][1]) / 3, q[1]]); };
  for (let i = 0; i < xs.length - 1; i++) (edge([xs[i], D], [xs[i + 1], D]), edge([xs[i + 1], -D], [xs[i], -D]));
  for (let j = 0; j < m; j++) (edge([W, zs[j + 1]], [W, zs[j]]), edge([-W, zs[j]], [-W, zs[j + 1]]));
  for (const [k, A, B] of [['tile', P, U], ['eave', P2, U2]]) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B, 2)); g.computeVertexNormals();
    K.add(k, g.translate(x, y, z));
  }
  if (!ridge) return K;
  const bar = (a, b, r) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), g = new THREE.BoxGeometry(r, r * 1.3, l + r * 0.5);
    g.applyMatrix4(new THREE.Matrix4().lookAt(A, B, new THREE.Vector3(0, 1, 0))).translate((A.x + B.x) / 2 + x, (A.y + B.y) / 2 + y + r * 0.3, (A.z + B.z) / 2 + z); K.add('tile', g);
  };
  const r = Math.min(0.42, h * 0.11), q = Math.min(brk, W / D);
  if (bx > 0.3) bar([-bx - 0.2, h, 0], [bx + 0.2, h, 0], r * 1.25);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    let pv = null;
    for (let i = 0; i <= 4; i++) { const t = (q * i) / 4, c = [sx * (W - t * D), 0, sz * D * (1 - t)]; c[1] = top(c[0] * 0.9999, c[2]); if (pv) bar(pv, c, r); pv = c; }
    if (brk < 1) bar([sx * bx, h * (0.6 * brk + 0.4 * brk * brk), sz * D * (1 - brk)], [sx * bx, h, 0], r * 0.8);
  }
  return K;
}

/** 기둥·창호·단청을 갖춘 전각 */
export function hall(K, w, d, h, { base = 0.8, rh = 0, bays = 3, over = 1.6, open = false, y = 0, x = 0, z = 0, col = 'red', two = false, pass = 0 } = {}) {
  rh ||= d * 0.36;
  if (base) (K.box('stone', w + 2.4, base, d + 2.4, x, y, z));
  const Y = y + base, dz = Math.max(1, Math.round(d / (w / bays)));
  for (let i = 0; i <= bays; i++) for (let j = 0; j <= dz; j++) {
    if (i > 0 && i < bays && j > 0 && j < dz) continue;
    const cx = -w / 2 + (w * i) / bays, cz = -d / 2 + (d * j) / dz;
    if (pass && Math.abs(cx) < pass) continue;
    K.cyl(col, 0.24, 0.2, h, x + cx, Y, z + cz, 8);
  }
  if (!open) {
    const iw = w - 0.5, id = d - 0.5;
    K.box('win', iw, h * 0.74, id, x, Y + h * 0.04, z, 0, 2.2); K.box('white', iw - 0.04, h * 0.2, id - 0.04, x, Y + h * 0.78, z);
  }
  K.box('eave', w + 0.5, 0.55, d + 0.5, x, Y + h - 0.2, z, 0, 2);
  K.box('eave', w + 1.3, 0.35, d + 1.3, x, Y + h + 0.3, z, 0, 2);
  roof(K, w + over * 2, d + over * 2, rh, Y + h + 0.75, { x, z, lift: 0.55 + over * 0.25 });
  if (two) {
    const w2 = w * 0.8, d2 = d * 0.74, y2 = Y + h + 0.75 + rh * 0.42;
    K.box('win', w2, h * 0.7, d2, x, y2, z, 0, 2.2);
    for (let i = 0; i <= bays; i++) for (const s of [-1, 1]) K.cyl(col, 0.2, 0.2, h * 0.75, x - w2 / 2 + (w2 * i) / bays, y2, z + (s * d2) / 2, 8);
    K.box('eave', w2 + 0.9, 0.5, d2 + 0.9, x, y2 + h * 0.7, z, 0, 2);
    roof(K, w2 + over * 2, d2 + over * 2, rh * 0.9, y2 + h * 0.7 + 0.5, { x, z, lift: 0.5 + over * 0.25 });
  }
  return K;
}
export const wall = (K, x0, z0, x1, z1, g, h = 1.7) => {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 6)), a = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = g(x, z) - 0.25;
    K.at(x, y, z, a); K.box('stone', 0.5, h, L / n + 0.1);
    K.add('tile', new THREE.CylinderGeometry(0.02, 0.62, 0.42, 4, 1).rotateY(Math.PI / 4).scale(1, 1, (L / n + 0.2) / 0.88).translate(0, h + 0.2, 0));
    for (let q = -2.5; q <= 2.5; q += 1.25) K.solid(0, q, 0.6);
  }
};

export function buildLandmarks(scene, world, onStep) {
  const M = materials(), P = Object.fromEntries(PLACES.map((p) => [p.id, p])), gy = (x, z) => world.heightAt(x, z), solids = [], K = new Kit();
  const done = () => { solids.push(...K.solids); K.solids = []; K.flush(scene, M); };

  // ---- 첨성대 (잘 보이게 1.6배) ----
  {
    const p = P.cheomseongdae; K.at(p.x, gy(p.x, p.z) - 0.1, p.z, 0, 1.6).solid(0, 0, 5);
    K.box('star', 5.6, 0.4, 5.6); K.box('star', 5.2, 0.4, 5.2, 0, 0.4);
    const prof = [], rr = [2.55, 2.53, 2.48, 2.4, 2.3, 2.17, 2.02, 1.87, 1.74, 1.62, 1.54, 1.5, 1.49, 1.5];
    rr.forEach((r, i) => prof.push(new THREE.Vector2(r, 0.8 + (i / (rr.length - 1)) * 7.7)));
    const g = new THREE.LatheGeometry(prof, 40), uv = g.attributes.uv, q = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 13, q.getY(i));
    K.add('star', g);
    K.box('star', 3.3, 0.3, 0.42, 0, 8.5, 1.1); K.box('star', 3.3, 0.3, 0.42, 0, 8.5, -1.1); K.box('star', 0.42, 0.3, 3.3, 1.1, 8.8, 0); K.box('star', 0.42, 0.3, 3.3, -1.1, 8.8, 0);
    for (const s of [-1, 1]) (K.box('star', 1.2, 1.15, 0.3, 0, 4.1, s * 2.02), K.box('dark', 0.85, 0.85, 0.12, 0, 4.25, s * 2.14));
    K.at(p.x, 0, p.z);
    for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283; K.at(p.x + Math.cos(a) * 15, gy(p.x + Math.cos(a) * 15, p.z + Math.sin(a) * 15), p.z + Math.sin(a) * 15, -a); K.box('wood', 0.16, 0.9, 0.16); K.box('wood', 0.07, 0.08, 3.4, 0, 0.7); }
    done();
  }
  // ---- 동궁과 월지 ----
  for (const [x, z, a, w, d] of [[-1004, 112, 1.35, 17, 9], [-966, 154, 0.35, 13, 9], [-900, 148, -0.55, 12, 9]]) {
    K.at(x, 40, z, a); K.box('stone', w + 5, 2.6, d + 5, 0, -2.2, 0); hall(K, w, d, 3.9, { bays: 5, y: 0.2, base: 0.6, open: true, over: 2 });
    K.box('glow', w - 2.5, 0.12, d - 2.5, 0, 4.3); K.box('red', w, 0.14, 0.12, 0, 1.6, d / 2); K.box('red', w, 0.14, 0.12, 0, 1.6, -d / 2); K.solid(0, 0, 8);
  }
  done(); onStep(0.2);
  // ---- 대릉원 담장과 문 ----
  wall(K, -1640, 4, -1476, 4, gy); wall(K, -1450, 4, -1290, 4, gy);
  K.at(-1463, gy(-1463, 4) - 0.2, 4); hall(K, 14, 6, 4, { base: 0.4, open: true, over: 1.6 }); K.solid(-6, 0, 1); K.solid(6, 0, 1);
  // ---- 분황사 모전석탑 ----
  {
    const p = P.bunhwangsa; K.at(p.x, gy(p.x, p.z) - 0.2, p.z, 0.15).solid(0, 0, 8.5);
    K.box('stone', 14.5, 1.2, 14.5);
    let y = 1.2;
    [[7.4, 3.6], [6.2, 1.5], [5.3, 1.3]].forEach(([w, h], i) => {
      K.box('brick', w, h, w, 0, y); if (!i) for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { K.box('dark', a ? 0.1 : 1.5, 2, a ? 1.5 : 0.1, a * 3.72, y + 0.1, b * 3.72); for (const s of [-1, 1]) K.box('granite', a ? 0.5 : 0.35, 2.1, a ? 0.35 : 0.5, a * 3.8 + (a ? 0 : s), y, b * 3.8 + (a ? s : 0)); }
      y += h;
      for (let k = 0; k < 6; k++) K.box('brick', w + 0.35 + k * 0.42, 0.19, w + 0.35 + k * 0.42, 0, y + k * 0.18);
      y += 1.08;
      for (let k = 0; k < 9; k++) K.box('brick', w + 2.1 - k * 0.3, 0.17, w + 2.1 - k * 0.3, 0, y + k * 0.16);
      y += 1.4;
    });
    K.box('granite', 1.6, 0.7, 1.6, 0, y); K.add('granite', new THREE.SphereGeometry(0.75, 12, 8).translate(0, y + 1, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { K.box('granite', 0.8, 1.1, 1.2, sx * 6.2, 1.2, sz * 6.2); K.add('granite', new THREE.SphereGeometry(0.5, 8, 6).translate(sx * 6.2, 2.5, sz * 6.7)); }
    done();
  }
  // ---- 황룡원 중도타워 ----
  {
    const p = P.hwangnyongwon; K.at(p.x, gy(p.x, p.z) - 0.4, p.z, 0.2).solid(0, 0, 21);
    K.box('stone', 40, 2.4, 40); let y = 2.4;
    for (let i = 0; i < 9; i++) {
      const w = 25 - i * 1.75, h = i ? 3.5 : 5.4;
      K.box('win', w, h, w, 0, y, 0, 0, 3.4);
      for (let q = 0; q <= 5; q++) for (const s of [-1, 1]) { const c = -w / 2 + (w * q) / 5; K.box('brown', 0.5, h, 0.5, c, y, (s * w) / 2); K.box('brown', 0.5, h, 0.5, (s * w) / 2, y, c); }
      K.box('brown', w + 2, 0.5, w + 2, 0, y + h - 0.1); roof(K, w + 8.4, w + 8.4, 2.7, y + h + 0.45, { brk: 2, lift: 1.5, n: 10, ts: 0.8 });
      y += h + 2.6;
    }
    K.cyl('gold', 0.5, 0.12, 12, 0, y + 0.4, 0, 8); for (let i = 0; i < 7; i++) K.cyl('gold', 1.5 - i * 0.16, 1.5 - i * 0.16, 0.2, 0, y + 2.4 + i * 1.1, 0, 14);
    done();
  }
  onStep(0.4);
  // ---- 경주타워: 유리 건물을 9층 목탑 모양으로 비움 ----
  {
    const p = P.tower, s = new THREE.Shape([[-21, 0], [21, 0], [21, 82], [-21, 82]].map((a) => new THREE.Vector2(...a))), L = [], R = [];
    let y = 1.5; R.push([9, y]);
    for (let i = 0; i < 9; i++) { const w = 8.8 - i * 0.62, h = i ? 4 : 6; R.push([w, y], [w, y + h], [w + 3.4, y + h + 0.4], [w + 0.2, y + h + 2.2]); y += h + 2.2; }
    R.push([0.7, y + 1], [0.4, y + 9]);
    for (const [a, b] of R) L.unshift([-a, b]);
    s.holes.push(new THREE.Path([...R, ...L].map((a) => new THREE.Vector2(...a))));
    K.at(p.x, gy(p.x, p.z) - 0.5, p.z, 1.15).solid(-15, 0, 9).solid(15, 0, 9);
    K.add('glass', new THREE.ExtrudeGeometry(s, { depth: 14, bevelEnabled: false }).translate(0, 0, -7)); K.box('granite', 54, 1.4, 28, 0, -0.9);
    done();
  }
  // ---- 월정교 ----
  {
    K.at(-1290, 44, 385);
    for (const z of [-24, -8, 8, 24]) { K.box('stone', 22, 9.4, 3.4, 0, -10.2, z); K.add('stone', new THREE.CylinderGeometry(1.7, 1.7, 9.4, 3).rotateY(Math.PI / 2).translate(-11.4, -5.5, z)); }
    K.box('wood', 20, 0.7, 70, 0, -0.95, 0, 0, 2);
    for (let z = -31; z <= 31; z += 4.43) for (const s of [-1, 1]) { K.cyl('red', 0.3, 0.27, 5.6, s * 8.55, -0.2, z, 8); K.cyl('red', 0.26, 0.24, 5.6, s * 9.8, -0.2, z, 6); K.box('eave', 0.35, 0.5, 4.5, s * 8.55, 5.1, z, 0, 2); K.box('red', 0.14, 0.14, 4.4, s * 8.55, 0.95, z); K.box('red', 0.14, 0.14, 4.4, s * 8.55, 0.45, z); }
    for (let z = -31; z <= 31; z += 4.43) { K.box('eave', 17.4, 0.5, 0.4, 0, 5.4, z, 0, 2); K.box('glow', 0.5, 0.5, 0.5, 0, 4.6, z); }
    K.m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)); roof(K, 66, 22.5, 4.4, 5.9, { brk: 0.02, lift: 0.4, n: 16 });
    for (const s of [-1, 1]) {
      K.at(-1290, 43.9, 385 + s * 37.5);
      hall(K, 23, 9.5, 6.2, { base: 0, bays: 4, open: true, over: 2.2, two: true, pass: 8.2, rh: 3.6 });
      for (const q of [-1, 1]) K.box('stone', 2.6, 2, 10.5, q * 10.2, -0.6, 0);
    }
    done();
  }
  onStep(0.55);
  // ---- 불국사 ----
  {
    const p = P.bulguksa; K.at(p.x, gy(p.x, p.z) - 0.2, p.z - 10, 0.08);
    K.box('stone', 92, 5.2, 62, 0, 0, 28); for (let i = -44; i <= 44; i += 2.2) K.solid(i, -3, 1.4);
    for (const [x, w] of [[0, 7], [-27, 5]]) { for (let i = 0; i < 13; i++) K.box('granite', w, 0.4, 0.75, x, i * 0.4, -12.6 + i * 0.75); for (const s of [-1, 1]) K.add('granite', new THREE.BoxGeometry(0.45, 0.55, 11.2).rotateX(-0.49).translate(x + (s * w) / 2, 3.2, -7.8)); }
    hall(K, 13, 7, 4, { y: 5.2, z: 1.5, base: 0.5 }); hall(K, 10, 7, 4, { y: 5.2, x: -27, z: 1.5, base: 0.5 });
    for (const [x, w] of [[-13.6, 14], [14.5, 15], [-38, 11]]) hall(K, w, 4, 3.2, { y: 5.2, x, z: 1, base: 0.2, bays: 5, over: 1 });
    hall(K, 7, 7, 4.4, { y: 5.2, x: 27, z: 0.5, base: 0.5, two: true }); hall(K, 10, 4, 3.2, { y: 5.2, x: 38, z: 1, base: 0.2, over: 1 });
    hall(K, 22, 14, 5.6, { y: 5.2, z: 42, base: 1.4, bays: 5, over: 2.6 });
    // 석가탑
    let y = 5.2; const g = 'granite', sx = 12;
    K.box(g, 5, 0.5, 5, sx, y, 20); K.box(g, 4.2, 1.1, 4.2, sx, y + 0.5, 20); K.box(g, 4.6, 0.3, 4.6, sx, y + 1.6, 20); K.box(g, 3.6, 1.2, 3.6, sx, y + 1.9, 20); K.box(g, 4, 0.3, 4, sx, y + 3.1, 20); y += 3.4;
    [[2.5, 1.8], [2.1, 0.85], [1.8, 0.8]].forEach(([w, h]) => { K.box(g, w, h, w, sx, y, 20); y += h; for (let k = 0; k < 4; k++) K.box(g, w + 0.3 + k * 0.28, 0.12, w + 0.3 + k * 0.28, sx, y + k * 0.11, 20); K.add(g, new THREE.CylinderGeometry(w * 0.72, w * 0.72 + 1.05, 0.5, 4).rotateY(Math.PI / 4).translate(sx, y + 0.72, 20)); y += 0.95; });
    K.cyl(g, 0.24, 0.1, 2.6, sx, y, 20, 8); for (let i = 0; i < 5; i++) K.cyl(g, 0.5 - i * 0.06, 0.5 - i * 0.06, 0.14, sx, y + 0.4 + i * 0.36, 20, 10);
    // 다보탑
    y = 5.2; const tx = -12;
    K.box(g, 6.4, 1.7, 6.4, tx, y, 20); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let i = 0; i < 5; i++) K.box(g, a ? 0.5 : 2, 1.7 - i * 0.34, a ? 2 : 0.5, tx + a * (3.4 + i * 0.4), y, 20 + b * (3.4 + i * 0.4));
    y += 1.7; for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(g, 0.65, 2.3, 0.65, tx + a * 1.9, y, 20 + b * 1.9); K.box(g, 1.1, 2.3, 1.1, tx, y, 20); y += 2.3;
    K.box(g, 5.6, 0.35, 5.6, tx, y, 20); K.box(g, 4.4, 0.25, 4.4, tx, y + 0.35, 20); y += 0.6; for (let i = 0; i < 4; i++) K.box(g, 3.6, 0.1, 0.1, tx, y + 0.6, 20 + (i < 2 ? -1.7 : 1.7));
    K.cyl(g, 1.1, 1.1, 1.1, tx, y, 20, 8); K.cyl(g, 1.75, 1.6, 0.2, tx, y + 1.1, 20, 8); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; K.cyl(g, 0.1, 0.1, 1.1, tx + Math.cos(a) * 1.2, y + 1.3, 20 + Math.sin(a) * 1.2, 5); } K.cyl(g, 0.7, 0.9, 1.1, tx, y + 1.3, 20, 8);
    K.cyl(g, 2.5, 1.5, 0.5, tx, y + 2.4, 20, 8); K.cyl(g, 0.3, 0.12, 2.6, tx, y + 2.9, 20, 8); for (let i = 0; i < 5; i++) K.cyl(g, 0.6 - i * 0.07, 0.6 - i * 0.07, 0.15, tx, y + 3.3 + i * 0.34, 20, 10);
    done();
  }
  onStep(0.7);
  // ---- 한옥 마을 ----
  {
    const cells = new Map();
    world.houses.forEach((h) => { const k = Math.floor(h[0] / 350) + ',' + Math.floor(h[1] / 350); (cells.get(k) || cells.set(k, []).get(k)).push(h); });
    const r = rng(8);
    for (const C of cells.values()) {
      for (const [x, z, a, w] of C) {
        const d = 5.6, h = 2.7; K.at(x, gy(x, z) - 0.15, z, a).solid(0, 0, w * 0.42);
        K.box('stone', w + 1, 0.6, d + 1); K.box('white', w, h, d, 0, 0.6); K.box('stone', w + 0.06, 0.8, d + 0.06, 0, 0.6);
        const n = Math.round(w / 2.6); for (let i = 0; i <= n; i++) for (const s of [-1, 1]) K.box('wood', 0.24, h, 0.24, -w / 2 + (w * i) / n, 0.6, (s * d) / 2);
        for (let i = 0; i < n; i++) if (r() < 0.7) for (const s of [-1, 1]) K.box('win', w / n - 0.7, 1.7, 0.08, -w / 2 + (w * (i + 0.5)) / n, 1.1, s * (d / 2 + 0.05), 0, 1.6);
        K.box('wood', w + 0.4, 0.3, d + 0.4, 0, 0.6 + h); roof(K, w + 2.6, d + 2.6, 2.2, 3.6, { n: 6, lift: 0.6 });
      }
      done();
    }
  }
  onStep(0.85);
  roadside(scene, world, M, K); done();
  const fun = buildFun(scene, world);
  onStep(1);
  return { solids, update: fun };
}

/** 출발 문, 오방색 깃발, 급커브 표지 */
function roadside(scene, world, M, K) {
  const sign = canvasTex(1024, 160, (c) => {
    c.fillStyle = '#1d3f36'; c.fillRect(0, 0, 1024, 160); c.strokeStyle = '#d7a945'; c.lineWidth = 10; c.strokeRect(10, 10, 1004, 140);
    c.fillStyle = '#f6e3b0'; c.font = '104px Jua, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('그랑프리', 512, 84);
  });
  const signM = mat({ map: sign, roughness: 0.5, emissiveMap: sign, emissive: '#ffffff', emissiveIntensity: 0.35 });
  const flags = [], gates = [];
  world.paths.forEach((p) => {
    if (gates.some((g) => Math.hypot(g[0] - p.x[0], g[1] - p.z[0]) < 30)) return;
    gates.push([p.x[0], p.z[0]]);
    const a = Math.atan2(p.tx[0], p.tz[0]);
    K.at(p.x[0], p.y[0] - 0.1, p.z[0], a);
    for (const s of [-1, 1]) { K.box('stone', 1.5, 1.2, 1.5, s * 9.6); K.cyl('red', 0.5, 0.42, 8.6, s * 9.6, 1, 0, 12); K.solid(s * 9.6, 0, 1); }
    K.box('eave', 21, 0.8, 0.9, 0, 7.6, 0, 0, 2); K.box('eave', 21.5, 1, 1.4, 0, 9.3, 0, 0, 2); roof(K, 25, 5, 2.1, 10.4, { lift: 1.1, n: 14 });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 1.35), signM); m.position.set(p.x[0] + p.tx[0] * s * 0.75, p.y[0] + 8.75, p.z[0] + p.tz[0] * s * 0.75); m.rotation.y = a + (s > 0 ? 0 : Math.PI); scene.add(m); }
    for (let i = -60; i <= 60; i += 6) for (const s of [-1, 1]) { const q = (i + p.n) % p.n; if (Math.abs(i) > 2) flags.push([p.x[q] + p.nx[q] * s * 9.3, p.y[q], p.z[q] + p.nz[q] * s * 9.3, Math.atan2(p.tx[q], p.tz[q]), flags.length % 5]); }
  });
  const o = new THREE.Object3D(), col = new THREE.Color();
  const cloth = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 3.4, 4, 5).translate(0.6, 4.1, 0), mat({ roughness: 0.8, side: THREE.DoubleSide }, { v: 'vec3 ip = instanceMatrix[3].xyz; transformed.z += sin(position.x * 3. - uTime * 5. + ip.x + ip.z) * .16 * position.x; transformed.x -= .06 * position.x;' }), flags.length);
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.05, 6, 6).translate(0, 3, 0), M.wood, flags.length);
  flags.forEach((f, i) => { o.position.set(f[0], f[1] - 0.1, f[2]); o.rotation.y = f[3]; o.updateMatrix(); cloth.setMatrixAt(i, o.matrix); pole.setMatrixAt(i, o.matrix); cloth.setColorAt(i, col.set(['#2357b5', '#c62f28', '#e8b21f', '#f2efe6', '#24262c'][f[4]])); });
  cloth.frustumCulled = pole.frustumCulled = false; cloth.castShadow = true; scene.add(cloth, pole);

  chevrons(scene, world);
}
/** 급한 굽이 바깥쪽 화살표 표지 */
export function chevrons(scene, world) {
  const o = new THREE.Object3D(), ch = canvasTex(128, 128, (c) => { c.fillStyle = '#e9b50c'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#111'; c.beginPath(); [[30, 12], [66, 12], [104, 64], [66, 116], [30, 116], [66, 64]].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill(); });
  const spots = [];
  for (const r of world.roads) for (let s = r.from; s < r.to; s += 6) {
    const p = r.path, i = s % p.n, k = p.k[i];
    if (Math.abs(k) < 1 / 75 || p.kind?.[i] === 2) continue;
    const sg = k > 0 ? -1 : 1, x = p.x[i] + p.nx[i] * sg * 9.4, z = p.z[i] + p.nz[i] * sg * 9.4; // 굽은 바깥쪽
    if (world.roadDist(x, z) < 8) continue;
    spots.push([x, p.y[i] + 1.35, z, Math.atan2(p.tx[i], p.tz[i]) + Math.PI + sg * -0.5, k > 0 ? 1 : -1]);
  }
  for (const dir of [1, -1]) {
    const L = spots.filter((q) => q[4] === dir), g = new THREE.PlaneGeometry(1, 1); if (dir < 0) for (let i = 0; i < 4; i++) g.attributes.uv.setX(i, 1 - g.attributes.uv.getX(i));
    const im = new THREE.InstancedMesh(g, mat({ map: ch, roughness: 0.45, side: THREE.DoubleSide, emissiveMap: ch, emissive: '#ffffff', emissiveIntensity: 0.15 }), L.length);
    L.forEach((q, i) => { o.position.set(q[0], q[1], q[2]); o.rotation.y = q[3]; o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.frustumCulled = false; scene.add(im);
  }
}

/** 보문호 오리배와 열기구 */
function buildFun(scene, world) {
  const r = rng(31), white = mat({ color: '#f4f2ec', roughness: 0.35 }), o = new THREE.Object3D();
  const boat = mergeGeometries([new THREE.SphereGeometry(1, 14, 10).scale(1.1, 0.75, 1.9), new THREE.CylinderGeometry(0.16, 0.26, 1.7, 8).rotateX(0.25).translate(0, 1.1, 1.5), new THREE.SphereGeometry(0.34, 10, 8).scale(1, 0.9, 1.3).translate(0, 1.95, 1.85), new THREE.SphereGeometry(0.8, 8, 6).scale(0.8, 0.5, 1).translate(0, 0.6, -1.5)]);
  const im = new THREE.InstancedMesh(boat, white, 14), B = [];
  for (let i = 0; i < 14; i++) { let x, z; do { x = 80 + r() * 520; z = -660 + r() * 560; } while (world.heightAt(x, z) > LAKE_Y - 3); B.push([x, z, r() * 6.28, r() * 9]); }
  im.frustumCulled = false; scene.add(im);
  const prof = []; for (let i = 0; i <= 18; i++) { const t = i / 18; prof.push(new THREE.Vector2(Math.max(0.01, Math.sin(Math.PI * Math.pow(t, 0.72)) * 7.4 + (1 - t) * 1.3), t * 18)); }
  const bg = mergeGeometries([new THREE.LatheGeometry(prof, 28), new THREE.BoxGeometry(2, 1.5, 2).translate(0, -4, 0)].map((g) => g.toNonIndexed()));
  const balloons = [['#c8342b', '#f3e2b8'], ['#2a5db0', '#f2c230'], ['#2f7d5d', '#f6efe0'], ['#e08a2a', '#7a2a6a']].map(([a, b], i) => {
    const m = new THREE.Mesh(bg, mat({ color: a, roughness: 0.6 }, { uniforms: { uB: { value: new THREE.Color(b) } }, fh: 'uniform vec3 uB;', color: 'float seg = step(.5, fract(atan(vO.x, vO.z) / 6.2832 * 8. + floor(vO.y / 6.) * .5)); diffuseColor.rgb = vO.y < -2. ? vec3(.2, .12, .06) : mix(diffuseColor.rgb, uB, seg);', emis: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .6, .3) * uNight * 1.4 * smoothstep(14., 0., vO.y);' }));
    m.position.set([120, 520, -700, 820][i], [150, 190, 170, 230][i], [-900, -300, 260, -700][i]); scene.add(m); return m;
  });
  const y0 = balloons.map((b) => b.position.y);
  return (t) => {
    B.forEach(([x, z, a, p], i) => { o.position.set(x + Math.sin(t * 0.05 + p) * 14, LAKE_Y + 0.2 + Math.sin(t * 1.3 + p) * 0.08, z + Math.cos(t * 0.05 + p) * 14); o.rotation.set(Math.sin(t + p) * 0.04, a + t * 0.05, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.instanceMatrix.needsUpdate = true;
    balloons.forEach((b, i) => { b.position.y = y0[i] + Math.sin(t * 0.12 + i * 2) * 8; b.rotation.y = t * 0.03 + i; });
  };
}
