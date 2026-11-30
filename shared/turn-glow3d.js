// 지금 차례 표시(3D 공용): 차례인 사람의 패 아래에 빛나는 둥근 테두리 판 하나를 깔고 사인파로 밝기만 조절.
// - 재질·지오메트리는 처음에 한 번만 만들고, 매 프레임에는 uniform 숫자만 바꿈 (패 재질은 건드리지 않음)
// - 내 차례: 노란빛(분명하게) / 남의 차례: 흰빛(은은하게)
// - 움직임 줄이기 설정이면 깜빡이지 않고 고정 밝기
import * as THREE from 'three';

const PERIOD = 1.2; // 초
const COLORS = { mine: new THREE.Color(0xffd84d), other: new THREE.Color(0xffffff) };
const reduceMQ = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// 둥근 사각형 거리장: 테두리 선 + 바깥으로 번지는 빛 + 안쪽 아주 옅은 채움
const FRAG = /* glsl */ `
uniform vec2 uSize; uniform vec2 uInner; uniform vec3 uColor; uniform float uAlpha; uniform float uLine;
varying vec2 vUv;
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 p = (vUv - 0.5) * uSize;
  float r = min(0.18, min(uInner.x, uInner.y) * 0.5);
  float d = sdBox(p, uInner * 0.5, r);
  float line = 1.0 - smoothstep(0.0, uLine, abs(d));
  float halo = exp(-max(d, 0.0) * 9.0) * step(0.0, d) * 0.55;
  float fill = (1.0 - step(0.0, d)) * 0.10;
  float a = max(line, max(halo, fill)) * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor * a, a);
}`;

const _m = new THREE.Matrix4();
const _box = new THREE.Box3();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _mm = new THREE.Matrix4();
const _tmp = new THREE.Box3();
const _pq = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _frame = new THREE.Matrix4();
const _rot = new THREE.Matrix4();
const FRONT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

export class TurnGlow {
  /**
   * @param {THREE.Object3D} root  판을 붙일 곳(보통 scene). 위치는 월드 좌표로 맞춤.
   * @param {object} [o]
   * @param {number} [o.pad=0.18]  패 둘레 여백(월드 단위)
   * @param {number} [o.lift=0.012] 패 바닥보다 얼마나 위에 깔지
   */
  constructor(root, { pad = 0.18, lift = 0.012 } = {}) {
    this.pad = pad;
    this.lift = lift;
    this.targets = [];
    this.mine = false;
    this.t = 0;
    this.n = 0;
    this.uniforms = {
      uSize: { value: new THREE.Vector2(1, 1) },
      uInner: { value: new THREE.Vector2(0.6, 0.6) },
      uColor: { value: COLORS.other.clone() },
      uAlpha: { value: 0 },
      uLine: { value: 0.05 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      toneMapped: false,
    });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    this.mesh.raycast = () => {};
    this.mesh.userData.turnGlow = true;
    root.add(this.mesh);
  }

  /**
   * 차례 바뀔 때만 부르기.
   * @param {THREE.Object3D|THREE.Object3D[]|(()=>THREE.Object3D[])|null} targets  차례인 사람의 패(그룹·메시 목록·목록을 돌려주는 함수). 없으면 숨김.
   *   판은 첫 패의 부모 방향에 맞춰 돌아감 (자리마다 돌아간 패에 딱 맞게)
   * @param {{mine?: boolean, face?: 'up'|'front', yaw?: number}} [o]  mine: 내 차례면 노란빛 · face: 'up'이면 패 아래 바닥에, 'front'면 (카메라에 붙은 세운 패처럼) 패 뒤에 세워서 · yaw: 패 줄이 돌아간 각도(자리 그룹이 없을 때)
  set(targets, { mine = false, face = 'up', yaw = null } = {}) {
  set(targets, { mine = false } = {}) {
    this.src = targets || null;
    this.targets = [];
    this.mine = mine;
    this.face = face;
    this.yaw = yaw;
    this.uniforms.uColor.value.copy(mine ? COLORS.mine : COLORS.other);
    this.uniforms.uLine.value = mine ? 0.06 : 0.045;
    this.n = 0;
    if (!this.src) this.mesh.visible = false;
  }

  /** 매 프레임 (스테이지 루프에서) */
  update(dt) {
    if (!this.src) return;
    this.t += dt;
    // 패가 움직이므로 위치는 몇 프레임마다 다시 잼 (메시 몇십 개라 가벼움)
    if (this.n++ % 2 === 0 && !this.fit()) {
      this.mesh.visible = false;
      return;
    }
    const base = this.mine ? 0.75 : 0.42;
    const amp = this.mine ? 0.25 : 0.2;
    const still = reduceMQ && reduceMQ.matches;
    this.uniforms.uAlpha.value = still ? base + amp * 0.5 : base + amp * Math.sin((this.t / PERIOD) * Math.PI * 2);
  }

  /** 대상 패들을 감싸는 상자(기준 물체의 수평 방향)에 판을 맞춤 */
  fit() {
    const src = typeof this.src === 'function' ? this.src() : this.src;
    this.targets = !src ? [] : Array.isArray(src) ? src.filter(Boolean) : [src];
    if (!this.targets.length) return false;
    const ref = this.targets[0].parent || this.targets[0];
    ref.updateWorldMatrix(true, false);
    // 기준 틀: 부모 방향 (yaw를 주면 그만큼 더 돌린 방향 — 자리 그룹 없이 흩어진 패용)
    _frame.copy(ref.matrixWorld);
    if (this.yaw != null) _frame.multiply(_rot.makeRotationY(this.yaw));
    const inv = _m.copy(_frame).invert();
    _box.makeEmpty();
    for (const t of this.targets) {
      if (!t.visible) continue;
      t.updateWorldMatrix(true, true);
      t.traverseVisible((o) => {
        if (!o.isMesh || o.userData.outline || o.userData.turnGlow || !o.geometry) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        _tmp.copy(o.geometry.boundingBox).applyMatrix4(_mm.multiplyMatrices(inv, o.matrixWorld));
        _box.union(_tmp);
      });
    }
    if (_box.isEmpty()) return false;
    const pad = this.pad;
    const w = _box.max.x - _box.min.x;
    const front = this.face === 'front';
    const d = front ? _box.max.y - _box.min.y : _box.max.z - _box.min.z;
    const W = w + pad * 2 + 0.5;
    const D = d + pad * 2 + 0.5;
    this.uniforms.uSize.value.set(W, D);
    this.uniforms.uInner.value.set(w + pad * 2, d + pad * 2);
    if (front) _v.set((_box.min.x + _box.max.x) / 2, (_box.min.y + _box.max.y) / 2, _box.min.z - this.lift);
    else _v.set((_box.min.x + _box.max.x) / 2, _box.min.y + this.lift, (_box.min.z + _box.max.z) / 2);
    _v.applyMatrix4(_frame);
    _q.setFromRotationMatrix(_rot.extractRotation(_frame));
    if (front) _q.multiply(FRONT);
    const parent = this.mesh.parent;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      parent.worldToLocal(_v);
      parent.getWorldQuaternion(_pq);
      _q.premultiply(_pq.invert());
    }
    this.mesh.position.copy(_v);
    this.mesh.quaternion.copy(_q);
    // 월드 크기 → 판 크기 (부모·기준 물체 크기 비율은 무시: 대부분 1)
    ref.getWorldScale(_s);
    this.mesh.scale.set(W * _s.x, 1, D * _s.z);
    this.mesh.visible = true;
    return true;
  }
}
