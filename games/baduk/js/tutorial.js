// 바둑 튜토리얼 (4단계): 메뉴 위에서 말풍선으로 기본만 짚어 줌
import { TutorialRunner } from '../../../shared/tutorial-core.js';

export function startTutorial({ store, onDone }) {
  const steps = [
    { title: '⚫ 바둑에 온 걸 환영해요 ⚪', html: '<p>번갈아 돌을 놓아 <b>집</b>을 더 많이 지으면 이겨요. 흑이 먼저, 백은 덤 6.5집을 받아요.</p>' },
    { title: '두기와 따내기', html: '<p>돌은 <b>선이 만나는 곳</b>에 둬요. 상대 돌의 위·아래·왼쪽·오른쪽을 모두 막으면 <b>따내요</b>! 처음엔 <b>9줄</b> 판이 좋아요.</p>' },
    { title: '못 두는 곳', html: '<p>둘러싸여 바로 잡히는 자리(<b>자충수</b>)와, 방금 따낸 한 점을 바로 되따내는 <b>패</b>(빨간 네모)에는 둘 수 없어요.</p>' },
    { title: '끝내기', html: '<p>더 둘 곳이 없으면 <b>✋ 쉼</b>. 둘 다 쉬면 계가: 죽은 돌을 눌러 표시하고 둘 다 <b>✅ 계가 확인</b>!</p>' },
  ];
  const t = new TutorialRunner({ steps, store, onDone });
  setTimeout(() => t.start(), 200);
  return t;
}
