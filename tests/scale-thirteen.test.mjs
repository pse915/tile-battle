// 열셋 저울 서버 흐름 + 봇 시뮬레이션 테스트: node tests/scale-thirteen.test.mjs
import { createServer } from '../tools/server-harness.mjs';
import { simulate } from './scale-thirteen-sim.mjs';
import assert from 'node:assert/strict';

const srv = createServer();
const G = 'scale-thirteen';

// 사람 2 + 봇 1
const a = srv.must('create', { game: G, name: '가' });
assert.equal(a.maxPlayers, 5);
const b = srv.must('join', { game: G, code: a.code, name: '나' });
srv.must('addBot', { code: a.code, pid: a.me, difficulty: 'hard' });
const s = srv.must('start', { code: a.code, pid: a.me });
assert.equal(s.status, 'playing');
assert.equal(s.st.round, 1);
assert.ok(s.st.weight >= 1 && s.st.weight <= 13);
assert.ok(!('weights' in s.st), '앞으로 나올 무게는 안 보임');
assert.equal(s.st.players[0].hand.length, 13);

// 내가 내면 남에게는 '냈음'만 보이고 카드와 손패 변화는 안 보임
const t = srv.must('play', { code: a.code, pid: a.me, card: 13 });
assert.equal(t.st.myPlay, 13);
assert.equal(t.st.players[0].hand.length, 12);
const seenByB = srv.must('poll', { code: a.code, pid: b.me, since: -1 });
assert.equal(seenByB.st.players[0].played, true);
assert.equal(seenByB.st.myPlay, null);
assert.equal(seenByB.st.players[0].hand.length, 13, '낸 카드가 손패에서 빠진 게 보이면 안 됨');
assert.ok(!JSON.stringify(seenByB.st).includes('"plays"'));
assert.equal(srv.req('play', { code: a.code, pid: a.me, card: 12 }).ok, false, '한 라운드 두 번 안 됨');
assert.equal(srv.req('play', { code: a.code, pid: b.me, card: 14 }).ok, false, '없는 카드 안 됨');

// 나도 내고, 봇은 시간이 지나면 냄 → 공개
srv.must('play', { code: a.code, pid: b.me, card: 1 });
srv.advance(3000);
let st = srv.must('poll', { code: a.code, pid: a.me, since: -1 });
assert.equal(st.st.round, 2, '모두 내면 다음 라운드');
assert.equal(st.st.history.length, 1);
const h = st.st.history[0];
assert.equal(h.plays[0], 13);
assert.ok(st.events.some((e) => e.type === 'reveal' && e.round === 1));

// 나머지는 시간을 흘려 봇·자리 비움 대신 두기로 끝까지
for (let i = 0; i < 400 && st.status !== 'finished'; i++) {
  srv.advance(50000);
  st = srv.must('poll', { code: a.code, pid: a.me, since: -1 });
  if (st.st && st.st.myPlay == null && st.st.phase === 'play') st = srv.must('play', { code: a.code, pid: a.me, card: st.st.players[0].hand[0] });
}
assert.equal(st.status, 'finished', '끝까지 감');
assert.equal(st.st.history.length, 13);
assert.ok(st.st.winners.length >= 1);
assert.match(srv.raw(a.code).resultText, /^승리: /);
assert.ok(JSON.stringify(srv.raw(a.code)).length < 90000, '방 저장 크기 100KB 아래');

// 봇끼리 여러 판: 항상 끝나고, 자리 유불리가 없고, 난이도 순서대로
const sim = simulate(150, false);
assert.equal(sim.ended, sim.total, '모든 판이 끝남');
for (const n in sim.seatWins) for (const w of sim.seatWins[n]) assert.ok(Math.abs(w - 1 / n) < 0.12, `${n}인 자리 승률 ${w}`);
assert.ok(sim.diff.easy < sim.diff.normal && sim.diff.normal < sim.diff.hard, '난이도 순서: ' + JSON.stringify(sim.diff));

console.log('✅ scale-thirteen.test.mjs: 열셋 저울 서버·시뮬레이션 테스트 통과');
