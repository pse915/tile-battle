// 번개 광장 — 메뉴, 캐릭터 고르기, 연습 경기 루프, HUD
import { createShell, bootFailed } from '../../../shared/shell.js';
import { ensureFonts } from '../../../shared/table3d.js';
import * as ui from '../../../shared/ui-core.js';
import { common } from '../../../shared/storage.js';
import { TutorialRunner } from '../../../shared/tutorial-core.js';
import { ArenaStage, TEAM_CSS } from './scene.js';
import { kickModel, hitModel } from './models.js';
import { Controls } from './controls.js';
import { audio } from './audio.js';
import { CHARACTERS, ROLES, charById } from './data/characters.js';
import * as R from './rules.js';
import { MAPS, mapsOfMode } from './data/maps.js';
import { Lobby } from '../../../shared/lobby.js';
import { SparkNet } from './net.js';

const $ = ui.$;
const STEP = 1 / 60;

const statBars = (c) => {
  const atk = c.attack;
  const dps = (atk.dmg * (atk.count || 1) * (atk.shape === 'spread' ? 0.6 : 1)) / atk.reload;
  const bar = (label, v) => `<div class="sa-stat"><span>${label}</span><i><b style="width:${Math.round(Math.min(1, v) * 100)}%"></b></i></div>`;
  return bar('체력', c.hp / 5600) + bar('공격', dps / 1300) + bar('사거리', atk.range / 10) + bar('속도', (c.speed - 2) / 1.1);
};
const shapeName = { line: '직선', spread: '부채꼴', pierce: '관통', lob: '곡사(벽 너머)', melee: '근접' };

const rulesHtml = () => `
  <h3>모드 (모두 3대3)</h3>
  ${Object.values(R.MODES).map((md) => `<p><b>${md.icon} ${md.name}</b> — ${md.desc}</p>`).join('')}
  <p>보석 쟁탈에서 쓰러지면 들고 있던 보석을 모두 떨어뜨려요. ${R.RESPAWN}초 뒤 출발점에서 다시 나와요. 생존 난투는 목숨이 ${R.SURV_LIVES}개라 그만큼만 다시 나와요.</p>
  <p>🔵 파란 원판은 <b>점프대</b>예요. 밟으면 화살표 방향으로 벽을 넘어 뛰어요.</p>
  <h3>조작</h3>
  <ul>
    <li>📱 왼쪽 아무 데나 끌기 = 이동, 오른쪽 <b>공격</b> 버튼 톡 = 자동 조준, 끌기 = 직접 조준(가운데로 되돌려 떼면 취소)</li>
    <li>💻 WASD 이동, 마우스로 조준하고 클릭 = 공격, <b>E</b>·스페이스·우클릭 = 필살기</li>
  </ul>
  <h3>알아 두면 좋아요</h3>
  <ul>
    <li>공격은 탄창 3칸. 쓰면 천천히 다시 차요.</li>
    <li>적을 맞히면 <b>필살기</b> 게이지가 차요. 다 차면 버튼이 빛나요.</li>
    <li>🌿 수풀에 들어가면 적에게 안 보여요(가까이 오거나 내가 쏘면 들킴).</li>
    <li>3초 동안 싸우지 않으면 체력이 차요. 상자는 부술 수 있어요.</li>
  </ul>
  <h3>캐릭터</h3>
  ${CHARACTERS.map((c) => `<p><b>${c.emoji} ${c.name}</b> (${ROLES[c.role].name}) — ${c.desc}</p>`).join('')}`;

let stage;
let controls;
let match = null; // { s, me, acc, hitstop, over, lastSuperReady, labels }
let tutorial = null;
let lobby = null;
let net = null; // 온라인 경기 연결 (SparkNet)

