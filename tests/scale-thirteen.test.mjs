// 열셋 저울 서버 흐름 + 봇 시뮬레이션 테스트: node tests/scale-thirteen.test.mjs
import { createServer } from '../tools/server-harness.mjs';
import { simulate } from './scale-thirteen-sim.mjs';
import assert from 'node:assert/strict';

const srv = createServer();
const G = 'scale-thirteen';

// 사람 2 + 봇 1, 14라운드
const a = srv.must('create', { game: G, name: '가' });
assert.equal(a.maxPlayers, 7);
const b = srv.must('join', { game: G, code: a.code, name: '나' });
srv.must('addBot', { code: a.code, pid: a.me, difficulty: 'hard' });
srv.must('config', { code: a.code, pid: a.me, rounds: 14 });
const s = srv.must('start', { code: a.code, pid: a.me });
assert.equal(s.status, 'playing');
assert.equal(s.st.round, 1);
assert.equal(s.st.rounds, 14);
assert.equal(s.st.lead, 0, '첫 선은 방장(사용자)');
assert.equal(s.st.players[0].cards.length, 7);

// 내가 내면 남에게는 '냈음'만 보이고 카드·칩 변화는 안 보임
const t = srv.must('submit', { code: a.code, pid: a.me, card: 6, chip: 'R' });
assert.equal(t.st.players[0].sub.card, 6);
const seenByB = srv.must('poll', { code: a.code, pid: b.me, since: -1 });
assert.equal(seenByB.st.players[0].submitted, true);
assert.equal(seenByB.st.players[0].sub, null);
assert.equal(seenByB.st.players[0].cards.length, 7, '낸 카드가 빠진 게 보이면 안 됨');
assert.equal(seenByB.st.players[0].chips.R, 2, '낸 칩이 빠진 게 보이면 안 됨');
assert.ok(!JSON.stringify(seenByB.st).includes('"subs"'));
assert.equal(srv.req('submit', { code: a.code, pid: a.me, card: 5, chip: 'G' }).ok, false, '한 라운드 두 번 안 됨');
assert.equal(srv.req('submit', { code: a.code, pid: b.me, card: 7, chip: 'G' }).ok, false, '없는 카드 안 됨');

// 나도 내고, 봇은 시간이 지나면 냄 → 공개, 배치 단계
srv.must('submit', { code: a.code, pid: b.me, card: 0, chip: 'W' });
srv.advance(3000);
let st = srv.must('poll', { code: a.code, pid: a.me, since: -1 });
assert.ok(st.events.some((e) => e.type === 'chips') && st.events.some((e) => e.type === 'numbers'), '칩 먼저, 숫자 공개');
assert.equal(st.st.phase, 'place');
assert.equal(st.st.queue[0], 1, '레인보우 낸 사람이 가장 먼저');
assert.equal(srv.req('place', { code: a.code, pid: b.me }).ok, false, '레인보우는 색을 골라야 함');
srv.must('place', { code: a.code, pid: b.me, color: 'B' });

// 나머지는 시간을 흘려 봇·자리 비움 대신 두기로 끝까지 (내 차례면 직접)
const pids = [a.me, b.me];
for (let i = 0; i < 3000 && st.status !== 'finished'; i++) {
  const r = srv.raw(a.code).st;
  if (r.phase === 'submit' && r.subs[0] == null) srv.must('submit', { code: a.code, pid: a.me, card: r.players[0].cards[0], chip: Object.keys(r.players[0].chips).find((k) => r.players[0].chips[k] > 0) });
  else if (r.phase === 'submit' && r.subs[1] == null) srv.must('submit', { code: a.code, pid: b.me, card: r.players[1].cards[0], chip: Object.keys(r.players[1].chips).find((k) => r.players[1].chips[k] > 0) });
  else if (r.phase === 'place' && r.turn < 2) srv.must('place', { code: a.code, pid: pids[r.turn], color: 'R' });
  else srv.advance(4000);
  st = srv.must('poll', { code: a.code, pid: a.me, since: -1 });
}
assert.equal(st.status, 'finished', '끝까지 감');
assert.equal(srv.raw(a.code).st.history.length, 14);
assert.ok(st.st.ranks && st.st.stars && st.st.out);
assert.match(srv.raw(a.code).resultText, /^1위: /);
assert.ok(JSON.stringify(srv.raw(a.code)).length < 90000, '방 저장 크기 100KB 아래');

// 봇끼리 여러 판: 항상 끝나고, 첫 선 자리가 너무 유리하지 않고, 난이도 순서대로
const sim = simulate(120, false);
assert.equal(sim.ended, sim.total, '모든 판이 끝남');
for (const n in sim.seatFirst) for (const w of sim.seatFirst[n]) assert.ok(Math.abs(w - 1 / n) < 0.13, `${n}명 자리 1위 비율 ${w}`);
assert.ok(sim.diff.easy < sim.diff.normal && sim.diff.normal < sim.diff.hard, '난이도 순서: ' + JSON.stringify(sim.diff));

console.log('✅ scale-thirteen.test.mjs: 열셋 저울 서버·시뮬레이션 테스트 통과');
