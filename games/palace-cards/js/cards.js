// 궁궐 카드 그림: 한지 바탕 + 먹선 + 담채, 전부 캔버스 코드로 직접 그림 (외부 이미지 없음)
// 카드 앞면 13장(단계 1~12 + 도깨비)과 뒷면(단청 무늬)을 고해상도 아틀라스 한 장에 그려 3D에서 공유
// 색맹 배려: 단계마다 테두리 무늬가 달라서 색 없이도 구분됨 + 숫자를 크게
import { RANK_NAME, HANJA, JOKER } from './rules.js';

export const CW = 440; // 칸 하나 (카드 비율 2:3)
export const CH = 660;
export const COLS = 4;
export const ROWS = 4;
export const BACK = 13; // 아틀라스 칸 번호: 0 도깨비, 1~12 단계, 13 뒷면

const INK = '#2a1f17';
/** 단계별 담채 색 (테두리·옷) */
export const TINT = {
  0: '#4f9a8a',
  1: '#c8452f',
  2: '#7a4e9c',
  3: '#2f6fa8',
  4: '#5b6b2f',
  5: '#3e8e6a',
  6: '#c77d2e',
  7: '#b8507a',
  8: '#8a6a3c',
  9: '#4b5563',
  10: '#6d4c35',
  11: '#2b7c9e',
  12: '#6e8a2e',
};
/** 단계별 테두리 무늬 이름 (규칙 설명용) */
export const BORDER_NAME = {
  1: '겹선',
  2: '구슬',
  3: '점선',
  4: '번개',
  5: '물결',
  6: '마름모',
  7: '꽃',
  8: '동그라미',
  9: '톱니',
  10: '빗금',
  11: '십자',
  12: '사다리',
  0: '구름',
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 고정 씨앗 난수 (그림이 매번 같게)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** 한지: 따뜻한 미색 + 닥나무 섬유 */
function hanji(ctx, w, h, seed, base = '#f4ead4') {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.8);
  g.addColorStop(0, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(150,110,60,0.18)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = rng(seed);
  ctx.lineCap = 'round';
  for (let i = 0; i < 140; i++) {
    ctx.strokeStyle = `rgba(140,105,60,${0.05 + r() * 0.08})`;
    ctx.lineWidth = 0.6 + r() * 1.2;
    const x = r() * w;
    const y = r() * h;
    const a = r() * Math.PI;
    const l = 6 + r() * 26;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 8, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
}

/** 먹선 + 담채로 채우기 */
function wash(ctx, path, color, alpha = 0.55, line = 4, under = null) {
  ctx.save();
  path();
  if (under) {
    ctx.fillStyle = under; // 한지 밑칠: 뒤 그림이 비치지 않게
    ctx.fill();
  }
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = line;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}
function inkLine(ctx, pts, w = 4) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
  ctx.restore();
}

// ---------- 테두리 무늬 (단계마다 다름) ----------
function border(ctx, r, x0, y0, w, h) {
  const c = TINT[r];
  ctx.save();
  ctx.strokeStyle = c;
  ctx.fillStyle = c;
  ctx.lineWidth = 4;
  rr(ctx, x0, y0, w, h, 26);
  ctx.stroke();
  const ix = x0 + 16;
  const iy = y0 + 16;
  const iw = w - 32;
  const ih = h - 32;
  // 테두리 띠 위를 따라 점을 찍는 도우미
  const along = (step, fn) => {
    const per = 2 * (iw + ih);
    for (let d = 0; d < per; d += step) {
      let x, y, ang;
      if (d < iw) (x = ix + d), (y = iy), (ang = 0);
      else if (d < iw + ih) (x = ix + iw), (y = iy + d - iw), (ang = Math.PI / 2);
      else if (d < 2 * iw + ih) (x = ix + iw - (d - iw - ih)), (y = iy + ih), (ang = Math.PI);
      else (x = ix), (y = iy + ih - (d - 2 * iw - ih)), (ang = -Math.PI / 2);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      fn();
      ctx.restore();
    }
  };
  switch (r) {
    case 1: // 겹선 (금빛 안쪽선)
      ctx.lineWidth = 5;
      rr(ctx, ix - 4, iy - 4, iw + 8, ih + 8, 20);
      ctx.stroke();
      ctx.strokeStyle = '#c9a24a';
      ctx.lineWidth = 3;
      rr(ctx, ix + 4, iy + 4, iw - 8, ih - 8, 16);
      ctx.stroke();
      break;
    case 2: // 구슬
      along(22, () => {
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    case 3: // 점선
      ctx.setLineDash([16, 10]);
      ctx.lineWidth = 6;
      rr(ctx, ix, iy, iw, ih, 18);
      ctx.stroke();
      break;
    case 4: // 번개(지그재그)
      along(20, () => {
        ctx.beginPath();
        ctx.moveTo(-10, 5);
        ctx.lineTo(0, -5);
        ctx.lineTo(10, 5);
        ctx.stroke();
      });
      break;
    case 5: // 물결
      along(28, () => {
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.quadraticCurveTo(-7, -9, 0, 0);
        ctx.quadraticCurveTo(7, 9, 14, 0);
        ctx.stroke();
      });
      break;
    case 6: // 마름모
      along(26, () => {
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 7);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();
      });
      break;
    case 7: // 꽃 (네 잎)
      along(30, () => {
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.ellipse(Math.cos((k * Math.PI) / 2) * 4.5, Math.sin((k * Math.PI) / 2) * 4.5, 4, 2.6, (k * Math.PI) / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      break;
    case 8: // 동그라미 (속 빈)
      ctx.lineWidth = 3;
      along(24, () => {
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.stroke();
      });
      break;
    case 9: // 톱니(세모)
      along(18, () => {
        ctx.beginPath();
        ctx.moveTo(-8, 5);
        ctx.lineTo(0, -6);
        ctx.lineTo(8, 5);
        ctx.closePath();
        ctx.fill();
      });
      break;
    case 10: // 빗금
      ctx.lineWidth = 3.5;
      along(13, () => {
        ctx.beginPath();
        ctx.moveTo(-5, 7);
        ctx.lineTo(5, -7);
        ctx.stroke();
      });
      break;
    case 11: // 십자
      ctx.lineWidth = 3.5;
      along(22, () => {
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(6, 0);
        ctx.moveTo(0, -6);
        ctx.lineTo(0, 6);
        ctx.stroke();
      });
      break;
    case 12: // 사다리 (두 줄 + 가로대)
      ctx.lineWidth = 3;
      rr(ctx, ix - 5, iy - 5, iw + 10, ih + 10, 20);
      ctx.stroke();
      rr(ctx, ix + 5, iy + 5, iw - 10, ih - 10, 15);
      ctx.stroke();
      along(16, () => {
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(0, 5);
        ctx.stroke();
      });
      break;
    case 0: // 구름
      ctx.lineWidth = 3;
      along(34, () => {
        ctx.beginPath();
        ctx.arc(-6, 0, 6, Math.PI, 0);
        ctx.arc(6, 0, 6, Math.PI, 0);
        ctx.stroke();
      });
      break;
  }
  ctx.restore();
}

// ---------- 인물 ----------
/**
 * 공용 인물: 둥근 얼굴 + 넓은 소매 도포. hat로 직책 구분
 * @param {object} o { robe, hat, x, y, s, belt, beard }
 */
function person(ctx, o) {
  const { x, y, s = 1 } = o;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  // 옷 (넓은 도포)
  wash(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(-34, -6);
    ctx.quadraticCurveTo(-80, 40, -92, 150);
    ctx.quadraticCurveTo(0, 168, 92, 150);
    ctx.quadraticCurveTo(80, 40, 34, -6);
    ctx.quadraticCurveTo(0, 8, -34, -6);
    ctx.closePath();
  }, o.robe, 0.6, 4, '#f4ead4');
  // 깃 (V자)
  inkLine(ctx, [-26, -2, 0, 46, 22, 0], 4);
  wash(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(-26, -2);
    ctx.lineTo(0, 46);
    ctx.lineTo(-8, 4);
    ctx.closePath();
  }, '#f8f3e6', 0.9, 3);
  // 흉배 (관리만)
  if (o.badge) {
    wash(ctx, () => {
      ctx.beginPath();
      ctx.rect(-24, 58, 48, 42);
    }, o.badge, 0.75, 3);
    ctx.save();
    ctx.strokeStyle = '#f5e6b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 79, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // 띠
  if (o.belt) wash(ctx, () => ctx.rect(-58, 104, 116, 10), o.belt, 0.85, 3);
  // 얼굴
  wash(ctx, () => {
    ctx.beginPath();
    ctx.ellipse(0, -40, 30, 34, 0, 0, Math.PI * 2);
  }, '#f6d9b8', 0.95, 4, '#f4ead4');
  // 눈·입·볼
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(-11, -42, 3, 4, 0, 0, Math.PI * 2);
  ctx.ellipse(11, -42, 3, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(230,110,100,0.35)';
  ctx.beginPath();
  ctx.ellipse(-18, -30, 6, 4, 0, 0, Math.PI * 2);
  ctx.ellipse(18, -30, 6, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  inkLine(ctx, [-6, -26, 0, -23, 6, -26], 2.6);
  if (o.beard) {
    inkLine(ctx, [-8, -18, -4, -6], 2.4);
    inkLine(ctx, [8, -18, 4, -6], 2.4);
    inkLine(ctx, [0, -16, 0, -2], 2.4);
  }
  hat(ctx, o.hat, o);
  ctx.restore();
}

function hat(ctx, kind, o) {
  switch (kind) {
    case 'crown': // 임금: 둥근 관 + 뒤로 솟은 날개
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-30, -58);
        ctx.quadraticCurveTo(-30, -96, 0, -98);
        ctx.quadraticCurveTo(30, -96, 30, -58);
        ctx.closePath();
      }, '#2d2a26', 0.95);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(-26, -96, 9, 14, -0.5, 0, Math.PI * 2);
        ctx.moveTo(35, -96);
        ctx.ellipse(26, -96, 9, 14, 0.5, 0, Math.PI * 2);
      }, '#2d2a26', 0.95, 3);
      ctx.fillStyle = '#d9b44a';
      ctx.fillRect(-28, -64, 56, 6);
      break;
    case 'samo': // 관리 모자: 둥근 모자 + 양옆 날개
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-28, -60);
        ctx.quadraticCurveTo(-28, -92, 0, -92);
        ctx.quadraticCurveTo(28, -92, 28, -60);
        ctx.closePath();
      }, '#26231f', 0.95);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(-46, -70, 20, 7, -0.15, 0, Math.PI * 2);
      }, '#26231f', 0.9, 3);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(46, -70, 20, 7, 0.15, 0, Math.PI * 2);
      }, '#26231f', 0.9, 3);
      break;
    case 'helmet': // 장군 투구: 둥근 투구 + 술
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-34, -52);
        ctx.quadraticCurveTo(-34, -100, 0, -102);
        ctx.quadraticCurveTo(34, -100, 34, -52);
        ctx.closePath();
      }, '#6b5a3a', 0.85);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(0, -102);
        ctx.quadraticCurveTo(-14, -128, 6, -136);
        ctx.quadraticCurveTo(8, -118, 0, -102);
      }, '#c8452f', 0.9, 3);
      ctx.fillStyle = '#d9b44a';
      ctx.fillRect(-34, -58, 68, 6);
      break;
    case 'gat': // 선비 갓: 넓은 챙 + 높은 대우
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(0, -66, 62, 10, 0, 0, Math.PI * 2);
      }, '#1f1c19', 0.55);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-20, -68);
        ctx.lineTo(-17, -102);
        ctx.quadraticCurveTo(0, -108, 17, -102);
        ctx.lineTo(20, -68);
        ctx.closePath();
      }, '#1f1c19', 0.75);
      inkLine(ctx, [-26, -60, -22, -10], 2);
      inkLine(ctx, [26, -60, 22, -10], 2);
      break;
    case 'beret': // 화원: 부드러운 두건
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-32, -54);
        ctx.quadraticCurveTo(-36, -96, 4, -96);
        ctx.quadraticCurveTo(42, -94, 32, -54);
        ctx.quadraticCurveTo(0, -64, -32, -54);
      }, '#3a5f7a', 0.75);
      break;
    case 'lady': // 상궁: 큰 올림머리 + 비녀
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(0, -84, 46, 22, 0, 0, Math.PI * 2);
      }, '#1d1a18', 0.92);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-30, -66);
        ctx.quadraticCurveTo(0, -80, 30, -66);
        ctx.quadraticCurveTo(30, -56, 28, -50);
        ctx.quadraticCurveTo(0, -66, -28, -50);
        ctx.closePath();
      }, '#1d1a18', 0.92, 3);
      inkLine(ctx, [-60, -82, 60, -90], 4);
      ctx.fillStyle = '#d9b44a';
      ctx.beginPath();
      ctx.arc(60, -90, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'cook': // 숙수: 흰 수건 두건
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-32, -56);
        ctx.quadraticCurveTo(-32, -92, 0, -92);
        ctx.quadraticCurveTo(32, -92, 32, -56);
        ctx.closePath();
      }, '#fbf7ee', 0.95);
      inkLine(ctx, [30, -60, 46, -46, 40, -40], 3);
      break;
    case 'jeollip': // 포졸 전립: 챙 + 붉은 끈 + 깃
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(0, -66, 52, 10, 0, 0, Math.PI * 2);
      }, '#22201c', 0.9);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-22, -68);
        ctx.quadraticCurveTo(0, -104, 22, -68);
        ctx.closePath();
      }, '#22201c', 0.9);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.arc(0, -98, 8, 0, Math.PI * 2);
      }, '#c8452f', 0.95, 2);
      break;
    case 'satgat': // 뱃사공: 삿갓
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-62, -58);
        ctx.quadraticCurveTo(0, -112, 62, -58);
        ctx.quadraticCurveTo(0, -66, -62, -58);
        ctx.closePath();
      }, '#d8b56a', 0.85);
      for (let k = -2; k <= 2; k++) inkLine(ctx, [k * 9, -96, k * 22, -62], 1.5);
      break;
    case 'headband': // 나무꾼: 머리띠
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-32, -54);
        ctx.quadraticCurveTo(-30, -84, 0, -86);
        ctx.quadraticCurveTo(30, -84, 32, -54);
        ctx.closePath();
      }, '#2a1f17', 0.75);
      ctx.fillStyle = '#f2ead8';
      ctx.fillRect(-33, -64, 66, 8);
      inkLine(ctx, [32, -60, 46, -52], 3);
      break;
    case 'bandana': // 문지기: 벙거지 끈 두건
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-32, -54);
        ctx.quadraticCurveTo(-30, -90, 0, -90);
        ctx.quadraticCurveTo(30, -90, 32, -54);
        ctx.closePath();
      }, '#8a5a3a', 0.8);
      ctx.fillStyle = '#c8452f';
      ctx.fillRect(-32, -62, 64, 7);
      break;
  }
}

