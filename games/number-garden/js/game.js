// 숫자 블록 정원 — 서버 상태를 받아 3D 판과 3D 내 받침대를 그리고, 턴 동안의 임시 배치를 만들어 보냄
// 조작(3D에서 바로): 타일을 끌어 세트·빈 펠트(새 세트)·받침대에 놓기. 또는 톡 골라서(여러 개) 놓을 곳을 톡.
// 턴 동안의 배치는 이 화면에서만 바뀌고, '턴 끝내기' 때 { board, played } 를 한 번에 보내 서버가 검사함
import { $, esc, banner, toast, modal, confetti } from '../../../shared/ui-core.js';
import { OfflineTable } from '../../../shared/offline-table.js';
import { analyzeSet, orderSet, jokerValues, sortTiles, kindOf, tileName, FIRST_MELD, handScore } from './rules.js';
import { faceUrl, backUrl, TILE_RATIO } from './cards.js';

const DRAG_LIFT_PX = 64; // 휴대폰: 끄는 타일을 손가락 위로 띄워 보여 줌

const setKey = (s) => s.slice().sort((a, b) => a - b).join(',');

/** 🪑 오프라인 테이블 모드 화면 설정 (서버 구성품: server/games/number-garden.js의 offline) */
const OFFLINE_CFG = {
  zones: [{ id: 'table', name: '판', kind: 'rows' }],
  actions: { draw: true, play: true, move: true, take: true },
  cardImg: (c) => faceUrl(Number(c)),
  backImg: () => backUrl(),
  tips: '한 줄 = 세트 하나 · 첫 등록 30점과 세트 확인은 말로! 판에서 가져오기는 정직하게',
  cardRatio: TILE_RATIO,
};

export class GardenGame {
  constructor(stage, lobby, shell, audio) {
    this.stage = stage;
    this.lobby = lobby;
    this.shell = shell;
    this.audio = audio;
    this.state = null;
    this.work = null;
    this.sel = [];
    this.queue = [];
    this.busy = false;
    this.seenSeq = 0;
    this.mode = null;
    this.sortMode = shell.store.load('sort', 'color');
    this.drag = null;
    this.tutorialEnd = null;
    this.labelFn = () => this.placeLabels();
    this.stage.onReflow = () => this.syncStage({ instant: true });
    this.stage.onLayout = () => this.placeSpots();
    window.addEventListener('resize', () => this.mode && this.mode !== 'offline' && requestAnimationFrame(() => this.fitSafe()));
    // 드래그 중에는 화면 스크롤 막기 (터치)
    document.addEventListener(
      'touchmove',
      (e) => {
        if (this.drag && this.drag.on) e.preventDefault();
      },
      { passive: false },
    );
    window.addEventListener('pointermove', (e) => this.dragMove(e));
    window.addEventListener('pointerup', (e) => this.dragEnd(e));
    window.addEventListener('pointercancel', () => this.dragCancel());
  }

  get me() {
    return this.state ? this.state.mySeat : -1;
  }

