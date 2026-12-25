// ===== 게임 모듈: 그랑프리 (1~8인 실시간 레이싱) =====
// 대기방·코스 고르기·차 고르기·기록만 여기서 맡고, 달리는 동안은 server/race-ws.mjs(WebSocket)가 맡음
// 실시간이라 집 서버(홀수 방)에서만 열림

const GP_OPTS = {
  course: ['grand', 'old', 'lake', 'tongyeong', 'jungnim', 'hansando', 'gohyeon', 'geoga', 'sadeung'],
  season: ['spring', 'summer', 'autumn'],
  time: ['day', 'sunset', 'night'],
  wet: [0, 1],
  level: [0, 1, 2],
  fill: [0, 1], // 빈자리를 AI 차로 채움
};
// games/seorabeol-gp/js/specs.js의 CARS와 같아야 함 (tests/seorabeol-online.test.mjs가 확인)
const GP_CARS = ['model3', 'modely', 'model3p', 'modelx', 'roadster', 'ioniq5', 'ioniq5n', 'ioniq6n', 'ioniq6', 'ioniq9', 'bmwi4', 'bmwix', 'eqs', 'g80', 'p911', 'panamera', 'macan', 'r8', 'a4', 'q7', 'byd_atto3', 'ex30', 'hondae', 'casper', 'kona', 'staria', 'nexo', 'ev3', 'ev6', 'ev9', 'k5', 'sportage', 'sorento', 'carnival', 'ray', 'morning', 'g70', 'eqe', 'g63', 'bmwi3', 'bmwi7', 'bmwx5', 'bmwm5', 'etrongt', 'q4', 'rs6', 'golf8', 'id4', 'idbuzz', 'taycan', 'xc60', 'xc90', 's90', 'polestar2', 'p208', 'p2008', 'seal', 'dolphin', 'seagull', 'mache', 'mustang', 'bronco', 'f150', 'bolt', 'corvette8', 'corvette7', 'xt6', 'escalade', 'hummer', 'rav4', 'supra4', 'ae86', 'lc200', 'rz', 'lc500', 'leaf', 'ariya', 'r35', 'r34', 'civicfk8', 'rx7', 'mx5', 'cx5', 'brz', 'outback', 'evo9', 'p3008', 'camry', 'jimny', 'swift', 'models', 'cclass', 'stinger33', 'stinger20', 'highland', 'juniper', 'amggt', 'gv70', 'essentia', 'avante', 'tucson', 'veloster', 'grandeur', 'k8', 'k9', 'seltos', 'niro', 'soul', 'torres', 'arkana', 'clio', 'bmwm3', 'bmwxm', 'bmwi8', 'eclass', 'sclass', 'gla', 'glc', 'gls', 'eqa', 'eqc', 'rs5', 'a6', 'q5', 'rsq8', 'polo', 'arteon', 'tiguan', 'touareg', 'p918', 'c40', 'polestar1', 'explorer', 'fordgt', 'trax', 'malibu', 'silverado', 'ct5', 'sierra', 'wrangler', 'cherokee', 'renegade', 'challenger', 'ram', 'grcorolla', 'gryaris', 'sienna', 'lc300', 'highlander', 'lexuses', 'lexusgx', 'lfa', 'nissanz', 's15', 'xtrail', 'juke', 'civicek9', 'crv', 'hrv', 'nsx90', 's2000', 'mazda3', 'rx8', 'wrx', 'forester', 'sealu', 'yangwang', 'su7', 'xpengp7', 'mini', 'defender', 'rrsport', 'discovery', 'ftype', 'emira', 'vantage', 'dbx', 'db11', 'spectre', 'stelvio', 'fiat500', 'abarth', 'sf90', 'purosangue', 'revuelto', 'urus', 'chiron', 'excel90', 'excel92', 'matiz', 'lanos', 'sonata95', 'sonata89', 'avantexd', 'tiburon98', 'accent95', 'equus', 'galloper', 'grace', 'espero', 'grandeurxg', 'minic', 'cv2', 'fiat500c', 'p205', 'a110c', 'sl300', 'p356', 'e30', 'bmw2002', 'p959', 'quattro', 'isetta', 'db5', 'etype', 'modelt', 'bronco70', 'ford32', 'crownvic', 'belair', 'impala67', 'c10', 'fury', 'eldorado', 'citroends', 'gto250', 'e190', 'jagmk2', 'countach', 'corvettec2', 'corvettec3', 'camaro69', 'renault5', 'mustang65', 'lemans', 'prince', 'supersalon', 'nubira', 'avella', 'sephia', 'potentia', 'concord', 'nexia', 'cobra', 'cosmo', 'delorean', 'gc8', 'gnx', 'lada', 'niva', 'p1800', 'trabant', 'z240', 'rexton', 'visto', 'carnival99', 'opirus', 'bongo99', 'besta', 'topic', 'combi', 'chairman', 'korando', 'esprit', 'seven', 'landy', 'willys', 'hummerh1', 'stratos', 'giulia', 'c3', 'granturismo', 'octavia', 'fabia', 'formentor', 'chery', 'geely', 'hongqi', 'nio', 'smart', 'zeekr', 'vinfast', 'nano', 'punch', 'thar', 'atom', 'ptcruiser', 'lykan', 'studebaker', 'carry', 'hudson', 'packard', 'dmax', 'xbow', 'gv60', 'g90', 'nvision', 'challenger70', 's13', 'beat', 'uaz', 'maluch', 'multipla', 'multipla600', 'grandeur86', 'grandeur92', 'sonatalf', 'elantra90', 'avante95', 'verna99', 'accentrb', 'scoupe', 'marcia', 'dynasty', 'santafe00', 'santafecm', 'tucsonix', 'terracan', 'trajet', 'santamo', 'lavita', 'veracruz', 'palisade', 'venue', 'santacruz', 'atos', 'i30fd', 'i10', 'i20', 'ioniqhev', 'starex', 'porter96', 'porter2', 'libero', 'genesiscoupe', 'pony', 'capital', 'credos', 'enterprise', 'sephia2', 'shuma', 'spectra', 'carens99', 'carens02', 'carens06', 'carens13', 'carnival2', 'carnivalvq', 'carnivalka4', 'rio', 'pride05', 'pride11', 'forte', 'k3yd', 'k3bd', 'k4', 'ev4', 'ev5', 'pv5', 'lotze', 'lotze2', 'k5tf', 'k9rj', 'km420', 'corvettec1', 'corvettec4', 'corvettec5', 'camaro78', 'camaro85', 'camaro10', 'camaro19', 'camarozl1', 'impala63', 'elcamino', 'chevelle68', 'chevelle70', 'malibu65', 'malibu82', 'chevy3100', 'blazerk5', 'montecarlo', 'chevette', 'opala', 'chevy28', 'mohave08', 'mohave20', 'sorento02', 'sorentor', 'sorentor2', 'sportage93', 'sportage04', 'sportager', 'sportage26', 'ray12', 'bongofr', 'bongo3', 'pregio', 'joice', 'stonic', 'sonet', 'syros', 'lumina92', 'astro', 'cavalier', 'cobalt', 'cruze', 'malibu98', 'malibu09', 'traverse', 'venture', 'onix', 'menlo', 'kona18', 'kona21', 'konasx2', 'cybertruck', 'r3', 'mt07', 'r6', 'r1', 's1000r', 'zx10r', 'v4', 'gsxr', 'cbr600', 'iron883', 'lambretta', 'nmax', 'vespa', 'exc450', 'nightrod', 'monster', 'zx6r', 'z1000', 'africa', 'cub', 'pcx', 'cbr1000'];

