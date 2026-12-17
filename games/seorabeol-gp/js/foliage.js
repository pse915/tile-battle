// 식물: 가까우면 입체 나무, 멀면 미리 찍어 둔 그림판(임포스터). 풀·꽃잎·청사초롱 가로등
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, canvasTex } from './gfx.js';
import { WORLD, PLACES, TOMBS, LAKE_Y, rng, lakeDist, pondDist, riverDist, noise } from './course.js';

const SIZE = [[9.4, 7.6], [8.4, 11.5], [7.4, 9.6], [6.2, 12]]; // 종류별 [폭, 높이]

function atlas() {
  return canvasTex(1024, 1024, (c) => {
    const r = rng(5);
    const at = (x, y, f) => { c.save(); c.beginPath(); c.rect(x, y, 512, 512); c.clip(); c.translate(x + 256, y + 256); f(); c.restore(); };
    // 잎·꽃 뭉치
    at(0, 0, () => {
      const tw = Array.from({ length: 34 }, () => [r() * 7, Math.sqrt(r()) * 190, 26 + r() * 44]);
      for (let i = 0; i < 2600; i++) {
        const w = tw[i % 34], e = r() * 7, f = Math.sqrt(r()) * w[2], v = 120 + (i / 2600) * 115 + r() * 20, X = Math.cos(w[0]) * w[1] + Math.cos(e) * f, Y = Math.sin(w[0]) * w[1] + Math.sin(e) * f, a = Math.atan2(Y, X), d = Math.hypot(X, Y);
        c.fillStyle = `rgb(${v},${v},${v})`;
        c.save(); c.translate(Math.cos(a) * d, Math.sin(a) * d); c.rotate(r() * 7);
        c.beginPath(); c.ellipse(0, 0, 5 + r() * 6, 3 + r() * 4, 0, 0, 7); c.fill(); c.restore();
      }
    });
    // 솔잎 다발
    at(512, 0, () => {
      for (let k = 0; k < 46; k++) {
        const a = r() * 7, d = Math.sqrt(r()) * 185, x = Math.cos(a) * d, y = Math.sin(a) * d * 0.75;
        for (let i = 0; i < 26; i++) {
          const b = r() * 7, l = 28 + r() * 34, v = 110 + r() * 140;
          c.strokeStyle = `rgb(${v},${v},${v})`; c.lineWidth = 2.6;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); c.stroke();
        }
      }
    });
    // 나무껍질
    at(0, 512, () => {
      c.fillStyle = '#b5b5b5'; c.fillRect(-256, -256, 512, 512);
      for (let i = 0; i < 900; i++) { const v = 60 + r() * 190; c.fillStyle = `rgba(${v},${v},${v},.35)`; c.fillRect(-256 + r() * 512, -256 + r() * 512, 4 + r() * 12, 30 + r() * 110); }
    });
    // 풀
    at(512, 512, () => {
      for (let i = 0; i < 110; i++) {
        const x = -225 + r() * 450, h = 190 + r() * 300, b = (r() - 0.5) * 150, v = 130 + r() * 125, w = 6 + r() * 7;
        const g = c.createLinearGradient(0, 256, 0, 256 - h);
        g.addColorStop(0, `rgb(${v * 0.35},${v * 0.35},${v * 0.35})`); g.addColorStop(1, `rgb(${v},${v},${v})`);
        c.fillStyle = g; c.beginPath(); c.moveTo(x - w, 256); c.quadraticCurveTo(x, 256 - h * 0.6, x + b, 256 - h); c.quadraticCurveTo(x + w, 256 - h * 0.5, x + w, 256); c.fill();
      }
    });
  });
}

