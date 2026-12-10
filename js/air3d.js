'use strict';
// ---------- renderer extension: aircraft, parachutes, missiles ----------
// Models are built forward along +x, centred on the rotor mast or the wing, at real size.

Object.assign(Renderer.prototype, {
  airMats() {
    if (this._airM) return this._airM;
    const M = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    this._airM = {
      fna: M('#5d6644'), fnaBelly: M('#8f9a86'), kto: M('#6f6a4a'), ktoBelly: M('#b9b39a'), glass: M('#1d2a33', 0.15, 0.6), dark: M('#2b2c28', 0.6, 0.4),
      blade: M('#26272a', 0.5, 0.3), red: M('#9b2a22'), white: M('#d9d6cc'), disc: new THREE.MeshBasicMaterial({ color: '#202020', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
      canopy: [M('#c9c1a6', 0.9, 0), M('#7c8a5a', 0.9, 0), M('#d8d2bc', 0.9, 0)], cord: M('#3a3a34', 0.9, 0), flame: new THREE.MeshBasicMaterial({ color: '#ffd28a' }), smokeW: M('#e8e4da', 1, 0),
    };
    return this._airM;
  },
  makeAircraft(c) {
    const A = this.airMats(), fna = c.def.model !== 'an2' && this.g.factionOf(c.team) === 'FNA', body = fna ? A.fna : A.kto, belly = fna ? A.fnaBelly : A.ktoBelly;
    const root = new THREE.Group(), roll = new THREE.Group(); root.add(roll);
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, par = roll) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; par.add(m); return m; };
    const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), C = (r1, r2, l, s = 12) => new THREE.CylinderGeometry(r1, r2, l, s);
    const ud = { rotors: [], props: [], model: c.def.model };
    const rotor = (n, R, y, x = 0, chord = 0.5) => {
      const g = new THREE.Group(); g.position.set(x, y, 0); roll.add(g);
      for (let i = 0; i < n; i++) { const b = add(B(R, 0.06, chord), A.blade, R / 2, 0, 0, 0, 0, 0, g); b.parent.remove(b); const arm = new THREE.Group(); arm.rotation.y = i / n * TAU; arm.add(b); g.add(arm); }
      const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 32), A.disc); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.02; g.add(disc);
      add(C(0.25, 0.25, 0.5), A.dark, 0, -0.2, 0, 0, 0, 0, g); ud.rotors.push(g); return g;
    };
    if (c.def.model === 'mi8') {
      add(new THREE.CapsuleGeometry(1.25, 7.5, 6, 14), body, 0.6, 0, 0, 0, 0, Math.PI / 2);
      add(B(6.5, 0.6, 2.2), belly, 0.4, -1.05, 0);
      add(new THREE.SphereGeometry(1.25, 14, 10, 0, TAU, 0, Math.PI / 2), A.glass, 4.9, 0.05, 0, 0, 0, -Math.PI / 2).scale.set(1, 1.15, 1);
      add(B(3.6, 0.9, 1.7), body, 0.3, 1.35, 0); add(C(0.35, 0.35, 1.6), A.dark, 2.2, 1.3, 0.55, 0, 0, Math.PI / 2); add(C(0.35, 0.35, 1.6), A.dark, 2.2, 1.3, -0.55, 0, 0, Math.PI / 2);
      add(C(0.35, 0.65, 8, 10), body, -7.2, 0.45, 0, 0, 0, Math.PI / 2); add(B(1.6, 2.4, 0.18), body, -11, 1.3, 0, 0, 0, 0.35);
      for (const z of [-1.0, 1.0]) add(B(0.18, 0.18, 0.18), A.dark, 0.6, 0, z * 1.3);
      for (const z of [-1, 1]) for (const x of [-1.4, 2.6]) add(C(0.25, 0.25, 0.25, 8), A.dark, x, -1.65, z * 1.3, Math.PI / 2);
      add(B(0.9, 0.4, 0.06), A.red, -1.5, 0.3, 1.27); add(B(0.9, 0.4, 0.06), A.red, -1.5, 0.3, -1.27);
      rotor(5, 10.6, 2.1, 0.4, 0.55);
      const tr = new THREE.Group(); tr.position.set(-11.2, 2.0, 0.3); roll.add(tr); for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(B(0.3, 1.9, 0.04), A.blade); b.position.y = 0.95; const a = new THREE.Group(); a.rotation.z = i / 3 * TAU; a.add(b); tr.add(a); } ud.tail = tr;
      ud.len = 18;
    } else if (c.def.model === 'gazelle') {
      add(new THREE.SphereGeometry(1.15, 16, 12), body, 0.6, 0, 0).scale.set(1.7, 1, 0.95);
      add(new THREE.SphereGeometry(1.0, 14, 10, 0, TAU, 0, Math.PI / 2), A.glass, 1.7, 0.1, 0, 0, 0, -Math.PI / 2).scale.set(0.9, 1.0, 0.9);
      add(C(0.22, 0.42, 5.2, 10), body, -3.6, 0.35, 0, 0, 0, Math.PI / 2);
      add(C(0.7, 0.7, 0.4, 16), body, -6.2, 0.75, 0, Math.PI / 2); add(B(0.9, 1.3, 0.12), body, -6.3, 1.5, 0, 0, 0, 0.3);
      add(B(1.3, 0.35, 0.9), body, 0, 1.0, 0); for (const z of [-1, 1]) { add(B(2.2, 0.08, 0.08), A.dark, 0.4, -1.15, z * 0.75); add(B(0.08, 0.6, 0.08), A.dark, 0.9, -0.85, z * 0.7); }
      for (const z of [-1, 1]) { add(B(0.1, 0.1, 1.3), A.dark, 0.5, -0.2, z * 1.4); add(C(0.08, 0.08, 1.0, 6), A.white, 0.8, -0.2, z * 1.9, 0, 0, Math.PI / 2); add(C(0.18, 0.18, 1.2, 8), A.dark, 0.6, -0.4, z * 1.65, 0, 0, Math.PI / 2); }
      rotor(3, 5.25, 1.4, 0, 0.35); ud.len = 12;
    } else if (c.def.model === 'jet') {
      add(C(0.55, 0.75, 10.5, 12), body, 0, 0, 0, 0, 0, Math.PI / 2); add(new THREE.ConeGeometry(0.55, 2.2, 12), body, 6.3, 0, 0, 0, 0, -Math.PI / 2);
      add(new THREE.SphereGeometry(0.55, 12, 8, 0, TAU, 0, Math.PI / 2), A.glass, 2.8, 0.45, 0).scale.set(2.6, 1, 1);
      const wing = new THREE.Shape(); wing.moveTo(1.6, 0); wing.lineTo(-1.6, 0); wing.lineTo(-2.4, 4.9); wing.lineTo(-1.2, 4.9); wing.closePath();
      const wg = new THREE.ExtrudeGeometry(wing, { depth: 0.18, bevelEnabled: false });
      for (const sgn of [1, -1]) { const w = add(wg, body, 0.2, -0.25, 0, -Math.PI / 2 * sgn, 0, 0); if (sgn < 0) w.scale.z = -1; }
      const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(-2.4, 0); fin.lineTo(-3.2, 2.4); fin.lineTo(-2.2, 2.4); fin.closePath(); add(new THREE.ExtrudeGeometry(fin, { depth: 0.12, bevelEnabled: false }), body, -2.4, 0.4, -0.06);
      for (const sgn of [1, -1]) add(B(1.4, 0.08, 2.2), body, -4.6, 0.1, sgn * 1.2);
      for (const z of [-1, 1]) add(C(0.2, 0.2, 2, 8), A.dark, 0.2, -0.55, z * 2.2, 0, 0, Math.PI / 2);
      add(new THREE.CircleGeometry(0.42, 12), A.flame, -5.27, 0, 0, 0, -Math.PI / 2, 0); ud.len = 12;
    } else { // An-2: big fabric biplane with a radial engine
      add(B(9.5, 1.9, 1.6), body, -0.8, 0, 0); add(B(2.6, 1.6, 1.5), body, 4.9, 0.05, 0); add(C(0.85, 0.85, 1.0, 14), A.dark, 6.5, 0.1, 0, 0, 0, Math.PI / 2);
      add(B(1.2, 0.6, 1.3), A.glass, 3.6, 0.95, 0); add(B(3.8, 1.2, 1.0), body, -6.6, 0.3, 0); add(B(1.6, 2.6, 0.12), body, -8.2, 1.6, 0, 0, 0, 0.2); add(B(1.6, 0.1, 5.6), body, -8.0, 0.6, 0);
      add(B(2.4, 0.18, 18.2), belly, 1.4, 1.55, 0); add(B(2.0, 0.16, 14.2), belly, 1.6, -0.95, 0);
      for (const z of [-5.5, -2.4, 2.4, 5.5]) add(B(0.08, 2.5, 0.08), A.dark, 1.5, 0.3, z);
      for (const z of [-1, 1]) { add(C(0.42, 0.42, 0.3, 12), A.dark, 2.7, -1.8, z * 1.5, Math.PI / 2); add(B(0.1, 1.2, 0.1), A.dark, 2.8, -1.25, z * 1.3, z * 0.3); }
      const pr = new THREE.Group(); pr.position.set(7.05, 0.1, 0); roll.add(pr); add(B(0.08, 3.6, 0.3), A.blade, 0, 0, 0, 0, 0, 0, pr); add(B(0.08, 3.6, 0.3), A.blade, 0, 0, 0, Math.PI / 2, 0, 0, pr);
      const pd = new THREE.Mesh(new THREE.CircleGeometry(1.8, 24), A.disc); pd.rotation.y = Math.PI / 2; pr.add(pd); ud.props.push(pr);
      add(B(1.2, 0.5, 0.05), A.red, -2, 0.2, 0.81); ud.len = 13;
    }
    root.traverse(o => { if (o.isMesh && o.material === A.disc) o.castShadow = false; });
    root.userData = ud; ud.roll = roll; this.scene.add(root); return root;
  },
  updateAir(dt) {
    const g = this.g, air = g.air; if (!air) return;
    if (!this.airMeshes) { this.airMeshes = new Map(); this.airFx = []; }
    const live = new Set();
    for (const c of air.craft) {
      let m = this.airMeshes.get(c.uid); if (!m) { m = this.makeAircraft(c); this.airMeshes.set(c.uid, m); }
      live.add(c.uid); const u = m.userData, gh = this.hAt(clamp(c.x, 0, this.m.W), clamp(c.y, 0, this.m.H));
      m.position.set(c.x, gh + c.z, c.y); m.rotation.y = -c.hd; u.roll.rotation.x = c.bank;
      const kind = c.def.kind; u.roll.rotation.z = kind === 'lift' || kind === 'gunship' ? -clamp((c.speed - 10) / 60, -0.05, 0.18) : 0;
      for (const r of u.rotors) r.rotation.y = c.rot; if (u.tail) u.tail.rotation.z = c.rot * 2.3; for (const p of u.props) p.rotation.x = c.rot * 1.2;
      if (dt > 0) {
        // downwash dust when low, smoke when hit, flames when going down
        if ((kind === 'lift' || kind === 'gunship') && c.z < 18 && Math.random() < dt * 14) { const a = Math.random() * TAU, r = rand(4, 11); this.fxs.spawn({ sys: 'smoke', x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, z: gh + 0.4, vx: Math.cos(a) * 5, vy: Math.sin(a) * 5, vz: 0.6, drag: 1.2, life: rand(1.2, 2.2), s0: rand(2, 4) * 0.4, s1: rand(2, 4) * 1.5, a0: 0.5, col: [0.56, 0.5, 0.4] }); }
        if ((c.smoking || !c.alive) && Math.random() < dt * (c.alive ? 10 : 30)) this.fxs.spawn({ sys: c.alive ? 'smoke' : 'fire', x: c.x - Math.cos(c.hd) * 2, y: c.y - Math.sin(c.hd) * 2, z: gh + c.z + 1, vx: 0, vy: 0, vz: 1, life: rand(1.5, 3), s0: rand(1.5, 3) * 0.4, s1: rand(1.5, 3) * 1.5, a0: 0.5, col: [0.15, 0.14, 0.13] });
      }
    }
    for (const [id, m] of this.airMeshes) if (!live.has(id)) { this.scene.remove(m); m.traverse(o => o.geometry && o.geometry.dispose()); this.airMeshes.delete(id); }
    // missiles, rockets and bombs: a small body with a smoke trail
    if (!this.missileMesh) { const A = this.airMats(); this.missileMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 6).rotateZ(Math.PI / 2), A.white, 64); this.missileMesh.count = 0; this.missileMesh.frustumCulled = false; this.scene.add(this.missileMesh); }
    const mm = this.missileMesh, M4 = this._m4 || (this._m4 = new THREE.Matrix4()), Q = this._q || (this._q = new THREE.Quaternion()), E = this._e || (this._e = new THREE.Euler()), P = this._p || (this._p = new THREE.Vector3()), S = this._s || (this._s = new THREE.Vector3(1, 1, 1));
    let n = 0;
    for (const ms of air.missiles) {
      if (ms.t < 0 || n >= 64) continue; let x, y, z, hd;
      if (ms.kind === 'sam') { x = ms.x; y = ms.y; z = this.hAt(x, y) + ms.z; hd = ms.target ? Math.atan2(ms.target.y - y, ms.target.x - x) : 0; }
      else { const k = clamp(ms.t / ms.T, 0, 1); x = lerp(ms.x, ms.x1, k); y = lerp(ms.y, ms.y1, k); const g0 = this.hAt(clamp(ms.x, 0, this.m.W), clamp(ms.y, 0, this.m.H)), g1 = this.hAt(ms.x1, ms.y1); z = lerp(g0 + ms.z, g1, ms.kind === 'bomb' ? k * k : k); hd = Math.atan2(ms.y1 - ms.y, ms.x1 - ms.x); }
      E.set(0, -hd, ms.kind === 'bomb' ? -0.6 : 0); Q.setFromEuler(E); P.set(x, z, y); S.setScalar(ms.kind === 'bomb' ? 1.5 : 1); mm.setMatrixAt(n++, M4.compose(P, Q, S));
      if (dt > 0 && ms.kind !== 'bomb' && Math.random() < dt * 40) this.fxs.spawn({ sys: 'smoke', x, y, z, vx: 0, vy: 0, vz: 0.3, drag: 0.6, life: rand(1.2, 2.4), s0: rand(0.8, 1.4) * 0.4, s1: rand(0.8, 1.4) * 1.5, a0: 0.5, col: [0.85, 0.84, 0.8] });
    }
    mm.count = n; mm.instanceMatrix.needsUpdate = true; mm.visible = n > 0;
    // parachutes
    if (!this.chuteMesh) {
      const A = this.airMats(), geo = new THREE.SphereGeometry(3.2, 12, 6, 0, TAU, 0, Math.PI / 2.4); geo.scale(1, 0.55, 1);
      this.chuteMesh = new THREE.InstancedMesh(geo, A.canopy[1], 48); this.chuteMesh.castShadow = true; this.chuteMesh.count = 0; this.chuteMesh.frustumCulled = false; this.scene.add(this.chuteMesh);
      this.jumperMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 1.7, 0.4), A.fna, 48); this.jumperMesh.count = 0; this.jumperMesh.frustumCulled = false; this.scene.add(this.jumperMesh);
    }
    let cn = 0;
    for (const ch of air.chutes) {
      if (cn >= 48) break; const k = clamp(ch.t / ch.T, 0, 1), x = lerp(ch.x0, ch.x1, k), y = lerp(ch.y0, ch.y1, k), gz = this.hAt(x, y), z = gz + ch.z0 * (1 - k) + 1;
      if (k >= 1) continue; const sw = Math.sin(ch.t * 1.7 + ch.x0) * 0.12;
      E.set(sw, 0, sw * 0.7); Q.setFromEuler(E); S.setScalar(clamp(ch.t * 2, 0.2, 1)); P.set(x, z + 6.5, y); this.chuteMesh.setMatrixAt(cn, M4.compose(P, Q, S));
      S.setScalar(1); P.set(x, z + 1, y); this.jumperMesh.setMatrixAt(cn, M4.compose(P, Q, S)); cn++;
    }
    this.chuteMesh.count = this.jumperMesh.count = cn; this.chuteMesh.instanceMatrix.needsUpdate = this.jumperMesh.instanceMatrix.needsUpdate = true; this.chuteMesh.visible = this.jumperMesh.visible = cn > 0;
    // burnt-out airframes
    for (const w of air.wrecks) if (!w.mesh) { const fake = { def: { model: w.model, kind: 'strike' }, team: 0 }; w.mesh = this.makeAircraft(fake); w.mesh.position.set(w.x, this.hAt(w.x, w.y) + 0.6, w.y); w.mesh.rotation.y = -w.hd; w.mesh.userData.roll.rotation.x = 0.5;
      w.mesh.traverse(o => { if (o.isMesh && o.material && o.material.color) { o.material = this.airMats().dark; } }); w.mesh.scale.set(1, 0.6, 1); for (const r of w.mesh.userData.rotors) r.visible = false; }
  },
  // overlay: a tag over each aircraft, and the run-in line while picking a spot
  drawAirOverlay(ctx, on) {
    const g = this.g, air = g.air, pt = g.playerTeam; if (!air) return;
    for (const c of air.craft) {
      if (!c.alive || c.flown) continue; const gh = this.hAt(clamp(c.x, 0, this.m.W), clamp(c.y, 0, this.m.H)), s = this.w2s(c.x, c.y, c.z + 6); if (!on(s)) continue;
      const mine = c.team === pt, col = mine ? '#9cc8ff' : '#ff9a88';
      const lb = (c.def.name.split(' ')[0]) + (mine && c.def.kind === 'gunship' && c.phase === 'loiter' ? ` · ${Math.max(0, Math.ceil(c.def.loiter - c.t))}s` : '');
      ctx.font = '700 10px "Barlow",sans-serif'; ctx.textAlign = 'center'; const tw = ctx.measureText(lb).width + 12;
      ctx.fillStyle = 'rgba(12,12,10,.78)'; ctx.fillRect(s[0] - tw / 2, s[1] - 22, tw, 15); ctx.fillStyle = col; ctx.fillText(lb, s[0], s[1] - 11);
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(s[0] - tw / 2, s[1] - 7, tw, 3); ctx.fillStyle = c.hp / c.def.hp > 0.4 ? '#8fd16a' : '#e0563f'; ctx.fillRect(s[0] - tw / 2, s[1] - 7, tw * clamp(c.hp / c.def.hp, 0, 1), 3);
    }
  },
});
