// 자동차 모양: 공개 모델(CC BY 4.0)을 가볍게 다듬은 GLB + 칠·등화 셰이더
//  Model 3: "Tesla M3 model" by wintrez, Model Y: "Tesla Model Y 2021" by 763468712, Cybertruck: "Tesla Cybertruck" by TAIGA-ZOE (자세한 출처는 ../cars/CREDITS.md)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mat, canvasTex } from './gfx.js';
import { CARS, MAKERS, PAINTS, N_PAINTS, N_NAMES } from './specs.js';
export { CARS, MAKERS, PAINTS, N_PAINTS, N_NAMES };

const parts = {}; // 파일 이름 → { body0, glass0, wheel0, body1, wheel1 }
const HUB = 0.12; // 바퀴 바깥면에서 조향 축까지

/** 눌러 담은 속성을 미터 단위로 풀어 냄 */
function unpack(mesh) {
  const g = mesh.geometry, out = new THREE.BufferGeometry(), P = g.attributes.position, n = P.count, a = new Float32Array(n * 3);
  mesh.updateWorldMatrix(true, false); const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld).toArray(a, i * 3);
  out.setAttribute('position', new THREE.BufferAttribute(a, 3)); out.setAttribute('normal', g.attributes.normal); out.setAttribute('aCol', g.attributes._col); out.setAttribute('aP', g.attributes._prt); out.setIndex(g.index);
  return out;
}
const loading = {}, LD = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** 차 파일 하나를 (한 번만) 불러옴 */
export function loadCar(f) {
  return (loading[f] ||= LD.loadAsync(new URL(`../cars/${f}.glb`, import.meta.url).href).then(async (g) => {
    const o = {}; g.scene.traverse((m) => { if (m.isMesh) o[m.name] = unpack(m); });
    o.ex = g.scene.userData || {};
    if (!o.ex.bike) for (const w of ['wheel0', 'wheel1']) o[w].translate(HUB, 0, 0);
    o.plate = o.ex.bike ? null : plateAt(o.body0);
    if (o.ex.bike) await loadRider().catch(() => {}); // 타는 사람도 함께
    parts[f] = o;
  }).catch((e) => { delete loading[f]; throw e; })); // 못 받으면 다음에 다시 받게
}
export const carLoaded = (f) => !!parts[f];
/** 고른 차와 기본 차만 먼저 불러옴. 나머지는 고를 때 받음 */
export async function loadCars(step = () => {}, first = 'model3') { await Promise.all([...new Set([first, 'model3'])].map(loadCar)); step(1); }
/** 상대로 나올 차 일곱 대를 뒤에서 하나씩 받음(차가 많아 전부 받으면 너무 큼). 지도에 꼭 필요한 파일을 다 받은 뒤에 부름 */
export async function loadRivals(first = 'model3') {
  const near = CARS.find((c) => c.file === first), L = [...new Set(CARS.filter((c) => !c.bike === !near?.bike).map((c) => c.file))].filter((f) => !carLoaded(f)); for (let i = L.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [L[i], L[j]] = [L[j], L[i]]; }
  for (const f of L.slice(0, 7)) await loadCar(f).catch(() => {});
}

