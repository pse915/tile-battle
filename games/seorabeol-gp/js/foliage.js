// 식물: 가까우면 입체 나무, 멀면 미리 찍어 둔 그림판(임포스터). 풀·꽃잎·청사초롱 가로등
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat } from './gfx.js';
import { rng } from './course.js';

const SIZE = [[11.4, 8.6], [9.4, 11.5], [9.6, 10.4], [7.4, 12.6]]; // 종류별 [폭, 높이]

/** 사진 잎으로 엮은 그림(tools/gp-foliage.py). 칸: 넓은잎 | 솔가지 | 하트잎 | 꽃 / 껍질 | 풀 | (빈 칸) | 마른 풀 */
let atlasP = null;
const atlas = (small) => atlasP ||= new THREE.TextureLoader().loadAsync(new URL(`../photo/${small ? 's/' : ''}foliage.webp`, import.meta.url).href).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = small ? 2 : 4; return t; });
const CELL = { leaf: [0.125, 0.75], pine: [0.375, 0.75], heart: [0.625, 0.75], flower: [0.875, 0.75] };

/** 나무: 줄기에서 가지가 갈라져 나가고 가지 끝마다 잎가지 그림을 붙임. kind 0 벚나무 1 소나무 2 느티·단풍 3 은행(곧고 뾰족) */
function treeGeo(kind) {
  const r = rng(100 + kind), P = [], N = [], UV = [], L = [], V = (x, y, z) => new THREE.Vector3(x, y, z), a = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0);
  const tri = (p, n, uv, l) => { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); UV.push(...uv); L.push(...l); };
  const tube = (p, q, r0, r1, seg) => {
    d.subVectors(q, p).normalize(); a.set(0.13, 0, 1).cross(d).normalize(); b.crossVectors(d, a);
    const ring = (c, R, i) => { const t = (i / seg) * Math.PI * 2, n = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); return [c.clone().addScaledVector(n, R), n]; }, v1 = 0.02 + Math.min(0.46, p.distanceTo(q) * 0.12);
    for (let i = 0; i < seg; i++) { const [A, n1] = ring(p, r0, i), [B, n2] = ring(p, r0, i + 1), [C] = ring(q, r1, i), [D] = ring(q, r1, i + 1), u0 = (i / seg) * 0.23 + 0.01, u1 = ((i + 1) / seg) * 0.23 + 0.01, l = [0, 1]; tri(A, n1, [u0, 0.02], l); tri(B, n2, [u1, 0.02], l); tri(C, n1, [u0, v1], l); tri(B, n2, [u1, 0.02], l); tri(D, n2, [u1, v1], l); tri(C, n1, [u0, v1], l); }
  };
  const K = [{ h: 2.1, top: 7, mid: V(0, 4.9, 0), rx: 4.1, ry: 2.5, n: 9, len: 3.2, up: 0.5, s: 1.55 }, { h: 5.4, top: 9.6, mid: V(0.1, 8, 0), rx: 3.3, ry: 2.3, n: 12, len: 2.5, up: 0.26, s: 1.65 }, { h: 2.9, top: 8.6, mid: V(0, 6, 0), rx: 3.3, ry: 3.2, n: 8, len: 2.7, up: 0.75, s: 1.8 }, { h: 2.2, top: 11, mid: V(0, 6.2, 0), rx: 2.4, ry: 5, n: 15, len: 2, up: 0.5, s: 1.7 }][kind];
  const uv = CELL[['flower', 'pine', 'leaf', 'heart'][kind]];
  const card = (c, s, flat) => { // 잎가지 그림 한 장: 나무 바깥을 보게 하되 많이 흩뜨림
    const o = V((c.x - K.mid.x) / K.rx, (c.y - K.mid.y) / K.ry, (c.z - K.mid.z) / K.rx), q = V(o.x + (r() - 0.5) * 1.5, o.y + (r() - 0.5) * 1.3 + flat, o.z + (r() - 0.5) * 1.5).normalize(), x = V(0, 1, 0).cross(q); if (x.length() < 0.1) x.set(1, 0, 0); x.normalize();
    const y = V(0, 0, 0).crossVectors(q, x), t = r() * 6.28, X = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)), Y = x.clone().multiplyScalar(-Math.sin(t)).addScaledVector(y, Math.cos(t)), dep = Math.min(1, o.length()), v0 = 0.9 + r() * 0.2;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const p = c.clone().addScaledVector(X, i * s * 0.5).addScaledVector(Y, j * s * 0.5), n = V((p.x - K.mid.x) / K.rx, (p.y - K.mid.y) / K.ry + 0.4, (p.z - K.mid.z) / K.rx).addScaledVector(q, 0.35).normalize();
      const ao = Math.min(1.08, (0.34 + 0.4 * dep + 0.34 * Math.max(0, Math.min(1, (p.y - K.mid.y) / (K.ry * 2) + 0.5))) * v0); // 안쪽과 아래는 그늘
      tri(p, n, [uv[0] + i * 0.1225, uv[1] + j * 0.245], [1, ao]);
    }
  };
  // 줄기: 살짝 휘어 올라감(소나무는 많이)
  const bend = [0.2, 0.42, 0.16, 0.06][kind], R0 = [0.26, 0.27, 0.27, 0.24][kind], J = 5, T = [V(0, -0.3, 0)];
  for (let i = 1; i <= J; i++) T.push(V(Math.sin(i * 1.05 + kind) * bend, (K.top * 0.86 * i) / J, Math.cos(i * 1.2 + kind) * bend));
  const on = (y) => { const k = Math.min(J - 1, Math.max(0, Math.floor((y / (K.top * 0.86)) * J))); return T[k].clone().lerp(T[k + 1], Math.min(1, Math.max(0, (y - T[k].y) / (T[k + 1].y - T[k].y)))); };
  for (let i = 0; i < J; i++) tube(T[i], T[i + 1], R0 * (1 - (i / J) * 0.85), R0 * (1 - ((i + 1) / J) * 0.85), i < 2 ? 7 : 5);
  for (let i = 0; i < K.n; i++) {
    const t = (i + 0.3) / K.n, y = K.h + (K.top * 0.84 - K.h) * t, s = on(y), g = i * 2.4 + r() * 0.5, taper = kind === 3 ? 1.15 - t * 0.8 : kind === 1 ? 1.05 - Math.abs(t - 0.45) * 0.5 : 1.1 - t * 0.45, len = K.len * taper * (0.85 + r() * 0.3), e = V(Math.cos(g), K.up + r() * 0.25 + t * 0.4, Math.sin(g)).normalize();
    const m = s.clone().addScaledVector(e, len * 0.55), q = m.clone().addScaledVector(V(e.x, e.y * 0.55, e.z).normalize(), len * 0.55); tube(s, m, 0.1 * (1.2 - t * 0.6), 0.06, 4); tube(m, q, 0.06, 0.02, 3);
    const flat = kind === 1 ? 0.9 : 0;
    card(q, K.s * (0.85 + r() * 0.3), flat); card(m.clone().lerp(q, 0.45).add(V((r() - 0.5) * 0.9, 0.25, (r() - 0.5) * 0.9)), K.s, flat); if (kind !== 1) card(m.clone().add(V((r() - 0.5) * 0.8, 0.35, (r() - 0.5) * 0.8)), K.s * 0.9, flat);
    if (kind < 2) for (let k = 0; k < 4; k++) { const u = 0.35 + r() * 0.7; card(s.clone().lerp(q, u).add(V((r() - 0.5) * 2, (r() - 0.25) * (kind ? 0.7 : 1.2), (r() - 0.5) * 2)), K.s * (0.85 + r() * 0.4), flat); } // 작은 잎뭉치를 촘촘히
    for (let k = 0; k < (kind === 3 ? 2 : 3); k++) { // 잔가지
      const h = g + (k - 1) * 0.95 + (r() - 0.5) * 0.4, f = V(Math.cos(h), K.up * 0.7 + (r() - 0.3) * 0.5, Math.sin(h)).normalize(), z = s.clone().lerp(q, 0.5 + r() * 0.35).addScaledVector(f, len * (0.45 + r() * 0.3)); tube(m, z, 0.04, 0.012, 3); card(z, K.s * (0.8 + r() * 0.35), flat); if (k < 2) card(z.clone().add(V((r() - 0.5) * 1.1, (r() - 0.3) * (kind === 1 ? 0.35 : 1), (r() - 0.5) * 1.1)), K.s * 0.85, flat);
    }
  }
  for (let i = 0; i < (kind === 1 ? 5 : 7); i++) { const t = i * 2.4, q = (i / 7) * (kind === 3 ? 0.5 : 1.5); card(V(T[J].x + Math.cos(t) * q, K.top * 0.86 + (kind === 3 ? 0.9 - q : 0.5) - q * 0.2, T[J].z + Math.sin(t) * q), K.s, kind === 1 ? 0.9 : 0.4); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(L, 2));
  return g;
}

