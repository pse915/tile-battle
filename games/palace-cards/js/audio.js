// 궁궐 카드 게임 소리: 카드 '탁', 넘김 '스윽', 반정 징, 판 끝 범종, 바꾸기 '휘익'
// 배경음: 가야금 뜯는 느낌의 5음계 가락 (직접 만든 가락)
import { AudioCore } from '../../../shared/audio-core.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

class PCAudio extends AudioCore {
  pick() {
    this.tone({ freq: 1180, dur: 0.05, gain: 0.06, type: 'triangle' });
  }
  place(n = 1) {
    for (let i = 0; i < Math.min(n, 4); i++) this.noiseHit({ dur: 0.05, gain: 0.28, freq: 1500, q: 1.2, sweepTo: 600, at: i * 0.05 });
    this.tone({ freq: 196, dur: 0.1, gain: 0.08, type: 'sine', at: 0.02 });
  }
  pass() {
    this.noiseHit({ dur: 0.18, gain: 0.12, filter: 'highpass', freq: 2500, sweepTo: 1200 });
  }
  sweep() {
    this.noiseHit({ dur: 0.35, gain: 0.16, freq: 900, sweepTo: 3000, q: 0.7 });
  }
  shuffle() {
    for (let i = 0; i < 8; i++) this.noiseHit({ dur: 0.04, gain: 0.14, filter: 'highpass', freq: 3200, at: i * 0.05 });
  }
  swap() {
    this.tone({ freq: 400, to: 1200, dur: 0.35, gain: 0.05, type: 'sine' });
    this.noiseHit({ dur: 0.3, gain: 0.1, freq: 1200, sweepTo: 2600, q: 0.8 });
  }
  /** 범종: 어긋난 배음이 길게 울림 */
  bell() {
    const base = 130.8;
    [1, 2.0, 2.76, 4.07, 5.4].forEach((k, i) => this.tone({ freq: base * k, dur: 2.6 - i * 0.35, gain: 0.12 / (i + 1), type: 'sine', attack: 0.004 }));
    this.noiseHit({ dur: 0.08, gain: 0.15, freq: 600, q: 1 });
  }
  /** 반정: 징 (낮게 떨리며 커짐) */
  revo() {
    this.tone({ freq: 98, to: 92, dur: 1.8, gain: 0.22, type: 'sine', attack: 0.06 });
    this.tone({ freq: 196, to: 186, dur: 1.4, gain: 0.08, type: 'triangle', attack: 0.08 });
    this.tone({ freq: 294, dur: 1.0, gain: 0.04, type: 'sine', attack: 0.1, detune: 12 });
    this.noiseHit({ dur: 0.4, gain: 0.2, freq: 300, sweepTo: 120, q: 0.6 });
  }
  out() {
    [659, 784, 988].forEach((f, i) => this.tone({ freq: f, dur: 0.2, gain: 0.08, type: 'triangle', at: i * 0.08 }));
  }
  myTurn() {
    this.tone({ freq: 784, dur: 0.08, gain: 0.07, type: 'triangle' });
    this.tone({ freq: 1047, dur: 0.12, gain: 0.07, type: 'triangle', at: 0.07 });
  }
  win() {
    [523, 587, 659, 784, 880, 1047].forEach((f, i) => this.tone({ freq: f, dur: i === 5 ? 0.7 : 0.16, gain: 0.12, type: 'triangle', at: i * 0.12 }));
    this.bell();
  }
  lose() {
    [587, 523, 440, 392].forEach((f, i) => this.tone({ freq: f, dur: i === 3 ? 0.5 : 0.2, gain: 0.09, type: 'triangle', at: i * 0.18 }));
  }

  stepLength() {
    return 0.24;
  }
  scheduleStep(step, at) {
    const bus = this.bgmBus;
    // 평조 느낌 5음계 (솔 라 도 레 미), 16칸 × 4마디
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const mel = [
      [67, null, null, 69, 72, null, 69, null, 67, null, 64, null, 67, null, null, null],
      [69, null, 72, null, 74, null, 72, 69, 67, null, null, 69, 64, null, null, null],
      [72, null, 74, 76, null, 74, 72, null, 69, null, 72, null, 74, null, null, null],
      [69, null, 67, null, 64, null, 62, null, 64, null, 67, null, 67, null, null, null],
    ];
    const n = mel[bar][s];
    // 가야금처럼: 짧게 뜯고 빨리 사라짐 + 살짝 꺾임
    if (n != null) this.tone({ freq: NOTE(n), to: NOTE(n) * 0.995, dur: 0.5, gain: 0.035, type: 'triangle', at, bus, attack: 0.003 });
    if (s === 0 || s === 8) this.tone({ freq: NOTE([43, 45, 48, 43][bar]), dur: 0.9, gain: 0.05, type: 'sine', at, bus });
    if (s === 12) this.noiseHit({ dur: 0.05, gain: 0.04, freq: 800, at, bus }); // 장구 '덕'
  }
}

export const audio = new PCAudio();
