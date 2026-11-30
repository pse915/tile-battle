// 궁궐 카드 게임 — 서버 상태(봇 연습·온라인)를 받아 3D 장면을 움직이고, 화면 가장자리 버튼(내기·넘기기·정렬)과 점수만 HTML로
import { $, esc, banner, toast, modal, confetti } from '../../../shared/ui-core.js';
import { whyNot, titlesFor, RANK_NAME, JOKER } from './rules.js';

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, reduceMotion() ? Math.min(ms, 200) : ms));
const cardsText = (cards) => {
  const real = cards.filter((c) => c !== JOKER);
  const r = real.length ? real[0] : JOKER;
  const j = cards.length - real.length;
  return `${RANK_NAME[r]}(${r || '★'}) ${cards.length}장${j && real.length ? ` (도깨비 ${j})` : ''}`;
};

export class PCGame {
  constructor(view, lobby, shell, audio) {
    this.view = view;
    this.lobby = lobby;
    this.shell = shell;
    this.audio = audio;
    this.state = null;
    this.queue = [];
    this.busy = false;
    this.seq = 0;
    this.pending = null;
    this.trickLen = 0;
    this.endShown = -1;
    this.onMenu = null;
    view.onTapCard = (i, forDrag) => this.tap(i, forDrag);
    view.onDrop = () => this.submit();
    view.onSelect = () => this.renderButtons();
  }

  enter() {
    this.shell.enterHud();
    this.seq = 0;
    this.trickLen = 0;
    this.endShown = -1;
    this.state = null;
    this.pending = null;
    document.body.classList.add('pc-on');
    this.view.setTitleMode(false);
    $('#hud-body').innerHTML = `
      <div class="pc-scores" id="pc-scores" aria-label="점수"></div>
      <div class="pc-actions" id="pc-actions">
        <button type="button" class="btn pc-sort" id="pc-sort" aria-label="손패 정렬 바꾸기">정렬: 단계</button>
        <button type="button" class="btn pc-pass" id="pc-pass" disabled>넘기기</button>
        <button type="button" class="btn primary pc-play" id="pc-play" disabled>내기</button>
      </div>
      <div class="pc-result" id="pc-result" hidden></div>`;
    $('#pc-play').addEventListener('click', () => this.submit());
    $('#pc-pass').addEventListener('click', () => this.passTurn());
    $('#pc-sort').addEventListener('click', () => {
      const next = this.view.sortMode === 'rank' ? 'group' : 'rank';
      this.view.setSort(next);
      $('#pc-sort').textContent = next === 'rank' ? '정렬: 단계' : '정렬: 묶음';
      this.audio.pick();
    });
    $('#pc-result').addEventListener('click', () => ($('#pc-result').hidden = true));
  }

  exit() {
    document.body.classList.remove('pc-on');
    this.state = null;
    this.queue = [];
    this.view.setTurn(-1);
    this.view.setHand([]);
  }

  get v() {
    return this.state?.pc || null;
  }
  get me() {
    return this.state ? this.state.mySeat : -1;
  }
  get myTurn() {
    const v = this.v;
    return !!(v && this.state.status === 'playing' && this.me >= 0 && v.turn === this.me && (v.phase === 'play' || v.phase === 'swap' || v.phase === 'revolt') && !this.busy && !this.pending);
  }
  turnIsMe(s) {
    const v = s?.pc;
    return !!(v && s.status === 'playing' && s.mySeat >= 0 && v.turn === s.mySeat && (v.phase === 'play' || v.phase === 'swap' || v.phase === 'revolt'));
  }
  get swapping() {
    const v = this.v;
    return !!(v && v.phase === 'swap' && v.swap && v.swap.to === this.me);
  }

