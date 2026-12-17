// 자동차 모양: 단면을 앞뒤로 이어 붙인 곡면 차체 + 셰이더로 그린 문선·등화·그릴
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, canvasTex } from './gfx.js';

/** top: 뒤→앞 [위치(-1~1), 윗면 높이], cab: [앞유리 시작, 지붕 앞, 지붕 뒤, 뒷유리 끝](m) */
export const CARS = [
  { id: 'cheonma', name: '천마 GT', desc: '균형 잡힌 쿠페. 처음이라면 이 차!', L: 4.55, W: 1.9, H: 1.27, wb: 2.72, r: 0.345, top: [[-1, 0.9], [-0.82, 0.97], [-0.5, 0.96], [0, 0.89], [0.35, 0.87], [0.65, 0.79], [0.88, 0.68], [1, 0.58]], cab: [0.95, 0.12, -0.45, -1.72], wing: 0, power: 370, grip: 1.36, mass: 1450, vmax: 80, stat: [7, 7, 8] },
  { id: 'hwarang', name: '화랑 R', desc: '작고 날쌘 해치백. 굽잇길에서 강해요.', L: 4.08, W: 1.84, H: 1.42, wb: 2.58, r: 0.33, top: [[-1, 0.96], [-0.85, 1.0], [-0.5, 0.99], [0, 0.95], [0.4, 0.94], [0.68, 0.86], [0.88, 0.75], [1, 0.62]], cab: [1.02, 0.28, -1.2, -1.98], wing: 1, power: 290, grip: 1.46, mass: 1230, vmax: 70, stat: [5, 9, 9] },
  { id: 'bicheon', name: '비천 X', desc: '곧은길의 왕. 다루기는 어려워요.', L: 4.6, W: 2.0, H: 1.13, wb: 2.7, r: 0.35, top: [[-1, 0.84], [-0.8, 0.93], [-0.5, 0.94], [-0.1, 0.84], [0.3, 0.77], [0.55, 0.72], [0.8, 0.6], [1, 0.46]], cab: [1.28, 0.3, -0.3, -1.85], wing: 2, power: 560, grip: 1.42, mass: 1380, vmax: 94, stat: [10, 8, 5] },
];
export const PAINTS = ['#c3161c', '#1450b8', '#e9e6dd', '#15171b', '#e8a50e', '#0f7a5a', '#8d959e', '#6a1f86'];

const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const curve = (K, x) => { let i = 0; while (i < K.length - 2 && x > K[i + 1][0]) i++; const p = (k) => K[Math.max(0, Math.min(K.length - 1, k))]; return cr(p(i - 1)[1], p(i)[1], p(i + 1)[1], p(i + 2)[1], Math.max(0, Math.min(1, (x - p(i)[0]) / (p(i + 1)[0] - p(i)[0])))); };
const gs = (x, w) => Math.exp(-((x / w) ** 2));

