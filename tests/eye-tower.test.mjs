// 눈썰미 탑 규칙 테스트: node tests/eye-tower.test.mjs
import assert from 'node:assert/strict';
import { runSelfTests, makeDeck, common, newGame, tap, answerFor, SYMBOLS } from '../games/eye-tower/js/rules.js';

const r = runSelfTests(300);
assert.equal(r.passed, r.total, `자가 테스트 ${r.passed}/${r.total}`);
assert.equal(new Set(SYMBOLS).size, SYMBOLS.length, '그림 중복 없음');
assert.ok(SYMBOLS.length >= 57);
const d = makeDeck(7);
assert.equal(d.length, 57);
for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) assert.equal(common(d[i], d[j]).length, 1);
// 탑: 4명이면 56장을 14장씩
const g = newGame({ mode: 'tower', n: 4, size: 8, seed: 3 });
assert.deepEqual(g.piles.map((p) => p.length), [14, 14, 14, 14]);
assert.equal(g.center.length, 1);
const a = answerFor(g, 2);
assert.ok(tap(g, 2, a).ok);
assert.equal(g.piles[2].length, 13);
assert.equal(g.center.length, 2);
console.log('eye-tower ok', r);
