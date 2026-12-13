// 스도쿠 튜토리얼: 4×4 작은 판에서 줄 채우기 → 상자 채우기 → 메모를 직접 해 봄
import { TutorialRunner } from '../../../shared/tutorial-core.js';

const ANSWER = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
const GIVEN = [1, 2, 3, 0, 0, 4, 0, 0, 0, 0, 0, 3, 4, 0, 0, 1];

export function startTutorial({ store, game, onDone }) {
  // 몇 칸을 채운 모습으로 차리기 (이전/다음을 눌러도 늘 같은 모습)
  const show = (cells = [], notes = {}) => () => {
    const v = GIVEN.slice();
    cells.forEach((i) => (v[i] = ANSWER[i]));
    game.onAct = null;
    game.guide = { cell: -1 };
    game.begin({ level: 'sprout', no: 0, n: 4, given: GIVEN, answer: ANSWER }, { v, notes: GIVEN.map((_, i) => notes[i] || 0) });
  };
  /** 그 칸에 정해진 숫자(들)를 넣을 때까지 기다림 */
  const wait = (cell, digits, note = false) => () => {
    game.guide = { cell, digits, note };
    game.tap(cell);
    return new Promise((done) => {
      game.onAct = () => {
        const ok = note ? game.notes[cell] === digits.reduce((a, d) => a | (1 << (d - 1)), 0) : game.v[cell] === digits[0];
        if (!ok) return;
        game.onAct = null;
        game.guide = { cell: -1 };
        done();
      };
    });
  };
  const steps = [
    {
      title: '🔢 스도쿠에 온 걸 환영해요',
      html: '<p>빈 칸에 알맞은 숫자를 끼우는 퍼즐이에요. 계산은 필요 없어요. 작은 4×4 판으로 익혀 볼까요?</p>',
      enter: show(),
    },
    {
      title: '가로줄에 한 번씩',
      html: '<p>가로줄마다 1, 2, 3, 4가 <b>한 번씩</b> 들어가요. 맨 윗줄에 빠진 숫자는 뭘까요? 노란 칸에 넣을 숫자를 눌러 보세요.</p>',
      enter: show(),
      task: wait(3, [4]),
    },
    {
      title: '상자에도 한 번씩',
      html: '<p>세로줄도, 2×2 <b>상자</b>도 마찬가지예요. 왼쪽 위 상자에 빠진 숫자를 눌러 보세요.</p>',
      enter: show([3]),
      task: wait(4, [3]),
    },
    {
      title: '헷갈리면 메모',
      html: '<p>이 칸은 <b>1</b>도 <b>2</b>도 될 수 있어요. <b>✏️ 메모</b>를 켜고 1과 2를 적어 두세요.</p>',
      enter: show([3, 4]),
      task: wait(6, [1, 2], true),
    },
    {
      title: '큰 판도 똑같아요',
      html: '<p>9×9 판은 줄과 3×3 상자마다 1부터 9까지예요. 막히면 <b>💡 힌트</b>가 어느 칸을 왜 채울 수 있는지 알려 줘요. 이제 진짜 문제를 풀어 볼까요?</p>',
      enter: show([3, 4], { 6: 3 }),
    },
  ];
  document.body.classList.add('sd-tutorial');
  const t = new TutorialRunner({
    steps,
    store,
    onDone: (skipped) => {
      document.body.classList.remove('sd-tutorial');
      game.onAct = null;
      onDone(skipped);
    },
  });
  t.start();
  return t;
}
