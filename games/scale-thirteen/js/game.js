// 열셋 저울 — 서버 상태(봇 연습·온라인)를 받아 받침대·자리·내 카드와 칩을 그리고, 공개·바위 놓기 연출을 보여 줌
import { $, esc, banner, toast, modal, confetti, markTurn } from '../../../shared/ui-core.js';
import { LIMIT, NUMBERS, COLORS, RAINBOW, COLOR_NAME } from './rules.js';

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion() ? Math.min(ms, 200) : ms));
const CHIP_ORDER = ['R', 'G', 'B', 'W'];
const chipHtml = (c, cls = '') => `<span class="sc-chip c-${c} ${cls}" aria-label="${COLOR_NAME[c]} 칩"></span>`;
const rockHtml = (n, cls = '') => `<span class="sc-rock ${cls}"><b>${n}</b></span>`;
const sumOf = (a) => a.reduce((s, x) => s + x, 0);

export class SCGame {
  constructor(lobby, shell, audio) {
    this.lobby = lobby;
    this.shell = shell;
    this.audio = audio;
    this.state = null;
    this.queue = [];
    this.busy = false;
    this.seq = 0;
    this.pickCard = null;
    this.pickChip = null;
    this.logs = [];
    this.endShown = -1;
    this.anim = false;
    this.sending = false;
  }

