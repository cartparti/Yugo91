'use strict';
// ---------- factions, weapons, units (1991 equipment) ----------
const FACTIONS = {
  FNA: {
    id: 'FNA', name: "Federal People's Army", short: 'FNA',
    blurb: 'The conscript army of a collapsing federation. Heavy armour, deep artillery parks and an olive-drab M77 uniform; morale is brittle and doctrine is from the Cold War.',
    uniform: ['#5a623a', '#575f38', '#5d643c'], helmet: '#474f2e', skin: '#d2a77f',
    veh: '#4f5934', vehDark: '#3b4427', vehCamo: null,
  },
  KTO: {
    id: 'KTO', name: 'Kostrava Territorial Defence', short: 'KTO',
    blurb: 'Breakaway republic militia and volunteers in mismatched woodland, tigerstripe and civilian jackets. Light on armour, heavy on RPGs, captured stocks and stubbornness.',
    uniform: ['#4b5636', '#6a6446', '#3f4733', '#5c5244', '#4a5361', '#55603e'], helmet: '#3d4230', skin: '#d2a77f',
    veh: '#5b6043', vehDark: '#42462f', vehCamo: '#6f5b3c',
  },
};

// type: rifle | mg | sniper | at | mortar | cannon | autocannon
const WEAPONS = {
  m70: { name: 'M70AB2 rifle', type: 'rifle', range: 300, rof: 1.6, burst: 3, acc: 0.30, dmg: 45, sup: 3, pen: 7, snd: 'rifle' },
  m59: { name: 'M59/66 SKS', type: 'rifle', range: 350, rof: 1.5, burst: 1, acc: 0.42, dmg: 50, sup: 3, pen: 7, snd: 'rifle' },
  m48: { name: 'M48 Mauser', type: 'rifle', range: 400, rof: 2.3, burst: 1, acc: 0.50, dmg: 65, sup: 3, pen: 8, snd: 'rifle' },
  m57: { name: 'M57 pistol', type: 'rifle', range: 60, rof: 1.2, burst: 2, acc: 0.30, dmg: 30, sup: 1, pen: 2, snd: 'rifle' },
  m72: { name: 'M72 LMG', type: 'mg', range: 400, rof: 1.5, burst: 6, acc: 0.20, dmg: 45, sup: 6, pen: 7, snd: 'mg' },
  m84: { name: 'M84 GPMG', type: 'mg', range: 500, rof: 1.3, burst: 8, acc: 0.18, dmg: 50, sup: 9, pen: 8, snd: 'mg' },
  m53: { name: "M53 'Šarac' MG", type: 'mg', range: 500, rof: 1.2, burst: 10, acc: 0.16, dmg: 50, sup: 11, pen: 8, snd: 'mg' },
  m76: { name: 'M76 sniper rifle', type: 'sniper', range: 560, rof: 4.5, burst: 1, acc: 0.75, dmg: 110, sup: 8, pen: 9, snd: 'rifle' },
  zolja: { name: 'M80 Zolja 64mm', type: 'at', range: 220, rof: 3, acc: 0.55, pen: 300, dmg: 70, he: { r: 3, dmg: 60 }, ammo: 1, speed: 190, snd: 'rocket' },
  rpg7: { name: 'RPG-7', type: 'at', range: 250, rof: 7, acc: 0.50, pen: 260, dmg: 70, he: { r: 3, dmg: 60 }, ammo: 4, speed: 120, snd: 'rocket' },
  osa: { name: 'M79 Osa 90mm', type: 'at', range: 320, rof: 8, acc: 0.60, pen: 400, dmg: 85, he: { r: 3.5, dmg: 70 }, ammo: 5, speed: 250, snd: 'rocket' },
  m69: { name: 'M69 82mm mortar', type: 'mortar', range: 750, min: 80, rof: 4.5, scatter: 26, he: { r: 11, dmg: 100, pen: 12 }, ammo: 30, snd: 'mortar' },
  // vehicle weapons
  d10t: { name: '100mm D-10T', type: 'cannon', range: 700, rof: 8, acc: 0.80, pen: 290, dmg: 85, he: { r: 9, dmg: 110, pen: 25 }, snd: 'cannon' },
  a46: { name: '125mm 2A46', type: 'cannon', range: 800, rof: 7, acc: 0.88, pen: 430, dmg: 100, he: { r: 11, dmg: 130, pen: 30 }, snd: 'cannon' },
  m3_90: { name: '90mm M3 gun', type: 'cannon', range: 700, rof: 7, acc: 0.78, pen: 220, dmg: 80, he: { r: 8, dmg: 100, pen: 20 }, snd: 'cannon' },
  zis85: { name: '85mm ZiS-S-53', type: 'cannon', range: 600, rof: 8, acc: 0.72, pen: 150, dmg: 75, he: { r: 7, dmg: 90, pen: 18 }, snd: 'cannon' },
  m86: { name: '30mm M86 cannon', type: 'autocannon', range: 650, rof: 1.3, burst: 4, acc: 0.45, pen: 55, dmg: 18, he: { r: 2.5, dmg: 40 }, sup: 14, snd: 'auto' },
  m55: { name: 'M55 20mm triple', type: 'autocannon', range: 600, rof: 1.0, burst: 9, acc: 0.30, pen: 30, dmg: 12, he: { r: 2, dmg: 35 }, sup: 16, snd: 'auto' },
  kpvt: { name: '14.5mm KPVT', type: 'mg', range: 600, rof: 1.2, burst: 5, acc: 0.30, dmg: 60, sup: 12, pen: 32, snd: 'hmg' },
  m87: { name: '12.7mm M87', type: 'mg', range: 600, rof: 1.2, burst: 6, acc: 0.26, dmg: 55, sup: 12, pen: 20, snd: 'hmg' },
  m2hb: { name: '.50 cal M2HB', type: 'mg', range: 600, rof: 1.2, burst: 6, acc: 0.26, dmg: 55, sup: 12, pen: 22, snd: 'hmg' },
  pkt: { name: '7.62mm PKT', type: 'mg', range: 500, rof: 1.2, burst: 8, acc: 0.20, dmg: 50, sup: 9, pen: 8, snd: 'mg' },
  malyutka: { name: '9M14 Malyutka ATGM', type: 'at', range: 900, min: 60, rof: 18, acc: 0.70, pen: 400, dmg: 90, he: { r: 3, dmg: 60 }, ammo: 4, speed: 115, snd: 'rocket', atgm: true },
};
// ballistics: muzzle velocity (m/s), time between rounds at the cyclic rate (or between aimed shots for a
// semi-automatic or a bolt gun), and one tracer in every `tr` rounds as the ammunition was loaded (0: none)
const BALLISTICS = {
  m70: { mv: 715, cyc: 0.1, tr: 5 }, m59: { mv: 735, cyc: 0.42, tr: 0 }, m48: { mv: 760, cyc: 1.1, tr: 0 }, m57: { mv: 420, cyc: 0.28, tr: 0 },
  m72: { mv: 745, cyc: 0.1, tr: 4 }, m84: { mv: 825, cyc: 0.092, tr: 4 }, m53: { mv: 755, cyc: 0.05, tr: 4 }, m76: { mv: 720, cyc: 1.2, tr: 0 },
  m86: { mv: 1000, cyc: 0.085, tr: 1 }, m55: { mv: 840, cyc: 0.03, tr: 2 }, kpvt: { mv: 990, cyc: 0.1, tr: 3 }, m87: { mv: 845, cyc: 0.11, tr: 4 },
  m2hb: { mv: 890, cyc: 0.11, tr: 4 }, pkt: { mv: 825, cyc: 0.092, tr: 4 },
};
for (const k in BALLISTICS) if (WEAPONS[k]) Object.assign(WEAPONS[k], BALLISTICS[k]);


