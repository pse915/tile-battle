// 열셋 저울 봇 시뮬레이션: node tests/scale-thirteen-sim.mjs [판 수]
// 확인: 항상 끝나는지 / 자리 번호(먼저 내는 자리)가 유리하지 않은지 / 난이도별 승률이 쉬움 < 보통 < 어려움인지
import { newGame, botStep, runSelfTests } from '../games/scale-thirteen/js/rules.js';

export function simulate(games = 600, log = true) {
  const out = { games, ended: 0, seatWins: {}, diff: {} };
  // 1) 같은 난이도(보통)끼리: 자리별 승률 (2~5인)
  for (let n = 2; n <= 5; n++) {
    const wins = Array(n).fill(0);
    for (let t = 0; t < games; t++) {
      const g = newGame(n);
      let guard = 0;
      while (g.phase === 'play' && guard++ < 50) for (let s = 0; s < n; s++) botStep(g, s, 'normal'); // 0번이 항상 먼저 냄
      if (g.phase === 'over') out.ended++;
      g.winners.forEach((s) => (wins[s] += 1 / g.winners.length));
    }
    out.seatWins[n] = wins.map((w) => w / games);
  }
  // 2) 난이도 섞기: 쉬움·보통·어려움 한 명씩 (+ 4·5인은 쉬움 추가), 자리는 매판 섞음
  const tally = { easy: [0, 0], normal: [0, 0], hard: [0, 0] };
  for (const n of [3, 4, 5]) {
    for (let t = 0; t < games; t++) {
      const diffs = ['easy', 'normal', 'hard', 'easy', 'normal'].slice(0, n).sort(() => Math.random() - 0.5);
      const g = newGame(n);
      while (g.phase === 'play') for (let s = 0; s < n; s++) botStep(g, s, diffs[s]);
      out.ended++;
      diffs.forEach((d, s) => {
        tally[d][1]++;
        if (g.winners.includes(s)) tally[d][0] += 1 / g.winners.length;
      });
    }
  }
  for (const d in tally) out.diff[d] = tally[d][0] / tally[d][1];
  out.total = games * 7;
  if (log) {
    console.log('끝난 판', out.ended, '/', out.total);
    for (const n in out.seatWins) console.log(`${n}인 보통끼리 자리별 승률:`, out.seatWins[n].map((x) => (x * 100).toFixed(1) + '%').join(' '));
    console.log('난이도별 승률(한 자리당):', Object.entries(out.diff).map(([d, v]) => `${d} ${(v * 100).toFixed(1)}%`).join(' · '));
  }
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('scale-thirteen-sim.mjs')) {
  console.log('규칙', runSelfTests(false).passed);
  simulate(Number(process.argv[2]) || 600);
}
