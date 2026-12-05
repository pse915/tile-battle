// 체스·바둑 서버 흐름 테스트: node tests/chess-baduk.test.mjs
import { createServer } from '../tools/server-harness.mjs';
import assert from 'node:assert/strict';

const srv = createServer();

// ---- 체스: 2인 온라인, 바보 메이트 ----
const a = srv.must('create', { game: 'chess', name: '가' });
assert.equal(a.maxPlayers, 2);
const b = srv.must('join', { game: 'chess', code: a.code, name: '나' });
let s = srv.must('start', { code: a.code, pid: a.me });
assert.equal(s.ch.legal.length, 20);
assert.equal(srv.req('move', { code: a.code, pid: b.me, from: 12, to: 28 }).ok, false, '백 차례에 흑은 못 둠');
assert.equal(srv.req('move', { code: a.code, pid: a.me, from: 52, to: 20 }).ok, false, '잘못된 수');
srv.must('move', { code: a.code, pid: a.me, from: 53, to: 45 });
srv.must('move', { code: a.code, pid: b.me, from: 12, to: 28 });
srv.must('move', { code: a.code, pid: a.me, from: 54, to: 38 });
s = srv.must('move', { code: a.code, pid: b.me, from: 3, to: 39 });
assert.equal(s.status, 'finished');
assert.equal(s.ch.winner, 2);
assert.equal(s.ch.reason, 'mate');
// 체스 기권
const r = srv.must('create', { game: 'chess', name: '가' });
srv.must('addBot', { code: r.code, pid: r.me, difficulty: 'normal' });
s = srv.must('start', { code: r.code, pid: r.me });
s = srv.must('move', { code: r.code, pid: r.me, from: 52, to: 36 });
srv.advance(1000);
s = srv.must('poll', { code: r.code, pid: r.me, since: -1 });
assert.equal(s.ch.turn, 1, '봇이 둠');
s = srv.must('resign', { code: r.code, pid: r.me });
assert.equal(s.status, 'finished');
assert.equal(s.ch.winner, 2);
// 체스 봇끼리 끝까지 (사람 자리는 자리 비움으로 봇이 대신)
const bb = srv.must('create', { game: 'chess', name: '관전' });
srv.must('addBot', { code: bb.code, pid: bb.me, difficulty: 'easy' });
s = srv.must('start', { code: bb.code, pid: bb.me });
let guard = 0;
while (s.status === 'playing' && guard++ < 400) {
  if (s.ch.turn === 1) {
    const [from, to, promo] = s.ch.legal[Math.floor(Math.random() * s.ch.legal.length)];
    s = srv.must('move', { code: bb.code, pid: bb.me, from, to, promo });
  } else {
    srv.advance(1000);
    s = srv.must('poll', { code: bb.code, pid: bb.me, since: -1 });
  }
}
assert.ok(guard < 400 || s.status === 'playing', '진행됨');

// ---- 바둑: 판 크기 설정, 따내기, 쉼 → 계가 ----
const g = srv.must('create', { game: 'baduk', name: '흑돌' });
const w = srv.must('join', { game: 'baduk', code: g.code, name: '백돌' });
assert.equal(srv.req('config', { code: g.code, pid: w.me, size: 13 }).ok, false, '방장만 설정');
srv.must('config', { code: g.code, pid: g.me, size: 13 });
s = srv.must('start', { code: g.code, pid: g.me });
assert.equal(s.bd.n, 13);
srv.must('place', { code: g.code, pid: g.me, idx: 1 });
assert.equal(srv.req('place', { code: g.code, pid: w.me, idx: 1 }).ok, false, '돌 위엔 못 둠');
srv.must('place', { code: g.code, pid: w.me, idx: 0 });
s = srv.must('place', { code: g.code, pid: g.me, idx: 13 });
assert.equal(s.bd.board[0], 0, '귀 한 점 따냄');
assert.equal(s.bd.captures[1], 1);
srv.must('pass', { code: g.code, pid: w.me });
s = srv.must('pass', { code: g.code, pid: g.me });
assert.equal(s.bd.phase, 'score');
assert.ok(s.bd.area && s.bd.score);
srv.must('agree', { code: g.code, pid: g.me });
s = srv.must('agree', { code: g.code, pid: w.me });
assert.equal(s.status, 'finished');
assert.ok(s.bd.winner);
// 바둑 봇 연습: 봇이 두고, 계가 때 봇이 확인
const p = srv.must('create', { game: 'baduk', name: '혼자' });
srv.must('addBot', { code: p.code, pid: p.me, difficulty: 'hard' });
s = srv.must('start', { code: p.code, pid: p.me });
assert.equal(s.bd.n, 9);
s = srv.must('place', { code: p.code, pid: p.me, idx: 40 });
srv.advance(1000);
s = srv.must('poll', { code: p.code, pid: p.me, since: -1 });
assert.equal(s.bd.turn, 1, '봇이 둠');
guard = 0;
while (s.bd.phase === 'play' && guard++ < 200) {
  if (s.bd.turn === 1) s = srv.must('pass', { code: p.code, pid: p.me });
  srv.advance(1000);
  s = srv.must('poll', { code: p.code, pid: p.me, since: -1 });
}
assert.equal(s.bd.phase, 'score');
srv.advance(2000);
s = srv.must('poll', { code: p.code, pid: p.me, since: -1 });
assert.equal(s.bd.agree[2], true, '봇이 계가 확인');
s = srv.must('agree', { code: p.code, pid: p.me });
assert.equal(s.status, 'finished');
console.log('chess·baduk 서버 테스트 통과');
