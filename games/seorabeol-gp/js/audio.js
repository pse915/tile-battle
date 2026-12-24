// 소리: 엔진·바람·타이어를 실시간으로 합성하고, 가야금 느낌의 5음계 배경음을 얹음
import { AudioCore } from '../../../shared/audio-core.js';
import { gearbox } from './physics.js';
import { CAR_RPM, engineLoop, engineOf, evSound } from './carsound.js';

const CAR_GAIN = 0.34, EV_GAIN = 0.26; // 오토바이와 비슷하게 들리도록 잰 크기
const SCALE = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 392, 440, 523.25, 587.33];


// 바이크 엔진: 실제 점화 간격(크랭크 각도, 720° 한 사이클)대로 배기 펄스를 늘어놓은 한 토막을 만들어 회전수에 맞춰 빠르게/느리게 돌림
//  res: 배기 울림 높이(Hz, 회전수와 상관없이 고정), tau: 펄스 꼬리(초), thump: 낮은 쿵 소리, grit: 거친 잡음
const FIRE = {
  i4: [0, 180, 360, 540], // 플랫플레인 4기통(R6·CBR·ZX-10R·GSX-R·S1000R): 고르게 비명처럼
  cp4: [0, 270, 450, 540], // R1 크로스플레인: 270-180-90-180, 으르렁
  v4: [0, 90, 290, 380], // 두카티 V4 '트윈 펄스'
  cp2: [0, 270], // MT-07 270° 병렬 2기통: V트윈 같은 고동
  p2: [0, 180], // R3 180° 병렬 2기통
  vtwin: [0, 315], // 할리 45° V트윈: 감자-감자
  one: [0], // 단기통: 두 바퀴에 한 번, 통통통
  l90: [0, 270], // 90° V·L트윈(두카티 몬스터·SV650)
  d11: [0, 349], // 두카티 디아벨: 폭발 간격이 11°씩 벌어진 L트윈
  vrod: [0, 300], // 할리 레볼루션 60° V트윈
  p360: [0, 360], // 360° 병렬 2기통: 고르게 둥둥
  i3: [0, 240, 480], // 트라이엄프 3기통
  i6: [0, 120, 240, 360, 480, 600], // BMW 6기통
  lc8: [0, 285], // KTM 75° V트윈
};
export const BIKE_SOUND = {
  r3: { fire: 'p2', res: 330, tau: 0.004, thump: 0.25, grit: 0.25 },
  mt07: { fire: 'cp2', res: 210, tau: 0.007, thump: 0.6, grit: 0.3 },
  r6: { fire: 'i4', res: 620, tau: 0.0022, thump: 0.15, grit: 0.2 },
  cbr600: { fire: 'i4', res: 580, tau: 0.0024, thump: 0.15, grit: 0.2 },
  r1: { fire: 'cp4', res: 360, tau: 0.004, thump: 0.5, grit: 0.35 },
  zx10r: { fire: 'i4', res: 480, tau: 0.003, thump: 0.25, grit: 0.25 },
  gsxr: { fire: 'i4', res: 450, tau: 0.0032, thump: 0.3, grit: 0.3 },
  s1000r: { fire: 'i4', res: 470, tau: 0.003, thump: 0.3, grit: 0.35 },
  v4: { fire: 'v4', res: 320, tau: 0.0045, thump: 0.55, grit: 0.4 },
  iron883: { fire: 'vtwin', res: 105, tau: 0.016, thump: 1, grit: 0.5 },
  // ── 새로 넣은 오토바이(영상에서 잰 가장 센 음역에 맞춤)
  cbr1000: { fire: 'i4', res: 440, tau: 0.003, thump: 0.25, grit: 0.32 },
  pcx: { fire: 'one', res: 260, tau: 0.005, thump: 0.5, grit: 0.2 },
  cub: { fire: 'one', res: 220, tau: 0.005, thump: 0.55, grit: 0.3 },
  africa: { fire: 'cp2', res: 200, tau: 0.0075, thump: 0.65, grit: 0.3 },
  z1000: { fire: 'i4', res: 390, tau: 0.0034, thump: 0.4, grit: 0.25 },
  zx6r: { fire: 'i4', res: 510, tau: 0.0026, thump: 0.2, grit: 0.22 },
  monster: { fire: 'l90', res: 230, tau: 0.007, thump: 0.65, grit: 0.38 },
  nightrod: { fire: 'vrod', res: 200, tau: 0.008, thump: 0.75, grit: 0.45 },
  exc450: { fire: 'one', res: 235, tau: 0.007, thump: 0.6, grit: 0.5 },
  vespa: { fire: 'one', res: 380, tau: 0.004, thump: 0.4, grit: 0.22 },
  nmax: { fire: 'one', res: 240, tau: 0.005, thump: 0.5, grit: 0.25 },
  lambretta: { fire: 'one', res: 520, tau: 0.0035, thump: 0.4, grit: 0.32 },
};
// 회전수 구간마다 토막을 따로 만듦: 한 토막을 빠르게 돌리면 배기 울림(res)까지 같이 올라가 소리가 가늘고 높아졌음
const BANDS = [1500, 3000, 5500, 9000, 14000];
function pulseLoop(ctx, p, rpm) {
  const sr = ctx.sampleRate, cyc = 2 * 60 / rpm, N = 8, len = Math.round(cyc * sr * N), buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let c = 0; c < N; c++) for (const a of FIRE[p.fire]) {
    const t0 = Math.round((c + a / 720) * cyc * sr), amp = 0.8 + rnd() * 0.4, f = p.res * (0.93 + rnd() * 0.14), tl = Math.round(p.tau * 7 * sr);
    for (let i = 0; i < tl; i++) {
      const t = i / sr, k = (t0 + i) % len, env = Math.exp(-t / p.tau);
      d[k] += amp * env * (Math.sin(6.2832 * f * t) * 0.7 + (rnd() * 2 - 1) * p.grit) + amp * p.thump * Math.exp(-t / (p.tau * 3)) * Math.sin(6.2832 * f * 0.25 * t);
    }
  }
  let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < len; i++) d[i] /= m;
  return buf;
}

