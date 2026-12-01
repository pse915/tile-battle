// 눈썰미 탑 — 시작, 메뉴, 모드 연결 (실시간이라 한 기기에서 봇과 하거나 혼자 기록 도전)
import { createShell, bootFailed } from '../../../shared/shell.js';
import { ensureFonts } from '../../../shared/table3d.js';
import { common } from '../../../shared/storage.js';
import * as ui from '../../../shared/ui-core.js';
import { TowerStage } from './scene.js';
import { TowerGame } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { runSelfTests, PENALTY } from './rules.js';

const RULES = `
  <h3>비밀</h3><p>카드마다 그림이 4·6·8개 있어요. <b>어떤 두 카드를 골라도 똑같은 그림은 딱 하나</b>! (그림 8개면 카드 57장, 그림 57가지)</p>
  <h3>하는 법</h3>
  <ul>
    <li>3, 2, 1 신호가 끝나면 두 카드에 함께 있는 그림을 찾아 <b>눌러요</b>. 같은 그림이면 어느 카드에서 눌러도 돼요.</li>
    <li>그림은 카드마다 크기와 방향이 달라요. 크기·방향이 달라도 같은 그림이에요.</li>
    <li>❌ 다른 그림을 누르면 <b>${PENALTY}초</b> 동안 못 눌러요.</li>
  </ul>
  <h3>놀이 방법 3가지</h3>
  <ul>
    <li>🗼 <b>탑 쌓기</b>: 가운데 탑 카드와 <b>내 카드</b>의 같은 그림을 찾으면 내 카드를 탑 위로 올려요. 내 카드를 <b>먼저 다 올리면</b> 승리.</li>
    <li>🪣 <b>샘물 뜨기</b>: 가운데 카드와 <b>내 카드</b>의 같은 그림을 찾으면 가운데 카드를 가져와 내 더미 위에 놓아요 (새 내 카드). 가운데가 비면 <b>가장 많이 모은 사람</b> 승리.</li>
    <li>🎁 <b>선물 보내기</b>: 가운데 카드와 <b>친구 카드</b>의 같은 그림을 찾으면 가운데 카드를 그 친구에게 보내요. 가운데가 비면 <b>가장 적게 가진 사람</b> 승리.</li>
  </ul>
  <h3>모드</h3>
  <ul>
    <li>🤖 봇과 연습: 봇 1~3명, 쉬움·보통·어려움, 그림 4·6·8개 (인터넷 없이도 됨)</li>
    <li>⏱ 혼자 기록 도전: 카드 15장을 탑에 다 올리는 시간 재기</li>
  </ul>`;

let stage;
let game;
let tutorial = null;
const pref = { mode: 'tower', bots: 2, difficulty: 'normal', size: 8 };
const nick = () => common.load('nick', '') || '나';

const shell = createShell({
  prefix: 'eyetower:',
  title: '👀 눈썰미 탑 🗼',
  kicker: '두 카드에 똑같은 그림은 딱 하나!',
  titleHtml: '눈썰미<br />탑',
  sub: '누구보다 빨리 찾아서 탑을 쌓아라',
  startLabel: '눈 크게 뜨기',
  loadingText: '카드에 그림 그리는 중…',
  menu: [
    { go: 'practice', label: '🤖 봇과 연습', small: '탑 쌓기 · 샘물 뜨기 · 선물 보내기', primary: true },
    { go: 'solo', label: '⏱ 혼자 기록 도전', small: '15장 다 올리는 시간 재기' },
  ],
  rulesHtml: RULES,
  audio,
  handlers: {
    practice: () => practice(),
    solo: () => solo(),
    room: () => shell.showMenu(),
    tutorial: () => runTutorial(),
    pause: () => pause(),
    quality: (q) => stage.setQuality(q),
  },
});

async function boot() {
  if (new URLSearchParams(location.search).has('test')) {
    const r = runSelfTests(150);
    setTimeout(() => ui.toast(`자가 테스트 ${r.passed}/${r.total} 통과`, 4000), 1500);
  }
  Object.assign(pref, shell.store.load('pref', {}));
  await ensureFonts();
  stage = new TowerStage(document.getElementById('stage'));
  stage.setQuality(shell.quality());
  game = new TowerGame(stage, shell, audio);
  game.onMenu = () => toMenu();
  titleScene();
  window.__eyetower = { stage, game, shell };
  shell.ready();
}

