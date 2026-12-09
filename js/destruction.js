'use strict';
// ---------- destruction: craters cut into the ground, layered explosions, gunfire detail, buildings that break apart ----------
// Everything here is visual. Gameplay (cover, pathing, building hp) is decided in game.js / map.js.

const WALL_HEX = { cream: '#d9cfb3', white: '#e2ded2', yellow: '#d8c48f', pink: '#d4b2a0', brick: '#a6553a', wood: '#6b5641', church: '#ebe6da' };

function mergeColored(list) { // [{g, c: THREE.Color}] -> one geometry with vertex colours
  const pos = [], nor = [], col = [], idx = []; let off = 0;
  for (const { g, c } of list) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); const k = 0.85 + Math.random() * 0.3; col.push(c.r * k, c.g * k, c.b * k); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
function jaggedPoly(ctx, X, Y, rx, ry, n, j) { ctx.beginPath(); for (let i = 0; i < n; i++) { const a = i / n * TAU + Math.random() * 0.3, k = 1 - j + Math.random() * j * 1.6; const px = X + Math.cos(a) * rx * k, py = Y + Math.sin(a) * ry * k; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); }

Object.assign(Renderer.prototype, {
  // ===== terrain height that matches the triangulated mesh, plus craters =====
  hBase(x, y) {
    const gw = this.m.gw, fx = clamp(x / CS, 0, gw - 0.001), fy = clamp(y / CS, 0, this.m.gh - 0.001);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, hc = this.hc, k = j * (gw + 1) + i;
    const a = hc[k], b = hc[k + 1], c = hc[k + gw + 1], d = hc[k + gw + 2];
    return u + v < 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d);
  },
  hAt(x, y) {
    const h = this.hBase(x, y); if (!this.crSlot) return h;
    const s = this.crSlot[(clamp(y / CS, 0, this.m.gh - 0.001) | 0) * this.m.gw + (clamp(x / CS, 0, this.m.gw - 0.001) | 0)];
    return s < 0 ? h : h + this.crDelta(this.crCells[s], x, y);
  },
  crProfile(c, x, y) {
    const dx = x - c.x, dy = y - c.y, d2 = dx * dx + dy * dy, Rm = c.R * 2.4; if (d2 > Rm * Rm) return 0;
    const a = Math.atan2(dy, dx), w = 1 + 0.13 * Math.sin(a * 3 + c.sd) + 0.07 * Math.sin(a * 7 + c.sd * 2.1);
    const s = Math.sqrt(d2) / (c.R * w); let z = 0;
    if (s < 1) z = -c.D * Math.pow(1 - s * s, 1.25);
    const e = (s - 1) / 0.32; z += c.H * Math.exp(-e * e) * (1 + 0.35 * Math.sin(a * 11 + c.sd * 3));
    return z;
  },
  crDelta(cell, x, y) { let z = 0; for (const c of cell.cr) z += this.crProfile(c, x, y); return Math.max(z, -cell.maxD); },
  crBare(x, y) { if (!this.crSlot || !this.m.inside(x, y)) return false; const s = this.crSlot[this.m.idx(x, y)]; return s >= 0 && Math.abs(this.crDelta(this.crCells[s], x, y)) > 0.025; },
  buildDestruction() {
    const m = this.m;
    // crater patches: a cell under a crater is swapped for a 10x10 sub-grid using the same terrain material
    const SUB = 10, NV = (SUB + 1) * (SUB + 1), NI = SUB * SUB * 6, MAX = this.q.grass > 0 ? 2400 : 1200;
    Object.assign(this, { crSUB: SUB, crNV: NV, crNI: NI, crMax: MAX, crN: 0, crCells: [], crSlot: new Int32Array(m.gw * m.gh).fill(-1) });
    const g = new THREE.BufferGeometry();
    for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MAX * NV * n), n).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint32Array(MAX * NI); let o = 0;
    for (let s = 0; s < MAX; s++) { const b = s * NV; for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const a = b + j * (SUB + 1) + i, bb = a + 1, c = a + SUB + 1, d = c + 1; idx[o++] = a; idx[o++] = c; idx[o++] = bb; idx[o++] = bb; idx[o++] = c; idx[o++] = d; } }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0);
    this.crMesh = new THREE.Mesh(g, this.ground.material); this.crMesh.receiveShadow = true; this.crMesh.frustumCulled = false; this.scene.add(this.crMesh);
    this.crD0 = Infinity; this.crD1 = -1; this.gI0 = Infinity; this.gI1 = -1;
    // shock rings
    const rg = new THREE.RingGeometry(0.7, 1, 48, 1); rg.rotateX(-Math.PI / 2);
    this.shocks = []; for (let i = 0; i < 10; i++) { const mm = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: '#d8ccb4', transparent: true, opacity: 0, depthWrite: false })); mm.visible = false; mm.renderOrder = 2; this.scene.add(mm); this.shocks.push({ m: mm, t: 9, life: 1 }); }
    // spent brass
    const bg = new THREE.CylinderGeometry(0.03, 0.03, 0.11, 5); bg.rotateZ(Math.PI / 2);
    this.brassIM = new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ color: '#c9a04a', metalness: 0.85, roughness: 0.32, emissive: '#3a2a08' }), 500); this.brassIM.count = 0; this.brassIM.frustumCulled = false; this.scene.add(this.brassIM);
    this.brass = [];
    this.bFires = []; this.collapsing = []; this.bTexDirty = new Set(); this.bTexT = 0; this.grassT = 0; this.grassDirty = false;
  },
  addCrater(x, y, R) {
    const m = this.m; if (!this.crSlot || !m.inside(x, y) || this.crN >= 900) return;
    const t = m.typeAt(x, y); if (t === T.WATER || t === T.BRIDGE || t === T.BUILDING) return;
    const c = { x, y, R, D: R * 0.42, H: R * 0.16, sd: Math.random() * TAU }, Rm = R * 2.4;
    const cx0 = Math.max(0, Math.floor((x - Rm) / CS)), cx1 = Math.min(m.gw - 1, Math.floor((x + Rm) / CS)), cy0 = Math.max(0, Math.floor((y - Rm) / CS)), cy1 = Math.min(m.gh - 1, Math.floor((y + Rm) / CS));
    let need = 0; for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) if (this.crSlot[cy * m.gw + cx] < 0) need++;
    if (this.crCells.length + need > this.crMax) return; // out of patch slots: the scorch decal still marks it
    this.crN++;
    const GI = this.ground.geometry.index.array;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const ci = cy * m.gw + cx; let s = this.crSlot[ci];
      if (s < 0) { s = this.crCells.length; this.crCells.push({ ci, slot: s, cr: [], maxD: 0 }); this.crSlot[ci] = s; const k = ci * 6; for (let q = 1; q < 6; q++) GI[k + q] = GI[k]; this.gI0 = Math.min(this.gI0, k); this.gI1 = Math.max(this.gI1, k + 5); }
      const cell = this.crCells[s]; cell.cr.push(c); cell.maxD = Math.max(cell.maxD, c.D * 1.6); this.crFill(cell);
      this.crD0 = Math.min(this.crD0, s); this.crD1 = Math.max(this.crD1, s);
    }
    if (this.grass && Math.hypot(x - this.cam.x, y - this.cam.y) < 200) this.grassDirty = true;
  },
  crFill(cell) {
    const m = this.m, gw = m.gw, gh = m.gh, SUB = this.crSUB, ci = cell.ci, i0 = ci % gw, j0 = (ci / gw) | 0;
    const at = this.crMesh.geometry.attributes, P = at.position.array, N = at.normal.array, U = at.uv.array, GN = this.ground.geometry.attributes.normal.array, W1 = gw + 1;
    const n00 = (j0 * W1 + i0) * 3, n10 = n00 + 3, n01 = ((j0 + 1) * W1 + i0) * 3, n11 = n01 + 3, e = 0.12;
    let o = cell.slot * this.crNV;
    for (let j = 0; j <= SUB; j++) for (let i = 0; i <= SUB; i++, o++) {
      const u = i / SUB, v = j / SUB, x = (i0 + u) * CS, y = (j0 + v) * CS;
      const dz = this.crDelta(cell, x, y);
      P[o * 3] = x; P[o * 3 + 1] = this.hBase(x, y) + dz; P[o * 3 + 2] = y;
      let nx = lerp(lerp(GN[n00], GN[n10], u), lerp(GN[n01], GN[n11], u), v), ny = lerp(lerp(GN[n00 + 1], GN[n10 + 1], u), lerp(GN[n01 + 1], GN[n11 + 1], u), v), nz = lerp(lerp(GN[n00 + 2], GN[n10 + 2], u), lerp(GN[n01 + 2], GN[n11 + 2], u), v);
      if (dz !== 0) { const hx = (this.crDelta(cell, x + e, y) - this.crDelta(cell, x - e, y)) / (2 * e), hy = (this.crDelta(cell, x, y + e) - this.crDelta(cell, x, y - e)) / (2 * e); nx -= hx * ny; nz -= hy * ny; }
      const l = Math.hypot(nx, ny, nz) || 1; N[o * 3] = nx / l; N[o * 3 + 1] = ny / l; N[o * 3 + 2] = nz / l;
      U[o * 2] = (i0 + u) / gw; U[o * 2 + 1] = 1 - (j0 + v) / gh;
    }
  },
  crFlush() {
    if (this.crD1 >= 0) {
      const g = this.crMesh.geometry, at = g.attributes, NV = this.crNV;
      for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = at[k]; a.updateRange.offset = this.crD0 * NV * n; a.updateRange.count = (this.crD1 - this.crD0 + 1) * NV * n; a.needsUpdate = true; }
      g.setDrawRange(0, this.crCells.length * this.crNI); this.crD0 = Infinity; this.crD1 = -1;
    }
    if (this.gI1 >= 0) { const ix = this.ground.geometry.index; ix.updateRange.offset = this.gI0; ix.updateRange.count = this.gI1 - this.gI0 + 1; ix.needsUpdate = true; this.gI0 = Infinity; this.gI1 = -1; }
  },
  // ===== scorched, churned earth painted into the ground texture =====
  bakeDecals() {
    const g = this.g, c = this.tctx;
    while (this.decalN < g.decals.length) { this.paintScorch(c, g.decals[this.decalN++]); this.texDirty = true; }
    if (this.decalN > g.decals.length) this.decalN = g.decals.length;
  },
  paintScorch(c, d) {
    const X = d.x * PXT, Y = d.y * PXT, R = d.r * 1.25 * PXT, rnd = Math.random;
    c.save();
    for (let i = 0; i < 16; i++) { // ejecta rays of thrown soil
      const a = rnd() * TAU, L = R * (1.2 + rnd() * 1.1), w = R * (0.05 + rnd() * 0.1);
      c.fillStyle = `rgba(${58 + rnd() * 20 | 0},${45 + rnd() * 14 | 0},${30 + rnd() * 10 | 0},${0.1 + rnd() * 0.16})`;
      c.beginPath(); c.moveTo(X + Math.cos(a + 1.57) * w, Y + Math.sin(a + 1.57) * w); c.lineTo(X + Math.cos(a) * L, Y + Math.sin(a) * L); c.lineTo(X + Math.cos(a - 1.57) * w, Y + Math.sin(a - 1.57) * w); c.fill();
    }
    for (let k = 0; k < 3; k++) { // blackened, churned centre
      const ox = (rnd() - 0.5) * R * 0.4, oy = (rnd() - 0.5) * R * 0.4, rr = R * (0.7 + rnd() * 0.4);
      const gr = c.createRadialGradient(X + ox, Y + oy, 0, X + ox, Y + oy, rr); gr.addColorStop(0, 'rgba(22,17,12,.42)'); gr.addColorStop(0.4, 'rgba(40,31,21,.28)'); gr.addColorStop(0.75, 'rgba(62,49,33,.12)'); gr.addColorStop(1, 'rgba(70,58,40,0)');
      c.fillStyle = gr; c.beginPath(); c.arc(X + ox, Y + oy, rr, 0, TAU); c.fill();
    }
    { // the crater itself: a dark pit ringed by a lip of freshly turned, paler earth
      const cr = d.r * 0.67 * PXT, g1 = c.createRadialGradient(X, Y, cr * 0.5, X, Y, cr * 1.35);
      g1.addColorStop(0, 'rgba(118,96,68,0)'); g1.addColorStop(0.45, 'rgba(118,96,68,.38)'); g1.addColorStop(0.7, 'rgba(104,84,58,.22)'); g1.addColorStop(1, 'rgba(104,84,58,0)');
      c.fillStyle = g1; c.beginPath(); c.arc(X, Y, cr * 1.35, 0, TAU); c.fill();
      const g2 = c.createRadialGradient(X, Y, 0, X, Y, cr * 0.75); g2.addColorStop(0, 'rgba(20,15,10,.6)'); g2.addColorStop(1, 'rgba(26,20,13,0)');
      c.fillStyle = g2; c.beginPath(); c.arc(X, Y, cr * 0.75, 0, TAU); c.fill();
    }
    for (let i = 0; i < 46; i++) { // clods of fresh earth
      const a = rnd() * TAU, f = Math.pow(rnd(), 0.6), rr = R * f * 2.1, s = 0.8 + rnd() * 1.4 * (1 - f * 0.6);
      c.fillStyle = rnd() < 0.55 ? 'rgba(40,31,21,.42)' : 'rgba(112,92,66,.45)'; c.fillRect(X + Math.cos(a) * rr, Y + Math.sin(a) * rr, s, s * (0.6 + rnd() * 0.6));
    }
    c.restore();
  },
  groundPock(x, y, big) {
    const c = this.tctx, X = x * PXT, Y = y * PXT, r = big ? 2.2 : 1.1;
    c.fillStyle = 'rgba(40,31,21,.5)'; c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill();
    for (let i = 0; i < (big ? 5 : 2); i++) { c.fillStyle = 'rgba(52,41,28,.35)'; c.fillRect(X + (Math.random() - 0.5) * r * 4, Y + (Math.random() - 0.5) * r * 4, 1, 1); }
    this.texDirty = true;
  },
  shock(x, y, r, col) {
    const s = this.shocks.reduce((a, b) => (b.t / b.life > a.t / a.life ? b : a)); s.t = 0; s.life = 0.28 + r * 0.025; s.r = r; s.x = x; s.y = y;
    s.m.position.set(x, this.hAt(x, y) + 0.35, y); s.m.material.color.setRGB(col[0], col[1], col[2]); s.m.visible = true;
  },
  // ===== buildings: per-face canvases so damage is painted where it lands =====
  bFaceMat(tex) {
    const m = this.injectFog(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, alphaTest: 0.5, side: THREE.DoubleSide })), pv = m.onBeforeCompile;
    m.onBeforeCompile = sh => { pv(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (!gl_FrontFacing) gl_FragColor.rgb *= 0.18;'); };
    m.customProgramCacheKey = () => 'bdmg'; return m;
  },
  bPrep(grp) {
    const u = grp.userData; if (u.prep) return u; u.prep = true;
    const base = u.body.material, src = base.map.image, mats = [];
    u.faces = [];
    for (const fi of [0, 1, 4, 5]) {
      const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height; const ctx = cv.getContext('2d'); ctx.drawImage(src, 0, 0);
      const tex = new THREE.CanvasTexture(cv); tex.encoding = base.map.encoding; tex.anisotropy = 4;
      mats[fi] = this.bFaceMat(tex); u.faces[fi] = { cv, ctx, tex };
    }
    mats[2] = new THREE.MeshBasicMaterial({ visible: false }); mats[3] = new THREE.MeshBasicMaterial({ color: '#16130f', side: THREE.DoubleSide });
    u.body.material = mats;
    // roof: one canvas covering both slopes so holes don't repeat with the tiling
    const roof = u.roof, rm = roof.material[0], geo = roof.geometry, uv = geo.attributes.uv;
    let uMax = 0, vMax = 0; for (let k = 0; k < 12; k++) { uMax = Math.max(uMax, uv.getX(k)); vMax = Math.max(vMax, uv.getY(k)); }
    const tu = Math.max(1, Math.ceil(uMax)), tv = Math.max(1, Math.ceil(vMax)), sc = Math.min(1, 512 / (tu * 128), 512 / (tv * 256));
    const rcv = document.createElement('canvas'); rcv.width = Math.round(tu * 128 * sc); rcv.height = Math.round(tv * 256 * sc); const rctx = rcv.getContext('2d');
    for (let j = 0; j < tv * 2; j++) for (let i = 0; i < tu; i++) rctx.drawImage(rm.map.image, i * 128 * sc, j * 128 * sc, 128 * sc + 0.5, 128 * sc + 0.5);
    for (let k = 0; k < 12; k++) uv.setXY(k, uv.getX(k) / tu, (k < 6 ? 0 : 0.5) + uv.getY(k) / tv * 0.5);
    uv.needsUpdate = true;
    const rtex = new THREE.CanvasTexture(rcv); rtex.encoding = rm.map.encoding; rtex.anisotropy = 4;
    roof.material = [this.bFaceMat(rtex), roof.material[1]];
    u.rf = { cv: rcv, ctx: rctx, tex: rtex, tu, tv };
    return u;
  },
  paintHole(ctx, X, Y, rx, ry, o) {
    ctx.save();
    const R = Math.max(rx, ry), sy = o.roof ? 0 : ry * 0.5;
    const g = ctx.createRadialGradient(X, Y - sy, 0, X, Y - sy, R * 2.6); g.addColorStop(0, 'rgba(18,14,10,.85)'); g.addColorStop(0.45, 'rgba(28,23,18,.45)'); g.addColorStop(1, 'rgba(30,25,20,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(X, Y - sy, rx * 2.6, ry * (o.roof ? 2.6 : 3.2), 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, d = 1.1 + Math.random() * 1.3; ctx.fillStyle = `rgba(${o.chip},${0.45 + Math.random() * 0.4})`; ctx.fillRect(X + Math.cos(a) * rx * d, Y + Math.sin(a) * ry * d, 1 + Math.random() * rx * 0.25, 1 + Math.random() * ry * 0.2); }
    ctx.fillStyle = o.rim; jaggedPoly(ctx, X, Y, rx * 1.28, ry * 1.28, 13, 0.4); ctx.fill();
    ctx.globalCompositeOperation = 'destination-out'; jaggedPoly(ctx, X, Y, rx, ry, 12, 0.45); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
    if (o.roof) { ctx.strokeStyle = '#2a1f15'; ctx.lineWidth = Math.max(1.5, rx * 0.12); for (let k = -1; k <= 1; k++) if (Math.random() < 0.75) { ctx.beginPath(); ctx.moveTo(X + k * rx * 0.55, Y - ry * 1.1); ctx.lineTo(X + k * rx * 0.55 + rand(-1, 1) * rx * 0.2, Y + ry * (0.2 + Math.random() * 0.9)); ctx.stroke(); } }
    ctx.restore();
  },
  bDims(u) { return { cx: u.x0 + u.w / 2, cz: u.z0 + u.d / 2 }; },
  // where on the building a point / shot lands: face index, world point, along-face u
  bFacePoint(u, x, y, ang) {
    const { cx, cz } = this.bDims(u); let fi, px, pz;
    if (ang !== undefined) { // ray from the shooter into the box
      const dx = Math.cos(ang), dz = Math.sin(ang), ox = x - dx * 60, oz = y - dz * 60;
      const tx0 = (u.x0 - ox) / dx, tx1 = (u.x0 + u.w - ox) / dx, tz0 = (u.z0 - oz) / dz, tz1 = (u.z0 + u.d - oz) / dz;
      const txn = Math.min(tx0, tx1), tzn = Math.min(tz0, tz1);
      if (txn > tzn) { fi = dx > 0 ? 1 : 0; px = ox + dx * txn; pz = oz + dz * txn; } else { fi = dz > 0 ? 5 : 4; px = ox + dx * tzn; pz = oz + dz * tzn; }
      if (!isFinite(px) || !isFinite(pz)) { px = x; pz = y; }
    } else {
      const lx = (x - cx) / (u.w / 2), lz = (y - cz) / (u.d / 2);
      if (Math.abs(lx) > Math.abs(lz)) fi = lx > 0 ? 0 : 1; else fi = lz > 0 ? 4 : 5;
      px = x; pz = y;
    }
    px = clamp(px, u.x0 + 0.3, u.x0 + u.w - 0.3); pz = clamp(pz, u.z0 + 0.3, u.z0 + u.d - 0.3);
    if (fi === 0) px = u.x0 + u.w; else if (fi === 1) px = u.x0; else if (fi === 4) pz = u.z0 + u.d; else pz = u.z0;
    const uu = fi === 0 ? (u.z0 + u.d - pz) / u.d : fi === 1 ? (pz - u.z0) / u.d : fi === 4 ? (px - u.x0) / u.w : (u.x0 + u.w - px) / u.w;
    const nx = fi === 0 ? 1 : fi === 1 ? -1 : 0, nz = fi === 4 ? 1 : fi === 5 ? -1 : 0;
    return { fi, px, pz, uu, nx, nz, fw: fi < 2 ? u.d : u.w };
  },
  wallHole(u, fp, yw, rad) {
    const f = u.faces[fp.fi], H = u.wallH + 1.5, vv = (yw - (u.gy - 1.5)) / H;
    const X = fp.uu * f.cv.width, Y = (1 - vv) * f.cv.height, rx = rad * f.cv.width / fp.fw, ry = rad * f.cv.height / H;
    const brick = u.kind === 'brick' || u.kind === 'wood';
    this.paintHole(f.ctx, X, Y, rx, ry, { rim: brick ? '#4c2a1c' : u.kind === 'church' ? '#9b8f7c' : '#8d5038', chip: brick ? '70,40,28' : '120,100,80' });
    f.tex.needsUpdate = true;
  },
  roofHole(u, x, y, rad) {
    const roof = u.roof; roof.updateMatrixWorld(); const v = roof.worldToLocal(new THREE.Vector3(x, u.gy + u.wallH + u.hr * 0.5, y));
    const W = u.L / 2 + 0.45, D = u.Wd / 2 + 0.45, slope = Math.hypot(D, u.hr), rf = u.rf;
    const lx = clamp(v.x, -W + 0.4, W - 0.4), lz = clamp(v.z, -D + 0.3, D - 0.3);
    let uu, vv; if (lz < 0) { uu = (lx + W) / 2.2; vv = (lz + D) / D * slope / 2.2 / rf.tv * 0.5; } else { uu = (W - lx) / 2.2; vv = 0.5 + (D - lz) / D * slope / 2.2 / rf.tv * 0.5; }
    const X = uu / rf.tu * rf.cv.width, Y = (1 - vv) * rf.cv.height, ppm = rf.cv.width / (rf.tu * 2.2);
    this.paintHole(rf.ctx, X, Y, rad * ppm, rad * ppm, { roof: true, rim: u.roofK === 'tin' ? '#4e4e48' : u.roofK === 'slate' ? '#3b3e40' : '#6e3420', chip: u.roofK === 'tile' ? '120,52,30' : '70,70,66' });
    rf.tex.needsUpdate = true;
  },
  // a shell or rocket bursts against / on a building
  bDamage(bi, x, y, dmg) {
    const grp = this.bMeshes[bi], b = this.m.buildings[bi]; if (!grp || grp.userData.dead || !b || b.dead) return;
    const u = this.bPrep(grp), f = b.hp / b.maxhp, rad = clamp(dmg / 45, 0.45, 2.4);
    const inside = x > u.x0 && x < u.x0 + u.w && y > u.z0 && y < u.z0 + u.d;
    const wc = new THREE.Color(WALL_HEX[u.kind] || '#c8bca4'), wcol = [wc.r, wc.g, wc.b], fx = this.fxs;
    let ex, ey, ez, nx = 0, nz = 0;
    if (inside) { // came through the roof
      this.roofHole(u, x, y, rad * 1.2); ex = x; ey = y; ez = u.gy + u.wallH + u.hr * 0.6;
      for (let i = 0; i < 10 + rad * 6; i++) { const a = Math.random() * TAU, sp = rand(3, 10); fx.debris.push({ x: ex, y: ey, z: ez, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(4, 14), s: rand(0.12, 0.3), t: 0, life: rand(5, 9), rx: 0, ry: 0, w: rand(4, 12), col: u.roofK === 'tile' ? '#8a3f24' : '#55575a' }); }
    } else {
      const fp = this.bFacePoint(u, x, y); const yw = u.gy + rand(0.5, Math.min(u.wallH - 0.4, 3.2));
      this.wallHole(u, fp, yw, rad); ex = fp.px; ey = fp.pz; ez = yw; nx = fp.nx; nz = fp.nz;
      if (dmg > 60 && Math.random() < 0.6) this.roofHole(u, clamp(x, u.x0 + 1, u.x0 + u.w - 1), clamp(y, u.z0 + 1, u.z0 + u.d - 1), rad * 0.7);
    }
    // masonry and plaster blown out
    for (let i = 0; i < 12 + rad * 10; i++) { const a = Math.atan2(nz, nx) + rand(-1.2, 1.2), sp = rand(3, 13); const out = nx || nz ? 1 : 0; fx.debris.push({ x: ex + nx * 0.4, y: ey + nz * 0.4, z: ez, vx: (out ? Math.cos(a) : Math.cos(Math.random() * TAU)) * sp, vy: (out ? Math.sin(a) : Math.sin(Math.random() * TAU)) * sp, vz: rand(1, 9), s: rand(0.1, 0.38), t: 0, life: rand(6, 11), rx: 0, ry: 0, w: rand(3, 10), col: Math.random() < 0.55 ? '#' + wc.getHexString() : (Math.random() < 0.5 ? '#8a4a32' : '#6d655a') }); }
    for (let i = 0; i < 8 + rad * 4; i++) fx.spawn({ sys: 'smoke', x: ex + nx * 1.5 + rand(-1, 1), y: ey + nz * 1.5 + rand(-1, 1), z: ez + rand(-0.5, 1), vx: nx * rand(2, 6) + rand(-1.5, 1.5), vy: nz * rand(2, 6) + rand(-1.5, 1.5), vz: rand(0, 2), drag: 1.4, life: rand(4, 8), s0: 1.5, s1: rand(5, 9) * (0.6 + rad * 0.3), frame: i % 4, col: [wcol[0] * 0.8, wcol[1] * 0.78, wcol[2] * 0.74], a0: 0.7, buoy: 0.08 });
    // the building gives way in stages
    if (f < 0.75 && u.chim && u.chim.visible) { u.chim.visible = false; const p = u.chim.position; for (let i = 0; i < 8; i++) fx.debris.push({ x: p.x, y: p.z, z: p.y, vx: rand(-3, 3), vy: rand(-3, 3), vz: rand(1, 5), s: rand(0.15, 0.3), t: 0, life: 9, rx: 0, ry: 0, w: 5, col: '#8a4a32' }); }
    if (f < 0.6 && (!u.fireN || u.fireN < 3) && Math.random() < 0.5) this.bIgnite(u, ex, ey, ez, nx, nz);
    if (f < 0.35 && !u.sag) u.sag = { t: 0, ax: Math.random() < 0.5 ? 1 : -1 };
  },
  bIgnite(u, x, y, z, nx, nz) {
    u.fireN = (u.fireN || 0) + 1;
    this.bFires.push({ u, x: x + nx * 0.3, y: y + nz * 0.3, z, nx, nz, t: 0, life: rand(60, 160), s: rand(1.4, 2.4), lt: Math.random() });
  },
  // small-arms rounds striking a house: pock marks, chips, plaster dust
  wallBullet(bi, x, y, ang, big) {
    const grp = this.bMeshes[bi]; if (!grp || grp.userData.dead) return;
    const u = this.bPrep(grp), fp = this.bFacePoint(u, x, y, ang), yw = u.gy + rand(0.6, Math.min(u.wallH - 0.3, 5)), f = u.faces[fp.fi];
    const H = u.wallH + 1.5, X = fp.uu * f.cv.width, Y = (1 - (yw - (u.gy - 1.5)) / H) * f.cv.height, c = f.ctx;
    const r = (big ? 2.4 : 1.2) * (0.8 + Math.random() * 0.5);
    c.fillStyle = u.kind === 'brick' ? 'rgba(160,110,90,.7)' : 'rgba(150,140,125,.6)'; c.beginPath(); c.arc(X, Y, r * 1.9, 0, TAU); c.fill();
    c.fillStyle = 'rgba(25,20,16,.85)'; c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill();
    if (big) { c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(X, Y, r * 0.6, 0, TAU); c.fill(); c.globalCompositeOperation = 'source-over'; }
    this.bTexDirty.add(f.tex);
    const wc = new THREE.Color(WALL_HEX[u.kind] || '#c8bca4'), px = fp.px + fp.nx * 0.15, pz = fp.pz + fp.nz * 0.15, fx = this.fxs;
    for (let i = 0; i < (big ? 4 : 2); i++) fx.spawn({ sys: 'smoke', x: px, y: pz, z: yw, vx: fp.nx * rand(1, 3) + rand(-0.6, 0.6), vy: fp.nz * rand(1, 3) + rand(-0.6, 0.6), vz: rand(-0.5, 0.8), drag: 2.4, life: rand(0.8, 1.8), s0: 0.25, s1: big ? 2.2 : 1.2, frame: i % 4, col: [wc.r * 0.85, wc.g * 0.83, wc.b * 0.8], a0: 0.75 });
    if (Math.random() < (big ? 0.8 : 0.35)) fx.debris.push({ x: px, y: pz, z: yw, vx: fp.nx * rand(1, 4) + rand(-1, 1), vy: fp.nz * rand(1, 4) + rand(-1, 1), vz: rand(0, 3), s: rand(0.05, 0.1), t: 0, life: 4, rx: 0, ry: 0, w: 8, col: '#' + wc.getHexString() });
    if (Math.random() < (big ? 0.6 : 0.2)) for (let i = 0; i < 3; i++) fx.spawn({ sys: 'fire', x: px, y: pz, z: yw, vx: fp.nx * rand(3, 8) + rand(-3, 3), vy: fp.nz * rand(3, 8) + rand(-3, 3), vz: rand(-1, 4), grav: 16, life: rand(0.1, 0.25), s0: 0.22, s1: 0.05, frame: 0, col: [1, 0.85, 0.55], a0: 2 });
  },
  // ===== collapse: the house drops into its own dust cloud and leaves a ruin =====
  collapseBuilding(b) {
    const grp = this.bMeshes[b.id]; if (!grp || grp.userData.dead) return;
    const u = grp.userData; u.dead = true;
    if (u.x0 === undefined) { this.scene.remove(grp); return; }
    const { cx, cz } = this.bDims(u), piv = new THREE.Group(); piv.position.set(cx, u.gy, cz);
    this.scene.remove(grp); grp.position.set(-cx, -u.gy, -cz); piv.add(grp); this.scene.add(piv);
    this.collapsing.push({ piv, u, t: 0, ax: rand(-1, 1), az: rand(-1, 1), H: u.wallH + u.hr + 2 });
    const fx = this.fxs, R = Math.max(u.w, u.d) * 0.6, wc = new THREE.Color(WALL_HEX[u.kind] || '#c8bca4'), dc = [wc.r * 0.7 + 0.12, wc.g * 0.68 + 0.11, wc.b * 0.64 + 0.1];
    for (let i = 0; i < 34; i++) { const a = Math.random() * TAU, d = Math.random() * R; fx.spawn({ sys: 'smoke', x: cx + Math.cos(a) * d, y: cz + Math.sin(a) * d, z: u.gy + rand(1, u.wallH + 3), vx: Math.cos(a) * rand(1, 4), vy: Math.sin(a) * rand(1, 4), vz: rand(0.5, 3), drag: 0.7, life: rand(9, 18), s0: 4, s1: rand(14, 24), frame: i % 4, col: dc, a0: 0.8, delay: Math.random() * 1.2, buoy: 0.12 }); }
    for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, sp = rand(8, 15); fx.spawn({ sys: 'smoke', x: cx + Math.cos(a) * R * 0.6, y: cz + Math.sin(a) * R * 0.6, z: u.gy + 1, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0.3, drag: 1.1, life: rand(6, 10), s0: 3, s1: rand(9, 14), frame: i % 4, col: dc, a0: 0.65, delay: 0.5 + Math.random() * 0.6, buoy: 0.05 }); }
    for (let i = 0; i < 40; i++) { const a = Math.random() * TAU, sp = rand(2, 9); fx.debris.push({ x: cx + rand(-u.w, u.w) * 0.4, y: cz + rand(-u.d, u.d) * 0.4, z: u.gy + rand(2, u.wallH + 2), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(1, 8), s: rand(0.18, 0.6), t: 0, life: rand(10, 16), rx: 0, ry: 0, w: rand(2, 7), col: Math.random() < 0.5 ? '#' + wc.getHexString() : Math.random() < 0.5 ? '#8a4a32' : '#5d564c' }); }
    this.light(cx, u.gy + 4, cz, 25, 1, 0.8, 0.6, 0.4, 40);
    // dust skirt settles on the ground around it
    { const c = this.tctx, X = cx * PXT, Y = cz * PXT, RR = (R + 8) * PXT, gr = c.createRadialGradient(X, Y, R * PXT * 0.6, X, Y, RR); gr.addColorStop(0, 'rgba(150,140,124,.45)'); gr.addColorStop(1, 'rgba(150,140,124,0)'); c.fillStyle = gr; c.beginPath(); c.arc(X, Y, RR, 0, TAU); c.fill(); this.texDirty = true; }
    this.makeRuin(b, u);
    for (const F of this.bFires) if (F.u === u) { F.z = u.gy + rand(0.5, 1.5); F.s *= 0.8; }
    for (let i = 0; i < 2 + (u.w * u.d > 120 ? 2 : 0); i++) this.bFires.push({ u, x: cx + rand(-u.w, u.w) * 0.3, y: cz + rand(-u.d, u.d) * 0.3, z: u.gy + 0.8, nx: 0, nz: 0, t: 0, life: rand(50, 140), s: rand(1, 1.8), lt: Math.random(), smoulder: Math.random() < 0.5 });
  },
  makeRuin(b, u) {
    const ruin = new THREE.Group(), r = Math.random, x0 = u.x0, z0 = u.z0, w = u.w, d = u.d, gy = u.gy, { cx, cz } = this.bDims(u);
    const wc = new THREE.Color(WALL_HEX[u.kind] || '#c8bca4'), brick = new THREE.Color('#8a4a32'), dust = new THREE.Color('#8c8476'), char = new THREE.Color('#2a231c'), tile = new THREE.Color(u.roofK === 'tile' ? '#8f4428' : '#5a5c5e');
    // heap of rubble
    const hh = clamp(u.wallH * 0.3, 1.1, 3.2), heap = lumpy(new THREE.SphereGeometry(1, 22, 9, 0, TAU, 0, Math.PI / 2), 0.55, b.id * 7 + 3);
    heap.scale(w * 0.56, hh, d * 0.56); heap.translate(cx, gy - 0.35, cz);
    const parts = [{ g: heap, c: dust.clone().lerp(wc, 0.35) }];
    for (let i = 0; i < 26 + Math.min(40, w * d * 0.15); i++) { // broken masonry blocks and slabs
      const s = 0.3 + r() * 1.3, g = new THREE.BoxGeometry(s, s * (0.3 + r() * 0.4), s * (0.5 + r()));
      g.rotateX(r() * 3); g.rotateY(r() * 3); g.rotateZ(r() * 3);
      const a = r() * TAU, rr = Math.sqrt(r()) * 0.62; const px = cx + Math.cos(a) * w * rr, pz = cz + Math.sin(a) * d * rr;
      const top = hh * Math.max(0, 1 - ((px - cx) / (w * 0.56)) ** 2 - ((pz - cz) / (d * 0.56)) ** 2);
      g.translate(px, gy - 0.3 + Math.sqrt(Math.max(0, top)) * Math.sqrt(hh) * 0.9 + r() * 0.3, pz);
      parts.push({ g, c: r() < 0.45 ? wc : r() < 0.5 ? brick : r() < 0.6 ? dust : tile });
    }
    for (let i = 0; i < 4 + (w * d > 100 ? 3 : 0); i++) { // charred beams poking out
      const L = rand(2.5, Math.max(3, Math.max(w, d) * 0.7)), g = new THREE.BoxGeometry(L, 0.22, 0.22);
      g.rotateZ(rand(-0.6, 0.6)); g.rotateY(r() * TAU); g.translate(cx + rand(-w, w) * 0.3, gy + hh * rand(0.4, 0.9), cz + rand(-d, d) * 0.3);
      parts.push({ g, c: char });
    }
    const rm = new THREE.Mesh(mergeColored(parts), this.injectFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), true));
    rm.castShadow = rm.receiveShadow = true; ruin.add(rm);
    // jagged wall stubs, using the house's own (damaged) wall texture
    const faces = u.faces || [], H = u.wallH + 1.5;
    for (const fi of [0, 1, 4, 5]) {
      if (r() < 0.25) continue;
      const fw = fi < 2 ? d : w, segs = r() < 0.5 ? 1 : 2;
      for (let s = 0; s < segs; s++) {
        const len = fw * rand(0.2, 0.5), off = segs === 1 ? rand(0, fw - len) : s === 0 ? rand(0, fw * 0.15) : fw - len - rand(0, fw * 0.15);
        const top = rand(1, Math.max(1.3, u.wallH * 0.85)), sh = new THREE.Shape(); sh.moveTo(0, -1.5); sh.lineTo(len, -1.5);
        const n = 5 + (len * 1.5 | 0); for (let k = n; k >= 0; k--) { const xx = len * k / n, edge = Math.min(k, n - k) / n; sh.lineTo(xx, Math.max(0.3, top * (0.45 + edge * 1.1) * (0.7 + r() * 0.5))); }
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: false }), p = g.attributes.position, uv = g.attributes.uv;
        for (let k = 0; k < p.count; k++) uv.setXY(k, (off + p.getX(k)) / fw, (p.getY(k) + 1.5) / H);
        const mat = faces[fi] ? u.body.material[fi] : this.bFaceMat(u.body.material.map || u.body.material[0].map);
        const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true;
        if (fi === 4) m.position.set(x0 + off, gy, z0 + d - 0.35);
        else if (fi === 5) m.position.set(x0 + off, gy, z0);
        else if (fi === 1) { m.rotation.y = -Math.PI / 2; m.position.set(x0 + 0.35, gy, z0 + off); }
        else { m.rotation.y = -Math.PI / 2; m.position.set(x0 + w, gy, z0 + off); }
        ruin.add(m);
      }
    }
    // church towers leave a broken stump
    if (u.tower) { const t = u.tower.position, g = new THREE.Mesh(new THREE.BoxGeometry(4.2, rand(5, 9), 4.2), u.tower.material); g.position.set(t.x, gy + 2, t.z); g.rotation.z = rand(-0.08, 0.08); g.castShadow = true; ruin.add(g); }
    ruin.visible = true; this.scene.add(ruin); u.ruin = ruin;
  },
  // ===== per-frame =====
  destrUpdate(dt, rdt) {
    if (!this.crMesh) return;
    this.crFlush();
    this.grassT -= rdt; if (this.grassDirty && this.grassT <= 0 && this.grass) { this.grass.cx = -1e9; this.grassDirty = false; this.grassT = 0.6; }
    this.bTexT -= rdt; if (this.bTexDirty.size && this.bTexT <= 0) { for (const t of this.bTexDirty) t.needsUpdate = true; this.bTexDirty.clear(); this.bTexT = 0.2; }
    for (const s of this.shocks) { if (!s.m.visible) continue; s.t += dt; const k = s.t / s.life; if (k >= 1) { s.m.visible = false; continue; } const e = 1 - Math.pow(1 - k, 2.5); s.m.scale.setScalar(0.5 + s.r * 2.6 * e); s.m.material.opacity = 0.28 * (1 - k) * (1 - k); }
    // collapsing houses
    for (const c of this.collapsing) {
      c.t += dt; const k = Math.min(1, c.t / 1.9), e = k * k * (3 - 2 * k) * 0.35 + k * k * 0.65;
      c.piv.position.y = c.u.gy - e * c.H; c.piv.rotation.x = c.ax * 0.14 * e; c.piv.rotation.z = c.az * 0.14 * e;
      c.piv.position.x += (Math.random() - 0.5) * 0.06 * (1 - k);
      if (k < 1 && Math.random() < dt * 30) { const a = Math.random() * TAU, R = Math.max(c.u.w, c.u.d) * 0.55, cx = c.u.x0 + c.u.w / 2, cz = c.u.z0 + c.u.d / 2; this.fxs.spawn({ sys: 'smoke', x: cx + Math.cos(a) * R, y: cz + Math.sin(a) * R, z: c.u.gy + (1 - e) * c.H * 0.8, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, vz: -1, drag: 1, life: rand(5, 9), s0: 3, s1: 11, frame: Math.random() * 4 | 0, col: [0.6, 0.56, 0.5], a0: 0.6 }); }
      if (k >= 1) { this.scene.remove(c.piv); c.done = true; }
    }
    if (this.collapsing.length) this.collapsing = this.collapsing.filter(c => !c.done);
    // roofs sagging in on badly hit houses
    for (const grp of this.bMeshes) { const u = grp && grp.userData; if (!u || !u.sag || u.dead || u.sag.t >= 1) continue; u.sag.t = Math.min(1, u.sag.t + dt * 0.6); const e = u.sag.t * u.sag.t; u.roof.rotation.x = u.sag.ax * 0.16 * e; u.roof.position.y = u.gy + u.wallH - 0.9 * e; if (u.sag.t < 1 && Math.random() < dt * 6) this.fxs.spawn({ sys: 'smoke', x: u.x0 + Math.random() * u.w, y: u.z0 + Math.random() * u.d, z: u.gy + u.wallH, vz: 0.5, life: 4, s0: 2, s1: 7, frame: 1, col: [0.55, 0.5, 0.45], a0: 0.5 }); }
    // fires in and on buildings
    if (dt > 0) {
      const fb = this.fireB, fx = this.fxs, cam = this.cam;
      for (const F of this.bFires) {
        F.t += dt; const k = F.t / F.life; if (k >= 1) continue;
        const near = Math.abs(F.x - cam.x) < 380 && Math.abs(F.y - cam.y) < 380, I = Math.min(1, F.t / 4) * (k > 0.7 ? (1 - k) / 0.3 : 1) * (F.smoulder ? 0.45 : 1);
        if (near && I > 0.05) {
          for (let i = 0; i < 3; i++) { const fl = 0.75 + Math.random() * 0.5; fb.add(F.x + F.nx * 0.5 * i + rand(-0.5, 0.5), F.y + F.nz * 0.5 * i + rand(-0.5, 0.5), F.z + i * 0.7 * F.s + Math.random() * 0.6, F.s * fl * (1.3 - i * 0.3) * I, Math.random() * 6, 1, 2.2, 0.95, 0.32, 0.85 * I); }
          if (Math.random() < dt * 10 * I) fx.spawn({ sys: 'fire', x: F.x + rand(-0.6, 0.6), y: F.y + rand(-0.6, 0.6), z: F.z + 0.5, vx: F.nx * 1.5 + rand(-0.6, 0.6), vy: F.nz * 1.5 + rand(-0.6, 0.6), vz: rand(2.5, 5), life: rand(0.5, 1.1), s0: F.s * rand(0.8, 1.3) * I, s1: 0.3, frame: 1, col: [1, 0.5, 0.2], a0: 1.1, fire: true, vrot: rand(-2, 2) });
          if (Math.random() < dt * 2.5 * I) fx.spawn({ sys: 'fire', x: F.x, y: F.y, z: F.z + 1, vx: rand(-1.5, 1.5), vy: rand(-1.5, 1.5), vz: rand(4, 9), drag: 0.6, life: rand(1, 2.2), s0: 0.18, s1: 0.06, frame: 0, col: [1, 0.7, 0.35], a0: 1.6 });
          if (F.lt -= dt, F.lt <= 0) { F.lt = rand(0.25, 0.6); if (!F.smoulder) this.light(F.x + F.nx, F.z + 1.5, F.y + F.nz, 16 * I, 1, 0.5, 0.18, 0.7, 24); }
        }
        if (Math.random() < dt * (near ? 7 : 2) * Math.max(0.3, I)) fx.spawn({ sys: 'smoke', x: F.x + F.nx + rand(-0.6, 0.6), y: F.y + F.nz + rand(-0.6, 0.6), z: F.z + 1.5, vx: F.nx * 0.8, vy: F.nz * 0.8, vz: rand(2.5, 4.5), drag: 0.3, life: rand(8, 14), s0: 1.6, s1: rand(9, 15), frame: Math.random() * 4 | 0, col: F.smoulder ? [0.32, 0.31, 0.29] : [0.08, 0.075, 0.07], col1: [0.36, 0.35, 0.34], a0: F.smoulder ? 0.5 : 0.82, buoy: 0.18 });
      }
      if (this.bFires.length) this.bFires = this.bFires.filter(F => F.t < F.life);
    }
    // spent brass
    const B = this.brass, im = this.brassIM, M4 = this.tmpBM || (this.tmpBM = new THREE.Matrix4()), Q = this.tmpBQ || (this.tmpBQ = new THREE.Quaternion()), E = this.tmpBE || (this.tmpBE = new THREE.Euler()), V = this.tmpBV || (this.tmpBV = new THREE.Vector3()), S = this.tmpBS || (this.tmpBS = new THREE.Vector3(1, 1, 1));
    let n = 0;
    for (const c of B) {
      c.t += dt;
      if (!c.rest) { c.vz -= 22 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.w * dt; c.ry += c.w * 0.6 * dt; const g = this.hAt(c.x, c.y) + 0.03; if (c.z < g) { c.z = g; c.vz *= -0.3; c.vx *= 0.5; c.vy *= 0.5; c.w *= 0.4; if (Math.abs(c.vz) < 0.6) { c.rest = true; c.rx = Math.PI / 2 * Math.round(c.rx / (Math.PI / 2)) ; } } }
      if (n < 500 && Math.abs(c.x - this.cam.x) < 260 && Math.abs(c.y - this.cam.y) < 260) { const fade = Math.min(1, (c.life - c.t) / 2); S.setScalar(fade); im.setMatrixAt(n++, M4.compose(V.set(c.x, c.z, c.y), Q.setFromEuler(E.set(0, c.ry, c.rx)), S)); }
    }
    if (B.length) this.brass = B.filter(c => c.t < c.life);
    im.count = n; im.instanceMatrix.needsUpdate = true;
  },
  ejectBrass(x, y, z, face, mg) {
    if (this.brass.length > 700) return;
    const a = face - Math.PI / 2 + rand(-0.4, 0.3), sp = rand(2, 3.5);
    this.brass.push({ x, y, z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(2, 3.5), rx: Math.random() * 6, ry: Math.random() * 6, w: rand(15, 30), t: 0, life: mg ? 25 : 18, rest: false });
  },
});

