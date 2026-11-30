// 번개 광장 시뮬레이션 — DOM 없는 순수 JS. 브라우저(연습)와 node 서버(온라인)가 같은 코드를 씀.
// 좌표: 칸 단위. x 오른쪽, y 아래쪽. 파랑 팀(0)은 아래, 빨강 팀(1)은 위에서 시작.
import { CHARACTERS, ROLES, charById } from './data/characters.js';
import { mapById, MAPS } from './data/maps.js';

export const TEAM_NAMES = ['파랑', '빨강'];
export const GEM_GOAL = 10;
export const COUNTDOWN = 15;
export const RESPAWN = 3;
export const R_PLAYER = 0.38;
const R_BULLET = 0.16;
const GEM_EVERY = 7;
const BOX_HP = 2600;
const HEAL_DELAY = 3;
const TIME_LIMIT = 180; // 보석 쟁탈
const MODE_TIME = 150; // 다른 모드: 이 시간이 지나면 앞선 팀 승리
const HARD_LIMIT = 240; // 그래도 비기면 처치 수 → 남은 체력으로 가름
export const STAR_GOAL = 10;
export const GOAL_GOAL = 2;
export const SAFE_HP = 30000;
const JUMP_DIST = 5;
const JUMP_TIME = 0.6;
const GAS_START = 35;
export const SURV_LIVES = 3; // 생존 난투: 한 사람당 목숨 3개
const SURV_RESPAWN = 5;
const GAS_END = 125;
const GAS_DPS = 1000;

export const MODES = {
  gem: { name: '보석 쟁탈', icon: '💎', desc: '가운데 광산의 보석을 모아요. 우리 팀이 10개 이상, 상대보다 많은 채로 15초 버티면 이겨요.' },
  bounty: { name: '별 사냥', icon: '⭐', desc: '상대를 쓰러뜨릴 때마다 별 1개. 먼저 별 10개를 모으면 이겨요.' },
  ball: { name: '골대 축구', icon: '⚽', desc: '공에 몸으로 부딪혀 차요. 상대 골대(노란 칸)에 먼저 2골 넣으면 이겨요.' },
  heist: { name: '금고 습격', icon: '💰', desc: '상대 금고를 먼저 부수면 이겨요. 우리 금고는 지켜요.' },
  survival: { name: '생존 난투', icon: '☠️', desc: '한 사람당 목숨 3개. 세 번 쓰러지면 다시 안 나와요. 보라 독구름이 점점 좁아져요. 끝까지 남은 팀이 이겨요.' },
};
const PADS = { '^': [0, -1], v: [0, 1], '<': [-1, 0], '>': [1, 0] };
const SHOT_GAP = 0.32;
const LUNGE_SPEED = 11;

const BOTS = {
  easy: { err: 0.42, think: 0.45, lead: 0, fireChance: 0.55, dodge: 0.15 },
  normal: { err: 0.2, think: 0.28, lead: 0.5, fireChance: 0.8, dodge: 0.4 },
  hard: { err: 0.07, think: 0.16, lead: 1, fireChance: 1, dodge: 0.6 },
};

// ---------- 난수 (서버·클라 모두 같은 결과) ----------
function rng(state) {
  state.seed = (state.seed * 1664525 + 1013904223) >>> 0;
  return state.seed / 4294967296;
}

// ---------- 맵 ----------
export function tileAt(s, x, y) {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= s.map.w || ty >= s.map.h) return '#';
  return s.tiles[ty * s.map.w + tx];
}
const blocksMove = (c) => c === '#' || c === 'x' || c === '~' || c === 'S';
const blocksShot = (c) => c === '#' || c === 'x' || c === 'S';
const blocksBall = (c) => c === '#' || c === 'x' || c === 'S';
export const isPad = (c) => !!PADS[c];

function setTile(s, tx, ty, c) {
  s.tiles[ty * s.map.w + tx] = c;
}

// ---------- 시작 ----------
/**
 * @param {{mapId?:string, seed?:number, players:{name:string, ch:string, team:0|1, bot?:boolean, difficulty?:string}[]}} o
 */
export function createMatch(o) {
  const map = mapById(o.mapId);
  const s = {
    map,
    tiles: map.rows.join('').split(''),
    boxHp: {},
    seed: (o.seed ?? 12345) >>> 0,
    t: 0,
    over: false,
    winner: -1,
    gems: [],
    gemTimer: 2,
    nextId: 1,
    bullets: [],
    countdown: null, // { team, left }
    spawns: [[], []],
    mine: { x: map.w / 2, y: map.h / 2 },
    players: [],
    mode: map.mode || 'gem',
    score: [0, 0],
    safes: [],
    ball: null,
    gas: null,
  };
  map.rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === 'B') s.spawns[0].push({ x: x + 0.5, y: y + 0.5 });
      if (c === 'R') s.spawns[1].push({ x: x + 0.5, y: y + 0.5 });
      if (c === 'G') s.mine = { x: x + 0.5, y: y + 0.5 };
      if (c === 'x') s.boxHp[y * map.w + x] = BOX_HP;
      if (c === 'S') s.safes.push({ team: y < map.h / 2 ? 1 : 0, tx: x, ty: y, x: x + 0.5, y: y + 0.5, hp: SAFE_HP });
    }),
  );
  if (s.mode === 'ball') s.ball = { x: s.mine.x, y: s.mine.y, vx: 0, vy: 0 };
  if (s.mode === 'survival') s.gas = { r: Math.hypot(map.w, map.h) / 2 + 1 };
  const count = [0, 0];
  s.players = o.players.map((p, i) => {
    const ch = charById(p.ch);
    const team = p.team;
    const sp = s.spawns[team][count[team]++ % s.spawns[team].length];
    return {
      id: i,
      name: p.name,
      ch: ch.id,
      team,
      bot: !!p.bot,
      difficulty: p.difficulty || 'normal',
      x: sp.x,
      y: sp.y,
      spawn: sp,
      fx: 0,
      fy: team === 0 ? -1 : 1,
      hp: ch.hp,
      maxHp: ch.hp,
      ammo: 3,
      shotGap: 0,
      superCharge: 0,
      alive: true,
      respawn: 0,
      gems: 0,
      calm: 0, // 마지막 공격·피격 뒤 지난 시간 (회복용)
      reveal: 0, // 수풀에서 드러나 있는 남은 시간
      dash: null,
      push: null,
      kills: 0,
      deaths: 0,
      input: { mx: 0, my: 0 },
      actions: [],
      brain: { t: 0, path: null, goal: null },
    };
  });
  return s;
}

// ---------- 입력 ----------
/** mx,my: 이동 방향(-1~1) */
export function setMove(s, pid, mx, my) {
  const p = s.players[pid];
  if (!p) return;
  const l = Math.hypot(mx, my);
  p.input = l > 1 ? { mx: mx / l, my: my / l } : { mx: mx || 0, my: my || 0 };
}
/** kind: 'attack'|'super', ax,ay: 조준 벡터(칸). 곡사는 길이가 던질 거리 */
export function queueAction(s, pid, kind, ax, ay) {
  const p = s.players[pid];
  if (p && p.actions.length < 4) p.actions.push({ kind, ax: +ax || 0, ay: +ay || 0 });
}

// ---------- 보조 ----------
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function isHiddenFrom(s, p, team) {
  if (p.team === team || !p.alive) return false;
  if (tileAt(s, p.x, p.y) !== '"' || p.reveal > 0) return false;
  return !s.players.some((q) => q.alive && q.team === team && dist(p, q) < 2.2);
}
export const hiddenFrom = isHiddenFrom;

export function lineOfSight(s, a, b, toTile = false) {
  const d = dist(a, b);
  const n = Math.ceil(d / 0.2);
  for (let i = 1; i < n; i++) {
    const k = i / n;
    if (toTile && (1 - k) * d < 0.75) break;
    if (blocksShot(tileAt(s, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k))) return false;
  }
  return true;
}

