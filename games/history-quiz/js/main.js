// 역사왕중왕전-중학교 — 시작, 메뉴, 모드 연결
import { createShell, bootFailed } from '../../../shared/shell.js';
import { ensureFonts } from '../../../shared/table3d.js';
import { Lobby } from '../../../shared/lobby.js';
import { common } from '../../../shared/storage.js';
import * as ui from '../../../shared/ui-core.js';
import { PalaceStage } from './scene.js';
import { QuizGame } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { runSelfTests, COUNTS, ERAS, ERA_NAMES, ANSWER_MS, READ_MS, GRACE_MS, STREAK_FROM, STREAK_BONUS } from './rules.js';
import { QUESTIONS } from './questions.js';

const RULES = `
  <h3>목표</h3><p>조선 <b>태조부터 철종까지</b> 왕과 그 시대 문제를 4지선다로 풀어요. 많이 맞히고 <b>빨리</b> 맞힐수록 점수가 높아요. (문제 은행 ${QUESTIONS.length}문제)</p>
  <h3>한 문제</h3>
  <ol>
    <li>문제가 먼저 나오고 <b>${READ_MS / 1000}초</b> 동안 읽어요 (이때는 못 눌러요).</li>
    <li>보기 4개(▲◆●■)가 열리면 <b>${ANSWER_MS / 1000}초</b> 안에 하나를 눌러요. <b>한 번 고르면 바꿀 수 없어요.</b></li>
    <li>모두 답하거나 시간이 끝나면 정답과 해설, 보기별로 고른 사람 수가 나와요.</li>
    <li>그 문제 점수와 지금 순위를 보여 주고 다음 문제로!</li>
  </ol>
  <h3>점수</h3>
  <ul>
    <li>정답 <b>500점</b> + 속도 보너스 <b>최대 500점</b> (남은 시간만큼). 틀리거나 시간이 끝나면 0점.</li>
    <li>보기가 열린 뒤 <b>${GRACE_MS / 1000}초 안</b>에 맞히면 속도 보너스 만점이에요 (인터넷이 느린 친구도 공평하게).</li>
    <li>🔥 <b>${STREAK_FROM}연속</b> 정답부터 문제마다 <b>+${STREAK_BONUS}점</b>.</li>
    <li>동점이면 정답 수가 많은 사람, 그래도 같으면 평균 응답 시간이 짧은 사람이 위.</li>
  </ul>
  <h3>모드</h3>
  <ul>
    <li>🌐 온라인 방: 2~30명. 방장이 문제 수(5·10·15)와 시대(전체·조선 전기·조선 후기)를 골라요. <b>📺 테이블 화면 링크</b>를 교실 TV에 띄우고 학생은 휴대폰으로 눌러요.</li>
    <li>🤖 봇과 연습: 봇 1~5명, 쉬움·보통·어려움 (인터넷 없이도 됨)</li>
    <li>✏️ 혼자 풀기: 해설을 다 읽고 '다음 문제'를 눌러 넘어가요.</li>
  </ul>`;

let stage;
let lobby;
let game;
let tutorial = null;
const pref = { count: 10, era: 'all', bots: 3, difficulty: 'normal' };
const nick = () => common.load('nick', '') || '나';

const shell = createShell({
  prefix: 'historyquiz:',
  title: '👑 역사왕중왕전-중학교',
  kicker: '조선 태조부터 철종까지',
  titleHtml: '역사<br />왕중왕전',
  sub: '빨리, 정확하게! 4지선다 실시간 역사 퀴즈',
  startLabel: '어전에 들기',
  loadingText: '두루마리 펴는 중…',
  menu: [
    { go: 'online', label: '🌐 온라인 방', small: '2~30명 · 교실 TV + 휴대폰', primary: true },
    { go: 'practice', label: '🤖 봇과 연습', small: '봇 1~5명 · 인터넷 없이도 OK' },
    { go: 'solo', label: '✏️ 혼자 풀기', small: '해설 보며 공부하기' },
  ],
  rulesHtml: RULES,
  audio,
  handlers: {
    online: () => lobby.open(),
    room: (code) => lobby.open(code),
    watch: (code) => watch(code),
    practice: () => practice(),
    solo: () => solo(),
    tutorial: () => runTutorial(),
    pause: () => pause(),
    quality: (q) => stage.setQuality(q),
  },
});

async function boot() {
  if (new URLSearchParams(location.search).has('test')) {
    const r = runSelfTests();
    setTimeout(() => ui.toast(`자가 테스트 ${r.passed}/${r.total} 통과`, 4000), 1500);
  }
  Object.assign(pref, shell.store.load('pref', {}));
  await ensureFonts();
  stage = new PalaceStage(document.getElementById('stage'));
  stage.setQuality(shell.quality());
  stage.setTitleMode(true);
  lobby = new Lobby({
    game: 'history-quiz',
    title: '역사왕중왕전',
    audio,
    offline: false,
    onGameState: (s, first) => game.onState(s, first),
    onLeaveGame: () => toMenu(),
    onBack: () => toMenu(),
  });
  addPicker();
  game = new QuizGame(stage, lobby, shell, audio);
  game.onMenu = () => toMenu();
  window.__hq = { stage, lobby, game, shell };
  shell.ready();
}

