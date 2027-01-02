// 통영·거제 명소와 바닷가 풍경: 동피랑, 세병관, 거북선, 제승당, 포로수용소유적공원, 조선소, 배, 굴 양식장, 안내판, 출발·도착 문
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, canvasTex } from './gfx.js';
import { rng } from './course.js';
import { materials, Kit, hall, wall, plain, chevrons, buildSilla } from './landmarks.js';
import { buildStreet, clearStreet } from './street.js';
import { buildCity, placeModels, buildBridges, buildTunnels, buildPoles, buildSigns, buildSignals, beam } from './city.js';

const V2 = (a) => a.map((q) => new THREE.Vector2(...q));
const label = (text, o = {}) => canvasTex(o.w || 1024, o.h || 128, (c, w, h) => {
  c.fillStyle = o.bg || '#163a5f'; c.fillRect(0, 0, w, h);
  c.fillStyle = o.fg || '#fff'; c.font = `${h * 0.66}px Jua, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h * 0.54, w * 0.92);
});
const signMat = (t, k = 0.3) => mat({ map: t, roughness: 0.5, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: k });

/** 깨진 타일을 붙인 듯한 동피랑 벽화 8장 */
function muralTex() {
  return canvasTex(1024, 512, (c) => {
    const r = rng(5), P = ['#e2483d', '#f2b632', '#3f8f5c', '#3567b8', '#f28db2', '#7a52a8', '#f5efe0', '#49b3c7'], bg = ['#8fd0ee', '#f7e3a8', '#bfe3c4', '#f9cfd8', '#34588f', '#f3f0e6', '#f5b25e', '#9ad7cf'];
    for (let i = 0; i < 8; i++) {
      c.save(); c.beginPath(); c.rect((i % 4) * 256, (i >> 2) * 256, 256, 256); c.clip(); c.translate((i % 4) * 256, (i >> 2) * 256); c.fillStyle = bg[i]; c.fillRect(0, 0, 256, 256);
      const dot = (x, y, a, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, a, 0, 7); c.fill(); };
      if (i === 0 || i === 5) for (let k = 0; k < 5; k++) { // 꽃
        const x = 30 + k * 49, y = 90 + (k % 2) * 60; c.strokeStyle = '#3f8f5c'; c.lineWidth = 7; c.beginPath(); c.moveTo(x, 256); c.lineTo(x, y); c.stroke();
        for (let a = 0; a < 6; a++) dot(x + Math.cos(a * 1.047) * 18, y + Math.sin(a * 1.047) * 18, 12, P[(k * 3 + i) % 6]);
        dot(x, y, 11, '#f7d24a');
      } else if (i === 1 || i === 4) for (let k = 0; k < 9; k++) { // 물고기
        const x = 20 + r() * 210, y = 25 + r() * 210, s = r() < 0.5 ? 1 : -1; c.fillStyle = P[k % 8]; c.beginPath(); c.ellipse(x, y, 25, 12, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(x - 20 * s, y); c.lineTo(x - 40 * s, y - 13); c.lineTo(x - 40 * s, y + 13); c.fill(); dot(x + 13 * s, y - 3, 3, '#111');
      } else if (i === 2) for (let k = 0; k < 90; k++) { // 타일 조각
        const x = r() * 256, y = r() * 256; c.fillStyle = P[(r() * 8) | 0]; c.strokeStyle = '#222'; c.lineWidth = 4; c.beginPath(); for (let a = 0; a < 5; a++) c.lineTo(x + Math.cos(a * 1.26) * (15 + r() * 14), y + Math.sin(a * 1.26) * (15 + r() * 14)); c.closePath(); c.fill(); c.stroke();
      } else if (i === 3) for (const s of [-1, 1]) for (let k = 0; k < 7; k++) { // 날개
        c.fillStyle = k % 2 ? '#fff' : '#f6dfe6'; c.beginPath(); c.ellipse(128 + s * (30 + k * 12), 120 + k * 12, 16, 62 - k * 5, s * (-0.5 - k * 0.12), 0, 7); c.fill(); c.strokeStyle = '#c99688'; c.lineWidth = 2; c.stroke();
      } else if (i === 6) { // 고래
        c.fillStyle = '#2f6fa8'; c.beginPath(); c.ellipse(120, 150, 85, 48, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(190, 140); c.lineTo(245, 95); c.lineTo(238, 165); c.fill(); dot(70, 140, 6, '#fff');
        for (const s of [-1, 1]) { c.strokeStyle = '#fff'; c.lineWidth = 7; c.beginPath(); c.arc(95 + s * 18, 84, 18, Math.PI, 0); c.stroke(); }
      } else for (let k = 6; k > 0; k--) { c.strokeStyle = P[k]; c.lineWidth = 17; c.beginPath(); c.arc(128, 215, 40 + k * 18, Math.PI, 0); c.stroke(); }
      c.restore();
    }
  });
}

const steer = (p, i) => Math.atan2(p.tx[i], p.tz[i]);

export async function buildCoastal(scene, world, onStep) {
  const { map } = world, M = materials(), K = new Kit(), solids = [], path = world.paths[0], S = map.spots, sea = map.sea, gy = (x, z) => world.heightAt(x, z), r = rng(44);
  const P = Object.fromEntries(map.places.map((p) => [p.id, p])), tick = () => new Promise((f) => setTimeout(f)), anim = [];
  const glowUp = (c, k) => mat({ color: c, roughness: 0.7, side: THREE.DoubleSide }, { color: 'diffuseColor.rgb *= .84 + .24 * texture2D(uNoise, vec2(vW.x + vW.z, vW.y) * .06).g;', emis: `totalEmissiveRadiance += diffuseColor.rgb * uNight * ${k};` });
  Object.assign(M, {
    conc: glowUp('#b3b0a8', 'vec3(.1, .09, .07)'), asph: plain('#2a2b2d', 0.95, 0, { side: THREE.DoubleSide }), pylon: glowUp('#e6e6e2', 'vec3(.55, .7, 1.)'), cable: mat({ color: '#e9ebec', roughness: 0.6 }, { v: 'transformed += normal * max(0., distance(position, cameraPosition) * .0011 - .1);', emis: 'totalEmissiveRadiance += diffuseColor.rgb * uNight * vec3(.3, .38, .5);' }),
    arch: glowUp('#3f86b5', 'vec3(1.6, 1.3, .8)'), metal: plain('#8f979c', 0.4, 0.7), mural: mat({ map: muralTex(), roughness: 0.75 }, { emis: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .7, .42) * uNight * .5;' }),
  });
  const done = () => { solids.push(...K.solids); K.solids = []; K.flush(scene, M); };
  const board = (tex, w, h, x, y, z, ry, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMat(tex, k)); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  /** 건물에서 길 쪽을 보는 방향 */
  const face = (p) => { let b = 0, d = 1e9; for (let i = 0; i < path.n; i += 3) { const e = (path.x[i] - p.x) ** 2 + (path.z[i] - p.z) ** 2; if (e < d) (d = e), (b = i); } return Math.atan2(path.x[b] - p.x, path.z[b] - p.z); };
  const off = (p, a, f, s = 0) => [p.x + Math.sin(a) * f + Math.cos(a) * s, p.z + Math.cos(a) * f - Math.sin(a) * s];
  const okSea = (x, z, d = -6) => world.shore(x, z) < d && world.roadDist(x, z) > 18;

  solids.push(...buildCity(scene, world)); try { await placeModels(scene, world); } catch (e) { console.warn('건물 모델', e); } clearStreet(); await buildStreet(scene, world, buildPoles(scene, world)); buildSigns(scene, world); { const q = buildSignals(scene, world, K); if (q) solids.push(...q.solids); } done(); onStep(0.4); await tick();
  buildBridges(scene, world, K, done); buildTunnels(scene, world, K); done(); onStep(0.55); await tick();
  if (map.inland) { anim.push(buildSilla(scene, world, K, done)); await tick(); }

  // ---- 고깃배 ----
  const boatG = (() => {
    const part = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), q = new THREE.Color(c); for (let i = 0; i < n; i++) q.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const hull = (y, d, k) => new THREE.ExtrudeGeometry(new THREE.Shape(V2([[-1.5, -5], [1.5, -5], [1.6, 1], [1.1, 4], [0, 6.4], [-1.1, 4], [-1.6, 1]])), { depth: d, bevelEnabled: false }).rotateX(Math.PI / 2).scale(k, 1, k).translate(0, y, 0);
    const box = (w, h, d, x, y, z, c) => part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), pole = (a, b, h, y, z) => part(new THREE.CylinderGeometry(a, b, h, 5).translate(0, y, z), '#d7d7d2');
    return mergeGeometries([part(hull(0.95, 0.5, 1), '#eef1ef'), part(hull(0.5, 0.3, 0.98), '#2b62a3'), part(hull(0.2, 0.9, 0.9), '#8a2f22'), box(2.1, 2, 2.6, 0, 1.95, -2, '#f4f4f0'), box(2.16, 0.6, 2.66, 0, 2.25, -2, '#26343d'), box(2.5, 0.16, 3.1, 0, 3, -2, '#2f7fb5'), pole(0.06, 0.08, 4, 4.6, -2.4), pole(0.05, 0.06, 3.4, 2.6, 2.6), box(1.2, 0.5, 1.6, 0, 1.15, 1.2, '#e08a2a')]);
  })();
  const boats = [], apart = (x, z, d) => boats.every((b) => Math.hypot(b[0] - x, b[1] - z) > d);
  for (const [x, z] of S.boats || []) for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = 8 + r() * 75, bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d; if (okSea(bx, bz, -8) && apart(bx, bz, 14)) boats.push([bx, bz, r() * 6.28, 0.9 + r() * 0.7]); }
  for (let i = 0; i < path.n; i += 4) { // 길가 부두에 매어 둔 배
    if (path.kind[i] || world.shore(path.x[i], path.z[i]) > 45 || map.urban(path.x[i], path.z[i]) < 0.12 || Math.sin(i * 0.013) + Math.sin(i * 0.031) < 0.25) continue;
    for (const s of [-1, 1]) for (let d = 14; d < 56; d += 2) {
      const x = path.x[i] + path.nx[i] * s * d, z = path.z[i] + path.nz[i] * s * d, q = world.shore(x, z); if (q > -4.5) continue;
      if (q > -9 && apart(x, z, 7.5)) boats.push([x, z, steer(path, i) + Math.PI / 2 + (r() < 0.5 ? Math.PI : 0) + r() * 0.2, 0.7 + r() * 0.3]);
      break;
    }
  }
  if (boats.length) {
    const im = new THREE.InstancedMesh(boatG, mat({ vertexColors: true, roughness: 0.5 }, { emis: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .75, .45) * uNight * .22;' }), boats.length), o = new THREE.Object3D(); im.castShadow = true; im.frustumCulled = false; scene.add(im);
    anim.push((t) => { boats.forEach(([x, z, a, s], i) => { o.position.set(x, sea - 0.1 + Math.sin(t * 1.1 + i) * 0.1, z); o.rotation.set(Math.sin(t * 0.8 + i * 2) * 0.03, a, Math.sin(t + i) * 0.05); o.scale.setScalar(s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.instanceMatrix.needsUpdate = true; });
  }
  // ---- 굴 양식장 부표 ----
  const bu = [];
  for (const [x, z] of S.buoys || []) { const a = r() * 3.14, c = Math.cos(a), s = Math.sin(a); for (let i = -6; i <= 6; i++) for (let j = -18; j <= 18; j++) { const X = x + c * i * 12 - s * j * 4.5, Z = z + s * i * 12 + c * j * 4.5; if (okSea(X, Z, -10)) bu.push([X, Z]); } }
  if (bu.length) { // 작은 부표: 면을 줄이고 900m 구역으로 나눠 안 보이는 구역은 안 그림
    const g = new THREE.SphereGeometry(0.62, 6, 3), bm = mat({ color: '#f1f2ee', roughness: 0.6 }), m = new THREE.Matrix4(), cells = new Map();
    for (const q of bu) { const k = Math.floor(q[0] / 900) + ',' + Math.floor(q[1] / 900); (cells.get(k) || cells.set(k, []).get(k)).push(q); }
    for (const L of cells.values()) { const im = new THREE.InstancedMesh(g, bm, L.length); L.forEach(([x, z], i) => im.setMatrixAt(i, m.makeTranslation(x, sea + 0.12, z))); im.computeBoundingSphere(); im.matrixAutoUpdate = false; scene.add(im); }
  }

  // ---- 큰 배와 거북선 ----
  const ship = (x, z, a, len, col, kind, y = sea - 0.6) => {
    const w = len * 0.15; K.at(x, y, z, a);
    const h = (c, y, d, s) => K.add(c, new THREE.ExtrudeGeometry(new THREE.Shape(V2([[-w / 2, -len / 2], [w / 2, -len / 2], [w / 2, len * 0.3], [w * 0.3, len * 0.42], [0, len / 2], [-w * 0.3, len * 0.42], [-w / 2, len * 0.3]])), { depth: d, bevelEnabled: false }).rotateX(Math.PI / 2).scale(s, 1, s).translate(0, y, 0));
    h('#8c2d22', len * 0.02, len * 0.03, 0.97); h(col, len * 0.075, len * 0.055, 1); h('#c9c6bd', len * 0.08, len * 0.006, 0.96);
    if (kind === 'ferry') {
      K.box('#f3f4f1', w * 0.86, len * 0.05, len * 0.62, 0, len * 0.08, -len * 0.08); K.box('#2c3b45', w * 0.88, len * 0.018, len * 0.6, 0, len * 0.1, -len * 0.08);
      K.box('#f3f4f1', w * 0.7, len * 0.045, len * 0.4, 0, len * 0.13, -len * 0.05); K.box('#2c3b45', w * 0.72, len * 0.018, len * 0.39, 0, len * 0.148, -len * 0.05); K.cyl('#d8632c', len * 0.03, len * 0.025, len * 0.06, 0, len * 0.17, -len * 0.14);
    } else {
      K.box('#f3f4f1', w * 0.9, len * 0.13, len * 0.07, 0, len * 0.08, -len * 0.4); K.box('#2c3b45', w * 0.92, len * 0.012, len * 0.072, 0, len * 0.19, -len * 0.4); K.cyl('#2b62a3', w * 0.14, w * 0.12, len * 0.05, 0, len * 0.21, -len * 0.42);
      const C = ['#b4472f', '#2f6f9f', '#d9a441', '#4d8a5b', '#8b8f93', '#7b3b55']; for (let i = 0; i < 9; i++) for (let j = -1; j <= 1; j++) K.box(C[(i * 5 + j * 2 + 9) % 6], w * 0.29, len * (0.03 + 0.016 * ((i * 7 + j + 1) & 3)), len * 0.066, j * w * 0.3, len * 0.08, -len * 0.3 + i * len * 0.075);
    }
  };
  for (const [i, [x, z]] of (S.ships || []).entries()) if (okSea(x, z, -20)) ship(x, z, i * 1.1 + 0.4, 130 + i * 18, ['#1d3557', '#23472f', '#5a1f1f', '#22262b'][i % 4], 'box');
  const turtle = (x, z, a, s, y = sea - 0.2) => {
    K.at(x, y, z, a, s); K.add('brown', new THREE.ExtrudeGeometry(new THREE.Shape(V2([[-3, -11], [3, -11], [3.7, 0], [3, 9], [1.6, 12], [-1.6, 12], [-3, 9], [-3.7, 0]])), { depth: 2.4, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 2.2, 0)); K.box('wood', 8.4, 2, 20, 0, 2.2, -0.5);
    K.add('#39423a', new THREE.CylinderGeometry(4.6, 4.6, 21, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, 0.62, 1).translate(0, 4.1, -0.5));
    for (let i = -9; i <= 8; i += 1.7) for (const q of [-2.6, -1.2, 0, 1.2, 2.6]) K.add('metal', new THREE.ConeGeometry(0.12, 0.8, 4).translate(q, 4.1 + Math.sqrt(1 - (q / 4.6) ** 2) * 2.85 + 0.3, i));
    for (let i = -8; i <= 8; i += 2) for (const q of [-1, 1]) { K.box('dark', 0.12, 0.8, 0.8, q * 4.22, 2.9, i); K.add('wood', beam([q * 4, 2, i], [q * 8.5, -0.4, i - 1], 0.1, 4)); }
    K.add('#3f6b4a', beam([0, 4.4, 10], [0, 6.4, 13], 0.8, 7, 0.65)); K.box('#3f6b4a', 1.7, 1.4, 2.6, 0, 6, 13.8); K.box('red', 1.2, 0.5, 1.6, 0, 5.9, 14.6);
    for (const q of [-1, 1]) { K.add('gold', beam([q * 0.5, 7.2, 13], [q * 1.1, 8.6, 12], 0.12, 5)); K.add('gold', new THREE.SphereGeometry(0.22, 6, 5).translate(q * 0.7, 6.9, 14.7)); }
  };
  (S.turtle || []).forEach(([x, z], i) => turtle(x, z, 2.2 + i * 0.35, 1.15)); done();

  const pavilion = (x, z, w = 11, d = 8, a = 0) => { const y = gy(x, z); K.at(x, y - 0.8, z, a).solid(0, 0, w * 0.6); K.box('granite', w + 5, 2.6, d + 5); hall(K, w, d, 4, { y: 1.9, base: 0.7, bays: 3, open: true, over: 2.1 }); K.box('red', w, 0.16, 0.14, 0, 3.4, d / 2); K.box('red', w, 0.16, 0.14, 0, 3.4, -d / 2); };
  const terminal = (p, a, text) => {
    const y = gy(p.x, p.z); K.at(p.x, y - 0.4, p.z, a).solid(-14, -8, 9).solid(0, -8, 9).solid(14, -8, 9); K.box('#d9d6cc', 46, 9, 16, 0, 0, -8); K.box('glass', 40, 6, 0.6, 0, 0.6, 0.2); K.box('#2c5f8a', 48, 1.6, 18, 0, 9, -8); K.box('#e8e6df', 46, 0.5, 9, 0, 5.4, 6);
    for (let i = -20; i <= 20; i += 10) K.cyl('metal', 0.25, 0.25, 5.4, i, 0, 9.6);
    const [x, z] = off(p, a, 1.2); board(label(text, { bg: '#14507f', h: 110 }), 26, 2.8, x, y + 8.6, z, a, 0.5);
    for (let i = -2; i <= 2; i++) { // 서 있는 버스
      K.box(['#e7ebec', '#2f6fa8', '#c8472f', '#e8c23a', '#3f8f5c'][i + 2], 2.5, 2.9, 11, i * 5.5, 0.9, 17); K.box('#1b242a', 2.56, 1, 10.4, i * 5.5, 2.2, 17);
      for (const q of [-1, 1]) for (const w of [-1.1, 1.1]) K.add('dark', new THREE.CylinderGeometry(0.5, 0.5, 0.3, 12).rotateZ(Math.PI / 2).translate(i * 5.5 + w, 0.75, 17 + q * 3.5));
      K.solid(i * 5.5, 14, 1.8).solid(i * 5.5, 19, 1.8);
    }
  };

  // ---- 통영 시내 ----
  if (map.id === 'tongyeong') {
    const D = S.dongpo[0]; pavilion(D[0], D[1], 11, 8, 0.3); board(label('동피랑 벽화마을', { bg: '#f2a73b', fg: '#3a1d10', h: 170 }), 9, 1.5, D[0], gy(...D) + 2.6, D[1] + 13, 0);
    const roofs = ['#2f6fa8', '#c8552f', '#3f7f5c', '#8a3a2a', '#d9a33a', '#4b5a66'], walls = ['#f3efe4', '#f6d9c0', '#cfe6ee', '#f4e3a4', '#e7c9d4', '#d4e6c8'], put = [];
    const mural = (g, m, v0, vk) => { const u = g.attributes.uv; for (let q = 0; q < 4; q++) u.setXY(q, ((m % 4) + 0.02 + u.getX(q) * 0.96) / 4, (1 - (m >> 2) + v0 + u.getY(q) * vk) / 2); return g; };
    for (let n = 0; n < 900 && put.length < 74; n++) { // 벼랑을 따라 다닥다닥 붙은 벽화 집
      const a = r() * 6.28, d = 22 + r() * 92, x = D[0] + Math.cos(a) * d, z = D[1] + Math.sin(a) * d;
      if (world.roadDist(x, z) < 17 || map.street(x, z) < 4.5 || put.some((q) => Math.hypot(q[0] - x, q[1] - z) < 10.5) || map.houses.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + 6)) continue;
      const y = gy(x, z), w = 6 + r() * 3, dp = 5.5 + r(), h = 2.9 + (r() < 0.3 ? 2.7 : 0), i = put.length; put.push([x, z]);
      K.at(x, y, z, -a + Math.PI / 2).solid(0, 0, 4); K.box('granite', w + 2.4, 3.4, dp + 2.4, 0, -2.9); K.box(walls[i % 6], w, h, dp, 0, 0.4); K.box(roofs[(i * 7) % 6], w + 0.8, 0.3, dp + 0.8, 0, 0.4 + h);
      K.box('dark', 1, 2, 0.06, w * 0.28, 0.5, dp / 2 + 0.02); K.box('win', 1.6, 1.1, 0.07, -w * 0.2, h - 1.1, -dp / 2 - 0.02, 0, 1.4); K.cyl('#e0b23a', 0.6, 0.6, 1.2, w * 0.25, 0.7 + h, 0, 8);
      for (const s of [1, -1]) { const g = mural(new THREE.PlaneGeometry(w * (s > 0 ? 0.62 : 0.96), h * 0.82), (i * 3 + (s > 0 ? 0 : 5)) % 8, 0.02, 0.96); if (s < 0) g.rotateY(Math.PI); K.add('mural', g.translate(s > 0 ? -w * 0.17 : 0, 0.5 + h * 0.46, s * (dp / 2 + 0.05))); }
    }
    for (let i = 0; i < path.n; i += 6) if (Math.hypot(path.x[i] - D[0], path.z[i] - D[1]) < 190) for (const s of [-1, 1]) { // 길가 벽화 담
      const x = path.x[i] + path.nx[i] * s * 11.6, z = path.z[i] + path.nz[i] * s * 11.6;
      if (Math.hypot(x - D[0], z - D[1]) > Math.hypot(path.x[i] - D[0], path.z[i] - D[1]) || map.street(x, z) < 6 || world.shore(x, z) < 6 || Math.abs(path.k[i]) > 0.02) continue;
      K.at(x, path.y[i] - 0.3, z, steer(path, i) + (s > 0 ? 1 : -1) * Math.PI / 2); K.box('granite', 12, 2.6, 0.35, 0, 0, -0.2); K.add('mural', mural(new THREE.PlaneGeometry(11.8, 2.3), (i / 6) % 8, 0.24, 0.5).translate(0, 1.35, 0.02));
    }
    pavilion(...S.seopo[0], 12, 9, 0.8); done();
    { // 세병관과 통제영 담장
      const p = P['ty-sebyeong'], y = gy(p.x, p.z); K.at(p.x, y - 0.4, p.z - 4, -0.15).solid(0, 0, 15); hall(K, 34, 17, 6.2, { bays: 9, base: 1.6, open: true, over: 3, rh: 6.6 }); K.box('win', 32, 4.4, 0.2, 0, 2, -7.6, 0, 2.2);
      K.at(p.x + 4, gy(p.x + 4, p.z + 30) - 0.2, p.z + 30, -0.15).solid(-7, 0, 1).solid(7, 0, 1); hall(K, 13, 6, 4, { base: 0.5, open: true });
      for (const [a, b, c, d] of [[-30, 30, -4, 33], [12, 30, 34, 24], [34, 24, 28, -26], [28, -26, -32, -22], [-32, -22, -30, 30]]) wall(K, p.x + a, p.z + b, p.x + c, p.z + d, gy, 2);
      done();
    }
    { // 여객선터미널과 섬으로 가는 배
      const p = P['ty-ferry'], a = face(p);
      for (let d = 10; d < 120; d += 4) { const [x, z] = off(p, a, -d); if (world.shore(x, z) > -11) continue; ship(x, z, a + Math.PI / 2, 46, '#e9edee', 'ferry'); const [x2, z2] = off(p, a, -d - 16, 22); if (okSea(x2, z2)) ship(x2, z2, a + Math.PI / 2, 38, '#2a62a0', 'ferry'); break; }
      const [x, z] = off(p, a, 0); K.at(x, gy(x, z) - 0.2, z, a); for (const s of [-8, 8]) { K.cyl('metal', 0.2, 0.2, 6, s, 0, 0, 8); K.solid(s, 0, 0.6); } board(label('통영항 여객선터미널', { bg: '#14507f', h: 120 }), 18, 2.1, x, gy(x, z) + 5, z, a, 0.4); done();
    }
    { const p = P['ty-nammang']; for (let i = 0; i < 7; i++) { const x = p.x + Math.cos(i * 0.9) * (16 + i * 5), z = p.z + Math.sin(i * 0.9) * (16 + i * 5), c = ['#d4472f', '#f0b81e', '#2f6fa8', '#e9e5da'][i % 4]; K.at(x, gy(x, z) - 0.1, z, i).solid(0, 0, 1.6); K.box('granite', 3, 0.5, 3); if (i % 2) K.add(c, new THREE.TorusGeometry(2.4, 0.35, 8, 24).translate(0, 3.2, 0)); else for (let q = 0; q < 4; q++) K.box(c, 1.5 - q * 0.2, 1.5, 1.5 - q * 0.2, Math.sin(q) * 0.4, 0.5 + q * 1.5, 0, q * 0.5); } done(); }
  }
  if (map.id === 'jungnim') {
    terminal(P['jl-terminal'], face(P['jl-terminal']), '통영종합버스터미널'); pavilion(P['jl-park'].x, P['jl-park'].z, 9, 7, 0.4);
    for (let i = 0; i < path.n; i += 9) if (world.shore(path.x[i], path.z[i]) < 40) for (const s of [-1, 1]) { // 바닷가 의자
      const x = path.x[i] + path.nx[i] * s * 13.5, z = path.z[i] + path.nz[i] * s * 13.5; if (world.shore(x, z) < 2 || world.shore(x, z) > world.shore(path.x[i], path.z[i])) continue;
      K.at(x, gy(x, z), z, steer(path, i) + Math.PI / 2); K.box('wood', 2.2, 0.12, 0.6, 0, 0.45); K.box('wood', 2.2, 0.5, 0.08, 0, 0.65, -0.3); K.box('metal', 0.1, 0.5, 0.5, -0.9); K.box('metal', 0.1, 0.5, 0.5, 0.9);
    }
    done();
  }
  // ---- 한산도 ----
  if (map.id === 'hansando') {
    const p = P['hs-jeseungdang'], on = (x, z, a, s, w, d, h, o) => { K.at(p.x + x, gy(p.x + x, p.z + z) - 0.3, p.z + z, a).solid(0, 0, s); hall(K, w, d, h, o); };
    on(0, 0, 0.3, 9, 20, 10, 4.6, { bays: 5, base: 1, over: 2.4 }); on(-20, 10, 0.9, 5, 10, 7, 4.4, { base: 1.2, open: true, over: 2 }); on(20, 8, -0.5, 5, 10, 6, 3.6, { base: 0.6 }); on(2, 24, 0.3, 0.1, 8, 5, 3.6, { base: 0.4, open: true });
    const t = P['hs-turtle']; K.at(t.x, sea - 8, t.z); K.cyl('granite', 9, 5.5, 10.5, 0, 0, 0, 9); K.cyl('white', 2, 1.7, 5, 0, 10.5, 0, 14); turtle(t.x, t.z, 0.6, 0.42, sea + 7.4); K.at(t.x, sea + 10, t.z); K.cyl('white', 0.7, 0.6, 2.4, 0, 0, 0, 12); K.cyl('glow', 0.55, 0.55, 1, 0, 2.4, 0, 10);
    const q = P['hs-monument'], y = gy(q.x, q.z) - 0.5; K.at(q.x, y, q.z, 0.8).solid(0, 0, 6); K.box('granite', 18, 2, 12); K.box('granite', 13, 3, 8, 0, 2); turtle(q.x, q.z, 0.8, 0.5, y + 5.2); K.at(q.x, y + 5, q.z, 0.8); K.add('white', new THREE.CylinderGeometry(0.5, 2.6, 19, 4).rotateY(Math.PI / 4).translate(0, 9.5, -3));
    done();
  }
  // ---- 거제 시내 ----
  if (map.id === 'gohyeon') {
    terminal(P['gh-terminal'], face(P['gh-terminal']), '고현버스터미널');
    { // 거제시청
      const p = P['gh-city'], a = face(p), y = gy(p.x, p.z); K.at(p.x, y - 0.5, p.z, a); for (let i = -24; i <= 24; i += 8) K.solid(i, -4, 6);
      K.box('#d5cfc2', 56, 23, 15, 0, 0, -4); for (let f = 0; f < 6; f++) K.box('glass', 52, 2.3, 0.5, 0, 1.4 + f * 3.6, 3.7); K.box('#b8ad99', 12, 27, 4, 0, 0, 4); K.box('glass', 8, 22, 0.4, 0, 2, 6.1); K.box('#c9c2b4', 20, 0.8, 10, 0, 4.4, 8);
      for (const q of [-9, 9]) K.box('granite', 0.9, 4.4, 0.9, q, 0, 12); for (const q of [-4, 0, 4]) { K.cyl('metal', 0.08, 0.08, 11, q, 0, 20); K.box(['#f4f4f0', '#2f6fa8', '#3f8f5c'][(q + 4) / 4], 2, 1.3, 0.05, q + 1, 9.4, 20); }
      const [x, z] = off(p, a, 6.3); board(label('거제시청', { w: 512, bg: '#b8ad99', fg: '#1d2a33' }), 11, 2.8, x, y + 24.4, z, a);
    }
    { // 포로수용소유적공원: 정문, 탑, 막사와 감시탑
      const g = { x: S.gate[0][0], z: S.gate[0][1] }, p = P['gh-pow'], a = face(g), y = gy(g.x, g.z); K.at(g.x, y - 0.3, g.z, a);
      for (const s of [-1, 1]) { K.box('#5b4538', 1.6, 7, 1.6, s * 9); K.box('#e8e3d4', 1.7, 1.7, 1.7, s * 9, 3.4); K.solid(s * 9, 0, 1.3); } K.box('#39322c', 22, 1.9, 1.3, 0, 6.6); K.box('#8a7a5c', 23, 0.4, 1.8, 0, 8.5);
      const [x0, z0] = off(g, a, 0.72); board(label('거제포로수용소유적공원', { bg: '#39322c', fg: '#f3ead0', h: 96 }), 17, 1.6, x0, y + 7.3, z0, a);
      const L = Math.hypot(p.x - g.x, p.z - g.z), ax = Math.atan2(p.x - g.x, p.z - g.z), at = (f, s) => off(g, ax, f, s);
      const [tx, tz] = at(L * 0.3, 0); K.at(tx, gy(tx, tz) - 0.3, tz, ax).solid(0, 0, 6); K.cyl('granite', 9, 9, 0.7, 0, 0, 0, 28); K.cyl('#77746c', 9.6, 8.9, 8, 0, -7.7, 0, 28); K.cyl('#c9c8c2', 5, 3.4, 3.4, 0, 0.7, 0, 24); K.cyl('#8d8f90', 4.2, 4.2, 0.3, 0, 2.2, 0, 24); K.cyl('#4f5350', 1.1, 0.28, 15, 0, 3.5, 0, 6); K.add('#4f5350', new THREE.ConeGeometry(0.3, 3, 4).translate(0, 20, 0));
      for (let i = 0; i < 4; i++) { const q = i * 1.57 + 0.5, c = Math.cos(q), s = Math.sin(q); K.add('#5b5f5a', beam([c * 2.1, 4, s * 2.1], [c * 1.1, 8, s * 1.1], 0.5, 6, 0.35)); K.add('#5b5f5a', new THREE.SphereGeometry(0.45, 8, 6).translate(c, 8.5, s)); }
      for (let i = 0; i < 12; i++) { const [x, z] = at(L * 0.62 + (i >> 2) * 15, ((i & 3) - 1.5) * 24); if (world.roadDist(x, z) < 20) continue; K.at(x, gy(x, z) - 0.4, z, ax + Math.PI / 2).solid(0, -4, 4).solid(0, 4, 4); K.add(i % 3 ? '#7d7f72' : '#6c6a55', new THREE.CylinderGeometry(3.4, 3.4, 16, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2)); for (const s of [-1, 1]) K.box('dark', 1.2, 2, 0.1, 0, 0.2, s * 8.02); }
      for (const [f, s] of [[L * 0.5, 44], [L * 0.5, -44], [L * 0.62 + 46, 44], [L * 0.62 + 46, -44]]) {
        const [x, z] = at(f, s); if (world.roadDist(x, z) < 18) continue; K.at(x, gy(x, z) - 0.2, z, ax).solid(0, 0, 2);
        for (const u of [-1, 1]) for (const v of [-1, 1]) K.add('wood', beam([u * 1.8, 0, v * 1.8], [u * 1.2, 8, v * 1.2], 0.16, 5)); K.box('wood', 3.4, 0.25, 3.4, 0, 8);
        for (const u of [-1.6, 1.6]) { K.box('wood', 3.2, 1, 0.1, 0, 8.2, u); K.box('wood', 0.1, 1, 3.2, u, 8.2); } K.add('#5d6150', new THREE.ConeGeometry(3, 1.5, 4).rotateY(Math.PI / 4).translate(0, 11.4, 0)); for (const u of [-1, 1]) for (const v of [-1, 1]) K.box('wood', 0.14, 2.6, 0.14, u * 1.5, 8.2, v * 1.5);
      }
    }
    done();
  }
  if (map.id === 'sadeung') { // 사등성 돌담
    const p = P['sd-sadeung'], R = p.r * map.scale * 1.3;
    for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.283, x = p.x + Math.cos(a) * R, z = p.z + Math.sin(a) * R; if (i % 20 === 5 || world.roadDist(x, z) < 14) continue; K.at(x, gy(x, z) - 0.8, z, -a); K.box('stone', 3.6, 4.6 - (i % 7 === 0 ? 1.4 : 0) + Math.sin(i * 3) * 0.4, (6.283 * R) / 40 + 0.5); K.solid(0, 0, 2.4).solid(0, 3, 2.4).solid(0, -3, 2.4); }
    done();
  }
  // ---- 골리앗 크레인과 짓고 있는 배 ----
  for (const [x, z] of [...(S.crane || []), ...(S.yard || [])]) {
    const w = 64, h = 62, c = '#d8552b'; K.at(x, Math.max(sea + 1, gy(x, z)) - 1, z, 0.5);
    for (const s of [-1, 1]) { for (const q of [-1, 1]) K.add(c, beam([(s * w) / 2, 0, q * 12], [(s * w) / 2, h, q * 3], 1.7, 4, 1.3)); K.box(c, 3, 2.6, 30, (s * w) / 2, 1); }
    for (const q of [-1, 1]) { K.box(c, w + 16, 6, 2.6, 0, h, q * 3.4); K.add('cable', beam([-12 + q, h - 5, 0], [-12 + q, 24, 0], 0.12, 4)); } K.box('#e9e7df', 8, 4, 9, 10, h + 6, 0); K.box('#39414a', 5, 4, 5, -12, h - 5, 0);
    K.box('#8d8c87', 230, 3, 250, 0, -1.6); for (const q of [-1, 0, 1]) { K.box('#5d86a6', 34, 24, 92, -100, 1, q * 76 - 10); K.box('#e4e6e4', 35, 3, 93, -100, 25, q * 76 - 10); }
    ship(x + 12, z + 30, 0.5, 104, '#8f3a2c', 'box', Math.max(sea + 1, gy(x, z)) + 2); done();
  }
  onStep(0.85); await tick();

  // ---- 길 안내판: 명소 120m 앞 (K의 +x는 진행 방향 왼쪽) ----
  const L = [];
  for (const p of map.places) {
    let b = 0, d = 1e9; for (let i = path.s0; i < path.s0 + path.lapN; i += 2) { const j = path.at(i), e = Math.hypot(path.x[j] - p.x, path.z[j] - p.z); if (e < d) (d = e), (b = i); }
    let i = path.at(b - 60); for (let q = 0; q < 60 && (path.kind[i] === 2 || map.street(path.x[i] + path.nx[i] * 11, path.z[i] + path.nz[i] * 11) < 1); q++) i = path.at(i - 2);
    if (d < 900 && path.kind[i] !== 2 && i > path.s0 + 25 && L.every((q) => Math.abs(q.i - i) > 40)) L.push({ i, p, d, j: path.at(b) });
  }
  for (const { i, p, d, j } of L) {
    const rx = (p.x - path.x[j]) * path.nx[j] + (p.z - path.z[j]) * path.nz[j], ar = d < 30 ? '↑' : rx > 0 ? '→' : '←';
    const t = canvasTex(1024, 320, (c) => { c.fillStyle = '#0b5a3c'; c.fillRect(0, 0, 1024, 320); c.strokeStyle = '#fff'; c.lineWidth = 9; c.strokeRect(14, 14, 996, 292); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '118px Jua, sans-serif'; c.fillText(p.name, 440, 168, 720); c.font = '170px sans-serif'; c.fillText(ar, 900, 158); });
    const a = steer(path, i), br = path.kind[i] === 1, y = path.y[i], l = br ? 9.4 : 10, c = Math.cos(a), s = Math.sin(a);
    K.at(path.x[i], y - 0.3, path.z[i], a); K.cyl('metal', 0.2, 0.16, 7.8, -l, 0, 0, 8); K.box('metal', 9, 0.2, 0.2, -l + 4.5, 7.2, 0.17); K.box('metal', 7.6, 2.5, 0.12, -5, 5.6, 0); if (!br) K.solid(-l, 0, 0.5);
    board(t, 7.4, 2.31, path.x[i] - c * 5 - s * 0.1, y + 6.55, path.z[i] + s * 5 - c * 0.1, a + Math.PI, 0.25);
  }
  done();

  // ---- 출발·도착 문과 깃발 ----
  const gate = (i, text, bg) => {
    const a = steer(path, i), x = path.x[i], z = path.z[i], y = path.y[i] - 0.1; K.at(x, y, z, a);
    for (const s of [-1, 1]) {
      for (const [u, v] of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) K.box('metal', 0.16, 8.6, 0.16, s * 9.9 + u, 0, v);
      for (let q = 0; q < 7; q++) for (const v of [-0.6, 0.6]) K.add('metal', beam([s * 9.9 - 0.6, q * 1.2, v], [s * 9.9 + 0.6, q * 1.2 + 1.2, v], 0.05, 4));
      K.box('conc', 1.9, 0.7, 1.9, s * 9.9); K.solid(s * 9.9, 0, 1);
    }
    K.box('#20303a', 21.4, 2.1, 1.2, 0, 7.4); K.box('metal', 22, 0.16, 1.5, 0, 9.5); K.box('metal', 22, 0.16, 1.5, 0, 7.26);
    const t = canvasTex(1024, 128, (c) => { c.fillStyle = bg; c.fillRect(0, 0, 1024, 128); for (const s of [0, 1]) for (let u = 0; u < 5; u++) for (let v = 0; v < 4; v++) { c.fillStyle = (u + v) % 2 ? '#111' : '#f4f4f0'; c.fillRect(s ? 1024 - (u + 1) * 32 : u * 32, v * 32, 32, 32); } c.fillStyle = '#fff'; c.font = '92px Jua, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 512, 70); });
    for (const s of [-1, 1]) board(t, 16, 2, x + path.tx[i] * s * 0.63, y + 8.45, z + path.tz[i] * s * 0.63, a + (s > 0 ? 0 : Math.PI), 0.5);
  };
  gate(path.s0, '그랑프리', '#14507f'); if (path.open) gate(path.at(path.s0 + path.lapN), '도착', '#b3261e'); done();
  const F = [];
  for (const c of path.open ? [path.s0, path.s0 + path.lapN] : [path.s0]) for (let i = -54; i <= 54; i += 6) { const q = path.at(c + i); if (Math.abs(i) < 3 || path.kind[q] === 2 || (path.open && (c + i < 0 || c + i >= path.n))) continue; for (const s of [-1, 1]) F.push([path.x[q] + path.nx[q] * s * 9.2, path.y[q], path.z[q] + path.nz[q] * s * 9.2, steer(path, q), F.length % 4]); }
  const o = new THREE.Object3D(), col = new THREE.Color(), cloth = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 3.2, 4, 5).translate(0.55, 3.9, 0), mat({ roughness: 0.8, side: THREE.DoubleSide }, { v: 'vec3 ip = instanceMatrix[3].xyz; transformed.z += sin(position.x * 3. - uTime * 5. + ip.x + ip.z) * .16 * position.x;' }), F.length), pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.05, 5.6, 6).translate(0, 2.8, 0), M.metal, F.length);
  F.forEach((f, i) => { o.position.set(f[0], f[1] - 0.1, f[2]); o.rotation.y = f[3]; o.updateMatrix(); cloth.setMatrixAt(i, o.matrix); pole.setMatrixAt(i, o.matrix); cloth.setColorAt(i, col.set(['#1f6fa8', '#f4f4f0', '#e0522d', '#f0b81e'][f[4]])); });
  cloth.frustumCulled = pole.frustumCulled = false; scene.add(cloth, pole);
  chevrons(scene, world); onStep(1);
  return { solids, update: (t) => anim.forEach((f) => f(t)) };
}
