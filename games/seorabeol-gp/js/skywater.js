// 하늘(구름·해·달·별)과 물(호수·연못·강, 거울 반사)
import * as THREE from 'three';
import { G, SKY, FOG } from './gfx.js';

export function buildSky(scene, renderer) {
  const mk = (disc) => new THREE.ShaderMaterial({
    uniforms: { ...G }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.)).xyww; }', // 가장 먼 깊이: 맨 나중에 빈 곳만 칠함
    fragmentShader: `varying vec3 vD; ${SKY}
      void main(){ vec3 d = normalize(vD); vec3 c = skyFull(normalize(vec3(d.x, max(d.y, .001), d.z)), ${disc}.);
        ${disc ? '' : 'c = mix(vec3(dot(c, vec3(.3, .55, .15))), c, .5); c = mix(c, uHor * vec3(.3, .28, .22), smoothstep(.02, -.15, d.y));'} gl_FragColor = vec4(c, 1.); }`,
  });
  const g = new THREE.SphereGeometry(50, 32, 20);
  const sky = new THREE.Mesh(g, mk(1));
  sky.frustumCulled = false; sky.renderOrder = 9; scene.add(sky);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(g, mk(0)));
  const pm = new THREE.PMREMGenerator(renderer);
  let old = null;
  return {
    sky,
    /** 시간이 바뀌면 하늘을 반사용 환경 무늬로 다시 구움 */
    refresh() {
      const t = pm.fromScene(envScene, 0, 0.1, 100);
      scene.environment = t.texture;
      old?.dispose();
      old = t;
    },
  };
}