export class RaceAudio extends AudioCore {
  onUnlock() {
    const c = this.ctx, G = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; }, BQ = (type, f, q = 0.7) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const loop = (type, f, q) => { const s = c.createBufferSource(), b = BQ(type, f, q), g = G(0); s.buffer = this.noise; s.loop = true; s.connect(b).connect(g).connect(this.sfxBus); s.start(0, Math.random()); return { b, g }; };
    const osc = (type, out, v = 0) => { const o = c.createOscillator(), g = G(v); o.type = type; o.connect(g).connect(out); o.start(); return { o, g }; };
    this.e = { wind: loop('lowpass', 500, 0.3), tyre: loop('bandpass', 950, 5), sq1: loop('bandpass', 1040, 22), sq2: loop('bandpass', 1490, 26), road: loop('lowpass', 180, 0.7), scrape: loop('bandpass', 2600, 1.2), pad: loop('bandpass', 1700, 0.8), grind: loop('bandpass', 260, 2.5), spool: loop('bandpass', 5200, 5) };
    // 전기차: 회전당 n번 우는 모터 음(+두 배 음), 감속기, 낮은 웅웅거림, 스피커로 내는 주행음(화음)
    const ev = G(0), sb = G(0), slp = BQ('lowpass', 500, 0.8); ev.connect(this.sfxBus); sb.connect(slp).connect(this.sfxBus);
    this.ev = { bus: ev, syn: sb, slp, w1: osc('sine', ev), w2: osc('sine', ev), mesh: osc('triangle', ev), h1: osc('triangle', ev), h2: osc('triangle', ev), s: [0, 1, 2, 3].map(() => osc('sawtooth', sb)), lo: false };
    this.squeal = osc('sine', this.sfxBus); this.whistle = osc('sine', this.sfxBus);
    this.st = { thr: 0, spool: 0, gear: 1, t: 0, pop: 0 };
    if (this.wantEngine) this.engine(true);
  }
  engine(on) {
    this.wantEngine = on; if (!this.e || on) return;
    const t = this.ctx.currentTime, all = [...Object.values(this.e).map((x) => x.g), this.ev.bus, this.ev.syn, this.squeal.g, this.whistle.g]; if (this.en) all.push(this.en.g); if (this.bk) all.push(this.bk.g);
    for (const g of all) g.gain.setTargetAtTime(0, t, 0.08);
  }
  /** 매 화면마다: b 차 상태, thr 가속(0~1), brk 브레이크(0~1) */
  drive(b, thr, brk = 0) {
    if (!this.e || !this.wantEngine) return;
    const C = b.C, t = this.ctx.currentTime, S = (p, v, k = 0.04) => Number.isFinite(v) && p.setTargetAtTime(v, t, k), v = Math.abs(b.vx), e = this.e, st = this.st, dt = Math.min(0.1, Math.max(0, t - st.t)); st.t = t;
    thr = Math.max(0, thr || 0); brk = Math.max(0, brk || 0); if (b.vx < -0.5) [thr, brk] = [Math.max(thr, brk), 0]; // 뒤로 갈 때는 브레이크 발판이 가속
    const bs = BIKE_SOUND[C.id], p = engineOf(C); let w = b; if (st.id !== C.id) { st.id = C.id; st.gear = 0; this.fk = null; }
    if (bs) this.bike(b, thr, bs, S); else if (this.bk) S(this.bk.g.gain, 0, 0.05);
    if (p && !C.ice) { w = this.fk ||= { C: { gears: 8, red: 7200, idle: 950, g1: 0.17, vmax: C.vmax }, gear: 1, shift: 0, erpm: 950, rpm: 0 }; w.vx = b.vx; w.air = b.air; gearbox(w, thr, brk, dt); } // 가상 엔진·가짜 변속(소리만)
    if (p) this.car(w, thr, p, S, dt); else { if (this.en) S(this.en.g.gain, 0, 0.05); S(e.spool.g.gain, 0); S(this.whistle.g.gain, 0); }
    if (bs || p) { if (st.gear && w.gear !== st.gear && Math.abs(w.gear - st.gear) === 1) this.shiftSound(w.gear > st.gear, thr, p, w.rpm); st.gear = w.gear; }
    if (C.ice) { S(this.ev.bus.gain, 0); S(this.ev.syn.gain, 0); } else this.motor(b, thr, brk, v, S);
    st.thr = thr;
    // 바람·길·타이어
    S(e.wind.g.gain, Math.min(0.26, (v / 80) ** 2 * 0.3)); S(e.wind.b.frequency, 300 + v * 14);
    S(e.road.g.gain, b.air ? 0 : b.road ? Math.min(0.14, v * 0.0035) : Math.min(0.5, v * 0.02));
    const hard = !b.air && b.road && v > 7 ? Math.max(0, brk - 0.75) * 4 : 0, abs = hard && !C.bike ? 0.55 + 0.45 * Math.sign(Math.sin(t * 6.2832 * 13)) : 1; // 세게 밟으면 ABS가 드드드득
    const sl = b.slip > 0.12 && b.road ? Math.min(1, b.slip) : 0, sk = Math.max(sl, hard * 0.45 * abs), wob = Math.sin(t * 31) * 18 + Math.sin(t * 47) * 12;
    S(e.tyre.g.gain, sk * 0.3, 0.03); S(e.tyre.b.frequency, 780 + b.slip * 420); S(e.sq1.g.gain, sk * 0.75, 0.03); S(e.sq2.g.gain, sk * 0.4, 0.03); S(e.sq1.b.frequency, 960 + sl * 160 + wob, 0.02); S(e.sq2.b.frequency, 1430 + sl * 210 - wob, 0.02);
    // 브레이크: 패드가 원판을 쓸는 소리 + 멈추기 직전 낮은 그르릉·가는 끼익
    S(e.pad.g.gain, b.air ? 0 : brk * Math.min(1, v / 14) * 0.17 * (0.8 + 0.2 * abs)); S(e.pad.b.frequency, 900 + v * 26);
    const last = brk > 0.1 && v > 0.4 && v < 7 ? Math.sin(Math.min(1, v / 7) * Math.PI) : 0; S(e.grind.g.gain, last * brk * 0.28); S(this.squeal.o.frequency, 1850 + v * 45); S(this.squeal.g.gain, last * brk * (C.ice ? 0.014 : 0.006), 0.06);
    S(e.scrape.g.gain, b.scrape * 0.35);
  }
  /** 자동차 엔진: 차마다 만든 토막 7개를 회전수에 맞춰 섞음 */
  car(b, thr, p, S, dt) {
    const c = this.ctx, st = this.st;
    if (!this.en) { const g = c.createGain(), cut = c.createGain(), lp = c.createBiquadFilter(), hp = c.createBiquadFilter(); g.gain.value = 0; lp.type = 'lowpass'; lp.Q.value = 0.7; hp.type = 'highpass'; hp.frequency.value = 32; g.connect(cut).connect(hp).connect(lp).connect(this.sfxBus); this.en = { g, cut, lp, p: null, src: [], load: 0 }; }
    const k = this.en, red = b.C.red || 6300, e = Math.max(700, b.erpm || 800), r = Math.min(1, e / red), L = Math.log(e), n = CAR_RPM.length;
    if (k.p !== p) { for (const x of k.src) x?.s.stop(); k.src = []; k.p = p; k.load = 0; st.spool = 0; }
    if (k.src.length < n) { // 한 화면에 하나씩 만들어 끊김을 막음. 지금 회전수에 가까운 것부터
      const i = k.src.length, d = engineLoop(c.sampleRate, p, CAR_RPM[i]), buf = c.createBuffer(1, d.length, c.sampleRate), s = c.createBufferSource(), g = c.createGain(); buf.copyToChannel(d, 0); s.buffer = buf; s.loop = true; g.gain.value = 0; s.connect(g).connect(k.g); s.start(); k.src.push({ s, g });
    }
    for (let i = 0; i < k.src.length; i++) {
      const m = Math.log(CAR_RPM[i]), lo = i ? Math.log(CAR_RPM[i - 1]) : 0, hi = i < n - 1 ? Math.log(CAR_RPM[i + 1]) : 0;
      const w = L <= m ? (i ? Math.max(0, (L - lo) / (m - lo)) : 1) : (i < n - 1 ? Math.max(0, (hi - L) / (hi - m)) : 1);
      S(k.src[i].g.gain, Math.sqrt(w), 0.03); S(k.src[i].s.playbackRate, e / CAR_RPM[i], 0.02);
    }
    k.load += (thr - k.load) * Math.min(1, dt * 14); // 밟으면 힘을 받아 커지고 밝아짐, 떼면 먹먹해짐
    const lim = e > red * 0.985 && thr > 0.5 ? (Math.sin(this.ctx.currentTime * 95) > 0 ? 1 : 0.45) : 1; // 회전 한계에서 바바바박
    S(k.lp.frequency, 750 + r * 2600 + k.load * (1400 + r * 2600), 0.03);
    S(k.g.gain, CAR_GAIN * p.v * (0.25 + k.load * 0.5 + r * 0.25) * lim, 0.022);
    // 터보: 압력이 차오르며 휘이잉, 악셀을 떼면 푸슉
    const was = st.spool, tb = p.tb; st.spool += (thr * Math.min(1, r * 1.7) - st.spool) * Math.min(1, dt * (thr > 0.3 ? 2.6 : 5));
    S(this.whistle.o.frequency, 2200 + st.spool * 5200 + r * 700); S(this.whistle.g.gain, tb * st.spool ** 2 * 0.011); S(this.e.spool.g.gain, tb * st.spool * 0.075); S(this.e.spool.b.frequency, 2600 + st.spool * 3600);
    const now = this.ctx.currentTime;
    if (st.thr > 0.45 && thr < 0.2 && now > st.pop) { st.pop = now + 0.7; if (tb > 0.3 && was > 0.4) this.blowOff(tb * was); if (r > 0.45) this.crackle(p.pop * r, 7); }
  }
  blowOff(k) { this.noiseHit({ dur: 0.34, gain: 0.2 * k, freq: 3800, sweepTo: 1300, q: 0.9, attack: 0.012 }); if (k > 0.55) for (let i = 0; i < 4; i++) this.noiseHit({ dur: 0.05, gain: 0.09 * k, freq: 1500 - i * 160, q: 2, at: 0.1 + i * 0.062 }); }
  crackle(k, n) { if (k > 0.12) for (let i = 0, at = 0.09; i < n; i++, at += 0.04 + Math.random() * 0.1) if (Math.random() < 0.4 + k * 0.6) { const g = k * (0.5 + Math.random() * 0.5); this.noiseHit({ dur: 0.05, gain: 0.34 * g, filter: 'lowpass', freq: 1500, sweepTo: 350, q: 1, at, attack: 0.001 }); this.tone({ freq: 170, to: 70, dur: 0.06, gain: 0.2 * g, at, attack: 0.002 }); } }
  /** 변속: 자동(at)은 살짝 숨 고르기, 듀얼클러치(dct)는 짧고 세게 '팍', 수동(mt)은 클러치를 밟고 철컥 */
  shiftSound(up, thr, p, r) {
    const t = this.ctx.currentTime, tr = p ? p.tr : 'bike';
    if (p && this.en) {
      const g = this.en.cut.gain, D = { at: [0.5, 0.05, 0.12, 0.09], dct: [0.1, 0.012, 0.055, 0.018], mt: [0.07, 0.03, 0.2, 0.045] }[tr]; g.cancelScheduledValues(t);
      if (up) { g.setTargetAtTime(thr > 0.3 ? D[0] : 0.75, t, D[1]); g.setTargetAtTime(1, t + D[2], D[3]); }
      else { g.setTargetAtTime(tr === 'at' ? 1.15 : 1.5, t + 0.02, 0.03); g.setTargetAtTime(1, t + 0.16, 0.08); } // 내릴 때는 회전수를 맞추는 '부앙'
      if (up && thr > 0.5 && p.tb > 0.6 && tr === 'mt') this.blowOff(p.tb * this.st.spool * 0.8);
      if (up && thr > 0.6 && tr === 'dct') { const k = (0.35 + p.pop * 0.65) * Math.min(1, r + 0.2); this.noiseHit({ dur: 0.11, gain: 0.5 * k, filter: 'lowpass', freq: 1300, sweepTo: 260, q: 1.2, at: 0.045, attack: 0.002 }); this.tone({ freq: 210, to: 75, dur: 0.12, gain: 0.34 * k, at: 0.045, type: 'triangle' }); }
      if (!up && tr !== 'at' && r > 0.4) this.crackle(p.pop * 0.7, 3);
    }
    if (tr === 'mt' || tr === 'bike') { const a = tr === 'mt' ? 0.1 : 0.02; this.noiseHit({ dur: 0.035, gain: 0.16, freq: 2100, q: 2.5, at: a, attack: 0.001 }); this.noiseHit({ dur: 0.05, gain: 0.2, freq: 620, q: 2, at: a + 0.035, attack: 0.001 }); this.tone({ freq: 120, to: 62, dur: 0.09, gain: 0.16, at: a + 0.035 }); }
    else if (tr === 'at') this.tone({ freq: 82, to: 46, dur: 0.14, gain: 0.13, at: 0.1 });
  }
  /** 전기 모터: 바퀴 속도 × 감속비 = 모터 회전. 가속과 회생 제동 때 크게 욺 */
  motor(b, thr, brk, v, S) {
    const k = this.ev, C = b.C, p = evSound(C); let gr = p.gr;
    if (p.two) { if (k.lo ? v < 23 : v > 28) { k.lo = !k.lo; if (thr > 0.3) this.tone({ freq: 95, to: 50, dur: 0.12, gain: 0.16 }); } if (k.lo) gr = p.two; } // 타이칸·e-트론 GT의 뒷바퀴 2단 변속
    const f = v / (6.2832 * (C.r || 0.35)) * gr, ld = Math.max(thr, brk * 0.75, 0.16), on = Math.min(1, v / 2.5), fw = Math.max(20, f * p.n), air = 1 / (1 + (fw / 2600) ** 2);
    S(k.w1.o.frequency, fw, 0.025); S(k.w2.o.frequency, fw * 2, 0.025); S(k.mesh.o.frequency, Math.max(20, f * 3.02), 0.025); S(k.h1.o.frequency, 48 + f * 1, 0.025); S(k.h2.o.frequency, 72 + f * 2, 0.025);
    S(k.w1.g.gain, p.whine * 0.15 * air); S(k.w2.g.gain, p.whine * 0.035 * air); S(k.mesh.g.gain, 0.17); S(k.h1.g.gain, p.hum * 0.42); S(k.h2.g.gain, p.hum * 0.32);
    S(k.bus.gain, EV_GAIN * p.v * on * (0.3 + ld * 0.7) * (0.7 + 0.3 * Math.min(1, v / 40)));
    const base = 62 + v * 2.1 + thr * 14; k.s.forEach(({ o, g }, i) => { const m = p.syn?.[i]; S(g.gain, m ? 0.4 / (1 + i * 0.5) : 0); if (m) S(o.frequency, base * m * (1 + i * 0.002), 0.05); });
    S(k.slp.frequency, 260 + v * 16 + thr * 700); S(k.syn.gain, p.syn ? EV_GAIN * 0.5 * (p.sv || 1) * (0.25 + ld * 0.75) * Math.min(1, 0.3 + v / 12) : 0);
  }
  /** 바이크 엔진: 고른 바이크의 펄스 토막을 회전수 비율로 재생 */
  bike(b, thr, p, S) {
    const c = this.ctx;
    if (!this.bk) { const g = c.createGain(), lp = c.createBiquadFilter(), hp = c.createBiquadFilter(); g.gain.value = 0; lp.type = 'lowpass'; lp.Q.value = 0.9; hp.type = 'highpass'; hp.frequency.value = 35; g.connect(hp).connect(lp).connect(this.sfxBus); this.bk = { g, lp, id: null, src: null, cache: {} }; }
    const k = this.bk;
    if (k.id !== b.C.id) { k.src?.forEach((v) => v.s.stop()); k.src = BANDS.map((rpm) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = pulseLoop(c, p, rpm); s.loop = true; g.gain.value = 0; s.connect(g).connect(k.g); s.start(); return { s, g, rpm }; }); k.id = b.C.id; }
    const red = b.C.red || 12000, r = Math.max(b.C.idle || 1200, b.erpm || 1200) / red;
    const e = Math.max(b.C.idle || 1200, b.erpm || 1200), L = Math.log(e), n = BANDS.length;
    for (let i = 0; i < n; i++) { // 가까운 두 구간을 로그 비율로 섞고, 각 토막은 조금만 빠르게/느리게
      const v = k.src[i], m = Math.log(v.rpm), lo = i ? Math.log(BANDS[i - 1]) : 0, hi = i < n - 1 ? Math.log(BANDS[i + 1]) : 0;
      const w = L <= m ? (i ? Math.max(0, (L - lo) / (m - lo)) : 1) : (i < n - 1 ? Math.max(0, (hi - L) / (hi - m)) : 1);
      S(v.g.gain, Math.sqrt(w), 0.03); S(v.s.playbackRate, e / v.rpm, 0.02);
    }
    S(k.lp.frequency, 500 + r * 2200 + thr * 1300, 0.03); // 실제 배기음은 대부분 1~2kHz 아래 // 열면 소리가 밝아지고 거칠어짐
    S(k.g.gain, (0.06 + thr * 0.16 + r * 0.06) * (b.shift > 0 ? 0.35 : 1), 0.025);
  }
  thud(f) { const k = Math.min(1, f / 12); this.noiseHit({ dur: 0.25 + k * 0.2, gain: 0.25 + k * 0.5, filter: 'lowpass', freq: 900, sweepTo: 120, q: 0.8 }); this.tone({ freq: 90, to: 38, dur: 0.3, gain: 0.3 * k + 0.1 }); }
  count(go) { this.tone({ freq: go ? 880 : 440, type: 'triangle', dur: go ? 0.7 : 0.22, gain: 0.3 }); if (go) this.tone({ freq: 1320, type: 'triangle', dur: 0.7, gain: 0.16 }); }
  bell() { for (const [m, g] of [[1, 0.28], [2.4, 0.12], [3.9, 0.06]]) this.tone({ freq: 196 * m, dur: 2.6, gain: g }); }
  lap() { [392, 523, 659].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.25, gain: 0.2, at: i * 0.09 })); }
  finish() { [392, 440, 523, 587, 784].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.5, gain: 0.22, at: i * 0.13 })); this.bell(); }
  rewind() { this.noiseHit({ dur: 0.3, gain: 0.16, freq: 600, sweepTo: 2600, q: 2 }); }
  pluck(f, at, g) { this.tone({ freq: f, type: 'triangle', dur: 0.9, gain: g, at, attack: 0.003, bus: this.bgmBus }); this.tone({ freq: f * 2.01, dur: 0.35, gain: g * 0.35, at, attack: 0.002, bus: this.bgmBus }); }
  stepLength() { return 60 / 124 / 4; }
  scheduleStep(s, at) {
    const bar = Math.floor(s / 16), q = s % 16, root = [0, 0, 2, 1][bar % 4], N = (i) => SCALE[i % SCALE.length];
    if (q % 4 === 0) { this.tone({ freq: 120, to: 42, dur: 0.16, gain: 0.5, at, bus: this.bgmBus }); }
    if (q === 4 || q === 12) this.noiseHit({ dur: 0.12, gain: 0.16, freq: 1900, q: 0.7, at, bus: this.bgmBus });
    if (q % 2) this.noiseHit({ dur: 0.03, gain: 0.05, freq: 7000, q: 1, at, bus: this.bgmBus });
    if ([0, 3, 6, 8, 11, 14].includes(q)) this.tone({ freq: N(root) / 2, type: 'sawtooth', dur: 0.16, gain: 0.13, at, bus: this.bgmBus });
    const mel = [4, -1, 5, 7, -1, 5, 4, -1, 8, 7, 5, -1, 4, 5, 2, -1], alt = [7, -1, 8, 10, -1, 8, 7, 5, -1, 7, 4, -1, 5, -1, 4, 2], m = (bar % 8 < 4 ? mel : alt)[q];
    if (bar % 8 !== 7 && m >= 0) this.pluck(N(m + (bar % 4 === 2 ? 1 : 0)), at, 0.2);
  }
}
