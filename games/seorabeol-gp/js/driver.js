// 코스 위 위치 추적, AI 운전사, 차끼리 부딪힘. three.js 없이 순수 계산
import { ROAD_W } from './course.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** 코스 진행도: 가까운 표본만 이어서 찾아 바퀴 수를 셈. total은 출발선부터 센 표본 수 */
export class Tracker {
  constructor(path, i = 0) { this.p = path; this.reset(i); }
  reset(total) { this.i = this.p.at(this.p.s0 + total); this.total = this.p.open ? this.i - this.p.s0 : total; this.off = 0; this.lat = 0; }
  update(b) {
    const { p } = this, d2 = (i) => (p.x[i] - b.x) ** 2 + (p.z[i] - b.z) ** 2;
    let best = 0, bd = d2(this.i);
    for (let k = -12; k <= 30; k++) { const i = p.at(this.i + k), d = d2(i); if (d < bd) (bd = d), (best = k); }
    if (p.open) best = p.at(this.i + best) - this.i;
    this.i = p.at(this.i + best); this.total += best;
    this.off = Math.sqrt(bd); this.lat = (b.x - p.x[this.i]) * p.nx[this.i] + (b.z - p.z[this.i]) * p.nz[this.i];
    this.wrong = b.vx > 4 && Math.sin(b.h) * p.tx[this.i] + Math.cos(b.h) * p.tz[this.i] < -0.35;
    return this;
  }
}

/** AI 조작값. skill 0.8~1.05 */
export function aiDrive(car, others, dt) {
  const { b, tr, line, skill } = car, p = tr.p, v = Math.max(b.vx, 0), inp = car.inp;
  // 앞차를 피해 옆으로
  let want = 0, near = 99;
  for (const o of others) {
    if (o === car) continue;
    const dx = o.b.x - b.x, dz = o.b.z - b.z;
    if (dx * dx + dz * dz > 1600) continue;
    const f = dx * Math.sin(b.h) + dz * Math.cos(b.h), s = -dx * Math.cos(b.h) + dz * Math.sin(b.h);
    if (f > -3 && f < 10 + Math.max(0, v - o.b.vx) * 1.6 + v * 0.12 && Math.abs(s) < 2.7) { want += (s > 0 ? -1 : 1) * (3 - Math.abs(s)); if (f > 0 && Math.abs(s) < 1.7) near = Math.min(near, f - 4.6); }
  }
  car.bias += clamp(want * 1.4 - car.bias, -3.4 * dt, 3.4 * dt);
  const ahead = 5 + v * 0.36, i = p.at(tr.i + Math.round(ahead / p.ds));
  const lat = clamp(line.off[i] + car.bias + car.wob, -ROAD_W + 1.6, ROAD_W - 1.6);
  const tx = p.x[i] + p.nx[i] * lat - b.x, tz = p.z[i] + p.nz[i] * lat - b.z;
  let e = Math.atan2(tx, tz) - b.h; e = Math.atan2(Math.sin(e), Math.cos(e)); // 왼쪽이 +
  const L = b.C.wb, need = Math.atan2(2 * L * Math.sin(-e), Math.hypot(tx, tz)) * 1.5, maxA = Math.min(0.56, (L * b.C.grip * 9.81) / Math.max(v * v, 1) + 0.1);
  inp.steer = clamp(need / maxA, -1, 1);
  const q = Math.round((v * 0.12) / p.ds), tv = line.cap[p.at(tr.i + q)] * skill;
  const over = v - tv;
  inp.brake = over > 1.2 ? clamp(over * 0.28, 0, 1) : near < 2 && v > 8 ? 0.4 : 0;
  inp.throttle = inp.brake ? 0 : clamp((tv - v) * 0.6 + 0.35, 0, 1) * (car.push ?? 1);
  inp.hand = false;
  // 끼였을 때: 잠깐 후진, 그래도 안 되면 길로 되돌림
  if (p.open && tr.i > p.n - 60) { car.stuck = 0; return b.inWater; } // 길 끝에 다 와서 멈춘 차
  if (v < 1.5 && !car.hold) car.stuck += dt; else car.stuck = Math.max(0, car.stuck - dt * 2);
  if (car.stuck > 1.5 && car.stuck < 3) { inp.throttle = 0; inp.brake = 1; inp.steer *= -1; car.stuck += dt * 0.4; }
  return car.stuck > 3.2 || b.inWater || tr.off > 30;
}

/** 운전 도움: 사람이 꺾지 않을 때 길 방향으로 살며시 맞춰 줌. 꺾는 중에는 거의 손대지 않음 */
export function steerHelp(inp, b, tr, assist) {
  if (assist < 2 || inp.hand || b.vx < 8 || tr.wrong || Math.abs(tr.lat) > ROAD_W + 1) return;
  const p = tr.p, v = b.vx, i = p.at(tr.i + Math.round((6 + v * 0.45) / p.ds)), lat = tr.lat * 0.85;
  let e = Math.atan2(p.x[i] + p.nx[i] * lat - b.x, p.z[i] + p.nz[i] * lat - b.z) - b.h; e = Math.atan2(Math.sin(e), Math.cos(e));
  const need = clamp((-e * 5.2) / (1 + v * 0.012), -0.75, 0.75), free = 1 - Math.min(1, Math.abs(inp.steer) * 1.3);
  inp.steer = clamp(inp.steer + need * (0.16 + 0.5 * free), -1, 1);
}

/** 두 차를 앞뒤 두 개의 원으로 보고 밀어냄. 세기를 돌려줌 */
export function bump(a, c) {
  const dx0 = c.x - a.x, dz0 = c.z - a.z;
  if (dx0 * dx0 + dz0 * dz0 > 30 || Math.abs(a.y - c.y) > 2) return 0;
  let hit = 0;
  const vel = (b) => [Math.sin(b.h) * b.vx - Math.cos(b.h) * b.vy, Math.cos(b.h) * b.vx + Math.sin(b.h) * b.vy];
  for (const i of [1.25, -1.25]) for (const j of [1.25, -1.25]) {
    const dx = c.x + Math.sin(c.h) * j - a.x - Math.sin(a.h) * i, dz = c.z + Math.cos(c.h) * j - a.z - Math.cos(a.h) * i, d = Math.hypot(dx, dz) || 0.01, R = (a.C.W + c.C.W) * 0.49;
    if (d >= R) continue;
    const nx = dx / d, nz = dz / d, o = (R - d) / 2;
    a.x -= nx * o; a.z -= nz * o; c.x += nx * o; c.z += nz * o;
    const [ax, az] = vel(a), [cx, cz] = vel(c), rv = (cx - ax) * nx + (cz - az) * nz;
    if (rv >= 0) continue;
    const M = a.C.mass + c.C.mass, J = -rv * 1.25, ka = (J * c.C.mass) / M, kc = (J * a.C.mass) / M;
    const set = (b, vx, vz) => { b.vx = vx * Math.sin(b.h) + vz * Math.cos(b.h); b.vy = -vx * Math.cos(b.h) + vz * Math.sin(b.h); };
    set(a, ax - nx * ka, az - nz * ka); set(c, cx + nx * kc, cz + nz * kc);
    const side = (b) => nx * -Math.cos(b.h) + nz * Math.sin(b.h);
    a.r -= side(a) * i * ka * 0.05; c.r += side(c) * j * kc * 0.05;
    hit = Math.max(hit, -rv);
  }
  return hit;
}