// ---------- 소품·배경 ----------
/** 임금 뒤 배경: 해와 달, 다섯 봉우리, 물결 (일월오봉도 느낌, 직접 단순화) */
function sunMoonPeaks(ctx, w, h) {
  ctx.save();
  const top = 150;
  // 하늘 띠
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#5f8fb0';
  ctx.fillRect(40, top, w - 80, 230);
  ctx.globalAlpha = 1;
  // 해(왼쪽, 빨강) · 달(오른쪽, 흰)
  wash(ctx, () => {
    ctx.beginPath();
    ctx.arc(110, top + 52, 26, 0, Math.PI * 2);
  }, '#d9462f', 0.9, 3);
  wash(ctx, () => {
    ctx.beginPath();
    ctx.arc(w - 110, top + 52, 26, 0, Math.PI * 2);
  }, '#f7f2e4', 0.95, 3);
  // 다섯 봉우리
  const peaks = [
    [70, 150, 120],
    [130, 200, 150],
    [w / 2, 230, 200],
    [w - 130, 200, 150],
    [w - 70, 150, 120],
  ];
  peaks.forEach(([cx, ph, pw]) => {
    wash(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(cx - pw / 2, top + 230);
      ctx.quadraticCurveTo(cx - pw * 0.15, top + 230 - ph, cx, top + 230 - ph);
      ctx.quadraticCurveTo(cx + pw * 0.15, top + 230 - ph, cx + pw / 2, top + 230);
      ctx.closePath();
    }, '#3d7a5a', 0.7, 3);
  });
  ctx.restore();
}

