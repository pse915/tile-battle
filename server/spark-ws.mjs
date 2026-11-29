// 번개 광장 온라인 대전: WebSocket으로 서버가 1초에 20번 판정 (외부 패키지 없음)
// 방 만들기·대기방·채팅·기록은 공용 대기방(Code.gs)을 그대로 쓰고,
// 방장이 시작하면 클라이언트가 ws://서버/spark 로 붙어서 실시간 경기를 함
//  보내는 것: {t:'hello', code, pid, ch} | {t:'watch', code} | {t:'i', q, mx, my, a:[[kind,ax,ay]]}
//  받는 것:   {t:'pick', ...} | {t:'start', ...} | {t:'s', snap, ev, ack} | {t:'end', ...}
import { createHash } from 'node:crypto';
import * as R from '../games/spark-arena/js/rules.js';
import { CHARACTERS } from '../games/spark-arena/js/data/characters.js';
import { MAPS } from '../games/spark-arena/js/data/maps.js';

const TICK_MS = 50;
const SUB = 3; // 한 틱에 1/60초씩 3번
const PICK_MS = 15000; // 캐릭터 고르기 최대 시간 (안 고르면 봇이 대신)
const IDLE_MS = 60000; // 아무도 없으면 경기 정리
const CH_IDS = CHARACTERS.map((c) => c.id);

// ---------- 아주 작은 WebSocket (RFC 6455, 텍스트만) ----------
function wsWrap(sock) {
  const ws = { open: true, onmessage: null, onclose: null };
  let buf = Buffer.alloc(0);
  ws.send = (obj) => {
    if (!ws.open) return;
    const data = Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj));
    const n = data.length;
    const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])]);
    sock.write(Buffer.concat([head, data]));
  };
  ws.close = () => {
    if (!ws.open) return;
    ws.open = false;
    try {
      sock.end(Buffer.from([0x88, 0]));
    } catch {}
    ws.onclose?.();
  };
  sock.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    if (buf.length > 1 << 20) return ws.close();
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 15;
      let len = buf[1] & 127;
      let off = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        off = 10;
      }
      const masked = buf[1] & 128;
      const mask = masked ? buf.subarray(off, off + 4) : null;
      if (masked) off += 4;
      if (buf.length < off + len) return;
      const data = Buffer.from(buf.subarray(off, off + len));
      buf = buf.subarray(off + len);
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      if (op === 8) return ws.close();
      if (op === 9) sock.write(Buffer.concat([Buffer.from([0x8a, data.length]), data]));
      else if (op === 1) {
        let msg;
        try {
          msg = JSON.parse(data.toString('utf8'));
        } catch {
          continue;
        }
        try {
          ws.onmessage?.(msg);
        } catch (err) {
          console.error('spark 메시지 오류:', err.message);
        }
      }
    }
  });
  sock.on('close', () => {
    if (ws.open) {
      ws.open = false;
      ws.onclose?.();
    }
  });
  sock.on('error', () => sock.destroy());
  return ws;
}

// ---------- 경기 ----------
export const arenas = new Map(); // 테스트에서 들여다봄

function teamSnap(s, team) {
  const snap = R.snapshot(s, team);
  // 수풀에 숨은 적의 위치는 보내지 않음 (화면 밖 위치를 몰래 볼 수 없게)
  for (const p of snap.players) if (p.hidden) (p.x = -99), (p.y = -99);
  for (const k of ['players', 'bullets', 'gems'])
    for (const o of snap[k]) for (const f of ['x', 'y', 'fx', 'fy', 'hp', 'superCharge', 'ammo', 'respawn', 'h', 'vx', 'vy', 'tx', 'ty']) if (typeof o[f] === 'number') o[f] = Math.round(o[f] * 100) / 100;
  return snap;
}