const shell = createShell({
  prefix: 'sparkarena:',
  title: '⚡ 번개 광장',
  kicker: '3대3 실시간 대전',
  titleHtml: '번개<br />광장',
  sub: '모드 5가지 · 맵 15개 · 캐릭터 24명 — 쏘고, 숨고, 터뜨리기!',
  startLabel: '광장 입장',
  loadingText: '광장 잔디 깎는 중…',
  menu: [
    { go: 'practice', label: '🤖 봇과 연습', small: '3대3 · 인터넷 없이도 OK', primary: true },
    { go: 'online', label: '🌐 온라인 방', small: '코드로 친구와 2~6명' },
  ],
  rulesHtml: rulesHtml(),
  audio,
  handlers: {
    practice: () => practice(),
    online: () => lobby.open(),
    room: (code) => lobby.open(code),
    watch: (code) => watch(code),
    tutorial: () => runTutorial(),
    pause: () => pause(),
    quality: (q) => stage.setQuality(q),
  },
});

async function boot() {
  if (new URLSearchParams(location.search).has('test')) {
    const r = R.runSelfTests();
    setTimeout(() => ui.toast(`자가 테스트 ${r.passed}/${r.total} 통과`, 4000), 1500);
  }
  await ensureFonts();
  stage = new ArenaStage($('#stage'));
  stage.setQuality(shell.quality());
  const s0 = R.createMatch({ players: [] });
  stage.buildMap(s0);
  stage.setPreview(common.load('sparkarena:ch', 'frog'));
  controls = new Controls(document.body, stage);
  controls.setEnabled(false);
  controls.onFire = (kind, vec) => fire(kind, vec);
  controls.getMe = () => match && match.s.players[match.me];
  controls.getRange = (kind) => {
    if (!match) return 6;
    const ch = charById(match.s.players[match.me].ch);
    const e = kind === 'super' ? ch.super.effects[0] : ch.attack;
    return e.range ?? e.dist ?? 6;
  };
  stage.onFrame = (dt) => frame(dt);
  lobby = new Lobby({
    game: 'spark-arena',
    title: '번개 광장',
    audio,
    offline: false,
    onGameState: (s) => onRoomState(s),
    onLeaveGame: () => closeArena(),
    onBack: () => toMenu(),
  });
  window.__spark = { stage, controls, R, startMatch, lobby, get match() { return match; }, get net() { return net; } };
  shell.ready();
}

// ---------- 캐릭터 고르기 ----------
function pickCharacter(opts = {}) {
  return new Promise((resolve) => {
    let sel = common.load('sparkarena:ch', 'frog');
    const card = (c) => `
      <button class="sa-pick${c.id === sel ? ' on' : ''}" data-ch="${c.id}">
        <span class="em">${c.emoji}</span><span class="nm">${c.name}</span>
        <span class="role" style="background:${ROLES[c.role].color}">${ROLES[c.role].name}</span>
      </button>`;
    const detail = (c) => `
      <p class="sa-desc">${c.desc}</p>
      ${statBars(c)}
      <p class="sa-skill"><b>공격</b> ${shapeName[c.attack.shape]} · 사거리 ${c.attack.range}칸 · 피해 ${c.attack.dmg}${c.attack.count > 1 ? ` × ${c.attack.count}발` : ''}</p>
      <p class="sa-skill"><b>필살기 · ${c.super.name}</b> ${c.super.desc}</p>
      <p class="sa-skill"><b>특성 · ${c.trait.name}</b> ${c.trait.desc}</p>`;
    ui.modal({
      title: '캐릭터 고르기',
      html: `${opts.online ? '<p class="sa-pick-note" id="sa-pick-note">서버에 연결하는 중…</p>' : ''}<div class="sa-picks">${CHARACTERS.map(card).join('')}</div><div id="sa-detail">${detail(charById(sel))}</div>`,
      buttons: opts.online
        ? [{ label: '이 캐릭터로!', value: 'ok', primary: true }]
        : [
            { label: '이 캐릭터로!', value: 'ok', primary: true },
            { label: '취소', value: null },
          ],
    }).then((v) => {
      document.body.classList.remove('sa-picking');
      resolve(v ? sel : null);
    });
    document.body.classList.add('sa-picking');
    stage.setPreview(sel);
    $('.sa-picks').addEventListener('click', (e) => {
      const b = e.target.closest('[data-ch]');
      if (!b) return;
      audio.click?.();
      sel = b.dataset.ch;
      common.save('sparkarena:ch', sel);
      document.querySelectorAll('.sa-pick').forEach((x) => x.classList.toggle('on', x === b));
      $('#sa-detail').innerHTML = detail(charById(sel));
      stage.setPreview(sel);
    });
  });
}