function finish(g, part, col = '#000', rough = 0.5, metal = 0) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count, A = new Float32Array(n * 3), B = new Float32Array(n * 3), c = new THREE.Color(col);
  for (let i = 0; i < n; i++) { c.toArray(A, i * 3); B[i * 3] = part; B[i * 3 + 1] = rough; B[i * 3 + 2] = metal; }
  g.setAttribute('aCol', new THREE.BufferAttribute(A, 3)); g.setAttribute('aP', new THREE.BufferAttribute(B, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
function loft(rows, uvs) {
  const P = [], U = [], I = [], m = rows[0].length;
  rows.forEach((r, i) => r.forEach((p, j) => { P.push(...p); U.push(...(uvs ? uvs[i][j] : [0, 0])); }));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  return g;
}

function bodyGeo(C) {
  const hl = C.L / 2, hw = C.W / 2, wz = C.wb / 2, parts = [];
  // ---- 아래 차체 ----
  const SEC = [[0, 0], [0.5, 0], [0.86, 0.005], [0.955, 0.07], [0.985, 0.25], [0.968, 0.46], [0.988, 0.66], [0.955, 0.83], [0.84, 0.945], [0.6, 0.99], [0.3, 1.005], [0, 1.01]];
  const HALF = [];
  for (let i = 0; i < SEC.length - 1; i++) for (let k = 0; k < 3; k++) { const q = (j, c) => SEC[Math.max(0, Math.min(SEC.length - 1, j))][c], t = k / 3; HALF.push([cr(q(i - 1, 0), q(i, 0), q(i + 1, 0), q(i + 2, 0), t), cr(q(i - 1, 1), q(i, 1), q(i + 1, 1), q(i + 2, 1), t)]); }
  HALF.push([0, 1.01]);
  // 바퀴집이 펜더를 뚫고 나오지 않을 만큼 부풀림
  const lift = (z) => Math.max(0.052, C.r * 2 + 0.12 - (0.15 + 0.93 * (curve(C.top, z / hl) - 0.15))), lf = lift(wz), lr = lift(-wz);
  const section = (z, s = 1, dz = 0) => {
    const t = z / hl, at = Math.abs(t), w = hw * (1 - (t > 0 ? 0.13 : 0.07) * at ** 4 - 0.1 * Math.max(0, (at - 0.86) / 0.14) ** 2), top = curve(C.top, t), bot = 0.15 + (t > 0 ? 0.05 : 0.14) * Math.max(0, (at - 0.75) / 0.25) ** 1.5;
    const fl = gs(z - wz, 0.5) + gs(z + wz, 0.55) * 1.15, mid = (top + bot) / 2, out = [];
    const row = HALF.map(([x, y]) => {
      let X = x * w, Y = bot + y * (top - bot);
      X += fl * 0.035 * gs(y - 0.66, 0.35) * (x > 0.8 ? 1 : 0.3 * x); Y += (gs(z - wz, 0.5) * lf + gs(z + wz, 0.55) * lr * 1.15) * gs(x - 0.82, 0.2) * (y > 0.6 ? 1 : 0);
      if (z > 0.6) Y -= 0.028 * gs(x - 0.3, 0.22) * (y > 0.9 ? 1 : 0) * Math.min(1, (z - 0.6) * 2); // 보닛 골
      return [X * s, mid + (Y - mid) * s, z + dz];
    });
    for (let i = 0; i < row.length; i++) out.push(row[i]);
    for (let i = row.length - 2; i >= 0; i--) out.push([-row[i][0], row[i][1], row[i][2]]);
    return out;
  };
  const rows = [], E = [[1, 0], [0.975, 0.32], [0.92, 0.62], [0.8, 0.86], [0, 1]], e = 0.085;
  for (const [s, d] of [...E].reverse()) if (d) rows.push(section(-hl, s, -d * e));
  for (let i = 0; i <= 56; i++) rows.push(section(-hl + (C.L * i) / 56));
  for (const [s, d] of E) if (d) rows.push(section(hl, s, d * e));
  const body = loft(rows.reverse());
  parts.push(finish(body, 0));
  // ---- 유리와 지붕 ----
  const [c0, c1, c2, c3] = C.cab, R = [], U = [], NV = 34, G = [[1, -0.12], [0.985, 0.1], [0.95, 0.3], [0.89, 0.52], [0.81, 0.73], [0.7, 0.88], [0.5, 0.965], [0.25, 0.993], [0, 1]];
  for (let i = 0; i <= NV; i++) {
    const v = i / NV, z = c0 + (c3 - c0) * v, base = curve(C.top, z / hl) - 0.035;
    const h = z > c1 ? Math.sin(((c0 - z) / (c0 - c1)) * Math.PI * 0.5) ** 1.12 : z < c2 ? Math.cos(((c2 - z) / (c2 - c3)) * Math.PI * 0.5) ** 0.92 : 1;
    const peak = C.H - 0.012 * ((z - (c1 + c2) / 2) / 0.6) ** 2, top = base + (peak - base) * Math.max(0, h), wb = hw * (0.885 - 0.1 * gs(z - c0, 0.5) - 0.16 * gs(z - c3, 0.7)), row = [], ur = [];
    const add = (x, y, sg, c) => { row.push([sg * x * wb, base + y * (top - base), z]); ur.push([v, c]); };
    G.forEach(([x, y], k) => add(x, y, 1, k / 8)); for (let k = 7; k >= 0; k--) add(G[k][0], G[k][1], -1, k / 8);
    R.push(row); U.push(ur);
  }
  parts.push(finish(loft(R, U), 1));
  // ---- 작은 부품 ----
  const box = (w, h, d, x, y, z, col = '#0b0b0d', ro = 0.55, me = 0.1, rx = 0) => parts.push(finish(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), 2, col, ro, me));
  box(C.W * 0.74, 0.03, 0.3, 0, 0.16, hl - 0.07); box(C.W * 0.7, 0.04, 0.3, 0, 0.19, -hl + 0.15, '#060607', 0.95, 0);
  for (let i = -3; i <= 3; i++) box(0.018, 0.15, 0.34, i * 0.17, 0.24, -hl + 0.15, '#060607', 0.95, 0);
  for (const s of [-1, 1]) {
    box(0.07, 0.07, C.wb - 0.95, s * (hw - 0.05), 0.15, 0);
    parts.push(finish(new THREE.SphereGeometry(0.1, 12, 8).scale(1.05, 0.68, 0.62).translate(s * (hw + 0.035), curve(C.top, (c0 - 0.35) / hl) + 0.09, c0 - 0.38), 3)); box(0.15, 0.03, 0.05, s * (hw - 0.07), curve(C.top, (c0 - 0.35) / hl) + 0.05, c0 - 0.38);
    parts.push(finish(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 14, 1, true).rotateX(Math.PI / 2).translate(s * 0.52, 0.3, -hl - 0.06), 2, '#9aa0a8', 0.25, 0.95), finish(new THREE.CircleGeometry(0.047, 14).rotateY(Math.PI).translate(s * 0.52, 0.3, -hl - 0.1), 2, '#050505', 0.9));
    for (const z of [wz, -wz]) { // 바퀴집
      const a = new THREE.CylinderGeometry(C.r + 0.065, C.r + 0.065, 0.5, 20, 1, true).rotateZ(Math.PI / 2), i = a.index.array; for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]];
      parts.push(finish(a.translate(s * (hw - 0.27), C.r, z), 2, '#070708', 0.95), finish(new THREE.CircleGeometry(C.r + 0.066, 20).rotateY((s * Math.PI) / 2).translate(s * (hw - 0.5), C.r, z), 2, '#050505', 0.95));
    }
  }
  if (C.wing) {
    const y = C.wing === 2 ? 1.16 : C.H + 0.0, z = -hl + (C.wing === 2 ? 0.2 : 0.16);
    box(C.W * (C.wing === 2 ? 0.94 : 0.66), 0.03, 0.27, 0, y, z, '#0c0c0e', 0.3, 0.3, 0.12);
    if (C.wing === 2) for (const s of [-1, 1]) (box(0.03, 0.3, 0.16, s * 0.5, y - 0.15, z + 0.03), box(0.02, 0.14, 0.32, s * C.W * 0.47, y, z));
  }
  return mergeGeometries(parts);
}

