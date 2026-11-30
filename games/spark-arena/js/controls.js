// 조작: 모바일(왼쪽 아무 데나 = 떠다니는 조이스틱, 오른쪽 공격·필살기 버튼) + PC(WASD, 마우스 조준·클릭, E/우클릭 필살기)
// 버튼: 톡 누르면 자동 조준, 끌면 수동 조준(조준선), 가운데로 되돌려 놓고 떼면 취소.
// 손가락마다 pointerId로 따로 추적 → 이동하면서 쏘기(멀티터치) 가능.

const DEAD = 16; // 이 거리(px) 안에서 떼면 '톡' = 자동 조준
const JOY_R = 56;
const AIM_R = 80; // 조준 조이스틱: 이만큼 끌면 사거리 끝

export class Controls {
  constructor(root, stage) {
    this.stage = stage;
    this.move = { x: 0, y: 0 };
    this.aim = null; // { kind, ax, ay } 조준 중 미리보기
    this.onFire = null; // (kind, vec|null) vec=null이면 자동 조준
    this.getMe = null; // () => {x,y} 내 위치 (마우스 조준용)
    this.getRange = null; // (kind) => 칸
    this.keys = new Set();
    this.mouse = null;
    this.enabled = false;
    root.insertAdjacentHTML(
      'beforeend',
      `<div class="sa-controls" id="sa-controls">
        <div class="sa-joy" id="sa-joy" hidden><div class="sa-joy-knob" id="sa-joy-knob"></div></div>
        <div class="sa-joy sa-aimjoy" id="sa-aimjoy" hidden><div class="sa-joy-knob" id="sa-aimknob"></div></div>
        <button class="sa-btn sa-super" id="sa-super" aria-label="필살기"><span class="sa-super-fill" id="sa-super-fill"></span><b>필살</b></button>
        <button class="sa-btn sa-fire" id="sa-fire" aria-label="공격"><b>공격</b></button>
      </div>`,
    );
    this.el = root.querySelector('#sa-controls');
    this.joy = root.querySelector('#sa-joy');
    this.knob = root.querySelector('#sa-joy-knob');
    this.aimJoy = root.querySelector('#sa-aimjoy');
    this.aimKnob = root.querySelector('#sa-aimknob');
    this.btns = { attack: root.querySelector('#sa-fire'), super: root.querySelector('#sa-super') };
    this.touch = { joy: null, attack: null, super: null };
    this.bind();
  }

  setEnabled(on) {
    this.enabled = on;
    this.el.hidden = !on;
    if (!on) {
      this.move = { x: 0, y: 0 };
      this.aim = null;
      this.keys.clear();
      this.joy.hidden = true;
      this.aimJoy.hidden = true;
      this.touch = { joy: null, attack: null, super: null };
    }
  }

  setSuper(charge, ready) {
    this.btns.super.classList.toggle('ready', ready);
    this.el.querySelector('#sa-super-fill').style.transform = `scaleY(${charge})`;
  }

