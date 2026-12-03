// 역사왕중왕전-중학교 — 규칙 엔진 (브라우저·서버 공용, 화면 없음)
// 시간은 모두 서버 시각(ms)으로 받음: 클라이언트 시계는 믿지 않음.
// 진행: read(문제 읽기 3초, 못 누름) → answer(20초) → reveal(정답·해설) → rank(점수·순위) → 다음 문제 … → over
import { QUESTIONS, KINGS } from './questions.js';

export const READ_MS = 3000;
export const ANSWER_MS = 20000;
export const SOLO_ANSWER_MS = 30000;
export const REVEAL_MS = 5000;
export const RANK_MS = 4000;
/** 속도 판정 여유: 보기가 열린 뒤 이 시간 안에 도착한 답은 속도 보너스 만점 (폴링 지연 1~2초 흡수) */
export const GRACE_MS = 1500;
/** 마감 뒤에도 이만큼은 받아 줌 (늦게 화면이 열린 사람 보호, 보너스는 0) */
export const LATE_MS = 1500;
export const BASE = 500;
export const SPEED = 500;
export const STREAK_FROM = 3;
export const STREAK_BONUS = 100;
export const COUNTS = [5, 10, 15];
export const ERAS = ['all', 'early', 'late'];
export const ERA_NAMES = { all: '전체', early: '조선 전기 (태조~명종)', late: '조선 후기 (선조~철종)' };

const BY_ID = {};
QUESTIONS.forEach((q) => (BY_ID[q.id] = q));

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
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

/** 문제 고르기: 왕이 겹치지 않게 고루 (같은 왕은 되도록 한 번) */
function pickQuestions(count, era, r) {
  const pool = QUESTIONS.filter((q) => era === 'all' || q.era === era);
  const groups = {};
  shuffle(pool.slice(), r).forEach((q) => (groups[q.king] = groups[q.king] || []).push(q));
  const kings = shuffle(Object.keys(groups), r);
  const out = [];
  while (out.length < count && kings.some((k) => groups[k].length)) {
    for (const k of kings) {
      if (out.length >= count) break;
      if (groups[k].length) out.push(groups[k].pop());
    }
  }
  return shuffle(out, r);
}

/**
 * @param {{n:number, count?:number, era?:string, seed?:number, solo?:boolean, bots?:(string|null)[], now:number}} o
 * bots[seat] = 'easy'|'normal'|'hard' 이면 봇, 아니면 사람
 */
export function newGame(o) {
  const r = rng(o.seed || Date.now());
  const count = COUNTS.indexOf(o.count) >= 0 ? o.count : 10;
  const era = ERAS.indexOf(o.era) >= 0 ? o.era : 'all';
  const qs = pickQuestions(count, era, r).map((q) => ({ id: q.id, order: shuffle([0, 1, 2, 3], r) }));
  const n = o.n;
  return {
    n,
    count: qs.length,
    era,
    solo: !!o.solo,
    bots: (o.bots || []).slice(0, n).concat(new Array(Math.max(0, n - (o.bots || []).length)).fill(null)),
    seed: Math.floor(r() * 1e9),
    qs,
    i: 0,
    phase: 'read',
    t0: o.now,
    openAt: 0,
    answers: [], // answers[문제][자리] = { c: 보기(화면 순서), ms: 걸린 시간 } | null
    plan: [], // 이번 문제 봇 계획 [{ at, c }]
    gained: new Array(n).fill(0), // 이번 문제에서 얻은 점수
    scores: new Array(n).fill(0),
    correct: new Array(n).fill(0),
    streak: new Array(n).fill(0),
    msSum: new Array(n).fill(0),
    msCount: new Array(n).fill(0),
    prevRank: [],
  };
}

export const limitOf = (g) => (g.solo ? SOLO_ANSWER_MS : ANSWER_MS);
export const questionOf = (g, k = g.i) => BY_ID[g.qs[k].id];
/** 화면에 보이는 보기 순서 */
export function choicesOf(g, k = g.i) {
  const q = questionOf(g, k);
  return g.qs[k].order.map((j) => q.choices[j]);
}
/** 화면 순서로 본 정답 번호 */
export function correctOf(g, k = g.i) {
  return g.qs[k].order.indexOf(questionOf(g, k).answer);
}

/** 속도 보너스 포함 점수 (연속 보너스 제외) */
export function pointsFor(ms, limit = ANSWER_MS) {
  const t = Math.max(0, ms - GRACE_MS);
  const ratio = Math.max(0, Math.min(1, 1 - t / (limit - GRACE_MS)));
  return BASE + Math.round(SPEED * ratio);
}