function prop(ctx, r, w, h) {
  const cx = w / 2;
  switch (r) {
    case 2: // 정승: 홀 (상아 판)
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(cx + 10, 300);
        ctx.lineTo(cx + 26, 300);
        ctx.lineTo(cx + 22, 430);
        ctx.lineTo(cx + 14, 430);
        ctx.closePath();
      }, '#f2e6c8', 0.95, 3);
      break;
    case 3: // 판서: 두루마리
      wash(ctx, () => ctx.rect(cx + 40, 360, 90, 46), '#f8f0dc', 0.95, 3);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(cx + 40, 383, 8, 26, 0, 0, Math.PI * 2);
        ctx.moveTo(cx + 138, 383);
        ctx.ellipse(cx + 130, 383, 8, 26, 0, 0, Math.PI * 2);
      }, '#a0522d', 0.9, 3);
      for (let k = 0; k < 3; k++) inkLine(ctx, [cx + 56, 372 + k * 11, cx + 116, 372 + k * 11], 2);
      break;
    case 4: // 장군: 칼
      inkLine(ctx, [cx + 70, 250, cx + 96, 460], 9);
      ctx.save();
      ctx.strokeStyle = '#cfd6dc';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx + 70, 250);
      ctx.lineTo(cx + 92, 430);
      ctx.stroke();
      ctx.restore();
      wash(ctx, () => ctx.rect(cx + 74, 428, 30, 8), '#d9b44a', 0.95, 3);
      break;
    case 5: // 선비: 책과 붓
      wash(ctx, () => ctx.rect(cx - 140, 420, 80, 56), '#3e6b8a', 0.75, 3);
      inkLine(ctx, [cx - 134, 430, cx - 134, 466], 2);
      inkLine(ctx, [cx + 76, 330, cx + 120, 440], 5);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(cx + 122, 448, 6, 12, -0.4, 0, Math.PI * 2);
      }, INK, 0.9, 2);
      break;
    case 6: // 화원: 붓과 매화 그림 족자
      wash(ctx, () => ctx.rect(cx - 150, 270, 70, 150), '#fbf5e6', 0.95, 3);
      inkLine(ctx, [cx - 140, 400, cx - 118, 330, cx - 96, 300], 3);
      ['#e07a8a', '#e07a8a', '#e07a8a'].forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(cx - 124 + i * 12, 340 - i * 16, 6, 0, Math.PI * 2);
        ctx.fill();
      });
      inkLine(ctx, [cx + 70, 360, cx + 120, 300], 5);
      break;
    case 7: // 상궁: 찻상
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(cx, 404, 70, 14, 0, 0, Math.PI * 2);
      }, '#8a3b2a', 0.8, 3);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(cx - 16, 400);
        ctx.quadraticCurveTo(cx - 22, 370, cx, 368);
        ctx.quadraticCurveTo(cx + 22, 370, cx + 16, 400);
        ctx.closePath();
      }, '#e9efe9', 0.95, 3);
      break;
    case 8: // 숙수: 솥과 국자
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(cx - 70, 400);
        ctx.quadraticCurveTo(cx - 70, 470, cx, 470);
        ctx.quadraticCurveTo(cx + 70, 470, cx + 70, 400);
        ctx.closePath();
      }, '#3a3530', 0.85, 4);
      wash(ctx, () => ctx.rect(cx - 82, 394, 164, 10), '#3a3530', 0.85, 3);
      inkLine(ctx, [cx + 40, 330, cx + 20, 400], 5);
      for (let k = 0; k < 3; k++) inkLine(ctx, [cx - 30 + k * 30, 382, cx - 36 + k * 30, 356, cx - 28 + k * 30, 336], 2);
      break;
    case 9: // 포졸: 육모 방망이
      inkLine(ctx, [cx + 70, 300, cx + 92, 440], 12);
      ctx.save();
      ctx.strokeStyle = '#b5874f';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx + 70, 300);
      ctx.lineTo(cx + 92, 440);
      ctx.stroke();
      ctx.restore();
      break;
    case 10: // 문지기: 창
      inkLine(ctx, [cx + 96, 160, cx + 96, 500], 6);
      ctx.save();
      ctx.strokeStyle = '#a07040';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + 96, 170);
      ctx.lineTo(cx + 96, 500);
      ctx.stroke();
      ctx.restore();
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(cx + 96, 120);
        ctx.lineTo(cx + 110, 170);
        ctx.lineTo(cx + 82, 170);
        ctx.closePath();
      }, '#cfd6dc', 0.95, 3);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(cx + 84, 172);
        ctx.quadraticCurveTo(cx + 96, 196, cx + 108, 172);
      }, '#c8452f', 0.95, 2);
      // 문 기둥
      wash(ctx, () => ctx.rect(42, 150, 26, 360), '#b3442f', 0.6, 3);
      break;
    case 11: // 뱃사공: 노와 물결
      inkLine(ctx, [cx + 110, 170, cx + 40, 470], 7);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.ellipse(cx + 46, 455, 16, 40, -0.23, 0, Math.PI * 2);
      }, '#a07040', 0.85, 3);
      ctx.save();
      ctx.strokeStyle = '#2b7c9e';
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 4;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        const yy = 500 + k * 14;
        ctx.moveTo(60, yy);
        for (let x = 60; x < w - 60; x += 30) ctx.quadraticCurveTo(x + 7, yy - 8, x + 15, yy), ctx.quadraticCurveTo(x + 22, yy + 8, x + 30, yy);
        ctx.stroke();
      }
      ctx.restore();
      break;
    case 12: // 나무꾼: 도끼와 나뭇단
      for (let k = 0; k < 4; k++) wash(ctx, () => ctx.rect(56 + k * 10, 300 + k * 4, 14, 190 - k * 8), '#9b6b3e', 0.8, 3);
      inkLine(ctx, [56, 380, 104, 380], 3);
      inkLine(ctx, [cx + 92, 300, cx + 70, 470], 7);
      wash(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(cx + 88, 296);
        ctx.lineTo(cx + 128, 286);
        ctx.quadraticCurveTo(cx + 132, 312, cx + 120, 330);
        ctx.lineTo(cx + 86, 318);
        ctx.closePath();
      }, '#cfd6dc', 0.95, 3);
      break;
  }
}

