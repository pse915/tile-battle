// 달리는 효과: 타이어 연기·흙먼지·불꽃, 바퀴 자국, 추천 주행선
import * as THREE from 'three';

export function buildFx(scene) {
  const N = 260, pos = new Float32Array(N * 3), dat = new Float32Array(N * 4), col = new Float32Array(N * 3), P = Array.from({ length: N }, () => ({ t: 9, l: 1, v: [0, 0, 0] }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.BufferAttribute(dat, 4)); g.setAttribute('aC', new THREE.BufferAttribute(col, 3));
  const u = { uH: { value: 720 }, uL: { value: new THREE.Color(1, 1, 1) } };
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: 'attribute vec4 aD; attribute vec3 aC; varying vec4 vD; varying vec3 vC; uniform float uH; void main(){ vD = aD; vC = aC; vec4 v = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v; /* 땅에 잘린 자국이 안 보이게 깊이만 앞으로 당김 */ if (aD.z < .5) { vec4 w = v; w.xyz *= max(.2, 1. - aD.y * 1.6 / length(v.xyz)); w = projectionMatrix * w; gl_Position.z = w.z / w.w * gl_Position.w; } gl_PointSize = aD.x <= 0. ? 0. : min(aD.y * uH / -v.z, uH * .6); }',
    fragmentShader: 'varying vec4 vD; varying vec3 vC; uniform vec3 uL; void main(){ vec2 p = gl_PointCoord - .5; float c = cos(vD.w), s = sin(vD.w); p = mat2(c, s, -s, c) * p; float d = length(p) * 2.; float a = vD.z > .5 ? smoothstep(1., .0, d) : smoothstep(1., .15, d + .22 * sin(atan(p.y, p.x) * 5. + vD.w * 3.) * d) * vD.x * .42 * smoothstep(.98, .5, gl_PointCoord.y); if (a < .004) discard; gl_FragColor = vec4(vD.z > .5 ? vC * 9. : vC * uL, a); }',
  }));
  pts.frustumCulled = false; pts.renderOrder = 6; scene.add(pts);
  let head = 0;
  // 바퀴 자국
  const S = 900, sp = new Float32Array(S * 12), sa = new Float32Array(S * 4), si = [], last = [null, null];
  for (let i = 0; i < S; i++) si.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('aA', new THREE.BufferAttribute(sa, 1)); sg.setIndex(si);
  const skid = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide, vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(vec3(.008), vA); }' }));
  skid.frustumCulled = false; skid.renderOrder = 1; scene.add(skid);
  let sh = 0;
  return {
    u, pts,
    emit(kind, x, y, z, vx = 0, vy = 0, vz = 0) {
      const i = head++ % N, p = P[i], r = Math.random;
      p.k = kind; p.t = 0; p.l = kind === 'spark' ? 0.35 + r() * 0.3 : kind === 'dust' ? 1.1 : 1.5 + r() * 0.6; p.v = [vx + (r() - 0.5) * (kind === 'spark' ? 5 : 1), vy + r() * (kind === 'spark' ? 4 : 0.8), vz + (r() - 0.5) * (kind === 'spark' ? 5 : 1)];
      p.s = kind === 'spark' ? 0.07 : 0.7; p.r = r() * 6.28; pos.set([x, y, z], i * 3); col.set(kind === 'spark' ? [1, 0.55, 0.15] : kind === 'dust' ? [0.46, 0.38, 0.27] : kind === 'spray' ? [0.78, 0.8, 0.82] : [0.78, 0.78, 0.8], i * 3);
    },
    skid(w, x, y, z, nx, nz, a) {
      const q = last[w];
      if (a <= 0) { last[w] = null; return; }
      const W = 0.11, c = [x - nx * W, y, z - nz * W, x + nx * W, y, z + nz * W];
      if (q) { if ((q.x - x) ** 2 + (q.z - z) ** 2 < 0.16) return; const i = sh++ % S; sp.set(q.c, i * 12); sp.set(c, i * 12 + 6); sa.set([q.a, q.a, a, a], i * 4); sg.attributes.position.needsUpdate = sg.attributes.aA.needsUpdate = true; }
      last[w] = { x, z, c, a };
    },
    clear() { sa.fill(0); sg.attributes.aA.needsUpdate = true; last[0] = last[1] = null; P.forEach((p) => (p.t = 9)); },
    update(dt) {
      for (let i = 0; i < N; i++) {
        const p = P[i];
        if (p.t >= p.l) { dat[i * 4] = 0; continue; }
        p.t += dt; const f = 1 - p.t / p.l, sk = p.k === 'spark';
        if (sk) p.v[1] -= 12 * dt; else for (let k = 0; k < 3; k++) p.v[k] *= 1 - dt * 1.6;
        for (let k = 0; k < 3; k++) pos[i * 3 + k] += p.v[k] * dt;
        dat[i * 4] = Math.max(0, f) * (p.k === 'spray' ? 0.4 : 1); dat[i * 4 + 1] = sk ? p.s : p.s + p.t * (p.k === 'dust' ? 2.6 : 2); dat[i * 4 + 2] = sk ? 1 : 0; dat[i * 4 + 3] = p.r + p.t * 0.6;
      }
      for (const k of ['position', 'aD', 'aC']) g.attributes[k].needsUpdate = true;
    },
  };
}

