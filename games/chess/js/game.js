// 체스 — 서버 상태(온라인·봇 연습·한 기기 2인)를 받아 그리고, 고른 수를 보냄
import { $, esc, banner, toast, modal, confetti, markTurn } from '../../../shared/ui-core.js';
import { COLOR_NAME, PIECE_NAME, REASON, colorOf } from './rules.js';

const GLYPH = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };

export class ChessGame {
  constructor(view, lobby, shell, audio) {
    this.view = view;
    this.lobby = lobby;
    this.shell = shell;
    this.audio = audio;
    this.state = null;
    this.board = null;
    this.sel = -1;
    this.busy = false;
    this.queue = [];
    this.mode = 'online';
  }

  enter(mode) {
    this.mode = mode;
    this.shell.enterHud();
    this.view.setTitleMode(false);
    $('#hud-body').innerHTML = `
      <div class="ch-chips">
        <div class="ch-chip" id="ch-top"></div>
        <div class="ch-chip" id="ch-bot"></div>
      </div>
      <div class="ch-side">
        <ol class="ch-log" id="ch-log"></ol>
        <button class="btn small" id="ch-resign">🏳️ 기권</button>
      </div>
      <div class="k-flag ch-flag" id="ch-flag" hidden></div>`;
    $('#ch-resign').addEventListener('click', () => this.resign());
    this.view.onCell = (i) => this.onCell(i);
  }

  exit() {
    this.state = null;
    this.board = null;
    this.queue = [];
    this.sel = -1;
    this.view.onCell = null;
    this.view.showSelection(-1);
    this.view.markLast(null);
    this.view.markCheck(-1);
  }

  /** 아래쪽(내 쪽) 색: 온라인·연습은 내 색, 한 기기는 백 */
  bottomColor() {
    const s = this.state;
    if (this.mode === 'hotseat' || !s || s.mySeat < 0) return 1;
    return s.mySeat + 1;
  }

  canMoveSeat() {
    const s = this.state;
    if (!s || !s.ch || s.ch.over || s.status !== 'playing') return -1;
    const seat = s.ch.turn - 1;
    if (this.mode === 'hotseat') return s.players[seat].bot ? -1 : seat;
    return seat === s.mySeat ? seat : -1;
  }

