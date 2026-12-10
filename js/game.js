'use strict';
// ---------- game state, combat resolution, vision, AI ----------
let G = null;

class Game {
  constructor(opts) {
    this.gfx = opts.gfx || "high";
    G = this; UID = 1; AirOps.uid = 0; this.tick = 0;
    // the battle's own dice: seeded, so a replay or a linked machine rolls the same numbers
    this.rng = mulberry32(((opts.seed || 1) * 2654435761) ^ 0x9e3779b9);
    this.pvp = !!opts.pvp; this.facs = [opts.faction, opts.faction === 'FNA' ? 'KTO' : 'FNA'];
    this.playerTeam = opts.pvp ? opts.pvp.me : 0; this.diff = this.pvp ? 1 : opts.diff;
    this.playerFaction = this.facs[this.playerTeam]; this.aiFaction = this.facs[1 - this.playerTeam];
    this.seed = opts.seed || 1; this.gore = opts.gore || 'full'; this.blastCtx = null;
    this.map = new GameMap(opts.seed);
    const rng0 = RNG; RNG = this.rng;
    this.time = 0; this.squads = []; this.vehicles = []; this.units = [];
    this.proj = []; this.fx = []; this.tracers = []; this.rounds = []; this.bullets = []; this.smoke = []; this.decals = []; this.wrecks = []; this.bodies = [];
    this.strikes = []; this.warns = []; this.ghosts = new Map(); this.air = new AirOps(this);
    this.hour0 = opts.hour; this.weather = opts.weather || 'clear';
    const SZ = BATTLE_SIZE[opts.size] || BATTLE_SIZE.std; this.size = opts.size || 'std'; this.ins = opts.ins || 'line'; this.hour = opts.hour || 'noon';
    this.points = [SZ.cp * (this.ins === 'advance' ? 1.15 : 1), SZ.cp]; this.tickets = [SZ.tickets, SZ.tickets]; this.tickets0 = [SZ.tickets, SZ.tickets]; this.over = null;
    this.cool = [{}, {}]; this.dead = [0, 0]; this.vlost = [0, 0];
    this.visionT = 0; this.fogPolys = [];
    this.logs = [];
    this.wx = new WeatherSim(this, this.weather, this.hour);
    this.logi = new Logistics(this);
    this.civ = new Civilians(this);
    this.ai = this.pvp ? null : new AICommander(1, this.facs[1], opts.diff);
    // starting forces
    const fac = this.facs;
    const forces = [opts.force && opts.force.length ? opts.force : startForce(fac[0], this.size), startForce(fac[1], this.size)];
    for (const team of [0, 1]) forces[team].forEach((type, i) => {
      const n = forces[team].length, adv = team === 0 && this.ins === 'advance';
      const x = adv ? 22 + (i % 3) * 14 : team === 0 ? 70 + (i % 2) * 30 : this.map.W - 70 - (i % 2) * 30;
      const y = this.map.H * (n > 6 ? 0.18 : 0.3) + i * (this.map.H * (n > 6 ? 0.64 : 0.4) / n);
      const u = this.spawn(team, type, x, y, false);
      if (team === 0 && opts.roster) applyCampaignRecord(u, opts.roster[i]);
      if (adv) u.order(x + 70 + rand(0, 30), y + rand(-15, 15), 'move');
    });
    // set-piece and infiltration battles open with a deployment phase: the clock waits while the player places his men
    this.deploy = this.ins === 'setpiece' || this.ins === 'dawn' ? { zone: this.map.W * (this.ins === 'dawn' ? 0.4 : 0.27) } : null;
    if (this.ins === 'dawn') { this.infilT = 100; for (const u of this.units) if (u.team === 0) { u.stealth0 = u.stealth; u.stealth *= 0.5; } }
    this.rebuildLists();
    // a campaign battle opens with the front line where the last one left it
    this.campaign = !!opts.campaign; if (opts.enemyK) this.points[1] *= opts.enemyK;
    if (opts.held) { const fl = this.map.flags.slice().sort((a, b) => a.x - b.x); fl.slice(0, opts.held[0]).forEach(f => { f.owner = 0; f.prog = 100; }); fl.slice(fl.length - opts.held[1]).forEach(f => { if (f.owner < 0) { f.owner = 1; f.prog = -100; } }); }
    RNG = rng0;
  }
  // move a unit during the deployment phase: anywhere passable inside the zone
  deployMove(u, x, y) {
    if (!this.deploy) return false;
    const W = this.map.W, z0 = u.team === 0 ? 12 : W - this.deploy.zone + 6, z1 = u.team === 0 ? this.deploy.zone - 6 : W - 12;
    x = clamp(x, z0, z1); y = clamp(y, 12, this.map.H - 12);
    const mi = u.kind === 'veh' ? u.def.move : 'foot', pi = this.map.nearestPassable(this.map.idx(x, y), MOVE_IDX[mi]);
    const nx = (pi % this.map.gw) * CS + CS / 2, ny = ((pi / this.map.gw) | 0) * CS + CS / 2; if (nx < z0 - 6 || nx > z1 + 6) return false;
    const dx = nx - u.x, dy = ny - u.y; u.x = nx; u.y = ny;
    if (u.soldiers) for (const s of u.soldiers) { s.x += dx; s.y += dy; s.tx += dx; s.ty += dy; s.moving = false; }
    if (u.path) u.path = null; if (u.stop) u.stop(); return true;
  }
  beginBattle() { if (!this.deploy) return; this.deploy = null; this.log('The battle has begun.', 0); }
  teamName(t) { return t === this.playerTeam ? FACTIONS[this.playerFaction].short : FACTIONS[this.aiFaction].short; }
  factionOf(t) { return this.facs[t]; }
  log(msg, team) { this.logs.unshift({ msg, t: this.time, team }); if (this.logs.length > 8) this.logs.pop(); }
  rebuildLists() { for (const u of this.units) if (!u.alive && u.team === 0 && !(this.deadUnits || (this.deadUnits = [])).includes(u)) this.deadUnits.push(u); this.squads = this.squads.filter(s => s.alive); this.vehicles = this.vehicles.filter(v => v.alive); this.units = [...this.squads, ...this.vehicles]; }
  spawn(team, type, x, y, moveIn = true) {
    const def = UNITS[type]; let u;
    const mi = def.kind === 'veh' ? def.move : 'foot';
    const pi = this.map.nearestPassable(this.map.idx(x, y), MOVE_IDX[mi]);
    x = (pi % this.map.gw) * CS + CS / 2; y = ((pi / this.map.gw) | 0) * CS + CS / 2;
    if (def.kind === 'veh') { u = new Vehicle(team, type, x, y); this.vehicles.push(u); }
    else { u = new Squad(team, type, x, y); this.squads.push(u); }
    this.units.push(u);
    if (moveIn) u.order(team === 0 ? x + 110 : x - 110, y + rand(-30, 30), 'move');
    return u;
  }
  buy(team, type) {
    const def = UNITS[type]; const now = this.time;
    if (this.points[team] < def.cost || (this.cool[team][type] || 0) > now) return false;
    this.points[team] -= def.cost; this.cool[team][type] = now + def.cd;
    const x = team === 0 ? 20 : this.map.W - 20;
    const y = this.map.H * rand(0.25, 0.75);
    const u = this.spawn(team, type, x, y);
    if (team === this.playerTeam) this.log(`${def.name} arriving from the west.`, team);
    return u;
  }
  // where reinforcements may be called in: your own start area, and around villages you hold
  callZones(team) {
    const W = this.map.W, z = [{ strip: true, x0: team === 0 ? 0 : W - 170, x1: team === 0 ? 170 : W }];
    for (const f of this.map.flags) if (f.owner === team) z.push({ x: f.x, y: f.y, r: 75, name: f.name });
    return z;
  }
  inZone(team, x, y) { return this.map.inside(x, y) && this.callZones(team).some(z => z.strip ? x >= z.x0 && x <= z.x1 : dist(x, y, z.x, z.y) <= z.r); }
  // a reinforcement called to a chosen spot: it drives in over the next few seconds and arrives there
  callIn(team, type, x, y) {
    const def = UNITS[type]; if (!def || !this.inZone(team, x, y)) return false;
    if (this.points[team] < def.cost || (this.cool[team][type] || 0) > this.time) return false;
    this.points[team] -= def.cost; this.cool[team][type] = this.time + def.cd;
    const eta = def.kind === 'veh' ? 9 : 6;
    (this.inbound = this.inbound || []).push({ team, type, x, y, t: this.time + eta, t0: this.time, name: def.name });
    if (team === this.playerTeam) { this.log(`${def.name} en route, arriving in ${eta}s.`, team); this.sound('radio', x, y, true); }
    return true;
  }
  updateInbound() {
    if (!this.inbound || !this.inbound.length) return;
    for (let i = this.inbound.length - 1; i >= 0; i--) {
      const c = this.inbound[i]; if (this.time < c.t) continue; this.inbound.splice(i, 1);
      // they come up from behind your lines and run the last stretch to the spot you picked
      const back = c.team === 0 ? -1 : 1, sx = c.air ? c.x : clamp(c.x + back * 35, 8, this.map.W - 8);
      const u = this.spawn(c.team, c.type, sx, c.y, false);
      if (c.air) { c.pts.forEach((p, k) => { const s = u.soldiers[k]; if (s && this.map.passable(p.x, p.y, 'foot')) { s.x = p.x; s.y = p.y; } }); u.stop(); u.airborne = true; if (c.team === this.playerTeam) this.log(`${c.name} (${u.bn ? u.bn.short : ''}) landed and is forming up.`, c.team); continue; }
      if (u.kind === 'squad') u.heading = c.team === 0 ? 0 : Math.PI; else { u.hd = u.tr = c.team === 0 ? 0 : Math.PI; }
      u.order(c.x, c.y, 'fast');
      if (c.team === this.playerTeam) this.log(`${c.name} (${u.bn ? u.bn.short : ''}) has arrived.`, c.team);
    }
  }
  callArty(team, artyId, x, y) {
    const a = ARTY[this.factionOf(team)].find(a => a.id === artyId); if (!a) return false;
    if (this.points[team] < a.cost || (this.cool[team][artyId] || 0) > this.time) return false;
    this.points[team] -= a.cost; this.cool[team][artyId] = this.time + a.cd;
    // fire on a spot nobody can see is adjusted by map and guesswork: it lands wider
    const seen = this.visibleArea(x, y, team), spread = a.spread * (seen ? 1 : 1.6);
    for (let i = 0; i < a.rounds; i++) {
      const r = Math.sqrt(RNG()) * spread, an = rand(0, TAU);
      this.strikes.push({ t: this.time + a.delay + i * a.interval * rand(0.7, 1.3), x: x + Math.cos(an) * r, y: y + Math.sin(an) * r, he: a.he, team, rocket: a.rocket, illum: a.illum });
    }
    const life = a.delay + a.rounds * a.interval + 1;
    this.fx.push({ type: 'artyMark', x, y, r: spread, t: 0, life, team, d0: a.delay, illum: !!a.illum });
    // the men under it hear the guns and the first rounds coming: a moment later, squads in the open pull out
    if (!a.illum) this.warns.push({ t: this.time + Math.min(2.5, a.delay * 0.35), x, y, r: spread, team, end: this.time + life });
    if (team === this.playerTeam) { this.log(`${a.name}: fire mission confirmed${seen ? '' : ' (unobserved, wider spread)'}, ${a.delay}s.`, team); this.sound('radio', x, y, true); }
    else if (!a.illum && (this.visibleArea(x, y, this.playerTeam) || this.units.some(u => u.alive && u.team === this.playerTeam && dist(u.x, u.y, x, y) < spread + 80))) this.log('Incoming artillery! Get out of the red circle.', team);
    return true;
  }
  // ---------- vision ----------
  soldierVisible(s, team) { if (s.team === team) return true; return s._vis && s._vis[team]; }
  visibleTo(u, team) { if (u.team === team) return true; return !!u._vis && !!u._vis[team]; }
  visibleArea(x, y, team) {
    for (const p of this.fogPolys) { if (p.team !== team) continue; const d = dist(p.x, p.y, x, y); if (d > p.range) continue; const a = Math.atan2(y - p.y, x - p.x); const k = Math.round(((a + TAU) % TAU) / TAU * p.r.length) % p.r.length; if (d < p.r[k]) return true; }
    return false;
  }
  updateVision() {
    const map = this.map, wx = this.wx;
    // every man looks for himself: a squad spots from each soldier's own eyes, not from its centre,
    // so the men on the edge of a wood see what the enemy on the edge of the next wood sees
    const observers = [[], []];
    for (const u of this.units) { if (!u.alive) continue;
      if (u.kind === 'veh') observers[u.team].push(u);
      else for (const s of u.soldiers) if (s.alive) observers[u.team].push({ x: s.x, y: s.y, sight: u.sight, kind: 'sold', s }); }
    for (const u of this.units) {
      if (!u.alive) continue;
      const other = 1 - u.team;
      if (u.kind === 'veh') {
        const conceal = TP[map.typeAt(u.x, u.y)].conceal * (u.reveal > 0 ? 2.5 : 1) * (u.speed > 1 ? 1.3 : 1), lk = wx.sightAt(u.x, u.y) * (wx.night && u.reveal > 0 ? 2 : 1);
        let v = false;
        for (const o of observers[other]) { const d = dist(o.x, o.y, u.x, u.y); if (d > o.sight * Math.min(conceal, 1.6) * lk) continue; const oz = o.kind === 'veh' ? 2.4 : 1.6; if (map.los(o.x, o.y, oz, u.x, u.y, 2.2)) { v = true; break; } }
        u._vis = u._vis || [false, false]; u._vis[other] = v;
      } else {
        let any = false;
        for (const s of u.soldiers) {
          if (!s.alive) continue;
          const conceal = TP[map.typeAt(s.x, s.y)].conceal * u.stealth * (s.reveal > 0 ? 3 : 1) * (s.moving ? 1.25 : 1) * (u.state !== 'ok' ? 0.8 : 1), lk = wx.sightAt(s.x, s.y) * (wx.night && s.reveal > 0 ? 1.8 : 1);
          let v = false;
          for (const o of observers[other]) { const d = dist(o.x, o.y, s.x, s.y); if (d < 40 * Math.max(lk, 0.6) || (d < o.sight * Math.min(conceal, 1.8) * lk && map.los(o.x, o.y, o.kind === 'veh' ? 2.4 : 1.6, s.x, s.y, 1.4))) { v = true; break; } }
          // the man he is shooting at sees the muzzle flash, if he can see back at all
          if (!v && s.reveal > 0 && s.shotAt && s.shotAt.alive && s.shotAt.team !== u.team && dist(s.x, s.y, s.shotAt.x, s.shotAt.y) < 700 && map.los(s.shotAt.x, s.shotAt.y, 1.6, s.x, s.y, 1.4)) v = true;
          s._vis = s._vis || [false, false]; s._vis[other] = v; any = any || v;
        }
        u._vis = u._vis || [false, false]; u._vis[other] = any;
      }
      // ghosts for player
      if (u.team !== this.playerTeam) {
        if (u._vis[this.playerTeam]) { u.seenT = this.time; this.ghosts.delete(u.id); }
        else if (this.time - u.seenT < 0.5) this.ghosts.set(u.id, { x: u.x, y: u.y, kind: u.kind, t: this.time, name: u.name, hd: u.hd });
      }
    }
    for (const [k, g] of this.ghosts) if (this.time - g.t > 12) this.ghosts.delete(k);
    // fog polygons (player + AI for area checks)
    this.fogPolys = [];
    for (const u of this.units) {
      if (!u.alive) continue;
      const N = u.kind === 'veh' ? 96 : 72, r = new Float32Array(N), z = u.kind === 'veh' ? 2.4 : 1.7;
      const R = u.sight * Math.max(wx.sightK, 0.3); for (let k = 0; k < N; k++) r[k] = map.castRay(u.x, u.y, z, k / N * TAU, R);
      this.fogPolys.push({ x: u.x, y: u.y, r, range: R, team: u.team });
    }
  }
  // ---------- combat helpers ----------
  // ---------- small arms: one round at a time ----------
  // A burst is a string of rounds at the gun's cyclic rate. Each round is decided as it leaves the muzzle,
  // then flies at muzzle velocity; it strikes, or kicks up the ground beyond, when it gets there.
  // r: { src (soldier or vehicle), shooter (who gets the credit), t (target unit or soldier), w, p (chance to hit), at (delay), mx, my, mz, pick (soldier chooser for a squad target) }
  round(r) { r.due = this.time + (r.at || 0); this.rounds.push(r); }
  fireRound(r) {
    const src = r.src, w = r.w; if (!src.alive || src.hp <= 0) return;
    let t = r.pick ? r.pick() : r.t; if (!t || !t.alive) { if (!r.t || !r.t.alive) return; t = r.t; }
    const sx = r.mx !== undefined ? r.mx : src.x, sy = r.my !== undefined ? r.my : src.y, sz = r.mz || (src.pose === 'prone' ? 0.4 : src.pose === 'crouch' ? 1.0 : 1.45);
    const veh = t.kind === 'veh', d = Math.max(1, dist(sx, sy, t.x, t.y));
    const p = typeof r.p === 'function' ? r.p(t) : r.p, hit = RNG() < p;
    // where it goes: into him, or past him into the ground, a wall or a bank
    let ex = t.x, ey = t.y, ez = veh ? 1.5 : (t.pose === 'prone' ? 0.3 : t.pose === 'crouch' ? 0.9 : 1.2);
    if (!hit) { const sc = 0.6 + d * 0.012, ux = (t.x - sx) / d, uy = (t.y - sy) / d, side = gauss() * sc, over = rand(-0.2, 1) * (6 + d * 0.15);
      ex = t.x + ux * over - uy * side; ey = t.y + uy * over + ux * side; ez = 0; }
    // a hit already paid for his cover in the odds; a miss goes on until the ground, a wall or a bank stops it
    const f = hit ? 1 : this.map.fireLine(sx, sy, sz, ex, ey, ez || 0.05); let blocked = false;
    if (f < 1) { ex = sx + (ex - sx) * f; ey = sy + (ey - sy) * f; ez = sz + (ez - sz) * f; blocked = true; }
    const kind = w.type === 'autocannon' ? 'autocannon' : w.snd === 'hmg' ? 'hmg' : w.type === 'mg' ? 'mg' : 'rifle';
    src.rounds = (src.rounds || 0) + 1; const tracer = w.tr ? src.rounds % w.tr === 0 : false;
    const b = { x0: sx, y0: sy, z0: sz, x1: ex, y1: ey, z1: ez, t: 0, T: dist(sx, sy, ex, ey) / (w.mv || 750), tracer, kind, team: src.squad ? src.squad.team : src.team, hit: hit && !blocked, tgt: t, w, src: r.shooter || src, a: Math.atan2(ey - sy, ex - sx) };
    if (r.onHit) b.onHit = r.onHit;
    this.bullets.push(b);
    src.flash = 0.06; if (src.kind === 'sold') { src.lastShot = this.time; src.reveal = 2.5; } else this.muzzle(sx, sy, src.tr !== undefined ? src.tr : b.a, kind === 'autocannon' ? 1.6 : kind === 'hmg' ? 1.2 : 0.9);
    this.sound(w.snd, sx, sy);
  }
  // rounds into a spot: they fall around it; a man lying unseen there can still be hit, and everyone near it keeps his head down
  areaRounds(src, af, w, n, k, team, o = {}) {
    const near = [], R = 8, sqs = new Set();
    for (const sq of this.squads) { if (sq.team === team) continue; for (const s of sq.soldiers) if (s.alive && dist(s.x, s.y, af.x, af.y) < R) { near.push(s); sqs.add(sq); } }
    const pt = { kind: 'pt', x: af.x, y: af.y, alive: true, pose: 'prone' }, cyc = o.cyc || w.cyc || 0.1;
    for (let i = 0; i < n; i++) this.round({ src, t: pt, w, at: i * cyc, mx: o.mx, my: o.my, mz: o.mz,
      pick: () => { const l = near.filter(s => s.alive); return l.length && RNG() < 0.5 ? l[Math.floor(RNG() * l.length)] : { kind: 'pt', x: af.x + gauss() * 2.5, y: af.y + gauss() * 2.5, alive: true, pose: 'prone' }; },
      p: t => t.kind === 'sold' ? w.acc * k * 0.35 * coverVs(t.x, t.y, src.x, src.y) * poseCover(t) : 0 });
    for (const sq of sqs) { sq.suppress((w.sup || 3) * n * 0.8); sq.underFire && sq.underFire(src); }
    for (const s of near) s.fear = Math.min(100, s.fear + (w.sup || 3) * n * 0.6 / s.courage);
  }
  bulletArrive(b) {
    const t = b.tgt, w = b.w;
    if (b.onHit) b.onHit(b);
    else if (b.hit && t.alive) {
      if (t.kind === 'veh') { this.hitVehicle(t, b.x0, b.y0, w.pen, w.dmg * (w.type === 'autocannon' ? 1 : 0.18), b.src); t.shake && t.shake(0.25); }
      else { this.hitHeavy = b.kind === 'hmg' || b.kind === 'autocannon' ? b.a : null; t.hit(w.dmg * rand(0.7, 1.3), b.src, b.src.kind === 'veh' ? w.name : undefined); this.hitHeavy = null; }
    }
    if (w.he && w.type === 'autocannon' && t.kind !== 'veh' && RNG() < 0.5 / Math.sqrt(w.burst || 1)) this.explode(b.x1, b.y1, { r: w.he.r, dmg: w.he.dmg * 0.4 }, b.src, true);
    if (!(b.hit && t.kind === 'sold')) this.fx.push({ type: 'bimpact', x: b.x1, y: b.y1, z: b.z1, a: b.a, big: b.kind === 'autocannon' || b.kind === 'hmg', veh: b.hit && t.kind === 'veh', t: 0, life: 0.05, tracer: b.tracer });
  }
  tracer(x0, y0, x1, y1, type) { this.tracers.push({ x0, y0, x1, y1, t: 0, life: type === 'autocannon' || type === 'mg' ? 0.18 : 0.12, type }); }
  muzzle(x, y, a, s) { this.fx.push({ type: 'flash', x, y, a, s, t: 0, life: 0.1 }); if (s > 2) for (let i = 0; i < 4; i++) this.smoke.push({ x: x + rand(-1, 1), y: y + rand(-1, 1), vx: Math.cos(a) * 3 + rand(-1, 1), vy: Math.sin(a) * 3 + rand(-1, 1), r: 2, g: 3, t: 0, life: 3, c: 200 }); }
  shell(x0, y0, x1, y1, speed, onHit) { const d = dist(x0, y0, x1, y1); this.proj.push({ kind: 'shell', x0, y0, x1, y1, t: 0, T: Math.max(0.05, d / speed), onHit }); }
  fireRocket(src, t, w, mult) {
    const sx = src.x, sy = src.y, d = dist(sx, sy, t.x, t.y);
    let acc = w.acc * (1 - Math.pow(d / w.range, 1.3) * 0.5) * mult;
    if (t.kind === 'veh' && t.speed > 1) acc *= w.atgm ? 0.9 : 0.6;
    if (src.kind === 'sold' && src.moving) acc *= 0.5;
    const hit = RNG() < acc;
    const ex = hit ? t.x : t.x + rand(-7, 7), ey = hit ? t.y : t.y + rand(-7, 7);
    this.sound('rocket', sx, sy);
    for (let i = 0; i < 6; i++) this.smoke.push({ x: sx + rand(-1, 1), y: sy + rand(-1, 1), vx: rand(-1, 1), vy: rand(-1, 1), r: 1.5, g: 2, t: 0, life: 2.5, c: 210 });
    const owner = src;
    this.proj.push({ kind: 'rocket', x0: sx, y0: sy, x1: ex, y1: ey, t: 0, T: d / w.speed, trail: 0, onHit: () => {
      if (hit && t.alive && t.kind === 'veh') this.hitVehicle(t, sx, sy, w.pen, w.dmg, owner, w.name);
      else this.explode(ex, ey, w.he, owner, true);
    } });
  }
  fireMortar(s, x, y, w) {
    const ex = x + gauss() * w.scatter * 0.5, ey = y + gauss() * w.scatter * 0.5;
    this.sound('mortar', s.x, s.y);
    this.proj.push({ kind: 'mortar', x0: s.x, y0: s.y, x1: ex, y1: ey, t: 0, T: 3 + dist(s.x, s.y, x, y) / 200, onHit: () => this.explode(ex, ey, w.he, s) });
  }
  throwGrenade(s, x, y) {
    const ex = x + rand(-3, 3), ey = y + rand(-3, 3);
    this.proj.push({ kind: 'grenade', x0: s.x, y0: s.y, x1: ex, y1: ey, t: 0, T: 1.4, onHit: () => this.explode(ex, ey, { r: 6, dmg: 85 }, s, true) });
    this.danger(ex, ey, 9, s.team);
  }
  // men who see a grenade coming scatter away from it, each after his own reaction time
  // squads caught under a fire mission get out of the beaten zone, then carry on with what they were doing.
  // Men dug in (a trench, a garrisoned house) and squads already broken stay where they are.
  displace(w) {
    const m = this.map;
    for (const sq of this.squads) {
      if (!sq.alive || sq.team === w.team || sq.state === 'broken' || (sq.pmS && sq.pmS.alive) || sq.garrison != null) continue;
      const d = dist(sq.anchor.x, sq.anchor.y, w.x, w.y), near = sq.soldiers.some(s => s.alive && dist(s.x, s.y, w.x, w.y) < w.r + 10);
      if (!near || d > w.r + 30) continue;
      const dug = sq.soldiers.filter(s => s.alive && m.dug && m.dug[m.idx(s.x, s.y)]).length; if (dug > sq.live.length / 2) continue;
      const base = d > 1 ? Math.atan2(sq.anchor.y - w.y, sq.anchor.x - w.x) : RNG() * TAU, out = w.r + 22;
      let go = null;
      for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI]) { const a = base + da, x = w.x + Math.cos(a) * out, y = w.y + Math.sin(a) * out; if (m.inside(x, y) && m.passable(x, y, 'foot')) { go = { x, y }; break; } }
      if (!go) continue;
      const resume = sq.path && sq.dest && dist(sq.dest.x, sq.dest.y, w.x, w.y) > w.r + 8 ? { x: sq.dest.x, y: sq.dest.y, mode: sq.mode, t: w.end + 1 } : null;
      sq.order(go.x, go.y, 'fast'); sq.resume = resume;
      if (sq.team === this.playerTeam) this.log(`${sq.name} is pulling back out of the shelling.`, sq.team);
    }
  }
  danger(x, y, r, fromTeam) {
    for (const sq of this.squads) { if (sq.team === fromTeam || dist(sq.x, sq.y, x, y) > r + 25) continue;
      for (const s of sq.soldiers) { if (!s.alive || RNG() > 0.75) continue; const d = dist(s.x, s.y, x, y); if (d > r) continue;
        const a = d > 0.3 ? Math.atan2(s.y - y, s.x - x) : RNG() * TAU, ex = x + Math.cos(a) * (r + rand(2, 4)), ey = y + Math.sin(a) * (r + rand(2, 4));
        if (this.map.passable(ex, ey, 'foot')) s.evade = { x: ex, y: ey, t0: this.time + s.react * 0.6, t1: this.time + 2.6 }; } }
  }
  hitVehicle(v, fx, fy, pen, dmg, src, wname) {
    if (!v.alive) return;
    const a = Math.atan2(fy - v.y, fx - v.x), rel = Math.abs(angDiff(v.hd, a));
    const side = rel < Math.PI / 4 ? 'f' : rel > Math.PI * 0.75 ? 'r' : 's';
    const arm = v.def.armor[side], p = pen * rand(0.85, 1.15);
    const hx = v.x + Math.cos(a) * v.def.wid * 0.5, hy = v.y + Math.sin(a) * v.def.wid * 0.5;
    if (p >= arm) {
      const big = dmg >= 50;
      v.hp -= dmg * rand(0.6, 1.4);
      if (big) {
        this.fx.push({ type: 'spark', x: hx, y: hy, t: 0, life: 0.4, big: true });
        if (RNG() < 0.18 && v.def.move) { if (!v.immobile && v.team === this.playerTeam) this.log(`${v.name} immobilised!`, v.team); v.immobile = true; v.path = null; }
        if (RNG() < 0.12 && !v.gunDmg) { v.gunDmg = true; if (v.team === this.playerTeam) this.log(`${v.name}: main gun damaged.`, v.team); }
        if (RNG() < 0.2 && v.hp < v.def.hp * 0.5) v.hp = 0; // ammo cook-off
      }
      v.shake(1.5);
      if (v.hp <= 0) this.destroyVehicle(v, src, wname);
      else if (big && v.team === this.playerTeam) this.log(`${v.name} penetrated${side === 'r' ? ' from the rear' : side === 's' ? ' in the side' : ''}!`, v.team);
    } else {
      if (dmg >= 50) { this.fx.push({ type: 'spark', x: hx, y: hy, t: 0, life: 0.25 }); this.sound('ricochet', hx, hy); }
      v.shake(dmg >= 50 ? 1 : 0.2);
    }
  }
  destroyVehicle(v, src, wname) {
    if (!v.alive) return;
    v.alive = false;
    this.wrecks.push({ x: v.x, y: v.y, hd: v.hd, tr: v.tr, def: v.def, type: v.type, t: 0, faction: v.faction, team: v.team, pop: v.def.model === 'tank' && RNG() < 0.45, born: this.time });
    this.explode(v.x, v.y, { r: 7, dmg: 70 }, v, true);
    this.tickets[v.team] = Math.max(0, this.tickets[v.team] - Math.round(v.def.cost / 18)); this.vlost[v.team]++;
    const by = src && src.squad ? src.squad.name : src && src.name ? src.name : 'artillery';
    this.log(`${this.teamName(v.team)} ${v.name} destroyed by ${wname || by}.`, v.team);
    if (v.def.model !== 'truck' && RNG() < 0.55) { const c = this.spawn(v.team, 'crew', v.x + 4, v.y + 4, false); c.name = `${v.name} crew`; c.morale = 30; c.bn = v.bn; }
  }
  onSoldierDeath(s, src) {
    const bc = this.blastCtx;
    this.bodies.push({ x: s.x, y: s.y, a: s.face + rand(-0.6, 0.6), c: s.col, h: s.helmet, t: this.time, dir: RNG() < 0.5 ? 1 : -1, wk: s.w.type, sl: s.role === 'Squad leader', at: !!s.at, sc: s.sc || 1, s, bx: bc ? bc.x : undefined, by: bc ? bc.y : undefined, br: bc ? bc.r : 0, crush: bc && bc.crush, hv: !bc && this.hitHeavy != null, site: s.p.died && s.p.died.site, ha: s.lastHitA, face: s.face }); s.body = this.bodies[this.bodies.length - 1];
    if (this.bodies.length > 400) this.bodies.shift();
    this.tickets[s.team] = Math.max(0, this.tickets[s.team] - 1); if (s.squad.def.cost > 0 || s.role === 'Crewman') this.dead[s.team]++;
    const sq = s.squad; sq.morale -= 9; sq.suppress(12);
    const down = this.logi.down(s);
    if (down && s.team === this.playerTeam) this.log(`✚ ${RANK_ABBR[s.p.rank] || s.p.rank} ${s.p.first} ${s.p.last} is down, wounded in the ${(s.p.wounds[s.p.wounds.length - 1] || {}).site || 'body'}.${s.squad.soldiers.some(m => m.alive && m.role === 'Medic') ? '' : ' His squad has no medic.'}`, s.team);
    else if (s.team === this.playerTeam && s.p.died) this.log(`✝ ${RANK_ABBR[s.p.rank] || s.p.rank} ${s.p.first} ${s.p.last} (${s.p.age}) — ${s.p.died.cause[0].toLowerCase() + s.p.died.cause.slice(1)}.`, s.team);
    if (!sq.live.length && sq.def.cost > 0) this.log(`${this.teamName(sq.team)} ${sq.name} wiped out.`, sq.team);
    // the men around him flinch and lose their nerve
    for (const o of this.squads) { if (o.team !== s.team || dist(o.x, o.y, s.x, s.y) > 30) continue; for (const m of o.soldiers) { if (!m.alive) continue; const d = dist(m.x, m.y, s.x, s.y); if (d < 12) { m.fear = Math.min(100, m.fear + (30 * (1 - d / 12) + 8) / m.courage); m.startleT = this.time; m.poseT = Math.min(m.poseT, m.react); } } }
    // nearby squads lose morale
    for (const o of this.squads) if (o !== sq && o.team === s.team && dist(o.x, o.y, s.x, s.y) < 40) o.morale -= 3;
  }
  explode(x, y, he, src, small = false) {
    const map = this.map, r = he.r;
    this.fx.push({ type: 'boom', x, y, r: r, small, t: 0, life: 0.6 + r * 0.03 });
    for (let i = 0; i < Math.min(14, 3 + r); i++) this.smoke.push({ x: x + rand(-r, r) * 0.4, y: y + rand(-r, r) * 0.4, vx: rand(-2, 2), vy: rand(-2, 2), r: r * 0.3, g: r * 0.25, t: 0, life: rand(4, 9), c: rand(70, 120) });
    if (!small || r > 4) this.decals.push({ x, y, r: r * 0.45, a: rand(0, TAU) }); if (this.decals.length > 300) this.decals.shift();
    this.sound(r > 12 ? 'bigboom' : r > 5 ? 'boom' : 'smallboom', x, y);
    const bIn = map.bid[map.idx(x, y)];
    for (const sq of this.squads) {
      const dd = dist(sq.x, sq.y, x, y);
      if (dd > r * 3 + 20) continue;
      if (dd < r * 3) { sq.suppress(55 * (1 - dd / (r * 3)) + 8); for (const m of sq.soldiers) if (m.alive) { const dm = dist(m.x, m.y, x, y); if (dm < r * 3) { m.fear = Math.min(100, m.fear + 40 * (1 - dm / (r * 3)) / m.courage); m.startleT = this.time; m.poseT = Math.min(m.poseT, 0.1 + m.react * 0.5); } } }
      for (const s of sq.soldiers) {
        if (!s.alive) continue; const d = dist(s.x, s.y, x, y); if (d > r) continue;
        // walls and banks shield from the blast on the far side; flat on the ground the fragments go over you
        const ti = map.idx(s.x, s.y); let cov = d < 1.5 ? 1 : coverVs(s.x, s.y, x, y);
        if (map.t[ti] === T.BUILDING) cov = map.bid[ti] === bIn ? 1.1 : Math.min(cov, 0.45);
        if (map.t[ti] === T.FOREST) cov = Math.max(cov, 0.85); // tree bursts
        cov *= s.pose === 'prone' || s.duck ? 0.55 : s.pose === 'crouch' ? 0.8 : 1; // flat on the ground most fragments go over you
        this.blastCtx = { x, y, r, w: src && src.kind === 'sold' ? (src.w.type === 'mortar' ? src.w.name + ' bomb' : src.at && small ? src.at.name : 'hand grenade') : src && src.kind === 'veh' ? (r > 6 ? 'a high-explosive shell' : 'cannon fire') : 'artillery fire' };
        s.hit(he.dmg * (1 - d / r) * cov * rand(0.7, 1.4), src); this.blastCtx = null;
      }
    }
    for (const v of this.vehicles) {
      if (!v.alive) continue;
      const d = dist(v.x, v.y, x, y); if (d > r + v.def.len * 0.5) continue;
      const pen = (he.pen || he.dmg * 0.12) * (1 - d / (r + v.def.len)), arm = v.def.armor.t;
      if (pen > arm) { v.hp -= he.dmg * 0.4 * (1 - d / (r + v.def.len)); v.shake(1); if (v.hp <= 0) this.destroyVehicle(v, src, 'shellfire'); }
      else v.shake(0.6);
      if (v.def.open && d < r) { v.hp -= he.dmg * 0.3; if (v.hp <= 0 && v.alive) this.destroyVehicle(v, src, 'shellfire'); }
    }
    // buildings
    const rr = Math.ceil(r / CS);
    const hitB = new Set();
    for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
      const px = x + dx * CS, py = y + dy * CS; if (!map.inside(px, py)) continue;
      const b = map.bid[map.idx(px, py)]; if (b >= 0) hitB.add(b);
    }
    for (const b of hitB) {
      const bd = map.buildings[b], wasOk = bd.hp >= bd.maxhp * 0.6, wasDead = bd.dead;
      const bdm = he.dmg * (small ? 0.4 : 1) * rand(0.6, 1.2);
      map.damageBuilding(b, bdm, this); if (bd.dead && !wasDead && src) bd.killedBy = src.team !== undefined ? src.team : src.squad ? src.squad.team : -1;
      this.fx.push({ type: 'bhit', b, x, y, dmg: bdm, t: 0, life: 0.05 });
      if (!bd.dead && wasOk && bd.hp < bd.maxhp * 0.6) this.repaint(bd.cx - 1, bd.cy - 1, bd.cx + bd.w + 1, bd.cy + bd.h + 1);
    }
    this.civ.blast(x, y, r, src, hitB);
    // trees: fell some forest cells to rubble? keep simple: big shells clear forest
    if (r >= 14) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const i = map.idx(x + dx * CS, y + dy * CS); if (map.t[i] === T.FOREST && RNG() < 0.4) { map.t[i] = T.RUBBLE; this._treesDirty = true; } }
    if (this._treesDirty) { this._treesDirty = false; map.rebuildCosts(); const cx = Math.floor(x / CS), cy = Math.floor(y / CS); this.repaint(cx - 2, cy - 2, cx + 3, cy + 3); }
  }
  onBuildingCollapse(b) {
    this.log(b.kind === 'church' ? 'The church has collapsed.' : 'A building collapses.', -1);
    for (let i = 0; i < 10; i++) this.smoke.push({ x: (b.cx + rand(0, b.w)) * CS, y: (b.cy + rand(0, b.h)) * CS, vx: rand(-1, 1), vy: rand(-1, 1), r: 4, g: 3, t: 0, life: rand(6, 12), c: 150 });
    for (const sq of this.squads) for (const s of sq.soldiers) if (s.alive && s.x >= b.cx * CS && s.x < (b.cx + b.w) * CS && s.y >= b.cy * CS && s.y < (b.cy + b.h) * CS) { this.blastCtx = { x: s.x, y: s.y, r: 2, w: 'falling masonry', crush: true }; s.hit(rand(30, 90), null); this.blastCtx = null; }
    this.repaint(b.cx - 1, b.cy - 1, b.cx + b.w + 1, b.cy + b.h + 1);
  }
  repaint(cx0, cy0, cx1, cy1) { if (this.onRepaint) this.outside(() => this.onRepaint({ cx0: Math.max(0, cx0), cy0: Math.max(0, cy0), cx1: Math.min(this.map.gw, cx1), cy1: Math.min(this.map.gh, cy1) })); }
  outside(fn) { const p = RNG; RNG = Math.random; try { return fn(); } finally { RNG = p; } }
  sound(kind, x, y, force) { if (this.onSound) this.outside(() => this.onSound(kind, x, y, force)); }
  // ---------- main update ----------
  update(dt) {
    if (this.over || this.deploy) return;
    this.time += dt;
    this.updateInbound();
    if (this.infilT && this.time > this.infilT) { this.infilT = 0; for (const u of this.units) if (u.stealth0) u.stealth = u.stealth0; this.log('First light is gone. The enemy can see you as well as you see him.', 0); }
    // economy
    const owned = [0, 0]; for (const f of this.map.flags) if (f.owner >= 0) owned[f.owner]++;
    const mult = this.pvp ? [1, 1] : [1, [0.75, 1, 1.35][this.diff]];
    this.vkT = (this.vkT || 0) - dt; if (this.vkT <= 0) { this.vkT = 3; this.inc = [0, 0]; for (const f of this.map.flags) if (f.owner >= 0) { f.vk = this.civ.villageK(f); this.inc[f.owner] += f.vk; } }
    for (const t of [0, 1]) this.points[t] += dt * (3 + (this.inc ? this.inc[t] : owned[t]) * 1.6) * mult[t];
    const diff = owned[0] - owned[1];
    if (diff !== 0) { const loser = diff > 0 ? 1 : 0; this.tickets[loser] = Math.max(0, this.tickets[loser] - dt * Math.abs(diff) * 0.22); }
    // vision
    this.visionT -= dt;
    if (this.visionT <= 0) { this.visionT = 0.25; this.updateVision(); }
    if (this.ai) this.ai.update(dt);
    for (const s of this.squads) if (s.alive) s.update(dt);
    this.obst = this.civ.cars.some(c => c.alive && c.state !== 'gone') ? this.vehicles.concat(this.civ.cars.filter(c => c.alive && c.state !== 'gone')) : this.vehicles;
    for (const v of this.vehicles) if (v.alive) v.update(dt);
    this.air.update(dt);
    this.wx.update(dt);
    this.logi.update(dt);
    this.civ.update(dt);
    // projectiles
    for (const p of this.proj) { p.t += dt; if (p.kind === 'rocket') { p.trail -= dt; if (p.trail <= 0) { p.trail = 0.03; const k = p.t / p.T; this.smoke.push({ x: lerp(p.x0, p.x1, k), y: lerp(p.y0, p.y1, k), vx: 0, vy: 0, r: 0.8, g: 1.2, t: 0, life: 1.6, c: 215 }); } } if (p.t >= p.T) { p.done = true; p.onHit(); } }
    this.proj = this.proj.filter(p => !p.done);
    // artillery strikes
    for (const s of this.strikes) {
      if (!s.whistled && this.time > s.t - 1.4) { s.whistled = true; this.sound(s.rocket ? 'rocketin' : 'whistle', s.x, s.y); }
      if (this.time >= s.t && s.illum) { s.done = true; this.wx.flare(s.team, s.x, s.y); continue; }
      if (this.time >= s.t) { s.done = true; this.explode(s.x, s.y, s.he, { name: 'artillery', team: s.team }); }
    }
    this.strikes = this.strikes.filter(s => !s.done);
    for (const w of this.warns) if (!w.done && this.time >= w.t) { w.done = true; this.displace(w); }
    if (this.warns.length) this.warns = this.warns.filter(w => !w.done);
    for (const sq of this.squads) if (sq.resume && this.time > sq.resume.t) { const r = sq.resume; sq.order(r.x, r.y, r.mode); }
    // effects
    for (const f of this.fx) f.t += dt; this.fx = this.fx.filter(f => f.t < f.life);
    for (const t of this.tracers) t.t += dt; this.tracers = this.tracers.filter(t => t.t < t.life);
    if (this.rounds.length) { const due = this.rounds.filter(r => r.due <= this.time); if (due.length) { this.rounds = this.rounds.filter(r => r.due > this.time); for (const r of due) this.fireRound(r); } }
    if (this.bullets.length) { for (const b of this.bullets) { b.t += dt; if (b.t >= b.T && !b.done) { b.done = true; this.bulletArrive(b); } } this.bullets = this.bullets.filter(b => !b.done || b.t < b.T + 0.05); }
    for (const s of this.smoke) { s.t += dt; s.x += s.vx * dt + 0.6 * dt; s.y += s.vy * dt - 0.3 * dt; s.vx *= 0.98; s.vy *= 0.98; }
    this.smoke = this.smoke.filter(s => s.t < s.life); if (this.smoke.length > 900) this.smoke.splice(0, this.smoke.length - 900);
    for (const w of this.wrecks) { w.t += dt; if (w.t < 60 && RNG() < dt * 4) this.smoke.push({ x: w.x + rand(-1, 1), y: w.y + rand(-1, 1), vx: 0.5, vy: -0.3, r: 1.5, g: 2.5, t: 0, life: 7, c: 40 }); }
    // flags
    for (const f of this.map.flags) {
      const c = [0, 0];
      for (const u of this.units) { if (!u.alive || (u.kind === 'squad' && (u.state === 'broken' || u.def.cost === 0))) continue; if (dist(u.x, u.y, f.x, f.y) < 38) c[u.team] += u.kind === 'veh' ? 0.5 : 1; }
      f.contested = c[0] > 0 && c[1] > 0;
      if (c[0] > 0 && c[1] === 0) f.prog = Math.min(100, f.prog + dt * 7 * Math.min(c[0], 3));
      else if (c[1] > 0 && c[0] === 0) f.prog = Math.max(-100, f.prog - dt * 7 * Math.min(c[1], 3));
      const prev = f.owner;
      if (f.prog >= 100) f.owner = 0; else if (f.prog <= -100) f.owner = 1; else if ((f.owner === 0 && f.prog <= 0) || (f.owner === 1 && f.prog >= 0)) f.owner = -1;
      if (prev !== f.owner) this.log(f.owner === -1 ? `${f.letter} — ${f.name} neutralised.` : `${this.teamName(f.owner)} captured ${f.letter} — ${f.name}.`, f.owner);
    }
    // cleanup
    if (this.units.some(u => !u.alive)) this.rebuildLists();
    if (this.tickets[0] <= 0 || this.tickets[1] <= 0) { const w = this.tickets[0] <= 0 ? 1 : 0; this.over = { win: w === this.playerTeam, winner: w }; }
  }
}

