// 번개 광장: 봇 3대3이 끝까지 가서 승패가 나는지 + 같은 seed면 같은 결과(서버·클라 동기화의 바탕)
import * as R from '../games/spark-arena/js/rules.js';
import { CHARACTERS } from '../games/spark-arena/js/data/characters.js';

function play(seed, difficulty) {
  const ids = CHARACTERS.map((c) => c.id);
  const s = R.createMatch({
    seed,
    players: Array.from({ length: 6 }, (_, i) => ({ name: 'b' + i, ch: ids[(seed + i) % ids.length], team: i % 2, bot: true, difficulty })),
  });
  let n = 0;
  while (!s.over && n < 30 * 600) {
    R.step(s, 1 / 30);
    n++;
  }
  return { over: s.over, winner: s.winner, t: Math.round(s.t), kills: s.players.map((p) => p.kills).join(',') };
}

let games = 0;
const wins = [0, 0];
for (const d of ['easy', 'normal', 'hard'])
  for (let seed = 1; seed <= 6; seed++) {
    const a = play(seed, d);
    if (!a.over) throw new Error(`${d} seed ${seed}: 10분 안에 안 끝남`);
    const b = play(seed, d);
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${d} seed ${seed}: 같은 seed인데 결과가 다름`);
    wins[a.winner]++;
    games++;
  }
console.log(`봇 3대3 ${games}판 모두 끝남·재현됨 (파랑 ${wins[0]} : 빨강 ${wins[1]})`);
