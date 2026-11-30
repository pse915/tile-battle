// 궁궐 카드 게임 3D: 대청마루 나무 바닥 위 비단 방석, 가운데 낸 카드 더미, 상대 자리(뒷면 부채 + 이름패), 내 손패(카메라 앞 3D)
// - 카드 앞면은 고해상도 아틀라스 한 장 + 칸마다 공유 지오메트리 하나 (재질도 하나) → 그리기 호출·메모리 적게
// - 카메라는 위에서 약 61° 고정, pixelRatio는 2 이하, 아틀라스는 anisotropy 최대
// - 조작: 손패 톡 = 고르기(떠오름) · 가운데로 끌어 놓기 = 내기 · 못 내면 흔들리며 돌아옴
import { TableStage, THREE, canvasTexture } from '../../../shared/table3d.js';
import { tween, ease, wait, lerp } from '../../../shared/anim.js';
import { buildAtlas, cellUV, BACK, TINT } from './cards.js';
import { JOKER, LOW, power, titlesFor } from './rules.js';

const CARD_W = 1;
const CARD_H = 1.5;
const CARD_T = 0.012;
const PILE_SCALE = 0.95;
const OPP_SCALE = 0.55;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- 카드 메시 (아틀라스 칸마다 지오메트리 하나를 모든 카드가 나눠 씀) ----------
let atlasMat = null;
const geoByCell = new Map();
function cardGeo(cell) {
  if (geoByCell.has(cell)) return geoByCell.get(cell);
  const g = new THREE.BoxGeometry(CARD_W, CARD_T, CARD_H);
  const uv = g.attributes.uv;
  const f = cellUV(cell);
  const b = cellUV(BACK);
  // 면 순서: +x, -x, +y(앞면), -y(뒷면), +z, -z — 면마다 꼭짓점 4개
  for (let face = 0; face < 6; face++) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (face === 2) uv.setXY(i, lerp(f.u0, f.u1, u), lerp(f.v0, f.v1, v));
      else if (face === 3) uv.setXY(i, lerp(b.u0, b.u1, u), lerp(b.v0, b.v1, v));
      else uv.setXY(i, f.u0 + 0.004, f.v1 - 0.004); // 옆면: 한지 색 한 점
    }
  }
  uv.needsUpdate = true;
  geoByCell.set(cell, g);
  return g;
}
function makeCard(rank) {
  const m = new THREE.Mesh(cardGeo(rank === 'back' ? BACK : rank), atlasMat);
  m.castShadow = true;
  m.userData.rank = rank;
  return m;
}
function setCardRank(m, rank) {
  m.geometry = cardGeo(rank === 'back' ? BACK : rank);
  m.userData.rank = rank;
}

