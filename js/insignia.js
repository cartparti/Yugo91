'use strict';
// ---------- battalion identities: every squad and vehicle belongs to its own battalion with its own patch ----------
// A battalion has a number, a type, a nickname, and a sleeve patch: a shape, a divided field in two tinctures and a
// charge that goes with the nickname (the Wolves carry a wolf's head). Federal units carry formal numbered designations
// and arched or diamond patches; Territorial Defence units are raised by village and carry heater shields and roundels.
// Identities are unique within a battle and come from their own random stream, so they never change the simulation.

const CHARGES = {
  wolf: ['Vukovi', 'Wolves'], falcon: ['Sokolovi', 'Falcons'], bolt: ['Gromovi', 'Thunderbolts'], sword: ['Mačevi', 'Swords'],
  xswords: ['Sablje', 'Sabres'], oak: ['Hrastovi', 'Oaks'], tower: ['Tvrđava', 'Fortress'], peaks: ['Gorštaci', 'Highlanders'],
  paw: ['Medvjedi', 'Bears'], axe: ['Sjekire', 'Axes'], spear: ['Koplja', 'Spears'], lynx: ['Risovi', 'Lynxes'],
  stag: ['Jeleni', 'Stags'], wheat: ['Žetelci', 'Reapers'], wings: ['Krila', 'Wings'], leaf: ['Lipe', 'Lindens'],
  star: ['Zvijezda', 'Star'], tank: ['Čelik', 'Steel'], cog: ['Gvozdeni', 'Ironmen'], hawk: ['Jastrebovi', 'Hawks'],
};
const TINCT = { gold: '#d6ae45', silver: '#e6e1d2', red: '#a8322a', blue: '#2b4c86', green: '#3d6833', black: '#1d1d1a', olive: '#5a5e37', maroon: '#6e2228' };
const METALS = ['gold', 'silver'];
const PALETTE = { FNA: ['red', 'olive', 'blue', 'black', 'maroon'], KTO: ['green', 'blue', 'red', 'black', 'maroon'] };
const DIVS = ['plain', 'pale', 'fess', 'bend', 'chevron', 'chief', 'quarter', 'bordure', 'saltire', 'cross'];
const KTO_TOWNS = ['Vrbovac', 'Zabrđe', 'Hrastovac', 'Klenje', 'Bukovica', 'Brezje', 'Jasenovo', 'Kostrava', 'Mlinište', 'Studenac', 'Gaj', 'Dubrava'];
const FNA_TYPES = { inf: ['Motorised', 'Infantry', 'Mountain', 'Guards Motorised', 'Partisan'], mg: ['Infantry', 'Motorised'], at: ['Anti-Tank', 'Motorised'], sn: ['Reconnaissance', 'Mountain'], mor: ['Mixed Artillery', 'Motorised'], para: ['Airborne', 'Parachute'], manpad: ['Light Air Defence'], eng: ['Engineer', 'Pontoon Engineer'], sup: ['Logistics'] };
const FNA_VEH = { tank: 'Armoured', ifv: 'Mechanised', rec: 'Reconnaissance', aa: 'Light Air Defence', td: 'Anti-Tank' };
const KTO_TYPES = { inf: ['TO Battalion', 'Volunteer Battalion', 'Home Guard', 'Defence Battalion'], mg: ['TO Battalion', 'Home Guard'], at: ['Anti-Tank Detachment', 'Volunteer Battalion'], sn: ['Scout Detachment'], mor: ['TO Battalion'], para: ['Volunteer Parachute Detachment'], manpad: ['Air Defence Detachment'], eng: ['Engineer Platoon'], sup: ['Logistics Platoon'] };
const KTO_VEH = { tank: 'Armoured Company', ifv: 'Armoured Company', rec: 'Mobile Company', aa: 'Mobile Company', td: 'Anti-Tank Company' };
const KTO_VNAMES = ['GROM', 'ZORA', 'MRKI', 'SIVI', 'LJUTI', 'VIHOR', 'MUNJA', 'JUNAK', 'BRKO', 'GARAVI', 'ŠKORPION', 'DIDO'];
const ROMAN = ['', '', ' II', ' III', ' IV', ' V', ' VI'];
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

