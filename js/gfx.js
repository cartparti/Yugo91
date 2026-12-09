'use strict';
// ---------- graphics core: sky/IBL, post-processing, GPU-skinned soldiers, billboard FX, grass ----------

// ===== shared helpers =====
function limbGeo(a, b, r0, r1, seg = 7) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}
function boxAt(w, h, d, x, y, z, rz = 0, ry = 0) { const g = new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; }
// merge geometries, tagging each part with extra float attributes
function mergeTagged(parts, tags) {
  const pos = [], nor = [], uv = [], idx = [], extra = {}; tags.forEach(t => extra[t] = []); let off = 0;
  for (const p of parts) {
    const g = p.geo.index ? p.geo : p.geo; const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); for (const t of tags) extra[t].push(p[t] || 0); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < P.count; i++) idx.push(i + off);
    off += P.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  for (const t of tags) g.setAttribute(t, new THREE.Float32BufferAttribute(extra[t], 1));
  g.setIndex(idx); return g;
}
function seamlessNoiseCanvas(S, seed, scale, oct = 4) {
  const n = makeNoise(seed), c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), id = x.createImageData(S, S);
  const f = (u, v) => { let s = 0, a = 0.5, fr = 1; for (let o = 0; o < oct; o++) { s += n(u * fr / scale, v * fr / scale) * a; a *= 0.5; fr *= 2; } return s; };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S, v = j / S;
    const val = f(i, j) * (1 - u) * (1 - v) + f(i - S, j) * u * (1 - v) + f(i, j - S) * (1 - u) * v + f(i - S, j - S) * u * v;
    const o = (j * S + i) * 4, b = clamp(val * 1.6 * 255, 0, 255); id.data[o] = id.data[o + 1] = id.data[o + 2] = b; id.data[o + 3] = 255;
  }
  x.putImageData(id, 0, 0); return c;
}
function normalFromHeight(src, strength) {
  const S = src.width, sx = src.getContext('2d').getImageData(0, 0, S, S).data, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), id = x.createImageData(S, S), h = (i, j) => sx[(((j + S) % S) * S + ((i + S) % S)) * 4] / 255;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const dx = (h(i + 1, j) - h(i - 1, j)) * strength, dy = (h(i, j + 1) - h(i, j - 1)) * strength, l = Math.hypot(dx, dy, 1), o = (j * S + i) * 4;
    id.data[o] = (-dx / l * 0.5 + 0.5) * 255; id.data[o + 1] = (-dy / l * 0.5 + 0.5) * 255; id.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; id.data[o + 3] = 255;
  }
  x.putImageData(id, 0, 0); return c;
}

// ===== sky dome & image-based lighting =====
function buildSky(gl, sunDir) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { sun: { value: sunDir.clone() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vD; uniform vec3 sun;
      void main(){ float h = vD.y; vec3 zen = vec3(0.16,0.28,0.52), hor = vec3(0.92,0.78,0.58), gnd = vec3(0.22,0.18,0.12);
        vec3 c = h > 0.0 ? mix(hor, zen, pow(clamp(h,0.0,1.0), 0.55)) : mix(hor*0.7, gnd, clamp(-h*3.0,0.0,1.0));
        float s = max(dot(normalize(vD), normalize(sun)), 0.0); c += vec3(1.0,0.82,0.55)*(pow(s, 6.0)*0.6 + pow(s, 900.0)*30.0);
        gl_FragColor = vec4(c*1.2, 1.0); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), mat);
  const sc = new THREE.Scene(); sc.add(sky);
  const pm = new THREE.PMREMGenerator(gl); const env = pm.fromScene(sc, 0.02).texture; pm.dispose();
  return env;
}

