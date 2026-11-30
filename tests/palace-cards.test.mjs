// 궁궐 카드 게임 서버 흐름 + 숨김 정보 + 봇 시뮬레이션 테스트: node tests/palace-cards.test.mjs
import { createServer } from '../tools/server-harness.mjs';
import { simulate } from './palace-cards-sim.mjs';
import assert from 'node:assert/strict';

const srv = createServer();
const G = 'palace-cards';

// 사람 2 + 봇 2
const a = srv.must('create', { game: G, name: '가' });
assert.equal(a.maxPlayers, 6);
const b = srv.must('join', { game: G, code: a.code, name: '나' });
srv.must('addBot', { code: a.code, pid: a.me, difficulty: 'hard' });
assert.equal(srv.req('start', { code: a.code, pid: a.me }).ok, false, '3명은 못 시작');
srv.must('addBot', { code: a.code, pid: a.me, difficulty: 'easy' });
const s = srv.must('start', { code: a.code, pid: a.me });
assert.equal(s.status, 'playing');
const v = s.pc;
assert.equal(v.round, 1);
assert.equal(v.counts.reduce((x, y) => x + y, 0), 80);
assert.equal(v.hand.length, v.counts[s.mySeat]);
assert.ok(!('hands' in v), '남의 손패는 안 내려옴');
const raw = srv.raw(a.code).pc;
const bv = srv.must('poll', { code: a.code, pid: b.me, since: -1 }).pc;
assert.deepEqual(bv.hand, raw.hands[1], '내 손패는 내 것만');
assert.ok(!JSON.stringify(bv).includes(JSON.stringify(raw.hands[0])) || raw.hands[0].length < 3, '남의 손패가 새면 안 됨');

// 차례가 아닌 사람은 못 냄
const turn = raw.turn;
const notTurn = turn === 0 ? 1 : 0;
const pids = [a.me, b.me];
if (notTurn < 2) assert.equal(srv.req('play', { code: a.code, pid: pids[notTurn], cards: [raw.hands[notTurn][0]] }).ok, false, '차례 아니면 안 됨');

// 시간을 흘려 봇·자리 비움 대신 두기로 진행 — 사람 차례면 직접 둠
let st = srv.must('poll', { code: a.code, pid: a.me, since: -1 });
let swapChecked = false;
for (let i = 0; i < 3000 && st.status !== 'finished'; i++) {
  const r = srv.raw(a.code).pc;
  const who = r.phase === 'play' || r.phase === 'swap' || r.phase === 'revolt' ? r.turn : -1;
  if (r.phase === 'swap' && !swapChecked) {
    // 바꾼 카드는 주고받은 두 사람만 봄
    const others = [0, 1, 2, 3].filter((x) => x !== r.swap.from && x !== r.swap.to);
    for (const o of others.filter((x) => x < 2)) assert.equal(srv.must('poll', { code: a.code, pid: pids[o], since: -1 }).pc.swap.give, null);
    for (const o of [r.swap.from, r.swap.to].filter((x) => x < 2)) assert.equal(srv.must('poll', { code: a.code, pid: pids[o], since: -1 }).pc.swap.give.length, r.swap.count);
    swapChecked = true;
  }
  if (who === 0 || who === 1) {
    const pid = pids[who];
    if (r.phase === 'revolt') srv.must('revolt', { code: a.code, pid, yes: false });
    else if (r.phase === 'swap') srv.must('swapBack', { code: a.code, pid, cards: r.hands[who].slice(-r.swap.count) });
    else if (r.top) srv.must('pass', { code: a.code, pid });
    else srv.must('play', { code: a.code, pid, cards: [r.hands[who][r.hands[who].length - 1]] });
  } else srv.advance(4000);
  st = srv.must('poll', { code: a.code, pid: a.me, since: -1 });
}
assert.equal(st.status, 'finished', '끝까지 감');
assert.ok(swapChecked, '카드 바꾸기가 있었음');
assert.equal(st.pc.round, 4);
assert.equal(st.pc.winners.length, 1);
assert.match(srv.raw(a.code).resultText, /^승리: /);
assert.ok(JSON.stringify(srv.raw(a.code)).length < 90000, '방 저장 크기 100KB 아래');

// 봇끼리 여러 게임: 항상 끝나고, 자리 유불리가 크지 않고, 난이도 순서대로, 바꾸기가 너무 세지 않음
const sim = simulate(150, false);
assert.equal(sim.ended, sim.total, '모든 게임이 끝남');
for (const n in sim.seatWins) for (const w of sim.seatWins[n]) assert.ok(Math.abs(w - 1 / n) < 0.11, `${n}명 자리 우승률 ${w}`);
assert.ok(sim.keepKing < 0.55, '영의정이 너무 자주 그대로: ' + sim.keepKing);
assert.ok(sim.diff.easy < sim.diff.normal && sim.diff.normal < sim.diff.hard, '난이도 순서: ' + JSON.stringify(sim.diff));

console.log('✅ palace-cards.test.mjs: 궁궐 카드 게임 서버·숨김 정보·시뮬레이션 테스트 통과');
