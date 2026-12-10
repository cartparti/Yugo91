'use strict';
// ---------- uniforms, headgear, load-bearing gear and weapon models, as worn and carried in autumn 1991 ----------
// ids are what the soldier shader reads (aK attribute): camo 1-8, head 0-6, gear 0-3, pack 0-2

const CAMO = {
  m77: { id: 1, name: 'M77 olive-grey (SMB)', note: 'Standard federal combat uniform in sivo-maslinasta, the grey-olive of the whole army: cotton jacket, trousers bloused into boots.', sw: ['#5d5f43', '#4e5038', '#6a6b4d'] },
  m89: { id: 2, name: 'M89 oak-leaf', note: 'The new federal leaf pattern, issued in 1991 mainly to military police and airborne units.', sw: ['#8c8a5d', '#4a5430', '#6c4a2e', '#3b3a26'] },
  m81: { id: 3, name: 'US M81 woodland', note: 'Bought abroad or sent by the diaspora; the most common camouflage among volunteers.', sw: ['#867d58', '#4b5a33', '#5d4630', '#1f1f1a'] },
  flecktarn: { id: 4, name: 'Bundeswehr Flecktarn', note: 'West German surplus that turned up in volunteer units from the autumn.', sw: ['#6f6f4f', '#3a4628', '#5b4530', '#6d7a44'] },
  tiger: { id: 5, name: 'Tigerstripe', note: 'Commercial tigerstripe from hunting shops and black-market suppliers.', sw: ['#7d7a52', '#3d3b26', '#59472e', '#1e1d16'] },
  police: { id: 6, name: 'Blue-grey police camo', note: 'Interior ministry special police pattern: grey-blue with dark blue strokes.', sw: ['#7e8895', '#2f3b52', '#525f75', '#a7adb4'] },
  black: { id: 7, name: 'Black fatigues', note: 'Worn by some paramilitary volunteer companies.', sw: ['#222224', '#161617', '#2c2c2e'] },
  civvy: { id: 8, name: 'Civilian clothes', note: 'Jeans and a work, denim or leather jacket. Many reservists had nothing else.', sw: ['#4a3b2c', '#3c4b66', '#575249'] },
};
const HEADGEAR = {
  m59: { id: 0, name: 'M59/85 steel helmet', note: 'Yugoslav steel helmet with an 1985 liner, painted grey-olive.' },
  m1: { id: 1, name: 'US M1 steel helmet', note: 'Old American-pattern helmet from Territorial Defence depots.' },
  titovka: { id: 2, name: 'Titovka side cap', note: 'The folding grey-olive side cap with its red star.' },
  beret: { id: 3, name: 'Beret', note: 'Black or dark green berets marked volunteer and police units.' },
  bandana: { id: 4, name: 'Bandana', note: 'A black or olive scarf knotted over the hair.' },
  knit: { id: 5, name: 'Wool watch cap', note: 'Knitted cap for the cold mornings along the river.' },
  bare: { id: 6, name: 'Bareheaded', note: 'No helmet at all, which was common.' },
};
const GEAR = {
  m70: { id: 0, name: 'M70 webbing', note: 'Leather belt and Y-straps, three-magazine pouches, canteen, and the M1 gas-mask bag on the left hip.' },
  chest: { id: 1, name: 'Type 56 chest rig', note: 'Chinese-pattern chest rig with three magazine pockets and grenade pockets at the sides.' },
  belt: { id: 2, name: 'Belt and bandolier', note: 'A trouser belt with a pouch or two and a cloth bandolier across the chest.' },
  none: { id: 3, name: 'No webbing', note: 'Magazines in the pockets.' },
};
const PACKS = {
  none: { id: 0, name: 'No pack' },
  m77: { id: 1, name: 'M77 rucksack', note: 'Canvas rucksack with a rolled shelter-half on top.' },
  bag: { id: 2, name: 'Canvas haversack', note: 'A small bread bag at the hip.' },
};
// rendered model of each weapon, by weapon key
const WEAPON_MODEL = { m70: 'm70ab2', m59: 'sks', m48: 'mauser', m57: 'pistol', m72: 'rpk', m84: 'pkm', m53: 'mg42', m76: 'm76', m69: 'mortarman' };
const WEAPON_MODEL_NAME = { m70ab2: 'M70AB2 (underfolding stock)', m70b1: 'M70B1 (fixed wooden stock)', akm: 'AKM-pattern import' };
const AT_MODEL = { zolja: 'zolja', rpg7: 'rpg7', osa: 'osa' };

// how each side dresses when left to the quartermaster (weights)
const KIT_POOLS = {
  FNA: { camo: { m77: 0.9, m89: 0.1 }, head: { m59: 0.72, titovka: 0.16, bare: 0.08, knit: 0.04 }, gear: { m70: 0.86, belt: 0.14 }, pack: { m77: 0.6, bag: 0.28, none: 0.12 }, helm: ['#56583c', '#525438', '#5a5c40'], rifle: { m70ab2: 1 } },
  KTO: { camo: { m81: 0.3, m77: 0.22, civvy: 0.18, police: 0.1, flecktarn: 0.1, tiger: 0.05, black: 0.05 }, head: { bare: 0.32, m59: 0.16, knit: 0.14, m1: 0.1, bandana: 0.1, beret: 0.12, titovka: 0.06 },
    gear: { chest: 0.4, belt: 0.24, m70: 0.2, none: 0.16 }, pack: { none: 0.55, bag: 0.3, m77: 0.15 }, helm: ['#4c5035', '#3f4330', '#585a42'], rifle: { m70b1: 0.45, m70ab2: 0.3, akm: 0.25 } },
};
const KIT_SQUAD_STYLES = { // options offered in the barracks, per faction
  FNA: { camo: ['m77', 'm89'], head: ['m59', 'titovka'], gear: ['m70'] },
  KTO: { camo: ['mixed', 'm81', 'm77', 'flecktarn', 'tiger', 'police', 'black', 'civvy'], head: ['mixed', 'm59', 'm1', 'bare', 'knit', 'beret', 'bandana'], gear: ['mixed', 'chest', 'm70', 'belt', 'none'] },
};