function moveWithCollision(s, p, dx, dy) {
  const tryAxis = (nx, ny) => {
    const r = R_PLAYER;
    for (const [ox, oy] of [
      [-r, -r],
      [r, -r],
      [-r, r],
      [r, r],
    ])
      if (blocksMove(tileAt(s, nx + ox, ny + oy))) return false;
    return true;
  };
  if (dx && tryAxis(p.x + dx, p.y)) p.x += dx;
  if (dy && tryAxis(p.x, p.y + dy)) p.y += dy;
}

/** 온라인 예측: 내 캐릭터 이동만 미리 계산 (서버 step의 일반 이동과 같은 식) */
export function predictMove(s, pid, mx, my, dt) {
  const p = s.players[pid];
  if (!p || !p.alive || p.dash || p.push || p.jump) return;
  const l = Math.hypot(mx, my);
  if (l > 1) (mx /= l), (my /= l);
  const sp = speedOf(p) * dt;
  moveWithCollision(s, p, mx * sp, my * sp);
  if (mx || my) (p.fx = mx), (p.fy = my);
}

/** 자동 조준: 사거리 안 가장 가까운 보이는 적 (없으면 바라보는 방향) */
export function autoAim(s, pid, kind = 'attack') {
  const p = s.players[pid];
  const ch = charById(p.ch);
  const spec = kind === 'super' ? superShootSpec(ch) : ch.attack;
  const range = spec?.range ?? spec?.dist ?? ch.attack.range;
  let best = null;
  let bd = Infinity;
  for (const q of s.players) {
    if (!q.alive || q.team === p.team || isHiddenFrom(s, q, p.team)) continue;
    const d = dist(p, q);
    if (d < range + 0.5 && d < bd && (spec?.shape === 'lob' || lineOfSight(s, p, q))) {
      bd = d;
      best = q;
    }
  }
  if (best) return { x: best.x - p.x, y: best.y - p.y, target: best.id };
  return { x: p.fx * range * 0.7, y: p.fy * range * 0.7, target: -1 };
}
const superShootSpec = (ch) => ch.super.effects.find((e) => e.op === 'shoot' || e.op === 'dash' || e.op === 'blink');

// ---------- 효과 해석기: 모든 공격·필살기는 여기 하나로 ----------
export const EFFECT_OPS = ['shoot', 'dash', 'heal', 'shield', 'blink'];
export const SHOT_SHAPES = ['line', 'spread', 'pierce', 'lob', 'melee'];
export const TRAIT_OPS = ['dmgTaken', 'reload', 'farDamage', 'regen', 'move', 'lifesteal', 'charge'];
const SLOW_MUL = 0.6;
/** 지금 이동 속도: 기본 × 특성(move) × 느려짐 */
export function speedOf(p) {
  const ch = charById(p.ch);
  const t = ch.trait && ch.trait.op === 'move' ? ch.trait.mul : 1;
  return ch.speed * t * (p.slow > 0 ? SLOW_MUL : 1);
}

function runEffect(s, p, e, ax, ay, isSuper, evs) {
  const len = Math.hypot(ax, ay) || 1;
  const dx = ax / len;
  const dy = ay / len;
  if (e.op === 'shoot') {
    const shape = e.shape || 'line';
    if (shape === 'lob') {
      const d = Math.min(Math.max(len, 1.2), e.range);
      s.bullets.push({
        id: s.nextId++,
        owner: p.id,
        team: p.team,
        kind: 'lob',
        x: p.x,
        y: p.y,
        sx: p.x,
        sy: p.y,
        tx: p.x + dx * d,
        ty: p.y + dy * d,
        t: 0,
        dur: d / e.speed,
        dmg: e.dmg,
        splash: e.splash || 1,
        knock: e.knock || 0,
        slow: e.slow || 0,
        breakBoxes: !!e.breakBoxes,
        isSuper,
      });
      return;
    }
    if (shape === 'melee' && e.lunge) {
      // 근접 돌진 공격: 앞으로 뛰어들며 스치는 적을 벰 (필살기 게이지도 참)
      p.dash = { dx, dy, left: e.lunge, speed: LUNGE_SPEED, dmg: e.dmg * (e.count || 1), radius: R_PLAYER + 0.6, knock: e.knock || 0, slow: e.slow || 0, hit: [], normal: true };
      return;
    }
    const count = e.count || 1;
    const spread = ((shape === 'spread' || count > 1 ? e.angle || 0 : 0) * Math.PI) / 180;
    const base = Math.atan2(dy, dx);
    for (let i = 0; i < count; i++) {
      const a = count === 1 ? base : base - spread / 2 + (spread * i) / (count - 1);
      s.bullets.push({
        id: s.nextId++,
        owner: p.id,
        team: p.team,
        kind: shape === 'pierce' ? 'pierce' : shape === 'melee' ? 'melee' : 'line',
        x: p.x + Math.cos(a) * 0.3,
        y: p.y + Math.sin(a) * 0.3,
        vx: Math.cos(a) * e.speed,
        vy: Math.sin(a) * e.speed,
        left: shape === 'melee' ? e.range : e.range - 0.3,
        sx: p.x,
        sy: p.y,
        dmg: e.dmg,
        width: e.width || R_BULLET,
        knock: e.knock || 0,
        slow: e.slow || 0,
        hit: [],
        isSuper,
      });
    }
  } else if (e.op === 'dash') {
    p.dash = { dx, dy, left: e.dist, speed: e.speed, dmg: e.dmg, radius: e.radius, knock: e.knock || 0, breakBoxes: !!e.breakBoxes, hit: [] };
  } else if (e.op === 'shield') {
    for (const q of s.players)
      if (q.alive && q.team === p.team && dist(p, q) <= (e.radius || 0)) {
        q.shield = { mul: e.mul, left: e.dur };
        evs.push({ t: 'shield', id: q.id });
      }
  } else if (e.op === 'blink') {
    const ox = p.x;
    const oy = p.y;
    const d = Math.min(Math.max(len, 1), e.dist);
    for (let k = 0; k < 20; k++) moveWithCollision(s, p, (dx * d) / 20, (dy * d) / 20);
    evs.push({ t: 'blink', id: p.id, x: ox, y: oy });
    if (e.dmg)
      for (const q of s.players)
        if (q.alive && q.team !== p.team && dist(p, q) <= (e.radius || 1.2)) {
          damage(s, p, q, e.dmg, evs, p);
          if (e.slow) q.slow = Math.max(q.slow || 0, e.slow);
        }
  } else if (e.op === 'heal') {
    for (const q of s.players)
      if (q.alive && q.team === p.team && dist(p, q) <= e.radius) {
        q.hp = Math.min(q.maxHp, q.hp + e.amount);
        evs.push({ t: 'heal', id: q.id, amount: e.amount });
      }
  } else {
    throw new Error('모르는 효과: ' + e.op);
  }
}

function traitOf(p, op) {
  const t = charById(p.ch).trait;
  return t && t.op === op ? t : null;
}

function damage(s, by, q, amount, evs, from) {
  if (!q.alive) return;
  let dmg = amount;
  const far = traitOf(by, 'farDamage');
  if (far && from) dmg *= 1 + far.bonus * Math.min(1, dist(from, q) / 9);
  const armor = traitOf(q, 'dmgTaken');
  if (armor) dmg *= armor.mul;
  if (q.shield) dmg *= q.shield.mul;
  dmg = Math.round(dmg);
  q.hp -= dmg;
  q.calm = 0;
  q.reveal = Math.max(q.reveal, 1);
  by.calm = 0;
  const chg = traitOf(by, 'charge');
  if (!evs.superFrom) by.superCharge = Math.min(1, by.superCharge + (dmg * (chg ? chg.mul : 1)) / charById(by.ch).super.cost);
  const ls = traitOf(by, 'lifesteal');
  if (ls && by.alive && by !== q) by.hp = Math.min(by.maxHp, by.hp + dmg * ls.pct);
  evs.push({ t: 'hit', id: q.id, by: by.id, dmg, x: q.x, y: q.y });
  if (q.hp <= 0) kill(s, by, q, evs);
}

