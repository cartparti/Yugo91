'use strict';
// ---------- rendering ----------
class Renderer {
  constructor(canvas, game) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.g = game;
    const m = game.map;
    this.terrain = document.createElement('canvas'); this.terrain.width = m.W * PX; this.terrain.height = m.H * PX;
    this.tctx = this.terrain.getContext('2d');
    paintTerrain(m, this.tctx);
    this.decalN = 0; this.bodyN = 0;
    this.fog = document.createElement('canvas'); this.fog.width = m.W / 4; this.fog.height = m.H / 4; this.fctx = this.fog.getContext('2d');
    game.onRepaint = r => { paintTerrain(m, this.tctx, r); };
    this.cam = { x: 260, y: m.H / 2, z: 1.6 };
    this.shake = 0;
  }
  resize() { const d = Math.min(2, window.devicePixelRatio || 1); this.dpr = d; this.cv.width = this.cv.clientWidth * d; this.cv.height = this.cv.clientHeight * d; }
  w2s(x, y) { const c = this.cam; return [(x - c.x) * c.z + this.cv.clientWidth / 2, (y - c.y) * c.z + this.cv.clientHeight / 2]; }
  s2w(x, y) { const c = this.cam; return [(x - this.cv.clientWidth / 2) / c.z + c.x, (y - this.cv.clientHeight / 2) / c.z + c.y]; }
  bakeDecals() {
    const g = this.g, c = this.tctx;
    while (this.decalN < g.decals.length) { const d = g.decals[this.decalN++]; const gr = c.createRadialGradient(d.x * PX, d.y * PX, 0, d.x * PX, d.y * PX, d.r * 2 * PX); gr.addColorStop(0, 'rgba(30,24,18,.75)'); gr.addColorStop(0.5, 'rgba(50,40,28,.45)'); gr.addColorStop(1, 'rgba(60,50,30,0)'); c.fillStyle = gr; c.beginPath(); c.arc(d.x * PX, d.y * PX, d.r * 2 * PX, 0, TAU); c.fill(); }
    if (this.decalN > g.decals.length) this.decalN = g.decals.length;
  }
  updateFog() {
    const g = this.g, f = this.fctx, s = 0.25;
    f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, this.fog.width, this.fog.height);
    f.fillStyle = 'rgba(8,12,10,1)'; f.fillRect(0, 0, this.fog.width, this.fog.height);
    f.globalCompositeOperation = 'destination-out'; f.fillStyle = '#000'; f.filter = 'blur(1.5px)';
    for (const p of g.fogPolys) {
      if (p.team !== g.playerTeam) continue;
      f.beginPath();
      for (let k = 0; k < p.r.length; k++) { const a = k / p.r.length * TAU; const x = (p.x + Math.cos(a) * p.r[k]) * s, y = (p.y + Math.sin(a) * p.r[k]) * s; k ? f.lineTo(x, y) : f.moveTo(x, y); }
      f.closePath(); f.fill();
    }
    f.filter = 'none'; f.globalCompositeOperation = 'source-over';
  }
  draw(ui) {
    const g = this.g, ctx = this.ctx, c = this.cam, W = this.cv.clientWidth, H = this.cv.clientHeight;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#1a1d16'; ctx.fillRect(0, 0, W, H);
    this.bakeDecals();
    let sx = 0, sy = 0; if (this.shake > 0) { sx = rand(-1, 1) * this.shake; sy = rand(-1, 1) * this.shake; this.shake *= 0.9; if (this.shake < 0.2) this.shake = 0; }
    ctx.save();
    ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(c.z, c.z); ctx.translate(-c.x, -c.y);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "medium";
    ctx.drawImage(this.terrain, 0, 0, g.map.W, g.map.H);
    const [vx0, vy0] = this.s2w(0, 0), [vx1, vy1] = this.s2w(W, H);
    const inView = (x, y, m = 20) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m;
    const px = 1 / c.z;
    // bodies
    for (const b of g.bodies) { if (!inView(b.x, b.y)) continue; ctx.fillStyle = 'rgba(60,20,15,.35)'; ctx.beginPath(); ctx.arc(b.x, b.y, 1.1, 0, TAU); ctx.fill(); ctx.fillStyle = b.c; ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); ctx.fillRect(-0.9, -0.35, 1.8, 0.7); ctx.restore(); }
    // flags
    for (const f of g.map.flags) {
      const col = f.owner === g.playerTeam ? '120,190,255' : f.owner === -1 ? '230,225,200' : '255,110,90';
      ctx.strokeStyle = `rgba(${col},.55)`; ctx.lineWidth = 1.5 * px; ctx.setLineDash([6 * px, 5 * px]);
      ctx.beginPath(); ctx.arc(f.x, f.y, 38, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      const p = Math.abs(f.prog) / 100, pc = f.prog > 0 ? '120,190,255' : '255,110,90';
      if (p > 0 && f.owner === -1 || (f.owner >= 0 && p < 1)) { ctx.strokeStyle = `rgba(${pc},.9)`; ctx.lineWidth = 3 * px; ctx.beginPath(); ctx.arc(f.x, f.y, 38, -Math.PI / 2, -Math.PI / 2 + p * TAU); ctx.stroke(); }
      ctx.fillStyle = '#2a2a24'; ctx.fillRect(f.x - 0.3, f.y - 10, 0.6, 10);
      ctx.fillStyle = `rgb(${col})`; ctx.beginPath(); ctx.moveTo(f.x, f.y - 10); ctx.lineTo(f.x + 6, f.y - 8); ctx.lineTo(f.x, f.y - 6); ctx.fill();
    }
    // wrecks
    for (const w of g.wrecks) if (inView(w.x, w.y)) this.drawVehicle(ctx, w, true);
    // ghosts
    for (const [, gh] of g.ghosts) {
      if (!inView(gh.x, gh.y)) continue;
      const a = Math.max(0, 1 - (g.time - gh.t) / 12) * 0.6;
      ctx.strokeStyle = `rgba(255,120,100,${a})`; ctx.lineWidth = 1.2 * px; ctx.setLineDash([3 * px, 3 * px]);
      if (gh.kind === 'veh') { ctx.save(); ctx.translate(gh.x, gh.y); ctx.rotate(gh.hd); ctx.strokeRect(-3, -1.6, 6, 3.2); ctx.restore(); } else { ctx.beginPath(); ctx.arc(gh.x, gh.y, 5, 0, TAU); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    // selection paths
    for (const u of ui.sel) {
      if (!u.alive || !u.path) continue;
      ctx.strokeStyle = u.mode === 'fast' ? 'rgba(255,220,120,.6)' : u.mode === 'amove' ? 'rgba(255,140,110,.6)' : u.mode === 'reverse' ? 'rgba(200,160,255,.6)' : 'rgba(160,230,140,.6)';
      ctx.lineWidth = 1.2 * px; ctx.setLineDash([4 * px, 4 * px]); ctx.beginPath();
      const sx0 = u.kind === 'squad' ? u.anchor.x : u.x, sy0 = u.kind === 'squad' ? u.anchor.y : u.y;
      ctx.moveTo(sx0, sy0); for (let i = u.pi; i < u.path.length; i++) ctx.lineTo(u.path[i][0], u.path[i][1]); ctx.stroke(); ctx.setLineDash([]);
      const e = u.path[u.path.length - 1]; ctx.beginPath(); ctx.arc(e[0], e[1], 3 * px * 2, 0, TAU); ctx.stroke();
    }
    // units
    const pt = g.playerTeam;
    for (const v of g.vehicles) { if (!inView(v.x, v.y)) continue; if (v.team !== pt && !g.seenU(v, pt)) continue; this.drawVehicle(ctx, v, false, ui.sel.has(v)); }
    for (const sq of g.squads) {
      if (!inView(sq.x, sq.y, 60)) continue;
      const sel = ui.sel.has(sq);
      for (const s of sq.soldiers) {
        if (!s.alive) continue; if (sq.team !== pt && !g.seenS(s, pt)) continue;
        this.drawSoldier(ctx, s, sq, sel, px);
      }
    }
    // projectiles
    for (const p of g.proj) {
      const k = p.t / p.T, x = lerp(p.x0, p.x1, k), y = lerp(p.y0, p.y1, k);
      if (p.kind === 'shell') { ctx.strokeStyle = 'rgba(255,230,160,.9)'; ctx.lineWidth = 0.5; ctx.beginPath(); const k0 = Math.max(0, k - 0.15); ctx.moveTo(lerp(p.x0, p.x1, k0), lerp(p.y0, p.y1, k0)); ctx.lineTo(x, y); ctx.stroke(); }
      else if (p.kind === 'rocket') { ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(x, y, 0.7, 0, TAU); ctx.fill(); }
      else { const hgt = Math.sin(k * Math.PI) * (p.kind === 'mortar' ? 40 : 6); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(x, y, 0.5, 0, TAU); ctx.fill(); ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y - hgt * 0.3, 0.6, 0, TAU); ctx.fill(); }
    }
    // tracer rounds in flight
    for (const b of g.bullets) {
      if (!b.tracer || b.t >= b.T) continue; const D = Math.max(1, Math.hypot(b.x1 - b.x0, b.y1 - b.y0)), k = b.t / b.T, k0 = Math.max(0, k - 9 / D);
      ctx.strokeStyle = b.kind === 'autocannon' ? 'rgba(255,150,70,.95)' : 'rgba(255,120,60,.9)'; ctx.lineWidth = b.kind === 'autocannon' ? 0.45 : 0.25;
      ctx.beginPath(); ctx.moveTo(lerp(b.x0, b.x1, k0), lerp(b.y0, b.y1, k0)); ctx.lineTo(lerp(b.x0, b.x1, k), lerp(b.y0, b.y1, k)); ctx.stroke();
    }
    // fx
    for (const f of g.fx) {
      const k = f.t / f.life;
      if (f.type === 'boom') {
        const r = f.r * (0.4 + k * 1.1);
        const gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
        gr.addColorStop(0, `rgba(255,240,190,${(1 - k) * 0.95})`); gr.addColorStop(0.4, `rgba(255,150,60,${(1 - k) * 0.8})`); gr.addColorStop(1, 'rgba(120,60,30,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.fill();
        if (k < 0.3) { ctx.strokeStyle = `rgba(255,255,230,${0.5 - k})`; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 2.2 * k / 0.3, 0, TAU); ctx.stroke(); }
      } else if (f.type === 'flash') {
        ctx.fillStyle = `rgba(255,220,140,${1 - k})`; ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a); ctx.beginPath(); ctx.moveTo(0, -f.s * 0.4); ctx.lineTo(f.s * 1.6, 0); ctx.lineTo(0, f.s * 0.4); ctx.fill(); ctx.restore();
      } else if (f.type === 'spark') {
        ctx.fillStyle = `rgba(255,230,160,${1 - k})`; for (let i = 0; i < (f.big ? 8 : 4); i++) { const a = i * 2.4 + f.x, d = k * (f.big ? 5 : 3); ctx.fillRect(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, 0.4, 0.4); }
      } else if (f.type === 'artyMark' && f.team === pt) {
        ctx.strokeStyle = `rgba(255,120,80,${0.6 * (1 - k * 0.5)})`; ctx.lineWidth = 1.5 * px; ctx.setLineDash([8 * px, 6 * px]);
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(f.x - 6, f.y); ctx.lineTo(f.x + 6, f.y); ctx.moveTo(f.x, f.y - 6); ctx.lineTo(f.x, f.y + 6); ctx.stroke();
      }
    }
    // smoke
    for (const s of g.smoke) {
      if (!inView(s.x, s.y, 30)) continue;
      const k = s.t / s.life, r = s.r + s.g * k * 3;
      ctx.fillStyle = `rgba(${s.c | 0},${s.c | 0},${(s.c * 0.95) | 0},${(1 - k) * 0.4})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.fill();
    }
    // fog
    ctx.globalAlpha = 0.62; ctx.imageSmoothingEnabled = true; ctx.drawImage(this.fog, 0, 0, g.map.W, g.map.H); ctx.globalAlpha = 1;
    // map edges / deploy zones
    ctx.fillStyle = 'rgba(120,190,255,.06)'; ctx.fillRect(0, 0, 60, g.map.H);
    ctx.fillStyle = 'rgba(255,110,90,.06)'; ctx.fillRect(g.map.W - 60, 0, 60, g.map.H);
    // unit markers (above fog)
    for (const u of g.units) {
      if (!u.alive || !inView(u.x, u.y, 40)) continue;
      if (u.team !== pt && !g.seenU(u, pt)) continue;
      this.drawMarker(ctx, u, ui.sel.has(u), px);
    }
    // flag letters
    for (const f of g.map.flags) {
      const col = f.owner === pt ? '#8cc8ff' : f.owner === -1 ? '#e8e2c8' : '#ff8c78';
      ctx.font = `700 ${13 * px}px "Barlow Condensed",sans-serif`; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10,12,8,.7)'; ctx.fillText(`${f.letter} · ${f.name}`, f.x + px, f.y + 48 + px);
      ctx.fillStyle = col; ctx.fillText(`${f.letter} · ${f.name}`, f.x, f.y + 48);
    }
    // arty targeting cursor
    if (ui.artyMode) {
      const a = ARTY[g.playerFaction].find(a => a.id === ui.artyMode);
      const [mx, my] = this.s2w(ui.mouse.x, ui.mouse.y);
      const ok = g.visibleArea(mx, my, pt);
      ctx.strokeStyle = ok ? 'rgba(255,170,80,.9)' : 'rgba(255,80,80,.7)'; ctx.lineWidth = 1.5 * px; ctx.setLineDash([6 * px, 5 * px]);
      ctx.beginPath(); ctx.arc(mx, my, a.spread, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    if (ui.order && ui.mouseIn) {
      const [mx, my] = this.s2w(ui.mouse.x, ui.mouse.y);
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = px; ctx.beginPath(); ctx.arc(mx, my, 5 * px, 0, TAU); ctx.stroke();
    }
    // move markers
    for (const m of ui.marks) { const k = (performance.now() - m.t) / 600; if (k > 1) continue; ctx.strokeStyle = m.col.replace('A', 1 - k); ctx.lineWidth = 1.5 * px; ctx.beginPath(); ctx.arc(m.x, m.y, (4 + k * 8) * px * 2, 0, TAU); ctx.stroke(); }
    ctx.restore();
    // selection box
    if (ui.box) { const b = ui.box; ctx.strokeStyle = 'rgba(200,240,170,.9)'; ctx.fillStyle = 'rgba(200,240,170,.08)'; ctx.lineWidth = 1; ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
  }
  drawSoldier(ctx, s, sq, sel, px) {
    const r = Math.max(0.85, 3.0 * px);
    const prone = sq.state !== 'ok' && !s.moving;
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.face);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0.25 * r, 0.3 * r, r * (prone ? 1.5 : 1), r, 0, 0, TAU); ctx.fill();
    // weapon
    ctx.strokeStyle = '#1d1d1a'; ctx.lineWidth = r * 0.32; ctx.beginPath(); ctx.moveTo(r * 0.2, r * 0.25); ctx.lineTo(r * (s.at && s.atAmmo > 0 ? 1.6 : 1.5), r * 0.25); ctx.stroke();
    ctx.fillStyle = s.col; ctx.strokeStyle = 'rgba(12,14,8,.75)'; ctx.lineWidth = r * 0.22; ctx.beginPath(); ctx.ellipse(0, 0, r * (prone ? 1.4 : 0.8), r, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = s.helmet || '#3a3226'; ctx.beginPath(); ctx.arc(prone ? r * 0.6 : 0, 0, r * 0.55, 0, TAU); ctx.fill();
    if (s.flash > 0) { ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(r * 1.8, r * 0.25, r * 0.45, 0, TAU); ctx.fill(); }
    ctx.restore();
    const col = sq.team === G.playerTeam ? (sel ? '#c8f5a0' : 'rgba(140,200,255,.85)') : 'rgba(255,120,100,.85)';
    ctx.strokeStyle = col; ctx.lineWidth = (sel ? 1.4 : 0.9) * px; ctx.beginPath(); ctx.arc(s.x, s.y, r * 1.35, 0, TAU); ctx.stroke();
    if (sel && s.hp < 100) { ctx.fillStyle = '#000a'; ctx.fillRect(s.x - r, s.y - r * 2, r * 2, r * 0.35); ctx.fillStyle = s.hp > 50 ? '#9fe07a' : '#f0b050'; ctx.fillRect(s.x - r, s.y - r * 2, r * 2 * s.hp / 100, r * 0.35); }
  }
  drawVehicle(ctx, v, wreck, sel) {
    const d = v.def, L = d.len, Wd = d.wid, f = FACTIONS[d.f] || FACTIONS.FNA;
    const base = wreck ? '#2b2924' : f.veh, dark = wreck ? '#1d1b18' : f.vehDark;
    ctx.save(); ctx.translate(v.x, v.y); ctx.rotate(v.hd);
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(-L / 2 + 0.6, -Wd / 2 + 0.8, L, Wd);
    if (d.move === 'track') { ctx.fillStyle = '#26251f'; ctx.fillRect(-L / 2, -Wd / 2, L, Wd * 0.22); ctx.fillRect(-L / 2, Wd / 2 - Wd * 0.22, L, Wd * 0.22); ctx.fillStyle = 'rgba(255,255,255,.07)'; for (let k = -L / 2; k < L / 2; k += 0.6) { ctx.fillRect(k, -Wd / 2, 0.15, Wd * 0.22); ctx.fillRect(k, Wd / 2 - Wd * 0.22, 0.15, Wd * 0.22); } }
    else { ctx.fillStyle = '#1e1d19'; for (const wx of d.model === 'car' ? [-1.7, 1.7] : [-2.2, -1.1, 2.2]) { ctx.fillRect(wx - 0.5, -Wd / 2 - 0.1, 1, 0.45); ctx.fillRect(wx - 0.5, Wd / 2 - 0.35, 1, 0.45); } }
    if (d.model === 'truck' || d.model === 'armtruck') {
      ctx.fillStyle = d.model === 'truck' ? '#6d705e' : base; ctx.fillRect(L / 2 - 1.8, -Wd / 2 + 0.1, 1.8, Wd - 0.2);
      ctx.fillStyle = 'rgba(150,180,190,.5)'; if (!wreck) ctx.fillRect(L / 2 - 0.5, -Wd / 2 + 0.35, 0.3, Wd - 0.7);
      ctx.fillStyle = d.model === 'truck' ? '#5d6150' : dark; ctx.fillRect(-L / 2, -Wd / 2 + 0.1, L - 2, Wd - 0.2);
      if (d.model === 'armtruck') { ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 0.12; for (let k = -L / 2 + 0.6; k < L / 2 - 2; k += 0.9) { ctx.beginPath(); ctx.moveTo(k, -Wd / 2 + 0.1); ctx.lineTo(k, Wd / 2 - 0.1); ctx.stroke(); } }
    } else {
      const inset = d.move === 'track' ? Wd * 0.16 : 0;
      ctx.fillStyle = base; ctx.beginPath();
      if (d.model === 'car') { ctx.moveTo(-L / 2, -Wd / 2 + 0.2); ctx.lineTo(L / 2 - 0.8, -Wd / 2 + 0.2); ctx.lineTo(L / 2, -0.5); ctx.lineTo(L / 2, 0.5); ctx.lineTo(L / 2 - 0.8, Wd / 2 - 0.2); ctx.lineTo(-L / 2, Wd / 2 - 0.2); }
      else ctx.rect(-L / 2 + 0.1, -Wd / 2 + inset, L - 0.2, Wd - inset * 2);
      ctx.fill();
      if (d.camo || f.vehCamo) { ctx.fillStyle = wreck ? 'transparent' : (f.vehCamo || '#6f5b3c'); for (const [cx, cy, rr] of [[-1.5, -0.4, 0.7], [1.2, 0.6, 0.6], [2.2, -0.7, 0.5]]) { ctx.beginPath(); ctx.arc(cx * L / 6, cy * Wd / 3, rr, 0, TAU); ctx.fill(); } }
      ctx.fillStyle = dark; ctx.fillRect(-L / 2 + 0.3, -Wd / 2 + inset + 0.3, L * 0.22, Wd - inset * 2 - 0.6);
      ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 0.1; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(-L / 2 + 0.5 + k * 0.4, -Wd / 4); ctx.lineTo(-L / 2 + 0.5 + k * 0.4, Wd / 4); ctx.stroke(); }
    }
    ctx.restore();
    // turret
    const tr = v.tr - (wreck ? 0.4 : 0);
    ctx.save(); ctx.translate(v.x, v.y); ctx.rotate(tr);
    const rc = wreck ? 0 : v.recoil * 0.8;
    const tx = d.model === 'truck' || d.model === 'armtruck' ? -0.8 : d.model === 'ifv' ? 0.4 : 0;
    ctx.translate(tx * Math.cos(v.hd - tr), tx * Math.sin(v.hd - tr));
    ctx.strokeStyle = wreck ? '#191815' : '#2c2e24'; ctx.lineWidth = d.model === 'tank' ? 0.38 : 0.22;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(d.barrel + d.turret * 0.5 - rc, 0); ctx.stroke();
    if (d.model === 'truck') { ctx.beginPath(); ctx.moveTo(0, -0.3); ctx.lineTo(d.barrel, -0.3); ctx.moveTo(0, 0.3); ctx.lineTo(d.barrel, 0.3); ctx.stroke(); }
    ctx.fillStyle = wreck ? '#24221e' : (d.model === 'truck' ? '#4b4e40' : base);
    ctx.beginPath(); ctx.ellipse(-rc * 0.2, 0, d.turret * 1.05, d.turret * (d.model === 'tank' ? 0.95 : 0.8), 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.beginPath(); ctx.ellipse(-0.2 - rc * 0.2, -0.2, d.turret * 0.6, d.turret * 0.45, 0, 0, TAU); ctx.fill();
    if (d.open) { ctx.fillStyle = '#1a1a16'; ctx.beginPath(); ctx.ellipse(-0.2, 0, d.turret * 0.6, d.turret * 0.5, 0, 0, TAU); ctx.fill(); }
    else if (d.model === 'tank') { ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(-0.4, 0.45, 0.35, 0, TAU); ctx.fill(); }
    ctx.restore();
    if (!wreck) {
      if (v.flash > 0) { ctx.fillStyle = '#ffe9a8'; const mx = v.x + Math.cos(v.tr) * (d.barrel + d.turret * 0.5), my = v.y + Math.sin(v.tr) * (d.barrel + d.turret * 0.5); ctx.beginPath(); ctx.arc(mx, my, d.model === 'tank' ? 1.2 : 0.5, 0, TAU); ctx.fill(); }
      const col = v.team === G.playerTeam ? (sel ? '#c8f5a0' : 'rgba(140,200,255,.85)') : 'rgba(255,120,100,.85)';
      ctx.save(); ctx.translate(v.x, v.y); ctx.rotate(v.hd); ctx.strokeStyle = col; ctx.lineWidth = (sel ? 1.6 : 1) / this.cam.z; ctx.strokeRect(-L / 2 - 0.6, -Wd / 2 - 0.6, L + 1.2, Wd + 1.2); ctx.restore();
    } else if (v.t < 90) { ctx.fillStyle = `rgba(255,${120 + Math.random() * 80 | 0},40,${0.5 * (1 - v.t / 90)})`; ctx.beginPath(); ctx.arc(v.x + rand(-0.5, 0.5), v.y + rand(-0.5, 0.5), 0.9 + Math.random() * 0.5, 0, TAU); ctx.fill(); }
  }
  drawMarker(ctx, u, sel, px) {
    const pt = G.playerTeam, mine = u.team === pt;
    const z = this.cam.z;
    if (z > 4.5 && !sel) return;
    const s = 1 * px, w = 22 * s, h = 14 * s;
    const x = u.x, y = u.y - (u.kind === 'veh' ? u.def.len * 0.6 + 9 * s : 12 * s) - h / 2;
    ctx.fillStyle = mine ? (sel ? 'rgba(60,90,40,.92)' : 'rgba(22,40,60,.85)') : 'rgba(70,22,18,.85)';
    ctx.strokeStyle = mine ? (sel ? '#c8f5a0' : '#8cc8ff') : '#ff8c78'; ctx.lineWidth = 1.2 * s;
    ctx.fillRect(x - w / 2, y - h / 2, w, h); ctx.strokeRect(x - w / 2, y - h / 2, w, h);
    ctx.lineWidth = 1.1 * s; ctx.beginPath();
    const ic = u.def.icon, l = x - w / 2, t = y - h / 2, r = x + w / 2, b = y + h / 2;
    if (ic === 'inf' || ic === 'mg' || ic === 'at' || ic === 'sn') { ctx.moveTo(l, t); ctx.lineTo(r, b); ctx.moveTo(r, t); ctx.lineTo(l, b); }
    if (ic === 'mg') { ctx.moveTo(x, t); ctx.lineTo(x, b); }
    if (ic === 'at') { ctx.moveTo(l, b); ctx.lineTo(x, t); ctx.lineTo(r, b); }
    if (ic === 'sn') { ctx.moveTo(x - 3 * s, y); ctx.lineTo(x + 3 * s, y); }
    if (ic === 'mor') { ctx.moveTo(x, b - 2 * s); ctx.lineTo(x, t + 2 * s); ctx.moveTo(x - 3 * s, t + 5 * s); ctx.lineTo(x, t + 2 * s); ctx.lineTo(x + 3 * s, t + 5 * s); ctx.moveTo(x + 1.5 * s, b - 2 * s); ctx.arc(x, b - 2 * s, 1.5 * s, 0, TAU); }
    if (ic === 'tank' || ic === 'ifv' || ic === 'td') { ctx.ellipse(x, y, w * 0.32, h * 0.25, 0, 0, TAU); }
    if (ic === 'ifv') { ctx.moveTo(l, t); ctx.lineTo(r, b); ctx.moveTo(r, t); ctx.lineTo(l, b); }
    if (ic === 'td') { ctx.moveTo(l, b); ctx.lineTo(x, t); ctx.lineTo(r, b); }
    if (ic === 'rec') { ctx.moveTo(l, b); ctx.lineTo(r, t); ctx.moveTo(x - 4 * s, b - 2 * s); ctx.arc(x - 5.5 * s, b - 2 * s, 1.5 * s, 0, TAU); ctx.moveTo(x + 7 * s, b - 2 * s); ctx.arc(x + 5.5 * s, b - 2 * s, 1.5 * s, 0, TAU); }
    if (ic === 'aa') { ctx.moveTo(l + 3 * s, b); ctx.quadraticCurveTo(x, t - 4 * s, r - 3 * s, b); }
    ctx.stroke();
    // health / strength bar
    let frac;
    if (u.kind === 'veh') frac = Math.max(0, u.hp / u.def.hp); else frac = u.live.length / u.soldiers.length;
    ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(l, b + 1.5 * s, w, 3 * s);
    ctx.fillStyle = frac > 0.6 ? '#9fe07a' : frac > 0.3 ? '#f0c050' : '#f06a50'; ctx.fillRect(l, b + 1.5 * s, w * frac, 3 * s);
    if (u.kind === 'squad' && u.state !== 'ok') {
      ctx.fillStyle = u.state === 'broken' ? '#ff6a50' : u.state === 'pinned' ? '#ffb050' : '#ffe08a';
      ctx.font = `700 ${9 * s}px "Barlow Condensed",sans-serif`; ctx.textAlign = 'left';
      ctx.fillText(u.state === 'broken' ? 'ROUTING' : u.state === 'pinned' ? 'PINNED' : 'SUPPRESSED', r + 2 * s, y + 3 * s);
    }
    if (u.kind === 'veh' && (u.immobile || u.gunDmg)) { ctx.fillStyle = '#ffb050'; ctx.font = `700 ${9 * s}px "Barlow Condensed",sans-serif`; ctx.textAlign = 'left'; ctx.fillText(u.immobile ? 'IMMOBILE' : 'GUN DMG', r + 2 * s, y + 3 * s); }
  }
  drawMinimap(mc, ui) {
    const g = this.g, m = g.map, c = mc.getContext('2d'), W = mc.width, H = mc.height, sx = W / m.W, sy = H / m.H;
    c.drawImage(this.terrain, 0, 0, W, H);
    c.globalAlpha = 0.55; c.drawImage(this.fog, 0, 0, W, H); c.globalAlpha = 1;
    for (const f of g.map.flags) { c.fillStyle = f.owner === g.playerTeam ? '#8cc8ff' : f.owner === -1 ? '#e8e2c8' : '#ff8c78'; c.beginPath(); c.arc(f.x * sx, f.y * sy, 4, 0, TAU); c.fill(); c.fillStyle = '#111'; c.font = '700 8px sans-serif'; c.textAlign = 'center'; c.fillText(f.letter, f.x * sx, f.y * sy + 3); }
    for (const u of g.units) { if (!u.alive || (u.team !== g.playerTeam && !g.seenU(u, g.playerTeam))) continue; c.fillStyle = u.team === g.playerTeam ? (ui.sel.has(u) ? '#d8ffb0' : '#8cc8ff') : '#ff6a50'; const s = u.kind === 'veh' ? 4 : 3; c.fillRect(u.x * sx - s / 2, u.y * sy - s / 2, s, s); }
    const [x0, y0] = this.s2w(0, 0), [x1, y1] = this.s2w(this.cv.clientWidth, this.cv.clientHeight);
    c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(x0 * sx, y0 * sy, (x1 - x0) * sx, (y1 - y0) * sy);
  }
}
