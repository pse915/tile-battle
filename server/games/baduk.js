// ===== 게임 모듈: 바둑 (2인) =====
// BDRules(games/baduk/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 흐름: 두기(play) → 둘 다 쉬면 사석 정리(score: 죽은 돌 눌러 표시, 둘 다 '확인') → 끝

registerGame('baduk', {
  title: '바둑',
  minPlayers: 2,
  maxPlayers: 2,
  bots: [
    { name: '거북 봇', emoji: '🐢' },
    { name: '두루미 봇', emoji: '🕊️' },
  ],

  config(room, req) {
    if (req.size != null && BDRules.SIZES.indexOf(Number(req.size)) >= 0) room.bdSize = Number(req.size);
  },

  reset(room) {
    room.bd = null;
    if (BDRules.SIZES.indexOf(room.bdSize) < 0) room.bdSize = 9;
  },

  start(room) {
    room.bd = BDRules.newGame(room.bdSize || 9);
    room.status = 'playing';
    pushEvent(room, { type: 'start' });
  },

  act(room, seat, req) {
    if (room.status !== 'playing') fail('지금은 둘 수 없어요.');
    const g = room.bd;
    const color = seat + 1;
    const a = req.action;
    try {
      if (a === 'place') bdPlay(room, color, Number(req.idx));
      else if (a === 'pass') bdPlay(room, color, -1);
      else if (a === 'resign') {
        BDRules.resign(g, color);
        bdEnd(room);
      } else if (a === 'dead') {
        BDRules.toggleDead(g, Number(req.idx));
        pushEvent(room, { type: 'dead', seat });
      } else if (a === 'agree') {
        BDRules.agree(g, color);
        pushEvent(room, { type: 'agree', seat });
        if (g.over) bdEnd(room);
      } else if (a === 'resume') {
        BDRules.resume(g);
        pushEvent(room, { type: 'resume', seat });
      } else fail('알 수 없는 요청이에요.');
    } catch (e) {
      fail(e.message);
    }
  },

  actor(room) {
    const g = room.bd;
    if (room.status !== 'playing' || !g || g.over) return -1;
    if (g.phase === 'play') return g.turn - 1;
    // 사석 정리: 아직 확인 안 한 봇(또는 자리 비운 사람)이 확인
    for (let i = 0; i < 2; i++) if (!g.agree[i + 1] && room.players[i] && room.players[i].bot) return i;
    for (let i = 0; i < 2; i++) if (!g.agree[i + 1]) return i;
    return -1;
  },
  botDelay(room) {
    return room.bd && room.bd.phase === 'score' ? 1200 : 700;
  },
  botMove(room, seat) {
    const g = room.bd;
    const p = room.players[seat];
    if (g.phase === 'score') {
      BDRules.agree(g, seat + 1);
      pushEvent(room, { type: 'agree', seat });
      if (g.over) bdEnd(room);
      return;
    }
    bdPlay(room, seat + 1, BDRules.bestMove(g, p.bot ? p.difficulty : 'easy'));
  },

  playerView(room, p, i) {
    return { color: i + 1, caps: room.bd ? room.bd.captures[i + 1] : 0 };
  },

  view(room) {
    const g = room.bd;
    if (!g) return { bd: null, bdSize: room.bdSize || 9 };
    const sc = g.phase !== 'play' ? BDRules.score(g) : null;
    return {
      bdSize: room.bdSize || 9,
      bd: {
        n: g.n,
        board: g.board,
        turn: g.turn,
        ko: g.ko,
        last: g.last,
        passes: g.passes,
        moves: g.moves,
        captures: g.captures,
        phase: g.phase,
        dead: g.dead,
        agree: g.agree,
        over: g.over,
        winner: g.winner,
        reason: g.reason,
        score: g.score || (sc ? { black: sc.black, white: sc.white } : null),
        area: sc ? sc.area : null,
      },
    };
  },
});

function bdPlay(room, color, idx) {
  let res;
  try {
    res = BDRules.play(room.bd, color, idx);
  } catch (e) {
    fail(e.message);
  }
  pushEvent(room, { type: res.pass ? 'pass' : 'place', color, idx, captured: res.captured.length });
}

function bdEnd(room) {
  const g = room.bd;
  room.status = 'finished';
  const w = room.players[g.winner - 1];
  room.resultText =
    g.reason === 'resign'
      ? '승리: ' + w.name + ' (' + BDRules.COLOR_NAME[g.winner] + ', 상대 기권)'
      : '흑 ' + g.score.black + ' : 백 ' + g.score.white + ' / 승리: ' + w.name + ' (' + BDRules.COLOR_NAME[g.winner] + ' ' + Math.abs(g.score.black - g.score.white) + '집)';
  pushEvent(room, { type: 'end', winner: g.winner, reason: g.reason });
}
