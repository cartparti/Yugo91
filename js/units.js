'use strict';
// ---------- units: squads of soldiers, vehicles ----------
let UID = 1;

class Soldier {
  constructor(squad, spec, x, y) {
    this.id = UID++; this.squad = squad; this.role = spec.role; this.kind = 'sold';
    this.w = WEAPONS[spec.w]; this.wk = spec.w;
    this.at = spec.at ? WEAPONS[spec.at] : null; this.atAmmo = this.at ? this.at.ammo : 0;
    this.ammo = this.w.ammo || (spec.w === 'm57' ? PISTOL_LOAD : AMMO_LOAD[this.w.type] || 200); this.ammo0 = this.ammo; this.nades = this.w.type === 'mortar' ? 0 : 2;
    this.x = x; this.y = y; this.hp = 100; this.alive = true;
    this.cd = rand(0, 1.5); this.atCd = rand(0, 2); this.gcd = rand(5, 15);
    this.face = 0; this.tx = x; this.ty = y; this.moving = false; this.reveal = 0;
    this.target = null; this.losCache = new Map();
    const f = FACTIONS[squad.faction] || FACTIONS.FNA;
    this.col = pick(f.uniform); this.helmet = RNG() < 0.8 || squad.faction === 'FNA' ? f.helmet : null;
    this.flash = 0;
    this.p = makeProfile(this, G.seed || 1); this.p.joined = G.time || 0; this.hitT = -9;
    this.atKey = spec.at || null;
    this.kit = makeKit(squad.faction, spec.role === 'Crewman' ? { camo: 'black', head: 'knit', gear: 'none', pack: 'none' } : (spec.kit || squad.def.kit), this);
    if (spec.role === 'Crewman') this.kit.helm = '#1a1a1a';
    this.col = this.kit.col; this.helmet = this.kit.helm;
    // individual temperament: drives pose, pace, reaction time and nerve (visual behaviour + small movement differences)
    const tr = this.p.traits.map(t => t[0]), mr = mulberry32(((this.p.seed * 1e9) | 0) ^ 0x5bd1e995), has = t => tr.includes(t) ? 1 : 0;
    this.courage = clamp(1 + has('Steady') * 0.3 + has('Veteran') * 0.4 + has('Reckless') * 0.5 + has('Tough') * 0.2 - has('Nervous') * 0.4 - has('Homesick') * 0.1 + (spec.role === 'Squad leader' ? 0.25 : 0) + (mr() - 0.5) * 0.3, 0.5, 1.9);
    this.fit = clamp(1.06 - Math.max(0, this.p.age - 24) * 0.007 + (mr() - 0.5) * 0.12, 0.82, 1.12);
    this.react = clamp(0.25 + mr() * 0.6 - (this.courage - 1) * 0.2, 0.12, 0.9);
    this.kneeler = mr() < 0.55; this.fear = 0; this.pose = 'stand'; this.poseT = mr(); this.run = false; this.cower = false; this.vel = 0;
    this.jx = 0; this.jy = 0; this.jT = 0; this.scanA = 0; this.scanT = mr() * 3; this.idleT = 3 + mr() * 8; this.startleT = -9; this.evade = null;
    this.boundT = mr() * 3; this.bounding = mr() < 0.5; this.goDelay = 0; this.groanT = 6 + mr() * 10; this.lastShot = -9; this.lastHitA = 0;
  }
  get team() { return this.squad.team; }
  hit(dmg, src, wname) {
    if (!this.alive) return;
    this.hp -= dmg;
    // identity record + gore event (visual only; nothing here feeds back into the simulation)
    const blast = G.blastCtx, site = blast ? (blast.crush ? 'crush' : 'shrapnel') : woundSite();
    const w = wname || (blast ? blast.w : src && src.kind === 'sold' ? src.w.name : src && src.kind === 'veh' ? src.name + ' fire' : 'unknown');
    const a = src && src.x !== undefined ? Math.atan2(this.y - src.y, this.x - src.x) : blast ? Math.atan2(this.y - blast.y, this.x - blast.x) : RNG() * TAU;
    // for the record only: how far off the shooter was and which way the man was facing when it struck
    const ox = src && src.x !== undefined ? src.x : blast ? blast.x : null, oy = src && src.x !== undefined ? src.y : blast ? blast.y : null;
    const p = this.p; p.wounds.push({ t: G.time, site, w, dmg: Math.round(dmg), d: ox !== null ? Math.round(Math.hypot(this.x - ox, this.y - oy)) : null, rel: ox !== null ? +angDiff(this.face, a + Math.PI).toFixed(2) : null, hv: !!(src && src.w && (src.w.type === 'hmg' || src.w.type === 'autocannon')) });
    if (p.wounds.length > 8) p.wounds.shift();
    this.hitT = G.time; p.pv = (p.pv || 0) + 1;
    this.lastHitA = a; this.fear = Math.min(100, this.fear + 35 / this.courage); this.poseT = Math.min(this.poseT, 0.12);
    G.fx.push({ type: 'blood', x: this.x, y: this.y, a, dmg, blast: !!blast, kill: this.hp <= 0, site, t: 0, life: 0.3 });
    if (src && src.p && this.hp > 0) src.p.hits++;
    if (Math.random() < 0.35) G.sound('hit', this.x, this.y);
    if (G.gore !== 'off' && Math.random() < (this.hp <= 0 ? 0.45 : 0.3)) G.sound(this.hp <= 0 && Math.random() < 0.65 ? 'scream' : 'groan', this.x, this.y);
    if (this.hp <= 0) {
      this.alive = false;
      const by = src && src.p ? `${src.p.rank} ${src.p.first} ${src.p.last}` : src && src.kind === 'veh' ? `a ${FACTIONS[src.faction] ? FACTIONS[src.faction].short : 'enemy'} ${src.name}` : src && src.name ? src.name : null;
      p.died = { t: G.time, w, site, by, cause: blast ? (blast.crush ? 'Crushed when the building collapsed' : `Killed by ${w}`) : `Gunshot wound to the ${site}` };
      if (src && src.p) { src.p.kills++; src.p.killed.push({ n: `${p.rank} ${p.first} ${p.last}`, f: this.squad.faction, t: G.time }); if (src.p.killed.length > 12) src.p.killed.shift(); src.p.pv = (src.p.pv || 0) + 1; }
      else if (src && src.kind === 'veh') src.kills = (src.kills || 0) + 1;
      G.onSoldierDeath(this, src);
    }
  }
  canSee(t) {
    const k = t.id, now = G.time, c = this.losCache.get(k);
    if (c && now - c.t < 0.8) return c.v;
    const z1 = t.kind === 'veh' ? 2.2 : 1.5;
    const v = G.map.los(this.x, this.y, 1.6, t.x, t.y, z1);
    this.losCache.set(k, { t: now, v }); if (this.losCache.size > 40) this.losCache.clear();
    return v;
  }
}