const LOOK = {
  1: { robe: '#c8452f', hat: 'crown', badge: '#d9b44a', belt: '#d9b44a' },
  2: { robe: '#8e3b46', hat: 'samo', badge: '#3d6b8a', belt: '#d9b44a', beard: true },
  3: { robe: '#2f6fa8', hat: 'samo', badge: '#c8452f', belt: '#e8e0c8' },
  4: { robe: '#6b7a3a', hat: 'helmet', belt: '#7a4a2a', beard: true },
  5: { robe: '#e9e4d6', hat: 'gat', belt: '#3e6b8a' },
  6: { robe: '#5f8a9a', hat: 'beret', belt: '#c77d2e' },
  7: { robe: '#2f6a5a', hat: 'lady', belt: '#b8507a' },
  8: { robe: '#d9cfb5', hat: 'cook', belt: '#8a6a3c' },
  9: { robe: '#3d3f45', hat: 'jeollip', belt: '#c8452f' },
  10: { robe: '#8a6a4a', hat: 'bandana', belt: '#4b3a2a' },
  11: { robe: '#6f98a8', hat: 'satgat', belt: '#2b5a6e' },
  12: { robe: '#a7a07a', hat: 'headband', belt: '#5a4a2a', beard: true },
};

/** 큰 숫자 + 작은 한자 (모서리) */
function corner(ctx, r, x, y, flip, w, h) {
  ctx.save();
  if (flip) {
    ctx.translate(w, h);
    ctx.rotate(Math.PI);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = `900 ${r >= 10 ? 76 : 96}px "Jua", "IBM Plex Sans KR", sans-serif`;
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#f7efdc';
  ctx.strokeText(String(r), x, y);
  ctx.fillText(String(r), x, y);
  ctx.font = `600 ${r >= 11 ? 26 : 34}px serif`;
  ctx.fillStyle = TINT[r];
  ctx.fillText(HANJA[r], x, y + 40);
  ctx.restore();
}

/** 이름 띠 + 붉은 낙관 */
function nameplate(ctx, text, w, h, color) {
  ctx.save();
  ctx.font = '600 40px "Jua", "IBM Plex Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width + 50;
  wash(ctx, () => rr(ctx, w / 2 - tw / 2, h - 132, tw, 56, 14), '#fbf6ea', 0.95, 3);
  ctx.fillStyle = INK;
  ctx.fillText(text, w / 2, h - 103);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;
  rr(ctx, w / 2 + tw / 2 - 18, h - 150, 30, 30, 4);
  ctx.fill();
  ctx.restore();
}

// ---------- 그림 카드 시트 (4×3칸, 두 장 모두 같은 배치) ----------
// img/cards.webp: 도깨비·1~11 · img/cards-woodcutter.webp: 마지막 칸이 12 나무꾼
// 칸 위치는 시트 픽셀로 잰 값
const SHEET_COLS = [[3, 220], [227, 446], [451, 671], [676, 892]];
const SHEET_ROWS = [[6, 396], [404, 797], [804, 1195]];
// 단계 → [시트 번호, 칸 번호(왼→오, 위→아래)]
const SHEET_CELL = { 0: [0, 0], 1: [0, 1], 2: [0, 2], 3: [0, 3], 4: [0, 4], 5: [0, 5], 6: [0, 6], 7: [0, 7], 8: [0, 8], 9: [0, 9], 10: [0, 10], 11: [0, 11], 12: [1, 11] };
const SHEET_FILES = ['../img/cards.webp', '../img/cards-woodcutter.webp'];
const sheets = [];
/** 시트 이미지를 미리 불러옴 (못 불러온 시트의 카드는 코드 그림으로) */
export async function loadSheet() {
  await Promise.all(
    SHEET_FILES.map(async (f, k) => {
      try {
        const im = new Image();
        im.src = new URL(f, import.meta.url).href;
        await im.decode();
        sheets[k] = im;
      } catch {
        sheets[k] = null;
      }
    }),
  );
}
let sheet = null;
function sheetRect(r) {
  const cell = SHEET_CELL[r];
  sheet = cell ? sheets[cell[0]] : null;
  if (!sheet) return null;
  const i = cell[1];
  const [x0, x1] = SHEET_COLS[i % 4];
  const [y0, y1] = SHEET_ROWS[Math.floor(i / 4)];
  const ins = 2;
  return [x0 + ins, y0 + ins, x1 - x0 - ins * 2, y1 - y0 - ins * 2];
}
/** 시트 그림으로 앞면: 카드 칸(2:3)에 높이를 맞추고 양옆은 한지 바탕 */
function drawFromSheet(ctx, r, w, h) {
  const rc = sheetRect(r);
  if (!rc) return false;
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(0, 0, w, h);
  const s = h / rc[3];
  const dw = rc[2] * s;
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  rr(ctx, (w - dw) / 2, 0, dw, h, 26);
  ctx.clip();
  ctx.drawImage(sheet, rc[0], rc[1], rc[2], rc[3], (w - dw) / 2, 0, dw, h);
  ctx.restore();
  return true;
}

export function drawFace(ctx, r, w = CW, h = CH) {
  if (drawFromSheet(ctx, r, w, h)) return;
  hanji(ctx, w, h, 11 + r * 7);
  border(ctx, r, 10, 10, w - 20, h - 20);
  if (r === JOKER) return drawGoblin(ctx, w, h);
  if (r === 1) sunMoonPeaks(ctx, w, h);
  // 바닥 그림자 담채
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = TINT[r];
  ctx.beginPath();
  ctx.ellipse(w / 2, 488, 120, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const front = r === 3 || r === 5 || r === 7 || r === 8; // 몸 앞에 드는 소품
  if (!front) prop(ctx, r, w, h);
  person(ctx, { ...LOOK[r], x: w / 2, y: 320, s: 1.12 });
  if (front) prop(ctx, r, w, h);
  if (r === 2 || r === 4 || r === 9) {
    // 홀·칼·방망이를 쥔 손
    wash(ctx, () => {
      ctx.beginPath();
      ctx.ellipse(w / 2 + (r === 2 ? 18 : 76), r === 2 ? 410 : 360, 12, 10, 0, 0, Math.PI * 2);
    }, '#f6d9b8', 0.95, 3);
  }
  corner(ctx, r, 66, 112, false, w, h);
  corner(ctx, r, 66, 112, true, w, h);
  nameplate(ctx, RANK_NAME[r], w, h, TINT[r]);
}

/** 도깨비: 동글동글 귀여운 한 뿔 도깨비 + 방망이 */
function drawGoblin(ctx, w, h) {
  const cx = w / 2;
  // 구름 바탕
  ctx.save();
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = '#9fd3c7';
  [[cx - 90, 470, 60], [cx + 80, 480, 70], [cx, 500, 80]].forEach(([x, y, r]) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
  // 방망이
  wash(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(cx + 70, 420);
    ctx.lineTo(cx + 130, 230);
    ctx.quadraticCurveTo(cx + 160, 220, cx + 160, 250);
    ctx.lineTo(cx + 90, 430);
    ctx.closePath();
  }, '#c58a4a', 0.9);
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = '#e9d27a';
    ctx.beginPath();
    ctx.arc(cx + 132 + k * 3, 260 + k * 32, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  // 몸
  wash(ctx, () => {
    ctx.beginPath();
    ctx.ellipse(cx - 10, 400, 100, 92, 0, 0, Math.PI * 2);
  }, '#6fbfa8', 0.85, 5);
  // 호피 무늬 바지
  wash(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(cx - 98, 420);
    ctx.quadraticCurveTo(cx - 10, 450, cx + 80, 420);
    ctx.quadraticCurveTo(cx + 70, 492, cx - 10, 494);
    ctx.quadraticCurveTo(cx - 90, 492, cx - 98, 420);
  }, '#f0b84a', 0.9, 4);
  ctx.fillStyle = INK;
  [[-60, 455], [-20, 470], [20, 460], [50, 448], [-40, 480]].forEach(([dx, y]) => {
    ctx.beginPath();
    ctx.ellipse(cx + dx, y, 7, 4, 0.4, 0, Math.PI * 2);
    ctx.fill();
  });
  // 머리
  wash(ctx, () => {
    ctx.beginPath();
    ctx.arc(cx - 10, 270, 82, 0, Math.PI * 2);
  }, '#7fcfb6', 0.9, 5);
  // 뿔
  wash(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(cx - 32, 196);
    ctx.quadraticCurveTo(cx - 14, 130, cx + 4, 120);
    ctx.quadraticCurveTo(cx + 6, 160, cx + 14, 194);
    ctx.closePath();
  }, '#f3e3b0', 0.95, 4);
  // 곱슬 머리
  for (let k = 0; k < 5; k++) {
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx - 70 + k * 30, 205 + Math.abs(k - 2) * 8, 12, Math.PI, Math.PI * 2.2);
    ctx.stroke();
    ctx.restore();
  }
  // 큰 눈
  [[-40, 268], [20, 268]].forEach(([dx, y]) => {
    wash(ctx, () => {
      ctx.beginPath();
      ctx.ellipse(cx + dx, y, 20, 24, 0, 0, Math.PI * 2);
    }, '#ffffff', 1, 4);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(cx + dx + 4, y + 4, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx + dx + 8, y - 1, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });
  // 볼·웃는 입·송곳니
  ctx.fillStyle = 'rgba(240,120,120,0.5)';
  ctx.beginPath();
  ctx.ellipse(cx - 68, 300, 12, 8, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 48, 300, 12, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  wash(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(cx - 40, 306);
    ctx.quadraticCurveTo(cx - 10, 346, cx + 20, 306);
    ctx.closePath();
  }, '#b8434a', 0.9, 4);
  wash(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(cx - 30, 308);
    ctx.lineTo(cx - 24, 322);
    ctx.lineTo(cx - 18, 308);
    ctx.moveTo(cx + 2, 308);
    ctx.lineTo(cx + 8, 322);
    ctx.lineTo(cx + 14, 308);
  }, '#ffffff', 1, 2);
  // 손
  wash(ctx, () => {
    ctx.beginPath();
    ctx.arc(cx + 80, 410, 18, 0, Math.PI * 2);
  }, '#7fcfb6', 0.95, 4);
  // 모서리: 숫자 대신 '도' + 아무 단계
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = TINT[0];
  ctx.font = '900 80px "Jua", sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#f7efdc';
  ctx.strokeText('★', 66, 108);
  ctx.fillText('★', 66, 108);
  ctx.translate(w, h);
  ctx.rotate(Math.PI);
  ctx.strokeText('★', 66, 108);
  ctx.fillText('★', 66, 108);
  ctx.restore();
  nameplate(ctx, '도깨비 · 아무 단계', w, h, TINT[0]);
}

