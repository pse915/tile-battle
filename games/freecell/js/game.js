// 프리셀 진행: 누르기·끌기 → 규칙 확인 → 옮기기, 되돌리기, 힌트(워커 풀이), 시간·기록·이어서 하기
import { $, toast, modal, confetti } from '../../../shared/ui-core.js';
import {
  HOME, deal, clone, move, canMove, whyNot, fits, runLength, autoHome, finishable, isWon, legalMoves, quickTarget,
  solve, homeCount, cardName, rankOf, suitOf, dailyNo,
} from './rules.js';

export const clockText = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
export const NO_STATS = { won: 0, time: 0, moves: 0, daily: [] };

export class FreeCellGame {
  constructor(stage, shell, audio) {
    Object.assign(this, { stage, shell, audio });
    this.g = null;
    this.active = false;
    this.guide = null; // 튜토리얼: 허락할 수를 고르는 함수
    this.run = 0;
    stage.onTap = (at) => this.tap(at);
    stage.onDrop = (from, n, at) => this.drop(from, n, at);
    stage.canGrab = (place, n) => this.grab(place, n);
    this.last = performance.now();
    stage.frame.add(() => this.clock());
    document.addEventListener('keydown', (e) => {
      if (!this.active || this.guide || !$('#modal').hidden || $('.screen.is-active')) return;
      if (e.code === 'KeyZ') this.undo();
      else if (e.code === 'KeyH') this.hint();
      else if (e.key === 'Escape') this.clearSel();
    });
    window.addEventListener('pagehide', () => this.save());
    // 화면을 돌리면 버튼 막대의 자리가 조금 늦게 바뀌므로, 막대 크기가 바뀔 때와 잠시 뒤에 다시 잼
    const again = () => this.active && this.margins();
    this.sizer = new ResizeObserver(again);
    window.addEventListener('resize', () => {
      again();
      setTimeout(again, 250);
    });
  }

  // ---------- 시작 ----------
  /** saved: { log, time, hints } 이면 이어서 */
  start(no, saved = null) {
    this.no = no;
    this.guide = null;
    this.log = [];
    this.past = [];
    this.time = saved?.time || 0;
    this.hints = saved?.hints || 0;
    this.begin(deal(no));
    const ups = this.lift(); // 처음부터 나와 있는 A는 바로 홈으로 (힌트 계산도 이 상태에서 시작)
    if (saved) {
      try {
        for (const [from, to, n] of saved.log) this.apply({ from, to, n });
      } catch {
        // 저장값이 깨졌으면 처음부터
        this.g = deal(no);
        this.lift();
        this.log = [];
        this.past = [];
      }
      this.stage.layout(this.g, { instant: true });
    } else {
      this.stage.deal(this.g, ups);
      this.audio.shuffle();
      ups.forEach((c, i) => this.audio.home(rankOf(c), 1.1 + i * 0.1));
    }
    this.save();
    this.info();
  }

  begin(g) {
    this.stage.stopCascade();
    this.g = this.stage.g = g;
    this.sel = null;
    this.plan = null;
    this.over = false;
    this.run++;
    this.shell.enterHud();
    this.bar();
    this.active = true;
    this.stage.setTitleMode(false);
    this.stage.mark([]);
    this.stage.select(null, true);
    this.stage.cards.forEach((m) => (m.visible = false));
    this.margins();
    this.stage.snapCamera();
  }

  /** 튜토리얼용 판 */
  startBoard(g) {
    this.no = 0;
    this.log = [];
    this.past = [];
    this.time = this.hints = 0;
    this.guide = () => false;
    this.guideMarks = null;
    this.begin(g);
    this.info();
  }

  exit() {
    this.save();
    this.active = false;
    this.guide = null;
    this.run++;
    this.stage.mark([]);
    this.stage.select(null, true);
    this.stage.stopCascade();
  }

  bar() {
    $('#hud-body').innerHTML = `
      <div class="fc-bar">
        <button class="btn small" id="fc-undo">↩<span>되돌리기</span></button>
        <button class="btn small" id="fc-hint">💡<span>힌트</span></button>
        <button class="btn small" id="fc-again">🔄<span>처음부터</span></button>
        <button class="btn small" id="fc-new">🃏<span>새 판</span></button>
      </div>`;
    this.sizer.disconnect();
    this.sizer.observe($('.fc-bar'));
    $('#fc-undo').onclick = () => this.undo();
    $('#fc-hint').onclick = () => this.hint();
    $('#fc-again').onclick = () => this.again();
    $('#fc-new').onclick = () => !this.guide && !this.over && this.onNew?.();
  }

