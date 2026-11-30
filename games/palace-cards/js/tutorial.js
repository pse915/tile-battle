// 궁궐 카드 게임 튜토리얼 (5단계): 쉬운 봇 3명과 진짜 판을 펼쳐 놓고 짚어 줌. 언제든 건너뛰기 → 그대로 이어서 하기
import { TutorialRunner } from '../../../shared/tutorial-core.js';
import { $ } from '../../../shared/ui-core.js';

export function startTutorial({ store, onDone }) {
  const steps = [
    {
      title: '🏯 궁궐 카드 게임에 온 걸 환영해요',
      html: '<p>손패를 <b>먼저 다 털어 내면</b> 이겨요. 카드 숫자가 <b>작을수록 높은 단계</b>예요. 1 임금이 가장 높고 12 나무꾼이 가장 낮아요.</p>',
    },
    {
      title: '같은 단계끼리 내기',
      html: '<p>아래 내 손패를 톡 쳐서 <b>같은 숫자</b>를 골라요. 살짝 떠오르면 <b>내기</b>를 누르거나 가운데로 <b>끌어 올려요</b>. 👹 도깨비는 다른 카드와 섞으면 아무 숫자로나 쓰고, 혼자 내면 가장 낮은 카드예요.</p>',
      spot: () => $('#pc-actions'),
    },
    {
      title: '같은 장수, 더 높은 단계',
      html: '<p>앞사람이 2장을 냈으면 나도 <b>2장</b>을, <b>더 작은 숫자</b>로 내야 해요. 못 내거나 아끼고 싶으면 <b>넘기기</b>. 모두 넘기면 마지막에 낸 사람이 새로 시작해요.</p>',
      spot: () => $('#pc-pass'),
    },
    {
      title: '👹👹 반정',
      html: '<p>2판부터, 카드를 받았을 때 <b>머슴이 도깨비 2장</b>을 모두 가지고 있으면 <b>반정</b>! 모든 신분이 뒤집혀 머슴이 영의정이 되고, 그 판은 카드 바꾸기를 안 해요.</p>',
    },
    {
      title: '자리와 점수',
      html: '<p>털어 낸 순서대로 영의정 → … → 머슴. 다음 판엔 머슴이 좋은 카드 2장을 영의정에게 바쳐요. 4판 점수 합계로 우승! 이제 쉬운 봇들과 이어서 해 봐요.</p>',
      spot: () => $('#pc-scores'),
    },
  ];
  const t = new TutorialRunner({ steps, store, onDone });
  setTimeout(() => t.start(), 600);
  return t;
}
