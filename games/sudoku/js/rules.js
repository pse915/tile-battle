// 스도쿠 — 규칙 엔진 + 문제 만들기 + 풀이 단계 찾기(힌트) (DOM 없이 순수 함수만)
// 판: 길이 n×n 배열, 0은 빈 칸, 칸 번호 = 가로줄 * n + 세로줄
// 문제는 '단계 번호 + 문제 번호'로 정해져서 같은 번호는 누구에게나 같은 문제.
// 사람이 쓰는 풀이법만으로 끝까지 풀리는 것만 내므로 답은 늘 하나이고, 찍을 필요가 없음.

export const MAX_NO = 9999;

// need: 꼭 필요한 풀이법 단계, max: 허락하는 풀이법 단계 (1 한 칸씩, 2 짝 찾기, 3 세 칸·X자)
export const LEVELS = [
  { id: 'sprout', name: '새싹', n: 4, clues: 6, need: 1, max: 1, desc: '4×4' },
  { id: 'kid', name: '꼬마', n: 6, clues: 14, need: 1, max: 1, desc: '6×6' },
  { id: 'easy', name: '쉬움', n: 9, clues: 40, need: 1, max: 1, desc: '9×9' },
  { id: 'normal', name: '보통', n: 9, clues: 31, need: 1, max: 1, desc: '9×9' },
  { id: 'hard', name: '어려움', n: 9, clues: 24, need: 2, max: 2, desc: '9×9' },
  { id: 'master', name: '달인', n: 9, clues: 22, need: 3, max: 3, desc: '9×9' },
];
export const levelOf = (id) => LEVELS.find((l) => l.id === id);

const BOX = { 4: [2, 2], 6: [3, 2], 9: [3, 3] }; // 상자 너비, 높이
const shapes = {};
/** 판 모양: 줄·상자(units), 칸마다 속한 줄·상자(of), 같은 줄·상자의 다른 칸(peers) */
export function shape(n) {
  if (shapes[n]) return shapes[n];
  const [bw, bh] = BOX[n];
  const idx = [...Array(n).keys()];
  const rows = idx.map((r) => idx.map((c) => r * n + c));
  const cols = idx.map((c) => idx.map((r) => r * n + c));
  const boxes = idx.map(() => []);
  for (let i = 0; i < n * n; i++) boxes[Math.floor(Math.floor(i / n) / bh) * (n / bw) + Math.floor((i % n) / bw)].push(i);
  const units = [...rows, ...cols, ...boxes];
  const of = Array.from({ length: n * n }, (_, i) => units.flatMap((u, k) => (u.includes(i) ? [k] : [])));
  const peers = of.map((us, i) => [...new Set(us.flatMap((k) => units[k]))].filter((j) => j !== i));
  return (shapes[n] = { n, bw, bh, units, of, peers, all: (1 << n) - 1 });
}
/** 묶음 번호 → 이름 */
export const unitName = (n, k) => (k < n ? '가로줄' : k < n * 2 ? '세로줄' : '상자');

const COUNT = Uint8Array.from({ length: 512 }, (_, m) => m.toString(2).replaceAll('0', '').length);
const digitsOf = (m) => {
  const out = [];
  for (let d = 1; m; d++, m >>= 1) if (m & 1) out.push(d);
  return out;
};
const digitOf = (m) => 32 - Math.clz32(m);

/** 서로 겹치는 칸 모음 */
export function conflicts(n, v) {
  const { peers } = shape(n);
  const bad = new Set();
  v.forEach((d, i) => d && peers[i].some((j) => v[j] === d) && bad.add(i));
  return bad;
}
export const isDone = (n, v) => v.every((d) => d) && !conflicts(n, v).size;

/** 칸마다 들어갈 수 있는 숫자 (비트). known: 힌트로 이미 지운 것 { 칸: 비트 } */
export function candidates(n, v, known = null) {
  const { peers, all } = shape(n);
  return Uint16Array.from(v, (d, i) => {
    if (d) return 0;
    let m = all;
    for (const j of peers[i]) if (v[j]) m &= ~(1 << (v[j] - 1));
    return known ? m & ~(known[i] || 0) : m;
  });
}

function put(s, v, c, i, d) {
  v[i] = d;
  c[i] = 0;
  const off = ~(1 << (d - 1));
  for (const j of s.peers[i]) c[j] &= off;
}

