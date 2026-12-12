// 프리셀 규칙 테스트: node tests/freecell.test.mjs
import assert from 'node:assert/strict';
import { runSelfTests, deal, solve, replay, clone, cardName, dailyNo, playable, UNSOLVABLE, MAX_DEAL } from '../games/freecell/js/rules.js';

const r = runSelfTests(30);
assert.equal(r.passed, r.total, `자가 테스트 ${r.passed}/${r.total}: ${r.results.filter((x) => !x.pass).map((x) => x.name)}`);

// 같은 번호는 같은 판, 다른 번호는 다른 판
assert.deepEqual(deal(617), deal(617));
assert.notDeepEqual(deal(617), deal(618));
// 널리 알려진 617번 판의 첫 줄
assert.equal(deal(617).cols.map((c) => cardName(c[0])).join(' '), '♦7 ♦A ♣5 ♠3 ♠5 ♣8 ♦2 ♥A');

// 풀이 중간에서 시작해도 끝까지 이어짐 (힌트를 도중에 누르는 경우)
const g = deal(24);
const first = solve(g);
assert.ok(replay(clone(g), first.moves));

// 오늘의 판: 날짜가 같으면 같고, 1년 내내 범위 안의 풀 수 있는 번호
assert.equal(dailyNo(new Date(2026, 0, 5, 1)), dailyNo(new Date(2026, 0, 5, 23)));
const days = new Set();
for (let i = 0; i < 365; i++) {
  const no = dailyNo(new Date(2026, 0, 1 + i));
  assert.ok(no >= 1 && no <= MAX_DEAL && !UNSOLVABLE.includes(no));
  days.add(no);
}
assert.ok(days.size > 360, '날마다 다른 판');
assert.equal(playable(11982), 11983);
console.log('프리셀: 자가 테스트·판 번호·풀이·오늘의 판 통과');
