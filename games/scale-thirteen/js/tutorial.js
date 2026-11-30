// 열셋 저울 튜토리얼 (5단계): 쉬운 봇 2명과 진짜 판을 펼쳐 놓고 화면 곳곳을 짚어 줌. 언제든 건너뛰기 → 그대로 이어서 하기
import { TutorialRunner } from '../../../shared/tutorial-core.js';
import { $ } from '../../../shared/ui-core.js';

export function startTutorial({ store, onDone }) {
  const steps = [
    {
      title: '⚖️ 열셋 저울에 온 걸 환영해요',
      html: '<p>7라운드 동안 <b>벌점을 가장 적게</b> 받으면 이겨요. 각자 숫자 카드 <b>0~6</b>과 색깔 칩(빨강2·초록2·파랑2·레인보우1)을 가지고 있어요.</p>',
    },
    {
      title: '몰래 제출',
      html: '<p>아래에서 <b>숫자 카드 1장</b>과 <b>칩 1개</b>를 골라 <b>제출하기</b>. 모두 내면 칩 먼저, 그다음 숫자를 공개해요.</p>',
      spot: () => $('#sc-me'),
    },
    {
      title: '받침대에 바위 쌓기',
      html: '<p>숫자가 바위가 되어 <b>칩 색깔 받침대</b>에 올라가요. 합이 <b>13 이상</b>이 되면 <b>원래 있던 바위 개수만큼 벌점</b>! 원래 바위는 치우고 새 바위만 남아요.</p>',
      spot: () => $('#sc-stands'),
    },
    {
      title: '놓는 순서와 패스',
      html: '<p>레인보우 → 숫자 큰 사람 → 선부터 오른쪽 순서로 놓아요. 위험하면 <b>패스</b>로 한 번 미룰 수 있어요 (패스한 사람은 마지막에 역순으로).</p>',
      spot: () => $('#sc-strip'),
    },
    {
      title: '이제 직접 해 봐요!',
      html: '<p>🌈 레인보우는 놓는 순간 받침대를 눌러 색을 골라요. 마지막으로 벌점 받은 사람이 다음 선이 돼요. 쉬운 봇 둘과 이 판을 그대로 이어서 해 보세요.</p>',
    },
  ];
  const t = new TutorialRunner({ steps, store, onDone });
  setTimeout(() => t.start(), 400);
  return t;
}
