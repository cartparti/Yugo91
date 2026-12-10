'use strict';
// ---------- campaign: seven battles down the valley; your men, their names and records carry from one to the next ----------
const CAMPAIGN = [
  { name: 'The harvest road', date: '14 October 1991', hour: 'morning', weather: 'clear', size: 'std', ins: 'line', held: [0, 0], ek: 1,
    brief: 'The federation is coming apart. Your company is ordered into the Kostrava valley to secure the villages along the river before the other side can dig in. The maize is still standing in the fields.' },
  { name: 'Rain on the river', date: '19 October 1991', hour: 'noon', weather: 'rain', size: 'std', ins: 'advance', held: [1, 0], ek: 1.05,
    brief: 'Five days of rain. The fields are mud and only the roads will carry armour. You hold the first village; march up the road and push on before the enemy brings up his tanks. Helicopters are grounded.' },
  { name: 'Flares over the orchards', date: '24 October 1991', hour: 'night', weather: 'clear', size: 'std', ins: 'setpiece', held: [1, 1], ek: 1.1,
    brief: 'A night attack. Place your men in the dark, then move. Squad leaders carry flare pistols and the battery has illumination rounds. Whoever lights the other side up first wins the firefight.' },
  { name: 'Fog at the mill', date: '31 October 1991', hour: 'morning', weather: 'fog', size: 'small', ins: 'setpiece', held: [1, 1], ek: 1.1,
    brief: 'River fog has settled in the valley floor: fifty metres of sight and no aircraft. A patrol action for the mill crossing. Engineers could close the bridge for good.' },
  { name: 'All Saints', date: '1 November 1991', hour: 'dusk', weather: 'clear', size: 'large', ins: 'line', held: [2, 1], ek: 1.2,
    brief: 'The enemy has gathered a battalion for a counter-attack across the valley. Candles in the village graveyards; tanks on the ridge road. Hold what you have taken and break him.' },
  { name: 'First snow', date: '18 November 1991', hour: 'noon', weather: 'snow', size: 'std', ins: 'line', held: [2, 2], ek: 1.25,
    brief: 'The first snow came early. Movement off the roads is slow, the men are cold and ammunition is short. Keep the supply trucks close.' },
  { name: 'The winter line', date: '6 December 1991', hour: 'night', weather: 'snow', size: 'large', ins: 'setpiece', held: [3, 2], ek: 1.35,
    brief: 'The last push before the ceasefire talks. Whatever the line is on the morning of the seventh is where the maps will be drawn. Take the valley.' },
];
const CAMP_MAN = 22; // supply cost of one replacement soldier