  onState(s, first) {
    if (first) this.enter(this.lobby.local ? (this.lobby.seatPids ? 'hotseat' : 'practice') : 'online');
    this.queue.push(s);
    this.pump();
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length) {
      const s = this.queue.shift();
      const prevMoves = this.state?.ch?.moves ?? -1;
      this.state = s;
      this.view.setFlip(this.bottomColor() === 2);
      if (!this.board || s.ch.moves === 0 || s.ch.moves !== prevMoves + 1 || !s.ch.last) {
        this.view.setBoard(s.ch.board);
      } else {
        this.sel = -1;
        this.view.showSelection(-1);
        const cap = s.ch.log[s.ch.log.length - 1] || '';
        await this.view.animateMove(s.ch.last.from, s.ch.last.to, s.ch.board, {
          place: () => this.audio.place(),
          capture: () => this.audio.capture(),
        });
        if (s.ch.check && !s.ch.over) {
          this.audio.check();
          banner('체크!');
        } else if (cap.includes('O-O')) toast('캐슬링!', 1400);
        else if (cap.includes('=')) toast('폰이 승진했어요!', 1600);
      }
      this.board = s.ch.board.slice();
      this.render();
      if (s.status === 'finished') await this.showEnd(s);
    }
    this.busy = false;
  }

  render() {
    const s = this.state;
    const ch = s.ch;
    const bottom = this.bottomColor();
    const chip = (color) => {
      const p = s.players[color - 1];
      const me = color - 1 === s.mySeat && this.mode !== 'hotseat';
      const caps = (ch.captured[color] || []).map((t) => GLYPH[t]).join('');
      return `<span class="pc ${color === 1 ? 'w' : 'b'}">♚</span><span class="nm">${p.emoji} ${esc(p.name)}${me ? ' (나)' : ''}</span><span class="caps">${caps}</span>`;
    };
    const topEl = $('#ch-top');
    const botEl = $('#ch-bot');
    topEl.innerHTML = chip(3 - bottom);
    botEl.innerHTML = chip(bottom);
    const mine = this.canMoveSeat();
    topEl.classList.toggle('turn', !ch.over && ch.turn === 3 - bottom);
    botEl.classList.toggle('turn', !ch.over && ch.turn === bottom);
    markTurn(topEl, !ch.over && ch.turn === 3 - bottom, mine === 2 - bottom);
    markTurn(botEl, !ch.over && ch.turn === bottom, mine === bottom - 1);
    // 기보
    const log = ch.log;
    const start = ch.moves - log.length;
    let html = '';
    for (let k = 0; k < log.length; k++) {
      const n = start + k;
      if (n % 2 === 0) html += `<li><b>${n / 2 + 1}.</b> ${esc(log[k])}`;
      else html += ` ${esc(log[k])}</li>`;
    }
    $('#ch-log').innerHTML = html;
    $('#ch-log').scrollTop = 1e6;
    // 표시
    this.view.markLast(ch.last);
    const kIdx = ch.check ? ch.board.indexOf(ch.turn === 1 ? 'K' : 'k') : -1;
    this.view.markCheck(kIdx);
    this.view.selectable = new Set(mine >= 0 ? ch.legal.map((m) => m[0]) : []);
    if (this.sel >= 0 && mine < 0) this.sel = -1;
    this.showSel();
    $('#ch-resign').hidden = ch.over || (this.mode !== 'hotseat' && s.mySeat < 0);
    const flag = $('#ch-flag');
    const turnP = s.players[ch.turn - 1];
    flag.hidden = ch.over;
    const who = this.mode === 'hotseat' ? `${ch.turn === 1 ? '⚪' : '⚫'} ${turnP.name} 차례` : mine >= 0 ? `내 차례 (${COLOR_NAME[ch.turn]})` : `${turnP.emoji} ${turnP.name} 생각 중…`;
    flag.textContent = who + (mine >= 0 ? (ch.check ? ' · 체크! 킹을 지켜요' : ' · 움직일 말을 누르세요') : '');
    $('#hud-round').textContent = `${Math.floor(ch.moves / 2) + 1}번째 수`;
  }

  showSel() {
    const ch = this.state.ch;
    if (this.sel < 0) return this.view.showSelection(-1);
    const seen = new Set();
    const targets = [];
    for (const [f, t] of ch.legal)
      if (f === this.sel && !seen.has(t)) {
        seen.add(t);
        targets.push({ to: t, cap: !!ch.board[t] });
      }
    this.view.showSelection(this.sel, targets);
  }

  async onCell(i) {
    const seat = this.canMoveSeat();
    if (seat < 0 || this.busy) return;
    const ch = this.state.ch;
    const color = seat + 1;
    if (this.sel >= 0) {
      const moves = ch.legal.filter((m) => m[0] === this.sel && m[1] === i);
      if (moves.length) {
        let promo = '';
        if (moves.length > 1) {
          promo = await modal({
            title: '폰 승진',
            html: '<p>무엇으로 바꿀까요?</p>',
            buttons: ['q', 'r', 'b', 'n'].map((t) => ({ label: `${GLYPH[t]} ${PIECE_NAME[t]}`, value: t, primary: t === 'q' })),
          });
          if (!promo) return;
        }
        const from = this.sel;
        this.sel = -1;
        this.view.showSelection(-1);
        const payload = { from, to: i, promo };
        if (this.mode === 'hotseat') payload.pid = this.lobby.seatPids[seat];
        const ok = await this.lobby.send('move', payload);
        if (!ok) this.render();
        return;
      }
    }
    if (colorOf(ch.board[i]) === color) {
      if (!ch.legal.some((m) => m[0] === i)) {
        this.audio.error();
        this.sel = -1;
        this.showSel();
        return toast(ch.check ? '체크를 막을 수 있는 말만 움직일 수 있어요.' : '그 말은 지금 움직일 곳이 없어요.');
      }
      this.sel = this.sel === i ? -1 : i;
      this.audio.select();
      return this.showSel();
    }
    if (this.sel >= 0) {
      this.audio.error();
      toast('초록 점이 있는 칸으로만 갈 수 있어요.');
    }
  }

  async resign() {
    const seat = this.mode === 'hotseat' ? this.state.ch.turn - 1 : this.state.mySeat;
    if (seat < 0) return;
    const v = await modal({
      title: '🏳️ 기권',
      html: `<p>${this.mode === 'hotseat' ? esc(this.state.players[seat].name) + '이(가) ' : ''}기권하면 상대가 이겨요. 정말 기권할까요?</p>`,
      buttons: [
        { label: '계속 두기', value: null, primary: true },
        { label: '기권', value: 'yes' },
      ],
    });
    if (v !== 'yes') return;
    const payload = this.mode === 'hotseat' ? { pid: this.lobby.seatPids[seat] } : {};
    await this.lobby.send('resign', payload);
  }

  async showEnd(s) {
    const ch = s.ch;
    const w = ch.winner;
    const meWin = this.mode !== 'hotseat' && w && w - 1 === s.mySeat;
    banner(w ? `${COLOR_NAME[w]} 승리!` : '무승부!');
    if (meWin || (this.mode === 'hotseat' && w)) {
      this.audio.win();
      confetti();
      this.view.celebrate();
    } else if (w) this.audio.lose();
    await new Promise((r) => setTimeout(r, 1300));
    if (this.state !== s) return;
    const host = s.hostId === s.me || this.mode !== 'online';
    const v = await modal({
      title: w ? `${s.players[w - 1].emoji} ${esc(s.players[w - 1].name)} 승리!` : '무승부',
      html: `<p class="ch-reason">${REASON[ch.reason] || ''}</p><p class="note">${ch.moves}수 만에 끝났어요.</p>`,
      buttons: [{ label: '메뉴로', value: 'menu' }, ...(host ? [{ label: '🔁 한 판 더', value: 'again', primary: true }] : [{ label: '방장을 기다릴게요', value: 'wait', primary: true }])],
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
}
