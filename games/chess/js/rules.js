// 체스 — 규칙 엔진 + 봇 (브라우저와 서버가 같이 씀)
// 판: 길이 64 배열, 0번 = a8(위 왼쪽), 63번 = h1. 말: 'P N B R Q K'(백) / 소문자(흑), 빈칸 ''.
// 기본 규칙 전부: 캐슬링, 앙파상, 승진(퀸·룩·비숍·나이트), 체크메이트, 스테일메이트,
// 50수 규칙, 같은 판 3번, 말 부족 무승부. 백이 먼저.

export const WHITE = 1;
export const BLACK = 2;
export const COLOR_NAME = { 1: '백', 2: '흑' };
export const PIECE_NAME = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' };
export const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

const START = 'rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR';

export const colorOf = (pc) => (!pc ? 0 : pc === pc.toUpperCase() ? WHITE : BLACK);
export const sqName = (i) => 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8));
const rc = (i) => [Math.floor(i / 8), i % 8];
const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

export function newGame() {
  return {
    board: START.split('').map((ch) => (ch === '.' ? '' : ch)),
    turn: WHITE,
    castle: { K: true, Q: true, k: true, q: true },
    ep: -1, // 앙파상으로 잡을 수 있는 칸
    half: 0, // 50수 규칙용
    moves: 0,
    last: null, // { from, to }
    history: [], // 3번 반복 확인용
    log: [], // 기보 (짧은 표기)
    captured: { 1: [], 2: [] }, // 그 색이 잡은 말
    check: false,
    over: false,
    winner: 0,
    reason: '',
  };
}

const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** color 쪽 말이 칸 sq를 공격하는지 */
export function attacked(b, sq, color) {
  const [r, c] = rc(sq);
  const up = color === WHITE;
  // 폰
  const pr = r + (up ? 1 : -1);
  for (const dc of [-1, 1]) if (on(pr, c + dc) && b[pr * 8 + c + dc] === (up ? 'P' : 'p')) return true;
  for (const [dr, dc] of KN) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === (up ? 'N' : 'n')) return true;
  for (const [dr, dc] of KG) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === (up ? 'K' : 'k')) return true;
  const slide = (dirs, kinds) => {
    for (const [dr, dc] of dirs) {
      let y = r + dr;
      let x = c + dc;
      while (on(y, x)) {
        const pc = b[y * 8 + x];
        if (pc) {
          if (colorOf(pc) === color && kinds.includes(pc.toLowerCase())) return true;
          break;
        }
        y += dr;
        x += dc;
      }
    }
    return false;
  };
  return slide(DIAG, 'bq') || slide(ORTH, 'rq');
}

const kingSq = (b, color) => b.indexOf(color === WHITE ? 'K' : 'k');
export const inCheck = (b, color) => attacked(b, kingSq(b, color), 3 - color);

/** 자기 킹 안전은 따지지 않은 움직임 목록 { from, to, promo?, ep?, castle? } */
function pseudo(g, color) {
  const b = g.board;
  const out = [];
  for (let i = 0; i < 64; i++) {
    const pc = b[i];
    if (colorOf(pc) !== color) continue;
    const [r, c] = rc(i);
    const t = pc.toLowerCase();
    const add = (to, extra) => out.push({ from: i, to, ...extra });
    if (t === 'p') {
      const dir = color === WHITE ? -1 : 1;
      const last = color === WHITE ? 0 : 7;
      const push = (to, extra) => {
        if (Math.floor(to / 8) === last) for (const promo of 'qrbn') add(to, { ...extra, promo });
        else add(to, extra);
      };
      if (on(r + dir, c) && !b[(r + dir) * 8 + c]) {
        push((r + dir) * 8 + c);
        const startRow = color === WHITE ? 6 : 1;
        if (r === startRow && !b[(r + 2 * dir) * 8 + c]) add((r + 2 * dir) * 8 + c, { double: true });
      }
      for (const dc of [-1, 1]) {
        if (!on(r + dir, c + dc)) continue;
        const to = (r + dir) * 8 + c + dc;
        if (b[to] && colorOf(b[to]) !== color) push(to);
        else if (to === g.ep) add(to, { ep: true });
      }
    } else if (t === 'n' || t === 'k') {
      for (const [dr, dc] of t === 'n' ? KN : KG) {
        if (!on(r + dr, c + dc)) continue;
        const to = (r + dr) * 8 + c + dc;
        if (colorOf(b[to]) !== color) add(to);
      }
      if (t === 'k') {
        const home = color === WHITE ? 60 : 4;
        const opp = 3 - color;
        if (i === home && !attacked(b, home, opp)) {
          const K = color === WHITE ? 'K' : 'k';
          const Q = color === WHITE ? 'Q' : 'q';
          const rook = color === WHITE ? 'R' : 'r';
          if (g.castle[K] && b[home + 3] === rook && !b[home + 1] && !b[home + 2] && !attacked(b, home + 1, opp) && !attacked(b, home + 2, opp)) add(home + 2, { castle: 'K' });
          if (g.castle[Q] && b[home - 4] === rook && !b[home - 1] && !b[home - 2] && !b[home - 3] && !attacked(b, home - 1, opp) && !attacked(b, home - 2, opp)) add(home - 2, { castle: 'Q' });
        }
      }
    } else {
      const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : DIAG.concat(ORTH);
      for (const [dr, dc] of dirs) {
        let y = r + dr;
        let x = c + dc;
        while (on(y, x)) {
          const to = y * 8 + x;
          if (b[to]) {
            if (colorOf(b[to]) !== color) add(to);
            break;
          }
          add(to);
          y += dr;
          x += dc;
        }
      }
    }
  }
  return out;
}

