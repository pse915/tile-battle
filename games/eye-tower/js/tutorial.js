// 눈썰미 탑 튜토리얼 (4단계): 쉬운 봇 1명, 그림 4개짜리 탑 쌓기를 펼쳐 놓고 짚어 줌 → 그대로 이어서 하기
import { TutorialRunner } from '../../../shared/tutorial-core.js';

export function startTutorial({ store, stage, onDone }) {
  const rect = (pile) => {
    if (!pile) return null;
    const p = pile.root.position.clone();
    const h = pile.size / 2;
    const a = stage.project(p.clone().set(p.x - h, 0, p.z - h));
    const b = stage.project(p.clone().set(p.x + h, 0, p.z + h));
    return new DOMRect(Math.min(a.x, b.x) - 6, Math.min(a.y, b.y) - 6, Math.abs(b.x - a.x) + 12, Math.abs(b.y - a.y) + 12);
  };
  const steps = [
    {
      title: '👀 눈썰미 탑에 온 걸 환영해요',
      html: '<p>어떤 카드 두 장을 골라도 <b>똑같은 그림이 꼭 하나</b>만 있어요. 그 그림을 누구보다 빨리 찾는 게임이에요!</p>',
    },
    {
      title: '가운데 탑',
      html: '<p>노란 테두리가 <b>가운데 탑</b>의 맨 위 카드예요.</p>',
      spot: () => rect(stage.piles.center),
    },
    {
      title: '내 카드',
      html: '<p>빨간 테두리가 <b>내 카드</b>예요. 탑 카드와 똑같은 그림을 찾아 <b>눌러요</b> (어느 카드에서 눌러도 돼요). 맞히면 내 카드가 탑 위로 올라가고, 다음 카드가 나와요.</p>',
      spot: () => rect(stage.piles.seats[0]),
    },
    {
      title: '틀리면 잠깐 멈춤',
      html: '<p>다른 그림을 누르면 <b>1.5초</b> 동안 못 눌러요. 내 카드를 <b>먼저 다 올리면</b> 승리! 쉬운 봇과 바로 해 봐요.</p>',
    },
  ];
  const t = new TutorialRunner({ steps, store, onDone });
  setTimeout(() => t.start(), 300);
  return t;
}
