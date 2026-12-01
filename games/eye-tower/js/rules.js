// 눈썰미 탑 — 규칙 엔진 (브라우저·테스트 공용, 화면 없음)
// 카드 만들기: 유한 사영 평면(소수 p) → 카드 p²+p+1장, 카드마다 그림 p+1개, 어떤 두 카드든 같은 그림은 딱 1개.

/** 그림 57개 (p=7까지) — 서로 헷갈리지 않는 모양 위주 */
export const SYMBOLS = [
  '🍎', '🍌', '🍇', '🍓', '🍉', '🥕', '🌽', '🍄', '🌵', '🌻',
  '🍀', '🌙', '⭐', '☀️', '⚡', '🔥', '💧', '🍒', '🌈', '☂️',
  '🐶', '🐱', '🐰', '🐻', '🐼', '🐸', '🐵', '🐧', '🐢', '🐙',
  '🦋', '🐝', '🐞', '🦕', '🐳', '🦒', '🚗', '🚀', '✈️', '⛵',
  '🚲', '⚽', '🏀', '🎈', '🎁', '🔑', '✏️', '📚', '🎵', '🔔',
  '⏰', '💡', '🧲', '🎩', '👓', '❤️', '🍩',
];

/** 카드당 그림 수 → 소수 p */
export const SIZES = { 4: 3, 6: 5, 8: 7 };
export const MODES = ['tower', 'well', 'gift'];
export const MODE_NAMES = { tower: '탑 쌓기', well: '샘물 뜨기', gift: '선물 보내기' };
export const PENALTY = 1.5; // 틀리면 이 초만큼 못 누름

/** 사영 평면 카드: 각 카드는 그림 번호 배열 (길이 p+1) */
export function makeDeck(p) {
  // 점: (x,y) → x*p+y,  기울기 m의 무한점 → p*p+m,  세로 무한점 → p*p+p
  const cards = [];
  for (let m = 0; m < p; m++)
    for (let b = 0; b < p; b++) {
      const c = [];
      for (let x = 0; x < p; x++) c.push(x * p + ((m * x + b) % p));
      c.push(p * p + m);
      cards.push(c);
    }
  for (let x = 0; x < p; x++) {
    const c = [];
    for (let y = 0; y < p; y++) c.push(x * p + y);
    c.push(p * p + p);
    cards.push(c);
  }
  const inf = [];
  for (let m = 0; m <= p; m++) inf.push(p * p + m);
  cards.push(inf);
  return cards;
}

export function common(a, b) {
  return a.filter((s) => b.includes(s));
}

/** 시드 난수 */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function shuffle(a, r) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 새 게임
 * @param {{mode:string, n:number, size:number, seed?:number, perPlayer?:number}} o
 * 상태: center(가운데 더미, 끝이 맨 위), piles[i](각자 더미, 끝이 맨 위)
 *  - tower: 가운데 1장, 각자 perPlayer장 → 내 맨 위 카드를 가운데에 올려 먼저 다 비우면 승리
 *  - well:  각자 1장, 나머지는 가운데 → 가운데 맨 위를 가져와 내 더미에, 많이 모으면 승리
 *  - gift:  각자 1장, 나머지는 가운데 → 가운데 맨 위를 남에게 보내기, 적게 가지면 승리
 */
export function newGame({ mode = 'tower', n = 2, size = 8, seed = Date.now(), perPlayer = 0 }) {
  const p = SIZES[size] || 7;
  const r = rng(seed);
  const deck = shuffle(makeDeck(p).map((c) => shuffle(c.slice(), r)), r);
  const g = { mode, n, size: p + 1, p, center: [], piles: [], over: false, winner: [], moves: 0 };
  if (mode === 'tower') {
    g.center.push(deck.pop());
    const each = Math.min(perPlayer || 99, Math.floor(deck.length / n));
    for (let i = 0; i < n; i++) g.piles.push(deck.splice(0, each));
  } else {
    for (let i = 0; i < n; i++) g.piles.push([deck.pop()]);
    g.center = deck;
  }
  g.total = g.piles.reduce((s, x) => s + x.length, 0) + g.center.length;
  return g;
}

export const top = (arr) => arr[arr.length - 1];

/** 지금 정답 그림 (누가 어떤 그림을 누르면 맞는지) */
export function answerFor(g, seat) {
  if (g.over) return null;
  const c = top(g.center);
  const mine = top(g.piles[seat]);
  if (!c || !mine) return null;
  return common(c, mine)[0];
}

/** gift: 가운데 카드의 그림 → 그 그림을 가진 상대(맨 위 카드) 자리, 없으면 -1 */
export function giftTarget(g, seat, sym) {
  for (let i = 0; i < g.n; i++) if (i !== seat && top(g.piles[i])?.includes(sym)) return i;
  return -1;
}

