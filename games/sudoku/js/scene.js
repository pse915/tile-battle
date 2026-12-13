// 스도쿠 3D: 나무 판의 오목한 칸에 숫자 조각을 끼움. 처음부터 있는 숫자는 크림색, 내가 놓은 숫자는 파란 조각
import { TableStage, THREE, canvasTexture, roundRect, toonMat, addOutline } from '../../../shared/table3d.js';
import { fitBoard, snapCamera, groundPoint } from '../../../shared/board-fit.js';
import { tween, ease } from '../../../shared/anim.js';
import { shape } from './rules.js';

const SPAN = 9.3; // 판 크기는 칸 수가 달라도 같게 (칸이 적으면 조각이 커짐)
const GAP = 0.16; // 상자 사이
const EDGE = 0.34; // 테두리
const T = 0.17; // 조각 두께
const LIFT = 0.26; // 판이 천 위로 올라온 높이
const INK = '#1f3550';

// 칸 바닥 · 조각 색 (고른 칸, 같은 줄, 같은 숫자, 힌트)
const CELL = { none: [0xfff3d6, 0xe9d3a4], peer: 0xb4d0ff, sel: 0xffd84d, hint: 0x8fe3f7, main: 0xffa94d };
const TILE = { none: 0xffffff, peer: 0xc9dcff, same: 0xffe68a, sel: 0xffd84d, hint: 0xa9ecfb, main: 0xffc27a };

function drawFace(ctx, w, h, d, kind) {
  ctx.fillStyle = { given: '#fffaf0', mine: '#bfe0ff', bad: '#ffd3d3' }[kind];
  ctx.fillRect(0, 0, w, h);
  ctx.font = '138px Jua, "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = { given: INK, mine: '#1c62c9', bad: '#c8233a' }[kind];
  ctx.fillText(String(d), w / 2, h / 2 + 8);
  if (kind === 'bad') {
    // 색만으로 구분하지 않게 밑줄도
    ctx.fillRect(w * 0.26, h * 0.85, w * 0.48, 9);
  }
}

function drawCloth(ctx, w, h) {
  // 남색 천에 모눈
  ctx.fillStyle = '#4a5f9e';
  ctx.fillRect(0, 0, w, h);
  for (let k = 0, p = 0; p < w; p += 18, k++) {
    ctx.fillStyle = k % 4 ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.12)';
    ctx.fillRect(p, 0, 1, h);
    ctx.fillRect(0, p, w, 1);
  }
}

function roundShape(s, r) {
  const x = s / 2;
  const p = new THREE.Shape();
  p.moveTo(-x + r, -x);
  p.lineTo(x - r, -x);
  p.quadraticCurveTo(x, -x, x, -x + r);
  p.lineTo(x, x - r);
  p.quadraticCurveTo(x, x, x - r, x);
  p.lineTo(-x + r, x);
  p.quadraticCurveTo(-x, x, -x, x - r);
  p.lineTo(-x, -x + r);
  p.quadraticCurveTo(-x, -x, -x + r, -x);
  return p;
}
function tileGeometry(s) {
  const geo = new THREE.ExtrudeGeometry(roundShape(s, 0.12), { depth: T, bevelEnabled: false, curveSegments: 4 });
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) geo.attributes.uv.setXY(i, p.getX(i) / s + 0.5, p.getY(i) / s + 0.5);
  return geo.rotateX(-Math.PI / 2);
}

