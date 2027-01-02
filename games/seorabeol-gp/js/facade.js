// 로드뷰를 보고 그린 한국 거리 건물 앞면: 가게 앞(문·창틀·포스터), 가게 안, 위층 창문을 그림판 한 장에 그려 두고
// 셰이더가 벽에 붙임. 창은 벽보다 안으로 들어가 보이고, 유리 너머로 가게 안이 깊이 있게 보이며, 유리에는 하늘이 비침.
// 로드뷰 사진은 참고만 했고 그림은 모두 여기서 그림(내려받는 그림 없음)
import * as THREE from 'three';
import { mat } from './gfx.js';
import { rng } from './course.js';
import { PHOTO } from './photo.js';
import { AERU } from './land.js';

const F = '"IBM Plex Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif', J = 'Jua, "Malgun Gothic", sans-serif';
const S = 2048, FW = 512, FH = 320, WY = 1280, WW = 256, IY = 1792; // 가게 앞 4x4, 창문 8x2, 가게 안 8x1

function atlas() {
  const mk = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
  const A = mk(S), B = mk(S / 2), a = A.getContext('2d'), b = B.getContext('2d'), r = rng(505); b.scale(0.5, 0.5); b.fillStyle = '#000'; b.fillRect(0, 0, S, S); a.fillStyle = '#777'; a.fillRect(0, 0, S, S);
  const pick = (L) => L[Math.floor(r() * L.length)];
  const box = (x, y, w, h, c, g = 0) => { a.fillStyle = c; a.fillRect(x, y, w, h); const v = Math.round(g * 255); b.fillStyle = `rgb(${v},${v},${v})`; b.fillRect(x, y, w, h); };
  const txt = (s, x, y, px, c, f = F, mw) => { a.fillStyle = c; a.font = `600 ${px}px ${f}`; a.textAlign = 'center'; a.textBaseline = 'middle'; a.fillText(s, x, y, mw); };
  const clip = (x, y, w, h, fn) => { for (const c of [a, b]) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); } fn(); a.restore(); b.restore(); };
  const frame = (x, y, w, h, t, c) => { const hi = 'rgba(255,255,255,.28)', lo = 'rgba(0,0,0,.35)'; for (const [X, Y, W, H] of [[x, y, w, t], [x, y + h - t, w, t], [x, y, t, h], [x + w - t, y, t, h]]) box(X, Y, W, H, c); a.fillStyle = hi; a.fillRect(x, y, w, 1.5); a.fillRect(x, y, 1.5, h); a.fillStyle = lo; a.fillRect(x + t, y + t, w - 2 * t, 2.5); a.fillRect(x + t, y + t, 2, h - 2 * t); a.fillRect(x, y + h - 1.5, w, 1.5); };
  const NOTE = ['영업중', 'OPEN', '신메뉴 출시', '포장 · 배달', '예약 환영', '세일', '직원 구함', '주차 가능', '원두 직접 볶음', '점심 특선', '신용카드 OK', '휴무 : 일요일', '오늘의 추천', '무료 상담'];
  const poster = (x, y, w, h) => { const c = pick(['#f4f1e8', '#ffffff', '#f6d84a', '#c8332b', '#2a61ad', '#2f8a4e', '#f0a7b0', '#23262b']), dk = ['#c8332b', '#2a61ad', '#2f8a4e', '#23262b'].includes(c); box(x, y, w, h, c, 0.05); a.fillStyle = dk ? 'rgba(255,255,255,.85)' : 'rgba(30,30,34,.8)'; if (r() < 0.55) { a.fillStyle = pick(['#d78b3e', '#7fa35b', '#b9573e', '#87a7bb', '#d9c089']); a.fillRect(x + w * 0.1, y + h * 0.34, w * 0.8, h * 0.36); a.fillStyle = 'rgba(255,255,255,.35)'; a.beginPath(); a.arc(x + w * 0.5, y + h * 0.52, h * 0.13, 0, 7); a.fill(); } const q = dk ? '#fff' : pick(['#1c1d20', '#b3261e', '#1c4fa0']); txt(pick(NOTE), x + w / 2, y + h * 0.19, Math.max(9, h * 0.15), q, J, w * 0.9); a.fillStyle = dk ? 'rgba(255,255,255,.7)' : 'rgba(40,40,44,.6)'; for (let i = 0; i < 3; i++) a.fillRect(x + w * 0.14, y + h * (0.77 + i * 0.065), w * (0.4 + r() * 0.3), Math.max(1, h * 0.022)); };
  const grime = (x, y, w, h) => { const g = a.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(0,0,0,.28)'); g.addColorStop(0.1, 'rgba(0,0,0,0)'); g.addColorStop(0.86, 'rgba(40,32,22,0)'); g.addColorStop(1, 'rgba(40,32,22,.4)'); a.fillStyle = g; a.fillRect(x, y, w, h); };

  // ---- 가게 앞 16가지 (폭 4.4m, 높이 2.45m)
  const FR = ['#c9ccce', '#2b2d30', '#e9e8e3', '#6b4a30', '#3a4a44', '#8c9196'];
  for (let i = 0; i < 16; i++) {
    const X = (i % 4) * FW, Y = (i >> 2) * FH, c = FR[i % 6];
    clip(X, Y, FW, FH, () => {
      box(X, Y, FW, FH, c);
      if (i === 6 || i === 13) { // 내려진 셔터
        for (let y = 0; y < FH; y += 11) { box(X + 8, Y + y, FW - 16, 11, i === 6 ? '#b4b6b4' : '#8fa0a8'); a.fillStyle = 'rgba(255,255,255,.3)'; a.fillRect(X + 8, Y + y + 1, FW - 16, 2.5); a.fillStyle = 'rgba(0,0,0,.34)'; a.fillRect(X + 8, Y + y + 8, FW - 16, 3); }
        box(X + FW / 2 - 9, Y, 18, FH, '#8a8d8d'); box(X + FW / 2 - 24, Y + FH - 50, 48, 9, '#55585a'); if (i === 6) { box(X + 120, Y + 110, 118, 74, '#fbfaf4'); txt('임대 문의', X + 179, Y + 148, 25, '#c22b22', J); }
      } else if (i === 9) { // 문을 활짝 열고 물건을 내놓은 가게
        box(X + 14, Y + 16, FW - 28, FH - 16, '#111', 1); for (let q = 0; q < 9; q++) { const x = X + 20 + q * 53, cc = pick(['#c9552f', '#e0a33a', '#6f9a44', '#d8cf9d', '#a33b35']); box(x, Y + 232, 50, 88, pick(['#9a7a4e', '#4a78a3', '#b9b2a3'])); a.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 4; k++) a.fillRect(x, Y + 252 + k * 18, 50, 3); for (let k = 0; k < 14; k++) { a.fillStyle = cc; a.beginPath(); a.arc(x + 6 + (k % 7) * 6.4, Y + 229 - (k > 6 ? 7 : 0), 5, 0, 7); a.fill(); a.fillStyle = 'rgba(255,255,255,.25)'; a.fillRect(x + 4 + (k % 7) * 6.4, Y + 225 - (k > 6 ? 7 : 0), 2, 2); } box(x + 10, Y + 196, 26, 17, '#fff8dc'); txt(pick(['3천원', '5천원', '한 봉지']), x + 23, Y + 205, 9, '#c22b22', J, 24); }
      } else {
        const top = i % 3 === 0 ? 46 : 0, t = 9, dw = 118, dx = X + [14, FW - dw - 14, FW / 2 - dw / 2, FW / 2 + 30][i % 4], base = i % 5 === 2 ? 74 : i % 5 === 4 ? 46 : 14;
        box(X + 12, Y + 10, FW - 24, FH - 10 - base, '#0c0f11', 1);
        if (base > 20) { box(X, Y + FH - base, FW, base, pick(['#8b8c88', '#7a5138', '#d7d3c8', '#4f565a'])); a.fillStyle = 'rgba(0,0,0,.22)'; for (let q = 0; q < 12; q++) a.fillRect(X + q * 43, Y + FH - base, 2, base); a.fillRect(X, Y + FH - base / 2, FW, 2); a.fillStyle = 'rgba(255,255,255,.35)'; a.fillRect(X, Y + FH - base, FW, 4); }
        if (top) box(X, Y + 10 + top, FW, 8, c);
        for (let q = 1; q < 4; q++) { const x = X + 12 + ((FW - 24) * q) / 4; if (x > dx - 20 && x < dx + dw + 20) continue; box(x - 4, Y + 8, 8, FH - base - 8, c); a.fillStyle = 'rgba(0,0,0,.4)'; a.fillRect(x + 4, Y + 10, 2, FH - base - 10); }
        box(dx, Y + 10 + top, dw, FH - 10 - top, '#0c0f11', 1); frame(dx, Y + 10 + top, dw, FH - 10 - top, 11, c); box(dx + 10, Y + FH - 30, dw - 20, 20, c); // 문
        const two = i % 2; if (two) box(dx + dw / 2 - 5, Y + 10 + top, 10, FH - 10 - top, c); for (const s of two ? [-13, 13] : [dw / 2 - 20]) { box(dx + dw / 2 + s - 3, Y + 142, 6, 78, '#d9dcde'); a.fillStyle = 'rgba(0,0,0,.45)'; a.fillRect(dx + dw / 2 + s + 3, Y + 144, 2, 76); }
        frame(X + 2, Y, FW - 4, FH - (base > 20 ? base : 0), t, c);
        const fx = dx - X > FW / 2 - 40 ? X + 24 : dx + dw + 18, fw = dx - X > FW / 2 - 40 ? dx - X - 42 : X + FW - 24 - dx - dw - 18;
        if (i % 4 === 1 && fw > 90) { // 유리에 붙인 큰 광고
          const col = pick(['#f4f5f3', '#e8efe4', '#25324c', '#f3dc8a']), dk = col === '#25324c'; box(fx, Y + 96, fw, 148, col, 0.08); txt(pick(['무료 상담', '오늘도 맛있게', '정성을 다합니다', '친절 · 신뢰', '오픈 기념']), fx + fw / 2, Y + 138, 34, dk ? '#fff' : '#1f5d8f', J, fw * 0.86); a.fillStyle = dk ? 'rgba(255,255,255,.6)' : 'rgba(40,50,60,.55)'; for (let q = 0; q < 4; q++) a.fillRect(fx + fw * 0.2, Y + 172 + q * 15, fw * (0.35 + r() * 0.25), 5); a.fillStyle = pick(['#58a05a', '#d4583a', '#3a7fc4']); a.fillRect(fx, Y + 232, fw, 12);
        } else if (i % 4 === 2) { a.globalAlpha = 0.9; box(fx, Y + FH - base - 74, fw, 58, pick(['#dfe6e6', '#33503f', '#7c2a24']), 0.25); a.globalAlpha = 1; txt(pick(['COFFEE & BREAD', '30년 전통', '당일 배송', 'SINCE 1998']), fx + fw / 2, Y + FH - base - 45, 23, r() < 0.5 ? '#fff' : '#f3e2b0', F, fw * 0.9); }
        const n = 2 + Math.floor(r() * 3); for (let q = 0; q < n; q++) { const w = 34 + r() * 34, h = w * (1.25 + r() * 0.3); poster(fx + r() * Math.max(4, fw - w), Y + 66 + top + r() * 90, w, h); }
        poster(dx + (two ? 16 : 26), Y + 92 + top * 0.5, 34, 44); box(dx + 20, Y + 86 + top, 38, 13, '#2a61ad', 0.1); txt('미세요', dx + 39, Y + 93 + top, 10, '#fff'); if (r() < 0.6) { a.strokeStyle = '#ff5a3c'; a.lineWidth = 3; box(fx + 8, Y + 26 + top, 62, 25, '#1a0d0c', 0); a.strokeRect(fx + 10, Y + 28 + top, 58, 21); txt('OPEN', fx + 39, Y + 39 + top, 16, '#ffd34d'); }
      }
      grime(X, Y, FW, FH);
    });
  }
  // ---- 위층 창문 16가지. 0~7 상가·사무실, 8~11 집, 12~15 아파트
  for (let i = 0; i < 16; i++) {
    const X = (i % 8) * WW, Y = WY + (i >> 3) * WW, c = i < 8 ? ['#e6e7e4', '#2e3134', '#b9bdbf', '#e6e7e4', '#54463a', '#2e3134', '#e6e7e4', '#b9bdbf'][i] : i < 12 ? ['#eceae4', '#6a4e38', '#eceae4', '#a8adb0'][i - 8] : '#eceeec';
    clip(X, Y, WW, WW, () => {
      box(X, Y, WW, WW, '#0a0d10', 1); const cur = (x, y, w, h, col, g) => { box(x, y, w, h, col, g); for (let q = 0; q < w; q += 9) { a.fillStyle = `rgba(0,0,0,${0.06 + r() * 0.16})`; a.fillRect(x + q, y, 4, h); } };
      if (i === 1 || i === 6) for (let y = 0; y < 150; y += 8) { box(X, Y + y, WW, 8, '#cfcdc4', 0.45); a.fillStyle = 'rgba(0,0,0,.35)'; a.fillRect(X, Y + y + 6, WW, 2); } // 블라인드
      if (i === 2) { box(X, Y + 54, WW, 92, '#f1f3f2', 0.1); txt('학 원', X + 64, Y + 100, 50, '#1f5aa6', J); txt('수강생 모집', X + 190, Y + 100, 23, '#c43a2c', J); }
      if (i === 4) { box(X, Y, WW / 2, WW, '#c9d2d4', 0.35); poster(X + 150, Y + 30, 74, 92); }
      if (i === 5) { box(X + 22, Y + 62, 212, 66, '#f7f5ec', 0.05); txt('임대 문의', X + 128, Y + 97, 40, '#c22b22', J); }
      if (i === 7) { cur(X, Y, 70, WW, '#b9ad96', 0.4); cur(X + 190, Y, 66, WW, '#b9ad96', 0.4); }
      if (i === 8 || i === 13) { cur(X, Y, 92, WW, pick(['#d9cdb8', '#b8c3c9']), 0.35); cur(X + 176, Y, 80, WW, '#d9cdb8', 0.35); }
      if (i === 9) box(X, Y, WW, WW, '#aebcc0', 0.45); if (i === 11) cur(X, Y, WW, WW, '#d8d2c4', 0.45); if (i === 14) for (let q = 0; q < 6; q++) box(X + 30 + q * 34, Y + 70, 26, 70 + r() * 40, pick(['#c7cdd2', '#7d93ad', '#b8625a', '#e7e3d6']), 0.3); // 빨래
      if (i === 15) { box(X, Y + 60, 110, 196, '#e4dfd3', 0.4); box(X + 176, Y + 150, 60, 106, '#4f6b43', 0.35); }
      const low = i < 8 && i !== 2 && i !== 5 ? 178 : 0; // 사무실 창: 아래쪽에 작은 여닫이
      if (low) { box(X, Y + low, WW, 9, c); a.fillStyle = 'rgba(0,0,0,.4)'; a.fillRect(X, Y + low + 9, WW, 2); }
      for (const q of i >= 12 ? [0.25, 0.5, 0.75] : low ? [0.5] : i < 8 ? [0.5] : [0.5]) { box(X + WW * q - 5, Y, 10, WW, c); a.fillStyle = 'rgba(0,0,0,.4)'; a.fillRect(X + WW * q + 5, Y, 2, WW); a.fillStyle = 'rgba(255,255,255,.3)'; a.fillRect(X + WW * q - 5, Y, 1.5, WW); }
      if (low) for (const q of [0.25, 0.75]) box(X + WW * q - 4, Y + low, 8, WW - low, c);
      if (i === 10 || i === 9) for (let q = 12; q < WW; q += 17) { box(X + q, Y, 4, WW, '#9b9f9f'); a.fillStyle = 'rgba(0,0,0,.35)'; a.fillRect(X + q + 4, Y, 2, WW); } // 방범창
      if (i === 10) for (const q of [50, 200]) box(X, Y + q, WW, 5, '#9b9f9f');
      frame(X, Y, WW, WW, i >= 12 ? 9 : 12, c); grime(X, Y, WW, WW);
    });
  }
  // ---- 가게 안 8가지: 뒷벽
  for (let i = 0; i < 8; i++) {
    const X = i * 256, Y = IY; clip(X, Y, 256, 256, () => {
      const wl = ['#d9cdb6', '#eef0ee', '#a9744a', '#e6ded6', '#f2f5f4', '#c9cdd0', '#3c3a3c', '#8d8f90'][i]; box(X, Y, 256, 256, wl); const g = a.createLinearGradient(0, Y, 0, Y + 256); g.addColorStop(0, 'rgba(255,250,235,.4)'); g.addColorStop(0.5, 'rgba(0,0,0,.05)'); g.addColorStop(1, 'rgba(0,0,0,.5)'); a.fillStyle = g; a.fillRect(X, Y, 256, 256);
      if (i === 1 || i === 4 || i === 7) for (let y = 46; y < 236; y += 38) { for (let x = 4; x < 250;) { const w = 5 + r() * 9, h = 16 + r() * 13; a.fillStyle = i === 7 ? pick(['#7c6a50', '#4b5b68', '#9b8f79', '#3b3d40']) : `hsl(${r() * 360} ${i === 4 ? 25 : 62}% ${i === 4 ? 74 : 48}%)`; a.fillRect(X + x, Y + y + 32 - h, w, h); x += w + 1.5; } a.fillStyle = '#9a9c9b'; a.fillRect(X, Y + y + 32, 256, 5); a.fillStyle = 'rgba(0,0,0,.3)'; a.fillRect(X, Y + y + 37, 256, 3); }
      if (i === 0 || i === 2) { for (let q = 0; q < 4; q++) { a.fillStyle = i ? '#2a1c14' : '#2c3530'; a.fillRect(X + 8 + q * 62, Y + 34, 56, 50); a.fillStyle = 'rgba(255,240,205,.85)'; for (let k = 0; k < 6; k++) a.fillRect(X + 14 + q * 62, Y + 42 + k * 7, 20 + r() * 22, 2.5); } a.fillStyle = i ? '#5d3a22' : '#8b6a49'; a.fillRect(X, Y + 158, 256, 98); a.fillStyle = 'rgba(255,255,255,.2)'; a.fillRect(X, Y + 158, 256, 5); for (let q = 0; q < 12; q++) { a.fillStyle = pick(['#e8e4da', '#b8432f', '#3b4a50', '#d9a441']); a.fillRect(X + 6 + q * 21, Y + 138 + r() * 8, 10, 20); } }
      if (i === 3) for (const y of [70, 156]) { a.fillStyle = '#7f8184'; a.fillRect(X + 8, Y + y, 240, 3); for (let x = 12; x < 244; x += 9 + r() * 5) { a.fillStyle = pick(['#26282c', '#8b2f35', '#d8d0c0', '#4f6688', '#a4906f', '#e3c2bd', '#5c6b52']); a.fillRect(X + x, Y + y + 3, 8, 50 + r() * 20); } }
      if (i === 5 || i === 6) { for (let q = 0; q < 3; q++) { a.fillStyle = i === 5 ? '#eef2f4' : '#cfd8dc'; a.fillRect(X + 14 + q * 82, Y + 60, 64, 76); a.fillStyle = 'rgba(90,120,140,.35)'; a.fillRect(X + 18 + q * 82, Y + 64, 56, 68); a.fillStyle = '#26282b'; a.fillRect(X + 24 + q * 82, Y + 160, 42, 60); } }
      for (let q = 0; q < (i % 3) + 1; q++) { const x = X + 30 + r() * 190; a.fillStyle = pick(['#25272c', '#6d4a3c', '#37485e', '#ad9f8b']); a.fillRect(x, Y + 128, 26, 112); a.beginPath(); a.fillStyle = '#c69a7c'; a.arc(x + 13, Y + 116, 11, 0, 7); a.fill(); a.fillStyle = '#1d1a19'; a.beginPath(); a.arc(x + 13, Y + 112, 11, 3.1, 6.3); a.fill(); } // 사람
    });
  }
  const T = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return [T(A, true), T(B, false)];
}
let AT = null;

