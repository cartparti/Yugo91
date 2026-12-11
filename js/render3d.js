'use strict';
// ---------- 3D renderer: isometric, low warm sun, autumn 1991 ----------
THREE.ColorManagement.legacyMode = false;
const PXT = 2; // terrain texture px per metre
const SOLDIER_SCALE = 1.05; // a man of about 1.75 m, beside 2.9 m storeys and 2 m doors

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function mergeGeoms(list) {
  const pos = [], nor = [], idx = []; let off = 0;
  for (const g0 of list) {
    const g = g0.index ? g0 : g0; const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
function lumpy(geo, amt, seed) {
  const n = makeNoise(seed), p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + (n(v.x * 1.7 + 5, v.y * 1.7 + v.z * 1.3) - 0.5) * amt; p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
  geo.computeVertexNormals(); return geo;
}

// graphics presets: pixel ratio cap, shadow map size, soft shadows, antialias, forest density
// post: HDR post chain; ao: screen-space ambient occlusion; grass: density of near-camera grass; lights: dynamic light pool
const GFX = {
  low: { pr: 1.75, shadow: 1024, soft: false, aa: true, trees: 0.55, post: false, ao: false, grass: 0, lights: 1, fx: 1600, minScale: 0.75, soldierLod: 0.6 },
  medium: { pr: 2, shadow: 2048, soft: false, aa: false, trees: 0.8, post: true, ao: false, grass: 0.45, lights: 2, fx: 3000, minScale: 0.75, soldierLod: 0.8 },
  // phones: everything that costs per pixel or per vertex is cut so the frame fits 25 ms (40 fps) on a mid-range handset
  mobile: { pr: 1, shadow: 1024, soft: false, aa: true, trees: 0.5, post: false, ao: false, grass: 0, lights: 1, fx: 1200, minScale: 0.6, soldierLod: 0.5, mobile: true, treeShadow: false, lod: 240, fps: 45 },
  high: { pr: 2, shadow: 4096, soft: true, aa: false, trees: 1, post: true, ao: true, aoHalf: true, aoSamples: 12, grass: 1, lights: 4, fx: 4600, minScale: 0.75 },
};

class Renderer {
  constructor(canvas, game) {
    this.cv = canvas; this.g = game; const m = game.map; this.m = m;
    this.q = Object.assign({}, GFX[game.gfx] || GFX.high); // a copy: the frame-rate governor may lower it during the battle
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: this.q.aa, powerPreference: 'high-performance' });
    this.gl.outputEncoding = THREE.sRGBEncoding; this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 0.92;
    this.uTime = { value: 0 };
    this.gl.shadowMap.enabled = this.q.shadow > 0; this.gl.shadowMap.type = this.q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.haze = new THREE.Color('#b8b29a'); this.scene.background = new THREE.Color('#2a2b22'); this.scene.fog = new THREE.Fog(this.haze, 800, 2400);
    this.camera = new THREE.PerspectiveCamera(30, 1, 5, 6000);
    this.ov = document.getElementById('ov'); this.octx = this.ov.getContext('2d');
    // camera state
    this.cam = { x: 230, y: m.H / 2, z: 1 }; this.dist = 420; this.yaw = Math.PI * 0.75; this.yawT = this.yaw; this.pitch = 0.92; this.shake = 0;
    // lights
    // hour of the battle: sun height and colour (the player is always in the west)
    const HR = { morning: { d: [0.62, 0.36, -0.42], c: '#ffd2a0', i: 1.8, hz: '#c4bca4', hm: 0.26, ex: 0.95 }, noon: { d: [-0.55, 0.62, -0.5], c: '#ffe2b8', i: 2.1, hz: '#b8b29a', hm: 0.22, ex: 0.92 }, dusk: { d: [-0.7, 0.24, 0.45], c: '#ffae6a', i: 1.65, hz: '#a89074', hm: 0.18, ex: 1.0 } }[game.hour] || null;
    let hr = HR || { d: [-0.55, 0.62, -0.5], c: '#ffe2b8', i: 2.1, hz: '#b8b29a', hm: 0.22, ex: 0.92 };
    if (this.weatherSky) hr = this.weatherSky(hr, game);
    this.haze.set(hr.hz); this.scene.fog.color = this.haze; this.gl.toneMappingExposure = hr.ex; this.hourEx = hr.ex;
    this.sunDir = new THREE.Vector3(...hr.d).normalize();
    this.scene.environment = buildSky(this.gl, this.sunDir); if (hr.night) this.scene.environment = null;
    this.hemi = new THREE.HemisphereLight(hr.sky || '#cfdbe8', hr.gnd || '#5e4a2c', hr.hm); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(hr.c, hr.i); this.sun.castShadow = true;
    if (this.q.post) { try { this.post = new Post(this.gl, this.q); } catch (e) { console.warn('post-processing unavailable', e); this.post = null; } }
    if (this.post) this.gl.toneMapping = THREE.NoToneMapping;
    this.sun.shadow.mapSize.set(this.q.shadow || 512, this.q.shadow || 512); this.sun.shadow.bias = -0.00025; this.sun.shadow.normalBias = this.q.shadow >= 4096 ? 0.12 : 0.3;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    // fog of war canvas
    this.fog = document.createElement('canvas'); this.fog.width = m.W / 4; this.fog.height = m.H / 4; this.fctx = this.fog.getContext('2d');
    this.fctx.fillStyle = '#000'; this.fctx.fillRect(0, 0, this.fog.width, this.fog.height);
    this.fogTex = new THREE.CanvasTexture(this.fog); this.fogTex.minFilter = THREE.LinearFilter;
    this.detailTex = canvasTex(256, 256, (c, w, h) => { const id = c.createImageData(w, h); const n = makeNoise(7); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (n(x / 11, y / 11) * 0.55 + n(x / 4, y / 4) * 0.33 + n(x / 1.6, y / 1.6) * 0.12) * 255; const o = (y * w + x) * 4; id.data[o] = id.data[o + 1] = id.data[o + 2] = v; id.data[o + 3] = 255; } c.putImageData(id, 0, 0); }, true);
    this.detailTex.encoding = THREE.LinearEncoding;
    this.leafTex = new THREE.CanvasTexture(seamlessNoiseCanvas(128, 41, 14, 3)); this.leafTex.wrapS = this.leafTex.wrapT = THREE.RepeatWrapping; this.leafTex.encoding = THREE.LinearEncoding;
    this.cloudTex = new THREE.CanvasTexture(seamlessNoiseCanvas(256, m.seed + 3, 48, 5)); this.cloudTex.wrapS = this.cloudTex.wrapT = THREE.RepeatWrapping;
    this.fogU = { fogMap: { value: this.fogTex }, fogSize: { value: new THREE.Vector2(m.W, m.H) }, detailMap: { value: this.detailTex }, cloudMap: { value: this.cloudTex }, leafMap: { value: this.leafTex }, uTime: this.uTime, uCut: { value: new THREE.Vector4(0, 0, 0, 0) }, uCutCam: { value: new THREE.Vector3() }, uCuts: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uCutN: { value: 0 }, uSnow: { value: game.weather === 'snow' ? 1 : 0 }, uWet: { value: game.weather === 'rain' ? 1 : 0 } };
    this.chimneys = [];
    this.buildTerrain();
    this.buildWater();
    this.buildVegetation();
    this.buildWalls();
    this.buildBuildings();
    this.buildBridges();
    this.buildFlags();
    this.buildSigns();
    this.buildProps();
    this.buildLights();
    this.buildFx();
    this.buildSoldierMeshes();
    if (this.q.grass > 0 && game.weather !== 'snow') this.grass = new GrassField(this, this.q.grass);
    this.vehMeshes = new Map(); this.wreckMeshes = new Map(); this.rsMode = loadPref('rs') || 'auto'; this.rscale = this.rsMode === 'perf' ? 0.7 : 1; this.autoRes = this.rsMode === 'auto'; this.ftAvg = 16; this.rsT = 3; this.noShake = loadPref('shake') === '0'; this.fpsCap = +(loadPref('fps') || 60);
    this.decalN = 0; this.texDirty = false; this.texT = 0;
    game.onRepaint = r => this.onRepaint(r);
    this.time = 0;
  }
  // ---------- shaders ----------
  injectFog(mat, detail, wind, cards) {
    const U = this.fogU;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFwp;\n#ifndef FL_UTIME\n#define FL_UTIME\nuniform float uTime;\n#endif')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 fwp_ = vec4(transformed,1.0);\n#ifdef USE_INSTANCING\nfwp_ = instanceMatrix*fwp_;\n#endif\nvFwp=(modelMatrix*fwp_).xyz;');
      if (wind) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position); { vec3 wp_ = (instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float hh_ = max(position.y + 0.7, 0.0);
        float gust_ = sin(uTime*0.45 + wp_.x*0.012)*0.5 + 0.7; transformed.x += (sin(uTime*1.25 + wp_.x*0.05 + wp_.z*0.03)*0.03*gust_ + sin(uTime*4.7 + position.y*3.0 + position.z*2.0 + wp_.z)*0.008)*hh_; transformed.z += (cos(uTime*1.05 + wp_.z*0.05)*0.022*gust_ + cos(uTime*5.3 + position.x*3.0)*0.006)*hh_; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFwp; uniform sampler2D fogMap; uniform sampler2D detailMap; uniform vec2 fogSize; uniform sampler2D cloudMap; uniform float uTime; uniform vec4 uCut; uniform vec3 uCutCam; uniform sampler2D leafMap;\nuniform vec4 uCuts[8]; uniform int uCutN; uniform float uSnow; uniform float uWet;\nfloat cutK_(vec4 c){ if (c.w <= 0.0 || vFwp.y < c.y + 0.8) return 0.0; vec3 ab_ = uCutCam - c.xyz; float t_ = clamp(dot(vFwp - c.xyz, ab_)/dot(ab_, ab_), 0.0, 1.0); float d_ = length(vFwp - c.xyz - ab_*t_); return 1.0 - smoothstep(c.w*0.55, c.w, d_); }')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + (wind ? `{ float kk_ = cutK_(uCut); for (int i_ = 0; i_ < 8; i_++) { if (i_ >= uCutN) break; kk_ = max(kk_, cutK_(uCuts[i_])); }
          if (kk_ > 0.0) { float bay_ = mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y)*2.0, 4.0)*0.25 + mod(floor(gl_FragCoord.y*0.5), 2.0)*0.125; if (bay_ < kk_*0.94) discard; } }` : ''))
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + (detail ? 'float dt_ = texture2D(detailMap, vFwp.xz/3.5).r*0.6 + texture2D(detailMap, vFwp.xz/23.0).r*0.4; diffuseColor.rgb *= 0.72 + dt_*0.56;' : ''))
.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + (cards ? 'normal *= faceDirection;' : ''))
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (detail ? `{ float h0_ = texture2D(detailMap, vFwp.xz/4.0).r*0.4 + texture2D(detailMap, vFwp.xz/13.0).r*0.6; vec3 dpx_ = dFdx(-vViewPosition), dpy_ = dFdy(-vViewPosition); float dhx_ = dFdx(h0_), dhy_ = dFdy(h0_);
          vec3 r1_ = cross(dpy_, normal), r2_ = cross(normal, dpx_); float det_ = dot(dpx_, r1_); vec3 gr_ = sign(det_)*(dhx_*r1_ + dhy_*r2_)*0.15*(1.0 - smoothstep(140.0, 420.0, length(vViewPosition))); normal = normalize(abs(det_)*normal - gr_); }` : ''))
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + (mat.transparent ? '' : `{ vec3 wn_ = normalize(cross(dFdx(vFwp), dFdy(vFwp))); float up_ = abs(wn_.y);
          if (uSnow > 0.0) { float pn_ = texture2D(detailMap, vFwp.xz/7.0).r*0.6 + texture2D(detailMap, vFwp.xz/31.0).r*0.4; float sn_ = smoothstep(0.42, 0.78, up_) * smoothstep(0.18, 0.42, pn_ + 0.12) * uSnow;
            #ifdef USE_FOG
            sn_ *= 1.0 - fogFactor;
            #endif
            float l_ = dot(gl_FragColor.rgb, vec3(.3,.59,.11)); gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.84,0.88,0.95)*clamp(l_*2.4 + 0.06, 0.1, 1.5), sn_); }
          if (uWet > 0.0) gl_FragColor.rgb *= 1.0 - 0.2*uWet*smoothstep(0.6, 0.9, up_); }`) + '\nfloat cl_ = texture2D(cloudMap, vFwp.xz/1100.0 + vec2(uTime*0.0035, -uTime*0.0014)).r; gl_FragColor.rgb *= mix(1.0, 0.66, smoothstep(0.46, 0.7, cl_));\nfloat fv_ = texture2D(fogMap, vFwp.xz/fogSize).a; vec3 gy_ = vec3(dot(gl_FragColor.rgb, vec3(.3,.59,.11))); gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(gl_FragColor.rgb, gy_, 0.55)*0.62, fv_);');
    };
    return mat;
  }
  // ---------- terrain ----------
  buildTerrain() {
    const m = this.m, gw = m.gw, gh = m.gh;
    const hc = new Float32Array((gw + 1) * (gh + 1));
    for (let j = 0; j <= gh; j++) for (let i = 0; i <= gw; i++) {
      let s = 0, n = 0, water = false;
      for (const [di, dj] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const ci = i + di, cj = j + dj; if (ci < 0 || cj < 0 || ci >= gw || cj >= gh) continue; const k = cj * gw + ci; s += m.h[k]; n++; if (m.t[k] === T.WATER || m.t[k] === T.BRIDGE) water = true; }
      hc[j * (gw + 1) + i] = s / n - (water ? 1.8 : 0);
    }
    this.hc = hc;
    const pos = new Float32Array((gw + 1) * (gh + 1) * 3), uv = new Float32Array((gw + 1) * (gh + 1) * 2);
    for (let j = 0; j <= gh; j++) for (let i = 0; i <= gw; i++) { const k = j * (gw + 1) + i; pos[k * 3] = i * CS; pos[k * 3 + 1] = hc[k]; pos[k * 3 + 2] = j * CS; uv[k * 2] = i / gw; uv[k * 2 + 1] = 1 - j / gh; }
    const idx = new Uint32Array(gw * gh * 6); let o = 0;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const a = j * (gw + 1) + i, b = a + 1, c = a + gw + 1, d = c + 1; idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeVertexNormals();
    this.terrain = document.createElement('canvas'); this.terrain.width = m.W * PXT; this.terrain.height = m.H * PXT;
    this.tctx = this.terrain.getContext('2d');
    paintTerrain3D(m, this.tctx, null, this);
    this.terrTex = new THREE.CanvasTexture(this.terrain); this.terrTex.encoding = THREE.sRGBEncoding; this.terrTex.anisotropy = 8;
    const mat = this.injectFog(new THREE.MeshStandardMaterial({ map: this.terrTex, roughness: 1, metalness: 0 }), true);
    this.ground = new THREE.Mesh(geo, mat); this.ground.receiveShadow = true; this.scene.add(this.ground);
    // surrounding land beyond the map
    const out = new THREE.Mesh(new THREE.PlaneGeometry(m.W * 4, m.H * 4), new THREE.MeshStandardMaterial({ color: '#4a4430', roughness: 1 }));
    out.rotation.x = -Math.PI / 2; out.position.set(m.W / 2, -3, m.H / 2); this.scene.add(out);
  }
  hAt(x, y) {
    const gw = this.m.gw, fx = clamp(x / CS, 0, gw - 0.001), fy = clamp(y / CS, 0, this.m.gh - 0.001);
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, hc = this.hc, k = j * (gw + 1) + i;
    return lerp(lerp(hc[k], hc[k + 1], u), lerp(hc[k + gw + 1], hc[k + gw + 2], u), v);
  }
  buildWater() {
    const m = this.m, pts = [], idx = [];
    let n = 0;
    for (let y = -10; y <= m.H + 10; y += 5) {
      const rx = m.riverX(y);
      const lvl = Math.min(this.hAt(rx - 13, clamp(y, 0, m.H)), this.hAt(rx + 13, clamp(y, 0, m.H))) - 0.45;
      pts.push(rx - 11.5, lvl, y, rx + 11.5, lvl, y);
      if (n) { const a = (n - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      n++;
    }
    const uvs = []; for (let k = 0; k < pts.length; k += 3) uvs.push(pts[k] / 9, pts[k + 2] / 9);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
    const nm = new THREE.CanvasTexture(normalFromHeight(seamlessNoiseCanvas(256, 77, 18, 4), 6)); nm.wrapS = nm.wrapT = THREE.RepeatWrapping;
    this.waterMat = this.injectFog(new THREE.MeshStandardMaterial({ color: '#1d2e30', roughness: 0.05, metalness: 0.05, normalMap: nm, normalScale: new THREE.Vector2(0.45, 0.45), transparent: true, opacity: 0.93, envMapIntensity: 1.6 }));
    const w = new THREE.Mesh(g, this.waterMat); w.receiveShadow = true; this.scene.add(w);
  }
  // ---------- vegetation ----------
  buildVegetation() {
    const m = this.m, r = mulberry32(m.seed + 5), n = makeNoise(m.seed + 77);
    const trees = [], bushes = [];
    this.treeCell = new Map();
    for (let cy = 0; cy < m.gh; cy++) for (let cx = 0; cx < m.gw; cx++) {
      const i = cy * m.gw + cx, t = m.t[i], x = cx * CS, y = cy * CS;
      if (t === T.FOREST && r() < 0.8 * this.q.trees) {
        const kindR = r(); const kind = kindR < 0.14 ? 'pine' : kindR < 0.26 ? 'birch' : 'oak';
        trees.push({ x: x + r() * CS, y: y + r() * CS, s: 0.8 + r() * 0.55, kind, cell: i, hue: n(x / 120, y / 120) * 0.7 + r() * 0.3 });
      } else if (t === T.ORCHARD) {
        const ox = Math.round(x / 7) * 7 + 3, oy = Math.round(y / 7) * 7 + 3;
        if (ox >= x && ox < x + CS && oy >= y && oy < y + CS) trees.push({ x: ox + r() * 0.6, y: oy + r() * 0.6, s: 0.42 + r() * 0.12, kind: 'fruit', cell: i, hue: r() });
      } else if (t === T.HEDGE) {
        for (let k = 0; k < 2; k++) bushes.push({ x: x + r() * CS, y: y + r() * CS, s: 0.8 + r() * 0.7, hue: r(), cell: i });
        if (r() < 0.12) trees.push({ x: x + r() * CS, y: y + r() * CS, s: 0.9 + r() * 0.4, kind: r() < 0.3 ? 'birch' : 'oak', cell: i, hue: r() });
      } else if ((t === T.GRASS || t === T.FIELD) && r() < 0.0035) trees.push({ x: x + r() * CS, y: y + r() * CS, s: 1 + r() * 0.4, kind: 'oak', cell: -1, hue: r() });
    }
    // geometries
        // crowns: a few overlapping lobes with normals bent out from the crown centre, so the canopy shades soft and round
    // (no faceting, no alpha-tested cards: cheaper on phones and cleaner up close)
    const crownGeo = (() => {
      const lobes = this.q.mobile ? [[0, 0, 0, 0.82, 0], [0.32, 0.22, -0.2, 0.52, 0], [-0.3, 0.14, 0.26, 0.5, 0]] : [[0, 0, 0, 0.8, 1], [0.32, 0.22, -0.2, 0.5, 0], [-0.3, 0.14, 0.26, 0.48, 0], [0.05, -0.28, 0.3, 0.42, 0]];
      const pos = [], nor = [], idx = [], col = []; let off = 0; const nz = makeNoise(41);
      for (const [lx, ly, lz, lr, det] of lobes) {
        const g = new THREE.IcosahedronGeometry(lr, det), P = g.attributes.position;
        for (let i = 0; i < P.count; i++) {
          let x = P.getX(i), y = P.getY(i), z = P.getZ(i); const k = 1 + (nz(x * 2.1 + lx * 5 + 3, y * 2.1 + z * 1.7) - 0.5) * 0.28; x *= k; y *= k * 0.92; z *= k;
          const px = x + lx, py = y + ly, pz = z + lz; pos.push(px, py, pz);
          const a = new THREE.Vector3(x, y, z).normalize(), c = new THREE.Vector3(px, py + 0.15, pz).normalize(); a.multiplyScalar(0.45).addScaledVector(c, 0.55).normalize(); nor.push(a.x, a.y, a.z);
          idx.push(off + i);
          const ao = clamp(0.5 + (py + 0.75) * 0.4, 0.42, 1) * (det ? 1 : 0.86); col.push(ao, ao, ao);
        }
        off += P.count;
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
    })();
    const pineGeo = lumpy(mergeGeoms([new THREE.ConeGeometry(1, 1.3, 9, 2).translate(0, 0.65, 0), new THREE.ConeGeometry(0.85, 1.15, 9, 2).translate(0, 1.25, 0), new THREE.ConeGeometry(0.66, 1.0, 9, 2).translate(0, 1.8, 0), new THREE.ConeGeometry(0.45, 0.9, 8, 1).translate(0, 2.35, 0), new THREE.ConeGeometry(0.22, 0.7, 6, 1).translate(0, 2.8, 0)]), 0.22, 4);
    const trunkGeo = new THREE.CylinderGeometry(0.6, 1, 1, this.q.mobile ? 4 : 5, 1, true).translate(0, 0.5, 0);
    // far away a crown is one lumpy blob and a pine one cone, and the trunk is not drawn at all
    const farCrown = (() => { const g = new THREE.IcosahedronGeometry(0.95, 0); g.translate(0, -0.05, 0); const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const y = g.attributes.position.getY(i), a = clamp(0.62 + y * 0.35, 0.42, 1); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = a; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; })();
    const farPine = new THREE.ConeGeometry(0.95, 3.0, 5, 1).translate(0, 1.5, 0);
    const leafMat = this.injectFog(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, vertexColors: true }), false, true, false);
    { const pv = leafMat.onBeforeCompile; leafMat.onBeforeCompile = sh => { pv(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 lq_ = vec2(vFwp.x + vFwp.y*0.55, vFwp.z - vFwp.y*0.45); float lf_ = texture2D(leafMap, lq_/2.4).r*0.45 + texture2D(leafMap, lq_/5.5).r*0.55; diffuseColor.rgb *= 0.68 + lf_*0.5; }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 lq_ = vec2(vFwp.x + vFwp.y*0.55, vFwp.z - vFwp.y*0.45); float h0_ = texture2D(leafMap, lq_/1.6).r*0.65 + texture2D(leafMap, lq_/5.5).r*0.35; vec3 dpx_ = dFdx(-vViewPosition), dpy_ = dFdy(-vViewPosition); float dhx_ = dFdx(h0_), dhy_ = dFdy(h0_);
        vec3 r1_ = cross(dpy_, normal), r2_ = cross(normal, dpx_); float det_ = dot(dpx_, r1_); vec3 gr_ = sign(det_)*(dhx_*r1_ + dhy_*r2_)*${this.q.ao ? '0.35' : '0.0'}*(1.0 - smoothstep(150.0, 450.0, length(vViewPosition))); normal = normalize(abs(det_)*normal - gr_); }`); }; leafMat.customProgramCacheKey = () => 'canopy'; }
    const bushMat = this.injectFog(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }), false, true);
    const trunkMat = this.injectFog(new THREE.MeshStandardMaterial({ roughness: 1, color: '#ffffff' }), false, true);
    // instancing is split into spatial chunks so frustum culling (camera and shadow) skips what is off screen
    const CH = 250, chunks = new Map(), chunkOf = (x, y) => { const k = Math.floor(x / CH) + ',' + Math.floor(y / CH); if (!chunks.has(k)) chunks.set(k, { cx: (Math.floor(x / CH) + 0.5) * CH, cy: (Math.floor(y / CH) + 0.5) * CH, trees: [], bushes: [] }); return chunks.get(k); };
    for (const t of trees) chunkOf(t.x, t.y).trees.push(t); for (const b of bushes) chunkOf(b.x, b.y).bushes.push(b);
    const autumn = ['#5f6b2a', '#717a2c', '#8c8a2e', '#b3862a', '#c9962c', '#d6a42f', '#b8642a', '#9a4c24', '#56652c'];
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();
    const tsh = this.q.treeShadow !== false;
    const mkIM = (geo, mat, n, ch) => { const g = geo.clone(); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(ch.cx, 40, ch.cy), CH * 0.75 + 30); const im = new THREE.InstancedMesh(g, mat, Math.max(1, n)); im.castShadow = tsh; im.receiveShadow = true; this.scene.add(im); return im; };
    // a far copy that shares the near one's instance data, so a felled tree falls in both
    const mkFar = (near, geo, ch) => { const g = geo.clone(); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(ch.cx, 40, ch.cy), CH * 0.75 + 30); const im = new THREE.InstancedMesh(g, near.material, near.instanceMatrix.count); im.instanceMatrix = near.instanceMatrix; im.instanceColor = near.instanceColor; im.count = near.count; im.castShadow = false; im.receiveShadow = false; im.visible = false; this.scene.add(im); return im; };
    this.treeChunks = []; const blobs = tsh ? null : [];
    for (const ch of chunks.values()) {
      const crowns = ch.trees.filter(t => t.kind !== 'pine'), pines = ch.trees.filter(t => t.kind === 'pine');
      const cIM = mkIM(crownGeo, leafMat, crowns.length, ch), pIM = mkIM(pineGeo, bushMat, pines.length, ch), tIM = mkIM(trunkGeo, trunkMat, ch.trees.length, ch);
      if (!crowns.length) cIM.count = 0; if (!pines.length) pIM.count = 0; if (!ch.trees.length) tIM.count = 0;
      let ci = 0, pi = 0;
      ch.trees.forEach((t, k) => {
        const h0 = this.hAt(t.x, t.y);
        let trunkH, cr;
        if (t.kind === 'pine') { trunkH = 2 * t.s; cr = 2.2 * t.s; }
        else if (t.kind === 'fruit') { trunkH = 1.4; cr = 2.6 * t.s * 2; }
        else if (t.kind === 'birch') { trunkH = 5 * t.s; cr = 2.4 * t.s; }
        else { trunkH = 3.6 * t.s; cr = 3.4 * t.s; }
        E.set(0, r() * TAU, 0); Q.setFromEuler(E);
        S.set(t.kind === 'birch' ? 0.18 : t.kind === 'fruit' ? 0.14 : 0.3 * t.s, trunkH + cr * 0.5, t.kind === 'birch' ? 0.18 : t.kind === 'fruit' ? 0.14 : 0.3 * t.s);
        P.set(t.x, h0 - 0.3, t.y); M.compose(P, Q, S); tIM.setMatrixAt(k, M);
        tIM.setColorAt(k, C.set(t.kind === 'birch' ? '#d8d3c4' : '#4a3c2c'));
        if (t.kind === 'pine') {
          S.set(cr, cr * 1.6, cr); P.set(t.x, h0 + trunkH * 0.5, t.y); M.compose(P, Q, S); pIM.setMatrixAt(pi, M);
          pIM.setColorAt(pi, C.set('#2d3d24').offsetHSL((r() - 0.5) * 0.02, -0.05, (r() - 0.5) * 0.05));
          t.im = pIM; t.ii = pi++;
        } else {
          S.set(cr, cr * (t.kind === 'birch' ? 1.5 : 1.05), cr); P.set(t.x, h0 + trunkH + cr * 0.55, t.y); M.compose(P, Q, S); cIM.setMatrixAt(ci, M);
          let col;
          if (t.kind === 'birch') col = r() < 0.75 ? '#d9b02e' : '#c98f22';
          else if (t.kind === 'fruit') col = r() < 0.6 ? '#7d7d2c' : '#a07a2a';
          else col = autumn[Math.floor(clamp(t.hue * autumn.length, 0, autumn.length - 1))];
          cIM.setColorAt(ci, C.set(col).offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * 0.08));
          t.im = cIM; t.ii = ci++;
        }
        t.tim = tIM; t.ti = k; if (blobs) blobs.push([t.x, t.y, t.kind === 'pine' ? cr * 0.95 : cr * 1.05, trunkH + cr * 0.6]);
        if (t.cell >= 0) { if (!this.treeCell.has(t.cell)) this.treeCell.set(t.cell, []); this.treeCell.get(t.cell).push(t); }
      });
      if (ch.bushes.length) {
        const bIM = mkIM(crownGeo, leafMat, ch.bushes.length, ch);
        ch.bushes.forEach((b, k) => {
          E.set(0, r() * TAU, 0); Q.setFromEuler(E); S.set(1.35 * b.s, 1.0 * b.s, 1.35 * b.s); P.set(b.x, this.hAt(b.x, b.y) + 0.75 * b.s, b.y);
          M.compose(P, Q, S); bIM.setMatrixAt(k, M);
          bIM.setColorAt(k, C.set(b.hue < 0.5 ? '#5d6a2c' : b.hue < 0.8 ? '#7a6f2a' : '#9a5a26').offsetHSL(0, 0, (r() - 0.5) * 0.08));
          if (!this.treeCell.has(b.cell)) this.treeCell.set(b.cell, []); this.treeCell.get(b.cell).push({ im: bIM, ii: k, bush: true });
          if (blobs) blobs.push([b.x, b.y, 1.2 * b.s, 1.2 * b.s]);
        });
        ch.bIM = bIM;
      }
      const near = [cIM, pIM, tIM].concat(ch.bIM ? [ch.bIM] : []), far = [];
      if (crowns.length) far.push(mkFar(cIM, farCrown, ch)); if (pines.length) far.push(mkFar(pIM, farPine, ch));
      this.treeChunks.push({ cx: ch.cx, cy: ch.cy, near, far, st: -1 });
    }
    // without tree shadows in the shadow map, each tree's shade is painted once onto the ground, cast away from the sun
    if (blobs && blobs.length) {
      const c = this.tctx, sd = this.sunDir, k = sd.y > 0.15 ? 1 / sd.y : 6, ox = -sd.x * k, oy = -sd.z * k, al = sd.y > 0.15 ? 0.34 : 0.18;
      c.save(); for (const [x, y, r, h] of blobs) { const off = Math.min(h * 0.55, 9), px = (x + ox * off / Math.max(1, k)) * PXT, py = (y + oy * off / Math.max(1, k)) * PXT, R = r * PXT;
        const gr = c.createRadialGradient(px, py, R * 0.2, px, py, R); gr.addColorStop(0, `rgba(18,16,8,${al})`); gr.addColorStop(1, 'rgba(18,16,8,0)'); c.fillStyle = gr; c.fillRect(px - R, py - R, R * 2, R * 2); }
      c.restore(); if (this.terrTex) this.terrTex.needsUpdate = true;
    }
  }
  // which tree chunks are drawn, and in how much detail: near ones whole, far ones as blobs, and at eye level nothing past the haze
  updateTreeLod() {
    if (!this.treeChunks) return;
    const cp = this.camera.position, fp = this.fpv, hideBeyond = fp ? (this.coarse ? 470 : 1000) + 180 : 1e9, lod = (this.q.lod || 520) + 177;
    const moved = Math.hypot(cp.x - (this.tlX || -1e9), cp.z - (this.tlY || -1e9)); if (moved < 12 && this.tlFp === !!fp) return; this.tlX = cp.x; this.tlY = cp.z; this.tlFp = !!fp;
    for (const c of this.treeChunks) { const d = Math.hypot(c.cx - cp.x, c.cy - cp.z), st = d > hideBeyond ? 0 : d > lod && c.far.length ? 1 : 2; if (st === c.st) continue; c.st = st;
      for (const im of c.near) im.visible = st === 2; for (const im of c.far) { im.visible = st === 1; im.count = c.near[im.geometry.type === 'ConeGeometry' ? 1 : 0].count; } }
    // houses lost in the haze cost a draw call each for the picture and the shadow map: drop them at eye level
    if (this.bMeshes && this.m.buildings) for (const b of this.m.buildings) { const g = this.bMeshes[b.id]; if (g) g.visible = Math.hypot((b.cx + b.w / 2) * CS - cp.x, (b.cy + b.h / 2) * CS - cp.z) < hideBeyond; }
  }
  buildWalls() {
    const m = this.m, cells = [];
    for (let i = 0; i < m.t.length; i++) if (m.t[i] === T.WALL) cells.push(i);
    const geo = lumpy(new THREE.BoxGeometry(1, 1, 1, 6, 2, 2), 0.18, 12);
    const tex = canvasTex(128, 32, (c, w, h) => { c.fillStyle = '#6d6252'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) for (let x = (y / 8 % 2) * 7; x < w; x += 14) { c.fillStyle = `hsl(35,${8 + Math.random() * 10}%,${36 + Math.random() * 16}%)`; c.beginPath(); c.ellipse(x + 7, y + 4, 6.5, 3.6, 0, 0, TAU); c.fill(); } }, true);
    const mat = this.injectFog(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    this.wallIM = new THREE.InstancedMesh(geo, mat, Math.max(1, cells.length));
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
    cells.forEach((i, k) => {
      const cx = i % m.gw, cy = (i / m.gw) | 0, x = cx * CS + CS / 2, y = cy * CS + CS / 2;
      const hor = m.t[i - 1] === T.WALL || m.t[i + 1] === T.WALL;
      E.set(0, hor ? 0 : Math.PI / 2, 0); Q.setFromEuler(E); S.set(CS + 0.6, 1.25, 0.75); P.set(x, this.hAt(x, y) + 0.12, y);
      M.compose(P, Q, S); this.wallIM.setMatrixAt(k, M);
    });
    this.wallIM.castShadow = true; this.wallIM.receiveShadow = true; this.scene.add(this.wallIM);
  }
  // ---------- buildings ----------
  wallTexture(kind, storeys) {
    const key = kind + storeys; this.wallTexCache = this.wallTexCache || {};
    if (this.wallTexCache[key]) return this.wallTexCache[key];
    const t = canvasTex(256, 128 * storeys, (c, w, h) => {
      const base = { cream: '#d9cfb3', white: '#e2ded2', yellow: '#d8c48f', pink: '#d4b2a0', brick: '#a6553a', wood: '#6b5641', church: '#ebe6da', raw: '#9c968a' }[kind];
      c.fillStyle = base; c.fillRect(0, 0, w, h);
      if (kind === 'raw') { // never rendered: orange hollow clay block in grey mortar, a concrete ring beam at every floor
        for (let y = 0; y < h; y += 11) for (let x = (y / 11 % 2) * 9 - 9; x < w; x += 18) { c.fillStyle = `hsl(${20 + Math.random() * 8},${58 + Math.random() * 14}%,${45 + Math.random() * 9}%)`; c.fillRect(x + 1, y + 1, 16, 9); c.fillStyle = 'rgba(80,40,20,.25)'; c.fillRect(x + 4, y + 3, 3, 5); c.fillRect(x + 11, y + 3, 3, 5); }
        for (let s2 = 0; s2 <= storeys; s2++) { const yb = h - s2 * 128; c.fillStyle = '#8f8b82'; c.fillRect(0, yb - 9, w, 9); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(0, yb - 2, w, 2); }
        c.fillStyle = '#8f8b82'; c.fillRect(0, 0, 9, h); c.fillRect(w - 9, 0, 9, h);
      }
      else if (kind === 'brick') { for (let y = 0; y < h; y += 6) for (let x = (y / 6 % 2) * 7; x < w; x += 14) { c.fillStyle = `hsl(${12 + Math.random() * 8},${45 + Math.random() * 15}%,${34 + Math.random() * 12}%)`; c.fillRect(x, y, 13, 5); } }
      else if (kind === 'wood') { for (let x = 0; x < w; x += 9) { c.fillStyle = `hsl(28,${20 + Math.random() * 10}%,${22 + Math.random() * 12}%)`; c.fillRect(x, 0, 8, h); } }
      else { for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '70,60,40' : '255,250,240'},${Math.random() * 0.07})`; c.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 10, 2 + Math.random() * 10); } const g = c.createLinearGradient(0, h - 26, 0, h); g.addColorStop(0, 'rgba(60,50,35,0)'); g.addColorStop(1, 'rgba(60,50,35,.35)'); c.fillStyle = g; c.fillRect(0, h - 26, w, 26); }
      if (kind === 'wood') { c.fillStyle = '#2b2219'; c.fillRect(w * 0.35, h - 90, w * 0.3, 90); return; }
      for (let s = 0; s < storeys; s++) {
        const y0 = h - (s + 1) * 128;
        for (let k = 0; k < 3; k++) {
          const x = 30 + k * 80, y = y0 + 34;
          if (s === 0 && k === 1 && kind !== 'church') { c.fillStyle = '#4a3a2a'; c.fillRect(x + 4, y0 + 40, 30, 88); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x + 4, y0 + 40, 30, 4); continue; }
          c.fillStyle = 'rgba(50,40,30,.35)'; c.fillRect(x - 3, y - 3, 44, 56);
          c.fillStyle = kind === 'church' ? '#3a4048' : '#28303a'; c.fillRect(x, y, 38, kind === 'church' ? 70 : 50);
          c.fillStyle = 'rgba(180,200,215,.25)'; c.fillRect(x + 2, y + 2, 15, 20);
          c.fillStyle = '#e8e2d4'; c.fillRect(x + 18, y, 2, 50); c.fillRect(x, y + 24, 38, 2);
          if (kind === 'raw' && s === storeys - 1 && storeys > 1 && Math.random() < 0.5) { c.fillStyle = 'rgba(200,210,215,.55)'; c.fillRect(x, y, 38, 50); c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(x + 4, y + 6, 26, 3); } // plastic sheeting over an empty frame
          if (kind !== 'church' && kind !== 'raw' && Math.random() < 0.6) { c.fillStyle = Math.random() < 0.5 ? '#5a4632' : '#4f5a3e'; c.fillRect(x - 12, y, 10, 50); c.fillRect(x + 40, y, 10, 50); }
        }
      }
    });
    this.wallTexCache[key] = t; return t;
  }
  roofTexture(kind) {
    this.roofTexCache = this.roofTexCache || {};
    if (this.roofTexCache[kind]) return this.roofTexCache[kind];
    const t = canvasTex(128, 128, (c, w, h) => {
      if (kind === 'tin') { c.fillStyle = '#7a7a72'; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 6) { c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(x, 0, 2, h); } for (let i = 0; i < 8; i++) { c.fillStyle = 'rgba(120,70,40,.25)'; c.fillRect(Math.random() * w, Math.random() * h, 20, 30); } return; }
      if (kind === 'slate') { c.fillStyle = '#5b5e60'; c.fillRect(0, 0, w, h); }
      else { c.fillStyle = '#a24f30'; c.fillRect(0, 0, w, h); }
      for (let y = 0; y < h; y += 8) for (let x = (y / 8 % 2) * 6; x < w; x += 12) {
        const l = kind === 'slate' ? 30 + Math.random() * 10 : 34 + Math.random() * 12;
        c.fillStyle = kind === 'slate' ? `hsl(210,4%,${l}%)` : `hsl(${12 + Math.random() * 8},${50 + Math.random() * 12}%,${l}%)`;
        c.fillRect(x, y, 11, 7); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x, y + 6, 11, 1.5);
      }
      for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(60,70,40,.18)'; c.beginPath(); c.arc(Math.random() * w, Math.random() * h, 6 + Math.random() * 12, 0, TAU); c.fill(); }
    }, true);
    this.roofTexCache[kind] = t; return t;
  }
  gable(w, d, hr, over) {
    const W = w / 2 + over, D = d / 2 + over, slope = Math.hypot(D, hr);
    const P = [], U = [];
    const quad = (a, b, c2, d2, ua) => { P.push(...a, ...b, ...c2, ...a, ...c2, ...d2); U.push(...ua[0], ...ua[1], ...ua[2], ...ua[0], ...ua[2], ...ua[3]); };
    quad([-W, 0, -D], [-W, hr, 0], [W, hr, 0], [W, 0, -D], [[0, 0], [0, slope / 2.2], [2 * W / 2.2, slope / 2.2], [2 * W / 2.2, 0]]);
    quad([W, 0, D], [W, hr, 0], [-W, hr, 0], [-W, 0, D], [[0, 0], [0, slope / 2.2], [2 * W / 2.2, slope / 2.2], [2 * W / 2.2, 0]]);
    const roofCount = P.length / 3;
    const w2 = w / 2;
    P.push(-w2, 0, -d / 2, -w2, 0, d / 2, -w2, hr * (d / 2) / D, 0); U.push(0, 0, 1, 0, 0.5, 0.5);
    P.push(w2, 0, d / 2, w2, 0, -d / 2, w2, hr * (d / 2) / D, 0); U.push(0, 0, 1, 0, 0.5, 0.5);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.computeVertexNormals(); g.addGroup(0, roofCount, 0); g.addGroup(roofCount, 6, 1);
    return g;
  }
  buildBuildings() {
    this.bMeshes = [];
    const r = mulberry32(this.m.seed + 31);
    for (const b of this.m.buildings) { const grp = this.makeBuilding(b, r); this.bMeshes[b.id] = grp; this.scene.add(grp); }
    if (this.plinthGeos && this.plinthGeos.length) { const pl = new THREE.Mesh(mergeSimple(this.plinthGeos), this.injectFog(new THREE.MeshStandardMaterial({ color: '#5e584e', roughness: 1 }))); pl.receiveShadow = true; this.scene.add(pl); this.plinthGeos = null; }
  }
  makeBuilding(b, r) {
    const grp = new THREE.Group();
    const inset = b.kind === 'house' ? 1.0 : 0.6;
    const x0 = b.cx * CS + inset, z0 = b.cy * CS + inset, w = b.w * CS - inset * 2, d = b.h * CS - inset * 2;
    const cx = x0 + w / 2, cz = z0 + d / 2;
    // stand on the highest ground under the footprint, so the uphill wall is never buried, and carry a plinth
    // of stone down to the lowest corner so the downhill side does not float
    const hs = [[x0, z0], [x0 + w, z0], [x0, z0 + d], [x0 + w, z0 + d], [cx, cz], [cx, z0], [cx, z0 + d], [x0, cz], [x0 + w, cz]].map(([x, z]) => this.hAt(x, z));
    const gy = Math.max(...hs), gmin = Math.min(...hs), drop = gy - gmin + 1.2;
    let kind, storeys, roofK;
    if (b.kind === 'church') { kind = 'church'; storeys = 2; roofK = 'slate'; }
    else if (b.kind === 'barn') { kind = 'wood'; storeys = 1; roofK = 'tin'; }
    else { const k = r(); kind = k < 0.24 ? 'cream' : k < 0.4 ? 'white' : k < 0.52 ? 'yellow' : k < 0.58 ? 'pink' : k < 0.76 ? 'brick' : 'raw'; storeys = w * d > 110 || r() < 0.45 ? 2 : 1; roofK = 'tile'; }
    const wallH = storeys * (b.kind === 'barn' ? 4.4 : 2.9);
    const wallMat = this.injectFog(new THREE.MeshStandardMaterial({ map: this.wallTexture(kind, storeys), roughness: 0.95 }));
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
    body.position.set(cx, gy + wallH / 2, cz);
    { const pg = new THREE.BoxGeometry(w + 0.12, drop, d + 0.12); pg.translate(cx, gy + 0.25 - drop / 2, cz); (this.plinthGeos || (this.plinthGeos = [])).push(pg); } // merged into one mesh for the whole map
    const plain = this.injectFog(new THREE.MeshStandardMaterial({ map: this.wallTexture(kind === 'brick' || kind === 'raw' ? kind : kind, 1), roughness: 0.95 }));
    body.castShadow = body.receiveShadow = true; grp.add(body);
    const roofMat = this.injectFog(new THREE.MeshStandardMaterial({ map: this.roofTexture(roofK), roughness: 0.85 }));
    const along = w >= d, L = along ? w : d, Wd = along ? d : w;
    const hr = b.kind === 'barn' ? Wd * 0.28 : Wd * (0.38 + r() * 0.08);
    const roof = new THREE.Mesh(this.gable(L, Wd, hr, 0.45), [roofMat, plain]);
    roof.position.set(cx, gy + wallH, cz); if (!along) roof.rotation.y = Math.PI / 2;
    roof.castShadow = roof.receiveShadow = true; grp.add(roof);
    const ud = { x0, z0, w, d, gy, wallH, hr, L, Wd, kind, storeys, roofK, body, roof };
    if (kind === 'raw') { // rebar left standing at the corners for the next floor, one day
      const parts = []; for (const [px, pz] of [[x0 + 0.15, z0 + 0.15], [x0 + w - 0.15, z0 + 0.15], [x0 + 0.15, z0 + d - 0.15], [x0 + w - 0.15, z0 + d - 0.15]]) for (let k = 0; k < 4; k++) {
        const hh = 0.9 + r() * 0.7, gq = new THREE.CylinderGeometry(0.014, 0.014, hh, 4); gq.rotateZ((r() - 0.5) * 0.25); gq.rotateX((r() - 0.5) * 0.25); gq.translate(px + (k % 2) * 0.12 - 0.06, gy + wallH + hh / 2 - 0.1, pz + (k >> 1) * 0.12 - 0.06); parts.push(gq); }
      const rb = new THREE.Mesh(mergeSimple(parts), this.rebarMat || (this.rebarMat = this.injectFog(new THREE.MeshStandardMaterial({ color: '#5a3a26', roughness: 0.8, metalness: 0.4 })))); grp.add(rb); ud.rebar = rb;
    }
    if (b.kind === 'house' && r() < 0.8) {
      const off = (r() - 0.5) * L * 0.5, chg = [new THREE.BoxGeometry(0.6, 1.6, 0.6)];
      if (r() < 0.6) { // a TV aerial lashed to the chimney, pointed at the transmitter on the hill
        const mast = new THREE.CylinderGeometry(0.02, 0.02, 2.2, 4); mast.translate(0.2, 1.8, 0.2); chg.push(mast); const ya = r() * Math.PI;
        for (let k = 0; k < 4; k++) { const bar = new THREE.BoxGeometry(0.03, 0.03, 0.9 - k * 0.15); bar.rotateY(ya); bar.translate(0.2, 2.1 + k * 0.2 - 0.4 * (k > 2), 0.2); chg.push(bar); }
      }
      const ch = new THREE.Mesh(chg.length > 1 ? mergeSimple(chg) : chg[0], plain);
      ch.position.set(cx + (along ? off : 0.3), gy + wallH + hr * 0.75, cz + (along ? 0.3 : off)); ch.userData.chimH = 1.6; ch.castShadow = true; grp.add(ch); ud.chim = ch;
      if (r() < 0.55) this.chimneys.push({ x: ch.position.x, y: ch.position.z, z: ch.position.y + 0.9, b: b.id });
    }
    if (b.kind === 'church') {
      const tw = 4.2, th = 17;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(tw, th + 2, tw), this.injectFog(new THREE.MeshStandardMaterial({ map: this.wallTexture('church', 3), roughness: 0.95 })));
      const tx = along ? x0 + tw / 2 - 0.4 : cx, tz = along ? cz : z0 + tw / 2 - 0.4;
      tower.position.set(tx, gy + th / 2 - 1, tz); tower.castShadow = tower.receiveShadow = true; grp.add(tower); ud.tower = tower;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(tw * 0.75, 5.5, 4), this.injectFog(new THREE.MeshStandardMaterial({ color: '#4b5254', roughness: 0.6, metalness: 0.3 })));
      spire.rotation.y = Math.PI / 4; spire.position.set(tx, gy + th + 2.7, tz); spire.castShadow = true; grp.add(spire);
      const cr = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.6, 0.15), new THREE.MeshStandardMaterial({ color: '#c9a54a', metalness: 0.7, roughness: 0.3 })); cr.position.set(tx, gy + th + 6.2, tz); grp.add(cr);
      const cb = cr.clone(); cb.scale.set(5, 0.12, 1); cb.position.y += 0.3; grp.add(cb);
    }
    grp.userData = ud;
    return grp;
  }
  collapseBuilding(b) {
    const grp = this.bMeshes[b.id]; if (!grp || grp.userData.dead) return;
    grp.userData.dead = true; this.scene.remove(grp);
    if (this.fxs) { const bx = (b.cx + b.w / 2) * CS, by = (b.cy + b.h / 2) * CS, bh = this.hAt(bx, by), R = Math.max(b.w, b.h) * CS * 0.6;
      for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, d = Math.random() * R; this.fxs.spawn({ sys: 'smoke', x: bx + Math.cos(a) * d, y: by + Math.sin(a) * d, z: bh + rand(0.5, 5), vx: Math.cos(a) * rand(2, 7), vy: Math.sin(a) * rand(2, 7), vz: rand(0.5, 3), drag: 0.8, life: rand(6, 12), s0: 4, s1: rand(12, 20), frame: i % 4, col: [0.62, 0.57, 0.5], a0: 0.75, delay: Math.random() * 0.5 }); }
      for (let i = 0; i < 30; i++) { const a = Math.random() * TAU, sp = rand(3, 10); this.fxs.debris.push({ x: bx, y: by, z: bh + rand(2, 6), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(3, 12), s: rand(0.2, 0.6), t: 0, life: rand(8, 14), rx: 0, ry: 0, w: rand(3, 8), dark: Math.random() < 0.3 }); } }
    const rub = new THREE.Group(), r = Math.random;
    const mats = ['#8c8172', '#a35a3c', '#6d655a', '#b8ae98'].map(c => this.injectFog(new THREE.MeshStandardMaterial({ color: c, roughness: 1 })));
    const x0 = b.cx * CS, z0 = b.cy * CS, w = b.w * CS, d = b.h * CS, gy = this.hAt(x0 + w / 2, z0 + d / 2);
    for (let i = 0; i < 18 + b.w * b.h * 2; i++) {
      const s = 0.4 + r() * 1.6; const m = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.5, s * (0.6 + r())), mats[i % 4]);
      m.position.set(x0 + 1 + r() * (w - 2), gy + r() * 1.2, z0 + 1 + r() * (d - 2)); m.rotation.set(r(), r() * 3, r());
      m.castShadow = m.receiveShadow = true; rub.add(m);
    }
    // a standing wall fragment
    const frag = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 2.5, 0.35), mats[3]); frag.position.set(x0 + w * 0.3, gy + 1.1, z0 + 0.8); frag.castShadow = true; rub.add(frag);
    this.scene.add(rub);
  }
  buildBridges() {
    const m = this.m;
    const mat = this.injectFog(new THREE.MeshStandardMaterial({ color: '#7d786c', roughness: 0.9 }));
    const rail = this.injectFog(new THREE.MeshStandardMaterial({ color: '#5d5a52', roughness: 0.8 }));
    for (const rd of m.roads) for (let k = 0; k < rd.pts.length - 1; k++) {
      const [x0, y0] = rd.pts[k], [x1, y1] = rd.pts[k + 1];
      const f0 = x0 - m.riverX(y0), f1 = x1 - m.riverX(y1);
      if (Math.sign(f0) === Math.sign(f1) && Math.abs(f0) > 12 && Math.abs(f1) > 12) continue;
      if (Math.sign(f0) === Math.sign(f1)) continue;
      const t = f0 / (f0 - f1), x = lerp(x0, x1, t), y = lerp(y0, y1, t), a = Math.atan2(y1 - y0, x1 - x0);
      const L = 34, ex = Math.cos(a) * L / 2, ey = Math.sin(a) * L / 2;
      const h = Math.max(this.hAt(x - ex, y - ey), this.hAt(x + ex, y + ey)) + 0.25;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(L, 0.5, rd.w * 1.35), mat); deck.position.set(x, h - 0.2, y); deck.rotation.y = -a; deck.castShadow = deck.receiveShadow = true; this.scene.add(deck);
      const bo = { x, y, a, deck, rails: [] }; (this.bridgeObjs = this.bridgeObjs || []).push(bo);
      for (const s of [-1, 1]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(L, 0.7, 0.18), rail); rl.position.set(x - Math.sin(a) * s * rd.w * 0.66, h + 0.35, y + Math.cos(a) * s * rd.w * 0.66); rl.rotation.y = -a; rl.castShadow = true; this.scene.add(rl); bo.rails.push(rl); }
      for (const s of [-0.25, 0.25]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 6, rd.w * 1.4), mat); p.position.set(x + Math.cos(a) * L * s, h - 3.5, y + Math.sin(a) * L * s); p.rotation.y = -a; this.scene.add(p); }
    }
  }
  // the white village sign at the edge of every village, the name in both alphabets
  buildSigns() {
    const m = this.m, post = this.injectFog(new THREE.MeshStandardMaterial({ color: '#6b6e70', roughness: 0.5, metalness: 0.5 }));
    for (const f of m.flags) { if (f.hill || !f.name) continue;
      let best = null, bd = 1e9; for (const rd of m.roads) for (const [x, y] of rd.pts) { const d = Math.hypot(x - f.x, y - f.y); if (d > 38 && d < 110 && d < bd) { bd = d; best = [x, y, rd.w || 6]; } }
      if (!best) continue;
      const [x, y, rw] = best, a = Math.atan2(y - f.y, x - f.x), sx = x + Math.cos(a + Math.PI / 2) * (rw * 0.7 + 1.2), sy = y + Math.sin(a + Math.PI / 2) * (rw * 0.7 + 1.2), h = this.hAt(sx, sy);
      const tex = canvasTex(256, 128, (c, w, hh) => { c.fillStyle = '#f1efe6'; c.fillRect(0, 0, w, hh); c.strokeStyle = '#1b1b1b'; c.lineWidth = 6; c.strokeRect(9, 9, w - 18, hh - 18);
        c.fillStyle = '#1b1b1b'; c.textAlign = 'center'; c.textBaseline = 'middle'; const nm = f.name.toUpperCase(); let fs = 40; c.font = `700 ${fs}px "Barlow", sans-serif`; while (c.measureText(nm).width > w - 40 && fs > 18) { fs -= 2; c.font = `700 ${fs}px "Barlow", sans-serif`; }
        c.fillText(nm, w / 2, hh * 0.36); c.font = `700 ${Math.round(fs * 0.9)}px "Barlow", sans-serif`; c.fillText(toCyr(nm), w / 2, hh * 0.7);
        for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(110,80,40,${Math.random() * 0.08})`; c.fillRect(Math.random() * w, Math.random() * hh, 3 + Math.random() * 12, 2 + Math.random() * 6); } });
      const g = new THREE.Group(), board = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), this.injectFog(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide })));
      board.position.y = 2.05; g.add(board); for (const px of [-0.6, 0.6]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 6), post); p.position.set(px, 1.2, -0.02); g.add(p); }
      g.position.set(sx, h, sy); g.rotation.y = -a - Math.PI / 2 + Math.PI; g.traverse(o => { o.castShadow = true; }); this.scene.add(g);
    }
  }
  buildFlags() {
    this.flagObjs = this.m.flags.map(f => {
      const grp = new THREE.Group(); const h = this.hAt(f.x, f.y);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 9, 6), new THREE.MeshStandardMaterial({ color: '#cfcac0', metalness: 0.5, roughness: 0.4 }));
      pole.position.y = 4.5; pole.castShadow = true; grp.add(pole);
      const clothGeo = new THREE.PlaneGeometry(2.8, 1.7, 8, 2); clothGeo.translate(1.4, 0, 0);
      const mat = new THREE.MeshStandardMaterial({ color: '#e8e2c8', side: THREE.DoubleSide, roughness: 0.9 });
      const cloth = new THREE.Mesh(clothGeo, mat); cloth.position.y = 8; cloth.castShadow = true; grp.add(cloth);
      grp.position.set(f.x, h, f.y); this.scene.add(grp);
      return { grp, cloth, mat, base: clothGeo.attributes.position.array.slice() };
    });
  }
  // ---------- updates ----------
  onRepaint(reg) {
    paintTerrain3D(this.m, this.tctx, reg, this); this.texDirty = true;
    for (let cy = reg.cy0; cy < reg.cy1; cy++) for (let cx = reg.cx0; cx < reg.cx1; cx++) {
      const i = cy * this.m.gw + cx, list = this.treeCell.get(i);
      if (list && this.m.t[i] !== T.FOREST && this.m.t[i] !== T.ORCHARD && this.m.t[i] !== T.HEDGE) {
        const Z = new THREE.Matrix4().makeScale(0, 0, 0);
        for (const t of list) { t.im.setMatrixAt(t.ii, Z); t.im.instanceMatrix.needsUpdate = true; if (t.tim) { t.tim.setMatrixAt(t.ti, Z); t.tim.instanceMatrix.needsUpdate = true; } }
        this.treeCell.delete(i);
      }
    }
    for (const b of this.m.buildings) if (b.dead && this.bMeshes[b.id] && !this.bMeshes[b.id].userData.dead) this.collapseBuilding(b);
  }
  bakeDecals() {
    const g = this.g, c = this.tctx;
    while (this.decalN < g.decals.length) {
      const d = g.decals[this.decalN++], X = d.x * PXT, Y = d.y * PXT, R = d.r * 2.2 * PXT;
      const gr = c.createRadialGradient(X, Y, 0, X, Y, R); gr.addColorStop(0, 'rgba(28,22,16,.85)'); gr.addColorStop(0.35, 'rgba(45,36,24,.6)'); gr.addColorStop(0.7, 'rgba(70,58,38,.3)'); gr.addColorStop(1, 'rgba(80,66,40,0)');
      c.fillStyle = gr; c.beginPath(); c.arc(X, Y, R, 0, TAU); c.fill();
      for (let k = 0; k < 10; k++) { const a = Math.random() * TAU, rr = R * (0.6 + Math.random() * 0.8); c.fillStyle = 'rgba(40,32,22,.5)'; c.fillRect(X + Math.cos(a) * rr, Y + Math.sin(a) * rr, 2 + Math.random() * 3, 2 + Math.random() * 3); }
      this.texDirty = true;
    }
    if (this.decalN > g.decals.length) this.decalN = g.decals.length;
  }
  updateFog() {
    const g = this.g, f = this.fctx, s = 0.25;
    f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, this.fog.width, this.fog.height);
    f.fillStyle = '#000'; f.fillRect(0, 0, this.fog.width, this.fog.height);
    if (g.reveal) { f.clearRect(0, 0, this.fog.width, this.fog.height); this.fogTex.needsUpdate = true; return; }
    f.globalCompositeOperation = 'destination-out'; f.filter = 'blur(1.5px)';
    for (const p of g.fogPolys) {
      if (p.team !== g.playerTeam) continue;
      f.beginPath();
      for (let k = 0; k < p.r.length; k++) { const a = k / p.r.length * TAU; const x = (p.x + Math.cos(a) * p.r[k]) * s, y = (p.y + Math.sin(a) * p.r[k]) * s; k ? f.lineTo(x, y) : f.moveTo(x, y); }
      f.closePath(); f.fill();
    }
    f.filter = 'none'; f.globalCompositeOperation = 'source-over';
    this.fogTex.needsUpdate = true;
  }
  // eye-level camera for Point Man: a sky dome, close near plane, shadows and fog laid out ahead of him
  updateFpv(dt) {
    const f = this.fpv, cam = this.camera;
    if (!this.skyDome) {
      const top = new THREE.Color(this.skyTop || '#6f8db0'), hz = this.haze.clone();
      this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
        uniforms: { top: { value: top }, hz: { value: hz } }, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'varying vec3 vP; uniform vec3 top, hz; void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(hz, top, smoothstep(0.0, 0.55, h)), 1.0); }' }));
      this.skyDome.renderOrder = -10; this.skyDome.frustumCulled = false; this.scene.add(this.skyDome);
    }
    this.skyDome.visible = true; this.skyDome.scale.setScalar(this.coarse ? 850 : 1300);
    let sx = 0, sy = 0; if (this.shake > 0) { sx = rand(-1, 1) * this.shake * 0.04; sy = rand(-1, 1) * this.shake * 0.04; this.shake *= 0.88; if (this.shake < 0.2) this.shake = 0; }
    cam.position.set(f.x, f.z + sy, f.y); this.skyDome.position.copy(cam.position);
    cam.lookAt(f.x + f.dx * 50 + sx, f.z + f.dz * 50, f.y + f.dy * 50);
    if (Math.abs(cam.fov - f.fov) > 0.05 || cam.near !== 0.25 || cam.far !== (this.coarse ? 900 : 1600)) { cam.fov += (f.fov - cam.fov) * Math.min(1, dt * 12 || 1); cam.near = 0.25; cam.far = this.coarse ? 900 : 1600; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    const c = this.cam; c.x = clamp(f.cx, 0, this.m.W); c.y = clamp(f.cy, 0, this.m.H); c.z = 8; this.dist = 30;
    const wf = this.wxFog || 1; this.scene.fog.near = (this.coarse ? 140 : 220) * wf; this.scene.fog.far = (this.coarse ? 700 : 1250) * Math.max(wf, 0.25);
    const th = this.hAt(c.x, c.y), ext = 70;
    this.sun.position.set(c.x + this.sunDir.x * 400, th + this.sunDir.y * 400, c.y + this.sunDir.z * 400);
    this.sun.target.position.set(c.x, th, c.y); this.sun.target.updateMatrixWorld();
    const sc = this.sun.shadow.camera; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 50; sc.far = 900; sc.updateProjectionMatrix();
  }
  updateCamera(dt) {
    if (this.fpv) { this.updateFpv(dt); return; }
    if (this.skyDome) this.skyDome.visible = false;
    const D = this.dist, near = clamp(D * 0.06, 0.4, 5);
    if (this.camera.near !== near || this.camera.fov !== 30) { this.camera.fov = 30; this.camera.near = near; this.camera.far = 6000; this.camera.updateProjectionMatrix(); }
    this.yaw += angDiff(this.yaw, this.yawT) * Math.min(1, dt * 8);
    const c = this.cam, m = this.m;
    c.x = clamp(c.x, 0, m.W); c.y = clamp(c.y, 0, m.H);
    const th = this.hAt(c.x, c.y);
    if (this.noShake) this.shake = 0;
    let sx = 0, sy = 0; if (this.shake > 0) { sx = rand(-1, 1) * this.shake * 0.25; sy = rand(-1, 1) * this.shake * 0.25; this.shake *= 0.9; if (this.shake < 0.2) this.shake = 0; }
    // close in, the camera comes down from above toward the eye level of the men, and looks at their chests
    const lowK = clamp((D - 10) / 150, 0, 1), pe = lerp(0.2, this.pitch, Math.sqrt(lowK)), lift = (1 - lowK) * 1.3;
    const cp = Math.cos(pe), spi = Math.sin(pe);
    let camY = th + lift + spi * D; const gx = c.x + Math.cos(this.yaw) * cp * D, gy = c.y + Math.sin(this.yaw) * cp * D; camY = Math.max(camY, this.hAt(gx, gy) + 1.2);
    this.camera.position.set(gx + sx, camY, gy + sy);
    this.camera.lookAt(c.x + sx, th + lift, c.y + sy);
    this.camera.updateMatrixWorld();
    c.z = 420 / D;
    const wf = this.wxFog || 1; this.scene.fog.near = (this.pmCam ? 260 : Math.max(D * 1.7, lerp(220, D * 1.7, lowK))) * wf; this.scene.fog.far = (this.pmCam ? 1200 : Math.max(D * 4.5, lerp(1100, D * 4.5, lowK))) * Math.max(wf, 0.45);
    // sun follows view
    const ext = clamp(D * 0.55, 60, 420);
    this.sun.position.set(c.x + this.sunDir.x * 400, th + this.sunDir.y * 400, c.y + this.sunDir.z * 400);
    this.sun.target.position.set(c.x, th, c.y); this.sun.target.updateMatrixWorld();
    const sc = this.sun.shadow.camera; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 50; sc.far = 900; sc.updateProjectionMatrix();
  }
  zoomAt(f, sx, sy) {
    const before = this.s2w(sx, sy);
    this.dist = clamp(this.dist * f, 9, 1100); this.updateCamera(0);
    const after = this.s2w(sx, sy);
    if (before && after) { this.cam.x += before[0] - after[0]; this.cam.y += before[1] - after[1]; }
  }
  panScreen(dx, dy) {
    // dx,dy in screen px → world along camera axes
    const k = this.dist * 0.0021;
    const fx = -Math.cos(this.yaw), fy = -Math.sin(this.yaw); // forward (screen up) on ground
    const rx = -fy, ry = fx; // screen right
    this.cam.x += (rx * dx - fx * dy * 1.3) * k; this.cam.y += (ry * dx - fy * dy * 1.3) * k;
  }
  rotate(dir) { this.yawT += dir * Math.PI / 2; }
  twist(a) { this.yaw += a; this.yawT = this.yaw; }
  w2s(x, y, z = 0) {
    const v = this.tmpW || (this.tmpW = new THREE.Vector3()); v.set(x, this.hAt(x, y) + z, y).project(this.camera);
    return [(v.x + 1) / 2 * this.cv.clientWidth, (1 - v.y) / 2 * this.cv.clientHeight, v.z];
  }
  s2w(sx, sy) {
    const nx = sx / this.cv.clientWidth * 2 - 1, ny = -(sy / this.cv.clientHeight * 2 - 1);
    const o = this.camera.position, d = new THREE.Vector3(nx, ny, 0.5).unproject(this.camera).sub(o).normalize();
    if (d.y >= -0.001) return null;
    let t = (o.y - 45) / -d.y; if (t < 0) t = 0;
    let prev = t;
    for (let i = 0; i < 400; i++) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y <= this.hAt(x, z)) { let a = prev, b = t; for (let k = 0; k < 12; k++) { const mid = (a + b) / 2; const yy = o.y + d.y * mid; if (yy <= this.hAt(o.x + d.x * mid, o.z + d.z * mid)) b = mid; else a = mid; } return [o.x + d.x * b, o.z + d.z * b]; }
      prev = t; t += 3; if (y < -10) break;
    }
    const tt = (o.y - 0) / -d.y; return [o.x + d.x * tt, o.z + d.z * tt];
  }
  // ---------- 2D overlay: markers, paths, rings ----------
  // your men know an enemy fire mission is coming if they can see the spot or are close enough to hear the ranging
  heardFire(f) {
    if (f.heard) return true; const g = this.g, pt = g.playerTeam;
    if (g.visibleArea(f.x, f.y, pt) || g.units.some(u => u.alive && u.team === pt && dist(u.x, u.y, f.x, f.y) < f.r + 80)) f.heard = true;
    return !!f.heard;
  }
  ring(ctx, x, y, r, z = 0.15) {
    ctx.beginPath();
    for (let k = 0; k <= 24; k++) { const a = k / 24 * TAU; const [sx, sy] = this.w2s(x + Math.cos(a) * r, y + Math.sin(a) * r, z); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }
  }
  chevrons(ctx, pts, col, spacing = 16) {
    ctx.fillStyle = col; let carry = spacing / 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0); if (L < 1) continue;
      const a = Math.atan2(y1 - y0, x1 - x0);
      for (let d = carry; d < L; d += spacing) {
        const x = x0 + (x1 - x0) * d / L, y = y0 + (y1 - y0) * d / L;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-3, -3.5); ctx.lineTo(-1.2, 0); ctx.lineTo(-3, 3.5); ctx.closePath(); ctx.fill(); ctx.restore();
        carry = d + spacing - L;
      }
      if (carry > L) carry -= L;
    }
  }
  drawOverlay(ui) {
    const g = this.g, ctx = this.octx, W = this.cv.clientWidth, H = this.cv.clientHeight, pt = g.playerTeam;
    ctx.setTransform(this.odpr, 0, 0, this.odpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const on = (s) => s[0] > -50 && s[0] < W + 50 && s[1] > -50 && s[1] < H + 50 && s[2] < 1;
    if (this.fpv && this.fpv.solo) return; // being the soldier: nothing on the world he couldn't see for himself
    // eye level: a small red mark over every enemy your side has spotted, so a man in a hedge at 200 m is not lost
    if (this.fpv && !(ui.pm && ui.pm.scopedNow)) {
      ctx.fillStyle = 'rgba(235,70,55,.9)'; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1;
      for (const sq of g.squads) { if (sq.team === pt) continue; for (const s of sq.soldiers) { if (!s.alive || !g.seenS(s, pt)) continue; const dd = Math.hypot(s.x - this.fpv.x, s.y - this.fpv.y); if (dd < 25 || dd > 700) continue;
        const c = this.w2s(s.x, s.y, (s.pose === 'prone' ? 0.6 : 2.1) + (this.floors && this.standAt(s.x, s.y) - this.hAt(s.x, s.y) || 0)); if (!on(c)) continue; const k = dd > 250 ? 4 : 5;
        ctx.beginPath(); ctx.moveTo(c[0] - k, c[1] - k * 1.6); ctx.lineTo(c[0] + k, c[1] - k * 1.6); ctx.lineTo(c[0], c[1] - 2); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
      for (const v of g.vehicles) { if (!v.alive || v.team === pt || !g.visibleTo(v, pt)) continue; const dd = Math.hypot(v.x - this.fpv.x, v.y - this.fpv.y); if (dd < 30) continue; const c = this.w2s(v.x, v.y, 4.5); if (!on(c)) continue;
        ctx.beginPath(); ctx.moveTo(c[0] - 7, c[1] - 11); ctx.lineTo(c[0] + 7, c[1] - 11); ctx.lineTo(c[0], c[1] - 2); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
    // fire missions your own units are firing on a spot
    if (!this.fpv) for (const u of g.units) { const af = u.alive && u.team === pt && u.areaFire; if (!af || g.time > af.until) continue;
      ctx.strokeStyle = 'rgba(255,120,60,.8)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); this.ring(ctx, af.x, af.y, 8, 0.3); ctx.stroke(); ctx.setLineDash([]);
      const c = this.w2s(af.x, af.y), cu = this.w2s(u.x, u.y); if (on(c) && on(cu) && ui.sel && ui.sel.has(u)) { ctx.strokeStyle = 'rgba(255,120,60,.35)'; ctx.beginPath(); ctx.moveTo(cu[0], cu[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); } }
    // flags
    for (const f of this.m.flags) {
      const c = this.w2s(f.x, f.y); if (!on(c)) continue;
      const col = f.owner === pt ? '120,175,240' : f.owner === -1 ? '235,228,205' : '235,100,85';
      if (this.fpv) { // eye level: a small letter tag over the village, no rings on the ground
        const lp = this.w2s(f.x, f.y, 14); if (!on(lp)) continue; const dd = Math.hypot(f.x - this.fpv.x, f.y - this.fpv.y);
        ctx.font = '700 11px "Barlow",sans-serif'; ctx.textAlign = 'center'; const lb = `${f.letter} · ${Math.round(dd)} m`, tw = ctx.measureText(lb).width + 12;
        ctx.fillStyle = 'rgba(16,16,14,.6)'; ctx.fillRect(lp[0] - tw / 2, lp[1] - 16, tw, 15); ctx.fillStyle = `rgb(${col})`; ctx.fillText(lb, lp[0], lp[1] - 5); continue;
      }
      ctx.strokeStyle = `rgba(${col},.55)`; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]); this.ring(ctx, f.x, f.y, 38, 0.3); ctx.stroke(); ctx.setLineDash([]);
      const p = Math.abs(f.prog) / 100;
      if ((f.owner === -1 && p > 0) || (f.owner >= 0 && p < 1)) { ctx.strokeStyle = f.prog > 0 ? 'rgba(120,175,240,.95)' : 'rgba(235,100,85,.95)'; ctx.lineWidth = 3; ctx.beginPath(); for (let k = 0; k <= 40 * p; k++) { const a = -Math.PI / 2 + k / 40 * TAU; const [sx, sy] = this.w2s(f.x + Math.cos(a) * 38, f.y + Math.sin(a) * 38, 0.3); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); } ctx.stroke(); }
      const lp = this.w2s(f.x, f.y, 11);
      ctx.font = '600 11px "Barlow",sans-serif'; ctx.textAlign = 'center';
      const label = `${f.letter}  ${f.name.toUpperCase()}`; const tw = ctx.measureText(label).width + 16;
      ctx.fillStyle = 'rgba(16,16,14,.72)'; ctx.fillRect(lp[0] - tw / 2, lp[1] - 20, tw, 18);
      ctx.fillStyle = `rgb(${col})`; ctx.fillRect(lp[0] - tw / 2, lp[1] - 20, 2, 18);
      ctx.fillStyle = '#ece6d2'; ctx.fillText(label, lp[0], lp[1] - 7);
    }
    this.drawAirOverlay(ctx, on);
    if (this.drawFieldOverlay) this.drawFieldOverlay(ctx, on, ui);
    // ghosts
    for (const [, gh] of g.ghosts) {
      const s = this.w2s(gh.x, gh.y); if (!on(s)) continue;
      const a = Math.max(0, 1 - (g.time - gh.t) / 12) * 0.7;
      ctx.strokeStyle = `rgba(235,100,85,${a})`; ctx.setLineDash([3, 3]); ctx.lineWidth = 1.2; this.ring(ctx, gh.x, gh.y, gh.kind === 'veh' ? 5 : 6); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = `rgba(235,100,85,${a})`; ctx.font = '600 10px "Barlow",sans-serif'; ctx.textAlign = 'center'; ctx.fillText('LAST SEEN', s[0], s[1] - 10);
    }
    // paths & attack lines
    for (const u of ui.sel) {
      if (!u.alive) continue;
      if (u.path) {
        const col = u.mode === 'fast' ? 'rgba(240,210,120,.9)' : u.mode === 'amove' ? 'rgba(240,140,100,.9)' : u.mode === 'reverse' ? 'rgba(190,160,250,.9)' : 'rgba(225,235,215,.85)';
        const sx = u.kind === 'squad' ? u.anchor.x : u.x, sy = u.kind === 'squad' ? u.anchor.y : u.y;
        const pts = [this.w2s(sx, sy, 0.3)]; for (let i = u.pi; i < u.path.length; i++) pts.push(this.w2s(u.path[i][0], u.path[i][1], 0.3));
        this.chevrons(ctx, pts, col);
        const e = u.path[u.path.length - 1]; ctx.strokeStyle = col; ctx.lineWidth = 1.5; this.ring(ctx, e[0], e[1], 3); ctx.stroke();
      }
      if (u.forced && u.forced.alive && (u.forced.team === pt || g.seenU(u.forced, pt))) this.chevrons(ctx, [this.w2s(u.x, u.y, 1), this.w2s(u.forced.x, u.forced.y, 1)], 'rgba(235,90,70,.9)', 14);
    }
    // unit rings & dots
    for (const sq of g.squads) {
      const mine = sq.team === pt, sel = ui.sel.has(sq);
      for (const s of sq.soldiers) {
        if (!s.alive || (!mine && !g.seenS(s, pt))) continue;
        if (sel) { ctx.strokeStyle = 'rgba(240,190,70,.35)'; ctx.lineWidth = 4; this.ring(ctx, s.x, s.y, 1.25); ctx.stroke(); ctx.strokeStyle = 'rgba(255,222,120,.95)'; ctx.lineWidth = 1.4; this.ring(ctx, s.x, s.y, 1.25); ctx.stroke(); }
        else if (this.dist < 520 && this.dist > 150) { const c = this.w2s(s.x, s.y, 2.6); if (!on(c)) continue; ctx.fillStyle = mine ? 'rgba(120,180,245,.9)' : 'rgba(240,95,80,.95)'; ctx.beginPath(); ctx.arc(c[0], c[1], 1.8, 0, TAU); ctx.fill(); }
      }
    }
    for (const v of g.vehicles) {
      const mine = v.team === pt; if (!mine && !g.seenU(v, pt)) continue;
      if (ui.sel.has(v)) { // corner brackets around the hull footprint
        const ca = Math.cos(v.hd), sa = Math.sin(v.hd), hl = v.def.len * 0.62, hw = v.def.wid * 0.7, k = 0.32;
        const C = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [v.x + ca * a * hl - sa * b * hw, v.y + sa * a * hl + ca * b * hw]);
        ctx.lineCap = 'round';
        for (const [lw, col] of [[4.5, 'rgba(240,190,70,.3)'], [1.8, 'rgba(255,222,120,.98)']]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
          for (let i = 0; i < 4; i++) { const p = C[i], n = C[(i + 1) % 4], q = C[(i + 3) % 4]; const a = this.w2s(p[0] + (n[0] - p[0]) * k, p[1] + (n[1] - p[1]) * k, 0.3), b = this.w2s(p[0], p[1], 0.3), c = this.w2s(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, 0.3); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); }
          ctx.stroke(); }
        ctx.lineCap = 'butt'; }
    }
    // unit plates
    for (const u of g.units) {
      if (!u.alive || (u.team !== pt && !g.seenU(u, pt))) continue;
      const sel = ui.sel.has(u); if (this.dist < 110 && !sel) continue;
      const c = this.w2s(u.x, u.y, u.kind === 'veh' ? 4.5 : 3.5); if (!on(c)) continue;
      this.plate(ctx, u, c[0], c[1] - 14, sel);
    }
    // arty
    for (const f of g.fx) if (f.type === 'artyMark' && f.team !== pt && !f.illum && this.heardFire(f)) {
      const left = (f.d0 || 0) - f.t, pulse = 0.55 + 0.45 * Math.sin(performance.now() / 160);
      ctx.strokeStyle = `rgba(255,70,50,${0.6 + 0.4 * pulse})`; ctx.lineWidth = 4; ctx.setLineDash([10, 6]); this.ring(ctx, f.x, f.y, f.r); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = `rgba(235,60,45,${0.1 + 0.1 * pulse})`; this.ring(ctx, f.x, f.y, f.r); ctx.fill();
      const c = this.w2s(f.x, f.y, 1); if (c && c[2] < 1) { const lb = left > 0 ? `INCOMING · ${Math.ceil(left)}s` : 'SHELLING'; ctx.font = '700 12px "Barlow",sans-serif'; ctx.textAlign = 'center'; const tw = ctx.measureText(lb).width + 14; ctx.fillStyle = 'rgba(20,10,8,.8)'; ctx.fillRect(c[0] - tw / 2, c[1] - 10, tw, 20); ctx.fillStyle = '#ff8a72'; ctx.fillText(lb, c[0], c[1] + 4); }
    }
    for (const f of g.fx) if (f.type === 'artyMark' && f.team === pt) { const k = f.t / f.life; ctx.strokeStyle = `rgba(240,140,80,${0.75 * (1 - k * 0.5)})`; ctx.lineWidth = 1.5; ctx.setLineDash([8, 6]); this.ring(ctx, f.x, f.y, f.r); ctx.stroke(); ctx.setLineDash([]); }
    // call-ins: friendly landing zones, the marked spot, and reinforcements on their way
    const cw = ui.callWorld ? ui.callWorld() : null, t2 = performance.now() / 1000;
    if (ui.callUnit) {
      ctx.save(); ctx.setLineDash([7, 6]);
      for (const z of g.callZones(pt)) {
        ctx.beginPath();
        if (z.strip) { // only the stretch near the camera: far-off corners project badly and break the fill
          const y0 = Math.max(0, this.cam.y - 320), y1 = Math.min(this.m.H, this.cam.y + 320), steps = 20; ctx.moveTo(...this.w2s(z.x1, y0, 0.3)); for (let k = 1; k <= steps; k++) ctx.lineTo(...this.w2s(z.x1, y0 + (y1 - y0) * k / steps, 0.3)); for (let k = steps; k >= 0; k--) ctx.lineTo(...this.w2s(Math.max(z.x0, this.cam.x - 420, 1), y0 + (y1 - y0) * k / steps, 0.3)); ctx.closePath(); }
        else this.ring(ctx, z.x, z.y, z.r, 0.3);
        ctx.fillStyle = `rgba(90,160,245,${0.3 + Math.sin(t2 * 3) * 0.06})`; ctx.fill(); ctx.strokeStyle = 'rgba(130,185,250,.85)'; ctx.lineWidth = 1.6; ctx.stroke();
      }
      ctx.restore();
      if (cw) { const ok = g.inZone(pt, cw[0], cw[1]), col = ok ? '120,200,245' : '240,90,75', c = this.w2s(cw[0], cw[1], 0.3);
        ctx.strokeStyle = `rgba(${col},.95)`; ctx.lineWidth = 2; this.ring(ctx, cw[0], cw[1], 7 + Math.sin(t2 * 5) * 0.8, 0.3); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(c[0] - 6, c[1]); ctx.lineTo(c[0] + 6, c[1]); ctx.moveTo(c[0], c[1] - 6); ctx.lineTo(c[0], c[1] + 6); ctx.stroke();
        const lb = (ok ? '' : 'NOT FRIENDLY GROUND · ') + UNITS[ui.callUnit].name.toUpperCase(); ctx.font = '700 10px "Barlow",sans-serif'; ctx.textAlign = 'center'; const tw = ctx.measureText(lb).width + 12;
        ctx.fillStyle = 'rgba(12,12,10,.82)'; ctx.fillRect(c[0] - tw / 2, c[1] - 34, tw, 15); ctx.fillStyle = `rgb(${col})`; ctx.fillText(lb, c[0], c[1] - 23); }
    }
    if (ui.callAir && cw) { // run-in line from our edge, and the footprint of what will happen there
      const a = g.air.defOf(pt, ui.callAir), ok = g.air.canTarget(pt, ui.callAir, cw[0], cw[1]), col = ok ? '160,210,255' : '240,90,75';
      const e0 = this.w2s(pt === 0 ? Math.max(0, cw[0] - 420) : Math.min(this.m.W, cw[0] + 420), cw[1], 0.3), c = this.w2s(cw[0], cw[1], 0.3);
      ctx.strokeStyle = `rgba(${col},.8)`; ctx.lineWidth = 1.6; ctx.setLineDash([10, 7]); ctx.beginPath(); ctx.moveTo(e0[0], e0[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); ctx.setLineDash([]);
      const R = a.kind === 'gunship' ? 120 : a.kind === 'strike' ? (a.bombs - 1) * a.spacing / 2 + a.he.r : 14;
      ctx.lineWidth = 1.8; this.ring(ctx, cw[0], cw[1], R, 0.3); ctx.stroke(); ctx.fillStyle = `rgba(${col},.08)`; ctx.fill();
      const lb = (ok ? '' : 'CANNOT LAND HERE · ') + a.name.toUpperCase(); ctx.font = '700 10px "Barlow",sans-serif'; ctx.textAlign = 'center'; const tw = ctx.measureText(lb).width + 12;
      ctx.fillStyle = 'rgba(12,12,10,.82)'; ctx.fillRect(c[0] - tw / 2, c[1] - 34, tw, 15); ctx.fillStyle = `rgb(${col})`; ctx.fillText(lb, c[0], c[1] - 23);
    }
    if (ui.artyMode && cw) {
      const a = ARTY[g.playerFaction].find(a => a.id === ui.artyMode), seen = g.visibleArea(cw[0], cw[1], pt), r = a.spread * (seen ? 1 : 1.6);
      ctx.strokeStyle = seen ? 'rgba(240,170,80,.95)' : 'rgba(240,120,80,.8)'; ctx.lineWidth = 1.8; ctx.setLineDash([8, 6]); this.ring(ctx, cw[0], cw[1], r); ctx.stroke(); ctx.setLineDash([]); this.ring(ctx, cw[0], cw[1], 2); ctx.stroke();
      ctx.fillStyle = 'rgba(240,140,70,.08)'; this.ring(ctx, cw[0], cw[1], r); ctx.fill();
      const c = this.w2s(cw[0], cw[1], 0.3), lb = (seen ? '' : 'UNOBSERVED · ') + a.name.toUpperCase(); ctx.font = '700 10px "Barlow",sans-serif'; ctx.textAlign = 'center'; const tw = ctx.measureText(lb).width + 12;
      ctx.fillStyle = 'rgba(12,12,10,.82)'; ctx.fillRect(c[0] - tw / 2, c[1] - 30, tw, 15); ctx.fillStyle = '#f0b060'; ctx.fillText(lb, c[0], c[1] - 19);
    }
    if (g.inbound) for (const cI of g.inbound) {
      if (cI.team !== pt) continue; const c = this.w2s(cI.x, cI.y, 0.3); if (!on(c)) continue;
      const k = clamp((g.time - cI.t0) / (cI.t - cI.t0), 0, 1);
      ctx.strokeStyle = 'rgba(120,180,245,.35)'; ctx.lineWidth = 3; this.ring(ctx, cI.x, cI.y, 6, 0.3); ctx.stroke();
      ctx.strokeStyle = 'rgba(140,195,255,.95)'; ctx.beginPath(); for (let q = 0; q <= 32 * k; q++) { const an = -Math.PI / 2 + q / 32 * TAU, p2 = this.w2s(cI.x + Math.cos(an) * 6, cI.y + Math.sin(an) * 6, 0.3); q ? ctx.lineTo(p2[0], p2[1]) : ctx.moveTo(p2[0], p2[1]); } ctx.stroke();
      const lb = `${cI.name.toUpperCase()} · ${Math.max(0, Math.ceil(cI.t - g.time))}s`; ctx.font = '700 10px "Barlow",sans-serif'; ctx.textAlign = 'center'; const tw = ctx.measureText(lb).width + 12;
      ctx.fillStyle = 'rgba(12,12,10,.8)'; ctx.fillRect(c[0] - tw / 2, c[1] - 28, tw, 15); ctx.fillStyle = '#9cc8ff'; ctx.fillText(lb, c[0], c[1] - 17);
    }
    for (const mk of ui.marks) { const k = (performance.now() - mk.t) / 600; if (k > 1) continue; ctx.strokeStyle = mk.col.replace('A', 1 - k); ctx.lineWidth = 2; this.ring(ctx, mk.x, mk.y, 2 + k * 6); ctx.stroke(); }
    if (ui.box) { const b = ui.box; ctx.strokeStyle = 'rgba(240,205,90,.9)'; ctx.fillStyle = 'rgba(240,205,90,.08)'; ctx.lineWidth = 1; ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
  }
  plate(ctx, u, x, y, sel) {
    // battalion patch on the left, the NATO type symbol on the right
    const img = bnImg(u), pw = img ? 24 : 0; x += pw / 2;
    const mine = u.team === this.g.playerTeam, w = 34, h = 20, l = Math.round(x - w / 2) + 0.5, t = Math.round(y - h / 2) + 0.5, r = l + w, b = t + h, c = 4;
    const tc = sel ? '255,214,110' : mine ? '125,182,250' : '245,105,88';
    ctx.beginPath(); ctx.moveTo(l + c, t); ctx.lineTo(r, t); ctx.lineTo(r, b - c); ctx.lineTo(r - c, b); ctx.lineTo(l, b); ctx.lineTo(l, t + c); ctx.closePath();
    const gr = ctx.createLinearGradient(0, t, 0, b); gr.addColorStop(0, sel ? 'rgba(78,64,28,.92)' : 'rgba(30,31,27,.88)'); gr.addColorStop(1, sel ? 'rgba(46,38,16,.92)' : 'rgba(12,12,10,.88)');
    ctx.fillStyle = gr; ctx.fill(); ctx.strokeStyle = `rgba(${tc},.95)`; ctx.lineWidth = 1.2; ctx.stroke();
    if (sel) { ctx.shadowColor = `rgba(${tc},.8)`; ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0; }
    if (img) {
      const ps = sel ? 26 : 23, px = l - pw - (ps - 23) / 2 - 1, py = y - ps / 2;
      ctx.drawImage(img, px, py, ps, ps);
      // name and number when zoomed in or selected
      if (sel || this.dist < 240) {
        const b = u.bn, label = (b.tac && u.kind === 'veh' ? b.tac + ' · ' : '') + (b.fac === 'FNA' ? b.short : b.nick).toUpperCase();
        ctx.font = '700 9px "Barlow",sans-serif'; ctx.textAlign = 'center'; const tw = ctx.measureText(label).width + 10, cx0 = (px + r) / 2, ty = t - 13;
        ctx.fillStyle = 'rgba(12,12,10,.78)'; ctx.fillRect(cx0 - tw / 2, ty, tw, 11);
        ctx.fillStyle = `rgba(${tc},.9)`; ctx.fillRect(cx0 - tw / 2, ty + 10, tw, 1);
        ctx.fillStyle = sel ? '#ffe2a0' : '#e6e0cc'; ctx.fillText(label, cx0, ty + 8.5);
      }
    }
    // what the unit is, as a picture: rifle, machine gun, launcher, tank...
    drawTypeGlyph(ctx, u.def.icon, x, y + 0.5, (w - 7) / 2, `rgb(${tc})`, sel ? 'rgb(60,50,22)' : 'rgb(22,22,19)');
    const frac = u.kind === 'veh' ? Math.max(0, u.hp / u.def.hp) : u.live.length / u.soldiers.length, seg = u.kind === 'veh' ? 5 : u.soldiers.length, sw = (w + pw) / seg;
    ctx.fillStyle = 'rgba(0,0,0,.8)'; ctx.fillRect(l - 1 - pw, b + 2, w + 2 + pw, 5);
    const hc = frac > 0.6 ? '#a8dc7c' : frac > 0.3 ? '#efc350' : '#ef6a4e';
    for (let i = 0; i < seg; i++) { const f = clamp(frac * seg - i, 0, 1); if (f <= 0) continue; ctx.fillStyle = hc; ctx.fillRect(l - pw + i * sw + 0.5, b + 3, (sw - 1) * f, 3); }
    if (u.kind === 'squad' && u.sup > 5) { ctx.fillStyle = 'rgba(240,176,80,.9)'; ctx.fillRect(l - pw, b + 8, (w + pw) * Math.min(1, u.sup / 100), 1.5); }
    let tag = null;
    if (u.kind === 'squad' && u.state !== 'ok') tag = u.state === 'broken' ? 'ROUTING' : u.state === 'pinned' ? 'PINNED' : 'SUPPRESSED';
    if (u.kind === 'veh' && (u.immobile || u.gunDmg)) tag = u.immobile ? 'IMMOBILE' : 'GUN DMG';
    if (u.holdFire && !tag) tag = 'HOLD FIRE';
    if (tag) { ctx.font = '700 9px "Barlow",sans-serif'; ctx.textAlign = 'left'; const tw = ctx.measureText(tag).width + 8; ctx.fillStyle = 'rgba(12,12,10,.8)'; ctx.fillRect(r + 4, y - 6, tw, 12); ctx.fillStyle = u.state === 'broken' ? '#ff7a60' : '#f0c060'; ctx.fillRect(r + 4, y - 6, 2, 12); ctx.fillText(tag, r + 8, y + 3); }
  }
  drawMinimap(mc, ui) {
    const g = this.g, m = this.m, c = mc.getContext('2d'), W = mc.width, H = mc.height, sx = W / m.W, sy = H / m.H;
    c.drawImage(this.terrain, 0, 0, W, H);
    c.globalAlpha = 0.55; c.drawImage(this.fog, 0, 0, W, H); c.globalAlpha = 1;
    for (const b of m.buildings) if (!b.dead) { c.fillStyle = '#c9a089'; c.fillRect(b.cx * CS * sx, b.cy * CS * sy, Math.max(1.5, b.w * CS * sx), Math.max(1.5, b.h * CS * sy)); }
    for (const f of m.flags) { c.fillStyle = f.owner === g.playerTeam ? '#78b4f5' : f.owner === -1 ? '#ece6d2' : '#f06050'; c.beginPath(); c.arc(f.x * sx, f.y * sy, 6, 0, TAU); c.fill(); c.fillStyle = '#111'; c.font = '700 10px sans-serif'; c.textAlign = 'center'; c.fillText(f.letter, f.x * sx, f.y * sy + 3.5); }
    if (g.air) for (const ac of g.air.craft) { if (!ac.alive) continue; c.fillStyle = ac.team === g.playerTeam ? '#cfe4ff' : '#ff8a74'; c.save(); c.translate(ac.x * sx, ac.y * sy); c.rotate(ac.hd); c.beginPath(); c.moveTo(6, 0); c.lineTo(-4, -4); c.lineTo(-2, 0); c.lineTo(-4, 4); c.closePath(); c.fill(); c.restore(); }
    for (const u of g.units) { if (!u.alive || (u.team !== g.playerTeam && !g.seenU(u, g.playerTeam))) continue; c.fillStyle = u.team === g.playerTeam ? (ui.sel.has(u) ? '#f0cd5a' : '#78b4f5') : '#f06050'; const s = u.kind === 'veh' ? 6 : 4; c.fillRect(u.x * sx - s / 2, u.y * sy - s / 2, s, s); }
    const corners = [[0, 0], [this.cv.clientWidth, 0], [this.cv.clientWidth, this.cv.clientHeight], [0, this.cv.clientHeight]].map(([x, y]) => this.s2w(x, y));
    if (corners.every(Boolean)) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1.5; c.beginPath(); corners.forEach(([x, y], k) => k ? c.lineTo(x * sx, y * sy) : c.moveTo(x * sx, y * sy)); c.closePath(); c.stroke(); }
  }
}

// ---------- terrain painter (autumn) ----------
function paintTerrain3D(map, ctx, region, R) {
  const { gw, gh } = map, P = PXT;
  const n = makeNoise(map.seed + 99), n2 = makeNoise(map.seed + 41);
  const cx0 = region ? region.cx0 : 0, cy0 = region ? region.cy0 : 0, cx1 = region ? region.cx1 : gw, cy1 = region ? region.cy1 : gh;
  const base = {
    [T.GRASS]: [168, 136, 52], [T.FIELD]: [118, 122, 46], [T.WHEAT]: [200, 160, 70], [T.ROAD]: [150, 126, 60], [T.FOREST]: [88, 76, 40],
    [T.ORCHARD]: [140, 128, 54], [T.WATER]: [58, 70, 62], [T.BRIDGE]: [58, 70, 62], [T.BUILDING]: [118, 108, 84], [T.RUBBLE]: [118, 108, 92],
    [T.WALL]: [160, 132, 56], [T.HEDGE]: [116, 100, 46], [T.PLOUGH]: [98, 74, 50], [T.TRACK]: [150, 126, 60],
  };
  const r = mulberry32(map.seed + cx0 * 7 + cy0 * 13);
  const bc = document.createElement('canvas'); bc.width = cx1 - cx0; bc.height = cy1 - cy0;
  const bctx = bc.getContext('2d'); const img = bctx.createImageData(bc.width, bc.height);
  for (let cy = cy0; cy < cy1; cy++) for (let cx = cx0; cx < cx1; cx++) {
    const i = cy * gw + cx, t = map.t[i], x = cx * CS, y = cy * CS;
    let [Rr, G, B] = base[t];
    const v = (n(x / 70, y / 70) - 0.5) * 34 + (n(x / 16, y / 16) - 0.5) * 10;
    const green = (n2(x / 180, y / 180) - 0.45) * 50; // patches of greener grass
    if (t === T.GRASS || t === T.WALL || t === T.ORCHARD || t === T.ROAD || t === T.TRACK) { Rr -= green * 0.8; G += green * 0.15; B -= green * 0.1; }
    Rr += v; G += v * 0.9; B += v * 0.5;
    const o = ((cy - cy0) * (cx1 - cx0) + (cx - cx0)) * 4;
    img.data[o] = Rr; img.data[o + 1] = G; img.data[o + 2] = B; img.data[o + 3] = 255;
  }
  bctx.putImageData(img, 0, 0);
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (region) { ctx.beginPath(); ctx.rect(cx0 * CS * P, cy0 * CS * P, (cx1 - cx0) * CS * P, (cy1 - cy0) * CS * P); ctx.clip(); }
  ctx.drawImage(bc, cx0 * CS * P, cy0 * CS * P, (cx1 - cx0) * CS * P, (cy1 - cy0) * CS * P);
  // grain: blades & speckles
  const area = (cx1 - cx0) * (cy1 - cy0);
  for (let k = 0; k < area * 6; k++) {
    const x = (cx0 + r() * (cx1 - cx0)) * CS, y = (cy0 + r() * (cy1 - cy0)) * CS, t = map.t[map.idx(x, y)];
    if (t === T.WATER || t === T.BRIDGE) continue;
    const dark = r() < 0.5;
    ctx.fillStyle = dark ? `rgba(60,50,25,${0.12 + r() * 0.12})` : `rgba(235,215,150,${0.08 + r() * 0.1})`;
    ctx.fillRect(x * P, y * P, 1 + r() * 2, 1 + r() * 2);
  }
  for (let cy = cy0; cy < cy1; cy++) for (let cx = cx0; cx < cx1; cx++) {
    const i = cy * gw + cx, t = map.t[i], x = cx * CS, y = cy * CS;
    if (t === T.PLOUGH || t === T.WHEAT || t === T.FIELD) {
      ctx.strokeStyle = t === T.PLOUGH ? 'rgba(55,40,25,.4)' : t === T.WHEAT ? 'rgba(140,110,50,.35)' : 'rgba(80,90,40,.35)';
      ctx.lineWidth = t === T.PLOUGH ? 1.5 : 1; ctx.beginPath();
      const sp = t === T.PLOUGH ? 1.6 : 2.4;
      if (map.fieldDir[i]) for (let k = 0; k < CS; k += sp) { ctx.moveTo((x + k) * P, y * P); ctx.lineTo((x + k) * P, (y + CS) * P); }
      else for (let k = 0; k < CS; k += sp) { ctx.moveTo(x * P, (y + k) * P); ctx.lineTo((x + CS) * P, (y + k) * P); }
      ctx.stroke();
    } else if (t === T.FOREST || t === T.HEDGE) {
      for (let k = 0; k < 4; k++) { ctx.fillStyle = r() < 0.5 ? 'rgba(150,90,30,.35)' : 'rgba(50,40,22,.35)'; ctx.beginPath(); ctx.arc((x + r() * CS) * P, (y + r() * CS) * P, (0.5 + r() * 1.5) * P, 0, TAU); ctx.fill(); }
    } else if (t === T.RUBBLE) {
      for (let k = 0; k < 8; k++) { ctx.fillStyle = r() < 0.4 ? '#6e665a' : r() < 0.5 ? '#9a5a40' : '#8a8274'; ctx.fillRect((x + r() * CS) * P, (y + r() * CS) * P, (0.4 + r() * 1.2) * P, (0.4 + r() * 1.0) * P); }
    } else if (t === T.BUILDING) {
      ctx.fillStyle = 'rgba(60,52,40,.35)'; ctx.fillRect(x * P - 2, y * P - 2, CS * P + 4, CS * P + 4);
    }
  }
  ctx.restore();
  if (region) return;
  // river bed & banks
  ctx.save();
  const band = (w, col) => { ctx.beginPath(); for (let y = -5; y <= map.H + 5; y += 5) ctx.lineTo((map.riverX(y) - w) * P, y * P); for (let y = map.H + 5; y >= -5; y -= 5) ctx.lineTo((map.riverX(y) + w) * P, y * P); ctx.fillStyle = col; ctx.fill(); };
  band(15, 'rgba(96,86,56,.75)'); band(12, '#5e5640'); band(10, '#2f3d3a');
  ctx.restore();
  // roads
  for (const rd of map.roads) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const line = (w, col, dash) => { ctx.strokeStyle = col; ctx.lineWidth = w * P; ctx.setLineDash(dash || []); ctx.beginPath(); rd.pts.forEach(([x, y], k) => k ? ctx.lineTo(x * P, y * P) : ctx.moveTo(x * P, y * P)); ctx.stroke(); ctx.setLineDash([]); };
    if (rd.kind === 'asphalt') { line(rd.w * 1.7, 'rgba(110,96,64,.55)'); line(rd.w * 1.25, '#6e6a62'); line(rd.w * 1.05, '#77736a'); line(0.18, 'rgba(225,220,200,.45)', [5 * P, 7 * P]); }
    else {
      line(rd.w * 1.5, 'rgba(110,92,60,.5)'); line(rd.w * 1.1, '#94805c');
      ctx.save(); const off = rd.w * 0.28;
      for (const s of [-1, 1]) { ctx.strokeStyle = 'rgba(80,64,42,.55)'; ctx.lineWidth = 0.7 * P; ctx.beginPath(); rd.pts.forEach(([x, y], k) => { const nx = k < rd.pts.length - 1 ? rd.pts[k + 1][0] - x : x - rd.pts[k - 1][0], ny = k < rd.pts.length - 1 ? rd.pts[k + 1][1] - y : y - rd.pts[k - 1][1], L = Math.hypot(nx, ny) || 1; const px = x - ny / L * off * s, py = y + nx / L * off * s; k ? ctx.lineTo(px * P, py * P) : ctx.moveTo(px * P, py * P); }); ctx.stroke(); }
      ctx.restore();
      line(rd.w * 0.22, 'rgba(140,128,66,.6)');
    }
  }
}
