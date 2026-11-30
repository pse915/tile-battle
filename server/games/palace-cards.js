// ===== 게임 모듈: 궁궐 카드 게임 (4~6인, 손패 털기) =====
// PCRules(games/palace-cards/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 남의 손패, 머슴↔영의정이 주고받은 카드는 서버에만! view()는 publicView로 걸러서 내려보냄

registerGame('palace-cards', {
  title: '궁궐 카드 게임',
  minPlayers: 4,
  maxPlayers: 6,
  bots: [
    { name: '까치 봇', emoji: '🐦' },
    { name: '호랑이 봇', emoji: '🐯' },
    { name: '두루미 봇', emoji: '🦢' },
    { name: '거북 봇', emoji: '🐢' },
    { name: '사슴 봇', emoji: '🦌' },
    { name: '토끼 봇', emoji: '🐰' },
  ],

  reset(room) {
    room.pc = null;
  },

  start(room) {
    room.pc = PCRules.newGame(room.players.length);
    room.status = 'playing';
    pushEvent(room, { type: 'start', round: 1 });
    room.pc.startEvents.forEach((e) => pushEvent(room, e));
    delete room.pc.startEvents;
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.pc) fail('지금은 할 수 없어요.');
    const g = room.pc;
    if (req.action === 'play') pcApply(room, () => PCRules.play(g, seat, req.cards));
    else if (req.action === 'pass') pcApply(room, () => PCRules.pass(g, seat));
    else if (req.action === 'swapBack') pcApply(room, () => PCRules.swapBack(g, seat, req.cards));
    else if (req.action === 'revolt') pcApply(room, () => PCRules.declareRevolt(g, seat, !!req.yes));
    else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    const g = room.pc;
    if (room.status !== 'playing' || !g) return -1;
    return PCRules.actorOf(g);
  },
  botDelay(room) {
    const g = room.pc;
    if (!g) return 900;
    if (g.phase === 'swap' || g.phase === 'revolt') return 3200; // 판 끝 연출 + 카드 바꾸기·혁명 고르기
    if (!g.top) return 1300; // 묶음이 끝나 새로 시작: 더미 치우는 연출
    return 850;
  },
  botMove(room, seat) {
    const p = room.players[seat];
    pcApply(room, () => PCRules.botStep(room.pc, seat, p.bot ? p.difficulty : 'easy'));
  },

  playerView(room, p, i) {
    const g = room.pc;
    return g ? { score: g.scores[i] } : {};
  },

  view(room, mySeat) {
    return { pc: room.pc ? PCRules.publicView(room.pc, mySeat) : null };
  },
});

function pcApply(room, fn) {
  let evs;
  try {
    evs = fn();
  } catch (e) {
    fail(e.message);
  }
  const g = room.pc;
  evs.forEach((ev) => pushEvent(room, ev));
  if (g.phase === 'over' && room.status === 'playing') {
    room.status = 'finished';
    room.resultText = '승리: ' + g.winners.map((s) => room.players[s].name).join(', ') + ' / ' + g.ranking.map((s) => room.players[s].name + ' ' + g.scores[s] + '점').join(', ');
  }
}
