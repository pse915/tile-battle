// 자동차 소리표와 엔진 토막 만들기 (Web Audio 없이 계산만 — 검사에서도 그대로 돌려 봄)
// eq는 실제 차 영상의 가속 구간에서 잰 음역별 크기(dB)를 바탕으로 정함. 소리 파일은 쓰지 않고 모두 합성
//  음역 한가운데(Hz):  57  113  225  445  890 1770 3540 7070
export const EQ_HZ = [57, 113, 225, 445, 890, 1770, 3540, 7070];

// 점화 간격(크랭크 각도, 720° 한 사이클)과 어느 쪽 배기관으로 나가는지(0·1)
const F = (angs, banks) => angs.map((a, i) => [a, banks ? +banks[i] : 0]);
export const FIRING = {
  i3: F([0, 240, 480]),
  i4: F([0, 180, 360, 540]),
  b4: F([0, 180, 360, 540], '0011'), // 수평대향 4기통: 좌우 배기관 길이가 달라 두둥두둥
  i6: F([0, 120, 240, 360, 480, 600]),
  v6: F([0, 120, 240, 360, 480, 600], '010101'),
  b6: F([0, 120, 240, 360, 480, 600], '010101'),
  v8: F([0, 90, 180, 270, 360, 450, 540, 630], '01011010'), // 크로스플레인 V8: 한쪽 관으로 연달아 두 번 → 부르르
  v10: F([0, 54, 144, 198, 288, 342, 432, 486, 576, 630], '0101010101'), // R8 V10: 54°·90° 엇갈림
  ro: F([0, 180, 360, 540], '0101'), // 2로터
};
// f 점화, odd 좌우 배기관 차이, rough 실린더마다 고르지 않은 정도, grit 거친 숨소리, v 크기, tr 변속기, tb 터보, pop 악셀 뗄 때 후연소
const P = (f, eq, o = {}) => ({ f, eq, odd: 0.25, rough: 0.12, grit: 0.3, v: 1, tr: 'at', tb: 0, pop: 0, ...o });
const E = {
  i4: [-8, -1, 0, -3, -9, -15, -23, -32], i4t: [-7, 0, -1, -3, -12, -19, -26, -34], i3: [-4, 0, -3, -7, -13, -19, -28, -38],
  v6: [-10, -1, 0, -3, -10, -17, -25, -34], v6t: [-12, 0, -2, -2, -10, -18, -25, -36], v8t: [-6, 0, -3, -7, -13, -19, -27, -34],
};
const i4 = (o) => P('i4', E.i4, { rough: 0.1, v: 0.92, ...o }), i4t = (o) => P('i4', E.i4t, { rough: 0.1, v: 0.95, tb: 0.5, ...o }), i3 = (o) => P('i3', E.i3, { rough: 0.16, v: 0.9, ...o });
export const CAR_SOUND = {
  g80: P('v6', E.v6t, { tb: 0.4, v: 0.95 }), g70: P('v6', E.v6t, { tb: 0.5, pop: 0.3 }), stinger33: P('v6', [-13, 0, -3, -2, -9, -17, -24, -36], { tb: 0.6, pop: 0.4 }),
  stinger20: i4t(), k5: i4t({ eq: [-6, 0, -4, -4, -8, -12, -20, -28] }), sportage: i4t(), sorento: i4t({ eq: [-5, 0, -2, -5, -13, -20, -27, -35] }), carnival: P('v6', E.v6),
  casper: i3({ tb: 0.3 }), ray: i3(), morning: i3(), swift: i3({ tr: 'mt' }), p208: i3({ tb: 0.4 }), p2008: i3({ tb: 0.4 }),
  staria: P('i4', [-6, 0, 0, -6, -9, -11, -18, -28], { rough: 0.3, grit: 0.7, tb: 0.7, diesel: 1 }), p3008: P('i4', [-6, 0, 0, -6, -10, -13, -20, -30], { rough: 0.26, grit: 0.6, tb: 0.6, diesel: 1, tr: 'mt' }),
  p911: P('b6', [-10, -4, -2, 0, -4, -9, -17, -27], { odd: 0.3, grit: 0.35, v: 1.1, tr: 'dct', pop: 0.6 }), macan: P('v6', E.v6t, { tb: 0.5, tr: 'dct', pop: 0.5 }),
  panamera: P('v8', E.v8t, { odd: 0.4, tb: 0.4, tr: 'dct', pop: 0.5, v: 1.05 }), r8: P('v10', [-17, -8, 0, -3, -6, -12, -20, -27], { odd: 0.3, v: 1.1, tr: 'dct', pop: 0.7 }),
  a4: i4t({ tr: 'dct', pop: 0.2 }), q7: P('v6', E.v6t, { tb: 0.4 }), rs6: P('v8', E.v8t, { odd: 0.42, tb: 0.5, pop: 0.8, v: 1.08 }),
  g63: P('v8', [-4, 0, -3, -7, -10, -16, -24, -32], { odd: 0.6, tb: 0.4, pop: 0.8, v: 1.1 }), bmwx5: P('v8', [-6, 0, -5, -8, -13, -19, -28, -36], { odd: 0.35, tb: 0.5, pop: 0.7, v: 1.05 }), bmwm5: P('v8', [-6, 0, -5, -8, -12, -18, -27, -35], { odd: 0.35, tb: 0.5, pop: 0.8, v: 1.1 }),
  mustang: P('v8', [-13, -3, -2, 0, -7, -10, -17, -24], { odd: 0.6, rough: 0.16, v: 1.12, tr: 'mt', pop: 0.6 }), corvette8: P('v8', [-16, -6, -2, 0, -2, -6, -12, -23], { odd: 0.5, rough: 0.16, v: 1.12, tr: 'dct', pop: 0.6 }),
  corvette7: P('v8', [-10, -2, 0, -2, -6, -10, -17, -26], { odd: 0.6, rough: 0.18, v: 1.12, tr: 'mt', pop: 0.6 }), escalade: P('v8', [-5, 0, -2, -6, -12, -18, -26, -35], { odd: 0.55, rough: 0.16 }),
  lc500: P('v8', [-18, -5, -3, 0, -2, -7, -12, -21], { odd: 0.45, v: 1.1, pop: 0.6 }), lc200: P('v8', [-6, 0, -2, -5, -12, -19, -27, -35], { odd: 0.45 }),
  bronco: P('v6', [-9, 0, -2, -4, -9, -15, -23, -32], { tb: 0.6, odd: 0.4 }), f150: P('v6', [-9, 0, -2, -3, -8, -14, -22, -31], { tb: 0.7, odd: 0.45, pop: 0.4, v: 1.05 }), xt6: P('v6', E.v6),
  supra4: P('i6', [-6, 0, -1, -4, -10, -16, -24, -31], { rough: 0.08, tb: 0.9, tr: 'mt', pop: 0.4, v: 1.05 }), r34: P('i6', [-13, -4, 0, -4, -3, -6, -11, -18], { rough: 0.1, tb: 1, tr: 'mt', pop: 0.5, v: 1.08 }),
  r35: P('v6', [-6, 0, -3, -9, -13, -18, -26, -34], { odd: 0.4, tb: 0.8, tr: 'dct', pop: 0.4, v: 1.05 }), rx7: P('ro', [-18, -8, -3, -4, 0, -7, -13, -24], { odd: 0.3, rough: 0.26, grit: 0.45, tb: 1, tr: 'mt', pop: 0.9, v: 1.05 }),
  ae86: P('i4', [-14, -8, -3, 0, -4, -9, -17, -25], { grit: 0.35, tr: 'mt', pop: 0.4 }), mx5: P('i4', [-13, -9, -4, 0, -6, -14, -21, -26], { tr: 'mt', pop: 0.2 }),
  brz: P('b4', [-6, 0, -2, -5, -9, -16, -24, -32], { odd: 0.45, tr: 'mt', pop: 0.2 }), outback: P('b4', E.i4, { odd: 0.6, v: 0.95 }),
  evo9: P('i4', [-17, -8, 0, -1, -6, -8, -13, -18], { rough: 0.14, grit: 0.4, tb: 1, tr: 'mt', pop: 0.8, v: 1.08 }), civicfk8: P('i4', [-7, -1, 0, -1, -11, -17, -22, -31], { tb: 0.8, tr: 'mt', pop: 0.4 }),
  golf8: i4t({ eq: [-8, 0, -2, -4, -11, -19, -28, -38], tr: 'dct', pop: 0.6, v: 1 }), xc60: i4t(), xc90: i4t({ eq: [-5, 0, -2, -5, -13, -20, -27, -35] }), s90: i4t({ v: 0.9 }), cclass: i4t({ v: 0.92 }),
  rav4: i4(), camry: i4({ v: 0.9 }), cx5: i4(), jimny: i4({ rough: 0.16, tr: 'mt' }),
};

