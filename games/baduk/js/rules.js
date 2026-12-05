// 바둑 — 규칙 엔진 + 봇 (브라우저와 서버가 같이 씀)
// 판: 길이 n*n 배열, 0 빈칸 · 1 흑 · 2 백. 흑이 먼저. 판 크기 9·13·19.
// 기본 규칙: 따내기, 자충수 금지, 패(바로 되따내기 금지), 둘 다 연달아 쉬면 끝.
// 계가: 중국식 집계산(내 돌 + 내 돌로만 둘러싼 빈 곳) + 백 덤 6.5집.
//       끝난 뒤 죽은 돌은 서로 눌러 표시(사석 정리)하고 확정.

export const BLACK = 1;
export const WHITE = 2;
export const COLOR_NAME = { 1: '흑', 2: '백' };
export const SIZES = [9, 13, 19];
export const KOMI = 6.5;
export const other = (p) => 3 - p;

export function newGame(n = 9) {
  if (!SIZES.includes(n)) n = 9;
  return {
    n,
    board: new Array(n * n).fill(0),
    turn: BLACK,
    ko: -1, // 지금 둘 수 없는 패 자리
    last: -1, // 마지막 수 (-1 = 쉼 또는 없음)
    passes: 0,
    moves: 0,
    captures: { 1: 0, 2: 0 }, // 그 색이 따낸 돌 수
    phase: 'play', // play → score(사석 정리) → over
    dead: [], // 죽은 돌로 표시한 자리
    agree: { 1: false, 2: false },
    over: false,
    winner: 0,
    reason: '',
    score: null,
  };
}

export function neighbors(n, i) {
  const r = Math.floor(i / n);
  const c = i % n;
  const out = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
}

/** i가 속한 돌 무리와 그 활로 */
export function group(b, n, i) {
  const color = b[i];
  const stones = [i];
  const seen = new Set(stones);
  const libs = new Set();
  for (let k = 0; k < stones.length; k++) {
    for (const j of neighbors(n, stones[k])) {
      if (seen.has(j)) continue;
      if (b[j] === 0) libs.add(j);
      else if (b[j] === color) {
        seen.add(j);
        stones.push(j);
      }
    }
  }
  return { stones, libs };
}

/** 판에 p가 i에 두면 어떻게 되는지 (못 두면 null) → { board, captured: [...] } */
export function tryPlay(b, n, p, i, ko = -1) {
  if (i < 0 || i >= n * n || b[i] !== 0 || i === ko) return null;
  const nb = b.slice();
  nb[i] = p;
  const captured = [];
  for (const j of neighbors(n, i)) {
    if (nb[j] !== other(p)) continue;
    const g = group(nb, n, j);
    if (g.libs.size === 0) for (const s of g.stones) if (nb[s]) {
      nb[s] = 0;
      captured.push(s);
    }
  }
  if (group(nb, n, i).libs.size === 0) return null; // 자충수
  return { board: nb, captured };
}

export function whyIllegal(g, i) {
  if (g.board[i] !== 0) return '이미 돌이 있어요.';
  if (i === g.ko) return '패예요. 다른 곳에 한 번 두고 와야 되따낼 수 있어요.';
  return '스스로 활로가 없어지는 자리(자충수)에는 둘 수 없어요.';
}

export function legalMoves(g, p = g.turn) {
  const out = [];
  for (let i = 0; i < g.n * g.n; i++) if (g.board[i] === 0 && tryPlay(g.board, g.n, p, i, g.ko)) out.push(i);
  return out;
}

/** 두기 (i = -1 이면 쉼) */
export function play(g, p, i) {
  if (g.over || g.phase !== 'play') throw new Error('지금은 둘 수 없어요.');
  if (p !== g.turn) throw new Error('지금은 상대 차례예요.');
  if (i < 0) {
    g.passes++;
    g.last = -1;
    g.ko = -1;
    g.moves++;
    g.turn = other(p);
    if (g.passes >= 2) {
      g.phase = 'score';
      g.dead = guessDead(g);
      g.agree = { 1: false, 2: false };
    }
    return { pass: true, captured: [] };
  }
  const r = tryPlay(g.board, g.n, p, i, g.ko);
  if (!r) throw new Error(whyIllegal(g, i));
  g.board = r.board;
  g.captures[p] += r.captured.length;
  // 패: 한 점을 따내고 그 돌이 바로 한 점짜리로 단수면, 상대는 그 자리에 바로 못 둠
  g.ko = -1;
  if (r.captured.length === 1) {
    const mine = group(g.board, g.n, i);
    if (mine.stones.length === 1 && mine.libs.size === 1) g.ko = r.captured[0];
  }
  g.last = i;
  g.passes = 0;
  g.moves++;
  g.turn = other(p);
  return { pass: false, captured: r.captured };
}

