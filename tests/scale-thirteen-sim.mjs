// 열셋 저울 봇 시뮬레이션: node tests/scale-thirteen-sim.mjs [판 수]
// 확인: 항상 끝나는지 / 첫 선 자리가 너무 유리하지 않은지 / 난이도별 1위 비율이 쉬움 < 보통 < 어려움인지
import { newGame, botStep, runSelfTests } from '../games/scale-thirteen/js/rules.js';

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function runGame(n, diffs, rounds, rng) {
  const g = newGame(n, { rounds });
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 3000) {
    if (g.phase === 'submit') for (let s = 0; s < n; s++) botStep(g, s, diffs[s], rng);
    else botStep(g, g.turn, diffs[g.turn], rng);
  }
  return g;
}

export function simulate(games = 300, log = true) {
  const rng = makeRng(12345);
  const out = { ended: 0, total: 0, seatFirst: {}, diff: {}, avgPenalty: {} };
  // 1) 같은 난이도(보통)끼리: 자리별 1위 비율 (자리 0이 첫 선)
  for (const n of [3, 5, 7]) {
    const first = Array(n).fill(0);
    let pen = 0;
    for (let t = 0; t < games; t++) {
      const g = runGame(n, Array(n).fill('normal'), 7, rng);
      out.total++;
      if (g.phase === 'over') out.ended++;
      const k = g.winners.length;
      g.winners.forEach((s) => (first[s] += 1 / k));
      pen += g.players.reduce((a, p) => a + p.penalty, 0) / n;
    }
    out.seatFirst[n] = first.map((w) => w / games);
    out.avgPenalty[n] = pen / games;
  }
  // 2) 난이도 섞기 (5명: 쉬움·보통·어려움 + 쉬움·보통), 자리는 매판 섞음
  const tally = { easy: [0, 0], normal: [0, 0], hard: [0, 0] };
  for (let t = 0; t < games * 2; t++) {
    const diffs = ['easy', 'normal', 'hard', 'easy', 'normal'];
    for (let i = diffs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [diffs[i], diffs[j]] = [diffs[j], diffs[i]];
    }
    const g = runGame(5, diffs, t % 2 ? 14 : 7, rng);
    out.total++;
    if (g.phase === 'over') out.ended++;
    const k = g.winners.length;
    diffs.forEach((d, s) => {
      tally[d][1]++;
      if (g.winners.includes(s)) tally[d][0] += 1 / k;
    });
  }
  for (const d in tally) out.diff[d] = tally[d][0] / tally[d][1];
  if (log) {
    console.log('끝난 판', out.ended, '/', out.total);
    for (const n in out.seatFirst) console.log(`${n}명 보통끼리 자리별 1위 비율 (0번이 첫 선):`, out.seatFirst[n].map((x) => (x * 100).toFixed(1) + '%').join(' '), `· 평균 벌점 ${out.avgPenalty[n].toFixed(1)}`);
    console.log('난이도별 1위 비율(한 자리당):', Object.entries(out.diff).map(([d, v]) => `${d} ${(v * 100).toFixed(1)}%`).join(' · '));
  }
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('scale-thirteen-sim.mjs')) {
  console.log('규칙', runSelfTests(false).passed);
  simulate(Number(process.argv[2]) || 300);
}
