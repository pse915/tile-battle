// 바둑 — 시작, 메뉴, 모드 연결
import { createShell, bootFailed } from '../../../shared/shell.js';
import { ensureFonts } from '../../../shared/table3d.js';
import { Lobby } from '../../../shared/lobby.js';
import { common } from '../../../shared/storage.js';
import * as ui from '../../../shared/ui-core.js';
import { BadukStage } from './scene.js';
import { BadukGame } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { runSelfTests, SIZES, KOMI } from './rules.js';

const RULES = `
  <h3>목표</h3><p>판이 끝났을 때 <b>집</b>(내 돌 + 내 돌로만 둘러싼 빈 곳)이 많으면 승리. 흑이 먼저, 백은 나중에 두는 대신 <b>덤 ${KOMI}집</b>을 받아요.</p>
  <h3>두는 법</h3>
  <ul>
    <li>돌은 <b>선이 만나는 곳</b>에 번갈아 하나씩 둬요. 한 번 둔 돌은 움직이지 않아요.</li>
    <li>돌 바로 옆(위·아래·왼쪽·오른쪽) 빈 곳이 <b>활로</b>예요. 상대가 활로를 다 막으면 그 돌(무리)은 <b>따내져서</b> 판에서 빠져요.</li>
    <li>두자마자 내 돌의 활로가 없어지는 곳(<b>자충수</b>)에는 둘 수 없어요. 단, 그 수로 상대 돌을 따내면 둘 수 있어요.</li>
    <li><b>패</b>: 한 점을 따낸 자리를 상대가 바로 되따내면 같은 모양이 끝없이 반복돼요. 그래서 바로는 못 되따내고, 다른 곳에 한 번 두고 와야 해요. (빨간 네모 표시)</li>
  </ul>
  <h3>끝내기와 계가</h3>
  <ul>
    <li>더 둘 곳이 없으면 <b>✋ 쉼</b>. 둘이 연달아 쉬면 계가해요.</li>
    <li>계가 때 <b>죽은 돌</b>(살 수 없는 돌)을 눌러 흐리게 표시해요. 집이 작은 네모로 보여요.</li>
    <li>둘 다 <b>✅ 계가 확인</b>을 누르면 끝! 마음이 바뀌면 <b>↩️ 계속 두기</b>.</li>
  </ul>
  <h3>판 크기</h3><p>9줄(처음 배울 때, 10~15분), 13줄, 19줄(정식 판).</p>
  <h3>모드</h3>
  <ul>
    <li>🤖 봇과 연습: 쉬움·보통·어려움 (인터넷 없이도 됨)</li>
    <li>👥 한 기기 2인: 패드 하나로 번갈아 두기</li>
    <li>🌐 온라인 방: 코드로 친구와 각자 기기에서 (방장이 흑, 판 크기는 방장이 골라요)</li>
  </ul>`;

let view;
let lobby;
let game;
const pref = { size: 9, difficulty: 'normal' };

const shell = createShell({
  prefix: 'baduk:',
  title: '⚫ 바둑 ⚪',
  kicker: '두 사람의 집 짓기',
  titleHtml: '바둑',
  sub: '둘러싸고, 따내고, 집을 지어라!',
  startLabel: '판 펼치기',
  loadingText: '바둑판을 닦는 중…',
  menu: [
    { go: 'practice', label: '🤖 봇과 연습', small: '9 · 13 · 19줄', primary: true },
    { go: 'hotseat', label: '👥 한 기기 2인 대전', small: '패드 하나로 번갈아 두기' },
    { go: 'online', label: '🌐 온라인 방', small: '코드로 친구와 각자 기기에서' },
  ],
  rulesHtml: RULES,
  audio,
  handlers: {
    practice: () => practice(),
    hotseat: () => hotseat(),
    online: () => lobby.open(),
    room: (code) => lobby.open(code),
    tutorial: () => startTutorial({ store: shell.store, onDone: () => shell.store.save('tutorialDone', true) }),
    pause: () => pause(),
    quality: (q) => view.setQuality(q),
  },
});