  // ---------- 고르기 ----------
  tap(i, forDrag) {
    const v = this.v;
    if (!v || this.me < 0 || !v.hand) return;
    const view = this.view;
    const ranks = view.handRanks;
    const r = ranks[i];
    this.audio.pick();
    if (this.swapping) {
      if (view.selected.has(i)) return view.toggle(i);
      if (view.selected.size >= this.v.swap.count) view.selected.delete(view.selectedIdx()[0]);
      return view.toggle(i);
    }
    if (view.selected.has(i) && !forDrag) return view.toggle(i);
    const sel = new Set(view.selected);
    const other = [...sel].find((k) => ranks[k] !== JOKER && ranks[k] !== r);
    if (r !== JOKER && other != null) sel.clear();
    sel.add(i);
    // 따라 낼 때: 한 장만 눌러도 같은 단계를 필요한 장수만큼 같이 골라 줌
    const K = v.top ? v.top.cards.length : 0;
    if (K > 1 && r !== JOKER) {
      for (let k = 0; k < ranks.length && sel.size < K; k++) if (ranks[k] === r) sel.add(k);
    }
    view.setSelection([...sel]);
  }

  fakeG() {
    const v = this.v;
    const hands = [];
    hands[this.me] = v.hand;
    return { phase: v.phase, turn: v.turn, hands, top: v.top, revo: v.revo };
  }

