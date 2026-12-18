// 차 종류와 성능. three.js 없이 서버·테스트도 같이 씀
// W: 거울을 뺀 너비, wb: 앞뒤 바퀴 사이, r: 바퀴 반지름(모델에서 잰 값), power kW, mass kg, vmax m/s
export const CARS = [
  { id: 'model3', file: 'model3', name: 'Model 3', desc: '균형 잡힌 전기 세단. 처음이라면 이 차!', L: 4.694, W: 1.85, H: 1.44, wb: 2.954, r: 0.367, track: 0.929, power: 340, grip: 1.39, mass: 1780, vmax: 76, stat: [7, 7, 8] },
  { id: 'modely', file: 'modely', name: 'Model Y', desc: '묵직하고 든든한 전기 SUV. 잘 안 미끄러져요.', L: 4.751, W: 1.92, H: 1.6, wb: 2.882, r: 0.369, track: 0.916, power: 350, grip: 1.45, mass: 1950, vmax: 73, stat: [6, 8, 9] },
  { id: 'model3p', file: 'model3', name: 'Model 3 퍼포먼스', desc: '차체를 낮춘 고성능형. 가장 빠르지만 예민해요.', L: 4.694, W: 1.85, H: 1.42, wb: 2.954, r: 0.367, track: 0.929, low: 0.022, dark: 1, power: 470, grip: 1.42, mass: 1830, vmax: 86, stat: [9, 8, 5] },
  { id: 'modelx', file: 'modelx', name: 'Model X', desc: '날개처럼 열리는 문의 큰 전기 SUV. 넓고 힘세요.', L: 5.057, W: 2.0, H: 1.68, wb: 2.963, r: 0.38, track: 0.986, power: 560, grip: 1.4, mass: 2450, vmax: 74, stat: [8, 7, 7] },
  { id: 'roadster', file: 'roadster', name: '로드스터', desc: '테슬라의 새 2인승 스포츠카. 가장 빠르지만 다루기 어려워요.', L: 4.31, W: 1.9, H: 1.15, wb: 2.816, r: 0.355, track: 0.949, power: 720, grip: 1.5, mass: 1800, vmax: 92, stat: [10, 9, 4] },
  { id: 'ioniq5', file: 'ioniq5', name: '아이오닉 5', desc: '네모난 디자인의 현대 전기 SUV. 편하고 안정적이에요.', L: 4.635, W: 1.89, H: 1.6, wb: 3.008, r: 0.37, track: 0.893, power: 300, grip: 1.38, mass: 2100, vmax: 70, stat: [6, 7, 9] },
  { id: 'ioniq5n', file: 'ioniq5n', n: 1, name: '아이오닉 5 N', desc: '서킷을 달리는 고성능 아이오닉. 빠르고 잘 돌아요.', L: 4.715, W: 1.94, H: 1.58, wb: 3.0, r: 0.37, track: 0.968, power: 480, grip: 1.47, mass: 2200, vmax: 84, stat: [9, 9, 6] },
  { id: 'ioniq6n', file: 'ioniq6n', n: 1, name: '아이오닉 6 N', desc: '매끈한 유선형 고성능 세단. 고속에서 특히 빨라요.', L: 4.935, W: 1.94, H: 1.5, wb: 2.993, r: 0.37, track: 0.965, power: 480, grip: 1.46, mass: 2150, vmax: 87, stat: [9, 8, 6] },
  { id: 'ioniq6', file: 'ioniq6', name: '아이오닉 6', desc: '물방울처럼 매끈한 현대 전기 세단. 조용하고 멀리 가요.', L: 4.855, W: 1.88, H: 1.5, wb: 2.952, r: 0.36, track: 0.93, power: 320, grip: 1.39, mass: 2000, vmax: 75, stat: [7, 7, 8] },
  { id: 'ioniq9', file: 'ioniq9', name: '아이오닉 9', desc: '세 줄 좌석의 큰 현대 전기 SUV. 느긋하지만 든든해요.', L: 5.06, W: 1.98, H: 1.79, wb: 2.991, r: 0.39, track: 1.047, power: 320, grip: 1.36, mass: 2650, vmax: 66, stat: [5, 6, 9] },
  { id: 'bmwi4', file: 'bmwi4', name: 'BMW i4', desc: '날렵한 BMW 전기 그란쿠페. 코너를 잘 돌아요.', L: 4.783, W: 1.85, H: 1.45, wb: 2.88, r: 0.36, track: 0.933, power: 400, grip: 1.44, mass: 2200, vmax: 78, stat: [8, 8, 7] },
  { id: 'bmwix', file: 'bmwix', name: 'BMW iX', desc: 'BMW의 큰 전기 SUV. 힘 있고 안정적이에요.', L: 4.953, W: 1.97, H: 1.7, wb: 2.996, r: 0.385, track: 0.987, power: 400, grip: 1.4, mass: 2500, vmax: 70, stat: [7, 7, 8] },
  { id: 'eqs', file: 'eqs', name: '벤츠 EQS', desc: '메르세데스-벤츠의 큰 전기 세단. 부드럽고 고속에서 강해요.', L: 5.216, W: 1.93, H: 1.51, wb: 3.208, r: 0.37, track: 0.958, power: 400, grip: 1.38, mass: 2600, vmax: 80, stat: [8, 6, 8] },
  { id: 'g80', file: 'g80', ice: 1, name: '제네시스 G80', desc: '제네시스의 고급 세단(2세대). 조용하고 묵직하게 달려요.', L: 4.995, W: 1.925, H: 1.465, wb: 3.01, r: 0.37, track: 0.972, power: 300, grip: 1.4, mass: 2050, vmax: 76, stat: [7, 7, 8] },
  { id: 'byd_atto3', file: 'byd_atto3', name: 'BYD 아토 3', desc: 'BYD의 작은 전기 SUV. 다루기 쉬워요.', L: 4.455, W: 1.88, H: 1.62, wb: 2.723, r: 0.355, track: 0.891, power: 230, grip: 1.37, mass: 1750, vmax: 66, stat: [5, 7, 9] },
  { id: 'cybertruck', file: 'cybertruck', name: '사이버트럭', desc: '각진 스테인리스 픽업. 무겁지만 힘이 넘쳐요.', L: 5.683, W: 2.05, H: 1.79, wb: 3.671, r: 0.475, track: 1.091, steel: 1, power: 630, grip: 1.36, mass: 3000, vmax: 72, stat: [8, 6, 6] },
];
// N 전용 도색: 퍼포먼스 블루, 소울트로닉 오렌지, 아틀라스 화이트, 미드나잇 블랙, 사이버 그레이, 퍼포먼스 레드
export const N_PAINTS = ['#2b5f8f', '#d8571c', '#e9e9e4', '#15171a', '#5f6468', '#b0141f'];
export const N_NAMES = ['퍼포먼스 블루', '소울트로닉 오렌지', '아틀라스 화이트', '미드나잇 블랙', '사이버 그레이', '퍼포먼스 레드'];
export const PAINTS = ['#b3121c', '#1450b8', '#eceae4', '#121417', '#e8a50e', '#0f7a5a', '#7d858d', '#6a1f86', '#b4babd'];
