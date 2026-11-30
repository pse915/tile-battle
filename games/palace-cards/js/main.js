// 궁궐 카드 게임 — 시작, 메뉴, 모드 연결
import { createShell, bootFailed } from '../../../shared/shell.js';
import { ensureFonts } from '../../../shared/table3d.js';
import { Lobby } from '../../../shared/lobby.js';
import { common } from '../../../shared/storage.js';
import * as ui from '../../../shared/ui-core.js';
import { PCStage } from './scene.js';
import { PCGame } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { runSelfTests, RANKS, RANK_NAME, COUNTS, ROUNDS, SWAP_COUNT, SWAP_COUNT2, titlesFor } from './rules.js';
import { cardImg, BORDER_NAME, loadSheet } from './cards.js';

const img = (r, w = 56) => `<img class="pc-mini" src="${cardImg(r, 110)}" width="${w}" alt="${RANK_NAME[r]}">`;

const rulesHtml = () => `
  <h3>목표</h3><p>손에 든 카드를 <b>먼저 다 털어 내면</b> 이겨요. 턴 순서대로 다음 판 자리가 정해지고, <b>${ROUNDS}판 점수 합계</b>로 우승을 가려요.</p>
  <h3>카드 (80장)</h3>
  <p>궁궐 직책 12단계. <b>숫자가 작을수록 높은 단계</b>예요. 카드마다 <b>숫자만큼</b> 들어 있어요 (1 임금 1장 … 12 나무꾼 12장).</p>
  <div class="pc-rank-list">${RANKS.map((r) => `<figure>${img(r)}<figcaption>${r} ${RANK_NAME[r]} · ${COUNTS[r]}장<br><small>테두리: ${BORDER_NAME[r]}</small></figcaption></figure>`).join('')}
  <figure>${img(0)}<figcaption>도깨비 · 2장<br><small>섞으면 어떤 단계로든 · 혼자면 가장 낮음</small></figcaption></figure></div>
  <p>색을 구분하기 어려워도 <b>큰 숫자</b>와 <b>테두리 무늬</b>로 알아볼 수 있어요.</p>
  <h3>내는 법</h3>
  <ol>
    <li>첫 판은 모두 카드를 한 장씩 뽑아 <b>작은 숫자부터 영의정 … 머슴</b>으로 자리를 정해요 (도깨비는 가장 낮음, 같으면 다시 뽑기).</li>
    <li>매 판 <b>영의정이 먼저</b> 내요. 선은 <b>같은 단계 카드</b>를 1장 이상 한꺼번에 내요. 도깨비는 섞어 낼 수 있어요.</li>
    <li>다음 사람은 <b>같은 장수</b>로 <b>더 높은 단계(더 작은 숫자)</b>를 내거나 <b>넘겨요</b>. 한 번 넘기면 이 묶음이 끝날 때까지 쉬어요.</li>
    <li>모두 넘기면 마지막에 낸 사람이 더미를 치우고 새로 시작해요.</li>
    <li>도깨비만 내면 <b>나무꾼보다도 낮은 가장 낮은 단계</b>예요.</li>
  </ol>
  <h3>👹👹 반정</h3><p>2판부터, 카드를 나눠 받았을 때 <b>머슴</b>(가장 낮은 자리)이 <b>도깨비 2장</b>을 모두 가지고 있으면 반정이 일어나요. <b>모든 신분이 뒤집혀</b> 머슴이 영의정, 영의정이 머슴이 되고, 그 판은 <b>카드 바치기를 하지 않아요</b>. 새 영의정이 먼저 내요.</p>
  <h3>자리와 점수</h3>
  <p>먼저 턴 순서대로 <b>${titlesFor(6).join(' → ')}</b> (사람 수에 따라 가운데 자리가 줄어요). 1등 = 사람 수만큼, 2등부터 한 칸씩 적게, 꼴찌 0점.</p>
  <h3>카드 바치기 (2판부터)</h3>
  <p>머슴은 가장 좋은 카드 <b>${SWAP_COUNT}장</b>을 영의정에게, 뒤에서 둘째 자리는 가장 좋은 카드 <b>${SWAP_COUNT2}장</b>을 둘째 자리(좌의정)에게 바쳐요. 받은 사람은 아무 카드를 같은 장수만큼 골라 돌려줘요.</p>
  <h3>👹👹 혁명</h3><p>2판부터, 머슴이 아닌 사람이 <b>도깨비 2장</b>을 모두 받으면 <b>혁명을 선언할지</b> 고를 수 있어요. 선언하면 그 판은 <b>카드 바치기를 하지 않아요</b> (신분은 그대로). 선언하지 않으면 바치기를 그대로 해요.</p>
  <h3>조작</h3>
  <ul>
    <li>손패를 톡 쳐서 고르면 살짝 떠올라요. <b>내기</b>를 누르거나 카드를 <b>가운데로 끌어 올려</b> 놓아요.</li>
    <li>따라 낼 때는 한 장만 눌러도 같은 단계를 필요한 장수만큼 골라 줘요.</li>
    <li><b>정렬</b>: 단계 순서 ↔ 묶음(장수 많은 것) 순서</li>
  </ul>
  <h3>모드</h3>
  <ul>
    <li>🤖 봇과 연습: 봇 3~5명, 쉬움·보통·어려움 (인터넷 없이도 됨)</li>
    <li>🌐 온라인 방: 코드로 친구와 4~6명</li>
  </ul>`;

