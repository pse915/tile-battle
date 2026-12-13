// 스도쿠 진행: 칸 고르기 → 숫자 놓기·메모, 겹침 표시, 되돌리기, 이유를 알려 주는 힌트, 시간·기록·이어서 하기
import { $, toast, modal, confetti } from '../../../shared/ui-core.js';
import { shape, levelOf, conflicts, isDone, candidates, hintFor, explain, dailyNo, DAILY_LEVEL } from './rules.js';

export const clockText = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
export const NO_STATS = { won: {}, time: {}, daily: [] };

export class SudokuGame {
  constructor(stage, shell, audio) {
    Object.assign(this, { stage, shell, audio });
    this.active = false;
    this.guide = null; // 튜토리얼: { cell, digits, note } 만 허락
    this.run = 0;
    stage.onTap = (i) => this.tap(i);
    this.last = performance.now();
    stage.frame.add(() => this.clock());
    document.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('pagehide', () => this.save());
    // 화면을 돌리면 버튼 자리가 조금 늦게 바뀌므로, 크기가 바뀔 때와 잠시 뒤에 다시 잼
    const again = () => this.active && this.margins();
    this.sizer = new ResizeObserver(again);
    window.addEventListener('resize', () => {
      again();
      setTimeout(again, 250);
    });
  }

  // ---------- 시작 ----------
  /** p: generate()가 만든 문제, saved: { v, notes, time, hints, known } 이면 이어서 */
  start(p, saved = null) {
    this.guide = null;
    this.begin(p, saved);
    if (!saved) this.audio.open();
    this.save();
  }

  begin(p, saved = null) {
    this.p = p;
    this.n = p.n;
    this.v = (saved?.v || p.given).slice();
    this.notes = (saved?.notes || Array(p.given.length).fill(0)).slice();
    this.known = { ...saved?.known };
    this.time = saved?.time || 0;
    this.hints = saved?.hints || 0;
    this.past = [];
    this.sel = -1;
    this.memo = false;
    this.tip = null;
    this.over = false;
    this.run++;
    this.shell.enterHud();
    this.panel();
    this.active = true;
    this.stage.setTitleMode(false);
    this.stage.useBoard(this.n);
    this.margins();
    this.paint({ instant: !!saved, wave: !saved });
  }

  exit() {
    this.save();
    this.active = false;
    this.guide = null;
    this.run++;
  }

  panel() {
    $('#hud-body').innerHTML = `
      <div class="sd-panel">
        <div class="sd-tools">
          <button class="btn small" id="sd-undo">↩<span>되돌리기</span></button>
          <button class="btn small" id="sd-erase">🧽<span>지우기</span></button>
          <button class="btn small" id="sd-memo" aria-pressed="false">✏️<span>메모</span></button>
          <button class="btn small" id="sd-hint">💡<span>힌트</span></button>
        </div>
        <div class="sd-keys n${this.n}">
          ${Array.from({ length: this.n }, (_, k) => `<button class="sd-key" data-d="${k + 1}" aria-label="${k + 1}">${k + 1}<small></small></button>`).join('')}
        </div>
        <div class="sd-tip" id="sd-tip" role="status" aria-live="polite" hidden>
          <p></p>
          <div><button class="btn small" id="sd-tip-close">닫기</button><button class="btn small primary" id="sd-tip-go"></button></div>
        </div>
      </div>`;
    this.sizer.disconnect();
    this.sizer.observe($('.sd-panel'));
    $('#sd-undo').onclick = () => this.undo();
    $('#sd-erase').onclick = () => this.erase();
    $('#sd-memo').onclick = () => this.toggleMemo();
    $('#sd-hint').onclick = () => this.hint();
    $('#sd-tip-close').onclick = () => this.closeTip();
    $('#sd-tip-go').onclick = () => this.useTip();
    document.querySelectorAll('.sd-key').forEach((b) => (b.onclick = () => this.enter(Number(b.dataset.d))));
  }

