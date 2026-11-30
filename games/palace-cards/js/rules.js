// 궁궐 카드 게임 — 규칙 엔진 (브라우저·서버·시뮬레이션 공용, DOM 없음)
// 손패 털기: 같은 단계 카드 몇 장을 내고, 다음 사람은 같은 장수로 더 높은 단계를 내거나 넘김.
// 카드는 단계 숫자 하나로 나타냄: 1 임금(가장 높음) ~ 12 나무꾼, 0 = 도깨비(섞으면 와일드, 혼자면 나무꾼보다 낮은 가장 낮은 단계)
// 덱 구성·직책 이름·반정 규칙은 이 게임을 위해 새로 짠 것

export const JOKER = 0;
export const RANKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
/** 가장 낮은 단계 숫자 */
export const LOW = RANKS.length;
export const RANK_NAME = { 0: '도깨비', 1: '임금', 2: '정승', 3: '판서', 4: '장군', 5: '선비', 6: '화원', 7: '상궁', 8: '숙수', 9: '포졸', 10: '문지기', 11: '뱃사공', 12: '나무꾼' };
export const HANJA = { 1: '一', 2: '二', 3: '三', 4: '四', 5: '五', 6: '六', 7: '七', 8: '八', 9: '九', 10: '十', 11: '十一', 12: '十二' };
/** 단계별 장수 = 단계 숫자만큼 (1 임금 1장 … 12 나무꾼 12장) + 도깨비 2장 = 80장 */
export const COUNTS = { 0: 2, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12 };
export const DECK_SIZE = Object.values(COUNTS).reduce((a, b) => a + b, 0);
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 6;
/** 판 수 (시뮬레이션으로 정함: 6명 보통 봇 한 판 ≈ 45수 → 4판이면 10분 안팎) */
export const ROUNDS = 4;
/** 머슴 ↔ 영의정 카드 바꾸기 장수 (그다음 자리끼리는 1장) */
export const SWAP_COUNT = 2;
export const SWAP_COUNT2 = 1;

/** 자리 이름 (등수 순서) */
export function titlesFor(n) {
  const mid = ['좌의정', '우의정', '참판', '백성'];
  const t = ['영의정'];
  for (let i = 1; i < n - 1; i++) t.push(i === n - 2 && n >= 5 ? '백성' : mid[i - 1]);
  t.push('머슴');
  return t;
}
/** 등수 → 점수 (1등 n점 … 꼴찌 0점, 2등부터는 한 칸씩) */
export function pointsFor(n, place) {
  return place === 0 ? n : n - 1 - place;
}

// ---------- 높낮이 ----------
// 도깨비만 낸 묶음은 가장 낮은 단계(나무꾼 12)보다도 낮은 '13단계'로 침. 섞어 내면 와일드(나머지 단계).
const JOKER_ALONE = LOW + 1;
const lvl = (r) => (r === JOKER ? JOKER_ALONE : r);
/** 카드 힘 (클수록 셈). 도깨비 혼자 = 가장 약함 (revo는 예전 혁명용 자리, 지금은 늘 false) */
export function power(r, revo) {
  const v = lvl(r);
  return revo ? v : LOW + 1 - v;
}
/** a가 b를 이기나 (단계 숫자, 0은 도깨비만 낸 묶음 = 가장 낮은 단계) */
export function beats(a, b, revo) {
  const x = lvl(a);
  const y = lvl(b);
  return revo ? x > y : x < y;
}

/** 낸 카드 묶음의 단계 (도깨비 섞이면 나머지 단계, 도깨비만이면 0). 잘못된 묶음이면 -1 */
export function setRank(cards) {
  if (!cards || !cards.length) return -1;
  const real = cards.filter((c) => c !== JOKER);
  if (!real.length) return JOKER;
  return real.every((c) => c === real[0]) ? real[0] : -1;
}

