// 문제 만들기 워커: 달인 문제는 만드는 데 조금 걸려서 화면이 멈추지 않게 따로 돌림
import { generate } from './rules.js';

self.onmessage = (e) => self.postMessage(generate(e.data.level, e.data.no));
