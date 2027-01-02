// 실제 사진 재질(Poly Haven, CC0): 길·풀·바위·숲 바닥·보도·벽돌·회벽·흙과 하늘. 출처는 photo/CREDITS.md
import * as THREE from 'three';
import { G } from './gfx.js';

const NAMES = ['asphalt', 'grass', 'rock', 'forest', 'pave', 'brick', 'plaster', 'soil'];
const MEAN = [[0.244, 0.228, 0.216], [0.325, 0.24, 0.105], [0.236, 0.146, 0.082], [0.297, 0.253, 0.12], [0.22, 0.18, 0.136], [0.282, 0.139, 0.084], [0.277, 0.25, 0.201], [0.196, 0.12, 0.054]];
const bitmap = async (n, dir = '') => { const r = await fetch(new URL(`../photo/${dir}${n}.webp`, import.meta.url)); if (!r.ok) throw Error(n); return createImageBitmap(await r.blob()); };

/** 사진 무늬를 평균색으로 나눈 값. 고른 색(계절 등)에 곱해서 씀 */
export const PHOTO = /* glsl */ `
uniform highp sampler2DArray uPh;
const vec3 phM[8] = vec3[8](${MEAN.map((m) => `vec3(${m})`).join(', ')});
vec3 lin(vec3 c){ return c * c * (c * .3 + .7); } // sRGB→선형(근사). 그림을 sRGB로 올리면 축소본(밉맵)이 안 생겨 멀리서 점처럼 반짝임
// 한 화면 점에 사진 칸이 여러 개 들어가면(멀리) 평균색으로 눅임: 축소본을 못 만드는 기기에서도 반짝이지 않게
float phF(vec2 dx, vec2 dy){ return smoothstep(1.5, 6., max(length(dx), length(dy)) * 1024.); }
vec3 ph(vec2 p, int l){ return mix(lin(texture(uPh, vec3(p, float(l))).rgb) / phM[l], vec3(1.), phF(dFdx(p), dFdy(p))); }
// 갈림길 안에서 읽는 것: 무늬가 얼마나 빨리 변하는지(dx, dy)를 밖에서 미리 구해 넘김
vec3 phg(vec2 p, vec2 dx, vec2 dy, float s, int l){
  vec3 c = mix(lin(textureGrad(uPh, vec3(p / s, float(l)), dx / s, dy / s).rgb) / phM[l], vec3(1.), phF(dx / s, dy / s));
  float t = s * 4.3; mat2 m = mat2(.8, -.6, .6, .8); return c * mix(vec3(1.), lin(textureGrad(uPh, vec3(m * p / t + .37, float(l)), m * dx / t, m * dy / t).rgb) / phM[l], .55);
}
vec3 ph2(vec2 p, int l){ return ph(p, l) * mix(vec3(1.), ph(mat2(.8, -.6, .6, .8) * p * .23 + .37, l), .55); } // 크기가 다른 두 장을 겹쳐 되풀이를 감춤
`;
const WALLS = ['paint', 'granite', 'wood', 'steel', 'concrete', 'giwa'];
/** 벽 표면(tools/gp-walls.py): R 밝기(절반이 평균), G 빗물 얼룩, B·A 기울기 */
export const WALL = /* glsl */ `
uniform highp sampler2DArray uWl;
vec4 wl(vec2 p, vec2 dx, vec2 dy, float s, int l){ vec4 t = textureGrad(uWl, vec3(p.x / s, -p.y / s, float(l)), dx / s * vec2(1., -1.), dy / s * vec2(1., -1.)); return vec4(t.r * 2., t.g, t.ba * 2. - 1.); }
`;
const pack = (size, draw, L = 8) => {
  const px = new Uint8Array(size * size * 4 * L); for (let l = 0; l < L; l++) px.set(draw(l), l * size * size * 4);
  const t = new THREE.DataArrayTexture(px, size, size, L);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
};
G.uPh.value = pack(1, (l) => [...MEAN[l].map((v) => Math.round(v ** (1 / 2.2) * 255)), 255]);

G.uWl.value = pack(1, () => [127, 0, 128, 128], WALLS.length);

const skies = {};
/** 못 받으면 사진 없이 그대로 달림 */
export async function loadPhotos(renderer, small) {
  const size = small ? 512 : 1024, c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d', { willReadFrequently: true });
  const job = Promise.all(NAMES.map((n) => bitmap(n, small ? 's/' : ''))).then((L) => {
    const old = G.uPh.value;
    G.uPh.value = pack(size, (l) => { x.drawImage(L[l], 0, 0, size, size); L[l].close(); return x.getImageData(0, 0, size, size).data; });
    G.uPh.value.anisotropy = Math.min(small ? 2 : 4, renderer.capabilities.getMaxAnisotropy()); old.dispose();
  });
  const wall = Promise.all([...WALLS, 'leak'].map((n) => bitmap('w_' + n, small ? 's/' : ''))).then((L) => {
    const k = document.createElement('canvas'); k.width = size; k.height = size * 3; const y = k.getContext('2d', { willReadFrequently: true }), N = size * size, grab = (b, h) => { y.drawImage(b, 0, 0, size, h); b.close(); return y.getImageData(0, 0, size, h).data; };
    const leak = grab(L.pop(), size), old = G.uWl.value;
    G.uWl.value = pack(size, (l) => { const d = grab(L[l], size * 3), o = new Uint8Array(N * 4); for (let i = 0; i < N; i++) { const q = i * 4; o[q] = d[q]; o[q + 1] = leak[q]; o[q + 2] = d[q + N * 4]; o[q + 3] = d[q + N * 8]; } return o; }, WALLS.length);
    G.uWl.value.anisotropy = Math.min(small ? 2 : 4, renderer.capabilities.getMaxAnisotropy()); old.dispose();
  });
  const sky = Promise.all(['day', 'sunset'].map(async (n) => {
    const t = new THREE.Texture(await bitmap('sky_' + n)); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; skies[n] = t;
  }));
  for (const r of await Promise.allSettled([job, wall, sky])) if (r.status === 'rejected') console.warn('사진 재질을 받지 못했어요', r.reason);
}
/** 하늘 사진의 해를 게임의 해 방향에 맞춰 돌림 */
export function photoSky(time, wet) {
  const t = wet ? null : skies[time]; G.uSkyOn.value = t ? 1 : 0; if (!t) return;
  const s = G.uSun.value; G.uSkyT.value = t; G.uSkyU.value = { day: 0.603, sunset: 0.635 }[time] - Math.atan2(s.z, s.x) / (2 * Math.PI);
}
