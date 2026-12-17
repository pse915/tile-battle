// 자동차 움직임: 앞뒤 바퀴의 미끄러짐을 따로 계산하는 자전거 모델. three.js 없이 순수 계산
// 부호: 조향·옆 속도(vy)·회전(r) 모두 오른쪽이 +. 방향 h는 (sin h, cos h)가 앞
import { RAIL_AT, LAKE_Y, POND_Y, RIVER_Y, WORLD, lakeDist } from './course.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const GEARS = [0, 15, 25, 36, 49, 64, 98]; // 단마다 최고 속도(m/s)

export function newBody(C) {
  return { C, x: 0, y: 0, z: 0, h: 0, vx: 0, vy: 0, r: 0, vu: 0, steer: 0, air: false, gear: 1, rpm: 0.15, pitch: 0, roll: 0, gp: 0, gr: 0, ax: 0, ay: 0, slip: 0, lat: 0, road: false, hit: 0, scrape: 0, inWater: false, dist: 0, shift: 0 };
}
export function place(b, path, i, lat, world) {
  i = ((i % path.n) + path.n) % path.n;
  b.x = path.x[i] + path.nx[i] * lat; b.z = path.z[i] + path.nz[i] * lat; b.h = Math.atan2(path.tx[i], path.tz[i]);
  b.vx = b.vy = b.r = b.vu = b.steer = b.pitch = b.roll = b.ax = b.ay = b.slip = 0; b.gear = 1; b.up = 0; b.gy0 = undefined; b.air = false; b.y = world.ground(b.x, b.z); b.inWater = false;
}