async function practice() {
  const mode = await ui.modal({
    title: '🗺️ 모드 고르기',
    html: `<div class="sa-modes">${Object.entries(R.MODES).map(([k, md]) => `<p><b>${md.icon} ${md.name}</b> ${md.desc}</p>`).join('')}</div>`,
    buttons: [
      ...Object.entries(R.MODES).map(([k, md], i) => ({ label: `${md.icon} ${md.name}`, value: k, primary: i === 0 })),
      { label: '🎲 아무거나', value: 'random' },
      { label: '취소', value: null },
    ],
  });
  if (!mode) return;
  const pool = mode === 'random' ? MAPS : mapsOfMode(mode);
  const mapId = pool[(Math.random() * pool.length) | 0].id;
  const ch = await pickCharacter();
  if (!ch) return;
  const difficulty = await ui.modal({
    title: '🤖 봇 난이도',
    html: '<p>우리 팀 봇 2명 + 상대 봇 3명이에요.</p>',
    buttons: [
      { label: '쉬움', value: 'easy' },
      { label: '보통', value: 'normal', primary: true },
      { label: '어려움', value: 'hard' },
      { label: '취소', value: null },
    ],
  });
  if (!difficulty) return;
  startMatch(ch, difficulty, { mapId });
}

const BOT_NAMES = ['도토리', '솜사탕', '번개콩', '오렌지', '구름빵', '젤리곰', '모래알', '단추'];

function startMatch(ch, difficulty, opts = {}) {
  const others = CHARACTERS.map((c) => c.id).filter((id) => id !== ch);
  const pick = (i) => (i < others.length ? others[i] : CHARACTERS[i % CHARACTERS.length].id);
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  const nick = common.load('nick', '') || '나';
  const players = [
    { name: nick, ch, team: 0 },
    { name: names[0], ch: pick(0), team: 0, bot: true, difficulty },
    { name: names[1], ch: pick(1), team: 0, bot: true, difficulty },
    { name: names[2], ch: CHARACTERS[(Math.random() * CHARACTERS.length) | 0].id, team: 1, bot: true, difficulty },
    { name: names[3], ch: pick(2), team: 1, bot: true, difficulty },
    { name: names[4], ch: CHARACTERS[(Math.random() * CHARACTERS.length) | 0].id, team: 1, bot: true, difficulty },
  ];
  const s = R.createMatch({ seed: (Math.random() * 1e9) | 0, mapId: opts.mapId, players });
  if (opts.calm) s.players.forEach((p) => p.bot && p.team === 1 && (p.bot = false)); // 튜토리얼: 적이 가만히
  match = { s, me: 0, acc: 0, hitstop: 0, ch, difficulty, lastReady: false, lastCount: -1 };
  setupArena(s, 0);
}

/** 경기 화면 꾸리기 (연습·온라인 같이 씀). me: 내 번호 */
function setupArena(s, me, opts = {}) {
  stage.setPreview(null);
  stage.models.forEach((m) => stage.world.remove(m));
  stage.models.clear();
  stage.buildMap(s);
  shell.enterHud();
  $('#hud-body').innerHTML = `
    <div class="sa-score" id="sa-score">
      <div class="side blue"><b id="sa-g0">0</b><small>파랑</small></div>
      <div class="mid"><span class="gem">${R.MODES[s.mode].icon}</span><span id="sa-cd"></span></div>
      <div class="side red"><small>빨강</small><b id="sa-g1">0</b></div>
    </div>
    <div class="sa-feed" id="sa-feed"></div>`;
  $('#hud-round').textContent = `${R.MODES[s.mode].name} · ${s.map.name}`;
  setTimeout(() => ui.banner(`${R.MODES[s.mode].icon} ${R.MODES[s.mode].name} — ${R.MODES[s.mode].desc}`), 300);
  const mine = s.players[me];
  $('#hud-table').textContent = opts.spectate ? '📺 관전 중' : `${charById(mine.ch).emoji} ${charById(mine.ch).name}`;
  $('#labels').innerHTML = s.players
    .map(
      (p) => `<div class="sa-tag t${p.team}${p.id === me && !opts.spectate ? ' me' : ''}" id="sa-tag-${p.id}">
        <span class="nm">${ui.esc(p.name)}</span><span class="gm"></span>
        <i class="hp"><b></b></i>${p.id === me && !opts.spectate ? '<i class="ammo"><b></b><b></b><b></b></i>' : ''}
      </div>`,
    )
    .join('');
  controls.setEnabled(!opts.spectate);
  audio.startBgm?.();
}

