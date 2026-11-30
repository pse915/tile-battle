// 궁궐 카드 게임 봇 시뮬레이션: node tests/palace-cards-sim.mjs [판 수]
// 확인: 항상 끝나는지 / 자리 번호 유불리 / 카드 바꾸기가 너무 센지(영의정이 계속 영의정?) / 난이도 순서 / 한 판 길이
import { newGame, botStep, actorOf, runSelfTests } from '../games/palace-cards/js/rules.js';

function runGame(n, diffs, seed) {
  const g = newGame(n, { seed });
  const rounds = []; // 판마다 등수 순서
  let guard = 0;
  let last = g.round;
  let moves0 = 0;
  const lens = [];
  while (g.phase !== 'over' && guard++ < 5000) {
    const s = actorOf(g);
    const evs = botStep(g, s, diffs[s]);
    const end = evs.find((e) => e.type === 'roundEnd');
    if (end) {
      rounds.push(end.order);
      lens.push(g.moves - moves0);
      moves0 = g.moves;
    }
    last = g.round;
  }
  return { g, rounds, lens, ended: g.phase === 'over', last };
}

export function simulate(games = 300, log = true) {
  const out = { ended: 0, total: 0, seatWins: {}, keepKing: 0, keepTotal: 0, slaveRise: 0, diff: {}, movesPerRound: 0 };
  let mv = 0;
  let mvN = 0;
  let seed = 1;
  // 1) 보통끼리: 자리별 승률, 영의정 유지율
  for (let n = 4; n <= 6; n++) {
    const wins = Array(n).fill(0);
    for (let t = 0; t < games; t++) {
      const r = runGame(n, Array(n).fill('normal'), seed++);
      out.total++;
      if (r.ended) out.ended++;
      wins[r.g.winners[0]]++;
      r.lens.forEach((l) => ((mv += l), mvN++));
      for (let k = 1; k < r.rounds.length; k++) {
        out.keepTotal++;
        if (r.rounds[k][0] === r.rounds[k - 1][0]) out.keepKing++;
        if (r.rounds[k].indexOf(r.rounds[k - 1][n - 1]) < n / 2) out.slaveRise++;
      }
    }
    out.seatWins[n] = wins.map((w) => w / games);
  }
  out.keepKing /= out.keepTotal;
  out.slaveRise /= out.keepTotal;
  out.movesPerRound = mv / mvN;
  // 2) 난이도 섞기: 자리는 매판 섞음
  const tally = { easy: [0, 0], normal: [0, 0], hard: [0, 0] };
  for (const n of [4, 5, 6]) {
    for (let t = 0; t < games; t++) {
      const diffs = ['easy', 'normal', 'hard', 'easy', 'normal', 'hard'].slice(0, n);
      for (let i = diffs.length - 1; i > 0; i--) {
        const j = (seed * 7 + i * 13) % (i + 1);
        [diffs[i], diffs[j]] = [diffs[j], diffs[i]];
      }
      const r = runGame(n, diffs, seed++);
      out.total++;
      if (r.ended) out.ended++;
      diffs.forEach((d, s) => {
        tally[d][1]++;
        if (r.g.winners[0] === s) tally[d][0]++;
      });
    }
  }
  for (const d in tally) out.diff[d] = tally[d][0] / tally[d][1];
  if (log) {
    console.log('끝난 게임', out.ended, '/', out.total);
    for (const n in out.seatWins) console.log(`${n}명 보통끼리 자리별 우승률:`, out.seatWins[n].map((x) => (x * 100).toFixed(1) + '%').join(' '));
    console.log(`영의정이 다음 판에도 영의정: ${(out.keepKing * 100).toFixed(1)}% · 머슴이 다음 판 위쪽 절반: ${(out.slaveRise * 100).toFixed(1)}%`);
    console.log(`한 판 평균 수: ${out.movesPerRound.toFixed(1)}`);
    console.log('난이도별 우승률(한 자리당):', Object.entries(out.diff).map(([d, v]) => `${d} ${(v * 100).toFixed(1)}%`).join(' · '));
  }
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('palace-cards-sim.mjs')) {
  console.log('규칙', runSelfTests(false).passed);
  simulate(Number(process.argv[2]) || 300);
}
