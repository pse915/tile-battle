// 자동차 모양: 공개 모델(CC BY 4.0)을 가볍게 다듬은 GLB + 칠·등화 셰이더
//  Model 3: "Tesla M3 model" by wintrez, Model Y: "Tesla Model Y 2021" by 763468712, Cybertruck: "Tesla Cybertruck" by TAIGA-ZOE (자세한 출처는 ../cars/CREDITS.md)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, canvasTex } from './gfx.js';
import { CARS, PAINTS, N_PAINTS, N_NAMES } from './specs.js';
export { CARS, PAINTS, N_PAINTS, N_NAMES };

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
  return (loading[f] ||= LD.loadAsync(new URL(`../cars/${f}.glb`, import.meta.url).href).then((g) => {
    const o = {}; g.scene.traverse((m) => { if (m.isMesh) o[m.name] = unpack(m); });
    o.ex = g.scene.userData || {};
    if (!o.ex.bike) for (const w of ['wheel0', 'wheel1']) o[w].translate(HUB, 0, 0);
    o.plate = o.ex.bike ? null : plateAt(o.body0); parts[f] = o;
  }));
}
export const carLoaded = (f) => !!parts[f];
/** 고른 차와 기본 차만 먼저 불러오고, 나머지는 뒤에서 하나씩 받음 */
export async function loadCars(step = () => {}, first = 'model3') {
  await Promise.all([...new Set([first, 'model3'])].map(loadCar)); step(1);
  (async () => { for (const f of new Set(CARS.map((c) => c.file))) await loadCar(f).catch(() => {}); })();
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
    vh: 'attribute vec4 aCol, aP; varying vec3 vCol, vP_, vNo;', v: 'vCol = aCol.rgb * aCol.rgb; vP_ = vec3(aP.x * 15.9375, aP.yz); vNo = normal;',
    fh: 'varying vec3 vCol, vP_, vNo; uniform vec3 uPaint; uniform float uStripe, uBrake, uLamp; float cR, cM; vec3 cE;',
    color: `
      int part = int(vP_.x + .5); cR = vP_.y; cM = vP_.z; cE = vec3(0.); vec3 c = vCol;
      if (part == 0) {${steel ? ' cR = .36; cM = .82;' : ''}
        c = uPaint * (.9 + .2 * texture2D(uNoise, vO.xz * 9. + vO.y * 5.).a);
        if (uStripe > .5 && vNo.y > .45 && vO.y > .7) { float d = abs(abs(vO.x) - .2) - .1, w = fwidth(vO.x) + .001; c = mix(c, uStripe > 1.5 ? vec3(.02) : vec3(.86), 1. - smoothstep(-w, w, d)); }
      } else if (part == 3) cE = vec3(1., .97, .9) * (.25 + uLamp * 7.);
      else if (part == 4) cE = vec3(1., .02, .012) * (.35 + uLamp * 1.5 + uBrake * 6.);
      ${dark ? 'else if (part == 2 && vCol.g > .2) c *= .12;' : ''}
      diffuseColor.rgb = c;`,
    rough: 'roughnessFactor = cR;', metal: 'metalnessFactor = cM;', light: rich ? 'material.clearcoat *= vP_.x < .5 ? 1. : 0.;' : '', emis: 'totalEmissiveRadiance += cE;',
  }, rich ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial);
  return { m, u };
}
const glassMat = () => mat({ color: 0x07090b, roughness: 0.03, metalness: 0, transparent: true, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }, { alpha: 'diffuseColor.a = mix(.62, 1., pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.));' });

const shadowTex = (() => { let t; return () => (t ||= canvasTex(64, 128, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, 64, 128); c.filter = 'blur(7px)'; c.fillStyle = '#fff'; c.fillRect(13, 14, 38, 100); }, false)); })();