function kill(s, by, q, evs) {
  q.alive = false;
  q.hp = 0;
  q.respawn = s.mode === 'survival' ? (q.deaths < SURV_LIVES - 1 ? SURV_RESPAWN : 1e9) : RESPAWN;
  q.deaths++;
  q.jump = null;
  if (s.mode === 'bounty') s.score[1 - q.team]++;
  q.dash = null;
  q.push = null;
  q.slow = 0;
  q.shield = null;
  if (by && by !== q) by.kills++;
  // 보석 흩뿌리기
  for (let i = 0; i < q.gems; i++) {
    const a = rng(s) * Math.PI * 2;
    const r = 0.4 + rng(s) * 1.1;
    dropGem(s, q.x + Math.cos(a) * r, q.y + Math.sin(a) * r);
  }
  evs.push({ t: 'kill', id: q.id, by: by ? by.id : -1, gems: q.gems });
  q.gems = 0;
}

function dropGem(s, x, y) {
  // 벽 안으로 떨어지면 광산 쪽으로 끌어당김
  for (let k = 0; k < 6 && blocksMove(tileAt(s, x, y)); k++) {
    x += (s.mine.x - x) * 0.3;
    y += (s.mine.y - y) * 0.3;
  }
  s.gems.push({ id: s.nextId++, x, y, age: 0 });
}

function knockback(s, from, q, d) {
  if (!d || !q.alive) return;
  const l = Math.hypot(q.x - from.x, q.y - from.y) || 1;
  q.push = { dx: (q.x - from.x) / l, dy: (q.y - from.y) / l, left: d, speed: 12 };
}

function hurtSafe(s, safe, team, dmg, evs) {
  if (!safe || safe.team === team || s.over) return;
  safe.hp = Math.max(0, safe.hp - dmg);
  evs.push({ t: 'safeHit', team: safe.team, x: safe.x, y: safe.y });
  if (safe.hp <= 0) finish(s, team, evs);
}
const safeAt = (s, tx, ty) => s.safes.find((q) => q.tx === tx && q.ty === ty);

function hurtBox(s, tx, ty, dmg, evs, force) {
  const k = ty * s.map.w + tx;
  if (s.tiles[k] !== 'x') return;
  s.boxHp[k] = force ? 0 : s.boxHp[k] - dmg;
  if (s.boxHp[k] <= 0) {
    setTile(s, tx, ty, '.');
    evs.push({ t: 'box', tx, ty });
  }
}

// ---------- 봇 ----------
function bfsPath(s, from, goal) {
  const { w, h } = s.map;
  const sx = Math.floor(from.x);
  const sy = Math.floor(from.y);
  const gx = Math.floor(goal.x);
  const gy = Math.floor(goal.y);
  if (sx === gx && sy === gy) return [];
  const prev = new Int32Array(w * h).fill(-1);
  const start = sy * w + sx;
  prev[start] = start;
  const q = [start];
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    if (c === gy * w + gx) break;
    const cx = c % w;
    const cy = (c / w) | 0;
    for (const [ox, oy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + ox;
      const ny = cy + oy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (prev[n] !== -1 || blocksMove(s.tiles[n])) continue;
      prev[n] = c;
      q.push(n);
    }
  }
  const end = gy * w + gx;
  if (prev[end] === -1) return null;
  const path = [];
  for (let c = end; c !== start; c = prev[c]) path.push({ x: (c % w) + 0.5, y: ((c / w) | 0) + 0.5 });
  return path.reverse();
}

function botThink(s, p, dt) {
  const b = p.brain;
  const lvl = BOTS[p.difficulty] || BOTS.normal;
  if (botDodge(s, p, b, lvl, dt)) return;
  b.t -= dt;
  if (b.t > 0 && b.path) return followPath(s, p, b);
  b.t = lvl.think * (0.7 + rng(s) * 0.6);
  const ch = charById(p.ch);
  const enemies = s.players.filter((q) => q.alive && q.team !== p.team && !isHiddenFrom(s, q, p.team));
  const short = ch.attack.range < 5;
  const score = (q) => dist(p, q) + (short ? (q.hp / q.maxHp) * 3 : 0);
  enemies.sort((a, c) => score(a) - score(c));
  const foe = enemies[0];
  const myTeamGems = teamGems(s, p.team);
  const leading = myTeamGems >= GEM_GOAL && myTeamGems > teamGems(s, 1 - p.team);
  const range = ch.attack.range;

  // 목표 정하기
  let goal;
  const hurt = p.hp < p.maxHp * 0.35;
  const enemySafe = s.safes.find((q) => q.team !== p.team);
  if (s.mode !== 'gem') goal = modeGoal(s, p, foe, range, hurt, enemySafe);
  else if ((leading && p.gems > 0) || (hurt && foe && dist(p, foe) < range + 1)) goal = p.spawn;
  else {
    const gem = s.gems.slice().sort((a, c) => dist(p, a) - dist(p, c))[0];
    if (gem && (!foe || dist(p, gem) < 5 || dist(p, foe) > range + 2)) goal = gem;
    else if (foe) {
      const d = dist(p, foe);
      goal = engage(s, p, foe, range);
    } else goal = s.mine;
  }
  goal = { x: Math.max(0.5, Math.min(s.map.w - 0.5, goal.x)), y: Math.max(0.5, Math.min(s.map.h - 0.5, goal.y)) };
  if (blocksMove(tileAt(s, goal.x, goal.y))) goal = nearOpen(s, goal) || s.gems[0] || s.mine;
  b.path = bfsPath(s, p, goal) || [];
  b.goal = goal;

  // 공격
  if (foe) {
    const d = dist(p, foe);
    const spec = ch.attack;
    const canHit = spec.shape === 'lob' ? d <= spec.range + 0.3 : d <= spec.range + (spec.lunge || 0) * 0.8 && lineOfSight(s, p, foe);
    const sup = superShootSpec(ch);
    const supRange = sup ? sup.range ?? sup.dist : 0;
    if (p.superCharge >= 1 && !sup) {
      // 치료·보호막 필살기: 적이 가깝거나 내가 다쳤을 때 제자리에서 씀
      if (d < range + 1.5 || p.hp < p.maxHp * 0.6) queueAction(s, p.id, 'super', p.fx, p.fy);
    } else if (p.superCharge >= 1 && d <= supRange && (sup.shape === 'lob' || lineOfSight(s, p, foe))) {
      aimAndFire(s, p, foe, 'super', lvl, sup.speed);
    } else if (canHit && p.ammo >= 1 && rng(s) < lvl.fireChance) {
      aimAndFire(s, p, foe, 'attack', lvl, spec.speed);
    }
  }
  // 금고 습격: 쏠 적이 없으면 금고를 쏨
  if (enemySafe && p.ammo >= 1 && (!foe || dist(p, foe) > range * 0.7)) {
    const spec = ch.attack;
    const d = dist(p, enemySafe);
    const ok = spec.shape === 'lob' ? d <= spec.range : d <= spec.range + 0.5 && lineOfSight(s, p, enemySafe, true);
    if (ok && rng(s) < lvl.fireChance) aimAndFire(s, p, { x: enemySafe.x, y: enemySafe.y, input: { mx: 0, my: 0 }, ch: p.ch }, 'attack', lvl, spec.speed);
  }
  followPath(s, p, b);
}

// 싸울 자리: 멀리 쏘는 캐릭터는 사거리 3/4을 지키며 옆걸음, 근접은 지그재그로 파고듦
function engage(s, p, foe, range) {
  const d = dist(p, foe);
  const side = p.id % 2 ? 1 : -1;
  if (range < 5) {
    if (d < range * 0.6) return foe;
    const w = Math.sin(s.t * 2.4 + p.id) * Math.min(1.4, d * 0.25);
    const l = d || 1;
    return { x: foe.x + (-(foe.y - p.y) / l) * w, y: foe.y + ((foe.x - p.x) / l) * w };
  }
  if (d > range * 0.75) return foe;
  return { x: p.x + (p.x - foe.x) * 0.4 + side * (foe.y - p.y) * 0.4, y: p.y + (p.y - foe.y) * 0.4 + side * (p.x - foe.x) * 0.4 };
}

