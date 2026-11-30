// 열셋 저울 — 규칙 엔진 (브라우저·서버 공용, 순수 함수)
// 각자 숫자 카드 0~6과 색깔 칩(빨강2·초록2·파랑2·레인보우1). 매 라운드 카드 1장 + 칩 1개를 몰래 동시에 냄
// → 칩 먼저 공개, 그다음 숫자 공개 → 정해진 순서로 숫자 바위를 칩 색 받침대에 올림.
// 바위를 놓아 받침대 합이 13 이상이면 원래 있던 바위 개수만큼 벌점, 원래 바위는 치우고 새 바위만 남음.
// 정한 라운드(7 또는 14) 동안 벌점을 가장 적게 받는 게 목표.

export const LIMIT = 13;
export const NUMBERS = [0, 1, 2, 3, 4, 5, 6];
export const COLORS = ['R', 'G', 'B'];
export const RAINBOW = 'W';
export const CHIP_SET = { R: 2, G: 2, B: 2, W: 1 };
export const COLOR_NAME = { R: '빨강', G: '초록', B: '파랑', W: '레인보우' };
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 7;
export const SET_ROUNDS = 7; // 카드·칩 한 벌로 하는 라운드 수
export const STARS = 4; // 1위 별 (공동 1위면 나누고 나머지 버림)
export const OUT_FROM = 6; // 이 순위부터 탈락 (6·7위)
/** 난이도 → 인원 (나 포함) */
export const PLAYERS_BY_LEVEL = { easy: 3, normal: 5, hard: 7 };

const freshChips = () => Object.assign({}, CHIP_SET);

/**
 * 새 게임. lead = 첫 선 플레이어 (웹게임 규칙: 사용자 자리, 기본 0)
 * rounds = 7 또는 14
 */
export function newGame(n, o = {}) {
  if (!(n >= MIN_PLAYERS && n <= MAX_PLAYERS)) throw new Error(`${MIN_PLAYERS}~${MAX_PLAYERS}명만 할 수 있어요.`);
  const rounds = o.rounds === 14 ? 14 : 7;
  return {
    n,
    rounds,
    round: 1,
    lead: o.lead >= 0 && o.lead < n ? o.lead : 0,
    phase: 'submit', // submit(몰래 내기) | place(바위 놓기) | over
    players: Array.from({ length: n }, () => ({ cards: NUMBERS.slice(), chips: freshChips(), penalty: 0, lastPenaltyOrder: 0 })),
    subs: Array(n).fill(null), // 이번 라운드 낸 것 { card, chip } (공개 전까지 서버에만)
    stands: { R: [], G: [], B: [] }, // 받침대마다 바위(숫자) 목록
    queue: [], // 일반 배치 순서 (자리 번호)
    passStack: [], // 패스한 사람 (나중에 역순으로)
    passedRound: [], // 이번 라운드에 패스한 사람
    turn: -1, // 지금 바위를 놓을 사람
    stage: 'normal', // normal(일반 배치) | passback(패스 역순 배치)
    penaltySeq: 0, // 벌점이 날 때마다 1씩 (최근 벌점 비교용)
    lastPenalized: -1, // 이번 라운드 마지막 벌점 받은 사람
    history: [],
    ranking: null,
    ranks: null,
    stars: null,
    out: null,
  };
}

const sumOf = (a) => a.reduce((s, x) => s + x, 0);

/** 내 카드 1장 + 칩 1개 몰래 내기. 모두 내면 칩 공개 → 숫자 공개 → 배치 순서 */
export function submit(g, seat, card, chip) {
  if (g.phase !== 'submit') throw new Error('지금은 카드를 낼 때가 아니에요.');
  if (!(seat >= 0 && seat < g.n)) throw new Error('자리가 없어요.');
  if (g.subs[seat]) throw new Error('이번 라운드에는 벌써 냈어요.');
  card = Number(card);
  const p = g.players[seat];
  if (!p.cards.includes(card)) throw new Error('그 숫자 카드는 없어요.');
  if (!(chip in CHIP_SET) || !(p.chips[chip] > 0)) throw new Error('그 색깔 칩은 없어요.');
  p.cards.splice(p.cards.indexOf(card), 1);
  p.chips[chip]--;
  g.subs[seat] = { card, chip };
  const evs = [{ type: 'submitted', seat, round: g.round }];
  if (g.subs.every(Boolean)) reveal(g, evs);
  return evs;
}