  /** 버튼이 차지하는 만큼 판을 안쪽에 */
  margins() {
    const top = $('.hud-top').getBoundingClientRect();
    const b = $('.fc-bar').getBoundingClientRect();
    const beside = b.height > b.width; // 가로로 누운 휴대폰: 버튼이 오른쪽
    this.stage.setMargin(
      beside
        ? { top: top.bottom + 4, bottom: 6, left: 8, right: innerWidth - b.left + 6 }
        : { top: top.bottom + 8, bottom: innerHeight - b.top + 6, left: 6, right: 6 },
    );
  }

  clock() {
    const now = performance.now();
    const dt = Math.min(1, (now - this.last) / 1000);
    this.last = now;
    if (!this.active || this.over || this.guide || !$('#modal').hidden || $('.screen.is-active')) return;
    const before = Math.floor(this.time);
    this.time += dt;
    if (Math.floor(this.time) !== before) this.info();
  }

  info() {
    if (!this.active) return;
    $('#hud-round').textContent = this.guide ? '튜토리얼' : `${this.no === dailyNo() ? '오늘의 판 ' : ''}${this.no}번`;
    $('#hud-table').textContent = this.guide ? '' : `⏱ ${clockText(this.time)}   ${this.log.length}수   홈 ${homeCount(this.g)}/52`;
    $('#fc-undo').classList.toggle('is-off', !this.past.length);
  }

  save() {
    if (!this.active || this.guide) return;
    // 한 수도 두지 않은 판은 저장할 것이 없음
    const game = this.over || !this.log.length ? null : { no: this.no, log: this.log, time: Math.round(this.time), hints: this.hints };
    this.shell.store.save('game', game);
  }

  // ---------- 옮기기 ----------
  /** 규칙대로 옮기고 저절로 올라간 카드 목록을 돌려줌 (화면은 건드리지 않음) */
  apply(m) {
    const before = clone(this.g);
    move(this.g, m.from, m.to, m.n);
    this.past.push(before);
    this.log.push([m.from, m.to, m.n]);
    return this.guide ? [] : this.lift();
  }

  /** 홈으로 저절로 올리고, 올라간 카드 목록을 돌려줌 */
  lift() {
    const was = clone(this.g);
    return autoHome(this.g, finishable(this.g)).map((from) => (from < 8 ? was.cols[from].pop() : was.free[from - 8]));
  }

  play(m) {
    if (this.guide && !this.guide(m)) {
      toast('표시된 카드를 움직여 보세요.');
      this.clearSel();
      return false;
    }
    const top = m.from < 8 ? this.g.cols[m.from].at(-m.n) : this.g.free[m.from - 8];
    const ups = this.apply(m);
    // 힌트대로 두는 동안에는 찾아 둔 풀이를 이어서 씀
    const p = this.plan?.[0];
    this.plan = p && p.from === m.from && p.to === m.to && p.n === m.n && this.plan.length > 1 ? this.plan.slice(1) : null;
    this.sel = null;
    this.stage.mark([]);
    this.stage.select(null, true);
    const step = ups.length > 12 ? 0.06 : 0.1;
    this.stage.layout(this.g, { delays: new Map(ups.map((c, i) => [c, 0.16 + i * step])) });
    if (m.to === HOME) this.audio.home(rankOf(top));
    else this.audio.place();
    ups.forEach((c, i) => this.audio.home(rankOf(c), 0.3 + i * step));
    this.save();
    this.info();
    this.onMove?.(m);
    if (this.guide) return true;
    if (isWon(this.g)) this.win(0.6 + ups.length * step);
    else if (!legalMoves(this.g).length) this.stuck();
    return true;
  }

  /** 끌기 시작: 집을 수 있으면 카드 목록 */
  grab(place, n) {
    if (!this.active || this.over || place === HOME) return null;
    const col = place < 8 ? this.g.cols[place] : null;
    if (col ? !n || runLength(col) < n : this.g.free[place - 8] < 0) return null;
    this.clearSel();
    this.audio.pick();
    this.stage.mark(this.targets(place, n, true));
    return col ? col.slice(-n) : [this.g.free[place - 8]];
  }

  drop(from, n, at) {
    this.stage.mark([]);
    if (at && at.place !== from) {
      const why = whyNot(this.g, from, at.place, n);
      if (!why && this.play({ from, to: at.place, n })) return;
      if (why) {
        toast(why, 2200);
        this.audio.error();
      }
    }
    this.stage.layout(this.g);
  }