/** 타이틀·메뉴 뒤 배경: 카드 탑이 빙글빙글 */
function titleScene() {
  stage.setup(3, 0, 'tower');
  stage.sync({ center: [[0, 12, 20, 33, 44, 49, 51, 55]], piles: [[[1, 13, 21, 34, 40, 45, 50, 56]], [[2, 14, 22, 35]], [[3, 15, 23, 36]]] });
  stage.setTitleMode(true);
}

function toMenu() {
  tutorial = null;
  shell.tutorialActive = false;
  game.exit();
  titleScene();
  shell.showMenu();
}

const seg = (name, list, cur) =>
  `<div class="seg et-seg">${list.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"${String(v) === String(cur) ? ' checked' : ''} /><span>${t}</span></label>`).join('')}</div>`;

async function practice() {
  const v = await ui
    .modal({
      title: '🤖 봇과 연습',
      html: `
      <fieldset class="field"><legend>놀이 방법</legend>${seg('et-mode', [['tower', '🗼 탑 쌓기'], ['well', '🪣 샘물 뜨기'], ['gift', '🎁 선물 보내기']], pref.mode)}</fieldset>
      <fieldset class="field"><legend>봇 수</legend>${seg('et-bots', [[1, '1명'], [2, '2명'], [3, '3명']], pref.bots)}</fieldset>
      <fieldset class="field"><legend>봇 난이도</legend>${seg('et-diff', [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']], pref.difficulty)}</fieldset>
      <fieldset class="field"><legend>카드당 그림 수</legend>${seg('et-size', [[4, '4개 (쉬움)'], [6, '6개'], [8, '8개 (기본)']], pref.size)}</fieldset>`,
      buttons: [
        { label: '취소', value: null },
        { label: '시작!', value: 'go', primary: true },
      ],
    })
    .then((x) => {
      if (!x) return null;
      const r = (n) => document.querySelector(`input[name="${n}"]:checked`)?.value;
      return { mode: r('et-mode') || 'tower', bots: Number(r('et-bots') || 2), difficulty: r('et-diff') || 'normal', size: Number(r('et-size') || 8) };
    });
  if (!v) return;
  Object.assign(pref, v);
  shell.store.save('pref', pref);
  game.start({ ...pref, name: nick() });
}

async function solo() {
  const best = (s) => shell.store.load(`best:${s}`, 0);
  const size = await ui.modal({
    title: '⏱ 혼자 기록 도전',
    html: `<p>카드 15장을 탑에 다 올리는 시간을 재요. 틀리면 ${PENALTY}초 멈춤!</p><p class="note">최고 기록: ${[4, 6, 8].map((s) => `그림 ${s}개 ${best(s) ? best(s).toFixed(1) + '초' : '없음'}`).join(' / ')}</p>`,
    buttons: [
      { label: '그림 4개', value: 4 },
      { label: '그림 6개', value: 6 },
      { label: '그림 8개', value: 8, primary: true },
      { label: '취소', value: null },
    ],
  });
  if (!size) return;
  game.start({ mode: 'tower', solo: true, bots: 0, difficulty: 'normal', size, name: nick() });
}

function runTutorial() {
  let release;
  const hold = new Promise((r) => (release = r));
  shell.tutorialActive = true;
  game.start({ mode: 'tower', bots: 1, difficulty: 'easy', size: 4, hold, name: nick() });
  tutorial = startTutorial({
    store: shell.store,
    stage,
    onDone: () => {
      shell.tutorialActive = false;
      shell.store.save('tutorialDone', true);
      tutorial = null;
      release();
    },
  });
}

async function pause() {
  const was = game.running;
  game.running = false;
  const choice = await ui.modal({
    title: '잠깐 멈춤',
    html: '<p>이 판을 그만두고 메뉴로 갈까요?</p>',
    buttons: [
      { label: '메뉴로 나가기', value: 'exit' },
      { label: '계속하기', value: 'resume', primary: true },
    ],
  });
  if (choice === 'exit') {
    if (tutorial) tutorial.finish(true);
    return toMenu();
  }
  if (was && game.g && !game.g.over) game.running = true;
}

boot().catch(bootFailed);