async function boot() {
  if (new URLSearchParams(location.search).has('test')) {
    const r = runSelfTests();
    setTimeout(() => ui.toast(`자가 테스트 ${r.passed}/${r.total} 통과`, 4000), 1500);
  }
  Object.assign(pref, shell.store.load('pref', {}));
  await ensureFonts();
  view = new BadukStage(document.getElementById('stage'));
  view.setQuality(shell.quality());
  view.setTitleMode(true);
  lobby = new Lobby({
    game: 'baduk',
    title: '바둑',
    audio,
    onGameState: (s, first) => game.onState(s, first),
    onLeaveGame: () => toMenu(),
    onBack: () => toMenu(),
  });
  addPicker();
  game = new BadukGame(view, lobby, shell, audio);
  game.onMenu = () => toMenu();
  window.__baduk = { view, lobby, game, shell };
  shell.ready();
}

const seg = (name, list, cur) =>
  `<div class="seg">${list.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"${String(v) === String(cur) ? ' checked' : ''} /><span>${t}</span></label>`).join('')}</div>`;
const pick = (n) => document.querySelector(`input[name="${n}"]:checked`)?.value;

/** 대기방: 방장이 판 크기 고르기 */
function addPicker() {
  const host = document.getElementById('lobby-host');
  if (!host) return;
  host.insertAdjacentHTML(
    'afterbegin',
    `<div class="field"><label>판 크기</label><div class="bot-row">${SIZES.map((n) => `<button class="btn small" data-size="${n}">${n}줄</button>`).join('')}</div></div>`,
  );
  host.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => lobby.send('config', { size: Number(b.dataset.size) })));
  const orig = lobby.renderLobby.bind(lobby);
  lobby.renderLobby = (s) => {
    orig(s);
    host.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('primary', Number(b.dataset.size) === (s.bdSize || 9)));
  };
}

function toMenu() {
  lobby.leave();
  game.exit();
  view.setBoard(new Array(view.n * view.n).fill(0));
  view.setTitleMode(true);
  shell.showMenu();
}

async function practice() {
  const v = await ui
    .modal({
      title: '🤖 봇과 연습',
      html: `<p>나는 <b>흑(먼저)</b>, 봇은 백이에요.</p>
      <fieldset class="field"><legend>판 크기</legend>${seg('bd-size', SIZES.map((n) => [n, n + '줄']), pref.size)}</fieldset>
      <fieldset class="field"><legend>봇 난이도</legend>${seg('bd-diff', [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']], pref.difficulty)}</fieldset>`,
      buttons: [
        { label: '취소', value: null },
        { label: '시작!', value: 'go', primary: true },
      ],
    })
    .then((x) => (x ? { size: Number(pick('bd-size') || 9), difficulty: pick('bd-diff') || 'normal' } : null));
  if (!v) return;
  Object.assign(pref, v);
  shell.store.save('pref', pref);
  try {
    await lobby.practice(common.load('nick', '') || '나', 1, v.difficulty, { size: v.size });
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
  }
}

async function hotseat() {
  const size = await ui
    .modal({
      title: '👥 한 기기 2인',
      html: `<fieldset class="field"><legend>판 크기</legend>${seg('bd-size', SIZES.map((n) => [n, n + '줄']), pref.size)}</fieldset>`,
      buttons: [
        { label: '취소', value: null },
        { label: '시작!', value: 'go', primary: true },
      ],
    })
    .then((x) => (x ? Number(pick('bd-size') || 9) : null));
  if (!size) return;
  pref.size = size;
  shell.store.save('pref', pref);
  try {
    await lobby.hotseat(['친구 A (흑)', '친구 B (백)'], { config: { size } });
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
  }
}

async function pause() {
  const choice = await ui.modal({
    title: '잠깐 멈춤',
    html: lobby.local ? '<p>이 판을 그만두고 메뉴로 갈까요?</p>' : '<p>방에서 나갈까요? 내 자리는 봇이 이어서 둬요.</p>',
    buttons: [
      { label: '메뉴로 나가기', value: 'exit' },
      { label: '계속하기', value: 'resume', primary: true },
    ],
  });
  if (choice === 'exit') toMenu();
}

boot().catch(bootFailed);
