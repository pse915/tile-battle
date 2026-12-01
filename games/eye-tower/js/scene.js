// 눈썰미 탑 — 3D 테이블: 가운데 탑, 내 더미, 상대 더미. 카드 그림은 캔버스로 그리고, 누른 곳의 uv로 어떤 그림인지 찾음
import { TableStage, THREE, canvasTexture, roundRect } from '../../../shared/table3d.js';
import { tween, ease, lerp } from '../../../shared/anim.js';
import { SYMBOLS, rng } from './rules.js';

const TEX = 512;
const CARD_T = 0.05;
export const SEAT_COLORS = ['#ff6b8a', '#4fa3ff', '#52c97a', '#ffb02e'];

function drawFelt(ctx, w, h) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.7);
  g.addColorStop(0, '#2f8f86');
  g.addColorStop(1, '#16564f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // 잔잔한 물결 무늬
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 3;
  for (let y = 20; y < h; y += 46) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x / 40 + y) * 6);
    ctx.stroke();
  }
}

/** 카드 한 장의 그림 배치: 겹치지 않는 원 + 크기·회전 무작위 (카드마다 고정) */
export function layoutOf(card) {
  const key = card.slice().sort((a, b) => a - b).join('.');
  const r = rng(key.split('.').reduce((h, x) => (h * 131 + Number(x) + 7) >>> 0, 2166136261));
  const n = card.length;
  const M = 34;
  let rMax = TEX * ({ 4: 0.21, 6: 0.175 }[n] || 0.148);
  for (let tries = 0; tries < 60; tries++, rMax *= 0.95) {
    const radii = card.map(() => rMax * (0.6 + r() * 0.4)).sort((a, b) => b - a);
    const out = [];
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const rad = radii[i];
      ok = false;
      for (let a = 0; a < 500; a++) {
        const x = M + rad + r() * (TEX - 2 * (M + rad));
        const y = M + rad + r() * (TEX - 2 * (M + rad));
        if (out.every((o) => Math.hypot(o.x - x, o.y - y) > o.r + rad + 8)) {
          out.push({ x, y, r: rad, rot: (r() - 0.5) * Math.PI * 1.6 });
          ok = true;
          break;
        }
      }
    }
    if (ok) return card.map((sym, i) => ({ sym, ...out[i] }));
  }
  // 마지막 수단: 격자
  const c = Math.ceil(Math.sqrt(n));
  return card.map((sym, i) => ({ sym, x: M + ((i % c) + 0.5) * ((TEX - 2 * M) / c), y: M + (Math.floor(i / c) + 0.5) * ((TEX - 2 * M) / c), r: (TEX - 2 * M) / c / 2.3, rot: 0 }));
}