function makeRng(seed) {
  if (typeof seed === 'function') return seed;
  if (seed == null) return Math.random;
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeDeck() {
  const d = [];
  for (const r in COUNTS) for (let i = 0; i < COUNTS[r]; i++) d.push(Number(r));
  return d;
}

const sortHand = (h) => h.sort((a, b) => (a === JOKER ? -1 : b === JOKER ? 1 : a - b));

/** 손패에 cards가 다 들어 있나 (같은 숫자 여러 장 고려) */
function hasAll(hand, cards) {
  const left = hand.slice();
  for (const c of cards) {
    const i = left.indexOf(c);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}
function removeAll(hand, cards) {
  for (const c of cards) hand.splice(hand.indexOf(c), 1);
}

/**
 * 새 게임
 * @param {number} n 4~6명
 * @param {{seed?:number|Function, rounds?:number}} [o]
 */
export function newGame(n, o = {}) {
  if (!(n >= MIN_PLAYERS && n <= MAX_PLAYERS)) throw new Error(`${MIN_PLAYERS}~${MAX_PLAYERS}명만 할 수 있어요.`);
  const g = {
    n,
    rounds: o.rounds || ROUNDS,
    round: 0,
    scores: Array(n).fill(0),
    order: null, // 지난 판 등수 순서 (자리 번호)
    places: Array(n).fill(-1), // 지난 판 등수 (자리별)
    phase: 'play',
    hands: [],
    turn: 0,
    top: null, // { seat, cards, rank }
    trick: [], // 이번 묶음에 나온 것들 (더미 그리기용)
    passed: Array(n).fill(false),
    out: [], // 이번 판 털어 낸 순서
    revo: false,
    seen: Array(LOW + 1).fill(0), // 이번 판 나온 카드 수 (공개 정보)
    swap: null, // 지금 돌려줄 차례인 바꾸기 { from, to, count, give, back }
    swaps: [], // 이번 판 바꾸기 전부 (영의정↔머슴 2장, 좌의정↔백성 1장)
    revolt: null, // 혁명 선언을 고르는 중 { seat }
    moves: 0,
    winners: [],
    ranking: [],
  };
  Object.defineProperty(g, 'rng', { value: makeRng(o.seed), enumerable: false, writable: true });
  const evs = [];
  startRound(g, evs);
  g.startEvents = evs;
  return g;
}

/**
 * 첫 판 자리 정하기: 모두 덱에서 카드를 한 장씩 뽑아 작은 숫자(높은 단계)부터 영의정 … 머슴.
 * 도깨비는 가장 낮은 단계(13)로 침. 같은 숫자끼리는 그 사람들만 다시 뽑음
 */
function drawSeats(g, rng, evs) {
  const n = g.n;
  const val = (c) => (c === JOKER ? LOW + 1 : c);
  const deck = makeDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const shown = Array(n).fill(null); // 자리별 마지막으로 뽑은 카드 (화면용)
  const key = Array.from({ length: n }, () => []); // 뽑은 값들 (다시 뽑은 것까지 차례로)
  let group = [Array.from({ length: n }, (_, i) => i)];
  let guard = 0;
  while (group.some((gp) => gp.length > 1) && guard++ < 20) {
    const next = [];
    for (const gp of group) {
      if (gp.length === 1) {
        next.push(gp);
        continue;
      }
      for (const s of gp) {
        if (!deck.length) deck.push(...makeDeck());
        const c = deck.pop();
        shown[s] = c;
        key[s].push(val(c));
      }
      // 같은 값끼리 다시 묶음
      const by = new Map();
      for (const s of gp) {
        const v = key[s][key[s].length - 1];
        if (!by.has(v)) by.set(v, []);
        by.get(v).push(s);
      }
      [...by.keys()].sort((a, b) => a - b).forEach((v) => next.push(by.get(v)));
    }
    group = next;
  }
  g.order = group.flat();
  g.order.forEach((s, place) => (g.places[s] = place));
  // draws: 자리별로 뽑은 카드 차례 (같은 숫자라 다시 뽑았으면 여러 장)
  evs.push({ type: 'draw', cards: shown, draws: key.map((ks) => ks.map((v) => (v === LOW + 1 ? JOKER : v))), order: g.order.slice() });
}

function startRound(g, evs) {
  const n = g.n;
  g.round++;
  const rng = g.rng || Math.random; // 저장했다 불러온 방(JSON)에는 rng가 없음
  const firstRound = !g.order;
  if (firstRound) drawSeats(g, rng, evs);
  const deck = makeDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  // 나눠 주기: 영의정부터 (남는 카드는 영의정 쪽이 받음)
  const first = g.order[0];
  g.hands = Array.from({ length: n }, () => []);
  deck.forEach((c, i) => g.hands[(first + i) % n].push(c));
  g.hands.forEach(sortHand);
  g.top = null;
  g.trick = [];
  g.passed = Array(n).fill(false);
  g.out = [];
  g.revo = false;
  g.seen = Array(LOW + 1).fill(0);
  g.swap = null;
  g.swaps = [];
  g.revolt = null;
  evs.push({ type: 'deal', round: g.round });
  if (!firstRound && g.hands[g.order[n - 1]].filter((c) => c === JOKER).length >= 2) {
    // 반정: 가장 낮은 자리(머슴)가 도깨비 2장을 다 받으면 모든 신분이 뒤집힘. 이번 판은 카드 바꾸기 없음
    const old = g.order[n - 1];
    g.order = g.order.slice().reverse();
    g.order.forEach((s, place) => (g.places[s] = place));
    g.phase = 'play';
    g.turn = g.order[0]; // 새 영의정(옛 머슴)이 먼저 냄
    evs.push({ type: 'banjeong', seat: old, order: g.order.slice() });
    evs.push({ type: 'lead', seat: g.turn });
  } else if (!firstRound && jokerHolder(g) >= 0) {
    // 머슴이 아닌 사람이 도깨비 2장: 혁명을 선언하면 이번 판 카드 바꾸기 없음 (선언은 고를 수 있음)
    g.revolt = { seat: jokerHolder(g) };
    g.phase = 'revolt';
    g.turn = g.revolt.seat;
    evs.push({ type: 'revoltAsk', seat: g.turn });
  } else if (!firstRound) {
    startTaxes(g, evs);
  } else {
    g.phase = 'play';
    g.turn = g.order[0]; // 영의정이 먼저 냄
    evs.push({ type: 'lead', seat: g.turn });
  }
}

/** 도깨비 2장을 다 가진 자리 (없으면 -1) */
function jokerHolder(g) {
  return g.hands.findIndex((h) => h.filter((c) => c === JOKER).length >= 2);
}

/** 카드 바치기: 머슴 → 영의정 2장, 백성(뒤에서 둘째) → 좌의정(둘째) 1장. 받은 쪽이 같은 장수를 골라 돌려줌 */
function startTaxes(g, evs) {
  const n = g.n;
  const pairs = [
    { from: g.order[n - 1], to: g.order[0], count: SWAP_COUNT },
    { from: g.order[n - 2], to: g.order[1], count: SWAP_COUNT2 },
  ];
  g.swaps = pairs.map((p) => {
    const give = bestCards(g.hands[p.from], p.count);
    removeAll(g.hands[p.from], give);
    g.hands[p.to].push(...give);
    sortHand(g.hands[p.to]);
    evs.push({ type: 'tribute', from: p.from, to: p.to, count: give.length });
    return { ...p, give, back: null };
  });
  g.swap = g.swaps[0];
  g.phase = 'swap';
  g.turn = g.swap.to;
}

/** 도깨비 2장을 가진 사람이 혁명을 선언하거나(yes) 그냥 하기(no) */
export function declareRevolt(g, seat, yes) {
  if (g.phase !== 'revolt' || !g.revolt) throw new Error('지금은 혁명을 고를 때가 아니에요.');
  if (seat !== g.revolt.seat) throw new Error('도깨비 2장을 가진 사람만 고를 수 있어요.');
  const evs = [{ type: 'revolt', seat, yes: !!yes }];
  g.revolt = null;
  g.moves++;
  if (yes) {
    g.phase = 'play';
    g.turn = g.order[0]; // 바치기 없이 영의정이 먼저 냄
    evs.push({ type: 'lead', seat: g.turn });
  } else startTaxes(g, evs);
  return evs;
}

/** 손패에서 가장 좋은 k장 (와일드로 쓰는 도깨비 먼저, 그다음 높은 단계) */
export function bestCards(hand, k) {
  const val = (r) => (r === JOKER ? 99 : power(r, false));
  return hand
    .slice()
    .sort((a, b) => val(b) - val(a))
    .slice(0, k);
}

/** 바치기를 받은 사람이 같은 장수를 돌려주기 (영의정 2장 → 머슴, 좌의정 1장 → 백성) */
export function swapBack(g, seat, cards) {
  if (g.phase !== 'swap' || !g.swap) throw new Error('지금은 카드를 바꿀 때가 아니에요.');
  if (seat !== g.swap.to) throw new Error('카드를 받은 사람만 돌려줄 수 있어요.');
  const need = g.swap.count;
  if (!Array.isArray(cards) || cards.length !== need) throw new Error(`카드 ${need}장을 골라 주세요.`);
  cards = cards.map(Number);
  if (!hasAll(g.hands[seat], cards)) throw new Error('손에 없는 카드예요.');
  removeAll(g.hands[seat], cards);
  const slave = g.swap.from;
  g.hands[slave].push(...cards);
  sortHand(g.hands[slave]);
  // 저장된 방(JSON)을 불러오면 g.swap과 g.swaps[i]가 다른 객체가 되므로 목록 쪽에도 표시
  const cur = g.swaps.find((x) => !x.back && x.from === g.swap.from && x.to === g.swap.to);
  if (cur) cur.back = cards;
  g.swap.back = cards;
  g.moves++;
  const evs = [{ type: 'swapBack', from: seat, to: slave, count: cards.length }];
  const next = g.swaps.find((x) => !x.back);
  if (next) {
    g.swap = next;
    g.turn = next.to;
  } else {
    g.phase = 'play';
    g.turn = g.order[0]; // 영의정이 먼저 냄
    evs.push({ type: 'lead', seat: g.turn });
  }
  return evs;
}

/** 이 카드로 낼 수 있나? 안 되면 이유 문자열, 되면 '' */
export function whyNot(g, seat, cards) {
  if (g.phase !== 'play') return '지금은 낼 수 없어요.';
  if (seat !== g.turn) return '내 차례가 아니에요.';
  if (!Array.isArray(cards) || !cards.length) return '카드를 골라 주세요.';
  if (!hasAll(g.hands[seat], cards)) return '손에 없는 카드예요.';
  const r = setRank(cards);
  if (r < 0) return '같은 단계 카드만 함께 낼 수 있어요.';
  if (g.top) {
    if (cards.length !== g.top.cards.length) return `${g.top.cards.length}장을 같이 내야 해요.`;
    if (!beats(r, g.top.rank, g.revo)) return '더 높은 단계(작은 숫자)를 내야 해요.';
  }
  return '';
}

/** 다음에 낼 사람 찾기: after 다음 자리부터, 손패가 있고 넘기지 않은 사람 */
function nextActive(g, after, skipPassed) {
  for (let k = 1; k <= g.n; k++) {
    const s = (after + k) % g.n;
    if (g.hands[s].length && !(skipPassed && g.passed[s])) return s;
  }
  return -1;
}

function clearTrick(g, lead, evs) {
  g.top = null;
  g.trick = [];
  g.passed = Array(g.n).fill(false);
  g.turn = lead;
  evs.push({ type: 'clear', lead });
}

/** 다음 차례로: 남은 사람이 모두 넘겼으면 묶음 끝 → 마지막에 낸 사람(털었으면 그다음 사람)이 새로 시작 */
function advance(g, from, evs) {
  const nx = nextActive(g, from, true);
  const last = g.top.seat;
  if (nx < 0 || nx === last) {
    clearTrick(g, g.hands[last].length ? last : nextActive(g, last, false), evs);
  } else g.turn = nx;
}

export function play(g, seat, cards) {
  cards = (cards || []).map(Number);
  const why = whyNot(g, seat, cards);
  if (why) throw new Error(why);
  const evs = [];
  const rank = setRank(cards);
  removeAll(g.hands[seat], cards);
  cards.forEach((c) => g.seen[c]++);
  g.top = { seat, cards: cards.slice().sort((a, b) => b - a), rank };
  g.trick.push(g.top);
  if (g.trick.length > 12) g.trick.shift();
  g.moves++;
  evs.push({ type: 'play', seat, cards: g.top.cards, rank, left: g.hands[seat].length });
  if (!g.hands[seat].length) {
    g.out.push(seat);
    evs.push({ type: 'out', seat, place: g.out.length - 1 });
    const alive = g.hands.map((h, i) => i).filter((i) => g.hands[i].length);
    if (alive.length <= 1) {
      finishRound(g, alive[0], evs);
      return evs;
    }
  }
  advance(g, seat, evs);
  return evs;
}

export function pass(g, seat) {
  if (g.phase !== 'play') throw new Error('지금은 넘길 수 없어요.');
  if (seat !== g.turn) throw new Error('내 차례가 아니에요.');
  if (!g.top) throw new Error('새로 시작할 때는 꼭 내야 해요.');
  g.passed[seat] = true;
  g.moves++;
  const evs = [{ type: 'pass', seat }];
  advance(g, seat, evs);
  return evs;
}

function finishRound(g, lastSeat, evs) {
  const n = g.n;
  const order = g.out.slice();
  if (lastSeat != null && !order.includes(lastSeat)) order.push(lastSeat);
  const pts = Array(n).fill(0);
  order.forEach((s, place) => {
    pts[s] = pointsFor(n, place);
    g.scores[s] += pts[s];
    g.places[s] = place;
  });
  g.order = order;
  g.top = null;
  g.trick = [];
  evs.push({ type: 'roundEnd', round: g.round, order, points: pts, scores: g.scores.slice() });
  if (g.round >= g.rounds) {
    g.phase = 'over';
    g.turn = -1;
    // 점수 → 같으면 마지막 판 등수
    g.ranking = g.scores.map((_, i) => i).sort((a, b) => g.scores[b] - g.scores[a] || g.places[a] - g.places[b]);
    g.winners = [g.ranking[0]];
    evs.push({ type: 'over', winners: g.winners, ranking: g.ranking });
    return;
  }
  startRound(g, evs);
}

/** 지금 둘 사람 (-1이면 없음) */
export function actorOf(g) {
  return g.phase === 'play' || g.phase === 'swap' || g.phase === 'revolt' ? g.turn : -1;
}

/** 내 자리 기준으로 숨김 정보 걸러 내기 */
export function publicView(g, me) {
  const v = {
    n: g.n,
    round: g.round,
    rounds: g.rounds,
    phase: g.phase,
    turn: g.turn,
    top: g.top,
    trick: g.trick,
    passed: g.passed.slice(),
    out: g.out.slice(),
    revo: g.revo,
    seen: g.seen.slice(),
    scores: g.scores.slice(),
    places: g.places.slice(),
    order: g.order ? g.order.slice() : null,
    counts: g.hands.map((h) => h.length),
    hand: me >= 0 && me < g.n ? g.hands[me].slice() : null,
    winners: g.winners.slice(),
    ranking: g.ranking.slice(),
    swap: null,
    revolt: g.revolt ? { seat: g.revolt.seat } : null,
  };
  if (g.swap) {
    const s = g.swap;
    const mine = me === s.from || me === s.to;
    v.swap = { from: s.from, to: s.to, count: s.count, done: !!s.back, give: mine ? s.give.slice() : null, back: mine && s.back ? s.back.slice() : null };
  }
  return v;
}

// ---------- 봇 ----------
function countRanks(hand) {
  const c = Array(LOW + 1).fill(0);
  hand.forEach((x) => c[x]++);
  return c;
}

/** 낼 수 있는 모든 묶음 (같은 단계 r, 장수 k, 도깨비 j장) */
export function legalPlays(g, seat) {
  const hand = g.hands[seat];
  const c = countRanks(hand);
  const J = c[JOKER];
  const out = [];
  const add = (r, k, j) => out.push({ rank: r, cards: [...Array(k - j).fill(r), ...Array(j).fill(JOKER)], jokers: j, k });
  const want = g.top ? [g.top.cards.length] : null;
  for (const r of RANKS) {
    if (!c[r]) continue;
    if (g.top && !beats(r, g.top.rank, g.revo)) continue;
    const ks = want || Array.from({ length: c[r] + J }, (_, i) => i + 1);
    for (const k of ks) {
      const j = Math.max(0, k - c[r]);
      if (j <= J && k >= 1) add(r, k, j);
    }
  }
  if (J) for (const k of want || Array.from({ length: J }, (_, i) => i + 1)) if (k <= J && (!g.top || beats(JOKER, g.top.rank, g.revo))) add(JOKER, k, k);
  return out;
}

/** 아직 안 보인(남의 손에 있을 수 있는) 카드 수 */
function unseen(g, seat) {
  const own = countRanks(g.hands[seat]);
  return Object.keys(COUNTS).map((r) => COUNTS[r] - g.seen[r] - own[r]);
}
/** 남이 이 묶음을 이길 수 있을까 (나온 카드 기억) */
function canBeBeaten(g, seat, rank, k, revo) {
  const u = unseen(g, seat);
  for (const r of RANKS) if (beats(r, rank, revo) && u[r] + u[JOKER] >= k && u[r] > 0) return true;
  if (u[JOKER] >= k && beats(JOKER, rank, revo)) return true;
  return false;
}

/** 손패 묶음 계획: 단계별 묶음 (도깨비는 따로) */
function groups(hand) {
  const c = countRanks(hand);
  return RANKS.filter((r) => c[r]).map((r) => ({ rank: r, k: c[r] }));
}


function chooseEasy(g, seat, opts) {
  if (!opts.length) return null;
  // 가장 약한 단계, 도깨비 적게
  const best = opts.slice().sort((a, b) => power(a.rank, g.revo) - power(b.rank, g.revo) || a.jokers - b.jokers || b.k - a.k)[0];
  if (!g.top) {
    // 새로 시작: 가장 약한 단계를 가진 만큼 다 (도깨비 없이)
    const c = countRanks(g.hands[seat]);
    if (best.rank !== JOKER) return { cards: Array(c[best.rank]).fill(best.rank) };
  }
  return best;
}

function chooseNormal(g, seat, opts, hard) {
  const hand = g.hands[seat];
  const c = countRanks(hand);
  const revo = g.revo;
  if (!opts.length) return null;
  const gs = groups(hand);
  const size = hand.length;
  // 손을 한 번에 털 수 있으면 그것부터
  const finisher = opts.find((o) => o.k === size);
  if (finisher) return finisher;

  if (!g.top) {
    // 새로 시작
    const pool = gs;
    if (hard && pool.length === 2) {
      // 두 묶음 남음: 아무도 못 이길 묶음을 먼저 내고 마지막을 털기
      const boss = pool.find((x) => !canBeBeaten(g, seat, x.rank, x.k, revo));
      if (boss) return { cards: Array(boss.k).fill(boss.rank) };
    }
    if (!pool.length) return opts[0]; // 도깨비만 남음
    // 어려움: 여러 장 묶음은 따라 내기 어려우니 약한 것 중 장수 많은 묶음을 조금 더 먼저
    const lead = (x) => power(x.rank, revo) - (hard ? x.k * 0.8 : 0);
    const weak = pool.slice().sort((a, b) => lead(a) - lead(b) || b.k - a.k)[0];
    return { cards: Array(weak.k).fill(weak.rank) };
  }

  // 따라 내기: 묶음을 깨지 않는(정확히 같은 장수) 것 먼저, 도깨비 아끼기
  const K = g.top.cards.length;
  const score = (o) => {
    let s = power(o.rank, revo) * 2;
    if (o.jokers) s += 12 * o.jokers;
    if (o.rank !== JOKER && c[o.rank] > K) s += 5; // 묶음 깨기
    return s;
  };
  const ranked = opts.slice().sort((a, b) => score(a) - score(b));
  const pick = ranked[0];
  const late = size <= K + 3;
  const strong = power(pick.rank, revo) >= LOW - 2 || pick.jokers > 0;
  if (hard) {
    // 이 묶음이 아무도 못 이기는 것이고 남은 손을 이끌 수 있으면 잡기
    const boss = !canBeBeaten(g, seat, pick.rank, K, revo);
    if (boss && (size - K <= 3 || !strong)) return pick;
    // 남이 곧 털 것 같으면(5장 이하) 막기
    const danger = g.hands.some((h, i) => i !== seat && h.length && h.length <= 5);
    if (pick.jokers && !late && !danger && size > 4) return null;
    if (power(pick.rank, revo) >= LOW && size > 10 && !danger) return null;
    return pick;
  }
  if (pick.jokers && !late && size > 5) return null;
  if (power(pick.rank, revo) >= LOW && size > 10) return null;
  return pick;
}


/** 돌려줄 카드: 가장 약한 것 (묶음 덜 깨지게 외톨이부터) */
export function chooseSwapBack(hand, k = SWAP_COUNT) {
  const c = countRanks(hand);
  return hand
    .slice()
    .sort((a, b) => (c[a] === 1 ? 0 : 1) - (c[b] === 1 ? 0 : 1) || power(a, false) - power(b, false))
    .slice(0, k);
}

/** 봇(또는 자리 비운 사람 대신) 한 수 */
export function botStep(g, seat, diff = 'normal') {
  if (g.phase === 'revolt') {
    // 바치는 쪽(아래 절반)이면 혁명, 받는 쪽이면 그냥 하기. 쉬움은 늘 선언
    const place = g.places[seat];
    return declareRevolt(g, seat, diff === 'easy' || place >= g.n / 2);
  }
  if (g.phase === 'swap') {
    const k = g.swap.count;
    return swapBack(g, seat, diff === 'easy' ? g.hands[seat].slice(-k) : chooseSwapBack(g.hands[seat], k));
  }
  if (g.phase !== 'play' || g.turn !== seat) return [];
  const opts = legalPlays(g, seat);
  const pick = diff === 'easy' ? chooseEasy(g, seat, opts) : chooseNormal(g, seat, opts, diff === 'hard');
  if (!pick) {
    if (!g.top) return play(g, seat, opts[0].cards); // 새로 시작은 꼭 냄
    return pass(g, seat);
  }
  return play(g, seat, pick.cards);
}

// ---------- 자가 테스트 ----------
export function runSelfTests(log = true) {
  const results = [];
  const ok = (name, pass) => results.push({ name, pass: !!pass });
  const throws = (fn) => {
    try {
      fn();
    } catch {
      return true;
    }
    return false;
  };
  ok('덱 80장 (단계마다 숫자만큼 + 도깨비 2)', DECK_SIZE === 80 && makeDeck().length === 80 && RANKS.every((r) => COUNTS[r] === r));
  ok('높은 단계일수록 장수가 적음', RANKS.every((r, i) => i === 0 || COUNTS[r] >= COUNTS[RANKS[i - 1]]));
  ok('4~6명만', throws(() => newGame(3)) && throws(() => newGame(7)) && !throws(() => newGame(6)));
  ok('묶음 단계: 도깨비 섞기', setRank([3, 0, 3]) === 3 && setRank([0, 0]) === 0 && setRank([3, 4]) === -1);
  ok('높낮이: 평소엔 작은 숫자가 셈', beats(2, 5, false) && !beats(5, 2, false));
  ok('도깨비만 낸 묶음은 가장 낮은 단계', !beats(0, 12, false) && beats(12, 0, false) && beats(11, 12, false) && beats(1, 0, false));

  const g = newGame(4, { seed: 7 });
  ok('모두 합쳐 80장, 20장씩', g.hands.flat().length === 80 && g.hands.every((h) => h.length === 20));
  {
    const ev = g.startEvents.find((e) => e.type === 'draw');
    const v = (c) => (c === JOKER ? LOW + 1 : c);
    ok('첫 판: 카드 뽑기로 자리 정함, 영의정이 먼저', ev && g.order.length === 4 && new Set(g.order).size === 4 && g.turn === g.order[0] && g.phase === 'play' && g.order.every((s, i) => i === 0 || v(ev.cards[g.order[i - 1]]) <= v(ev.cards[s])));
  }
  // 직접 손패를 정해 흐름 시험
  g.hands = [[3, 3, 7, 9], [2, 2, 8], [10, 10, 10, 10, 6], [1, 0, 5]];
  g.turn = 0;
  g.phase = 'play';
  ok('다른 단계 섞으면 안 됨', whyNot(g, 0, [3, 7]) !== '');
  play(g, 0, [3, 3]);
  ok('다음 사람은 같은 장수만', whyNot(g, 1, [2]) !== '' && whyNot(g, 1, [2, 2]) === '');
  ok('더 낮은 단계는 못 냄', whyNot(g, 2, [10, 10]) !== '');
  play(g, 1, [2, 2]);
  pass(g, 2);
  ok('도깨비 섞어 2장', whyNot(g, 3, [1, 0]) === '');
  play(g, 3, [1, 0]);
  pass(g, 0);
  pass(g, 1);
  ok('모두 넘기면 마지막 낸 사람이 새로 시작', g.top === null && g.turn === 3);
  ok('새로 시작할 땐 넘길 수 없음', throws(() => pass(g, 3)));
  play(g, 3, [5]);
  ok('3번 털어 냄 → 1등', g.out[0] === 3);
  ok('털어 낸 다음 사람이 이어 냄', g.turn === 0);
  g.turn = 2;
  g.top = null;
  play(g, 2, [10, 10, 10, 10]);
  ok('4장을 내도 높낮이는 그대로 (혁명 없음)', !g.revo);
  // 반정: 머슴이 도깨비 2장을 받으면 신분이 뒤집히고 카드 바꾸기 없음
  {
    let found = null;
    for (let sd = 1; sd < 400 && !found; sd++) {
      const t = newGame(4, { seed: sd, rounds: 3 });
      t.order = [0, 1, 2, 3];
      t.phase = 'over';
      const ev = [];
      t.rng = makeRng(sd * 7);
      startRound(t, ev);
      if (ev.some((e) => e.type === 'banjeong')) found = { t, ev };
    }
    ok('반정: 머슴이 도깨비 2장이면 신분 뒤집힘·바꾸기 없음', found && found.t.order.join() === '3,2,1,0' && found.t.phase === 'play' && !found.t.swap && found.t.turn === 3 && found.t.hands[3].filter((c) => c === JOKER).length === 2);
  }

  // 판 끝 + 카드 바꾸기
  // 다음 판에 반정이 안 나는 시드를 골라 시험 (반정은 따로 시험함)
  let h = null;
  for (let sd = 3; sd < 200; sd++) {
    h = newGame(4, { seed: sd, rounds: 2 });
    h.hands = [[4], [5, 5], [6], [7]];
    h.turn = 0;
    h.phase = 'play';
    play(h, 0, [4]);
    pass(h, 1);
    pass(h, 2);
    pass(h, 3);
    play(h, 1, [5, 5]);
    pass(h, 2);
    pass(h, 3);
    play(h, 2, [6]);
    if (h.phase === 'swap' || h.phase === 'revolt') break;
  }
  ok('판 끝: 점수 4·2·1·0', h.round === 2 && h.scores.join() === '4,2,1,0');
  if (h.phase === 'revolt') declareRevolt(h, h.revolt.seat, false); // 도깨비 2장이 누구에게 갔든 이 시험은 바치기로
  ok('다음 판: 머슴 → 영의정 2장, 뒤에서 둘째 → 둘째 1장', h.phase === 'swap' && h.swaps.length === 2 && h.swaps[0].from === 3 && h.swaps[0].to === 0 && h.swaps[0].give.length === 2 && h.swaps[1].from === 2 && h.swaps[1].to === 1 && h.swaps[1].give.length === 1 && h.turn === 0);
  ok('바친 뒤 장수', h.hands[0].length === 22 && h.hands[3].length === 18 && h.hands[1].length === 21 && h.hands[2].length === 19);
  const best = bestCards([10, 0, 4, 1, 4], 2);
  ok('가장 좋은 카드 = 도깨비, 임금', best.join() === '0,1');
  ok('받은 사람이 아니면 돌려줄 수 없음', throws(() => swapBack(h, 1, h.hands[1].slice(0, 2))));
  ok('영의정은 2장을 돌려줘야 함', throws(() => swapBack(h, 0, h.hands[0].slice(-1))));
  swapBack(h, 0, h.hands[0].slice(-2));
  ok('영의정 다음엔 둘째 자리가 1장 돌려줄 차례', h.phase === 'swap' && h.turn === 1 && h.swap.count === 1);
  const v1 = publicView(h, 1);
  const v3 = publicView(h, 3);
  ok('남의 손패와 바꾼 카드는 안 보임', v3.hand.length === h.hands[3].length && !('hands' in v3) && v3.swap.give === null && v1.swap.give.length === 1);
  swapBack(h, 1, h.hands[1].slice(-1));
  ok('다 돌려주면 영의정이 먼저', h.phase === 'play' && h.turn === 0 && h.hands.every((x) => x.length === 20));

  // 혁명: 머슴이 아닌 사람이 도깨비 2장 → 선언하면 바치기 없음
  {
    let found = null;
    for (let sd = 1; sd < 600 && !found; sd++) {
      const t = newGame(4, { seed: sd, rounds: 3 });
      t.order = [0, 1, 2, 3];
      t.places = [0, 1, 2, 3];
      const ev = [];
      t.rng = makeRng(sd * 11);
      startRound(t, ev);
      if (t.phase === 'revolt') found = t;
    }
    ok('혁명 고르기: 도깨비 2장 가진 사람 차례', found && found.hands[found.revolt.seat].filter((c) => c === JOKER).length === 2 && found.revolt.seat !== 3 && actorOf(found) === found.revolt.seat);
    if (found) {
      const seat = found.revolt.seat;
      ok('다른 사람은 혁명을 고를 수 없음', throws(() => declareRevolt(found, (seat + 1) % 4, true)));
      declareRevolt(found, seat, true);
      ok('혁명 선언: 바치기 없이 영의정이 먼저, 신분 그대로', found.phase === 'play' && !found.swaps.length && found.turn === 0 && found.order.join() === '0,1,2,3' && found.hands.every((x) => x.length === 20));
    }
  }

  // 봇끼리 끝까지
  let ended = 0;
  for (let t = 0; t < 20; t++) {
    const b = newGame(4 + (t % 3), { seed: 100 + t });
    let guard = 0;
    while (b.phase !== 'over' && guard++ < 3000) botStep(b, actorOf(b), ['easy', 'normal', 'hard'][t % 3]);
    if (b.phase === 'over') ended++;
  }
  ok('봇끼리 20판 모두 끝남', ended === 20);

  const passed = results.filter((r) => r.pass).length;
  if (log) console.table(results);
  return { passed, total: results.length, results };
}
