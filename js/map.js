'use strict';
// ---------- terrain, generation, line of sight, pathfinding ----------
const CS = 5; // metres per cell
const T = { GRASS: 0, FIELD: 1, WHEAT: 2, ROAD: 3, FOREST: 4, ORCHARD: 5, WATER: 6, BRIDGE: 7, BUILDING: 8, RUBBLE: 9, WALL: 10, HEDGE: 11, PLOUGH: 12, TRACK: 13 };
// cover: hit-chance multiplier for occupant; conceal: spotting-range multiplier; dens: LOS density per cell
const TP = [
  { n: 'Meadow', cover: 1.0, conceal: 1.0, dens: 0, cost: [1, 1.3, 1] },
  { n: 'Crops', cover: 0.95, conceal: 0.85, dens: 0.02, cost: [1.1, 1.5, 1.1] },
  { n: 'Wheat', cover: 0.85, conceal: 0.55, dens: 0.05, cost: [1.2, 1.5, 1.1] },
  { n: 'Road', cover: 1.05, conceal: 1.1, dens: 0, cost: [0.9, 0.6, 0.75] },
  { n: 'Forest', cover: 0.6, conceal: 0.45, dens: 0.13, cost: [1.6, Infinity, 3.2] },
  { n: 'Orchard', cover: 0.8, conceal: 0.7, dens: 0.07, cost: [1.1, 2.2, 1.4] },
  { n: 'River', cover: 1, conceal: 1, dens: 0, cost: [Infinity, Infinity, Infinity] },
  { n: 'Bridge', cover: 1.05, conceal: 1.1, dens: 0, cost: [0.9, 0.6, 0.75] },
  { n: 'Building', cover: 0.35, conceal: 0.45, dens: 0, cost: [1.6, Infinity, Infinity] },
  { n: 'Rubble', cover: 0.5, conceal: 0.65, dens: 0.05, cost: [1.5, 3, 1.8] },
  { n: 'Stone wall', cover: 0.45, conceal: 0.75, dens: 0.03, cost: [1.4, 2, 1.2] },
  { n: 'Hedgerow', cover: 0.75, conceal: 0.6, dens: 0.35, cost: [1.6, 3, 1.5] },
  { n: 'Ploughed', cover: 0.95, conceal: 0.95, dens: 0, cost: [1.2, 1.8, 1.2] },
  { n: 'Dirt track', cover: 1.0, conceal: 1.05, dens: 0, cost: [0.95, 0.8, 0.85] },
];
const MOVE_IDX = { foot: 0, wheel: 1, track: 2 };
const BUILDING_H = 8, TREE_H = 13;

class GameMap {
  constructor(seed, W = 1400, H = 900) {
    this.seed = seed; this.W = W; this.H = H;
    this.gw = W / CS; this.gh = H / CS;
    const n = this.gw * this.gh;
    this.t = new Uint8Array(n); this.h = new Float32Array(n); this.bid = new Int16Array(n).fill(-1);
    this.fieldDir = new Uint8Array(n);
    this.buildings = []; this.roads = []; this.flags = []; this.villages = [];
    this.costs = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    this.generate();
    this.rebuildCosts();
    // pathfinding buffers
    this.g = new Float32Array(n); this.f = new Float32Array(n); this.came = new Int32Array(n);
    this.stamp = new Uint32Array(n); this.closed = new Uint32Array(n); this.gen = 1;
  }
  idx(x, y) { const cx = clamp(Math.floor(x / CS), 0, this.gw - 1), cy = clamp(Math.floor(y / CS), 0, this.gh - 1); return cy * this.gw + cx; }
  typeAt(x, y) { return this.t[this.idx(x, y)]; }
  heightAt(x, y) { return this.h[this.idx(x, y)]; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H; }
  riverX(y) { return this.W * 0.5 + 85 * Math.sin(y / 165 + this.seed % 7) + 60 * (this.noise(y / 260, 3.3) - 0.5); }

