// 그랑프리 온라인: 대기방(Code.gs) → WebSocket 경주 → 끝나면 방이 'finished'
import http from 'node:http';
import assert from 'node:assert/strict';
import { createServer } from '../tools/server-harness.mjs';
import { attachSpark } from '../server/spark-ws.mjs';
import { attachRace, races, CARS as RACE_CARS } from '../server/race-ws.mjs';
import { CARS } from '../games/seorabeol-gp/js/specs.js';

const srv = createServer(), httpServer = http.createServer((q, r) => r.end('ok'));
attachSpark(httpServer, () => srv.ctx); // 두 실시간 게임이 한 서버를 같이 써도 되는지도 확인
attachRace(httpServer, () => srv.ctx);
await new Promise((r) => httpServer.listen(0, r));
const url = `ws://127.0.0.1:${httpServer.address().port}/race`;

const a = srv.must('create', { game: 'seorabeol-gp', name: '가' }), code = a.code, b = srv.must('join', { code, name: '나' });
let s = srv.must('config', { code, pid: a.me, course: 'lake', time: 'night', level: 2, wet: 1 });
assert.deepEqual([s.gp.course, s.gp.time, s.gp.level, s.gp.wet], ['lake', 'night', 2, 1]);
srv.must('config', { code, pid: a.me, course: '없는 코스' });
assert.equal(srv.req('config', { code, pid: b.me, course: 'old' }).ok, false, '방장만 코스를 고름');
// 게임에 있는 차는 모두 서버도 받아야 함 (새 차를 넣고 서버 목록을 빠뜨리면 온라인에서 기본 차로 바뀜)
assert.deepEqual(RACE_CARS, CARS.map((c) => c.id), '실시간 서버의 차 목록');
for (const c of CARS) assert.equal(srv.must('car', { code, pid: b.me, car: c.id }).players[1].car, c.id, `대기방이 ${c.name}을(를) 받음`);
srv.must('car', { code, pid: b.me, car: '없는 차' });
s = srv.must('car', { code, pid: a.me, car: 'v4' }); assert.equal(s.players[0].car, 'v4');
s = srv.must('car', { code, pid: b.me, car: 'modely', color: '#1450b8', stripe: 1 });
assert.deepEqual([s.gp.course, s.players[1].car, s.players[1].color, s.players[1].stripe], ['lake', 'modely', '#1450b8', 1]);
s = srv.must('start', { code, pid: a.me });
assert.ok(s.status === 'playing' && s.gp.seed > 0);

const wait = (cond, ms, what) => new Promise((res, rej) => { const t0 = Date.now(), iv = setInterval(() => { if (cond()) return clearInterval(iv), res(); if (Date.now() - t0 > ms) return clearInterval(iv), rej(new Error(`${what} 시간 초과`)); }, 10); });
function client(pid) {
  const c = { got: {}, n: {} };
  c.ws = new WebSocket(url); c.tx = (m) => c.ws.send(JSON.stringify(m));
  c.ws.onopen = () => c.tx({ t: 'hello', code, pid });
  c.ws.onmessage = (e) => { const m = JSON.parse(e.data); c.got[m.t] = m; c.n[m.t] = (c.n[m.t] || 0) + 1; };
  return c;
}
const bad = client('모르는사람'); await wait(() => bad.got.err, 2000, '모르는 사람은 거절');
const A = client(a.me), B = client(b.me);
await wait(() => A.got.grid && B.got.grid, 2000, '출발 명단');
const g = A.got.grid, ia = g.me, ib = B.got.grid.me;
assert.ok(g.roster.length === 8 && g.roster.filter((r) => !r.bot).length === 2 && ia !== ib, '빈자리는 AI 차');
assert.deepEqual([g.roster[ia].car, g.roster[ib].car], ['v4', 'modely']);
A.tx({ t: 'ping', c: 5 }); await wait(() => A.got.pong?.c === 5, 1000, '시각 맞추기');
A.tx({ t: 'rdy' }); await new Promise((r) => setTimeout(r, 200)); assert.ok(!A.got.go, '한 명만 준비되면 기다림');
B.tx({ t: 'rdy' }); await wait(() => A.got.go && B.got.go, 1000, '출발 신호');
assert.equal(A.got.go.at, B.got.go.at);

const R = races.get(code), car = (i, x) => [i, 1000, x, 0, 5, 0, 20, 0, 0, 0, 0, 100 + i], bot = g.roster.findIndex((r) => r.bot);
assert.deepEqual([R.owners[ia], R.owners[ib]], [ia, ib]);
for (const c of [A, B]) assert.deepEqual((c.got.own || { o: c.got.grid.own }).o, R.owners, '누가 어느 차를 모는지 모두 같게 앎');
const lead = R.owners[bot], L = lead === ia ? A : B, F = L === A ? B : A, il = lead, io = L === A ? ib : ia;
L.tx({ t: 's', c: [car(il, 11), car(bot, 22), car(io, 99)] });
await wait(() => F.got.s, 1000, '위치 나눠 주기');
assert.deepEqual(F.got.s.c.map((q) => [q[0], q[2]]).sort(), [[il, 11], [bot, 22]].sort(), '남의 차는 못 움직임');
F.tx({ t: 's', c: [[io, NaN]] }); F.tx({ t: 's', c: 'x' }); F.tx({ t: 'fin', i: io, ms: 10 });
await new Promise((r) => setTimeout(r, 100)); assert.equal(R.slots[io].ms, 0, '너무 빠른 완주는 무시');

R.goAt -= 70000; // 70초가 지난 것으로 침
const t0 = Date.now() - R.goAt; F.tx({ t: 'fin', i: io, ms: t0 }); await wait(() => L.got.fin, 1000, '완주 알림');
assert.ok(L.got.fin.i === io && Math.abs(L.got.fin.ms - t0) < 5);
// AI 차를 몰던 사람이 끊기면 남은 사람이 이어서 몰고, 다시 들어오면 제자리로
const gone = L === A ? a.me : b.me; L.ws.close(); await wait(() => R.owners[il] === io && R.owners[bot] === io, 1000, '끊긴 차를 이어받기');
const back = client(gone); await wait(() => back.got.grid, 1000, '다시 들어오기');
assert.ok(back.got.grid.goAt && back.got.grid.me === il && back.got.grid.states[il][2] === 11 && back.got.grid.roster[io].ms > 0);
await wait(() => R.owners[il] === il, 1000, '내 차 되찾기');
back.tx({ t: 'fin', i: il, ms: 5 }); await wait(() => back.got.end, 1000, '모두 들어오면 끝');
assert.equal(back.got.end.order[0], io); assert.ok(R.slots[il].ms > 60000, '기기 시각이 이상하면 서버 시각');
s = srv.must('poll', { code, pid: a.me, since: -1 });
assert.ok(s.status === 'finished' && s.gp.results.length === 8 && !races.has(code));
s = srv.must('lobby', { code, pid: a.me }); assert.ok(s.status === 'lobby' && !s.gp.results && s.players[1].car === 'modely');
console.log('서라벌 온라인: 방·코스·차 고르기, 출발 맞추기, 위치 나누기, 이어받기, 완주·순위 통과');
process.exit(0);