  // ---------- 화면 만들기 ----------
  enter(mode) {
    this.mode = mode;
    this.epoch = (this.epoch || 0) + 1; // 이전 연출·끝 화면 기다림은 버림
    this.busy = false;
    this.queue = [];
    this.shell.enterHud();
    this.stage.setTitleMode(false);
    this.ot = null;
    this.work = null;
    this.sel = [];
    this.seenSeq = 0;
    this.endShown = false;
    this.stage.clearBoard();
    if (mode === 'offline') {
      $('#hud-body').innerHTML = '';
      this.ot = new OfflineTable({ root: $('#hud-body'), lobby: this.lobby, cfg: { ...OFFLINE_CFG, onLog: () => this.audio.place() }, audio: this.audio });
      return;
    }
    $('#hud-body').innerHTML = `
      <div class="ng-top">
        <ul class="ng-players" id="ng-players" aria-label="참가자"></ul>
      </div>
      <div class="ng-spot" id="ng-board" aria-hidden="true"></div>
      <div class="ng-spot" id="ng-hand" aria-hidden="true"></div>
      <div class="ng-jvs" id="ng-jvs" aria-hidden="true"></div>
      <div class="ng-rail" id="ng-rail">
        <div class="ng-sorts" role="group" aria-label="받침대 정렬">
          <button class="ng-rbtn ng-sortbtn" data-sort="color" title="색별로 이어지는 숫자순 (789)" aria-label="색별 숫자순 정렬">789</button>
          <button class="ng-rbtn ng-sortbtn" data-sort="num" title="같은 숫자끼리 (777)" aria-label="같은 숫자끼리 정렬">777</button>
        </div>
        <button class="ng-rbtn ng-drawbtn" id="ng-draw" aria-label="한 장 뽑고 넘기기"><span class="plus" aria-hidden="true">＋</span><span class="pool"><b class="ti" aria-hidden="true"></b><span id="ng-pool"></span></span></button>
      </div>
      <div class="k-bottom ng-bottom" id="ng-bottom">
        <div class="ng-status" id="ng-status" role="status"></div>
        <div class="k-actions ng-actions">
          <button class="btn small" id="ng-undo">↩️ 되돌리기</button>
          <button class="btn small primary" id="ng-end">✔ 턴 끝내기</button>
        </div>
      </div>`;
    const body = $('#hud-body');
    body.classList.toggle('ng-watch', mode === 'watch');
    this.stage.s.container.onpointerdown = (e) => this.pDown(e);
    this.stage.s.container.oncontextmenu = (e) => e.preventDefault();
    $('#ng-rail').querySelectorAll('[data-sort]').forEach(
      (b) =>
        (b.onclick = () => {
          this.sortMode = b.dataset.sort;
          this.shell.store.save('sort', this.sortMode);
          this.render();
        }),
    );
    $('#ng-undo').onclick = () => this.undo();
    $('#ng-draw').onclick = () => this.drawPass();
    $('#ng-end').onclick = () => this.endTurn();
    this.stage.s.frame.add(this.labelFn);
    // 아래 받침대 높이만큼 판 영역을 줄임
    const bottom = $('#ng-bottom');
    const fit = () => {
      body.style.setProperty('--ng-bh', bottom.hidden ? '0px' : bottom.offsetHeight + 'px');
      requestAnimationFrame(() => this.fitSafe());
    };
    this.ro?.disconnect();
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    this.ro?.observe(bottom);
    this.ro?.observe($('#ng-players'));
    fit();
  }

  exit() {
    this.mode = null;
    this.epoch = (this.epoch || 0) + 1;
    this.busy = false;
    this.state = null;
    this.work = null;
    this.sel = [];
    this.queue = [];
    this.ot = null;
    this.tutorialEnd = null;
    this.dragCancel();
    this.stage.s.container.onpointerdown = null;
    this.stage.setSafe(null);
    this.stage.s.frame.delete(this.labelFn);
    this.ro?.disconnect();
    this.ro = null;
    this.stage.clearBoard();
    $('#labels').innerHTML = '';
    const body = $('#hud-body');
    if (body) {
      body.onclick = body.onpointerdown = body.oncontextmenu = null;
      body.classList.remove('ng-watch');
    }
  }

