// 소리: 엔진·바람·타이어를 실시간으로 합성하고, 가야금 느낌의 5음계 배경음을 얹음
import { AudioCore } from '../../../shared/audio-core.js';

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
    const c = this.ctx, G = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; };
    // 전기 모터: 높은 우는소리 두 겹 + 낮은 웅웅거림. 속도를 따라 음이 올라감
    const bus = G(0), ws = c.createWaveShaper(), lp = c.createBiquadFilter(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 1.5 + 0.2 * x * x); }
    ws.curve = curve; lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 1.1;
    const osc = [[0.25, 'triangle', 0.3], [1, 'sine', 0.26], [1.503, 'sine', 0.12], [3.01, 'triangle', 0.05]].map(([m, t, v]) => { const o = c.createOscillator(), g = G(v); o.type = t; o.connect(g).connect(ws); o.start(); return { o, m }; });
    ws.connect(lp).connect(bus).connect(this.sfxBus);
    const loop = (type, f, q) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = G(0); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(g).connect(this.sfxBus); s.start(0, Math.random()); return { b, g }; };
    this.e = { bus, lp, osc, wind: loop('lowpass', 500, 0.3), tyre: loop('bandpass', 950, 5), road: loop('lowpass', 180, 0.7), scrape: loop('bandpass', 2600, 1.2), intake: loop('bandpass', 420, 1.5) };
    // 내연기관(6기통): 폭발 주파수 = 회전수/60 × 3. 톱니파 여러 겹을 찌그러뜨리고 걸러 '부릉' 소리, 아래에 낮은 울림
    const ib = G(0), iws = c.createWaveShaper(), ilp = c.createBiquadFilter(), ic = new Float32Array(513);
    for (let i = 0; i < 513; i++) { const x = i / 256 - 1; ic[i] = Math.tanh(x * 3.2) * 0.9; }
    iws.curve = ic; ilp.type = 'lowpass'; ilp.frequency.value = 400; ilp.Q.value = 1.1;
    const iosc = [[0.5, 'sawtooth', 0.4], [1, 'sawtooth', 0.36], [1.5, 'triangle', 0.06], [2, 'triangle', 0.06], [0.25, 'sine', 0.42]].map(([m, t, v]) => { const o = c.createOscillator(), g = G(v); o.type = t; o.connect(g).connect(iws); o.start(); return { o, m }; });
    const lfo = c.createOscillator(), lg = G(6); lfo.frequency.value = 7; lfo.connect(lg); for (const { o } of iosc) lg.connect(o.detune); lfo.start(); // 실린더마다 조금씩 다른 울퉁불퉁함
    iws.connect(ilp).connect(ib).connect(this.sfxBus);
    this.ice = { bus: ib, lp: ilp, osc: iosc, gear: 1 };
    if (this.wantEngine) this.engine(true);
  }
  engine(on) { this.wantEngine = on; if (this.e && !on) for (const g of [this.ice.bus, this.e.bus, this.e.wind.g, this.e.tyre.g, this.e.road.g, this.e.scrape.g, this.e.intake.g]) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); if (this.bk && !on) this.bk.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); }
  drive(b, thr) {
    if (!this.e || !this.wantEngine) return;
    const t = this.ctx.currentTime, S = (p, v, k = 0.04) => Number.isFinite(v) && p.setTargetAtTime(v, t, k), v = Math.abs(b.vx), e = this.e, f = 110 + b.rpm * 1150;
    const bs = BIKE_SOUND[b.C?.id];
    if (bs) this.bike(b, thr, bs, S); else if (this.bk) { this.bk.g.gain.setTargetAtTime(0, t, 0.05); }
    if (b.C?.ice) { // 내연기관: 전기 모터 소리는 끄고 엔진 소리
      const k = this.ice, fr = Math.max(30, (b.erpm || 800) / 60 * (b.C.cyl || 6) / 2); // 폭발 횟수: 기통 수의 절반 × 초당 회전
      for (const { o, m } of k.osc) S(o.frequency, fr * m, 0.02); if (bs) for (const { o } of k.osc) S(o.frequency, 1, 0.02); // 바이크는 펄스 소리가 대신함
      S(k.lp.frequency, 200 + b.rpm * 850 + thr * 500); // 날카로운 고음을 덜어냄 S(k.bus.gain, bs ? 0 : 0.05 + thr * 0.09 + b.rpm * 0.05, 0.03); S(e.bus.gain, 0);
      if (b.gear !== k.gear) { const up = b.gear > k.gear; k.gear = b.gear; if (up && thr > 0.1) { k.bus.gain.setTargetAtTime(0.02, t, 0.015); this.noiseHit({ dur: 0.06, gain: 0.06 * thr, filter: 'lowpass', freq: 400, q: 0.8 }); } } // 변속할 때 잠깐 숨을 쉼
    } else { S(this.ice.bus.gain, 0); for (const { o, m } of e.osc) S(o.frequency, f * m, 0.025); }
    S(e.lp.frequency, 700 + b.rpm * 2600 + thr * 1200); if (!b.C?.ice) S(e.bus.gain, Math.min(1, v / 3) * (0.035 + 0.1 * thr + b.rpm * 0.03));
    S(e.intake.g.gain, thr * b.rpm * 0.1); S(e.intake.b.frequency, 250 + b.rpm * 700);
    S(e.wind.g.gain, Math.min(0.3, (v / 80) ** 2 * 0.34)); S(e.wind.b.frequency, 300 + v * 14);
    S(e.road.g.gain, b.air ? 0 : b.road ? Math.min(0.14, v * 0.0035) : Math.min(0.5, v * 0.02)); S(e.tyre.g.gain, b.slip > 0.12 && b.road ? Math.min(0.3, b.slip * 0.34) : 0, 0.05); S(e.tyre.b.frequency, 780 + b.slip * 520);
    S(e.scrape.g.gain, b.scrape * 0.35);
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