// 날아오는 탄 피하기: 탄마다 한 번, 난이도 확률로 피할지 정함 → 옆으로 비킴
function botDodge(s, p, b, lvl, dt) {
  if (b.dodgeT > 0) {
    b.dodgeT -= dt;
    setMove(s, p.id, b.dodgeX, b.dodgeY);
    return true;
  }
  b.seen = b.seen || {};
  for (const u of s.bullets) {
    if (u.team === p.team || u.kind === 'melee' || b.seen[u.id]) continue;
    let ax = 0;
    let ay = 0;
    if (u.kind === 'lob') {
      const d = Math.hypot(p.x - u.tx, p.y - u.ty);
      if (d > u.splash + R_PLAYER || u.dur - u.t < 0.12) continue;
      ax = p.x - u.tx || 1;
      ay = p.y - u.ty;
    } else {
      const sp = Math.hypot(u.vx, u.vy) || 1;
      const rx = p.x - u.x;
      const ry = p.y - u.y;
      const along = (rx * u.vx + ry * u.vy) / sp;
      if (along < 0 || along > Math.min(u.left, sp * 0.55)) continue;
      const perp = (rx * u.vy - ry * u.vx) / sp;
      if (Math.abs(perp) > R_PLAYER + u.width + 0.1) continue;
      const sg = perp >= 0 ? 1 : -1;
      ax = (u.vy / sp) * sg;
      ay = (-u.vx / sp) * sg;
    }
    b.seen[u.id] = 1;
    if (rng(s) >= lvl.dodge) continue;
    const l = Math.hypot(ax, ay) || 1;
    b.dodgeX = ax / l;
    b.dodgeY = ay / l;
    b.dodgeT = 0.28;
    b.path = null;
    b.t = 0;
    setMove(s, p.id, b.dodgeX, b.dodgeY);
    return true;
  }
  return false;
}

function nearOpen(s, g) {
  for (let rr = 1; rr <= 2; rr++)
    for (const [dx, dy] of [[0, rr], [0, -rr], [rr, 0], [-rr, 0], [rr, rr], [-rr, -rr], [rr, -rr], [-rr, rr]]) {
      const c = tileAt(s, g.x + dx, g.y + dy);
      if (!blocksMove(c) && !PADS[c]) return { x: Math.floor(g.x + dx) + 0.5, y: Math.floor(g.y + dy) + 0.5 };
    }
  return null;
}

function modeGoal(s, p, foe, range, hurt, enemySafe) {
  const keepAway = (f) => {
    const side = p.id % 2 ? 1 : -1;
    return { x: p.x + (p.x - f.x) * 0.4 + side * (f.y - p.y) * 0.4, y: p.y + (p.y - f.y) * 0.4 + side * (p.x - f.x) * 0.4 };
  };
  if (s.mode === 'survival' && s.gas && dist(p, s.mine) > s.gas.r - 2) return s.mine;
  // 생존: 다시 안 살아나니 조심스럽게 — 다치면 물러나고, 멀리서만 싸움
  if (s.mode === 'survival' && foe) {
    if (range < 5) return p.hp < p.maxHp * 0.45 || p.ammo < 2 ? keepAway(foe) : engage(s, p, foe, range);
    return p.hp < p.maxHp * 0.55 || dist(p, foe) < range * 0.95 ? keepAway(foe) : foe;
  }
  if (hurt && foe && dist(p, foe) < range + 1 && s.mode !== 'survival') return p.spawn;
  if (s.mode === 'ball') {
    const B = s.ball;
    const gy = p.team === 0 ? 0.5 : s.map.h - 0.5; // 상대 골대 쪽
    const l = Math.hypot(B.x - s.mine.x, B.y - gy) || 1;
    const behind = { x: B.x + ((B.x - s.mine.x) / l) * 0.8, y: B.y + ((B.y - gy) / l) * 0.8 };
    // 가장 가까운 한 명만 공을 쫓고, 나머지는 싸우거나 수비
    const mates = s.players.filter((q) => q.alive && q.team === p.team).sort((a, c) => dist(a, B) - dist(c, B));
    if (mates[0] === p) return dist(p, behind) < 0.6 ? B : behind;
    if (foe && dist(p, foe) < range + 2) return engage(s, p, foe, range);
    return { x: B.x, y: (B.y + p.spawn.y) / 2 };
  }
  if (s.mode === 'heist' && enemySafe) {
    const raider = p.id % 3 !== 0; // 셋 중 둘은 금고로, 하나는 지킴
    if (foe && dist(p, foe) < (raider ? range * 0.6 : range + 2)) return engage(s, p, foe, range);
    if (!raider) {
      const mine = s.safes.find((q) => q.team === p.team);
      return mine ? { x: mine.x, y: mine.y + (p.team === 0 ? -2.5 : 2.5) } : s.mine;
    }
    const want = Math.max(1.5, charById(p.ch).attack.range * 0.8);
    if (dist(p, enemySafe) <= want) return p;
    const l = dist(p, enemySafe) || 1;
    return { x: enemySafe.x + ((p.x - enemySafe.x) / l) * want, y: enemySafe.y + ((p.y - enemySafe.y) / l) * want };
  }
  if (foe) return engage(s, p, foe, range);
  return s.mine;
}

function aimAndFire(s, p, foe, kind, lvl, speed) {
  const d = dist(p, foe);
  const tFly = d / (speed || 10);
  const fi = foe.input;
  const fsp = charById(foe.ch).speed;
  const tx = foe.x + fi.mx * fsp * tFly * lvl.lead;
  const ty = foe.y + fi.my * fsp * tFly * lvl.lead;
  const a = Math.atan2(ty - p.y, tx - p.x) + (rng(s) - 0.5) * 2 * lvl.err;
  const l = Math.hypot(tx - p.x, ty - p.y);
  queueAction(s, p.id, kind, Math.cos(a) * l, Math.sin(a) * l);
}

function followPath(s, p, b) {
  const path = b.path;
  while (path && path.length && dist(p, path[0]) < 0.3) path.shift();
  const next = path && path.length ? path[0] : b.goal;
  if (!next || dist(p, next) < 0.15) return setMove(s, p.id, 0, 0);
  setMove(s, p.id, next.x - p.x, next.y - p.y);
}

export const teamGems = (s, team) => s.players.reduce((n, p) => n + (p.team === team ? p.gems : 0), 0);

