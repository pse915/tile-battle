// 프리셀 — 규칙 엔진 + 풀이 탐색(힌트) (DOM 없이 순수 함수만)
// 카드: 0~51 정수. 숫자 = c >> 2 (0=A … 12=K), 무늬 = c & 3 (0♣ 1♦ 2♥ 3♠)
// 자리: 0~7 세로 줄, 8~11 프리셀(빈 칸), 12 홈
// 규칙: 세로 줄에는 색을 번갈아 하나씩 작은 수로. 프리셀엔 한 장씩. 홈에는 무늬별로 A부터 K까지.
//       여러 장은 (빈 프리셀 + 1) × 2^(빈 줄) 장까지 한 번에. 빈 줄로 옮길 때 그 줄은 세지 않음.

export const SUITS = ['♣', '♦', '♥', '♠'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const HOME = 12;
export const MAX_DEAL = 999999;
// 1~999999번 가운데 풀 수 없다고 알려진 판
export const UNSOLVABLE = [11982, 146692, 186216, 455889, 495505, 512118, 517776, 781948];

export const rankOf = (c) => c >> 2;
export const suitOf = (c) => c & 3;
export const isRed = (c) => (c & 3) === 1 || (c & 3) === 2;
export const cardName = (c) => SUITS[c & 3] + RANKS[c >> 2];
/** b 위에 a를 놓을 수 있는지 (색이 다르고 하나 작음) */
export const fits = (a, b) => rankOf(a) + 1 === rankOf(b) && isRed(a) !== isRed(b);

/** 판 번호로 나누기: 같은 번호는 언제 어디서나 같은 판 */
export function deal(no) {
  let s = no;
  const rnd = () => {
    s = (Math.imul(s, 214013) + 2531011) & 0x7fffffff;
    return s >> 16;
  };
  const deck = Array.from({ length: 52 }, (_, i) => i);
  const cols = Array.from({ length: 8 }, () => []);
  for (let i = 0; i < 52; i++) {
    const left = 52 - i;
    const j = rnd() % left;
    cols[i % 8].push(deck[j]);
    deck[j] = deck[left - 1];
  }
  return { cols, free: [-1, -1, -1, -1], home: [0, 0, 0, 0] };
}

export const clone = (g) => ({ cols: g.cols.map((c) => c.slice()), free: g.free.slice(), home: g.home.slice() });
export const homeCount = (g) => g.home[0] + g.home[1] + g.home[2] + g.home[3];
export const isWon = (g) => homeCount(g) === 52;

/** 줄 끝에서부터 이어진(색 번갈아 하나씩 작은) 장수 */
export function runLength(col) {
  if (!col.length) return 0;
  let n = 1;
  while (n < col.length && fits(col[col.length - n], col[col.length - n - 1])) n++;
  return n;
}

/** 한 번에 옮길 수 있는 장수 */
export function maxMove(g, to) {
  const free = g.free.filter((c) => c < 0).length;
  const empty = g.cols.filter((c, i) => !c.length && i !== to).length;
  return (free + 1) * 2 ** empty;
}

/** 못 옮기는 까닭 (옮길 수 있으면 '') */
export function whyNot(g, from, to, n = 1) {
  if (from === to) return '같은 자리예요.';
  if (from === HOME) return '홈에 올린 카드는 내릴 수 없어요.';
  const src = from < 8 ? g.cols[from] : null;
  if (src ? src.length < n || n < 1 : g.free[from - 8] < 0 || n !== 1) return '옮길 카드가 없어요.';
  if (src && runLength(src) < n) return '색이 번갈아 하나씩 작아지는 카드끼리만 함께 옮길 수 있어요.';
  const c = src ? src[src.length - n] : g.free[from - 8];
  if (to === HOME) {
    if (n > 1) return '홈에는 한 장씩만 올릴 수 있어요.';
    if (g.home[suitOf(c)] !== rankOf(c)) return `홈에는 ${SUITS[suitOf(c)]}${RANKS[g.home[suitOf(c)]]}부터 올려야 해요.`;
    return '';
  }
  if (to >= 8) {
    if (n > 1) return '프리셀에는 한 장씩만 놓을 수 있어요.';
    return g.free[to - 8] < 0 ? '' : '이미 카드가 있는 프리셀이에요.';
  }
  const dst = g.cols[to];
  if (dst.length && !fits(c, dst[dst.length - 1])) return '색이 다르고 하나 큰 카드 위에만 놓을 수 있어요.';
  const max = maxMove(g, to);
  return n > max ? `지금은 한 번에 ${max}장까지 옮길 수 있어요. 프리셀을 비워 보세요.` : '';
}

export const canMove = (g, from, to, n = 1) => whyNot(g, from, to, n) === '';

/** 옮기기 (g를 바꿈). 규칙에 안 맞으면 오류 */
export function move(g, from, to, n = 1) {
  const why = whyNot(g, from, to, n);
  if (why) throw new Error(why);
  doMove(g, from, to, n);
}

function doMove(g, from, to, n) {
  let cards;
  if (from < 8) cards = g.cols[from].splice(-n);
  else {
    cards = [g.free[from - 8]];
    g.free[from - 8] = -1;
  }
  if (to === HOME) g.home[suitOf(cards[0])]++;
  else if (to >= 8) g.free[to - 8] = cards[0];
  else g.cols[to].push(...cards);
}

/** 홈에 올려도 손해가 없는 카드인지: 이 카드 위에 놓일 다른 색 카드가 모두 홈에 갔거나 갈 수 있음 */
function safeHome(g, c) {
  const r = rankOf(c);
  if (g.home[suitOf(c)] !== r) return false;
  if (r <= 1) return true;
  const [a, b] = isRed(c) ? [0, 3] : [1, 2];
  return Math.min(g.home[a], g.home[b]) >= r;
}

/** 저절로 홈에 올라갈 다음 카드의 자리 (없으면 -1). all이면 손해를 따지지 않음 */
export function nextAuto(g, all = false) {
  for (let i = 0; i < 12; i++) {
    const c = i < 8 ? (g.cols[i].length ? g.cols[i][g.cols[i].length - 1] : -1) : g.free[i - 8];
    if (c < 0) continue;
    if (all ? g.home[suitOf(c)] === rankOf(c) : safeHome(g, c)) return i;
  }
  return -1;
}

/** 저절로 올리기. 올라간 자리 목록을 돌려줌 */
export function autoHome(g, all = false) {
  const out = [];
  for (let i = nextAuto(g, all); i >= 0; i = nextAuto(g, all)) {
    doMove(g, i, HOME, 1);
    out.push(i);
  }
  return out;
}

/** 이제 홈에 올리기만 해도 끝나는 판인지 */
export function finishable(g) {
  const t = clone(g);
  autoHome(t, true);
  return isWon(t);
}

/** 지금 할 수 있는 모든 옮기기 */
export function legalMoves(g) {
  const out = [];
  const firstFree = g.free.indexOf(-1);
  const firstEmpty = g.cols.findIndex((c) => !c.length);
  for (let from = 0; from < 12; from++) {
    const col = from < 8 ? g.cols[from] : null;
    if (col ? !col.length : g.free[from - 8] < 0) continue;
    if (canMove(g, from, HOME)) out.push({ from, to: HOME, n: 1 });
    const run = col ? runLength(col) : 1;
    for (let to = 0; to < 8; to++) {
      if (to === from) continue;
      const dst = g.cols[to];
      if (dst.length) {
        const top = dst[dst.length - 1];
        for (let n = 1; n <= run; n++) {
          const c = col ? col[col.length - n] : g.free[from - 8];
          if (!fits(c, top)) continue;
          if (n <= maxMove(g, to)) out.push({ from, to, n });
          break;
        }
      } else if (to === firstEmpty && !(col && run === col.length)) {
        for (let n = Math.min(run, maxMove(g, to)); n >= 1; n--) out.push({ from, to, n });
      }
    }
    if (col && firstFree >= 0) out.push({ from, to: 8 + firstFree, n: 1 });
  }
  return out;
}

/** 카드를 다시 눌렀을 때 갈 곳: 홈 → 프리셀 (없으면 -1) */
export function quickTarget(g, from) {
  if (canMove(g, from, HOME)) return HOME;
  if (from >= 8) return -1;
  const f = g.free.indexOf(-1);
  return f < 0 ? -1 : 8 + f;
}

// ---------- 풀이 탐색 (힌트) ----------
const keyOf = (g) => {
  const cols = g.cols.map((c) => String.fromCharCode(...c.map((x) => x + 40))).sort();
  return cols.join(' ') + '|' + g.free.slice().sort((a, b) => a - b).join() + '|' + g.home.join();
};

/** 작을수록 풀이에 가까운 판 */
function estimate(g) {
  let h = (52 - homeCount(g)) * 4;
  for (const col of g.cols) {
    if (!col.length) {
      h -= 5;
      continue;
    }
    let min = 99;
    for (let i = 0; i < col.length; i++) {
      const r = rankOf(col[i]);
      // 아래에 더 작은 카드가 묻혀 있으면 파내야 함
      if (min < r) h += 2;
      if (r < min) min = r;
      if (i && !fits(col[i], col[i - 1])) h += 1;
      // 다음에 홈으로 갈 카드 위에 쌓인 장수
      if (r === g.home[suitOf(col[i])]) h += (col.length - 1 - i) * 2;
    }
  }
  for (const c of g.free) if (c >= 0) h += 3;
  return h;
}

/**
 * 풀이 찾기 → { moves: [{from,to,n}] | null, proven }  (옮길 때마다 autoHome이 이어진다고 봄)
 * proven: 모든 길을 다 봐서 풀 수 없음이 확실함
 */
export function solve(start, limit = 60000) {
  const root = clone(start);
  autoHome(root);
  if (finishable(root)) return { moves: finishMoves(root), proven: false, nodes: 0 };
  const buckets = [];
  const put = (node, p) => (buckets[p] ||= []).push(node);
  const seen = new Set([keyOf(root)]);
  put({ g: root, parent: null, m: null, d: 0 }, 0);
  let nodes = 0;
  let low = 0;
  while (nodes < limit) {
    while (low < buckets.length && !buckets[low]?.length) low++;
    if (low >= buckets.length) return { moves: null, proven: true, nodes };
    const node = buckets[low].pop();
    nodes++;
    for (const m of legalMoves(node.g)) {
      const g = clone(node.g);
      doMove(g, m.from, m.to, m.n);
      autoHome(g);
      const k = keyOf(g);
      if (seen.has(k)) continue;
      seen.add(k);
      const next = { g, parent: node, m, d: node.d + 1 };
      if (finishable(g)) {
        const path = [];
        for (let x = next; x.m; x = x.parent) path.push(x.m);
        return { moves: path.reverse().concat(finishMoves(g)), proven: false, nodes };
      }
      const p = Math.max(0, estimate(g) + (next.d >> 2));
      put(next, p);
      if (p < low) low = p;
    }
  }
  return { moves: null, proven: false, nodes };
}

function finishMoves(g) {
  return autoHome(clone(g), true).map((from) => ({ from, to: HOME, n: 1 }));
}

/** 오늘의 판: 날짜가 같으면 모두 같은 번호 */
export function dailyNo(d = new Date()) {
  const day = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  return playable((Math.imul(day, 48271) >>> 1) % MAX_DEAL + 1);
}
/** 풀 수 없는 번호면 다음 번호로 */
export const playable = (no) => (UNSOLVABLE.includes(no) ? no + 1 : no);

// ---------- 자가 테스트 ----------
export function runSelfTests(rounds = 20) {
  const results = [];
  const ok = (name, cond) => results.push({ name, pass: !!cond });
  const one = deal(1);
  ok('1번 판 첫 줄이 알려진 배치와 같음', one.cols.map((c) => cardName(c[0])).join(' ') === '♦J ♦2 ♥9 ♣J ♦5 ♥7 ♣7 ♥5');
  ok('앞 네 줄 7장, 뒤 네 줄 6장', one.cols.map((c) => c.length).join('') === '77776666');
  ok('52장이 모두 다름', new Set(one.cols.flat()).size === 52);
  const C = (s) => {
    const r = RANKS.indexOf(s.slice(1));
    return r * 4 + SUITS.indexOf(s[0]);
  };
  const board = (cols, free = [], home = [0, 0, 0, 0]) => ({
    cols: Array.from({ length: 8 }, (_, i) => (cols[i] || []).map(C)),
    free: Array.from({ length: 4 }, (_, i) => (free[i] ? C(free[i]) : -1)),
    home,
  });
  const a = board([['♠9', '♥8', '♣7'], ['♦9'], ['♣9'], ['♠2'], ['♠3'], ['♠4'], ['♠5'], ['♠6']]);
  ok('이어진 장수 세기', runLength(a.cols[0]) === 3);
  ok('같은 색 위에는 못 놓음', !canMove(a, 0, 1, 2) && canMove(a, 0, 2, 2));
  ok('프리셀에는 한 장만', !canMove(a, 0, 8, 2) && canMove(a, 0, 8, 1));
  a.free = [C('♣K'), C('♦K'), C('♥K'), C('♠K')];
  ok('프리셀이 다 차면 한 장씩만', maxMove(a, 2) === 1 && !canMove(a, 0, 2, 2));
  const e = board([['♠9', '♥8', '♣7'], []]);
  ok('빈 줄로 갈 때 그 줄은 세지 않음', maxMove(e, 1) === 5 * 64 && maxMove(e, 0) === 5 * 128);
  const h = board([['♣A'], ['♣3']]);
  ok('홈은 A부터', canMove(h, 0, HOME) && !canMove(h, 1, HOME));
  const s = board([['♥5'], ['♣4'], ['♠4']], [], [3, 3, 4, 3]);
  ok('아직 쓸 카드는 저절로 안 올림', nextAuto(s) !== 0);
  ok('그래도 끝낼 수 있으면 끝냄', finishable(board([['♣K', '♣Q']], [], [11, 13, 13, 13])));
  let threw = false;
  try {
    move(h, 1, HOME);
  } catch {
    threw = true;
  }
  ok('규칙에 안 맞으면 오류', threw);
  // 무작위로 옮겨도 카드가 사라지거나 늘지 않음
  let bad = 0;
  for (let t = 1; t <= rounds; t++) {
    const g = deal(t * 37);
    for (let k = 0; k < 150; k++) {
      const ms = legalMoves(g);
      if (!ms.length) break;
      const m = ms[(k * 7 + t) % ms.length];
      if (!canMove(g, m.from, m.to, m.n)) bad++;
      doMove(g, m.from, m.to, m.n);
      const left = g.cols.flat().concat(g.free.filter((c) => c >= 0));
      const homes = g.home.flatMap((n, su) => Array.from({ length: n }, (_, r) => r * 4 + su));
      if (new Set(left.concat(homes)).size !== 52 || left.length + homes.length !== 52) bad++;
    }
  }
  ok('무작위 옮기기에서 52장 그대로', bad === 0);
  // 찾은 풀이를 규칙대로 그대로 두면 끝나는지
  let solved = 0;
  let broken = 0;
  for (let t = 1; t <= rounds; t++) {
    const g = deal(t);
    const r = solve(g);
    if (!r.moves) continue;
    solved++;
    if (!replay(g, r.moves)) broken++;
  }
  ok('풀이대로 두면 끝남', broken === 0);
  ok('대부분의 판에서 풀이를 찾음', solved >= rounds * 0.9);
  const passed = results.filter((x) => x.pass).length;
  return { passed, total: results.length, results };
}

/** 풀이를 처음부터 따라가 보기 */
export function replay(start, moves) {
  const g = clone(start);
  autoHome(g);
  for (const m of moves) {
    if (isWon(g)) break;
    // 저절로 올라가서 이미 끝난 수는 건너뜀
    if (m.to === HOME && !canMove(g, m.from, m.to, m.n)) continue;
    move(g, m.from, m.to, m.n);
    autoHome(g);
  }
  return isWon(g);
}
