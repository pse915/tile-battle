// 눈썰미 탑 — 실시간 진행: 카운트다운, 내 누르기, 봇 반응, 틀림 벌칙, 결과
import * as ui from '../../../shared/ui-core.js';
import { newGame, tap, answerFor, giftTarget, top, rankOf, botDelay, BOT_MISS, PENALTY, MODE_NAMES, SYMBOLS } from './rules.js';
import { SEAT_COLORS } from './scene.js';

const $ = ui.$;
const BOT_NAMES = ['다람이', '부엉이', '여우비'];
const BOT_FACES = ['🐿️', '🦉', '🦊'];

const HELP = {
  tower: '가운데 카드와 <b>내 카드</b>에 똑같이 있는 그림을 눌러요. 맞히면 내 카드가 탑 위로! 먼저 다 올리면 승리.',
  well: '가운데 카드와 <b>내 카드</b>에 똑같이 있는 그림을 눌러요. 맞히면 가운데 카드를 가져와요. 많이 모으면 승리.',
  gift: '가운데 카드와 <b>친구 카드</b>에 똑같이 있는 그림을 눌러요. 그 친구에게 카드를 선물! 가장 적게 가지면 승리.',
};

export class TowerGame {
  constructor(stage, shell, audio) {
    this.stage = stage;
    this.shell = shell;
    this.audio = audio;
    this.g = null;
    this.running = false;
    this.onMenu = null;
    this.t = 0;
    stage.frame.add((dt) => this.tick(dt));
    stage.container.addEventListener('pointerdown', (e) => this.onPointer(e));
  }

  /**
   * @param {{mode:string, bots:number, difficulty:string, size:number, solo?:boolean, name?:string}} o
   */
  async start(o) {
    this.o = o;
    const n = o.solo ? 1 : o.bots + 1;
    const g = newGame({ mode: o.mode, n, size: o.size, perPlayer: o.solo ? 15 : 0 });
    this.g = g;
    this.names = [o.name || '나', ...BOT_NAMES.slice(0, n - 1)];
    this.faces = ['🙂', ...BOT_FACES];
    this.lockUntil = 0;
    this.bots = [...Array(n).keys()].map(() => ({ at: Infinity, lock: 0 }));
    this.t = 0;
    this.stats = { right: 0, wrong: 0 };
    this.shell.enterHud();
    this.stage.setTitleMode(false);
    this.stage.setup(n, 0, o.mode);
    this.stage.sync(g);
    $('#hud-round').textContent = `${o.solo ? '혼자 기록 도전' : MODE_NAMES[o.mode]} · 그림 ${g.size}개`;
    $('#hud-body').innerHTML = `
      <ul class="et-chips" id="et-chips"></ul>
      <div class="et-help" id="et-help">${HELP[o.mode]}</div>
      <div class="et-timer" id="et-timer" hidden></div>
      <div class="et-lock" id="et-lock" hidden><b id="et-lock-n"></b><span>앗, 다른 그림이에요!</span></div>
      <div class="et-count" id="et-count" hidden></div>`;
    $('#et-timer').hidden = !o.solo;
    this.renderChips();
    this.running = false;
    if (o.hold) await o.hold;
    if (this.g !== g) return;
    await this.countdown();
    if (this.g !== g) return;
    this.running = true;
    this.t0 = performance.now();
    this.armBots();
  }

  async countdown() {
    const el = $('#et-count');
    el.hidden = false;
    const g = this.g;
    for (const s of ['3', '2', '1', '찾아라!']) {
      if (this.g !== g) return;
      el.textContent = s;
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
      s.length > 1 ? this.audio.go() : this.audio.tick();
      await new Promise((r) => setTimeout(r, s.length > 1 ? 650 : 750));
    }
    el.hidden = true;
  }

  exit() {
    this.g = null;
    this.running = false;
    this.stage.clear();
    this.stage.piles = { center: null, seats: [] };
  }

  renderChips() {
    const g = this.g;
    if (!g) return;
    const unit = g.mode === 'tower' ? '장 남음' : '장';
    $('#et-chips').innerHTML = this.names
      .map(
        (nm, i) => `<li class="et-chip${i === 0 ? ' me' : ''}" style="--c:${SEAT_COLORS[i]}"><span class="av">${this.faces[i]}</span><span class="nm">${ui.esc(nm)}</span><b class="ct">${g.piles[i].length}${unit}</b></li>`,
      )
      .join('');
    if (g.mode !== 'tower') $('#hud-table').textContent = `가운데 ${g.center.length}장`;
    else $('#hud-table').textContent = `탑 ${g.center.length}장`;
  }

  armBots() {
    const g = this.g;
    if (!g) return;
    for (let i = 1; i < g.n; i++) this.bots[i].at = this.t + Math.max(this.bots[i].lock - this.t, 0) + botDelay(this.o.difficulty, g.size);
  }

  tick(dt) {
    if (!this.g || !this.running) return;
    this.t += dt;
    if (this.o.solo) $('#et-timer').textContent = `⏱ ${this.t.toFixed(1)}초`;
    const lock = $('#et-lock');
    if (lock) {
      const left = this.lockUntil - this.t;
      lock.hidden = left <= 0;
      if (left > 0) $('#et-lock-n').textContent = left.toFixed(1);
    }
    for (let i = 1; i < this.g.n; i++) {
      const b = this.bots[i];
      if (this.t < b.at) continue;
      if (Math.random() < BOT_MISS[this.o.difficulty]) {
        b.lock = this.t + PENALTY;
        b.at = b.lock + botDelay(this.o.difficulty, this.g.size) * 0.6;
        this.stage.piles.seats[i].shake();
        continue;
      }
      this.botPlay(i);
      if (!this.g || !this.running) return;
    }
  }

