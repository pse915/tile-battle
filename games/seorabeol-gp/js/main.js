// 그랑프리: 세계 만들기, 경주 진행, 카메라, 화면
import * as THREE from 'three';
import { buildWorld, racingLine, rng } from './course.js';
import { COURSES, idsOf, loadMap } from './maps/index.js';
import { G, SEASONS, TIMES, makeNoise } from './gfx.js';
import { buildLand, LOD, CELL_LOD } from './land.js';
import { cullModels, modelDetail } from './city.js';
import { cullStreet } from './street.js';
import { moveTraffic } from './traffic.js';
import { buildSky, buildWater } from './skywater.js';
import { buildFoliage } from './foliage.js';
import { buildCoastal } from './coastal.js';
import { makeCar, loadCars, loadRivals, loadCar, carLoaded, CARS, MAKERS, PAINTS, N_PAINTS, N_NAMES } from './car.js';
const paintsOf = (C) => (C.n ? N_PAINTS : PAINTS); // N 차는 N 전용 도색만
import { loadPhotos, photoSky } from './photo.js';
import { newBody, place, stepCar, iceOf } from './physics.js';
import { Tracker, aiDrive, steerHelp, bump } from './driver.js';
import { buildFx, buildLine } from './fx.js';
import { Post } from './post.js';
import { RaceAudio } from './audio.js';
import { Input } from './input.js';
import { createStore, common } from '../../../shared/storage.js';
import { Room, RaceNet, receive, follow } from './online.js';