function wpick(w, r) { let t = 0; for (const k in w) t += w[k]; let x = r() * t; for (const k in w) { x -= w[k]; if (x <= 0) return k; } return Object.keys(w)[0]; }
function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }

// a soldier's kit: what he wears, what he carries, and the colours the renderer needs
function makeKit(faction, prefs, s) {
  const P = KIT_POOLS[faction] || KIT_POOLS.FNA, r = mulberry32((s.p ? s.p.seed * 1e9 : Math.random() * 1e9) ^ 0x5bd1e995), pr = prefs || {};
  const choose = (key) => (pr[key] && pr[key] !== 'mixed') ? pr[key] : wpick(P[key], r);
  let camo = choose('camo'), head = choose('head'), gear = choose('gear'), pack = pr.pack && pr.pack !== 'mixed' ? pr.pack : wpick(P.pack, r);
  if (camo === 'police' && head === 'm1' && !pr.head) head = 'beret';
  if (camo === 'civvy' && gear === 'm70' && !pr.gear) gear = r() < 0.5 ? 'belt' : 'none';
  if (s.role === 'Mortarman' || s.role === 'Loader') pack = 'none';
  if (s.role === 'Squad leader' || s.role === 'Sniper' || s.role === 'Marksman') pack = 'none';
  const C = CAMO[camo];
  let col = C.sw[0];
  if (camo === 'civvy') col = ['#4a3b2c', '#3d4a5e', '#575249', '#2d2f2a', '#6b5a3c', '#5a4636'][r() * 6 | 0];
  let helm;
  if (head === 'm59') helm = P.helm[r() * P.helm.length | 0];
  else if (head === 'm1') helm = ['#4d5233', '#555a3a'][r() * 2 | 0];
  else if (head === 'titovka') helm = camo === 'm89' ? '#5d5f43' : C.sw[0];
  else if (head === 'beret') helm = camo === 'police' ? '#1e2638' : ['#1b1b1d', '#2f3a26', '#3a2226'][r() * 3 | 0];
  else if (head === 'bandana') helm = ['#151515', '#3f4630', '#5a2a22'][r() * 3 | 0];
  else if (head === 'knit') helm = ['#1d2230', '#1a1a1a', '#3e4230', '#4a3f33'][r() * 4 | 0];
  else { const h = s.p && s.p.look ? s.p.look.hair.map((v, i) => lerp(v, 0.62, s.p.look.grey || 0)) : [0.18, 0.13, 0.09]; helm = '#' + h.map(v => (clamp(v, 0, 1) * 255 | 0).toString(16).padStart(2, '0')).join(''); }
  let model = WEAPON_MODEL[s.wk] || 'm70ab2';
  if (s.wk === 'm70') model = pr.rifle && pr.rifle !== 'mixed' ? pr.rifle : wpick(P.rifle, r);
  const hair = s.p && s.p.look ? s.p.look.hair : [0.18, 0.13, 0.09];
  const lk = lookKey(s, r, camo);
  return { camo, head, gear, pack, col, helm, model, at: s.atKey ? AT_MODEL[s.atKey] : null,
    k: [C.id, HEADGEAR[head].id, GEAR[gear].id, PACKS[pack].id, ...lk.k], hair, hs: lk.hs, sleeves: lk.sleeves };
}
// the man himself, for the shader: skin and hair packed as 5-bit rgb, face bits, build; and his height as a scale
function pk5(c) { return 1 + Math.round(clamp(c[0], 0, 1) * 31) * 1024 + Math.round(clamp(c[1], 0, 1) * 31) * 32 + Math.round(clamp(c[2], 0, 1) * 31); }
function lookKey(s, r, camo) {
  const p = s.p, L = p && p.look; if (!L) return { k: [0, 0, 0, 0], hs: 1, sleeves: false };
  const sk = L.skin.map(v => v * (0.94 + r() * 0.12));
  const hair = L.hair.map(v => lerp(v, 0.6, L.grey || 0));
  const sleeves = camo !== 'civvy' && r() < (s.squad && s.squad.faction === 'KTO' ? 0.2 : 0.1);
  const face = (L.moustache ? 1 : 0) | (L.beard === 1 ? 2 : 0) | (L.beard === 2 ? 4 : 0) | (L.glasses ? 8 : 0) | (sleeves ? 16 : 0);
  const bmi = p.weight / (p.height / 100) ** 2, build = clamp(0.93 + (bmi - 21) * 0.03, 0.92, 1.12);
  return { k: [pk5(sk), pk5(hair), face, build], hs: clamp(p.height / 178, 0.9, 1.1), sleeves };
}
function kitLines(s) {
  const k = s.kit; if (!k) return [];
  const w = s.w ? s.w.name : '', mn = WEAPON_MODEL_NAME[k.model];
  return [['Uniform', CAMO[k.camo].name], ['Headgear', HEADGEAR[k.head].name], ['Gear', GEAR[k.gear].name + (k.pack !== 'none' ? ' · ' + PACKS[k.pack].name : '')], ['Weapon', (s.wk === 'm70' && mn ? mn : w) + (s.at ? ' · ' + s.at.name : '')]];
}
