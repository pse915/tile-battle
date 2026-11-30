// 열셋 저울 — 시작, 메뉴, 모드 연결
import { createShell, bootFailed } from '../../../shared/shell.js';
import { Lobby } from '../../../shared/lobby.js';
import { common } from '../../../shared/storage.js';
import * as ui from '../../../shared/ui-core.js';
import { SCGame } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { runSelfTests, LIMIT } from './rules.js';

const rulesHtml = `
  <h3>준비</h3><p>모두 숫자 카드 <b>1~13</b>을 한 장씩 들고 시작해요. 저울 무게 카드 13장은 섞어서 한 장씩 공개해요.</p>
  <h3>한 라운드</h3>
  <ol>
    <li>가운데에 <b>⚖️ 저울 무게</b>(1~13)가 공개돼요.</li>
    <li>모두 <b>몰래</b> 카드 한 장을 골라 내요. 다 내면 <b>동시에 공개!</b></li>
    <li><b>같은 수끼리는 서로 지워져서</b> 계산에서 빠져요.</li>
    <li>남은 카드 합이 <b>${LIMIT} 이하</b> → 😊 <b>저울이 버팀</b>: 가장 큰 수를 낸 사람이 무게만큼 <b>얻어요</b>.</li>
    <li>합이 <b>${LIMIT}를 넘으면</b> → 😵 <b>저울이 기울어짐</b>: 가장 큰 수를 낸 사람이 무게만큼 <b>잃어요</b>.</li>
  </ol>
  <h3>끝</h3><p>낸 카드는 다시 못 써요. <b>13라운드</b> 뒤 점수가 가장 높은 사람이 이겨요. 같으면 버팀으로 점수를 얻은 횟수가 많은 사람, 그래도 같으면 함께 우승!</p>
  <h3>작전 팁</h3>
  <ul>
    <li>큰 카드는 '가장 큰 수'가 되기 쉬워서 위험해요. <b>무게가 작을 때</b> 버리면 덜 잃어요.</li>
    <li>남이 낼 수를 맞히면 같은 수로 <b>지워 버릴</b> 수도 있어요.</li>
    <li>사람마다 남은 카드가 작은 점으로 보여요. 눈치껏!</li>
  </ul>
  <h3>모드</h3>
  <ul>
    <li>🤖 봇과 연습: 봇 1~4명, 쉬움·보통·어려움 (인터넷 없이도 됨)</li>
    <li>🌐 온라인 방: 코드로 친구와 각자 기기에서</li>
  </ul>`;

let lobby;
let game;
let tutorial = null;

const shell = createShell({
  prefix: 'scale13:',
  title: '⚖️ 열셋 저울',
  kicker: '몰래 내고, 동시에 공개! 13을 넘기면 꽈당',
  titleHtml: '열셋<br />저울',
  sub: '🃏 1~13 한 장씩 · ⚖️ 합 13까지 버팀 · 같은 수는 지워져요',
  startLabel: '저울 올리기',
  loadingText: '저울 닦는 중…',
  menu: [
    { go: 'practice', label: '🤖 봇과 연습', small: '봇 1~4명 · 인터넷 없이도 OK', primary: true },
    { go: 'online', label: '🌐 온라인 방', small: '코드로 친구와 2~5명' },
  ],
  rulesHtml,
  audio,
  handlers: {
    practice: () => practice(),
    online: () => lobby.open(),
    room: (code) => lobby.open(code),
    watch: (code) => watch(code),
    tutorial: () => runTutorial(),
    pause: () => pause(),
  },
});

async function boot() {
  if (new URLSearchParams(location.search).has('test')) {
    const r = runSelfTests();
    setTimeout(() => ui.toast(`자가 테스트 ${r.passed}/${r.total} 통과`, 4000), 1500);
  }
  document.body.classList.add('sc-page');
  lobby = new Lobby({
    game: 'scale-thirteen',
    title: '열셋 저울',
    audio,
    offline: false,
    onGameState: (s, first) => game.onState(s, first),
    onLeaveGame: () => toMenu(),
    onBack: () => toMenu(),
  });
  game = new SCGame(lobby, shell, audio);
  game.onMenu = () => toMenu();
  window.__scale = { lobby, game, shell };
  shell.ready();
}

function toMenu() {
  tutorial?.finish(true);
  tutorial = null;
  lobby.leave();
  game.exit();
  shell.showMenu();
}

async function practice() {
  const bots = await ui.modal({
    title: '🤖 봇 몇 명과 할까요?',
    html: '<p>나 + 봇 = 2~5명이에요. 사람이 많을수록 합이 13을 넘기 쉬워요.</p>',
    buttons: [1, 2, 3, 4].map((n) => ({ label: `${n}명`, value: n, primary: n === 2 })).concat([{ label: '취소', value: null }]),
  });
  if (!bots) return;
  const difficulty = await ui.modal({
    title: '🤖 봇 난이도',
    html: '<p>쉬운 봇은 아무 카드나 내요. 보통 봇은 무게에 맞춰 카드를 고르고, 어려운 봇은 여러분이 남긴 카드까지 기억해요.</p>',
    buttons: [
      { label: '쉬움', value: 'easy' },
      { label: '보통', value: 'normal', primary: true },
      { label: '어려움', value: 'hard' },
      { label: '취소', value: null },
    ],
  });
  if (!difficulty) return;
  try {
    await lobby.practice(common.load('nick', '') || '나', bots, difficulty);
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
  }
}

async function watch(code) {
  try {
    await lobby.watch(code);
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
    shell.showMenu();
  }
}

async function runTutorial() {
  try {
    await lobby.practice('나', 2, 'easy');
  } catch (err) {
    return ui.toast(err.message, 2600);
  }
  tutorial = startTutorial({
    store: shell.store,
    onDone: () => {
      tutorial = null;
    },
  });
}

async function pause() {
  const choice = await ui.modal({
    title: '잠깐 멈춤',
    html: tutorial ? '<p>튜토리얼을 그만둘까요?</p>' : lobby.local ? '<p>이 판을 그만두고 메뉴로 갈까요?</p>' : '<p>방에서 나갈까요? 내 자리는 봇이 이어서 해요.</p>',
    buttons: [
      { label: '메뉴로 나가기', value: 'exit' },
      { label: '계속하기', value: 'resume', primary: true },
    ],
  });
  if (choice === 'exit') toMenu();
}

boot().catch(bootFailed);