// ---------- 풀이법 ----------
// 단계: { tier, kind, place:[칸,숫자] } 또는 { tier, kind, elim:[[칸,비트]…] } + 설명용 unit·cells·digits
function hiddenSingle(s, v, c) {
  // 상자 → 가로줄 → 세로줄 순서로 (사람이 찾기 쉬운 순서)
  const { n } = s;
  for (let q = 0; q < n * 3; q++) {
    const k = (q + n * 2) % (n * 3);
    let once = 0;
    let twice = 0;
    for (const i of s.units[k]) {
      twice |= once & c[i];
      once |= c[i];
    }
    once &= ~twice;
    if (!once) continue;
    const bit = once & -once;
    const i = s.units[k].find((j) => c[j] & bit);
    return { tier: 1, kind: 'only-place', place: [i, digitOf(bit)], unit: k, cells: [i] };
  }
  return null;
}
function nakedSingle(s, v, c) {
  for (let i = 0; i < c.length; i++) if (COUNT[c[i]] === 1) return { tier: 1, kind: 'only-digit', place: [i, digitOf(c[i])], cells: [i] };
  return null;
}
const clear = (c, cells, bits) => cells.filter((i) => c[i] & bits).map((i) => [i, c[i] & bits]);

/** 한 묶음에서 그 숫자가 들어갈 칸이 모두 다른 묶음 안에도 있으면, 그 묶음의 나머지 칸에서 지움 */
function locked(s, v, c) {
  for (let k = 0; k < s.units.length; k++)
    for (let d = 1; d <= s.n; d++) {
      const bit = 1 << (d - 1);
      const cells = s.units[k].filter((i) => c[i] & bit);
      if (cells.length < 2) continue;
      for (const o of s.of[cells[0]]) {
        if (o === k || !cells.every((i) => s.of[i].includes(o))) continue;
        const elim = clear(c, s.units[o].filter((i) => !cells.includes(i)), bit);
        if (elim.length) return { tier: 2, kind: 'locked', elim, unit: k, other: o, cells, digits: [d] };
      }
    }
  return null;
}
function* groups(list, size, from = 0, got = []) {
  if (got.length === size) yield got;
  else for (let i = from; i < list.length; i++) yield* groups(list, size, i + 1, [...got, list[i]]);
}
/** 칸 size개에 숫자가 딱 size개뿐 → 다른 칸에서 지움 */
function nakedSet(s, v, c, size) {
  for (let k = 0; k < s.units.length; k++) {
    const open = s.units[k].filter((i) => c[i]);
    if (open.length <= size) continue;
    for (const cells of groups(open.filter((i) => COUNT[c[i]] <= size), size)) {
      const m = cells.reduce((a, i) => a | c[i], 0);
      if (COUNT[m] !== size) continue;
      const elim = clear(c, open.filter((i) => !cells.includes(i)), m);
      if (elim.length) return { tier: size, kind: 'naked-set', elim, unit: k, cells, digits: digitsOf(m) };
    }
  }
  return null;
}
/** 숫자 size개가 들어갈 칸이 딱 size개뿐 → 그 칸의 다른 숫자를 지움 */
function hiddenSet(s, v, c, size) {
  for (let k = 0; k < s.units.length; k++) {
    const open = s.units[k].filter((i) => c[i]);
    if (open.length <= size) continue;
    const ds = digitsOf(open.reduce((a, i) => a | c[i], 0));
    for (const pick of groups(ds, size)) {
      const m = pick.reduce((a, d) => a | (1 << (d - 1)), 0);
      const cells = open.filter((i) => c[i] & m);
      if (cells.length !== size) continue;
      const elim = clear(c, cells, s.all & ~m);
      if (elim.length) return { tier: size, kind: 'hidden-set', elim, unit: k, cells, digits: pick };
    }
  }
  return null;
}
/** 두 가로줄에서 한 숫자의 자리가 똑같은 두 세로줄뿐 → 그 세로줄의 다른 칸에서 지움 (가로세로 바꿔서도) */
function xWing(s, v, c) {
  const { n } = s;
  for (let d = 1; d <= n; d++) {
    const bit = 1 << (d - 1);
    for (const turn of [0, 1]) {
      const line = (k) => s.units[turn * n + k];
      const two = [];
      for (let k = 0; k < n; k++) {
        const at = [...Array(n).keys()].filter((p) => c[line(k)[p]] & bit);
        if (at.length === 2) two.push([k, at]);
      }
      for (const [a, b] of groups(two, 2)) {
        if (a[1][0] !== b[1][0] || a[1][1] !== b[1][1]) continue;
        const cells = [a[0], b[0]].flatMap((k) => a[1].map((p) => line(k)[p]));
        const cross = a[1].flatMap((p) => s.units[(1 - turn) * n + p]).filter((i) => !cells.includes(i));
        const elim = clear(c, cross, bit);
        if (elim.length) return { tier: 3, kind: 'x-wing', elim, cells, digits: [d], turn };
      }
    }
  }
  return null;
}
/** 가운데 칸(가·나)과 이어진 두 칸(가·다)(나·다) → 두 칸을 모두 보는 칸에서 '다'를 지움 */
function xyWing(s, v, c) {
  for (let p = 0; p < c.length; p++) {
    if (COUNT[c[p]] !== 2) continue;
    const near = s.peers[p].filter((i) => COUNT[c[i]] === 2 && COUNT[c[i] & c[p]] === 1);
    for (const [a, b] of groups(near, 2)) {
      const z = c[a] & c[b];
      if (COUNT[z] !== 1 || z & c[p] || (c[a] | c[b]) !== (c[p] | z)) continue;
      const elim = clear(c, s.peers[a].filter((i) => i !== p && s.peers[b].includes(i)), z);
      if (elim.length) return { tier: 3, kind: 'xy-wing', elim, cells: [p, a, b], digits: digitsOf(z) };
    }
  }
  return null;
}

