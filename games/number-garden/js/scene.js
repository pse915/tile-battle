// 숫자 블록 정원 3D: 학교 화단 테이블, 가운데 판(세트 줄), 자리마다 뒷면 타일 받침대, 뽑을 더미
import { TableStage, THREE, toonMat, addOutline } from '../../../shared/table3d.js';
import { ease, wait, tween } from '../../../shared/anim.js';
import { tileMesh, backMesh, TILE_W, TILE_H, TILE_D } from './cards.js';
import { kindOf, orderSet } from './rules.js';

const TABLE_W = 14;
const TABLE_D = 10;
const BOARD_W = 9.4; // 판 영역 가로
const BOARD_TOP = -2.9;
const BOARD_DEPTH = 5.6;
const RACK_LEN = 5.4;
const POOL_POS = new THREE.Vector3(-5.3, 0, 3.6);
const SC = 0.62; // 판·받침대 타일 크기
const STEP = TILE_W * SC + 0.05; // 타일 간격
const ROW = TILE_H * SC + 0.32; // 세트 줄 간격
const SET_GAP = 0.42; // 세트 사이
const ELEV = THREE.MathUtils.degToRad(64); // 카메라 내려다보는 각도 (받침대 타일도 이 각도로 기울여 카메라를 향함)

function drawFelt(ctx, w, h) {
  // 깊은 파란 펠트: 가운데가 조금 밝은 방사형 + 고운 섬유 결 + 얇은 안쪽 선
  const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.7);
  g.addColorStop(0, '#2457b8');
  g.addColorStop(1, '#123477');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,30,.06)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  const m = w * 0.06;
  ctx.strokeStyle = 'rgba(255,255,255,.14)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(m, m, w - m * 2, h - m * 2, 40);
  else ctx.rect(m, m, w - m * 2, h - m * 2);
  ctx.stroke();
  // 가운데 꽃 문양 (아주 옅게)
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,.05)';
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI * 2) / 6;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * w * 0.07, Math.sin(a) * w * 0.07, w * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 상대 자리(나=0)에서 받침대 위치와 방향 */
function seatSpot(rel, n) {
  const spots = {
    bottom: { pos: [0, 0, 4.45], rotY: 0 },
    left: { pos: [-6.35, 0, 0], rotY: Math.PI / 2 },
    top: { pos: [0, 0, -4.45], rotY: Math.PI },
    right: { pos: [6.35, 0, 0], rotY: -Math.PI / 2 },
  };
  const order = n === 2 ? ['bottom', 'top'] : n === 3 ? ['bottom', 'left', 'right'] : ['bottom', 'left', 'top', 'right'];
  return spots[order[rel]];
}

export class GardenStage {
  constructor(container) {
    this.stage = new TableStage(container, {
      bg: 0x0d1f45,
      floor: 0x13285a,
      rim: 0x8a5a33,
      toon: true,
      fitWidth: 14.6,
      tableW: TABLE_W,
      tableD: TABLE_D,
      drawFelt,
      camera: { land: [0, 12.6, 8.2], target: [0, 0, 0.5], port: [0, 15.5, 4.2], portTarget: [0, 0, 0.2] },
    });
    this.s = this.stage;
    this.tiles = new Map(); // id → mesh (판 위)
    this.racks = [];
    this.n = 0;
    this.mySeat = 0;
    this.scale = 0.62;
    this.poolGroup = new THREE.Group();
    this.s.group.add(this.poolGroup);
    this.decorate();
    this.dragging = new Set();
    this.withHand = false;
    this.s.onResize = () => {
      const p = this.s.portrait;
      if (this.L && p !== this.wasPortrait) this.onReflow?.();
      this.wasPortrait = p;
      this.fitCamera();
    };
  }

  setQuality(q) {
    this.s.setQuality(q);
  }
  setTitleMode(on) {
    this.s.setTitleMode(on);
    if (on) this.clearView();
    else this.fitCamera();
  }

