'use strict';
// ---------- first-person weapon and arms for Point Man ----------
// The rifle is built to scale with its real sights: the rear notch and front post sit on the line of sight,
// so aiming down the sights lines them up on the centre of the screen, where the round goes.
// Each arm is a two-bone chain (shoulder, elbow, wrist) solved every frame so the hands stay on the rifle,
// and follow the magazine through a reload. Drawn in its own pass so it never sinks into a wall.
const VM = {
  metal: () => new THREE.MeshStandardMaterial({ color: '#34353a', roughness: 0.36, metalness: 0.7 }),
  dark: () => new THREE.MeshStandardMaterial({ color: '#1b1b1c', roughness: 0.6, metalness: 0.4 }),
  wood: () => new THREE.MeshStandardMaterial({ color: '#5a2f18', roughness: 0.5, metalness: 0.05 }),
};

Object.assign(Renderer.prototype, {
  vmBuild() {
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
    const hemi = new THREE.HemisphereLight('#cfdbe8', '#5e4a2c', 0.6), sun = new THREE.DirectionalLight('#ffffff', 1.2);
    sc.add(hemi, sun, sun.target, cam);
    const vm = this.vm = { sc, cam, hemi, sun, root: new THREE.Group(), guns: {}, t: 0, ads: 0, sprint: 0, kick: 0, kickR: 0, lagA: 0, lagP: 0, lookA: null, lookP: null, lastFire: -9, flashT: 0, rel: 0 };
    cam.add(vm.root);
    // arms: upper arm and forearm meshes hang off bones whose ends the IK places; hands carry fingers that curl round the grip
    const sleeve = new THREE.MeshStandardMaterial({ color: '#566043', roughness: 0.92 }), skin = new THREE.MeshStandardMaterial({ color: '#c08a68', roughness: 0.7 });
    vm.sleeve = sleeve; vm.skin = skin;
    const limb = (r0, r1, M) => { const g = new THREE.CylinderGeometry(r1, r0, 1, 12, 1); g.translate(0, 0.5, 0); const m = new THREE.Mesh(g, M); vm.root.add(m); return m; };
    const hand = (left) => {
      const h = new THREE.Group(), pg = new THREE.SphereGeometry(1, 14, 10); pg.scale(0.04, 0.017, 0.048); const pal = new THREE.Mesh(pg, skin); pal.position.set(0, 0, -0.04); h.add(pal);
      const kg = new THREE.CapsuleGeometry(0.011, 0.06, 3, 8); kg.rotateZ(Math.PI / 2); const kn = new THREE.Mesh(kg, skin); kn.position.set(0, 0.004, -0.076); h.add(kn); // the knuckles
      const fingers = [];
      for (let k = 0; k < 4; k++) { // three phalanges each: knuckle, middle, tip
        const base = new THREE.Group(); base.position.set((k - 1.5) * 0.019 * (left ? -1 : 1), 0, -0.078); h.add(base); let par = base; const segs = [];
        for (const L of [0.042, 0.028, 0.022]) { const j = new THREE.Group(); const cg = new THREE.CapsuleGeometry(0.0085, Math.max(0.001, L - 0.017), 3, 8); cg.rotateX(Math.PI / 2); const m = new THREE.Mesh(cg, skin); m.position.z = -L / 2; j.add(m); par.add(j); segs.push(j); const nx = new THREE.Group(); nx.position.z = -L; j.add(nx); par = nx; }
        fingers.push(segs);
      }
      const th = new THREE.Group(); th.position.set(0.04 * (left ? -1 : 1), -0.005, -0.02); h.add(th);
      const tg = new THREE.CapsuleGeometry(0.01, 0.028, 3, 8); tg.rotateX(Math.PI / 2); const t1 = new THREE.Mesh(tg, skin); t1.position.z = -0.022; th.add(t1);
      const wr = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.05, 12), skin); wr.rotation.x = Math.PI / 2; wr.position.z = 0.0; h.add(wr); const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.04, 0.06, 12), sleeve); cuff.rotation.x = Math.PI / 2; cuff.position.z = 0.05; h.add(cuff);
      vm.root.add(h); return { g: h, fingers, th };
    };
    vm.arms = [0, 1].map(i => ({ up: limb(0.052, 0.046, sleeve), fo: limb(0.046, 0.038, sleeve), hand: hand(i === 1), left: i === 1 }));
    // muzzle flash: a hot four-point star
    const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.6, 1.4), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const fl = new THREE.Group(); for (let k = 0; k < 3; k++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.05), fm); p.rotation.z = k * Math.PI / 3; fl.add(p); }
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.035, 10), fm); fl.add(core); fl.visible = false; vm.flash = fl; vm.root.add(fl);
    return vm;
  },
  // the weapons, origin on the line of sight at the rear sight; the bore runs along -z
  vmGun(wk) {
    const vm = this.vm; if (vm.guns[wk]) return vm.guns[wk];
    const g = new THREE.Group(), M = VM.metal(), D = VM.dark(), Wd = VM.wood();
    const box = (w, h, d, x, y, z, m, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
    const cyl = (r, z0, z1, y, m, x = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.abs(z1 - z0), 12), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, (z0 + z1) / 2); g.add(o); return o; };
    const P = { grip: [0.0, -0.105, 0.2], fore: [0, -0.07, -0.2], muzzle: -0.62, mag: [0, -0.1, 0.06], rear: 0, front: -0.6 };
    const pistol = wk === 'm57', mg = wk === 'm84' || wk === 'm53', bolt = wk === 'm48' || wk === 'm59', scoped = wk === 'm76' || wk === 'm48';
    let mag = null;
    if (pistol) {
      box(0.026, 0.03, 0.18, 0, -0.018, -0.03, M); box(0.024, 0.11, 0.035, 0, -0.08, 0.04, D, 0.25); box(0.004, 0.008, 0.004, 0, -0.002, -0.11, M);
      box(0.006, 0.008, 0.005, -0.005, -0.001, 0.05, M); box(0.006, 0.008, 0.005, 0.005, -0.001, 0.05, M);
      P.grip = [0, -0.07, 0.045]; P.fore = [0, -0.075, 0.03]; P.muzzle = -0.125; P.front = -0.11; P.rear = 0.05;
      mag = new THREE.Group(); const mm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.03), D); mm.position.y = -0.05; mag.add(mm); mag.position.set(0, -0.04, 0.045); mag.rotation.x = 0.25; g.add(mag); P.mag = [0, -0.1, 0.05];
    } else {
      // proportions of the Kalashnikov family: 38 cm from rear notch to front post, the eye a hand's breadth behind the receiver
      const long = mg ? 1.3 : bolt ? 1.25 : wk === 'm72' || wk === 'm76' ? 1.15 : 1, by = -0.052;
      P.front = -0.38 * long; P.muzzle = P.front - 0.09; P.fore = [0, -0.088, -0.17 * long];
      cyl(0.0085, -0.2, P.muzzle, by, M); cyl(0.012, P.muzzle + 0.025, P.muzzle - 0.005, by, D); // barrel and muzzle nut
      // front sight: block, protective ears and the post whose tip is the aiming point
      box(0.02, 0.038, 0.026, 0, by + 0.02, P.front, D); box(0.0028, 0.024, 0.0028, 0, -0.012, P.front, M);
      box(0.003, 0.03, 0.012, -0.0095, -0.016, P.front, D); box(0.003, 0.03, 0.012, 0.0095, -0.016, P.front, D);
      // rear sight: a tangent leaf standing above the receiver, the front post shows in its notch
      box(0.03, 0.01, 0.06, 0, -0.024, 0.0, D); box(0.024, 0.016, 0.05, 0, -0.012, -0.005, D, 0.06);
      box(0.0105, 0.009, 0.004, -0.0072, -0.0045, 0.018, M); box(0.0105, 0.009, 0.004, 0.0072, -0.0045, 0.018, M); for (let k = 0; k < 5; k++) box(0.018, 0.0012, 0.0012, 0, -0.0045 - 0.0015, -0.012 - k * 0.008, new THREE.MeshBasicMaterial({ color: '#8a8a80' }));
      if (bolt) { // one-piece wooden stock to near the muzzle, bolt handle
        box(0.044, 0.055, 0.5 * long, 0, by - 0.01, -0.06, Wd); box(0.042, 0.085, 0.3, 0, -0.085, 0.42, Wd, -0.1); box(0.028, 0.028, 0.22, 0, -0.04, 0.12, M);
        const bh = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.06, 8), M); bh.rotation.z = Math.PI / 2; bh.position.set(0.035, -0.045, 0.17); g.add(bh); box(0.016, 0.016, 0.016, 0.065, -0.045, 0.17, M);
        P.grip = [0, -0.11, 0.24]; mag = new THREE.Group(); const mm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.03, 0.06), M); mm.position.y = -0.015; mag.add(mm); mag.position.set(0, -0.085, 0.08); g.add(mag); P.mag = [0, -0.11, 0.08];
      } else {
        cyl(0.0075, -0.06, -0.3 * long, -0.034, M); box(0.036, 0.02, 0.18, 0, -0.033, -0.16, Wd); box(0.048, 0.042, 0.22 * long, 0, -0.07, -0.16 * long, Wd); // gas tube, handguards
        box(0.042, 0.062, 0.26, 0, -0.064, 0.1, M); box(0.038, 0.012, 0.21, 0, -0.033, 0.115, M); for (const z of [0.07, 0.12, 0.17]) box(0.039, 0.004, 0.006, 0, -0.026, z, D); box(0.02, 0.012, 0.02, 0, -0.03, 0.215, D); // receiver, ribbed dust cover, its catch
        const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.03, 8), M); ch.rotation.z = Math.PI / 2; ch.position.set(0.031, -0.05, 0.03); g.add(ch);
        box(0.003, 0.028, 0.05, 0, -0.105, 0.17, M); // trigger guard
        box(0.03, 0.095, 0.04, 0, -0.13, 0.215, Wd, 0.38); // pistol grip
        box(0.04, 0.066, 0.28, 0, -0.08, 0.41, Wd, -0.09); box(0.042, 0.076, 0.02, 0, -0.092, 0.555, D, -0.09); // stock and butt plate
        P.grip = [0, -0.12, 0.205];
        mag = new THREE.Group();
        if (mg) { const bx = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.11), new THREE.MeshStandardMaterial({ color: '#3f4632', roughness: 0.8 })); bx.position.set(0.0, -0.08, 0); mag.add(bx); mag.position.set(-0.05, -0.09, 0.06); }
        else for (let k = 0; k < 4; k++) { const seg = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.05, 0.07), wk === 'm72' ? D : new THREE.MeshStandardMaterial({ color: '#5e3019', roughness: 0.5 })); seg.position.set(0, -0.03 - k * 0.044, -0.008 - k * k * 0.009); seg.rotation.x = -0.12 - k * 0.14; mag.add(seg); }
        if (!mg) mag.position.set(0, -0.09, 0.055); g.add(mag); P.mag = [0, -0.13, 0.05];
        if (mg) { box(0.05, 0.03, 0.2, 0, -0.012, 0.12, D); const bp = new THREE.Group(); for (const sd of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.26, 6), M); l.position.set(sd * 0.018, -0.09, 0); l.rotation.x = 1.2; bp.add(l); } bp.position.z = P.muzzle + 0.12; g.add(bp); }
      }
      if (scoped) { // PSO-type sight on a side rail: its own line of sight sits above the irons
        const sc = new THREE.Group(), tube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 14), D); tube.rotation.x = Math.PI / 2; sc.add(tube);
        for (const z of [-0.12, 0.12]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.05, 14), D); b.rotation.x = Math.PI / 2; b.position.z = z; sc.add(b); }
        sc.position.set(0, 0.042, 0.1); g.add(sc); P.scopeY = 0.042;
      }
    }
    g.visible = false; this.vm.root.add(g);
    return (vm.guns[wk] = { g, P, mag, mag0: mag && mag.position.clone(), magR0: mag ? mag.rotation.x : 0, pistol, mg, scoped });
  },
  // two-bone chain: shoulder S, wrist target T, bend toward pole; places the meshes and returns the wrist
  vmArm(arm, S, T, pole, a, b) {
    const V = THREE.Vector3, d0 = new V().subVectors(T, S), d = Math.min(d0.length(), a + b - 1e-4), n = d0.normalize();
    const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
    const m = new V().subVectors(pole, S); m.addScaledVector(n, -m.dot(n)); if (m.lengthSq() < 1e-8) m.set(0, -1, 0); m.normalize();
    const E = new V().copy(S).addScaledVector(n, a * ca).addScaledVector(m, a * sa), W = new V().copy(S).addScaledVector(n, d);
    const put = (mesh, p0, p1) => { const dir = new V().subVectors(p1, p0), L = dir.length(); mesh.position.copy(p0); mesh.quaternion.setFromUnitVectors(new V(0, 1, 0), dir.normalize()); mesh.scale.set(1, L, 1); };
    put(arm.up, S, E); put(arm.fo, E, W);
    return { E, W };
  },
  // pose the hand at the wrist, palm toward the grip, fingers curled by `curl` (0 open, 1 fist)
  vmHand(arm, W, aim, up, curl, trig) {
    const h = arm.hand, z = new THREE.Vector3().subVectors(W, aim).normalize(), x = new THREE.Vector3().crossVectors(up, z).normalize(), y = new THREE.Vector3().crossVectors(z, x);
    h.g.position.copy(W); h.g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    h.fingers.forEach((f, k) => { const c = (k === 0 && trig !== undefined) ? trig : curl; f[0].rotation.x = -c * 1.25; f[1].rotation.x = -c * 1.45; f[2].rotation.x = -c * 1.1; });
    h.th.rotation.set(-curl * 0.6, (arm.left ? 1 : -1) * curl * 0.9, 0);
  },
  // called each frame while the camera is behind his eyes: returns the pass to draw on top, or null
  vmFrame(dt, ui) {
    const pm = ui && ui.pm, s = pm && pm.s, f = this.fpv;
    const sco = document.getElementById('pmscope');
    if (!pm || !s || !s.alive || !f || f.self !== false || pm.launcher) { if (sco && sco.style.opacity !== '0') { sco.style.opacity = 0; sco.classList.remove('on'); const x = document.getElementById('pmx'); if (x) x.style.opacity = 1; } return null; }
    const vm = this.vm || this.vmBuild(), cam = vm.cam, main = this.camera, V = THREE.Vector3;
    cam.aspect = main.aspect;
    cam.position.copy(main.position); cam.quaternion.copy(main.quaternion); cam.updateMatrixWorld();
    // light it as the world is lit: dimmer indoors
    const inside = f.bid >= 0, hm = this.hemi, sun = this.sun;
    if (vm.sc.environment !== this.scene.environment) vm.sc.environment = this.scene.environment;
    const envK = inside ? 0.45 : 1; if (vm.envK !== envK) { vm.envK = envK; vm.sc.traverse(o => { if (o.material && o.material.isMeshStandardMaterial) o.material.envMapIntensity = envK; }); }
    vm.hemi.color.copy(hm.color); vm.hemi.groundColor.copy(hm.groundColor); vm.hemi.intensity = hm.intensity * (inside ? 0.7 : 1);
    vm.sun.color.copy(sun.color); vm.sun.intensity = sun.intensity * (inside ? 0.18 : 0.9);
    vm.sun.position.copy(cam.position).addScaledVector(this.sunDir, 10); vm.sun.target.position.copy(cam.position); vm.sun.target.updateMatrixWorld();
    if (s.col && vm.colKey !== s.col) { vm.colKey = s.col; vm.sleeve.color.set(s.col).multiplyScalar(0.9); }
    if (vm.skinKey !== s.id) { vm.skinKey = s.id; const L = s.p && s.p.look; if (L) vm.skin.color.setRGB(L.skin[0] * 0.95, L.skin[1] * 0.82, L.skin[2] * 0.72); else vm.skin.color.set('#c08a68'); }
    const gun = this.vmGun(s.w.type === 'mortar' ? 'm57' : s.wk); for (const k in vm.guns) vm.guns[k].g.visible = vm.guns[k] === gun;
    // state, eased
    vm.t += dt; const e = (cur, tgt, r) => cur + (tgt - cur) * Math.min(1, dt * r);
    const sprinting = s.run && !pm.ads && !pm.firing, reloading = s.reloadT > 0;
    vm.ads = e(vm.ads, pm.ads && !sprinting && !reloading ? 1 : 0, 11); vm.sprint = e(vm.sprint, sprinting ? 1 : 0, 7);
    if (vm.lookA === null) { vm.lookA = pm.lookA; vm.lookP = pm.lookP; }
    const dA = angDiff(vm.lookA, pm.lookA), dP = pm.lookP - vm.lookP; vm.lookA = pm.lookA; vm.lookP = pm.lookP;
    vm.lagA = e(vm.lagA - dA * 0.55, 0, 9); vm.lagP = e(vm.lagP - dP * 0.55, 0, 9); vm.lagA = clamp(vm.lagA, -0.12, 0.12); vm.lagP = clamp(vm.lagP, -0.1, 0.1);
    if (pm.lastFire !== vm.lastFire) { vm.lastFire = pm.lastFire; const k = pm.pw.heavy ? 1.4 : pm.pw.pistol ? 1.2 : 1; vm.kick += k; vm.kickR = (Math.random() - 0.5) * k; vm.flashT = 0.05; }
    vm.kick *= Math.exp(-dt * 13); vm.kickR *= Math.exp(-dt * 10);
    const ads = smooth(0, 1, vm.ads), spr = smooth(0, 1, vm.sprint);
    cam.fov = main.fov * lerp(0.84, 1, ads); cam.updateProjectionMatrix();
    const _u = 0, mv = s.moving ? 1 : 0, ph = pm.swayT * (s.run ? 13 : 8.5);
    // where the gun sits: hip (low right), aimed (sights on the eye line), sprinting (lowered across the chest)
    const scopeY = gun.P.scopeY || 0, eyeY = pm.ads && gun.scoped ? -scopeY : 0, back = gun.pistol ? -0.42 : -0.38;
    // a phone held upright: carry the rifle lower and further off so it doesn't wall off the bottom of the screen
    const por = main.aspect < 1;
    const hip = por ? { x: gun.pistol ? 0.09 : 0.1, y: gun.pistol ? -0.17 : -0.16, z: back - 0.3, yaw: 0.04, pit: 0.05, rol: -0.05 } : { x: gun.pistol ? 0.11 : 0.12, y: gun.pistol ? -0.12 : -0.1, z: back - 0.1, yaw: 0.05, pit: 0.03, rol: -0.07 };
    const aim = { x: 0, y: eyeY, z: back, yaw: 0, pit: 0, rol: 0 };
    const run = { x: 0.1, y: -0.24, z: back + 0.02, yaw: 0.75, pit: -0.42, rol: -0.35 };
    const L = (k) => lerp(lerp(hip[k], aim[k], ads), run[k], spr);
    let px = L('x'), py = L('y'), pz = L('z'), yaw = L('yaw'), pit = L('pit'), rol = L('rol');
    // breathing and walking: a figure of eight at the hip, a little rise and fall on the sights
    const amp = (1 - ads * 0.8) * mv;
    px += Math.sin(ph * 0.5) * 0.012 * amp; py += -Math.abs(Math.cos(ph * 0.5)) * 0.011 * amp + Math.sin(vm.t * 1.6) * 0.0018 * (1 - mv);
    pit += Math.sin(vm.t * 1.6) * 0.004 + Math.sin(ph) * 0.01 * amp;
    // the gun points where the round will go: fear and fatigue sway it off the centre
    yaw += -(pm.sway || 0) + vm.lagA; pit += vm.lagP * 0.8 + (pm.recoil || 0) * 0.35;
    // recoil: back into the shoulder, muzzle up and to one side
    pz += vm.kick * 0.03; pit += vm.kick * 0.045; yaw += vm.kickR * 0.02; rol += vm.kickR * 0.03; py += vm.kick * 0.004;
    // reload: tilt the rifle, the mag comes out, a fresh one goes in, charge it
    let rp = reloading ? 1 - s.reloadT / Math.max(0.1, pm.pw.rl * (s.fear > 60 ? 1.35 : 1)) : -1, magOut = 0, lhOff = null;
    if (rp >= 0) { const tilt = smooth(0, 0.12, rp) * (1 - smooth(0.82, 1, rp)); rol += tilt * 0.55; pit += tilt * 0.18; px -= tilt * 0.05; py -= tilt * 0.03; yaw += tilt * 0.15;
      magOut = rp < 0.18 ? 0 : rp < 0.3 ? smooth(0.18, 0.3, rp) : rp < 0.6 ? 2 : rp < 0.75 ? 1 - smooth(0.6, 0.75, rp) : 0; }
    const root = gun.g; root.position.set(px, py, pz); root.rotation.set(pit, yaw, rol, 'YXZ'); root.updateMatrix();
    if (gun.mag) { gun.mag.position.copy(gun.mag0); gun.mag.rotation.x = gun.magR0; if (magOut > 0 && magOut <= 1) { gun.mag.position.y -= magOut * 0.12; gun.mag.position.z += magOut * 0.04; gun.mag.rotation.x += magOut * 0.3; } gun.mag.visible = magOut !== 2; }
    // hands: right on the grip, left under the handguard (or on the magazine, or away at the pouch)
    root.updateMatrixWorld(true);
    const toCam = (p) => new V(p[0], p[1], p[2]).applyMatrix4(root.matrix);
    let gripR = toCam(gun.P.grip), gripL = toCam(gun.P.fore);
    if (magOut > 0) { const mp = toCam([gun.P.mag[0], gun.P.mag[1] - (magOut <= 1 ? magOut * 0.12 : 0), gun.P.mag[2]]); gripL = magOut === 2 ? new V(-0.18, -0.42, -0.2) : mp; }
    if (gun.pistol) gripL = toCam([gun.P.grip[0] - 0.02, gun.P.grip[1] - 0.005, gun.P.grip[2] + 0.005]);
    const shR = new V(0.16 - ads * 0.04, -0.26, 0.1), shL = new V(-0.17 + ads * 0.02, -0.25, 0.08), up = new V(0, 1, 0);
    const wR = gripR.clone().add(new V(0.025, -0.02, 0.05)), wL = gripL.clone().add(new V(-0.03, -0.035, 0.04));
    const aR = this.vmArm(vm.arms[0], shR, wR, new V(0.6, -0.8, 0.3), 0.3, 0.28), aL = this.vmArm(vm.arms[1], shL, wL, new V(-0.7, -0.9, 0.1), 0.3, 0.28);
    const fwd = new V(0, 0, -1).applyQuaternion(root.quaternion);
    this.vmHand(vm.arms[0], aR.W, gripR.clone().addScaledVector(fwd, -0.03), up, 0.85, pm.firing ? 0.75 : 0.35);
    this.vmHand(vm.arms[1], aL.W, gripL, new V(0, 1, 0).applyQuaternion(root.quaternion), magOut === 2 ? 0.6 : 0.7);
    // muzzle flash
    vm.flashT -= dt; vm.flash.visible = vm.flashT > 0 && !(gun.scoped && pm.ads && ads > 0.9);
    if (vm.flash.visible) { vm.flash.position.copy(toCam([0, -0.034, gun.P.muzzle - 0.05])); vm.flash.quaternion.copy(root.quaternion); vm.flash.rotateZ(Math.random() * 3); vm.flash.scale.setScalar(0.8 + Math.random() * 0.6); }
    // through a telescopic sight the view is the reticle, not the rifle
    const scopedNow = gun.scoped && pm.ads && ads > 0.92;
    vm.root.visible = !scopedNow; if (sco) { sco.style.opacity = scopedNow ? 1 : 0; sco.classList.toggle('on', !!scopedNow); }
    const x = document.getElementById('pmx'); if (x) x.style.opacity = (ads > 0.6 && !gun.scoped) || scopedNow ? 0 : 1;
    return { scene: vm.sc, camera: cam };
  },
});
