// 스도쿠 — 시작, 메뉴, 문제 고르기 (혼자 하는 게임이라 서버 없이 브라우저에서만 돌아감)
import { createShell, bootFailed } from '../../../shared/shell.js';
import { ensureFonts } from '../../../shared/table3d.js';
import * as ui from '../../../shared/ui-core.js';
import { SudokuStage } from './scene.js';
import { SudokuGame, clockText, NO_STATS } from './game.js';
import { audio } from './audio.js';
import { startTutorial } from './tutorial.js';
import { LEVELS, levelOf, generate, dailyNo, DAILY_LEVEL, MAX_NO, runSelfTests } from './rules.js';

const RULES = `
  <h3>목표</h3><p>빈 칸을 모두 채워요. <b>가로줄, 세로줄, 굵은 상자</b>마다 1부터 9까지 숫자가 <b>한 번씩만</b> 들어가야 해요. (새싹은 1~4, 꼬마는 1~6)</p>
  <h3>조작</h3>
  <ul>
    <li>칸을 누르고 숫자를 눌러요. 같은 숫자를 한 번 더 누르면 빠져요.</li>
    <li>크림색은 처음부터 있던 숫자, <b>파란색</b>은 내가 놓은 숫자예요.</li>
    <li>줄이나 상자에서 겹친 숫자는 <b>빨간색에 밑줄</b>로 보여요.</li>
    <li>숫자 버튼 아래 작은 숫자는 더 놓아야 할 개수예요.</li>
  </ul>
  <h3>메모</h3><p>✏️ 메모를 켜고 숫자를 누르면 들어갈 만한 숫자를 작게 적어 둬요. 숫자를 놓으면 같은 줄과 상자의 메모에서 저절로 지워져요. ☰ 메뉴에서 빈 칸 메모를 한꺼번에 채울 수도 있어요.</p>
  <h3>힌트</h3><p>어느 칸을 <b>왜</b> 채울 수 있는지 알려 줘요. 모든 문제는 답이 하나뿐이고, 찍지 않고 생각만으로 풀 수 있어요.</p>
  <h3>문제 번호</h3><p>단계와 번호가 같으면 문제도 똑같아요. <b>오늘의 문제</b>는 모두에게 같은 문제예요.</p>
  <h3>키보드</h3><p>화살표로 칸 옮기기, 숫자 키로 놓기, N 메모, Backspace 지우기, Z 되돌리기, H 힌트</p>`;

let stage;
let game;
let tutorial = null;

const shell = createShell({
  prefix: 'sudoku:',
  title: '🔢 스도쿠',
  kicker: '줄마다 상자마다 숫자를 한 번씩',
  titleHtml: '스도쿠',
  sub: '4×4 새싹부터 9×9 달인까지',
  startLabel: '판 펼치기',
  loadingText: '숫자 조각 깎는 중…',
  menu: [
    { go: 'play', label: '🔢 시작하기', small: '단계 고르기 또는 하던 문제 이어서', primary: true },
    { go: 'daily', label: '📅 오늘의 문제', small: '모두 같은 문제로 겨루기' },
    { go: 'stats', label: '📊 내 기록', small: '단계마다 푼 문제, 가장 빠른 시간' },
  ],
  rulesHtml: RULES,
  audio,
  handlers: {
    play: () => play(),
    daily: () => daily(),
    stats: () => stats(),
    room: () => shell.showMenu(),
    tutorial: () => runTutorial(),
    pause: () => pause(),
    quality: (q) => stage.setQuality(q),
  },
});

const saved = () => shell.store.load('game', null);
const randomNo = () => 1 + Math.floor(Math.random() * MAX_NO);

async function boot() {
  if (new URLSearchParams(location.search).has('test')) {
    const r = runSelfTests();
    setTimeout(() => ui.toast(`자가 테스트 ${r.passed}/${r.total} 통과`, 4000), 1500);
  }
  await ensureFonts();
  stage = new SudokuStage(document.getElementById('stage'));
  stage.setQuality(shell.quality());
  game = new SudokuGame(stage, shell, audio);
  game.onMenu = () => toMenu();
  game.onNew = (level) => open(level, randomNo());
  titleScene();
  window.__sudoku = { stage, game, shell };
  shell.ready();
}

function titleScene() {
  const p = generate('easy', 1);
  stage.useBoard(9);
  stage.paint({ v: p.given, given: p.given, notes: p.given.map(() => 0) }, { instant: true });
  stage.setTitleMode(true);
}

function toMenu() {
  tutorial = null;
  game.exit();
  titleScene();
  shell.showMenu();
}

// ---------- 문제 만들기 ----------
let worker = null;
function make(level, no) {
  return new Promise((resolve) => {
    const direct = () => setTimeout(() => resolve(generate(level, no)), 30); // 워커를 못 쓰는 브라우저
    try {
      worker ||= new Worker(new URL('./maker.js', import.meta.url), { type: 'module' });
    } catch {
      return direct();
    }
    worker.onmessage = (e) => resolve(e.data);
    worker.onerror = () => {
      worker = null;
      direct();
    };
    worker.postMessage({ level, no });
  });
}