  // ---------- 상태 받기 ----------
  onState(s, first) {
    const wantMode = s.mode === 'offline' ? 'offline' : s.mySeat < 0 ? 'watch' : this.lobby.local ? 'practice' : 'online';
    if (first || wantMode !== this.mode) this.enter(wantMode);
    if (this.mode === 'offline') {
      this.state = s;
      this.ot.render(s);
      if (s.ot) {
        this.stage.setSeats(s.players.length, s.mySeat);
        this.stage.setCounts(s.ot.hands.map((h) => h.length));
        this.stage.setPool(s.ot.drawCount);
      }
      return;
    }
    this.queue.push(s);
    this.pump();
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    const epoch = this.epoch;
    const stale = () => epoch !== this.epoch;
    try {
      while (this.queue.length) {
        const s = this.queue.shift();
        if (!this.mode) break;
        const prev = this.state;
        this.state = s;
        const ng = s.ng;
        if (!ng) {
          this.render();
          continue;
        }
        this.stage.setSeats(s.players.length, s.mySeat);
        const evs = (s.events || []).filter((e) => e.seq > this.seenSeq);
        const firstSync = !prev || !prev.ng || !this.seenSeq;
        this.seenSeq = Math.max(this.seenSeq, ...(s.events || []).map((e) => e.seq || 0));
        const wasMine = !!this.work;
        this.syncWork();
        if (firstSync || evs.some((e) => e.type === 'start')) {
          if (evs.some((e) => e.type === 'start')) this.endShown = false;
          this.stage.clearBoard();
          await this.syncStage({ instant: true });
          if (stale()) return;
        } else {
          const anims = [];
          let from = -1;
          for (const e of evs) {
            const p = s.players[e.seat];
            if (e.type === 'draw') {
              anims.push(this.stage.drawFly(e.seat));
              if (e.seat !== this.me) this.audio.draw();
            } else if (e.type === 'pass') {
              toast(`${p.emoji} ${p.name}: 낼 게 없어서 넘겼어요`);
            } else if (e.type === 'play') {
              from = e.seat;
              if (e.seat !== this.me) {
                this.audio.place();
                setTimeout(() => this.audio.setDone(), 250);
                if (e.firstMeld) toast(`🌸 ${p.name} 첫 등록! (${e.meld}점)`, 2200);
              }
            }
          }
          anims.push(this.syncStage({ fromSeat: from }));
          await Promise.all(anims);
          if (stale()) return;
        }
        this.stage.setCounts(ng.counts);
        this.stage.setPool(ng.pool);
        if (this.work && !wasMine && !firstSync) {
          this.audio.myTurn();
        }
        this.render();
        if (s.status === 'finished' && !this.endShown) {
          this.endShown = true;
          await this.showEnd(s);
          if (stale()) return;
        }
      }
    } finally {
      if (!stale()) this.busy = false;
    }
  }

  isMyTurn() {
    const s = this.state;
    return !!(s && s.ng && s.status === 'playing' && !s.ng.over && s.mySeat >= 0 && s.ng.turn === s.mySeat);
  }

  /** 내 차례가 시작되면 턴 시작 상태를 저장하고 임시 배치를 만듦 */
  syncWork() {
    const ng = this.state.ng;
    if (!this.isMyTurn()) {
      this.work = null;
      this.sel = [];
      return;
    }
    if (this.work && this.work.turnNo === ng.turnNo) return;
    this.work = {
      turnNo: ng.turnNo,
      startBoard: ng.board.map((x) => x.slice()),
      startHand: ng.hand.slice(),
      startKeys: new Set(ng.board.map(setKey)),
      board: ng.board.map((x) => x.slice()),
      hand: ng.hand.slice(),
      played: new Set(),
    };
    this.sel = [];
  }

  displayBoard() {
    return this.work ? this.work.board : this.state && this.state.ng ? this.state.ng.board : [];
  }
  displayHand() {
    const h = this.work ? this.work.hand : this.state && this.state.ng ? this.state.ng.hand : [];
    return sortTiles(h, this.sortMode);
  }

  /** 지금 배치 검사: 고칠 줄 수, 첫 등록 점수, 판 보존 여부 */
  analysis() {
    const w = this.work;
    const ng = this.state.ng;
    const opened = ng.opened[this.me];
    let bad = 0;
    let meld = 0;
    const keys = {};
    for (const set of w.board) {
      const a = analyzeSet(set);
      if (!a.ok) bad++;
      else if (set.every((id) => w.played.has(id))) meld += a.value;
      const k = setKey(set);
      keys[k] = (keys[k] || 0) + 1;
    }
    let intact = true;
    for (const set of w.startBoard) {
      const k = setKey(set);
      if (keys[k] > 0) keys[k]--;
      else intact = false;
    }
    const played = w.played.size;
    let reason = '';
    if (!played) reason = '손에서 1개 이상 판에 놓아야 해요. 낼 게 없으면 ‘뽑고 넘기기’!';
    else if (bad) reason = `빨간 줄 ${bad}개를 고쳐 주세요. (세트는 3개 이상)`;
    else if (!opened && !intact) reason = '첫 등록 전에는 판의 세트를 건드릴 수 없어요. 되돌리기를 눌러 보세요.';
    else if (!opened && meld < FIRST_MELD) reason = `첫 등록은 내 패만으로 ${FIRST_MELD}점 이상! (지금 ${meld}점)`;
    return { bad, meld, intact, played, opened, canEnd: !reason, reason };
  }