  bind() {
    const canvasHost = this.stage.container;
    // --- 조이스틱: 화면 왼쪽 55% 아무 데나 ---
    canvasHost.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') return this.mouseDown(e);
      if (e.clientX > innerWidth * 0.55 || this.touch.joy) return;
      this.touch.joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
      this.joy.hidden = false;
      this.joy.style.left = e.clientX + 'px';
      this.joy.style.top = e.clientY + 'px';
      this.knob.style.transform = 'translate(-50%,-50%)';
      canvasHost.setPointerCapture?.(e.pointerId);
    });
    canvasHost.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        this.mouse = { x: e.clientX, y: e.clientY };
        return;
      }
      const j = this.touch.joy;
      if (!j || j.id !== e.pointerId) return;
      let dx = e.clientX - j.x0;
      let dy = e.clientY - j.y0;
      const l = Math.hypot(dx, dy);
      if (l > JOY_R) {
        // 손가락이 멀리 가면 받침도 따라감
        j.x0 += (dx * (l - JOY_R)) / l;
        j.y0 += (dy * (l - JOY_R)) / l;
        this.joy.style.left = j.x0 + 'px';
        this.joy.style.top = j.y0 + 'px';
        dx = e.clientX - j.x0;
        dy = e.clientY - j.y0;
      }
      this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      const k = Math.min(1, Math.hypot(dx, dy) / JOY_R);
      const a = Math.atan2(dy, dx);
      this.move = k < 0.15 ? { x: 0, y: 0 } : { x: Math.cos(a) * Math.min(1, k * 1.3), y: Math.sin(a) * Math.min(1, k * 1.3) };
    });
    const endJoy = (e) => {
      const j = this.touch.joy;
      if (!j || j.id !== e.pointerId) return;
      this.touch.joy = null;
      this.joy.hidden = true;
      this.move = { x: 0, y: 0 };
    };
    canvasHost.addEventListener('pointerup', (e) => (e.pointerType === 'mouse' ? this.mouseUp(e) : endJoy(e)));
    canvasHost.addEventListener('pointercancel', endJoy);
    canvasHost.addEventListener('contextmenu', (e) => e.preventDefault());

    // --- 공격·필살기 버튼 ---
    for (const kind of ['attack', 'super']) {
      const b = this.btns[kind];
      b.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          b.setPointerCapture(e.pointerId);
        } catch {}
        this.touch[kind] = { id: e.pointerId, x0: e.clientX, y0: e.clientY, far: false, dx: 0, dy: 0 };
        b.classList.add('held');
        // 오른쪽 조준 조이스틱: 버튼 가운데에 받침이 뜨고 손잡이가 손가락을 따라감
        const r = b.getBoundingClientRect();
        this.aimJoy.style.left = r.left + r.width / 2 + 'px';
        this.aimJoy.style.top = r.top + r.height / 2 + 'px';
        this.aimJoy.classList.toggle('sup', kind === 'super');
        this.aimKnob.style.transform = 'translate(-50%,-50%)';
        this.aimJoy.hidden = false;
      });
      b.addEventListener('pointermove', (e) => {
        const t = this.touch[kind];
        if (!t || t.id !== e.pointerId) return;
        t.dx = e.clientX - t.x0;
        t.dy = e.clientY - t.y0;
        const l = Math.hypot(t.dx, t.dy);
        if (l > DEAD) t.far = true;
        const kl = Math.min(l, AIM_R) / (l || 1);
        this.aimKnob.style.transform = `translate(calc(-50% + ${t.dx * kl}px), calc(-50% + ${t.dy * kl}px))`;
        this.aimJoy.classList.toggle('cancel', l <= DEAD && t.far);
        if (l > DEAD) {
          const range = this.getRange?.(kind) || 6;
          const k = Math.min(1, l / AIM_R);
          this.aim = { kind, ax: (t.dx / l) * range * Math.max(0.25, k), ay: (t.dy / l) * range * Math.max(0.25, k) };
        } else this.aim = t.far ? { kind, cancel: true } : null;
      });
      const up = (e) => {
        const t = this.touch[kind];
        if (!t || t.id !== e.pointerId) return;
        this.touch[kind] = null;
        b.classList.remove('held');
        this.aimJoy.hidden = true;
        this.aimJoy.classList.remove('cancel');
        const l = Math.hypot(t.dx, t.dy);
        const aim = this.aim;
        this.aim = null;
        if (e.type === 'pointercancel') return;
        if (l <= DEAD && !t.far) this.onFire?.(kind, null);
        else if (l > DEAD && aim && !aim.cancel) this.onFire?.(kind, { x: aim.ax, y: aim.ay });
        // 끌었다가 가운데로 돌아와서 떼면 취소
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    }

    // --- 키보드 ---
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === 'e' || k === ' ') {
        e.preventDefault();
        this.fireAtMouse('super');
      }
      this.keyMove();
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
      this.keyMove();
    });
    addEventListener('blur', () => {
      this.keys.clear();
      this.keyMove();
    });
  }

  keyMove() {
    if (this.touch.joy) return;
    const K = this.keys;
    const x = (K.has('d') || K.has('arrowright') ? 1 : 0) - (K.has('a') || K.has('arrowleft') ? 1 : 0);
    const y = (K.has('s') || K.has('arrowdown') ? 1 : 0) - (K.has('w') || K.has('arrowup') ? 1 : 0);
    const l = Math.hypot(x, y) || 1;
    this.move = { x: x / l, y: y / l };
  }

  mouseVec() {
    const me = this.getMe?.();
    if (!me || !this.mouse) return null;
    const g = this.stage.toGround(this.mouse.x, this.mouse.y);
    return g ? { x: g.x - me.x, y: g.y - me.y } : null;
  }
  fireAtMouse(kind) {
    this.onFire?.(kind, this.mouseVec());
  }
  mouseDown(e) {
    this.mouse = { x: e.clientX, y: e.clientY };
    this.mouseHeld = e.button === 2 ? 'super' : 'attack';
  }
  mouseUp(e) {
    if (!this.mouseHeld) return;
    const kind = this.mouseHeld;
    this.mouseHeld = null;
    this.mouse = { x: e.clientX, y: e.clientY };
    this.fireAtMouse(kind);
  }

  /** 매 프레임: PC는 마우스 위치로 조준 미리보기 */
  update() {
    if (!this.enabled) return;
    if (!this.touch.attack && !this.touch.super && this.mouse && matchMedia('(pointer: fine)').matches) {
      const v = this.mouseVec();
      this.aim = v ? { kind: this.mouseHeld || 'attack', ax: v.x, ay: v.y, soft: !this.mouseHeld } : null;
    }
  }
}
