// 스도쿠 소리: 나무 조각 '톡', 줄 완성 '도미솔', 메모 '사각', 승리 아르페지오
// 배경음: 조용한 마림바풍 반복 (직접 만든 멜로디)
import { AudioCore } from '../../../shared/audio-core.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

class SudokuAudio extends AudioCore {
  select() {
    this.noiseHit({ dur: 0.025, gain: 0.1, freq: 2600, q: 1.4 });
  }
  place(d) {
    this.noiseHit({ dur: 0.05, gain: 0.26, freq: 1100, q: 1.2, sweepTo: 500 });
    this.tone({ freq: NOTE([60, 62, 64, 67, 69, 72, 74, 76, 79][d - 1]), dur: 0.2, gain: 0.1, type: 'triangle' });
  }
  note() {
    this.noiseHit({ dur: 0.07, gain: 0.1, freq: 4200, q: 0.8 });
  }
  erase() {
    this.noiseHit({ dur: 0.1, gain: 0.14, freq: 1800, q: 0.7, sweepTo: 900 });
  }
  undo() {
    this.tone({ freq: 520, to: 330, dur: 0.12, gain: 0.08, type: 'triangle' });
  }
  hint() {
    [880, 1175].forEach((f, i) => this.tone({ freq: f, dur: 0.16, gain: 0.08, type: 'sine', at: i * 0.09 }));
  }
  line() {
    [72, 76, 79].forEach((n, i) => this.tone({ freq: NOTE(n), dur: 0.22, gain: 0.1, type: 'triangle', at: 0.1 + i * 0.07 }));
  }
  open() {
    for (let i = 0; i < 12; i++) this.noiseHit({ dur: 0.04, gain: 0.1, freq: 900 + (i % 4) * 160, q: 1.2, at: i * 0.055 });
  }
  win() {
    [60, 64, 67, 72, 76, 79, 84, 88].forEach((n, i) => this.tone({ freq: NOTE(n), dur: i === 7 ? 0.9 : 0.24, gain: 0.13, type: 'triangle', at: i * 0.1 }));
  }
  stepLength() {
    return 0.34;
  }
  scheduleStep(step, at) {
    const bus = this.bgmBus;
    const bar = Math.floor(step / 8) % 8;
    const s = step % 8;
    const root = [48, 45, 41, 43, 48, 52, 41, 43][bar];
    if (s === 0) this.tone({ freq: NOTE(root), dur: 1.4, gain: 0.09, type: 'triangle', at, bus });
    if (s === 3 || s === 6) this.tone({ freq: NOTE(root + 12 + (s === 3 ? 7 : 4)), dur: 0.5, gain: 0.03, type: 'sine', at, bus });
    const mel = [
      [72, 0, 76, 0, 79, 0, 76, 0],
      [72, 0, 0, 69, 0, 0, 0, 0],
      [69, 0, 72, 0, 77, 0, 76, 0],
      [74, 0, 0, 0, 67, 0, 0, 0],
      [76, 0, 79, 0, 84, 0, 79, 0],
      [76, 0, 0, 71, 0, 0, 0, 0],
      [72, 0, 69, 0, 72, 0, 74, 0],
      [71, 0, 0, 0, 0, 0, 0, 0],
    ][bar][s];
    if (mel) this.tone({ freq: NOTE(mel), dur: 0.45, gain: 0.042, type: 'sine', at, bus });
  }
}

export const audio = new SudokuAudio();