/** 선부터 자리 순서로 몇 번째인지 (선 = 0, 오른쪽으로, 끝나면 맨 앞으로) */
const seatFromLead = (g, s) => (s - g.lead + g.n) % g.n;

/** 배치 순서: ① 레인보우 ② 숫자 큰 사람 ③ 선부터 자리 순서 */
export function placeOrder(g) {
  return Array.from({ length: g.n }, (_, i) => i).sort((a, b) => {
    const A = g.subs[a];
    const B = g.subs[b];
    return (B.chip === RAINBOW) - (A.chip === RAINBOW) || B.card - A.card || seatFromLead(g, a) - seatFromLead(g, b);
  });
}

function reveal(g, evs) {
  evs.push({ type: 'chips', round: g.round, chips: g.subs.map((x) => x.chip) });
  evs.push({ type: 'numbers', round: g.round, cards: g.subs.map((x) => x.card) });
  g.queue = placeOrder(g);
  g.passStack = [];
  g.passedRound = [];
  g.lastPenalized = -1;
  g.stage = 'normal';
  g.phase = 'place';
  g.turn = g.queue[0];
  evs.push({ type: 'order', round: g.round, order: g.queue.slice() });
}

/** 지금 놓을 사람이 패스할 수 있나 (일반 배치 단계에서 라운드에 1번) */
export function canPass(g, seat) {
  return g.phase === 'place' && g.turn === seat && g.stage === 'normal' && !g.passedRound.includes(seat);
}

/** 바위 놓기. 레인보우면 color(R/G/B)를 꼭 골라야 함 */
export function place(g, seat, color) {
  if (g.phase !== 'place') throw new Error('지금은 바위를 놓을 때가 아니에요.');
  if (seat !== g.turn) throw new Error('내 차례가 아니에요.');
  const sub = g.subs[seat];
  let c = sub.chip;
  if (c === RAINBOW) {
    if (!COLORS.includes(color)) throw new Error('레인보우는 받침대 색을 골라 주세요.');
    c = color;
  }
  const stand = g.stands[c];
  const before = stand.length;
  const sum = sumOf(stand) + sub.card;
  const ev = { type: 'place', seat, card: sub.card, chip: sub.chip, color: c, sum, burst: false, penalty: 0, cleared: [] };
  if (sum >= LIMIT) {
    // 벌점: 원래 있던 바위 개수만큼 (0 바위도 1개), 원래 바위는 치우고 새 바위만
    ev.burst = true;
    ev.penalty = before;
    ev.cleared = stand.slice();
    const p = g.players[seat];
    p.penalty += before;
    g.penaltySeq++;
    p.lastPenaltyOrder = g.penaltySeq;
    g.lastPenalized = seat;
    g.stands[c] = [sub.card];
  } else stand.push(sub.card);
  ev.after = g.stands[c].slice();
  const evs = [ev];
  advance(g, evs);
  return evs;
}

/** 패스: 이번엔 미루고, 일반 배치가 끝난 뒤 패스한 순서의 역순으로 놓음 */
export function pass(g, seat) {
  if (!canPass(g, seat)) throw new Error(g.stage === 'passback' ? '이제는 패스할 수 없어요. 꼭 놓아야 해요.' : '지금은 패스할 수 없어요.');
  g.passedRound.push(seat);
  g.passStack.push(seat);
  const evs = [{ type: 'pass', seat }];
  advance(g, evs, true);
  return evs;
}

function advance(g, evs) {
  if (g.stage === 'normal') {
    g.queue.shift();
    if (g.queue.length) {
      g.turn = g.queue[0];
      return;
    }
    g.stage = 'passback';
  }
  if (g.passStack.length) {
    g.turn = g.passStack.pop(); // 가장 마지막에 패스한 사람부터
    evs.push({ type: 'passback', seat: g.turn });
    return;
  }
  endRound(g, evs);
}