const BOT = {
  easy: { acc: 0.5, t: [7000, 16000] },
  normal: { acc: 0.68, t: [4500, 12000] },
  hard: { acc: 0.86, t: [2200, 8000] },
};

function planBots(g) {
  const r = rng(g.seed + g.i * 7919);
  const q = questionOf(g);
  const ok = correctOf(g);
  g.plan = g.bots.map((d) => {
    if (!d) return null;
    const b = BOT[d] || BOT.normal;
    const acc = Math.max(0.2, b.acc - (q.level - 1) * 0.08);
    const right = r() < acc;
    let c = ok;
    if (!right) {
      const wrong = [0, 1, 2, 3].filter((x) => x !== ok);
      c = wrong[Math.floor(r() * 3)];
    }
    const at = Math.round(b.t[0] + (b.t[1] - b.t[0]) * (r() * 0.6 + r() * 0.4));
    return { at: Math.min(at, limitOf(g) - 500), c };
  });
}

/** 다음에 상태가 바뀌는 시각 (이 시각이 지나면 tick 필요) */
export function nextAt(g) {
  if (g.phase === 'read') return g.t0 + READ_MS;
  if (g.phase === 'answer') {
    let t = g.openAt + limitOf(g) + LATE_MS;
    const ans = g.answers[g.i] || [];
    g.plan.forEach((p, s) => p && !ans[s] && (t = Math.min(t, g.openAt + p.at)));
    return t;
  }
  if (g.phase === 'reveal') return g.solo ? Infinity : g.t0 + REVEAL_MS;
  if (g.phase === 'rank') return g.t0 + RANK_MS;
  return Infinity;
}

/** 시간이 흐른 만큼 진행. 바뀌었으면 true */
export function tick(g, now) {
  let changed = false;
  for (let guard = 0; guard < 20; guard++) {
    if (g.phase === 'read' && now >= g.t0 + READ_MS) {
      g.phase = 'answer';
      g.openAt = g.t0 + READ_MS;
      g.answers[g.i] = new Array(g.n).fill(null);
      planBots(g);
    } else if (g.phase === 'answer') {
      const ans = g.answers[g.i];
      let moved = false;
      g.plan.forEach((p, s) => {
        if (p && !ans[s] && now >= g.openAt + p.at) {
          ans[s] = { c: p.c, ms: p.at };
          moved = true;
        }
      });
      const end = g.openAt + limitOf(g) + LATE_MS;
      if (ans.every((a) => a) || now >= end) {
        close(g, Math.min(now, end));
      } else if (!moved) break;
    } else if (g.phase === 'reveal' && !g.solo && now >= g.t0 + REVEAL_MS) {
      g.phase = 'rank';
      g.t0 += REVEAL_MS;
    } else if (g.phase === 'rank' && now >= g.t0 + RANK_MS) {
      next(g, g.t0 + RANK_MS);
    } else break;
    changed = true;
  }
  return changed;
}

function close(g, at) {
  const ans = g.answers[g.i];
  const ok = correctOf(g);
  g.prevRank = ranking(g);
  for (let s = 0; s < g.n; s++) {
    const a = ans[s];
    let pts = 0;
    if (a) {
      g.msSum[s] += a.ms;
      g.msCount[s]++;
    }
    if (a && a.c === ok) {
      g.streak[s]++;
      g.correct[s]++;
      pts = pointsFor(a.ms, limitOf(g)) + (g.streak[s] >= STREAK_FROM ? STREAK_BONUS : 0);
    } else g.streak[s] = 0;
    g.gained[s] = pts;
    g.scores[s] += pts;
  }
  g.phase = 'reveal';
  g.t0 = at;
}

function next(g, at) {
  if (g.i + 1 >= g.count) {
    g.phase = 'over';
    g.t0 = at;
    return;
  }
  g.i++;
  g.phase = 'read';
  g.t0 = at;
  g.plan = [];
}

/** 혼자 풀기: 해설을 다 읽고 '다음 문제' */
export function soloNext(g, now) {
  if (!g.solo || g.phase !== 'reveal') return false;
  next(g, now);
  return true;
}

/**
 * 답 고르기 (한 번만). 시간은 서버가 받은 시각 기준
 * @returns {{ok:boolean, error?:string}}
 */
export function answer(g, seat, c, now) {
  tick(g, now);
  if (g.phase !== 'answer') return { ok: false, error: g.phase === 'read' ? '아직 보기가 열리지 않았어요.' : '이 문제는 끝났어요.' };
  if (!(c >= 0 && c <= 3) || c !== Math.floor(c)) return { ok: false, error: '보기를 골라 주세요.' };
  const ans = g.answers[g.i];
  if (ans[seat]) return { ok: false, error: '이미 답했어요. 답은 바꿀 수 없어요.' };
  if (now > g.openAt + limitOf(g) + LATE_MS) return { ok: false, error: '시간이 끝났어요.' };
  ans[seat] = { c, ms: Math.max(0, Math.min(now - g.openAt, limitOf(g))) };
  tick(g, now);
  return { ok: true };
}