const tmpC = new THREE.Color();
const $ = (s) => document.querySelector(s), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const store = createStore('seorabeol:');
const S = { mode: 'race', course: 'grand', level: 1, car: 'model3', color: PAINTS[0], stripe: 0, season: 'spring', time: 'sunset', wet: 0, qual: 'auto', line: true, assist: true, auto: true, shake: true, fill: 1, ...store.load('opt', {}) };
const records = store.load('best', {}), found = new Set(store.load('found', []));
const audio = new RaceAudio();
audio.settings = { ...audio.settings, ...store.load('sound', {}) };
const view = (v) => (document.body.dataset.view = v);
const fmt = (t) => (t == null ? '--:--.--' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`);
const NAMES = ['김유신', '선덕', '처용', '장보고', '최치원', '설총', '원효', '관창', '문무'];

// ---------------------------------------------------------------- 그리기 준비
const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: false, powerPreference: 'high-performance', stencil: false });
{ // 불투명한 것은 가까운 것부터 그림: 가려질 곳을 미리 칠하지 않음(그래픽 칩 일 줄이기)
  const at = new THREE.Vector3(), key = new WeakMap(); let stamp = 0;
  const far = (it) => { const o = it.object; let k = key.get(o); if (!k) key.set(o, (k = { n: -1, d: 0 })); if (k.n !== stamp) { k.n = stamp; const s = o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere; k.d = s ? (o.isInstancedMesh && o.count < 1 ? 1e9 : Math.max(0, at.copy(s.center).applyMatrix4(o.matrixWorld).distanceTo(camera.position) - s.radius)) : it.z; } return k.d; };
  renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || far(a) - far(b) || a.material.id - b.material.id || a.id - b.id);
  renderer.sortTick = () => { stamp++; };
}
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; // 그림자는 frame()에서 필요할 때만 다시 그림
/** 그래픽 칩이 실제로 쓴 시간(ms)을 재는 도구. 지원하지 않으면 null */
const gpuT = (() => { const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!ext) return null; const live = []; let q = null; const T = { ms: 0, n: 0, sum: 0,
  begin() { if (q || live.length > 3) return; q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); },
  end() { if (!q) return; gl.endQuery(ext.TIME_ELAPSED_EXT); live.push(q); q = null; while (live.length && gl.getQueryParameter(live[0], gl.QUERY_RESULT_AVAILABLE)) { const a = live.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { T.sum += gl.getQueryParameter(a, gl.QUERY_RESULT) / 1e6; T.n++; } gl.deleteQuery(a); } } }; return T; })();
let cpuSum = 0, cpuN = 0, frameN = 0;
renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // 톤과 색 변환은 후처리에서
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.3, 12000), post = new Post(renderer);
scene.fog = new THREE.FogExp2(0xffffff, 0.0003);
const sun = new THREE.DirectionalLight(0xffffff, 4), head = new THREE.SpotLight(0xfff2dd, 0, 130, 0.4, 0.9, 0.55);
sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target, head, head.target);

let world, root, land, sky, water, trees, marks, fx, solidHash, quality = 1, ratio = 1;
// 화질 단계: 0 가볍게(패드·휴대폰), 1 보통(내장 그래픽), 2 최고, 3 울트라(외장 그래픽). mr: 실제 건물 모델을 보여 주는 거리(m)
const Q = [{ sh: 1024, px: 0.55e6, ms: 0, refl: false, k: 0.6, ext: 45, mr: 230, msh: false }, { sh: 1536, px: 0.95e6, ms: 0, refl: false, k: 0.85, ext: 60, mr: 380, msh: false }, { ao: 1, sh: 2048, px: 2.1e6, ms: 4, refl: true, k: 1, ext: 75, mr: 480, msh: true }, { ao: 1, sh: 4096, px: 3.7e6, ms: 4, refl: true, k: 1.25, ext: 95, mr: 700, msh: true }];
/** 그래픽 칩 이름으로 처음 화질과 올라갈 수 있는 최고 단계를 정함 */
const GPU = (() => {
  let s = ''; try { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); s = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch {}
  const ua = navigator.userAgent, pad = /iPad|iPhone|Android/i.test(ua) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  if (pad || /Mali|Adreno|PowerVR|Apple GPU|Xclipse|Immortalis/i.test(s)) return { s, start: /Apple M\d|Adreno \(TM\) (7[3-9]|8)\d\d/i.test(s) ? 1 : 0, max: 1 };
  if (/SwiftShader|llvmpipe|Basic Render/i.test(s)) return { s, start: 0, max: 0 };
  if (/NVIDIA|GeForce|Quadro|RTX|GTX|Radeon RX|Radeon Pro|Arc\(TM\) A|Arc A\d|Apple M\d (Pro|Max|Ultra)/i.test(s)) return { s, start: /RTX|RX [67]\d\d\d|RX 9|Max|Ultra/i.test(s) ? 3 : 2, max: 3 };
  return { s, start: 1, max: 2 }; // 인텔·AMD 내장 그래픽, 기본 M칩
})();
if (GPU.max === 1) { Q[0].px = 1e6; Q[1].px = 1.6e6; } // 휴대폰: 화면이 촘촘하니 더 선명하게. 느리면 adapt()가 알아서 낮춤
quality = GPU.start;

/** 화면 크기와 상관없이 그리는 점의 수를 비슷하게 맞춤 */
const best = () => Math.min(devicePixelRatio || 1, 2.5, Math.sqrt(Q[quality].px / (innerWidth * innerHeight)));
let env = 1, dim = 0; // 둘레 밝기, 굴 속에 들어간 정도
let slack = 1; // 느리면 줄이는 비율
function setQuality(q) {
  quality = q; const o = Q[q], c = sun.shadow.camera;
  sun.shadow.mapSize.set(o.sh, o.sh); sun.shadow.map?.dispose(); sun.shadow.map = null;
  c.left = c.bottom = -o.ext; c.right = c.top = o.ext; c.near = 1; c.far = 420; c.updateProjectionMatrix();
  trees.setQuality(q); LOD.R = o.mr; LOD.shadow = o.msh; for (const cl of CELL_LOD) for (const ob of cl.near) ob.castShadow = o.msh; modelDetail(q >= 1); slack = 1; resize();
}
function resize() {
  const w = innerWidth, h = innerHeight, k = (ratio = best() * slack);
  renderer.setPixelRatio(1); renderer.setSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)), false);
  post.setSize(renderer.domElement.width, renderer.domElement.height, Q[quality].ms, Q[quality].ao);
  camera.aspect = w / h; camera.updateProjectionMatrix(); if (fx) fx.u.uH.value = renderer.domElement.height * 0.8;
}
function setSky() {
  const t = TIMES[S.time], s = SEASONS[S.season], set = (u, c) => G[u].value.set(c);
  G.uSun.value.set(...t.sun).normalize(); set('uSunCol', t.sunCol); set('uZen', t.zen); set('uHor', t.hor); set('uGlow', t.glow); G.uGlow.value.multiplyScalar(t.glowK);
  photoSky(S.time, S.wet);
  G.uSkyK.value.set(...(t.sky || [1, 1])); G.uFogDen.value = t.fog; G.uCloud.value = t.cloud + S.wet * 0.2; G.uNight.value = t.night; G.uWet.value = S.wet;
  set('uGrassA', s.grassA); set('uGrassB', s.grassB); set('uFieldA', s.field); set('uFloor', s.floor);
  sun.color.set(t.sunCol); sun.intensity = t.sunI; env = t.env; post.u.exp.value = t.exp;
  head.visible = t.night > 0.2; head.intensity = t.night > 0.5 ? 26 : 5;
  fx.u.uL.value.set(t.hor).lerp(tmpC.set(t.sunCol), 0.45).multiplyScalar(t.night > 0.5 ? 0.35 : 1);
  sky.refresh(); trees.setSeason(s); trees.petals.m.material.uniforms.uL.value = t.night > 0.5 ? 0.25 : 1;
}

const courseOf = (id) => COURSES.find((c) => c.id === id) || COURSES[0];
const step = (a, b, text) => (p) => { $('#load-bar').style.width = `${(a + (b - a) * p) * 100}%`; if (text) $('#load-text').textContent = text; }, tick = () => new Promise((r) => setTimeout(r));
async function load() {
  S.course = courseOf(S.course).id; makeNoise(); await document.fonts?.load('40px "Jua"', '그랑프리').catch(() => {});
  const carsReady = loadCars(undefined, spec(S.car).file), photos = loadPhotos(renderer, matchMedia('(pointer: coarse)').matches);
  sky = buildSky(scene, renderer); fx = buildFx(scene);
  await openMap(courseOf(S.course)); const rivals = loadRivals(spec(S.car).file);
  step(0.94, 0.94, '자동차를 충전하는 중…')(0); await carsReady; await photos; setSky(); await tick(); setupRace(true);
  await renderer.compileAsync(scene, camera); await warmUp(); step(1, 1)(0);
  view('menu'); last = performance.now(); renderer.setAnimationLoop(frame); rivals.then(sharpen);
}
/** 선명한 항공사진을 뒤에서 받아 바꿈. 달리는 중에는 멈칫하지 않게 미룸. 데이터 아끼기를 켠 기기는 받지 않음 */
const sharpen = () => { if (!navigator.connection?.saveData) land?.sharpen(async () => { while (document.body.dataset.view === 'race' && race.state === 'go') await new Promise((r) => setTimeout(r, 500)); }, (t) => renderer.initTexture(t)).catch(() => {}); };
/** 지도 한 장을 통째로 만들어 올림. 먼저 있던 지도는 지움 */
async function openMap(c) {
  const map = await loadMap(c.map);
  closeMap(); scene.add((root = new THREE.Group()));
  const w = await buildWorld(map, idsOf(c.map), step(0.02, 0.3, `${c.region} 지형을 다지는 중…`)); world = w;
  world.lines = world.paths.map((p) => racingLine(p)); G.uRock.value = map.inland ? 0.12 : 0.28; if (map.inland) G.uPave.value.set(0.42, 0.37, 0.3); else G.uPave.value.set(0.3, 0.29, 0.275);
  land = await buildLand(root, world, step(0.3, 0.55, '길을 닦는 중…')); await tick();
  water = buildWater(root, world);
  step(0.55, 0.55, map.inland ? '건물을 세우고 첨성대와 월정교를 빚는 중…' : '건물과 다리를 세우고 배를 띄우는 중…')(0); await tick();
  marks = await buildCoastal(root, world, step(0.55, 0.75)); await tick();
  step(0.75, 0.75, '나무를 심는 중…')(0); await tick();
  trees = await buildFoliage(root, renderer, world, step(0.75, 0.92)); await tick();
  solidHash = new Map();
  for (const s of marks.solids) { const R = Math.ceil((s.r + 4) / 16); for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const k = (Math.floor(s.x / 16) + i) * 4096 + Math.floor(s.z / 16) + j; (solidHash.get(k) || solidHash.set(k, []).get(k)).push(s); } }
  setQuality(S.qual === 'auto' ? quality : +S.qual); setSky();
}
/** 달리다가 처음 보이는 건물 때문에 멈칫하지 않게, 그림과 모양을 출발 전에 그래픽 칩에 올려 둠 */
async function warmUp() {
  const tex = new Set(), take = (m) => { if (m) for (const v of [...Object.values(m), ...Object.values(m.userData?.u || {}).map((u) => u?.value)]) if (v?.isTexture && !v.isRenderTargetTexture && v.image) tex.add(v); };
  root.traverse((o) => [o.material].flat().forEach(take));
  let t = performance.now(); for (const x of tex) { renderer.initTexture(x); if (performance.now() - t > 30) { await tick(); t = performance.now(); } }
  await tick();
  // 가까이 가야 켜지는 건물까지 한 점짜리 화면에 한 번 그려 모양 자료를 올림. 올리기만 하면 되니 그리는 수는 0으로 함
  const was = [], cut = new Map(), near = new Set(CELL_LOD.flatMap((c) => c.near)), rt = new THREE.WebGLRenderTarget(1, 1);
  try {
    renderer.setRenderTarget(rt); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); // 그림자 그림이 없으면 그리기가 거절되므로 먼저 만듦
    root.traverse((o) => { if (!o.isMesh) return; was.push([o, o.visible, o.frustumCulled]); o.frustumCulled = false; if (near.has(o)) o.visible = true; const r = o.geometry.drawRange; if (!cut.has(r)) { cut.set(r, r.count); r.count = 0; } });
    renderer.render(scene, camera);
  } finally { renderer.setRenderTarget(null); for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f; } for (const [r, n] of cut) r.count = n; rt.dispose(); }
}
function closeMap() {
  if (!root) return;
  clearCars(); guide?.dispose(); guide = null; scene.remove(root); trees.dispose(); water.dispose(); land.dispose();
  const bin = new Set(), take = (m) => { if (!m) return; bin.add(m); for (const v of [...Object.values(m), ...Object.values(m.userData?.u || {}).map((u) => u?.value)]) if (v?.isTexture && v !== G.uNoise.value && v !== G.uPh.value && v !== G.uSkyT.value) bin.add(v); };
  root.traverse((o) => { if (o.geometry) bin.add(o.geometry); [o.material].flat().forEach(take); take(o.customDepthMaterial); if (o.isInstancedMesh) bin.add(o); });
  for (const o of bin) o.dispose(); root = world = null;
}
/** 고른 코스의 지도가 아니면 바꿔 끼움. 여러 번 불러도 차례대로 하나씩 */
let mapJob = Promise.resolve(), opening = false;
const ensureMap = () => (mapJob = mapJob.then(async () => {
  const c = courseOf(S.course); if (world?.map.id === c.map) return true;
  const old = world?.map.id; opening = true; renderer.setAnimationLoop(null); audio.engine(false); step(0, 0, `${c.region} 지도를 펼치는 중…`)(0); view('loading'); await tick();
  try { await openMap(c); } catch (e) { console.error(e); opening = false; if (!root || !world) { $('#load-text').textContent = '지도를 불러오지 못했어요. 새로고침해 주세요.'; throw e; } S.course = idsOf(old)[0]; say('지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'); }
  setupRace(true); await renderer.compileAsync(scene, camera); await warmUp(); step(1, 1)(0); opening = false;
  view('menu'); last = performance.now(); renderer.setAnimationLoop(frame); sharpen(); refreshMenu(); return true;
}));
/** 코스를 바꿨을 때 */
async function pick() { if (!opening && world.map.id === courseOf(S.course).map) setupRace(true); else await ensureMap(); }
const TR = { x: 0, z: 0, r: 0.4 };
function hits(x, z, r, out) {
  const H = trees.HC, a = Math.floor(x / H), b = Math.floor(z / H);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of trees.hash.get((a + i) * 4096 + b + j) || []) if (Math.abs(t.x - x) < r && Math.abs(t.z - z) < r) out.push({ x: t.x, z: t.z, r: TR.r });
  for (const s of solidHash.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16)) || []) if (Math.hypot(s.x - x, s.z - z) < r + s.r) out.push(s);
}

// ---------------------------------------------------------------- 경주
let cars = [], me, course, path, line, guide, ghost = null, race = null, camMode = clamp(S.cam | 0, 0, 2);
function setCam(k) { S.cam = camMode = k % 3; document.body.dataset.cam = camMode; cam.init = true; store.save('opt', S); }
const spec = (id) => CARS.find((c) => c.id === id) || CARS[0];
function addCar(C, color, stripe, rich, slot, lat) {
  const m = makeCar(C, color, { stripe, rich }), b = newBody(C); scene.add(m.root); place(b, path, path.at(path.s0 + slot), lat, world);
  const c = { m, b, tr: new Tracker(path, slot), line, inp: { steer: 0, throttle: 0, brake: 0, hand: false }, slot: cars.length, bias: 0, wob: 0, stuck: 0, hold: true, lap: 0, done: 0, v: { x: b.x, y: b.y, z: b.z, h: b.h }, p: {} };
  cars.push(c); return c;
}
function clearCars() { $('#names').textContent = ''; for (const c of cars) drop(c.m); if (ghost) drop(ghost.m); cars = []; ghost = null; }
const drop = (m) => { scene.remove(m.root); m.dispose(); };

/** grid: 온라인 경주의 출발 명단(서버가 정한 차례) */
function setupRace(preview, grid) {
  clearCars();
  const k = COURSES.findIndex((c) => c.id === S.course);
  const q = idsOf(world.map.id).indexOf(S.course); course = COURSES[k]; path = world.paths[q]; line = world.lines[q];
  guide?.dispose(); guide = buildLine(scene, path, line); guide.m.visible = false;
  const n = grid ? grid.roster.length : S.mode === 'race' && !preview ? 8 : 1, my = grid ? grid.me : n > 1 ? 5 : 0;
  for (let i = 0; i < n; i++) {
    const slot = -4 - i * 4, lat = i % 2 ? 3 : -3;
    if (grid) {
      const q = grid.roster[i], c = addCar(spec(q.car), q.color, q.stripe, i === my, slot, lat);
      c.name = q.name; c.human = !q.bot; c.done = q.ms / 1000; c.seed = i * 1.3; c.base = q.bot ? [0.8, 0.9, 0.985][grid.opts.level] + (0.028 * (3.5 - i)) / 3.5 : 0.85;
      if (i === my) me = c;
      else if (c.human) { c.tag = document.createElement('div'); c.tag.textContent = c.name; $('#names').append(c.tag); }
    } else if (i === my) me = addCar(spec(S.car), S.color, S.stripe, true, preview ? -9 : slot, preview ? 0 : lat);
    else {
      const r = rng(i * 91 + 7), AI = CARS.filter((c) => carLoaded(c.file)), ai = AI[(i + Math.max(0, AI.indexOf(spec(S.car)))) % AI.length], others = paintsOf(ai).filter((p) => p !== S.color), c = addCar(ai, others[i % others.length], r() < 0.4 ? 1 : 0, false, slot, lat);
      c.name = NAMES[(i * 5 + k) % 9]; c.base = [0.8, 0.9, 0.985][S.level] + (0.028 * (3.5 - i)) / 3.5; c.seed = r() * 9;
    }
  }
  if (!grid) me.name = '나';
  race = { t: 0, net: grid ? net : null, state: grid ? 'wait' : preview ? 'preview' : S.mode === 'free' ? 'go' : 'count', cd: 3.65, lapT: 0, hist: [], acc: 0, dirty: false, rec: [], place: '', drift: 0, score: 0, combo: 0, laps: S.mode === 'free' ? Infinity : course.laps, order: cars.slice(), rank: 1 };
  if (S.mode === 'free') me.hold = false;
  fx.clear(); cam.init = true; input.reset(); hist = 0; $('#big').textContent = ''; $('#note').textContent = ''; $('#skill').textContent = ''; $('#place').classList.remove('on');
  const key = recKey(), g = records[key]?.ghost;
  if (S.mode === 'time' && !preview && g) { const m = makeCar(spec(records[key].car), '#9fd8ff'); m.shell.traverse((o) => { if (o.material) { o.material.transparent = true; o.material.opacity = 0.32; o.material.depthWrite = false; } o.castShadow = false; }); m.root.traverse((o) => (o.castShadow = false)); m.shadow.visible = false; scene.add(m.root); ghost = { m, d: g }; }
  buildMap();
}
const recKey = () => `${S.course}`;

function start() { if (S.mode === 'online') return netGo(); audio.unlock(); audio.click(); setupRace(false); $('.rw').textContent = '되감기'; view('race'); audio.engine(true); audio.startBgm(); lastHud = ''; }
function finish() {
  race.state = 'done'; me.done = race.t; audio.finish(); me.auto = true; race.net?.fin(me.slot, race.t * 1000);
  setTimeout(showResult, 2600);
}
function showResult() {
  if (race.state !== 'done') return;
  if (race.net) return netResult();
  const key = recKey(), best = records[key], li = $('#r-list'); li.textContent = '';
  if (S.mode === 'time') {
    const ok = !race.dirty && (!best || race.t < best.t);
    $('#r-title').textContent = ok ? '새 기록!' : '완주!';
    $('#r-sub').textContent = `${course.name} ${fmt(race.t)}${best && !ok ? `, 최고 기록 ${fmt(best.t)}` : ''}${race.dirty ? '. 되감기를 써서 기록에는 올리지 않았어요.' : ''}`;
    if (ok) { records[key] = { t: race.t, car: S.car, ghost: race.rec }; store.save('best', records); }
  } else {
    // 아직 달리는 상대는 남은 거리로 도착 시각을 어림함
    const L = cars.map((c) => ({ c, t: c.done || race.t + ((path.lapN * race.laps - c.tr.total) * path.ds) / 42 })).sort((a, b) => a.t - b.t), r = L.findIndex((q) => q.c === me) + 1;
    $('#r-title').textContent = r === 1 ? '우승!' : `${r}위로 완주`; $('#r-sub').textContent = `${course.name}, ${SEASONS[S.season].name}. 드리프트 점수 ${Math.round(race.score).toLocaleString()}`;
    L.forEach((q, i) => { const e = document.createElement('li'); if (q.c === me) e.className = 'me'; for (const t of [i + 1, `${q.c.name} (${q.c.b.C.name})`, fmt(q.t)]) { const s = document.createElement('span'); s.textContent = t; e.append(s); } li.append(e); });
  }
  $('#again').textContent = '다시 달리기'; $('#again').hidden = false; $('#back').textContent = '준비 화면으로'; audio.engine(false); view('result');
}
function toMenu() { audio.engine(false); audio.stopBgm(); setupRace(true); refreshMenu(); view('menu'); }

// 되감기용 기록
let hist = 0;
const snap = () => cars.map((c) => ({ b: { ...c.b }, i: c.tr.i, total: c.tr.total, lap: c.lap, done: c.done, stuck: 0 }));
function rewind() {
  const h = race.hist.pop(); if (!h) return false;
  cars.forEach((c, i) => { const q = h.c[i]; Object.assign(c.b, q.b); c.tr.i = q.i; c.tr.total = q.total; c.lap = q.lap; c.done = q.done; c.stuck = 0; c.bias = 0; });
  race.t = h.t; race.lapT = h.l; race.dirty = true; race.rec.length = Math.min(race.rec.length, Math.floor(h.t * 10) * 4);
  return true;
}

const DT = 1 / 120;
function simulate(dt) {
  const r = race;
  const on = r.net; if (on) netClock();
  if (r.state === 'count') {
    const a = Math.ceil(r.cd - 0.6); r.cd = on ? (on.goAt - on.now()) / 1000 + 0.6 : r.cd - dt; const b = Math.ceil(r.cd - 0.6);
    if (a !== b && b < 4) { big(b > 0 ? String(b) : '출발!'); audio.count(b <= 0); if (b <= 0) { r.state = 'go'; cars.forEach((c) => (c.hold = false)); } }
  }
  input.auto = S.auto; const inp = input.read(dt, me.inp, me.b.vx);
  if (!me.auto) steerHelp(inp, me.b, me.tr, S.assist ? 2 : 1);
  if (r.state === 'count' || r.state === 'wait') inp.brake = 0;
  if (on && inp.rewind) { inp.rewind = false; if (r.state === 'go' && r.t > (r.backT || 0)) { r.backT = r.t + 4; place(me.b, path, me.tr.i, 0, world); cam.init = true; fx.clear(); note('길로 옮겼어요', 2); } }
  if (inp.rewind && r.state === 'go' && r.hist.length) {
    if (!r.rw) audio.rewind();
    r.rw = true; r.rwT = (r.rwT || 0) + dt; while (r.rwT > 0.035) { r.rwT -= 0.035; if (!rewind()) break; }
    cars.forEach((c) => Object.assign(c.p, { x: c.b.x, y: c.b.y, z: c.b.z, h: c.b.h })); r.acc = 0; fx.clear(); return 1;
  }
  r.rw = false; r.acc = Math.min(r.acc + dt, DT * 12);
  while (r.acc >= DT) {
    r.acc -= DT;
    if (r.state === 'go' || r.state === 'done') {
      if (!on) r.t += r.state === 'go' ? DT : 0; hist += DT;
      if (hist >= 0.1 && !on) { hist = 0; if (r.state === 'go') { r.hist.push({ c: snap(), t: r.t, l: r.lapT }); if (r.hist.length > 150) r.hist.shift(); } if (S.mode === 'time' && r.state === 'go') r.rec.push(+me.b.x.toFixed(2), +me.b.y.toFixed(2), +me.b.z.toFixed(2), +me.b.h.toFixed(3)); }
    }
    for (const c of cars) {
      const b = c.b; Object.assign(c.p, { x: b.x, y: b.y, z: b.z, h: b.h });
      if (c.hold) continue;
      if (on && !on.mine(c.slot)) { follow(c, DT, world); continue; }
      if (c !== me || c.auto) {
        const gap = c === me ? 0 : ((on ? on.pace : me.tr.total) - c.tr.total) * path.ds; c.skill = c === me ? 0.6 : c.base * (1 + clamp(gap / 260, -1, 1) * 0.05); c.wob = Math.sin(r.t * 0.35 + (c.seed || 0)) * 0.5;
        if (aiDrive(c, cars, DT)) { c.stuck = 0; place(b, path, c.tr.i, clamp(c.bias, -3, 3), world); }
      }
      b.scrape = 0; stepCar(b, c.inp, DT, world, hits, S.wet, c === me && S.assist && !me.auto ? 2 : 1); c.tr.update(b);
      if (c === me) { feel(b); rescue(DT); }
      if (c.tr.total >= path.lapN * (c.lap + 1)) {
        c.lap++;
        if (c === me && r.state === 'go') { if (c.lap >= r.laps) finish(); else { audio.lap(); big(S.mode === 'free' ? '' : c.lap === r.laps - 1 ? '마지막 바퀴' : `${c.lap + 1}바퀴째`, true); } }
        if (c !== me && c.lap >= r.laps && !c.done) { c.done = r.t; on?.fin(c.slot, r.t * 1000); }
      }
    }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) { const h = on ? netBump(cars[i], cars[j]) : bump(cars[i].b, cars[j].b); if (h > 1 && (cars[i] === me || cars[j] === me)) impact(h); }
    if (me.b.inWater) { splash(); }
  }
  on?.push(dt, cars);
  return r.acc / DT;
}
/** 길에서 멀리 벗어났거나 어딘가에 끼이면 길로 옮겨 줌 */
let lostT = 0;
function rescue(dt) {
  if (race.state !== 'go' || me.auto) return;
  const b = me.b, pinned = Math.abs(b.vx) < 1 && (me.inp.throttle > 0.5 || me.inp.brake > 0.5), away = S.mode !== 'free' && me.tr.off > 45;
  lostT = pinned || away ? lostT + dt : 0;
  if (lostT > 3) { lostT = 0; const n = world.near(b.x, b.z); if (S.mode === 'free' && n.road) place(b, n.road.path, n.i, 0, world); else place(b, path, me.tr.i, 0, world); cam.init = true; fx.clear(); note('길로 옮겼어요', 2); }
}
let trauma = 0, lastHit = 0;
function impact(f) { if (now - lastHit < 0.12) return; lastHit = now; trauma = Math.min(1, trauma + f * 0.06); audio.thud(f); race.combo = 0; race.drift = 0; }
function feel(b) { if (b.hit > 1.2) impact(b.hit); if (b.land > 2) { impact(b.land * 0.7); } b.land = 0; }
function splash() { audio.noiseHit({ dur: 0.7, gain: 0.5, filter: 'lowpass', freq: 1400, sweepTo: 200 }); place(me.b, path, me.tr.i - 6, 0, world); me.tr.update(me.b); cam.init = true; note('물에 빠져서 길로 옮겼어요', 2); }

// ---------------------------------------------------------------- 카메라
function nextCam() { setCam(camMode + 1); note(['리얼리티 뷰', '바로 뒤에서 보기', '앞에서 보기'][camMode], 1.5); }
const cam = { init: true, p: new THREE.Vector3(), h: 0, look: new THREE.Vector3(), orbit: 0.6, fov: 62 }, tmp = new THREE.Vector3(), CAMS = [[9.4, 4.7, 0.9], [5.7, 1.75, 1.0], [-0.35, 0.98, 1]]; // 리얼리티 뷰(위에서 내려다봄), 바로 뒤, 앞유리
function updateCamera(dt) {
  const v = me.v, b = me.b, portrait = camera.aspect < 1;
  if (race.state === 'preview') {
    cam.orbit += dt * 0.12; const a = v.h + (portrait ? 0.36 + Math.sin(cam.orbit) * 0.17 : 0.55 + Math.sin(cam.orbit) * 0.55), d = portrait ? 12.5 : 6.6 * clamp(1.75 / camera.aspect, 1, 1.5);
    camera.position.set(v.x + Math.sin(a) * d, v.y + 1.35 + Math.sin(cam.orbit * 0.7) * 0.4, v.z + Math.cos(a) * d); camera.lookAt(v.x, v.y + 0.7, v.z); camera.fov = 42; camera.up.set(0, 1, 0);
    // 준비 창에 가리지 않게 차를 빈 쪽으로 밀어 둠
    const w = innerWidth, h = innerHeight, r = $('.panel').getBoundingClientRect(); portrait ? camera.setViewOffset(w, h, 0, r.height / 2, w, h) : camera.setViewOffset(w, h, -r.width / 2, 0, w, h);
    cam.init = true; return;
  }
  if (camera.view) camera.clearViewOffset();
  if (cam.fix) { const f = cam.fix; camera.position.set(f[0], f[1], f[2]); camera.lookAt(f[3], f[4], f[5]); camera.fov = f[6] || 55; return; }
  const sp = Math.abs(b.vx), [d0, h0, l0] = CAMS[camMode], sn = Math.sin(v.h), cs = Math.cos(v.h);
  let dir = v.h; if (sp > 5 && camMode < 2) dir = v.h - clamp(Math.atan2(b.vy, sp), -0.5, 0.5) * 0.55;
  if (cam.init) { cam.h = dir; cam.y = v.y; }
  let dh = dir - cam.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); cam.h += dh * Math.min(1, dt * (camMode === 2 ? 60 : 5.2)); cam.y = cam.init ? v.y : lerp(cam.y, v.y, Math.min(1, dt * 14)); cam.init = false;
  const tall = Math.max(0, b.C.H - 1.44), long = Math.max(0, b.C.L - 4.7); // 크고 긴 차는 더 높이, 더 멀리서 봐야 앞길이 보임
  if (camMode === 2) { const bk = b.C.bike, f = bk ? 0.05 : b.C.L / 2 + 0.12, e = bk ? 1.32 : 0.78; camera.position.set(v.x + sn * f, v.y + e + Math.sin(b.gp) * f, v.z + cs * f); camera.lookAt(v.x + sn * 20, v.y + e - 0.1 + Math.sin(b.gp) * 20, v.z + cs * 20); if (bk) { camera.rotateZ(-(b.lean || 0) * 0.55); camera.position.x -= cs * Math.sin(b.lean || 0) * 0.9; camera.position.z += sn * Math.sin(b.lean || 0) * 0.9; } } // 바이크: 타는 사람 눈높이, 기울면 화면도 기욺
  else {
    const pull = (d0 + long * 1.2) * (portrait ? 1.18 : 1) * (b.C.bike ? 0.72 : 1) + clamp(b.ax * 0.035, -0.5, 0.45) + sp * 0.006, hx = Math.sin(cam.h), hz = Math.cos(cam.h);
    camera.position.set(v.x - hx * pull, cam.y + h0 - (camMode ? 0 : 1.5 * dim) + tall * (camMode ? 3.1 : 1.6) - Math.sin(b.gp) * pull * 0.75, v.z - hz * pull);
    const gy = world.ground(camera.position.x, camera.position.z) + 0.55; if (camera.position.y < gy) camera.position.y = gy;
    tmp.set(v.x + hx * 5, cam.y + l0 + tall * (camMode ? 1.5 : 0.6) + Math.sin(b.gp) * 5, v.z + hz * 5); camera.lookAt(tmp);
  }
  trauma = Math.max(0, trauma - dt * 1.5);
  if (S.shake) { const s = (camMode ? 1 : 0.45) * trauma * trauma * 0.35 + (sp / 90) ** 3 * 0.012 + (b.road || b.air ? 0 : sp * 0.0009), t = now * 31; camera.position.x += Math.sin(t * 1.7) * s; camera.position.y += Math.sin(t * 2.3) * s; camera.rotateZ(Math.sin(t * 1.1) * s * 0.08 - b.roll * 0.12); }
  cam.fov = lerp(cam.fov, (camMode ? (portrait ? 76 : 60) + sp * 0.24 : (portrait ? 72 : 54) + sp * 0.14), Math.min(1, dt * 4)); camera.fov = cam.fov;
}

// ---------------------------------------------------------------- 매 프레임
let last = 0, now = 0, lastHud = '', noteT = 0, slow = { n: 0, t: 0, good: 0 };
const proj = new THREE.Vector3(), look = new THREE.Vector3();
function frame(ms) {
  const t0 = performance.now();
  const raw = (ms - last) / 1000; last = ms; const dt = clamp(raw, 0.001, 0.1), v = document.body.dataset.view, live = v === 'race' || (v === 'result' && race.state === 'done') || (v === 'pause' && !!race.net);
  adapt(raw); // 크기를 바꾸면 화면이 지워지므로 그리기 전에 함
  if (v !== 'pause' || live) now += dt;
  G.uTime.value = now; post.u.time.value = now % 10;
  const al = live ? simulate(dt) : 1;
  for (const c of cars) {
    const { b, p, v: w, m } = c, k = live && p.x != null && !c.hold ? al : 1, q = k < 1 ? p : b;
    let dh = b.h - q.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    w.x = lerp(q.x, b.x, k); w.y = lerp(q.y, b.y, k); w.z = lerp(q.z, b.z, k); w.h = q.h + dh * k;
    m.root.position.set(w.x, w.y, w.z); m.root.rotation.set(-b.gp, w.h, b.gr, 'YXZ'); m.shell.rotation.set(-b.pitch * (m.C.bike ? 0.5 : 0.9), 0, m.C.bike ? (b.lean || 0) : b.roll * 0.9); m.shell.position.y = -(m.C.low || 0) + Math.sin(now * 37 + b.x) * Math.min(0.004, Math.abs(b.vx) * 0.0001);
    m.pose(b.steer, live ? b.vx * dt : 0, c.inp.brake > 0.05 ? 1 : 0, b.kind === 2 ? Math.max(0.6, G.uNight.value) : G.uNight.value); m.shadow.visible = !b.air;
  }
  if (live) effects(dt);
  dim = lerp(dim, me.b.kind === 2 ? 1 : 0, Math.min(1, dt * 4)); scene.environmentIntensity = env * (1 - 0.45 * dim); trees.petals.m.visible = dim < 0.3; // 굴 속은 어둡게
  trees.petals.m.material.uniforms.uT.value = now;
  if (ghost) ghostPose();
  updateCamera(dt); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  // 해 그림자는 차 앞쪽을 따라다님 (그림자 점 크기에 맞춰 움직여 떨림을 막음)
  const E = Q[quality].ext, sd = G.uSun.value, f = tmp.set(me.v.x, me.v.y, me.v.z); if (race.state !== 'preview') { f.x += Math.sin(me.v.h) * E * 0.55; f.z += Math.cos(me.v.h) * E * 0.55; }
  const tx = (E * 2) / Q[quality].sh * 4; f.x = Math.round(f.x / tx) * tx; f.z = Math.round(f.z / tx) * tx; f.y = Math.round(f.y);
  sun.target.position.copy(f); sun.position.copy(f).addScaledVector(sd, 200);
  const hs = Math.sin(me.v.h), hc = Math.cos(me.v.h); head.position.set(me.v.x + hs * 2.4, me.v.y + 1.1, me.v.z + hc * 2.4); head.target.position.set(me.v.x + hs * 30, me.v.y - 1.4 + Math.sin(me.b.gp) * 30, me.v.z + hc * 30);
  land.update(camera.position, Q[quality].k); camera.getWorldDirection(look); trees.update(camera.position, look.x, look.z); marks.update(now); fx.update(live ? dt : 0);
  guide.m.visible = live && S.line && race.state !== 'done'; guide.set(me.tr.i * path.ds, me.b.vx, camMode === 0);
  const far = 3400 * Q[quality].k; for (const m of trees.far) m.visible = m.boundingSphere.center.distanceTo(camera.position) < far + m.boundingSphere.radius;
  proj.copy(camera.position).addScaledVector(sd, 1000).project(camera); const sv = proj.z < 1 ? clamp(1.35 - Math.max(Math.abs(proj.x), Math.abs(proj.y)), 0, 1) : 0;
  post.u.sun.value.set(proj.x / 2 + 0.5, proj.y / 2 + 0.5, quality > 0 && G.uNight.value < 0.5 && dim < 0.2 ? sv : 0);
  post.u.blur.value = S.shake && live ? clamp((Math.abs(me.b.vx) - 18) / 70, 0, 1) * (camMode ? 0.115 : 0.03) : 0; post.u.vp.value.set(0.5, 0.52);
  moveTraffic(now, camera.position.x, camera.position.z); if (world.posts) world.posts.u.uPc.value.forEach((v, i) => { const c = cars[i]; c?.m.root.visible ? v.copy(c.m.root.position) : v.set(1e6, 0, 1e6); });
  cullModels(camera, LOD.R); cullStreet(camera, Math.min(260, LOD.R * 0.55)); renderer.shadowMap.needsUpdate = quality >= 2 || (++frameN & 1) === 0 || !sun.shadow.map; // 낮은 화질에선 그림자를 한 프레임 걸러 그림
  gpuT?.begin();
  if (Q[quality].refl && sun.shadow.map) water.reflect(renderer, scene, camera, [fx.pts, trees.grass.m].filter(Boolean)); else water.off();
  renderer.sortTick(); post.render(scene, camera, G.uNight.value > 0.5 ? 0.7 : 1.5);
  gpuT?.end(); cpuSum += performance.now() - t0; cpuN++;
  if (race.net) tags(live);
  if (live) { hud(dt); audio.drive(me.b, me.inp.throttle, me.inp.brake); }
}
/** 자동 화질: 느리면 해상도부터 낮추고, 그래도 느리면 한 단계 내림 */
function adapt(raw) {
  if (document.hidden || raw > 0.5 || raw <= 0) return;
  slow.n++; slow.t += raw; if (slow.t < 1.5) return;
  const fps = slow.n / slow.t; slow.n = slow.t = 0; window.__fps = fps;
  // 한 프레임에 실제로 든 시간(CPU와 그래픽 칩 중 긴 쪽). 창이 가려져 브라우저가 느리게 돌릴 때 화질을 잘못 내리지 않게 함
  const cpu = cpuN ? cpuSum / cpuN : 0, gpu = gpuT?.n ? gpuT.sum / gpuT.n : 0, work = Math.max(cpu, gpu); cpuSum = cpuN = 0; if (gpuT) gpuT.sum = gpuT.n = 0; window.__work = { cpu: +cpu.toFixed(1), gpu: +gpu.toFixed(1) };
  if (S.qual !== 'auto') return;
  const busy = gpuT ? work > 17 : true, idle = gpuT ? work < 9 : fps > 57;
  if (fps < 43 && busy) { slow.good = 0; if (slack > 0.72) (slack *= fps < 28 ? 0.78 : 0.88), resize(); else if (quality > 0) (slow.down = 1), setQuality(quality - 1); else if (slack > 0.55) (slack *= 0.9), resize(); }
  else if ((fps > 57 || idle) && work < 13 && ++slow.good > 4) { slow.good = 0; if (slack < 0.97) (slack = Math.min(1, slack * 1.08)), resize(); else if (!slow.down && quality < GPU.max) setQuality(quality + 1); } // 여유가 있으면 한 단계 올림(내렸던 적이 있으면 안 올림)
}
function effects(dt) {
  for (const c of cars) {
    const b = c.b, sp = Math.hypot(b.vx, b.vy); if ((b.x - camera.position.x) ** 2 + (b.z - camera.position.z) ** 2 > 6400) continue;
    const s = Math.sin(b.h), k = Math.cos(b.h), w = b.C.W * 0.43, z = -b.C.wb / 2;
    for (const i of [0, 1]) {
      const o = i ? w : -w, x = b.x + s * z + k * o, zz = b.z + k * z - s * o;
      if (c === me) fx.skid(i, x, b.y + 0.06, zz, k, -s, b.road && !b.air && b.slip > 0.15 && !race.rw ? Math.min(0.55, b.slip * (1 - S.wet * 0.7)) : 0);
      const want = b.air ? 0 : b.road ? (b.slip > 0.2 && sp > 7 ? (S.wet ? 14 : b.slip * 40) : S.wet && sp > 14 ? sp * 0.35 : 0) : sp > 4 ? Math.min(26, sp) : 0;
      if (Math.random() < want * dt) fx.emit(b.road ? (S.wet ? 'spray' : 'smoke') : 'dust', x, b.y + 0.15, zz, s * b.vx * 0.2, 0.5, k * b.vx * 0.2);
    }
    if (b.scrape && Math.random() < dt * 60) fx.emit('spark', b.x + s * 1.2, b.y + 0.5, b.z + k * 1.2, s * b.vx * 0.5, 1.5, k * b.vx * 0.5);
  }
}
function ghostPose() {
  const d = ghost.d, q = race.t * 10, i = Math.floor(q) * 4, f = q % 1, m = ghost.m; m.root.visible = race.state === 'go' && i + 7 < d.length; if (!m.root.visible) return;
  let h = d[i + 7] - d[i + 3]; h = Math.atan2(Math.sin(h), Math.cos(h)); m.root.position.set(lerp(d[i], d[i + 4], f), lerp(d[i + 1], d[i + 5], f), lerp(d[i + 2], d[i + 6], f)); m.root.rotation.y = d[i + 3] + h * f; m.pose(0, 0.5, 0, 1);
}

// ---------------------------------------------------------------- 달리는 화면
function big(t, small) { const e = $('#big'); e.textContent = t; e.style.fontSize = small ? 'clamp(2.6rem, 8vw, 4.6rem)' : ''; e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
function note(t, s = 0.4) { noteT = s; if ($('#note').textContent !== t) $('#note').textContent = t; }
let mapImg, mapT;
function buildMap() {
  const b = [Math.min(...path.x), Math.min(...path.z), Math.max(...path.x), Math.max(...path.z)], sc = 270 / Math.max(b[2] - b[0], b[3] - b[1]), ox = 150 - ((b[0] + b[2]) / 2) * sc, oz = 150 - ((b[1] + b[3]) / 2) * sc;
  mapT = { sc, ox, oz }; const p = new Path2D(); for (let i = 0; i < path.n; i += 4) p.lineTo(path.x[i] * sc + ox, path.z[i] * sc + oz); if (!path.open) p.closePath(); mapImg = p;
}
const mc = $('#map').getContext('2d'), tc = $('#meter').getContext('2d'); let hudT = 0;
function hud(dt) {
  const b = me.b, r = race, kmh = Math.round(Math.abs(b.vx) * 3.6);
  if ((noteT -= dt) < 0 && $('#note').textContent) $('#note').textContent = '';
  if (me.tr.wrong) note('거꾸로 가고 있어요!'); else if (r.rw) note('되감는 중'); else if (me.tr.off > 40 && S.mode !== 'free' && !r.net) note('코스를 벗어났어요. 되감기를 눌러 보세요', 0.5);
  // 드리프트 점수
  const ang = Math.abs(Math.atan2(b.vy, Math.abs(b.vx)));
  if (r.state === 'go' && b.road && kmh > 45 && ang > 0.14) { r.drift += ang * kmh * dt * 9; r.combo = 0.9; } else if (r.combo > 0 && (r.combo -= dt) <= 0) { if (r.drift > 60) r.score += r.drift; r.drift = 0; }
  const sk = r.drift > 60 ? `드리프트 +${Math.round(r.drift / 10) * 10}` : ''; if ($('#skill').textContent !== sk) $('#skill').textContent = sk;
  if ((hudT += dt) < 1 / 30) return; hudT = 0;
  // 순위
  r.order.sort((x, y) => (x.done && y.done ? x.done - y.done : x.done ? -1 : y.done ? 1 : y.tr.total - x.tr.total)); const rank = r.order.indexOf(me) + 1, lap = Math.min(me.lap + 1, r.laps);
  const h = cars.length > 1 ? `${rank}<small>/${cars.length}</small>` : S.mode === 'free' ? `<small>명소 ${world.places.filter((p) => found.has(p.id)).length}/${world.places.length}</small>` : '';
  const l = S.mode === 'free' ? '자유 주행' : r.laps > 1 ? `${lap}/${r.laps}바퀴` : `${clamp(Math.floor((me.tr.total / path.lapN) * 100), 0, 100)}% 달림`;
  if (h + l !== lastHud) { lastHud = h + l; $('#pos').innerHTML = h; $('#lap').textContent = l; }
  $('#time').textContent = S.mode === 'free' ? '' : fmt(r.t); const be = records[recKey()]; $('#best').textContent = S.mode === 'time' && be ? `최고 ${fmt(be.t)}` : '';
  // 명소 알림
  if (r.state === 'go') { let n = null; for (const p of world.places) if (Math.hypot(p.x - b.x, p.z - b.z) < Math.max(115, p.r + 45)) n = p; if (n && n.id !== r.place) { r.place = n.id; const e = $('#place'), full = S.mode === 'free'; e.children[0].textContent = n.name; e.children[1].textContent = n.era || ''; e.children[2].textContent = full ? n.info : ''; e.classList.add('on'); clearTimeout(r.pt); r.pt = setTimeout(() => e.classList.remove('on'), full ? 8000 : 3000); if (!found.has(n.id)) { found.add(n.id); store.save('found', [...found]); if (full) audio.bell(); } } }
  // 작은 지도
  const { sc, ox, oz } = mapT; mc.clearRect(0, 0, 300, 300); mc.lineJoin = 'round'; mc.strokeStyle = 'rgba(12,20,17,.75)'; mc.lineWidth = 15; mc.stroke(mapImg); mc.strokeStyle = '#f5efe0'; mc.lineWidth = 6; mc.stroke(mapImg);
  mc.fillStyle = '#57b598'; for (const p of world.places) { mc.beginPath(); mc.arc(p.x * sc + ox, p.z * sc + oz, 5, 0, 7); mc.fill(); }
  for (const c of [...cars].reverse()) { if (c === me) continue; mc.fillStyle = '#c4472f'; mc.beginPath(); mc.arc(c.b.x * sc + ox, c.b.z * sc + oz, 6.5, 0, 7); mc.fill(); }
  mc.save(); mc.translate(b.x * sc + ox, b.z * sc + oz); mc.rotate(Math.PI - b.h); mc.fillStyle = '#f2b632'; mc.strokeStyle = '#14201c'; mc.lineWidth = 3; mc.beginPath(); mc.moveTo(0, -14); mc.lineTo(10, 11); mc.lineTo(0, 5); mc.lineTo(-10, 11); mc.closePath(); mc.fill(); mc.stroke(); mc.restore();
  // 계기판
  if (camMode === 0) { // 리얼리티 뷰: 차 화면처럼 숫자와 기어만
    const c = tc, g = b.vx < -0.6 ? 'R' : 'D'; c.clearRect(0, 0, 440, 300); c.textAlign = 'center'; c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 14;
    c.font = '600 38px "IBM Plex Sans KR"'; [...'PRND'].forEach((k, i) => { c.fillStyle = k === g ? '#fff' : 'rgba(255,255,255,.45)'; c.fillText(k === 'D' && g === 'D' && b.C.ice && !iceOf(b.C).cvt ? 'D' + b.gear : k, 148 + i * 48 + (k === 'D' && b.C.ice ? 10 : 0), 40); });
    if (b.C.ice) { // 내연기관: 회전계(×1000 r/min)와 빨간 한계 구간
      const E = iceOf(b.C), n = Math.min(1, b.erpm / E.dial), rz = Math.floor((E.red - 300) / 500) * 500 / E.dial; c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(70, 64, 300, 10); c.fillStyle = 'rgba(230,60,50,.55)'; c.fillRect(70 + 300 * rz, 64, 300 * (1 - rz), 10);
      c.fillStyle = b.erpm > E.red * 0.92 ? '#ff6a4d' : '#fff'; c.fillRect(70, 64, 300 * n, 10); c.font = '400 22px "IBM Plex Sans KR"'; c.fillStyle = 'rgba(255,255,255,.75)'; c.textAlign = 'left'; c.fillText((b.erpm / 1000).toFixed(1) + ' ×1000rpm', 376, 76); c.textAlign = 'center'; c.shadowBlur = 14; }
    c.fillStyle = '#fff'; c.font = '600 168px "IBM Plex Sans KR"'; c.fillText(kmh, 220, 192); c.font = '400 36px "IBM Plex Sans KR"'; c.fillText('km/h', 220, 238);
    c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(120, 262, 200, 7); const p = me.inp.brake > 0.05 ? -me.inp.brake : me.inp.throttle || 0; c.fillStyle = p < 0 ? '#38c172' : '#fff'; c.fillRect(p < 0 ? 220 + p * 100 : 220, 262, Math.abs(p) * 100, 7);
    return;
  }
  const c = tc, cx = 250, cy = 170, R = 138, A = Math.PI * 0.8, Z = Math.PI * 2.02, q = A + (Z - A) * Math.min(1, b.C.ice ? b.erpm / iceOf(b.C).dial : b.rpm); c.clearRect(0, 0, 440, 300); c.lineCap = 'butt';
  c.strokeStyle = 'rgba(12,20,17,.6)'; c.lineWidth = 26; c.beginPath(); c.arc(cx, cy, R, A, Z); c.stroke(); c.strokeStyle = '#57b598'; c.lineWidth = 16; c.beginPath(); c.arc(cx, cy, R, A, q); c.stroke();
  c.fillStyle = '#f5efe0'; c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 10; c.textAlign = 'center'; c.font = '112px "Do Hyeon"'; c.fillText(kmh, cx, cy + 34); c.font = '34px "Do Hyeon"'; c.fillStyle = '#b9c6bd'; c.fillText('km/h', cx, cy + 76); c.font = '62px "Do Hyeon"'; c.fillStyle = '#f2b632'; c.fillText(b.vx < -0.6 ? 'R' : b.C.ice && !iceOf(b.C).cvt ? 'D' + b.gear : 'D', cx + 2, cy + 128 - 4); c.shadowBlur = 0;
  if (b.C.ice) { const E = iceOf(b.C), D = E.dial / 1000, st = D > 10 ? 2 : 1, a0 = A + (Z - A) * (Math.floor((E.red - 300) / 500) * 500 / E.dial); c.strokeStyle = 'rgba(230,60,50,.85)'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, R + 16, a0, Z); c.stroke(); c.fillStyle = '#b9c6bd'; c.font = '26px "Do Hyeon"'; c.fillText('×1000 rpm', cx, cy - 62); for (let k = 0; k <= D; k += st) { const t = A + (Z - A) * (k / D); c.fillStyle = k * 1000 >= E.red - 300 ? '#e8604c' : '#b9c6bd'; c.fillText(k, cx + Math.cos(t) * (R - 34), cy + Math.sin(t) * (R - 34) + 9); } }
}

// ---------------------------------------------------------------- 친구와 달리기 (대기방 + 실시간)
const RULE = ['course', 'season', 'time', 'wet', 'level', 'fill'];
let net = null, netOut = null, carT = 0, sayT = 0; // net: 실시간 연결, netOut: 경주 결과
const say = (t) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => e.classList.remove('on'), 3200); };
const room = new Room({
  state: onRoom, error: say,
  gone: (t) => { say(t); link(); if (net) { closeNet(); toMenu(); } else refreshMenu(); },
});
/** 새로고침해도 같은 방으로 돌아오게 주소에 방 코드를 적어 둠 */
function link(code) { const u = new URL(location.href); code ? u.searchParams.set('room', code) : u.searchParams.delete('room'); history.replaceState(null, '', u); }
const rules = () => Object.fromEntries(RULE.map((k) => [k, S[k]]));
const locked = () => room.active && (!room.host || room.s.status !== 'lobby'); // 코스·날씨는 대기방에서 방장만 고름
function applyRules(o) {
  if (RULE.every((k) => S[k] === o[k])) return false;
  const c = S.course !== o.course, w = ['season', 'time', 'wet'].some((k) => S[k] !== o[k]);
  for (const k of RULE) S[k] = o[k];
  if (w) setSky(); return c;
}
function sendCar(now) { if (!room.active) return; clearTimeout(carT); const go = () => room.send('car', { car: S.car, color: S.color, stripe: S.stripe }); carT = now ? (go(), 0) : setTimeout(go, 350); }
/** 온라인: 명단에 있는 차 모양을 미리 받음. 사람 차를 먼저, 너무 오래 걸리면(ms) 기다리지 않음 */
async function fetchCars(roster, ms) {
  const load = (l) => Promise.allSettled([...new Set(l.map((q) => spec(q.car).file))].filter((f) => !carLoaded(f)).map(loadCar));
  await Promise.race([load(roster.filter((q) => !q.bot)).then(() => load(roster)), new Promise((r) => setTimeout(r, ms))]);
}
function onRoom(s) {
  S.mode = 'online'; fetchCars(s.players.filter((p) => !p.left), 0);
  if (!room.host && applyRules(s.gp) && !net) pick();
  if (s.status === 'playing' && !net && netSeed !== s.gp.seed) openNet(s);
  if (s.status === 'lobby') { netSeed = 0; if (net) { closeNet(); toMenu(); } }
  if (race?.net && race.state === 'done' && document.body.dataset.view === 'result') netResult();
  refreshMenu();
}
let netSeed = 0;
async function openNet(s) {
  netSeed = s.gp.seed; netOut = null; applyRules(s.gp);
  if (opening || world.map.id !== courseOf(S.course).map) { await ensureMap(); if (net || room.s?.status !== 'playing' || netSeed !== s.gp.seed) return; } // 지도를 다 펼친 뒤에 이어 붙음
  const n = (net = new RaceNet(room.code, room.pid, {
    async grid(m) {
      if (race.net !== n) { // 처음 들어왔을 때만 새로 차림
        await fetchCars(m.roster, 9000); if (net !== n) return; // 서버는 준비 신호를 15초까지 기다림
        applyRules(m.opts); setupRace(false, m); view('race'); audio.engine(true); audio.startBgm(); lastHud = ''; $('.rw').textContent = '길로';
        note('다른 사람을 기다리는 중', 99);
        m.states.forEach((q, i) => { if (!q) return; const c = cars[i]; receive(c, q, n.now() - n.goAt); Object.assign(c.b, { x: c.net.x, y: c.net.y, z: c.net.z, h: c.net.h, vx: c.net.vx }); c.lap = Math.max(0, Math.floor(c.tr.total / path.lapN)); });
        if (me.done) { race.state = 'done'; me.auto = true; cars.forEach((c) => (c.hold = false)); netResult(); } else if (n.goAt) netGoAt();
        setTimeout(() => n.tx({ t: 'rdy' }), 400);
      } else {
        n.tx({ t: 'rdy' });
        m.roster.forEach((q, i) => { if (q.ms) cars[i].done = q.ms / 1000; else if (cars[i].done && n.mine(i)) n.fin(i, cars[i].done * 1000); });
      }
    },
    wait(m) { if (race.net === n && race.state === 'wait') note(`다른 사람을 기다리는 중 ${m.have}/${m.need}`, 99); },
    go() { if (race.net === n) netGoAt(); },
    own() { if (race.net === n) cars.forEach((c) => { if (n.mine(c.slot)) { c.stuck = 0; c.tr.update(c.b); if (c.lap >= race.laps && !c.done) n.fin(c.slot, (c.done = race.t) * 1000); } }); },
    state(q) { if (race.net !== n) return; const c = cars[q[0]]; receive(c, q, n.now() - n.goAt); c.lap = Math.max(c.lap, Math.floor(c.tr.total / path.lapN)); },
    fin(m) { if (race.net !== n) return; const c = cars[m.i]; c.done = m.ms / 1000; if (c === me) race.t = c.done; else if (c.human && race.state === 'go') say(`${c.name} 완주! ${fmt(c.done)}`); if (document.body.dataset.view === 'result') netResult(); },
    end(m) {
      if (race.net !== n) return; netOut = m; m.ms.forEach((t, i) => (cars[i].done = t / 1000));
      n.owners = n.owners.map(() => n.me); n.close(); // 결과를 보는 동안은 내 기기가 모두 움직임
      if (race.state !== 'done') { race.state = 'done'; me.auto = true; cars.forEach((c) => (c.hold = false)); }
      setTimeout(netResult, document.body.dataset.view === 'result' ? 0 : 1200);
    },
    drop() { if (race.net === n) note('다시 연결하는 중…', 3); },
    lost(t) { if (net !== n) return; say(t); closeNet(); toMenu(); },
  }));
}
function closeNet() { net?.close(); net = null; }
function netGoAt() {
  $('#note').textContent = ''; noteT = 0; const left = (net.goAt - net.now()) / 1000;
  race.cd = left + 0.6; race.state = left > 0 ? 'count' : 'go'; if (left <= 0) cars.forEach((c) => (c.hold = false));
}
/** 경주 시각은 서버 시계를 따름. AI 차는 사람들 평균 위치에 맞춰 힘을 조절 */
function netClock() {
  const n = race.net; if (race.state === 'go') race.t = Math.max(0, (n.now() - n.goAt) / 1000);
  let s = 0, k = 0; for (const c of cars) if (c.human) (s += c.tr.total), k++; n.pace = s / (k || 1);
}
/** 남의 차는 그 사람 기기가 움직이므로 내 차만 튕김 */
function netBump(a, c) {
  const n = race.net, ma = n.mine(a.slot), mc = n.mine(c.slot); if (!ma && !mc) return 0; if (ma && mc) return bump(a.b, c.b);
  const m = ma ? a : c, { vx, vy, r } = m.b, h = bump(a.b, c.b); if (h > 0) { if (race.t < (m.hitT || 0)) Object.assign(m.b, { vx, vy, r }); else { m.hitT = race.t + 0.2; return h; } } return 0;
}
function tags(live) {
  const w = innerWidth, h = innerHeight;
  for (const c of cars) if (c.tag) {
    proj.set(c.v.x, c.v.y + 2.1, c.v.z); const d = proj.distanceTo(camera.position); proj.project(camera);
    const ok = live && d < 110 && proj.z < 1 && Math.abs(proj.x) < 1.05; c.tag.style.display = ok ? '' : 'none';
    if (ok) { c.tag.style.transform = `translate(-50%, -100%) translate(${((proj.x + 1) / 2 * w).toFixed(1)}px, ${((1 - proj.y) / 2 * h).toFixed(1)}px) scale(${clamp(16 / d, 0.62, 1).toFixed(2)})`; c.tag.style.opacity = clamp((110 - d) / 30, 0, 1); }
  }
}
function netResult() {
  if (!race.net || race.state !== 'done') return;
  const L = netOut ? netOut.order.map((i) => cars[i]) : [...cars].sort((a, b) => (a.done || 1e9) - (b.done || 1e9) || b.tr.total - a.tr.total), r = L.indexOf(me) + 1, li = $('#r-list'); li.textContent = '';
  $('#r-title').textContent = !me.done ? '시간이 끝났어요' : r === 1 ? '우승!' : `${r}위로 완주`;
  $('#r-sub').textContent = netOut ? `${course.name}. ${room.host ? '대기방에서 새 경주를 열 수 있어요.' : '방장이 대기방을 열면 함께 이동해요.'}` : '아직 달리는 사람이 있어요. 모두 들어오면 순위가 정해져요.';
  L.forEach((c, i) => { const e = document.createElement('li'); if (c === me) e.className = 'me'; for (const t of [i + 1, c.human ? c.name : `${c.name} (AI)`, c.done ? fmt(c.done) : netOut && c.human ? '완주 못 함' : '달리는 중']) { const s = document.createElement('span'); s.textContent = t; e.append(s); } li.append(e); });
  $('#again').textContent = '대기방으로'; $('#again').hidden = !(room.host && netOut); $('#back').textContent = '방에서 나가기'; audio.engine(false); view('result');
}
let busy = false;
/** 준비 화면의 큰 단추, 결과 화면의 '대기방으로' */
async function netGo() {
  if (busy) return; audio.unlock(); audio.click(); busy = true; refreshMenu();
  try {
    if (!room.active) { const n = nick(); if (n) { await room.create(n, rules()); entered(); } }
    else if (room.s.status === 'playing') { if (!net) openNet(room.s); }
    else if (room.host) { if (room.s.status === 'finished') await room.send('lobby'); else { clearTimeout(carT); sendCar(true); await room.send('start'); } }
  } catch (e) { say(e.message); }
  busy = false; refreshMenu();
}
function nick() { const n = $('#nick').value.trim(); if (!n) { say('이름을 먼저 적어 주세요.'); $('#nick').focus(); return ''; } common.save('nick', n); return n; }
function entered() { link(room.code); sendCar(true); }
async function joinRoom() {
  const code = $('#code').value.trim(); if (!/^\d{4}$/.test(code)) return say('방 코드 숫자 4자리를 적어 주세요.');
  const n = nick(); if (!n || busy) return; audio.unlock(); audio.click(); busy = true; refreshMenu();
  try { await room.join(code, n); entered(); } catch (e) { say(e.message); }
  busy = false; refreshMenu();
}
function leaveRoom() { room.leave(); closeNet(); netSeed = 0; link(); toMenu(); }
function refreshMenu() {
  const on = S.mode === 'online', s = room.s, g = $('#go'), show = (id, v) => ($(id).style.display = v ? '' : 'none');
  if (shown !== S.course) { shown = S.course; region = courseOf(shown).region; }
  for (const m of marks2) m(); for (const b of $('#courses').children) b.hidden = courseOf(b._v).region !== region;
  show('#levels', S.mode === 'race' || (on && S.fill)); show('#fills', on); show('#modes', !room.active); show('#net', on); show('#net-join', !room.active); show('#net-room', room.active);
  document.body.classList.toggle('locked', locked()); g.disabled = busy;
  g.textContent = !on ? '출발하기' : busy ? '잠깐만요…' : !s ? '새 방 만들기' : s.status === 'playing' ? '경주로 돌아가기' : !room.host ? '방장이 출발하길 기다려요' : s.status === 'finished' ? '대기방 다시 열기' : '모두 출발!';
  if (s && !room.host && s.status !== 'playing') g.disabled = true;
  if (!s) return;
  $('#net-code').textContent = room.code; const ul = $('#net-list'); ul.textContent = '';
  for (const p of s.players) { if (p.left) continue; const li = document.createElement('li'), i = document.createElement('i'), b = document.createElement('b'), e = document.createElement('span'); i.style.background = p.color; b.textContent = p.name; e.textContent = [p.id === s.me && '나', p.id === s.hostId && '방장', p.away ? '자리 비움' : spec(p.car).name].filter(Boolean).join(', '); li.append(i, b, e); ul.append(li); }
}
function buildNet() {
  $('#nick').value = common.load('nick', ''); $('#btn-join').onclick = joinRoom; $('#code').oninput = (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4));
  for (const id of ['#nick', '#code']) $(id).onkeydown = (e) => { if (e.key === 'Enter') $('#code').value ? joinRoom() : netGo(); };
  $('#btn-link').onclick = async () => { try { if (navigator.share && input.touch) await navigator.share({ title: '그랑프리', url: room.link }); else { await navigator.clipboard.writeText(room.link); say('초대 링크를 복사했어요.'); } } catch (e) { if (e.name !== 'AbortError') say(`방 코드 ${room.code}를 알려 주세요.`); } };
  $('#btn-leave').onclick = leaveRoom;
  // 초대 링크로 들어왔을 때
  const code = new URLSearchParams(location.search).get('room');
  if (code && /^\d{4}$/.test(code)) { S.mode = 'online'; $('#code').value = code; refreshMenu(); addEventListener('pointerdown', () => audio.unlock(), { once: true }); if (room.remembers(code) && $('#nick').value) joinRoom(); else $('#nick').focus(); }
}

// ---------------------------------------------------------------- 준비 화면
const marks2 = []; let region = courseOf(S.course).region, shown = '';
const save = () => store.save('opt', S);
/** key: 온라인 방에서 함께 쓰는 값. 방장이 바꾸면 모두에게 전해짐 */
function radios(el, items, get, set, key) { el = $(el); el.textContent = ''; for (const [v, label] of items) { const b = document.createElement('button'); b.setAttribute('role', 'radio'); if (typeof label === 'string') b.textContent = label; else label(b); b.onclick = () => { audio.unlock(); if (key && locked()) return say(room.host ? '지금은 바꿀 수 없어요.' : '코스와 날씨는 방장이 골라요.'); audio.click(); set(v); save(); refreshMenu(); if (key) room.active && room.send('config', { [key]: v }); else if (el.id === 'paints' || el.id === 'stripes') sendCar(); }; b._v = v; el.append(b); } const mark = () => [...el.children].forEach((b) => b.setAttribute('aria-checked', b._v === get())); marks2.push(mark); mark(); }
function paintMenu(C) {
  const L = paintsOf(C), names = C.n ? N_NAMES : ['빨강', '파랑', '하양', '검정', '노랑', '초록', '은색', '보라', '스테인리스'];
  if (!L.includes(S.color)) S.color = L[0];
  radios('#paints', L.map((c, i) => [c, (b) => { b.style.background = c; b.setAttribute('aria-label', names[i]); b.title = names[i]; }]), () => S.color, (v) => ((S.color = v), me.m.paint(v)));
}
let maker = ''; // 고른 회사('' = 전체)
const inMaker = () => CARS.filter((c) => !maker || c.mk === maker);
function makerMenu() { const e = $('#maker'), n = {}; for (const c of CARS) n[c.mk] = (n[c.mk] || 0) + 1; e.textContent = ''; for (const [v, t] of [['', `전체 (${CARS.length}대)`], ...MAKERS.filter((m) => n[m]).map((m) => [m, `${m} (${n[m]}대)`])]) e.add(new Option(t, v)); e.value = maker; }
function carInfo() { const C = spec(S.car), L = inMaker(); $('#car-no').textContent = `${L.indexOf(C) + 1} / ${L.length}`; paintMenu(C); $('#car-name').textContent = C.name; $('#car-desc').textContent = C.desc; $('#stats').innerHTML = ['빠르기', '코너', '다루기 쉬움'].map((n, i) => `<dt>${n}</dt><dd style="--v:${C.stat[i] * 10}%" aria-label="${C.stat[i]}점"></dd>`).join(''); }
function buildMenu() {
  radios('#modes', [['race', '시합'], ['time', '기록 도전'], ['free', '자유 주행'], ['online', '친구와']], () => S.mode, (v) => (S.mode = v));
  radios('#regions', [...new Set(COURSES.map((c) => c.region))].map((r) => [r, r]), () => region, (v) => (region = v));
  radios('#courses', COURSES.map((c) => [c.id, (b) => { b.innerHTML = `<b>${c.name}</b><em>${(c.km * c.laps).toFixed(1)}km</em><span>${c.desc}${c.laps > 1 ? `, ${c.laps}바퀴` : ''}</span>`; }]), () => S.course, (v) => { S.course = v; pick(); }, 'course');
  radios('#levels', [[0, '상대 쉬움'], [1, '보통'], [2, '어려움']], () => S.level, (v) => (S.level = v), 'level');
  radios('#fills', [[1, '빈자리는 AI 차'], [0, '사람끼리만']], () => S.fill, (v) => (S.fill = v), 'fill');
  radios('#seasons', Object.entries(SEASONS).map(([k, v]) => [k, v.name]), () => S.season, (v) => ((S.season = v), setSky()), 'season');
  radios('#times', Object.entries(TIMES).map(([k, v]) => [k, v.name]), () => S.time, (v) => ((S.time = v), setSky()), 'time');
  radios('#wets', [[0, '마른 길'], [1, '비 갠 길']], () => S.wet, (v) => ((S.wet = v), setSky()), 'wet');
  radios('#quals', [['auto', '자동'], ['0', '가볍게'], ['1', '보통'], ['2', '최고'], ['3', '울트라']], () => S.qual, (v) => { S.qual = v; slow.down = 0; setQuality(v === 'auto' ? GPU.start : +v); });
  radios('#stripes', [[0, '줄 없음'], [1, '흰 줄'], [2, '검은 줄']], () => S.stripe, (v) => ((S.stripe = v), me.m.paint(S.color, v)));
  const turn = (d) => { audio.unlock(); audio.click(); const L = inMaker(); S.car = L[(Math.max(0, L.indexOf(spec(S.car))) + d + L.length) % L.length].id; if (S.car === 'cybertruck' && !S.steel) { S.steel = 1; S.color = PAINTS.at(-1); } save(); carInfo(); refreshMenu(); const id = S.car; loadCar(spec(id).file).then(() => { if (S.car === id) setupRace(true); }); sendCar(); }; // 아직 안 받은 차면 받은 뒤 보여 줌
  maker = spec(S.car).mk; makerMenu(); $('#maker').onchange = (e) => { maker = e.target.value; inMaker().includes(spec(S.car)) ? carInfo() : (S.car = inMaker()[0].id, turn(0)); };
  $('#car-prev').onclick = () => turn(-1); $('#car-next').onclick = () => turn(1); carInfo();
  for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => { document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', x === b)); document.querySelectorAll('[data-page]').forEach((p) => (p.hidden = p.dataset.page !== b.dataset.tab)); };
  for (const [id, k] of [['line', 'line'], ['assist', 'assist'], ['auto', 'auto'], ['shake', 'shake']]) { const e = $('#opt-' + id); e.checked = S[k]; e.onchange = () => { S[k] = e.checked; save(); pedal(); }; }
  pedal();
  for (const k of ['bgm', 'sfx']) { const e = $('#' + k); e.value = audio.settings[k] * 100; e.oninput = () => { audio.unlock(); audio.apply({ [k]: e.value / 100 }); store.save('sound', { bgm: audio.settings.bgm, sfx: audio.settings.sfx }); }; }
  refreshMenu(); buildNet();
}
const pause = () => { const v = document.body.dataset.view; if (v === 'race' && race.state !== 'done') { $('#restart').hidden = !!race.net; $('#pause h2').textContent = race.net ? '경주는 계속되고 있어요' : '잠깐 멈춤'; $('#quit').textContent = race.net ? '방에서 나가기' : '준비 화면으로'; view('pause'); audio.engine(false); audio.stopBgm(); $('#resume').focus(); } else if (v === 'pause') resume(); };
const resume = () => { view('race'); audio.engine(true); audio.startBgm(); };
const pedal = () => document.body.classList.toggle('pedal', !S.auto);
const input = new Input(document, (a) => { if (a === 'pause') pause(); if (a === 'camera') nextCam(); if (a === 'touch') document.body.classList.add('is-touch'); });
Object.defineProperty(input, 'active', { get: () => document.body.dataset.view === 'race' });
if (input.touch) document.body.classList.add('is-touch');
$('#go').onclick = $('#again').onclick = $('#restart').onclick = start; $('#resume').onclick = resume; $('#quit').onclick = $('#back').onclick = () => (race.net ? leaveRoom() : toMenu()); $('#btn-pause').onclick = pause; $('#btn-cam').onclick = nextCam; document.body.dataset.cam = camMode;
addEventListener('resize', () => trees && resize()); document.addEventListener('visibilitychange', () => { if (document.hidden && document.body.dataset.view === 'race' && !race.net) pause(); });
renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); renderer.setAnimationLoop(null); view('loading'); $('#load-text').textContent = '그래픽 장치가 잠시 멈췄어요. 새로고침해 주세요.'; });

if (['localhost', '127.0.0.1'].includes(location.hostname)) window.__gp = { S, room, get net() { return net; }, frame: () => frame(last + 16), G, THREE, scene, camera, renderer, post, cam, get me() { return me; }, get cars() { return cars; }, get race() { return race; }, get world() { return world; }, get path() { return path; }, sun, marks: () => marks, land: () => land, water: () => water, get q() { return { quality, ratio, fps: window.__fps }; }, place, setSky, setQuality, start, pick, dispose: closeMap, trees: () => trees, input, go(i, lat = 0, v = 0) { place(me.b, path, i, lat, world); me.tr.reset(path.open ? i - path.s0 : i); me.b.vx = v; cam.init = true; race.state = 'go'; cars.forEach((c) => (c.hold = c !== me)); },
  /** 창이 가려져 있어도 시간을 흘려보내는 검사용 */
  run(sec, fps = 30) { for (let i = 0; i < sec * fps; i++) frame(last + 1000 / fps); },
  cost(n = 12) { const gl = renderer.getContext(), px = new Uint8Array(4), one = () => { frame(last + 16); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; one(); const t = performance.now(); for (let i = 0; i < n; i++) one(); return +((performance.now() - t) / n).toFixed(1); } };
load().then(buildMenu).catch((err) => { console.error(err); view('loading'); $('#load-text').textContent = '게임을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'; });