function endRound(g, evs) {
  const rec = { round: g.round, subs: g.subs.slice(), lead: g.lead, lastPenalized: g.lastPenalized };
  g.history.push(rec);
  // 다음 선: 이번 라운드 마지막 벌점 받은 사람 (벌점이 없으면 그대로)
  if (g.lastPenalized >= 0) g.lead = g.lastPenalized;
  g.subs = Array(g.n).fill(null);
  g.turn = -1;
  g.queue = [];
  g.passStack = [];
  g.passedRound = [];
  evs.push({ type: 'roundEnd', round: g.round, lead: g.lead, penalties: g.players.map((p) => p.penalty) });
  if (g.round >= g.rounds) {
    finish(g, evs);
    return;
  }
  g.round++;
  if ((g.round - 1) % SET_ROUNDS === 0) {
    // 14라운드 게임: 7라운드 뒤 카드·칩을 다시 받음 (받침대·벌점·선은 그대로)
    g.players.forEach((p) => {
      p.cards = NUMBERS.slice();
      p.chips = freshChips();
    });
    evs.push({ type: 'refill', round: g.round });
  }
  g.phase = 'submit';
}

/** a가 b보다 위인가(-), 아래인가(+), 완전히 같은가(0) */
export function compare(g, a, b) {
  const A = g.players[a];
  const B = g.players[b];
  return A.penalty - B.penalty || A.lastPenaltyOrder - B.lastPenaltyOrder;
}

function finish(g, evs) {
  g.phase = 'over';
  const seats = Array.from({ length: g.n }, (_, i) => i);
  g.ranking = seats.slice().sort((a, b) => compare(g, a, b) || a - b);
  // 순위: 나보다 확실히 위인 사람 수 + 1 (완전히 같으면 공동 순위)
  g.ranks = seats.map((s) => 1 + seats.filter((o) => compare(g, o, s) < 0).length);
  const firsts = seats.filter((s) => g.ranks[s] === 1);
  g.stars = seats.map((s) => (g.ranks[s] === 1 ? Math.floor(STARS / firsts.length) : 0));
  g.out = seats.map((s) => g.ranks[s] >= OUT_FROM);
  g.winners = firsts;
  evs.push({ type: 'over', ranking: g.ranking.slice(), ranks: g.ranks.slice(), stars: g.stars.slice(), out: g.out.slice() });
}

/** 지금 움직일 사람: 바위 놓기 단계면 차례인 사람, 내기 단계면 -1 (동시에 냄) */
export function actorOf(g) {
  return g.phase === 'place' ? g.turn : -1;
}

/** 화면용 상태: 공개 전에는 남이 낸 카드·칩을 숨김 (남은 카드·칩은 쓰고 나면 공개되니 보여도 됨) */
export function publicView(g, me) {
  const revealed = g.phase !== 'submit';
  return {
    n: g.n,
    round: g.round,
    rounds: g.rounds,
    lead: g.lead,
    phase: g.phase,
    stage: g.stage,
    turn: g.turn,
    stands: { R: g.stands.R.slice(), G: g.stands.G.slice(), B: g.stands.B.slice() },
    queue: g.queue.slice(),
    passStack: g.passStack.slice(),
    passedRound: g.passedRound.slice(),
    canPass: me >= 0 ? canPass(g, me) : false,
    players: g.players.map((p, i) => {
      const sub = g.subs[i];
      const hide = !revealed && sub && i !== me;
      return {
        // 공개 전에 낸 사람의 카드·칩은 남은 것에 다시 넣어 보여 줌 (무엇을 냈는지 새지 않게)
        cards: hide ? p.cards.concat([sub.card]).sort((a, b) => a - b) : p.cards.slice(),
        chips: hide ? Object.assign({}, p.chips, { [sub.chip]: p.chips[sub.chip] + 1 }) : Object.assign({}, p.chips),
        penalty: p.penalty,
        lastPenaltyOrder: p.lastPenaltyOrder,
        submitted: !!sub,
        sub: revealed || i === me ? sub : null,
      };
    }),
    history: g.history.slice(-3),
    ranking: g.ranking ? g.ranking.slice() : null,
    ranks: g.ranks ? g.ranks.slice() : null,
    stars: g.stars ? g.stars.slice() : null,
    out: g.out ? g.out.slice() : null,
    winners: g.winners ? g.winners.slice() : [],
  };
}

// ---------------- 봇 ----------------
// 쉬움: 아무 카드·칩 / 아무 데나 놓기, 패스 안 함
// 보통: 받침대 합을 보고 위험한 색에 큰 숫자를 피하고, 레인보우는 위험할 때 아낌. 놓으면 터질 때 뒤에 사람이 남았으면 패스
// 어려움: 놓기 차례에 "지금 놓기"와 "패스 뒤 놓기"를 남은 배치를 그대로 따라가 계산해 벌점이 적은 쪽, 내기는 덜 흔들림

