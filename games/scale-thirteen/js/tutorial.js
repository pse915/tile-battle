// 열셋 저울 튜토리얼 (5단계): 쉬운 봇 2명과 진짜 판을 펼쳐 놓고 화면 곳곳을 짚어 줌. 언제든 건너뛰기 → 그대로 이어서 하기
import { TutorialRunner } from '../../../shared/tutorial-core.js';
import { $ } from '../../../shared/ui-core.js';

export function startTutorial({ store, onDone }) {
  const steps = [
    {
      title: '⚖️ 열셋 저울에 온 걸 환영해요',
      html: '<p>모두 <b>1~13</b> 카드를 한 장씩 가지고 있어요. 13라운드 동안 한 장씩 내서 <b>점수</b>를 가장 많이 모으면 이겨요.</p>',
    },
    {
      title: '저울 무게',
      html: '<p>가운데 <b>무게 카드</b>가 이번 라운드에 걸린 점수예요. 합이 <b>13 이하</b>면 저울이 버텨서 가장 큰 수가 무게만큼 <b>얻고</b>, 넘으면 기울어져서 <b>잃어요</b>.</p>',
      spot: () => $('#sc-scale'),
    },
    {
      title: '몰래 한 장 내기',
      html: '<p>아래 내 카드에서 한 장을 누르고 <b>내기</b>. 다른 사람이 다 낼 때까지 뒷면으로만 보여요. 다 내면 <b>동시에 뒤집어요!</b></p>',
      spot: () => $('#sc-me'),
    },
    {
      title: '같은 수는 지워져요',
      html: '<p>둘 이상이 <b>같은 수</b>를 내면 그 카드들은 합에서도, 1등 다툼에서도 빠져요. 큰 수를 냈다가도 지워지면 안전!</p>',
      spot: () => $('#sc-seats'),
    },
    {
      title: '이제 직접 해 봐요!',
      html: '<p>사람마다 <b>남은 카드</b>가 작은 점으로 보여요. 큰 카드는 무게가 작을 때 버리는 게 좋아요. 쉬운 봇 둘과 이 판을 그대로 이어서 해 보세요.</p>',
      spot: () => $('#sc-seats'),
    },
  ];
  const t = new TutorialRunner({ steps, store, onDone });
  setTimeout(() => t.start(), 400);
  return t;
}
