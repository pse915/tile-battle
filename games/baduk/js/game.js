// 바둑 — 서버 상태를 받아 그리고, 둘 곳·쉼·기권·사석 표시·계가 확인을 보냄
import { $, esc, banner, toast, modal, confetti, markTurn } from '../../../shared/ui-core.js';
import { COLOR_NAME, KOMI } from './rules.js';

export class BadukGame {
  constructor(view, lobby, shell, audio) {
    this.view = view;
    this.lobby = lobby;
    this.shell = shell;
    this.audio = audio;
    this.state = null;
    this.busy = false;
    this.queue = [];
    this.mode = 'online';
  }

  enter(mode) {
    this.mode = mode;
    this.shell.enterHud();
    this.view.setTitleMode(false);
    $('#hud-body').innerHTML = `
      <div class="bd-chips">
        <div class="bd-chip black" id="bd-p1"></div>
        <div class="bd-chip white" id="bd-p2"></div>
      </div>
      <div class="bd-bar" id="bd-bar">
        <button class="btn" id="bd-pass">✋ 쉼</button>
        <button class="btn" id="bd-resign">🏳️ 기권</button>
        <button class="btn primary" id="bd-agree" hidden>✅ 계가 확인</button>
        <button class="btn" id="bd-resume" hidden>↩️ 계속 두기</button>
      </div>
      <div class="bd-score" id="bd-score" hidden></div>
      <div class="k-flag bd-flag" id="bd-flag" hidden></div>`;
    $('#bd-pass').addEventListener('click', () => this.pass());
    $('#bd-resign').addEventListener('click', () => this.resign());
    $('#bd-agree').addEventListener('click', () => this.send('agree'));
    $('#bd-resume').addEventListener('click', () => this.send('resume'));
    this.view.onPoint = (i) => this.onPoint(i);
  }

  exit() {
    this.state = null;
    this.queue = [];
    this.view.onPoint = null;
    this.view.setGhostColor(null);
    this.view.showArea(null);
    this.view.markKo(-1);
  }

  /** 지금 이 화면에서 둘 수 있는 자리 */
  canMoveSeat() {
    const s = this.state;
    if (!s || !s.bd || s.bd.over || s.status !== 'playing' || s.bd.phase !== 'play') return -1;
    const seat = s.bd.turn - 1;
    if (this.mode === 'hotseat') return s.players[seat].bot ? -1 : seat;
    return seat === s.mySeat ? seat : -1;
  }

  /** 사석 정리·확인을 할 수 있는 자리 (한 기기는 아직 확인 안 한 사람) */
  scoreSeat() {
    const s = this.state;
    if (!s || !s.bd || s.bd.phase !== 'score') return -1;
    if (this.mode === 'hotseat') {
      for (let i = 0; i < 2; i++) if (!s.bd.agree[i + 1] && !s.players[i].bot) return i;
      return -1;
    }
    return s.mySeat;
  }

  pidFor(seat) {
    return this.mode === 'hotseat' ? { pid: this.lobby.seatPids[seat] } : {};
  }