registerGame('seorabeol-gp', {
  title: '그랑프리',
  minPlayers: 1,
  maxPlayers: 8,
  reset(room) {
    if (!room.gp) room.gp = { course: 'grand', season: 'spring', time: 'sunset', wet: 0, level: 1, fill: 1 };
    room.gp.seed = 0;
    room.gp.results = null;
  },
  config(room, req) {
    for (const k of Object.keys(GP_OPTS)) if (req[k] !== undefined && GP_OPTS[k].indexOf(req[k]) >= 0) room.gp[k] = req[k];
  },
  start(room) {
    room.gp.seed = 1 + Math.floor(Math.random() * 1e9);
    room.status = 'playing';
    pushEvent(room, { type: 'start' });
  },
  act(room, seat, req) {
    if (req.action !== 'car') fail('경주는 실시간 연결로 해요.');
    const p = room.players[seat];
    if (GP_CARS.indexOf(req.car) >= 0) p.car = req.car;
    if (/^#[0-9a-f]{6}$/.test(req.color || '')) p.color = req.color;
    if ([0, 1, 2].indexOf(req.stripe) >= 0) p.stripe = req.stripe;
  },
  actor() {
    return -1;
  },
  botMove() {},
  playerView(room, p) {
    return { car: p.car || GP_CARS[0], color: p.color || '#b3121c', stripe: p.stripe || 0, left: !!p.left };
  },
  view(room) {
    return { gp: room.gp };
  },
});