/** aB = (종류, 씨앗 + 2(길에서 안 보이는 옆·뒷벽), 벽 길이, 높이). kind 0 집, 1 아파트, 2 상가, 3 공공, 4 공장, 5 창고 */
export function facade() {
  AT ||= atlas();
  return mat({ roughness: 0.85 }, {
    uniforms: { uFa: { value: AT[0] }, uFm: { value: AT[1] }, ...AERU },
    vh: 'attribute vec4 aB; attribute vec4 aL; flat varying vec4 vB; flat varying vec4 vL; varying vec2 vF; flat varying vec3 vNw;', v: 'vB = aB; vL = aL; vF = uv; vNw = normal;',
    // flat: 씨앗 값이 화면에서 미세하게 흔들리면 난수가 튀어 벽에 점이 생김
    fh: PHOTO + /* glsl */ `flat varying vec4 vB; flat varying vec4 vL; varying vec2 vF; flat varying vec3 vNw; uniform sampler2D uFa, uFm; uniform sampler2D uAer; uniform vec4 uAB; uniform float uAerOn; float gGl, gWin; vec3 gIn, gRf;
      float hh(float n){ return fract(sin(n * 91.345) * 47453.5453); }
      vec3 phb(vec2 p, vec2 dx, vec2 dy, float s, int l){ return mix(lin(textureGrad(uPh, vec3(p / s, float(l)), dx / s, dy / s).rgb) / phM[l], vec3(1.), phF(dx / s, dy / s)); } // 벽돌은 돌려 겹치지 않음
      vec3 pick(float s, vec3 a, vec3 b, vec3 c, vec3 d){ return s < .3 ? a : s < .55 ? b : s < .8 ? c : d; }
      // 그림판 한 칸: o 왼쪽 위, z 크기(0~1), q 칸 안 자리(왼쪽 아래 0,0)
      vec4 cellT(vec2 o, vec2 z, vec2 q, vec2 dx, vec2 dy){ vec2 c = o + vec2(clamp(q.x, .008, .992), clamp(1. - q.y, .008, .992)) * z; dx *= z * vec2(1., -1.); dy *= z * vec2(1., -1.); return vec4(textureGrad(uFa, c, dx, dy).rgb, textureGrad(uFm, c, dx, dy).r); }`,
    color: /* glsl */ `
      gGl = 0.; gWin = 0.; gIn = vec3(0.); gRf = vec3(0.); float k = vB.x, s = fract(vB.y), back = step(1.5, vB.y), len = vB.z, H = vB.w, n = texture2D(uNoise, vec2(vW.x + vW.z, vW.y) * .11).g, s2 = hh(s * 7.1), s3 = hh(s * 13.7), vTop = vNw.y;
      float px = max(fwidth(vF.x), fwidth(vF.y)), far = smoothstep(.25, 1.1, px); vec2 fx = dFdx(vF), fy = dFdy(vF);
      vec3 wall; bool tall = H > 14. && k > 1.5 && k < 3.5;
      if (k < .5) wall = pick(s, vec3(.72, .69, .62), vec3(.62, .55, .44), vec3(.5, .25, .17), vec3(.66, .7, .7));
      else if (k < 1.5) wall = pick(s, vec3(.74, .72, .67), vec3(.7, .66, .58), vec3(.72, .74, .75), vec3(.76, .71, .64));
      else if (tall) wall = pick(s, vec3(.7, .69, .66), vec3(.62, .58, .5), vec3(.42, .44, .46), vec3(.74, .73, .7));
      else if (k < 2.5) wall = pick(s, vec3(.78, .74, .66), vec3(.45, .24, .17), vec3(.8, .8, .78), vec3(.74, .65, .58)); // 로드뷰: 크림·벽돌·흰 타일·연분홍 상가
      else if (k < 3.5) wall = pick(s, vec3(.66, .6, .52), vec3(.55, .3, .22), vec3(.7, .7, .68), vec3(.6, .62, .62));
      else wall = pick(s, vec3(.48, .58, .66), vec3(.62, .64, .64), vec3(.3, .42, .52), vec3(.6, .57, .5));
      bool own = vL.w > -.5; float mt = vL.w; // 로드뷰로 적은 모습: 1 칠, 2 타일, 3 벽돌, 4 나무, 5 유리, 6 돌, 7 패널
      if (own) wall = mix(vec3(dot(vL.rgb, vec3(.33))), vL.rgb, .72); else wall *= .9 + .2 * hh(s * 23.1);
      if (!own) mt = tall ? (s2 < .6 ? 6. : 7.) : k > 1.5 && k < 2.5 && s >= .55 ? (s2 < .5 ? 2. : 6.) : 1.;
      bool bk = own ? abs(mt - 3.) < .5 : wall.r > wall.b * 2.2; vec3 pw = bk ? phb(vF, fx, fy, 1.5, 5) : phg(vF, fx, fy, 3.6, 6); if (bk && !own) wall = mix(wall, vec3(.4, .2, .125), .5);
      if (own || mt > 1.5 && !bk) { pw = mix(pw, vec3(dot(pw, vec3(.333))), .85); pw = mix(vec3(1.), pw / max(.35, dot(pw, vec3(.333))) * .92, .8); }
      if (k > .5 && k < 1.5) pw = mix(vec3(1.), pw, .4); // 아파트: 고르게 칠한 벽
      if (bk && vTop < .15) { // 벽돌 한 장 한 장: 장마다 구운 색이 다르고 줄눈은 옅은 회색
        vec2 tz = vec2(.23, .078), tg = vF / tz; tg.x += .5 * mod(floor(tg.y), 2.); vec2 tf = abs(fract(tg) - .5), tw = abs(fwidth(vF)) / tz; float fd = 1. - smoothstep(.25, .9, max(tw.x, tw.y)), jt = max(smoothstep(.45 - tw.x, .47 + tw.x, tf.x), smoothstep(.39 - tw.y, .43 + tw.y, tf.y)), hb = hh(floor(tg.x) * 1.37 + floor(tg.y) * 7.91 + s);
        pw = mix(vec3(1.), pw, .5) * mix(1., .72 + .56 * hb, fd); wall = mix(wall, vec3(dot(wall, vec3(.33))) * 1.35 + .05, jt * fd * .7); }
      if (!bk) { // 타일·돌판·패널의 줄눈: 판마다 밝기가 조금씩 다름
        vec2 tz = mt < 1.5 ? vec2(0.) : mt < 2.5 ? vec2(.3, .1) : mt < 6.5 ? vec2(.9, .6) : vec2(1.2, 3.4);
        if (tz.x > 0. && (mt < 2.5 || mt > 5.5)) { vec2 tg = vF / tz, tf = abs(fract(tg) - .5), tw = max(vec2(.012) / tz, abs(fwidth(vF)) / tz * .75); float jt = max(smoothstep(.5 - tw.x * 2., .5 - tw.x * .5, tf.x), smoothstep(.5 - tw.y * 2., .5 - tw.y * .5, tf.y)), fd = 1. - smoothstep(.2, .6, max(tw.x, tw.y)); pw *= 1. - .22 * jt * fd; pw *= 1. + (hh(floor(tg.x) * 1.7 + floor(tg.y) * 7.3 + s) - .5) * .13 * fd; }
      }
      float str = texture2D(uNoise, vec2(vW.x + vW.z, vW.y * .05) * .5).r, gri = 1. - .3 * smoothstep(.46, .8, str) * step(vTop, .15) * (.3 + .7 * smoothstep(H - 3.4, H - .2, vF.y)); // 빗물 자국
      { vec4 wb = texture2D(uNoise, vec2(vW.x + vW.z, vW.y * 1.3) * .045); gri *= 1. - .22 * smoothstep(.45, .75, wb.r) * (1. - .5 * smoothstep(.5, 1., hh(s * 5.9))); } // 오래된 벽의 큰 얼룩
      vec3 col = wall * pw * gri * (.94 + .2 * n);
      if (vTop > .975) { // 옥상: 초록 방수 칠이 흔함
        col = s2 < .5 ? vec3(.12, .3, .17) : s2 < .7 ? vec3(.36, .36, .35) : s2 < .85 ? vec3(.42, .17, .1) : vec3(.15, .26, .38);
        if (k > .5 && k < 1.5) col = vec3(.34, .34, .33); if (k > 3.5) col = s2 < .5 ? vec3(.2, .34, .5) : vec3(.5, .52, .53);
        col *= (.7 + .5 * n) * dot(ph2(vW.xz / 4., 6), vec3(.33));
      } else if (vTop > .15) { // 기운 지붕
        col = s2 < .35 ? vec3(.44, .1, .045) : s2 < .5 ? vec3(.5, .19, .07) : s2 < .66 ? vec3(.06, .16, .34) : s2 < .8 ? vec3(.13, .14, .16) : vec3(.12, .28, .18);
        if (own && mt > 7.5) col = vL.rgb;
        vec2 gf = abs(fwidth(vF)); col *= .75 + .4 * n; col *= mix(.72 + .28 * smoothstep(.0, .3, fract(vF.y / .36)), .9, smoothstep(.1, .36, gf.y)) * mix(.62 + .62 * pow(abs(sin(vF.x * 10.47)), .7), 1.04, smoothstep(.06, .24, gf.x)); // 기왓골과 기와 줄
      } else if (k < 3.5 && len > 2.4 && vF.y > 0.) {
        bool apt = k > .5 && k < 1.5, shop = k > 1.5 && k < 2.5; float fh = apt || k < .5 ? 2.9 : 3.4;
        // 창 모양: 0 창 하나씩, 1 넓은 창, 2 벽 전체 유리
        float st = apt || k < .5 ? 0. : tall ? (s3 < .35 ? 2. : s3 < .8 ? 1. : 0.) : s3 < .3 ? 1. : s3 < .42 ? 2. : 0.; if (back > .5 && st > 1.5) st = 1.; if (own) st = abs(mt - 5.) < .5 ? 2. : tall ? step(s3, .6) : step(s3, .55);
        float ww = apt ? 3.6 : k < .5 ? 3.1 : st > 1.5 ? 1.7 : st > .5 ? 3.9 : 2.6;
        float nc = max(1., floor(len / ww)), cw = len / nc, cu = vF.x / cw, fl = floor(vF.y / fh), id = hh(s * 17. + floor(cu) * 3.7 + fl * 11.3 + floor(len * 10.)), fv = fract(vF.y / fh);
        float ok = step(fl, floor(H / fh + .05) - .5); bool side = apt && len < 15.;
        vec4 o = apt ? vec4(.3, .95, cw - .3, 2.5) : k < .5 ? vec4(cw * .25, .95, cw * .75, 2.2) : st > 1.5 ? vec4(.03, .12, cw - .03, 3.28) : st > .5 ? vec4(.22, .85, cw - .22, 2.75) : vec4(.3, .9, cw - .3, 2.65); // 창 구멍: 왼쪽·아래·오른쪽·위(m)
        if (back > .5 && !apt) { o = vec4(cw * .32, 1.1, cw * .68, 2.2); ok *= step(.4, id); } if (side) ok = 0.;
        vec2 p = vec2(fract(cu) * cw, fv * fh); bool g0 = shop && fl < .5 && back < .5; float dp = st > 1.5 ? .05 : apt ? .12 : .16;
        float sn = max(1., floor(len / 4.4)), sw = len / sn, sid = 0.;
        if (g0) { p = vec2(mod(vF.x, sw), vF.y); sid = floor(vF.x / sw); id = hh(s * 5. + sid * 2.3 + floor(len)); o = vec4(.14, .06, sw - .14, 2.42); ok = 1.; dp = .14; nc = sn; cw = sw; }
        if (apt) { col = mix(col, col * .78, smoothstep(.1, .06, fv) * (1. - far * .6)); if (fl < 1.5) col = mix(col, vec3(.4, .36, .32) * (.8 + .3 * n), .8); }
        if (side) { float band = step(abs(vF.x / len - .5), .17) * step(H - 11., vF.y) * step(vF.y, H - 2.); col = mix(col, pick(s3, vec3(.1, .3, .5), vec3(.5, .2, .1), vec3(.15, .4, .3), vec3(.4, .35, .1)), band); }
        // 벽에 붙은 것: 빗물 홈통, 가스관
        if (!apt && st < 1.5) { float pu = back > .5 ? abs(vF.x - len * (.2 + .6 * s2)) : min(abs(vF.x - .18), abs(vF.x - len + .18)), pw1 = smoothstep(.055 + px, .055, pu); col = mix(col, vec3(.4, .4, .39) * (.6 + .5 * smoothstep(.06, .0, pu)), pw1 * (1. - far)); col *= 1. - .3 * smoothstep(.16, .05, pu) * (1. - pw1) * (1. - far); }
        vec2 z = o.zw - o.xy, q = p - o.xy; float e = px * .7, in_ = smoothstep(-e, e, q.x) * smoothstep(-e, e, q.y) * smoothstep(-e, e, z.x - q.x) * smoothstep(-e, e, z.y - q.y) * ok;
        // 창턱과 창 위 그늘
        if (!g0 && ok > .5) { float sl = step(-.06, q.x) * step(q.x, z.x + .06); col = mix(col, wall * 1.12, sl * smoothstep(-.1 - e, -.1, q.y) * step(q.y, 0.) * (1. - far) * step(st, 1.5)); col *= 1. - .35 * sl * smoothstep(-.1 - .5 * hh(id * 3.), -.1, q.y) * step(q.y, -.1) * (1. - far) * smoothstep(.3, .7, str); }
        if (in_ > .003) {
          vec3 Nw = normalize(vNw), Tw = vec3(Nw.z, 0., -Nw.x), V = normalize(vW - cameraPosition), vt = vec3(dot(V, Tw), V.y, max(-dot(V, Nw), .06));
          vec2 pr = vt.xy / vt.z, g = q + pr * dp * (1. - far); vec2 lo = step(vec2(0.), g) * step(g, z); float hit = lo.x * lo.y;
          float ty = g0 ? floor(hh(id * 9.7) * 16.) : apt ? 12. + floor(id * 4.) : k < .5 ? 8. + floor(id * 4.) : floor(id * 8.); if (!g0 && (ty == 2. || ty == 5.) && hh(id * 23.) > .35) ty = ty == 2. ? 0. : 3.; // 글자 붙은 창은 드물게
         
          vec2 co = g0 ? vec2(mod(ty, 4.) * .25, floor(ty / 4.) * .15625) : vec2(mod(ty, 8.) * .125, .625 + floor(ty / 8.) * .125), cz = g0 ? vec2(.25, .15625) : vec2(.125);
          vec2 uq = g / z; if (st > 1.5 && !g0) { uq = fract(uq * vec2(1., 1.)); co = vec2(.0, .625); ty = 0.; }
          vec4 T = cellT(co, cz, uq, fx / z, fy / z); float gm = T.a * hit; vec3 fc = T.rgb;
          if (st > 1.5 && !g0) { float mu = max(step(abs(uq.x - .5), .5 - .035) * 0. + step(.5 - .03, abs(uq.x - .5)), step(abs(g.y - 1.), .04)); gm = (1. - mu) * hit; fc = s2 < .5 ? vec3(.07, .075, .08) : vec3(.5, .52, .53); if (g.y < 1.) { fc = mix(fc, wall * .6, .5); } }
          vec3 rv = wall * (g.y > z.y ? .28 : g.y < 0. ? .95 : .5); // 벽 두께가 보이는 옆면
          vec3 tint = pick(hh(s * 31.), vec3(.9, 1., .98), vec3(.62, .84, .78), vec3(.7, .84, 1.), vec3(.8, .82, .84)), room;
          float D = g0 ? 4. : 3.2, W = g0 ? z.x : z.x + .8, R = 2.5, tx = (pr.x > 0. ? W - g.x : g.x) / max(abs(pr.x), 1e-3), tt = (pr.y > 0. ? R - g.y : g.y + (g0 ? 0. : .8)) / max(abs(pr.y), 1e-3), t = min(D, min(tx, tt)); vec3 h3 = vec3(g + pr * t, t); // 유리 너머 방
          float ri = floor(hh(id * 5.3) * 8.);
          if (g0 && far < .95) { vec2 bu = t >= D ? vec2(h3.x / W, h3.y / R) : vec2(h3.z / D, h3.y / R); room = cellT(vec2(ri * .125, .875), vec2(.125), bu, fx / 2.5, fy / 2.5).rgb; if (tt <= t) room = pr.y > 0. ? vec3(.62, .6, .56) + 2.2 * step(abs(fract(h3.x / 1.5) - .5), .16) * step(abs(fract(h3.z / 1.3) - .5), .36) : vec3(.36, .31, .26) * (.8 + .2 * step(.04, min(fract(h3.x / .6), fract(h3.z / .6)))); else if (t < D) room *= .7; room *= mix(1., .45, t / D); }
          else room = (g0 ? vec3(.34, .3, .25) : vec3(.07, .075, .08) + step(tt, min(tx, D)) * step(0., pr.y) * .35 * step(abs(fract(h3.z / 1.2) - .5), .2));
          vec3 Nt = normalize(Nw + Tw * (hh(id * 3.1 + floor(uq.x * 2.)) - .5) * .09 + vec3(0., (hh(id * 7.7 + floor(uq.x * 2.)) - .5) * .07, 0.) + Tw * sin(g.y * 2.1 + id * 20.) * .012), R3 = reflect(V, Nt); /* 창짝마다 조금씩 다른 각도와 유리 물결 */ float fre = .12 + .88 * pow(1. - min(vt.z, 1.), 4.); fre = mix(fre, .42, g0 ? .1 : .5);
          float sk = texture2D(uNoise, vec2(R3.x + R3.z * 1.7 + vW.x * .006 + vW.z * .006, .3) * .22).r; vec3 env = mix(mix(uHor * vec3(.34, .31, .28), uHor * .2, hh(floor((R3.x + R3.z) * 9.))), mix(uHor, mix(uHor, uZen, .62), sqrt(clamp(R3.y * 1.3, 0., 1.))) * (.86 + .3 * texture2D(uNoise, R3.xz / (abs(R3.y) + .25) * .1).g), smoothstep(-.02, .03, R3.y - sk * (g0 ? .34 : .2) + .03));
          gGl = gm * in_; gWin = gGl * (g0 ? 1. : step(apt ? .55 : .72, id)); gRf = env * tint * fre * gGl; gIn = room * tint * gGl * (1. - fre * .6);
          float ao = mix(1., .5, smoothstep(.34, 0., z.y - g.y)) * mix(1., .8, smoothstep(.14, 0., min(g.x, z.x - g.x)));
          vec3 w3 = mix(rv, fc * .82 * ao, hit); col = mix(col, mix(w3, room * .3 * ao, gm), in_);
        } else if (g0 && vF.y < 3.4) { col = mix(wall * pw * .8, vec3(.16, .165, .17), step(2.42, vF.y)) * (.75 + .3 * n); } // 가게 사이 기둥, 간판 틀
        col *= mix(.86 + .14 * smoothstep(0., .5, fv * fh), .97, far);
      } else if (k > 3.5) { col *= mix(.8 + .2 * smoothstep(.2, .5, abs(fract(vF.x / .9) - .5)), .93, far); col *= 1. - .25 * step(H - .35, vF.y); }
      if (vTop > .15 && uAerOn > .5 && mt < 7.5) { vec3 ac = texture2D(uAer, (vW.xz - uAB.xy) / uAB.zw).rgb * 1.12; col = mix(col, ac * (.88 + .24 * n), vTop > .975 ? .85 : .25); } // 항공사진 지붕 색
      if (vTop < .15) col = mix(col, col * vec3(.62, .58, .52), smoothstep(.9, .0, vF.y + n * .5) * .7); // 땅에서 튄 흙때
      col *= .7 + .3 * smoothstep(-.3, 1.6, vF.y); diffuseColor.rgb = col;`,
    rough: 'roughnessFactor = mix(roughnessFactor, .16, gGl);',
    emis: `{ float nt = smoothstep(.12, 1., uNight); totalEmissiveRadiance += gRf + gIn * (.1 + .0 * nt) + (gIn * 1.3 + gGl * .1) * mix(vec3(1., .72, .4), vec3(.85, .93, 1.), step(.5, hh(fract(vB.y) * 3.))) * gWin * nt; if (vNw.y < .15) totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .66, .36) * nt * .35 * exp(-max(vF.y, 0.) / 5.); }`,
  });
}