export class SudokuStage extends TableStage {
  constructor(container) {
    super(container, {
      bg: 0x26335f,
      floor: 0x1c2749,
      rim: 0x8a5a36,
      toon: true,
      tableW: 48,
      tableD: 48,
      drawFelt: drawCloth,
      camera: { land: [0, 14, 4], port: [0, 18, 4] },
    });
    this.scene.fog = null;
    this.margin = { top: 70, bottom: 150, left: 8, right: 8 };
    this.align = 0.5;
    this.boards = {};
    this.b = null;
    this.t = 0;
    this.onResize = () => this.fit();
    this.geo = tileGeometry(0.9);
    this.floorGeo = new THREE.ShapeGeometry(roundShape(0.92, 0.12)).rotateX(-Math.PI / 2);
    this.noteGeo = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);
    this.side = toonMat(0xc9b68c);
    this.sideMine = toonMat(0x6f9fd8);
    this.bindTap();
    this.frame.add((dt) => this.tick(dt));
  }

  setQuality(q) {
    super.setQuality(q);
    // 메모 글자가 작아서 낮음에서도 해상도는 넉넉하게 (그림자는 꺼진 그대로라 가벼움)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.resize();
  }

  // ---------- 화면 맞추기 ----------
  setMargin(m, align = 0.5) {
    Object.assign(this.margin, m);
    this.align = align;
    this.fit();
  }
  fit() {
    const tilt = this.portrait ? 0.06 : 0.15;
    fitBoard(this, { w: SPAN + EDGE * 2 + 0.4, d: SPAN + EDGE * 2 + 0.4, tilt, margin: this.margin, align: this.align });
    if (!this.titleMode) snapCamera(this);
  }

  // ---------- 판 만들기 ----------
  /** 칸 수에 맞는 판을 꺼냄 (한 번 만든 판은 다시 씀) */
  useBoard(n) {
    this.b = this.boards[n] ||= this.build(n);
    for (const b of Object.values(this.boards)) b.group.visible = b === this.b;
    this.b.tiles.forEach((m, i) => {
      m.userData.token++;
      m.userData.key = '';
      m.visible = false;
      this.b.notes[i].visible = false;
      this.b.notes[i].userData.key = '';
    });
    return this.b;
  }

  build(n) {
    const { bw, bh } = shape(n);
    const spanX = n + GAP * (n / bw - 1);
    const spanZ = n + GAP * (n / bh - 1);
    const k = SPAN / Math.max(spanX, spanZ);
    const group = new THREE.Group();
    group.scale.setScalar(k);
    group.position.y = LIFT;
    this.group.add(group);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(spanX + (EDGE * 2) / k, 0.3, spanZ + (EDGE * 2) / k), toonMat(0xa8693a));
    frame.position.y = -0.14;
    frame.castShadow = frame.receiveShadow = true;
    addOutline(frame, { thickness: 0.05 });
    group.add(frame);
    const pos = [];
    const cells = [];
    const tiles = [];
    const notes = [];
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n);
      const c = i % n;
      const p = new THREE.Vector3(c + 0.5 - spanX / 2 + GAP * Math.floor(c / bw), 0.02, r + 0.5 - spanZ / 2 + GAP * Math.floor(r / bh));
      pos.push(p);
      const tone = CELL.none[(Math.floor(r / bh) + Math.floor(c / bw)) % 2];
      const cell = new THREE.Mesh(this.floorGeo, toonMat(tone));
      cell.position.copy(p);
      cell.receiveShadow = true;
      cell.userData.tone = tone;
      const tile = new THREE.Mesh(this.geo, [toonMat(0xffffff), this.side]);
      tile.position.copy(p);
      tile.castShadow = tile.receiveShadow = true;
      tile.visible = false;
      tile.userData = { token: 0, key: '' };
      const cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      const map = new THREE.CanvasTexture(cv);
      map.colorSpace = THREE.SRGBColorSpace;
      const note = new THREE.Mesh(this.noteGeo, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
      note.position.copy(p).setY(0.03);
      note.visible = false;
      note.userData = { key: '', cv, map };
      group.add(cell, tile, note);
      cells.push(cell);
      tiles.push(tile);
      notes.push(note);
    }
    return { n, bw, k, group, pos, cells, tiles, notes, spanX, spanZ };
  }

  drawNotes(note, bits, focus) {
    const { cv, map } = note.userData;
    const { n, bw } = this.b;
    const ctx = cv.getContext('2d');
    const rows = Math.ceil(n / bw);
    const w = 128 / bw;
    const h = 128 / rows;
    ctx.clearRect(0, 0, 128, 128);
    ctx.font = `${n === 9 ? 42 : 48}px Jua, "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let d = 1; d <= n; d++) {
      if (!(bits & (1 << (d - 1)))) continue;
      const x = ((d - 1) % bw) * w + w / 2;
      const y = Math.floor((d - 1) / bw) * h + h / 2;
      if (d === focus) {
        ctx.fillStyle = '#ffc400';
        roundRect(ctx, x - 19, y - 20, 38, 40, 10);
        ctx.fill();
      }
      ctx.fillStyle = '#3c5272';
      ctx.fillText(String(d), x, y + 3);
    }
    map.needsUpdate = true;
  }

  // ---------- 그리기 ----------
  /**
   * 판 상태대로 조각과 색을 맞춤 (바뀐 칸만 움직임)
   * { v, given, notes, sel, bad:Set, hint:{cells,main,unit}|null } / instant: 움직임 없이 / wave: 처음 펼칠 때 차례로
   */
  paint({ v, given, notes, sel = -1, bad = new Set(), hint = null }, { instant = false, wave = false } = {}) {
    const b = this.b;
    const near = sel >= 0 ? shape(b.n).peers[sel] : [];
    const focus = sel >= 0 ? v[sel] : 0;
    for (let i = 0; i < v.length; i++) {
      const d = v[i];
      const kind = bad.has(i) ? 'bad' : given[i] ? 'given' : 'mine';
      const tile = b.tiles[i];
      const u = tile.userData;
      const key = d ? d + kind : '';
      if (key !== u.key) {
        const drop = d && !String(u.key).startsWith(String(d));
        u.key = key;
        if (d) {
          tile.material[0].map = canvasTexture('sd-' + key, (ctx, w, h) => drawFace(ctx, w, h, d, kind), 192, 192);
          tile.material[0].needsUpdate = true;
          tile.material[1] = given[i] ? this.side : this.sideMine;
          if (drop) this.drop(i, instant, wave ? (Math.floor(i / b.n) + (i % b.n)) * 0.04 : 0);
        } else this.lift(i, instant);
      }
      const inHint = hint?.cells?.includes(i);
      const mark = hint ? (i === hint.main ? 'main' : inHint ? 'hint' : hint.unit?.includes(i) ? 'peer' : 'none') : i === sel ? 'sel' : focus && d === focus ? 'same' : near.includes(i) ? 'peer' : 'none';
      tile.material[0].color.setHex(TILE[mark]);
      b.cells[i].material.color.setHex(mark === 'none' ? b.cells[i].userData.tone : (CELL[mark] ?? CELL.none[0]));
      const note = b.notes[i];
      const bits = d ? 0 : notes[i];
      const nk = `${bits}/${focus}`;
      if (bits && note.userData.key !== nk) this.drawNotes(note, bits, focus);
      note.userData.key = bits ? nk : '';
      note.visible = !!bits;
    }
    this.mainCell = hint ? (hint.main ?? -1) : -1;
    if (this.glow !== undefined && this.glow !== this.mainCell && this.glow >= 0) b.cells[this.glow]?.material.emissive.setHex(0);
    this.glow = this.mainCell;
  }

  move(i, opt, update) {
    const m = this.b.tiles[i];
    const token = ++m.userData.token;
    const y0 = this.b.pos[i].y;
    return tween({ ...opt, update: (k) => m.userData.token === token && update(m, k, y0) });
  }
  /** 위에서 톡 떨어져 끼워짐 */
  drop(i, instant, delay = 0) {
    const m = this.b.tiles[i];
    m.scale.setScalar(1);
    m.rotation.set(0, 0, 0);
    m.position.copy(this.b.pos[i]);
    if (instant) {
      m.userData.token++;
      m.visible = true;
      return;
    }
    m.visible = !delay;
    if (!delay) m.position.y += 1.3;
    this.move(i, { duration: 0.24, delay, ease: ease.inCubic }, (t, k, y) => {
      t.visible = true;
      t.position.y = y + (1 - k) * 1.3;
    });
  }
  lift(i, instant) {
    const m = this.b.tiles[i];
    if (instant) {
      m.userData.token++;
      m.visible = false;
      return;
    }
    this.move(i, { duration: 0.14 }, (t, k, y) => {
      t.position.y = y + k * 0.6;
      t.scale.setScalar(Math.max(0.01, 1 - k));
      if (k >= 1) t.visible = false;
    });
  }
  /** 줄·상자를 다 채우면 차례로 폴짝 */
  hop(cells, from, gap = 0.035, high = 0.45) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = this.b.pos[from];
    for (const i of cells) {
      if (i === from) continue; // 방금 놓은 조각은 떨어지는 중
      const far = Math.hypot(this.b.pos[i].x - a.x, this.b.pos[i].z - a.z);
      this.move(i, { duration: 0.34, delay: 0.26 + far * gap, ease: ease.linear }, (t, k, y) => {
        t.visible = true;
        t.position.y = y + Math.sin(k * Math.PI) * high;
      });
    }
  }
  /** 다 풀었을 때: 마지막 칸에서 물결이 퍼지며 한 바퀴 구름 */
  wave(from) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = this.b.pos[from];
    this.b.pos.forEach((p, i) => {
      if (i === from) return;
      const far = Math.hypot(p.x - a.x, p.z - a.z);
      this.move(i, { duration: 0.7, delay: 0.3 + far * 0.09, ease: ease.linear }, (t, k, y) => {
        t.visible = true;
        t.position.y = y + Math.sin(k * Math.PI) * 1.3;
        t.rotation.x = k >= 1 ? 0 : -k * Math.PI * 2;
      });
    });
  }

  tick(dt) {
    this.t += dt;
    if (this.mainCell >= 0) this.b.cells[this.mainCell].material.emissive.setHex(Math.sin(this.t * 6) > 0 ? 0x3a2400 : 0);
  }

  // ---------- 누르기 ----------
  cellAt(e) {
    const b = this.b;
    const p = b && groundPoint(this, e, LIFT + 0.1);
    if (!p) return -1;
    const x = p.x / b.k;
    const z = p.z / b.k;
    if (Math.abs(x) > b.spanX / 2 + 0.2 || Math.abs(z) > b.spanZ / 2 + 0.2) return -1;
    let best = -1;
    let d = 1;
    b.pos.forEach((q, i) => {
      const far = Math.max(Math.abs(q.x - x), Math.abs(q.z - z));
      if (far < d) [d, best] = [far, i];
    });
    return best;
  }
  bindTap() {
    const el = this.container;
    el.addEventListener('pointerdown', (e) => {
      if (this.titleMode || !this.b || e.button || !e.isPrimary) return;
      this.onTap?.(this.cellAt(e));
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') el.style.cursor = !this.titleMode && this.b && this.cellAt(e) >= 0 ? 'pointer' : '';
    });
  }

  /** 칸들을 감싸는 화면 사각형 (튜토리얼 강조용) */
  rectOf(cells) {
    const { pos, k } = this.b;
    const xs = [];
    const ys = [];
    for (const i of cells)
      for (const s of [-0.5, 0.5]) {
        const q = this.project(new THREE.Vector3((pos[i].x + s) * k, LIFT + 0.1, (pos[i].z + s) * k));
        xs.push(q.x);
        ys.push(q.y);
      }
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return new DOMRect(x, y, Math.max(...xs) - x, Math.max(...ys) - y);
  }
}
