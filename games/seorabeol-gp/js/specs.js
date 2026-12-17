// 차 종류와 성능. three.js 없이 서버·테스트도 같이 씀
// W: 거울을 뺀 너비, wb: 앞뒤 바퀴 사이, r: 바퀴 반지름(모델에서 잰 값), power kW, mass kg, vmax m/s
export const CARS = [
  { id: 'model3', file: 'model3', name: 'Model 3', desc: '균형 잡힌 전기 세단. 처음이라면 이 차!', L: 4.694, W: 1.85, H: 1.44, wb: 2.954, r: 0.367, track: 0.929, power: 340, grip: 1.39, mass: 1780, vmax: 76, stat: [7, 7, 8] },
  { id: 'modely', file: 'modely', name: 'Model Y', desc: '묵직하고 든든한 전기 SUV. 잘 안 미끄러져요.', L: 4.751, W: 1.92, H: 1.6, wb: 2.882, r: 0.369, track: 0.916, power: 350, grip: 1.45, mass: 1950, vmax: 73, stat: [6, 8, 9] },
  { id: 'model3p', file: 'model3', name: 'Model 3 퍼포먼스', desc: '차체를 낮춘 고성능형. 가장 빠르지만 예민해요.', L: 4.694, W: 1.85, H: 1.42, wb: 2.954, r: 0.367, track: 0.929, low: 0.022, dark: 1, power: 470, grip: 1.42, mass: 1830, vmax: 86, stat: [9, 8, 5] },
  { id: 'cybertruck', file: 'cybertruck', name: '사이버트럭', desc: '각진 스테인리스 픽업. 무겁지만 힘이 넘쳐요.', L: 5.683, W: 2.05, H: 1.79, wb: 3.671, r: 0.475, track: 1.091, steel: 1, power: 630, grip: 1.36, mass: 3000, vmax: 72, stat: [8, 6, 6] },
];
export const PAINTS = ['#b3121c', '#1450b8', '#eceae4', '#121417', '#e8a50e', '#0f7a5a', '#7d858d', '#6a1f86', '#b4babd'];
