// 번개 광장 온라인: 대기방(Code.gs) → WebSocket 경기 → 끝나면 방이 'finished'
// 사람 2명이 붙어서 캐릭터를 고르고, 한 명이 끊기면 봇이 대신하는지까지 확인
import http from 'node:http';
import { createServer } from '../tools/server-harness.mjs';
import { attachSpark, arenas } from '../server/spark-ws.mjs';

const srv = createServer();
const httpServer = http.createServer((q, r) => r.end('ok'));
attachSpark(httpServer, () => srv.ctx);
await new Promise((r) => httpServer.listen(0, r));
const url = `ws://127.0.0.1:${httpServer.address().port}/spark`;

const a = srv.req('create', { game: 'spark-arena', name: '가' });
const code = a.code;
const b = srv.req('join', { code, name: '나' });
srv.req('addBot', { code, pid: a.me, difficulty: 'hard' });
const st = srv.req('start', { code, pid: a.me });
if (st.status !== 'playing' || !st.sa) throw new Error('시작 안 됨');
// 판마다 맵이 무작위라, 이 테스트는 보석 쟁탈 맵으로 고정
{
  const room = srv.ctx.loadRoom(code);
  room.sa.map = 'clover';
  srv.ctx.saveRoom(room);
}

function client(pid, ch) {
  const ws = new WebSocket(url);
  const c = { ws, msgs: [], start: null, snaps: 0, end: null };
  ws.onopen = () => {
    ws.send(JSON.stringify({ t: 'hello', code, pid, ch: 'lid' }));
    ws.send(JSON.stringify({ t: 'ch', ch }));
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'start') c.start = m;
    if (m.t === 's') (c.snaps++, (c.last = m));
    if (m.t === 'end') c.end = m;
    c.msgs.push(m.t);
  };
  return c;
}
const wait = (cond, ms, what) =>
  new Promise((res, rej) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (cond()) return clearInterval(iv), res();
      if (Date.now() - t0 > ms) return clearInterval(iv), rej(new Error(what + ' 시간 초과'));
    }, 20);
  });

const A = client(a.me, 'plane');
const B = client(b.me, 'pot');
await wait(() => A.start && B.start, 3000, '둘 다 고르면 바로 시작');
if (A.start.me !== 0 || B.start.me !== 1) throw new Error('자리 번호가 이상함');
if (A.start.roster[0].ch !== 'plane' || A.start.roster[1].ch !== 'pot') throw new Error('고른 캐릭터가 반영 안 됨');
if (A.start.roster.length !== 6) throw new Error('빈자리를 봇으로 채워 3대3이어야 함');

// 오른쪽으로 계속 이동 → 서버 위치가 바뀌고 ack가 따라옴
let q = 0;
const iv = setInterval(() => A.ws.readyState === 1 && A.ws.send(JSON.stringify({ t: 'i', q: ++q, mx: 1, my: 0, a: q % 10 ? [] : [['attack', 0, -1]] })), 50);
await wait(() => A.snaps > 20, 3000, '스냅샷 받기');
if (!(A.last.ack > 5)) throw new Error('입력 확인 번호(ack)가 안 옴');
const me = A.last.snap.players[0];
// 적 팀 화면에서 수풀 속 적은 위치가 가려짐
for (const p of B.last.snap.players) if (p.hidden && p.x !== -99) throw new Error('숨은 적 위치가 새어 나감');

// B가 끊기면 봇이 대신
B.ws.close();
await wait(() => A.msgs.includes('bot'), 2000, '끊긴 자리를 봇이 맡음');

// 경기를 빨리 끝내기: 파랑 팀에 보석을 몰아 주고 카운트다운을 거의 끝으로
clearInterval(iv);
const arena = arenas.get(code);
arena.s.players[0].gems = 12;
await wait(() => arena.s.countdown, 1000, '카운트다운 시작');
arena.s.countdown.left = 0.05;
await wait(() => A.end, 2000, '끝 알림');
const room = srv.ctx.loadRoom(code);
if (room.status !== 'finished' || !/파랑/.test(room.resultText)) throw new Error('방이 finished가 아님: ' + room.status);
if (arenas.has(code)) throw new Error('끝난 경기가 정리 안 됨');
A.ws.close();
httpServer.close();
console.log(`온라인 경기: 2명 접속·캐릭터 반영·3대3 채움·이동 ack(${A.last.ack})·숨은 적 가림·끊기면 봇 (내 위치 ${me.x.toFixed(1)},${me.y.toFixed(1)})`);
process.exit(0);
