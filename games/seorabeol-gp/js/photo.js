// 실제 사진 재질(Poly Haven, CC0): 길·풀·바위·숲 바닥·보도·벽돌·회벽·흙과 하늘. 출처는 photo/CREDITS.md
import * as THREE from 'three';
import { G } from './gfx.js';

const NAMES = ['asphalt', 'grass', 'rock', 'forest', 'pave', 'brick', 'plaster', 'soil'];
const MEAN = [[0.244, 0.228, 0.216], [0.325, 0.24, 0.105], [0.236, 0.146, 0.082], [0.297, 0.253, 0.12], [0.22, 0.18, 0.136], [0.282, 0.139, 0.084], [0.277, 0.25, 0.201], [0.196, 0.12, 0.054]];
const bitmap = async (n) => { const r = await fetch(new URL(`../photo/${n}.webp`, import.meta.url)); if (!r.ok) throw Error(n); return createImageBitmap(await r.blob()); };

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
const pack = (size, draw) => {
  const px = new Uint8Array(size * size * 4 * 8); for (let l = 0; l < 8; l++) px.set(draw(l), l * size * size * 4);
  const t = new THREE.DataArrayTexture(px, size, size, 8);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
};
G.uPh.value = pack(1, (l) => [...MEAN[l].map((v) => Math.round(v ** (1 / 2.2) * 255)), 255]);

const skies = {};
/** 못 받으면 사진 없이 그대로 달림 */
export async function loadPhotos(renderer, small) {
  const size = small ? 512 : 1024;
  // 그림을 캔버스에서 픽셀로 읽어 오지 않고 그래픽 칩에 바로 올림: 추적 방지 기능이 있는 브라우저(삼성 인터넷 등)는
  // 캔버스에서 읽는 픽셀에 무작위 잡티를 섞어서, 가까운 길이 하얗고 자글자글해졌음
  const job = Promise.all(NAMES.map(async (n) => { const r = await fetch(new URL(`../photo/${n}.webp`, import.meta.url)); if (!r.ok) throw Error(n);
    return createImageBitmap(await r.blob(), { resizeWidth: size, resizeHeight: size, resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'none' }); })).then((L) => {
    const old = G.uPh.value, t = pack(size, () => new Uint8Array(size * size * 4));
    t.anisotropy = Math.min(small ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
    renderer.initTexture(t);
    const gl = renderer.getContext(), wt = renderer.properties.get(t).__webglTexture;
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, wt);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    L.forEach((bm, l) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, bm); bm.close(); });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    G.uPh.value = t; old.dispose();
  });
  const sky = Promise.all(['day', 'sunset'].map(async (n) => {
    const t = new THREE.Texture(await bitmap('sky_' + n)); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; skies[n] = t;
  }));
  for (const r of await Promise.allSettled([job, sky])) if (r.status === 'rejected') console.warn('사진 재질을 받지 못했어요', r.reason);
}
/** 하늘 사진의 해를 게임의 해 방향에 맞춰 돌림 */
export function photoSky(time, wet) {
  const t = wet ? null : skies[time]; G.uSkyOn.value = t ? 1 : 0; if (!t) return;
  const s = G.uSun.value; G.uSkyT.value = t; G.uSkyU.value = { day: 0.603, sunset: 0.635 }[time] - Math.atan2(s.z, s.x) / (2 * Math.PI);
}
