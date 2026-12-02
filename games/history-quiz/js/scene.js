// 역사왕중왕전 — 3D 어전: 화문석 바닥, 붉은 기둥과 단청, 소반 위 두루마리와 옥새. 문제·보기는 HTML이 맡고 3D는 무대
import { TableStage, THREE, canvasTexture, roundRect } from '../../../shared/table3d.js';
import { tween, ease, lerp } from '../../../shared/anim.js';

function drawMat(ctx, w, h) {
  // 화문석(꽃돗자리) 느낌: 짚 색 바탕 + 가로 결 + 붉은·푸른 테두리 무늬
  ctx.fillStyle = '#d9b77a';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 6) {
    ctx.fillStyle = y % 12 ? 'rgba(120,80,30,0.10)' : 'rgba(255,240,200,0.12)';
    ctx.fillRect(0, y, w, 3);
  }
  const band = (m, c, t) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = t;
    ctx.strokeRect(m, m, w - 2 * m, h - 2 * m);
  };
  band(26, '#8e2a2a', 16);
  band(52, '#1f5f74', 8);
  // 가운데 꽃무늬
  ctx.save();
  ctx.translate(w / 2, h / 2);
  for (let k = 0; k < 8; k++) {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = k % 2 ? 'rgba(142,42,42,0.35)' : 'rgba(31,95,116,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, -60, 22, 52, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const dancheong = () =>
  canvasTexture('hq:dancheong', (ctx, w, h) => {
    ctx.fillStyle = '#2f7d6d';
    ctx.fillRect(0, 0, w, h);
    const cols = ['#e2b23b', '#c83e3e', '#f4efe1', '#2b4f8c'];
    for (let x = 0; x < w; x += 32) {
      cols.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(x + 16, h / 2, 14 - i * 3.2, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.fillStyle = '#c83e3e';
    ctx.fillRect(0, 0, w, 6);
    ctx.fillRect(0, h - 6, w, 6);
  }, 256, 64);

const paperTex = () =>
  canvasTexture('hq:paper', (ctx, w, h) => {
    ctx.fillStyle = '#f3e6c4';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(120,90,40,0.25)';
    for (let i = 0; i < 9; i++) {
      roundRect(ctx, 40 + i * 50, 40, 18, h - 80, 6);
      ctx.fill();
    }
  }, 512, 256);

export class PalaceStage extends TableStage {
  constructor(el) {
    super(el, {
      bg: 0x24161a,
      drawFelt: drawMat,
      tableW: 14,
      tableD: 9,
      rim: 0x6b2b22,
      floor: 0x1a0f12,
      exposure: 0.95,
      camera: { land: [0, 9.5, 9.5], port: [0, 10, 10], target: [0, 0.8, -0.6], portTarget: [0, 0.8, -0.6] },
    });
    this.buildHall();
  }

  buildHall() {
    const g = this.group;
    const red = new THREE.MeshStandardMaterial({ color: 0xa3312b, roughness: 0.5 });
    const dan = new THREE.MeshStandardMaterial({ map: dancheong(), roughness: 0.7 });
    // 기둥 4개 + 위 단청 띠
    for (const x of [-6.2, 6.2])
      for (const z of [-3.6, 1.5]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 6, 20), red);
        p.position.set(x, 3, z);
        p.castShadow = true;
        this.scene.add(p);
      }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.6, 0.6), [dan, dan, red, red, dan, dan]);
    beam.position.set(0, 5.8, -3.6);
    this.scene.add(beam);
    // 일월오봉도 느낌의 병풍 (해·달·다섯 봉우리, 직접 그림)
    const screenTex = canvasTexture('hq:screen', (ctx, w, h) => {
      ctx.fillStyle = '#1d4a6b';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#e94b3c';
      ctx.beginPath();
      ctx.arc(w * 0.2, h * 0.24, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4efe1';
      ctx.beginPath();
      ctx.arc(w * 0.8, h * 0.24, 30, 0, Math.PI * 2);
      ctx.fill();
      const peaks = [0.1, 0.3, 0.5, 0.7, 0.9];
      peaks.forEach((px, i) => {
        ctx.fillStyle = i === 2 ? '#2e7d4f' : '#3c8c5a';
        ctx.beginPath();
        ctx.moveTo(w * (px - 0.14), h * 0.85);
        ctx.lineTo(w * px, h * (i === 2 ? 0.32 : 0.45));
        ctx.lineTo(w * (px + 0.14), h * 0.85);
        ctx.fill();
      });
      ctx.fillStyle = '#5bb6d9';
      ctx.fillRect(0, h * 0.85, w, h * 0.15);
    }, 512, 256);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(11, 4.6), new THREE.MeshStandardMaterial({ map: screenTex, roughness: 0.9 }));
    screen.position.set(0, 2.9, -3.75);
    this.scene.add(screen);
    // 소반
    const lac = new THREE.MeshStandardMaterial({ color: 0x7a1f1a, roughness: 0.35 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.18, 2.4), lac);
    top.position.set(0, 0.62, -0.6);
    top.castShadow = top.receiveShadow = true;
    g.add(top);
    for (const x of [-2.3, 2.3])
      for (const z of [-1.6, 0.4]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.6, 0.16), lac);
        leg.position.set(x, 0.3, z);
        g.add(leg);
      }
    // 두루마리: 종이 + 양쪽 축
    this.scroll = new THREE.Group();
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.6), new THREE.MeshStandardMaterial({ map: paperTex(), roughness: 0.9, side: THREE.DoubleSide }));
    this.paper.rotation.x = -Math.PI / 2;
    this.scroll.add(this.paper);
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x5a3a1c, roughness: 0.5 });
    this.rods = [-1, 1].map((sx) => {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.8, 12), rodMat);
      r.rotation.x = Math.PI / 2;
      r.position.set(sx * 1.85, 0.06, 0);
      this.scroll.add(r);
      return r;
    });
    this.scroll.position.set(-0.5, 0.73, -0.6);
    g.add(this.scroll);
    // 옥새
    this.seal = new THREE.Group();
    const jade = new THREE.MeshStandardMaterial({ color: 0x6fbf9a, roughness: 0.25, metalness: 0.1 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 0.7), jade);
    base.position.y = 0.21;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), jade);
    knob.position.y = 0.6;
    const ink = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.02, 0.66), new THREE.MeshStandardMaterial({ color: 0xc0262d }));
    ink.position.y = 0.01;
    this.seal.add(base, knob, ink);
    this.seal.traverse((m) => (m.castShadow = true));
    this.seal.position.set(1.9, 0.71, -0.6);
    this.sealHome = this.seal.position.clone();
    g.add(this.seal);
    // 붉은 인주 자국 (옥새 찍으면 보임)
    this.stamp = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ color: 0xc0262d, transparent: true, opacity: 0 }));
    this.stamp.rotation.x = -Math.PI / 2;
    this.stamp.position.set(0.5, 0.735, -0.6);
    g.add(this.stamp);
  }

  /** 새 문제: 두루마리가 펼쳐짐 */
  unroll() {
    this.stamp.material.opacity = 0;
    return tween({
      duration: 0.7,
      ease: ease.outCubic,
      update: (k) => {
        const s = Math.max(0.05, k);
        this.paper.scale.x = s;
        this.rods[0].position.x = -1.85 * s;
        this.rods[1].position.x = 1.85 * s;
      },
    });
  }

  /** 정답 공개: 옥새 쾅 */
  stampSeal() {
    const from = this.sealHome.clone();
    const to = new THREE.Vector3(0.5, 0.73, -0.6);
    return tween({
      duration: 0.55,
      ease: ease.inOutCubic,
      update: (k) => {
        this.seal.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) + Math.sin(k * Math.PI) * 1.2, lerp(from.z, to.z, k));
      },
    }).then(() => {
      this.shake = 0.35;
      this.stamp.material.opacity = 0.85;
      return tween({ duration: 0.45, delay: 0.15, update: (k) => this.seal.position.lerpVectors(to, this.sealHome, k) });
    });
  }
}
