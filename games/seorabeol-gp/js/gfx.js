// 그래픽 바탕: 모든 재질이 같이 쓰는 값, 안개, 하늘 식, 잡음 무늬
import * as THREE from 'three';

export const G = {
  uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 },
  uSun: { value: new THREE.Vector3(0.4, 0.6, 0.5).normalize() }, uSunCol: { value: new THREE.Color() },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
  uFogDen: { value: 0.0003 }, uCloud: { value: 0.5 },
  uGrassA: { value: new THREE.Color() }, uGrassB: { value: new THREE.Color() }, uFieldA: { value: new THREE.Color() }, uFloor: { value: new THREE.Color() },
  uRock: { value: 0 }, // 비탈이 얼마나 더 가팔라야 바위가 드러나는지
  uPave: { value: new THREE.Color(0.42, 0.37, 0.3) }, // 포장한 땅 색 (지도마다 다름)
  uNoise: { value: null },
  uPh: { value: null }, uWl: { value: null }, uSkyT: { value: null }, uSkyU: { value: 0 }, uSkyOn: { value: 0 }, uSkyK: { value: new THREE.Vector2(1, 1) }, // 사진 재질 묶음, 하늘 사진
};

const FOG_U = '\nuniform vec3 uHor, uGlow, uZen; uniform float uFogDen;\n#ifndef SUN_U\nuniform vec3 uSun;\n#endif\n';
/** 높이에 따라 옅어지고 해 쪽이 밝아지는 안개 */
export const FOG = /* glsl */ `
vec3 applyFog(vec3 c, vec3 v){
  float d = length(v); vec3 r = v / max(d, .001);
  float b = .0042, y = r.y * b; y = abs(y) < 1e-6 ? 1e-6 : y;
  float a = uFogDen * exp(-max(cameraPosition.y - 42., 0.) * b) * (1. - exp(-d * y)) / y;
  float f = 1. - exp(-a);
  float s = max(dot(r, uSun), 0.);
  vec3 fc = mix(uHor, uZen, smoothstep(0., .5, r.y) * .5) + uGlow * pow(s, 6.) * .6;
  return mix(c, fc, clamp(f, 0., 1.));
}`;
THREE.ShaderChunk.fog_pars_vertex = 'varying vec3 vFogW;';
THREE.ShaderChunk.fog_vertex = 'vFogW = transpose(mat3(viewMatrix)) * mvPosition.xyz;';
THREE.ShaderChunk.fog_pars_fragment = 'varying vec3 vFogW;' + FOG_U + FOG;
THREE.ShaderChunk.fog_fragment = 'gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogW);';

export const SKY = /* glsl */ `
${FOG_U}
uniform sampler2D uNoise, uSkyT; uniform vec2 uSkyK; uniform float uTime, uNight, uCloud, uSkyU, uSkyOn; uniform vec3 uSunCol;
vec3 skyBase(vec3 d){
  float h = max(d.y, 0.);
  vec3 c = mix(uHor, uZen, 1. - pow(1. - min(h, 1.), 3.2));
  float s = max(dot(d, uSun), 0.);
  c += uGlow * (pow(s, 5.) * .45 + pow(s, 48.) * .9) * (1. - h * .5);
  return c;
}
vec3 skyFull(vec3 d, float disc){
  vec3 c = skyBase(d); float s = max(dot(d, uSun), 0.);
  if (d.y > .0 && uSkyOn > .5) {
    vec3 p = textureLod(uSkyT, vec2(atan(d.z, d.x) / 6.2831853 + uSkyU + uTime * .00004, 1. - asin(min(d.y, 1.)) / 1.5707963), 0.).rgb;
    float pl = dot(p, vec3(.3, .55, .15)); p = mix(vec3(pl), p, uSkyK.x) * mix(vec3(1.), vec3(.93, 1.02, 1.), step(1.01, uSkyK.y)) * uSkyK.y; // 로드뷰 사진처럼 밝고 옅은 하늘
    p *= 1.15 + .7 * smoothstep(.25, 1., pl); // 구름과 해 둘레의 눌린 밝기를 되살림
    c = mix(c, p, smoothstep(.0, .34, d.y) * .94);
  } else if (d.y > .0) {
    if (uNight > .5) {
      vec2 q = d.xz / (d.y + .35) * 3.; float st = texture2D(uNoise, q).a * texture2D(uNoise, q * 1.7 + .3).a;
      c += vec3(.8, .9, 1.) * smoothstep(.8, .95, st) * smoothstep(.02, .3, d.y) * 1.2;
    }
    vec2 p = d.xz / (d.y + .12) * .085 + uTime * .0006;
    float n = texture2D(uNoise, p).g * .62 + texture2D(uNoise, p * 2.7 + .31).g * .27 + texture2D(uNoise, p * 8.1).r * .13;
    float n2 = texture2D(uNoise, p + uSun.xz * .012).g * .62 + texture2D(uNoise, p * 2.7 + .31 + uSun.xz * .02).g * .27 + .065;
    float cov = smoothstep(.62 - uCloud * .22, .8 - uCloud * .12, n) * smoothstep(.01, .2, d.y);
    float lit = clamp(.55 + (n - n2) * 5., 0., 1.);
    vec3 cc = mix(uHor * .62 + uZen * .25, uHor * .55 + uSunCol * .34, lit) + uGlow * pow(s, 8.) * .8;
    c = mix(c, cc, cov * .88);
  }
  c += uSunCol * disc * (smoothstep(.99965, .9998, s) * 26. * (1. - step(.5, uNight)) + step(.5, uNight) * smoothstep(.99955, .99975, s) * 9.);
  return c;
}`;

