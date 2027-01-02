// 길바닥 글씨와 화살표(로드뷰): 횡단보도 앞 방향 화살표, '천천히', 제한 속도, 방지턱 빗금
import * as THREE from 'three';
import { mat } from './gfx.js';
import { rng } from './course.js';

const F = '"IBM Plex Sans KR", "Malgun Gothic", sans-serif';
/** 1024×512, 칸 256×256: 직진 | 직진·우회전 | 좌회전 | 천천히 / 속도 30 | 50 | 마름모 | 어린이 보호 */
function sheet() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'); x.fillStyle = x.strokeStyle = '#fff'; x.lineCap = 'butt'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const poly = (o, P) => { x.beginPath(); P.forEach(([a, b], i) => (i ? x.lineTo(o + a, b) : x.moveTo(o + a, b))); x.fill(); };
  poly(0, [[112, 250], [144, 250], [140, 110], [176, 110], [128, 6], [80, 110], [116, 110]]);
  poly(256, [[90, 250], [118, 250], [114, 110], [142, 110], [102, 6], [62, 110], [92, 110]]); poly(256, [[116, 212], [176, 150], [176, 186], [232, 116], [176, 56], [176, 92], [112, 168]]);
  poly(512, [[150, 250], [118, 250], [114, 150], [84, 110], [84, 150], [24, 78], [84, 14], [84, 52], [146, 120]]);
  const big = (s, X, Y, w, h, px) => { x.save(); x.translate(X + 128, Y + 128); x.font = `700 ${px}px ${F}`; x.scale(w / x.measureText(s).width, h / (px * 0.86)); x.fillText(s, 0, 0); x.restore(); };
  big('천천히', 768, 0, 250, 236, 100);
  for (const [s, X] of [['30', 0], ['50', 256]]) { x.lineWidth = 16; x.beginPath(); x.ellipse(X + 128, 384, 92, 118, 0, 0, 7); x.stroke(); big(s, X, 256, 104, 150, 100); }
  x.lineWidth = 15; x.beginPath(); x.moveTo(640, 262); x.lineTo(694, 384); x.lineTo(640, 506); x.lineTo(586, 384); x.closePath(); x.stroke();
  x.save(); x.translate(0, 256); big('버스', 768, 0, 220, 230, 100); x.restore();
  x.globalCompositeOperation = 'destination-out'; const r = rng(77); for (let i = 0; i < 5200; i++) { x.globalAlpha = 0.25 + r() * 0.5; x.fillRect(r() * 1024, r() * 512, 1 + r() * 3, 1 + r() * 4); } // 닳은 자국
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}
let M = null;
export function buildPaint(scene, world) {
  const P = [], U = [], N = [], r = rng(414), { map } = world;
  for (const rd of world.roads) {
    const p = rd.path, n0 = rd.from, n1 = rd.to, used = [];
    /** 그림 한 칸을 길을 따라 붙임. dir 1: 코스 방향으로 달리는 차가 읽음 */
    const put = (cell, s, lat, w, len, dir) => {
      const seg = 4, u0 = (cell % 4) / 4 + 0.004, u1 = u0 + 0.242, v0 = cell > 3 ? 0.006 : 0.506, v1 = v0 + 0.488;
      const at = (f, e) => { const k = p.at(Math.max(n0, Math.min(n1 - 1, Math.round(n0 + (s + dir * f) / p.ds)))), l = lat + e; return [p.x[k] + p.nx[k] * l, p.y[k] + rd.lift + 0.05 * (1 - (l / 6.5) ** 2) + 0.014, p.z[k] + p.nz[k] * l]; };
      const k = p.at(n0 + Math.round(s / p.ds)), rt = -p.tz[k] * p.nx[k] + p.tx[k] * p.nz[k] > 0 ? dir : -dir; // 읽는 사람의 오른쪽
      for (let i = 0; i < seg; i++) { const a = i / seg, b = (i + 1) / seg, q = [at(a * len, (-rt * w) / 2), at(a * len, (rt * w) / 2), at(b * len, (rt * w) / 2), at(b * len, (-rt * w) / 2)], V = [[u0, v0 + (v1 - v0) * a], [u1, v0 + (v1 - v0) * a], [u1, v0 + (v1 - v0) * b], [u0, v0 + (v1 - v0) * b]]; for (const j of [0, 1, 2, 0, 2, 3]) { P.push(...q[j]); U.push(...V[j]); N.push(0, 1, 0); } }
    };
    const T = (n1 - n0) * p.ds, free = (s, q) => s > 30 && s < T - 30 && used.every((u) => Math.abs(u - s) > q);
    const lanes = (s, f) => { const i = p.at(n0 + Math.round(s / p.ds)); if (p.kind?.[i] === 2) return; const two = map.lanes ? map.lanes(p, i) > 1.5 : true, R = -p.tz[i] * p.nx[i] + p.tx[i] * p.nz[i] > 0 ? 1 : -1; for (const dir of [1, -1]) f(dir, R * dir, two); };
    for (const c of map.cross || []) {
      const q = world.near(c.x, c.z, {}); if (q.road !== rd || Math.abs(q.lat) > 16) continue; const s = (q.i - n0) * p.ds; if (!free(s, 26)) continue; used.push(s);
      lanes(s, (dir, R, two) => { const back = (d) => s - dir * d; if (two) { put(r() < 0.5 ? 2 : 0, back(17), R * 1.7, 1.5, 5, dir); put(1, back(17), R * 4.7, 1.5, 5, dir); put(6, back(44), R * 1.7, 1.3, 5, dir); put(6, back(44), R * 4.7, 1.3, 5, dir); } else { put(0, back(17), R * 1.8, 1.4, 5, dir); put(6, back(40), R * 1.8, 1.2, 5, dir); } if (r() < 0.55) put(3, back(62), R * (two ? 4.7 : 1.8), 2.4, 5, dir); });
    }
    for (let s = 140; s < T - 60; s += 260 + r() * 240) { if (!free(s, 70)) continue; const i = p.at(n0 + Math.round(s / p.ds)), town = map.urban ? map.urban(p.x[i], p.z[i]) > 0.3 : false; lanes(s, (dir, R, two) => { const cell = r() < 0.4 ? 3 : town ? 4 : 5; for (const l of two ? [1.7, 4.7] : [1.8]) put(cell, s, R * l, cell === 3 ? 2.4 : 2, 5, dir); }); }
  }
  if (!P.length) return;
  M ||= mat({ alphaMap: sheet(), color: '#c9c8c2', transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 }, { emis: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .78, .52) * uNight * .35;' });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  const m = new THREE.Mesh(g, M); m.receiveShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false; scene.add(m);
}