/** 순위: 점수 → 정답 수 → 평균 응답 시간 짧은 순 */
export function ranking(g) {
  const avg = (s) => (g.msCount[s] ? g.msSum[s] / g.msCount[s] : Infinity);
  return [...Array(g.n).keys()].sort((a, b) => g.scores[b] - g.scores[a] || g.correct[b] - g.correct[a] || avg(a) - avg(b) || a - b);
}

/**
 * 한 사람에게 보낼 상태. 정답·남의 답은 문제가 끝나기 전(read/answer)에는 절대 넣지 않음
 * @param {number} seat  -1이면 구경꾼(📺 테이블 화면)
 */
export function publicView(g, seat, now) {
  const done = g.phase === 'reveal' || g.phase === 'rank' || g.phase === 'over';
  const q = g.phase === 'over' ? null : questionOf(g);
  const ans = g.answers[g.i] || [];
  const v = {
    phase: g.phase,
    i: g.i,
    count: g.count,
    era: g.era,
    solo: g.solo,
    now,
    t0: g.t0,
    readAt: g.phase === 'read' ? g.t0 : 0,
    openAt: g.phase === 'read' ? g.t0 + READ_MS : g.openAt,
    endsAt: (g.phase === 'read' ? g.t0 + READ_MS : g.openAt) + limitOf(g),
    nextAt: nextAt(g) === Infinity ? 0 : nextAt(g),
    limit: limitOf(g),
    q: q ? { text: q.q, king: q.king, level: q.level } : null,
    // 보기는 읽기 단계에도 미리 보내고, 화면은 openAt(서버 시각)에 맞춰 모두 동시에 띄움. 정답은 보내지 않음
    choices: g.phase === 'over' ? null : choicesOf(g),
    answered: ans.filter((a) => a).length,
    mine: seat >= 0 && ans[seat] ? ans[seat].c : -1,
    scores: g.scores.slice(),
    correctCount: g.correct.slice(),
    streak: g.streak.slice(),
    rank: ranking(g),
    prevRank: g.prevRank.slice(),
    gained: done ? g.gained.slice() : null,
    correct: -1,
    explain: '',
    tally: null,
    picks: null,
  };
  if (done && q) {
    v.correct = correctOf(g);
    v.explain = q.explain;
    v.tally = [0, 1, 2, 3].map((c) => ans.filter((a) => a && a.c === c).length);
    v.picks = ans.map((a) => (a ? a.c : -1));
    v.myMs = seat >= 0 && ans[seat] ? ans[seat].ms : -1;
  }
  if (g.phase === 'over' && seat >= 0) v.review = reviewOf(g, seat);
  return v;
}

/** 끝난 뒤 다시 보기: 내 답과 정답, 해설 */
export function reviewOf(g, seat) {
  return g.qs.map((_, k) => {
    const q = questionOf(g, k);
    const a = (g.answers[k] || [])[seat];
    return { q: q.q, king: q.king, choices: choicesOf(g, k), correct: correctOf(g, k), mine: a ? a.c : -1, explain: q.explain };
  });
}

