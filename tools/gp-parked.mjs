// 길가에 세워 둘 차: 게임 차 모델(cars/*.glb)의 가벼운 차체를 더 줄이고 바퀴를 붙여 models/parked.glb 한 장으로
// 쓰기: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer 한 곳에서  node <이 파일 사본> <게임 폴더>
import { NodeIO, Document } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { meshopt } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'; import fs from 'fs';
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]); const gp = process.argv[2], { CARS } = await import(`${gp}/js/specs.js`);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const out = new Document(), buf = out.createBuffer(), sc = out.createScene();
for (const id of ['k5tf', 'avante', 'sportage', 'carnival', 'ray', 'porter2']) {
  const C = CARS.find((c) => c.id === id), d = await io.read(`${gp}/cars/${C.file}.glb`), node = d.getRoot().listNodes().find((n) => n.getName() === 'body1'), p = node.getMesh().listPrimitives()[0], m = node.getWorldMatrix();
  const A = (k) => p.getAttribute(k), n = A('POSITION').getCount(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), Q = new Float32Array(n * 4), e = [];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = A('POSITION').getElement(i, e); for (let k = 0; k < 3; k++) P[i * 3 + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
    const [a, b, c] = A('NORMAL').getElement(i, e), l = Math.hypot(a, b, c) || 1; N.set([a / l, b / l, c / l], i * 3);
    const part = Math.round(A('_PRT').getElement(i, e)[0] * 15.9375), c3 = A('_COL').getElement(i, e).slice(0, 3).map((v) => v * v), dark = part !== 0 && Math.max(...c3) < 0.06; // 칠 1, 유리·검은 플라스틱 0.5, 나머지 0
    Q.set([...(part === 0 ? [1, 1, 1] : part === 4 ? [0.35, 0.02, 0.02] : part === 3 ? [0.75, 0.77, 0.8] : c3), part === 0 ? 1 : dark ? 0.5 : 0], i * 4);
  }
  const attr = new Float32Array(n * 7); for (let i = 0; i < n; i++) { attr.set(N.subarray(i * 3, i * 3 + 3), i * 7); attr.set(Q.subarray(i * 4, i * 4 + 4), i * 7 + 3); }
  for (const lod of [0, 1]) { // 0: 30m 안, 1: 멀리서 보는 가벼운 모양
  const [idx, err] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(p.getIndices().getArray()), P, 3, attr, 7, [0.25, 0.25, 0.25, 0.6, 0.6, 0.6, 1.2], null, (lod ? 1700 : 6000) * 3, lod ? 0.05 : 0.01, lod ? ['Permissive', 'Prune'] : ['LockBorder']);
  const map = new Map(), VP = [], VN = [], VC = [], I = [], add = (a, b, c) => (VP.push(...a), VN.push(...b), VC.push(...c), VP.length / 3 - 1);
  for (const i of idx) { if (!map.has(i)) map.set(i, add(P.subarray(i * 3, i * 3 + 3), N.subarray(i * 3, i * 3 + 3), Q.subarray(i * 4, i * 4 + 4))); I.push(map.get(i)); }
  for (const s of [-1, 1]) for (const f of [-1, 1]) { // 바퀴: 타이어 둘레, 옆면, 휠
    const x1 = s * (C.track - 0.02), x0 = s * (C.track - 0.22), zc = (f * C.wb) / 2, S = lod ? 8 : 16, ring = (x, r, nr, c) => { const o = VP.length / 3; for (let k = 0; k <= S; k++) { const t = (k / S) * 6.28319; add([x, C.r + Math.cos(t) * r, zc + Math.sin(t) * r], nr ? [0, Math.cos(t), Math.sin(t)] : [s, 0, 0], c); } return o; };
    const tie = (a, b) => { for (let k = 0; k < S; k++) s < 0 ? I.push(a + k, b + k, a + k + 1, b + k, b + k + 1, a + k + 1) : I.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1); }, T = [0.018, 0.018, 0.02, 0], H = [0.42, 0.43, 0.45, 0];
    tie(ring(x0, C.r, 1, T), ring(x1, C.r, 1, T)); tie(ring(x1, C.r, 0, T), ring(x1, C.r * 0.68, 0, T)); tie(ring(x1 - s * 0.01, C.r * 0.66, 0, H), ring(x1 - s * 0.05, C.r * 0.5, 0, [0.12, 0.12, 0.13, 0])); tie(ring(x1 - s * 0.03, C.r * 0.5, 0, H), ring(x1 - s * 0.03, 0.01, 0, H));
  }
  { const w = C.W * 0.45, l = C.L * 0.46, o = [[-w, -l], [-w, l], [w, l], [w, -l]].map(([x, z]) => add([x, 0.05, z], [0, 1, 0], [0.004, 0.004, 0.005, 0])); I.push(o[0], o[1], o[2], o[0], o[2], o[3]); } // 차 밑 그늘
  const ac = (t, a) => out.createAccessor().setType(t).setArray(a).setBuffer(buf), pr = out.createPrimitive().setAttribute('POSITION', ac('VEC3', new Float32Array(VP))).setAttribute('NORMAL', ac('VEC3', new Float32Array(VN))).setAttribute('_COL', ac('VEC4', new Uint8Array(VC.map((v, i) => Math.round((i % 4 === 3 ? v : Math.sqrt(Math.max(0, v))) * 255))).slice()).setNormalized(true)).setIndices(ac('SCALAR', VP.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I)));
  sc.addChild(out.createNode(id + lod).setMesh(out.createMesh(id + lod).addPrimitive(pr))); console.log(id, lod, '삼각형', p.getIndices().getCount() / 3, '->', I.length / 3, '오차', err.toFixed(4), '점', VP.length / 3); }
}
await out.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 8 })); await io.write(`${gp}/models/parked.glb`, out); console.log(fs.statSync(`${gp}/models/parked.glb`).size / 1e3 | 0, 'KB');
