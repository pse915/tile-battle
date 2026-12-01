// 눈썰미 탑 소리: 카운트다운 '똑', 시작 '띠리링', 정답 '뾰롱', 틀림 '뿌우', 봇 '톡', 승리 팡파르
// 배경음: 가볍게 통통 튀는 실로폰 (F - Dm - Bb - C, 직접 만든 멜로디)
import { AudioCore } from '../../../shared/audio-core.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

class ETAudio extends AudioCore {
  tick() {
    this.tone({ freq: 880, dur: 0.08, gain: 0.09, type: 'square' });
  }
  go() {
    [784, 988, 1319].forEach((f, i) => this.tone({ freq: f, dur: 0.14, gain: 0.1, type: 'triangle', at: i * 0.06 }));
  }
  right() {
    this.tone({ freq: 988, dur: 0.08, gain: 0.1, type: 'triangle' });
    this.tone({ freq: 1480, dur: 0.16, gain: 0.1, type: 'triangle', at: 0.06 });
    this.noiseHit({ dur: 0.05, gain: 0.15, freq: 2400, q: 1, at: 0.02 });
  }
  wrong() {
    this.tone({ freq: 220, to: 150, dur: 0.3, gain: 0.16, type: 'sawtooth' });
  }
  locked() {
    this.tone({ freq: 180, dur: 0.06, gain: 0.08, type: 'square' });
  }
  botHit() {
    this.noiseHit({ dur: 0.06, gain: 0.22, freq: 1600, q: 1, sweepTo: 600 });
    this.tone({ freq: 523, dur: 0.07, gain: 0.06, type: 'square', at: 0.02 });
  }
  win() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone({ freq: f, dur: i === 6 ? 0.6 : 0.16, gain: 0.14, type: 'square', at: i * 0.11 }));
  }
  lose() {
    [523, 494, 440, 392].forEach((f, i) => this.tone({ freq: f, dur: i === 3 ? 0.5 : 0.2, gain: 0.1, type: 'triangle', at: i * 0.18 }));
  }
  stepLength() {
    return 0.15;
  }
  scheduleStep(step, at) {
    const bus = this.bgmBus;
    const bar = Math.floor(step / 8) % 4;
    const s = step % 8;
    const r = [41, 38, 46, 48][bar];
    if (s === 0 || s === 4) this.tone({ freq: NOTE(r - 12), dur: 0.2, gain: 0.09, type: 'triangle', at, bus });
    const mel = [
      [77, null, 81, null, 84, 81, null, 77],
      [74, null, 77, 81, null, 77, null, null],
      [82, null, 81, 77, null, 74, null, 77],
      [79, null, 76, null, 79, 84, null, null],
    ];
    const n = mel[bar][s];
    if (n != null) this.tone({ freq: NOTE(n), dur: 0.1, gain: 0.04, type: 'sine', at, bus });
  }
}

export const audio = new ETAudio();