// ---------- 자가 테스트 ----------
export function runSelfTests() {
  const results = [];
  const ok = (name, pass) => results.push({ name, pass: !!pass });
  // 문제 은행 형식
  const ids = new Set();
  const texts = new Set();
  let bad = 0;
  for (const q of QUESTIONS) {
    if (ids.has(q.id) || texts.has(q.q)) bad++;
    ids.add(q.id);
    texts.add(q.q);
    if (!Array.isArray(q.choices) || q.choices.length !== 4 || new Set(q.choices).size !== 4) bad++;
    if (!(q.answer >= 0 && q.answer <= 3)) bad++;
    if (!q.explain || !q.q || [1, 2, 3].indexOf(q.level) < 0 || ['early', 'late'].indexOf(q.era) < 0) bad++;
    if (q.king !== '종합' && KINGS.indexOf(q.king) < 0) bad++;
  }
  ok('문제 은행 80문제 이상', QUESTIONS.length >= 80);
  ok('문제 형식(보기 4개·정답 범위·중복 없음)', bad === 0);
  ok('모든 왕이 문제 은행에 있음', KINGS.every((k) => QUESTIONS.some((q) => q.king === k)));
  ok('조선 전기·후기 모두 15문제 이상', QUESTIONS.filter((q) => q.era === 'early').length >= 15 && QUESTIONS.filter((q) => q.era === 'late').length >= 15);

  // 점수 계산
  ok('여유 시간 안이면 만점 1000', pointsFor(0) === 1000 && pointsFor(GRACE_MS) === 1000);
  ok('마감에 맞으면 500', pointsFor(ANSWER_MS) === 500);
  ok('빠를수록 점수가 큼', pointsFor(5000) > pointsFor(10000));

  // 진행
  let now = 1000000;
  const g = newGame({ n: 3, count: 5, seed: 7, now, bots: [null, null, 'hard'] });
  ok('5문제', g.qs.length === 5);
  ok('읽기 단계에는 못 누름', !answer(g, 0, 0, now + 100).ok);
  let v = publicView(g, 0, now + 100);
  ok('읽기 단계에는 정답 없음', v.choices.length === 4 && v.correct === -1 && !JSON.stringify(v).includes('"answer"'));
  now += READ_MS;
  tick(g, now);
  ok('3초 뒤 보기 공개', g.phase === 'answer');
  v = publicView(g, 1, now);
  ok('답 받는 중에는 정답이 view에 없음', v.correct === -1 && v.tally === null && v.picks === null && v.gained === null);
  const right = correctOf(g);
  ok('정답 고르기', answer(g, 0, right, now + 1000).ok);
  ok('답 바꾸기 금지', !answer(g, 0, (right + 1) % 4, now + 1200).ok);
  v = publicView(g, 1, now + 1300);
  ok('남이 고른 답은 숫자만', v.answered >= 1 && v.mine === -1 && v.picks === null);
  ok('사람 한 명 남으면 계속 기다림', g.phase === 'answer');
  // 시간 초과
  tick(g, now + ANSWER_MS + LATE_MS + 10);
  ok('시간 끝나면 공개', g.phase === 'reveal');
  ok('시간 초과는 0점', g.gained[1] === 0);
  ok('여유 안 정답은 1000점', g.gained[0] === 1000);
  v = publicView(g, 1, now + ANSWER_MS + LATE_MS + 20);
  ok('공개 뒤에는 정답·해설·집계', v.correct === right && v.explain && v.tally.reduce((a, b) => a + b, 0) === v.answered);
  // 끝까지
  let t = now + ANSWER_MS + LATE_MS + 20;
  for (let k = 0; k < 200 && g.phase !== 'over'; k++) {
    t += 700;
    if (g.phase === 'answer') {
      answer(g, 0, correctOf(g), t);
      answer(g, 1, (correctOf(g) + 1) % 4, t);
    }
    tick(g, t);
  }
  ok('끝까지 진행', g.phase === 'over');
  ok('연속 정답 보너스', g.correct[0] === 5 && g.scores[0] > 5 * 900 + STREAK_BONUS * 2);
  ok('틀린 사람 0점', g.scores[1] === 0);
  ok('다시 보기 5문제', reviewOf(g, 0).length === 5 && reviewOf(g, 0).every((x) => x.mine === x.correct));

  // 동점: 정답 수 → 평균 시간
  const h = newGame({ n: 3, count: 5, seed: 3, now: 0 });
  h.scores = [1000, 1000, 1000];
  h.correct = [1, 2, 2];
  h.msSum = [0, 9000, 3000];
  h.msCount = [1, 1, 1];
  ok('동점이면 정답 수, 그다음 평균 시간', ranking(h).join() === '2,1,0');

  // 봇끼리 많이
  let errs = 0;
  for (let k = 0; k < 60; k++) {
    let tt = 0;
    const b = newGame({ n: 4, count: [5, 10, 15][k % 3], era: ERAS[k % 3], seed: k + 1, now: tt, bots: ['easy', 'normal', 'hard', 'hard'] });
    for (let s = 0; s < 500 && b.phase !== 'over'; s++) {
      tt = Math.max(tt + 50, nextAt(b));
      tick(b, tt);
    }
    if (b.phase !== 'over') errs++;
    if (b.scores.some((x) => x < 0 || x > b.count * (SPEED + BASE + STREAK_BONUS))) errs++;
    if (b.qs.length !== [5, 10, 15][k % 3]) errs++;
  }
  ok('봇끼리 60판 모두 끝남', errs === 0);
  // 혼자 풀기: 공개 뒤 '다음'을 눌러야 넘어감
  const so = newGame({ n: 1, count: 5, seed: 9, now: 0, solo: true });
  tick(so, READ_MS);
  answer(so, 0, 0, READ_MS + 500);
  tick(so, READ_MS + 600000);
  ok('혼자 풀기는 해설에서 기다림', so.phase === 'reveal');
  ok('다음 문제', soloNext(so, READ_MS + 600001) && so.phase === 'read' && so.i === 1);
  const passed = results.filter((x) => x.pass).length;
  return { passed, total: results.length, results };
}