  // ---------- 그리기 ----------
  render() {
    const s = this.state;
    if (!s || this.mode === 'offline' || !$('#ng-board')) return;
    const ng = s.ng;
    if (!ng) {
      $('#ng-bottom').hidden = true;
      toast('방장이 게임을 시작하길 기다리는 중…');
      $('#ng-rail').hidden = true;
      return;
    }
    $('#hud-round').textContent = `${ng.turnNo}번째 차례 · 더미 ${ng.pool}장`;
    this.renderPlayers();
    this.renderHand();
    this.syncStage();
    this.renderLabels();
    this.stage.setTurn(s.ng.over ? -1 : s.ng.turn);
  }

  renderPlayers() {
    const s = this.state;
    const ng = s.ng;
    $('#ng-players').innerHTML = s.players
      .map(
        (p, i) => `<li class="ng-chip${i === ng.turn && !ng.over ? ' turn' : ''}${i === this.me ? ' me' : ''}">
          <span class="av av${i % 4}${i === ng.turn && !ng.over ? ` is-turn${i === this.me ? ' is-mine' : ''}` : ''}" aria-hidden="true">${p.emoji}<i class="op" title="${ng.opened[i] ? '첫 등록 함' : '아직 첫 등록 전'}">${ng.opened[i] ? '🌸' : '🌱'}</i></span>
          <span class="nm">${esc(p.name)}${i === this.me ? ' (나)' : ''}${p.away ? ' 💤' : ''}</span>
          <span class="ct" title="남은 타일" aria-label="남은 타일 ${ng.counts[i]}개"><b class="ti" aria-hidden="true"></b>${ng.counts[i]}</span></li>`,
      )
      .join('');
  }

  /** 판·받침대를 3D에 맞추기 (이번에 바뀐 맞는 줄은 초록, 틀린 줄은 빨간 점선 받침) */
  syncStage(opts = {}) {
    const s = this.state;
    if (!s || !s.ng || this.mode === 'offline' || !this.mode) return Promise.resolve();
    const board = this.displayBoard();
    const w = this.work;
    const states = board.map((set) => {
      if (!w) return 'idle';
      if (!analyzeSet(set).ok) return 'bad';
      return w.startKeys.has(setKey(set)) ? 'idle' : 'good';
    });
    this.renderJokers(board);
    return this.stage.sync({
      board,
      hand: this.me >= 0 ? this.displayHand() : [],
      sel: this.sel,
      played: w ? w.played : new Set(),
      states,
      editing: !!w,
      ...opts,
    });
  }

  /** 새싹이 대신하는 숫자 배지 (3D 타일 위에 작게) */
  renderJokers(board) {
    const box = $('#ng-jvs');
    if (!box) return;
    const items = [];
    for (const set of board) {
      const jv = jokerValues(set);
      for (const id of set) if (jv[id] != null) items.push(`<i data-id="${id}">${jv[id]}</i>`);
    }
    box.innerHTML = items.join('');
  }

