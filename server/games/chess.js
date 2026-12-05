// ===== 게임 모듈: 체스 (2인) =====
// CHRules(games/chess/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌

registerGame('chess', {
  title: '체스',
  minPlayers: 2,
  maxPlayers: 2,
  bots: [
    { name: '기사 봇', emoji: '🐴' },
    { name: '성 봇', emoji: '🏰' },
  ],

  reset(room) {
    room.ch = null;
  },

  start(room) {
    room.ch = CHRules.newGame();
    room.status = 'playing';
    pushEvent(room, { type: 'start' });
  },

  act(room, seat, req) {
    if (room.status !== 'playing') fail('지금은 둘 수 없어요.');
    const color = seat + 1;
    if (req.action === 'move') {
      chMove(room, color, Number(req.from), Number(req.to), req.promo);
    } else if (req.action === 'resign') {
      CHRules.resign(room.ch, color);
      chEnd(room);
    } else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    return room.status === 'playing' && room.ch && !room.ch.over ? room.ch.turn - 1 : -1;
  },
  botDelay() {
    return 800;
  },
  botMove(room, seat) {
    const p = room.players[seat];
    const m = CHRules.bestMove(room.ch, p.bot ? p.difficulty : 'easy');
    if (m) chMove(room, seat + 1, m.from, m.to, m.promo);
  },

  playerView(room, p, i) {
    return { color: i + 1 };
  },

  view(room) {
    const g = room.ch;
    if (!g) return { ch: null };
    return {
      ch: {
        board: g.board,
        turn: g.turn,
        last: g.last,
        check: g.check,
        over: g.over,
        winner: g.winner,
        reason: g.reason,
        moves: g.moves,
        log: g.log.slice(-40),
        captured: g.captured,
        legal: g.over ? [] : CHRules.legalMoves(g).map((m) => [m.from, m.to, m.promo || '']),
      },
    };
  },
});

function chMove(room, color, from, to, promo) {
  let res;
  try {
    res = CHRules.play(room.ch, color, from, to, promo);
  } catch (e) {
    fail(e.message);
  }
  pushEvent(room, { type: 'move', color, from, to, san: res.san, captured: res.captured, check: res.check });
  if (res.over) chEnd(room);
}

function chEnd(room) {
  const g = room.ch;
  room.status = 'finished';
  room.resultText = (g.winner ? '승리: ' + room.players[g.winner - 1].name + ' (' + CHRules.COLOR_NAME[g.winner] + ')' : '무승부') + ' / ' + CHRules.REASON[g.reason];
  pushEvent(room, { type: 'end', winner: g.winner, reason: g.reason });
}
