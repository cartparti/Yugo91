'use strict';
// ---------- air support: helicopters and aircraft called to a spot on the map ----------
// Everything flies in from its own side's map edge. Lift helicopters land a squad, drop planes release
// paratroopers, gunships orbit and hunt, strike aircraft make one bomb run. Anything flying can be shot down.

class AirOps {
  constructor(g) { this.g = g; this.craft = []; this.missiles = []; this.chutes = []; this.wrecks = []; this.aaT = 0; }
  defOf(team, id) { return (AIR[this.g.factionOf(team)] || []).find(a => a.id === id); }
  // a troop landing needs ground a man can stand on; strikes and gunships can go anywhere on the map
  canTarget(team, id, x, y) {
    const d = this.defOf(team, id), m = this.g.map; if (!d || !m.inside(x, y) || (this.g.wx && !this.g.wx.airOk(d.kind))) return false;
    return d.kind === 'lift' || d.kind === 'drop' ? m.passable(x, y, 'foot') : true;
  }
  call(team, id, x, y) {
    const g = this.g, d = this.defOf(team, id); if (!d || !this.canTarget(team, id, x, y)) return false;
    if (g.points[team] < d.cost || (g.cool[team][id] || 0) > g.time) return false;
    g.points[team] -= d.cost; g.cool[team][id] = g.time + d.cd;
    const W = g.map.W, sx = team === 0 ? -160 : W + 160, sy = clamp(y + rand(-160, 160), 40, g.map.H - 40);
    // a strike lines up its run so the bombs walk across the target
    const hd = Math.atan2(y - sy, x - sx);
    const c = { def: d, team, id, x: sx, y: sy, z: d.alt, hd, bank: 0, tx: x, ty: y, phase: 'in', t: 0, hp: d.hp, alive: true, rot: 0, speed: d.speed, fireT: 2, dropped: 0, uid: ++AirOps.uid };
    this.craft.push(c);
    const eta = Math.round(dist(sx, sy, x, y) / d.speed);
    if (team === g.playerTeam) { g.log(`${d.name} inbound, about ${eta}s out.`, team); g.sound('radio', x, y, true); }
    else if (RNG() < 0.5 || g.visibleArea(x, y, g.playerTeam)) g.log(`Enemy aircraft reported: ${d.name.split(' ')[0]} heading in.`, 1);
    return true;
  }
  update(dt) {
    const g = this.g;
    for (const c of this.craft) {
      c.t += dt; c.rot += dt * (c.def.kind === 'lift' || c.def.kind === 'gunship' ? 28 : 40);
      if (!c.alive) { this.falling(c, dt); continue; }
      if (c.flown) { this.flyPlayer(c, dt); continue; }
      const d = c.def, dTo = dist(c.x, c.y, c.tx, c.ty);
      let want = c.hd, spd = d.speed, alt = d.alt;
      if (d.kind === 'lift') {
        if (c.phase === 'in') { want = Math.atan2(c.ty - c.y, c.tx - c.x); spd = d.speed * clamp(dTo / 160, 0.12, 1); alt = dTo < 220 ? lerp(4, d.alt, dTo / 220) : d.alt; if (dTo < 6) { c.phase = 'land'; c.t = 0; } }
        else if (c.phase === 'land') { spd = 0; alt = 2.5; if (c.t > 1.6 && !c.dropped) this.landSquad(c); if (c.t > 5) { c.phase = 'out'; c.t = 0; } }
        else { want = c.team === 0 ? Math.PI : 0; spd = Math.min(d.speed, 6 + c.t * 8); alt = Math.min(d.alt, 3 + c.t * 9); }
      } else if (d.kind === 'drop') {
        // straight across; the stick goes out as the door passes over the spot
        const along = (c.tx - c.x) * Math.cos(c.hd) + (c.ty - c.y) * Math.sin(c.hd);
        if (c.phase === 'in' && along < 18) { c.phase = 'out'; this.dropStick(c); }
      } else if (d.kind === 'strike') {
        const along = (c.tx - c.x) * Math.cos(c.hd) + (c.ty - c.y) * Math.sin(c.hd), half = (d.bombs - 1) * d.spacing / 2;
        // bombs carry forward as they fall: release a little before the line starts
        const lead = d.speed * 1.2;
        while (c.dropped < d.bombs && along < lead + half - c.dropped * d.spacing) this.bomb(c, half - c.dropped * d.spacing + (along - lead - half + c.dropped * d.spacing));
        if (c.dropped >= d.bombs) c.phase = 'out';
      } else if (d.kind === 'gunship') {
        if (c.phase === 'in') { want = Math.atan2(c.ty - c.y, c.tx - c.x); if (dTo < 140) { c.phase = 'loiter'; c.t = 0; } }
        else if (c.phase === 'loiter') {
          // fly a circle round the spot, nose turned in toward the fight
          const a = Math.atan2(c.y - c.ty, c.x - c.tx) + 0.9, R = 150; want = Math.atan2(c.ty + Math.sin(a) * R - c.y, c.tx + Math.cos(a) * R - c.x); spd = d.speed * 0.6;
          c.fireT -= dt; if (c.fireT <= 0) this.gunRun(c);
          if (c.t > d.loiter) { c.phase = 'out'; c.t = 0; if (c.team === g.playerTeam) g.log(`${d.name} is out of ammunition and heading home.`, c.team); }
        } else { want = c.team === 0 ? Math.PI : 0; }
      }
      // turn and fly
      const da = angDiff(c.hd, want), tr = (d.kind === 'strike' || d.kind === 'drop' ? 0.25 : 0.9) * dt;
      c.hd += clamp(da, -tr, tr); c.bank += (clamp(da * 1.5, -0.6, 0.6) - c.bank) * Math.min(1, dt * 3);
      c.speed += (spd - c.speed) * Math.min(1, dt * 1.5); c.z += (alt - c.z) * Math.min(1, dt * 0.9);
      c.x += Math.cos(c.hd) * c.speed * dt; c.y += Math.sin(c.hd) * c.speed * dt;
      if (c.phase === 'out' && (c.x < -260 || c.x > g.map.W + 260 || c.y < -260 || c.y > g.map.H + 260)) c.gone = true;
    }
    this.groundFire(dt);
    for (const m of this.missiles) this.flyMissile(m, dt);
    this.missiles = this.missiles.filter(m => !m.done);
    for (const w of this.wrecks) { w.t += dt; if (w.t < 50 && RNG() < dt * 5) g.smoke.push({ x: w.x + rand(-2, 2), y: w.y + rand(-2, 2), vx: 0.5, vy: -0.3, r: 2, g: 3, t: 0, life: 8, c: 35 }); }
    for (const ch of this.chutes) ch.t += dt;
    this.chutes = this.chutes.filter(ch => ch.t < ch.T + 0.5);
    this.craft = this.craft.filter(c => !c.gone);
  }
  // a pilot's hands on the stick: helicopters hover, climb and sidle; jets keep flying and turn wide
  flyPlayer(c, dt) {
    const g = this.g, d = c.def, f = c.flown, heli = d.kind === 'lift' || d.kind === 'gunship';
    if (heli) {
      const ts = f.thr >= 0 ? f.thr * d.speed : f.thr * 8; c.speed += (ts - c.speed) * Math.min(1, dt * 1.1);
      c.hd += f.steer * 1.1 * dt; c.bank += (f.steer * 0.3 - c.bank) * Math.min(1, dt * 3); c.z = clamp(c.z + f.climb * 11 * dt, 2.5, 240);
    } else {
      const ts = d.speed * (0.6 + 0.4 * Math.max(0, f.thr + 0.5) / 1.5); c.speed += (ts - c.speed) * Math.min(1, dt * 0.6);
      c.hd += f.steer * 0.6 * dt; c.bank += (f.steer * 0.75 - c.bank) * Math.min(1, dt * 2.5); c.z = clamp(c.z + f.climb * 20 * dt, 35, 340);
    }
    c.x = clamp(c.x + Math.cos(c.hd) * c.speed * dt, -250, g.map.W + 250); c.y = clamp(c.y + Math.sin(c.hd) * c.speed * dt, -250, g.map.H + 250);
    const team = c.team, by = { name: d.name, team };
    c.fireCd = (c.fireCd || 0) - dt;
    if (d.kind === 'gunship' && c.ammo) {
      if (f.fire && c.fireCd <= 0 && c.ammo.rockets > 0) { // a pair of 57mm rockets where the nose points
        c.fireCd = 0.3; const R = dist(c.x, c.y, f.ax, f.ay);
        for (let i = 0; i < 2 && c.ammo.rockets > 0; i++) { c.ammo.rockets--; const x = f.ax + gauss() * (1.5 + R * 0.02), y = f.ay + gauss() * (1.5 + R * 0.02);
          this.missiles.push({ kind: 'rocket', x: c.x, y: c.y, z: c.z, x1: x, y1: y, t: -i * 0.08, T: Math.max(0.4, R / 300), team, onHit: () => g.explode(x, y, { r: 6, dmg: 75, pen: 10 }, { name: '57mm rockets', team }, true) }); }
        g.sound('rocket', c.x, c.y, true);
      }
      if (f.fire2 && c.fireCd <= 0 && c.ammo.atgm > 0) {
        f.fire2 = false; let v = null, bd = 25; for (const o of g.vehicles) { if (!o.alive || o.team === team) continue; const dd = dist(o.x, o.y, f.ax, f.ay); if (dd < bd) { bd = dd; v = o; } }
        const w = WEAPONS.malyutka; c.ammo.atgm--; c.atgm = c.ammo.atgm; c.fireCd = 1.2; const R = dist(c.x, c.y, f.ax, f.ay), tx = v ? v.x : f.ax, ty = v ? v.y : f.ay, hit = v && RNG() < 0.8 * (v.speed > 1 ? 0.85 : 1);
        this.missiles.push({ kind: 'atgm', x: c.x, y: c.y, z: c.z, x1: tx, y1: ty, t: 0, T: Math.max(1.2, R / 140), team, onHit: () => { if (hit && v.alive) g.hitVehicle(v, c.x, c.y, w.pen, w.dmg, by, d.name); else g.explode(tx + rand(-3, 3), ty + rand(-3, 3), w.he, by, true); } });
        g.sound('rocket', c.x, c.y, true);
      }
    }
    if (d.kind === 'strike' && f.fire && c.fireCd <= 0 && c.dropped < d.bombs) { c.fireCd = 0.3; const lead = c.speed * 1.2; c.tx = c.x + Math.cos(c.hd) * lead; c.ty = c.y + Math.sin(c.hd) * lead; this.bomb(c, 0); }
  }
  landSquad(c) {
    const g = this.g; c.dropped = 1;
    const u = g.spawn(c.team, c.def.squad, c.tx + rand(-4, 4), c.ty + rand(-4, 4), false);
    u.heading = c.hd; for (const s of u.soldiers) { s.x = c.tx + rand(-6, 6); s.y = c.ty + rand(-6, 6); }
    u.stop(); u.airborne = true;
    if (c.team === g.playerTeam) g.log(`${u.name} (${u.bn ? u.bn.short : ''}) is on the ground.`, c.team);
  }
  dropStick(c) {
    const g = this.g, d = c.def, T = 8; c.dropped = 1;
    const men = UNITS[d.squad].men.length, pts = [];
    for (let i = 0; i < men; i++) { const k = i - (men - 1) / 2; pts.push({ x: c.tx + Math.cos(c.hd) * k * 7 + rand(-5, 5), y: c.ty + Math.sin(c.hd) * k * 7 + rand(-5, 5) }); }
    // wind drift while they hang under the canopies
    const wx = rand(-1.5, 1.5), wy = rand(-1.5, 1.5);
    for (const p of pts) this.chutes.push({ x0: p.x - wx * T, y0: p.y - wy * T, x1: p.x, y1: p.y, z0: c.z, t: 0, T, team: c.team });
    (g.inbound = g.inbound || []).push({ team: c.team, type: d.squad, x: c.tx, y: c.ty, t: g.time + T, t0: g.time, name: UNITS[d.squad].name, air: true, pts });
    if (c.team === g.playerTeam) g.log('Jumpers away!', c.team);
  }
  bomb(c, off) {
    const g = this.g, d = c.def; c.dropped++;
    const x = c.tx + Math.cos(c.hd) * -off + rand(-4, 4), y = c.ty + Math.sin(c.hd) * -off + rand(-4, 4);
    g.strikes.push({ t: g.time + 1.6, x, y, he: d.he, team: c.team, bomb: true });
    this.missiles.push({ kind: 'bomb', x: c.x, y: c.y, z: c.z, x1: x, y1: y, t: 0, T: 1.6, team: c.team });
  }
  // gunship: a missile at a vehicle, else a rocket salvo at the nearest group of men it can see
  gunRun(c) {
    const g = this.g, team = c.team; let best = null, bd = 520;
    for (const v of g.vehicles) { if (!v.alive || v.team === team) continue; const d = dist(v.x, v.y, c.x, c.y); if (!g.visibleTo(v, team) && d > 380) continue; if (d < bd) { bd = d; best = v; } }
    if (best && (c.atgm === undefined ? (c.atgm = 4) : c.atgm) > 0) {
      c.atgm--; c.fireT = 4.5; const w = WEAPONS.malyutka, v = best, hit = RNG() < 0.72 * (v.speed > 1 ? 0.85 : 1);
      this.missiles.push({ kind: 'atgm', x: c.x, y: c.y, z: c.z, x1: v.x, y1: v.y, t: 0, T: Math.max(1.2, bd / 140), team, onHit: () => { if (hit && v.alive) g.hitVehicle(v, c.x, c.y, w.pen, w.dmg, { name: c.def.name, team }, c.def.name); else g.explode(v.x + rand(-6, 6), v.y + rand(-6, 6), w.he, { name: c.def.name, team }, true); } });
      g.sound('rocket', c.x, c.y); return;
    }
    let tgt = null; bd = 480;
    for (const sq of g.squads) { if (!sq.alive || sq.team === team) continue; const d = dist(sq.x, sq.y, c.x, c.y); if (!g.visibleTo(sq, team) && d > 380) continue; if (d < bd) { bd = d; tgt = sq; } }
    if (!tgt) { c.fireT = 1.5; return; }
    c.fireT = 5.5; this._shots = (this._shots || 0) + 1; const s = tgt.soldiers.find(o => o.alive) || tgt;
    for (let i = 0; i < 8; i++) {
      const x = s.x + rand(-14, 14), y = s.y + rand(-14, 14), T = bd / 300 + i * 0.09;
      this.missiles.push({ kind: 'rocket', x: c.x, y: c.y, z: c.z, x1: x, y1: y, t: -i * 0.09, T, team, onHit: () => g.explode(x, y, { r: 6, dmg: 75, pen: 10 }, { name: '57mm rockets', team }, true) });
    }
    g.sound('rocket', c.x, c.y);
  }
  flyMissile(m, dt) {
    m.t += dt; if (m.t < 0) return;
    if (m.kind === 'sam') { // heat seeker: chases its aircraft
      const c = m.target; if (!c || c.gone) { m.done = true; return; }
      const dx = c.x - m.x, dy = c.y - m.y, dz = (c.z + this.g.map.heightAt(c.x, c.y)) - (m.z + this.g.map.heightAt(m.x, m.y)), d = Math.hypot(dx, dy, dz), sp = 420 * dt;
      if (d < sp + 2) { m.done = true; if (c.alive && m.hit) this.damage(c, rand(45, 72), m.team, 'Strela missile'); return; }
      m.x += dx / d * sp; m.y += dy / d * sp; m.z += dz / d * sp; if (m.t > 6) m.done = true; return;
    }
    if (m.t >= m.T) { m.done = true; if (m.onHit) m.onHit(); }
  }
  // everything on the ground with a gun shoots at what flies low over it
  groundFire(dt) {
    this.aaT -= dt; if (this.aaT > 0) return; this.aaT = 0.5; const g = this.g;
    for (const c of this.craft) {
      if (!c.alive || c.x < 0 || c.x > g.map.W) continue; const low = clamp(1.4 - c.z / 140, 0.3, 1.3), fast = c.def.kind === 'strike' && c.def.speed > 100 ? 0.35 : 1;
      for (const v of g.vehicles) { if (!v.alive || v.team === c.team) continue; const aa = v.def.icon === 'aa'; const r = aa ? 900 : 500, d = Math.hypot(v.x - c.x, v.y - c.y, c.z);
        if (d > r) continue; if (RNG() < (aa ? 0.09 : 0.03) * low * fast) { this.damage(c, aa ? rand(6, 12) : rand(2, 5), v.team, v.name); if (aa) v.flash = 0.1; } }
      for (const sq of g.squads) { if (!sq.alive || sq.team === c.team || sq.state === 'broken') continue; const d = Math.hypot(sq.x - c.x, sq.y - c.y, c.z);
        if (sq.def.manpads && (sq.sams === undefined ? (sq.sams = sq.def.manpads) : sq.sams) > 0 && d < 1250 && !(sq.samT > g.time)) {
          sq.sams--; sq.samT = g.time + 9; const gun = sq.soldiers.find(o => o.alive) || sq; gun.flash = 0.2; gun.reveal = 4;
          const hit = RNG() < (c.def.kind === 'strike' && c.def.speed > 100 ? 0.25 : 0.45); // flares, terrain and a hurried shot spoil many launches
          this.missiles.push({ kind: 'sam', x: gun.x, y: gun.y, z: 1.6, target: c, t: 0, hit, team: sq.team });
          g.sound('rocket', gun.x, gun.y);
          if (c.team === g.playerTeam) g.log(`Missile launch! ${c.def.name} is under attack.`, c.team); else if (sq.team === g.playerTeam) g.log(`${sq.name} fires a Strela at the ${c.def.name.split(' ')[0]}.`, 0);
          continue;
        }
        const mg = sq.def.icon === 'mg', r = mg ? 550 : 300; if (d > r) continue;
        if (RNG() < (mg ? 0.03 : 0.008) * low * fast) this.damage(c, mg ? rand(2, 4) : rand(1, 2), sq.team, sq.name);
      }
    }
  }
  damage(c, dmg, byTeam, by) {
    const g = this.g; if (!c.alive) return; c.hp -= dmg; c.hit = 0.25;
    if (c.hp > 0) { if (c.hp < c.def.hp * 0.35 && !c.smoking) { c.smoking = true; if (c.team === g.playerTeam) g.log(`${c.def.name} is hit and trailing smoke!`, c.team); } return; }
    c.alive = false; c.vz = 0; c.spin = (RNG() < 0.5 ? -1 : 1) * rand(1.5, 3);
    g.tickets[c.team] = Math.max(0, g.tickets[c.team] - (c.def.kind === 'lift' && !c.dropped ? 25 : 12));
    g.log(c.team === g.playerTeam ? `${c.def.name} shot down by ${by}!` : `${by} brought down the enemy ${c.def.name.split(' ')[0]}!`, c.team === g.playerTeam ? 1 : 0);
  }
  falling(c, dt) {
    const g = this.g; c.vz -= 9.8 * dt; c.z += c.vz * dt; c.hd += c.spin * dt; c.bank += c.spin * 0.3 * dt; c.speed *= 1 - dt * 0.3;
    c.x += Math.cos(c.hd) * c.speed * dt; c.y += Math.sin(c.hd) * c.speed * dt;
    if (c.z <= 0.5) { c.gone = true; g.explode(clamp(c.x, 2, g.map.W - 2), clamp(c.y, 2, g.map.H - 2), { r: 14, dmg: 140, pen: 20 }, { name: 'crashing aircraft', team: c.team });
      if (c.x > 0 && c.x < g.map.W && c.y > 0 && c.y < g.map.H) this.wrecks.push({ x: c.x, y: c.y, hd: c.hd, t: 0, model: c.def.model }); }
  }
  // the AI's air arm: hit what it can see of the player, or put troops on a flag it wants
  aiUse(team) {
    const g = this.g, list = AIR[g.factionOf(team)] || []; if (!list.length) return false;
    const ready = list.filter(a => (!g.wx || g.wx.airOk(a.kind)) && g.points[team] >= a.cost + 120 && !((g.cool[team][a.id] || 0) > g.time)); if (!ready.length) return false;
    const a = pick(ready);
    if (a.kind === 'lift' || a.kind === 'drop') {
      const f = g.map.flags.filter(f => f.owner !== team).sort((p, q) => dist(p.x, p.y, team === 0 ? 0 : g.map.W, p.y) - dist(q.x, q.y, team === 0 ? 0 : g.map.W, q.y))[0];
      return f ? this.call(team, a.id, f.x + rand(-30, 30), f.y + rand(-30, 30)) : false;
    }
    const tgts = g.units.filter(u => u.alive && u.team !== team && g.visibleTo(u, team)); if (!tgts.length) return false;
    const t = a.kind === 'gunship' ? (tgts.find(u => u.kind === 'veh') || pick(tgts)) : pick(tgts);
    return this.call(team, a.id, t.x, t.y);
  }
}
AirOps.uid = 0;