/** 판만 바꾼 새 판 (킹 안전 검사·봇용) */
function applyBoard(b, m) {
  const nb = b.slice();
  const pc = nb[m.from];
  nb[m.to] = m.promo ? (colorOf(pc) === WHITE ? m.promo.toUpperCase() : m.promo) : pc;
  nb[m.from] = '';
  if (m.ep) nb[m.to + (colorOf(pc) === WHITE ? 8 : -8)] = '';
  if (m.castle === 'K') {
    nb[m.to - 1] = nb[m.to + 1];
    nb[m.to + 1] = '';
  } else if (m.castle === 'Q') {
    nb[m.to + 1] = nb[m.to - 2];
    nb[m.to - 2] = '';
  }
  return nb;
}

/** 진짜 둘 수 있는 수 */
export function legalMoves(g, color = g.turn) {
  return pseudo(g, color).filter((m) => !inCheck(applyBoard(g.board, m), color));
}

const posKey = (g) => g.board.map((p) => p || '.').join('') + g.turn + Object.keys(g.castle).filter((k) => g.castle[k]).join('') + g.ep;

function insufficient(b) {
  const rest = b.filter((p) => p && p.toLowerCase() !== 'k');
  if (!rest.length) return true;
  if (rest.length === 1 && 'nb'.includes(rest[0].toLowerCase())) return true;
  return false;
}