/** 가장 쉬운 다음 단계 하나 */
export function nextStep(n, v, c, max = 3) {
  const s = shape(n);
  return (
    hiddenSingle(s, v, c) ||
    nakedSingle(s, v, c) ||
    (max >= 2 && (locked(s, v, c) || nakedSet(s, v, c, 2) || hiddenSet(s, v, c, 2))) ||
    (max >= 3 && (nakedSet(s, v, c, 3) || hiddenSet(s, v, c, 3) || xWing(s, v, c) || xyWing(s, v, c))) ||
    null
  );
}

/** 사람 풀이법으로 끝까지 풀기 → { done, v, tier: 가장 어려웠던 단계 } */
export function solveByLogic(n, start, max = 3) {
  const s = shape(n);
  const v = start.slice();
  const c = candidates(n, v);
  let left = v.filter((d) => !d).length;
  let tier = 0;
  while (left) {
    const st = nextStep(n, v, c, max);
    if (!st) break;
    tier = Math.max(tier, st.tier);
    if (st.place) {
      put(s, v, c, ...st.place);
      left--;
    } else for (const [i, m] of st.elim) c[i] &= ~m;
  }
  return { done: !left, v, tier };
}

// ---------- 문제 만들기 ----------
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}
function shuffle(list, rnd) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = rnd() % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** 다 채운 판 하나 */
function fullGrid(n, rnd) {
  const v = Array(n * n).fill(0);
  const go = () => {
    const c = candidates(n, v);
    let at = -1;
    for (let i = 0; i < v.length; i++) if (!v[i] && (at < 0 || COUNT[c[i]] < COUNT[c[at]])) at = i;
    if (at < 0) return true;
    for (const d of shuffle(digitsOf(c[at]), rnd)) {
      v[at] = d;
      if (go()) return true;
    }
    v[at] = 0;
    return false;
  };
  go();
  return v;
}

/** 문제: { level, no, n, given, answer } — 같은 단계·번호면 언제나 똑같음 */
export function generate(id, no) {
  const lv = levelOf(id);
  const { n } = lv;
  const rnd = random(Math.imul(no, 2654435761) ^ Math.imul(LEVELS.indexOf(lv) + 1, 40503));
  const last = n * n - 1;
  for (;;) {
    const answer = fullGrid(n, rnd);
    const given = answer.slice();
    let clues = n * n;
    for (const i of shuffle([...given.keys()], rnd)) {
      if (clues <= lv.clues) break;
      // 쉬운 판은 마주 보는 칸을 함께 지워 무늬가 반듯하게
      const pair = lv.max === 1 && i !== last - i && clues - 2 >= lv.clues ? [i, last - i] : [i];
      if (pair.some((j) => !given[j])) continue;
      pair.forEach((j) => (given[j] = 0));
      if (solveByLogic(n, given, lv.max).done) clues -= pair.length;
      else pair.forEach((j) => (given[j] = answer[j]));
    }
    if (solveByLogic(n, given).tier >= lv.need) return { level: id, no, n, given, answer };
  }
}

export const DAILY_LEVEL = 'normal';
/** 오늘의 문제 번호 (모두에게 같은 문제) */
export function dailyNo(d = new Date()) {
  const day = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  return ((Math.imul(day, 48271) >>> 1) % MAX_NO) + 1;
}

// ---------- 힌트 ----------
/**
 * 다음에 볼 곳. 틀린 숫자가 있으면 그것부터, 없으면 가장 쉬운 풀이 단계
 * → { kind:'wrong', cells } 또는 nextStep 결과. 이유 글은 explain()
 */
export function hintFor(p, v, known = {}) {
  const wrong = [...v.keys()].filter((i) => v[i] && v[i] !== p.answer[i]);
  if (wrong.length) return { kind: 'wrong', cells: wrong };
  return nextStep(p.n, v, candidates(p.n, v, known));
}

/** 숫자 + 이/가 (1일이 2이가 3삼이 …) */
const withGa = (d) => `<b>${d}</b>${'13678'.includes(String(d).at(-1)) ? '이' : '가'}`;

