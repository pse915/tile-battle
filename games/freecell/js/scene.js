// 프리셀 3D: 위에서 내려다보는 초록 천 테이블. 윗줄 왼쪽 4칸 프리셀, 오른쪽 4칸 홈, 아래 세로 줄 8개
// 화면 비율에 맞춰 판 깊이와 카메라 거리를 계산해서 휴대폰 세로·가로, 태블릿, PC에서 모두 꽉 차게 보여 줌
import { TableStage, THREE, canvasTexture, roundRect, toonMat } from '../../../shared/table3d.js';
import { tween, ease } from '../../../shared/anim.js';
import { suitIcon, SUIT_HEX } from '../../one-card/js/cards.js';
import { RANKS, HOME, rankOf, suitOf, isRed } from './rules.js';

const W = 1;
const H = 1.4;
const T = 0.02;
const GAP = 1.13; // 줄 사이
const BOARD_W = GAP * 7 + W + 0.24;
const ROW_GAP = 0.3; // 윗줄과 세로 줄 사이
const FAN = 0.46; // 겹친 카드가 보이는 길이 (자리가 모자라면 줄어듦)
const FAN_TALL = 0.62; // 세로 화면은 자리가 남으니 더 길게
const INK = '#1f3550';
const SUIT_KEY = ['c', 'd', 'h', 's'];
const colX = (i) => (i - 3.5) * GAP;