// ---- 간판 그림 ----
const SUB = ['', '포장 · 배달 환영', '정품 취급점', '신입생 모집', '진료 상담', '친절 상담', '단체 환영', '회원 모집', '매매 · 전세 · 월세', '상담 환영', ''];
/** 간판 한 칸: 불 들어오는 판, 어두운 판에 튀어나온 글자, 흰 판에 색 글자, 색 띠 */
export function drawSign(c, x, y, w, h, name, cat, [bg, fg], seed) {
  const r = rng(seed % 99991 + 3), st = Math.floor(r() * 5), f = (px, w8 = '') => `${w8} ${px}px ${r() < 0.6 ? J : F}`; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.textBaseline = 'middle';
  const dark = ['#26282b', '#3b2b20', '#1f2a33', '#45474a'][Math.floor(r() * 4)], B = st === 1 ? dark : st === 2 ? '#f4f3ee' : bg, T = st === 1 ? ['#ffffff', '#ffe2a0'][Math.floor(r() * 2)] : st === 2 ? (fg === '#ffffff' ? bg : fg) : fg;
  c.fillStyle = B; c.fillRect(x, y, w, h);
  if (st === 1) { c.fillStyle = 'rgba(255,255,255,.05)'; for (let q = 0; q < w; q += h * 0.3) c.fillRect(x + q, y, h * 0.03, h); }
  if (st === 3) { c.fillStyle = T; c.globalAlpha = 0.9; c.fillRect(x, y + h * 0.9, w, h * 0.1); c.globalAlpha = 1; }
  let x0 = x + h * 0.15, w0 = w - h * 0.3; if (st === 0 || st === 4) { c.fillStyle = T; c.beginPath(); if (st) c.arc(x + h * 0.55, y + h * 0.5, h * 0.3, 0, 7); else c.rect(x + h * 0.16, y + h * 0.18, h * 0.64, h * 0.64); c.fill(); c.fillStyle = B; c.font = `${h * 0.42}px ${J}`; c.textAlign = 'center'; c.fillText(name[0], x + h * (st ? 0.55 : 0.48), y + h * 0.53); x0 += h * 0.85; w0 -= h * 0.85; }
  const sub = cat > 0 && SUB[cat] && name.length < 9 && r() < 0.6 ? SUB[cat] : '', px = h * (sub ? 0.56 : 0.7), cy = y + h * (sub ? 0.4 : 0.53); c.textAlign = 'center'; c.font = f(px, '600'); const cx = x0 + w0 / 2;
  if (st === 1) { c.fillStyle = 'rgba(0,0,0,.65)'; c.fillText(name, cx + h * 0.04, cy + h * 0.05, w0); } c.fillStyle = T; c.fillText(name, cx, cy, w0);
  if (sub) { c.font = `600 ${h * 0.2}px ${F}`; c.globalAlpha = 0.85; c.fillText(sub, cx, y + h * 0.82, w0); c.globalAlpha = 1; }
  c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = Math.max(1.5, h * 0.05); c.strokeRect(x, y, w, h); c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(x, y, w, h * 0.05); c.restore();
}