export async function buildFoliage(scene, renderer, world, onStep) {
  const small = matchMedia('(pointer: coarse)').matches, map = await atlas(small), T = world.map.plant(world);
  onStep(0.3);
  const leafMat = mat({ map, alphaTest: 0.42, side: THREE.DoubleSide }, {
    vh: 'attribute vec2 aLeaf; varying vec2 vLeaf;',
    v: `vLeaf = aLeaf;
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz; float ws = sin(uTime * 1.5 + ip.x * .12 + position.y) + .5 * sin(uTime * 3.7 + ip.z * .3 + position.x * 2.);
        transformed.xz += vec2(.045, .03) * ws * smoothstep(1.5, 7., position.y);
      #endif`,
    vc: 'vColor.rgb = mix(vec3(.3, .25, .2), vColor.rgb * aLeaf.y * 1.25, aLeaf.x);',
    fh: 'varying vec2 vLeaf;',
    normal: 'normal = normalize(vNormal);',
    emis: 'totalEmissiveRadiance += diffuseColor.rgb * uSunCol * vLeaf.x * .16 * pow(max(dot(normalize(vW - cameraPosition), uSun), 0.), 3.);',
  }, THREE.MeshLambertMaterial);
  const geos = [0, 1, 2, 3].map(treeGeo), NEAR_MAX = 420;
  geos.forEach((g, k) => { g.computeBoundingBox(); const b = g.boundingBox; SIZE[k] = [2 * Math.max(-b.min.x, b.max.x) + 0.2, b.max.y + 0.2]; }); // 먼 나무 그림의 틀을 실제 나무 크기에 맞춤(윗부분이 잘리지 않게)
  const white = new THREE.Color(1, 1, 1);
  const near = geos.map((g) => {
    const m = new THREE.InstancedMesh(g, leafMat, NEAR_MAX);
    m.setColorAt(0, white); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; scene.add(m);
    m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42 });
    return m;
  });
  // 멀리 보이는 그림판
  const Q = small ? 1 : 2;
  const rt = new THREE.WebGLRenderTarget(1024 * Q, 384 * Q, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const U = { uNearR: { value: 120 }, uEye: { value: new THREE.Vector3() }, uThin: { value: 1 } };
  const farMat = mat({ map: rt.texture, alphaTest: 0.35, side: THREE.DoubleSide }, {
    uniforms: U, vh: 'uniform float uNearR; uniform vec3 uEye; uniform float uThin;',
    // 멀수록 나무를 솎아 내고 남은 나무를 키움(겹쳐 그리는 양을 줄임)
    v: 'float dd = distance(instanceMatrix[3].xyz, uEye), keep = clamp(uThin * 700. / max(dd, 1.), .2, 1.), hh = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453); if (dd < uNearR || hh > keep) transformed *= 0.; else transformed *= 1. + (1. - keep) * .55;',
    // 가장자리를 잎처럼 들쭉날쭉하게, 속은 잎뭉치처럼 얼룩지게(줄어든 그림이 매끈한 덩어리로 보이지 않게)
    color: 'diffuseColor.rgb /= max(diffuseColor.a, .05); { float z = length(vViewPosition); if (diffuseColor.a < .12) discard; vec4 b = texture2D(uNoise, vMapUv * vec2(12., 3.)); float n = b.g * .5 + b.r * .5 - .5; diffuseColor.a = diffuseColor.a * (1. + min(z * .0016, 1.4)) + n * 1.5; diffuseColor.rgb *= clamp(1. + n * 2.4, .45, 1.5); }',
    normal: 'normal = normalize(vNormal);',
    emis: 'totalEmissiveRadiance += diffuseColor.rgb * uSunCol * .12 * pow(max(dot(normalize(vW - cameraPosition), uSun), 0.), 3.);',
  }, THREE.MeshLambertMaterial);
  const farGeo = SIZE.map(([w, h], k) => {
    const P = [], N = [], UV = [], I = [];
    [[1, 0], [0, 1]].forEach(([x, z], q) => {
      for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push((i * x * w) / 2, j * h - 0.1, (i * z * w) / 2); N.push(i * x * 0.55, 0.55 + j * 0.3, i * z * 0.55); UV.push((k + 0.5 + i * 0.495) / 4, j * 0.995 + 0.002); }
      I.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
    return g;
  });
  const o = new THREE.Object3D(), col = new THREE.Color(), CELL = 512, far = [], hash = new Map(), HC = 32;
  // 빈터(주차장·텃밭 등) 안의 저절로 난 나무는 비우고, 빈터에 맞춰 심은 나무·덤불을 더함
  if (world.lots) { T.forEach((list, k) => { const keep = list.filter((t) => !world.lotAt(t.x, t.z)); list.length = 0; list.push(...keep, ...world.lotTrees.filter((t) => t.k === k)); }); if (T.bush) { const keep = T.bush.filter((t) => !world.lotAt(t.x, t.z)); keep.push(...world.lotBush); T.bush = keep; } }
  T.forEach((list, k) => {
    const cells = new Map();
    for (const t of list) {
      t.k = k;
      const c = Math.floor(t.x / CELL) + ',' + Math.floor(t.z / CELL), h = Math.floor(t.x / HC) * 4096 + Math.floor(t.z / HC);
      (cells.get(c) || cells.set(c, []).get(c)).push(t); (hash.get(h) || hash.set(h, []).get(h)).push(t);
    }
    for (const C of cells.values()) {
      const m = new THREE.InstancedMesh(farGeo[k], farMat, C.length);
      C.forEach((t, i) => { o.position.set(t.x, t.y, t.z); o.rotation.y = t.a; o.scale.setScalar(t.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, col.setScalar(t.c)); });
      m.computeBoundingSphere(); m.matrixAutoUpdate = false; scene.add(m); far.push(m);
    }
  });
  // 덤불: 잎가지 그림 다섯 장. 160m 칸으로 나눠 가까운 칸만 그림
  const bushMat = mat({ map, alphaTest: 0.42, side: THREE.DoubleSide }, { vh: 'attribute vec2 aLeaf;', vc: 'vColor.rgb = vColor.rgb * aLeaf.y * 1.25;', normal: 'normal = normalize(vNormal);' }, THREE.MeshLambertMaterial), bushes = [];
  if (T.bush?.length) {
    const r = rng(55), P = [], N = [], UV = [], L = [], uv = [0.125, 0.75];
    for (let q = 0; q < 5; q++) { const a = q * 1.26 + r() * 0.4, c = Math.cos(a), s = Math.sin(a), ox = Math.cos(a + 1.2) * 0.35, oz = Math.sin(a + 1.2) * 0.35, lean = 0.25 + r() * 0.3, H = 1.35 + r() * 0.5; for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { P.push(ox + c * i * 0.95 - s * j * lean, j * H, oz + s * i * 0.95 + c * j * lean); N.push(c * i * 0.4 - s * 0.2, 0.85, s * i * 0.4 + c * 0.2); UV.push(uv[0] + i * 0.1225, uv[1] + (j * 2 - 1) * 0.245); L.push(1, 0.42 + j * 0.55); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(L, 2));
    const cells = new Map(); for (const t of T.bush) { const k = Math.floor(t.x / 160) + ',' + Math.floor(t.z / 160); (cells.get(k) || cells.set(k, []).get(k)).push(t); }
    for (const C of cells.values()) { const m = new THREE.InstancedMesh(g, bushMat, C.length); C.forEach((t, i) => { o.position.set(t.x, t.y, t.z); o.rotation.y = t.a; o.scale.setScalar(t.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, col.setScalar(t.c)); }); m.computeBoundingSphere(); m.matrixAutoUpdate = false; m.receiveShadow = true; scene.add(m); bushes.push(m); }
  }
  // 빈터의 풀과 텃밭 작물: 90m 칸마다 한 번에 그림. d: 0 풀 1 마른 풀 2~4 작물
  const weeds = []; if (world.weeds?.length) {
    const P = [], N = [], UV = [], L = [], g = new THREE.BufferGeometry(); for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI, x = Math.cos(a) * 0.55, z = Math.sin(a) * 0.55; for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { P.push(x * i, j * 0.95, z * i); N.push(0, 1, 0); UV.push(0.375 + i * 0.1225, 0.005 + j * 0.485); L.push(j); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aTop', new THREE.Float32BufferAttribute(L, 1));
    const M = mat({ map, alphaTest: 0.38, side: THREE.DoubleSide }, { vh: 'attribute float aTop; varying float vTop;', v: 'vTop = aTop; transformed.xz += aTop * .07 * sin(uTime * 1.9 + instanceMatrix[3].xz * .4);', fh: 'varying float vTop;', color: 'diffuseColor.rgb = vColor.rgb * mix(.42, 1.1, vTop) * (.55 + .9 * sqrt(dot(texture2D(map, vMapUv).rgb, vec3(.33))));', normal: 'normal = normalize(vNormal);' }, THREE.MeshLambertMaterial);
    const C = [[0.2, 0.25, 0.07], [0.36, 0.27, 0.145], [0.17, 0.34, 0.09], [0.13, 0.27, 0.1], [0.24, 0.36, 0.08]], cells = new Map(); for (const t of world.weeds) { const k = Math.floor(t.x / 90) + ',' + Math.floor(t.z / 90); (cells.get(k) || cells.set(k, []).get(k)).push(t); }
    for (const c of cells.values()) { const m = new THREE.InstancedMesh(g, M, c.length); for (let i = c.length - 1; i > 0; i--) { const j = (i * 7919 + 13) % (i + 1), q = c[i]; c[i] = c[j]; c[j] = q; } c.forEach((t, i) => { o.position.set(t.x, t.y, t.z); o.rotation.y = t.a; o.scale.set(t.s * (t.d > 1 ? 1.1 : 1.25), t.s, t.s * (t.d > 1 ? 1.1 : 1.25)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); const q = C[t.d]; m.setColorAt(i, col.setRGB(q[0] * t.c, q[1] * t.c, q[2] * t.c)); }); m.computeBoundingSphere(); m.matrixAutoUpdate = false; m.receiveShadow = true; m.userData.n = c.length; scene.add(m); weeds.push(m); } world.weeds = null; }
  onStep(0.8);
  // 벚꽃 그림은 봄에만: 다른 계절에는 벚나무도 잎 그림을 씀
  let inBloom = true; const bloom = (on) => { if (on === inBloom) return; inBloom = on; const g = geos[0], u = g.attributes.uv, l = g.attributes.aLeaf; for (let i = 0; i < u.count; i++) if (l.getX(i) > 0.5) u.setX(i, u.getX(i) + (on ? 0.75 : -0.75)); u.needsUpdate = true; };
  const bake = () => {
    const s = new THREE.Scene(), c = new THREE.OrthographicCamera(0, 1, 1, 0, 0.1, 60);
    const flat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, c: { value: new THREE.Color() } }, side: THREE.DoubleSide,
      vertexShader: 'attribute vec2 aLeaf; varying vec2 vL, vU; void main(){ vL = aLeaf; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 c; varying vec2 vL, vU; void main(){ vec4 t = texture2D(map, vU); if (t.a < .42) discard; gl_FragColor = vec4(t.rgb * mix(vec3(.3, .25, .2), c * vL.y * 1.25, vL.x), 1.); }',
    });
    const old = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha();
    renderer.setClearColor(0, 0); renderer.setRenderTarget(rt); renderer.clear();
    const ac = renderer.autoClear; renderer.autoClear = false;
    SIZE.forEach(([w, h], k) => {
      s.clear(); s.add(new THREE.Mesh(geos[k], flat)); flat.uniforms.c.value.copy(tint[k]);
      c.left = -w / 2; c.right = w / 2; c.bottom = -0.1; c.top = h; c.position.set(0, 0, 30); c.updateProjectionMatrix();
      rt.viewport.set(k * 256 * Q, 0, 256 * Q, 384 * Q); renderer.setRenderTarget(rt); renderer.render(s, c);
    });
    rt.viewport.set(0, 0, 1024 * Q, 384 * Q); renderer.setRenderTarget(null); renderer.autoClear = ac; renderer.setClearColor(old, oa);
  };
  const tint = [0, 1, 2, 3].map(() => new THREE.Color());

  const grass = buildGrass(scene, world, map), petals = buildPetals(scene), lamps = buildLamps(scene, world);
  onStep(1);
  let last = null, R = 110; const dir = new THREE.Vector2();
  let leafAll = false;
  const api = {
    dispose() { rt.dispose(); },
    trees: T, far, near, hash, HC, lamps, grass, petals,
    setSeason(S) { bloom(!!S.fall && !/가을/.test(S.name)); leafAll = /가을/.test(S.name); S.leaves.forEach((c, i) => tint[i].set(c)); bushMat.color.copy(tint[2]).lerp(tint[1], 0.55); bake(); petals.set(S.fall); last = null; },
    setQuality(q) { R = [44, 62, 78, 115][q]; U.uThin.value = [0.6, 0.9, 1.4, 2.2][q]; U.uNearR.value = R; grass.set([0, 5000, 11000, 16000][q]); for (const m of weeds) m.count = Math.ceil(m.userData.n * [0.5, 0.7, 1, 1][q]); last = null; },
    /** fx, fz: 보는 방향. 등 뒤의 나무는 그림자에 필요한 것만 남김 */
    update(cam, fx = 0, fz = 0) {
      petals.m.material.uniforms.uEye.value.copy(cam); grass.u.uEye.value.copy(cam);
      if (last && last.distanceToSquared(cam) < 64 && dir.x * fx + dir.y * fz > 0.97) return;
      dir.set(fx, fz);
      last = (last || new THREE.Vector3()).copy(cam); U.uEye.value.copy(cam);
      for (const m of weeds) { const s = m.boundingSphere; m.visible = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) < R * 0.7 + 25 + s.radius; }
      for (const m of bushes) { const s = m.boundingSphere; m.visible = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) < R * 0.55 + 55 + s.radius; }
      const cnt = [0, 0, 0, 0]; let pink = 0;
      const a = Math.floor((cam.x - R) / HC), b = Math.floor((cam.x + R) / HC), c = Math.floor((cam.z - R) / HC), d = Math.floor((cam.z + R) / HC);
      for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) {
        const L = hash.get(i * 4096 + j); if (!L) continue;
        for (const t of L) {
          const q = (t.x - cam.x) ** 2 + (t.y - cam.y) ** 2 + (t.z - cam.z) ** 2;
          if (q >= R * R || cnt[t.k] >= NEAR_MAX || (q > 2500 && (t.x - cam.x) * fx + (t.z - cam.z) * fz < 0.35 * Math.sqrt(q) - 12)) continue;
          if ((t.k === 0 || (leafAll && t.k !== 1)) && q < 3600) pink++; // 봄 꽃잎은 벚나무에서만, 가을 낙엽은 소나무 빼고 모두
          o.position.set(t.x, t.y, t.z); o.rotation.y = t.a; o.scale.setScalar(t.s); o.updateMatrix();
          near[t.k].setMatrixAt(cnt[t.k], o.matrix); near[t.k].setColorAt(cnt[t.k]++, col.copy(tint[t.k]).multiplyScalar(t.c));
        }
      }
      near.forEach((m, k) => { m.count = cnt[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
      petals.m.material.uniforms.uAmt.value = Math.min(1, pink / 14);
    },
  };
  return api;
}