  /** HUD가 덮지 않는 화면 사각형을 3D 카메라에 알려 줌 */
  fitSafe() {
    if (!$('#ng-bottom')) return;
    const W = innerWidth;
    const H = innerHeight;
    const vis = (el) => el && !el.hidden && el.getClientRects().length && getComputedStyle(el).display !== 'none';
    const rect = (sel) => {
      const el = document.querySelector(sel);
      return vis(el) ? el.getBoundingClientRect() : null;
    };
    let l = 8;
    let t = 8;
    let r = W - 8;
    let b = H - 8;
    const top = document.querySelector('.hud-top');
    if (top) t = Math.max(t, top.getBoundingClientRect().bottom + 2);
    const players = rect('.ng-top');
    const rail = rect('#ng-rail');
    const bottom = rect('#ng-bottom');
    const bubble = rect('.tut-bubble');
    if (bottom) b = Math.min(b, bottom.top - 4);
    const portrait = H > W && W <= 760;
    if (portrait) {
      if (players) t = Math.max(t, players.bottom + 4);
      if (rail) b = Math.min(b, rail.top - 4);
    } else {
      if (players) l = Math.max(l, players.right + 6);
      if (rail) r = Math.min(r, rail.left - 6);
    }
    if (bubble && bubble.bottom < H * 0.6) t = Math.max(t, bubble.bottom + 6);
    this.stage.setSafe({ l, t, r, b });
  }

  /** 튜토리얼 강조용 자리표(보이지 않는 상자)를 3D 판·받침대 위에 맞춤 */
  placeSpots() {
    const L = this.stage.L;
    const put = (el, r) => {
      if (!el) return;
      el.hidden = !r;
      if (!r) return;
      Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    };
    put($('#ng-board'), L && this.stage.screenRect(L.boardRect));
    put($('#ng-hand'), L && L.rack && this.stage.screenRect(L.rack, 0.5));
  }