function treeGeo(kind) {
  const r = rng(100 + kind), P = [], N = [], UV = [], L = [];
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const tri = (p, n, uv, l) => { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); UV.push(...uv); L.push(...l); };
  const tube = (p, q, r0, r1, seg = 6) => {
    const d = v.subVectors(q, p).normalize(); a.set(0, 0, 1).cross(d).normalize(); b.crossVectors(d, a);
    const ring = (c, R, i) => { const t = (i / seg) * Math.PI * 2, n = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); return [c.clone().addScaledVector(n, R), n]; };
    for (let i = 0; i < seg; i++) {
      const [A, n1] = ring(p, r0, i), [B, n2] = ring(p, r0, i + 1), [C] = ring(q, r1, i), [D] = ring(q, r1, i + 1), u0 = (i / seg) * 0.46 + 0.02, u1 = ((i + 1) / seg) * 0.46 + 0.02, l = [0, 1];
      tri(A, n1, [u0, 0.02], l); tri(B, n2, [u1, 0.02], l); tri(C, n1, [u0, 0.46], l); tri(B, n2, [u1, 0.02], l); tri(D, n2, [u1, 0.46], l); tri(C, n1, [u0, 0.46], l);
    }
  };
  const card = (c, s, center, R, flat = 0, sy = 1) => {
    const out = new THREE.Vector3().subVectors(c, center), q = new THREE.Vector3(out.x + r() - 0.5, out.y + flat + r() * 0.8 - 0.4, out.z + r() - 0.5).normalize();
    const x = new THREE.Vector3(0, 1, 0).cross(q); if (x.length() < 0.1) x.set(1, 0, 0); x.normalize();
    const y = new THREE.Vector3().crossVectors(q, x), t = r() * 6.28, X = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)), Y = x.clone().multiplyScalar(-Math.sin(t)).addScaledVector(y, Math.cos(t));
    const u = kind === 1 ? 0.5 : 0, pts = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [i, j] of pts) {
      const p = c.clone().addScaledVector(X, i * s * 0.5).addScaledVector(Y, j * s * 0.5 * sy), n = p.clone().sub(center).normalize(); n.y += 0.35; n.normalize();
      const ao = 0.42 + 0.58 * Math.min(1, Math.max(0, (p.y - center.y) / (R * 1.5) + 0.62));
      tri(p, n, [u + 0.25 + i * 0.245, 0.75 + j * 0.245], [1, ao]);
    }
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const blob = (c, rx, ry, n, s, flat) => { for (let i = 0; i < n; i++) { const t = i * 2.4 + r(), h = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - h * h), k = 0.62 + r() * 0.3; card(V(c.x + Math.cos(t) * q * rx * k, c.y + h * ry * k, c.z + Math.sin(t) * q * rx * k), s * (0.85 + r() * 0.4), c, Math.max(rx, ry), flat); } };
  if (kind === 0) {
    tube(V(0, -0.3, 0), V(0.1, 1.9, 0), 0.3, 0.21, 7);
    for (let i = 0; i < 5; i++) { const t = i * 1.26 + r() * 0.5, e = V(Math.cos(t) * 2.4, 3.9 + r() * 1.2, Math.sin(t) * 2.4); tube(V(0.1, 1.8, 0), e, 0.14, 0.04, 4); }
    for (const [x, y, z, q] of [[0, 5.2, 0, 2.2], [2.3, 4.4, 0.6, 1.9], [-1.9, 4.6, 1.4, 1.9], [-1.1, 4.3, -2.2, 1.8], [1.3, 4.7, -1.9, 1.7], [0.6, 4.2, 2.5, 1.7]]) blob(V(x, y, z), q, q * 0.72, 9, 2.2);
  } else if (kind === 1) {
    const K = [V(0, -0.3, 0), V(0.35, 2.4, 0.1), V(-0.15, 5, 0.25), V(0.3, 7.6, 0), V(0.1, 9.6, 0)];
    for (let i = 0; i < 4; i++) tube(K[i], K[i + 1], 0.3 - i * 0.06, 0.24 - i * 0.06, 6);
    for (const [x, y, z, q] of [[2, 6.3, 0.4, 1.7], [-2, 7, -0.6, 1.8], [0.4, 7.7, 2, 1.7], [0.2, 8.3, -1.9, 1.7], [0.2, 9.9, 0, 2]]) { tube(V(0, y - 1.1, 0), V(x, y, z), 0.09, 0.04, 4); blob(V(x, y, z), q, 0.75, 8, 2.5, 1.6); }
  } else if (kind === 2) {
    tube(V(0, -0.3, 0), V(0, 3.4, 0), 0.25, 0.17, 6);
    for (let i = 0; i < 4; i++) { const t = i * 1.6; tube(V(0, 2.6, 0), V(Math.cos(t) * 1.8, 5.2, Math.sin(t) * 1.8), 0.11, 0.04, 4); }
    for (const [x, y, z, q] of [[0, 7.2, 0, 1.9], [1.5, 5.6, 0.6, 1.8], [-1.4, 5.9, 0.9, 1.8], [0.2, 5.3, -1.7, 1.8], [0, 4.4, 0.9, 1.6]]) blob(V(x, y, z), q, q * 0.85, 9, 2.1);
  } else {
    tube(V(0, -0.3, 0), V(0, 8, 0), 0.26, 0.08, 6);
    blob(V(0, 4.6, 0), 2.6, 2.6, 16, 2.4); blob(V(0, 8, 0), 2, 3.4, 18, 2.3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(L, 2));
  return g;
}

/** 나무 자리 정하기 */
function plant(world) {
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
  const { x0, z0, x1, z1 } = WORLD;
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
}

