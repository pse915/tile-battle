// 그랑프리 온라인 경주: WebSocket으로 차 위치를 1초에 20번 나눠 줌
// 차는 각자 기기에서 움직이고(조작이 바로 반응), 서버는 출발 시각·완주 기록·끊긴 사람 처리를 맡음.
// AI 차와 끊긴 사람의 차는 연결된 사람 중 한 명(lead)의 기기가 대신 몰아 줌.
//  보내는 것: {t:'hello', code, pid} | {t:'rdy'} | {t:'ping', c} | {t:'s', c:[[자리, 시각, x,y,z,h,vx,vy,r,steer,flag,total], …]} | {t:'fin', i, ms}
//  받는 것:   {t:'wait', have, need} | {t:'grid', …} | {t:'go', at} | {t:'pong', c, s} | {t:'s', c} | {t:'own', o} | {t:'fin', i, ms} | {t:'end', order}
import { attachWs } from './ws.mjs';

const TICK_MS = 50;
const WAIT_MS = 15000; // 늦는 사람을 기다리는 최대 시간
const COUNT_MS = 4200; // 모두 모인 뒤 출발까지
const LIVE_MS = 3000; // 이 시간 동안 소식이 없으면(창을 내림 등) 다른 기기가 대신 몲
const TAIL_MS = 60000; // 첫 사람이 들어온 뒤 기다리는 시간
const IDLE_MS = 30000;
const MAX_MS = 15 * 60000;
const SLOTS = 8, NUM = 12; // 자리 수, 차 한 대의 숫자 개수
const AI = ['김유신', '선덕', '처용', '장보고', '최치원', '설총', '원효', '관창', '문무'];
// games/seorabeol-gp/js/specs.js의 CARS와 같아야 함 (tests/seorabeol-online.test.mjs가 확인)
export const CARS = ['model3', 'modely', 'model3p', 'modelx', 'roadster', 'ioniq5', 'ioniq5n', 'ioniq6n', 'ioniq6', 'ioniq9', 'bmwi4', 'bmwix', 'eqs', 'g80', 'p911', 'panamera', 'macan', 'r8', 'a4', 'q7', 'byd_atto3', 'ex30', 'hondae', 'casper', 'kona', 'staria', 'nexo', 'ev3', 'ev6', 'ev9', 'k5', 'sportage', 'sorento', 'carnival', 'ray', 'morning', 'g70', 'eqe', 'g63', 'bmwi3', 'bmwi7', 'bmwx5', 'bmwm5', 'etrongt', 'q4', 'rs6', 'golf8', 'id4', 'idbuzz', 'taycan', 'xc60', 'xc90', 's90', 'polestar2', 'p208', 'p2008', 'seal', 'dolphin', 'seagull', 'mache', 'mustang', 'bronco', 'f150', 'bolt', 'corvette8', 'corvette7', 'xt6', 'escalade', 'hummer', 'rav4', 'supra4', 'ae86', 'lc200', 'rz', 'lc500', 'leaf', 'ariya', 'r35', 'r34', 'civicfk8', 'rx7', 'mx5', 'cx5', 'brz', 'outback', 'evo9', 'p3008', 'camry', 'jimny', 'swift', 'models', 'cclass', 'stinger33', 'stinger20', 'highland', 'juniper', 'amggt', 'gv70', 'essentia', 'avante', 'tucson', 'veloster', 'grandeur', 'k8', 'k9', 'seltos', 'niro', 'soul', 'torres', 'arkana', 'clio', 'bmwm3', 'bmwxm', 'bmwi8', 'eclass', 'sclass', 'gla', 'glc', 'gls', 'eqa', 'eqc', 'rs5', 'a6', 'q5', 'rsq8', 'polo', 'arteon', 'tiguan', 'touareg', 'p918', 'c40', 'polestar1', 'explorer', 'fordgt', 'trax', 'malibu', 'silverado', 'ct5', 'sierra', 'wrangler', 'cherokee', 'renegade', 'challenger', 'ram', 'grcorolla', 'gryaris', 'sienna', 'lc300', 'highlander', 'lexuses', 'lexusgx', 'lfa', 'nissanz', 's15', 'xtrail', 'juke', 'civicek9', 'crv', 'hrv', 'nsx90', 's2000', 'mazda3', 'rx8', 'wrx', 'forester', 'sealu', 'yangwang', 'su7', 'xpengp7', 'mini', 'defender', 'rrsport', 'discovery', 'ftype', 'emira', 'vantage', 'dbx', 'db11', 'spectre', 'stelvio', 'fiat500', 'abarth', 'sf90', 'purosangue', 'revuelto', 'urus', 'chiron', 'excel90', 'excel92', 'matiz', 'lanos', 'sonata95', 'sonata89', 'avantexd', 'tiburon98', 'accent95', 'equus', 'galloper', 'grace', 'espero', 'grandeurxg', 'minic', 'cv2', 'fiat500c', 'p205', 'a110c', 'sl300', 'p356', 'e30', 'bmw2002', 'p959', 'quattro', 'isetta', 'db5', 'etype', 'modelt', 'bronco70', 'ford32', 'crownvic', 'belair', 'impala67', 'c10', 'fury', 'eldorado', 'citroends', 'gto250', 'e190', 'jagmk2', 'countach', 'corvettec2', 'corvettec3', 'camaro69', 'renault5', 'mustang65', 'lemans', 'prince', 'supersalon', 'nubira', 'avella', 'sephia', 'potentia', 'concord', 'nexia', 'cobra', 'cosmo', 'delorean', 'gc8', 'gnx', 'lada', 'niva', 'p1800', 'trabant', 'z240', 'rexton', 'visto', 'carnival99', 'opirus', 'bongo99', 'besta', 'topic', 'combi', 'chairman', 'korando', 'esprit', 'seven', 'landy', 'willys', 'hummerh1', 'stratos', 'giulia', 'c3', 'granturismo', 'octavia', 'fabia', 'formentor', 'chery', 'geely', 'hongqi', 'nio', 'smart', 'zeekr', 'vinfast', 'nano', 'punch', 'thar', 'atom', 'ptcruiser', 'lykan', 'studebaker', 'carry', 'hudson', 'packard', 'dmax', 'xbow', 'gv60', 'g90', 'nvision', 'challenger70', 's13', 'beat', 'uaz', 'maluch', 'multipla', 'multipla600', 'grandeur86', 'grandeur92', 'sonatalf', 'elantra90', 'avante95', 'verna99', 'accentrb', 'scoupe', 'marcia', 'dynasty', 'santafe00', 'santafecm', 'tucsonix', 'terracan', 'trajet', 'santamo', 'lavita', 'veracruz', 'palisade', 'venue', 'santacruz', 'atos', 'i30fd', 'i10', 'i20', 'ioniqhev', 'starex', 'porter96', 'porter2', 'libero', 'genesiscoupe', 'pony', 'capital', 'credos', 'enterprise', 'sephia2', 'shuma', 'spectra', 'carens99', 'carens02', 'carens06', 'carens13', 'carnival2', 'carnivalvq', 'carnivalka4', 'rio', 'pride05', 'pride11', 'forte', 'k3yd', 'k3bd', 'k4', 'ev4', 'ev5', 'pv5', 'lotze', 'lotze2', 'k5tf', 'k9rj', 'km420', 'corvettec1', 'corvettec4', 'corvettec5', 'camaro78', 'camaro85', 'camaro10', 'camaro19', 'camarozl1', 'impala63', 'elcamino', 'chevelle68', 'chevelle70', 'malibu65', 'malibu82', 'chevy3100', 'blazerk5', 'montecarlo', 'chevette', 'opala', 'chevy28', 'mohave08', 'mohave20', 'sorento02', 'sorentor', 'sorentor2', 'sportage93', 'sportage04', 'sportager', 'sportage26', 'ray12', 'bongofr', 'bongo3', 'pregio', 'joice', 'stonic', 'sonet', 'syros', 'lumina92', 'astro', 'cavalier', 'cobalt', 'cruze', 'malibu98', 'malibu09', 'traverse', 'venture', 'onix', 'menlo', 'kona18', 'kona21', 'konasx2', 'cybertruck', 'r3', 'mt07', 'r6', 'r1', 's1000r', 'zx10r', 'v4', 'gsxr', 'cbr600', 'iron883', 'lambretta', 'nmax', 'vespa', 'exc450', 'nightrod', 'monster', 'zx6r', 'z1000', 'africa', 'cub', 'pcx', 'cbr1000'];
const PAINTS = ['#1450b8', '#eceae4', '#e8a50e', '#0f7a5a', '#7d858d', '#6a1f86', '#121417', '#b3121c'];