// rounds a man carries into battle, by weapon type; vehicles' guns by type
const AMMO_LOAD = { rifle: 240, mg: 700, sniper: 70 }, PISTOL_LOAD = 48, VEH_AMMO = { cannon: 38, autocannon: 110, mg: 220, hmg: 160 };
// soldier: {w: primary, at: secondary AT, role}
const S = (role, w, at) => ({ role, w, at });

const UNITS = {
  // ---- Federal People's Army ----
  fna_rifle: { f: 'FNA', kind: 'squad', name: 'Rifle Squad', icon: 'inf', cost: 160, cd: 20, desc: '7 conscripts with M70AB2 rifles, an M72 LMG and two disposable M80 Zolja rockets.', men: [S('Squad leader', 'm70'), S('Rifleman', 'm70'), S('Rifleman', 'm70'), S('Rifleman', 'm70'), S('Rifleman', 'm70', 'zolja'), S('Rifleman', 'm70', 'zolja'), S('Machine gunner', 'm72')] },
  fna_mg: { f: 'FNA', kind: 'squad', name: 'M84 MG Team', icon: 'mg', cost: 110, cd: 20, desc: 'PKM-pattern M84 general purpose machine gun. Pins infantry at 500 m.', men: [S('Gunner', 'm84'), S('Assistant', 'm70'), S('Rifleman', 'm70')] },
  fna_at: { f: 'FNA', kind: 'squad', name: 'Osa AT Team', icon: 'at', cost: 170, cd: 30, desc: 'M79 Osa 90mm reusable launcher: 400 mm penetration, the best infantry AT in the theatre.', men: [S('AT gunner', 'm57', 'osa'), S('Loader', 'm70'), S('Rifleman', 'm70')] },
  fna_sniper: { f: 'FNA', kind: 'squad', name: 'Sniper Pair', icon: 'sn', cost: 130, cd: 30, desc: 'M76 7.92mm marksman rifle with a spotter. Long sight, hard to spot.', men: [S('Sniper', 'm76'), S('Spotter', 'm70')], sight: 460, stealth: 0.6 },
  fna_mortar: { f: 'FNA', kind: 'squad', name: 'M69 Mortar Section', icon: 'mor', cost: 190, cd: 40, desc: '82mm mortar. Fires on anything your forces can see between 80 and 750 m.', men: [S('Mortarman', 'm69'), S('Loader', 'm70'), S('Rifleman', 'm70')] },
  fna_brdm: { f: 'FNA', kind: 'veh', name: 'BRDM-2', icon: 'rec', cost: 230, cd: 30, desc: 'Amphibious scout car: 14.5mm KPVT, long sight, thin armour.', move: 'wheel', speed: 15, len: 5.75, wid: 2.35, hp: 100, armor: { f: 14, s: 7, r: 7, t: 7 }, sight: 420, guns: ['kpvt', 'pkt'], barrel: 1.6, turret: 0.9, model: 'car' },
  fna_m80: { f: 'FNA', kind: 'veh', name: 'BVP M-80A', icon: 'ifv', cost: 380, cd: 45, desc: 'Yugoslav infantry fighting vehicle: 30mm M86 cannon and twin Malyutka ATGM rails.', move: 'track', speed: 11, len: 6.4, wid: 2.6, hp: 120, armor: { f: 30, s: 16, r: 12, t: 10 }, sight: 320, guns: ['m86', 'malyutka'], barrel: 2.2, turret: 1.0, model: 'ifv' },
  fna_t55: { f: 'FNA', kind: 'veh', name: 'T-55A', icon: 'tank', cost: 520, cd: 60, desc: 'The workhorse of the federal tank parks. 100mm D-10T gun, 200 mm turret front.', move: 'track', speed: 9.5, len: 6.2, wid: 3.3, hp: 160, armor: { f: 200, s: 80, r: 45, t: 20 }, sight: 300, guns: ['d10t', 'pkt'], barrel: 4.2, turret: 1.4, model: 'tank' },
  fna_m84: { f: 'FNA', kind: 'veh', name: 'M-84', icon: 'tank', cost: 780, cd: 90, desc: 'Yugoslav licence-built T-72M with improved fire control. 125mm smoothbore, stabilised.', move: 'track', speed: 12, len: 6.9, wid: 3.6, hp: 180, armor: { f: 450, s: 85, r: 45, t: 25 }, sight: 340, guns: ['a46', 'pkt'], barrel: 5.0, turret: 1.5, model: 'tank', stab: true },
  fna_eng: { f: 'FNA', kind: 'squad', name: 'Engineer Squad', icon: 'eng', cost: 150, cd: 30, desc: 'Combat engineers: lay minefields, dig trenches and blow bridges. Carry four mine loads and demolition charges.', men: [S('Squad leader', 'm70'), S('Sapper', 'm70'), S('Sapper', 'm70'), S('Sapper', 'm70', 'zolja'), S('Sapper', 'm70')], eng: { mines: 4, charges: 1 } },
  fna_supply: { f: 'FNA', kind: 'veh', name: 'TAM-150 Supply Truck', icon: 'sup', cost: 110, cd: 40, desc: 'Ammunition, rockets and grenades. Park it near your squads and vehicles to rearm them. Unarmoured: guard it.', move: 'wheel', speed: 14, len: 7, wid: 2.5, hp: 60, armor: { f: 3, s: 3, r: 3, t: 2 }, sight: 220, guns: [], barrel: 0.1, turret: 0.5, model: 'cargo', supply: 1600 },
  // ---- Kostrava Territorial Defence ----
  kto_militia: { f: 'KTO', kind: 'squad', name: 'Militia Squad', icon: 'inf', cost: 120, cd: 15, desc: 'Locals with whatever the armoury held: M70s, SKS carbines, an old Mauser and an M53 Šarac.', men: [S('Squad leader', 'm70'), S('Rifleman', 'm70'), S('Rifleman', 'm59'), S('Rifleman', 'm59'), S('Rifleman', 'm48'), S('Machine gunner', 'm53')] },
  kto_assault: { f: 'KTO', kind: 'squad', name: 'Volunteer Assault Squad', icon: 'inf', cost: 170, cd: 20, desc: 'Motivated volunteers with RPG-7 and captured Zolja launchers. Good morale.', men: [S('Squad leader', 'm70'), S('Grenadier', 'm70', 'rpg7'), S('Rifleman', 'm70', 'zolja'), S('Rifleman', 'm70'), S('Rifleman', 'm70'), S('Machine gunner', 'm72')], morale: 1.2 },
  kto_mg: { f: 'KTO', kind: 'squad', name: 'M53 Šarac Team', icon: 'mg', cost: 100, cd: 20, desc: 'MG42-pattern 7.92mm machine gun with a ferocious rate of fire.', men: [S('Gunner', 'm53'), S('Assistant', 'm59'), S('Rifleman', 'm70')] },
  kto_at: { f: 'KTO', kind: 'squad', name: 'RPG-7 Team', icon: 'at', cost: 150, cd: 25, desc: 'Two RPG-7 launchers and a spare rocket bag. Deadly at ambush ranges.', men: [S('AT gunner', 'm70', 'rpg7'), S('AT gunner', 'm70', 'rpg7'), S('Ammo bearer', 'm59')] },
  kto_sniper: { f: 'KTO', kind: 'squad', name: 'Marksman Pair', icon: 'sn', cost: 120, cd: 30, desc: 'Hunter turned sniper with an M76, covered by a friend with an SKS.', men: [S('Marksman', 'm76'), S('Spotter', 'm59')], sight: 460, stealth: 0.6 },
  kto_mortar: { f: 'KTO', kind: 'squad', name: 'M69 Mortar Section', icon: 'mor', cost: 180, cd: 40, desc: 'Territorial Defence 82mm mortar. Indirect fire on spotted targets.', men: [S('Mortarman', 'm69'), S('Loader', 'm59'), S('Rifleman', 'm70')] },
  kto_eng: { f: 'KTO', kind: 'squad', name: 'Sapper Section', icon: 'eng', cost: 140, cd: 30, desc: 'Quarry blasters and builders: lay mines, dig in and blow bridges in front of an armoured push.', men: [S('Squad leader', 'm70'), S('Sapper', 'm59'), S('Sapper', 'm70'), S('Sapper', 'm70', 'zolja'), S('Sapper', 'm59')], eng: { mines: 4, charges: 1 } },
  kto_supply: { f: 'KTO', kind: 'veh', name: 'TAM-110 Supply Truck', icon: 'sup', cost: 100, cd: 40, desc: 'A requisitioned lorry full of ammunition crates. Park it near your squads to rearm them. Unarmoured.', move: 'wheel', speed: 13, len: 6.6, wid: 2.4, hp: 55, armor: { f: 3, s: 3, r: 3, t: 2 }, sight: 220, guns: [], barrel: 0.1, turret: 0.5, model: 'cargo', supply: 1400 },
  kto_tech: { f: 'KTO', kind: 'veh', name: 'TAM-150 Triple-20', icon: 'aa', cost: 210, cd: 30, desc: 'Civilian TAM truck carrying an M55 triple 20mm AA gun used against ground targets. Unarmoured.', move: 'wheel', speed: 15, len: 7, wid: 2.5, hp: 70, armor: { f: 4, s: 3, r: 3, t: 2 }, sight: 300, guns: ['m55'], barrel: 1.6, turret: 0.9, model: 'truck' },
  kto_armtruck: { f: 'KTO', kind: 'veh', name: 'Armoured TAM-110', icon: 'rec', cost: 200, cd: 30, desc: 'Improvised armoured truck: welded boiler plate, a 12.7mm M87 and a firing slit MG.', move: 'wheel', speed: 12, len: 6.5, wid: 2.5, hp: 100, armor: { f: 12, s: 10, r: 8, t: 4 }, sight: 300, guns: ['m87', 'pkt'], barrel: 1.4, turret: 0.8, model: 'armtruck' },
  kto_t34: { f: 'KTO', kind: 'veh', name: 'T-34-85', icon: 'tank', cost: 330, cd: 45, desc: 'Taken from a Territorial Defence reserve depot, forty years after it was built.', move: 'track', speed: 8.5, len: 6.1, wid: 3.0, hp: 130, armor: { f: 90, s: 45, r: 45, t: 20 }, sight: 260, guns: ['zis85', 'pkt'], barrel: 3.6, turret: 1.3, model: 'tank' },
  kto_m36: { f: 'KTO', kind: 'veh', name: 'M36 Jackson', icon: 'td', cost: 380, cd: 50, desc: 'American-built tank destroyer from old reserve stocks. 90mm gun, open-topped turret.', move: 'track', speed: 9, len: 5.9, wid: 3.0, hp: 120, armor: { f: 100, s: 25, r: 20, t: 5 }, sight: 300, guns: ['m3_90', 'm2hb'], barrel: 4.0, turret: 1.4, model: 'tank', open: true },
  kto_t55: { f: 'KTO', kind: 'veh', name: 'Captured T-55A', icon: 'tank', cost: 560, cd: 70, desc: 'Seized from a federal barracks, crudely repainted. 100mm D-10T.', move: 'track', speed: 9.5, len: 6.2, wid: 3.3, hp: 160, armor: { f: 200, s: 80, r: 45, t: 20 }, sight: 300, guns: ['d10t', 'pkt'], barrel: 4.2, turret: 1.4, model: 'tank', camo: true },
  // airborne squads arrive only by air (see AIR); Strela teams engage aircraft
  fna_para: { f: 'FNA', kind: 'squad', name: 'Airborne Squad', icon: 'para', cost: 0, cd: 0, desc: 'Paratroopers landed by helicopter: M70AB2 folding-stock rifles, an M72 and two Zolja rockets. Steady under fire.', men: [S('Squad leader', 'm70'), S('Paratrooper', 'm70'), S('Paratrooper', 'm70', 'zolja'), S('Paratrooper', 'm70'), S('Paratrooper', 'm70', 'zolja'), S('Machine gunner', 'm72'), S('Paratrooper', 'm70')], morale: 1.3 },
  kto_para: { f: 'KTO', kind: 'squad', name: 'Volunteer Paratroopers', icon: 'para', cost: 0, cd: 0, desc: 'Sport parachutists turned soldiers, dropped from an An-2 with rifles, an RPG-7 and an M53.', men: [S('Squad leader', 'm70'), S('Paratrooper', 'm70'), S('Paratrooper', 'm70', 'rpg7'), S('Paratrooper', 'm70'), S('Machine gunner', 'm53'), S('Paratrooper', 'm59')], morale: 1.25 },
  fna_strela: { f: 'FNA', kind: 'squad', name: 'Strela-2M Team', icon: 'manpad', cost: 140, cd: 30, desc: 'Shoulder-fired heat-seeking missiles: three rounds for enemy aircraft within 1.5 km. Rifles for anything else.', men: [S('Missile gunner', 'm70'), S('Missile gunner', 'm70'), S('Rifleman', 'm70')], manpads: 3 },
  kto_strela: { f: 'KTO', kind: 'squad', name: 'Strela-2M Team', icon: 'manpad', cost: 130, cd: 30, desc: 'A Strela-2M from a Territorial Defence store: three missiles for helicopters and jets within 1.5 km.', men: [S('Missile gunner', 'm70'), S('Missile gunner', 'm59'), S('Rifleman', 'm70')], manpads: 3 },
  crew: { f: '', kind: 'squad', name: 'Bailed-out Crew', icon: 'inf', cost: 0, men: [S('Crewman', 'm57'), S('Crewman', 'm57')] },
};