  renderHand() {
    const s = this.state;
    const ng = s.ng;
    const bottom = $('#ng-bottom');
    if (this.me < 0) {
      bottom.hidden = true;
      $('#ng-rail').hidden = true;
      return;
    }
    bottom.hidden = false;
    $('#ng-rail').hidden = false;
    $('#ng-rail').querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sort === this.sortMode)));
    $('#ng-pool').textContent = ng.pool;
    const mine = !!this.work;
    const st = $('#ng-status');
    const drawBtn = $('#ng-draw');
    const endBtn = $('#ng-end');
    const undoBtn = $('#ng-undo');
    drawBtn.title = ng.pool > 0 ? '한 장 뽑고 넘기기' : '넘기기';
    drawBtn.setAttribute('aria-label', drawBtn.title);
    drawBtn.querySelector('.plus').textContent = ng.pool > 0 ? '＋' : '⏭';
    if (!mine) {
      const tp = s.players[ng.turn];
      st.innerHTML = ng.over ? '🏁 게임 끝!' : `${tp.emoji} <b>${esc(tp.name)}</b> 차례… <small>내 점수 ${handScore(ng.hand)}점</small>`;
      st.className = 'ng-status';
      [drawBtn, endBtn, undoBtn].forEach((b) => b.classList.add('is-off'));
      return;
    }
    const a = this.analysis();
    drawBtn.classList.remove('is-off');
    undoBtn.classList.toggle('is-off', !a.played && !this.movedBoard());
    endBtn.classList.toggle('is-off', !a.canEnd);
    let txt;
    if (!a.opened) txt = `🌸 첫 등록 <b class="${a.meld >= FIRST_MELD ? 'ok' : ''}">${a.meld}</b> / ${FIRST_MELD}점`;
    else txt = `🌼 이번 턴 <b>${a.played}</b>개 냄`;
    if (a.bad) txt += ` · <span class="warn">빨간 줄 ${a.bad}개</span>`;
    else if (!a.opened && !a.intact) txt += ' · <span class="warn">판의 세트는 아직 못 건드려요</span>';
    else if (a.canEnd) txt += ' · <span class="ok">턴 끝내기 가능!</span>';
    else if (!a.played) txt += this.sel.length ? ' · 놓을 곳을 톡 하세요' : ' · 타일을 끌거나 톡 골라요';
    st.innerHTML = `<span class="me-turn">내 차례</span> ${txt}`;
    st.className = 'ng-status mine';
  }

  movedBoard() {
    const w = this.work;
    return w.board.length !== w.startBoard.length || w.board.some((s) => !w.startKeys.has(setKey(s)));
  }

  renderLabels() {
    const s = this.state;
    const box = $('#labels');
    if (!s || !s.ng) return (box.innerHTML = '');
    const ng = s.ng;
    box.innerHTML = s.players
      .map((p, i) =>
        i === this.me
          ? ''
          : `<div class="seat-label${i === ng.turn && !ng.over ? ' turn is-turn' : ''}" data-seat="${i}"><span class="avatar">${p.emoji}</span><span><span class="name">${esc(p.name)}</span><span class="meta">🀫 ${ng.counts[i]} · ${ng.opened[i] ? '🌸 등록' : '🌱 등록 전'}</span></span></div>`,
      )
      .join('');
    this.placeLabels();
  }

  placeLabels() {
    document.querySelectorAll('#ng-jvs i').forEach((el) => {
      const m = this.stage.tiles.get(Number(el.dataset.id));
      if (!m) return;
      const p = this.stage.s.project(m.position);
      el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    });
    if (this.stage.L) this.placeSpots();
    document.querySelectorAll('#labels .seat-label').forEach((el) => {
      const p = this.stage.s.project(this.stage.seatAnchor(Number(el.dataset.seat), 1.2));
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
    });
  }

  // ---------- 조작 ----------
  canPick(id, quiet = false) {
    const w = this.work;
    if (!w) {
      if (!quiet) toast(this.me < 0 ? '보기만 하는 화면이에요.' : '내 차례에 옮길 수 있어요.');
      return false;
    }
    if (w.hand.includes(id) || w.played.has(id)) return true;
    if (!this.state.ng.opened[this.me]) {
      if (!quiet) {
        this.audio.error();
        toast('첫 등록 전에는 판의 타일을 옮길 수 없어요. (이번에 낸 타일은 괜찮아요)', 2400);
      }
      return false;
    }
    return true;
  }

  setOf(id) {
    return this.work ? this.work.board.findIndex((s) => s.includes(id)) : -1;
  }

  /** 톡: 타일이면 고르기/풀기(손에서 고른 게 있으면 그 타일의 줄에 놓기), 빈 곳이면 고른 타일을 거기에 놓기 */
  tap(id, cx, cy) {
    if (id != null) {
      if (this.sel.includes(id)) {
        this.sel = this.sel.filter((x) => x !== id);
        this.audio.pick();
        return this.render();
      }
      const onBoard = this.setOf(id) >= 0;
      if (onBoard && this.sel.length && this.sel.some((x) => this.work && this.work.hand.includes(x))) return this.dropTo(this.setOf(id));
      if (!this.canPick(id)) return;
      this.sel.push(id);
      this.audio.pick();
      return this.render();
    }
    if (!this.sel.length) return;
    const t = this.stage.targetAt(this.stage.ground(cx, cy));
    if (t) this.dropTo(this.targetKey(t));
  }

  targetKey(t) {
    return t.kind === 'hand' ? 'hand' : t.kind === 'new' ? 'new' : t.set;
  }

  /** 고른 타일을 target(줄 번호 / 'new' / 'hand')으로 옮기기 */
  dropTo(target, ids = this.sel.slice()) {
    const w = this.work;
    if (!w || !ids.length) return;
    if (target === 'hand') {
      if (ids.some((id) => !w.played.has(id) && !w.hand.includes(id))) {
        this.audio.error();
        toast('판에 있던 타일은 내 패로 가져올 수 없어요. 이번에 낸 타일만 되돌릴 수 있어요.', 2600);
        return;
      }
      if (ids.every((id) => w.hand.includes(id))) {
        this.sel = [];
        return this.render();
      }
    }
    if (typeof target === 'number' && (target < 0 || !w.board[target])) return;
    const gone = new Set(ids);
    const destBefore = typeof target === 'number' ? analyzeSet(w.board[target]).ok : false;
    w.hand = w.hand.filter((id) => !gone.has(id));
    w.board = w.board.map((s) => s.filter((id) => !gone.has(id)));
    let dest = null;
    if (target === 'hand') {
      ids.forEach((id) => {
        w.hand.push(id);
        w.played.delete(id);
      });
    } else {
      ids.forEach((id) => {
        if (w.startHand.includes(id)) w.played.add(id);
      });
      if (target === 'new') {
        dest = ids.slice();
        w.board.push(dest);
      } else {
        dest = w.board[target];
        dest.push(...ids);
      }
    }
    w.board = w.board.filter((s) => s.length);
    this.sel = [];
    if (dest && analyzeSet(dest).ok && !destBefore) this.audio.setDone();
    else this.audio.place(ids.length);
    if (navigator.vibrate) navigator.vibrate(8);
    this.render();
    this.syncStage();
  }

  undo() {
    const w = this.work;
    if (!w) return;
    w.board = w.startBoard.map((x) => x.slice());
    w.hand = w.startHand.slice();
    w.played = new Set();
    this.sel = [];
    this.audio.pick();
    this.render();
    this.syncStage();
  }

  async endTurn() {
    if (!this.work || this.sending) return;
    const a = this.analysis();
    if (!a.canEnd) {
      this.audio.error();
      return toast(a.reason, 2600);
    }
    const board = this.work.board.map((s) => orderSet(s));
    const played = [...this.work.played];
    if (this.tutorialEnd) return this.tutorialEnd(board, played);
    this.sending = true;
    const ok = await this.lobby.send('endTurn', { board, played });
    this.sending = false;
    if (ok) {
      this.audio.bloom();
      if (!a.opened) banner('🌸 첫 등록!');
    }
  }

  async drawPass() {
    if (!this.work || this.sending) return;
    if (this.tutorialEnd) return toast('튜토리얼에서는 직접 세트를 만들어 내 보세요!');
    if (this.work.played.size) {
      const go = await modal({
        title: '뽑고 넘길까요?',
        html: '<p>이번 턴에 놓은 타일은 모두 <b>되돌리고</b> 더미에서 1개 뽑아요.</p>',
        buttons: [
          { label: '계속 놓기', value: false },
          { label: '되돌리고 뽑기', value: true, primary: true },
        ],
      });
      if (!go || !this.work) return;
      this.undo();
    }
    this.sending = true;
    const ok = await this.lobby.send('draw');
    this.sending = false;
    if (ok) this.audio.draw();
  }

  // ---------- 3D 끌어 놓기 ----------
  pDown(e) {
    if (!this.state || !this.state.ng || !this.mode || this.mode === 'offline' || e.button > 0) return;
    const touch = e.pointerType !== 'mouse';
    const id = this.stage.pickTile(e.clientX, e.clientY, touch ? 34 : 8);
    this.drag = { id, x: e.clientX, y: e.clientY, on: false, touch, pid: e.pointerId };
  }

  beginDrag() {
    const d = this.drag;
    if (!d || d.on || d.id == null) return false;
    if (!this.sel.includes(d.id)) {
      if (!this.canPick(d.id, !this.work)) return false;
      this.sel = [d.id];
    }
    d.on = true;
    d.ids = this.sel.slice();
    this.stage.setDragging(d.ids);
    this.audio.pick();
    if (navigator.vibrate) navigator.vibrate(12);
    return true;
  }

  /** 놓을 수 있는 곳인지 (판에 원래 있던 타일은 내 받침대로 못 가져옴) */
  dropOk(t, ids) {
    if (!t || !this.work) return false;
    if (t.kind === 'hand') return ids.every((id) => this.work.played.has(id) || this.work.hand.includes(id));
    return true;
  }

  dragMove(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pid) return;
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < (d.touch ? 10 : 6)) return;
      if (!this.work || !this.beginDrag()) {
        this.drag = null;
        return;
      }
    }
    const py = e.clientY - (d.touch ? DRAG_LIFT_PX : 0);
    this.stage.dragTiles(d.ids, this.stage.ground(e.clientX, py, 1.0));
    const t = this.stage.targetAt(this.stage.ground(e.clientX, py, 0));
    d.t = t;
    d.ok = this.dropOk(t, d.ids);
    this.stage.showDrop(t && t.rect, d.ok);
  }

  dragEnd(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pid) return;
    this.drag = null;
    if (!d.on) {
      if (this.state && this.state.ng) this.tap(d.id, e.clientX, e.clientY);
      return;
    }
    this.stage.setDragging(null);
    this.stage.showDrop(null);
    if (d.ok) return this.dropTo(this.targetKey(d.t), d.ids);
    // 잘못된 자리: 원래 자리로 튀어 돌아감
    if (d.t && d.t.kind === 'hand') {
      this.audio.error();
      toast('판에 있던 타일은 내 받침대로 가져올 수 없어요.', 2200);
    }
    this.sel = [];
    this.render();
  }

  dragCancel() {
    if (this.drag && this.drag.on) {
      this.stage.setDragging(null);
      this.stage.showDrop(null);
      this.drag = null;
      this.render();
    }
    this.drag = null;
  }

  // ---------- 끝 ----------
  async showEnd(s) {
    const ng = s.ng;
    const w = ng.winner;
    const wp = s.players[w];
    const meWin = w === this.me;
    banner(`${wp.emoji} ${wp.name} 승리!`);
    if (meWin) {
      this.audio.win();
      confetti(3, ['#ff6b7a', '#ffd34d', '#6aa8ff', '#c08cff', '#7ee08a']);
      this.stage.celebrate();
    } else if (this.me >= 0) this.audio.lose();
    else this.audio.win();
    await new Promise((r) => setTimeout(r, 1300));
    if (this.state !== s) return;
    const order = s.players.map((p, i) => i).sort((a, b) => ng.scores[a] - ng.scores[b]);
    const emptied = ng.counts[w] === 0;
    const rows = order
      .map((i) => {
        const p = s.players[i];
        const tiles = (ng.hands ? ng.hands[i] : []).slice(0, 18).map((id) => `<img src="${faceUrl(kindOf(id))}" alt="">`).join('');
        return `<li class="${i === w ? 'win' : ''}"><span class="who">${i === w ? '🏆 ' : ''}${p.emoji} ${esc(p.name)}</span><b>${ng.scores[i]}점</b><div class="ng-left">${tiles || '<small>다 냈어요!</small>'}</div></li>`;
      })
      .join('');
    const host = s.hostId === s.me;
    const v = await modal({
      title: `${wp.emoji} ${wp.name} 승리!`,
      html: `<p class="note">${emptied ? '받침대의 타일을 모두 냈어요!' : '더미가 비고 아무도 못 내서, 남은 점수가 가장 적은 사람이 이겼어요.'} (새싹은 ${30}점)</p><ul class="ng-result">${rows}</ul>`,
      buttons: this.me < 0 ? [{ label: '확인', value: null, primary: true }] : [{ label: '메뉴로', value: 'menu' }, ...(host ? [{ label: '🔁 한 판 더', value: 'again', primary: true }] : [{ label: '방장을 기다릴게요', value: 'wait', primary: true }])],
    });
    if (v === 'menu') return this.onMenu?.();
    if (v === 'again') {
      try {
        await this.lobby.call('lobby', { code: this.lobby.code, pid: this.lobby.pid });
        await this.lobby.send('start');
      } catch (err) {
        toast(err.message);
      }
    }
  }

  // ---------- 튜토리얼: 서버 없이 화면만 ----------
  /** fake: { board, hand, opened(내 첫 등록 여부) }, onEnd(board, played) → 검사·다음 단계 */
  startLocal({ board, hand, opened, onEnd }) {
    if (this.mode !== 'tutorial') this.enter('tutorial');
    this.tutorialEnd = onEnd || null;
    this.seenSeq = 0;
    this.work = null;
    const s = {
      status: 'playing',
      mode: 'online',
      mySeat: 0,
      me: 'me',
      players: [
        { name: '나', emoji: '🙂' },
        { name: '꿀벌 봇', emoji: '🐝' },
      ],
      ng: { board, hand, counts: [hand.length, 14], opened: [!!opened, true], pool: 40, turn: onEnd ? 0 : 1, turnNo: Math.floor(Math.random() * 1e6), last: null, over: false },
      events: [],
    };
    this.state = s;
    this.stage.setSeats(2, 0);
    this.stage.setCounts(s.ng.counts);
    this.stage.setPool(40);
    this.syncWork();
    this.stage.clearBoard();
    this.render();
    this.syncStage({ instant: true });
    this.fitSafe();
  }
}
