'use strict';
// ---------- weather and night: what the sky does to sight, ground and aircraft; flares ----------
// sight: how far men can see an unlit target; fog: render fog distance factor; cost: off-road movement multipliers [foot, wheel, track]
const WEATHER = {
  clear: { name: 'Clear', sight: 1, fog: 1, cost: [1, 1, 1], heli: true, plane: true },
  rain: { name: 'Rain', sight: 0.75, fog: 0.7, cost: [1.12, 1.65, 1.3], heli: false, plane: true, note: 'Rain: fields turn to mud, helicopters are grounded.' },
  fog: { name: 'Fog', sight: 0.42, fog: 0.24, cost: [1, 1, 1], heli: false, plane: false, note: 'Fog: sight is short and no aircraft can fly.' },
  snow: { name: 'Snow', sight: 0.72, fog: 0.6, cost: [1.28, 1.5, 1.2], heli: false, plane: true, note: 'Snow: everyone moves slower off the roads, helicopters are grounded.' },
};
const NIGHT_SIGHT = 0.36, FLARE_R = 150;

class WeatherSim {
  constructor(g, weather, hour) {
    this.g = g; this.kind = WEATHER[weather] ? weather : 'clear'; this.def = WEATHER[this.kind];
    this.night = hour === 'night';
    this.sightK = Math.max(0.2, this.def.sight * (this.night ? NIGHT_SIGHT : 1));
    this.flares = []; this.lit = [];
    const c = this.def.cost; g.map.wxCost = c; if (c.some(v => v !== 1)) g.map.rebuildCosts();
    this.flareCd = [new Map(), new Map()];
  }
  airOk(kind) { // lift and gunship are helicopters; drop and strike are fixed-wing
    const heli = kind === 'lift' || kind === 'gunship';
    return heli ? this.def.heli : this.def.plane;
  }
  airWhy() { return this.kind === 'fog' ? 'Grounded by fog.' : this.kind === 'snow' ? 'Helicopters grounded by snow.' : 'Helicopters grounded by rain.'; }
  // how much of a target's normal sighting distance applies: full under a flare or near a fire, less in the dark and the weather
  sightAt(x, y) {
    if (this.sightK >= 1) return 1;
    if (this.night) for (const L of this.lit) if (Math.abs(L.x - x) < L.r && Math.abs(L.y - y) < L.r && dist(L.x, L.y, x, y) < L.r) return Math.max(this.def.sight, L.k);
    return this.sightK;
  }
  flare(team, x, y) {
    this.flares.push({ team, x, y, z: 160, t: 0, life: 32 });
    this.g.sound('flare', x, y);
    if (this.flares.length > 10) this.flares.shift();
  }
  update(dt) {
    const g = this.g;
    for (const f of this.flares) { f.t += dt; f.z = Math.max(18, 160 - f.t * 4.4); f.x += dt * 0.8; }
    this.flares = this.flares.filter(f => f.t < f.life);
    if (!this.night) return;
    // the lit areas, refreshed with the flares, burning wrecks and burning houses
    this.lit = [];
    for (const f of this.flares) { const k = clamp(Math.min(f.t / 1.5, (f.life - f.t) / 4), 0, 1); if (k > 0.2) this.lit.push({ x: f.x, y: f.y, r: FLARE_R * (0.7 + 0.3 * f.z / 160), k: 0.85 * k + 0.15 }); }
    for (const w of g.wrecks) if (w.t < 80 && w.x !== undefined) this.lit.push({ x: w.x, y: w.y, r: 45, k: 0.7 });
    // squad leaders carry flare pistols: a squad in contact in the dark puts one up over the enemy
    for (const sq of g.squads) {
      if (!sq.alive || sq.state === 'broken' || sq.def.cost === 0 || !sq.soldiers[0] || !sq.soldiers[0].alive) continue;
      if (g.time - sq.fireT > 4 && !sq.targets.some(t => t.d < 300)) continue;
      const cd = this.flareCd[sq.team]; if ((cd.get(sq.id) || 0) > g.time) continue;
      const th = sq.th || (sq.targets[0] && sq.targets[0].u); if (!th) continue;
      if (this.flares.some(f => f.team === sq.team && f.t < 24 && dist(f.x, f.y, th.x, th.y) < FLARE_R * 0.8)) continue;
      cd.set(sq.id, g.time + rand(40, 70));
      this.flare(sq.team, th.x + rand(-20, 20), th.y + rand(-20, 20));
      if (RNG() < 0.5 && sq.team === g.playerTeam) g.log(`${sq.name} puts up a flare.`, sq.team);
    }
  }
}
