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
    this.lookA = s.face || 0; this.lookP = 0.1; this.hitT = 0;
    document.body.classList.add('pmode'); $('pm').hidden = false; ui.closeDossier && ui.closeDossier();
    ui.sel.clear(); ui.order = null; ui.artyMode = null; ui.follow = null;
    if (ui.speed !== 1) ui.setSpeed(1);
    this.enter(s);
  }
  enter(s) {
    if (this.s) this.release();
    this.s = s; this.sq = s.squad; s.pm = true; this.sq.pmS = s; this.sq.pmFollow = this.sq.pmFollow !== false; this.sq.stop();
    const pw = PM_W[s.wk] || PM_W.m70; this.pw = pw;
    if (s.mag === undefined) { s.mag = s.w.type === 'mortar' ? pw.mag : Math.min(pw.mag, s.ammo); if (s.w.type !== 'mortar') s.ammo -= s.mag; } if (s.nades === undefined) s.nades = s.w.type === 'mortar' ? 0 : 2;
    s.reloadT = 0; this.deadT = 0; this.launcher = false;
    if (s.w.type === 'mortar') { this.pw = PM_W.m57; s.mag = Math.min(s.mag, 8); } // the mortarman fights with his pistol
    this.r.pmCam = true; this.lookA = s.face || this.lookA; this.lookP = 0.1;
    $('pmname').innerHTML = `<b>${esc(s.p.rank)} ${esc(s.p.first)} ${esc(s.p.last)}</b><span>${esc(s.role)} · ${esc(this.sq.name)}</span>`;
    this.ui.flashMsg(`You are ${s.p.first} ${s.p.last}, ${s.p.age}. ${s.p.traits && s.p.traits.length ? s.p.traits.map(t => t[0]).join(', ') + '.' : ''}`);
    $('pmfollow').textContent = this.sq.pmFollow ? 'Hold' : 'Follow';
    $('pmnade').hidden = !s.nades; this.updateHud(true);
  }
  release() { const s = this.s; if (!s) return; this.lastS = { x: s.x, y: s.y }; s.pm = false; s.moving = false; s.run = false; s.tx = s.x; s.ty = s.y; if (this.sq.pmS === s) this.sq.pmS = null; this.sq.stop(); }
  exit() {
    this.release(); this.s = null;
    if (this.r.fogU && this.r.fogU.uCut) this.r.fogU.uCut.value.w = 0;
    const s0 = this.lastS; if (s0) { this.r.cam.x = s0.x; this.r.cam.y = s0.y; }
    this.r.pmCam = false; this.r.fpv = null; this.r.dist = this.cam0.dist; this.r.pitch = this.cam0.pitch;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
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
    if (k === '=' || k === '+' || k === ']') this.scopeStep(1); if (k === '-' || k === '[') this.scopeStep(-1);
    if (k === 'z') { this.fp = !this.fp; this.ui.flashMsg(this.fp ? 'First-person view' : 'Over-the-shoulder view'); }
    if (k === 'q') this.lookA -= 0.35; if (k === 'e') this.lookA += 0.35;
    if (k === 'p') this.ui.togglePause();
    if (k === ' ' && e) e.preventDefault();
  }
  mouseDown(e) {
    // first click captures the mouse so moving it turns his head; if the browser refuses, plain mouse movement still turns him
    if (!document.pointerLockElement && this.r.cv.requestPointerLock && !this.ui.touch) { try { const pr = this.r.cv.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch (err) { } }
    if (e.button === 0) this.firing = true; if (e.button === 2) this.ads = true;
  }
  // turn the head: dx,dy in screen pixels
  look(dx, dy, k = 1) { const z = this.ads ? (this.scopedNow ? 1.6 / (this.scopeMag || 4) : 0.45) : 1; this.lookA += dx * 0.0026 * k * z; this.lookP = clamp(this.lookP + dy * 0.0022 * k * z, -0.45, 0.75); }
  mouseUp(e) { if (e.button === 0) this.firing = false; if (e.button === 2) this.ads = false; }
  wheel(d) { if (this.scopedNow) return this.scopeStep(d > 0 ? -1 : 1); this.zoomK = clamp((this.zoomK || 1) * (d > 0 ? 1.12 : 1 / 1.12), 0.7, 1.8); }
  // telescopic sight: from about 4x up to 24x, in steps
  scopeStep(n) { const L = [4, 6, 8, 10, 12, 16, 20, 24]; let i = L.indexOf(this.scopeMag || 4); if (i < 0) i = 0; i = clamp(i + n, 0, L.length - 1); this.scopeMag = L[i]; const el = $('pmmag'); if (el) el.textContent = this.scopeMag + '×'; }
  touchStart(t, x, y) {
    const W = innerWidth;
    if (x < W * 0.42 && !this.touchMove) { this.touchMove = { id: t.identifier, x0: x, y0: y }; const st = $('pmstick'); st.style.left = x + 'px'; st.style.top = y + 'px'; st.classList.add('on'); }
    else if (!this.touchAim) { this.touchAim = { id: t.identifier, x, y }; }
  }
  touchMoveEv(t, x, y) {
    if (this.touchMove && t.identifier === this.touchMove.id) { const dx = x - this.touchMove.x0, dy = y - this.touchMove.y0, l = Math.hypot(dx, dy), m = Math.min(1, l / 60); this.move.x = l ? dx / l * m : 0; this.move.y = l ? dy / l * m : 0; $('pmstick').firstElementChild.style.transform = `translate(${this.move.x * 40}px,${this.move.y * 40}px)`; this.sprintT = m > 0.95 ? (this.sprintT || 0) : 0; }
    if (this.touchAim && t.identifier === this.touchAim.id) { this.look(x - this.touchAim.x, y - this.touchAim.y, 1.5); this.touchAim.x = x; this.touchAim.y = y; }
  }
  touchEnd(t) {
    if (this.touchMove && t.identifier === this.touchMove.id) { this.touchMove = null; this.move.x = this.move.y = 0; $('pmstick').classList.remove('on'); $('pmstick').firstElementChild.style.transform = ''; }
    if (this.touchAim && t.identifier === this.touchAim.id) this.touchAim = null;
  }
  bindButtons() {
    const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); on(); }); if (off) { b.addEventListener('pointerup', e => { e.preventDefault(); off(); }); b.addEventListener('pointerleave', () => off()); b.addEventListener('pointercancel', () => off()); } };
    hold('pmfire', () => { if (this.ui.pm) this.ui.pm.firing = true; }, () => { if (this.ui.pm) this.ui.pm.firing = false; });
    hold('pmads', () => { if (this.ui.pm) this.ui.pm.ads = !this.ui.pm.ads; });
    hold('pmcrouch', () => this.ui.pm && this.ui.pm.cycleStance());
    hold('pmnade', () => this.ui.pm && this.ui.pm.grenade());
    hold('pmfollow', () => this.ui.pm && this.ui.pm.toggleFollow());
    hold('pmzin', () => this.ui.pm && this.ui.pm.scopeStep(1)); hold('pmzout', () => this.ui.pm && this.ui.pm.scopeStep(-1));
    hold('pmexit', () => this.ui.pm && this.ui.pm.exit());
  }
  cycleStance() { const s = this.s; s.pose = s.pose === 'stand' ? 'crouch' : s.pose === 'crouch' ? 'prone' : 'stand'; $('pmcrouch').textContent = { stand: 'Crouch', crouch: 'Prone', prone: 'Stand' }[s.pose]; }
  toggleFollow() { this.sq.pmFollow = !this.sq.pmFollow; this.sq.slots = null; $('pmfollow').textContent = this.sq.pmFollow ? 'Hold' : 'Follow'; this.ui.flashMsg(this.sq.pmFollow ? 'Squad: on me!' : 'Squad: hold here'); }
  reload() { const s = this.s; if (s.reloadT > 0 || s.mag >= this.pw.mag) return; if (s.w.type !== 'mortar' && s.ammo <= 0) { if (s.mag <= 0) this.ui.flashMsg('Out of ammunition: get to a supply truck'); return; } s.reloadT = this.pw.rl * (s.fear > 60 ? 1.35 : 1); }
  // ---------- per frame ----------
  update(dt) {
    const s = this.s, g = this.g, r = this.r, ui = this.ui; if (!s) return;
    if (!s.alive) { this.onDeath(dt); return; }
    const f = clamp(s.fear / Math.max(0.6, s.courage), 0, 100);
    // movement: relative to where he is looking, slowed by stance, wounds, aiming and terrain
    let mx = this.move.x, my = this.move.y;
    if (this.keys.w || this.keys.arrowup) my -= 1; if (this.keys.s || this.keys.arrowdown) my += 1; if (this.keys.a || this.keys.arrowleft) mx -= 1; if (this.keys.d || this.keys.arrowright) mx += 1;
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    const fwx = Math.cos(this.lookA), fwy = Math.sin(this.lookA), rgx = -fwy, rgy = fwx;
    const wx = rgx * mx - fwx * my, wy = rgy * mx - fwy * my, wl = Math.hypot(wx, wy);
    const sprint = (this.keys.shift || (this.touchMove && Math.hypot(this.move.x, this.move.y) > 0.97 && this.move.y < -0.5)) && !this.ads && !this.firing;
    if (sprint && s.pose !== 'stand') s.pose = 'stand';
    const pose = s.pose || 'stand', c = g.map.costs[0][g.map.idx(s.x, s.y)];
    const base = pose === 'prone' ? 0.9 : pose === 'crouch' ? 2.1 : sprint ? 5.8 : 3.4;
    const sp = base * (this.ads ? 0.55 : 1) * (s.fit || 1) * (s.hp < 40 ? 0.72 : 1) / Math.min(c === Infinity ? 1 : c, 3);
    if (wl > 0.05) {
      const step = sp * dt * Math.min(1, wl);
      let nx = s.x + wx / wl * step, ny = s.y + wy / wl * step;
      const ok = (x, y) => g.map.passable(x, y, 'foot') && !this.wallBetween(s.x, s.y, x, y);
      if (!ok(nx, ny)) { if (ok(nx, s.y)) ny = s.y; else if (ok(s.x, ny)) nx = s.x; else { nx = s.x; ny = s.y; } }
      s.x = nx; s.y = ny; s.moving = true; s.run = sprint; s.vel = sp * Math.min(1, wl); this.moveA = Math.atan2(wy, wx);
    } else { s.moving = false; s.run = false; s.vel = 0; }
    s.tx = s.x; s.ty = s.y; s.cower = false; s.evade = null;
    // camera over his right shoulder, looking where he looks
    const SK = typeof SOLDIER_SCALE !== 'undefined' ? SOLDIER_SCALE / 1.35 : 1, ads = this.ads && !sprint, eyeH = (pose === 'prone' ? 0.55 : pose === 'crouch' ? 1.35 : 2.05) * SK;
    // hip: close over the right shoulder; aiming: his own eyes, looking down the rifle
    // his own eyes when aiming, in first-person view (Z), or whenever he is inside a house
    const inHouse = this.houseAt(s.x, s.y) >= 0, eyes = ads || this.fp || inHouse;
    const narrow = r.cv.clientWidth < r.cv.clientHeight, back = eyes ? -0.3 : (narrow ? 3.9 : 3.3) * (this.zoomK || 1) * (0.35 + 0.65 * SK), shoulder = eyes ? 0.04 : (narrow ? 0.62 : 1.0) * (0.4 + 0.6 * SK), gh = r.standAt ? r.standAt(s.x, s.y) : r.hAt(s.x, s.y);
    const cp = Math.cos(this.lookP), dirX = fwx * cp, dirY = fwy * cp, dirZ = -Math.sin(this.lookP);
    let ex = s.x - fwx * back + rgx * shoulder, ey = s.y - fwy * back + rgy * shoulder;
    let ez = gh + eyeH * (eyes ? 0.86 : 1) + (eyes ? -0.05 : 0.4 + Math.sin(this.lookP) * back * 0.6);
    ez = Math.max(ez, r.hAt(ex, ey) + 0.6); // never under a bank
    // the camera stays on his side of a wall: inside a house it never backs out through the plaster or the ceiling,
    // outside it never backs into someone else's house
    const bid = this.houseAt(s.x, s.y), hz = gh + eyeH;
    for (let t = 0.08; t <= 1.0001; t += 0.04) { const px = s.x + (ex - s.x) * t, py = s.y + (ey - s.y) * t; if (this.houseAt(px, py) !== bid || this.nearWall(px, py, bid)) { const k = Math.max(0, t - 0.06); ex = s.x + (ex - s.x) * k; ey = s.y + (ey - s.y) * k; ez = hz + (ez - hz) * k; break; } }
    if (bid >= 0) { const fr = r.floors && r.floors.get(bid); if (fr && fr.ch) ez = Math.min(ez, fr.ch - 0.25); }
    const bob = s.moving ? Math.sin(this.swayT * (sprint ? 13 : 8.5)) * (sprint ? 0.07 : 0.035) : 0;
    const scoped = ads && (s.wk === 'm76' || s.wk === 'm48');
    this.scopedNow = scoped; const mag = this.scopeMag || 4;
    let fov = (ads ? (scoped ? 64 / mag : 40) : 62) / (scoped ? 1 : this.zoomK || 1) * (1 - clamp(f / 400, 0, 0.12));
    const asp = r.cv.clientWidth / Math.max(1, r.cv.clientHeight);
    if (asp < 1.2) { const hf = fov * Math.PI / 180 * 1.25; fov = Math.min(95, 2 * Math.atan(Math.tan(hf / 2) / asp) * 180 / Math.PI); } // portrait: keep a useful width
    r.fpv = { x: ex, y: ey, z: ez + bob, dx: dirX, dy: dirY, dz: dirZ, fov, cx: s.x + fwx * 40, cy: s.y + fwy * 40, self: !eyes, bid };
    // aim: where the crosshair meets the ground (or the far end of his range if he looks at the sky)
    const W = r.cv.clientWidth, H = r.cv.clientHeight, cxS = W / 2, cyS = H * 0.5;
    const w = r.camera ? r.s2w(cxS, cyS) : null; let aimA = this.lookA, aimD = s.w.range;
    if (w) { const d = dist(s.x, s.y, w[0], w[1]); if (d > 2) { aimA = Math.atan2(w[1] - s.y, w[0] - s.x); aimD = Math.min(d, s.w.range * 1.3); } }
    // a little help: the shot bends onto a man close to the crosshair (more on a touch screen)
    const cone = (this.ui.touch ? 0.06 : 0.025) * (ads ? 0.6 : 1); let best = null, bd = cone;
    for (const sq of g.squads) { if (sq.team === s.squad.team) continue; for (const o of sq.soldiers) { if (!o.alive || !g.soldierVisible(o, s.squad.team)) continue; const d = dist(s.x, s.y, o.x, o.y); if (d > s.w.range * 1.2 || d < 2) continue; const da = Math.abs(angDiff(aimA, Math.atan2(o.y - s.y, o.x - s.x))); if (da < bd * (1 + 30 / d)) { bd = da; best = o; } } }
    if (best) { aimA = Math.atan2(best.y - s.y, best.x - s.x); aimD = dist(s.x, s.y, best.x, best.y); if (this.ui.touch && this.firing) this.lookA += angDiff(this.lookA, aimA) * Math.min(1, dt * 4); }
    this.aim.x = s.x + Math.cos(aimA) * aimD; this.aim.y = s.y + Math.sin(aimA) * aimD; this.aimLock = best;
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
    if (s.reloadT > 0) { s.reloadT -= dt; if (s.reloadT <= 0) { const n = s.w.type === 'mortar' ? this.pw.mag - s.mag : Math.min(this.pw.mag - s.mag, s.ammo); s.mag += n; if (s.w.type !== 'mortar') s.ammo -= n; s.reloadT = 0; } }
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
    if (r.fogU && r.fogU.uCut) { r.fogU.uCut.value.set(s.x, r.hAt(s.x, s.y) + 0.6, s.y, 2.2); }
    this.updateHud();
  }
  shoot(a, aimD) {
    const s = this.s, g = this.g, w = s.w, pw = this.pw, map = g.map;
    // on a touch screen the thumb can't hold a man-sized mark at 200 m: pull gently toward a spotted enemy near the crosshair
    if (this.ui.touch) { let bd = 0.04, ba = 0; for (const sq of g.squads) { if (sq.team === s.squad.team) continue; for (const o of sq.soldiers) { if (!o.alive || !g.seenS(o, s.squad.team)) continue; const dd = dist(o.x, o.y, s.x, s.y); if (dd > w.range * 1.2 || dd < 2) continue; const da = angDiff(a, Math.atan2(o.y - s.y, o.x - s.x)); if (Math.abs(da) < bd * Math.max(1, 60 / dd)) { bd = Math.abs(da) / Math.max(1, 60 / dd); ba = da; } } } a += ba * 0.75; }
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
    // the round is decided as it leaves the muzzle, and lands when it gets there
    let onHit = null;
    if (best) {
      const cov = coverVs(best.x, best.y, s.x, s.y) * (best.duck ? 0.5 : 1); best.squad.underFire(s);
      if (RNG() < Math.max(0.15, cov)) { const o = best, self = this; ex = o.x; ey = o.y; onHit = () => { if (!o.alive) return; o.hit(w.dmg * rand(0.8, 1.2), s); self.hitT = 0.18; if (!o.alive) self.killT = 0.6; }; }
      else { ex = best.x + rand(-0.6, 0.6); ey = best.y + rand(-0.6, 0.6); }
      this.sq.forced = best.squad; this.sq.forcedT = g.time;
    } else if (bveh) { const v = bveh; ex = v.x; ey = v.y; this.sq.forced = v; onHit = () => { if (!v.alive) return; g.hitVehicle(v, s.x, s.y, w.pen, w.dmg * 0.15, s); v.shake && v.shake(0.3); }; }
    s.rounds = (s.rounds || 0) + 1;
    const ez = onHit && best ? (best.pose === 'prone' ? 0.3 : 1.1) : onHit ? 1.5 : 0.05, a0 = Math.atan2(ey - s.y, ex - s.x);
    g.bullets.push({ x0: s.x, y0: s.y, z0: zh, x1: ex, y1: ey, z1: ez, t: 0, T: dist(s.x, s.y, ex, ey) / (w.mv || 750), tracer: w.tr ? s.rounds % w.tr === 0 : false, kind: w.type === 'mg' ? 'mg' : 'rifle', team: s.squad.team, hit: !!best && !!onHit, tgt: best || bveh || s, w, src: s, a: a0,
      onHit: b => { if (onHit) onHit(); if (!best || !onHit) g.fx.push({ type: 'bimpact', x: b.x1, y: b.y1, z: b.z1, a: a0, big: false, veh: !!bveh, t: 0, life: 0.05 }); }, mine: true });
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
  // the house whose walls enclose this point, or -1
  houseAt(x, y) {
    const m = this.g.map, i = m.idx(x, y); if (m.t[i] !== T.BUILDING) return -1; const b = m.buildings[m.bid[i]]; if (!b || b.dead) return -1;
    const W = m.wallsOf(b); return x > W.x0 && x < W.x1 && y > W.y0 && y < W.y1 ? b.id : -1;
  }
  nearWall(x, y, bid) { if (bid < 0) return false; const W = this.g.map.wallsOf(this.g.map.buildings[bid]); return x < W.x0 + 0.35 || x > W.x1 - 0.35 || y < W.y0 + 0.35 || y > W.y1 - 0.35; }
  // a house wall stands between two points (he may pass through the doorway)
  wallBetween(x0, y0, x1, y1) {
    const m = this.g.map;
    for (const [x, y] of [[x0, y0], [x1, y1]]) {
      const i = m.idx(x, y); if (m.t[i] !== T.BUILDING) continue; const b = m.buildings[m.bid[i]]; if (b.dead) continue;
      const W = m.wallsOf(b), inA = x0 > W.x0 && x0 < W.x1 && y0 > W.y0 && y0 < W.y1, inB = x1 > W.x0 && x1 < W.x1 && y1 > W.y0 && y1 < W.y1;
      if (inA !== inB) { const d = m.doorOf(b); if (Math.hypot(x1 - d.x, y1 - d.y) > 0.75 && Math.hypot(x0 - d.x, y0 - d.y) > 0.75) return true; }
    }
    return false;
  }
  updateHud(force) {
    const s = this.s; if (!s) return;
    $('pmme').style.display = 'none';
    const x = $('pmx'), r = this.r, H = r.cv.clientHeight, fov = (r.fpv ? r.fpv.fov : 60) * Math.PI / 180;
    const rad = clamp(Math.tan(this.spread * 1.6 + 0.004) / Math.tan(fov / 2) * H / 2, 6, 140);
    x.style.display = 'block'; x.style.transform = `translate(${r.cv.clientWidth / 2}px,${H * 0.5}px)`; x.style.width = x.style.height = (rad * 2) + 'px';
    const d = dist(s.x, s.y, this.aim.x, this.aim.y);
    x.classList.toggle('far', d > (this.launcher ? s.at.range : s.w.range) * 1.05 && !this.aimLock); x.classList.toggle('lnch', this.launcher); x.classList.toggle('lock', !!this.aimLock);
    this.hitT = Math.max(0, this.hitT - 1 / 60); this.killT = Math.max(0, (this.killT || 0) - 1 / 60); x.classList.toggle('hit', this.hitT > 0); x.classList.toggle('kill', this.killT > 0);
    this.hudT = (this.hudT || 0) - 1; if (this.hudT > 0 && !force) return; this.hudT = 6;
    const lw = this.launcher ? s.at.name + ` · ${s.atAmmo} left` : `${s.reloadT > 0 ? 'Reloading…' : s.mag + ' / ' + (s.w.type === 'mortar' ? this.pw.mag : s.ammo)}`;
    $('pmammo').innerHTML = `<b>${esc(this.launcher ? '' : (WEAPON_MODEL_NAME[s.kit && s.kit.model] || s.w.name).split(' (')[0])}</b> ${lw}${s.nades ? ` · <span>${s.nades} grenade${s.nades > 1 ? 's' : ''}</span>` : ''}${s.at && s.atAmmo && !this.launcher ? ` · <span>${esc(s.at.name)} ×${s.atAmmo} [2]</span>` : ''}`;
    $('pmnerve').style.width = clamp(100 - s.fear, 2, 100) + '%'; const th = s.squad.th; let cw = '';
    if (th) { const m = coverVs(s.x, s.y, th.x, th.y), k = coverWord(m); cw = k === 'none' ? ' · Exposed' : ` · ${k} cover${COVER_SRC ? ': ' + COVER_SRC : ''}`; }
    $('pmnerve').parentElement.dataset.l = (s.fear > 70 ? 'Terrified' : s.fear > 40 ? 'Shaken' : 'Steady') + cw;
    $('pmhint').textContent = this.ui.touch ? ('Left thumb: move · right thumb: look · ' + (this.sq.pmFollow ? 'squad following' : 'squad holding')) : `WASD move · mouse look (click to capture) · LMB fire · RMB aim down the sights · Z first person · Shift sprint · C stance · G grenade · R reload · F ${this.sq.pmFollow ? 'hold' : 'follow'} · V command`;
  }
}
