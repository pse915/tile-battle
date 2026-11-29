// 번개 광장 3D: 위에서 비스듬히 내려다보는 공원 광장. 벽·상자·수풀은 인스턴싱(드로우콜 몇 개),
// 탄·보석·폭발은 미리 만들어 둔 풀에서 꺼내 씀. 캐릭터는 코드로 만든 툰 저폴리 모형.
import { THREE, toonMat, addOutline, canvasTexture } from '../../../shared/table3d.js';
import { charById } from './data/characters.js';
import { SAFE_HP } from './rules.js';

export const TEAM_HEX = [0x3d8bfd, 0xf03e3e];
export const TEAM_CSS = ['#3d8bfd', '#f03e3e'];
const INK = 0x1e2a3a;
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();

// ---------- 캐릭터 모형 ----------
export function buildModel(chId, team) {
  const ch = charById(chId);
  const L = ch.look;
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const mat = (c) => toonMat(c);
  const add = (geo, color, x, y, z, parent = body, outline = true) => {
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.castShadow = true;
    if (outline) addOutline(m, { color: INK, thickness: 0.035 });
    parent.add(m);
    return m;
  };
  if (L.kind === 'golem') {
    add(new THREE.CylinderGeometry(0.36, 0.28, 0.55, 10), L.body, 0, 0.3, 0);
    add(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 10), L.item, 0, 0.6, 0);
    add(new THREE.SphereGeometry(0.3, 10, 8), L.belly, 0, 0.82, 0);
    const leaf = add(new THREE.ConeGeometry(0.14, 0.4, 5), 0x3f9b39, 0.12, 1.15, 0);
    leaf.rotation.z = -0.5;
    const leaf2 = add(new THREE.ConeGeometry(0.12, 0.34, 5), 0x52b947, -0.12, 1.1, 0.04);
    leaf2.rotation.z = 0.6;
  } else {
    add(new THREE.SphereGeometry(0.34, 12, 10), L.body, 0, 0.42, 0).scale.set(1, 1.1, 0.95);
    add(new THREE.SphereGeometry(0.22, 10, 8), L.belly, 0, 0.36, -0.17, body, false).scale.set(1, 1.1, 0.5);
    if (L.kind === 'raccoon') {
      add(new THREE.ConeGeometry(0.1, 0.18, 6), L.body, -0.2, 0.84, 0);
      add(new THREE.ConeGeometry(0.1, 0.18, 6), L.body, 0.2, 0.84, 0);
      add(new THREE.BoxGeometry(0.5, 0.1, 0.06), 0x3a2f28, 0, 0.55, -0.31, body, false); // 눈가 무늬
      const lid = add(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 14), L.item, 0, 0.42, -0.42);
      lid.rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(0.06, 8, 6), 0x3a3f45, 0, 0.42, -0.47, body, false);
    } else if (L.kind === 'frog') {
      add(new THREE.SphereGeometry(0.12, 10, 8), L.body, -0.15, 0.78, -0.08);
      add(new THREE.SphereGeometry(0.12, 10, 8), L.body, 0.15, 0.78, -0.08);
      const gun = add(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 8), L.item, 0.26, 0.38, -0.3);
      gun.rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(0.12, 8, 6), 0xffd43b, 0.26, 0.48, -0.1);
    } else if (L.kind === 'girl') {
      add(new THREE.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), 0x5c3d2e, 0, 0.5, 0.03);
      add(new THREE.SphereGeometry(0.1, 8, 6), 0x5c3d2e, 0, 0.68, 0.3);
      const plane = add(new THREE.ConeGeometry(0.16, 0.5, 3), L.item, 0.32, 0.5, -0.12);
      plane.rotation.x = -Math.PI / 2;
    } else if (L.kind === 'cat' || L.kind === 'fox' || L.kind === 'bat') {
      const big = L.kind === 'bat' ? 1.4 : L.kind === 'fox' ? 1.2 : 1;
      for (const sx of [-1, 1]) add(new THREE.ConeGeometry(0.09 * big, 0.2 * big, 4), L.body, sx * 0.19, 0.84, 0);
      if (L.kind === 'fox') add(new THREE.ConeGeometry(0.08, 0.2, 6), L.belly, 0, 0.44, -0.38).rotation.x = -Math.PI / 2;
      if (L.kind === 'bat')
        for (const sx of [-1, 1]) {
          const w = add(new THREE.ConeGeometry(0.22, 0.5, 3), L.belly, sx * 0.42, 0.5, 0.05);
          w.rotation.z = sx * -1.3;
        }
      else add(new THREE.SphereGeometry(0.1, 8, 6), L.item, 0.3, 0.32, -0.22);
    } else if (L.kind === 'bear' || L.kind === 'mole') {
      if (L.kind === 'bear') for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.1, 8, 6), L.body, sx * 0.22, 0.8, 0.02);
      else add(new THREE.SphereGeometry(0.08, 8, 6), 0xff8fab, 0, 0.42, -0.36, body, false);
      add(new THREE.BoxGeometry(0.2, 0.2, 0.2), L.item, 0.32, 0.34, -0.2);
    } else if (L.kind === 'bunny') {
      for (const sx of [-1, 1]) add(new THREE.CapsuleGeometry(0.06, 0.3, 4, 8), L.body, sx * 0.12, 0.98, 0.02);
      add(new THREE.SphereGeometry(0.09, 8, 6), L.item, 0.3, 0.34, -0.2);
    } else if (L.kind === 'bird') {
      add(new THREE.ConeGeometry(0.07, 0.18, 6), 0xffa94d, 0, 0.46, -0.38).rotation.x = -Math.PI / 2;
      for (const sx of [-1, 1]) {
        const w = add(new THREE.SphereGeometry(0.14, 8, 6), L.body, sx * 0.34, 0.4, 0.02);
        w.scale.set(0.5, 1, 1);
      }
      add(new THREE.SphereGeometry(0.06, 6, 6), L.item, 0, 0.8, 0.04);
    } else if (L.kind === 'robot') {
      add(new THREE.BoxGeometry(0.42, 0.28, 0.36), L.body, 0, 0.82, 0);
      add(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 4), 0x495057, 0, 1.04, 0, body, false);
      add(new THREE.SphereGeometry(0.05, 6, 6), L.item, 0, 1.15, 0);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.12, 0.12, 0.2), L.item, sx * 0.38, 0.4, -0.12);
    } else if (L.kind === 'ghost') {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        add(new THREE.ConeGeometry(0.07, 0.18, 5), L.body, Math.cos(a) * 0.24, 0.1, Math.sin(a) * 0.24).rotation.x = Math.PI;
      }
      add(new THREE.SphereGeometry(0.1, 8, 6), L.item, 0.3, 0.42, -0.22);
    }
    if (L.hat != null) {
      add(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 10), L.hat, 0, L.kind === 'robot' ? 1.0 : 0.8, 0);
    }
    // 눈
    for (const sx of [-1, 1]) {
      const yy = L.kind === 'frog' ? 0.8 : L.kind === 'robot' ? 0.84 : 0.52;
      const zz = L.kind === 'frog' ? -0.17 : L.kind === 'robot' ? -0.19 : -0.3;
      add(new THREE.SphereGeometry(0.05, 6, 6), 0x111111, sx * (L.kind === 'frog' ? 0.15 : 0.11), yy, zz, body, false);
    }
  }
  if (L.kind === 'golem')
    for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.05, 6, 6), 0x111111, sx * 0.11, 0.86, -0.27, body, false);
  // 발밑 팀 고리
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 24), new THREE.MeshBasicMaterial({ color: TEAM_HEX[team], transparent: true, opacity: 0.9 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  g.add(ring);
  // 보호막 거품, 느려짐 고리 (평소엔 숨김)
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.28, depthWrite: false }));
  bubble.position.y = 0.5;
  bubble.visible = false;
  const frost = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 24), new THREE.MeshBasicMaterial({ color: 0x74c0fc, transparent: true, opacity: 0.85 }));
  frost.rotation.x = -Math.PI / 2;
  frost.position.y = 0.05;
  frost.visible = false;
  g.add(bubble, frost);
  g.userData = { body, ring, bubble, frost };
  return g;
}

