// 바둑 3D: 마루 위 비자나무 바둑판(9·13·19줄), 볼록한 흑백 돌, 마지막 수 표시, 계가 때 집 표시
import { TableStage, THREE, canvasTexture } from '../../../shared/table3d.js';
import { tween, ease } from '../../../shared/anim.js';

const SPAN = 8.2; // 판 위 선이 차지하는 너비
const TOP = 0.42; // 판 윗면 높이

function drawFloor(ctx, w, h) {
  ctx.fillStyle = '#6b4a2e';
  ctx.fillRect(0, 0, w, h);
  // 마룻바닥 널
  const plank = h / 10;
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(0,0,0,0.08)' : 'rgba(255,230,190,0.06)';
    ctx.fillRect(0, i * plank, w, plank - 3);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, i * plank + plank - 3, w, 3);
  }
}

const STARS = {
  9: [[2, 2], [2, 6], [6, 2], [6, 6], [4, 4]],
  13: [[3, 3], [3, 9], [9, 3], [9, 9], [6, 6]],
  19: [[3, 3], [3, 9], [3, 15], [9, 3], [9, 9], [9, 15], [15, 3], [15, 9], [15, 15]],
};
const COLS = 'ABCDEFGHJKLMNOPQRST';

function drawGoBoard(ctx, w, n) {
  const g = ctx.createLinearGradient(0, 0, w, w);
  g.addColorStop(0, '#e9c27a');
  g.addColorStop(1, '#d9a95c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, w);
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 50; i++) {
    ctx.strokeStyle = i % 2 ? '#8a5a26' : '#fff1cc';
    ctx.lineWidth = 2 + (i % 3);
    ctx.beginPath();
    const x = (i / 50) * w;
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 15, w * 0.3, x - 15, w * 0.7, x + 8, w);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const m = w * 0.06;
  const s = (w - m * 2) / (n - 1);
  ctx.strokeStyle = '#2a1a0c';
  ctx.lineWidth = n === 19 ? 2 : 3;
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.moveTo(m, m + i * s);
    ctx.lineTo(w - m, m + i * s);
    ctx.moveTo(m + i * s, m);
    ctx.lineTo(m + i * s, w - m);
    ctx.stroke();
  }
  ctx.lineWidth = 5;
  ctx.strokeRect(m, m, w - 2 * m, w - 2 * m);
  ctx.fillStyle = '#2a1a0c';
  for (const [r, c] of STARS[n]) {
    ctx.beginPath();
    ctx.arc(m + c * s, m + r * s, n === 19 ? 6 : 9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = `${Math.round(m * 0.45)}px Jua, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5a3a1a';
  for (let i = 0; i < n; i++) {
    ctx.fillText(COLS[i], m + i * s, w - m * 0.45);
    ctx.fillText(String(n - i), m * 0.45, m + i * s);
  }
}

export class BadukStage {
  constructor(container) {
    this.s = new TableStage(container, {
      bg: 0x2b2016,
      floor: 0x1e160e,
      rim: 0x4a3220,
      fitWidth: 10,
      tableW: 14,
      tableD: 11,
      drawFelt: drawFloor,
      camera: { land: [0, 12.5, 6.8], target: [0, 0, 0.5], port: [0, 13.5, 2.6], portTarget: [0, 0, 0.3] },
    });
    this.root = new THREE.Group();
    this.s.group.add(this.root);
    this.n = 0;
    this.stones = [];
    this.onPoint = null;
    this.s.onPick = (d) => d.point != null && this.onPoint?.(d.point);
    this.s.onHover = (d) => this.hover(d ? d.point : null);
    this.matB = new THREE.MeshStandardMaterial({ color: 0x18181c, roughness: 0.35, metalness: 0.05 });
    this.matW = new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.3 });
    this.matDeadB = new THREE.MeshStandardMaterial({ color: 0x18181c, roughness: 0.35, transparent: true, opacity: 0.35 });
    this.matDeadW = new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.3, transparent: true, opacity: 0.35 });
    this.ghostMat = { 1: this.matB.clone(), 2: this.matW.clone() };
    for (const m of Object.values(this.ghostMat)) {
      m.transparent = true;
      m.opacity = 0.45;
    }
    this.setSize(9);
  }

  setQuality(q) {
    this.s.setQuality(q);
  }
  setTitleMode(on) {
    this.s.setTitleMode(on);
  }

  pos(i) {
    const n = this.n;
    const s = SPAN / (n - 1);
    return new THREE.Vector3((i % n) * s - SPAN / 2, TOP, Math.floor(i / n) * s - SPAN / 2);
  }

  /** 판 크기 바꾸기: 판 그림·돌 크기·고르기 칸을 새로 만듦 */
  setSize(n) {
    if (n === this.n) return;
    if (this.boardGroup) {
      this.root.remove(this.boardGroup);
      for (const p of this.picks || []) this.s.pickables.delete(p);
    }
    this.stones.forEach((st) => st && this.root.remove(st));
    this.n = n;
    this.stones = new Array(n * n).fill(null);
    const bg = new THREE.Group();
    this.boardGroup = bg;
    const W = SPAN / 0.88;
    const tex = canvasTexture('bd-board-' + n, (ctx, w) => drawGoBoard(ctx, w, n), 1024, 1024);
    const wood = new THREE.MeshStandardMaterial({ color: 0xd2a05a, roughness: 0.6 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(W, 0.5, W), [wood, wood, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), wood, wood, wood]);
    board.position.y = TOP - 0.25;
    board.castShadow = board.receiveShadow = true;
    bg.add(board);
    // 다리 4개
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.22, 12), wood);
        leg.position.set((x * W) / 2.6, -0.06, (z * W) / 2.6);
        bg.add(leg);
      }
    // 돌 통 두 개
    [[-1, this.matB], [1, this.matW]].forEach(([side, mat]) => {
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.85, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7a4a24, roughness: 0.4 }));
      bowl.scale.y = 0.75;
      bowl.rotation.x = Math.PI;
      bowl.position.set(side * (W / 2 + 1.3), 0.62, side * 2.2);
      bg.add(bowl);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 24), mat);
      lid.position.set(side * (W / 2 + 1.3), 0.66, side * 2.2);
      bg.add(lid);
    });
    const s = SPAN / (n - 1);
    this.stoneR = s * 0.47;
    this.stoneGeo = new THREE.SphereGeometry(this.stoneR, 28, 14);
    // 고르기용 투명 칸
    const pickMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const pickGeo = new THREE.BoxGeometry(s, 0.4, s);
    this.picks = [];
    for (let i = 0; i < n * n; i++) {
      const m = new THREE.Mesh(pickGeo, pickMat);
      m.position.copy(this.pos(i)).setY(TOP + 0.2);
      m.userData = { point: i };
      bg.add(m);
      this.s.pickables.add(m);
      this.picks.push(m);
    }
    // 표시
    this.lastMark = new THREE.Mesh(new THREE.RingGeometry(this.stoneR * 0.35, this.stoneR * 0.55, 24), new THREE.MeshBasicMaterial({ color: 0xff4d4d }));
    this.lastMark.rotation.x = -Math.PI / 2;
    this.lastMark.visible = false;
    bg.add(this.lastMark);
    this.ghost = new THREE.Mesh(this.stoneGeo, this.ghostMat[1]);
    this.ghost.scale.y = 0.42;
    this.ghost.visible = false;
    bg.add(this.ghost);
    this.koMark = new THREE.Mesh(new THREE.PlaneGeometry(s * 0.5, s * 0.5), new THREE.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0.6 }));
    this.koMark.rotation.x = -Math.PI / 2;
    this.koMark.visible = false;
    bg.add(this.koMark);
    this.areaGeo = new THREE.PlaneGeometry(s * 0.36, s * 0.36);
    this.areaMat = { 1: new THREE.MeshBasicMaterial({ color: 0x111111 }), 2: new THREE.MeshBasicMaterial({ color: 0xffffff }) };
    this.areaMarks = [];
    this.root.add(bg);
    this.board = new Array(n * n).fill(0);
    this.deadSet = new Set();
  }

  makeStone(color) {
    const m = new THREE.Mesh(this.stoneGeo, color === 1 ? this.matB : this.matW);
    m.scale.y = 0.42;
    m.castShadow = true;
    m.userData.color = color;
    return m;
  }

  setBoard(board, last = -1, dead = []) {
    this.deadSet = new Set(dead);
    for (let i = 0; i < board.length; i++) {
      const want = board[i];
      const st = this.stones[i];
      if (st && st.userData.color !== want) {
        this.root.remove(st);
        this.stones[i] = null;
      }
      if (want && !this.stones[i]) {
        const ns = this.makeStone(want);
        ns.position.copy(this.pos(i)).setY(TOP + this.stoneR * 0.42);
        this.root.add(ns);
        this.stones[i] = ns;
      }
      if (this.stones[i]) {
        const d = this.deadSet.has(i);
        this.stones[i].material = d ? (want === 1 ? this.matDeadB : this.matDeadW) : want === 1 ? this.matB : this.matW;
      }
    }
    this.board = board.slice();
    this.markLast(last);
  }

  markLast(i) {
    this.lastMark.visible = i >= 0;
    if (i >= 0) this.lastMark.position.copy(this.pos(i)).setY(TOP + this.stoneR * 0.84 + 0.01);
  }

  markKo(i) {
    this.koMark.visible = i >= 0;
    if (i >= 0) this.koMark.position.copy(this.pos(i)).setY(TOP + 0.01);
  }

  /** 새 돌 놓기 + 따낸 돌 사라지기 */
  async animatePlace(i, color, captured, board, sfx) {
    this.markLast(-1);
    this.ghost.visible = false;
    if (!this.stones[i]) {
      const st = this.makeStone(color);
      const to = this.pos(i).setY(TOP + this.stoneR * 0.42);
      st.position.set(to.x, to.y + 1.6, to.z + 0.4);
      this.root.add(st);
      this.stones[i] = st;
      await this.s.moveTo(st, { pos: to, duration: 0.24, lift: 0, easing: ease.inCubic });
      sfx?.place();
    }
    if (captured.length) {
      sfx?.capture(captured.length);
      await Promise.all(
        captured.map((c, k) => {
          const st = this.stones[c];
          if (!st) return null;
          this.stones[c] = null;
          return tween({
            delay: k * 0.03,
            duration: 0.35,
            ease: ease.inCubic,
            update: (q) => {
              st.position.y = TOP + this.stoneR * 0.42 + q * 1.2;
              st.scale.set(1 - q, 0.42 * (1 - q), 1 - q);
            },
            complete: () => this.root.remove(st),
          });
        }),
      );
    }
    this.setBoard(board, i, [...this.deadSet]);
  }

  /** 다음 둘 색 (반투명 미리보기용). null이면 미리보기 없음 */
  setGhostColor(color) {
    this.ghostColor = color;
    if (color) this.ghost.material = this.ghostMat[color];
    else this.ghost.visible = false;
  }

  hover(i) {
    const ok = i != null && this.ghostColor && !this.board[i];
    this.ghost.visible = !!ok;
    if (ok) this.ghost.position.copy(this.pos(i)).setY(TOP + this.stoneR * 0.42);
  }

  /** 계가: 집 표시 (작은 네모) */
  showArea(area) {
    this.areaMarks.forEach((m) => this.root.remove(m));
    this.areaMarks = [];
    if (!area) return;
    area.forEach((a, i) => {
      if (!a || (this.board[i] && !this.deadSet.has(i))) return;
      const m = new THREE.Mesh(this.areaGeo, this.areaMat[a]);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(this.pos(i)).setY(this.board[i] ? TOP + this.stoneR * 0.85 : TOP + 0.01);
      this.root.add(m);
      this.areaMarks.push(m);
    });
  }

  celebrate() {
    this.s.shake = 0.3;
  }
}