function makeBattalion(u) {
  const g = G; g.bnUsed = g.bnUsed || { label: new Set(), patch: new Set(), num: new Set(), charge: [new Map(), new Map()] };
  const r = mulberry32(((g.seed || 1) * 7919 + u.id * 104729) >>> 0), pk = a => a[Math.floor(r() * a.length)];
  const fac = u.faction === 'KTO' ? 'KTO' : 'FNA', veh = u.kind === 'veh', icon = u.def.icon;
  const usedC = g.bnUsed.charge[u.team & 1];
  // charges that suit the unit: armour leans to steel and thunder, the federals to stars and swords
  let pool = Object.keys(CHARGES).filter(c => c !== 'tank' && c !== 'cog');
  if (veh) pool = ['tank', 'cog', 'bolt', 'star', 'wolf', 'paw', 'xswords', 'hawk', 'tower', 'spear'];
  pool.sort((a, b) => (usedC.get(a) || 0) - (usedC.get(b) || 0) || r() - 0.5);
  let spec = null;
  for (let tries = 0; tries < 60 && !spec; tries++) {
    const charge = tries < 20 ? pool[Math.floor(r() * Math.min(pool.length, 4))] : pk(pool);
    const shape = veh ? (fac === 'FNA' ? 'diamond' : 'round') : (fac === 'FNA' ? pk(['arch', 'arch', 'heater']) : pk(['heater', 'heater', 'round', 'swiss']));
    const div = pk(DIVS), c1 = pk(PALETTE[fac]), m1 = pk(METALS);
    const c2 = div === 'plain' ? c1 : r() < 0.6 ? m1 : pk(PALETTE[fac].filter(x => x !== c1));
    const metalField = div !== 'plain' && r() < 0.25;
    const f1 = metalField ? m1 : c1, f2 = metalField ? c1 : c2;
    const chg = METALS.includes(f1) && METALS.includes(f2) ? c1 : METALS.includes(f1) ? pk(PALETTE[fac]) : m1;
    const key = [charge, shape, div, f1, f2, chg].join('|');
    if (g.bnUsed.patch.has(key)) continue;
    spec = { charge, shape, div, f1, f2, chg, chief: fac === 'FNA' && !veh && (div === 'chief' || r() < 0.3) };
    g.bnUsed.patch.add(key); usedC.set(charge, (usedC.get(charge) || 0) + 1);
  }
  if (!spec) spec = { charge: pk(pool), shape: 'heater', div: 'plain', f1: 'green', f2: 'green', chg: 'gold' };
  const nick = CHARGES[spec.charge][0] + (ROMAN[usedC.get(spec.charge)] || '');
  let num = 0; for (let k = 0; k < 40; k++) { num = fac === 'FNA' ? 1 + Math.floor(r() * (veh ? 340 : 290)) : 1 + Math.floor(r() * 120); if (!g.bnUsed.num.has(fac + num)) break; }
  g.bnUsed.num.add(fac + num);
  let name, short, tac = null;
  if (fac === 'FNA') {
    const type = veh ? FNA_VEH[icon] || 'Armoured' : pk(FNA_TYPES[icon] || FNA_TYPES.inf);
    name = `${ord(num)} ${type} Battalion "${nick}"`; short = `${num}. ${nick}`;
    if (veh) tac = String(100 + Math.floor(r() * 899));
  } else {
    const towns = (g.map ? g.map.flags.filter(f => !f.hill).map(f => f.name.replace(/ (Bridge|Farm)$/, '')) : []).concat(KTO_TOWNS);
    let town = pk(towns);
    for (let k = 0; k < 20 && g.bnUsed.label.has(town + nick); k++) town = pk(towns);
    const type = veh ? KTO_VEH[icon] || 'Armoured Company' : pk(KTO_TYPES[icon] || KTO_TYPES.inf);
    name = `${town} ${type} "${nick}"`; short = nick;
    if (veh) { const left = KTO_VNAMES.filter(n => !g.bnUsed.label.has('v:' + n)); tac = r() < 0.4 || !left.length ? String(10 + Math.floor(r() * 89)) : pk(left); g.bnUsed.label.add('v:' + tac); }
  }
  g.bnUsed.label.add(name); g.bnUsed.label.add((fac === 'FNA' ? '' : name.split(' ')[0]) + nick);
  return { ...spec, fac, name, short, nick, en: CHARGES[spec.charge][1], tac, num, img: null, url: null };
}