// ===== explosions, impacts and muzzle blasts =====
FxSim.prototype.spawn = function (o) { if (this.p.length > (this.r.q.fx || 4600)) return; o.t = 0; o.vx = o.vx || 0; o.vy = o.vy || 0; o.vz = o.vz || 0; o.rot = o.rot === undefined ? Math.random() * TAU : o.rot; this.p.push(o); };
FxSim.prototype.explosion = function (x, y, r, big) {
  const R = this.r, m = R.m, h = R.hAt(x, y), k = clamp(r / 8, 0.4, 2.6), sk = Math.sqrt(k), t = m.inside(x, y) ? m.typeAt(x, y) : T.GRASS;
  const water = t === T.WATER, hard = t === T.ROAD || t === T.RUBBLE || t === T.BUILDING || t === T.WALL || t === T.BRIDGE;
  const soil = water ? [0.82, 0.86, 0.88] : hard ? [0.5, 0.47, 0.42] : [0.24, 0.19, 0.14], dust = water ? [0.85, 0.88, 0.9] : hard ? [0.66, 0.62, 0.56] : [0.5, 0.42, 0.31];
  // 1. the flash: white-hot, a few frames
  this.spawn({ sys: 'fire', x, y, z: h + 1.2 * k, life: 0.08, s0: 4.5 * k, s1: 9 * k, frame: 0, col: [1, 0.92, 0.8], a0: 2.4 });
  this.spawn({ sys: 'fire', x, y, z: h + 0.6, life: 0.05, s0: 3 * k, s1: 7 * k, frame: 3, col: [1, 0.9, 0.7], a0: 2.4 });
  // 2. a brief fireball — HE burns out fast
  if (!water) for (let i = 0; i < 4 + k * 4; i++) { const a = Math.random() * TAU, sp = rand(2, 7) * k; this.spawn({ sys: 'fire', x: x + rand(-1, 1) * k, y: y + rand(-1, 1) * k, z: h + rand(0.5, 2) * k, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(3, 8) * k, drag: 4, life: rand(0.15, 0.35) * (0.8 + k * 0.2), s0: rand(1, 2) * k, s1: rand(2.2, 3.8) * k, frame: 1, col: [1, 0.55, 0.2], a0: 1.3, fire: true, vrot: rand(-2, 2) }); }
  // 3. the earth thrown up: a fountain of soil (or water) that rises and falls back
  const nf = Math.round((14 + 12 * k) * (water ? 1.4 : 1));
  for (let i = 0; i < nf; i++) { const a = Math.random() * TAU, sp = rand(9, 24) * sk * (water ? 1.2 : 1), spread = rand(0.08, 0.42); this.spawn({ sys: 'smoke', x: x + rand(-0.5, 0.5) * k, y: y + rand(-0.5, 0.5) * k, z: h + 0.4, vx: Math.cos(a) * sp * spread, vy: Math.sin(a) * sp * spread, vz: sp, grav: 13, drag: 0.7, life: rand(1.4, 2.6) * (0.8 + k * 0.15), s0: rand(0.8, 1.4) * k, s1: rand(2.5, 4.2) * k, frame: i % 4, col: soil, col1: dust, a0: water ? 0.8 : 0.95, buoy: 0 }); }
  for (let i = 0; i < 16 + 12 * k; i++) { const a = Math.random() * TAU, el = rand(0.55, 1.35), sp = rand(14, 32) * sk; this.spawn({ sys: 'smoke', x, y, z: h + 0.4, vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(a) * Math.cos(el) * sp, vz: Math.sin(el) * sp, grav: 20, drag: 0.5, life: rand(0.9, 1.6), s0: 0.35 * sk, s1: 1.1 * sk, frame: i % 4, col: [soil[0] * 0.7, soil[1] * 0.7, soil[2] * 0.7], a0: 0.95, buoy: 0 }); }
  // 4. the main cloud: dark, rising, lingering, drifting
  for (let i = 0; i < 6 + k * 5; i++) { const a = Math.random() * TAU, sp = rand(1, 3.5) * k; this.spawn({ sys: 'smoke', x: x + Math.cos(a) * k, y: y + Math.sin(a) * k, z: h + rand(1, 3) * k, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(1.2, 3.5) * k, drag: 0.8, life: rand(6, 12) * (0.7 + k * 0.3), s0: rand(3, 5) * k, s1: rand(10, 17) * k, frame: i % 4, col: water ? [0.75, 0.78, 0.8] : [0.17, 0.15, 0.13], col1: water ? [0.85, 0.87, 0.88] : [0.52, 0.49, 0.45], a0: water ? 0.5 : 0.85, delay: rand(0.05, 0.35) }); }
  // 5. base surge: dust racing outward along the ground
  for (let i = 0; i < 12 + k * 7; i++) { const a = i / (12 + k * 7) * TAU + rand(-0.15, 0.15), sp = rand(10, 18) * k; this.spawn({ sys: 'smoke', x, y, z: h + 0.6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0.5, drag: 2.4, life: rand(3, 6), s0: 2 * k, s1: rand(7, 11) * k, frame: i % 4, col: dust, a0: 0.55, buoy: 0.06 }); }
  // 6. a thin haze that hangs over the ground for half a minute
  for (let i = 0; i < 2 + k; i++) this.spawn({ sys: 'smoke', x: x + rand(-3, 3) * k, y: y + rand(-3, 3) * k, z: h + 2 * k, vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: 0.1, drag: 0.4, life: rand(22, 34), s0: 8 * k, s1: 22 * k, frame: i % 4, col: [0.6, 0.58, 0.54], a0: 0.2, delay: rand(1, 3), buoy: 0.02 });
  // 7. fragments and burning bits
  for (let i = 0; i < 8 + k * 6; i++) { const a = Math.random() * TAU, sp = rand(14, 38) * sk; this.spawn({ sys: 'fire', x, y, z: h + 0.8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(4, 20) * sk, grav: 22, drag: 0.5, life: rand(0.35, 1), s0: 0.55, s1: 0.15, frame: 0, col: [1, 0.72, 0.38], a0: 1.8 }); }
  // 8. clods of earth / stone that land and stay a while
  const nd = Math.round(8 + k * 10); for (let i = 0; i < nd; i++) { const a = Math.random() * TAU, sp = rand(4, 17) * sk; this.debris.push({ x, y, z: h + 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(8, 22) * sk, s: rand(0.12, 0.38) * sk, t: 0, life: rand(8, 14), rx: Math.random() * 6, ry: Math.random() * 6, w: rand(4, 12), col: water ? null : hard ? (Math.random() < 0.5 ? '#77706a' : '#5a544c') : (Math.random() < 0.6 ? '#3a2e22' : '#5a4a36'), dark: Math.random() < 0.5 }); }
  if (water) for (let i = 0; i < 4; i++) this.debris.pop();
  R.shock(x, y, r, dust);
  R.light(x, h + 3, y, 60 * k * k, 1.0, 0.6, 0.3, 0.32 + k * 0.1, 25 * k + 20);
  if (big) R.flash = Math.min(0.4, R.flash + 0.14 * k);
};
FxSim.prototype.impact = function (x, y, big, ang) {
  const R = this.r, m = R.m; if (!m.inside(x, y)) return;
  const bi = m.bid[m.idx(x, y)];
  if (bi >= 0 && m.buildings[bi] && !m.buildings[bi].dead && R.wallBullet) { R.wallBullet(bi, x, y, ang === undefined ? Math.random() * TAU : ang, big); return; }
  const t = m.typeAt(x, y), h = R.hAt(x, y), a = ang === undefined ? Math.random() * TAU : ang, ca = Math.cos(a), sa = Math.sin(a);
  if (t === T.WATER) {
    for (let i = 0; i < (big ? 7 : 4); i++) this.spawn({ sys: 'smoke', x: x + rand(-0.2, 0.2), y: y + rand(-0.2, 0.2), z: h + 0.1, vx: rand(-0.6, 0.6) + ca * 0.8, vy: rand(-0.6, 0.6) + sa * 0.8, vz: rand(3, 7) * (big ? 1.4 : 1), grav: 10, drag: 0.8, life: rand(0.6, 1.1), s0: 0.15, s1: big ? 1 : 0.6, frame: i % 4, col: [0.85, 0.9, 0.92], a0: 0.85, buoy: 0 });
    this.spawn({ sys: 'smoke', x, y, z: h + 0.2, life: 1.2, s0: 0.3, s1: big ? 2.5 : 1.4, frame: 1, col: [0.8, 0.85, 0.87], a0: 0.4 }); return;
  }
  const stone = t === T.ROAD || t === T.RUBBLE || t === T.WALL || t === T.BRIDGE, col = stone ? [0.62, 0.59, 0.54] : [0.46, 0.38, 0.27], dk = [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55];
  // the spout of dirt thrown forward and up
  for (let i = 0; i < (big ? 6 : 3); i++) this.spawn({ sys: 'smoke', x: x + rand(-0.15, 0.15), y: y + rand(-0.15, 0.15), z: h + 0.15, vx: ca * rand(0.5, 3) + rand(-0.8, 0.8), vy: sa * rand(0.5, 3) + rand(-0.8, 0.8), vz: rand(3, 7) * (big ? 1.4 : 1), grav: 10, drag: 1.2, life: rand(0.5, 0.9), s0: 0.18, s1: big ? 1.2 : 0.7, frame: i % 4, col: dk, a0: 0.9, buoy: 0 });
  // fine dust that hangs
  for (let i = 0; i < 2; i++) this.spawn({ sys: 'smoke', x: x + rand(-0.3, 0.3), y: y + rand(-0.3, 0.3), z: h + 0.3, vz: rand(0.4, 1.4), vx: ca * 0.6 + rand(-0.6, 0.6), vy: sa * 0.6 + rand(-0.6, 0.6), drag: 2, life: rand(1.2, 2.6), s0: 0.4, s1: big ? 3 : 1.8, frame: i % 4, col, a0: 0.5 });
  if (big || Math.random() < 0.35) for (let i = 0; i < (big ? 3 : 1); i++) this.debris.push({ x, y, z: h + 0.1, vx: ca * rand(1, 4) + rand(-1.5, 1.5), vy: sa * rand(1, 4) + rand(-1.5, 1.5), vz: rand(2, 6), s: rand(0.05, 0.1), t: 0, life: 4, rx: 0, ry: 0, w: 9, col: stone ? '#6e6860' : '#3e3226' });
  if ((stone && Math.random() < 0.5) || (big && Math.random() < 0.5)) for (let i = 0; i < 2; i++) this.spawn({ sys: 'fire', x, y, z: h + 0.2, vx: ca * rand(4, 10) + rand(-3, 3), vy: sa * rand(4, 10) + rand(-3, 3), vz: rand(1, 5), grav: 18, life: rand(0.12, 0.25), s0: 0.3, s1: 0.08, frame: 0, col: [1, 0.82, 0.5], a0: 1.8 });
  if (Math.random() < (big ? 0.7 : 0.22)) R.groundPock(x, y, big);
};
{
  const muzzle0 = FxSim.prototype.muzzle;
  FxSim.prototype.muzzle = function (x, y, z, a, s) {
    muzzle0.call(this, x, y, z, a, s);
    const R = this.r, h = R.hAt(x, y);
    if (s > 2) { // tank gun: blast flattens the dust around the muzzle, brake jets, and a ring of dust
      this.spawn({ sys: 'fire', x: x + Math.cos(a) * 2, y: y + Math.sin(a) * 2, z, life: 0.1, s0: 6, s1: 9, frame: 1, col: [1, 0.7, 0.35], a0: 2.2 });
      for (let i = 0; i < 14; i++) { const aa = Math.random() * TAU, sp = rand(8, 14); this.spawn({ sys: 'smoke', x: x - Math.cos(a) * 2, y: y - Math.sin(a) * 2, z: h + 0.4, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, vz: 0.4, drag: 2.6, life: rand(2.5, 4), s0: 1.5, s1: rand(5, 8), frame: i % 4, col: [0.58, 0.5, 0.39], a0: 0.45, buoy: 0.05 }); }
      R.shock(x - Math.cos(a) * 2, y - Math.sin(a) * 2, 7, [0.75, 0.68, 0.56]);
      if (R.cam && Math.hypot(x - R.cam.x, y - R.cam.y) < 200) R.shake = Math.min(6, R.shake + 1.2);
    } else { // vehicle MG: flicker, smoke, brass
      for (let i = 0; i < 2; i++) this.spawn({ sys: 'smoke', x: x + Math.cos(a) * 0.6, y: y + Math.sin(a) * 0.6, z, vx: Math.cos(a) * rand(1, 3), vy: Math.sin(a) * rand(1, 3), vz: 0.5, drag: 2, life: rand(1, 1.8), s0: 0.3, s1: 1.6, frame: i, col: [0.78, 0.76, 0.72], a0: 0.4 });
      if (R.ejectBrass) for (let i = 0; i < 3; i++) R.ejectBrass(x - Math.cos(a) * 1.5, y - Math.sin(a) * 1.5, z - 0.2, a, true);
      if (Math.random() < 0.4) R.light(x, z, y, 10, 1, 0.75, 0.4, 0.06, 16);
    }
  };
}