// ===== post-processing: SSAO + bloom + ACES + grading + vignette + FXAA =====
const FSQ_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
class Post {
  constructor(gl, q) {
    this.gl = gl; this.q = q; const w2 = gl.capabilities.isWebGL2;
    const type = w2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const dt = new THREE.DepthTexture(1, 1); dt.type = THREE.UnsignedIntType;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type, depthTexture: dt, depthBuffer: true });
    const mk = (t = type) => new THREE.WebGLRenderTarget(1, 1, { type: t, depthBuffer: false });
    this.rtAO = mk(THREE.UnsignedByteType); this.rtB1 = mk(); this.rtB2 = mk(); this.rtLDR = mk(THREE.UnsignedByteType);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.sc = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc.add(this.quad);
    const U = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));
    this.aoMat = new THREE.ShaderMaterial({
      uniforms: U({ tDepth: dt, invProj: new THREE.Matrix4(), proj: new THREE.Matrix4(), radius: 2, px: new THREE.Vector2() }),
      vertexShader: FSQ_VERT,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 invProj, proj; uniform float radius; uniform vec2 px;
        vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 c = vec4(uv*2.0-1.0, d*2.0-1.0, 1.0); vec4 v = invProj*c; return v.xyz/v.w; }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          float d0 = texture2D(tDepth, vUv).x; if (d0 >= 1.0) { gl_FragColor = vec4(1.0); return; }
          vec3 P = vpos(vUv); vec3 Px = vpos(vUv + vec2(px.x,0.0)), Py = vpos(vUv + vec2(0.0,px.y));
          vec3 N = normalize(cross(Px - P, Py - P));
          float a0 = hash(vUv*913.0)*6.2831; vec3 rv = vec3(cos(a0), sin(a0), 0.0);
          vec3 T = normalize(rv - N*dot(rv,N)); vec3 B = cross(N, T); mat3 TBN = mat3(T, B, N);
          float occ = 0.0; const int NS = ${q.aoSamples || 10};
          for (int i = 0; i < NS; i++) {
            float fi = float(i); float r = (fi + hash(vUv*31.0 + fi))/float(NS);
            float th = fi*2.39996 + a0; float z = sqrt(1.0 - r);
            vec3 s = vec3(cos(th)*sqrt(r), sin(th)*sqrt(r), z) * (0.25 + 0.75*r*r);
            vec3 sp = P + TBN*s*radius;
            vec4 o = proj*vec4(sp,1.0); vec2 suv = o.xy/o.w*0.5+0.5;
            float sz = vpos(suv).z;
            float range = smoothstep(0.0, 1.0, radius/abs(P.z - sz));
            occ += (sz >= sp.z + 0.05*radius ? 1.0 : 0.0) * range;
          }
          gl_FragColor = vec4(vec3(1.0 - occ/float(NS)), 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.brightMat = new THREE.ShaderMaterial({
      uniforms: U({ tCol: null }), vertexShader: FSQ_VERT, depthTest: false, depthWrite: false,
      fragmentShader: 'varying vec2 vUv; uniform sampler2D tCol; void main(){ vec3 c = texture2D(tCol, vUv).rgb; float l = dot(c, vec3(.2126,.7152,.0722)); gl_FragColor = vec4(c*smoothstep(1.1, 3.2, l), 1.0); }',
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: U({ tCol: null, dir: new THREE.Vector2() }), vertexShader: FSQ_VERT, depthTest: false, depthWrite: false,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tCol; uniform vec2 dir;
        void main(){ vec3 c = texture2D(tCol, vUv).rgb*0.227; c += (texture2D(tCol, vUv+dir*1.384).rgb + texture2D(tCol, vUv-dir*1.384).rgb)*0.316; c += (texture2D(tCol, vUv+dir*3.230).rgb + texture2D(tCol, vUv-dir*3.230).rgb)*0.070; gl_FragColor = vec4(c,1.0); }`,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: U({ tCol: null, tAO: this.rtAO.texture, tBloom: this.rtB1.texture, aoOn: q.ao ? 1 : 0, aoPx: new THREE.Vector2(), exposure: 1, time: 0, vig: 1, flash: 0 }),
      vertexShader: FSQ_VERT, depthTest: false, depthWrite: false,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tCol, tAO, tBloom; uniform float aoOn, exposure, time, vig, flash; uniform vec2 aoPx;
        vec3 RRT(vec3 v){ vec3 a = v*(v+0.0245786)-0.000090537; vec3 b = v*(0.983729*v+0.4329510)+0.238081; return a/b; }
        vec3 aces(vec3 c){ const mat3 I = mat3(vec3(0.59719,0.07600,0.02840),vec3(0.35458,0.90834,0.13383),vec3(0.04823,0.01566,0.83777));
          const mat3 O = mat3(vec3(1.60475,-0.10208,-0.00327),vec3(-0.53108,1.10813,-0.07276),vec3(-0.07367,-0.00605,1.07602));
          c = I*(c/0.6); c = RRT(c); return clamp(O*c, 0.0, 1.0); }
        vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          vec3 c = texture2D(tCol, vUv).rgb;
          if (aoOn > 0.5) { float ao = texture2D(tAO, vUv).r*0.4 + (texture2D(tAO, vUv+vec2(aoPx.x,0.)).r + texture2D(tAO, vUv-vec2(aoPx.x,0.)).r + texture2D(tAO, vUv+vec2(0.,aoPx.y)).r + texture2D(tAO, vUv-vec2(0.,aoPx.y)).r)*0.15;
            c *= mix(0.35, 1.0, ao); }
          c += texture2D(tBloom, vUv).rgb*0.55;
          c *= exposure*(1.0 + flash);
          c = aces(c);
          // grade: warm highlights, cool shadows, gentle S-curve, restrained saturation
          float l = dot(c, vec3(.2126,.7152,.0722));
          c = mix(c, c*vec3(1.04,1.0,0.93), smoothstep(0.3,0.9,l)); c = mix(c*vec3(0.94,0.98,1.06), c, smoothstep(0.0,0.35,l));
          c = srgb(c);
          c = mix(vec3(dot(c, vec3(.299,.587,.114))), c, 0.92);
          c = c*c*(3.0-2.0*c)*0.22 + c*0.78;
          vec2 q = vUv - 0.5; c *= 1.0 - dot(q,q)*0.55*vig;
          c += (hash(vUv*1000.0 + time) - 0.5)*0.018;
          gl_FragColor = vec4(c, 1.0); }`,
    });
    this.fxaaMat = new THREE.ShaderMaterial({
      uniforms: U({ tCol: this.rtLDR.texture, px: new THREE.Vector2() }), vertexShader: FSQ_VERT, depthTest: false, depthWrite: false,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tCol; uniform vec2 px;
        void main(){ vec3 L = vec3(0.299,0.587,0.114);
          vec3 nw = texture2D(tCol, vUv+vec2(-1.,-1.)*px).rgb, ne = texture2D(tCol, vUv+vec2(1.,-1.)*px).rgb, sw = texture2D(tCol, vUv+vec2(-1.,1.)*px).rgb, se = texture2D(tCol, vUv+vec2(1.,1.)*px).rgb, m = texture2D(tCol, vUv).rgb;
          float lnw = dot(nw,L), lne = dot(ne,L), lsw = dot(sw,L), lse = dot(se,L), lm = dot(m,L);
          float mn = min(lm, min(min(lnw,lne), min(lsw,lse))), mx = max(lm, max(max(lnw,lne), max(lsw,lse)));
          vec2 d = vec2(-((lnw+lne)-(lsw+lse)), (lnw+lsw)-(lne+lse));
          float red = max((lnw+lne+lsw+lse)*0.03125, 1.0/128.0); float rc = 1.0/(min(abs(d.x),abs(d.y))+red);
          d = clamp(d*rc, -8.0, 8.0)*px;
          vec3 a = 0.5*(texture2D(tCol, vUv+d*(1.0/3.0-0.5)).rgb + texture2D(tCol, vUv+d*(2.0/3.0-0.5)).rgb);
          vec3 b = a*0.5 + 0.25*(texture2D(tCol, vUv-d*0.5).rgb + texture2D(tCol, vUv+d*0.5).rgb);
          float lb = dot(b,L); gl_FragColor = vec4((lb < mn || lb > mx) ? a : b, 1.0); }`,
    });
  }
  setSize(w, h) {
    this.w = w; this.h = h; this.rt.setSize(w, h); this.rtLDR.setSize(w, h);
    const ah = this.q.aoHalf ? 2 : 1; this.rtAO.setSize(Math.ceil(w / ah), Math.ceil(h / ah));
    this.rtB1.setSize(Math.ceil(w / 4), Math.ceil(h / 4)); this.rtB2.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.compMat.uniforms.aoPx.value.set(ah / w, ah / h); this.fxaaMat.uniforms.px.value.set(1 / w, 1 / h); this.aoMat.uniforms.px.value.set(ah / w, ah / h);
  }
  pass(mat, target) { this.quad.material = mat; this.gl.setRenderTarget(target); this.gl.render(this.sc, this.cam); }
  render(scene, camera, opts) {
    const gl = this.gl;
    gl.setRenderTarget(this.rt); gl.render(scene, camera);
    if (this.q.ao) { const u = this.aoMat.uniforms; u.invProj.value.copy(camera.projectionMatrixInverse); u.proj.value.copy(camera.projectionMatrix); u.radius.value = opts.aoRadius; this.pass(this.aoMat, this.rtAO); }
    this.brightMat.uniforms.tCol.value = this.rt.texture; this.pass(this.brightMat, this.rtB1);
    const bw = this.rtB1.width, bh = this.rtB1.height;
    this.blurMat.uniforms.tCol.value = this.rtB1.texture; this.blurMat.uniforms.dir.value.set(1 / bw, 0); this.pass(this.blurMat, this.rtB2);
    this.blurMat.uniforms.tCol.value = this.rtB2.texture; this.blurMat.uniforms.dir.value.set(0, 1 / bh); this.pass(this.blurMat, this.rtB1);
    const c = this.compMat.uniforms; c.tCol.value = this.rt.texture; c.exposure.value = opts.exposure; c.time.value = opts.time % 10; c.flash.value = opts.flash || 0;
    this.pass(this.compMat, this.rtLDR);
    this.pass(this.fxaaMat, null);
  }
  dispose() { for (const r of [this.rt, this.rtAO, this.rtB1, this.rtB2, this.rtLDR]) r.dispose(); }
}

// ===== GPU-animated infantry =====
// bones: 0 pelvis, 1 torso+head, 2 arms+weapon, 3 L thigh, 4 L shin, 5 R thigh, 6 R shin
// parts: 0 uniform, 1 skin, 2 helmet/hair, 3 webbing, 4 gun metal, 5 wood, 6 boots, 7 dark cloth
const SOLDIER_GLSL = `
#ifndef FL_UTIME
#define FL_UTIME
uniform float uTime;
#endif
attribute float bone; attribute float part;
attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; attribute vec3 aCol; attribute vec3 aHelm;
varying vec3 vPC;
float gStump_ = 0.;
mat3 rZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
mat3 rX(float a){ float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
void soldierXf(inout vec3 p, inout vec3 n) {
  float ph = aA.x, mv = aA.y, rn = aA.z, aim = aA.w, cr = aB.x, pr = aB.y, de = aB.z, rc = aB.w;
  float idle = uTime*1.6 + aC.y*6.283;
  // gore: aC.w = mask bits + blood fraction. bits 1 L shin, 2 L leg, 4 R shin, 8 R leg, 16 head
  float gm = floor(aC.w + 0.001); gStump_ = 0.;
  float mH = step(16., gm); gm -= 16.*mH; float mRL = step(8., gm); gm -= 8.*mRL; float mRS = step(4., gm); gm -= 4.*mRS; float mLL = step(2., gm); gm -= 2.*mLL; float mLS = step(1., gm);
  if (gm + mH + mRL + mRS + mLL > 0.) {
    if ((bone == 4.0 && (mLS + mLL) > 0.) || (bone == 6.0 && (mRS + mRL) > 0.)) p = vec3(0.02, 0.5, bone == 4.0 ? 0.1 : -0.1);
    else if ((bone == 3.0 && mLL > 0.) || (bone == 5.0 && mRL > 0.)) p = vec3(0., 0.9, bone == 3.0 ? 0.1 : -0.1);
    else if (mH > 0. && bone == 1.0 && p.y > 1.46) p = vec3(0.0, 1.44, 0.0);
    if ((bone == 3.0 && mLS > 0. && p.y < 0.62) || (bone == 5.0 && mRS > 0. && p.y < 0.62)) gStump_ = 1.;
    if (bone == 0.0 && ((mLL > 0. && p.z > 0.02) || (mRL > 0. && p.z < -0.02)) && p.y < 0.95) gStump_ = 1.;
    if (mH > 0. && bone == 1.0 && p.y > 1.36) gStump_ = 1.;
  }
  // dying: on a body (de > .5) the recoil channel carries writhing strength
  float wr = 0.; if (de > 0.5) { wr = rc; rc = 0.; }
  float sw = sin(ph);
  float amp = (0.48*mv + 0.2*rn)*(1. - de)*(1. - 0.6*pr);
  float thL = sw*amp, thR = -sw*amp;
  float kb = (0.95*mv + 0.45*rn)*(1. - pr);
  float knL = -max(0., sin(ph + 1.7))*kb - 0.08*mv, knR = -max(0., sin(ph + 1.7 + 3.1416))*kb - 0.08*mv;
  thR += cr*1.4; knR -= cr*1.45; thL -= cr*0.3; knL -= cr*1.5;           // kneel
  knL -= max(0., sin(ph))*1.0*pr*mv; knR -= max(0., -sin(ph))*1.0*pr*mv; thL += sin(ph)*0.25*pr*mv; thR -= sin(ph)*0.25*pr*mv;   // crawl
  knL -= de*0.12; knR -= de*0.04; thL += de*0.06; thR -= de*0.05;          // limp legs
  thL += sin(uTime*2.3 + aC.y*9.)*0.45*wr; thR += sin(uTime*1.7 + aC.y*5.)*0.35*wr; knL -= (0.5 + 0.5*sin(uTime*2.9 + aC.y*3.))*0.8*wr; knR -= (0.5 + 0.5*sin(uTime*2.1))*0.5*wr;
  if (bone > 2.5) {
    bool L = bone < 4.5; vec3 hip = vec3(0., 0.92, L ? 0.1 : -0.1), knee = vec3(0.02, 0.5, L ? 0.1 : -0.1);
    if (bone == 4.0 || bone == 6.0) { mat3 k = rZ(L ? knL : knR); p = k*(p - knee) + knee; n = k*n; }
    mat3 t = rZ(L ? thL : thR); p = t*(p - hip) + hip; n = t*n;
  }
  if (bone == 2.0) {
    float aa = mix(-0.72, 0.0, aim) + rc*0.16 - rn*0.25 + sin(idle*0.7)*0.03*(1. - aim) + sw*0.05*mv - de*0.9;
    aa += (sin(uTime*1.4 + aC.y*7.)*0.6 + 0.5)*wr;
    aa += sin(ph)*0.35*pr*mv;
    aa += pr*1.5708*(1. - de);
    vec3 sh = vec3(0., 1.4, -0.1); mat3 a = rZ(aa); p = a*(p - sh) + sh; n = a*n; p.x -= rc*0.07;
  }
  if (bone >= 1.0 && bone <= 2.0) {
    float lean = 0.08*mv + 0.3*rn + 0.12*cr + sin(idle)*0.012;
    mat3 t = rZ(-lean) * rX(sin(ph)*0.05*mv); vec3 hc = vec3(0., 0.93, 0.); p = t*(p - hc) + hc; n = t*n;
  }
  p.y += abs(cos(ph))*(0.045*mv + 0.06*rn)*(1. - pr) - 0.42*cr;
  if (pr > 0.001) { mat3 r = rZ(-1.5708*pr); p = r*p; n = r*n; p.y += 0.14*pr; p.x -= 0.75*pr; }
  if (de > 0.001) { float e = min(1., de*de*1.1); float a = e*1.5708*aC.x; mat3 r = rZ(a); p = r*p; n = r*n; p.y += 0.16*e; }
  p *= aC.z;
}
vec3 partColor() {
  vec3 c = aCol*0.82;
  if (part == 1.0) c = vec3(0.50, 0.30, 0.20)*(0.85 + aC.y*0.3);
  else if (part == 2.0) c = aHelm;
  else if (part == 3.0) c = mix(aCol*0.62, vec3(0.10,0.09,0.055), 0.45);
  else if (part == 4.0) c = vec3(0.018, 0.018, 0.02);
  else if (part == 5.0) c = vec3(0.16, 0.07, 0.025);
  else if (part == 6.0) c = vec3(0.025, 0.02, 0.016);
  else if (part == 7.0) c = aCol*0.55;
  float bl = fract(aC.w);
  if (bl > 0.01 && (part == 0.0 || part == 1.0 || part == 3.0 || part == 7.0)) {
    vec3 q = floor(position*vec3(7., 9., 7.));
    float nz = fract(sin(dot(q, vec3(12.9898, 78.233, 37.719)) + aC.y*43.7)*43758.5453);
    float zone = 0.25 + 0.75*smoothstep(0.75, 1.1, position.y)*(1. - smoothstep(1.3, 1.5, position.y));
    float nz2 = fract(sin(dot(floor(position*vec3(2.5, 3., 2.5)), vec3(7.13, 157.1, 113.7)) + aC.y*17.)*24634.63);
    c = mix(c, vec3(0.085, 0.006, 0.005), step(nz*0.6 + nz2*0.4, bl*zone*0.75)*0.92);
  }
  c = mix(c, vec3(0.32, 0.015, 0.012), gStump_);
  return c*(1. - aB.z*0.25);
}`;
function soldierMaterial(base, uTime, depth) {
  base.onBeforeCompile = sh => {
    sh.uniforms.uTime = uTime;
    const prev = base.userData.prevCompile; if (prev) prev(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SOLDIER_GLSL)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position); vec3 dn_ = vec3(normal); soldierXf(transformed, dn_);' + (depth ? '' : ' vPC = partColor();'));
    if (!depth) {
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(normal); { vec3 tp_ = vec3(position); soldierXf(tp_, objectNormal); }');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPC;').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse*vPC, opacity );');
    }
  };
  return base;
}
// ragdoll parts: 0 pelvis, 1 torso, 2 head, 3 L thigh, 4 L shin, 5 R thigh, 6 R shin, 7 arm-A upper, 8 arm-A fore, 9 arm-B upper, 10 arm-B fore
function soldierBodyGeo() {
  const P = [], add = (geo, bone, part, rag) => P.push({ geo, bone, part, rag });
  for (const s of [1, -1]) {
    const z = 0.1 * s, bt = s > 0 ? 3 : 5, bs = s > 0 ? 4 : 6, rt = s > 0 ? 3 : 5, rs = s > 0 ? 4 : 6;
    add(limbGeo([0, 0.95, z], [0.02, 0.5, z], 0.095, 0.075), bt, 0, rt);
    add(limbGeo([0.02, 0.52, z], [0, 0.1, z], 0.072, 0.06), bs, 0, rs);
    add(limbGeo([0.0, 0.2, z], [0, 0.08, z], 0.068, 0.07), bs, 7, rs); // gaiters
    add(boxAt(0.27, 0.11, 0.115, 0.05, 0.055, z), bs, 6, rs);
  }
  add(boxAt(0.22, 0.2, 0.34, 0, 0.97, 0), 0, 0, 0);
  add(boxAt(0.25, 0.06, 0.37, 0, 0.98, 0), 1, 3, 0); // belt
  const torso = new THREE.CylinderGeometry(0.2, 0.17, 0.5, 8, 1); torso.scale(0.62, 1, 1); torso.translate(0, 1.2, 0); add(torso, 1, 0, 1);
  add(boxAt(0.07, 0.16, 0.3, 0.12, 1.07, 0), 1, 3, 1);   // pouches
  add(boxAt(0.05, 0.42, 0.06, 0.1, 1.2, 0.09, 0.08), 1, 3, 1); add(boxAt(0.05, 0.42, 0.06, 0.1, 1.2, -0.09, 0.08), 1, 3, 1); // straps
  add(boxAt(0.17, 0.36, 0.3, -0.2, 1.2, 0), 1, 3, 1);    // pack
  add(limbGeo([-0.2, 1.42, 0.17], [-0.2, 1.42, -0.17], 0.065, 0.065, 8), 1, 7, 1); // bedroll
  add(boxAt(0.18, 0.11, 0.46, 0, 1.4, 0), 1, 0, 1);       // shoulders
  add(limbGeo([0, 1.42, 0], [0.01, 1.52, 0], 0.05, 0.05, 6), 1, 1, 2);
  const head = new THREE.SphereGeometry(0.1, 10, 8); head.scale(1, 1.12, 0.95); head.translate(0.015, 1.58, 0); add(head, 1, 1, 2);
  const helm = new THREE.SphereGeometry(0.132, 12, 6, 0, TAU, 0, Math.PI * 0.52); helm.translate(0, 1.6, 0); add(helm, 1, 2, 2);
  add(new THREE.CylinderGeometry(0.152, 0.156, 0.022, 12).translate(0, 1.6, 0), 1, 2, 2);
  // arms holding the weapon (shouldered pose, rotated by the shader)
  add(limbGeo([0, 1.41, -0.2], [0.1, 1.2, -0.24], 0.06, 0.052), 2, 0, 7); add(limbGeo([0.1, 1.2, -0.24], [0.26, 1.33, -0.12], 0.05, 0.042), 2, 0, 8);
  add(boxAt(0.08, 0.06, 0.06, 0.28, 1.34, -0.11), 2, 1, 8);
  add(limbGeo([0, 1.41, 0.2], [0.17, 1.2, 0.17], 0.06, 0.052), 2, 0, 9); add(limbGeo([0.17, 1.2, 0.17], [0.46, 1.34, -0.07], 0.05, 0.042), 2, 0, 10);
  add(boxAt(0.08, 0.06, 0.06, 0.48, 1.35, -0.08), 2, 1, 10);
  return mergeTagged(P, ['bone', 'part', 'rag']);
}
// split the body into rigid ragdoll pieces (still in rest-pose model space, unskinned)
function ragPartGeos() {
  const g = soldierBodyGeo(), rag = g.attributes.rag.array, idx = g.index.array, out = [];
  for (let k = 0; k < 11; k++) {
    const map = new Map(), pos = [], nor = [], prt = [], ind = [], P = g.attributes.position.array, N = g.attributes.normal.array, PT = g.attributes.part.array;
    for (let t = 0; t < idx.length; t += 3) {
      if (rag[idx[t]] !== k) continue;
      for (let e = 0; e < 3; e++) { const v = idx[t + e]; let n = map.get(v); if (n === undefined) { n = map.size; map.set(v, n); pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nor.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); prt.push(PT[v]); } ind.push(n); }
    }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    q.setAttribute('part', new THREE.Float32BufferAttribute(prt, 1)); q.setAttribute('bone', new THREE.Float32BufferAttribute(new Array(prt.length).fill(-1), 1));
    q.setIndex(ind); out.push(q);
  }
  return out;
}
function weaponGeo(kind) {
  const P = [], add = (geo, bone, part) => P.push({ geo, bone, part }), y = 1.4, z = -0.1;
  if (kind === 'rifle') {
    add(boxAt(0.24, 0.075, 0.045, 0.07, y - 0.02, z), 2, 5); add(boxAt(0.28, 0.07, 0.05, 0.33, y, z), 2, 4); add(boxAt(0.2, 0.06, 0.055, 0.56, y, z), 2, 5);
    add(limbGeo([0.62, y + 0.01, z], [0.95, y + 0.01, z], 0.013, 0.012, 5), 2, 4); add(boxAt(0.055, 0.17, 0.04, 0.42, y - 0.1, z, 0.35), 2, 4);
  } else if (kind === 'mg') {
    add(boxAt(0.26, 0.09, 0.05, 0.06, y - 0.02, z), 2, 5); add(boxAt(0.42, 0.09, 0.06, 0.38, y, z), 2, 4); add(boxAt(0.12, 0.12, 0.1, 0.36, y - 0.1, z), 2, 4);
    add(limbGeo([0.58, y + 0.02, z], [1.15, y + 0.02, z], 0.02, 0.018, 6), 2, 4); add(limbGeo([0.9, y, z], [1.0, y - 0.32, z + 0.06], 0.008, 0.008, 4), 2, 4); add(limbGeo([0.9, y, z], [1.0, y - 0.32, z - 0.06], 0.008, 0.008, 4), 2, 4);
  } else if (kind === 'sniper') {
    add(boxAt(0.28, 0.08, 0.045, 0.06, y - 0.02, z), 2, 5); add(boxAt(0.3, 0.07, 0.05, 0.34, y, z), 2, 4); add(boxAt(0.26, 0.06, 0.05, 0.6, y, z), 2, 5);
    add(limbGeo([0.7, y + 0.01, z], [1.12, y + 0.01, z], 0.013, 0.011, 5), 2, 4); add(limbGeo([0.22, y + 0.08, z], [0.48, y + 0.08, z], 0.025, 0.028, 8), 2, 4);
  } else if (kind === 'tube') { // RPG / Osa carried across the back
    add(limbGeo([-0.25, 0.95, 0.12], [-0.22, 1.85, -0.16], 0.05, 0.05, 8), 1, 7); add(limbGeo([-0.22, 1.85, -0.16], [-0.21, 1.98, -0.2], 0.065, 0.04, 8), 1, 4);
  } else if (kind === 'radio') {
    add(boxAt(0.14, 0.3, 0.26, -0.33, 1.22, 0), 1, 7); add(limbGeo([-0.36, 1.36, 0.08], [-0.42, 2.55, 0.1], 0.008, 0.004, 3), 1, 4);
  } else if (kind === 'mortar') {
    add(limbGeo([-0.3, 0.85, 0], [-0.26, 1.85, 0], 0.045, 0.045, 8), 1, 4); add(boxAt(0.3, 0.04, 0.3, -0.3, 0.86, 0), 1, 4);
  }
  return mergeTagged(P, ['bone', 'part']);
}
class SoldierCrowd {
  constructor(scene, N, uTime, injectFog, ragN = 0) {
    this.N = N; this.uTime = uTime; this.meshes = {};
    const geos = { body: soldierBodyGeo(), rifle: weaponGeo('rifle'), mg: weaponGeo('mg'), sniper: weaponGeo('sniper'), tube: weaponGeo('tube'), radio: weaponGeo('radio'), mortar: weaponGeo('mortar') };
    if (ragN) ragPartGeos().forEach((g, k) => geos['rag' + k] = g);
    for (const [k, geo] of Object.entries(geos)) {
      const n = k.startsWith('rag') ? ragN : k === 'body' ? N : k === 'rifle' ? N : Math.ceil(N / 3);
      const attrs = { aA: 4, aB: 4, aC: 4, aCol: 3, aHelm: 3 };
      for (const [a, sz] of Object.entries(attrs)) geo.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(n * sz), sz).setUsage(THREE.DynamicDrawUsage));
      const mat = injectFog(new THREE.MeshStandardMaterial({ roughness: k === 'body' ? 0.9 : 0.55, metalness: k === 'body' ? 0 : 0.2 }));
      mat.userData.prevCompile = mat.onBeforeCompile; soldierMaterial(mat, uTime, false);
      const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true;
      im.customDepthMaterial = soldierMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), uTime, true);
      scene.add(im); this.meshes[k] = { im, n, c: 0, A: geo.attributes };
    }
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.V = new THREE.Vector3(); this.S = new THREE.Vector3(); this.Y = new THREE.Vector3(0, 1, 0);
  }
  begin() { for (const k in this.meshes) this.meshes[k].c = 0; }
  push(kind, x, h, y, face, sc, A, B, C, col, helm) {
    const m = this.meshes[kind]; if (m.c >= m.n) return; const i = m.c++;
    this.Q.setFromAxisAngle(this.Y, -face); this.V.set(x, h, y); this.S.set(sc, sc, sc);
    m.im.setMatrixAt(i, this.M.compose(this.V, this.Q, this.S));
    const a = m.A; a.aA.array.set(A, i * 4); a.aB.array.set(B, i * 4); a.aC.array.set(C, i * 4);
    a.aCol.array[i * 3] = col.r; a.aCol.array[i * 3 + 1] = col.g; a.aCol.array[i * 3 + 2] = col.b;
    a.aHelm.array[i * 3] = helm.r; a.aHelm.array[i * 3 + 1] = helm.g; a.aHelm.array[i * 3 + 2] = helm.b;
  }
  pushM(kind, e, A, B, C, col, helm) { // e: 16 column-major matrix elements
    const m = this.meshes[kind]; if (!m || m.c >= m.n) return; const i = m.c++;
    m.im.instanceMatrix.array.set(e, i * 16);
    const a = m.A; a.aA.array.set(A, i * 4); a.aB.array.set(B, i * 4); a.aC.array.set(C, i * 4);
    a.aCol.array[i * 3] = col.r; a.aCol.array[i * 3 + 1] = col.g; a.aCol.array[i * 3 + 2] = col.b;
    a.aHelm.array[i * 3] = helm.r; a.aHelm.array[i * 3 + 1] = helm.g; a.aHelm.array[i * 3 + 2] = helm.b;
  }
  end() {
    for (const k in this.meshes) {
      const m = this.meshes[k]; m.im.count = m.c; m.im.instanceMatrix.needsUpdate = true;
      for (const a of ['aA', 'aB', 'aC', 'aCol', 'aHelm']) { const at = m.A[a]; at.needsUpdate = true; at.updateRange.offset = 0; at.updateRange.count = m.c * at.itemSize; }
      m.im.instanceMatrix.updateRange.offset = 0; m.im.instanceMatrix.updateRange.count = m.c * 16;
    }
  }
}

// ===== billboard particles (instanced quads; camera-facing; atlas of 4 frames) =====
class Billboards {
  constructor(scene, tex, additive, N, order, lit) {
    this.N = N; this.n = 0;
    const g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.P = new Float32Array(N * 3); this.C = new Float32Array(N * 4); this.S = new Float32Array(N * 3);
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iC', new THREE.InstancedBufferAttribute(this.C, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iS', new THREE.InstancedBufferAttribute(this.S, 3).setUsage(THREE.DynamicDrawUsage)); // size, rotation, frame
    g.instanceCount = 0; this.g = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, sunCol: { value: new THREE.Color(1.0, 0.86, 0.66) }, amb: { value: new THREE.Color(0.42, 0.44, 0.48) }, fogMap: { value: null }, fogSize: { value: new THREE.Vector2(1, 1) } },
      vertexShader: `attribute vec3 iP; attribute vec4 iC; attribute vec3 iS; varying vec2 vUv; varying vec4 vC; varying vec2 vW; varying float vAge;
        void main(){ float c = cos(iS.y), s = sin(iS.y); vec2 q = vec2(position.x*c - position.y*s, position.x*s + position.y*c)*iS.x;
          vec4 mv = viewMatrix*vec4(iP, 1.0); mv.xy += q; mv.z += iS.x*0.32; gl_Position = projectionMatrix*mv;
          float fr = floor(iS.z); vAge = iS.z - fr; vUv = (uv + vec2(mod(fr, 2.0), floor(fr/2.0)))*0.5; vC = iC; vW = iP.xz; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 sunCol, amb; uniform sampler2D fogMap; uniform vec2 fogSize; varying vec2 vUv; varying vec4 vC; varying vec2 vW; varying float vAge;
        void main(){ vec4 t = texture2D(map, vUv); float th = vAge*0.45; float a = clamp((t.a - th)/(1.0 - th), 0.0, 1.0)*vC.a; if (a < 0.004) discard;
          ${lit ? 'vec3 col = vC.rgb*(amb*(0.78 + 0.3*t.g) + sunCol*t.r*1.15); float fv = texture2D(fogMap, vW/fogSize).a; col = mix(col, col*0.7, fv); gl_FragColor = vec4(col, a);' : 'gl_FragColor = vec4(vC.rgb*t.rgb*a, a);'} }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    if (additive) this.mat.blending = THREE.CustomBlending, this.mat.blendSrc = THREE.OneFactor, this.mat.blendDst = THREE.OneFactor;
    else this.mat.blending = THREE.CustomBlending, this.mat.blendSrc = THREE.OneFactor, this.mat.blendDst = THREE.OneMinusSrcAlphaFactor, this.mat.premultipliedAlpha = true;
    if (!additive) this.mat.fragmentShader = this.mat.fragmentShader.replace('gl_FragColor = vec4(col, a);', 'gl_FragColor = vec4(col*a, a);');
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); this.mesh = m;
  }
  add(x, y, z, size, rot, frame, r, g, b, a) {
    if (this.n >= this.N) return; const i = this.n++;
    this.P[i * 3] = x; this.P[i * 3 + 1] = z; this.P[i * 3 + 2] = y; this.S[i * 3] = size; this.S[i * 3 + 1] = rot; this.S[i * 3 + 2] = frame;
    this.C[i * 4] = r; this.C[i * 4 + 1] = g; this.C[i * 4 + 2] = b; this.C[i * 4 + 3] = a;
  }
  flush() { const a = this.g.attributes; for (const k of ['iP', 'iC', 'iS']) { a[k].needsUpdate = true; a[k].updateRange.offset = 0; a[k].updateRange.count = this.n * a[k].itemSize; } this.g.instanceCount = this.n; this.n = 0; }
}
function smokeAtlas() { // 4 billowing puffs, 256px each. R = sun-facing light, G = self-shadow (ambient), A = density
  const S = 256;
  return canvasTex(S * 2, S * 2, (c) => {
    for (let f = 0; f < 4; f++) {
      const ox = (f % 2) * S, oy = (1 - Math.floor(f / 2)) * S, img = c.createImageData(S, S), n = makeNoise(f * 17 + 3), rng = mulberry32(f * 91 + 7);
      const blobs = [[0, 0.02, 0.5]]; for (let k = 0; k < 11; k++) { const a = rng() * TAU, r = Math.sqrt(rng()) * 0.4; blobs.push([Math.cos(a) * r, Math.sin(a) * r * 0.85 - 0.03, 0.2 + rng() * 0.2]); }
      const D = new Float32Array(S * S);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const u = (i - S / 2) / (S / 2), v = (j - S / 2) / (S / 2); let d = 0;
        for (const b of blobs) { const dx = u - b[0], dy = v - b[1], q = 1 - (dx * dx + dy * dy) / (b[2] * b[2]); if (q > 0) d += q * q; }
        const nz = n(i / 38, j / 38) * 0.5 + n(i / 15, j / 15) * 0.32 + n(i / 6, j / 6) * 0.18;
        D[j * S + i] = d * (0.45 + nz * 1.1) * clamp((1 - Math.hypot(u, v)) * 2.2, 0, 1);
      }
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const d = D[j * S + i], a = clamp((d - 0.015) / 1.1, 0, 1), aa = Math.pow(a, 0.85) * (1.5 - 0.5 * a);
        const gx = (D[j * S + Math.min(S - 1, i + 2)] - D[j * S + Math.max(0, i - 2)]), gy = (D[Math.min(S - 1, j + 2) * S + i] - D[Math.max(0, j - 2) * S + i]);
        let nx = -gx * 9, ny = -gy * 9, nzz = 1; const l = Math.hypot(nx, ny, nzz); nx /= l; ny /= l; nzz /= l;
        const v = (j - S / 2) / (S / 2), lit = clamp(nx * -0.45 + ny * -0.62 + nzz * 0.55, 0, 1) * 0.8 + clamp(0.35 - v * 0.35, 0, 1) * 0.35;
        const occ = clamp(1 - d * 0.45, 0.35, 1);
        const o = (j * S + i) * 4; img.data[o] = clamp(lit, 0, 1) * 255; img.data[o + 1] = occ * 255; img.data[o + 2] = 255; img.data[o + 3] = aa * 255;
      }
      c.putImageData(img, ox, oy);
    }
  });
}
function fireAtlas() { // 0 soft glow, 1 fireball, 2 spark streak, 3 muzzle star
  return canvasTex(256, 256, (c) => {
    const at = (f) => [(f % 2) * 128, (1 - Math.floor(f / 2)) * 128];
    let [x, y] = at(0); let g = c.createRadialGradient(x + 64, y + 64, 0, x + 64, y + 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,235,200,.75)'); g.addColorStop(1, 'rgba(255,200,150,0)'); c.fillStyle = g; c.fillRect(x, y, 128, 128);
    [x, y] = at(1); const n = makeNoise(5); const img = c.createImageData(128, 128);
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const u = (i - 64) / 64, v = (j - 64) / 64, r = Math.hypot(u, v); const nz = n(i / 14, j / 14) * 0.7 + n(i / 5, j / 5) * 0.3; const a = clamp((1 - r * (1 + (nz - 0.5) * 1.1)) * 2, 0, 1); const hot = clamp(1 - r * 1.3 + (nz - 0.5) * 0.6, 0, 1); const o = (j * 128 + i) * 4; img.data[o] = 255; img.data[o + 1] = 120 + hot * 135; img.data[o + 2] = 40 + hot * hot * 200; img.data[o + 3] = a * 255; }
    c.putImageData(img, x, y);
    [x, y] = at(2); g = c.createLinearGradient(x, y + 64, x + 128, y + 64); g.addColorStop(0, 'rgba(255,200,120,0)'); g.addColorStop(0.7, 'rgba(255,230,180,.9)'); g.addColorStop(1, 'rgba(255,255,255,1)'); c.fillStyle = g; c.fillRect(x + 4, y + 58, 120, 12);
    [x, y] = at(3); c.save(); c.translate(x + 64, y + 64);
    for (let k = 0; k < 5; k++) { c.rotate(TAU / 5 + 0.3); const gg = c.createLinearGradient(0, 0, 60, 0); gg.addColorStop(0, 'rgba(255,250,220,1)'); gg.addColorStop(1, 'rgba(255,160,60,0)'); c.fillStyle = gg; c.beginPath(); c.moveTo(0, -7); c.lineTo(62, 0); c.lineTo(0, 7); c.fill(); }
    const g2 = c.createRadialGradient(0, 0, 0, 0, 0, 30); g2.addColorStop(0, 'rgba(255,255,240,1)'); g2.addColorStop(1, 'rgba(255,180,80,0)'); c.fillStyle = g2; c.fillRect(-32, -32, 64, 64); c.restore();
  });
}