export function resign(g, p) {
  if (g.over) throw new Error('이미 끝난 판이에요.');
  g.over = true;
  g.phase = 'over';
  g.winner = other(p);
  g.reason = 'resign';
}

// ---------- 계가 ----------
/** 죽은 돌 표시 한 번 누르기: 그 무리 전체를 켜고 끄기 */
export function toggleDead(g, i) {
  if (g.phase !== 'score') throw new Error('지금은 사석 정리 시간이 아니에요.');
  if (!g.board[i]) return;
  const { stones } = group(g.board, g.n, i);
  const set = new Set(g.dead);
  const turnOn = !set.has(i);
  for (const s of stones) turnOn ? set.add(s) : set.delete(s);
  g.dead = [...set];
  g.agree = { 1: false, 2: false };
}

/** 계속 두기 (사석 정리 중 마음이 바뀌면) */
export function resume(g) {
  if (g.phase !== 'score') return;
  g.phase = 'play';
  g.passes = 0;
  g.dead = [];
  g.agree = { 1: false, 2: false };
}

/** 집 계산: 죽은 돌을 빼고 빈 곳을 칠함 → { black, white, area: [] (0/1/2) } */
export function score(g, dead = g.dead) {
  const n = g.n;
  const b = g.board.slice();
  const deadSet = new Set(dead);
  for (const d of deadSet) b[d] = 0;
  const area = new Array(n * n).fill(0);
  const seen = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) {
    if (b[i]) {
      area[i] = b[i];
      continue;
    }
    if (seen[i]) continue;
    const region = [i];
    seen[i] = 1;
    const border = new Set();
    for (let k = 0; k < region.length; k++)
      for (const j of neighbors(n, region[k])) {
        if (b[j]) border.add(b[j]);
        else if (!seen[j]) {
          seen[j] = 1;
          region.push(j);
        }
      }
    if (border.size === 1) {
      const owner = [...border][0];
      for (const r of region) area[r] = owner;
    }
  }
  let black = 0;
  let white = 0;
  for (const a of area) {
    if (a === 1) black++;
    else if (a === 2) white++;
  }
  return { black, white: white + KOMI, area, deadBlack: dead.filter((d) => g.board[d] === 1).length, deadWhite: dead.filter((d) => g.board[d] === 2).length };
}

/** 사석 정리 확인. 둘 다 누르면 끝 */
export function agree(g, p) {
  if (g.phase !== 'score') throw new Error('지금은 계가 시간이 아니에요.');
  g.agree[p] = true;
  if (g.agree[1] && g.agree[2]) finishScore(g);
}

export function finishScore(g) {
  const s = score(g);
  g.score = { black: s.black, white: s.white };
  g.winner = s.black > s.white ? BLACK : WHITE;
  g.phase = 'over';
  g.over = true;
  g.reason = 'score';
}

/** 죽은 돌 짐작: 활로가 하나뿐이고, 상대 집 안에 갇힌 작은 무리 (봇·처음 제안용, 사람이 고칠 수 있음) */
export function guessDead(g) {
  const n = g.n;
  const b = g.board;
  const dead = [];
  const seen = new Set();
  // 간단한 기준: 상대가 그 무리 주변 빈칸을 모두 둘러싸고 있고, 무리 크기가 작으며 눈이 없음
  for (let i = 0; i < n * n; i++) {
    if (!b[i] || seen.has(i)) continue;
    const gr = group(b, n, i);
    gr.stones.forEach((s) => seen.add(s));
    if (gr.stones.length > 6) continue;
    // 빈칸 쪽으로 퍼져 나가 만나는 돌 색
    const reach = new Set();
    const q = [...gr.libs];
    const vis = new Set(q);
    let room = 0;
    for (let k = 0; k < q.length && room < 12; k++) {
      room++;
      for (const j of neighbors(n, q[k])) {
        if (b[j]) {
          if (b[j] !== b[i]) reach.add(j);
        } else if (!vis.has(j)) {
          vis.add(j);
          q.push(j);
        }
      }
    }
    const enemyArea = room < 12 && vis.size <= 6 && gr.libs.size <= 2 && reach.size > 0;
    if (enemyArea) {
      // 주변 빈칸이 모두 상대 돌에만 닿을 때
      let onlyEnemy = true;
      for (const v of vis) for (const j of neighbors(n, v)) if (b[j] === b[i] && !gr.stones.includes(j)) onlyEnemy = false;
      if (onlyEnemy) dead.push(...gr.stones);
    }
  }
  return dead;
}

