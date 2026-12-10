'use strict';
// ---------- field works in the 3D view: trenches, blown bridges, and the overlay marks for mines, wounded and work in progress ----------
Object.assign(Renderer.prototype, {
  drawTrench(tr) {
    const c = this.tctx, k = PXT, ca = Math.cos(tr.a), sa = Math.sin(tr.a);
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    // spoil thrown up on the enemy side, then the dark cut of the trench itself
    c.strokeStyle = this.g.weather === 'snow' ? 'rgba(120,104,84,.55)' : 'rgba(118,96,66,.85)'; c.lineWidth = 3.4 * k; c.beginPath();
    tr.cells.forEach(([x, y], i) => { const px = (x + ca * 1.8) * k, py = (y + sa * 1.8) * k; i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.stroke();
    c.strokeStyle = 'rgba(40,30,20,.92)'; c.lineWidth = 1.7 * k; c.beginPath();
    tr.cells.forEach(([x, y], i) => { i ? c.lineTo(x * k, y * k) : c.moveTo(x * k, y * k); }); c.stroke();
    c.restore(); this.texDirty = true; this.texT = 0;
    // a low parapet of earth along the front lip
    if (!this.berms) {
      const geo = lumpy(new THREE.SphereGeometry(1, 7, 5), 0.35, 11); geo.scale(1, 0.32, 0.6);
      this.berms = new THREE.InstancedMesh(geo, this.injectFog(new THREE.MeshStandardMaterial({ color: '#6a5a44', roughness: 1 })), 600); this.berms.count = 0; this.berms.castShadow = this.berms.receiveShadow = true; this.berms.frustumCulled = false; this.scene.add(this.berms);
    }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
    for (const [x, y] of tr.cells) for (let j = 0; j < 2 && this.berms.count < 600; j++) {
      const bx = x + ca * 1.7 + (j - 0.5) * -sa * 1.6, by = y + sa * 1.7 + (j - 0.5) * ca * 1.6;
      Q.setFromEuler(E.set(0, -tr.a + Math.PI / 2 + rand(-0.3, 0.3), 0)); S.set(rand(1.1, 1.5), rand(0.9, 1.3), 1); V.set(bx, this.hAt(bx, by) + 0.1, by);
      this.berms.setMatrixAt(this.berms.count++, M.compose(V, Q, S));
    }
    this.berms.instanceMatrix.needsUpdate = true;
  },
  dropBridge(x, y) {
    if (!this.bridgeObjs) return;
    let best = null, bd = 60; for (const b of this.bridgeObjs) { const d = dist(b.x, b.y, x, y); if (d < bd && !b.down) { bd = d; best = b; } }
    if (!best) return; best.down = true;
    const d = best.deck, L = d.geometry.parameters.width, W = d.geometry.parameters.depth, y0 = d.position.y;
    d.visible = false; for (const r of best.rails) r.visible = false;
    // the span breaks in the middle and both halves sag into the river
    for (const s of [-1, 1]) {
      const half = new THREE.Mesh(new THREE.BoxGeometry(L * 0.45, 0.5, W), d.material); half.castShadow = half.receiveShadow = true;
      const cx = best.x + Math.cos(best.a) * s * L * 0.26, cy = best.y + Math.sin(best.a) * s * L * 0.26;
      half.position.set(cx, y0 - 2.4, cy); half.rotation.order = 'YXZ'; half.rotation.y = -best.a; half.rotation.z = s * 0.28; this.scene.add(half);
    }
    for (let i = 0; i < 30; i++) this.fxs.spawn({ sys: 'smoke', x: x + rand(-10, 10), y: y + rand(-6, 6), z: y0, vz: rand(2, 8), vx: rand(-3, 3), vy: rand(-3, 3), drag: 0.6, life: rand(5, 10), s0: 3, s1: rand(10, 18), frame: Math.random() * 4 | 0, col: [0.55, 0.52, 0.48], a0: 0.6, buoy: 0.1 });
  },
  drawFieldOverlay(ctx, on, ui) {
    const g = this.g, L = g.logi, pt = g.playerTeam; if (!L || this.fpv) return;
    // our own minefields: small marks so you do not drive into them
    ctx.lineWidth = 1.4;
    for (const m of L.mines) { if (m.team !== pt) continue; const s = this.w2s(m.x, m.y, 0.2); if (!on(s)) continue;
      ctx.strokeStyle = m.at ? 'rgba(255,190,80,.85)' : 'rgba(255,120,90,.8)'; ctx.beginPath(); ctx.moveTo(s[0] - 3, s[1] - 3); ctx.lineTo(s[0] + 3, s[1] + 3); ctx.moveTo(s[0] + 3, s[1] - 3); ctx.lineTo(s[0] - 3, s[1] + 3); ctx.stroke(); }
    // our wounded waiting for a medic, with the time they have left
    for (const c of L.cas) { if (c.done || c.team !== pt) continue; const s = this.w2s(c.x, c.y, 1.4); if (!on(s)) continue;
      const k = clamp((c.until - g.time) / (BLEED[1]), 0, 1);
      ctx.fillStyle = 'rgba(12,12,10,.7)'; ctx.fillRect(s[0] - 7, s[1] - 7, 14, 14); ctx.fillStyle = c.medic ? '#8fd16a' : '#e8503c';
      ctx.fillRect(s[0] - 1.6, s[1] - 5, 3.2, 10); ctx.fillRect(s[0] - 5, s[1] - 1.6, 10, 3.2);
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(s[0] - 7, s[1] + 8, 14, 2.5); ctx.fillStyle = '#e8503c'; ctx.fillRect(s[0] - 7, s[1] + 8, 14 * k, 2.5);
      if (c.medic) { ctx.fillStyle = '#8fd16a'; ctx.fillRect(s[0] - 7, s[1] + 11, 14 * clamp(c.care / (c.need || 6), 0, 1), 2); } }
    // engineers at work, and the reach of a selected supply truck
    for (const sq of g.squads) { if (sq.team !== pt || !sq.working || !sq.engTask) continue; const e = sq.engTask, s = this.w2s(e.x, e.y, 1); if (!on(s)) continue;
      ctx.strokeStyle = 'rgba(255,210,120,.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(s[0], s[1], 11, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(e.t / e.dur, 0, 1)); ctx.stroke();
      ctx.font = '700 10px "Barlow",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd890'; ctx.fillText({ mine: 'LAYING MINES', dig: 'DIGGING IN', blow: 'PLACING CHARGES' }[e.kind], s[0], s[1] - 16); }
    for (const sq of g.squads) { if (sq.team !== pt || !sq.engTask || sq.working) continue; const e = sq.engTask; const s = this.w2s(e.x, e.y, 0.3); if (!on(s)) continue;
      ctx.strokeStyle = 'rgba(255,210,120,.6)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5; this.ring(ctx, e.x, e.y, e.kind === 'mine' ? 12 : 8); ctx.stroke(); ctx.setLineDash([]); }
    if (ui && ui.sel) for (const u of ui.sel) if (u.kind === 'veh' && u.def.supply && u.alive) {
      ctx.strokeStyle = 'rgba(140,220,140,.55)'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1.5; this.ring(ctx, u.x, u.y, SUPPLY_R, 0.3); ctx.stroke(); ctx.setLineDash([]);
      const s = this.w2s(u.x, u.y, 5); if (on(s)) { ctx.font = '700 10px "Barlow",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#a8e0a0'; ctx.fillText(`SUPPLY ${Math.round(u.cargo / u.def.supply * 100)}%`, s[0], s[1] - 12); }
    }
  },
  // ---------- civilians: villagers on foot, and their cars and tractors ----------
  drawCivilians(dt, cw, A, B, C, SC) {
    const g = this.g, cv = g.civ; if (!cv) return;
    const vis = o => { if ((o._vt || 0) > g.time) return o._v; o._vt = g.time + 0.5; o._v = g.visibleArea(o.x, o.y, g.playerTeam); return o._v; };
    for (const p of cv.people) {
      if (!p.alive || p.state === 'car' || p.state === 'gone' || p.state === 'home' || !vis(p)) continue;
      const key = 'c' + p.id; let st = this.anim.get(key);
      if (!st) { st = { ph: Math.random() * 6, mv: 0, rn: 0, face: p.face, col: new THREE.Color(p.col), helm: new THREE.Color(p.hair), K: [1, 0, 0, 0], seed: Math.random() }; this.anim.set(key, st); }
      const k = Math.min(1, dt * 7), run = p.moving && p.run; st.mv += ((p.moving && !run ? 1 : 0) - st.mv) * k; st.rn += ((run ? 1 : 0) - st.rn) * k;
      st.ph += dt * (p.moving ? Math.max(2.2, (p.vel || 2) * 2.3) : 0); if (dt > 0) st.face += angDiff(st.face, p.face) * Math.min(1, dt * 8);
      // the old walk bent over; everyone keeps their head down when they run
      A[0] = st.ph; A[1] = st.mv; A[2] = st.rn; A[3] = 0; B[0] = run ? 0.25 : p.age > 65 ? 0.18 : 0; B[1] = 0; B[2] = 0; B[3] = 0; C[0] = 1; C[1] = st.seed; C[2] = 1; C[3] = 0;
      cw.push('body', p.x, this.hAt(p.x, p.y), p.y, st.face, SC * p.sc, A, B, C, st.col, st.helm, st.K);
    }
    // vehicles
    const live = this.civMeshes || (this.civMeshes = new Map());
    for (const c of cv.cars) {
      let m = live.get(c.id);
      if (!m) { m = this.makeCivCar(c); live.set(c.id, m); }
      if (c.state === 'gone') { m.visible = false; continue; }
      m.visible = vis(c) || c.state === 'parked' && dist(c.x, c.y, this.cam.x, this.cam.y) < this.dist * 1.2;
      m.position.set(c.x, this.hAt(c.x, c.y), c.y); m.rotation.y = -c.hd;
      if (!c.alive && !m.userData.burnt) { m.userData.burnt = true; m.traverse(o => { if (o.material && o.material.color) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.18); } }); }
      if (c.alive && c.state === 'drive' && m.userData.wheels) for (const w of m.userData.wheels) w.rotation.z -= c.speed * dt / 0.35;
      if (!c.alive && dt > 0 && Math.random() < dt * 3) this.fxs.spawn({ sys: 'smoke', x: c.x, y: c.y, z: this.hAt(c.x, c.y) + 1.2, vz: 2.5, drag: 0.3, life: rand(4, 8), s0: 1, s1: 6, frame: Math.random() * 4 | 0, col: [0.1, 0.1, 0.1], a0: 0.5, buoy: 0.15 });
    }
  },
  makeCivCar(c) {
    const grp = new THREE.Group(), mat = this.injectFog(new THREE.MeshStandardMaterial({ color: c.col, roughness: 0.55, metalness: 0.15 })), dark = this.injectFog(new THREE.MeshStandardMaterial({ color: '#1c1c1c', roughness: 0.9 })), glass = this.injectFog(new THREE.MeshStandardMaterial({ color: '#2a3238', roughness: 0.15, metalness: 0.3 }));
    const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; grp.add(b); return b; };
    const wheels = [], wheel = (r, w, x, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 12).rotateX(Math.PI / 2), dark); o.position.set(x, r, z); o.castShadow = true; grp.add(o); wheels.push(o); };
    if (c.tractor) { // small farm tractor with a trailer of belongings
      box(1.6, 0.7, 0.9, 0.5, 1.0, 0, mat); box(0.9, 1.1, 1.0, -0.35, 1.5, 0, mat); box(0.85, 0.06, 1.15, -0.35, 2.12, 0, dark);
      wheel(0.62, 0.35, -0.4, 0.62); wheel(0.62, 0.35, -0.4, -0.62); wheel(0.36, 0.22, 1.05, 0.55); wheel(0.36, 0.22, 1.05, -0.55);
      box(2.6, 0.5, 1.7, -2.6, 0.75, 0, this.injectFog(new THREE.MeshStandardMaterial({ color: '#6a5a40', roughness: 1 }))); wheel(0.32, 0.2, -2.6, 0.8); wheel(0.32, 0.2, -2.6, -0.8);
      for (let k = 0; k < 3; k++) box(rand(0.5, 0.9), rand(0.3, 0.6), rand(0.5, 0.8), -2.2 - k * 0.6, 1.2, rand(-0.4, 0.4), this.injectFog(new THREE.MeshStandardMaterial({ color: pick(['#8a7a62', '#5a4a3a', '#3e4a5a', '#a89878']), roughness: 1 })));
    } else { // what stood in a Yugoslav village yard in 1991
      const kind = c.kind || (c.kind = pick(['yugo', 'yugo', 'fica', 'stojadin', 'stojadin', 'saloon', 'kombi'])), chrome = this.injectFog(new THREE.MeshStandardMaterial({ color: '#b9bcbc', roughness: 0.3, metalness: 0.8 }));
      let roofY = 1.66;
      if (kind === 'fica') { // the tiny rear-engined "Fića": rounded, high, narrow
        box(3.0, 0.6, 1.36, 0, 0.6, 0, mat); const cab = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 8, 0, TAU, 0, Math.PI / 2).scale(1.05, 0.7, 0.8), mat); cab.position.set(-0.15, 0.88, 0); cab.castShadow = true; grp.add(cab);
        box(1.2, 0.36, 1.3, -0.15, 1.12, 0, glass); for (const x of [-0.95, 0.95]) for (const z of [-0.6, 0.6]) wheel(0.27, 0.15, x, z); box(0.05, 0.1, 1.2, 1.52, 0.5, 0, chrome); roofY = 1.5;
      } else if (kind === 'stojadin') { // the five-door "Stojadin": long sloping tail
        box(3.85, 0.62, 1.6, 0, 0.62, 0, mat); box(2.1, 0.52, 1.46, -0.35, 1.18, 0, mat); box(2.12, 0.4, 1.48, -0.35, 1.2, 0, glass);
        const tail = box(0.75, 0.5, 1.46, -1.6, 1.1, 0, mat); tail.rotation.z = -0.55; box(0.04, 0.38, 1.3, 0.72, 1.16, 0, glass); box(0.05, 0.12, 1.5, 1.94, 0.55, 0, chrome);
        for (const x of [-1.25, 1.2]) for (const z of [-0.74, 0.74]) wheel(0.3, 0.18, x, z);
      } else if (kind === 'saloon') { // a three-box saloon with a boot
        box(4.2, 0.62, 1.64, 0, 0.62, 0, mat); box(1.9, 0.52, 1.5, -0.15, 1.18, 0, mat); box(1.92, 0.4, 1.52, -0.15, 1.2, 0, glass); box(0.05, 0.12, 1.55, 2.12, 0.58, 0, chrome); box(0.05, 0.12, 1.55, -2.12, 0.58, 0, chrome);
        for (const x of [-1.35, 1.3]) for (const z of [-0.76, 0.76]) wheel(0.31, 0.18, x, z); roofY = 1.62;
      } else if (kind === 'kombi') { // a white factory minibus
        const wm = this.injectFog(new THREE.MeshStandardMaterial({ color: '#d8d6cc', roughness: 0.5 })); box(4.4, 1.55, 1.8, 0, 1.15, 0, wm); box(4.42, 0.4, 1.82, 0, 1.45, 0, glass); box(0.04, 0.55, 1.6, 2.21, 1.35, 0, glass);
        box(4.42, 0.18, 1.82, 0, 0.62, 0, mat); for (const x of [-1.45, 1.4]) for (const z of [-0.82, 0.82]) wheel(0.33, 0.2, x, z); roofY = 2.1;
      } else { // the Yugo hatchback
        box(3.4, 0.62, 1.55, 0, 0.62, 0, mat); box(1.9, 0.55, 1.42, -0.25, 1.2, 0, mat); box(1.92, 0.42, 1.44, -0.25, 1.22, 0, glass); box(0.04, 0.4, 1.3, 0.72, 1.18, 0, glass);
        box(0.05, 0.1, 1.45, 1.72, 0.52, 0, chrome); for (const x of [-1.1, 1.1]) for (const z of [-0.72, 0.72]) wheel(0.3, 0.18, x, z);
      }
      if (Math.random() < 0.6) box(kind === 'fica' ? 1.0 : 1.4, 0.35, 1.1, -0.3, roofY, 0, this.injectFog(new THREE.MeshStandardMaterial({ color: pick(['#8a7a62', '#4a3a2a', '#6a6a72', '#7a2e22', '#3e5a7a']), roughness: 1 }))); // a mattress, suitcases, a rolled carpet
    }
    grp.userData.wheels = wheels; this.scene.add(grp); return grp;
  },
});
