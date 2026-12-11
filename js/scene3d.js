'use strict';
// ---------- renderer extension: vehicles, infantry animation driver, props, effects routing, frame ----------
function roundedRect(w, h, r, cx = 0, cy = 0) {
  const s = new THREE.Shape(), x = cx - w / 2, y = cy - h / 2; r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s;
}
function profileGeo(pts, width, bevel = 0.05) {
  const sh = new THREE.Shape(); pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
  g.translate(0, 0, -width / 2 + bevel); return g;
}
// merge positioned geometries (with uv + vertex colour) into one
function mergeParts(list) {
  const pos = [], nor = [], uv = [], col = [], idx = []; let off = 0;
  for (const g of list) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color;
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); if (C) col.push(C.getX(i), C.getY(i), C.getZ(i)); else col.push(1, 1, 1); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < P.count; i++) idx.push(i + off);
    off += P.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
// lower hull mud and upper-surface dust baked into vertex colour
function grime(g, mud, seed) {
  const P = g.attributes.position, c = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i), x = P.getX(i), z = P.getZ(i), n = Math.sin(x * 3.1 + z * 2.3 + seed) * 0.5 + 0.5;
    const k = clamp((y - 0.3) / 1.3 + n * 0.25, 0, 1), dirt = 1 - (1 - k) * mud;
    c[i * 3] = dirt * (1 + (1 - k) * 0.08); c[i * 3 + 1] = dirt; c[i * 3 + 2] = dirt * (1 - (1 - k) * 0.12);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const VEH_SPECS = {
  // up: upper hull side profile, deck height, wheel radius/count, turret x, turret style, fume extractor position along barrel
  fna_t55: { up: L => [[-L / 2, 0.98], [L / 2 - 0.15, 0.98], [L / 2, 1.0], [L / 2 - 1.45, 1.55], [-L / 2 + 0.12, 1.55], [-L / 2, 1.22]], deck: 1.55, rw: 0.4, nw: 5, tx: 0.45, tur: 'dome', fume: 0.86, drums: true, log: true },
  kto_t55: { ref: 'fna_t55' },
  fna_m84: { up: L => [[-L / 2, 0.92], [L / 2 - 0.15, 0.92], [L / 2, 0.95], [L / 2 - 1.9, 1.42], [-L / 2 + 0.1, 1.45], [-L / 2, 1.15]], deck: 1.45, rw: 0.34, nw: 6, tx: 0.1, tur: 'flat', fume: 0.55, skirts: true, log: true },
  kto_t34: { up: L => [[-L / 2, 1.02], [L / 2 - 0.2, 1.02], [L / 2, 1.05], [L / 2 - 1.55, 1.68], [-L / 2 + 0.55, 1.7], [-L / 2, 1.22]], deck: 1.7, rw: 0.42, nw: 5, tx: 0.55, tur: 'box', fume: 0 },
  kto_m36: { up: L => [[-L / 2, 1.05], [L / 2 - 0.2, 1.05], [L / 2, 1.08], [L / 2 - 1.6, 1.78], [-L / 2 + 0.35, 1.8], [-L / 2, 1.25]], deck: 1.8, rw: 0.36, nw: 6, tx: 0.0, tur: 'open', fume: 0, brake: true },
  fna_m80: { up: L => [[-L / 2, 0.92], [L / 2 - 0.1, 0.92], [L / 2, 1.0], [L / 2 - 1.9, 1.72], [-L / 2 + 0.05, 1.78], [-L / 2, 1.48]], deck: 1.76, rw: 0.3, nw: 6, tx: 0.5, tur: 'ifv' },
};
Object.assign(Renderer.prototype, {
  // ---------- materials ----------
  vehMaterials(d, f, wreck) {
    const camo = !!(d.camo || f.vehCamo), key = (wreck ? 'w' : '') + f.veh + camo;
    this.vmCache = this.vmCache || {};
    if (this.vmCache[key]) return this.vmCache[key];
    const tex = canvasTex(512, 512, (c, w, h) => {
      const n = makeNoise(camo ? 11 : 3);
      c.fillStyle = wreck ? '#2b2621' : f.veh; c.fillRect(0, 0, w, h);
      if (wreck) {
        for (let i = 0; i < 70; i++) { c.fillStyle = Math.random() < 0.5 ? `rgba(110,60,30,${0.2 + Math.random() * 0.35})` : `rgba(20,18,16,${0.3 + Math.random() * 0.4})`; c.beginPath(); c.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 50, 6 + Math.random() * 30, Math.random() * 3, 0, TAU); c.fill(); }
        for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(150,140,125,${Math.random() * 0.25})`; c.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 30, 3 + Math.random() * 10); }
      } else {
        if (camo) for (let i = 0; i < 26; i++) { c.fillStyle = i % 3 === 0 ? f.vehDark : (f.vehCamo || '#6f5b3c'); c.beginPath(); const x = Math.random() * w, y = Math.random() * h; for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, r = (30 + Math.random() * 50) * (0.6 + n(x / 50 + k, y / 50) * 0.8); c.lineTo(x + Math.cos(a) * r * 1.6, y + Math.sin(a) * r); } c.fill(); }
        const id = c.getImageData(0, 0, w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (n(x / 40, y / 40) - 0.5) * 22 + (n(x / 7, y / 7) - 0.5) * 10 + (Math.random() - 0.5) * 6, o = (y * w + x) * 4; id.data[o] += v; id.data[o + 1] += v; id.data[o + 2] += v * 0.7; }
        c.putImageData(id, 0, 0);
        for (let i = 0; i < 160; i++) { const x = Math.random() * w, y = Math.random() * h; c.fillStyle = `rgba(${Math.random() < 0.5 ? '60,48,30' : '180,170,140'},${0.05 + Math.random() * 0.12})`; c.fillRect(x, y, 1 + Math.random() * 2, 6 + Math.random() * 40); }
        c.strokeStyle = 'rgba(20,20,12,.25)'; c.lineWidth = 1; for (let i = 0; i < 12; i++) { const y = Math.random() * h; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
        for (let i = 0; i < 50; i++) { c.fillStyle = 'rgba(30,26,20,.5)'; c.beginPath(); c.arc(Math.random() * w, Math.random() * h, 1.2, 0, TAU); c.fill(); }
      }
    }, true);
    tex.repeat.set(0.45, 0.45);
    const trackTex = canvasTex(128, 32, (c, w, h) => { c.fillStyle = '#2a2723'; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { c.fillStyle = '#4a453d'; c.fillRect(x, 2, 10, h - 4); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(x + 11, 0, 3, h); c.fillStyle = 'rgba(160,150,130,.25)'; c.fillRect(x + 1, 3, 3, h - 6); } }, true);
    trackTex.repeat.set(1.6, 1);
    const std = (o) => this.injectFog(new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.72, metalness: 0.22, vertexColors: true }, o)));
    const M = {
      body: std({ map: tex, color: '#ffffff' }), dark: std({ map: tex, color: wreck ? '#cfcfcf' : '#a8a8a0' }),
      track: std({ map: trackTex, roughness: 0.85, metalness: 0.45, color: wreck ? '#6a5f55' : '#ffffff' }),
      rubber: std({ color: wreck ? '#151312' : '#262421', roughness: 0.92, metalness: 0 }),
      metal: std({ color: wreck ? '#2a2420' : '#3a3c36', roughness: 0.45, metalness: 0.6 }),
      glass: std({ color: '#141c20', roughness: 0.08, metalness: 0.6 }),
      lamp: this.injectFog(new THREE.MeshStandardMaterial({ color: '#d8d4c4', emissive: wreck ? '#000000' : '#5a5040', roughness: 0.2 })),
      canvas: std({ color: wreck ? '#2a2622' : '#6b6a52', roughness: 1, metalness: 0 }),
    };
    this.vmCache[key] = M; return M;
  },
  // ---------- vehicle models ----------
  makeVehicle(v, wreck) {
    const d = v.def, key = v.type || '', f = FACTIONS[d.f] || FACTIONS.FNA, grp = new THREE.Group(), L = d.len, W = d.wid;
    const M = this.vehMaterials(d, f, wreck); const spec0 = VEH_SPECS[key], spec = spec0 && spec0.ref ? VEH_SPECS[spec0.ref] : spec0;
    const hullParts = new Map(), turParts = new Map(), seed = (v.id || 1) * 1.7;
    const put = (where, geo, mat) => { if (mat.vertexColors && !geo.attributes.color) grime(geo, 0.55, seed); const map = where === 'tur' ? turParts : hullParts; if (!map.has(mat)) map.set(mat, []); map.get(mat).push(geo); };
    const box = (w, h, dd, x, y, z, rz = 0, ry = 0) => boxAt(w, h, dd, x, y, z, rz, ry);
    const cylZ = (r, len, x, y, z, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2).translate(x, y, z);
    const cylX = (r0, r1, len, x, y, z, seg = 10) => new THREE.CylinderGeometry(r1, r0, len, seg).rotateZ(-Math.PI / 2).translate(x, y, z);
    const wheels = [], tracks = [];
    const tint = (g, v) => { const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(v); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
    const wheelGeoCache = {};
    const wheel = (r, wdt, x, y, z, mat) => { const key = r.toFixed(2) + wdt.toFixed(2); const g = wheelGeoCache[key] || (wheelGeoCache[key] = mergeParts([tint(new THREE.CylinderGeometry(r, r, wdt, 14).rotateX(Math.PI / 2), 1), tint(new THREE.CylinderGeometry(r * 0.45, r * 0.55, wdt + 0.04, 8).rotateX(Math.PI / 2), 2.2), tint(new THREE.BoxGeometry(r * 1.5, r * 0.18, wdt + 0.06), 2.6)]));
      const wg = new THREE.Mesh(g, mat); wg.position.set(x, y, z); wg.castShadow = wg.receiveShadow = true; grp.add(wg); wheels.push({ g: wg, r }); };
    const trackRun = (side, len, rw, nw, tw) => {
      const z = side * (W / 2 - tw / 2), wy = rw + 0.05;
      const sh = roundedRect(len, rw * 2 + 0.14, rw + 0.07, 0, wy); sh.holes.push(roundedRect(len - 0.22, rw * 2 - 0.1, rw - 0.05, 0, wy));
      const tg = new THREE.ExtrudeGeometry(sh, { depth: tw, bevelEnabled: false, curveSegments: 6 }); tg.translate(0, 0, z - tw / 2);
      const tm = M.track.clone(); tm.map = M.track.map.clone(); tm.map.needsUpdate = true; tm.onBeforeCompile = M.track.onBeforeCompile;
      const mesh = new THREE.Mesh(tg, tm); mesh.castShadow = mesh.receiveShadow = true; grp.add(mesh); tracks.push(tm.map);
      const sp = (len - rw * 2.2) / (nw - 1); for (let k = 0; k < nw; k++) wheel(rw * 0.9, tw * 0.78, -len / 2 + rw * 1.1 + k * sp, wy - 0.02, z, M.rubber);
      wheel(rw * 0.62, tw * 0.6, len / 2 - rw * 0.55, wy + rw * 0.35, z, M.dark); wheel(rw * 0.62, tw * 0.6, -len / 2 + rw * 0.55, wy + rw * 0.3, z, M.dark);
    };
    const tur = new THREE.Group(); grp.add(tur); const barrels = []; let barrelLen = d.barrel + d.turret * 0.5, barrelBase = 0, antenna = null;
    const barrel = (len, r, y, z, fume, brake, x0) => {
      const bg = new THREE.Group(); bg.position.set(x0, y, z); tur.add(bg);
      const parts = [cylX(r * 1.15, r * 0.9, len, len / 2, 0, 0)];
      if (fume) parts.push(cylX(r * 1.75, r * 1.75, len * 0.13, len * fume, 0, 0));
      if (brake) parts.push(box(0.32, r * 2.8, r * 3.2, len, 0, 0));
      parts.push(cylX(r * 1.6, r * 1.6, 0.35, 0.18, 0, 0));
      const g = mergeParts(parts.map(p => grime(p, 0.25, seed))); const m = new THREE.Mesh(g, M.dark); m.castShadow = true; bg.add(m); barrels.push(bg); barrelBase = x0; return bg;
    };
    let turY = 2, tx = 0, exh = [-L / 2, 1.4, W * 0.3];
    if (spec) { // ----- tracked vehicles -----
      const tw = W * (d.model === 'ifv' ? 0.2 : 0.21), deck = spec.deck; turY = deck; tx = spec.tx;
      trackRun(1, L * 0.95, spec.rw, spec.nw, tw); trackRun(-1, L * 0.95, spec.rw, spec.nw, tw);
      put('hull', box(L * 0.9, 0.55, W - tw * 2 + 0.05, -0.05, 0.72, 0), M.dark);
      const nose = box(1.1, 0.12, W - tw * 2, L * 0.43, 0.75, 0, 0.62); put('hull', nose, M.body);
      put('hull', profileGeo(spec.up(L), W * 0.96, 0.06), M.body);
      for (const s of [-1, 1]) { put('hull', box(L * 0.97, 0.05, tw + 0.08, 0, 1.0, s * (W / 2 - tw / 2 + 0.02)), M.dark); put('hull', box(0.7, 0.05, tw + 0.06, L * 0.5, 0.92, s * (W / 2 - tw / 2), -0.35), M.dark); }
      if (spec.skirts) for (const s of [-1, 1]) for (let k = 0; k < 4; k++) put('hull', box(L * 0.2, 0.42, 0.05, L * (0.32 - k * 0.2), 0.82, s * (W / 2 + 0.03), 0, 0.03 * (k % 2)), M.rubber);
      for (const s of [-1, 1]) { put('hull', box(0.9, 0.32, tw * 0.75, -L * 0.18, 1.18, s * (W / 2 - tw / 2)), M.dark); put('hull', box(0.6, 0.3, tw * 0.7, L * 0.1, 1.17, s * (W / 2 - tw / 2)), M.dark); }
      if (spec.drums) for (const s of [-0.55, 0.55]) put('hull', cylZ(0.29, 0.85, -L / 2 + 0.2, deck - 0.1, s, 14).rotateY(0), M.metal);
      if (spec.log) put('hull', cylZ(0.13, W * 0.85, -L / 2 + 0.55, deck + 0.13, 0, 8), M.canvas);
      put('hull', box(0.04, 0.3, 0.9, L / 2 - 1.2, deck + 0.02, 0, 0.6), M.dark); // splash guard
      for (const s of [-1, 1]) put('hull', cylX(0.08, 0.08, 0.1, L / 2 - 0.05, 1.12, s * W * 0.32), M.lamp);
      exh = [-L / 2 + 0.6, deck + 0.1, W * 0.38];
      const tr = d.turret;
      if (spec.tur === 'dome' || spec.tur === 'flat') {
        const flat = spec.tur === 'flat';
        const prof = flat ? [[1.12, 0], [1.14, 0.1], [1.06, 0.3], [0.86, 0.48], [0.4, 0.6], [0, 0.61]] : [[1.0, 0], [1.03, 0.12], [0.97, 0.34], [0.82, 0.55], [0.55, 0.72], [0.2, 0.8], [0, 0.81]];
        const lg = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * tr, y * (flat ? 1.05 : 1.15))), 22); lg.scale(1.08, 1, 1); lg.translate(-0.12, 0, 0); put('tur', lg, M.body);
        put('tur', new THREE.CylinderGeometry(tr * 0.55, tr * 0.6, 0.55, 14, 1, false, -Math.PI / 2, Math.PI).rotateZ(-Math.PI / 2).translate(tr * 0.82, 0.38, 0), M.body); // mantlet
        put('tur', new THREE.CylinderGeometry(0.3, 0.33, 0.22, 12).translate(-0.2, (flat ? 0.68 : 0.88), 0.42), M.dark); put('tur', new THREE.CylinderGeometry(0.26, 0.28, 0.14, 12).translate(-0.3, (flat ? 0.66 : 0.86), -0.4), M.dark);
        put('tur', box(0.75, 0.32, 1.1, -tr * 1.05, 0.38, 0), M.dark);
        if (!flat) { put('tur', box(0.42, 0.34, 0.36, tr * 0.55, 0.7, -0.52), M.dark); put('tur', new THREE.CylinderGeometry(0.15, 0.15, 0.06, 12).rotateZ(Math.PI / 2).translate(tr * 0.55 + 0.22, 0.7, -0.52), M.lamp); }
        else { for (const s of [-1, 1]) for (let k = 0; k < 4; k++) put('tur', cylX(0.06, 0.06, 0.32, tr * 0.6, 0.5 + k * 0.06, s * (tr * 0.85 - k * 0.07)), M.dark); put('tur', box(0.5, 0.22, 0.32, 0.2, 0.7, -0.45), M.dark); }
        put('tur', cylX(0.025, 0.02, 0.9, 0.05, (flat ? 0.88 : 1.06), -0.4, 6), M.metal);
        barrel(barrelLen, d.model === 'tank' && L > 6.5 ? 0.1 : 0.09, 0.38, 0, spec.fume, false, tr * 0.95);
        antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 2.6, 4).translate(0, 1.3, 0), M.metal); antenna.position.set(-tr * 0.9, 0.55, 0.55); tur.add(antenna);
      } else if (spec.tur === 'box') {
        const bg = new THREE.BoxGeometry(2.7, 0.78, 2.15, 1, 1, 1); const p = bg.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.86); p.setZ(i, p.getZ(i) * 0.82); } bg.computeVertexNormals(); bg.translate(-0.25, 0.39, 0); put('tur', bg, M.body);
        put('tur', box(0.5, 0.55, 0.9, 1.2, 0.36, 0), M.body); put('tur', new THREE.CylinderGeometry(0.34, 0.38, 0.32, 12).translate(-0.9, 0.9, 0.42), M.dark); put('tur', box(0.5, 0.18, 0.4, 0.2, 0.86, -0.4), M.dark);
        barrel(barrelLen, 0.075, 0.38, 0, 0, false, 1.4);
        antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 2.2, 4).translate(0, 1.1, 0), M.metal); antenna.position.set(-1.2, 0.7, -0.6); tur.add(antenna);
      } else if (spec.tur === 'open') {
        const ring = new THREE.LatheGeometry([[1.0, 0], [1.05, 0.62], [0.97, 0.66], [0.92, 0.04]].map(([r, y]) => new THREE.Vector2(r * tr, y)), 20); put('tur', ring, M.body);
        put('tur', new THREE.CylinderGeometry(tr * 0.92, tr * 0.92, 0.05, 20).translate(0, 0.05, 0), M.dark); put('tur', box(1.0, 0.62, 1.9, -tr * 1.15, 0.32, 0), M.body);
        put('tur', box(0.5, 0.65, 1.0, tr * 0.95, 0.35, 0), M.body); put('tur', cylX(0.025, 0.02, 1.1, -0.6, 0.95, 0.5, 6), M.metal);
        barrel(barrelLen, 0.075, 0.42, 0, 0, true, tr * 1.05);
      } else { // IFV
        put('tur', new THREE.CylinderGeometry(tr * 0.72, tr * 0.92, 0.5, 14).translate(0, 0.25, 0), M.body); put('tur', box(0.5, 0.36, 0.5, tr * 0.6, 0.3, 0), M.body);
        for (const s of [-1, 1]) { put('tur', box(0.9, 0.16, 0.16, -0.1, 0.62, s * 0.55), M.dark); put('tur', new THREE.ConeGeometry(0.08, 0.3, 8).rotateZ(-Math.PI / 2).translate(0.5, 0.62, s * 0.55), M.canvas); }
        put('tur', new THREE.CylinderGeometry(0.22, 0.24, 0.15, 10).translate(-0.3, 0.55, -0.3), M.dark);
        barrel(barrelLen, 0.045, 0.32, 0, 0, false, tr * 0.8);
        for (const s of [-1, 1]) put('hull', box(0.05, 0.6, 0.55, -L / 2 + 0.02, 1.2, s * 0.45), M.dark);
        antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 2.4, 4).translate(0, 1.2, 0), M.metal); antenna.position.set(-L / 2 + 0.5 - tx, -0.1, 0.9); tur.add(antenna);
      }
    } else if (d.model === 'car') { // ----- BRDM-2 -----
      for (const x of [-1.45, 1.45]) for (const s of [-1, 1]) wheel(0.55, 0.36, x, 0.55, s * (W / 2 - 0.15), M.rubber);
      put('hull', profileGeo([[-L / 2 + 0.4, 0.62], [L / 2 - 0.55, 0.62], [L / 2, 1.05], [L / 2 - 0.55, 1.28], [L / 2 - 1.35, 1.78], [-L / 2 + 0.3, 1.8], [-L / 2, 1.3]], W * 0.9, 0.07), M.body);
      for (const s of [-1, 1]) for (const x of [-1.45, 1.45]) put('hull', box(1.25, 0.12, 0.2, x, 1.16, s * W * 0.43), M.dark);
      for (const s of [-0.45, 0, 0.45]) put('hull', box(0.04, 0.32, 0.36, L / 2 - 0.95, 1.52, s, 0.64), M.glass);
      for (const s of [-1, 1]) put('hull', cylX(0.07, 0.07, 0.1, L / 2 - 0.15, 1.2, s * 0.7), M.lamp);
      turY = 1.78; tx = 0.15; exh = [-L / 2 + 0.3, 1.5, 0.6];
      put('tur', new THREE.CylinderGeometry(0.42, 0.55, 0.56, 8).translate(0, 0.28, 0), M.body);
      barrel(barrelLen, 0.05, 0.3, 0, 0, false, 0.45); put('tur', cylX(0.03, 0.025, 0.9, 0.5, 0.3, -0.18, 6), M.metal);
      antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 2.4, 4).translate(0, 1.2, 0), M.metal); antenna.position.set(-L / 2 + 0.6 - tx, 0, -0.8); tur.add(antenna);
    } else { // ----- TAM trucks -----
      const arm = d.model === 'armtruck';
      for (const x of [-2.25, -1.15, 2.1]) for (const s of [-1, 1]) wheel(0.5, 0.32, x, 0.5, s * (W / 2 - 0.2), M.rubber);
      put('hull', box(L * 0.95, 0.22, W * 0.6, 0, 0.95, 0), M.dark);
      for (const s of [-1, 1]) for (const x of [-1.7, 2.1]) put('hull', box(1.25, 0.08, 0.42, x, 1.08, s * (W / 2 - 0.2)), M.dark);
      if (arm) {
        put('hull', profileGeo([[-L / 2, 1.0], [L / 2 - 0.2, 1.0], [L / 2, 1.5], [L / 2 - 0.9, 2.4], [-L / 2 + 0.1, 2.6], [-L / 2, 1.6]], W, 0.05), M.body);
        for (const s of [-1, 1]) for (let k = 0; k < 3; k++) put('hull', box(0.45, 0.06, 0.04, -1.8 + k * 1.3, 2.05, s * (W / 2 + 0.01)), M.rubber);
        put('hull', box(0.04, 0.08, 1.2, L / 2 - 0.4, 1.95, 0, 0.9), M.rubber); turY = 2.6; tx = -1.0;
        put('tur', new THREE.CylinderGeometry(0.5, 0.55, 0.35, 10).translate(0, 0.17, 0), M.dark); put('tur', box(0.1, 0.5, 0.9, 0.45, 0.45, 0, 0.2), M.body);
        barrel(barrelLen, 0.04, 0.45, 0, 0, false, 0.2);
      } else {
        put('hull', box(1.9, 0.75, W * 0.95, L / 2 - 0.95, 1.4, 0), M.body); put('hull', box(1.3, 0.95, W * 0.95, L / 2 - 1.9 + 0.05, 2.1, 0), M.body);
        put('hull', box(0.04, 0.55, W * 0.8, L / 2 - 1.22, 2.25, 0, 0.12), M.glass); for (const s of [-1, 1]) put('hull', box(0.6, 0.45, 0.04, L / 2 - 1.9, 2.25, s * W * 0.48), M.glass);
        for (const s of [-1, 1]) put('hull', cylX(0.1, 0.1, 0.08, L / 2, 1.3, s * W * 0.36), M.lamp);
        put('hull', box(L - 2.6, 0.12, W * 0.95, -1.15, 1.15, 0), M.canvas);
        for (const s of [-1, 1]) put('hull', box(L - 2.6, 0.5, 0.06, -1.15, 1.45, s * W * 0.47), M.canvas); put('hull', box(0.06, 0.5, W * 0.95, -L / 2 + 0.05, 1.45, 0), M.canvas);
        turY = 1.25; tx = -1.4;
        if (d.model === 'cargo') { // supply truck: a tarpaulin over the bed, ammunition boxes stacked at the tail
          put('hull', box(L - 2.7, 1.25, W * 0.93, -1.2, 2.3, 0), M.canvas);
          for (let k = 0; k < 4; k++) put('hull', box(0.5, 0.32, 0.36, -L / 2 + 0.45, 1.38 + (k >> 1) * 0.34, (k % 2 - 0.5) * 0.8), M.dark);
        } else {
        put('tur', new THREE.CylinderGeometry(0.85, 0.95, 0.25, 12).translate(0, 0.1, 0), M.dark); put('tur', box(0.6, 0.65, 1.3, -0.3, 0.55, 0), M.dark); put('tur', box(0.08, 0.6, 1.4, 0.35, 0.65, 0, 0.15), M.body);
        for (let k = -1; k <= 1; k++) barrel(barrelLen, 0.035, 0.75, k * 0.3, 0, false, 0.3);
        }
      }
      exh = [L / 2 - 2, 2.2, W * 0.45];
    }
    tur.position.set(tx, turY, 0);
    for (const [where, map] of [['hull', hullParts], ['tur', turParts]]) for (const [mat, list] of map) { const m = new THREE.Mesh(mergeParts(list), mat); m.castShadow = m.receiveShadow = true; (where === 'tur' ? tur : grp).add(m); }
    if (wreck) { tur.rotation.z = rand(-0.08, 0.15); tur.rotation.x = rand(-0.06, 0.06); }
    grp.userData = { tur, barrels, barrelLen, barrelBase, wheels, tracks, antenna, exh, turY, trav: 0, px: v.x, py: v.y, ls: 0, acc: 0, trackT: 0 };
    this.scene.add(grp);
    return grp;
  },
  placeVehicle(grp, v, recoil, dt = 0) {
    const L = v.def.len, ca = Math.cos(v.hd), sa = Math.sin(v.hd), u = grp.userData;
    const hf = this.hAt(v.x + ca * L * 0.4, v.y + sa * L * 0.4), hb = this.hAt(v.x - ca * L * 0.4, v.y - sa * L * 0.4);
    const hl = this.hAt(v.x - sa * 1.3, v.y + ca * 1.3), hr = this.hAt(v.x + sa * 1.3, v.y - ca * 1.3);
    if (dt > 0) {
      const dx = v.x - u.px, dy = v.y - u.py, mv = (dx * ca + dy * sa); u.trav += mv; u.px = v.x; u.py = v.y;
      const sp = v.speed || 0; u.acc += ((sp - u.ls) / Math.max(dt, 1e-3) - u.acc) * Math.min(1, dt * 6); u.ls = sp;
      for (const w of u.wheels) w.g.rotation.z = -u.trav / w.r; for (const t of u.tracks) t.offset.x = -u.trav * 0.55;
      if (u.antenna) u.antenna.rotation.z = Math.sin(this.time * 3.1 + v.id) * 0.04 * (0.4 + Math.min(1, sp / 6)) - clamp(u.acc * 0.03, -0.25, 0.25);
    }
    const sway = clamp(-u.acc * 0.006, -0.035, 0.035) + (recoil || 0) * 0.05 * (L > 6 ? 1 : 0.4) + (v.speed > 0.5 ? Math.sin(this.time * 9 + v.id) * 0.004 : 0);
    grp.position.set(v.x, (hf + hb + hl + hr) / 4 - 0.05, v.y);
    grp.rotation.set(0, 0, 0); grp.rotation.order = 'YZX';
    grp.rotation.y = -v.hd; grp.rotation.z = Math.atan2(hf - hb, L * 0.8) + sway; grp.rotation.x = Math.atan2(hl - hr, 2.6);
    u.tur.rotation.y = -(v.tr - v.hd);
    for (const b of u.barrels) b.position.x = u.barrelBase - (recoil || 0) * 0.55;
  },
  // ---------- props: rocks, haystacks, power lines, sandbags ----------
  buildProps() {
    const m = this.m, r = mulberry32(m.seed + 909), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();
    // rocks
    const rocks = [];
    for (let i = 0; i < m.t.length; i++) {
      const t = m.t[i], x = (i % m.gw) * CS, y = ((i / m.gw) | 0) * CS, rx = Math.abs(x - m.riverX(y));
      const p = rx < 20 && rx > 11 ? 0.09 : (t === T.GRASS ? 0.006 : t === T.FOREST ? 0.02 : t === T.HEDGE ? 0.03 : 0);
      if (p && r() < p) rocks.push([x + r() * CS, y + r() * CS, 0.25 + r() * (rx < 20 ? 0.5 : 0.9)]);
    }
    const rg = lumpy(new THREE.IcosahedronGeometry(1, 1), 0.55, 21); rg.scale(1, 0.6, 0.85);
    const rim = new THREE.InstancedMesh(rg, this.injectFog(new THREE.MeshStandardMaterial({ roughness: 0.95 })), Math.max(1, rocks.length));
    rocks.forEach(([x, y, s], k) => { E.set(r() * 0.4, r() * TAU, r() * 0.4); Q.setFromEuler(E); S.set(s, s, s); V.set(x, this.hAt(x, y) - s * 0.25, y); rim.setMatrixAt(k, M4.compose(V, Q, S)); rim.setColorAt(k, C.set(r() < 0.5 ? '#7a756a' : '#8a7f6a').offsetHSL(0, 0, (r() - 0.5) * 0.1)); });
    rim.castShadow = rim.receiveShadow = true; this.scene.add(rim);
    // traditional haystacks around a pole, in fields near villages
    const stacks = [];
    for (let k = 0; k < 4000 && stacks.length < 70; k++) { const x = r() * m.W, y = r() * m.H; const t = m.typeAt(x, y); if ((t === T.FIELD || t === T.GRASS || t === T.WHEAT) && m.buildings.some(b => Math.abs(b.cx * CS - x) < 140 && Math.abs(b.cy * CS - y) < 140)) stacks.push([x, y, 0.8 + r() * 0.4]); }
    const hg = new THREE.LatheGeometry([[0, 0], [1.6, 0.1], [1.75, 0.9], [1.45, 2.0], [0.8, 3.0], [0.15, 3.6], [0, 3.65]].map(([a, b]) => new THREE.Vector2(a, b)), 12); lumpy(hg, 0.12, 7);
    const hayTex = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#9c7a3c'; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { c.strokeStyle = `rgba(${Math.random() < 0.5 ? '200,165,90' : '90,66,30'},.6)`; c.beginPath(); const x = Math.random() * w, y = Math.random() * h; c.moveTo(x, y); c.lineTo(x + (Math.random() - 0.5) * 8, y + 4 + Math.random() * 6); c.stroke(); } }, true);
    const him = new THREE.InstancedMesh(hg, this.injectFog(new THREE.MeshStandardMaterial({ map: hayTex, roughness: 1 })), Math.max(1, stacks.length));
    const pim = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, 5, 5).translate(0, 2.5, 0), this.injectFog(new THREE.MeshStandardMaterial({ color: '#4a3a28', roughness: 1 })), Math.max(1, stacks.length));
    stacks.forEach(([x, y, s], k) => { Q.setFromEuler(E.set(0, r() * TAU, 0)); S.set(s, s * (0.9 + r() * 0.2), s); V.set(x, this.hAt(x, y) - 0.1, y); M4.compose(V, Q, S); him.setMatrixAt(k, M4); pim.setMatrixAt(k, M4); });
    for (const im of [him, pim]) { im.castShadow = im.receiveShadow = true; this.scene.add(im); }
    // wooden power poles with sagging wires along asphalt roads
    const poles = [], wire = [];
    for (const rd of m.roads) { if (rd.kind !== 'asphalt') continue; let acc = 0, prev = null;
      for (let i = 0; i < rd.pts.length - 1; i++) { const [x0, y0] = rd.pts[i], [x1, y1] = rd.pts[i + 1], Lg = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / Lg, ny = (x1 - x0) / Lg;
        for (let d = acc; d < Lg; d += 38) { const x = x0 + (x1 - x0) * d / Lg + nx * 7, y = y0 + (y1 - y0) * d / Lg + ny * 7; if (!m.inside(x, y) || m.t[m.idx(x, y)] === T.WATER || m.t[m.idx(x, y)] === T.BUILDING) { prev = null; continue; } const h = this.hAt(x, y); const p = [x, h, y, Math.atan2(ny, nx)]; poles.push(p);
          if (prev && Math.hypot(prev[0] - x, prev[2] - y) < 60) for (const off of [-0.7, 0.7]) { const ax = prev[0] + Math.cos(prev[3]) * off, ay = prev[2] + Math.sin(prev[3]) * off, bx = x + Math.cos(p[3]) * off, by = y + Math.sin(p[3]) * off; for (let s = 0; s < 8; s++) { const t0 = s / 8, t1 = (s + 1) / 8, sag = (t) => -Math.sin(t * Math.PI) * 1.1; wire.push(lerp(ax, bx, t0), lerp(prev[1], h, t0) + 7.6 + sag(t0), lerp(ay, by, t0), lerp(ax, bx, t1), lerp(prev[1], h, t1) + 7.6 + sag(t1), lerp(ay, by, t1)); } }
          prev = p; acc = d + 38 - Lg; }
        if (acc < 0) acc = 0; } }
    const poleG = mergeGeoms([new THREE.CylinderGeometry(0.11, 0.14, 8, 6).translate(0, 4, 0), new THREE.BoxGeometry(0.12, 0.12, 1.8).translate(0, 7.6, 0)]);
    const polIM = new THREE.InstancedMesh(poleG, this.injectFog(new THREE.MeshStandardMaterial({ color: '#4d3d2c', roughness: 1 })), Math.max(1, poles.length));
    poles.forEach(([x, h, y, a], k) => { Q.setFromEuler(E.set(rand(-0.03, 0.03), -a, rand(-0.03, 0.03))); S.set(1, 1, 1); V.set(x, h - 0.3, y); polIM.setMatrixAt(k, M4.compose(V, Q, S)); });
    polIM.castShadow = true; this.scene.add(polIM);
    if (wire.length) { const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); this.scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#1a1814', transparent: true, opacity: 0.75 }))); }
    // sandbag fighting positions at each flag
    const bagG = new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.2, 0.42, 3, 6).rotateZ(Math.PI / 2).scale(1, 0.62, 1) : new THREE.BoxGeometry(0.8, 0.25, 0.4);
    const bags = []; for (const f of m.flags) { const a0 = r() * TAU; for (let ring = 0; ring < 3; ring++) for (let k = 0; k < 14; k++) { const a = a0 + (k + ring * 0.5) / 14 * Math.PI * 1.3, rr = 7.5; const x = f.x + Math.cos(a) * rr, y = f.y + Math.sin(a) * rr; if (!m.passable(x, y, 'foot')) continue; bags.push([x, this.hAt(x, y) + 0.14 + ring * 0.24, y, a]); } }
    const bim = new THREE.InstancedMesh(bagG, this.injectFog(new THREE.MeshStandardMaterial({ color: '#8f8462', roughness: 1 })), Math.max(1, bags.length));
    bags.forEach(([x, h, y, a], k) => { Q.setFromEuler(E.set(0, -a + Math.PI / 2 + rand(-0.1, 0.1), 0)); S.set(1, 1, 1); V.set(x, h, y); bim.setMatrixAt(k, M4.compose(V, Q, S)); bim.setColorAt(k, C.set('#8f8462').offsetHSL(0, 0, (r() - 0.5) * 0.08)); });
    bim.castShadow = bim.receiveShadow = true; this.scene.add(bim);
  },
  // ---------- dynamic lights (fixed pool so shaders never recompile) ----------
  buildLights() {
    this.lights = [];
    for (let i = 0; i < (this.q.lights || 0); i++) { const l = new THREE.PointLight('#ffb070', 0, 40, 2); l.position.set(-999, -999, -999); this.scene.add(l); this.lights.push({ l, t: 1, dur: 1, I: 0 }); }
  },
  light(x, z, y, I, r, g, b, dur, dist) {
    if (!this.lights || !this.lights.length) return;
    let best = this.lights[0]; for (const L of this.lights) if (L.t / L.dur > best.t / best.dur) best = L;
    best.l.position.set(x, z, y); best.l.color.setRGB(r, g, b); best.l.distance = dist; best.I = Math.min(I, 60) * 0.12; best.t = 0; best.dur = dur;
  },
  updateLights(dt) { if (!this.lights) return; for (const L of this.lights) { L.t += dt; const k = clamp(1 - L.t / L.dur, 0, 1); L.l.intensity = L.I * k * k * (L.flicker ? 0.75 + Math.random() * 0.5 : 1); } },
  // ---------- effects buffers ----------
  buildFx() {
    this.fireB = new Billboards(this.scene, fireAtlas(), true, 3000, 4, false);
    this.smokeB = new Billboards(this.scene, smokeAtlas(), false, 5200, 3, true);
    this.smokeB.mat.uniforms.fogMap.value = this.fogTex; this.smokeB.mat.uniforms.fogSize.value.set(this.m.W, this.m.H);
    this.fxs = new FxSim(this);
    const dg = lumpy(new THREE.IcosahedronGeometry(1, 0), 0.4, 3);
    this.debrisIM = new THREE.InstancedMesh(dg, this.injectFog(new THREE.MeshStandardMaterial({ roughness: 0.95 })), 900); this.debrisIM.count = 0; this.debrisIM.castShadow = true; this.debrisIM.frustumCulled = false; this.scene.add(this.debrisIM);
    this.debrisIM.setColorAt(0, new THREE.Color());
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3000 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3000 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.lines.frustumCulled = false; this.lines.renderOrder = 5; this.scene.add(this.lines);
    this.anim = new Map(); this.seen = new WeakSet(); this.flash = 0; this.chimneys = this.chimneys || [];
    if (this.buildDestruction) this.buildDestruction();
    this.tA = new Float32Array(4); this.tB = new Float32Array(4); this.tC = new Float32Array(4); this.hairCol = new THREE.Color('#2e2219');
  },
  buildSoldierMeshes() { this.buildGore(); this.SN = 1800; this.crowd = new SoldierCrowd(this.scene, this.SN, this.uTime, m => this.injectFog(m), 420, this.q.soldierLod || 1); },
  // free the GPU before returning to the menu
  dispose() {
    this.dead = true;
    this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); } if (o.customDepthMaterial) o.customDepthMaterial.dispose(); });
    if (this.scene.environment) this.scene.environment.dispose();
    if (this.post && this.post.dispose) this.post.dispose();
    this.gl.renderLists.dispose(); this.gl.dispose(); this.octx.clearRect(0, 0, this.ov.width, this.ov.height);
  },
  // see your own men: thin the canopy over each friendly squad and vehicle, and lift the roof off any house they are in
  updateSeeThrough(dt) {
    const g = this.g, pt = g.playerTeam, U = this.fogU; if (!U || !U.uCuts) return;
    U.uCutCam.value.copy(this.camera.position);
    const noCut = this.xrayOn === false || this.fpv; if (noCut) U.uCutN.value = 0;
    if (this.xrayOn === false) return;
    this.stT = (this.stT || 0) - dt; if (this.stT > 0) return; this.stT = 0.12;
    const pts = [], m = g.map, cx = this.cam.x, cy = this.cam.y;
    if (!noCut) {
    for (const sq of g.squads) {
      if (sq.team !== pt) continue; let n = 0, sx = 0, sy = 0;
      for (const s of sq.soldiers) if (s.alive) { n++; sx += s.x; sy += s.y; }
      if (!n) continue; sx /= n; sy /= n; let R = 0;
      for (const s of sq.soldiers) if (s.alive) R = Math.max(R, Math.hypot(s.x - sx, s.y - sy));
      pts.push({ x: sx, y: sy, r: clamp(R + 6, 8, 22), d: Math.hypot(sx - cx, sy - cy) });
    }
    for (const v of g.vehicles || []) if (v.alive && v.team === pt) pts.push({ x: v.x, y: v.y, r: 9, d: Math.hypot(v.x - cx, v.y - cy) });
    pts.sort((a, b) => a.d - b.d);
    const n = Math.min(8, pts.length); U.uCutN.value = n;
    for (let i = 0; i < n; i++) { const p = pts[i]; U.uCuts.value[i].set(p.x, this.hAt(p.x, p.y), p.y, p.r); }
    }
    // roofs: a house with your men inside opens up to show them at the windows
    const occ = new Set();
    for (const sq of g.squads) if (sq.team === pt) for (const s of sq.soldiers) if (s.alive) { const i = m.idx(s.x, s.y); if (m.t[i] !== T.BUILDING) continue; const b = m.buildings[m.bid[i]], W = m.wallsOf(b); if (s.x > W.x0 - 0.4 && s.x < W.x1 + 0.4 && s.y > W.y0 - 0.4 && s.y < W.y1 + 0.4) occ.add(b.id); }
    // Point Man: the nearest houses with anyone in them, friend or enemy, show their rooms through real window
    // openings with the roof on, so a man firing from a window can be seen, and shot, through it
    const win = this.winSet || (this.winSet = new Set()); win.clear();
    if (this.fpv) {
      const f = this.fpv, cand = [];
      for (const sq of g.squads) for (const s of sq.soldiers) { if (!s.alive) continue; const dd = Math.hypot(s.x - f.x, s.y - f.y); if (dd > 260) continue; const i = m.idx(s.x, s.y); if (m.t[i] !== T.BUILDING) continue; const id = m.bid[i]; if (id === f.bid || win.has(id)) continue; win.add(id); cand.push([dd, id]); }
      cand.sort((a, b) => a[0] - b[0]); win.clear(); for (const [dd, id] of cand.slice(0, this.coarse ? 3 : 6)) { if (this.coarse && dd > 160) continue; win.add(id); occ.add(id); }
      if (f.bid >= 0) occ.add(f.bid);
    }
    if (!this.roofOff) this.roofOff = new Set();
    for (const id of this.roofOff) if (!occ.has(id)) { this.setRoof(id, true); this.roofOff.delete(id); }
    for (const id of occ) if (!this.roofOff.has(id)) { this.setRoof(id, false); this.roofOff.add(id); }
    for (const id of this.roofOff) { const u = this.bMeshes[id] && this.bMeshes[id].userData; if (u && (u.mode !== this.fullMode(id) || u.winMode !== win.has(id))) this.setRoof(id, false); }
  },
  fullMode(id) { return !!(this.fpv && (this.fpv.bid === id || (this.winSet && this.winSet.has(id)))); },
  setRoof(id, vis) {
    const grp = this.bMeshes && this.bMeshes[id]; if (!grp || !grp.userData) return; const u = grp.userData, b = this.m.buildings[id];
    if (!vis && b && !b.dead && u.gy !== undefined) { // cutaway: floor, low walls, the doorway, a room or two
      // playing Point Man inside it, the house closes around him instead: full walls, windows, a ceiling
      const full = this.fullMode(id), wm = full && !!this.winSet && this.winSet.has(id) && !(this.fpv && this.fpv.bid === id); u.mode = full; u.winMode = wm;
      if (!u.inside) u.inside = this.makeInterior(b, u, grp);
      if (full && !u.insideFull) u.insideFull = this.makeInterior(b, u, grp, true);
      const show = full ? u.insideFull : u.inside;
      if (!u.hidden) { u.hidden = []; for (const ch of grp.children) if (ch !== u.inside && ch !== u.insideFull && ch.visible) { ch.visible = false; u.hidden.push(ch); } }
      u.inside.visible = !full; if (u.insideFull) u.insideFull.visible = full; (this.floors || (this.floors = new Map())).set(id, u.floorRect);
      // seen from outside: keep the roof, and close the wall from the ceiling up to the eaves
      for (const ch of u.hidden) if (ch !== u.body) ch.visible = wm;
      if (wm && !u.upper) { const top = u.gy + u.wallH, ch = u.floorRect.ch || u.gy + 2.8, hh = top - ch; if (hh > 0.05) { const mm = Array.isArray(u.roof.material) ? u.roof.material[1] : u.body.material; u.upper = new THREE.Mesh(new THREE.BoxGeometry(u.w, hh, u.d), mm); u.upper.position.set(u.x0 + u.w / 2, ch + hh / 2, u.z0 + u.d / 2); u.upper.castShadow = true; grp.add(u.upper); } }
      if (u.upper) u.upper.visible = wm;
      return;
    }
    if (u.hidden) { for (const ch of u.hidden) ch.visible = true; u.hidden = null; }
    if (u.inside) u.inside.visible = false; if (u.insideFull) u.insideFull.visible = false; if (u.upper) u.upper.visible = false; if (this.floors) this.floors.delete(id); u.mode = undefined; u.winMode = undefined;
    if (u.roof) u.roof.visible = vis; if (u.chim) u.chim.visible = vis; if (u.rebar) u.rebar.visible = vis;
  },
  // ground height for a man: the floorboards when he is inside an opened-up house
  standAt(x, y) {
    if (this.floors && this.floors.size) for (const f of this.floors.values()) if (x > f.x0 && x < f.x1 && y > f.y0 && y < f.y1) return f.fy;
    return this.hAt(x, y);
  },
  makeInterior(b, u, grp, full) {
    if (full) return this.makeInteriorFull(b, u, grp);
    const m = this.g.map, W = m.wallsOf(b), dr = m.doorOf(b), g = new THREE.Group(), H = 1.05, TW = 0.28;
    const cx = (W.x0 + W.x1) / 2, cz = (W.y0 + W.y1) / 2, w = W.x1 - W.x0, d = W.y1 - W.y0;
    let top = -1e9; for (const [x, z] of [[W.x0, W.y0], [W.x1, W.y0], [W.x0, W.y1], [W.x1, W.y1], [cx, cz]]) top = Math.max(top, this.hAt(x, z)); top = Math.max(top, u.gy);
    const fy = top + 0.06, low = u.gy - 0.6; u.floorRect = { x0: W.x0, y0: W.y0, x1: W.x1, y1: W.y1, fy };
    const base = { cream: '#d9cfb3', white: '#e2ded2', yellow: '#d8c48f', pink: '#d4b2a0', brick: '#a6553a', wood: '#6b5641', church: '#ebe6da' }[u.kind] || '#d9cfb3';
    const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 });
    const wallM = mat(base), innerM = mat(u.kind === 'brick' ? '#d8cdb6' : '#cbc2ab'), floorM = mat(u.kind === 'wood' ? '#6a5a44' : u.kind === 'church' ? '#8f897d' : '#6f4f36'), capM = mat('#5a4c3c'), furnM = mat('#5b4330'), clothM = mat('#7b6a4a');
    const box = (bw, bh, bd, x, y, z, M) => { const ms = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), M); ms.position.set(x, y, z); ms.castShadow = ms.receiveShadow = true; g.add(ms); return ms; };
    box(w, fy - low, d, cx, (fy + low) / 2, cz, floorM);
    // outer walls, cut at the window sills, with the doorway left open
    const wall = (x0, z0, x1, z1, M, t, gapAt) => {
      const hor = Math.abs(z1 - z0) < 1e-3, L = hor ? x1 - x0 : z1 - z0, segs = gapAt === undefined ? [[0, L]] : [[0, gapAt - 0.65], [gapAt + 0.65, L]];
      for (const [a, c] of segs) { if (c - a < 0.1) continue; const mid = (a + c) / 2, hh = fy + H - low;
        if (hor) { box(c - a, hh, t, x0 + mid, low + hh / 2, z0, M); box(c - a, 0.05, t + 0.02, x0 + mid, fy + H + 0.02, z0, capM); }
        else { box(t, hh, c - a, x0, low + hh / 2, z0 + mid, M); box(t + 0.02, 0.05, c - a, x0, fy + H + 0.02, z0 + mid, capM); } }
    };
    wall(W.x0, W.y0, W.x1, W.y0, wallM, TW, dr.side === 'n' ? dr.x - W.x0 : undefined);
    wall(W.x0, W.y1, W.x1, W.y1, wallM, TW, dr.side === 's' ? dr.x - W.x0 : undefined);
    wall(W.x0, W.y0, W.x0, W.y1, wallM, TW, dr.side === 'w' ? dr.y - W.y0 : undefined);
    wall(W.x1, W.y0, W.x1, W.y1, wallM, TW, dr.side === 'e' ? dr.y - W.y0 : undefined);
    if (b.kind === 'house' && Math.max(w, d) > 7) { // a partition with an inner doorway
      if (w >= d) wall(W.x0 + w * 0.45, W.y0, W.x0 + w * 0.45, W.y1, innerM, 0.14, d * 0.5); else wall(W.x0, W.y0 + d * 0.45, W.x1, W.y0 + d * 0.45, innerM, 0.14, w * 0.5);
    }
    // what people left behind
    if (b.kind === 'house') {
      const tx = w >= d ? W.x0 + w * 0.72 : cx, tz = w >= d ? cz : W.y0 + d * 0.72;
      box(1.3, 0.06, 0.8, tx, fy + 0.75, tz, furnM); for (const [ox, oz] of [[-0.55, -0.32], [0.55, -0.32], [-0.55, 0.32], [0.55, 0.32]]) box(0.06, 0.72, 0.06, tx + ox, fy + 0.36, tz + oz, furnM);
      box(0.6, 0.85, 0.6, W.x0 + 0.65, fy + 0.43, W.y0 + 0.65, mat('#3a3633')); // the stove
      const bx = w >= d ? W.x0 + w * 0.2 : W.x1 - 1.3, bz = w >= d ? W.y1 - 1.25 : W.y0 + d * 0.2; box(0.95, 0.45, 1.95, bx, fy + 0.23, bz, clothM);
    } else if (b.kind === 'church') {
      for (let k = 0; k < Math.floor(d / 1.6) - 2; k++) for (const s of [-1, 1]) box(w * 0.32, 0.45, 0.4, cx + s * w * 0.22, fy + 0.23, W.y0 + 2 + k * 1.6, furnM);
    } else {
      for (let k = 0; k < 4; k++) box(1.1, 0.55, 0.55, W.x0 + 1 + (k % 2) * 1.2, fy + 0.28 + Math.floor(k / 2) * 0.55, W.y1 - 1, mat('#b59a52'));
    }
    const gm = this.mergeGroup(g); gm.visible = false; grp.add(gm); return gm;
  },
  // the house as the man inside it sees it: plastered walls to the ceiling, window openings where the riflemen stand,
  // the doorway, beams overhead, and what the family left behind
  // fold a room's hundred little boxes into one mesh per material: a handful of draw calls instead of hundreds
  mergeGroup(g) {
    g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), M = new THREE.Matrix4(), by = new Map(), keep = [];
    g.traverse(o => { if (!o.isMesh || Array.isArray(o.material) || o.isInstancedMesh) { if (o !== g && !o.isGroup && !o.isMesh) keep.push(o); return; } const k = o.material.uuid; if (!by.has(k)) by.set(k, { mat: o.material, list: [], cast: false }); const e = by.get(k); e.list.push(o); e.cast = e.cast || o.castShadow; });
    const out = new THREE.Group(); out.position.copy(g.position); out.rotation.copy(g.rotation); out.scale.copy(g.scale);
    for (const { mat, list, cast } of by.values()) {
      let n = 0; const geos = list.map(o => { M.multiplyMatrices(inv, o.matrixWorld); const q = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(M); n += q.attributes.position.count; return q; });
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let i = 0;
      for (const q of geos) { const c = q.attributes.position.count; P.set(q.attributes.position.array, i * 3); if (q.attributes.normal) N.set(q.attributes.normal.array, i * 3); if (q.attributes.uv) U.set(q.attributes.uv.array, i * 2); i += c; q.dispose(); }
      const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(P, 3)); mg.setAttribute('normal', new THREE.BufferAttribute(N, 3)); mg.setAttribute('uv', new THREE.BufferAttribute(U, 2)); mg.computeBoundingSphere();
      const mesh = new THREE.Mesh(mg, mat); mesh.castShadow = cast; mesh.receiveShadow = true; out.add(mesh);
    }
    return out;
  },
  makeInteriorFull(b, u, grp) {
    const m = this.g.map, W = m.wallsOf(b), dr = m.doorOf(b), g = new THREE.Group(), TW = 0.3;
    const cx = (W.x0 + W.x1) / 2, cz = (W.y0 + W.y1) / 2, w = W.x1 - W.x0, d = W.y1 - W.y0, fr = u.floorRect, fy = fr.fy, low = u.gy - 0.6;
    const church = b.kind === 'church', barn = b.kind === 'barn';
    const ceil = church ? u.gy + u.wallH - 0.3 : barn ? u.gy + u.wallH - 0.2 : Math.max(fy + 2.55, u.gy + 2.75); fr.ch = ceil;
    const plaster = { brick: '#d9cfbb', wood: '#6b5641', church: '#e8e2d4' }[u.kind] || '#e0d6bf';
    const mat = (c, e) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, emissive: new THREE.Color(c).multiplyScalar(e === undefined ? 0.16 : e) });
    const wallM = mat(plaster), dadoM = mat(barn ? '#5a4a38' : '#8a7a5e'), floorM = mat(barn ? '#6a5a44' : church ? '#8f897d' : '#6f4f36', 0.1), ceilM = mat(barn ? '#4d3f30' : '#ece6d6'), beamM = mat('#5a4630', 0.1), frameM = mat('#4b3a28', 0.08), furnM = mat('#5b4330', 0.1), clothM = mat('#7b6a4a', 0.1);
    const box = (bw, bh, bd, x, y, z, M) => { if (bw <= 0.01 || bh <= 0.01 || bd <= 0.01) return; const ms = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), M); ms.position.set(x, y, z); ms.castShadow = ms.receiveShadow = true; g.add(ms); return ms; };
    box(w + TW, fy - low, d + TW, cx, (fy + low) / 2, cz, floorM);
    // windows sit where postsOf puts the riflemen: every 2.3 m along each wall, none at the door
    const win = church ? { w: 1.1, y0: 1.4, y1: 3.4 } : barn ? { w: 0.8, y0: 1.5, y1: 2.1 } : { w: 1.0, y0: 0.95, y1: 2.05 };
    const wall = (side) => {
      const hor = side === 'n' || side === 's', L = hor ? w : d, z0 = side === 'n' ? W.y0 : side === 's' ? W.y1 : W.x0, x0 = side === 'w' ? W.x0 : W.x1;
      const ops = [];
      let k = 0; for (let t = 1.2; t <= L - 1.2 + 1e-6; t += 2.3, k++) { const px = hor ? W.x0 + t : x0, py = hor ? z0 : W.y0 + t; if (Math.hypot(px - dr.x, py - dr.y) < 1.2 || (barn && k % 2)) continue; ops.push({ c: t, ...win }); }
      if (dr.side === side) ops.push({ c: hor ? dr.x - W.x0 : dr.y - W.y0, w: 1.2, y0: 0, y1: 2.1, door: true });
      ops.sort((a, c) => a.c - c.c);
      const piece = (a, c, y0, y1) => { const mid = (a + c) / 2, hh = y1 - y0; if (c - a < 0.02 || hh < 0.02) return;
        if (hor) box(c - a, hh, TW, W.x0 + mid, y0 + hh / 2, z0, wallM); else box(TW, hh, c - a, x0, y0 + hh / 2, W.y0 + mid, wallM); };
      let at = -TW / 2;
      for (const o of ops) { const a = o.c - o.w / 2, c = o.c + o.w / 2; piece(at, a, low, ceil); piece(a, c, low, fy + o.y0); piece(a, c, fy + o.y1, ceil); at = c;
        // frame and sill: the window as a man crouching at it sees it
        const fx = (t, ww, hh, y) => hor ? box(ww, hh, TW + 0.06, W.x0 + t, y, z0, frameM) : box(TW + 0.06, hh, ww, x0, y, W.y0 + t, frameM);
        fx(a + 0.03, 0.06, o.y1 - o.y0, fy + (o.y0 + o.y1) / 2); fx(c - 0.03, 0.06, o.y1 - o.y0, fy + (o.y0 + o.y1) / 2); fx(o.c, o.w, 0.07, fy + o.y1);
        if (!o.door) { const n = side === 'n' || side === 'w' ? 1 : -1; hor ? box(o.w + 0.1, 0.05, TW + 0.18, W.x0 + o.c, fy + o.y0, z0 + n * 0.06, frameM) : box(TW + 0.18, 0.05, o.w + 0.1, x0 + n * 0.06, fy + o.y0, W.y0 + o.c, frameM);
          if (!church) { const sh = Math.random() < 0.5; if (sh) hor ? box(0.05, o.y1 - o.y0, 0.45, W.x0 + a - 0.02, fy + (o.y0 + o.y1) / 2, z0 + n * 0.35, frameM) : box(0.45, o.y1 - o.y0, 0.05, x0 + n * 0.35, fy + (o.y0 + o.y1) / 2, W.y0 + a - 0.02, frameM); } } }
      piece(at, L + TW / 2, low, ceil);
      // a darker band along the bottom of the plaster, as village houses have
      if (!barn && !church) { const n = side === 'n' || side === 'w' ? 1 : -1, segs = []; let s0 = 0; for (const o of ops.filter(o => o.door)) { segs.push([s0, o.c - o.w / 2]); s0 = o.c + o.w / 2; } segs.push([s0, L]);
        for (const [a, c] of segs) if (c - a > 0.05) hor ? box(c - a, 0.9, 0.02, W.x0 + (a + c) / 2, fy + 0.45, z0 + n * (TW / 2 + 0.011), dadoM) : box(0.02, 0.9, c - a, x0 + n * (TW / 2 + 0.011), fy + 0.45, W.y0 + (a + c) / 2, dadoM); }
    };
    for (const sd of ['n', 's', 'w', 'e']) wall(sd);
    // ceiling and beams
    box(w + TW, 0.14, d + TW, cx, ceil + 0.07, cz, ceilM);
    const along = w >= d; for (let t = 0.9; t < (along ? w : d) - 0.5; t += 1.25) along ? box(0.16, 0.2, d, W.x0 + t, ceil - 0.1, cz, beamM) : box(w, 0.2, 0.16, cx, ceil - 0.1, W.y0 + t, beamM);
    // an inner wall with a doorway
    if (b.kind === 'house' && Math.max(w, d) > 7) {
      const pM = mat('#d6ccb3'), at = along ? W.x0 + w * 0.45 : W.y0 + d * 0.45, L = along ? d : w, gap = L * 0.5;
      const pp = (a, c, y0, y1) => { const hh = y1 - y0, mid = (a + c) / 2; if (c - a < 0.02) return; along ? box(0.14, hh, c - a, at, y0 + hh / 2, W.y0 + mid, pM) : box(c - a, hh, 0.14, W.x0 + mid, y0 + hh / 2, at, pM); };
      pp(0, gap - 0.5, fy, ceil); pp(gap + 0.5, L, fy, ceil); pp(gap - 0.5, gap + 0.5, fy + 2.05, ceil);
    }
    // furniture
    if (b.kind === 'house') {
      const tx = along ? W.x0 + w * 0.72 : cx, tz = along ? cz : W.y0 + d * 0.72;
      box(1.3, 0.06, 0.8, tx, fy + 0.75, tz, furnM); for (const [ox, oz] of [[-0.55, -0.32], [0.55, -0.32], [-0.55, 0.32], [0.55, 0.32]]) box(0.06, 0.72, 0.06, tx + ox, fy + 0.36, tz + oz, furnM);
      for (const [ox, oz, r] of [[-0.9, 0.1, 0.3], [0.9, -0.1, -0.4]]) { const ch = box(0.42, 0.05, 0.42, tx + ox, fy + 0.45, tz + oz, furnM); if (ch) ch.rotation.y = r; box(0.42, 0.5, 0.05, tx + ox + Math.sign(ox) * 0.2, fy + 0.72, tz + oz, furnM); }
      box(0.6, 0.85, 0.6, W.x0 + 0.65, fy + 0.43, W.y0 + 0.65, mat('#3a3633', 0.05)); box(0.12, 1.6, 0.12, W.x0 + 0.65, fy + 1.65, W.y0 + 0.65, mat('#2e2b28', 0.03));
      const bx = along ? W.x0 + w * 0.2 : W.x1 - 1.3, bz = along ? W.y1 - 1.25 : W.y0 + d * 0.2; box(0.95, 0.45, 1.95, bx, fy + 0.23, bz, clothM); box(0.95, 0.12, 0.35, bx, fy + 0.52, bz - 0.8, mat('#d8d2c4', 0.12));
      box(1.1, 1.9, 0.5, along ? W.x1 - 0.8 : W.x0 + 0.5 + 0.25, fy + 0.95, along ? W.y0 + 0.4 : W.y1 - 1.0, furnM); // wardrobe
      box(0.5, 0.35, 0.02, cx, fy + 1.6, W.y0 + TW / 2 + 0.02, mat('#6b5a3a', 0.1)); // a picture on the wall
    } else if (church) {
      for (let k = 0; k < Math.floor(d / 1.6) - 2; k++) for (const sd of [-1, 1]) { box(w * 0.32, 0.08, 0.4, cx + sd * w * 0.22, fy + 0.45, W.y0 + 2 + k * 1.6, furnM); box(w * 0.32, 0.5, 0.06, cx + sd * w * 0.22, fy + 0.7, W.y0 + 2.2 + k * 1.6, furnM); }
      box(1.6, 1.0, 0.8, cx, fy + 0.5, W.y1 - 1.4, mat('#cfc6b0'));
    } else {
      for (let k = 0; k < 6; k++) box(1.1, 0.55, 0.55, W.x0 + 1 + (k % 2) * 1.2, fy + 0.28 + Math.floor(k / 2) * 0.55, W.y1 - 1, mat('#b59a52', 0.1));
      box(2.2, 1.2, 1.0, W.x1 - 1.6, fy + 0.6, cz, mat('#8a6a3a', 0.08));
    }
    const gm = this.mergeGroup(g); gm.visible = false; grp.add(gm); return gm;
  },
  // the frame-rate governor: whatever preset was chosen, a device that cannot keep up sheds the costliest work, step by step
  shed(ui) {
    const st = this.shedStep = (this.shedStep || 0) + 1, sun = this.sun;
    if (st === 1 && this.post) { if (this.post.dispose) this.post.dispose(); this.post = null; this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.shadowDirty(); this.resize(); }
    else if (st <= 2 && this.grass) { this.grass.im.visible = false; this.scene.remove(this.grass.im); this.grass = null; this.shedStep = 2; }
    else if (st <= 3) { this.shedStep = 3; this.halfShadow = true; this.q.lod = Math.min(this.q.lod || 520, 240); this.tlX = -1e9; if (this.treeChunks) for (const c of this.treeChunks) for (const im of c.near) im.castShadow = false;
      if (sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } }
    else if (st <= 4) { this.shedStep = 4; this.floorK = 0.5; }
    else { this.shedStep = 5; return; }
    if (!this.shedSaid && ui && ui.flashMsg) { this.shedSaid = true; ui.flashMsg('Frame rate low: easing off the graphics. The Mobile setting is built for phones.'); }
  },
  shadowDirty() { this.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); },
  resize() {
    // phones: their screens are dense enough that 1.4x (1.1x at eye level, where the whole horizon is drawn) looks sharp and costs half the pixels
    const coarse = this.coarse !== undefined ? this.coarse : (this.coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches));
    const cap = coarse ? Math.min(this.q.pr, this.pmCam ? 1.1 : 1.4) : this.q.pr;
    const d = Math.min(cap, window.devicePixelRatio || 1) * (this.rscale || 1); this.dpr = d; this.pmc = !!this.pmCam;
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    this.gl.setPixelRatio(d); this.gl.setSize(W, H, false);
    this.camera.aspect = W / H; this.camera.updateProjectionMatrix();
    const od = Math.min(2, window.devicePixelRatio || 1); this.odpr = od;
    this.ov.width = W * od; this.ov.height = H * od;
    if (this.post) this.post.setSize(Math.round(W * d), Math.round(H * d));
  },
  // ---------- per-frame ----------
  detectEvents(dt) {
    const g = this.g, S = this.seen, fx = this.fxs;
    for (const f of g.fx) { if (S.has(f)) continue; S.add(f);
      if (f.type === 'boom') { fx.explosion(f.x, f.y, f.r, f.r > 9); const cr = f.small ? f.r * 0.12 : f.r * 0.3; if (cr >= 0.6 && this.addCrater) this.addCrater(f.x, f.y, cr); }
      else if (f.type === 'trench') { if (this.drawTrench) this.drawTrench(f.tr); }
      else if (f.type === 'bridge') { if (this.dropBridge) this.dropBridge(f.x, f.y); }
      else if (f.type === 'bhit') { if (this.bDamage) this.bDamage(f.b, f.x, f.y, f.dmg); }
      else if (f.type === 'bimpact') { const r = fx.impact(f.x, f.y, f.big, f.a, f.veh, f.z); if (r && f.tracer && Math.random() < 0.45) this.ricochet(f.x, f.y, (f.z || 0) + this.hAt(f.x, f.y), f.a); }
      else if (f.type === 'flash') fx.muzzle(f.x, f.y, this.hAt(f.x, f.y) + 2.1, f.a, f.s);
      else if (f.type === 'spark') { const h = this.hAt(f.x, f.y) + 1.4; for (let i = 0; i < (f.big ? 22 : 10); i++) { const a = Math.random() * TAU, sp = rand(6, 18); fx.spawn({ sys: 'fire', x: f.x, y: f.y, z: h, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(2, 10), grav: 20, drag: 1, life: rand(0.2, 0.6), s0: 0.45, s1: 0.1, frame: 0, col: [1, 0.8, 0.45], a0: 2 }); } fx.spawn({ sys: 'fire', x: f.x, y: f.y, z: h, life: 0.1, s0: f.big ? 5 : 3, s1: 6, frame: 0, col: [1, 0.85, 0.6], a0: 2 }); if (f.big) for (let i = 0; i < 6; i++) fx.spawn({ sys: 'smoke', x: f.x, y: f.y, z: h, vz: rand(1, 3), vx: rand(-2, 2), vy: rand(-2, 2), drag: 1.5, life: 3, s0: 1, s1: 4, frame: i % 4, col: [0.18, 0.17, 0.15], a0: 0.7 }); this.light(f.x, h, f.y, 20, 1, 0.8, 0.5, 0.15, 25); }
    }
    for (const t of g.tracers) { if (S.has(t)) continue; S.add(t); const big = t.type === 'autocannon'; const tx = t.x1 + rand(-0.8, 0.8), ty = t.y1 + rand(-0.8, 0.8); const ang = Math.atan2(t.y1 - t.y0, t.x1 - t.x0); fx.later(t.life * 0.62, () => fx.impact(tx, ty, big, ang)); }
    this.bulletFx(dt);
  },
  // ---------- rounds in flight (visual only) ----------
  bulletFx(dt) {
    const g = this.g, fp = this.fpv, C = this.cracked || (this.cracked = new WeakSet());
    for (const q of this.ricos || []) q.t += dt; if (this.ricos) this.ricos = this.ricos.filter(q => q.t < q.T);
    if (!fp || !g.onSound) return;
    // a round passing within a few metres of his head: the snap of the shock wave, whichever side fired it
    let n = 0;
    for (const b of g.bullets) {
      if (b.mine || C.has(b) || b.t <= 0) continue;
      const dx = b.x1 - b.x0, dy = b.y1 - b.y0, L2 = dx * dx + dy * dy || 1, u = ((fp.x - b.x0) * dx + (fp.y - b.y0) * dy) / L2;
      if (u < 0.02 || u > 1.05) { if (u > 1.05) C.add(b); continue; }
      if (b.t / b.T < Math.min(1, u)) continue; C.add(b);
      const px = b.x0 + dx * u, py = b.y0 + dy * u, gz = this.hAt(px, py) + lerp(b.z0, b.z1, u), miss = Math.hypot(px - fp.x, py - fp.y, (gz - fp.z) * 0.8);
      if (miss < 6 && n++ < 3) { g.onSound('crack', fp.x, fp.y, true); if (miss < 2.2) this.shake = Math.min(1.5, (this.shake || 0) + 0.12); }
    }
  },
  ricochet(x, y, z, a) {
    const sp = rand(220, 420), up = rand(0.15, 0.7), aa = a + rand(-0.9, 0.9);
    (this.ricos || (this.ricos = [])).push({ x, y, z: z + 0.1, vx: Math.cos(aa) * sp * (1 - up * 0.5), vy: Math.sin(aa) * sp * (1 - up * 0.5), vz: sp * up, t: 0, T: rand(0.25, 0.7) });
    if (this.fpv && this.g.onSound && Math.hypot(x - this.fpv.x, y - this.fpv.y) < 120 && Math.random() < 0.6) this.g.onSound('zing', x, y, true);
  },
  // the cloud a gun leaves: a quick jet out of the muzzle, then a slow grey puff that hangs and drifts with the
  // wind; a machine gun firing long bursts builds a haze over its position that gives it away
  gunSmoke(x, y, z, a, k, st) {
    const now = this.realT || 0; st.gs = Math.max(0, (st.gs || 0) - (now - (st.gsT || now)) * 0.6) + 1; st.gsT = now;
    const heavy = Math.min(1, st.gs / 12), ca = Math.cos(a), sa = Math.sin(a);
    this.fxs.spawn({ sys: 'smoke', x: x + ca * 0.4, y: y + sa * 0.4, z, vx: ca * rand(5, 9), vy: sa * rand(5, 9), vz: rand(0.2, 0.8), drag: 5, life: rand(0.5, 0.9), s0: 0.12, s1: 0.7 * k, frame: Math.random() * 4 | 0, col: [0.86, 0.85, 0.82], a0: 0.45 });
    this.fxs.spawn({ sys: 'smoke', x: x + ca * 0.9, y: y + sa * 0.9, z, vx: ca * rand(0.8, 1.6), vy: sa * rand(0.8, 1.6), vz: rand(0.1, 0.4), buoy: 0.12, drag: 1.4, life: rand(2.5, 4.5) * (0.8 + heavy), s0: 0.35, s1: (1.4 + heavy * 1.6) * k, frame: Math.random() * 4 | 0, col: [0.78, 0.77, 0.74], a0: 0.2 + heavy * 0.12 });
    if (Math.random() < 0.35) this.fxs.spawn({ sys: 'smoke', x: x - ca * 0.3, y: y - sa * 0.3, z: z - 0.05, vx: -sa * rand(0.5, 1.2), vy: ca * rand(0.5, 1.2), vz: 0.3, drag: 2, life: rand(1, 1.6), s0: 0.08, s1: 0.4, frame: 1, col: [0.8, 0.8, 0.78], a0: 0.25 });
  },
  drawInfantry(dt) {
    const g = this.g, pt = g.playerTeam, cw = this.crowd, A = this.tA, B = this.tB, C = this.tC, SC = SOLDIER_SCALE;
    cw.begin(); const seenIds = new Set(), goreOn = this.goreLevel() !== 'off';
    for (const sq of g.squads) for (const s of sq.soldiers) {
      if (!s.alive) continue;
      if (sq.team !== pt && !g.seenS(s, pt)) continue;
      if (this.fpv && (s.pm ? this.fpv.self === false : sq.team === pt && Math.hypot(s.x - this.fpv.x, s.y - this.fpv.y) < 1.6)) continue; // his own eyes, or a mate standing in the lens
      let st = this.anim.get(s.id);
      if (!st) { st = { ph: Math.random() * 6, mv: 0, rn: 0, aim: 0, cr: 0, pr: 0, rc: 0, face: s.face, seed: Math.random(), sc: s.kit && s.kit.hs ? s.kit.hs : 0.94 + Math.random() * 0.12, col: new THREE.Color(s.col), helm: s.helmet ? new THREE.Color(s.helmet) : this.hairCol, lf: 0, ...kitDraw(s.kit) }; this.anim.set(s.id, st); }
      seenIds.add(s.id);
      // each man's own pose, pace and stride, decided by his own head (see Squad.updateSoldier)
      const pose = s.pose || 'stand', run = s.moving && s.run && pose !== 'prone', crawl = s.moving && pose === 'prone', k = Math.min(1, dt * 7);
      st.mv += ((s.moving && !run ? 1 : 0) - st.mv) * k; st.rn += ((run ? 1 : 0) - st.rn) * k;
      st.ph += dt * (s.moving ? Math.max(2.4, (s.vel || 3.4) * 2.2) * (crawl ? 2.4 : 1) : 0);
      const engaged = s.target || (sq.targets.length && sq.targets[0].d < 450);
      const aimT = s.pm ? (s.run ? 0 : 1) : s.cower ? 0 : (!s.moving && engaged) ? 1 : (s.moving && sq.mode === 'amove') ? 0.7 : (!s.moving && s.p && s.kneeler && !engaged) ? 0.15 : 0;
      st.aim += (aimT - st.aim) * Math.min(1, dt * (3 + 4 * (1 - (s.react || 0.5))));
      st.pr += ((pose === 'prone' ? 1 : 0) - st.pr) * Math.min(1, dt * (crawl ? 4 : 3.2)); st.cr += ((pose === 'crouch' ? (s.moving ? 0.5 : 1) : 0) * (1 - st.pr) - st.cr) * Math.min(1, dt * 5);
      st.rc = s.flash > 0 ? 1 : Math.max(0, st.rc - dt * 9);
      if (dt > 0) st.face += angDiff(st.face, s.face) * Math.min(1, dt * 9);
      const h = this.standAt(s.x, s.y);
      if (this.dripLiving) this.dripLiving(s, st, dt);
      const hitAge = g.time - s.hitT, stAge = g.time - (s.startleT || -9), flinch = Math.max(hitAge >= 0 && hitAge < 0.35 ? 1 - hitAge / 0.35 : 0, stAge >= 0 && stAge < 0.3 ? (1 - stAge / 0.3) * 0.6 : 0);
      A[0] = st.ph; A[1] = st.mv; A[2] = st.rn; A[3] = st.aim * (1 - flinch * 0.6); B[0] = st.cr; B[1] = st.pr; B[2] = flinch * 0.12; B[3] = Math.max(st.rc, flinch); C[0] = 1; C[1] = st.seed; C[2] = 1; C[3] = goreOn ? clamp((100 - s.hp) / 85, 0, 1) * 0.99 + (s.hp < 100 ? woundCode(s.p) : 0) : 0;
      const sc = SC * st.sc, wt = s.w.type;
      cw.push('body', s.x, h, s.y, st.face, sc, A, B, C, st.col, st.helm, st.K);
      if (this.fpv && this.fpv.solo) { /* his own eyes only: no silhouettes through walls */ }
      else if (sq.team === pt && this.xrayOn !== false && !(this.fpv && Math.hypot(s.x - this.fpv.x, s.y - this.fpv.y) < 12)) cw.pushX(s.x, h, s.y, st.face, sc, A, B, C, st.col, st.helm, st.K);
      else if (sq.team !== pt && this.xrayOn !== false && cw.pushXE) cw.pushXE(s.x, h, s.y, st.face, sc, A, B, C, st.col, st.helm, st.K);
      cw.push(st.gun, s.x, h, s.y, st.face, sc, A, B, C, st.col, st.helm, st.K);
      if (s.at && st.atk) cw.push(st.atk, s.x, h, s.y, st.face, sc, A, B, C, st.col, st.helm, st.K);
      if (s.role === 'Squad leader') cw.push('radio', s.x, h, s.y, st.face, sc, A, B, C, st.col, st.helm, st.K);
      if (wt === 'mortar') cw.push('mortar', s.x, h, s.y, st.face, sc, A, B, C, st.col, st.helm, st.K);
      if (s.flash > 0) { // muzzle flash at the gun's muzzle, following the pose
        const ht = lerp(lerp(lerp(1.88, 1.6, 1 - st.aim), 1.32, st.cr), 0.42, st.pr) * sc, reach = lerp(0.95, 1.6, st.pr) * sc;
        const mx = s.x + Math.cos(st.face) * reach, my = s.y + Math.sin(st.face) * reach;
        this.fireB.add(mx, my, h + ht, (wt === 'mg' ? 1.1 : 0.75) * (0.8 + Math.random() * 0.45), Math.random() * 6, 3, 2.2, 1.6, 0.9, 1);
        if (((s.rounds || 0) !== (st.rn || 0) || s.flash > (st.fl0 || 0) + 0.01) && this.ejectBrass && dt > 0) { st.rn = s.rounds || 0; if (!s.at && wt !== 'mortar') this.ejectBrass(s.x + Math.cos(st.face) * 0.3, s.y + Math.sin(st.face) * 0.3, h + ht - 0.1, st.face, wt === 'mg'); this.gunSmoke(mx, my, h + ht, st.face, wt === 'mg' ? 1.25 : 1, st); }
        if (st.lf <= 0) { st.lf = 0.06; if (s.at && s.flash > 0.1) { for (let i = 0; i < 10; i++) this.fxs.spawn({ sys: 'smoke', x: s.x - Math.cos(st.face) * 1.5, y: s.y - Math.sin(st.face) * 1.5, z: h + ht, vx: -Math.cos(st.face + rand(-0.4, 0.4)) * rand(4, 10), vy: -Math.sin(st.face + rand(-0.4, 0.4)) * rand(4, 10), drag: 2, life: rand(1.5, 3), s0: 0.8, s1: 4, frame: i % 4, col: [0.75, 0.72, 0.66], a0: 0.6 }); this.light(mx, h + ht, my, 18, 1, 0.75, 0.4, 0.12, 20); } else if (Math.random() < 0.5) this.fxs.spawn({ sys: 'smoke', x: mx, y: my, z: h + ht, vz: 0.5, life: 0.9, s0: 0.25, s1: 1.1, frame: 2, col: [0.8, 0.78, 0.72], a0: 0.35 }); }
      }
      st.lf -= dt; st.fl0 = s.flash;
    }
    for (const b of g.bodies) {
      let st = this.anim.get(b); if (!st) { st = { seed: Math.random(), col: new THREE.Color(b.c).multiplyScalar(0.85), helm: b.h ? new THREE.Color(b.h) : this.hairCol, ...kitDraw(b.s && b.s.kit) }; this.anim.set(b, st); this.bodyInit(b, st); }
      if (b.evac) st.gone = true;
      if (st.gone) continue;
      const age = g.time - (b.t !== undefined ? b.t : -99);
      if (st.stagger && age < st.stagger && !st.rag) { // a few stumbling steps before the legs go
        const a0 = b.s && this.anim.get(b.s.id), f = a0 ? a0.face : b.a, kk = age / st.stagger;
        if (st.sx === undefined) { st.sx = b.x; st.sy = b.y; }
        st.x0 = st.sx + Math.cos(f) * age * 1.1; st.y0 = st.sy + Math.sin(f) * age * 1.1;
        A[0] = (a0 ? a0.ph : 0) + age * 6; A[1] = 0.5 * (1 - kk); A[2] = 0; A[3] = 0; B[0] = kk * 0.75; B[1] = 0; B[2] = 0.1; B[3] = 1 - kk; C[0] = 1; C[1] = st.seed; C[2] = 1; C[3] = st.blood * 0.5 + (SITE_CODE[b.site] || 0) * 128;
        if (a0) { A[0] = a0.ph + age * 6; a0.ph = A[0]; a0.mv = A[1]; a0.cr = B[0]; a0.aim = 0; a0.pr = 0; a0.rn = 0; a0.rc = 0; }
        const h = this.hAt(st.x0, st.y0), sc = SC * (a0 ? a0.sc : 1);
        cw.push('body', st.x0, h, st.y0, f, sc, A, B, C, st.col, st.helm, st.K);
        if (!b.civ) cw.push(st.gun, st.x0, h, st.y0, f, sc, A, B, C, st.col, st.helm, st.K);
        if (b.at && st.atk) cw.push(st.atk, st.x0, h, st.y0, f, sc, A, B, C, st.col, st.helm, st.K);
        continue;
      }
      if (!st.rag) this.makeRagdoll(b, st);
      this.drawRagdoll(b, st, dt);
    }
    if (this.drawCivilians) this.drawCivilians(dt, cw, A, B, C, SC);
    cw.end();
    if (Math.random() < 0.01) for (const k of this.anim.keys()) if (typeof k === 'number' && !seenIds.has(k)) { const alive = g.squads.some(sq => sq.soldiers.some(s => s.id === k && s.alive)); if (!alive) this.anim.delete(k); }
  },
  draw(ui, dt = 0.016) {
    const g = this.g, pt = g.playerTeam, sdt = ui.paused || g.over ? 0 : dt * ui.speed;
    this.time += sdt; this.uTime.value = this.time; this.realT = (this.realT || 0) + dt;
    if (dt > 0.001 && dt < 0.25) { // dynamic resolution: drop render scale when frames run long, raise it when there is headroom
      this.ftAvg += (dt * 1000 - this.ftAvg) * 0.05; this.rsT -= dt;
      if (this.rsT <= 0 && this.autoRes !== false) {
        const prev = this.rscale;
        const tgt = 1000 / Math.min(this.fpsCap || 60, this.q.fps || 60);
        // when frames run long, shed the costly effects first and keep the picture sharp; only then lower resolution
        // on a phone the screen runs at 60 Hz: an average much over 16.7 ms means frames are being dropped, so react early,
        // and wait longer before sharpening again so it does not see-saw
        const mob = this.q.mobile, slow = this.ftAvg > (mob ? 19.5 : Math.max(22, tgt * 1.25)), fast = this.ftAvg < (mob ? 17.6 : Math.max(14, tgt * 0.9)) && (!mob || this.realT - (this.lastDown || -99) > 8);
        if (slow && mob) this.lastDown = this.realT;
        if (slow && this.post && this.q.ao && !this.post.aoOff) { this.post.aoOff = true; this.rsT = 2.5; }
        // badly behind (under ~25 fps): drop bloom, grass and tree shadows straight away, before blurring the picture
        else if (slow && this.ftAvg > 40 && (this.shedStep || 0) < 3 && this.realT > 4) { this.shed(ui); this.rsT = 2; }
        else if (slow && this.gl.shadowMap.type === THREE.PCFSoftShadowMap) { this.gl.shadowMap.type = THREE.PCFShadowMap; this.shadowDirty(); this.rsT = 2.5; }
        else {
          const floor = this.floorK || (this.coarse ? 0.6 : this.q.minScale || 0.75);
          // already as soft as allowed and still dropping frames: give up an effect instead, one at a time
          if (slow && this.rscale <= floor + 1e-6) { this.slowN = (this.slowN || 0) + 1; if (this.slowN >= 3 && this.realT > 6) { this.slowN = 0; this.shed(ui); } }
          else if (!slow) this.slowN = 0;
          if (slow) this.rscale = Math.max(floor, this.rscale - (this.ftAvg > 33 ? 0.1 : 0.05));
          else if (fast && this.rscale < 1) this.rscale = Math.min(1, this.rscale + 0.05);
          else if (fast && this.post && this.post.aoOff && this.ftAvg < 11) this.post.aoOff = false;
          if (this.rscale !== prev) { this.resize(); this.rsT = 2.5; } else this.rsT = 1;
        }
      }
    }
    if (this.pmc !== !!this.pmCam) this.resize();
    // eye level on a phone: the far forest is lost in haze anyway, so stop drawing it; shadows refresh every other frame
    this.updateTreeLod();
    if ((this.coarse && (this.fpv || this.q.mobile)) || this.halfShadow) { this.gl.shadowMap.autoUpdate = false; this.shF = (this.shF || 0) + 1; this.gl.shadowMap.needsUpdate = this.shF % 2 === 0; } else if (!this.gl.shadowMap.autoUpdate) this.gl.shadowMap.autoUpdate = true;
    if (this.post && this.coarse) { const off = !!this.fpv; if (this.post.fpAo !== off) { this.post.fpAo = off; if (off) { this.post.aoPrev = this.post.aoOff; this.post.aoOff = true; } else this.post.aoOff = this.post.aoPrev; } }
    this.updateCamera(dt);
    this.updateSeeThrough(dt);
    this.bakeDecals();
    this.texT -= dt; if (this.texDirty && this.texT <= 0) { this.terrTex.needsUpdate = true; this.texDirty = false; this.texT = 0.8; }
    if (this.grass) this.grass.update(this.cam, this.dist);
    if (this.waterMat && this.waterMat.normalMap) { this.waterMat.normalMap.offset.set(this.time * 0.004, -this.time * 0.035); }
    this.goreUpdate(sdt);
    if (this.destrUpdate) this.destrUpdate(sdt, dt);
    this.detectEvents(sdt);
    this.fxs.update(sdt);
    this.drawInfantry(sdt);
    this.updateAir(sdt);
    if (this.updateWeather) this.updateWeather(sdt, dt);
    // vehicles
    const live = new Set();
    for (const v of g.vehicles) {
      let grp = this.vehMeshes.get(v.id);
      if (!grp) { grp = this.makeVehicle(v, false); this.vehMeshes.set(v.id, grp); }
      live.add(v.id);
      const vis = v.team === pt || g.seenU(v, pt); grp.visible = vis;
      this.placeVehicle(grp, v, v.recoil, sdt);
      const u = grp.userData, sp = v.speed || 0;
      if (vis && sdt > 0) {
        const ca = Math.cos(v.hd), sa = Math.sin(v.hd), L = v.def.len, t = this.m.typeAt(v.x, v.y), h = this.hAt(v.x, v.y);
        if (sp > 1.2 && t !== T.ROAD && t !== T.WATER && Math.random() < sdt * sp * 0.9) for (const s of [-1, 1]) this.fxs.spawn({ sys: 'smoke', x: v.x - ca * L * 0.5 - sa * s * v.def.wid * 0.4, y: v.y - sa * L * 0.5 + ca * s * v.def.wid * 0.4, z: h + 0.6, vx: -ca * sp * 0.25 + rand(-0.5, 0.5), vy: -sa * sp * 0.25 + rand(-0.5, 0.5), vz: rand(0.5, 1.5), drag: 1.2, life: rand(2.2, 3.6), s0: 1.2, s1: rand(4, 6.5), frame: Math.random() * 4 | 0, col: [0.6, 0.52, 0.4], a0: 0.32, buoy: 0.1 });
        if (Math.random() < sdt * (sp > 0.5 ? 6 : 2.5)) { const e = u.exh; this.fxs.spawn({ sys: 'smoke', x: v.x + ca * e[0] - sa * e[2], y: v.y + sa * e[0] + ca * e[2], z: h + e[1], vx: -ca * 1.2, vy: -sa * 1.2, vz: 1.2, drag: 1, life: rand(1.2, 2.2), s0: 0.4, s1: sp > 0.5 ? 2.4 : 1.4, frame: 1, col: [0.2, 0.19, 0.18], a0: sp > 0.5 ? 0.45 : 0.25 }); }
        if (v.def.move === 'track' && sp > 0.8) { u.trackT -= sdt; if (u.trackT <= 0) { u.trackT = 0.35; const c = this.tctx; c.save(); c.strokeStyle = 'rgba(52,42,28,.22)'; c.lineWidth = v.def.wid * 0.2 * PXT; c.lineCap = 'butt'; for (const s of [-1, 1]) { const ox = -sa * s * v.def.wid * 0.39, oy = ca * s * v.def.wid * 0.39; c.beginPath(); c.moveTo((v.x + ox) * PXT, (v.y + oy) * PXT); c.lineTo((v.x + ox - ca * sp * 0.4) * PXT, (v.y + oy - sa * sp * 0.4) * PXT); c.stroke(); } c.restore(); this.texDirty = true; } }
      }
    }
    for (const [id, grp] of this.vehMeshes) if (!live.has(id)) { this.scene.remove(grp); this.vehMeshes.delete(id); }
    for (const w of g.wrecks) {
      let grp = this.wreckMeshes.get(w);
      if (!grp) { grp = this.makeVehicle(w, true); this.placeVehicle(grp, w, 0); this.wreckMeshes.set(w, grp); grp.userData.tur0 = grp.userData.tur.position.clone(); grp.userData.spin = rand(-4, 4); grp.userData.side = rand(-1, 1); }
      const u = grp.userData, age = w.born !== undefined ? g.time - w.born : 99, h = this.hAt(w.x, w.y);
      if (w.pop && age < 3) { const t = Math.min(age, 1.25), z = 13 * t - 10.4 * t * t; u.tur.position.set(u.tur0.x - t * 1.4, u.tur0.y + Math.max(z, age > 1.25 ? -u.turY + 0.5 : z), u.tur0.z + u.side * t * 1.6); if (age < 1.25) { u.tur.rotation.x = u.spin * t; u.tur.rotation.z = u.spin * 0.5 * t; } if (age < 0.4) for (let i = 0; i < 3; i++) this.fireB.add(w.x, w.y, h + 2 + age * 20, 5 + age * 8, Math.random() * 6, 1, 3, 1.6, 0.5, 1 - age * 2); }
      if (w.t < 90 && sdt > 0) { const fade = 1 - w.t / 90, hot = w.t < 20 ? 1 : fade;
        for (let i = 0; i < 2; i++) this.fireB.add(w.x + rand(-0.8, 0.8), w.y + rand(-0.8, 0.8), h + 2 + Math.random() * 1.5, (2 + Math.random() * 2) * hot, Math.random() * 6, 1, 2.2, 1.0, 0.35, 0.8 * fade);
        if (Math.random() < sdt * 14 * fade) this.fxs.spawn({ sys: 'fire', x: w.x + rand(-1, 1), y: w.y + rand(-1, 1), z: h + 2, vz: rand(2, 5), vx: rand(-1, 1), vy: rand(-1, 1), life: rand(0.5, 1.2), s0: rand(1.5, 2.5) * hot, s1: 0.4, frame: 1, col: [1, 0.5, 0.2], a0: 1.2, fire: true });
        if (Math.random() < sdt * 9 * fade) this.fxs.spawn({ sys: 'smoke', x: w.x + rand(-1, 1), y: w.y + rand(-1, 1), z: h + 3, vz: rand(2.5, 4.5), drag: 0.25, life: rand(7, 12), s0: 2.2, s1: rand(9, 14), frame: Math.random() * 4 | 0, col: [0.07, 0.065, 0.06], col1: [0.32, 0.31, 0.3], a0: 0.8, buoy: 0.15 });
        if (Math.random() < sdt * 3) this.light(w.x, h + 3, w.y, 14 * hot, 1, 0.5, 0.2, 0.5, 22); }
    }
    // flags
    this.flagObjs.forEach((o, i) => {
      const f = this.m.flags[i];
      o.mat.color.set(f.owner === pt ? '#4f86c6' : f.owner === -1 ? '#ddd6bd' : '#c0453a');
      const p = o.cloth.geometry.attributes.position, b = o.base;
      for (let k = 0; k < p.count; k++) { const x = b[k * 3], y = b[k * 3 + 1]; p.setZ(k, (Math.sin(x * 2.2 - this.realT * 5 + i) * 0.22 + Math.sin(x * 4 + y * 3 - this.realT * 7) * 0.06) * x / 2.8); }
      p.needsUpdate = true; o.cloth.geometry.computeVertexNormals();
    });
    // chimney smoke from intact houses near the camera
    if (sdt > 0) for (const c of this.chimneys) { if (this.m.buildings[c.b].dead) continue; if (Math.abs(c.x - this.cam.x) > 350 || Math.abs(c.y - this.cam.y) > 350) continue; if (Math.random() < sdt * 1.3) this.fxs.spawn({ sys: 'smoke', x: c.x, y: c.y, z: c.z, vz: 1.2, drag: 0.3, life: rand(6, 9), s0: 0.6, s1: rand(4, 6), frame: Math.random() * 4 | 0, col: [0.7, 0.68, 0.64], a0: 0.32, buoy: 0.2 }); }
    // sim smoke (gameplay smoke, muzzle smoke, burning wrecks)
    for (const s of g.smoke) {
      if (s._f === undefined) { s._f = Math.random() * 4 | 0; s._r = Math.random() * 6; }
      const k = s.t / s.life, r = (s.r + s.g * k * 3) * 2.4, z = this.hAt(s.x, s.y) + 1 + k * (s.c < 80 ? 14 : 7) + r * 0.25, c = s.c / 255;
      this.smokeB.add(s.x, s.y, z, r, s._r + k * 0.6, s._f, c * 0.92 + 0.04, c * 0.9 + 0.04, c * 0.86 + 0.04, Math.min(1, k * 6) * (1 - k) * (s.c < 80 ? 0.8 : 0.5));
    }
    // projectiles
    for (const p of g.proj) {
      const k = p.t / p.T, x = lerp(p.x0, p.x1, k), y = lerp(p.y0, p.y1, k);
      const arc = p.kind === 'mortar' ? Math.sin(k * Math.PI) * 60 : p.kind === 'grenade' ? Math.sin(k * Math.PI) * 6 : 0;
      const h = lerp(this.hAt(p.x0, p.y0), this.hAt(p.x1, p.y1), k) + 1.6 + arc;
      if (p.kind === 'rocket') { this.fireB.add(x, y, h, 1.6, Math.random() * 6, 0, 3, 2, 1, 1); this.fireB.add(x, y, h, 0.8, Math.random() * 6, 3, 3, 2.6, 1.5, 1); }
      else if (p.kind === 'shell') this.fireB.add(x, y, h, 1.1, 0, 0, 3, 2.4, 1.4, 1);
      else if (p.kind === 'mortar' && k > 0.85) this.fireB.add(x, y, h, 0.5, 0, 0, 0.6, 0.5, 0.4, 0.6);
    }
    // debris chunks
    { const D = this.fxs.debris, im = this.debrisIM, M4 = this.tmpM || (this.tmpM = new THREE.Matrix4()), E = this.tmpE || (this.tmpE = new THREE.Euler()), Q = this.tmpQ || (this.tmpQ = new THREE.Quaternion()), V = this.tmpV || (this.tmpV = new THREE.Vector3()), S = this.tmpS || (this.tmpS = new THREE.Vector3()), Cc = this.tmpC || (this.tmpC = new THREE.Color());
      let n = 0; for (const d of D) { if (n >= 900) break; Q.setFromEuler(E.set(d.rx, d.ry, 0)); const fade = d.t > d.life - 1 ? d.life - d.t : 1; S.set(d.s * fade, d.s * 0.7 * fade, d.s * fade); V.set(d.x, d.z, d.y); im.setMatrixAt(n, M4.compose(V, Q, S)); im.setColorAt(n, Cc.set(d.col || (d.dark ? '#3a3128' : '#6a5e4c'))); n++; }
      im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    this.fxs.draw(this.fireB, this.smokeB);
    // tracers: HDR streaks so bloom picks them up
    const LP = this.lines.geometry.attributes.position.array, LC = this.lines.geometry.attributes.color.array; let ln = 0;
    for (const b of g.bullets) {
      if (ln >= 2990) break; if (b.t >= b.T) continue;
      if (!b.tracer) continue;
      const big = b.kind === 'autocannon', hv = b.kind === 'hmg', tail = big ? 14 : hv ? 11 : 8, D = Math.max(1, Math.hypot(b.x1 - b.x0, b.y1 - b.y0));
      const k = b.t / b.T, k0 = Math.max(0, k - tail / D), g0 = this.hAt(b.x0, b.y0), g1 = this.hAt(b.x1, b.y1), sag = tt => 4.9 * tt * (b.T - tt);
      const zA = lerp(g0 + b.z0, g1 + b.z1, k0) + sag(k0 * b.T), zB = lerp(g0 + b.z0, g1 + b.z1, k) + sag(b.t), i = ln * 6;
      LP[i] = lerp(b.x0, b.x1, k0); LP[i + 1] = zA; LP[i + 2] = lerp(b.y0, b.y1, k0);
      LP[i + 3] = lerp(b.x0, b.x1, k); LP[i + 4] = zB; LP[i + 5] = lerp(b.y0, b.y1, k);
      // Yugoslav and Warsaw Pact tracer burned red-orange; a hot core, fading toward the tail
      const hot = (this.post ? 2.6 : 1.3) * (big ? 1.3 : 1), cr = hot, cg = (big ? 0.3 : 0.22) * hot, cb = 0.06 * hot;
      LC[i] = cr * 0.08; LC[i + 1] = cg * 0.05; LC[i + 2] = cb * 0.05; LC[i + 3] = cr; LC[i + 4] = cg; LC[i + 5] = cb;
      this.fireB.add(LP[i + 3], LP[i + 5], LP[i + 4], big ? 0.7 : 0.32, 0, 0, 2.2, 0.75, 0.3, 1);
      ln++;
    }
    for (const q of this.ricos || []) {
      if (ln >= 2990) break; const k = q.t / q.T; if (k >= 1) continue; const i = ln * 6, x = q.x + q.vx * q.t, y = q.y + q.vy * q.t, z = q.z + q.vz * q.t - 4.9 * q.t * q.t, L = 0.03;
      LP[i] = x - q.vx * L; LP[i + 1] = z - q.vz * L; LP[i + 2] = y - q.vy * L; LP[i + 3] = x; LP[i + 4] = z; LP[i + 5] = y;
      const hot = (this.post ? 4 : 1.2) * (1 - k); LC[i] = 0; LC[i + 1] = 0; LC[i + 2] = 0; LC[i + 3] = hot; LC[i + 4] = hot * 0.36; LC[i + 5] = hot * 0.1; ln++;
    }
    this.lines.geometry.setDrawRange(0, ln * 2); this.lines.geometry.attributes.position.needsUpdate = true; this.lines.geometry.attributes.color.needsUpdate = true;
    this.fireB.flush(); this.smokeB.flush();
    this.updateLights(dt); this.flash *= Math.exp(-dt * 7);
    const ov = this.vmFrame ? this.vmFrame(dt, ui) : null; // his own rifle and hands, drawn over the world
    if (this.post) this.post.render(this.scene, this.camera, { exposure: 0.78 * (this.hourEx || 0.92) / 0.92, time: this.realT, aoRadius: clamp(this.dist * 0.012, 1.4, 7), flash: this.flash, overlay: ov });
    else { this.gl.render(this.scene, this.camera); if (ov) { const gl = this.gl; gl.autoClear = false; gl.clearDepth(); gl.render(ov.scene, ov.camera); gl.autoClear = true; } }
    this.drawOverlay(ui); this.drawDossierMark(ui);
  },
});