// 전기차: n 모터 음의 차수(회전당 몇 번 우는지), gr 감속비, whine 우는 소리, hum 낮은 웅웅거림, syn 스피커로 내는 주행음(화음 비율), two 두 단 변속, fake 가상 엔진
const EV = { n: 8, gr: 9.5, whine: 1, hum: 1, syn: null, v: 1 };
const EV_MK = { 테슬라: { n: 6, gr: 9, whine: 1.15 }, 현대: { n: 8, gr: 10.6, hum: 1.1 }, 기아: { n: 8, gr: 10.6, hum: 1.1 }, BMW: { n: 6, gr: 8.8, whine: 0.8, syn: [1, 1.5, 2.25], sv: 0.7 }, 벤츠: { n: 6, gr: 9, whine: 0.7, syn: [1, 1.26, 2], sv: 0.6 }, 닛산: { n: 8, gr: 8.2, whine: 1.3 }, BYD: { n: 8, gr: 10.6, whine: 1.2 }, 볼보: { n: 8, gr: 8.6, whine: 0.8 }, 폭스바겐: { n: 8, gr: 11.5, whine: 0.8 } };
const NGB = P('i4', [-8, 0, -2, -1, -5, -6, -10, -17], { rough: 0.14, grit: 0.4, tr: 'dct', pop: 1, tb: 0.5, v: 1.05 }); // N 액티브 사운드: 2.0 터보 소리와 가짜 8단 변속
const EV_ID = {
  ioniq5n: { fake: NGB, whine: 0.5 }, ioniq6n: { fake: NGB, whine: 0.5 }, taycan: { n: 8, gr: 15, two: 8.05, whine: 0.8, syn: [1, 1.5, 2, 3], sv: 1.3 }, etrongt: { n: 8, gr: 15, two: 8.05, whine: 0.7, syn: [1, 1.5, 2, 2.5], sv: 1.2 },
  bmwi4: { syn: [1, 1.5, 2.25], sv: 1 }, models: { whine: 1.4, hum: 1.2, gr: 7.5 }, model3p: { whine: 1.35 }, roadster: { whine: 1.5, gr: 8.3 }, cybertruck: { hum: 1.5, gr: 13 }, hummer: { hum: 1.6, gr: 13.3, syn: [1, 1.5], sv: 0.9 }, mache: { syn: [1, 2, 3], sv: 0.9 }, nexo: { whine: 0.9, hiss: 1 }, q4: { gr: 11.5, whine: 0.8 },
};
export const evSound = (C) => (C._ev ||= { ...EV, ...EV_MK[C.mk], ...EV_ID[C.id] });
/** 엔진 소리가 나는 차인가: 내연기관이거나 가상 엔진이 있는 전기차. 바이크는 따로 */
export const engineOf = (C) => (C.bike ? null : C.ice ? CAR_SOUND[C.id] || (C.cyl >= 8 ? CAR_SOUND.escalade : C.cyl >= 6 ? CAR_SOUND.carnival : C.cyl === 3 ? CAR_SOUND.ray : CAR_SOUND.rav4) : evSound(C).fake || null);