function buildGrass(scene, world, map) {
  const { W, D, H, RD, mix, bounds: WORLD } = world, hd = new Float32Array(W * D * 2);
  for (let i = 0; i < W * D; i++) (hd[i * 2] = H[i]), (hd[i * 2 + 1] = RD[i]);
  const ht = new THREE.DataTexture(hd, W, D, THREE.RGFormat, THREE.FloatType); ht.needsUpdate = true;
  const mt = new THREE.DataTexture(mix.MX, mix.mw, mix.md); mt.magFilter = mt.minFilter = THREE.LinearFilter; mt.needsUpdate = true;
  const P = [], UV = [], N = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI, x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.5;
    for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { P.push(x * i, j, z * i); UV.push(0.375 + i * 0.1225, 0.005 + j * 0.485); N.push(0, 1, 0); }
  }
  const g = new THREE.InstancedBufferGeometry(), r = rng(9), MAX = 11000, S = 76, off = new Float32Array(MAX * 4);
  for (let i = 0; i < MAX; i++) { off[i * 4] = r() * S; off[i * 4 + 1] = r() * S; off[i * 4 + 2] = r() * 6.28; off[i * 4 + 3] = 0.6 + r() * 0.8; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
  const u = { uEye: { value: new THREE.Vector3() }, uHt: { value: ht }, uMt: { value: mt } };
  const m = new THREE.Mesh(g, mat({ map, alphaTest: 0.4, side: THREE.DoubleSide }, {
    uniforms: u,
    vh: `attribute vec4 aOff; uniform vec3 uEye; uniform highp sampler2D uHt; uniform sampler2D uMt; uniform sampler2D uNoise; varying float vY, vR, vReed;
      vec2 hr(vec2 p){ vec2 g = (p - vec2(${WORLD.x0}., ${WORLD.z0}.)) / ${WORLD.cell}.; ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
        return mix(mix(texelFetch(uHt, i, 0).rg, texelFetch(uHt, i + ivec2(1, 0), 0).rg, f.x), mix(texelFetch(uHt, i + ivec2(0, 1), 0).rg, texelFetch(uHt, i + ivec2(1, 1), 0).rg, f.x), f.y); }`,
    v: `vec2 q = aOff.xy + floor((uEye.xz - aOff.xy) / ${S}. + .5) * ${S}.; vec2 hh = hr(q); float dd = distance(q, uEye.xz);
      vec2 muv = (q - vec2(${WORLD.x0}., ${WORLD.z0}.)) / (${WORLD.cell * 2}. * vec2(${mix.mw}., ${mix.md}.));
      float den = texture2D(uMt, muv).a * smoothstep(8.2, 9.6, hh.y) * smoothstep(${S / 2}., ${S / 2 - 9}., dd);
      float sc = smoothstep(.12, .5, den) * (.55 + .45 * aOff.w); float ca = cos(aOff.z), sa = sin(aOff.z);
      transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz * sc * 1.1; vY = position.y; vR = fract(aOff.z * 7.); float reed = step(.8, vR) * step(.45, texture2D(uNoise, q * .013).g); transformed.y *= sc * (.44 + reed * .7); vReed = reed;
      #ifdef USE_MAP
        vMapUv.x += .5 * reed;
      #endif
      transformed.xz += position.y * .1 * sc * vec2(sin(uTime * 2.1 + q.x * .35), cos(uTime * 1.7 + q.y * .3));
      transformed += vec3(q.x, hh.x - .05 + .32 * (1. - smoothstep(8., 11.5, hh.y)), q.y);`,
    fh: 'varying float vY, vR, vReed; uniform vec3 uGrassA, uGrassB;',
    color: 'diffuseColor.rgb = mix(vec3(.26), sqrt(diffuseColor.rgb) * .62, .75) * mix(mix(uGrassA, uGrassB, vR * .6 + vY * .4) * 1.85, vec3(.9, .76, .5), vReed) * mix(.75, 1., vY);', normal: 'normal = normalize(vNormal);',
  }, THREE.MeshLambertMaterial));
  m.frustumCulled = false; m.receiveShadow = true; scene.add(m);
  return { m, u, set(n) { g.instanceCount = n; m.visible = n > 0; } };
}

