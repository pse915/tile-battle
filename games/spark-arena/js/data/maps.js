// 번개 광장 맵 — 위쪽 절반 + 가운데 줄만 그리면 아래쪽은 180° 돌려서 자동으로 만들어요(양 팀 공정).
// 글자: . 바닥  # 벽  x 부서지는 상자  " 수풀(숨기)  ~ 물(못 지나감, 탄은 지나감)  R 빨강 출발점(아래로 돌리면 파랑 B)  G 보석 광산
// 가로 17칸, 세로 = 위쪽 줄 수 × 2 + 1

export const MAPS = [
  {
    id: 'clover',
    name: '네잎 공원',
    theme: 'park',
    mode: 'gem',
    top: [
      '.................',
      '""....R.R.R....""',
      '.................',
      '..###.......###..',
      '..#....xxx....#..',
      '"""..........."""',
      '"""..~~...~~.."""',
      '......#...#......',
      '..xx..#...#..xx..',
      '.................',
      '..."""..#.."""...',
      '....##.....##....',
    ],
    mid: '..~~....G....~~..',
  },
];

export function buildMap(def) {
  const flip = { R: 'B' };
  const bottom = def.top
    .slice()
    .reverse()
    .map((row) => [...row].reverse().map((c) => flip[c] || c).join(''));
  const rows = [...def.top, def.mid, ...bottom];
  const h = rows.length;
  const w = rows[0].length;
  rows.forEach((r, i) => {
    if (r.length !== w) throw new Error(`${def.id} ${i}번째 줄 길이 ${r.length} ≠ ${w}`);
  });
  return { ...def, rows, w, h };
}

export const mapById = (id) => buildMap(MAPS.find((m) => m.id === id) || MAPS[0]);