let making = false;
async function open(level, no) {
  if (making) return;
  making = true;
  const slow = setTimeout(() => ui.toast('문제를 만드는 중…', 1500), 300);
  const p = await make(level, no);
  clearTimeout(slow);
  making = false;
  if (!tutorial) game.start(p);
}

const nameOf = (s) => `${levelOf(s.p.level).name} ${s.p.no}번`;

/** 하던 문제가 있으면 물어봄. 이어서 하면 true */
async function offerResume() {
  const s = saved();
  if (!s) return false;
  const v = await ui.modal({
    title: '하던 문제가 있어요',
    html: `<p>${nameOf(s)}, ${clockText(s.time)}, 남은 칸 ${s.v.filter((d) => !d).length}</p><p class="note">새로 시작하면 하던 문제는 사라져요.</p>`,
    buttons: [
      { label: '새로 시작', value: false },
      { label: '이어서 하기', value: true, primary: true },
    ],
  });
  if (v) game.start(s.p, s);
  return v;
}

async function play() {
  if (!(await offerResume())) choose();
}

async function daily() {
  const no = dailyNo();
  const s = saved();
  if (s?.p.level === DAILY_LEVEL && s.p.no === no) game.start(s.p, s);
  else if (!(await offerResume())) open(DAILY_LEVEL, no);
}

/** 단계와 (원하면) 번호 고르기 */
async function choose() {
  for (;;) {
    const last = shell.store.load('level', 'easy');
    const done = ui.modal({
      title: '🔢 문제 고르기',
      html: `<fieldset class="field"><legend>단계</legend><div class="seg sd-levels">${LEVELS.map((l) => `<label><input type="radio" name="sd-level" value="${l.id}"${l.id === last ? ' checked' : ''} /><span>${l.name}<small>${l.desc}</small></span></label>`).join('')}</div></fieldset>
        <div class="field"><label for="sd-no">문제 번호 (비워 두면 아무 문제나)</label><input id="sd-no" class="sd-no" type="text" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="1~${MAX_NO}" /></div>`,
      buttons: [
        { label: '취소', value: false },
        { label: '시작', value: true, primary: true },
      ],
    });
    const input = document.getElementById('sd-no');
    input.addEventListener('input', () => (input.value = input.value.replace(/[^0-9]/g, '')));
    input.addEventListener('keydown', (e) => e.key === 'Enter' && document.querySelector('#modal-actions .primary').click());
    if (!(await done)) return;
    const level = document.querySelector('input[name="sd-level"]:checked').value;
    shell.store.save('level', level);
    if (input.value && !Number(input.value)) ui.toast(`번호는 1부터 ${MAX_NO}까지예요.`);
    else return open(level, Number(input.value) || randomNo());
  }
}

function stats() {
  const s = { ...NO_STATS, ...shell.store.load('stats', {}) };
  const rows = LEVELS.filter((l) => s.won[l.id]);
  ui.modal({
    title: '📊 내 기록',
    html: rows.length
      ? `<table class="sd-stats"><thead><tr><th>단계</th><th>푼 문제</th><th>가장 빠른 시간</th></tr></thead><tbody>${rows.map((l) => `<tr><th>${l.name}</th><td>${s.won[l.id]}개</td><td>${s.time[l.id] ? clockText(s.time[l.id]) : '없음'}</td></tr>`).join('')}</tbody></table>
        <p class="note">오늘의 문제는 지금까지 ${s.daily.length}번 풀었어요${s.daily.includes(dailyNo()) ? ' (오늘 것도 풀었어요!)' : ''}. 시간 기록은 힌트를 쓰지 않은 판만 세요.</p>`
      : '<p>아직 푼 문제가 없어요. 첫 문제를 풀면 여기에 기록이 남아요.</p>',
  });
}

function runTutorial() {
  tutorial = startTutorial({
    store: shell.store,
    stage,
    game,
    onDone: (skipped) => {
      toMenu();
      // 끝까지 봤고 하던 문제가 없으면 바로 고르기
      if (!skipped && !saved()) choose();
    },
  });
}

async function pause() {
  if (tutorial) return tutorial.finish(true);
  if (game.over) return;
  const choice = await ui.modal({
    title: '잠깐 멈춤',
    html: `<p>${game.title}이에요. 메뉴로 나가도 하던 문제는 저장돼요.</p>`,
    buttons: [
      { label: '메뉴로 나가기', value: 'exit' },
      { label: '처음부터', value: 'reset' },
      { label: '메모 모두 채우기', value: 'notes' },
      { label: '계속하기', value: 'resume', primary: true },
    ],
  });
  if (choice === 'exit') toMenu();
  else if (choice === 'notes') game.fillNotes();
  else if (choice === 'reset') {
    const ok = await ui.modal({
      title: '처음부터',
      html: '<p>놓은 숫자와 메모를 모두 지우고 처음부터 다시 풀까요?</p>',
      buttons: [
        { label: '계속하기', value: false },
        { label: '처음부터', value: true, primary: true },
      ],
    });
    if (ok) game.reset();
  }
}

boot().catch(bootFailed);
