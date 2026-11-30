// 공용 HTML 오버레이 도우미: 화면 전환, 토스트, 배너, 모달, 컨페티
// 페이지에 #modal(#modal-title, #modal-body, #modal-actions), #toast, #banner, #confetti 가 있어야 함

export const $ = (s) => document.querySelector(s);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('is-active', s.id === id));
  const first = id && document.getElementById(id)?.querySelector('button, input');
  first?.focus({ preventScroll: true });
}

let toastTimer;
export function toast(msg, ms = 1800) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function banner(text) {
  const el = $('#banner');
  el.textContent = text;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

/** buttons: [{label, value, primary}] → 누른 버튼의 value로 resolve */
export function modal({ title, html, buttons = [{ label: '확인', value: true, primary: true }], opaque = false }) {
  return new Promise((resolve) => {
    const m = $('#modal');
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = html;
    const actions = $('#modal-actions');
    actions.innerHTML = '';
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.className = `btn${b.primary ? ' primary' : ''}`;
      btn.textContent = b.label;
      btn.addEventListener('click', () => {
        m.hidden = true;
        resolve(b.value);
      });
      actions.appendChild(btn);
    }
    m.classList.toggle('is-opaque', opaque);
    m.hidden = false;
    actions.querySelector('.primary, button')?.focus({ preventScroll: true });
  });
}

export function closeModal() {
  $('#modal').hidden = true;
}

// 한 번에 한 번만 돌고, 끝나면 캔버스 전체(실제 픽셀 크기)를 지움.
// 휴대폰은 주소창이 숨거나 나타나고 화면이 돌아가면 innerWidth/innerHeight가 바뀌어서,
// 예전처럼 CSS 크기로 지우면 캔버스 아래·옆에 조각이 남았음 → 픽셀 크기로 지우고, 시간 안전장치도 둠.
let confettiRun = null;
function confettiClear() {
  const c = document.getElementById('confetti');
  if (confettiRun) {
    cancelAnimationFrame(confettiRun.raf);
    clearTimeout(confettiRun.timer);
    confettiRun = null;
  }
  if (!c) return;
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
}
export { confettiClear };
if (typeof window !== 'undefined') {
  // 화면 회전·크기 바뀜·탭 복귀 때 남은 조각 정리 (돌고 있지 않을 때만 지움)
  const tidy = () => !confettiRun && confettiClear();
  addEventListener('resize', tidy);
  addEventListener('orientationchange', tidy);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (confettiRun && performance.now() > confettiRun.stop) confettiClear();
    else tidy();
  });
}
export function confetti(sec = 3, colors = ['#ffd84d', '#d9486a', '#2563eb', '#15803d', '#ffffff']) {
  const c = document.getElementById('confetti');
  if (!c) return;
  confettiClear();
  const ctx = c.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = innerWidth;
  const H = innerHeight;
  c.width = W * dpr;
  c.height = H * dpr;
  const parts = Array.from({ length: 160 }, () => ({
    x: Math.random() * W,
    y: -20 - Math.random() * H * 0.5,
    vx: (Math.random() - 0.5) * 2,
    vy: 2 + Math.random() * 3,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    w: 6 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const end = performance.now() + sec * 1000;
  const run = { stop: end + 2500, raf: 0, timer: 0 };
  confettiRun = run;
  // 안전장치: 프레임이 멈춰도(백그라운드·저전력) 정한 시간 뒤엔 반드시 지움
  run.timer = setTimeout(() => confettiRun === run && confettiClear(), sec * 1000 + 3000);
  const frame = (now) => {
    if (confettiRun !== run) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let alive = false;
    for (const p of parts) {
      p.x += p.vx + Math.sin(now / 400 + p.r) * 0.6;
      p.y += p.vy;
      p.r += p.vr;
      if (p.y > H + 20 && now < end) p.y = -20;
      if (p.y < H + 20) alive = true;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)));
      ctx.restore();
    }
    if (now < run.stop && (alive || now < end)) run.raf = requestAnimationFrame(frame);
    else confettiClear();
  };
  run.raf = requestAnimationFrame(frame);
}

/** 모든 버튼 클릭에 소리 */
export function bindClickSounds(play) {
  document.addEventListener('click', (e) => {
    if (e.target.closest('.btn, .icon-btn, .seg label')) play();
  });
}

/**
 * 지금 차례 표시(공용): el에 .is-turn을 붙이거나 뗌. mine이면 노란빛(.is-mine), 아니면 흰빛.
 * 깜빡임·움직임 줄이기 처리는 shared/turn.css가 맡음.
 */
export function markTurn(el, on, mine = false) {
  if (!el) return;
  el.classList.toggle('is-turn', !!on);
  el.classList.toggle('is-mine', !!on && !!mine);
}
