// 체스 3D: 서재 책상 위 나무 판, 돌려 깎은(lathe) 말, 고른 말의 갈 곳 표시, 움직임 연출
// 흑으로 두면 판 전체를 180도 돌려 내 말이 늘 아래쪽에 오게 함
import { TableStage, THREE, canvasTexture } from '../../../shared/table3d.js';
import { tween, ease } from '../../../shared/anim.js';

const CELL = 0.95;
const BOARD = CELL * 8;
const TOP = 0.12;

export const cellPos = (i) => new THREE.Vector3(((i % 8) - 3.5) * CELL, TOP, (Math.floor(i / 8) - 3.5) * CELL);

function drawDesk(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#3c2a1e');
  g.addColorStop(1, '#2a1c13');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.1;
  for (let i = 0; i < 60; i++) {
    ctx.strokeStyle = i % 2 ? '#6b4a33' : '#1a110b';
    ctx.lineWidth = 1 + (i % 4);
    ctx.beginPath();
    const y = (i / 60) * h;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.3, y + 12 * Math.sin(i), w * 0.7, y - 12, w, y + 6);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawBoard(ctx, w) {
  const m = w * 0.06;
  const s = (w - m * 2) / 8;
  ctx.fillStyle = '#5a3a22';
  ctx.fillRect(0, 0, w, w);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#b07a4f' : '#efd9b4';
      ctx.fillRect(m + c * s, m + r * s, s, s);
    }
  ctx.strokeStyle = '#2e1c10';
  ctx.lineWidth = 4;
  ctx.strokeRect(m, m, s * 8, s * 8);
  ctx.fillStyle = '#efd9b4';
  ctx.font = `${Math.round(m * 0.55)}px Jua, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) {
    ctx.fillText('abcdefgh'[i], m + (i + 0.5) * s, w - m / 2);
    ctx.fillText(String(8 - i), m / 2, m + (i + 0.5) * s);
  }
}

// 말 모양: 옆모습 (반지름, 높이) 점들을 돌려서 만듦
const PROFILE = {
  p: [[0.3, 0], [0.3, 0.06], [0.22, 0.1], [0.13, 0.32], [0.17, 0.36], [0.1, 0.4], [0.15, 0.5], [0.12, 0.6], [0, 0.62]],
  r: [[0.33, 0], [0.33, 0.07], [0.25, 0.12], [0.2, 0.55], [0.27, 0.6], [0.27, 0.76], [0.18, 0.76], [0.18, 0.7], [0, 0.7]],
  b: [[0.32, 0], [0.32, 0.07], [0.23, 0.12], [0.14, 0.5], [0.2, 0.55], [0.12, 0.6], [0.17, 0.72], [0.1, 0.86], [0.05, 0.9], [0, 0.92]],
  q: [[0.34, 0], [0.34, 0.07], [0.25, 0.12], [0.15, 0.62], [0.24, 0.68], [0.16, 0.74], [0.24, 0.92], [0.12, 0.95], [0.08, 1.0], [0, 1.02]],
  k: [[0.35, 0], [0.35, 0.07], [0.26, 0.12], [0.16, 0.68], [0.25, 0.74], [0.17, 0.8], [0.22, 0.98], [0, 1.0]],
  n: [[0.33, 0], [0.33, 0.07], [0.25, 0.12], [0.2, 0.3], [0, 0.32]],
};

export class ChessStage {
  constructor(container) {
    this.s = new TableStage(container, {
      bg: 0x1d2433,
      floor: 0x151a24,
      rim: 0x2a1c13,
      fitWidth: 9,
      tableW: 13,
      tableD: 10.5,
      drawFelt: drawDesk,
      exposure: 1,
      camera: { land: [0, 11, 7.2], target: [0, 0, 0.4], port: [0, 12.4, 3], portTarget: [0, 0, 0.2] },
    });
    this.root = new THREE.Group();
    this.s.group.add(this.root);
    this.pieces = new Array(64).fill(null);
    this.onCell = null;
    this.geos = {};
    this.build();
    this.s.onPick = (d) => d.cell != null && this.onCell?.(d.cell);
    this.s.onHover = (d) => this.hover(d ? d.cell : null);
  }

  setQuality(q) {
    this.s.setQuality(q);
  }
  setTitleMode(on) {
    this.s.setTitleMode(on);
  }

  build() {
    const tex = canvasTexture('ch-board', (ctx, w) => drawBoard(ctx, w), 1024, 1024);
    const frame = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.5 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(BOARD / 0.88, 0.24, BOARD / 0.88), [frame, frame, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }), frame, frame, frame]);
    board.receiveShadow = board.castShadow = true;
    this.root.add(board);
    this.matW = new THREE.MeshStandardMaterial({ color: 0xf3e9d2, roughness: 0.35, metalness: 0.05 });
    this.matB = new THREE.MeshStandardMaterial({ color: 0x2b2a33, roughness: 0.3, metalness: 0.1 });
    for (const [t, pts] of Object.entries(PROFILE)) this.geos[t] = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 28);
    // 칸 고르기용 투명 판
    const pickMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const pickGeo = new THREE.BoxGeometry(CELL * 0.98, 0.6, CELL * 0.98);
    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(pickGeo, pickMat);
      m.position.copy(cellPos(i)).setY(TOP + 0.3);
      m.userData = { cell: i };
      this.root.add(m);
      this.s.pickables.add(m);
    }
    // 표시들
    const flat = (geo, color, op) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      this.root.add(m);
      return m;
    };
    this.selMark = flat(new THREE.PlaneGeometry(CELL, CELL), 0x4fd1ff, 0.45);
    this.lastFrom = flat(new THREE.PlaneGeometry(CELL, CELL), 0xffe36a, 0.35);
    this.lastTo = flat(new THREE.PlaneGeometry(CELL, CELL), 0xffe36a, 0.45);
    this.checkMark = flat(new THREE.CircleGeometry(CELL * 0.48, 32), 0xff3b3b, 0.6);
    this.hoverMark = flat(new THREE.RingGeometry(CELL * 0.4, CELL * 0.48, 32), 0xffffff, 0.8);
    this.dotGeo = new THREE.CircleGeometry(0.13, 20);
    this.ringGeo = new THREE.RingGeometry(0.36, 0.45, 28);
    this.dotMat = new THREE.MeshBasicMaterial({ color: 0x1a7f5a, transparent: true, opacity: 0.75, depthWrite: false });
    this.dots = [];
    let t = 0;
    this.s.frame.add((dt) => {
      t += dt;
      this.dotMat.opacity = 0.65 + Math.sin(t * 4) * 0.15;
      if (this.checkMark.visible) this.checkMark.material.opacity = 0.45 + Math.sin(t * 6) * 0.2;
    });
  }

  makePiece(pc) {
    const t = pc.toLowerCase();
    const white = pc === pc.toUpperCase();
    const mat = white ? this.matW : this.matB;
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.geos[t], mat);
    g.add(body);
    if (t === 'n') {
      // 말 머리: 기울어진 상자 + 주둥이
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 0.34), mat);
      neck.position.set(0, 0.5, 0.02);
      neck.rotation.x = -0.25;
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.36), mat);
      snout.position.set(0, 0.62, -0.17);
      snout.rotation.x = 0.35;
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 8), mat);
      ear.position.set(0, 0.78, 0.08);
      g.add(neck, snout, ear);
      // 백 나이트는 위(흑 쪽)를, 흑 나이트는 아래를 바라봄
      g.rotation.y = white ? 0 : Math.PI;
    }
    if (t === 'k') {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), mat);
      v.position.y = 1.1;
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.06), mat);
      h.position.y = 1.12;
      g.add(v, h);
    }
    if (t === 'q') {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), mat);
      ball.position.y = 1.06;
      g.add(ball);
    }
    g.traverse((m) => {
      if (m.isMesh) m.castShadow = true;
    });
    g.userData.pc = pc;
    return g;
  }

  /** 판 방향: 흑이면 뒤집어 보기 */
  setFlip(black) {
    this.root.rotation.y = black ? Math.PI : 0;
  }

  setBoard(board) {
    for (let i = 0; i < 64; i++) {
      const want = board[i];
      const p = this.pieces[i];
      if (p && p.userData.pc !== want) {
        this.root.remove(p);
        this.pieces[i] = null;
      }
      if (want && !this.pieces[i]) {
        const np = this.makePiece(want);
        np.position.copy(cellPos(i));
        this.root.add(np);
        this.pieces[i] = np;
      }
    }
  }

  /** 한 수 연출: from → to (잡힌 말은 위로 날아가 사라짐). 끝나면 board로 맞춤 */
  async animateMove(from, to, board, sfx) {
    const p = this.pieces[from];
    if (!p) return this.setBoard(board);
    // 잡히는 말 (앙파상은 to와 다른 칸)
    const victims = [];
    for (let i = 0; i < 64; i++) if (i !== from && this.pieces[i] && board[i] !== this.pieces[i].userData.pc && i !== to) victims.push(i);
    if (this.pieces[to]) victims.push(to);
    const knight = p.userData.pc.toLowerCase() === 'n';
    this.pieces[from] = null;
    const dest = cellPos(to);
    const local = dest.clone();
    await this.s.moveTo(p, { pos: local, duration: 0.42, lift: knight ? 1.0 : 0.35 });
    // 잡기
    for (const v of victims) {
      const vp = this.pieces[v];
      if (!vp || vp === p) continue;
      this.pieces[v] = null;
      sfx?.capture();
      tween({
        duration: 0.4,
        ease: ease.inCubic,
        update: (k) => {
          vp.position.y = TOP + k * 1.5;
          vp.scale.setScalar(1 - k);
        },
        complete: () => this.root.remove(vp),
      });
    }
    if (!victims.length) sfx?.place();
    this.pieces[to] = p;
    // 캐슬링 룩, 승진 같은 나머지는 판에 맞춰 바로 정리
    await new Promise((r) => setTimeout(r, victims.length ? 300 : 0));
    this.setBoard(board);
  }

  /** 고른 칸과 갈 수 있는 칸 표시 (targets: [{to, cap}]) */
  showSelection(sel, targets = []) {
    this.selMark.visible = sel >= 0;
    if (sel >= 0) this.selMark.position.copy(cellPos(sel)).setY(TOP + 0.005);
    this.dots.forEach((d) => this.root.remove(d));
    this.dots = targets.map(({ to, cap }) => {
      const m = new THREE.Mesh(cap ? this.ringGeo : this.dotGeo, this.dotMat);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(cellPos(to)).setY(TOP + 0.01);
      this.root.add(m);
      return m;
    });
    this.targetSet = new Set(targets.map((x) => x.to));
  }

  markLast(last) {
    this.lastFrom.visible = this.lastTo.visible = !!last;
    if (last) {
      this.lastFrom.position.copy(cellPos(last.from)).setY(TOP + 0.003);
      this.lastTo.position.copy(cellPos(last.to)).setY(TOP + 0.003);
    }
  }

  markCheck(sq) {
    this.checkMark.visible = sq >= 0;
    if (sq >= 0) this.checkMark.position.copy(cellPos(sq)).setY(TOP + 0.007);
  }

  hover(cell) {
    const on = cell != null && (this.targetSet?.has(cell) || this.selectable?.has(cell));
    this.hoverMark.visible = !!on;
    if (on) this.hoverMark.position.copy(cellPos(cell)).setY(TOP + 0.012);
  }

  celebrate() {
    this.s.shake = 0.35;
  }
}
