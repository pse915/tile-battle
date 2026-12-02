// 역사왕중왕전 — 화면 진행: 서버 상태(hq)를 받아 문제·보기·타이머·공개·순위·시상대를 그림
// 시각은 서버 기준: offset = serverNow - 받은 시각 중 가장 큰 값(지연이 가장 짧았던 응답) → 모두 같은 순간에 보기가 열림
import * as ui from '../../../shared/ui-core.js';
import { STREAK_FROM, STREAK_BONUS } from './rules.js';

const $ = ui.$;
const esc = ui.esc;
export const SHAPES = ['▲', '◆', '●', '■'];

export class QuizGame {
  constructor(stage, lobby, shell, audio) {
    this.stage = stage;
    this.lobby = lobby;
    this.shell = shell;
    this.audio = audio;
    this.s = null;
    this.offsets = [];
    this.key = '';
    this.lastTick = -1;
    this.onMenu = null;
    stage.frame.add(() => this.frame());
  }

  /** 서버 시각 추정 */
  now() {
    const o = this.offsets.length ? Math.max(...this.offsets) : 0;
    return Date.now() + o;
  }

  get seat() {
    return this.s ? this.s.mySeat : -1;
  }
  get tv() {
    return this.lobby.spectator;
  }

  onState(s, first) {
    if (s.serverNow) {
      this.offsets.push(s.serverNow - Date.now());
      if (this.offsets.length > 12) this.offsets.shift();
    }
    this.s = s;
    if (first) this.mount();
    if (s.status === 'lobby' || !s.hq) {
      if (this.tv) this.renderWaiting();
      return;
    }
    const h = s.hq;
    const key = `${h.i}:${h.phase}`;
    const changed = key !== this.key;
    const prevPhase = this.key.split(':')[1];
    this.key = key;
    if (changed) this.enter(h, prevPhase);
    else this.update(h);
  }

