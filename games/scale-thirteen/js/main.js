// 열셋 저울 — 시작, 메뉴, 모드 연결
import { createShell, bootFailed } from '../../../shared/shell.js';
import { Lobby } from '../../../shared/lobby.js';
import { common } from '../../../shared/storage.js';
import * as ui from '../../../shared/ui-core.js';
import { SCGame } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { runSelfTests, LIMIT, PLAYERS_BY_LEVEL } from './rules.js';

const rulesHtml = `
  <h3>목표</h3><p>정한 라운드(<b>7</b> 또는 <b>14</b>) 동안 <b>벌점을 가장 적게</b> 받기. 봇 연습은 난이도에 따라 인원이 달라요: 쉬움 <b>3명</b> · 보통 <b>5명</b> · 어려움 <b>7명</b> (나 포함).</p>
  <h3>준비</h3><p>각자 숫자 카드 <b>0~6</b> (7장)과 색깔 칩 <b>빨강2 · 초록2 · 파랑2 · 레인보우1</b>을 받아요. 한 번 쓴 카드·칩은 그 7라운드 동안 다시 못 써요.</p>
  <h3>한 라운드</h3>
  <ol>
    <li>카드 1장 + 칩 1개를 <b>몰래 동시에</b> 제출 → <b>칩 먼저</b> 공개, 그다음 <b>숫자</b> 공개.</li>
    <li>숫자가 바위가 되어 <b>칩 색깔의 받침대</b>(빨강·초록·파랑)에 올라가요.</li>
    <li>놓는 순서: ① <b>레인보우</b> 칩 낸 사람 ② <b>숫자 큰</b> 사람 ③ 숫자도 같으면 <b>선부터 자리 순서</b> (위 목록에서 오른쪽으로, 끝나면 맨 앞으로).</li>
    <li>🌈 레인보우: 먼저 놓고, <b>놓는 순간</b> 받침대 색을 골라요.</li>
    <li>패스: 내 차례에 <b>1번</b> 미룰 수 있어요. 일반 배치가 끝난 뒤, 패스한 사람들이 <b>패스한 순서의 역순</b>으로 놓아요. 다시 패스는 못 해요.</li>
    <li>💥 벌점: 바위를 놓아 받침대 합계가 <b>${LIMIT} 이상</b>이 되면, 그 받침대에 <b>원래 있던 바위 개수</b>만큼 벌점 (0 바위도 1개). 원래 바위는 모두 치우고 <b>새 바위만</b> 남아요. 바위 하나 놓을 때마다 바로 판정해요.</li>
    <li>라운드에서 <b>마지막으로 벌점 받은 사람</b>이 다음 라운드 선. 벌점이 없는 라운드는 선 그대로.</li>
  </ol>
  <h3>14라운드 게임</h3><p>7라운드 뒤 카드·칩을 <b>다시 받아요</b> (받침대 바위·벌점·선은 그대로). 7라운드 게임은 다시 받지 않아요.</p>
  <h3>순위</h3><p><b>벌점 적은 순</b>. 같으면 <b>더 최근에 벌점 받은 사람이 아래</b>. 완전히 같으면 (예: 벌점 0점끼리) <b>공동 순위</b>, 다른 기준은 쓰지 않아요. 1위는 <b>별 4개</b> (공동 1위면 나누고 나머지 버림), <b>6·7위 탈락</b>.</p>
  <h3>자리</h3><p>첫 선은 <b>나</b>(방장). 자리 순서는 위 목록 순서(왼쪽 → 오른쪽)이고 끝까지 바뀌지 않아요. 매 라운드 바뀌는 건 '선' 표시뿐이에요.</p>
  <h3>모드</h3>
  <ul>
    <li>🤖 봇과 연습: 쉬움 3명 · 보통 5명 · 어려움 7명, 7 또는 14라운드 (인터넷 없이도 됨)</li>
    <li>🌐 온라인 방: 코드로 친구와 3~7명, 방장이 라운드 수를 골라요</li>
  </ul>`;

let lobby;
let game;
let tutorial = null;

const shell = createShell({
  prefix: 'scale13:',
  title: '⚖️ 열셋 저울',
  kicker: '몰래 내고 바위를 쌓아요. 13을 넘기면 와르르!',
  titleHtml: '열셋<br />저울',
  sub: '🪨 숫자 0~6 · 🎨 칩으로 받침대 고르기 · 💥 13 이상이면 벌점',
  startLabel: '저울 올리기',
  loadingText: '받침대 닦는 중…',
  menu: [
    { go: 'practice', label: '🤖 봇과 연습', small: '3·5·7명 · 인터넷 없이도 OK', primary: true },
    { go: 'online', label: '🌐 온라인 방', small: '코드로 친구와 3~7명' },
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
  addRoundsPicker();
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
  const difficulty = await ui.modal({
    title: '🤖 난이도 (인원)',
    html: '<p>난이도에 따라 인원이 달라요 (나 포함). 봇도 같은 난이도로 해요.</p>',
    buttons: [
      { label: '쉬움 · 3명', value: 'easy' },
      { label: '보통 · 5명', value: 'normal', primary: true },
      { label: '어려움 · 7명', value: 'hard' },
      { label: '취소', value: null },
    ],
  });
  if (!difficulty) return;
  const rounds = await ui.modal({
    title: '⏱ 몇 라운드?',
    html: '<p>14라운드는 7라운드 뒤 카드·칩을 다시 받아요 (받침대·벌점은 그대로).</p>',
    buttons: [
      { label: '7라운드', value: 7, primary: true },
      { label: '14라운드', value: 14 },
      { label: '취소', value: null },
    ],
  });
  if (!rounds) return;
  try {
    await withRounds(rounds, () => lobby.practice(common.load('nick', '') || '나', PLAYERS_BY_LEVEL[difficulty] - 1, difficulty));
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
  }
}

/** lobby.practice는 바로 시작하므로, 라운드 수는 'start' 직전에 config로 끼워 넣음 */
function withRounds(rounds, fn) {
  const orig = lobby.call.bind(lobby);
  lobby.call = async (action, payload = {}) => {
    if (action === 'start') await orig('config', { code: payload.code, pid: payload.pid, rounds });
    return orig(action, payload);
  };
  return fn().finally(() => (lobby.call = orig));
}

/** 온라인 대기방: 방장이 7/14라운드 고르기 */
function addRoundsPicker() {
  const host = document.getElementById('lobby-host');
  if (!host) return;
  host.insertAdjacentHTML(
    'afterbegin',
    `<div class="field sc-opt" id="sc-opts"><label>라운드</label><div class="bot-row">
      <button class="btn small" data-rounds="7">7라운드</button><button class="btn small" data-rounds="14">14라운드</button></div></div>`,
  );
  host.querySelectorAll('[data-rounds]').forEach((b) => b.addEventListener('click', () => lobby.send('config', { rounds: Number(b.dataset.rounds) })));
  const orig = lobby.renderLobby.bind(lobby);
  lobby.renderLobby = (s) => {
    orig(s);
    const r = String(s.scRounds || 7);
    host.querySelectorAll('[data-rounds]').forEach((b) => b.classList.toggle('primary', b.dataset.rounds === r));
  };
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
    await lobby.practice('나', 2, 'easy'); // 쉬움 3명, 7라운드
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
