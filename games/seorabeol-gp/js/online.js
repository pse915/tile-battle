// 친구와 달리기: 대기방(공용 서버)과 실시간 경주 연결. 화면은 main.js가 그림
// 테스트: 주소에 ?lag=200 을 붙이면 왕복 200ms 지연을 흉내 냄
import { api, apiOverride } from '../../../shared/net.js';
import { serverForCode } from '../../../shared/config.js';

const LAG = Number(new URLSearchParams(location.search).get('lag')) || 0, SEND = 0.05;
const key = (c) => `games:room:${c}`;
const mem = { get(c) { try { return sessionStorage.getItem(key(c)); } catch { return null; } }, set(c, v) { try { v ? sessionStorage.setItem(key(c), v) : sessionStorage.removeItem(key(c)); } catch { /* 무시 */ } } };
const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;

/** 대기방: 만들기, 들어가기, 2초마다 새 소식 확인 */
export class Room {
  /** on: { state(s), gone(글), error(글) } */
  constructor(on) { this.on = on; this.s = null; this.code = null; }
  get active() { return !!this.code; }
  get host() { return !!this.s && this.s.hostId === this.s.me; }
  remembers(code) { return !!mem.get(code); }
  async create(name, opts) { await this.begin(await api('create', { game: 'seorabeol-gp', name })); await this.send('config', opts); }
  async join(code, name) { await this.begin(await api('join', { game: 'seorabeol-gp', code, name, pid: mem.get(code) })); }
  async begin(s) { this.code = s.code; this.pid = s.me; this.ver = -1; this.fails = 0; mem.set(s.code, s.me); this.take(s); this.loop(); }
  take(s) { if (!this.code || s.code && s.code !== this.code || s.same || s.version <= this.ver) return; this.ver = s.version; this.s = s; this.on.state(s); }
  loop() {
    clearTimeout(this.tm); const code = this.code;
    this.tm = setTimeout(async () => {
      try { const s = await api('poll', { code, pid: this.pid, since: this.ver }); if (this.code !== code) return; this.fails = 0; this.take(s); }
      catch (e) { if (this.code !== code) return; if (e.data?.gone) { this.drop(); return this.on.gone(e.message); } if (++this.fails === 3) this.on.error('연결이 불안정해요. 다시 시도하는 중…'); }
      if (this.code) this.loop();
    }, 1500);
  }
  /** 보낸 차례대로 하나씩 처리 (고르자마자 출발해도 순서가 바뀌지 않게) */
  send(action, data = {}) { return (this.q = (this.q || Promise.resolve()).then(() => this.call(action, data))); }
  async call(action, data) {
    if (!this.code) return false;
    try { const s = await api(action, { code: this.code, pid: this.pid, ...data }); this.take(s); return true; } catch (e) { this.on.error(e.message); return false; }
  }
  drop() { clearTimeout(this.tm); if (this.code) mem.set(this.code, null); this.code = this.s = null; }
  leave() { if (!this.code) return; api('leave', { code: this.code, pid: this.pid }).catch(() => {}); this.drop(); }
  get link() { return `${location.origin}${location.pathname}?room=${this.code}`; }
}