  async send(action, extra = {}) {
    const seat = action === 'agree' || action === 'resume' || action === 'dead' ? this.scoreSeat() : this.canMoveSeat();
    if (seat < 0) return false;
    const ok = await this.lobby.send(action, { ...extra, ...this.pidFor(seat) });
    if (!ok) this.render();
    return ok;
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
      const prev = this.state?.bd;
      this.state = s;
      const bd = s.bd;
      this.view.setSize(bd.n);
      if (!prev || bd.moves === 0 || bd.moves !== prev.moves + 1 || prev.n !== bd.n) {
        this.view.setBoard(bd.board, bd.last, bd.dead);
      } else if (bd.last >= 0) {
        const captured = [];
        bd.board.forEach((v, i) => prev.board[i] && !v && captured.push(i));
        await this.view.animatePlace(bd.last, bd.board[bd.last], captured, bd.board, {
          place: () => this.audio.place(),
          capture: (k) => this.audio.capture(k),
        });
        if (captured.length) toast(`${captured.length}점 따냄!`, 1200);
      } else {
        // 쉼
        this.view.setBoard(bd.board, -1, bd.dead);
        const who = s.players[2 - bd.turn];
        if (bd.phase === 'play') {
          this.audio.pass();
          banner(`${who.name} 쉼`);
          toast(`${who.name}이(가) 쉬었어요. 상대도 쉬면 계가해요.`, 2400);
        }
      }
      if (bd.phase === 'score' && (!prev || prev.phase !== 'score')) {
        this.audio.pass();
        banner('계가');
        toast('죽은 돌을 눌러 표시한 뒤 둘 다 [계가 확인]을 누르면 끝나요.', 4000);
      }
      if (bd.phase !== 'play') this.view.setBoard(bd.board, bd.last, bd.dead);
      this.render();
      if (s.status === 'finished') await this.showEnd(s);
    }
    this.busy = false;
  }

  render() {
    const s = this.state;
    const bd = s.bd;
    const chip = (seat) => {
      const p = s.players[seat];
      const me = seat === s.mySeat && this.mode !== 'hotseat';
      const extra = seat === 1 ? ` <small>덤 ${KOMI}</small>` : '';
      return `<span class="stone"></span><span class="nm">${p.emoji} ${esc(p.name)}${me ? ' (나)' : ''}</span><b title="따낸 돌">✊${bd.captures[seat + 1]}</b>${extra}`;
    };
    $('#bd-p1').innerHTML = chip(0);
    $('#bd-p2').innerHTML = chip(1);
    const mine = this.canMoveSeat();
    const playing = bd.phase === 'play' && !bd.over;
    $('#bd-p1').classList.toggle('turn', playing && bd.turn === 1);
    $('#bd-p2').classList.toggle('turn', playing && bd.turn === 2);
    markTurn($('#bd-p1'), playing && bd.turn === 1, mine === 0);
    markTurn($('#bd-p2'), playing && bd.turn === 2, mine === 1);
    this.view.setGhostColor(mine >= 0 ? bd.turn : null);
    this.view.markKo(playing ? bd.ko : -1);
    const scoring = bd.phase === 'score';
    const ss = this.scoreSeat();
    $('#bd-pass').hidden = !playing || mine < 0;
    $('#bd-resign').hidden = bd.over || (this.mode !== 'hotseat' && s.mySeat < 0);
    $('#bd-agree').hidden = !scoring || ss < 0 || bd.agree[ss + 1];
    $('#bd-resume').hidden = !scoring || ss < 0;
    if (this.mode === 'hotseat' && scoring && ss >= 0) $('#bd-agree').textContent = `✅ ${s.players[ss].name} 확인`;
    else $('#bd-agree').textContent = '✅ 계가 확인';
    this.view.showArea(bd.phase !== 'play' ? bd.area : null);
    const sc = $('#bd-score');
    sc.hidden = !bd.score || bd.phase === 'play';
    if (bd.score) {
      sc.innerHTML = `흑 <b>${bd.score.black}</b> : 백 <b>${bd.score.white}</b>${scoring ? `<small>확인: 흑 ${bd.agree[1] ? '✅' : '⏳'} 백 ${bd.agree[2] ? '✅' : '⏳'}</small>` : ''}`;
    }
    const flag = $('#bd-flag');
    flag.hidden = bd.over;
    const turnP = s.players[bd.turn - 1];
    if (scoring) flag.textContent = ss >= 0 ? '죽은 돌을 눌러 표시 → [계가 확인]' : '사석 정리 중…';
    else if (this.mode === 'hotseat') flag.textContent = `${bd.turn === 1 ? '⚫' : '⚪'} ${turnP.name} 차례`;
    else if (mine >= 0) flag.textContent = `내 차례 (${COLOR_NAME[bd.turn]}) · 선이 만나는 곳에 두세요`;
    else flag.textContent = `${turnP.emoji} ${turnP.name} 생각 중…`;
    $('#hud-round').textContent = scoring ? '계가' : `${bd.moves}수째`;
  }

  async onPoint(i) {
    if (this.busy) return;
    const bd = this.state?.bd;
    if (!bd) return;
    if (bd.phase === 'score') {
      if (!bd.board[i]) return;
      this.audio.select();
      return this.send('dead', { idx: i });
    }
    const seat = this.canMoveSeat();
    if (seat < 0) return;
    if (bd.board[i]) {
      this.audio.error();
      return toast('이미 돌이 있어요.');
    }
    if (i === bd.ko) {
      this.audio.error();
      return toast('패예요. 다른 곳에 한 번 두고 와야 되따낼 수 있어요.');
    }
    this.view.setGhostColor(null);
    const ok = await this.send('place', { idx: i });
    if (!ok) this.audio.error();
  }

  async pass() {
    const v = await modal({
      title: '✋ 쉼',
      html: '<p>이번 차례를 쉴까요? 상대도 이어서 쉬면 계가해요.</p>',
      buttons: [
        { label: '취소', value: null },
        { label: '쉼', value: 'yes', primary: true },
      ],
    });
    if (v === 'yes') this.send('pass');
  }

  async resign() {
    const s = this.state;
    const seat = this.mode === 'hotseat' ? s.bd.turn - 1 : s.mySeat;
    if (seat < 0) return;
    const v = await modal({
      title: '🏳️ 기권',
      html: `<p>${this.mode === 'hotseat' ? esc(s.players[seat].name) + '이(가) ' : ''}기권하면 상대가 이겨요. 정말 기권할까요?</p>`,
      buttons: [
        { label: '계속 두기', value: null, primary: true },
        { label: '기권', value: 'yes' },
      ],
    });
    if (v !== 'yes') return;
    await this.lobby.send('resign', this.pidFor(seat));
  }

  async showEnd(s) {
    const bd = s.bd;
    const w = bd.winner;
    const meWin = this.mode !== 'hotseat' && w - 1 === s.mySeat;
    banner(`${COLOR_NAME[w]} 승리!`);
    if (meWin || this.mode === 'hotseat') {
      this.audio.win();
      confetti();
      this.view.celebrate();
    } else this.audio.lose();
    await new Promise((r) => setTimeout(r, 1300));
    if (this.state !== s) return;
    const host = s.hostId === s.me || this.mode !== 'online';
    const detail =
      bd.reason === 'resign'
        ? '<p class="bd-end">상대가 기권했어요.</p>'
        : `<p class="bd-end">흑 <b>${bd.score.black}</b> : 백 <b>${bd.score.white}</b></p><p class="note">${COLOR_NAME[w]}이 ${Math.abs(bd.score.black - bd.score.white)}집 이겼어요. (집 = 내 돌 + 내 돌로 둘러싼 빈 곳, 백 덤 ${KOMI})</p>`;
    const v = await modal({
      title: `${s.players[w - 1].emoji} ${esc(s.players[w - 1].name)} 승리!`,
      html: detail,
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