function wheelGeo(r, style) {
  const parts = [], w = 0.245, rr = r * 0.735, pr = (a) => a.map((p) => new THREE.Vector2(...p));
  const tyre = new THREE.LatheGeometry(pr([[rr, -w * 0.46], [r * 0.9, -w * 0.5], [r * 0.975, -w * 0.43], [r, -w * 0.3], [r, w * 0.3], [r * 0.975, w * 0.43], [r * 0.9, w * 0.5], [rr, w * 0.46]]), 36);
  parts.push(finish(tyre, 4, '#101011', 0.92));
  parts.push(finish(new THREE.LatheGeometry(pr([[rr * 0.93, -w * 0.45], [rr * 0.88, 0], [rr * 0.95, w * 0.42], [rr, w * 0.48], [rr * 1.01, w * 0.44]]), 36), 2, '#777c84', 0.3, 0.9));
  parts.push(finish(new THREE.CylinderGeometry(rr * 0.72, rr * 0.72, 0.03, 28), 2, '#5a5d62', 0.35, 0.9)); // 브레이크 디스크
  const n = [5, 10, 7][style];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    for (const s of style === 0 ? [-0.13, 0.13] : [0]) { const g = new THREE.BoxGeometry(style === 1 ? 0.026 : 0.036, 0.035, rr * 0.86); g.rotateX(0.12).translate(0, w * 0.36, rr * 0.52).rotateY(s * 0.9 + a); parts.push(finish(g, 2, style === 2 ? '#1a1b1e' : '#c8ccd2', 0.25, 0.9)); }
  }
  parts.push(finish(new THREE.CylinderGeometry(0.045, 0.06, 0.04, 14).translate(0, w * 0.42, 0), 2, '#2b2d31', 0.3, 0.8));
  return mergeGeometries(parts).rotateZ(-Math.PI / 2); // 바깥면이 +x
}

