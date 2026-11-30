// ===== 게임 모듈: 열셋 저울 (3~7인, 몰래 내고 받침대에 바위 놓기) =====
// SCRules(games/scale-thirteen/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 내기 단계는 모두 동시에 → actor()는 아직 안 낸 봇(또는 자리 비운 사람)을 하나씩 골라 줌. 놓기 단계는 차례인 사람
// 공개 전 남이 낸 카드·칩은 서버에만! view()는 publicView로 걸러서 내려보냄

registerGame('scale-thirteen', {
  title: '열셋 저울',
  minPlayers: 3,
  maxPlayers: 7,
  bots: [
    { name: '참새 봇', emoji: '🐤' },
    { name: '다람쥐 봇', emoji: '🐿️' },
    { name: '고슴도치 봇', emoji: '🦔' },
    { name: '판다 봇', emoji: '🐼' },
    { name: '오리 봇', emoji: '🦆' },
    { name: '수달 봇', emoji: '🦦' },
    { name: '여우 봇', emoji: '🦊' },
  ],

  config(room, req) {
    if (req.rounds === 7 || req.rounds === 14) room.scRounds = req.rounds;
  },

  reset(room) {
    room.st = null;
    room.scRounds = room.scRounds === 14 ? 14 : 7;
  },

  start(room) {
    // 첫 선 플레이어 = 방장(사용자) 자리
    const lead = Math.max(0, room.players.findIndex((p) => p.id === room.hostId));
    room.st = SCRules.newGame(room.players.length, { rounds: room.scRounds === 14 ? 14 : 7, lead });
    room.status = 'playing';
    pushEvent(room, { type: 'start', round: 1, rounds: room.st.rounds, lead });
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.st) fail('지금은 할 수 없어요.');
    const g = room.st;
    if (req.action === 'submit') scApply(room, () => SCRules.submit(g, seat, req.card, req.chip));
    else if (req.action === 'place') scApply(room, () => SCRules.place(g, seat, req.color));
    else if (req.action === 'pass') scApply(room, () => SCRules.pass(g, seat));
    else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    const g = room.st;
    if (room.status !== 'playing' || !g) return -1;
    if (g.phase === 'place') return g.turn;
    if (g.phase !== 'submit') return -1;
    const waiting = room.players.map((p, i) => i).filter((i) => !g.subs[i]);
    const bot = waiting.find((i) => room.players[i].bot);
    if (bot != null) return bot;
    const seen = seenMapFor(room);
    const away = waiting.find((i) => isAway(room, room.players[i], seen));
    return away != null ? away : waiting.length ? waiting[0] : -1;
  },
  botDelay(room) {
    const g = room.st;
    if (!g) return 900;
    if (g.phase === 'submit') return g.subs.every((x) => !x) ? 2600 : 600; // 라운드 첫 내기는 정리 연출 뒤
    return g.queue.length === g.n && g.stage === 'normal' ? 2400 : 900; // 공개 연출 뒤 첫 바위
  },
  botMove(room, seat) {
    const p = room.players[seat];
    scApply(room, () => SCRules.botStep(room.st, seat, p.bot ? p.difficulty : 'easy'));
  },

  playerView(room, p, i) {
    const g = room.st;
    return g ? { score: g.players[i].penalty } : {};
  },

  view(room, mySeat) {
    return { st: room.st ? SCRules.publicView(room.st, mySeat) : null, scRounds: room.scRounds === 14 ? 14 : 7 };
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
    room.resultText =
      '1위: ' +
      g.winners.map((s) => room.players[s].name).join(', ') +
      ' / ' +
      g.ranking.map((s) => `${g.ranks[s]}위 ${room.players[s].name} 벌점 ${g.players[s].penalty}${g.out[s] ? ' 탈락' : ''}`).join(', ');
  }
}
