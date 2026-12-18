// 자동차 모양: 공개 모델(CC BY 4.0)을 가볍게 다듬은 GLB + 칠·등화 셰이더
//  Model 3: "Tesla M3 model" by wintrez, Model Y: "Tesla Model Y 2021" by 763468712, Cybertruck: "Tesla Cybertruck" by TAIGA-ZOE (자세한 출처는 ../cars/CREDITS.md)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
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
    for (const w of ['wheel0', 'wheel1']) o[w].translate(HUB, 0, 0);
    o.plate = plateAt(o.body0); parts[f] = o;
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
  const pm = new THREE.MeshStandardMaterial({ map: plate(), roughness: 0.5 }); own.push(pm); shell.add(new THREE.Mesh(q.plate, pm));
  const wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([s, f]) => {
    const pivot = new THREE.Group(), w = new THREE.Mesh(q[rich ? 'wheel0' : 'wheel1'], m), flip = new THREE.Group();
    pivot.position.set(s * (C.track - HUB), C.r, (f * C.wb) / 2); flip.rotation.y = s > 0 ? 0 : Math.PI;
    w.castShadow = true; flip.add(w); pivot.add(flip); root.add(pivot);
    return { pivot, w, s, f };
  });
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(C.W * 1.7, C.L * 1.28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, alphaMap: shadowTex(), transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false }));
  sh.position.y = 0.035; sh.renderOrder = 1; root.add(sh); own.push(sh.material, sh.geometry);
  let spin = 0;
  return {
    root, shell, u, C, shadow: sh,
    paint(c, st) { u.uPaint.value.set(c); if (st != null) u.uStripe.value = st; },
    /** steer: 오른쪽 +, dist: 굴러간 거리 */
    pose(steer, dist, brake, lamp) {
      spin = (spin + dist / C.r) % 6.2832;
      for (const q of wheels) { q.pivot.rotation.y = q.f > 0 ? -steer : 0; q.w.rotation.x = q.s > 0 ? spin : -spin; }
      u.uBrake.value = brake; u.uLamp.value = lamp;
    },
    dispose() { for (const o of own) o.dispose(); },
  };
}