// ---------- 바닥·방석 그림 ----------
function drawSilk(ctx, w, h) {
  // 붉은 비단 + 금빛 구름 무늬 + 가장자리 띠
  const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.1, w / 2, h / 2, w * 0.7);
  g.addColorStop(0, '#b8392c');
  g.addColorStop(1, '#7c1f1a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(240,200,110,0.18)';
  ctx.lineWidth = 3;
  for (let y = 40; y < h; y += 90) {
    for (let x = (y / 90) % 2 ? 0 : 60; x < w; x += 120) {
      ctx.beginPath();
      ctx.arc(x - 12, y, 12, Math.PI, 0);
      ctx.arc(x + 12, y, 12, Math.PI, 0);
      ctx.arc(x, y - 6, 9, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
  }
  const bands = ['#2f4f8a', '#e7c46a', '#2f6b5a', '#e7c46a'];
  bands.forEach((c, i) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = 14;
    ctx.strokeRect(14 + i * 15, 14 + i * 15, w - 28 - i * 30, h - 28 - i * 30);
  });
  // 가운데 더미 자리: 옅은 금빛 원
  ctx.strokeStyle = 'rgba(240,200,110,0.35)';
  ctx.lineWidth = 6;
  ctx.setLineDash([18, 14]);
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w * 0.17, h * 0.2, 0, 0, Math.PI * 2);
  ctx.stroke();
}
function drawMaru(ctx, w, h) {
  // 대청마루: 긴 널빤지 + 결
  const planks = 10;
  const ph = h / planks;
  for (let i = 0; i < planks; i++) {
    const tone = 150 + ((i * 37) % 30);
    ctx.fillStyle = `rgb(${tone},${Math.round(tone * 0.68)},${Math.round(tone * 0.42)})`;
    ctx.fillRect(0, i * ph, w, ph);
    ctx.strokeStyle = 'rgba(60,35,15,0.25)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 6; k++) {
      ctx.beginPath();
      const y = i * ph + ph * (0.15 + k * 0.14);
      ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.02 + i + k) * 3);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40,22,10,0.55)';
    ctx.fillRect(0, i * ph, w, 3);
    const seam = ((i * 211) % w) | 0;
    ctx.fillRect(seam, i * ph, 3, ph);
  }
}
/** 먹물 번짐 텍스처 (판 끝·반정) */
function drawInk(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2;
    const r = w * (0.18 + ((k * 53) % 17) / 70);
    const g = ctx.createRadialGradient(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, 0, cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, r * 0.55);
    g.addColorStop(0, 'rgba(20,16,14,0.55)');
    g.addColorStop(1, 'rgba(20,16,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.32);
  g.addColorStop(0, 'rgba(15,12,10,0.95)');
  g.addColorStop(0.7, 'rgba(15,12,10,0.6)');
  g.addColorStop(1, 'rgba(15,12,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** 이름패 그림 */
function drawPlate(ctx, w, h, info) {
  ctx.clearRect(0, 0, w, h);
  const r = 28;
  ctx.beginPath();
  ctx.moveTo(r, 4);
  ctx.arcTo(w - 4, 4, w - 4, h - 4, r);
  ctx.arcTo(w - 4, h - 4, 4, h - 4, r);
  ctx.arcTo(4, h - 4, 4, 4, r);
  ctx.arcTo(4, 4, w - 4, 4, r);
  ctx.closePath();
  ctx.fillStyle = info.out ? 'rgba(232,196,106,0.95)' : 'rgba(250,243,226,0.94)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = info.turn ? '#ffd84d' : '#3a2416';
  ctx.stroke();
  ctx.fillStyle = '#2a1f17';
  ctx.textBaseline = 'middle';
  ctx.font = '600 44px "Jua", "IBM Plex Sans KR", sans-serif';
  ctx.textAlign = 'left';
  let name = `${info.emoji} ${info.name}`;
  while (ctx.measureText(name).width > w - 170 && name.length > 3) name = name.slice(0, -2) + '…';
  ctx.fillText(name, 22, 50);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#7c1f1a';
  ctx.fillText(`${info.score}점`, w - 22, 50);
  ctx.textAlign = 'left';
  ctx.font = '600 36px "Jua", "IBM Plex Sans KR", sans-serif';
  ctx.fillStyle = '#5a3a22';
  const status = info.out ? `🎉 ${info.outPlace}등으로 털었어요` : info.passed ? '넘김' : `🂠 ${info.count}장`;
  ctx.fillText(status, 22, 108);
  if (info.title) {
    ctx.textAlign = 'right';
    ctx.fillStyle = info.title === '영의정' ? '#8a5a00' : info.title === '머슴' ? '#555' : '#2f4f8a';
    ctx.fillText(info.title, w - 22, 108);
  }
}

export class PCStage {
  constructor(container) {
    this.stage = new TableStage(container, {
      bg: 0x2a1c12,
      rim: 0xc89a3a,
      exposure: 0.95,
      tableW: 11,
      tableD: 8,
      drawFelt: drawSilk,
      fitWidth: 7.8,
      // 위에서 약 61° (tan⁻¹(10.8/6.0))
      camera: { land: [0, 10.8, 6.0], target: [0, 0, 0.55], port: [0, 9.4, 5.2], portTarget: [0, 0, 1.5] },
    });
    this.s = this.stage;
    this.s.scene.fog = new THREE.Fog(0x2a1c12, 22, 48);
    this.me = -1;
    this.n = 0;
    this.seats = []; // 상대 자리: { group, fan:[], plate, tex, key, pos }
    this.pile = []; // 더미 메시들
    this.hand = []; // 내 손패 메시 (순서 = 화면 왼쪽부터)
    this.handRanks = [];
    this.selected = new Set(); // 손패 인덱스
    this.sortMode = 'rank';
    this.revo = false;
    this.onSelect = null;
    this.onDrop = null;
    this.handEnabled = false;
    this.anchorNdcY = -0.66;
    this.build();
    this.bindHand();
    this.s.onResize = () => this.layoutAll();
  }

  setQuality(q) {
    this.s.setQuality(q);
    // 카드 숫자가 또렷하게: 낮음에서도 pixelRatio를 2까지 (그 대신 그림자·후처리는 끔)
    this.s.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.s.resize();
    if (atlasMat) atlasMat.map.anisotropy = this.s.renderer.capabilities.getMaxAnisotropy();
    if (this.s.composer) this.s.composer = null; // 후처리 없이 (휴대폰 60fps)
  }
  setTitleMode(on) {
    this.s.setTitleMode(on);
    this.handGroup.visible = !on;
  }

  build() {
    const g = this.s.group;
    const scene = this.s.scene;
    // 아틀라스
    const tex = new THREE.CanvasTexture(buildAtlas());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    // 조명 영향 없이 그림 색 그대로 (2D만큼 또렷한 숫자)
    atlasMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    // 대청마루 바닥 (방석 밑)
    const maru = canvasTexture('pc-maru', drawMaru, 1024, 1024);
    maru.wrapS = maru.wrapT = THREE.RepeatWrapping;
    maru.repeat.set(4, 4);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: maru, roughness: 0.6, color: 0x9c8068 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.31;
    floor.receiveShadow = true;
    scene.add(floor);
    // 방석 술 (네 귀퉁이)
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 10), new THREE.MeshStandardMaterial({ color: 0xe7c46a, roughness: 0.5 }));
      tassel.rotation.z = (sx * Math.PI) / 2.6;
      tassel.position.set(sx * 5.75, -0.1, sz * 4.25);
      scene.add(tassel);
    });
    // 더미 받침 빛 (반정 때 잠깐 붉게)
    this.pileGlow = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.12, depthWrite: false }));
    this.pileGlow.rotation.x = -Math.PI / 2;
    this.pileGlow.position.y = 0.004;
    g.add(this.pileGlow);
    this.pileGroup = new THREE.Group();
    g.add(this.pileGroup);
    // 먹물 번짐 판
    const ink = canvasTexture('pc-ink', drawInk, 512, 512);
    this.ink = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ink, transparent: true, opacity: 0, depthWrite: false }));
    this.ink.rotation.x = -Math.PI / 2;
    this.ink.position.y = 0.02;
    this.ink.visible = false;
    this.ink.renderOrder = 3;
    g.add(this.ink);
    // 내 손패 (카메라에 붙은 그룹)
    this.handGroup = new THREE.Group();
    scene.add(this.handGroup);
    this.handInner = new THREE.Group();
    this.handGroup.add(this.handInner);
    // 내 자리 표시 (방석 아래쪽)
    this.myPlate = this.makePlate();
    this.myPlate.sprite.position.set(0, 0.5, 3.4);
    g.add(this.myPlate.sprite);
    let t = 0;
    this.s.frame.add((dt) => {
      t += dt;
      this.placeHand();
      this.pileGlow.material.opacity = this.revo ? 0.3 + Math.sin(t * 3) * 0.08 : 0.12;
    });
  }

  makePlate() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 150;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sprite.renderOrder = 5;
    sprite.scale.set(2.3, 0.67, 1);
    return { c, tex, sprite, key: '' };
  }
  paintPlate(p, info) {
    const key = JSON.stringify(info);
    if (p.key === key) return;
    p.key = key;
    drawPlate(p.c.getContext('2d'), p.c.width, p.c.height, info);
    p.tex.needsUpdate = true;
  }

  // ---------- 자리 ----------
  /** 상대 자리 위치: 내 자리(아래)를 빼고 왼쪽 → 위 → 오른쪽 */
  seatPos(i) {
    const k = (i - this.me + this.n) % this.n; // 1..n-1
    const m = this.n - 1;
    const ang = Math.PI + 0.3 - ((k - 1) / Math.max(1, m - 1)) * (Math.PI + 0.6);
    const port = this.s.portrait;
    const rx = port ? 2.55 : 4.4;
    const wide = this.s.camera.aspect > 1.8; // 납작한 가로 폰: 위쪽 자리를 HUD 아래로
    const rz = port ? 2.7 : wide ? 2.45 : 2.9;
    return new THREE.Vector3(Math.cos(m === 1 ? Math.PI / 2 : ang) * rx, 0, -Math.sin(m === 1 ? Math.PI / 2 : ang) * rz - 0.2 + (port ? -0.4 : 0));
  }
  get mySeatPos() {
    return new THREE.Vector3(0, 0, 3.4);
  }
  posOf(seat) {
    return seat === this.me || this.me < 0 && seat === 0 ? this.mySeatPos : this.seatPos(seat);
  }

  ensureSeats(n, me) {
    if (this.n === n && this.me === me && this.seats.length) return;
    this.n = n;
    this.me = me;
    this.seats.forEach((s) => s && this.s.group.remove(s.group));
    this.seats = [];
    for (let i = 0; i < n; i++) {
      if (i === me) {
        this.seats.push(null);
        continue;
      }
      const group = new THREE.Group();
      const plate = this.makePlate();
      group.add(plate.sprite);
      const fanGroup = new THREE.Group();
      group.add(fanGroup);
      this.s.group.add(group);
      this.seats.push({ group, plate, fanGroup, fan: [], count: -1 });
    }
    this.layoutAll();
  }

  layoutAll() {
    for (let i = 0; i < this.n; i++) {
      const s = this.seats[i];
      if (!s) continue;
      const p = this.seatPos(i);
      s.group.position.copy(p);
      s.group.rotation.y = Math.atan2(-p.x, -p.z) + Math.PI; // 부채가 가운데를 보게
      s.plate.sprite.position.set(0, 0.9, -0.35);
      // 좁은 세로 화면: 위쪽 자리 이름패가 겹치지 않게 앞뒤로 엇갈림
      if (this.s.portrait && Math.abs(p.x) < 2 && this.n >= 5) {
        const k = (i - this.me + this.n) % this.n;
        const wpos = new THREE.Vector3(p.x, 0.9, p.z + (k % 2 ? -0.55 : 0.5));
        s.group.updateMatrixWorld(true);
        s.plate.sprite.position.copy(s.group.worldToLocal(wpos));
      }
      const k = (this.s.container.clientHeight || innerHeight) < 500 ? 1.35 : 1; // 낮은 화면은 이름패를 크게
      const pk = this.s.portrait ? 1.3 : k;
      s.plate.sprite.scale.set(2.3 * pk, 0.67 * pk, 1);
    }
    this.myPlate.sprite.visible = false; // 내 점수는 HUD 점수판에
    this.layoutHand(false);
  }

  /** 상대 뒷면 부채 (장수만큼, 최대 12장 보임) */
  setFan(i, count) {
    const s = this.seats[i];
    if (!s || s.count === count) return;
    s.count = count;
    const show = Math.min(count, 12);
    while (s.fan.length < show) {
      const m = makeCard('back');
      m.scale.setScalar(OPP_SCALE);
      s.fanGroup.add(m);
      s.fan.push(m);
    }
    while (s.fan.length > show) s.fanGroup.remove(s.fan.pop());
    s.fan.forEach((m, k) => {
      const t = show > 1 ? k / (show - 1) - 0.5 : 0;
      m.position.set(t * Math.min(1.6, show * 0.16), 0.02 + k * 0.004, Math.abs(t) * 0.12);
      m.rotation.set(0, -t * 0.7, 0);
    });
  }

  /** 상태 전체 맞추기 (애니메이션 없이) */
  sync(v, players, me) {
    this.ensureSeats(v.n, me);
    this.revo = v.revo;
    const titles = v.order ? titlesFor(v.n) : null;
    for (let i = 0; i < v.n; i++) {
      const p = players[i] || { emoji: '', name: '' };
      const info = {
        emoji: p.emoji,
        name: p.name,
        score: v.scores[i],
        count: v.counts[i],
        passed: !!v.passed[i] && v.phase === 'play',
        out: v.out.includes(i),
        outPlace: v.out.indexOf(i) + 1,
        title: titles && v.places[i] >= 0 ? titles[v.places[i]] : '',
        turn: v.turn === i && v.phase !== 'over',
      };
      if (i === me) this.paintPlate(this.myPlate, info);
      else {
        this.paintPlate(this.seats[i].plate, info);
        this.setFan(i, v.counts[i]);
      }
    }
    this.syncPile(v.trick);
    if (me >= 0 && v.hand) this.setHand(v.hand);
    else this.setHand([]);
  }

  // ---------- 더미 ----------
  pileSlot(k) {
    // k번째 낸 묶음: 살짝 돌려 겹쳐 쌓기
    const rot = ((k * 47) % 30) / 100 - 0.15;
    return { y: 0.02 + k * 0.03, rot, dx: (((k * 31) % 7) - 3) * 0.06, dz: (((k * 17) % 5) - 2) * 0.05 };
  }
  cardInSet(j, cnt) {
    const spread = cnt > 1 ? 0.36 : 0;
    return (j - (cnt - 1) / 2) * spread;
  }
  syncPile(trick) {
    const key = JSON.stringify(trick.map((t) => t.cards));
    if (this.pileKey === key) return;
    this.pileKey = key;
    this.pile.forEach((m) => this.pileGroup.remove(m));
    this.pile = [];
    trick.slice(-6).forEach((t, k) => {
      const sl = this.pileSlot(k);
      t.cards.forEach((c, j) => {
        const m = makeCard(c);
        m.scale.setScalar(PILE_SCALE);
        m.position.set(sl.dx + this.cardInSet(j, t.cards.length) * Math.cos(sl.rot), sl.y + j * 0.003, sl.dz - this.cardInSet(j, t.cards.length) * Math.sin(sl.rot));
        m.rotation.y = sl.rot;
        this.pileGroup.add(m);
        this.pile.push(m);
      });
    });
    this.pileCount = Math.min(trick.length, 6);
  }

  /** 누가 냈을 때: 그 자리(또는 내 손패)에서 더미로 날아감 */
  async animPlay(seat, cards, trickLen, fromHandIdx = null) {
    const k = Math.min(trickLen - 1, 5);
    const sl = this.pileSlot(k);
    const flying = [];
    if (fromHandIdx && fromHandIdx.length) {
      // 내 손패 메시를 그대로 떼어 날려 보냄
      fromHandIdx
        .slice()
        .sort((a, b) => b - a)
        .forEach((idx) => {
          const m = this.hand[idx];
          if (!m) return;
          this.pileGroup.attach(m);
          flying.push(m);
          this.hand.splice(idx, 1);
          this.handRanks.splice(idx, 1);
        });
      flying.reverse();
      this.selected.clear();
      this.layoutHand(true);
    } else {
      const from = this.posOf(seat);
      cards.forEach((c) => {
        const m = makeCard(c);
        m.scale.setScalar(OPP_SCALE);
        m.position.set(from.x, 0.6, from.z);
        m.rotation.set(Math.PI, 0, 0); // 뒷면이 보이게 들고 와서
        this.pileGroup.add(m);
        flying.push(m);
      });
      if (this.seats[seat]) this.setFan(seat, Math.max(0, this.seats[seat].count - cards.length));
    }
    // 더미 정리 (6묶음이 넘으면 맨 아래부터 치움)
    const dur = reduceMotion() ? 0.12 : 0.42;
    await Promise.all(
      flying.map((m, j) => {
        const x = sl.dx + this.cardInSet(j, flying.length) * Math.cos(sl.rot);
        const z = sl.dz - this.cardInSet(j, flying.length) * Math.sin(sl.rot);
        const q0 = m.quaternion.clone();
        const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sl.rot, 0));
        const p0 = m.position.clone();
        const s0 = m.scale.x;
        return tween({
          duration: dur,
          delay: j * 0.05,
          ease: ease.outCubic,
          update: (t) => {
            m.position.set(lerp(p0.x, x, t), lerp(p0.y, sl.y + j * 0.003, t) + Math.sin(t * Math.PI) * 1.1, lerp(p0.z, z, t));
            m.quaternion.slerpQuaternions(q0, q1, t);
            m.scale.setScalar(lerp(s0, PILE_SCALE, t));
          },
        });
      }),
    );
    this.pile.push(...flying);
    this.s.shake = Math.max(this.s.shake, 0.08 * cards.length);
    this.pileKey = null; // 다음 sync에서 정확한 더미로 다시 맞춤
  }

  /** 묶음 끝: 더미를 옆으로 쓸어 냄 */
  async animClear() {
    const ms = this.pile.slice();
    this.pile = [];
    this.pileKey = JSON.stringify([]);
    await Promise.all(
      ms.map((m, i) => {
        const p0 = m.position.clone();
        return tween({
          duration: reduceMotion() ? 0.1 : 0.45,
          delay: i * 0.01,
          ease: ease.inCubic,
          update: (t) => m.position.set(lerp(p0.x, 6.5, t), p0.y + t * 0.3, lerp(p0.z, -3.8, t)),
        });
      }),
    );
    ms.forEach((m) => this.pileGroup.remove(m));
  }

  /** 넘김: 그 자리 이름패가 살짝 가라앉음 */
  async animPass(seat) {
    const s = this.seats[seat];
    const sp = s ? s.plate.sprite : this.myPlate.sprite;
    const y0 = sp.position.y;
    await tween({ duration: 0.3, update: (t) => (sp.position.y = y0 - Math.sin(t * Math.PI) * 0.15) });
  }

  /** 먹물 번짐 (반정·판 끝) */
  async animInk(size = 9, hold = 0.6) {
    const m = this.ink;
    m.visible = true;
    await tween({
      duration: reduceMotion() ? 0.2 : 0.9,
      ease: ease.outCubic,
      update: (t) => {
        m.scale.set(0.5 + t * size, 0.5 + t * size, 1);
        m.material.opacity = Math.min(0.85, t * 1.4);
      },
    });
    await wait(hold);
    await tween({ duration: 0.6, update: (t) => (m.material.opacity = 0.85 * (1 - t)) });
    m.visible = false;
  }

  /** 혁명: 먹물 + 더미 받침이 붉게 + 크게 흔들림 */
  async animRevo(on) {
    this.revo = on;
    this.pileGlow.material.color.set(on ? 0xff4a3a : 0xffe6a0);
    this.s.shake = 0.6;
    await this.animInk(6, 0.3);
  }

  /** 반정: 먹물이 크게 번지고 판이 흔들리며 더미 받침이 잠깐 붉게 */
  async animBanjeong() {
    this.pileGlow.material.color.set(0xff4a3a);
    this.s.shake = 0.8;
    await this.animInk(9, 0.45);
    this.pileGlow.material.color.set(0xffe6a0);
  }

  /** 카드 바꾸기: 뒷면 카드가 from → to 로 날아감 */
  async animSwap(from, to, count) {
    const a = this.posOf(from);
    const b = this.posOf(to);
    const ms = Array.from({ length: count }, () => {
      const m = makeCard('back');
      m.scale.setScalar(OPP_SCALE);
      m.position.set(a.x, 0.6, a.z);
      this.s.group.add(m);
      return m;
    });
    await Promise.all(
      ms.map((m, j) =>
        tween({
          duration: reduceMotion() ? 0.15 : 0.8,
          delay: j * 0.12,
          ease: ease.inOutCubic,
          update: (t) => {
            m.position.set(lerp(a.x, b.x, t) + (j - 0.5) * 0.4, 0.6 + Math.sin(t * Math.PI) * 2, lerp(a.z, b.z, t));
            m.rotation.y = t * Math.PI * 2;
          },
        }),
      ),
    );
    ms.forEach((m) => this.s.group.remove(m));
  }

  // ---------- 내 손패 ----------
  sortedOrder(hand) {
    const rev = this.revo;
    const cnt = {};
    hand.forEach((c) => (cnt[c] = (cnt[c] || 0) + 1));
    const key = (c) => (this.sortMode === 'group' ? -(c === JOKER ? 9 : cnt[c]) * 100 : 0) + (LOW + 1 - power(c, rev)) * 2 + (c === JOKER ? -1 : 0);
    return hand.slice().sort((a, b) => key(a) - key(b) || a - b);
  }
  /** 손패를 새 목록으로 (같은 카드는 메시를 다시 씀) */
  setHand(hand) {
    const want = this.sortedOrder(hand);
    if (want.join() === this.handRanks.join()) return;
    const selRanks = [...this.selected].map((i) => this.handRanks[i]);
    const pool = this.hand.slice();
    this.hand = want.map((r) => {
      const i = pool.findIndex((m) => m.userData.rank === r);
      if (i >= 0) return pool.splice(i, 1)[0];
      const m = makeCard(r);
      m.castShadow = false;
      this.handInner.add(m);
      return m;
    });
    pool.forEach((m) => this.handInner.remove(m));
    this.handRanks = want;
    // 고른 것 유지 (같은 단계 수만큼)
    this.selected.clear();
    selRanks.forEach((r) => {
      const i = this.handRanks.findIndex((x, k) => x === r && !this.selected.has(k));
      if (i >= 0) this.selected.add(i);
    });
    this.layoutHand(true);
  }
  resort() {
    this.handRanks = [];
    const h = this.hand.map((m) => m.userData.rank);
    this.setHand(h);
  }
  setSort(mode) {
    this.sortMode = mode;
    this.resort();
  }

  /** 손패 그룹을 카메라 앞 아래쪽에 붙임 (매 프레임) */
  placeHand() {
    const cam = this.s.camera;
    const d = 5;
    const v = new THREE.Vector3(0, this.anchorNdcY, 0.5).unproject(cam).sub(cam.position).normalize();
    this.handGroup.position.copy(cam.position).addScaledVector(v, d);
    this.handGroup.quaternion.copy(cam.quaternion);
    this.handDist = d;
  }
  /** 화면에 보이는 손패 영역 크기 (월드 단위, 거리 d) */
  handView() {
    const cam = this.s.camera;
    const vh = 2 * 5 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    return { w: vh * cam.aspect, h: vh };
  }
  /** 손패 놓을 자리 계산 */
  handSlots() {
    const n = this.hand.length;
    const { w, h } = this.handView();
    const port = this.s.portrait;
    const rows = port && n > 8 ? 2 : 1;
    const per = Math.ceil(n / rows);
    const cw = Math.min(w * (port ? 0.18 : 0.085), h * (port ? 0.12 : 0.15));
    const ch = cw * 1.5;
    // 가로 화면: 오른쪽 버튼 자리를 비움
    const reserve = port ? 0 : Math.min(0.2, 150 / this.s.container.clientWidth) * w;
    const usable = w * 0.94 - reserve - cw;
    const cx = -reserve / 2;
    const step = per > 1 ? Math.min(cw * 0.78, usable / (per - 1)) : 0;
    // 세로: 아래 버튼 줄(약 8%) 위로 두 줄 손패
    this.anchorNdcY = port ? (rows === 2 ? -0.6 : -0.7) : -0.7;
    return this.hand.map((_, i) => {
      const row = rows === 2 ? (i < per ? 0 : 1) : 0;
      const col = row ? i - per : i;
      const inRow = row ? n - per : Math.min(n, per);
      const x = cx + (col - (inRow - 1) / 2) * step;
      const y = rows === 2 ? (row === 0 ? ch * 0.36 : -ch * 0.36) : 0;
      const sel = this.selected.has(i);
      return { x, y: y + (sel ? ch * 0.22 : 0), z: i * 0.004 + row * 0.08 + (sel ? 0.05 : 0), s: cw, rotZ: rows === 1 ? -(x / (w * 0.5)) * 0.06 : 0 };
    });
  }
  layoutHand(animate = true) {
    const slots = this.handSlots();
    this.hand.forEach((m, i) => {
      const sl = slots[i];
      // 카드 앞면(+y)이 카메라를 보게: x축으로 90° 세움
      const target = { x: sl.x, y: sl.y, z: sl.z };
      m.userData.slot = sl;
      if (m.parent !== this.handInner) this.handInner.add(m);
      if (!animate || reduceMotion()) {
        m.position.set(target.x, target.y, target.z);
        m.rotation.set(Math.PI / 2, 0, 0);
        m.rotateY(sl.rotZ);
        m.scale.setScalar(sl.s);
        return;
      }
      const p0 = m.position.clone();
      const s0 = m.scale.x;
      const q0 = m.quaternion.clone();
      const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sl.rotZ));
      m.userData.tw = (m.userData.tw || 0) + 1;
      const tok = m.userData.tw;
      tween({
        duration: 0.22,
        ease: ease.outCubic,
        update: (t) => {
          if (m.userData.tw !== tok) return;
          m.position.set(lerp(p0.x, target.x, t), lerp(p0.y, target.y, t), lerp(p0.z, target.z, t));
          m.quaternion.slerpQuaternions(q0, q1, t);
          m.scale.setScalar(lerp(s0, sl.s, t));
        },
      });
    });
  }

  toggle(i) {
    if (this.selected.has(i)) this.selected.delete(i);
    else this.selected.add(i);
    this.layoutHand(true);
    this.onSelect?.(this.selectedRanks());
  }
  setSelection(idx) {
    this.selected = new Set(idx);
    this.layoutHand(true);
    this.onSelect?.(this.selectedRanks());
  }
  selectedRanks() {
    return [...this.selected].sort((a, b) => a - b).map((i) => this.handRanks[i]);
  }
  selectedIdx() {
    return [...this.selected].sort((a, b) => a - b);
  }

  /** 못 내는 조합: 고른 카드가 좌우로 흔들리다 제자리로 */
  async shakeSelection() {
    const ms = this.selectedIdx().map((i) => this.hand[i]);
    const base = ms.map((m) => m.position.x);
    await tween({
      duration: 0.45,
      ease: ease.linear || ((t) => t),
      update: (t) => ms.forEach((m, k) => (m.position.x = base[k] + Math.sin(t * Math.PI * 8) * 0.06 * (1 - t))),
    });
    this.layoutHand(true);
  }

  /** 손패 누르기·끌기 (TableStage의 onPick 대신 직접 처리) */
  bindHand() {
    const el = this.s.container;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const toNdc = (e) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      return ndc;
    };
    const hit = (e) => {
      if (!this.hand.length || !this.handGroup.visible) return -1;
      ray.setFromCamera(toNdc(e), this.s.camera);
      const hits = ray.intersectObjects(this.hand, false);
      if (!hits.length) return -1;
      // 겹친 카드는 맨 앞(오른쪽 위) 것이 먼저 맞음
      return this.hand.indexOf(hits[0].object);
    };
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (this.s.titleMode) return;
      const i = hit(e);
      if (i < 0) return;
      drag = { i, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* 합성 이벤트 등 */
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = e.clientY - drag.y;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.hypot(dx, dy) > 12) {
        drag.moved = true;
        if (!this.selected.has(drag.i)) this.onTapCard?.(drag.i, true);
        drag.idx = this.selectedIdx();
        drag.base = drag.idx.map((k) => this.hand[k].position.clone());
      }
      if (drag.moved) {
        // 손패 평면 위로 따라 움직임 (픽셀 → 월드)
        const { h } = this.handView();
        const k = h / el.clientHeight;
        drag.idx.forEach((ix, j) => {
          const m = this.hand[ix];
          m.userData.tw = (m.userData.tw || 0) + 1;
          m.position.set(drag.base[j].x + dx * k, drag.base[j].y - dy * k, drag.base[j].z + 0.3);
        });
      }
    });
    const up = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      if (!d.moved) return this.onTapCard?.(d.i, false);
      // 화면 위쪽 60%까지 끌어 올렸으면 내기
      const r = el.getBoundingClientRect();
      if (e.clientY < r.top + r.height * 0.6 && this.handEnabled) this.onDrop?.();
      else this.layoutHand(true);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    // 마우스 올리면 커서
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || drag) return;
      el.style.cursor = hit(e) >= 0 && this.handEnabled ? 'pointer' : '';
    });
  }

  /** 차례 빛 */
  setTurn(seat, mine) {
    const tg = this.s.turnGlow;
    if (seat < 0) return tg.set(null);
    if (seat === this.me) return tg.set(() => this.hand, { mine: true, face: 'front' });
    const s = this.seats[seat];
    if (s) tg.set(() => (s.fan.length ? s.fan : [s.plate.sprite]), { mine: false });
  }

  /** 3D 위치 → 화면 */
  screenOf(seat) {
    const p = this.posOf(seat).clone();
    p.y = 1;
    return this.s.project(p);
  }
}

export { TINT };