function buildPetals(scene) {
  const n = 700, r = rng(3), p = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) { p[i * 3] = r() * 50; p[i * 3 + 1] = r() * 12; p[i * 3 + 2] = r() * 50; s[i] = r(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uEye: { value: new THREE.Vector3() }, uT: { value: 0 }, uAmt: { value: 0 }, uC: { value: new THREE.Color('#ffdfe9') }, uL: { value: 1 } }, transparent: true, depthWrite: false,
    vertexShader: `attribute float aS; uniform vec3 uEye; uniform float uT, uAmt; varying float vA, vR;
      void main(){ vec3 q = position + vec3(uT * (1.1 + aS) + sin(uT * 1.3 + aS * 40.) * .6, -uT * (.7 + aS * .7), cos(uT + aS * 30.) * .7);
        q = mod(q - uEye + vec3(25., 4., 25.), vec3(50., 12., 50.)) - vec3(25., 4., 25.) + uEye;
        vA = step(aS, uAmt); vR = uT * (2. + aS * 4.) + aS * 20.; vec4 v = viewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * v; gl_PointSize = vA * clamp(62. / -v.z, 1.5, 14.); }`,
    fragmentShader: 'uniform vec3 uC; uniform float uL; varying float vA, vR; void main(){ vec2 p = gl_PointCoord - .5; float c = cos(vR), s = sin(vR); p = mat2(c, s, -s, c) * p; p.y *= 1.2 + abs(sin(vR * 1.7)) * 2.5; if (vA < .5 || length(p) > .48) discard; gl_FragColor = vec4(uC * uL, .9); }',
  }));
  m.frustumCulled = false; scene.add(m);
  return { m, set(c) { m.visible = !!c; if (c) m.material.uniforms.uC.value.set(c); } };
}

