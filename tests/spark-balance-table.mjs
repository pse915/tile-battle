// BALANCE.md 표 만들기: node tests/spark-balance-table.mjs > 표.md
import { CHARACTERS, ROLES } from '../games/spark-arena/js/data/characters.js';
const GAP = 0.32; // 탄 3발은 0.32초 간격으로 바로 쏨, 그 뒤는 재장전마다 1발
const TARGET = 3600; // 기준 상대 체력 (보통 체력 캐릭터)
const ttk = (hit, reload) => { const n = Math.ceil(TARGET / hit); return { n, t: n <= 3 ? (n - 1) * GAP : 2 * GAP + (n - 3) * reload }; };
export const BRAWL = [
  // 역할, 이름, 체력, 한 발 피해, 탄 수, 사거리(칸), 재장전(초), 속도(칸/초) — 레벨 1
  ['tank', '불', 5000, 440, 5, 5.33, 1.5, 2.67], ['tank', '프랭크', 6800, 1160, 1, 6, 0.8, 2.67], ['tank', '엘 프리모', 6500, 380, 4, 3, 0.8, 2.67],
  ['assault', '쉘리', 3900, 300, 5, 7.67, 1.5, 2.67], ['assault', '콜트', 3100, 360, 6, 9, 1.4, 2.5],
  ['sniper', '파이퍼', 2500, 1700, 1, 10, 2.3, 2.5], ['sniper', '브록', 3000, 1160, 1, 9, 2.1, 2.5], ['sniper', '벨', 2800, 1140, 1, 10, 1.4, 2.5],
  ['thrower', '다이너마이크', 3000, 800, 2, 7.33, 1.5, 2.67], ['thrower', '발리', 2700, 800, 2, 7.33, 2.0, 2.5], ['thrower', '틱', 2400, 680, 3, 8.67, 2.4, 2.5],
  ['support', '포코', 4000, 760, 1, 7, 1.5, 2.5], ['support', '팸', 5000, 300, 9, 8.67, 1.3, 2.5], ['support', '바이런', 2600, 380, 3, 10, 1.45, 2.5],
  ['assassin', '모티스', 4000, 1000, 1, 2.67, 2.4, 2.85], ['assassin', '에드거', 3700, 540, 2, 2, 0.7, 2.85], ['assassin', '레온', 3600, 480, 4, 9.67, 1.9, 2.85],
];
const row = (role, name, hp, hit, cnt, range, reload, speed, label = range) => {
  const k = ttk(hit * cnt, reload);
  return `| ${name} | ${ROLES[role].name} | ${hp} | ${hit}×${cnt} | ${label} | ${reload} | ${speed} | ${Math.round((hit * cnt) / reload)} | ${k.n}발 · ${k.t.toFixed(1)}초 | ${((hp * range) / 1000).toFixed(1)} |`;
};
const head = '| 캐릭터 | 역할 | 체력 | 한 발 피해 | 사거리 | 재장전 | 속도 | 초당 피해 | 3600 쓰러뜨리기 | 사거리×체력 |';
const line = '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';
const avg = (a) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
console.log('### 브롤스타즈 (참고, 레벨 1)\n\n' + head + '\n' + line);
for (const r of Object.keys(ROLES)) for (const b of BRAWL.filter((x) => x[0] === r)) console.log(row(...b));
console.log('\n### 번개 광장\n\n' + head + '\n' + line);
for (const r of Object.keys(ROLES))
  for (const c of CHARACTERS.filter((x) => x.role === r)) {
    const a = c.attack;
    console.log(row(r, c.emoji + ' ' + c.name, c.hp, a.dmg, a.count || 1, a.range + (a.lunge || 0), a.reload, c.speed, a.lunge ? `${a.range}(+돌진 ${a.lunge})` : a.range));
  }
console.log('\n### 역할 평균 비교 (브롤스타즈 → 번개 광장)\n\n| 역할 | 체력 | 초당 피해 | 사거리 | 속도 |\n| --- | --- | --- | --- | --- |');
for (const r of Object.keys(ROLES)) {
  const B = BRAWL.filter((x) => x[0] === r), C = CHARACTERS.filter((x) => x.role === r);
  console.log(`| ${ROLES[r].name} | ${avg(B.map((b) => b[2]))} → ${avg(C.map((c) => c.hp))} | ${avg(B.map((b) => (b[3] * b[4]) / b[6]))} → ${avg(C.map((c) => (c.attack.dmg * (c.attack.count || 1)) / c.attack.reload))} | ${(B.reduce((x, b) => x + b[5], 0) / B.length).toFixed(1)} → ${(C.reduce((x, c) => x + c.attack.range, 0) / C.length).toFixed(1)} | ${(B.reduce((x, b) => x + b[7], 0) / B.length).toFixed(2)} → ${(C.reduce((x, c) => x + c.speed, 0) / C.length).toFixed(2)} |`);
}
