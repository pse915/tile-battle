// 체스 — 시작, 메뉴, 모드 연결
import { createShell, bootFailed } from '../../../shared/shell.js';
import { ensureFonts } from '../../../shared/table3d.js';
import { Lobby } from '../../../shared/lobby.js';
import { common } from '../../../shared/storage.js';
import * as ui from '../../../shared/ui-core.js';
import { ChessStage } from './scene.js';
import { ChessGame } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { runSelfTests, newGame } from './rules.js';

const RULES = `
  <h3>목표</h3><p>상대 <b>킹</b>을 잡을 수밖에 없게 몰아넣으면(<b>체크메이트</b>) 승리. 백이 먼저 둬요.</p>
  <h3>말의 움직임</h3>
  <ul>
    <li>♚ <b>킹</b>: 사방 한 칸.</li>
    <li>♛ <b>퀸</b>: 가로·세로·대각선으로 몇 칸이든.</li>
    <li>♜ <b>룩</b>: 가로·세로로 몇 칸이든.</li>
    <li>♝ <b>비숍</b>: 대각선으로 몇 칸이든.</li>
    <li>♞ <b>나이트</b>: L자(두 칸 + 옆 한 칸). 다른 말을 뛰어넘어요.</li>
    <li>♟ <b>폰</b>: 앞으로 한 칸 (처음엔 두 칸도). 잡을 때는 앞 대각선으로.</li>
  </ul>
  <h3>특별한 규칙</h3>
  <ul>
    <li><b>체크</b>: 킹이 공격받는 상태. 반드시 피하거나 막아야 해요.</li>
    <li><b>캐슬링</b>: 킹과 룩이 한 번도 안 움직였고 사이가 비었으면, 킹을 룩 쪽으로 두 칸 옮기고 룩이 킹을 넘어와요. (킹을 두 칸 옆으로 누르면 돼요)</li>
    <li><b>앙파상</b>: 상대 폰이 두 칸 전진해 내 폰 바로 옆에 오면, 바로 다음 수에 지나간 칸으로 잡을 수 있어요.</li>
    <li><b>승진</b>: 폰이 끝 줄에 닿으면 퀸·룩·비숍·나이트 중 하나로 바뀌어요.</li>
    <li><b>무승부</b>: 둘 곳이 없는데 체크는 아님(스테일메이트), 같은 판 3번, 50수 동안 잡기·폰 이동 없음, 양쪽 말 부족.</li>
  </ul>
  <h3>두는 법</h3><p>움직일 말을 누르면 갈 수 있는 칸에 <b>초록 점</b>이 나와요. 점을 누르면 이동!</p>
  <h3>모드</h3>
  <ul>
    <li>🤖 봇과 연습: 쉬움·보통·어려움 (인터넷 없이도 됨)</li>
    <li>👥 한 기기 2인: 패드 하나로 번갈아 두기</li>
    <li>🌐 온라인 방: 코드로 친구와 각자 기기에서 (방장이 백)</li>
  </ul>`;

let view;
let lobby;
let game;

const shell = createShell({
  prefix: 'chess:',
  title: '♞ 체스',
  kicker: '두 사람의 왕 지키기',
  titleHtml: '체스',
  sub: '킹을 지키고, 상대 킹을 몰아넣어라!',
  startLabel: '판 펼치기',
  loadingText: '말을 세우는 중…',
  menu: [
    { go: 'practice', label: '🤖 봇과 연습', small: '쉬움 · 보통 · 어려움', primary: true },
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
  await ensureFonts();
  view = new ChessStage(document.getElementById('stage'));
  view.setQuality(shell.quality());
  view.setBoard(newGame().board);
  view.setTitleMode(true);
  lobby = new Lobby({
    game: 'chess',
    title: '체스',
    audio,
    onGameState: (s, first) => game.onState(s, first),
    onLeaveGame: () => toMenu(),
    onBack: () => toMenu(),
  });
  game = new ChessGame(view, lobby, shell, audio);
  game.onMenu = () => toMenu();
  window.__chess = { view, lobby, game, shell };
  shell.ready();
}

function toMenu() {
  lobby.leave();
  game.exit();
  view.setFlip(false);
  view.setBoard(newGame().board);
  view.setTitleMode(true);
  shell.showMenu();
}

async function practice() {
  const difficulty = await ui.modal({
    title: '🤖 봇 난이도',
    html: '<p>나는 <b>백(먼저)</b>, 봇은 흑이에요.</p>',
    buttons: [
      { label: '쉬움', value: 'easy' },
      { label: '보통', value: 'normal', primary: true },
      { label: '어려움', value: 'hard' },
      { label: '취소', value: null },
    ],
  });
  if (!difficulty) return;
  try {
    await lobby.practice(common.load('nick', '') || '나', 1, difficulty);
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
  }
}

async function hotseat() {
  try {
    await lobby.hotseat(['친구 A (백)', '친구 B (흑)']);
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
