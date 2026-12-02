// 우리학교여행 — 시작, 메뉴, 모드 연결
import { createShell, bootFailed } from '../../../shared/shell.js';
import { ensureFonts } from '../../../shared/table3d.js';
import { Lobby } from '../../../shared/lobby.js';
import { common } from '../../../shared/storage.js';
import * as ui from '../../../shared/ui-core.js';
import { SchoolStage } from './scene.js';
import { SchoolGame } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { runSelfTests, START_MONEY, SALARY, ROUND_CHOICES, TURN_CHOICES } from './rules.js';

const RULES = `
  <h3>목표</h3><p>우리 학교의 실(교실)을 사 모아 친구들에게 통행료를 받아요. 기본은 <b>한 명이라도 파산하면 게임 끝</b>! 그때 남은 사람 중 <b>총자산(현금+땅값+건물값) 1등</b>이 승리해요.</p><p>🏆 <b>최후의 1명 모드</b>: 파산한 사람은 빠지고 게임이 계속돼요. <b>마지막까지 남은 한 명</b>이 승리! (시작할 때 고를 수 있어요)</p>
  <h3>하는 법</h3>
  <ul>
    <li>모두 ${START_MONEY}만 원으로 시작. 주사위 2개를 굴려 시계 방향으로 가요. 더블이면 한 번 더 (세 번 연속이면 숙직실).</li>
    <li>🏫 교문을 지나거나 멈추면 용돈 ${SALARY}만 원.</li>
    <li>주인 없는 실 → 살지 말지 선택. 남의 실 → 통행료 자동.</li>
    <li>🚩 <b>첫 바퀴는 땅만</b> 살 수 있어요. 교문을 한 번 지나면 건물을 지을 수 있어요.</li>
    <li>🔨 내 실에 멈추거나 땅을 사면 <b>여러 단계를 한 번에</b> 지을 수 있어요 (체험관까지). 랜드마크는 체험관이 있을 때 지어요.</li>
    <li>👑 <b>독점 승리</b>: 판 한 줄의 땅을 모두 / 색 그룹 3개를 모두 / 명소 4곳을 모두 가지면 그 자리에서 승리!</li>
    <li>🎲 주사위를 굴리기 전에 <b>홀수 · 짝수 · 더블</b>을 노릴 수 있어요 (처음 나온 게 안 맞으면 한 번 더 굴려요).</li>
    <li>💸 굴리기 전에 내 칸을 눌러 건물이나 땅을 반값에 <b>골라 팔</b> 수 있어요.</li>
    <li>같은 층 같은 색 3칸을 모두 가지면 통행료 2배.</li>
    <li>내 실에 다시 멈추면 🎯 상징물 → 🗿 동상 → 🏛️ 체험관을 한 단계씩 지어요. 실마다 모양이 달라요 (예: 수학은 삼각형 → 수학자 동상 → 수학체험관).</li>
    <li>🏰 체험관 위에 4단계 <b>랜드마크</b>를 지으면 통행료가 크게 올라요 (짓는 값 두 배). 랜드마크는 인수할 수 없어요.</li>
    <li>🤝 <b>인수</b>: 남의 실에서 통행료를 낸 뒤, 땅값+건물값의 2배를 주인에게 내면 그 실을 건물째 가져올 수 있어요. 가져온 뒤 돈이 있으면 바로 한 단계 더 지을 수 있어요.</li>
    <li>⭐ 명소(교정 분수대·체력단련실·자기주도배움터·홈베이스)는 건물을 못 짓지만, <b>여러 곳 가질수록</b> 통행료가 그 수만큼 배로 올라요.</li>
    <li>돈이 모자라면 건물 → 땅 순으로 반값에 자동으로 팔아요. 그래도 못 내면 파산.</li>
  </ul>
  <h3>특별한 칸</h3>
  <ul>
    <li>🛏️ 숙직실: 3턴 쉬기. 더블이 나오거나 50만 원을 내면 바로 탈출.</li>
    <li>💝 복지실: 복지 기부함에 쌓인 돈을 모두 받아요.</li>
    <li>🛗 엘리베이터: 다음 차례에 원하는 칸으로 이동 (교문을 지나면 용돈).</li>
    <li>🪙 복지 기부함: 내 총자산의 10%를 내요 (최소 50만, 복지실에 쌓임).</li>
    <li>🎉 학교 축제: 내 실 하나를 골라 통행료 2배 (한 곳에만, 새로 열면 옮겨 가요).</li>
    <li>💌 행운 쪽지: 장학금, 급식 당번비, 통행료 면제권, 천사 카드, 숙직실 탈출권 등 20가지.</li>
  </ul>
  <h3>모드</h3>
  <ul>
    <li>🤖 봇과 연습: 봇 1~3명, 쉬움·보통·어려움 (인터넷 없이도 됨)</li>
    <li>👥 한 기기 여러 명: 2~4명이 패드 하나로 번갈아</li>
    <li>🌐 온라인 방: 코드로 친구와 각자 기기에서 (방장이 바퀴 수·턴 수 제한을 고를 수 있어요. 기본은 한 명이 파산할 때까지)</li>
  </ul>`;

