// 힌트 계산용 워커: 탐색이 길어져도 화면이 멈추지 않게 따로 돌림
import { solve } from './rules.js';

self.onmessage = (e) => self.postMessage(solve(e.data.g, e.data.limit));