function fire(kind, vec) {
  if (!match || match.s.over) return;
  const p = match.s.players[match.me];
  if (!p.alive) return;
  if (kind === 'super' && p.superCharge < 1) {
    audio.error?.();
    return;
  }
  const v = vec && Math.hypot(vec.x, vec.y) > 0.05 ? vec : R.autoAim(match.s, match.me, kind);
  if (match.net) {
    // 온라인: 서버로 보내고, 소리는 바로 (서버 확인은 조금 늦게 옴)
    if (kind === 'attack' && p.ammo >= 1) {
      p.ammo -= 1;
      audio.shot(charById(p.ch).attack.shape);
    }
    match.net.fire(kind, v.x, v.y);
    return;
  }
  R.queueAction(match.s, match.me, kind, v.x, v.y);
}

// ---------- 매 프레임 ----------
function frame(dt) {
  if (!match) return;
  const m = match;
  controls.update();
  const s = m.s;
  if (m.net) {
    const snap = m.net.frame(dt, m.spectate ? 0 : controls.move.x, m.spectate ? 0 : controls.move.y);
    handleEvents(m.net.drainEvents());
    if (!snap || match !== m) return;
    stage.render(snap, m.me, dt);
    const me = s.players[m.me];
    stage.showAim(me.alive && !m.spectate ? { ...me, ...snap.players[m.me] } : null, controls.aim && !controls.aim.cancel ? controls.aim : null);
    drawHud(snap);
    return;
  }
  if (!s.over) {
    R.setMove(s, m.me, controls.move.x, controls.move.y);
    if (m.hitstop > 0) m.hitstop -= dt;
    else {
      m.acc += dt;
      while (m.acc >= STEP) {
        m.acc -= STEP;
        handleEvents(R.step(s, STEP));
      }
    }
  }
  const snap = R.snapshot(s, s.players[m.me].team);
  stage.render(snap, m.me, dt);
  const me = s.players[m.me];
  stage.showAim(me.alive ? me : null, controls.aim && !controls.aim.cancel ? controls.aim : null);
  drawHud(snap);
}

function drawHud(snap) {
  const m = match;
  const me = snap.players[m.me];
  for (const p of snap.players) {
    const el = $('#sa-tag-' + p.id);
    if (!el) continue;
    if (!p.alive || p.hidden) {
      el.style.display = p.id === m.me && !p.alive ? '' : 'none';
      if (p.id === m.me && !p.alive) {
        const sc = stage.toScreen(p.x, p.y, 0);
        el.style.transform = `translate(${sc.x}px, ${sc.y}px)`;
        el.querySelector('.nm').textContent = p.respawn > 1e6 ? '탈락 — 친구를 응원해요' : `다시 나오기 ${Math.ceil(p.respawn)}`;
      }
      continue;
    }
    el.style.display = '';
    if (p.id === m.me) el.querySelector('.nm').textContent = ui.esc(p.name);
    const sc = stage.toScreen(p.x, p.y, 1.25);
    el.style.transform = `translate(${sc.x}px, ${sc.y}px)`;
    el.querySelector('.hp b').style.width = `${(p.hp / p.maxHp) * 100}%`;
    el.querySelector('.gm').textContent = p.gems ? `💎${p.gems}` : '';
    if (p.id === m.me) {
      const bars = el.querySelectorAll('.ammo b');
      bars.forEach((b, i) => {
        const f = Math.max(0, Math.min(1, p.ammo - i));
        b.style.setProperty('--f', f);
        b.classList.toggle('full', f >= 1);
      });
    }
  }
  const [g0, g1] = R.scoreOf(m.s);
  const unit = m.s.mode === 'heist' ? '%' : '';
  $('#sa-g0').textContent = g0 + unit;
  $('#sa-g1').textContent = g1 + unit;
  const cd = snap.countdown;
  const cdEl = $('#sa-cd');
  if (cd) {
    const n = Math.ceil(cd.left);
    cdEl.textContent = n;
    cdEl.style.color = TEAM_CSS[cd.team];
    if (n !== m.lastCount) {
      m.lastCount = n;
      audio.countdown();
    }
  } else {
    cdEl.textContent = '';
    m.lastCount = -1;
  }
  const ready = me.superCharge >= 1;
  controls.setSuper(me.superCharge, ready);
  if (ready && !m.lastReady) audio.superReady();
  m.lastReady = ready;
}

