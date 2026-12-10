'use strict';
// ---------- logistics: ammunition and supply trucks, medics and the wounded, engineers (mines, trenches, demolitions) ----------
const SUPPLY_R = 42, DEPOT_W = 170, BLEED = [70, 150];

class Logistics {
  constructor(g) {
    this.g = g; this.cas = []; this.mines = []; this.saved = [0, 0]; this.lowLog = new Map(); this.t = 0; this.fuses = [];
    g.map.dug = g.map.dug || new Uint8Array(g.map.t.length); this.trenches = [];
  }
  // ---- the wounded ----
  // called as a man falls: some wounds can be survived if a medic reaches him in time
  down(s) {
    const g = this.g, p = s.p, bc = g.blastCtx, w = p.wounds[p.wounds.length - 1];
    if (!w || s.squad.def.cost === 0 || (bc && (bc.crush || bc.r >= 9)) || s.hp < -70) return false;
    const site = w.site || '', base = /head|neck|face/.test(site) ? 0.08 : /chest|heart|abdomen|stomach|back|torso/.test(site) ? 0.45 : 0.75;
    if (RNG() > base) return false;
    const c = { s, x: s.x, y: s.y, team: s.team, sq: s.squad, t: g.time, until: g.time + rand(BLEED[0], BLEED[1]), medic: null, care: 0, need: 6, tries: 0 };
    this.cas.push(c); p.down = true; return true;
  }
  save(c, m) {
    const g = this.g, s = c.s, p = s.p;
    c.done = true; p.died = null; p.down = false; p.evac = { t: g.time, by: m ? `${m.p.rank} ${m.p.first} ${m.p.last}` : null, wound: (p.wounds[p.wounds.length - 1] || {}).site };
    this.saved[c.team]++; g.tickets[c.team] = Math.min(g.tickets0[c.team], g.tickets[c.team] + 1);
    const b = g.bodies.find(b => b.s === s); if (b) b.evac = true;
    if (m && m.p) m.p.saves = (m.p.saves || 0) + 1;
    if (c.team === g.playerTeam) g.log(`✚ ${m ? `${m.p.first} ${m.p.last} patched up` : 'Stretcher-bearers carried off'} ${RANK_ABBR[p.rank] || p.rank} ${p.first} ${p.last}: on his way to the aid post.`, c.team);
  }
  assign(c, m, buddy) { c.medic = m; c.buddy = buddy; c.need = buddy ? 11 : 6; c.care = 0; c.phase = 'go'; m.task = c; m.treat = false; }
  release(c) { const m = c.medic; if (m) { if (m.task === c) m.task = null; m.treat = false; m.drag = false; } c.medic = null; c.hx = undefined; if (c.phase === 'drag') c.phase = 'go'; if (c.b) c.b.drag = false; }
  threatTo(c) {
    const g = this.g; let best = null, bd = 260;
    for (const u of g.units) { if (!u.alive || u.team === c.team || !g.visibleTo(u, c.team)) continue; const d = dist(u.x, u.y, c.x, c.y); if (d < bd) { bd = d; best = u; } }
    return best || (c.sq.alive && c.sq.th) || null;
  }
  // ---- engineering ----
  task(sq, kind, x, y) {
    const g = this.g, e = sq.eng; if (!e) return false;
    if (kind === 'mine' && e.mines <= 0) return 'No mines left';
    if (kind === 'blow') { if (e.charges <= 0) return 'No demolition charges left'; const b = this.bridgeNear(x, y, 40); if (!b) return 'Pick a point on a bridge'; x = b.x; y = b.y; }
    if (!g.map.passable(x, y, 'foot') && kind !== 'blow') return 'Pick open ground';
    sq.order(x, y, kind === 'dig' ? 'move' : 'fast');
    sq.engTask = { kind, x, y, t: 0, dur: kind === 'mine' ? 7 : kind === 'dig' ? 12 : 14 };
    return true;
  }
  bridgeNear(x, y, r) {
    const m = this.g.map, R = Math.ceil(r / CS), cx0 = Math.floor(x / CS), cy0 = Math.floor(y / CS); let best = null, bd = 1e9;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const cx = cx0 + dx, cy = cy0 + dy; if (cx < 0 || cy < 0 || cx >= m.gw || cy >= m.gh) continue;
      if (m.t[cy * m.gw + cx] !== T.BRIDGE) continue; const px = cx * CS + CS / 2, py = cy * CS + CS / 2, d = dist(x, y, px, py); if (d < bd && d <= r) { bd = d; best = { x: px, y: py }; } }
    return best;
  }
  layMines(sq, x, y) {
    const g = this.g; sq.eng.mines--;
    const a = sq.team === 0 ? 0 : Math.PI;
    for (let k = 0; k < 6; k++) { const o = (k - 2.5) * 4.2, mx = x + Math.cos(a + Math.PI / 2) * o + rand(-1.5, 1.5), my = y + Math.sin(a + Math.PI / 2) * o + rand(-1.5, 1.5);
      if (g.map.passable(mx, my, 'wheel') || g.map.passable(mx, my, 'foot')) this.mines.push({ x: mx, y: my, team: sq.team, at: k % 2 === 0, armT: g.time + 3 }); }
    if (sq.team === g.playerTeam) g.log(`${sq.name} laid a minefield. ${sq.eng.mines} mine load${sq.eng.mines === 1 ? '' : 's'} left.`, sq.team);
  }
  dig(sq, x, y) {
    const g = this.g, m = g.map, a = sq.team === 0 ? 0 : Math.PI, perp = a + Math.PI / 2, cells = [];
    for (let k = -5; k <= 5; k++) { const zz = (k % 2) * 1.2; const px = x + Math.cos(perp) * k * CS + Math.cos(a) * zz, py = y + Math.sin(perp) * k * CS + Math.sin(a) * zz;
      if (!m.inside(px, py)) continue; const i = m.idx(px, py), t = m.t[i]; if (t === T.WATER || t === T.BUILDING || t === T.BRIDGE || t === T.ROAD || t === T.WALL) continue;
      m.dug[i] = 1; cells.push([px, py]); }
    const tr = { x, y, a, cells, team: sq.team, t: g.time }; this.trenches.push(tr);
    g.fx.push({ type: 'trench', tr, t: 0, life: 0.05 });
    if (sq.team === g.playerTeam) g.log(`${sq.name} dug a fire trench. Any squad that settles there gets cover from the front and the flanks.`, sq.team);
  }
  blowBridge(sq, x, y) {
    const g = this.g, m = g.map; sq.eng.charges--;
    const R = 6, cx0 = Math.floor(x / CS), cy0 = Math.floor(y / CS), cells = [];
    // flood-fill the bridge span from the charge point
    const seen = new Set(), q = [[cx0, cy0]];
    while (q.length && cells.length < 60) { const [cx, cy] = q.pop(), k = cy * m.gw + cx; if (seen.has(k) || cx < 0 || cy < 0 || cx >= m.gw || cy >= m.gh) continue; seen.add(k);
      if (m.t[k] !== T.BRIDGE || Math.abs(cx - cx0) > R * 3 || Math.abs(cy - cy0) > R * 3) continue; cells.push(k); q.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]); }
    for (const k of cells) m.t[k] = T.WATER;
    m.rebuildCosts();
    for (let i = 0; i < 4; i++) g.explode(x + rand(-8, 8), y + rand(-8, 8), { r: 12, dmg: 160, pen: 60 }, { name: 'demolition charges', team: sq.team });
    for (const v of g.vehicles) if (v.alive && cells.includes(m.idx(v.x, v.y))) g.destroyVehicle(v, null, 'the falling bridge');
    for (const o of g.squads) for (const s of o.soldiers) if (s.alive && cells.includes(m.idx(s.x, s.y))) { g.blastCtx = { x, y, r: 3, w: 'the falling bridge', crush: true }; s.hit(200, null); g.blastCtx = null; }
    g.fx.push({ type: 'bridge', x, y, t: 0, life: 0.05 });
    g.log(`${g.teamName(sq.team)} engineers blew the bridge!`, sq.team);
    for (const u of g.units) if (u.alive && u.path) { const d = u.dest || u.path[u.path.length - 1]; if (d) u.order(d.x !== undefined ? d.x : d[0], d.y !== undefined ? d.y : d[1], u.mode || 'move'); }
  }
  // ---- per frame ----
  update(dt) {
    const g = this.g; this.t -= dt;
    // casualties bleed. A medic runs out to the nearest one; failing that, one of his own mates goes.
    // A man lying in the open is dragged into cover first, then patched up.
    for (const c of this.cas) {
      if (c.done) continue;
      const m = c.medic;
      if (g.time > c.until) { c.done = true; c.s.p.down = false; this.release(c); if (c.team === g.playerTeam) { const p = c.s.p; g.log(`✝ ${RANK_ABBR[p.rank] || p.rank} ${p.first} ${p.last} died of his wounds.`, c.team); } continue; }
      if (m && (!m.alive || m.task !== c || m.pm)) { this.release(c); continue; }
      if (!m) continue;
      const d = dist(m.x, m.y, c.x, c.y);
      if (c.phase === 'go' && d < 1.8) { // reached him: is he lying where the enemy can hit him?
        const th = this.threatTo(c); let to = null;
        if (th && coverVs(c.x, c.y, th.x, th.y) > 0.6) { const spot = c.sq.nearCover(c, 4, th); if (spot && coverVs(spot.x, spot.y, th.x, th.y) < coverVs(c.x, c.y, th.x, th.y) - 0.15 && dist(spot.x, spot.y, c.x, c.y) > 2) to = spot; }
        if (to) { c.phase = 'drag'; c.to = to; m.drag = true; if (c.team === g.playerTeam && RNG() < 0.6) g.log(`${m.p.first} ${m.p.last} is dragging ${c.s.p.first} ${c.s.p.last} into cover.`, c.team); }
        else c.phase = 'treat';
      }
      if (c.phase === 'drag') {
        const dx = c.to.x - c.x, dy = c.to.y - c.y, L = Math.hypot(dx, dy);
        if (L < 0.4) { c.phase = 'treat'; m.drag = false; c.hx = undefined; if (c.b) c.b.drag = false; }
        else {
          if (d < 1.9) { const k = Math.min(L, 1.15 * dt) / L; c.x += dx * k; c.y += dy * k; }
          c.hx = c.x + dx / L * 0.9; c.hy = c.y + dy / L * 0.9; // he walks backwards ahead of the man, hands under his arms
          const b = c.b || (c.b = g.bodies.find(b => b.s === c.s)); if (b) { b.drag = true; b.dx = c.x; b.dy = c.y; b.hx = c.hx; b.hy = c.hy; }
        }
      }
      if (c.phase === 'treat' && d < 1.8) {
        c.care += dt; m.treat = true;
        if (c.care > c.need) {
          m.task = null; m.treat = false; c.medic = null; c.care = 0;
          if (!c.buddy || RNG() < 0.55) this.save(c, m);
          else { // field dressing and a tourniquet buy him time, but he still needs a medic or a stretcher
            c.until = Math.max(c.until, g.time) + 70; c.tries++; c.stable = true;
            if (c.team === g.playerTeam) g.log(`${m.p.first} ${m.p.last} stopped ${c.s.p.first} ${c.s.p.last}'s bleeding, but he needs a medic.`, c.team);
          }
        }
      }
    }
    for (const sq of g.squads) {
      if (!sq.alive || sq.state === 'broken') continue;
      // the squad medic, if he is free (not when his squad is pinned flat)
      const md = sq.state !== 'pinned' && sq.soldiers.find(s => s.alive && s.role === 'Medic' && !s.pm && !s.task);
      if (md) {
        let best = null, bd = 85; for (const c of this.cas) { if (c.done || c.team !== sq.team || (c.medic && !c.buddy)) continue; const d = dist(md.x, md.y, c.x, c.y); if (d < bd) { bd = d; best = c; } }
        if (best) { if (best.medic) this.release(best); this.assign(best, md, false); if (RNG() < 0.5 && sq.team === g.playerTeam) g.log(`${sq.name}: medic ${md.p.last} is running out to ${best.s.p.first} ${best.s.p.last}.`, sq.team); }
      }
      // buddy aid: a mate from his own squad, once, if no medic is on the way
      for (const c of this.cas) {
        if (c.done || c.medic || c.sq !== sq || c.tries >= 1) continue;
        const near = sq.state === 'pinned' ? 18 : 45;
        let best = null, bd = near;
        for (const s of sq.soldiers) { if (!s.alive || s.pm || s.task || s.role === 'Squad leader' || s.hp < 40 || s.fear > 85 * s.courage || s.w.type === 'mortar') continue; const d = dist(s.x, s.y, c.x, c.y); if (d < bd) { bd = d; best = s; } }
        if (best) { this.assign(c, best, true); if (sq.team === g.playerTeam && RNG() < 0.7) g.log(`${best.p.first} ${best.p.last} goes to help ${c.s.p.first} ${c.s.p.last}.`, sq.team); }
      }
    }
    if (this.cas.length > 60) this.cas = this.cas.filter(c => !c.done);
    // engineer tasks
    for (const sq of g.squads) {
      const e = sq.engTask; if (!e || !sq.alive) continue;
      if (sq.state === 'broken') { sq.engTask = null; continue; }
      if (sq.path && dist(sq.x, sq.y, e.x, e.y) > 14) continue;
      if (dist(sq.x, sq.y, e.x, e.y) > 22) { if (!sq.path) sq.engTask = null; continue; }
      if (sq.state === 'pinned') continue;
      e.t += dt; sq.working = e;
      if (e.t >= e.dur) { sq.engTask = null; sq.working = null; if (e.kind === 'mine') this.layMines(sq, e.x, e.y); else if (e.kind === 'dig') this.dig(sq, e.x, e.y); else { // charges set: pull back, then the fuse burns down
        const bx = clamp(e.x + (sq.team === 0 ? -55 : 55), 10, g.map.W - 10); sq.order(bx, e.y + rand(-10, 10), 'fast'); this.fuses.push({ sq, x: e.x, y: e.y, t: g.time + 9 });
        if (sq.team === g.playerTeam) g.log(`${sq.name}: charges set, fuse lit. Clear the bridge!`, sq.team); } }
    }
    for (const f of this.fuses) if (!f.done && g.time >= f.t) { f.done = true; this.blowBridge(f.sq, f.x, f.y); }
    if (this.fuses.length && this.fuses.every(f => f.done)) this.fuses = [];
    // mines: anything heavy enough sets them off; men usually step over the anti-tank ones
    for (const mn of this.mines) {
      if (mn.gone || g.time < mn.armT) continue;
      for (const v of g.vehicles) { if (!v.alive || v.team === mn.team || dist(v.x, v.y, mn.x, mn.y) > v.def.wid * 0.6 + 0.8) continue;
        mn.gone = true; g.explode(mn.x, mn.y, { r: 5, dmg: 60 }, { name: 'a mine', team: mn.team }, true);
        g.hitVehicle(v, v.x, v.y + 0.01, mn.at ? 160 : 40, mn.at ? 90 : 30, { name: 'a mine', team: mn.team }, 'a mine');
        if (v.alive && v.def.move) { v.immobile = true; v.path = null; if (v.team === g.playerTeam) g.log(`${v.name} hit a mine and lost a track!`, v.team); }
        else if (v.team === g.playerTeam) g.log(`${v.name} ran onto a mine.`, v.team);
        break; }
      if (mn.gone || mn.at) continue;
      for (const sq of g.squads) { if (sq.team === mn.team || dist(sq.x, sq.y, mn.x, mn.y) > 30) continue;
        const s = sq.soldiers.find(s => s.alive && dist(s.x, s.y, mn.x, mn.y) < 1.1); if (!s) continue;
        mn.gone = true; g.explode(mn.x, mn.y, { r: 4, dmg: 120 }, { name: 'a mine', team: mn.team }, true); if (sq.team === g.playerTeam) g.log(`${sq.name} walked into a minefield!`, sq.team); break; }
    }
    if (this.mines.some(m => m.gone)) this.mines = this.mines.filter(m => !m.gone);
    // resupply, twice a second
    if (this.t > 0) return; this.t = 0.5;
    const trucks = g.vehicles.filter(v => v.alive && v.def.supply);
    for (const v of trucks) {
      const home = v.team === 0 ? v.x < DEPOT_W : v.x > g.map.W - DEPOT_W;
      if (home) v.cargo = Math.min(v.def.supply, v.cargo + 60);
      if (v.cargo <= 0 || (v.speed || 0) > 1.2) continue;
      for (const sq of g.squads) if (sq.alive && sq.team === v.team && dist(sq.x, sq.y, v.x, v.y) < SUPPLY_R) v.cargo -= this.rearm(sq, 0.12, v.cargo);
      for (const o of g.vehicles) if (o.alive && o !== v && o.team === v.team && dist(o.x, o.y, v.x, v.y) < 28) v.cargo -= this.rearmVeh(o, 0.08, v.cargo);
      v.cargo = Math.max(0, v.cargo);
      if (v.cargo <= 0 && !v.emptyLog && v.team === g.playerTeam) { v.emptyLog = true; g.log(`${v.name} is empty. Send it back to the start line to reload.`, v.team); }
      if (v.cargo > 100) v.emptyLog = false;
    }
    // the depot at your own edge rearms anyone who walks back to it, slowly
    for (const sq of g.squads) if (sq.alive && (sq.team === 0 ? sq.x < DEPOT_W : sq.x > g.map.W - DEPOT_W)) this.rearm(sq, 0.04, 1e9);
    for (const o of g.vehicles) if (o.alive && (o.team === 0 ? o.x < DEPOT_W : o.x > g.map.W - DEPOT_W)) this.rearmVeh(o, 0.03, 1e9);
    // warnings
    for (const sq of g.squads) {
      if (!sq.alive || sq.team !== g.playerTeam || sq.def.cost === 0) continue;
      const k = sq.ammoK(), was = this.lowLog.get(sq.id);
      if (k < 0.25 && !was) { this.lowLog.set(sq.id, true); g.log(`${sq.name} is running low on ammunition.`, sq.team); }
      else if (k > 0.5 && was) this.lowLog.delete(sq.id);
    }
  }
  // tops a squad up by a fraction of a full load per man; returns the supply used (a full man costs 10)
  rearm(sq, frac, budget) {
    let used = 0;
    for (const s of sq.soldiers) {
      if (!s.alive || used >= budget) continue;
      if (s.ammo < s.ammo0) { const give = Math.min(s.ammo0 - s.ammo, Math.ceil(s.ammo0 * frac)); s.ammo += give; used += give / s.ammo0 * 10; }
      if (s.at && s.atAmmo < s.at.ammo && RNG() < frac * 2) { s.atAmmo++; used += 18; }
      if (s.w.type !== 'mortar' && s.nades < 2 && RNG() < frac * 3) { s.nades++; used += 3; }
      if (sq.eng && sq.eng.mines < (sq.def.eng.mines || 0) && RNG() < frac) { sq.eng.mines++; used += 30; }
    }
    return used;
  }
  rearmVeh(v, frac, budget) {
    let used = 0;
    for (const g of v.guns) { if (used >= budget || g.ammo >= g.ammo0) continue; const give = Math.max(1, Math.round(g.ammo0 * frac)); g.ammo = Math.min(g.ammo0, g.ammo + give); used += give / g.ammo0 * 40; }
    return used;
  }
  // ---- the AI's use of trucks and engineers ----
  aiOrders(team, mine) {
    const g = this.g, held = g.map.flags.filter(f => f.owner === team);
    for (const v of mine) {
      if (v.kind !== 'veh' || !v.def.supply || v.path) continue;
      if (v.cargo < 150) { v.order(team === 0 ? 60 : g.map.W - 60, v.y, 'move'); continue; }
      const needy = mine.filter(u => u.kind === 'squad' && u.ammoK() < 0.6 && g.time - u.fireT > 8).sort((a, b) => a.ammoK() - b.ammoK())[0];
      if (needy && dist(needy.x, needy.y, v.x, v.y) > 25) v.order(needy.x + rand(-10, 10), needy.y + rand(-10, 10), 'move');
    }
    for (const u of mine) {
      if (u.kind !== 'squad' || !u.eng || u.engTask || u.path) continue;
      const f = held.length ? held[(RNG() * held.length) | 0] : null; if (!f) continue;
      const dir = team === 0 ? 1 : -1;
      if (u.eng.mines > 0 && RNG() < 0.6) this.task(u, 'mine', f.x + dir * rand(40, 70), f.y + rand(-30, 30));
      else if (!this.trenches.some(t => t.team === team && dist(t.x, t.y, f.x, f.y) < 50)) this.task(u, 'dig', f.x + dir * rand(15, 30), f.y + rand(-15, 15));
    }
  }
}