export function buildFoliage(scene, renderer, world, onStep) {
  const map = atlas(), T = plant(world);
  onStep(0.3);
  const leafMat = mat({ map, alphaTest: 0.42, side: THREE.DoubleSide }, {
    vh: 'attribute vec2 aLeaf; varying vec2 vLeaf;',
    v: `vLeaf = aLeaf;
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz; float ws = sin(uTime * 1.5 + ip.x * .12 + position.y) + .5 * sin(uTime * 3.7 + ip.z * .3 + position.x * 2.);
        transformed.xz += vec2(.045, .03) * ws * smoothstep(1.5, 7., position.y);
      #endif`,
    vc: 'vColor.rgb = mix(vec3(.27, .19, .14), vColor.rgb * aLeaf.y, aLeaf.x);',
    fh: 'varying vec2 vLeaf;',
    normal: 'normal = normalize(vNormal);',
    emis: 'totalEmissiveRadiance += diffuseColor.rgb * uSunCol * vLeaf.x * .16 * pow(max(dot(normalize(vW - cameraPosition), uSun), 0.), 3.);',
  }, THREE.MeshLambertMaterial);
  const geos = [0, 1, 2, 3].map(treeGeo), NEAR_MAX = 420;
  const white = new THREE.Color(1, 1, 1);
  const near = geos.map((g) => {
    const m = new THREE.InstancedMesh(g, leafMat, NEAR_MAX);
    m.setColorAt(0, white); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; scene.add(m);
    m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42 });
    return m;
  });
  // 멀리 보이는 그림판
  const rt = new THREE.WebGLRenderTarget(1024, 384, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const U = { uNearR: { value: 120 }, uEye: { value: new THREE.Vector3() } };
  const farMat = mat({ map: rt.texture, alphaTest: 0.35, side: THREE.DoubleSide }, {
    uniforms: U, vh: 'uniform float uNearR; uniform vec3 uEye;',
    v: 'if (distance(instanceMatrix[3].xyz, uEye) < uNearR) transformed *= 0.;',
    color: 'diffuseColor.rgb /= max(diffuseColor.a, .05); diffuseColor.a *= 1. + min(length(vViewPosition) * .0022, 1.4);',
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
  onStep(0.8);
  const bake = () => {
    const s = new THREE.Scene(), c = new THREE.OrthographicCamera(0, 1, 1, 0, 0.1, 60);
    const flat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, c: { value: new THREE.Color() } }, side: THREE.DoubleSide,
      vertexShader: 'attribute vec2 aLeaf; varying vec2 vL, vU; void main(){ vL = aLeaf; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 c; varying vec2 vL, vU; void main(){ vec4 t = texture2D(map, vU); if (t.a < .42) discard; gl_FragColor = vec4(t.rgb * mix(vec3(.27, .19, .14), c * vL.y, vL.x), 1.); }',
    });
    const old = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha();
    renderer.setClearColor(0, 0); renderer.setRenderTarget(rt); renderer.clear();
    const ac = renderer.autoClear; renderer.autoClear = false;
    SIZE.forEach(([w, h], k) => {
      s.clear(); s.add(new THREE.Mesh(geos[k], flat)); flat.uniforms.c.value.copy(tint[k]);
      c.left = -w / 2; c.right = w / 2; c.bottom = -0.1; c.top = h; c.position.set(0, 0, 30); c.updateProjectionMatrix();
      rt.viewport.set(k * 256, 0, 256, 384); renderer.setRenderTarget(rt); renderer.render(s, c);
    });
    rt.viewport.set(0, 0, 1024, 384); renderer.setRenderTarget(null); renderer.autoClear = ac; renderer.setClearColor(old, oa);
  };
  const tint = [0, 1, 2, 3].map(() => new THREE.Color());

  const grass = buildGrass(scene, world, map), petals = buildPetals(scene), lamps = buildLamps(scene, world);
  onStep(1);
  let last = null, R = 110; const dir = new THREE.Vector2();
  const api = {
    trees: T, far, near, hash, HC, lamps, grass, petals,
    setSeason(S) { S.leaves.forEach((c, i) => tint[i].set(c)); bake(); petals.set(S.fall); last = null; },
    setQuality(q) { R = [60, 95, 140][q]; U.uNearR.value = R; grass.set([0, 5000, 11000][q]); last = null; },
    /** fx, fz: 보는 방향. 등 뒤의 나무는 그림자에 필요한 것만 남김 */
    update(cam, fx = 0, fz = 0) {
      petals.m.material.uniforms.uEye.value.copy(cam); grass.u.uEye.value.copy(cam);
      if (last && last.distanceToSquared(cam) < 64 && dir.x * fx + dir.y * fz > 0.97) return;
      dir.set(fx, fz);
      last = (last || new THREE.Vector3()).copy(cam); U.uEye.value.copy(cam);
      const cnt = [0, 0, 0, 0]; let pink = 0;
      const a = Math.floor((cam.x - R) / HC), b = Math.floor((cam.x + R) / HC), c = Math.floor((cam.z - R) / HC), d = Math.floor((cam.z + R) / HC);
      for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) {
        const L = hash.get(i * 4096 + j); if (!L) continue;
        for (const t of L) {
          const q = (t.x - cam.x) ** 2 + (t.y - cam.y) ** 2 + (t.z - cam.z) ** 2;
          if (q >= R * R || cnt[t.k] >= NEAR_MAX || (q > 2500 && (t.x - cam.x) * fx + (t.z - cam.z) * fz < 0.35 * Math.sqrt(q) - 12)) continue;
          if (t.k !== 1 && q < 3600) pink++;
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
  const { W, D, H, RD, mix } = world, hd = new Float32Array(W * D * 2);
  for (let i = 0; i < W * D; i++) (hd[i * 2] = H[i]), (hd[i * 2 + 1] = RD[i]);
  const ht = new THREE.DataTexture(hd, W, D, THREE.RGFormat, THREE.FloatType); ht.needsUpdate = true;
  const mt = new THREE.DataTexture(mix.MX, mix.mw, mix.md); mt.magFilter = mt.minFilter = THREE.LinearFilter; mt.needsUpdate = true;
  const P = [], UV = [], N = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI, x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.5;
    for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { P.push(x * i, j, z * i); UV.push(0.75 + i * 0.245, 0.005 + j * 0.485); N.push(0, 1, 0); }
  }
  const g = new THREE.InstancedBufferGeometry(), r = rng(9), MAX = 11000, S = 76, off = new Float32Array(MAX * 4);
  for (let i = 0; i < MAX; i++) { off[i * 4] = r() * S; off[i * 4 + 1] = r() * S; off[i * 4 + 2] = r() * 6.28; off[i * 4 + 3] = 0.6 + r() * 0.8; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
  const u = { uEye: { value: new THREE.Vector3() }, uHt: { value: ht }, uMt: { value: mt } };
  const m = new THREE.Mesh(g, mat({ map, alphaTest: 0.4, side: THREE.DoubleSide }, {
    uniforms: u,
    vh: `attribute vec4 aOff; uniform vec3 uEye; uniform highp sampler2D uHt; uniform sampler2D uMt; varying float vY, vR;
      vec2 hr(vec2 p){ vec2 g = (p - vec2(${WORLD.x0}., ${WORLD.z0}.)) / ${WORLD.cell}.; ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
        return mix(mix(texelFetch(uHt, i, 0).rg, texelFetch(uHt, i + ivec2(1, 0), 0).rg, f.x), mix(texelFetch(uHt, i + ivec2(0, 1), 0).rg, texelFetch(uHt, i + ivec2(1, 1), 0).rg, f.x), f.y); }`,
    v: `vec2 q = aOff.xy + floor((uEye.xz - aOff.xy) / ${S}. + .5) * ${S}.; vec2 hh = hr(q); float dd = distance(q, uEye.xz);
      vec2 muv = (q - vec2(${WORLD.x0}., ${WORLD.z0}.)) / (${WORLD.cell * 2}. * vec2(${mix.mw}., ${mix.md}.));
      float den = texture2D(uMt, muv).a * smoothstep(8.2, 9.6, hh.y) * smoothstep(${S / 2}., ${S / 2 - 9}., dd);
      float sc = step(.3, den) * den * aOff.w; float ca = cos(aOff.z), sa = sin(aOff.z);
      transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz * sc * 1.25; transformed.y *= sc * .5; vY = position.y; vR = fract(aOff.z * 7.);
      transformed.xz += position.y * .1 * sc * vec2(sin(uTime * 2.1 + q.x * .35), cos(uTime * 1.7 + q.y * .3));
      transformed += vec3(q.x, hh.x - .05 + .32 * (1. - smoothstep(8., 11.5, hh.y)), q.y);`,
    fh: 'varying float vY, vR; uniform vec3 uGrassA, uGrassB;',
    color: 'diffuseColor.rgb *= mix(uGrassA, uGrassB, vR * .6 + vY * .4) * 1.9;', normal: 'normal = normalize(vNormal);',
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
  const g = mergeGeometries([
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
      const i = n % p.n, sg = k % 2 ? 1 : -1, x = p.x[i] + p.nx[i] * sg * 8.7, z = p.z[i] + p.nz[i] * sg * 8.7;
      if (world.roadDist(x, z) < 7.2 || (Math.abs(x + 1290) < 14 && z > 330 && z < 440)) continue;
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
