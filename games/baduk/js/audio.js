// 바둑 소리: 돌 놓는 '딱', 따낸 돌 '차르르', 잔잔한 대금풍 배경음
import { AudioCore } from '../../../shared/audio-core.js';

class BadukAudio extends AudioCore {
  select() {
    this.tone({ freq: 700, dur: 0.05, gain: 0.06, type: 'sine' });
  }
  place() {
    this.noiseHit({ dur: 0.04, gain: 0.6, freq: 3200, q: 4 });
    this.tone({ freq: 420, to: 260, dur: 0.07, gain: 0.25, type: 'triangle' });
  }
  capture(k = 1) {
    for (let i = 0; i < Math.min(k, 6); i++) this.noiseHit({ dur: 0.03, gain: 0.3, freq: 4000 - i * 200, q: 5, at: 0.12 + i * 0.05 });
  }
  pass() {
    this.tone({ freq: 523, dur: 0.12, gain: 0.12, type: 'triangle' });
    this.tone({ freq: 392, dur: 0.2, gain: 0.12, type: 'triangle', at: 0.12 });
  }
  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, dur: 0.3, gain: 0.18, type: 'triangle', at: i * 0.11 }));
  }
  lose() {
    [392, 330, 262].forEach((f, i) => this.tone({ freq: f, dur: 0.35, gain: 0.14, type: 'sine', at: i * 0.16 }));
  }
  stepLength() {
    return 0.6;
  }
  // 오음계(궁상각치우) 느린 선율
  scheduleStep(step, at) {
    const pent = [293.7, 329.6, 392, 440, 523.3];
    const melody = [0, 2, 3, 2, 4, 3, 2, -1, 1, 2, 0, -1, 3, 2, 1, 0];
    const n = melody[step % 16];
    if (n >= 0) this.tone({ freq: pent[n], dur: 1.1, gain: 0.035, type: 'sine', at, bus: this.bgmBus });
    if (step % 8 === 0) this.tone({ freq: 146.8, dur: 4, gain: 0.04, type: 'sine', at, bus: this.bgmBus });
  }
}

export const audio = new BadukAudio();
