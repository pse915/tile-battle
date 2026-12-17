// 코스 목록과 지도 불러오기. 목록은 지도를 만들지 않고도 준비 화면에 보여 줄 수 있게 거리까지 적어 둠
export const COURSES = [
  { id: 'grand', map: 'gyeongju', region: '경주', name: '서라벌 대순환', desc: '첨성대에서 보문호, 토함산, 불국사를 지나 월정교까지', laps: 1, km: 9.3 },
  { id: 'old', map: 'gyeongju', region: '경주', name: '천년고도', desc: '대릉원과 동궁과 월지, 월정교를 도는 시내 코스', laps: 3, km: 3.5 },
  { id: 'lake', map: 'gyeongju', region: '경주', name: '보문호 한 바퀴', desc: '벚꽃길이 이어지는 빠른 호숫가 코스', laps: 3, km: 2.5 },
  { id: 'tongyeong', map: 'tongyeong', region: '통영', name: '통영대교와 동피랑', desc: '통영대교를 건너 통영항과 강구안을 지나 동피랑까지', laps: 1, km: 5.4 },
  { id: 'jungnim', map: 'jungnim', region: '통영', name: '죽림 바닷가', desc: '아파트 사이 시내 길과 탁 트인 해안로를 도는 코스', laps: 2, km: 3 },
  { id: 'hansando', map: 'hansando', region: '통영', name: '한산도 일주', desc: '섬을 한 바퀴 도는 굽이진 바닷길과 고갯길', laps: 1, km: 7.3 },
  { id: 'gohyeon', map: 'gohyeon', region: '거제', name: '고현에서 상문동', desc: '버스터미널을 나서 시청과 포로수용소유적공원을 지나 상문동까지', laps: 1, km: 6 },
  { id: 'geoga', map: 'geoga', region: '거제', name: '거가대교', desc: '사장교 두 개를 건너 바다 밑 터널로 가덕도까지', laps: 1, km: 8.8 },
  { id: 'sadeung', map: 'sadeung', region: '거제', name: '신거제대교 해안도로', desc: '신거제대교를 건너 성포항 바닷길을 따라 사등리까지', laps: 1, km: 8.8 },
];
export const idsOf = (map) => COURSES.filter((c) => c.map === map).map((c) => c.id);

const read = async (f) => {
  const url = new URL(`../../maps/${f}.json`, import.meta.url);
  if (url.protocol === 'file:') return JSON.parse(await (await import('node:fs/promises')).readFile(url, 'utf8'));
  const r = await fetch(url); if (!r.ok) throw Error(`지도 ${f}: ${r.status}`); return r.json();
};
export async function loadMap(id) {
  if (id === 'gyeongju') return (await import('./gyeongju.js')).gyeongju;
  const [{ coastMap }, data] = await Promise.all([import('./coast.js'), read(id)]);
  return coastMap(data);
}