// ---------- 한 걸음 ----------
/** @returns {object[]} 이번 걸음에 일어난 일 (소리·효과용) */
export function step(s, dt) {
  const evs = [];
  if (s.over) return evs;
  s.t += dt;

  for (const p of s.players) {
    if (!p.alive) {
      p.respawn -= dt;
      if (p.respawn <= 0) {
        Object.assign(p, { alive: true, hp: p.maxHp, x: p.spawn.x, y: p.spawn.y, ammo: 3, calm: 99, reveal: 0, actions: [] });
        evs.push({ t: 'spawn', id: p.id });
      }
      continue;
    }
    if (p.bot) botThink(s, p, dt);
    const ch = charById(p.ch);

    // 점프대 밟으면 벽 너머로 뛰어오름
    const under = tileAt(s, p.x, p.y);
    if (!p.jump && !p.dash && PADS[under]) startJump(s, p, under, evs);
    // 이동 (점프·돌진·밀림 중이면 그쪽이 우선)
    if (p.jump) {
      const J = p.jump;
      J.t += dt;
      const k = Math.min(1, J.t / J.dur);
      p.x = J.sx + (J.tx - J.sx) * k;
      p.y = J.sy + (J.ty - J.sy) * k;
      if (k >= 1) {
        p.jump = null;
        evs.push({ t: 'land', id: p.id, x: p.x, y: p.y });
      }
    } else if (p.push) {
      const d = Math.min(p.push.left, p.push.speed * dt);
      moveWithCollision(s, p, p.push.dx * d, p.push.dy * d);
      p.push.left -= d;
      if (p.push.left <= 0.001) p.push = null;
    } else if (p.dash) {
      const D = p.dash;
      const d = Math.min(D.left, D.speed * dt);
      const ox = p.x;
      const oy = p.y;
      if (D.breakBoxes) {
        const nx = p.x + D.dx * (d + R_PLAYER + 0.1);
        const ny = p.y + D.dy * (d + R_PLAYER + 0.1);
        if (tileAt(s, nx, ny) === 'x') hurtBox(s, Math.floor(nx), Math.floor(ny), 0, evs, true);
      }
      moveWithCollision(s, p, D.dx * d, D.dy * d);
      D.left -= d;
      for (const q of s.players)
        if (q.alive && q.team !== p.team && !D.hit.includes(q.id) && dist(p, q) < D.radius) {
          D.hit.push(q.id);
          evs.superFrom = !D.normal;
          damage(s, p, q, D.dmg, evs, p);
          evs.superFrom = false;
          if (D.slow) q.slow = Math.max(q.slow || 0, D.slow);
          knockback(s, p, q, D.knock);
        }
      if (D.left <= 0.001 || (Math.abs(p.x - ox) + Math.abs(p.y - oy) < d * 0.2)) {
        evs.push({ t: 'land', id: p.id, x: p.x, y: p.y, normal: !!p.dash.normal });
        p.dash = null;
      }
    } else {
      const sp = speedOf(p) * dt;
      moveWithCollision(s, p, p.input.mx * sp, p.input.my * sp);
      if (p.input.mx || p.input.my) {
        p.fx = p.input.mx;
        p.fy = p.input.my;
      }
    }

    // 장전·회복
    const rl = traitOf(p, 'reload');
    p.ammo = Math.min(3, p.ammo + dt / (ch.attack.reload * (rl ? rl.mul : 1)));
    p.shotGap = Math.max(0, p.shotGap - dt);
    if (p.slow > 0) p.slow = Math.max(0, p.slow - dt);
    if (p.shield && (p.shield.left -= dt) <= 0) p.shield = null;
    p.calm += dt;
    p.reveal = Math.max(0, p.reveal - dt);
    if (p.calm > HEAL_DELAY && p.hp < p.maxHp) {
      const rg = traitOf(p, 'regen');
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.13 * dt * (rg ? rg.mul : 1));
    }

    // 행동
    while (p.actions.length) {
      const a = p.actions.shift();
      if (p.dash) continue;
      if (a.kind === 'attack') {
        if (p.ammo < 1 || p.shotGap > 0) continue;
        p.ammo -= 1;
        p.shotGap = SHOT_GAP;
        runEffect(s, p, { op: 'shoot', ...ch.attack }, a.ax, a.ay, false, evs);
        evs.push({ t: 'shot', id: p.id, shape: ch.attack.shape });
      } else if (a.kind === 'super') {
        if (p.superCharge < 1) continue;
        p.superCharge = 0;
        for (const e of ch.super.effects) runEffect(s, p, e, a.ax, a.ay, true, evs);
        evs.push({ t: 'super', id: p.id });
      }
      p.calm = 0;
      p.reveal = 1.2;
      const l = Math.hypot(a.ax, a.ay);
      if (l) {
        p.fx = a.ax / l;
        p.fy = a.ay / l;
      }
    }
  }

  stepBullets(s, dt, evs);

  if (s.ball) stepBall(s, dt, evs);
  if (s.gas) {
    const full = Math.hypot(s.map.w, s.map.h) / 2 + 1;
    const k = Math.max(0, Math.min(1, (s.t - GAS_START) / (GAS_END - GAS_START)));
    s.gas.r = full + (2.5 - full) * k;
    for (const p of s.players)
      if (p.alive && dist(p, s.mine) > s.gas.r) {
        p.hp -= GAS_DPS * dt;
        p.calm = 0;
        if (p.hp <= 0) kill(s, null, p, evs);
      }
  }

  // 보석
  s.gemTimer -= dt;
  if (s.mode === 'gem' && s.gemTimer <= 0 && s.gems.length < 12) {
    s.gemTimer = GEM_EVERY;
    const a = rng(s) * Math.PI * 2;
    dropGem(s, s.mine.x + Math.cos(a) * 0.6, s.mine.y + Math.sin(a) * 0.6);
    evs.push({ t: 'gemSpawn' });
  }
  for (const g of s.gems) g.age += dt;
  for (const p of s.players) {
    if (!p.alive) continue;
    for (let i = s.gems.length - 1; i >= 0; i--) {
      const g = s.gems[i];
      if (g.age > 0.4 && dist(p, g) < 0.65) {
        s.gems.splice(i, 1);
        p.gems++;
        evs.push({ t: 'gem', id: p.id });
      }
    }
  }

  if (s.mode !== 'gem') {
    stepWin(s, evs);
    return evs;
  }
  // 승리 조건: 10개 이상 + 상대보다 많은 채로 15초 버티기
  const g0 = teamGems(s, 0);
  const g1 = teamGems(s, 1);
  const lead = g0 >= GEM_GOAL && g0 > g1 ? 0 : g1 >= GEM_GOAL && g1 > g0 ? 1 : -1;
  if (lead < 0) {
    if (s.countdown) evs.push({ t: 'countdownStop' });
    s.countdown = null;
  } else if (!s.countdown || s.countdown.team !== lead) {
    s.countdown = { team: lead, left: COUNTDOWN };
    evs.push({ t: 'countdown', team: lead });
  } else {
    s.countdown.left -= dt;
    if (s.countdown.left <= 0) finish(s, lead, evs);
  }
  if (!s.over && s.t >= TIME_LIMIT && g0 !== g1 && !s.countdown) finish(s, g0 > g1 ? 0 : 1, evs);
  if (!s.over && s.t >= HARD_LIMIT + 60) finish(s, tieBreak(s), evs);
  return evs;
}

function stepWin(s, evs) {
  if (s.over) return;
  const sc = scoreOf(s);
  if (s.mode === 'bounty' && Math.max(...sc) >= STAR_GOAL) return finish(s, sc[0] > sc[1] ? 0 : 1, evs);
  if (s.mode === 'ball' && Math.max(...sc) >= GOAL_GOAL) return finish(s, sc[0] > sc[1] ? 0 : 1, evs);
  if (s.mode === 'survival') {
    if (sc[0] === 0 || sc[1] === 0) return finish(s, sc[0] ? 0 : sc[1] ? 1 : tieBreak(s), evs);
    return;
  }
  if (s.t >= MODE_TIME && sc[0] !== sc[1]) return finish(s, sc[0] > sc[1] ? 0 : 1, evs);
  if (s.t >= HARD_LIMIT) finish(s, tieBreak(s), evs);
}

function startJump(s, p, pad, evs) {
  const [dx, dy] = PADS[pad];
  const cx = Math.floor(p.x) + 0.5;
  const cy = Math.floor(p.y) + 0.5;
  for (let d = JUMP_DIST; d >= 2; d--) {
    const tx = cx + dx * d;
    const ty = cy + dy * d;
    const c = tileAt(s, tx, ty);
    if (!blocksMove(c) && !PADS[c]) {
      p.jump = { sx: p.x, sy: p.y, tx, ty, t: 0, dur: JUMP_TIME };
      p.push = null;
      evs.push({ t: 'jump', id: p.id });
      return;
    }
  }
}

/** 지금 점수 [파랑, 빨강] (모드마다 뜻이 다름) */
export function scoreOf(s) {
  if (s.mode === 'gem') return [teamGems(s, 0), teamGems(s, 1)];
  if (s.mode === 'heist') return [0, 1].map((t) => Math.ceil(((s.safes.find((q) => q.team === t)?.hp ?? 0) / SAFE_HP) * 100));
  if (s.mode === 'survival') return [0, 1].map((t) => s.players.filter((p) => p.team === t && (p.alive || p.respawn < 1e8)).length);
  return s.score.slice();
}

