'use strict';
// ---------- directional cover ----------
// A man is protected by what he stands in (a house, a wood, a wall line) and by what stands between him
// and the shooter within a few metres: a stone wall, the corner of a building, rubble, a hedge bank, a
// burnt-out wreck, or a fold of ground. The same wall that saves him from the front is useless from the flank.
// coverVs() returns the hit-chance multiplier against fire from (sx, sy): lower is safer.
const EDGE_COVER = { [T.WALL]: 0.3, [T.BUILDING]: 0.28, [T.RUBBLE]: 0.42, [T.HEDGE]: 0.62, [T.FOREST]: 0.72, [T.ORCHARD]: 0.9 };
const COVER_NAME = { [T.WALL]: 'stone wall', [T.BUILDING]: 'building', [T.RUBBLE]: 'rubble', [T.HEDGE]: 'hedgerow bank', [T.FOREST]: 'tree line', [T.ORCHARD]: 'orchard' };
let COVER_SRC = null; // what gave the cover in the last coverVs() call (for the HUD and the dossier)

function coverVs(x, y, sx, sy) {
  const map = G.map, i0 = map.idx(x, y), t0 = map.t[i0], D = dist(x, y, sx, sy);
  let own = TP[t0].cover, src = own < 0.9 ? t0 : null;
  if (t0 === T.BUILDING) { if (map.bid[map.idx(sx, sy)] === map.bid[i0]) { own = 1; src = null; } else own = 0.3; }
  if (map.dug && map.dug[i0] && own > 0.36) { own = 0.36; src = 'trench'; }
  COVER_SRC = null;
  if (D < 4) { COVER_SRC = src === 'trench' ? 'trench' : src !== null ? COVER_NAME[src] || TP[src].n.toLowerCase() : null; return own; }
  const ux = (sx - x) / D, uy = (sy - y) / D, h0 = map.h[i0], bS = map.bid[map.idx(sx, sy)];
  // the line a bullet travels, from shoulder height of the shooter to the man's chest
  const slope = (map.h[map.idx(sx, sy)] + 1.5 - (h0 + 0.9)) / D;
  let edge = 1, esrc = null;
  for (let k = 0; k < 4; k++) {
    const d = 1.6 + k * 2.1; if (d > D - 3) break;
    const i = map.idx(x + ux * d, y + uy * d); if (i === i0) continue;
    const tt = map.t[i]; let v = EDGE_COVER[tt];
    if (v !== undefined) {
      if (tt === T.BUILDING && map.bid[i] === bS) v = undefined;
      else { v = 1 - (1 - v) * (1 - k * 0.18); if (v < edge) { edge = v; esrc = COVER_NAME[tt]; } }
    }
    // a bank, a ditch lip, the crest of a rise: ground that pokes above the bullet's path
    const rise = map.h[i] - h0 - slope * d;
    if (rise > 0.45) { const g = rise > 1 ? 0.32 : 0.5; if (g < edge) { edge = g; esrc = 'fold in the ground'; } }
  }
  // wrecks are steel: a hulk between you and them stops rifle rounds dead
  if (G.wrecks.length) {
    const a = Math.atan2(uy, ux);
    for (const w of G.wrecks) {
      const dw = dist(x, y, w.x, w.y); if (dw > 7 || dw < 0.5 || dw > D) continue;
      if (Math.abs(angDiff(a, Math.atan2(w.y - y, w.x - x))) < 0.75) { const v = 0.3 + dw * 0.02; if (v < edge) { edge = v; esrc = 'wreck'; } }
    }
  }
  let m = Math.min(own, edge);
  if (own < 0.95 && edge < 0.95) m *= 0.9;
  COVER_SRC = edge <= own ? esrc : src === 'trench' ? 'trench' : (src !== null ? COVER_NAME[src] || TP[src].n.toLowerCase() : null);
  return m;
}
// smaller target: a man flat on the ground or kneeling is harder to hit
function poseCover(s) { return s.duck ? 0.45 : s.pose === 'prone' ? 0.68 : s.pose === 'crouch' ? 0.85 : 1; }
function coverWord(m) { return m < 0.48 ? 'heavy' : m < 0.78 ? 'light' : 'none'; }
