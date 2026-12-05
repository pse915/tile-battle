// 체스 소리: 나무 말 '톡', 잡을 때 '딱', 체크 경고음, 조용한 서재 피아노
import { AudioCore } from '../../../shared/audio-core.js';

class ChessAudio extends AudioCore {
  select() {
    this.tone({ freq: 880, dur: 0.05, gain: 0.06, type: 'sine' });
  }
  place() {
    this.noiseHit({ dur: 0.05, gain: 0.45, freq: 1800, q: 3 });
    this.tone({ freq: 160, to: 90, dur: 0.1, gain: 0.3, type: 'triangle' });
  }
  capture() {
    this.noiseHit({ dur: 0.07, gain: 0.6, freq: 2600, q: 2 });
    this.tone({ freq: 240, to: 70, dur: 0.16, gain: 0.35, type: 'triangle' });
  }
  check() {
    this.tone({ freq: 740, dur: 0.12, gain: 0.14, type: 'square' });
    this.tone({ freq: 988, dur: 0.18, gain: 0.12, type: 'square', at: 0.12 });
  }
  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, dur: 0.3, gain: 0.18, type: 'triangle', at: i * 0.11 }));
  }
  lose() {
    [392, 330, 262].forEach((f, i) => this.tone({ freq: f, dur: 0.35, gain: 0.14, type: 'sine', at: i * 0.16 }));
  }
  stepLength() {
    return 0.42;
  }
  // 느린 아르페지오 (Am - F - C - G)
  scheduleStep(step, at) {
    const chords = [
      [220, 261.6, 329.6],
      [174.6, 220, 261.6],
      [130.8, 196, 261.6],
      [196, 246.9, 293.7],
    ];
    const ch = chords[Math.floor(step / 8) % 4];
    const s = step % 8;
    if (s === 0) this.tone({ freq: ch[0] / 2, dur: 2.4, gain: 0.05, type: 'sine', at, bus: this.bgmBus });
    if (s % 2 === 0) this.tone({ freq: ch[(s / 2) % 3] * 2, dur: 0.8, gain: 0.03, type: 'sine', at, bus: this.bgmBus });
  }
}

export const audio = new ChessAudio();
