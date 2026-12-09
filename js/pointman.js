'use strict';
// ---------- Point Man: take the rifle of one soldier and fight as him ----------
// His nerve is the player's handicap: fear sways his aim, narrows his vision and rings his ears.
// His squad follows his lead, fires on what he fires on, and takes heart (or fright) from what he does.

const PM_W = { // per weapon: seconds between rounds, magazine, reload, full-auto, recoil
  m70: { iv: 0.1, mag: 30, rl: 2.3, auto: true, kick: 0.011 }, m72: { iv: 0.1, mag: 40, rl: 2.6, auto: true, kick: 0.009 },
  m84: { iv: 0.085, mag: 100, rl: 5.5, auto: true, kick: 0.012, heavy: true }, m53: { iv: 0.052, mag: 50, rl: 5.5, auto: true, kick: 0.013, heavy: true },
  m59: { iv: 0.22, mag: 10, rl: 3.0, kick: 0.02 }, m48: { iv: 1.25, mag: 5, rl: 3.2, kick: 0.04, heavy: true }, m76: { iv: 0.45, mag: 10, rl: 2.6, kick: 0.035, heavy: true },
  m57: { iv: 0.22, mag: 8, rl: 1.8, kick: 0.03, pistol: true },
};

class PointMan {
  constructor(ui, s) {
    this.ui = ui; this.r = ui.r; this.g = ui.game;
    this.cam0 = { dist: this.r.dist, pitch: this.r.pitch };
    this.move = { x: 0, y: 0 }; this.keys = {}; this.aim = { x: 0, y: 0, sx: 0, sy: 0 }; this.firing = false; this.ads = false;
    this.recoil = 0; this.swayT = Math.random() * 10; this.heartT = 0; this.seenFx = new WeakSet(); this.fear0 = 0; this.lastFire = -9;
    this.touchAim = null; this.touchMove = null; this.launcher = false;
    ui.mouse.x = (this.r.cv.clientWidth || innerWidth) * 0.62; ui.mouse.y = (this.r.cv.clientHeight || innerHeight) * 0.4;
    document.body.classList.add('pmode'); $('pm').hidden = false; ui.closeDossier && ui.closeDossier();
    ui.sel.clear(); ui.order = null; ui.artyMode = null; ui.follow = null;
    if (ui.speed !== 1) ui.setSpeed(1);
    this.enter(s);
  }
  enter(s) {
    if (this.s) this.release();
    this.s = s; this.sq = s.squad; s.pm = true; this.sq.pmS = s; this.sq.pmFollow = this.sq.pmFollow !== false; this.sq.stop();
    const pw = PM_W[s.wk] || PM_W.m70; this.pw = pw;
    if (s.mag === undefined) s.mag = pw.mag; if (s.nades === undefined) s.nades = s.w.type === 'mortar' ? 0 : 2;
    s.reloadT = 0; this.deadT = 0; this.launcher = false;
    if (s.w.type === 'mortar') { this.pw = PM_W.m57; s.mag = Math.min(s.mag, 8); } // the mortarman fights with his pistol
    this.r.pmCam = true; this.r.pitch = 0.82;
    $('pmname').innerHTML = `<b>${esc(s.p.rank)} ${esc(s.p.first)} ${esc(s.p.last)}</b><span>${esc(s.role)} · ${esc(this.sq.name)}</span>`;
    this.ui.flashMsg(`You are ${s.p.first} ${s.p.last}, ${s.p.age}. ${s.p.traits && s.p.traits.length ? s.p.traits.map(t => t[0]).join(', ') + '.' : ''}`);
    $('pmfollow').textContent = this.sq.pmFollow ? 'Hold' : 'Follow';
    $('pmnade').hidden = !s.nades; this.updateHud(true);
  }
  release() { const s = this.s; if (!s) return; s.pm = false; s.moving = false; s.run = false; s.tx = s.x; s.ty = s.y; if (this.sq.pmS === s) this.sq.pmS = null; this.sq.stop(); }
  exit() {
    this.release(); this.s = null;
    if (this.r.fogU && this.r.fogU.uCut) this.r.fogU.uCut.value.w = 0;
    this.r.pmCam = false; this.r.dist = this.cam0.dist; this.r.pitch = this.cam0.pitch;
    document.body.classList.remove('pmode'); $('pm').hidden = true; $('pmx').style.display = 'none'; $('pmme').style.display = 'none'; $('pmvig').style.opacity = 0;
    this.ui.pm = null;
  }
  // screen-space basis of the ground: which world direction is "up" and "right" on screen
  basis() { const y = this.r.yaw; return { fx: -Math.cos(y), fy: -Math.sin(y), rx: Math.sin(y), ry: -Math.cos(y) }; }
  // ---------- input ----------
  key(k, down, e) {
    this.keys[k] = down; if (!down) return;
    if (k === 'v' || k === 'escape') { this.exit(); return; }
    if (k === 'c') this.cycleStance();
    if (k === 'g') this.grenade();
    if (k === 'f') this.toggleFollow();
    if (k === 'r') this.reload();
    if (k === '2' && this.s.at && this.s.atAmmo > 0) { this.launcher = !this.launcher; this.ui.flashMsg(this.launcher ? this.s.at.name + ' ready' : this.s.w.name); }
    if (k === '1') this.launcher = false;
    if (k === 'q') this.r.rotate(-1); if (k === 'e') this.r.rotate(1);
    if (k === 'p') this.ui.togglePause();
    if (k === ' ' && e) e.preventDefault();
  }
  mouseDown(e) { if (e.button === 0) this.firing = true; if (e.button === 2) this.ads = true; }
  mouseUp(e) { if (e.button === 0) this.firing = false; if (e.button === 2) this.ads = false; }
  wheel(d) { this.zoomK = clamp((this.zoomK || 1) * (d > 0 ? 1.12 : 1 / 1.12), 0.6, 2.2); }
  touchStart(t, x, y) {
    const W = innerWidth;
    if (x < W * 0.42 && !this.touchMove) { this.touchMove = { id: t.identifier, x0: x, y0: y }; const st = $('pmstick'); st.style.left = x + 'px'; st.style.top = y + 'px'; st.classList.add('on'); }
    else if (!this.touchAim) { this.touchAim = { id: t.identifier }; this.setTouchAim(x, y); }
  }
  touchMoveEv(t, x, y) {
    if (this.touchMove && t.identifier === this.touchMove.id) { const dx = x - this.touchMove.x0, dy = y - this.touchMove.y0, l = Math.hypot(dx, dy), m = Math.min(1, l / 60); this.move.x = l ? dx / l * m : 0; this.move.y = l ? dy / l * m : 0; $('pmstick').firstElementChild.style.transform = `translate(${this.move.x * 40}px,${this.move.y * 40}px)`; this.sprintT = m > 0.95 ? (this.sprintT || 0) : 0; }
    if (this.touchAim && t.identifier === this.touchAim.id) this.setTouchAim(x, y);
  }
  touchEnd(t) {
    if (this.touchMove && t.identifier === this.touchMove.id) { this.touchMove = null; this.move.x = this.move.y = 0; $('pmstick').classList.remove('on'); $('pmstick').firstElementChild.style.transform = ''; }
    if (this.touchAim && t.identifier === this.touchAim.id) this.touchAim = null;
  }
  setTouchAim(x, y) { this.ui.mouse.x = x; this.ui.mouse.y = y; }
  bindButtons() {
    const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); on(); }); if (off) { b.addEventListener('pointerup', e => { e.preventDefault(); off(); }); b.addEventListener('pointerleave', () => off()); b.addEventListener('pointercancel', () => off()); } };
    hold('pmfire', () => { if (this.ui.pm) this.ui.pm.firing = true; }, () => { if (this.ui.pm) this.ui.pm.firing = false; });
    hold('pmads', () => { if (this.ui.pm) this.ui.pm.ads = !this.ui.pm.ads; });
    hold('pmcrouch', () => this.ui.pm && this.ui.pm.cycleStance());
    hold('pmnade', () => this.ui.pm && this.ui.pm.grenade());
    hold('pmfollow', () => this.ui.pm && this.ui.pm.toggleFollow());
    hold('pmexit', () => this.ui.pm && this.ui.pm.exit());
  }
  cycleStance() { const s = this.s; s.pose = s.pose === 'stand' ? 'crouch' : s.pose === 'crouch' ? 'prone' : 'stand'; $('pmcrouch').textContent = { stand: 'Crouch', crouch: 'Prone', prone: 'Stand' }[s.pose]; }
  toggleFollow() { this.sq.pmFollow = !this.sq.pmFollow; this.sq.slots = null; $('pmfollow').textContent = this.sq.pmFollow ? 'Hold' : 'Follow'; this.ui.flashMsg(this.sq.pmFollow ? 'Squad: on me!' : 'Squad: hold here'); }
  reload() { const s = this.s; if (s.reloadT > 0 || s.mag >= this.pw.mag) return; s.reloadT = this.pw.rl * (s.fear > 60 ? 1.35 : 1); }
  // ---------- per frame ----------
  update(dt) {
    const s = this.s, g = this.g, r = this.r, ui = this.ui; if (!s) return;
    if (!s.alive) { this.onDeath(dt); return; }
    const b = this.basis(), f = clamp(s.fear / Math.max(0.6, s.courage), 0, 100);
    // movement: screen-relative, slowed by stance, wounds, aiming and terrain
    let mx = this.move.x, my = this.move.y;
    if (this.keys.w || this.keys.arrowup) my -= 1; if (this.keys.s || this.keys.arrowdown) my += 1; if (this.keys.a || this.keys.arrowleft) mx -= 1; if (this.keys.d || this.keys.arrowright) mx += 1;
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    const wx = b.rx * mx - b.fx * my, wy = b.ry * mx - b.fy * my, wl = Math.hypot(wx, wy);
    const sprint = (this.keys.shift || (this.touchMove && Math.hypot(this.move.x, this.move.y) > 0.97)) && !this.ads && !this.firing;
    if (sprint && s.pose !== 'stand') s.pose = 'stand';
    const pose = s.pose || 'stand', c = g.map.costs[0][g.map.idx(s.x, s.y)];
    const base = pose === 'prone' ? 0.9 : pose === 'crouch' ? 2.1 : sprint ? 5.8 : 3.4;
    const sp = base * (this.ads ? 0.55 : 1) * (s.fit || 1) * (s.hp < 40 ? 0.72 : 1) / Math.min(c === Infinity ? 1 : c, 3);
    if (wl > 0.05) {
      const step = sp * dt * Math.min(1, wl);
      let nx = s.x + wx / wl * step, ny = s.y + wy / wl * step;
      if (!g.map.passable(nx, ny, 'foot')) { if (g.map.passable(nx, s.y, 'foot')) ny = s.y; else if (g.map.passable(s.x, ny, 'foot')) nx = s.x; else { nx = s.x; ny = s.y; } }
      s.x = nx; s.y = ny; s.moving = true; s.run = sprint; s.vel = sp * Math.min(1, wl); this.moveA = Math.atan2(wy, wx);
    } else { s.moving = false; s.run = false; s.vel = 0; }
    s.tx = s.x; s.ty = s.y; s.cower = false; s.evade = null;
    // aim point: the cursor on the ground (mouse or right thumb)
    if (ui.touch && !this.touchAim) { // no thumb on the aim side: look where he walks
      if (wl > 0.05) { const ax = s.x + wx / wl * 30, ay = s.y + wy / wl * 30, sp2 = r.w2s(ax, ay, 0); if (sp2) { ui.mouse.x += (sp2[0] - ui.mouse.x) * Math.min(1, dt * 3); ui.mouse.y += (sp2[1] - ui.mouse.y) * Math.min(1, dt * 3); } }
    }
    const w = r.s2w(ui.mouse.x, ui.mouse.y);
    if (w) { this.aim.x = w[0]; this.aim.y = w[1]; }
    const aimA = Math.atan2(this.aim.y - s.y, this.aim.x - s.x), aimD = dist(s.x, s.y, this.aim.x, this.aim.y);
    s.face = (s.run && !this.firing) ? this.moveA : aimA;
    // fear: sway, tunnel vision, heartbeat, ringing ears
    this.swayT += dt;
    const stance = pose === 'prone' ? 0.45 : pose === 'crouch' ? 0.72 : 1, adsK = this.ads ? 0.5 : 1;
    const amp = (0.006 + f * 0.00055) * stance * adsK * (s.moving ? 1.8 : 1);
    this.sway = (Math.sin(this.swayT * 1.3 + s.id) + Math.sin(this.swayT * 2.9 + 1.7) * 0.6 + Math.sin(this.swayT * 7.1) * f * 0.004) * amp;
    this.recoil = Math.max(0, this.recoil - dt * (0.12 + 0.1 * stance));
    const spread = (1 - (s.w.acc || 0.4)) * 0.045 * stance * adsK * (s.moving ? 2.2 : 1) + f * 0.00025 + this.recoil * 0.6;
    this.spread = spread;
    const jump = s.fear - this.fear0; this.fear0 = s.fear;
    if (jump > 14) { ui.sfx.ring && ui.sfx.ring(clamp(jump / 50, 0.15, 0.6)); r.shake = Math.min(3, r.shake + jump * 0.04); }
    for (const fx of g.fx) { if (fx.type !== 'boom' || this.seenFx.has(fx)) continue; this.seenFx.add(fx); const d = dist(fx.x, fx.y, s.x, s.y); if (d < fx.r * 3 + 12) { const k = clamp(1 - d / (fx.r * 3 + 12), 0, 1); ui.sfx.ring && ui.sfx.ring(0.3 + k * 0.7); s.fear = Math.min(100, s.fear + k * 35 / s.courage); r.shake = Math.min(6, r.shake + k * 4); } }
    if (f > 30) { this.heartT -= dt; if (this.heartT <= 0) { this.heartT = 60 / (62 + f * 1.1); ui.sfx.heart && ui.sfx.heart(clamp((f - 30) / 60, 0.15, 1)); } }
    $('pmvig').style.opacity = clamp((f - 15) / 85, 0, 0.95).toFixed(2);
    $('pmvig').classList.toggle('hurt', s.hp < 45);
    // weapons
    if (s.reloadT > 0) { s.reloadT -= dt; if (s.reloadT <= 0) { s.mag = this.pw.mag; s.reloadT = 0; } }
    s.cd = Math.max(0, (s.cd || 0) - dt);
    if (this.firing && !g.over && !ui.paused) {
      if (this.launcher) { if (s.cd <= 0) this.fireLauncher(); }
      else if (s.reloadT <= 0 && s.cd <= 0) {
        if (s.mag <= 0) this.reload();
        else { this.shoot(aimA + this.sway, aimD); s.cd = this.pw.iv; if (!this.pw.auto) this.firing = false; }
      }
    }
    // squad: what he does, they feel
    const sq = this.sq;
    if (sq.sup > 35) {
      const e = sq.targets[0], away = e && s.moving && Math.cos(this.moveA - Math.atan2(e.u.y - s.y, e.u.x - s.x)) < -0.4;
      if (away && sprint) sq.morale -= dt * 5; else if (g.time - this.lastFire < 1.5) { sq.morale = Math.min(100 * (sq.def.morale || 1), sq.morale + dt * 2.5); sq.sup = Math.max(0, sq.sup - dt * 4); }
    }
    // camera: close behind him, leaning toward where he aims
    const scrX = (ui.mouse.x / Math.max(1, r.cv.clientWidth) - 0.5) * 2, scrY = (ui.mouse.y / Math.max(1, r.cv.clientHeight) - 0.5) * 2;
    const look = (this.ads ? 46 : 22) * (this.zoomK || 1);
    const tx = s.x + (b.rx * scrX - b.fx * scrY) * look, ty = s.y + (b.ry * scrX - b.fy * scrY) * look;
    const k = Math.min(1, dt * 5); r.cam.x += (tx - r.cam.x) * k; r.cam.y += (ty - r.cam.y) * k;
    const D = (this.ads ? 62 : 44) * (this.zoomK || 1); r.dist += (D - r.dist) * Math.min(1, dt * 4);
    if (r.fogU && r.fogU.uCut) { r.fogU.uCut.value.set(s.x, r.hAt(s.x, s.y) + 1.2, s.y, 9); r.fogU.uCutCam.value.copy(r.camera.position); }
    this.updateHud();
  }
  shoot(a, aimD) {
    const s = this.s, g = this.g, w = s.w, pw = this.pw, map = g.map;
    const ang = a + gauss() * this.spread, dx = Math.cos(ang), dy = Math.sin(ang), range = w.range * 1.25;
    let best = null, bt = 1e9, bveh = null;
    for (const sq of g.squads) { if (sq.team === s.squad.team || dist(sq.x, sq.y, s.x, s.y) > range + 30) continue;
      for (const o of sq.soldiers) { if (!o.alive) continue; const ox = o.x - s.x, oy = o.y - s.y, t = ox * dx + oy * dy; if (t < 1 || t > range) continue;
        const perp = Math.abs(ox * dy - oy * dx), hr = 0.45 * (o.pose === 'prone' ? 0.55 : o.pose === 'crouch' ? 0.8 : 1);
        if (perp < 3.5 && t < bt + 30) { o.fear = Math.min(100, o.fear + w.sup * (1 - perp / 3.5) * 1.4 / o.courage); sq.suppress(w.sup * 0.35 * (1 - perp / 3.5)); }
        if (perp < hr && t < bt) { best = o; bt = t; } } }
    for (const v of g.vehicles) { if (v.team === s.squad.team || !v.alive) continue; const ox = v.x - s.x, oy = v.y - s.y, t = ox * dx + oy * dy; if (t < 1 || t > range || t > bt) continue; if (Math.abs(ox * dy - oy * dx) < v.def.wid * 0.5 + 0.4) { bveh = v; bt = t; best = null; } }
    let ex = s.x + dx * Math.min(range, aimD + 12), ey = s.y + dy * Math.min(range, aimD + 12);
    const zh = s.pose === 'prone' ? 0.45 : s.pose === 'crouch' ? 1.0 : 1.45;
    if (best || bveh) { const tx = best ? best.x : bveh.x, ty = best ? best.y : bveh.y, f = map.fireLine(s.x, s.y, zh, tx, ty, best ? (best.pose === 'prone' ? 0.3 : 1.1) : 1.5); if (f < 1) { ex = s.x + (tx - s.x) * f; ey = s.y + (ty - s.y) * f; best = null; bveh = null; } }
    else { const f = map.fireLine(s.x, s.y, zh, ex, ey, 0.2); if (f < 1) { ex = s.x + (ex - s.x) * f; ey = s.y + (ey - s.y) * f; } }
    if (best) {
      const cov = coverVs(best.x, best.y, s.x, s.y) * (best.duck ? 0.5 : 1); best.squad.underFire(s);
      if (RNG() < Math.max(0.15, cov)) { best.hit(w.dmg * rand(0.8, 1.2), s); ex = best.x; ey = best.y; s.p.hits = (s.p.hits || 0); }
      else { ex = best.x + rand(-0.6, 0.6); ey = best.y + rand(-0.6, 0.6); }
      this.sq.forced = best.squad; this.sq.forcedT = g.time;
    } else if (bveh) { g.hitVehicle(bveh, s.x, s.y, w.pen, w.dmg * 0.15, s); bveh.shake && bveh.shake(0.3); ex = bveh.x; ey = bveh.y; this.sq.forced = bveh; }
    g.tracer(s.x, s.y, ex, ey, w.type === 'mg' ? 'mg' : 'rifle');
    s.flash = 0.08; s.reveal = 2.5; s.lastShot = g.time; s.p.shots++; s.mag--; this.lastFire = g.time;
    this.recoil = Math.min(0.12, this.recoil + pw.kick); this.r.shake = Math.min(1.2, this.r.shake + (pw.heavy ? 0.5 : 0.25));
    if (this.ui.sfx.shot) this.ui.sfx.shot(pw.heavy ? 'heavy' : pw.pistol ? 'pistol' : 'rifle'); else g.sound(w.snd, s.x, s.y);
  }
  fireLauncher() {
    const s = this.s, g = this.g; if (!s.at || s.atAmmo <= 0) { this.launcher = false; return; }
    let t = null, bd = 9; for (const v of g.vehicles) { if (v.team === s.squad.team || !v.alive) continue; const d = dist(v.x, v.y, this.aim.x, this.aim.y); if (d < bd) { bd = d; t = v; } }
    if (!t) t = { x: this.aim.x, y: this.aim.y, kind: 'pt', alive: true };
    if (dist(s.x, s.y, t.x, t.y) > s.at.range * 1.2) { this.ui.flashMsg('Out of range'); this.firing = false; return; }
    s.atAmmo--; s.cd = s.at.rof; s.flash = 0.15; s.reveal = 3; s.face = Math.atan2(t.y - s.y, t.x - s.x); this.firing = false;
    g.fireRocket(s, t, s.at, (this.ads ? 1.05 : 0.8) * (s.moving ? 0.6 : 1) * (1 - clamp(s.fear / 160, 0, 0.5)));
    if (!s.atAmmo) { this.launcher = false; this.ui.flashMsg('Launcher empty'); }
  }
  grenade() {
    const s = this.s; if (!s || !s.nades || (this.nadeT || 0) > this.g.time) return;
    const d = dist(s.x, s.y, this.aim.x, this.aim.y), k = Math.min(1, 32 / Math.max(1, d));
    s.nades--; this.nadeT = this.g.time + 1.2; this.g.throwGrenade(s, s.x + (this.aim.x - s.x) * k, s.y + (this.aim.y - s.y) * k); s.reveal = 2;
    $('pmnade').hidden = !s.nades;
  }
  onDeath(dt) {
    const ui = this.ui;
    if (!this.deadT) { this.deadT = 3; ui.flashMsg(`${this.s.p.first} ${this.s.p.last} is down.`); ui.openDossier(this.s); $('pmvig').style.opacity = 1; this.firing = false; }
    this.deadT -= dt;
    if (this.deadT <= 0) {
      const next = this.sq.alive && this.sq.soldiers.find(o => o.alive && !o.pm);
      ui.closeDossier();
      if (next) { this.enter(next); } else { ui.flashMsg('The squad is gone.'); this.exit(); }
    }
  }
  updateHud(force) {
    const s = this.s; if (!s) return;
    const me = this.r.w2s(s.x, s.y, 2.4), mk = $('pmme'); if (me) { mk.style.display = 'block'; mk.style.transform = `translate(${me[0]}px,${me[1]}px)`; } else mk.style.display = 'none';
    const W = this.r.w2s(this.aim.x, this.aim.y, 1.0), x = $('pmx');
    if (W) { const d = dist(s.x, s.y, this.aim.x, this.aim.y), p2 = this.r.w2s(this.aim.x + Math.cos(this.r.yaw) * d * this.spread * 2, this.aim.y + Math.sin(this.r.yaw) * d * this.spread * 2, 1.0); const rad = p2 ? clamp(Math.hypot(p2[0] - W[0], p2[1] - W[1]), 8, 120) : 16;
      x.style.display = 'block'; x.style.transform = `translate(${W[0]}px,${W[1]}px)`; x.style.width = x.style.height = (rad * 2) + 'px'; x.classList.toggle('far', d > (this.launcher ? s.at.range : s.w.range)); x.classList.toggle('lnch', this.launcher); }
    this.hudT = (this.hudT || 0) - 1; if (this.hudT > 0 && !force) return; this.hudT = 6;
    const lw = this.launcher ? s.at.name + ` · ${s.atAmmo} left` : `${s.reloadT > 0 ? 'Reloading…' : s.mag + ' / ' + this.pw.mag}`;
    $('pmammo').innerHTML = `<b>${esc(this.launcher ? '' : (WEAPON_MODEL_NAME[s.kit && s.kit.model] || s.w.name).split(' (')[0])}</b> ${lw}${s.nades ? ` · <span>${s.nades} grenade${s.nades > 1 ? 's' : ''}</span>` : ''}${s.at && s.atAmmo && !this.launcher ? ` · <span>${esc(s.at.name)} ×${s.atAmmo} [2]</span>` : ''}`;
    $('pmnerve').style.width = clamp(100 - s.fear, 2, 100) + '%'; const th = s.squad.th; let cw = '';
    if (th) { const m = coverVs(s.x, s.y, th.x, th.y), k = coverWord(m); cw = k === 'none' ? ' · Exposed' : ` · ${k} cover${COVER_SRC ? ': ' + COVER_SRC : ''}`; }
    $('pmnerve').parentElement.dataset.l = (s.fear > 70 ? 'Terrified' : s.fear > 40 ? 'Shaken' : 'Steady') + cw;
    $('pmhint').textContent = this.ui.touch ? (this.sq.pmFollow ? 'Squad following you' : 'Squad holding') : `WASD move · mouse aim · LMB fire · RMB aim · Shift sprint · C stance · G grenade · R reload · F ${this.sq.pmFollow ? 'hold' : 'follow'} · V command`;
  }
}
