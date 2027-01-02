// 땅: 지형 조각(LOD), 먼 산, 길, 난간
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUMP, mat } from './gfx.js';
import { PHOTO } from './photo.js';
import { RAIL_AT } from './course.js';

const GROUND = /* glsl */ `${PHOTO}
uniform vec3 uGrassA, uGrassB, uFieldA, uFloor, uPave; uniform float uRock; float gSee = 1.; // 0이면 길에 덮여 안 보이는 땅
vec3 groundCol(vec3 w, vec4 m, float up, out float h){
  vec2 p = w.xz;
  vec4 a = texture2D(uNoise, p * .011), b = texture2D(uNoise, p * .09), c = texture2D(uNoise, p * .53);
  float n = a.g * .5 + b.g * .3 + c.r * .28;
  h = c.r * .6 + c.b * .25 + b.r * .5;
  vec3 X = dFdx(w), Y = dFdy(w); float r = smoothstep(.52, .34, up + uRock + (b.r - .5) * .2 + (a.g - .5) * .25), k = (1. - r) * gSee; r *= gSee;
  vec3 pg = vec3(1.), pf = pg, ps = pg, pp = pg, pr = pg; // 보이는 재질만 읽음
  if (k * (1. - m.x) * (1. - m.y) > .01) pg = phg(p, X.xz, Y.xz, 3.4, 1);
  if (k * m.y > .01) pf = phg(p, X.xz, Y.xz, 4.2, 3);
  if (k * m.z > .01) ps = phg(p, X.xz, Y.xz, 3.1, 7);
  if (k * m.x > .01) pp = phg(p, X.xz, Y.xz, 3., 4);
  if (r > .01) { const vec2 s = vec2(.75, .66); pr = phg(vec2(dot(p, s), w.y), vec2(dot(X.xz, s), X.y), vec2(dot(Y.xz, s), Y.y), 7., 2); }
  vec3 g = mix(mix(uGrassA, uGrassB, smoothstep(.36, .72, n)), vec3(.25, .22, .1), .22) * pg * .92;
  vec3 fl = mix(uFloor, vec3(.2, .17, .09), .3) * pf * .9;
  float row = smoothstep(.25, .75, abs(fract(p.x * .4 + p.y * .12) - .5) * 2.);
  vec3 fi = mix(vec3(.2, .13, .07) * ps, uFieldA * 1.1 * pg, row * (.5 + .5 * c.r));
  vec3 pv = uPave * mix(vec3(dot(pp, vec3(.33))), pp, .5) * (.8 + .3 * b.g);
  if (k * m.x > .3 && distance(w, cameraPosition) < 220.) { // 마당·주차장: 땜질한 아스팔트와 콘크리트가 섞이고, 금·이음매·기름때가 있음
    vec2 q = mat2(.86, .51, -.51, .86) * p; float f = max(length(X.xz), length(Y.xz)), nr = smoothstep(.35, .06, f), as = smoothstep(.47, .5, a.g + (b.r - .5) * .05), pl = dot(pp, vec3(.33));
    vec2 jq = abs(fract(q / 3.6) - .5) * 3.6; float jt = smoothstep(1.77 - f, 1.79, max(jq.x, jq.y)), cr = smoothstep(.014, .003, abs(b.g - .5)) * smoothstep(.45, .6, a.r + c.b * .2);
    pv = mix(pv * (.92 + .16 * step(.5, fract(dot(floor(q / 3.6), vec2(.37, .61))))) * (1. - .42 * jt * nr), vec3(.135, .138, .145) * (.62 + .5 * pl) * (.82 + .4 * b.g) * (.9 + .25 * c.r), as * .85);
    pv *= (1. - .5 * cr * nr) * (1. - .3 * smoothstep(.56, .72, b.r) * smoothstep(.4, .7, c.g)); }
  vec3 col = mix(g, fl, m.y); col = mix(col, fi, m.z); col = mix(col, pv, m.x);
  vec3 rk = vec3(.3, .275, .24) * mix(vec3(dot(pr, vec3(.33))), pr, .35);
  h = mix(mix(h, dot(mix(pg, pf, m.y), vec3(.3)), .6), dot(pp, vec3(.12)), m.x);
  // 숲은 멀리서 보면 나무 꼭대기들이 뭉친 결로 보임
  vec4 q = texture2D(uNoise, p * .031);
  vec3 cp = mix(uFloor, uGrassA, .35 + .4 * a.g) * (.3 + 1.15 * q.b * (.35 + .8 * b.b + .35 * b.g)) * .95;
  col = mix(col, cp, max(m.y, smoothstep(.9, .78, up)) * smoothstep(12., 90., distance(w, cameraPosition)));
  h = mix(h, dot(pr, vec3(.7)), r);
  return mix(col, rk, r);
}`;

/** 모델로 바꾼 건물 칸: 가까우면 모델(near), 멀면 단순한 모양(far). city.js가 채움 */
export const CELL_LOD = [];
export const LOD = { R: 420, shadow: true }; // 화질 단계에 따라 main.js가 바꿈
export const lodUpdate = (cam, R = LOD.R) => { for (const c of CELL_LOD) { const d = Math.hypot(c.x - cam.x, c.z - cam.z), on = c.on ? d < R + 60 : d < R; if (on === c.on) continue; c.on = on; for (const o of c.near) { o.visible = on; o.castShadow = LOD.shadow; } for (const o of c.far) o.visible = !on; } };

/** 항공사진을 건물 지붕에서도 씀 */
export const AERU = { uAer: { value: null }, uAB: { value: new THREE.Vector4(0, 0, 1, 1) }, uAerOn: { value: 0 } };