/** 뒤 번호판 자리: 차 뒷면의 깊이와 기울기를 재서 붙임 */
function plateAt(g) {
  const P = g.attributes.position, N = g.attributes.normal, at = (y) => { let z = 0; for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i)) < 0.5 && Math.abs(P.getY(i) - y) < 0.07 && N.getZ(i) < -0.3) z = Math.min(z, P.getZ(i)); return z; };
  const a = at(0.69), b = at(0.81), y = 0.75, m = new THREE.PlaneGeometry(0.52, 0.11).rotateY(Math.PI).rotateX(Math.atan2(b - a, 0.12)); return m.translate(0, y, Math.min((a + b) / 2, a, b) - 0.012);
}
// 우리나라 전기차 번호판은 하늘색
const plate = (() => { let t; return () => (t ||= canvasTex(256, 56, (c) => { c.fillStyle = '#a9d3ea'; c.fillRect(0, 0, 256, 56); c.strokeStyle = '#274a5c'; c.lineWidth = 3; c.strokeRect(3, 3, 250, 50); c.fillStyle = '#10202a'; c.font = 'bold 37px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('935신 1000', 130, 30); })); })();

function paintMat(color, stripe, rich, { dark, steel }) {
  const u = { uPaint: { value: new THREE.Color(color) }, uStripe: { value: stripe }, uBrake: { value: 0 }, uLamp: { value: 0 } };
  const m = mat({ roughness: 0.3, metalness: 0.3, ...(rich ? { clearcoat: 1, clearcoatRoughness: 0.03 } : {}) }, {
    uniforms: u,
    vh: 'attribute vec4 aCol, aP; varying vec3 vCol, vP_, vNo; flat varying float vPart;', v: 'vCol = aCol.rgb * aCol.rgb; vP_ = vec3(0., aP.yz); vPart = aP.x * 15.9375; vNo = normal;',
    fh: 'varying vec3 vCol, vP_, vNo; flat varying float vPart; // 부위 번호는 섞지 않음: 타이어(7)와 휠(2) 경계가 뒷등(4) 빨강으로 보였음\n uniform vec3 uPaint; uniform float uStripe, uBrake, uLamp; float cR, cM; vec3 cE;',
    color: `
      int part = int(vPart + .5); cR = vP_.y; cM = vP_.z; cE = vec3(0.); vec3 c = vCol;
      if (part == 0) {${steel ? ' cR = .36; cM = .82;' : ''}
        c = uPaint * (.9 + .2 * texture2D(uNoise, vO.xz * 9. + vO.y * 5.).a);
        if (uStripe > .5 && vNo.y > .45 && vO.y > .7) { float d = abs(abs(vO.x) - .2) - .1, w = fwidth(vO.x) + .001; c = mix(c, uStripe > 1.5 ? vec3(.02) : vec3(.86), 1. - smoothstep(-w, w, d)); }
      } else if (part == 3) cE = vec3(1., .97, .9) * (.25 + uLamp * 7.);
      else if (part == 4) { cE = vec3(1., .006, .004) * (.3 + uLamp * 1.3 + uBrake * 3.6); c *= vec3(.6, .06, .05); } // 더 밝히면 화면 색 보정에서 빨강이 살구색으로 뜸
      ${dark ? 'else if (part == 2 && vCol.g > .2) c *= .12;' : ''}
      diffuseColor.rgb = c;`,
    rough: 'roughnessFactor = cR;', metal: 'metalnessFactor = cM;', light: rich ? 'material.clearcoat *= vPart < .5 ? 1. : 0.;' : '', emis: 'totalEmissiveRadiance += cE;',
  }, rich ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial);
  return { m, u };
}
/** 유리. 앞등 덮개(부위 3)는 맑게, 뒷등 덮개(4)는 붉게 */
const glassMat = (u) => mat({ color: 0x07090b, roughness: 0.03, metalness: 0, transparent: true, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }, {
  uniforms: { uBrake: u.uBrake, uLamp: u.uLamp }, vh: 'attribute vec4 aP; flat varying float vPart;', v: 'vPart = aP.x * 15.9375;', fh: 'flat varying float vPart; uniform float uBrake, uLamp;',
  color: 'if (vPart > 2.5) diffuseColor.rgb = vPart < 3.5 ? vec3(.5, .53, .57) : vec3(.2, .004, .003);',
  alpha: 'diffuseColor.a = mix(vPart > 2.5 ? vPart < 3.5 ? .3 : .8 : .62, 1., pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.));',
  emis: 'if (vPart > 2.5) totalEmissiveRadiance += vPart < 3.5 ? vec3(1., .97, .9) * (.06 + uLamp * 3.) : vec3(1., .006, .004) * (.12 + uLamp * 1.1 + uBrake * 3.4);',
});

const shadowTex = (() => { let t; return () => (t ||= canvasTex(64, 128, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, 64, 128); c.filter = 'blur(7px)'; c.fillStyle = '#fff'; c.fillRect(13, 14, 38, 100); }, false)); })();

/** rich: 내 차. 실내와 투명한 유리까지 그림 */
export function makeCar(C, color, { stripe = 0, rich = false } = {}) {
  const q = parts[C.file] || parts.model3, { m, u } = paintMat(color, stripe, rich, C), own = [m];
  const root = new THREE.Group(), shell = new THREE.Group(), body = new THREE.Mesh(q[rich ? 'body0' : 'body1'], m);
  body.castShadow = body.receiveShadow = true; shell.add(body); root.add(shell);
  if (rich && q.glass0) { const gm = glassMat(u), g = new THREE.Mesh(q.glass0, gm); own.push(gm); g.renderOrder = 3; shell.add(g); }
  const ex = q.ex || {}, bike = !!ex.bike;
  if (q.plate) { const pm = new THREE.MeshStandardMaterial({ map: plate(), roughness: 0.5 }); own.push(pm); shell.add(new THREE.Mesh(q.plate, pm)); }
  const rd = bike ? makeRider(ex, color, C.style || 'sport') : null;
  if (rd) { shell.add(rd.g); own.push(...rd.own); }
  // 바이크: 앞뒤 바퀴 하나씩, 차체와 함께 기울도록 shell에 닮
  const wheels = bike ? [[q[rich ? 'wheel0' : 'wheel1'], ex.r, ex.wb / 2, 1], [q[rich ? 'wheelR0' : 'wheelR1'], ex.rr, -ex.wb / 2, -1]].map(([geo, r, z, f]) => {
    const pivot = new THREE.Group(), w = new THREE.Mesh(geo, m); pivot.position.set(0, r, z); w.castShadow = true; pivot.add(w); shell.add(pivot);
    return { pivot, w, s: 1, f, r };
  }) : [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([s, f]) => {
    const pivot = new THREE.Group(), w = new THREE.Mesh(q[rich ? 'wheel0' : 'wheel1'], m), flip = new THREE.Group();
    pivot.position.set(s * (C.track - HUB), C.r, (f * C.wb) / 2); flip.rotation.y = s > 0 ? 0 : Math.PI;
    w.castShadow = true; flip.add(w); pivot.add(flip); root.add(pivot);
    return { pivot, w, s, f, r: C.r };
  });
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(C.W * 1.7, C.L * 1.28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, alphaMap: shadowTex(), transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false }));
  sh.position.y = 0.035; sh.renderOrder = 1; root.add(sh); own.push(sh.material, sh.geometry);
  let spin = 0;
  return {
    root, shell, u, C, shadow: sh,
    paint(c, st) { u.uPaint.value.set(c); rd?.paint(c); if (st != null) u.uStripe.value = st; },
    /** steer: 오른쪽 +, dist: 굴러간 거리 */
    pose(steer, dist, brake, lamp) {
      spin = (spin + dist) % (6.2832 * 0.29 * 0.31 * 100);
      for (const q of wheels) { q.pivot.rotation.y = q.f > 0 ? -steer * (bike ? 0.35 : 1) : 0; q.w.rotation.x = (q.s > 0 ? 1 : -1) * ((spin / q.r) % 6.2832); }
      u.uBrake.value = brake; u.uLamp.value = lamp;
    },
    lean(a) { shell.rotation.z = a; },
    dispose() { for (const o of own) o.dispose(); },
  };
}

/** 바이크 타는 사람: "race driver"(BELAZ, CC BY) 모델의 뼈대를 바이크마다 굽혀, 엉덩이는 안장·손은 손잡이·발은 발판에 붙임
 *  style: sport(엎드림) · naked(바로 앉음) · cruiser(느긋하게, 발은 앞으로). 자세를 잡은 모양은 바이크·자세별로 한 번만 굳혀 나눠 씀 */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const RIDE = {
  sport: { lean: 1.35, hip: [0.08, -0.1], head: 1.05, peg: [0.16, 0.36, -0.2] },
  naked: { lean: 0.4, hip: [0.1, -0.02], head: 0.3, peg: [0.17, 0.32, -0.02] },
  cruiser: { lean: 0.05, hip: [0.05, 0.02], head: 0.03, peg: [0.25, 0.3, 0.5] },
};
let rider = null, riderLoad = null;
export function loadRider() {
  return (riderLoad ||= LD.loadAsync(new URL('../cars/rider.glb', import.meta.url).href).then((g) => { rider = g.scene; }));
}
const wp = (b) => b.getWorldPosition(new THREE.Vector3());
/** 세계 기준 회전 q를 뼈에 더함 */
function turn(b, q) {
  const pw = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert(), w = b.getWorldQuaternion(new THREE.Quaternion());
  b.quaternion.copy(pw.multiply(q.clone().multiply(w))); b.updateMatrixWorld(true);
}
const rotX = (b, a) => turn(b, new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), a));
/** 뼈 b를 돌려 자식 c가 점 t 쪽을 향하게 */
function point(b, c, t) {
  const o = wp(b); turn(b, new THREE.Quaternion().setFromUnitVectors(wp(c).sub(o).normalize(), t.clone().sub(o).normalize()));
}
/** 두 마디(a→b→c)를 굽혀 c를 t에 닿게, 가운데 관절은 pole 쪽으로 */
function reach(a, b, c, t, pole) {
  const A = wp(a), l1 = wp(b).distanceTo(A), l2 = wp(c).distanceTo(wp(b)), d = t.clone().sub(A), L = Math.min(d.length(), (l1 + l2) * 0.998), u = d.normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u))).normalize();
  point(a, b, A.clone().addScaledVector(u, x).addScaledVector(p, h)); point(b, c, A.addScaledVector(u, L));
}
/** 자세를 잡은 뼈대대로 정점을 옮겨 굳힌 모양들 */
function bakeRider(ex, style) {
  const R = RIDE[style] || RIDE.sport, root = cloneSkinned(rider), B = {};
  root.updateMatrixWorld(true); root.traverse((o) => { if (o.isBone) B[o.name.replace(/_\d+$/, '')] = o; });
  const s = Math.sign(wp(B.LeftHand).x) || 1, [sy, sz] = ex.seat || [0.82, -0.05], [gx, gy, gz] = ex.grip || [0.34, 0.9, 0.45];
  // 엉덩이를 안장 위로
  const hip = V(0, sy + R.hip[0], sz + R.hip[1]); root.position.add(hip.sub(wp(B.Hips))); root.updateMatrixWorld(true);
  const feet = ['Left', 'Right'].map((k) => B[k + 'Foot'].getWorldQuaternion(new THREE.Quaternion()));
  // 허리를 숙이고 고개는 앞을 봄
  rotX(B.Hips, R.lean * 0.25); for (const k of ['Spine', 'Spine1', 'Spine2']) rotX(B[k], R.lean * 0.25);
  rotX(B.Neck, -R.head * 0.5); rotX(B.Head, -R.head * 0.5);
  for (const [k, q] of [['Left', 1], ['Right', -1]]) {
    const side = s * q;
    // 팔: 손목을 손잡이 조금 뒤에, 팔꿈치는 바깥 아래로
    reach(B[k + 'Arm'], B[k + 'ForeArm'], B[k + 'Hand'], V(side * (gx - 0.04), gy + 0.02, gz - 0.07), V(side * 0.8, -0.5, -0.3));
    // 손: 앞을 가리키고 손가락은 손잡이를 감쌈
    const h = B[k + 'Hand'], f = wp(B[k + 'HandMiddle1']).sub(wp(h)).normalize();
    turn(h, new THREE.Quaternion().setFromUnitVectors(f, V(side * 0.25, -0.25, 1).normalize()));
    for (const n of ['Index', 'Middle', 'Ring', 'Pinky']) for (let i = 1; i <= 3; i++) if (B[k + 'Hand' + n + i]) rotX(B[k + 'Hand' + n + i], 0.75);
    // 다리: 발목을 발판 위에, 무릎은 앞·바깥으로. 발은 앞을 보게 되돌림
    reach(B[k + 'UpLeg'], B[k + 'Leg'], B[k + 'Foot'], V(side * R.peg[0], R.peg[1] + 0.09, sz + R.peg[2]), V(side * 0.35, 0.25, 1));
    const ft = B[k + 'Foot'], pw = ft.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    ft.quaternion.copy(pw.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), style === 'sport' ? 0.35 : 0.1).multiply(feet[q > 0 ? 0 : 1]))); ft.updateMatrixWorld(true);
  }
  // 굳히기: 정점마다 뼈 행렬을 섞어 옮김
  const out = [], M = new THREE.Matrix4(), F = new THREE.Matrix4(), e = new Array(16), v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((m) => {
    if (!m.isSkinnedMesh) return;
    m.skeleton.update(); const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, J = g.attributes.skinIndex, Wt = g.attributes.skinWeight, bm = m.skeleton.boneMatrices, n = P.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      e.fill(0);
      for (let k = 0; k < 4; k++) { const w = Wt.getComponent(i, k); if (!w) continue; const o = J.getComponent(i, k) * 16; for (let t = 0; t < 16; t++) e[t] += w * bm[o + t]; }
      F.multiplyMatrices(m.matrixWorld, m.bindMatrixInverse).multiply(M.fromArray(e)).multiply(m.bindMatrix);
      v.fromBufferAttribute(P, i).applyMatrix4(F).toArray(pos, i * 3); v.fromBufferAttribute(N, i).transformDirection(F).toArray(nor, i * 3);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', g.attributes.uv); geo.setIndex(g.index); geo.computeBoundingSphere();
    out.push({ geo, mat: m.material });
  });
  return out;
}
const baked = new WeakMap(); // 바이크 모양(ex) → { 자세: 굳힌 모양 }
/** 헬멧·재킷의 빨간 자리(텍스처 알파가 0인 곳)를 고른 색으로 칠함 */
function tint(src, color) {
  const m = src.clone(), u = { value: new THREE.Color(color) }; m.userData.paint = u;
  m.onBeforeCompile = (sh) => { sh.uniforms.uPaint = u; sh.fragmentShader = 'uniform vec3 uPaint;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor = vec4(mix(diffuseColor.rgb * uPaint * 1.15, diffuseColor.rgb, sampledDiffuseColor.a), 1.0);'); };
  m.customProgramCacheKey = () => 'rider-tint'; return m;
}
export function makeRider(ex, color, style) {
  const g = new THREE.Group(), own = [], paints = [];
  if (!rider) return { g, own, paint() {} };
  const per = baked.get(ex) || {}; baked.set(ex, per);
  for (const { geo, mat } of (per[style] ||= bakeRider(ex, style))) {
    const nm = mat.name || '';
    let m;
    if (/Headwear|Outfit_Top/.test(nm)) { m = tint(mat, color); paints.push(m.userData.paint); }
    else if (/Body/.test(nm)) m = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.6 }); // 맨손 → 검은 장갑
    else m = mat.clone();
    m.side = THREE.FrontSide; own.push(m);
    const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o);
  }
  return { g, own, paint(c) { for (const u of paints) u.value.set(c); } };
}