export function explain(n, st) {
  const ds = st.digits?.join(', ');
  const where = st.unit == null ? '' : unitName(n, st.unit);
  switch (st.kind) {
    case 'wrong':
      return `빨간 칸의 숫자가 답과 달라요. 지우고 다시 생각해 보세요.`;
    case 'only-place':
      return `이 ${where}에서 ${withGa(st.place[1])} 들어갈 수 있는 칸은 여기뿐이에요.`;
    case 'only-digit':
      return `이 칸에는 <b>${st.place[1]}</b>만 들어갈 수 있어요. 다른 숫자는 모두 막혀 있어요.`;
    case 'locked':
      return `이 ${where}에서 <b>${ds}</b>의 자리는 하늘색 칸뿐이에요. 그래서 같은 ${unitName(n, st.other)}의 다른 칸에는 올 수 없어요.`;
    case 'naked-set':
      return `하늘색 ${st.cells.length}칸에는 <b>${ds}</b>만 들어가요. 그래서 이 ${where}의 다른 칸에는 올 수 없어요.`;
    case 'hidden-set':
      return `이 ${where}에서 <b>${ds}</b>의 자리는 하늘색 ${st.cells.length}칸뿐이에요. 그래서 그 칸에 다른 숫자는 올 수 없어요.`;
    case 'x-wing':
      return `두 ${st.turn ? '세로줄' : '가로줄'}에서 <b>${ds}</b>의 자리가 하늘색 네 칸뿐이에요. 그래서 두 ${st.turn ? '가로줄' : '세로줄'}의 다른 칸에는 올 수 없어요.`;
    default:
      return `하늘색 세 칸을 보면, 어느 쪽이든 둘 중 한 칸은 ${withGa(ds)} 돼요. 그래서 두 칸과 모두 이어진 칸에는 올 수 없어요.`;
  }
}

// ---------- 자가 테스트 ----------
/** 답의 개수 (limit까지만 셈) — 풀이법과 따로 만든 확인용 */
export function countAnswers(n, start, limit = 2) {
  const v = start.slice();
  let found = 0;
  const go = () => {
    const c = candidates(n, v);
    let at = -1;
    for (let i = 0; i < v.length; i++) if (!v[i] && (at < 0 || COUNT[c[i]] < COUNT[c[at]])) at = i;
    if (at < 0) return void found++;
    for (const d of digitsOf(c[at])) {
      v[at] = d;
      go();
      if (found >= limit) break;
    }
    v[at] = 0;
  };
  go();
  return found;
}

export function runSelfTests(rounds = 3) {
  rounds = rounds || 3;
  const results = [];
  const ok = (name, cond) => results.push({ name, pass: !!cond });
  ok('칸마다 줄·상자 이웃 수', shape(9).peers.every((p) => p.length === 20) && shape(6).peers.every((p) => p.length === 12) && shape(4).peers.every((p) => p.length === 7));
  const v = Array(81).fill(0);
  v[0] = v[8] = 5;
  ok('같은 줄의 같은 숫자는 겹침', conflicts(9, v).size === 2);
  v[8] = 0;
  v[10] = 5;
  ok('같은 상자의 같은 숫자는 겹침', conflicts(9, v).size === 2);
  v[10] = 0;
  v[40] = 5;
  ok('떨어진 칸은 안 겹침', conflicts(9, v).size === 0);
  for (const lv of LEVELS) {
    let one = true;
    let tier = true;
    let hints = true;
    for (let no = 1; no <= rounds; no++) {
      const p = generate(lv.id, no);
      if (countAnswers(p.n, p.given) !== 1 || !isDone(p.n, p.answer) || p.given.some((d, i) => d && d !== p.answer[i])) one = false;
      const r = solveByLogic(p.n, p.given);
      if (!r.done || r.tier < lv.need || r.tier > lv.max) tier = false;
      // 힌트만 따라가도 끝나고, 지우라는 숫자가 답인 적이 없음
      const b = p.given.slice();
      const known = {};
      for (let k = 0; k < 500 && !isDone(p.n, b); k++) {
        const st = hintFor(p, b, known);
        if (!st || st.kind === 'wrong') break;
        if (st.place) b[st.place[0]] = st.place[1];
        else
          for (const [i, m] of st.elim) {
            if (m & (1 << (p.answer[i] - 1))) hints = false;
            known[i] = (known[i] || 0) | m;
          }
      }
      if (!isDone(p.n, b)) hints = false;
    }
    ok(`${lv.name}: 답이 하나`, one);
    ok(`${lv.name}: 정한 풀이법으로 풀림`, tier);
    ok(`${lv.name}: 힌트만으로 끝까지`, hints);
  }
  const passed = results.filter((x) => x.pass).length;
  return { passed, total: results.length, results };
}