/** 뒷면: 단청 무늬 (초록 바탕 + 붉은 띠 + 연꽃 머리초) */
export function drawBack(ctx, w = CW, h = CH) {
  ctx.fillStyle = '#2f6b5a';
  ctx.fillRect(0, 0, w, h);
  const bands = ['#b3442f', '#f2e3c0', '#2f4f8a', '#f2e3c0', '#d98a2e'];
  bands.forEach((c, i) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = 10;
    rr(ctx, 18 + i * 12, 18 + i * 12, w - 36 - i * 24, h - 36 - i * 24, 24 - i * 3);
    ctx.stroke();
  });
  const cx = w / 2;
  const cy = h / 2;
  // 연꽃 머리초 (겹 꽃잎)
  const ring = (n, R, r1, col, rot = 0) => {
    for (let k = 0; k < n; k++) {
      const a = rot + (k / n) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#1e2a24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, r1 * 0.55, r1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  };
  ring(12, 112, 34, '#2f4f8a');
  ring(12, 84, 28, '#f2e3c0', Math.PI / 12);
  ring(8, 52, 24, '#b3442f');
  ctx.fillStyle = '#e8b84a';
  ctx.strokeStyle = '#1e2a24';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 위아래 작은 꽃
  [[cx, 120], [cx, h - 120]].forEach(([x, y]) => {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.fillStyle = k % 2 ? '#f2e3c0' : '#b3442f';
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * 18, y + Math.sin(a) * 18, 10, 16, a + Math.PI / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e8b84a';
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
  });
  // 가는 흰 선 무늬 (단청의 휘)
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    rr(ctx, 90 + k * 6, 90 + k * 6, w - 180 - k * 12, h - 180 - k * 12, 30);
    ctx.stroke();
  }
}

