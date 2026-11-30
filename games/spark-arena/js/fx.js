// 번개 광장 효과: 미리 만든 풀에서 꺼내 쓰는 가벼운 입자들.
// 빛(덧셈 스프라이트)·조각(중력+작아짐)·연기(커지며 흐려짐)·고리·탄 꼬리.
import { THREE } from '../../../shared/table3d.js';

let glowTex = null;
function glow() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

export class FxSystem {
  constructor(group) {
    this.group = group;
    this.live = [];
    this.lite = false; // 저사양: 입자 수 절반
    const pool = (n, make) => Array.from({ length: n }, () => {
      const m = make();
      m.visible = false;
      group.add(m);
      return m;
    });
    this.sprites = pool(70, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
    const chunk = new THREE.IcosahedronGeometry(0.07, 0);
    this.chunks = pool(110, () => new THREE.Mesh(chunk, new THREE.MeshBasicMaterial({ color: 0xffffff })));
    const puffGeo = new THREE.IcosahedronGeometry(0.22, 1);
    this.puffs = pool(40, () => new THREE.Mesh(puffGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false })));
    const ringGeo = new THREE.RingGeometry(0.82, 1, 32);
    this.rings = pool(16, () => {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.rotation.x = -Math.PI / 2;
      return m;
    });
    const pillarGeo = new THREE.CylinderGeometry(0.5, 0.7, 3, 20, 1, true);
    pillarGeo.translate(0, 1.5, 0);
    this.pillars = pool(4, () => new THREE.Mesh(pillarGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })));
  }
  take(list) {
    return list.find((m) => !m.visible);
  }
  /** 빛 번쩍 (커지며 사라짐) */
  flash(x, y, z, color, size = 1, life = 0.18) {
    const m = this.take(this.sprites);
    if (!m) return;
    m.visible = true;
    m.material.color.setHex(color);
    m.position.set(x, y, z);
    this.live.push({ m, kind: 'flash', life, max: life, size });
  }
  /** 조각 튀기 (중력, 점점 작아짐) */
  burst(x, z, color, n = 8, y = 0.4, speed = 1) {
    if (this.lite) n = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const m = this.take(this.chunks);
      if (!m) return;
      m.visible = true;
      m.material.color.setHex(i % 3 === 2 ? 0xffffff : color);
      m.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const sp = (1.8 + Math.random() * 3) * speed;
      const life = 0.35 + Math.random() * 0.25;
      this.live.push({ m, kind: 'chunk', life, max: life, vx: Math.cos(a) * sp, vy: 2.5 + Math.random() * 3.5, vz: Math.sin(a) * sp, size: 0.8 + Math.random() * 0.9 });
    }
  }
  /** 연기·먼지 (커지며 흐려짐) */
  puff(x, z, color = 0xe9ecef, n = 4, y = 0.25, spread = 0.5, size = 1) {
    if (this.lite) n = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const m = this.take(this.puffs);
      if (!m) return;
      m.visible = true;
      m.material.color.setHex(color);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      m.position.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      const life = 0.45 + Math.random() * 0.3;
      this.live.push({ m, kind: 'puff', life, max: life, vx: Math.cos(a) * 0.8, vy: 0.6 + Math.random() * 0.6, vz: Math.sin(a) * 0.8, size: size * (0.7 + Math.random() * 0.6) });
    }
  }
  /** 바닥 고리 (퍼지며 사라짐) */
  ring(x, z, r, color, life = 0.35, y = 0.08) {
    const m = this.take(this.rings);
    if (!m) return;
    m.visible = true;
    m.material.color.setHex(color);
    m.position.set(x, y, z);
    this.live.push({ m, kind: 'ring', life, max: life, size: r });
  }
  /** 빛기둥 (필살기) */
  pillar(x, z, color, life = 0.55) {
    const m = this.take(this.pillars);
    if (!m) return;
    m.visible = true;
    m.material.color.setHex(color);
    m.position.set(x, 0, z);
    this.live.push({ m, kind: 'pillar', life, max: life });
  }
  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const f = this.live[i];
      f.life -= dt;
      const k = 1 - Math.max(0, f.life) / f.max; // 0 → 1
      const m = f.m;
      if (f.kind === 'flash') {
        m.scale.setScalar(f.size * (0.4 + k * 1.2));
        m.material.opacity = 1 - k * k;
      } else if (f.kind === 'chunk') {
        f.vy -= 16 * dt;
        m.position.x += f.vx * dt;
        m.position.z += f.vz * dt;
        m.position.y = Math.max(0.05, m.position.y + f.vy * dt);
        if (m.position.y <= 0.05) (f.vx *= 0.8), (f.vz *= 0.8);
        m.scale.setScalar(f.size * (1 - k));
        m.rotation.x += dt * 9;
      } else if (f.kind === 'puff') {
        m.position.x += f.vx * dt;
        m.position.y += f.vy * dt;
        m.position.z += f.vz * dt;
        m.scale.setScalar(f.size * (0.5 + k));
        m.material.opacity = 0.8 * (1 - k);
      } else if (f.kind === 'ring') {
        m.scale.setScalar(0.25 + (1 - (1 - k) * (1 - k)) * f.size);
        m.material.opacity = 1 - k;
      } else if (f.kind === 'pillar') {
        m.scale.set(1 + k * 0.6, 1 - k * 0.3, 1 + k * 0.6);
        m.material.opacity = 0.6 * (1 - k);
      }
      if (f.life <= 0) {
        m.visible = false;
        this.live.splice(i, 1);
      }
    }
  }
}

/** 탄 꼬리: 탄마다 늘어난 빛 띠 하나 + 머리 빛 */
export class TrailSet {
  constructor(group, n = 90) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0.5, 0, 0); // 왼쪽 끝이 탄 위치, 뒤로 뻗음
    geo.rotateX(-Math.PI / 2);
    this.tails = Array.from({ length: n }, () => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.visible = false;
      group.add(m);
      return m;
    });
    this.heads = Array.from({ length: n }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.visible = false;
      group.add(s);
      return s;
    });
  }
  show(i, b, color, h) {
    const t = this.tails[i];
    const s = this.heads[i];
    if (!t) return;
    const sp = Math.hypot(b.vx, b.vy);
    s.visible = true;
    s.material.color.setHex(color);
    s.position.set(b.x, h, b.y);
    s.scale.setScalar(b.kind === 'lob' ? 0.9 : b.sup ? 0.85 : 0.6);
    if (sp > 0.1) {
      t.visible = true;
      t.material.color.setHex(color);
      t.position.set(b.x, h - 0.02, b.y);
      t.rotation.y = Math.atan2(b.vy, -b.vx); // 꼬리는 진행 반대쪽
      t.scale.set(Math.min(1.6, sp * 0.09) * (b.sup ? 1.4 : 1), 1, b.kind === 'pierce' ? 0.26 : b.sup ? 0.3 : 0.18);
    } else t.visible = false;
  }
  hideFrom(i) {
    for (; i < this.tails.length; i++) {
      this.tails[i].visible = false;
      this.heads[i].visible = false;
    }
  }
}
