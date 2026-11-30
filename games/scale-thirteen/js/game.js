// 열셋 저울 — 서버 상태(봇 연습·온라인)를 받아 저울·자리·내 카드를 그리고, 공개 연출을 보여 줌
import { $, esc, banner, toast, modal, confetti, markTurn } from '../../../shared/ui-core.js';
import { LIMIT, CARDS } from './rules.js';

const PLACE = ['🥇', '🥈', '🥉', '4등', '5등'];
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion() ? Math.min(ms, 250) : ms));

/** 숫자 카드 앞면 (작은 수는 초록, 가운데는 주황, 큰 수는 빨강 계열 — 숫자도 크게 써서 색에 기대지 않음) */
export function cardFace(n, cls = '') {
  const tone = n <= 4 ? 'lo' : n <= 8 ? 'mid' : 'hi';
  return `<span class="sc-card face t-${tone} ${cls}"><b>${n}</b></span>`;
}
const cardBack = (cls = '') => `<span class="sc-card back ${cls}"><i>⚖️</i></span>`;

/** 가운데 저울 그림. --tilt(도)로 막대가 기울고, 접시는 반대로 돌려 늘 아래로 매달림 */
const SCALE_SVG = `
<svg class="sc-svg" viewBox="0 0 320 200" aria-hidden="true">
  <ellipse cx="160" cy="188" rx="86" ry="9" fill="rgba(120,70,30,.18)"/>
  <path d="M112 186 Q160 160 208 186 Z" fill="#c98a4b" stroke="#5a3418" stroke-width="4" stroke-linejoin="round"/>
  <rect x="152" y="52" width="16" height="122" rx="8" fill="#e8a956" stroke="#5a3418" stroke-width="4"/>
  <g class="sc-beam">
    <rect x="30" y="44" width="260" height="14" rx="7" fill="#ffc35a" stroke="#5a3418" stroke-width="4"/>
    <g class="sc-pan left">
      <line x1="44" y1="51" x2="20" y2="118" stroke="#5a3418" stroke-width="3"/>
      <line x1="44" y1="51" x2="68" y2="118" stroke="#5a3418" stroke-width="3"/>
      <path d="M8 116 H80 Q76 140 44 140 Q12 140 8 116 Z" fill="#9ad7ff" stroke="#5a3418" stroke-width="4" stroke-linejoin="round"/>
      <text x="44" y="111" text-anchor="middle" class="sc-pan-txt">${LIMIT}</text>
    </g>
    <g class="sc-pan right">
      <line x1="276" y1="51" x2="252" y2="118" stroke="#5a3418" stroke-width="3"/>
      <line x1="276" y1="51" x2="300" y2="118" stroke="#5a3418" stroke-width="3"/>
      <path d="M240 116 H312 Q308 140 276 140 Q244 140 240 116 Z" fill="#ffb3c7" stroke="#5a3418" stroke-width="4" stroke-linejoin="round"/>
      <text x="276" y="111" text-anchor="middle" class="sc-pan-txt" id="sc-pan-sum">?</text>
    </g>
  </g>
  <circle cx="160" cy="51" r="9" fill="#fff3d6" stroke="#5a3418" stroke-width="4"/>
  <g class="sc-face">
    <circle cx="156" cy="88" r="2.6" fill="#5a3418"/><circle cx="164" cy="88" r="2.6" fill="#5a3418"/>
    <path class="mouth" d="M154 96 Q160 101 166 96" stroke="#5a3418" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;

export class SCGame {
  constructor(lobby, shell, audio) {
    this.lobby = lobby;
    this.shell = shell;
    this.audio = audio;
    this.state = null;
    this.queue = [];
    this.busy = false;
    this.seq = 0;
    this.pick = null;
    this.logs = [];
    this.endShown = -1;
    this.revealing = null;
  }

  enter() {
    this.shell.enterHud();
    this.logs = [];
    this.seq = 0;
    this.pick = null;
    this.endShown = -1;
    this.state = null;
    this.revealing = null;
    document.body.classList.add('sc-on');
    $('#hud-body').innerHTML = `
      <div class="sc-board" id="sc-board">
        <section class="sc-seats" id="sc-seats" aria-label="다른 사람"></section>
        <section class="sc-center" aria-label="저울">
          <div class="sc-scale" id="sc-scale">
            <div class="sc-weight" id="sc-weight" aria-live="polite"><small>저울 무게</small><b id="sc-weight-n">?</b></div>
            ${SCALE_SVG}
            <div class="sc-verdict" id="sc-verdict" aria-live="polite"></div>
          </div>
          <div class="sc-weights" id="sc-weights" aria-label="남은 무게 카드"></div>
        </section>
        <section class="sc-me" id="sc-me" aria-label="내 카드">
          <div class="sc-me-row">
            <div class="sc-mychip" id="sc-mychip"></div>
            <div class="sc-slot mine" id="sc-myslot"></div>
            <button type="button" class="btn primary sc-go" id="sc-go" disabled>내기</button>
          </div>
          <div class="sc-hand turn-hand" id="sc-hand"></div>
        </section>
      </div>
      <div class="k-log" id="sc-log"><button type="button" id="sc-log-btn">📜 기록</button><ol id="sc-log-list"></ol></div>`;
    $('#sc-log-btn').addEventListener('click', () => $('#sc-log').classList.toggle('open'));
    $('#sc-hand').addEventListener('click', (e) => {
      const b = e.target.closest('[data-card]');
      if (b) this.choose(Number(b.dataset.card));
    });
    $('#sc-go').addEventListener('click', () => this.submit());
  }

  exit() {
    document.body.classList.remove('sc-on');
    this.state = null;
    this.queue = [];
    this.pick = null;
    this.revealing = null;
  }

  get canPlay() {
    const s = this.state;
    return !!(s && s.st && s.status === 'playing' && s.mySeat >= 0 && s.st.phase === 'play' && s.st.myPlay == null && !this.revealing);
  }

  choose(n) {
    if (!this.canPlay) return;
    if (this.pick === n) return this.submit(); // 한 번 더 누르면 바로 내기
    this.pick = n;
    this.audio.pick();
    this.renderHand();
  }

  async submit() {
    if (!this.canPlay || this.pick == null) return;
    const card = this.pick;
    this.pick = null;
    $('#sc-go').disabled = true;
    this.audio.place();
    await this.lobby.send('play', { card });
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
        if (!this.state && !$('#sc-board')) continue;
        if (s.status === 'lobby' || !s.st) {
          this.state = s;
          $('#hud-table').textContent = s.status === 'lobby' ? '📺 방장이 시작하길 기다리는 중…' : '';
          continue;
        }
        const evs = (s.events || []).filter((e) => e.seq > this.seq);
        const lastSeq = Math.max(this.seq, ...(s.events || []).map((e) => e.seq || 0));
        const couldPlay = this.canPlay;
        if (evs.some((e) => e.type === 'start')) {
          this.endShown = -1;
          this.logs = [];
          this.addLog(`⚖️ 시작! 합이 ${LIMIT} 이하면 버팀, 넘으면 기울어짐.`);
        }
        this.seq = lastSeq;
        for (const e of evs) {
          if (e.type === 'played' && e.seat !== s.mySeat && this.state?.st) this.popSeat(e.seat);
          if (e.type === 'reveal') await this.reveal(e, s);
        }
        this.state = s;
        if (this.pick != null && !(s.st.players[s.mySeat]?.hand || []).includes(this.pick)) this.pick = null;
        this.render();
        if (!couldPlay && this.canPlay && evs.some((e) => e.type === 'reveal' || e.type === 'start')) this.audio.myTurn();
        if (s.status === 'finished' && this.endShown !== lastSeq) {
          this.endShown = lastSeq;
          await this.showEnd(s);
        }
      }
    } finally {
      this.busy = false;
    }
  }

  pname(i) {
    const p = this.state?.players?.[i];
    return p ? `${p.emoji} ${p.name}` : '';
  }

  addLog(t) {
    this.logs.push(t);
    if (this.logs.length > 60) this.logs.shift();
    const ol = $('#sc-log-list');
    if (ol) {
      ol.innerHTML = this.logs.map((x) => `<li>${esc(x)}</li>`).join('');
      ol.scrollTop = ol.scrollHeight;
    }
  }

  seatEl(i) {
    return i === this.state?.mySeat ? $('#sc-me') : document.querySelector(`.sc-seat[data-seat="${i}"]`);
  }
  slotEl(i) {
    return i === this.state?.mySeat ? $('#sc-myslot') : document.querySelector(`.sc-seat[data-seat="${i}"] .sc-slot`);
  }

  /** 누군가 카드를 냈을 때: 뒷면이 톡 놓이는 작은 연출 */
  popSeat(i) {
    const slot = this.slotEl(i);
    if (!slot || this.revealing) return;
    slot.innerHTML = cardBack('pop');
    markTurn(this.seatEl(i), false);
    this.audio.flip(1);
  }

  // ---------- 공개 연출 ----------
  async reveal(rec, s) {
    const prev = this.state;
    this.revealing = rec;
    this.pick = null;
    // 공개 직전 상태로 그리기 (점수는 아직 예전 것)
    this.state = Object.assign({}, prev || s, { players: (prev || s).players, st: Object.assign({}, (prev || s).st, { weight: rec.weight, round: rec.round }) });
    this.render();
    rec.plays.forEach((c, i) => {
      const slot = this.slotEl(i);
      if (slot) slot.innerHTML = `<span class="sc-flip"><span class="in">${cardBack()}${cardFace(c)}</span></span>`;
    });
    $('#sc-pan-sum').textContent = '?';
    $('#hud-table').textContent = '하나, 둘, 셋… 공개!';
    await wait(350);
    document.querySelectorAll('.sc-flip').forEach((f) => f.classList.add('on'));
    this.audio.flip(rec.plays.length);
    await wait(750);
    const gone = rec.alive.map((a, i) => (!a ? i : -1)).filter((i) => i >= 0);
    if (gone.length) {
      gone.forEach((i) => this.slotEl(i)?.classList.add('gone'));
      this.audio.cancel();
      $('#hud-table').textContent = `같은 수 ${[...new Set(gone.map((i) => rec.plays[i]))].join(', ')} → 서로 지워져요!`;
      await wait(800);
    }
    // 합 세기
    const sumEl = $('#sc-pan-sum');
    const steps = Math.min(rec.sum, 12);
    for (let k = 1; k <= steps; k++) {
      sumEl.textContent = Math.round((rec.sum * k) / steps);
      await wait(35);
    }
    sumEl.textContent = rec.sum;
    await wait(250);
    // 저울 반응
    const scale = $('#sc-scale');
    const verdict = $('#sc-verdict');
    scale.classList.remove('held', 'tipped');
    void scale.offsetWidth;
    const who = rec.top >= 0 ? this.pname(rec.top) : '';
    let line;
    if (rec.top < 0) {
      scale.classList.add('held');
      verdict.className = 'sc-verdict show none';
      verdict.innerHTML = '모두 지워졌어요!<small>아무도 점수 없음</small>';
      line = `R${rec.round} 무게 ${rec.weight}: ${rec.plays.join('·')} → 모두 지워짐`;
      this.audio.cancel();
    } else if (rec.held) {
      scale.classList.add('held');
      verdict.className = 'sc-verdict show good';
      verdict.innerHTML = `버팀! 😊<small>${esc(who)} +${rec.weight}</small>`;
      line = `R${rec.round} 무게 ${rec.weight}: ${rec.plays.join('·')} 합 ${rec.sum} 버팀 → ${who} +${rec.weight}`;
      this.audio.held();
    } else {
      scale.classList.add('tipped');
      verdict.className = 'sc-verdict show bad';
      verdict.innerHTML = `기울어짐! 😵<small>${esc(who)} −${rec.weight}</small>`;
      line = `R${rec.round} 무게 ${rec.weight}: ${rec.plays.join('·')} 합 ${rec.sum} 기울어짐 → ${who} −${rec.weight}`;
      this.audio.tipped();
    }
    this.addLog(line);
    if (rec.top >= 0) {
      this.slotEl(rec.top)?.classList.add('top');
      const seat = this.seatEl(rec.top);
      if (seat) seat.insertAdjacentHTML('beforeend', `<span class="sc-float ${rec.held ? 'plus' : 'minus'}">${rec.held ? '+' : '−'}${rec.weight}</span>`);
      // 점수 바로 고쳐 보이기
      const sc = seat?.querySelector('.sc-score b');
      if (sc && s.players[rec.top]) sc.textContent = s.st.players[rec.top].score;
    }
    $('#hud-table').textContent = rec.top < 0 ? '같은 수끼리 모두 지워졌어요' : rec.held ? `합 ${rec.sum} ≤ ${LIMIT} — 가장 큰 수가 얻어요` : `합 ${rec.sum} > ${LIMIT} — 가장 큰 수가 잃어요`;
    await wait(1700);
    verdict.className = 'sc-verdict';
    scale.classList.remove('held', 'tipped');
    document.querySelectorAll('.sc-slot').forEach((el) => el.classList.remove('gone', 'top'));
    document.querySelectorAll('.sc-float').forEach((el) => el.remove());
    this.revealing = null;
  }

  // ---------- 그리기 ----------
  render() {
    const s = this.state;
    if (!s || !s.st || !$('#sc-board')) return;
    const g = s.st;
    const over = g.phase === 'over';
    $('#hud-round').textContent = over ? '끝!' : `라운드 ${g.round} / 13`;
    $('#sc-weight-n').textContent = over ? '–' : g.weight;
    $('#sc-weight').className = `sc-weight w-${g.weight >= 10 ? 'big' : g.weight >= 5 ? 'mid' : 'small'}`;
    const used = new Set(g.history.map((h) => h.weight));
    $('#sc-weights').innerHTML =
      '<small>남은 무게</small>' + CARDS.map((w) => `<i class="${used.has(w) ? 'used' : ''}${w === g.weight && !over ? ' now' : ''}">${w}</i>`).join('');
    if (!this.revealing) $('#sc-pan-sum').textContent = '?';

    // 다른 사람 자리
    const seats = s.players.map((p, i) => i).filter((i) => i !== s.mySeat);
    $('#sc-seats').dataset.n = seats.length;
    $('#sc-seats').innerHTML = seats
      .map((i) => {
        const p = s.players[i];
        const gp = g.players[i];
        const pips = CARDS.map((c) => `<i class="${gp.hand.includes(c) ? '' : 'used'}">${c}</i>`).join('');
        return `<div class="sc-seat" data-seat="${i}">
          <div class="sc-who"><span class="em">${esc(p.emoji)}</span><span class="nm">${esc(p.name)}${p.away ? ' 💤' : ''}</span></div>
          <div class="sc-score"><b>${gp.score}</b>점</div>
          <div class="sc-slot">${gp.played ? cardBack() : '<span class="sc-card empty">?</span>'}</div>
          <div class="sc-pips" aria-label="남은 카드">${pips}</div>
        </div>`;
      })
      .join('');

    // 나
    const me = s.mySeat >= 0 ? g.players[s.mySeat] : null;
    $('#sc-me').hidden = !me;
    if (me) {
      const p = s.players[s.mySeat];
      $('#sc-mychip').innerHTML = `<span class="em">${esc(p.emoji)}</span><span class="nm">${esc(p.name)}</span><span class="sc-score"><b>${me.score}</b>점</span>`;
      $('#sc-myslot').innerHTML = g.myPlay != null ? cardFace(g.myPlay) : this.pick != null ? cardFace(this.pick, 'ghost') : '<span class="sc-card empty">?</span>';
      this.renderHand();
    }

    // 지금 차례 = 아직 카드를 안 낸 사람 (공용 깜빡임)
    const live = s.status === 'playing' && !over && !this.revealing;
    seats.forEach((i) => markTurn(this.seatEl(i), live && !g.players[i].played));
    if (me) markTurn($('#sc-hand'), live && g.myPlay == null, true);

    if (!this.revealing) {
      const waiting = s.players.filter((_, i) => !g.players[i].played).length;
      $('#hud-table').textContent = over
        ? '게임 끝!'
        : !me
          ? `📺 ${waiting}명이 고르는 중…`
          : g.myPlay == null
            ? '카드 한 장을 몰래 골라 내요'
            : waiting
              ? `다른 사람 기다리는 중… (${waiting}명)`
              : '공개!';
    }
  }

  renderHand() {
    const s = this.state;
    if (!s?.st || s.mySeat < 0) return;
    const g = s.st;
    const hand = g.players[s.mySeat].hand;
    const can = this.canPlay;
    $('#sc-hand').innerHTML = CARDS.map((c) => {
      const has = hand.includes(c);
      const cls = [!has ? 'used' : '', this.pick === c ? 'sel' : '', g.myPlay === c ? 'played' : ''].join(' ');
      return `<button type="button" class="sc-hcard t-${c <= 4 ? 'lo' : c <= 8 ? 'mid' : 'hi'} ${cls}" data-card="${c}" ${has && can ? '' : 'disabled'} aria-label="${c}${has ? '' : ' (썼음)'}"><b>${c}</b></button>`;
    }).join('');
    $('#sc-go').disabled = !(can && this.pick != null);
    $('#sc-go').textContent = this.pick != null && can ? `${this.pick} 내기` : g.myPlay != null ? '냈어요 ✓' : '내기';
    if (can) $('#sc-myslot').innerHTML = this.pick != null ? cardFace(this.pick, 'ghost') : '<span class="sc-card empty">?</span>';
  }

  // ---------- 끝 ----------
  async showEnd(s) {
    const g = s.st;
    const meWin = g.winners.includes(s.mySeat);
    const names = g.winners.map((i) => this.pname(i)).join(', ');
    banner(meWin ? (g.winners.length > 1 ? '🏆 함께 우승!' : '🏆 내가 1등!') : `🏆 ${names} 1등!`);
    if (meWin || s.mySeat < 0) {
      this.audio.win();
      confetti(3, ['#ffc35a', '#9ad7ff', '#ffb3c7', '#7bd88f', '#ffffff']);
    } else this.audio.lose();
    await new Promise((r) => setTimeout(r, 1300));
    if (this.state !== s) return;
    const host = s.hostId === s.me;
    let place = 0;
    const rows = g.ranking
      .map((i, k) => {
        if (k > 0 && g.players[i].score !== g.players[g.ranking[k - 1]].score) place = k;
        const p = s.players[i];
        const gp = g.players[i];
        return `<li class="${g.winners.includes(i) ? 'win' : ''}"><span>${PLACE[place]} ${esc(p.emoji)} ${esc(p.name)}${i === s.mySeat ? ' (나)' : ''}</span><b>${gp.score}점 · 버팀 ${gp.wins}번</b></li>`;
      })
      .join('');
    const v = await modal({
      title: `${g.winners.length > 1 ? '🤝 함께 우승' : '🏆 ' + esc(this.pname(g.winners[0]))}!`,
      html: `<ul class="sc-result">${rows}</ul><p class="note">점수가 같으면 버팀으로 점수를 얻은 횟수가 많은 사람이 이겨요.</p>`,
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