  generate() {
    const { gw, gh, W, H } = this;
    RNG = mulberry32(this.seed);
    this.noise = makeNoise(this.seed);
    const n2 = makeNoise(this.seed + 11), n3 = makeNoise(this.seed + 23);
    // heights
    for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
      const x = cx * CS + 2.5, y = cy * CS + 2.5, i = cy * gw + cx;
      let h = this.noise.fbm(x / 380, y / 380, 4) * 34 + n3.fbm(x / 90, y / 90, 2) * 2;
      const dx = Math.abs(x - this.riverX(y));
      h = lerp(h * 0.25, h, smooth(10, 170, dx));
      this.h[i] = h;
      this.t[i] = dx < 9 ? T.WATER : T.GRASS;
    }
    // field patchwork (voronoi)
    const seeds = [];
    for (let i = 0; i < 230; i++) {
      const r = RNG();
      seeds.push({ x: rand(0, W), y: rand(0, H), t: r < 0.32 ? T.GRASS : r < 0.55 ? T.FIELD : r < 0.73 ? T.WHEAT : r < 0.88 ? T.PLOUGH : T.ORCHARD, d: RNG() < 0.5 ? 0 : 1, hedge: RNG() });
    }
    const owner = new Int16Array(gw * gh);
    for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
      const x = cx * CS, y = cy * CS; let best = 1e12, bi = 0;
      for (let s = 0; s < seeds.length; s++) { const dx = (seeds[s].x - x) * 1.25, dy = seeds[s].y - y, d = dx * dx + dy * dy; if (d < best) { best = d; bi = s; } }
      owner[cy * gw + cx] = bi;
    }
    for (let cy = 1; cy < gh - 1; cy++) for (let cx = 1; cx < gw - 1; cx++) {
      const i = cy * gw + cx; if (this.t[i] === T.WATER) continue;
      const s = seeds[owner[i]]; this.t[i] = s.t; this.fieldDir[i] = s.d;
      const o2 = owner[i + 1] !== owner[i] ? owner[i + 1] : owner[i + gw] !== owner[i] ? owner[i + gw] : -1;
      if (o2 >= 0 && (s.hedge + seeds[o2].hedge) % 1 < 0.42) this.t[i] = T.HEDGE;
    }
    // forests
    for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
      const i = cy * gw + cx; if (this.t[i] === T.WATER) continue;
      const x = cx * CS, y = cy * CS;
      const f = n2.fbm(x / 260, y / 260, 4) + this.h[i] / 140;
      if (f > 0.66) this.t[i] = T.FOREST;
      // riverside willows
      const dx = Math.abs(x - this.riverX(y));
      if (dx > 9 && dx < 20 && n3(x / 40, y / 40) > 0.55) this.t[i] = T.FOREST;
    }
    // roads
    const rx = y => this.riverX(y);
    const yA = H * 0.56, yB = H * 0.2;
    const mainRoad = []; for (let x = -10; x <= W + 10; x += 20) mainRoad.push([x, yA + 45 * Math.sin(x / 230 + 1) + 20 * Math.sin(x / 90)]);
    const north = []; for (let x = -10; x <= W + 10; x += 20) north.push([x, yB + 50 * Math.sin(x / 300 + 2)]);
    const vx = rx(yA);
    const ns = []; for (let y = -10; y <= H + 10; y += 20) ns.push([vx + 60 + 70 * Math.sin(y / 210), y]);
    const track1 = []; for (let t = 0; t <= 1.0001; t += 0.05) track1.push([lerp(W * 0.18, W * 0.3, t) + 30 * Math.sin(t * 6), lerp(yB + 20, H - 10, t)]);
    const track2 = []; for (let t = 0; t <= 1.0001; t += 0.05) track2.push([lerp(W * 0.82, W * 0.72, t) + 30 * Math.sin(t * 5), lerp(10, yA + 30, t)]);
    const track3 = []; for (let t = 0; t <= 1.0001; t += 0.05) track3.push([lerp(W * 0.76, W * 0.97, t), lerp(yA + 20, H * 0.86, t) + 25 * Math.sin(t * 7)]);
    this.roads = [{ pts: mainRoad, w: 7, kind: 'asphalt' }, { pts: north, w: 5, kind: 'asphalt' }, { pts: ns, w: 5, kind: 'asphalt' }, { pts: track1, w: 4, kind: 'dirt' }, { pts: track2, w: 4, kind: 'dirt' }, { pts: track3, w: 4, kind: 'dirt' }];
    for (const r of this.roads) this.rasterRoad(r);
    // villages
    const main = { x: vx + 15, y: yA, r: 150, name: 'Dobrovac', main: true };
    const nb = { x: rx(yB), y: yB, r: 85, name: 'Kosmač Bridge' };
    const sw = { x: track1[13][0], y: track1[13][1], r: 80, name: 'Ravni Do' };
    const ne = { x: W * 0.8, y: yA + 45 * Math.sin(W * 0.8 / 230 + 1) + 20 * Math.sin(W * 0.8 / 90), r: 75, name: 'Gornja Selo' };
    const se = { x: track3[11][0], y: track3[11][1], r: 70, name: 'Podgrad Farm' };
    const nw = { x: W * 0.17, y: north[Math.round(W * 0.17 / 20)][1], r: 65, name: 'Lipa' };
    this.villages = [main, nb, sw, ne, se, nw];
    for (const v of this.villages) this.buildVillage(v);
    // church
    this.placeBuilding(main.x - 40, main.y - 32, 4, 6, 'church');
    // farm barns
    this.placeBuilding(se.x + 20, se.y - 30, 6, 3, 'barn');
    this.placeBuilding(se.x - 30, se.y + 20, 3, 7, 'barn');
    this.placeBuilding(sw.x + 25, sw.y + 25, 7, 3, 'barn');
    // scattered houses
    for (let i = 0; i < 26; i++) { const r = pick(this.roads); const p = pick(r.pts); this.tryHouseNear(p[0], p[1], RNG() < 0.5 ? 1 : -1, 0, 1); }
    // hilltop flag in the centre band, away from villages
    let best = -1e9, bx = W / 2, by = H * 0.8;
    for (let cy = 20; cy < gh - 20; cy += 2) for (let cx = Math.floor(gw * 0.4); cx < gw * 0.6; cx += 2) {
      const i = cy * gw + cx, x = cx * CS, y = cy * CS;
      if (this.t[i] === T.WATER || this.t[i] === T.BUILDING || this.t[i] === T.BRIDGE) continue;
      const far = Math.min(...this.villages.map(v => dist(v.x, v.y, x, y)));
      const s2 = this.h[i] - (far < 170 ? 100 : 0);
      if (s2 > best) { best = s2; bx = x; by = y; }
    }
    this.flags = [main, nb, sw, ne, se, nw].map(v => ({ name: v.name, x: v.x, y: v.y }));
    this.flags.push({ name: 'Hill 214', x: bx, y: by, hill: true });
    this.flags.sort((a, b) => a.x - b.x);
    this.flags.forEach((f, i) => { f.letter = 'ABCDEFG'[i]; f.owner = -1; f.prog = 0; });
    RNG = Math.random;
  }
  rasterRoad(r) {
    const { gw } = this;
    for (let k = 0; k < r.pts.length - 1; k++) {
      const [x0, y0] = r.pts[k], [x1, y1] = r.pts[k + 1];
      const L = dist(x0, y0, x1, y1);
      for (let s = 0; s <= L; s += 2) {
        const x = lerp(x0, x1, s / L), y = lerp(y0, y1, s / L);
        for (let oy = -r.w; oy <= r.w; oy += 2.5) for (let ox = -r.w; ox <= r.w; ox += 2.5) {
          if (ox * ox + oy * oy > r.w * r.w * 0.8) continue;
          const px = x + ox, py = y + oy; if (!this.inside(px, py)) continue;
          const i = this.idx(px, py), t = this.t[i];
          if (t === T.WATER || t === T.BRIDGE) this.t[i] = T.BRIDGE;
          else if (t !== T.BUILDING) this.t[i] = r.kind === 'dirt' && t !== T.ROAD ? T.TRACK : T.ROAD;
        }
      }
    }
  }
  placeBuilding(x, y, w, h, kind = 'house') {
    const cx0 = Math.floor(x / CS), cy0 = Math.floor(y / CS);
    if (cx0 < 2 || cy0 < 2 || cx0 + w >= this.gw - 2 || cy0 + h >= this.gh - 2) return false;
    for (let cy = cy0 - 1; cy < cy0 + h + 1; cy++) for (let cx = cx0 - 1; cx < cx0 + w + 1; cx++) {
      const t = this.t[cy * this.gw + cx];
      if (t === T.WATER || t === T.BRIDGE || t === T.ROAD || t === T.BUILDING || t === T.TRACK) return false;
    }
    const id = this.buildings.length;
    const roofs = ['#b4532f', '#a64a2c', '#c0643a', '#9c4a33', '#b85d3c'];
    const b = { id, cx: cx0, cy: cy0, w, h, kind, hp: kind === 'church' ? 900 : kind === 'barn' ? 450 : 350 + w * h * 20, roof: kind === 'church' ? '#7d7f80' : kind === 'barn' ? '#7b6d58' : pick(roofs), dead: false };
    b.maxhp = b.hp;
    this.buildings.push(b);
    for (let cy = cy0; cy < cy0 + h; cy++) for (let cx = cx0; cx < cx0 + w; cx++) { const i = cy * this.gw + cx; this.t[i] = T.BUILDING; this.bid[i] = id; }
    // yard walls
    if (kind === 'house' && RNG() < 0.65) {
      for (let cy = cy0 - 2; cy < cy0 + h + 2; cy++) for (let cx = cx0 - 2; cx < cx0 + w + 2; cx++) {
        const edge = cy === cy0 - 2 || cy === cy0 + h + 1 || cx === cx0 - 2 || cx === cx0 + w + 1;
        if (!edge || RNG() < 0.25) continue;
        const i = cy * this.gw + cx, t = this.t[i];
        if (t === T.GRASS || t === T.FIELD || t === T.WHEAT || t === T.PLOUGH || t === T.ORCHARD || t === T.HEDGE || t === T.FOREST) this.t[i] = T.WALL;
      }
    }
    return true;
  }
  tryHouseNear(x, y, side, ang = null, tries = 3) {
    for (let k = 0; k < tries; k++) {
      const off = rand(13, 20) * side;
      const nx = ang === null ? 0 : -Math.sin(ang), ny = ang === null ? 1 : Math.cos(ang);
      const hx = x + nx * off + rand(-3, 3), hy = y + ny * off + rand(-3, 3);
      const w = randi(2, 3), h = randi(2, 3);
      if (this.placeBuilding(hx - w * CS / 2, hy - h * CS / 2, w, h)) return true;
    }
    return false;
  }
  buildVillage(v) {
    // clear forest, add orchards/gardens
    for (let cy = 0; cy < this.gh; cy++) for (let cx = 0; cx < this.gw; cx++) {
      const x = cx * CS, y = cy * CS, d = dist(x, y, v.x, v.y); if (d > v.r * 1.15) continue;
      const i = cy * this.gw + cx; const t = this.t[i];
      if (t === T.FOREST || t === T.HEDGE) this.t[i] = d < v.r * 0.8 ? (RNG() < 0.15 ? T.ORCHARD : T.GRASS) : T.ORCHARD;
      if ((t === T.WHEAT || t === T.PLOUGH) && d < v.r * 0.7) this.t[i] = T.GRASS;
    }
    for (const r of this.roads) {
      for (let k = 0; k < r.pts.length - 1; k++) {
        const [x0, y0] = r.pts[k], [x1, y1] = r.pts[k + 1];
        const ang = Math.atan2(y1 - y0, x1 - x0), L = dist(x0, y0, x1, y1);
        for (let s = 0; s < L; s += rand(13, 19)) {
          const x = lerp(x0, x1, s / L), y = lerp(y0, y1, s / L);
          if (dist(x, y, v.x, v.y) > v.r) continue;
          if (RNG() < 0.85) this.tryHouseNear(x, y, 1, ang);
          if (RNG() < 0.85) this.tryHouseNear(x, y, -1, ang);
        }
      }
    }
    for (let i = 0; i < (v.main ? 12 : 4); i++) { const a = rand(0, TAU), d = rand(25, v.r * 0.8); const w = randi(2, 3), h = randi(2, 3); this.placeBuilding(v.x + Math.cos(a) * d, v.y + Math.sin(a) * d, w, h); }
  }
  rebuildCosts() {
    const n = this.t.length;
    for (let m = 0; m < 3; m++) for (let i = 0; i < n; i++) {
      let c = TP[this.t[i]].cost[m];
      if (c < Infinity) {
        const cx = i % this.gw, cy = (i / this.gw) | 0;
        if (cx > 0 && cx < this.gw - 1 && cy > 0 && cy < this.gh - 1) {
          const s = Math.abs(this.h[i + 1] - this.h[i - 1]) + Math.abs(this.h[i + this.gw] - this.h[i - this.gw]);
          c *= 1 + s * (m === 0 ? 0.04 : 0.08);
        }
      }
      const wx = this.wxCost; if (wx && wx[m] !== 1 && c < Infinity) { const t = this.t[i]; if (t !== T.ROAD && t !== T.BRIDGE && t !== T.BUILDING) c *= t === T.TRACK ? Math.sqrt(wx[m]) : wx[m]; }
      this.costs[m][i] = c;
    }
    // vehicles: ground next to a house, a wall of trees or the river costs more, so routes keep a hull's width clear
    const gw = this.gw, gh = this.gh;
    for (let m = 1; m < 3; m++) {
      const c = this.costs[m], near = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (c[i] === Infinity) { const cx = i % gw, cy = (i / gw) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < gw && y < gh) near[y * gw + x] = 1; } }
      for (let i = 0; i < n; i++) if (near[i] && c[i] < Infinity) { const t = this.t[i]; c[i] *= t === T.ROAD || t === T.BRIDGE || t === T.TRACK ? 1.25 : 1.7; }
    }
  }
  // ---- line of sight ----
  // a bullet's path: only the ground and buildings stop it (crops and leaves do not). Returns the fraction of the way it gets.
  fireLine(x0, y0, z0, x1, y1, z1) {
    const d = dist(x0, y0, x1, y1); if (d < 3) return 1;
    const steps = Math.ceil(d / (CS * 0.5)), i0 = this.idx(x0, y0), i1 = this.idx(x1, y1), b0 = this.bid[i0], b1 = this.bid[i1], h0 = this.h[i0] + z0, h1 = this.h[i1] + z1;
    for (let s = 1; s < steps; s++) {
      const t = s / steps, i = this.idx(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t), lh = h0 + (h1 - h0) * t, gh = this.h[i];
      if (gh > lh) return t;
      if (this.t[i] === T.BUILDING) { const b = this.bid[i]; if (b !== b0 && b !== b1 && gh + BUILDING_H > lh) return t; }
    }
    return 1;
  }
  los(x0, y0, z0, x1, y1, z1) {
    const d = dist(x0, y0, x1, y1); if (d < 3) return true;
    const steps = Math.ceil(d / (CS * 0.5));
    const i0 = this.idx(x0, y0), i1 = this.idx(x1, y1);
    const b0 = this.bid[i0], b1 = this.bid[i1];
    const h0 = this.h[i0] + z0, h1 = this.h[i1] + z1;
    let dens = 0;
    for (let s = 1; s < steps; s++) {
      const t = s / steps, i = this.idx(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      const lh = h0 + (h1 - h0) * t, gh = this.h[i];
      if (gh > lh) return false;
      const tt = this.t[i];
      if (tt === T.BUILDING) { const b = this.bid[i]; if (b !== b0 && b !== b1 && gh + BUILDING_H > lh) return false; }
      else if (TP[tt].dens && gh + TREE_H > lh && t * d > 4) { dens += TP[tt].dens * 0.5; if (dens >= 1) return false; }
    }
    return true;
  }
  castRay(x0, y0, z0, ang, range) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const i0 = this.idx(x0, y0), b0 = this.bid[i0], h0 = this.h[i0] + z0;
    let dens = 0, maxSlope = -1e9, step = CS * 0.8;
    for (let d = step; d < range; d += step) {
      const x = x0 + ca * d, y = y0 + sa * d;
      if (x < 0 || y < 0 || x >= this.W || y >= this.H) return d;
      const i = this.idx(x, y), gh = this.h[i], tt = this.t[i];
      const tgt = (gh + 1.6 - h0) / d;
      if (tgt < maxSlope - 1.2 / d) return d;
      let top = gh;
      if (tt === T.BUILDING && this.bid[i] !== b0) { top = gh + BUILDING_H; if ((top - h0) / d > maxSlope) return d + step * 0.6; }
      else if (TP[tt].dens && d > 4) { dens += TP[tt].dens * 0.8; if (dens >= 1) return d; }
      maxSlope = Math.max(maxSlope, (top - h0) / d);
    }
    return range;
  }
  // ---- pathfinding ----
  // the walls of a building (inset from its cells) and its front door, facing the nearest road or track
  wallsOf(b) {
    const k = b.kind === 'house' ? 1.0 : 0.6;
    return { x0: b.cx * CS + k, y0: b.cy * CS + k, x1: (b.cx + b.w) * CS - k, y1: (b.cy + b.h) * CS - k };
  }
  doorOf(b) {
    if (b.door) return b.door;
    const W = this.wallsOf(b), sides = [['n', 0, -1], ['s', 0, 1], ['w', -1, 0], ['e', 1, 0]];
    let best = null, bs = -1e9;
    for (const [side, nx, ny] of sides) {
      let sc = 0; const cells = nx ? b.h : b.w;
      for (let k = 0; k < cells; k++) for (let off = 1; off <= 3; off++) {
        const cx = nx ? (nx < 0 ? b.cx - off : b.cx + b.w - 1 + off) : b.cx + k, cy = ny ? (ny < 0 ? b.cy - off : b.cy + b.h - 1 + off) : b.cy + k;
        if (cx < 0 || cy < 0 || cx >= this.gw || cy >= this.gh) { sc -= 2; continue; }
        const t = this.t[cy * this.gw + cx]; sc += (t === T.ROAD || t === T.TRACK ? 3 : t === T.BUILDING || t === T.WATER ? -3 : 0.2) / off;
      }
      sc += (nx ? 0 : 0.5) + (side === 's' ? 0.2 : 0); // long walls and the south face win ties
      if (sc > bs) { bs = sc; best = [side, nx, ny]; }
    }
    const [side, nx, ny] = best, mx = (W.x0 + W.x1) / 2, my = (W.y0 + W.y1) / 2;
    b.door = { side, nx, ny, x: nx ? (nx < 0 ? W.x0 : W.x1) : mx, y: ny ? (ny < 0 ? W.y0 : W.y1) : my };
    return b.door;
  }
  // firing posts inside, along the walls; those facing (tx, ty) first
  postsOf(b, tx, ty) {
    const W = this.wallsOf(b), d = this.doorOf(b), out = [], ins = 0.7;
    const add = (x, y, nx, ny) => { if (Math.hypot(x - d.x, y - d.y) < 1.2) return; out.push({ x, y, nx, ny }); };
    for (let x = W.x0 + 1.2; x <= W.x1 - 1.2; x += 2.3) { add(x, W.y0 + ins, 0, -1); add(x, W.y1 - ins, 0, 1); }
    for (let y = W.y0 + 1.2; y <= W.y1 - 1.2; y += 2.3) { add(W.x0 + ins, y, -1, 0); add(W.x1 - ins, y, 1, 0); }
    const cx = (W.x0 + W.x1) / 2, cy = (W.y0 + W.y1) / 2, a = Math.atan2(ty - cy, tx - cx), ax = Math.cos(a), ay = Math.sin(a);
    for (const p of out) p.sc = -(p.nx * ax + p.ny * ay) + Math.hypot(p.x - tx, p.y - ty) * 0.001;
    return out.sort((p, q) => p.sc - q.sc);
  }
  passable(x, y, mi) { if (typeof mi === 'string') mi = MOVE_IDX[mi]; return this.inside(x, y) && this.costs[mi][this.idx(x, y)] < Infinity; }
  nearestPassable(i, mi) {
    const c = this.costs[mi]; if (c[i] < Infinity) return i;
    const cx = i % this.gw, cy = (i / this.gw) | 0;
    for (let r = 1; r < 30; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
      const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= this.gw || y >= this.gh) continue;
      const j = y * this.gw + x; if (c[j] < Infinity) return j;
    }
    return i;
  }
  findPath(sx, sy, tx, ty, move) {
    const mi = MOVE_IDX[move], c = this.costs[mi], gw = this.gw, gh = this.gh;
    let s = this.nearestPassable(this.idx(sx, sy), mi), goal = this.nearestPassable(this.idx(tx, ty), mi);
    const gen = ++this.gen; const g = this.g, f = this.f, came = this.came, st = this.stamp, cl = this.closed;
    const gx = goal % gw, gy = (goal / gw) | 0; const minC = mi === 0 ? 0.9 : 0.6;
    const hfn = j => { const dx = Math.abs(j % gw - gx), dy = Math.abs(((j / gw) | 0) - gy); return (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * minC; };
    const heap = new Heap(f);
    st[s] = gen; g[s] = 0; f[s] = hfn(s); came[s] = -1; heap.push(s);
    const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1], DC = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];
    let found = false, iter = 0, bestI = s, bestH = 1e9;
    while (heap.size && iter++ < 70000) {
      const cur = heap.pop(); if (cl[cur] === gen) continue; cl[cur] = gen;
      if (cur === goal) { found = true; break; }
      const hh = f[cur] - g[cur]; if (hh < bestH) { bestH = hh; bestI = cur; }
      const cx = cur % gw, cy = (cur / gw) | 0;
      for (let k = 0; k < 8; k++) {
        const nx = cx + DX[k], ny = cy + DY[k]; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const j = ny * gw + nx; const cj = c[j]; if (cj === Infinity) continue;
        if (k >= 4 && (c[cy * gw + nx] === Infinity || c[ny * gw + cx] === Infinity)) continue;
        const ng = g[cur] + DC[k] * (cj + c[cur]) * 0.5;
        if (st[j] !== gen || ng < g[j]) { st[j] = gen; cl[j] = 0; g[j] = ng; f[j] = ng + hfn(j); came[j] = cur; heap.push(j); }
      }
    }
    let end = found ? goal : bestI; const cells = [];
    while (end !== -1 && cells.length < 5000) { cells.push(end); end = came[end]; }
    cells.reverse();
    let pts = cells.map(j => [(j % gw) * CS + CS / 2, ((j / gw) | 0) * CS + CS / 2]);
    if (found && pts.length) { pts[pts.length - 1] = this.passable(tx, ty, mi) ? [tx, ty] : pts[pts.length - 1]; }
    return this.smoothPath(pts, mi);
  }
  lineOk(a, b, mi) {
    const d = dist(a[0], a[1], b[0], b[1]), n = Math.ceil(d / 2), c = this.costs[mi];
    const base = Math.max(c[this.idx(a[0], a[1])], c[this.idx(b[0], b[1])]);
    for (let s = 1; s < n; s++) { const v = c[this.idx(lerp(a[0], b[0], s / n), lerp(a[1], b[1], s / n))]; if (v === Infinity || v > base * 1.35 + 0.15) return false; }
    return true;
  }
  smoothPath(pts, mi) {
    if (pts.length < 3) return pts.slice(1).length ? pts.slice(1) : pts;
    const out = []; let a = 0;
    while (a < pts.length - 1) {
      let b = Math.min(pts.length - 1, a + 40);
      while (b > a + 1 && !this.lineOk(pts[a], pts[b], mi)) b--;
      out.push(pts[b]); a = b;
    }
    return out;
  }
  // ---- destruction ----
  damageBuilding(id, dmg, game) {
    const b = this.buildings[id]; if (!b || b.dead) return;
    b.hp -= dmg;
    if (b.hp <= 0) {
      b.dead = true;
      for (let cy = b.cy; cy < b.cy + b.h; cy++) for (let cx = b.cx; cx < b.cx + b.w; cx++) { const i = cy * this.gw + cx; this.t[i] = T.RUBBLE; this.bid[i] = -1; }
      this.rebuildCosts();
      if (game) game.onBuildingCollapse(b);
    }
  }
}