function notation(g, m, legal) {
  const pc = g.board[m.from];
  const t = pc.toLowerCase();
  if (m.castle) return m.castle === 'K' ? 'O-O' : 'O-O-O';
  const cap = g.board[m.to] || m.ep;
  let s = '';
  if (t === 'p') s = (cap ? sqName(m.from)[0] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
  else {
    const same = legal.filter((o) => o.to === m.to && o.from !== m.from && g.board[o.from] === pc);
    let dis = '';
    if (same.length) dis = same.some((o) => o.from % 8 === m.from % 8) ? sqName(m.from)[1] : sqName(m.from)[0];
    if (same.length && same.some((o) => o.from % 8 === m.from % 8) && same.some((o) => Math.floor(o.from / 8) === Math.floor(m.from / 8))) dis = sqName(m.from);
    s = t.toUpperCase() + dis + (cap ? 'x' : '') + sqName(m.to);
  }
  return s;
}

/**
 * 두기: from → to (승진은 promo 'q'|'r'|'b'|'n', 없으면 퀸). 상태를 바꾸고 결과를 돌려줌
 */
export function play(g, color, from, to, promo) {
  if (g.over) throw new Error('이미 끝난 판이에요.');
  if (color !== g.turn) throw new Error('지금은 상대 차례예요.');
  const legal = legalMoves(g, color);
  const cands = legal.filter((m) => m.from === from && m.to === to);
  if (!cands.length) {
    if (colorOf(g.board[from]) !== color) throw new Error('내 말을 골라 주세요.');
    throw new Error('그 말은 거기로 갈 수 없어요.');
  }
  const m = cands.find((x) => x.promo === (promo || 'q')) || cands[0];
  const pc = g.board[from];
  const t = pc.toLowerCase();
  const capturedPc = m.ep ? g.board[to + (color === WHITE ? 8 : -8)] : g.board[to];
  let san = notation(g, m, legal);
  g.board = applyBoard(g.board, m);
  if (capturedPc) g.captured[color].push(capturedPc.toLowerCase());
  // 캐슬링 권리
  if (t === 'k') {
    if (color === WHITE) g.castle.K = g.castle.Q = false;
    else g.castle.k = g.castle.q = false;
  }
  for (const [sq, k] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']]) if (from === sq || to === sq) g.castle[k] = false;
  g.ep = m.double ? (from + to) / 2 : -1;
  g.half = t === 'p' || capturedPc ? 0 : g.half + 1;
  g.moves++;
  g.last = { from, to };
  g.turn = 3 - color;
  g.check = inCheck(g.board, g.turn);
  const next = legalMoves(g);
  if (!next.length) {
    g.over = true;
    if (g.check) {
      g.winner = color;
      g.reason = 'mate';
      san += '#';
    } else g.reason = 'stalemate';
  } else if (g.check) san += '+';
  g.log.push(san);
  const key = posKey(g);
  g.history.push(key);
  if (!g.over) {
    if (g.half >= 100) {
      g.over = true;
      g.reason = 'fifty';
    } else if (g.history.filter((k) => k === key).length >= 3) {
      g.over = true;
      g.reason = 'repeat';
    } else if (insufficient(g.board)) {
      g.over = true;
      g.reason = 'material';
    }
  }
  return { move: m, san, captured: capturedPc || '', check: g.check, over: g.over };
}

export function resign(g, color) {
  if (g.over) throw new Error('이미 끝난 판이에요.');
  g.over = true;
  g.winner = 3 - color;
  g.reason = 'resign';
}

export const REASON = {
  mate: '체크메이트',
  stalemate: '스테일메이트 (둘 곳이 없어 무승부)',
  fifty: '50수 동안 잡거나 폰을 움직이지 않아 무승부',
  repeat: '같은 판이 3번 나와 무승부',
  material: '양쪽 다 체크메이트할 말이 부족해 무승부',
  resign: '기권',
};

// ---------- 봇 ----------
// 자리 점수 (백 기준, 0 = a8). 흑은 뒤집어서 씀
const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};

export function evaluate(b, color) {
  let s = 0;
  for (let i = 0; i < 64; i++) {
    const pc = b[i];
    if (!pc) continue;
    const t = pc.toLowerCase();
    const w = colorOf(pc) === WHITE;
    const v = VALUE[t] + PST[t][w ? i : (7 - Math.floor(i / 8)) * 8 + (i % 8)];
    s += w ? v : -v;
  }
  return color === WHITE ? s : -s;
}

/** 봇이 탐색할 때 쓰는 가벼운 상태 복사 + 한 수 */
export function child(g, m) {
  const color = g.turn;
  const pc = g.board[m.from];
  const castle = { ...g.castle };
  if (pc.toLowerCase() === 'k') {
    if (color === WHITE) castle.K = castle.Q = false;
    else castle.k = castle.q = false;
  }
  for (const [sq, k] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']]) if (m.from === sq || m.to === sq) castle[k] = false;
  return { board: applyBoard(g.board, m), turn: 3 - color, castle, ep: m.double ? (m.from + m.to) / 2 : -1 };
}

const order = (b, ms) => ms.map((m) => ({ m, k: (b[m.to] ? VALUE[b[m.to].toLowerCase()] * 10 - VALUE[b[m.from].toLowerCase()] : 0) + (m.promo === 'q' ? 800 : 0) })).sort((x, y) => y.k - x.k).map((x) => x.m);

function quiesce(g, alpha, beta, depth) {
  const stand = evaluate(g.board, g.turn);
  if (stand >= beta || depth <= 0) return stand;
  if (stand > alpha) alpha = stand;
  const caps = order(g.board, legalMoves(g).filter((m) => g.board[m.to] || m.ep));
  for (const m of caps) {
    const v = -quiesce(child(g, m), -beta, -alpha, depth - 1);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

export function negamax(g, depth, alpha, beta, ply) {
  const ms = legalMoves(g);
  if (!ms.length) return inCheck(g.board, g.turn) ? -100000 + ply : 0;
  if (depth === 0) return quiesce(g, alpha, beta, 3);
  let best = -Infinity;
  for (const m of order(g.board, ms)) {
    const v = -negamax(child(g, m), depth - 1, -beta, -alpha, ply + 1);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

export const DEPTH = { easy: 1, normal: 2, hard: 3 };

/** 봇의 수 { from, to, promo } */
export function bestMove(g, difficulty = 'normal') {
  const ms = legalMoves(g);
  if (!ms.length) return null;
  if (difficulty === 'easy' && Math.random() < 0.3) return ms[Math.floor(Math.random() * ms.length)];
  const depth = DEPTH[difficulty] || 2;
  let best = ms[0];
  let bestV = -Infinity;
  for (const m of order(g.board, ms)) {
    const v = -negamax(child(g, m), depth - 1, -Infinity, Infinity, 1) + (difficulty === 'easy' ? Math.random() * 120 : Math.random() * 4);
    if (v > bestV) {
      bestV = v;
      best = m;
    }
  }
  return best;
}

// ---------- 자가 테스트 ----------
function perft(g, d) {
  if (d === 0) return 1;
  let n = 0;
  for (const m of legalMoves(g)) n += perft(child(g, m), d - 1);
  return n;
}

export function runSelfTests() {
  const results = [];
  const ok = (name, cond) => results.push({ name, pass: !!cond });
  const g = newGame();
  ok('처음 백의 수 20개', legalMoves(g).length === 20);
  ok('perft 3수 깊이 = 8902', perft(g, 3) === 8902);
  // 바보 메이트
  const f = newGame();
  play(f, WHITE, 53, 45); // f3
  play(f, BLACK, 12, 28); // e5
  play(f, WHITE, 54, 38); // g4
  const r = play(f, BLACK, 3, 39); // Qh4#
  ok('바보 메이트는 흑 승리', f.over && f.winner === BLACK && f.reason === 'mate' && r.san === 'Qh4#');
  let threw = false;
  try {
    play(newGame(), WHITE, 52, 28);
    play(newGame(), WHITE, 52, 20);
  } catch {
    threw = true;
  }
  ok('폰은 세 칸 못 감', threw);
  // 캐슬링
  const c = newGame();
  c.board = c.board.map((p, i) => ([61, 62].includes(i) ? '' : p));
  ok('킹 쪽 캐슬링 가능', legalMoves(c).some((m) => m.castle === 'K'));
  play(c, WHITE, 60, 62);
  ok('캐슬링하면 룩이 f1로', c.board[61] === 'R' && c.board[62] === 'K' && !c.board[63]);
  // 앙파상
  const e = newGame();
  play(e, WHITE, 52, 36); // e4
  play(e, BLACK, 8, 16); // a6
  play(e, WHITE, 36, 28); // e5
  play(e, BLACK, 11, 27); // d5
  ok('앙파상 가능', legalMoves(e).some((m) => m.ep && m.to === 19));
  play(e, WHITE, 28, 19);
  ok('앙파상으로 d5 폰이 사라짐', !e.board[27] && e.captured[WHITE].includes('p'));
  // 승진
  const p = newGame();
  p.board = new Array(64).fill('');
  p.board[8] = 'P';
  p.board[60] = 'K';
  p.board[7] = 'k';
  p.castle = { K: false, Q: false, k: false, q: false };
  play(p, WHITE, 8, 0, 'n');
  ok('고른 말로 승진', p.board[0] === 'N');
  // 스테일메이트
  const s = newGame();
  s.board = new Array(64).fill('');
  s.board[0] = 'k';
  s.board[17] = 'Q';
  s.board[63] = 'K';
  s.castle = { K: false, Q: false, k: false, q: false };
  s.turn = WHITE;
  play(s, WHITE, 17, 10); // Qc7 → 흑 킹 a8 둘 곳 없음
  ok('스테일메이트 판정', s.over && s.reason === 'stalemate' && s.winner === 0);
  // 봇: 공짜 퀸은 잡음
  const q = newGame();
  q.board = new Array(64).fill('');
  q.board[60] = 'K';
  q.board[4] = 'k';
  q.board[35] = 'R';
  q.board[27] = 'q';
  q.castle = { K: false, Q: false, k: false, q: false };
  const bm = bestMove(q, 'normal');
  ok('보통 봇은 공짜 퀸을 잡음', bm && bm.from === 35 && bm.to === 27);
  // 메이트 한 수
  const m1 = newGame();
  m1.board = new Array(64).fill('');
  m1.board[6] = 'k';
  m1.board[13] = 'p';
  m1.board[14] = 'p';
  m1.board[15] = 'p';
  m1.board[56] = 'R';
  m1.board[62] = 'K';
  m1.castle = { K: false, Q: false, k: false, q: false };
  const mm = bestMove(m1, 'normal');
  ok('보통 봇은 한 수 메이트를 찾음', mm && mm.from === 56 && mm.to === 0);
  // 무작위 판
  let bad = 0;
  for (let k = 0; k < 20; k++) {
    const t = newGame();
    let guard = 0;
    while (!t.over && guard++ < 300) {
      const ms = legalMoves(t);
      const mv = ms[Math.floor(Math.random() * ms.length)];
      play(t, t.turn, mv.from, mv.to, mv.promo);
      if (t.board.filter((x) => x === 'K').length !== 1 || t.board.filter((x) => x === 'k').length !== 1) bad++;
    }
  }
  ok('무작위 20판 오류 없음', bad === 0);
  const passed = results.filter((x) => x.pass).length;
  if (typeof console !== 'undefined') console.table?.(results);
  return { passed, total: results.length, results };
}
