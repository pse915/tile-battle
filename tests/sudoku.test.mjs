// 스도쿠 규칙 테스트: node tests/sudoku.test.mjs
import assert from 'node:assert/strict';
import { runSelfTests, generate, hintFor, explain, dailyNo, conflicts, LEVELS, MAX_NO } from '../games/sudoku/js/rules.js';

const r = runSelfTests(12);
assert.equal(r.passed, r.total, `자가 테스트 ${r.passed}/${r.total}: ${r.results.filter((x) => !x.pass).map((x) => x.name)}`);

// 같은 단계·번호는 같은 문제, 하나라도 다르면 다른 문제
assert.deepEqual(generate('hard', 77), generate('hard', 77));
assert.notDeepEqual(generate('hard', 77).given, generate('hard', 78).given);
assert.notDeepEqual(generate('normal', 77).answer, generate('easy', 77).answer);
// 번호로 친구와 겨루므로, 코드를 고쳐도 이미 나간 문제가 바뀌면 안 됨
assert.equal(generate('sprout', 1).given.join(''), '0300040140200010');
assert.equal(generate('master', 1).given.join(''), '090600058500017000002350010000120000000008040320000009004000007270401800860000000');

// 틀린 숫자가 있으면 힌트가 그것부터 짚음
const p = generate('easy', 5);
const v = p.given.slice();
const i = v.indexOf(0);
v[i] = (p.answer[i] % 9) + 1;
assert.deepEqual(hintFor(p, v), { kind: 'wrong', cells: [i] });

// 힌트만 따라가도 끝나고, 설명에 빈 자리가 없음
const kinds = new Set();
for (const lv of LEVELS)
  for (let no = 1; no <= 25; no++) {
    const q = generate(lv.id, no);
    const b = q.given.slice();
    const known = {};
    for (let st; (st = hintFor(q, b, known)); ) {
      kinds.add(st.kind);
      assert.ok(!/undefined|NaN|null/.test(explain(q.n, st)), explain(q.n, st));
      if (st.place) b[st.place[0]] = st.place[1];
      else for (const [c, m] of st.elim) known[c] = (known[c] || 0) | m;
    }
    assert.ok(b.every(Boolean) && !conflicts(q.n, b).size);
  }
assert.ok(kinds.size >= 6, [...kinds].join());

// 오늘의 문제: 날짜가 같으면 같고, 1년 내내 범위 안
assert.equal(dailyNo(new Date(2026, 0, 5, 1)), dailyNo(new Date(2026, 0, 5, 23)));
const days = new Set();
for (let d = 0; d < 365; d++) {
  const no = dailyNo(new Date(2026, 0, 1 + d));
  assert.ok(no >= 1 && no <= MAX_NO);
  days.add(no);
}
assert.ok(days.size > 340, `날마다 다른 문제 (${days.size})`);
console.log('스도쿠: 자가 테스트·문제 번호·힌트·오늘의 문제 통과');