  async submit() {
    const v = this.v;
    if (!this.myTurn) return;
    if (this.revolting) return this.revolt(true);
    const cards = this.view.selectedRanks();
    if (this.swapping) {
      const need = this.v.swap.count;
      if (cards.length !== need) return this.reject(`돌려줄 카드 ${need}장을 골라 주세요.`);
      this.pending = { swap: true };
      this.renderButtons();
      this.audio.place();
      await this.send('swapBack', { cards });
      return;
    }
    const why = whyNot(this.fakeG(), this.me, cards);
    if (why) return this.reject(why);
    this.pending = { idx: this.view.selectedIdx(), cards };
    this.renderButtons();
    this.audio.place();
    await this.send('play', { cards });
    void v;
  }
  get revolting() {
    const v = this.v;
    return !!(v && v.phase === 'revolt' && v.revolt && v.revolt.seat === this.me);
  }
  /** 혁명 선언(yes) / 그냥 하기(no) */
  async revolt(yes) {
    if (!this.myTurn || !this.revolting) return;
    this.pending = { revolt: true };
    this.renderButtons();
    await this.send('revolt', { yes });
  }
  async passTurn() {
    if (this.revolting) return this.revolt(false);
    if (!this.myTurn || !this.v.top || this.swapping) return;
    this.pending = { pass: true };
    this.view.setSelection([]);
    this.renderButtons();
    await this.send('pass');
  }
  async send(action, payload) {
    try {
      await this.lobby.send(action, payload);
    } catch (err) {
      toast(err.message);
    } finally {
      if (this.pending && !this.busy) {
        this.pending = null;
        this.renderButtons();
      }
    }
  }
  reject(msg) {
    this.audio.error();
    toast(msg, 1800);
    this.view.shakeSelection();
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
        if (s.status === 'lobby' || !s.pc) {
          this.state = s;
          $('#hud-table').textContent = s.status === 'lobby' ? '📺 방장이 시작하길 기다리는 중…' : '';
          continue;
        }
        const evs = (s.events || []).filter((e) => e.seq > this.seq);
        const lastSeq = Math.max(this.seq, ...(s.events || []).map((e) => e.seq || 0));
        const wasMine = this.turnIsMe(this.state);
        if (!this.state?.pc || evs.some((e) => e.type === 'start')) {
          // 처음 들어옴: 바로 맞춤
          this.state = s;
          this.trickLen = s.pc.trick.length;
          this.view.sync(s.pc, s.players, s.mySeat);
        }
        this.seq = lastSeq;
        for (const e of evs) await this.play(e, s);
        this.state = s;
        this.pending = null;
        this.trickLen = s.pc.trick.length;
        this.view.sync(s.pc, s.players, s.mySeat);
        this.render();
        if (!wasMine && this.turnIsMe(s)) this.audio.myTurn();
        if (s.status === 'finished' && this.endShown !== lastSeq) {
          this.endShown = lastSeq;
          this.busy = false;
          await this.showEnd(s);
          this.busy = true;
        }
      }
    } finally {
      this.busy = false;
      this.renderButtons();
    }
  }

  pname(i) {
    const p = this.state?.players?.[i];
    return p ? `${p.emoji} ${p.name}` : '';
  }

  /** 이벤트 하나 연출 */
  async play(e, s) {
    const view = this.view;
    const me = s.mySeat;
    switch (e.type) {
      case 'start':
        this.audio.shuffle();
        break;
      case 'draw': {
        // 첫 판 자리 뽑기: 누가 무엇을 뽑았는지 + 정해진 자리
        const titles = titlesFor(s.pc.n);
        const nm = (c) => (c === JOKER ? '도깨비' : c);
        const list = e.order.map((seat, i) => `${titles[i]} ${this.pname(seat)}(${(e.draws?.[seat] || [e.cards[seat]]).map(nm).join('→')})`).join(' · ');
        banner(`🎴 자리 뽑기: ${titles[0]}은(는) ${this.pname(e.order[0])}`);
        $('#hud-table').textContent = list;
        toast(list, 4200);
        await sleep(1200);
        break;
      }
      case 'deal':
        this.trickLen = 0;
        view.syncPile([]);
        this.audio.shuffle();
        $('#hud-round').textContent = `${e.round}판 / ${s.pc.rounds}`;
        break;
      case 'lead':
        break;
      case 'revoltAsk':
        if (e.seat === me) toast('👹👹 도깨비 2장을 가졌어요! 혁명을 선언하면 이번 판 카드 바치기가 없어요.', 3600);
        else $('#hud-table').textContent = `${this.pname(e.seat)}이(가) 혁명을 고르는 중…`;
        break;
      case 'revolt':
        if (e.yes) {
          this.audio.revo();
          banner(`👹👹 혁명! ${e.seat === me ? '내가' : this.pname(e.seat) + '이(가)'} 도깨비 2장으로 카드 바치기를 없앴어요`);
          await view.animBanjeong();
        } else $('#hud-table').textContent = `${this.pname(e.seat)}이(가) 혁명 없이 진행해요`;
        break;
      case 'banjeong': {
        // 반정: 머슴이 도깨비 2장 → 모든 신분이 뒤집힘, 이번 판 카드 바꾸기 없음
        const titles = titlesFor(s.pc.n);
        this.audio.revo();
        banner(e.seat === me ? '👹👹 반정! 도깨비 2장으로 내가 영의정이 됐어요' : `👹👹 반정! ${this.pname(e.seat)}이(가) 영의정이 됐어요`);
        $('#hud-table').textContent = `반정: 신분이 모두 뒤집혀요 (${titles[0]} ${this.pname(e.order[0])}) · 이번 판은 카드 바꾸기 없음`;
        await view.animBanjeong();
        this.render();
        break;
      }
      case 'tribute': {
        const titles = titlesFor(s.pc.n);
        $('#hud-table').textContent = `카드 바치기: ${titles[s.pc.places[e.from]] || ''} ${this.pname(e.from)} → ${titles[s.pc.places[e.to]] || ''} ${this.pname(e.to)} 좋은 카드 ${e.count}장`;
        this.audio.swap();
        await view.animSwap(e.from, e.to, e.count);
        const sw = s.pc.swap;
        const mine = (s.pc.swaps || []).find((x) => x.from === e.from);
        if (me === e.to) toast(`${titles[s.pc.places[e.from]] || ''}에게서 좋은 카드 ${e.count}장을 받았어요. 같은 장수를 골라 돌려줘요.`, 3200);
        if (me === e.from) toast(`${titles[s.pc.places[e.to]] || ''}에게 가장 좋은 카드 ${e.count}장을 바쳤어요.`, 2600);
        void sw;
        void mine;
        break;
      }
      case 'swapBack':
        this.audio.swap();
        await view.animSwap(e.from, e.to, e.count);
        if (me === e.to) toast(`${this.pname(e.from)}이(가) 카드 ${e.count}장을 돌려줬어요.`, 2400);
        break;
      case 'play': {
        this.trickLen++;
        const mine = e.seat === me && this.pending?.idx && this.pending.cards.length === e.cards.length;
        const idx = mine ? this.pending.idx : e.seat === me ? this.findIdx(e.cards) : null;
        if (e.seat === me) this.view.selected.clear();
        $('#hud-table').textContent = `${this.pname(e.seat)}: ${cardsText(e.cards)}`;
        await view.animPlay(e.seat, e.cards, this.trickLen, idx);
        this.audio.place(e.cards.length);
        await sleep(120);
        break;
      }
      case 'pass':
        this.audio.pass();
        await view.animPass(e.seat);
        break;
      case 'clear':
        await sleep(350);
        this.audio.sweep();
        await view.animClear();
        this.trickLen = 0;
        $('#hud-table').textContent = `${this.pname(e.lead)}이(가) 새로 시작해요`;
        break;
      case 'out': {
        const t = e.seat === me ? `🎉 다 털었어요! ${e.place + 1}등` : `🎉 ${this.pname(e.seat)} ${e.place + 1}등으로 털었어요`;
        banner(t);
        this.audio.out();
        break;
      }
      case 'roundEnd':
        this.audio.bell();
        view.revo = false;
        view.pileGlow.material.color.set(0xffe6a0);
        await Promise.all([view.animInk(10, 0.4), this.showRound(e, s)]);
        break;
      case 'over':
        break;
    }
  }

  findIdx(cards) {
    const used = new Set();
    return cards
      .map((c) => {
        const i = this.view.handRanks.findIndex((r, k) => r === c && !used.has(k));
        if (i >= 0) used.add(i);
        return i;
      })
      .filter((i) => i >= 0);
  }

  /** 판 결과: 자리 이름 + 점수 (잠깐 보였다 사라짐, 누르면 바로 닫힘) */
  async showRound(e, s) {
    const titles = titlesFor(s.pc.n);
    const el = $('#pc-result');
    el.innerHTML = `<h3>🔔 ${e.round}판 끝</h3><ol>${e.order
      .map((seat, k) => `<li class="${seat === s.mySeat ? 'me' : ''}"><span class="t">${titles[k]}</span><span class="n">${esc(this.pname(seat))}</span><b>+${e.points[seat]}</b></li>`)
      .join('')}</ol>${e.round < s.pc.rounds ? '<p>다음 판: 머슴이 가장 좋은 카드 2장을 영의정에게 바쳐요</p>' : ''}`;
    el.hidden = false;
    await sleep(e.round < s.pc.rounds ? 3000 : 1800);
    el.hidden = true;
  }

  // ---------- 그리기 ----------
  render() {
    const s = this.state;
    const v = this.v;
    if (!v) return;
    const me = s.mySeat;
    $('#hud-round').textContent = v.phase === 'over' ? '끝!' : `${v.round}판 / ${v.rounds}`;
    // 점수판
    const order = s.players.map((_, i) => i).sort((a, b) => v.scores[b] - v.scores[a]);
    $('#pc-scores').innerHTML = order
      .map((i) => `<div class="${i === me ? 'me' : ''}${v.turn === i && v.phase !== 'over' ? ' turn' : ''}"><span>${esc(s.players[i].emoji)} ${esc(s.players[i].name)}</span><b>${v.scores[i]}</b></div>`)
      .join('');
    // 안내
    let msg = '';
    if (v.phase === 'over') msg = '게임 끝!';
    else if (v.phase === 'revolt') msg = v.revolt.seat === me ? "도깨비 2장! '혁명 선언'하면 이번 판 바치기 없음, '그냥 하기'면 바치기 진행" : `${this.pname(v.revolt.seat)}이(가) 혁명을 고르는 중…`;
    else if (v.phase === 'swap') msg = v.swap.to === me ? `${this.pname(v.swap.from)}에게 돌려줄 카드 ${v.swap.count}장을 골라 '돌려주기'` : `${this.pname(v.swap.to)}이(가) 돌려줄 카드를 고르는 중…`;
    else if (v.turn === me) msg = v.top ? `${v.top.cards.length}장, ${v.revo ? '더 큰 숫자' : '더 작은 숫자(높은 단계)'}로 내거나 넘겨요` : '새로 시작! 같은 단계 카드를 원하는 만큼 내요';
    else msg = `${this.pname(v.turn)} 차례`;
    $('#hud-table').textContent = msg;
    this.view.setTurn(v.phase === 'over' ? -1 : v.turn);
    this.renderButtons();
  }

  renderButtons() {
    const v = this.v;
    const play = $('#pc-play');
    if (!play || !v) return;
    const can = this.myTurn;
    const swap = this.swapping;
    const pass = $('#pc-pass');
    if (this.revolting) {
      // 혁명 고르기: 내기 = 혁명 선언, 넘기기 = 그냥 하기
      this.view.handEnabled = false;
      play.textContent = '👹 혁명 선언';
      play.disabled = !can;
      play.classList.toggle('ready', can);
      pass.textContent = '그냥 하기';
      pass.disabled = !can;
      $('#pc-actions').hidden = this.me < 0;
      return;
    }
    pass.textContent = '넘기기';
    this.view.handEnabled = can;
    const sel = this.view.selectedRanks();
    const need = swap ? v.swap.count : 0;
    play.textContent = swap ? `돌려주기 (${sel.length}/${need})` : sel.length ? `내기 ${sel.length}장` : '내기';
    play.disabled = !can || !sel.length;
    play.classList.toggle('ready', can && sel.length > 0 && (swap ? sel.length === need : !whyNot(this.fakeG(), this.me, sel)));
    pass.disabled = !can || swap || !v.top;
    $('#pc-actions').hidden = this.me < 0;
  }

  // ---------- 끝 ----------
  async showEnd(s) {
    const v = s.pc;
    const win = v.winners[0];
    const meWin = win === s.mySeat;
    banner(meWin ? '🏆 내가 1등!' : `🏆 ${this.pname(win)} 1등!`);
    if (meWin || s.mySeat < 0) {
      this.audio.win();
      confetti(3, ['#c8452f', '#e7c46a', '#2f6b5a', '#2f4f8a', '#ffffff']);
    } else this.audio.lose();
    await sleep(1500);
    if (this.state !== s) return;
    const host = s.hostId === s.me;
    const rows = v.ranking
      .map((i, k) => `<li class="${k === 0 ? 'win' : ''}"><span>${k + 1}등 ${esc(this.pname(i))}${i === s.mySeat ? ' (나)' : ''}</span><b>${v.scores[i]}점</b></li>`)
      .join('');
    const res = await modal({
      title: `🏆 ${esc(this.pname(win))} 우승!`,
      html: `<ul class="pc-final">${rows}</ul><p class="note">${v.rounds}판 점수 합계 · 같으면 마지막 판 등수가 높은 사람</p>`,
      buttons:
        s.mySeat < 0
          ? [{ label: '확인', value: null, primary: true }]
          : [{ label: '메뉴로', value: 'menu' }, ...(host ? [{ label: '🔁 한 게임 더', value: 'again', primary: true }] : [{ label: '방장을 기다릴게요', value: 'wait', primary: true }])],
    });
    if (res === 'menu') return this.onMenu?.();
    if (res === 'again') {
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
