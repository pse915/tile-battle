// ⚠️ 자동 생성 파일입니다. 직접 고치지 말고 tools/build-gs.mjs를 다시 실행하세요.
// 학교 게임 모음 — 공용 온라인 대기방 서버 (Google Apps Script)
// 포함된 게임: tile-battle, deep-sea, flip-duel, color-rush, code-breaker, number-garden, lunch-five, school-trip, one-card, gem-workshop, scale-thirteen, palace-cards, spark-arena, history-quiz, chess, baduk, seorabeol-gp
// 설정 방법은 README.md의 '온라인 대기방 설정'을 보세요.

// ==================== server/core.js ====================
// ===== 공용 온라인 대기방 서버 (Google Apps Script 웹 앱) =====
// 방 만들기·참여·나가기, 4자리 코드, 방장, 봇, 폴링, 자리 비움 처리를 맡고
// 실제 규칙은 server/games/*.js 의 게임 모듈이 처리합니다.
// tools/build-gs.mjs가 이 파일과 게임 모듈을 합쳐 server/Code.gs로 만듭니다.

// 방 기록을 남길 구글 시트 ID (주소의 /d/와 /edit 사이). 시트에서 연 스크립트라면 비워 둬도 됨
const SHEET_ID = '';
const ROOM_TTL = 21600; // 방 상태 보관 시간(초): 6시간
const AWAY_SEC = 45; // 이 시간 동안 소식이 없으면 '자리 비움' → 봇이 대신 둠
const AWAY_MOVE_MS = 3000;
const MAX_EVENTS = 80;
const DEFAULT_GAME = 'tile-battle'; // game 필드가 없는 예전 클라이언트용
const HUMAN_EMOJI = ['🙂', '😎', '🤓', '😺', '🐥', '🦄'];
const DEFAULT_BOTS = [
  { name: '토끼 봇', emoji: '🐰' },
  { name: '곰 봇', emoji: '🐻' },
  { name: '여우 봇', emoji: '🦊' },
  { name: '펭귄 봇', emoji: '🐧' },
  { name: '고양이 봇', emoji: '🐱' },
];

/**
 * 게임 모듈 등록. 모듈 인터페이스:
 *  title, minPlayers, maxPlayers, bots?            기본 정보
 *  config(room, req)                               대기방 설정 (선택)
 *  start(room)                                     게임 시작: room.status = 'playing'
 *  act(room, seat, req)                            그 밖의 요청 (내기, 뒤집기 …)
 *  actor(room) → seat | -1                         지금 대신 둘 필요가 있는 사람
 *  botDelay(room) → ms                             봇이 생각하는 시간
 *  botMove(room, seat)                             봇 / 자리 비운 사람 대신 두기
 *  view(room, seat) → {}                           참가자 한 명에게 보낼 상태 (숨김 정보 주의!)
 *  playerView(room, p, i) → {}                     공개해도 되는 참가자별 정보
 *  reset(room)                                     대기방으로 돌아갈 때 정리
 *  onLeave(room, p)                                게임 중에 나갔을 때 (선택)
 */
const GAMES = {};
function registerGame(id, mod) {
  GAMES[id] = mod;
}
function gameOf(room) {
  return GAMES[room.game] || fail('알 수 없는 게임이에요.');
}
/** 지금 방에서 규칙을 맡는 모듈: 오프라인 테이블 모드면 공용 엔진(server/offline-table.js) */
function modOf(room) {
  const g = gameOf(room);
  if (room.mode !== 'offline' || !g.offline) return g;
  if (!g.offlineMod) g.offlineMod = offlineModule(g);
  return g.offlineMod;
}

function doGet() {
  return toJson({ ok: true, service: 'school-games', games: Object.keys(GAMES), time: Date.now() });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return toJson({ ok: false, error: '잘못된 요청이에요.' });
  }
  try {
    return toJson(handleRequest(req));
  } catch (err) {
    return toJson({ ok: false, error: String((err && err.message) || err) });
  }
}

function toJson(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- 저장소 ----------
function roomCache() {
  return CacheService.getScriptCache();
}
function loadRoom(code) {
  const raw = roomCache().get('room_' + code);
  if (!raw) return null;
  const room = JSON.parse(raw);
  if (!room.game) room.game = DEFAULT_GAME; // 업데이트 전에 만들어진 방
  return room;
}
function saveRoom(room) {
  room.version++;
  roomCache().put('room_' + room.code, JSON.stringify(room), ROOM_TTL);
}
function deleteRoom(code) {
  roomCache().remove('room_' + code);
}
function markSeen(code, pid) {
  roomCache().put('seen_' + code + '_' + pid, '1', AWAY_SEC);
}
function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
function fail(msg) {
  throw new Error(msg);
}
function newId() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 16);
}
function cleanName(name) {
  return String(name || '').replace(/[<>]/g, '').trim().slice(0, 8) || '친구';
}
function pushEvent(room, ev) {
  ev.seq = ++room.seq;
  room.events.push(ev);
  while (room.events.length > MAX_EVENTS) room.events.shift();
}

/** 시트에 방 기록 남기기 (시트를 못 열면 조용히 건너뜀) */
function logRoom(room, event, detail) {
  try {
    if (typeof SpreadsheetApp === 'undefined') return;
    const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return;
    const sh = ss.getSheetByName('방 기록') || ss.insertSheet('방 기록');
    if (sh.getLastRow() === 0) sh.appendRow(['시간', '방 코드', '게임', '일', '참가자', '내용']);
    sh.appendRow([new Date(), "'" + room.code, gameOf(room).title, event, room.players.map((p) => (p.bot ? '🤖' : '') + p.name).join(', '), detail || '']);
  } catch (err) {
    /* 기록 실패는 게임에 영향 없음 */
  }
}

/** 관리자: 방 기록 읽기. 비밀번호는 서버 설정(ADMIN_PASSWORD)에만 둠 */
function adminPassword() {
  if (typeof ADMIN_PASSWORD !== 'undefined' && ADMIN_PASSWORD) return String(ADMIN_PASSWORD);
  try {
    if (typeof PropertiesService !== 'undefined') return PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD') || '';
  } catch (err) {}
  return '';
}
function adminLog(req) {
  const pw = adminPassword();
  if (!pw) fail('서버에 관리자 비밀번호가 설정되지 않았어요.');
  if (String(req.password || '') !== pw) fail('비밀번호가 틀렸어요.');
  if (typeof SpreadsheetApp === 'undefined') return { ok: true, rows: [] };
  const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss && ss.getSheetByName('방 기록');
  const last = sh ? sh.getLastRow() : 0;
  if (last < 2) return { ok: true, rows: [] };
  const limit = Math.min(Number(req.limit) || 3000, 10000);
  const first = Math.max(2, last - limit + 1);
  const values = sh.getRange(first, 1, last - first + 1, 6).getValues();
  const rows = values.map((r) => [r[0] instanceof Date ? r[0].toISOString() : String(r[0]), String(r[1]).replace(/^'/, ''), String(r[2]), String(r[3]), String(r[4]), String(r[5])]);
  return { ok: true, rows: rows };
}

// ---------- 채팅 ----------
// 메시지는 room.chat에 따로 보관 (게임 이벤트 80개에 밀려 사라지지 않게). poll 응답에 같이 실려 감
const CHAT_MAX = 50;
const CHAT_LEN = 60;
const CHAT_GAP_MS = 2000;
// 욕설·비속어 (글자 사이에 띄어쓰기·숫자·기호를 끼워도 걸림)
const CHAT_BAD = ['씨발', '시발', '씨바', '시바', '씹', 'ㅅㅂ', 'ㅆㅂ', 'ㅅㅂㄹㅁ', '병신', '븅신', '빙신', 'ㅂㅅ', '개새끼', '개새', '쌔끼', 'ㅅㄲ', '좆', 'ㅈ같', '존나', '졸라', 'ㅈㄴ', '지랄', 'ㅈㄹ', '미친놈', '미친년', '미친새', '닥쳐', '꺼져', '엠창', '느금', '니애미', '니엄마', '썅', '염병', '등신', '찐따', '장애인', 'fuck', 'shit', 'bitch', 'asshole'];
const CHAT_SEP = '[\\s\\d.,_\\-~!*^ㆍ·]*';
const CHAT_BAD_RE = new RegExp(CHAT_BAD.map((w) => w.split('').join(CHAT_SEP)).join('|'), 'gi');
const CHAT_PHONE_RE = /(01[016789]|0\d{1,2})[\s.\-]*\d{3,4}[\s.\-]*\d{4}/;
const CHAT_LINK_RE = /(https?:|www\.|[a-z0-9-]+\.(com|net|org|kr|io|gg|me|ly|xyz|co)\b|@[a-z0-9_]{3,}|카톡\s*아이디|오픈\s*채팅|인스타)/i;

function cleanChat(text) {
  let t = String(text || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) fail('보낼 말을 적어 주세요.');
  if (t.length > CHAT_LEN) fail('채팅은 ' + CHAT_LEN + '자까지 보낼 수 있어요.');
  if (CHAT_PHONE_RE.test(t)) fail('전화번호는 채팅으로 보낼 수 없어요.');
  if (CHAT_LINK_RE.test(t)) fail('링크나 연락처 아이디는 채팅으로 보낼 수 없어요.');
  return t.replace(CHAT_BAD_RE, (m) => m.replace(/\S/g, '＊'));
}
function postChat(room, me, text) {
  if ((room.chatMuted || []).indexOf(me.id) >= 0) fail('방장이 채팅을 꺼 두었어요.');
  const now = Date.now();
  room.chatAt = room.chatAt || {};
  if (now - (room.chatAt[me.id] || 0) < CHAT_GAP_MS) fail('천천히! 2초에 한 번씩 보낼 수 있어요.');
  const t = cleanChat(text);
  room.chatAt[me.id] = now;
  room.chatSeq = (room.chatSeq || 0) + 1;
  room.chat = room.chat || [];
  room.chat.push({ type: 'chat', id: room.chatSeq, pid: me.id, name: me.name, text: t, t: now });
  while (room.chat.length > CHAT_MAX) room.chat.shift();
  logRoom(room, '채팅', me.name + ': ' + t);
}
function muteChat(room, target, mute) {
  const p = room.players.find((x) => x.id === target);
  if (!p || p.bot) fail('그런 참가자가 없어요.');
  if (p.id === room.hostId) fail('방장은 음소거할 수 없어요.');
  const list = (room.chatMuted || []).filter((id) => id !== p.id);
  if (mute) list.push(p.id);
  room.chatMuted = list;
}

// ---------- 요청 처리 ----------
function handleRequest(req) {
  const action = req.action;
  if (action === 'create') return withLock(() => createRoom(req));
  if (action === 'adminLog') return adminLog(req);
  const code = String(req.code || '').trim();
  if (!/^[0-9]{4}$/.test(code)) fail('방 코드는 숫자 4자리예요.');
  if (action === 'lookup') return lookupRoom(code);
  if (action === 'join') return withLock(() => joinRoom(code, req));
  if (action === 'poll') return pollRoom(code, req);
  if (action === 'watch') return watchRoom(code, req);

  return withLock(() => {
    const room = loadRoom(code);
    if (!room) fail('방이 사라졌어요. 새로 만들어 주세요.');
    const me = room.players.find((p) => p.id === req.pid);
    if (!me) fail('이 방의 참가자가 아니에요.');
    markSeen(code, me.id);
    const g = modOf(room);
    const isHost = room.hostId === me.id;
    const hostOnly = () => isHost || fail('방장만 할 수 있어요.');
    switch (action) {
      case 'leave':
        if (leaveRoom(room, me)) return { ok: true, left: true };
        break;
      case 'addBot':
        hostOnly();
        addBot(room, req.difficulty);
        break;
      case 'removeBot':
        hostOnly();
        if (room.status !== 'lobby') fail('대기방에서만 뺄 수 있어요.');
        room.players = room.players.filter((p) => !(p.bot && p.id === req.botId));
        break;
      case 'config':
        hostOnly();
        if (room.status !== 'lobby') fail('대기방에서만 바꿀 수 있어요.');
        if (g.config) g.config(room, req);
        break;
      case 'start':
        hostOnly();
        if (room.status !== 'lobby') fail('이미 시작했어요.');
        if (room.players.length < g.minPlayers) fail(g.minPlayers + '명 이상 모여야 시작할 수 있어요. 봇을 넣어 보세요.');
        g.start(room);
        room.lastActionAt = Date.now();
        logRoom(room, '게임 시작');
        break;
      case 'chat':
        postChat(room, me, req.text);
        break;
      case 'chatMute':
        hostOnly();
        muteChat(room, req.target, !!req.mute);
        break;
      case 'lobby':
        hostOnly();
        if (room.status === 'playing' && room.mode !== 'offline') fail('게임 중에는 대기방으로 갈 수 없어요.');
        room.players = room.players.filter((p) => !p.left);
        g.reset(room);
        room.status = 'lobby';
        pushEvent(room, { type: 'lobby' });
        break;
      default: {
        const wasPlaying = room.status === 'playing';
        g.act(room, room.players.indexOf(me), req, isHost);
        room.lastActionAt = Date.now();
        if (wasPlaying && room.status === 'finished' && room.resultText) logRoom(room, '게임 끝', room.resultText);
      }
    }
    saveRoom(room);
    return roomView(room, me.id);
  });
}

function createRoom(req) {
  const game = req.game || DEFAULT_GAME;
  if (!GAMES[game]) fail('알 수 없는 게임이에요.');
  let code = '';
  for (let i = 0; i < 30 && !code; i++) {
    // 끝자리: 집 서버(ROOM_CODE_ODD)는 홀수, 앱스크립트는 짝수 → 클라이언트가 코드로 서버를 찾음
    const odd = typeof ROOM_CODE_ODD !== 'undefined' && ROOM_CODE_ODD;
    const c = String(Math.floor(100 + Math.random() * 900) * 10 + Math.floor(Math.random() * 5) * 2 + (odd ? 1 : 0));
    if (!loadRoom(c)) code = c;
  }
  if (!code) fail('지금은 방을 만들 수 없어요. 잠시 뒤 다시 해 보세요.');
  const host = makePlayer(req.name, []);
  const room = {
    code,
    game,
    version: 0,
    created: Date.now(),
    status: 'lobby',
    mode: req.mode === 'offline' && GAMES[game].offline ? 'offline' : 'online',
    hostId: host.id,
    rounds: 5,
    players: [host],
    events: [],
    seq: 0,
  };
  modOf(room).reset(room);
  saveRoom(room);
  markSeen(code, host.id);
  logRoom(room, '방 만듦');
  return roomView(room, host.id);
}

function lookupRoom(code) {
  const room = loadRoom(code);
  if (!room) fail('그런 방이 없어요. 코드를 확인해 주세요.');
  return { ok: true, code, game: room.game, mode: room.mode || 'online', title: gameOf(room).title, status: room.status, count: room.players.length };
}

function makePlayer(name, players) {
  const used = players.map((p) => p.emoji);
  const names = players.map((p) => p.name);
  let n = cleanName(name);
  for (let k = 2; names.indexOf(n) >= 0; k++) n = cleanName(name).slice(0, 6) + k;
  return { id: newId(), name: n, emoji: HUMAN_EMOJI.find((e) => used.indexOf(e) < 0) || '🙂', bot: false };
}

function joinRoom(code, req) {
  const room = loadRoom(code);
  if (!room) fail('그런 방이 없어요. 코드를 확인해 주세요.');
  if (req.game && req.game !== room.game) fail('다른 게임의 방이에요. 첫 화면에서 코드를 넣어 보세요.');
  const again = req.pid && room.players.find((p) => p.id === req.pid && !p.left);
  if (again) {
    markSeen(code, again.id);
    return roomView(room, again.id);
  }
  const g = modOf(room);
  if (room.status !== 'lobby') fail('이미 게임이 시작된 방이에요.');
  if (room.players.length >= g.maxPlayers) fail('방이 가득 찼어요 (최대 ' + g.maxPlayers + '명).');
  const p = makePlayer(req.name, room.players);
  room.players.push(p);
  saveRoom(room);
  markSeen(code, p.id);
  return roomView(room, p.id);
}

/** true를 돌려주면 방이 없어진 것 */
function leaveRoom(room, me) {
  if (room.status === 'lobby') {
    room.players = room.players.filter((p) => p.id !== me.id);
  } else {
    // 게임 중에 나가면 봇이 대신 둠
    me.left = true;
    me.bot = true;
    me.difficulty = 'normal';
    me.name = me.name.slice(0, 6) + (room.mode === 'offline' ? '(나감)' : '(봇)');
    const g = modOf(room);
    if (g.onLeave) g.onLeave(room, me);
  }
  const humans = room.players.filter((p) => !p.bot);
  if (!humans.length) {
    deleteRoom(room.code);
    return true;
  }
  if (room.hostId === me.id) room.hostId = humans[0].id;
  return false;
}

function addBot(room, difficulty) {
  if (room.mode === 'offline') fail('오프라인 테이블 모드는 봇 없이 사람끼리 모여서 해요.');
  const g = modOf(room);
  if (room.status !== 'lobby') fail('대기방에서만 봇을 넣을 수 있어요.');
  if (room.players.length >= g.maxPlayers) fail('방이 가득 찼어요 (최대 ' + g.maxPlayers + '명).');
  const cast = g.bots || DEFAULT_BOTS;
  const used = room.players.map((p) => p.name);
  const pick = cast.find((c) => used.indexOf(c.name) < 0) || cast[0];
  room.players.push({
    id: 'bot' + newId(),
    name: pick.name,
    emoji: pick.emoji,
    bot: true,
    difficulty: ['easy', 'normal', 'hard'].indexOf(difficulty) >= 0 ? difficulty : 'normal',
  });
}

// ---------- 폴링 (봇 / 자리 비운 사람 대신 두기) ----------
function seenMapFor(room) {
  return roomCache().getAll(room.players.filter((p) => !p.bot).map((p) => 'seen_' + room.code + '_' + p.id)) || {};
}
function isAway(room, p, seenMap) {
  return !p.bot && !seenMap['seen_' + room.code + '_' + p.id];
}

function needsAutoMove(room, seenMap) {
  if (room.status !== 'playing' || room.mode === 'offline') return false;
  const g = modOf(room);
  const seat = g.actor(room);
  const p = room.players[seat];
  if (!p || (!p.bot && !isAway(room, p, seenMap))) return false;
  return Date.now() - (room.lastActionAt || 0) >= (p.bot ? g.botDelay(room) : AWAY_MOVE_MS);
}

/** 시간으로 넘어가는 게임(퀴즈 등): due(room)이면 잠금 안에서 tick(room) 후 저장. 바뀐 방을 돌려줌 */
function tickRoom(code, room) {
  const g = modOf(room);
  if (!g.tick || !g.due || !g.due(room)) return room;
  return withLock(() => {
    const r = loadRoom(code);
    if (!r) return null;
    const m = modOf(r);
    if (m.due(r) && m.tick(r)) {
      if (r.status === 'finished' && r.resultText) logRoom(r, '게임 끝', r.resultText);
      saveRoom(r);
    }
    return r;
  });
}

function pollRoom(code, req) {
  let room = loadRoom(code);
  if (!room) return { ok: false, gone: true, error: '방이 사라졌어요.' };
  const me = room.players.find((p) => p.id === req.pid);
  if (!me) return { ok: false, gone: true, error: '방에서 나가졌어요.' };
  markSeen(code, me.id);
  room = tickRoom(code, room);
  if (!room) return { ok: false, gone: true, error: '방이 사라졌어요.' };
  if (needsAutoMove(room, seenMapFor(room))) {
    room = withLock(() => {
      const r = loadRoom(code);
      if (r && needsAutoMove(r, seenMapFor(r))) {
        const g = modOf(r);
        g.botMove(r, g.actor(r));
        r.lastActionAt = Date.now();
        if (r.status === 'finished' && r.resultText) logRoom(r, '게임 끝', r.resultText);
        saveRoom(r);
      }
      return r;
    });
    if (!room) return { ok: false, gone: true, error: '방이 사라졌어요.' };
  }
  if (Number(req.since) === room.version) return { ok: true, same: true, version: room.version };
  return roomView(room, me.id);
}

/** 각 참가자에게 보내는 화면용 상태 — 숨김 정보는 게임 모듈의 view가 걸러 냄 */
/** 📺 테이블 화면: 참가하지 않고 공용 판만 보기 (숨김 정보 없음) */
function watchRoom(code, req) {
  let room = loadRoom(code);
  if (!room) return { ok: false, gone: true, error: '방이 사라졌어요.' };
  room = tickRoom(code, room);
  if (!room) return { ok: false, gone: true, error: '방이 사라졌어요.' };
  if (Number(req.since) === room.version) return { ok: true, same: true, version: room.version };
  return roomView(room, null);
}

function roomView(room, pid) {
  const g = modOf(room);
  const seen = seenMapFor(room);
  const mySeat = room.players.findIndex((p) => p.id === pid);
  const base = {
    ok: true,
    version: room.version,
    code: room.code,
    game: room.game,
    title: g.title,
    minPlayers: g.minPlayers,
    maxPlayers: g.maxPlayers,
    status: room.status,
    mode: room.mode || 'online',
    hasOffline: !!gameOf(room).offline,
    hostId: room.hostId,
    rounds: room.rounds,
    me: pid,
    mySeat,
    players: room.players.map((p, i) =>
      Object.assign(
        { id: p.id, name: p.name, emoji: p.emoji, bot: !!p.bot, difficulty: p.difficulty || null, away: isAway(room, p, seen) },
        g.playerView(room, p, i),
      ),
    ),
    events: g.filterEvents ? g.filterEvents(room, mySeat) : room.events,
    chat: room.chat || [],
    chatMuted: room.chatMuted || [],
    seq: room.seq,
  };
  return Object.assign(base, g.view(room, mySeat));
}

// ==================== server/offline-table.js ====================
// ===== 공용 오프라인 테이블 모드 =====
// 패드·폰은 있는데 실물 카드가 없을 때: 서버는 섞기, 나눠주기, 비공개 패, 공용 영역만 관리.
// 규칙 판정·힌트·봇·승패 판정은 하지 않고, 모든 동작을 로그로 모두에게 공개함.
//
// 게임 모듈은 offline: { … } 으로 '구성품 정의'만 넘김:
//   deck(n) → ['카드코드', …]           전체 카드 (엔진이 섞음)
//   deal(n) → 한 사람당 처음 나눠줄 장수
//   zones: [{ id, name, kind: 'pile' | 'rows', perSeat? }]
//        pile: 낼 때마다 한 묶음씩 쌓임(맨 위 묶음이 크게 보임) / rows: 줄을 자유롭게 만들고 고침
//   name(code) → 로그에 쓸 이름 ('빨강 7')
//   back(code)? → 남들에게 보이는 뒷면 정보 ('b' 검정 타일 등). 기본 ''
//   sort(a, b)? → 패 자동 정렬 비교 함수 (코드끼리)
//   keepOrder? → 새 카드만 정렬 자리에 끼우고 기존 순서(손으로 옮긴 조커 등)는 유지
//   secret(n)? → 한 사람에 1장씩 비밀로 받는 카드 (역할 카드)
//   blind? → 내 패도 못 봄 (뒤집어 쌓아 둔 더미)
//   hideOrder? → 내 패 구성은 보이지만 자리는 모름 (남이 자리로 고름)
//   pickPassesTurn? → 남의 카드를 뒤집으면 그 사람 차례로
//   setup(ot, n)? → 처음 판 꾸미기 (버린 더미에 1장 뒤집기 등)
//   actions: 화면에 보일 동작 목록 (클라이언트 참고용)
//   minPlayers?, maxPlayers?

const OT_UNDO = 6;

function otShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

function offlineModule(g) {
  const cfg = g.offline;
  const zoneDefs = cfg.zones || [];
  const nameOf = (c) => (cfg.name ? cfg.name(c.f) : c.f);
  const backOf = (f) => (cfg.back ? cfg.back(f) : '');
  const sortHand = (h) => {
    if (cfg.sort && !cfg.hideOrder) h.sort((a, b) => cfg.sort(a.f, b.f));
  };
  // keepOrder: 이미 손으로 옮겨 둔 순서(조커 자리 등)는 그대로 두고, 새 카드만 정렬된 자리에 끼워 넣음
  const addToHand = (ot, seat, cards) => {
    const h = ot.hands[seat];
    if (cfg.keepOrder && cfg.sort && !cfg.hideOrder) {
      cards.forEach((c) => {
        const i = h.findIndex((x) => cfg.sort(c.f, x.f) < 0);
        h.splice(i < 0 ? h.length : i, 0, c);
      });
    } else {
      ot.hands[seat] = h.concat(cards);
      sortHand(ot.hands[seat]);
    }
  };
  const zoneDef = (zid) => zoneDefs.find((z) => z.id === String(zid).split(':')[0]);
  const zoneTitle = (room, zid) => {
    const d = zoneDef(zid);
    const seat = String(zid).split(':')[1];
    return (d ? d.name : zid) + (seat != null && room.players[seat] ? '(' + room.players[seat].name + ')' : '');
  };
  const listNames = (cards) => {
    const names = cards.map(nameOf);
    return names.length > 4 ? names.slice(0, 4).join(', ') + ' 외 ' + (names.length - 4) + '장' : names.join(', ');
  };

  function newTable(n) {
    const codes = otShuffle(cfg.deck(n).slice());
    let uid = 1;
    const ot = { draw: [], hands: [], secrets: [], zones: {}, turn: 0, round: 1, undo: [], lastBy: -1, winner: null };
    ot.draw = codes.map((f) => ({ id: uid++, f, up: false }));
    zoneDefs.forEach((z) => {
      if (z.perSeat) for (let i = 0; i < n; i++) ot.zones[z.id + ':' + i] = [];
      else ot.zones[z.id] = [];
    });
    const per = typeof cfg.deal === 'function' ? cfg.deal(n) : cfg.deal || 0;
    for (let i = 0; i < n; i++) {
      ot.hands.push(ot.draw.splice(0, per));
      sortHand(ot.hands[i]);
    }
    if (cfg.secret) ot.secrets = otShuffle(cfg.secret(n).slice()).map((f) => ({ id: uid++, f, up: false }));
    ot.uid = uid;
    if (cfg.setup) cfg.setup(ot, n);
    return ot;
  }

  function log(room, seat, text) {
    pushEvent(room, { type: 'ot', seat, text: (seat >= 0 ? room.players[seat].name + ': ' : '') + text });
  }

  /** 카드 id로 위치 찾기: 내 패 또는 테이블 영역 */
  function takeFrom(ot, seat, ids, allowHand, allowZones) {
    const want = ids.map(Number);
    const got = [];
    want.forEach((id) => {
      let card = null;
      if (allowHand) {
        const h = ot.hands[seat];
        const i = h.findIndex((c) => c.id === id);
        if (i >= 0) card = h.splice(i, 1)[0];
      }
      if (!card && allowZones) {
        Object.keys(ot.zones).some((zid) =>
          ot.zones[zid].some((row, r) => {
            const i = row.findIndex((c) => c.id === id);
            if (i < 0) return false;
            card = row.splice(i, 1)[0];
            if (!row.length) ot.zones[zid].splice(r, 1);
            return true;
          }),
        );
      }
      if (!card) fail('그 카드를 찾을 수 없어요. 화면이 바뀌었을 수 있어요.');
      got.push(card);
    });
    return got;
  }

  function putTo(room, ot, zid, row, cards) {
    if (!ot.zones[zid]) fail('그런 자리가 없어요.');
    const rows = ot.zones[zid];
    const d = zoneDef(zid);
    cards.forEach((c) => (c.up = true));
    const r = Number(row);
    if (d && d.kind === 'rows' && Number.isInteger(r) && r >= 0 && r < rows.length) {
      rows[r] = rows[r].concat(cards);
      if (cfg.sortRow) rows[r].sort((a, b) => cfg.sortRow(a.f, b.f));
    } else rows.push(cards);
  }

  function snapshot(ot) {
    const copy = JSON.parse(JSON.stringify(ot));
    delete copy.undo;
    ot.undo.push(copy);
    while (ot.undo.length > OT_UNDO) ot.undo.shift();
  }

  function seatArg(room, v) {
    const s = Number(v);
    if (!Number.isInteger(s) || s < 0 || s >= room.players.length) fail('누구인지 알 수 없어요.');
    return s;
  }

  return {
    title: g.title,
    minPlayers: cfg.minPlayers || g.minPlayers,
    maxPlayers: cfg.maxPlayers || g.maxPlayers,
    reset(room) {
      room.ot = null;
      g.reset(room);
    },
    start(room) {
      room.ot = newTable(room.players.length);
      room.status = 'playing';
      log(room, -1, '카드를 섞어 나눠 줬어요. 규칙은 직접 말로 지켜 주세요!');
    },
    act(room, seat, req, isHost) {
      const ot = room.ot;
      if (!ot) fail('아직 시작하지 않았어요.');
      const a = req.action;
      const hostOnly = () => isHost || fail('방장만 할 수 있어요.');
      if (room.status === 'finished' && a !== 'ot_reshuffle') fail('끝난 판이에요. 방장이 다시 섞을 수 있어요.');
      if (a === 'ot_undo') {
        if (!isHost && ot.lastBy !== seat) fail('되돌리기는 방장이나 방금 움직인 사람만 할 수 있어요.');
        const prev = ot.undo.pop();
        if (!prev) fail('더 되돌릴 수 없어요.');
        prev.undo = ot.undo;
        room.ot = prev;
        room.ot.lastBy = -1;
        log(room, seat, '↩️ 방금 동작을 되돌렸어요');
        return;
      }
      if (a !== 'ot_reshuffle' && a !== 'ot_end') snapshot(ot);
      ot.lastBy = seat;
      switch (a) {
        case 'ot_play': {
          if (cfg.blind) fail('이 게임은 맨 위 카드 뒤집기로 내요.');
          const cards = takeFrom(ot, seat, req.ids || [], true, false);
          if (!cards.length) fail('낼 카드를 고르세요.');
          putTo(room, ot, String(req.zone), req.row, cards);
          log(room, seat, listNames(cards) + ' → ' + zoneTitle(room, req.zone));
          break;
        }
        case 'ot_move': {
          const cards = takeFrom(ot, seat, req.ids || [], true, true);
          if (!cards.length) fail('옮길 카드를 고르세요.');
          putTo(room, ot, String(req.zone), req.row, cards);
          log(room, seat, listNames(cards) + ' 옮김 → ' + zoneTitle(room, req.zone));
          break;
        }
        case 'ot_take': {
          const cards = takeFrom(ot, seat, req.ids || [], false, true);
          cards.forEach((c) => (c.up = false));
          addToHand(ot, seat, cards);
          log(room, seat, listNames(cards) + ' 가져감');
          break;
        }
        case 'ot_draw': {
          const n = Math.max(1, Math.min(10, Number(req.n) || 1));
          const back = req.back == null ? null : String(req.back);
          const got = [];
          for (let k = 0; k < n; k++) {
            const i = back == null ? 0 : ot.draw.findIndex((c) => backOf(c.f) === back);
            if (i < 0 || !ot.draw.length) break;
            got.push(ot.draw.splice(i, 1)[0]);
          }
          if (!got.length) fail('뽑을 카드가 없어요.');
          addToHand(ot, seat, got);
          log(room, seat, '카드 ' + got.length + '장 뽑음' + (back ? ' (' + (cfg.backName ? cfg.backName(back) : back) + ')' : ''));
          break;
        }
        case 'ot_reveal': {
          const c = ot.hands[seat].find((x) => x.id === Number(req.id));
          if (!c) fail('내 카드가 아니에요.');
          c.up = !!req.up;
          log(room, seat, (c.up ? '🔓 공개: ' : '🔒 다시 숨김: ') + (c.up ? nameOf(c) : '카드 1장'));
          break;
        }
        case 'ot_order': {
          const ids = (req.ids || []).map(Number);
          const h = ot.hands[seat];
          if (ids.length !== h.length) fail('순서를 바꿀 수 없어요.');
          const next = ids.map((id) => h.find((c) => c.id === id));
          if (next.some((c) => !c)) fail('순서를 바꿀 수 없어요.');
          ot.hands[seat] = next;
          log(room, seat, '패 순서를 바꿈');
          break;
        }
        case 'ot_give': {
          const to = seatArg(room, req.to);
          if (to === seat) fail('다른 사람을 고르세요.');
          const h = ot.hands[seat];
          let card;
          if (req.top || cfg.blind) card = h.shift();
          else {
            const i = h.findIndex((c) => c.id === Number(req.id));
            if (i >= 0) card = h.splice(i, 1)[0];
          }
          if (!card) fail('줄 카드가 없어요.');
          card.up = false;
          addToHand(ot, to, [card]);
          log(room, seat, room.players[to].name + '에게 카드 1장 줌');
          break;
        }
        case 'ot_pick': {
          const t = seatArg(room, req.target);
          if (t === seat) fail('다른 사람의 카드를 고르세요.');
          const h = ot.hands[t];
          const i = Number(req.index);
          if (!Number.isInteger(i) || i < 0 || i >= h.length) fail('그 자리에 카드가 없어요.');
          const card = h.splice(i, 1)[0];
          const zid = String(req.zone || (zoneDefs[0] && zoneDefs[0].id));
          putTo(room, ot, zid, -1, [card]);
          if (cfg.pickPassesTurn) ot.turn = t;
          log(room, seat, room.players[t].name + '의 카드를 뒤집음 → ' + nameOf(card));
          break;
        }
        case 'ot_flipTop': {
          const card = ot.hands[seat].shift();
          if (!card) fail('뒤집을 카드가 없어요.');
          const def = zoneDefs[0];
          const zid = req.zone ? String(req.zone) : def.perSeat ? def.id + ':' + seat : def.id;
          putTo(room, ot, zid, -1, [card]);
          if (cfg.flipPassesTurn) ot.turn = nextSeat(room, seat);
          log(room, seat, '뒤집음 → ' + nameOf(card));
          break;
        }
        case 'ot_collect': {
          const to = seatArg(room, req.to);
          let got = [];
          Object.keys(ot.zones).forEach((zid) => {
            if (req.zone && zid.split(':')[0] !== String(req.zone)) return;
            ot.zones[zid].forEach((row) => (got = got.concat(row)));
            ot.zones[zid] = [];
          });
          if (!got.length) fail('가져갈 카드가 없어요.');
          got.forEach((c) => (c.up = false));
          addToHand(ot, to, got);
          log(room, seat, '테이블 카드 ' + got.length + '장 → ' + room.players[to].name);
          break;
        }
        case 'ot_recycle': {
          const zid = String(req.zone || zoneDefs[0].id);
          const rows = ot.zones[zid] || fail('그런 자리가 없어요.');
          if (rows.length < 2) fail('다시 섞을 카드가 부족해요.');
          const keep = rows.pop();
          let back = [];
          rows.forEach((r) => (back = back.concat(r)));
          back.forEach((c) => (c.up = false));
          ot.zones[zid] = [keep];
          ot.draw = otShuffle(ot.draw.concat(back));
          log(room, seat, zoneTitle(room, zid) + ' 아래 카드 ' + back.length + '장을 섞어 뽑을 더미로');
          break;
        }
        case 'ot_redeal': {
          hostOnly();
          const per = Math.max(1, Math.min(20, Number(req.count) || 1));
          let all = [];
          ot.hands.forEach((h) => (all = all.concat(h)));
          otShuffle(all);
          if (all.length < per * room.players.length) fail('카드가 모자라요. 장수를 줄여 주세요.');
          ot.hands = room.players.map(() => all.splice(0, per));
          ot.draw = ot.draw.concat(all); // 남는 카드는 뽑을 더미로 (사라지지 않게)
          ot.hands.forEach((h) => sortHand(h));
          ot.round++;
          log(room, seat, '🔄 ' + ot.round + '라운드: 모은 카드를 섞어 ' + per + '장씩 다시 나눔');
          break;
        }
        case 'ot_turn': {
          ot.turn = req.to != null ? seatArg(room, req.to) : nextSeat(room, ot.turn);
          log(room, seat, '➡️ ' + room.players[ot.turn].name + ' 차례');
          break;
        }
        case 'ot_end': {
          hostOnly();
          const w = Number(req.winner);
          ot.winner = Number.isInteger(w) && w >= 0 && w < room.players.length ? w : -1;
          room.status = 'finished';
          room.resultText = '오프라인 모드 · ' + (ot.winner >= 0 ? '승자: ' + room.players[ot.winner].name : '승자 없음');
          log(room, seat, '🏁 게임 끝! ' + (ot.winner >= 0 ? room.players[ot.winner].name + ' 승리' : ''));
          break;
        }
        case 'ot_reshuffle': {
          hostOnly();
          room.ot = newTable(room.players.length);
          room.status = 'playing';
          log(room, seat, '🔀 처음부터 다시 섞어 나눔');
          break;
        }
        default:
          fail('오프라인 모드에서 할 수 없는 동작이에요.');
      }
    },
    actor() {
      return -1; // 오프라인 모드는 봇·자리 비움 대신 두기 없음
    },
    botDelay() {
      return 999999;
    },
    botMove() {},
    playerView(room, p, i) {
      const ot = room.ot;
      if (!ot) return { count: 0 };
      return { count: ot.hands[i].length };
    },
    view(room, mySeat) {
      const ot = room.ot;
      if (!ot) return { ot: null };
      const finished = room.status === 'finished';
      const pub = (c) => ({ id: c.id, b: backOf(c.f), f: c.up ? c.f : null, up: c.up });
      let mine = [];
      if (mySeat >= 0) {
        const h = ot.hands[mySeat];
        if (cfg.blind) mine = [];
        else if (cfg.hideOrder) mine = h.map((c) => ({ f: c.f, up: c.up })).sort((a, b) => (cfg.sort ? cfg.sort(a.f, b.f) : a.f < b.f ? -1 : 1));
        else mine = h.map((c) => ({ id: c.id, f: c.f, up: c.up, b: backOf(c.f) }));
      }
      const drawBacks = {};
      if (cfg.back) ot.draw.forEach((c) => (drawBacks[backOf(c.f)] = (drawBacks[backOf(c.f)] || 0) + 1));
      const zones = {};
      Object.keys(ot.zones).forEach((zid) => (zones[zid] = ot.zones[zid].map((row) => row.map((c) => ({ id: c.id, f: c.f })))));
      return {
        ot: {
          drawCount: ot.draw.length,
          drawBacks,
          zones,
          hand: mine,
          hands: ot.hands.map((h) => h.map(pub)),
          secret: mySeat >= 0 && ot.secrets[mySeat] ? ot.secrets[mySeat].f : null,
          secrets: finished && ot.secrets.length ? ot.secrets.map((c) => c.f) : null,
          turn: ot.turn,
          round: ot.round,
          winner: ot.winner,
          lastBy: ot.lastBy,
          undoCount: ot.undo.length,
        },
      };
    },
    onLeave() {},
  };
}

function nextSeat(room, s) {
  return (s + 1) % room.players.length;
}

// ==================== TileRules (games/tile-battle/js/rules.js) ====================
const TileRules = (() => {
// 족보 판정과 비교 — DOM/Three.js에 의존하지 않는 순수 함수 모음

const SUITS = [
  { key: 'cloud', name: '구름', symbol: '☁', color: '#6b7280' },
  { key: 'star', name: '별', symbol: '★', color: '#2563eb' },
  { key: 'moon', name: '달', symbol: '☾', color: '#15803d' },
  { key: 'sun', name: '해', symbol: '☀', color: '#dc2626' },
];

const COMBO_NAMES = {
  single: '싱글',
  pair: '페어',
  triple: '트리플',
  straight: '스트레이트',
  flush: '플러시',
  fullhouse: '풀하우스',
  fourkind: '포카드',
  straightflush: '스트레이트 플러시',
};

const FIVE_TIER = { straight: 1, flush: 2, fullhouse: 3, fourkind: 4, straightflush: 5 };

/** 인원수에 따른 최대 숫자 */
function maxNForPlayers(p) {
  return p <= 3 ? 9 : p === 4 ? 13 : 15;
}

/** 인원수에 따른 1인당 타일 수 (사용하는 타일을 모두 나눔: 3인 12, 4인 13, 5인 12) */
function handSizeForPlayers(p) {
  return Math.floor((maxNForPlayers(p) * 4) / p);
}

function makeTile(n, s) {
  return { id: `${n}-${s}`, n, s };
}

function makeDeck(maxN) {
  const deck = [];
  for (let n = 1; n <= maxN; n++) for (let s = 0; s < 4; s++) deck.push(makeTile(n, s));
  return deck;
}

function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 숫자 서열: 3이 0, …, 최대숫자, 1, 2(가장 높음) */
function rankOf(n, maxN) {
  if (n === 1) return maxN - 2;
  if (n === 2) return maxN - 1;
  return n - 3;
}

/** 한 장의 세기 (숫자 서열 → 문양) */
function valueOf(t, maxN) {
  return rankOf(t.n, maxN) * 4 + t.s;
}

function sortTiles(tiles, maxN, mode = 'num') {
  return tiles.slice().sort((a, b) =>
    mode === 'suit' ? a.s - b.s || valueOf(a, maxN) - valueOf(b, maxN) : valueOf(a, maxN) - valueOf(b, maxN),
  );
}

function tileLabel(t) {
  return `${SUITS[t.s].symbol}${t.n}`;
}

/** 스트레이트의 숫자 세기. 1-2-3-4-5 최강, 2-3-4-5-6 두 번째, 나머지는 가장 높은 숫자. 아니면 null */
function straightPower(nums) {
  const s = nums.slice().sort((a, b) => a - b);
  for (let i = 1; i < 5; i++) if (s[i] !== s[i - 1] + 1) return null;
  const low = s[0];
  if (low === 1) return 100;
  if (low === 2) return 99;
  return low + 4;
}

/**
 * 조합 분석. 낼 수 없는 조합이면 null.
 * 반환: { type, size, key, name }  — 같은 size끼리 key가 클수록 강함
 */
function analyze(tiles, maxN) {
  const k = tiles.length;
  if (k === 0) return null;
  const counts = new Map();
  for (const t of tiles) counts.set(t.n, (counts.get(t.n) || 0) + 1);
  const top = tiles.reduce((m, t) => (valueOf(t, maxN) > valueOf(m, maxN) ? t : m), tiles[0]);
  const mk = (type, key) => ({ type, size: k, key, name: COMBO_NAMES[type] });

  if (k === 1) return mk('single', valueOf(tiles[0], maxN));
  if (k === 2) {
    if (counts.size !== 1) return null;
    return mk('pair', rankOf(tiles[0].n, maxN) * 4 + Math.max(tiles[0].s, tiles[1].s));
  }
  if (k === 3) {
    if (counts.size !== 1) return null;
    return mk('triple', rankOf(tiles[0].n, maxN));
  }
  if (k !== 5) return null;

  const isFlush = tiles.every((t) => t.s === tiles[0].s);
  const sp = counts.size === 5 ? straightPower(tiles.map((t) => t.n)) : null;
  const five = (type, primary, secondary = 0) => mk(type, FIVE_TIER[type] * 10000 + primary * 4 + secondary);

  if (sp !== null && isFlush) return five('straightflush', sp, top.s);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (groups[0][1] === 4) return five('fourkind', rankOf(groups[0][0], maxN));
  if (groups[0][1] === 3 && groups[1][1] === 2) return five('fullhouse', rankOf(groups[0][0], maxN));
  if (isFlush) return five('flush', valueOf(top, maxN));
  if (sp !== null) return five('straight', sp, top.s);
  return null;
}

/** a가 바닥 b를 이길 수 있는가 */
function beats(a, b) {
  if (!a) return false;
  if (!b) return true;
  return a.size === b.size && a.key > b.key;
}

function combinations(arr, k, start = 0, cur = [], out = []) {
  if (cur.length === k) {
    out.push(cur.slice());
    return out;
  }
  for (let i = start; i <= arr.length - (k - cur.length); i++) {
    cur.push(arr[i]);
    combinations(arr, k, i + 1, cur, out);
    cur.pop();
  }
  return out;
}

/** 손패로 만들 수 있는 모든 조합 */
function allPlays(hand, maxN) {
  const plays = [];
  for (const k of [1, 2, 3, 5]) {
    if (hand.length < k) continue;
    for (const c of combinations(hand, k)) {
      const combo = analyze(c, maxN);
      if (combo) plays.push({ tiles: c, combo });
    }
  }
  return plays;
}

/** 지금 낼 수 있는 조합 (바닥, 첫 수에 꼭 넣어야 할 타일 고려) */
function legalPlays(hand, table, maxN, mustId = null) {
  return allPlays(hand, maxN).filter(
    (p) => beats(p.combo, table) && (!mustId || p.tiles.some((t) => t.id === mustId)),
  );
}

/** 선택한 타일을 낼 수 있는지와 그 이유 */
function checkPlay(tiles, table, maxN, mustId = null) {
  if (!tiles.length) return { ok: false, reason: '낼 타일을 먼저 골라 주세요.' };
  const combo = analyze(tiles, maxN);
  if (!combo) {
    if (tiles.length === 4) return { ok: false, reason: '4장 조합은 없어요. 1·2·3·5장으로 내세요.' };
    return { ok: false, reason: '족보가 되지 않는 조합이에요.' };
  }
  if (mustId && !tiles.some((t) => t.id === mustId))
    return { ok: false, reason: '첫 수에는 구름 3이 꼭 들어가야 해요.' };
  if (table && combo.size !== table.size)
    return { ok: false, reason: `바닥과 같은 ${table.size}장으로 내야 해요.` };
  if (table && !beats(combo, table)) {
    if (combo.size === 5 && Math.floor(combo.key / 10000) < Math.floor(table.key / 10000))
      return { ok: false, reason: `${combo.name}는 ${table.name}보다 약한 족보예요.` };
    return { ok: false, reason: '바닥보다 센 조합을 내야 해요.' };
  }
  return { ok: true, combo };
}

/** 라운드 끝 점수: 남은 장수 × 2^(손에 남은 2의 수) */
function roundScore(hand) {
  const twos = hand.filter((t) => t.n === 2).length;
  return { left: hand.length, twos, score: hand.length * 2 ** twos };
}

/** 모든 쌍마다 점수 차이만큼 칩 이동. 반환: 각 플레이어 칩 변화량과 이동 목록 */
function settle(scores) {
  const delta = scores.map(() => 0);
  const transfers = [];
  for (let i = 0; i < scores.length; i++)
    for (let j = i + 1; j < scores.length; j++) {
      const d = scores[i] - scores[j];
      if (d === 0) continue;
      const [from, to, amt] = d > 0 ? [i, j, d] : [j, i, -d];
      delta[from] -= amt;
      delta[to] += amt;
      transfers.push({ from, to, amount: amt });
    }
  return { delta, transfers };
}

// ---------- 자가 테스트 (?test) ----------
function runSelfTests() {
  const T = (n, s) => makeTile(n, s);
  const C = 0, S = 1, M = 2, H = 3; // 구름 별 달 해
  const results = [];
  const check = (name, cond) => results.push({ name, pass: !!cond });
  const A = (tiles, maxN = 15) => analyze(tiles, maxN);

  check('숫자 서열: 2 > 1 > 15 > 3', valueOf(T(2, C), 15) > valueOf(T(1, H), 15) && valueOf(T(1, C), 15) > valueOf(T(15, H), 15) && valueOf(T(3, H), 15) < valueOf(T(4, C), 15));
  check('3인(최대 9): 1 > 9', valueOf(T(1, C), 9) > valueOf(T(9, H), 9));
  check('문양 비교: 해7 > 달7 > 별7 > 구름7', A([T(7, H)]).key > A([T(7, M)]).key && A([T(7, M)]).key > A([T(7, S)]).key && A([T(7, S)]).key > A([T(7, C)]).key);
  check('페어 문양 비교: 7(해포함) > 7(달포함)', beats(A([T(7, H), T(7, C)]), A([T(7, M), T(7, S)])));
  check('페어 판정 실패: 7+8', A([T(7, C), T(8, C)]) === null);
  check('4장은 족보 아님', A([T(7, C), T(7, S), T(7, M), T(7, H)]) === null);

  const s12345 = A([T(1, C), T(2, S), T(3, M), T(4, H), T(5, C)]);
  const s23456 = A([T(2, C), T(3, S), T(4, M), T(5, H), T(6, C)]);
  const s9to13 = A([T(9, C), T(10, S), T(11, M), T(12, H), T(13, C)]);
  const s11to15 = A([T(11, C), T(12, S), T(13, M), T(14, H), T(15, C)]);
  check('1-2-3-4-5는 스트레이트', s12345 && s12345.type === 'straight');
  check('1-2-3-4-5가 최강 스트레이트', beats(s12345, s23456) && beats(s12345, s11to15));
  check('2-3-4-5-6이 두 번째', beats(s23456, s11to15) && !beats(s23456, s12345));
  check('그 외 스트레이트는 가장 높은 숫자로 비교', beats(s11to15, s9to13));
  check('랩어라운드 13-14-15-1-2 불가', A([T(13, C), T(14, S), T(15, M), T(1, H), T(2, C)]) === null);
  check('같은 숫자 스트레이트는 최고 타일 문양으로', beats(A([T(4, C), T(5, S), T(6, M), T(7, C), T(8, H)]), A([T(4, H), T(5, H), T(6, S), T(7, M), T(8, M)])));

  const fh7 = A([T(7, C), T(7, S), T(7, M), T(4, C), T(4, S)]);
  const fh5 = A([T(5, C), T(5, S), T(5, M), T(2, C), T(2, S)]);
  const fh2 = A([T(2, C), T(2, S), T(2, M), T(3, C), T(3, S)]);
  check('풀하우스 판정', fh7 && fh7.type === 'fullhouse');
  check('풀하우스끼리: 트리플 숫자로 비교 (7 > 5, 페어 무시)', beats(fh7, fh5) && !beats(fh5, fh7));
  check('풀하우스끼리: 2 트리플이 최강', beats(fh2, fh7));

  const flush = A([T(3, M), T(6, M), T(8, M), T(10, M), T(12, M)]);
  const four = A([T(6, C), T(6, S), T(6, M), T(6, H), T(3, C)]);
  const sf = A([T(3, C), T(4, C), T(5, C), T(6, C), T(7, C)]);
  check('족보 서열: 스트레이트 < 플러시 < 풀하우스 < 포카드 < 스트레이트 플러시',
    beats(flush, s12345) && beats(fh5, flush) && beats(four, fh2) && beats(sf, four));
  check('다른 장수는 이길 수 없음', !beats(A([T(2, H)]), A([T(3, C), T(3, S)])));

  const sc = settle([0, 3, 8]);
  check('정산: [0,3,8] → [+11, +2, -13]', sc.delta[0] === 11 && sc.delta[1] === 2 && sc.delta[2] === -13);
  check('2를 들고 있으면 2배: 4장(2 하나) = 8점', roundScore([T(2, C), T(5, C), T(6, C), T(7, C)]).score === 8);
  check('인원별 타일 수', handSizeForPlayers(3) === 12 && handSizeForPlayers(4) === 13 && handSizeForPlayers(5) === 12);

  const passed = results.filter((r) => r.pass).length;
  console.group(`%c족보 자가 테스트: ${passed}/${results.length} 통과`, `color:${passed === results.length ? '#15803d' : '#dc2626'};font-weight:bold`);
  for (const r of results) console.log(`${r.pass ? '✅' : '❌'} ${r.name}`);
  console.groupEnd();
  return { passed, total: results.length, results };
}

return { SUITS, COMBO_NAMES, maxNForPlayers, handSizeForPlayers, makeTile, makeDeck, shuffle, rankOf, valueOf, sortTiles, tileLabel, analyze, beats, allPlays, legalPlays, checkPlay, roundScore, settle, runSelfTests };
})();

// ==================== TileAI (games/tile-battle/js/ai.js) ====================
const TileAI = (() => {
// AI 플레이어 — 쉬움 / 보통 / 어려움
const { legalPlays, valueOf, rankOf } = TileRules;
/** 조합의 '아까움' 정도: 높은 숫자와 2를 많이 쓸수록 큼 */
function cost(play, maxN) {
  let c = 0;
  for (const t of play.tiles) {
    const r = rankOf(t.n, maxN) / (maxN - 1); // 0..1
    c += r * r * 3 + (t.n === 2 ? 3 : 0);
  }
  return c / play.tiles.length;
}

/** 이 조합을 내면 다른 페어·트리플이 깨지는가 */
function breaksGroups(play, hand) {
  let broken = 0;
  for (const n of new Set(play.tiles.map((t) => t.n))) {
    const total = hand.filter((t) => t.n === n).length;
    const usedN = play.tiles.filter((t) => t.n === n).length;
    if (total - usedN === 1) broken++; // 묶음을 쪼개 한 장만 외톨이로 남김
  }
  return broken;
}

/**
 * @param {object} p
 * @param {Array} p.hand  AI 손패
 * @param {object|null} p.table  바닥 조합 (null이면 선)
 * @param {number} p.maxN
 * @param {string|null} p.mustId  첫 수 필수 타일
 * @param {'easy'|'normal'|'hard'} p.difficulty
 * @param {number[]} p.oppCounts  다른 플레이어 남은 타일 수
 * @returns {Array|null} 낼 타일 배열, 패스면 null
 */
function chooseMove({ hand, table, maxN, mustId = null, difficulty = 'normal', oppCounts = [], rnd = Math.random }) {
  const plays = legalPlays(hand, table, maxN, mustId);
  if (!plays.length) return null;
  const leading = !table;

  // 한 번에 다 털 수 있으면 무조건 낸다
  const finisher = plays.find((p) => p.tiles.length === hand.length);
  if (finisher) return finisher.tiles;

  if (difficulty === 'easy') {
    if (!leading && rnd() < 0.3) return null;
    // 무작위지만 너무 센 패는 조금 덜 고르게
    const weighted = plays.map((p) => ({ p, w: 1 / (1 + cost(p, maxN)) }));
    let r = rnd() * weighted.reduce((s, x) => s + x.w, 0);
    for (const x of weighted) if ((r -= x.w) <= 0) return x.p.tiles;
    return plays[0].tiles;
  }

  const minOpp = oppCounts.length ? Math.min(...oppCounts) : 13;
  const danger = difficulty === 'hard' && minOpp <= 2;

  const score = (p) => {
    let s = cost(p, maxN) + breaksGroups(p, hand) * 0.8;
    if (leading) s -= p.tiles.length * 0.9; // 선일 때는 여러 장을 한 번에 털기
    if (danger) {
      s -= p.combo.key / 10000; // 위험할 때는 센 패로 막기
      if (leading && p.tiles.length === minOpp) s += 2; // 상대가 낼 수 있는 장수는 피하기
    }
    return s;
  };

  const sorted = plays.slice().sort((a, b) => score(a) - score(b));
  const best = sorted[0];

  if (difficulty === 'hard' && !leading && !danger) {
    // 2나 아주 센 패를 아직 많이 남은 상황에서 쓰지 않기
    const usesTwo = best.tiles.some((t) => t.n === 2);
    const strong = best.tiles.every((t) => valueOf(t, maxN) >= (maxN - 2) * 4);
    if ((usesTwo || strong) && hand.length > 4 && minOpp > 4) return null;
  }
  if (difficulty === 'normal' && !leading && best.tiles.some((t) => t.n === 2) && hand.length > 6 && rnd() < 0.5) return null;

  return best.tiles;
}

/** 힌트: 사람에게 추천할 가장 약한 조합 */
function hintMove(hand, table, maxN, mustId) {
  const plays = legalPlays(hand, table, maxN, mustId);
  if (!plays.length) return null;
  plays.sort((a, b) => cost(a, maxN) - cost(b, maxN) - (table ? 0 : (b.tiles.length - a.tiles.length) * 0.4));
  return plays[0].tiles;
}

return { chooseMove, hintMove };
})();

// ==================== DSRules (games/deep-sea/js/rules.js) ====================
const DSRules = (() => {
// 심해 보물섬 탐험대 — 규칙 엔진 (순수 함수). 서버(앱스크립트)와 튜토리얼이 같이 씀
// 카드는 데이터: { id, type }. 모든 카드는 언제나 '누군가의 손' 또는 '공개된 카드' 중 정확히 한 곳에만 있음

const CARD = { EMPTY: 'empty', TREASURE: 'treasure', MONSTER: 'monster' };
const ROLE = { CREW: 'crew', PIRATE: 'pirate' };
const MAX_ROUNDS = 4;
const CARDS_PER_PLAYER = 5;
const MIN_PLAYERS = 4;
const MAX_PLAYERS = 6;

const CARD_NAME = { empty: '빈 방', treasure: '보물', monster: '심해 대왕문어' };
const ROLE_NAME = { crew: '탐험대', pirate: '해적' };

/** 인원별 역할 카드: 4명은 5장 중 4장을 나누고 1장은 아무도 모르게 빠짐 */
function roleCards(n) {
  if (n === 4) return { crew: 3, pirate: 2 };
  if (n === 5) return { crew: 3, pirate: 2 };
  if (n === 6) return { crew: 4, pirate: 2 };
  throw new Error('인원은 4~6명이에요.');
}

function shuffleArr(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 방 카드: 인원 × 5장 = 보물(인원 수) + 대왕문어 1 + 나머지 빈 방 */
function makeRoomCards(n) {
  const cards = [];
  for (let i = 0; i < n; i++) cards.push(CARD.TREASURE);
  cards.push(CARD.MONSTER);
  while (cards.length < n * CARDS_PER_PLAYER) cards.push(CARD.EMPTY);
  return cards.map((type, i) => ({ id: 'c' + i, type }));
}

/** 라운드별 한 사람당 카드 수: 5 → 4 → 3 → 2 */
function handSizeFor(round) {
  return CARDS_PER_PLAYER + 1 - round;
}

function summarize(hand) {
  const s = { treasure: 0, monster: 0, empty: 0, total: hand.length };
  for (const c of hand) s[c.type]++;
  return s;
}

function dealCards(cards, n, rnd) {
  const deck = shuffleArr(cards, rnd);
  const per = deck.length / n;
  return Array.from({ length: n }, (_, i) => deck.slice(i * per, (i + 1) * per));
}

/** 새 게임 상태 */
function newGame(n, rnd = Math.random) {
  const rc = roleCards(n);
  const pool = shuffleArr([...Array(rc.crew).fill(ROLE.CREW), ...Array(rc.pirate).fill(ROLE.PIRATE)], rnd);
  return {
    n,
    round: 1,
    roles: pool.slice(0, n),
    hiddenRole: pool[n] || null,
    hands: dealCards(makeRoomCards(n), n, rnd),
    revealed: [], // { round, by, target, card }
    found: 0,
    keyHolder: Math.floor(rnd() * n),
    flipsThisRound: 0,
    winner: null,
    reason: null,
  };
}

/**
 * 열쇠를 가진 사람(by)이 target의 index번째 카드를 뒤집음.
 * 반환: { card, index, roundEnded, winner } — 잘못된 요청이면 Error
 */
function flip(g, by, target, index, rnd = Math.random) {
  if (g.winner) throw new Error('이미 게임이 끝났어요.');
  if (by !== g.keyHolder) throw new Error('열쇠를 가진 사람만 뒤집을 수 있어요.');
  if (target === by) throw new Error('자기 카드는 뒤집을 수 없어요.');
  const hand = g.hands[target];
  if (!hand) throw new Error('그런 사람이 없어요.');
  if (!hand.length) throw new Error('그 사람은 남은 카드가 없어요.');
  const i = Number.isInteger(index) && index >= 0 && index < hand.length ? index : Math.floor(rnd() * hand.length);
  const card = hand.splice(i, 1)[0];
  g.revealed.push({ round: g.round, by, target, card });
  g.flipsThisRound++;
  g.keyHolder = target;
  if (card.type === CARD.TREASURE) g.found++;

  let roundEnded = false;
  if (card.type === CARD.MONSTER) {
    g.winner = ROLE.PIRATE;
    g.reason = 'monster';
  } else if (g.found >= g.n) {
    g.winner = ROLE.CREW;
    g.reason = 'treasure';
  } else if (g.flipsThisRound >= g.n) {
    roundEnded = true;
    if (g.round >= MAX_ROUNDS) {
      g.winner = ROLE.PIRATE;
      g.reason = 'time';
    } else {
      g.round++;
      g.flipsThisRound = 0;
      g.hands = dealCards(g.hands.flat(), g.n, rnd);
    }
  }
  return { card, index: i, roundEnded, winner: g.winner };
}

function winText(winner, reason) {
  if (winner === ROLE.CREW) return '탐험대 승리! 보물을 모두 찾았어요';
  if (reason === 'monster') return '해적 승리! 심해 대왕문어가 깨어났어요';
  return '해적 승리! 4라운드 안에 보물을 다 찾지 못했어요';
}

// ---------- 빠른 말풍선 (고정 문구만) ----------
const SAYINGS = {
  t0: '보물 0장 있어',
  t1: '보물 1장 있어',
  t2: '보물 2장 있어',
  t3: '보물 3장 있어',
  m1: '문어 있어!',
  m0: '문어 없어',
  sus: '너 수상해',
  trust: '믿어 줘',
  pass: '패스',
};

/** 말풍선을 '주장'으로 바꿈: { treasure?, monster? } */
function claimOf(msg) {
  if (/^t[0-3]$/.test(msg)) return { treasure: Number(msg[1]) };
  if (msg === 'm1') return { monster: true };
  if (msg === 'm0') return { monster: false };
  return null;
}

// ---------- 자가 테스트 (?test) ----------
function runSelfTests(log = true) {
  const results = [];
  const check = (name, cond) => results.push({ name, pass: !!cond });
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  check('역할 수: 4명 3/2(1장 빠짐), 5명 3/2, 6명 4/2', ['4:3:2', '5:3:2', '6:4:2'].every((s) => {
    const [n, c, p] = s.split(':').map(Number);
    const r = roleCards(n);
    return r.crew === c && r.pirate === p;
  }));
  for (const n of [4, 5, 6]) {
    const g = newGame(n, rnd);
    const all = g.hands.flat();
    const s = summarize(all);
    check(`${n}명 카드 구성: 총 ${n * 5}장, 보물 ${n}, 문어 1`, all.length === n * 5 && s.treasure === n && s.monster === 1 && s.empty === n * 4 - 1);
    check(`${n}명 역할 배정 수`, g.roles.length === n && g.roles.filter((r) => r === 'pirate').length <= 2 && (n === 4 ? !!g.hiddenRole : !g.hiddenRole));
    check(`${n}명 1라운드 한 사람당 5장`, g.hands.every((h) => h.length === 5));
  }
  check('라운드별 장수 5→4→3→2', [1, 2, 3, 4].map(handSizeFor).join() === '5,4,3,2');

  const g = newGame(4, rnd);
  let err = '';
  try {
    flip(g, g.keyHolder, g.keyHolder, 0);
  } catch (e) {
    err = e.message;
  }
  check('자기 카드 선택 금지', err.includes('자기 카드'));
  err = '';
  try {
    flip(g, (g.keyHolder + 1) % 4, (g.keyHolder + 2) % 4, 0);
  } catch (e) {
    err = e.message;
  }
  check('열쇠 없는 사람은 못 뒤집음', err.includes('열쇠'));

  // 승리 조건: 강제로 만든 상황
  const m = newGame(4, rnd);
  m.hands[1] = [{ id: 'x', type: 'monster' }];
  m.keyHolder = 0;
  flip(m, 0, 1, 0);
  check('문어가 뒤집히면 해적 즉시 승리', m.winner === 'pirate' && m.reason === 'monster');
  const t = newGame(4, rnd);
  t.found = 3;
  t.hands[2] = [{ id: 'y', type: 'treasure' }];
  t.keyHolder = 0;
  flip(t, 0, 2, 0);
  check('보물을 모두 찾으면 탐험대 즉시 승리', t.winner === 'crew');

  // 무작위 2,000판: 카드 보존, 라운드 진행, 4라운드 안에 끝남
  let ok = true, ended = true, roundsOk = true;
  for (let k = 0; k < 2000; k++) {
    const n = 4 + (k % 3);
    const s = newGame(n, rnd);
    const ids = new Set(s.hands.flat().map((c) => c.id));
    let steps = 0;
    while (!s.winner && steps++ < 200) {
      const r0 = s.round;
      const targets = s.hands.map((h, i) => i).filter((i) => i !== s.keyHolder && s.hands[i].length);
      const tgt = targets[Math.floor(rnd() * targets.length)];
      flip(s, s.keyHolder, tgt, 0, rnd);
      const zone = [...s.hands.flat(), ...s.revealed.map((r) => r.card)].map((c) => c.id);
      if (zone.length !== n * 5 || new Set(zone).size !== n * 5 || zone.some((id) => !ids.has(id))) ok = false;
      if (!s.winner && s.round !== r0 && !s.hands.every((h) => h.length === handSizeFor(s.round))) roundsOk = false;
    }
    if (!s.winner || s.round > MAX_ROUNDS) ended = false;
  }
  check('카드 보존: 모든 카드가 정확히 한 곳에만 있음 (2,000판)', ok);
  check('새 라운드마다 장수가 줄어듦 (2,000판)', roundsOk);
  check('모든 판이 4라운드 안에 끝남 (2,000판)', ended);

  const passed = results.filter((r) => r.pass).length;
  if (log) {
    console.group(`%c심해 보물섬 자가 테스트: ${passed}/${results.length} 통과`, `color:${passed === results.length ? '#15803d' : '#dc2626'};font-weight:bold`);
    for (const r of results) console.log(`${r.pass ? '✅' : '❌'} ${r.name}`);
    console.groupEnd();
  }
  return { passed, total: results.length, results };
}

return { CARD, ROLE, MAX_ROUNDS, CARDS_PER_PLAYER, MIN_PLAYERS, MAX_PLAYERS, CARD_NAME, ROLE_NAME, roleCards, shuffleArr, makeRoomCards, handSizeFor, summarize, newGame, flip, winText, SAYINGS, claimOf, runSelfTests };
})();

// ==================== DSBot (games/deep-sea/js/bot.js) ====================
const DSBot = (() => {
// 심해 보물섬 탐험대 — 봇 (서버와 튜토리얼 공용, 순수 함수)
const { ROLE, summarize } = DSRules;
/**
 * 라운드 시작에 봇이 할 말. 탐험대는 대체로 정직, 해적은 가끔 거짓말.
 * 반환: 말풍선 키 배열 (예: ['t1', 'm0'])
 */
function botClaims(role, hand, rnd = Math.random) {
  const s = summarize(hand);
  let t = s.treasure;
  let m = s.monster > 0;
  if (role === ROLE.PIRATE) {
    if (m && rnd() < 0.75) m = false; // 문어를 숨김
    if (rnd() < 0.5) t = Math.max(0, Math.min(3, t + (rnd() < 0.5 ? 1 : -1)));
  } else if (rnd() < 0.08) {
    t = Math.max(0, t - 1); // 탐험대도 아주 가끔 헷갈림
  }
  return [`t${Math.min(3, t)}`, m ? 'm1' : 'm0'];
}

/**
 * 누구 카드를 뒤집을지 고름.
 * @param {object} p
 * @param {number} p.me        봇 자리
 * @param {string} p.role      봇 역할
 * @param {number[]} p.counts  자리별 남은 카드 수
 * @param {object} p.claims    { seat: { treasure, monster } } 이번 라운드 주장
 * @param {object} p.sus       { seat: 의심 점수 }  ("너 수상해"를 받은 횟수 등)
 * @param {object} p.flipped   { seat: { treasure, empty, monster } } 이번 라운드 그 자리에서 나온 카드
 * @returns {{target:number, index:number}}
 */
function botChooseFlip({ me, role, counts, claims = {}, sus = {}, flipped = {}, rnd = Math.random }) {
  let best = -1;
  let bestScore = -Infinity;
  counts.forEach((cnt, seat) => {
    if (seat === me || !cnt) return;
    const c = claims[seat] || {};
    const f = flipped[seat] || {};
    // 남았을 것으로 보이는 보물 = 주장한 보물 - 이미 나온 보물
    const leftTreasure = Math.max(0, (c.treasure ?? 0.8) - (f.treasure || 0));
    const saysMonster = c.monster === true ? 1 : 0;
    const lied = (f.treasure || 0) > (c.treasure ?? 9) || (f.monster && c.monster === false) ? 1 : 0;
    let score;
    if (role === ROLE.CREW) {
      score = (leftTreasure / cnt) * 6 - saysMonster * 4 - (sus[seat] || 0) * 1.2 - lied * 2;
    } else {
      // 해적: 문어가 있을 법한 곳, 보물이 적은 곳을 노림
      score = saysMonster * 3 + (1 - leftTreasure / cnt) * 2 + (sus[seat] || 0) * 0.3;
    }
    score += rnd() * 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = seat;
    }
  });
  return { target: best, index: Math.floor(rnd() * Math.max(1, counts[best] || 1)) };
}

return { botClaims, botChooseFlip };
})();

// ==================== FDRules (games/flip-duel/js/rules.js) ====================
const FDRules = (() => {
// 흑백 뒤집기 대전 — 규칙 엔진 + minimax 봇 (브라우저와 앱스크립트 서버가 같이 씀)
// 판: 길이 64 배열, 0 빈칸 · 1 흑 · 2 백. 흑이 먼저 둠.
// 규칙: 상대 돌을 내 돌 두 개 사이에 (가로·세로·대각선) 끼우면 뒤집힘. 뒤집을 수 없는 곳엔 못 둠.
//       둘 곳이 없으면 차례가 넘어가고, 둘 다 못 두면 끝 → 돌이 많은 쪽 승리.

const N = 8;
const BLACK = 1;
const WHITE = 2;
const COLOR_NAME = { 1: '흑', 2: '백' };
const DIRS = [-9, -8, -7, -1, 1, 7, 8, 9];

const other = (p) => 3 - p;

function newBoard() {
  const b = new Array(64).fill(0);
  b[27] = WHITE;
  b[36] = WHITE;
  b[28] = BLACK;
  b[35] = BLACK;
  return b;
}

/** idx에 p가 두면 뒤집히는 칸들 */
function flipsFor(b, p, idx) {
  if (b[idx] !== 0) return [];
  const out = [];
  const r0 = Math.floor(idx / 8);
  const c0 = idx % 8;
  for (const d of DIRS) {
    const dr = Math.sign(Math.round(d / 8));
    const dc = d - dr * 8;
    let r = r0 + dr;
    let c = c0 + dc;
    const line = [];
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === other(p)) {
      line.push(r * 8 + c);
      r += dr;
      c += dc;
    }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === p) out.push(...line);
  }
  return out;
}

function legalMoves(b, p) {
  const out = [];
  for (let i = 0; i < 64; i++) if (b[i] === 0 && flipsFor(b, p, i).length) out.push(i);
  return out;
}

function count(b) {
  let x = 0;
  let o = 0;
  for (const v of b) {
    if (v === BLACK) x++;
    else if (v === WHITE) o++;
  }
  return { 1: x, 2: o };
}

/** 새 게임 상태 */
function newGame() {
  return { board: newBoard(), turn: BLACK, last: -1, flips: [], passed: false, over: false, winner: 0, moves: 0 };
}

/**
 * 두기. 상태를 바꾸고 { flips, passed(다음 사람이 못 둬서 넘어감), over } 를 돌려줌
 */
function play(g, p, idx) {
  if (g.over) throw new Error('이미 끝난 판이에요.');
  if (p !== g.turn) throw new Error('지금은 상대 차례예요.');
  const flips = flipsFor(g.board, p, idx);
  if (!flips.length) throw new Error('거기는 둘 수 없어요. 상대 돌을 끼워야 해요.');
  g.board[idx] = p;
  for (const f of flips) g.board[f] = p;
  g.last = idx;
  g.flips = flips;
  g.moves++;
  const opp = other(p);
  g.passed = false;
  if (legalMoves(g.board, opp).length) g.turn = opp;
  else if (legalMoves(g.board, p).length) {
    g.turn = p; // 상대가 둘 곳이 없어 한 번 쉼
    g.passed = true;
  } else finish(g);
  return { flips, passed: g.passed, over: g.over };
}

function finish(g) {
  g.over = true;
  const c = count(g.board);
  g.winner = c[1] > c[2] ? BLACK : c[2] > c[1] ? WHITE : 0;
}

/** 지금 둘 사람이 둘 곳이 없는지 (첫 수 등에서 생길 일은 없지만 안전장치) */
function ensureMovable(g) {
  if (g.over) return;
  if (!legalMoves(g.board, g.turn).length) {
    if (legalMoves(g.board, other(g.turn)).length) {
      g.turn = other(g.turn);
      g.passed = true;
    } else finish(g);
  }
}

// ---------- 봇 ----------
// 자리 가중치: 모서리는 최고, 모서리 옆(X·C 칸)은 위험
const W = [
  120, -25, 20, 5, 5, 20, -25, 120,
  -25, -45, -4, -4, -4, -4, -45, -25,
  20, -4, 15, 3, 3, 15, -4, 20,
  5, -4, 3, 3, 3, 3, -4, 5,
  5, -4, 3, 3, 3, 3, -4, 5,
  20, -4, 15, 3, 3, 15, -4, 20,
  -25, -45, -4, -4, -4, -4, -45, -25,
  120, -25, 20, 5, 5, 20, -25, 120,
];

function evaluate(b, p) {
  const o = other(p);
  let pos = 0;
  let mine = 0;
  let theirs = 0;
  for (let i = 0; i < 64; i++) {
    if (b[i] === p) {
      pos += W[i];
      mine++;
    } else if (b[i] === o) {
      pos -= W[i];
      theirs++;
    }
  }
  const empties = 64 - mine - theirs;
  const mob = legalMoves(b, p).length - legalMoves(b, o).length;
  // 끝으로 갈수록 돌 개수가 중요
  return pos + mob * 6 + (empties < 14 ? (mine - theirs) * (14 - empties) : 0);
}

function apply(b, p, idx) {
  const nb = b.slice();
  nb[idx] = p;
  for (const f of flipsFor(b, p, idx)) nb[f] = p;
  return nb;
}

function negamax(b, p, depth, alpha, beta, passed) {
  const moves = legalMoves(b, p);
  if (depth === 0) return evaluate(b, p);
  if (!moves.length) {
    if (passed) {
      const c = count(b);
      return (c[p] - c[other(p)]) * 1000;
    }
    return -negamax(b, other(p), depth - 1, -beta, -alpha, true);
  }
  // 좋은 자리부터 보면 가지치기가 잘 됨
  moves.sort((x, y) => W[y] - W[x]);
  let best = -Infinity;
  for (const m of moves) {
    const v = -negamax(apply(b, p, m), other(p), depth - 1, -beta, -alpha, false);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

const DEPTH = { easy: 1, normal: 3, hard: 5 };

/** 봇이 둘 자리. easy는 가끔 실수, hard는 끝판에 끝까지 읽음 */
function bestMove(b, p, difficulty = 'normal') {
  const moves = legalMoves(b, p);
  if (!moves.length) return -1;
  if (difficulty === 'easy' && Math.random() < 0.35) return moves[Math.floor(Math.random() * moves.length)];
  const empties = b.filter((v) => v === 0).length;
  let depth = DEPTH[difficulty] || 3;
  if (difficulty === 'hard' && empties <= 10) depth = empties;
  let best = moves[0];
  let bestV = -Infinity;
  for (const m of moves.sort((x, y) => W[y] - W[x])) {
    const v = -negamax(apply(b, p, m), other(p), depth - 1, -Infinity, Infinity, false) + (difficulty === 'easy' ? Math.random() * 30 : 0);
    if (v > bestV) {
      bestV = v;
      best = m;
    }
  }
  return best;
}

const cellName = (i) => 'ABCDEFGH'[i % 8] + (Math.floor(i / 8) + 1);

// ---------- 자가 테스트 ----------
function runSelfTests() {
  const results = [];
  const ok = (name, cond) => results.push({ name, pass: !!cond });
  const g = newGame();
  ok('첫 판 흑의 둘 곳 4개', legalMoves(g.board, BLACK).length === 4);
  ok('D3(19)에 두면 1개 뒤집힘', flipsFor(g.board, BLACK, 19).length === 1);
  ok('빈칸 아닌 곳은 못 둠', flipsFor(g.board, BLACK, 27).length === 0);
  play(g, BLACK, 19);
  const c = count(g.board);
  ok('두고 나면 흑 4 백 1', c[1] === 4 && c[2] === 1);
  ok('차례가 백으로', g.turn === WHITE);
  let threw = false;
  try {
    play(g, WHITE, 0);
  } catch {
    threw = true;
  }
  ok('못 두는 곳은 오류', threw);
  // 무작위 판 끝까지: 돌 개수는 늘 (두어진 수 + 4)
  let bad = 0;
  for (let k = 0; k < 300; k++) {
    const t = newGame();
    let guard = 0;
    while (!t.over && guard++ < 70) {
      const ms = legalMoves(t.board, t.turn);
      const before = count(t.board);
      play(t, t.turn, ms[Math.floor(Math.random() * ms.length)]);
      const after = count(t.board);
      if (after[1] + after[2] !== before[1] + before[2] + 1) bad++;
    }
    if (!t.over) bad++;
  }
  ok('무작위 300판 오류 없음', bad === 0);
  // 봇은 모서리를 잡음
  const b = new Array(64).fill(0);
  b[9] = WHITE;
  b[18] = BLACK;
  b[1] = WHITE;
  b[2] = BLACK;
  ok('보통 봇은 모서리(A1)를 잡음', bestMove(b, BLACK, 'normal') === 0);
  ok('봇은 늘 둘 수 있는 곳을 고름', (() => {
    const t = newGame();
    for (let k = 0; k < 20 && !t.over; k++) {
      const m = bestMove(t.board, t.turn, ['easy', 'normal', 'hard'][k % 3]);
      if (!legalMoves(t.board, t.turn).includes(m)) return false;
      play(t, t.turn, m);
    }
    return true;
  })());
  const passed = results.filter((r) => r.pass).length;
  if (typeof console !== 'undefined') console.table?.(results);
  return { passed, total: results.length, results };
}

return { N, BLACK, WHITE, COLOR_NAME, other, newBoard, flipsFor, legalMoves, count, newGame, play, finish, ensureMovable, DEPTH, bestMove, cellName, runSelfTests };
})();

// ==================== CRRules (games/color-rush/js/rules.js) ====================
const CRRules = (() => {
// 컬러 러시 — 규칙 엔진 + 봇 (브라우저와 앱스크립트 서버가 같이 씀)
// 카드 코드: 색 1글자 + 값 1글자
//   색: c 분필(민트) · p 형광(핑크) · o 크레용(주황) · v 잉크(보라) · w 무지개(색 바꾸기 계열)
//   값: 0~9 숫자, S 건너뛰기, R 방향 바꾸기, D +2, W 색 바꾸기, F +4
// 규칙: 맨 위 카드와 색 또는 숫자/기호가 같으면 냄. 색 바꾸기·+4는 언제나.
//       낼 게 없으면 1장 뽑고, 뽑은 카드를 낼 수 있으면 내거나 넘김.
//       +2/+4를 받으면 그만큼 뽑고 차례를 넘김 (쌓기 없음). 2인이면 방향 바꾸기 = 건너뛰기.
//       한 장이 남으면 '마지막!'을 외쳐야 함. 안 외친 채로 남에게 지적당하면 2장 벌칙.
//       손패를 다 내면 승리.

const COLORS = ['c', 'p', 'o', 'v'];
const COLOR_NAME = { c: '분필', p: '형광', o: '크레용', v: '잉크', w: '무지개' };
const COLOR_HEX = { c: '#3ad6b4', p: '#ff5ca8', o: '#ff9a2e', v: '#9b7bff', w: '#ffffff' };
const COLOR_ICON = { c: '▲', p: '★', o: '◆', v: '💧' };
const VALUE_NAME = { S: '건너뛰기', R: '방향 바꾸기', D: '+2', W: '색 바꾸기', F: '+4' };
const VALUE_ORDER = '0123456789SRDWF';
const HAND_SIZE = 7;
const DECK_SIZE = 108; // 4색 × (0 1장 + 1~9 2장씩 + 기능 3종 2장씩) = 100, 색 바꾸기 4 + +4 4
const MAX_PLAYERS = 6;
const CALL_P = { easy: 0.55, normal: 0.82, hard: 0.96 }; // 봇이 '마지막!'을 잊지 않을 확률
const CATCH_P = { easy: 0.5, normal: 0.85, hard: 1 }; // 봇이 깜빡한 사람을 지적할 확률

function makeDeck() {
  const d = [];
  COLORS.forEach((c) => {
    d.push(c + '0');
    for (let k = 0; k < 2; k++) {
      for (let v = 1; v <= 9; v++) d.push(c + v);
      d.push(c + 'S', c + 'R', c + 'D');
    }
  });
  for (let k = 0; k < 4; k++) d.push('wW', 'wF');
  return d;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

const isWild = (code) => code[0] === 'w';
const isNumber = (code) => code[1] >= '0' && code[1] <= '9';
const isAction = (code) => !isWild(code) && !isNumber(code);

/** 로그용 한국어 이름: '분필 7', '형광 건너뛰기', '+4' */
function cardName(code) {
  if (!code) return '';
  if (code === 'wW') return '색 바꾸기';
  if (code === 'wF') return '+4';
  return COLOR_NAME[code[0]] + ' ' + (isNumber(code) ? code[1] : VALUE_NAME[code[1]]);
}

/** 패 정렬: 색 → 숫자/기호 */
function compareCodes(a, b) {
  const ca = 'cpovw'.indexOf(a[0]);
  const cb = 'cpovw'.indexOf(b[0]);
  if (ca !== cb) return ca - cb;
  return VALUE_ORDER.indexOf(a[1]) - VALUE_ORDER.indexOf(b[1]);
}

/** 맨 위 카드(top)와 지금 색(color)에 code를 낼 수 있나 */
function canPlay(code, top, color) {
  if (isWild(code)) return true;
  if (!top) return true;
  return code[0] === color || code[1] === top[1];
}

function playableCodes(hand, top, color) {
  const out = [];
  hand.forEach((c) => canPlay(c, top, color) && out.indexOf(c) < 0 && out.push(c));
  return out;
}

function topOf(g) {
  return g.discard[g.discard.length - 1];
}

function nextSeat(g, from, steps = 1) {
  return (((from + g.dir * steps) % g.n) + g.n) % g.n;
}

function totalCards(g) {
  return g.draw.length + g.discard.length + g.hands.reduce((s, h) => s + h.length, 0);
}

function newGame(n, deck) {
  if (n < 2 || n > MAX_PLAYERS) throw new Error('2~6명이 할 수 있어요.');
  const draw = deck ? deck.slice() : shuffle(makeDeck());
  const g = { n, hands: [], draw, discard: [], color: 'c', dir: 1, turn: 0, phase: 'play', drawn: null, unsafe: -1, catchTried: false, winner: -1, moves: 0 };
  for (let i = 0; i < n; i++) g.hands.push(g.draw.splice(0, HAND_SIZE));
  // 첫 버린 카드는 숫자 카드가 나올 때까지 (기능 카드는 더미 맨 아래로)
  let guard = 0;
  while (!isNumber(g.draw[0]) && guard++ < DECK_SIZE) g.draw.push(g.draw.shift());
  const first = g.draw.shift();
  g.discard.push(first);
  g.color = first[0];
  g.turn = Math.floor(Math.random() * n);
  return g;
}

function err(msg) {
  throw new Error(msg);
}

/** k장 뽑기 (더미가 떨어지면 버린 더미를 섞어 재활용). 뽑은 카드 목록을 돌려줌 */
function drawCards(g, seat, k, evs) {
  const got = [];
  for (let i = 0; i < k; i++) {
    if (!g.draw.length && g.discard.length > 1) {
      const top = g.discard.pop();
      g.draw = shuffle(g.discard);
      g.discard = [top];
      evs.push({ type: 'recycle', n: g.draw.length });
    }
    if (!g.draw.length) break;
    got.push(g.draw.shift());
  }
  g.hands[seat] = g.hands[seat].concat(got);
  return got;
}

function checkTurn(g, seat) {
  if (g.phase === 'over') err('이미 끝난 판이에요.');
  if (seat !== g.turn) err('내 차례가 아니에요.');
}

/** 카드 내기. opts: { color: 색 바꾸기/+4일 때 고른 색, call: 한 장 남을 때 '마지막!'을 같이 외침 } */
function play(g, seat, code, opts = {}) {
  checkTurn(g, seat);
  code = String(code || '');
  if (g.phase === 'drawn' && code !== g.drawn) err('방금 뽑은 카드만 낼 수 있어요. 아니면 넘기세요.');
  const hand = g.hands[seat];
  const at = hand.indexOf(code);
  if (at < 0) err('그 카드가 손에 없어요.');
  if (!canPlay(code, topOf(g), g.color)) err('색이나 숫자/기호가 같은 카드만 낼 수 있어요.');
  const wild = isWild(code);
  if (wild && COLORS.indexOf(opts.color) < 0) err('바꿀 색을 골라 주세요.');
  const evs = [];
  hand.splice(at, 1);
  g.discard.push(code);
  g.color = wild ? opts.color : code[0];
  g.unsafe = -1; // 앞사람의 '지적' 기회는 여기서 끝
  g.drawn = null;
  g.phase = 'play';
  g.moves++;
  evs.push({ type: 'play', seat, code, color: g.color, left: hand.length });
  if (!hand.length) {
    g.winner = seat;
    g.phase = 'over';
    evs.push({ type: 'end', winner: seat });
    return evs;
  }
  if (hand.length === 1) {
    if (opts.call) evs.push({ type: 'call', seat });
    else {
      g.unsafe = seat;
      g.catchTried = false;
    }
  }
  const v = code[1];
  const nx = nextSeat(g, seat);
  if (v === 'S' || (v === 'R' && g.n === 2)) {
    if (v === 'R') evs.push({ type: 'reverse', seat, dir: g.dir, asSkip: true });
    evs.push({ type: 'skip', seat: nx });
    g.turn = nextSeat(g, nx);
  } else if (v === 'R') {
    g.dir = -g.dir;
    evs.push({ type: 'reverse', seat, dir: g.dir });
    g.turn = nextSeat(g, seat);
  } else if (v === 'D' || v === 'F') {
    const k = v === 'D' ? 2 : 4;
    const got = drawCards(g, nx, k, evs);
    evs.push({ type: 'draw', seat: nx, n: got.length, forced: k });
    evs.push({ type: 'skip', seat: nx });
    g.turn = nextSeat(g, nx);
  } else g.turn = nx;
  return evs;
}

/** 1장 뽑기. 뽑은 카드를 낼 수 있으면 phase 'drawn' (내거나 넘기기), 아니면 차례 넘어감 */
function draw(g, seat) {
  checkTurn(g, seat);
  if (g.phase !== 'play') err('이미 뽑았어요. 내거나 넘기세요.');
  const evs = [];
  g.unsafe = -1;
  g.moves++;
  const got = drawCards(g, seat, 1, evs);
  evs.push({ type: 'draw', seat, n: got.length });
  if (got.length && canPlay(got[0], topOf(g), g.color)) {
    g.phase = 'drawn';
    g.drawn = got[0];
  } else {
    evs.push({ type: 'pass', seat });
    g.turn = nextSeat(g, seat);
  }
  return evs;
}

/** 뽑은 카드를 내지 않고 넘기기 */
function pass(g, seat) {
  checkTurn(g, seat);
  if (g.phase !== 'drawn') err('먼저 카드를 내거나 뽑으세요.');
  g.phase = 'play';
  g.drawn = null;
  g.turn = nextSeat(g, seat);
  return [{ type: 'pass', seat }];
}

/** '마지막!' 외치기 (내고 나서 다음 사람이 움직이기 전까지) */
function callLast(g, seat) {
  if (g.phase === 'over') err('이미 끝난 판이에요.');
  if (g.unsafe === seat) {
    g.unsafe = -1;
    return [{ type: 'call', seat }];
  }
  if (g.hands[seat] && g.hands[seat].length <= 2) return []; // 이미 안전하거나 미리 누름: 그냥 넘어감
  err('카드가 한 장 남았을 때 외치는 거예요.');
}

/** 깜빡한 사람 지적하기 → 그 사람이 2장 */
function catchLast(g, by) {
  if (g.phase === 'over') err('이미 끝난 판이에요.');
  const t = g.unsafe;
  if (t < 0) err('지적할 사람이 없어요.');
  if (t === by) err('나 자신은 지적할 수 없어요. 마지막!을 눌러요.');
  const evs = [];
  const got = drawCards(g, t, 2, evs);
  g.unsafe = -1;
  evs.push({ type: 'catch', by, target: t, n: got.length });
  return evs;
}

// ---------- 화면용 상태 (서버 view와 튜토리얼이 같이 씀) ----------
/** seat 자리 사람에게 보여 줄 상태: 내 패만, 남은 장수만 (seat -1: 관전) */
function publicView(g, seat) {
  const mine = seat >= 0 && g.hands[seat] ? g.hands[seat].slice() : [];
  const myTurn = seat === g.turn && g.phase !== 'over';
  let playable = [];
  if (myTurn) playable = g.phase === 'drawn' ? [g.drawn] : playableCodes(mine, topOf(g), g.color);
  return {
    hand: mine,
    counts: g.hands.map((h) => h.length),
    pile: g.discard.slice(-6),
    discardCount: g.discard.length,
    drawCount: g.draw.length,
    color: g.color,
    dir: g.dir,
    turn: g.turn,
    phase: g.phase,
    drawn: myTurn && g.phase === 'drawn' ? g.drawn : null,
    playable,
    unsafe: g.unsafe,
    winner: g.winner,
    moves: g.moves,
  };
}

// ---------- 봇 ----------
function colorCounts(hand) {
  const n = { c: 0, p: 0, o: 0, v: 0 };
  hand.forEach((c) => !isWild(c) && n[c[0]]++);
  return n;
}

/** 내 패에 가장 많은 색 */
function botColor(hand) {
  const n = colorCounts(hand);
  let best = COLORS[Math.floor(Math.random() * 4)];
  COLORS.forEach((c) => n[c] > n[best] && (best = c));
  return best;
}

function scoreCard(g, seat, code, difficulty) {
  const hand = g.hands[seat];
  const rest = hand.slice();
  rest.splice(rest.indexOf(code), 1);
  const cnt = colorCounts(rest);
  const nextN = g.hands[nextSeat(g, seat)].length;
  let minOpp = 99;
  g.hands.forEach((h, i) => i !== seat && (minOpp = Math.min(minOpp, h.length)));
  const danger = nextN <= 2 ? 2 : minOpp <= 2 ? 1 : 0;
  if (isWild(code)) {
    if (code === 'wF') return danger === 2 ? 70 : danger ? 12 : 2;
    return danger ? 6 : 1; // 색 바꾸기는 아껴 둠
  }
  let s = 10 + cnt[code[0]] * 3; // 같은 색이 많이 남는 쪽
  if (isNumber(code)) s += Number(code[1]) * 0.3;
  else {
    s += danger === 2 ? 35 : danger === 1 ? 14 : -4;
    if (difficulty === 'hard' && danger === 2 && code[1] === 'D') s += 6;
    if (code[1] === 'R' && g.n > 2 && danger === 1 && nextN > 2) s -= 10; // 방향을 바꾸면 위험한 사람에게 차례가 감
  }
  return s;
}

/** 봇의 한 수: { action:'play', code, color, call } | { action:'draw' } | { action:'pass' } */
function botChoose(g, seat, difficulty = 'normal') {
  const hand = g.hands[seat];
  const callP = CALL_P[difficulty] || CALL_P.normal;
  const mk = (code) => {
    const rest = hand.slice();
    rest.splice(rest.indexOf(code), 1);
    return { action: 'play', code, color: isWild(code) ? botColor(rest) : null, call: hand.length === 2 && Math.random() < callP };
  };
  if (g.phase === 'drawn') return mk(g.drawn);
  const opts = playableCodes(hand, topOf(g), g.color);
  if (!opts.length) return { action: 'draw' };
  if (difficulty === 'easy' && Math.random() < 0.45) return mk(opts[Math.floor(Math.random() * opts.length)]);
  let best = opts[0];
  let bs = -1e9;
  opts.forEach((c) => {
    const s = scoreCard(g, seat, c, difficulty) + Math.random() * (difficulty === 'hard' ? 0.5 : 2);
    if (s > bs) {
      bs = s;
      best = c;
    }
  });
  return mk(best);
}

/** 봇의 한 수를 바로 적용 (이벤트 목록 반환) */
function botStep(g, seat, difficulty) {
  const m = botChoose(g, seat, difficulty);
  if (m.action === 'draw') return draw(g, seat);
  if (m.action === 'pass') return pass(g, seat);
  return play(g, seat, m.code, { color: m.color, call: m.call });
}

// ---------- 자가 테스트 ----------
function runSelfTests() {
  const results = [];
  const ok = (name, pass) => results.push({ name, pass: !!pass });
  const deck = makeDeck();
  ok('카드는 모두 108장', deck.length === DECK_SIZE);
  ok('숫자 0은 색마다 1장', COLORS.every((c) => deck.filter((x) => x === c + '0').length === 1));
  ok('숫자 7은 색마다 2장', COLORS.every((c) => deck.filter((x) => x === c + '7').length === 2));
  ok('+2는 색마다 2장', COLORS.every((c) => deck.filter((x) => x === c + 'D').length === 2));
  ok('색 바꾸기 4장, +4 4장', deck.filter((x) => x === 'wW').length === 4 && deck.filter((x) => x === 'wF').length === 4);
  ok('이름: 분필 7', cardName('c7') === '분필 7' && cardName('pS') === '형광 건너뛰기' && cardName('wF') === '+4');
  ok('정렬: 색 → 숫자', ['wW', 'p3', 'c9', 'cS', 'c1'].sort(compareCodes).join() === 'c1,c9,cS,p3,wW');
  ok('같은 색이면 냄', canPlay('c2', 'c9', 'c'));
  ok('같은 숫자면 냄', canPlay('p9', 'c9', 'c'));
  ok('같은 기호면 냄', canPlay('pS', 'cS', 'c'));
  ok('다르면 못 냄', !canPlay('p2', 'c9', 'c'));
  ok('색 바꾸기 뒤에는 고른 색', canPlay('o4', 'wW', 'o') && !canPlay('c4', 'wW', 'o'));
  ok('색 바꾸기는 언제나', canPlay('wF', 'c9', 'c'));

  // 처음 판
  const g0 = newGame(4);
  ok('7장씩 나눔', g0.hands.every((h) => h.length === HAND_SIZE));
  ok('첫 버린 카드는 숫자', isNumber(topOf(g0)) && g0.color === topOf(g0)[0]);
  ok('처음 카드 수 보존', totalCards(g0) === DECK_SIZE);

  // 꾸민 판으로 기능 카드 확인
  const fixed = (n, hands, top, rest) => {
    const g = newGame(n);
    g.hands = hands.map((h) => h.slice());
    g.discard = [top];
    g.color = top[0];
    g.draw = rest || makeDeck().slice(0, 30);
    g.turn = 0;
    g.dir = 1;
    return g;
  };
  let g = fixed(3, [['cS', 'c1', 'c2'], ['p1', 'p2'], ['o1', 'o2']], 'c5');
  play(g, 0, 'cS');
  ok('건너뛰기: 1번 건너 2번 차례', g.turn === 2);
  g = fixed(3, [['cR', 'c1', 'c2'], ['p1'], ['o1']], 'c5');
  play(g, 0, 'cR');
  ok('3인 방향 바꾸기: 거꾸로 2번 차례', g.turn === 2 && g.dir === -1);
  g = fixed(2, [['cR', 'c1', 'c2'], ['p1']], 'c5');
  play(g, 0, 'cR');
  ok('2인 방향 바꾸기 = 건너뛰기', g.turn === 0);
  g = fixed(3, [['cD', 'c1', 'c2'], ['p1'], ['o1']], 'c5');
  play(g, 0, 'cD');
  ok('+2: 다음 사람 2장 뽑고 건너뜀', g.hands[1].length === 3 && g.turn === 2);
  g = fixed(3, [['wF', 'c1', 'c2'], ['p1'], ['o1']], 'c5');
  let threw = false;
  try {
    play(g, 0, 'wF');
  } catch (e) {
    threw = true;
  }
  ok('+4는 색을 골라야 함', threw);
  play(g, 0, 'wF', { color: 'v' });
  ok('+4: 4장 뽑고 건너뜀, 색은 잉크', g.hands[1].length === 5 && g.turn === 2 && g.color === 'v');
  threw = false;
  try {
    play(g, 1, 'p1');
  } catch (e) {
    threw = true;
  }
  ok('남의 차례에는 못 냄', threw);
  // 마지막! / 지적
  g = fixed(3, [['c1', 'c2'], ['p1', 'p3', 'p5'], ['o1', 'o2']], 'c5');
  play(g, 0, 'c1');
  ok('안 외치면 지적 대상', g.unsafe === 0);
  catchLast(g, 2);
  ok('지적당하면 2장', g.hands[0].length === 3 && g.unsafe === -1);
  g = fixed(3, [['c1', 'c2'], ['p1', 'p3', 'p5'], ['o1', 'o2']], 'c5');
  play(g, 0, 'c1', { call: true });
  ok('같이 외치면 안전', g.unsafe === -1);
  g = fixed(3, [['c1', 'c2'], ['p1', 'p3', 'p5'], ['o1', 'o2']], 'c5');
  play(g, 0, 'c1');
  callLast(g, 0);
  ok('내고 나서 외쳐도 안전', g.unsafe === -1);
  g = fixed(3, [['c1', 'c2'], ['p1', 'p3', 'p5'], ['o1', 'o2']], 'c5');
  play(g, 0, 'c1');
  draw(g, 1);
  ok('다음 사람이 움직이면 지적 기회 끝', g.unsafe === -1);
  // 뽑기: 낼 수 있으면 'drawn'
  g = fixed(2, [['p1'], ['o1']], 'c5', ['c7', 'p2', 'p3']);
  draw(g, 0);
  ok('뽑은 카드를 낼 수 있으면 고르기', g.phase === 'drawn' && g.drawn === 'c7' && g.turn === 0);
  threw = false;
  try {
    play(g, 0, 'p1');
  } catch (e) {
    threw = true;
  }
  ok('뽑은 뒤엔 그 카드만', threw);
  pass(g, 0);
  ok('넘기면 다음 사람', g.turn === 1 && g.phase === 'play');
  g = fixed(2, [['p1'], ['o1']], 'c5', ['o2', 'p2', 'p3']);
  draw(g, 0);
  ok('낼 수 없으면 바로 넘어감', g.turn === 1);
  // 재활용
  g = fixed(2, [['p1', 'p2'], ['o1', 'o2']], 'c5', []);
  g.discard = ['c1', 'c2', 'c3', 'c5'];
  draw(g, 0);
  ok('더미가 없으면 버린 더미를 섞어 씀', g.discard.length === 1 && g.discard[0] === 'c5' && g.hands[0].length === 3 && g.draw.length === 2);
  // 승리
  g = fixed(2, [['c1'], ['o1']], 'c5');
  const evs = play(g, 0, 'c1');
  ok('손패를 다 내면 승리', g.winner === 0 && g.phase === 'over' && evs.some((e) => e.type === 'end'));
  // 봇 선택
  g = fixed(3, [['wF', 'c1', 'c2', 'c3'], ['p1'], ['o1', 'o2', 'o3']], 'c5');
  ok('다음 사람이 1장이면 +4를 씀', botChoose(g, 0, 'hard').code === 'wF');
  g = fixed(3, [['c1', 'pS', 'p7', 'p8', 'p9'], ['p1', 'p2', 'p3', 'p4'], ['o1', 'o2', 'o3']], 'c5');
  g.discard = ['p1'];
  g.color = 'p';
  ok('평소엔 같은 색 많은 쪽 숫자', ['p7', 'p8', 'p9'].indexOf(botChoose(g, 0, 'hard').code) >= 0);
  ok('색은 내 패에 많은 색', botColor(['o1', 'o2', 'c1', 'wW']) === 'o');

  // 무작위 2,000판 봇끼리
  let bad = 0;
  let unfinished = 0;
  let firstErr = '';
  for (let k = 0; k < 2000; k++) {
    const n = 2 + (k % 5);
    const t = newGame(n);
    const diffs = ['easy', 'normal', 'hard'];
    let guard = 0;
    try {
      while (t.phase !== 'over' && guard++ < 4000) {
        // 가끔 지적 / 외치기
        if (t.unsafe >= 0 && Math.random() < 0.3) {
          if (Math.random() < 0.5) callLast(t, t.unsafe);
          else catchLast(t, (t.unsafe + 1) % n);
        }
        const before = totalCards(t);
        botStep(t, t.turn, diffs[(t.turn + k) % 3]);
        if (totalCards(t) !== before || totalCards(t) !== DECK_SIZE) bad++;
        if (t.turn < 0 || t.turn >= n) bad++;
      }
      if (t.phase !== 'over') unfinished++;
      else if (t.hands[t.winner].length !== 0) bad++;
    } catch (e) {
      bad++;
      firstErr = firstErr || e.message;
    }
  }
  ok('봇끼리 무작위 2,000판 오류 0 · 카드 보존' + (firstErr ? ' (' + firstErr + ')' : ''), bad === 0);
  ok('2,000판 모두 끝까지 감 (미완 ' + unfinished + ')', unfinished === 0);
  const passed = results.filter((r) => r.pass).length;
  return { passed, total: results.length, results };
}

return { COLORS, COLOR_NAME, COLOR_HEX, COLOR_ICON, VALUE_NAME, VALUE_ORDER, HAND_SIZE, DECK_SIZE, MAX_PLAYERS, CALL_P, CATCH_P, makeDeck, shuffle, isWild, isNumber, isAction, cardName, compareCodes, canPlay, playableCodes, topOf, nextSeat, totalCards, newGame, play, draw, pass, callLast, catchLast, publicView, botColor, botChoose, botStep, runSelfTests };
})();

// ==================== CBRules (games/code-breaker/js/rules.js) ====================
const CBRules = (() => {
// 비밀번호 해독반 — 순수 규칙 엔진 + 봇 + 자가 테스트 (브라우저·앱스크립트 공용, import 없음)
// 타일: { id, c: 'b'|'w', n: 0..11 | 12(조커), up: 공개됨 }
// 줄(row)은 언제나 조커를 뺀 타일이 오름차순 (같은 숫자면 검정이 왼쪽). 조커는 아무 자리나.

const JOKER = 12;
const COLORS = ['b', 'w'];
const COLOR_NAME = { b: '검정', w: '흰색' };
const PHASE = { SETUP: 'setup', DRAW: 'draw', PLACE: 'place', GUESS: 'guess', DECIDE: 'decide', PENALTY: 'penalty', OVER: 'over' };

const dealCount = (n) => (n <= 3 ? 4 : 3);
const tileKey = (t) => t.n * 2 + (t.c === 'w' ? 1 : 0);
const numName = (n) => (n === JOKER ? '조커' : String(n));
const tileName = (t) => COLOR_NAME[t.c] + ' ' + numName(t.n);

/** 26개 타일 (검정 0~11, 흰색 0~11, 조커 2) */
function fullSet() {
  const out = [];
  COLORS.forEach((c) => {
    for (let n = 0; n <= 11; n++) out.push({ c, n });
    out.push({ c, n: JOKER });
  });
  return out;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

/** 조커가 아닌 타일 t를 줄에 넣을 자리: t보다 큰 첫 번째 숫자 타일 바로 앞 (없으면 맨 끝) */
function sortedIndex(row, t) {
  const k = tileKey(t);
  for (let i = 0; i < row.length; i++) if (row[i].n !== JOKER && tileKey(row[i]) > k) return i;
  return row.length;
}

/** 줄이 규칙대로 정렬돼 있는지 (조커 제외) */
function rowSorted(row) {
  let last = -1;
  for (const t of row) {
    if (t.n === JOKER) continue;
    if (tileKey(t) <= last) return false;
    last = tileKey(t);
  }
  return true;
}

function newGame(n) {
  if (n < 2 || n > 4) throw new Error('2~4명이 할 수 있어요.');
  const pile = shuffle(fullSet()).map((t, i) => ({ id: i + 1, c: t.c, n: t.n, up: false }));
  const g = {
    gid: Math.floor(Math.random() * 1e9),
    n,
    pile,
    rows: [],
    hold: [],
    out: [],
    turn: Math.floor(Math.random() * n),
    phase: PHASE.SETUP,
    streak: 0,
    fresh: 0, // 이번 차례에 뽑은 타일 id (0: 없음)
    history: [], // { by, target, id, pos, guess, ok }
    winner: -1,
    turns: 0,
  };
  const per = dealCount(n);
  for (let s = 0; s < n; s++) {
    const got = pile.splice(0, per);
    const row = [];
    const hold = [];
    got.forEach((t) => (t.n === JOKER ? hold.push(t) : row.splice(sortedIndex(row, t), 0, t)));
    g.rows.push(row);
    g.hold.push(hold);
    g.out.push(false);
  }
  if (!g.hold.some((h) => h.length)) beginTurn(g);
  return g;
}

const hiddenCount = (row) => row.filter((t) => !t.up).length;
const alive = (g) => g.out.map((o, i) => (o ? -1 : i)).filter((i) => i >= 0);
const pileCount = (g) => ({ b: g.pile.filter((t) => t.c === 'b').length, w: g.pile.filter((t) => t.c === 'w').length });

function beginTurn(g) {
  g.streak = 0;
  g.fresh = 0;
  g.phase = g.pile.length ? PHASE.DRAW : PHASE.GUESS;
}

function nextTurn(g) {
  g.turns++;
  for (let k = 1; k <= g.n; k++) {
    const s = (g.turn + k) % g.n;
    if (!g.out[s]) {
      g.turn = s;
      break;
    }
  }
  beginTurn(g);
}

function checkOut(g, seat, res) {
  if (!g.out[seat] && g.rows[seat].length && hiddenCount(g.rows[seat]) === 0 && !g.hold[seat].length) {
    g.out[seat] = true;
    res.out = (res.out || []).concat(seat);
  }
  const live = alive(g);
  if (live.length <= 1) {
    g.winner = live.length ? live[0] : -1;
    g.phase = PHASE.OVER;
    res.over = true;
  }
}

/** 조커 자리 고르기 (처음 나눔 또는 뽑은 직후). idx: 0..줄 길이 */
function placeJoker(g, seat, idx) {
  const h = g.hold[seat];
  if (!h || !h.length) throw new Error('자리를 고를 조커가 없어요.');
  if (g.phase === PHASE.PLACE) {
    if (seat !== g.turn) throw new Error('내 차례가 아니에요.');
  } else if (g.phase !== PHASE.SETUP) throw new Error('지금은 조커를 놓을 수 없어요.');
  const row = g.rows[seat];
  const i = Number(idx);
  if (!Number.isInteger(i) || i < 0 || i > row.length) throw new Error('그 자리에는 놓을 수 없어요.');
  const t = h.shift();
  row.splice(i, 0, t);
  const res = { type: 'place', seat, id: t.id, idx: i, c: t.c };
  if (g.phase === PHASE.PLACE) {
    if (!h.length) g.phase = PHASE.GUESS;
  } else if (!g.hold.some((x) => x.length)) beginTurn(g);
  return res;
}

/** 가운데 더미에서 원하는 색 1개 뽑기 */
function draw(g, seat, color) {
  if (g.phase !== PHASE.DRAW) throw new Error('지금은 뽑을 수 없어요.');
  if (seat !== g.turn) throw new Error('내 차례가 아니에요.');
  if (!COLORS.includes(color)) throw new Error('검정이나 흰색을 고르세요.');
  const i = g.pile.findIndex((t) => t.c === color);
  if (i < 0) throw new Error(COLOR_NAME[color] + ' 타일이 다 떨어졌어요. 다른 색을 고르세요.');
  const t = g.pile.splice(i, 1)[0];
  g.fresh = t.id;
  const res = { type: 'draw', seat, id: t.id, c: color };
  if (t.n === JOKER) {
    g.hold[seat].push(t);
    g.phase = PHASE.PLACE;
    res.idx = -1;
  } else {
    const row = g.rows[seat];
    res.idx = sortedIndex(row, t);
    row.splice(res.idx, 0, t);
    g.phase = PHASE.GUESS;
  }
  return res;
}

/** 다른 사람의 숨긴 타일 하나를 골라 숫자(또는 조커=12) 추측 */
function guess(g, seat, target, id, value) {
  if (g.phase !== PHASE.GUESS) throw new Error('지금은 추리할 수 없어요.');
  if (seat !== g.turn) throw new Error('내 차례가 아니에요.');
  const ts = Number(target);
  if (!Number.isInteger(ts) || ts < 0 || ts >= g.n || ts === seat) throw new Error('다른 사람의 타일을 고르세요.');
  if (g.out[ts]) throw new Error('이미 탈락한 사람이에요.');
  const row = g.rows[ts];
  const pos = row.findIndex((t) => t.id === Number(id));
  if (pos < 0) throw new Error('그 타일을 찾을 수 없어요.');
  const t = row[pos];
  if (t.up) throw new Error('이미 공개된 타일이에요.');
  const v = Number(value);
  if (!Number.isInteger(v) || v < 0 || v > JOKER) throw new Error('0~11 또는 조커를 고르세요.');
  const ok = t.n === v;
  g.history.push({ by: seat, target: ts, id: t.id, pos: pos + 1, guess: v, ok });
  const res = { type: 'guess', seat, target: ts, id: t.id, pos: pos + 1, guess: v, ok };
  if (ok) {
    t.up = true;
    res.c = t.c;
    res.n = t.n;
    g.streak++;
    checkOut(g, ts, res);
    if (!res.over) g.phase = PHASE.DECIDE;
  } else {
    const mine = g.rows[seat].find((x) => x.id === g.fresh);
    if (mine) {
      mine.up = true;
      res.reveal = { id: mine.id, c: mine.c, n: mine.n };
      checkOut(g, seat, res);
      if (!res.over) nextTurn(g);
    } else g.phase = PHASE.PENALTY;
  }
  return res;
}

/** 틀렸는데 뽑은 타일이 없으면: 내 숨긴 타일 하나를 직접 공개 */
function penalty(g, seat, id) {
  if (g.phase !== PHASE.PENALTY) throw new Error('지금은 공개할 필요가 없어요.');
  if (seat !== g.turn) throw new Error('내 차례가 아니에요.');
  const t = g.rows[seat].find((x) => x.id === Number(id));
  if (!t || t.up) throw new Error('내 숨긴 타일을 고르세요.');
  t.up = true;
  const res = { type: 'reveal', seat, id: t.id, c: t.c, n: t.n };
  checkOut(g, seat, res);
  if (!res.over) nextTurn(g);
  return res;
}

/** 맞힌 뒤: 계속 추리(true) / 멈추기(false) */
function decide(g, seat, more) {
  if (g.phase !== PHASE.DECIDE) throw new Error('지금은 고를 수 없어요.');
  if (seat !== g.turn) throw new Error('내 차례가 아니에요.');
  if (more) {
    g.phase = PHASE.GUESS;
    return { type: 'more', seat };
  }
  nextTurn(g);
  return { type: 'stop', seat };
}

/** 지금 행동해야 하는 자리 (처음 조커 놓기는 조커가 남은 첫 자리) */
function actorOf(g) {
  if (g.phase === PHASE.OVER) return -1;
  if (g.phase === PHASE.SETUP) return g.hold.findIndex((h) => h.length);
  return g.turn;
}

// ---------------- 추리 (봇과 힌트가 같이 씀) ----------------

/**
 * seat가 아는 정보만으로 각 숨긴 타일의 후보 숫자 목록을 구함
 * rows: [[{id,c,n|null,up}]] — n은 '보이는 경우'만 (내 타일 / 공개된 타일)
 * history: [{id, guess, ok}] 틀린 추측은 그 타일의 후보에서 뺌
 * 돌려줌: { [id]: [숫자…] }
 */
function candidates(rows, seat, history, holdMine) {
  const known = new Set();
  const mark = (t) => t.n != null && known.add(t.c + t.n);
  rows.forEach((r) => r.forEach(mark));
  (holdMine || []).forEach(mark);
  const wrong = {};
  (history || []).forEach((h) => {
    if (!h.ok) (wrong[h.id] = wrong[h.id] || []).push(h.guess);
  });
  const out = {};
  rows.forEach((row, s) => {
    if (s === seat) return;
    // 처음 후보: 같은 색 중 아직 모르는 숫자
    const cand = row.map((t) => {
      if (t.n != null) return null;
      const list = [];
      for (let v = 0; v <= JOKER; v++) if (!known.has(t.c + v) && !(wrong[t.id] || []).includes(v)) list.push(v);
      return list;
    });
    // 정렬 규칙으로 좁히기: 조커일 수 없는 이웃은 경계가 됨 (몇 번 반복)
    const keyOf = (t, v) => v * 2 + (t.c === 'w' ? 1 : 0);
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < row.length; i++) {
        if (!cand[i]) continue;
        let lo = -1;
        for (let j = i - 1; j >= 0; j--) {
          const t = row[j];
          if (t.n != null) {
            if (t.n === JOKER) continue;
            lo = tileKey(t);
            break;
          }
          if (cand[j].includes(JOKER)) continue;
          lo = Math.min(...cand[j].map((v) => keyOf(t, v)));
          break;
        }
        let hi = 999;
        for (let j = i + 1; j < row.length; j++) {
          const t = row[j];
          if (t.n != null) {
            if (t.n === JOKER) continue;
            hi = tileKey(t);
            break;
          }
          if (cand[j].includes(JOKER)) continue;
          hi = Math.max(...cand[j].map((v) => keyOf(t, v)));
          break;
        }
        const t = row[i];
        const next = cand[i].filter((v) => v === JOKER || (keyOf(t, v) > lo && keyOf(t, v) < hi));
        cand[i] = next.length ? next : cand[i];
      }
    }
    row.forEach((t, i) => cand[i] && (out[t.id] = cand[i]));
  });
  return out;
}

/** 엔진 상태 g를 seat 눈높이로 가린 줄 */
function rowsSeenBy(g, seat) {
  return g.rows.map((r, s) => r.map((t) => ({ id: t.id, c: t.c, n: t.up || s === seat ? t.n : null, up: t.up })));
}

const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

/**
 * 봇이 지금 할 일. 돌려줌: { action: 'draw'|'place'|'guess'|'decide'|'penalty', ... }
 * difficulty: easy | normal | hard
 */
function botAction(g, seat, difficulty = 'normal') {
  const d = difficulty;
  if (g.phase === PHASE.SETUP || g.phase === PHASE.PLACE) {
    return { action: 'place', idx: Math.floor(Math.random() * (g.rows[seat].length + 1)) };
  }
  if (g.phase === PHASE.DRAW) {
    const pc = pileCount(g);
    let color;
    if (!pc.b) color = 'w';
    else if (!pc.w) color = 'b';
    else color = d === 'hard' ? (pc.b >= pc.w ? 'b' : 'w') : pickOne(COLORS);
    return { action: 'draw', color };
  }
  if (g.phase === PHASE.PENALTY) {
    const hid = g.rows[seat].filter((t) => !t.up);
    // 어려움: 가장 큰 숫자(맞히기 쉬운 끝자리)보다 가운데 타일을 공개해 정보를 덜 줌
    return { action: 'penalty', id: (d === 'hard' && hid.length > 2 ? hid[Math.floor(hid.length / 2)] : pickOne(hid)).id };
  }
  const opts = targetsWithCandidates(g, seat);
  if (g.phase === PHASE.DECIDE) {
    if (!opts.length) return { action: 'decide', more: false };
    const best = Math.min(...opts.map((o) => o.cand.length));
    let more;
    if (d === 'easy') more = Math.random() < 0.3;
    else if (d === 'normal') more = best <= 2 ? Math.random() < 0.7 : Math.random() < 0.25;
    else {
      const p = 1 / best;
      const myHidden = hiddenCount(g.rows[seat]);
      // 뽑은 타일이 없으면 틀려도 고를 수 있지만, 숨긴 게 적으면 조심
      more = p >= 0.99 || (p >= 0.5 && myHidden >= 2) || (p >= 0.34 && myHidden >= 4 && g.streak < 2);
    }
    return { action: 'decide', more };
  }
  // GUESS
  let o;
  if (d === 'hard') {
    const best = Math.min(...opts.map((x) => x.cand.length));
    o = pickOne(opts.filter((x) => x.cand.length === best));
  } else o = pickOne(opts);
  let v;
  if (d === 'easy' && Math.random() < 0.6) {
    v = Math.random() < 0.08 ? JOKER : Math.floor(Math.random() * 12);
  } else {
    // 조커 후보는 확률이 낮으니 숫자를 먼저 (어려움)
    const nums = o.cand.filter((x) => x !== JOKER);
    v = d === 'hard' && nums.length ? pickOne(nums) : pickOne(o.cand);
  }
  return { action: 'guess', target: o.seat, id: o.id, value: v };
}

function targetsWithCandidates(g, seat) {
  const cand = candidates(rowsSeenBy(g, seat), seat, g.history, g.hold[seat]);
  const opts = [];
  g.rows.forEach((row, s) => {
    if (s === seat || g.out[s]) return;
    row.forEach((t) => !t.up && opts.push({ seat: s, id: t.id, cand: cand[t.id] || [t.n] }));
  });
  return opts;
}

/** 봇 행동을 실제로 적용 (자가 테스트·서버 공용) */
function applyAction(g, seat, a) {
  switch (a.action) {
    case 'place':
      return placeJoker(g, seat, a.idx);
    case 'draw':
      return draw(g, seat, a.color);
    case 'guess':
      return guess(g, seat, a.target, a.id, a.value);
    case 'decide':
      return decide(g, seat, !!a.more);
    case 'penalty':
      return penalty(g, seat, a.id);
    default:
      throw new Error('알 수 없는 동작이에요.');
  }
}

// ---------------- 자가 테스트 ----------------
function runSelfTests(games = 2000) {
  const results = [];
  const check = (name, fn) => {
    try {
      const r = fn();
      results.push({ name, ok: r !== false });
    } catch (e) {
      results.push({ name, ok: false, error: String(e && e.message) });
    }
  };
  check('타일 26개', () => fullSet().length === 26);
  check('정렬 자리', () => {
    const row = [
      { c: 'b', n: 2 },
      { c: 'w', n: 5 },
    ];
    return sortedIndex(row, { c: 'w', n: 2 }) === 1 && sortedIndex(row, { c: 'b', n: 5 }) === 1 && sortedIndex(row, { c: 'b', n: 9 }) === 2;
  });
  check('후보 좁히기', () => {
    // 상대 줄: 흰3(공개) [검정 ?] 흰5(공개), 내가 검정4를 가짐 → 검정 5 또는 조커
    const rows = [
      [{ id: 1, c: 'b', n: 4, up: false }],
      [
        { id: 2, c: 'w', n: 3, up: true },
        { id: 3, c: 'b', n: null, up: false },
        { id: 4, c: 'w', n: 5, up: true },
      ],
    ];
    const c = candidates(rows, 0, [], []);
    return c[3].join(',') === '5,12';
  });
  check('처음 나눔 장수', () => {
    const g2 = newGame(2);
    const g4 = newGame(4);
    const cnt = (g) => g.rows.map((r, i) => r.length + g.hold[i].length);
    return cnt(g2).every((x) => x === 4) && cnt(g4).every((x) => x === 3) && g4.pile.length === 14;
  });
  check(`봇끼리 ${games}판 (오류 0, 타일 보존, 정렬 유지)`, () => {
    const diffs = ['easy', 'normal', 'hard'];
    for (let k = 0; k < games; k++) {
      const n = 2 + (k % 3);
      const g = newGame(n);
      const lv = Array.from({ length: n }, () => diffs[Math.floor(Math.random() * 3)]);
      let guard = 0;
      while (g.phase !== PHASE.OVER) {
        if (++guard > 400) throw new Error('끝나지 않음');
        const s = actorOf(g);
        applyAction(g, s, botAction(g, s, lv[s]));
        const total = g.pile.length + g.rows.reduce((a, r) => a + r.length, 0) + g.hold.reduce((a, h) => a + h.length, 0);
        if (total !== 26) throw new Error('타일 수가 바뀜: ' + total);
        if (!g.rows.every(rowSorted)) throw new Error('정렬이 깨짐');
        if (guard % 7 === 0 && g.phase !== PHASE.OVER) {
          const t = actorOf(g);
          const c = candidates(rowsSeenBy(g, t), t, g.history, g.hold[t]);
          g.rows.forEach((r, s) => s !== t && r.forEach((x) => !x.up && !c[x.id].includes(x.n) && (() => { throw new Error('후보에서 정답이 빠짐'); })()));
        }
      }
      if (g.winner < 0 || g.out[g.winner] || alive(g).length !== 1) throw new Error('승자 판정 오류');
    }
    return true;
  });
  const passed = results.filter((r) => r.ok).length;
  return { passed, total: results.length, results };
}

return { JOKER, COLORS, COLOR_NAME, PHASE, dealCount, tileKey, numName, tileName, fullSet, sortedIndex, rowSorted, newGame, hiddenCount, alive, pileCount, placeJoker, draw, guess, penalty, decide, actorOf, candidates, rowsSeenBy, botAction, applyAction, runSelfTests };
})();

// ==================== NGRules (games/number-garden/js/rules.js) ====================
const NGRules = (() => {
// 숫자 블록 정원 — 순수 규칙 엔진 + 봇 + 자가 테스트 (브라우저와 앱스크립트 서버가 같이 씀)
// 타일 id: 0~103 = 벌(0/1)*52 + 꽃색(0~3)*13 + (숫자-1),  104·105 = 새싹(조커)
// 종류(kind): 0~51 = 꽃색*13 + (숫자-1), 52 = 새싹. 같은 종류는 그림이 같음.
// 판(board): 세트 배열 [[id, …], …]. 세트는 순서 없이 검사하고, 보여 줄 때만 orderSet으로 정렬.
//   꽃줄(런): 같은 꽃색 연속 숫자 3개 이상 / 꽃다발(그룹): 같은 숫자 서로 다른 꽃색 3~4개
//   새싹은 아무 타일 대신. 첫 등록은 내 패만으로 30점 이상, 그전엔 판을 건드릴 수 없음.

const COLORS = [
  { key: 'r', name: '동백', color: '#d1343c', light: '#fde3e3', mark: '●' },
  { key: 'y', name: '개나리', color: '#c77700', light: '#fff1cc', mark: '✚' },
  { key: 'b', name: '수국', color: '#2160c4', light: '#dfeaff', mark: '◆' },
  { key: 'p', name: '제비꽃', color: '#7a3bbf', light: '#eee2fb', mark: '▲' },
];
const JOKER_KIND = 52;
const TOTAL_TILES = 106;
const HAND_SIZE = 14;
const FIRST_MELD = 30;
const JOKER_POINTS = 30;
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 4;

const isJoker = (id) => id >= 104;
const kindOf = (id) => (id >= 104 ? JOKER_KIND : id % 52);
const numOf = (id) => (id >= 104 ? 0 : (id % 13) + 1);
const colorOf = (id) => (id >= 104 ? -1 : Math.floor((id % 52) / 13));
const kindNum = (k) => (k >= JOKER_KIND ? 0 : (k % 13) + 1);
const kindColor = (k) => (k >= JOKER_KIND ? -1 : Math.floor(k / 13));

function kindName(k) {
  k = Number(k);
  if (k >= JOKER_KIND) return '새싹(조커)';
  const c = COLORS[kindColor(k)];
  return c.name + c.mark + ' ' + kindNum(k);
}
const tileName = (id) => kindName(kindOf(id));

/** 손패 정렬: mode 'color' = 꽃색→숫자, 'num' = 숫자→꽃색. 새싹은 맨 뒤 */
function sortTiles(ids, mode) {
  const key = (id) => {
    if (isJoker(id)) return 10000 + id;
    return mode === 'num' ? numOf(id) * 100 + colorOf(id) * 10 + (id >= 52 ? 1 : 0) : colorOf(id) * 100 + numOf(id) * 2 + (id >= 52 ? 1 : 0);
  };
  return ids.slice().sort((a, b) => key(a) - key(b));
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

// ---------- 세트 판정 ----------
const BAD = '같은 꽃색 연속 숫자(꽃줄)나 같은 숫자 다른 꽃색(꽃다발)이 아니에요.';

/**
 * 세트 하나 검사 → { ok, kind:'run'|'group', value(점수 합, 새싹은 대신하는 숫자), reason }
 * 둘 다 되면 점수가 큰 쪽으로 봄
 */
function analyzeSet(ids) {
  const n = ids.length;
  if (n < 3) return { ok: false, value: 0, reason: '세트는 3개 이상이어야 해요.' };
  const real = [];
  for (const id of ids) if (!isJoker(id)) real.push(id);
  if (!real.length) return { ok: false, value: 0, reason: BAD };
  let best = null;
  // 꽃다발: 같은 숫자, 꽃색이 모두 다름, 3~4개
  if (n <= 4) {
    const num = numOf(real[0]);
    let mask = 0;
    let ok = true;
    for (const id of real) {
      const bit = 1 << colorOf(id);
      if (numOf(id) !== num || mask & bit) {
        ok = false;
        break;
      }
      mask |= bit;
    }
    if (ok) best = { ok: true, kind: 'group', value: num * n, num };
  }
  // 꽃줄: 같은 꽃색, 숫자가 겹치지 않고, 새싹으로 빈칸을 메워 이어지게
  if (n <= 13) {
    const c = colorOf(real[0]);
    let ok = true;
    let lo = 14;
    let hi = 0;
    let mask = 0;
    for (const id of real) {
      const v = numOf(id);
      if (colorOf(id) !== c || mask & (1 << v)) {
        ok = false;
        break;
      }
      mask |= 1 << v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (ok && hi - lo + 1 <= n) {
      const extra = n - (hi - lo + 1);
      const up = Math.min(extra, 13 - hi);
      hi += up;
      lo -= extra - up;
      const value = ((lo + hi) * n) / 2;
      if (!best || value > best.value) best = { ok: true, kind: 'run', value, lo, hi, color: c };
    }
  }
  return best || { ok: false, value: 0, reason: BAD };
}

/** 보여 줄 순서: 꽃줄은 숫자순(새싹은 대신하는 자리), 꽃다발은 꽃색순 */
function orderSet(ids) {
  const a = analyzeSet(ids);
  const jokers = ids.filter(isJoker).sort((x, y) => x - y);
  const real = ids.filter((id) => !isJoker(id));
  if (a.ok && a.kind === 'run') {
    const out = [];
    const byNum = {};
    real.forEach((id) => (byNum[numOf(id)] = id));
    let j = 0;
    for (let v = a.lo; v <= a.hi; v++) out.push(byNum[v] != null ? byNum[v] : jokers[j++]);
    return out;
  }
  if (a.ok) return real.sort((x, y) => colorOf(x) - colorOf(y)).concat(jokers);
  return real.sort((x, y) => numOf(x) - numOf(y) || colorOf(x) - colorOf(y)).concat(jokers);
}

/** 새싹이 대신하는 숫자 (보여 주기용): { jokerId: 숫자 } */
function jokerValues(ids) {
  const a = analyzeSet(ids);
  const out = {};
  if (!a.ok) return out;
  if (a.kind === 'group') ids.filter(isJoker).forEach((id) => (out[id] = a.num));
  else orderSet(ids).forEach((id, i) => isJoker(id) && (out[id] = a.lo + i));
  return out;
}

function handScore(hand) {
  let s = 0;
  for (const id of hand) s += isJoker(id) ? JOKER_POINTS : numOf(id);
  return s;
}

const setKey = (set) => set.slice().sort((a, b) => a - b).join(',');

// ---------- 게임 진행 ----------
function newGame(n, first) {
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new Error('2~4명이 할 수 있어요.');
  const pool = shuffle(Array.from({ length: TOTAL_TILES }, (_, i) => i));
  const hands = [];
  for (let i = 0; i < n; i++) hands.push(pool.splice(0, HAND_SIZE));
  return {
    n,
    hands,
    pool,
    board: [],
    turn: first == null ? Math.floor(Math.random() * n) : first,
    opened: new Array(n).fill(false),
    passes: 0,
    over: false,
    winner: -1,
    scores: null,
    turnNo: 1,
    last: null,
  };
}

/**
 * 턴 끝내기 검사 (게임을 바꾸지 않음) → { ok, reason, meld }
 * board: 턴이 끝난 뒤 판 전체, played: 이번 턴에 손에서 낸 id들
 */
function checkTurn(g, seat, board, played) {
  const no = (reason) => ({ ok: false, reason });
  if (g.over) return no('이미 끝난 판이에요.');
  if (seat !== g.turn) return no('아직 내 차례가 아니에요.');
  if (!Array.isArray(board) || !Array.isArray(played)) return no('잘못된 요청이에요.');
  if (!played.length) return no('손에서 1개 이상 내야 해요. 낼 게 없으면 ‘뽑고 넘기기’를 누르세요.');
  const hand = g.hands[seat];
  const handSet = {};
  hand.forEach((id) => (handSet[id] = 1));
  const playedSet = {};
  for (const id of played) {
    if (!Number.isInteger(id) || !handSet[id]) return no('내 패에 없는 타일이에요. 화면이 바뀌었을 수 있어요.');
    if (playedSet[id]) return no('같은 타일을 두 번 낼 수 없어요.');
    playedSet[id] = 1;
  }
  const oldSet = {};
  let oldCount = 0;
  g.board.forEach((s) => s.forEach((id) => ((oldSet[id] = 1), oldCount++)));
  const seen = {};
  let count = 0;
  for (const set of board) {
    if (!Array.isArray(set)) return no('잘못된 요청이에요.');
    for (const id of set) {
      if (!Number.isInteger(id) || seen[id]) return no('판의 타일이 이상해요. 되돌리기 후 다시 해 보세요.');
      if (!oldSet[id] && !playedSet[id]) return no('판에 없던 타일이 들어 있어요.');
      seen[id] = 1;
      count++;
    }
  }
  if (count !== oldCount + played.length) return no('판의 타일을 가져가거나 낸 타일이 빠졌어요. 판의 타일은 내 패로 가져올 수 없어요.');
  for (let i = 0; i < board.length; i++) {
    const a = analyzeSet(board[i]);
    if (!a.ok) return no(i + 1 + '번째 줄: ' + a.reason);
  }
  if (!g.opened[seat]) {
    const want = {};
    board.forEach((s) => {
      const k = setKey(s);
      want[k] = (want[k] || 0) + 1;
    });
    for (const s of g.board) {
      const k = setKey(s);
      if (!want[k]) return no('첫 등록 전에는 판의 세트를 건드릴 수 없어요.');
      want[k]--;
    }
    // 남은 세트 = 내 패로만 만든 새 세트
    const left = {};
    Object.keys(want).forEach((k) => (left[k] = want[k]));
    let meld = 0;
    board.forEach((s) => {
      const k = setKey(s);
      if (left[k] > 0) {
        left[k]--;
        meld += analyzeSet(s).value;
      }
    });
    if (meld < FIRST_MELD) return no('첫 등록은 내 패만으로 ' + FIRST_MELD + '점 이상이어야 해요 (지금 ' + meld + '점).');
    return { ok: true, meld };
  }
  return { ok: true, meld: 0 };
}

function nextTurn(g) {
  g.turn = (g.turn + 1) % g.n;
  g.turnNo++;
}

function finish(g, winner) {
  g.over = true;
  g.scores = g.hands.map(handScore);
  if (winner >= 0) g.winner = winner;
  else {
    let w = 0;
    for (let i = 1; i < g.n; i++) if (g.scores[i] < g.scores[w] || (g.scores[i] === g.scores[w] && g.hands[i].length < g.hands[w].length)) w = i;
    g.winner = w;
  }
}

/** 턴 끝내기 (검사 통과해야 함). 실패하면 예외 */
function playTurn(g, seat, board, played) {
  const c = checkTurn(g, seat, board, played);
  if (!c.ok) throw new Error(c.reason);
  const ps = {};
  played.forEach((id) => (ps[id] = 1));
  g.board = board.map((s) => orderSet(s));
  g.hands[seat] = g.hands[seat].filter((id) => !ps[id]);
  const firstMeld = !g.opened[seat];
  g.opened[seat] = true;
  g.passes = 0;
  g.last = { seat, type: 'play', ids: played.slice(), firstMeld, meld: c.meld };
  if (!g.hands[seat].length) finish(g, seat);
  else nextTurn(g);
  return { played: played.length, firstMeld, meld: c.meld, over: g.over };
}

/** 뽑고 넘기기 (더미가 비었으면 그냥 넘기기). 아무도 못 내고 한 바퀴 돌면 끝 */
function drawTurn(g, seat) {
  if (g.over) throw new Error('이미 끝난 판이에요.');
  if (seat !== g.turn) throw new Error('아직 내 차례가 아니에요.');
  let drawn = null;
  if (g.pool.length) {
    drawn = g.pool.pop();
    g.hands[seat].push(drawn);
    g.passes = 0;
    g.last = { seat, type: 'draw' };
  } else {
    g.passes++;
    g.last = { seat, type: 'pass' };
    if (g.passes >= g.n) {
      finish(g, -1);
      return { drawn, over: true };
    }
  }
  nextTurn(g);
  return { drawn, over: false };
}

// ---------- 봇 ----------
const BUDGET = { easy: 150, normal: 1500, hard: 6000 };

/** 손패(종류별 개수)로 만들 수 있는 세트 후보: { kinds, j(새싹 수), size, value } */
function candidates(cnt, jokers) {
  const out = [];
  // 꽃다발
  for (let num = 1; num <= 13; num++) {
    const cols = [];
    for (let c = 0; c < 4; c++) if (cnt[c * 13 + num - 1]) cols.push(c);
    const m = cols.length;
    for (let mask = 1; mask < 1 << m; mask++) {
      const kinds = [];
      for (let b = 0; b < m; b++) if (mask & (1 << b)) kinds.push(cols[b] * 13 + num - 1);
      for (let size = Math.max(3, kinds.length); size <= 4; size++) {
        const j = size - kinds.length;
        if (j <= jokers) out.push({ kinds, j, size, value: num * size });
      }
    }
  }
  // 꽃줄
  for (let c = 0; c < 4; c++) {
    for (let lo = 1; lo <= 11; lo++) {
      let miss = 0;
      const kinds = [];
      for (let hi = lo; hi <= 13; hi++) {
        const k = c * 13 + hi - 1;
        if (cnt[k]) kinds.push(k);
        else miss++;
        if (miss > jokers) break;
        if (hi - lo >= 2 && (cnt[c * 13 + lo - 1] || cnt[k])) out.push({ kinds: kinds.slice(), j: miss, size: hi - lo + 1, value: ((lo + hi) * (hi - lo + 1)) / 2 });
      }
    }
  }
  out.sort((a, b) => b.size - a.size || b.value - a.value);
  return out;
}

/** 서로 겹치지 않는 세트 조합 고르기 (예산 안에서): 낸 타일 수 최대, 같으면 점수 최대 */
function chooseSets(cands, cnt, jokers, minValue, budget) {
  let nodes = 0;
  let best = null;
  const pick = [];
  const dfs = (start, tiles, value, jUsed) => {
    if (value >= minValue && tiles > 0 && (!best || tiles > best.tiles || (tiles === best.tiles && value > best.value))) best = { tiles, value, sets: pick.slice() };
    for (let i = start; i < cands.length; i++) {
      if (++nodes > budget) return;
      const cd = cands[i];
      if (cd.j + jUsed > jokers) continue;
      let ok = true;
      for (const k of cd.kinds) if (!cnt[k]) ok = false;
      if (!ok) continue;
      for (const k of cd.kinds) cnt[k]--;
      pick.push(cd);
      dfs(i, tiles + cd.size, value + cd.value, jUsed + cd.j);
      pick.pop();
      for (const k of cd.kinds) cnt[k]++;
    }
  };
  dfs(0, 0, 0, 0);
  return best;
}

/** 끝 타일을 빼도 남은 세트가 유효한 '빌릴 수 있는' 타일들 */
function spareTiles(set) {
  if (set.length < 4) return [];
  const a = analyzeSet(set);
  if (!a.ok) return [];
  if (a.kind === 'group') return set.slice();
  const o = orderSet(set);
  return [o[0], o[o.length - 1]];
}

/**
 * 봇의 한 턴 → { board, played } 또는 null(뽑고 넘기기)
 * 쉬움: 탐색 얕게, 가끔 붙이기를 놓침 / 보통: 세트 + 붙이기 / 어려움: 깊게 + 판의 끝 타일 빌려 새 세트
 */
function botTurn(g, seat, difficulty) {
  const diff = BUDGET[difficulty] ? difficulty : 'normal';
  const hand = g.hands[seat].slice();
  const opened = g.opened[seat];
  const jokerIds = hand.filter(isJoker);
  const cnt = new Array(53).fill(0);
  hand.forEach((id) => isJoker(id) || cnt[kindOf(id)]++);
  const cands = candidates(cnt, jokerIds.length);
  const best = chooseSets(cands, cnt, jokerIds.length, opened ? 0 : FIRST_MELD, BUDGET[diff]);
  if (!opened && !best) return null;
  // 고른 세트를 실제 id로
  const left = hand.slice();
  const take = (pred) => {
    const i = left.findIndex(pred);
    return i >= 0 ? left.splice(i, 1)[0] : null;
  };
  const newSets = [];
  if (best)
    for (const cd of best.sets) {
      const set = cd.kinds.map((k) => take((id) => !isJoker(id) && kindOf(id) === k));
      for (let j = 0; j < cd.j; j++) set.push(take(isJoker));
      newSets.push(set);
    }
  const board = g.board.map((s) => s.slice());
  const oldCount = board.length;
  newSets.forEach((s) => board.push(s));
  // 붙이기: 남은 타일을 판의 세트에 (첫 등록 전엔 이번에 만든 세트에만)
  const attachFrom = opened ? 0 : oldCount;
  const sloppy = diff === 'easy';
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 30) {
    changed = false;
    for (let t = 0; t < left.length; t++) {
      const id = left[t];
      if (isJoker(id) && left.some((x) => !isJoker(x))) continue; // 새싹은 마지막에
      if (sloppy && Math.random() < 0.35) continue;
      for (let b = attachFrom; b < board.length; b++) {
        if (analyzeSet(board[b].concat([id])).ok) {
          board[b].push(id);
          left.splice(t, 1);
          t--;
          changed = true;
          break;
        }
      }
    }
    // 어려움: 판의 끝 타일을 빌려 손의 두 장과 새 세트
    if (!changed && diff === 'hard' && opened && left.length >= 2) {
      outer: for (let b = 0; b < board.length; b++) {
        for (const sp of spareTiles(board[b])) {
          for (let x = 0; x < left.length; x++) {
            if (isJoker(left[x])) continue;
            for (let y = x + 1; y < left.length; y++) {
              if (isJoker(left[y])) continue;
              const trio = [left[x], left[y], sp];
              if (analyzeSet(trio).ok) {
                board[b] = board[b].filter((id) => id !== sp);
                board.push(trio);
                left.splice(y, 1);
                left.splice(x, 1);
                changed = true;
                break outer;
              }
            }
          }
        }
      }
    }
  }
  const leftSet = {};
  left.forEach((id) => (leftSet[id] = 1));
  const played = hand.filter((id) => !leftSet[id]);
  if (!played.length) return null;
  const out = { board, played };
  return checkTurn(g, seat, board, played).ok ? out : null;
}

// ---------- 자가 테스트 ----------
const T = (c, n, copy = 0) => copy * 52 + c * 13 + n - 1;

function runSelfTests(games = 2000) {
  const results = [];
  const ok = (name, cond) => results.push({ name, pass: !!cond });
  const J1 = 104;
  const J2 = 105;
  ok('타일 106개, 종류 53가지', TOTAL_TILES === 106 && kindOf(J2) === 52 && kindOf(T(3, 13, 1)) === 51);
  ok('꽃줄 동백 3-4-5 = 12점', analyzeSet([T(0, 3), T(0, 4), T(0, 5)]).value === 12);
  ok('꽃다발 7 세 색 = 21점', analyzeSet([T(0, 7), T(1, 7), T(2, 7)]).kind === 'group');
  ok('같은 색 7 두 개 꽃다발은 안 됨', !analyzeSet([T(0, 7), T(0, 7, 1), T(2, 7)]).ok);
  ok('두 개짜리는 세트 아님', !analyzeSet([T(0, 3), T(0, 4)]).ok);
  ok('다른 색 섞인 꽃줄은 안 됨', !analyzeSet([T(0, 3), T(1, 4), T(0, 5)]).ok);
  ok('새싹이 빈칸 메움 3-새싹-5', analyzeSet([T(2, 3), J1, T(2, 5)]).value === 12);
  ok('새싹은 높은 쪽으로 12-13-새싹 → 11~13', analyzeSet([T(1, 12), T(1, 13), J1]).value === 36);
  ok('꽃다발 5장은 안 됨', !analyzeSet([T(0, 7), T(1, 7), T(2, 7), T(3, 7), J1]).ok);
  ok('13 다음 1은 이어지지 않음', !analyzeSet([T(0, 12), T(0, 13), T(0, 1)]).ok);
  ok('보여 주기 순서: 새싹이 가운데', orderSet([T(2, 5), J1, T(2, 3)])[1] === J1);
  ok('새싹 값 표시', jokerValues([T(2, 5), J1, T(2, 3)])[J1] === 4);
  // 첫 등록
  const g = newGame(2, 0);
  g.hands[0] = [T(0, 10), T(0, 11), T(0, 12), T(1, 1), T(1, 2), T(1, 3), T(2, 9)];
  g.hands[1] = [T(3, 1)];
  ok('첫 등록 33점 통과', checkTurn(g, 0, [[T(0, 10), T(0, 11), T(0, 12)]], [T(0, 10), T(0, 11), T(0, 12)]).ok);
  ok('첫 등록 6점은 거절', !checkTurn(g, 0, [[T(1, 1), T(1, 2), T(1, 3)]], [T(1, 1), T(1, 2), T(1, 3)]).ok);
  ok('남의 차례 거절', !checkTurn(g, 1, [[T(3, 1)]], [T(3, 1)]).ok);
  ok('아무것도 안 내면 거절', !checkTurn(g, 0, [], []).ok);
  ok('내 패에 없는 타일 거절', !checkTurn(g, 0, [[T(3, 4), T(3, 5), T(3, 6)]], [T(3, 4), T(3, 5), T(3, 6)]).ok);
  playTurn(g, 0, [[T(0, 10), T(0, 11), T(0, 12)]], [T(0, 10), T(0, 11), T(0, 12)]);
  ok('첫 등록 뒤 차례 넘어감', g.turn === 1 && g.opened[0] && g.hands[0].length === 4);
  // 첫 등록 전 판 건드리기 금지
  g.hands[1] = [T(0, 13), T(1, 13), T(2, 13), T(3, 13), T(0, 9)];
  ok('첫 등록 전엔 판에 붙일 수 없음', !checkTurn(g, 1, [[T(0, 9), T(0, 10), T(0, 11), T(0, 12)]], [T(0, 9)]).ok);
  ok('첫 등록 전 새 세트 52점 OK', checkTurn(g, 1, [[T(0, 10), T(0, 11), T(0, 12)], [T(0, 13), T(1, 13), T(2, 13), T(3, 13)]], [T(0, 13), T(1, 13), T(2, 13), T(3, 13)]).ok);
  drawTurn(g, 1);
  // 재배치: 판 10-11-12 를 쪼개고 내 9와 합치기
  g.hands[0] = [T(0, 9), T(1, 10), T(2, 10), T(3, 3)];
  const re = [[T(0, 9), T(0, 11), T(0, 12)], [T(0, 10), T(1, 10), T(2, 10)]];
  ok('재배치 9-11-12는 안 이어짐 → 거절', !checkTurn(g, 0, re, [T(0, 9), T(1, 10), T(2, 10)]).ok);
  ok('판 타일을 손으로 가져가기 거절', !checkTurn(g, 0, [[T(0, 9), T(0, 10), T(0, 11)]], [T(0, 9)]).ok);
  g.hands[0].push(T(0, 13));
  const re2 = [[T(0, 11), T(0, 12), T(0, 13)], [T(0, 10), T(1, 10), T(2, 10)]];
  ok('재배치(쪼개서 꽃다발 만들기) 통과', checkTurn(g, 0, re2, [T(0, 13), T(1, 10), T(2, 10)]).ok);
  // 끝: 더미가 비고 모두 넘기면 점수 적은 사람
  const e = newGame(2, 0);
  e.pool = [];
  e.hands[0] = [T(0, 13), J1];
  e.hands[1] = [T(0, 1), T(1, 2)];
  drawTurn(e, 0);
  drawTurn(e, 1);
  ok('모두 넘기면 손패 점수 적은 사람 승리', e.over && e.winner === 1 && e.scores[0] === 43);
  // 봇 첫 등록 찾기
  const bg = newGame(2, 0);
  bg.hands[0] = [T(0, 5), T(1, 5), T(2, 5), T(3, 8), T(3, 9), T(3, 10), T(1, 1), T(2, 13)];
  const bt = botTurn(bg, 0, 'normal');
  ok('봇이 첫 등록 조합(15+27) 찾음', bt && bt.played.length === 6);
  bg.hands[0] = [T(0, 1), T(0, 2), T(0, 3), T(2, 9)];
  ok('30점 안 되면 봇은 뽑음', botTurn(bg, 0, 'hard') === null);
  // 무작위 봇 대전
  let bad = 0;
  let unfinished = 0;
  let botFail = 0;
  const diffs = ['easy', 'normal', 'normal', 'hard'];
  for (let k = 0; k < games; k++) {
    const n = 2 + (k % 3);
    const t = newGame(n);
    const d = t.hands.map((_, i) => diffs[(k + i) % 4]);
    let guard = 0;
    while (!t.over && guard++ < 1500) {
      const s = t.turn;
      const mv = botTurn(t, s, d[s]);
      try {
        if (mv) playTurn(t, s, mv.board, mv.played);
        else drawTurn(t, s);
      } catch (err) {
        botFail++;
        drawTurn(t, s);
      }
      let total = t.pool.length;
      t.hands.forEach((h) => (total += h.length));
      t.board.forEach((st) => (total += st.length));
      if (total !== TOTAL_TILES) bad++;
    }
    if (!t.over) unfinished++;
    if (t.board.some((st) => !analyzeSet(st).ok)) bad++;
  }
  ok('봇끼리 ' + games + '판: 타일 106개 보존·판 항상 유효', bad === 0);
  ok('봇끼리 ' + games + '판: 모두 끝남', unfinished === 0);
  ok('봇 수는 항상 규칙에 맞음', botFail === 0);
  const passed = results.filter((r) => r.pass).length;
  return { passed, total: results.length, results };
}

return { COLORS, JOKER_KIND, TOTAL_TILES, HAND_SIZE, FIRST_MELD, JOKER_POINTS, MIN_PLAYERS, MAX_PLAYERS, isJoker, kindOf, numOf, colorOf, kindNum, kindColor, kindName, tileName, sortTiles, shuffle, analyzeSet, orderSet, jokerValues, handScore, newGame, checkTurn, playTurn, drawTurn, botTurn, runSelfTests };
})();

// ==================== LFRules (games/lunch-five/js/rules.js) ====================
const LFRules = (() => {
// 급식 다섯! — 순수 규칙 엔진 + 봇 + 자가 테스트 (브라우저·앱스크립트 공용, 다른 파일 import 금지)
// 카드 코드: 메뉴 id + 개수 ('tteok3' = 떡볶이 3개)
// 더미(piles[seat])는 0번이 맨 위, 공개 더미(open[seat])는 마지막이 맨 위

const MENUS = ['tteok', 'donkatsu', 'gimbap', 'milk', 'pudding'];
const MENU_NAME = { tteok: '떡볶이', donkatsu: '돈가스', gimbap: '김밥', milk: '우유', pudding: '푸딩' };
const MENU_EMOJI = { tteok: '🌶️', donkatsu: '🍖', gimbap: '🍙', milk: '🥛', pudding: '🍮' };
/** 메뉴 한 종류마다: 개수 → 장수 (1개×5, 2개×3, 3개×3, 4개×2, 5개×1 = 14장) */
const COPIES = { 1: 5, 2: 3, 3: 3, 4: 2, 5: 1 };
const TARGET = 5; // 보이는 맨 위 카드에서 한 메뉴의 합이 정확히 이만큼이면 종!
const CARDS_PER_MENU = Object.keys(COPIES).reduce((n, k) => n + COPIES[k], 0);
const DECK_SIZE = MENUS.length * CARDS_PER_MENU; // 5종 → 70장 (4종이면 56장)
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 6;
const MAX_FLIPS = 220; // 이만큼 뒤집으면 끝 → 카드가 가장 많은 사람 승리

function makeDeck(menus = MENUS) {
  const out = [];
  menus.forEach((m) => {
    Object.keys(COPIES).forEach((k) => {
      for (let i = 0; i < COPIES[k]; i++) out.push(m + k);
    });
  });
  return out;
}

function cardMenu(c) {
  return String(c).replace(/[0-9]+$/, '');
}
function cardCount(c) {
  return Number(String(c).match(/[0-9]+$/)[0]);
}
function cardName(c) {
  return (MENU_NAME[cardMenu(c)] || cardMenu(c)) + ' ' + cardCount(c) + '개';
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

/** 새 판: n명에게 똑같이 나눔 (나머지는 상자에 넣고 안 씀) */
function newGame(n, deck) {
  if (!(n >= MIN_PLAYERS && n <= MAX_PLAYERS)) throw new Error(MIN_PLAYERS + '~' + MAX_PLAYERS + '명이 할 수 있어요.');
  const cards = deck ? deck.slice() : shuffle(makeDeck());
  const per = Math.floor(cards.length / n);
  const piles = [];
  for (let i = 0; i < n; i++) piles.push(cards.slice(i * per, (i + 1) * per));
  const open = [];
  const out = [];
  for (let i = 0; i < n; i++) {
    open.push([]);
    out.push(false);
  }
  return { n, piles, open, out, turn: 0, tick: 0, flips: 0, over: false, winner: -1, reason: '', total: per * n };
}

/** 자리마다 공개 더미 맨 위 카드 (없으면 null) */
function tops(g) {
  return g.open.map((o) => (o.length ? o[o.length - 1] : null));
}

/** 보이는 맨 위 카드들의 메뉴별 합 */
function sums(g) {
  const s = {};
  tops(g).forEach((c) => {
    if (!c) return;
    const m = cardMenu(c);
    s[m] = (s[m] || 0) + cardCount(c);
  });
  return s;
}

/** 합이 정확히 5인 메뉴 (없으면 null) */
function fiveMenu(g) {
  const s = sums(g);
  return MENUS.find((m) => s[m] === TARGET) || Object.keys(s).find((m) => s[m] === TARGET) || null;
}
function hasFive(g) {
  return !!fiveMenu(g);
}

function activeSeats(g) {
  const a = [];
  for (let i = 0; i < g.n; i++) if (!g.out[i]) a.push(i);
  return a;
}

/** 내 카드 수 (더미 + 공개 더미) */
function cardsOf(g, seat) {
  return g.piles[seat].length + g.open[seat].length;
}

function countAll(g) {
  let n = 0;
  for (let i = 0; i < g.n; i++) n += cardsOf(g, i);
  return n;
}

function nextActive(g, from) {
  for (let k = 1; k <= g.n; k++) {
    const s = (from + k) % g.n;
    if (!g.out[s]) return s;
  }
  return from;
}

/** 더미가 빈 사람은 탈락 (공개 더미 카드는 탁자에 남아 누군가 가져갈 수 있음). 탈락한 자리 목록 */
function updateOut(g) {
  const newly = [];
  for (let i = 0; i < g.n; i++) {
    if (!g.out[i] && g.piles[i].length === 0) {
      g.out[i] = true;
      newly.push(i);
    }
  }
  const act = activeSeats(g);
  if (act.length <= 1) {
    g.over = true;
    g.winner = act.length ? act[0] : leader(g);
    g.reason = 'last';
  } else if (g.out[g.turn]) {
    g.turn = nextActive(g, g.turn);
  }
  return newly;
}

/** 카드가 가장 많은 사람 (같으면 더미가 많은 사람, 그래도 같으면 앞자리) */
function leader(g) {
  let best = -1;
  for (let i = 0; i < g.n; i++) {
    if (g.out[i] && activeSeats(g).length) continue;
    if (best < 0) best = i;
    else {
      const a = cardsOf(g, i);
      const b = cardsOf(g, best);
      if (a > b || (a === b && g.piles[i].length > g.piles[best].length)) best = i;
    }
  }
  return best;
}

/** 차례인 사람이 자기 더미 맨 위를 뒤집어 공개 더미에 놓음 */
function flip(g, seat) {
  if (g.over) throw new Error('게임이 끝났어요.');
  if (seat !== g.turn) throw new Error('지금은 다른 사람 차례예요.');
  if (g.out[seat] || !g.piles[seat].length) throw new Error('뒤집을 카드가 없어요.');
  const card = g.piles[seat].shift();
  g.open[seat].push(card);
  g.tick++;
  g.flips++;
  g.turn = nextActive(g, seat);
  const outs = updateOut(g);
  if (!g.over && g.flips >= MAX_FLIPS) {
    g.over = true;
    g.winner = leader(g);
    g.reason = 'limit';
  }
  return { card, outs };
}

/**
 * 종 치기. tick은 친 사람이 본 판 번호 — 그 사이 판이 바뀌었으면 '한 발 늦음'(벌칙 없음)
 * 맞으면 공개된 카드를 모두 가져가 내 더미 아래에, 틀리면 다른 모든 사람에게 1장씩
 */
function ring(g, seat, tick) {
  if (g.over) throw new Error('게임이 끝났어요.');
  if (seat < 0 || seat >= g.n) throw new Error('누구인지 알 수 없어요.');
  if (g.out[seat]) throw new Error('탈락해서 종을 칠 수 없어요.');
  if (tick != null && tick !== '' && Number(tick) !== g.tick) throw new Error('한 발 늦었어요!');
  const menu = fiveMenu(g);
  if (menu) {
    const got = [];
    for (let i = 0; i < g.n; i++) {
      for (const c of g.open[i]) got.push(c);
      g.open[i] = [];
    }
    for (const c of got) g.piles[seat].push(c);
    g.tick++;
    g.turn = seat;
    const outs = updateOut(g);
    return { ok: true, menu, got: got.length, gave: [], outs };
  }
  const gave = [];
  for (const t of activeSeats(g)) {
    if (t === seat) continue;
    if (!g.piles[seat].length) break;
    g.piles[t].push(g.piles[seat].shift());
    gave.push(t);
  }
  const outs = updateOut(g);
  return { ok: false, menu: null, got: 0, gave, outs };
}

// ---------- 봇 ----------
const BOT_REACT = { easy: [1600, 2400], normal: [900, 1500], hard: [500, 900] };
const BOT_MISS = { easy: 0.15, normal: 0.04, hard: 0 }; // 5인데 못 봄
const BOT_OOPS = { easy: 0.08, normal: 0.02, hard: 0 }; // 5가 아닌데 잘못 침

function botReaction(difficulty) {
  const r = BOT_REACT[difficulty] || BOT_REACT.normal;
  return Math.round(r[0] + Math.random() * (r[1] - r[0]));
}

/**
 * 판이 바뀔 때마다: 이번 판에 종을 칠 가장 빠른 봇 { seat, delay, wrong } 또는 null
 * bots: [{ seat, difficulty }]
 */
function planBots(g, bots) {
  if (g.over) return null;
  const five = hasFive(g);
  let best = null;
  for (const b of bots) {
    if (g.out[b.seat]) continue;
    const d = b.difficulty || 'normal';
    let delay = null;
    let wrong = false;
    if (five) {
      if (Math.random() >= (BOT_MISS[d] || 0)) delay = botReaction(d);
    } else if (tops(g).some((c) => c) && Math.random() < (BOT_OOPS[d] || 0)) {
      delay = Math.round(botReaction(d) * 1.1);
      wrong = true;
    }
    if (delay != null && (!best || delay < best.delay)) best = { seat: b.seat, delay, wrong };
  }
  return best;
}

/** 봇이 자기 차례에 뒤집기까지 기다리는 시간 (사람이 볼 시간) */
function botFlipDelay(difficulty) {
  return difficulty === 'hard' ? 900 : difficulty === 'easy' ? 1400 : 1100;
}

// ---------- 자가 테스트 ----------
function runSelfTests() {
  const results = [];
  const t = (name, fn) => {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (e) {
      results.push({ name, ok: false, error: String((e && e.message) || e) });
    }
  };
  const eq = (a, b, m) => {
    if (a !== b) throw new Error((m || '') + ' 기대 ' + b + ' 실제 ' + a);
  };
  const throws = (fn, m) => {
    let ok = false;
    try {
      fn();
    } catch (e) {
      ok = true;
    }
    if (!ok) throw new Error(m || '예외가 나야 함');
  };

  t('덱 장수 (5종 70장, 4종 56장)', () => {
    eq(makeDeck().length, 70);
    eq(makeDeck(MENUS.slice(0, 4)).length, 56);
    eq(DECK_SIZE, 70);
    eq(makeDeck().filter((c) => c === 'milk5').length, 1);
    eq(makeDeck().filter((c) => c === 'milk1').length, 5);
  });
  t('카드 이름', () => {
    eq(cardName('tteok3'), '떡볶이 3개');
    eq(cardMenu('pudding5'), 'pudding');
    eq(cardCount('gimbap2'), 2);
  });
  t('똑같이 나누기', () => {
    for (let n = 2; n <= 6; n++) {
      const g = newGame(n);
      g.piles.forEach((p) => eq(p.length, Math.floor(70 / n)));
      eq(countAll(g), g.total);
    }
    throws(() => newGame(1));
    throws(() => newGame(7));
  });
  t('합 5 판정', () => {
    const g = newGame(3);
    g.open = [['tteok2'], ['tteok3'], ['milk4']];
    eq(fiveMenu(g), 'tteok');
    g.open = [['tteok2'], ['tteok4'], ['milk1']];
    eq(hasFive(g), false);
    g.open = [['milk5', 'tteok1'], [], ['gimbap5']];
    eq(fiveMenu(g), 'gimbap', '맨 위만 셈');
    g.open = [['tteok5'], ['tteok1'], []];
    eq(hasFive(g), false, '6은 안 됨');
  });
  t('차례·뒤집기', () => {
    const g = newGame(2);
    throws(() => flip(g, 1));
    const top = g.piles[0][0];
    const r = flip(g, 0);
    eq(r.card, top);
    eq(g.open[0][0], top);
    eq(g.turn, 1);
    eq(g.tick, 1);
  });
  t('맞게 치면 모두 가져감', () => {
    const g = newGame(3);
    g.open = [['tteok2'], ['milk1', 'tteok3'], ['gimbap4']];
    const before = g.piles[2].length;
    const tot = countAll(g);
    const r = ring(g, 2, g.tick);
    eq(r.ok, true);
    eq(r.got, 4);
    eq(g.piles[2].length, before + 4);
    eq(g.open.every((o) => o.length === 0), true);
    eq(g.turn, 2);
    eq(countAll(g), tot);
  });
  t('틀리게 치면 1장씩', () => {
    const g = newGame(4);
    g.open = [['tteok2'], [], [], []];
    const tot = countAll(g);
    const b = g.piles.map((p) => p.length);
    const r = ring(g, 1, g.tick);
    eq(r.ok, false);
    eq(r.gave.length, 3);
    eq(g.piles[1].length, b[1] - 3);
    eq(g.piles[0].length, b[0] + 1);
    eq(countAll(g), tot);
  });
  t('늦은 종은 거절 (벌칙 없음)', () => {
    const g = newGame(2);
    g.open = [['tteok2'], ['tteok3']];
    const old = g.tick;
    ring(g, 0, old);
    const b = g.piles[1].length;
    throws(() => ring(g, 1, old));
    eq(g.piles[1].length, b);
  });
  t('더미가 비면 탈락 → 마지막 1명 승리', () => {
    const g = newGame(2);
    g.piles[0] = ['milk1'];
    flip(g, 0);
    eq(g.out[0], true);
    eq(g.over, true);
    eq(g.winner, 1);
  });
  t('틀린 종으로 카드가 다 떨어지면 탈락', () => {
    const g = newGame(3);
    g.piles[0] = ['milk1'];
    const tot = countAll(g);
    ring(g, 0, g.tick);
    eq(g.out[0], true);
    eq(g.over, false);
    eq(countAll(g), tot);
    eq(g.turn !== 0, true);
  });
  t('봇 계획', () => {
    const g = newGame(3);
    g.open = [['tteok2'], ['tteok3'], []];
    const p = planBots(g, [
      { seat: 1, difficulty: 'hard' },
      { seat: 2, difficulty: 'hard' },
    ]);
    eq(!!p, true);
    eq(p.wrong, false);
    eq(p.delay >= 500 && p.delay <= 900, true);
    g.open = [['tteok2'], ['tteok1'], []];
    eq(planBots(g, [{ seat: 1, difficulty: 'hard' }]), null);
  });
  t('무작위 2,000판 끝까지 (오류 0, 카드 보존)', () => {
    let errors = 0;
    for (let k = 0; k < 2000; k++) {
      const n = 2 + (k % 5);
      const g = newGame(n);
      const tot = g.total;
      let guard = 0;
      while (!g.over && guard++ < 5000) {
        const act = activeSeats(g);
        const r = Math.random();
        if (hasFive(g) && r < 0.7) ring(g, act[Math.floor(Math.random() * act.length)], g.tick);
        else if (r < 0.04) ring(g, act[Math.floor(Math.random() * act.length)], g.tick);
        else flip(g, g.turn);
        if (countAll(g) !== tot) throw new Error('카드 수가 변함');
        if (!g.over && (g.out[g.turn] || !g.piles[g.turn].length)) throw new Error('탈락한 사람 차례');
      }
      if (!g.over) errors++;
      if (g.winner < 0 || g.winner >= n) errors++;
    }
    eq(errors, 0, '끝나지 않은 판/잘못된 승자');
  });

  const passed = results.filter((r) => r.ok).length;
  return { passed, total: results.length, results };
}

return { MENUS, MENU_NAME, MENU_EMOJI, COPIES, TARGET, CARDS_PER_MENU, DECK_SIZE, MIN_PLAYERS, MAX_PLAYERS, MAX_FLIPS, makeDeck, cardMenu, cardCount, cardName, shuffle, newGame, tops, sums, fiveMenu, hasFive, activeSeats, cardsOf, countAll, leader, flip, ring, BOT_REACT, botReaction, planBots, botFlipDelay, runSelfTests };
})();

// ==================== STRules (games/school-trip/js/rules.js) ====================
const STRules = (() => {
// 우리학교여행 — 규칙 엔진 + 봇 (브라우저와 앱스크립트 서버가 같이 씀)
// 주사위 땅따먹기 보드게임 규칙을 참고해 독자적으로 만든 게임. 땅 = 우리 학교의 실(교실).
// 돈 단위: 만 원. 은행(bank)·복지 기부함(fund)·모든 사람 현금의 합은 늘 처음과 같음(돈 보존).
// 상태를 바꾸는 함수는 이벤트 배열을 돌려줌 → 서버가 pushEvent, 화면이 순서대로 연출.

const START_MONEY = 1200;
const SALARY = 120;
const BAIL = 50;
const DONATION = 100;
const JAIL_TURNS = 3;
const BANK_START = 20000;
/** 방 설정: 바퀴 수 제한 / 한 사람당 턴 수 제한 (0 = 제한 없음 → 한 명이 파산할 때까지) */
const ROUND_CHOICES = [0, 10, 15, 20, 30];
const TURN_CHOICES = [0, 10, 20, 30, 50];
const BUILD_NAMES = ['', '🎯 상징물', '🗿 동상', '🏛️ 체험관', '🏰 랜드마크'];
/** 통행료 배수: 땅만 · 상징물 · 동상 · 체험관 · 랜드마크(크게!) */
const RENT_MULT = [3, 12, 35, 70, 200];
const MAX_LVL = 4;
/** 인수 값 = 땅값+건물값의 이 배수 (주인에게 냄). 랜드마크는 인수 못 함 */
const TAKEOVER_MULT = 2;
/** 무한히 길어지지 않게 하는 안전장치 (제한 없음일 때만) */
const SAFETY_ROUNDS = 100;
const FLOOR_COLORS = ['#ff9db0', '#ffc46b', '#7fd6a4', '#8fb6ff'];
const GROUP_COLORS = ['#ff8fa3', '#ffb3c6', '#ffb347', '#ffd77a', '#5fcf8f', '#a4e6b8', '#6f9dff', '#b49cff'];
const BUILD_COST = [50, 100, 150, 200];

// kind: start · room · mark(명소) · card · jail(숙직실) · welfare(복지실) · elev(엘리베이터) · fund(복지 기부함) · festival(학교 축제)
const R = (name, group, price) => ({ name, kind: 'room', group, price });
const M = (name, price, rent, icon) => ({ name, kind: 'mark', group: -1, price, rent, icon });
const C = () => ({ name: '행운 쪽지', kind: 'card', icon: '💌' });
const CELLS = [
  { name: '교문', kind: 'start', icon: '🏫' },
  R('보건실', 0, 60), C(), R('방송실', 0, 60), R('행정실', 0, 80), M('교정 분수대', 200, 50, '⛲'), R('과학실1', 1, 100), C(), R('과학실3', 1, 100), R('교장실', 1, 120),
  { name: '숙직실', kind: 'jail', icon: '🛏️' },
  R('미술실', 2, 140), C(), R('기술실', 2, 140), R('가정실', 2, 160), M('체력단련실', 220, 60, '🏋️'), R('1학년 1반', 3, 180), R('영어활동실', 3, 180), C(), R('교무센터', 3, 200),
  { name: '복지실', kind: 'welfare', icon: '💝' },
  R('2학년 1반', 4, 220), { name: '학교 축제', kind: 'festival', icon: '🎉' }, R('컴퓨터실', 4, 220), R('다목적실', 4, 240), M('자기주도배움터', 250, 70, '📖'), R('진로상담실', 5, 260), R('2학년 교무실', 5, 260), C(), R('수학교과지원실', 5, 280),
  { name: '엘리베이터', kind: 'elev', icon: '🛗' },
  R('음악실1', 6, 300), C(), R('음악실2', 6, 300), R('3학년 1반', 6, 320), M('홈베이스', 280, 90, '🏠'), R('3학년 교무실', 7, 350), R('글빛소회의실', 7, 350), { name: '복지 기부함', kind: 'fund', icon: '🪙' }, R('글빛도서관', 7, 400),
];
CELLS.forEach((c, i) => {
  c.i = i;
  c.floor = i % 10 ? Math.floor(i / 10) : -1; // 1층=0 … 4층=3, 모서리 칸은 -1
});
const GROUPS = [0, 1, 2, 3, 4, 5, 6, 7].map((g) => CELLS.filter((c) => c.group === g).map((c) => c.i));
const isProp = (i) => CELLS[i].kind === 'room' || CELLS[i].kind === 'mark';
/** 다음 단계(lvl) 짓는 값. 랜드마크는 두 배 */
const buildCost = (i, lvl = 1) => (BUILD_COST[CELLS[i].floor] || 50) * (lvl >= MAX_LVL ? 2 : 1);
/** 0~lvl단계까지 지은 건물값 합 */
const builtValue = (i, lvl) => { let v = 0; for (let k = 1; k <= lvl; k++) v += buildCost(i, k); return v; };
/** 인수 값 */
const takeoverPrice = (g, i) => (CELLS[i].price + builtValue(i, g.lvl[i])) * TAKEOVER_MULT;
const floorName = (i) => (['room', 'mark', 'card', 'fund', 'festival'].includes(CELLS[i].kind) ? CELLS[i].floor + 1 + '층' : '');
/** 판의 네 줄(모서리 뺀 9칸)의 땅 */
const LINES = [0, 1, 2, 3].map((k) => CELLS.filter((c) => c.i > k * 10 && c.i < k * 10 + 10 && isProp(c.i)).map((c) => c.i));
const MARKS = CELLS.filter((c) => c.kind === 'mark').map((c) => c.i);
/** 축제 칸에서 고른 실은 통행료 이 배수 */
const FESTIVAL_MULT = 2;
/** 복지 기부함: 총자산의 이 비율 (최소 50만) */
const TAX_RATE = 0.1;

const CARDS = [
  { id: 0, title: '장학금 받기', text: '성실상! 장학금 100만 원을 받아요.', good: true, fx: 'gain', v: 100 },
  { id: 1, title: '급식 당번 간식비', text: '급식 당번 간식비 50만 원을 복지 기부함에 내요.', fx: 'fine', v: 50 },
  { id: 2, title: '교문으로 바로 가기', text: '교문으로 바로 가서 용돈을 받아요.', good: true, fx: 'goto', v: 0 },
  { id: 3, title: '숙직실로!', text: '복도에서 뛰다 걸렸어요. 숙직실로 바로 가요. (교문을 지나도 용돈 없음)', fx: 'jail' },
  { id: 4, title: '뒤로 3칸', text: '준비물을 두고 왔어요! 뒤로 3칸 가요.', fx: 'back', v: 3 },
  { id: 5, title: '엘리베이터 타기', text: '엘리베이터로 가요. 다음 차례에 원하는 칸으로 이동!', good: true, fx: 'goto', v: 30 },
  { id: 6, title: '친구들에게 간식', text: '모든 친구에게 간식값 20만 원씩 사 줘요.', fx: 'payall', v: 20 },
  { id: 7, title: '건물 수리비', text: '내 건물 한 단계마다 수리비 25만 원을 복지 기부함에 내요.', fx: 'repair', v: 25 },
  { id: 8, title: '통행료 면제권', text: '통행료를 한 번 안 내도 돼요. (가지고 있다가 자동으로 써요)', good: true, fx: 'pass' },
  { id: 9, title: '생일 축하!', text: '오늘 내 생일! 모든 친구에게 20만 원씩 받아요.', good: true, fx: 'getall', v: 20 },
  { id: 10, title: '교내 대회 우승', text: '교내 과학 대회 우승 상금 150만 원!', good: true, fx: 'gain', v: 150 },
  { id: 11, title: '분실물 찾아 주기', text: '친구 지갑을 찾아 줬어요. 보상 30만 원.', good: true, fx: 'gain', v: 30 },
  { id: 12, title: '체육복 분실', text: '체육복을 잃어버렸어요. 40만 원을 복지 기부함에 내요.', fx: 'fine', v: 40 },
  { id: 13, title: '글빛도서관으로', text: '책 반납일! 글빛도서관으로 가요. (교문을 지나면 용돈)', fx: 'goto', v: 39 },
  { id: 14, title: '복지실로', text: '복지실로 가요. 쌓인 기부금이 있으면 내 것!', good: true, fx: 'goto', v: 20 },
  { id: 15, title: '앞으로 2칸', text: '복도를 빠르게! 앞으로 2칸 가요.', good: true, fx: 'fwd', v: 2 },
  { id: 16, title: '현장학습비', text: '현장학습비 80만 원을 복지 기부함에 내요.', fx: 'fine', v: 80 },
  { id: 17, title: '바자회 수익', text: '학급 바자회 수익 60만 원을 받아요.', good: true, fx: 'gain', v: 60 },
  { id: 18, title: '숙직실 탈출권', text: '숙직실에 가게 되면 이 카드로 바로 빠져나와요. (가지고 있다가 자동으로 써요)', good: true, fx: 'escape' },
  { id: 19, title: '천사 카드', text: '천사가 지켜 줘요! 통행료를 한 번 안 내도 돼요. (가지고 있다가 자동으로 써요)', good: true, fx: 'pass' },
];

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** opts: 숫자(바퀴 수, 예전 방식) 또는 { rounds, turns }. 0이면 제한 없음 */
function newGame(n, opts = {}) {
  const o = typeof opts === 'number' ? { rounds: opts } : opts || {};
  const lim = (v) => (Number(v) > 0 ? Math.floor(Number(v)) : 0);
  if (n < 2 || n > 4) throw new Error('2~4명이 필요해요.');
  return {
    n,
    players: Array.from({ length: n }, () => ({ cash: START_MONEY, pos: 0, jail: 0, elev: false, pass: 0, escape: 0, laps: 0, out: false })),
    festival: -1, // 축제가 열린 실 (통행료 2배)
    own: new Array(40).fill(-1),
    lvl: new Array(40).fill(0),
    bank: BANK_START - START_MONEY * n,
    fund: 0,
    turn: 0,
    phase: 'roll',
    again: false,
    dbl: 0,
    dice: [1, 1],
    round: 1,
    maxRounds: lim(o.rounds),
    maxTurns: lim(o.turns),
    survival: !!o.survival, // 최후의 1명까지: 파산해도 남은 사람끼리 계속
    turnsDone: 0, // 끝난 차례 수 (한 사람당 턴 수 = turnsDone / n)
    deck: shuffle(CARDS.map((c) => c.id)),
    deckPos: 0,
    winner: -1,
    endReason: '',
    moves: 0,
  };
}

/** 돈 총합 (보존 확인용) */
const totalMoney = (g) => g.bank + g.fund + g.players.reduce((s, p) => s + p.cash, 0);

/** 통행료 (주인이 없으면 0) */
function rentOf(g, i) {
  const c = CELLS[i];
  const o = g.own[i];
  if (o < 0) return 0;
  const fest = g.festival === i ? FESTIVAL_MULT : 1;
  if (c.kind === 'mark') return c.rent * MARKS.filter((k) => g.own[k] === o).length * fest; // 명소를 많이 가질수록 배수
  const base = Math.round(c.price / 10) * RENT_MULT[g.lvl[i]];
  return (hasMonopoly(g, o, c.group) ? base * 2 : base) * fest;
}
const hasMonopoly = (g, seat, group) => group >= 0 && GROUPS[group].every((k) => g.own[k] === seat);
/** 한 실의 값어치 (땅값 + 지은 건물값) */
const propValue = (g, i) => CELLS[i].price + builtValue(i, g.lvl[i]);
function assetsOf(g, seat) {
  const p = g.players[seat];
  if (p.out) return 0;
  let v = p.cash;
  for (let i = 0; i < 40; i++) if (g.own[i] === seat) v += propValue(g, i);
  return v;
}
/** 통행료표: [기본, 상징물, 동상, 체험관, 랜드마크] (독점 전) */
function rentTable(i) {
  const c = CELLS[i];
  if (c.kind === 'mark') return [c.rent];
  return RENT_MULT.map((m) => Math.round(c.price / 10) * m);
}

// ---------- 돈 옮기기 ----------
function credit(g, to, amt) {
  if (to === 'bank') g.bank += amt;
  else if (to === 'fund') g.fund += amt;
  else g.players[to].cash += amt;
}
function fromBank(g, seat, amt, evs, why) {
  g.bank -= amt;
  g.players[seat].cash += amt;
  evs.push({ type: 'gain', seat, amount: amt, why });
}

/** 모자라면 건물 → 땅 순으로 반값에 팔기 */
function liquidate(g, seat, need, evs) {
  const p = g.players[seat];
  while (p.cash < need) {
    let best = -1;
    for (let i = 0; i < 40; i++) if (g.own[i] === seat && g.lvl[i] > 0 && (best < 0 || g.lvl[i] > g.lvl[best] || (g.lvl[i] === g.lvl[best] && buildCost(i) < buildCost(best)))) best = i;
    if (best >= 0) {
      const amt = Math.floor(buildCost(best, g.lvl[best]) / 2);
      g.lvl[best]--;
      g.bank -= amt;
      p.cash += amt;
      evs.push({ type: 'sell', seat, cell: best, what: 'build', lvl: g.lvl[best], amount: amt });
      continue;
    }
    for (let i = 0; i < 40; i++) if (g.own[i] === seat && (best < 0 || CELLS[i].price < CELLS[best].price)) best = i;
    if (best < 0) return false;
    const amt = Math.floor(CELLS[best].price / 2);
    g.own[best] = -1;
    if (g.festival === best) g.festival = -1;
    g.bank -= amt;
    p.cash += amt;
    evs.push({ type: 'sell', seat, cell: best, what: 'land', amount: amt });
  }
  return true;
}

/** seat이 to('bank'|'fund'|자리)에 amt를 냄. 못 내면 파산. 실제 낸 돈을 돌려줌 */
function pay(g, seat, amt, to, evs) {
  const p = g.players[seat];
  if (p.out || amt <= 0) return 0;
  if (p.cash < amt) liquidate(g, seat, amt, evs);
  if (p.cash >= amt) {
    p.cash -= amt;
    credit(g, to, amt);
    return amt;
  }
  const paid = p.cash;
  credit(g, to, paid);
  p.cash = 0;
  bankrupt(g, seat, evs, to);
  return paid;
}

function bankrupt(g, seat, evs, to) {
  const p = g.players[seat];
  p.out = true;
  p.elev = false;
  p.jail = 0;
  for (let i = 0; i < 40; i++)
    if (g.own[i] === seat) {
      g.own[i] = -1;
      g.lvl[i] = 0;
      if (g.festival === i) g.festival = -1;
    }
  evs.push({ type: 'bankrupt', seat, to: typeof to === 'number' ? to : -1 });
  // 최후의 1명 모드: 한 명만 남을 때까지 계속
  if (g.survival) {
    if (g.players.filter((q) => !q.out).length <= 1) endGame(g, richest(g), 'survival', evs);
    return;
  }
  // 한 사람이라도 파산하면 게임 끝 → 남은 사람 중 총자산(현금+땅값+건물값) 1등 승리
  endGame(g, richest(g), 'bankrupt', evs);
}

function richest(g) {
  let best = -1;
  for (let s = 0; s < g.n; s++) if (!g.players[s].out && (best < 0 || assetsOf(g, s) > assetsOf(g, best))) best = s;
  return best;
}

function endGame(g, winner, reason, evs) {
  g.phase = 'over';
  g.winner = winner;
  g.endReason = reason;
  evs.push({ type: 'end', winner, reason, assets: g.players.map((_, k) => assetsOf(g, k)) });
}

// ---------- 이동 ----------
function stepMove(g, seat, steps, evs) {
  const p = g.players[seat];
  const from = p.pos;
  const dir = steps < 0 ? -1 : 1;
  let salary = 0;
  for (let k = 0; k < Math.abs(steps); k++) {
    p.pos = (p.pos + dir + 40) % 40;
    if (dir > 0 && p.pos === 0) salary += SALARY;
  }
  evs.push({ type: 'move', seat, from, to: p.pos, steps });
  if (salary) {
    p.laps = (p.laps || 0) + salary / SALARY;
    fromBank(g, seat, salary, evs, 'salary');
  }
}
/** 앞으로 target 칸까지 (교문 지나면 용돈) */
function moveForwardTo(g, seat, target, evs) {
  const d = (target - g.players[seat].pos + 40) % 40;
  if (d) stepMove(g, seat, d, evs);
}

function sendToJail(g, seat, evs) {
  const p = g.players[seat];
  if (p.escape > 0) {
    // 숙직실 탈출권: 자리는 숙직실로 가지만 갇히지 않음
    p.escape--;
    if (p.pos !== 10) evs.push({ type: 'jump', seat, from: p.pos, to: 10 });
    p.pos = 10;
    p.jail = 0;
    g.again = false;
    evs.push({ type: 'free', seat, how: 'card' });
    return;
  }
  if (p.pos !== 10) evs.push({ type: 'jump', seat, from: p.pos, to: 10 });
  p.pos = 10;
  p.jail = JAIL_TURNS;
  p.elev = false;
  g.again = false;
  evs.push({ type: 'jail', seat });
}

function land(g, seat, evs, depth = 0) {
  const p = g.players[seat];
  const i = p.pos;
  const c = CELLS[i];
  g.pending = -1;
  if (c.kind === 'room' || c.kind === 'mark') {
    const o = g.own[i];
    if (o < 0) {
      if (p.cash >= c.price) {
        g.phase = 'buy';
        g.pending = i;
      } else evs.push({ type: 'poor', seat, cell: i });
    } else if (o === seat) {
      if (canBuild(g, seat, i)) {
        g.phase = 'build';
        g.pending = i;
      }
    } else if (!g.players[o].out) {
      const amt = rentOf(g, i);
      if (p.pass > 0) {
        p.pass--;
        evs.push({ type: 'rent', seat, to: o, cell: i, amount: 0, free: true });
      } else {
        const paid = pay(g, seat, amt, o, evs);
        evs.push({ type: 'rent', seat, to: o, cell: i, amount: paid });
      }
      // 인수: 통행료를 낸 뒤, 랜드마크가 아닌 실이면 인수 값을 내고 빼앗을 수 있음
      if (g.phase !== 'over' && !p.out && c.kind === 'room') {
        if (g.lvl[i] >= MAX_LVL) evs.push({ type: 'noTakeover', seat, cell: i, why: 'landmark' });
        else if (p.cash >= takeoverPrice(g, i)) {
          g.phase = 'takeover';
          g.pending = i;
        } else evs.push({ type: 'noTakeover', seat, cell: i, why: 'cash', price: takeoverPrice(g, i) });
      }
    }
  } else if (c.kind === 'card') drawCard(g, seat, evs, depth);
  else if (c.kind === 'jail') sendToJail(g, seat, evs); // 주사위로 숙직실에 멈춰도 쉬어가기
  else if (c.kind === 'welfare') {
    if (g.fund > 0) {
      const amt = g.fund;
      g.fund = 0;
      p.cash += amt;
      evs.push({ type: 'welfare', seat, amount: amt });
    } else evs.push({ type: 'welfare', seat, amount: 0 });
  } else if (c.kind === 'elev') {
    p.elev = true;
    g.again = false;
    evs.push({ type: 'elev', seat });
  } else if (c.kind === 'fund') {
    const paid = pay(g, seat, taxOf(g, seat), 'fund', evs);
    evs.push({ type: 'donate', seat, amount: paid });
  } else if (c.kind === 'festival') {
    const mine = CELLS.filter((x) => x.kind === 'room' && g.own[x.i] === seat).map((x) => x.i);
    if (mine.length) {
      g.phase = 'festival';
      g.pending = i;
    } else evs.push({ type: 'festival', seat, cell: -1 });
  }
}

function drawCard(g, seat, evs, depth) {
  if (g.deckPos >= g.deck.length) {
    g.deck = shuffle(g.deck);
    g.deckPos = 0;
  }
  const card = CARDS[g.deck[g.deckPos++]];
  const p = g.players[seat];
  evs.push({ type: 'card', seat, card: card.id });
  const others = g.players.map((q, k) => k).filter((k) => k !== seat && !g.players[k].out);
  switch (card.fx) {
    case 'gain':
      fromBank(g, seat, card.v, evs, 'card');
      break;
    case 'fine':
      pay(g, seat, card.v, 'fund', evs);
      break;
    case 'goto':
      moveForwardTo(g, seat, card.v, evs);
      if (card.v !== 0 && depth < 3) land(g, seat, evs, depth + 1);
      break;
    case 'jail':
      sendToJail(g, seat, evs);
      break;
    case 'back':
      stepMove(g, seat, -card.v, evs);
      if (depth < 3) land(g, seat, evs, depth + 1);
      break;
    case 'fwd':
      stepMove(g, seat, card.v, evs);
      if (depth < 3) land(g, seat, evs, depth + 1);
      break;
    case 'payall':
      for (const k of others) if (!p.out) pay(g, seat, card.v, k, evs);
      break;
    case 'getall':
      for (const k of others) if (g.phase !== 'over') pay(g, k, card.v, seat, evs);
      break;
    case 'repair': {
      let n = 0;
      for (let i = 0; i < 40; i++) if (g.own[i] === seat) n += g.lvl[i];
      if (n) pay(g, seat, n * card.v, 'fund', evs);
      break;
    }
    case 'pass':
      p.pass++;
      break;
    case 'escape':
      p.escape = (p.escape || 0) + 1;
      break;
  }
}

// ---------- 차례 ----------
function check(g, seat) {
  if (g.phase === 'over') throw new Error('이미 끝난 판이에요.');
  if (seat !== g.turn) throw new Error('지금은 다른 사람 차례예요.');
}

/** 할 일이 끝나면 차례 넘기기 (더블이면 한 번 더) */
function finishTurn(g, evs) {
  if (g.phase === 'over') return;
  if (g.phase === 'buy' || g.phase === 'build' || g.phase === 'takeover' || g.phase === 'festival') return;
  const p = g.players[g.turn];
  g.pending = -1;
  if (!p.out && g.again) {
    g.phase = 'roll';
    return;
  }
  g.again = false;
  g.dbl = 0;
  let k = g.turn;
  for (let s = 0; s < g.n; s++) {
    k = (k + 1) % g.n;
    if (!g.players[k].out) break;
  }
  if (k <= g.turn) g.round++;
  g.turnsDone = (g.turnsDone || 0) + 1;
  // 정한 바퀴·턴이 끝나면 총자산 1등 (제한이 없으면 안전장치 바퀴까지)
  if (g.maxRounds ? g.round > g.maxRounds : g.round > SAFETY_ROUNDS) {
    g.round = g.maxRounds || SAFETY_ROUNDS;
    endGame(g, richest(g), 'rounds', evs);
    return;
  }
  if (g.maxTurns && g.turnsDone >= g.maxTurns * g.n) {
    endGame(g, richest(g), 'turns', evs);
    return;
  }
  g.turn = k;
  g.phase = 'roll';
  evs.push({ type: 'turn', seat: k, round: g.round });
}

/** 주사위 굴리기. aim = 'odd'|'even'|'double' 이면 처음 나온 게 안 맞을 때 한 번 더 굴려 노린 쪽이 잘 나오게 */
function roll(g, seat, dice, aim) {
  check(g, seat);
  if (g.phase !== 'roll') throw new Error('지금은 주사위를 굴릴 때가 아니에요.');
  const p = g.players[seat];
  if (p.elev) throw new Error('엘리베이터에 탔어요! 가고 싶은 칸을 골라 주세요.');
  const rnd = () => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
  const hit = (x) => (aim === 'odd' ? (x[0] + x[1]) % 2 === 1 : aim === 'even' ? (x[0] + x[1]) % 2 === 0 : aim === 'double' ? x[0] === x[1] : true);
  let d = dice || rnd();
  if (!dice && aim && !hit(d)) d = rnd();
  const evs = [{ type: 'roll', seat, d }];
  g.dice = d;
  g.moves++;
  const dbl = d[0] === d[1];
  const sum = d[0] + d[1];
  if (p.jail > 0) {
    g.again = false;
    if (dbl) {
      p.jail = 0;
      evs.push({ type: 'free', seat, how: 'double' });
    } else {
      // 더블이 아니면 이번 턴은 쉼. 3턴을 다 쉬면 다음 턴부터 자유롭게 움직임
      p.jail--;
      evs.push({ type: 'stay', seat, left: p.jail });
      if (p.jail === 0) evs.push({ type: 'free', seat, how: 'time' });
      finishTurn(g, evs);
      return evs;
    }
  } else if (dbl) {
    g.dbl++;
    if (g.dbl >= 3) {
      evs.push({ type: 'triple', seat });
      sendToJail(g, seat, evs);
      finishTurn(g, evs);
      return evs;
    }
    g.again = true;
  } else g.again = false;
  stepMove(g, seat, sum, evs);
  land(g, seat, evs);
  finishTurn(g, evs);
  return evs;
}

/** 숙직실에서 돈 내고 바로 나오기 (그다음 주사위를 굴림) */
function payBail(g, seat) {
  check(g, seat);
  const p = g.players[seat];
  if (g.phase !== 'roll' || p.jail <= 0) throw new Error('숙직실에 있을 때만 낼 수 있어요.');
  if (p.cash < BAIL) throw new Error('돈이 모자라요.');
  p.cash -= BAIL;
  g.fund += BAIL;
  p.jail = 0;
  return [{ type: 'free', seat, how: 'pay', amount: BAIL }];
}

/** 엘리베이터: 원하는 칸으로 */
function fly(g, seat, to) {
  check(g, seat);
  const p = g.players[seat];
  if (g.phase !== 'roll' || !p.elev) throw new Error('엘리베이터를 탄 사람만 고를 수 있어요.');
  to = Number(to);
  if (!(to >= 0 && to < 40) || to !== Math.floor(to) || to === 30) throw new Error('갈 수 없는 칸이에요.');
  p.elev = false;
  g.again = false;
  g.moves++;
  const evs = [{ type: 'fly', seat, from: p.pos, to }];
  const salary = to < p.pos || to === 0;
  p.pos = to;
  if (salary) {
    p.laps = (p.laps || 0) + 1;
    fromBank(g, seat, SALARY, evs, 'salary');
  }
  land(g, seat, evs);
  finishTurn(g, evs);
  return evs;
}

function buy(g, seat) {
  check(g, seat);
  if (g.phase !== 'buy') throw new Error('지금은 살 수 없어요.');
  const i = g.pending;
  const p = g.players[seat];
  const price = CELLS[i].price;
  if (p.cash < price) throw new Error('돈이 모자라요.');
  p.cash -= price;
  g.bank += price;
  g.own[i] = seat;
  const evs = [{ type: 'buy', seat, cell: i, price }];
  checkMonopoly(g, seat, evs);
  if (g.phase === 'over') return evs;
  // 사자마자 지을 수 있음 (첫 바퀴가 끝났고 돈이 있으면)
  if (canBuild(g, seat, i)) {
    g.phase = 'build';
    return evs;
  }
  g.phase = 'roll';
  finishTurn(g, evs);
  return evs;
}

/** 지을 수 있는 가장 높은 단계 (첫 바퀴 전엔 0). 체험관까지는 한 번에, 랜드마크는 체험관이 있을 때만 */
function buildTop(g, seat, i) {
  const p = g.players[seat];
  if (CELLS[i].kind !== 'room' || g.own[i] !== seat || !(p.laps > 0)) return g.lvl[i];
  const cap = g.lvl[i] >= 3 ? MAX_LVL : 3;
  let lv = g.lvl[i];
  let cost = 0;
  while (lv < cap && cost + buildCost(i, lv + 1) <= p.cash) cost += buildCost(i, ++lv);
  return lv;
}
const canBuild = (g, seat, i) => buildTop(g, seat, i) > g.lvl[i];
/** lvl..to 단계까지 짓는 값 */
function buildCostTo(g, i, to) {
  let v = 0;
  for (let k = g.lvl[i] + 1; k <= to; k++) v += buildCost(i, k);
  return v;
}

/** 짓기: to 단계까지 한 번에 (생략하면 한 단계) */
function build(g, seat, to) {
  check(g, seat);
  if (g.phase !== 'build') throw new Error('지금은 지을 수 없어요.');
  const i = g.pending;
  const p = g.players[seat];
  if (g.lvl[i] >= MAX_LVL) throw new Error('더 지을 수 없어요.');
  const top = buildTop(g, seat, i);
  to = to == null ? g.lvl[i] + 1 : Number(to);
  if (!(to > g.lvl[i]) || to > top) throw new Error(top <= g.lvl[i] ? '지금은 지을 수 없어요.' : `${BUILD_NAMES[top]}까지만 지을 수 있어요.`);
  const cost = buildCostTo(g, i, to);
  p.cash -= cost;
  g.bank += cost;
  g.lvl[i] = to;
  g.phase = 'roll';
  const evs = [{ type: 'build', seat, cell: i, lvl: g.lvl[i], cost }];
  finishTurn(g, evs);
  return evs;
}

/** 축제: 내 실 하나를 골라 통행료 2배 (축제는 한 곳에만, 새로 열면 옮겨 감) */
function festival(g, seat, cell) {
  check(g, seat);
  if (g.phase !== 'festival') throw new Error('지금은 축제를 열 수 없어요.');
  cell = Number(cell);
  if (CELLS[cell]?.kind !== 'room' || g.own[cell] !== seat) throw new Error('내 실을 골라 주세요.');
  g.festival = cell;
  g.phase = 'roll';
  const evs = [{ type: 'festival', seat, cell }];
  finishTurn(g, evs);
  return evs;
}

/** 팔기: 내 차례(굴리기 전)에 내 실의 건물 한 단계 → 없으면 땅을 반값에 팔기 */
function sell(g, seat, cell) {
  check(g, seat);
  if (g.phase !== 'roll') throw new Error('주사위를 굴리기 전에만 팔 수 있어요.');
  cell = Number(cell);
  if (!isProp(cell) || g.own[cell] !== seat) throw new Error('내 땅만 팔 수 있어요.');
  const p = g.players[seat];
  let amt;
  const evs = [];
  if (g.lvl[cell] > 0) {
    amt = Math.floor(buildCost(cell, g.lvl[cell]) / 2);
    g.lvl[cell]--;
    evs.push({ type: 'sell', seat, cell, what: 'build', lvl: g.lvl[cell], amount: amt });
  } else {
    amt = Math.floor(CELLS[cell].price / 2);
    g.own[cell] = -1;
    if (g.festival === cell) g.festival = -1;
    evs.push({ type: 'sell', seat, cell, what: 'land', amount: amt });
  }
  g.bank -= amt;
  p.cash += amt;
  return evs;
}

/** 총자산에 비례하는 복지 기부금 */
function taxOf(g, seat) {
  return Math.max(DONATION / 2, Math.round((assetsOf(g, seat) * TAX_RATE) / 10) * 10);
}

/** 독점 승리: 한 줄 전부 · 색 그룹 3개 · 명소 4곳 */
function checkMonopoly(g, seat, evs) {
  if (g.phase === 'over') return;
  const own = (k) => g.own[k] === seat;
  let kind = '';
  if (LINES.some((l) => l.every(own))) kind = 'line';
  else if (GROUPS.filter((gr) => gr.every(own)).length >= 3) kind = 'triple';
  else if (MARKS.every(own)) kind = 'marks';
  if (!kind) return;
  evs.push({ type: 'monopolyWin', seat, kind });
  endGame(g, seat, 'monopoly', evs);
  g.monopolyKind = kind;
}

/** 인수: 인수 값을 주인에게 내고 실(건물 그대로)을 가져옴. 더 지을 수 있으면 이어서 짓기 */
function takeover(g, seat) {
  check(g, seat);
  if (g.phase !== 'takeover') throw new Error('지금은 인수할 수 없어요.');
  const i = g.pending;
  const p = g.players[seat];
  const from = g.own[i];
  const price = takeoverPrice(g, i);
  if (g.lvl[i] >= MAX_LVL) throw new Error('랜드마크는 인수할 수 없어요.');
  if (p.cash < price) throw new Error('돈이 모자라요.');
  p.cash -= price;
  g.players[from].cash += price;
  g.own[i] = seat;
  const evs = [{ type: 'takeover', seat, from, cell: i, price, lvl: g.lvl[i] }];
  checkMonopoly(g, seat, evs);
  if (g.phase === 'over') return evs;
  if (canBuild(g, seat, i)) {
    g.phase = 'build';
    return evs;
  }
  g.phase = 'roll';
  finishTurn(g, evs);
  return evs;
}

/** 안 사기 / 안 짓기 / 인수 안 하기 / 축제 안 열기 */
function skip(g, seat) {
  check(g, seat);
  if (!['buy', 'build', 'takeover', 'festival'].includes(g.phase)) throw new Error('지금은 넘길 게 없어요.');
  const evs = [{ type: 'skip', seat, cell: g.pending, what: g.phase }];
  g.phase = 'roll';
  finishTurn(g, evs);
  return evs;
}

// ---------- 봇 ----------
const RESERVE = { easy: 50, normal: 150, hard: 120 };

function wantsBuy(g, seat, i, diff) {
  const p = g.players[seat];
  const c = CELLS[i];
  if (diff === 'away') return false;
  if (diff === 'easy') return p.cash - c.price >= 0 && Math.random() < 0.65;
  let reserve = RESERVE[diff] || 150;
  if (c.group >= 0) {
    const mine = GROUPS[c.group].filter((k) => g.own[k] === seat).length;
    const theirs = GROUPS[c.group].filter((k) => g.own[k] >= 0 && g.own[k] !== seat);
    if (mine === GROUPS[c.group].length - 1) reserve = diff === 'hard' ? 0 : 40; // 독점 완성
    if (diff === 'hard' && theirs.length === GROUPS[c.group].length - 1 && new Set(theirs.map((k) => g.own[k])).size === 1) reserve = 30; // 남의 독점 막기
  }
  if (c.kind === 'mark') reserve = Math.min(reserve, 100);
  return p.cash - c.price >= reserve;
}
function wantsBuild(g, seat, i, diff) {
  const p = g.players[seat];
  const cost = buildCost(i, g.lvl[i] + 1);
  if (diff === 'away' || !canBuild(g, seat, i)) return false;
  if (diff === 'easy') return Math.random() < 0.5 && p.cash - cost >= 50;
  const reserve = diff === 'hard' ? (hasMonopoly(g, seat, CELLS[i].group) ? 100 : 180) : 220;
  return p.cash - cost >= reserve;
}
/** 인수할까: 남는 돈이 넉넉하고, 독점을 완성하거나 통행료가 큰 실이면 */
function wantsTakeover(g, seat, i, diff) {
  const p = g.players[seat];
  if (diff === 'away') return false;
  const left = p.cash - takeoverPrice(g, i);
  if (diff === 'easy') return left >= 100 && Math.random() < 0.3;
  const c = CELLS[i];
  const mine = c.group >= 0 ? GROUPS[c.group].filter((k) => k !== i && g.own[k] === seat).length : 0;
  const completes = c.group >= 0 && mine === GROUPS[c.group].length - 1;
  const need = diff === 'hard' ? (completes ? 150 : 400) : 500;
  return left >= need && (completes || g.lvl[i] >= 2 || diff === 'hard');
}

/** 엘리베이터로 갈 칸 점수 */
function flyScore(g, seat, to) {
  const p = g.players[seat];
  const c = CELLS[to];
  let s = to < p.pos || to === 0 ? SALARY : 0;
  if (isProp(to)) {
    const o = g.own[to];
    if (o < 0) s += p.cash >= c.price ? 120 + c.price * 0.3 + (c.group >= 0 && GROUPS[c.group].filter((k) => g.own[k] === seat).length * 80) : 0;
    else if (o === seat) s += canBuild(g, seat, to) ? 90 + rentOf(g, to) : 10;
    else s -= g.players[o].out ? 0 : rentOf(g, to) * (p.pass ? 0 : 1);
  } else if (c.kind === 'welfare') s += g.fund;
  else if (c.kind === 'fund') s -= taxOf(g, seat);
  else if (c.kind === 'festival') s += CELLS.some((x) => x.kind === 'room' && g.own[x.i] === seat) ? 60 : 0;
  else if (c.kind === 'card') s += 20;
  else if (c.kind === 'jail') s -= 10;
  return s;
}
function bestFly(g, seat, diff = 'normal') {
  if (diff === 'away') return 0;
  let best = 0;
  let bv = -Infinity;
  for (let i = 0; i < 40; i++) {
    if (i === 30) continue;
    const v = flyScore(g, seat, i) + (diff === 'easy' ? Math.random() * 300 : 0);
    if (v > bv) {
      bv = v;
      best = i;
    }
  }
  return best;
}

/** 봇 한 걸음 (자리 비운 사람은 diff='away': 사지 않고 넘기기) */
function botStep(g, seat, diff = 'normal') {
  const p = g.players[seat];
  if (g.phase === 'buy') return wantsBuy(g, seat, g.pending, diff) ? buy(g, seat) : skip(g, seat);
  if (g.phase === 'build') {
    if (!wantsBuild(g, seat, g.pending, diff)) return skip(g, seat);
    // 남길 돈을 지키는 선에서 가장 높이
    const i = g.pending;
    const keep = diff === 'easy' ? 50 : diff === 'hard' ? 120 : 200;
    let to = g.lvl[i] + 1;
    while (to < buildTop(g, seat, i) && p.cash - buildCostTo(g, i, to + 1) >= keep) to++;
    return build(g, seat, to);
  }
  if (g.phase === 'festival') {
    const mine = CELLS.filter((x) => x.kind === 'room' && g.own[x.i] === seat).map((x) => x.i);
    if (diff === 'away' || !mine.length) return skip(g, seat);
    return festival(g, seat, mine.sort((a, b) => rentOf(g, b) - rentOf(g, a))[0]);
  }
  if (g.phase === 'takeover') return wantsTakeover(g, seat, g.pending, diff) ? takeover(g, seat) : skip(g, seat);
  if (p.elev) return fly(g, seat, bestFly(g, seat, diff));
  if (p.jail > 0 && diff !== 'away' && diff !== 'easy' && p.cash >= BAIL + 300) {
    const evs = payBail(g, seat);
    return evs.concat(roll(g, seat));
  }
  return roll(g, seat);
}

/** 화면용 공개 상태 (다음 카드 순서만 숨김) */
function publicView(g) {
  return {
    n: g.n,
    players: g.players,
    own: g.own,
    lvl: g.lvl,
    fund: g.fund,
    turn: g.turn,
    phase: g.phase,
    pending: g.pending == null ? -1 : g.pending,
    dice: g.dice,
    again: g.again,
    round: g.round,
    maxRounds: g.maxRounds,
    maxTurns: g.maxTurns,
    survival: !!g.survival,
    festival: g.festival == null ? -1 : g.festival,
    monopolyKind: g.monopolyKind || '',
    turnsDone: g.turnsDone || 0,
    winner: g.winner,
    endReason: g.endReason,
    moves: g.moves,
  };
}

const won = (v) => (v >= 10000 ? (v / 10000).toFixed(v % 10000 ? 1 : 0) + '억' : v + '만');

// ---------- 자가 테스트 ----------
function runSelfTests(n) {
  const games = typeof n === 'number' ? n : 2000;
  const results = [];
  const ok = (name, cond) => results.push({ name, pass: !!cond });
  ok('판은 40칸', CELLS.length === 40);
  ok('행운 쪽지 6칸 + 학교 축제 1칸', CELLS.filter((c) => c.kind === 'card').length === 6 && CELLS.filter((c) => c.kind === 'festival').length === 1);
  ok('명소 4곳', CELLS.filter((c) => c.kind === 'mark').length === 4);
  ok('색 그룹 8개 × 3칸', GROUPS.length === 8 && GROUPS.every((x) => x.length === 3));
  ok('그룹은 같은 층', GROUPS.every((x) => x.every((k) => CELLS[k].floor === CELLS[x[0]].floor)));
  ok('글빛도서관이 가장 비쌈', CELLS[39].price === Math.max(...CELLS.filter((c) => c.price).map((c) => c.price)));
  ok('행운 쪽지 15~20종', CARDS.length >= 15 && CARDS.length <= 20);
  // 정해진 주사위로 흐름 확인
  let g = newGame(2);
  const T0 = totalMoney(g);
  roll(g, 0, [1, 2]); // 3칸 → 방송실
  ok('주인 없는 실에 멈추면 사기 단계', g.phase === 'buy' && g.pending === 3);
  let threw = false;
  try {
    roll(g, 1, [1, 2]);
  } catch {
    threw = true;
  }
  ok('남의 차례에는 못 굴림', threw);
  buy(g, 0);
  ok('사면 내 땅, 첫 바퀴라 건물 없이 차례 넘어감', g.own[3] === 0 && g.turn === 1 && g.phase === 'roll' && g.players[0].cash === START_MONEY - 60);
  roll(g, 1, [1, 2]);
  const R0 = 6 * RENT_MULT[0];
  ok('남의 실이면 통행료 자동, 이어서 인수 기회', g.players[1].cash === START_MONEY - R0 && g.players[0].cash === START_MONEY - 60 + R0 && g.phase === 'takeover');
  skip(g, 1);
  ok('돈 보존', totalMoney(g) === T0);
  // 더블은 한 번 더, 세 번이면 숙직실
  g = newGame(2);
  roll(g, 0, [2, 2]);
  if (g.phase === 'buy') skip(g, 0);
  ok('더블이면 같은 사람 한 번 더', g.turn === 0 && g.phase === 'roll');
  roll(g, 0, [5, 5]); // 4+10=14 가정실 (숙직실·행운 쪽지 칸은 피함)
  if (g.phase === 'buy') skip(g, 0);
  roll(g, 0, [1, 1]);
  ok('더블 세 번이면 숙직실', g.players[0].pos === 10 && g.players[0].jail === JAIL_TURNS && g.turn === 1);
  // 숙직실 3턴
  g = newGame(2);
  g.players[0].pos = 10;
  g.players[0].jail = 3;
  roll(g, 0, [1, 2]);
  ok('숙직실에서 더블 아니면 그대로', g.players[0].pos === 10 && g.players[0].jail === 2);
  g.turn = 0;
  roll(g, 0, [3, 3]);
  ok('더블이면 탈출', g.players[0].jail === 0 && g.players[0].pos === 16);
  // 주사위로 숙직실 칸에 멈춰도 갇힘
  g = newGame(2);
  g.players[0].pos = 4;
  roll(g, 0, [2, 4]);
  ok('주사위로 숙직실에 멈추면 갇힘', g.players[0].pos === 10 && g.players[0].jail === JAIL_TURNS);
  // 3턴을 꼬박 쉬고 4번째 턴에 움직임
  g = newGame(2);
  g.players[0].pos = 10;
  g.players[0].jail = JAIL_TURNS;
  let rested = 0;
  for (let k = 0; k < 3; k++) {
    g.turn = 0;
    g.phase = 'roll';
    roll(g, 0, [1, 2]);
    if (g.players[0].pos === 10) rested++;
  }
  g.turn = 0;
  g.phase = 'roll';
  roll(g, 0, [1, 2]);
  ok('숙직실 3턴 쉬고 4번째 턴에 이동', rested === 3 && g.players[0].jail === 0 && g.players[0].pos === 13);
  // 엘리베이터
  g = newGame(2);
  g.players[0].pos = 30;
  g.players[0].elev = true;
  const c0 = g.players[0].cash;
  fly(g, 0, 5);
  ok('엘리베이터: 교문 지나면 용돈 + 원하는 칸', g.players[0].pos === 5 && g.players[0].cash === c0 + SALARY && g.phase === 'buy');
  // 독점 2배 + 건물
  g = newGame(2);
  GROUPS[0].forEach((k) => (g.own[k] = 1));
  ok('독점하면 통행료 2배', rentOf(g, 1) === 6 * RENT_MULT[0] * 2);
  g.lvl[1] = 3;
  ok('체험관 통행료', rentOf(g, 1) === 6 * RENT_MULT[3] * 2);
  // 파산: 건물→땅 팔고도 못 내면 탈락
  g = newGame(2);
  g.own[39] = 1;
  g.lvl[39] = 3;
  g.bank += g.players[0].cash - 10;
  g.players[0].cash = 10;
  const T1 = totalMoney(g);
  g.own[1] = 0;
  g.lvl[1] = 2;
  g.players[0].pos = 37;
  roll(g, 0, [1, 1]);
  ok('못 내면 파산하고 승리 결정', g.players[0].out && g.phase === 'over' && g.winner === 1 && g.own[1] === -1);
  ok('파산 뒤에도 돈 보존', totalMoney(g) === T1);
  // 복지 기부함 → 복지실
  g = newGame(2);
  g.players[0].pos = 35;
  roll(g, 0, [1, 2]);
  const F0 = g.fund;
  ok('복지 기부함에 내면 쌓임', F0 > 0);
  g.turn = 0;
  g.phase = 'roll';
  g.players[0].pos = 18;
  const c1 = g.players[0].cash;
  roll(g, 0, [1, 1]);
  ok('복지실에 멈추면 기부금을 받음', g.players[0].cash === c1 + F0 && g.fund === 0);
  // 랜드마크: 체험관 다음 4단계, 통행료가 크게 오름
  g = newGame(2);
  g.own[1] = 0;
  g.lvl[1] = 3;
  g.players[0].pos = 0;
  g.players[0].laps = 1;
  g.players[0].cash = 5000;
  roll(g, 0, [1, 0]);
  ok('체험관 위에 랜드마크를 지을 수 있음', g.phase === 'build' && g.pending === 1);
  build(g, 0);
  ok('랜드마크 통행료 = 땅값/10 × 200', g.lvl[1] === MAX_LVL && rentOf(g, 1) === Math.round(CELLS[1].price / 10) * RENT_MULT[4]);
  // 인수: 통행료 낸 뒤 인수 값(땅+건물 × 2)을 주인에게 내고 가져옴, 랜드마크는 못 함
  g = newGame(2);
  g.own[3] = 1;
  g.lvl[3] = 1;
  g.players[0].pos = 1;
  g.players[0].cash = 3000;
  const price = takeoverPrice(g, 3);
  roll(g, 0, [1, 1]);
  ok('통행료 낸 뒤 인수 기회', g.phase === 'takeover' && g.pending === 3 && price === (CELLS[3].price + buildCost(3, 1)) * TAKEOVER_MULT);
  const ownerCash = g.players[1].cash;
  takeover(g, 0);
  ok('인수하면 내 실(건물 그대로), 주인이 인수 값을 받음', g.own[3] === 0 && g.lvl[3] === 1 && g.players[1].cash === ownerCash + price);
  g = newGame(2);
  g.own[3] = 1;
  g.lvl[3] = MAX_LVL;
  g.players[0].pos = 1;
  g.players[0].cash = 9000;
  roll(g, 0, [1, 1]);
  ok('랜드마크는 인수 못 함', g.phase !== 'takeover' && g.own[3] === 1);
  // 여러 단계 한 번에 · 첫 바퀴는 땅만
  g = newGame(2);
  g.own[1] = 0;
  g.players[0].cash = 5000;
  ok('첫 바퀴 전에는 못 지음', buildTop(g, 0, 1) === 0);
  g.players[0].laps = 1;
  ok('체험관까지 한 번에, 랜드마크는 체험관 뒤', buildTop(g, 0, 1) === 3);
  g.phase = 'build';
  g.pending = 1;
  build(g, 0, 3);
  ok('한 번에 3단계 짓기', g.lvl[1] === 3 && g.players[0].cash === 5000 - buildCost(1, 1) * 3);
  // 독점 승리
  g = newGame(2);
  LINES[0].forEach((k) => (g.own[k] = 0));
  g.own[LINES[0][0]] = -1;
  g.players[0].pos = LINES[0][0] - 1;
  g.players[0].cash = 5000;
  roll(g, 0, [1, 0]);
  buy(g, 0);
  ok('한 줄 전부 가지면 독점 승리', g.phase === 'over' && g.endReason === 'monopoly' && g.winner === 0 && g.monopolyKind === 'line');
  g = newGame(2);
  MARKS.slice(0, 3).forEach((k) => (g.own[k] = 1));
  ok('명소를 많이 가질수록 통행료 배수', rentOf(g, MARKS[0]) === CELLS[MARKS[0]].rent * 3);
  // 축제·세금·탈출권·팔기
  g = newGame(2);
  g.own[21] = 0;
  g.players[0].pos = 20;
  roll(g, 0, [1, 1]);
  ok('학교 축제 칸: 내 실을 고르는 단계', g.phase === 'festival');
  const before = rentOf(g, 21);
  festival(g, 0, 21);
  ok('축제 연 실은 통행료 2배', g.festival === 21 && rentOf(g, 21) === before * FESTIVAL_MULT);
  g = newGame(2);
  g.players[0].pos = 36;
  const tax = taxOf(g, 0);
  roll(g, 0, [1, 1]);
  ok('복지 기부함: 총자산의 10%', g.fund === tax && tax === Math.round((START_MONEY * TAX_RATE) / 10) * 10);
  g = newGame(2);
  g.players[0].escape = 1;
  g.players[0].pos = 4;
  roll(g, 0, [2, 4]);
  ok('숙직실 탈출권이면 안 갇힘', g.players[0].pos === 10 && g.players[0].jail === 0 && g.players[0].escape === 0);
  g = newGame(2);
  g.own[3] = 0;
  g.lvl[3] = 2;
  const c3 = g.players[0].cash;
  sell(g, 0, 3);
  ok('팔기: 건물 한 단계 반값', g.lvl[3] === 1 && g.players[0].cash === c3 + Math.floor(buildCost(3, 2) / 2));
  // 한 사람이라도 파산하면 끝, 남은 사람 중 총자산 1등
  g = newGame(3);
  g.own[3] = 1;
  g.lvl[3] = MAX_LVL;
  g.players[0].pos = 1;
  g.players[0].cash = 1;
  g.players[2].cash = 5000;
  roll(g, 0, [1, 1]);
  ok('한 명 파산하면 바로 끝, 남은 사람 중 총자산 1등 승리', g.phase === 'over' && g.endReason === 'bankrupt' && g.winner === 2);
  // 무작위 봇 대전
  let errors = 0;
  let leaks = 0;
  let unfinished = 0;
  let bankrupts = 0;
  const diffs = ['easy', 'normal', 'hard'];
  for (let k = 0; k < games; k++) {
    const n = 2 + (k % 3);
    const t = newGame(n, k % 10 === 9 ? {} : { rounds: [10, 15, 20][k % 3] }); // 열 판에 한 번은 제한 없이 (파산까지)
    const total = totalMoney(t);
    const dif = Array.from({ length: n }, (_, s) => diffs[(k + s) % 3]);
    let steps = 0;
    try {
      while (t.phase !== 'over' && steps++ < 20000) {
        botStep(t, t.turn, dif[t.turn]);
        if (totalMoney(t) !== total || t.players.some((p) => p.cash < 0)) {
          leaks++;
          break;
        }
      }
    } catch (e) {
      errors++;
      if (errors < 3 && typeof console !== 'undefined') console.log('봇 대전 오류', e && e.message);
    }
    if (t.phase !== 'over') unfinished++;
    if (t.players.some((p) => p.out)) bankrupts++;
  }
  ok(`봇끼리 ${games}판 오류 0`, errors === 0);
  ok(`봇끼리 ${games}판 돈 보존`, leaks === 0);
  ok(`봇끼리 ${games}판 모두 끝남`, unfinished === 0);
  ok('파산이 일어나는 판도 있음', bankrupts > 0);
  const passed = results.filter((r) => r.pass).length;
  if (typeof console !== 'undefined') console.table?.(results);
  return { passed, total: results.length, results };
}

return { START_MONEY, SALARY, BAIL, DONATION, JAIL_TURNS, BANK_START, ROUND_CHOICES, TURN_CHOICES, BUILD_NAMES, RENT_MULT, MAX_LVL, TAKEOVER_MULT, SAFETY_ROUNDS, FLOOR_COLORS, GROUP_COLORS, BUILD_COST, CELLS, GROUPS, isProp, buildCost, takeoverPrice, floorName, LINES, MARKS, FESTIVAL_MULT, TAX_RATE, CARDS, newGame, totalMoney, rentOf, hasMonopoly, propValue, assetsOf, rentTable, roll, payBail, fly, buy, buildTop, canBuild, buildCostTo, build, festival, sell, taxOf, takeover, skip, flyScore, bestFly, botStep, publicView, won, runSelfTests };
})();

// ==================== OCRules (games/one-card/js/rules.js) ====================
const OCRules = (() => {
// 원카드 — 규칙 엔진 + 봇 (브라우저와 서버가 같이 씀, DOM·import 없음)
// 카드 코드: 무늬 1글자 + 숫자/문자 1글자
//   무늬: s ♠ · h ♥ · d ♦ · c ♣      숫자: A 2 3 4 5 6 7 8 9 T(10) J Q K
//   조커: 'XB' 흑백 조커(+5) · 'XC' 컬러 조커(+7)
// 규칙(한국에서 흔히 하는 방식):
//   - 맨 위 카드와 무늬 또는 숫자/문자가 같으면 냄. 조커는 아무 때나. 조커 다음엔 아무 카드나.
//   - 낼 게 없으면 1장 뽑음. 뽑은 카드를 낼 수 있으면 '내기' 또는 '넘기기'를 고름.
//   - 공격: 2 +2, A +3, ♠A +5, 흑백 조커 +5, 컬러 조커 +7.
//     공격을 받으면 같은 숫자 공격(무늬 상관없음), 같은 무늬의 더 센 공격, 또는 (더 센) 조커로 막고 넘김 → 쌓임.
//     못 막으면 쌓인 만큼 뽑고 차례 끝.
//   - J 건너뛰기, Q 방향 바꾸기(2명이면 건너뛰기), K 한 번 더, 7 무늬 바꾸기.
//   - 한 장 남으면 '원카드!'. 안 외친 채로 남이 먼저 지적하면 1장 벌칙.
//   - 손패가 파산 장수 이상이 되면 파산(탈락, 카드는 뽑을 더미 밑으로). 손패를 다 내면 순위 확정.
//   - 옵션: 처음 장수 5/6/7, 파산 장수 15/20/25, 조커 포함, 끝까지 순위 / 1등만

const SUITS = ['s', 'h', 'd', 'c'];
const SUIT_SYM = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SUIT_NAME = { s: '스페이드', h: '하트', d: '다이아', c: '클로버' };
const SUIT_RED = { s: false, h: true, d: true, c: false };
const RANKS = 'A23456789TJQK';
const RANK_LABEL = { A: 'A', T: '10', J: 'J', Q: 'Q', K: 'K' };
const MAX_PLAYERS = 5;
const HAND_CHOICES = [5, 6, 7];
const BUST_CHOICES = [15, 20, 25];
const DEFAULT_OPTS = { hand: 7, bust: 20, jokers: true, mode: 'all' };
const CALL_P = { easy: 0.55, normal: 0.82, hard: 0.96 }; // 봇이 '원카드!'를 잊지 않을 확률
const CATCH_P = { easy: 0.45, normal: 0.8, hard: 1 }; // 봇이 깜빡한 사람을 지적할 확률

const isJoker = (c) => c === 'XB' || c === 'XC';
const rankOf = (c) => (isJoker(c) ? c : c[1]);
const suitOf = (c) => (isJoker(c) ? null : c[0]);

/** 공격 세기 (공격 카드가 아니면 0) */
function power(c) {
  if (c === 'XC') return 7;
  if (c === 'XB') return 5;
  if (c === 'sA') return 5;
  if (c[1] === 'A') return 3;
  if (c[1] === '2') return 2;
  return 0;
}
const isAttack = (c) => power(c) > 0;
/** 첫 카드로 쓸 수 있는 '일반 숫자 카드' (공격·특수 아님) */
const isPlain = (c) => !isJoker(c) && '345689T'.indexOf(c[1]) >= 0;

function makeDeck(jokers = true) {
  const d = [];
  SUITS.forEach((s) => [...RANKS].forEach((r) => d.push(s + r)));
  if (jokers) d.push('XB', 'XC');
  return d;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

/** 로그용 이름: '♠ 7', '♥ 10', '흑백 조커' */
function cardName(c) {
  if (!c) return '';
  if (c === 'XB') return '흑백 조커';
  if (c === 'XC') return '컬러 조커';
  return SUIT_SYM[c[0]] + ' ' + (RANK_LABEL[c[1]] || c[1]);
}

/** 패 정렬: 무늬 → 숫자, 조커는 맨 끝 */
function compareCodes(a, b) {
  const sa = isJoker(a) ? 9 : SUITS.indexOf(a[0]);
  const sb = isJoker(b) ? 9 : SUITS.indexOf(b[0]);
  if (sa !== sb) return sa - sb;
  if (isJoker(a)) return a === 'XB' ? -1 : 1;
  return RANKS.indexOf(a[1]) - RANKS.indexOf(b[1]);
}

/** 평소(공격 없음)에 낼 수 있나. suit: 지금 무늬(null이면 아무거나) */
function canPlay(c, top, suit) {
  if (isJoker(c) || !top || isJoker(top) || !suit) return true;
  return c[0] === suit || c[1] === top[1];
}

/** 공격을 막을 수 있나 */
function canDefend(c, top, suit) {
  if (!isAttack(c) || !top) return false;
  if (isJoker(c)) return !isJoker(top) || power(c) >= power(top);
  if (isJoker(top)) return false;
  if (c[1] === top[1]) return true; // 같은 숫자 공격
  return power(c) > power(top) && c[0] === suit; // 같은 무늬 더 센 공격
}

function topOf(g) {
  return g.discard[g.discard.length - 1];
}
const alive = (g, s) => g.status[s] === 'in';
const aliveCount = (g) => g.status.filter((x) => x === 'in').length;

/** from 다음 자리 (끝난 사람 건너뜀) */
function nextSeat(g, from, steps = 1) {
  let s = from;
  for (let k = 0; k < steps; k++) {
    for (let t = 0; t < g.n; t++) {
      s = (((s + g.dir) % g.n) + g.n) % g.n;
      if (alive(g, s)) break;
    }
  }
  return s;
}

function totalCards(g) {
  return g.draw.length + g.discard.length + g.hands.reduce((s, h) => s + h.length, 0);
}

function playableCodes(g, seat) {
  const hand = g.hands[seat] || [];
  const top = topOf(g);
  const out = [];
  hand.forEach((c) => {
    const ok = g.attack > 0 ? canDefend(c, top, g.suit) : canPlay(c, top, g.suit);
    if (ok && out.indexOf(c) < 0) out.push(c);
  });
  return out;
}

function normOpts(o = {}) {
  return {
    hand: HAND_CHOICES.indexOf(Number(o.hand)) >= 0 ? Number(o.hand) : DEFAULT_OPTS.hand,
    bust: BUST_CHOICES.indexOf(Number(o.bust)) >= 0 ? Number(o.bust) : DEFAULT_OPTS.bust,
    jokers: o.jokers === undefined ? DEFAULT_OPTS.jokers : !!o.jokers,
    mode: o.mode === 'first' ? 'first' : 'all',
  };
}

function newGame(n, opts, deck) {
  if (n < 2 || n > MAX_PLAYERS) throw new Error('2~5명이 할 수 있어요.');
  const o = normOpts(opts);
  const draw = deck ? deck.slice() : shuffle(makeDeck(o.jokers));
  const g = {
    n,
    opts: o,
    deckSize: draw.length,
    hands: [],
    draw,
    discard: [],
    suit: null,
    dir: 1,
    turn: 0,
    phase: 'play',
    attack: 0,
    drawn: null,
    unsafe: -1,
    catchTried: false,
    status: new Array(n).fill('in'),
    places: [], // 다 낸 순서
    busted: [], // 파산한 순서
    ranking: null,
    winner: -1,
    moves: 0,
  };
  for (let i = 0; i < n; i++) g.hands.push(g.draw.splice(0, o.hand));
  let guard = 0;
  while (!isPlain(g.draw[0]) && guard++ < 60) g.draw.push(g.draw.shift());
  const first = g.draw.shift();
  g.discard.push(first);
  g.suit = first[0];
  g.turn = Math.floor(Math.random() * n);
  return g;
}

function err(msg) {
  throw new Error(msg);
}

/** k장 뽑기 (더미가 떨어지면 버린 더미를 섞어 재활용) */
function drawCards(g, seat, k, evs) {
  const got = [];
  for (let i = 0; i < k; i++) {
    if (!g.draw.length && g.discard.length > 1) {
      const top = g.discard.pop();
      g.draw = shuffle(g.discard);
      g.discard = [top];
      evs.push({ type: 'recycle', n: g.draw.length });
    }
    if (!g.draw.length) break;
    got.push(g.draw.shift());
  }
  g.hands[seat] = g.hands[seat].concat(got);
  return got;
}

/** 파산 확인: 파산이면 카드는 뽑을 더미 밑에 섞어 넣음 */
function checkBust(g, seat, evs) {
  if (!alive(g, seat) || g.hands[seat].length < g.opts.bust) return false;
  g.status[seat] = 'bust';
  g.busted.push(seat);
  const back = shuffle(g.hands[seat]);
  g.hands[seat] = [];
  g.draw = g.draw.concat(back);
  if (g.unsafe === seat) g.unsafe = -1;
  evs.push({ type: 'bust', seat, n: back.length });
  return true;
}

/** 끝났는지 확인하고 순위 정리. 끝났으면 true */
function checkEnd(g, evs) {
  const left = aliveCount(g);
  const over = left <= 1 || (g.opts.mode === 'first' && g.places.length >= 1);
  if (!over) return false;
  const rest = [];
  for (let i = 0; i < g.n; i++) if (alive(g, i)) rest.push(i);
  rest.sort((a, b) => g.hands[a].length - g.hands[b].length);
  g.ranking = g.places.concat(rest, g.busted.slice().reverse());
  g.winner = g.ranking[0];
  g.phase = 'over';
  g.unsafe = -1;
  evs.push({ type: 'end', winner: g.winner, ranking: g.ranking.slice() });
  return true;
}

/** 차례를 다음 사람에게 (자리가 끝났으면 그다음) */
function passTurn(g, from, steps = 1) {
  g.turn = nextSeat(g, from, steps);
}

function checkTurn(g, seat) {
  if (g.phase === 'over') err('이미 끝난 판이에요.');
  if (seat !== g.turn) err('내 차례가 아니에요.');
}

/** 카드 내기. opts: { suit: 7을 낼 때 고른 무늬, call: 한 장 남을 때 '원카드!'를 같이 외침 } */
function play(g, seat, code, opts = {}) {
  checkTurn(g, seat);
  code = String(code || '');
  if (g.phase === 'drawn' && code !== g.drawn) err('방금 뽑은 카드만 낼 수 있어요. 아니면 넘기세요.');
  const hand = g.hands[seat];
  const at = hand.indexOf(code);
  if (at < 0) err('그 카드가 손에 없어요.');
  const top = topOf(g);
  const defending = g.attack > 0;
  if (defending && !canDefend(code, top, g.suit)) err('공격 중이에요! 같은 숫자 공격이나 더 센 공격(같은 무늬), 조커로만 막을 수 있어요.');
  if (!defending && !canPlay(code, top, g.suit)) err('무늬나 숫자/문자가 같은 카드만 낼 수 있어요.');
  const seven = !isJoker(code) && code[1] === '7';
  if (seven && SUITS.indexOf(opts.suit) < 0) err('바꿀 무늬를 골라 주세요.');
  const evs = [];
  hand.splice(at, 1);
  g.discard.push(code);
  if (isJoker(code)) g.suit = null;
  else g.suit = seven ? opts.suit : code[0];
  g.unsafe = -1;
  g.drawn = null;
  g.phase = 'play';
  g.moves++;
  const pw = power(code);
  if (pw) g.attack += pw;
  evs.push({ type: 'play', seat, code, suit: g.suit, attack: g.attack, defend: defending, left: hand.length });
  if (!hand.length) {
    g.status[seat] = 'done';
    g.places.push(seat);
    evs.push({ type: 'finish', seat, place: g.places.length });
    if (checkEnd(g, evs)) return evs;
    passTurn(g, seat);
    if (g.attack) evs.push({ type: 'attack', to: g.turn, total: g.attack });
    return evs;
  }
  if (hand.length === 1) {
    if (opts.call) evs.push({ type: 'call', seat });
    else {
      g.unsafe = seat;
      g.catchTried = false;
    }
  }
  const r = code[1];
  if (pw) {
    passTurn(g, seat);
    evs.push({ type: 'attack', to: g.turn, total: g.attack });
  } else if (r === 'J' || (r === 'Q' && aliveCount(g) === 2)) {
    const nx = nextSeat(g, seat);
    if (r === 'Q') evs.push({ type: 'reverse', seat, dir: g.dir, asSkip: true });
    evs.push({ type: 'skip', seat: nx });
    passTurn(g, nx);
  } else if (r === 'Q') {
    g.dir = -g.dir;
    evs.push({ type: 'reverse', seat, dir: g.dir });
    passTurn(g, seat);
  } else if (r === 'K') {
    evs.push({ type: 'again', seat });
    g.turn = seat;
  } else passTurn(g, seat);
  return evs;
}

/** 뽑기: 공격 중이면 쌓인 만큼 받고 차례 끝. 아니면 1장, 낼 수 있으면 phase 'drawn' */
function draw(g, seat) {
  checkTurn(g, seat);
  if (g.phase !== 'play') err('이미 뽑았어요. 내거나 넘기세요.');
  const evs = [];
  g.unsafe = -1;
  g.moves++;
  if (g.attack > 0) {
    const k = g.attack;
    g.attack = 0;
    const got = drawCards(g, seat, k, evs);
    evs.push({ type: 'take', seat, n: got.length, forced: k });
    if (checkBust(g, seat, evs) && checkEnd(g, evs)) return evs;
    passTurn(g, seat);
    return evs;
  }
  const got = drawCards(g, seat, 1, evs);
  evs.push({ type: 'draw', seat, n: got.length });
  if (checkBust(g, seat, evs)) {
    if (!checkEnd(g, evs)) passTurn(g, seat);
    return evs;
  }
  if (got.length && canPlay(got[0], topOf(g), g.suit)) {
    g.phase = 'drawn';
    g.drawn = got[0];
  } else {
    evs.push({ type: 'pass', seat });
    passTurn(g, seat);
  }
  return evs;
}

/** 뽑은 카드를 내지 않고 넘기기 */
function pass(g, seat) {
  checkTurn(g, seat);
  if (g.phase !== 'drawn') err('먼저 카드를 내거나 뽑으세요.');
  g.phase = 'play';
  g.drawn = null;
  passTurn(g, seat);
  return [{ type: 'pass', seat }];
}

/** '원카드!' 외치기 */
function callLast(g, seat) {
  if (g.phase === 'over') err('이미 끝난 판이에요.');
  if (g.unsafe === seat) {
    g.unsafe = -1;
    return [{ type: 'call', seat }];
  }
  if (g.hands[seat] && g.hands[seat].length <= 2) return [];
  err('카드가 한 장 남았을 때 외치는 거예요.');
}

/** 깜빡한 사람 지적하기 → 그 사람이 1장 */
function catchLast(g, by) {
  if (g.phase === 'over') err('이미 끝난 판이에요.');
  const t = g.unsafe;
  if (t < 0) err('지적할 사람이 없어요.');
  if (t === by) err('나 자신은 지적할 수 없어요. 원카드!를 눌러요.');
  if (!alive(g, by)) err('끝난 사람은 지적할 수 없어요.');
  const evs = [];
  const got = drawCards(g, t, 1, evs);
  g.unsafe = -1;
  evs.push({ type: 'catch', by, target: t, n: got.length });
  if (checkBust(g, t, evs) && !checkEnd(g, evs) && g.turn === t) passTurn(g, t);
  return evs;
}

// ---------- 화면용 상태 ----------
function publicView(g, seat) {
  const mine = seat >= 0 && g.hands[seat] ? g.hands[seat].slice() : [];
  const myTurn = seat === g.turn && g.phase !== 'over';
  let playable = [];
  if (myTurn) playable = g.phase === 'drawn' ? [g.drawn] : playableCodes(g, seat);
  return {
    hand: mine,
    counts: g.hands.map((h) => h.length),
    status: g.status.slice(),
    pile: g.discard.slice(-6),
    drawCount: g.draw.length,
    suit: g.suit,
    dir: g.dir,
    turn: g.turn,
    phase: g.phase,
    attack: g.attack,
    drawn: myTurn && g.phase === 'drawn' ? g.drawn : null,
    playable,
    unsafe: g.unsafe,
    places: g.places.slice(),
    ranking: g.ranking ? g.ranking.slice() : null,
    winner: g.winner,
    moves: g.moves,
    opts: Object.assign({}, g.opts),
  };
}

// ---------- 봇 ----------
function suitCounts(hand) {
  const n = { s: 0, h: 0, d: 0, c: 0 };
  hand.forEach((c) => !isJoker(c) && n[c[0]]++);
  return n;
}

/** 내 패에 가장 많은 무늬 */
function botSuit(hand) {
  const n = suitCounts(hand);
  let best = SUITS[Math.floor(Math.random() * 4)];
  SUITS.forEach((s) => n[s] > n[best] && (best = s));
  return best;
}

function scoreCard(g, seat, code, difficulty) {
  const hand = g.hands[seat];
  const rest = hand.slice();
  rest.splice(rest.indexOf(code), 1);
  const cnt = suitCounts(rest);
  const nextN = g.hands[nextSeat(g, seat)].length;
  let minOpp = 99;
  g.hands.forEach((h, i) => i !== seat && alive(g, i) && (minOpp = Math.min(minOpp, h.length)));
  const danger = nextN <= 2 ? 2 : minOpp <= 3 ? 1 : 0;
  const pw = power(code);
  if (pw) {
    // 공격 카드: 상대가 적을 때 쓰고, 평소엔 방어용으로 아껴 둠
    if (isJoker(code)) return danger === 2 ? 60 + pw : rest.length === 0 ? 50 : -5;
    return danger === 2 ? 45 + pw : danger === 1 ? 18 + pw : rest.length <= 1 ? 20 : -2 + (difficulty === 'easy' ? 8 : 0);
  }
  let s = 10 + (code[1] === '7' ? 4 : cnt[code[0]] * 3);
  const r = code[1];
  if (r === 'K') s += rest.length ? 8 : -20; // 한 번 더 (마지막 장이면 그냥)
  else if (r === 'J') s += danger ? 12 : 2;
  else if (r === 'Q') s += g.n > 2 && danger === 1 && nextN > 2 ? -6 : danger ? 8 : 1;
  else if (r === '7') s -= difficulty === 'hard' ? 3 : 0; // 7은 무늬가 막혔을 때를 위해 조금 아낌
  else s += RANKS.indexOf(r) * 0.2;
  return s;
}

/** 봇의 한 수: { action:'play', code, suit, call } | { action:'draw' } | { action:'pass' } */
function botChoose(g, seat, difficulty = 'normal') {
  const hand = g.hands[seat];
  const callP = CALL_P[difficulty] || CALL_P.normal;
  const mk = (code) => {
    const rest = hand.slice();
    rest.splice(rest.indexOf(code), 1);
    const seven = !isJoker(code) && code[1] === '7';
    return { action: 'play', code, suit: seven ? botSuit(rest) : null, call: hand.length === 2 && Math.random() < callP };
  };
  if (g.phase === 'drawn') {
    const c = g.drawn;
    if (isAttack(c) && difficulty === 'hard' && hand.length > 3 && g.hands[nextSeat(g, seat)].length > 3) return { action: 'pass' };
    return mk(c);
  }
  const opts = playableCodes(g, seat);
  if (!opts.length) return { action: 'draw' };
  if (g.attack > 0) {
    if (difficulty === 'easy' && Math.random() < 0.25) return { action: 'draw' };
    // 가장 약한 방어 카드로 막음 (조커는 마지막에)
    const sorted = opts.slice().sort((a, b) => power(a) + (isJoker(a) ? 10 : 0) - (power(b) + (isJoker(b) ? 10 : 0)));
    return mk(difficulty === 'easy' ? opts[Math.floor(Math.random() * opts.length)] : sorted[0]);
  }
  if (difficulty === 'easy' && Math.random() < 0.45) return mk(opts[Math.floor(Math.random() * opts.length)]);
  let best = opts[0];
  let bs = -1e9;
  opts.forEach((c) => {
    const s = scoreCard(g, seat, c, difficulty) + Math.random() * (difficulty === 'hard' ? 0.5 : 2);
    if (s > bs) {
      bs = s;
      best = c;
    }
  });
  return mk(best);
}

function botStep(g, seat, difficulty) {
  const m = botChoose(g, seat, difficulty);
  if (m.action === 'draw') return draw(g, seat);
  if (m.action === 'pass') return pass(g, seat);
  return play(g, seat, m.code, { suit: m.suit, call: m.call });
}

// ---------- 자가 테스트 ----------
function runSelfTests() {
  const results = [];
  const ok = (name, pass) => results.push({ name, pass: !!pass });
  const throws = (fn) => {
    try {
      fn();
    } catch (e) {
      return true;
    }
    return false;
  };
  const deck = makeDeck();
  ok('카드는 54장 (조커 2)', deck.length === 54 && makeDeck(false).length === 52);
  ok('이름: ♠ 7, ♥ 10, 컬러 조커', cardName('s7') === '♠ 7' && cardName('hT') === '♥ 10' && cardName('XC') === '컬러 조커');
  ok('공격 세기', power('h2') === 2 && power('dA') === 3 && power('sA') === 5 && power('XB') === 5 && power('XC') === 7 && power('h7') === 0);
  ok('정렬: 무늬 → 숫자, 조커 끝', ['XC', 'h3', 'sK', 'sA', 'XB'].sort(compareCodes).join() === 'sA,sK,h3,XB,XC');
  ok('같은 무늬 / 같은 숫자면 냄', canPlay('s2', 's9', 's') && canPlay('h9', 's9', 's') && !canPlay('h2', 's9', 's'));
  ok('7 다음엔 고른 무늬', canPlay('d4', 's7', 'd') && !canPlay('s4', 's7', 'd') && canPlay('h7', 's7', 'd'));
  ok('조커는 언제나, 조커 다음엔 아무거나', canPlay('XB', 's9', 's') && canPlay('h4', 'XB', null));
  ok('방어: 같은 숫자 공격', canDefend('d2', 's2', 's') && canDefend('hA', 'sA', 's'));
  ok('방어: 같은 무늬 더 센 공격', canDefend('sA', 's2', 's') && !canDefend('hA', 's2', 's') && !canDefend('s2', 'sA', 's'));
  ok('방어: 조커', canDefend('XB', 'h2', 'h') && canDefend('XC', 'XB', null) && !canDefend('XB', 'XC', null) && !canDefend('sA', 'XB', null));
  ok('일반 카드로는 못 막음', !canDefend('s9', 's2', 's'));

  const g0 = newGame(4);
  ok('7장씩 나눔', g0.hands.every((h) => h.length === 7));
  ok('첫 카드는 일반 숫자', isPlain(topOf(g0)) && g0.suit === topOf(g0)[0]);
  ok('처음 카드 수 보존', totalCards(g0) === 54);
  const g5 = newGame(5, { hand: 5, jokers: false });
  ok('옵션: 5장, 조커 없음', g5.hands.every((h) => h.length === 5) && totalCards(g5) === 52);

  const fixed = (n, hands, top, rest, extra = {}) => {
    const g = newGame(n);
    g.hands = hands.map((h) => h.slice());
    g.discard = [top];
    g.suit = isJoker(top) ? null : top[0];
    g.draw = rest || ['s3', 's4', 's5', 's6', 'h3', 'h4', 'h5', 'h6', 'd3', 'd4', 'd5', 'd6', 'c3', 'c4', 'c5', 'c6', 'c8', 'c9', 'd8', 'd9', 'h8', 'h9', 's8', 's9', 'sT', 'hT', 'dT', 'cT'];
    g.turn = 0;
    g.dir = 1;
    Object.assign(g, extra);
    if (extra.opts) g.opts = normOpts(extra.opts);
    return g;
  };
  // 공격 쌓기·방어
  let g = fixed(3, [['s2', 'h5', 'h6'], ['d2', 'c9', 'c8'], ['h9', 'h8']], 's9');
  play(g, 0, 's2');
  ok('2: +2 공격, 다음 사람 차례', g.attack === 2 && g.turn === 1);
  ok('공격 중엔 일반 카드 못 냄', throws(() => play(g, 1, 'c9')));
  play(g, 1, 'd2');
  ok('같은 숫자로 막으면 쌓임 (+4)', g.attack === 4 && g.turn === 2);
  draw(g, 2);
  ok('못 막으면 쌓인 만큼 뽑고 끝', g.hands[2].length === 6 && g.attack === 0 && g.turn === 0);
  g = fixed(2, [['s2', 'h5'], ['sA', 'XC', 'c8']], 's9');
  play(g, 0, 's2');
  play(g, 1, 'sA');
  ok('♠A로 막기: +2 +5 = 7', g.attack === 7 && g.turn === 0);
  g = fixed(2, [['XB', 'h5'], ['XC', 'c8']], 's9');
  play(g, 0, 'XB');
  play(g, 1, 'XC');
  ok('조커 쌓기: +5 +7 = 12', g.attack === 12);
  // 7 무늬 바꾸기
  g = fixed(2, [['s7', 'h5', 'h6'], ['d3', 'c8']], 's9');
  ok('7은 무늬를 골라야 함', throws(() => play(g, 0, 's7')));
  play(g, 0, 's7', { suit: 'd' });
  ok('7: 무늬가 다이아로', g.suit === 'd' && g.turn === 1 && canPlay('d3', 's7', g.suit));
  // J / Q / K
  g = fixed(3, [['sJ', 'h5'], ['c8'], ['h9']], 's9');
  play(g, 0, 'sJ');
  ok('J: 다음 사람 건너뜀', g.turn === 2);
  g = fixed(3, [['sQ', 'h5'], ['c8'], ['h9']], 's9');
  play(g, 0, 'sQ');
  ok('Q: 방향 바꾸기', g.turn === 2 && g.dir === -1);
  g = fixed(2, [['sQ', 'h5', 'h6'], ['c8']], 's9');
  play(g, 0, 'sQ');
  ok('2명이면 Q = 건너뛰기', g.turn === 0);
  g = fixed(3, [['sK', 's5', 'h6'], ['c8'], ['h9']], 's9');
  const ek = play(g, 0, 'sK');
  ok('K: 한 번 더', g.turn === 0 && ek.some((e) => e.type === 'again'));
  // 원카드 / 지적
  g = fixed(3, [['s3', 'h5'], ['c8', 'c9', 'cT'], ['h9', 'h8']], 's9');
  play(g, 0, 's3');
  ok('안 외치면 지적 대상', g.unsafe === 0);
  catchLast(g, 2);
  ok('지적당하면 1장 벌칙', g.hands[0].length === 2 && g.unsafe === -1);
  g = fixed(3, [['s3', 'h5'], ['c8', 'c9', 'cT'], ['h9', 'h8']], 's9');
  play(g, 0, 's3', { call: true });
  ok('같이 외치면 안전', g.unsafe === -1);
  g = fixed(3, [['s3', 'h5'], ['c8', 'c9', 'cT'], ['h9', 'h8']], 's9');
  play(g, 0, 's3');
  callLast(g, 0);
  ok('내고 나서 외쳐도 안전', g.unsafe === -1 && throws(() => catchLast(g, 1)));
  // 뽑기
  g = fixed(2, [['h3'], ['c8']], 's9', ['s4', 'h4']);
  draw(g, 0);
  ok('뽑은 카드를 낼 수 있으면 고르기', g.phase === 'drawn' && g.drawn === 's4' && g.turn === 0);
  ok('뽑은 뒤엔 그 카드만', throws(() => play(g, 0, 'h3')));
  pass(g, 0);
  ok('넘기면 다음 사람', g.turn === 1 && g.phase === 'play');
  // 재활용
  g = fixed(2, [['h3', 'h4'], ['c8']], 's9', []);
  g.discard = ['d3', 'd4', 'd5', 's9'];
  draw(g, 0);
  ok('더미가 없으면 버린 더미를 섞어 씀', g.discard.length === 1 && g.discard[0] === 's9' && g.draw.length === 2);
  // 파산
  g = fixed(3, [['XC', 'h5'], Array(14).fill('c8'), ['h9', 'h8']], 's9', null, { opts: { bust: 15 } });
  play(g, 0, 'XC');
  const eb = draw(g, 1);
  ok('파산: 15장 넘으면 탈락, 카드는 더미로', g.status[1] === 'bust' && g.hands[1].length === 0 && eb.some((e) => e.type === 'bust') && g.turn === 2);
  // 1등 / 순위
  g = fixed(3, [['s3'], ['c8', 'c9'], ['h9', 'h8', 'h7']], 's9');
  play(g, 0, 's3');
  ok('다 내면 1등, 끝까지 모드는 계속', g.status[0] === 'done' && g.places[0] === 0 && g.phase === 'play' && g.turn === 1);
  g = fixed(3, [['s3'], ['c8', 'c9'], ['h9', 'h8', 'h7']], 's9', null, { opts: { mode: 'first' } });
  play(g, 0, 's3');
  ok('1등만 모드: 바로 끝', g.phase === 'over' && g.winner === 0 && g.ranking.join() === '0,1,2');
  g = fixed(2, [['s3'], ['c8', 'c9']], 's9');
  play(g, 0, 's3');
  ok('2명: 한 명 다 내면 끝', g.phase === 'over' && g.ranking.join() === '0,1');
  g = fixed(3, [['s2'], ['c8', 'c9'], ['h9', 'h8', 'h7']], 's9');
  play(g, 0, 's2');
  ok('공격으로 끝내도 공격은 다음 사람에게', g.attack === 2 && g.turn === 1);
  // 봇
  g = fixed(3, [['h2', 'h5', 'h6', 'c3'], ['h4'], ['c4', 'c5', 'c6']], 'h9');
  ok('다음 사람이 1장이면 공격', botChoose(g, 0, 'hard').code === 'h2');
  g = fixed(3, [['h2', 'h5', 'h6', 'c3'], ['h4', 'h3', 's3', 'd3', 'c3'], ['c4', 'c5', 'c6', 'd6', 'd5']], 'h9');
  ok('평소엔 공격 카드 아낌', botChoose(g, 0, 'hard').code !== 'h2');
  ok('7은 많은 무늬로', botSuit(['d1', 'd2', 'c3', 'XB']) === 'd');

  // 무작위 2,000판 봇끼리
  let bad = 0;
  let unfinished = 0;
  let firstErr = '';
  let busts = 0;
  for (let k = 0; k < 2000; k++) {
    const n = 2 + (k % 4);
    const opts = { hand: HAND_CHOICES[k % 3], bust: BUST_CHOICES[(k >> 2) % 3], jokers: k % 2 === 0, mode: k % 5 === 0 ? 'first' : 'all' };
    const t = newGame(n, opts);
    const size = t.deckSize;
    const diffs = ['easy', 'normal', 'hard'];
    let guard = 0;
    try {
      while (t.phase !== 'over' && guard++ < 5000) {
        if (t.unsafe >= 0 && Math.random() < 0.3) {
          if (Math.random() < 0.5) callLast(t, t.unsafe);
          else {
            const by = nextSeat(t, t.unsafe);
            if (by !== t.unsafe) catchLast(t, by);
          }
          if (t.phase === 'over') break;
        }
        if (!alive(t, t.turn)) bad++;
        botStep(t, t.turn, diffs[(t.turn + k) % 3]);
        if (totalCards(t) !== size) bad++;
      }
      if (t.phase !== 'over') unfinished++;
      else {
        if (t.ranking.length !== n || new Set(t.ranking).size !== n) bad++;
        if (t.status[t.winner] === 'done' && t.hands[t.winner].length) bad++;
      }
      busts += t.busted.length;
    } catch (e) {
      bad++;
      firstErr = firstErr || e.message;
    }
  }
  ok('봇끼리 무작위 2,000판 오류 0 · 카드 보존' + (firstErr ? ' (' + firstErr + ')' : ''), bad === 0);
  ok('2,000판 모두 끝까지 감 (미완 ' + unfinished + ', 파산 ' + busts + '번)', unfinished === 0);
  const passed = results.filter((r) => r.pass).length;
  return { passed, total: results.length, results };
}

return { SUITS, SUIT_SYM, SUIT_NAME, SUIT_RED, RANKS, RANK_LABEL, MAX_PLAYERS, HAND_CHOICES, BUST_CHOICES, DEFAULT_OPTS, CALL_P, CATCH_P, isJoker, rankOf, suitOf, power, isAttack, isPlain, makeDeck, shuffle, cardName, compareCodes, canPlay, canDefend, topOf, alive, aliveCount, nextSeat, totalCards, playableCodes, normOpts, newGame, play, draw, pass, callLast, catchLast, publicView, botSuit, botChoose, botStep, runSelfTests };
})();

// ==================== GWRules (games/gem-workshop/js/rules.js) ====================
const GWRules = (() => {
// 보석 공방 — 규칙 엔진 (브라우저·서버 공용, 순수 함수)
// 보석을 모아 공방 카드를 사고, 카드가 주는 '할인 보석'으로 더 비싼 카드를 사서 15점을 먼저 모으는 게임
// 보석 5색(r 루비 · b 사파이어 · g 에메랄드 · w 진주 · k 흑요석) + y 황금(만능)
// 카드 목록과 후원자 목록은 이 게임을 위해 새로 짠 것

const COLORS = ['r', 'b', 'g', 'w', 'k'];
const ALL = ['r', 'b', 'g', 'w', 'k', 'y'];
const GEM_NAME = { r: '루비', b: '사파이어', g: '에메랄드', w: '진주', k: '흑요석', y: '황금' };
const GOAL = 15;
const HAND_MAX = 10;
const RESERVE_MAX = 3;

// 비용 패턴: [자기 색, 다음 색, 그다음, …] (색 순서를 돌려 가며 5색에 똑같이 적용)
const PATTERNS = [
  // 1단계: 8장씩 → 40장
  [
    [[0, 1, 1, 1, 1], 0],
    [[0, 1, 2, 1, 1], 0],
    [[0, 2, 0, 2, 1], 0],
    [[1, 0, 3, 0, 1], 0],
    [[0, 0, 2, 0, 2], 0],
    [[0, 0, 0, 3, 0], 0],
    [[0, 2, 1, 0, 0], 0],
    [[0, 4, 0, 0, 0], 1],
  ],
  // 2단계: 6장씩 → 30장
  [
    [[2, 0, 3, 2, 0], 1],
    [[0, 3, 0, 2, 3], 1],
    [[0, 0, 1, 4, 2], 2],
    [[0, 5, 0, 0, 0], 2],
    [[3, 0, 0, 0, 5], 2],
    [[6, 0, 0, 0, 0], 3],
  ],
  // 3단계: 4장씩 → 20장
  [
    [[0, 3, 5, 3, 3], 3],
    [[0, 0, 0, 0, 7], 4],
    [[3, 0, 0, 3, 6], 4],
    [[3, 0, 0, 0, 7], 5],
  ],
];

/** 카드 목록 (id: 'c1-r-3' 단계-색-번호) */
function makeCards() {
  const cards = [];
  PATTERNS.forEach((list, t) => {
    COLORS.forEach((c, ci) => {
      list.forEach(([pat, pts], k) => {
        const cost = {};
        pat.forEach((v, off) => {
          if (v) cost[COLORS[(ci + off) % 5]] = v;
        });
        cards.push({ id: `c${t + 1}-${c}-${k}`, tier: t + 1, color: c, pts, cost });
      });
    });
  });
  return cards;
}
const CARD_BY_ID = Object.fromEntries(makeCards().map((c) => [c.id, c]));
const cardOf = (id) => CARD_BY_ID[id] || null;

/** 후원자: 할인 보석이 조건만큼 모이면 차례 끝에 저절로 찾아와 3점 */
function makePatrons() {
  const list = [];
  COLORS.forEach((c, i) => list.push({ id: 'p4-' + c, pts: 3, need: { [c]: 4, [COLORS[(i + 1) % 5]]: 4 } }));
  COLORS.forEach((c, i) => list.push({ id: 'p3-' + c, pts: 3, need: { [c]: 3, [COLORS[(i + 2) % 5]]: 3, [COLORS[(i + 3) % 5]]: 3 } }));
  return list;
}
const PATRON_BY_ID = Object.fromEntries(makePatrons().map((p) => [p.id, p]));
const patronOf = (id) => PATRON_BY_ID[id] || null;

const PATRON_NAME = { 'p4-r': '대장장이 할머니', 'p4-b': '항해사', 'p4-g': '숲지기', 'p4-w': '진주 상인', 'p4-k': '광부 대장', 'p3-r': '왕실 요리사', 'p3-b': '천문학자', 'p3-g': '정원사', 'p3-w': '도서관장', 'p3-k': '시계공' };
const PATRON_EMOJI = { 'p4-r': '👵', 'p4-b': '🧭', 'p4-g': '🌲', 'p4-w': '🦪', 'p4-k': '⛏️', 'p3-r': '👨‍🍳', 'p3-b': '🔭', 'p3-g': '🌷', 'p3-w': '📚', 'p3-k': '⏰' };

function shuffle(a, rnd = Math.random) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const emptyGems = () => ({ r: 0, b: 0, g: 0, w: 0, k: 0, y: 0 });
const sumGems = (o) => ALL.reduce((s, c) => s + (o[c] || 0), 0);

function newGame(n, rnd = Math.random) {
  if (n < 2 || n > 4) throw new Error('2~4명이 할 수 있어요.');
  const per = n === 2 ? 4 : n === 3 ? 5 : 7;
  const bank = { r: per, b: per, g: per, w: per, k: per, y: 5 };
  const cards = makeCards();
  const decks = [1, 2, 3].map((t) => shuffle(cards.filter((c) => c.tier === t).map((c) => c.id), rnd));
  const market = decks.map((d) => d.splice(0, 4));
  const patrons = shuffle(makePatrons(), rnd)
    .slice(0, n + 1)
    .map((p) => p.id);
  return {
    n,
    bank,
    decks,
    market,
    patrons,
    players: Array.from({ length: n }, () => ({ gems: emptyGems(), cards: [], reserved: [], patrons: [] })),
    turn: 0,
    phase: 'play', // play | discard | over
    finalRound: false,
    winner: -1,
    ranking: null,
    moves: 0,
    rnd,
  };
}

/** 할인 보석 (산 카드 색별 개수) */
function bonusOf(p) {
  const o = { r: 0, b: 0, g: 0, w: 0, k: 0 };
  p.cards.forEach((id) => o[cardOf(id).color]++);
  return o;
}
function pointsOf(p) {
  return p.cards.reduce((s, id) => s + cardOf(id).pts, 0) + p.patrons.reduce((s, id) => s + patronOf(id).pts, 0);
}

/** 이 카드를 살 때 실제로 낼 보석 (못 사면 null). 할인 → 같은 색 보석 → 모자란 만큼 황금 */
function payment(p, card) {
  const bonus = bonusOf(p);
  const pay = emptyGems();
  let gold = 0;
  for (const c of COLORS) {
    const need = Math.max(0, (card.cost[c] || 0) - bonus[c]);
    const use = Math.min(need, p.gems[c]);
    pay[c] = use;
    gold += need - use;
  }
  if (gold > p.gems.y) return null;
  pay.y = gold;
  return pay;
}
const canAfford = (p, card) => !!payment(p, card);

function need(cond, msg) {
  if (!cond) throw new Error(msg);
}
function checkTurn(g, seat) {
  need(g.phase !== 'over', '게임이 끝났어요.');
  need(seat === g.turn, '내 차례가 아니에요.');
}

/** 보석 가져오기: 서로 다른 색 최대 3개, 또는 같은 색 2개(그 색이 4개 이상 남았을 때) */
function takeGems(g, seat, gems) {
  checkTurn(g, seat);
  need(g.phase === 'play', '먼저 보석을 돌려놓아 주세요.');
  const list = (gems || []).filter((c) => COLORS.includes(c));
  need(list.length === (gems || []).length && list.length > 0, '가져올 보석을 골라 주세요.');
  const uniq = [...new Set(list)];
  const avail = COLORS.filter((c) => g.bank[c] > 0);
  if (uniq.length === 1 && list.length === 2) {
    need(g.bank[uniq[0]] >= 4, '같은 색 2개는 그 보석이 4개 이상 남아 있을 때만 가져올 수 있어요.');
  } else {
    need(uniq.length === list.length, '같은 색은 2개를 가져갈 때만 겹칠 수 있어요.');
    need(list.length <= 3, '서로 다른 색 3개까지 가져올 수 있어요.');
    need(list.every((c) => g.bank[c] > 0), '다 떨어진 보석이 있어요.');
    need(list.length === 3 || list.length === Math.min(3, avail.length), '서로 다른 색 3개를 골라 주세요. (남은 색이 모자랄 때만 덜 가져올 수 있어요)');
  }
  const p = g.players[seat];
  list.forEach((c) => {
    g.bank[c]--;
    p.gems[c]++;
  });
  return [{ type: 'take', seat, gems: list }, ...afterAction(g, seat)];
}

/** 카드 찜하기: 시장 카드(id) 또는 덱 맨 위('deck1'~'deck3'). 황금 1개를 받음(남아 있으면) */
function reserve(g, seat, target) {
  checkTurn(g, seat);
  need(g.phase === 'play', '먼저 보석을 돌려놓아 주세요.');
  const p = g.players[seat];
  need(p.reserved.length < RESERVE_MAX, '찜은 3장까지만 할 수 있어요.');
  let id;
  let blind = false;
  const m = /^deck([123])$/.exec(target || '');
  if (m) {
    const d = g.decks[m[1] - 1];
    need(d.length > 0, '그 덱은 다 떨어졌어요.');
    id = d.shift();
    blind = true;
  } else {
    const t = g.market.findIndex((row) => row.includes(target));
    need(t >= 0, '시장에 없는 카드예요.');
    id = target;
    refill(g, t, g.market[t].indexOf(id));
  }
  p.reserved.push({ id, blind });
  let gold = false;
  if (g.bank.y > 0) {
    g.bank.y--;
    p.gems.y++;
    gold = true;
  }
  return [{ type: 'reserve', seat, card: blind ? null : id, tier: cardOf(id).tier, gold }, ...afterAction(g, seat)];
}

function refill(g, t, i) {
  const next = g.decks[t].shift();
  if (next) g.market[t][i] = next;
  else g.market[t].splice(i, 1);
}

/** 카드 사기: 시장 카드 또는 내가 찜한 카드 */
function buy(g, seat, id) {
  checkTurn(g, seat);
  need(g.phase === 'play', '먼저 보석을 돌려놓아 주세요.');
  const p = g.players[seat];
  const card = cardOf(id);
  need(card, '없는 카드예요.');
  const t = g.market.findIndex((row) => row.includes(id));
  const r = p.reserved.findIndex((x) => x.id === id);
  need(t >= 0 || r >= 0, '시장이나 내 찜 목록에 있는 카드만 살 수 있어요.');
  const pay = payment(p, card);
  need(pay, '보석이 모자라요.');
  ALL.forEach((c) => {
    p.gems[c] -= pay[c];
    g.bank[c] += pay[c];
  });
  if (r >= 0) p.reserved.splice(r, 1);
  else refill(g, t, g.market[t].indexOf(id));
  p.cards.push(id);
  return [{ type: 'buy', seat, card: id, from: r >= 0 ? 'reserved' : 'market', pay }, ...afterAction(g, seat)];
}

/** 10개 넘게 들고 있으면 돌려놓기 */
function discard(g, seat, gems) {
  checkTurn(g, seat);
  need(g.phase === 'discard', '지금은 돌려놓을 필요가 없어요.');
  const p = g.players[seat];
  const over = sumGems(p.gems) - HAND_MAX;
  const list = (gems || []).filter((c) => ALL.includes(c));
  need(list.length === over, `보석 ${over}개를 돌려놓아야 해요.`);
  const cnt = {};
  list.forEach((c) => (cnt[c] = (cnt[c] || 0) + 1));
  need(Object.keys(cnt).every((c) => p.gems[c] >= cnt[c]), '없는 보석은 돌려놓을 수 없어요.');
  list.forEach((c) => {
    p.gems[c]--;
    g.bank[c]++;
  });
  g.phase = 'play';
  return [{ type: 'discard', seat, gems: list }, ...endTurn(g, seat)];
}

function afterAction(g, seat) {
  g.moves++;
  if (sumGems(g.players[seat].gems) > HAND_MAX) {
    g.phase = 'discard';
    return [{ type: 'mustDiscard', seat, over: sumGems(g.players[seat].gems) - HAND_MAX }];
  }
  return endTurn(g, seat);
}

function endTurn(g, seat) {
  const evs = [];
  const p = g.players[seat];
  const bonus = bonusOf(p);
  const visit = g.patrons.find((id) => Object.entries(patronOf(id).need).every(([c, v]) => bonus[c] >= v));
  if (visit) {
    g.patrons = g.patrons.filter((id) => id !== visit);
    p.patrons.push(visit);
    evs.push({ type: 'patron', seat, patron: visit });
  }
  if (!g.finalRound && pointsOf(p) >= GOAL) {
    g.finalRound = true;
    evs.push({ type: 'finalRound', seat });
  }
  // 마지막 바퀴: 첫 사람(0번) 바로 앞 사람까지 하고 끝 → 모두 같은 횟수
  if (g.finalRound && seat === g.n - 1) {
    finish(g);
    evs.push({ type: 'over', winner: g.winner, ranking: g.ranking });
    return evs;
  }
  g.turn = (seat + 1) % g.n;
  // 아무것도 못 하는 사람은 건너뜀 (거의 없음)
  for (let k = 0; k < g.n && !canDoAnything(g, g.turn); k++) {
    evs.push({ type: 'pass', seat: g.turn });
    if (g.finalRound && g.turn === g.n - 1) {
      finish(g);
      evs.push({ type: 'over', winner: g.winner, ranking: g.ranking });
      return evs;
    }
    g.turn = (g.turn + 1) % g.n;
  }
  evs.push({ type: 'turn', seat: g.turn });
  return evs;
}

function canDoAnything(g, seat) {
  const p = g.players[seat];
  if (COLORS.some((c) => g.bank[c] > 0)) return true;
  if (p.reserved.length < RESERVE_MAX && (g.market.some((r) => r.length) || g.decks.some((d) => d.length))) return true;
  return allBuyable(g, seat).length > 0;
}

function finish(g) {
  g.phase = 'over';
  const order = g.players.map((p, i) => i);
  order.sort((a, b) => pointsOf(g.players[b]) - pointsOf(g.players[a]) || g.players[a].cards.length - g.players[b].cards.length || a - b);
  g.ranking = order;
  g.winner = order[0];
}

function allBuyable(g, seat) {
  const p = g.players[seat];
  return g.market
    .flat()
    .concat(p.reserved.map((x) => x.id))
    .filter((id) => canAfford(p, cardOf(id)));
}

/** 화면용: 남의 덱에서 찜한 카드는 단계만 보임, 덱 순서는 숨김 */
function publicView(g, mySeat) {
  return {
    n: g.n,
    bank: g.bank,
    market: g.market,
    deckCounts: g.decks.map((d) => d.length),
    patrons: g.patrons,
    turn: g.turn,
    phase: g.phase,
    finalRound: g.finalRound,
    winner: g.winner,
    ranking: g.ranking,
    moves: g.moves,
    players: g.players.map((p, i) => ({
      gems: p.gems,
      cards: p.cards,
      bonus: bonusOf(p),
      pts: pointsOf(p),
      patrons: p.patrons,
      reserved: p.reserved.map((x) => (i === mySeat || !x.blind ? { id: x.id, blind: x.blind } : { id: null, tier: cardOf(x.id).tier, blind: true })),
    })),
  };
}

// ---------- 봇 ----------
/** 카드 가치: 점수 + 후원자에 도움 되는 색 + 싸게 살 수 있는 정도 */
function cardValue(g, seat, id, level) {
  const p = g.players[seat];
  const c = cardOf(id);
  const bonus = bonusOf(p);
  let v = c.pts * 3 + 1;
  if (level !== 'easy') {
    g.patrons.forEach((pid) => {
      const n = patronOf(pid).need[c.color] || 0;
      if (n && bonus[c.color] < n) v += 0.8;
    });
    // 남들이 많이 원하는 색 할인은 조금 더
    v += Object.values(c.cost).reduce((s, x) => s + x, 0) > 0 ? 0 : 0;
  }
  return v;
}
/** 이 카드를 사려면 더 필요한 보석 수 (황금 고려) */
function shortfall(p, card) {
  const bonus = bonusOf(p);
  let miss = 0;
  COLORS.forEach((c) => (miss += Math.max(0, (card.cost[c] || 0) - bonus[c] - p.gems[c])));
  return Math.max(0, miss - p.gems.y);
}

/** 봇 한 수: 이벤트 배열을 돌려줌 */
function botStep(g, seat, level = 'normal') {
  const p = g.players[seat];
  const rnd = g.rnd || Math.random;
  if (g.phase === 'discard') {
    const over = sumGems(p.gems) - HAND_MAX;
    const target = botTarget(g, seat, level);
    const want = target ? cardOf(target).cost : {};
    const pool = [];
    ALL.forEach((c) => {
      for (let i = 0; i < p.gems[c]; i++) pool.push(c);
    });
    // 목표 카드에 덜 필요한 보석부터, 황금은 마지막
    pool.sort((a, b) => (a === 'y') - (b === 'y') || (want[a] || 0) - p.gems[a] - ((want[b] || 0) - p.gems[b]));
    return discard(g, seat, pool.slice(0, over));
  }
  const buyable = allBuyable(g, seat);
  if (buyable.length && (level !== 'easy' || rnd() < 0.7)) {
    buyable.sort((a, b) => cardValue(g, seat, b, level) - cardValue(g, seat, a, level) || cardOf(a).tier - cardOf(b).tier);
    const best = level === 'easy' ? buyable[Math.floor(rnd() * buyable.length)] : buyable[0];
    return buy(g, seat, best);
  }
  const target = botTarget(g, seat, level);
  const card = target && cardOf(target);
  const avail = COLORS.filter((c) => g.bank[c] > 0);
  if (avail.length) {
    const bonus = bonusOf(p);
    const needOf = (c) => (card ? Math.max(0, (card.cost[c] || 0) - bonus[c] - p.gems[c]) : 0);
    const ranked = avail.slice().sort((a, b) => needOf(b) - needOf(a) || g.bank[b] - g.bank[a] || rnd() - 0.5);
    // 같은 색 2개가 더 좋을 때
    const two = ranked.find((c) => needOf(c) >= 2 && g.bank[c] >= 4);
    const take = two && level !== 'easy' && needOf(ranked[1] || two) < 1 ? [two, two] : ranked.slice(0, Math.min(3, avail.length));
    if (sumGems(p.gems) + take.length <= HAND_MAX + 1 || level === 'easy') return takeGems(g, seat, take);
  }
  // 보석이 거의 없거나 손이 가득 → 찜하기
  if (p.reserved.length < RESERVE_MAX) {
    const pick = target && g.market.some((r) => r.includes(target)) ? target : g.market.flat()[0] || ['deck1', 'deck2', 'deck3'].find((d, i) => g.decks[i].length);
    if (pick) return reserve(g, seat, pick);
  }
  if (avail.length) return takeGems(g, seat, avail.slice(0, Math.min(3, avail.length)));
  if (buyable.length) return buy(g, seat, buyable[0]);
  throw new Error('봇이 둘 수가 없어요.');
}

function botTarget(g, seat, level) {
  const p = g.players[seat];
  const opts = g.market.flat().concat(p.reserved.map((x) => x.id));
  if (!opts.length) return null;
  const score = (id) => {
    const c = cardOf(id);
    const miss = shortfall(p, c);
    return cardValue(g, seat, id, level) / (1 + miss * (level === 'hard' ? 0.9 : 1.4));
  };
  return opts.sort((a, b) => score(b) - score(a))[0];
}

// ---------- 자가 테스트 ----------
function runSelfTests() {
  const results = [];
  const ok = (name, pass) => results.push({ name, pass: !!pass });
  const throws = (fn) => {
    try {
      fn();
    } catch (e) {
      return true;
    }
    return false;
  };
  const cards = makeCards();
  ok('카드 90장 (40·30·20)', cards.length === 90 && cards.filter((c) => c.tier === 1).length === 40 && cards.filter((c) => c.tier === 3).length === 20);
  ok('카드 id가 겹치지 않음', new Set(cards.map((c) => c.id)).size === 90);
  ok('후원자 10명', makePatrons().length === 10);
  const g = newGame(3, () => 0.3);
  ok('3인: 보석 5개씩 + 황금 5', g.bank.r === 5 && g.bank.y === 5 && newGame(2).bank.r === 4 && newGame(4).bank.k === 7);
  ok('시장 4장씩, 후원자 4명', g.market.every((r) => r.length === 4) && g.patrons.length === 4);
  ok('남의 차례엔 못 함', throws(() => takeGems(g, 1, ['r', 'b', 'g'])));
  ok('다른 색 3개 가져오기', takeGems(g, 0, ['r', 'b', 'g'])[0].type === 'take' && g.players[0].gems.r === 1 && g.bank.r === 4 && g.turn === 1);
  ok('같은 색 3개는 안 됨', throws(() => takeGems(g, 1, ['w', 'w', 'w'])));
  ok('2개만 다른 색은 안 됨 (색이 남아 있으면)', throws(() => takeGems(g, 1, ['w', 'k'])));
  g.bank.r = 3;
  ok('같은 색 2개는 4개 이상일 때만', throws(() => takeGems(g, 1, ['r', 'r'])) && !throws(() => takeGems(g, 1, ['w', 'w'])));
  const before = g.bank.y;
  reserve(g, 2, g.market[0][0]);
  ok('찜하면 황금 1개 + 시장 다시 채움', g.players[2].gems.y === 1 && g.bank.y === before - 1 && g.market[0].length === 4);
  // 사기: 할인 + 황금
  const p = { gems: { r: 0, b: 1, g: 0, w: 0, k: 0, y: 1 }, cards: ['c1-b-0'], reserved: [], patrons: [] };
  const card = { cost: { b: 2, g: 1 } };
  const pay = payment(p, card);
  ok('할인 → 보석 → 황금 순서로 냄', pay && pay.b === 1 && pay.y === 1 && pay.g === 0);
  ok('모자라면 못 삼', !payment({ ...p, gems: { ...p.gems, y: 0 } }, card));
  // 10개 제한
  const h = newGame(2, () => 0.5);
  h.players[0].gems = { r: 3, b: 3, g: 2, w: 1, k: 0, y: 0 };
  takeGems(h, 0, ['w', 'k', 'g']);
  ok('10개 넘으면 돌려놓기 단계', h.phase === 'discard' && h.turn === 0);
  ok('돌려놓는 개수가 맞아야 함', throws(() => discard(h, 0, ['r'])) && !throws(() => discard(h, 0, ['r', 'r'])) && h.phase === 'play' && h.turn === 1);
  // 후원자
  const v = newGame(2, () => 0.1);
  const pid = v.patrons[0];
  const req = patronOf(pid).need;
  v.players[0].cards = cards.filter((c) => c.tier === 1 && req[c.color]).reduce((acc, c) => (acc.filter((x) => cardOf(x).color === c.color).length < req[c.color] ? acc.concat(c.id) : acc), []);
  takeGems(v, 0, ['r', 'b', 'g']);
  ok('조건을 채우면 후원자가 찾아옴', v.players[0].patrons.includes(pid) && !v.patrons.includes(pid));
  // 끝: 15점 → 마지막 바퀴 → 모두 같은 횟수
  const e = newGame(3, () => 0.2);
  e.players[1].cards = cards.filter((c) => c.tier === 3).slice(0, 4).map((c) => c.id); // 3+4+4+5 = 16점
  takeGems(e, 0, ['r', 'b', 'g']);
  takeGems(e, 1, ['r', 'b', 'g']);
  ok('15점이면 마지막 바퀴', e.finalRound && e.phase === 'play' && e.turn === 2);
  takeGems(e, 2, ['w', 'k', 'r']);
  ok('마지막 사람까지 하고 끝, 1등은 점수 순', e.phase === 'over' && e.winner === 1 && e.ranking[0] === 1);
  const pv = publicView(e, 0);
  ok('화면용 상태에 덱 순서 없음', !pv.decks && pv.deckCounts.length === 3);
  const s = newGame(2, () => 0.4);
  reserve(s, 0, 'deck2');
  ok('덱에서 찜한 카드는 남에게 단계만 보임', publicView(s, 1).players[0].reserved[0].id === null && publicView(s, 0).players[0].reserved[0].id);
  // 봇끼리 끝까지
  let done = 0;
  for (let t = 0; t < 20; t++) {
    const b = newGame(2 + (t % 3));
    let guard = 0;
    while (b.phase !== 'over' && guard++ < 600) botStep(b, b.turn, ['easy', 'normal', 'hard'][t % 3]);
    if (b.phase === 'over' && pointsOf(b.players[b.winner]) >= GOAL) done++;
  }
  ok('봇끼리 20판 모두 끝까지 감', done === 20);
  const passed = results.filter((r) => r.pass).length;
  if (typeof console !== 'undefined' && console.table) console.table(results);
  return { passed, total: results.length, results };
}

return { COLORS, ALL, GEM_NAME, GOAL, HAND_MAX, RESERVE_MAX, makeCards, cardOf, makePatrons, patronOf, PATRON_NAME, PATRON_EMOJI, shuffle, sumGems, newGame, bonusOf, pointsOf, payment, canAfford, takeGems, reserve, buy, discard, allBuyable, publicView, botStep, runSelfTests };
})();

// ==================== SCRules (games/scale-thirteen/js/rules.js) ====================
const SCRules = (() => {
// 열셋 저울 — 규칙 엔진 (브라우저·서버 공용, 순수 함수)
// 각자 숫자 카드 0~6과 색깔 칩(빨강2·초록2·파랑2·레인보우1). 매 라운드 카드 1장 + 칩 1개를 몰래 동시에 냄
// → 칩 먼저 공개, 그다음 숫자 공개 → 정해진 순서로 숫자 바위를 칩 색 받침대에 올림.
// 바위를 놓아 받침대 합이 13 이상이면 원래 있던 바위 개수만큼 벌점, 원래 바위는 치우고 새 바위만 남음.
// 정한 라운드(7 또는 14) 동안 벌점을 가장 적게 받는 게 목표.

const LIMIT = 13;
const NUMBERS = [0, 1, 2, 3, 4, 5, 6];
const COLORS = ['R', 'G', 'B'];
const RAINBOW = 'W';
const CHIP_SET = { R: 2, G: 2, B: 2, W: 1 };
const COLOR_NAME = { R: '빨강', G: '초록', B: '파랑', W: '레인보우' };
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 7;
const SET_ROUNDS = 7; // 카드·칩 한 벌로 하는 라운드 수
const STARS = 4; // 1위 별 (공동 1위면 나누고 나머지 버림)
const OUT_FROM = 6; // 이 순위부터 탈락 (6·7위)
/** 난이도 → 인원 (나 포함) */
const PLAYERS_BY_LEVEL = { easy: 3, normal: 5, hard: 7 };

const freshChips = () => Object.assign({}, CHIP_SET);

/**
 * 새 게임. lead = 첫 선 플레이어 (웹게임 규칙: 사용자 자리, 기본 0)
 * rounds = 7 또는 14
 */
function newGame(n, o = {}) {
  if (!(n >= MIN_PLAYERS && n <= MAX_PLAYERS)) throw new Error(`${MIN_PLAYERS}~${MAX_PLAYERS}명만 할 수 있어요.`);
  const rounds = o.rounds === 14 ? 14 : 7;
  return {
    n,
    rounds,
    round: 1,
    lead: o.lead >= 0 && o.lead < n ? o.lead : 0,
    phase: 'submit', // submit(몰래 내기) | place(바위 놓기) | over
    players: Array.from({ length: n }, () => ({ cards: NUMBERS.slice(), chips: freshChips(), penalty: 0, lastPenaltyOrder: 0 })),
    subs: Array(n).fill(null), // 이번 라운드 낸 것 { card, chip } (공개 전까지 서버에만)
    stands: { R: [], G: [], B: [] }, // 받침대마다 바위(숫자) 목록
    queue: [], // 일반 배치 순서 (자리 번호)
    passStack: [], // 패스한 사람 (나중에 역순으로)
    passedRound: [], // 이번 라운드에 패스한 사람
    turn: -1, // 지금 바위를 놓을 사람
    stage: 'normal', // normal(일반 배치) | passback(패스 역순 배치)
    penaltySeq: 0, // 벌점이 날 때마다 1씩 (최근 벌점 비교용)
    lastPenalized: -1, // 이번 라운드 마지막 벌점 받은 사람
    history: [],
    ranking: null,
    ranks: null,
    stars: null,
    out: null,
  };
}

const sumOf = (a) => a.reduce((s, x) => s + x, 0);

/** 내 카드 1장 + 칩 1개 몰래 내기. 모두 내면 칩 공개 → 숫자 공개 → 배치 순서 */
function submit(g, seat, card, chip) {
  if (g.phase !== 'submit') throw new Error('지금은 카드를 낼 때가 아니에요.');
  if (!(seat >= 0 && seat < g.n)) throw new Error('자리가 없어요.');
  if (g.subs[seat]) throw new Error('이번 라운드에는 벌써 냈어요.');
  card = Number(card);
  const p = g.players[seat];
  if (!p.cards.includes(card)) throw new Error('그 숫자 카드는 없어요.');
  if (!(chip in CHIP_SET) || !(p.chips[chip] > 0)) throw new Error('그 색깔 칩은 없어요.');
  p.cards.splice(p.cards.indexOf(card), 1);
  p.chips[chip]--;
  g.subs[seat] = { card, chip };
  const evs = [{ type: 'submitted', seat, round: g.round }];
  if (g.subs.every(Boolean)) reveal(g, evs);
  return evs;
}

/** 선부터 자리 순서로 몇 번째인지 (선 = 0, 오른쪽으로, 끝나면 맨 앞으로) */
const seatFromLead = (g, s) => (s - g.lead + g.n) % g.n;

/** 배치 순서: ① 레인보우 ② 숫자 큰 사람 ③ 선부터 자리 순서 */
function placeOrder(g) {
  return Array.from({ length: g.n }, (_, i) => i).sort((a, b) => {
    const A = g.subs[a];
    const B = g.subs[b];
    return (B.chip === RAINBOW) - (A.chip === RAINBOW) || B.card - A.card || seatFromLead(g, a) - seatFromLead(g, b);
  });
}

function reveal(g, evs) {
  evs.push({ type: 'chips', round: g.round, chips: g.subs.map((x) => x.chip) });
  evs.push({ type: 'numbers', round: g.round, cards: g.subs.map((x) => x.card) });
  g.queue = placeOrder(g);
  g.passStack = [];
  g.passedRound = [];
  g.lastPenalized = -1;
  g.stage = 'normal';
  g.phase = 'place';
  g.turn = g.queue[0];
  evs.push({ type: 'order', round: g.round, order: g.queue.slice() });
}

/** 지금 놓을 사람이 패스할 수 있나 (일반 배치 단계에서 라운드에 1번) */
function canPass(g, seat) {
  return g.phase === 'place' && g.turn === seat && g.stage === 'normal' && !g.passedRound.includes(seat);
}

/** 바위 놓기. 레인보우면 color(R/G/B)를 꼭 골라야 함 */
function place(g, seat, color) {
  if (g.phase !== 'place') throw new Error('지금은 바위를 놓을 때가 아니에요.');
  if (seat !== g.turn) throw new Error('내 차례가 아니에요.');
  const sub = g.subs[seat];
  let c = sub.chip;
  if (c === RAINBOW) {
    if (!COLORS.includes(color)) throw new Error('레인보우는 받침대 색을 골라 주세요.');
    c = color;
  }
  const stand = g.stands[c];
  const before = stand.length;
  const sum = sumOf(stand) + sub.card;
  const ev = { type: 'place', seat, card: sub.card, chip: sub.chip, color: c, sum, burst: false, penalty: 0, cleared: [] };
  if (sum >= LIMIT) {
    // 벌점: 원래 있던 바위 개수만큼 (0 바위도 1개), 원래 바위는 치우고 새 바위만
    ev.burst = true;
    ev.penalty = before;
    ev.cleared = stand.slice();
    const p = g.players[seat];
    p.penalty += before;
    g.penaltySeq++;
    p.lastPenaltyOrder = g.penaltySeq;
    g.lastPenalized = seat;
    g.stands[c] = [sub.card];
  } else stand.push(sub.card);
  ev.after = g.stands[c].slice();
  const evs = [ev];
  advance(g, evs);
  return evs;
}

/** 패스: 이번엔 미루고, 일반 배치가 끝난 뒤 패스한 순서의 역순으로 놓음 */
function pass(g, seat) {
  if (!canPass(g, seat)) throw new Error(g.stage === 'passback' ? '이제는 패스할 수 없어요. 꼭 놓아야 해요.' : '지금은 패스할 수 없어요.');
  g.passedRound.push(seat);
  g.passStack.push(seat);
  const evs = [{ type: 'pass', seat }];
  advance(g, evs, true);
  return evs;
}

function advance(g, evs) {
  if (g.stage === 'normal') {
    g.queue.shift();
    if (g.queue.length) {
      g.turn = g.queue[0];
      return;
    }
    g.stage = 'passback';
  }
  if (g.passStack.length) {
    g.turn = g.passStack.pop(); // 가장 마지막에 패스한 사람부터
    evs.push({ type: 'passback', seat: g.turn });
    return;
  }
  endRound(g, evs);
}

function endRound(g, evs) {
  const rec = { round: g.round, subs: g.subs.slice(), lead: g.lead, lastPenalized: g.lastPenalized };
  g.history.push(rec);
  // 다음 선: 이번 라운드 마지막 벌점 받은 사람 (벌점이 없으면 그대로)
  if (g.lastPenalized >= 0) g.lead = g.lastPenalized;
  g.subs = Array(g.n).fill(null);
  g.turn = -1;
  g.queue = [];
  g.passStack = [];
  g.passedRound = [];
  evs.push({ type: 'roundEnd', round: g.round, lead: g.lead, penalties: g.players.map((p) => p.penalty) });
  if (g.round >= g.rounds) {
    finish(g, evs);
    return;
  }
  g.round++;
  if ((g.round - 1) % SET_ROUNDS === 0) {
    // 14라운드 게임: 7라운드 뒤 카드·칩을 다시 받음 (받침대·벌점·선은 그대로)
    g.players.forEach((p) => {
      p.cards = NUMBERS.slice();
      p.chips = freshChips();
    });
    evs.push({ type: 'refill', round: g.round });
  }
  g.phase = 'submit';
}

/** a가 b보다 위인가(-), 아래인가(+), 완전히 같은가(0) */
function compare(g, a, b) {
  const A = g.players[a];
  const B = g.players[b];
  return A.penalty - B.penalty || A.lastPenaltyOrder - B.lastPenaltyOrder;
}

function finish(g, evs) {
  g.phase = 'over';
  const seats = Array.from({ length: g.n }, (_, i) => i);
  g.ranking = seats.slice().sort((a, b) => compare(g, a, b) || a - b);
  // 순위: 나보다 확실히 위인 사람 수 + 1 (완전히 같으면 공동 순위)
  g.ranks = seats.map((s) => 1 + seats.filter((o) => compare(g, o, s) < 0).length);
  const firsts = seats.filter((s) => g.ranks[s] === 1);
  g.stars = seats.map((s) => (g.ranks[s] === 1 ? Math.floor(STARS / firsts.length) : 0));
  g.out = seats.map((s) => g.ranks[s] >= OUT_FROM);
  g.winners = firsts;
  evs.push({ type: 'over', ranking: g.ranking.slice(), ranks: g.ranks.slice(), stars: g.stars.slice(), out: g.out.slice() });
}

/** 지금 움직일 사람: 바위 놓기 단계면 차례인 사람, 내기 단계면 -1 (동시에 냄) */
function actorOf(g) {
  return g.phase === 'place' ? g.turn : -1;
}

/** 화면용 상태: 공개 전에는 남이 낸 카드·칩을 숨김 (남은 카드·칩은 쓰고 나면 공개되니 보여도 됨) */
function publicView(g, me) {
  const revealed = g.phase !== 'submit';
  return {
    n: g.n,
    round: g.round,
    rounds: g.rounds,
    lead: g.lead,
    phase: g.phase,
    stage: g.stage,
    turn: g.turn,
    stands: { R: g.stands.R.slice(), G: g.stands.G.slice(), B: g.stands.B.slice() },
    queue: g.queue.slice(),
    passStack: g.passStack.slice(),
    passedRound: g.passedRound.slice(),
    canPass: me >= 0 ? canPass(g, me) : false,
    players: g.players.map((p, i) => {
      const sub = g.subs[i];
      const hide = !revealed && sub && i !== me;
      return {
        // 공개 전에 낸 사람의 카드·칩은 남은 것에 다시 넣어 보여 줌 (무엇을 냈는지 새지 않게)
        cards: hide ? p.cards.concat([sub.card]).sort((a, b) => a - b) : p.cards.slice(),
        chips: hide ? Object.assign({}, p.chips, { [sub.chip]: p.chips[sub.chip] + 1 }) : Object.assign({}, p.chips),
        penalty: p.penalty,
        lastPenaltyOrder: p.lastPenaltyOrder,
        submitted: !!sub,
        sub: revealed || i === me ? sub : null,
      };
    }),
    history: g.history.slice(-3),
    ranking: g.ranking ? g.ranking.slice() : null,
    ranks: g.ranks ? g.ranks.slice() : null,
    stars: g.stars ? g.stars.slice() : null,
    out: g.out ? g.out.slice() : null,
    winners: g.winners ? g.winners.slice() : [],
  };
}

// ---------------- 봇 ----------------
// 쉬움: 아무 카드·칩 / 아무 데나 놓기, 패스 안 함
// 보통: 받침대 합을 보고 위험한 색에 큰 숫자를 피하고, 레인보우는 위험할 때 아낌. 놓으면 터질 때 뒤에 사람이 남았으면 패스
// 어려움: 놓기 차례에 "지금 놓기"와 "패스 뒤 놓기"를 남은 배치를 그대로 따라가 계산해 벌점이 적은 쪽, 내기는 덜 흔들림

/** 이 받침대에 n을 올리면 받을 벌점 (안 터지면 0) */
function riskOf(stand, n) {
  return sumOf(stand) + n >= LIMIT ? stand.length : 0;
}

/** 지금 그 받침대에 놓기 전 쌓일 것 어림 (같은 색을 낸 앞사람들 숫자) */
function aheadAdd(g, seat, color) {
  let add = 0;
  for (const s of g.queue) {
    if (s === seat) break;
    const sub = g.subs[s];
    if (sub && sub.chip === color) add += sub.card;
  }
  return add;
}

/** 레인보우 색 고르기: 놓아도 13 미만인 받침대 우선, 다 터지면 원래 바위가 가장 적은 받침대 */
function rainbowColor(g, card) {
  const safe = COLORS.filter((c) => sumOf(g.stands[c]) + card < LIMIT);
  if (safe.length) {
    // 가장 여유 있는 곳
    return safe.sort((a, b) => sumOf(g.stands[a]) - sumOf(g.stands[b]))[0];
  }
  return COLORS.slice().sort((a, b) => g.stands[a].length - g.stands[b].length)[0];
}

/** 내기 고르기 */
function botSubmitChoice(g, seat, diff = 'normal', rng = Math.random) {
  const p = g.players[seat];
  const chips = Object.keys(p.chips).filter((k) => p.chips[k] > 0);
  if (diff === 'easy') return { card: p.cards[Math.floor(rng() * p.cards.length)], chip: chips[Math.floor(rng() * chips.length)] };
  const hard = diff === 'hard';
  let best = null;
  for (const card of p.cards)
    for (const chip of chips) {
      let s;
      if (chip === RAINBOW) {
        // 레인보우: 가장 안전한 곳을 고를 수 있음 → 위험이 크고 남은 라운드가 적을수록 쓸 만함
        const worst = Math.min(...COLORS.map((c) => riskOf(g.stands[c], card)));
        const left = g.rounds - g.round + 1;
        s = worst * 3 + (left > 2 ? 1.5 : 0);
      } else {
        const st = g.stands[chip];
        const r = riskOf(st, card);
        s = r * 3 + (sumOf(st) + card >= LIMIT ? 1 : 0);
        // 큰 숫자는 안전할 때 버려 두면 나중이 편함, 작은 숫자는 아껴 둠
        if (!r) s -= card * 0.15;
      }
      s += rng() * (hard ? 0.3 : 0.8);
      if (!best || s < best.s) best = { card, chip, s };
    }
  return { card: best.card, chip: best.chip };
}

/** 놓기 고르기: { pass: true } 또는 { color } */
function botPlaceChoice(g, seat, diff = 'normal') {
  const sub = g.subs[seat];
  const hard = diff === 'hard';
  const color = sub.chip === RAINBOW ? rainbowColor(g, sub.card) : sub.chip;
  if (diff === 'easy' || !canPass(g, seat)) return { color };
  const pen = riskOf(g.stands[color], sub.card);
  const behind = g.queue.length - 1; // 내 뒤에 아직 놓을 사람
  if (!hard) return pen > 0 && behind > 0 ? { pass: true } : { color };
  // 어려움: 패스하면 남은 일반 배치가 끝난 뒤 내가 가장 먼저 놓음 → 그때 받침대를 계산해 비교
  if (behind <= 0) return { color };
  const st = { R: g.stands.R.slice(), G: g.stands.G.slice(), B: g.stands.B.slice() };
  for (const s2 of g.queue.slice(1)) {
    const o = g.subs[s2];
    const c2 = o.chip === RAINBOW ? rainbowColor({ stands: st }, o.card) : o.chip;
    if (sumOf(st[c2]) + o.card >= LIMIT) st[c2] = [o.card];
    else st[c2].push(o.card);
  }
  const later = sub.chip === RAINBOW ? riskOf(st[rainbowColor({ stands: st }, sub.card)], sub.card) : riskOf(st[sub.chip], sub.card);
  return later < pen ? { pass: true } : { color };
}

/** 봇(또는 자리 비운 사람 대신) 한 수 */
function botStep(g, seat, diff = 'normal', rng = Math.random) {
  if (g.phase === 'submit') {
    if (g.subs[seat]) return [];
    const c = botSubmitChoice(g, seat, diff, rng);
    return submit(g, seat, c.card, c.chip);
  }
  if (g.phase === 'place' && g.turn === seat) {
    const c = botPlaceChoice(g, seat, diff);
    return c.pass ? pass(g, seat) : place(g, seat, c.color);
  }
  return [];
}

// ---------------- 자가 테스트 ----------------
function runSelfTests(log = true) {
  const results = [];
  const ok = (name, v) => results.push({ name, pass: !!v });
  const throws = (fn) => {
    try {
      fn();
    } catch {
      return true;
    }
    return false;
  };
  ok('3~7명만', throws(() => newGame(2)) && throws(() => newGame(8)) && !throws(() => newGame(7)));
  const g = newGame(5);
  ok('카드 0~6, 칩 빨2·초2·파2·레1, 첫 선은 0번(나)', g.players.every((p) => p.cards.join() === '0,1,2,3,4,5,6' && p.chips.R === 2 && p.chips.G === 2 && p.chips.B === 2 && p.chips.W === 1) && g.lead === 0);
  ok('없는 칩은 못 냄', throws(() => submit(g, 0, 3, 'X')));
  submit(g, 0, 3, 'R');
  ok('한 라운드에 두 번 못 냄', throws(() => submit(g, 0, 4, 'G')));
  const v1 = publicView(g, 1);
  ok('공개 전 남이 낸 것은 안 보임', v1.players[0].sub === null && v1.players[0].cards.length === 7 && v1.players[0].chips.R === 2 && publicView(g, 0).players[0].sub.card === 3);

  // 배치 순서: 레인보우 → 숫자 큰 순 → 선부터 자리 순서
  const o = newGame(5, { lead: 3 });
  o.subs = [
    { card: 5, chip: 'R' },
    { card: 2, chip: 'W' },
    { card: 5, chip: 'G' },
    { card: 6, chip: 'B' },
    { card: 5, chip: 'B' },
  ];
  ok('배치 순서: 레인보우 → 큰 숫자 → 선(3)부터 오른쪽', placeOrder(o).join() === '1,3,4,0,2');
  o.subs[2] = { card: 4, chip: 'W' };
  ok('레인보우끼리는 숫자 큰 사람 먼저', placeOrder(o)[0] === 2 && placeOrder(o)[1] === 1);

  // 벌점: 합 13 이상이면 원래 바위 개수만큼, 새 바위만 남음
  const p = newGame(3);
  p.stands.R = [6, 0, 5];
  p.phase = 'place';
  p.subs = [{ card: 2, chip: 'R' }, { card: 1, chip: 'G' }, { card: 0, chip: 'B' }];
  p.queue = [0, 1, 2];
  p.turn = 0;
  const e1 = place(p, 0, null);
  ok('합 13 → 원래 바위 3개(0 포함)만큼 벌점, 새 바위만 남음', e1[0].burst && e1[0].penalty === 3 && p.players[0].penalty === 3 && p.stands.R.join() === '2' && p.players[0].lastPenaltyOrder === 1);
  ok('합 12 이하는 그대로 쌓임', (() => {
    const t = newGame(3);
    t.stands.G = [6, 5];
    t.phase = 'place';
    t.subs = [{ card: 1, chip: 'G' }, { card: 0, chip: 'R' }, { card: 0, chip: 'B' }];
    t.queue = [0, 1, 2];
    t.turn = 0;
    place(t, 0);
    return t.stands.G.join() === '6,5,1' && t.players[0].penalty === 0;
  })());

  // 레인보우는 놓을 때 색을 고름
  const r = newGame(3);
  r.phase = 'place';
  r.subs = [{ card: 4, chip: 'W' }, { card: 1, chip: 'G' }, { card: 0, chip: 'B' }];
  r.queue = [0, 1, 2];
  r.turn = 0;
  ok('레인보우는 색을 안 고르면 못 놓음', throws(() => place(r, 0)));
  place(r, 0, 'B');
  ok('레인보우: 고른 색 받침대에', r.stands.B.join() === '4');

  // 패스: 일반 배치 뒤 패스한 순서의 역순, 다시 패스 불가
  const q = newGame(4);
  for (let s = 0; s < 4; s++) submit(q, s, [6, 5, 4, 3][s], 'R');
  ok('모두 내면 공개 → 배치 단계, 큰 숫자부터', q.phase === 'place' && q.queue.join() === '0,1,2,3' && q.turn === 0);
  pass(q, 0);
  ok('패스는 한 번만', q.turn === 1);
  pass(q, 1);
  place(q, 2);
  place(q, 3);
  ok('일반 배치 뒤 마지막에 패스한 사람부터', q.stage === 'passback' && q.turn === 1);
  ok('역순 배치 때는 다시 패스 못 함', throws(() => pass(q, 1)));
  place(q, 1);
  ok('그다음 먼저 패스한 사람', q.turn === 0);
  place(q, 0);
  ok('라운드 끝: 마지막 벌점 받은 사람이 다음 선', q.phase === 'submit' && q.round === 2 && q.lead === q.history[0].lastPenalized && q.history[0].lastPenalized >= 0);

  // 벌점 없는 라운드는 선 유지
  const k = newGame(3, { lead: 1 });
  for (let s = 0; s < 3; s++) submit(k, s, 0, ['R', 'G', 'B'][s]);
  while (k.phase === 'place') place(k, k.turn);
  ok('벌점 없는 라운드는 선 그대로', k.lead === 1 && k.round === 2);

  // 14라운드: 7라운드 뒤 카드·칩을 다시 받음 (받침대·벌점은 그대로)
  const t = newGame(3, { rounds: 14 });
  let guard = 0;
  while (t.round <= 7 && t.phase !== 'over' && guard++ < 200) {
    if (t.phase === 'submit') for (let s = 0; s < 3; s++) botStep(t, s, 'normal');
    else botStep(t, t.turn, 'normal');
  }
  ok('14라운드: 8라운드에 카드·칩 다시 받음, 벌점은 그대로', t.round === 8 && t.players.every((x) => x.cards.length === 7 && x.chips.W === 1) && t.history.length === 7);
  const t7 = newGame(3, { rounds: 7 });
  guard = 0;
  while (t7.phase !== 'over' && guard++ < 300) {
    if (t7.phase === 'submit') for (let s = 0; s < 3; s++) botStep(t7, s, 'hard');
    else botStep(t7, t7.turn, 'hard');
  }
  ok('7라운드 게임은 7라운드 뒤 끝 (다시 안 받음)', t7.phase === 'over' && t7.history.length === 7 && t7.players.every((x) => x.cards.length === 0));

  // 순위·별·탈락
  const f = newGame(7);
  const pen = [0, 0, 2, 2, 3, 5, 5];
  const last = [0, 0, 3, 6, 4, 7, 7];
  f.players.forEach((x, i) => {
    x.penalty = pen[i];
    x.lastPenaltyOrder = last[i];
  });
  const fe = [];
  finish(f, fe);
  ok('벌점 같으면 더 최근에 받은 사람이 아래', f.ranks[2] === 3 && f.ranks[3] === 4);
  ok('완전히 같으면 공동 순위 (다른 기준 없음)', f.ranks[0] === 1 && f.ranks[1] === 1 && f.ranks[5] === 6 && f.ranks[6] === 6);
  ok('공동 1위 2명 → 별 4/2 = 2개씩', f.stars[0] === 2 && f.stars[1] === 2 && f.stars[2] === 0);
  ok('6·7위 탈락 (공동 6위 모두)', f.out[5] && f.out[6] && !f.out[4]);
  const f3 = newGame(3);
  f3.players.forEach((x) => (x.penalty = 0));
  finish(f3, []);
  ok('공동 1위 3명 → 별 1개씩 (나머지 버림)', f3.stars.every((s) => s === 1) && f3.out.every((x) => !x));

  // 봇끼리 끝까지
  let ended = 0;
  for (let i = 0; i < 20; i++) {
    const b = newGame([3, 5, 7][i % 3], { rounds: i % 2 ? 14 : 7 });
    let gd = 0;
    while (b.phase !== 'over' && gd++ < 2000) {
      if (b.phase === 'submit') for (let s = 0; s < b.n; s++) botStep(b, s, ['easy', 'normal', 'hard'][(s + i) % 3]);
      else botStep(b, b.turn, ['easy', 'normal', 'hard'][(b.turn + i) % 3]);
    }
    if (b.phase === 'over') ended++;
  }
  ok('봇끼리 20판 모두 끝남', ended === 20);

  const passed = results.filter((x) => x.pass).length;
  if (log) console.table(results);
  return { passed, total: results.length, results };
}

return { LIMIT, NUMBERS, COLORS, RAINBOW, CHIP_SET, COLOR_NAME, MIN_PLAYERS, MAX_PLAYERS, SET_ROUNDS, STARS, OUT_FROM, PLAYERS_BY_LEVEL, newGame, submit, placeOrder, canPass, place, pass, compare, actorOf, publicView, rainbowColor, botSubmitChoice, botPlaceChoice, botStep, runSelfTests };
})();

// ==================== PCRules (games/palace-cards/js/rules.js) ====================
const PCRules = (() => {
// 궁궐 카드 게임 — 규칙 엔진 (브라우저·서버·시뮬레이션 공용, DOM 없음)
// 손패 털기: 같은 단계 카드 몇 장을 내고, 다음 사람은 같은 장수로 더 높은 단계를 내거나 넘김.
// 카드는 단계 숫자 하나로 나타냄: 1 임금(가장 높음) ~ 12 나무꾼, 0 = 도깨비(섞으면 와일드, 혼자면 나무꾼보다 낮은 가장 낮은 단계)
// 덱 구성·직책 이름·반정 규칙은 이 게임을 위해 새로 짠 것

const JOKER = 0;
const RANKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
/** 가장 낮은 단계 숫자 */
const LOW = RANKS.length;
const RANK_NAME = { 0: '도깨비', 1: '임금', 2: '정승', 3: '판서', 4: '장군', 5: '선비', 6: '화원', 7: '상궁', 8: '숙수', 9: '포졸', 10: '문지기', 11: '뱃사공', 12: '나무꾼' };
const HANJA = { 1: '一', 2: '二', 3: '三', 4: '四', 5: '五', 6: '六', 7: '七', 8: '八', 9: '九', 10: '十', 11: '十一', 12: '十二' };
/** 단계별 장수 = 단계 숫자만큼 (1 임금 1장 … 12 나무꾼 12장) + 도깨비 2장 = 80장 */
const COUNTS = { 0: 2, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12 };
const DECK_SIZE = Object.values(COUNTS).reduce((a, b) => a + b, 0);
const MIN_PLAYERS = 4;
const MAX_PLAYERS = 6;
/** 판 수 (시뮬레이션으로 정함: 6명 보통 봇 한 판 ≈ 45수 → 4판이면 10분 안팎) */
const ROUNDS = 4;
/** 머슴 ↔ 영의정 카드 바꾸기 장수 (그다음 자리끼리는 1장) */
const SWAP_COUNT = 2;
const SWAP_COUNT2 = 1;

/** 자리 이름 (등수 순서) */
function titlesFor(n) {
  const mid = ['좌의정', '우의정', '참판', '백성'];
  const t = ['영의정'];
  for (let i = 1; i < n - 1; i++) t.push(i === n - 2 && n >= 5 ? '백성' : mid[i - 1]);
  t.push('머슴');
  return t;
}
/** 등수 → 점수 (1등 n점 … 꼴찌 0점, 2등부터는 한 칸씩) */
function pointsFor(n, place) {
  return place === 0 ? n : n - 1 - place;
}

// ---------- 높낮이 ----------
// 도깨비만 낸 묶음은 가장 낮은 단계(나무꾼 12)보다도 낮은 '13단계'로 침. 섞어 내면 와일드(나머지 단계).
const JOKER_ALONE = LOW + 1;
const lvl = (r) => (r === JOKER ? JOKER_ALONE : r);
/** 카드 힘 (클수록 셈). 도깨비 혼자 = 가장 약함 (revo는 예전 혁명용 자리, 지금은 늘 false) */
function power(r, revo) {
  const v = lvl(r);
  return revo ? v : LOW + 1 - v;
}
/** a가 b를 이기나 (단계 숫자, 0은 도깨비만 낸 묶음 = 가장 낮은 단계) */
function beats(a, b, revo) {
  const x = lvl(a);
  const y = lvl(b);
  return revo ? x > y : x < y;
}

/** 낸 카드 묶음의 단계 (도깨비 섞이면 나머지 단계, 도깨비만이면 0). 잘못된 묶음이면 -1 */
function setRank(cards) {
  if (!cards || !cards.length) return -1;
  const real = cards.filter((c) => c !== JOKER);
  if (!real.length) return JOKER;
  return real.every((c) => c === real[0]) ? real[0] : -1;
}

function makeRng(seed) {
  if (typeof seed === 'function') return seed;
  if (seed == null) return Math.random;
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeDeck() {
  const d = [];
  for (const r in COUNTS) for (let i = 0; i < COUNTS[r]; i++) d.push(Number(r));
  return d;
}

const sortHand = (h) => h.sort((a, b) => (a === JOKER ? -1 : b === JOKER ? 1 : a - b));

/** 손패에 cards가 다 들어 있나 (같은 숫자 여러 장 고려) */
function hasAll(hand, cards) {
  const left = hand.slice();
  for (const c of cards) {
    const i = left.indexOf(c);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}
function removeAll(hand, cards) {
  for (const c of cards) hand.splice(hand.indexOf(c), 1);
}

/**
 * 새 게임
 * @param {number} n 4~6명
 * @param {{seed?:number|Function, rounds?:number}} [o]
 */
function newGame(n, o = {}) {
  if (!(n >= MIN_PLAYERS && n <= MAX_PLAYERS)) throw new Error(`${MIN_PLAYERS}~${MAX_PLAYERS}명만 할 수 있어요.`);
  const g = {
    n,
    rounds: o.rounds || ROUNDS,
    round: 0,
    scores: Array(n).fill(0),
    order: null, // 지난 판 등수 순서 (자리 번호)
    places: Array(n).fill(-1), // 지난 판 등수 (자리별)
    phase: 'play',
    hands: [],
    turn: 0,
    top: null, // { seat, cards, rank }
    trick: [], // 이번 묶음에 나온 것들 (더미 그리기용)
    passed: Array(n).fill(false),
    out: [], // 이번 판 털어 낸 순서
    revo: false,
    seen: Array(LOW + 1).fill(0), // 이번 판 나온 카드 수 (공개 정보)
    swap: null, // 지금 돌려줄 차례인 바꾸기 { from, to, count, give, back }
    swaps: [], // 이번 판 바꾸기 전부 (영의정↔머슴 2장, 좌의정↔백성 1장)
    revolt: null, // 혁명 선언을 고르는 중 { seat }
    moves: 0,
    winners: [],
    ranking: [],
  };
  Object.defineProperty(g, 'rng', { value: makeRng(o.seed), enumerable: false, writable: true });
  const evs = [];
  startRound(g, evs);
  g.startEvents = evs;
  return g;
}

/**
 * 첫 판 자리 정하기: 모두 덱에서 카드를 한 장씩 뽑아 작은 숫자(높은 단계)부터 영의정 … 머슴.
 * 도깨비는 가장 낮은 단계(13)로 침. 같은 숫자끼리는 그 사람들만 다시 뽑음
 */
function drawSeats(g, rng, evs) {
  const n = g.n;
  const val = (c) => (c === JOKER ? LOW + 1 : c);
  const deck = makeDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const shown = Array(n).fill(null); // 자리별 마지막으로 뽑은 카드 (화면용)
  const key = Array.from({ length: n }, () => []); // 뽑은 값들 (다시 뽑은 것까지 차례로)
  let group = [Array.from({ length: n }, (_, i) => i)];
  let guard = 0;
  while (group.some((gp) => gp.length > 1) && guard++ < 20) {
    const next = [];
    for (const gp of group) {
      if (gp.length === 1) {
        next.push(gp);
        continue;
      }
      for (const s of gp) {
        if (!deck.length) deck.push(...makeDeck());
        const c = deck.pop();
        shown[s] = c;
        key[s].push(val(c));
      }
      // 같은 값끼리 다시 묶음
      const by = new Map();
      for (const s of gp) {
        const v = key[s][key[s].length - 1];
        if (!by.has(v)) by.set(v, []);
        by.get(v).push(s);
      }
      [...by.keys()].sort((a, b) => a - b).forEach((v) => next.push(by.get(v)));
    }
    group = next;
  }
  g.order = group.flat();
  g.order.forEach((s, place) => (g.places[s] = place));
  // draws: 자리별로 뽑은 카드 차례 (같은 숫자라 다시 뽑았으면 여러 장)
  evs.push({ type: 'draw', cards: shown, draws: key.map((ks) => ks.map((v) => (v === LOW + 1 ? JOKER : v))), order: g.order.slice() });
}

function startRound(g, evs) {
  const n = g.n;
  g.round++;
  const rng = g.rng || Math.random; // 저장했다 불러온 방(JSON)에는 rng가 없음
  const firstRound = !g.order;
  if (firstRound) drawSeats(g, rng, evs);
  const deck = makeDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  // 나눠 주기: 영의정부터 (남는 카드는 영의정 쪽이 받음)
  const first = g.order[0];
  g.hands = Array.from({ length: n }, () => []);
  deck.forEach((c, i) => g.hands[(first + i) % n].push(c));
  g.hands.forEach(sortHand);
  g.top = null;
  g.trick = [];
  g.passed = Array(n).fill(false);
  g.out = [];
  g.revo = false;
  g.seen = Array(LOW + 1).fill(0);
  g.swap = null;
  g.swaps = [];
  g.revolt = null;
  evs.push({ type: 'deal', round: g.round });
  if (!firstRound && g.hands[g.order[n - 1]].filter((c) => c === JOKER).length >= 2) {
    // 반정: 가장 낮은 자리(머슴)가 도깨비 2장을 다 받으면 모든 신분이 뒤집힘. 이번 판은 카드 바꾸기 없음
    const old = g.order[n - 1];
    g.order = g.order.slice().reverse();
    g.order.forEach((s, place) => (g.places[s] = place));
    g.phase = 'play';
    g.turn = g.order[0]; // 새 영의정(옛 머슴)이 먼저 냄
    evs.push({ type: 'banjeong', seat: old, order: g.order.slice() });
    evs.push({ type: 'lead', seat: g.turn });
  } else if (!firstRound && jokerHolder(g) >= 0) {
    // 머슴이 아닌 사람이 도깨비 2장: 혁명을 선언하면 이번 판 카드 바꾸기 없음 (선언은 고를 수 있음)
    g.revolt = { seat: jokerHolder(g) };
    g.phase = 'revolt';
    g.turn = g.revolt.seat;
    evs.push({ type: 'revoltAsk', seat: g.turn });
  } else if (!firstRound) {
    startTaxes(g, evs);
  } else {
    g.phase = 'play';
    g.turn = g.order[0]; // 영의정이 먼저 냄
    evs.push({ type: 'lead', seat: g.turn });
  }
}

/** 도깨비 2장을 다 가진 자리 (없으면 -1) */
function jokerHolder(g) {
  return g.hands.findIndex((h) => h.filter((c) => c === JOKER).length >= 2);
}

/** 카드 바치기: 머슴 → 영의정 2장, 백성(뒤에서 둘째) → 좌의정(둘째) 1장. 받은 쪽이 같은 장수를 골라 돌려줌 */
function startTaxes(g, evs) {
  const n = g.n;
  const pairs = [
    { from: g.order[n - 1], to: g.order[0], count: SWAP_COUNT },
    { from: g.order[n - 2], to: g.order[1], count: SWAP_COUNT2 },
  ];
  g.swaps = pairs.map((p) => {
    const give = bestCards(g.hands[p.from], p.count);
    removeAll(g.hands[p.from], give);
    g.hands[p.to].push(...give);
    sortHand(g.hands[p.to]);
    evs.push({ type: 'tribute', from: p.from, to: p.to, count: give.length });
    return { ...p, give, back: null };
  });
  g.swap = g.swaps[0];
  g.phase = 'swap';
  g.turn = g.swap.to;
}

/** 도깨비 2장을 가진 사람이 혁명을 선언하거나(yes) 그냥 하기(no) */
function declareRevolt(g, seat, yes) {
  if (g.phase !== 'revolt' || !g.revolt) throw new Error('지금은 혁명을 고를 때가 아니에요.');
  if (seat !== g.revolt.seat) throw new Error('도깨비 2장을 가진 사람만 고를 수 있어요.');
  const evs = [{ type: 'revolt', seat, yes: !!yes }];
  g.revolt = null;
  g.moves++;
  if (yes) {
    g.phase = 'play';
    g.turn = g.order[0]; // 바치기 없이 영의정이 먼저 냄
    evs.push({ type: 'lead', seat: g.turn });
  } else startTaxes(g, evs);
  return evs;
}

/** 손패에서 가장 좋은 k장 (와일드로 쓰는 도깨비 먼저, 그다음 높은 단계) */
function bestCards(hand, k) {
  const val = (r) => (r === JOKER ? 99 : power(r, false));
  return hand
    .slice()
    .sort((a, b) => val(b) - val(a))
    .slice(0, k);
}

/** 바치기를 받은 사람이 같은 장수를 돌려주기 (영의정 2장 → 머슴, 좌의정 1장 → 백성) */
function swapBack(g, seat, cards) {
  if (g.phase !== 'swap' || !g.swap) throw new Error('지금은 카드를 바꿀 때가 아니에요.');
  if (seat !== g.swap.to) throw new Error('카드를 받은 사람만 돌려줄 수 있어요.');
  const need = g.swap.count;
  if (!Array.isArray(cards) || cards.length !== need) throw new Error(`카드 ${need}장을 골라 주세요.`);
  cards = cards.map(Number);
  if (!hasAll(g.hands[seat], cards)) throw new Error('손에 없는 카드예요.');
  removeAll(g.hands[seat], cards);
  const slave = g.swap.from;
  g.hands[slave].push(...cards);
  sortHand(g.hands[slave]);
  // 저장된 방(JSON)을 불러오면 g.swap과 g.swaps[i]가 다른 객체가 되므로 목록 쪽에도 표시
  const cur = g.swaps.find((x) => !x.back && x.from === g.swap.from && x.to === g.swap.to);
  if (cur) cur.back = cards;
  g.swap.back = cards;
  g.moves++;
  const evs = [{ type: 'swapBack', from: seat, to: slave, count: cards.length }];
  const next = g.swaps.find((x) => !x.back);
  if (next) {
    g.swap = next;
    g.turn = next.to;
  } else {
    g.phase = 'play';
    g.turn = g.order[0]; // 영의정이 먼저 냄
    evs.push({ type: 'lead', seat: g.turn });
  }
  return evs;
}

/** 이 카드로 낼 수 있나? 안 되면 이유 문자열, 되면 '' */
function whyNot(g, seat, cards) {
  if (g.phase !== 'play') return '지금은 낼 수 없어요.';
  if (seat !== g.turn) return '내 차례가 아니에요.';
  if (!Array.isArray(cards) || !cards.length) return '카드를 골라 주세요.';
  if (!hasAll(g.hands[seat], cards)) return '손에 없는 카드예요.';
  const r = setRank(cards);
  if (r < 0) return '같은 단계 카드만 함께 낼 수 있어요.';
  if (g.top) {
    if (cards.length !== g.top.cards.length) return `${g.top.cards.length}장을 같이 내야 해요.`;
    if (!beats(r, g.top.rank, g.revo)) return '더 높은 단계(작은 숫자)를 내야 해요.';
  }
  return '';
}

/** 다음에 낼 사람 찾기: after 다음 자리부터, 손패가 있고 넘기지 않은 사람 */
function nextActive(g, after, skipPassed) {
  for (let k = 1; k <= g.n; k++) {
    const s = (after + k) % g.n;
    if (g.hands[s].length && !(skipPassed && g.passed[s])) return s;
  }
  return -1;
}

function clearTrick(g, lead, evs) {
  g.top = null;
  g.trick = [];
  g.passed = Array(g.n).fill(false);
  g.turn = lead;
  evs.push({ type: 'clear', lead });
}

/** 다음 차례로: 남은 사람이 모두 넘겼으면 묶음 끝 → 마지막에 낸 사람(털었으면 그다음 사람)이 새로 시작 */
function advance(g, from, evs) {
  const nx = nextActive(g, from, true);
  const last = g.top.seat;
  if (nx < 0 || nx === last) {
    clearTrick(g, g.hands[last].length ? last : nextActive(g, last, false), evs);
  } else g.turn = nx;
}

function play(g, seat, cards) {
  cards = (cards || []).map(Number);
  const why = whyNot(g, seat, cards);
  if (why) throw new Error(why);
  const evs = [];
  const rank = setRank(cards);
  removeAll(g.hands[seat], cards);
  cards.forEach((c) => g.seen[c]++);
  g.top = { seat, cards: cards.slice().sort((a, b) => b - a), rank };
  g.trick.push(g.top);
  if (g.trick.length > 12) g.trick.shift();
  g.moves++;
  evs.push({ type: 'play', seat, cards: g.top.cards, rank, left: g.hands[seat].length });
  if (!g.hands[seat].length) {
    g.out.push(seat);
    evs.push({ type: 'out', seat, place: g.out.length - 1 });
    const alive = g.hands.map((h, i) => i).filter((i) => g.hands[i].length);
    if (alive.length <= 1) {
      finishRound(g, alive[0], evs);
      return evs;
    }
  }
  advance(g, seat, evs);
  return evs;
}

function pass(g, seat) {
  if (g.phase !== 'play') throw new Error('지금은 넘길 수 없어요.');
  if (seat !== g.turn) throw new Error('내 차례가 아니에요.');
  if (!g.top) throw new Error('새로 시작할 때는 꼭 내야 해요.');
  g.passed[seat] = true;
  g.moves++;
  const evs = [{ type: 'pass', seat }];
  advance(g, seat, evs);
  return evs;
}

function finishRound(g, lastSeat, evs) {
  const n = g.n;
  const order = g.out.slice();
  if (lastSeat != null && !order.includes(lastSeat)) order.push(lastSeat);
  const pts = Array(n).fill(0);
  order.forEach((s, place) => {
    pts[s] = pointsFor(n, place);
    g.scores[s] += pts[s];
    g.places[s] = place;
  });
  g.order = order;
  g.top = null;
  g.trick = [];
  evs.push({ type: 'roundEnd', round: g.round, order, points: pts, scores: g.scores.slice() });
  if (g.round >= g.rounds) {
    g.phase = 'over';
    g.turn = -1;
    // 점수 → 같으면 마지막 판 등수
    g.ranking = g.scores.map((_, i) => i).sort((a, b) => g.scores[b] - g.scores[a] || g.places[a] - g.places[b]);
    g.winners = [g.ranking[0]];
    evs.push({ type: 'over', winners: g.winners, ranking: g.ranking });
    return;
  }
  startRound(g, evs);
}

/** 지금 둘 사람 (-1이면 없음) */
function actorOf(g) {
  return g.phase === 'play' || g.phase === 'swap' || g.phase === 'revolt' ? g.turn : -1;
}

/** 내 자리 기준으로 숨김 정보 걸러 내기 */
function publicView(g, me) {
  const v = {
    n: g.n,
    round: g.round,
    rounds: g.rounds,
    phase: g.phase,
    turn: g.turn,
    top: g.top,
    trick: g.trick,
    passed: g.passed.slice(),
    out: g.out.slice(),
    revo: g.revo,
    seen: g.seen.slice(),
    scores: g.scores.slice(),
    places: g.places.slice(),
    order: g.order ? g.order.slice() : null,
    counts: g.hands.map((h) => h.length),
    hand: me >= 0 && me < g.n ? g.hands[me].slice() : null,
    winners: g.winners.slice(),
    ranking: g.ranking.slice(),
    swap: null,
    revolt: g.revolt ? { seat: g.revolt.seat } : null,
  };
  if (g.swap) {
    const s = g.swap;
    const mine = me === s.from || me === s.to;
    v.swap = { from: s.from, to: s.to, count: s.count, done: !!s.back, give: mine ? s.give.slice() : null, back: mine && s.back ? s.back.slice() : null };
  }
  return v;
}

// ---------- 봇 ----------
function countRanks(hand) {
  const c = Array(LOW + 1).fill(0);
  hand.forEach((x) => c[x]++);
  return c;
}

/** 낼 수 있는 모든 묶음 (같은 단계 r, 장수 k, 도깨비 j장) */
function legalPlays(g, seat) {
  const hand = g.hands[seat];
  const c = countRanks(hand);
  const J = c[JOKER];
  const out = [];
  const add = (r, k, j) => out.push({ rank: r, cards: [...Array(k - j).fill(r), ...Array(j).fill(JOKER)], jokers: j, k });
  const want = g.top ? [g.top.cards.length] : null;
  for (const r of RANKS) {
    if (!c[r]) continue;
    if (g.top && !beats(r, g.top.rank, g.revo)) continue;
    const ks = want || Array.from({ length: c[r] + J }, (_, i) => i + 1);
    for (const k of ks) {
      const j = Math.max(0, k - c[r]);
      if (j <= J && k >= 1) add(r, k, j);
    }
  }
  if (J) for (const k of want || Array.from({ length: J }, (_, i) => i + 1)) if (k <= J && (!g.top || beats(JOKER, g.top.rank, g.revo))) add(JOKER, k, k);
  return out;
}

/** 아직 안 보인(남의 손에 있을 수 있는) 카드 수 */
function unseen(g, seat) {
  const own = countRanks(g.hands[seat]);
  return Object.keys(COUNTS).map((r) => COUNTS[r] - g.seen[r] - own[r]);
}
/** 남이 이 묶음을 이길 수 있을까 (나온 카드 기억) */
function canBeBeaten(g, seat, rank, k, revo) {
  const u = unseen(g, seat);
  for (const r of RANKS) if (beats(r, rank, revo) && u[r] + u[JOKER] >= k && u[r] > 0) return true;
  if (u[JOKER] >= k && beats(JOKER, rank, revo)) return true;
  return false;
}

/** 손패 묶음 계획: 단계별 묶음 (도깨비는 따로) */
function groups(hand) {
  const c = countRanks(hand);
  return RANKS.filter((r) => c[r]).map((r) => ({ rank: r, k: c[r] }));
}


function chooseEasy(g, seat, opts) {
  if (!opts.length) return null;
  // 가장 약한 단계, 도깨비 적게
  const best = opts.slice().sort((a, b) => power(a.rank, g.revo) - power(b.rank, g.revo) || a.jokers - b.jokers || b.k - a.k)[0];
  if (!g.top) {
    // 새로 시작: 가장 약한 단계를 가진 만큼 다 (도깨비 없이)
    const c = countRanks(g.hands[seat]);
    if (best.rank !== JOKER) return { cards: Array(c[best.rank]).fill(best.rank) };
  }
  return best;
}

function chooseNormal(g, seat, opts, hard) {
  const hand = g.hands[seat];
  const c = countRanks(hand);
  const revo = g.revo;
  if (!opts.length) return null;
  const gs = groups(hand);
  const size = hand.length;
  // 손을 한 번에 털 수 있으면 그것부터
  const finisher = opts.find((o) => o.k === size);
  if (finisher) return finisher;

  if (!g.top) {
    // 새로 시작
    const pool = gs;
    if (hard && pool.length === 2) {
      // 두 묶음 남음: 아무도 못 이길 묶음을 먼저 내고 마지막을 털기
      const boss = pool.find((x) => !canBeBeaten(g, seat, x.rank, x.k, revo));
      if (boss) return { cards: Array(boss.k).fill(boss.rank) };
    }
    if (!pool.length) return opts[0]; // 도깨비만 남음
    // 어려움: 여러 장 묶음은 따라 내기 어려우니 약한 것 중 장수 많은 묶음을 조금 더 먼저
    const lead = (x) => power(x.rank, revo) - (hard ? x.k * 0.8 : 0);
    const weak = pool.slice().sort((a, b) => lead(a) - lead(b) || b.k - a.k)[0];
    return { cards: Array(weak.k).fill(weak.rank) };
  }

  // 따라 내기: 묶음을 깨지 않는(정확히 같은 장수) 것 먼저, 도깨비 아끼기
  const K = g.top.cards.length;
  const score = (o) => {
    let s = power(o.rank, revo) * 2;
    if (o.jokers) s += 12 * o.jokers;
    if (o.rank !== JOKER && c[o.rank] > K) s += 5; // 묶음 깨기
    return s;
  };
  const ranked = opts.slice().sort((a, b) => score(a) - score(b));
  const pick = ranked[0];
  const late = size <= K + 3;
  const strong = power(pick.rank, revo) >= LOW - 2 || pick.jokers > 0;
  if (hard) {
    // 이 묶음이 아무도 못 이기는 것이고 남은 손을 이끌 수 있으면 잡기
    const boss = !canBeBeaten(g, seat, pick.rank, K, revo);
    if (boss && (size - K <= 3 || !strong)) return pick;
    // 남이 곧 털 것 같으면(5장 이하) 막기
    const danger = g.hands.some((h, i) => i !== seat && h.length && h.length <= 5);
    if (pick.jokers && !late && !danger && size > 4) return null;
    if (power(pick.rank, revo) >= LOW && size > 10 && !danger) return null;
    return pick;
  }
  if (pick.jokers && !late && size > 5) return null;
  if (power(pick.rank, revo) >= LOW && size > 10) return null;
  return pick;
}


/** 돌려줄 카드: 가장 약한 것 (묶음 덜 깨지게 외톨이부터) */
function chooseSwapBack(hand, k = SWAP_COUNT) {
  const c = countRanks(hand);
  return hand
    .slice()
    .sort((a, b) => (c[a] === 1 ? 0 : 1) - (c[b] === 1 ? 0 : 1) || power(a, false) - power(b, false))
    .slice(0, k);
}

/** 봇(또는 자리 비운 사람 대신) 한 수 */
function botStep(g, seat, diff = 'normal') {
  if (g.phase === 'revolt') {
    // 바치는 쪽(아래 절반)이면 혁명, 받는 쪽이면 그냥 하기. 쉬움은 늘 선언
    const place = g.places[seat];
    return declareRevolt(g, seat, diff === 'easy' || place >= g.n / 2);
  }
  if (g.phase === 'swap') {
    const k = g.swap.count;
    return swapBack(g, seat, diff === 'easy' ? g.hands[seat].slice(-k) : chooseSwapBack(g.hands[seat], k));
  }
  if (g.phase !== 'play' || g.turn !== seat) return [];
  const opts = legalPlays(g, seat);
  const pick = diff === 'easy' ? chooseEasy(g, seat, opts) : chooseNormal(g, seat, opts, diff === 'hard');
  if (!pick) {
    if (!g.top) return play(g, seat, opts[0].cards); // 새로 시작은 꼭 냄
    return pass(g, seat);
  }
  return play(g, seat, pick.cards);
}

// ---------- 자가 테스트 ----------
function runSelfTests(log = true) {
  const results = [];
  const ok = (name, pass) => results.push({ name, pass: !!pass });
  const throws = (fn) => {
    try {
      fn();
    } catch {
      return true;
    }
    return false;
  };
  ok('덱 80장 (단계마다 숫자만큼 + 도깨비 2)', DECK_SIZE === 80 && makeDeck().length === 80 && RANKS.every((r) => COUNTS[r] === r));
  ok('높은 단계일수록 장수가 적음', RANKS.every((r, i) => i === 0 || COUNTS[r] >= COUNTS[RANKS[i - 1]]));
  ok('4~6명만', throws(() => newGame(3)) && throws(() => newGame(7)) && !throws(() => newGame(6)));
  ok('묶음 단계: 도깨비 섞기', setRank([3, 0, 3]) === 3 && setRank([0, 0]) === 0 && setRank([3, 4]) === -1);
  ok('높낮이: 평소엔 작은 숫자가 셈', beats(2, 5, false) && !beats(5, 2, false));
  ok('도깨비만 낸 묶음은 가장 낮은 단계', !beats(0, 12, false) && beats(12, 0, false) && beats(11, 12, false) && beats(1, 0, false));

  const g = newGame(4, { seed: 7 });
  ok('모두 합쳐 80장, 20장씩', g.hands.flat().length === 80 && g.hands.every((h) => h.length === 20));
  {
    const ev = g.startEvents.find((e) => e.type === 'draw');
    const v = (c) => (c === JOKER ? LOW + 1 : c);
    ok('첫 판: 카드 뽑기로 자리 정함, 영의정이 먼저', ev && g.order.length === 4 && new Set(g.order).size === 4 && g.turn === g.order[0] && g.phase === 'play' && g.order.every((s, i) => i === 0 || v(ev.cards[g.order[i - 1]]) <= v(ev.cards[s])));
  }
  // 직접 손패를 정해 흐름 시험
  g.hands = [[3, 3, 7, 9], [2, 2, 8], [10, 10, 10, 10, 6], [1, 0, 5]];
  g.turn = 0;
  g.phase = 'play';
  ok('다른 단계 섞으면 안 됨', whyNot(g, 0, [3, 7]) !== '');
  play(g, 0, [3, 3]);
  ok('다음 사람은 같은 장수만', whyNot(g, 1, [2]) !== '' && whyNot(g, 1, [2, 2]) === '');
  ok('더 낮은 단계는 못 냄', whyNot(g, 2, [10, 10]) !== '');
  play(g, 1, [2, 2]);
  pass(g, 2);
  ok('도깨비 섞어 2장', whyNot(g, 3, [1, 0]) === '');
  play(g, 3, [1, 0]);
  pass(g, 0);
  pass(g, 1);
  ok('모두 넘기면 마지막 낸 사람이 새로 시작', g.top === null && g.turn === 3);
  ok('새로 시작할 땐 넘길 수 없음', throws(() => pass(g, 3)));
  play(g, 3, [5]);
  ok('3번 털어 냄 → 1등', g.out[0] === 3);
  ok('털어 낸 다음 사람이 이어 냄', g.turn === 0);
  g.turn = 2;
  g.top = null;
  play(g, 2, [10, 10, 10, 10]);
  ok('4장을 내도 높낮이는 그대로 (혁명 없음)', !g.revo);
  // 반정: 머슴이 도깨비 2장을 받으면 신분이 뒤집히고 카드 바꾸기 없음
  {
    let found = null;
    for (let sd = 1; sd < 400 && !found; sd++) {
      const t = newGame(4, { seed: sd, rounds: 3 });
      t.order = [0, 1, 2, 3];
      t.phase = 'over';
      const ev = [];
      t.rng = makeRng(sd * 7);
      startRound(t, ev);
      if (ev.some((e) => e.type === 'banjeong')) found = { t, ev };
    }
    ok('반정: 머슴이 도깨비 2장이면 신분 뒤집힘·바꾸기 없음', found && found.t.order.join() === '3,2,1,0' && found.t.phase === 'play' && !found.t.swap && found.t.turn === 3 && found.t.hands[3].filter((c) => c === JOKER).length === 2);
  }

  // 판 끝 + 카드 바꾸기
  // 다음 판에 반정이 안 나는 시드를 골라 시험 (반정은 따로 시험함)
  let h = null;
  for (let sd = 3; sd < 200; sd++) {
    h = newGame(4, { seed: sd, rounds: 2 });
    h.hands = [[4], [5, 5], [6], [7]];
    h.turn = 0;
    h.phase = 'play';
    play(h, 0, [4]);
    pass(h, 1);
    pass(h, 2);
    pass(h, 3);
    play(h, 1, [5, 5]);
    pass(h, 2);
    pass(h, 3);
    play(h, 2, [6]);
    if (h.phase === 'swap' || h.phase === 'revolt') break;
  }
  ok('판 끝: 점수 4·2·1·0', h.round === 2 && h.scores.join() === '4,2,1,0');
  if (h.phase === 'revolt') declareRevolt(h, h.revolt.seat, false); // 도깨비 2장이 누구에게 갔든 이 시험은 바치기로
  ok('다음 판: 머슴 → 영의정 2장, 뒤에서 둘째 → 둘째 1장', h.phase === 'swap' && h.swaps.length === 2 && h.swaps[0].from === 3 && h.swaps[0].to === 0 && h.swaps[0].give.length === 2 && h.swaps[1].from === 2 && h.swaps[1].to === 1 && h.swaps[1].give.length === 1 && h.turn === 0);
  ok('바친 뒤 장수', h.hands[0].length === 22 && h.hands[3].length === 18 && h.hands[1].length === 21 && h.hands[2].length === 19);
  const best = bestCards([10, 0, 4, 1, 4], 2);
  ok('가장 좋은 카드 = 도깨비, 임금', best.join() === '0,1');
  ok('받은 사람이 아니면 돌려줄 수 없음', throws(() => swapBack(h, 1, h.hands[1].slice(0, 2))));
  ok('영의정은 2장을 돌려줘야 함', throws(() => swapBack(h, 0, h.hands[0].slice(-1))));
  swapBack(h, 0, h.hands[0].slice(-2));
  ok('영의정 다음엔 둘째 자리가 1장 돌려줄 차례', h.phase === 'swap' && h.turn === 1 && h.swap.count === 1);
  const v1 = publicView(h, 1);
  const v3 = publicView(h, 3);
  ok('남의 손패와 바꾼 카드는 안 보임', v3.hand.length === h.hands[3].length && !('hands' in v3) && v3.swap.give === null && v1.swap.give.length === 1);
  swapBack(h, 1, h.hands[1].slice(-1));
  ok('다 돌려주면 영의정이 먼저', h.phase === 'play' && h.turn === 0 && h.hands.every((x) => x.length === 20));

  // 혁명: 머슴이 아닌 사람이 도깨비 2장 → 선언하면 바치기 없음
  {
    let found = null;
    for (let sd = 1; sd < 600 && !found; sd++) {
      const t = newGame(4, { seed: sd, rounds: 3 });
      t.order = [0, 1, 2, 3];
      t.places = [0, 1, 2, 3];
      const ev = [];
      t.rng = makeRng(sd * 11);
      startRound(t, ev);
      if (t.phase === 'revolt') found = t;
    }
    ok('혁명 고르기: 도깨비 2장 가진 사람 차례', found && found.hands[found.revolt.seat].filter((c) => c === JOKER).length === 2 && found.revolt.seat !== 3 && actorOf(found) === found.revolt.seat);
    if (found) {
      const seat = found.revolt.seat;
      ok('다른 사람은 혁명을 고를 수 없음', throws(() => declareRevolt(found, (seat + 1) % 4, true)));
      declareRevolt(found, seat, true);
      ok('혁명 선언: 바치기 없이 영의정이 먼저, 신분 그대로', found.phase === 'play' && !found.swaps.length && found.turn === 0 && found.order.join() === '0,1,2,3' && found.hands.every((x) => x.length === 20));
    }
  }

  // 봇끼리 끝까지
  let ended = 0;
  for (let t = 0; t < 20; t++) {
    const b = newGame(4 + (t % 3), { seed: 100 + t });
    let guard = 0;
    while (b.phase !== 'over' && guard++ < 3000) botStep(b, actorOf(b), ['easy', 'normal', 'hard'][t % 3]);
    if (b.phase === 'over') ended++;
  }
  ok('봇끼리 20판 모두 끝남', ended === 20);

  const passed = results.filter((r) => r.pass).length;
  if (log) console.table(results);
  return { passed, total: results.length, results };
}

return { JOKER, RANKS, LOW, RANK_NAME, HANJA, COUNTS, DECK_SIZE, MIN_PLAYERS, MAX_PLAYERS, ROUNDS, SWAP_COUNT, SWAP_COUNT2, titlesFor, pointsFor, power, beats, setRank, makeDeck, newGame, declareRevolt, bestCards, swapBack, whyNot, play, pass, actorOf, publicView, legalPlays, chooseSwapBack, botStep, runSelfTests };
})();

// ==================== HQQuestions (games/history-quiz/js/questions.js) ====================
const HQQuestions = (() => {
// 역사왕중왕전-중학교 문제 은행: 조선 태조 ~ 철종 (고종 즉위 1863년 이전)
// 중학교 역사 교과서 수준. answer는 choices의 번호(0~3), 판마다 서버가 보기 순서를 섞음.
// era: 'early' = 태조~명종, 'late' = 선조~철종

const QUESTIONS = [
  // ---------- 태조 ----------
  { id: 1, king: '태조', era: 'early', level: 1, q: '1392년 조선을 세우고 첫 번째 왕이 된 사람은?', choices: ['이성계', '정도전', '이방원', '최영'], answer: 0, explain: '이성계(태조)가 고려를 무너뜨리고 1392년 조선을 세웠어요.' },
  { id: 2, king: '태조', era: 'early', level: 1, q: '태조가 새 도읍으로 정한 곳은?', choices: ['한양', '개경', '평양', '경주'], answer: 0, explain: '태조는 1394년 한양으로 도읍을 옮겼어요.' },
  { id: 3, king: '태조', era: 'early', level: 2, q: '태조를 도와 조선의 기틀을 마련하고 『조선경국전』을 지은 사람은?', choices: ['정도전', '정몽주', '김종서', '신숙주'], answer: 0, explain: '정도전은 『조선경국전』을 지어 나라 다스림의 기본 방향을 제시했어요.' },
  { id: 4, king: '태조', era: 'early', level: 2, q: '이성계가 요동 정벌에 나섰다가 군대를 돌려 권력을 잡은 사건은?', choices: ['위화도 회군', '계유정난', '중종반정', '인조반정'], answer: 0, explain: '1388년 위화도 회군으로 이성계가 정권을 잡았어요.' },

  // ---------- 정종 ----------
  { id: 5, king: '정종', era: 'early', level: 3, q: '태조의 뒤를 이었다가 2년 만에 동생 이방원에게 왕위를 물려준 왕은?', choices: ['정종', '태종', '문종', '예종'], answer: 0, explain: '정종은 왕자의 난 뒤 즉위했고, 동생 이방원(태종)에게 왕위를 넘겼어요.' },

  // ---------- 태종 ----------
  { id: 6, king: '태종', era: 'early', level: 2, q: '6조가 의정부를 거치지 않고 왕에게 직접 보고하게 한 6조 직계제를 처음 실시한 왕은?', choices: ['태종', '세종', '성종', '영조'], answer: 0, explain: '태종은 6조 직계제로 왕권을 강화했어요.' },
  { id: 7, king: '태종', era: 'early', level: 1, q: '16세 이상 남자에게 신분증인 호패를 차게 한 호패법을 처음 실시한 왕은?', choices: ['태종', '세조', '숙종', '정조'], answer: 0, explain: '태종은 호패법을 실시해 인구를 파악하고 세금·군역을 매겼어요.' },
  { id: 8, king: '태종', era: 'early', level: 2, q: '다음 중 태종이 한 일이 아닌 것은?', choices: ['훈민정음 창제', '6조 직계제 실시', '신문고 설치', '호패법 실시'], answer: 0, explain: '훈민정음은 세종 때 만들어졌어요. 나머지는 태종이 한 일이에요.' },
  { id: 9, king: '태종', era: 'early', level: 2, q: '억울한 일을 당한 백성이 북을 쳐서 알리게 한 제도는?', choices: ['신문고', '상소', '격쟁', '향약'], answer: 0, explain: '태종은 대궐 밖에 신문고를 설치했어요.' },

  // ---------- 세종 ----------
  { id: 10, king: '세종', era: 'early', level: 1, q: '백성을 위해 훈민정음을 만든 왕은?', choices: ['세종', '태종', '세조', '성종'], answer: 0, explain: '세종은 1443년 훈민정음을 만들고 1446년 반포했어요.' },
  { id: 11, king: '세종', era: 'early', level: 1, q: '세종이 학문 연구를 위해 궁궐 안에 두고 학자들을 키운 기관은?', choices: ['집현전', '규장각', '홍문관', '성균관'], answer: 0, explain: '집현전 학자들은 학문을 연구하고 훈민정음 창제 등에 참여했어요.' },
  { id: 12, king: '세종', era: 'early', level: 1, q: '세종 때 장영실 등이 만든 비의 양을 재는 기구는?', choices: ['측우기', '자격루', '앙부일구', '혼천의'], answer: 0, explain: '측우기로 전국의 강우량을 재어 농사에 활용했어요.' },
  { id: 13, king: '세종', era: 'early', level: 2, q: '세종 때 최윤덕과 김종서가 여진을 몰아내고 설치해 오늘날 국경선의 바탕이 된 것은?', choices: ['4군 6진', '3포 개항', '9성', '6조'], answer: 0, explain: '4군 6진 개척으로 압록강·두만강 국경선이 만들어졌어요.' },
  { id: 14, king: '세종', era: 'early', level: 2, q: '우리 땅에 맞는 농사법을 정리해 세종 때 펴낸 책은?', choices: ['농사직설', '동의보감', '경국대전', '목민심서'], answer: 0, explain: '『농사직설』은 우리 농민의 경험을 바탕으로 한 농서예요.' },
  { id: 15, king: '세종', era: 'early', level: 3, q: '한양을 기준으로 해와 달의 움직임을 계산해 세종 때 만든 역법서는?', choices: ['칠정산', '대동여지도', '향약집성방', '삼강행실도'], answer: 0, explain: '『칠정산』은 우리 실정에 맞게 만든 역법서예요.' },
  { id: 16, king: '세종', era: 'early', level: 2, q: '저절로 시각을 알려 주는 물시계로, 세종 때 장영실이 만든 것은?', choices: ['자격루', '측우기', '거중기', '혼일강리역대국도지도'], answer: 0, explain: '자격루는 정해진 시각에 종·북·징이 저절로 울리는 물시계예요.' },
  { id: 17, king: '세종', era: 'early', level: 3, q: '다음 중 세종 때의 일이 아닌 것은?', choices: ['규장각 설치', '4군 6진 개척', '『농사직설』 편찬', '측우기 제작'], answer: 0, explain: '규장각은 정조 때 설치되었어요.' },

  // ---------- 문종 ----------
  { id: 18, king: '문종', era: 'early', level: 3, q: '세종의 뒤를 이었으나 몸이 약해 2년여 만에 세상을 떠나고 어린 아들에게 왕위를 남긴 왕은?', choices: ['문종', '예종', '인종', '경종'], answer: 0, explain: '문종이 일찍 죽자 열두 살의 단종이 왕위에 올랐어요.' },

  // ---------- 단종 ----------
  { id: 19, king: '단종', era: 'early', level: 2, q: '어린 단종 때 수양대군이 김종서 등을 없애고 권력을 잡은 사건은?', choices: ['계유정난', '중종반정', '기묘사화', '이괄의 난'], answer: 0, explain: '1453년 계유정난으로 수양대군이 실권을 잡고 뒤에 왕(세조)이 되었어요.' },
  { id: 20, king: '단종', era: 'early', level: 2, q: '숙부 수양대군에게 왕위를 빼앗기고 영월로 유배된 왕은?', choices: ['단종', '연산군', '광해군', '문종'], answer: 0, explain: '단종은 왕위를 빼앗긴 뒤 강원도 영월로 유배되었어요.' },

  // ---------- 세조 ----------
  { id: 21, king: '세조', era: 'early', level: 2, q: '왕권을 강화하려고 집현전을 없애고 6조 직계제를 다시 실시한 왕은?', choices: ['세조', '태종', '성종', '연산군'], answer: 0, explain: '세조는 단종 복위 운동 이후 집현전을 없애고 왕권을 강화했어요.' },
  { id: 22, king: '세조', era: 'early', level: 3, q: '관리에게 현직에 있는 동안만 수조권을 준 직전법을 실시한 왕은?', choices: ['세조', '세종', '태조', '성종'], answer: 0, explain: '세조는 과전이 부족해지자 현직 관리에게만 땅을 주는 직전법을 실시했어요.' },
  { id: 23, king: '세조', era: 'early', level: 2, q: '조선의 기본 법전인 『경국대전』을 편찬하기 시작한 왕은?', choices: ['세조', '태조', '영조', '정조'], answer: 0, explain: '『경국대전』은 세조 때 편찬을 시작해 성종 때 완성되었어요.' },
  { id: 24, king: '세조', era: 'early', level: 3, q: '세조 때 함경도에서 일어난 반란은?', choices: ['이시애의 난', '이괄의 난', '홍경래의 난', '임꺽정의 난'], answer: 0, explain: '1467년 함경도에서 이시애의 난이 일어났어요.' },

  // ---------- 예종 ----------
  { id: 25, king: '예종', era: 'early', level: 3, q: '세조의 뒤를 이었으나 1년여 만에 세상을 떠나 성종에게 왕위가 넘어가게 된 왕은?', choices: ['예종', '문종', '인종', '정종'], answer: 0, explain: '예종이 일찍 죽자 조카인 성종이 왕위에 올랐어요.' },

  // ---------- 성종 ----------
  { id: 26, king: '성종', era: 'early', level: 1, q: '『경국대전』을 완성해 반포한 왕은?', choices: ['성종', '세조', '세종', '숙종'], answer: 0, explain: '성종 때 『경국대전』이 완성·반포되어 통치 체제가 갖추어졌어요.' },
  { id: 27, king: '성종', era: 'early', level: 2, q: '성종이 설치해 왕의 자문과 경연을 맡게 한 기관은?', choices: ['홍문관', '집현전', '비변사', '장용영'], answer: 0, explain: '홍문관은 사헌부·사간원과 함께 3사로 불렸어요.' },
  { id: 28, king: '성종', era: 'early', level: 3, q: '김종직 등 사림을 중앙 정치에 등용하기 시작한 왕은?', choices: ['성종', '연산군', '중종', '명종'], answer: 0, explain: '성종은 훈구 세력을 견제하려고 사림을 등용했어요.' },
  { id: 29, king: '성종', era: 'early', level: 3, q: '다음 중 성종 때 편찬된 책이 아닌 것은?', choices: ['『농사직설』', '『국조오례의』', '『동국통감』', '『악학궤범』'], answer: 0, explain: '『농사직설』은 세종 때 책이에요.' },

  // ---------- 연산군 ----------
  { id: 30, king: '연산군', era: 'early', level: 2, q: '두 차례 사화를 일으키고 폭정을 하다가 반정으로 쫓겨난 왕은?', choices: ['연산군', '광해군', '단종', '명종'], answer: 0, explain: '연산군은 무오사화·갑자사화를 일으켰고 중종반정으로 쫓겨났어요.' },
  { id: 31, king: '연산군', era: 'early', level: 3, q: '김종직이 쓴 「조의제문」이 문제가 되어 연산군 때 일어난 사화는?', choices: ['무오사화', '갑자사화', '기묘사화', '을사사화'], answer: 0, explain: '1498년 무오사화로 많은 사림이 화를 입었어요.' },
  { id: 32, king: '연산군', era: 'early', level: 3, q: '연산군의 어머니 폐비 윤씨 사건이 원인이 되어 일어난 사화는?', choices: ['갑자사화', '무오사화', '기묘사화', '을사사화'], answer: 0, explain: '1504년 갑자사화는 폐비 윤씨 사건과 관련되어 일어났어요.' },

  // ---------- 중종 ----------
  { id: 33, king: '중종', era: 'early', level: 2, q: '연산군을 몰아내고 신하들이 새 왕을 세운 사건은?', choices: ['중종반정', '인조반정', '계유정난', '위화도 회군'], answer: 0, explain: '1506년 중종반정으로 중종이 왕위에 올랐어요.' },
  { id: 34, king: '중종', era: 'early', level: 2, q: '중종 때 현량과 실시, 소격서 폐지 등 개혁을 추진한 사림은?', choices: ['조광조', '김종직', '이황', '송시열'], answer: 0, explain: '조광조의 급격한 개혁은 훈구 세력의 반발을 샀어요.' },
  { id: 35, king: '중종', era: 'early', level: 2, q: '조광조 등 사림이 화를 입은 중종 때의 사화는?', choices: ['기묘사화', '무오사화', '갑자사화', '을사사화'], answer: 0, explain: '1519년 기묘사화로 조광조 등이 쫓겨나거나 죽임을 당했어요.' },
  { id: 36, king: '중종', era: 'early', level: 3, q: '중종 때 주세붕이 세운 우리나라 최초의 서원은?', choices: ['백운동 서원', '도산 서원', '향교', '성균관'], answer: 0, explain: '백운동 서원은 뒤에 명종에게 이름을 받아 소수 서원이 되었어요.' },
  { id: 37, king: '중종', era: 'early', level: 3, q: '중종 때 3포에 살던 일본인들이 일으킨 난은?', choices: ['삼포왜란', '을묘왜변', '임진왜란', '정유재란'], answer: 0, explain: '1510년 삼포왜란 이후 일본과의 교류가 크게 줄었어요.' },

  // ---------- 인종 ----------
  { id: 38, king: '인종', era: 'early', level: 3, q: '중종의 뒤를 이었으나 1년도 안 되어 세상을 떠나 명종이 즉위하게 된 왕은?', choices: ['인종', '예종', '문종', '경종'], answer: 0, explain: '인종이 일찍 죽고 어린 명종이 왕위에 올랐어요.' },

  // ---------- 명종 ----------
  { id: 39, king: '명종', era: 'early', level: 3, q: '명종이 즉위한 해에 외척 사이의 다툼으로 일어난 사화는?', choices: ['을사사화', '기묘사화', '갑자사화', '무오사화'], answer: 0, explain: '1545년 을사사화는 외척 사이의 권력 다툼에서 비롯되었어요.' },
  { id: 40, king: '명종', era: 'early', level: 3, q: '명종 때 을묘왜변을 계기로 상설 기구가 된, 국방 문제를 의논하던 기구는?', choices: ['비변사', '의정부', '홍문관', '훈련도감'], answer: 0, explain: '비변사는 을묘왜변 뒤 상설 기구가 되었고, 임진왜란 뒤 권한이 더 커졌어요.' },
  { id: 41, king: '명종', era: 'early', level: 2, q: '명종 때 황해도 일대에서 활동한 도적으로, 백성의 어려운 처지를 보여 주는 인물은?', choices: ['임꺽정', '홍경래', '홍길동', '장길산'], answer: 0, explain: '임꺽정은 명종 때 황해도 지역에서 활동했어요.' },

  // ---------- 선조 ----------
  { id: 42, king: '선조', era: 'late', level: 1, q: '1592년 일본이 조선을 침략해 일어난 전쟁은?', choices: ['임진왜란', '병자호란', '정묘호란', '삼포왜란'], answer: 0, explain: '임진왜란은 선조 때인 1592년에 일어났어요.' },
  { id: 43, king: '선조', era: 'late', level: 1, q: '임진왜란 때 한산도 대첩에서 학익진으로 일본 수군을 크게 무찌른 장수는?', choices: ['이순신', '권율', '김시민', '곽재우'], answer: 0, explain: '이순신은 한산도 대첩 등에서 승리해 바다를 지켰어요.' },
  { id: 44, king: '선조', era: 'late', level: 2, q: '임진왜란 때 권율이 큰 승리를 거둔 싸움은?', choices: ['행주 대첩', '진주 대첩', '명량 해전', '살수 대첩'], answer: 0, explain: '권율은 1593년 행주산성에서 일본군을 크게 물리쳤어요.' },
  { id: 45, king: '선조', era: 'late', level: 2, q: '임진왜란 중 포수·사수·살수의 삼수병으로 새로 만든 군대는?', choices: ['훈련도감', '장용영', '별무반', '어영청'], answer: 0, explain: '훈련도감은 임진왜란 중인 1593년 선조 때 설치되었어요.' },
  { id: 46, king: '선조', era: 'late', level: 2, q: '선조 때 사림이 둘로 나뉘어 생긴 붕당은?', choices: ['동인과 서인', '남인과 북인', '노론과 소론', '훈구와 사림'], answer: 0, explain: '선조 때 이조 전랑 자리를 두고 사림이 동인과 서인으로 나뉘었어요.' },
  { id: 47, king: '선조', era: 'late', level: 2, q: '임진왜란 때 각지에서 스스로 일어나 싸운 곽재우·고경명 같은 사람들을 무엇이라 하나?', choices: ['의병', '승군', '별기군', '광군'], answer: 0, explain: '의병은 익숙한 지형을 이용해 일본군을 괴롭혔어요.' },
  { id: 48, king: '선조', era: 'late', level: 3, q: '정유재란 때 이순신이 13척의 배로 일본 수군을 물리친 싸움은?', choices: ['명량 해전', '한산도 대첩', '옥포 해전', '노량 해전'], answer: 0, explain: '1597년 명량 해전에서 적은 배로 크게 이겼어요.' },

  // ---------- 광해군 ----------
  { id: 49, king: '광해군', era: 'late', level: 2, q: '명과 후금 사이에서 실리를 따지는 중립 외교를 펼친 왕은?', choices: ['광해군', '인조', '효종', '선조'], answer: 0, explain: '광해군은 명과 후금 사이에서 중립 외교를 펼쳤어요.' },
  { id: 50, king: '광해군', era: 'late', level: 2, q: '특산물 대신 쌀 등으로 세금을 내게 한 대동법을 경기도에서 처음 실시한 왕은?', choices: ['광해군', '숙종', '영조', '선조'], answer: 0, explain: '대동법은 1608년 광해군 때 경기도에서 처음 실시되었어요.' },
  { id: 51, king: '광해군', era: 'late', level: 2, q: '광해군 때 허준이 완성한 의학책은?', choices: ['동의보감', '향약집성방', '의방유취', '마과회통'], answer: 0, explain: '허준의 『동의보감』은 광해군 때 완성·간행되었어요.' },
  { id: 52, king: '광해군', era: 'late', level: 2, q: '광해군을 몰아내고 서인이 새 왕을 세운 사건은?', choices: ['인조반정', '중종반정', '계유정난', '갑술환국'], answer: 0, explain: '1623년 인조반정으로 인조가 왕위에 올랐어요.' },

  // ---------- 인조 ----------
  { id: 53, king: '인조', era: 'late', level: 1, q: '1636년 청이 쳐들어와 인조가 남한산성으로 피란한 전쟁은?', choices: ['병자호란', '정묘호란', '임진왜란', '정유재란'], answer: 0, explain: '병자호란 때 인조는 남한산성에서 버티다가 삼전도에서 항복했어요.' },
  { id: 54, king: '인조', era: 'late', level: 2, q: '인조 때인 1627년 후금이 쳐들어온 전쟁은?', choices: ['정묘호란', '병자호란', '임진왜란', '삼포왜란'], answer: 0, explain: '정묘호란 뒤 조선은 후금과 형제 관계를 맺었어요.' },
  { id: 55, king: '인조', era: 'late', level: 2, q: '인조반정의 공신 대우에 불만을 품고 일으켜 한때 한양을 점령한 반란은?', choices: ['이괄의 난', '이시애의 난', '홍경래의 난', '이인좌의 난'], answer: 0, explain: '1624년 이괄의 난으로 인조가 공주로 피란했어요.' },
  { id: 56, king: '인조', era: 'late', level: 3, q: '풍년이든 흉년이든 토지 1결당 쌀 4~6두로 전세를 고정한 법은?', choices: ['영정법', '균역법', '대동법', '공법'], answer: 0, explain: '영정법은 인조 때인 1635년에 실시되었어요.' },
  { id: 57, king: '인조', era: 'late', level: 2, q: '병자호란 때 인조가 청에 항복한 곳은?', choices: ['삼전도', '강화도', '행주산성', '위화도'], answer: 0, explain: '인조는 1637년 삼전도에서 청 태종에게 항복했어요.' },

  // ---------- 효종 ----------
  { id: 58, king: '효종', era: 'late', level: 2, q: '청에 볼모로 갔다 돌아와 청을 치자는 북벌을 추진한 왕은?', choices: ['효종', '인조', '현종', '숙종'], answer: 0, explain: '효종은 군대를 키우며 북벌을 준비했어요.' },
  { id: 59, king: '효종', era: 'late', level: 3, q: '효종 때 청의 요청으로 조총 부대를 보내 러시아군과 싸운 일은?', choices: ['나선 정벌', '쓰시마 정벌', '4군 6진 개척', '요동 정벌'], answer: 0, explain: '나선 정벌에서 조선 조총 부대가 활약했어요.' },

  // ---------- 현종 ----------
  { id: 60, king: '현종', era: 'late', level: 3, q: '현종 때 왕실의 상복을 입는 기간을 두고 서인과 남인이 다툰 일은?', choices: ['예송', '환국', '사화', '탕평'], answer: 0, explain: '두 차례 예송은 효종과 효종비의 장례 때 일어났어요.' },

  // ---------- 숙종 ----------
  { id: 61, king: '숙종', era: 'late', level: 2, q: '집권 붕당을 한꺼번에 바꾸는 환국이 여러 번 일어난 왕은?', choices: ['숙종', '현종', '영조', '정조'], answer: 0, explain: '숙종 때 경신환국·기사환국·갑술환국이 일어났어요.' },
  { id: 62, king: '숙종', era: 'late', level: 2, q: '숙종 때 전국적으로 쓰이게 된 화폐는?', choices: ['상평통보', '건원중보', '해동통보', '당백전'], answer: 0, explain: '상평통보는 숙종 때 널리 쓰이기 시작했어요.' },
  { id: 63, king: '숙종', era: 'late', level: 3, q: '숙종 때 청과의 경계를 정하려고 백두산에 세운 비석은?', choices: ['백두산정계비', '척화비', '탕평비', '순수비'], answer: 0, explain: '1712년 백두산정계비를 세웠어요.' },
  { id: 64, king: '숙종', era: 'late', level: 3, q: '숙종 때 일본에 건너가 울릉도와 독도가 조선 땅임을 확인받고 온 사람은?', choices: ['안용복', '이종무', '박위', '김정호'], answer: 0, explain: '안용복은 울릉도와 독도가 조선 땅임을 주장했어요.' },

  // ---------- 경종 ----------
  { id: 65, king: '경종', era: 'late', level: 3, q: '숙종과 영조 사이에 4년 남짓 왕위에 있었던 왕은?', choices: ['경종', '현종', '효종', '헌종'], answer: 0, explain: '숙종 다음 경종, 그다음 동생 영조가 왕위에 올랐어요.' },

  // ---------- 영조 ----------
  { id: 66, king: '영조', era: 'late', level: 1, q: '붕당의 다툼을 줄이려고 탕평책을 펴고 성균관 앞에 탕평비를 세운 왕은?', choices: ['영조', '정조', '숙종', '세종'], answer: 0, explain: '영조는 탕평책으로 붕당 정치의 폐단을 줄이려 했어요.' },
  { id: 67, king: '영조', era: 'late', level: 2, q: '농민이 내던 군포를 2필에서 1필로 줄인 법은?', choices: ['균역법', '대동법', '영정법', '호패법'], answer: 0, explain: '영조는 1750년 균역법을 실시해 군역 부담을 줄였어요.' },
  { id: 68, king: '영조', era: 'late', level: 3, q: '영조 때 한양의 홍수를 막으려고 크게 정비한 하천은?', choices: ['청계천', '한강', '대동강', '낙동강'], answer: 0, explain: '영조는 청계천 준설 사업을 벌였어요.' },
  { id: 69, king: '영조', era: 'late', level: 3, q: '다음 중 영조가 한 일이 아닌 것은?', choices: ['수원 화성 건설', '균역법 실시', '탕평비 건립', '신문고 부활'], answer: 0, explain: '수원 화성은 정조 때 지었어요.' },

  // ---------- 정조 ----------
  { id: 70, king: '정조', era: 'late', level: 1, q: '왕실 도서관이자 학문 연구 기관인 규장각을 세운 왕은?', choices: ['정조', '세종', '영조', '성종'], answer: 0, explain: '정조는 규장각에서 능력 있는 인재를 키웠어요.' },
  { id: 71, king: '정조', era: 'late', level: 1, q: '정조가 정약용의 거중기 등을 이용해 쌓은 성은?', choices: ['수원 화성', '남한산성', '행주산성', '한양 도성'], answer: 0, explain: '수원 화성은 정조의 개혁 의지를 보여 주는 성이에요.' },
  { id: 72, king: '정조', era: 'late', level: 2, q: '정조가 왕권을 뒷받침하려고 만든 국왕 친위 부대는?', choices: ['장용영', '훈련도감', '별기군', '어영청'], answer: 0, explain: '장용영은 정조가 설치한 친위 부대예요.' },
  { id: 73, king: '정조', era: 'late', level: 3, q: '정조 때 육의전을 뺀 시전 상인의 특권(금난전권)을 없앤 조치는?', choices: ['신해통공', '균역법', '대동법', '공노비 해방'], answer: 0, explain: '1791년 신해통공으로 일반 상인의 자유로운 장사가 넓어졌어요.' },
  { id: 74, king: '정조', era: 'late', level: 2, q: '정조가 젊은 관리를 다시 교육한 제도는?', choices: ['초계문신제', '과거제', '현량과', '음서제'], answer: 0, explain: '초계문신제로 규장각에서 젊은 관리를 다시 가르쳤어요.' },

  // ---------- 순조 ----------
  { id: 75, king: '순조', era: 'late', level: 2, q: '순조 때부터 왕의 외척 몇몇 가문이 권력을 독차지한 정치는?', choices: ['세도 정치', '붕당 정치', '탕평 정치', '수렴청정'], answer: 0, explain: '순조 때 안동 김씨를 중심으로 세도 정치가 시작되었어요.' },
  { id: 76, king: '순조', era: 'late', level: 2, q: '1811년 평안도 차별에 맞서 일어난 봉기는?', choices: ['홍경래의 난', '임술 농민 봉기', '이시애의 난', '이괄의 난'], answer: 0, explain: '홍경래의 난은 순조 때 평안도에서 일어났어요.' },
  { id: 77, king: '순조', era: 'late', level: 3, q: '순조 즉위 초인 1801년 천주교 신자들을 크게 탄압한 사건은?', choices: ['신유박해', '기해박해', '병인박해', '을사사화'], answer: 0, explain: '신유박해 때 정약용 형제 등이 화를 입었어요.' },
  { id: 78, king: '순조', era: 'late', level: 3, q: '순조 때인 1801년 관청에 속한 노비 6만여 명을 풀어 준 일은?', choices: ['공노비 해방', '노비안검법', '신해통공', '균역법'], answer: 0, explain: '1801년 중앙 관청의 공노비를 해방했어요.' },

  // ---------- 헌종 ----------
  { id: 79, king: '헌종', era: 'late', level: 3, q: '순조의 손자로 여덟 살에 즉위해 세도 정치가 이어진 왕은?', choices: ['헌종', '철종', '경종', '단종'], answer: 0, explain: '헌종 때도 외척의 세도 정치가 계속되었어요.' },
  { id: 80, king: '헌종', era: 'late', level: 3, q: '헌종 때인 1839년 일어난 천주교 박해는?', choices: ['기해박해', '신유박해', '병인박해', '신해박해'], answer: 0, explain: '기해박해 때 프랑스 선교사들도 처형되었어요.' },

  // ---------- 철종 ----------
  { id: 81, king: '철종', era: 'late', level: 2, q: '1862년 진주에서 시작되어 전국으로 번진 농민 봉기는?', choices: ['임술 농민 봉기', '홍경래의 난', '동학 농민 운동', '이시애의 난'], answer: 0, explain: '임술 농민 봉기는 철종 때 삼정의 문란에 맞서 일어났어요.' },
  { id: 82, king: '철종', era: 'late', level: 3, q: '임술 농민 봉기 뒤 철종 때 삼정의 문란을 바로잡으려고 설치한 임시 기구는?', choices: ['삼정이정청', '비변사', '규장각', '홍문관'], answer: 0, explain: '삼정이정청을 설치했지만 큰 효과를 보지 못했어요.' },
  { id: 83, king: '철종', era: 'late', level: 2, q: '철종 때인 1860년 최제우가 창시한 종교는?', choices: ['동학', '천주교', '대종교', '원불교'], answer: 0, explain: '동학은 "사람이 곧 하늘"이라는 평등 사상을 내세웠어요.' },
  { id: 84, king: '철종', era: 'late', level: 2, q: '전정·군정·환곡, 세 가지 세금 제도가 어지러워진 것을 무엇이라 하나?', choices: ['삼정의 문란', '세도 정치', '환국', '사화'], answer: 0, explain: '삼정의 문란은 19세기 농민 봉기의 큰 원인이었어요.' },

  // ---------- 순서·종합 ----------
  { id: 85, king: '종합', era: 'early', level: 3, q: '다음 사화를 일어난 순서대로 바르게 놓은 것은?', choices: ['무오 → 갑자 → 기묘 → 을사', '갑자 → 무오 → 을사 → 기묘', '무오 → 기묘 → 갑자 → 을사', '기묘 → 무오 → 갑자 → 을사'], answer: 0, explain: '무오(1498) → 갑자(1504) → 기묘(1519) → 을사(1545) 사화 순이에요.' },
  { id: 86, king: '종합', era: 'late', level: 2, q: '다음 전쟁을 일어난 순서대로 바르게 놓은 것은?', choices: ['임진왜란 → 정묘호란 → 병자호란', '정묘호란 → 임진왜란 → 병자호란', '병자호란 → 정묘호란 → 임진왜란', '임진왜란 → 병자호란 → 정묘호란'], answer: 0, explain: '임진왜란(1592) → 정묘호란(1627) → 병자호란(1636) 순이에요.' },
  { id: 87, king: '종합', era: 'early', level: 2, q: '조선 전기의 다음 왕을 왕위에 오른 순서대로 바르게 놓은 것은?', choices: ['태조 → 태종 → 세종 → 세조', '태조 → 세종 → 태종 → 세조', '태종 → 태조 → 세종 → 세조', '태조 → 태종 → 세조 → 세종'], answer: 0, explain: '태조 → (정종) → 태종 → 세종 → (문종·단종) → 세조 순이에요.' },
  { id: 88, king: '종합', era: 'late', level: 2, q: '조선 후기의 다음 왕을 왕위에 오른 순서대로 바르게 놓은 것은?', choices: ['숙종 → 영조 → 정조 → 순조', '영조 → 숙종 → 정조 → 순조', '숙종 → 정조 → 영조 → 순조', '정조 → 영조 → 숙종 → 순조'], answer: 0, explain: '숙종 → (경종) → 영조 → 정조 → 순조 순이에요.' },
  { id: 89, king: '종합', era: 'late', level: 3, q: '다음 일을 일어난 순서대로 바르게 놓은 것은?', choices: ['예송 → 환국 → 탕평비 건립', '환국 → 예송 → 탕평비 건립', '탕평비 건립 → 예송 → 환국', '예송 → 탕평비 건립 → 환국'], answer: 0, explain: '현종 때 예송 → 숙종 때 환국 → 영조 때 탕평비 순이에요.' },
  { id: 90, king: '종합', era: 'late', level: 2, q: '다음 봉기를 일어난 순서대로 바르게 놓은 것은?', choices: ['홍경래의 난 → 임술 농민 봉기', '임술 농민 봉기 → 홍경래의 난', '이괄의 난 → 이시애의 난', '임술 농민 봉기 → 이괄의 난'], answer: 0, explain: '홍경래의 난(1811, 순조) → 임술 농민 봉기(1862, 철종) 순이에요.' },
];

const KINGS = ['태조', '정종', '태종', '세종', '문종', '단종', '세조', '예종', '성종', '연산군', '중종', '인종', '명종', '선조', '광해군', '인조', '효종', '현종', '숙종', '경종', '영조', '정조', '순조', '헌종', '철종'];

return { QUESTIONS, KINGS };
})();

// ==================== HQRules (games/history-quiz/js/rules.js) ====================
const HQRules = (() => {
// 역사왕중왕전-중학교 — 규칙 엔진 (브라우저·서버 공용, 화면 없음)
// 시간은 모두 서버 시각(ms)으로 받음: 클라이언트 시계는 믿지 않음.
// 진행: read(문제 읽기 3초, 못 누름) → answer(20초) → reveal(정답·해설) → rank(점수·순위) → 다음 문제 … → over
const { QUESTIONS, KINGS } = HQQuestions;
const READ_MS = 3000;
const ANSWER_MS = 20000;
const SOLO_ANSWER_MS = 30000;
const REVEAL_MS = 5000;
const RANK_MS = 4000;
/** 속도 판정 여유: 보기가 열린 뒤 이 시간 안에 도착한 답은 속도 보너스 만점 (폴링 지연 1~2초 흡수) */
const GRACE_MS = 1500;
/** 마감 뒤에도 이만큼은 받아 줌 (늦게 화면이 열린 사람 보호, 보너스는 0) */
const LATE_MS = 1500;
const BASE = 500;
const SPEED = 500;
const STREAK_FROM = 3;
const STREAK_BONUS = 100;
const COUNTS = [5, 10, 15];
const ERAS = ['all', 'early', 'late'];
const ERA_NAMES = { all: '전체', early: '조선 전기 (태조~명종)', late: '조선 후기 (선조~철종)' };

const BY_ID = {};
QUESTIONS.forEach((q) => (BY_ID[q.id] = q));

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
function shuffle(a, r) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

/** 문제 고르기: 왕이 겹치지 않게 고루 (같은 왕은 되도록 한 번) */
function pickQuestions(count, era, r) {
  const pool = QUESTIONS.filter((q) => era === 'all' || q.era === era);
  const groups = {};
  shuffle(pool.slice(), r).forEach((q) => (groups[q.king] = groups[q.king] || []).push(q));
  const kings = shuffle(Object.keys(groups), r);
  const out = [];
  while (out.length < count && kings.some((k) => groups[k].length)) {
    for (const k of kings) {
      if (out.length >= count) break;
      if (groups[k].length) out.push(groups[k].pop());
    }
  }
  return shuffle(out, r);
}

/**
 * @param {{n:number, count?:number, era?:string, seed?:number, solo?:boolean, bots?:(string|null)[], now:number}} o
 * bots[seat] = 'easy'|'normal'|'hard' 이면 봇, 아니면 사람
 */
function newGame(o) {
  const r = rng(o.seed || Date.now());
  const count = COUNTS.indexOf(o.count) >= 0 ? o.count : 10;
  const era = ERAS.indexOf(o.era) >= 0 ? o.era : 'all';
  const qs = pickQuestions(count, era, r).map((q) => ({ id: q.id, order: shuffle([0, 1, 2, 3], r) }));
  const n = o.n;
  return {
    n,
    count: qs.length,
    era,
    solo: !!o.solo,
    bots: (o.bots || []).slice(0, n).concat(new Array(Math.max(0, n - (o.bots || []).length)).fill(null)),
    seed: Math.floor(r() * 1e9),
    qs,
    i: 0,
    phase: 'read',
    t0: o.now,
    openAt: 0,
    answers: [], // answers[문제][자리] = { c: 보기(화면 순서), ms: 걸린 시간 } | null
    plan: [], // 이번 문제 봇 계획 [{ at, c }]
    gained: new Array(n).fill(0), // 이번 문제에서 얻은 점수
    scores: new Array(n).fill(0),
    correct: new Array(n).fill(0),
    streak: new Array(n).fill(0),
    msSum: new Array(n).fill(0),
    msCount: new Array(n).fill(0),
    prevRank: [],
  };
}

const limitOf = (g) => (g.solo ? SOLO_ANSWER_MS : ANSWER_MS);
const questionOf = (g, k = g.i) => BY_ID[g.qs[k].id];
/** 화면에 보이는 보기 순서 */
function choicesOf(g, k = g.i) {
  const q = questionOf(g, k);
  return g.qs[k].order.map((j) => q.choices[j]);
}
/** 화면 순서로 본 정답 번호 */
function correctOf(g, k = g.i) {
  return g.qs[k].order.indexOf(questionOf(g, k).answer);
}

/** 속도 보너스 포함 점수 (연속 보너스 제외) */
function pointsFor(ms, limit = ANSWER_MS) {
  const t = Math.max(0, ms - GRACE_MS);
  const ratio = Math.max(0, Math.min(1, 1 - t / (limit - GRACE_MS)));
  return BASE + Math.round(SPEED * ratio);
}

const BOT = {
  easy: { acc: 0.5, t: [7000, 16000] },
  normal: { acc: 0.68, t: [4500, 12000] },
  hard: { acc: 0.86, t: [2200, 8000] },
};

function planBots(g) {
  const r = rng(g.seed + g.i * 7919);
  const q = questionOf(g);
  const ok = correctOf(g);
  g.plan = g.bots.map((d) => {
    if (!d) return null;
    const b = BOT[d] || BOT.normal;
    const acc = Math.max(0.2, b.acc - (q.level - 1) * 0.08);
    const right = r() < acc;
    let c = ok;
    if (!right) {
      const wrong = [0, 1, 2, 3].filter((x) => x !== ok);
      c = wrong[Math.floor(r() * 3)];
    }
    const at = Math.round(b.t[0] + (b.t[1] - b.t[0]) * (r() * 0.6 + r() * 0.4));
    return { at: Math.min(at, limitOf(g) - 500), c };
  });
}

/** 다음에 상태가 바뀌는 시각 (이 시각이 지나면 tick 필요) */
function nextAt(g) {
  if (g.phase === 'read') return g.t0 + READ_MS;
  if (g.phase === 'answer') {
    let t = g.openAt + limitOf(g) + LATE_MS;
    const ans = g.answers[g.i] || [];
    g.plan.forEach((p, s) => p && !ans[s] && (t = Math.min(t, g.openAt + p.at)));
    return t;
  }
  if (g.phase === 'reveal') return g.solo ? Infinity : g.t0 + REVEAL_MS;
  if (g.phase === 'rank') return g.t0 + RANK_MS;
  return Infinity;
}

/** 시간이 흐른 만큼 진행. 바뀌었으면 true */
function tick(g, now) {
  let changed = false;
  for (let guard = 0; guard < 20; guard++) {
    if (g.phase === 'read' && now >= g.t0 + READ_MS) {
      g.phase = 'answer';
      g.openAt = g.t0 + READ_MS;
      g.answers[g.i] = new Array(g.n).fill(null);
      planBots(g);
    } else if (g.phase === 'answer') {
      const ans = g.answers[g.i];
      let moved = false;
      g.plan.forEach((p, s) => {
        if (p && !ans[s] && now >= g.openAt + p.at) {
          ans[s] = { c: p.c, ms: p.at };
          moved = true;
        }
      });
      const end = g.openAt + limitOf(g) + LATE_MS;
      if (ans.every((a) => a) || now >= end) {
        close(g, Math.min(now, end));
      } else if (!moved) break;
    } else if (g.phase === 'reveal' && !g.solo && now >= g.t0 + REVEAL_MS) {
      g.phase = 'rank';
      g.t0 += REVEAL_MS;
    } else if (g.phase === 'rank' && now >= g.t0 + RANK_MS) {
      next(g, g.t0 + RANK_MS);
    } else break;
    changed = true;
  }
  return changed;
}

function close(g, at) {
  const ans = g.answers[g.i];
  const ok = correctOf(g);
  g.prevRank = ranking(g);
  for (let s = 0; s < g.n; s++) {
    const a = ans[s];
    let pts = 0;
    if (a) {
      g.msSum[s] += a.ms;
      g.msCount[s]++;
    }
    if (a && a.c === ok) {
      g.streak[s]++;
      g.correct[s]++;
      pts = pointsFor(a.ms, limitOf(g)) + (g.streak[s] >= STREAK_FROM ? STREAK_BONUS : 0);
    } else g.streak[s] = 0;
    g.gained[s] = pts;
    g.scores[s] += pts;
  }
  g.phase = 'reveal';
  g.t0 = at;
}

function next(g, at) {
  if (g.i + 1 >= g.count) {
    g.phase = 'over';
    g.t0 = at;
    return;
  }
  g.i++;
  g.phase = 'read';
  g.t0 = at;
  g.plan = [];
}

/** 혼자 풀기: 해설을 다 읽고 '다음 문제' */
function soloNext(g, now) {
  if (!g.solo || g.phase !== 'reveal') return false;
  next(g, now);
  return true;
}

/**
 * 답 고르기 (한 번만). 시간은 서버가 받은 시각 기준
 * @returns {{ok:boolean, error?:string}}
 */
function answer(g, seat, c, now) {
  tick(g, now);
  if (g.phase !== 'answer') return { ok: false, error: g.phase === 'read' ? '아직 보기가 열리지 않았어요.' : '이 문제는 끝났어요.' };
  if (!(c >= 0 && c <= 3) || c !== Math.floor(c)) return { ok: false, error: '보기를 골라 주세요.' };
  const ans = g.answers[g.i];
  if (ans[seat]) return { ok: false, error: '이미 답했어요. 답은 바꿀 수 없어요.' };
  if (now > g.openAt + limitOf(g) + LATE_MS) return { ok: false, error: '시간이 끝났어요.' };
  ans[seat] = { c, ms: Math.max(0, Math.min(now - g.openAt, limitOf(g))) };
  tick(g, now);
  return { ok: true };
}

/** 순위: 점수 → 정답 수 → 평균 응답 시간 짧은 순 */
function ranking(g) {
  const avg = (s) => (g.msCount[s] ? g.msSum[s] / g.msCount[s] : Infinity);
  return [...Array(g.n).keys()].sort((a, b) => g.scores[b] - g.scores[a] || g.correct[b] - g.correct[a] || avg(a) - avg(b) || a - b);
}

/**
 * 한 사람에게 보낼 상태. 정답·남의 답은 문제가 끝나기 전(read/answer)에는 절대 넣지 않음
 * @param {number} seat  -1이면 구경꾼(📺 테이블 화면)
 */
function publicView(g, seat, now) {
  const done = g.phase === 'reveal' || g.phase === 'rank' || g.phase === 'over';
  const q = g.phase === 'over' ? null : questionOf(g);
  const ans = g.answers[g.i] || [];
  const v = {
    phase: g.phase,
    i: g.i,
    count: g.count,
    era: g.era,
    solo: g.solo,
    now,
    t0: g.t0,
    readAt: g.phase === 'read' ? g.t0 : 0,
    openAt: g.phase === 'read' ? g.t0 + READ_MS : g.openAt,
    endsAt: (g.phase === 'read' ? g.t0 + READ_MS : g.openAt) + limitOf(g),
    nextAt: nextAt(g) === Infinity ? 0 : nextAt(g),
    limit: limitOf(g),
    q: q ? { text: q.q, king: q.king, level: q.level } : null,
    // 보기는 읽기 단계에도 미리 보내고, 화면은 openAt(서버 시각)에 맞춰 모두 동시에 띄움. 정답은 보내지 않음
    choices: g.phase === 'over' ? null : choicesOf(g),
    answered: ans.filter((a) => a).length,
    mine: seat >= 0 && ans[seat] ? ans[seat].c : -1,
    scores: g.scores.slice(),
    correctCount: g.correct.slice(),
    streak: g.streak.slice(),
    rank: ranking(g),
    prevRank: g.prevRank.slice(),
    gained: done ? g.gained.slice() : null,
    correct: -1,
    explain: '',
    tally: null,
    picks: null,
  };
  if (done && q) {
    v.correct = correctOf(g);
    v.explain = q.explain;
    v.tally = [0, 1, 2, 3].map((c) => ans.filter((a) => a && a.c === c).length);
    v.picks = ans.map((a) => (a ? a.c : -1));
    v.myMs = seat >= 0 && ans[seat] ? ans[seat].ms : -1;
  }
  if (g.phase === 'over' && seat >= 0) v.review = reviewOf(g, seat);
  return v;
}

/** 끝난 뒤 다시 보기: 내 답과 정답, 해설 */
function reviewOf(g, seat) {
  return g.qs.map((_, k) => {
    const q = questionOf(g, k);
    const a = (g.answers[k] || [])[seat];
    return { q: q.q, king: q.king, choices: choicesOf(g, k), correct: correctOf(g, k), mine: a ? a.c : -1, explain: q.explain };
  });
}

// ---------- 자가 테스트 ----------
function runSelfTests() {
  const results = [];
  const ok = (name, pass) => results.push({ name, pass: !!pass });
  // 문제 은행 형식
  const ids = new Set();
  const texts = new Set();
  let bad = 0;
  for (const q of QUESTIONS) {
    if (ids.has(q.id) || texts.has(q.q)) bad++;
    ids.add(q.id);
    texts.add(q.q);
    if (!Array.isArray(q.choices) || q.choices.length !== 4 || new Set(q.choices).size !== 4) bad++;
    if (!(q.answer >= 0 && q.answer <= 3)) bad++;
    if (!q.explain || !q.q || [1, 2, 3].indexOf(q.level) < 0 || ['early', 'late'].indexOf(q.era) < 0) bad++;
    if (q.king !== '종합' && KINGS.indexOf(q.king) < 0) bad++;
  }
  ok('문제 은행 80문제 이상', QUESTIONS.length >= 80);
  ok('문제 형식(보기 4개·정답 범위·중복 없음)', bad === 0);
  ok('모든 왕이 문제 은행에 있음', KINGS.every((k) => QUESTIONS.some((q) => q.king === k)));
  ok('조선 전기·후기 모두 15문제 이상', QUESTIONS.filter((q) => q.era === 'early').length >= 15 && QUESTIONS.filter((q) => q.era === 'late').length >= 15);

  // 점수 계산
  ok('여유 시간 안이면 만점 1000', pointsFor(0) === 1000 && pointsFor(GRACE_MS) === 1000);
  ok('마감에 맞으면 500', pointsFor(ANSWER_MS) === 500);
  ok('빠를수록 점수가 큼', pointsFor(5000) > pointsFor(10000));

  // 진행
  let now = 1000000;
  const g = newGame({ n: 3, count: 5, seed: 7, now, bots: [null, null, 'hard'] });
  ok('5문제', g.qs.length === 5);
  ok('읽기 단계에는 못 누름', !answer(g, 0, 0, now + 100).ok);
  let v = publicView(g, 0, now + 100);
  ok('읽기 단계에는 정답 없음', v.choices.length === 4 && v.correct === -1 && !JSON.stringify(v).includes('"answer"'));
  now += READ_MS;
  tick(g, now);
  ok('3초 뒤 보기 공개', g.phase === 'answer');
  v = publicView(g, 1, now);
  ok('답 받는 중에는 정답이 view에 없음', v.correct === -1 && v.tally === null && v.picks === null && v.gained === null);
  const right = correctOf(g);
  ok('정답 고르기', answer(g, 0, right, now + 1000).ok);
  ok('답 바꾸기 금지', !answer(g, 0, (right + 1) % 4, now + 1200).ok);
  v = publicView(g, 1, now + 1300);
  ok('남이 고른 답은 숫자만', v.answered >= 1 && v.mine === -1 && v.picks === null);
  ok('사람 한 명 남으면 계속 기다림', g.phase === 'answer');
  // 시간 초과
  tick(g, now + ANSWER_MS + LATE_MS + 10);
  ok('시간 끝나면 공개', g.phase === 'reveal');
  ok('시간 초과는 0점', g.gained[1] === 0);
  ok('여유 안 정답은 1000점', g.gained[0] === 1000);
  v = publicView(g, 1, now + ANSWER_MS + LATE_MS + 20);
  ok('공개 뒤에는 정답·해설·집계', v.correct === right && v.explain && v.tally.reduce((a, b) => a + b, 0) === v.answered);
  // 끝까지
  let t = now + ANSWER_MS + LATE_MS + 20;
  for (let k = 0; k < 200 && g.phase !== 'over'; k++) {
    t += 700;
    if (g.phase === 'answer') {
      answer(g, 0, correctOf(g), t);
      answer(g, 1, (correctOf(g) + 1) % 4, t);
    }
    tick(g, t);
  }
  ok('끝까지 진행', g.phase === 'over');
  ok('연속 정답 보너스', g.correct[0] === 5 && g.scores[0] > 5 * 900 + STREAK_BONUS * 2);
  ok('틀린 사람 0점', g.scores[1] === 0);
  ok('다시 보기 5문제', reviewOf(g, 0).length === 5 && reviewOf(g, 0).every((x) => x.mine === x.correct));

  // 동점: 정답 수 → 평균 시간
  const h = newGame({ n: 3, count: 5, seed: 3, now: 0 });
  h.scores = [1000, 1000, 1000];
  h.correct = [1, 2, 2];
  h.msSum = [0, 9000, 3000];
  h.msCount = [1, 1, 1];
  ok('동점이면 정답 수, 그다음 평균 시간', ranking(h).join() === '2,1,0');

  // 봇끼리 많이
  let errs = 0;
  for (let k = 0; k < 60; k++) {
    let tt = 0;
    const b = newGame({ n: 4, count: [5, 10, 15][k % 3], era: ERAS[k % 3], seed: k + 1, now: tt, bots: ['easy', 'normal', 'hard', 'hard'] });
    for (let s = 0; s < 500 && b.phase !== 'over'; s++) {
      tt = Math.max(tt + 50, nextAt(b));
      tick(b, tt);
    }
    if (b.phase !== 'over') errs++;
    if (b.scores.some((x) => x < 0 || x > b.count * (SPEED + BASE + STREAK_BONUS))) errs++;
    if (b.qs.length !== [5, 10, 15][k % 3]) errs++;
  }
  ok('봇끼리 60판 모두 끝남', errs === 0);
  // 혼자 풀기: 공개 뒤 '다음'을 눌러야 넘어감
  const so = newGame({ n: 1, count: 5, seed: 9, now: 0, solo: true });
  tick(so, READ_MS);
  answer(so, 0, 0, READ_MS + 500);
  tick(so, READ_MS + 600000);
  ok('혼자 풀기는 해설에서 기다림', so.phase === 'reveal');
  ok('다음 문제', soloNext(so, READ_MS + 600001) && so.phase === 'read' && so.i === 1);
  const passed = results.filter((x) => x.pass).length;
  return { passed, total: results.length, results };
}

return { READ_MS, ANSWER_MS, SOLO_ANSWER_MS, REVEAL_MS, RANK_MS, GRACE_MS, LATE_MS, BASE, SPEED, STREAK_FROM, STREAK_BONUS, COUNTS, ERAS, ERA_NAMES, rng, newGame, limitOf, questionOf, choicesOf, correctOf, pointsFor, nextAt, tick, soloNext, answer, ranking, publicView, reviewOf, runSelfTests };
})();

// ==================== CHRules (games/chess/js/rules.js) ====================
const CHRules = (() => {
// 체스 — 규칙 엔진 + 봇 (브라우저와 서버가 같이 씀)
// 판: 길이 64 배열, 0번 = a8(위 왼쪽), 63번 = h1. 말: 'P N B R Q K'(백) / 소문자(흑), 빈칸 ''.
// 기본 규칙 전부: 캐슬링, 앙파상, 승진(퀸·룩·비숍·나이트), 체크메이트, 스테일메이트,
// 50수 규칙, 같은 판 3번, 말 부족 무승부. 백이 먼저.

const WHITE = 1;
const BLACK = 2;
const COLOR_NAME = { 1: '백', 2: '흑' };
const PIECE_NAME = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' };
const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

const START = 'rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR';

const colorOf = (pc) => (!pc ? 0 : pc === pc.toUpperCase() ? WHITE : BLACK);
const sqName = (i) => 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8));
const rc = (i) => [Math.floor(i / 8), i % 8];
const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

function newGame() {
  return {
    board: START.split('').map((ch) => (ch === '.' ? '' : ch)),
    turn: WHITE,
    castle: { K: true, Q: true, k: true, q: true },
    ep: -1, // 앙파상으로 잡을 수 있는 칸
    half: 0, // 50수 규칙용
    moves: 0,
    last: null, // { from, to }
    history: [], // 3번 반복 확인용
    log: [], // 기보 (짧은 표기)
    captured: { 1: [], 2: [] }, // 그 색이 잡은 말
    check: false,
    over: false,
    winner: 0,
    reason: '',
  };
}

const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** color 쪽 말이 칸 sq를 공격하는지 */
function attacked(b, sq, color) {
  const [r, c] = rc(sq);
  const up = color === WHITE;
  // 폰
  const pr = r + (up ? 1 : -1);
  for (const dc of [-1, 1]) if (on(pr, c + dc) && b[pr * 8 + c + dc] === (up ? 'P' : 'p')) return true;
  for (const [dr, dc] of KN) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === (up ? 'N' : 'n')) return true;
  for (const [dr, dc] of KG) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === (up ? 'K' : 'k')) return true;
  const slide = (dirs, kinds) => {
    for (const [dr, dc] of dirs) {
      let y = r + dr;
      let x = c + dc;
      while (on(y, x)) {
        const pc = b[y * 8 + x];
        if (pc) {
          if (colorOf(pc) === color && kinds.includes(pc.toLowerCase())) return true;
          break;
        }
        y += dr;
        x += dc;
      }
    }
    return false;
  };
  return slide(DIAG, 'bq') || slide(ORTH, 'rq');
}

const kingSq = (b, color) => b.indexOf(color === WHITE ? 'K' : 'k');
const inCheck = (b, color) => attacked(b, kingSq(b, color), 3 - color);

/** 자기 킹 안전은 따지지 않은 움직임 목록 { from, to, promo?, ep?, castle? } */
function pseudo(g, color) {
  const b = g.board;
  const out = [];
  for (let i = 0; i < 64; i++) {
    const pc = b[i];
    if (colorOf(pc) !== color) continue;
    const [r, c] = rc(i);
    const t = pc.toLowerCase();
    const add = (to, extra) => out.push({ from: i, to, ...extra });
    if (t === 'p') {
      const dir = color === WHITE ? -1 : 1;
      const last = color === WHITE ? 0 : 7;
      const push = (to, extra) => {
        if (Math.floor(to / 8) === last) for (const promo of 'qrbn') add(to, { ...extra, promo });
        else add(to, extra);
      };
      if (on(r + dir, c) && !b[(r + dir) * 8 + c]) {
        push((r + dir) * 8 + c);
        const startRow = color === WHITE ? 6 : 1;
        if (r === startRow && !b[(r + 2 * dir) * 8 + c]) add((r + 2 * dir) * 8 + c, { double: true });
      }
      for (const dc of [-1, 1]) {
        if (!on(r + dir, c + dc)) continue;
        const to = (r + dir) * 8 + c + dc;
        if (b[to] && colorOf(b[to]) !== color) push(to);
        else if (to === g.ep) add(to, { ep: true });
      }
    } else if (t === 'n' || t === 'k') {
      for (const [dr, dc] of t === 'n' ? KN : KG) {
        if (!on(r + dr, c + dc)) continue;
        const to = (r + dr) * 8 + c + dc;
        if (colorOf(b[to]) !== color) add(to);
      }
      if (t === 'k') {
        const home = color === WHITE ? 60 : 4;
        const opp = 3 - color;
        if (i === home && !attacked(b, home, opp)) {
          const K = color === WHITE ? 'K' : 'k';
          const Q = color === WHITE ? 'Q' : 'q';
          const rook = color === WHITE ? 'R' : 'r';
          if (g.castle[K] && b[home + 3] === rook && !b[home + 1] && !b[home + 2] && !attacked(b, home + 1, opp) && !attacked(b, home + 2, opp)) add(home + 2, { castle: 'K' });
          if (g.castle[Q] && b[home - 4] === rook && !b[home - 1] && !b[home - 2] && !b[home - 3] && !attacked(b, home - 1, opp) && !attacked(b, home - 2, opp)) add(home - 2, { castle: 'Q' });
        }
      }
    } else {
      const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : DIAG.concat(ORTH);
      for (const [dr, dc] of dirs) {
        let y = r + dr;
        let x = c + dc;
        while (on(y, x)) {
          const to = y * 8 + x;
          if (b[to]) {
            if (colorOf(b[to]) !== color) add(to);
            break;
          }
          add(to);
          y += dr;
          x += dc;
        }
      }
    }
  }
  return out;
}

/** 판만 바꾼 새 판 (킹 안전 검사·봇용) */
function applyBoard(b, m) {
  const nb = b.slice();
  const pc = nb[m.from];
  nb[m.to] = m.promo ? (colorOf(pc) === WHITE ? m.promo.toUpperCase() : m.promo) : pc;
  nb[m.from] = '';
  if (m.ep) nb[m.to + (colorOf(pc) === WHITE ? 8 : -8)] = '';
  if (m.castle === 'K') {
    nb[m.to - 1] = nb[m.to + 1];
    nb[m.to + 1] = '';
  } else if (m.castle === 'Q') {
    nb[m.to + 1] = nb[m.to - 2];
    nb[m.to - 2] = '';
  }
  return nb;
}

/** 진짜 둘 수 있는 수 */
function legalMoves(g, color = g.turn) {
  return pseudo(g, color).filter((m) => !inCheck(applyBoard(g.board, m), color));
}

const posKey = (g) => g.board.map((p) => p || '.').join('') + g.turn + Object.keys(g.castle).filter((k) => g.castle[k]).join('') + g.ep;

function insufficient(b) {
  const rest = b.filter((p) => p && p.toLowerCase() !== 'k');
  if (!rest.length) return true;
  if (rest.length === 1 && 'nb'.includes(rest[0].toLowerCase())) return true;
  return false;
}

function notation(g, m, legal) {
  const pc = g.board[m.from];
  const t = pc.toLowerCase();
  if (m.castle) return m.castle === 'K' ? 'O-O' : 'O-O-O';
  const cap = g.board[m.to] || m.ep;
  let s = '';
  if (t === 'p') s = (cap ? sqName(m.from)[0] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
  else {
    const same = legal.filter((o) => o.to === m.to && o.from !== m.from && g.board[o.from] === pc);
    let dis = '';
    if (same.length) dis = same.some((o) => o.from % 8 === m.from % 8) ? sqName(m.from)[1] : sqName(m.from)[0];
    if (same.length && same.some((o) => o.from % 8 === m.from % 8) && same.some((o) => Math.floor(o.from / 8) === Math.floor(m.from / 8))) dis = sqName(m.from);
    s = t.toUpperCase() + dis + (cap ? 'x' : '') + sqName(m.to);
  }
  return s;
}

/**
 * 두기: from → to (승진은 promo 'q'|'r'|'b'|'n', 없으면 퀸). 상태를 바꾸고 결과를 돌려줌
 */
function play(g, color, from, to, promo) {
  if (g.over) throw new Error('이미 끝난 판이에요.');
  if (color !== g.turn) throw new Error('지금은 상대 차례예요.');
  const legal = legalMoves(g, color);
  const cands = legal.filter((m) => m.from === from && m.to === to);
  if (!cands.length) {
    if (colorOf(g.board[from]) !== color) throw new Error('내 말을 골라 주세요.');
    throw new Error('그 말은 거기로 갈 수 없어요.');
  }
  const m = cands.find((x) => x.promo === (promo || 'q')) || cands[0];
  const pc = g.board[from];
  const t = pc.toLowerCase();
  const capturedPc = m.ep ? g.board[to + (color === WHITE ? 8 : -8)] : g.board[to];
  let san = notation(g, m, legal);
  g.board = applyBoard(g.board, m);
  if (capturedPc) g.captured[color].push(capturedPc.toLowerCase());
  // 캐슬링 권리
  if (t === 'k') {
    if (color === WHITE) g.castle.K = g.castle.Q = false;
    else g.castle.k = g.castle.q = false;
  }
  for (const [sq, k] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']]) if (from === sq || to === sq) g.castle[k] = false;
  g.ep = m.double ? (from + to) / 2 : -1;
  g.half = t === 'p' || capturedPc ? 0 : g.half + 1;
  g.moves++;
  g.last = { from, to };
  g.turn = 3 - color;
  g.check = inCheck(g.board, g.turn);
  const next = legalMoves(g);
  if (!next.length) {
    g.over = true;
    if (g.check) {
      g.winner = color;
      g.reason = 'mate';
      san += '#';
    } else g.reason = 'stalemate';
  } else if (g.check) san += '+';
  g.log.push(san);
  const key = posKey(g);
  g.history.push(key);
  if (!g.over) {
    if (g.half >= 100) {
      g.over = true;
      g.reason = 'fifty';
    } else if (g.history.filter((k) => k === key).length >= 3) {
      g.over = true;
      g.reason = 'repeat';
    } else if (insufficient(g.board)) {
      g.over = true;
      g.reason = 'material';
    }
  }
  return { move: m, san, captured: capturedPc || '', check: g.check, over: g.over };
}

function resign(g, color) {
  if (g.over) throw new Error('이미 끝난 판이에요.');
  g.over = true;
  g.winner = 3 - color;
  g.reason = 'resign';
}

const REASON = {
  mate: '체크메이트',
  stalemate: '스테일메이트 (둘 곳이 없어 무승부)',
  fifty: '50수 동안 잡거나 폰을 움직이지 않아 무승부',
  repeat: '같은 판이 3번 나와 무승부',
  material: '양쪽 다 체크메이트할 말이 부족해 무승부',
  resign: '기권',
};

// ---------- 봇 ----------
// 자리 점수 (백 기준, 0 = a8). 흑은 뒤집어서 씀
const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};

function evaluate(b, color) {
  let s = 0;
  for (let i = 0; i < 64; i++) {
    const pc = b[i];
    if (!pc) continue;
    const t = pc.toLowerCase();
    const w = colorOf(pc) === WHITE;
    const v = VALUE[t] + PST[t][w ? i : (7 - Math.floor(i / 8)) * 8 + (i % 8)];
    s += w ? v : -v;
  }
  return color === WHITE ? s : -s;
}

/** 봇이 탐색할 때 쓰는 가벼운 상태 복사 + 한 수 */
function child(g, m) {
  const color = g.turn;
  const pc = g.board[m.from];
  const castle = { ...g.castle };
  if (pc.toLowerCase() === 'k') {
    if (color === WHITE) castle.K = castle.Q = false;
    else castle.k = castle.q = false;
  }
  for (const [sq, k] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']]) if (m.from === sq || m.to === sq) castle[k] = false;
  return { board: applyBoard(g.board, m), turn: 3 - color, castle, ep: m.double ? (m.from + m.to) / 2 : -1 };
}

const order = (b, ms) => ms.map((m) => ({ m, k: (b[m.to] ? VALUE[b[m.to].toLowerCase()] * 10 - VALUE[b[m.from].toLowerCase()] : 0) + (m.promo === 'q' ? 800 : 0) })).sort((x, y) => y.k - x.k).map((x) => x.m);

function quiesce(g, alpha, beta, depth) {
  const stand = evaluate(g.board, g.turn);
  if (stand >= beta || depth <= 0) return stand;
  if (stand > alpha) alpha = stand;
  const caps = order(g.board, legalMoves(g).filter((m) => g.board[m.to] || m.ep));
  for (const m of caps) {
    const v = -quiesce(child(g, m), -beta, -alpha, depth - 1);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function negamax(g, depth, alpha, beta, ply) {
  const ms = legalMoves(g);
  if (!ms.length) return inCheck(g.board, g.turn) ? -100000 + ply : 0;
  if (depth === 0) return quiesce(g, alpha, beta, 3);
  let best = -Infinity;
  for (const m of order(g.board, ms)) {
    const v = -negamax(child(g, m), depth - 1, -beta, -alpha, ply + 1);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

const DEPTH = { easy: 1, normal: 2, hard: 3 };

/** 봇의 수 { from, to, promo } */
function bestMove(g, difficulty = 'normal') {
  const ms = legalMoves(g);
  if (!ms.length) return null;
  if (difficulty === 'easy' && Math.random() < 0.3) return ms[Math.floor(Math.random() * ms.length)];
  const depth = DEPTH[difficulty] || 2;
  let best = ms[0];
  let bestV = -Infinity;
  for (const m of order(g.board, ms)) {
    const v = -negamax(child(g, m), depth - 1, -Infinity, Infinity, 1) + (difficulty === 'easy' ? Math.random() * 120 : Math.random() * 4);
    if (v > bestV) {
      bestV = v;
      best = m;
    }
  }
  return best;
}

// ---------- 자가 테스트 ----------
function perft(g, d) {
  if (d === 0) return 1;
  let n = 0;
  for (const m of legalMoves(g)) n += perft(child(g, m), d - 1);
  return n;
}

function runSelfTests() {
  const results = [];
  const ok = (name, cond) => results.push({ name, pass: !!cond });
  const g = newGame();
  ok('처음 백의 수 20개', legalMoves(g).length === 20);
  ok('perft 3수 깊이 = 8902', perft(g, 3) === 8902);
  // 바보 메이트
  const f = newGame();
  play(f, WHITE, 53, 45); // f3
  play(f, BLACK, 12, 28); // e5
  play(f, WHITE, 54, 38); // g4
  const r = play(f, BLACK, 3, 39); // Qh4#
  ok('바보 메이트는 흑 승리', f.over && f.winner === BLACK && f.reason === 'mate' && r.san === 'Qh4#');
  let threw = false;
  try {
    play(newGame(), WHITE, 52, 28);
    play(newGame(), WHITE, 52, 20);
  } catch {
    threw = true;
  }
  ok('폰은 세 칸 못 감', threw);
  // 캐슬링
  const c = newGame();
  c.board = c.board.map((p, i) => ([61, 62].includes(i) ? '' : p));
  ok('킹 쪽 캐슬링 가능', legalMoves(c).some((m) => m.castle === 'K'));
  play(c, WHITE, 60, 62);
  ok('캐슬링하면 룩이 f1로', c.board[61] === 'R' && c.board[62] === 'K' && !c.board[63]);
  // 앙파상
  const e = newGame();
  play(e, WHITE, 52, 36); // e4
  play(e, BLACK, 8, 16); // a6
  play(e, WHITE, 36, 28); // e5
  play(e, BLACK, 11, 27); // d5
  ok('앙파상 가능', legalMoves(e).some((m) => m.ep && m.to === 19));
  play(e, WHITE, 28, 19);
  ok('앙파상으로 d5 폰이 사라짐', !e.board[27] && e.captured[WHITE].includes('p'));
  // 승진
  const p = newGame();
  p.board = new Array(64).fill('');
  p.board[8] = 'P';
  p.board[60] = 'K';
  p.board[7] = 'k';
  p.castle = { K: false, Q: false, k: false, q: false };
  play(p, WHITE, 8, 0, 'n');
  ok('고른 말로 승진', p.board[0] === 'N');
  // 스테일메이트
  const s = newGame();
  s.board = new Array(64).fill('');
  s.board[0] = 'k';
  s.board[17] = 'Q';
  s.board[63] = 'K';
  s.castle = { K: false, Q: false, k: false, q: false };
  s.turn = WHITE;
  play(s, WHITE, 17, 10); // Qc7 → 흑 킹 a8 둘 곳 없음
  ok('스테일메이트 판정', s.over && s.reason === 'stalemate' && s.winner === 0);
  // 봇: 공짜 퀸은 잡음
  const q = newGame();
  q.board = new Array(64).fill('');
  q.board[60] = 'K';
  q.board[4] = 'k';
  q.board[35] = 'R';
  q.board[27] = 'q';
  q.castle = { K: false, Q: false, k: false, q: false };
  const bm = bestMove(q, 'normal');
  ok('보통 봇은 공짜 퀸을 잡음', bm && bm.from === 35 && bm.to === 27);
  // 메이트 한 수
  const m1 = newGame();
  m1.board = new Array(64).fill('');
  m1.board[6] = 'k';
  m1.board[13] = 'p';
  m1.board[14] = 'p';
  m1.board[15] = 'p';
  m1.board[56] = 'R';
  m1.board[62] = 'K';
  m1.castle = { K: false, Q: false, k: false, q: false };
  const mm = bestMove(m1, 'normal');
  ok('보통 봇은 한 수 메이트를 찾음', mm && mm.from === 56 && mm.to === 0);
  // 무작위 판
  let bad = 0;
  for (let k = 0; k < 20; k++) {
    const t = newGame();
    let guard = 0;
    while (!t.over && guard++ < 300) {
      const ms = legalMoves(t);
      const mv = ms[Math.floor(Math.random() * ms.length)];
      play(t, t.turn, mv.from, mv.to, mv.promo);
      if (t.board.filter((x) => x === 'K').length !== 1 || t.board.filter((x) => x === 'k').length !== 1) bad++;
    }
  }
  ok('무작위 20판 오류 없음', bad === 0);
  const passed = results.filter((x) => x.pass).length;
  if (typeof console !== 'undefined') console.table?.(results);
  return { passed, total: results.length, results };
}

return { WHITE, BLACK, COLOR_NAME, PIECE_NAME, VALUE, colorOf, sqName, newGame, attacked, inCheck, legalMoves, play, resign, REASON, evaluate, child, negamax, DEPTH, bestMove, runSelfTests };
})();

// ==================== BDRules (games/baduk/js/rules.js) ====================
const BDRules = (() => {
// 바둑 — 규칙 엔진 + 봇 (브라우저와 서버가 같이 씀)
// 판: 길이 n*n 배열, 0 빈칸 · 1 흑 · 2 백. 흑이 먼저. 판 크기 9·13·19.
// 기본 규칙: 따내기, 자충수 금지, 패(바로 되따내기 금지), 둘 다 연달아 쉬면 끝.
// 계가: 중국식 집계산(내 돌 + 내 돌로만 둘러싼 빈 곳) + 백 덤 6.5집.
//       끝난 뒤 죽은 돌은 서로 눌러 표시(사석 정리)하고 확정.

const BLACK = 1;
const WHITE = 2;
const COLOR_NAME = { 1: '흑', 2: '백' };
const SIZES = [9, 13, 19];
const KOMI = 6.5;
const other = (p) => 3 - p;

function newGame(n = 9) {
  if (!SIZES.includes(n)) n = 9;
  return {
    n,
    board: new Array(n * n).fill(0),
    turn: BLACK,
    ko: -1, // 지금 둘 수 없는 패 자리
    last: -1, // 마지막 수 (-1 = 쉼 또는 없음)
    passes: 0,
    moves: 0,
    captures: { 1: 0, 2: 0 }, // 그 색이 따낸 돌 수
    phase: 'play', // play → score(사석 정리) → over
    dead: [], // 죽은 돌로 표시한 자리
    agree: { 1: false, 2: false },
    over: false,
    winner: 0,
    reason: '',
    score: null,
  };
}

function neighbors(n, i) {
  const r = Math.floor(i / n);
  const c = i % n;
  const out = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
}

/** i가 속한 돌 무리와 그 활로 */
function group(b, n, i) {
  const color = b[i];
  const stones = [i];
  const seen = new Set(stones);
  const libs = new Set();
  for (let k = 0; k < stones.length; k++) {
    for (const j of neighbors(n, stones[k])) {
      if (seen.has(j)) continue;
      if (b[j] === 0) libs.add(j);
      else if (b[j] === color) {
        seen.add(j);
        stones.push(j);
      }
    }
  }
  return { stones, libs };
}

/** 판에 p가 i에 두면 어떻게 되는지 (못 두면 null) → { board, captured: [...] } */
function tryPlay(b, n, p, i, ko = -1) {
  if (i < 0 || i >= n * n || b[i] !== 0 || i === ko) return null;
  const nb = b.slice();
  nb[i] = p;
  const captured = [];
  for (const j of neighbors(n, i)) {
    if (nb[j] !== other(p)) continue;
    const g = group(nb, n, j);
    if (g.libs.size === 0) for (const s of g.stones) if (nb[s]) {
      nb[s] = 0;
      captured.push(s);
    }
  }
  if (group(nb, n, i).libs.size === 0) return null; // 자충수
  return { board: nb, captured };
}

function whyIllegal(g, i) {
  if (g.board[i] !== 0) return '이미 돌이 있어요.';
  if (i === g.ko) return '패예요. 다른 곳에 한 번 두고 와야 되따낼 수 있어요.';
  return '스스로 활로가 없어지는 자리(자충수)에는 둘 수 없어요.';
}

function legalMoves(g, p = g.turn) {
  const out = [];
  for (let i = 0; i < g.n * g.n; i++) if (g.board[i] === 0 && tryPlay(g.board, g.n, p, i, g.ko)) out.push(i);
  return out;
}

/** 두기 (i = -1 이면 쉼) */
function play(g, p, i) {
  if (g.over || g.phase !== 'play') throw new Error('지금은 둘 수 없어요.');
  if (p !== g.turn) throw new Error('지금은 상대 차례예요.');
  if (i < 0) {
    g.passes++;
    g.last = -1;
    g.ko = -1;
    g.moves++;
    g.turn = other(p);
    if (g.passes >= 2) {
      g.phase = 'score';
      g.dead = guessDead(g);
      g.agree = { 1: false, 2: false };
    }
    return { pass: true, captured: [] };
  }
  const r = tryPlay(g.board, g.n, p, i, g.ko);
  if (!r) throw new Error(whyIllegal(g, i));
  g.board = r.board;
  g.captures[p] += r.captured.length;
  // 패: 한 점을 따내고 그 돌이 바로 한 점짜리로 단수면, 상대는 그 자리에 바로 못 둠
  g.ko = -1;
  if (r.captured.length === 1) {
    const mine = group(g.board, g.n, i);
    if (mine.stones.length === 1 && mine.libs.size === 1) g.ko = r.captured[0];
  }
  g.last = i;
  g.passes = 0;
  g.moves++;
  g.turn = other(p);
  return { pass: false, captured: r.captured };
}

function resign(g, p) {
  if (g.over) throw new Error('이미 끝난 판이에요.');
  g.over = true;
  g.phase = 'over';
  g.winner = other(p);
  g.reason = 'resign';
}

// ---------- 계가 ----------
/** 죽은 돌 표시 한 번 누르기: 그 무리 전체를 켜고 끄기 */
function toggleDead(g, i) {
  if (g.phase !== 'score') throw new Error('지금은 사석 정리 시간이 아니에요.');
  if (!g.board[i]) return;
  const { stones } = group(g.board, g.n, i);
  const set = new Set(g.dead);
  const turnOn = !set.has(i);
  for (const s of stones) turnOn ? set.add(s) : set.delete(s);
  g.dead = [...set];
  g.agree = { 1: false, 2: false };
}

/** 계속 두기 (사석 정리 중 마음이 바뀌면) */
function resume(g) {
  if (g.phase !== 'score') return;
  g.phase = 'play';
  g.passes = 0;
  g.dead = [];
  g.agree = { 1: false, 2: false };
}

/** 집 계산: 죽은 돌을 빼고 빈 곳을 칠함 → { black, white, area: [] (0/1/2) } */
function score(g, dead = g.dead) {
  const n = g.n;
  const b = g.board.slice();
  const deadSet = new Set(dead);
  for (const d of deadSet) b[d] = 0;
  const area = new Array(n * n).fill(0);
  const seen = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) {
    if (b[i]) {
      area[i] = b[i];
      continue;
    }
    if (seen[i]) continue;
    const region = [i];
    seen[i] = 1;
    const border = new Set();
    for (let k = 0; k < region.length; k++)
      for (const j of neighbors(n, region[k])) {
        if (b[j]) border.add(b[j]);
        else if (!seen[j]) {
          seen[j] = 1;
          region.push(j);
        }
      }
    if (border.size === 1) {
      const owner = [...border][0];
      for (const r of region) area[r] = owner;
    }
  }
  let black = 0;
  let white = 0;
  for (const a of area) {
    if (a === 1) black++;
    else if (a === 2) white++;
  }
  return { black, white: white + KOMI, area, deadBlack: dead.filter((d) => g.board[d] === 1).length, deadWhite: dead.filter((d) => g.board[d] === 2).length };
}

/** 사석 정리 확인. 둘 다 누르면 끝 */
function agree(g, p) {
  if (g.phase !== 'score') throw new Error('지금은 계가 시간이 아니에요.');
  g.agree[p] = true;
  if (g.agree[1] && g.agree[2]) finishScore(g);
}

function finishScore(g) {
  const s = score(g);
  g.score = { black: s.black, white: s.white };
  g.winner = s.black > s.white ? BLACK : WHITE;
  g.phase = 'over';
  g.over = true;
  g.reason = 'score';
}

/** 죽은 돌 짐작: 활로가 하나뿐이고, 상대 집 안에 갇힌 작은 무리 (봇·처음 제안용, 사람이 고칠 수 있음) */
function guessDead(g) {
  const n = g.n;
  const b = g.board;
  const dead = [];
  const seen = new Set();
  // 간단한 기준: 상대가 그 무리 주변 빈칸을 모두 둘러싸고 있고, 무리 크기가 작으며 눈이 없음
  for (let i = 0; i < n * n; i++) {
    if (!b[i] || seen.has(i)) continue;
    const gr = group(b, n, i);
    gr.stones.forEach((s) => seen.add(s));
    if (gr.stones.length > 6) continue;
    // 빈칸 쪽으로 퍼져 나가 만나는 돌 색
    const reach = new Set();
    const q = [...gr.libs];
    const vis = new Set(q);
    let room = 0;
    for (let k = 0; k < q.length && room < 12; k++) {
      room++;
      for (const j of neighbors(n, q[k])) {
        if (b[j]) {
          if (b[j] !== b[i]) reach.add(j);
        } else if (!vis.has(j)) {
          vis.add(j);
          q.push(j);
        }
      }
    }
    const enemyArea = room < 12 && vis.size <= 6 && gr.libs.size <= 2 && reach.size > 0;
    if (enemyArea) {
      // 주변 빈칸이 모두 상대 돌에만 닿을 때
      let onlyEnemy = true;
      for (const v of vis) for (const j of neighbors(n, v)) if (b[j] === b[i] && !gr.stones.includes(j)) onlyEnemy = false;
      if (onlyEnemy) dead.push(...gr.stones);
    }
  }
  return dead;
}

// ---------- 봇 ----------
// easy: 따낼 수 있으면 따내고, 아니면 아무 데나 (자기 눈은 안 메움)
// normal: 따내기·단수 피하기·단수 치기·자리 점수
// hard: normal 점수로 고른 후보를 한 수 더 읽어 상대 대응까지 봄
function isEye(b, n, i, p) {
  if (b[i] !== 0) return false;
  for (const j of neighbors(n, i)) if (b[j] !== p) return false;
  const r = Math.floor(i / n);
  const c = i % n;
  let bad = 0;
  let edge = false;
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const y = r + dr;
    const x = c + dc;
    if (y < 0 || y >= n || x < 0 || x >= n) {
      edge = true;
      continue;
    }
    if (b[y * n + x] === other(p)) bad++;
  }
  return edge ? bad === 0 : bad <= 1;
}

function posValue(n, i) {
  const r = Math.floor(i / n);
  const c = i % n;
  const d = Math.min(r, c, n - 1 - r, n - 1 - c);
  // 3선·4선이 좋고, 1선은 나쁨
  return [-14, -4, 6, 5, 2][Math.min(d, 4)] + (n === 9 && d === 4 ? 3 : 0);
}

function moveScore(g, p, i, r) {
  const n = g.n;
  let s = posValue(n, i);
  s += r.captured.length * 30;
  const me = group(r.board, n, i);
  if (me.libs.size === 1) s -= 40 + me.stones.length * 10; // 스스로 단수
  else if (me.libs.size === 2) s -= 4;
  // 원래 단수였던 내 무리를 살렸는지
  for (const j of neighbors(n, i)) {
    if (g.board[j] === p && group(g.board, n, j).libs.size === 1 && me.libs.size > 1) s += 25 + me.stones.length * 6;
    if (r.board[j] === other(p)) {
      const lib = group(r.board, n, j).libs.size;
      if (lib === 1) s += 14; // 단수 치기
      else if (lib === 2) s += 3;
    }
  }
  // 이웃에 아무것도 없는 외딴 곳은 초반엔 좋고, 상대 돌에 붙이는 건 약간 적극적으로
  const near = neighbors(n, i).filter((j) => g.board[j]).length;
  if (g.moves < n && near) s -= 3;
  return s;
}

function candidates(g, p) {
  const out = [];
  // 이미 내 집(내 돌로만 둘러싼 빈 곳)을 메우는 건 손해, 상대 집 깊숙이 들어가는 것도 대개 손해
  const area = g.moves > g.n ? score(g, []).area : null;
  for (let i = 0; i < g.n * g.n; i++) {
    if (g.board[i] !== 0 || isEye(g.board, g.n, i, p)) continue;
    const r = tryPlay(g.board, g.n, p, i, g.ko);
    if (!r) continue;
    let s = moveScore(g, p, i, r);
    if (area && !r.captured.length) {
      const atari = neighbors(g.n, i).some((j) => r.board[j] === other(p) && group(r.board, g.n, j).libs.size === 1);
      if (area[i] === p && !atari) s -= 30;
      else if (area[i] === other(p) && !atari) s -= 12;
    }
    out.push({ i, r, s });
  }
  return out.sort((a, b) => b.s - a.s);
}

/** 봇의 수 (-1 = 쉼) */
function bestMove(g, difficulty = 'normal') {
  const p = g.turn;
  if (g.phase !== 'play') return -1;
  // 상대가 쉬었고 둘 곳이 마땅치 않으면 같이 쉼
  const cands = candidates(g, p);
  if (!cands.length) return -1;
  if (difficulty === 'easy') {
    const cap = cands.find((c) => c.r.captured.length);
    if (cap && Math.random() < 0.7) return cap.i;
    const ok = cands.filter((c) => c.s > -30);
    if (!ok.length) return -1;
    return ok[Math.floor(Math.random() * ok.length)].i;
  }
  const top = cands[0];
  if (top.s < -8 && g.passes > 0) return -1; // 좋은 수가 없으면 따라 쉼
  if (top.s < -20) return -1;
  if (difficulty === 'normal') {
    const pool = cands.filter((c) => c.s >= top.s - 3).slice(0, 4);
    return pool[Math.floor(Math.random() * pool.length)].i;
  }
  // hard: 상위 후보마다 상대의 가장 좋은 응수를 빼서 비교
  let best = top.i;
  let bestV = -Infinity;
  for (const c of cands.slice(0, 10)) {
    const ng = { ...g, board: c.r.board, ko: -1, moves: g.moves + 1 };
    const opp = candidates(ng, other(p));
    const reply = opp.length ? opp[0].s : 0;
    const v = c.s - reply * 0.7 + Math.random();
    if (v > bestV) {
      bestV = v;
      best = c.i;
    }
  }
  return best;
}

const pointName = (n, i) => 'ABCDEFGHJKLMNOPQRST'[i % n] + (n - Math.floor(i / n));

// ---------- 자가 테스트 ----------
function runSelfTests() {
  const results = [];
  const ok = (name, cond) => results.push({ name, pass: !!cond });
  const g = newGame(9);
  ok('9줄 판 81칸', g.board.length === 81);
  ok('처음엔 81곳 모두 둘 수 있음', legalMoves(g).length === 81);
  // 따내기: 백 한 점(1,1)=10 을 흑 네 점으로 둘러쌈
  const c = newGame(9);
  play(c, BLACK, 1);
  play(c, WHITE, 10);
  play(c, BLACK, 9);
  play(c, WHITE, 40);
  play(c, BLACK, 11);
  play(c, WHITE, 50);
  const r = play(c, BLACK, 19);
  ok('네 방향을 막으면 따냄', r.captured.length === 1 && c.board[10] === 0 && c.captures[BLACK] === 1);
  // 자충수
  ok('따낸 자리에 백이 다시 두는 건 자충수', !tryPlay(c.board, 9, WHITE, 10, -1));
  // 귀의 자충수
  const s = newGame(9);
  s.board[1] = BLACK;
  s.board[9] = BLACK;
  ok('귀 자충수 금지', !tryPlay(s.board, 9, WHITE, 0, -1));
  // 패
  const k = newGame(9);
  // 흑: 1, 9, 19(아래) 백: 2, 10의 오른쪽 11, 20 → 단순 패 모양 만들기
  // 흑 (0,1)=1 (1,0)=9 (2,1)=19 ; 백 (0,2)=2 (1,3)=12 (2,2)=20 ; 백 (1,1)=10 ; 흑이 (1,2)=11 에 두어 10 따냄
  k.board[1] = BLACK;
  k.board[9] = BLACK;
  k.board[19] = BLACK;
  k.board[2] = WHITE;
  k.board[12] = WHITE;
  k.board[20] = WHITE;
  k.board[10] = WHITE;
  const kr = play(k, BLACK, 11);
  ok('패 모양: 한 점 따냄', kr.captured.length === 1 && kr.captured[0] === 10);
  ok('바로 되따낼 수 없음(패)', k.ko === 10 && !legalMoves(k).includes(10));
  play(k, WHITE, 60);
  play(k, BLACK, 70);
  ok('한 수 쉬고 오면 되따낼 수 있음', legalMoves(k).includes(10));
  // 두 번 쉬면 계가
  const e = newGame(9);
  play(e, BLACK, -1);
  play(e, WHITE, -1);
  ok('둘 다 쉬면 사석 정리', e.phase === 'score');
  agree(e, BLACK);
  agree(e, WHITE);
  ok('빈 판은 덤으로 백 승', e.over && e.winner === WHITE && e.score.white === 6.5);
  // 집 세기: 흑이 왼쪽 세 줄 벽
  const t = newGame(9);
  for (let rr = 0; rr < 9; rr++) t.board[rr * 9 + 2] = BLACK;
  for (let rr = 0; rr < 9; rr++) t.board[rr * 9 + 3] = WHITE;
  const sc = score(t, []);
  ok('흑 27집(돌 9 + 빈 곳 18), 백 54 + 6.5', sc.black === 27 && sc.white === 60.5);
  // 죽은 돌 표시
  t.phase = 'score';
  t.board[0] = WHITE;
  toggleDead(t, 0);
  ok('죽은 돌 표시하면 흑 집으로', score(t).black === 27);
  // 봇: 단수 걸린 돌을 따냄
  const b = newGame(9);
  b.board[40] = WHITE;
  b.board[31] = BLACK;
  b.board[39] = BLACK;
  b.board[41] = BLACK;
  ok('보통 봇은 단수된 돌을 따냄', bestMove(b, 'normal') === 49);
  // 무작위 판 끝까지
  let bad = 0;
  for (let rep = 0; rep < 20; rep++) {
    const x = newGame(9);
    let guard = 0;
    while (x.phase === 'play' && guard++ < 300) {
      const m = bestMove(x, ['easy', 'normal', 'hard'][rep % 3]);
      if (m >= 0 && !legalMoves(x).includes(m)) bad++;
      play(x, x.turn, m);
    }
    if (x.phase !== 'score') bad++;
  }
  ok('봇끼리 20판 끝까지 오류 없음', bad === 0);
  const passed = results.filter((x) => x.pass).length;
  if (typeof console !== 'undefined') console.table?.(results);
  return { passed, total: results.length, results };
}

return { BLACK, WHITE, COLOR_NAME, SIZES, KOMI, other, newGame, neighbors, group, tryPlay, whyIllegal, legalMoves, play, resign, toggleDead, resume, score, agree, finishScore, guessDead, bestMove, pointName, runSelfTests };
})();

// ==================== server/games/tile-battle.js ====================
// ===== 게임 모듈: 시험 끝! 타일 배틀 =====
// TileRules(games/tile-battle/js/rules.js), TileAI(…/ai.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 예전 클라이언트와 같은 모양의 상태를 내려보내야 하므로 필드 이름을 바꾸지 말 것

registerGame('tile-battle', {
  title: '시험 끝! 타일 배틀',
  minPlayers: 3,
  maxPlayers: 5,

  // 🪑 오프라인 테이블 모드: 인원에 맞는 타일을 모두 나눠 주고, 가운데에 내기만 공유 (족보 판정은 말로)
  offline: {
    deck: (n) => TileRules.makeDeck(TileRules.maxNForPlayers(n)).map((t) => t.id),
    deal: (n) => TileRules.handSizeForPlayers(n),
    zones: [{ id: 'center', name: '가운데', kind: 'pile' }],
    name: (code) => TileRules.tileLabel(tbTileOf(code)),
    sort: (a, b) => {
      const x = tbTileOf(a);
      const y = tbTileOf(b);
      return TileRules.valueOf(x, 15) - TileRules.valueOf(y, 15);
    },
  },

  config(room, req) {
    room.rounds = [3, 5, 7].indexOf(Number(req.rounds)) >= 0 ? Number(req.rounds) : 5;
  },

  reset(room) {
    room.round = 0;
    room.table = null;
    room.tableTiles = [];
    room.result = null;
    room.players.forEach((p) => {
      p.hand = [];
      p.chips = 60;
    });
  },

  start(room) {
    room.players.forEach((p) => {
      p.chips = 60;
      p.hand = [];
    });
    room.round = 0;
    tbStartRound(room);
  },

  act(room, seat, req, isHost) {
    const me = room.players[seat];
    if (req.action === 'play') tbPlay(room, seat, me, req.tiles || []);
    else if (req.action === 'pass') tbPass(room, seat);
    else if (req.action === 'next') {
      if (!isHost) fail('방장만 할 수 있어요.');
      if (room.status !== 'roundEnd') fail('아직 라운드가 끝나지 않았어요.');
      tbStartRound(room);
    } else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    return room.status === 'playing' ? room.current : -1;
  },
  botDelay() {
    return 1100;
  },

  botMove(room, seat) {
    const p = room.players[seat];
    const tiles = TileAI.chooseMove({
      hand: p.hand,
      table: room.table,
      maxN: room.maxN,
      mustId: room.mustId,
      difficulty: p.bot ? p.difficulty : 'easy',
      oppCounts: room.players.filter((_, k) => k !== seat).map((q) => q.hand.length),
    });
    if (tiles) tbApplyPlay(room, seat, tiles);
    else if (room.table) tbApplyPass(room, seat);
    else tbApplyPlay(room, seat, TileRules.legalPlays(p.hand, null, room.maxN, room.mustId)[0].tiles);
  },

  playerView(room, p) {
    return { chips: p.chips, count: (p.hand || []).length };
  },

  view(room, mySeat) {
    return {
      round: room.round,
      hand: mySeat >= 0 ? room.players[mySeat].hand || [] : [],
      table: room.table || null,
      tableTiles: room.tableTiles || [],
      current: room.status === 'playing' ? room.current : -1,
      mustId: room.mustId || null,
      lastPlayer: room.lastPlayer,
      result: room.result || null,
    };
  },
});

function tbStartRound(room) {
  const n = room.players.length;
  room.round++;
  room.maxN = TileRules.maxNForPlayers(n);
  const per = TileRules.handSizeForPlayers(n);
  const deck = TileRules.shuffle(TileRules.makeDeck(room.maxN));
  room.players.forEach((p, i) => (p.hand = TileRules.sortTiles(deck.slice(i * per, (i + 1) * per), room.maxN)));
  room.table = null;
  room.tableTiles = [];
  room.lastPlayer = null;
  room.passCount = 0;
  room.mustId = '3-0';
  room.current = room.players.findIndex((p) => p.hand.some((t) => t.id === '3-0'));
  room.status = 'playing';
  room.result = null;
  room.lastActionAt = Date.now();
  pushEvent(room, { type: 'round', round: room.round, starter: room.current });
}

function tbPlay(room, seat, me, ids) {
  if (room.status !== 'playing') fail('지금은 낼 수 없어요.');
  if (room.current !== seat) fail('아직 내 차례가 아니에요.');
  const uniq = ids.filter((id, i) => ids.indexOf(id) === i);
  const tiles = uniq.map((id) => me.hand.find((t) => t.id === id));
  if (!tiles.length || tiles.some((t) => !t) || uniq.length !== ids.length) fail('손에 없는 타일이에요.');
  const check = TileRules.checkPlay(tiles, room.table, room.maxN, room.mustId);
  if (!check.ok) fail(check.reason);
  tbApplyPlay(room, seat, tiles);
}

function tbApplyPlay(room, seat, tiles) {
  const p = room.players[seat];
  const ids = tiles.map((t) => t.id);
  p.hand = p.hand.filter((t) => ids.indexOf(t.id) < 0);
  const ordered = TileRules.sortTiles(tiles, room.maxN);
  const combo = TileRules.analyze(ordered, room.maxN);
  room.table = combo;
  room.tableTiles = ordered;
  room.lastPlayer = seat;
  room.passCount = 0;
  room.mustId = null;
  pushEvent(room, { type: 'play', seat, tiles: ordered, name: combo.name, size: combo.size });
  if (!p.hand.length) tbEndRound(room, seat);
  else room.current = (seat + 1) % room.players.length;
}

function tbPass(room, seat) {
  if (room.status !== 'playing') fail('지금은 패스할 수 없어요.');
  if (room.current !== seat) fail('아직 내 차례가 아니에요.');
  if (!room.table) fail('바닥이 비어 있을 때는 패스할 수 없어요. 아무 조합이나 내세요.');
  tbApplyPass(room, seat);
}

function tbApplyPass(room, seat) {
  room.passCount++;
  pushEvent(room, { type: 'pass', seat });
  if (room.passCount >= room.players.length - 1) {
    room.table = null;
    room.tableTiles = [];
    room.passCount = 0;
    room.current = room.lastPlayer;
    pushEvent(room, { type: 'sweep', leader: room.current });
  } else {
    room.current = (seat + 1) % room.players.length;
  }
}

function tbEndRound(room, winner) {
  const scores = room.players.map((p) => TileRules.roundScore(p.hand));
  const s = TileRules.settle(scores.map((x) => x.score));
  room.players.forEach((p, i) => (p.chips += s.delta[i]));
  const over = room.round >= room.rounds || room.players.some((p) => p.chips <= 0);
  room.status = over ? 'finished' : 'roundEnd';
  room.current = -1;
  room.result = { round: room.round, winner, scores, delta: s.delta, transfers: s.transfers, over, chips: room.players.map((p) => p.chips) };
  pushEvent(room, Object.assign({ type: 'roundEnd' }, room.result));
  if (over) room.resultText = room.players.map((p) => p.name + ' ' + p.chips).join(' / ');
}

function tbTileOf(code) {
  const p = String(code).split('-');
  return { id: code, n: Number(p[0]), s: Number(p[1]) };
}

// ==================== server/games/deep-sea.js ====================
// ===== 게임 모듈: 심해 보물섬 탐험대 =====
// DSRules(games/deep-sea/js/rules.js), DSBot(…/bot.js)은 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 역할과 카드 위치는 서버에만! view()는 본인 역할과 본인 카드 '구성'만 내려보냄

registerGame('deep-sea', {
  title: '심해 보물섬 탐험대',
  minPlayers: 4,
  maxPlayers: 6,

  // 🪑 오프라인 테이블 모드: 역할은 비밀로 1장씩, 방 카드는 5장씩 (내 구성만 보이고 자리는 섞여 있음)
  // 열쇠를 가진 사람이 남의 카드를 고르면 뒤집혀 가운데로, 뒤집힌 사람에게 열쇠(차례)가 넘어감
  offline: {
    deck: (n) => DSRules.makeRoomCards(n).map((c) => c.type),
    deal: 5,
    secret: (n) => {
      const r = DSRules.roleCards(n);
      const out = [];
      for (let i = 0; i < r.crew; i++) out.push('crew');
      for (let i = 0; i < r.pirate; i++) out.push('pirate');
      return out;
    },
    hideOrder: true,
    pickPassesTurn: true,
    zones: [{ id: 'found', name: '뒤집힌 카드', kind: 'pile' }],
    name: (c) => DSRules.CARD_NAME[c] || DSRules.ROLE_NAME[c] || c,
    sort: (a, b) => ['treasure', 'monster', 'empty'].indexOf(a) - ['treasure', 'monster', 'empty'].indexOf(b),
  },
  bots: [
    { name: '갈매기 봇', emoji: '🐦' },
    { name: '거북이 봇', emoji: '🐢' },
    { name: '물개 봇', emoji: '🦭' },
    { name: '복어 봇', emoji: '🐡' },
    { name: '꽃게 봇', emoji: '🦀' },
  ],

  reset(room) {
    room.ds = null;
    room.claims = {};
    room.sus = {};
    room.lastSay = {};
  },

  start(room) {
    room.ds = DSRules.newGame(room.players.length);
    room.status = 'playing';
    room.claims = {};
    room.sus = {};
    room.lastSay = {};
    pushEvent(room, { type: 'start', keyHolder: room.ds.keyHolder });
    dsNewRound(room);
  },

  act(room, seat, req) {
    if (room.status !== 'playing') fail('지금은 할 수 없어요.');
    if (req.action === 'flip') {
      dsFlip(room, seat, Number(req.target), Number(req.index));
    } else if (req.action === 'say') {
      const now = Date.now();
      if (now - (room.lastSay[seat] || 0) < 1200) fail('조금 천천히 말해 주세요.');
      room.lastSay[seat] = now;
      dsSay(room, seat, String(req.msg), req.target);
    } else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    return room.status === 'playing' && room.ds ? room.ds.keyHolder : -1;
  },
  botDelay() {
    return 2600; // 사람들이 말풍선을 읽을 시간
  },

  botMove(room, seat) {
    const g = room.ds;
    const p = room.players[seat];
    const counts = g.hands.map((h) => h.length);
    let target;
    let index;
    if (p.bot) {
      const flipped = {};
      g.revealed.filter((r) => r.round === g.round).forEach((r) => {
        flipped[r.target] = flipped[r.target] || {};
        flipped[r.target][r.card.type] = (flipped[r.target][r.card.type] || 0) + 1;
      });
      ({ target, index } = DSBot.botChooseFlip({ me: seat, role: g.roles[seat], counts, claims: room.claims, sus: room.sus, flipped }));
    } else {
      // 자리 비운 사람: 아무 카드나
      const options = counts.map((c, i) => i).filter((i) => i !== seat && counts[i] > 0);
      target = options[Math.floor(Math.random() * options.length)];
      index = 0;
    }
    dsFlip(room, seat, target, index);
  },

  playerView(room, p, i) {
    const g = room.ds;
    const out = { count: g ? g.hands[i].length : 0 };
    if (g && g.winner) out.role = g.roles[i];
    return out;
  },

  view(room, mySeat) {
    const g = room.ds;
    if (!g) return { ds: null };
    const me = mySeat >= 0 ? g.hands[mySeat] : [];
    return {
      ds: {
        round: g.round,
        maxRounds: DSRules.MAX_ROUNDS,
        keyHolder: g.keyHolder,
        found: g.found,
        totalTreasure: g.n,
        flipsThisRound: g.flipsThisRound,
        flipsPerRound: g.n,
        myRole: mySeat >= 0 ? g.roles[mySeat] : null,
        mySummary: DSRules.summarize(me),
        revealed: g.revealed.map((r) => ({ round: r.round, by: r.by, target: r.target, type: r.card.type })),
        claims: room.claims,
        winner: g.winner,
        reason: g.reason,
        roles: g.winner ? g.roles : null,
        hiddenRole: g.winner ? g.hiddenRole : null,
      },
    };
  },
});

function dsNewRound(room) {
  const g = room.ds;
  room.claims = {};
  pushEvent(room, { type: 'round', round: g.round, keyHolder: g.keyHolder, handSize: DSRules.handSizeFor(g.round) });
  // 봇은 라운드 시작에 바로 자기 카드에 대해 말함
  room.players.forEach((p, i) => {
    if (!p.bot) return;
    DSBot.botClaims(g.roles[i], g.hands[i]).forEach((msg) => dsSay(room, i, msg));
  });
}

function dsSay(room, seat, msg, target) {
  if (!DSRules.SAYINGS[msg]) fail('보낼 수 없는 말이에요.');
  const claim = DSRules.claimOf(msg);
  if (claim) room.claims[seat] = Object.assign({}, room.claims[seat], claim);
  const t = Number(target);
  const hasTarget = msg === 'sus' && Number.isInteger(t) && t >= 0 && t < room.players.length && t !== seat;
  if (hasTarget) room.sus[t] = (room.sus[t] || 0) + 1;
  pushEvent(room, { type: 'say', seat, msg, target: hasTarget ? t : null, round: room.ds.round });
}

function dsFlip(room, seat, target, index) {
  const g = room.ds;
  let res;
  try {
    res = DSRules.flip(g, seat, target, index);
  } catch (e) {
    fail(e.message);
  }
  pushEvent(room, { type: 'flip', by: seat, target, index: res.index, card: res.card.type, round: g.revealed[g.revealed.length - 1].round, found: g.found });
  if (res.winner) {
    room.status = 'finished';
    room.resultText = DSRules.winText(g.winner, g.reason) + ' / 해적: ' + room.players.filter((_, i) => g.roles[i] === 'pirate').map((p) => p.name).join(', ');
    pushEvent(room, { type: 'end', winner: g.winner, reason: g.reason, roles: g.roles, hiddenRole: g.hiddenRole });
  } else if (res.roundEnded) {
    dsNewRound(room);
  }
}

// ==================== server/games/flip-duel.js ====================
// ===== 게임 모듈: 흑백 뒤집기 대전 (2인) =====
// FDRules(games/flip-duel/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 숨긴 정보가 없어서 오프라인 테이블 모드 대신 '한 기기 2인 대전'(브라우저 안 서버)을 씀

registerGame('flip-duel', {
  title: '흑백 뒤집기 대전',
  minPlayers: 2,
  maxPlayers: 2,
  bots: [
    { name: '판다 봇', emoji: '🐼' },
    { name: '펭귄 봇', emoji: '🐧' },
  ],

  reset(room) {
    room.fd = null;
  },

  start(room) {
    room.fd = FDRules.newGame();
    room.status = 'playing';
    pushEvent(room, { type: 'start' });
  },

  act(room, seat, req) {
    if (room.status !== 'playing') fail('지금은 둘 수 없어요.');
    if (req.action !== 'place') fail('알 수 없는 요청이에요.');
    fdPlace(room, seat, Number(req.idx));
  },

  actor(room) {
    return room.status === 'playing' && room.fd ? room.fd.turn - 1 : -1;
  },
  botDelay() {
    return 900;
  },
  botMove(room, seat) {
    const p = room.players[seat];
    const idx = FDRules.bestMove(room.fd.board, seat + 1, p.bot ? p.difficulty : 'easy');
    fdPlace(room, seat, idx);
  },

  playerView(room, p, i) {
    const c = room.fd ? FDRules.count(room.fd.board) : { 1: 2, 2: 2 };
    return { color: i + 1, discs: c[i + 1] };
  },

  view(room) {
    const g = room.fd;
    if (!g) return { fd: null };
    return {
      fd: {
        board: g.board,
        turn: g.turn,
        last: g.last,
        flips: g.flips,
        passed: g.passed,
        over: g.over,
        winner: g.winner,
        moves: g.moves,
        legal: g.over ? [] : FDRules.legalMoves(g.board, g.turn),
      },
    };
  },
});

function fdPlace(room, seat, idx) {
  const g = room.fd;
  let res;
  try {
    res = FDRules.play(g, seat + 1, idx);
  } catch (e) {
    fail(e.message);
  }
  pushEvent(room, { type: 'place', seat, idx, flips: res.flips, passed: res.passed });
  if (res.over) {
    room.status = 'finished';
    const c = FDRules.count(g.board);
    room.resultText = '흑 ' + c[1] + ' : 백 ' + c[2] + (g.winner ? ' / 승리: ' + room.players[g.winner - 1].name : ' / 무승부');
    pushEvent(room, { type: 'end', winner: g.winner });
  }
}

// ==================== server/games/color-rush.js ====================
// ===== 게임 모듈: 컬러 러시 (2~6인) =====
// CRRules(games/color-rush/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 남의 손패와 뽑을 더미 순서는 서버에만! view()는 내 패와 남은 장수만 내려보냄

registerGame('color-rush', {
  title: '컬러 러시',
  minPlayers: 2,
  maxPlayers: 6,
  bots: [
    { name: '지우개 봇', emoji: '🧽' },
    { name: '연필 봇', emoji: '✏️' },
    { name: '자 봇', emoji: '📏' },
    { name: '풀 봇', emoji: '🧴' },
    { name: '가위 봇', emoji: '✂️' },
  ],

  reset(room) {
    room.cr = null;
  },

  start(room) {
    room.cr = CRRules.newGame(room.players.length);
    room.status = 'playing';
    pushEvent(room, { type: 'start', turn: room.cr.turn, top: CRRules.topOf(room.cr) });
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.cr) fail('지금은 할 수 없어요.');
    const g = room.cr;
    const a = req.action;
    if (a === 'play') crApply(room, () => CRRules.play(g, seat, String(req.card || ''), { color: req.color, call: !!req.call }));
    else if (a === 'draw') crApply(room, () => CRRules.draw(g, seat));
    else if (a === 'pass') crApply(room, () => CRRules.pass(g, seat));
    else if (a === 'call') crApply(room, () => CRRules.callLast(g, seat));
    else if (a === 'catch') crApply(room, () => CRRules.catchLast(g, seat));
    else fail('알 수 없는 요청이에요.');
  },

  /** 지금 움직일 사람: 깜빡한 사람이 있으면 지적할 봇이 먼저, 아니면 차례인 사람 */
  actor(room) {
    const g = room.cr;
    if (room.status !== 'playing' || !g || g.phase === 'over') return -1;
    const catcher = crCatcher(room);
    if (catcher >= 0) return catcher;
    return g.turn;
  },
  botDelay(room) {
    const g = room.cr;
    if (g && crCatcher(room) >= 0) return 2400; // 사람이 '마지막!'을 누를 시간
    return g && g.phase === 'drawn' ? 700 : 1100;
  },
  botMove(room, seat) {
    const g = room.cr;
    const p = room.players[seat];
    if (crCatcher(room) === seat) {
      const pr = CRRules.CATCH_P[p.difficulty] || CRRules.CATCH_P.normal;
      if (Math.random() < pr) crApply(room, () => CRRules.catchLast(g, seat));
      else g.catchTried = true;
      return;
    }
    crApply(room, () => CRRules.botStep(g, seat, p.bot ? p.difficulty : 'easy'));
  },

  playerView(room, p, i) {
    return { count: room.cr ? room.cr.hands[i].length : 0 };
  },

  view(room, mySeat) {
    const g = room.cr;
    if (!g) return { cr: null };
    return { cr: CRRules.publicView(g, mySeat) };
  },

  offline: {
    deck: () => CRRules.makeDeck(),
    deal: 7,
    zones: [{ id: 'discard', name: '버린 더미', kind: 'pile' }],
    name: (c) => CRRules.cardName(c),
    sort: (a, b) => CRRules.compareCodes(a, b),
    setup(ot) {
      const i = ot.draw.findIndex((c) => CRRules.isNumber(c.f));
      const card = ot.draw.splice(i < 0 ? 0 : i, 1)[0];
      card.up = true;
      ot.zones.discard.push([card]);
    },
    actions: ['draw', 'play', 'take', 'give', 'recycle'],
  },
});

/** 깜빡한 사람(unsafe)을 지적할 봇 자리 (없으면 -1) */
function crCatcher(room) {
  const g = room.cr;
  if (!g || g.unsafe < 0 || g.catchTried) return -1;
  let best = -1;
  for (let k = 1; k < g.n; k++) {
    const s = (g.unsafe + k) % g.n;
    const p = room.players[s];
    if (p && p.bot && !p.left) {
      best = s;
      break;
    }
  }
  return best;
}

function crApply(room, fn) {
  let evs;
  try {
    evs = fn();
  } catch (e) {
    fail(e.message);
  }
  const g = room.cr;
  evs.forEach((ev) => pushEvent(room, ev));
  if (g.phase === 'over' && room.status === 'playing') {
    room.status = 'finished';
    room.resultText = '승리: ' + room.players[g.winner].name + ' (' + g.moves + '수)';
  }
}

// ==================== server/games/code-breaker.js ====================
// ===== 게임 모듈: 비밀번호 해독반 (2~4인 숫자 타일 추리) =====
// CBRules(games/code-breaker/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 숨김 정보: 남의 숨긴 타일 숫자, 뽑을 더미 순서. view()는 색·자리·공개된 숫자만 내려보냄.

registerGame('code-breaker', {
  title: '비밀번호 해독반',
  minPlayers: 2,
  maxPlayers: 4,
  bots: [
    { name: '부엉이 봇', emoji: '🦉' },
    { name: '여우 봇', emoji: '🦊' },
    { name: '고양이 봇', emoji: '🐱' },
  ],

  reset(room) {
    room.cb = null;
  },

  start(room) {
    room.cb = CBRules.newGame(room.players.length);
    room.status = 'playing';
    pushEvent(room, { type: 'start', gid: room.cb.gid });
    // 봇은 처음 받은 조커를 바로 놓음
    room.players.forEach((p, i) => {
      while (p.bot && room.cb.hold[i].length) cbApply(room, i, CBRules.botAction(room.cb, i, p.difficulty));
    });
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.cb) fail('지금은 할 수 없어요.');
    const a = req.action;
    if (a === 'draw') cbApply(room, seat, { action: 'draw', color: String(req.color) });
    else if (a === 'place') cbApply(room, seat, { action: 'place', idx: Number(req.idx) });
    else if (a === 'guess') cbApply(room, seat, { action: 'guess', target: Number(req.target), id: Number(req.id), value: Number(req.value) });
    else if (a === 'decide') cbApply(room, seat, { action: 'decide', more: !!req.more });
    else if (a === 'penalty') cbApply(room, seat, { action: 'penalty', id: Number(req.id) });
    else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    return room.status === 'playing' && room.cb ? CBRules.actorOf(room.cb) : -1;
  },
  botDelay(room) {
    const ph = room.cb && room.cb.phase;
    return ph === 'guess' ? 1500 : ph === 'decide' ? 1100 : 800;
  },
  botMove(room, seat) {
    const p = room.players[seat];
    cbApply(room, seat, CBRules.botAction(room.cb, seat, p.bot ? p.difficulty : 'easy'));
  },

  onLeave(room) {
    // 처음 조커 놓기 중에 나가면 대신 놓아 줌
    const g = room.cb;
    if (!g || room.status !== 'playing') return;
    room.players.forEach((p, i) => {
      while (p.bot && g.phase === 'setup' && g.hold[i].length) cbApply(room, i, CBRules.botAction(g, i, 'easy'));
    });
  },

  playerView(room, p, i) {
    const g = room.cb;
    if (!g) return { count: 0, hidden: 0, out: false };
    return { count: g.rows[i].length + g.hold[i].length, hidden: CBRules.hiddenCount(g.rows[i]) + g.hold[i].length, out: !!g.out[i] };
  },

  view(room, mySeat) {
    const g = room.cb;
    if (!g) return { cb: null };
    const over = g.phase === 'over';
    const tile = (t, s) => ({ id: t.id, c: t.c, up: !!t.up, n: t.up || s === mySeat || over ? t.n : null });
    return {
      cb: {
        gid: g.gid,
        phase: g.phase,
        turn: g.turn,
        actor: CBRules.actorOf(g),
        streak: g.streak,
        fresh: g.turn === mySeat ? g.fresh : 0,
        rows: g.rows.map((r, s) => r.map((t) => tile(t, s))),
        hold: g.hold.map((h, s) => (s === mySeat ? h.map((t) => tile(t, s)) : h.length)),
        out: g.out,
        pile: CBRules.pileCount(g),
        history: g.history,
        winner: g.winner,
      },
    };
  },

  offline: {
    keepOrder: true, // ◀▶로 옮긴 조커 자리를 뽑을 때마다 풀지 않게
    deck() {
      const out = [];
      ['b', 'w'].forEach((c) => {
        for (let n = 0; n <= 11; n++) out.push(c + n);
        out.push(c + 'J');
      });
      return out;
    },
    deal: (n) => (n <= 3 ? 4 : 3),
    name: (code) => (code[0] === 'b' ? '검정 ' : '흰색 ') + (code.slice(1) === 'J' ? '조커' : code.slice(1)),
    back: (code) => code[0],
    backName: (b) => (b === 'b' ? '검정' : '흰색'),
    sort(a, b) {
      const k = (c) => (c.slice(1) === 'J' ? 100 : Number(c.slice(1)) * 2) + (c[0] === 'w' ? 1 : 0);
      return k(a) - k(b);
    },
    zones: [],
    actions: { draw: true, reveal: true, order: true },
  },
});

function cbApply(room, seat, a) {
  const g = room.cb;
  let res;
  try {
    res = CBRules.applyAction(g, seat, a);
  } catch (e) {
    fail(e.message);
  }
  // 이벤트에는 공개 정보만: 뽑은 타일은 색과 자리, 맞힌/공개된 타일만 숫자
  const ev = { type: res.type, seat: res.seat };
  ['id', 'c', 'idx', 'target', 'pos', 'guess', 'ok', 'reveal', 'out'].forEach((k) => res[k] != null && (ev[k] = res[k]));
  if (res.type === 'reveal' || (res.type === 'guess' && res.ok)) ev.n = res.n;
  pushEvent(room, ev);
  if (res.over) {
    room.status = 'finished';
    const w = room.players[g.winner];
    room.resultText = '비밀번호 해독반 / 승리: ' + (w ? w.name : '없음');
    pushEvent(room, { type: 'end', winner: g.winner });
  }
}

// ==================== server/games/number-garden.js ====================
// ===== 게임 모듈: 숫자 블록 정원 (2~4인) =====
// NGRules(games/number-garden/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 남의 손패와 더미 순서는 서버에만! view()는 내 패와 남은 장수만 내려보냄
// 턴 중 임시 배치는 클라이언트가 만들고 '턴 끝내기' 때 { board, played }를 한 번에 보내면 서버가 검사

registerGame('number-garden', {
  title: '숫자 블록 정원',
  minPlayers: NGRules.MIN_PLAYERS,
  maxPlayers: NGRules.MAX_PLAYERS,
  bots: [
    { name: '꿀벌 봇', emoji: '🐝' },
    { name: '무당벌레 봇', emoji: '🐞' },
    { name: '달팽이 봇', emoji: '🐌' },
  ],

  // 오프라인 테이블 모드: 타일만 공유하고 판정은 말로
  offline: {
    deck: () => {
      const out = [];
      for (let id = 0; id < NGRules.TOTAL_TILES; id++) out.push(String(NGRules.kindOf(id)));
      return out;
    },
    deal: () => NGRules.HAND_SIZE,
    zones: [{ id: 'table', name: '판', kind: 'rows' }],
    name: (c) => NGRules.kindName(Number(c)),
    sort: (a, b) => Number(a) - Number(b),
    sortRow: (a, b) => (NGRules.kindNum(Number(a)) || 99) - (NGRules.kindNum(Number(b)) || 99) || Number(a) - Number(b),
    actions: { draw: true, play: true, move: true, take: true },
  },

  reset(room) {
    room.ng = null;
  },

  start(room) {
    room.ng = NGRules.newGame(room.players.length);
    room.status = 'playing';
    pushEvent(room, { type: 'start', turn: room.ng.turn });
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.ng) fail('지금은 할 수 없어요.');
    if (req.action === 'endTurn') {
      const board = Array.isArray(req.board) ? req.board.map((s) => (Array.isArray(s) ? s.map(Number) : s)) : null;
      const played = Array.isArray(req.played) ? req.played.map(Number) : null;
      ngPlay(room, seat, board, played);
    } else if (req.action === 'draw') ngDraw(room, seat);
    else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    return room.status === 'playing' && room.ng && !room.ng.over ? room.ng.turn : -1;
  },
  botDelay(room) {
    // 판이 클수록 사람이 따라 볼 시간을 조금 더
    return 1300 + Math.min(900, (room.ng ? room.ng.board.length : 0) * 40);
  },
  botMove(room, seat) {
    const p = room.players[seat];
    const mv = NGRules.botTurn(room.ng, seat, p.bot ? p.difficulty : 'easy');
    if (mv && p.bot) ngPlay(room, seat, mv.board, mv.played);
    else ngDraw(room, seat); // 자리 비운 사람은 뽑고 넘기기만
  },

  playerView(room, p, i) {
    const g = room.ng;
    if (!g) return { count: 0, opened: false };
    const out = { count: g.hands[i].length, opened: g.opened[i] };
    if (g.over) out.score = g.scores[i];
    return out;
  },

  view(room, mySeat) {
    const g = room.ng;
    if (!g) return { ng: null };
    return {
      ng: {
        board: g.board,
        hand: mySeat >= 0 && g.hands[mySeat] ? g.hands[mySeat] : [],
        counts: g.hands.map((h) => h.length),
        opened: g.opened,
        pool: g.pool.length,
        turn: g.turn,
        turnNo: g.turnNo,
        passes: g.passes,
        last: g.last,
        over: g.over,
        winner: g.winner,
        scores: g.scores,
        // 끝나면 모두의 남은 패 공개
        hands: g.over ? g.hands : null,
      },
    };
  },
});

function ngPlay(room, seat, board, played) {
  const g = room.ng;
  let res;
  try {
    res = NGRules.playTurn(g, seat, board, played);
  } catch (e) {
    fail(e.message);
  }
  pushEvent(room, { type: 'play', seat, ids: played.slice(), firstMeld: res.firstMeld, meld: res.meld });
  if (res.over) ngEnd(room);
}

function ngDraw(room, seat) {
  const g = room.ng;
  let res;
  try {
    res = NGRules.drawTurn(g, seat);
  } catch (e) {
    fail(e.message);
  }
  // 뽑은 타일은 알리지 않음 (장수만)
  pushEvent(room, { type: res.drawn != null ? 'draw' : 'pass', seat });
  if (res.over) ngEnd(room);
}

function ngEnd(room) {
  const g = room.ng;
  room.status = 'finished';
  room.resultText = '승리: ' + room.players[g.winner].name + ' / 남은 점수 ' + room.players.map((p, i) => p.name + ' ' + g.scores[i]).join(', ');
  pushEvent(room, { type: 'end', winner: g.winner, scores: g.scores });
}

// ==================== server/games/lunch-five.js ====================
// ===== 게임 모듈: 급식 다섯! (2~6인) =====
// LFRules(games/lunch-five/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 뒤집힌 더미의 순서는 서버에만! view()는 장수와 공개 더미 맨 위 카드만 내려보냄
// 종은 서버가 받은 순서대로 판정. 요청에 tick(본 판 번호)을 붙여 '한 발 늦은' 종은 벌칙 없이 거절

registerGame('lunch-five', {
  title: '급식 다섯!',
  minPlayers: LFRules.MIN_PLAYERS,
  maxPlayers: LFRules.MAX_PLAYERS,
  bots: [
    { name: '영양사 봇', emoji: '👩‍🍳' },
    { name: '배식 봇', emoji: '🍱' },
    { name: '우유 봇', emoji: '🥛' },
    { name: '젓가락 봇', emoji: '🥢' },
    { name: '숟가락 봇', emoji: '🥄' },
  ],

  offline: {
    deck: () => LFRules.makeDeck(),
    deal: (n) => Math.floor(LFRules.DECK_SIZE / n),
    blind: true,
    zones: [{ id: 'open', name: '공개 더미', kind: 'pile', perSeat: true }],
    flipPassesTurn: true,
    actions: { flipTop: true, collect: true, give: true },
    name: (c) => LFRules.cardName(c),
  },

  reset(room) {
    room.lf = null;
    room.lfPlan = null;
  },

  start(room) {
    room.lf = LFRules.newGame(room.players.length);
    room.status = 'playing';
    pushEvent(room, { type: 'start' });
    lfReplan(room);
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.lf) fail('지금은 할 수 없어요.');
    if (req.action === 'flip') lfFlip(room, seat);
    else if (req.action === 'ring') lfRing(room, seat, req.tick);
    else fail('알 수 없는 요청이에요.');
  },

  /** 종 칠 봇이 있으면 그 봇, 아니면 차례인 사람 */
  actor(room) {
    const g = room.lf;
    if (room.status !== 'playing' || !g || g.over) return -1;
    if (room.lfPlan && room.lfPlan.tick === g.tick) return room.lfPlan.seat;
    return g.turn;
  },
  botDelay(room) {
    const g = room.lf;
    if (g && room.lfPlan && room.lfPlan.tick === g.tick) return room.lfPlan.delay;
    const p = g && room.players[g.turn];
    return LFRules.botFlipDelay(p && p.difficulty);
  },
  botMove(room, seat) {
    const g = room.lf;
    const plan = room.lfPlan;
    if (plan && plan.tick === g.tick && plan.seat === seat) {
      room.lfPlan = null;
      lfRing(room, seat, g.tick);
      return;
    }
    if (seat === g.turn) lfFlip(room, seat);
    else lfReplan(room);
  },

  playerView(room, p, i) {
    const g = room.lf;
    if (!g) return { pile: 0, cards: 0, out: false };
    return { pile: g.piles[i].length, cards: LFRules.cardsOf(g, i), out: !!g.out[i] };
  },

  view(room) {
    const g = room.lf;
    if (!g) return { lf: null };
    return {
      lf: {
        piles: g.piles.map((p) => p.length),
        open: g.open.map((o) => ({ top: o.length ? o[o.length - 1] : null, count: o.length })),
        out: g.out,
        turn: g.turn,
        tick: g.tick,
        flips: g.flips,
        maxFlips: LFRules.MAX_FLIPS,
        over: g.over,
        winner: g.winner,
        reason: g.reason,
        total: g.total,
      },
    };
  },

  onLeave(room) {
    lfReplan(room);
  },
});

/** 판이 바뀔 때마다 봇이 종을 칠지 미리 정해 둠 (폴링마다 다시 뽑지 않게) */
function lfReplan(room) {
  const g = room.lf;
  const bots = [];
  room.players.forEach((p, i) => p.bot && bots.push({ seat: i, difficulty: p.difficulty }));
  const plan = g && !g.over ? LFRules.planBots(g, bots) : null;
  room.lfPlan = plan ? { seat: plan.seat, delay: plan.delay, wrong: plan.wrong, tick: g.tick } : null;
}

function lfFlip(room, seat) {
  const g = room.lf;
  let res;
  try {
    res = LFRules.flip(g, seat);
  } catch (e) {
    fail(e.message);
  }
  pushEvent(room, { type: 'flip', seat, card: res.card, tick: g.tick });
  lfAfter(room, res.outs);
}

function lfRing(room, seat, tick) {
  const g = room.lf;
  let res;
  try {
    res = LFRules.ring(g, seat, tick);
  } catch (e) {
    fail(e.message);
  }
  pushEvent(room, { type: 'ring', seat, ok: res.ok, menu: res.menu, got: res.got, gave: res.gave, tick: g.tick });
  lfAfter(room, res.outs);
}

function lfAfter(room, outs) {
  const g = room.lf;
  (outs || []).forEach((s) => pushEvent(room, { type: 'out', seat: s }));
  if (g.over) {
    room.status = 'finished';
    room.lfPlan = null;
    const w = room.players[g.winner];
    room.resultText = (g.reason === 'limit' ? '제한 도달 · ' : '') + '승리: ' + (w ? w.name : '-') + ' / ' + room.players.map((p, i) => p.name + ' ' + LFRules.cardsOf(g, i) + '장').join(', ');
    pushEvent(room, { type: 'end', winner: g.winner, reason: g.reason });
    return;
  }
  lfReplan(room);
}

// ==================== server/games/school-trip.js ====================
// ===== 게임 모듈: 우리학교여행 (2~4인) =====
// STRules(games/school-trip/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 숨긴 정보가 거의 없어서(다음 행운 쪽지 순서만 숨김) 오프라인 테이블 대신 '한 기기 여러 명'을 씀
// 이동·카드·통행료는 모두 여기서 계산하고 이벤트로 보내 화면이 순서대로 연출

registerGame('school-trip', {
  title: '우리학교여행',
  minPlayers: 2,
  maxPlayers: 4,
  bots: [
    { name: '교감 봇', emoji: '🧑‍🏫' },
    { name: '급식 봇', emoji: '🍱' },
    { name: '도서 봇', emoji: '📚' },
    { name: '체육 봇', emoji: '⚽' },
  ],

  // 방장 설정: 바퀴 수 · 한 사람당 턴 수 (0 = 제한 없음, 기본은 한 명이 파산할 때까지)
  config(room, req) {
    if (req.rounds != null && STRules.ROUND_CHOICES.indexOf(Number(req.rounds)) >= 0) room.rounds = Number(req.rounds);
    if (req.turns != null && STRules.TURN_CHOICES.indexOf(Number(req.turns)) >= 0) room.turns = Number(req.turns);
    if (req.survival != null) room.survival = !!req.survival;
  },

  reset(room) {
    room.st = null;
    if (STRules.ROUND_CHOICES.indexOf(room.rounds) < 0) room.rounds = 0;
    if (STRules.TURN_CHOICES.indexOf(room.turns) < 0) room.turns = 0;
  },

  start(room) {
    room.st = STRules.newGame(room.players.length, { rounds: room.rounds || 0, turns: room.turns || 0, survival: !!room.survival });
    room.status = 'playing';
    pushEvent(room, { type: 'start', rounds: room.st.maxRounds, turns: room.st.maxTurns });
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.st) fail('지금은 할 수 없어요.');
    const g = room.st;
    const a = req.action;
    if (a === 'roll') stApply(room, () => STRules.roll(g, seat, null, ['odd', 'even', 'double'].includes(req.aim) ? req.aim : null));
    else if (a === 'buy') stApply(room, () => STRules.buy(g, seat));
    else if (a === 'build') stApply(room, () => STRules.build(g, seat, req.to));
    else if (a === 'festival') stApply(room, () => STRules.festival(g, seat, req.cell));
    else if (a === 'sell') stApply(room, () => STRules.sell(g, seat, req.cell));
    else if (a === 'skip') stApply(room, () => STRules.skip(g, seat));
    else if (a === 'takeover') stApply(room, () => STRules.takeover(g, seat));
    else if (a === 'bail') stApply(room, () => STRules.payBail(g, seat));
    else if (a === 'fly') stApply(room, () => STRules.fly(g, seat, Number(req.to)));
    else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    return room.status === 'playing' && room.st && room.st.phase !== 'over' ? room.st.turn : -1;
  },
  botDelay(room) {
    const g = room.st;
    return g && ['buy', 'build', 'takeover', 'festival'].includes(g.phase) ? 900 : 1300;
  },
  botMove(room, seat) {
    const p = room.players[seat];
    stApply(room, () => STRules.botStep(room.st, seat, p.bot ? p.difficulty || 'normal' : 'away'));
  },

  playerView(room, p, i) {
    const g = room.st;
    if (!g) return {};
    return { cash: g.players[i].cash, out: g.players[i].out };
  },

  view(room) {
    return { st: room.st ? STRules.publicView(room.st) : null, rounds: room.rounds || 0, turns: room.turns || 0, survival: !!room.survival };
  },

  onLeave(room, p) {
    /* 나간 사람은 봇이 이어서 함 (core.js가 bot으로 바꿈) */
  },
});

function stApply(room, fn) {
  let evs;
  try {
    evs = fn();
  } catch (e) {
    fail(e.message);
  }
  evs.forEach((ev) => pushEvent(room, ev));
  const g = room.st;
  if (g.phase === 'over' && room.status === 'playing') {
    room.status = 'finished';
    room.resultText = '승리: ' + room.players[g.winner].name + (g.endReason === 'monopoly' ? ' (독점 승리)' : g.endReason === 'survival' ? ' (최후의 1명)' : g.endReason === 'bankrupt' ? ' (파산자가 나와 총자산 1등)' : g.endReason === 'turns' ? ' (' + g.maxTurns + '턴 끝, 총자산 1등)' : ' (' + g.round + '바퀴 끝, 총자산 1등)');
  }
}

// ==================== server/games/one-card.js ====================
// ===== 게임 모듈: 원카드 (2~5인) =====
// OCRules(games/one-card/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 남의 손패와 뽑을 더미 순서는 서버에만! view()는 내 패와 남은 장수만 내려보냄
// 대기방 옵션(room.ocOpts): 처음 장수 5/6/7 · 파산 장수 15/20/25 · 조커 포함 · 순위 끝까지/1등만

registerGame('one-card', {
  title: '원카드',
  minPlayers: 2,
  maxPlayers: 5,
  bots: [
    { name: '다람쥐 봇', emoji: '🐿️' },
    { name: '부엉이 봇', emoji: '🦉' },
    { name: '판다 봇', emoji: '🐼' },
    { name: '오리 봇', emoji: '🦆' },
    { name: '고슴도치 봇', emoji: '🦔' },
  ],

  config(room, req) {
    const cur = room.ocOpts || OCRules.normOpts({});
    room.ocOpts = OCRules.normOpts({
      hand: req.hand != null ? req.hand : cur.hand,
      bust: req.bust != null ? req.bust : cur.bust,
      jokers: req.jokers != null ? req.jokers : cur.jokers,
      mode: req.ocMode != null ? req.ocMode : cur.mode,
    });
  },

  reset(room) {
    room.oc = null;
    room.ocOpts = OCRules.normOpts(room.ocOpts || {});
  },

  start(room) {
    room.oc = OCRules.newGame(room.players.length, room.ocOpts);
    room.status = 'playing';
    pushEvent(room, { type: 'start', turn: room.oc.turn, top: OCRules.topOf(room.oc), hand: room.oc.opts.hand });
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.oc) fail('지금은 할 수 없어요.');
    const g = room.oc;
    const a = req.action;
    if (a === 'play') ocApply(room, () => OCRules.play(g, seat, String(req.card || ''), { suit: req.suit, call: !!req.call }));
    else if (a === 'draw') ocApply(room, () => OCRules.draw(g, seat));
    else if (a === 'pass') ocApply(room, () => OCRules.pass(g, seat));
    else if (a === 'call') ocApply(room, () => OCRules.callLast(g, seat));
    else if (a === 'catch') ocApply(room, () => OCRules.catchLast(g, seat));
    else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    const g = room.oc;
    if (room.status !== 'playing' || !g || g.phase === 'over') return -1;
    const catcher = ocCatcher(room);
    if (catcher >= 0) return catcher;
    return g.turn;
  },
  botDelay(room) {
    const g = room.oc;
    if (g && ocCatcher(room) >= 0) return 2400; // 사람이 '원카드!'를 누를 시간
    if (g && g.attack > 0) return 1300;
    return g && g.phase === 'drawn' ? 700 : 1100;
  },
  botMove(room, seat) {
    const g = room.oc;
    const p = room.players[seat];
    if (ocCatcher(room) === seat) {
      const pr = OCRules.CATCH_P[p.difficulty] || OCRules.CATCH_P.normal;
      if (Math.random() < pr) ocApply(room, () => OCRules.catchLast(g, seat));
      else g.catchTried = true;
      return;
    }
    ocApply(room, () => OCRules.botStep(g, seat, p.bot ? p.difficulty : 'easy'));
  },

  playerView(room, p, i) {
    return { count: room.oc ? room.oc.hands[i].length : 0 };
  },

  view(room, mySeat) {
    const g = room.oc;
    return { ocOpts: room.ocOpts, oc: g ? OCRules.publicView(g, mySeat) : null };
  },

  onLeave(room) {
    if (room.oc) room.oc.catchTried = false;
  },

  offline: {
    deck: () => OCRules.makeDeck(true),
    deal: 7,
    zones: [{ id: 'discard', name: '버린 더미', kind: 'pile' }],
    name: (c) => OCRules.cardName(c),
    sort: (a, b) => OCRules.compareCodes(a, b),
    setup(ot) {
      const i = ot.draw.findIndex((c) => OCRules.isPlain(c.f));
      const card = ot.draw.splice(i < 0 ? 0 : i, 1)[0];
      card.up = true;
      ot.zones.discard.push([card]);
    },
    actions: ['draw', 'play', 'take', 'give', 'recycle'],
  },
});

/** 깜빡한 사람(unsafe)을 지적할 봇 자리 (없으면 -1) */
function ocCatcher(room) {
  const g = room.oc;
  if (!g || g.unsafe < 0 || g.catchTried) return -1;
  for (let k = 1; k < g.n; k++) {
    const s = (g.unsafe + k) % g.n;
    const p = room.players[s];
    if (p && p.bot && !p.left && g.status[s] === 'in') return s;
  }
  return -1;
}

function ocApply(room, fn) {
  let evs;
  try {
    evs = fn();
  } catch (e) {
    fail(e.message);
  }
  const g = room.oc;
  evs.forEach((ev) => pushEvent(room, ev));
  if (g.phase === 'over' && room.status === 'playing') {
    room.status = 'finished';
    room.resultText = '순위: ' + g.ranking.map((s) => room.players[s].name).join(' > ') + ' (' + g.moves + '수)';
  }
}

// ==================== server/games/gem-workshop.js ====================
// ===== 게임 모듈: 보석 공방 (2~4인) =====
// GWRules(games/gem-workshop/js/rules.js)는 build-gs.mjs가 이름공간으로 감싸 넣어 줌
// 덱 순서와 남이 덱에서 찜한 카드는 서버에만! view()는 publicView로 걸러서 내려보냄

registerGame('gem-workshop', {
  title: '보석 공방',
  minPlayers: 2,
  maxPlayers: 4,
  bots: [
    { name: '두더지 봇', emoji: '🦫' },
    { name: '까치 봇', emoji: '🐦‍⬛' },
    { name: '수달 봇', emoji: '🦦' },
    { name: '여우 봇', emoji: '🦊' },
  ],

  reset(room) {
    room.gw = null;
  },

  start(room) {
    room.gw = GWRules.newGame(room.players.length);
    room.status = 'playing';
    pushEvent(room, { type: 'start', turn: 0 });
  },

  act(room, seat, req) {
    if (room.status !== 'playing' || !room.gw) fail('지금은 할 수 없어요.');
    const g = room.gw;
    const a = req.action;
    if (a === 'take') gwApply(room, () => GWRules.takeGems(g, seat, req.gems));
    else if (a === 'buy') gwApply(room, () => GWRules.buy(g, seat, String(req.card || '')));
    else if (a === 'reserve') gwApply(room, () => GWRules.reserve(g, seat, String(req.card || '')));
    else if (a === 'discard') gwApply(room, () => GWRules.discard(g, seat, req.gems));
    else fail('알 수 없는 요청이에요.');
  },

  actor(room) {
    const g = room.gw;
    if (room.status !== 'playing' || !g || g.phase === 'over') return -1;
    return g.turn;
  },
  botDelay(room) {
    return room.gw && room.gw.phase === 'discard' ? 700 : 1300;
  },
  botMove(room, seat) {
    const p = room.players[seat];
    gwApply(room, () => GWRules.botStep(room.gw, seat, p.bot ? p.difficulty : 'easy'));
  },

  playerView(room, p, i) {
    const g = room.gw;
    return g ? { pts: GWRules.pointsOf(g.players[i]) } : {};
  },

  view(room, mySeat) {
    return { gw: room.gw ? GWRules.publicView(room.gw, mySeat) : null };
  },
});

function gwApply(room, fn) {
  let evs;
  try {
    evs = fn();
  } catch (e) {
    fail(e.message);
  }
  const g = room.gw;
  evs.forEach((ev) => pushEvent(room, ev));
  if (g.phase === 'over' && room.status === 'playing') {
    room.status = 'finished';
    room.resultText = '승리: ' + room.players[g.winner].name + ' / ' + g.ranking.map((s) => room.players[s].name + ' ' + GWRules.pointsOf(g.players[s]) + '점').join(', ');
  }
}

// ==================== server/games/scale-thirteen.js ====================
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

// ==================== server/games/palace-cards.js ====================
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

// ==================== server/games/spark-arena.js ====================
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

// ==================== server/games/history-quiz.js ====================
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

// ==================== server/games/chess.js ====================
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

// ==================== server/games/baduk.js ====================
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

// ==================== server/games/seorabeol-gp.js ====================
// ===== 게임 모듈: 그랑프리 (1~8인 실시간 레이싱) =====
// 대기방·코스 고르기·차 고르기·기록만 여기서 맡고, 달리는 동안은 server/race-ws.mjs(WebSocket)가 맡음
// 실시간이라 집 서버(홀수 방)에서만 열림

const GP_OPTS = {
  course: ['grand', 'old', 'lake', 'tongyeong', 'jungnim', 'hansando', 'gohyeon', 'geoga', 'sadeung'],
  season: ['spring', 'summer', 'autumn'],
  time: ['day', 'sunset', 'night'],
  wet: [0, 1],
  level: [0, 1, 2],
  fill: [0, 1], // 빈자리를 AI 차로 채움
};
// games/seorabeol-gp/js/specs.js의 CARS와 같아야 함 (tests/seorabeol-online.test.mjs가 확인)
const GP_CARS = ['model3', 'modely', 'model3p', 'modelx', 'roadster', 'ioniq5', 'ioniq5n', 'ioniq6n', 'ioniq6', 'ioniq9', 'bmwi4', 'bmwix', 'eqs', 'g80', 'p911', 'panamera', 'macan', 'r8', 'a4', 'q7', 'byd_atto3', 'ex30', 'hondae', 'casper', 'kona', 'staria', 'nexo', 'ev3', 'ev6', 'ev9', 'k5', 'sportage', 'sorento', 'carnival', 'ray', 'morning', 'g70', 'eqe', 'g63', 'bmwi3', 'bmwi7', 'bmwx5', 'bmwm5', 'etrongt', 'q4', 'rs6', 'golf8', 'id4', 'idbuzz', 'taycan', 'xc60', 'xc90', 's90', 'polestar2', 'p208', 'p2008', 'seal', 'dolphin', 'seagull', 'mache', 'mustang', 'bronco', 'f150', 'bolt', 'corvette8', 'corvette7', 'xt6', 'escalade', 'hummer', 'rav4', 'supra4', 'ae86', 'lc200', 'rz', 'lc500', 'leaf', 'ariya', 'r35', 'r34', 'civicfk8', 'rx7', 'mx5', 'cx5', 'brz', 'outback', 'evo9', 'p3008', 'camry', 'jimny', 'swift', 'models', 'cclass', 'stinger33', 'stinger20', 'highland', 'juniper', 'amggt', 'gv70', 'essentia', 'avante', 'tucson', 'veloster', 'grandeur', 'k8', 'k9', 'seltos', 'niro', 'soul', 'torres', 'arkana', 'clio', 'bmwm3', 'bmwxm', 'bmwi8', 'eclass', 'sclass', 'gla', 'glc', 'gls', 'eqa', 'eqc', 'rs5', 'a6', 'q5', 'rsq8', 'polo', 'arteon', 'tiguan', 'touareg', 'p918', 'c40', 'polestar1', 'explorer', 'fordgt', 'trax', 'malibu', 'silverado', 'ct5', 'sierra', 'wrangler', 'cherokee', 'renegade', 'challenger', 'ram', 'grcorolla', 'gryaris', 'sienna', 'lc300', 'highlander', 'lexuses', 'lexusgx', 'lfa', 'nissanz', 's15', 'xtrail', 'juke', 'civicek9', 'crv', 'hrv', 'nsx90', 's2000', 'mazda3', 'rx8', 'wrx', 'forester', 'sealu', 'yangwang', 'su7', 'xpengp7', 'mini', 'defender', 'rrsport', 'discovery', 'ftype', 'emira', 'vantage', 'dbx', 'db11', 'spectre', 'stelvio', 'fiat500', 'abarth', 'sf90', 'purosangue', 'revuelto', 'urus', 'chiron', 'excel90', 'excel92', 'matiz', 'lanos', 'sonata95', 'sonata89', 'avantexd', 'tiburon98', 'accent95', 'equus', 'galloper', 'grace', 'espero', 'grandeurxg', 'minic', 'cv2', 'fiat500c', 'p205', 'a110c', 'sl300', 'p356', 'e30', 'bmw2002', 'p959', 'quattro', 'isetta', 'db5', 'etype', 'modelt', 'bronco70', 'ford32', 'crownvic', 'belair', 'impala67', 'c10', 'fury', 'eldorado', 'citroends', 'gto250', 'e190', 'jagmk2', 'countach', 'corvettec2', 'corvettec3', 'camaro69', 'renault5', 'mustang65', 'lemans', 'prince', 'supersalon', 'nubira', 'avella', 'sephia', 'potentia', 'concord', 'nexia', 'cobra', 'cosmo', 'delorean', 'gc8', 'gnx', 'lada', 'niva', 'p1800', 'trabant', 'z240', 'rexton', 'visto', 'carnival99', 'opirus', 'bongo99', 'besta', 'topic', 'combi', 'chairman', 'korando', 'esprit', 'seven', 'landy', 'willys', 'hummerh1', 'stratos', 'giulia', 'c3', 'granturismo', 'octavia', 'fabia', 'formentor', 'chery', 'geely', 'hongqi', 'nio', 'smart', 'zeekr', 'vinfast', 'nano', 'punch', 'thar', 'atom', 'ptcruiser', 'lykan', 'studebaker', 'carry', 'hudson', 'packard', 'dmax', 'xbow', 'gv60', 'g90', 'nvision', 'challenger70', 's13', 'beat', 'uaz', 'maluch', 'multipla', 'multipla600', 'grandeur86', 'grandeur92', 'sonatalf', 'elantra90', 'avante95', 'verna99', 'accentrb', 'scoupe', 'marcia', 'dynasty', 'santafe00', 'santafecm', 'tucsonix', 'terracan', 'trajet', 'santamo', 'lavita', 'veracruz', 'palisade', 'venue', 'santacruz', 'atos', 'i30fd', 'i10', 'i20', 'ioniqhev', 'starex', 'porter96', 'porter2', 'libero', 'genesiscoupe', 'pony', 'capital', 'credos', 'enterprise', 'sephia2', 'shuma', 'spectra', 'carens99', 'carens02', 'carens06', 'carens13', 'carnival2', 'carnivalvq', 'carnivalka4', 'rio', 'pride05', 'pride11', 'forte', 'k3yd', 'k3bd', 'k4', 'ev4', 'ev5', 'pv5', 'lotze', 'lotze2', 'k5tf', 'k9rj', 'km420', 'corvettec1', 'corvettec4', 'corvettec5', 'camaro78', 'camaro85', 'camaro10', 'camaro19', 'camarozl1', 'impala63', 'elcamino', 'chevelle68', 'chevelle70', 'malibu65', 'malibu82', 'chevy3100', 'blazerk5', 'montecarlo', 'chevette', 'opala', 'chevy28', 'mohave08', 'mohave20', 'sorento02', 'sorentor', 'sorentor2', 'sportage93', 'sportage04', 'sportager', 'sportage26', 'ray12', 'bongofr', 'bongo3', 'pregio', 'joice', 'stonic', 'sonet', 'syros', 'lumina92', 'astro', 'cavalier', 'cobalt', 'cruze', 'malibu98', 'malibu09', 'traverse', 'venture', 'onix', 'menlo', 'kona18', 'kona21', 'konasx2', 'cybertruck', 'r3', 'mt07', 'r6', 'r1', 's1000r', 'zx10r', 'v4', 'gsxr', 'cbr600', 'iron883', 'lambretta', 'nmax', 'vespa', 'exc450', 'nightrod', 'monster', 'zx6r', 'z1000', 'africa', 'cub', 'pcx', 'cbr1000'];

registerGame('seorabeol-gp', {
  title: '그랑프리',
  minPlayers: 1,
  maxPlayers: 8,
  reset(room) {
    if (!room.gp) room.gp = { course: 'grand', season: 'spring', time: 'sunset', wet: 0, level: 1, fill: 1 };
    room.gp.seed = 0;
    room.gp.results = null;
  },
  config(room, req) {
    for (const k of Object.keys(GP_OPTS)) if (req[k] !== undefined && GP_OPTS[k].indexOf(req[k]) >= 0) room.gp[k] = req[k];
  },
  start(room) {
    room.gp.seed = 1 + Math.floor(Math.random() * 1e9);
    room.status = 'playing';
    pushEvent(room, { type: 'start' });
  },
  act(room, seat, req) {
    if (req.action !== 'car') fail('경주는 실시간 연결로 해요.');
    const p = room.players[seat];
    if (GP_CARS.indexOf(req.car) >= 0) p.car = req.car;
    if (/^#[0-9a-f]{6}$/.test(req.color || '')) p.color = req.color;
    if ([0, 1, 2].indexOf(req.stripe) >= 0) p.stripe = req.stripe;
  },
  actor() {
    return -1;
  },
  botMove() {},
  playerView(room, p) {
    return { car: p.car || GP_CARS[0], color: p.color || '#b3121c', stripe: p.stripe || 0, left: !!p.left };
  },
  view(room) {
    return { gp: room.gp };
  },
});
