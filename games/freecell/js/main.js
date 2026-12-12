// 프리셀 — 시작, 메뉴, 판 고르기 (혼자 하는 게임이라 서버 없이 브라우저에서만 돌아감)
import { createShell, bootFailed } from '../../../shared/shell.js';
import { ensureFonts } from '../../../shared/table3d.js';
import * as ui from '../../../shared/ui-core.js';
import { FreeCellStage } from './scene.js';
import { FreeCellGame, clockText, NO_STATS } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { deal, dailyNo, playable, MAX_DEAL, runSelfTests } from './rules.js';

const RULES = `
  <h3>목표</h3><p>오른쪽 위 <b>홈</b> 네 칸에 무늬별로 A부터 K까지 차례로 모두 올리면 끝이에요.</p>
  <h3>카드 옮기기</h3>
  <ul>
    <li><b>세로 줄</b>: 맨 아래 카드 위에 <b>색이 다르고 하나 작은</b> 카드를 놓아요. (예: ♠8 위에 ♥7이나 ♦7)</li>
    <li><b>프리셀</b> (왼쪽 위 네 칸): 아무 카드나 한 칸에 한 장씩 잠깐 맡겨요.</li>
    <li><b>빈 줄</b>: 어떤 카드든 놓을 수 있어요.</li>
    <li>홈에 올린 카드는 다시 내릴 수 없어요.</li>
  </ul>
  <h3>여러 장 한꺼번에</h3>
  <p>색이 번갈아 하나씩 작아지는 카드는 함께 옮겨요. 한 번에 <b>(빈 프리셀 + 1)장</b>까지, 빈 줄이 하나 있을 때마다 두 배예요.</p>
  <h3>조작</h3>
  <ul>
    <li>카드를 누르고 놓을 곳을 누르거나, 끌어다 놓아요.</li>
    <li>같은 카드를 <b>두 번 누르면</b> 홈으로, 안 되면 프리셀로 가요.</li>
    <li>더 쓸 일이 없는 카드는 홈으로 저절로 올라가요.</li>
    <li>키보드: Z 되돌리기, H 힌트</li>
  </ul>
  <h3>판 번호</h3><p>번호가 같으면 카드 배치도 똑같아요. 친구와 같은 번호로 시간을 겨뤄 보세요. <b>오늘의 판</b>은 모두에게 같은 판이에요.</p>`;

let stage;
let game;
let tutorial = null;

const shell = createShell({
  prefix: 'freecell:',
  title: '🃏 프리셀',
  kicker: '52장을 모두 펼쳐 놓고 푸는 카드 퍼즐',
  titleHtml: '프리셀',
  sub: '빈 칸 네 개로 길을 만들어요',
  startLabel: '카드 펼치기',
  loadingText: '카드 섞는 중…',
  menu: [
    { go: 'play', label: '🃏 시작하기', small: '새 판 또는 하던 판 이어서', primary: true },
    { go: 'daily', label: '📅 오늘의 판', small: '모두 같은 판으로 겨루기' },
    { go: 'number', label: '🔢 판 번호로 시작', small: `1~${MAX_DEAL}번` },
    { go: 'stats', label: '📊 내 기록', small: '푼 판, 가장 빠른 시간' },
  ],
  rulesHtml: RULES,
  audio,
  handlers: {
    play: () => play(),
    daily: () => daily(),
    number: () => byNumber(),
    stats: () => stats(),
    room: () => shell.showMenu(),
    tutorial: () => runTutorial(),
    pause: () => pause(),
    quality: (q) => stage.setQuality(q),
  },
});

const randomNo = () => playable(1 + Math.floor(Math.random() * MAX_DEAL));
const saved = () => shell.store.load('game', null);

async function boot() {
  if (new URLSearchParams(location.search).has('test')) {
    const r = runSelfTests();
    setTimeout(() => ui.toast(`자가 테스트 ${r.passed}/${r.total} 통과`, 4000), 1500);
  }
  await ensureFonts();
  stage = new FreeCellStage(document.getElementById('stage'));
  stage.setQuality(shell.quality());
  game = new FreeCellGame(stage, shell, audio);
  game.onMenu = () => toMenu();
  game.onNew = (now) => newGame(now);
  titleScene();
  window.__freecell = { stage, game, shell };
  shell.ready();
}

function titleScene() {
  stage.cards.forEach((m) => (m.visible = false));
  stage.layout(deal(1), { instant: true });
  stage.setTitleMode(true);
}

function toMenu() {
  tutorial = null;
  game.exit();
  titleScene();
  shell.showMenu();
}