let view;
let lobby;
let game;
let tutorial = null;

const shell = createShell({
  prefix: 'schooltrip:',
  title: '🏫 우리학교여행 🎲',
  kicker: '주사위 굴려 학교 한 바퀴',
  titleHtml: '우리<br />학교여행',
  sub: '1층부터 4층까지, 교실을 모아라!',
  startLabel: '교문 들어가기',
  loadingText: '복도를 청소하는 중…',
  menu: [
    { go: 'practice', label: '🤖 봇과 연습', small: '봇 1~3명 · 쉬움 · 보통 · 어려움', primary: true },
    { go: 'hotseat', label: '👥 한 기기 여러 명', small: '2~4명이 패드 하나로 번갈아' },
    { go: 'online', label: '🌐 온라인 방', small: '코드로 친구와 각자 기기에서' },
  ],
  rulesHtml: RULES,
  audio,
  handlers: {
    practice: () => practice(),
    hotseat: () => hotseat(),
    online: () => lobby.open(),
    room: (code) => lobby.open(code),
    tutorial: () => runTutorial(),
    pause: () => pause(),
    quality: (q) => view.setQuality(q),
  },
});

async function boot() {
  if (new URLSearchParams(location.search).has('test')) {
    const r = runSelfTests(300);
    setTimeout(() => ui.toast(`자가 테스트 ${r.passed}/${r.total} 통과`, 4000), 1500);
  }
  await ensureFonts();
  view = new SchoolStage(document.getElementById('stage'));
  view.setQuality(shell.quality());
  view.setPlayers(4);
  view.setTitleMode(true);
  lobby = new Lobby({
    game: 'school-trip',
    title: '우리학교여행',
    audio,
    onGameState: (s, first) => game.onState(s, first),
    onLeaveGame: () => toMenu(),
    onBack: () => toMenu(),
  });
  addLimitPicker();
  game = new SchoolGame(view, lobby, shell, audio);
  game.onMenu = () => toMenu();
  window.__schooltrip = { stage: view, lobby, game, shell };
  shell.ready();
}

/** 대기방: 방장이 바퀴 수 · 한 사람당 턴 수 고르기 (기본 '제한 없음' = 한 명이 파산할 때까지) */
function addLimitPicker() {
  const host = document.getElementById('lobby-host');
  if (!host) return;
  const row = (key, label, list, unit) =>
    `<div class="field st-limit"><label>${label}</label><div class="bot-row">${list
      .map((v) => `<button class="btn small" data-${key}="${v}">${v ? v + unit : '제한 없음'}</button>`)
      .join('')}</div></div>`;
  host.insertAdjacentHTML(
    'afterbegin',
    `<div class="field st-limit"><label>끝나는 방식</label><div class="bot-row"><button class="btn small" data-surv="0">한 명 파산하면 끝</button><button class="btn small" data-surv="1">🏆 최후의 1명까지</button></div></div>` +
    row('rounds', '바퀴 수 (끝나면 총자산 1등)', ROUND_CHOICES, '바퀴') + row('turns', '한 사람당 턴 수 (끝나면 총자산 1등)', TURN_CHOICES, '턴') + '<p class="note">바퀴·턴 둘 다 제한 없음이면 끝나는 방식대로 해요.</p>',
  );
  host.querySelectorAll('[data-rounds]').forEach((b) => b.addEventListener('click', () => lobby.send('config', { rounds: Number(b.dataset.rounds) })));
  host.querySelectorAll('[data-turns]').forEach((b) => b.addEventListener('click', () => lobby.send('config', { turns: Number(b.dataset.turns) })));
  host.querySelectorAll('[data-surv]').forEach((b) => b.addEventListener('click', () => lobby.send('config', { survival: b.dataset.surv === '1' })));
  const orig = lobby.renderLobby.bind(lobby);
  lobby.renderLobby = (s) => {
    orig(s);
    host.querySelectorAll('[data-rounds]').forEach((b) => b.classList.toggle('primary', Number(b.dataset.rounds) === (s.rounds || 0)));
    host.querySelectorAll('[data-turns]').forEach((b) => b.classList.toggle('primary', Number(b.dataset.turns) === (s.turns || 0)));
    host.querySelectorAll('[data-surv]').forEach((b) => b.classList.toggle('primary', (b.dataset.surv === '1') === !!s.survival));
  };
}