/**
 * 그림 누르기. 맞으면 상태를 바꾸고 결과를 돌려줌.
 * tower/well: 내 카드(=맨 위)의 그림을 누름. gift: 가운데 카드의 그림을 누름.
 * @returns {{ok:boolean, sym:number, to?:number, over?:boolean}}
 */
export function tap(g, seat, sym) {
  if (g.over) return { ok: false, sym };
  const c = top(g.center);
  if (!c) return { ok: false, sym };
  if (g.mode === 'gift') {
    if (!c.includes(sym)) return { ok: false, sym };
    const to = giftTarget(g, seat, sym);
    if (to < 0) return { ok: false, sym };
    g.piles[to].push(g.center.pop());
    g.moves++;
    if (!g.center.length) finish(g);
    return { ok: true, sym, to, over: g.over };
  }
  if (sym !== answerFor(g, seat)) return { ok: false, sym };
  if (g.mode === 'tower') {
    g.center.push(g.piles[seat].pop());
    g.moves++;
    if (!g.piles[seat].length) finish(g, seat);
    return { ok: true, sym, to: -1, over: g.over };
  }
  g.piles[seat].push(g.center.pop());
  g.moves++;
  if (!g.center.length) finish(g);
  return { ok: true, sym, to: seat, over: g.over };
}

function finish(g, first = -1) {
  g.over = true;
  g.ranking = rankOf(g);
  g.winner = first >= 0 ? [first] : g.ranking.filter((i) => score(g, i) === score(g, g.ranking[0]));
}

/** 순위용 점수: 클수록 좋음 */
export function score(g, i) {
  const k = g.piles[i].length;
  return g.mode === 'well' ? k : -k;
}

export function rankOf(g) {
  return [...Array(g.n).keys()].sort((a, b) => score(g, b) - score(g, a));
}

/** 봇 반응 시간(초): 난이도·그림 수·운에 따라 */
export function botDelay(difficulty, size, r = Math.random) {
  const base = { easy: [5.5, 9], normal: [3.2, 5.6], hard: [1.8, 3.2] }[difficulty] || [3.2, 5.6];
  const k = size <= 4 ? 0.55 : size <= 6 ? 0.78 : 1;
  return (base[0] + r() * (base[1] - base[0])) * k;
}

/** 봇이 이번에 헛짚을 확률 */
export const BOT_MISS = { easy: 0.18, normal: 0.08, hard: 0.03 };

// ---------- 자가 테스트 ----------
export function runSelfTests(rounds = 200) {
  let passed = 0;
  let total = 0;
  const ok = (c, msg) => {
    total++;
    if (c) passed++;
    else console.error('실패:', msg);
  };
  for (const [size, p] of Object.entries(SIZES)) {
    const d = makeDeck(p);
    ok(d.length === p * p + p + 1, `카드 수 ${size}`);
    ok(d.every((c) => c.length === p + 1 && new Set(c).size === p + 1), `카드당 그림 ${size}`);
    let bad = 0;
    for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) if (common(d[i], d[j]).length !== 1) bad++;
    ok(bad === 0, `두 카드 공통 그림 1개 ${size}`);
    ok(new Set(d.flat()).size === p * p + p + 1 && p * p + p + 1 <= SYMBOLS.length, `그림 종류 ${size}`);
  }
  // 무작위 끝까지 두기
  for (let k = 0; k < rounds; k++) {
    const mode = MODES[k % 3];
    const n = 2 + (k % 3);
    const g = newGame({ mode, n, size: [4, 6, 8][k % 3], seed: k + 1 });
    const r = rng(k + 99);
    let guard = 0;
    while (!g.over && guard++ < 500) {
      const s = Math.floor(r() * n);
      if (mode === 'gift') {
        const c = top(g.center);
        const sym = c.find((x) => giftTarget(g, s, x) >= 0);
        ok(sym != null, 'gift: 보낼 그림이 늘 있음');
        const wrong = c.find((x) => giftTarget(g, s, x) < 0);
        if (wrong != null) ok(!tap(g, s, wrong).ok, 'gift 오답');
        ok(tap(g, s, sym).ok, 'gift 정답');
      } else {
        const a = answerFor(g, s);
        const wrong = top(g.piles[s]).find((x) => x !== a);
        ok(!tap(g, s, wrong).ok, '오답은 안 바뀜');
        ok(tap(g, s, a).ok, '정답');
      }
    }
    ok(g.over, '끝남 ' + mode);
    ok(g.piles.reduce((s, x) => s + x.length, 0) + g.center.length === g.total, '카드 수 보존');
    if (mode === 'tower') ok(g.winner.length === 1 && g.piles[g.winner[0]].length === 0, '탑: 다 비운 사람 승리');
  }
  return { passed, total };
}