class Arena {
  constructor(code, room, getCtx) {
    this.code = code;
    this.getCtx = getCtx;
    this.seed = (room.sa && room.sa.seed) || (Math.random() * 1e9) | 0;
    // 방장이 맵을 안 정했으면(random) 판마다 15개 중 하나
    const want = room.sa && room.sa.map;
    this.mapId = MAPS.some((m) => m.id === want) ? want : MAPS[this.seed % MAPS.length].id;
    this.roster = room.players.map((p, i) => ({ pid: p.id, name: p.name, bot: !!p.bot, difficulty: p.difficulty || 'normal', team: i % 2 }));
    // 빈자리는 봇으로 채워 늘 3대3
    const fill = ['꼬마봇', '단추봇', '모래봇', '오렌지봇', '콩알봇'];
    for (let i = this.roster.length; i < 6; i++) this.roster.push({ pid: 'fill' + i, name: fill[i - 1] || '봇', bot: true, difficulty: 'normal', team: i % 2 });
    this.picks = {}; // 캐릭터 고르기 화면에서 '이 캐릭터로!'를 누른 것
    this.defaults = {}; // 접속할 때 알려 준 지난번 캐릭터 (안 고르고 시간이 다 되면 이걸로)
    this.lastPickSent = 0;
    this.clients = new Map(); // pid → { ws, seq, input }
    this.watchers = new Set();
    this.phase = 'pick';
    this.pickUntil = Date.now() + PICK_MS;
    this.lastSeen = Date.now();
    this.s = null;
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  humans() {
    return this.roster.filter((r) => !r.bot);
  }

  pickState() {
    return { t: 'pick', mapId: this.mapId, left: Math.max(0, this.pickUntil - Date.now()), roster: this.roster.map((r) => ({ name: r.name, team: r.team, bot: r.bot, ch: this.picks[r.pid] || null, on: this.clients.has(r.pid) })) };
  }

  broadcast(msg) {
    const text = JSON.stringify(msg);
    for (const c of this.clients.values()) c.ws.send(text);
    for (const w of this.watchers) w.send(text);
  }

  join(ws, msg) {
    const r = this.roster.find((x) => x.pid === msg.pid && !x.bot);
    if (!r) return ws.send({ t: 'err', error: '이 경기의 선수가 아니에요.' }), ws.close();
    const old = this.clients.get(r.pid);
    if (old && old.ws !== ws) old.ws.close();
    const c = { ws, seq: 0, input: { mx: 0, my: 0 }, actions: [] };
    this.clients.set(r.pid, c);
    if (CH_IDS.includes(msg.ch)) this.defaults[r.pid] = msg.ch;
    ws.onmessage = (m) => this.onInput(r, c, m);
    ws.onclose = () => {
      if (this.clients.get(r.pid) === c) this.clients.delete(r.pid);
      if (this.phase === 'play') this.setBot(r, true);
    };
    if (this.phase === 'pick') {
      this.broadcast(this.pickState());
      if (this.humans().every((h) => this.picks[h.pid])) this.start();
    } else {
      this.setBot(r, false);
      ws.send(this.startMsg(r));
    }
  }

  watch(ws) {
    this.watchers.add(ws);
    ws.onmessage = () => {};
    ws.onclose = () => this.watchers.delete(ws);
    ws.send(this.phase === 'pick' ? this.pickState() : this.startMsg(null));
  }

  onInput(r, c, m) {
    if (m.t === 'ch' && this.phase === 'pick' && CH_IDS.includes(m.ch)) {
      this.picks[r.pid] = m.ch;
      this.broadcast(this.pickState());
      if (this.humans().every((h) => this.picks[h.pid])) this.start();
      return;
    }
    if (m.t !== 'i') return;
    c.seq = Math.max(c.seq, Number(m.q) || 0);
    c.input = { mx: Math.max(-1, Math.min(1, +m.mx || 0)), my: Math.max(-1, Math.min(1, +m.my || 0)) };
    if (Array.isArray(m.a)) for (const a of m.a.slice(0, 2)) if (Array.isArray(a) && (a[0] === 'attack' || a[0] === 'super')) c.actions.push(a);
  }

  setBot(r, on) {
    if (!this.s) return;
    const p = this.s.players[this.roster.indexOf(r)];
    if (!p || p.bot === on) return;
    p.bot = on;
    p.input = { mx: 0, my: 0 };
    this.broadcast({ t: 'bot', id: p.id, on });
  }

  start() {
    if (this.phase !== 'pick') return;
    this.phase = 'play';
    const players = this.roster.map((r, i) => ({
      name: r.name,
      ch: this.picks[r.pid] || this.defaults[r.pid] || CH_IDS[(this.seed + i * 7) % CH_IDS.length],
      team: r.team,
      bot: r.bot || !this.clients.has(r.pid),
      difficulty: r.bot ? r.difficulty : 'normal',
    }));
    this.s = R.createMatch({ seed: this.seed, mapId: this.mapId, players });
    for (const r of this.roster) {
      const c = this.clients.get(r.pid);
      if (c) c.ws.send(this.startMsg(r));
    }
    for (const w of this.watchers) w.send(this.startMsg(null));
  }

  startMsg(r) {
    const s = this.s;
    return {
      t: 'start',
      seed: this.seed,
      mapId: s.map.id,
      tiles: s.tiles.join(''),
      me: r ? this.roster.indexOf(r) : -1,
      roster: s.players.map((p) => ({ name: p.name, ch: p.ch, team: p.team, bot: p.bot, kills: p.kills, deaths: p.deaths })),
    };
  }

  tick() {
    const now = Date.now();
    if (this.clients.size || this.watchers.size) this.lastSeen = now;
    else if (now - this.lastSeen > IDLE_MS) return this.finishRoom(-1, '모두 나가서 경기가 멈췄어요');
    if (this.phase === 'pick') {
      if (now >= this.pickUntil) this.start();
      else if (now - this.lastPickSent >= 1000) {
        this.lastPickSent = now;
        this.broadcast(this.pickState());
      }
      return;
    }
    if (this.phase !== 'play') return;
    const s = this.s;
    const acks = {};
    this.roster.forEach((r, i) => {
      const c = this.clients.get(r.pid);
      const p = s.players[i];
      if (!c || p.bot) return;
      R.setMove(s, i, c.input.mx, c.input.my);
      for (const a of c.actions.splice(0)) R.queueAction(s, i, a[0], a[1], a[2]);
      acks[i] = c.seq;
    });
    const evs = [];
    for (let k = 0; k < SUB && !s.over; k++) evs.push(...R.step(s, 1 / 60));
    const snaps = [teamSnap(s, 0), teamSnap(s, 1)];
    const g = R.scoreOf(s);
    this.roster.forEach((r, i) => {
      const c = this.clients.get(r.pid);
      if (c) c.ws.send({ t: 's', snap: snaps[r.team], ev: evs, ack: acks[i] ?? c.seq, g });
    });
    if (this.watchers.size) {
      const text = JSON.stringify({ t: 's', snap: snaps[0], ev: evs, g });
      for (const w of this.watchers) w.send(text);
    }
    if (s.over) {
      this.phase = 'over';
      const stats = s.players.map((p) => [p.kills, p.deaths]);
      this.broadcast({ t: 'end', winner: s.winner, stats });
      const names = (team) => s.players.filter((p) => p.team === team).map((p) => p.name).join(', ');
      this.finishRoom(s.winner, `${R.TEAM_NAMES[s.winner]} 팀 승리 (${names(s.winner)}) · ${R.MODES[s.mode].name} ${g[0]}:${g[1]}`);
    }
  }

  finishRoom(winner, text) {
    clearInterval(this.timer);
    this.phase = 'done';
    arenas.delete(this.code);
    setTimeout(() => {
      for (const c of this.clients.values()) c.ws.close();
      for (const w of this.watchers) w.close();
    }, 3000);
    try {
      const ctx = this.getCtx();
      const room = ctx.loadRoom(this.code);
      if (!room || room.status !== 'playing') return;
      room.status = 'finished';
      room.resultText = text;
      ctx.pushEvent(room, { type: 'end', winner });
      ctx.logRoom(room, '게임 끝', text);
      ctx.saveRoom(room);
    } catch (err) {
      console.error('spark 방 저장 실패:', err.message);
    }
  }
}

/** http 서버에 /spark WebSocket을 붙임. getCtx(): Code.gs가 돌아가는 vm 컨텍스트 */
export function attachSpark(server, getCtx) {
  server.on('upgrade', (req, sock) => {
    const url = new URL(req.url, 'http://x');
    const key = req.headers['sec-websocket-key'];
    if (!url.pathname.endsWith('/spark') || !key) return sock.destroy();
    const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    sock.setNoDelay(true);
    const ws = wsWrap(sock);
    const kill = setTimeout(() => ws.close(), 10000);
    ws.onmessage = (msg) => {
      clearTimeout(kill);
      const code = String(msg.code || '');
      let arena = arenas.get(code);
      if (!arena) {
        let room = null;
        try {
          room = /^[0-9]{4}$/.test(code) ? getCtx().loadRoom(code) : null;
        } catch {}
        if (!room || room.game !== 'spark-arena' || room.status !== 'playing') return ws.send({ t: 'err', error: '진행 중인 경기가 없어요.' }), ws.close();
        arena = new Arena(code, room, getCtx);
        arenas.set(code, arena);
      }
      if (msg.t === 'watch') arena.watch(ws);
      else if (msg.t === 'hello') arena.join(ws, msg);
      else ws.close();
    };
  });
}