  enter() {
    this.shell.enterHud();
    this.logs = [];
    this.seq = 0;
    this.pickCard = null;
    this.pickChip = null;
    this.endShown = -1;
    this.state = null;
    this.anim = false;
    document.body.classList.add('sc-on');
    $('#hud-body').innerHTML = `
      <div class="sc-board" id="sc-board">
        <section class="sc-strip" id="sc-strip" aria-label="자리 (왼쪽부터 순서)"></section>
        <section class="sc-stands" id="sc-stands" aria-label="받침대">
          ${COLORS.map(
            (c) => `<button type="button" class="sc-stand s-${c}" data-color="${c}" aria-label="${COLOR_NAME[c]} 받침대">
              <div class="sc-pile" id="sc-pile-${c}"></div>
              <div class="sc-altar"><span class="sc-sum" id="sc-sum-${c}">0 / ${LIMIT}</span><small id="sc-cnt-${c}">바위 0개</small></div>
            </button>`,
          ).join('')}
        </section>
        <section class="sc-me" id="sc-me" aria-label="내 카드와 칩">
          <div class="sc-pickrow">
            <div class="sc-cards turn-hand" id="sc-cards"></div>
            <div class="sc-chips" id="sc-chips"></div>
          </div>
          <div class="sc-actions">
            <button type="button" class="btn sc-pass" id="sc-pass" hidden>패스 (1번)</button>
            <button type="button" class="btn primary sc-go" id="sc-go" disabled>제출하기</button>
          </div>
        </section>
      </div>
      <div class="k-log" id="sc-log"><button type="button" id="sc-log-btn">📜 기록</button><ol id="sc-log-list"></ol></div>`;
    $('#sc-log-btn').addEventListener('click', () => $('#sc-log').classList.toggle('open'));
    $('#sc-cards').addEventListener('click', (e) => {
      const b = e.target.closest('[data-card]');
      if (b && this.canSubmit) {
        this.pickCard = Number(b.dataset.card);
        this.audio.pick();
        this.renderMe();
      }
    });
    $('#sc-chips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-chip]');
      if (b && this.canSubmit) {
        this.pickChip = b.dataset.chip;
        this.audio.pick();
        this.renderMe();
      }
    });
    $('#sc-stands').addEventListener('click', (e) => {
      const b = e.target.closest('[data-color]');
      if (b && this.choosingColor) this.place(b.dataset.color);
    });
    $('#sc-go').addEventListener('click', () => (this.myPlaceTurn ? this.place(null) : this.submit()));
    $('#sc-pass').addEventListener('click', () => this.pass());
  }

  exit() {
    document.body.classList.remove('sc-on');
    this.state = null;
    this.queue = [];
  }

  get v() {
    return this.state?.st;
  }
  get me() {
    return this.state?.mySeat ?? -1;
  }
  get live() {
    return !!(this.state && this.v && this.state.status === 'playing' && this.me >= 0 && !this.anim && !this.sending);
  }
  get canSubmit() {
    return this.live && this.v.phase === 'submit' && !this.v.players[this.me].submitted;
  }
  get myPlaceTurn() {
    return this.live && this.v.phase === 'place' && this.v.turn === this.me;
  }
  get choosingColor() {
    return this.myPlaceTurn && this.v.players[this.me].sub?.chip === RAINBOW;
  }

  async submit() {
    if (!this.canSubmit || this.pickCard == null || !this.pickChip) return;
    const card = this.pickCard;
    const chip = this.pickChip;
    this.pickCard = null;
    this.pickChip = null;
    this.audio.place();
    await this.send('submit', { card, chip });
  }
  async place(color) {
    if (!this.myPlaceTurn) return;
    if (this.choosingColor && !color) return toast('레인보우: 놓을 받침대를 눌러 색을 골라요.');
    await this.send('place', color ? { color } : {});
  }
  async pass() {
    if (!this.myPlaceTurn || !this.v.canPass) return;
    await this.send('pass');
  }
  async send(action, payload) {
    this.sending = true;
    this.renderMe();
    try {
      await this.lobby.send(action, payload);
    } catch (err) {
      toast(err.message);
    } finally {
      this.sending = false;
      this.renderMe();
    }
  }

  // ---------- 상태 받기 ----------
  onState(s, first) {
    if (first) this.enter();
    this.queue.push(s);
    this.pump();
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.queue.length) {
        const s = this.queue.shift();
        if (!$('#sc-board')) continue;
        if (s.status === 'lobby' || !s.st) {
          this.state = s;
          $('#hud-table').textContent = s.status === 'lobby' ? '📺 방장이 시작하길 기다리는 중…' : '';
          continue;
        }
        const evs = (s.events || []).filter((e) => e.seq > this.seq);
        const lastSeq = Math.max(this.seq, ...(s.events || []).map((e) => e.seq || 0));
        this.seq = lastSeq;
        if (!this.state?.st) this.state = s; // 처음 그릴 바탕
        this.anim = true;
        for (const e of evs) await this.play(e, s);
        this.anim = false;
        const myTurnBefore = this.myPlaceTurn || this.canSubmit;
        this.state = s;
        this.render();
        if (!myTurnBefore && (this.myPlaceTurn || this.canSubmit)) this.audio.myTurn();
        if (s.status === 'finished' && this.endShown !== lastSeq) {
          this.endShown = lastSeq;
          await this.showEnd(s);
        }
      }
    } finally {
      this.busy = false;
      this.anim = false;
    }
  }

  pname(i) {
    const p = this.state?.players?.[i];
    return p ? `${p.emoji} ${p.name}` : '';
  }
  addLog(t) {
    this.logs.push(t);
    if (this.logs.length > 80) this.logs.shift();
    const ol = $('#sc-log-list');
    if (ol) {
      ol.innerHTML = this.logs.map((x) => `<li>${esc(x)}</li>`).join('');
      ol.scrollTop = ol.scrollHeight;
    }
  }
  seatEl(i) {
    return document.querySelector(`.sc-p[data-seat="${i}"]`);
  }

  /** 이벤트 하나 연출 */
  async play(e, s) {
    const v = this.v;
    switch (e.type) {
      case 'start':
        this.logs = [];
        this.addLog(`⚖️ 시작! ${e.rounds}라운드 · 첫 선 ${this.pname(e.lead)}`);
        break;
      case 'submitted':
        if (e.seat !== s.mySeat) this.seatEl(e.seat)?.querySelector('.sc-p-sub')?.classList.add('ready');
        this.audio.flip(1);
        break;
      case 'chips':
        // 칩 먼저 공개
        e.chips.forEach((c, i) => {
          const el = this.seatEl(i)?.querySelector('.sc-p-sub');
          if (el) el.innerHTML = chipHtml(c, 'pop') + '<span class="sc-mini back">?</span>';
        });
        $('#hud-table').textContent = '칩 공개!';
        this.audio.flip(e.chips.length);
        await wait(900);
        break;
      case 'numbers':
        e.cards.forEach((n, i) => {
          const el = this.seatEl(i)?.querySelector('.sc-mini');
          if (el) {
            el.classList.remove('back');
            el.classList.add('pop');
            el.textContent = n;
          }
        });
        $('#hud-table').textContent = '숫자 공개!';
        this.audio.flip(e.cards.length);
        await wait(900);
        break;
      case 'order':
        this.addLog(`R${e.round} 놓는 순서: ${e.order.map((i) => this.pname(i)).join(' → ')}`);
        $('#hud-table').textContent = `놓는 순서: ${e.order.map((i) => this.state.players[i].name).join(' → ')}`;
        await wait(700);
        break;
      case 'pass':
        this.audio.pass?.();
        this.seatEl(e.seat)?.classList.add('passed');
        $('#hud-table').textContent = `${this.pname(e.seat)} 패스! 나중에 놓아요`;
        this.addLog(`${this.pname(e.seat)} 패스`);
        await wait(600);
        break;
      case 'passback':
        $('#hud-table').textContent = `패스한 ${this.pname(e.seat)} 차례 (역순, 다시 패스 못 함)`;
        break;
      case 'place':
        await this.animPlace(e);
        break;
      case 'roundEnd':
        this.addLog(`R${e.round} 끝 · 다음 선 ${this.pname(e.lead)}`);
        document.querySelectorAll('.sc-p.passed').forEach((x) => x.classList.remove('passed'));
        await wait(500);
        break;
      case 'refill':
        banner('🎴 7라운드 끝! 카드와 칩을 다시 받아요');
        this.addLog('카드·칩 다시 받음 (받침대·벌점·선은 그대로)');
        await wait(1200);
        break;
      default:
        break;
    }
    void v;
  }

  /** 바위 놓기 연출: 떨어져 쌓이거나, 13 이상이면 원래 바위가 튕겨 나가고 새 바위만 */
  async animPlace(e) {
    const pile = $(`#sc-pile-${e.color}`);
    const stand = document.querySelector(`.sc-stand.s-${e.color}`);
    const who = this.pname(e.seat);
    const via = e.chip === RAINBOW ? ' (레인보우)' : '';
    if (e.burst) {
      pile.insertAdjacentHTML('beforeend', rockHtml(e.card, 'drop new'));
      this.audio.place();
      await wait(350);
      stand.classList.add('boom');
      pile.querySelectorAll('.sc-rock:not(.new)').forEach((r, k) => {
        r.style.setProperty('--fx', `${(k % 2 ? 1 : -1) * (60 + k * 25)}px`);
        r.classList.add('fly');
      });
      this.audio.tipped();
      stand.insertAdjacentHTML('beforeend', `<span class="sc-float minus">벌점 +${e.penalty}</span>`);
      $('#hud-table').textContent = `💥 ${who}${via}: ${COLOR_NAME[e.color]} 합 ${e.sum} → 벌점 ${e.penalty}`;
      this.addLog(`💥 ${who}${via} ${e.card} → ${COLOR_NAME[e.color]} 합 ${e.sum} · 벌점 +${e.penalty}`);
      const pen = this.seatEl(e.seat)?.querySelector('.sc-p-pen b');
      if (pen) pen.textContent = Number(pen.textContent) + e.penalty;
      await wait(1100);
      stand.classList.remove('boom');
      stand.querySelectorAll('.sc-float').forEach((x) => x.remove());
    } else {
      pile.insertAdjacentHTML('beforeend', rockHtml(e.card, 'drop'));
      this.audio.place();
      $('#hud-table').textContent = `${who}${via}: ${e.card} → ${COLOR_NAME[e.color]} (합 ${e.sum})`;
      this.addLog(`${who}${via} ${e.card} → ${COLOR_NAME[e.color]} 합 ${e.sum}`);
      await wait(650);
    }
    this.renderStand(e.color, e.after);
  }

  // ---------- 그리기 ----------
  renderStand(c, rocks) {
    const sum = sumOf(rocks);
    $(`#sc-pile-${c}`).innerHTML = rocks.map((n) => rockHtml(n)).join('');
    $(`#sc-sum-${c}`).textContent = `${sum} / ${LIMIT}`;
    $(`#sc-cnt-${c}`).textContent = `바위 ${rocks.length}개`;
    const st = document.querySelector(`.sc-stand.s-${c}`);
    st.classList.toggle('warn', sum >= 10);
    st.classList.toggle('hot', sum >= 12);
  }

  render() {
    const s = this.state;
    const g = s?.st;
    if (!g || !$('#sc-board')) return;
    const over = g.phase === 'over';
    $('#hud-round').textContent = over ? '끝!' : `라운드 ${g.round} / ${g.rounds}`;
    COLORS.forEach((c) => this.renderStand(c, g.stands[c]));
    // 위쪽 자리 줄 (자리 순서 그대로, 왼쪽 → 오른쪽)
    $('#sc-strip').dataset.n = g.n;
    $('#sc-strip').innerHTML = s.players
      .map((p, i) => {
        const gp = g.players[i];
        const sub = gp.sub;
        const subHtml = sub ? chipHtml(sub.chip) + `<span class="sc-mini">${sub.card}</span>` : gp.submitted ? '<span class="sc-mini back">?</span>' : '<span class="sc-mini empty">…</span>';
        const waitingPass = g.phase === 'place' && g.passStack.includes(i);
        const rank = over ? `<span class="sc-rank">${g.ranks[i]}위${g.out[i] ? ' 탈락' : ''}${g.stars[i] ? ' ⭐' + g.stars[i] : ''}</span>` : '';
        return `<div class="sc-p${i === s.mySeat ? ' me' : ''}${waitingPass ? ' passed' : ''}${over && g.out[i] ? ' out' : ''}" data-seat="${i}">
          ${g.lead === i && !over ? '<span class="sc-lead">선</span>' : ''}
          <div class="sc-p-who"><span class="em">${esc(p.emoji)}</span><span class="nm">${esc(p.name)}${p.away ? ' 💤' : ''}</span></div>
          <div class="sc-p-pen">벌점 <b>${gp.penalty}</b></div>
          <div class="sc-p-sub ${gp.submitted ? 'ready' : ''}">${subHtml}</div>
          ${waitingPass ? '<span class="sc-passtag">패스 대기</span>' : ''}${rank}
        </div>`;
      })
      .join('');
    // 차례 빛: 내기 단계는 아직 안 낸 사람, 놓기 단계는 놓을 사람
    s.players.forEach((_, i) => {
      const on = s.status === 'playing' && !over && (g.phase === 'submit' ? !g.players[i].submitted : g.turn === i);
      markTurn(this.seatEl(i), on, i === s.mySeat);
    });
    this.renderMe();
    // 안내
    let msg = '';
    if (over) msg = '게임 끝!';
    else if (s.mySeat < 0) msg = g.phase === 'submit' ? '모두 몰래 고르는 중…' : `${this.pname(g.turn)} 놓는 중`;
    else if (g.phase === 'submit') msg = g.players[s.mySeat].submitted ? '다른 사람 기다리는 중…' : '숫자 카드 1장 + 칩 1개를 골라 제출해요';
    else if (g.turn === s.mySeat) msg = this.choosingColor ? '🌈 레인보우! 놓을 받침대를 눌러요' : g.stage === 'passback' ? '이제 꼭 놓아야 해요 (패스 불가)' : '바위를 놓거나, 한 번 패스할 수 있어요';
    else msg = `${this.pname(g.turn)} 차례`;
    $('#hud-table').textContent = msg;
  }

  renderMe() {
    const s = this.state;
    const g = s?.st;
    if (!g || s.mySeat < 0) {
      if ($('#sc-me')) $('#sc-me').hidden = true;
      return;
    }
    $('#sc-me').hidden = false;
    const gp = g.players[s.mySeat];
    const submitMode = g.phase === 'submit';
    const can = this.canSubmit;
    const sub = gp.sub;
    $('#sc-cards').innerHTML = NUMBERS.map((n) => {
      const has = gp.cards.includes(n);
      const cls = [!has ? 'used' : '', this.pickCard === n && can ? 'sel' : '', sub && sub.card === n ? 'played' : ''].join(' ');
      return `<button type="button" class="sc-ncard ${cls}" data-card="${n}" ${has && can ? '' : 'disabled'} aria-label="숫자 ${n}${has ? '' : ' (썼음)'}"><b>${n}</b></button>`;
    }).join('');
    $('#sc-chips').innerHTML = CHIP_ORDER.map((c) => {
      const left = gp.chips[c] || 0;
      const cls = [left ? '' : 'used', this.pickChip === c && can ? 'sel' : ''].join(' ');
      return `<button type="button" class="sc-chipbtn ${cls}" data-chip="${c}" ${left && can ? '' : 'disabled'} aria-label="${COLOR_NAME[c]} 칩 ${left}개">${chipHtml(c)}<small>×${left}</small></button>`;
    }).join('');
    markTurn($('#sc-cards'), can, true);
    const go = $('#sc-go');
    const pass = $('#sc-pass');
    document.querySelectorAll('.sc-stand').forEach((b) => b.classList.toggle('pickable', this.choosingColor));
    if (submitMode) {
      pass.hidden = true;
      go.textContent = gp.submitted ? '제출했어요 ✓' : this.pickCard != null && this.pickChip ? `${this.pickCard} + ${COLOR_NAME[this.pickChip]} 제출` : '제출하기';
      go.disabled = !(can && this.pickCard != null && this.pickChip);
    } else {
      const mine = this.myPlaceTurn;
      pass.hidden = !(mine && g.canPass);
      pass.disabled = !mine;
      go.textContent = mine ? (this.choosingColor ? '🌈 받침대를 눌러요' : '바위 놓기') : g.phase === 'over' ? '끝' : '기다리는 중…';
      go.disabled = !mine || this.choosingColor;
    }
  }

  // ---------- 끝 ----------
  async showEnd(s) {
    const g = s.st;
    const meFirst = g.ranks[s.mySeat] === 1;
    const firsts = g.ranking.filter((i) => g.ranks[i] === 1);
    banner(meFirst ? (firsts.length > 1 ? '🏆 공동 1위!' : '🏆 내가 1위!') : `🏆 ${firsts.map((i) => this.pname(i)).join(', ')} 1위!`);
    if (meFirst || s.mySeat < 0) {
      this.audio.win();
      confetti(3, ['#ff6b6b', '#51cf66', '#4dabf7', '#ffd43b', '#ffffff']);
    } else this.audio.lose();
    await new Promise((r) => setTimeout(r, 1300));
    if (this.state !== s) return;
    const host = s.hostId === s.me;
    const rows = g.ranking
      .map((i) => {
        const p = s.players[i];
        const gp = g.players[i];
        return `<li class="${g.ranks[i] === 1 ? 'win' : ''}${g.out[i] ? ' out' : ''}"><span>${g.ranks[i]}위 ${esc(p.emoji)} ${esc(p.name)}${i === s.mySeat ? ' (나)' : ''}</span><b>벌점 ${gp.penalty}${g.stars[i] ? ` · ⭐ ${g.stars[i]}` : ''}${g.out[i] ? ' · 탈락' : ''}</b></li>`;
      })
      .join('');
    const v = await modal({
      title: firsts.length > 1 ? '🤝 공동 1위' : `🏆 ${esc(this.pname(firsts[0]))} 1위!`,
      html: `<ul class="sc-result">${rows}</ul><p class="note">벌점이 같으면 더 최근에 벌점을 받은 사람이 아래예요. 완전히 같으면 공동 순위. 1위는 별 ${4}개 (공동이면 나눠요), 6·7위는 탈락.</p>`,
      buttons:
        s.mySeat < 0
          ? [{ label: '확인', value: null, primary: true }]
          : [{ label: '메뉴로', value: 'menu' }, ...(host ? [{ label: '🔁 한 판 더', value: 'again', primary: true }] : [{ label: '방장을 기다릴게요', value: 'wait', primary: true }])],
    });
    if (v === 'menu') return this.onMenu?.();
    if (v === 'again') {
      try {
        const lb = this.lobby;
        await lb.call('lobby', { code: lb.code, pid: lb.pid });
        await lb.send('start');
      } catch (err) {
        toast(err.message);
      }
    }
  }
}