/** 청사초롱 모양 가로등 — 길 셰이더의 빛 웅덩이(40m마다 번갈아)와 같은 자리에 세움 */
function buildLamps(scene, world) {
  const part = (g, c, e) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), b = new Float32Array(n).fill(e), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('aE', new THREE.BufferAttribute(b, 1)); return g; };
  const C = (a, b, h, y, x = 0, n = 10) => new THREE.CylinderGeometry(a, b, h, n).translate(x, y, 0);
  const g = world.map.coast ? mergeGeometries([ // 해안 도시: 높은 LED 가로등
    part(C(0.07, 0.13, 8.4, 4.2), world.map.lampColor || '#8d9499', 0), part(C(0.2, 0.24, 0.5, 0.25), '#6d7377', 0),
    part(new THREE.BoxGeometry(2.6, 0.1, 0.12).rotateZ(0.1).translate(1.2, 8.5, 0), world.map.lampColor || '#8d9499', 0), part(new THREE.BoxGeometry(0.8, 0.1, 0.3).translate(2.5, 8.58, 0), '#e8e4da', 1),
  ]) : mergeGeometries([
    part(C(0.07, 0.11, 5.6, 2.8), '#23262b', 0), part(C(0.2, 0.26, 0.5, 0.25), '#23262b', 0),
    part(new THREE.BoxGeometry(1.7, 0.09, 0.09).translate(0.75, 5.45, 0), '#23262b', 0),
    part(C(0.3, 0.3, 0.42, 4.95, 1.4, 12), '#d2322c', 1), part(C(0.3, 0.3, 0.3, 4.59, 1.4, 12), '#2d56b8', 1),
    part(C(0.18, 0.34, 0.12, 5.22, 1.4, 12), '#c9a24b', 0), part(C(0.32, 0.2, 0.08, 4.4, 1.4, 12), '#c9a24b', 0),
  ]);
  const spots = [];
  for (const r of world.roads) {
    const p = r.path;
    for (let k = 0; ; k++) {
      const s = 20 + k * 40, n = Math.round(s / p.ds);
      if (n >= r.to) break;
      if (n < r.from) continue;
      const i = p.at(n), sg = k % 2 ? 1 : -1, x = p.x[i] + p.nx[i] * sg * 8.7, z = p.z[i] + p.nz[i] * sg * 8.7;
      if (world.roadDist(x, z) < 7.2 || world.map.noLamp(x, z, i)) continue;
      spots.push([x, world.ground(x, z, world.near(x, z, {})), z, Math.atan2(p.tx[i], p.tz[i]) + (sg > 0 ? 0 : Math.PI)]);
    }
  }
  const m = mat({ vertexColors: true, roughness: 0.5 }, { vh: 'attribute float aE; varying float vE;', v: 'vE = aE;', fh: 'varying float vE;', emis: 'totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1., .55, .22), .45) * vE * (uNight > .5 ? 7. : uNight * 6.);' });
  const cells = new Map(), o = new THREE.Object3D();
  for (const s of spots) { const k = Math.floor(s[0] / 600) + ',' + Math.floor(s[2] / 600); (cells.get(k) || cells.set(k, []).get(k)).push(s); }
  for (const c of cells.values()) {
    const im = new THREE.InstancedMesh(g, m, c.length);
    c.forEach((s, i) => { o.position.set(s[0], s[1], s[2]); o.rotation.y = s[3]; o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.computeBoundingSphere(); im.castShadow = true; scene.add(im);
  }
  return spots;
}