function drawFace(ctx, w, h, c) {
  const r = rankOf(c);
  const suit = SUIT_KEY[suitOf(c)];
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, w, h);
  roundRect(ctx, 7, 7, w - 14, h - 14, 22);
  ctx.fillStyle = '#fffaf0';
  ctx.fill();
  // 겹쳐 놓아도 보이는 윗부분: 큰 숫자와 무늬
  ctx.font = `${r === 9 ? 80 : 92}px Jua, "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = SUIT_HEX[suit];
  ctx.fillText(RANKS[r], 62, 58);
  suitIcon(ctx, suit, w - 62, 54, 33);
  if (r < 10) {
    suitIcon(ctx, suit, w / 2, h * 0.63, r === 0 ? 84 : 62);
    return;
  }
  // J·Q·K: 옅은 방패 안에 왕관(K) · 꽃관(Q) · 깃털 모자(J)
  const cx = w / 2;
  roundRect(ctx, 40, 112, w - 80, h - 148, 26);
  ctx.fillStyle = isRed(c) ? '#ffe0e2' : '#dfe8f5';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fillStyle = '#ffd84d';
  ctx.beginPath();
  if (r === 12) {
    [[-50, 40], [-58, -16], [-27, 8], [0, -30], [27, 8], [58, -16], [50, 40]].forEach(([x, y]) => ctx.lineTo(cx + x, 178 + y));
  } else if (r === 11) {
    ctx.moveTo(cx - 52, 212);
    for (let i = 0; i < 4; i++) ctx.arc(cx - 39 + i * 26, 182, 14, Math.PI, 0);
    ctx.lineTo(cx + 52, 212);
  } else {
    ctx.moveTo(cx - 54, 212);
    ctx.quadraticCurveTo(cx - 40, 160, cx + 6, 164);
    ctx.quadraticCurveTo(cx + 30, 132, cx + 56, 142);
    ctx.quadraticCurveTo(cx + 46, 176, cx + 36, 182);
    ctx.lineTo(cx + 54, 212);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  suitIcon(ctx, suit, cx, 258, 30);
}

function drawSlot(ctx, w, h, suit) {
  roundRect(ctx, 6, 6, w - 12, h - 12, 24);
  ctx.fillStyle = suit == null ? 'rgba(10,40,28,.22)' : 'rgba(10,40,28,.38)';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = suit == null ? 'rgba(226,244,220,.5)' : 'rgba(255,216,77,.75)';
  ctx.stroke();
  if (suit != null) {
    ctx.globalAlpha = 0.5;
    suitIcon(ctx, SUIT_KEY[suit], w / 2, h / 2, 60);
  }
}

function drawFelt(ctx, w, h) {
  ctx.fillStyle = '#3c8263';
  ctx.fillRect(0, 0, w, h);
  // 마름모 누빔 무늬
  ctx.strokeStyle = 'rgba(20,70,48,.28)';
  ctx.lineWidth = 3;
  for (let x = -h; x < w + h; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.moveTo(x, 0);
    ctx.lineTo(x - h, h);
    ctx.stroke();
  }
}

/** 모서리가 둥근 납작한 카드 (앞면 그림 + 옆면, 그리기 2번) */
function cardGeometry() {
  const s = new THREE.Shape();
  const r = 0.1;
  const x = W / 2;
  const y = H / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  const geo = new THREE.ExtrudeGeometry(s, { depth: T * 0.9, bevelEnabled: false, curveSegments: 4 });
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H + 0.5);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export class FreeCellStage extends TableStage {
  constructor(container) {
    super(container, {
      bg: 0x1d4a3a,
      floor: 0x173c2f,
      rim: 0x8a5a36,
      toon: true,
      tableW: 11.6,
      tableD: 26,
      drawFelt,
      camera: { land: [0, 14, 4], port: [0, 18, 4] },
    });
    this.scene.fog = null; // 세로 화면에서는 카메라가 멀어서 안개가 끼면 흐려 보임
    this.margin = { top: 70, bottom: 78, left: 8, right: 8 };
    this.depth = 7;
    this.maxFan = FAN;
    this.t = 0;
    this.onResize = () => this.fit();
    this.build();
    this.bindDrag();
    this.frame.add((dt) => this.tick(dt));
  }

  build() {
    const geo = cardGeometry();
    const side = toonMat(0xd8c9a8);
    this.cards = Array.from({ length: 52 }, (_, c) => {
      const face = toonMat(0xffffff, { map: canvasTexture('fc-' + c, (ctx, w, h) => drawFace(ctx, w, h, c), 240, 336) });
      const m = new THREE.Mesh(geo, [face, side]);
      m.castShadow = m.receiveShadow = true;
      m.visible = false;
      m.userData = { c, token: 0, to: null };
      this.group.add(m);
      return m;
    });
    const plane = new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2);
    const slot = (key, suit) => {
      const map = canvasTexture(key, (ctx, w, h) => drawSlot(ctx, w, h, suit), 240, 336);
      const m = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
      this.group.add(m);
      return m;
    };
    // 0~7 세로 줄, 8~11 프리셀, 12~15 홈
    this.slots = Array.from({ length: 16 }, (_, i) => (i < 12 ? slot('fc-slot', null) : slot('fc-home' + (i - 12), i - 12)));
    const ring = canvasTexture(
      'fc-ring',
      (ctx, w, h) => {
        roundRect(ctx, 11, 11, w - 22, h - 22, 28);
        ctx.lineWidth = 18;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      },
      240,
      336,
    );
    const big = new THREE.PlaneGeometry(W + 0.1, H + 0.1).rotateX(-Math.PI / 2);
    this.rings = Array.from({ length: 16 }, () => {
      const m = new THREE.Mesh(big, new THREE.MeshBasicMaterial({ map: ring, color: 0xffd84d, transparent: true, depthWrite: false }));
      m.visible = false;
      m.renderOrder = 2;
      this.group.add(m);
      return m;
    });
  }

  setQuality(q) {
    super.setQuality(q);
    // 카드 글자가 작아서, 낮음에서도 해상도는 넉넉하게 (그림자·계단 줄이기는 꺼진 그대로라 가벼움)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.resize();
  }

  // ---------- 화면 맞추기 ----------
  setMargin(m) {
    Object.assign(this.margin, m);
    this.fit();
  }

  fit() {
    const w = this.container.clientWidth || innerWidth;
    const h = this.container.clientHeight || innerHeight;
    const m = this.margin;
    const aw = Math.max(80, w - m.left - m.right);
    const ah = Math.max(80, h - m.top - m.bottom);
    this.depth = Math.min(12.5, Math.max(6.6, (BOARD_W * ah) / aw));
    // 세로 화면은 거의 똑바로 내려다봄 (기울이면 윗줄이 좁아져 카드가 작아짐)
    const tilt = w < h ? 0.05 : 0.17;
    this.maxFan = w < h ? FAN_TALL : FAN;
    const cam = this.camera;
    const keep = cam.position.clone();
    const keepQ = cam.quaternion.clone();
    const target = new THREE.Vector3(0, 0, 0);
    const v = new THREE.Vector3();
    let d = 16;
    for (let k = 0; k < 40; k++) {
      cam.position.set(target.x, Math.cos(tilt) * d, target.z + Math.sin(tilt) * d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      let x0 = 1e9;
      let x1 = -1e9;
      let y0 = 1e9;
      let y1 = -1e9;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          v.set((sx * BOARD_W) / 2, 0, (sz * this.depth) / 2).project(cam);
          const px = (v.x * 0.5 + 0.5) * w;
          const py = (-v.y * 0.5 + 0.5) * h;
          x0 = Math.min(x0, px);
          x1 = Math.max(x1, px);
          y0 = Math.min(y0, py);
          y1 = Math.max(y1, py);
        }
      target.x += (((x0 + x1) / 2 - (m.left + aw / 2)) * BOARD_W) / (x1 - x0);
      target.z += ((y0 - m.top) * this.depth) / (y1 - y0); // 남는 자리는 아래로
      d *= Math.max((x1 - x0) / aw, (y1 - y0) / ah);
    }
    this.camBase = new THREE.Vector3(target.x, Math.cos(tilt) * d, target.z + Math.sin(tilt) * d);
    this.camTarget = target;
    cam.position.copy(keep);
    cam.quaternion.copy(keepQ);
    if (!this.titleMode) this.snapCamera();
    this.slots.forEach((s, i) => s.position.copy(this.slotPos(i)).setY(0.006));
    if (this.g) this.layout(this.g, { instant: true });
  }

  /** 게임 시작 때 카메라를 바로 제자리에 */
  snapCamera() {
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(this.camTarget);
    this.camera.updateMatrixWorld();
  }

  get rowZ() {
    return -this.depth / 2 + H / 2 + 0.08;
  }
  get colZ() {
    return this.rowZ + H + ROW_GAP;
  }
  slotPos(i) {
    return i < 8 ? new THREE.Vector3(colX(i), 0, this.colZ) : new THREE.Vector3(colX(i - 8), 0, this.rowZ);
  }
  fan(n) {
    const room = this.depth / 2 - 0.08 - H / 2 - this.colZ;
    return n < 2 ? this.maxFan : Math.min(this.maxFan, room / (n - 1));
  }

  // ---------- 카드 놓기 ----------
  /** 지금 판대로 카드를 옮김. delays: 카드 → 늦게 출발할 시간(초) */
  layout(g, { instant = false, delays = null, duration = 0.2 } = {}) {
    this.g = g;
    const put = (c, x, y, z, show = true) => {
      if (this.held?.cards.includes(c)) return;
      const m = this.cards[c];
      const u = m.userData;
      const to = new THREE.Vector3(x, y + (this.lifted?.has(c) ? 0.22 : 0), z);
      if (!instant && u.to && u.to.distanceToSquared(to) < 1e-8) {
        if (show) m.visible = true;
        return;
      }
      const token = ++u.token;
      u.to = to;
      if (instant || !m.visible) {
        m.position.copy(to);
        m.visible = show;
        return;
      }
      const from = m.position.clone();
      const far = Math.hypot(to.x - from.x, to.z - from.z);
      tween({
        duration: duration + Math.min(0.14, far * 0.02),
        delay: delays?.get(c) || 0,
        ease: ease.outCubic,
        update: (k) => {
          if (u.token !== token) return;
          m.position.lerpVectors(from, to, k);
          if (far > 0.6) m.position.y += Math.sin(k * Math.PI) * 0.5 + (k ? (1 - k) * 0.25 : 0);
        },
        complete: () => {
          if (u.token !== token) return;
          m.position.copy(to);
          m.visible = show;
        },
      });
    };
    g.home.forEach((n, s) => {
      for (let r = 0; r < n; r++) put(r * 4 + s, colX(4 + s), 0.01 + r * 0.012, this.rowZ, r >= n - 2);
    });
    g.free.forEach((c, i) => c >= 0 && put(c, colX(i), 0.01, this.rowZ));
    g.cols.forEach((col, i) => {
      const f = this.fan(col.length);
      col.forEach((c, k) => put(c, colX(i), 0.01 + k * T, this.colZ + k * f));
    });
  }

  /** 나눠 주기: 화면 아래에서 한 장씩. ups: 나눠 주자마자 홈으로 가는 카드 */
  deal(g, ups) {
    const delays = new Map();
    let n = 0;
    for (let k = 0; k < 7; k++) g.cols.forEach((col) => col[k] != null && delays.set(col[k], n++ * 0.016));
    ups.forEach((c, i) => delays.set(c, n * 0.016 + i * 0.1));
    for (const m of this.cards) {
      const u = m.userData;
      u.token++;
      u.to = null;
      m.position.set(0, 0.3 + u.c * 0.002, this.depth / 2 + 3);
      m.visible = delays.has(u.c);
    }
    this.layout(g, { delays, duration: 0.34 });
  }

  // ---------- 표시 ----------
  /** 고른 카드를 살짝 들어 올리고 노란 빛. still이면 자리는 나중에 layout이 정함 */
  select(cards, still = false) {
    this.lifted?.forEach((c) => this.cards[c].material[0].emissive.setHex(0));
    this.lifted = cards?.length ? new Set(cards) : null;
    this.lifted?.forEach((c) => this.cards[c].material[0].emissive.setHex(0x3d2f00));
    if (this.g && !still) this.layout(this.g, { duration: 0.1 });
  }

  /** 놓을 수 있는 자리에 테두리. places: 자리 번호 목록(홈은 12+무늬), hint면 하늘색 */
  mark(places, hint = false) {
    this.rings.forEach((r, i) => {
      r.visible = places.includes(i);
      if (!r.visible) return;
      const n = i < 8 ? this.g.cols[i].length : 0;
      const p = this.slotPos(i);
      const y = i < 12 ? 0.05 + n * T : 0.05 + this.g.home[i - 12] * 0.012;
      r.position.set(p.x, y, p.z + (n > 1 ? (n - 1) * this.fan(n) : 0));
      r.material.color.setHex(hint ? 0x7be3ff : 0xffd84d);
    });
  }

  /** from~to 번 자리를 감싸는 화면 사각형 (튜토리얼 강조용) */
  rectOf(from, to = from) {
    const a = this.slotPos(from);
    const b = this.slotPos(to);
    const p = this.project(new THREE.Vector3(a.x - W / 2, 0, a.z - H / 2));
    const q = this.project(new THREE.Vector3(b.x + W / 2, 0, b.z + H / 2));
    return new DOMRect(p.x, p.y, q.x - p.x, q.y - p.y);
  }

  tick(dt) {
    this.t += dt;
    const a = 0.65 + Math.sin(this.t * 5) * 0.3;
    for (const r of this.rings) r.material.opacity = a;
    this.cascadeStep?.(dt);
  }

  // ---------- 누르기 · 끌기 ----------
  /** 화면 좌표 → 테이블 위 위치 */
  ground(e, y = 0) {
    const r = this.container.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
  }

  /** 위치 → { place, n: 누른 카드부터 끝까지 장수 } (판 밖이면 null) */
  locate(p) {
    if (!p || Math.abs(p.x) > BOARD_W / 2 + 0.2 || p.z < this.rowZ - H || p.z > this.depth / 2 + 0.6) return null;
    const i = Math.min(7, Math.max(0, Math.round(p.x / GAP + 3.5)));
    if (p.z < this.colZ - H / 2 - ROW_GAP / 2) return { place: i < 4 ? 8 + i : HOME, n: 1 };
    const len = this.g.cols[i].length;
    const k = Math.floor((p.z - this.colZ + H / 2) / this.fan(len));
    return { place: i, n: len ? len - Math.min(len - 1, Math.max(0, k)) : 0 };
  }

  bindDrag() {
    const el = this.container;
    let down = null;
    const end = (e, cancel) => {
      if (!down || e.pointerId !== down.id) return;
      const at = down.at;
      down = null;
      const held = this.held;
      this.held = null;
      if (held) {
        held.cards.forEach((c) => (this.cards[c].userData.to = null));
        // 들고 있는 첫 카드의 가운데가 있는 자리에 놓음
        const m = this.cards[held.cards[0]].position;
        this.onDrop?.(held.from, held.cards.length, cancel ? null : this.locate(new THREE.Vector3(m.x, 0, m.z)));
      } else if (!cancel) this.onTap?.(at);
    };
    el.addEventListener('pointerdown', (e) => {
      if (this.titleMode || !this.g || down || e.button) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, at: this.locate(this.ground(e)) };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* 캡처를 못 해도 누르기는 됨 */
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (!down) {
        if (e.pointerType === 'mouse' && !this.titleMode && this.g) el.style.cursor = this.locate(this.ground(e)) ? 'pointer' : '';
        return;
      }
      if (e.pointerId !== down.id) return;
      if (!this.held) {
        if (down.stuck || Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) return;
        const cards = down.at && this.canGrab?.(down.at.place, down.at.n);
        if (!cards) {
          down.stuck = true;
          return;
        }
        const p = this.ground({ clientX: down.x, clientY: down.y }, 0.7);
        const first = this.cards[cards[0]].position;
        this.held = { from: down.at.place, cards, dx: first.x - p.x, dz: first.z - p.z };
        cards.forEach((c) => this.cards[c].userData.token++);
      }
      const p = this.ground(e, 0.7);
      if (!p) return;
      const h = this.held;
      const f = h.from < 8 ? this.fan(this.g.cols[h.from].length) : 0;
      h.cards.forEach((c, k) => this.cards[c].position.set(p.x + h.dx, 0.7 + k * T, p.z + h.dz + k * f));
    });
    el.addEventListener('pointerup', (e) => end(e, false));
    el.addEventListener('pointercancel', (e) => end(e, true));
  }

  // ---------- 다 풀었을 때: 홈에서 카드가 쏟아져 통통 튀어 나감 ----------
  cascade(sec = 4.5) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
    return new Promise((resolve) => {
      const fly = [];
      const queue = [];
      for (let r = 12; r >= 0; r--) for (let s = 0; s < 4; s++) queue.push(r * 4 + s);
      const floor = this.depth / 2 - H / 2;
      let t = 0;
      let next = 0;
      for (const m of this.cards) m.visible = true;
      this.cascadeDone = resolve;
      this.cascadeStep = (dt) => {
        t += dt;
        while (queue.length && t >= next) {
          const m = this.cards[queue.shift()];
          m.userData.token++;
          m.userData.to = null;
          fly.push({ m, vx: (Math.random() < 0.72 ? -1 : 1) * (1.2 + Math.random() * 2.6), vz: -Math.random() * 2, y: 0.3 + (52 - queue.length) * 0.025 });
          next += 0.065;
        }
        for (const f of fly) {
          f.vz += 13 * dt;
          f.m.position.set(f.m.position.x + f.vx * dt, f.y, f.m.position.z + f.vz * dt);
          if (f.m.position.z > floor) {
            f.m.position.z = floor;
            f.vz *= -0.78;
          }
        }
        if (t >= sec) this.stopCascade();
      };
    });
  }
  stopCascade() {
    if (!this.cascadeStep) return;
    this.cascadeStep = null;
    if (this.g) this.layout(this.g, { instant: true });
    this.cascadeDone?.();
  }
}