class Squad {
  constructor(team, type, x, y) {
    this.id = UID++; this.team = team; this.type = type; this.def = UNITS[type];
    this.faction = this.def.f || (team === G.playerTeam ? G.playerFaction : G.aiFaction);
    this.kind = 'squad'; this.name = this.def.name;
    // every full rifle squad has one man trained as its medic
    let men = this.def.men;
    if (men.length >= 5 && (this.def.icon === 'inf' || this.def.icon === 'para') && !men.some(m => m.role === 'Medic')) {
      let k = -1; men.forEach((m, i) => { if ((m.role === 'Rifleman' || m.role === 'Paratrooper') && !m.at) k = i; });
      if (k >= 0) { men = men.slice(); men[k] = { ...men[k], role: 'Medic' }; }
    }
    this.soldiers = men.map((s, i) => new Soldier(this, s, x + rand(-6, 6), y + rand(-6, 6)));
    this.x = x; this.y = y; this.path = null; this.mode = 'move';
    this.sup = 0; this.morale = 100 * (this.def.morale || 1); this.state = 'ok'; this.brokenT = 0;
    this.targets = []; this.forced = null; this.holdFire = false; this.alive = true;
    this.anchor = { x, y }; this.heading = team === 0 ? 0 : Math.PI; this.tgtT = rand(0, 0.5);
    this.seen = false; this.seenT = -99; this.lastX = x; this.lastY = y;
    this.sight = this.def.sight || 340; this.stealth = this.def.stealth || 1;
    this.slots = null; this.engaged = 0;
    this.bn = makeBattalion(this); this.eng = this.def.eng ? { ...this.def.eng } : null; this.engTask = null;
    this.th = null; this.fireT = -99; this.cvT = rand(1, 3); this.bphase = 0; this.bT = rand(2, 4); this.bN = 0;
  }
  get live() { return this.soldiers.filter(s => s.alive); }
  ammoK() { let a = 0, n = 0; for (const s of this.soldiers) if (s.alive && s.ammo0 && s.ammo0 !== Infinity) { a += s.ammo / s.ammo0; n++; } return n ? a / n : 1; }
  hasAT() { return this.soldiers.some(s => s.alive && s.at && s.atAmmo > 0); }
  order(x, y, mode) { this.garrison = null; this.resume = null;
    if (this.state === 'broken' || (this.pmS && this.pmS.alive)) return;
    const p = G.map.findPath(this.anchor.x, this.anchor.y, x, y, 'foot');
    if (!p.length) return;
    this.path = p; this.pi = 0; this.mode = mode; this.forced = null; this.slots = null; this.areaFire = null;
    this.dest = { x, y }; this.orderT = G.time; this.engTask = null; this.working = null;
    for (const s of this.soldiers) s.goDelay = s.react * rand(0.6, 1.6);
  }
  stop() { this.path = null; this.forced = null; this.slots = null; this.areaFire = null; this.anchor.x = this.x; this.anchor.y = this.y; }
  // someone is shooting at us: remember where from, even if we cannot see him
  underFire(src) { if (!src || src.x === undefined) return; this.fireX = src.x; this.fireY = src.y; this.fireT = G.time; }
  // the point the squad has to take cover against: the enemies it can see, weighted by closeness, and the last muzzle flashes
  threat() {
    let wx = 0, wy = 0, ws = 0;
    for (const e of this.targets) if (e.d < 520) { const w = (e.u.kind === 'veh' ? 1.6 : 1) / (e.d + 30); wx += e.u.x * w; wy += e.u.y * w; ws += w; }
    if (G.time - this.fireT < 12) { const w = 2.2 / (dist(this.x, this.y, this.fireX, this.fireY) + 30); wx += this.fireX * w; wy += this.fireY * w; ws += w; }
    return ws ? { x: wx / ws, y: wy / ws } : null;
  }
  // best spot near one man: cover against the threat first, then a field of fire, then not too far off his line
  nearCover(s, R, th, fx, fy) {
    const map = G.map; let best = null, bs = 1e9;
    const cx0 = Math.floor(s.x / CS), cy0 = Math.floor(s.y / CS);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const cx = cx0 + dx, cy = cy0 + dy; if (cx < 1 || cy < 1 || cx >= map.gw - 1 || cy >= map.gh - 1) continue;
      const i = cy * map.gw + cx; if (map.costs[0][i] === Infinity) continue;
      const x = cx * CS + CS / 2, y = cy * CS + CS / 2, dd = Math.hypot(x - s.x, y - s.y); if (dd > R * CS + 2) continue;
      const sc = coverVs(x, y, th.x, th.y) * 10 + dd * 0.12 + (fx !== undefined ? dist(x, y, fx, fy) * 0.05 : 0);
      if (sc < bs) { bs = sc; best = { x: x + rand(-1, 1), y: y + rand(-1, 1) }; }
    }
    return best;
  }
  attack(u) { this.forced = u; this.areaFire = null; if (this.path && this.mode !== 'fast') this.path = null; this.slots = null; }
  // fire on a spot: a hedge, a window, a wood edge, whether or not anyone there can be seen
  fireAt(x, y) { this.areaFire = { x, y, until: G.time + 60 }; this.forced = null; if (this.path && this.mode !== 'fast') this.path = null; this.slots = null; }
  suppress(v) { this.sup = Math.min(100, this.sup + v); if (v > 3) this.morale -= v * 0.06; for (const s of this.soldiers) if (s.alive) s.fear = Math.min(100, s.fear + v * (0.1 + RNG() * 0.25) / s.courage); }
  update(dt) {
    const live = this.live;
    if (!live.length) { this.alive = false; return; }
    // centre
    let sx = 0, sy = 0; for (const s of live) { sx += s.x; sy += s.y; } this.x = sx / live.length; this.y = sy / live.length;
    // suppression & morale
    this.sup = Math.max(0, this.sup - dt * (7 + this.sup * 0.06));
    if (this.sup < 25) this.morale = Math.min(100 * (this.def.morale || 1), this.morale + dt * 1.5);
    if (this.state === 'broken') {
      this.brokenT -= dt;
      if (this.brokenT <= 0 && this.sup < 30) { this.state = 'ok'; this.morale = 45; this.path = null; this.slots = null; }
    } else {
      this.state = this.sup > 80 ? 'pinned' : this.sup > 40 ? 'suppressed' : 'ok';
      if (this.morale < 18 && this.sup > 45 && this.def.cost > 0) {
        this.state = 'broken'; this.brokenT = 14; G.log(`${G.teamName(this.team)} ${this.name} is falling back!`, this.team);
        const rx = this.team === 0 ? 40 : G.map.W - 40;
        const p = G.map.findPath(this.x, this.y, lerp(this.x, rx, 0.6), this.y + rand(-50, 50), 'foot');
        this.path = p; this.pi = 0; this.mode = 'fast'; this.slots = null; this.forced = null;
      }
    }
    // movement of anchor
    const speedMult = this.state === 'pinned' ? 0.25 : this.state === 'suppressed' ? 0.7 : 1;
    // assault moves stop to fight when they meet the enemy, go to ground in cover, and after a while push on by bounds
    if (this.targets.some(t => t.d < 380)) this.contactT = G.time;
    const contactNear = this.mode === 'amove' && this.path && this.state !== 'broken' && (G.time - (this.contactT ?? -99) < 6 || G.time - this.fireT < 4);
    if (contactNear) { this.haltT = (this.haltT || 0) + dt; if (this.pushT > 0) this.pushT -= dt; else if (this.haltT > 14 && this.state === 'ok' && this.morale > 50) { this.pushT = rand(6, 9); this.haltT = 0; } }
    else { this.haltT = 0; this.pushT = 0; }
    const wasHalted = this.halted; this.halted = contactNear && !(this.pushT > 0);
    if (wasHalted !== this.halted) this.slots = null;
    if (this.path && this.pi < this.path.length) {
      const base = this.mode === 'fast' || this.state === 'broken' ? 5.0 : 3.0;
      const c = G.map.costs[0][G.map.idx(this.anchor.x, this.anchor.y)];
      let lag = 0; for (const s of live) lag = Math.max(lag, dist(s.x, s.y, this.anchor.x, this.anchor.y));
      const engagedHalt = this.halted;
      const sp = engagedHalt ? 0 : base * speedMult / Math.min(c, 4) * (lag > 22 ? 0.15 : 0.95);
      let move = sp * dt;
      while (move > 0 && this.pi < this.path.length) {
        const [px, py] = this.path[this.pi]; const d = dist(this.anchor.x, this.anchor.y, px, py);
        if (d < 0.01) { this.pi++; continue; }
        this.heading = Math.atan2(py - this.anchor.y, px - this.anchor.x);
        if (d <= move) { this.anchor.x = px; this.anchor.y = py; this.pi++; move -= d; }
        else { this.anchor.x += (px - this.anchor.x) / d * move; this.anchor.y += (py - this.anchor.y) / d * move; move = 0; }
      }
      if (this.pi >= this.path.length) { this.path = null; this.slots = null; }
    }
    // slots
    let moving = !!this.path && !this.halted;
    const pm = this.pmS && this.pmS.alive ? this.pmS : null;
    if (pm) { // the point man leads: the others trail him in a loose wedge, or go to ground around him when he stops
      this.path = null; this.anchor.x = pm.x; this.anchor.y = pm.y;
      if (this.forced && G.time - (this.forcedT || 0) > 8) this.forced = null;
      const others = live.filter(s => s !== pm);
      if (this.pmFollow && pm.moving) {
        this.pmStill = 0; this.slots = null; moving = true; this.mode = pm.run ? 'fast' : 'move';
        const hd = Math.atan2(pm.y - (this.pmLy ?? pm.y), pm.x - (this.pmLx ?? pm.x)); if (dist(pm.x, pm.y, this.pmLx ?? pm.x, this.pmLy ?? pm.y) > 0.05) this.heading = hd;
        const perp = this.heading + Math.PI / 2, n = others.length;
        others.forEach((s, i) => {
          s.jT -= dt; if (s.jT <= 0) { s.jT = rand(2, 5.5); s.jtx = rand(-2, 2); s.jty = rand(-2.5, 1.5); }
          s.jx += ((s.jtx || 0) - s.jx) * Math.min(1, dt * 0.7); s.jy += ((s.jty || 0) - s.jy) * Math.min(1, dt * 0.7);
          const side = i % 2 ? 1 : -1, rank = (i >> 1) + 1, o = side * rank * 3.4 + s.jx, back = -rank * 3.6 + s.jy;
          let tx = pm.x + Math.cos(perp) * o + Math.cos(this.heading) * back, ty = pm.y + Math.sin(perp) * o + Math.sin(this.heading) * back;
          if (!G.map.passable(tx, ty, 'foot')) { tx = pm.x - Math.cos(this.heading) * (i + 1) * 2; ty = pm.y - Math.sin(this.heading) * (i + 1) * 2; }
          s.tx = tx; s.ty = ty;
        });
      } else {
        this.pmStill = (this.pmStill || 0) + dt;
        if (!this.slots && (this.pmStill > 0.8 || !this.pmFollow)) { this.takeCover(others); }
        moving = this.pmStill < 0.8 && this.pmFollow;
      }
      this.pmLx = pm.x; this.pmLy = pm.y;
    } else if (moving) {
      const n = live.length, perp = this.heading + Math.PI / 2;
      const spacing = this.mode === 'fast' ? 3.2 : 4.2;
      live.forEach((s, i) => {
        // loose wedge: the middle leads, every man drifts around his own spot
        s.jT -= dt; if (s.jT <= 0) { s.jT = rand(2, 5.5); s.jtx = rand(-2.6, 2.6); s.jty = rand(-3.5, 2); }
        s.jx += ((s.jtx || 0) - s.jx) * Math.min(1, dt * 0.7); s.jy += ((s.jty || 0) - s.jy) * Math.min(1, dt * 0.7);
        const o = (i - (n - 1) / 2) * spacing + s.jx, back = -Math.abs(i - (n - 1) / 2) * 3.4 + s.jy;
        let tx = this.anchor.x + Math.cos(perp) * o + Math.cos(this.heading) * back;
        let ty = this.anchor.y + Math.sin(perp) * o + Math.sin(this.heading) * back;
        if (!G.map.passable(tx, ty, 'foot') || !G.map.lineOk([this.anchor.x, this.anchor.y], [tx, ty], 0)) { tx = this.anchor.x - Math.cos(this.heading) * i * 1.5; ty = this.anchor.y - Math.sin(this.heading) * i * 1.5; }
        s.tx = tx; s.ty = ty;
      });
    } else if (!this.slots) this.takeCover(live);
    // targets
    this.tgtT -= dt;
    if (this.tgtT <= 0) { this.tgtT = 0.5 + rand(0, 0.2); this.acquire(); this.th = this.threat(); }
    // settled squads keep checking their position: flanked, or caught where there is no cover, they move
    if (!moving && this.slots && this.state !== 'broken') {
      this.cvT -= dt;
      if (this.cvT <= 0) {
        this.cvT = rand(2.2, 3.4);
        const th = this.th, group = pm ? live.filter(s => s !== pm) : live;
        if (th && group.length && G.time - (this.coverT || 0) > 5) {
          const a = Math.atan2(th.y - this.y, th.x - this.x);
          let poor = 0; for (const s of group) if (coverVs(s.tx, s.ty, th.x, th.y) > 0.8) poor++;
          if (!this.coverReal || Math.abs(angDiff(a, this.coverA)) > 0.85 || (poor > group.length * 0.6 && G.time - this.coverT > 20)) {
            if (this.coverReal && Math.abs(angDiff(a, this.coverA)) > 0.85 && this.team === G.playerTeam) G.log(`${this.name} is being flanked and shifts position.`, this.team);
            this.takeCover(group);
          }
        }
      }
    }
    // fire and manoeuvre: on the move under fire the squad splits in two, one half bounds while the other covers it
    if (moving) { this.bT -= dt; if (this.bT <= 0) { this.bphase ^= 1; this.bN++; this.bT = this.state === 'pinned' ? rand(4, 6) : rand(2.8, 4.4); } }
    live.forEach((s, i) => this.updateSoldier(s, dt, moving, speedMult, live, i));
  }
  // the squad settles: every man picks a spot that shields him from the threat, can still shoot at it,
  // keeps a few metres from his mates (one grenade, one burst) and stays near his place in the line
  takeCover(live) {
    const map = G.map, used = [], n = live.length;
    let th = this.th || this.threat(); const real = !!th;
    if (!th) th = { x: this.anchor.x + Math.cos(this.heading) * 200, y: this.anchor.y + Math.sin(this.heading) * 200 };
    this.slots = true; this.coverT = G.time; this.coverReal = real;
    this.coverA = Math.atan2(th.y - this.anchor.y, th.x - this.anchor.x);
    const perp = this.coverA + Math.PI / 2, foe = this.targets.length ? this.targets[0].u : null, R = real ? 5 : 4;
    const acx = Math.floor(this.anchor.x / CS), acy = Math.floor(this.anchor.y / CS);
    const ai = map.idx(this.anchor.x, this.anchor.y), hb = map.t[ai] === T.BUILDING ? map.buildings[map.bid[ai]] : null;
    if (hb && !hb.dead) {
      const posts = map.postsOf(hb, th.x, th.y); this.garrison = hb.id;
      live = live.filter((s, i) => { const p = posts[i]; if (!p) return true; s.tx = p.x + rand(-0.15, 0.15); s.ty = p.y + rand(-0.15, 0.15); s.hold = null; used.push(p); return false; });
      if (!live.length) return;
    } else this.garrison = null;
    live.forEach((s, i) => {
      const o = (i - (n - 1) / 2) * 4.5, bx = this.anchor.x + Math.cos(perp) * o, by = this.anchor.y + Math.sin(perp) * o;
      const cands = [];
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const cx = Math.floor(bx / CS) + dx, cy = Math.floor(by / CS) + dy;
        if (cx < 1 || cy < 1 || cx >= map.gw - 1 || cy >= map.gh - 1 || Math.abs(cx - acx) > R + 3 || Math.abs(cy - acy) > R + 3) continue;
        const ci = cy * map.gw + cx; if (map.costs[0][ci] === Infinity) continue;
        const x = cx * CS + CS / 2, y = cy * CS + CS / 2, dd = Math.hypot(dx, dy); if (dd > R + 0.5) continue;
        let sc = coverVs(x, y, th.x, th.y) * 10 + dd * 0.55;
        for (const u of used) { const q = dist(u.x, u.y, x, y); if (q < 4.5) sc += (4.5 - q) * 1.6; }
        cands.push({ x, y, sc });
      }
      cands.sort((a, b) => a.sc - b.sc);
      // a spot that cannot see the enemy is only good for hiding; riflemen want to shoot back
      if (foe) for (let k = 0; k < Math.min(5, cands.length); k++) { const c = cands[k]; if (!map.los(c.x, c.y, 1.3, foe.x, foe.y, foe.kind === 'veh' ? 2 : 1.4)) c.sc += s.w.type === 'mortar' ? -1 : 2.4; }
      let best = null; for (let k = 0; k < Math.min(5, cands.length); k++) if (!best || cands[k].sc < best.sc) best = cands[k];
      if (best) {
        // two men can share a long wall cell: shift the second along it
        const twin = used.some(u => dist(u.x, u.y, best.x, best.y) < 1.5), sh = twin ? 1.8 : 0;
        const p = { x: best.x + Math.cos(perp) * sh + rand(-0.8, 0.8), y: best.y + Math.sin(perp) * sh + rand(-0.8, 0.8) };
        used.push(p); s.tx = p.x; s.ty = p.y;
      } else { s.tx = bx; s.ty = by; used.push({ x: bx, y: by }); }
      s.hold = null;
    });
  }
  acquire() {
    const list = [], range = 600;
    for (const u of G.units) {
      if (!u.alive || u.team === this.team || !G.visibleTo(u, this.team)) continue;
      const d = dist(this.x, this.y, u.x, u.y); if (d > range) continue;
      list.push({ u, d });
    }
    list.sort((a, b) => a.d - b.d);
    this.targets = list.slice(0, 6);
    if (this.forced && !this.forced.alive) this.forced = null;
  }
  updateSoldier(s, dt, moving, speedMult, live, si) {
    if (s.pm) { // driven by the player: only his nerve and the timers run here
      s.fear = Math.max(0, s.fear - dt * (4 + 4 * s.courage) * (this.sup < 30 ? 1.4 : 0.4));
      s.reveal = Math.max(0, s.reveal - dt); s.flash = Math.max(0, s.flash - dt); return;
    }
    const map = G.map, now = G.time, near = this.targets.length > 0 && this.targets[0].d < 450, wounded = s.hp < 40;
    // nerve recovers faster when the squad is not under fire
    s.fear = Math.max(0, s.fear - dt * (5 + 5 * s.courage) * (this.sup < 30 ? 1.6 : 0.5));
    let tx = s.tx, ty = s.ty, evading = false;
    if (s.evade) { if (now >= s.evade.t1) s.evade = null; else if (now >= s.evade.t0) { tx = s.evade.x; ty = s.evade.y; evading = true; } }
    if (s.task && !evading) { if (s.task.done) { s.task = null; s.treat = false; s.drag = false; } else { const T = s.task; if (T.hx !== undefined && T.medic === s) { tx = T.hx; ty = T.hy; } else { tx = T.x + 0.7; ty = T.y; } evading = true; } }
    // into and out of a house by its door, not through the wall
    { const ti = map.idx(tx, ty), si = map.idx(s.x, s.y);
      for (const i of ti === si ? [] : [ti, si]) { if (map.t[i] !== T.BUILDING) continue; const b = map.buildings[map.bid[i]]; if (b.dead) continue;
        const W = map.wallsOf(b), inT = tx > W.x0 && tx < W.x1 && ty > W.y0 && ty < W.y1, inS = s.x > W.x0 && s.x < W.x1 && s.y > W.y0 && s.y < W.y1;
        if (inT !== inS) { const dr = map.doorOf(b); if (Math.hypot(s.x - dr.x, s.y - dr.y) > 1.0) { const o = inS ? -0.3 : 0.3; tx = dr.x + dr.nx * o; ty = dr.y + dr.ny * o; } break; } } }
    // settled men fidget: shuffle to a better spot, shift their weight
    if (!moving && !evading) { s.idleT -= dt; if (s.idleT <= 0) { s.idleT = rand(5, 14); if (!near && RNG() < 0.5 && this.garrison == null) { const nx = s.tx + rand(-1.4, 1.4), ny = s.ty + rand(-1.4, 1.4); if (map.passable(nx, ny, 'foot') && TP[map.typeAt(nx, ny)].cover <= TP[map.typeAt(s.tx, s.ty)].cover + 0.05) { s.tx = nx; s.ty = ny; tx = nx; ty = ny; } } } }
    let d = dist(s.x, s.y, tx, ty);
    // how well is he covered against the threat right now (also shown on the HUD)
    s.covT = (s.covT || 0) - dt;
    if (s.covT <= 0) { s.covT = rand(0.6, 1); const th = this.th; s.cov = th ? coverVs(s.x, s.y, th.x, th.y) : TP[map.typeAt(s.x, s.y)].cover; s.covSrc = COVER_SRC; s.covReal = !!th; }
    // in cover under fire, men duck down and come back up to shoot, each to his own rhythm
    s.duckT = (s.duckT || 0) - dt;
    const inCover = s.cov < 0.62 && d < 1.5 && s.covReal;
    if (!inCover || evading) s.duck = false;
    else if (s.duckT <= 0) {
      const f = s.fear + this.sup * 0.45;
      if (s.duck) { s.duck = false; s.duckT = rand(2, 4.5) * s.courage; }
      else if (f > 32 * s.courage && (near || G.time - this.fireT < 3)) { s.duck = true; s.duckT = rand(0.7, 1.5) + f / 70; }
      else s.duckT = rand(0.4, 1);
    }
    // under fire on the move, men bound: rush, drop, rush, each to his own rhythm
    let rush = true;
    const contact = this.state !== 'ok' || (this.mode === 'amove' && near) || G.time - this.fireT < 4;
    if (moving && !evading && contact && this.mode !== 'fast' && this.state !== 'broken' && !this.pmS) {
      // the covering half (or everyone, when pinned) drops into the nearest cover and shoots; the other half runs
      const cover = this.state === 'pinned' || (si % 2) !== this.bphase;
      if (cover) {
        if (!s.hold || s.holdN !== this.bN) { s.holdN = this.bN; const th = this.th || { x: s.x + Math.cos(this.heading) * 100, y: s.y + Math.sin(this.heading) * 100 }; s.hold = this.nearCover(s, 2, th, s.tx, s.ty) || { x: s.x, y: s.y }; }
        tx = s.hold.x; ty = s.hold.y;
      } else s.hold = null;
    } else s.hold = null;
    if (s.hold) d = dist(s.x, s.y, tx, ty);
    const started = evading || !moving || now - (this.orderT || -9) > s.goDelay;
    s.moving = d > 0.6 && started && rush;
    // caught in the open with cover a short run away: get up and sprint for it rather than crawl under fire
    const dash = s.moving && !evading && (!moving || s.hold) && d > 2.5 && d < 30 && (s.cov ?? 1) > 0.7 && s.fear < 92 * s.courage && this.state !== 'broken';
    s.dash = dash;    // pose: decided by each man, with his own reaction time
    s.poseT -= dt;
    if (s.poseT <= 0) {
      s.poseT = s.react * rand(0.6, 1.4) + 0.2;
      const f = s.fear + this.sup * 0.3, cov = s.cov ?? TP[map.typeAt(s.x, s.y)].cover;
      s.cower = !s.moving && !evading && f > 95 * s.courage && s.courage < 1.25;
      if (s.moving) s.pose = evading || s.dash || this.mode === 'fast' || this.state === 'broken' ? (s.dash && f > 60 * s.courage ? 'crouch' : 'stand') : this.state === 'pinned' ? 'prone' : (this.state === 'suppressed' || f > 60 * s.courage) ? 'crouch' : 'stand';
      else if (f > 70 * s.courage || (wounded && near)) s.pose = 'prone';
      else if (near || s.target) s.pose = cov < 0.5 ? (s.kneeler ? 'crouch' : 'stand') : f > 28 * s.courage ? 'prone' : 'crouch';
      else s.pose = s.kneeler ? 'crouch' : 'stand';
    }
    if (s.duck) s.pose = 'prone';
    if (s.treat && s.task) { s.pose = 'crouch'; s.moving = false; }
    if (s.drag && s.task) { s.pose = 'crouch'; s.run = false; }
    if (s.moving) {
      s.run = evading || s.dash || this.mode === 'fast' || this.state === 'broken' || (moving && d > 9 && s.pose !== 'prone');
      if (s.drag && s.task) s.run = false;
      const base = s.drag && s.task ? 1.2 : s.run ? 5.6 : 3.4, c = map.costs[0][map.idx(s.x, s.y)];
      const sp = base * (evading || s.dash ? 1 : speedMult) * s.fit * (wounded ? 0.72 : 1) / Math.min(c === Infinity ? 1 : c, 4) * (d > 8 && !s.run ? 1.2 : 1);
      const step = Math.min(d, sp * dt);
      let nx = s.x + (tx - s.x) / d * step, ny = s.y + (ty - s.y) / d * step;
      if (!map.passable(nx, ny, 'foot')) { nx = s.x + (nx - s.x) * 0.3; ny = s.y; if (!map.passable(nx, ny, 'foot')) { nx = s.x; ny = s.y + (ty - s.y) / d * step * 0.3; } }
      if (map.passable(nx, ny, 'foot')) { s.x = nx; s.y = ny; }
      s.vel = step / Math.max(dt, 1e-4);
      // walk one way, look another: toward the threat if there is one, otherwise a lazy glance around
      const md = Math.atan2(ty - s.y, tx - s.x), t0 = this.targets[0];
      const look = t0 && near && !s.run ? clamp(angDiff(md, Math.atan2(t0.u.y - s.y, t0.u.x - s.x)), -0.9, 0.9) * 0.7 : Math.sin(now * 0.45 + s.id * 1.7) * 0.22;
      s.face = md + look;
    } else {
      s.vel = 0;
      // scan: watch the threat, or your own sector when it is quiet
      if (s.flash <= 0 && now - s.lastShot > 2.5) {
        s.scanT -= dt;
        if (s.scanT <= 0) { s.scanT = rand(2, 6); const t0 = this.targets[0]; const thr = t0 ? Math.atan2(t0.u.y - s.y, t0.u.x - s.x) : this.heading; s.scanA = thr + (near ? rand(-0.3, 0.3) : rand(-1.2, 1.2)); }
        s.face += angDiff(s.face, s.scanA) * Math.min(1, dt * 2.2);
      }
    }
    // personal space
    for (const o of live) { if (o === s) continue; const dx = s.x - o.x, dy = s.y - o.y, d2 = dx * dx + dy * dy; if (d2 < 3.6 && d2 > 1e-4) { const dd = Math.sqrt(d2), k = (1.9 - dd) * dt * 1.3, nx = s.x + dx / dd * k, ny = s.y + dy / dd * k; if (map.passable(nx, ny, 'foot')) { s.x = nx; s.y = ny; } } }
    if (wounded) { s.groanT -= dt; if (s.groanT <= 0) { s.groanT = rand(7, 16); if (G.gore !== 'off') G.sound('groan', s.x, s.y); } }
    s.reveal = Math.max(0, s.reveal - dt); s.flash = Math.max(0, s.flash - dt);
    // fire
    s.cd -= dt; s.atCd -= dt; s.gcd -= dt;
    if (this.holdFire || (this.mode === 'fast' && moving) || this.state === 'broken' || s.cower || s.duck || s.task || (s.evade && now >= s.evade.t0)) return;
    // AT
    if (s.at && s.atAmmo > 0 && s.atCd <= 0) {
      const t = this.pickTarget(s, s.at, true);
      if (t) { this.fireAT(s, t); return; }
    }
    if (s.cd > 0) return;
    if (s.w.type === 'mortar') {
      if (moving) return;
      let t = this.pickMortarTarget(s); const af = this.areaFire && G.time < this.areaFire.until ? this.areaFire : null;
      if (af && (!t || this.forced === null)) { const d = dist(s.x, s.y, af.x, af.y); if (d >= s.w.min && d <= s.w.range) t = af; }
      if (t && s.ammo > 0) { s.ammo--; s.cd = s.w.rof * rand(0.9, 1.2); s.face = Math.atan2(t.y - s.y, t.x - s.x); G.fireMortar(s, t.x, t.y, s.w); s.reveal = 1.5; }
      return;
    }
    const t = this.pickTarget(s, s.w, false);
    if (!t) { const af = this.areaFire && G.time < this.areaFire.until ? this.areaFire : null; if (af && s.ammo > 0 && dist(s.x, s.y, af.x, af.y) < s.w.range && s.w.type !== 'mortar') { this.fireArea(s, af, s.moving); return; } s.cd = 0.3; return; }
    // grenade
    if (s.gcd <= 0 && s.nades > 0 && t.kind === 'sold' && dist(s.x, s.y, t.x, t.y) < 30 && coverVs(t.x, t.y, s.x, s.y) < 0.7) {
      s.gcd = rand(15, 25); s.nades--; G.throwGrenade(s, t.x, t.y); s.cd = 1.5; return;
    }
    if (s.ammo <= 0) { s.cd = 1; if (!this.dryT || G.time - this.dryT > 60) { this.dryT = G.time; if (this.team === G.playerTeam) G.log(`${this.name}: ${s.p.first} ${s.p.last} is out of ammunition.`, this.team); } return; }
    this.fireSmall(s, t, s.moving);
  }
  pickTarget(s, w, isAT) {
    const cands = [];
    if (this.forced && this.forced.alive) cands.push(this.forced);
    for (const e of this.targets) cands.push(e.u);
    for (const u of cands) {
      const d = dist(s.x, s.y, u.x, u.y);
      if (d > w.range || (w.min && d < w.min)) continue;
      if (u.kind === 'veh') {
        if (!isAT && w.pen < u.def.armor.s * 0.9) continue;
        if (!s.canSee(u)) continue;
        return u;
      } else {
        if (isAT && (TP[G.map.typeAt(u.x, u.y)].cover > 0.5 || s.atAmmo < 2 || u.live.length < 2)) continue;
        // pick a visible soldier
        // the easiest and most dangerous man first: exposed, moving, firing, carrying the MG or the rocket
        let best = null, bd = 1e9;
        for (const o of u.soldiers) { if (!o.alive) continue; const dd = dist(s.x, s.y, o.x, o.y); if (dd >= w.range || dd > bd + 160) continue;
          const sc = dd * (0.45 + coverVs(o.x, o.y, s.x, s.y) * poseCover(o)) / ((o.w.type === 'mg' ? 1.3 : 1) * (o.at && o.atAmmo ? 1.25 : 1) * (G.time - o.lastShot < 1.5 ? 1.15 : 1) * (o.moving ? 1.15 : 1));
          if (sc < bd && G.soldierVisible(o, this.team) && s.canSee(o)) { bd = sc; best = o; } }
        if (best) return best;
      }
    }
    return null;
  }
  pickMortarTarget(s) {
    let best = null, bs = -1;
    const cands = this.forced ? [this.forced] : G.units.filter(u => u.alive && u.team !== this.team && G.visibleTo(u, this.team));
    for (const u of cands) {
      const d = dist(s.x, s.y, u.x, u.y);
      if (d < s.w.min || d > s.w.range) continue;
      const sc = (u.kind === 'veh' ? (u.def.armor.t < 12 ? 2 : 0.5) : u.live.length) + (u.path ? 0 : 1);
      if (sc > bs) { bs = sc; best = u; }
    }
    return best;
  }
  fireSmall(s, t, moving) {
    const w = s.w, d = dist(s.x, s.y, t.x, t.y), B = w.burst || 1;
    // a rifleman fires short bursts close in and single aimed shots further out; machine gunners hold the trigger
    const n = w.type === 'rifle' && B > 1 ? (d < 90 ? B : d < 180 ? Math.min(2, B) : 1) : B;
    s.cd = w.rof * (n / B) * rand(0.85, 1.25) * (s.ammo < s.ammo0 * 0.25 ? 1.7 : 1); if (n < B) s.cd = Math.max(s.cd, (w.cyc || 0.1) * 3);
    const shots = Math.min(n, s.ammo); s.ammo = Math.max(0, s.ammo - n); if (shots <= 0) return;
    s.face = Math.atan2(t.y - s.y, t.x - s.x); s.reveal = 2.5; s.lastShot = G.time; s.shotAt = t.kind === 'sold' ? t : null;
    const fall = 1 - Math.pow(d / w.range, 1.5) * 0.8;
    let mult = this.state === 'pinned' ? 0.3 : this.state === 'suppressed' ? 0.6 : 1;
    if (moving) mult *= 0.45;
    s.p.shots += shots;
    if (t.kind === 'veh') {
      const p = w.acc * fall * mult * 1.5;
      for (let i = 0; i < shots; i++) G.round({ src: s, t, w, p, at: i * (w.cyc || 0.1) });
      t.shake(0.3);
    } else {
      const cov = coverVs(t.x, t.y, s.x, s.y) * poseCover(t) * (t.moving ? 0.85 : 1); t.squad.underFire(s);
      // later rounds of a burst climb off the mark as the muzzle rises
      for (let i = 0; i < shots; i++) G.round({ src: s, t, w, p: w.acc * fall * mult * cov * (i ? Math.max(0.55, 1 - i * (w.type === 'mg' ? 0.03 : 0.12)) : 1), at: i * (w.cyc || 0.1) });
      const likely = w.acc * fall * mult * cov * shots >= 0.6;
      t.squad.suppress(w.sup * shots * (cov < 0.7 ? 0.65 : 1) * (likely ? 1.5 : 1));
      // the rounds crack past one man in particular, and the men beside him
      const nf = w.sup * shots * (likely ? 1.6 : 0.9) * (cov < 0.7 ? 0.6 : 1);
      for (const o of t.squad.soldiers) { if (!o.alive) continue; const dd = o === t ? 0 : dist(o.x, o.y, t.x, t.y); if (dd < 6) o.fear = Math.min(100, o.fear + nf * (1 - dd / 7) / o.courage); }
    }
  }
  fireArea(s, af, moving) {
    const w = s.w, d = dist(s.x, s.y, af.x, af.y), B = w.burst || 1;
    // suppressive fire is a steady rate, not a mag dump: single shots from a rifle, bursts from a gun
    const n = w.type === 'rifle' || w.type === 'sniper' ? 1 : B;
    s.cd = w.rof * (n / B) * rand(1.0, 1.5); if (n < B) s.cd = Math.max(s.cd, 0.45);
    const shots = Math.min(n, s.ammo); s.ammo = Math.max(0, s.ammo - n); if (shots <= 0) return;
    s.face = Math.atan2(af.y - s.y, af.x - s.x); s.reveal = 2.5; s.lastShot = G.time; s.shotAt = null; s.p.shots += shots;
    const fall = 1 - Math.pow(d / w.range, 1.5) * 0.8, mult = (this.state === 'pinned' ? 0.3 : this.state === 'suppressed' ? 0.6 : 1) * (moving ? 0.45 : 1), team = this.team;
    G.areaRounds(s, af, w, shots, fall * mult, team);
  }
  fireAT(s, t) {
    const w = s.at; s.atAmmo--; s.atCd = w.rof * rand(0.9, 1.2); s.cd = 2; s.reveal = 3; s.flash = 0.15;
    s.face = Math.atan2(t.y - s.y, t.x - s.x);
    G.fireRocket(s, t, w, this.state === 'ok' ? 1 : 0.6);
  }
}

