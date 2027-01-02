// 해안 도시: 실제 건물 윤곽을 세운 집·아파트·상가, 다리와 굴
import * as THREE from 'three';
import { mat, canvasTex } from './gfx.js';
import { rng, ss } from './course.js';
import { facade, drawSign } from './facade.js';
import { WALL } from './photo.js';
import { CELL_LOD } from './land.js';
const lodCell = (k, x, z) => { let c = CELL_LOD.find((q) => q.k === k); if (!c) CELL_LOD.push((c = { k, x, z, near: [], far: [], on: null })); return c; };

const lerp = (a, b, t) => a + (b - a) * t;
export function buildCity(scene, world) {
  const slots = world.modelSlots = []; CELL_LOD.length = 0; MODEL_IMS.length = 0;
  const { map } = world, r = rng(19), solids = [], cells = new Map(), island = map.id === 'hansando' || map.id === 'geoga' || map.id === 'sadeung';
  const M = facade();
  for (const h of map.houses) { const k = Math.floor(h.x / 420) + ',' + Math.floor(h.z / 420), mk = modelSlot(world, h, slots, k) ? 'm' + k : k; (cells.get(mk) || cells.set(mk, []).get(mk)).push(h); } // m으로 시작: 모델로 바뀐 건물(멀 때만 보이는 단순한 모양)
  const DM = mat({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }, { vh: 'varying vec3 vNd;', v: 'vNd = normal;', fh: WALL + 'varying vec3 vNd; vec4 dW;', // 장식 부품: 콘크리트 결과 물때
    color: 'vec3 dn = abs(vNd); vec2 dq = dn.y > .6 ? vW.xz : vec2(dn.x > dn.z ? vW.z : vW.x, vW.y); vec2 dx = dFdx(dq), dy = dFdy(dq); dW = vec4(1., .2, 0., 0.); float dl = .2; if (length(vViewPosition) < 70.) { dW = wl(dq, dx, dy, 2.3, 4); dl = dn.y > .6 ? 0. : textureGrad(uWl, vec3(dq.x / 2.7, dq.y / 3.1, 0.), dx / 2.7, dy / 2.7).g; } diffuseColor.rgb *= (.7 + .3 * dW.r) * (.86 + .24 * texture2D(uNoise, dq * .23).g) * (1. - .28 * dl);',
    normal: 'normal = normalize(normal + (viewMatrix * vec4(dn.y > .6 ? vec3(dW.b, 0., dW.a) : dn.x > dn.z ? vec3(0., dW.a, dW.b) : vec3(dW.b, dW.a, 0.), 0.)).xyz * .6);' });
  // 상가 간판판(가게 이름 16가지, 바탕색 여러 가지)
  const SHOP = typeof document === 'undefined' ? null : (() => { const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'); const N = ['편의점', '분식', '카페', '약국', '미용실', '치킨', '부동산', '안경원', '베이커리', '정육점', '꽃집', '세탁소', '김밥천국', '노래연습장', '치과', '수학학원'], BG = ['#1f5fa8', '#c62828', '#2e7d32', '#f2f2ee', '#6a1b9a', '#f9a825', '#263238', '#00838f']; for (let i = 0; i < 16; i++) drawSign(x, (i % 4) * 256, Math.floor(i / 4) * 128 + 32, 256, 64, N[i], 0, [BG[i % 8], i % 8 === 3 || i % 8 === 5 ? '#1d1d1d' : '#ffffff'], i * 77 + 5); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.15, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }); })();
  // 아파트 동 번호 글자판(101동~116동)
  const DONG = typeof document === 'undefined' ? null : (() => { const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#ecebe6'; x.fillRect(0, 0, 1024, 1024); x.fillStyle = '#2f3b52'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 88px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'; for (let i = 0; i < 16; i++) x.fillText(101 + i + '동', (i % 4) * 256 + 128, Math.floor(i / 4) * 256 + 135); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }); })();
  const TILE = [[0.42, 0.1, 0.05], [0.07, 0.16, 0.3], [0.13, 0.14, 0.15], [0.5, 0.17, 0.05], [0.06, 0.26, 0.16]];
  const AW = [[0.55, 0.1, 0.08], [0.1, 0.32, 0.18], [0.1, 0.2, 0.45], [0.8, 0.6, 0.1], [0.45, 0.45, 0.45], [0.6, 0.3, 0.1]];
  for (const [ck, L] of cells) {
    const far = ck[0] === 'm';
    const P = [], N = [], U = [], B = [], LA = []; let cur = [0, 0, 0, -1];
    let gb = -1e9; const DP = [], DN = [], DC = [], NP = [], NU = [], SP = [], SU = [];
    // 상가 장식: 벽 위의 점(ox,oz)에서 t(벽 방향), o(바깥) 기준 상자. u0..u1 벽 따라, y0..y1 높이, w0..w1 바깥
    const dq = (a, b, c, d, col) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; for (const p of [a, b, c, a, c, d]) { DP.push(...p); DN.push(n[0] / l, n[1] / l, n[2] / l); DC.push(...col); } };
    const dbox = (ox, oz, t, o, u0, u1, y0, y1, w0, w1, col, y0f = y0) => {
      const P3 = (u, y, w) => [ox + t[0] * u + o[0] * w, y, oz + t[1] * u + o[1] * w];
      const a = P3(u0, y0, w0), b = P3(u1, y0, w0), c = P3(u1, y0f, w1), d = P3(u0, y0f, w1), A = P3(u0, y1, w0), Bq = P3(u1, y1, w0), C = P3(u1, y1 + y0f - y0, w1), D = P3(u0, y1 + y0f - y0, w1);
      dq(d, c, C, D, col); dq(c, b, Bq, C, col.map((x) => x * 0.85)); dq(a, d, D, A, col.map((x) => x * 0.85)); dq(D, C, Bq, A, col.map((x) => Math.min(1, x * 1.1))); if (Math.min(y0, y0f) > gb + 1.2) dq(a, b, c, d, col.map((x) => x * 0.6)); // 눈높이보다 낮은 밑면은 안 보임
    };
    const tri = (a, b, c, ua, ub, uc, d) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
      for (const [p, q] of [[a, ua], [b, ub], [c, uc]]) { P.push(...p); N.push(n[0] / l, n[1] / l, n[2] / l); U.push(...q); B.push(...d); LA.push(...cur); }
    };
    const block = (g, y0, y1, yb, d, fr) => { // g는 위에서 봐서 바깥이 보이는 차례
      for (let i = 0; i < g.length; i++) {
        const a = g[i], b = g[(i + 1) % g.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue;
        const D = [d[0], d[1] + (fr && !fr[i] ? 2 : 0), l, y1 - yb], A = [a[0], y0, a[1]], Bb = [b[0], y0, b[1]], C = [b[0], y1, b[1]], E = [a[0], y1, a[1]], q = y0 - yb, t = y1 - yb;
        tri(A, Bb, C, [0, q], [l, q], [l, t], D); tri(A, C, E, [0, q], [l, t], [0, t], D);
      }
    };
    const flat = (g, y, d) => { const V = g.map((p) => new THREE.Vector2(p[0], p[1])); for (const f of THREE.ShapeUtils.triangulateShape(V, [])) { let [a, b, c] = f.map((i) => [g[i][0], y, g[i][1]]); if ((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]) > 0) [b, c] = [c, b]; tri(a, b, c, [a[0], a[2]], [b[0], b[2]], [c[0], c[2]], d); } };
    for (const h of L) {
      cur = h.look || [0, 0, 0, -1];
      let g = h.p, ar = 0; for (let i = 0; i < g.length; i++) { const a = g[i], b = g[(i + 1) % g.length]; ar += a[0] * b[1] - b[0] * a[1]; }
      if (ar > 0) g = [...g].reverse(); ar = Math.abs(ar) / 2;
      const ys = g.map((p) => world.heightAt(p[0], p[1])), lo = Math.min(...ys), hi = Math.max(...ys), yb = baseY(world, g);
      const k = h.kind, lv = (gb = yb, Math.max(1, h.lv)), H = k > 3 ? 4.5 + lv * 2.2 : lv * (k === 0 || k === 1 ? 2.9 : 3.4) + (k === 1 ? 1.2 : k === 2 || k === 3 ? 0.9 : 0.35), y1 = yb + H, sd = r(), d = [k, sd, 0, H];
      const near = world.roadDist(h.x, h.z) < h.r + 60, fr = !near || far ? null : g.map((a, i) => { // 앞면: 그 벽 앞 3m가 길(코스나 골목)에 더 가까움
        const b = g[(i + 1) % g.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, ox = -(b[1] - a[1]) / l, oz = (b[0] - a[0]) / l, st = map.street ? (x, z) => map.street(x, z) : () => 99;
        const q = world.roadDist(mx, mz); return (q < 30 && world.roadDist(mx + ox * 3, mz + oz * 3) < q - 1.2) || (st(mx + ox * 2, mz + oz * 2) < 7 && st(mx + ox * 2, mz + oz * 2) < st(mx, mz) - 0.8); });
      if (fr && !fr.some(Boolean)) { let bi = 0, bd = 1e9; for (let i = 0; i < g.length; i++) { const b = g[(i + 1) % g.length], q = world.roadDist((g[i][0] + b[0]) / 2, (g[i][1] + b[1]) / 2); if (q < bd) (bd = q), (bi = i); } fr[bi] = true; }
      block(g, lo - 1.5, y1, yb, d, fr);
      const e = (i) => Math.hypot(g[(i + 1) % g.length][0] - g[i][0], g[(i + 1) % g.length][1] - g[i][1]);
      h._hip = h._giwa = false;
      if (h.opt?.tile && (k === 2 || k === 0) && lv < 4) { // 기와 얹은 가게: 평면에 꼭 맞는 네모를 찾아 팔작 비슷한 기운 지붕을 올림
        let bb = null; for (let i = 0; i < g.length; i++) { const b = g[(i + 1) % g.length], l = e(i); if (l < 2) continue; const c = (b[0] - g[i][0]) / l, s = (b[1] - g[i][1]) / l; let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9; for (const p of g) { const u = p[0] * c + p[1] * s, w = -p[0] * s + p[1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w); } const A = (u1 - u0) * (w1 - w0); if (!bb || A < bb.A) bb = { A, c, s, u0, u1, w0, w1 }; }
        if (bb && ar / bb.A > 0.66) {
          h._hip = h._giwa = true; let { c, s, u0, u1, w0, w1 } = bb; if (u1 - u0 < w1 - w0) { [c, s, u0, u1, w0, w1] = [-s, c, w0, w1, -u1, -u0]; }
          const ov = 0.75, L0 = u1 - u0 + ov * 2, W0 = w1 - w0 + ov * 2, rise = Math.min(3.6, W0 * 0.27), ye = y1 + 0.02, yr = ye + rise, hp = Math.min(W0 * 0.3, L0 * 0.3), wm = (w0 + w1) / 2, V = (u, w, y) => [u * c - w * s, y, u * s + w * c], sl = Math.hypot(W0 / 2, rise);
          const o = [V(u0 - ov, w0 - ov, ye), V(u0 - ov, w1 + ov, ye), V(u1 + ov, w1 + ov, ye), V(u1 + ov, w0 - ov, ye)], R0 = V(u0 - ov + hp, wm, yr), R1 = V(u1 + ov - hp, wm, yr); cur = [...h.opt.tile, 8];
          const up = (a, b, q, ua, ub, uc) => { const ny = (b[2] - a[2]) * (q[0] - a[0]) - (b[0] - a[0]) * (q[2] - a[2]); if (ny > 0) tri(a, b, q, ua, ub, uc, d); else tri(a, q, b, ua, uc, ub, d); };
          for (const [A, B2] of [[o[0], o[3]], [o[1], o[2]]]) { up(A, B2, R1, [0, 0], [L0, 0], [L0 - hp, sl]); up(A, R1, R0, [0, 0], [L0 - hp, sl], [hp, sl]); }
          up(o[0], o[1], R0, [0, 0], [W0, 0], [W0 / 2, sl]); up(o[3], o[2], R1, [0, 0], [W0, 0], [W0 / 2, sl]); cur = h.look || [0, 0, 0, -1];
          const tc = h.opt.tile.map((v) => v * 0.8), dd = [0.42, 0.34, 0.26], eb = (A, B2, col, hh, th) => { const l = Math.hypot(B2[0] - A[0], B2[2] - A[2]), t = [(B2[0] - A[0]) / l, (B2[2] - A[2]) / l]; dbox(A[0], A[2], t, [t[1], -t[0]], 0, l, A[1] - 0.05, A[1] + hh, -th, th, col); };
          eb(R0, R1, tc, 0.42, 0.16); for (let i = 0; i < 4; i++) eb(o[i], o[(i + 1) % 4], tc, 0.13, 0.07); // 용마루와 처마 끝
          const S = o.map((p) => [p[0], ye - 0.06, p[2]]), nd = (S[1][2] - S[0][2]) * (S[2][0] - S[0][0]) - (S[1][0] - S[0][0]) * (S[2][2] - S[0][2]); if (nd < 0) dq(S[0], S[1], S[2], S[3], dd); else dq(S[3], S[2], S[1], S[0], dd); // 처마 밑 나무
        }
      }
      if (h._giwa); else if (g.length === 4 && k === 0 && lv < 3 && r() < (island ? 0.95 : 0.55) && Math.abs(e(0) - e(2)) < 1 && Math.abs(e(1) - e(3)) < 1) { // 우진각 지붕
        h._hip = true; const q = e(0) >= e(1) ? g : [g[1], g[2], g[3], g[0]], cx = h.x, cz = h.z, o = q.map((p) => { const l = Math.hypot(p[0] - cx, p[1] - cz); return [cx + ((p[0] - cx) * (l + 0.7)) / l, y1 - 0.1, cz + ((p[1] - cz) * (l + 0.7)) / l]; });
        const L0 = Math.max(e(0), e(1)), W0 = Math.min(e(0), e(1)), t = Math.min(0.46, W0 / L0 / 2), mid = (a, b) => [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2], m1 = mid(o[1], o[2]), m0 = mid(o[3], o[0]), yr = y1 + W0 * 0.26, R0 = [lerp(m0[0], m1[0], t), yr, lerp(m0[2], m1[2], t)], R1 = [lerp(m1[0], m0[0], t), yr, lerp(m1[2], m0[2], t)], sl = W0 * 0.56;
        tri(o[0], o[1], R1, [0, 0], [L0, 0], [L0, sl], d); tri(o[0], R1, R0, [0, 0], [L0, sl], [0, sl], d); tri(o[2], o[3], R0, [0, 0], [L0, 0], [L0, sl], d); tri(o[2], R0, R1, [0, 0], [L0, sl], [0, sl], d); tri(o[1], o[2], R1, [0, 0], [W0, 0], [W0 / 2, sl], d); tri(o[3], o[0], R0, [0, 0], [W0, 0], [W0 / 2, sl], d);
      } else {
        flat(g, y1 - (k < 4 ? 0.45 : 0), d);
        if (ar > 45 && k < 4) { // 옥탑과 물탱크
          const a = Math.atan2(g[1][1] - g[0][1], g[1][0] - g[0][0]), c = Math.cos(a), s = Math.sin(a), bx = (x, z, w, dd, hh, kd, seed) => { const q = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([u, v]) => [x + (c * u * w - s * v * dd) / 2, z + (s * u * w + c * v * dd) / 2]), o = [kd, seed, 0, hh]; let A = 0; q.forEach((p, i) => { const e2 = q[(i + 1) % 4]; A += p[0] * e2[1] - e2[0] * p[1]; }); if (A > 0) q.reverse(); block(q, y1 - 0.5, y1 + hh, y1 + 99, o); flat(q, y1 + hh, o); };
          const u = Math.min(...[e(0), e(1)]) * 0.18; bx(h.x, h.z, Math.min(7, e(0) * 0.35), Math.min(5, e(1) * 0.4), k === 1 ? 3.4 : 2.5, k, sd);
          if (k !== 1 && r() < 0.6) bx(h.x + c * u * 2 - s * u, h.z + s * u * 2 + c * u, 1.5, 1.5, 1.7, 5, r() < 0.6 ? 0.7 : 0.1);
        }
      }
      if (!far && k < 4 && world.roadDist(h.x, h.z) < h.r + (k === 3 ? 120 : 60)) { // 관공서·학교는 수가 적고 커서 더 멀리까지 // 입체 장식: 층 띠, 옥상 난간, 차양, 돌출 간판, 실외기
        const fh = k === 0 || k === 1 ? 2.9 : 3.4, pk = (s, L) => L[s < 0.3 ? 0 : s < 0.55 ? 1 : s < 0.8 ? 2 : 3], tall = H > 14 && k > 1; // 재질(facade.js)이 고르는 벽 색과 같은 차례
        const wb = h.look ? h.look.slice(0, 3) : pk(sd, k === 0 ? [[0.72, 0.69, 0.62], [0.62, 0.55, 0.44], [0.5, 0.25, 0.17], [0.66, 0.7, 0.7]] : tall ? [[0.7, 0.69, 0.66], [0.62, 0.58, 0.5], [0.42, 0.44, 0.46], [0.74, 0.73, 0.7]] : [[0.78, 0.74, 0.66], [0.5, 0.42, 0.36], [0.8, 0.8, 0.78], [0.74, 0.65, 0.58]]), wc = wb.map((v) => v * 0.86), pc = k === 1 ? [0.75, 0.74, 0.7] : wb.map((v) => v * 0.94);
        let cx = 0, cz = 0; for (const p of g) { cx += p[0] / g.length; cz += p[1] / g.length; }
        let gi = -1; if (k === 3) { let bd = 1e9; for (let j = 0; j < g.length; j++) { if (e(j) < 12) continue; const q = g[(j + 1) % g.length], d = world.roadDist((g[j][0] + q[0]) / 2, (g[j][1] + q[1]) / 2); if (d < bd) { bd = d; gi = j; } } } // 현관은 길에 가장 가까운 긴 면
        for (let i = 0; i < g.length; i++) {
          const a = g[i], b = g[(i + 1) % g.length], l = e(i); if (l < 2.5) continue;
          const t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; let o = [t[1], -t[0]]; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; if ((mx - cx) * o[0] + (mz - cz) * o[1] < 0) o = [-o[0], -o[1]];
          const rd = world.roadDist(mx, mz), front = rd < 22 && world.roadDist(mx + o[0] * 3, mz + o[1] * 3) < rd;
          if (!h._hip) { const tl = k === 0 && lv < 2 && (island || sd > 0.45) && !h.seen; if (tl) { const c = TILE[Math.floor(sd * 91) % (island ? 5 : 3)]; dbox(a[0], a[1], t, o, -0.5, l + 0.5, y1 + 0.5, y1 + 0.62, -0.7, 0.65, c, y1 - 0.12); dbox(a[0], a[1], t, o, -0.1, l + 0.1, y1 - 0.45, y1 + 0.45, -0.1, 0.03, pc); if (rd < 26) for (let u = -0.4; u < l + 0.4; u += 0.5) dbox(a[0], a[1], t, o, u, u + 0.17, y1 + 0.62, y1 + 0.68, -0.7, 0.67, c, y1); } // 기와를 얹은 처마
            else { const top = y1 + (k === 1 ? 1.1 : 0.72); dbox(a[0], a[1], t, o, -0.02, l + 0.02, y1 - 0.5, top, -0.12, 0.03, pc); dbox(a[0], a[1], t, o, -0.1, l + 0.1, top, top + 0.1, -0.2, 0.12, wb.map((v) => v * 0.8 + 0.08)); } } // 옥상 난간벽과 덮개돌
          if (rd < 24) dbox(a[0], a[1], t, o, -0.06, l + 0.06, yb - 1.2, yb + (k === 2 ? 0.05 : 0.3), 0, 0.07, [0.34, 0.33, 0.31]); // 바닥 걸레받이
          if (k === 2 && lv > 1 && rd < 19 && !h._hip) { const c = [0.62, 0.64, 0.65]; for (const y of [0.55, 1]) dbox(a[0], a[1], t, o, 0.1, l - 0.1, y1 + 0.85 + y - 0.02, y1 + 0.85 + y + 0.02, -0.06, -0.02, c); for (let u = 0.1; u < l; u += 3.2) dbox(a[0], a[1], t, o, u, u + 0.04, y1 + 0.8, y1 + 1.87, -0.06, -0.02, c); // 옥상 쇠난간
            if (l > 6) for (let q = 0; q < 2 + Math.floor(sd * 3); q++) { const u = 1 + ((sd * 31 + q * 0.37 + i * 0.21) % 1) * (l - 3); dbox(a[0], a[1], t, o, u, u + 0.95, y1 - 0.4, y1 + 0.75 + (q % 2) * 0.5, -1.5, -0.9, [0.8, 0.8, 0.78]); } } // 옥상 실외기
          if (k === 1 && lv >= 4) { // 한국 아파트: 층마다 튀어나온 발코니 슬래브와 유리 난간, 세대 칸막이, 옆면 계단실
            const lmax = Math.max(...g.map((_, j) => e(j)));
            if (l >= 8 && l >= lmax * 0.6) {
              const un = Math.max(1, Math.round(l / 7.2)), uw = l / un, wall = [0.93, 0.92, 0.88], gl = [0.42, 0.52, 0.56], rail = [0.82, 0.83, 0.82];
              for (let f = 1; f <= lv; f++) { const y = yb + f * fh - fh + 0.05; if (f > 1) dbox(a[0], a[1], t, o, 0.25, l - 0.25, y - 0.16, y, 0, 1.15, wall); dbox(a[0], a[1], t, o, 0.3, l - 0.3, y + 0.05, y + 1.05, 1.05, 1.12, f === 1 ? wall : gl); dbox(a[0], a[1], t, o, 0.3, l - 0.3, y + 1.05, y + 1.12, 0.98, 1.15, rail); }
              for (let q = 0; q <= un; q++) dbox(a[0], a[1], t, o, q * uw - 0.12, q * uw + 0.12, yb, yb + lv * fh, 0, 1.2, wall); // 세대 칸막이(세로 벽)
            } else if (l >= 5) { dbox(a[0], a[1], t, o, l / 2 - 1.3, l / 2 + 1.3, yb, y1 + 1.6, 0, 0.45, [0.88, 0.86, 0.8]); // 옆면 계단실 세로 줄
              if (l >= 9) { const n = Math.floor(Math.abs(Math.sin(h.x * 3.1 + h.z * 7.7) * 1e4)) % 16, u0 = (n % 4) / 4, v0 = 1 - Math.floor(n / 4) / 4, W = Math.min(6, (l / 2 - 2.2) * 0.85), Hn = W * 0.55, c0 = l / 2 + 1.6 + W / 2, y0 = y1 - 2 - Hn, cx0 = a[0] + t[0] * c0 + o[0] * 0.08, cz0 = a[1] + t[1] * c0 + o[1] * 0.08, rx = o[1], rz = -o[0], P3 = (s2, y) => [cx0 + rx * s2 * W / 2, y, cz0 + rz * s2 * W / 2], A = P3(-1, y0), B2 = P3(1, y0), C = P3(1, y0 + Hn), D = P3(-1, y0 + Hn); NP.push(...A, ...B2, ...C, ...A, ...C, ...D); NU.push(u0, v0 - 0.25, u0 + 0.25, v0 - 0.25, u0 + 0.25, v0, u0, v0 - 0.25, u0 + 0.25, v0, u0, v0); /* 밖에서 볼 때 오른쪽 = 위 x 바깥 */ } } // 동 번호
            continue;
          }
          if (k === 3 && l >= 8) { // 관공서·학교: 층마다 가로 유리 띠, 흰 벽 띠, 정면 현관 캐노피, 국기 게양대
            const gl = [0.16, 0.22, 0.27], wh = [0.9, 0.89, 0.85], cn = [0.68, 0.67, 0.64];
            for (let f = 0; f < lv; f++) { const y = yb + f * fh; dbox(a[0], a[1], t, o, 0.5, l - 0.5, y + 0.95, y + 2.55, 0.01, 0.07, gl); dbox(a[0], a[1], t, o, 0.2, l - 0.2, y + 2.55, y + fh + 0.95, 0.01, 0.12, wh); for (let m = 0.5; m < l - 0.5; m += 1.8) dbox(a[0], a[1], t, o, m, m + 0.07, y + 0.95, y + 2.55, 0.01, 0.11, [0.6, 0.62, 0.64]); }
            if (i === gi && !h._gate) { /* 길에 가장 가까운 긴 면에 현관 */ h._gate = 1; const c = l / 2; dbox(a[0], a[1], t, o, c - 3.2, c + 3.2, yb + 3.05, yb + 3.4, 0, 3.4, cn); for (const q of [-2.8, 2.8]) dbox(a[0], a[1], t, o, c + q - 0.2, c + q + 0.2, yb, yb + 3.05, 3.0, 3.4, cn); dbox(a[0], a[1], t, o, c - 1.6, c + 1.6, yb, yb + 2.6, 0.02, 0.1, [0.25, 0.3, 0.33]);
              [[-6, [0.95, 0.95, 0.95]], [-4.8, [0.2, 0.35, 0.65]], [-3.6, [0.9, 0.9, 0.85]]].forEach(([q, fc]) => { const u = c + q - 3.5, px = a[0] + t[0] * u + o[0] * 7, pz = a[1] + t[1] * u + o[1] * 7; if (world.roadDist(px, pz) < 11 || (world.map.street && world.map.street(px, pz) < 1)) return; dbox(a[0], a[1], t, o, u, u + 0.1, yb, yb + 9, 7, 7.1, [0.75, 0.76, 0.78]); dbox(a[0], a[1], t, o, u + 0.1, u + 1.6, yb + 7.9, yb + 8.9, 7.03, 7.07, fc); }); } // 국기 게양대 3개
            continue;
          }
          if (!front) continue;
          if (k === 0 && lv < 3 && sd > 0.25) { // 담장과 대문
            const off = 2.1, x1 = mx + o[0] * off, z1 = mz + o[1] * off, ok = [-l / 2 - 0.8, 0, l / 2 + 0.8].every((u) => world.roadDist(x1 + t[0] * u, z1 + t[1] * u) > 11.4 && (!map.street || map.street(x1 + t[0] * u, z1 + t[1] * u) > 0.6));
            if (ok) { const gy = Math.min(world.heightAt(x1, z1), yb), wl = sd < 0.5 ? [0.42, 0.23, 0.16] : sd < 0.75 ? [0.6, 0.58, 0.54] : [0.7, 0.67, 0.58], gt = l * (sd > 0.6 ? 0.25 : 0.7), dc = [[0.08, 0.22, 0.4], [0.1, 0.28, 0.2], [0.3, 0.14, 0.08], [0.25, 0.26, 0.28]][Math.floor(sd * 37) % 4];
              dbox(a[0], a[1], t, o, -0.9, gt - 1.15, gy - 1, gy + 1.5, off, off + 0.16, wl); dbox(a[0], a[1], t, o, gt + 1.15, l + 0.9, gy - 1, gy + 1.5, off, off + 0.16, wl); dbox(a[0], a[1], t, o, -0.95, gt - 1.1, gy + 1.5, gy + 1.58, off - 0.05, off + 0.21, [0.5, 0.49, 0.47]); dbox(a[0], a[1], t, o, gt + 1.1, l + 0.95, gy + 1.5, gy + 1.58, off - 0.05, off + 0.21, [0.5, 0.49, 0.47]);
              for (const q of [-1, 1]) dbox(a[0], a[1], t, o, gt + q * 1.27 - 0.17, gt + q * 1.27 + 0.17, gy - 1, gy + 2.2, off - 0.08, off + 0.26, wl); dbox(a[0], a[1], t, o, gt - 1.1, gt + 1.1, gy - 0.1, gy + 2, off + 0.02, off + 0.08, dc); dbox(a[0], a[1], t, o, gt - 0.02, gt + 0.02, gy, gy + 2, off + 0.08, off + 0.1, [0.05, 0.05, 0.05]); dbox(a[0], a[1], t, o, gt - 1.6, gt + 1.6, gy + 2.2, gy + 2.34, off - 0.3, off + 0.5, [0.45, 0.44, 0.42]);
              for (const e2 of [-0.9, l + 0.74]) dbox(a[0], a[1], t, o, e2, e2 + 0.16, gy - 1, gy + 1.5, -0.1, off, wl); } }
          if (k !== 1 && lv > 1 && (k > 1 || sd < 0.6)) for (let f = 1; f < lv; f++) dbox(a[0], a[1], t, o, 0, l, yb + f * fh - 0.18, yb + f * fh, 0, 0.22, wc); // 층 띠
          if (k === 2) {
            const sn = Math.max(1, Math.floor(l / 4.4)), sw = l / sn;
            for (let q = 0; q < sn; q++) { const s = (sd * 7.3 + q * 0.37) % 1; if (h.opt?.aw || (!h.seen && s < 0.55)) dbox(a[0], a[1], t, o, q * sw + 0.15, (q + 1) * sw - 0.15, yb + 2.45, yb + 2.53, 0, 1.3, (h.opt?.aw && h.opt.aw.map((v) => v * 0.7 + 0.05)) || AW[Math.floor(s * 11) % AW.length], yb + 2.1); } // 차양
            dbox(a[0], a[1], t, o, -0.1, l + 0.1, yb + 3.36, yb + 3.48, 0, 0.3, wc); // 간판 위 처마
            const op = h.opt || (sd < 0.16 && lv > 2 ? { fr: wb.map((v) => v * 0.92) } : sd > 0.42 && sd < 0.58 && lv > 2 ? { fin: wb.map((v) => v * 0.8) } : sd > 0.86 ? { top: [[0.1, 0.25, 0.45], [0.45, 0.07, 0.06], [0.12, 0.3, 0.2], [0.2, 0.21, 0.22]][Math.floor(sd * 97) % 4] } : {});
            if (op.top) dbox(a[0], a[1], t, o, -0.1, l + 0.1, y1 - 0.75, y1 + 0.95, 0.1, 0.34, op.top); // 꼭대기 색 띠
            if (op.tile && !h._giwa) { const c = op.tile; dbox(a[0], a[1], t, o, -0.35, l + 0.35, y1 + 0.95, y1 + 1.15, -0.5, 0.95, c, y1 + 0.3); for (let u = -0.3; u < l + 0.3; u += 0.42) dbox(a[0], a[1], t, o, u, u + 0.16, y1 + 1.15, y1 + 1.24, -0.5, 0.98, c.map((v) => v * 1.6), y1 + 0.5); dbox(a[0], a[1], t, o, -0.4, l + 0.4, y1 + 1.1, y1 + 1.42, -0.62, -0.38, c); } // 기와 처마와 용마루
            if (op.slat) { for (let u = 0; u < l; u += 0.9) { dbox(a[0], a[1], t, o, u, u + 0.09, y1 + 0.85, y1 + 2.1, 0.02, 0.1, op.slat); dbox(a[0], a[1], t, o, u, u + 0.6, y1 + 1.2 + (Math.round(u / 0.9) % 2) * 0.45, y1 + 1.29 + (Math.round(u / 0.9) % 2) * 0.45, 0.02, 0.1, op.slat); } dbox(a[0], a[1], t, o, 0, l, y1 + 2.05, y1 + 2.14, 0.02, 0.1, op.slat); } // 전통 격자 난간
            if (op.fr && lv > 1) { const nc = Math.max(1, Math.round(l / 4)), cw = l / nc; for (let q = 0; q <= nc; q++) dbox(a[0], a[1], t, o, Math.max(0, q * cw - 0.22), Math.min(l, q * cw + 0.22), yb + 3.5, y1, 0, 0.55, op.fr); for (let f = 1; f <= lv; f++) dbox(a[0], a[1], t, o, 0, l, yb + f * fh - 0.3, yb + f * fh + 0.12, 0, 0.6, op.fr); } // 창을 두른 틀
            if (op.fin && lv > 1) for (const u of [0, l - 0.5]) dbox(a[0], a[1], t, o, u, u + 0.5, yb + 3.5, y1 + 1.4, 0, 0.7, op.fin); // 양옆 세로 날개벽
            if (op.bal) for (let f = 1; f < lv; f++) { const y = yb + f * fh, nb = Math.max(2, Math.round(l / 4)), bw = l / nb; dbox(a[0], a[1], t, o, 0, l, y - 0.14, y + 0.02, 0, 1.2, [0.55, 0.53, 0.5]); for (let q = 0; q < nb; q++) { dbox(a[0], a[1], t, o, q * bw + 0.1, (q + 1) * bw - 0.1, y + 0.08, y + 1.05, 1.1, 1.17, [0.3, 0.45, 0.47]); dbox(a[0], a[1], t, o, q * bw, q * bw + 0.14, y, y + fh - 0.1, 0, 1.15, op.bal[(f + q) % op.bal.length]); } } // 색 발코니
            if (op.can) { const D = Math.min(9, rd - 11.5); if (D > 3 && l > 8) { dbox(a[0], a[1], t, o, 0, l, yb + 4.9, yb + 5.9, 0.4, D, [0.9, 0.92, 0.92]); dbox(a[0], a[1], t, o, -0.05, l + 0.05, yb + 5.05, yb + 5.45, 0.35, D + 0.05, op.can); for (const u of [1.5, l - 2]) { dbox(a[0], a[1], t, o, u, u + 0.5, yb - 0.5, yb + 4.9, D * 0.6, D * 0.6 + 0.5, [0.85, 0.87, 0.87]); dbox(a[0], a[1], t, o, u - 0.6, u + 1.1, yb, yb + 1.7, D * 0.6 - 0.1, D * 0.6 + 0.6, op.can); } } } // 주유소 지붕과 주유기
            if (op.tw) dbox(a[0], a[1], t, o, l * 0.12, l * 0.12 + 2.2, yb, y1 + 4.2, 0, 0.9, op.tw); // 간판 기둥
            { const rx = o[1], rz = -o[0]; // 1층 가게 앞: 진열창 유리·문틀·간판판
              for (let q = 0; q < sn; q++) { const u0 = q * sw, u1 = (q + 1) * sw, s2 = (sd * 5.1 + q * 0.61) % 1;
                if (s2 > 0.12 && SHOP && !h.shops?.length) { const n = Math.floor(s2 * 997) % 16, su = (n % 4) / 4, sv = 1 - Math.floor(n / 4) / 4, W = Math.min(sw - 0.4, 4.2), c0 = (u0 + u1) / 2, cx0 = a[0] + t[0] * c0 + o[0] * 0.2, cz0 = a[1] + t[1] * c0 + o[1] * 0.2, P3 = (s3, y) => [cx0 + rx * s3 * W / 2, y, cz0 + rz * s3 * W / 2], y0 = yb + 2.62, y2 = yb + 3.3, A = P3(-1, y0), B2 = P3(1, y0), C = P3(1, y2), D = P3(-1, y2); SP.push(...A, ...B2, ...C, ...A, ...C, ...D); { const v0 = sv - 0.1875, v1 = sv - 0.0625; SU.push(su, v0, su + 0.25, v0, su + 0.25, v1, su, v0, su + 0.25, v1, su, v1); } }
              } }
          }
          if (lv > 1 && k !== 1) for (let f = 1; f < Math.min(lv, 5); f++) { const s = (sd * 13.1 + f * 0.71 + i * 0.29) % 1; if (s < 0.45) { const u = 0.6 + s * (l - 1.8) / 0.45; dbox(a[0], a[1], t, o, u, u + 0.8, yb + f * fh + 0.2, yb + f * fh + 0.8, 0.08, 0.42, [0.84, 0.84, 0.82]); dbox(a[0], a[1], t, o, u + 0.1, u + 0.56, yb + f * fh + 0.27, yb + f * fh + 0.73, 0.42, 0.425, [0.2, 0.21, 0.22]); dbox(a[0], a[1], t, o, u - 0.05, u + 0.85, yb + f * fh + 0.14, yb + f * fh + 0.2, 0, 0.48, [0.5, 0.5, 0.5]); } } // 실외기
        }
      }
      if (world.roadDist(h.x, h.z) < h.r + 40) for (let i = 0; i < g.length; i++) { const a = g[i], b = g[(i + 1) % g.length], n = Math.max(1, Math.round(e(i) / 2.6)); for (let q = 0; q < n; q++) { const x = lerp(a[0], b[0], q / n), z = lerp(a[1], b[1], q / n); if (world.roadDist(x, z) < 34) solids.push({ x, z, r: 1.5 }); } }
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); G.setAttribute('aL', new THREE.Float32BufferAttribute(LA, 4)); G.computeBoundingSphere();
    const m = new THREE.Mesh(G, M); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m);
    if (far) { const [a, b] = ck.slice(1).split(',').map(Number); lodCell(ck.slice(1), (a + 0.5) * 420, (b + 0.5) * 420).far.push(m); }
    if (SP.length && SHOP) { const G4 = new THREE.BufferGeometry(); G4.setAttribute('position', new THREE.Float32BufferAttribute(SP, 3)); G4.setAttribute('uv', new THREE.Float32BufferAttribute(SU, 2)); G4.computeVertexNormals(); G4.computeBoundingSphere(); const m4 = new THREE.Mesh(G4, SHOP); m4.matrixAutoUpdate = false; scene.add(m4); }
    if (NP.length && DONG) { const G3 = new THREE.BufferGeometry(); G3.setAttribute('position', new THREE.Float32BufferAttribute(NP, 3)); G3.setAttribute('uv', new THREE.Float32BufferAttribute(NU, 2)); G3.computeVertexNormals(); G3.computeBoundingSphere(); const m3 = new THREE.Mesh(G3, DONG); m3.matrixAutoUpdate = false; scene.add(m3); }
    if (DP.length) { const G2 = new THREE.BufferGeometry(); G2.setAttribute('position', new THREE.Float32BufferAttribute(DP, 3)); G2.setAttribute('normal', new THREE.Float32BufferAttribute(DN, 3)); G2.setAttribute('color', new THREE.Float32BufferAttribute(DC, 3)); G2.computeBoundingSphere(); const m2 = new THREE.Mesh(G2, DM); m2.castShadow = m2.receiveShadow = true; m2.matrixAutoUpdate = false; scene.add(m2); }
  }
  return solids;
}

// ---- 길가 건물 일부를 실제 한국 건물 3D 모델(Sketchfab, CC BY)로 바꿈. 앞면(+Z)을 길 쪽으로
const MODELS = { // s: 모델 가로·높이·깊이(모델 단위)
  notredame: [10.3, 6, 7], samhui: [11.6, 8.9, 9.5], gungjeon: [7.3, 14.8, 22.8], multi: [434, 260, 331], dotumal: [6.8, 8.6, 9.2], streethouse: [2290.5, 720.9, 1300],
  tailor: [8.8, 9.3, 20.4], sinseong: [13.6, 14.9, 8.8], mbc: [22.2, 36.3, 32.1], office_low: [3200, 3531, 3016], office_mid: [3200, 4945, 3329], hirise: [5580, 16135, 5580],
  jejungwon: [30.9, 12.3, 18.5], speer: [36.1, 12.4, 24.7], station: [19.2, 12.9, 10], jhome1: [921, 815, 811], jhome3: [1180, 708, 1145], warehouse: [16, 5, 46.3],
};
// 종류(kind)·층수별 고를 모델: [최고 층, 모델들]
const PICK = {
  0: [[2, ['jhome1']], [99, ['multi']]],
  1: [[3, ['multi']]], // 4층 넘는 아파트는 직접 만든 한국 아파트(발코니·칸막이)로
  2: [[1, ['notredame']], [2, ['samhui', 'streethouse', 'dotumal']], [3, ['tailor', 'gungjeon']], [5, ['sinseong', 'gungjeon']]], // 6층부터는 직접 만든 상가 건물(간판·창문이 실제 거리와 맞고 훨씬 가벼움)
  3: [[1, ['station']]], // 2층 넘는 공공건물은 직접 만든 한국 관공서·학교 모양으로
  4: [[99, ['jhome3']]], 5: [[99, ['warehouse']]],
};
function modelSlot(world, h, slots, ck) {
  const g = h.p, k = h.kind, lv = Math.max(1, h.lv); if (h.look || g.length < 3 || !PICK[k]) return false;
  const pk = PICK[k].find((p) => lv <= p[0]); if (!pk) return false; const opts = pk[1], name = opts[Math.floor(Math.abs(Math.sin(h.x * 12.9898 + h.z * 78.233) * 43758.5) % opts.length)];
  let cx = 0, cz = 0, ar = 0; for (let i = 0; i < g.length; i++) { const a = g[i], b = g[(i + 1) % g.length]; cx += a[0] / g.length; cz += a[1] / g.length; ar += a[0] * b[1] - b[0] * a[1]; } ar = Math.abs(ar) / 2;
  let best = null;
  for (let i = 0; i < g.length; i++) { const a = g[i], b = g[(i + 1) % g.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1.5) continue; const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const p of g) { const u = (p[0] - cx) * ux + (p[1] - cz) * uz, v = -(p[0] - cx) * uz + (p[1] - cz) * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } const A = (u1 - u0) * (v1 - v0); if (!best || A < best.A) best = { A, ux, uz, u0, u1, v0, v1 }; }
  if (!best || ar / best.A < 0.6) return false; // ㄱ자처럼 크게 꺾인 건물은 원래대로
  const { ux, uz, u0, u1, v0, v1 } = best; let mx = cx + ux * (u0 + u1) / 2 - uz * (v0 + v1) / 2;
  let mz = cz + uz * (u0 + u1) / 2 + ux * (v0 + v1) / 2; const LU = u1 - u0, LV = v1 - v0;
  const dirs = [[ux, uz, LV, LU], [-ux, -uz, LV, LU], [-uz, ux, LU, LV], [uz, -ux, LU, LV]];
  let f = null; for (const [dx, dz, w, d] of dirs) { const q = Math.min(world.roadDist(mx + dx * d / 2, mz + dz * d / 2), world.map.street ? world.map.street(mx + dx * d / 2, mz + dz * d / 2) + 4 : 1e9); if (!f || q < f.q) f = { q, dx, dz, w, d }; }
  if (f.q > 45) return false; // 길에서 멀면 무거운 모델 대신 가벼운 원래 건물(가까운 길가만 자세하게)
  // 모델 네모가 길(코스 차도+인도)이나 골목에 닿으면 앞을 잘라 뒤로 물림. 너무 많이 잘라야 하면 원래 건물로
  { const tx = f.dz, tz = -f.dx, clear = (x, z) => world.roadDist(x, z) > 11.2 && (!world.map.street || world.map.street(x, z) > 1.2);
    const fits = (c) => { const cxm = mx - f.dx * c / 2, czm = mz - f.dz * c / 2, D = f.d - c; for (const a of [-0.5, -0.25, 0, 0.25, 0.5]) for (const b of [-0.5, 0, 0.5]) { const x = cxm + tx * f.w * a + f.dx * D * b, z = czm + tz * f.w * a + f.dz * D * b; if (!clear(x, z)) return false; } return true; };
    let c = 0; while (c <= f.d * 0.45 && !fits(c)) c += 0.5; if (c > f.d * 0.45) return false;
    if (c) { mx -= f.dx * c / 2; mz -= f.dz * c / 2; f.d -= c; } }
  const ys = g.map((p) => world.heightAt(p[0], p[1])), lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo > 5) return false;
  const fh = k === 2 || k === 3 ? 3.4 : k > 3 ? 2.2 : 2.9, H = k > 3 ? 4.5 + lv * 2.2 : lv * fh + 0.9, ms = MODELS[name], q = H / ms[1];
  const n = Math.max(1, Math.round(f.w / (ms[0] * q))), w1 = f.w / n, rw = w1 / (ms[0] * q), rd = f.d / (ms[2] * q);
  if (rw < 0.55 || rw > 1.8 || rd < 0.4 || rd > 2.4) return false; // 너무 늘이거나 줄여야 하면 원래대로
  const y = baseY(world, g) - 0.07, rot = Math.atan2(f.dx, f.dz), tx = f.dz, tz = -f.dx;
  for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * w1; slots.push({ name, ck, x: mx + tx * o, z: mz + tz * o, y, rot, w: w1, d: f.d, h: H, lo }); }
  // 실제 간판은 모델 앞면에
  const fx = mx + f.dx * f.d / 2, fz = mz + f.dz * f.d / 2; h._front = { a: [fx - tx * f.w / 2, fz - tz * f.w / 2], b: [fx + tx * f.w / 2, fz + tz * f.w / 2], nx: f.dx, nz: f.dz, L: f.w, yb: y };
  return true;
}
const MODEL_CACHE = {};
/** 모델 인스턴스 목록: 화면 밖이나 먼 건물은 그리지 않게 하나하나 골라냄 */
export const MODEL_IMS = [];
const DETAIL = ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'];
let rich = true;
/** 낮은 화질에선 건물 모델의 세부 그림(울퉁불퉁·거칠기·금속·그늘)을 빼서 그래픽 칩 일을 줄임 */
export function modelDetail(on) { rich = on; for (const im of MODEL_IMS) { const m = im.material, k = m.userData.keep ||= Object.fromEntries(DETAIL.map((d) => [d, m[d]])); let ch = false; for (const d of DETAIL) { const v = on ? k[d] : null; if (m[d] !== v) { m[d] = v; ch = true; } } if (ch) m.needsUpdate = true; } }
const FR = new THREE.Frustum(), PM = new THREE.Matrix4(), SP = new THREE.Sphere();
export function cullModels(camera, R, near = 70) {
  PM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); FR.setFromProjectionMatrix(PM);
  const cx = camera.position.x, cz = camera.position.z;
  const K = rich ? 1 : 0.5; // 낮은 화질은 자세한 차를 더 가까이에서만
  for (const im of MODEL_IMS) {
    if (!im.visible) continue;
    const all = im.userData.all, B = im.userData.ball, dst = im.instanceMatrix.array; let n = 0, sig = 0;
    for (let i = 0; i < B.length / 4; i++) {
      const x = B[i * 4], z = B[i * 4 + 2], r = B[i * 4 + 3], d = Math.hypot(x - cx, z - cz);
      if (d - r > R || d > im.userData.max * K || d <= im.userData.min * K) continue; // min·max: 가까운 모양과 먼 모양을 나눔
      if (d - r > near) { SP.center.set(x, B[i * 4 + 1], z); SP.radius = r; if (!FR.intersectsSphere(SP)) continue; } // 가까운 건 그림자 때문에 남김
      sig = (sig * 31 + i + 1) | 0; for (let j = 0; j < 16; j++) dst[n * 16 + j] = all[i * 16 + j]; if (im.userData.cols) for (let j = 0; j < 3; j++) im.instanceColor.array[n * 3 + j] = im.userData.cols[i * 3 + j];
      n++;
    }
    if (sig !== im.userData.sig) { im.userData.sig = sig; im.count = n; im.instanceMatrix.needsUpdate = true; if (im.userData.cols) im.instanceColor.needsUpdate = true; } // 바뀐 때만 올림
  }
}
/** 바꾼 자리에 모델을 놓음(종류별 인스턴싱). 모델을 못 읽으면 그 자리는 상자로 채움 */
export async function placeModels(scene, world) {
  const S = world.modelSlots || []; if (!S.length) return [];
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), by = {}; for (const s of S) (by[s.name + '|' + s.ck] ||= []).push(s);
  await Promise.all([...new Set(S.map((s) => s.name))].filter((n) => !MODEL_CACHE[n]).map(async (n) => { try { MODEL_CACHE[n] = (await L.loadAsync(new URL(`../models/${n}.glb`, import.meta.url).href)).scene; } catch {} })); // 한꺼번에 받음
  const o = new THREE.Object3D(), M = new THREE.Matrix4(), N = new THREE.Matrix4();
  for (const [key, list] of Object.entries(by)) {
    const [name, ck] = key.split('|'), cell = lodCell(ck, 0, 0);
    const gs = MODEL_CACHE[name]; if (!gs) continue;
    gs.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(gs), sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const norm = new THREE.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z);
    gs.traverse((m) => {
      if (!m.isMesh) return;
      const im = new THREE.InstancedMesh(m.geometry, m.material, list.length);
      list.forEach((s, i) => { o.position.set(s.x, s.y, s.z); o.rotation.set(0, s.rot, 0); o.scale.set(s.w / sz.x, s.h / sz.y, s.d / sz.z); o.updateMatrix(); M.copy(o.matrix).multiply(norm).multiply(N.copy(m.matrixWorld)); im.setMatrixAt(i, M); });
      im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.visible = cell.on !== false; scene.add(im); cell.near.push(im);
      im.userData.all = im.instanceMatrix.array.slice(); im.userData.ball = Float32Array.from(list.flatMap((s) => [s.x, s.y + s.h / 2, s.z, Math.hypot(s.w, s.h, s.d) / 2])); MODEL_IMS.push(im); if (!rich) modelDetail(false);
    });
    for (const s of list) if (s.y - s.lo > 0.3) { const f = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.y - s.lo + 0.3, s.d), new THREE.MeshStandardMaterial({ color: '#8a8580', roughness: 0.9 })); f.position.set(s.x, (s.y + s.lo - 0.3) / 2, s.z); f.rotation.y = s.rot; scene.add(f); cell.near.push(f); } // 비탈 밑 받침
  }
}