function feed(html) {
  const f = $('#sa-feed');
  if (!f) return;
  const d = document.createElement('div');
  d.innerHTML = html;
  f.prepend(d);
  setTimeout(() => d.remove(), 3200);
  while (f.children.length > 4) f.lastChild.remove();
}

function dmgNumber(x, y, dmg, mine) {
  const sc = stage.toScreen(x, y, 1.4);
  const d = document.createElement('div');
  d.className = 'sa-dmg' + (mine ? ' mine' : '');
  d.textContent = dmg;
  d.style.left = sc.x + (Math.random() * 30 - 15) + 'px';
  d.style.top = sc.y + 'px';
  $('#labels').appendChild(d);
  setTimeout(() => d.remove(), 700);
}

function handleEvents(evs) {
  const m = match;
  const s = m.s;
  const meId = m.me;
  for (const e of evs) {
    switch (e.t) {
      case 'shot':
        kickModel(stage.models.get(e.id));
        if (e.shape !== 'melee') stage.muzzle(e.id, s.players[e.id].team ? 0xffa8a8 : 0xa5d8ff);
        if (e.id === meId && !m.net) audio.shot(e.shape);
        break;
      case 'hit': {
        const mine = e.by === meId;
        const onMe = e.id === meId;
        if (mine || onMe) dmgNumber(e.x, e.y, e.dmg, mine);
        stage.impact(e.x, e.y, s.players[e.by]?.team ? 0xff6b6b : 0x4dabf7, e.dmg >= 1000);
        if (mine) {
          audio.hit(true);
          m.hitstop = Math.max(m.hitstop, 0.035);
          stage.shake(0.12);
        } else if (onMe) {
          audio.hurt();
          stage.shake(0.3);
          m.hitstop = Math.max(m.hitstop, 0.05);
          navigator.vibrate?.(30);
          document.body.classList.remove('sa-ouch');
          void document.body.offsetWidth;
          document.body.classList.add('sa-ouch');
        }
        const model = stage.models.get(e.id);
        hitModel(model); // 맞으면 번쩍·찌그러짐
        break;
      }
      case 'kill': {
        const v = s.players[e.id];
        const k = s.players[e.by];
        stage.koFx(v.x, v.y, v.team ? 0xf03e3e : 0x3d8bfd);
        if (e.id === meId) {
          audio.ko();
          stage.shake(0.5);
        } else if (e.by === meId) {
          audio.koOther();
          m.hitstop = 0.09;
        }
        feed(`<b style="color:${TEAM_CSS[k?.team ?? 0]}">${ui.esc(k?.name || '?')}</b> ⚡ <b style="color:${TEAM_CSS[v.team]}">${ui.esc(v.name)}</b>${e.gems ? ` 💎${e.gems}` : ''}`);
        break;
      }
      case 'boom':
        stage.boom(e.x, e.y, e.r, e.team ? 0xff8787 : 0x74c0fc);
        audio.boom();
        stage.shake(0.15);
        break;
      case 'spark':
        stage.burst(e.x, e.y, 0xffffff, 3);
        break;
      case 'box':
        stage.removeBox(e.tx, e.ty);
        audio.box();
        break;
      case 'super': {
        const q = s.players[e.id];
        if (q) stage.superFx(q.x, q.y, q.team ? 0xff8787 : 0x74c0fc);
        if (e.id === meId) {
          audio.superUse();
          stage.shake(0.25);
          m.hitstop = Math.max(m.hitstop, 0.06);
        }
      }
        break;
      case 'heal': {
        const q = s.players[e.id];
        if (q) stage.burst(q.x, q.y, 0x69db7c, 8);
        break;
      }
      case 'shield': {
        const q = s.players[e.id];
        if (q) stage.burst(q.x, q.y, 0xffe066, 6);
        break;
      }
      case 'blink': {
        stage.burst(e.x, e.y, 0xb197fc, 10);
        const q = s.players[e.id];
        if (q) stage.boom(q.x, q.y, 1.2, 0xb197fc);
        break;
      }
      case 'land':
        if (e.normal) {
          stage.dust(e.x, e.y);
          break;
        }
        stage.boom(e.x, e.y, 1.2, 0xced4da);
        stage.shake(0.2);
        break;
      case 'gem':
        if (s.players[e.id].team === s.players[meId].team) audio.gem();
        break;
      case 'goal':
        ui.banner(e.team === s.players[meId].team ? '⚽ 골! 우리 팀 득점!' : '⚽ 상대 팀 득점…');
        if (e.team === s.players[meId].team) audio.win?.();
        stage.shake(0.3);
        break;
      case 'jump': {
        const q = s.players[e.id];
        if (q) stage.burst(q.x, q.y, 0x22b8cf, 8);
        if (e.id === meId) audio.click?.();
        break;
      }
      case 'safeHit':
        if (e.team === s.players[meId].team && !m.safeWarned) {
          m.safeWarned = true;
          ui.banner('💰 우리 금고가 공격받고 있어요!');
          setTimeout(() => (m.safeWarned = false), 6000);
        }
        if (Math.random() < 0.3) stage.burst(e.x, e.y, 0xffd43b, 3);
        break;
      case 'countdown':
        ui.banner(e.team === s.players[meId].team ? '우리 팀이 버티면 승리!' : '상대가 앞서요! 보석을 뺏어요!');
        break;
      case 'win':
        if (!m.net) endMatch(e.team);
        break;
    }
  }
}

