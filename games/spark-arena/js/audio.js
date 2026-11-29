// 번개 광장 소리: 직접 합성 (외부 파일 없음). 배경음은 신나는 8비트 셔플 (C - Am - F - G, 직접 만든 멜로디)
import { AudioCore } from '../../../shared/audio-core.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

class SAAudio extends AudioCore {
  shot(shape) {
    if (shape === 'lob') this.tone({ freq: 300, to: 620, dur: 0.16, gain: 0.12, type: 'triangle' });
    else if (shape === 'pierce') this.tone({ freq: 1400, to: 500, dur: 0.14, gain: 0.08, type: 'sawtooth' });
    else if (shape === 'spread') this.noiseHit({ dur: 0.09, gain: 0.22, freq: 1200, q: 0.8, sweepTo: 500 });
    else this.tone({ freq: 900, to: 400, dur: 0.08, gain: 0.08, type: 'square' });
  }
  hit(mine) {
    this.noiseHit({ dur: 0.06, gain: mine ? 0.32 : 0.16, freq: mine ? 2600 : 1600, q: 1.2 });
    if (mine) this.tone({ freq: 1600, dur: 0.05, gain: 0.07, type: 'square' });
  }
  hurt() {
    this.tone({ freq: 220, to: 120, dur: 0.14, gain: 0.16, type: 'square' });
  }
  boom() {
    this.noiseHit({ dur: 0.3, gain: 0.35, filter: 'lowpass', freq: 900, sweepTo: 120, q: 0.7 });
    this.tone({ freq: 110, to: 50, dur: 0.3, gain: 0.2, type: 'sine' });
  }
  superUse() {
    [523, 784, 1047].forEach((f, i) => this.tone({ freq: f, to: f * 1.5, dur: 0.18, gain: 0.1, type: 'square', at: i * 0.05 }));
  }
  superReady() {
    this.tone({ freq: 1319, dur: 0.1, gain: 0.08, type: 'triangle' });
    this.tone({ freq: 1760, dur: 0.18, gain: 0.08, type: 'triangle', at: 0.09 });
  }
  gem() {
    this.tone({ freq: 1568, to: 2349, dur: 0.12, gain: 0.08, type: 'triangle' });
  }
  ko() {
    [784, 659, 523].forEach((f, i) => this.tone({ freq: f, dur: 0.12, gain: 0.12, type: 'square', at: i * 0.08 }));
  }
  koOther() {
    this.tone({ freq: 659, to: 988, dur: 0.15, gain: 0.08, type: 'triangle' });
  }
  box() {
    this.noiseHit({ dur: 0.18, gain: 0.3, freq: 700, q: 0.6, sweepTo: 200 });
  }
  countdown() {
    this.tone({ freq: 880, dur: 0.08, gain: 0.08, type: 'square' });
  }
  win() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone({ freq: f, dur: i === 6 ? 0.6 : 0.15, gain: 0.14, type: 'square', at: i * 0.1 }));
  }
  lose() {
    [392, 370, 349, 262].forEach((f, i) => this.tone({ freq: f, dur: i === 3 ? 0.5 : 0.2, gain: 0.1, type: 'triangle', at: i * 0.18 }));
  }

  stepLength() {
    return 0.13;
  }
  scheduleStep(step, at) {
    const bus = this.bgmBus;
    const bar = Math.floor(step / 8) % 8;
    const s = step % 8;
    const roots = [48, 45, 41, 43, 48, 45, 41, 43];
    const r = roots[bar];
    if (s % 4 === 0) this.tone({ freq: NOTE(r - 12), dur: 0.2, gain: 0.13, type: 'triangle', at, bus });
    if (s % 4 === 2) this.tone({ freq: NOTE(r - 5), dur: 0.12, gain: 0.08, type: 'triangle', at, bus });
    if (s % 2 === 1) this.noiseHit({ dur: 0.03, gain: 0.04, filter: 'highpass', freq: 7000, at, bus });
    const mel = [
      [72, null, 76, 79, null, 76, 74, null],
      [72, null, 69, null, 72, 74, 76, null],
      [77, null, 76, 74, null, 72, 74, null],
      [74, 76, null, 79, null, 77, 76, 74],
    ];
    const n = mel[bar % 4][s];
    if (n != null && bar >= 2) this.tone({ freq: NOTE(n), dur: 0.12, gain: 0.04, type: 'square', at, bus });
  }
}

export const audio = new SAAudio();