const seg = (name, list, cur) =>
  `<div class="seg hq-seg">${list.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"${String(v) === String(cur) ? ' checked' : ''} /><span>${t}</span></label>`).join('')}</div>`;
const ERA_SHORT = { all: '전체', early: '조선 전기', late: '조선 후기' };

/** 대기방: 방장이 문제 수 · 시대 고르기, 📺 테이블 화면 링크 보이기 */
function addPicker() {
  const host = document.getElementById('lobby-host');
  if (!host) return;
  const row = (key, label, list) =>
    `<div class="field"><label>${label}</label><div class="bot-row">${list.map(([v, t]) => `<button class="btn small" data-${key}="${v}">${t}</button>`).join('')}</div></div>`;
  host.insertAdjacentHTML(
    'afterbegin',
    row('count', '문제 수', COUNTS.map((c) => [c, c + '문제'])) + row('era', '시대', ERAS.map((e) => [e, ERA_SHORT[e]])) + '<p class="note">📺 테이블 화면 링크를 교실 TV에 열면 문제와 순위가 크게 나와요.</p>',
  );
  host.querySelectorAll('[data-count]').forEach((b) => b.addEventListener('click', () => lobby.send('config', { count: Number(b.dataset.count) })));
  host.querySelectorAll('[data-era]').forEach((b) => b.addEventListener('click', () => lobby.send('config', { era: b.dataset.era })));
  const orig = lobby.renderLobby.bind(lobby);
  lobby.renderLobby = (s) => {
    orig(s);
    document.getElementById('btn-copy-table').hidden = false;
    host.querySelectorAll('[data-count]').forEach((b) => b.classList.toggle('primary', Number(b.dataset.count) === (s.hqCount || 10)));
    host.querySelectorAll('[data-era]').forEach((b) => b.classList.toggle('primary', b.dataset.era === (s.hqEra || 'all')));
  };
}

function toMenu() {
  tutorial = null;
  lobby.leave();
  game.exit();
  stage.setTitleMode(true);
  shell.showMenu();
}

async function practice() {
  const v = await ui
    .modal({
      title: '🤖 봇과 연습',
      html: `
      <fieldset class="field"><legend>봇 수</legend>${seg('hq-bots', [1, 2, 3, 4, 5].map((n) => [n, n + '명']), pref.bots)}</fieldset>
      <fieldset class="field"><legend>봇 난이도</legend>${seg('hq-diff', [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']], pref.difficulty)}</fieldset>
      <fieldset class="field"><legend>문제 수</legend>${seg('hq-count', COUNTS.map((c) => [c, c + '문제']), pref.count)}</fieldset>
      <fieldset class="field"><legend>시대</legend>${seg('hq-era', ERAS.map((e) => [e, ERA_SHORT[e]]), pref.era)}</fieldset>`,
      buttons: [
        { label: '취소', value: null },
        { label: '시작!', value: 'go', primary: true },
      ],
    })
    .then((x) => {
      if (!x) return null;
      const r = (n) => document.querySelector(`input[name="${n}"]:checked`)?.value;
      return { bots: Number(r('hq-bots') || 3), difficulty: r('hq-diff') || 'normal', count: Number(r('hq-count') || 10), era: r('hq-era') || 'all' };
    });
  if (!v) return;
  Object.assign(pref, v);
  shell.store.save('pref', pref);
  try {
    await lobby.practice(nick(), v.bots, v.difficulty, { count: v.count, era: v.era });
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
  }
}

async function solo() {
  const v = await ui
    .modal({
      title: '✏️ 혼자 풀기',
      html: `<p>문제마다 30초. 정답과 해설을 다 읽고 <b>다음 문제</b>를 눌러요.</p>
      <fieldset class="field"><legend>문제 수</legend>${seg('hq-count', COUNTS.map((c) => [c, c + '문제']), pref.count)}</fieldset>
      <fieldset class="field"><legend>시대</legend>${seg('hq-era', ERAS.map((e) => [e, ERA_SHORT[e]]), pref.era)}</fieldset>`,
      buttons: [
        { label: '취소', value: null },
        { label: '시작!', value: 'go', primary: true },
      ],
    })
    .then((x) => {
      if (!x) return null;
      const r = (n) => document.querySelector(`input[name="${n}"]:checked`)?.value;
      return { count: Number(r('hq-count') || 10), era: r('hq-era') || 'all' };
    });
  if (!v) return;
  try {
    await lobby.practice(nick(), 0, 'normal', { solo: true, count: v.count, era: v.era });
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
  }
}

async function watch(code) {
  try {
    await lobby.watch(code);
  } catch (err) {
    ui.toast(err.message, 2600);
    toMenu();
  }
}

function runTutorial() {
  tutorial = startTutorial({
    store: shell.store,
    onDone: () => {
      tutorial = null;
      shell.store.save('tutorialDone', true);
    },
  });
}

async function pause() {
  const choice = await ui.modal({
    title: '잠깐',
    html: lobby.local ? '<p>이 판을 그만두고 메뉴로 갈까요?</p>' : '<p>방에서 나갈까요? 시간이 지나면 문제는 계속 넘어가요.</p>',
    buttons: [
      { label: '메뉴로 나가기', value: 'exit' },
      { label: '계속하기', value: 'resume', primary: true },
    ],
  });
  if (choice === 'exit') toMenu();
}

boot().catch(bootFailed);