const ROSTER = {
  FNA: ['fna_rifle', 'fna_mg', 'fna_at', 'fna_sniper', 'fna_mortar', 'fna_strela', 'fna_eng', 'fna_supply', 'fna_brdm', 'fna_m80', 'fna_t55', 'fna_m84'],
  KTO: ['kto_militia', 'kto_assault', 'kto_mg', 'kto_at', 'kto_sniper', 'kto_mortar', 'kto_strela', 'kto_eng', 'kto_supply', 'kto_tech', 'kto_armtruck', 'kto_t34', 'kto_m36', 'kto_t55'],
};
const START_FORCE = {
  FNA: ['fna_rifle', 'fna_rifle', 'fna_mg', 'fna_brdm'],
  KTO: ['kto_militia', 'kto_militia', 'kto_assault', 'kto_mg', 'kto_tech'],
};

// battle sizes: command points, reserve tickets, and the force each side starts with
const BATTLE_SIZE = { small: { cp: 450, tickets: 380, budget: 450 }, std: { cp: 700, tickets: 600, budget: 700 }, large: { cp: 1050, tickets: 900, budget: 1250 } };
const START_EXTRA = { FNA: ['fna_rifle', 'fna_at', 'fna_t55'], KTO: ['kto_assault', 'kto_at', 'kto_t34'] };
function startForce(f, size) {
  const base = START_FORCE[f];
  if (size === 'small') return [base[0], base[1], f === 'FNA' ? 'fna_mg' : 'kto_mg'];
  if (size === 'large') return [...base, ...START_EXTRA[f]];
  return base.slice();
}
const ARTY = {
  FNA: [
    { id: 'fna_120', name: 'M75 120mm mortars', cost: 220, cd: 60, delay: 7, rounds: 10, spread: 40, interval: 0.6, he: { r: 15, dmg: 130, pen: 15 }, desc: '10 rounds of 120mm, 40 m dispersion.' },
    { id: 'fna_d30', name: 'D-30 122mm battery', cost: 360, cd: 90, delay: 11, rounds: 12, spread: 55, interval: 0.5, he: { r: 20, dmg: 160, pen: 25 }, desc: '12 rounds of 122mm howitzer fire.' },
    { id: 'fna_oganj', name: 'M-77 Oganj MLRS', cost: 520, cd: 150, delay: 9, rounds: 32, spread: 90, interval: 0.12, he: { r: 16, dmg: 120, pen: 15 }, rocket: true, desc: '32 × 128mm rockets saturate a 90 m area.' },
    { id: 'fna_illum', name: 'Illumination rounds', cost: 50, cd: 35, delay: 5, rounds: 3, spread: 70, interval: 5, illum: true, he: { r: 0, dmg: 0 }, desc: 'Three 120mm star shells light up the area for half a minute.' },
  ],
  KTO: [
    { id: 'kto_82', name: '82mm mortar battery', cost: 140, cd: 45, delay: 6, rounds: 8, spread: 30, interval: 0.7, he: { r: 11, dmg: 100, pen: 12 }, desc: '8 rounds of 82mm from a battery behind the lines.' },
    { id: 'kto_120', name: '120mm mortars', cost: 240, cd: 70, delay: 8, rounds: 8, spread: 40, interval: 0.7, he: { r: 15, dmg: 130, pen: 15 }, desc: '8 rounds of heavy mortar fire.' },
    { id: 'kto_rak', name: 'RAK-12 128mm MLRS', cost: 380, cd: 110, delay: 8, rounds: 12, spread: 70, interval: 0.2, he: { r: 16, dmg: 120, pen: 15 }, rocket: true, desc: '12-tube light rocket launcher on a trailer.' },
    { id: 'kto_illum', name: 'Illumination rounds', cost: 50, cd: 35, delay: 5, rounds: 3, spread: 70, interval: 5, illum: true, he: { r: 0, dmg: 0 }, desc: 'Three 82mm star shells light up the area for half a minute.' },
  ],
};

