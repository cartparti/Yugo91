'use strict';
// ---------- wounds, blood and gore (renderer only: nothing here affects the simulation) ----------
function bloodAtlas() { // billboard frames: 0 droplet, 1 mist, 2 spurt streak, 3 chunky splash. R = light term, A = density
  return canvasTex(256, 256, (c) => {
    const at = f => [(f % 2) * 128, (1 - Math.floor(f / 2)) * 128];
    const n = makeNoise(41);
    for (let f = 0; f < 4; f++) {
      const [ox, oy] = at(f), img = c.createImageData(128, 128);
      for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
        let u = (i - 64) / 64, v = (j - 64) / 64, a = 0, l = 0.55;
        if (f === 0) { const r = Math.hypot(u, v * 0.85); a = clamp((0.75 - r) * 6, 0, 1); l = 0.45 + clamp(0.4 - Math.hypot(u + 0.25, v + 0.3) * 1.4, 0, 1); }
        else if (f === 1) { const r = Math.hypot(u, v), nz = n(i / 18, j / 18) * 0.7 + n(i / 7, j / 7) * 0.3; a = clamp((1 - r * (1.1 + (nz - 0.5) * 1.2)) * 1.3, 0, 1); a *= a; l = 0.5 + (nz - 0.5) * 0.4; }
        else if (f === 2) { const w = 0.16 * (1 - Math.abs(u)) + 0.04; a = clamp((w - Math.abs(v + Math.sin(u * 5) * 0.04)) * 14, 0, 1) * clamp((1 - Math.abs(u)) * 3, 0, 1); l = 0.5 + clamp(-v * 3, 0, 0.4); }
        else { const r = Math.hypot(u, v), nz = n(i / 9 + 30, j / 9); a = clamp((0.62 - r - (nz - 0.5) * 0.5) * 7, 0, 1); for (let k = 0; k < 6; k++) { const aa = k * 1.1, dd = Math.hypot(u - Math.cos(aa) * 0.72, v - Math.sin(aa) * 0.72); a = Math.max(a, clamp((0.09 - dd) * 20, 0, 1)); } l = 0.42 + clamp(0.3 - Math.hypot(u + 0.2, v + 0.25), 0, 0.4); }
        const o = (j * 128 + i) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = l * 255; img.data[o + 3] = a * 255;
      }
      c.putImageData(img, ox, oy);
    }
  });
}
function bloodDecalAtlas() { // ground frames: 0 splat, 1 directional spray, 2 pool, 3 smear. RGB = thickness shading, A = coverage
  return canvasTex(512, 512, (c) => {
    const S = 256, at = f => [(f % 2) * S, (1 - Math.floor(f / 2)) * S];
    for (let f = 0; f < 4; f++) {
      const [ox, oy] = at(f), img = c.createImageData(S, S), n = makeNoise(f * 13 + 7), r0 = mulberry32(f * 99 + 1);
      const drops = []; for (let k = 0; k < (f === 1 ? 70 : f === 0 ? 26 : f === 2 ? 10 : 18); k++) {
        if (f === 1) { const t = r0(); drops.push([-0.85 + t * 1.75, (r0() - 0.5) * (0.12 + t * 0.55), 0.012 + r0() * 0.05 * (1 - t * 0.6)]); }
        else { const a = r0() * TAU, d = (f === 2 ? 0.75 : 0.45) + r0() * 0.45; drops.push([Math.cos(a) * d, Math.sin(a) * d, 0.015 + r0() * 0.05]); }
      }
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const u = (i - S / 2) / (S / 2), v = (j - S / 2) / (S / 2), nz = n(i / 26, j / 26) * 0.65 + n(i / 9, j / 9) * 0.35;
        let body = 0;
        if (f === 0) body = 0.42 + (nz - 0.5) * 0.35 - Math.hypot(u, v);
        else if (f === 1) body = (0.1 - Math.abs(v) * (1.6 - u)) * (u < 0.6 ? 1 : 0) + (nz - 0.5) * 0.08 - (u < -0.7 ? 0.2 : 0);
        else if (f === 2) body = 0.7 + (nz - 0.5) * 0.45 - Math.hypot(u * 1.05, v);
        else body = (0.16 - Math.abs(v + Math.sin(u * 3) * 0.08)) * clamp((0.9 - Math.abs(u)) * 4, 0, 1) + (nz - 0.5) * 0.12;
        let a = clamp(body * 18, 0, 1), th = clamp(body * 4, 0, 1);
        for (const [dx, dy, rr] of drops) { const d = Math.hypot(u - dx, v - dy); if (d < rr) { a = 1; th = Math.max(th, 0.5); } }
        const o = (j * S + i) * 4, l = 1 - th * 0.28; img.data[o] = img.data[o + 1] = img.data[o + 2] = l * 255; img.data[o + 3] = a * 235;
      }
      c.putImageData(img, ox, oy);
    }
  });
}