  /** 놓을 수 있는 자리 (표시용: 홈은 12+무늬) */
  targets(from, n, exact = false) {
    const out = [];
    for (let to = 0; to < 12; to++) if (this.bestN(from, to, n, exact)) out.push(to);
    const c = from < 8 ? this.g.cols[from].at(-1) : this.g.free[from - 8];
    if (n === 1 && canMove(this.g, from, HOME)) out.push(12 + suitOf(c));
    return out;
  }

  /** 누른 장수로 안 되면 그 줄에서 맞는 장수를 찾아 줌 (0이면 못 감) */
  bestN(from, to, n, exact = false) {
    if (canMove(this.g, from, to, n)) return n;
    if (exact || from >= 8 || to >= 8 || !this.g.cols[to].length) return 0;
    for (let k = runLength(this.g.cols[from]); k > 0; k--) if (canMove(this.g, from, to, k)) return k;
    return 0;
  }

  clearSel() {
    this.sel = null;
    this.stage.mark((this.guide && this.guideMarks) || []); // 튜토리얼 표시는 남겨 둠
    this.stage.select(null);
  }

  tap(at) {
    if (!this.active || this.over) return;
    if (!at) return this.clearSel();
    const s = this.sel;
    if (s?.place === at.place) {
      // 같은 카드를 다시 누르면 홈 → 프리셀로. 같은 줄의 다른 카드를 누르면 장수만 바꿔 고름
      if (s.place < 8 && Math.min(at.n, runLength(this.g.cols[s.place])) !== s.n) return this.pick(at.place, at.n);
      const to = s.n === 1 ? quickTarget(this.g, s.place) : -1;
      if (to < 0) return this.clearSel();
      this.play({ from: s.place, to, n: 1 });
      return;
    }
    if (s) {
      const n = this.bestN(s.place, at.place, s.n);
      if (n) {
        this.play({ from: s.place, to: at.place, n });
        return;
      }
      // 다른 카드를 누른 건 다시 고르는 것으로 봄. 빈 자리이거나 장수가 모자라면 이유를 알려 줌
      const why = whyNot(this.g, s.place, at.place, s.n);
      const src = s.place < 8 ? this.g.cols[s.place].at(-s.n) : this.g.free[s.place - 8];
      const dst = at.place < 8 ? this.g.cols[at.place].at(-1) : null;
      const again = at.place < 8 ? at.n && !fits(src, dst) : at.place < HOME && this.g.free[at.place - 8] >= 0;
      if (!again) {
        toast(why, 2200);
        this.audio.error();
        return this.clearSel();
      }
    }
    this.pick(at.place, at.n);
  }

  pick(place, n) {
    this.clearSel();
    if (place === HOME) return;
    const col = place < 8 ? this.g.cols[place] : null;
    if (col ? !n : this.g.free[place - 8] < 0) return;
    // 이어지지 않은 카드를 누르면 그 줄에서 옮길 수 있는 만큼만
    if (col) n = Math.min(n, runLength(col));
    this.sel = { place, n };
    this.stage.select(col ? col.slice(-n) : [this.g.free[place - 8]]);
    this.stage.mark(this.targets(place, n));
    this.audio.pick();
  }

  undo() {
    if (!this.active || this.over || this.guide || !this.past.length) return;
    this.g = this.stage.g = this.past.pop();
    this.log.pop();
    this.plan = null;
    this.sel = null;
    this.stage.mark([]);
    this.stage.select(null, true);
    this.stage.layout(this.g);
    this.audio.undo();
    this.save();
    this.info();
  }

  async again() {
    if (!this.active || this.over || this.guide || !this.log.length) return;
    const ok = await modal({
      title: '🔄 처음부터',
      html: `<p>${this.no}번 판을 처음 나눠 준 모습으로 되돌릴까요?</p>`,
      buttons: [
        { label: '계속하기', value: false },
        { label: '처음부터', value: true, primary: true },
      ],
    });
    if (ok) this.start(this.no);
  }

  // ---------- 힌트 ----------
  findWay(g) {
    return new Promise((resolve) => {
      const direct = () => resolve(solve(g, 15000)); // 워커를 못 쓰는 브라우저: 짧게만 직접 찾기
      try {
        this.worker ||= new Worker(new URL('./solver.js', import.meta.url), { type: 'module' });
      } catch {
        return direct();
      }
      this.worker.onmessage = (e) => resolve(e.data);
      this.worker.onerror = () => {
        this.worker = null;
        direct();
      };
      this.worker.postMessage({ g, limit: 60000 });
    });
  }