/** 단면을 선을 따라 늘인 띠. line: {x,y,z,nx,nz} 배열, sec: [옆, 위] 배열 */
export function sweep(line, sec, inside = false) {
  const pos = [], uv = [], idx = [], S = sec.length; let d = 0;
  line.forEach((p, k) => { if (k) d += Math.hypot(p.x - line[k - 1].x, p.z - line[k - 1].z); for (const [l, h] of sec) { pos.push(p.x + p.nx * l, p.y + h, p.z + p.nz * l); uv.push(d, h); } if (k) for (let q = 0; q < S - 1; q++) { const a = (k - 1) * S + q, b = a + S; inside ? idx.push(a, a + 1, b, a + 1, b + 1, b) : idx.push(a, b, a + 1, a + 1, b, b + 1); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const o = g.toNonIndexed(); o.computeVertexNormals(); return o;
}
export const beam = (a, b, r, n = 4, r2 = r) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), g = new THREE.CylinderGeometry(r2, r, l, n); g.translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize())).translate(...a); return g; };

/** 주행로의 다리 몸체와 교각, 이웃 다리, 사장교 탑과 줄, 통영대교 아치 */
export function buildBridges(scene, world, K, flush) {
  const { map } = world, p = world.paths[0], L = (i) => ({ x: p.x[i], y: p.y[i], z: p.z[i], nx: p.nx[i], nz: p.nz[i] }), Y = (i) => Math.atan2(p.tx[i], p.tz[i]), runs = [];
  for (let i = 0; i < p.n; i++) if (p.kind?.[i] === 1) { const a = i; while (i < p.n && p.kind[i] === 1) i++; runs.push([a, i - 1]); }
  const idle = { x: 0, y: 0, z: 0 }; K.m.identity();
  const pier = (i, w = 5) => { const q = L(i), g = world.heightAt(q.x, q.z) - 1.5, h = q.y - 2.2 - g; if (h < 2.5 || map.street(q.x, q.z) < 1.5) return; K.at(q.x, g, q.z, Y(i)); K.box('conc', 13, 1.6, 2.6, 0, h - 1.6, 0); K.box('conc', w, h - 1.4, 2.2); if (world.shore(q.x, q.z) < 0) K.box('conc', w + 4, Math.max(1, map.sea + 1.3 - g), 5.5); };
  const towers = [...(map.spots.two || []).map((s) => [...s, 2]), ...(map.spots.three || []).map((s) => [...s, 3])].map(([x, z, t]) => { let b = 0, d = 1e9; for (let i = 0; i < p.n; i++) { const e = Math.hypot(p.x[i] - x, p.z[i] - z); if (e < d) (d = e), (b = i); } return { i: b, t }; });
  for (const [a, b] of runs) {
    const line = []; for (let i = Math.max(0, a - 1); i <= Math.min(p.n - 1, b + 1); i++) line.push(L(i));
    for (let k = 0; k < line.length - 1; k += 200) { K.m.identity(); K.add('conc', sweep(line.slice(k, k + 201), [[-9.5, 0.02], [-9.6, 0.02], [-9.6, -0.55], [-7.4, -0.9], [-4.6, -2.4], [4.6, -2.4], [7.4, -0.9], [9.6, -0.55], [9.6, 0.02], [9.5, 0.02]], true)); }
    const T = towers.filter((t) => t.i > a && t.i < b);
    let arch = null;
    if (map.id === 'tongyeong' && b - a > 200) { let s = 0, best = [0, 0]; for (let i = a; i <= b + 1; i++) if (i <= b && world.shore(p.x[i], p.z[i]) < 0) s++; else { if (s > best[0]) best = [s, i - s / 2]; s = 0; } arch = [Math.round(best[1]) - 36, Math.round(best[1]) + 36]; }
    for (let i = a + 12; i < b - 6; i += 22) if (!T.some((t) => Math.abs(t.i - i) < 78) && !(arch && i > arch[0] - 4 && i < arch[1] + 4)) pier(i);
    for (const t of T) {
      const q = L(t.i), g = world.heightAt(q.x, q.z) - 2, up = t.t === 2 ? 78 : 54, dk = q.y - g, top = dk + up, gap = Math.min(...T.filter((o) => o !== t).map((o) => Math.abs(o.i - t.i))) * p.ds;
      K.at(q.x, g, q.z, Y(t.i)); K.box('conc', 34, map.sea + 2 - g, 16); // 바닷속 기초
      for (const s of [-1, 1]) { K.add('pylon', beam([s * 9, Math.max(0, map.sea + 1 - g), 0], [s * 13, dk - 2, 0], 2.6, 4, 2.1).clone()); K.add('pylon', beam([s * 13, dk - 2.4, 0], [s * 2.2, top, 0], 2.1, 4, 1.3)); }
      K.box('pylon', 25, 2.4, 3, 0, dk - 5, 0); K.box('pylon', 7.5, 2, 2.4, 0, dk + up * 0.72, 0); K.box('pylon', 5.4, up * 0.16, 2.2, 0, top - up * 0.14, 0); K.solid(-12.6, 0, 2.4).solid(12.6, 0, 2.4);
      const n = Math.floor(gap / 2 / 12);
      for (const dir of [-1, 1]) for (let k = 1; k <= n; k++) { const i = Math.round(t.i + (dir * k * 12) / p.ds); if (i < a || i > b) continue; const e = L(i), hy = q.y + up * (0.62 + 0.34 * (k / n)); for (const s of [-1, 1]) { K.m.identity(); const f = (1 - (hy - q.y) / up) * 10.8 + 1.6; K.add('cable', beam([e.x + e.nx * s * 9.6, e.y, e.z + e.nz * s * 9.6], [q.x + q.nx * s * f, hy, q.z + q.nz * s * f], 0.13, 3)); } }
    }
    if (arch) {
      const [A, Z] = arch, h = (t) => -7 + 31 * (1 - (2 * t - 1) ** 2), pt = (i, s, o = 0) => { const q = L(i), t = (i - A) / (Z - A); return [q.x + q.nx * s * 10.2, q.y + h(t) + o * (0.7 + 0.6 * Math.abs(2 * t - 1)), q.z + q.nz * s * 10.2]; };
      K.m.identity();
      for (const s of [-1, 1]) for (let i = A; i < Z; i += 3) { const j = Math.min(Z, i + 3); K.add('arch', beam(pt(i, s, 2.6), pt(j, s, 2.6), 0.5, 6)); K.add('arch', beam(pt(i, s), pt(j, s), 0.5, 6)); K.add('arch', beam(pt(i, s), pt(j, s, 2.6), 0.22, 4)); K.add('arch', beam(pt(i, s), pt(i, s, 2.6), 0.22, 4)); const t = (i - A) / (Z - A), q = L(i); if (h(t) > 1.5) K.add('cable', beam([q.x + q.nx * s * 10.2, q.y - 0.4, q.z + q.nz * s * 10.2], pt(i, s), 0.1, 4)); }
      for (let i = A; i <= Z; i += 6) if (h((i - A) / (Z - A)) > 6.8) { K.add('arch', beam(pt(i, -1, 2.6), pt(i, 1, 2.6), 0.28, 6)); if (i + 6 <= Z && h((i + 6 - A) / (Z - A)) > 6.8) { K.add('arch', beam(pt(i, -1, 2.6), pt(i + 6, 1, 2.6), 0.18, 4)); K.add('arch', beam(pt(i, 1, 2.6), pt(i + 6, -1, 2.6), 0.18, 4)); } }
      for (const i of [A, Z]) { pier(i, 12); }
    }
    flush();
  }
  // 이웃 다리
  for (const s of map.spans) {
    const P = []; for (let i = 0; i < s.p.length; i += 2) P.push([s.p[i], s.p[i + 1]]);
    let len = 0; const cum = [0]; for (let i = 1; i < P.length; i++) cum.push((len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))); if (len < 16) continue;
    const wide = Math.max(8, s.w), n = Math.ceil(len / 8), g = (q) => Math.max(world.heightAt(...q), map.sea + 1.5), high = /고속|국도/.test(s.name), ya = g(P[0]) + (high ? 7 : 0.2), yb = g(P.at(-1)) + (high ? 7 : 0.2), big = /거가|거제대교|충무/.test(s.name) ? 11 : len > 60 ? 5 : 0.8, line = [];
    for (let k = 0; k <= n; k++) { const d = (len * k) / n; let j = 1; while (j < P.length - 1 && cum[j] < d) j++; const a = P[j - 1], b = P[j], t = (d - cum[j - 1]) / (cum[j] - cum[j - 1] || 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = k / n; line.push({ x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), y: lerp(ya, yb, u) + big * Math.sin(Math.PI * u) ** 0.8, nx: -(b[1] - a[1]) / l, nz: (b[0] - a[0]) / l }); }
    const bad = line.some((q) => { const m = world.near(q.x, q.z, idle); return m.road && Math.abs(m.lat) < 12 + wide / 2 && Math.abs(q.y - m.y) < 7; }); if (bad) { if (!high) continue; for (const q of line) { const m = world.near(q.x, q.z, idle); if (m.road && q.y - m.y < 7) q.y = m.y + 7.5; } }
    const w = wide / 2; K.m.identity(); K.add('conc', sweep(line, [[-w, 1], [-w - 0.3, 1], [-w - 0.3, -0.6], [-w * 0.6, -1.8], [w * 0.6, -1.8], [w + 0.3, -0.6], [w + 0.3, 1], [w, 1], [w, 0], [w, 0]], true)); K.add('asph', sweep(line, [[-w, 1], [-w, 0], [w, 0]]));
    for (let k = 2; k < line.length - 1; k += 4) { const q = line[k], y = world.heightAt(q.x, q.z) - 1.5; if (q.y - y < 4 || world.roadDist(q.x, q.z) < 13) continue; K.at(q.x, y, q.z, Math.atan2(-q.nz, q.nx) ); K.box('conc', w * 0.9, q.y - 1.6 - y, 1.8); }
  }
  flush();
}

