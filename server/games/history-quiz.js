// ===== 게임 모듈: 역사왕중왕전-중학교 (1~30명, 4지선다 실시간 퀴즈) =====
// HQRules(games/history-quiz/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 시간으로 넘어가는 게임: core.js가 poll/watch 때 tick(room)을 불러 단계를 넘김 (봇 답도 이때 들어감)
// 속도 점수는 서버가 받은 시각 기준. 정답·남의 답은 문제가 끝나기 전에는 view에 넣지 않음

registerGame('history-quiz', {
  title: '역사왕중왕전-중학교',
  minPlayers: 1,
  maxPlayers: 30,
  bots: [
    { name: '선비 봇', emoji: '🧑‍🎓' },
    { name: '장군 봇', emoji: '🛡️' },
    { name: '화원 봇', emoji: '🎨' },
    { name: '의원 봇', emoji: '🌿' },
    { name: '상인 봇', emoji: '🪙' },
  ],

  config(room, req) {
    if (req.count != null && HQRules.COUNTS.indexOf(Number(req.count)) >= 0) room.hqCount = Number(req.count);
    if (req.era != null && HQRules.ERAS.indexOf(req.era) >= 0) room.hqEra = req.era;
    if (req.solo != null) room.hqSolo = !!req.solo;
  },

  reset(room) {
    room.hq = null;
    if (HQRules.COUNTS.indexOf(room.hqCount) < 0) room.hqCount = 10;
    if (HQRules.ERAS.indexOf(room.hqEra) < 0) room.hqEra = 'all';
    room.hqSolo = !!room.hqSolo;
  },

  start(room) {
    const solo = !!room.hqSolo && room.players.length === 1;
    room.hq = HQRules.newGame({
      n: room.players.length,
      count: room.hqCount,
      era: room.hqEra,
      solo,
      seed: Math.floor(Math.random() * 1e9) + 1,
      bots: room.players.map((p) => (p.bot ? p.difficulty || 'normal' : null)),
      now: Date.now(),
    });
    room.status = 'playing';
    pushEvent(room, { type: 'start', count: room.hq.count, era: room.hq.era, solo });
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.hq) fail('지금은 할 수 없어요.');
    const g = room.hq;
    const now = Date.now();
    if (req.action === 'answer') {
      const r = HQRules.answer(g, seat, Number(req.choice), now);
      if (!r.ok) fail(r.error);
    } else if (req.action === 'next') {
      HQRules.tick(g, now);
      if (!HQRules.soloNext(g, now)) fail('지금은 넘어갈 수 없어요.');
    } else fail('알 수 없는 요청이에요.');
    hqAfter(room);
  },

  /** 시간이 되어 넘길 일이 있는지 (잠금 없이 가볍게) */
  due(room) {
    return room.status === 'playing' && !!room.hq && Date.now() >= HQRules.nextAt(room.hq);
  },

  /** 시간 흐른 만큼 진행 (core.js가 잠금 안에서 부름) */
  tick(room) {
    if (room.status !== 'playing' || !room.hq) return false;
    const changed = HQRules.tick(room.hq, Date.now());
    if (changed) hqAfter(room);
    return changed;
  },

  actor() {
    return -1; // 봇 답은 tick에서 들어감
  },
  botDelay() {
    return 1000;
  },
  botMove() {},

  view(room, seat) {
    return {
      hq: room.hq ? HQRules.publicView(room.hq, seat, Date.now()) : null,
      hqCount: room.hqCount,
      hqEra: room.hqEra,
      hqSolo: !!room.hqSolo,
      serverNow: Date.now(),
    };
  },

  playerView(room, p, i) {
    return { score: room.hq ? room.hq.scores[i] : 0 };
  },

  onLeave() {},
});

function hqAfter(room) {
  const g = room.hq;
  if (g.phase === 'over' && room.status === 'playing') {
    room.status = 'finished';
    const top = HQRules.ranking(g)[0];
    room.resultText = '1등: ' + room.players[top].name + ' (' + g.scores[top] + '점, ' + g.correct[top] + '/' + g.count + ')';
    pushEvent(room, { type: 'end', winner: top });
  }
}
