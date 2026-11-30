// 열셋 저울 — 규칙 엔진 (브라우저·서버 공용, 순수 함수)
// 모두 1~13 카드를 한 장씩 들고 시작. 매 라운드 저울 무게 카드가 공개되고, 모두 몰래 한 장을 낸 뒤 동시에 공개.
// 같은 수끼리는 지워짐. 남은 카드 합이 13 이하면 '버팀' → 가장 큰 수가 무게만큼 얻고, 넘으면 '기울어짐' → 가장 큰 수가 무게만큼 잃음.
// 13라운드 뒤 점수가 가장 높은 사람이 승리 (같으면 버팀으로 얻은 횟수, 그래도 같으면 공동 승리)

export const LIMIT = 13;
export const CARDS = Array.from({ length: 13 }, (_, i) => i + 1);
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;

function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newGame(n, rng = Math.random) {
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new Error(`${MIN_PLAYERS}~${MAX_PLAYERS}명만 할 수 있어요.`);
  const weights = shuffle(CARDS.slice(), rng);
  return {
    n,
    round: 1,
    weights, // weights[round-1]이 이번 무게. 앞으로 나올 무게는 publicView에서 숨김
    phase: 'play', // play | over
    players: Array.from({ length: n }, () => ({ hand: CARDS.slice(), score: 0, wins: 0 })),
    plays: Array(n).fill(null),
    history: [],
    winners: [],
  };
}

export const weightOf = (g) => g.weights[g.round - 1];

/** 낸 카드들을 판정 (같은 수 지우기 → 합 → 가장 큰 수) */
export function judge(plays, weight) {
  const count = {};
  plays.forEach((c) => (count[c] = (count[c] || 0) + 1));
  const alive = plays.map((c) => count[c] === 1);
  const sum = plays.reduce((s, c, i) => s + (alive[i] ? c : 0), 0);
  let top = -1;
  plays.forEach((c, i) => {
    if (alive[i] && (top < 0 || c > plays[top])) top = i;
  });
  const held = sum <= LIMIT;
  const delta = top < 0 ? 0 : held ? weight : -weight;
  return { alive, sum, held, top, delta };
}

/** 한 장 내기. 모두 냈으면 판정까지 하고 이벤트 목록을 돌려줌 */
export function play(g, seat, card) {
  if (g.phase !== 'play') throw new Error('게임이 끝났어요.');
  if (!(seat >= 0 && seat < g.n)) throw new Error('자리가 없어요.');
  if (g.plays[seat] != null) throw new Error('이번 라운드에는 벌써 냈어요.');
  card = Number(card);
  const p = g.players[seat];
  const i = p.hand.indexOf(card);
  if (i < 0) throw new Error('그 카드는 없어요.');
  p.hand.splice(i, 1);
  g.plays[seat] = card;
  const evs = [{ type: 'played', seat, round: g.round }];
  if (g.plays.every((c) => c != null)) evs.push(resolve(g));
  return evs;
}

function resolve(g) {
  const weight = weightOf(g);
  const plays = g.plays.slice();
  const r = judge(plays, weight);
  if (r.top >= 0) {
    g.players[r.top].score += r.delta;
    if (r.held) g.players[r.top].wins++;
  }
  const rec = { round: g.round, weight, plays, alive: r.alive, sum: r.sum, held: r.held, top: r.top, delta: r.delta };
  g.history.push(rec);
  g.plays = Array(g.n).fill(null);
  if (g.round >= 13) {
    g.phase = 'over';
    g.ranking = ranking(g);
    const best = g.ranking[0];
    g.winners = g.ranking.filter((s) => cmp(g, s, best) === 0);
  } else g.round++;
  return Object.assign({ type: 'reveal' }, rec, { over: g.phase === 'over' });
}

const cmp = (g, a, b) => g.players[b].score - g.players[a].score || g.players[b].wins - g.players[a].wins;
export function ranking(g) {
  return Array.from({ length: g.n }, (_, i) => i).sort((a, b) => cmp(g, a, b) || a - b);
}

