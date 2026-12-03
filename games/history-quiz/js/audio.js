// 역사왕중왕전 소리: 읽기 째깍, 보기 공개 '징', 정답 딩동, 오답 뿌우, 마지막 5초 긴장음, 시상대 팡파르
// 배경음: 국악 5음(궁·상·각·치·우 느낌의 C D F G A) 장단으로 직접 만든 짧은 반복 멜로디
import { AudioCore } from '../../../shared/audio-core.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

class HQAudio extends AudioCore {
  tick() {
    this.noiseHit({ dur: 0.03, gain: 0.18, freq: 3200, q: 3 });
    this.tone({ freq: 1500, dur: 0.03, gain: 0.04, type: 'square' });
  }
  open() {
    // 징 비슷하게: 낮은 음 + 맥놀이
    this.tone({ freq: 196, dur: 1.1, gain: 0.16, type: 'sine' });
    this.tone({ freq: 199, dur: 1.1, gain: 0.1, type: 'sine' });
    this.tone({ freq: 392, dur: 0.6, gain: 0.04, type: 'triangle' });
  }
  pick() {
    this.tone({ freq: 880, dur: 0.06, gain: 0.08, type: 'triangle' });
  }
  tense() {
    this.tone({ freq: 220, dur: 0.12, gain: 0.12, type: 'square' });
    this.tone({ freq: 233, dur: 0.12, gain: 0.06, type: 'square' });
  }
  right() {
    this.tone({ freq: 784, dur: 0.14, gain: 0.12, type: 'triangle' });
    this.tone({ freq: 1047, dur: 0.3, gain: 0.12, type: 'triangle', at: 0.12 });
  }
  wrong() {
    this.tone({ freq: 233, to: 150, dur: 0.4, gain: 0.14, type: 'sawtooth' });
  }
  rank() {
    [523, 587, 698].forEach((f, i) => this.tone({ freq: f, dur: 0.1, gain: 0.07, type: 'triangle', at: i * 0.07 }));
  }
  win() {
    [523, 587, 698, 784, 880, 784, 1047].forEach((f, i) => this.tone({ freq: f, dur: i === 6 ? 0.7 : 0.16, gain: 0.14, type: 'square', at: i * 0.12 }));
    this.tone({ freq: 131, dur: 1.4, gain: 0.12, type: 'sine', at: 0.7 });
  }
  lose() {
    [698, 587, 523, 440].forEach((f, i) => this.tone({ freq: f, dur: i === 3 ? 0.5 : 0.2, gain: 0.09, type: 'triangle', at: i * 0.18 }));
  }

  stepLength() {
    return 0.22;
  }
  scheduleStep(step, at) {
    const bus = this.bgmBus;
    const s = step % 12; // 세마치 느낌 3박 × 4
    const bar = Math.floor(step / 12) % 4;
    // 장구 비슷한 북: 덩(낮게) · 기덕(가볍게)
    if (s % 3 === 0) this.tone({ freq: s === 0 ? 90 : 120, to: 60, dur: 0.18, gain: s === 0 ? 0.14 : 0.07, type: 'sine', at, bus });
    if (s % 3 === 2) this.noiseHit({ dur: 0.04, gain: 0.05, freq: 2400, q: 2, at, bus });
    const mel = [
      [72, null, 74, 77, null, 74, 72, null, 69, 72, null, null],
      [74, null, 77, 79, null, 81, 79, null, 77, 74, null, null],
      [81, null, 79, 77, null, 79, 77, null, 74, 72, null, null],
      [74, null, 72, 69, null, 72, 74, null, 72, 67, null, null],
    ];
    const n = mel[bar][s];
    if (n != null) {
      this.tone({ freq: NOTE(n), dur: 0.26, gain: 0.035, type: 'triangle', at, bus });
      this.tone({ freq: NOTE(n) * 1.004, dur: 0.3, gain: 0.015, type: 'sine', at: at + 0.02, bus }); // 농현 비슷한 떨림
    }
  }
}

export const audio = new HQAudio();