  botPlay(i) {
    const g = this.g;
    if (g.mode === 'gift') {
      // 어려운 봇은 카드를 가장 적게 가진 사람(앞서는 사람)에게 보냄
      const c = top(g.center);
      const opts = c.map((s) => [s, giftTarget(g, i, s)]).filter(([, t]) => t >= 0);
      if (this.o.difficulty === 'hard') opts.sort((a, b) => g.piles[a[1]].length - g.piles[b[1]].length);
      else opts.sort(() => Math.random() - 0.5);
      return this.apply(i, opts[0][0]);
    }
    this.apply(i, answerFor(g, i));
  }

  onPointer(e) {
    if (!this.g || !this.running || this.stage.titleMode || this.shell.tutorialActive) return;
    const hit = this.stage.pickAt(e.clientX, e.clientY);
    if (!hit || hit.sym == null) return;
    if (this.t < this.lockUntil) return this.audio.locked();
    const g = this.g;
    let sym = hit.sym;
    // 같은 그림이면 어느 카드에서 눌러도 됨
    if (g.mode === 'gift') {
      if (hit.where !== 'center' && !top(g.center).includes(sym)) sym = -1;
      if (hit.where === 0) sym = -1;
    } else if (hit.where !== 'center' && hit.where !== 0) sym = -1;
    if (sym < 0 || !this.apply(0, sym)) {
      this.stats.wrong++;
      this.lockUntil = this.t + PENALTY;
      this.audio.wrong();
      hit.pile.shake();
      hit.pile.flash(0xff5a5a);
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(120);
    }
  }

  /** 누르기 적용 + 연출. 맞으면 true */
  apply(seat, sym) {
    const g = this.g;
    const before = { center: top(g.center), mine: top(g.piles[seat]) };
    const res = tap(g, seat, sym);
    if (!res.ok) return false;
    const S = this.stage;
    const cp = S.piles.center;
    const sp = S.piles.seats;
    if (seat === 0) {
      this.stats.right++;
      this.audio.right();
    } else this.audio.botHit();
    // 정답 동그라미 + 카드 날아가기
    if (g.mode === 'tower') {
      S.ring(cp, sym);
      S.ring(sp[seat], sym);
      S.fly(sp[seat], cp, before.mine, SEAT_COLORS[seat]);
      cp.flash(seat === 0 ? 0x7dffb0 : 0xffd84d);
    } else if (g.mode === 'well') {
      S.ring(cp, sym);
      S.ring(sp[seat], sym);
      S.fly(cp, sp[seat], before.center, SEAT_COLORS[seat]);
      sp[seat].flash(seat === 0 ? 0x7dffb0 : 0xffd84d);
    } else {
      S.ring(cp, sym);
      S.ring(sp[res.to], sym, 0xff9ad5);
      S.fly(cp, sp[res.to], before.center, SEAT_COLORS[res.to]);
      sp[res.to].flash(0xff9ad5);
      if (seat === 0) ui.toast(`🎁 ${this.names[res.to]}에게 선물! ${SYMBOLS[sym]}`, 1100);
      else if (res.to === 0) ui.toast(`🎁 ${this.names[seat]}가 나에게 선물… ${SYMBOLS[sym]}`, 1100);
    }
    setTimeout(() => this.g === g && S.sync(g), 380);
    this.renderChips();
    if (res.over) this.finish();
    else this.armBots();
    return true;
  }

  async finish() {
    const g = this.g;
    this.running = false;
    await new Promise((r) => setTimeout(r, 900));
    if (this.g !== g) return;
    const won = g.winner.includes(0);
    won ? (this.audio.win(), ui.confetti(3)) : this.audio.lose();
    let html;
    let title;
    if (this.o.solo) {
      const sec = this.t;
      const key = `best:${g.size}`;
      const best = this.shell.store.load(key, 0);
      const isBest = !best || sec < best;
      if (isBest) this.shell.store.save(key, sec);
      title = isBest ? '🏆 새 기록!' : '🎉 다 올렸어요!';
      html = `<p class="et-big">${sec.toFixed(1)}초</p><p>틀린 횟수 ${this.stats.wrong}번 · 최고 기록 ${(isBest ? sec : best).toFixed(1)}초 (그림 ${g.size}개)</p>`;
    } else {
      const rank = rankOf(g);
      const unit = g.mode === 'tower' ? '장 남음' : '장';
      title = won ? '🏆 내가 이겼어요!' : `${this.names[g.winner[0]]} 승리!`;
      html = `<ol class="et-rank">${rank.map((i) => `<li class="${g.winner.includes(i) ? 'win' : ''}"><span class="av" style="--c:${SEAT_COLORS[i]}">${this.faces[i]}</span>${ui.esc(this.names[i])}<b>${g.piles[i].length}${unit}</b></li>`).join('')}</ol>
        <p class="note">맞힘 ${this.stats.right}번 · 틀림 ${this.stats.wrong}번</p>`;
    }
    const v = await ui.modal({
      title,
      html,
      buttons: [
        { label: '메뉴로', value: 'menu' },
        { label: '한 판 더', value: 'again', primary: true },
      ],
    });
    if (this.g !== g) return;
    if (v === 'again') this.start(this.o);
    else this.onMenu?.();
  }
}