export const races = new Map(); // 테스트에서 들여다봄

class Race {
  constructor(code, room, getCtx) {
    this.code = code;
    this.getCtx = getCtx;
    this.opts = room.gp;
    const seed = room.gp.seed;
    const list = room.players.filter((p) => !p.left).slice(0, SLOTS).map((p) => ({ pid: p.bot ? null : p.id, name: p.name, car: p.car || CARS[0], color: p.color || PAINTS[7], stripe: p.stripe || 0 }));
    list.forEach((p, i) => p.pid || Object.assign(p, { car: CARS[(seed + i) % CARS.length], color: PAINTS[(seed + i * 3) % 8] }));
    if (room.gp.fill) for (let i = list.length; i < SLOTS; i++) list.push({ pid: null, name: AI[(seed + i) % AI.length], car: CARS[(seed + i) % CARS.length], color: PAINTS[(seed + i * 3) % 8], stripe: (seed >> i) % 3 === 1 ? 1 : 0 });
    // 출발 자리는 섞되, 사람을 뒤쪽에 두어 앞지르는 재미가 있게
    let s = seed;
    const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    this.slots = list.map((p) => ({ p, k: rnd() + (p.pid ? 0.6 : 0) })).sort((a, b) => a.k - b.k).map(({ p }) => ({ ...p, ws: null, ready: false, seen: 0, state: null, ms: 0 }));
    this.phase = 'wait';
    this.born = this.lastSeen = Date.now();
    this.goAt = 0;
    this.owners = this.slots.map(() => -1);
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }
  send(msg) {
    const text = JSON.stringify(msg);
    for (const s of this.slots) s.ws?.send(text);
  }
  grid(i) {
    return { t: 'grid', me: i, seed: this.opts.seed, opts: this.opts, roster: this.slots.map((s) => ({ name: s.name, bot: !s.pid, car: s.car, color: s.color, stripe: s.stripe, ms: s.ms })), own: this.owners, goAt: this.goAt, states: this.slots.map((s) => s.state) };
  }
  join(ws, msg) {
    const i = this.slots.findIndex((s) => s.pid && s.pid === msg.pid), s = this.slots[i];
    if (!s) return ws.send({ t: 'err', error: '이 경주의 선수가 아니에요.' }), ws.close();
    const old = s.ws;
    s.ws = ws;
    if (old && old !== ws) old.close();
    s.seen = Date.now();
    ws.onmessage = (m) => this.on(s, i, m);
    ws.onclose = () => {
      if (s.ws === ws) (s.ws = null), (s.ready = false), (s.gone = Date.now()), this.assign();
    };
    this.assign();
    ws.send(this.grid(i));
  }
  on(s, i, m) {
    const now = Date.now();
    // 시각 맞추기 신호는 창을 내려도 계속 오므로, 달리는 중에는 '살아 있음'으로 치지 않음
    if (m.t !== 'ping' || this.phase !== 'run') s.seen = now;
    if (m.t === 'ping') return s.ws?.send({ t: 'pong', c: m.c, s: now });
    if (m.t === 'rdy') return void (s.ready = true);
    if (this.phase !== 'run') return;
    if (m.t === 's' && Array.isArray(m.c)) {
      for (const c of m.c.slice(0, SLOTS)) {
        if (!Array.isArray(c) || c.length !== NUM || !c.every(Number.isFinite)) continue;
        const q = this.slots[c[0]];
        if (q && this.owners[c[0]] === i) (q.state = c), (q.fresh = true);
      }
    } else if (m.t === 'fin') {
      const q = this.slots[m.i], t = now - this.goAt;
      if (!q || this.owners[m.i] !== i || q.ms || t < 20000) return;
      q.ms = Math.abs(m.ms - t) < 2500 ? Math.round(m.ms) : t; // 기기 시각이 이상하면 서버 시각으로
      if (q.pid) this.firstFin ||= now;
      this.send({ t: 'fin', i: m.i, ms: q.ms });
    }
  }
  /** 누가 어떤 차를 움직일지: 본인이 살아 있으면 본인, 아니면 연결된 첫 사람 */
  assign() {
    const now = Date.now(), live = this.slots.map((s) => !!s.ws && (this.phase !== 'run' || now - s.seen < LIVE_MS)), lead = live.indexOf(true);
    const o = this.slots.map((s, i) => (live[i] ? i : lead));
    if (o.join() === this.owners.join()) return;
    this.owners = o;
    this.send({ t: 'own', o });
  }
  tick() {
    const now = Date.now(), humans = this.slots.filter((s) => s.pid);
    if (humans.some((s) => s.ws)) this.lastSeen = now;
    else if (now - this.lastSeen > IDLE_MS) return this.end('모두 나가서 경주가 멈췄어요');
    this.assign();
    if (this.phase === 'wait') {
      const have = humans.filter((s) => s.ready).length;
      if (have !== this.said) this.send({ t: 'wait', have: (this.said = have), need: humans.length });
      if (have && (have === humans.length || now - this.born > WAIT_MS)) {
        this.phase = 'run';
        this.goAt = now + COUNT_MS;
        this.assign();
        this.send({ t: 'go', at: this.goAt });
      }
      return;
    }
    const c = [];
    for (const s of this.slots) if (s.fresh) (s.fresh = false), c.push(s.state);
    if (c.length) this.send({ t: 's', c });
    const on = humans.filter((s) => s.ws), back = humans.some((s) => !s.ms && !s.ws && now - (s.gone || 0) < IDLE_MS); // 잠깐 끊긴 사람이 아직 달리는 중이면 돌아올 때까지 기다림
    if ((on.length && on.every((s) => s.ms) && !back) || (this.firstFin && now - this.firstFin > TAIL_MS) || now - this.goAt > MAX_MS) this.end();
  }
  end(why) {
    clearInterval(this.timer);
    races.delete(this.code);
    const order = this.slots.map((s, i) => i).sort((a, b) => (this.slots[a].ms || 1e12) - (this.slots[b].ms || 1e12) || (this.slots[b].state?.[11] || 0) - (this.slots[a].state?.[11] || 0));
    this.send({ t: 'end', order, ms: this.slots.map((s) => s.ms) });
    this.phase = 'done';
    setTimeout(() => this.slots.forEach((s) => s.ws?.close()), 3000).unref?.();
    try {
      const ctx = this.getCtx(), room = ctx.loadRoom(this.code);
      if (!room || room.status !== 'playing' || room.gp.seed !== this.opts.seed) return;
      room.status = 'finished';
      room.gp.results = order.map((i) => ({ name: this.slots[i].name, bot: !this.slots[i].pid, ms: this.slots[i].ms }));
      room.resultText = why || order.filter((i) => this.slots[i].pid).map((i) => `${order.indexOf(i) + 1}위 ${this.slots[i].name}`).join(', ');
      ctx.pushEvent(room, { type: 'end' });
      ctx.logRoom(room, '게임 끝', room.resultText);
      ctx.saveRoom(room);
    } catch (err) {
      console.error('race 방 저장 실패:', err.message);
    }
  }
}

/** http 서버에 /race WebSocket을 붙임. getCtx(): Code.gs가 돌아가는 vm 컨텍스트 */
export function attachRace(server, getCtx) {
  attachWs(server, '/race', (ws) => {
    const kill = setTimeout(() => ws.close(), 10000);
    ws.onclose = () => clearTimeout(kill);
    ws.onmessage = (msg) => {
      clearTimeout(kill);
      const code = String(msg.code || '');
      if (msg.t !== 'hello') return ws.close();
      let race = races.get(code);
      if (!race) {
        let room = null;
        try {
          room = /^[0-9]{4}$/.test(code) ? getCtx().loadRoom(code) : null;
        } catch {}
        if (!room || room.game !== 'seorabeol-gp' || room.status !== 'playing' || !room.players.some((p) => !p.bot && p.id === msg.pid)) return ws.send({ t: 'err', error: '진행 중인 경주가 없어요.' }), ws.close();
        races.set(code, (race = new Race(code, room, getCtx)));
      }
      race.join(ws, msg);
    };
  });
}