/** 이 받침대에 n을 올리면 받을 벌점 (안 터지면 0) */
function riskOf(stand, n) {
  return sumOf(stand) + n >= LIMIT ? stand.length : 0;
}

/** 지금 그 받침대에 놓기 전 쌓일 것 어림 (같은 색을 낸 앞사람들 숫자) */
function aheadAdd(g, seat, color) {
  let add = 0;
  for (const s of g.queue) {
    if (s === seat) break;
    const sub = g.subs[s];
    if (sub && sub.chip === color) add += sub.card;
  }
  return add;
}

/** 레인보우 색 고르기: 놓아도 13 미만인 받침대 우선, 다 터지면 원래 바위가 가장 적은 받침대 */
export function rainbowColor(g, card) {
  const safe = COLORS.filter((c) => sumOf(g.stands[c]) + card < LIMIT);
  if (safe.length) {
    // 가장 여유 있는 곳
    return safe.sort((a, b) => sumOf(g.stands[a]) - sumOf(g.stands[b]))[0];
  }
  return COLORS.slice().sort((a, b) => g.stands[a].length - g.stands[b].length)[0];
}

/** 내기 고르기 */
export function botSubmitChoice(g, seat, diff = 'normal', rng = Math.random) {
  const p = g.players[seat];
  const chips = Object.keys(p.chips).filter((k) => p.chips[k] > 0);
  if (diff === 'easy') return { card: p.cards[Math.floor(rng() * p.cards.length)], chip: chips[Math.floor(rng() * chips.length)] };
  const hard = diff === 'hard';
  let best = null;
  for (const card of p.cards)
    for (const chip of chips) {
      let s;
      if (chip === RAINBOW) {
        // 레인보우: 가장 안전한 곳을 고를 수 있음 → 위험이 크고 남은 라운드가 적을수록 쓸 만함
        const worst = Math.min(...COLORS.map((c) => riskOf(g.stands[c], card)));
        const left = g.rounds - g.round + 1;
        s = worst * 3 + (left > 2 ? 1.5 : 0);
      } else {
        const st = g.stands[chip];
        const r = riskOf(st, card);
        s = r * 3 + (sumOf(st) + card >= LIMIT ? 1 : 0);
        // 큰 숫자는 안전할 때 버려 두면 나중이 편함, 작은 숫자는 아껴 둠
        if (!r) s -= card * 0.15;
      }
      s += rng() * (hard ? 0.3 : 0.8);
      if (!best || s < best.s) best = { card, chip, s };
    }
  return { card: best.card, chip: best.chip };
}

/** 놓기 고르기: { pass: true } 또는 { color } */
export function botPlaceChoice(g, seat, diff = 'normal') {
  const sub = g.subs[seat];
  const hard = diff === 'hard';
  const color = sub.chip === RAINBOW ? rainbowColor(g, sub.card) : sub.chip;
  if (diff === 'easy' || !canPass(g, seat)) return { color };
  const pen = riskOf(g.stands[color], sub.card);
  const behind = g.queue.length - 1; // 내 뒤에 아직 놓을 사람
  if (!hard) return pen > 0 && behind > 0 ? { pass: true } : { color };
  // 어려움: 패스하면 남은 일반 배치가 끝난 뒤 내가 가장 먼저 놓음 → 그때 받침대를 계산해 비교
  if (behind <= 0) return { color };
  const st = { R: g.stands.R.slice(), G: g.stands.G.slice(), B: g.stands.B.slice() };
  for (const s2 of g.queue.slice(1)) {
    const o = g.subs[s2];
    const c2 = o.chip === RAINBOW ? rainbowColor({ stands: st }, o.card) : o.chip;
    if (sumOf(st[c2]) + o.card >= LIMIT) st[c2] = [o.card];
    else st[c2].push(o.card);
  }
  const later = sub.chip === RAINBOW ? riskOf(st[rainbowColor({ stands: st }, sub.card)], sub.card) : riskOf(st[sub.chip], sub.card);
  return later < pen ? { pass: true } : { color };
}

