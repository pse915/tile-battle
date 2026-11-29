// 번개 광장 온라인: WebSocket 연결 + 내 캐릭터 예측(서버 확인 뒤 다시 계산) + 남의 캐릭터 보간
// 서버(server/spark-ws.mjs)가 1초에 20번 판정해서 보내 주면, 화면은 0.1초 늦게 부드럽게 이어 그림
// 테스트: 주소에 ?lag=200 을 붙이면 왕복 200ms 지연을 흉내 냄
import { apiOverride } from '../../../shared/net.js';
import { serverForCode } from '../../../shared/config.js';
import * as R from './rules.js';

const SEND_MS = 50;
const INTERP = 0.1; // 남의 캐릭터는 0.1초 전 모습을 보간
const LAG = Number(new URLSearchParams(location.search).get('lag')) || 0;

export function wsUrl(code) {
  const base = apiOverride() || serverForCode(code);
  const u = new URL(base, location.href);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = '/spark';
  u.search = '';
  u.hash = '';
  return u.href;
}

const lerp = (a, b, k) => a + (b - a) * k;
const now = () => performance.now() / 1000;

export class SparkNet {
  /** o: { code, pid?, ch?, watch?, onPick, onStart, onEnd, onBot, onClose } */
  constructor(o) {
    Object.assign(this, o);
    this.s = null; // 화면용 거울 경기 (HUD·자동 조준·충돌 예측에 씀)
    this.me = -1;
    this.buf = []; // 받은 스냅샷 [{at, snap}]
    this.events = [];
    this.hist = []; // 아직 서버가 확인 안 한 내 입력 [{q, mx, my, dt}]
    this.seq = 0;
    this.actions = [];
    this.sendAcc = 0;
    this.offset = { x: 0, y: 0 }; // 서버 보정으로 생긴 순간 이동을 부드럽게 숨김
    this.rtt = 0;
    this.closed = false;
    this.connect();
  }