export function buildWater(scene, world) {
  const rt = new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType });
  const U = { uRefl: { value: rt.texture }, uReflOn: { value: 0 }, uReflY: { value: 0 }, uPV: { value: new THREE.Matrix4() } };
  const m = new THREE.ShaderMaterial({
    uniforms: { ...G, ...U }, transparent: true,
    vertexShader: 'attribute float aDepth; varying float vD; varying vec3 vP; void main(){ vD = aDepth; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying float vD; varying vec3 vP; uniform sampler2D uRefl; uniform float uReflOn, uReflY; uniform mat4 uPV;
      ${SKY} ${FOG}
      void main(){
        if (vD <= 0.) discard;
        vec3 v = vP - cameraPosition; float dist = length(v); vec3 d = v / dist;
        vec2 p = vP.xz; float t = uTime;
        vec4 a = texture2D(uNoise, p * .021 + vec2(t * .006, t * .003)), b = texture2D(uNoise, p * .057 - vec2(t * .009, -t * .005)), c = texture2D(uNoise, p * .19 + vec2(-t * .012, t * .016));
        vec2 s = (vec2(a.r, a.g) + vec2(b.g, b.r) * .8 + vec2(c.r, c.g) * .5 - vec2(1.12)) * mix(.2, .05, smoothstep(40., 500., dist));
        vec3 n = normalize(vec3(s.x, 1., s.y));
        vec3 r = reflect(d, n); r.y = abs(r.y) + .01; r = normalize(r);
        vec3 sky = skyBase(r);
        if (uReflOn > .5 && abs(vP.y - uReflY) < .5) {
          vec4 q = uPV * vec4(vP, 1.);
          sky = mix(sky, texture2D(uRefl, clamp(q.xy / q.w * .5 + .5 + s * vec2(.16, .22), .002, .998)).rgb, .92);
        }
        float f = .03 + .97 * pow(1. - max(dot(-d, n), 0.), 4.2);
        vec3 deep = mix(vec3(.05, .085, .07), vec3(.012, .045, .055), smoothstep(0., 4., vD)) * mix(1., .12, uNight) * (uHor * .7 + .25);
        vec3 col = mix(deep, sky, f);
        col += uSunCol * pow(max(dot(r, uSun), 0.), 420.) * 9. * (1. - uNight * .5);
        col += uSunCol * smoothstep(.45, 0., vD) * .12 * (.4 + c.r) * (1. - uNight * .9);
        gl_FragColor = vec4(applyFog(col, v), smoothstep(0., .5, vD) * .4 + .58);
      }`,
  });
  const meshes = [];
  /** 점이 다각형 안에 있는지, 아니면 바깥으로 얼마나 떨어졌는지(m) */
  const outside = (P, x, z) => { let ins = false, d = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, az] = P[i], [bx, bz] = P[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) ins = !ins; const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); } return ins ? 0 : d; };
  const add = (y, xa, za, xb, zb, st, sea, poly, lim) => {
    const nx = Math.ceil((xb - xa) / st), nz = Math.ceil((zb - za) / st), pos = [], dep = [], idx = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = xa + i * st, z = za + j * st; pos.push(x, y, z); let dp = y - world.heightAt(x, z) + (sea ? 0.7 : 0); if (lim && (x < lim[0] || z < lim[1] || x > lim[2] || z > lim[3])) dp = -1; else if (poly && dp > 0) dp = Math.min(dp, 1.5 - outside(poly, x, z)); dep.push(dp); } // 호수는 호수 모양 안에만, 지도 밖엔 물 없음
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const q = j * (nx + 1) + i, r = q + nx + 1;
      if (Math.max(dep[q], dep[q + 1], dep[r], dep[r + 1]) > 0) idx.push(q, r, q + 1, q + 1, r, r + 1);
    }
    // 130칸씩 묶은 구역마다 따로 그려, 화면 밖 물은 건너뜀(정점은 함께 씀)
    const w = new THREE.Object3D(), B = 130, tiles = new Map(), pa = new THREE.Float32BufferAttribute(pos, 3), da = new THREE.Float32BufferAttribute(dep, 1);
    for (let i = 0; i < idx.length; i += 6) { const q = idx[i], k = Math.floor((q % (nx + 1)) / B) + Math.floor(q / (nx + 1) / B) * 4096, t = tiles.get(k) || tiles.set(k, []).get(k); for (let j = 0; j < 6; j++) t.push(idx[i + j]); }
    for (const [k, ix] of tiles) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', pa); g.setAttribute('aDepth', da); g.setIndex(ix);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(xa + ((k % 4096) + 0.5) * B * st, y, za + (Math.floor(k / 4096) + 0.5) * B * st), B * st * 0.71 + 1);
      const q = new THREE.Mesh(g, m); q.renderOrder = 3; q.matrixAutoUpdate = false; w.add(q);
    }
    scene.add(w); meshes.push({ w, y, box: [xa, za, xb, zb], sea });
    if (!sea) return;
    // 지도 바깥 바다
    const R = 12000, o = [], ix = []; for (const [a, b, c, d] of [[xa - R, za - R, xb + R, za], [xa - R, zb, xb + R, zb + R], [xa - R, za, xa, zb], [xb, za, xb + R, zb]]) { const q = o.length / 3; o.push(a, y, b, c, y, b, a, y, d, c, y, d); ix.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    const G2 = new THREE.BufferGeometry(); G2.setAttribute('position', new THREE.Float32BufferAttribute(o, 3)); G2.setAttribute('aDepth', new THREE.Float32BufferAttribute(new Float32Array(o.length / 3).fill(20), 1)); G2.setIndex(ix);
    const w2 = new THREE.Mesh(G2, m); w2.frustumCulled = false; w2.renderOrder = 3; scene.add(w2); meshes.push({ w: w2, y, box: [1e9, 1e9, 1e9, 1e9] });
  };
  for (const q of world.map.waters) add(q.y, ...q.box, q.st, q.sea, q.poly, q.lim);
  // 비탈을 따라 흐르는 시내
  for (const r of world.map.rivers || []) {
    const pos = [], dep = [], idx = []; let low = 1e9, up = world.map.inland || (r.p[0] && world.map.demAt(...r.p[0]) > world.map.demAt(...r.p.at(-1))), L = []; // 내륙은 OSM이 그린 방향(물이 흐르는 쪽)을 믿음
    for (let i = 1; i < r.p.length; i++) { const [a, b] = [r.p[i - 1], r.p[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8)); for (let k = 0; k < n; k++) L.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }
    if (!up) L.reverse();
    L.forEach((p, i) => { const q = L[Math.min(L.length - 1, i + 1)], o = L[Math.max(0, i - 1)], l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1, nx = (-(q[1] - o[1]) / l) * r.w * 0.62, nz = ((q[0] - o[0]) / l) * r.w * 0.62; low = Math.min(low, Math.max(world.map.sea - 0.2, world.heightAt(...p) + 0.9)); pos.push(p[0] - nx, low, p[1] - nz, p[0] + nx, low, p[1] + nz); dep.push(0.9, 0.9); if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1)); g.setIndex(idx); const w = new THREE.Mesh(g, m); m.side = THREE.DoubleSide; w.renderOrder = 3; scene.add(w);
  }

  const cam = new THREE.PerspectiveCamera(), plane = new THREE.Plane(), v4 = new THREE.Vector4(), q4 = new THREE.Vector4();
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), pt = new THREE.Vector3();
  return {
    /** 가까운 물 하나만 거울처럼 비춤 */
    reflect(renderer, sc, main, hide) {
      let best = null, bd = 260;
      const c = main.position;
      for (const q of meshes) {
        const d = q.sea ? Math.max(0, world.shore(c.x, c.z)) * 4.4 + Math.max(0, c.y - q.y - 60) * 3 : Math.hypot(Math.max(q.box[0] - c.x, 0, c.x - q.box[2]), Math.max(q.box[1] - c.z, 0, c.z - q.box[3])) + Math.max(0, c.y - q.y - 40) * 3;
        if (d < bd) (bd = d), (best = q);
      }
      U.uReflOn.value = 0;
      if (!best || c.y < best.y) return;
      pos.copy(c); look.set(0, 0, -1).transformDirection(main.matrixWorld).add(pos);
      pos.y = 2 * best.y - pos.y; look.y = 2 * best.y - look.y;
      cam.position.copy(pos); cam.up.copy(up); cam.lookAt(look); cam.updateMatrixWorld();
      cam.projectionMatrix.copy(main.projectionMatrix);
      // 물 아래는 잘라냄 (비스듬한 앞 평면)
      plane.setFromNormalAndCoplanarPoint(up, pt.set(0, best.y - 0.05, 0)).applyMatrix4(cam.matrixWorldInverse);
      v4.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const P = cam.projectionMatrix.elements;
      q4.set((Math.sign(v4.x) + P[8]) / P[0], (Math.sign(v4.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
      v4.multiplyScalar(2 / v4.dot(q4));
      P[2] = v4.x; P[6] = v4.y; P[10] = v4.z + 1; P[14] = v4.w;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      U.uPV.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const vis = hide.map((o) => o.visible), sh = renderer.shadowMap.autoUpdate;
      hide.forEach((o) => (o.visible = false)); meshes.forEach((o) => (o.w.visible = false));
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = sh;
      hide.forEach((o, i) => (o.visible = vis[i])); meshes.forEach((o) => (o.w.visible = true));
      U.uReflY.value = best.y; U.uReflOn.value = 1;
    },
    off() { U.uReflOn.value = 0; },
    dispose() { rt.dispose(); },
  };
}