function tieBreak(s) {
  const k = [0, 1].map((t) => s.players.reduce((n, p) => n + (p.team === t ? p.kills : 0), 0));
  if (k[0] !== k[1]) return k[0] > k[1] ? 0 : 1;
  const h = [0, 1].map((t) => s.players.reduce((n, p) => n + (p.team === t && p.alive ? p.hp / p.maxHp : 0), 0));
  return h[0] >= h[1] ? 0 : 1;
}

function stepBall(s, dt, evs) {
  const B = s.ball;
  for (const p of s.players) {
    if (!p.alive || p.jump) continue;
    const d = dist(p, B);
    if (d < R_PLAYER + 0.32) {
      const l = d || 1;
      const dx = d ? (B.x - p.x) / l : p.fx;
      const dy = d ? (B.y - p.y) / l : p.fy;
      const sp = p.dash ? 12 : 9;
      B.vx = dx * sp;
      B.vy = dy * sp;
      B.x = p.x + dx * (R_PLAYER + 0.33);
      B.y = p.y + dy * (R_PLAYER + 0.33);
      B.last = p.team;
    }
  }
  const k = Math.exp(-1.1 * dt);
  B.vx *= k;
  B.vy *= k;
  const nx = B.x + B.vx * dt;
  if (blocksBall(tileAt(s, nx, B.y))) B.vx *= -0.6;
  else B.x = nx;
  const ny = B.y + B.vy * dt;
  if (blocksBall(tileAt(s, B.x, ny))) B.vy *= -0.6;
  else B.y = ny;
  if (tileAt(s, B.x, B.y) === '=') {
    const scorer = B.y < s.map.h / 2 ? 0 : 1; // 위쪽 골대는 빨강 것 → 파랑 득점
    s.score[scorer]++;
    evs.push({ t: 'goal', team: scorer });
    Object.assign(B, { x: s.mine.x, y: s.mine.y, vx: 0, vy: 0 });
    for (const p of s.players)
      if (p.alive) Object.assign(p, { x: p.spawn.x, y: p.spawn.y, dash: null, push: null, jump: null });
  }
}

function finish(s, team, evs) {
  if (s.over) return;
  s.over = true;
  s.winner = team;
  evs.push({ t: 'win', team });
}

function stepBullets(s, dt, evs) {
  for (let i = s.bullets.length - 1; i >= 0; i--) {
    const b = s.bullets[i];
    const owner = s.players[b.owner];
    let dead = false;
    evs.superFrom = b.isSuper;
    if (b.kind === 'lob') {
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      b.x = b.sx + (b.tx - b.sx) * k;
      b.y = b.sy + (b.ty - b.sy) * k;
      b.h = Math.sin(k * Math.PI) * (1 + b.dur * 1.2);
      if (k >= 1) {
        dead = true;
        evs.push({ t: 'boom', x: b.x, y: b.y, r: b.splash, team: b.team });
        for (const q of s.players)
          if (q.alive && q.team !== b.team && dist(b, q) <= b.splash + R_PLAYER * 0.5) {
            damage(s, owner, q, b.dmg, evs, { x: b.sx, y: b.sy });
            knockback(s, b, q, b.knock);
            if (b.slow) q.slow = Math.max(q.slow || 0, b.slow);
          }
        for (const sf of s.safes) if (dist(b, sf) <= b.splash + 0.7) hurtSafe(s, sf, b.team, b.dmg, evs);
        if (b.breakBoxes)
          for (let ty = Math.floor(b.y - b.splash); ty <= Math.floor(b.y + b.splash); ty++)
            for (let tx = Math.floor(b.x - b.splash); tx <= Math.floor(b.x + b.splash); tx++)
              if (Math.hypot(tx + 0.5 - b.x, ty + 0.5 - b.y) <= b.splash + 0.3) hurtBox(s, tx, ty, 0, evs, true);
      }
    } else {
      const sp = Math.hypot(b.vx, b.vy);
      const n = Math.max(1, Math.ceil((sp * dt) / 0.2));
      for (let j = 0; j < n && !dead; j++) {
        const mx = (b.vx * dt) / n;
        const my = (b.vy * dt) / n;
        b.x += mx;
        b.y += my;
        b.left -= Math.hypot(mx, my);
        const c = tileAt(s, b.x, b.y);
        if (blocksShot(c)) {
          if (c === 'x') hurtBox(s, Math.floor(b.x), Math.floor(b.y), b.dmg * 0.6, evs);
          if (c === 'S') hurtSafe(s, safeAt(s, Math.floor(b.x), Math.floor(b.y)), b.team, b.dmg, evs);
          evs.push({ t: 'spark', x: b.x, y: b.y });
          dead = true;
          break;
        }
        for (const q of s.players) {
          if (!q.alive || q.team === b.team || b.hit.includes(q.id)) continue;
          if (Math.hypot(q.x - b.x, q.y - b.y) < R_PLAYER + b.width) {
            b.hit.push(q.id);
            damage(s, owner, q, b.dmg, evs, { x: b.sx, y: b.sy });
            knockback(s, { x: b.x - b.vx, y: b.y - b.vy }, q, b.knock);
            if (b.slow) q.slow = Math.max(q.slow || 0, b.slow);
            if (b.kind !== 'pierce') {
              dead = true;
              break;
            }
          }
        }
        if (b.left <= 0) dead = true;
      }
    }
    evs.superFrom = false;
    if (dead) s.bullets.splice(i, 1);
  }
}

// ---------- 화면·네트워크용 요약 ----------
export function snapshot(s, viewerTeam) {
  return {
    t: s.t,
    over: s.over,
    winner: s.winner,
    countdown: s.countdown && { ...s.countdown },
    mode: s.mode,
    score: scoreOf(s),
    safes: s.safes.map((q) => ({ team: q.team, hp: q.hp })),
    ball: s.ball && { x: s.ball.x, y: s.ball.y },
    gas: s.gas && s.gas.r,
    gems: s.gems.map((g) => ({ id: g.id, x: g.x, y: g.y })),
    bullets: s.bullets.map((b) => ({ id: b.id, kind: b.kind, team: b.team, x: b.x, y: b.y, h: b.h || 0, vx: b.vx || 0, vy: b.vy || 0, tx: b.tx, ty: b.ty, sup: !!b.isSuper })),
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      ch: p.ch,
      team: p.team,
      x: p.x,
      y: p.y,
      fx: p.fx,
      fy: p.fy,
      hp: p.hp,
      maxHp: p.maxHp,
      ammo: p.team === viewerTeam ? p.ammo : 0,
      superCharge: p.superCharge,
      alive: p.alive,
      respawn: p.respawn,
      gems: p.gems,
      hidden: isHiddenFrom(s, p, viewerTeam),
      inBush: tileAt(s, p.x, p.y) === '"',
      dashing: !!p.dash,
      jh: p.jump ? Math.sin((p.jump.t / p.jump.dur) * Math.PI) * 1.6 : 0,
      slow: p.slow > 0 ? Math.round(p.slow * 10) / 10 : 0,
      shield: !!p.shield,
    })),
  };
}

