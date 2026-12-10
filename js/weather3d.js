'use strict';
// ---------- weather and night in the 3D view: sky and light, rain and snow, flares ----------
Object.assign(Renderer.prototype, {
  // adjusts the hour's light for the weather and the dark; called from the constructor before lights are made
  weatherSky(hr, g) {
    const w = g.weather || 'clear', night = g.hour === 'night';
    let o = { ...hr };
    if (night) o = { d: [0.35, 0.72, 0.4], c: '#a8bff0', i: 0.5, hz: '#121a2c', hm: 0.42, ex: 1.2, sky: '#6f88c4', gnd: '#202028', night: true };
    if (w !== 'clear') {
      const hz = { rain: '#8e938f', fog: '#b4b6b0', snow: '#c3c8d0' }[w];
      o.i *= w === 'fog' ? 0.38 : 0.5; o.hm = (o.hm || 0.22) * (night ? 1.1 : 2.1);
      if (!night) { o.hz = hz; o.sky = w === 'snow' ? '#e2e8f2' : '#c8ccd0'; o.c = w === 'snow' ? '#f2f4ff' : '#e8e4dc'; }
      else o.hz = w === 'snow' ? '#2a3040' : '#161a22';
    }
    this.wxFog = (WEATHER[w] || WEATHER.clear).fog * (night ? 0.85 : 1);
    this.skyTop = night ? '#070b16' : w === 'clear' ? '#6f8db0' : w === 'snow' ? '#c9d0da' : '#9ea3a6';
    if (night) {
      this.flareL = [0, 1].map(() => { const l = new THREE.PointLight('#fff0cc', 0, 300, 1.3); l.position.set(-999, -999, -999); this.scene.add(l); return l; });
    }
    if (w === 'rain' || w === 'snow') this.buildPrecip(w);
    return o;
  },
  buildPrecip(kind) {
    const snow = kind === 'snow', N = snow ? 5200 : 7000, geo = new THREE.BufferGeometry();
    const seed = new Float32Array(N * (snow ? 1 : 2) * 4);
    for (let i = 0; i < N; i++) { const a = Math.random(), b = Math.random(), c = Math.random(), d = Math.random();
      if (snow) seed.set([a, b, c, d], i * 4); else { seed.set([a, b, c, 0], i * 8); seed.set([a, b, c, 1], i * 8 + 4); } }
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 4));
    const uni = { uC: { value: new THREE.Vector3() }, uS: { value: 100 }, uT: { value: 0 }, uLen: { value: 1 }, uPx: { value: 400 }, uCol: { value: new THREE.Color(snow ? '#f4f6ff' : '#b8c4cc') }, uA: { value: snow ? 0.9 : 0.3 } };
    const vs = `precision highp float; attribute vec4 position; uniform vec3 uC; uniform float uS, uT, uLen, uPx; uniform mat4 projectionMatrix, modelViewMatrix; varying float vA;
      void main(){ vec3 p = position.xyz; float H = uS*0.9;
        ${snow ? 'float fall = uT*(1.1 + position.w*0.8); vec3 w = vec3(sin(uT*0.7 + position.w*30.0)*0.6 + uT*0.9, -fall, cos(uT*0.5 + position.w*20.0)*0.6 + uT*0.4);'
               : 'float fall = uT*(26.0 + position.z*6.0); vec3 w = vec3(uT*2.2, -fall, uT*0.8);'}
        vec3 q = vec3(mod(p.x*uS*2.0 + w.x - uC.x + uS, uS*2.0) - uS, mod(p.y*H + w.y - uC.y + H*0.5, H) - H*0.5, mod(p.z*uS*2.0 + w.z - uC.z + uS, uS*2.0) - uS);
        ${snow ? '' : 'q += vec3(0.085, -1.0, 0.03) * uLen * position.w;'}
        vec4 mv = modelViewMatrix*vec4(uC + q, 1.0); gl_Position = projectionMatrix*mv;
        vA = 1.0 - smoothstep(0.6, 1.0, max(abs(q.x), abs(q.z))/uS);
        ${snow ? 'gl_PointSize = clamp(uPx*(0.09 + position.w*0.08)*uS/60.0/max(-mv.z, 1.0), 2.4, 10.0);' : ''} }`;
    const fs = `precision mediump float; uniform vec3 uCol; uniform float uA; varying float vA;
      void main(){ ${snow ? 'vec2 d = gl_PointCoord - 0.5; float k = 1.0 - smoothstep(0.15, 0.5, length(d));' : 'float k = 1.0;'} gl_FragColor = vec4(uCol, uA*vA*k); }`;
    const mat = new THREE.RawShaderMaterial({ uniforms: uni, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, fog: false });
    const obj = snow ? new THREE.Points(geo, mat) : new THREE.LineSegments(geo, mat);
    obj.frustumCulled = false; obj.renderOrder = 5; this.scene.add(obj); this.precip = { obj, uni, snow };
  },
  updateWeather(sdt, dt) {
    const g = this.g, wx = g.wx;
    if (this.precip) {
      const P = this.precip, cam = this.camera.position, c = this.cam, th = this.hAt(c.x, c.y), k = this.fpv ? 0.15 : 0.42;
      // the box of falling rain sits between the eye and what it looks at, sized to the view so it reads at every zoom
      const S = this.fpv ? 34 : clamp(this.dist * 0.34, 30, 240);
      P.uni.uC.value.set(lerp(cam.x, c.x, k), lerp(cam.y, th, k), lerp(cam.z, c.y, k));
      P.uni.uS.value = S; P.uni.uT.value += Math.min(dt, 0.1); P.uni.uLen.value = P.snow ? 1 : clamp(S * 0.045, 1.2, 7);
      P.uni.uPx.value = this.gl.domElement.height;
      P.uni.uA.value = P.snow ? 0.9 : (this.fpv ? 0.22 : 0.3);
    }
    if (!wx) return;
    // flares: a white star under a little parachute, swinging as it drifts down; the two nearest the camera light the ground
    const fl = wx.flares, L = this.flareL;
    if (L) {
      const near = fl.slice().sort((a, b) => dist(a.x, a.y, this.cam.x, this.cam.y) - dist(b.x, b.y, this.cam.x, this.cam.y));
      L.forEach((l, i) => { const f = near[i]; if (!f) { l.intensity = 0; return; }
        const k = clamp(Math.min(f.t / 1.2, (f.life - f.t) / 4), 0, 1), h = this.hAt(f.x, f.y);
        l.position.set(f.x + Math.sin(this.time * 1.7 + i) * 1.5, h + f.z, f.y); l.intensity = 2.2 * k * (0.9 + Math.random() * 0.2); l.distance = 230; l.decay = 2; });
    }
    for (const f of fl) {
      const k = clamp(Math.min(f.t / 1.2, (f.life - f.t) / 4), 0, 1); if (k <= 0) continue;
      const h = this.hAt(f.x, f.y) + f.z, sx = f.x + Math.sin(this.time * 1.7) * 1.5;
      this.fireB.add(sx, f.y, h, 3.2 * k, Math.random() * 6, 0, 3, 2.8, 2.2, 1);
      this.fireB.add(sx, f.y, h, 14 * k, 0, 0, 0.6, 0.55, 0.45, 0.35 * k);
      if (sdt > 0 && Math.random() < sdt * 5) this.fxs.spawn({ sys: 'smoke', x: sx, y: f.y, z: h + 0.5, vz: 0.6, drag: 0.4, life: rand(4, 7), s0: 0.6, s1: 3.2, frame: Math.random() * 4 | 0, col: [0.75, 0.74, 0.72], a0: 0.22, buoy: 0.05 });
    }
  },
});