/** 화면용 상태: 남이 이번에 낸 카드와 앞으로 나올 무게는 숨김. 손패는 낸 카드가 모두 공개되므로 보여도 됨 */
export function publicView(g, mySeat) {
  return {
    n: g.n,
    round: g.round,
    weight: weightOf(g),
    weightsLeft: 13 - g.round + (g.phase === 'over' ? 0 : 1),
    phase: g.phase,
    players: g.players.map((p, i) => ({ hand: i === mySeat ? p.hand.slice() : publicHand(g, i), score: p.score, wins: p.wins, played: g.plays[i] != null })),
    myPlay: mySeat >= 0 ? g.plays[mySeat] : null,
    history: g.history.slice(),
    winners: g.winners.slice(),
    ranking: g.ranking ? g.ranking.slice() : null,
  };
}

// ---------------- 봇 ----------------
// 한 판에 모든 카드를 한 번씩, 모든 무게를 한 번씩 쓰므로 '어느 카드를 어느 무게에 쓸지' 짝짓기 게임이에요.
// 카드 c의 힘 f(c) = (그 카드로 버팀 1등 할 확률) − (기울어짐 1등 할 확률). 이번 점수 기댓값 = 무게 × f(c)
// 무게 × 힘의 합을 가장 크게 하려면 힘 순위와 무게 순위를 맞춰 짝지으면 됨 (재배열 부등식)
// 쉬움: 무작위 / 보통: 상대 카드를 1~13 아무거나로 보고 순위 짝짓기(가끔 한 칸 비틀어 덜 뻔하게)
// 어려움: 상대가 남긴 카드를 기억하고, 상대가 '보통'처럼 낼 카드까지 예상해 힘을 다시 계산

// 상대 카드를 1~13 고르게 볼 때의 f(c) — 인원별로 모두 세어 미리 계산해 둔 값 (서버에서 매번 셀 필요 없음)
const F_UNIFORM = {
  2: [0, 0.0769, 0.1538, 0.2308, 0.3077, 0.3846, 0.4615, 0.2308, 0, -0.2308, -0.4615, -0.6923, -0.9231],
  3: [0.071, 0.071, 0.0828, 0.1065, 0.142, 0.142, 0.0355, -0.0828, -0.213, -0.3314, -0.4615, -0.5799, -0.7101],
  4: [0.0055, 0.0205, 0.0355, 0.0533, 0.071, 0.0642, 0.0464, -0.0451, -0.1475, -0.269, -0.4124, -0.5803, -0.7756],
  5: [0.0143, 0.0158, 0.0216, 0.0315, 0.0448, 0.043, -0.0017, -0.0651, -0.1454, -0.2391, -0.3605, -0.508, -0.6975],
};

/** 남이 볼 수 있는 손패: 이번 라운드에 이미 냈어도 공개 전까지는 그 카드를 손패에 넣어 보여 줌 (무엇을 냈는지 새지 않게) */
export function publicHand(g, i) {
  const h = g.players[i].hand;
  return g.plays[i] != null ? h.concat([g.plays[i]]).sort((a, b) => a - b) : h.slice();
}

/** 카드 c의 힘을 상대 카드 후보(pools)에서 뽑아 어림 */
export function strength(card, pools, samples, rng) {
  let total = 0;
  for (let t = 0; t < samples; t++) {
    const plays = [card];
    for (const pool of pools) plays.push(pool[Math.floor(rng() * pool.length)]);
    const r = judge(plays, 1);
    if (r.top === 0) total += r.delta;
  }
  return total / samples;
}

/** 힘 순위와 남은 무게 순위를 맞춰 이번 무게에 짝지은 카드 */
function rankPick(g, hand, power, jitter, rng) {
  const order = hand.map((c, i) => ({ c, f: power[i] })).sort((a, b) => a.f - b.f || a.c - b.c);
  const ws = CARDS.filter((w) => !g.history.some((h) => h.weight === w));
  let idx = ws.indexOf(weightOf(g));
  if (jitter && rng() < jitter) idx += rng() < 0.5 ? -1 : 1;
  return order[Math.max(0, Math.min(order.length - 1, idx))].c;
}

function normalPick(g, seat, jitter, rng) {
  const hand = publicHand(g, seat);
  return rankPick(g, hand, hand.map((c) => F_UNIFORM[g.n][c - 1]), jitter, rng);
}