const Campaign = {
  data: null,
  load() { this.data = loadJSON('campaign', null); return this.data; },
  save() { saveJSON('campaign', this.data); },
  clear() { this.data = null; try { localStorage.removeItem('fl91.campaign'); } catch (e) { /* storage blocked */ } },
  begin(faction, diff) {
    const types = [...startForce(faction, 'std'), faction === 'FNA' ? 'fna_supply' : 'kto_supply'];
    this.data = { faction, diff, seed: (Math.random() * 9000 + 1000) | 0, idx: 0, supply: 300, uid: 1, roster: types.map(t => this.fresh(t)), memorial: [], results: [], over: false };
    this.save(); return this.data;
  },
  fresh(type) { return { uid: this.data ? this.data.uid++ : Math.random(), type, fresh: true }; },
  battle() { return CAMPAIGN[Math.min(this.data.idx, CAMPAIGN.length - 1)]; },
  opts() {
    const d = this.data, b = this.battle();
    return { campaign: true, faction: d.faction, diff: d.diff, seed: d.seed + d.idx * 977 + d.results.length * 13, size: b.size, ins: b.ins, hour: b.hour, weather: b.weather, held: b.held, enemyK: b.ek, force: d.roster.map(r => r.type), roster: d.roster };
  },
  // ---- between battles ----
  missing(r) { const def = UNITS[r.type]; if (!def || def.kind !== 'squad' || !r.men) return 0; return def.men.length - r.men.filter(Boolean).length; },
  replace(r) {
    const n = this.missing(r), cost = n * CAMP_MAN; if (!n || this.data.supply < cost) return false;
    this.data.supply -= cost; r.men = r.men.map(m => m || { fresh: true }); this.save(); return true;
  },
  raise(type) { const def = UNITS[type]; if (!def || this.data.supply < def.cost || this.data.roster.length >= 14) return false; this.data.supply -= def.cost; this.data.roster.push(this.fresh(type)); this.save(); return true; },
  disband(r) { this.data.roster = this.data.roster.filter(x => x !== r); this.save(); },
  // ---- after a battle: who lived, who died, what was won ----
  harvest(g) {
    const d = this.data, b = this.battle(), win = !!(g.over && g.over.win), roster = [];
    const clean = p => { const q = JSON.parse(JSON.stringify(p, (k, v) => (v instanceof HTMLCanvasElement ? undefined : v))); delete q.died; delete q.down; delete q.evac; return q; };
    const recOf = s => ({ p: clean(s.p), kit: s.kit, courage: s.courage, fit: s.fit, react: s.react, kneeler: s.kneeler, role: s.role, battles: ((s.rec && s.rec.battles) || 0) + 1 });
    let lost = 0, kills = 0;
    for (const u of g.units.concat(g.deadUnits || [])) {
      if (u.team !== 0 || (u.kind === 'squad' && u.def.cost === 0 && !u.rec)) continue;
      if (u.kind === 'veh') { kills += u.kills || 0; if (u.alive) roster.push({ uid: u.rec ? u.rec.uid : d.uid++, type: u.type, name: u.name, bn: this.bnData(u.bn), kills: u.kills || 0, battles: ((u.rec && u.rec.battles) || 0) + 1 }); continue; }
      const men = u.soldiers, slots = new Array(u.def.men.length).fill(null);
      for (const s of men) {
        kills += s.p.kills || 0;
        const i = s.slot ?? men.indexOf(s);
        if (s.alive || s.p.evac) {
          const m = recOf(s); if (s.p.evac) { m.p.history = (m.p.history || []).concat(`Wounded at ${b.name}, ${b.date}; returned from the aid post.`); m.wia = (m.wia || 0) + 1; }
          if (i < slots.length) slots[i] = m;
        } else if (s.p.died) {
          lost++; const p = s.p;
          d.memorial.push({ n: `${p.rank} ${p.first} ${p.last}`, age: p.age, unit: u.name, battle: b.name, date: b.date, cause: p.died.cause, kills: p.kills || 0, from: p.from || p.town || '' });
        }
      }
      if (slots.some(Boolean)) roster.push({ uid: u.rec ? u.rec.uid : d.uid++, type: u.type, name: u.name, bn: this.bnData(u.bn), men: slots });
    }
    const conduct = g.civ ? g.civ.conduct(0) : 100;
    const gain = (win ? 650 : 320) + (conduct >= 85 ? 120 : conduct >= 60 ? 40 : 0);
    d.results.push({ idx: d.idx, name: b.name, win, conduct, lost, kills, saved: g.logi ? g.logi.saved[0] : 0, civ: g.civ ? g.civ.killed[0] : 0, gain });
    d.roster = roster; d.supply += gain;
    if (win) d.idx++;
    if (d.idx >= CAMPAIGN.length) d.over = true;
    this.save();
    return { win, gain, conduct, lost };
  },
  bnData(bn) { if (!bn) return null; const o = {}; for (const k in bn) if (k !== 'img' && k !== 'url') o[k] = bn[k]; return o; },
};

// called by the Game for each unit of the player's starting force in a campaign battle
function applyCampaignRecord(u, rec) {
  if (!rec) return; u.rec = rec;
  if (rec.name) u.name = rec.name;
  if (rec.bn) { u.bn = { ...rec.bn }; }
  if (u.kind === 'veh') { u.kills = rec.kills || 0; return; }
  u.soldiers.forEach((s, i) => s.slot = i);
  if (!rec.men) return; // a newly raised unit: everyone in it is new
  const keep = [];
  u.soldiers.forEach((s, i) => {
    const m = rec.men[i]; if (!m) return; // an empty place in the squad: losses not yet replaced
    keep.push(s); if (m.fresh) return;
    Object.assign(s.p, m.p); s.p.died = null; s.rec = m;
    if (m.kit) { s.kit = m.kit; s.col = m.kit.col; s.helmet = m.kit.helm; }
    // men who have lived through a few battles keep their heads better
    s.courage = clamp((m.courage || s.courage) + Math.min(0.3, (m.battles || 0) * 0.07), 0.5, 2.1); s.fit = m.fit || s.fit; s.react = m.react || s.react; s.kneeler = m.kneeler ?? s.kneeler;
    if ((m.battles || 0) >= 2 && !s.p.traits.some(t => t[0] === 'Veteran')) s.p.traits.push(['Veteran', `Has fought in ${m.battles} battles in the valley.`]);
  });
  u.soldiers = keep;
  if (!keep.length) u.alive = false;
}

