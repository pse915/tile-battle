// 번개 광장 밸런스 시뮬: 모드별로 무작위 3대3 봇 대전 → 캐릭터별 승률·판 길이
// 사용: node tests/spark-sim.mjs [판수/모드=60] [난이도=hard]
import * as R from '../games/spark-arena/js/rules.js';
import { CHARACTERS } from '../games/spark-arena/js/data/characters.js';
import { MAPS } from '../games/spark-arena/js/data/maps.js';
const N = +process.argv[2] || 60, D = process.argv[3] || 'hard';
const ids = CHARACTERS.map((c) => c.id);
const stat = Object.fromEntries(ids.map((id) => [id, { w: 0, g: 0 }]));
let x = +process.argv[4] || 7; const rnd = () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32);
const modes = {};
for (const map of MAPS) modes[map.mode] = (modes[map.mode] || []).concat(map.id);
const lens = {};
for (const [mode, maps] of Object.entries(modes)) {
  const L = [];
  for (let g = 0; g < N; g++) {
    const pick = [...ids]; for (let i = pick.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pick[i], pick[j]] = [pick[j], pick[i]]; } pick.length = 6;
    const s = R.createMatch({ seed: 1000 + g, mapId: maps[g % maps.length], players: pick.map((ch, i) => ({ name: 'b' + i, ch, team: i % 2, bot: true, difficulty: D })) });
    let n = 0; while (!s.over && n < 30 * 300) { R.step(s, 1 / 30); n++; }
    L.push(s.t);
    pick.forEach((ch, i) => { stat[ch].g++; if (s.winner === i % 2) stat[ch].w++; else if (s.winner < 0) stat[ch].w += 0.5; });
  }
  L.sort((a, b) => a - b);
  lens[mode] = `중앙 ${Math.round(L[L.length >> 1])}초 (최소 ${Math.round(L[0])}, 최대 ${Math.round(L.at(-1))})`;
}
console.log('판 길이:'); for (const m in lens) console.log(' ', m, lens[m]);
const rows = ids.map((id) => [id, (100 * stat[id].w) / stat[id].g]).sort((a, b) => b[1] - a[1]);
for (const [id, r] of rows) console.log((r > 55 || r < 45 ? '!! ' : '   ') + CHARACTERS.find((c) => c.id === id).name.padEnd(10), r.toFixed(1) + '%', '(' + stat[id].g + '판)');
console.log('범위 밖:', rows.filter(([, r]) => r > 55 || r < 45).length);