// ---------- terrain painter ----------
const PX = 3; // canvas px per metre
function paintTerrain(map, ctx, region) {
  const { gw, gh } = map;
  const n = makeNoise(map.seed + 99);
  const cx0 = region ? region.cx0 : 0, cy0 = region ? region.cy0 : 0, cx1 = region ? region.cx1 : gw, cy1 = region ? region.cy1 : gh;
  const base = {
    [T.GRASS]: [104, 124, 66], [T.FIELD]: [120, 140, 62], [T.WHEAT]: [184, 168, 92], [T.ROAD]: [104, 124, 66], [T.FOREST]: [70, 92, 50],
    [T.ORCHARD]: [110, 128, 70], [T.WATER]: [62, 92, 98], [T.BRIDGE]: [62, 92, 98], [T.BUILDING]: [118, 118, 96], [T.RUBBLE]: [122, 114, 100],
    [T.WALL]: [104, 124, 66], [T.HEDGE]: [100, 120, 64], [T.PLOUGH]: [116, 96, 66], [T.TRACK]: [104, 124, 66],
  };
  const r = mulberry32(map.seed + cx0 * 7 + cy0 * 13);
  const bc = document.createElement('canvas'); bc.width = cx1 - cx0; bc.height = cy1 - cy0;
  const bctx = bc.getContext('2d'); const img = bctx.createImageData(bc.width, bc.height);
  for (let cy = cy0; cy < cy1; cy++) for (let cx = cx0; cx < cx1; cx++) {
    const i = cy * gw + cx, t = map.t[i];
    let [R, G, B] = base[t];
    const x = cx * CS, y = cy * CS;
    const v = (n(x / 60, y / 60) - 0.5) * 22 + (n(x / 12, y / 12) - 0.5) * 8;
    // hillshade
    const hx = (map.h[Math.min(i + 1, map.h.length - 1)] - map.h[Math.max(i - 1, 0)]);
    const hy = (map.h[Math.min(i + gw, map.h.length - 1)] - map.h[Math.max(i - gw, 0)]);
    const shade = clamp((-hx - hy) * 6, -26, 26) + (map.h[i] - 12) * 0.6;
    R += v + shade; G += v + shade; B += v * 0.6 + shade;
    const o = ((cy - cy0) * (cx1 - cx0) + (cx - cx0)) * 4;
    img.data[o] = R; img.data[o + 1] = G; img.data[o + 2] = B; img.data[o + 3] = 255;
  }
  bctx.putImageData(img, 0, 0);
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (region) { ctx.beginPath(); ctx.rect(cx0 * CS * PX, cy0 * CS * PX, (cx1 - cx0) * CS * PX, (cy1 - cy0) * CS * PX); ctx.clip(); }
  const pad = region ? 0 : 0;
  ctx.drawImage(bc, (cx0 * CS - CS / 2 * 0) * PX, cy0 * CS * PX, (cx1 - cx0) * CS * PX, (cy1 - cy0) * CS * PX);
  ctx.restore();
  for (let cy = cy0; cy < cy1; cy++) for (let cx = cx0; cx < cx1; cx++) {
    const i = cy * gw + cx, t = map.t[i], x = cx * CS, y = cy * CS;
    if (t === T.PLOUGH || t === T.WHEAT || t === T.FIELD) {
      ctx.strokeStyle = t === T.PLOUGH ? 'rgba(60,44,28,.35)' : t === T.WHEAT ? 'rgba(120,100,40,.3)' : 'rgba(70,100,40,.35)';
      ctx.lineWidth = 1; ctx.beginPath();
      const sp = t === T.PLOUGH ? 2 : 3;
      if (map.fieldDir[i]) for (let k = 0; k < CS; k += sp) { ctx.moveTo((x + k) * PX, y * PX); ctx.lineTo((x + k) * PX, (y + CS) * PX); }
      else for (let k = 0; k < CS; k += sp) { ctx.moveTo(x * PX, (y + k) * PX); ctx.lineTo((x + CS) * PX, (y + k) * PX); }
      ctx.stroke();
    }
  }
  // water drawn smooth
  if (!region) {
    ctx.save();
    ctx.beginPath();
    for (let y = -5; y <= map.H + 5; y += 5) ctx.lineTo((map.riverX(y) - 13) * PX, y * PX);
    for (let y = map.H + 5; y >= -5; y -= 5) ctx.lineTo((map.riverX(y) + 13) * PX, y * PX);
    ctx.fillStyle = '#5c5638'; ctx.fill();
    ctx.beginPath();
    for (let y = -5; y <= map.H + 5; y += 5) ctx.lineTo((map.riverX(y) - 9.5) * PX, y * PX);
    for (let y = map.H + 5; y >= -5; y -= 5) ctx.lineTo((map.riverX(y) + 9.5) * PX, y * PX);
    const gr = ctx.createLinearGradient(0, 0, map.W * PX, 0); gr.addColorStop(0, '#3c5b62'); gr.addColorStop(1, '#3a5860');
    ctx.fillStyle = gr; ctx.fill();
    ctx.strokeStyle = 'rgba(160,190,190,.18)'; ctx.lineWidth = 2;
    for (let k = -4; k <= 4; k += 4) { ctx.beginPath(); for (let y = 0; y <= map.H; y += 6) ctx.lineTo((map.riverX(y) + k + Math.sin(y / 14) * 1.5) * PX, y * PX); ctx.stroke(); }
    ctx.restore();
    // roads
    for (const rd of map.roads) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const line = (w, col) => { ctx.strokeStyle = col; ctx.lineWidth = w * PX; ctx.beginPath(); rd.pts.forEach(([x, y], k) => k ? ctx.lineTo(x * PX, y * PX) : ctx.moveTo(x * PX, y * PX)); ctx.stroke(); };
      if (rd.kind === 'asphalt') { line(rd.w * 1.6, 'rgba(90,82,60,.6)'); line(rd.w * 1.2, '#5e5b55'); line(rd.w * 1.05, '#66625a'); ctx.setLineDash([6 * PX, 8 * PX]); line(0.25, 'rgba(220,215,190,.5)'); ctx.setLineDash([]); }
      else { line(rd.w * 1.3, 'rgba(90,76,52,.5)'); line(rd.w, '#8a7754'); line(rd.w * 0.3, 'rgba(110,128,70,.5)'); }
    }
    // bridges
    for (const rd of map.roads) for (let k = 0; k < rd.pts.length - 1; k++) {
      const [x0, y0] = rd.pts[k], [x1, y1] = rd.pts[k + 1];
      for (let s = 0; s <= 1; s += 0.1) {
        const x = lerp(x0, x1, s), y = lerp(y0, y1, s);
        if (Math.abs(x - map.riverX(y)) < 14) {
          const a = Math.atan2(y1 - y0, x1 - x0);
          ctx.save(); ctx.translate(x * PX, y * PX); ctx.rotate(a);
          ctx.fillStyle = '#8e8a80'; ctx.fillRect(-2 * PX, -rd.w * 0.9 * PX, 4.5 * PX, rd.w * 1.8 * PX);
          ctx.fillStyle = '#5a5750'; ctx.fillRect(-2 * PX, -rd.w * 0.9 * PX, 4.5 * PX, 0.5 * PX); ctx.fillRect(-2 * PX, rd.w * 0.85 * PX, 4.5 * PX, 0.5 * PX);
          ctx.restore();
        }
      }
    }
  }
  // vegetation, walls
  for (let cy = cy0; cy < cy1; cy++) for (let cx = cx0; cx < cx1; cx++) {
    const i = cy * gw + cx, t = map.t[i], x = cx * CS, y = cy * CS;
    if (t === T.FOREST) {
      for (let k = 0; k < 2; k++) {
        const tx = x + r() * CS, ty = y + r() * CS, rr = 2.6 + r() * 2.6;
        ctx.fillStyle = 'rgba(20,28,14,.35)'; ctx.beginPath(); ctx.arc((tx + 1.2) * PX, (ty + 1.4) * PX, rr * PX, 0, TAU); ctx.fill();
        const g = 70 + r() * 30;
        ctx.fillStyle = `rgb(${g * 0.6 | 0},${g | 0},${g * 0.45 | 0})`; ctx.beginPath(); ctx.arc(tx * PX, ty * PX, rr * PX, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(160,190,100,.18)'; ctx.beginPath(); ctx.arc((tx - rr * 0.3) * PX, (ty - rr * 0.3) * PX, rr * 0.55 * PX, 0, TAU); ctx.fill();
      }
    } else if (t === T.ORCHARD) {
      const ox = Math.round(x / 7) * 7 + 3, oy = Math.round(y / 7) * 7 + 3;
      if (ox >= x && ox < x + CS && oy >= y && oy < y + CS) {
        ctx.fillStyle = 'rgba(20,28,14,.3)'; ctx.beginPath(); ctx.arc((ox + 0.8) * PX, (oy + 1) * PX, 2.3 * PX, 0, TAU); ctx.fill();
        ctx.fillStyle = '#5b7a3a'; ctx.beginPath(); ctx.arc(ox * PX, oy * PX, 2.3 * PX, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(190,210,120,.25)'; ctx.beginPath(); ctx.arc((ox - 0.6) * PX, (oy - 0.6) * PX, 1.1 * PX, 0, TAU); ctx.fill();
      }
    } else if (t === T.HEDGE) {
      for (let k = 0; k < 3; k++) {
        const tx = x + r() * CS, ty = y + r() * CS, rr = 1.4 + r() * 1.2;
        ctx.fillStyle = 'rgba(20,28,14,.3)'; ctx.beginPath(); ctx.arc((tx + 0.7) * PX, (ty + 0.8) * PX, rr * PX, 0, TAU); ctx.fill();
        ctx.fillStyle = `rgb(${52 + r() * 15 | 0},${76 + r() * 20 | 0},${36 + r() * 10 | 0})`; ctx.beginPath(); ctx.arc(tx * PX, ty * PX, rr * PX, 0, TAU); ctx.fill();
      }
    } else if (t === T.WALL) {
      ctx.fillStyle = '#8f8a7c';
      const hor = map.t[i - 1] === T.WALL || map.t[i + 1] === T.WALL;
      if (hor) ctx.fillRect(x * PX, (y + 2) * PX, CS * PX, 0.9 * PX); else ctx.fillRect((x + 2) * PX, y * PX, 0.9 * PX, CS * PX);
    } else if (t === T.RUBBLE) {
      for (let k = 0; k < 6; k++) { ctx.fillStyle = r() < 0.5 ? '#6e665a' : r() < 0.5 ? '#9a5a40' : '#8a8274'; ctx.fillRect((x + r() * CS) * PX, (y + r() * CS) * PX, (0.5 + r() * 1.4) * PX, (0.5 + r() * 1.2) * PX); }
    }
  }
  // buildings
  for (const b of map.buildings) {
    if (b.dead) continue;
    if (region && (b.cx + b.w < cx0 || b.cx > cx1 || b.cy + b.h < cy0 || b.cy > cy1)) continue;
    drawBuilding(ctx, b);
  }
}
function drawBuilding(ctx, b) {
  const x = b.cx * CS * PX, y = b.cy * CS * PX, w = b.w * CS * PX, h = b.h * CS * PX, m = 1.5 * PX;
  ctx.fillStyle = 'rgba(15,18,10,.45)'; ctx.fillRect(x + m + 3 * PX, y + m + 3 * PX, w - 2 * m, h - 2 * m);
  ctx.fillStyle = '#d8d0bc'; ctx.fillRect(x + m, y + m, w - 2 * m, h - 2 * m);
  const roof = b.roof;
  const horiz = w >= h;
  ctx.fillStyle = roof; ctx.fillRect(x + m * 0.6, y + m * 0.6, w - m * 1.2, h - m * 1.2);
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  if (horiz) ctx.fillRect(x + m * 0.6, y + h / 2, w - m * 1.2, h / 2 - m * 0.6); else ctx.fillRect(x + w / 2, y + m * 0.6, w / 2 - m * 0.6, h - m * 1.2);
  ctx.strokeStyle = 'rgba(255,230,200,.25)'; ctx.lineWidth = PX * 0.6; ctx.beginPath();
  if (horiz) { ctx.moveTo(x + m, y + h / 2); ctx.lineTo(x + w - m, y + h / 2); } else { ctx.moveTo(x + w / 2, y + m); ctx.lineTo(x + w / 2, y + h - m); }
  ctx.stroke();
  // tile lines
  ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1; ctx.beginPath();
  if (horiz) for (let k = x + 4; k < x + w - 2; k += 4) { ctx.moveTo(k, y + m); ctx.lineTo(k, y + h - m); }
  else for (let k = y + 4; k < y + h - 2; k += 4) { ctx.moveTo(x + m, k); ctx.lineTo(x + w - m, k); }
  ctx.stroke();
  if (b.kind === 'church') {
    ctx.fillStyle = 'rgba(15,18,10,.45)'; ctx.fillRect(x + w / 2 - 3.5 * PX + 5 * PX, y - 4 * PX + 5 * PX, 7 * PX, 7 * PX);
    ctx.fillStyle = '#e8e2d2'; ctx.fillRect(x + w / 2 - 3.5 * PX, y - 4 * PX, 7 * PX, 7 * PX);
    ctx.fillStyle = '#5d6062'; ctx.beginPath(); ctx.moveTo(x + w / 2, y - 0.5 * PX); ctx.lineTo(x + w / 2 - 3 * PX, y - 3.5 * PX); ctx.lineTo(x + w / 2 + 3 * PX, y - 3.5 * PX); ctx.lineTo(x + w / 2 + 3 * PX, y + 2.5 * PX); ctx.lineTo(x + w / 2 - 3 * PX, y + 2.5 * PX); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c9a54a'; ctx.fillRect(x + w / 2 - 0.4 * PX, y - 1.8 * PX, 0.8 * PX, 3 * PX); ctx.fillRect(x + w / 2 - 1.2 * PX, y - 0.9 * PX, 2.4 * PX, 0.7 * PX);
  }
  if (b.hp < b.maxhp * 0.6) { ctx.fillStyle = 'rgba(30,25,20,.55)'; ctx.beginPath(); ctx.arc(x + w * 0.35, y + h * 0.4, Math.min(w, h) * 0.22, 0, TAU); ctx.fill(); }
}
