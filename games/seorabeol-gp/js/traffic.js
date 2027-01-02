// 오가는 차와 중앙 분리봉. 경주로는 막아 둔 길이라 차는 코스에서 떨어진 옆길만 오감(부딪힘·온라인 경기에는 영향 없음)
import * as THREE from 'three';
import { mat } from './gfx.js';
import { rng } from './course.js';
const COLS = ['#e9eaea', '#f4f4f2', '#16181a', '#4b4f54', '#8d9296', '#1f2f4c', '#6c1f1c', '#3d4a43'], STEP = 2, MAX = 110;
/** 옆길마다 한 바퀴 도는 길(가는 차로 → 돌아서 → 오는 차로)을 뽑음. 코스·건물·물과 겹치는 곳은 잘라 냄 */
export function trafficLoops(world) {
  const { map } = world, r = rng(911), out = [], tmp = {}, GR = new Map(), ck = (x, z) => Math.floor(x / 40) * 8192 + Math.floor(z / 40);
  for (const h of map.houses) if (world.roadDist(h.x, h.z) < 420) { const R = Math.ceil(h.r / 40); for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const k = ck(h.x + i * 40, h.z + j * 40); (GR.get(k) || GR.set(k, []).get(k)).push(h); } }
  const inside = (x, z) => (GR.get(ck(x, z)) || []).some((h) => { let c = false; const g = h.p; for (let i = 0, j = g.length - 1; i < g.length; j = i++) { const [ax, az] = g[i], [bx, bz] = g[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c; } return c; }), HW = 2.9; // 가운데에서 이만큼 옆까지 벽이 없어야 함
  for (const s of map.streets || []) {
    if (s.w < 5 || s.p.length < 2) continue;
    const P = []; let c = 0; // 같은 간격 점
    for (let i = 1; i < s.p.length; i++) { const [ax, az] = s.p[i - 1], [bx, bz] = s.p[i], l = Math.hypot(bx - ax, bz - az) || 1e-6; for (; c < l; c += STEP) P.push([ax + ((bx - ax) * c) / l, az + ((bz - az) * c) / l]); c -= l; }
    const d = P.map((q) => world.roadDist(q[0], q[1])), ok = P.map((q, i) => { if (!(d[i] > 15 && d[i] < 260) || (map.shore && map.shore(q[0], q[1]) < 5)) return false; const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -((b[1] - a[1]) / l) * HW, nz = ((b[0] - a[0]) / l) * HW; return !inside(q[0], q[1]) && !inside(q[0] + nx, q[1] + nz) && !inside(q[0] - nx, q[1] - nz); });
    for (let i = 0; i < P.length; ) {
      if (!ok[i]) { i++; continue; } let j = i; while (j < P.length && ok[j]) j++; const S = P.slice(i, j), nd = Math.min(...d.slice(i, j)); i = j;
      if (S.length * STEP < 50 || nd > 170) continue; // 코스에서 보이는 길만
      const o = Math.min(1.75, s.w * 0.25), side = (k) => S.map((q, n) => { const a = S[Math.max(0, n - 1)], b = S[Math.min(S.length - 1, n + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - ((b[1] - a[1]) / l) * o * k, q[1] + ((b[0] - a[0]) / l) * o * k]; });
      const L = [...side(1), ...side(-1).reverse()], Y = L.map((q) => world.ground(q[0], q[1], world.near(q[0], q[1], tmp)));
      out.push({ L, Y, n: Math.max(1, Math.round((S.length * STEP) / 75)), v: 6 + r() * 4, nd });
    }
  }
  return out.sort((a, b) => a.nd - b.nd);
}
/** 차 명단. put(차들)로 모양을 놓으면 나온 InstancedMesh를 매 프레임 옮김 */
export function planTraffic(world) {
  const r = rng(77), cars = [];
  for (const q of trafficLoops(world)) for (let i = 0; i < q.n && cars.length < MAX; i++) { const t = Math.floor(r() * 6); cars.push({ q, t, s: ((i + r() * 0.5) / q.n) * q.L.length, x: q.L[0][0], z: q.L[0][1], a: 0, c: t === 5 ? (r() < 0.7 ? '#eceeee' : '#2f5f9a') : COLS[Math.floor(r() * COLS.length)] }); }
  return cars;
}
const o3 = new THREE.Object3D(), A = new THREE.Matrix4();
let ims = [], T0 = 0;
export const setTraffic = (list) => { ims = list; };
/** 시각 t(초)로 자리가 정해짐. 화면 안팎 고르기는 cullModels가 이어서 함 */
export function moveTraffic(t, cx, cz) {
  if (!ims.length || Math.abs(t - T0) < 0.001) return; T0 = t;
  for (const { im, cars, base } of ims) {
    const all = im.userData.all, B = im.userData.ball;
    cars.forEach((c, i) => {
      const { L, Y, v } = c.q, n = L.length, f = (c.s + (t * v) / STEP) % n, k = Math.floor(f), u = f - k, a = L[k], b = L[(k + 1) % n], e = L[(k + 2) % n], x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u;
      B[i * 4] = x; B[i * 4 + 2] = z; if (Math.hypot(x - cx, z - cz) > 260) return; // 먼 차는 자리만
      const y0 = Y[k], y1 = Y[(k + 1) % n], dx = (b[0] - a[0]) * (1 - u) + (e[0] - b[0]) * u, dz = (b[1] - a[1]) * (1 - u) + (e[1] - b[1]) * u; B[i * 4 + 1] = y0 + 0.8;
      o3.position.set(x, y0 + (y1 - y0) * u + 0.02, z); o3.rotation.set(-Math.atan2(y1 - y0, STEP), Math.atan2(dx, dz), 0, 'YXZ'); o3.updateMatrix(); A.multiplyMatrices(o3.matrix, base); A.toArray(all, i * 16);
    });
    im.userData.sig = null;
  }
}
/** 중앙 분리봉: 네거리 앞뒤로 이어 선 주황색 말랑한 봉. 차가 지나가면 눕고 도로 섬 */
export function buildPosts(scene, world) {
  const { map } = world, r = rng(404), at = [];
  for (const c of map.cross || []) {
    const q = world.near(c.x, c.z, {}), p = q.road?.path; if (!p || Math.abs(q.lat) > 16 || (map.urban && map.urban(c.x, c.z) < 0.25) || r() < 0.25) continue;
    for (const sg of [-1, 1]) for (let k = 0; k < 9; k++) { const i = p.at(q.i + Math.round((sg * (9 + k * 3.5)) / p.ds)), x = p.x[i], z = p.z[i]; if (p.kind?.[i] || (map.cross || []).some((e) => e !== c && Math.hypot(e.x - x, e.z - z) < 7) || at.some((e) => Math.hypot(e[0] - x, e[2] - z) < 2.5)) continue; at.push([x, world.ground(x, z, world.near(x, z, {})), z]); }
  }
  if (!at.length) return null;
  const g = new THREE.CylinderGeometry(0.04, 0.045, 0.75, 7, 6).translate(0, 0.375, 0), foot = new THREE.CylinderGeometry(0.1, 0.12, 0.05, 8).translate(0, 0.025, 0);
  const N = (a) => { const n = g.attributes[a], m = foot.attributes[a], q = new Float32Array(n.array.length + m.array.length); q.set(n.array); q.set(m.array, n.array.length); return new THREE.BufferAttribute(q, n.itemSize); };
  const H = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) H.setAttribute(a, N(a)); H.setIndex([...g.index.array, ...Array.from(foot.index.array, (v) => v + g.attributes.position.count)]);
  const u = { uPc: { value: Array.from({ length: 8 }, () => new THREE.Vector3(1e6, 0, 1e6)) } };
  const M = mat({ roughness: 0.55 }, { uniforms: u, vh: 'uniform vec3 uPc[8]; varying float vH;', fh: 'varying float vH;',
    v: 'vH = position.y; { vec3 c = (modelMatrix * instanceMatrix[3]).xyz; for (int i = 0; i < 8; i++) { vec2 d = c.xz - uPc[i].xz; float l = length(d), k = smoothstep(2.4, 1.1, l) * step(abs(c.y - uPc[i].y), 3.), a = k * 1.4; vec2 n = d / max(l, .01); transformed.xz += n * sin(a) * position.y; transformed.y = transformed.y * cos(a); if (k > .01) break; } }',
    color: 'diffuseColor.rgb = vH < .06 ? vec3(.05) : mix(vec3(.85, .13, .02), vec3(.9), step(.5, fract(vH / .26 - .55)) * step(.28, vH));',
    emis: 'totalEmissiveRadiance += vec3(.9, .5, .3) * step(.28, vH) * uNight * .12;' });
  const cells = new Map(); for (const a of at) { const k = Math.floor(a[0] / 300) + ',' + Math.floor(a[2] / 300); (cells.get(k) || cells.set(k, []).get(k)).push(a); }
  const list = []; for (const L of cells.values()) { const im = new THREE.InstancedMesh(H, M, L.length); L.forEach((a, i) => im.setMatrixAt(i, A.makeTranslation(a[0], a[1] + 0.01, a[2]))); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); list.push(im); }
  return { list, u, n: at.length };
}