// ---------- the campaign page in the main menu: start a campaign, or the headquarters between battles ----------
function renderCampaignPage(menu) {
  const el = $('camp'), E = esc, d = Campaign.data || Campaign.load();
  if (!d) {
    const f0 = menu.ui.choice.faction;
    el.innerHTML = `<p class="lede">Seven battles from the harvest of October 1991 to the winter line in December. Every soldier who survives a battle comes back for the next one with his name, his kills and his scars; the dead go on the memorial roll. Between battles you spend supplies to replace losses and raise new units. How you fight, and what you do to the villages, earns or costs you supplies.</p>
      <div class="facs"><button class="fac ${f0 === 'FNA' ? 'on' : ''}" data-cfac="FNA"><b>Federal People's Army</b><p>Conscripts, heavy armour, deep artillery.</p></button><button class="fac ${f0 === 'KTO' ? 'on' : ''}" data-cfac="KTO"><b>Kostrava Territorial Defence</b><p>Reservists and volunteers who know the ground.</p></button></div>
      <div class="ogrid"><label class="cap">Opposition<span class="seg"><button data-cdiff="0">Recruit</button><button data-cdiff="1" class="on">Regular</button><button data-cdiff="2">Veteran</button></span></label></div>
      <div class="gorow"><button id="cbegin" class="chip" style="min-height:44px;padding:8px 26px">Begin the campaign</button></div>`;
    let fac = f0, diff = 1;
    el.querySelectorAll('[data-cfac]').forEach(b => b.addEventListener('click', () => { fac = b.dataset.cfac; el.querySelectorAll('[data-cfac]').forEach(x => x.classList.toggle('on', x === b)); }));
    el.querySelectorAll('[data-cdiff]').forEach(b => b.addEventListener('click', () => { diff = +b.dataset.cdiff; el.querySelectorAll('[data-cdiff]').forEach(x => x.classList.toggle('on', x === b)); }));
    $('cbegin').addEventListener('click', () => { Campaign.begin(fac, diff); renderCampaignPage(menu); });
    return;
  }
  if (!d.roster.length) { d.roster = [Campaign.fresh(d.faction === 'FNA' ? 'fna_rifle' : 'kto_militia'), Campaign.fresh(d.faction === 'FNA' ? 'fna_rifle' : 'kto_militia')]; Campaign.save(); }
  const b = Campaign.battle(), last = d.results[d.results.length - 1], F = FACTIONS[d.faction];
  const wx = { clear: 'Clear', rain: 'Rain', fog: 'Fog', snow: 'Snow' }[b.weather], hr = { morning: 'Morning', noon: 'Afternoon', dusk: 'Dusk', night: 'Night' }[b.hour];
  const prog = CAMPAIGN.map((c, i) => `<i class="${i < d.idx ? 'w' : i === d.idx && !d.over ? 'n' : ''}" title="${E(c.name)}"></i>`).join('');
  let h = `<p class="lede sm">${E(F.name)} · ${['Recruit', 'Regular', 'Veteran'][d.diff]} opposition · battle ${Math.min(d.idx + 1, CAMPAIGN.length)} of ${CAMPAIGN.length}</p><div class="cprog">${prog}</div>`;
  if (last) h += `<p class="note">Last battle, ${E(last.name)}: <b>${last.win ? 'victory' : 'defeat'}</b>. ${last.lost} men killed, ${last.saved} wounded saved, ${last.kills} enemy killed, conduct ${last.conduct}${last.civ ? `, ${last.civ} civilians killed by your forces` : ''}. +${last.gain} supplies.${last.win ? '' : ' The battle must be fought again.'}</p>`;
  if (d.over) h += `<div class="cbat"><span class="cd">December 1991</span><h3>The valley is yours</h3><p>The ceasefire line runs where your men stopped. ${d.memorial.length} of them are on the roll below.</p></div>`;
  else h += `<div class="cbat"><span class="cd">${E(b.date)}</span><h3>${E(b.name)}</h3><p>${E(b.brief)}</p><span class="ct">${hr} · ${wx} · ${{ small: 'Patrol', std: 'Company', large: 'Battalion' }[b.size]} action</span><span class="ct">Enemy strength ×${b.ek.toFixed(2)}</span></div>`;
  h += `<div class="fhead"><span class="cap">Your company</span><span class="csup">${d.supply}<i>supplies</i></span></div><div class="croster">`;
  d.roster.forEach((r, i) => {
    const u = UNITS[r.type]; if (!u) return;
    const miss = Campaign.missing(r), slots = u.kind === 'squad' ? (r.men || u.men.map(() => ({ fresh: true }))) : null;
    const vets = slots ? slots.filter(m => m && (m.battles || 0) >= 2).length : 0, kills = slots ? slots.reduce((a, m) => a + (m && m.p ? m.p.kills || 0 : 0), 0) : r.kills || 0;
    h += `<div class="cru"><span class="ico ico-${u.icon}"></span><span class="fn">${E(r.name || u.name)}<i>${u.kind === 'squad' ? `${slots.filter(Boolean).length}/${u.men.length} men${vets ? ` · ${vets} veteran${vets > 1 ? 's' : ''}` : ''}` : (r.battles ? `${r.battles} battle${r.battles > 1 ? 's' : ''}` : 'new')}${kills ? ` · ${kills} kills` : ''}</i></span>
      <span>${miss ? `<button class="chip" data-crep="${i}" ${d.supply < miss * CAMP_MAN ? 'disabled' : ''}>Replace ${miss} · ${miss * CAMP_MAN}</button>` : ''}<button class="chip" data-cdis="${i}" title="Disband">✕</button></span>
      ${slots ? `<span class="men">${slots.map(m => `<s class="${!m ? 'e' : (m.battles || 0) >= 2 ? 'v' : ''}" title="${m && m.p ? E(`${m.p.rank} ${m.p.first} ${m.p.last}, ${m.battles} battle${m.battles > 1 ? 's' : ''}${m.p.kills ? `, ${m.p.kills} kills` : ''}${m.wia ? ', wounded in action' : ''}`) : m ? 'Replacement' : 'Empty place'}"></s>`).join('')}</span>` : ''}</div>`;
  });
  h += `</div><span class="cap">Raise a new unit</span><div class="craise">${ROSTER[d.faction].map(k => { const u = UNITS[k]; return `<button class="chip" data-craise="${k}" ${d.supply < u.cost || d.roster.length >= 14 ? 'disabled' : ''}><span class="ico ico-${u.icon}"></span>${E(u.name)} · ${u.cost}</button>`; }).join('')}</div>`;
  h += `<div class="gorow">${d.over ? '' : '<button id="cfight">Into battle</button>'}<button class="chip" id="cmemt">Memorial roll (${d.memorial.length})</button><button class="chip danger" id="cquit">Abandon campaign</button></div>`;
  h += `<div class="cmem" id="cmem" hidden>${d.memorial.length ? d.memorial.slice().reverse().map(m => `<div><b>${E(m.n)}</b> (${m.age})<i>${E(m.unit)} · ${E(m.battle)}, ${E(m.date)} · ${E(m.cause)}</i></div>`).join('') : '<div>No one yet.</div>'}</div>`;
  el.innerHTML = h;
  const re = () => renderCampaignPage(menu);
  el.querySelectorAll('[data-crep]').forEach(x => x.addEventListener('click', () => { Campaign.replace(d.roster[+x.dataset.crep]); re(); }));
  el.querySelectorAll('[data-cdis]').forEach(x => x.addEventListener('click', () => { const r = d.roster[+x.dataset.cdis]; if (confirm(`Disband ${r.name || UNITS[r.type].name}?`)) { Campaign.disband(r); re(); } }));
  el.querySelectorAll('[data-craise]').forEach(x => x.addEventListener('click', () => { Campaign.raise(x.dataset.craise); re(); }));
  $('cmemt').addEventListener('click', () => { $('cmem').hidden = !$('cmem').hidden; });
  $('cquit').addEventListener('click', () => { if (confirm('Abandon this campaign? Your company and its record will be lost.')) { Campaign.clear(); re(); } });
  if ($('cfight')) $('cfight').addEventListener('click', () => menu.ui.start(Campaign.opts()));
}