// ===== renderer-side effects simulation (visual only; never touches gameplay) =====
class FxSim {
  constructor(r) { this.r = r; this.p = []; this.delayed = []; this.debris = []; }
  spawn(o) { if (this.p.length > 2600) return; o.t = 0; o.vx = o.vx || 0; o.vy = o.vy || 0; o.vz = o.vz || 0; o.rot = o.rot === undefined ? Math.random() * TAU : o.rot; this.p.push(o); }
  later(t, fn) { this.delayed.push({ t, fn }); }
  explosion(x, y, r, big) {
    const h = this.r.hAt(x, y), k = clamp(r / 8, 0.4, 2.6);
    this.spawn({ sys: 'fire', x, y, z: h + 1, life: 0.12, s0: 6 * k, s1: 14 * k, frame: 0, col: [1, 0.85, 0.6], a0: 2.2 });
    for (let i = 0; i < 5 + k * 4; i++) { const a = Math.random() * TAU, sp = rand(2, 8) * k; this.spawn({ sys: 'fire', x: x + rand(-1, 1) * k, y: y + rand(-1, 1) * k, z: h + rand(0.5, 2) * k, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(3, 9) * k, drag: 3.5, life: rand(0.35, 0.7) * (0.8 + k * 0.2), s0: rand(1.5, 3) * k, s1: rand(4, 7) * k, frame: 1, col: [1, 0.55, 0.2], a0: 1.6, fire: true, vrot: rand(-2, 2) }); }
    for (let i = 0; i < 8 + k * 6; i++) { const a = Math.random() * TAU, sp = rand(12, 34) * Math.sqrt(k); this.spawn({ sys: 'fire', x, y, z: h + 0.8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(6, 22) * Math.sqrt(k), grav: 22, drag: 0.6, life: rand(0.4, 1.1), s0: 0.6, s1: 0.2, frame: 0, col: [1, 0.7, 0.35], a0: 1.6 }); }
    for (let i = 0; i < 6 + k * 5; i++) { const a = Math.random() * TAU, sp = rand(1, 4) * k; this.spawn({ sys: 'smoke', x: x + Math.cos(a) * k, y: y + Math.sin(a) * k, z: h + rand(0.5, 2) * k, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(1.5, 4) * k, drag: 0.9, life: rand(4, 9) * (0.7 + k * 0.3), s0: rand(3, 5) * k, s1: rand(9, 15) * k, frame: i % 4, col: [0.2, 0.18, 0.16], col1: [0.5, 0.47, 0.43], a0: 0.85, delay: rand(0.03, 0.2) }); }
    for (let i = 0; i < 10 + k * 6; i++) { const a = i / (10 + k * 6) * TAU, sp = rand(9, 15) * k; this.spawn({ sys: 'smoke', x, y, z: h + 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0.4, drag: 2.6, life: rand(2, 4), s0: 2 * k, s1: rand(6, 10) * k, frame: i % 4, col: [0.52, 0.44, 0.33], a0: 0.55 }); }
    const nd = Math.round(6 + k * 8); for (let i = 0; i < nd; i++) { const a = Math.random() * TAU, sp = rand(4, 16) * Math.sqrt(k); this.debris.push({ x, y, z: h + 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(8, 22) * Math.sqrt(k), s: rand(0.12, 0.35) * Math.sqrt(k), t: 0, life: rand(4, 7), rx: Math.random() * 6, ry: Math.random() * 6, w: rand(4, 12), dark: Math.random() < 0.5 }); }
    this.r.light(x, h + 3, y, 60 * k * k, 1.0, 0.6, 0.3, 0.35 + k * 0.1, 25 * k + 20);
    if (big) this.r.flash = Math.min(0.35, this.r.flash + 0.12 * k);
  }
  impact(x, y, big) {
    const h = this.r.hAt(x, y), t = this.r.m.typeAt(x, y), water = t === T.WATER, stone = t === T.BUILDING || t === T.WALL || t === T.ROAD || t === T.RUBBLE;
    const col = water ? [0.75, 0.8, 0.82] : stone ? [0.62, 0.58, 0.52] : [0.46, 0.38, 0.27];
    for (let i = 0; i < (big ? 4 : 2); i++) this.spawn({ sys: 'smoke', x: x + rand(-0.3, 0.3), y: y + rand(-0.3, 0.3), z: h + 0.2, vz: rand(1.5, 4), vx: rand(-1, 1), vy: rand(-1, 1), drag: 2.5, life: rand(0.6, 1.4), s0: 0.4, s1: big ? 2.5 : 1.4, frame: i % 4, col, a0: water ? 0.6 : 0.7 });
    if (stone || Math.random() < 0.25) this.spawn({ sys: 'fire', x, y, z: h + 0.3, vz: rand(2, 5), vx: rand(-3, 3), vy: rand(-3, 3), grav: 18, life: 0.2, s0: 0.35, s1: 0.1, frame: 0, col: [1, 0.8, 0.5], a0: 1.3 });
  }
  muzzle(x, y, z, a, s) {
    this.spawn({ sys: 'fire', x: x + Math.cos(a) * s * 0.3, y: y + Math.sin(a) * s * 0.3, z, life: 0.07, s0: s * 1.3, s1: s * 1.6, frame: 3, col: [1, 0.85, 0.55], a0: 2 });
    if (s > 2) {
      this.r.light(x, z, y, 25 * s, 1, 0.75, 0.45, 0.12, 30);
      for (let i = 0; i < 6; i++) { const sp = rand(3, 9); this.spawn({ sys: 'smoke', x, y, z, vx: Math.cos(a + rand(-0.5, 0.5)) * sp, vy: Math.sin(a + rand(-0.5, 0.5)) * sp, vz: rand(0, 1.5), drag: 2.2, life: rand(1.5, 3), s0: 0.8, s1: rand(3.5, 6), frame: i % 4, col: [0.72, 0.7, 0.66], a0: 0.55 }); }
      for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) { const aa = a + sd * 1.4 + rand(-0.2, 0.2), sp = rand(4, 8); this.spawn({ sys: 'smoke', x, y, z: z - 1, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, drag: 3, life: 1.6, s0: 1, s1: 4, frame: i, col: [0.55, 0.48, 0.38], a0: 0.4 }); }
    }
  }
  update(dt) {
    for (const d of this.delayed) d.t -= dt; const due = this.delayed.filter(d => d.t <= 0); this.delayed = this.delayed.filter(d => d.t > 0); for (const d of due) d.fn();
    const wx = 0.9, wy = -0.35;
    for (const p of this.p) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.t += dt; const dr = Math.exp(-(p.drag || 0) * dt);
      p.vx *= dr; p.vy *= dr; p.vz = p.vz * dr - (p.grav || 0) * dt;
      if (p.sys === 'smoke') { p.vx += wx * dt * 0.6; p.vy += wy * dt * 0.6; p.vz += (p.buoy || 0.35) * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += (p.vrot || 0.15) * dt;
    }
    this.p = this.p.filter(p => p.t < p.life);
    for (const d of this.debris) {
      d.t += dt; if (d.rest) continue; d.vz -= 24 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.w * dt; d.ry += d.w * 0.7 * dt;
      const g = this.r.hAt(d.x, d.y); if (d.z < g + d.s * 0.5) { d.z = g + d.s * 0.5; d.vz *= -0.35; d.vx *= 0.5; d.vy *= 0.5; d.w *= 0.5; if (Math.abs(d.vz) < 1.2) d.rest = true; }
      if (Math.random() < dt * 8 && d.t < 1.2 && !d.rest) this.spawn({ sys: 'smoke', x: d.x, y: d.y, z: d.z, life: 0.8, s0: 0.4, s1: 1.4, frame: 0, col: [0.4, 0.36, 0.3], a0: 0.4 });
    }
    this.debris = this.debris.filter(d => d.t < d.life);
    if (this.debris.length > 500) this.debris.splice(0, this.debris.length - 500);
  }
  draw(fire, smoke) {
    for (const p of this.p) {
      if (p.delay > 0) continue;
      const k = p.t / p.life, s = lerp(p.s0, p.s1, 1 - Math.pow(1 - k, 2.2));
      let a = p.a0 * (p.sys === 'smoke' ? Math.min(1, k * 8) * Math.pow(1 - k, 1.3) : (1 - k));
      let c = p.col; if (p.col1) c = [lerp(p.col[0], p.col1[0], k), lerp(p.col[1], p.col1[1], k), lerp(p.col[2], p.col1[2], k)];
      if (p.fire) { const h = 1 - k; c = [1 * (0.6 + h * 0.6), 0.25 + h * 0.6, 0.06 + h * h * 0.5]; if (k > 0.55 && Math.random() < 0.02) this.spawn({ sys: 'smoke', x: p.x, y: p.y, z: p.z, vz: 2, life: 3, s0: s * 0.6, s1: s * 1.6, frame: 1, col: [0.12, 0.11, 0.1], a0: 0.6 }); }
      if (p.sys === 'fire') fire.add(p.x, p.y, p.z, s, p.rot, p.frame, c[0], c[1], c[2], a);
      else smoke.add(p.x, p.y, p.z, s, p.rot, p.frame + Math.min(k, 0.98) * (p.buoy === 0 ? 0.4 : 1), c[0], c[1], c[2], a);
    }
  }
}