/** 봇(또는 자리 비운 사람 대신) 한 수 */
export function botStep(g, seat, diff = 'normal', rng = Math.random) {
  if (g.phase === 'submit') {
    if (g.subs[seat]) return [];
    const c = botSubmitChoice(g, seat, diff, rng);
    return submit(g, seat, c.card, c.chip);
  }
  if (g.phase === 'place' && g.turn === seat) {
    const c = botPlaceChoice(g, seat, diff);
    return c.pass ? pass(g, seat) : place(g, seat, c.color);
  }
  return [];
}

// ---------------- 자가 테스트 ----------------
export function runSelfTests(log = true) {
  const results = [];
  const ok = (name, v) => results.push({ name, pass: !!v });
  const throws = (fn) => {
    try {
      fn();
    } catch {
      return true;
    }
    return false;
  };
  ok('3~7명만', throws(() => newGame(2)) && throws(() => newGame(8)) && !throws(() => newGame(7)));
  const g = newGame(5);
  ok('카드 0~6, 칩 빨2·초2·파2·레1, 첫 선은 0번(나)', g.players.every((p) => p.cards.join() === '0,1,2,3,4,5,6' && p.chips.R === 2 && p.chips.G === 2 && p.chips.B === 2 && p.chips.W === 1) && g.lead === 0);
  ok('없는 칩은 못 냄', throws(() => submit(g, 0, 3, 'X')));
  submit(g, 0, 3, 'R');
  ok('한 라운드에 두 번 못 냄', throws(() => submit(g, 0, 4, 'G')));
  const v1 = publicView(g, 1);
  ok('공개 전 남이 낸 것은 안 보임', v1.players[0].sub === null && v1.players[0].cards.length === 7 && v1.players[0].chips.R === 2 && publicView(g, 0).players[0].sub.card === 3);

  // 배치 순서: 레인보우 → 숫자 큰 순 → 선부터 자리 순서
  const o = newGame(5, { lead: 3 });
  o.subs = [
    { card: 5, chip: 'R' },
    { card: 2, chip: 'W' },
    { card: 5, chip: 'G' },
    { card: 6, chip: 'B' },
    { card: 5, chip: 'B' },
  ];
  ok('배치 순서: 레인보우 → 큰 숫자 → 선(3)부터 오른쪽', placeOrder(o).join() === '1,3,4,0,2');
  o.subs[2] = { card: 4, chip: 'W' };
  ok('레인보우끼리는 숫자 큰 사람 먼저', placeOrder(o)[0] === 2 && placeOrder(o)[1] === 1);

  // 벌점: 합 13 이상이면 원래 바위 개수만큼, 새 바위만 남음
  const p = newGame(3);
  p.stands.R = [6, 0, 5];
  p.phase = 'place';
  p.subs = [{ card: 2, chip: 'R' }, { card: 1, chip: 'G' }, { card: 0, chip: 'B' }];
  p.queue = [0, 1, 2];
  p.turn = 0;
  const e1 = place(p, 0, null);
  ok('합 13 → 원래 바위 3개(0 포함)만큼 벌점, 새 바위만 남음', e1[0].burst && e1[0].penalty === 3 && p.players[0].penalty === 3 && p.stands.R.join() === '2' && p.players[0].lastPenaltyOrder === 1);
  ok('합 12 이하는 그대로 쌓임', (() => {
    const t = newGame(3);
    t.stands.G = [6, 5];
    t.phase = 'place';
    t.subs = [{ card: 1, chip: 'G' }, { card: 0, chip: 'R' }, { card: 0, chip: 'B' }];
    t.queue = [0, 1, 2];
    t.turn = 0;
    place(t, 0);
    return t.stands.G.join() === '6,5,1' && t.players[0].penalty === 0;
  })());

  // 레인보우는 놓을 때 색을 고름
  const r = newGame(3);
  r.phase = 'place';
  r.subs = [{ card: 4, chip: 'W' }, { card: 1, chip: 'G' }, { card: 0, chip: 'B' }];
  r.queue = [0, 1, 2];
  r.turn = 0;
  ok('레인보우는 색을 안 고르면 못 놓음', throws(() => place(r, 0)));
  place(r, 0, 'B');
  ok('레인보우: 고른 색 받침대에', r.stands.B.join() === '4');

  // 패스: 일반 배치 뒤 패스한 순서의 역순, 다시 패스 불가
  const q = newGame(4);
  for (let s = 0; s < 4; s++) submit(q, s, [6, 5, 4, 3][s], 'R');
  ok('모두 내면 공개 → 배치 단계, 큰 숫자부터', q.phase === 'place' && q.queue.join() === '0,1,2,3' && q.turn === 0);
  pass(q, 0);
  ok('패스는 한 번만', q.turn === 1);
  pass(q, 1);
  place(q, 2);
  place(q, 3);
  ok('일반 배치 뒤 마지막에 패스한 사람부터', q.stage === 'passback' && q.turn === 1);
  ok('역순 배치 때는 다시 패스 못 함', throws(() => pass(q, 1)));
  place(q, 1);
  ok('그다음 먼저 패스한 사람', q.turn === 0);
  place(q, 0);
  ok('라운드 끝: 마지막 벌점 받은 사람이 다음 선', q.phase === 'submit' && q.round === 2 && q.lead === q.history[0].lastPenalized && q.history[0].lastPenalized >= 0);

  // 벌점 없는 라운드는 선 유지
  const k = newGame(3, { lead: 1 });
  for (let s = 0; s < 3; s++) submit(k, s, 0, ['R', 'G', 'B'][s]);
  while (k.phase === 'place') place(k, k.turn);
  ok('벌점 없는 라운드는 선 그대로', k.lead === 1 && k.round === 2);

  // 14라운드: 7라운드 뒤 카드·칩을 다시 받음 (받침대·벌점은 그대로)
  const t = newGame(3, { rounds: 14 });
  let guard = 0;
  while (t.round <= 7 && t.phase !== 'over' && guard++ < 200) {
    if (t.phase === 'submit') for (let s = 0; s < 3; s++) botStep(t, s, 'normal');
    else botStep(t, t.turn, 'normal');
  }
  ok('14라운드: 8라운드에 카드·칩 다시 받음, 벌점은 그대로', t.round === 8 && t.players.every((x) => x.cards.length === 7 && x.chips.W === 1) && t.history.length === 7);
  const t7 = newGame(3, { rounds: 7 });
  guard = 0;
  while (t7.phase !== 'over' && guard++ < 300) {
    if (t7.phase === 'submit') for (let s = 0; s < 3; s++) botStep(t7, s, 'hard');
    else botStep(t7, t7.turn, 'hard');
  }
  ok('7라운드 게임은 7라운드 뒤 끝 (다시 안 받음)', t7.phase === 'over' && t7.history.length === 7 && t7.players.every((x) => x.cards.length === 0));

  // 순위·별·탈락
  const f = newGame(7);
  const pen = [0, 0, 2, 2, 3, 5, 5];
  const last = [0, 0, 3, 6, 4, 7, 7];
  f.players.forEach((x, i) => {
    x.penalty = pen[i];
    x.lastPenaltyOrder = last[i];
  });
  const fe = [];
  finish(f, fe);
  ok('벌점 같으면 더 최근에 받은 사람이 아래', f.ranks[2] === 3 && f.ranks[3] === 4);
  ok('완전히 같으면 공동 순위 (다른 기준 없음)', f.ranks[0] === 1 && f.ranks[1] === 1 && f.ranks[5] === 6 && f.ranks[6] === 6);
  ok('공동 1위 2명 → 별 4/2 = 2개씩', f.stars[0] === 2 && f.stars[1] === 2 && f.stars[2] === 0);
  ok('6·7위 탈락 (공동 6위 모두)', f.out[5] && f.out[6] && !f.out[4]);
  const f3 = newGame(3);
  f3.players.forEach((x) => (x.penalty = 0));
  finish(f3, []);
  ok('공동 1위 3명 → 별 1개씩 (나머지 버림)', f3.stars.every((s) => s === 1) && f3.out.every((x) => !x));

  // 봇끼리 끝까지
  let ended = 0;
  for (let i = 0; i < 20; i++) {
    const b = newGame([3, 5, 7][i % 3], { rounds: i % 2 ? 14 : 7 });
    let gd = 0;
    while (b.phase !== 'over' && gd++ < 2000) {
      if (b.phase === 'submit') for (let s = 0; s < b.n; s++) botStep(b, s, ['easy', 'normal', 'hard'][(s + i) % 3]);
      else botStep(b, b.turn, ['easy', 'normal', 'hard'][(b.turn + i) % 3]);
    }
    if (b.phase === 'over') ended++;
  }
  ok('봇끼리 20판 모두 끝남', ended === 20);

  const passed = results.filter((x) => x.pass).length;
  if (log) console.table(results);
  return { passed, total: results.length, results };
}