/** 휴대폰은 4096칸보다 큰 그림을 못 읽음(도로가 하얗게 나옴): 넘으면 반씩 줄임(둘레 4칸 중 길에 가장 가까운 값) */
const fitTex = (T, max = 4096) => { let { data, w, h } = T; while (w > max || h > max) { const w2 = w >> 1, h2 = h >> 1, d = new Uint8Array(w2 * h2); for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) { const q = j * 2 * w + i * 2; d[j * w2 + i] = Math.max(data[q], data[q + 1], data[q + w], data[q + w + 1]); } data = d; w = w2; h = h2; } return { data, w, h }; };
export async function buildLand(scene, world, onStep) {
  const { map, portals = [] } = world, { x0, z0, x1, z1, cell } = world.bounds, { H, RD, W, D } = world, T = map.tex;
  // 항공사진(국토지리정보원 정사영상, 브이월드): 땅 색을 실제처럼
  // 처음에는 반 크기(.aer.s)로 시작하고, 선명한 것은 메뉴가 뜬 뒤 sharpen()이 받아 바꿔 끼움
  const aerial = async (n) => { const t = await new THREE.TextureLoader().loadAsync(new URL(`../maps/${map.id}.${n}.webp`, import.meta.url).href); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  let aer = null; try { aer = await aerial('aer.s'); } catch { aer = null; }
  AERU.uAer.value = aer; AERU.uAerOn.value = aer ? 1 : 0; AERU.uAB.value.set(x0, z0, x1 - x0, z1 - z0);
  const group = new THREE.Group();
  scene.add(group);
  const mw = (W + 1) >> 1, md = (D + 1) >> 1, MX = new Uint8Array(mw * md * 4);
  for (let j = 0; j < md; j++) {
    for (let i = 0; i < mw; i++) { const m = map.mix(world, x0 + i * 2 * cell, z0 + j * 2 * cell); for (let k = 0; k < 4; k++) MX[(j * mw + i) * 4 + k] = m[k] * 255; }
    if (j % 60 === 0) (onStep((0.4 * j) / md), await new Promise((r) => setTimeout(r)));
  }
  world.mix = { MX, mw, md };

  // 골목 무늬: 길 가장자리까지 거리를 담은 그림으로 또렷하게 그림. 굴 입구에서는 땅을 뚫음
  let street = null; if (T) { const T2 = fitTex(T); street = new THREE.DataTexture(T2.data, T2.w, T2.h, THREE.RedFormat); street.magFilter = THREE.LinearFilter; street.minFilter = THREE.LinearFilter; street.unpackAlignment = 1; street.needsUpdate = true; }
  const NP = portals.length, U = street ? { uStreet: { value: street }, uBox: { value: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) } } : {};
  if (aer) { U.uAer = AERU.uAer; U.uAB = { value: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) }; }
  const photo = aer ? `{ vec2 t = (vW.xz - uAB.xy) / uAB.zw; vec3 a = texture2D(uAer, t).rgb * 1.08;
      float e = smoothstep(0., .012, min(min(t.x, t.y), min(1. - t.x, 1. - t.y))) * step(.03, a.r + a.g + a.b), near = smoothstep(60., 6., distance(vW, cameraPosition));
      float vd = distance(vW, cameraPosition), al = dot(a, vec3(.3, .55, .15)), cool = smoothstep(-.01, .025, a.b - a.r), chr = max(a.r, max(a.g, a.b)) - min(a.r, min(a.g, a.b));
      cool = max(cool, vMix.x * smoothstep(.02, .09, a.g - max(a.r, a.b) + .04) * smoothstep(300., 120., vd)); // 시내 둘레의 초록 옥상 자국
      cool = max(cool, vMix.x * smoothstep(.05, .13, chr / max(al + .1, .1) * .35) * step(a.g, max(a.r, a.b) * 1.02)); // 붉은·파란 지붕이 땅에 번진 색
      a = mix(a, al * mix(vec3(1.02, 1.1, .6), vec3(1.25, 1.12, .8), smoothstep(.05, .2, al)), cool * .85 * (1. - vMix.x)); // 항공사진의 푸르스름한 그늘진 숲·풀을 눈으로 본 색으로
      a = mix(a, vec3(.2, .195, .18) * (.75 + .5 * texture2D(uNoise, vW.xz * .09).g), cool * vMix.x * smoothstep(900., 250., vd) * smoothstep(.9, .97, vUp) * .9); // 시내: 지붕·바다가 찍힌 자국은 시멘트 바닥으로
      { float sl = max(smoothstep(.985, .9, vUp), vMix.y) * (1. - vMix.x) * smoothstep(40., 170., vd); vec2 gx = dFdx(vW.xz), gy = dFdy(vW.xz); if (sl > .01) { vec4 f1 = textureGrad(uNoise, vW.xz * .035 + vW.y * .02, gx * .035, gy * .035), f2 = textureGrad(uNoise, vW.xz * .012, gx * .012, gy * .012); a = mix(a, mix(uGrassA, uFloor, .35) * (.35 + 1.1 * f1.b * (.5 + f1.g)) * (.8 + .5 * f2.g), sl * .82); vec2 cp = vW.xz * .016 + vW.y * vec2(.011, -.007), ld = normalize(uSun.xz + 1e-4) * .011; float rl = textureGrad(uNoise, cp, gx * .016, gy * .016).r - textureGrad(uNoise, cp + ld, gx * .016, gy * .016).r; a *= 1. + clamp(rl * 5., -.62, .9) * sl; } } // 산비탈은 나무 꼭대기가 뭉친 숲으로
      a *= mix(min(1., .2 / max(al, .01)), 1., max(vMix.x, smoothstep(100., 500., vd))); near = smoothstep(110., 14., vd) * (1. - .75 * vMix.x);
      float L = dot(diffuseColor.rgb, vec3(.33)), det = clamp(L / max(dot(a, vec3(.33)), .02), .7, 1.35);
      diffuseColor.rgb = mix(diffuseColor.rgb, a * mix(1., det, near * .5), e * mix(.92 - .62 * near, .12, vMix.a * smoothstep(130., 50., vd))); }` : '';
  if (NP) { U.uPa = { value: portals.map((p) => new THREE.Vector4(p.x, p.y, p.z, p.slope)) }; U.uPb = { value: portals.map((p) => new THREE.Vector2(p.tx, p.tz)) }; }
  const extra = (street ? `{ float q = (.50196 - texture2D(uStreet, (vW.xz - uBox.xy) / uBox.zw).r) * 12.75, e = fwidth(vW.x) + fwidth(vW.z) + .02, r = 1. - smoothstep(-e, e, q);
      vec4 n = texture2D(uNoise, vW.xz * .7); vec3 c = vec3(.165, .163, .16) * (.75 + .5 * n.r); float far = smoothstep(.25, .05, e);
      c = mix(c, vec3(.6), far * smoothstep(.09, .03, abs(q + .55))); c = mix(c, vec3(.36, .35, .33), far * smoothstep(.3, .22, abs(q)) );
      diffuseColor.rgb = mix(diffuseColor.rgb, c, max(r, far * smoothstep(.3, .22, abs(q)))); gH = mix(gH, n.r * .4, r); }` : '')
    + (NP ? `for (int i = 0; i < ${NP}; i++) { vec3 d = vW - uPa[i].xyz; float a = dot(d.xz, uPb[i]), l = dot(d.xz, vec2(-uPb[i].y, uPb[i].x)), y = d.y - a * uPa[i].w; if (a > -14. && a < 26. && abs(l) < 9.4 && y > -.22 && y < 7.6) discard; }` : '');
  const ground = mat({}, {
    uniforms: U,
    vh: 'attribute vec4 aMix; varying vec4 vMix; varying float vUp;', v: 'vMix = aMix; vUp = normal.y;',
    fh: 'varying vec4 vMix; varying float vUp; float gH;' + (aer ? 'uniform sampler2D uAer; uniform vec4 uAB;' : '') + (street ? 'uniform sampler2D uStreet; uniform vec4 uBox;' : '') + (NP ? `uniform vec4 uPa[${NP}]; uniform vec2 uPb[${NP}];` : '') + GROUND + BUMP,
    color: 'diffuseColor.rgb = groundCol(vW, vMix, vUp, gH);' + photo + extra + 'diffuseColor.rgb *= mix(1., .62, uWet * .8);',
    normal: 'normal = bump(normal, gH, smoothstep(160., 10., length(vViewPosition)));',
  }, THREE.MeshLambertMaterial);
  const CH = 64, cx = (W - 1) / CH, cz = (D - 1) / CH, chunks = [];
  const index = (n) => {
    const a = [], N = n + 1, ring = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = j * N + i; a.push(q, q + N, q + 1, q + 1, q + N, q + N + 1); }
    // 치마: 이웃 조각과 LOD가 달라도 틈이 안 보이게
    for (let i = 0; i < n; i++) ring.push(i);
    for (let j = 0; j < n; j++) ring.push(j * N + n);
    for (let i = n; i > 0; i--) ring.push(n * N + i);
    for (let j = n; j > 0; j--) ring.push(j * N);
    const B = N * N;
    ring.forEach((q, k) => { const k2 = (k + 1) % ring.length; a.push(q, ring[k2], B + k, ring[k2], B + k2, B + k); });
    return { idx: new THREE.BufferAttribute(new Uint16Array(a), 1), ring };
  };
  const LODS = [1, 2, 4, 8].map((st) => ({ st, n: CH / st, ...index(CH / st) }));
  const at = (i, j) => H[Math.min(D - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  const geo = (ci, cj, L) => {
    const N = L.n + 1, tot = N * N + L.ring.length, pos = new Float32Array(tot * 3), nor = new Int8Array(tot * 4), mx = new Uint8Array(tot * 4);
    for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o++) {
      const gi = ci * CH + i * L.st, gj = cj * CH + j * L.st, q = gj * W + gi;
      let h = H[q];
      // 성긴 조각이 길 위로 솟지 않게 주변 최솟값 사용
      if (L.st > 1 && !world.covered?.(q) && RD[q] < L.st * cell * 1.5 + 12) for (let b = -L.st; b <= L.st; b++) for (let a = -L.st; a <= L.st; a++) h = Math.min(h, at(gi + a, gj + b));
      pos[o * 3] = x0 + gi * cell; pos[o * 3 + 1] = h; pos[o * 3 + 2] = z0 + gj * cell;
      const nx = at(gi - 1, gj) - at(gi + 1, gj), nz = at(gi, gj - 1) - at(gi, gj + 1), l = Math.hypot(nx, 2 * cell, nz);
      nor[o * 4] = (nx / l) * 127; nor[o * 4 + 1] = ((2 * cell) / l) * 127; nor[o * 4 + 2] = (nz / l) * 127;
      const m = (Math.min(md - 1, gj >> 1) * mw + Math.min(mw - 1, gi >> 1)) * 4;
      for (let k = 0; k < 4; k++) mx[o * 4 + k] = MX[m + k];
    }
    L.ring.forEach((q, k) => {
      const o = N * N + k;
      for (let c = 0; c < 3; c++) pos[o * 3 + c] = pos[q * 3 + c] - (c === 1 ? 5 * L.st : 0);
      for (let c = 0; c < 4; c++) (nor[o * 4 + c] = nor[q * 4 + c]), (mx[o * 4 + c] = mx[q * 4 + c]);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('aMix', new THREE.BufferAttribute(mx, 4, true));
    g.setIndex(L.idx);
    g.computeBoundingSphere();
    return g;
  };
  for (let j = 0; j < cz; j++) for (let i = 0; i < cx; i++) {
    const g = geo(i, j, LODS[3]), m = new THREE.Mesh(g, ground); m.renderOrder = 2; // 건물·길에 가려진 땅은 칠하지 않게 나중에
    m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
    chunks.push({ i, j, m, lod: 3, g: [null, null, null, g], x: x0 + (i + 0.5) * CH * cell, z: z0 + (j + 0.5) * CH * cell });
  }
  // 먼 조각은 4×4개씩 합쳐 한 번에 그림(그리기 호출 줄이기). 열여섯 조각이 모두 가장 성긴 모양일 때만 씀
  const SUP = 4, blocks = new Map();
  for (const c of chunks) { const k = Math.floor(c.i / SUP) + ',' + Math.floor(c.j / SUP); (blocks.get(k) || blocks.set(k, []).get(k)).push(c); }
  for (const [k, list] of blocks) { const g = mergeGeometries(list.map((c) => c.g[3])); g.computeBoundingSphere(); const m = new THREE.Mesh(g, ground); m.renderOrder = 2; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); blocks.set(k, { list, m }); }
  const regroup = () => { for (const { list, m } of blocks.values()) { const far = list.every((c) => c.lod === 3); m.visible = far; for (const c of list) c.m.visible = !far; } };
  regroup();
  onStep(0.5);
  farHills(group, map, x0, z0, x1, z1);
  onStep(0.65);
  buildRoads(group, world);
  onStep(0.85);
  buildRails(group, world);
  let last = null, gone = false;
  return {
    /** 선명한 항공사진으로 바꿈. ready(): 지금 바꿔도 되는 때(달리는 중이 아닐 때)까지 기다림, up(t): 그래픽 칩에 올림 */
    async sharpen(ready, up) { if (!aer) return; const t = await aerial('aer'); await t.image.decode?.().catch(() => {}); await ready(); if (gone) return t.dispose(); up(t); AERU.uAer.value = t; aer.dispose(); aer = t; },
    group,
    blocks, dispose() { gone = true; for (const c of chunks) for (const g of c.g) g?.dispose(); }, // 지금 안 쓰는 거리별 모양까지
    update(cam, k = 1) {
      if (last && last.distanceToSquared(cam) < 400) return;
      last = cam.clone(); lodUpdate(cam);
      let made = 0, moved = false;
      for (const c of chunks) {
        const d = Math.max(0, Math.max(Math.abs(c.x - cam.x), Math.abs(c.z - cam.z)) - (CH * cell) / 2);
        const L = d < 90 * k ? 0 : d < 420 * k ? 1 : d < 1000 * k ? 2 : 3;
        if (L === c.lod) continue;
        if (!c.g[L]) {
          if (made++ > 3 && L) { last = null; continue; } // 한 번에 몇 조각씩만 만들어 끊김을 막음(바로 앞 땅은 늦으면 꺼져 보이므로 곧바로)
          c.g[L] = geo(c.i, c.j, LODS[L]);
        }
        c.m.geometry = c.g[L]; c.lod = L; moved = true;
      }
      if (moved) regroup();
    },
  };
}

function farHills(group, map, x0, z0, x1, z1) {
  const st = map.coast ? 200 : 160, R = map.coast ? 11800 : 9600, ox = map.coast ? (x0 + x1) / 2 : 0, oz = map.coast ? (z0 + z1) / 2 : 0, n = (R * 2) / st, N = n + 1, pos = [], nor = [], idx = [];
  const hh = (x, z) => {
    if (x > x0 + 80 && x < x1 - 80 && z > z0 + 80 && z < z1 - 80) return -60;
    return map.far(x, z);
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ox - R + i * st, z = oz - R + j * st, a = hh(x - 60, z) - hh(x + 60, z), b = hh(x, z - 60) - hh(x, z + 60), l = Math.hypot(a, 120, b);
    pos.push(x, hh(x, z), z); nor.push(a / l, 120 / l, b / l);
    if (i < n && j < n) { const q = j * N + i; idx.push(q, q + N, q + 1, q + 1, q + N, q + N + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, mat({ roughness: 1 }, { fh: 'uniform vec3 uFloor, uGrassA;', color: 'vec2 cp = vW.xz * .0052 + vW.y * .003; diffuseColor.rgb = mix(uFloor, uGrassA, texture2D(uNoise, vW.xz * .004).g) * (.35 + .5 * texture2D(uNoise, vW.xz * .02).r) * (1. + clamp((texture2D(uNoise, cp).r - texture2D(uNoise, cp + normalize(uSun.xz + 1e-4) * .008).r) * 5., -.5, .8));' })); m.renderOrder = 2;
  m.frustumCulled = false;
  group.add(m);
}

function buildRoads(group, world) {
  const ST = [-12.5, -11, -9.5, -8, -7.1, -6.56, -6.5, 0, 6.5, 6.56, 7.1, 8, 9.5, 11, 12.5], S = ST.length;
  const m = mat({ roughness: 0.9, metalness: 0 }, {
    vh: 'attribute vec4 aRoad; attribute vec2 aLn; varying vec4 vRoad; varying vec2 vLn;', v: 'vRoad = aRoad; vLn = aLn;',
    fh: 'varying vec4 vRoad; varying vec2 vLn; float gH, gPud, gRoad, gTun; vec3 gAlb;' + GROUND + BUMP + /* glsl */ `
      float line(float x, float c, float w){ float e = max(fwidth(x), 1e-4); return 1. - smoothstep(w - e * .2, w + e, abs(x - c)); }`,
    color: /* glsl */ `
      float lat = vRoad.x, sD = vRoad.y, al = abs(lat);
      vec4 n1 = texture2D(uNoise, vW.xz * .9), n2 = texture2D(uNoise, vW.xz * .06), n3 = texture2D(uNoise, vW.xz * 3.7);
      float far = smoothstep(30., 160., length(vViewPosition));
      vec3 pa = ph2(vW.xz / 3.6, 0); float one = step(vLn.x, 1.5), pg = dot(pa, vec3(.333)); vec3 asp = vec3(.2, .204, .21) * mix(1., pg, 1.15) * (.8 + .4 * n2.g);
      // 로드뷰: 구간·차로마다 깐 때가 달라 새까만 새 아스팔트와 희끗하게 바랜 헌 아스팔트가 이어 붙음
      float li = floor((lat + 6.5) / 6.5) * 2. + step(.62, fract(sin(floor(sD / 410.) * 7.3) * 437.5)) * step(3.25, al), bs = (sD + li * 41.7 + n3.r * .12) / 97., bi = floor(bs), ha = fract(sin(bi * 12.99 + li * 78.2) * 43758.5), hp = fract(sin((bi - 1.) * 12.99 + li * 78.2) * 43758.5);
      float be = smoothstep(0., max(fwidth(sD) / 97., .0006), fract(bs)); ha = mix(hp, ha, be); float old = smoothstep(.3, .62, ha); asp *= mix(.56, mix(.92, 1.3, smoothstep(.5, 1., ha)), old);
      asp *= 1. - .45 * smoothstep(.0022, .0008, min(fract(bs), 1. - fract(bs))) * (1. - far); // 이어 붙인 금
      vec2 kx = dFdx(vW.xz), ky = dFdy(vW.xz);
      if (length(vViewPosition) < 38. && old > .03) { vec4 k1 = textureGrad(uNoise, vW.xz * .047, kx * .047, ky * .047), k2 = textureGrad(uNoise, vW.xz * .19 + .3, kx * .19, ky * .19); float r1 = smoothstep(.0042, .0012, abs(k1.g - .5)) * smoothstep(.4, .55, k2.b), r2 = smoothstep(.016, .004, abs(k2.r - .5)) * smoothstep(.5, .6, k1.b); // 잔금과 거북 등 모양 금
        float tr = smoothstep(.035, .012, abs(fract((sD + (k2.g - .5) * 3.) / 13.7) - .5) * 13.7 - .0) * step(.45, fract(sin(floor((sD) / 13.7) * 5.1 + step(0., lat)) * 917.3));
        asp *= 1. - old * smoothstep(38., 9., length(vViewPosition)) * min(.5, .42 * r1 + .36 * r2 + .36 * tr); }
      asp *= 1. - .4 * (1. - one) * smoothstep(.035 + fwidth(al), .012, abs(al - 3.4 - .05 * n1.r)) * old * (1. - far); // 차로 사이 이음매
      asp = mix(asp, vec3(.2, .19, .17), .4 * smoothstep(5.7, 6.5, al + (n1.r - .5) * .6)); // 길섶에 쌓인 먼지
      float lc = one > .5 ? 1.8 : al < 3.25 ? 1.7 : 4.75, tk = (abs(al - lc) - .78) * 3., om = (al - lc) * 2.6; asp *= (1. - .22 * exp(-tk * tk) * (.5 + n2.r)) * (1. - .17 * exp(-om * om) * smoothstep(.3, .7, n2.g)); // 바퀴 자국과 가운데 기름때
      float wear = .55 + .45 * smoothstep(.25, .6, n1.r * .6 + n3.r * .4);
      float dash = step(fract(sD / 16.), .5);
      // 왕복 2차로: 차선은 3.5m에서 끝나고 바깥은 낡은 갓길
      float wh = mix(max(line(al, 3.25, .07) * dash, line(al, 6.12, .09)), line(al, 3.55, .08), one);
      float sh = one * smoothstep(3.7, 3.9, al) * (1. - smoothstep(6.45, 6.5, al)); asp = mix(asp, (asp * 1.12 + vec3(.02, .018, .014)) * (.85 + .3 * n1.g), sh * .85);
      // 횡단보도(실제 자리): 폭 4.8m, 45cm 흰 띠가 차 가는 방향으로 나란히. 앞에 정지선, 안에서는 차선을 지움
      float dc = vLn.y, cz = 1. - smoothstep(2.35, 2.45, abs(dc)), ez = max(fwidth(lat), 1e-4);
      float near = step(abs(dc), 29.); // 횡단보도가 30m 안에 없으면(30 고정) 횡단보도·정지선을 아예 안 그림
      float zb = near * cz * (1. - smoothstep(.25 - ez, .25 + ez, abs(fract(lat / .9) - .5))) * (1. - smoothstep(6.05, 6.15, al)) * step(.45, al);
      // 횡단보도가 없는 길은 dc가 30으로 고정돼 fwidth(dc)가 0: 두 끝이 같은 smoothstep은 휴대폰 칩에서 1이 나와 길 전체가 흰 정지선이 됐음
      float fd = max(fwidth(dc), 1e-3), stp = step(.35, al) * (1. - smoothstep(6.05, 6.15, al)) * near * (1. - smoothstep(.23 - fd, .23 + fd, abs(dc + sign(lat) * 4.9)));
      float keep = 1. - (1. - smoothstep(4.6, 5.2, abs(dc))) * step(abs(dc), 29.);
      vec3 col = mix(asp, vec3(.62, .385, .06), mix(line(al, .19, .055), line(al, 0., .075), one) * wear * keep);
      // 로드뷰에서 본 것: 덧씌운 아스팔트 자리, 맨홀, 시내 길가의 노란 주정차 금지선
      { float ps = floor(sD / 23.), h1 = fract(sin(ps * 12.99 + step(0., lat) * 4.1) * 43758.5), h2 = fract(h1 * 91.7), h3 = fract(h2 * 57.3); vec2 c = vec2(mix(1.4, 5., h2), (ps + .2 + .6 * h3) * 23.), q = vec2(al, sD) - c, hw = vec2(.5 + h3 * .9, 1. + h2 * 3.2), e2 = max(vec2(fwidth(al), fwidth(sD)), 1e-4);
        float pt = (1. - smoothstep(-e2.x, e2.x, abs(q.x) - hw.x)) * (1. - smoothstep(-e2.y, e2.y, abs(q.y) - hw.y)) * step(h1, .42), rim = pt * (1. - (1. - smoothstep(-e2.x, e2.x, abs(q.x) - hw.x + .05)) * (1. - smoothstep(-e2.y, e2.y, abs(q.y) - hw.y + .05)));
        col *= mix(1., .7 + .1 * n3.r, pt * keep) * (1. - .35 * rim);
        vec2 mq = vec2(al - mix(1.9, 4.9, step(.5, h3)), sD - (ps + h2) * 23.); float mr = length(mq), me = max(fwidth(mr), 1e-4), mh = (1. - smoothstep(.33 - me, .33 + me, mr)) * step(.6, h1) * (1. - far); vec2 mg = abs(fract(mq / .09) - .5);
        col = mix(col, vec3(.11, .105, .1) * (.7 + .6 * smoothstep(.3, .4, max(mg.x, mg.y))) * (1. - .6 * smoothstep(.26, .28, mr) * smoothstep(.32, .3, mr)), mh); }
      float yl = clamp(vRoad.w, 0., 1.) * step(vRoad.w, 1.5) * (1. - one); // 시가지만
      col = mix(col, mix(vec3(.66), vec3(.62, .39, .07), step(5.8, al) * smoothstep(.45, .6, yl) * (1. - max(zb, stp))), max(wh * keep, max(zb, stp)) * wear);
      float cb = smoothstep(6.48, 6.52, al) * (1. - smoothstep(7.08, 7.12, al));
      vec3 cc = vec3(.4, .39, .37) * (.8 + .4 * n1.r); // 실제 길처럼 회색 콘크리트 연석 (경주용 빨강·흰 연석 없음)
      col = mix(col, cc, cb);
      gSee = step(7.05, al); vec3 gr = groundCol(vW, vec4(0., 0., 0., 1.), 1., gH);
      gr = mix(vec3(.2, .17, .13) * (.7 + .6 * n1.r), gr, smoothstep(7.2, 8.4, al + (n1.r - .5) * 1.4));
      gRoad = 1. - smoothstep(7.1, 7.2, al);
      // 보도(시내·다리)와 굴: vRoad.w 0~1 시가지, 2 다리, 3 굴
      gTun = step(2.5, vRoad.w); float br = step(1.5, vRoad.w), urb = max(br, clamp(vRoad.w, 0., 1.));
      vec2 tl = vec2(al, sD) / vec2(.2, .1); tl.x += .5 * step(.5, fract(tl.y * .5)); vec2 te = abs(fract(tl) - .5); float tj = smoothstep(.5, .44, max(te.x, te.y));
      vec3 sw = mix(vec3(.34, .33, .31), vec3(.42, .3, .25), step(.93, fract(floor(tl.x) * .37 + floor(tl.y) * .61)) * (1. - br)) * (.72 + .28 * mix(tj, .8, far)) * (.85 + .3 * n1.r);
      vec2 q2 = vec2(sD, al), qx = dFdx(q2), qy = dFdy(q2); vec3 ps2 = vec3(1.); if (gSee * urb > .1) ps2 = phg(q2, qx, qy, 2.4, 4); sw = mix(sw, mix(vec3(.33, .31, .285), vec3(.36, .27, .22), .35 * (1. - br)) * ps2, .8);
      float tw = max(length(vec2(qx.y, qy.y)) / .2, length(vec2(qx.x, qy.x)) / .1); if (gSee * urb * (1. - br) > .1 && al < 11.3) { float bh = fract(sin(dot(floor(tl), vec2(12.9898, 78.233))) * 43758.5), zr = step(.45, fract(sin(floor(sD / 170.) * 7.7 + step(0., lat) * 3.1) * 4375.5)), bf = smoothstep(.6, .15, tw); // 보도블록 한 장 한 장: 길마다 붉은 블록과 회색 블록
        vec3 bk = mix(vec3(.225, .215, .2), mix(vec3(.25, .15, .115), vec3(.2, .185, .17), step(.68, bh) * bf), zr) * mix(vec3(1.), ps2, .55); sw = mix(sw, bk * mix(1., (.8 + .4 * bh) * mix(.55, 1.04, tj), bf) * (.82 + .36 * n1.g) * (1. - .25 * smoothstep(.55, .75, n2.r)), .85 * (1. - br)); }
      float tac = (1. - br) * (1. - smoothstep(2.6, 2.8, abs(dc))) * step(7.4, al) * step(al, 8.); vec2 dt = abs(fract(vec2(al, sD) / .1) - .5); sw = mix(sw, vec3(.75, .58, .05) * (.8 + .3 * smoothstep(.3, .15, length(dt))), tac); // 횡단보도 앞 노란 점자블록
      gr = mix(gr, sw, smoothstep(.2, .45, urb) * (1. - smoothstep(10.6, 11.2, al) * (1. - br)));
      col = mix(gr, col, gRoad);
      gPud = (1. - step(2.5, vRoad.w)) * smoothstep(.46, .58, n2.g * .75 + n2.r * .35 - .1 * (1. - smoothstep(4.6, 6.4, al))) * uWet * gRoad;
      col *= mix(1., mix(.5, .3, gPud), uWet * gRoad); gH = mix(mix(gH, dot(ps2, vec3(.12)), smoothstep(.2, .45, urb)), dot(pa, vec3(.3)), gRoad);
      gAlb = col; diffuseColor.rgb = col * (1. - gTun);`,
    rough: 'roughnessFactor = mix(mix(.95, .84, gRoad), mix(.6, mix(.3, .03, gPud), gRoad), uWet);',
    // 마른 아스팔트는 자갈 틈이 그늘져 번들거림이 약함: 햇빛 반사를 1/3로, 사진의 어두운 틈은 더 적게(젖으면 그대로)
    light: 'float spk = mix(1., mix(.32 * clamp(dot(pa, vec3(.333)), .35, 1.3), 1., uWet), gRoad); material.specularColor *= spk; material.specularF90 *= spk;',
    normal: 'normal = bump(normal, gH, mix(1., .25, gRoad) * (1. - gPud) * mix(1., .2, uWet * gRoad) * smoothstep(70., 6., length(vViewPosition)));',
    emis: /* glsl */ `{
      float q = (fract(vRoad.y / 40.) - .5) * 40., side = step(.5, fract(vRoad.y / 80.)) * 2. - 1.;
      float L = exp(-(q * q) / 90. - pow(vRoad.x - side * 5., 2.) / 50.);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .76, .5) * L * 1.9 * smoothstep(.2, 1., uNight) * (1. - gTun);
      float t = (fract(vRoad.y / 12.) - .5) * 12.; totalEmissiveRadiance += gAlb * gTun * vec3(1., .9, .72) * (1.1 + .9 * exp(-t * t / 8.)) * 1.5; }`,
  });
  world.roads.forEach((r, ri) => {
    const { map } = world, p = r.path, cnt = r.to - r.from, SEG = 120, lift = r.lift, tmp = {};
    // 이 길 위 횡단보도 자리(표본 번호)와, 표본마다 가장 가까운 횡단보도까지 거리(m, 진행 방향 +)
    const cws = []; for (const c of map.cross || []) { const q = world.near(c.x, c.z, tmp); if (q.road === r && Math.abs(q.lat) < 16 && !p.kind?.[q.i] && cws.every((v) => Math.abs(v - q.i) > 6)) cws.push(q.i); }
    const T = p.n * p.ds, cwAt = (s) => { let m = 30; for (const c of cws) { let d = (s - c) * p.ds; if (!p.open) d = ((((d + T / 2) % T) + T) % T) - T / 2; if (Math.abs(d) < Math.abs(m)) m = d; } return Math.max(-30, Math.min(30, m)); };
    for (let a = 0; a < cnt; a += SEG) {
      const len = Math.min(SEG, cnt - a), pos = [], rd = [], ln = [], idx = [];
      for (let k = 0; k <= len; k++) {
        const i = p.at(r.from + a + k), zone = p.kind?.[i] ? p.kind[i] + 1 : map.urban ? Math.min(1, map.urban(p.x[i], p.z[i]) * 1.6) : 0;
        for (let q = 0; q < S; q++) {
          const br = map.deck(p, i), lat = br ? Math.max(-9.5, Math.min(9.5, ST[q])) : ST[q], al = Math.abs(lat), x = p.x[i] + p.nx[i] * lat, z = p.z[i] + p.nz[i] * lat;
          let y = p.y[i] + lift;
          if (br) y -= al > 9 ? 0.6 : al > 7.2 ? 0.02 : -0.04;
          else if (al > 7.2) y = world.ground(x, z, world.near(x, z, tmp)) + (al > 12 ? -0.25 : 0.04);
          else y += al > 6.4 ? 0.05 : 0.05 * (1 - (lat / 6.5) ** 2);
          if (!br && al > 7.2 && al < 9) y = Math.min(y, p.y[i]);
          if (!br && zone > 0.2 && al > 6.53 && al < 11.5) y = Math.max(y, p.y[i] + lift + 0.15 * Math.min(1, zone * 2)); // 시내: 15cm 올린 연석과 보도
          pos.push(x, y, z); rd.push(lat, (r.from + a + k) * p.ds, Math.abs(p.k[i]), zone); ln.push(map.lanes ? map.lanes(p, i) : 2, cwAt(r.from + a + k));
          if (k < len && q < S - 1) { const o = k * S + q; idx.push(o, o + S, o + 1, o + 1, o + S, o + S + 1); }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aRoad', new THREE.Float32BufferAttribute(rd, 4)); g.setAttribute('aLn', new THREE.Float32BufferAttribute(ln, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      if (g.attributes.normal.getY(ST.indexOf(0)) < 0) {
        for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
        g.setIndex(idx); g.computeVertexNormals();
      }
      m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -8; // 멀리서 깊이 정밀도가 모자라 아래 땅(그려진 길)이 비쳐 번들거리는 것 막기: 도로가 늘 땅보다 앞
      const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 1;
      mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; group.add(mesh);
    }
  });
}

function buildRails(group, world) {
  // 난간 단면을 길 따라 늘임
  const steel = mat({ color: '#b9bec4', roughness: 0.38, metalness: 0.85, side: THREE.DoubleSide });
  const stone = mat({ color: '#a39b8d', roughness: 0.9, side: THREE.DoubleSide }, { fh: BUMP + 'float sH;', color: 'sH = texture2D(uNoise, vec2(vW.x + vW.z, vW.y) * .5).r; diffuseColor.rgb *= .6 + .6 * sH;', normal: 'normal = bump(normal, sH, .5);' });
  const white = mat({ color: '#dfe3e4', roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide }), jersey = mat({ roughness: 0.5, side: THREE.DoubleSide }, { color: 'float jb = step(.5, fract((abs(vNo2.x) > .7 ? vW.z : vW.x) / 2.4)); diffuseColor.rgb = mix(vec3(.75, .1, .05), vec3(.85), jb);', vh: 'varying vec3 vNo2;', v: 'vNo2 = normal;', fh: 'varying vec3 vNo2;' });
  const MT = { 1: steel, 2: stone, 4: white, 5: white, 6: jersey };
  const SEC = { 4: [[1.2, 0], [1.2, 0.22], [1.5, 0.22], [1.5, 0.5], [1.45, 0.5], [1.45, 0.58], [1.45, 0.78], [1.45, 0.86], [1.45, 1.06], [1.45, 1.18]], 5: [[0.3, 0.28], [0.3, 0.36], [0.3, 0.84], [0.3, 0.94]], 6: [[0.02, 0], [0.16, 0.4], [0.2, 0.95], [0.4, 0.95], [0.44, 0.4], [0.58, 0]], 1: [[0, 0.36], [0.07, 0.43], [0, 0.52], [0, 0.6], [0.07, 0.69], [0, 0.78]], 2: [[0, 0], [0, 0.62], [-0.06, 0.62], [-0.06, 0.8], [0.36, 0.8], [0.36, 0.62], [0.3, 0.62], [0.3, 0]] };
  const posts = [];
  for (const r of world.roads) {
    const p = r.path;
    for (const side of [0, 1]) for (const type of [1, 2, 4, 5, 6]) {
      const sg = side ? 1 : -1, R = r.rail[side], sec = SEC[type], S = sec.length;
      let pos = [], idx = [], prev = false;
      const flush = () => {
        if (idx.length) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setIndex(idx);
          const g2 = g.toNonIndexed();
          g2.computeVertexNormals();
          const m = new THREE.Mesh(g2, MT[type]);
          m.castShadow = type === 2 || type === 6; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
        }
        pos = []; idx = []; prev = false;
      };
      for (let s = r.from; s < r.to; s++) {
        const i = s % p.n;
        if (R[i] !== type) { prev = false; if (pos.length > 3000) flush(); continue; }
        const b = pos.length / 3;
        for (const [o, y] of sec) { const lat = sg * (RAIL_AT + o); pos.push(p.x[i] + p.nx[i] * lat, p.y[i] + y, p.z[i] + p.nz[i] * lat); }
        if (prev) for (let q = 0; q < S - 1; q++) { if ((type === 5 && q === 1) || (type === 4 && (q === 5 || q === 7))) continue; // 가로 막대 사이는 비움
          const a = b - S + q; idx.push(a, b + q, a + 1, a + 1, b + q, b + q + 1); }
        prev = true;
        if (type < 6 && s % (type === 1 || type > 3 ? 2 : 3) === 0) { const lat = sg * (RAIL_AT + (type === 1 ? 0.08 : type === 4 ? 1.48 : type === 5 ? 0.3 : 0.15)); posts.push([p.x[i] + p.nx[i] * lat, p.y[i], p.z[i] + p.nz[i] * lat, Math.atan2(p.tx[i], p.tz[i]), type]); }
        if (pos.length > 9000) { flush(); s--; } // 다음 조각과 이어지게 같은 표본부터
      }
      flush();
    }
  }
  for (const t of [1, 2, 4, 5]) {
    const g = t > 3 ? new THREE.BoxGeometry(0.09, t === 4 ? 1 : 0.96, 0.09).translate(0, t === 4 ? 0.7 : 0.48, 0) : t === 1 ? new THREE.BoxGeometry(0.1, 1, 0.12).translate(0, 0.3, 0) : new THREE.BoxGeometry(0.46, 1.2, 0.46).translate(0, 0.4, 0);
    const cells = new Map();
    for (const q of posts) if (q[4] === t) { const k = Math.floor(q[0] / 400) + ',' + Math.floor(q[2] / 400); (cells.get(k) || cells.set(k, []).get(k)).push(q); }
    const o = new THREE.Object3D();
    for (const C of cells.values()) {
      const im = new THREE.InstancedMesh(g, MT[t], C.length);
      C.forEach((q, i) => { o.position.set(q[0], q[1], q[2]); o.rotation.y = q[3]; o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
      im.computeBoundingSphere(); im.receiveShadow = true; group.add(im);
    }
  }
}