async function endMatch(team) {
  const m = match;
  controls.setEnabled(false);
  const won = !m.spectate && team === m.s.players[m.me].team;
  for (const p of m.s.players) {
    const md = stage.models.get(p.id);
    if (md) md.userData.pose = p.team === team ? 'win' : 'lose';
  }
  if (won || m.spectate) {
    audio.win();
    ui.confetti(3);
  } else audio.lose();
  const rows = m.s.players
    .map((p) => `<tr class="t${p.team}${p.id === m.me ? ' me' : ''}"><td>${charById(p.ch).emoji} ${ui.esc(p.name)}</td><td>${p.kills}</td><td>${p.deaths}</td></tr>`)
    .join('');
  await new Promise((r) => setTimeout(r, 900));
  if (match !== m) return;
  if (tutorial) {
    tutorial.finish?.(true);
    tutorial = null;
  }
  const table = `<table class="sa-result"><tr><th>선수</th><th>처치</th><th>쓰러짐</th></tr>${rows}</table>`;
  if (m.net) {
    // 온라인: 방장이 대기방으로 돌아가면 모두 함께 대기방으로
    const host = lobby.isHost();
    const v = await ui.modal({
      title: m.spectate ? `🏁 ${R.TEAM_NAMES[team]} 팀 승리` : won ? '🏆 승리!' : '😵 아쉽게 졌어요',
      html: table + (host || m.spectate ? '' : '<p>방장이 대기방으로 돌아가면 같이 이동해요.</p>'),
      buttons: m.spectate ? [{ label: '확인', value: 'ok', primary: true }] : [host ? { label: '대기방으로', value: 'lobby', primary: true } : { label: '기다리기', value: 'wait', primary: true }, { label: '방에서 나가기', value: 'menu' }],
    });
    if (v === 'lobby') lobby.send('lobby');
    else if (v === 'menu') toMenu();
    return;
  }
  const v = await ui.modal({
    title: won ? '🏆 승리!' : '😵 아쉽게 졌어요',
    html: table,
    buttons: [
      { label: '한 판 더', value: 'again', primary: true },
      { label: '캐릭터 바꾸기', value: 'pick' },
      { label: '메뉴로', value: 'menu' },
    ],
  });
  if (v === 'again') startMatch(m.ch, m.difficulty);
  else if (v === 'pick') {
    toMenu();
    practice();
  } else toMenu();
}

