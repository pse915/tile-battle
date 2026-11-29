// ===== 게임 모듈: 번개 광장 (2~6인 실시간) =====
// 대기방·채팅·기록만 여기서 맡고, 실시간 경기는 server/spark-ws.mjs(WebSocket)가 맡음
// 그래서 앱스크립트(짝수 방)에서는 경기를 못 하고, 집 서버(홀수 방)에서만 열림

registerGame('spark-arena', {
  title: '번개 광장',
  minPlayers: 2,
  maxPlayers: 6,
  bots: [
    { name: '도토리 봇', emoji: '🐿️' },
    { name: '솜사탕 봇', emoji: '🐑' },
    { name: '번개콩 봇', emoji: '🐞' },
    { name: '구름빵 봇', emoji: '🐻' },
    { name: '젤리곰 봇', emoji: '🐼' },
  ],
  reset(room) {
    room.sa = null;
  },
  start(room) {
    room.sa = { seed: Math.floor(Math.random() * 1e9), map: 'random' }; // 실제 맵은 spark-ws가 seed로 고름
    room.status = 'playing';
    pushEvent(room, { type: 'start' });
  },
  act() {
    fail('경기는 실시간 연결로 해요.');
  },
  actor() {
    return -1;
  },
  botMove() {},
  playerView(room, p, i) {
    return { team: i % 2 };
  },
  view(room) {
    return { sa: room.sa || null };
  },
});