  /** 버튼이 차지하는 만큼 판을 안쪽에 */
  margins() {
    const top = $('.hud-top').getBoundingClientRect().bottom;
    const b = $('.sd-panel').getBoundingClientRect();
    if (innerWidth > innerHeight) {
      // 가로 화면: 버튼이 오른쪽. 튜토리얼 말풍선은 왼쪽
      const left = this.guide ? $('#tut-bubble').getBoundingClientRect().right + 8 : 8;
      this.stage.setMargin({ top: top + 6, bottom: 8, left, right: innerWidth - b.left + 8 });
    } else this.stage.setMargin({ top: top + 8, bottom: innerHeight - b.top + 8, left: 4, right: 4 }, this.guide ? 1 : 0.5);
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

  get title() {
    const { level, no } = this.p;
    return `${level === DAILY_LEVEL && no === dailyNo() ? '오늘의 문제 ' : ''}${levelOf(level).name} ${no}번`;
  }

  info() {
    if (!this.active) return;
    const left = this.v.filter((d) => !d).length;
    $('#hud-round').textContent = this.guide ? '튜토리얼' : this.title;
    $('#hud-table').textContent = this.guide ? '' : `⏱ ${clockText(this.time)}   남은 칸 ${left}`;
  }

  /** 판·숫자 버튼 다시 그리기 */
  paint(opt) {
    const tip = this.tip;
    const u = tip && (tip.other ?? tip.unit);
    const bad = conflicts(this.n, this.v);
    if (tip?.kind === 'wrong') tip.cells.forEach((i) => bad.add(i));
    this.stage.paint(
      {
        v: this.v,
        given: this.p.given,
        notes: this.notes,
        sel: this.sel,
        bad,
        hint: tip && { cells: tip.cells, main: tip.place?.[0], unit: u == null ? null : shape(this.n).units[u] },
      },
      opt,
    );
    const here = this.sel >= 0 ? this.notes[this.sel] : 0;
    document.querySelectorAll('.sd-key').forEach((b) => {
      const d = Number(b.dataset.d);
      const left = this.n - this.v.filter((x) => x === d).length;
      b.querySelector('small').textContent = left > 0 ? left : '✓';
      b.classList.toggle('is-off', left <= 0);
      b.classList.toggle('is-noted', this.memo && !!(here & (1 << (d - 1))));
    });
    $('.sd-keys').classList.toggle('is-memo', this.memo);
    $('#sd-memo').classList.toggle('is-on', this.memo);
    $('#sd-memo').setAttribute('aria-pressed', this.memo);
    $('#sd-undo').classList.toggle('is-off', !this.past.length);
    this.info();
  }

  save() {
    if (!this.active || this.guide) return;
    const same = this.v.every((d, i) => d === this.p.given[i]) && !this.notes.some((m) => m);
    // 아무것도 하지 않은 판은 저장할 것이 없음
    const game = this.over || same ? null : { p: this.p, v: this.v, notes: this.notes, known: this.known, time: Math.round(this.time), hints: this.hints };
    this.shell.store.save('game', game);
  }

  // ---------- 조작 ----------
  key(e) {
    if (!this.active || !$('#modal').hidden || $('.screen.is-active') || e.ctrlKey || e.metaKey || e.altKey) return;
    const d = /^(Digit|Numpad)[1-9]$/.test(e.code) ? Number(e.code.at(-1)) : 0;
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (d) {
      if (d <= this.n) this.enter(d);
    } else if (step) {
      const r = (Math.floor(this.sel / this.n) + step[0] + this.n) % this.n;
      const c = ((this.sel % this.n) + step[1] + this.n) % this.n;
      this.tap(this.sel < 0 ? 0 : r * this.n + c);
    } else if (['Backspace', 'Delete'].includes(e.key) || /^(Digit|Numpad)0$/.test(e.code)) this.erase();
    else if (e.code === 'KeyN') this.toggleMemo();
    else if (e.code === 'KeyZ') this.undo();
    else if (e.code === 'KeyH') this.hint();
    else if (e.key === 'Escape') {
      if (this.tip) this.closeTip();
      else this.tap(-1);
    } else return;
    e.preventDefault();
  }

  tap(i) {
    if (!this.active || this.over) return;
    if (this.guide && i !== this.guide.cell) return;
    this.hideTip();
    if (i !== this.sel && i >= 0) this.audio.select();
    this.sel = i;
    this.paint();
  }

  toggleMemo() {
    if (!this.active || this.over || (this.guide && !this.guide.note)) return;
    this.memo = !this.memo;
    this.paint();
  }

  remember() {
    this.past.push({ v: this.v.slice(), notes: this.notes.slice() });
  }

  /** 고른 칸을 고칠 수 있는지 (안 되면 이유를 알려 줌) */
  ready() {
    if (!this.active || this.over) return false;
    if (this.guide) return true;
    this.hideTip();
    if (this.sel < 0) toast('숫자를 넣을 칸을 먼저 눌러 주세요.');
    else if (this.p.given[this.sel]) toast('처음부터 있던 숫자는 바꿀 수 없어요.');
    else return true;
    this.audio.error();
    this.paint();
    return false;
  }

  enter(d) {
    if (!this.ready() || (this.guide && !this.allowed(d))) return;
    const i = this.sel;
    if (this.memo) {
      if (this.v[i]) return toast('메모는 빈 칸에만 할 수 있어요.');
      this.remember();
      this.notes[i] ^= 1 << (d - 1);
      this.audio.note();
      this.after();
      return;
    }
    if (this.v[i] === d) this.erase(); // 같은 숫자를 또 누르면 빼기
    else this.place(i, d);
  }

  allowed(d) {
    const g = this.guide;
    if (!g.digits?.includes(d)) toast(g.digits ? '말풍선을 다시 읽고 다른 숫자를 눌러 보세요.' : '다음을 눌러 주세요.');
    else if (g.note && !this.memo) toast('먼저 ✏️ 메모를 켜 보세요.');
    else return true;
    this.audio.error();
    return false;
  }

  /** 숫자 놓기: 같은 줄·상자의 메모에서 그 숫자를 지움 */
  place(i, d) {
    this.remember();
    const s = shape(this.n);
    this.v[i] = d;
    this.notes[i] = 0;
    for (const j of s.peers[i]) this.notes[j] &= ~(1 << (d - 1));
    const bad = conflicts(this.n, this.v);
    if (bad.has(i)) this.audio.error();
    else this.audio.place(d);
    this.after();
    if (isDone(this.n, this.v)) {
      this.win(i);
      return;
    }
    const full = s.of[i].filter((k) => s.units[k].every((j) => this.v[j] && !bad.has(j)));
    if (full.length) {
      this.stage.hop([...new Set(full.flatMap((k) => s.units[k]))], i);
      this.audio.line();
    }
  }

  erase() {
    if (this.guide || !this.ready()) return;
    const i = this.sel;
    if (!this.v[i] && !this.notes[i]) return;
    this.remember();
    this.v[i] = this.notes[i] = 0;
    this.audio.erase();
    this.after();
  }

  after() {
    this.paint();
    this.save();
    this.onAct?.();
  }

  undo() {
    if (!this.active || this.over || this.guide || !this.past.length) return;
    this.hideTip();
    Object.assign(this, this.past.pop());
    this.audio.undo();
    this.after();
  }

  /** 빈 칸마다 들어갈 수 있는 숫자를 모두 메모 */
  fillNotes() {
    this.hideTip();
    this.remember();
    this.notes = [...candidates(this.n, this.v, this.known)];
    this.audio.note();
    this.after();
  }

  reset() {
    this.start(this.p);
  }

  // ---------- 힌트: 어디를 왜 보면 되는지 알려 주고, 원하면 대신 해 줌 ----------
  hint() {
    if (!this.active || this.over || this.guide || this.tip) return;
    const st = hintFor(this.p, this.v, this.known);
    if (!st) return;
    this.hints++;
    this.showTip(st);
    this.save();
  }
  showTip(st) {
    this.tip = st;
    this.sel = -1;
    $('#sd-tip p').innerHTML = `💡 ${explain(this.n, st)}`;
    $('#sd-tip-go').textContent = st.kind === 'wrong' ? '지우기' : st.place ? '채우기' : '다음 단계';
    $('#sd-tip').hidden = false;
    this.audio.hint();
    this.paint();
  }
  hideTip() {
    this.tip = null;
    $('#sd-tip').hidden = true;
  }
  closeTip() {
    if (!this.tip) return;
    if (this.tip.place) this.sel = this.tip.place[0];
    this.hideTip();
    this.paint();
  }
  useTip() {
    const st = this.tip;
    if (!st) return;
    this.hideTip();
    if (st.place) {
      this.sel = st.place[0];
      this.place(...st.place);
      return;
    }
    if (st.kind === 'wrong') {
      this.remember();
      st.cells.forEach((i) => (this.v[i] = 0));
      this.audio.erase();
      this.after();
      return;
    }
    // 올 수 없는 숫자를 기억해 두고(메모에서도 지움) 이어지는 단계로
    if (st.elim.some(([i, m]) => this.notes[i] & m)) this.remember();
    for (const [i, m] of st.elim) {
      this.known[i] = (this.known[i] || 0) | m;
      this.notes[i] &= ~m;
    }
    this.save();
    const next = hintFor(this.p, this.v, this.known);
    if (next) this.showTip(next);
    else this.paint();
  }

  // ---------- 끝 ----------
  /** 기록 저장. 새 기록이면 true (힌트를 쓴 판은 최고 기록에서 뺌) */
  record(time) {
    const s = { ...NO_STATS, ...this.shell.store.load('stats', {}) };
    const { level, no } = this.p;
    const old = s.time[level];
    s.won = { ...s.won, [level]: (s.won[level] || 0) + 1 };
    if (!this.hints) s.time = { ...s.time, [level]: Math.min(old || time, time) };
    if (level === DAILY_LEVEL && no === dailyNo() && !s.daily.includes(no)) s.daily = [...s.daily, no];
    this.shell.store.save('stats', s);
    return !this.hints && !!old && time < old;
  }

  async win(from) {
    const run = this.run;
    this.over = true;
    this.save();
    this.sel = -1;
    this.paint();
    const time = Math.max(1, Math.round(this.time));
    const best = this.record(time);
    this.audio.win();
    this.stage.wave(from);
    confetti(3);
    await new Promise((r) => setTimeout(r, 2300));
    if (run !== this.run) return;
    const name = levelOf(this.p.level).name;
    const v = await modal({
      title: '🎉 다 풀었어요!',
      html: `<dl class="sd-result"><div><dt>단계</dt><dd>${name}</dd></div><div><dt>시간</dt><dd>${clockText(time)}</dd></div><div><dt>힌트</dt><dd>${this.hints}번</dd></div></dl>
        ${best ? '<p class="sd-record">새 기록: 가장 빠른 시간</p>' : ''}<p class="note">${name} ${this.p.no}번이에요. 친구에게 단계와 번호를 알려 주면 똑같은 문제로 겨룰 수 있어요.${this.hints ? ' 힌트를 쓴 판은 최고 기록에 들어가지 않아요.' : ''}</p>`,
      buttons: [
        { label: '메뉴', value: 'menu' },
        { label: '새 문제', value: 'new', primary: true },
      ],
    });
    if (run !== this.run) return;
    if (v === 'new') this.onNew?.(this.p.level);
    else this.onMenu?.();
  }
}
