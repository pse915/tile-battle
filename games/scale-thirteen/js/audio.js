// 열셋 저울 소리: 카드 고르기 '톡', 내기 '착', 뒤집기 '촤르륵', 버팀 '딩동', 기울어짐 '쿵 스르륵', 승리 팡파르
// 배경음: 통통 튀는 마림바 느낌 (C - Am - F - G, 직접 만든 멜로디)
import { AudioCore } from '../../../shared/audio-core.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

class SCAudio extends AudioCore {
  pick() {
    this.tone({ freq: 1320, dur: 0.05, gain: 0.07, type: 'triangle' });
  }
  place() {
    this.noiseHit({ dur: 0.06, gain: 0.3, freq: 1800, q: 1, sweepTo: 700 });
    this.tone({ freq: 523, dur: 0.08, gain: 0.08, type: 'square', at: 0.02 });
  }
  flip(n = 3) {
    for (let i = 0; i < n; i++) this.noiseHit({ dur: 0.05, gain: 0.18, filter: 'highpass', freq: 3000, at: i * 0.07 });
  }
  cancel() {
    this.tone({ freq: 660, to: 330, dur: 0.2, gain: 0.07, type: 'triangle' });
  }
  held() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone({ freq: f, dur: 0.22, gain: 0.09, type: 'triangle', at: i * 0.08 }));
  }
  tipped() {
    this.tone({ freq: 140, to: 60, dur: 0.35, gain: 0.25, type: 'sine' });
    this.noiseHit({ dur: 0.25, gain: 0.25, freq: 400, sweepTo: 120, q: 0.8 });
    this.tone({ freq: 600, to: 200, dur: 0.5, gain: 0.05, type: 'triangle', at: 0.15 });
  }
  myTurn() {
    this.tone({ freq: 880, dur: 0.08, gain: 0.07, type: 'triangle' });
    this.tone({ freq: 1175, dur: 0.12, gain: 0.07, type: 'triangle', at: 0.07 });
  }
  win() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone({ freq: f, dur: i === 6 ? 0.6 : 0.16, gain: 0.14, type: 'square', at: i * 0.11 }));
  }
  lose() {
    [523, 494, 440, 392].forEach((f, i) => this.tone({ freq: f, dur: i === 3 ? 0.5 : 0.2, gain: 0.1, type: 'triangle', at: i * 0.18 }));
  }

  stepLength() {
    return 0.17;
  }
  scheduleStep(step, at) {
    const bus = this.bgmBus;
    const bar = Math.floor(step / 8) % 4;
    const s = step % 8;
    const roots = [48, 45, 41, 43];
    const r = roots[bar];
    if (s === 0 || s === 4) this.tone({ freq: NOTE(r - 12), dur: 0.22, gain: 0.1, type: 'triangle', at, bus });
    const mel = [
      [72, null, 76, 79, null, 76, null, 74],
      [72, null, 69, null, 72, 76, null, null],
      [77, null, 76, 72, null, 69, null, 72],
      [74, null, 71, null, 74, 79, null, null],
    ];
    const n = mel[bar][s];
    if (n != null) this.tone({ freq: NOTE(n), dur: 0.12, gain: 0.04, type: 'sine', at, bus });
  }
}

export const audio = new SCAudio();