const N = {}, HIT = [];
/** 한 걸음(dt 1/120초). hits(x, z, r, out)는 나무·기둥 같은 둥근 장애물 찾기 */
export function stepCar(b, inp, dt, world, hits, wet = 0, assist = 1) {
  const C = b.C, m = C.mass, L = C.wb, a = L * 0.5, c = L * 0.5, n = world.near(b.x, b.z, N);
  const on = n.road && Math.abs(n.lat) < 7.3;
  b.road = !!on; b.lat = n.road ? n.lat : 99;
  const v = Math.hypot(b.vx, b.vy), sp = Math.abs(b.vx), dir = b.vx < -0.5 ? -1 : 1;
  let mu = C.grip * (on ? 1 - wet * 0.17 : 0.66) * (1 + Math.min(0.32, v * v * 5e-5));
  b.hit = 0; b.scrape = 0;

  // 조향: 빠를수록 덜 꺾이게 하고, 미끄러지면 살짝 되받아 줌
  const easy = assist > 1 && !inp.hand, maxA = Math.min(0.56, (L * mu * 9.81 * (easy ? 0.86 : 1)) / Math.max(v * v, 1) + (easy ? 0.062 : 0.1));
  let want = inp.steer * maxA;
  if (assist && sp > 6) want = clamp(want + Math.atan2(b.vy, sp) * 0.62 - b.r * 0.02, -0.62, 0.62);
  b.steer += clamp(want - b.steer, -4.2 * dt, 4.2 * dt);

  // 바퀴가 누르는 힘(앞뒤 무게 이동)
  const W = m * 9.81, tr = clamp(b.ax * m * 0.16, -W * 0.18, W * 0.18), Ff = W / 2 - tr, Fr = W / 2 + tr;
  let fx = 0, use = 0;
  const thr = b.air ? 0 : inp.throttle, brk = b.air ? 0 : inp.brake;
  if (b.shift > 0) b.shift -= dt;
  if (thr > 0 && b.vx > -0.5) {
    const want2 = Math.min((C.power * 1000) / Math.max(v, 6), m * 8.4) * thr * (b.shift > 0 ? 0.35 : 1);
    const lim = mu * (Fr + Ff * 0.5) * 0.92, f = Math.min(want2, lim);
    fx += f; use = clamp(want2 / (mu * Fr * 1.7), 0, assist ? 0.72 : 1);
  }
  if (brk > 0) {
    if (b.vx > 0.6) fx -= brk * Math.min(mu * W * 0.92, m * 13.5);
    else fx -= b.vx > -9 ? brk * m * 4.5 : 0; // 후진
  }
  if (thr > 0 && b.vx <= -0.5) fx += thr * m * 9;
  if (inp.hand && sp > 1) fx -= Math.sign(b.vx) * m * 3.6;
  const drag = (C.power * 1000) / C.vmax ** 3;
  fx -= Math.sign(b.vx) * (drag * b.vx * b.vx + m * (on ? 0.14 : 0.5 + sp * 0.075)) * (sp > 0.2 ? 1 : 0);
  if (!thr && sp > 1) fx -= Math.sign(b.vx) * m * 0.7; // 엔진 브레이크

  let fyf = 0, fyr = 0;
  if (!b.air) {
    if (sp > 3) {
      const af = b.steer * dir - Math.atan2(b.vy + a * b.r, sp), ar = -Math.atan2(b.vy - c * b.r, sp);
      const T = (x, B) => Math.sin(1.42 * Math.atan(B * x));
      fyf = mu * Ff * T(af, 12.5); fyr = mu * Fr * 1.07 * T(ar, 13.5) * Math.sqrt(1 - use * use * 0.72) * (inp.hand ? 0.36 : 1);
      b.slip = Math.abs(ar) > 0.11 || (inp.hand && sp > 6) ? clamp(Math.abs(ar) * 3.2, 0.2, 1) : brk > 0.9 && sp > 14 ? 0.25 : 0;
    } else {
      // 거의 멈췄을 때는 바퀴 방향대로만 움직임
      const r = (b.vx * Math.tan(b.steer)) / L, k = Math.min(1, dt * 12);
      b.r += (r - b.r) * k; b.vy += -b.vy * k; b.slip = 0;
    }
  } else b.slip = 0;
  // 오르막·내리막
  const fxs = Math.sin(b.h), fzs = Math.cos(b.h), g1 = world.ground(b.x + fxs * 1.3, b.z + fzs * 1.3), g2 = world.ground(b.x - fxs * 1.3, b.z - fzs * 1.3);
  const slope = clamp((g1 - g2) / 2.6, -0.9, 0.9);
  const ax = fx / m - (b.air ? 0 : 9.81 * slope * 0.9), ay = (fyf * Math.cos(b.steer) + fyr) / m;
  b.vx += (ax + b.vy * b.r) * dt; b.vy += (ay - b.vx * b.r * (sp > 3 ? 1 : 0)) * dt;
  if (sp > 3 && !b.air) b.r += ((a * fyf * dir - c * fyr * dir) / (m * 1.75)) * dt * dir;
  if (b.air) b.r *= 1 - dt * 0.4;
  // 드리프트 도움: 차 머리가 40도쯤보다 더 돌아가 팽이가 되지 않게 잡아 줌
  if (assist > 1 && inp.hand && sp > 5 && !b.air) {
    const be = Math.atan2(b.vy, sp), over = Math.max(0, Math.abs(be) - 0.42);
    if (over && Math.sign(b.r) === -Math.sign(be)) b.r *= 1 - Math.min(0.5, dt * 40 * over);
    b.vy *= 1 - Math.min(0.3, dt * 9 * over);
  }
  // 운전 도움: 꺾은 만큼만 돌게 하고 옆으로 흐르는 힘을 덜어 줌
  if (easy && sp > 6 && !b.air) {
    const lim = (mu * 9.81 * 0.95) / sp, tgt = clamp((b.vx * Math.tan(inp.steer * maxA)) / L * 0.8, -lim, lim);
    b.r += (tgt - b.r) * Math.min(1, dt * 5.5); b.vy *= 1 - dt * 1.6;
  }
  b.r = clamp(b.r, -3.2, 3.2);
  if (!thr && !brk && Math.abs(b.vx) < 0.25) b.vx *= 1 - dt * 8;
  b.ax += (ax - b.ax) * Math.min(1, dt * 9); b.ay += (ay - b.ay) * Math.min(1, dt * 9);
  b.h -= b.r * dt;
  const sn = Math.sin(b.h), cs = Math.cos(b.h);
  let wx = sn * b.vx - cs * b.vy, wz = cs * b.vx + sn * b.vy;
  b.x += wx * dt; b.z += wz * dt; b.dist = b.vx * dt;

  // ---- 부딪힘 ----
  const bounce = (nx, nz, keep) => { // (nx, nz): 밀어낼 방향
    const vn = wx * nx + wz * nz;
    if (vn >= 0) return 0;
    wx -= nx * vn * 1.28; wz -= nz * vn * 1.28; wx *= keep; wz *= keep;
    return -vn;
  };
  const q = world.near(b.x, b.z, N);
  if (q.road) {
    const sg = q.lat > 0 ? 1 : -1, lim = RAIL_AT - C.W / 2 - 0.02, over = Math.abs(q.lat) - lim, p = q.road.path;
    if (over > 0 && over < 2.6 && q.road.rail[sg > 0 ? 1 : 0][q.i]) {
      const nx = -p.nx[q.i] * sg, nz = -p.nz[q.i] * sg;
      b.x += nx * over; b.z += nz * over;
      const f = bounce(nx, nz, 1 - Math.min(0.02, dt * 1.3));
      b.hit = Math.max(b.hit, f); b.scrape = Math.min(1, v / 30);
      // 난간을 따라 차 머리를 돌려 줌
      const t = Math.atan2(p.tx[q.i], p.tz[q.i]); let d = t - b.h; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > 1.6) d = Math.atan2(Math.sin(d + Math.PI), Math.cos(d + Math.PI));
      b.h += clamp(d, -1, 1) * Math.min(1, dt * 7); b.r *= 0.9;
    }
  }
  HIT.length = 0; hits(b.x, b.z, 3, HIT);
  for (const t of HIT) for (const o of [1.15, 0, -1.15]) {
    const dx = b.x + sn * o - t.x, dz = b.z + cs * o - t.z, R = t.r + C.W * 0.46, d = Math.hypot(dx, dz);
    if (d < R && d > 1e-3) { b.x += (dx / d) * (R - d); b.z += (dz / d) * (R - d); const f = bounce(dx / d, dz / d, 0.93); if (f > 0.5) { b.hit = Math.max(b.hit, f); b.r += clamp((dx * cs - dz * sn) * o * -0.12 * f, -1.2, 1.2) * 0.4; } }
  }
  const M = 60; b.x = clamp(b.x, WORLD.x0 + M, WORLD.x1 - M); b.z = clamp(b.z, WORLD.z0 + M, WORLD.z1 - M);
  b.vx = wx * sn + wz * cs; b.vy = -wx * cs + wz * sn;

  // ---- 위아래 ----
  const gy = world.ground(b.x, b.z);
  // 늘 포물선으로 떨어지되 땅이 받쳐 줌. 서스펜션이 닿는 18cm 안은 아직 붙어 있는 것으로 봄
  const up = clamp((gy - (b.gy0 ?? gy)) / dt, -14, 14), was = b.air;
  b.gy0 = gy; b.up = (b.up ?? 0) + (up - (b.up ?? 0)) * Math.min(1, dt * 16);
  b.vu -= 9.81 * dt; b.y += b.vu * dt;
  if (b.y <= gy || (!was && b.y - gy < 0.03)) { if (was) b.land = Math.max(0, b.up - b.vu); b.y = gy; b.vu = b.up; }
  b.air = b.y - gy > 0.18;
  const side = world.ground(b.x - cs * 0.8, b.z + sn * 0.8) - world.ground(b.x + cs * 0.8, b.z - sn * 0.8), k = Math.min(1, dt * (b.air ? 1 : 14));
  b.gp += (Math.atan(slope) - b.gp) * k; b.gr += (Math.atan(side / 1.6) - b.gr) * k;
  b.pitch += (clamp(b.ax * 0.0042, -0.055, 0.045) - b.pitch) * Math.min(1, dt * 8); b.roll += (clamp(b.ay * 0.0048, -0.075, 0.075) - b.roll) * Math.min(1, dt * 8);
  const deep = lakeDist(b.x, b.z) < 0 ? LAKE_Y : b.x > -1040 && b.x < -840 && b.z > 20 && b.z < 180 ? POND_Y : b.z > 330 && b.z < 560 && b.x < -780 ? RIVER_Y : -99;
  b.inWater = b.y < deep - 0.55;

  // ---- 변속 ----
  const s = Math.abs(b.vx), G = GEARS;
  if (b.shift <= 0) {
    if (b.gear < 6 && s > G[b.gear] * 0.96) (b.gear++, (b.shift = 0.16)); else if (b.gear > 1 && s < G[b.gear - 1] * 0.7) (b.gear--, (b.shift = 0.08));
  }
  const tgt = clamp(0.16 + (0.84 * s) / G[b.gear], 0.16, 1) + (use > 0.7 && s < 8 ? 0.2 : 0);
  b.rpm += (Math.min(1, b.air && inp.throttle ? 1 : tgt) - b.rpm) * Math.min(1, dt * 11);
  return b;
}