// ---- drawing ----
function bnShapePath(c, shape) {
  c.beginPath();
  if (shape === 'round') c.arc(0, 0, 0.96, 0, TAU);
  else if (shape === 'diamond') { c.moveTo(0, -1); c.lineTo(0.98, 0); c.lineTo(0, 1); c.lineTo(-0.98, 0); c.closePath(); }
  else if (shape === 'arch') { c.moveTo(-0.82, -0.55); c.quadraticCurveTo(-0.82, -1, 0, -1); c.quadraticCurveTo(0.82, -1, 0.82, -0.55); c.lineTo(0.82, 0.35); c.quadraticCurveTo(0.82, 0.8, 0, 1); c.quadraticCurveTo(-0.82, 0.8, -0.82, 0.35); c.closePath(); }
  else if (shape === 'swiss') { c.moveTo(-0.85, -0.95); c.lineTo(0.85, -0.95); c.lineTo(0.85, 0.2); c.quadraticCurveTo(0.85, 0.75, 0, 1); c.quadraticCurveTo(-0.85, 0.75, -0.85, 0.2); c.closePath(); }
  else { c.moveTo(-0.85, -0.92); c.lineTo(0.85, -0.92); c.lineTo(0.85, -0.1); c.bezierCurveTo(0.85, 0.45, 0.4, 0.78, 0, 1); c.bezierCurveTo(-0.4, 0.78, -0.85, 0.45, -0.85, -0.1); c.closePath(); }
}
function bnField(c, s) {
  const A = TINCT[s.f1], B = TINCT[s.f2];
  c.fillStyle = A; c.fillRect(-1, -1, 2, 2); c.fillStyle = B; c.beginPath();
  switch (s.div) {
    case 'pale': c.rect(0, -1, 1, 2); break;
    case 'fess': c.rect(-1, 0, 2, 1); break;
    case 'bend': c.moveTo(-1, -1); c.lineTo(1, 1); c.lineTo(1, -1); c.closePath(); break;
    case 'chevron': c.moveTo(-1, 0.75); c.lineTo(0, -0.15); c.lineTo(1, 0.75); c.lineTo(1, 1.15); c.lineTo(0, 0.25); c.lineTo(-1, 1.15); c.closePath(); break;
    case 'chief': c.rect(-1, -1, 2, 0.62); break;
    case 'quarter': c.rect(0, -1, 1, 1); c.rect(-1, 0, 1, 1); break;
    case 'saltire': for (const k of [1, -1]) { c.save(); c.rotate(k * Math.PI / 4); c.rect(-0.17, -1.6, 0.34, 3.2); c.restore(); } break;
    case 'cross': c.rect(-0.17, -1, 0.34, 2); c.rect(-1, -0.17, 2, 0.34); break;
    case 'bordure': break;
  }
  c.fill();
  if (s.div === 'bordure') { c.save(); c.lineWidth = 0.32; c.strokeStyle = B; bnShapePath(c, s.shape); c.stroke(); c.restore(); }
}
const poly = (c, pts) => { pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); };
const mirror = pts => pts.concat(pts.slice().reverse().map(([x, y]) => [-x, y]));
function bnCharge(c, kind) {
  c.beginPath();
  switch (kind) {
    case 'star': for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.38 : 0.92; i ? c.lineTo(Math.cos(a) * r, Math.sin(a) * r) : c.moveTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); break;
    case 'wolf': poly(c, [[-0.2, -0.92], [0.02, -0.48], [0.3, -0.9], [0.4, -0.38], [0.74, -0.04], [0.66, 0.38], [0.2, 0.55], [0.12, 0.92], [-0.32, 0.62], [-0.9, 0.46], [-0.92, 0.24], [-0.5, 0.04], [-0.44, -0.36]]); break;
    case 'falcon': poly(c, mirror([[0, -0.86], [0.13, -0.62], [0.13, -0.36], [0.92, -0.62], [0.76, -0.22], [0.96, -0.16], [0.6, 0.1], [0.2, 0.1], [0.32, 0.76], [0, 0.56]]).slice(0, -1)); break;
    case 'hawk': poly(c, mirror([[0, -0.9], [0.16, -0.55], [0.95, -0.1], [0.55, 0.0], [0.85, 0.3], [0.25, 0.15], [0.22, 0.7], [0, 0.92]]).slice(0, -1)); break;
    case 'bolt': poly(c, [[0.28, -0.95], [-0.48, 0.12], [-0.06, 0.12], [-0.32, 0.95], [0.52, -0.16], [0.1, -0.16], [0.4, -0.95]]); break;
    case 'sword': c.rect(-0.09, -0.95, 0.18, 1.35); c.rect(-0.46, 0.4, 0.92, 0.14); c.rect(-0.07, 0.54, 0.14, 0.3); c.moveTo(0.13, 0.9); c.arc(0, 0.9, 0.13, 0, TAU); break;
    case 'xswords': for (const a of [0.7, -0.7]) { c.save(); c.rotate(a); c.rect(-0.07, -0.98, 0.14, 1.3); c.rect(-0.34, 0.32, 0.68, 0.12); c.rect(-0.06, 0.44, 0.12, 0.3); c.restore(); } break;
    case 'oak': for (const [x, y, r] of [[0, -0.62, 0.3], [-0.3, -0.3, 0.27], [0.3, -0.3, 0.27], [-0.34, 0.08, 0.27], [0.34, 0.08, 0.27], [0, 0.0, 0.4], [0, 0.42, 0.26]]) { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); } c.rect(-0.05, 0.4, 0.1, 0.55); break;
    case 'tower': poly(c, [[-0.55, 0.9], [-0.55, -0.42], [-0.72, -0.42], [-0.72, -0.86], [-0.46, -0.86], [-0.46, -0.64], [-0.15, -0.64], [-0.15, -0.86], [0.15, -0.86], [0.15, -0.64], [0.46, -0.64], [0.46, -0.86], [0.72, -0.86], [0.72, -0.42], [0.55, -0.42], [0.55, 0.9]]); break;
    case 'peaks': poly(c, [[-0.95, 0.72], [-0.36, -0.46], [-0.1, -0.04], [0.3, -0.82], [0.95, 0.72]]); break;
    case 'paw': c.ellipse(0, 0.32, 0.46, 0.38, 0, 0, TAU); for (const [x, y] of [[-0.58, -0.2], [-0.22, -0.56], [0.22, -0.56], [0.58, -0.2]]) { c.moveTo(x + 0.18, y); c.arc(x, y, 0.18, 0, TAU); } break;
    case 'axe': c.rect(-0.07, -0.92, 0.14, 1.84); poly(c, [[0.07, -0.78], [0.72, -0.98], [0.88, -0.42], [0.72, 0.12], [0.07, -0.16]]); break;
    case 'spear': poly(c, [[0, -0.96], [0.27, -0.4], [0.08, -0.24], [0.08, 0.96], [-0.08, 0.96], [-0.08, -0.24], [-0.27, -0.4]]); break;
    case 'lynx': poly(c, [[-0.7, -0.92], [-0.34, -0.46], [0.34, -0.46], [0.7, -0.92], [0.76, -0.1], [0.6, 0.46], [0, 0.82], [-0.6, 0.46], [-0.76, -0.1]]); break;
    case 'tank': poly(c, [[-0.92, 0.12], [0.92, 0.12], [0.76, 0.5], [-0.76, 0.5]]); poly(c, [[-0.44, -0.24], [0.28, -0.24], [0.4, 0.12], [-0.54, 0.12]]); c.rect(0.28, -0.17, 0.68, 0.1); break;
    case 'cog': for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = i % 2 ? 0.66 : 0.92; const a2 = a + TAU / 16; if (!i) c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a2) * r, Math.sin(a2) * r); } c.closePath(); break;
    case 'wings': poly(c, [[0.05, -0.05], [0.95, -0.72], [0.86, -0.38], [0.97, -0.32], [0.78, -0.02], [0.88, 0.04], [0.56, 0.36], [0.05, 0.26]]); poly(c, [[-0.05, -0.05], [-0.95, -0.72], [-0.86, -0.38], [-0.97, -0.32], [-0.78, -0.02], [-0.88, 0.04], [-0.56, 0.36], [-0.05, 0.26]]); break;
    case 'leaf': c.moveTo(0, 0.62); c.bezierCurveTo(-1.05, -0.1, -0.5, -0.95, 0, -0.45); c.bezierCurveTo(0.5, -0.95, 1.05, -0.1, 0, 0.62); c.rect(-0.04, 0.55, 0.08, 0.4); break;
    case 'wheat': c.rect(-0.04, -0.6, 0.08, 1.55); for (let k = 0; k < 5; k++) { const y = -0.72 + k * 0.26; c.moveTo(0, y); c.ellipse(-0.17, y + 0.06, 0.15, 0.09, -0.6, 0, TAU); c.moveTo(0.32, y + 0.06); c.ellipse(0.17, y + 0.06, 0.15, 0.09, 0.6, 0, TAU); } c.moveTo(0.1, -0.86); c.ellipse(0, -0.86, 0.09, 0.15, 0, 0, TAU); break;
    case 'stag': break;
  }
}
function drawStag(c, col, line) {
  c.lineCap = 'round'; c.lineJoin = 'round';
  const path = () => { c.beginPath(); for (const s of [1, -1]) { c.moveTo(0.12 * s, -0.1); c.quadraticCurveTo(0.55 * s, -0.3, 0.6 * s, -0.95); c.moveTo(0.32 * s, -0.22); c.lineTo(0.78 * s, -0.42); c.moveTo(0.48 * s, -0.5); c.lineTo(0.86 * s, -0.78); c.moveTo(0.52 * s, -0.66); c.lineTo(0.32 * s, -0.92); } };
  path(); c.strokeStyle = line; c.lineWidth = 0.26; c.stroke(); path(); c.strokeStyle = col; c.lineWidth = 0.14; c.stroke();
  c.beginPath(); c.moveTo(-0.24, -0.12); c.lineTo(0.24, -0.12); c.lineTo(0.12, 0.6); c.lineTo(0, 0.78); c.lineTo(-0.12, 0.6); c.closePath(); c.fillStyle = col; c.lineWidth = 0.08; c.strokeStyle = line; c.fill(); c.stroke();
}
function drawEmblem(s, px = 64) {
  const cv = document.createElement('canvas'); cv.width = cv.height = px;
  const c = cv.getContext('2d'), h = px / 2;
  c.translate(h, h); c.scale(h * 0.94, h * 0.94);
  // drop shadow and edge
  c.save(); c.translate(0.04, 0.06); bnShapePath(c, s.shape); c.fillStyle = 'rgba(0,0,0,.55)'; c.fill(); c.restore();
  c.save(); bnShapePath(c, s.shape); c.clip(); bnField(c, s);
  if (s.chief) { // the federal red star in the chief
    c.save(); c.translate(0, -0.66); c.scale(0.24, 0.24); bnCharge(c, 'star'); c.fillStyle = s.f1 === 'red' || s.f2 === 'red' ? TINCT.gold : TINCT.red; c.fill(); c.lineWidth = 0.18; c.strokeStyle = 'rgba(0,0,0,.6)'; c.stroke(); c.restore();
  }
  const k = s.chief ? 0.5 : s.shape === 'diamond' ? 0.5 : 0.6, oy = s.chief ? 0.15 : s.shape === 'heater' || s.shape === 'swiss' ? 0.02 : 0;
  c.save(); c.translate(0, oy); c.scale(k, k);
  const col = TINCT[s.chg], line = s.chg === 'black' || s.chg === 'maroon' || s.chg === 'blue' ? 'rgba(240,230,200,.75)' : 'rgba(10,10,8,.8)';
  if (s.charge === 'stag') drawStag(c, col, line);
  else { bnCharge(c, s.charge); c.fillStyle = col; c.lineJoin = 'round'; c.lineWidth = 0.12; c.strokeStyle = line; c.stroke(); c.fill('nonzero');
    if (s.charge === 'tower') { c.beginPath(); c.moveTo(-0.2, 0.9); c.lineTo(-0.2, 0.45); c.arc(0, 0.45, 0.2, Math.PI, 0); c.lineTo(0.2, 0.9); c.closePath(); c.fillStyle = TINCT.black; c.fill(); }
    if (s.charge === 'lynx') { c.fillStyle = line; for (const x of [-0.3, 0.3]) { c.beginPath(); c.ellipse(x, 0.02, 0.13, 0.06, x > 0 ? -0.3 : 0.3, 0, TAU); c.fill(); } }
    if (s.charge === 'wolf') { c.fillStyle = line; c.beginPath(); c.arc(0.14, -0.12, 0.07, 0, TAU); c.fill(); }
    if (s.charge === 'cog') { c.beginPath(); c.arc(0, 0, 0.28, 0, TAU); c.fillStyle = TINCT[s.f1]; c.fill(); c.stroke(); } }
  c.restore(); c.restore();
  bnShapePath(c, s.shape); c.lineWidth = 0.08; c.strokeStyle = 'rgba(12,12,10,.95)'; c.stroke();
  c.save(); c.scale(0.9, 0.9); bnShapePath(c, s.shape); c.restore(); c.lineWidth = 0.035; c.strokeStyle = 'rgba(255,240,200,.35)'; c.stroke();
  return cv;
}
function bnImg(u) { const b = u.bn; if (!b) return null; if (!b.img) b.img = drawEmblem(b, 64); return b.img; }
function bnUrl(u) { const b = u.bn; if (!b) return ''; if (!b.url) b.url = bnImg(u).toDataURL(); return b.url; }

