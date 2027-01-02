// 후처리: 빛 번짐, 속도감 흐림, 햇살, 필름 톤. 패스 수를 줄여 내장 그래픽에서도 돌게 함
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

export class Post {
  constructor(renderer) {
    this.r = renderer; this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    this.q = new THREE.Mesh(tri); this.q.frustumCulled = false; this.scene.add(this.q);
    const M = (u, fs) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: 'varying vec2 vUv;' + fs, depthTest: false, depthWrite: false });
    this.down = M({ t: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float cut;
      // 일부 그래픽 칩에서 생기는 깨진 값(NaN·무한)이 빛 번짐에 퍼져 하얀 점이 되지 않게 0으로
      vec3 ok(vec3 c){ return (any(isnan(c)) || any(isinf(c))) ? vec3(0.) : clamp(c, 0., 40.); }
      vec3 g(vec2 o){ return ok(texture2D(t, vUv + o * px).rgb); }
      void main(){ vec3 c = g(vec2(0.)) * 4. + g(vec2(1., 1.)) + g(vec2(-1., 1.)) + g(vec2(1., -1.)) + g(vec2(-1., -1.)); c /= 8.;
        if (cut > 0.) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(cut, cut * 2.4, l); } gl_FragColor = vec4(c, 1.); }`);
    this.up = M({ t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t, b; uniform vec2 px;
      void main(){ vec3 c = vec3(0.); c += texture2D(t, vUv + vec2(px.x, 0.)).rgb + texture2D(t, vUv - vec2(px.x, 0.)).rgb + texture2D(t, vUv + vec2(0., px.y)).rgb + texture2D(t, vUv - vec2(0., px.y)).rgb;
        c += (texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb) * .5;
        gl_FragColor = vec4(c / 6. * .8 + texture2D(b, vUv).rgb, 1.); }`);
    this.u = { t: { value: null }, b: { value: null }, d: { value: null }, exp: { value: 1 }, bloom: { value: 0.16 }, blur: { value: 0 }, vp: { value: new THREE.Vector2(0.5, 0.5) }, sun: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() }, time: { value: 0 }, nf: { value: new THREE.Vector2(0.1, 1e4) }, px: { value: new THREE.Vector2() }, fade: { value: 0 }, aa: { value: 1 }, warm: { value: new THREE.Vector3(1, 1, 1) }, ao: { value: null }, aoOn: { value: 0 }, apx: { value: new THREE.Vector2() } };
    this.fin = M(this.u, `uniform sampler2D t, b, d, ao; uniform vec2 apx; uniform float aoOn, exp, bloom, blur, time, fade, aa; uniform vec2 vp, nf, px; uniform vec3 sun, sunC, warm;
      float dist(vec2 u){ float z = texture2D(d, u).r; return nf.x * nf.y / (nf.y - z * (nf.y - nf.x)); }
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      vec3 tx(vec2 u){ vec3 c = texture2D(t, u).rgb; return (any(isnan(c)) || any(isinf(c))) ? vec3(0.) : max(c, 0.); } // 깨진 값(NaN) 막기
      float lu(vec3 c){ return dot(min(c, vec3(1.)), vec3(.3, .59, .11)); }
      void main(){
        vec3 c = tx(vUv);
        if (aa > .5) { // 값싼 계단 줄이기
          // FXAA: 밝기가 꺾이는 방향을 찾아 그 선을 따라 섞음
          float l1 = lu(tx(vUv + px * vec2(-1., -1.))), l2 = lu(tx(vUv + px * vec2(1., -1.))), l3 = lu(tx(vUv + px * vec2(-1., 1.))), l4 = lu(tx(vUv + px)), l0 = lu(c), mn = min(l0, min(min(l1, l2), min(l3, l4))), mx = max(l0, max(max(l1, l2), max(l3, l4)));
          if ((mx - mn) * exp > .03) {
            vec2 dr = vec2(l3 + l4 - l1 - l2, l1 + l3 - l2 - l4); dr = clamp(dr / (min(abs(dr.x), abs(dr.y)) + max((l1 + l2 + l3 + l4) * .03, .008)), -6., 6.) * px;
            vec3 A = .5 * (tx(vUv - dr / 6.) + tx(vUv + dr / 6.)), B = A * .5 + .25 * (tx(vUv - dr * .5) + tx(vUv + dr * .5)); float lb = lu(B);
            c = lb < mn || lb > mx ? A : B;
          }
        }
        if (aoOn > .5) { float w = 0., o = 0., z0 = dist(vUv); for (int j = -1; j < 3; j++) for (int i = -1; i < 3; i++) { vec2 u = vUv + (vec2(float(i), float(j)) - .5) * apx; float k = 1. / (.03 + abs(dist(u) - z0) / max(z0, 1.)); o += texture2D(ao, u).r * k; w += k; } c *= o / w; }
        if (blur > .002) {
          vec2 v = vUv - vp; float m = smoothstep(.05, .62, length(v * vec2(1.35, 1.))) * blur * smoothstep(7.5, 12., dist(vUv));
          if (m > .002) { float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) - .5; float w = 1.; for (int i = 1; i < 7; i++) { vec2 u = vUv - v * m * (float(i) + j) / 6.; float k = smoothstep(6., 10., dist(u)); c += tx(u) * k; w += k; } c /= w; }
        }
        vec3 bl = texture2D(b, vUv).rgb; c += bl * bloom;
        if (sun.z > .01) { vec2 s = (sun.xy - vUv) * .16; vec3 g = vec3(0.); vec2 u = vUv; float w = 1.; for (int i = 0; i < 9; i++) { u += s; g += texture2D(b, u).rgb * w; w *= .86; } c += g * .014 * sun.z; }
        c *= exp * warm; c = aces(c);
        c = pow(c, vec3(1. / 2.2)); float l = dot(c, vec3(.3, .59, .11));
        c = mix(vec3(l), c, 1.07); c = mix(c, c * c * (3. - 2. * c), .34);
        vec2 q = vUv - .5; c *= 1. - dot(q, q) * .2;
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) - .5) * .008; // 띠 막는 잔잡티: 매 프레임 바꾸면 밝은 길이 자글거려 고정
        gl_FragColor = vec4(c * (1. - fade), 1.); }`);
    // 구석 그늘(AO): 깊이만 보고 둘레가 막힌 만큼 어둡게. 반 크기로 그리고 마지막에 부드럽게 폄
    this.aoM = M({ d: { value: null }, nf: this.u.nf, px: { value: new THREE.Vector2() }, pr: { value: new THREE.Vector2() } }, `uniform sampler2D d; uniform vec2 nf, px, pr;
      float z(vec2 u){ float q = texture2D(d, u).r; return nf.x * nf.y / (nf.y - q * (nf.y - nf.x)); }
      vec3 P(vec2 u){ float q = z(u); return vec3((u * 2. - 1.) * pr * q, -q); }
      void main(){
        vec3 p = P(vUv); if (-p.z > 90.) { gl_FragColor = vec4(1.); return; }
        vec3 r = P(vUv + vec2(px.x, 0.)) - p, l = p - P(vUv - vec2(px.x, 0.)), t = P(vUv + vec2(0., px.y)) - p, b = p - P(vUv - vec2(0., px.y)); vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        vec2 g = mod(gl_FragCoord.xy, 4.); float a = (g.x + g.y * 4.) / 16. * 6.2832, o = 0.; float R = 1.1, s = min(R / (-p.z * pr.y * 2.), .16);
        for (int i = 0; i < 10; i++) { float f = (float(i) + .6) / 10., w = a + float(i) * 2.4; vec3 v = P(vUv + vec2(cos(w) * pr.y / pr.x, sin(w)) * f * s) - p; float q = length(v); o += max(0., dot(v, n) / max(q, .01) - .12) * smoothstep(R * 1.6, R * .3, q); }
        gl_FragColor = vec4(mix(clamp(1. - o * .17, .35, 1.), 1., smoothstep(45., 90., -p.z))); }`);
    this.mips = [];
    this.samples = 0;
  }
  setSize(w, h, samples, ao) {
    this.aoT?.dispose(); this.aoT = ao ? new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null; this.u.aoOn.value = ao ? 1 : 0; this.aoM.uniforms.px.value.set(1 / w, 1 / h); this.u.apx.value.set(2 / w, 2 / h); this.u.ao.value = this.aoT?.texture || null;
    this.rt?.dispose(); this.mips.forEach((m) => (m.a.dispose(), m.b.dispose()));
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
    this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.u.aa.value = samples ? 0 : 1; this.u.px.value.set(1 / w, 1 / h);
    this.mips = [];
    for (let i = 0, a = w >> 2, b = h >> 2; i < 5 && b > 4; i++, a >>= 1, b >>= 1) { const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.mips.push({ a: new THREE.WebGLRenderTarget(a, b, o), b: new THREE.WebGLRenderTarget(a, b, o), w: a, h: b }); }
  }
  pass(m, to) { this.q.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene, camera, cut) {
    const { r, rt, mips, down, up, u } = this;
    r.setRenderTarget(rt); r.render(scene, camera);
    const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    mips.forEach((m, i) => { down.uniforms.t.value = i ? mips[i - 1].a.texture : rt.texture; down.uniforms.px.value.set((i ? 1 : 1.5) / (m.w * 1.0), (i ? 1 : 1.5) / m.h).multiplyScalar(0.6); down.uniforms.cut.value = i ? 0 : cut; this.pass(down, m.a); });
    for (let i = mips.length - 2; i >= 0; i--) { const m = mips[i], s = mips[i + 1]; up.uniforms.t.value = i === mips.length - 2 ? s.a.texture : s.b.texture; up.uniforms.b.value = m.a.texture; up.uniforms.px.value.set(1 / s.w, 1 / s.h); this.pass(up, m.b); }
    u.t.value = rt.texture; u.d.value = rt.depthTexture; u.b.value = mips[0].b.texture; u.nf.value.set(camera.near, camera.far);
    if (this.aoT) { const a = this.aoM.uniforms, e = camera.projectionMatrix.elements; a.d.value = rt.depthTexture; a.pr.value.set(1 / e[0], 1 / e[5]); this.pass(this.aoM, this.aoT); }
    this.pass(this.fin, null); r.shadowMap.autoUpdate = sh;
  }
}