/** rich: 내 차. 실내와 투명한 유리까지 그림 */
export function makeCar(C, color, { stripe = 0, rich = false } = {}) {
  const q = parts[C.file] || parts.model3, { m, u } = paintMat(color, stripe, rich, C), own = [m];
  const root = new THREE.Group(), shell = new THREE.Group(), body = new THREE.Mesh(q[rich ? 'body0' : 'body1'], m);
  body.castShadow = body.receiveShadow = true; shell.add(body); root.add(shell);
  if (rich && q.glass0) { const gm = glassMat(), g = new THREE.Mesh(q.glass0, gm); own.push(gm); g.renderOrder = 3; shell.add(g); }
  const ex = q.ex || {}, bike = !!ex.bike;
  if (q.plate) { const pm = new THREE.MeshStandardMaterial({ map: plate(), roughness: 0.5 }); own.push(pm); shell.add(new THREE.Mesh(q.plate, pm)); }
  if (bike) { const rd = makeRider(ex, color, C.style || 'sport'); shell.add(rd.g); own.push(...rd.own); }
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
    paint(c, st) { u.uPaint.value.set(c); if (st != null) u.uStripe.value = st; },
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

/** 바이크 타는 사람: 헬멧(차 색)·가죽 옷·장갑·부츠. 앉는 자리(seat)와 손잡이(grip)에 맞춰 팔다리를 굽혀 붙임
 *  style: sport(엎드림) · naked(바로 앉음) · cruiser(느긋하게, 발은 앞으로) */
const V = (x, y, z) => new THREE.Vector3(x, y, z), Y = V(0, 1, 0);
function limb(a, b, r) {
  const d = b.clone().sub(a), l = d.length(), g = new THREE.CapsuleGeometry(r, Math.max(0.001, l), 3, 9);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize())); const c = a.clone().add(b).multiplyScalar(0.5); return g.translate(c.x, c.y, c.z);
}
/** 두 마디 팔다리: 뿌리 a에서 끝 c로, hint 쪽으로 굽힘 → [가운데 관절, 실제 끝] */
function bend(a, c, l1, l2, hint) {
  const d = c.clone().sub(a), L = Math.min(d.length(), l1 + l2 - 0.002), u = d.normalize(), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = hint.clone().sub(u.clone().multiplyScalar(hint.dot(u))).normalize();
  return [a.clone().addScaledVector(u, x).addScaledVector(p, h), a.clone().addScaledVector(u, L)];
}
const RIDE = { sport: { lean: 1.0, back: 0.0, peg: [0.16, 0.4, -0.12] }, naked: { lean: 0.38, back: 0.02, peg: [0.17, 0.33, 0.06] }, cruiser: { lean: 0.08, back: 0.04, peg: [0.24, 0.3, 0.5] } };
export function makeRider(ex, color, style) {
  const R = RIDE[style] || RIDE.sport, [sy, sz] = ex.seat || [0.82, -0.05], [gx, gy, gz] = ex.grip || [0.34, 0.9, 0.45], suit = [], dark = [], helm = [], vis = [];
  const hip = V(0, sy + 0.1, sz - R.back), td = V(0, Math.cos(R.lean), Math.sin(R.lean)), sh = hip.clone().addScaledVector(td, 0.5);
  // 몸통·골반·어깨
  for (const s of [-1, 1]) suit.push(limb(hip.clone().add(V(s * 0.065, 0, 0)), sh.clone().add(V(s * 0.07, -0.05, 0)), 0.13));
  suit.push(new THREE.SphereGeometry(0.14, 12, 9).scale(1.2, 0.9, 1).translate(hip.x, hip.y, hip.z));
  suit.push(limb(sh.clone().add(V(-0.17, 0, 0)), sh.clone().add(V(0.17, 0, 0)), 0.085));
  // 머리: 어깨 앞위, 앞을 봄
  const head = sh.clone().addScaledVector(td, 0.07).add(V(0, 0.13, 0.07 * Math.sin(R.lean)));
  suit.push(limb(sh.clone().addScaledVector(td, 0.04), head.clone().add(V(0, -0.08, 0)), 0.06));
  helm.push(new THREE.SphereGeometry(0.15, 22, 14).scale(0.93, 0.97, 1.1).translate(head.x, head.y, head.z));
  vis.push(new THREE.SphereGeometry(0.153, 18, 6, Math.PI / 2 - 0.78, 1.56, 1.05, 0.62).scale(0.93, 0.97, 1.1).translate(head.x, head.y, head.z));
  for (const s of [-1, 1]) {
    // 팔: 어깨 → 손잡이, 팔꿈치는 바깥 아래로
    const shd = sh.clone().add(V(s * 0.19, -0.02, 0)), [el, hand] = bend(shd, V(s * (gx - 0.05), gy + 0.02, gz - 0.02), 0.29, 0.29, V(s * 0.8, -0.6, -0.2));
    suit.push(limb(shd, el, 0.058), limb(el, hand, 0.05)); dark.push(new THREE.SphereGeometry(0.052, 9, 7).scale(1, 0.8, 1.25).translate(hand.x, hand.y, hand.z));
    // 다리: 엉덩이 → 발판, 무릎은 앞·바깥으로
    const hp = hip.clone().add(V(s * 0.1, -0.02, 0.02)), peg = V(s * R.peg[0], R.peg[1] + 0.07, sz + R.peg[2]), [kn, an] = bend(hp, peg, 0.45, 0.44, V(s * 0.35, 0.3, 1));
    suit.push(limb(hp, kn, 0.08), limb(kn, an, 0.062));
    dark.push(new THREE.BoxGeometry(0.1, 0.12, 0.27).translate(0, -0.03, 0.06).translate(an.x, an.y, an.z));
  }
  const ms = [new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.55, metalness: 0.05 }), new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.7 }),
    new THREE.MeshPhysicalMaterial({ color, roughness: 0.2, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }), new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.06, metalness: 0.7 })];
  const g = new THREE.Group(), own = [...ms];
  [suit, dark, helm, vis].forEach((l, i) => { const geo = mergeGeometries(l.map((x) => (x.index ? x : x)), false); l.forEach((x) => x.dispose()); const m = new THREE.Mesh(geo, ms[i]); m.castShadow = true; g.add(m); own.push(geo); });
  return { g, own };
}