/** 공용 재질: MeshStandard/Physical에 조각 셰이더를 끼워 넣음 */
let uid = 0;
export function mat(params, p = {}, Type = THREE.MeshStandardMaterial) {
  const m = new Type(params), key = 'sg' + uid++;
  m.userData.u = p.uniforms || {};
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, m.userData.u);
    const V = `varying highp vec3 vW; varying vec3 vO; uniform float uTime; ${p.vh || ''}\n`;
    const F = `\n#define SUN_U\nuniform vec3 uSun; varying highp vec3 vW; varying vec3 vO; uniform float uTime, uNight, uWet; uniform sampler2D uNoise; uniform vec3 uSunCol;\n`;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + V)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (p.vn || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;\n' + (p.v || ''))
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + (p.vc || ''))
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp_ = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_;
        #endif
        vW = (modelMatrix * wp_).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + F + (m.isMeshLambertMaterial ? '' : p.fh || ''))
      .replace('#include <lights_lambert_pars_fragment>', '#include <lights_lambert_pars_fragment>\n' + (p.fh || ''))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (p.color || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (p.rough || ''))
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + (p.metal || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (p.normal || ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (p.emis || ''))
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + (p.light || ''))
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + (p.alpha || ''));
  };
  return m;
}
/** 높이값 h의 화면 기울기로 표면을 울퉁불퉁하게 */
export const BUMP = /* glsl */ `
vec3 bump(vec3 n, float h, float k){
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 r = abs(det) * n - k * .06 * g; return dot(r, r) > 1e-20 ? normalize(r) : n; // 길이 0이면 깨진 값(NaN)이 나와 하얀 점이 되는 칩이 있음
}`;

/** 이어 붙는 잡음 무늬. R 잔결, G 뭉게뭉게, B 자갈, A 흰 점 */
export function makeNoise(size = 512) {
  const d = new Uint8Array(size * size * 4);
  const lat = (n, seed) => { let s = seed * 7919; return Float32Array.from({ length: n * n }, () => (s = (s * 16807) % 2147483647) / 2147483647); };
  const layer = (n, seed) => {
    const g = lat(n, seed);
    return (u, v) => {
      const x = u * n, y = v * n, i = x | 0, j = y | 0;
      let a = x - i, b = y - j;
      a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
      const q = (p, r) => g[(r % n) * n + (p % n)];
      return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
    };
  };
  const fine = [16, 32, 64, 128].map((n, i) => layer(n, 11 + i)), co = [4, 8, 16, 32, 64].map((n, i) => layer(n, 71 + i));
  const cn = 40, cx = lat(cn, 5), cy = lat(cn, 9), wh = lat(size, 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, o = (y * size + x) * 4;
    let r = 0, g = 0, a = 0.5;
    for (const f of fine) (r += a * f(u, v)), (a *= 0.62);
    a = 0.5;
    for (const f of co) (g += a * f(u, v)), (a *= 0.5);
    let m = 9;
    const X = u * cn, Y = v * cn, ci = X | 0, cj = Y | 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const q = ((cj + j + cn) % cn) * cn + ((ci + i + cn) % cn), e = Math.hypot(ci + i + cx[q] - X, cj + j + cy[q] - Y);
      if (e < m) m = e;
    }
    d[o] = Math.min(255, r * 226); d[o + 1] = Math.min(255, g * 262); d[o + 2] = Math.min(255, m * 255); d[o + 3] = wh[y * size + x] * 255;
  }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return (G.uNoise.value = t);
}
export const canvasTex = (w, h, draw, srgb = true) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** 계절과 시간. leaves 순서: 벚나무, 소나무, 단풍나무, 은행나무 */
export const SEASONS = {
  spring: { name: '봄 벚꽃', grassA: '#56692f', grassB: '#8a8c4e', field: '#8a8a4c', floor: '#4b5430', leaves: ['#f6dbe2', '#566a47', '#718a43', '#8a9a4c'], fall: '#ffdfe9' },
  summer: { name: '여름', grassA: '#425c2b', grassB: '#6b7c3c', field: '#5c7d38', floor: '#364727', leaves: ['#53713a', '#455c39', '#4a6a34', '#637f3e'], fall: null },
  autumn: { name: '가을 단풍', grassA: '#8a7a35', grassB: '#b39a4c', field: '#c9a13c', floor: '#7a5526', leaves: ['#8f5a3a', '#4a5f3c', '#8a5440', '#b8963f'], fall: '#e89a2c' },
};
export const TIMES = {
  day: { name: '맑은 낮', sun: [-0.55, 0.5, 0.5], sunCol: '#fff3e2', sunI: 3.9, zen: '#6a9fd6', hor: '#cfdee9', glow: '#ffeccb', glowK: 0.4, env: 0.7, fog: 0.00034, cloud: 0.55, exp: 0.92, sky: [0.44, 2.15], night: 0 },
  sunset: { name: '노을', sun: [-0.86, 0.17, -0.2], sunCol: '#ffc48c', sunI: 4.6, zen: '#4a6aa8', hor: '#e9bfa2', glow: '#ff8a3c', glowK: 0.62, env: 0.95, fog: 0.0003, cloud: 0.7, exp: 0.98, night: 0.25 },
  night: { name: '달밤', sun: [0.35, 0.42, -0.6], sunCol: '#b4c2e6', sunI: 1.1, zen: '#0b1120', hor: '#2b3347', glow: '#4a6096', glowK: 0.3, env: 1.5, fog: 0.00034, cloud: 0.4, exp: 1.25, night: 1 },
};