Object.assign(Renderer.prototype, {
  buildGore() {
    this.bloodB = new Billboards(this.scene, bloodAtlas(), false, 2400, 3, true);
    this.bloodB.mat.uniforms.fogMap.value = this.fogTex; this.bloodB.mat.uniforms.fogSize.value.set(this.m.W, this.m.H);
    this.gp = []; this.gibs = []; this.gseen = new WeakSet();
    // ground decals: one instanced mesh, atlas frame per instance, wet sheen that dries over minutes
    const DN = this.q.post ? 1800 : 900;
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    geo.setAttribute('aF', new THREE.InstancedBufferAttribute(new Float32Array(DN), 1));
    const mat = this.injectFog(new THREE.MeshStandardMaterial({ map: bloodDecalAtlas(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, roughness: 0.32, metalness: 0, envMapIntensity: 0.9 }));
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = sh => { prev(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aF;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvUv = vUv*0.5 + vec2(mod(aF, 2.0), floor(aF/2.0))*0.5;'); };
    this.decalIM = new THREE.InstancedMesh(geo, mat, DN); this.decalIM.count = 0; this.decalIM.frustumCulled = false; this.decalIM.receiveShadow = true; this.decalIM.renderOrder = 1;
    this.decalIM.setColorAt(0, new THREE.Color()); this.scene.add(this.decalIM);
    this.bdecals = []; this.bdN = DN; this.decalHead = 0; this.decalAgeT = 0;
    // gibs
    const gg = lumpy(new THREE.IcosahedronGeometry(1, 1), 0.5, 8);
    this.gibIM = new THREE.InstancedMesh(gg, this.injectFog(new THREE.MeshStandardMaterial({ roughness: 0.45 })), 260); this.gibIM.count = 0; this.gibIM.frustumCulled = false; this.gibIM.castShadow = true;
    this.gibIM.setColorAt(0, new THREE.Color()); this.scene.add(this.gibIM);
    this.gT = { M: new THREE.Matrix4(), Q: new THREE.Quaternion(), Q2: new THREE.Quaternion(), V: new THREE.Vector3(), S: new THREE.Vector3(), N: new THREE.Vector3(), U: new THREE.Vector3(0, 1, 0), E: new THREE.Euler(), C: new THREE.Color() };
  },
  goreLevel() { return this.g.gore || 'full'; },
  addDecal(x, y, frame, rot, s0, s1, grow) {
    if (!this.decalIM || !this.m.inside(x, y) || this.m.typeAt(x, y) === T.WATER) return;
    const i = this.decalHead; this.decalHead = (this.decalHead + 1) % this.bdN;
    const d = { i, x, y, frame, rot, s0, s1, grow: Math.max(0.01, grow), t0: this.time, h: this.hAt(x, y) };
    this.bdecals[i] = d; this.decalIM.count = Math.max(this.decalIM.count, i + 1);
    this.decalIM.geometry.attributes.aF.array[i] = frame; this.decalIM.geometry.attributes.aF.needsUpdate = true;
    this.placeDecal(d, true);
  },
  placeDecal(d, color) {
    const T3 = this.gT, k = clamp((this.time - d.t0) / d.grow, 0, 1), s = lerp(d.s0, d.s1, 1 - (1 - k) * (1 - k));
    const e = 0.6, hx = this.hAt(d.x + e, d.y) - this.hAt(d.x - e, d.y), hy = this.hAt(d.x, d.y + e) - this.hAt(d.x, d.y - e);
    T3.N.set(-hx / (2 * e), 1, -hy / (2 * e)).normalize(); T3.Q.setFromUnitVectors(T3.U, T3.N); T3.Q2.setFromAxisAngle(T3.U, -d.rot); T3.Q.multiply(T3.Q2);
    T3.V.set(d.x, d.h + 0.04, d.y); T3.S.set(s, 1, s); this.decalIM.setMatrixAt(d.i, T3.M.compose(T3.V, T3.Q, T3.S)); this.decalIM.instanceMatrix.needsUpdate = true;
    if (color) this.decalColor(d);
  },
  decalColor(d) {
    const age = this.time - d.t0, dry = smooth(20, 240, age);
    this.gT.C.setRGB(lerp(0.17, 0.075, dry), lerp(0.006, 0.024, dry), lerp(0.005, 0.015, dry)); this.decalIM.setColorAt(d.i, this.gT.C); this.decalIM.instanceColor.needsUpdate = true;
  },
  bloodBurst(f) {
    const h = this.hAt(f.x, f.y), heavy = f.kill || f.dmg > 55, head = f.site === 'head' || f.site === 'neck', a = f.a;
    const z = h + (f.blast ? 0.9 : head ? 1.9 : rand(1.0, 1.55));
    const nd = f.blast ? 26 : heavy ? 16 : 8;
    for (let i = 0; i < nd; i++) {
      const aa = f.blast ? Math.random() * TAU : a + gauss() * 0.35, sp = rand(2.5, f.blast ? 11 : 8);
      this.gp.push({ x: f.x, y: f.y, z, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, vz: rand(0.5, 4.5), t: 0, life: 2, s0: rand(0.05, 0.11), s1: 0.05, frame: 0, a0: 1, grav: 9.8, drag: 0.4, drop: Math.random() < 0.4 });
    }
    for (let i = 0; i < (f.blast ? 5 : head ? 4 : heavy ? 3 : 2); i++) this.gp.push({ x: f.x + Math.cos(a) * 0.3, y: f.y + Math.sin(a) * 0.3, z, vx: Math.cos(a) * rand(0.8, 2.2), vy: Math.sin(a) * rand(0.8, 2.2), vz: rand(0, 0.6), t: 0, life: rand(0.45, 0.9), s0: 0.25, s1: (f.blast ? 2.0 : head ? 0.95 : 0.6) * rand(0.7, 1.2), frame: 1, a0: head ? 0.9 : 0.7, drag: 2.4, mist: true, rot: Math.random() * TAU });
    if (heavy || f.blast) this.gp.push({ x: f.x, y: f.y, z, vx: Math.cos(a) * 5, vy: Math.sin(a) * 5, vz: 1.5, t: 0, life: 0.2, s0: 0.3, s1: 0.75, frame: 2, a0: 0.9, drag: 1, rot: 0, streak: a });
    // ground: splat at the feet and a spray thrown behind the wound
    this.addDecal(f.x + rand(-0.3, 0.3), f.y + rand(-0.3, 0.3), 0, Math.random() * TAU, 0.2, heavy ? rand(0.7, 1.1) : rand(0.4, 0.65), 0.5);
    if (!f.blast) { const dd = rand(0.6, 1.4); this.addDecal(f.x + Math.cos(a) * dd, f.y + Math.sin(a) * dd, Math.random() < 0.5 ? 1 : 0, a, 0.2, heavy ? rand(0.7, 1.1) : rand(0.45, 0.7), 0.15); }
    else for (let k = 0; k < 3; k++) { const aa = Math.random() * TAU, dd = rand(0.5, 2.5); this.addDecal(f.x + Math.cos(aa) * dd, f.y + Math.sin(aa) * dd, k ? 0 : 1, aa, 0.3, rand(0.8, 1.8), 0.2); }
  },
  spawnGib(x, y, z, a, sp, scale, col, limb) {
    if (this.gibs.length >= 250) this.gibs.shift();
    const aa = a + gauss() * 0.9;
    this.gibs.push({ x, y, z, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, vz: rand(4, 12), sx: scale[0], sy: scale[1], sz: scale[2], col, rx: Math.random() * 6, ry: Math.random() * 6, w: rand(6, 16), t: 0, life: rand(90, 150), trail: 0, limb });
  },
  // decide what a fresh body looks like: thrown by blasts, dismembered, still dying, bleeding out
  bodyInit(b, st) {
    const lvl = this.goreLevel(), full = lvl === 'full', any = lvl !== 'off', fresh = this.g.time - b.t < 1.5;
    st.x0 = b.x; st.y0 = b.y; st.mask = 0; st.blood = any ? rand(0.45, 0.85) : 0; st.wr = 0; st.fly = 0; st.fh = 0;
    let poolS = rand(1.0, 1.5);
    const uni = new THREE.Color(b.c), skin = new THREE.Color(0.5, 0.3, 0.2), red = new THREE.Color(0.32, 0.02, 0.015);
    if (b.br > 0 && !b.crush) {
      const d = dist(b.x, b.y, b.bx, b.by), k = clamp(1 - d / b.br, 0, 1), a = d > 0.2 ? Math.atan2(b.y - b.by, b.x - b.bx) : Math.random() * TAU;
      const h = this.hAt(b.x, b.y);
      if (fresh) {
        b.ha = a; st.noGun = k > 0.5 && Math.random() < 0.7;
        if (st.noGun) this.spawnGib(st.x0, st.y0, h + 1.2, a, rand(4, 9), [0.5, 0.05, 0.05], new THREE.Color(0.05, 0.05, 0.05));
      }
      st.blood = any ? clamp(0.65 + k * 0.35, 0, 0.99) : 0;
      if (full && fresh) {
        if (k > 0.8 && b.br >= 6) { // direct hit: nothing recognisable is left
          st.gone = true;
          for (let i = 0; i < 12; i++) this.spawnGib(st.x0, st.y0, h + rand(0.4, 1.4), a, rand(4, 14), i < 4 ? [rand(0.1, 0.16), rand(0.1, 0.16), rand(0.3, 0.45)] : [rand(0.06, 0.14), rand(0.06, 0.14), rand(0.06, 0.16)], i < 4 ? uni : i < 6 ? skin : red, i < 4);
          for (let i = 0; i < 4; i++) { const aa = Math.random() * TAU, dd = rand(0.5, 3.5); this.addDecal(st.x0 + Math.cos(aa) * dd, st.y0 + Math.sin(aa) * dd, i % 2 ? 0 : 3, aa, 0.4, rand(1.2, 2.4), 0.3); }
          this.addDecal(st.x0, st.y0, 2, Math.random() * TAU, 0.5, rand(1.6, 2.4), 3);
          this.bloodBurst({ x: st.x0, y: st.y0, a, dmg: 200, blast: true, kill: true });
          return;
        }
        if (k > 0.3) {
          const lose = (bit, sc) => { st.mask |= bit; this.spawnGib(st.x0, st.y0, h + 0.5, a, rand(5, 11), sc, uni, true); poolS += 0.25; };
          if (Math.random() < 0.6 * k) { const L = Math.random() < 0.5; if (k > 0.55 && Math.random() < 0.5) lose(L ? 2 : 8, [0.14, 0.14, 0.5]); else lose(L ? 1 : 4, [0.11, 0.11, 0.34]); }
          if (Math.random() < 0.28 * k) { if (!(st.mask & 12)) lose(Math.random() < 0.5 ? 4 : 8, [0.12, 0.12, 0.4]); else if (!(st.mask & 3)) lose(1, [0.11, 0.11, 0.34]); }
          if (b.br >= 8 && Math.random() < 0.16 * k) { st.mask |= 16; this.spawnGib(st.x0, st.y0, h + 1.8, a, rand(5, 10), [0.15, 0.17, 0.15], b.h ? new THREE.Color(b.h) : skin, true); poolS += 0.3; }
          if (st.mask) for (let i = 0; i < 4; i++) this.spawnGib(st.x0, st.y0, h + 0.8, a, rand(3, 9), [rand(0.05, 0.1), rand(0.05, 0.1), rand(0.05, 0.12)], red);
        }
      }
    } else if (b.hv && full && fresh && !b.crush) {
      // a heavy machine-gun or cannon round does not make a hole, it takes away what it hits
      const h = this.hAt(b.x, b.y), a = b.ha !== undefined ? b.ha : Math.random() * TAU, site = b.site || '';
      const lose = (bit, z, sc, col) => { st.mask |= bit; this.spawnGib(st.x0, st.y0, h + z, a, rand(4, 10), sc, col || uni, true); poolS += 0.3; };
      if (/head|neck/.test(site)) lose(16, 1.7, [0.15, 0.17, 0.15], b.h ? new THREE.Color(b.h) : skin);
      else if (site === 'left arm') lose(32, 1.25, [0.1, 0.1, 0.5]);
      else if (site === 'right arm') lose(64, 1.25, [0.1, 0.1, 0.5]);
      else if (site === 'left leg') lose(Math.random() < 0.5 ? 2 : 1, 0.5, [0.13, 0.13, 0.45]);
      else if (site === 'right leg') lose(Math.random() < 0.5 ? 8 : 4, 0.5, [0.13, 0.13, 0.45]);
      for (let i = 0; i < 5; i++) this.spawnGib(st.x0, st.y0, h + rand(0.8, 1.4), a, rand(3, 9), [rand(0.04, 0.09), rand(0.04, 0.09), rand(0.05, 0.11)], red);
      this.bloodBurst({ x: st.x0, y: st.y0, a, dmg: 120, kill: true, site });
      for (let k = 0; k < 2; k++) { const dd = rand(1, 3); this.addDecal(st.x0 + Math.cos(a) * dd, st.y0 + Math.sin(a) * dd, k ? 0 : 1, a, 0.3, rand(0.8, 1.4), 0.2); }
      st.blood = 0.95;
    } else if (!b.crush && fresh && b.site !== 'head' && b.site !== 'neck') {
      if (Math.random() < 0.3) st.stagger = rand(0.45, 1.0);
      if (Math.random() < 0.38) { st.wr = rand(0.6, 1); st.wrT = rand(10, 30); }
    }
    st.poolS = poolS * (st.mask ? 1.25 : 1);
  },
  // a body keeps bleeding: a cut artery pumps in spurts until the heart stops, other wounds seep into a spreading pool;
  // the wounded go on bleeding until they are patched up, and a man dragged to cover leaves a smear behind him
  bleedBody(b, st, rd, dt) {
    if (dt <= 0 || st.gone || b.evac || this.goreLevel() === 'off' || b.civ && !b.s) return;
    if (Math.abs(b.x - this.cam.x) > 260 || Math.abs(b.y - this.cam.y) > 260) return;
    const site = b.site || '', down = !!(b.s && b.s.p && b.s.p.down), age = this.g.time - b.t;
    if (st.wj === undefined) {
      st.wj = /head/.test(site) ? 2 : /neck/.test(site) ? 1 : /chest/.test(site) ? 1 : /abdomen|pelvis/.test(site) ? 0 : /left arm/.test(site) ? 10 : /right arm/.test(site) ? 13 : /left leg/.test(site) ? 4 : /right leg/.test(site) ? 7 : 1;
      st.art = /neck/.test(site) ? 0.9 : /leg|pelvis/.test(site) ? 0.35 : /arm/.test(site) ? 0.2 : b.br > 0 && st.mask ? 1 : 0.06;
      st.art = Math.random() < st.art; st.hr = rand(1.5, 2.1); st.beat = 0; st.ooze = rand(0.6, 1.4); st.pools = 0; st.poolT = rand(6, 10);
      st.artEnd = down ? 1e9 : rand(5, 12); // a heart beats on for a few seconds after a fatal wound
    }
    if (age > 600) return;
    const [jx, jy, jz] = rd.joint(st.wj), h = this.hAt(jx, jz);
    // arterial: pulses that weaken as the pressure falls
    if (st.art && (down || age < st.artEnd)) {
      const pr = down ? clamp(1 - age / 160, 0.25, 1) : 1 - age / st.artEnd;
      st.beat -= dt * st.hr * (down ? 1.15 : 1 - age / st.artEnd * 0.5);
      if (st.beat <= 0) { st.beat = 1;
        const a = Math.random() * TAU, sp = 1.2 + pr * 2.8;
        for (let i = 0; i < 3 + Math.round(pr * 5); i++) { const aa = a + gauss() * 0.3, v = sp * rand(0.6, 1.1); this.gp.push({ x: jx, y: jz, z: jy + 0.05, vx: Math.cos(aa) * v, vy: Math.sin(aa) * v, vz: rand(0.8, 2.2) * (0.5 + pr), t: 0, life: 1.6, s0: rand(0.04, 0.08), s1: 0.03, frame: 0, a0: 1, grav: 9.8, drag: 0.6, drop: Math.random() < 0.6 }); }
        this.addDecal(jx + Math.cos(a) * sp * 0.25, jz + Math.sin(a) * sp * 0.25, 0, a, 0.1, 0.25 + pr * 0.3, 0.2);
      }
    }
    // seeping: drips at the wound, and the pool under him widens
    st.ooze -= dt; if (st.ooze <= 0 && (down || age < 90)) { st.ooze = down ? rand(0.8, 1.6) : rand(1.5, 3.5) * (1 + age / 30);
      this.gp.push({ x: jx + rand(-0.05, 0.05), y: jz + rand(-0.05, 0.05), z: jy, vx: 0, vy: 0, vz: -0.2, t: 0, life: 1, s0: 0.05, s1: 0.03, frame: 0, a0: 1, grav: 9.8, drop: Math.random() < 0.35 }); }
    if (st.pooled || down) { st.poolT -= dt; if (st.poolT <= 0 && st.pools < (down ? 3 : 1) && rd.sleep !== undefined) { st.poolT = rand(8, 14); st.pools++;
      this.addDecal(jx + rand(-0.15, 0.15), jz + rand(-0.15, 0.15), 2, Math.random() * TAU, 0.3, (st.poolS || 1.2) * (0.5 + st.pools * 0.12) * (st.art ? 1.2 : 1), rand(15, 30)); } }
    // dragged: a smear along the ground behind him
    if (b.drag) { const [px, , pz] = rd.joint(0);
      if (st.dgx === undefined) { st.dgx = px; st.dgy = pz; }
      const d = dist(px, pz, st.dgx, st.dgy); if (d > 0.45) { this.addDecal((px + st.dgx) / 2, (pz + st.dgy) / 2, 3, Math.atan2(pz - st.dgy, px - st.dgx), 0.2, d + 0.35, 0.2); st.dgx = px; st.dgy = pz; } }
    else st.dgx = undefined;
  },
  // walking wounded leave drops of blood where they go
  dripLiving(s, st, dt) {
    if (dt <= 0 || s.hp > 65 || this.goreLevel() === 'off') return;
    st.drip = (st.drip || 0) - dt * (s.moving ? 1.6 : 0.5) * (1.4 - s.hp / 65);
    if (st.drip > 0) return; st.drip = rand(0.5, 1.1);
    if (Math.abs(s.x - this.cam.x) > 200 || Math.abs(s.y - this.cam.y) > 200) return;
    this.addDecal(s.x + rand(-0.25, 0.25), s.y + rand(-0.25, 0.25), Math.random() < 0.7 ? 0 : 3, Math.random() * TAU, 0.05, rand(0.1, 0.24), 0.1);
  },
  goreUpdate(dt) {
    if (!this.bloodB) return;
    const g = this.g, lvl = this.goreLevel(), GS = this.gseen;
    for (const f of g.fx) {
      if (f.type !== 'blood' || GS.has(f)) continue; GS.add(f);
      if (lvl === 'off') continue;
      if (f.x < this.cam.x - 700 || f.x > this.cam.x + 700 || f.y < this.cam.y - 700 || f.y > this.cam.y + 700) continue;
      if (!g.visibleArea(f.x, f.y, g.playerTeam)) continue;
      this.bloodBurst(f);
    }
    // particles
    const B = this.bloodB;
    for (const p of this.gp) {
      p.t += dt; const dr = Math.exp(-(p.drag || 0) * dt); p.vx *= dr; p.vy *= dr; p.vz = p.vz * dr - (p.grav || 0) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.grav) { const gh = this.hAt(p.x, p.y); if (p.z < gh) { p.t = p.life; if (p.drop && this.bdecals.length < 1e9) this.addDecal(p.x, p.y, Math.random() < 0.5 ? 0 : 3, Math.random() * TAU, 0.05, rand(0.12, 0.3), 0.1); } }
    }
    this.gp = this.gp.filter(p => p.t < p.life); if (this.gp.length > 2000) this.gp.splice(0, this.gp.length - 2000);
    for (const p of this.gp) {
      const k = p.t / p.life, s = lerp(p.s0, p.s1, p.mist ? 1 - (1 - k) * (1 - k) : k), a = p.a0 * (p.mist ? (1 - k) * (1 - k) : 1 - k * 0.3);
      const cr = p.mist ? 0.42 : 0.3, cg = 0.02, cb = 0.018;
      B.add(p.x, p.y, p.z, s, p.streak !== undefined ? this.screenAng(p.x, p.y, p.z, p.streak) : (p.rot || 0), p.frame, cr, cg, cb, a);
    }
    // gibs: tumble, bounce, leave a trail, then lie where they land
    const T3 = this.gT, im = this.gibIM; let n = 0;
    for (const q of this.gibs) {
      q.t += dt;
      if (!q.rest) {
        q.vz -= 22 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rx += q.w * dt; q.ry += q.w * 0.6 * dt;
        q.trail -= dt; if (q.trail <= 0 && lvl !== 'off') { q.trail = 0.035; this.gp.push({ x: q.x, y: q.y, z: q.z, vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: 0, t: 0, life: 0.9, s0: 0.12, s1: 0.04, frame: 0, a0: 0.9, grav: 9.8, drop: Math.random() < 0.3 }); }
        const gh = this.hAt(q.x, q.y); if (q.z < gh + q.sy * 0.6) { q.z = gh + q.sy * 0.6; if (q.vz < -2.5) this.addDecal(q.x, q.y, Math.random() < 0.5 ? 0 : 3, Math.atan2(q.vy, q.vx), 0.1, rand(0.3, 0.7) * (q.limb ? 1.5 : 1), 0.12); q.vz *= -0.25; q.vx *= 0.45; q.vy *= 0.45; q.w *= 0.4; if (Math.abs(q.vz) < 1) q.rest = true; }
      }
      if (n >= 260) continue;
      T3.E.set(q.rx, q.ry, 0); T3.Q.setFromEuler(T3.E); T3.V.set(q.x, q.z, q.y); T3.S.set(q.sx, q.sy, q.sz);
      im.setMatrixAt(n, T3.M.compose(T3.V, T3.Q, T3.S)); im.setColorAt(n, q.col); n++;
    }
    this.gibs = this.gibs.filter(q => q.t < q.life);
    im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    // pools keep spreading; everything dries from wet crimson to brown-black
    for (const d of this.bdecals) if (d && this.time - d.t0 < d.grow + 0.1) this.placeDecal(d, false);
    this.decalAgeT -= dt; if (this.decalAgeT <= 0) { this.decalAgeT = 1; for (const d of this.bdecals) if (d && this.time - d.t0 < 300) this.decalColor(d); }
    B.flush();
  },
  screenAng(x, y, z, a) { // orient a streak billboard along a world direction
    const p0 = this.gT.V.set(x, z, y).project(this.camera), x0 = p0.x, y0 = p0.y, p1 = this.gT.N.set(x + Math.cos(a), z, y + Math.sin(a)).project(this.camera);
    return Math.atan2((p1.y - y0) / this.camera.aspect, p1.x - x0) * 1 + 0;
  },
  drawDossierMark(ui) {
    const s = ui.dz; if (!s) return; const b = s.alive ? s : s.body; if (!b) return;
    const ctx = this.octx, c = this.w2s(b.x, b.y, s.alive ? 2.9 : 0.8); if (c[2] >= 1) return;
    const t = performance.now() / 1000, bob = Math.sin(t * 4) * 2, x = c[0], y = c[1] - 6 + bob;
    ctx.save(); ctx.setTransform(this.odpr, 0, 0, this.odpr, 0, 0);
    ctx.fillStyle = s.alive ? 'rgba(246,210,122,.95)' : 'rgba(200,60,50,.95)'; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 6, y - 9); ctx.lineTo(x + 6, y - 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    const p = s.p, label = s.squad.team === 0 || !s.alive ? `${p.rank.toUpperCase()} ${p.last.toUpperCase()}${s.alive ? '' : ' ✝'}` : 'HOSTILE';
    ctx.font = '700 10.5px "Barlow",sans-serif'; ctx.textAlign = 'center'; const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(16,16,14,.8)'; ctx.fillRect(x - w / 2, y - 26, w, 15); ctx.fillStyle = s.alive ? '#f6d27a' : '#e07a6a'; ctx.fillText(label, x, y - 15);
    ctx.restore();
  },
});