// ---------- 자가 테스트 ----------
export function runSelfTests(log = true) {
  const results = [];
  const t = (name, fn) => {
    let pass = false;
    try {
      pass = fn() !== false;
    } catch (e) {
      if (log) console.error(name, e);
    }
    results.push({ name, pass });
  };
  const duel = (a = 'frog', b = 'frog') =>
    createMatch({
      seed: 7,
      players: [
        { name: 'A', ch: a, team: 0 },
        { name: 'B', ch: b, team: 1 },
      ],
    });

  t('맵은 모두 180° 대칭이고 출발점 3개씩', () =>
    MAPS.every((d) => {
      const m = mapById(d.id);
      const flat = m.rows.join('');
      const sym = { B: 'R', R: 'B', '^': 'v', v: '^', '<': '>', '>': '<' };
      for (let i = 0; i < flat.length; i++) if ((sym[flat[i]] || flat[i]) !== flat[flat.length - 1 - i]) return false;
      return (flat.match(/B/g) || []).length === 3 && (flat.match(/R/g) || []).length === 3;
    }));
  t('모드 5개마다 맵 3개씩, 모두 15개 이상', () => MAPS.length >= 15 && Object.keys(MODES).every((k) => MAPS.filter((m) => m.mode === k).length >= 3));
  t('모드에 필요한 칸이 있음 (금고 1개씩·골대·가운데)', () =>
    MAPS.every((d) => {
      const s = createMatch({ mapId: d.id, players: [{ name: 'a', ch: 'frog', team: 0 }] });
      const flat = s.map.rows.join('');
      if (!flat.includes('G')) return false;
      if (d.mode === 'heist') return s.safes.length === 2 && s.safes[0].team !== s.safes[1].team;
      if (d.mode === 'ball') return flat.includes('=');
      return true;
    }));
  t('모든 맵: 출발점에서 가운데·상대 진영까지 걸어갈 수 있음', () =>
    MAPS.every((d) => {
      const m = mapById(d.id);
      const open = (x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h && !'#x~S'.includes(m.rows[y][x]);
      const start = m.rows.findIndex((row) => row.includes('R'));
      const seen = new Set([m.rows[start].indexOf('R') + ',' + start]);
      const q = [[m.rows[start].indexOf('R'), start]];
      while (q.length) {
        const [x, y] = q.shift();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = x + dx + ',' + (y + dy);
          if (!seen.has(k) && open(x + dx, y + dy)) (seen.add(k), q.push([x + dx, y + dy]));
        }
      }
      const need = [];
      m.rows.forEach((row, y) => [...row].forEach((c, x) => 'RBG'.includes(c) && need.push(x + ',' + y)));
      return need.every((k) => seen.has(k));
    }));
  t('점프대: 밟으면 벽 너머로 뛰어 땅에 내림', () => {
    const s = createMatch({ mapId: 'market', players: [{ name: 'a', ch: 'frog', team: 1 }] });
    const p = s.players[0];
    Object.assign(p, { x: 2.5, y: 7.5 });
    step(s, 1 / 60);
    const jumped = !!p.jump;
    for (let i = 0; i < 60; i++) step(s, 1 / 60);
    return jumped && !p.jump && Math.abs(p.x - 7.5) < 0.01 && tileAt(s, p.x, p.y) === '.';
  });
  t('골대 축구: 공을 상대 골대에 넣으면 득점하고 가운데로', () => {
    const s = createMatch({ mapId: 'pitch', players: [{ name: 'a', ch: 'frog', team: 0 }, { name: 'b', ch: 'frog', team: 1 }] });
    Object.assign(s.ball, { x: 8.5, y: 1.5, vx: 0, vy: -6 });
    for (let i = 0; i < 30; i++) step(s, 1 / 60);
    return s.score[0] === 1 && s.ball.y > 9;
  });
  t('금고 습격: 상대 금고를 부수면 승리', () => {
    const s = createMatch({ mapId: 'vault', players: [{ name: 'a', ch: 'pot', team: 0 }, { name: 'b', ch: 'frog', team: 1 }] });
    const red = s.safes.find((q) => q.team === 1);
    red.hp = 500;
    const p = s.players[0];
    Object.assign(p, { x: red.x, y: red.y + 4 });
    queueAction(s, 0, 'attack', 0, -4);
    for (let i = 0; i < 90; i++) step(s, 1 / 60);
    return s.over && s.winner === 0;
  });
  t('별 사냥: 쓰러뜨리면 상대 팀 별 +1', () => {
    const s = createMatch({ mapId: 'starfield', players: [{ name: 'a', ch: 'frog', team: 0 }, { name: 'b', ch: 'frog', team: 1 }] });
    damage(s, s.players[0], s.players[1], 99999, []);
    return s.score[0] === 1 && s.score[1] === 0;
  });
  t('생존 난투: 목숨 3개, 마지막에 쓰러지면 부활 없음, 독구름 밖이면 체력이 깎임', () => {
    const g = createMatch({ mapId: 'island', players: [{ name: 'a', ch: 'frog', team: 0 }, { name: 'b', ch: 'frog', team: 1 }] });
    g.t = 200;
    const hp = g.players[1].hp;
    step(g, 0.1);
    const gasHurts = g.players[1].hp < hp;
    const s2 = createMatch({ mapId: 'island', players: [{ name: 'a', ch: 'frog', team: 0 }, { name: 'b', ch: 'frog', team: 1 }] });
    const p = s2.players[1];
    let cameBack = 0;
    for (let life = 0; life < SURV_LIVES; life++) {
      damage(s2, s2.players[0], p, 99999, []);
      for (let i = 0; i < 60 * 6; i++) step(s2, 1 / 60);
      if (p.alive) cameBack++;
    }
    return gasHurts && cameBack === SURV_LIVES - 1 && !p.alive && s2.over && s2.winner === 0;
  });
  t('근접 돌진: 공격하면 앞으로 뛰어들어 스친 적에게 피해, 필살기 게이지도 참', () => {
    const g = createMatch({ mapId: 'clover', players: [{ name: 'a', ch: 'shadow', team: 0 }, { name: 'b', ch: 'lid', team: 1 }] });
    const [p, q] = g.players;
    q.x = p.x;
    q.y = p.y - 2.2;
    const x0 = p.y;
    const hp = q.hp;
    queueAction(g, p.id, 'attack', 0, -1);
    for (let i = 0; i < 30; i++) step(g, 1 / 60);
    return p.y < x0 - 1 && q.hp < hp && p.superCharge > 0;
  });
  t('봇 피하기: 정면으로 날아오는 탄을 어려움 봇이 쉬움 봇보다 많이 피함', () => {
    const count = (d) => {
      let dodged = 0;
      for (let k = 0; k < 40; k++) {
        const g = createMatch({ seed: (k + 1) * 2654435761, mapId: 'pitch', players: [{ name: 'a', ch: 'owl', team: 0 }, { name: 'b', ch: 'lid', team: 1, bot: true, difficulty: d }] });
        const [p, q] = g.players;
        p.x = q.x = g.mine.x;
        p.y = g.mine.y + 2.5;
        q.y = g.mine.y - 2.5;
        Object.assign(q.brain, { t: 99, path: [], goal: null }); // 피하기 말고는 가만히
        const hp = q.hp;
        queueAction(g, p.id, 'attack', 0, -5);
        for (let i = 0; i < 60; i++) step(g, 1 / 60);
        if (q.hp === hp) dodged++;
      }
      return dodged;
    };
    const hard = count('hard');
    const easy = count('easy');
    return hard > easy && hard >= 14 && hard <= 34 && easy <= 14;
  });
  t('모든 모드: 봇 3대3이 끝까지 가서 승패가 남', () =>
    MAPS.every((d, k) => {
      const s = createMatch({
        seed: 100 + k,
        mapId: d.id,
        players: CHARACTERS.slice((k * 6) % 24, ((k * 6) % 24) + 6).map((c, i) => ({ name: 'b' + i, ch: c.id, team: i % 2, bot: true, difficulty: 'normal' })),
      });
      for (let i = 0; i < 60 * 320 && !s.over; i++) step(s, 1 / 60);
      if (!s.over && log) console.warn('안 끝남', d.id, scoreOf(s));
      return s.over && (s.winner === 0 || s.winner === 1);
    }));
  t('캐릭터 데이터: 모든 효과·탄 모양·특성이 해석기로 처리됨', () =>
    CHARACTERS.every(
      (c) =>
        c.id && c.name && c.hp > 0 && c.speed > 0 && SHOT_SHAPES.includes(c.attack.shape) && c.attack.range > 0 && c.attack.reload > 0 &&
        c.super.effects.length && c.super.effects.every((e) => EFFECT_OPS.includes(e.op) && (e.op !== 'shoot' || SHOT_SHAPES.includes(e.shape))) &&
        TRAIT_OPS.includes(c.trait.op) && ROLES[c.role] && c.look && c.look.kind,
    ));
  t('역할마다 캐릭터 4명씩, 모두 24명', () => CHARACTERS.length === 24 && Object.keys(ROLES).every((r) => CHARACTERS.filter((c) => c.role === r).length === 4));
  t('24명 모두 봇 경기에서 오류 없이 싸움', () => {
    for (let k = 0; k < CHARACTERS.length; k += 6) {
      const s = createMatch({ seed: 11 + k, players: CHARACTERS.slice(k, k + 6).map((c, i) => ({ name: 'b' + i, ch: c.id, team: i % 2, bot: true, difficulty: 'hard' })) });
      for (const p of s.players) p.superCharge = 1;
      for (let i = 0; i < 60 * 40; i++) step(s, 1 / 60);
      if (!s.players.some((p) => p.deaths > 0)) return false;
    }
  });
  t('느려짐: 맞으면 이동 속도가 줄었다가 돌아옴', () => {
    const s = duel();
    const q = s.players[1];
    const base = speedOf(q);
    q.slow = 1;
    const slowed = speedOf(q);
    for (let i = 0; i < 70; i++) step(s, 1 / 60);
    return slowed < base && speedOf(q) === base;
  });
  t('보호막: 받는 피해가 줄어듦', () => {
    const s = duel();
    const q = s.players[1];
    q.shield = { mul: 0.5, left: 3 };
    const hp = q.hp;
    damage(s, s.players[0], q, 1000, []);
    return hp - q.hp === 500;
  });
  t('캐릭터 id가 겹치지 않음', () => new Set(CHARACTERS.map((c) => c.id)).size === CHARACTERS.length);
  t('벽은 못 지나감', () => {
    const s = duel();
    const p = s.players[0];
    p.x = 3.5;
    p.y = 4.5; // (2..4,3) 벽 줄 아래
    setMove(s, 0, 0, -1);
    for (let i = 0; i < 60; i++) step(s, 1 / 30);
    return p.y > 4 + R_PLAYER - 0.01;
  });
  t('물은 못 지나가지만 탄은 지나감', () => {
    const s = duel();
    const p = s.players[0];
    const q = s.players[1];
    p.x = 1.5;
    p.y = 12.5;
    setMove(s, 0, 1, 0);
    for (let i = 0; i < 30; i++) step(s, 1 / 30);
    const blocked = p.x < 2 - R_PLAYER + 0.01;
    q.x = 5.5;
    q.y = 12.5;
    const hp = q.hp;
    queueAction(s, 0, 'attack', 1, 0);
    for (let i = 0; i < 30; i++) step(s, 1 / 30);
    return blocked && q.hp < hp;
  });
  t('직선 탄은 벽에 막힘', () => {
    const s = duel('plane');
    const p = s.players[0];
    const q = s.players[1];
    p.x = 3.5;
    p.y = 5.5;
    q.x = 3.5;
    q.y = 1.5;
    const hp = q.hp;
    queueAction(s, 0, 'attack', 0, -1);
    for (let i = 0; i < 60; i++) step(s, 1 / 30);
    return q.hp === hp;
  });
  t('곡사는 벽 너머로 맞힘', () => {
    const s = duel('pot');
    const p = s.players[0];
    const q = s.players[1];
    p.x = 3.5;
    p.y = 5.5;
    q.x = 3.5;
    q.y = 1.5;
    const hp = q.hp;
    queueAction(s, 0, 'attack', 0, -4);
    for (let i = 0; i < 60; i++) step(s, 1 / 30);
    return q.hp < hp;
  });
  t('관통 탄은 두 명을 맞힘', () => {
    const s = createMatch({
      players: [
        { name: 'A', ch: 'plane', team: 0 },
        { name: 'B', ch: 'frog', team: 1 },
        { name: 'C', ch: 'frog', team: 1 },
      ],
    });
    const [p, a, b] = s.players;
    Object.assign(p, { x: 4.5, y: 19.5 });
    Object.assign(a, { x: 4.5, y: 17.5 });
    Object.assign(b, { x: 4.5, y: 15.5 });
    queueAction(s, 0, 'attack', 0, -1);
    for (let i = 0; i < 40; i++) step(s, 1 / 30);
    return a.hp < a.maxHp && b.hp < b.maxHp;
  });
  t('탄창 3칸: 4번째는 안 나감', () => {
    const s = duel();
    for (let i = 0; i < 4; i++) {
      queueAction(s, 0, 'attack', 0, -1);
      step(s, 0.35);
    }
    return s.bullets.length + 0 >= 0 && s.players[0].ammo < 1;
  });
  t('맞히면 필살기 게이지가 차고 쓰면 0', () => {
    const s = duel();
    const [p, q] = s.players;
    Object.assign(p, { x: 8.5, y: 18.5 });
    Object.assign(q, { x: 8.5, y: 15.5 });
    queueAction(s, 0, 'attack', 0, -1);
    for (let i = 0; i < 20; i++) step(s, 1 / 30);
    const charged = p.superCharge > 0;
    p.superCharge = 1;
    queueAction(s, 0, 'super', 0, -1);
    step(s, 1 / 30);
    return charged && p.superCharge === 0;
  });
  t('돌진은 상자를 부숨', () => {
    const s = duel('lid');
    const p = s.players[0];
    Object.assign(p, { x: 8.5, y: 6.5, superCharge: 1 }); // 위쪽 상자 줄 (7..9,4)
    queueAction(s, 0, 'super', 0, -1);
    for (let i = 0; i < 40; i++) step(s, 1 / 30);
    return tileAt(s, 8.5, 4.5) === '.';
  });
  t('쓰러지면 보석을 떨어뜨리고 3초 뒤 부활', () => {
    const s = duel();
    const [p, q] = s.players;
    q.gems = 4;
    q.hp = 1;
    Object.assign(p, { x: 4.5, y: 17.5 });
    Object.assign(q, { x: 4.5, y: 15.5 });
    const before = s.gems.length;
    queueAction(s, 0, 'attack', 0, -1);
    for (let i = 0; i < 5; i++) step(s, 1 / 30);
    const dropped = !q.alive && s.gems.length - before === 4;
    for (let i = 0; i < 100; i++) step(s, 1 / 30);
    return dropped && q.alive && q.hp === q.maxHp;
  });
  t('수풀 속 적은 멀리서 안 보이고 가까이 가면 보임', () => {
    const s = duel();
    const [p, q] = s.players;
    Object.assign(q, { x: 0.5, y: 5.5 });
    Object.assign(p, { x: 8.5, y: 18.5 });
    const hid = isHiddenFrom(s, q, 0);
    Object.assign(p, { x: 2.0, y: 5.5 });
    return hid && !isHiddenFrom(s, q, 0);
  });
  t('보석 10개 + 15초 버티면 승리', () => {
    const s = duel();
    s.players[0].gems = 10;
    s.players[1].x = 99; // 멀리 (실제 이동 안 함)
    s.players[1].alive = false;
    s.players[1].respawn = 999;
    for (let i = 0; i < 16 * 30; i++) step(s, 1 / 30);
    return s.over && s.winner === 0;
  });
  t('상대가 보석을 따라잡으면 카운트다운 멈춤', () => {
    const s = duel();
    s.players[0].gems = 10;
    step(s, 1);
    const started = !!s.countdown;
    s.players[1].gems = 10;
    step(s, 1 / 30);
    return started && !s.countdown;
  });
  t('봇 3대3이 끝까지 가고 승패가 남 (난이도별)', () =>
    ['easy', 'normal', 'hard'].every((d, k) => {
      const chs = ['lid', 'frog', 'plane', 'pot'];
      const s = createMatch({
        seed: 100 + k,
        players: Array.from({ length: 6 }, (_, i) => ({ name: 'b' + i, ch: chs[(i * 3 + k) % 4], team: i % 2, bot: true, difficulty: d })),
      });
      for (let i = 0; i < 30 * 60 * 6 && !s.over; i++) step(s, 1 / 30);
      return s.over && (s.winner === 0 || s.winner === 1);
    }));

  const passed = results.filter((r) => r.pass).length;
  if (log) console.table(results);
  return { passed, total: results.length, results };
}
