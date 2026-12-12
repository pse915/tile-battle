// 프리셀 소리: 카드 집기 '착', 놓기 '탁', 홈 '도레미…'(숫자가 커질수록 높게), 승리 아르페지오
// 배경음: 느긋한 왈츠풍 피아노 (직접 만든 멜로디)
import { AudioCore } from '../../../shared/audio-core.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const SCALE = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81];

class FCAudio extends AudioCore {
  pick() {
    this.noiseHit({ dur: 0.04, gain: 0.16, freq: 3200, q: 1 });
  }
  place() {
    this.noiseHit({ dur: 0.06, gain: 0.26, freq: 1500, q: 0.9, sweepTo: 500 });
    this.tone({ freq: 190, to: 120, dur: 0.07, gain: 0.09 });
  }
  home(rank, at = 0) {
    this.tone({ freq: NOTE(SCALE[rank] + 12), dur: 0.22, gain: 0.1, type: 'triangle', at });
    this.noiseHit({ dur: 0.04, gain: 0.12, freq: 2200, q: 1, at });
  }
  shuffle() {
    for (let i = 0; i < 26; i++) this.noiseHit({ dur: 0.035, gain: 0.1, freq: 2200 + (i % 5) * 220, q: 1, at: i * 0.033 });
  }
  hint() {
    [880, 1175].forEach((f, i) => this.tone({ freq: f, dur: 0.16, gain: 0.08, type: 'sine', at: i * 0.09 }));
  }
  undo() {
    this.tone({ freq: 520, to: 330, dur: 0.12, gain: 0.08, type: 'triangle' });
  }
  win() {
    [60, 64, 67, 72, 76, 79, 84, 88].forEach((n, i) => this.tone({ freq: NOTE(n), dur: i === 7 ? 0.9 : 0.24, gain: 0.13, type: 'triangle', at: i * 0.1 }));
  }
  stepLength() {
    return 0.3;
  }
  scheduleStep(step, at) {
    const bus = this.bgmBus;
    const bar = Math.floor(step / 6) % 8;
    const s = step % 6;
    const root = [45, 41, 48, 43, 45, 41, 43, 48][bar];
    const third = [60, 57, 64, 59, 60, 57, 59, 64][bar];
    if (s === 0) this.tone({ freq: NOTE(root), dur: 0.9, gain: 0.1, type: 'triangle', at, bus });
    if (s === 2 || s === 4) this.tone({ freq: NOTE(third), dur: 0.4, gain: 0.04, type: 'sine', at, bus });
    const mel = [
      [76, 0, 72, 0, 74, 76],
      [77, 0, 0, 76, 72, 0],
      [79, 0, 76, 0, 72, 0],
      [74, 0, 0, 0, 71, 0],
      [72, 0, 76, 0, 81, 0],
      [79, 0, 77, 0, 72, 0],
      [74, 0, 71, 0, 67, 0],
      [72, 0, 0, 0, 0, 0],
    ][bar][s];
    if (mel) this.tone({ freq: NOTE(mel), dur: 0.5, gain: 0.045, type: 'sine', at, bus });
  }
}

export const audio = new FCAudio();