/** 굴: 안쪽 벽과 불빛, 어귀의 옹벽 */
export function buildTunnels(scene, world, K) {
  const p = world.paths[0]; if (!world.portals.length) return;
  const sec = [[-9.45, -0.6], [-9.45, 2.4]]; for (let i = 1; i < 12; i++) { const a = Math.PI - (Math.PI * i) / 12; sec.push([Math.cos(a) * 9.45, 2.4 + Math.sin(a) * 5]); } sec.push([9.45, 2.4], [9.45, -0.6]);
  const m = mat({ roughness: 0.6, side: THREE.DoubleSide }, {
    vh: 'varying vec2 vT;', v: 'vT = uv;', fh: 'varying vec2 vT; vec3 gT; float gL;',
    color: /* glsl */ `float n = texture2D(uNoise, vT * .13).g, f = smoothstep(120., 20., length(vViewPosition)), tile = max(smoothstep(.46, .5, abs(fract(vT.x / 2.4) - .5)), smoothstep(.45, .5, abs(fract(vT.y / .8) - .5))) * f;
      vec3 c = vT.y < 3.2 ? vec3(.62, .62, .58) * (1. - .25 * tile) : vec3(.3, .29, .28) * (.7 + .6 * n); c = mix(c, vec3(.1, .25, .42), smoothstep(.1, .06, abs(vT.y - 3.3)));
      gL = step(abs(vT.y - 6.1), .13) * step(abs(fract(vT.x / 12.) - .5), .17); float seg = (fract(vT.x / 12.) - .5) * 12.;
      gT = c * vec3(1., .9, .72) * (.42 + .75 * exp(-seg * seg / 9.) * smoothstep(0., 6., vT.y)); diffuseColor.rgb = c * .06;`,
    emis: 'totalEmissiveRadiance += gT * .95 + vec3(1., .86, .6) * gL * 5.;',
  });
  for (let i = 0; i < p.n; i++) if (p.kind[i] === 2) {
    let b = i; while (b < p.n && p.kind[b] === 2) b++; const A = Math.max(0, i - 5), Z = Math.min(p.n - 1, b + 4), line = [];
    for (let k = A; k <= Z; k++) line.push({ x: p.x[k], y: p.y[k], z: p.z[k], nx: p.nx[k], nz: p.nz[k] });
    for (let k = 0; k < line.length - 1; k += 120) { const g = sweep(line.slice(k, k + 121), sec, true), uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setX(q, uv.getX(q) + (A + k) * p.ds); const t = new THREE.Mesh(g, m); t.castShadow = t.receiveShadow = true; scene.add(t); }
    i = b;
  }
  for (const q of world.portals) {
    const i = p.at(q.i - q.s * 5), s = new THREE.Shape([[-15, -3], [15, -3], [15, 8.6], [11, 10.6], [-11, 10.6], [-15, 8.6]].map((a) => new THREE.Vector2(...a))); s.holes.push(new THREE.Path([...sec].reverse().map((a) => new THREE.Vector2(a[0] * 1.035, a[1] > 2.4 ? a[1] + 0.3 : a[1]))));
    K.at(p.x[i], p.y[i], p.z[i], Math.atan2(p.tx[i] * q.s, p.tz[i] * q.s)); K.add('conc', new THREE.ExtrudeGeometry(s, { depth: 11, bevelEnabled: false, curveSegments: 4 })); K.box('conc', 24, 0.9, 1, 0, 8.6, -0.5);
  }
}

