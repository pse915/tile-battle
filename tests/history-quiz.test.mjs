// 역사왕중왕전-중학교 서버 흐름 테스트: node tools/build-gs.mjs && node tests/history-quiz.test.mjs
import { createServer } from '../tools/server-harness.mjs';
import assert from 'node:assert/strict';

const srv = createServer();
const HQ = srv.ns('HQRules');
const G = 'history-quiz';

const self = HQ.runSelfTests();
assert.equal(self.passed, self.total, '자가 테스트: ' + self.results.filter((r) => !r.pass).map((r) => r.name).join(', '));

// ---------- 방장 설정 ----------
const a = srv.must('create', { game: G, name: '가' });
assert.equal(a.maxPlayers, 30);
let s = srv.must('config', { code: a.code, pid: a.me, count: 5 });
assert.equal(s.hqCount, 5);
s = srv.must('config', { code: a.code, pid: a.me, era: 'late' });
assert.equal(s.hqEra, 'late');
assert.equal(s.hqCount, 5, '다른 설정 유지');
srv.must('config', { code: a.code, pid: a.me, count: 7 });
assert.equal(srv.must('poll', { code: a.code, pid: a.me, since: -1 }).hqCount, 5, '없는 문제 수는 무시');
const b = srv.must('join', { game: G, code: a.code, name: '나' });
assert.throws(() => srv.must('config', { code: a.code, pid: b.me, count: 15 }), /방장/);

// ---------- 온라인: 사람 2 + 봇 3, 끝까지 ----------
for (const d of ['easy', 'normal', 'hard']) srv.must('addBot', { code: a.code, pid: a.me, difficulty: d });
s = srv.must('start', { code: a.code, pid: a.me });
assert.equal(s.status, 'playing');
assert.equal(s.hq.count, 5);
assert.equal(s.hq.phase, 'read');
assert.equal(s.hq.choices, null, '읽기 단계에는 보기 숨김');
assert.throws(() => srv.must('answer', { code: a.code, pid: a.me, choice: 0 }), /아직/);

const raw = () => srv.raw(a.code).hq;
const poll = (pid) => srv.must('poll', { code: a.code, pid, since: -1 });
let leakChecked = false;
const until = (pid, ok, max = 80) => {
  for (let k = 0; k < max; k++) {
    s = poll(pid);
    if (ok(s)) return s;
    srv.advance(500);
  }
  throw new Error('기다려도 안 바뀜: ' + s.hq.phase);
};
for (let q = 0; q < 5; q++) {
  until(a.me, (x) => x.hq.phase === 'answer' && x.hq.i === q);
  assert.equal(s.hq.choices.length, 4);
  const right = HQ.correctOf(raw());
  assert.equal(s.hq.correct, -1);
  assert.equal(s.hq.tally, null);
  assert.equal(s.hq.picks, null);
  const json = JSON.stringify(s);
  assert.ok(!json.includes('"answer":') && !json.includes('"order":') && !json.includes('"plan":') && !json.includes('"answers":'), '정답 순서·봇 계획이 view에 없음');
  srv.advance(300);
  srv.must('answer', { code: a.code, pid: a.me, choice: right });
  assert.throws(() => srv.must('answer', { code: a.code, pid: a.me, choice: (right + 1) % 4 }), /바꿀 수 없/);
  if (!leakChecked) {
    const vb = poll(b.me);
    assert.equal(vb.hq.mine, -1, '남의 답 안 보임');
    assert.ok(vb.hq.answered >= 1, '몇 명 답했는지는 보임');
    leakChecked = true;
  }
  srv.advance(1000);
  srv.must('answer', { code: a.code, pid: b.me, choice: (right + 1) % 4 });
  until(a.me, (x) => x.hq.phase === 'reveal');
  assert.equal(s.hq.correct, right);
  assert.ok(s.hq.explain.length > 3);
  assert.equal(s.hq.tally.reduce((x, y) => x + y, 0), 5, '다섯 명 답 집계');
  until(a.me, (x) => x.hq.phase !== 'reveal');
  until(a.me, (x) => x.hq.phase !== 'rank');
}
assert.equal(s.status, 'finished', '5문제 뒤 끝');
assert.equal(s.hq.phase, 'over');
assert.equal(s.hq.review.length, 5, '다시 보기');
assert.ok(s.hq.review.every((r) => r.mine === r.correct), '가는 모두 맞힘');
assert.equal(s.hq.scores[0] >= 5 * 500 + 100 * 3, true, '정답 + 연속 보너스');
assert.equal(s.hq.scores[1], 0, '나는 모두 틀림');
assert.equal(s.hq.rank[0], 0, '가가 1등');
assert.ok(s.players[0].score > 0);

// ---------- 자리 비운 사람: 답하지 않아도 시간이 되면 넘어감 ----------
const w = srv.must('create', { game: G, name: '비움' });
const w2 = srv.must('join', { game: G, code: w.code, name: '있음' });
srv.must('config', { code: w.code, pid: w.me, count: 5 });
s = srv.must('start', { code: w.code, pid: w.me });
srv.ctx.CacheService.getScriptCache().remove('seen_' + w.code + '_' + w.me);
srv.advance(3100);
srv.must('poll', { code: w2.code || w.code, pid: w2.me, since: -1 });
srv.must('answer', { code: w.code, pid: w2.me, choice: 0 });
srv.advance(20000 + 1600);
s = srv.must('poll', { code: w.code, pid: w2.me, since: -1 });
assert.equal(s.hq.phase, 'reveal', '자리 비운 사람이 답 안 해도 공개');
assert.equal(s.hq.gained[0], 0, '자리 비운 사람 0점');

// ---------- 📺 테이블 화면(구경)도 시간을 넘김 ----------
srv.advance(5100);
s = srv.must('watch', { code: w.code, since: -1 });
assert.equal(s.hq.phase, 'rank');
assert.equal(s.hq.mine, -1);

// ---------- 혼자 풀기 ----------
const so = srv.must('create', { game: G, name: '혼자' });
srv.must('config', { code: so.code, pid: so.me, solo: true, count: 5 });
s = srv.must('start', { code: so.code, pid: so.me });
assert.equal(s.hq.solo, true);
srv.advance(3100);
srv.must('poll', { code: so.code, pid: so.me, since: -1 });
srv.must('answer', { code: so.code, pid: so.me, choice: 1 });
srv.advance(60000);
s = srv.must('poll', { code: so.code, pid: so.me, since: -1 });
assert.equal(s.hq.phase, 'reveal', '혼자 풀기는 해설에서 기다림');
s = srv.must('next', { code: so.code, pid: so.me });
assert.equal(s.hq.phase, 'read');
assert.equal(s.hq.i, 1);

console.log('history-quiz 서버 테스트 통과');