export function botChoice(g, seat, difficulty = 'normal', rng = Math.random) {
  const hand = g.players[seat].hand;
  if (!hand.length) throw new Error('낼 카드가 없어요.');
  if (difficulty === 'easy' || hand.length === 1) return hand[Math.floor(rng() * hand.length)];
  if (difficulty === 'normal') return normalPick(g, seat, 0.5, rng);
  // 어려움: 상대마다 '남긴 카드 + 보통처럼 낼 것 같은 카드(반쯤 더 무겁게)'에서 뽑아 힘을 다시 계산
  const pools = g.players
    .map((_, i) => i)
    .filter((i) => i !== seat)
    .map((i) => {
      const h = publicHand(g, i);
      return h.concat(Array(h.length).fill(normalPick(g, i, 0, rng)));
    });
  return rankPick(g, hand, hand.map((c) => strength(c, pools, 300, rng)), 0, rng);
}

export function botStep(g, seat, difficulty, rng = Math.random) {
  return play(g, seat, botChoice(g, seat, difficulty, rng));
}

// ---------------- 자가 테스트 ----------------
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
  let j = judge([3, 5, 2], 7);
  ok('합 10 → 버팀, 5 낸 사람 +7', j.held && j.sum === 10 && j.top === 1 && j.delta === 7);
  j = judge([9, 6, 1], 4);
  ok('합 16 → 기울어짐, 9 낸 사람 -4', !j.held && j.sum === 16 && j.top === 0 && j.delta === -4);
  j = judge([9, 9, 4], 5);
  ok('같은 수 9끼리 지워짐 → 합 4, 4 낸 사람 +5', j.held && j.sum === 4 && j.top === 2 && j.alive.join() === 'false,false,true');
  j = judge([7, 7], 10);
  ok('모두 지워지면 아무도 안 받음', j.top === -1 && j.delta === 0 && j.sum === 0);
  j = judge([13], 3);
  ok('합 딱 13은 버팀', j.held && j.delta === 3);
  j = judge([13, 1], 3);
  ok('합 14는 기울어짐', !j.held && j.top === 0 && j.delta === -3);

  const seq = [0.1, 0.5, 0.9, 0.3, 0.7];
  let k = 0;
  const rng = () => seq[k++ % seq.length];
  const g = newGame(3, rng);
  ok('무게 카드 13장, 1~13 한 번씩', g.weights.slice().sort((a, b) => a - b).join() === CARDS.join());
  ok('모두 13장씩', g.players.every((p) => p.hand.length === 13));
  ok('2~5명만', throws(() => newGame(1)) && throws(() => newGame(6)) && !throws(() => newGame(5)));
  ok('없는 카드는 못 냄', throws(() => play(g, 0, 14)));
  play(g, 0, 5);
  ok('한 라운드에 두 번 못 냄', throws(() => play(g, 0, 6)));
  const v = publicView(g, 1);
  ok('남이 낸 카드는 안 보임', v.myPlay === null && v.players[0].played && !('plays' in v) && !('weights' in v));
  ok('내 카드는 보임', publicView(g, 0).myPlay === 5);
  ok('낸 사람 손패는 공개 전까지 13장으로 보임', v.players[0].hand.length === 13 && publicView(g, 0).players[0].hand.length === 12);
  play(g, 1, 2);
  const w = weightOf(g);
  const evs = play(g, 2, 3);
  ok('모두 내면 공개 + 판정', evs[1].type === 'reveal' && evs[1].sum === 10 && evs[1].top === 0 && g.players[0].score === w && g.round === 2);
  ok('낸 카드는 다시 못 씀', throws(() => play(g, 0, 5)));

  // 끝까지: 13라운드 뒤 끝나고 승자가 있음
  const h = newGame(4);
  let guard = 0;
  while (h.phase === 'play' && guard++ < 100) for (let s = 0; s < 4; s++) botStep(h, s, ['easy', 'normal', 'hard', 'hard'][s]);
  ok('13라운드 뒤 끝남', h.phase === 'over' && h.history.length === 13 && h.players.every((p) => p.hand.length === 0));
  ok('승자가 1명 이상, 점수가 가장 높음', h.winners.length >= 1 && h.winners.every((s) => h.players[s].score === Math.max(...h.players.map((p) => p.score))));
  ok('봇은 가진 카드만 냄', [0, 1, 2].every(() => {
    const t = newGame(2);
    t.players[0].hand = [4, 9];
    return [4, 9].includes(botChoice(t, 0, 'hard'));
  }));

  const passed = results.filter((r) => r.pass).length;
  if (log) console.table(results);
  return { passed, total: results.length, results };
}