const plate = (() => { let t; return () => (t ||= canvasTex(256, 64, (c) => { c.fillStyle = '#f4f4f0'; c.fillRect(0, 0, 256, 64); c.fillStyle = '#1d4fa8'; c.fillRect(0, 0, 26, 64); c.fillStyle = '#111'; c.font = 'bold 38px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('935 신 1000', 141, 35); })); })();

function paint(C, color, stripe, rich) {
  const hl = C.L / 2, hw = C.W / 2, f = (v) => v.toFixed(4), top1 = C.top.at(-1)[1], tail = C.top[0][1];
  const u = { uPaint: { value: new THREE.Color(color) }, uStripe: { value: stripe }, uBrake: { value: 0 }, uLamp: { value: 0 }, uPlate: { value: plate() } };
  const p = { roughness: 0.3, metalness: 0.4 };
  if (rich) Object.assign(p, { clearcoat: 1, clearcoatRoughness: 0.03 });
  const m = mat(p, {
    uniforms: u,
    vh: 'attribute vec3 aCol, aP; varying vec3 vCol, vP_, vNo; varying vec2 vU;', v: 'vCol = aCol; vP_ = aP; vU = uv; vNo = normal;',
    fh: `varying vec3 vCol, vP_, vNo; varying vec2 vU; uniform vec3 uPaint; uniform float uStripe, uBrake, uLamp; uniform sampler2D uPlate; float cR, cM; vec3 cE;
      float bx(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
      float on(float d){ float w = max(fwidth(d), .0015); return 1. - smoothstep(-w, w, d); }`,
    color: `
      int part = int(vP_.x + .5); cR = vP_.y; cM = vP_.z; cE = vec3(0.); vec3 c = vCol; vec3 o = vO, n = normalize(vNo); float ax = abs(o.x);
      vec3 pc = uPaint; float fl = texture2D(uNoise, o.xz * 9. + o.y * 5.).a;
      if (uStripe > .5 && (n.y > .25 || part == 1)) pc = mix(pc, uStripe > 1.5 ? vec3(.02) : vec3(.86), on(abs(ax - .2) - .1));
      if (part == 0) {
        float da = min(length(vec2(o.z - ${f(C.wb / 2)}, o.y - ${f(C.r)})), length(vec2(o.z + ${f(C.wb / 2)}, o.y - ${f(C.r)})));
        if (da < ${f(C.r + 0.062)} && ax > ${f(hw - 0.52)}) discard;
        c = pc * (.9 + .2 * fl); cR = .3; cM = .42;
        float dark = on(o.y - .235) * step(abs(n.y), .97);
        if (ax > ${f(hw * 0.66)} && o.y > .25 && o.y < ${f(C.top[3][1] - 0.04)}) { float l = min(abs(o.z - ${f(C.cab[1] + 0.58)} + o.y * .12), abs(o.z - ${f(C.cab[2] - 0.1)} - (o.y - .5) * .25)); c *= 1. - .85 * on(l - .004); if (o.z < ${f(C.cab[1] + 0.58)} && o.z > ${f(C.cab[2] - 0.1)}) c *= 1. - .8 * on(abs(o.y - .3) - .003); c *= 1. - .6 * on(bx(vec2(o.z - ${f(C.cab[2] + 0.14)}, o.y - ${f(C.top[3][1] - 0.19)}), vec2(.1, .014), .012)); }
        if (o.z > .75 && n.y > .3) c *= 1. - .75 * on(abs(ax - ${f(hw * 0.7)} + (o.z - .75) * .06) - .003);
        if (o.z > ${f(hl - 0.32)}) {
          float g = min(bx(vec2(o.x, o.y - .31), vec2(${f(hw * 0.62)}, ${f(top1 * 0.17)}), .05), bx(vec2(ax - ${f(hw * 0.8)} + (o.y - .3) * .15, o.y - .33), vec2(.07, .085), .03));
          float gg = on(g) * step(.12, n.z); c = mix(c, vec3(.012) + .03 * step(.7, max(fract(o.x * 26.), fract(o.y * 30.))), gg); cR = mix(cR, .5, gg); cM = mix(cM, .2, gg);
          vec2 h = vec2(ax - ${f(hw * 0.72)}, o.y - ${f(top1 + 0.035)} - (ax - ${f(hw * 0.72)}) * .22 + (o.z - ${f(hl)}) * .28);
          float hd = on(bx(h, vec2(${f(hw * 0.2)}, .042), .03)); c = mix(c, vec3(.02, .022, .026), hd); cR = mix(cR, .06, hd);
          float led = on(abs(bx(h, vec2(${f(hw * 0.175)}, .027), .02)) - .006) + on(length(vec2(abs(h.x) - .06, h.y)) - .02); cE += vec3(1., .97, .9) * led * hd * (1.2 + uLamp * 9.);
        }
        if (o.z < ${f(-hl + 0.16)}) {
          float tl = on(bx(vec2(o.x, o.y - ${f(tail - 0.115)}), vec2(${f(hw * 0.88)}, .036), .03)) * step(n.z, -.1); c = mix(c, vec3(.1, .004, .004), tl); cR = mix(cR, .12, tl);
          float bar = on(bx(vec2(o.x, o.y - ${f(tail - 0.115)}), vec2(${f(hw * 0.84)}, .011), .01)) + on(bx(vec2(ax - ${f(hw * 0.7)}, o.y - ${f(tail - 0.115)}), vec2(.11, .026), .02)) * .7; cE += vec3(1., .03, .015) * bar * tl * (.7 + uLamp * 1.6 + uBrake * 7.);
          float pl = on(bx(vec2(o.x, o.y - ${f(tail - 0.31)}), vec2(.26, .062), .01)) * step(n.z, -.3); vec2 pu = vec2(-o.x / .52 + .5, (o.y - ${f(tail - 0.31)}) / .124 + .5); c = mix(c, texture2D(uPlate, pu).rgb, pl); cR = mix(cR, .5, pl); cM = mix(cM, 0., pl);
          dark = max(dark, on(o.y - .42) * step(n.z, -.2));
        }
        c = mix(c, vec3(.014), dark); cR = mix(cR, .55, dark); cM = mix(cM, .1, dark);
      } else if (part == 1) {
        float v = vU.x, k = vU.y; c = pc * (.9 + .2 * fl); cR = .3; cM = .42;
        float side = step(.11, k) * step(k, .50) * step(.2, v) * step(v, .86) * step(abs(v - ${f((C.cab[0] - C.cab[2] - 0.02) / (C.cab[0] - C.cab[3]))}) , 9.) * step(.011, abs(v - ${f((C.cab[0] - C.cab[2] - 0.1) / (C.cab[0] - C.cab[3]))}));
        side *= step(.2 + k * .16, v) * step(v, .95 - k * .3);
        float ws = step(.56, k) * step(v, ${f((C.cab[0] - C.cab[1] + 0.06) / (C.cab[0] - C.cab[3]))}), rw = step(.56, k) * step(${f((C.cab[0] - C.cab[2] + 0.12) / (C.cab[0] - C.cab[3]))}, v) * step(v, .97);
        float gl = max(side, max(ws, rw)); float seal = max(step(.07, k) * step(k, .11), 0.);
        c = mix(c, vec3(.012, .015, .018), gl); cR = mix(cR, .04, gl); cM = mix(cM, .25, gl); c = mix(c, vec3(.01), seal);
      } else if (part == 3) { c = pc; cR = .3; cM = .4; }
      else if (part == 4) c *= .8 + .5 * step(.5, fract(atan(o.y, o.z) * 14. + abs(o.x) * 9.)) * step(${f(C.r * 0.985)}, length(o.yz));
      diffuseColor.rgb = c;`,
    rough: 'roughnessFactor = cR;', metal: 'metalnessFactor = cM;', light: rich ? 'material.clearcoat *= vP_.x > 1.5 && vP_.x < 2.5 || vP_.x > 3.5 ? 0. : 1.;' : '', emis: 'totalEmissiveRadiance += cE;',
  }, rich ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial);
  return { m, u };
}

const cache = new Map();
const shadowTex = (() => { let t; return () => (t ||= canvasTex(64, 128, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, 64, 128); c.filter = 'blur(7px)'; c.fillStyle = '#fff'; c.fillRect(13, 14, 38, 100); }, false)); })();

export function makeCar(C, color, { stripe = 0, rich = false } = {}) {
  if (!cache.has(C.id)) cache.set(C.id, [bodyGeo(C), wheelGeo(C.r, CARS.indexOf(C))]);
  const [bg, wg] = cache.get(C.id), { m, u } = paint(C, color, stripe, rich);
  const root = new THREE.Group(), shell = new THREE.Group(), body = new THREE.Mesh(bg, m);
  body.castShadow = body.receiveShadow = true; shell.add(body); root.add(shell);
  const wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([s, f]) => {
    const pivot = new THREE.Group(), w = new THREE.Mesh(wg, m), flip = new THREE.Group();
    pivot.position.set(s * (C.W / 2 - 0.125), C.r, (f * C.wb) / 2); flip.rotation.y = s > 0 ? 0 : Math.PI;
    w.castShadow = true; flip.add(w); pivot.add(flip); root.add(pivot);
    return { pivot, w, s, f };
  });
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(C.W * 1.7, C.L * 1.28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, alphaMap: shadowTex(), transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false }));
  sh.position.y = 0.035; sh.renderOrder = 1; root.add(sh);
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
  };
}