// ===== grass clumps near the camera (wind-animated, alpha-tested) =====
class GrassField {
  constructor(r, density) {
    this.r = r; this.m = r.m; this.density = density; this.cx = -1e9; this.cy = -1e9; this.N = Math.round(26000 * density);
    const tex = canvasTex(256, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) { const x = 6 + Math.random() * (w - 12), bh = h * (0.45 + Math.random() * 0.55), lean = (Math.random() - 0.5) * 30, bw = 2 + Math.random() * 3, l = 150 + Math.random() * 105 | 0;
        c.fillStyle = `rgb(${l},${l},${l})`; c.beginPath(); c.moveTo(x - bw, h); c.quadraticCurveTo(x + lean * 0.3, h - bh * 0.6, x + lean, h - bh); c.quadraticCurveTo(x + lean * 0.3 + bw * 0.3, h - bh * 0.6, x + bw, h); c.fill(); }
    });
    tex.encoding = THREE.sRGBEncoding;
    const P = []; for (let k = 0; k < 4; k++) { const q = new THREE.PlaneGeometry(1.0, 0.55); q.translate(0, 0.275, 0); q.rotateX(-0.55); q.translate(0, 0, 0.12); q.rotateY(k * Math.PI / 2 + 0.4); P.push(q); }
    const geo = mergeGeoms(P); { const uv = []; for (let k = 0; k < 4; k++) uv.push(0, 1, 1, 1, 0, 0, 1, 0); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
    for (let i = 0; i < geo.attributes.normal.count; i++) geo.attributes.normal.setXYZ(i, 0, 1, 0);
    const mat = r.injectFog(new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 }), false, false, true);
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = sh => { prev(sh); sh.uniforms.uTime = r.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vGy;')
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position); vec3 wp_ = (instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float bend_ = position.y*position.y;
          float gust_ = sin(uTime*1.3 + wp_.x*0.05 - wp_.z*0.03)*0.5 + 0.5; transformed.x += (sin(uTime*2.4 + wp_.x*0.6 + wp_.z*0.4)*0.18 + gust_*0.35)*bend_; transformed.z += cos(uTime*2.0 + wp_.z*0.7)*0.1*bend_; vGy = position.y;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGy;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= (0.8 + 0.6*clamp(vGy/0.5, 0.0, 1.0))*1.65;');
    };
    this.im = new THREE.InstancedMesh(geo, mat, this.N); this.im.setColorAt(0, new THREE.Color('#a08a42')); this.im.count = 0; this.im.frustumCulled = false; this.im.receiveShadow = true; this.im.renderOrder = 1; mat.depthWrite = false; r.scene.add(this.im);
  }
  update(cam, dist) {
    this.im.visible = dist < 420; if (!this.im.visible) return;
    if (Math.hypot(cam.x - this.cx, cam.y - this.cy) < 22) return;
    this.cx = cam.x; this.cy = cam.y;
    const m = this.m, R = 150, TD = this.td || (this.td = this.r.tctx.getImageData(0, 0, this.r.terrain.width, this.r.terrain.height)), TW = this.r.terrain.width, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), C2 = new THREE.Color();
    let n = 0; const step = 1.7 / Math.sqrt(this.density);
    const x0 = Math.floor((cam.x - R) / step) * step, y0 = Math.floor((cam.y - R) / step) * step;
    for (let y = y0; y < cam.y + R && n < this.N; y += step) for (let x = x0; x < cam.x + R && n < this.N; x += step) {
      if ((x - cam.x) ** 2 + (y - cam.y) ** 2 > R * R) continue;
      if (this.r.crBare && this.r.crBare(x, y)) continue;
      const hsh = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1, h2 = Math.abs(Math.sin(x * 39.34 + y * 11.13) * 23421.631) % 1;
      const px = x + (hsh - 0.5) * step, py = y + (h2 - 0.5) * step; if (!m.inside(px, py)) continue;
      const t = m.t[m.idx(px, py)];
      let sc, col;
      if (t === T.GRASS || t === T.ORCHARD) { if (hsh > 0.75) continue; sc = 0.8 + h2 * 0.7; col = h2 < 0.5 ? '#a08a42' : '#8c8a3e'; }
      else if (t === T.WHEAT) { sc = 1.3 + h2 * 0.4; col = '#c9a456'; }
      else if (t === T.FIELD) { if (hsh > 0.55) continue; sc = 0.55 + h2 * 0.3; col = '#7f8a3a'; }
      else if (t === T.HEDGE || t === T.FOREST) { if (hsh > 0.35) continue; sc = 1 + h2 * 0.6; col = '#6d6a32'; }
      else continue;
      Q.setFromAxisAngle(Y, hsh * 6.28); S.set(sc * (t === T.WHEAT ? 0.8 : 1), sc, sc); V.set(px, this.r.hAt(px, py) - 0.05, py);
      const o = ((Math.floor(py * PXT) * TW) + Math.floor(px * PXT)) * 4, tint = 1.05 + hsh * 0.3; C.setRGB(TD.data[o] / 255, TD.data[o + 1] / 255, TD.data[o + 2] / 255).convertSRGBToLinear().lerp(C2.set(col), 0.25).multiplyScalar(tint);
      this.im.setMatrixAt(n, M.compose(V, Q, S)); this.im.setColorAt(n, C); n++;
    }
    this.im.count = n; this.im.instanceMatrix.needsUpdate = true; if (this.im.instanceColor) this.im.instanceColor.needsUpdate = true;
  }
}
