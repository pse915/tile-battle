// 역사왕중왕전 튜토리얼 (4단계): 메뉴 위에서 말풍선으로 진행 방법만 짚어 줌
import { TutorialRunner } from '../../../shared/tutorial-core.js';

export function startTutorial({ store, onDone }) {
  const steps = [
    {
      title: '👑 역사왕중왕전에 온 걸 환영해요',
      html: '<p>조선 <b>태조부터 철종까지</b> 왕과 그 시대를 다룬 4지선다 퀴즈예요. 많이, 그리고 <b>빨리</b> 맞힐수록 점수가 높아요.</p>',
    },
    {
      title: '문제 읽기 → 보기 누르기',
      html: '<p>문제가 나오면 <b>3초</b> 동안 읽어요. 보기 <b>▲ ◆ ● ■</b> 4개가 열리면 20초 안에 하나를 눌러요. <b>한 번 고르면 바꿀 수 없어요!</b></p>',
    },
    {
      title: '점수',
      html: '<p>정답 <b>500점</b> + 빨리 누를수록 최대 <b>500점</b> 더. 3연속으로 맞히면 문제마다 <b>+100점</b>. 정답이 나오면 해설도 꼭 읽어 봐요.</p>',
    },
    {
      title: '친구들과 하기',
      html: '<p><b>🌐 온라인 방</b>을 만들고 코드를 알려 주세요. 선생님은 대기방의 <b>📺 테이블 화면 링크</b>를 교실 TV에 열면 문제와 순위가 크게 나와요. 혼자라면 <b>🤖 봇과 연습</b>이나 <b>✏️ 혼자 풀기</b>!</p>',
    },
  ];
  const t = new TutorialRunner({ steps, store, onDone });
  setTimeout(() => t.start(), 200);
  return t;
}
