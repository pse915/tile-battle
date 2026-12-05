// 체스 튜토리얼 (4단계): 메뉴 위에서 말풍선으로 두는 법만 짚어 줌
import { TutorialRunner } from '../../../shared/tutorial-core.js';

export function startTutorial({ store, onDone }) {
  const steps = [
    { title: '♞ 체스에 온 걸 환영해요', html: '<p>상대 <b>킹</b>을 도망갈 곳 없이 몰아넣으면(<b>체크메이트</b>) 이겨요. <b>백</b>이 먼저 둬요.</p>' },
    { title: '말 고르고 옮기기', html: '<p>움직일 말을 누르면 갈 수 있는 칸에 <b>초록 점</b>이 나와요. 점을 누르면 이동! 상대 말이 있는 칸은 <b>초록 고리</b>로 보이고, 가면 잡아요.</p>' },
    { title: '체크!', html: '<p>내 킹 칸이 <b>빨갛게</b> 깜빡이면 체크예요. 킹을 피하거나, 막거나, 공격하는 말을 잡아야 해요. 그럴 수 없으면 체크메이트로 져요.</p>' },
    { title: '더 알아 두기', html: '<p>캐슬링(킹을 두 칸 옆으로), 앙파상, 폰 승진도 그대로 돼요. 자세한 건 <b>규칙</b>에서! 혼자라면 <b>🤖 봇과 연습</b>부터 해 봐요.</p>' },
  ];
  const t = new TutorialRunner({ steps, store, onDone });
  setTimeout(() => t.start(), 200);
  return t;
}