// ---------- 온라인 ----------
async function watch(code) {
  try {
    await lobby.watch(code);
  } catch (err) {
    audio.error?.();
    ui.toast(err.message, 2600);
    shell.showMenu();
  }
}

/** 대기방 서버(폴링)에서 온 방 상태: 시작되면 실시간 연결을 엶 */
function onRoomState(rs) {
  if (rs.status === 'playing' && rs.sa && (!net || net.seed !== rs.sa.seed)) startOnline(rs);
  if (lobby.spectator && rs.status === 'lobby' && !net) {
    shell.enterHud();
    $('#hud-body').innerHTML = '';
    $('#hud-table').textContent = '📺 방장이 시작하길 기다리는 중…';
  }
}

function startOnline(rs) {
  closeArena();
  const spectate = lobby.spectator;
  let picking = false;
  net = new SparkNet({
    code: rs.code,
    pid: lobby.pid,
    ch: common.load('sparkarena:ch', 'frog'),
    watch: spectate,
    onPick: (m) => {
      const note = $('#sa-pick-note');
      const mp = MAPS.find((x) => x.id === m.mapId);
      const md = mp && R.MODES[mp.mode];
      if (note) note.textContent = `${md ? `${md.icon} ${md.name} · ${mp.name} — ` : ''}${Math.ceil(m.left / 1000)}초 안에 골라요 · 고른 사람 ${m.roster.filter((r) => r.ch && !r.bot).length}/${m.roster.filter((r) => !r.bot).length}`;
    },
    onStart: (m, s) => {
      if (picking) {
        ui.closeModal();
        document.body.classList.remove('sa-picking');
        picking = false;
      }
      const me = m.me >= 0 ? m.me : 0;
      match = { s, me, net, online: true, spectate: m.me < 0, acc: 0, hitstop: 0, lastReady: false, lastCount: -1 };
      setupArena(s, me, { spectate: m.me < 0 });
      $('#hud-round').textContent = `보석 쟁탈 · 방 ${rs.code}`;
    },
    onBot: (m) => {
      const p = match?.s.players[m.id];
      if (p) feed(`${m.on ? '🤖' : '🔌'} <b>${ui.esc(p.name)}</b> ${m.on ? '연결 끊김 · 봇이 대신해요' : '다시 들어왔어요'}`);
    },
    onEnd: (m) => {
      if (!match || match.net !== net) return;
      m.stats.forEach(([k, d], i) => Object.assign(match.s.players[i], { kills: k, deaths: d }));
      endMatch(m.winner);
    },
    onClose: (err) => {
      if (err) ui.toast(err, 3000);
    },
  });
  net.seed = rs.sa.seed;
  if (!spectate) {
    picking = true;
    pickCharacter({ online: true }).then((ch) => {
      picking = false;
      if (ch && net) net.pickCharacter(ch);
    });
  }
}

/** 실시간 경기 화면만 닫기 (대기방 연결은 유지) */
function closeArena() {
  net?.close();
  net = null;
  if (match?.net) {
    match = null;
    ui.closeModal();
    controls.setEnabled(false);
    stage.showAim(null, null);
    stage.models.forEach((m) => stage.world.remove(m));
    stage.models.clear();
    audio.stopBgm?.();
  }
}

function toMenu() {
  tutorial?.finish?.(true);
  tutorial = null;
  if (lobby?.active) lobby.leave();
  net?.close();
  net = null;
  match = null;
  controls.setEnabled(false);
  stage.showAim(null, null);
  stage.models.forEach((m) => stage.world.remove(m));
  stage.models.clear();
  stage.setPreview(common.load('sparkarena:ch', 'frog'));
  audio.stopBgm?.();
  shell.showMenu();
}