// ---------- unit type pictograms: what the unit IS, at a glance (rifle, machine gun, launcher, tank...) ----------
// drawn in a box of x -1..1, y -0.6..0.6, muzzles and guns pointing right
function drawTypeGlyph(c, icon, cx, cy, s, col, bg) {
  c.save(); c.translate(cx, cy); c.scale(s, s); c.fillStyle = col; c.beginPath();
  const R = (x, y, w, h) => c.rect(x, y, w, h), P = pts => poly(c, pts);
  const wheels = (xs, y, r) => { c.fill(); c.beginPath(); c.fillStyle = bg; for (const x of xs) { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); } c.fill(); c.beginPath(); c.fillStyle = col; for (const x of xs) { c.moveTo(x + r * 0.45, y); c.arc(x, y, r * 0.45, 0, TAU); } };
  switch (icon) {
    case 'inf': // assault rifle
      P([[-1, -0.04], [-0.62, -0.18], [-0.62, 0.08], [-1, 0.3]]); R(-0.62, -0.2, 0.76, 0.22); P([[-0.42, 0.02], [-0.3, 0.02], [-0.37, 0.38], [-0.5, 0.38]]);
      P([[-0.05, 0.02], [0.12, 0.02], [0.22, 0.44], [0.05, 0.5]]); R(0.14, -0.19, 0.34, 0.16); R(0.14, -0.27, 0.42, 0.06); R(0.48, -0.14, 0.52, 0.07); R(0.82, -0.27, 0.05, 0.13); break;
    case 'mg': // machine gun on its bipod
      P([[-1, -0.1], [-0.55, -0.17], [-0.55, 0.1], [-1, 0.24]]); R(-0.55, -0.2, 0.72, 0.24); R(-0.12, -0.33, 0.28, 0.06); R(-0.22, 0.04, 0.3, 0.28);
      R(0.17, -0.14, 0.83, 0.08); P([[0.5, -0.08], [0.56, -0.08], [0.4, 0.52], [0.33, 0.52]]); P([[0.56, -0.08], [0.62, -0.08], [0.78, 0.52], [0.71, 0.52]]); break;
    case 'at': // RPG-style launcher with its warhead
      P([[-1, -0.2], [-0.92, -0.12], [-0.92, 0.14], [-1, 0.22]]); R(-0.92, -0.09, 1.34, 0.18); P([[0.42, -0.17], [0.62, -0.25], [1, 0], [0.62, 0.25], [0.42, 0.17]]);
      R(-0.38, 0.09, 0.09, 0.3); R(-0.12, 0.09, 0.09, 0.24); R(-0.3, -0.2, 0.22, 0.11); break;
    case 'sn': // scoped marksman rifle
      P([[-1, 0], [-0.6, -0.12], [-0.6, 0.08], [-1, 0.3]]); R(-0.6, -0.12, 0.62, 0.15); R(0, -0.08, 1, 0.055); R(-0.5, -0.36, 0.52, 0.13);
      R(-0.42, -0.24, 0.06, 0.13); R(-0.12, -0.24, 0.06, 0.13); P([[-0.66, -0.43], [-0.5, -0.38], [-0.5, -0.21], [-0.66, -0.16]]); R(-0.32, 0.03, 0.07, 0.22); break;
    case 'mor': // mortar tube, bipod and baseplate
      c.save(); c.translate(-0.42, 0.4); c.rotate(-0.85); R(0, -0.1, 1.3, 0.2); c.restore();
      P([[-0.78, 0.44], [-0.05, 0.44], [-0.15, 0.58], [-0.68, 0.58]]); P([[0.18, -0.12], [0.24, -0.12], [0.52, 0.56], [0.44, 0.56]]); P([[0.18, -0.12], [0.24, -0.12], [0.1, 0.56], [0.02, 0.56]]); break;
    case 'tank': // tank: low hull, domed turret, long gun
      P([[-0.96, 0.02], [0.86, 0.02], [0.96, 0.2], [0.76, 0.52], [-0.8, 0.52], [-0.98, 0.2]]); P([[-0.52, -0.3], [0.12, -0.3], [0.34, 0.02], [-0.62, 0.02]]); R(0.26, -0.2, 0.74, 0.08);
      wheels([-0.62, -0.31, 0, 0.31, 0.6], 0.34, 0.12); break;
    case 'td': // tank destroyer: open-topped turret, very long gun with a muzzle brake
      P([[-0.96, 0.02], [0.86, 0.02], [0.96, 0.2], [0.76, 0.52], [-0.8, 0.52], [-0.98, 0.2]]); P([[-0.56, -0.26], [0.18, -0.26], [0.3, 0.02], [-0.62, 0.02]]); R(0.22, -0.18, 0.7, 0.07); R(0.88, -0.22, 0.12, 0.15);
      wheels([-0.62, -0.31, 0, 0.31, 0.6], 0.34, 0.12); c.fill(); c.beginPath(); c.fillStyle = bg; R(-0.46, -0.18, 0.5, 0.12); break;
    case 'ifv': // infantry fighting vehicle: long hull, small turret, short cannon
      P([[-0.96, -0.06], [0.56, -0.06], [0.96, 0.2], [0.8, 0.52], [-0.9, 0.52]]); R(-0.26, -0.32, 0.42, 0.27); R(0.14, -0.24, 0.56, 0.06);
      wheels([-0.66, -0.33, 0, 0.33, 0.62], 0.34, 0.11); break;
    case 'rec': // wheeled scout car
      P([[-0.96, -0.06], [0.52, -0.06], [0.96, 0.18], [0.78, 0.32], [-0.9, 0.32]]); R(-0.22, -0.3, 0.34, 0.25); R(0.1, -0.24, 0.42, 0.055);
      wheels([-0.55, 0.45], 0.36, 0.2); break;
    case 'aa': // truck with a triple 20mm gun in the bed
      P([[0.42, -0.26], [0.74, -0.26], [0.96, 0.04], [0.96, 0.32], [0.42, 0.32]]); R(-0.96, 0.02, 1.34, 0.3); R(-0.56, -0.16, 0.36, 0.2);
      for (const k of [0, 0.09, 0.18]) { c.save(); c.translate(-0.3, -0.12 + k); c.rotate(-0.55); R(0, -0.025, 0.72, 0.05); c.restore(); }
      wheels([-0.66, -0.3, 0.66], 0.4, 0.17); break;
    case 'para': // parachute canopy over a man
      c.moveTo(-0.72, -0.08); c.quadraticCurveTo(0, -0.8, 0.72, -0.08); c.lineTo(0.5, -0.03); c.lineTo(0.24, -0.08); c.lineTo(0, -0.03); c.lineTo(-0.24, -0.08); c.lineTo(-0.5, -0.03); c.closePath();
      for (const x of [-0.6, -0.2, 0.2, 0.6]) { c.save(); c.translate(x, -0.06); c.rotate(Math.atan2(-x * 0.9, 0.5)); R(-0.018, 0, 0.036, 0.36 + Math.abs(x) * 0.12); c.restore(); }
      c.moveTo(0.1, 0.3); c.arc(0, 0.3, 0.1, 0, TAU); R(-0.08, 0.38, 0.16, 0.2); break;
    case 'heli': // helicopter, side on
      c.ellipse(0.12, 0.08, 0.42, 0.2, 0, 0, TAU); R(-0.95, 0.02, 0.8, 0.09); P([[-0.95, 0.06], [-0.84, -0.24], [-0.76, -0.24], [-0.8, 0.06]]);
      R(-0.88, -0.38, 1.82, 0.05); R(0.06, -0.36, 0.08, 0.2); R(-0.05, 0.3, 0.5, 0.04); R(0.02, 0.24, 0.04, 0.08); R(0.36, 0.24, 0.04, 0.08); break;
    case 'jet': // light attack jet, side on
      P([[-0.92, 0.04], [0.55, -0.02], [0.98, 0.07], [0.55, 0.16], [-0.92, 0.17]]); P([[-0.88, 0.05], [-0.76, -0.36], [-0.6, -0.36], [-0.56, 0.05]]);
      P([[-0.22, 0.12], [0.22, 0.12], [-0.05, 0.42], [-0.32, 0.42]]); c.ellipse(0.42, -0.02, 0.18, 0.08, 0, 0, TAU); break;
    case 'plane': // An-2 biplane
      R(-0.9, -0.05, 1.55, 0.24); P([[-0.9, -0.03], [-0.82, -0.32], [-0.72, -0.32], [-0.72, -0.03]]); R(-0.5, -0.3, 1.0, 0.07); R(-0.42, 0.24, 0.84, 0.06);
      R(-0.32, -0.25, 0.04, 0.5); R(0.28, -0.25, 0.04, 0.5); R(0.64, -0.1, 0.12, 0.36); R(0.78, -0.3, 0.05, 0.76); break;
    case 'manpad': // man with a missile tube on his shoulder
      c.moveTo(0.02, -0.22); c.arc(-0.08, -0.22, 0.1, 0, TAU); P([[-0.24, -0.08], [0.08, -0.08], [0.12, 0.52], [-0.28, 0.52]]);
      c.save(); c.translate(-0.62, 0.12); c.rotate(-0.42); R(0, -0.055, 1.5, 0.11); R(1.3, -0.08, 0.2, 0.16); c.restore(); break;
    case 'sup': // covered supply truck
      P([[0.42, -0.26], [0.74, -0.26], [0.96, 0.04], [0.96, 0.32], [0.42, 0.32]]); P([[-0.96, -0.36], [0.36, -0.36], [0.36, 0.32], [-0.96, 0.32]]);
      wheels([-0.66, -0.3, 0.66], 0.4, 0.17); c.fill(); c.beginPath(); c.fillStyle = bg; R(-0.62, -0.12, 0.5, 0.08); R(-0.41, -0.29, 0.08, 0.42); break;
    case 'eng': // crossed pick and shovel
      c.save(); c.rotate(0.62); R(-0.05, -0.6, 0.1, 1.05); P([[-0.17, 0.42], [0.17, 0.42], [0.14, 0.62], [0, 0.7], [-0.14, 0.62]]); c.restore();
      c.save(); c.rotate(-0.62); R(-0.05, -0.5, 0.1, 1.1); P([[-0.44, -0.56], [0, -0.46], [0.44, -0.56], [0.44, -0.47], [0, -0.38], [-0.44, -0.47]]); c.restore(); break;
    default: R(-0.5, -0.3, 1, 0.6);
  }
  c.fill(); c.restore();
}
// the same pictograms for the HTML lists (reinforcements, force builder, barracks, selection cards)
(function injectTypeIcons() {
  if (typeof document === 'undefined') return;
  let css = '';
  for (const ic of ['inf', 'mg', 'at', 'sn', 'mor', 'tank', 'td', 'ifv', 'rec', 'aa', 'para', 'heli', 'jet', 'plane', 'manpad', 'sup', 'eng']) {
    const cv = document.createElement('canvas'); cv.width = 88; cv.height = 56; const c = cv.getContext('2d');
    drawTypeGlyph(c, ic, 44, 28, 40, '#78b4f5', '#1b2733');
    css += `.ico.ico-${ic}{background:url(${cv.toDataURL()}) center/88% no-repeat,rgba(40,70,110,.35)}.ico.ico-${ic}::after,.ico.ico-${ic}::before{display:none}`;
  }
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
})();