// ---- air support: called to a spot on the map like a fire mission ----
// lift: a helicopter lands a squad; drop: a plane drops paratroopers; gunship: loiters and hunts; strike: one bomb run
const AIR = {
  FNA: [
    { id: 'fna_mi8', kind: 'lift', icon: 'heli', model: 'mi8', name: 'Mi-8 air assault', cost: 420, cd: 120, speed: 40, alt: 70, hp: 110, squad: 'fna_para', desc: 'A Mi-8T lands an airborne squad anywhere you choose. Slow and loud on the way in.' },
    { id: 'fna_gama', kind: 'gunship', icon: 'heli', model: 'gazelle', name: 'SA-341 Gama gunship', cost: 380, cd: 110, speed: 48, alt: 60, hp: 95, loiter: 40, desc: 'A Gazelle with Malyutka missiles and 57mm rockets hunts targets around the spot for 40 s.' },
    { id: 'fna_g4', kind: 'strike', icon: 'jet', model: 'jet', name: 'G-4 Super Galeb strike', cost: 460, cd: 150, speed: 150, alt: 110, hp: 90, bombs: 4, spacing: 22, he: { r: 22, dmg: 200, pen: 40 }, desc: 'A light attack jet lays four 250 kg bombs in a line across the spot. Fast and hard to hit.' },
  ],
  KTO: [
    { id: 'kto_an2drop', kind: 'drop', icon: 'para', model: 'an2', name: 'An-2 paradrop', cost: 340, cd: 120, speed: 42, alt: 160, hp: 80, squad: 'kto_para', desc: 'The old crop-duster drops six volunteer paratroopers on the spot.' },
    { id: 'kto_an2bomb', kind: 'strike', icon: 'plane', model: 'an2', name: 'An-2 bombing run', cost: 260, cd: 120, speed: 42, alt: 85, hp: 80, bombs: 6, spacing: 14, he: { r: 13, dmg: 130, pen: 12 }, desc: 'The crew rolls home-made bombs out of the cargo door. Slow and exposed to ground fire.' },
  ],
};