/** 전봇대와 전선: 로드뷰에서 본 한국 시내·시골길의 콘크리트 전주와 처진 전선. 다리·굴 위에는 세우지 않음 */
export function buildPoles(scene, world) {
  const { map } = world, r = rng(23), GAP = 34, OFF = 9.4, spots = [], wires = [];
  if (map.poles === false) return spots;
  const box = (w, h, d, x, y, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const geo = mergeAll([new THREE.CylinderGeometry(0.13, 0.2, 10.6, 8).translate(0, 5.3, 0), box(0.11, 0.11, 2.3, 0, 9.7, 0), box(0.1, 0.1, 1.5, 0, 8.7, 0), box(0.16, 0.5, 0.16, 0, 10.5, 0), ...[[-1.05, 9.78], [-0.55, 9.78], [0.55, 9.78], [1.05, 9.78], [-0.7, 8.78], [0.7, 8.78]].map(([x, y]) => new THREE.CylinderGeometry(0.05, 0.07, 0.2, 6).translate(0, y + 0.1, x)), box(0.34, 0.42, 0.22, 0, 5.9, 0.22)]); // 애자와 통신함
  const can = new THREE.CylinderGeometry(0.26, 0.26, 0.9, 10).translate(0.36, 7.6, 0);
  // 전선이 걸리는 곳(전봇대 기준): 위 가로대 양 끝과 가운데, 아래 가로대 양 끝, 통신선 두 가닥
  const HOOK = [[-1.05, 9.78], [1.05, 9.78], [0, 10.72], [-0.7, 8.78], [0.7, 8.78], [0.2, 6.5], [-0.2, 6.2], [0.28, 5.95], [0.05, 5.7], [-0.3, 5.45]];
  for (const rd of world.roads) {
    const p = rd.path, sg = rd.from % 2 ? -1 : 1; let prev = null;
    for (let s = rd.from * p.ds + 7; s < rd.to * p.ds; s += GAP) {
      const i = p.at(Math.round(s / p.ds)), x = p.x[i] + p.nx[i] * sg * OFF, z = p.z[i] + p.nz[i] * sg * OFF;
      const ok = !p.kind?.[i] && world.roadDist(x, z) > 7.4 && (!map.shore || map.shore(x, z) > 1.5) && !(map.busy && map.busy(x, z));
      if (!ok) { prev = null; continue; }
      const y = world.ground(x, z, world.near(x, z, {})), q = { x, y, z, nx: p.nx[i], nz: p.nz[i], a: Math.atan2(p.nx[i], p.nz[i]), t: r() < 0.22 };
      spots.push(q);
      if (prev && Math.hypot(prev.x - x, prev.z - z) < GAP * 1.6) wires.push([prev, q]);
      prev = q;
    }
  }
  const W = [], hook = (q, h) => [q.x + q.nx * h[0], q.y + h[1], q.z + q.nz * h[0]];
  for (const [a, b] of wires) for (const h of HOOK) {
    const A = hook(a, h), B = hook(b, h), sag = 0.35 + Math.hypot(A[0] - B[0], A[2] - B[2]) * 0.012 + (h[1] < 7 ? r() * 0.55 : 0); // 통신선은 제각각 처짐
    for (let k = 0; k < 8; k++) for (const t of [k / 8, (k + 1) / 8]) W.push(lerp(A[0], B[0], t), lerp(A[1], B[1], t) - sag * 4 * t * (1 - t), lerp(A[2], B[2], t));
  }
  for (const q of spots) { const L = map.houses.filter((h) => h.lv < 6 && Math.hypot(h.x - q.x, h.z - q.z) < h.r + 16).slice(0, 3); for (const h of L) { let bd = 1e9, c = null; for (const g of h.p) { const d = Math.hypot(g[0] - q.x, g[1] - q.z); if (d < bd) (bd = d), (c = g); } if (bd > 22 || world.roadDist((c[0] + q.x) / 2, (c[1] + q.z) / 2) < 8) continue; const A = [q.x, q.y + 7.2, q.z], B = [c[0], world.heightAt(c[0], c[1]) + Math.min(6.2, h.lv * 3), c[1]]; for (const e of [0, 0.35]) for (let k = 0; k < 5; k++) for (const t of [k / 5, (k + 1) / 5]) W.push(lerp(A[0], B[0], t), lerp(A[1] - e, B[1], t) - (0.5 + e) * 4 * t * (1 - t), lerp(A[2], B[2], t)); } }
  const pm = mat({ color: '#a19f97', roughness: 0.85 }), cm = mat({ color: '#7d8287', roughness: 0.5, metalness: 0.4 }), o = new THREE.Object3D();
  const cells = new Map(); for (const s of spots) { const k = Math.floor(s.x / 600) + ',' + Math.floor(s.z / 600); (cells.get(k) || cells.set(k, []).get(k)).push(s); }
  for (const c of cells.values()) for (const [g, m, L] of [[geo, pm, c], [can, cm, c.filter((s) => s.t)]]) {
    if (!L.length) continue;
    const im = new THREE.InstancedMesh(g, m, L.length);
    L.forEach((s, i) => { o.position.set(s.x, s.y - 0.2, s.z); o.rotation.y = s.a; o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.computeBoundingSphere(); im.castShadow = true; scene.add(im);
  }
  if (W.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(W, 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#1c1e21', transparent: true, opacity: 0.85 })); l.matrixAutoUpdate = false; scene.add(l); }
  return spots;
}
function mergeAll(list) {
  const P = [], N = [], I = []; let o = 0;
  for (const g0 of list) { const g = g0.index ? g0 : g0; const p = g.attributes.position.array, n = g.attributes.normal.array; P.push(...p); N.push(...n); for (const i of g.index.array) I.push(i + o); o += p.length / 3; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

// ---- 실제 가게 간판: 소상공인 상가정보의 상호를, 그 가게가 든 건물의 길 쪽 벽에 층에 맞춰 붙임 ----
const SIGN_C = [
  [['#2b2d33', '#ffffff'], ['#36454f', '#ffffff']],
  [['#b3261e', '#ffffff'], ['#f0b81e', '#2b1a08'], ['#e5572c', '#ffffff'], ['#f2efe6', '#b3261e'], ['#1b1b1b', '#f5d36b']], // 음식
  [['#1c4fa0', '#ffffff'], ['#17693f', '#ffffff'], ['#f2efe6', '#1b1b1b'], ['#0f6f7a', '#ffffff']], // 소매
  [['#17693f', '#ffffff'], ['#f2efe6', '#1c4fa0'], ['#5b2a86', '#ffffff']], // 교육
  [['#f7f7f2', '#17693f'], ['#ffffff', '#1c4fa0']], // 보건의료
  [['#2b2d33', '#f5d36b'], ['#0f6f7a', '#ffffff'], ['#f2efe6', '#5b2a86']], // 수리·개인
  [['#3a1f4f', '#f5d36b'], ['#1c4fa0', '#ffffff']], // 숙박
  [['#0f6f7a', '#ffffff'], ['#1b1b1b', '#ffffff']], // 예술·스포츠
  [['#f2efe6', '#b3261e'], ['#f7f7f2', '#1c4fa0']], // 부동산
  [['#36454f', '#ffffff'], ['#f2efe6', '#1b1b1b']],
  [['#1d3b6e', '#ffffff'], ['#ece8df', '#1d3b6e'], ['#5a3b22', '#f4e8cf']], // 학교·관공서·아파트 이름판
];
const hashS = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
/** 건물 바닥 높이. 길이 둑처럼 높으면 길 쪽 벽 앞 땅에 맞춰 올려 가게 앞이 묻히지 않게 함 */
export const baseY = (world, g) => {
  const ys = g.map((p) => world.heightAt(p[0], p[1])), lo = Math.min(...ys), hi = Math.max(...ys), y = Math.max(lerp(lo, hi, 0.6), hi - 2.4); let cx = 0, cz = 0, b = 45, f = -1e9; for (const p of g) (cx += p[0] / g.length), (cz += p[1] / g.length);
  for (let i = 0; i < g.length; i++) { const p = g[i], q = g[(i + 1) % g.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 2.4) continue; let nx = (q[1] - p[1]) / L, nz = -(q[0] - p[0]) / L; const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2; if (nx * (mx - cx) + nz * (mz - cz) < 0) (nx = -nx), (nz = -nz); const x = mx + nx * 1.2, z = mz + nz * 1.2, d = world.roadDist(x, z); if (d < b) (b = d), (f = world.heightAt(x, z)); }
  return Math.max(y, Math.min(f, y + 2.6)) + 0.12;
};
export function buildSigns(scene, world) {
  const { map } = world, list = [...map.houses, ...(map.hanok || []).map((q) => q.src)].filter((h) => h.shops?.length && world.roadDist(h.x, h.z) < h.r + 70);
  if (!list.length) return 0;
  list.sort((a, b) => world.roadDist(a.x, a.z) - world.roadDist(b.x, b.z));
  const fine = typeof matchMedia !== 'undefined' && !matchMedia('(pointer: coarse)').matches, COLS = fine ? 10 : 8, SW = fine ? 400 : 320, SH = fine ? 72 : 56, MAX = COLS * Math.floor(4096 / SH), slot = new Map(), names = []; let TH = 4096;
  // 벽에 붙는 가로세로 비율마다 따로 그림(글자가 늘어나지 않게). 자리가 모자라면 이미 그린 같은 이름을 씀
  const use = (s, asp) => { const b = s.n + '|' + s.c, k = b + '|' + Math.round(Math.log2(asp) * 2); let v = slot.get(k); if (v !== undefined) return v; if (names.length < MAX) { v = names.push({ ...s, asp }) - 1; slot.set(k, v); if (!slot.has(b)) slot.set(b, v); return v; } return slot.get(b); };
  const P = [], N = [], U = [], near = (x, z) => Math.min(world.roadDist(x, z) - 7.1 - 6, map.street ? map.street(x, z) : 99); // 코스 쪽 벽을 먼저
  const quad = (a, b, y0, y1, nrm, k, dp = 0.16) => { // a→b는 보는 사람 기준 왼쪽에서 오른쪽
    const u0 = ((k % COLS) * SW + 3) / (COLS * SW), u1 = ((k % COLS + 1) * SW - 3) / (COLS * SW), v1 = 1 - (Math.floor(k / COLS) * SH + 2) / TH, v0 = 1 - ((Math.floor(k / COLS) + 1) * SH - 2) / TH;
    const A = [a[0], y0, a[1]], B = [b[0], y0, b[1]], C = [b[0], y1, b[1]], D = [a[0], y1, a[1]];
    const put = (q, n) => q.forEach(([p, uv]) => { P.push(...p); N.push(...n); U.push(...uv); });
    put([[A, [u0, v0]], [B, [u1, v0]], [C, [u1, v1]], [A, [u0, v0]], [C, [u1, v1]], [D, [u0, v1]]], [nrm[0], 0, nrm[1]]);
    if (!dp) return; // 두께: 밑면과 양옆(테두리 색)
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], bk = (p) => [p[0] - nrm[0] * dp, p[1], p[2] - nrm[1] * dp], e = [u0, v0], side = (p, q, n) => put([[bk(p), e], [p, e], [q, e], [bk(p), e], [q, e], [bk(q), e]], n);
    side(A, D, [-t[0], 0, -t[1]]); side(C, B, [t[0], 0, t[1]]); side(B, A, [0, -1, 0]); side(D, C, [0, 1, 0]);
  };
  let made = 0;
  for (const h of list) {
    const g = h.p; let best = null;
    for (let i = 0; i < g.length; i++) {
      const a = g[i], b = g[(i + 1) % g.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 2.4) continue;
      let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (nx * (mx - h.x) + nz * (mz - h.z) < 0) (nx = -nx), (nz = -nz);
      const sc = near(mx + nx * 2, mz + nz * 2) - (near(mx, mz) - near(mx + nx * 2, mz + nz * 2) > 0.5 ? 3 : 0) - Math.min(L, 12) * 0.15;
      if (!best || sc < best.sc) best = { sc, a, b, L, nx, nz };
    }
    if (h._front) best = { ...h._front, sc: 0 }; // 모델로 바꾼 건물: 모델 앞면
    if (!best) continue;
    const { L, nx, nz } = best, rx = nz, rz = -nx; // 벽을 마주 본 사람의 오른쪽
    let [a, b] = [best.a, best.b]; if ((b[0] - a[0]) * rx + (b[1] - a[1]) * rz < 0) [a, b] = [b, a];
    const hk = h.kind >= 6, yb = h._front ? h._front.yb : hk ? Math.min(...g.map((p) => world.heightAt(p[0], p[1]))) + 0.1 : baseY(world, g), fh = h.kind === 1 ? 2.9 : 3.4, at = (t, o) => [a[0] + (b[0] - a[0]) * t + nx * o, a[1] + (b[1] - a[1]) * t + nz * o];
    if (h.lv > 1 && h.kind === 2 && L > 5) { // 층마다 든 가게 이름을 쌓은 돌출 간판(양면)
      const T = h.shops.filter((s) => s.c !== 10).slice(0, 7), q = hashS(h.shops[0].n) % 2 ? 0.04 : 0.96;
      if (T.length > 1) T.forEach((s, j) => { const y = yb + fh + 0.55 + j * 0.47, A = at(q, 0.2), B = at(q, 1.75), rt = [rx, rz]; if (y + 0.42 > yb + h.lv * fh + 0.4) return; const k = use(s, 3.7); if (k === undefined) return; const d = 0.11, A1 = [A[0] + rt[0] * d, A[1] + rt[1] * d], B1 = [B[0] + rt[0] * d, B[1] + rt[1] * d], A2 = [A[0] - rt[0] * d, A[1] - rt[1] * d], B2 = [B[0] - rt[0] * d, B[1] - rt[1] * d]; quad(B1, A1, y, y + 0.42, rt, k, 0.22); quad(A2, B2, y, y + 0.42, [-rt[0], -rt[1]], k, 0); });
    }
    const pop = hk ? 0.5 : h.kind === 1 && h.lv > 3 ? 1.38 : 0.24; // 한옥은 처마 끝 바로 밑, 아파트 상가는 발코니보다 앞으로
    const floors = new Map(); for (const s of h.shops) { const f = Math.min(s.f, Math.max(1, h.lv)) * (s.c === 10 ? -1 : 1); (floors.get(f) || floors.set(f, []).get(f)).push(s); }
    for (const [f, F] of floors) {
      if (f < 0) { // 건물 이름판: 한 장, 크게, 그 층 윗부분
        const ww = Math.min(L * 0.7, F[0].n.length * 1.5 + 2, 14), y0 = yb - f * fh - 1.45, k = use(F[0], ww / 1.1); if (k === undefined) continue;
        quad(at(0.5 - ww / 2 / L, 0.2), at(0.5 + ww / 2 / L, 0.2), y0, y0 + 1.1, [nx, nz], k); made++; continue;
      }
      const m = Math.min(F.length, Math.max(1, Math.floor(L / (f === 1 ? 2.2 : 2.8)))), span = f === 1 ? L : L * 0.82, w = span / m, t0 = (L - span) / 2 / L;
      if (hk && f > 1) continue;
      const y0 = f === 1 ? yb + 2.55 : yb + (f - 1) * fh + fh * 0.18, y1 = f === 1 ? yb + 3.4 : y0 + Math.min(0.85, fh * 0.3);
      for (let j = 0; j < m; j++) {
        const ww = Math.min(w - (f === 1 ? 0.08 : 0.3), f === 1 ? 9.5 : 5.5), c = t0 + ((j + 0.5) * w) / L, k = use(F[j], ww / (y1 - y0)); if (k === undefined) continue;
        quad(at(c - ww / 2 / L, pop), at(c + ww / 2 / L, pop), y0, y1, [nx, nz], k); made++;
      }
    }
  }
  // 쓴 만큼만 그림판을 줄임
  { const t = Math.min(4096, 2 ** Math.ceil(Math.log2(Math.ceil(names.length / COLS) * SH))); for (let i = 1; i < U.length; i += 2) U[i] = 1 - (1 - U[i]) * TH / t; TH = t; }
  const tex = canvasTex(COLS * SW, TH, (c) => names.forEach((s, i) => { const P = SIGN_C[s.c] || SIGN_C[0], q = hashS(s.n); drawSign(c, (i % COLS) * SW, Math.floor(i / COLS) * SH, SW, SH, s.n, s.c, P[q % P.length], q, s.asp); })); tex.anisotropy = fine ? 8 : 4;
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.computeBoundingSphere();
  const m = new THREE.Mesh(G, mat({ map: tex, roughness: 0.4 }, { emis: 'totalEmissiveRadiance += diffuseColor.rgb * (.04 + .62 * smoothstep(.12, 1., uNight));' }));
  m.matrixAutoUpdate = false; m.receiveShadow = true; scene.add(m);
  return made;
}

// ---- 신호등: 전국신호등표준데이터의 실제 자리. 차량 신호는 길 위로 뻗은 팔에 가로 등, 보행자 신호는 세로 두 칸 ----
export function buildSignals(scene, world, K) {
  const { map } = world; if (!map.signals?.length) return 0;
  const L = [], A = [], N = [], tmp = {}, put = [], solids = [];
  const lamp = (x, y, z, ry, kind, ph) => { const g = new THREE.CylinderGeometry(0.13, 0.13, 0.05, 14).rotateX(Math.PI / 2).translate(0, 0, -0.02).rotateY(ry).translate(x, y, z).toNonIndexed(); const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { L.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); A.push(kind, ph); } };
  const local = (bx, bz, ry, x, z) => [bx + Math.cos(ry) * x + Math.sin(ry) * z, bz - Math.sin(ry) * x + Math.cos(ry) * z];
  for (const s of map.signals) {
    const n = world.near(s.x, s.z, tmp); if (!n.road) continue;
    const p = n.road.path, i = n.i; if (p.kind?.[i]) continue;
    const sg = n.lat >= 0 ? 1 : -1, ped = s.t === 2, lat = sg * Math.max(Math.abs(n.lat), ped ? 8.6 : 9.2), x = p.x[i] + p.nx[i] * lat, z = p.z[i] + p.nz[i] * lat;
    if (put.some((q) => q[2] === ped && Math.hypot(q[0] - x, q[1] - z) < (ped ? 3 : 6))) continue;
    put.push([x, z, ped]);
    const y = world.heightAt(x, z) - 0.1, ph = ((Math.floor(i / 30) * 0.37) % 1 + 1) % 1;
    if (ped) { // 길 건너편을 봄
      const ry = Math.atan2(sg * p.nx[i], sg * p.nz[i]);
      K.at(x, y, z, ry); K.cyl('metal', 0.09, 0.08, 3.5, 0, 0, 0, 8); K.box('dark', 0.42, 0.86, 0.26, 0, 2.55, -0.18);
      const [lx, lz] = local(x, z, ry, 0, -0.32); lamp(lx, y + 3.17, lz, ry, 4, ph); lamp(lx, y + 2.78, lz, ry, 5, ph);
    } else { // 오는 차를 마주 봄. 팔은 길 가운데 쪽으로
      const ry = Math.atan2(p.tx[i], p.tz[i]) + (sg > 0 ? 0 : Math.PI), arm = Math.max(3.5, Math.abs(lat) - 2.6), nl = s.t === 3 ? 1 : Math.max(2, s.n), hw = nl * 0.42 + 0.26, hx = arm - 0.4 - hw / 2;
      K.at(x, y, z, ry); K.cyl('metal', 0.17, 0.13, 6.7, 0, 0, 0, 10); K.box('metal', arm, 0.2, 0.2, arm / 2, 6.05, 0); K.box('metal', arm * 0.55, 0.08, 0.08, arm * 0.3, 5.75, 0, 0);
      K.box('dark', hw, 0.52, 0.34, hx, 5.55, 0); K.box('dark', hw, 0.06, 0.3, hx, 6.07, -0.22);
      const kinds = s.t === 3 ? [6] : nl === 2 ? [0, 2] : nl === 3 ? [0, 1, 2] : [0, 1, 3, 2];
      kinds.forEach((kd, j) => { const [lx, lz] = local(x, z, ry, hx + hw / 2 - 0.34 - j * 0.42, -0.19); lamp(lx, y + 5.81, lz, ry, kd, ph); });
      solids.push({ x, z, r: 0.5 });
    }
  }
  if (L.length) {
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('aL', new THREE.Float32BufferAttribute(A, 2)); G.computeBoundingSphere();
    // 36초에 한 바퀴: 녹색 → 황색 → 적색. 좌회전 화살표는 녹색 끝 무렵, 보행 녹색은 차량 적색일 때(끝에 깜빡임)
    const m = new THREE.Mesh(G, mat({ roughness: 0.3 }, {
      vh: 'attribute vec2 aL; varying vec2 vL;', v: 'vL = aL;', fh: 'varying vec2 vL; vec3 gLc; float gOn;',
      color: `float k = vL.x, ph = fract(uTime / 36. + vL.y), bl = step(.5, fract(uTime * 1.6));
        gOn = k < .5 ? step(.68, ph) : k < 1.5 ? step(.6, ph) * step(ph, .68) : k < 2.5 ? step(ph, .6) : k < 3.5 ? step(.44, ph) * step(ph, .6) : k < 4.5 ? 1. - step(.7, ph) * step(ph, .97) : k < 5.5 ? step(.7, ph) * step(ph, .97) * (ph > .88 ? bl : 1.) : bl;
        gLc = k < .5 || (k > 3.5 && k < 4.5) ? vec3(1., .09, .04) : k < 1.5 || k > 5.5 ? vec3(1., .6, .04) : vec3(.08, 1., .6);
        diffuseColor.rgb = gLc * (.05 + .12 * gOn);`,
      emis: 'totalEmissiveRadiance += gLc * gOn * 3.5;',
    }));
    m.matrixAutoUpdate = false; scene.add(m);
  }
  return { n: put.length, solids };
}