let view;
let lobby;
let game;
let tutorial = null;

const shell = createShell({
  prefix: 'palace:',
  title: '🏯 궁궐 카드 게임',
  kicker: '임금부터 나무꾼까지, 먼저 털면 영의정!',
  titleHtml: '궁궐<br />카드',
  sub: '👑 직책 12단계 · 👹 도깨비 2장 · 👹👹 도깨비 2장이면 반정',
  startLabel: '궁궐 문 열기',
  loadingText: '먹 가는 중…',
  menu: [
    { go: 'practice', label: '🤖 봇과 연습', small: '봇 3~5명 · 인터넷 없이도 OK', primary: true },
    { go: 'online', label: '🌐 온라인 방', small: '코드로 친구와 4~6명' },
  ],
  rulesHtml: '<div id="pc-rules"></div>',
  audio,
  handlers: {
    practice: () => practice(),
    online: () => lobby.open(),
    room: (code) => lobby.open(code),
    watch: (code) => watch(code),
    tutorial: () => runTutorial(),
    pause: () => pause(),
    quality: (q) => view.setQuality(q),
  },
});

function demoTable() {
  view.sync(
    {
      n: 5,
      round: 1,
      rounds: ROUNDS,
      phase: 'play',
      turn: 2,
      top: null,
      trick: [
        { seat: 1, cards: [7, 7], rank: 7 },
        { seat: 2, cards: [4, 0], rank: 4 },
        { seat: 3, cards: [1, 1], rank: 1 },
      ],
      passed: [false, false, false, false, false],
      out: [],
      revo: false,
      seen: [],
      scores: [0, 0, 0, 0, 0],
      places: [-1, -1, -1, -1, -1],
      order: null,
      counts: [12, 9, 11, 7, 10],
      hand: null,
    },
    ['🐦 까치', '🐯 호랑이', '🦢 두루미', '🐢 거북', '🦌 사슴'].map((t) => ({ emoji: t.split(' ')[0], name: t.split(' ')[1] })),
    -1,
  );
}

async function boot() {
  if (new URLSearchParams(location.search).has('test')) {
    const r = runSelfTests();
    setTimeout(() => ui.toast(`자가 테스트 ${r.passed}/${r.total} 통과`, 4000), 1500);
  }
  await Promise.all([ensureFonts(), loadSheet()]);
  document.body.classList.add('pc-page');
  ui.$('#pc-rules').outerHTML = rulesHtml();
  view = new PCStage(document.getElementById('stage'));
  view.setQuality(shell.quality());
  demoTable();
  view.setTitleMode(true);
  lobby = new Lobby({
    game: 'palace-cards',
    title: '궁궐 카드 게임',
    audio,
    offline: false,
    onGameState: (s, first) => game.onState(s, first),
    onLeaveGame: () => toMenu(),
    onBack: () => toMenu(),
  });
  game = new PCGame(view, lobby, shell, audio);
  game.onMenu = () => toMenu();
  window.__palace = { stage: view, lobby, game, shell };
  shell.ready();
}

function toMenu() {
  tutorial?.finish(true);
  tutorial = null;
  lobby.leave();
  game.exit();
  demoTable();
  view.setTitleMode(true);
  shell.showMenu();
}

async function practice() {
  const bots = await ui.modal({
    title: '🤖 봇 몇 명과 할까요?',
    html: '<p>나 + 봇 = 4~6명이에요.</p>',
    buttons: [3, 4, 5].map((n) => ({ label: `${n}명`, value: n, primary: n === 3 })).concat([{ label: '취소', value: null }]),
  });
  if (!bots) return;
  const difficulty = await ui.modal({
    title: '🤖 봇 난이도',
    html: '<p>쉬운 봇은 낼 수 있는 가장 낮은 카드를 내요. 보통 봇은 손패를 묶음으로 나눠 계획하고, 어려운 봇은 나온 카드를 기억하고 언제 막고 언제 털지 계산해요.</p>',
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
    await lobby.practice('나', 3, 'easy');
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
    html: tutorial ? '<p>튜토리얼을 그만둘까요?</p>' : lobby.local ? '<p>이 게임을 그만두고 메뉴로 갈까요?</p>' : '<p>방에서 나갈까요? 내 자리는 봇이 이어서 해요.</p>',
    buttons: [
      { label: '메뉴로 나가기', value: 'exit' },
      { label: '계속하기', value: 'resume', primary: true },
    ],
  });
  if (choice === 'exit') toMenu();
}

boot().catch(bootFailed);