/** 추천 주행선: 앞쪽 120m만 보이고, 줄여야 할 곳은 노랑→빨강 */
export function buildLine(scene, path, line) {
  const n = path.n - (path.open ? 1 : 0), P = new Float32Array((n + 1) * 6), A = new Float32Array((n + 1) * 6), I = [];
  for (let k = 0; k <= n; k++) {
    const i = k % path.n;
    for (const s of [0, 1]) { const l = line.off[i] + (s ? 0.95 : -0.95), o = (k * 2 + s) * 3; P[o] = path.x[i] + path.nx[i] * l; P[o + 1] = path.y[i] + 0.17; P[o + 2] = path.z[i] + path.nz[i] * l; A[o] = k * path.ds; A[o + 1] = line.cap[i]; A[o + 2] = s; }
    if (k < n) I.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aL', new THREE.BufferAttribute(A, 3)); g.setIndex(I);
  const u = { uR: { value: 0 }, uS: { value: 0 }, uV: { value: 0 }, uT: { value: path.open ? 0 : path.length } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: 'attribute vec3 aL; varying vec3 vL; void main(){ vL = aL; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vL; uniform float uS, uV, uT, uR; void main(){ float d = vL.x - uS; if (uT > 0.) d = mod(d + uT * .5, uT) - uT * .5; float a = smoothstep(6., 16., d) * smoothstep(130., 60., d);
      float k = abs(vL.z - .5) * 2.;
      if (uR > .5) a = smoothstep(2.6, 5., d) * smoothstep(105., 30., d) * smoothstep(1., .82, k) * (.5 + .22 * smoothstep(.55, .9, k)); // 리얼리티 뷰: 매끈한 파란 길
      else { k /= .44; a *= step(.42, fract(vL.x / 3.4 + k * .3)) * smoothstep(1., .75, k) * .8; } if (a < .01) discard;
      float can = sqrt(vL.y * vL.y + 2. * 9. * max(d - 8., 0.)); float o = smoothstep(-.06, .12, uV / can - 1.);
      vec3 c = mix(uR > .5 ? vec3(.03, .2, 1.) : vec3(.05, .75, .5), vec3(1., .62, .05), smoothstep(0., .45, o)); c = mix(c, vec3(1., .06, .03), smoothstep(.45, 1., o)); gl_FragColor = vec4(c * 1.3, a); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 2; scene.add(m);
  return { m, set(s, v, real) { u.uR.value = real ? 1 : 0; u.uS.value = s; u.uV.value = v; }, dispose() { scene.remove(m); g.dispose(); m.material.dispose(); } };
}