function faceTexture(card, ring) {
  return canvasTexture(`et:${card.join('.')}:${ring}`, (ctx, w, h) => {
    ctx.fillStyle = ring;
    roundRect(ctx, 0, 0, w, h, 70);
    ctx.fill();
    ctx.fillStyle = '#fffdf6';
    roundRect(ctx, 12, 12, w - 24, h - 24, 60);
    ctx.fill();
    ctx.setLineDash([4, 10]);
    ctx.strokeStyle = 'rgba(40,60,70,0.25)';
    ctx.lineWidth = 3;
    roundRect(ctx, 24, 24, w - 48, h - 48, 50);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const s of layoutOf(card)) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.font = `${Math.round(s.r * 1.62)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      ctx.shadowColor = 'rgba(30,50,60,0.45)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.fillText(SYMBOLS[s.sym], 0, s.r * 0.08);
      ctx.restore();
    }
  }, TEX, TEX);
}

const backTex = () =>
  canvasTexture('et:back', (ctx, w, h) => {
    ctx.fillStyle = '#1f3b57';
    roundRect(ctx, 0, 0, w, h, 70);
    ctx.fill();
    ctx.strokeStyle = '#ffd84d';
    ctx.lineWidth = 14;
    roundRect(ctx, 30, 30, w - 60, h - 60, 50);
    ctx.stroke();
    ctx.font = '200px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('👀', w / 2, h / 2 + 10);
  }, 256, 256);

const sideMat = new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.8 });
const glowMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false });

/** 카드 메시 (+y가 앞면) */
function makeCard(size) {
  const face = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  const back = new THREE.MeshStandardMaterial({ map: backTex(), roughness: 0.6 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, CARD_T, size), [sideMat, sideMat, face, back, sideMat, sideMat]);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** 더미 하나: 쌓인 두께 + 맨 위 카드 + 빛 테두리 */
class Pile {
  constructor(stage, size, color) {
    this.size = size;
    this.root = new THREE.Group();
    this.base = new THREE.Mesh(new THREE.BoxGeometry(size * 0.98, 1, size * 0.98), [sideMat, sideMat, sideMat, sideMat, sideMat, sideMat]);
    this.base.castShadow = true;
    this.base.receiveShadow = true;
    this.root.add(this.base);
    this.card = makeCard(size);
    this.root.add(this.card);
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(size * 1.22, size * 1.22), glowMat(0x7dffb0));
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = 0.01;
    this.root.add(this.glow);
    this.color = color;
    this.count = 0;
    this.cardData = null;
    this.layout = null;
    stage.group.add(this.root);
  }
  set(card, count) {
    this.count = count;
    const h = Math.max(0.001, Math.min(count - 1, 30) * 0.035);
    this.base.scale.y = h;
    this.base.position.y = h / 2;
    this.base.visible = count > 1;
    this.card.position.y = h + CARD_T / 2;
    this.card.visible = !!card;
    this.cardData = card;
    if (card) {
      this.card.material[2].map = faceTexture(card, this.color);
      this.card.material[2].needsUpdate = true;
      this.layout = layoutOf(card);
    }
  }
  topY() {
    return this.card.position.y + this.root.position.y;
  }
  flash(color) {
    this.glow.material.color.set(color);
    return tween({ duration: 0.7, update: (k) => (this.glow.material.opacity = Math.sin(k * Math.PI) * 0.75) });
  }
  shake() {
    const x0 = this.root.position.x;
    return tween({ duration: 0.4, ease: ease.linear, update: (k) => (this.root.position.x = x0 + Math.sin(k * 30) * 0.12 * (1 - k)), complete: () => (this.root.position.x = x0) });
  }
}

export class TowerStage extends TableStage {
  constructor(el) {
    super(el, {
      bg: 0x0f2f3a,
      drawFelt,
      tableW: 15,
      tableD: 12,
      rim: 0xc48a4a,
      floor: 0x0b2129,
      exposure: 0.9,
      camera: { land: [0, 12.5, 2.6], port: [0, 14, 1.6], target: [0, 0, -0.2], portTarget: [0, 0, -0.3] },
      fitWidth: 8.6,
    });
    this.piles = { center: null, seats: [] };
    this.me = 0;
    this.n = 0;
    this.flying = new Set();
    this.mode = 'tower';
  }

  /** 새 판: 자리 수, 내 자리 */
  setup(n, me, mode) {
    this.clear();
    this.n = n;
    this.me = me;
    this.mode = mode;
    this.piles.center = new Pile(this, 3.7, '#ffd84d');
    this.piles.seats = [...Array(n).keys()].map((i) => new Pile(this, i === me ? 3.7 : mode === 'gift' ? 2.2 : 1.9, SEAT_COLORS[i]));
    this.place();
  }

  onResize() {
    this.place();
  }

  /** 화면 비율에 맞춰 배치 */
  place() {
    if (!this.piles.center) return;
    const port = this.portrait;
    const opp = [...Array(this.n).keys()].filter((i) => i !== this.me);
    const c = this.piles.center.root.position;
    const m = this.piles.seats[this.me].root.position;
    if (port) {
      c.set(0, 0, -0.9);
      m.set(0, 0, 3.0);
      opp.forEach((i, k) => this.piles.seats[i].root.position.set((k - (opp.length - 1) / 2) * 2.7, 0, -4.2));
    } else {
      c.set(-2.15, 0, 0.9);
      m.set(2.15, 0, 0.9);
      opp.forEach((i, k) => this.piles.seats[i].root.position.set((k - (opp.length - 1) / 2) * 2.8, 0, -2.7));
    }
  }

  sync(g) {
    if (!this.piles.center) return;
    const top = (a) => a[a.length - 1];
    this.piles.center.set(top(g.center), g.center.length);
    g.piles.forEach((p, i) => this.piles.seats[i].set(top(p), p.length));
  }

  /** 화면 좌표 → 누른 그림: { where: 'center'|seat, sym } */
  pickAt(clientX, clientY) {
    const r = this.container.getBoundingClientRect();
    this.pointer.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const list = [['center', this.piles.center], ...this.piles.seats.map((p, i) => [i, p])];
    for (const [where, p] of list) {
      if (!p.card.visible) continue;
      const hit = this.raycaster.intersectObject(p.card, false)[0];
      if (!hit || !hit.uv || hit.face.materialIndex !== 2) continue;
      const x = hit.uv.x * TEX;
      const y = (1 - hit.uv.y) * TEX;
      let best = null;
      let bd = Infinity;
      for (const s of p.layout) {
        const d = Math.hypot(s.x - x, s.y - y) / s.r;
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      return { where, sym: bd < 1.35 ? best.sym : null, pile: p };
    }
    return null;
  }

  /** 그림 하나 위치(3D) — 정답 표시 */
  symPos(pile, sym) {
    const s = pile.layout?.find((o) => o.sym === sym);
    if (!s) return null;
    const v = new THREE.Vector3((s.x / TEX - 0.5) * pile.size, pile.card.position.y + 0.04, (s.y / TEX - 0.5) * pile.size);
    return { pos: v.add(pile.root.position), r: (s.r / TEX) * pile.size };
  }

  /** 정답 그림 둘에 동그라미 */
  ring(pile, sym, color = 0x7dffb0) {
    const p = this.symPos(pile, sym);
    if (!p) return;
    const m = new THREE.Mesh(new THREE.RingGeometry(p.r * 1.05, p.r * 1.3, 40), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.copy(p.pos);
    this.group.add(m);
    return tween({
      duration: 0.9,
      update: (k) => {
        m.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        m.scale.setScalar(1 + Math.sin(Math.min(k, 0.3) / 0.3 * Math.PI) * 0.15);
      },
      complete: () => {
        this.group.remove(m);
        m.geometry.dispose();
      },
    });
  }

  /** 카드가 from 더미에서 to 더미로 날아감 (그동안 더미 모양은 그대로, 끝나면 onLand) */
  fly(from, to, card, ring) {
    const m = makeCard(Math.max(from.size, to.size) * 0.98);
    m.material[2].map = faceTexture(card, ring);
    const s0 = from.size / m.geometry.parameters.width;
    const s1 = to.size / m.geometry.parameters.width;
    m.position.set(from.root.position.x, from.topY() + 0.05, from.root.position.z);
    this.group.add(m);
    const p0 = m.position.clone();
    const p1 = new THREE.Vector3(to.root.position.x, to.topY() + 0.1, to.root.position.z);
    const spin = (Math.random() - 0.5) * 0.6;
    return tween({
      duration: 0.42,
      ease: ease.inOutCubic,
      update: (k) => {
        m.position.set(lerp(p0.x, p1.x, k), lerp(p0.y, p1.y, k) + Math.sin(k * Math.PI) * 1.6, lerp(p0.z, p1.z, k));
        m.rotation.y = spin * Math.sin(k * Math.PI);
        m.scale.setScalar(lerp(s0, s1, k));
      },
      complete: () => this.group.remove(m),
    });
  }

  /** 상대 이름표 위치 (화면 px) */
  labelPos(i) {
    const p = this.piles.seats[i];
    if (!p) return null;
    const v = p.root.position.clone();
    v.z += p.size / 2 + 0.25;
    return this.project(v);
  }
}
