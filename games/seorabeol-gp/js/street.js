// 로드뷰에서 본 길가 물건: 세워 둔 차, 배너·입간판, 화분, 쓰레기봉투, 변압기함, 소화전, 의자, 버스 정류장, 볼라드, 오토바이, 전봇대 띠
import * as THREE from 'three';
import { mat } from './gfx.js';
import { rng } from './course.js';
import { buildPaint } from './paint.js';
import { MODEL_IMS } from './city.js';
import { planLots, fillLots, houseYards } from './lots.js';
import { planTraffic, setTraffic, buildPosts } from './traffic.js';

const J = 'Jua, "Malgun Gothic", sans-serif', F = '"IBM Plex Sans KR", "Malgun Gothic", sans-serif';
const SH = 1536;
/** 글자 있는 면들(한 장): 배너 8, 입간판 4, 정류장 광고·노선도. 맨 오른쪽 아래는 흰 칸 */
function sheet() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = SH; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1024, SH); x.textAlign = 'center'; x.textBaseline = 'middle';
  const B = [['커피', '아메리카노', '#3a2a20', '#f6e6c8'], ['꿀빵', '원조 그 맛', '#f3c13a', '#5a2b0c'], ['OPEN', '어서 오세요', '#c8332b', '#ffffff'], ['세일', '최대 50%', '#f4f1ea', '#c8332b'], ['횟집', '자연산', '#1c5f9e', '#ffffff'], ['분양', '상담 환영', '#1f6b45', '#fff7d8'], ['김밥', '충무김밥', '#f4f1ea', '#20644a'], ['휴대폰', '개통 상담', '#e2599a', '#ffffff']];
  B.forEach(([a, b, bg, fg], i) => { const X = i * 128; x.fillStyle = bg; x.fillRect(X, 0, 128, 480); x.fillStyle = fg; const L = [...a], n = L.length, p = Math.min(92, 300 / n); x.font = `${p}px ${J}`; L.forEach((ch, k) => x.fillText(ch, X + 64, 60 + p * 0.55 + k * p * 1.08)); x.font = `600 21px ${F}`; x.fillText(b, X + 64, 400, 112); x.globalAlpha = 0.5; x.fillRect(X + 24, 424, 80, 4); x.fillRect(X + 34, 438, 60, 4); x.globalAlpha = 1; });
  [['오늘의 메뉴', '#23302a', '#f2ead0', ['된장찌개', '김치찌개', '제육볶음', '비빔밥']], ['주차 금지', '#f6c51d', '#1b1b1b', ['차고 앞', '24시간']], ['영업합니다', '#f5f3ec', '#1c4fa0', ['신장 개업', '감사합니다']], ['생수 · 음료', '#1c5f9e', '#ffffff', ['시원한 물', '아이스크림', '커피']]].forEach(([t, bg, fg, L], i) => { const X = i * 128; x.fillStyle = bg; x.fillRect(X, 490, 128, 200); x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 6; x.strokeRect(X + 3, 493, 122, 194); x.fillStyle = fg; x.font = `27px ${J}`; x.fillText(t, X + 64, 524, 112); x.font = `20px ${J}`; L.forEach((s, k) => x.fillText(s, X + 64, 564 + k * 30, 108)); });
  x.fillStyle = '#eef1f2'; x.fillRect(512, 490, 256, 200); x.fillStyle = '#1c4fa0'; x.fillRect(512, 490, 256, 40); x.fillStyle = '#fff'; x.font = `25px ${J}`; x.fillText('버스 정류장', 640, 512); for (let i = 0; i < 6; i++) { x.fillStyle = ['#2f8a4e', '#c8332b', '#1c4fa0'][i % 3]; x.fillRect(526, 544 + i * 23, 36, 15); x.fillStyle = '#8f979d'; x.fillRect(572, 549 + i * 23, 180 - (i % 3) * 30, 5); }
  const g = x.createLinearGradient(768, 490, 1024, 690); g.addColorStop(0, '#f2b75c'); g.addColorStop(1, '#d8573e'); x.fillStyle = g; x.fillRect(768, 490, 256, 200); x.fillStyle = '#fff'; x.font = `40px ${J}`; x.fillText('바다로 가자', 896, 560, 230); x.font = `600 20px ${F}`; x.fillText('주말 나들이', 896, 610);
  // 울타리 4가지(256×160): 초록 철망, 검은 쇠울타리, 벽돌담, 산울타리
  x.clearRect(0, 700, 1024, 160); const r = rng(31), ln = (a, b, d, e, w, k) => { x.strokeStyle = k; x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); };
  x.globalAlpha = 0.85; for (let i = 0; i <= 20; i++) ln(i * 12.8, 706, i * 12.8, 860, 1.5, '#4fb083'); x.globalAlpha = 1; for (let i = 0; i < 10; i++) ln(0, 708 + i * 16, 256, 708 + i * 16, i % 4 ? 1.4 : 4.5, '#48a87b'); for (const q of [4, 252]) ln(q, 700, q, 860, 8, '#3f9d70');
  for (let i = 0; i < 16; i++) ln(264 + i * 16, 708, 264 + i * 16, 860, 5, '#26292b'); for (const y of [716, 842]) ln(256, y, 512, y, 8, '#2b2e30'); ln(260, 700, 260, 860, 9, '#1d2022');
  x.fillStyle = '#8f8c84'; x.fillRect(512, 700, 256, 160); for (let j = 0; j < 8; j++) for (let i = -1; i < 7; i++) { const v = 128 + r() * 34; x.fillStyle = `rgb(${v + 4},${v},${v - 9})`; x.fillRect(Math.max(512, 513 + i * 42 + (j % 2) * 21), 709 + j * 19, 40, 17); } x.fillStyle = '#b3b0a8'; x.fillRect(512, 700, 256, 10); { const g2 = x.createLinearGradient(0, 700, 0, 860); g2.addColorStop(0, 'rgba(40,36,28,.3)'); g2.addColorStop(0.25, 'rgba(0,0,0,0)'); g2.addColorStop(0.7, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(30,32,18,.55)'); x.fillStyle = g2; x.fillRect(512, 700, 256, 160); }
  x.save(); x.beginPath(); x.rect(768, 700, 256, 160); x.clip(); x.fillStyle = '#1b2a14'; x.fillRect(768, 722, 256, 138); for (let i = 0; i < 2600; i++) { const a = r() * 6.28, X = 768 + r() * 256, Y = 712 + Math.pow(r(), 0.9) * 150, k = 1 - (Y - 712) / 240, v = (0.45 + r() * 0.6) * k; x.fillStyle = `rgb(${62 * v + 12},${98 * v + 14},${38 * v + 6})`; x.beginPath(); x.ellipse(X, Y, 6, 2.8, a, 0, 7); x.fill(); } x.restore();
  // 둥근 표지판(150 칸): 제한 속도 30·50, 주정차 금지, 볼록 거울, 파라솔 줄무늬
  x.clearRect(0, 866, 600, 158); const ring = (X, bg, rim) => { x.fillStyle = '#fff'; x.beginPath(); x.arc(X + 75, 945, 73, 0, 7); x.fill(); x.fillStyle = rim; x.beginPath(); x.arc(X + 75, 945, 69, 0, 7); x.fill(); x.fillStyle = bg; x.beginPath(); x.arc(X + 75, 945, 53, 0, 7); x.fill(); };
  ['30', '50'].forEach((s, i) => { ring(i * 150, '#fff', '#c8202a'); x.fillStyle = '#14171a'; x.font = `800 70px ${F}`; x.fillText(s, i * 150 + 75, 949); }); ring(300, '#1c4f9e', '#c8202a'); ln(338, 908, 412, 982, 15, '#c8202a'); ln(412, 908, 338, 982, 15, '#c8202a');
  ring(450, '#9fb4c2', '#d9731c'); { const q = x.createLinearGradient(0, 892, 0, 998); q.addColorStop(0, '#8fb3d8'); q.addColorStop(0.45, '#dfe8ec'); q.addColorStop(0.52, '#6f7c68'); q.addColorStop(0.7, '#6b6d6e'); q.addColorStop(1, '#4c4e50'); x.fillStyle = q; x.beginPath(); x.arc(525, 945, 56, 0, 7); x.fill(); }
  // 빈터 물건(1024 아래): 경주 기둥 간판 4, 가로 현수막 4, 주차장 표지, 가설 울타리, 컨테이너 골판, 비닐하우스
  [['경주빵찰보리빵', '#b9b7b0', '#1b1b1b'], ['한정식', '#17181a', '#d9b65a'], ['순두부쌈밥', '#6b2f25', '#fff3d6'], ['민물매운탕', '#23412f', '#fff3d6']].forEach(([s, bg, fg], i) => { const X = i * 96; x.fillStyle = bg; x.fillRect(X, 1028, 96, 508); for (let k = 0; k < 900; k++) { x.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},.07)`; x.fillRect(X + r() * 94, 1028 + r() * 500, 2, 2); } x.strokeStyle = fg; x.globalAlpha = 0.5; x.lineWidth = 3; x.strokeRect(X + 8, 1040, 80, 484); x.globalAlpha = 1; x.fillStyle = fg; const L = [...s], p = Math.min(74, 440 / L.length); x.font = `800 ${p}px ${F}`; L.forEach((ch, k) => x.fillText(ch, X + 48, 1284 + (k - (L.length - 1) / 2) * p * 1.06)); });
  [['임대 · 매매  땅 300평', '#f6f4ee', '#c8202a'], ['주민 여러분 새해 복 많이 받으세요', '#1c4fa0', '#ffffff'], ['이곳에 쓰레기를 버리지 마세요', '#f3c81e', '#1b1b1b'], ['주말 텃밭 분양합니다', '#2f7f46', '#ffffff']].forEach(([s, bg, fg], i) => { const Y = 1028 + i * 66; x.fillStyle = bg; x.fillRect(384, Y, 512, 64); x.fillStyle = fg; x.font = `34px ${J}`; x.fillText(s, 640, Y + 34, 490); });
  x.fillStyle = '#1c4fa0'; x.fillRect(896, 1028, 128, 128); x.fillStyle = '#fff'; x.font = `800 84px ${F}`; x.fillText('P', 960, 1080); x.font = `24px ${J}`; x.fillText('주차장', 960, 1136);
  for (let i = 0; i < 16; i++) { const X = 384 + i * 16; x.fillStyle = ['#d3d6d6', '#e4e6e5', '#eceeed', '#c3c7c8'][i % 4]; x.fillRect(X, 1296, 16, 240); } for (let k = 0; k < 60; k++) { const X = 384 + r() * 250; const g3 = x.createLinearGradient(0, 1296, 0, 1536); g3.addColorStop(0, 'rgba(90,70,50,.22)'); g3.addColorStop(r() * 0.6 + 0.3, 'rgba(90,70,50,0)'); x.fillStyle = g3; x.fillRect(X, 1296, 2 + r() * 4, 240); }
  for (let i = 0; i < 32; i++) { x.fillStyle = ['#ffffff', '#c9c9c9', '#8f8f8f', '#dedede'][i % 4]; x.fillRect(640 + i * 8, 1296, 8, 240); } for (let k = 0; k < 90; k++) { x.fillStyle = 'rgba(120,66,30,.28)'; const X = 640 + r() * 250; x.fillRect(X, 1296 + (r() < 0.6 ? 0 : r() * 200), 2 + r() * 5, 10 + r() * 60); } x.fillStyle = 'rgba(90,90,90,.6)'; x.fillRect(640, 1296, 256, 8); x.fillRect(640, 1526, 256, 10);
  x.fillStyle = '#dfe5e4'; x.fillRect(896, 1160, 128, 376); for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(120,135,135,.55)'; x.fillRect(896 + i * 16, 1160, 3, 376); } for (let k = 0; k < 500; k++) { x.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.16)' : 'rgba(90,110,90,.12)'; x.fillRect(896 + r() * 124, 1160 + r() * 360, 3 + r() * 9, 8 + r() * 30); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export const uvOf = (x, y, w, h) => [(x + 1) / 1024, 1 - (y + h - 1) / SH, (x + w - 1) / 1024, 1 - (y + 1) / SH], WH = uvOf(1000, 1000, 6, 6);

/** 한 덩어리로 합치는 그릇: 상자·기둥·글자판을 자리(at)에 맞춰 넣음 */
class Bag {
  constructor() { this.P = []; this.N = []; this.C = []; this.U = []; }
  at(x, y, z, a) { this.o = [x, y, z]; this.c = Math.cos(a); this.s = Math.sin(a); return this; }
  quad(p, n, col, uv = WH) { const w = (v, k) => [v[0] * this.c + v[2] * this.s + this.o[0] * k, v[1] + this.o[1] * k, -v[0] * this.s + v[2] * this.c + this.o[2] * k], U = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]], m = w(n, 0); for (const i of [0, 1, 2, 0, 2, 3]) { this.P.push(...w(p[i], 1)); this.N.push(...m); this.C.push(...col); this.U.push(...U[i]); } }
  face(w, h, x, y, z, uv) { this.quad([[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]], [0, 0, 1], [1, 1, 1], uv); }
  /** 밑 가운데가 (x,y,z)인 상자. front: 앞뒤 면에 붙일 그림 자리 */
  box(w, h, d, x, y, z, col, front) {
    const a = x - w / 2, b = x + w / 2, e = y + h, f = z + d / 2, g = z - d / 2, W = front ? [1, 1, 1] : col;
    this.quad([[a, y, f], [b, y, f], [b, e, f], [a, e, f]], [0, 0, 1], W, front); this.quad([[b, y, g], [a, y, g], [a, e, g], [b, e, g]], [0, 0, -1], W, front);
    this.quad([[b, y, f], [b, y, g], [b, e, g], [b, e, f]], [1, 0, 0], col); this.quad([[a, y, g], [a, y, f], [a, e, f], [a, e, g]], [-1, 0, 0], col); this.quad([[a, e, f], [b, e, f], [b, e, g], [a, e, g]], [0, 1, 0], col);
  }
  cyl(r0, r1, h, x, y, z, col, n = 8, cap = true) { for (let i = 0; i < n; i++) { const t = (i / n) * 6.28319, q = ((i + 1) / n) * 6.28319, A = [Math.sin(t), Math.cos(t)], B = [Math.sin(q), Math.cos(q)], m = [Math.sin((t + q) / 2), 0, Math.cos((t + q) / 2)], k = 0.9 + 0.1 * (i % 2), c = col.map((v) => v * k); this.quad([[x + A[0] * r0, y, z + A[1] * r0], [x + B[0] * r0, y, z + B[1] * r0], [x + B[0] * r1, y + h, z + B[1] * r1], [x + A[0] * r1, y + h, z + A[1] * r1]], m, c); if (cap && i < n / 2) { const p = (j) => { const a = (j / n) * 6.28319; return [x + Math.sin(a) * r1, y + h, z + Math.cos(a) * r1]; }; this.quad([p(0), p(i), p(i + 1), p(i + 1)], [0, 1, 0], col); } } }
}
// 물건 하나씩. +z가 길 쪽
const gray = [0.45, 0.46, 0.47], dark = [0.07, 0.075, 0.08], steel = [0.6, 0.62, 0.63];
const IT = {
  banner(b, r) { const i = Math.floor(r() * 8); b.box(0.5, 0.16, 0.5, 0, 0, 0, dark); b.cyl(0.02, 0.02, 2.5, -0.3, 0.1, 0, steel, 5, false); b.box(0.58, 2.1, 0.02, 0.01, 0.42, 0, [0.9, 0.9, 0.9], uvOf(i * 128, 0, 128, 480)); },
  aframe(b, r) { const i = Math.floor(r() * 4); b.box(0.62, 0.95, 0.06, 0, 0.08, 0.1, dark, uvOf(i * 128, 490, 128, 200)); b.box(0.58, 0.9, 0.04, 0, 0.02, -0.22, gray); },
  planter(b, r) { const L = 1.1 + r() * 0.6; b.box(L, 0.42, 0.42, 0, 0, 0, r() < 0.5 ? [0.42, 0.28, 0.18] : [0.55, 0.53, 0.5]); for (let i = 0; i < 9; i++) { const q = 0.16 + r() * 0.16, g = 0.1 + r() * 0.12; b.cyl(q, q * 0.3, 0.16 + r() * 0.3, (i / 8 - 0.5) * (L - 0.3), 0.38, (r() - 0.5) * 0.16, [g * 0.55, g * 1.35, g * 0.4], 6); if (r() < 0.55) b.box(0.09, 0.07, 0.09, (i / 8 - 0.5) * (L - 0.3), 0.62 + r() * 0.1, (r() - 0.5) * 0.25, [[0.75, 0.12, 0.2], [0.85, 0.65, 0.1], [0.8, 0.4, 0.65], [0.9, 0.9, 0.9]][Math.floor(r() * 4)]); } },
  pot(b, r) { for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.55, q = 0.14 + r() * 0.07; b.cyl(q * 0.75, q, 0.32, x, 0, 0, [0.45, 0.2, 0.12], 8); for (let k = 0; k < 3; k++) b.cyl(q * (1.5 - k * 0.35), q * 0.5, 0.26, x + (r() - 0.5) * 0.08, 0.3 + k * 0.2, 0, [0.06 + r() * 0.05, 0.19 + r() * 0.08, 0.05], 7); } },
  trash(b, r) { const n = 3 + Math.floor(r() * 4); for (let i = 0; i < n; i++) { const c = r() < 0.65 ? [0.75, 0.76, 0.74] : r() < 0.5 ? [0.85, 0.72, 0.25] : [0.06, 0.06, 0.07], q = 0.2 + r() * 0.1, x = (r() - 0.5) * 1, z = (r() - 0.5) * 0.45; b.cyl(q * 0.85, q, q, x, 0, z, c, 7, false); b.cyl(q, q * 0.25, q * 0.75, x, q, z, c, 7); } b.box(0.5, 0.32, 0.36, 0.65, 0, 0.1, [0.5, 0.36, 0.22]); },
  cabinet(b) { b.box(1.35, 0.15, 0.85, 0, 0, 0, [0.5, 0.49, 0.47]); b.box(1.2, 1.25, 0.7, 0, 0.15, 0, [0.35, 0.42, 0.36]); b.box(0.02, 1.1, 0.02, 0, 0.22, 0.355, dark); b.box(0.24, 0.2, 0.01, -0.3, 0.95, 0.356, [0.85, 0.7, 0.1]); for (let i = 0; i < 5; i++) b.box(0.4, 0.03, 0.012, 0.3, 0.35 + i * 0.07, 0.355, [0.2, 0.25, 0.21]); },
  hydrant(b) { const c = [0.62, 0.05, 0.04]; b.cyl(0.13, 0.13, 0.08, 0, 0, 0, c); b.cyl(0.09, 0.09, 0.55, 0, 0.08, 0, c); b.cyl(0.13, 0.04, 0.16, 0, 0.6, 0, c); b.box(0.34, 0.1, 0.1, 0, 0.42, 0, [0.7, 0.6, 0.12]); },
  bench(b) { for (let i = 0; i < 4; i++) b.box(1.7, 0.05, 0.09, 0, 0.42, -0.17 + i * 0.115, [0.42, 0.25, 0.14]); for (let i = 0; i < 2; i++) b.box(1.7, 0.1, 0.04, 0, 0.6 + i * 0.15, -0.26, [0.42, 0.25, 0.14]); for (const x of [-0.7, 0.7]) { b.box(0.06, 0.42, 0.42, x, 0, 0, dark); b.box(0.06, 0.85, 0.05, x, 0, -0.29, dark); } },
  bin(b) { b.box(0.42, 0.95, 0.42, 0, 0, 0, [0.3, 0.33, 0.35]); b.box(0.3, 0.16, 0.43, 0, 0.7, 0, dark); b.box(0.48, 0.06, 0.48, 0, 0.95, 0, [0.16, 0.18, 0.2]); },
  cone(b) { b.box(0.38, 0.04, 0.38, 0, 0, 0, [0.75, 0.2, 0.05]); b.cyl(0.14, 0.03, 0.66, 0, 0.04, 0, [0.8, 0.2, 0.05], 8); b.cyl(0.112, 0.082, 0.16, 0, 0.27, 0, [0.9, 0.9, 0.88], 8, false); },
  sign(b, r) { const i = r() < 0.4 ? 0 : r() < 0.6 ? 1 : 2; b.cyl(0.035, 0.035, 2.9, 0, 0, 0, steel, 6, false); b.face(0.72, 0.72, 0, 2.2, 0.05, uvOf(i * 150, 870, 150, 150)); },
  mirror(b) { b.cyl(0.05, 0.05, 2.6, 0, 0, 0, [0.8, 0.3, 0.04], 7, false); b.face(1, 1, 0, 2, 0.1, uvOf(450, 870, 150, 150)); b.box(0.3, 0.12, 0.1, 0, 2.4, 0, [0.8, 0.3, 0.04]); },
  parasol(b, r) { const C = [[0.85, 0.1, 0.12], [0.95, 0.75, 0.08], [0.1, 0.35, 0.7], [0.1, 0.5, 0.3], [0.92, 0.9, 0.86]], o = Math.floor(r() * 5), R = 1.35; b.cyl(0.03, 0.03, 2.3, 0, 0, 0, steel, 6, false); for (let i = 0; i < 8; i++) { const t = (i / 8) * 6.28319, q = ((i + 1) / 8) * 6.28319, m = (t + q) / 2, c = C[(o + (i % 4)) % 5], A = [Math.sin(t) * R, 1.95, Math.cos(t) * R], B = [Math.sin(q) * R, 1.95, Math.cos(q) * R]; b.quad([A, B, [0, 2.5, 0], [0, 2.5, 0]], [Math.sin(m) * 0.4, 0.9, Math.cos(m) * 0.4], c); b.quad([[A[0], 1.78, A[2]], [B[0], 1.78, B[2]], B, A], [Math.sin(m), 0, Math.cos(m)], c); }
    b.box(1.9, 0.06, 0.8, 0, 0.62, 0, [0.35, 0.5, 0.62]); for (const q of [-0.85, 0.85]) b.box(0.05, 0.62, 0.6, q, 0, 0, gray); for (let i = 0; i < 5; i++) b.box(0.32, 0.14, 0.52, -0.74 + i * 0.37, 0.68, 0, [[0.82, 0.83, 0.8], [0.75, 0.25, 0.12], [0.85, 0.62, 0.2], [0.3, 0.42, 0.2], [0.55, 0.4, 0.28]][Math.floor(r() * 5)]); },
  bay(b) { const w = [0.72, 0.72, 0.7]; for (const q of [-1.22, 1.12]) b.box(0.1, 0.015, 4.9, q, 0, 0, w); b.box(2.44, 0.015, 0.1, 0, 0, -2.45, w); }, // 주차 칸 흰 선
  container(b, r) { const c = [[0.62, 0.66, 0.68], [0.16, 0.28, 0.42], [0.5, 0.2, 0.12], [0.75, 0.75, 0.72], [0.2, 0.36, 0.28]][Math.floor(r() * 5)], w = 6, h = 2.5, d = 2.4, U = uvOf(640, 1296, 256, 240); for (const q of [-1, 1]) { b.quad(q > 0 ? [[-w / 2, 0.15, d / 2], [w / 2, 0.15, d / 2], [w / 2, h, d / 2], [-w / 2, h, d / 2]] : [[w / 2, 0.15, -d / 2], [-w / 2, 0.15, -d / 2], [-w / 2, h, -d / 2], [w / 2, h, -d / 2]], [0, 0, q], c, U); b.quad([[q * w / 2, 0.15, -d / 2], [q * w / 2, 0.15, d / 2], [q * w / 2, h, d / 2], [q * w / 2, h, -d / 2]], [q, 0, 0], c, uvOf(640, 1296, 100, 240)); } b.quad([[-w / 2, h, d / 2], [w / 2, h, d / 2], [w / 2, h, -d / 2], [-w / 2, h, -d / 2]], [0, 1, 0], c.map((v) => v * 0.85)); if (r() < 0.6) { b.box(0.85, 1.9, 0.04, -1.6, 0.2, d / 2, [0.42, 0.44, 0.45]); b.box(1.2, 0.8, 0.04, 1, 1, d / 2, [0.12, 0.17, 0.2]); b.box(1.3, 0.06, 0.06, 1, 0.94, d / 2, [0.8, 0.8, 0.78]); } for (const q of [-2.6, 2.6]) b.box(0.4, 0.15, 2.2, q, 0, 0, [0.4, 0.39, 0.37]); },
  house3(b) { b.box(4.2, 2.3, 2.8, 0, 0.12, 0, [0.8, 0.8, 0.76]); b.box(4.6, 0.12, 3.2, 0, 2.42, 0, [0.16, 0.3, 0.45]); b.box(0.85, 1.9, 0.04, -1.1, 0.14, 1.41, [0.35, 0.37, 0.38]); b.box(1.3, 0.8, 0.04, 0.8, 1, 1.41, [0.12, 0.17, 0.2]); },
  greenhouse(b, r, L = 12) { const R = 2.7, n = 8, U = uvOf(896, 1160, 128, 376), P = (t) => [Math.cos(t) * R, Math.sin(t) * 2.5 + 0.25]; for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI, q = ((i + 1) / n) * Math.PI, A = P(t), B = P(q), m = (t + q) / 2, N = [Math.cos(m), Math.sin(m), 0]; for (let k = 0; k < 2; k++) { const z = -k * L / 2, e = z - L / 2; b.quad([[A[0], A[1], z], [A[0], A[1], e], [B[0], B[1], e], [B[0], B[1], z]], N, [0.92, 0.95, 0.95], U); } b.quad([[A[0], A[1], 0], [B[0], B[1], 0], [0, 0.25, 0], [0, 0.25, 0]], [0, 0, 1], [0.66, 0.7, 0.69]); } for (const q of [-1, 1]) b.quad([[q * R, 0, 0], [q * R, 0, -L], [q * R, 0.28, -L], [q * R, 0.28, 0]], [q, 0, 0], [0.2, 0.3, 0.2]); b.box(1.5, 1.9, 0.05, 0, 0, 0.02, [0.55, 0.6, 0.6]); b.box(0.06, 1.9, 0.07, 0, 0, 0.03, steel); },
  totem(b, r) { const i = Math.floor(r() * 4), U = uvOf(i * 96, 1028, 96, 508), c = [[0.5, 0.49, 0.46], [0.03, 0.03, 0.035], [0.25, 0.1, 0.08], [0.05, 0.13, 0.08]][i]; b.box(1.9, 0.5, 1.3, 0, 0, 0, [0.5, 0.49, 0.46]); b.box(1.15, 6, 0.6, 0, 0.5, 0, c, U); for (const q of [-1, 1]) b.quad([[q * 0.58, 0.5, q * 0.3], [q * 0.58, 0.5, -q * 0.3], [q * 0.58, 6.5, -q * 0.3], [q * 0.58, 6.5, q * 0.3]], [q, 0, 0], [0.9, 0.9, 0.9], U); b.box(1.4, 0.16, 0.85, 0, 6.5, 0, [0.12, 0.125, 0.13]); },
  psign(b) { b.cyl(0.045, 0.045, 2.5, 0, 0, 0, steel, 6, false); b.box(0.8, 0.8, 0.05, 0, 2.1, 0, steel, uvOf(896, 1028, 128, 128)); },
  hang(b, r, L = 5) { for (const q of [-1, 1]) b.cyl(0.035, 0.03, 2.3, q * L / 2, 0, 0, [0.5, 0.42, 0.3], 5, false); const i = Math.floor(r() * 4); b.box(L - 0.1, 0.72, 0.015, 0, 1.3, 0, [0.9, 0.9, 0.9], uvOf(384, 1028 + i * 66, 512, 64)); },
  jars(b, r) { b.box(2.2, 0.2, 1.3, 0, 0, 0, [0.48, 0.46, 0.43]); for (let i = 0; i < 7; i++) { const q = 0.16 + r() * 0.14, x = -0.85 + (i % 4) * 0.56, z = i > 3 ? 0.3 : -0.28, c = [0.16 + r() * 0.05, 0.085, 0.045]; b.cyl(q * 0.7, q, q * 1.1, x, 0.2, z, c, 8, false); b.cyl(q, q * 0.72, q * 0.9, x, 0.2 + q * 1.1, z, c, 8, false); b.cyl(q * 0.86, q * 0.5, 0.07, x, 0.2 + q * 2, z, c.map((v) => v * 1.3), 8); } },
  tank(b) { b.cyl(0.62, 0.66, 1.05, 0, 0.2, 0, [0.05, 0.22, 0.5], 10, false); b.cyl(0.66, 0.25, 0.3, 0, 1.25, 0, [0.06, 0.25, 0.55], 10); b.box(1.5, 0.2, 1.5, 0, 0, 0, [0.5, 0.49, 0.46]); },
  laundry(b, r) { for (const q of [-1.1, 1.1]) b.box(0.04, 1.5, 0.5, q, 0, 0, steel); for (const q of [-0.2, 0.2]) b.box(2.2, 0.02, 0.02, 0, 1.45, q, steel); for (let i = 0; i < 4; i++) b.box(0.42, 0.5 + r() * 0.3, 0.02, -0.8 + i * 0.52, 0.72, i % 2 ? 0.2 : -0.2, [[0.85, 0.84, 0.8], [0.25, 0.35, 0.55], [0.7, 0.3, 0.3], [0.75, 0.7, 0.5]][Math.floor(r() * 4)]); },
  pallets(b, r) { const n = 3 + Math.floor(r() * 5); for (let i = 0; i < n; i++) { const c = r() < 0.5 ? [0.45, 0.33, 0.2] : [0.38, 0.3, 0.2]; b.box(1.15, 0.04, 1.05, (r() - 0.5) * 0.1, i * 0.15 + 0.1, 0, c); for (const q of [-0.5, 0, 0.5]) b.box(0.1, 0.1, 1, q, i * 0.15, 0, c); } },
  pipes(b, r) { const c = r() < 0.5 ? [0.3, 0.3, 0.31] : [0.55, 0.52, 0.47]; for (const [x, y] of [[-0.5, 0], [0, 0], [0.5, 0], [-0.25, 0.42], [0.25, 0.42]]) { for (let i = 0; i < 7; i++) { const t = (i / 7) * 6.283, q = ((i + 1) / 7) * 6.283, R = 0.24, A = [x + Math.cos(t) * R, y + 0.24 + Math.sin(t) * R], B = [x + Math.cos(q) * R, y + 0.24 + Math.sin(q) * R]; b.quad([[A[0], A[1], 1.6], [A[0], A[1], -1.6], [B[0], B[1], -1.6], [B[0], B[1], 1.6]], [Math.cos((t + q) / 2), Math.sin((t + q) / 2), 0], c); } b.box(0.3, 0.3, 0.01, x, y + 0.09, 1.57, dark); } },
  tires(b, r) { for (let k = 0; k < 3; k++) for (let i = 0; i < 2 + r() * 3; i++) b.cyl(0.32, 0.32, 0.2, (k - 1) * 0.68, i * 0.21, (k % 2) * 0.2, [0.05, 0.05, 0.055], 9); },
  heap(b, r) { const c = r() < 0.5 ? [0.33, 0.26, 0.17] : [0.45, 0.43, 0.4]; b.cyl(1.7, 0.5, 0.95, 0, 0, 0, c, 9); b.cyl(1.1, 0.3, 0.6, 1.3, 0, 0.3, c.map((v) => v * 0.9), 8); },
  shrub(b, r) { const R = 0.5 + r() * 0.35, U = uvOf(780, 740, 120, 80), c = [0.75 + r() * 0.35, 0.8 + r() * 0.3, 0.7]; for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) { const A = (i / 8) * 6.28319, B = ((i + 1) / 8) * 6.28319, e = -0.35 + j * 0.48, f = Math.min(1.57, e + 0.48), P = (a, t) => [Math.sin(a) * Math.cos(t) * R, R * 0.38 + Math.sin(t) * R * 0.85, Math.cos(a) * Math.cos(t) * R], m = (A + B) / 2, t = (e + f) / 2, k = 0.6 + j * 0.16; b.quad([P(A, e), P(B, e), P(B, f), P(A, f)], [Math.sin(m) * Math.cos(t), Math.sin(t), Math.cos(m) * Math.cos(t)], c.map((v) => v * k), U); } },
  arbor(b) { const w = [0.3, 0.17, 0.09]; for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) b.cyl(0.1, 0.1, 2.4, x, 0, z, w, 7, false); b.box(3.3, 0.14, 3.3, 0, 0.42, 0, [0.42, 0.27, 0.15]); b.box(3.5, 0.16, 3.5, 0, 2.35, 0, w); const R = 2.5; for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.7854, q = a + 1.5708, m = a + 0.7854; b.quad([[Math.sin(a) * R * 1.3, 2.45, Math.cos(a) * R * 1.3], [Math.sin(q) * R * 1.3, 2.45, Math.cos(q) * R * 1.3], [0, 3.9, 0], [0, 3.9, 0]], [Math.sin(m) * 0.5, 0.8, Math.cos(m) * 0.5], [0.13, 0.135, 0.14]); } },
  stone(b, r) { for (let i = 0; i < 3; i++) b.cyl(0.35 + r() * 0.3, 0.16 + r() * 0.1, 0.35 + r() * 0.4, (i - 1) * 0.7, 0, (r() - 0.5) * 0.5, [0.42, 0.41, 0.38], 6); },
  stopper(b) { b.box(1.7, 0.12, 0.16, 0, 0, 0, [0.5, 0.49, 0.46]); for (const q of [-0.55, 0.55]) b.box(0.3, 0.125, 0.165, q, 0, 0, [0.8, 0.6, 0.06]); },
  bollard(b) { b.cyl(0.06, 0.06, 0.85, 0, 0, 0, [0.12, 0.13, 0.14], 8); b.cyl(0.064, 0.064, 0.09, 0, 0.62, 0, [0.85, 0.68, 0.08], 8, false); },
  crates(b, r) { for (let i = 0; i < 5; i++) { const c = [[0.08, 0.25, 0.5], [0.55, 0.1, 0.06], [0.7, 0.55, 0.08], [0.1, 0.35, 0.18]][Math.floor(r() * 4)], x = (i % 2) * 0.55 - 0.27, y = Math.floor(i / 2) * 0.3; b.box(0.5, 0.28, 0.36, x, y, 0, c); b.box(0.42, 0.03, 0.37, x, y + 0.1, 0, c.map((v) => v * 0.5)); } },
  freezer(b) { b.box(1.3, 0.85, 0.68, 0, 0.06, 0, [0.82, 0.84, 0.86]); b.box(1.24, 0.34, 0.01, 0, 0.34, 0.345, [0.12, 0.35, 0.7]); b.box(1.2, 0.03, 0.6, 0, 0.91, 0, [0.25, 0.32, 0.36]); },
  scooter(b, r) { const c = [[0.5, 0.06, 0.05], [0.08, 0.16, 0.4], [0.8, 0.8, 0.78], [0.05, 0.05, 0.06]][Math.floor(r() * 4)], w = (z) => { for (let i = 0; i < 12; i++) { const t = (i / 12) * 6.283, q = ((i + 1) / 12) * 6.283, R = 0.24, y0 = 0.25; b.quad([[-0.045, y0 + Math.cos(t) * R, z + Math.sin(t) * R], [0.045, y0 + Math.cos(t) * R, z + Math.sin(t) * R], [0.045, y0 + Math.cos(q) * R, z + Math.sin(q) * R], [-0.045, y0 + Math.cos(q) * R, z + Math.sin(q) * R]], [0, Math.cos(t), Math.sin(t)], dark); for (const s of [-1, 1]) b.quad([[s * 0.045, y0, z], [s * 0.045, y0 + Math.cos(t) * R, z + Math.sin(t) * R], [s * 0.045, y0 + Math.cos(q) * R, z + Math.sin(q) * R], [s * 0.045, y0, z]], [s, 0, 0], i % 3 ? dark : gray); } }; w(-0.62); w(0.62); b.box(0.3, 0.3, 0.72, 0, 0.38, -0.42, c); b.box(0.26, 0.1, 0.66, 0, 0.68, -0.32, dark); b.box(0.28, 0.07, 0.5, 0, 0.27, 0.14, dark); b.box(0.36, 0.62, 0.1, 0, 0.33, 0.44, c); b.box(0.62, 0.05, 0.05, 0, 0.98, 0.42, dark); b.box(0.2, 0.14, 0.12, 0, 0.87, 0.47, c); b.box(0.13, 0.09, 0.01, 0, 0.9, 0.536, [0.9, 0.9, 0.85]); if (r() < 0.6) b.box(0.42, 0.4, 0.4, 0, 0.78, -0.72, [0.1, 0.35, 0.3]); },
  stop(b) { const f = [0.2, 0.22, 0.24]; for (const x of [-1.9, 0, 1.9]) b.box(0.09, 2.5, 0.09, x, 0, -0.65, f); for (const x of [-1.9, 1.9]) b.box(0.09, 2.5, 0.09, x, 0, 0.5, f); b.box(4.2, 0.12, 1.6, 0, 2.5, -0.05, f); b.box(3.7, 1.6, 0.03, 0, 0.5, -0.65, [0.34, 0.42, 0.44]); b.box(1.1, 1.75, 0.09, -1.25, 0.4, -0.58, f, uvOf(512, 490, 256, 200)); b.box(0.06, 1.8, 1, 1.9, 0.4, -0.08, f); b.quad([[1.86, 0.45, -0.5], [1.86, 0.45, 0.4], [1.86, 2.1, 0.4], [1.86, 2.1, -0.5]], [-1, 0, 0], [1, 1, 1], uvOf(768, 490, 256, 200)); b.box(2.1, 0.07, 0.4, 0.55, 0.44, -0.38, [0.45, 0.28, 0.16]); for (const x of [-0.3, 1.4]) b.box(0.07, 0.44, 0.3, x, 0, -0.38, f); b.cyl(0.045, 0.045, 2.9, 2.75, 0, 0.55, steel, 8); b.box(0.55, 0.6, 0.05, 2.75, 2.3, 0.55, [0.1, 0.3, 0.62], uvOf(512, 490, 256, 200)); },
};
// 가게 앞에 놓이는 것과 그냥 길가에 놓이는 것 (되풀이할수록 자주 나옴)
const SHOPF = ['parasol', 'banner', 'banner', 'aframe', 'aframe', 'planter', 'pot', 'crates', 'freezer', 'bench', 'trash'], PLAIN = ['sign', 'mirror', 'trash', 'trash', 'cabinet', 'hydrant', 'planter', 'bench', 'bin', 'cone', 'pot'];
const PAINT = ['#e9eaea', '#e9eaea', '#f4f4f2', '#16181a', '#16181a', '#4b4f54', '#8d9296', '#8d9296', '#1f2f4c', '#6c1f1c', '#3d4a43', '#b9a98c'];

export async function buildStreet(scene, world, poles = []) {
  const { map } = world, r = rng(606), cells = new Map(), cars = [], tmp = {}, used = [];
  const GR = new Map(), key = (x, z) => Math.floor(x / 40) * 8192 + Math.floor(z / 40); for (const h of map.houses) if (world.roadDist(h.x, h.z) < h.r + 40) { const R = Math.ceil((h.r + 8) / 40); for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const k = key(h.x + i * 40, h.z + j * 40); (GR.get(k) || GR.set(k, []).get(k)).push(h); } }
  /** 가까운 건물 벽까지 거리(안이면 음수)와 그 건물 */
  const wall = (x, z) => { let m = 30, H = null; for (const h of GR.get(key(x, z)) || []) { let d = 1e9, ins = false; const g = h.p; for (let i = 0, j = g.length - 1; i < g.length; j = i++) { const [ax, az] = g[i], [bx, bz] = g[j], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) ins = !ins; } if (ins) d = -d; if (d < m) (m = d), (H = h); } return [m, H]; };
  const street = (x, z) => (map.street ? map.street(x, z) : 99), town = (x, z) => (map.urban ? map.urban(x, z) : 0), wet = (x, z) => map.shore && map.shore(x, z) < 2;
  const clear = (x, z, q) => used.every((u) => Math.hypot(u[0] - x, u[1] - z) > q + u[2]), put = (x, z, q) => used.push([x, z, q]), gy = (x, z) => world.ground(x, z, world.near(x, z, tmp));
  const bag = (x, z) => { const k = Math.floor(x / 240) + ',' + Math.floor(z / 240); return cells.get(k) || cells.set(k, new Bag()).get(k); };
  const add = (n, x, z, a, y = gy(x, z), arg) => { IT[n](bag(x, z).at(x, y + 0.02, z, a), r, arg); };
  const X = { scene, world, map, r, wall, street, town, wet, gy, bag, add, put, clear, cars, SMALL };
  for (const q of poles) { const b = bag(q.x, q.z).at(q.x, q.y, q.z, q.a); for (let i = 0; i < 6; i++) b.cyl(0.215, 0.212, 0.2, 0, 0.55 + i * 0.2, 0, i % 2 ? [0.06, 0.06, 0.06] : [0.85, 0.62, 0.04], 8, false); if (r() < 0.5) b.box(0.4, 0.6, 0.24, 0, 3.1, 0.3, [0.6, 0.6, 0.58]); if (r() < 0.45) b.box(0.42, 0.3, 0.02, 0, 2.1, 0.22, [0.8, 0.8, 0.75], uvOf(256, 490, 128, 200)); put(q.x, q.z, 0.7); }
  planLots(X); fillLots(X);
  for (const rd of world.roads) {
    const p = rd.path, T = (rd.to - rd.from) * p.ds;
    for (const sg of [-1, 1]) {
      let bus = 90 + r() * 200;
      for (let s = 12; s < T - 12; s += 3.2 + r() * 3.6) {
        const i = p.at(Math.round(rd.from + s / p.ds)), at = (l, f = 0) => [p.x[i] + p.nx[i] * sg * l + p.tx[i] * f, p.z[i] + p.nz[i] * sg * l + p.tz[i] * f]; if (p.kind?.[i]) continue;
        const [x, z] = at(9), u = town(x, z), a = Math.atan2(-p.nx[i] * sg, -p.nz[i] * sg); if (wet(...at(11)) || street(x, z) < 2.2 || world.lotAt(...at(12.6))) continue;
        const [d, h] = wall(...at(10.4)), shop = h && d < 4 && h.kind === 2; if (u < 0.3 && !(h && d < 9)) continue; // 시골길은 집 앞에만
        if (s > bus && wall(...at(9.2))[0] > 1.6 && street(...at(9, 4)) > 3 && street(...at(9, -4)) > 3 && clear(x, z, 3.2)) { add('stop', ...at(9), a); put(x, z, 3.4); bus = s + 380 + r() * 260; continue; }
        // 세워 둔 차: 건물 앞 마당의 주차 칸에만. 보도나 골목 어귀를 막는 불법 주차는 만들지 않음
        if (h && r() < (shop ? 0.75 : 0.62)) {
          const lot = [0, 1, 2].every((k) => { const q = at(12.6 + k * 1.9); return wall(...q)[0] > 1.35 && street(...q) > 2.6 && world.roadDist(...q) > 11.2 + k * 1.5 && !wet(...q) && Math.abs(gy(...q) - gy(x, z)) < 0.35 && Math.abs(world.heightAt(...q) - gy(...q)) < 0.3; }), [cx, cz] = at(14.4);
          if (lot && wall(...at(17))[0] < 9 && clear(cx, cz, 1.25)) { const t = Math.floor(r() * 6); cars.push({ x: cx, z: cz, a: a + (r() < 0.6 ? Math.PI : 0) + (r() - 0.5) * 0.05, t, up: 0, c: t === 5 ? ['#eceeee', '#eceeee', '#2f5f9a'][Math.floor(r() * 3)] : PAINT[Math.floor(r() * PAINT.length)] }); put(cx, cz, 1.25); add('bay', cx, cz, a); }
        }
        if (r() < (shop ? 0.9 : 0.5)) { const L = shop ? SHOPF : PLAIN, n = L[Math.floor(r() * L.length)], l = n === 'cabinet' || n === 'hydrant' || n === 'cone' || n === 'bin' || n === 'sign' || n === 'mirror' ? 8 : Math.max(8.1, Math.min(12, 10.4 + d - 0.6)), [X, Z] = at(l); if (wall(X, Z)[0] > 0.25 && street(X, Z) > 1.5 && world.roadDist(X, Z) > 7.7 && clear(X, Z, 0.7)) { add(n, X, Z, a + (n === 'sign' || n === 'mirror' ? sg * Math.PI * 0.42 : n === 'scooter' ? 1.2 + r() * 0.5 : (r() - 0.5) * 0.25)); put(X, Z, 0.7); } }
      }
    }
    // 길과 땅 사이 울타리: 집·밭·학교 앞을 따라 이어짐. 가게 앞과 골목 어귀는 비움
    for (const sg of [-1, 1]) { const run = [], flush = () => { if (run.length > 4) run.forEach((f) => f()); run.length = 0; }; for (let s = 20, end = 0, K = 0, lk = 0; s < T - 20; s += 2.4) {
      if (lk < s - 2.5) flush();
      if (s > end) { flush(); end = s + 40 + r() * 90; K = r() < 0.2 ? -1 : Math.floor(r() * 4); } if (K < 0) continue;
      const at2 = (q, l) => { const i = p.at(Math.round(rd.from + q / p.ds)); return [p.x[i] + p.nx[i] * sg * l, p.z[i] + p.nz[i] * sg * l]; };
      const e = [0, 2.4].map((d) => { const i = p.at(Math.round(rd.from + (s + d) / p.ds)), L = 11.7; return p.kind?.[i] ? null : [p.x[i] + p.nx[i] * sg * L, p.z[i] + p.nz[i] * sg * L]; }); if (!e[0] || !e[1]) continue;
      const [A, B] = e, mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, [d, h] = wall(mx, mz); if (world.lotAt(...at2(s + 1.2, 13))) continue; if (town(mx, mz) < 0.12 && d > 25) continue;
      if (d < 0.7 || (h?.kind === 2 && d < 9) || [A, B].some((q) => street(...q) < 2.6 || world.roadDist(...q) < 11 || wet(...q)) || !clear(mx, mz, 1.1)) continue;
      const ya = gy(...A), yb = gy(...B); if (Math.abs(ya - yb) > 0.7 || (map.shore && map.shore(mx, mz) < 8) || map.hanok?.some((h) => Math.hypot(h.x - mx, h.z - mz) < h.src.r + 5)) continue; // 한옥 거리에는 철망이 없음
       lk = s; run.push(() => { const H = [1.55, 1.15, 1.35, 1.1][K], uv = uvOf(K * 256, 700, 256, 160), b = bag(mx, mz).at(0, 0, 0, 0), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = (-(B[1] - A[1]) / l) * sg, nz = ((B[0] - A[0]) / l) * sg, W = [1, 1, 1];
      const face = (o, hh = H) => b.quad([[A[0] + nx * o, ya - 0.1, A[1] + nz * o], [B[0] + nx * o, yb - 0.1, B[1] + nz * o], [B[0] + nx * o, yb + hh, B[1] + nz * o], [A[0] + nx * o, ya + hh, A[1] + nz * o]], [-nx, 0.15, -nz], W, uv); face(0);
      if (K > 1) { const t = K === 2 ? 0.16 : 0.6, y = K === 2 ? 0 : 0.14, top = K === 2 ? [0.55, 0.54, 0.51] : W; face(t); b.quad([[A[0], ya + H - y, A[1]], [B[0], yb + H - y, B[1]], [B[0] + nx * t, yb + H - y, B[1] + nz * t], [A[0] + nx * t, ya + H - y, A[1] + nz * t]], [0, 1, 0], top, K === 2 ? WH : uvOf(768, 760, 256, 60)); } });
    } flush(); }
    // 차도와 보도 사이 낮은 산울타리: 시내 군데군데. 횡단보도·정류장·골목 어귀는 비움
    for (const sg of [-1, 1]) for (let s = 20, end = 0, on = false; s < T - 20; s += 2.4) {
      if (s > end) { on = !on && r() < 0.6; end = s + (on ? 50 + r() * 90 : 30 + r() * 110); } if (!on || (s % 21) < 2.4) continue;
      const e = [0, 2.4].map((d) => { const i = p.at(Math.round(rd.from + (s + d) / p.ds)), f = (L) => [p.x[i] + p.nx[i] * sg * L, p.z[i] + p.nz[i] * sg * L]; return p.kind?.[i] ? null : [f(7.35), f(7.95)]; }); if (!e[0] || !e[1]) continue;
      const [[A, C], [B, D]] = e, mx = (A[0] + D[0]) / 2, mz = (A[1] + D[1]) / 2;
      if (town(mx, mz) < 0.5 || wet(mx, mz) || used.some((u) => Math.hypot(u[0] - mx, u[1] - mz) < (u[2] > 3 ? 7 : u[2] < 0.35 ? 1.6 : 0.95)) || (map.cross || []).some((c) => Math.hypot(c.x - mx, c.z - mz) < 13) || [A, B, C, D].some((q) => world.roadDist(...q) < 7.2 || street(...q) < 3.5)) continue;
      const y = [A, B, C, D].map((q) => gy(...q)), uv = uvOf(768, 716, 256, 144), b = bag(mx, mz).at(0, 0, 0, 0), i = p.at(Math.round(rd.from + s / p.ds)), n = [p.nx[i] * sg, 0.15, p.nz[i] * sg], W = [1, 1, 1], H = 0.52, v = (q, h, k) => [q[0], k + h, q[1]];
      if (Math.max(...y) - Math.min(...y) > 0.5) continue;
      b.quad([v(A, -0.1, y[0]), v(B, -0.1, y[1]), v(B, H, y[1]), v(A, H, y[0])], [-n[0], 0.15, -n[2]], W, uv); b.quad([v(D, -0.1, y[3]), v(C, -0.1, y[2]), v(C, H, y[2]), v(D, H, y[3])], n, W, uv);
      b.quad([v(A, H - 0.06, y[0]), v(B, H - 0.06, y[1]), v(D, H - 0.06, y[3]), v(C, H - 0.06, y[2])], [0, 1, 0], W, uvOf(768, 760, 256, 60));
      for (const [P, Q, k, l, g] of [[A, C, 0, 2, -1], [B, D, 1, 3, 1]]) b.quad([v(P, -0.1, y[k]), v(Q, -0.1, y[l]), v(Q, H, y[l]), v(P, H, y[k])], [p.tx[i] * g, 0.15, p.tz[i] * g], W, uvOf(768, 716, 64, 144));
    }
    for (const c of map.cross || []) { const q = world.near(c.x, c.z, tmp); if (q.road !== rd || Math.abs(q.lat) > 16) continue; const i = q.i; for (const sg of [-1, 1]) for (const f of [-1.5, 0, 1.5]) { const x = p.x[i] + p.nx[i] * sg * 7.75 + p.tx[i] * f, z = p.z[i] + p.nz[i] * sg * 7.75 + p.tz[i] * f; if (!p.kind?.[i] && world.roadDist(x, z) > 7.5 && street(x, z) > 1 && clear(x, z, 0.1)) { add('bollard', x, z, 0); put(x, z, 0.3); } } }
  }
  houseYards(X);
  const M = mat({ map: sheet(), vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, alphaTest: 0.3 }, { color: 'diffuseColor.rgb *= .84 + .26 * texture2D(uNoise, vec2(vW.x + vW.z, vW.y) * .4).g;' });
  for (const [k, b] of cells) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.N, 3)); g.setAttribute('color', new THREE.Uint8BufferAttribute(b.C.map((v) => Math.round(Math.min(1, v) * 255)), 3, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.U, 2)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, M); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); SMALL.push(m); }
  setTraffic([]); world.posts = buildPosts(scene, world); for (const m of world.posts?.list || []) SMALL.push(m);
  try { await parked(scene, world, cars, gy); setTraffic(await parked(scene, world, planTraffic(world), gy, true)); } catch (e) { console.warn('길가 차', e); }
  buildPaint(scene, world);
  world.streetStat = { items: used.length, cars: cars.length };
}
const SMALL = [];
/** 작은 물건은 멀면 안 그림 */
export function cullStreet(camera, R) { for (const m of SMALL) { const s = m.boundingSphere || m.geometry.boundingSphere; m.visible = Math.hypot(s.center.x - camera.position.x, s.center.z - camera.position.z) < R + s.radius; } }
export const clearStreet = () => { SMALL.length = 0; };

let PARK = null;
async function parked(scene, world, cars, gy, moving) {
  const made = []; if (!cars.length) return made;
  if (!PARK) { const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js'); const g = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('../models/parked.glb', import.meta.url).href)).scene; g.updateMatrixWorld(true); PARK = []; g.traverse((m) => m.isMesh && PARK.push(m)); }
  const M = mat({ roughness: 0.35, metalness: 0.15 }, {
    vh: 'attribute vec4 _col; varying vec4 vC; varying vec3 vP;', v: 'vC = vec4(_col.rgb * _col.rgb, _col.a); vP = vec3(1.);\n#ifdef USE_INSTANCING_COLOR\n vP = instanceColor;\n#endif',
    fh: 'varying vec4 vC; varying vec3 vP;', color: 'diffuseColor.rgb = mix(vC.rgb, vP, smoothstep(.6, .9, vC.a)) * (.9 + .16 * texture2D(uNoise, vW.xz * .3 + vW.y).g);',
    rough: 'roughnessFactor = vC.a > .75 ? .36 : vC.a > .3 ? .2 : .8;', metal: 'metalnessFactor = vC.a > .75 ? .3 : 0.;',
  });
  const o = new THREE.Object3D(), A = new THREE.Matrix4(), C = new THREE.Color();
  PARK.forEach((m, t) => {
    const L = cars.filter((c) => c.t === t >> 1), lod = t & 1; if (!L.length) return; const im = new THREE.InstancedMesh(m.geometry, M, L.length), cols = new Float32Array(L.length * 3), y = [];
    L.forEach((c, i) => { const f = [Math.sin(c.a) * 1.4, Math.cos(c.a) * 1.4], h0 = gy(c.x + f[0], c.z + f[1]), h1 = gy(c.x - f[0], c.z - f[1]); y[i] = (h0 + h1) / 2 + (c.up || 0); o.position.set(c.x, y[i] + 0.02, c.z); o.rotation.set(-Math.atan2(h0 - h1, 2.8), c.a, 0, 'YXZ'); o.updateMatrix(); im.setMatrixAt(i, A.multiplyMatrices(o.matrix, m.matrixWorld)); C.set(c.c).toArray(cols, i * 3); });
    im.instanceColor = new THREE.InstancedBufferAttribute(cols, 3); im.castShadow = !(t & 1); im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
    im.userData.all = im.instanceMatrix.array.slice(); im.userData.cols = cols.slice(); if (lod) { im.userData.min = 30; im.userData.max = 240; } else im.userData.max = 30; im.userData.ball = Float32Array.from(L.flatMap((c, i) => [c.x, y[i] + 0.8, c.z, 2.8])); MODEL_IMS.push(im); if (moving) made.push({ im, cars: L, base: m.matrixWorld });
  });
  return made;
}