// ---------- 무대 ----------
export class ArenaStage {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9fd8ef);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8fbf6a, 1.3);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.5);
    this.sun.position.set(6, 14, 4);
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);
    this.camPos = new THREE.Vector3(8.5, 14, 20);
    this.camLook = new THREE.Vector3(8.5, 0, 12);
    this.trauma = 0;
    this.onFrame = null;
    this.models = new Map();
    this.preview = null;
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.buildPools();
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    const high = q === 'high';
    if (this.renderer) {
      this.renderer.setAnimationLoop(null);
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
    const r = new THREE.WebGLRenderer({ antialias: high, powerPreference: high ? 'high-performance' : 'low-power' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, high ? 2 : 1.25));
    r.shadowMap.enabled = high;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.sun.castShadow = high;
    r.domElement.setAttribute('aria-label', '게임 화면');
    r.domElement.style.touchAction = 'none';
    this.container.prepend(r.domElement);
    this.renderer = r;
    this.high = high;
    this.resize();
    r.setAnimationLoop(() => this.loop());
  }

  resize() {
    if (!this.renderer) return;
    const w = this.container.clientWidth || innerWidth;
    const h = this.container.clientHeight || innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 50 : 42;
    this.camera.updateProjectionMatrix();
  }

  get portrait() {
    return this.camera.aspect < 1;
  }

  // ---------- 맵 ----------
  buildMap(s) {
    this.world.clear();
    const { w, h, rows } = s.map;
    // 맵 분위기마다 바닥 색 [바닥, 체크무늬, 하늘]
    const THEME = { park: ['#9ccf6e', '#93c766', 0x9fd8ef], town: ['#d8c9a8', '#cdbd9a', 0xbfe3f2], cave: ['#8f8aa8', '#85809e', 0x4a4560], beach: ['#f2dfa7', '#ead598', 0x8fdcf5], desert: ['#e3b778', '#d9ab6a', 0xf6d9a8] };
    const th = THEME[s.map.theme] || THEME.park;
    this.scene.background.setHex(th[2]);
    const tex = canvasTexture(
      'sa-ground-' + (s.map.theme || 'park'),
      (ctx, W, H) => {
        ctx.fillStyle = th[0];
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = th[1];
        ctx.fillRect(0, 0, W / 2, H / 2);
        ctx.fillRect(W / 2, H / 2, W / 2, H / 2);
        ctx.fillStyle = 'rgba(255,255,255,.12)';
        for (let i = 0; i < 6; i++) ctx.fillRect(((i * 37) % 100) * (W / 100), ((i * 59) % 100) * (H / 100), 6, 3);
      },
      64,
      64,
    );
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(w / 2, h / 2);
    tex.magFilter = THREE.NearestFilter;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(w / 2, 0, h / 2);
    ground.receiveShadow = true;
    this.world.add(ground);
    // 바깥 울타리
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 0.6, h + 2), toonMat(0x6e8b5a));
    rim.position.set(w / 2, -0.32, h / 2);
    this.world.add(rim);
    const fence = new THREE.Group();
    const postGeo = new THREE.BoxGeometry(0.5, 0.9, 0.5);
    const fenceMat = toonMat(0xd9a066);
    for (let x = -0.25; x <= w + 0.25; x += 1) {
      for (const z of [-0.25, h + 0.25]) {
        const m = new THREE.Mesh(postGeo, fenceMat);
        m.position.set(x, 0.45, z);
        fence.add(m);
      }
    }
    for (let z = 0.75; z <= h - 0.25; z += 1)
      for (const x of [-0.25, w + 0.25]) {
        const m = new THREE.Mesh(postGeo, fenceMat);
        m.position.set(x, 0.45, z);
        fence.add(m);
      }
    this.world.add(fence);

    const cells = { '#': [], x: [], '"': [], '~': [], B: [], R: [], '=': [], '^': [], v: [], '<': [], '>': [] };
    rows.forEach((row, y) => [...row].forEach((c, x) => cells[c]?.push({ x, y })));
    const inst = (geo, matl, list, yy, outline, shadow = true) => {
      const m = new THREE.InstancedMesh(geo, matl, Math.max(1, list.length));
      list.forEach((c, i) => {
        _m.makeTranslation(c.x + 0.5, yy, c.y + 0.5);
        m.setMatrixAt(i, _m);
      });
      m.count = list.length;
      m.castShadow = shadow;
      m.receiveShadow = true;
      this.world.add(m);
      if (outline) {
        const o = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }), Math.max(1, list.length));
        list.forEach((c, i) => {
          _m.compose(_v.set(c.x + 0.5, yy, c.y + 0.5), _q.identity(), _s.set(1.06, 1.04, 1.06));
          o.setMatrixAt(i, _m);
        });
        o.count = list.length;
        this.world.add(o);
        m.userData.outline = o;
      }
      return m;
    };
    inst(new THREE.BoxGeometry(1, 1.1, 1), toonMat(0xb08968), cells['#'], 0.55, true);
    const wallTop = inst(new THREE.BoxGeometry(1.02, 0.18, 1.02), toonMat(0x7fb069), cells['#'], 1.15, false);
    wallTop.castShadow = false;
    this.boxCells = cells.x.map((c) => ({ ...c }));
    this.boxes = inst(new THREE.BoxGeometry(0.86, 0.8, 0.86), toonMat(0xe0a458), cells.x, 0.4, true);
    const bushMat = toonMat(0x2f9e44);
    bushMat.transparent = true;
    this.bushMat = bushMat;
    this.bushes = inst(new THREE.DodecahedronGeometry(0.62, 0), bushMat, cells['"'], 0.45, false, false);
    const water = inst(new THREE.BoxGeometry(1, 0.1, 1), new THREE.MeshLambertMaterial({ color: 0x4dabf7 }), cells['~'], 0.02, false, false);
    water.receiveShadow = false;
    for (const [k, team] of [
      ['B', 0],
      ['R', 1],
    ])
      inst(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 16), new THREE.MeshBasicMaterial({ color: TEAM_HEX[team], transparent: true, opacity: 0.45 }), cells[k], 0.03, false, false);
    // 골대 칸 (노란 줄무늬 바닥)
    inst(new THREE.BoxGeometry(1, 0.06, 1), new THREE.MeshBasicMaterial({ color: 0xffd43b }), cells['='], 0.03, false, false);
    // 점프대: 바닥 원판 + 가는 방향 화살표
    const padDir = { '^': [0, -1], v: [0, 1], '<': [-1, 0], '>': [1, 0] };
    for (const k of Object.keys(padDir))
      for (const c of cells[k]) {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.12, 16), toonMat(0x22b8cf));
        pad.position.set(c.x + 0.5, 0.06, c.y + 0.5);
        addOutline(pad, { color: INK, thickness: 0.03 });
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        arrow.rotation.x = -Math.PI / 2;
        arrow.rotation.z = -Math.atan2(padDir[k][0], -padDir[k][1]);
        arrow.position.set(c.x + 0.5, 0.14, c.y + 0.5);
        this.world.add(pad, arrow);
      }
    // 모드별 물건
    if (s.mode === 'gem') {
      const mine = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.05, 0.25, 8), toonMat(0x7048e8));
      mine.position.set(s.mine.x, 0.12, s.mine.y);
      addOutline(mine, { color: INK, thickness: 0.04 });
      this.world.add(mine);
    }
    this.safeModels = s.safes.map((q) => {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.1, 0.95), toonMat(TEAM_HEX[q.team]));
      box.position.y = 0.55;
      box.castShadow = true;
      addOutline(box, { color: INK, thickness: 0.04 });
      const door = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12), toonMat(0xffd43b));
      door.rotation.x = Math.PI / 2;
      door.position.set(0, 0.6, q.team ? 0.5 : -0.5);
      g.add(box, door);
      g.position.set(q.x, 0, q.y);
      this.world.add(g);
      return g;
    });
    this.ball = null;
    if (s.ball) {
      this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), toonMat(0xffffff));
      this.ball.castShadow = true;
      addOutline(this.ball, { color: INK, thickness: 0.03 });
      this.world.add(this.ball);
    }
    this.gasMesh = null;
    if (s.gas) {
      this.gasMesh = new THREE.Mesh(new THREE.RingGeometry(1, 40, 64), new THREE.MeshBasicMaterial({ color: 0x9c36b5, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
      this.gasMesh.rotation.x = -Math.PI / 2;
      this.gasMesh.position.set(s.mine.x, 0.9, s.mine.y);
      this.world.add(this.gasMesh);
    }
    this.mapSize = { w, h };
  }

  removeBox(tx, ty) {
    const i = this.boxCells.findIndex((c) => c.x === tx && c.y === ty);
    if (i < 0) return;
    _m.makeScale(0, 0, 0);
    this.boxes.setMatrixAt(i, _m);
    this.boxes.userData.outline.setMatrixAt(i, _m);
    this.boxes.instanceMatrix.needsUpdate = true;
    this.boxes.userData.outline.instanceMatrix.needsUpdate = true;
    this.burst(tx + 0.5, ty + 0.5, 0xe0a458, 10);
  }

  // ---------- 풀 ----------
  buildPools() {
    const pool = (n, make) => Array.from({ length: n }, () => {
      const m = make();
      m.visible = false;
      this.fxGroup.add(m);
      return m;
    });
    const bGeo = new THREE.SphereGeometry(0.14, 8, 6);
    const bMats = TEAM_HEX.map((c) => new THREE.MeshBasicMaterial({ color: c }));
    const bMatsLight = [0x9ec5fe, 0xffa8a8].map((c) => new THREE.MeshBasicMaterial({ color: c }));
    this.bulletMats = { team: bMats, light: bMatsLight };
    this.bulletPool = pool(90, () => new THREE.Mesh(bGeo, bMats[0]));
    const gemGeo = new THREE.OctahedronGeometry(0.22, 0);
    const gemMat = toonMat(0xb197fc, { emissive: 0x5f3dc4 });
    this.gemPool = pool(30, () => {
      const m = new THREE.Mesh(gemGeo, gemMat);
      addOutline(m, { color: INK, thickness: 0.03 });
      return m;
    });
    const ringGeo = new THREE.RingGeometry(0.8, 1, 28);
    this.boomPool = pool(12, () => {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      return m;
    });
    const pGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    this.partPool = pool(80, () => new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: 0xffffff })));
    this.fx = [];
    // 조준선
    const aimMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
    this.aimBar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), aimMat);
    this.aimBar.rotation.x = -Math.PI / 2;
    this.aimFan = new THREE.Mesh(new THREE.CircleGeometry(1, 24, 0, 1), aimMat);
    this.aimFan.rotation.x = -Math.PI / 2;
    this.aimCircle = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 28), aimMat);
    this.aimCircle.rotation.x = -Math.PI / 2;
    this.aimRange = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 }));
    this.aimRange.rotation.x = -Math.PI / 2;
    for (const m of [this.aimBar, this.aimFan, this.aimCircle, this.aimRange]) {
      m.visible = false;
      m.renderOrder = 2;
      this.fxGroup.add(m);
    }
  }

  burst(x, z, color, n = 8, y = 0.4) {
    let k = 0;
    for (const m of this.partPool) {
      if (m.visible) continue;
      m.visible = true;
      m.material.color.setHex(color);
      m.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 3;
      this.fx.push({ m, life: 0.45, vx: Math.cos(a) * sp, vy: 3 + Math.random() * 3, vz: Math.sin(a) * sp });
      if (++k >= n) break;
    }
  }

  boom(x, z, r, color) {
    const m = this.boomPool.find((b) => !b.visible);
    if (!m) return;
    m.visible = true;
    m.material.color.setHex(color);
    m.position.set(x, 0.08, z);
    this.fx.push({ m, life: 0.35, ring: r, max: 0.35 });
    this.burst(x, z, color, 10, 0.3);
  }

  shake(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  // ---------- 조준 미리보기 ----------
  showAim(p, aim) {
    for (const m of [this.aimBar, this.aimFan, this.aimCircle, this.aimRange]) m.visible = false;
    if (!aim || !p) return;
    const ch = charById(p.ch);
    const spec = aim.kind === 'super' ? ch.super.effects[0] : { op: 'shoot', ...ch.attack };
    const range = spec.range ?? spec.dist ?? spec.radius;
    const col = aim.kind === 'super' ? 0xffd43b : 0xffffff;
    for (const m of [this.aimBar, this.aimFan, this.aimCircle]) m.material.color.setHex(col);
    const ang = Math.atan2(aim.ay, aim.ax);
    this.aimRange.visible = true;
    this.aimRange.position.set(p.x, 0.06, p.y);
    this.aimRange.scale.setScalar(range);
    if (spec.op === 'heal' || spec.op === 'shield') {
      this.aimCircle.visible = true;
      this.aimCircle.position.set(p.x, 0.07, p.y);
      this.aimCircle.scale.setScalar(spec.radius);
    } else if (spec.op === 'blink') {
      const d = Math.min(Math.max(Math.hypot(aim.ax, aim.ay), 1), range);
      this.aimCircle.visible = true;
      this.aimCircle.position.set(p.x + Math.cos(ang) * d, 0.07, p.y + Math.sin(ang) * d);
      this.aimCircle.scale.setScalar(spec.radius || 1.2);
    } else if (spec.shape === 'lob') {
      const d = Math.min(Math.max(Math.hypot(aim.ax, aim.ay), 1.2), range);
      this.aimCircle.visible = true;
      this.aimCircle.position.set(p.x + Math.cos(ang) * d, 0.07, p.y + Math.sin(ang) * d);
      this.aimCircle.scale.setScalar(spec.splash || 1);
    } else if ((spec.count || 1) > 1 && spec.angle) {
      const a = (spec.angle * Math.PI) / 180;
      this.aimFan.visible = true;
      this.aimFan.geometry.dispose();
      this.aimFan.geometry = new THREE.CircleGeometry(range, 20, -a / 2, a);
      this.aimFan.position.set(p.x, 0.07, p.y);
      this.aimFan.rotation.set(-Math.PI / 2, 0, -ang);
    } else {
      const wdt = spec.op === 'dash' ? spec.radius * 1.4 : Math.max(0.3, (spec.width || 0.16) * 2.2);
      this.aimBar.visible = true;
      this.aimBar.scale.set(range, wdt, 1);
      this.aimBar.position.set(p.x + (Math.cos(ang) * range) / 2, 0.07, p.y + (Math.sin(ang) * range) / 2);
      this.aimBar.rotation.set(-Math.PI / 2, 0, -ang);
    }
  }

  // ---------- 그리기 ----------
  /** snap: rules.snapshot, me: 내 id */
  render(snap, me, dt) {
    const seen = new Set();
    for (const p of snap.players) {
      seen.add(p.id);
      let m = this.models.get(p.id);
      if (!m || m.userData.ch !== p.ch) {
        if (m) this.world.remove(m);
        m = buildModel(p.ch, p.team);
        m.userData.ch = p.ch;
        m.position.set(p.x, 0, p.y);
        this.world.add(m);
        this.models.set(p.id, m);
      }
      const visible = p.alive && !p.hidden;
      m.visible = visible;
      if (!visible) continue;
      // 부드럽게 따라가기 (온라인 보간 자리)
      const k = 1 - Math.exp(-dt * 25);
      const moved = Math.hypot(p.x - m.position.x, p.y - m.position.z);
      m.position.y = p.jh || 0;
      if (moved > 2.5) m.position.set(p.x, p.jh || 0, p.y);
      else {
        m.position.x += (p.x - m.position.x) * k;
        m.position.z += (p.y - m.position.z) * k;
      }
      const target = Math.atan2(-p.fx, -p.fy);
      let d = target - m.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      m.rotation.y += d * Math.min(1, dt * 14);
      const body = m.userData.body;
      const walking = moved > 0.004;
      m.userData.walk = (m.userData.walk || 0) + (walking ? dt * 14 : 0);
      body.position.y = walking ? Math.abs(Math.sin(m.userData.walk)) * 0.08 : 0;
      body.scale.y += (1 - body.scale.y) * Math.min(1, dt * 12);
      m.userData.bubble.visible = !!p.shield && p.alive;
      m.userData.frost.visible = p.slow > 0 && p.alive;
      if (p.dashing) body.rotation.x = -0.35;
      else body.rotation.x *= 0.8;
      // 내 것이 수풀 속이면 반투명
      const ghost = p.inBush;
      body.traverse((o) => {
        if (o.material && o.material.opacity !== undefined && o.material.isMeshToonMaterial) {
          o.material.transparent = ghost;
          o.material.opacity = ghost ? 0.55 : 1;
        }
      });
    }
    for (const [id, m] of this.models)
      if (!seen.has(id)) {
        this.world.remove(m);
        this.models.delete(id);
      }

    // 탄
    let i = 0;
    for (const b of snap.bullets) {
      const m = this.bulletPool[i++];
      if (!m) break;
      m.visible = true;
      m.material = this.bulletMats[b.team === snap.players[me]?.team ? 'light' : 'team'][b.team];
      m.position.set(b.x, 0.45 + (b.h || 0), b.y);
      if (b.kind === 'pierce') {
        m.scale.set(1.2, 0.8, 1.2);
      } else if (b.kind === 'lob') m.scale.setScalar(1.8);
      else m.scale.setScalar(1);
    }
    for (; i < this.bulletPool.length; i++) this.bulletPool[i].visible = false;

    // 보석
    i = 0;
    const tt = this.clock.elapsedTime;
    if (this.ball && snap.ball) {
      this.ball.position.set(snap.ball.x, 0.3, snap.ball.y);
      this.ball.rotation.x += dt * 4;
    }
    if (this.gasMesh && snap.gas) this.gasMesh.scale.set(snap.gas, snap.gas, 1);
    if (this.safeModels && snap.safes)
      snap.safes.forEach((q, j) => {
        const g = this.safeModels[j];
        if (g) g.scale.y = 0.35 + 0.65 * Math.max(0, q.hp) / SAFE_HP;
      });
    for (const g of snap.gems) {
      const m = this.gemPool[i++];
      if (!m) break;
      m.visible = true;
      m.position.set(g.x, 0.45 + Math.sin(tt * 3 + g.id) * 0.08, g.y);
      m.rotation.y = tt * 2 + g.id;
    }
    for (; i < this.gemPool.length; i++) this.gemPool[i].visible = false;

    // 카메라: 나를 따라가되 맵 밖은 덜 보이게
    const meP = snap.players[me];
    if (meP) {
      // 가로로 약 11칸(세로 화면)~16칸(가로 화면)이 보이도록 높이 계산
      const want = this.portrait ? 11 : 19;
      const halfH = Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect);
      const distc = Math.max(9, Math.min(30, want / 2 / Math.tan(halfH)));
      const span = distc * 0.86;
      const back = distc * 0.42;
      const hw = Math.min(want / 2 - 0.5, this.mapSize.w / 2);
      const cx = Math.max(hw, Math.min(this.mapSize.w - hw, meP.x));
      const cz = Math.max(4, Math.min(this.mapSize.h - 3, meP.y));
      this.camLook.lerp(_v.set(cx, 0, cz - 0.8), 1 - Math.exp(-dt * 6));
      this.camPos.set(this.camLook.x, span, this.camLook.z + back);
    }
  }

  // 화면 좌표 ↔ 바닥 좌표
  toScreen(x, y, h = 0) {
    _v.set(x, h, y).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((_v.x + 1) / 2) * r.width, y: r.top + ((1 - _v.y) / 2) * r.height, behind: _v.z > 1 };
  }
  toGround(cx, cy) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const nv = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(nv, this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, out) ? { x: out.x, y: out.z } : null;
  }

  // 캐릭터 고르기 미리보기 (메뉴 뒤에서 빙글빙글)
  setPreview(chId) {
    if (this.preview) this.scene.remove(this.preview);
    this.preview = null;
    if (!chId) return;
    const m = buildModel(chId, 0);
    m.scale.setScalar(2.4);
    this.preview = m;
    this.scene.add(m);
  }

  loop() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.onFrame?.(dt);
    // 효과
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt;
      if (f.ring) {
        const k = 1 - f.life / f.max;
        f.m.scale.setScalar(0.3 + k * f.ring);
        f.m.material.opacity = 1 - k;
      } else {
        f.vy -= 14 * dt;
        f.m.position.x += f.vx * dt;
        f.m.position.y = Math.max(0.06, f.m.position.y + f.vy * dt);
        f.m.position.z += f.vz * dt;
      }
      if (f.life <= 0) {
        f.m.visible = false;
        this.fx.splice(i, 1);
      }
    }
    if (this.preview) {
      this.preview.rotation.y += dt * 0.9;
      this.camPos.set(0, 3.2, 7.5);
      this.camLook.set(0, 1.1, 0);
      this.preview.position.set(this.portrait ? 0 : 2.2, 0, 0);
    }
    // 흔들림 (trauma²)
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const sh = this.trauma * this.trauma * 0.35;
    this.camera.position.copy(this.camPos);
    this.camera.position.x += (Math.random() - 0.5) * sh;
    this.camera.position.z += (Math.random() - 0.5) * sh;
    this.camera.lookAt(this.camLook);
    if (this.high) {
      this.sun.position.set(this.camLook.x + 5, 14, this.camLook.z + 4);
      this.sun.target.position.copy(this.camLook);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