// ---------- 봇 ----------
// easy: 따낼 수 있으면 따내고, 아니면 아무 데나 (자기 눈은 안 메움)
// normal: 따내기·단수 피하기·단수 치기·자리 점수
// hard: normal 점수로 고른 후보를 한 수 더 읽어 상대 대응까지 봄
function isEye(b, n, i, p) {
  if (b[i] !== 0) return false;
  for (const j of neighbors(n, i)) if (b[j] !== p) return false;
  const r = Math.floor(i / n);
  const c = i % n;
  let bad = 0;
  let edge = false;
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const y = r + dr;
    const x = c + dc;
    if (y < 0 || y >= n || x < 0 || x >= n) {
      edge = true;
      continue;
    }
    if (b[y * n + x] === other(p)) bad++;
  }
  return edge ? bad === 0 : bad <= 1;
}

function posValue(n, i) {
  const r = Math.floor(i / n);
  const c = i % n;
  const d = Math.min(r, c, n - 1 - r, n - 1 - c);
  // 3선·4선이 좋고, 1선은 나쁨
  return [-14, -4, 6, 5, 2][Math.min(d, 4)] + (n === 9 && d === 4 ? 3 : 0);
}

function moveScore(g, p, i, r) {
  const n = g.n;
  let s = posValue(n, i);
  s += r.captured.length * 30;
  const me = group(r.board, n, i);
  if (me.libs.size === 1) s -= 40 + me.stones.length * 10; // 스스로 단수
  else if (me.libs.size === 2) s -= 4;
  // 원래 단수였던 내 무리를 살렸는지
  for (const j of neighbors(n, i)) {
    if (g.board[j] === p && group(g.board, n, j).libs.size === 1 && me.libs.size > 1) s += 25 + me.stones.length * 6;
    if (r.board[j] === other(p)) {
      const lib = group(r.board, n, j).libs.size;
      if (lib === 1) s += 14; // 단수 치기
      else if (lib === 2) s += 3;
    }
  }
  // 이웃에 아무것도 없는 외딴 곳은 초반엔 좋고, 상대 돌에 붙이는 건 약간 적극적으로
  const near = neighbors(n, i).filter((j) => g.board[j]).length;
  if (g.moves < n && near) s -= 3;
  return s;
}

function candidates(g, p) {
  const out = [];
  // 이미 내 집(내 돌로만 둘러싼 빈 곳)을 메우는 건 손해, 상대 집 깊숙이 들어가는 것도 대개 손해
  const area = g.moves > g.n ? score(g, []).area : null;
  for (let i = 0; i < g.n * g.n; i++) {
    if (g.board[i] !== 0 || isEye(g.board, g.n, i, p)) continue;
    const r = tryPlay(g.board, g.n, p, i, g.ko);
    if (!r) continue;
    let s = moveScore(g, p, i, r);
    if (area && !r.captured.length) {
      const atari = neighbors(g.n, i).some((j) => r.board[j] === other(p) && group(r.board, g.n, j).libs.size === 1);
      if (area[i] === p && !atari) s -= 30;
      else if (area[i] === other(p) && !atari) s -= 12;
    }
    out.push({ i, r, s });
  }
  return out.sort((a, b) => b.s - a.s);
}

/** 봇의 수 (-1 = 쉼) */
export function bestMove(g, difficulty = 'normal') {
  const p = g.turn;
  if (g.phase !== 'play') return -1;
  // 상대가 쉬었고 둘 곳이 마땅치 않으면 같이 쉼
  const cands = candidates(g, p);
  if (!cands.length) return -1;
  if (difficulty === 'easy') {
    const cap = cands.find((c) => c.r.captured.length);
    if (cap && Math.random() < 0.7) return cap.i;
    const ok = cands.filter((c) => c.s > -30);
    if (!ok.length) return -1;
    return ok[Math.floor(Math.random() * ok.length)].i;
  }
  const top = cands[0];
  if (top.s < -8 && g.passes > 0) return -1; // 좋은 수가 없으면 따라 쉼
  if (top.s < -20) return -1;
  if (difficulty === 'normal') {
    const pool = cands.filter((c) => c.s >= top.s - 3).slice(0, 4);
    return pool[Math.floor(Math.random() * pool.length)].i;
  }
  // hard: 상위 후보마다 상대의 가장 좋은 응수를 빼서 비교
  let best = top.i;
  let bestV = -Infinity;
  for (const c of cands.slice(0, 10)) {
    const ng = { ...g, board: c.r.board, ko: -1, moves: g.moves + 1 };
    const opp = candidates(ng, other(p));
    const reply = opp.length ? opp[0].s : 0;
    const v = c.s - reply * 0.7 + Math.random();
    if (v > bestV) {
      bestV = v;
      best = c.i;
    }
  }
  return best;
}