  mount() {
    this.shell.enterHud();
    this.stage.setTitleMode(false);
    document.body.classList.toggle('hq-tv', this.tv);
    $('#hud-body').innerHTML = `
      <div class="hq-wrap" id="hq-wrap">
        <div class="hq-top">
          <span class="hq-num" id="hq-num"></span>
          <span class="hq-ans" id="hq-ans"></span>
          <span class="hq-score" id="hq-score"></span>
        </div>
        <div class="hq-timer"><i id="hq-bar"></i></div>
        <div class="hq-q" id="hq-q"></div>
        <div class="hq-mid" id="hq-mid"></div>
        <div class="hq-choices" id="hq-choices"></div>
      </div>`;
    $('#hq-choices').addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (b) this.pick(Number(b.dataset.c));
    });
    this.key = '';
  }

  exit() {
    this.s = null;
    this.key = '';
    document.body.classList.remove('hq-tv');
  }

  renderWaiting() {
    const s = this.s;
    $('#hq-num').textContent = '📺 테이블 화면';
    $('#hq-q').innerHTML = `<p class="hq-wait">방 코드 <b>${s.code}</b><br />참가자 ${s.players.length}명 · 방장이 시작하면 문제가 나와요</p>`;
    $('#hq-choices').innerHTML = '';
    $('#hq-mid').innerHTML = `<ul class="hq-names">${s.players.map((p) => `<li>${p.emoji} ${esc(p.name)}</li>`).join('')}</ul>`;
  }

  /** 단계가 바뀔 때 한 번 */
  enter(h, prev) {
    const s = this.s;
    $('#hq-num').textContent = `${h.solo ? '✏️ 혼자 풀기 · ' : ''}${h.i + 1} / ${h.count}번`;
    $('#hud-round').textContent = `역사왕중왕전 · ${{ all: '전체', early: '조선 전기', late: '조선 후기' }[h.era] || '전체'}`;
    if (h.phase === 'over') return this.renderOver(h);
    if (h.phase === 'read') {
      this.stage.unroll();
      this.audio.tick();
      this.lastTick = -1;
      $('#hq-wrap').dataset.phase = 'read';
    }
    $('#hq-q').innerHTML = `<p>${esc(h.q.text)}</p><span class="hq-lv">${'★'.repeat(h.q.level)}</span>`;
    $('#hq-wrap').dataset.phase = h.phase;
    if (h.phase === 'read' || h.phase === 'answer') {
      $('#hq-mid').innerHTML = '';
      this.renderChoices(h);
      if (h.phase === 'answer' && prev !== 'read') this.opened = false;
    }
    if (h.phase === 'reveal') this.renderReveal(h, s);
    if (h.phase === 'rank') this.renderRank(h, s);
    this.update(h);
  }

  renderChoices(h) {
    const mine = h.mine;
    $('#hq-choices').innerHTML = h.choices
      .map(
        (c, i) =>
          `<button class="hq-c c${i}${mine === i ? ' picked' : ''}${mine >= 0 && mine !== i ? ' dim' : ''}" data-c="${i}" ${this.tv || mine >= 0 ? 'disabled' : ''}><span class="sh">${SHAPES[i]}</span><span class="tx">${esc(c)}</span><span class="bar"><i></i></span><b class="ct"></b></button>`,
      )
      .join('');
  }

  /** 상태는 같은 단계인데 숫자만 바뀜 (답한 사람 수 등) */
  update(h) {
    const s = this.s;
    const n = s.players.length;
    $('#hq-ans').textContent = h.phase === 'answer' || h.phase === 'read' ? `답한 사람 ${h.answered}/${n}` : '';
    const me = this.seat;
    $('#hq-score').textContent = me >= 0 && h.scores ? `${h.scores[me].toLocaleString()}점` : '';
    if ((h.phase === 'answer' || h.phase === 'read') && h.mine >= 0) {
      document.querySelectorAll('.hq-c').forEach((b, i) => {
        b.disabled = true;
        b.classList.toggle('picked', i === h.mine);
        b.classList.toggle('dim', i !== h.mine);
      });
    }
  }

  /** 매 프레임: 타이머 막대, 보기 열기, 마지막 5초 */
  frame() {
    const h = this.s?.hq;
    if (!h || !$('#hq-bar')) return;
    const now = this.now();
    const wrap = $('#hq-wrap');
    if (h.phase === 'read' || h.phase === 'answer') {
      const open = now >= h.openAt;
      wrap.classList.toggle('open', open);
      if (open && !this.opened) {
        this.opened = true;
        this.audio.open();
      }
      if (!open) {
        this.opened = false;
        const left = Math.ceil((h.openAt - now) / 1000);
        $('#hq-mid').innerHTML = `<div class="hq-count">${Math.max(1, left)}</div>`;
        $('#hq-bar').style.transform = 'scaleX(1)';
        if (left !== this.lastTick && left > 0) {
          this.lastTick = left;
          this.audio.tick();
        }
      } else {
        if ($('#hq-mid').firstChild?.className === 'hq-count') $('#hq-mid').innerHTML = '';
        const left = Math.max(0, h.endsAt - now);
        $('#hq-bar').style.transform = `scaleX(${left / h.limit})`;
        wrap.classList.toggle('hurry', left < 5000);
        const sec = Math.ceil(left / 1000);
        if (left < 5000 && left > 0 && sec !== this.lastTick) {
          this.lastTick = sec;
          this.audio.tense();
        }
      }
    } else {
      wrap.classList.remove('open', 'hurry');
      $('#hq-bar').style.transform = 'scaleX(0)';
    }
  }

  async pick(c) {
    const h = this.s?.hq;
    if (!h || this.tv || h.mine >= 0 || this.now() < h.openAt - 150) return;
    this.audio.pick();
    document.querySelectorAll('.hq-c').forEach((b, i) => {
      b.disabled = true;
      b.classList.toggle('picked', i === c);
      b.classList.toggle('dim', i !== c);
    });
    h.mine = c;
    const ok = await this.lobby.send('answer', { choice: c });
    if (!ok) {
      // 서버가 거절하면 다시 누를 수 있게 (아직 시간 안이면)
      h.mine = -1;
      if (this.s?.hq === h) this.renderChoices(h);
    }
  }

  renderReveal(h, s) {
    this.stage.stampSeal();
    this.renderChoices(h);
    const max = Math.max(1, ...h.tally);
    document.querySelectorAll('.hq-c').forEach((b, i) => {
      b.disabled = true;
      b.classList.toggle('right', i === h.correct);
      b.classList.toggle('dim', i !== h.correct);
      b.querySelector('.bar i').style.transform = `scaleX(${h.tally[i] / max})`;
      b.querySelector('.ct').textContent = `${h.tally[i]}명`;
    });
    const me = this.seat;
    let mine = '';
    if (me >= 0) {
      const got = h.gained[me];
      if (h.mine < 0) mine = '<b class="bad">⏰ 시간 초과</b>';
      else if (h.mine === h.correct) mine = `<b class="good">⭕ 정답! +${got}점${h.streak[me] >= STREAK_FROM ? ` (🔥${h.streak[me]}연속 +${STREAK_BONUS})` : ''}</b>`;
      else mine = '<b class="bad">❌ 아쉬워요</b>';
      if (h.mine === h.correct) this.audio.right();
      else this.audio.wrong();
    } else this.audio.open();
    $('#hq-mid').innerHTML = `<div class="hq-explain">${mine}<p>📜 ${esc(h.explain)}</p>${h.solo ? '<button class="btn primary" id="hq-next">다음 문제</button>' : ''}</div>`;
    $('#hq-next')?.addEventListener('click', () => this.lobby.send('next'));
  }

  renderRank(h, s) {
    this.audio.rank();
    $('#hq-choices').innerHTML = '';
    const me = this.seat;
    const prev = h.i > 0 ? h.prevRank || [] : [];
    const top = h.rank.slice(0, this.tv ? 8 : 5);
    if (me >= 0 && !top.includes(me)) top.push(me);
    $('#hq-mid').innerHTML = `<ol class="hq-board">${top
      .map((p) => {
        const r = h.rank.indexOf(p);
        const was = prev.indexOf(p);
        const mv = was < 0 || was === r ? '' : was > r ? `<i class="up">▲${was - r}</i>` : `<i class="down">▼${r - was}</i>`;
        const pl = s.players[p];
        return `<li class="${p === me ? 'me' : ''}" style="--d:${top.indexOf(p) * 60}ms"><span class="rk">${r + 1}</span><span class="nm">${pl.emoji} ${esc(pl.name)}</span>${mv}<span class="gn">${h.gained[p] ? '+' + h.gained[p] : ''}</span><b>${h.scores[p].toLocaleString()}</b></li>`;
      })
      .join('')}</ol>`;
  }

  async renderOver(h) {
    const s = this.s;
    const me = this.seat;
    $('#hq-wrap').dataset.phase = 'over';
    $('#hq-q').innerHTML = '<p>🏆 역사왕중왕전 최종 순위</p>';
    $('#hq-choices').innerHTML = '';
    const pod = [1, 0, 2]
      .map((k) => h.rank[k])
      .filter((p) => p != null)
      .map((p) => {
        const r = h.rank.indexOf(p);
        const pl = s.players[p];
        return `<div class="pod p${r + 1}"><span class="em">${pl.emoji}</span><span class="nm">${esc(pl.name)}</span><b>${h.scores[p].toLocaleString()}</b><div class="step">${r + 1}</div></div>`;
      })
      .join('');
    const myLine = me >= 0 ? `<p class="hq-mine">나는 <b>${h.rank.indexOf(me) + 1}등</b> · ${h.correctCount[me]}/${h.count} 정답 · ${h.scores[me].toLocaleString()}점</p>` : '';
    $('#hq-mid').innerHTML = `<div class="hq-podium">${pod}</div>${myLine}<div class="hq-end-btns">${me >= 0 ? '<button class="btn" id="hq-review">📜 다시 보기</button>' : ''}<button class="btn primary" id="hq-menu">${this.tv ? '닫기' : '나가기'}</button></div>`;
    if (me >= 0 && h.rank[0] === me) {
      this.audio.win();
      ui.confetti(3);
    } else if (me >= 0) this.audio.lose();
    else this.audio.win();
    $('#hq-review')?.addEventListener('click', () => this.review(h));
    $('#hq-menu').addEventListener('click', () => this.onMenu?.());
  }

  review(h) {
    const rows = (h.review || [])
      .map((r, k) => {
        const ok = r.mine === r.correct;
        return `<li class="${ok ? 'ok' : 'no'}"><p><b>${k + 1}. ${ok ? '⭕' : '❌'}</b> ${esc(r.q)}</p><p>정답: <b>${SHAPES[r.correct]} ${esc(r.choices[r.correct])}</b>${!ok ? ` · 내 답: ${r.mine >= 0 ? SHAPES[r.mine] + ' ' + esc(r.choices[r.mine]) : '없음'}` : ''}</p><p class="note">📜 ${esc(r.explain)}</p></li>`;
      })
      .join('');
    ui.modal({ title: '📜 다시 보기', html: `<ol class="hq-review">${rows}</ol>` });
  }
}