  connect() {
    const ws = new WebSocket(wsUrl(this.code));
    this.ws = ws;
    ws.onopen = () => this.send(this.watch ? { t: 'watch', code: this.code } : { t: 'hello', code: this.code, pid: this.pid, ch: this.ch });
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (LAG) setTimeout(() => this.onMsg(msg), LAG / 2);
      else this.onMsg(msg);
    };
    ws.onclose = () => {
      if (this.closed) return;
      // 잠깐 끊기면 다시 붙음 (그동안은 서버의 봇이 대신 움직임)
      if (this.over) return this.onClose?.();
      this.retry = (this.retry || 0) + 1;
      if (this.retry > 5) return this.onClose?.('연결이 끊겼어요.');
      setTimeout(() => !this.closed && this.connect(), 800 * this.retry);
    };
  }

  close() {
    this.closed = true;
    try {
      this.ws.close();
    } catch {}
  }

  send(obj) {
    const go = () => this.ws.readyState === 1 && this.ws.send(JSON.stringify(obj));
    if (LAG) setTimeout(go, LAG / 2);
    else go();
  }

  pickCharacter(ch) {
    this.ch = ch;
    this.send({ t: 'ch', ch });
  }

  onMsg(m) {
    if (m.t === 'err') {
      this.closed = true;
      return this.onClose?.(m.error);
    }
    if (m.t === 'pick') return this.onPick?.(m);
    if (m.t === 'bot') return this.onBot?.(m);
    if (m.t === 'end') {
      this.over = true;
      return this.onEnd?.(m);
    }
    if (m.t === 'start') {
      this.retry = 0;
      const fresh = !this.s;
      const s = R.createMatch({ seed: m.seed, mapId: m.mapId, players: m.roster.map((p) => ({ ...p, bot: false })) });
      s.tiles = m.tiles.split('');
      m.roster.forEach((p, i) => Object.assign(s.players[i], { kills: p.kills || 0, deaths: p.deaths || 0 }));
      this.s = s;
      this.me = m.me;
      this.buf = [];
      this.hist = [];
      return this.onStart?.(m, s, fresh);
    }
    if (m.t !== 's' || !this.s) return;
    const at = now();
    this.buf.push({ at, snap: m.snap });
    while (this.buf.length > 30) this.buf.shift();
    for (const e of m.ev) {
      if (e.t === 'box') this.s.tiles[e.ty * this.s.map.w + e.tx] = '.';
      if (e.t === 'kill') {
        const v = this.s.players[e.id];
        const k = this.s.players[e.by];
        if (v) v.deaths++;
        if (k && k !== v) k.kills++;
      }
      this.events.push(e);
    }
    this.copyState(m.snap);
    if (this.me >= 0) this.reconcile(m.snap.players[this.me], m.ack || 0);
  }

  /** 서버 숫자들을 거울 경기에 반영 (위치는 보간·예측에서 따로) */
  copyState(snap) {
    const s = this.s;
    s.t = snap.t;
    s.over = snap.over;
    s.countdown = snap.countdown;
    s.score = snap.score;
    snap.safes.forEach((q, i) => s.safes[i] && (s.safes[i].hp = q.hp));
    if (s.ball && snap.ball) Object.assign(s.ball, snap.ball);
    if (s.gas) s.gas.r = snap.gas;
    s.gems = snap.gems.map((g) => ({ ...g, age: 1 }));
    snap.players.forEach((q, i) => {
      const p = s.players[i];
      Object.assign(p, { hp: q.hp, maxHp: q.maxHp, alive: q.alive, respawn: q.respawn, gems: q.gems, superCharge: q.superCharge, hidden: q.hidden, jump: q.jh > 0 ? { t: 0, dur: 1 } : null, slow: q.slow || 0, shield: q.shield ? { mul: 1, left: 1 } : null });
      if (i === this.me || p.team === s.players[Math.max(0, this.me)].team) p.ammo = q.ammo;
      p.dash = q.dashing ? p.dash || {} : null;
      if (i !== this.me) {
        if (!q.hidden) Object.assign(p, { fx: q.fx, fy: q.fy });
      }
    });
  }

  /** 서버가 확인한 내 위치에서, 아직 확인 안 된 입력을 다시 적용 */
  reconcile(q, ack) {
    const p = this.s.players[this.me];
    const ox = p.x;
    const oy = p.y;
    this.hist = this.hist.filter((h) => h.q > ack);
    p.x = q.x;
    p.y = q.y;
    if (q.alive && !q.dashing && !q.jh) for (const h of this.hist) R.predictMove(this.s, this.me, h.mx, h.my, h.dt);
    const ex = ox - p.x;
    const ey = oy - p.y;
    if (Math.hypot(ex, ey) < 2) {
      this.offset.x += ex;
      this.offset.y += ey;
    } else this.offset = { x: 0, y: 0 };
  }

  fire(kind, ax, ay) {
    this.actions.push([kind, Math.round(ax * 100) / 100, Math.round(ay * 100) / 100]);
    this.flush();
  }

  flush() {
    this.sendAcc = 0;
    this.seq++;
    const mv = this.lastMove || { x: 0, y: 0 };
    this.send({ t: 'i', q: this.seq, mx: Math.round(mv.x * 100) / 100, my: Math.round(mv.y * 100) / 100, a: this.actions.splice(0) });
  }

  /** 매 프레임: 내 이동 예측 + 입력 보내기 + 그릴 스냅샷 만들기 */
  frame(dt, mx, my) {
    if (!this.s || !this.buf.length) return null;
    const s = this.s;
    if (this.me >= 0 && !this.over) {
      const changed = !this.lastMove || Math.abs(this.lastMove.x - mx) + Math.abs(this.lastMove.y - my) > 0.15;
      this.lastMove = { x: mx, y: my };
      const p = s.players[this.me];
      if (p.alive && !p.dash) {
        this.hist.push({ q: this.seq + 1, mx, my, dt });
        R.predictMove(s, this.me, mx, my, dt);
      }
      this.sendAcc += dt * 1000;
      if (this.sendAcc >= SEND_MS || (changed && this.sendAcc >= 16)) this.flush();
      const k = Math.exp(-dt * 12);
      this.offset.x *= k;
      this.offset.y *= k;
    }
    return this.view();
  }

  view() {
    const t = now() - INTERP;
    const buf = this.buf;
    let a = buf[0];
    let b = buf[buf.length - 1];
    for (let i = buf.length - 1; i > 0; i--)
      if (buf[i - 1].at <= t) {
        a = buf[i - 1];
        b = buf[i];
        break;
      }
    const k = b.at > a.at ? Math.max(0, Math.min(1, (t - a.at) / (b.at - a.at))) : 1;
    const A = a.snap;
    const B = b.snap;
    const byId = (list) => new Map(list.map((o) => [o.id, o]));
    const ap = byId(A.players);
    const ab = byId(A.bullets);
    const out = {
      ...B,
      players: B.players.map((q) => {
        const o = ap.get(q.id);
        const r = { ...q };
        if (q.id === this.me) {
          const p = this.s.players[this.me];
          r.x = p.x + this.offset.x;
          r.y = p.y + this.offset.y;
          if (p.alive) (r.fx = p.fx), (r.fy = p.fy);
        } else if (o && !o.hidden && !q.hidden && Math.hypot(q.x - o.x, q.y - o.y) < 3) {
          r.x = lerp(o.x, q.x, k);
          r.y = lerp(o.y, q.y, k);
        }
        const p = this.s.players[q.id];
        if (q.id !== this.me && !q.hidden) (p.x = r.x), (p.y = r.y);
        return r;
      }),
      ball: A.ball && B.ball ? { x: lerp(A.ball.x, B.ball.x, k), y: lerp(A.ball.y, B.ball.y, k) } : B.ball,
      bullets: B.bullets.map((q) => {
        const o = ab.get(q.id);
        return o ? { ...q, x: lerp(o.x, q.x, k), y: lerp(o.y, q.y, k), h: lerp(o.h, q.h, k) } : q;
      }),
    };
    return out;
  }

  drainEvents() {
    return this.events.splice(0);
  }
}