class Vehicle {
  constructor(team, type, x, y) {
    this.id = UID++; this.team = team; this.type = type; this.def = UNITS[type]; this.kind = 'veh';
    this.faction = this.def.f; this.name = this.def.name;
    this.x = x; this.y = y; this.hd = team === 0 ? 0 : Math.PI; this.tr = this.hd; this.speed = 0;
    this.hp = this.def.hp; this.alive = true; this.immobile = false; this.gunDmg = false;
    this.path = null; this.mode = 'move'; this.reverse = false; this.forced = null; this.holdFire = false;
    this.guns = this.def.guns.map(k => ({ w: WEAPONS[k], cd: rand(0, 2), ammo: WEAPONS[k].ammo || VEH_AMMO[WEAPONS[k].snd === 'hmg' ? 'hmg' : WEAPONS[k].type] || 150, target: null })); for (const gg of this.guns) gg.ammo0 = gg.ammo; this.cargo = this.def.supply || 0;
    this.tgtT = rand(0, 0.5); this.reveal = 0; this.shaken = 0; this.flash = 0; this.recoil = 0;
    this.seen = false; this.seenT = -99; this.sight = this.def.sight; this.stealth = 1; this.targets = [];
    this.sup = 0; this.state = 'ok'; this.stuck = 0;
    this.bn = makeBattalion(this);
  }
  order(x, y, mode) {
    if (this.immobile) return;
    const p = G.map.findPath(this.x, this.y, x, y, this.def.move);
    if (!p.length) return;
    this.path = p; this.pi = 0; this.mode = mode; this.reverse = mode === 'reverse'; this.forced = null; this.areaFire = null;
  }
  stop() { this.path = null; this.forced = null; this.areaFire = null; }
  attack(u) { this.forced = u; this.areaFire = null; }
  fireAt(x, y) { this.areaFire = { x, y, until: G.time + 60 }; this.forced = null; }
  shake(t) { this.shaken = Math.max(this.shaken, t); }
  update(dt) {
    const map = G.map;
    this.shaken = Math.max(0, this.shaken - dt); this.reveal = Math.max(0, this.reveal - dt); this.flash = Math.max(0, this.flash - dt); this.recoil = Math.max(0, this.recoil - dt * 3);
    // movement: look ahead along the route, slow for bends, keep the hull off walls, back out when stuck
    let want = 0, steerTo = null;
    const track = this.def.move === 'track', len = this.def.len || 6, wid = this.def.wid || 3;
    if (this.unstickT > 0) { // reversing out of a jam
      this.unstickT -= dt; this.hd += this.unstickDir * (track ? 1.1 : 0.7) * dt; want = -this.def.speed * 0.35;
      if (this.unstickT <= 0 && this.path) { const last = this.path[this.path.length - 1]; const keep = this.repath; this.order(last[0], last[1], this.mode); this.repath = keep; }
    } else if (this.path && !this.immobile) {
      // drop waypoints we are on or have driven past
      while (this.pi < this.path.length) {
        const [px, py] = this.path[this.pi], d = dist(this.x, this.y, px, py);
        const nx2 = this.path[this.pi + 1];
        const passed = nx2 && ((this.x - px) * (nx2[0] - px) + (this.y - py) * (nx2[1] - py)) > 0 && d < 9;
        if (d < 3.5 || passed) this.pi++; else break;
      }
      if (this.pi >= this.path.length) { this.path = null; this.repath = 0; }
      else {
        // pure pursuit: a carrot further along the path, farther when going faster
        const look = 5 + Math.abs(this.speed) * 0.7; let cx = this.x, cy = this.y, left = look, k = this.pi, tx = this.path[k][0], ty = this.path[k][1];
        { const d0 = dist(cx, cy, tx, ty); if (d0 >= left) { tx = cx + (tx - cx) / d0 * left; ty = cy + (ty - cy) / d0 * left; left = 0; } else { left -= d0; cx = tx; cy = ty; } }
        while (left > 0 && k + 1 < this.path.length) { const [ax, ay] = this.path[k + 1], dd = dist(cx, cy, ax, ay); if (dd >= left) { tx = cx + (ax - cx) / dd * left; ty = cy + (ay - cy) / dd * left; left = 0; } else { left -= dd; cx = tx = ax; cy = ty = ay; } k++; }
        steerTo = [tx, ty];
        const fin = this.path[this.path.length - 1], dEnd = dist(this.x, this.y, fin[0], fin[1]);
        let ang = Math.atan2(ty - this.y, tx - this.x); if (this.reverse) ang += Math.PI;
        // steer round other vehicles in the way instead of stopping dead
        for (const o of (G.obst || G.vehicles)) {
          if (o === this || !o.alive) continue; const ox = o.x - this.x, oy = o.y - this.y, od = Math.hypot(ox, oy), R = (len + o.def.len) * 0.5 + 2;
          if (od > R + 8 || od < 0.1) continue; const fa = Math.cos(ang) * ox + Math.sin(ang) * oy; if (fa <= 0) continue;
          const side = -Math.sin(ang) * ox + Math.cos(ang) * oy; ang -= Math.sign(side || 1) * 0.7 * clamp(1 - (od - R) / 8, 0, 1);
        }
        // keep the hull off walls: feel ahead at the front corners and bear away from the blocked side
        const fx = Math.cos(this.hd), fy = Math.sin(this.hd), rx = -fy, ry = fx, fl = len * 0.6 + 1.5, sd = wid * 0.5;
        const lOk = map.passable(this.x + fx * fl - rx * sd, this.y + fy * fl - ry * sd, this.def.move), rOk = map.passable(this.x + fx * fl + rx * sd, this.y + fy * fl + ry * sd, this.def.move);
        if (!this.reverse && lOk !== rOk) ang += (lOk ? -0.5 : 0.5);
        const da = angDiff(this.hd, ang);
        const turn = (track ? 1.15 : 0.85) * dt * (track && Math.abs(da) > 0.9 ? 1.25 : 1);
        this.hd += clamp(da, -turn, turn);
        const c = map.costs[MOVE_IDX[this.def.move]][map.idx(this.x, this.y)];
        const engagedHalt = this.mode === 'amove' && this.targets.length;
        // slow into bends; tracks pivot on the spot for a hard turn, wheels creep round
        const bend = Math.abs(da), turnK = track ? (bend > 0.9 ? 0 : clamp(1 - bend / 1.1, 0.25, 1)) : clamp(1 - bend / 1.5, 0.2, 1);
        want = engagedHalt ? 0 : this.def.speed / Math.min(c, 5) * turnK * (this.reverse ? 0.4 : 1);
        want = Math.min(want, dEnd * 0.7 + 1.2);
      }
    }
    // the player at the controls: throttle and steering straight onto the tracks or wheels
    if (this.drv) {
      const dd = this.drv; this.path = null; this.unstickT = 0; this.reverse = false;
      if (this.immobile) want = 0;
      else { const c = map.costs[MOVE_IDX[this.def.move]][map.idx(this.x, this.y)]; want = dd.thr * this.def.speed / Math.min(c, 5) * (dd.thr < 0 ? 0.45 : 1);
        this.hd += dd.steer * dt * (track ? 1.0 * (Math.abs(dd.thr) > 0.1 ? 0.8 : 1) : 0.8 * clamp(Math.abs(this.speed) / 3, 0, 1) * Math.sign(this.speed || 1)); }
    }
    this.speed += clamp(want - this.speed, -6 * dt, 2.5 * dt);
    if (Math.abs(this.speed) > 0.05) {
      const dir = this.reverse ? -1 : 1;
      const nx = this.x + Math.cos(this.hd) * this.speed * dt * dir, ny = this.y + Math.sin(this.hd) * this.speed * dt * dir;
      // the nose (or tail when backing) must be on drivable ground, not just the centre
      const sg = Math.sign(this.speed * dir), noseX = nx + Math.cos(this.hd) * sg * len * 0.45, noseY = ny + Math.sin(this.hd) * sg * len * 0.45;
      const ok = map.passable(nx, ny, this.def.move) && map.passable(noseX, noseY, this.def.move);
      let blocked = false;
      if (this.stuck < 1.5) for (const o of (G.obst || G.vehicles)) {
        if (o === this || !o.alive) continue; const od = dist(nx, ny, o.x, o.y);
        if (od < (len + o.def.len) * 0.36 && od < dist(this.x, this.y, o.x, o.y)) blocked = true;
      }
      if (ok && !blocked) { this.x = nx; this.y = ny; if (Math.abs(this.speed) > 0.5) this.stuck = Math.max(0, this.stuck - dt); }
      else {
        if (this.unstickT > 0) this.unstickT = 0.001; // backing into something too: stop reversing and replan
        this.speed *= 0.3; this.stuck += dt;
        if (this.stuck > 1.4 && this.path) {
          this.stuck = 0; const last = this.path[this.path.length - 1];
          if (dist(this.x, this.y, last[0], last[1]) < 12 || this.repath > 3) { this.path = null; this.repath = 0; }
          else {
            this.repath = (this.repath || 0) + 1;
            // back out towards the open side, then plan again from there
            const fx = Math.cos(this.hd), fy = Math.sin(this.hd), rx = -fy, ry = fx;
            const lFree = map.passable(this.x + fx * len * 0.5 - rx * wid, this.y + fy * len * 0.5 - ry * wid, this.def.move);
            this.unstickDir = lFree ? 1 : -1; this.unstickT = 1.6;
          }
        }
      }
      // crush infantry? push them aside
      for (const sq of G.squads) for (const s of sq.soldiers) if (s.alive && dist(s.x, s.y, this.x, this.y) < this.def.wid * 0.8) { const a = Math.atan2(s.y - this.y, s.x - this.x); s.x += Math.cos(a) * 1.2; s.y += Math.sin(a) * 1.2; }
    }
    // targeting
    this.tgtT -= dt;
    if (this.tgtT <= 0) { this.tgtT = 0.5; this.acquire(); }
    const main = this.guns[0];
    const af = this.areaFire && G.time < this.areaFire.until ? this.areaFire : null; if (this.areaFire && !af) this.areaFire = null;
    let aim = (main && main.target) || (this.guns[1] && this.guns[1].target) || af;
    if (this.drv) { const rate = (this.def.model === 'tank' ? 0.6 : 1.4) * dt; this.tr += clamp(angDiff(this.tr, this.drv.aimA), -rate, rate); }
    else if (aim) {
      const ta = Math.atan2(aim.y - this.y, aim.x - this.x);
      const rate = (this.def.model === 'tank' ? 0.55 : 1.4) * dt;
      this.tr += clamp(angDiff(this.tr, ta), -rate, rate);
    } else {
      this.tr += clamp(angDiff(this.tr, this.hd), -0.5 * dt, 0.5 * dt);
    }
    for (let gi = 0; gi < this.guns.length; gi++) {
      const g = this.guns[gi]; g.cd -= dt;
      if (this.drv && (gi === 0 || gi === this.drv.g2)) {
        const dv = this.drv; if (!(gi === 0 ? dv.fire : dv.fire2) || g.cd > 0 || g.ammo <= 0) continue;
        if (gi === 0 && this.gunDmg && g.w.type === 'cannon') continue;
        const t = dv.tv && dv.tv.alive ? dv.tv : { kind: 'pt', x: dv.ax, y: dv.ay, alive: true, aimed: true }, ta = Math.atan2(t.y - this.y, t.x - this.x);
        if ((gi === 0 || this.def.model === 'tank' || this.def.model === 'ifv') && Math.abs(angDiff(this.tr, ta)) > (g.w.type === 'cannon' ? 0.035 : 0.12)) continue;
        if (g.w.type === 'at' && t.kind !== 'veh') continue;
        this.fire(g, t); continue;
      }
      const area = !g.target && af && g.w.type !== 'at' && dist(this.x, this.y, af.x, af.y) < g.w.range;
      if ((!area && (!g.target || !g.target.alive)) || g.cd > 0 || g.ammo <= 0 || this.holdFire) continue;
      if (gi === 0 && this.gunDmg && g.w.type === 'cannon') continue;
      const t = area ? { kind: 'pt', x: af.x, y: af.y, alive: true } : g.target, ta = Math.atan2(t.y - this.y, t.x - this.x);
      const tol = g.w.type === 'cannon' || g.w.atgm ? 0.05 : 0.25;
      const turretWeapon = gi === 0 || this.def.model === 'tank' || this.def.model === 'ifv';
      if (turretWeapon && Math.abs(angDiff(this.tr, ta)) > tol) continue;
      if (g.w.atgm && this.speed > 0.5) continue;
      this.fire(g, t);
    }
  }
  acquire() {
    const list = [];
    for (const u of G.units) { if (!u.alive || u.team === this.team || !G.visibleTo(u, this.team)) continue; const d = dist(this.x, this.y, u.x, u.y); if (d < 900) list.push({ u, d }); }
    list.sort((a, b) => a.d - b.d); this.targets = list;
    if (this.forced && !this.forced.alive) this.forced = null;
    for (const g of this.guns) {
      g.target = null;
      const cands = this.forced ? [{ u: this.forced, d: dist(this.x, this.y, this.forced.x, this.forced.y) }, ...list] : list;
      const antiArmour = g.w.type === 'cannon' || g.w.type === 'at';
      // prefer vehicles for AT weapons
      const sorted = antiArmour ? [...cands].sort((a, b) => (b.u.kind === 'veh') - (a.u.kind === 'veh') || a.d - b.d) : cands;
      for (const { u, d } of sorted) {
        if (d > g.w.range || (g.w.min && d < g.w.min)) continue;
        if (u.kind === 'veh' && g.w.type !== 'cannon' && g.w.type !== 'at' && g.w.pen < u.def.armor.s * 0.8) continue;
        if (g.w.type === 'at' && u.kind !== 'veh') continue;
        if (!G.map.los(this.x, this.y, 2.4, u.x, u.y, u.kind === 'veh' ? 2 : 1.4)) continue;
        if (u.kind === 'squad') { if (!u.live.some(s => G.soldierVisible(s, this.team))) continue; }
        g.target = u; break;
      }
    }
  }
  fire(g, t) {
    const w = g.w; g.cd = w.rof * rand(0.9, 1.15) * (this.shaken > 0 ? 1.6 : 1); this.reveal = 3; this.flash = 0.12;
    const d = dist(this.x, this.y, t.x, t.y);
    let acc = w.acc * (1 - Math.pow(d / w.range, 1.4) * 0.6) * (this.speed > 0.5 ? (this.def.stab ? 0.7 : 0.3) : 1) * (this.shaken > 0 ? 0.7 : 1);
    g.ammo--; if (g.ammo === 0 && this.team === G.playerTeam) G.log(`${this.name}: ${w.name} out of ammunition.`, this.team);
    if (w.type === 'at') { G.fireRocket(this, t, w, 1); return; }
    const mx = this.x + Math.cos(this.tr) * this.def.barrel, my = this.y + Math.sin(this.tr) * this.def.barrel;
    if (w.type === 'cannon') {
      this.recoil = 1;
      G.sound('cannon', this.x, this.y);
      G.muzzle(mx, my, this.tr, 2.5);
      if (t.kind === 'veh') {
        acc *= t.speed > 1 ? 0.8 : 1;
        const hit = RNG() < acc;
        const ex = hit ? t.x : t.x + rand(-6, 6) + Math.cos(this.tr) * rand(0, 15), ey = hit ? t.y : t.y + rand(-6, 6) + Math.sin(this.tr) * rand(0, 15);
        G.shell(mx, my, ex, ey, 1100, () => { if (hit && t.alive) G.hitVehicle(t, this.x, this.y, w.pen * (1 - d / w.range * 0.15), w.dmg, this); else G.explode(ex, ey, { r: 3, dmg: 30 }, this, true); });
      } else {
        const sc = t.aimed ? 0.8 + d * 0.004 : 3 + d * 0.015 * (1 - acc);
        const ex = t.x + gauss() * sc, ey = t.y + gauss() * sc;
        G.shell(mx, my, ex, ey, 700, () => G.explode(ex, ey, w.he, this));
      }
      return;
    }
    // MG / autocannon: a string of rounds at the cyclic rate, each flying at muzzle velocity
    const n = w.burst || 1, cyc = w.cyc || 0.1, bz = this.def.turret ? 2.2 : 1.8;
    if (t.kind === 'veh') {
      for (let i = 0; i < n; i++) G.round({ src: this, t, w, p: acc, at: i * cyc, mx, my, mz: bz });
      t.shake(0.4);
    } else if (t.kind === 'pt') {
      G.areaRounds(this, t, w, n, acc / Math.max(0.05, w.acc), this.team, { mx, my, mz: bz, cyc });
    } else {
      const live = t.live.filter(s => G.soldierVisible(s, this.team)); if (!live.length) return;
      const s0 = pick(live), self = this;
      for (let i = 0; i < n; i++) G.round({ src: this, t: s0, w, at: i * cyc, mx, my, mz: bz,
        pick: () => { const l = t.live.filter(s => G.soldierVisible(s, self.team)); return !l.length ? null : RNG() < 0.6 && s0.alive ? s0 : pick(l); },
        p: s => acc * coverVs(s.x, s.y, self.x, self.y) * poseCover(s) });
      t.suppress((w.sup || 8) * n * (acc > 0.25 ? 1.4 : 1)); t.underFire(this);
    }
  }
}