/** 하던 판이 있으면 물어봄. 이어서 하면 true */
async function offerResume(note) {
  const s = saved();
  if (!s) return false;
  const v = await ui.modal({
    title: '하던 판이 있어요',
    html: `<p>${s.no}번 판, ${s.log.length}수, ${clockText(s.time)}</p><p class="note">${note}</p>`,
    buttons: [
      { label: '새로 시작', value: false },
      { label: '이어서 하기', value: true, primary: true },
    ],
  });
  if (v) game.start(s.no, s);
  return v;
}

async function play() {
  if (!(await offerResume('새로 시작하면 하던 판은 사라져요.'))) game.start(randomNo());
}

/** 정해진 번호로 시작: 그 번호를 하던 중이면 바로 이어서 */
async function startNo(no, name) {
  const s = saved();
  if (s?.no === no) game.start(no, s);
  else if (!(await offerResume(`${name} 시작하면 하던 판은 사라져요.`))) game.start(no);
}

const daily = () => startNo(dailyNo(), '오늘의 판을');

async function byNumber() {
  const no = await askNumber();
  if (no) startNo(no, `${no}번을`);
}

async function askNumber() {
  for (;;) {
    const done = ui.modal({
      title: '🔢 판 번호로 시작',
      html: `<div class="field"><label for="fc-no">번호 (1~${MAX_DEAL})</label><input id="fc-no" class="fc-no" type="text" inputmode="numeric" maxlength="6" autocomplete="off" /></div><p class="note">번호가 같으면 언제나 똑같은 판이에요.</p>`,
      buttons: [
        { label: '취소', value: false },
        { label: '시작', value: true, primary: true },
      ],
    });
    const input = document.getElementById('fc-no');
    input.addEventListener('input', () => (input.value = input.value.replace(/[^0-9]/g, '')));
    input.addEventListener('keydown', (e) => e.key === 'Enter' && document.querySelector('#modal-actions .primary').click());
    input.focus({ preventScroll: true });
    if (!(await done)) return 0;
    const no = Number(input.value);
    if (no < 1 || no > MAX_DEAL) ui.toast(`1부터 ${MAX_DEAL}까지 넣어 주세요.`);
    else if (playable(no) !== no) ui.toast('풀 수 없다고 알려진 판이에요. 다른 번호를 넣어 주세요.', 2600);
    else return no;
  }
}

/** 게임 안에서 '새 판' */
async function newGame(now = false) {
  if (!now && game.log.length) {
    const ok = await ui.modal({
      title: '🃏 새 판',
      html: '<p>지금 판을 그만두고 새 판을 펼칠까요?</p>',
      buttons: [
        { label: '계속하기', value: false },
        { label: '새 판', value: true, primary: true },
      ],
    });
    if (!ok) return;
  }
  game.start(randomNo());
}

function stats() {
  const s = { ...NO_STATS, ...shell.store.load('stats', {}) };
  ui.modal({
    title: '📊 내 기록',
    html: s.won
      ? `<dl class="fc-result"><div><dt>푼 판</dt><dd>${s.won}판</dd></div><div><dt>가장 빠른 시간</dt><dd>${s.time ? clockText(s.time) : '없음'}</dd></div><div><dt>가장 적은 수</dt><dd>${s.moves ? s.moves + '수' : '없음'}</dd></div><div><dt>오늘의 판</dt><dd>${s.daily.length}번</dd></div></dl>
        <p class="note">${s.daily.includes(dailyNo()) ? '오늘의 판을 풀었어요!' : '오늘의 판은 아직이에요.'} 시간과 수 기록은 힌트를 쓰지 않은 판만 세요.</p>`
      : '<p>아직 푼 판이 없어요. 첫 판을 풀면 여기에 기록이 남아요.</p>',
  });
}

function runTutorial() {
  tutorial = startTutorial({
    store: shell.store,
    stage,
    game,
    onDone: () => {
      tutorial = null;
      // 하던 판이 있으면 덮어쓰지 않게 메뉴로
      if (saved()) toMenu();
      else game.start(randomNo());
    },
  });
}

async function pause() {
  if (tutorial) {
    tutorial.finish(true);
    return toMenu();
  }
  if (game.over) return;
  const choice = await ui.modal({
    title: '잠깐 멈춤',
    html: `<p>${game.no}번 판이에요. 메뉴로 나가도 하던 판은 저장돼요.</p>`,
    buttons: [
      { label: '메뉴로 나가기', value: 'exit' },
      { label: '계속하기', value: 'resume', primary: true },
    ],
  });
  if (choice === 'exit') toMenu();
}

boot().catch(bootFailed);
