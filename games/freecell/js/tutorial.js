// 프리셀 튜토리얼: 작은 판에서 쌓기 → 프리셀에 맡기기 → 홈에 올리기를 직접 해 봄
import { TutorialRunner } from '../../../shared/tutorial-core.js';
import { SUITS, RANKS, HOME, clone, move } from './rules.js';

const C = (s) => RANKS.indexOf(s.slice(1)) * 4 + SUITS.indexOf(s[0]);
const START = {
  cols: ['♣Q ♦J ♠K', '♠J ♣K ♥Q', '♦K ♦10 ♥J', '♥10 ♦Q ♣J', '♥K ♠Q ♣10', '♠10', '', ''].map((t) => (t ? t.split(' ').map(C) : [])),
  free: [-1, -1, -1, -1],
  home: [9, 9, 9, 9],
};

export function startTutorial({ store, game, stage, onDone }) {
  // 시작 판에서 몇 수를 둔 모습으로 차리기 (이전/다음을 눌러도 늘 같은 모습)
  const show = (...moves) => () => {
    const g = clone(START);
    moves.forEach((m) => move(g, ...m));
    game.onMove = null;
    game.startBoard(g);
  };
  // 정해진 수를 둘 때까지 기다림
  const wait = (ok, from, to) => () => {
    game.guide = ok;
    game.guideMarks = [from, to];
    stage.mark([from, to]);
    return new Promise((done) => {
      game.onMove = () => {
        game.onMove = null;
        game.guide = () => false;
        game.guideMarks = null;
        done();
      };
    });
  };
  const steps = [
    {
      title: '🃏 프리셀에 온 걸 환영해요',
      html: '<p>카드 52장이 <b>모두 펼쳐진 채</b> 시작하는 혼자 하는 퍼즐이에요. 운보다 생각! 거의 모든 판을 풀 수 있어요.</p>',
      enter: show(),
    },
    {
      title: '목표는 홈',
      html: '<p>오른쪽 위 네 칸이 <b>홈</b>이에요. 무늬마다 <b>A부터 K까지</b> 차례로 모두 올리면 끝! 지금은 9까지 올라간 연습 판이에요.</p>',
      enter: show(),
      spot: () => stage.rectOf(12, 15),
    },
    {
      title: '줄에 쌓기',
      html: '<p>세로 줄에는 <b>색을 번갈아, 하나 작은 수</b>를 놓아요. <b>♥Q</b>를 눌러 고르고 <b>♠K</b>를 눌러 보세요. 끌어다 놓아도 돼요.</p>',
      enter: show(),
      task: wait((m) => m.from === 1 && m.to === 0, 1, 0),
    },
    {
      title: '프리셀에 잠깐 맡기기',
      html: '<p>왼쪽 위 네 칸이 <b>프리셀</b>이에요. 아무 카드나 <b>한 장씩</b> 맡길 수 있어요. <b>♥J</b>를 <b>두 번 눌러</b> 맡겨 보세요.</p>',
      enter: show([1, 0, 1]),
      task: wait((m) => m.from === 2 && m.to >= 8 && m.to < HOME, 2, 8),
    },
    {
      title: '홈에 올리기',
      html: '<p>♦10이 나왔어요! 홈의 ♦ 자리가 9까지 찼으니 올릴 수 있어요. <b>♦10</b>도 <b>두 번 눌러</b> 보세요.</p>',
      enter: show([1, 0, 1], [2, 8, 1]),
      task: wait((m) => m.from === 2 && m.to === HOME, 2, 13),
    },
    {
      title: '여러 장 한꺼번에',
      html: '<p>색이 번갈아 이어진 카드는 함께 옮길 수 있어요. 비어 있는 프리셀과 빈 줄이 많을수록 <b>더 많이</b> 옮겨져요. 그러니 프리셀은 아껴 쓰세요!</p>',
      enter: show([1, 0, 1], [2, 8, 1], [2, HOME, 1]),
      spot: () => stage.rectOf(8, 11),
    },
    {
      title: '막히면 도움받기',
      html: '<p><b>되돌리기</b>는 몇 번이든 돼요. <b>힌트</b>는 끝까지 풀리는 길을 찾아 다음 수를 알려 줘요. 이제 진짜 판을 풀어 볼까요?</p>',
      enter: show([1, 0, 1], [2, 8, 1], [2, HOME, 1]),
      spot: () => document.querySelector('.fc-bar'),
    },
  ];
  const t = new TutorialRunner({
    steps,
    store,
    onDone: () => {
      game.onMove = null;
      onDone();
    },
  });
  t.start();
  return t;
}