  async hint() {
    if (!this.active || this.over || this.guide || this.thinking) return;
    this.clearSel();
    if (!this.plan) {
      const g = this.g;
      const at = this.log.length;
      this.thinking = true;
      $('#fc-hint').classList.add('is-off');
      const r = await this.findWay(clone(g));
      this.thinking = false;
      $('#fc-hint')?.classList.remove('is-off');
      // 계산하는 동안 판이 바뀌었으면 버림
      if (!this.active || this.over || g !== this.g || at !== this.log.length) return;
      if (!r.moves) {
        this.audio.error();
        toast(r.proven ? '여기서는 끝까지 풀 수 없어요. 되돌리기로 돌아가 보세요.' : '풀이를 찾지 못했어요. 몇 수 되돌린 뒤 다시 눌러 보세요.', 3200);
        return;
      }
      this.plan = r.moves;
    }
    const m = this.plan[0];
    const cards = m.from < 8 ? this.g.cols[m.from].slice(-m.n) : [this.g.free[m.from - 8]];
    this.hints++;
    this.sel = { place: m.from, n: m.n };
    this.stage.select(cards);
    this.stage.mark([m.to === HOME ? 12 + suitOf(cards[0]) : m.to], true);
    const dst = m.to < 8 ? this.g.cols[m.to].at(-1) : null;
    const where = m.to === HOME ? '홈으로' : m.to >= 8 ? '프리셀로' : dst == null ? '빈 줄로' : `${cardName(dst)} 위로`;
    toast(`💡 ${cardName(cards[0])}${m.n > 1 ? `부터 ${m.n}장을` : ''} ${where}`, 2600);
    this.audio.hint();
    this.save();
  }

  // ---------- 끝 ----------
  async stuck() {
    const run = this.run;
    const r = await modal({
      title: '옮길 곳이 없어요',
      html: '<p>더 놓을 자리가 없어요. 몇 수 되돌리거나 처음부터 다시 해 보세요.</p>',
      buttons: [
        { label: '처음부터', value: 'again' },
        { label: '되돌리기', value: 'undo', primary: true },
      ],
    });
    if (run !== this.run) return;
    if (r === 'undo') this.undo();
    else this.start(this.no);
  }

  /** 기록 저장. 새로 세운 기록 이름을 돌려줌 (힌트를 쓴 판은 최고 기록에서 뺌) */
  record(time, n) {
    const s = { ...NO_STATS, ...this.shell.store.load('stats', {}) };
    const news = [];
    s.won++;
    if (!this.hints) {
      if (s.time && time < s.time) news.push('가장 빠른 시간');
      if (s.moves && n < s.moves) news.push('가장 적은 수');
      s.time = Math.min(s.time || time, time);
      s.moves = Math.min(s.moves || n, n);
    }
    if (this.no === dailyNo() && !s.daily.includes(this.no)) s.daily = [...s.daily, this.no];
    this.shell.store.save('stats', s);
    return news;
  }

  async win(delay) {
    const run = this.run;
    this.over = true;
    this.save();
    const time = Math.max(1, Math.round(this.time));
    const n = this.log.length;
    const news = this.record(time, n);
    await new Promise((r) => setTimeout(r, delay * 1000));
    if (run !== this.run) return;
    this.audio.win();
    confetti(4);
    await this.stage.cascade();
    if (run !== this.run) return;
    const v = await modal({
      title: '🎉 다 풀었어요!',
      html: `<dl class="fc-result"><div><dt>시간</dt><dd>${clockText(time)}</dd></div><div><dt>옮긴 수</dt><dd>${n}수</dd></div><div><dt>힌트</dt><dd>${this.hints}번</dd></div></dl>
        ${news.length ? `<p class="fc-record">새 기록: ${news.join(', ')}</p>` : ''}<p class="note">${this.no}번 판이에요. 친구에게 번호를 알려 주면 똑같은 판으로 겨룰 수 있어요.${this.hints ? ' 힌트를 쓴 판은 최고 기록에 들어가지 않아요.' : ''}</p>`,
      buttons: [
        { label: '메뉴', value: 'menu' },
        { label: '같은 판 다시', value: 'again' },
        { label: '새 판', value: 'new', primary: true },
      ],
    });
    if (run !== this.run) return;
    if (v === 'new') this.onNew?.(true);
    else if (v === 'again') this.start(this.no);
    else this.onMenu?.();
  }
}