  /** 카툰 외곽선 (낮음 품질에서는 꺼 둠) */
  outline(mesh, color = 0x2e2a52, thickness = 0.04) {
    const o = addOutline(mesh, { color, thickness });
    o.visible = this.s.outlinesOn !== false;
    return mesh;
  }

  /** 타일 외곽선 (진한 남색) */
  tileOutline(m) {
    return this.outline(m, 0x2e2a52, 0.035);
  }

  /** 내려앉을 때 살짝 통통 (타일 앞면이 +z라 z가 높이 방향) */
  boing(m, amount = 1) {
    const base = m.scale.x;
    return tween({
      duration: 0.32,
      ease: ease.linear,
      update: (k) => {
        const w = Math.sin(k * Math.PI * 2) * Math.exp(-k * 3) * 0.16 * amount;
        m.scale.set(base * (1 + w), base * (1 + w), base * (1 - w * 1.3));
      },
      complete: () => m.scale.setScalar(base),
    });
  }

  decorate() {
    // 구석의 작은 화분 두 개 (분위기)
    const pot = toonMat(0xf08a5d);
    const leaf = toonMat(0x5cc24f);
    const petals = [0xff7a88, 0xffd84d, 0x7fb2ff, 0xc9a2ff];
    [
      [5.6, 3.7],
      [-5.6, -3.7],
    ].forEach(([x, z], k) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.32, 0.6, 20), pot);
      p.position.set(x, 0.3, z);
      p.castShadow = true;
      this.outline(p, 0x5a2e2a, 0.04);
      this.s.group.add(p);
      for (let i = 0; i < 3; i++) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6), leaf);
        st.position.set(x + (i - 1) * 0.16, 0.85, z + (i % 2) * 0.1);
        this.s.group.add(st);
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 10), toonMat(petals[(i + k * 2) % 4]));
        this.outline(fl, 0x3b2a4a, 0.025);
        fl.position.set(st.position.x, 1.18, st.position.z);
        fl.castShadow = true;
        this.s.group.add(fl);
      }
    });
  }

  /** 자리 수와 내 자리 (관전은 -1 → 0번이 아래) */
  setSeats(n, mySeat) {
    if (this.n === n && this.mySeat === mySeat) return;
    this.racks.forEach((r) => this.s.group.remove(r.group));
    this.racks = [];
    this.n = n;
    this.mySeat = mySeat;
    const base = mySeat >= 0 ? mySeat : 0;
    const wood = toonMat(0xe0a46a);
    for (let seat = 0; seat < n; seat++) {
      const rel = (seat - base + n) % n;
      const sp = seatSpot(rel, n);
      const group = new THREE.Group();
      group.position.set(...sp.pos);
      group.rotation.y = sp.rotY;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(RACK_LEN, 0.22, 0.55), wood);
      bar.position.y = 0.11;
      bar.castShadow = true;
      bar.receiveShadow = true;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(RACK_LEN, 0.42, 0.12), wood);
      lip.position.set(0, 0.21, 0.24);
      lip.castShadow = true;
      this.outline(bar, 0x5a3a2a, 0.035);
      this.outline(lip, 0x5a3a2a, 0.035);
      group.add(bar, lip);
      group.visible = seat !== mySeat; // 내 자리는 두 단 받침대를 따로 그림
      this.s.group.add(group);
      this.racks.push({ group, tiles: [], seat, rel, count: 0, mine: seat === mySeat });
    }
  }

  /** 받침대 위 뒷면 타일 수 맞추기 (내 자리는 DOM 손패가 있어 비워 둠) */
  setCounts(counts) {
    counts.forEach((c, seat) => {
      const r = this.racks[seat];
      if (!r) return;
      const want = r.mine ? 0 : c;
      while (r.tiles.length < want) {
        const m = this.tileOutline(backMesh());
        m.scale.setScalar(0.5);
        r.group.add(m);
        r.tiles.push(m);
      }
      while (r.tiles.length > want) r.group.remove(r.tiles.pop());
      const k = r.tiles.length;
      const step = Math.min(TILE_W * 0.5 + 0.03, (RACK_LEN - 0.4) / Math.max(1, k));
      r.tiles.forEach((m, i) => {
        m.position.set((i - (k - 1) / 2) * step, 0.22 + (TILE_H * 0.5) / 2, -0.02);
        m.rotation.x = 0.18;
      });
      r.count = c;
    });
  }

  /** 지금 차례 빛(공용): 내 차례면 내 받침대를 노란빛, 남의 차례면 그 사람 받침대·뒷면 타일을 흰빛 (-1이면 끔) */
  setTurn(seat) {
    const r = this.racks[seat];
    if (seat < 0 || !r) return this.s.turnGlow.set(null);
    if (r.mine) this.s.turnGlow.set(() => (this.myRack && this.myRack.visible ? this.myRack.children : null), { mine: true });
    else this.s.turnGlow.set(() => r.group.children, { mine: false });
  }

  /** 받침대 앞쪽 (이름표·날아가는 타일 출발점) */
  seatAnchor(seat, up = 1.1) {
    const r = this.racks[seat];
    if (!r) return new THREE.Vector3(0, 0, 0);
    if (r.mine && this.L && this.L.rack) return new THREE.Vector3(0, up, this.L.rack.z + 0.4);
    r.group.updateMatrixWorld(true);
    const v = new THREE.Vector3(0, up, r.mine ? -0.6 : -0.9);
    return r.group.localToWorld(v);
  }

  setPool(count) {
    if (this.poolCount === count) return;
    this.poolCount = count;
    this.poolGroup.clear();
    const layers = Math.min(14, Math.ceil(count / 6));
    for (let i = 0; i < layers; i++) {
      for (let c = 0; c < 2; c++) {
        if (i === layers - 1 && c === 1 && count % 12 && count % 12 <= 6) continue;
        const m = this.tileOutline(backMesh());
        m.scale.setScalar(0.55);
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = (Math.random() - 0.5) * 0.12;
        m.position.set(POOL_POS.x + (c - 0.5) * 0.42, 0.07 + i * TILE_D * 0.55, POOL_POS.z + (Math.random() - 0.5) * 0.04);
        this.poolGroup.add(m);
      }
    }
  }

  poolTop() {
    return new THREE.Vector3(POOL_POS.x, 0.3 + Math.min(14, Math.ceil((this.poolCount || 0) / 6)) * TILE_D * 0.55, POOL_POS.z);
  }

  // ================= 판 + 내 받침대 (모두 3D) =================

  /** 판 세트 줄과 내 받침대 자리 계산 */
  layout(board, hand, { editing = false } = {}) {
    const portrait = this.s.portrait;
    const showRack = this.mySeat >= 0 && this.withHand;
    const sf0 = this.safe;
    const wide = !portrait && sf0 && (sf0.r - sf0.l) / Math.max(1, sf0.b - sf0.t) > 2.1; // 휴대폰 가로: 높이가 모자람
    const per = wide ? Math.max(15, Math.min(22, hand.length), Math.ceil(hand.length / 2)) : Math.max(portrait ? 9 : 15, Math.ceil(hand.length / 2));
    const single = wide && hand.length <= per; // 한 단만 써도 되면 한 단
    const rackW = showRack ? Math.min(per, Math.max(hand.length, portrait ? 9 : 15)) * STEP + 0.5 : 0;
    const minRows = wide ? 2 : portrait ? 4 : 3;
    // 판 줄 너비: 화면(안전 사각형) 비율에 맞춰 타일이 가장 크게 보이는 너비를 고름
    const minW = Math.max(rackW - 0.3, portrait ? 9 * STEP + 0.2 : 7.6);
    const sf = this.safe;
    const aspect = sf ? Math.max(0.3, (sf.r - sf.l) / Math.max(1, sf.b - sf.t)) : portrait ? 0.6 : 1.8;
    const rowsFor = (w) => {
      let n = 1;
      let xx = 0;
      for (const set of board) {
        const sw = set.length * STEP;
        if (xx > 0 && xx + sw > w) {
          n++;
          xx = 0;
        }
        xx += sw + SET_GAP;
      }
      return board.length ? n : 0;
    };
    const rackDepth = showRack ? (single ? 1.25 : 2.2) : 0;
    let W = minW;
    let best = Infinity;
    for (let w = minW; w <= Math.max(minW, 15); w += 0.25) {
      const d = Math.max(minRows, rowsFor(w) + (editing ? 1 : 0)) * ROW + rackDepth;
      const need = Math.max(Math.max(w, rackW) / aspect, d * 0.92);
      if (need < best - 1e-6) {
        best = need;
        W = w;
      }
    }
    const rows = [[]];
    let x = 0;
    board.forEach((set, i) => {
      const ord = orderSet(set);
      const w = ord.length * STEP;
      if (x > 0 && x + w > W) {
        rows.push([]);
        x = 0;
      }
      rows[rows.length - 1].push({ ord, i, x, w });
      x += w + SET_GAP;
    });
    const used = rows[0].length ? rows.length : 0;
    const nRows = Math.max(minRows, used + (editing ? 1 : 0));
    const rackD = rackDepth;
    const total = nRows * ROW + rackD;
    const zTop = -total / 2 + 0.3;
    const pos = new Map();
    const sets = [];
    rows.forEach((r, ri) => {
      if (!r.length) return;
      const last = r[r.length - 1];
      const width = last.x + last.w;
      const x0 = -width / 2 + STEP / 2;
      const z = zTop + ROW / 2 + ri * ROW;
      r.forEach(({ ord, i, x: sx, w }) => {
        ord.forEach((id, k) => pos.set(id, { p: new THREE.Vector3(x0 + sx + k * STEP, (TILE_D * SC) / 2 + 0.02, z), rx: -Math.PI / 2, where: 'board', set: i }));
        sets[i] = { i, x1: x0 + sx - STEP / 2, x2: x0 + sx + w - STEP / 2, z1: z - ROW / 2 + 0.06, z2: z + ROW / 2 - 0.06 };
      });
    });
    const boardRect = { x1: -W / 2 - 0.2, x2: W / 2 + 0.2, z1: zTop, z2: zTop + nRows * ROW };
    let rack = null;
    if (showRack) {
      const zr = boardRect.z2 + 0.7;
      rack = { w: rackW, z: zr, single, x1: -rackW / 2, x2: rackW / 2, z1: zr - 0.6, z2: zr + (single ? 0.55 : 1.45) };
      const n0 = Math.min(hand.length, per);
      const n1 = hand.length - n0;
      hand.forEach((id, k) => {
        const tier = k < per ? 0 : 1;
        const n = tier ? n1 : n0;
        const j = tier ? k - per : k;
        pos.set(id, {
          p: new THREE.Vector3((j - (n - 1) / 2) * STEP, tier ? 0.36 : 0.62, tier ? zr + 0.82 : zr),
          rx: -ELEV,
          where: 'hand',
        });
      });
    }
    const box = {
      x1: Math.min(boardRect.x1, rack ? rack.x1 : 0) - 0.15,
      x2: Math.max(boardRect.x2, rack ? rack.x2 : 0) + 0.15,
      z1: boardRect.z1 - 0.1,
      z2: (rack ? rack.z2 : boardRect.z2) + 0.05,
    };
    return { pos, sets, boardRect, rack, box };
  }

  /** 내 두 단 나무 받침대 (크기·위치만 바꿔 씀) */
  buildMyRack() {
    if (this.myRack) return;
    const g = new THREE.Group();
    const wood = toonMat(0xe2b47c);
    const dark = toonMat(0xb98249);
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const part = (mat, y, z, h, d) => {
      const m = new THREE.Mesh(unit, mat);
      m.userData.y = y;
      m.userData.z = z;
      m.userData.h = h;
      m.userData.d = d;
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    // 뒤(윗단) 받침 · 앞턱, 앞(아랫단) 받침 · 앞턱
    part(wood, 0.24, -0.05, 0.48, 0.8);
    part(dark, 0.5, 0.36, 0.18, 0.12);
    part(wood, 0.1, 0.82, 0.2, 0.8);
    part(dark, 0.24, 1.2, 0.2, 0.12);
    this.s.group.add(g);
    this.myRack = g;
  }

  placeMyRack(rack) {
    this.buildMyRack();
    this.myRack.visible = !!rack;
    if (!rack) return;
    this.myRack.position.set(0, 0, rack.z);
    this.myRack.children.forEach((m, i) => {
      m.visible = !(rack.single && i >= 2);
      m.scale.set(rack.w, m.userData.h, m.userData.d);
      m.position.set(0, m.userData.y, m.userData.z);
    });
  }

  /** 세트 받침: 맞는 줄은 초록, 이번에 바뀌었는데 틀린 줄은 빨간 점선, 나머지는 옅은 그림자 */
  baseMat(kind) {
    if (!this.baseMats) {
      const dash = document.createElement('canvas');
      dash.width = 128;
      dash.height = 64;
      const c = dash.getContext('2d');
      c.fillStyle = 'rgba(255,90,90,0.28)';
      c.fillRect(0, 0, 128, 64);
      c.strokeStyle = '#ff5a5a';
      c.lineWidth = 7;
      c.setLineDash([14, 9]);
      c.strokeRect(4, 4, 120, 56);
      const t = new THREE.CanvasTexture(dash);
      t.colorSpace = THREE.SRGBColorSpace;
      const mk = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o });
      this.baseMats = {
        bad: mk({ map: t }),
        good: mk({ color: 0x4ade80, opacity: 0.35 }),
        idle: mk({ color: 0x000000, opacity: 0.16 }),
        drop: mk({ color: 0x4ade80, opacity: 0.55 }),
        dropNo: mk({ color: 0xffffff, opacity: 0.12 }),
      };
      this.planeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    }
    return this.baseMats[kind];
  }

  setBases(sets, states) {
    if (!this.baseGroup) {
      this.baseGroup = new THREE.Group();
      this.s.group.add(this.baseGroup);
    }
    this.baseGroup.clear();
    sets.forEach((r) => {
      if (!r) return;
      const m = new THREE.Mesh(this.planeGeo || (this.baseMat('idle'), this.planeGeo), this.baseMat(states[r.i] || 'idle'));
      m.scale.set(r.x2 - r.x1 + 0.16, 1, r.z2 - r.z1);
      m.position.set((r.x1 + r.x2) / 2, 0.012, (r.z1 + r.z2) / 2);
      m.renderOrder = 1;
      this.baseGroup.add(m);
    });
  }

  /** 끌어 놓을 곳 하이라이트 */
  showDrop(rect, ok = true) {
    if (!this.dropMesh) {
      this.dropMesh = new THREE.Mesh(this.planeGeo || (this.baseMat('drop'), this.planeGeo), this.baseMat('drop'));
      this.dropMesh.renderOrder = 2;
      this.s.group.add(this.dropMesh);
    }
    this.dropMesh.visible = !!rect;
    if (!rect) return;
    this.dropMesh.material = this.baseMat(ok ? 'drop' : 'dropNo');
    this.dropMesh.scale.set(rect.x2 - rect.x1 + 0.2, 1, rect.z2 - rect.z1 + 0.1);
    this.dropMesh.position.set((rect.x1 + rect.x2) / 2, rect.y ?? 0.02, (rect.z1 + rect.z2) / 2);
  }

  /** 타일 옮기기: 새로 옮기면 이전 움직임은 멈춤(세대 번호) */
  move(m, { pos, rotX = null, duration = 0.3, lift = 0.25, delay = 0, easing = ease.inOutCubic }) {
    const g = (m.userData.gen = (m.userData.gen || 0) + 1);
    const from = m.position.clone();
    const r0 = m.rotation.x;
    return tween({
      duration,
      delay,
      ease: easing,
      update: (k) => {
        if (m.userData.gen !== g) return;
        m.position.set(from.x + (pos.x - from.x) * k, from.y + (pos.y - from.y) * k + Math.sin(k * Math.PI) * lift, from.z + (pos.z - from.z) * k);
        if (rotX != null) m.rotation.x = r0 + (rotX - r0) * k;
      },
    });
  }

  place(m, pos, rx) {
    m.userData.gen = (m.userData.gen || 0) + 1;
    m.position.copy(pos);
    if (rx != null) m.rotation.x = rx;
  }

  outlineOf(m, kind) {
    if (!this.olMats) {
      this.olMats = {
        played: new THREE.MeshBasicMaterial({ color: 0xff8a00, side: THREE.BackSide }),
        sel: new THREE.MeshBasicMaterial({ color: 0xffe14d, side: THREE.BackSide }),
      };
    }
    if (!m.userData.ol) m.userData.ol = addOutline(m, { thickness: 0.06 });
    const ol = m.userData.ol;
    ol.visible = !!kind;
    if (kind) ol.material = this.olMats[kind];
  }

  /**
   * 판과 내 받침대 맞추기.
   * 새로 판에 나온 타일은 fromSeat 받침대에서, 새로 손에 들어온 타일은 더미에서 날아옴
   */
  async sync({ board, hand = [], sel = [], played = new Set(), states = [], editing = false, fromSeat = -1, instant = false }) {
    this.withHand = this.mySeat >= 0;
    const L = this.layout(board, hand, { editing });
    this.L = L;
    this.placeMyRack(L.rack);
    this.setBases(L.sets, states);
    this.fitCamera();
    const selSet = new Set(sel);
    const jobs = [];
    let k = 0;
    for (const [id, t] of L.pos) {
      let m = this.tiles.get(id);
      const to = t.p.clone();
      if (selSet.has(id)) to.y += t.where === 'hand' ? 0.3 : 0.25;
      if (!m) {
        m = tileMesh(kindOf(id));
        m.userData.id = id;
        m.scale.setScalar(SC);
        m.rotation.x = t.rx;
        this.s.group.add(m);
        this.tiles.set(id, m);
        const fly = !instant && (t.where === 'hand' ? this.poolCount != null : fromSeat >= 0);
        m.userData.key = `${to.x.toFixed(3)},${to.y.toFixed(3)},${to.z.toFixed(3)},${t.rx.toFixed(3)}`;
        if (!fly) this.place(m, to, t.rx);
        else {
          m.position.copy(t.where === 'hand' ? this.poolTop() : this.seatAnchor(fromSeat, 0.6));
          const mm = m;
          const g0 = m.userData.gen || 0;
          jobs.push(this.move(m, { pos: to, rotX: t.rx, duration: 0.5, lift: 1.2, delay: Math.min(0.6, 0.05 * k++), easing: ease.outCubic }).then(() => mm.userData.gen === g0 + 1 && this.boing(mm)));
        }
      } else if (!this.dragging.has(id)) {
        const key = `${to.x.toFixed(3)},${to.y.toFixed(3)},${to.z.toFixed(3)},${t.rx.toFixed(3)}`;
        if (m.userData.key !== key) {
          if (instant) this.place(m, to, t.rx);
          else jobs.push(this.move(m, { pos: to, rotX: t.rx, duration: 0.28, lift: selSet.has(id) ? 0 : 0.25 }));
        }
        m.userData.key = key;
      }
      m.userData.where = t.where;
      m.userData.set = t.set;
      this.outlineOf(m, selSet.has(id) ? 'sel' : played.has(id) ? 'played' : null);
    }
    for (const [id, m] of [...this.tiles]) {
      if (L.pos.has(id)) continue;
      this.tiles.delete(id);
      if (instant) this.s.group.remove(m);
      else jobs.push(this.move(m, { pos: this.seatAnchor(this.mySeat >= 0 ? this.mySeat : 0, 0.4), duration: 0.3, lift: 0.4 }).then(() => this.s.group.remove(m)));
    }
    this.onLayout?.(L);
    await Promise.all(jobs);
  }

  /** 화면에서 판·받침대가 HUD에 가리지 않을 사각형(px) */
  setSafe(safe) {
    const old = this.safe;
    this.safe = safe;
    const ar = (s) => (s ? ((s.r - s.l) / Math.max(1, s.b - s.t)).toFixed(2) : '');
    if (safe && this.L && ar(old) !== ar(safe)) this.onReflow?.();
    this.fitCamera();
  }

  /** 위에서 약 64°로 내려다보는 고정 시점. 판+받침대 전체가 안전 사각형 안에 들어오게 거리와 중심을 맞춤 */
  fitCamera() {
    const L = this.L;
    const cam = this.s.camera;
    const r = this.s.container.getBoundingClientRect();
    const W = r.width || innerWidth;
    const H = r.height || innerHeight;
    if (!L || this.s.titleMode) return;
    const sf = this.safe || { l: 0, t: 0, r: W, b: H };
    const sw = Math.max(80, sf.r - sf.l);
    const sh = Math.max(80, sf.b - sf.t);
    const cx = (sf.l + sf.r) / 2;
    const cy = (sf.t + sf.b) / 2;
    cam.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
    const b = L.box;
    const target = new THREE.Vector3((b.x1 + b.x2) / 2, 0, (b.z1 + b.z2) / 2);
    const dir = new THREE.Vector3(0, Math.sin(ELEV), Math.cos(ELEV));
    const tmp = cam.clone();
    const corners = [];
    for (const x of [b.x1, b.x2]) for (const z of [b.z1, b.z2]) for (const y of [0, 0.7]) corners.push(new THREE.Vector3(x, y, z));
    const fits = (d) => {
      tmp.position.copy(target).addScaledVector(dir, d);
      tmp.lookAt(target);
      tmp.updateMatrixWorld(true);
      for (const c of corners) {
        const p = c.clone().project(tmp);
        const px = (p.x * 0.5 + 0.5) * W;
        const py = (-p.y * 0.5 + 0.5) * H;
        if (px < sf.l || px > sf.l + sw || py < sf.t || py > sf.t + sh) return false;
      }
      return true;
    };
    let lo = 2;
    let hi = 80;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    this.s.camBase = target.clone().addScaledVector(dir, hi);
    this.s.camTarget = target;
  }

  clearView() {
    this.s.camera.clearViewOffset();
  }

  // ---------- 고르기 ----------
  ray(cx, cy) {
    const r = this.s.container.getBoundingClientRect();
    this.s.pointer.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.s.raycaster.setFromCamera(this.s.pointer, this.s.camera);
    return this.s.raycaster;
  }

  /** 화면 좌표 아래 타일 id. 레이캐스트가 빗나가면 tol(px) 안의 가장 가까운 타일 */
  pickTile(cx, cy, tol = 0) {
    const meshes = [...this.tiles.values()].filter((m) => !this.dragging.has(m.userData.id));
    const hit = this.ray(cx, cy).intersectObjects(meshes, false)[0];
    if (hit) return hit.object.userData.id;
    if (!tol) return null;
    let best = null;
    let bd = tol;
    for (const m of meshes) {
      const p = this.s.project(m.position);
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d < bd) {
        bd = d;
        best = m.userData.id;
      }
    }
    return best;
  }

  /** 화면 좌표 → 높이 y인 바닥 평면 위 점 */
  ground(cx, cy, y = 0) {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    const v = new THREE.Vector3();
    return this.ray(cx, cy).ray.intersectPlane(plane, v) ? v : null;
  }

  /** 바닥 점 → 놓을 곳: { kind:'hand'|'set'|'new', set, rect } 또는 null */
  targetAt(v) {
    const L = this.L;
    if (!L || !v) return null;
    const inR = (r, m = 0) => r && v.x >= r.x1 - m && v.x <= r.x2 + m && v.z >= r.z1 - m && v.z <= r.z2 + m;
    if (inR(L.rack, 0.2)) return { kind: 'hand', rect: { ...L.rack, y: 0.75 } };
    for (const r of L.sets) if (r && inR(r, 0.22)) return { kind: 'set', set: r.i, rect: r };
    if (inR(L.boardRect, 0.4)) {
      const w = STEP * 3;
      const x = Math.min(L.boardRect.x2 - w / 2, Math.max(L.boardRect.x1 + w / 2, v.x));
      const z = Math.min(L.boardRect.z2 - ROW / 2, Math.max(L.boardRect.z1 + ROW / 2, v.z));
      return { kind: 'new', rect: { x1: x - w / 2, x2: x + w / 2, z1: z - ROW / 2 + 0.06, z2: z + ROW / 2 - 0.06 } };
    }
    return null;
  }

  /** 끄는 타일들: 바닥 점 위로 띄워서 나란히 */
  dragTiles(ids, v) {
    ids.forEach((id, k) => {
      const m = this.tiles.get(id);
      if (!m || !v) return;
      this.place(m, new THREE.Vector3(v.x + (k - (ids.length - 1) / 2) * STEP, 1.0, v.z), -Math.PI / 2 + 0.25);
      m.userData.key = '';
    });
  }

  setDragging(ids) {
    this.dragging = new Set(ids || []);
  }

  /** 3D 사각형 → 화면 사각형(px) (튜토리얼 강조용) */
  screenRect(r, y = 0) {
    if (!r) return null;
    const ps = [];
    for (const x of [r.x1, r.x2]) for (const z of [r.z1, r.z2]) ps.push(this.s.project(new THREE.Vector3(x, y, z)));
    const xs = ps.map((p) => p.x);
    const ys = ps.map((p) => p.y);
    return { left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }

  /** 더미에서 받침대로 한 장 날아가기 */
  async drawFly(seat) {
    if (seat === this.mySeat) return; // 내 타일은 sync에서 앞면으로 날아옴
    const m = this.tileOutline(backMesh());
    m.scale.setScalar(0.55);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(this.poolTop());
    this.s.group.add(m);
    await this.s.moveTo(m, { pos: this.seatAnchor(seat, 0.5), duration: 0.45, lift: 0.9, rotX: -0.3 });
    this.s.group.remove(m);
  }

  clearBoard() {
    for (const m of this.tiles.values()) this.s.group.remove(m);
    this.tiles.clear();
    this.baseGroup?.clear();
    this.showDrop(null);
    this.L = null;
    if (this.myRack) this.myRack.visible = false;
  }

  celebrate() {
    this.s.shake = 0.35;
    // 판 위 타일들이 통통 튐
    let t = 0;
    const list = [...this.tiles.values()].filter((m) => m.userData.where === 'board');
    const base = list.map((m) => m.position.y);
    const f = (dt) => {
      t += dt;
      list.forEach((m, i) => (m.position.y = base[i] + Math.max(0, Math.sin(t * 9 - i * 0.25)) * 0.25 * Math.max(0, 1 - t / 2.4)));
      if (t > 2.6) {
        list.forEach((m, i) => (m.position.y = base[i]));
        this.s.frame.delete(f);
      }
    };
    this.s.frame.add(f);
  }

  async wait(sec) {
    await wait(sec);
  }
}