/** 경주 중 실시간 연결. 시각은 모두 서버 시계(ms)로 맞춤 */
export class RaceNet {
  /** on: { grid, wait, go, own, fin, end, lost } */
  constructor(code, pid, on) { Object.assign(this, { code, pid, on, off: 0, rtt: 1e9, acc: 0, retry: 0, owners: [], me: -1 }); this.open(); this.pt = setInterval(() => this.ping(), 2000); }
  get url() { const u = new URL(apiOverride() || serverForCode(this.code), location.href); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'; u.pathname = '/race'; u.search = u.hash = ''; return u.href; }
  now() { return performance.timeOrigin + performance.now() + this.off; }
  open() {
    const ws = (this.ws = new WebSocket(this.url));
    ws.onopen = () => { this.tx({ t: 'hello', code: this.code, pid: this.pid }); for (let i = 0; i < 5; i++) setTimeout(() => this.ping(), i * 120); };
    ws.onmessage = (e) => { const m = JSON.parse(e.data); LAG ? setTimeout(() => this.rx(m), LAG / 2) : this.rx(m); };
    ws.onclose = () => { if (this.dead || this.ws !== ws) return; if (++this.retry > 6) return this.on.lost('연결이 끊겼어요. 인터넷을 확인해 주세요.'); this.on.drop?.(); this.rt = setTimeout(() => !this.dead && this.open(), 500 * this.retry); };
  }
  tx(m) { const go = () => this.ws.readyState === 1 && this.ws.send(JSON.stringify(m)); LAG ? setTimeout(go, LAG / 2) : go(); }
  ping() { this.tx({ t: 'ping', c: performance.now() }); }
  rx(m) {
    if (this.dead) return;
    if (m.t === 'pong') { // 가장 빨리 오간 신호로 시계 차이를 잼
      const n = performance.now(), rtt = n - m.c; this.rtt = Math.min(this.rtt * 1.02 + 0.2, 1e9); if (rtt <= this.rtt) { this.rtt = rtt; this.off = m.s + rtt / 2 - performance.timeOrigin - n; } return;
    }
    if (m.t === 'err') { this.close(); return this.on.lost(m.error); }
    if (this.hold) { if (m.t !== 's') this.hold.push(m); return; } // 차 모양을 받는 동안 온 소식은 모아 두었다가 차례대로 처리
    if (m.t === 'grid') { this.retry = 0; this.me = m.me; this.goAt = m.goAt; this.owners = m.own; }
    if (m.t === 'go') this.goAt = m.at;
    if (m.t === 'own') this.owners = m.o;
    if (m.t === 's') { for (const c of m.c) if (this.owners[c[0]] !== this.me) this.on.state(c); return; }
    const w = this.on[m.t]?.(m);
    if (w?.then) { this.hold = []; w.catch((e) => console.error(e)).then(() => { const q = this.hold; this.hold = null; for (const x of q) this.rx(x); }); }
  }
  mine(i) { return this.owners[i] === this.me; }
  /** 내가 모는 차들의 위치를 1초에 20번 보냄 */
  push(dt, cars) {
    if ((this.acc += dt) < SEND) return; this.acc %= SEND;
    const at = this.goAt ? Math.round(this.now() - this.goAt) : 0, c = [];
    for (const q of cars) if (this.mine(q.slot)) { const b = q.b; c.push([q.slot, at, r2(b.x), r2(b.y), r2(b.z), r4(b.h % 6.283185307), r2(b.vx), r2(b.vy), r4(b.r), r2(b.steer), (q.inp.brake > 0.05 ? 1 : 0) + (b.slip > 0.15 ? 2 : 0) + (b.air ? 4 : 0), q.tr.total]); }
    this.tx({ t: 's', c });
  }
  fin(i, ms) { this.tx({ t: 'fin', i, ms: Math.round(ms) }); }
  close() { this.dead = true; clearInterval(this.pt); clearTimeout(this.rt); try { this.ws.close(); } catch { /* 이미 닫힘 */ } }
}

/** 받은 위치를 지금 시각까지 이어서 어림함 (늦게 온 만큼 앞으로) */
export function receive(c, s, now) {
  const age = Math.max(0, Math.min(0.5, (now - s[1]) / 1000)), [, , x, y, z, h, vx, vy, r, steer, flag, total] = s, hh = h - r * age * 0.5, n = (c.net ||= {});
  n.x = x + (Math.sin(hh) * vx - Math.cos(hh) * vy) * age; n.z = z + (Math.cos(hh) * vx + Math.sin(hh) * vy) * age; n.y = y; n.h = h - r * age; n.vx = vx; n.vy = vy; n.r = r; n.steer = steer; n.flag = flag; n.t = 0;
  c.tr.total = total; c.tr.i = c.tr.p.at(c.tr.p.s0 + total);
  const b = c.b; if (Math.hypot(n.x - b.x, n.z - b.z) > 14) { b.x = n.x; b.z = n.z; b.h = n.h; b.y = y; c.p.x = null; }
}
/** 남의 차 한 걸음: 받은 속도로 계속 가면서 어긋난 만큼 부드럽게 맞춤 */
export function follow(c, dt, world) {
  const n = c.net, b = c.b; if (!n) return;
  n.t += dt; const k = n.t > 0.6 ? Math.max(0, 1 - (n.t - 0.6) * 1.2) : 1; // 소식이 끊기면 서서히 멈춤
  n.h -= n.r * k * dt; const s = Math.sin(n.h), q = Math.cos(n.h); n.x += (s * n.vx - q * n.vy) * k * dt; n.z += (q * n.vx + s * n.vy) * k * dt;
  const e = Math.min(1, dt * 9); b.x += (s * n.vx - q * n.vy) * k * dt; b.z += (q * n.vx + s * n.vy) * k * dt; b.x += (n.x - b.x) * e; b.z += (n.z - b.z) * e;
  let d = n.h - b.h; d = Math.atan2(Math.sin(d), Math.cos(d)); b.h += d * Math.min(1, dt * 12);
  b.ax += ((n.vx - b.vx) / Math.max(dt, 0.008) * 0.15 - b.ax) * Math.min(1, dt * 4); b.vx = n.vx * k; b.vy = n.vy * k; b.r = n.r; b.steer += (n.steer - b.steer) * Math.min(1, dt * 10);
  const air = !!(n.flag & 4), g = world.ground(b.x, b.z), sn = Math.sin(b.h), cs = Math.cos(b.h);
  b.y = air ? b.y + (Math.max(g, n.y) - b.y) * e : b.y + (g - b.y) * Math.min(1, dt * 30); b.gy0 = undefined; b.vu = 0; b.air = air; b.slip = n.flag & 2 ? 0.5 : 0; b.road = !!world.near(b.x, b.z).road; c.inp.brake = n.flag & 1;
  const sl = (world.ground(b.x + sn * 1.3, b.z + cs * 1.3) - world.ground(b.x - sn * 1.3, b.z - cs * 1.3)) / 2.6, sd = world.ground(b.x - cs * 0.8, b.z + sn * 0.8) - world.ground(b.x + cs * 0.8, b.z - sn * 0.8), w = Math.min(1, dt * 14);
  b.gp += (Math.atan(sl) - b.gp) * w; b.gr += (Math.atan(sd / 1.6) - b.gr) * w; b.roll += (Math.max(-0.075, Math.min(0.075, b.vx * b.r * 0.0048)) - b.roll) * Math.min(1, dt * 8); b.pitch += (Math.max(-0.055, Math.min(0.045, b.ax * 0.0042)) - b.pitch) * Math.min(1, dt * 8);
}
