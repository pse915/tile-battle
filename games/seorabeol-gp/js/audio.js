// 소리: 엔진·바람·타이어를 실시간으로 합성하고, 가야금 느낌의 5음계 배경음을 얹음
import { AudioCore } from '../../../shared/audio-core.js';

const SCALE = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 392, 440, 523.25, 587.33];

export class RaceAudio extends AudioCore {
  onUnlock() {
    const c = this.ctx, G = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; };
    // 엔진: 배음 네 개 + 거친 숨소리 → 찌그러뜨림 → 로우패스
    const bus = G(0), ws = c.createWaveShaper(), lp = c.createBiquadFilter(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.6 + 0.25 * x * x); }
    ws.curve = curve; lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 1.1;
    const osc = [[0.5, 'sawtooth', 0.34], [1, 'sawtooth', 0.3], [1.5, 'square', 0.1], [2.01, 'triangle', 0.22]].map(([m, t, v]) => { const o = c.createOscillator(), g = G(v); o.type = t; o.connect(g).connect(ws); o.start(); return { o, m }; });
    ws.connect(lp).connect(bus).connect(this.sfxBus);
    const loop = (type, f, q) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = G(0); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(g).connect(this.sfxBus); s.start(0, Math.random()); return { b, g }; };
    this.e = { bus, lp, osc, wind: loop('lowpass', 500, 0.3), tyre: loop('bandpass', 950, 5), road: loop('lowpass', 180, 0.7), scrape: loop('bandpass', 2600, 1.2), intake: loop('bandpass', 420, 1.5) };
    if (this.wantEngine) this.engine(true);
  }
  engine(on) { this.wantEngine = on; if (this.e && !on) for (const g of [this.e.bus, this.e.wind.g, this.e.tyre.g, this.e.road.g, this.e.scrape.g, this.e.intake.g]) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); }
  drive(b, thr) {
    if (!this.e || !this.wantEngine) return;
    const t = this.ctx.currentTime, S = (p, v, k = 0.04) => p.setTargetAtTime(v, t, k), v = Math.abs(b.vx), e = this.e, f = 34 + b.rpm * 150;
    for (const { o, m } of e.osc) S(o.frequency, f * m, 0.025);
    S(e.lp.frequency, 320 + b.rpm * 1500 + thr * 1500); S(e.bus.gain, 0.1 + 0.1 * thr + b.rpm * 0.06);
    S(e.intake.g.gain, thr * b.rpm * 0.1); S(e.intake.b.frequency, 250 + b.rpm * 700);
    S(e.wind.g.gain, Math.min(0.3, (v / 80) ** 2 * 0.34)); S(e.wind.b.frequency, 300 + v * 14);
    S(e.road.g.gain, b.air ? 0 : b.road ? Math.min(0.14, v * 0.0035) : Math.min(0.5, v * 0.02)); S(e.tyre.g.gain, b.slip > 0.12 && b.road ? Math.min(0.3, b.slip * 0.34) : 0, 0.05); S(e.tyre.b.frequency, 780 + b.slip * 520);
    S(e.scrape.g.gain, b.scrape * 0.35);
  }
  thud(f) { const k = Math.min(1, f / 12); this.noiseHit({ dur: 0.25 + k * 0.2, gain: 0.25 + k * 0.5, filter: 'lowpass', freq: 900, sweepTo: 120, q: 0.8 }); this.tone({ freq: 90, to: 38, dur: 0.3, gain: 0.3 * k + 0.1 }); }
  shift() { this.noiseHit({ dur: 0.09, gain: 0.12, freq: 1300, q: 0.9 }); }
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
