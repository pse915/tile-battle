// ===== 게임 모듈: 열셋 저울 (2~5인, 동시에 내기) =====
// STRules(games/scale-thirteen/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 모두가 동시에 내는 게임이라 '차례'가 따로 없음 → actor()는 아직 안 낸 봇(또는 자리 비운 사람)을 하나씩 골라 줌
// 이번 라운드에 남이 낸 카드와 앞으로 나올 무게는 서버에만! view()는 publicView로 걸러서 내려보냄

registerGame('scale-thirteen', {
  title: '열셋 저울',
  minPlayers: 2,
  maxPlayers: 5,
  bots: [
    { name: '참새 봇', emoji: '🐤' },
    { name: '다람쥐 봇', emoji: '🐿️' },
    { name: '고슴도치 봇', emoji: '🦔' },
    { name: '판다 봇', emoji: '🐼' },
    { name: '오리 봇', emoji: '🦆' },
  ],

  reset(room) {
    room.st = null;
  },

  start(room) {
    room.st = SCRules.newGame(room.players.length);
    room.status = 'playing';
    pushEvent(room, { type: 'start', round: 1 });
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.st) fail('지금은 할 수 없어요.');
    if (req.action !== 'play') fail('알 수 없는 요청이에요.');
    scApply(room, () => SCRules.play(room.st, seat, req.card));
  },

  actor(room) {
    const g = room.st;
    if (room.status !== 'playing' || !g || g.phase !== 'play') return -1;
    const waiting = room.players.map((p, i) => i).filter((i) => g.plays[i] == null);
    const bot = waiting.find((i) => room.players[i].bot);
    if (bot != null) return bot;
    const seen = seenMapFor(room);
    const away = waiting.find((i) => isAway(room, room.players[i], seen));
    return away != null ? away : waiting.length ? waiting[0] : -1;
  },
  botDelay(room) {
    // 라운드 첫 카드는 공개 연출이 끝날 때까지 조금 기다림
    const g = room.st;
    return g && g.plays.every((c) => c == null) ? 2800 : 700;
  },
  botMove(room, seat) {
    const p = room.players[seat];
    scApply(room, () => SCRules.botStep(room.st, seat, p.bot ? p.difficulty : 'easy'));
  },

  playerView(room, p, i) {
    const g = room.st;
    return g ? { score: g.players[i].score } : {};
  },

  view(room, mySeat) {
    return { st: room.st ? SCRules.publicView(room.st, mySeat) : null };
  },

});

function scApply(room, fn) {
  let evs;
  try {
    evs = fn();
  } catch (e) {
    fail(e.message);
  }
  const g = room.st;
  evs.forEach((ev) => pushEvent(room, ev));
  if (g.phase === 'over' && room.status === 'playing') {
    room.status = 'finished';
    room.resultText = '승리: ' + g.winners.map((s) => room.players[s].name).join(', ') + ' / ' + g.ranking.map((s) => room.players[s].name + ' ' + g.players[s].score + '점').join(', ');
  }
}