function toMenu() {
  lobby.leave();
  game.exit();
  tutorial = null;
  view.setPlayers(4);
  view.sync({ n: 4, players: [0, 1, 2, 3].map(() => ({ pos: 0, out: false })), own: new Array(40).fill(-1), lvl: new Array(40).fill(0), turn: -1, phase: 'over' });
  view.setTitleMode(true);
  shell.showMenu();
}

async function practice() {
  const bots = await ui.modal({
    title: '🤖 봇 몇 명과 할까요?',
    html: '<p>나는 <b>빨간 말(먼저)</b>이에요.</p>',
    buttons: [
      { label: '봇 1명', value: 1 },
      { label: '봇 2명', value: 2, primary: true },
      { label: '봇 3명', value: 3 },
      { label: '취소', value: null },
    ],
  });
  if (!bots) return;
  const difficulty = await ui.modal({
    title: '🤖 봇 난이도',
    html: '<p>쉬움 봇은 아무렇게나, 어려움 봇은 독점을 노리고 건물을 잘 지어요.</p>',
    buttons: [
      { label: '쉬움', value: 'easy' },
      { label: '보통', value: 'normal', primary: true },
      { label: '어려움', value: 'hard' },
      { label: '취소', value: null },
    ],
  });
  if (!difficulty) return;
  const survival = await askSurvival();
  if (survival == null) return;
  try {
    await lobby.practice(common.load('nick', '') || '나', bots, difficulty, { survival });
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
  }
}

async function hotseat() {
  const n = await ui.modal({
    title: '👥 몇 명이 할까요?',
    html: '<p>패드 하나로 차례대로 주사위를 굴려요.</p>',
    buttons: [
      { label: '2명', value: 2 },
      { label: '3명', value: 3, primary: true },
      { label: '4명', value: 4 },
      { label: '취소', value: null },
    ],
  });
  if (!n) return;
  const defaults = ['친구 A', '친구 B', '친구 C', '친구 D'];
  const names = await ui.modal({
    title: '이름 정하기',
    html: `<div class="st-names">${defaults
      .slice(0, n)
      .map((d, k) => `<label><span class="dot" style="background:${['#ff6b8a', '#4fa3ff', '#52c97a', '#ffb02e'][k]}"></span><input class="input" maxlength="8" id="st-name-${k}" value="${d}" /></label>`)
      .join('')}</div>`,
    buttons: [
      { label: '취소', value: null },
      { label: '시작!', value: 'go', primary: true },
    ],
  }).then((v) => (v ? defaults.slice(0, n).map((d, k) => (document.getElementById(`st-name-${k}`)?.value || '').trim() || d) : null));
  if (!names) return;
  const survival = n > 2 ? await askSurvival() : false;
  if (survival == null) return;
  try {
    await lobby.hotseat(names, { config: { survival } });
  } catch (err) {
    audio.error();
    ui.toast(err.message, 2600);
  }
}

/** 끝나는 방식: false = 한 명 파산하면 끝, true = 최후의 1명까지, null = 취소 */
function askSurvival() {
  return ui.modal({
    title: '🏁 언제 끝낼까요?',
    html: '<p><b>한 명 파산하면 끝</b>: 누가 파산하면 남은 사람 중 총자산 1등이 승리 (짧게).</p><p><b>최후의 1명까지</b>: 파산한 사람은 빠지고, 마지막까지 남은 한 명이 승리 (길게).</p>',
    buttons: [
      { label: '한 명 파산하면 끝', value: 'quick', primary: true },
      { label: '🏆 최후의 1명까지', value: 'surv' },
      { label: '취소', value: null },
    ],
  }).then((v) => (v == null ? null : v === 'surv'));
}

function runTutorial() {
  ui.showScreen(null);
  view.setPlayers(2);
  tutorial = startTutorial({
    view,
    store: shell.store,
    audio,
    shell,
    onDone: () => {
      tutorial = null;
      toMenu();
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
  if (choice !== 'exit') return;
  if (tutorial) tutorial.finish(true);
  else toMenu();
}

boot().catch(bootFailed);