export const CAR_RPM = [750, 1250, 2000, 3100, 4600, 6600, 9200];
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** 귀에 들리는 크기로 맞춤: 작은 스피커에서 안 나는 낮은 소리는 덜 치고, 봉우리는 부드럽게 눌러 단단하게 */
export function level(d, sr, rms = 0.3) {
  const a = Math.exp(-6.2832 * 160 / sr); let lp = d[d.length - 1], e = 0;
  for (const x of d) { lp = x + (lp - x) * a; e += (x - lp) ** 2; }
  const g = rms / Math.sqrt(e / d.length || 1); let pk = 0;
  for (let i = 0; i < d.length; i++) { d[i] = Math.tanh(d[i] * g); pk = Math.max(pk, Math.abs(d[i])); }
  return pk;
}
/** 회전수 하나의 이어지는 토막. 펄스 하나의 음색(eq)은 회전수가 바뀌어도 그대로라 배기관 울림 높이가 고정됨 */
export function engineLoop(sr, p, rpm) {
  const cyc = 120 / rpm, N = Math.max(4, Math.ceil(0.7 / cyc)), len = Math.round(cyc * N * sr), d = new Float32Array(len), r = rng(11 + p.f.length * 7 + Math.round(p.odd * 100)), fire = FIRING[p.f];
  const mk = (det, dly) => EQ_HZ.map((hz, b) => { // 음역마다 잦아드는 사인 한 줄기
    const f = hz * det * (0.96 + r() * 0.08), tau = 1.5 / f, n = Math.min(len, Math.round(tau * 5 * sr)), a = Math.sqrt(f) * 10 ** (p.eq[b] / 20) * 0.03, w = new Float32Array(n), at = Math.min(8, n / 4);
    for (let i = 0; i < n; i++) w[i] = a * Math.min(1, i / at) * Math.exp(-i / sr / tau) * Math.sin(6.2832 * f * i / sr);
    return { w, dly: Math.round(dly * sr), hi: b > 3 };
  });
  const pipe = [mk(1, 0), mk(1 - p.odd * 0.12, p.odd * 0.0016)], nz = Float32Array.from({ length: 8192 }, () => r() * 2 - 1);
  const cyl = fire.map(() => [1 + (r() * 2 - 1) * p.rough, (r() * 2 - 1) * p.rough * 0.012]); // 실린더마다 늘 같은 버릇 → 반 차수 울림
  for (let c = 0; c < N; c++) fire.forEach(([ang, bank], k) => {
    const amp = cyl[k][0] * (bank ? 1 - p.odd * 0.55 : 1) * (0.94 + r() * 0.12), t0 = Math.round((c + ang / 720 + cyl[k][1] + (r() - 0.5) * 0.004) * cyc * sr);
    for (const { w, dly, hi } of pipe[bank]) {
      let q = (t0 + dly + len * 2) % len, z = (r() * 8192) | 0; const g = p.grit * (hi ? 1.6 : 0.5);
      for (let i = 0; i < w.length; i++) { d[q] += amp * w[i] * (1 + g * nz[z]); if (++q === len) q = 0; if (hi || i & 1) z = (z + 1) & 8191; }
    }
    if (p.diesel) { let q = t0 % len; if (q < 0) q += len; const g = 0.9 * amp * Math.min(1, 2600 / rpm); for (let i = 0; i < 260; i++) { const t = i / sr; d[q] += g * Math.exp(-t * 900) * Math.sin(6.2832 * 2300 * t) * 0.8; if (++q === len) q = 0; } } // 디젤 딸딸거림
  });
  level(d, sr);
  return d;
}
