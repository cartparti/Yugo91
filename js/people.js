'use strict';
// ---------- soldier identities: names, records and procedural portraits ----------
// Everything here uses its own seeded generator so profiles never disturb the simulation's RNG.
const BATTLE_DATE = { y: 1991, m: 10, d: 14 }, BATTLE_START = 6 * 3600 + 12 * 60; // 06:12, 14 Oct 1991

const PEOPLE = {
  male: ['Marko', 'Dragan', 'Zoran', 'Goran', 'Milan', 'Nenad', 'Dejan', 'Srđan', 'Bojan', 'Vlado', 'Ivica', 'Tomislav', 'Darko', 'Saša', 'Predrag', 'Miroslav', 'Branko', 'Slobodan', 'Mladen', 'Željko', 'Aleksandar', 'Nikola', 'Petar', 'Stevan', 'Jovan', 'Miloš', 'Dušan', 'Radovan', 'Igor', 'Damir', 'Edin', 'Senad', 'Mirsad', 'Admir', 'Hasan', 'Ante', 'Josip', 'Stjepan', 'Kruno', 'Davor', 'Mato', 'Ljubo', 'Rade', 'Đorđe', 'Vuk', 'Luka', 'Filip', 'Emil', 'Andrej', 'Bogdan', 'Ranko', 'Sinisa', 'Zlatko', 'Velimir', 'Pavle', 'Mile', 'Đuro', 'Ilija'],
  female: ['Jasna', 'Mirjana', 'Snežana', 'Vesna', 'Ljiljana', 'Dragana', 'Ivana', 'Maja', 'Sanja', 'Mira', 'Gordana', 'Nada'],
  last: ['Ilić', 'Petrović', 'Jovanović', 'Marković', 'Kovačević', 'Babić', 'Horvat', 'Knežević', 'Vuković', 'Pavlović', 'Novak', 'Tomić', 'Lukić', 'Radić', 'Kos', 'Đurić', 'Popović', 'Šarić', 'Mitrović', 'Stanić', 'Božić', 'Matić', 'Vidović', 'Perić', 'Bašić', 'Hadžić', 'Delić', 'Mandić', 'Grgić', 'Jurić', 'Lončar', 'Filipović', 'Blažević', 'Kralj', 'Zorić', 'Milić', 'Rajković', 'Bjelić', 'Savić', 'Obradović', 'Nikolić', 'Stojanović', 'Ristić', 'Vasić', 'Kostić', 'Brkić', 'Mešić', 'Topić', 'Begić', 'Kolar', 'Vrban', 'Barić', 'Galić', 'Pejić', 'Stipić', 'Zelić', 'Dragić', 'Mrkonjić', 'Lazić', 'Čolić', 'Ćosić'],
  nick: ['Švabo', 'Brko', 'Mali', 'Doktor', 'Profa', 'Ćelo', 'Riđi', 'Gaja', 'Kum', 'Pop', 'Cigo', 'Žuti', 'Bata', 'Medo', 'Đilda', 'Tiger', 'Komšo', 'Lale', 'Zeko'],
  // the Kostrava valley and its neighbours (the map's own settlements first)
  local: ['Dobrovac', 'Lipa', 'Ravni Do', 'Gornje Selo', 'Podgrad', 'Kosmač', 'Donji Kosmač', 'Brezovica', 'Vranje Polje', 'Stari Gaj', 'Krnjevo', 'Mala Rijeka'],
  // the rest of the (fictional) federation
  federal: ['Varnica', 'Novi Brod', 'Kraljevac', 'Belovar', 'Sava Bridge', 'Zlatar', 'Morava Dol', 'Sremac', 'Topolje', 'Jadran Port', 'Borovica', 'Petrograd na Uni', 'Stari Kotor', 'Visoki Dvor', 'Lozna', 'Kamenica', 'Drinsko', 'Nova Kovina', 'Trebinje Gornje', 'Rudnik Grad'],
  jobFNA: ['Engineering student', 'Apprentice electrician', 'Tractor mechanic', 'Factory worker at the Varnica steel mill', 'High-school graduate', 'Waiter', 'Baker\'s apprentice', 'Railway worker', 'Unemployed', 'Agronomy student', 'Lorry driver', 'Bricklayer', 'Football player (third league)', 'Tool-and-die maker', 'Philosophy student', 'Shop assistant', 'Miner', 'Printer\'s apprentice'],
  jobKTO: ['Schoolteacher', 'Farmer', 'Postman', 'Policeman', 'Butcher', 'Veterinarian', 'Retired miner', 'Bus driver', 'Carpenter', 'Doctor at the Dobrovac clinic', 'Electrician', 'Café owner', 'Forester', 'Mechanic', 'Student', 'Hunter and beekeeper', 'Plum brandy distiller', 'Bank clerk', 'Former JNA reservist', 'Construction worker', 'Musician'],
  item: ['a photo of his girlfriend tucked in his helmet band', 'his grandfather\'s pocket watch', 'a harmonica he cannot really play', 'a letter from his mother he has not opened yet', 'a deck of cards with three missing', 'a football club scarf', 'a dog-eared paperback of Andrić', 'a tin of his mother\'s cookies, long since empty', 'a small wooden cross from his grandmother', 'his daughter\'s drawing of a horse', 'a Walkman with one cassette', 'a bottle of šljivovica "for after"', 'a lucky 1984 Olympics pin', 'a packet of Drina cigarettes', 'a photograph of the family tractor', 'a pressed flower from his wedding'],
  trait: [['Steady', 'Keeps his head when the shooting starts.'], ['Nervous', 'Flinches at every round.'], ['Crack shot', 'Hunted boar with his father since he was twelve.'], ['Chain smoker', 'Never without a cigarette.'], ['Reckless', 'Takes chances others will not.'], ['Joker', 'Keeps the squad laughing.'], ['Devout', 'Prays before every move.'], ['Quiet', 'Rarely speaks.'], ['Veteran', 'Served a full term before the war.'], ['Homesick', 'Talks about home constantly.'], ['Tough', 'Shrugs off cold and hunger.'], ['Medic training', 'Did a first-aid course with the Red Cross.'], ['Bookworm', 'Reads by torchlight.'], ['Cynical', 'Does not believe in either side\'s speeches.']],
  blood: [['O+', 36], ['A+', 33], ['B+', 15], ['AB+', 6], ['O-', 4], ['A-', 4], ['B-', 1.5], ['AB-', 0.5]],
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const RANKS = {
  FNA: { 'Squad leader': 'Sergeant', 'Machine gunner': 'Private', Gunner: 'Corporal', 'AT gunner': 'Corporal', Sniper: 'Lance Corporal', Commander: 'Lieutenant', Driver: 'Private', default: 'Private' },
  KTO: { 'Squad leader': 'Squad Commander', Commander: 'Platoon Commander', Sniper: 'Volunteer', default: 'Militiaman' },
};
const RANK_ABBR = { Sergeant: 'Sgt.', Corporal: 'Cpl.', 'Lance Corporal': 'L/Cpl.', Private: 'Pvt.', Lieutenant: 'Lt.', 'Squad Commander': 'Cmdr.', 'Platoon Commander': 'Cmdr.', Militiaman: 'Mil.', Volunteer: 'Vol.' };

function wChoice(r, list) { let tot = 0; for (const [, w] of list) tot += w; let x = r() * tot; for (const [v, w] of list) { x -= w; if (x <= 0) return v; } return list[0][0]; }
function rPick(r, a) { return a[Math.floor(r() * a.length)]; }
function rGauss(r) { return (r() + r() + r() + r() - 2) / 0.58; }

function makeProfile(s, seed) {
  const r = mulberry32((seed * 7919 + s.id * 104729) | 0);
  const fac = s.squad.faction, kto = fac === 'KTO', role = s.role;
  const female = kto && role !== 'Squad leader' && r() < 0.06;
  const leader = role === 'Squad leader' || role === 'Commander';
  let age;
  if (kto) age = leader ? 30 + Math.floor(r() * 22) : 17 + Math.floor(Math.pow(r(), 1.4) * 38);
  else age = leader ? 23 + Math.floor(r() * 9) : r() < 0.85 ? 18 + Math.floor(r() * 3) : 22 + Math.floor(r() * 8);
  const bm = Math.floor(r() * 12), bd = 1 + Math.floor(r() * 28);
  let by = BATTLE_DATE.y - age; if (bm + 1 > BATTLE_DATE.m || (bm + 1 === BATTLE_DATE.m && bd > BATTLE_DATE.d)) by--;
  const height = Math.round((female ? 168 : 178) + rGauss(r) * 6.5);
  const bmi = 20.5 + r() * 5 + (age > 35 ? 2 : 0);
  const weight = Math.round(bmi * (height / 100) ** 2);
  const first = rPick(r, female ? PEOPLE.female : PEOPLE.male), last = rPick(r, PEOPLE.last);
  const nick = r() < (kto ? 0.35 : 0.22) ? rPick(r, PEOPLE.nick) : null;
  const born = kto ? (r() < 0.8 ? rPick(r, PEOPLE.local) : rPick(r, PEOPLE.federal)) : (r() < 0.12 ? rPick(r, PEOPLE.local) : rPick(r, PEOPLE.federal));
  const job = kto ? rPick(r, PEOPLE.jobKTO) : (leader ? 'Career NCO since ' + (BATTLE_DATE.y - Math.floor(r() * 6 + 2)) : rPick(r, PEOPLE.jobFNA));
  const rankT = (RANKS[fac] || RANKS.FNA), rank = rankT[role] || rankT.default;
  const he = female ? 'she' : 'he', his = female ? 'her' : 'his';
  let enlisted;
  if (kto) enlisted = `Volunteered ${2 + Math.floor(r() * 27)} ${rPick(r, ['August', 'September', 'September', 'October'])} 1991`;
  else enlisted = leader ? `Regular army, ${BATTLE_DATE.y - Math.floor(r() * 8 + 3)}` : `Conscripted ${rPick(r, ['September 1990', 'December 1990', 'March 1991', 'June 1991'])}`;
  const married = age > 24 && r() < (age > 30 ? 0.75 : 0.4);
  const kids = married ? Math.floor(r() * (age > 32 ? 4 : 2.4)) : 0;
  let family;
  if (married) family = `Married${kids ? `, ${kids === 1 ? 'one child' : ['', '', 'two', 'three'][kids] + ' children'}` : ', no children'}`;
  else family = rPick(r, [`Single. Parents in ${born}`, `Engaged to ${rPick(r, female ? PEOPLE.male : PEOPLE.female)}`, `Single. Younger brother also serving`, `Single. Lives with ${his} widowed mother`, `Single. ${female ? 'Fiancé' : 'Girlfriend'} in ${rPick(r, PEOPLE.federal)}`]);
  const traits = []; while (traits.length < 2) { const t = rPick(r, PEOPLE.trait); if (!traits.includes(t)) traits.push(t); }
  let item = rPick(r, PEOPLE.item); if (female) item = item.replace(/\bhis girlfriend\b/, 'her fiancé').replace(/\bhis\b/g, 'her');
  const bio = kto
    ? `${first} grew up in ${born}${job.startsWith('Retired') || job.startsWith('Former') ? '' : ` and worked as ${/^[AEIOU]/.test(job) ? 'an' : 'a'} ${job.toLowerCase()}`} before the war reached the valley. ${he[0].toUpperCase() + he.slice(1)} joined the Territorial Defence when the federal columns crossed the river, and carries ${item}.`
    : `${first} was ${/^[AEIOU]/.test(job) ? 'an' : 'a'} ${job.toLowerCase()} in ${born} before ${leader ? 'making the army a career' : 'being called up for national service'}. ${he[0].toUpperCase() + he.slice(1)} expected to spend ${his} service in a barracks${leader ? ' training recruits' : ''}, not in a burning valley. ${he[0].toUpperCase() + he.slice(1)} carries ${item}.`;
  const look = {
    skin: (t => [lerp(0.9, 0.64, t), lerp(0.72, 0.47, t), lerp(0.6, 0.35, t)])(r()),
    hair: (t => t < 0.3 ? [0.08, 0.06, 0.045] : t < 0.55 ? [0.16, 0.11, 0.065] : t < 0.75 ? [0.27, 0.18, 0.1] : t < 0.86 ? [0.42, 0.3, 0.17] : t < 0.93 ? [0.62, 0.5, 0.3] : t < 0.97 ? [0.45, 0.2, 0.09] : [0.15, 0.13, 0.12])(r()),
    grey: age > 38 ? Math.min(1, (age - 38) / 20) : 0,
    beard: female ? 0 : kto ? (r() < 0.45 ? 2 : r() < 0.5 ? 1 : 0) : (r() < 0.25 ? 1 : 0), // 0 none, 1 stubble, 2 beard
    moustache: !female && r() < (age > 28 ? 0.45 : 0.12),
    faceW: 0.88 + r() * 0.2, jaw: r(), brow: 0.6 + r() * 0.8, nose: 0.85 + r() * 0.35, eyes: r(), scar: r() < 0.08, glasses: r() < 0.05,
    female, longHair: female && r() < 0.6,
  };
  return {
    first, last, nick, female, he, his, age, dob: `${bd} ${PEOPLE.months[bm]} ${by}`, born, height, weight, blood: wChoice(r, PEOPLE.blood), job, rank, enlisted, family, traits, item, bio, look,
    service: (kto ? 'TO-' : 'VP ') + (100000 + Math.floor(r() * 899999)),
    seed: r(), kills: 0, shots: 0, hits: 0, wounds: [], killed: [], died: null,
  };
}
function fullName(p) { return `${p.first}${p.nick ? ` "${p.nick}"` : ''} ${p.last}`; }
function shortName(s) { const p = s.p; return p ? `${RANK_ABBR[p.rank] || ''} ${p.last}`.trim() : s.role; }
function clockStr(t) { const s = Math.floor(BATTLE_START + t), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }

const WOUND_SITES = [['head', 7], ['neck', 3], ['chest', 20], ['abdomen', 14], ['left arm', 11], ['right arm', 11], ['left leg', 16], ['right leg', 16], ['pelvis', 4]];
const SITE_CODE = { head: 1, neck: 2, chest: 3, abdomen: 4, 'left arm': 5, 'right arm': 6, 'left leg': 7, 'right leg': 8, pelvis: 9 };
// the wound to show on his uniform: the last gunshot, else none (shrapnel peppers him all over)
function woundCode(p) { if (!p || !p.wounds) return 0; for (let i = p.wounds.length - 1; i >= 0; i--) { const c = SITE_CODE[p.wounds[i].site]; if (c) return c * 128; } return 0; }
function woundSite() { return wChoice(RNG, WOUND_SITES); }
function conditionOf(s) {
  if (!s.alive && s.p.evac) return { k: 'evac', t: 'Evacuated to the aid post' };
  if (!s.alive && s.p.down) return { k: 'crit', t: 'Down, wounded: needs a medic' };
  if (!s.alive) return { k: 'kia', t: 'Killed in action' };
  if (s.hp > 85) return { k: 'fit', t: 'Fit for duty' };
  if (s.hp > 55) return { k: 'light', t: 'Lightly wounded' };
  if (s.hp > 25) return { k: 'wound', t: 'Wounded' };
  return { k: 'crit', t: 'Critically wounded' };
}

// ---------- procedural portrait (ID-card photo) ----------
function drawPortrait(cv, s) {
  const p = s.p, L = p.look, c = cv.getContext('2d'), W = cv.width, H = cv.height, r = mulberry32((p.seed * 1e9) | 0);
  const rgb = (a, k = 1, add = 0) => `rgb(${clamp((a[0] * k + add) * 255, 0, 255) | 0},${clamp((a[1] * k + add) * 255, 0, 255) | 0},${clamp((a[2] * k + add) * 255, 0, 255) | 0})`;
  const hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  c.save(); c.clearRect(0, 0, W, H);
  // backdrop: photo-studio grey-green with vignette
  const bg = c.createRadialGradient(W * 0.5, H * 0.38, 10, W * 0.5, H * 0.5, W * 0.85); bg.addColorStop(0, '#9a9b8c'); bg.addColorStop(1, '#4e5048'); c.fillStyle = bg; c.fillRect(0, 0, W, H);
  const cx = W / 2, sk = L.skin, hair = L.hair.map((v, i) => lerp(v, 0.62, L.grey));
  const kit = s.kit || { head: s.helmet ? 'm59' : 'bare', camo: 'm77', gear: 'none' }, uni = hex(s.col), hg = hex(s.helmet || '#333333');
  const helm = kit.head === 'm59' || kit.head === 'm1' ? hg : null, capped = kit.head !== 'bare' && !helm;
  // shoulders + collar
  c.fillStyle = rgb(uni, 0.9); c.beginPath(); c.moveTo(0, H); c.lineTo(0, H * 0.86); c.quadraticCurveTo(W * 0.12, H * 0.72, cx - W * 0.16, H * 0.7); c.lineTo(cx + W * 0.16, H * 0.7); c.quadraticCurveTo(W * 0.88, H * 0.72, W, H * 0.86); c.lineTo(W, H); c.fill();
  c.fillStyle = rgb(uni, 0.7); c.beginPath(); c.moveTo(cx - W * 0.17, H * 0.7); c.lineTo(cx, H * 0.86); c.lineTo(cx - W * 0.05, H * 0.7); c.fill(); c.beginPath(); c.moveTo(cx + W * 0.17, H * 0.7); c.lineTo(cx, H * 0.86); c.lineTo(cx + W * 0.05, H * 0.7); c.fill();
  const cm = CAMO[kit.camo]; if (cm && kit.camo !== 'm77' && kit.camo !== 'black' && kit.camo !== 'civvy') { // print pattern over the shoulders
    c.save(); c.beginPath(); c.moveTo(0, H); c.lineTo(0, H * 0.86); c.quadraticCurveTo(W * 0.12, H * 0.72, cx - W * 0.16, H * 0.7); c.lineTo(cx + W * 0.16, H * 0.7); c.quadraticCurveTo(W * 0.88, H * 0.72, W, H * 0.86); c.lineTo(W, H); c.clip();
    const st = kit.camo === 'tiger' ? 1 : kit.camo === 'flecktarn' ? 2 : 0;
    for (let i = 0; i < 70; i++) { c.fillStyle = cm.sw[1 + (i % (cm.sw.length - 1))]; c.beginPath(); const x = r() * W, y = H * 0.66 + r() * H * 0.36; if (st === 1) c.ellipse(x, y, W * 0.09, H * 0.014, (r() - 0.5) * 0.4, 0, TAU); else if (st === 2) c.arc(x, y, W * 0.012 + r() * W * 0.01, 0, TAU); else c.ellipse(x, y, W * (0.025 + r() * 0.05), H * (0.012 + r() * 0.03), r() * 3, 0, TAU); c.fill(); }
    c.restore();
  }
  if (kit.gear === 'm70' || kit.gear === 'chest') { c.strokeStyle = kit.gear === 'm70' ? '#3b2717' : '#3e402a'; c.lineWidth = W * 0.035; c.beginPath(); c.moveTo(cx - W * 0.3, H * 0.76); c.lineTo(cx - W * 0.26, H); c.moveTo(cx + W * 0.3, H * 0.76); c.lineTo(cx + W * 0.26, H); c.stroke(); }
  // neck
  c.fillStyle = rgb(sk, 0.82); c.fillRect(cx - W * 0.085, H * 0.56, W * 0.17, H * 0.17);
  c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(cx - W * 0.085, H * 0.56, W * 0.17, H * 0.04);
  // long hair behind the head
  if (L.longHair && !helm && kit.head !== 'knit') { c.fillStyle = rgb(hair); c.beginPath(); c.ellipse(cx, H * 0.48, W * 0.27, H * 0.3, 0, 0, TAU); c.fill(); }
  // head
  const fw = W * 0.2 * L.faceW, fh = H * 0.235, fy = H * 0.41;
  c.fillStyle = rgb(sk); c.beginPath(); c.ellipse(cx, fy, fw, fh, 0, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(cx - fw * 0.95, fy + fh * 0.1); c.quadraticCurveTo(cx - fw * (0.7 + L.jaw * 0.2), fy + fh * 1.05, cx, fy + fh * 1.07); c.quadraticCurveTo(cx + fw * (0.7 + L.jaw * 0.2), fy + fh * 1.05, cx + fw * 0.95, fy + fh * 0.1); c.fill();
  // ears
  c.beginPath(); c.ellipse(cx - fw * 0.98, fy + fh * 0.08, fw * 0.14, fh * 0.2, 0, 0, TAU); c.ellipse(cx + fw * 0.98, fy + fh * 0.08, fw * 0.14, fh * 0.2, 0, 0, TAU); c.fill();
  // side lighting
  const sh = c.createLinearGradient(cx - fw, 0, cx + fw, 0); sh.addColorStop(0, 'rgba(255,240,220,.12)'); sh.addColorStop(0.55, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(40,20,10,.32)');
  c.fillStyle = sh; c.beginPath(); c.ellipse(cx, fy + fh * 0.1, fw * 1.02, fh * 1.08, 0, 0, TAU); c.fill();
  // stubble / beard
  if (L.beard) { c.fillStyle = L.beard === 2 ? rgb(hair, 1) : `rgba(${hair[0] * 255 | 0},${hair[1] * 255 | 0},${hair[2] * 255 | 0},.38)`; c.beginPath(); c.moveTo(cx - fw * 0.92, fy + fh * 0.15); c.quadraticCurveTo(cx - fw * 0.8, fy + fh * (L.beard === 2 ? 1.25 : 1.06), cx, fy + fh * (L.beard === 2 ? 1.3 : 1.08)); c.quadraticCurveTo(cx + fw * 0.8, fy + fh * (L.beard === 2 ? 1.25 : 1.06), cx + fw * 0.92, fy + fh * 0.15); c.quadraticCurveTo(cx + fw * 0.5, fy + fh * 0.5, cx, fy + fh * 0.45); c.quadraticCurveTo(cx - fw * 0.5, fy + fh * 0.5, cx - fw * 0.92, fy + fh * 0.15); c.fill(); }
  // eyes
  const ey = fy - fh * 0.02, ex = fw * 0.42;
  for (const sx of [-1, 1]) {
    c.fillStyle = '#e8e2d6'; c.beginPath(); c.ellipse(cx + sx * ex, ey, fw * 0.17, fh * 0.065, 0, 0, TAU); c.fill();
    c.fillStyle = L.eyes < 0.5 ? '#3a2a1c' : L.eyes < 0.8 ? '#4b5a3a' : '#4a6a86'; c.beginPath(); c.arc(cx + sx * ex, ey, fh * 0.055, 0, TAU); c.fill();
    c.fillStyle = '#0d0b09'; c.beginPath(); c.arc(cx + sx * ex, ey, fh * 0.025, 0, TAU); c.fill();
    c.fillStyle = 'rgba(40,20,10,.35)'; c.fillRect(cx + sx * ex - fw * 0.19, ey - fh * 0.075, fw * 0.38, fh * 0.025); // lid shadow
    c.fillStyle = rgb(hair, 0.9); c.save(); c.translate(cx + sx * ex, ey - fh * 0.15); c.rotate(sx * (0.08 - L.brow * 0.08)); c.fillRect(-fw * 0.2, -fh * 0.02 * L.brow, fw * 0.4, fh * 0.045 * L.brow); c.restore();
    c.fillStyle = 'rgba(60,30,20,.18)'; c.beginPath(); c.ellipse(cx + sx * ex, ey + fh * 0.11, fw * 0.16, fh * 0.04, 0, 0, TAU); c.fill(); // tired bags
  }
  if (L.glasses) { c.strokeStyle = '#1b1a18'; c.lineWidth = 1.6; for (const sx of [-1, 1]) { c.beginPath(); c.ellipse(cx + sx * ex, ey, fw * 0.22, fh * 0.1, 0, 0, TAU); c.stroke(); } c.beginPath(); c.moveTo(cx - ex + fw * 0.22, ey); c.lineTo(cx + ex - fw * 0.22, ey); c.stroke(); }
  // nose
  c.strokeStyle = 'rgba(70,35,20,.45)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(cx + fw * 0.04, ey + fh * 0.05); c.quadraticCurveTo(cx + fw * 0.16 * L.nose, ey + fh * 0.32 * L.nose, cx + fw * 0.02, ey + fh * 0.36 * L.nose); c.stroke();
  c.fillStyle = 'rgba(70,35,20,.3)'; c.beginPath(); c.ellipse(cx - fw * 0.07, ey + fh * 0.36 * L.nose, fw * 0.05, fh * 0.02, 0, 0, TAU); c.ellipse(cx + fw * 0.09, ey + fh * 0.36 * L.nose, fw * 0.05, fh * 0.02, 0, 0, TAU); c.fill();
  // mouth + moustache
  const my = fy + fh * 0.58; c.strokeStyle = 'rgba(90,40,30,.75)'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx - fw * 0.28, my); c.quadraticCurveTo(cx, my + fh * 0.03, cx + fw * 0.28, my); c.stroke();
  if (L.moustache) { c.fillStyle = rgb(hair, 0.95); c.beginPath(); c.moveTo(cx - fw * 0.36, my + fh * 0.04); c.quadraticCurveTo(cx - fw * 0.2, my - fh * 0.14, cx, my - fh * 0.08); c.quadraticCurveTo(cx + fw * 0.2, my - fh * 0.14, cx + fw * 0.36, my + fh * 0.04); c.quadraticCurveTo(cx, my - fh * 0.02, cx - fw * 0.36, my + fh * 0.04); c.fill(); }
  if (L.scar) { c.strokeStyle = 'rgba(150,80,70,.6)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(cx + fw * 0.5, fy - fh * 0.35); c.lineTo(cx + fw * 0.66, fy + fh * 0.1); c.stroke(); }
  // helmet or hair
  if (helm) {
    const m1 = kit.head === 'm1';
    c.fillStyle = rgb(helm); c.beginPath(); c.ellipse(cx, fy - fh * (m1 ? 0.36 : 0.42), fw * (m1 ? 1.24 : 1.32), fh * (m1 ? 0.84 : 0.78), 0, Math.PI, TAU); c.fill();
    c.fillStyle = rgb(helm, 0.75); c.beginPath(); c.ellipse(cx, fy - fh * (m1 ? 0.34 : 0.4), fw * (m1 ? 1.3 : 1.48), fh * (m1 ? 0.08 : 0.13), 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,230,.12)'; c.beginPath(); c.ellipse(cx - fw * 0.4, fy - fh * 0.85, fw * 0.5, fh * 0.18, -0.3, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(20,18,12,.8)'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx - fw * 1.0, fy - fh * 0.35); c.quadraticCurveTo(cx - fw * 0.85, fy + fh * 0.9, cx, fy + fh * 1.12); c.quadraticCurveTo(cx + fw * 0.85, fy + fh * 0.9, cx + fw * 1.0, fy - fh * 0.35); c.stroke(); // chin strap
  } else {
    c.fillStyle = rgb(hair); c.beginPath(); c.ellipse(cx, fy - fh * 0.55, fw * 1.05, fh * 0.55, 0, Math.PI * 0.95, TAU + Math.PI * 0.05); c.fill();
    c.beginPath(); c.moveTo(cx - fw * 1.02, fy - fh * 0.3); c.quadraticCurveTo(cx - fw * 0.4, fy - fh * 0.85 + r() * fh * 0.2, cx + fw * 1.02, fy - fh * 0.3); c.lineTo(cx + fw * 1.02, fy - fh * 0.6); c.lineTo(cx - fw * 1.02, fy - fh * 0.6); c.fill();
    const hc = rgb(hg);
    if (kit.head === 'titovka') { c.fillStyle = hc; c.beginPath(); c.moveTo(cx - fw * 1.08, fy - fh * 0.5); c.lineTo(cx - fw * 0.9, fy - fh * 0.98); c.lineTo(cx + fw * 0.9, fy - fh * 0.98); c.lineTo(cx + fw * 1.08, fy - fh * 0.5); c.fill(); c.fillStyle = rgb(hg, 0.75); c.fillRect(cx - fw * 1.08, fy - fh * 0.6, fw * 2.16, fh * 0.1);
      c.fillStyle = '#b3160f'; c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? fh * 0.05 : fh * 0.12; c.lineTo(cx + Math.cos(a) * rr, fy - fh * 0.76 + Math.sin(a) * rr); } c.fill(); }
    else if (kit.head === 'beret') { c.fillStyle = hc; c.beginPath(); c.ellipse(cx + fw * 0.25, fy - fh * 0.72, fw * 1.25, fh * 0.32, -0.12, 0, TAU); c.fill(); c.fillRect(cx - fw * 1.02, fy - fh * 0.66, fw * 2.04, fh * 0.12); c.fillStyle = '#c9a43a'; c.beginPath(); c.arc(cx - fw * 0.55, fy - fh * 0.68, fh * 0.07, 0, TAU); c.fill(); }
    else if (kit.head === 'bandana') { c.fillStyle = hc; c.beginPath(); c.ellipse(cx, fy - fh * 0.58, fw * 1.04, fh * 0.48, 0, Math.PI, TAU); c.fill(); c.fillRect(cx - fw * 1.04, fy - fh * 0.62, fw * 2.08, fh * 0.16); }
    else if (kit.head === 'knit') { c.fillStyle = hc; c.beginPath(); c.ellipse(cx, fy - fh * 0.56, fw * 1.1, fh * 0.62, 0, Math.PI, TAU); c.fill(); c.fillStyle = rgb(hg, 0.8); c.fillRect(cx - fw * 1.1, fy - fh * 0.62, fw * 2.2, fh * 0.2); }
  }
  // dirt and grime
  for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(60,45,30,${r() * 0.12})`; c.beginPath(); c.arc(cx + (r() - 0.5) * fw * 2, fy + (r() - 0.3) * fh * 1.6, r() * 3 + 1, 0, TAU); c.fill(); }
  // battle damage
  const wounds = p.wounds.length;
  if (wounds) {
    c.fillStyle = 'rgba(110,8,6,.75)';
    for (let k = 0; k < Math.min(4, wounds); k++) { const wx = cx + (r() - 0.5) * fw * 1.4, wy = fy + (r() - 0.2) * fh; c.beginPath(); c.ellipse(wx, wy, 3 + r() * 5, 2 + r() * 3, r() * 3, 0, TAU); c.fill(); c.fillRect(wx - 1, wy, 2, 6 + r() * 16); }
    if (p.wounds.some(w => w.site === 'head')) { c.fillStyle = 'rgba(232,226,210,.92)'; c.fillRect(cx - fw * 1.05, fy - fh * 0.5, fw * 2.1, fh * 0.16); c.fillStyle = 'rgba(130,10,8,.8)'; c.beginPath(); c.arc(cx + fw * 0.4, fy - fh * 0.42, 4, 0, TAU); c.fill(); }
  }
  // film grain + photo treatment
  const img = c.getImageData(0, 0, W, H), d = img.data, dead = !s.alive;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 22; let R = d[i] + n, G = d[i + 1] + n, B = d[i + 2] + n;
    const l = R * 0.3 + G * 0.59 + B * 0.11;
    if (dead) { R = l * 1.02; G = l * 0.98; B = l * 0.92; } else { R = lerp(l, R, 0.75) + 6; G = lerp(l, G, 0.75) + 2; B = lerp(l, B, 0.75) - 6; }
    d[i] = R; d[i + 1] = G; d[i + 2] = B;
  }
  c.putImageData(img, 0, 0);
  if (dead) { c.strokeStyle = 'rgba(10,8,6,.85)'; c.lineWidth = 9; c.beginPath(); c.moveTo(W * 0.62, -4); c.lineTo(W + 4, H * 0.38); c.stroke(); }
  c.restore();
}