let atlasCanvas = null;
/** 아틀라스 한 장 (4×4칸): 칸 번호 = 단계(0 도깨비 … 12) · 13 뒷면 */
export function buildAtlas() {
  if (atlasCanvas) return atlasCanvas;
  const c = document.createElement('canvas');
  c.width = CW * COLS;
  c.height = CH * ROWS;
  const ctx = c.getContext('2d');
  for (let i = 0; i <= BACK; i++) {
    ctx.save();
    ctx.translate((i % COLS) * CW, Math.floor(i / COLS) * CH);
    ctx.beginPath();
    ctx.rect(0, 0, CW, CH);
    ctx.clip();
    if (i === BACK) drawBack(ctx);
    else drawFace(ctx, i);
    ctx.restore();
  }
  atlasCanvas = c;
  return c;
}

/** 칸의 UV 범위 (three.js: v는 아래가 0) */
export function cellUV(i) {
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  const pad = 2 / (CW * COLS);
  return { u0: col / COLS + pad, u1: (col + 1) / COLS - pad, v0: 1 - (row + 1) / ROWS + pad, v1: 1 - row / ROWS - pad };
}

const urlCache = new Map();
/** HTML용 작은 카드 그림 (규칙 설명·결과 창) */
export function cardImg(r, w = 110) {
  const key = r + ':' + w;
  if (urlCache.has(key)) return urlCache.get(key);
  const atlas = buildAtlas();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.round((w * CH) / CW);
  const i = r === 'back' ? BACK : r;
  c.getContext('2d').drawImage(atlas, (i % COLS) * CW, Math.floor(i / COLS) * CH, CW, CH, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/png');
  urlCache.set(key, url);
  return url;
}