export const pointName = (n, i) => 'ABCDEFGHJKLMNOPQRST'[i % n] + (n - Math.floor(i / n));

// ---------- 자가 테스트 ----------
export function runSelfTests() {
  const results = [];
  const ok = (name, cond) => results.push({ name, pass: !!cond });
  const g = newGame(9);
  ok('9줄 판 81칸', g.board.length === 81);
  ok('처음엔 81곳 모두 둘 수 있음', legalMoves(g).length === 81);
  // 따내기: 백 한 점(1,1)=10 을 흑 네 점으로 둘러쌈
  const c = newGame(9);
  play(c, BLACK, 1);
  play(c, WHITE, 10);
  play(c, BLACK, 9);
  play(c, WHITE, 40);
  play(c, BLACK, 11);
  play(c, WHITE, 50);
  const r = play(c, BLACK, 19);
  ok('네 방향을 막으면 따냄', r.captured.length === 1 && c.board[10] === 0 && c.captures[BLACK] === 1);
  // 자충수
  ok('따낸 자리에 백이 다시 두는 건 자충수', !tryPlay(c.board, 9, WHITE, 10, -1));
  // 귀의 자충수
  const s = newGame(9);
  s.board[1] = BLACK;
  s.board[9] = BLACK;
  ok('귀 자충수 금지', !tryPlay(s.board, 9, WHITE, 0, -1));
  // 패
  const k = newGame(9);
  // 흑: 1, 9, 19(아래) 백: 2, 10의 오른쪽 11, 20 → 단순 패 모양 만들기
  // 흑 (0,1)=1 (1,0)=9 (2,1)=19 ; 백 (0,2)=2 (1,3)=12 (2,2)=20 ; 백 (1,1)=10 ; 흑이 (1,2)=11 에 두어 10 따냄
  k.board[1] = BLACK;
  k.board[9] = BLACK;
  k.board[19] = BLACK;
  k.board[2] = WHITE;
  k.board[12] = WHITE;
  k.board[20] = WHITE;
  k.board[10] = WHITE;
  const kr = play(k, BLACK, 11);
  ok('패 모양: 한 점 따냄', kr.captured.length === 1 && kr.captured[0] === 10);
  ok('바로 되따낼 수 없음(패)', k.ko === 10 && !legalMoves(k).includes(10));
  play(k, WHITE, 60);
  play(k, BLACK, 70);
  ok('한 수 쉬고 오면 되따낼 수 있음', legalMoves(k).includes(10));
  // 두 번 쉬면 계가
  const e = newGame(9);
  play(e, BLACK, -1);
  play(e, WHITE, -1);
  ok('둘 다 쉬면 사석 정리', e.phase === 'score');
  agree(e, BLACK);
  agree(e, WHITE);
  ok('빈 판은 덤으로 백 승', e.over && e.winner === WHITE && e.score.white === 6.5);
  // 집 세기: 흑이 왼쪽 세 줄 벽
  const t = newGame(9);
  for (let rr = 0; rr < 9; rr++) t.board[rr * 9 + 2] = BLACK;
  for (let rr = 0; rr < 9; rr++) t.board[rr * 9 + 3] = WHITE;
  const sc = score(t, []);
  ok('흑 27집(돌 9 + 빈 곳 18), 백 54 + 6.5', sc.black === 27 && sc.white === 60.5);
  // 죽은 돌 표시
  t.phase = 'score';
  t.board[0] = WHITE;
  toggleDead(t, 0);
  ok('죽은 돌 표시하면 흑 집으로', score(t).black === 27);
  // 봇: 단수 걸린 돌을 따냄
  const b = newGame(9);
  b.board[40] = WHITE;
  b.board[31] = BLACK;
  b.board[39] = BLACK;
  b.board[41] = BLACK;
  ok('보통 봇은 단수된 돌을 따냄', bestMove(b, 'normal') === 49);
  // 무작위 판 끝까지
  let bad = 0;
  for (let rep = 0; rep < 20; rep++) {
    const x = newGame(9);
    let guard = 0;
    while (x.phase === 'play' && guard++ < 300) {
      const m = bestMove(x, ['easy', 'normal', 'hard'][rep % 3]);
      if (m >= 0 && !legalMoves(x).includes(m)) bad++;
      play(x, x.turn, m);
    }
    if (x.phase !== 'score') bad++;
  }
  ok('봇끼리 20판 끝까지 오류 없음', bad === 0);
  const passed = results.filter((x) => x.pass).length;
  if (typeof console !== 'undefined') console.table?.(results);
  return { passed, total: results.length, results };
}