async function pause() {
  const choice = await ui.modal({
    title: '잠깐 멈춤',
    html: match?.net ? '<p>방에서 나갈까요? 내 자리는 봇이 이어서 해요.</p>' : '<p>연습 경기는 멈추지 않아요. 메뉴로 나갈까요?</p>',
    buttons: [
      { label: '메뉴로 나가기', value: 'exit' },
      { label: '계속하기', value: 'resume', primary: true },
    ],
  });
  if (choice === 'exit') toMenu();
}

// ---------- 튜토리얼: 이동 → 공격 → 필살기 → 수풀 → 점프대 → 목표 → 다른 모드 ----------
function runTutorial() {
  // 장터 골목: 보석 쟁탈 + 점프대가 있는 맵
  startMatch(common.load('sparkarena:ch', 'frog'), 'easy', { calm: true, mapId: 'market' });
  const s = match.s;
  const waitFor = (cond) => () =>
    new Promise((res) => {
      const iv = setInterval(() => {
        if (!match || cond()) {
          clearInterval(iv);
          res();
        }
      }, 120);
    });
  const me = () => match.s.players[match.me];
  const start = { x: me().x, y: me().y };
  const shots0 = { n: 0 };
  const steps = [
    {
      title: '1. 움직이기',
      html: '<p>📱 화면 <b>왼쪽 아무 데나</b> 눌러 끌어요. 💻 <b>WASD</b>. 조금 걸어가 보세요!</p>',
      task: waitFor(() => Math.hypot(me().x - start.x, me().y - start.y) > 2),
    },
    {
      title: '2. 공격',
      html: '<p>오른쪽 <b>공격</b> 버튼을 <b>톡</b> 누르면 가까운 적을 자동으로 노려요. <b>끌면</b> 직접 조준! 💻 마우스로 조준하고 클릭. 세 번 쏴 보세요(탄창 3칸).</p>',
      spot: () => $('#sa-fire'),
      enter: () => {
        shots0.n = 0;
        shots0.ammo = me().ammo;
      },
      task: waitFor(() => me().ammo < 0.9),
    },
    {
      title: '3. 필살기',
      html: '<p>적을 맞히면 <b>필살</b> 버튼이 차올라요. 다 차서 빛나면 눌러요! 지금은 연습용으로 꽉 채워 줄게요. 써 보세요. 💻 <b>E</b>나 스페이스.</p>',
      spot: () => $('#sa-super'),
      enter: () => {
        me().superCharge = 1;
      },
      task: waitFor(() => me().superCharge < 1),
    },
    {
      title: '4. 수풀에 숨기',
      html: '<p>짙은 초록 🌿 <b>수풀</b>에 들어가면 적에게 안 보여요. 대신 적이 가까이 오거나 내가 쏘면 들켜요.</p>',
    },
    {
      title: '5. 점프대',
      html: '<p>바닥의 🔵 <b>파란 원판</b>이 점프대예요. 밟으면 하얀 화살표 쪽으로 벽을 넘어 5칸 날아가요. 빨리 가운데로 가거나 위험할 때 도망칠 때 좋아요.</p>',
    },
    {
      title: '6. 목표: 보석 쟁탈',
      html: `<p>가운데 광산의 💎를 주워요. 우리 팀이 <b>${R.GEM_GOAL}개 이상</b>, 상대보다 많은 채로 <b>${R.COUNTDOWN}초</b> 버티면 승리! 쓰러지면 보석을 다 떨어뜨려요.</p>`,
      spot: () => $('#sa-score'),
    },
    {
      title: '7. 다른 모드도 있어요',
      html: `<p>「봇과 연습」에서 모드를 고를 수 있어요. 온라인 방은 판마다 모드가 바뀌어요.</p>${Object.entries(R.MODES)
        .filter(([k]) => k !== 'gem')
        .map(([, md]) => `<p><b>${md.icon} ${md.name}</b> — ${md.desc}</p>`)
        .join('')}<p>이제 상대 봇이 움직이기 시작해요!</p>`,
    },
  ];
  tutorial = new TutorialRunner({
    steps,
    store: shell.store,
    onDone: () => {
      tutorial = null;
      if (match && match.s === s) s.players.forEach((p) => p.id !== match.me && (p.bot = true));
    },
  });
  setTimeout(() => tutorial?.start(), 300);
}

boot().catch(bootFailed);
