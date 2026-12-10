'use strict';
// ---------- civilians: villagers who stay home until the war reaches them, then run for it on foot or in whatever drives ----------
// Shelling a village with people in it costs command points, nerve and your conduct score; taking it intact is worth more.
const CIV_COATS = ['#7a6a52', '#4a5e7a', '#9a8a6a', '#5a5a60', '#9a4a3a', '#6a7a4a', '#b0a080', '#585870', '#8e3f35', '#7a7268', '#a8a49a', '#3e5a78'];
const CIV_HAIR = ['#2a1d14', '#3a2a1c', '#8a8580', '#c8c4bc', '#1a1410', '#5a4028'];
const CIV_CARS = ['#c8c0a8', '#8a2a22', '#2a4a7a', '#d8d4c8', '#4a6a3a', '#b8902a', '#6a6a6a', '#c4682a', '#7ea4b8', '#5a1e22', '#e6e0cc'];
const CIV_PENALTY = 18;

class Civilians {
  constructor(g) {
    this.g = g; this.people = []; this.cars = []; this.killed = [0, 0]; this.escaped = 0; this.wrecked = [0, 0]; this.t = 1; this.id = 1;
    this.homes = new Map(); // building id -> people sheltering inside
    const m = g.map, r = mulberry32((g.seed * 31 + 7) | 0);
    for (const b of m.buildings) {
      if (b.kind === 'barn' || b.kind === 'church') continue;
      const bx = (b.cx + b.w / 2) * CS, by = (b.cy + b.h / 2) * CS;
      // the front line runs through the middle of the valley: villages near it have mostly emptied already
      const front = Math.abs(bx - m.W / 2) / (m.W / 2);
      const n = Math.floor(r() * (1.2 + front * 2.4));
      const list = []; for (let k = 0; k < n; k++) list.push(this.person(bx, by, b.id, r));
      if (list.length) this.homes.set(b.id, list);
      // a few are out in the yard, and some households still have a car or a tractor
      if (list.length && r() < 0.35) { const p = list.pop(); p.state = 'idle'; p.x = bx + (r() - 0.5) * (b.w + 3) * CS; p.y = by + (r() - 0.5) * (b.h + 3) * CS; if (!m.passable(p.x, p.y, 'foot')) { p.x = bx; p.y = by + (b.h * CS) / 2 + 3; } p.hx = p.x; p.hy = p.y; this.people.push(p); }
      if (r() < 0.22) this.cars.push(this.car(b, r));
    }
  }
  person(x, y, bid, r) {
    const female = r() < 0.55, age = Math.floor(r() < 0.18 ? 6 + r() * 10 : 18 + Math.pow(r(), 0.7) * 66);
    return { id: this.id++, x, y, hx: x, hy: y, b: bid, state: 'home', alive: true, female, age, col: CIV_COATS[(r() * CIV_COATS.length) | 0], hair: age > 58 ? CIV_HAIR[2 + ((r() * 2) | 0)] : CIV_HAIR[(r() * CIV_HAIR.length) | 0],
      first: rPick(r, female ? PEOPLE.female : PEOPLE.male), last: rPick(r, PEOPLE.last), sp: age > 65 ? 1.6 : age < 14 ? 3.2 : 3.6, face: r() * TAU, vel: 0, moving: false, path: null, pi: 0, idleT: r() * 8, sc: age < 14 ? 0.72 : 0.94 + r() * 0.08 };
  }
  car(b, r) {
    const m = this.g.map, tractor = r() < 0.4;
    // park it on the nearest road cell
    let best = null, bd = 1e9; const cx = b.cx + b.w / 2, cy = b.cy + b.h / 2;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const x = Math.floor(cx + dx), y = Math.floor(cy + dy); if (x < 0 || y < 0 || x >= m.gw || y >= m.gh) continue; const t = m.t[y * m.gw + x]; if (t !== T.ROAD && t !== T.TRACK) continue; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = [x * CS + CS / 2, y * CS + CS / 2]; } }
    if (!best) best = [cx * CS, (b.cy + b.h + 1) * CS];
    return { id: this.id++, x: best[0], y: best[1], hd: r() * TAU, b: b.id, alive: true, state: 'parked', tractor, col: tractor ? (r() < 0.5 ? '#b8381e' : '#3a6a3a') : CIV_CARS[(r() * CIV_CARS.length) | 0], def: tractor ? { len: 3.6, wid: 1.9, speed: 5.5 } : { len: 3.5, wid: 1.6, speed: 11 }, speed: 0, path: null, pi: 0, riders: [] };
  }
  // the nearest edge out of the fighting: north or south, whichever is closer
  exitFor(x, y) { const m = this.g.map; return y < m.H / 2 ? { x: clamp(x + rand(-80, 80), 30, m.W - 30), y: 4 } : { x: clamp(x + rand(-80, 80), 30, m.W - 30), y: m.H - 4 }; }
  flee(p) {
    if (p.state === 'flee' || !p.alive) return;
    const g = this.g, m = g.map; p.state = 'flee';
    // a family with a car piles in; everyone else walks
    const car = this.cars.find(c => c.alive && c.state === 'parked' && c.b === p.b);
    if (car && car.riders.length < 4) { car.riders.push(p); p.state = 'car'; p.car = car; if (car.riders.length === 1) car.leaveT = g.time + rand(2, 5); return; }
    const e = this.exitFor(p.x, p.y), path = m.findPath(p.x, p.y, e.x, e.y, 'foot');
    p.path = path.length ? path : null; p.pi = 0; p.goal = e;
  }
  danger(x, y, r) {
    // gunfire and shells nearby send people out of their houses and running
    for (const [bid, list] of this.homes) { const b = this.g.map.buildings[bid], bx = (b.cx + b.w / 2) * CS, by = (b.cy + b.h / 2) * CS; if (Math.abs(bx - x) > r || Math.abs(by - y) > r) continue;
      for (const p of list) if (RNG() < 0.7) { p.state = 'idle'; p.x = bx + rand(-2, 2); p.y = (b.cy + b.h) * CS + 2; if (!this.g.map.passable(p.x, p.y, 'foot')) { p.x = bx; p.y = b.cy * CS - 2; } this.people.push(p); this.flee(p); }
      this.homes.set(bid, list.filter(p => p.state === 'home')); }
    for (const p of this.people) if (p.alive && (p.state === 'idle') && Math.abs(p.x - x) < r && Math.abs(p.y - y) < r) this.flee(p);
  }
  kill(p, src, how) {
    if (!p.alive) return; const g = this.g; p.alive = false; p.state = 'dead'; p.died = { t: g.time, how };
    const team = src && src.team !== undefined ? src.team : src && src.squad ? src.squad.team : -1;
    if (team >= 0) { this.killed[team]++; g.points[team] = Math.max(0, g.points[team] - CIV_PENALTY); for (const sq of g.squads) if (sq.team === team && dist(sq.x, sq.y, p.x, p.y) < 120) sq.morale -= 4; }
    g.bodies.push({ x: p.x, y: p.y, a: p.face + rand(-0.6, 0.6), c: p.col, h: null, t: g.time, dir: RNG() < 0.5 ? 1 : -1, wk: 'none', civ: p, sc: p.sc, br: 0 });
    if (this.logT === undefined || g.time - this.logT > 4) { this.logT = g.time; const who = `${p.first} ${p.last} (${p.age})`;
      g.log(team === g.playerTeam ? `Civilian killed by your ${how}: ${who}. −${CIV_PENALTY} CP.` : team >= 0 ? `Civilian killed by ${g.teamName(team)} ${how}: ${who}.` : `Civilian killed: ${who}.`, team >= 0 ? team : -1); }
  }
  // an explosion: people in the open nearby, and people sheltering in a house it wrecks
  blast(x, y, r, src, bHit) {
    const how = src && src.kind === 'veh' ? 'tank fire' : src && src.name === 'artillery' ? 'artillery' : src && src.name ? src.name : 'shellfire';
    for (const p of this.people) if (p.alive && p.state !== 'car' && dist(p.x, p.y, x, y) < r * 0.9 && RNG() < 0.85) this.kill(p, src, how);
    for (const c of this.cars) if (c.alive && dist(c.x, c.y, x, y) < r * 0.6) { c.alive = false; const t = src && src.team !== undefined ? src.team : -1; if (t >= 0) this.wrecked[t]++; for (const p of c.riders) this.kill(p, src, how); c.riders = []; g_civWreck(this.g, c); }
    if (bHit) for (const b of bHit) { const list = this.homes.get(b); if (!list || !list.length) continue; const bd = this.g.map.buildings[b];
      const lethal = bd.dead ? 0.9 : bd.hp < bd.maxhp * 0.4 ? 0.35 : 0.08;
      for (const p of list) if (RNG() < lethal) { p.x = (bd.cx + bd.w / 2) * CS + rand(-2, 2); p.y = (bd.cy + bd.h / 2) * CS + rand(-2, 2); this.people.push(p); this.kill(p, src, how); }
      this.homes.set(b, list.filter(p => p.alive)); if (!bd.dead) this.danger(x, y, 30); }
    this.danger(x, y, 140);
  }
  // how intact a captured village is, for its income
  villageK(f) { const m = this.g.map; let tot = 0, ok = 0; for (const b of m.buildings) { const bx = (b.cx + b.w / 2) * CS, by = (b.cy + b.h / 2) * CS; if (dist(bx, by, f.x, f.y) > 70) continue; tot++; if (!b.dead && b.hp > b.maxhp * 0.5) ok++; } return tot ? 0.65 + 0.6 * ok / tot : 1; }
  conduct(team) { const m = this.g.map; let wrecked = 0; for (const b of m.buildings) if (b.dead && b.killedBy === team) wrecked++; return Math.round(clamp(100 - this.killed[team] * 4 - wrecked * 1.5 - this.wrecked[team] * 2, 0, 100)); }
  update(dt) {
    const g = this.g, m = g.map;
    this.t -= dt;
    if (this.t <= 0) { this.t = 1;
      // firefights nearby frighten people: any squad shooting within 150 m of a home empties it
      for (const sq of g.squads) if (sq.alive && g.time - sq.fireT < 2) this.danger(sq.fireX, sq.fireY, 110);
      for (const sq of g.squads) if (sq.alive && sq.targets.length && sq.targets[0].d < 300 && RNG() < 0.25) this.danger(sq.x, sq.y, 90);
    }
    for (const p of this.people) {
      if (!p.alive || p.state === 'car' || p.state === 'gone') continue;
      let tx = p.x, ty = p.y, run = false;
      if (p.state === 'idle') { p.idleT -= dt; if (p.idleT <= 0) { p.idleT = rand(4, 12); p.wx = p.hx + rand(-6, 6); p.wy = p.hy + rand(-6, 6); if (!m.passable(p.wx, p.wy, 'foot')) { p.wx = p.hx; p.wy = p.hy; } } tx = p.wx ?? p.x; ty = p.wy ?? p.y; }
      else if (p.state === 'flee') {
        run = true;
        if (p.path && p.pi < p.path.length) { const [px, py] = p.path[p.pi]; tx = px; ty = py; if (dist(p.x, p.y, px, py) < 1.5) p.pi++; }
        else { p.state = 'gone'; this.escaped++; continue; }
        if (p.y < 6 || p.y > m.H - 6) { p.state = 'gone'; this.escaped++; continue; }
      }
      const d = dist(p.x, p.y, tx, ty); p.moving = d > 0.4;
      if (p.moving) { const sp = (run ? p.sp : 1.2) * dt, k = Math.min(1, sp / d), nx = p.x + (tx - p.x) * k, ny = p.y + (ty - p.y) * k; if (m.passable(nx, ny, 'foot')) { p.x = nx; p.y = ny; } else p.pi++; p.face = Math.atan2(ty - p.y, tx - p.x); p.vel = sp / dt; p.run = run; }
      else p.vel = 0;
    }
    if (this.people.length > 200) this.people = this.people.filter(p => p.state !== 'gone' || !p.alive);
    // cars and tractors: wait for the family, then crawl down the road out of the valley
    for (const c of this.cars) {
      if (!c.alive || c.state === 'gone') continue;
      if (c.state === 'parked') { if (c.riders.length && g.time > c.leaveT) { const e = this.exitFor(c.x, c.y), p = m.findPath(c.x, c.y, e.x, e.y, 'wheel'); if (p.length) { c.path = p; c.pi = 0; c.state = 'drive'; if (this.visible(c)) g.log(`A ${c.tractor ? 'tractor towing a trailer of refugees' : 'car full of refugees'} is leaving ${this.placeOf(c)}.`, -1); } else { for (const r of c.riders) { r.state = 'idle'; r.car = null; this.flee(r); } c.riders = []; } } continue; }
      if (!c.path || c.pi >= c.path.length || c.y < 6 || c.y > m.H - 6) { c.state = 'gone'; this.escaped += c.riders.length; for (const r of c.riders) r.state = 'gone'; continue; }
      const [px, py] = c.path[Math.min(c.pi + 1, c.path.length - 1)], da = angDiff(c.hd, Math.atan2(py - c.y, px - c.x));
      c.hd += clamp(da, -1.2 * dt, 1.2 * dt);
      // they stop for anything in the road: soldiers, tanks, each other
      let blocked = false; const ax = c.x + Math.cos(c.hd) * 5, ay = c.y + Math.sin(c.hd) * 5;
      for (const v of g.vehicles) if (v.alive && dist(v.x, v.y, ax, ay) < (v.def.len * 0.5 + 2.5)) blocked = true;
      for (const o of this.cars) if (o !== c && o.alive && o.state === 'drive' && dist(o.x, o.y, ax, ay) < 3) blocked = true;
      const want = blocked ? 0 : c.def.speed * clamp(1 - Math.abs(da), 0.3, 1);
      c.speed += clamp(want - c.speed, -8 * dt, 2 * dt);
      c.x += Math.cos(c.hd) * c.speed * dt; c.y += Math.sin(c.hd) * c.speed * dt;
      if (dist(c.x, c.y, c.path[c.pi][0], c.path[c.pi][1]) < 4) c.pi++;
    }
  }
  visible(o) { return this.g.visibleArea(o.x, o.y, this.g.playerTeam); }
  placeOf(o) { const f = this.g.map.flags.slice().sort((a, b) => dist(a.x, a.y, o.x, o.y) - dist(b.x, b.y, o.x, o.y))[0]; return f ? f.name : 'the village'; }
}
function g_civWreck(g, c) { g.fx.push({ type: 'civwreck', c, t: 0, life: 0.05 }); g.smoke.push({ x: c.x, y: c.y, vx: 0, vy: 0, r: 2, g: 3, t: 0, life: 20, c: 50 }); }
