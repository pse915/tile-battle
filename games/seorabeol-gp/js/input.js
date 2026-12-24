// 조작: 키보드, 게임패드, 터치 단추
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'hand', KeyR: 'rewind', ShiftLeft: 'hand' };

export class Input {
  constructor(root, on) {
    this.k = {}; this.t = {}; this.on = on; this.steer = 0; this.auto = true; this.gas = 0; this.pg = 0; this.pad = null; this.padPrev = {};
    this.touch = matchMedia('(pointer: coarse)').matches;
    const key = (e, d) => {
      const a = KEYS[e.code];
      if (a && this.active) { this.k[a] = d; e.preventDefault(); }
      if (d && !e.repeat) { if (e.code === 'KeyC') on('camera'); if (e.code === 'Escape' || e.code === 'KeyP') on('pause'); }
    };
    addEventListener('keydown', (e) => key(e, true)); addEventListener('keyup', (e) => key(e, false));
    addEventListener('blur', () => { this.k = {}; this.t = {}; this.lift(); });
    addEventListener('touchstart', () => { if (!this.touch) { this.touch = true; on('touch'); } }, { passive: true });
    for (const el of root.querySelectorAll('[data-hold]')) {
      const a = el.dataset.hold, set = (v) => (e) => { e.preventDefault(); this.t[a] = v; el.classList.toggle('on', v); if (v) { try { el.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 */ } } };
      el.addEventListener('pointerdown', set(true)); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, set(false));
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    // 방향 패드: 손가락 위치만큼 꺾음
    const pad = root.querySelector('#steer'), knob = pad.firstElementChild;
    const move = (e) => { const r = pad.getBoundingClientRect(), x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2.3)); this.ts = x; knob.style.transform = `translateX(${x * r.width * 0.3}px)`; };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); this.tid = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 */ } move(e); });
    pad.addEventListener('pointermove', (e) => e.pointerId === this.tid && move(e));
    for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { this.tid = null; this.ts = null; knob.style.transform = ''; });
    // 가속 페달(자동 가속을 껐을 때): 위로 밀수록 세게
    const gas = root.querySelector('#gas'), fill = gas.firstElementChild;
    const press = (e) => { const r = gas.getBoundingClientRect(); this.pg = Math.max(0.08, Math.min(1, ((r.bottom - e.clientY) / r.height) * 1.3 - 0.12)); fill.style.transform = `scaleY(${this.pg})`; };
    this.lift = () => { this.gid = null; this.pg = 0; fill.style.transform = ''; gas.classList.remove('on'); };
    gas.addEventListener('pointerdown', (e) => { e.preventDefault(); this.gid = e.pointerId; try { gas.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 */ } gas.classList.add('on'); press(e); });
    gas.addEventListener('pointermove', (e) => e.pointerId === this.gid && press(e));
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) gas.addEventListener(n, (e) => e.pointerId === this.gid && this.lift());
    gas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  read(dt, out, v) {
    const { k, t } = this;
    let want = (k.right ? 1 : 0) - (k.left ? 1 : 0), brk = k.down || t.brake ? 1 : 0, hand = !!(k.hand || t.hand), rw = !!(k.rewind || t.rewind), analog = false;
    // 자판 가속: 누르고 있으면 반 초쯤에 걸쳐 끝까지, 떼면 금방 풀림. 톡톡 누르면 살살 몰 수 있음
    this.gas = brk ? 0 : Math.max(0, Math.min(1, this.gas + (k.up ? dt / 0.5 : -dt / 0.25)));
    let thr = this.gas;
    if (this.ts != null) (want = Math.sign(this.ts) * Math.abs(this.ts) ** 1.35), (analog = true);
    if (this.touch && !brk && !rw && !k.up) thr = Math.max(thr, this.auto ? 1 : this.pg);
    const g = [...(navigator.getGamepads?.() || [])].find((p) => p && p.mapping === 'standard');
    if (g) {
      const x = g.axes[0], d = Math.abs(x) < 0.09 ? 0 : Math.sign(x) * ((Math.abs(x) - 0.09) / 0.91) ** 1.4, b = (i) => g.buttons[i]?.value || 0;
      if (d) (want = d), (analog = true);
      thr = Math.max(thr, b(7)); brk = Math.max(brk, b(6)); hand ||= b(0) > 0.5; rw ||= b(3) > 0.5;
      for (const [i, n] of [[9, 'pause'], [5, 'camera']]) { if (b(i) > 0.5 && !this.padPrev[i]) this.on(n); this.padPrev[i] = b(i) > 0.5; }
    }
    // 자판은 켜짐/꺼짐뿐이라 부드럽게 이어 줌. 빠를수록 천천히 꺾음
    const rate = analog ? 14 : Math.sign(want) !== Math.sign(this.steer) && this.steer ? 7 : want ? 3.4 - Math.min(1.3, v * 0.02) : 5.5;
    const d = want - this.steer; this.steer += Math.max(-rate * dt, Math.min(rate * dt, d));
    out.steer = this.steer; out.throttle = thr; out.brake = brk; out.hand = hand; out.rewind = rw;
    return out;
  }
  reset() { this.k = {}; this.t = {}; this.steer = 0; this.ts = null; this.gas = 0; this.lift(); }
}
