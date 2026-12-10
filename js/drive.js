'use strict';
// ---------- take the controls: drive and fight a vehicle, or fly an aircraft you called in ----------
// Same screen and buttons as Point Man. A tank turns its turret to where you look, fires its main gun where the
// sight lies and its machine gun on the second trigger. A helicopter hovers and climbs; a jet keeps flying.

class Controls {
  constructor(ui, o) {
    this.ui = ui; this.r = ui.r; this.g = ui.game;
    this.cam0 = { dist: this.r.dist, pitch: this.r.pitch };
    this.move = { x: 0, y: 0 }; this.keys = {}; this.firing = false; this.ads = false; this.wsel = 0; this.zoomK = 1;
    this.touchAim = null; this.touchMove = null; this.aim = { x: 0, y: 0 }; this.lastFire = -9; this.deadT = 0;
    this.v = o.v || null; this.c = o.c || null; this.air = !!this.c; this.from = o.from || null;
    const hd = this.air ? this.c.hd : this.v.tr; this.lookA = hd; this.lookP = this.air ? 0.3 : 0.1;
    document.body.classList.add('pmode', 'drive'); document.body.classList.toggle('flying', this.air); $('pm').hidden = false;
    ui.closeDossier && ui.closeDossier(); ui.sel.clear(); ui.order = null; ui.artyMode = null; ui.follow = null;
    if (ui.speed !== 1) ui.setSpeed(1);
    this.r.pmCam = true;
    if (this.air) {
      const c = this.c, d = c.def; c.flown = { thr: 0.7, steer: 0, climb: 0, fire: false, fire2: false };
      c.ammo = c.ammo || { rockets: d.kind === 'gunship' ? 32 : 0, atgm: d.kind === 'gunship' ? (c.atgm === undefined ? 4 : c.atgm) : 0 };
      c.fuel = c.fuel || (d.kind === 'strike' ? 70 : d.kind === 'drop' ? 80 : 120);
      $('pmname').innerHTML = `<b>${esc(d.name)}</b><span>${d.kind === 'strike' || d.kind === 'drop' ? 'Pilot' : 'Helicopter pilot'}</span>`;
      $('pmnade').textContent = d.kind === 'strike' ? 'Bomb' : d.kind === 'drop' ? 'Jump' : d.kind === 'lift' ? 'Land' : 'Missile'; $('pmnade').hidden = false;
      $('pmcrouch').textContent = d.kind === 'lift' || d.kind === 'gunship' ? 'Up/Dn' : 'Climb';
      this.ui.flashMsg(`You have the controls of the ${d.name}. ${d.kind === 'lift' ? 'Bring her down low and slow, then Land (G) to put the squad out.' : d.kind === 'strike' ? 'Line up and Bomb (G) or click.' : d.kind === 'drop' ? 'Fly over the drop zone and Jump (G).' : 'Rockets on the left button, Malyutka missiles on G.'}`);
    } else {
      const v = this.v; v.drv = { thr: 0, steer: 0, aimA: v.tr, fire: false, fire2: false, ax: v.x, ay: v.y }; v.stop();
      this.g2 = v.guns.findIndex((gg, i) => i > 0 && gg.w.type !== 'at'); v.drv.g2 = this.g2;
      $('pmname').innerHTML = `<b>${esc(v.name)}</b><span>Commander and gunner · ${esc(v.bn ? v.bn.short || '' : '')}</span>`;
      $('pmcrouch').textContent = 'Weapon'; $('pmnade').hidden = true;
      this.ui.flashMsg(`You command the ${v.name}. WASD to drive, look to lay the gun, click to fire${this.g2 >= 0 ? ', Space for the machine gun' : ''}.`);
    }
    $('pmfollow').hidden = true; $('pmads').textContent = this.air ? 'View' : 'Sight'; if (this.from) $('pmexit').textContent = 'Get out';
    this.updateHud(true);
  }
  get s() { return null; }
  exit() {
    if (this.v) { this.v.drv = null; if (this.v.alive) this.v.stop(); this.r.cam.x = this.v.x; this.r.cam.y = this.v.y; }
    if (this.c) { const c = this.c, d = c.def; c.flown = null; if (c.alive) { if (d.kind === 'gunship') { c.phase = 'loiter'; c.tx = c.x; c.ty = c.y; c.t = Math.max(c.t, d.loiter - 15); } else if (d.kind === 'lift' && !c.dropped) { c.phase = 'in'; c.tx = c.x; c.ty = c.y; } else c.phase = 'out'; } this.r.cam.x = clamp(c.x, 0, this.g.map.W); this.r.cam.y = clamp(c.y, 0, this.g.map.H); }
    this.r.pmCam = false; this.r.fpv = null; this.r.dist = this.cam0.dist; this.r.pitch = this.cam0.pitch; this.scopedNow = false;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    document.body.classList.remove('pmode', 'drive', 'flying'); $('pm').hidden = true; $('pmx').style.display = 'none'; $('pmme').style.display = 'none'; $('pmvig').style.opacity = 0;
    $('pmfollow').hidden = false; $('pmads').textContent = 'Aim'; $('pmexit').textContent = 'Command'; $('pmcrouch').textContent = 'Crouch';
    const sco = $('pmscope'); sco.style.opacity = 0; sco.classList.remove('on');
    this.ui.pm = null;
    // climbed in on foot: climb out again as the same man, next to the vehicle
    const s = this.from; if (s && s.alive && this.v && this.g && !this.g.over) { if (this.v.alive) { const a = this.v.hd + Math.PI / 2, o = (this.v.def.wid || 3) * 0.5 + 1.2, nx = this.v.x + Math.cos(a) * o, ny = this.v.y + Math.sin(a) * o; if (this.g.map.passable(nx, ny, 'foot')) { s.x = nx; s.y = ny; s.tx = nx; s.ty = ny; } } this.ui.takePoint(s); }
  }
  // ---------- input (the same calls Point Man answers) ----------
  key(k, down, e) {
    this.keys[k] = down; if (!down) return;
    if (k === 'v' || k === 'escape' || (k === 'e' && this.from)) { this.exit(); return; }
    if (k === 'g') this.grenade();
    if (k === 'c' || k === 'tab') { if (e && e.preventDefault) e.preventDefault(); this.cycleStance(); }
    if (k === '=' || k === '+' || k === ']') this.scopeStep(1); if (k === '-' || k === '[') this.scopeStep(-1);
    if (k === 'p') this.ui.togglePause();
    if (k === ' ' && e) e.preventDefault();
  }
  mouseDown(e) {
    if (!document.pointerLockElement && this.r.cv.requestPointerLock && !this.ui.touch) { try { const pr = this.r.cv.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch (err) { } }
    if (e.button === 0) this.firing = true; if (e.button === 2) this.ads = true;
  }
  mouseUp(e) { if (e.button === 0) this.firing = false; if (e.button === 2) this.ads = false; }
  look(dx, dy, k = 1) { const z = this.ads ? 0.35 / this.zoomK : 1; this.lookA += dx * 0.0026 * k * z; this.lookP = clamp(this.lookP + dy * 0.0022 * k * z, -0.35, 0.9); }
  wheel(d) { if (this.ads) this.scopeStep(d > 0 ? -1 : 1); else this.zoomK = clamp(this.zoomK * (d > 0 ? 1.12 : 1 / 1.12), 0.6, 2.2); }
  scopeStep(n) { const L = [1, 2, 3, 4, 6, 8]; let i = L.indexOf(this.mag || 3); i = clamp(i + n, 0, L.length - 1); this.mag = L[i]; const el = $('pmmag'); if (el) el.textContent = this.mag + '×'; }
  touchStart(t, x, y) {
    const W = innerWidth;
    if (x < W * 0.42 && !this.touchMove) { this.touchMove = { id: t.identifier, x0: x, y0: y }; const st = $('pmstick'); st.style.left = x + 'px'; st.style.top = y + 'px'; st.classList.add('on'); }
    else if (!this.touchAim) this.touchAim = { id: t.identifier, x, y };
  }
  touchMoveEv(t, x, y) {
    if (this.touchMove && t.identifier === this.touchMove.id) { const dx = x - this.touchMove.x0, dy = y - this.touchMove.y0, l = Math.hypot(dx, dy), m = Math.min(1, l / 60); this.move.x = l ? dx / l * m : 0; this.move.y = l ? dy / l * m : 0; $('pmstick').firstElementChild.style.transform = `translate(${this.move.x * 40}px,${this.move.y * 40}px)`; }
    if (this.touchAim && t.identifier === this.touchAim.id) { this.look(x - this.touchAim.x, y - this.touchAim.y, 1.5); this.touchAim.x = x; this.touchAim.y = y; }
  }
  touchEnd(t) {
    if (this.touchMove && t.identifier === this.touchMove.id) { this.touchMove = null; this.move.x = this.move.y = 0; $('pmstick').classList.remove('on'); $('pmstick').firstElementChild.style.transform = ''; }
    if (this.touchAim && t.identifier === this.touchAim.id) this.touchAim = null;
  }
  // the buttons Point Man binds: Weapon (crouch), Grenade (bomb / land / missile), Hold (unused)
  cycleStance() {
    if (this.air) { const f = this.c.flown; if (f) { this.climbTog = !this.climbTog; } return; }
    if (this.g2 < 0) return; this.wsel = 1 - this.wsel; this.ui.flashMsg(this.wsel ? this.v.guns[this.g2].w.name : this.v.guns[0].w.name);
  }
  toggleFollow() {}
  grenade() {
    if (!this.air) return; const c = this.c, d = c.def, A = this.g.air; if (!c.alive || !c.flown) return;
    if (d.kind === 'strike') { if (c.dropped >= d.bombs) { this.ui.flashMsg('Bombs gone'); return; } const lead = c.speed * 1.2; c.tx = c.x + Math.cos(c.hd) * lead; c.ty = c.y + Math.sin(c.hd) * lead; A.bomb(c, 0); this.g.sound('smallboom', c.x, c.y, true); if (c.dropped >= d.bombs) this.ui.flashMsg('Bombs gone: head for home or keep watching'); }
    else if (d.kind === 'drop') { if (c.dropped) return; c.tx = c.x + Math.cos(c.hd) * 18; c.ty = c.y + Math.sin(c.hd) * 18; if (!this.g.map.passable(c.tx, c.ty, 'foot')) { this.ui.flashMsg('No ground to land on below'); return; } A.dropStick(c); }
    else if (d.kind === 'lift') { if (c.dropped) { this.ui.flashMsg('The squad is already out'); return; } if (c.z > 9 || c.speed > 5) { this.ui.flashMsg('Too high or too fast to land: bring her down and slow'); return; } if (!this.g.map.passable(c.x, c.y, 'foot')) { this.ui.flashMsg('Not here: find open ground'); return; } c.tx = c.x; c.ty = c.y; A.landSquad(c); }
    else if (d.kind === 'gunship') { c.flown.fire2 = true; }
  }
  // where the line of sight meets the ground
  groundAim(x, y, z, dx, dy, dz) {
    let px = x, py = y, pz = z; const st = 2.5;
    for (let d = 0; d < 1500; d += st) { px += dx * st; py += dy * st; pz += dz * st; if (px < 0 || py < 0 || px > this.g.map.W || py > this.g.map.H) break; if (pz <= this.r.hAt(px, py) + 0.4) break; }
    this.aim.x = clamp(px, 0, this.g.map.W); this.aim.y = clamp(py, 0, this.g.map.H); return this.aim;
  }
  update(dt) {
    const g = this.g, r = this.r, K = this.keys;
    const thr = clamp((K.w || K.arrowup ? 1 : 0) - (K.s || K.arrowdown ? 1 : 0) - this.move.y, -1, 1), steer = clamp((K.d || K.arrowright ? 1 : 0) - (K.a || K.arrowleft ? 1 : 0) + this.move.x, -1, 1);
    const ads = this.ads, mag = this.mag || 3;
    if (this.air) return this.updateAir(dt, thr, steer);
    const v = this.v;
    if (!v.alive) { this.deadT += dt; if (this.deadT === dt) this.ui.flashMsg(`The ${v.name} is knocked out!`); if (this.deadT > 2.5) { this.exit(); return; } }
    // camera: behind and above the turret, or down the gunner's sight
    const len = v.def.len || 6, gh = r.hAt(v.x, v.y), fwx = Math.cos(this.lookA), fwy = Math.sin(this.lookA), cp = Math.cos(this.lookP);
    const dirX = fwx * cp, dirY = fwy * cp, dirZ = -Math.sin(this.lookP);
    let ex, ey, ez, fov;
    if (ads) { const bl = (v.def.barrel || 3) + 0.6; ex = v.x + Math.cos(v.tr) * bl; ey = v.y + Math.sin(v.tr) * bl; ez = gh + (v.def.model === 'tank' ? 2.35 : 2.2); fov = 34 / mag; }
    else { const back = (len * 1.25 + 7) * this.zoomK; ex = v.x - fwx * back; ey = v.y - fwy * back; ez = Math.max(gh + 3 + len * 0.45 + Math.sin(this.lookP) * back * 0.9, r.hAt(ex, ey) + 2); fov = 60; }
    this.scopedNow = ads;
    const aim = this.groundAim(ex, ey, ez, dirX, dirY, dirZ); // what lies under the crosshair
    // a vehicle at the end of the sight line is the target, so armour-piercing goes into armour
    let tv = null; for (const o of g.vehicles) if (o.alive && o.team !== v.team && dist(o.x, o.y, aim.x, aim.y) < (o.def.len || 6) * 0.65) tv = o;
    const d = v.drv; if (d) { d.thr = thr; d.steer = steer; d.aimA = Math.atan2(aim.y - v.y, aim.x - v.x); d.ax = aim.x; d.ay = aim.y; d.tv = tv;
      d.fire = this.firing && (this.wsel === 0 || this.g2 < 0); d.fire2 = this.g2 >= 0 && (K[' '] || (this.firing && this.wsel === 1)); }
    r.fpv = { x: ex, y: ey, z: ez, dx: dirX, dy: dirY, dz: dirZ, fov, cx: v.x + fwx * 40, cy: v.y + fwy * 40, self: true, bid: -1 };
    const sco = $('pmscope'); sco.style.opacity = 0; sco.classList.remove('on');
    this.updateHud();
  }
  updateAir(dt, thr, steer) {
    const c = this.c, g = this.g, r = this.r, d = c.def, f = c.flown, heli = d.kind === 'lift' || d.kind === 'gunship';
    if (!c.alive || c.gone || !f) { this.deadT += dt; if (this.deadT === dt) this.ui.flashMsg(c.alive ? 'Out of fuel: heading home' : `The ${d.name} is going down!`); if (this.deadT > 2.5) { this.exit(); return; } }
    if (f) {
      const K = this.keys; f.thr = thr; f.steer = steer;
      f.climb = (K.e || K[' '] ? 1 : 0) - (K.q || K.shift ? 1 : 0) + (this.climbTog ? (heli ? -1 : 1) : 0);
      f.fire = this.firing; if (!this.firing && d.kind === 'gunship' && !this.keys.g) f.fire2 = false;
      c.fuel -= dt; if (c.fuel < 10 && !this.fuelMsg) { this.fuelMsg = true; this.ui.flashMsg('Fuel low: ten seconds'); } if (c.fuel <= 0) { this.exit(); return; }
    }
    const gh = r.hAt(clamp(c.x, 0, g.map.W), clamp(c.y, 0, g.map.H)), wz = gh + c.z, fwx = Math.cos(this.lookA), fwy = Math.sin(this.lookA), cp = Math.cos(this.lookP);
    const dirX = fwx * cp, dirY = fwy * cp, dirZ = -Math.sin(this.lookP);
    let ex, ey, ez, fov;
    if (this.ads) { ex = c.x + Math.cos(c.hd) * 3; ey = c.y + Math.sin(c.hd) * 3; ez = wz - 1.2; fov = 50 / (this.mag || 3) * 1.5; }
    else { const back = (heli ? 26 : 34) * this.zoomK; ex = c.x - fwx * back; ey = c.y - fwy * back; ez = wz + 6 + Math.sin(this.lookP) * back * 0.8; fov = 62; }
    ez = Math.max(ez, r.hAt(clamp(ex, 0, g.map.W), clamp(ey, 0, g.map.H)) + 2);
    if (f) { f.aimA = this.lookA; const a = this.groundAim(ex, ey, ez, dirX, dirY, dirZ); f.ax = a.x; f.ay = a.y; }
    r.fpv = { x: ex, y: ey, z: ez, dx: dirX, dy: dirY, dz: dirZ, fov, cx: clamp(c.x + fwx * 60, 0, g.map.W), cy: clamp(c.y + fwy * 60, 0, g.map.H), self: true, bid: -1 };
    this.scopedNow = false;
    this.updateHud();
  }
  updateHud(force) {
    const x = $('pmx'), r = this.r, H = r.cv.clientHeight, W = r.cv.clientWidth;
    $('pmme').style.display = 'none';
    x.style.display = 'block'; x.style.transform = `translate(${W / 2}px,${H * 0.5}px)`; x.style.width = x.style.height = (this.ads ? 18 : 26) + 'px';
    x.classList.remove('far', 'lnch', 'lock', 'hit', 'kill');
    if (this.v) { const v = this.v, ga = v.drv ? Math.abs(angDiff(v.tr, v.drv.aimA)) : 0; x.classList.toggle('far', ga > 0.06); }
    this.hudT = (this.hudT || 0) - 1; if (this.hudT > 0 && !force) return; this.hudT = 6;
    if (this.v) {
      const v = this.v, gs = v.guns.map((gg, i) => `${i === 0 ? '<b>' : '<span>'}${esc(gg.w.name)}${i === 0 ? '</b>' : '</span>'} ${gg.cd > 0.3 && gg.w.type === 'cannon' ? 'loading…' : gg.ammo}`).join(' · ');
      $('pmammo').innerHTML = gs; $('pmnerve').style.width = clamp(v.hp / v.def.hp * 100, 2, 100) + '%';
      $('pmnerve').parentElement.dataset.l = `Hull ${Math.round(v.hp / v.def.hp * 100)}% · ${Math.round(Math.abs(v.speed) * 3.6)} km/h${v.immobile ? ' · IMMOBILISED' : ''}${v.gunDmg ? ' · GUN DAMAGED' : ''}`;
      $('pmhint').textContent = this.ui.touch ? 'Left stick drive · drag to look and lay the gun · Fire · Sight to zoom' : `WASD drive · mouse lay the gun · LMB fire ${v.guns[0].w.name.split(' ').slice(-2).join(' ')}${this.g2 >= 0 ? ' · Space ' + v.guns[this.g2].w.name.split(' ').slice(-2).join(' ') : ''} · RMB gunner's sight (wheel zoom) · C switch weapon · ${this.from ? 'E or V get out' : 'V leave'}`;
    } else {
      const c = this.c, d = c.def, a = c.ammo || {};
      $('pmammo').innerHTML = `<b>${esc(d.name)}</b> ${d.kind === 'gunship' ? `rockets ${a.rockets} · Malyutka ${a.atgm}` : d.kind === 'strike' ? `bombs ${d.bombs - c.dropped}` : c.dropped ? 'empty' : 'squad aboard'} · fuel ${Math.max(0, Math.round(c.fuel))} s`;
      $('pmnerve').style.width = clamp(c.hp / d.hp * 100, 2, 100) + '%';
      $('pmnerve').parentElement.dataset.l = `Airframe ${Math.round(c.hp / d.hp * 100)}% · ${Math.round(c.speed * 3.6)} km/h · ${Math.round(c.z)} m`;
      $('pmhint').textContent = this.ui.touch ? 'Left stick fly · drag to look · Fire · Up/Dn climb or descend' : `W/S ${d.kind === 'lift' || d.kind === 'gunship' ? 'speed (S to hover and back)' : 'throttle'} · A/D turn · E/Space climb · Q/Shift descend · ${d.kind === 'gunship' ? 'LMB rockets · G missile' : d.kind === 'strike' ? 'G or LMB bomb' : d.kind === 'drop' ? 'G jump' : 'G land'} · RMB nose view · V leave`;
    }
  }
}