// ---------- AI commander ----------
class AICommander {
  constructor(team, faction, diff) { this.team = team; this.faction = faction; this.diff = diff; this.t = 2; this.artyT = 40; this.airT = 75 + RNG() * 40; this.next = null; }
  update(dt) {
    this.t -= dt; this.artyT -= dt; this.airT -= dt;
    if (this.t > 0) return; this.t = 2;
    const g = G, team = this.team;
    // the air arm: every minute or two, if there are points to spare
    if (this.airT <= 0) { this.airT = (95 - this.diff * 15) + RNG() * 50; if (RNG() < 0.55 + this.diff * 0.1) g.air.aiUse(team); }
    const mine = g.units.filter(u => u.team === team && u.alive);
    const enemyVeh = g.vehicles.filter(v => v.team !== team && v.alive && g.visibleTo(v, team));
    // purchasing
    if (!this.next) {
      const roster = ROSTER[this.faction];
      const inf = roster.filter(k => UNITS[k].kind === 'squad'), veh = roster.filter(k => UNITS[k].kind === 'veh');
      const at = roster.filter(k => UNITS[k].icon === 'at' || UNITS[k].icon === 'td');
      let pool = RNG() < 0.62 ? inf : veh;
      if (enemyVeh.length && RNG() < 0.5) pool = at;
      if (g.air.craft.some(c => c.team !== team && c.alive) && RNG() < 0.5) { const sa = roster.filter(k => UNITS[k].manpads); if (sa.length) pool = sa; }
      this.next = pick(pool);
      if (UNITS[this.next].cost > 600 && RNG() < 0.5) this.next = pick(inf);
    }
    if (mine.length < 16 && g.points[team] >= UNITS[this.next].cost + 40) {
      // the AI feeds reinforcements forward through the villages it holds, or brings them on at its own edge
      const held = g.map.flags.filter(f => f.owner === team).sort((a, b) => team === 1 ? a.x - b.x : b.x - a.x);
      const ok = held.length && RNG() < 0.45 ? g.callIn(team, this.next, held[0].x + rand(-25, 25), held[0].y + rand(-25, 25)) : g.buy(team, this.next);
      if (ok) this.next = null;
    }
    if ((g.cool[team][this.next] || 0) > g.time) this.next = null;
    // at night the AI lights up the fight its men are in
    if (g.wx.night && RNG() < 0.12) { const il = ARTY[this.faction].find(a => a.illum); const busy = mine.find(u => u.kind === 'squad' && u.th && g.time - u.fireT < 6);
      if (il && busy && g.points[team] > il.cost + 60 && (g.cool[team][il.id] || 0) < g.time && !g.wx.flares.some(f => f.team === team && dist(f.x, f.y, busy.th.x, busy.th.y) < 140)) g.callArty(team, il.id, busy.th.x, busy.th.y); }
    // artillery
    if (this.artyT <= 0) {
      const arts = ARTY[this.faction].filter(a => !a.illum && g.points[team] > a.cost + 120 && (g.cool[team][a.id] || 0) < g.time);
      if (arts.length) {
        let best = null, bs = 2;
        for (const e of g.units) {
          if (e.team === team || !e.alive || !g.visibleTo(e, team)) continue;
          let sc = 0; for (const o of g.units) if (o.team !== team && o.alive && dist(o.x, o.y, e.x, e.y) < 50) sc += o.kind === 'veh' ? 1.5 : 1;
          if (mine.some(m => dist(m.x, m.y, e.x, e.y) < 70)) sc = 0;
          if (sc > bs) { bs = sc; best = e; }
        }
        if (best) { const a = pick(arts); g.callArty(team, a.id, best.x + rand(-10, 10), best.y + rand(-10, 10)); this.artyT = rand(40, 70) / [0.7, 1, 1.3][this.diff]; }
      }
    }
    // orders
    const flags = g.map.flags;
    const want = flags.map(f => ({ f, prio: f.owner === team ? 0.3 : f.owner === -1 ? 1 : 1.3 }));
    g.logi.aiOrders(team, mine);
    for (const u of mine) {
      if (u.kind === 'squad' && (u.state === 'broken' || u.def.cost === 0)) continue;
      if ((u.kind === 'veh' && u.def.supply) || u.engTask || (u.eng && (u.eng.mines > 0 || RNG() < 0.5))) continue;
      if (u.kind === 'squad' && this.flank(u, mine)) continue;
      if (u.path) continue;
      if (u.kind === 'veh' && u.immobile) continue;
      const here = flags.find(f => dist(f.x, f.y, u.x, u.y) < 40);
      if (here && here.owner !== team) continue; // capturing
      if (here && RNG() < 0.6) continue; // garrison
      if (u.kind === 'squad' && u.targets.length && RNG() < 0.7) continue;
      let best = null, bs = 1e9;
      for (const w of want) {
        const d = dist(u.x, u.y, w.f.x, w.f.y);
        const crowd = mine.filter(m => m.path && m.dest && dist(m.dest.x, m.dest.y, w.f.x, w.f.y) < 50).length;
        const sc = d / w.prio + crowd * 120 + (u.def.icon === 'mor' ? 0 : 0);
        if (sc < bs) { bs = sc; best = w.f; }
      }
      if (!best) continue;
      let tx = best.x + rand(-30, 30), ty = best.y + rand(-30, 30);
      if (u.def.icon === 'mor' || u.def.icon === 'sn') { tx = lerp(u.x, best.x, 0.5); ty = lerp(u.y, best.y, 0.5); }
      u.order(tx, ty, 'amove'); u.dest = { x: tx, y: ty };
    }
  }
  // a squad stuck in a firefight with an enemy dug in behind cover sends someone round the side,
  // while another squad (or the rest of the line) keeps the enemy's heads down
  flank(u, mine) {
    const g = G, e = u.targets.length ? u.targets[0].u : null;
    if (!u.halted || u.haltT < 9 || !e || e.kind !== 'squad' || u.state === 'pinned' || g.time - (u.flankT || -99) < 40) return false;
    if (u.def.icon === 'mor' || u.def.icon === 'sn' || u.def.icon === 'mg') return false;
    const el = e.live; if (!el.length) return false;
    const covNow = el.reduce((a, s) => a + coverVs(s.x, s.y, u.x, u.y), 0) / el.length;
    if (covNow > 0.6) return false;
    if (mine.some(m => m !== u && m.flankOn === e && g.time - m.flankT < 40)) return false;
    // someone has to keep firing: a second squad in contact, or a big enough squad to split its fire
    const base = mine.some(m => m !== u && m.kind && m.targets && m.targets.some(t => t.u === e));
    if (!base && this.diff < 1) return false;
    const D = dist(u.x, u.y, e.x, e.y), a = Math.atan2(u.y - e.y, u.x - e.x), R = clamp(D * 0.7 + 25, 60, 140);
    let best = null, bs = covNow + 0.18;
    for (const side of [-1, 1]) for (const k of [1.2, 1.55]) {
      const fx = e.x + Math.cos(a + side * k) * R, fy = e.y + Math.sin(a + side * k) * R;
      if (!g.map.inside(fx, fy) || !g.map.passable(fx, fy, 'foot')) continue;
      const sc = el.reduce((acc, s) => acc + coverVs(s.x, s.y, fx, fy), 0) / el.length;
      if (sc > bs) { bs = sc; best = { x: fx, y: fy }; }
    }
    if (!best) return false;
    u.order(best.x, best.y, 'move'); u.dest = best; u.flankT = g.time; u.flankOn = e;
    if (g.visibleTo(u, g.playerTeam)) g.log(`Enemy ${u.name} is working round your flank!`, 1 - g.playerTeam);
    return true;
  }
}
