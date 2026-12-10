'use strict';
// ---------- main menu: skirmish setup, barracks (squad kit and custom squads), field manual, settings ----------

// what each weapon is worth when costing a custom squad, and which arms each side could field in 1991
const ARM_VALUE = { m70: 20, m59: 15, m48: 17, m57: 6, m72: 34, m84: 44, m53: 42, m76: 46 };
const AT_VALUE = { zolja: 16, rpg7: 30, osa: 62 };
const ARMS_OK = {
  FNA: { w: ['m70', 'm59', 'm72', 'm84', 'm76', 'm57'], at: ['', 'zolja', 'osa'] },
  KTO: { w: ['m70', 'm59', 'm48', 'm72', 'm53', 'm84', 'm76', 'm57'], at: ['', 'zolja', 'rpg7', 'osa'] },
};
const RIFLE_OK = { FNA: ['m70ab2', 'm70b1'], KTO: ['mixed', 'm70b1', 'm70ab2', 'akm'] };
const PACK_OK = ['mixed', 'none', 'm77', 'bag'];
const roleFor = (w, at, i, f) => i === 0 ? 'Squad leader' : at === 'osa' ? 'AT gunner' : at === 'rpg7' ? 'Grenadier' : (w === 'm72' || w === 'm84' || w === 'm53') ? 'Machine gunner' : w === 'm76' ? (f === 'KTO' ? 'Marksman' : 'Sniper') : 'Rifleman';

function loadJSON(k, d) { try { const v = JSON.parse(localStorage.getItem('fl91.' + k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem('fl91.' + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } }

// barracks data is applied to the unit tables before every battle
const Barracks = {
  data: null,
  load() { this.data = loadJSON('barracks', { kits: {}, names: {}, custom: [] }); this.data.kits ||= {}; this.data.names ||= {}; this.data.custom ||= []; return this.data; },
  save() { saveJSON('barracks', this.data); this.apply(); },
  squadCost(men) { let v = 10; for (const m of men) v += (ARM_VALUE[m.w] || 18) + (AT_VALUE[m.at] || 0); return Math.max(60, Math.round(v * 0.75 / 5) * 5); },
  apply() {
    const d = this.data || this.load();
    for (const k in UNITS) { const u = UNITS[k]; if (u.kind !== 'squad' || k.startsWith('cus_')) continue; if (!('kit0' in u)) { u.kit0 = u.kit || null; u.name0 = u.name; } u.kit = d.kits[k] || u.kit0; u.name = d.names[k] || u.name0; }
    for (const f of ['FNA', 'KTO']) ROSTER[f] = ROSTER[f].filter(k => !k.startsWith('cus_'));
    for (const k of Object.keys(UNITS)) if (k.startsWith('cus_')) delete UNITS[k];
    for (const c of d.custom) {
      const base = UNITS[c.base]; if (!base) continue;
      const men = c.men.map((m, i) => S(roleFor(m.w, m.at, i, c.f), m.w, m.at || undefined));
      UNITS[c.id] = { ...base, kit0: undefined, name0: undefined, name: c.name, men, kit: c.kit || null, cost: Math.max(60, Math.round(base.cost * this.squadCost(c.men) / this.squadCost(base.men.map(m => ({ w: m.w === 'm69' ? 'm70' : m.w, at: m.at }))) / 5) * 5), cd: Math.max(15, base.cd || 20), icon: men.some(m => m.at === 'osa' || m.at === 'rpg7') ? 'at' : men.some(m => m.role === 'Machine gunner') ? (men.length <= 4 ? 'mg' : 'inf') : base.icon, desc: `Custom squad: ${c.men.length} men. ` + men.map(m => (WEAPONS[m.w] || {}).name + (m.at ? ' + ' + WEAPONS[m.at].name : '')).filter((v, i, a) => a.indexOf(v) === i).join(', ') + '.', custom: true };
      const R = ROSTER[c.f], at = R.findIndex(k => UNITS[k].kind === 'veh'); R.splice(at < 0 ? R.length : at, 0, c.id);
    }
  },
};

class Menu {
  constructor(ui) {
    this.ui = ui; Barracks.load(); Barracks.apply();
    this.opts = { size: loadPref('size') || 'std', ins: loadPref('ins') || 'line', hour: loadPref('hour') || 'noon', wx: loadPref('wx') || 'clear', force: loadPref('forcemode') || 'default' };
    this.bfac = 'FNA'; this.bsel = null; this.mt = 'basics';
    this.bindNav(); this.bindSkirmish(); this.bindSettings(); this.renderForce(); this.renderBarracks(); this.renderManual();
  }
  page(p) {
    document.querySelectorAll('.mb[data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === p));
    document.querySelectorAll('.mpage').forEach(s => s.hidden = s.dataset.page !== p);
    document.querySelector('.mshell').dataset.page = p; this.pageNow = p;
    if (p === 'barracks') this.renderBarracks(); if (p === 'skirmish') this.renderForce(); if (p === 'campaign') renderCampaignPage(this); if (p === 'link') renderLinkPage(this);
    const m = document.querySelector('.mpages'); if (m) m.scrollTop = 0;
  }
  bindNav() {
    document.querySelectorAll('.mb[data-page]').forEach(b => b.addEventListener('click', () => this.page(b.dataset.page)));
    document.querySelectorAll('.mback').forEach(b => b.addEventListener('click', () => this.page('skirmish')));
  }
  seg(attr, val, cb) {
    const all = document.querySelectorAll(`[data-${attr}]`);
    all.forEach(b => { b.classList.toggle('on', b.dataset[attr] === String(val)); b.addEventListener('click', () => { all.forEach(x => x.classList.toggle('on', x.dataset[attr] === b.dataset[attr])); cb(b.dataset[attr]); }); });
  }
  bindSkirmish() {
    this.seg('size', this.opts.size, v => { this.opts.size = v; savePref('size', v); this.renderForce(); });
    this.seg('ins', this.opts.ins, v => { this.opts.ins = v; savePref('ins', v); this.insNote(); });
    this.seg('hour', this.opts.hour, v => { this.opts.hour = v; savePref('hour', v); });
    this.seg('wx', this.opts.wx, v => { this.opts.wx = v; savePref('wx', v); });
    this.seg('force', this.opts.force, v => { this.opts.force = v; savePref('forcemode', v); this.renderForce(); });
    document.querySelectorAll('[data-fac]').forEach(b => b.addEventListener('click', () => this.renderForce()));
    $('dice').addEventListener('click', () => { $('seed').value = Math.floor(Math.random() * 90000 + 10000); });
    this.insNote();
  }
  insNote() {
    $('gonote').textContent = { line: 'Your forces start in position along the western edge.', setpiece: 'You will place your forces in the blue zone before the clock starts.', advance: 'Your column marches in from the western road. +15% command points.', dawn: 'You start deep forward, hidden by the morning mist for the first 100 seconds.' }[this.opts.ins] || '';
  }
  // starting force: the standard issue, or picked unit by unit against a budget
  forceList() { const f = this.ui.choice.faction; return loadJSON('force.' + f, []).filter(k => UNITS[k] && UNITS[k].f === f); }
  renderForce() {
    const f = this.ui.choice.faction, size = this.opts.size, budget = BATTLE_SIZE[size].budget, el = $('forcelist');
    if (this.opts.force !== 'custom') {
      const L = startForce(f, size), tally = {}; L.forEach(k => tally[k] = (tally[k] || 0) + 1);
      el.innerHTML = Object.entries(tally).map(([k, n]) => `<div class="fu static"><span class="ico ico-${UNITS[k].icon}"></span><b>${n}× ${esc(UNITS[k].name)}</b></div>`).join('');
      $('fbudget').textContent = ''; return;
    }
    let L = this.forceList(); const cost = L.reduce((a, k) => a + UNITS[k].cost, 0);
    $('fbudget').innerHTML = `<b class="${cost > budget ? 'over' : ''}">${cost}</b> / ${budget} pts`;
    el.innerHTML = ROSTER[f].map(k => { const u = UNITS[k], n = L.filter(x => x === k).length;
      return `<div class="fu ${n ? 'has' : ''}"><span class="ico ico-${u.icon}"></span><span class="fn">${esc(u.name)}<i>${u.cost} pts</i></span><span class="fq"><button data-fm="${k}" aria-label="Remove">−</button><b>${n}</b><button data-fp="${k}" aria-label="Add" ${cost + u.cost > budget ? 'disabled' : ''}>+</button></span></div>`; }).join('');
    el.querySelectorAll('[data-fp]').forEach(b => b.addEventListener('click', () => { const L = this.forceList(); L.push(b.dataset.fp); saveJSON('force.' + f, L); this.renderForce(); }));
    el.querySelectorAll('[data-fm]').forEach(b => b.addEventListener('click', () => { const L = this.forceList(), i = L.lastIndexOf(b.dataset.fm); if (i >= 0) L.splice(i, 1); saveJSON('force.' + f, L); this.renderForce(); }));
  }
  battleOpts() {
    const o = { size: this.opts.size, ins: this.opts.ins, hour: this.opts.hour, weather: this.opts.wx === 'random' ? pick(['clear', 'clear', 'rain', 'fog', 'snow']) : this.opts.wx };
    if (this.opts.force === 'custom') { const L = this.forceList(), b = BATTLE_SIZE[o.size].budget; let c = 0; o.force = L.filter(k => (c += UNITS[k].cost) <= b); if (!o.force.length) o.force = null; }
    return o;
  }
  // ---------- settings ----------
  bindSettings() {
    const P = (k, d) => loadPref(k) ?? d;
    this.seg('rs', P('rs', 'auto'), v => savePref('rs', v));
    this.seg('fps', P('fps', '60'), v => savePref('fps', v));
    this.seg('shake', P('shake', '1'), v => savePref('shake', v));
    this.seg('edge', P('edge', '1'), v => savePref('edge', v));
    this.seg('sfps', P('sfps', '0'), v => { savePref('sfps', v); $('fps').hidden = v !== '1'; });
    this.seg('uis', P('uis', '1'), v => { savePref('uis', v); this.applyUIS(); });
    const vol = +P('vol', '0.5'); $('mvol').value = vol; $('vol').value = vol; this.ui.sfx.setVol(vol);
    const setV = v => { this.ui.sfx.setVol(v); savePref('vol', v); $('mvol').value = v; $('vol').value = v; };
    $('mvol').addEventListener('input', e => setV(+e.target.value)); $('vol').addEventListener('input', e => setV(+e.target.value));
    $('fps').hidden = P('sfps', '0') !== '1'; this.applyUIS();
  }
  applyUIS() { document.documentElement.style.setProperty('--uis', loadPref('uis') || '1'); }
  // ---------- barracks ----------
  squadsOf(f) { return ROSTER[f].filter(k => UNITS[k].kind === 'squad'); }
  renderBarracks() {
    const f = this.bfac, L = this.squadsOf(f);
    document.querySelectorAll('[data-bfac]').forEach(b => { b.classList.toggle('on', b.dataset.bfac === f); if (!b.bound) { b.bound = 1; b.addEventListener('click', () => { this.bfac = b.dataset.bfac; this.bsel = null; this.renderBarracks(); }); } });
    if (!this.bsel || !L.includes(this.bsel)) this.bsel = L[0];
    $('blist').innerHTML = L.map(k => { const u = UNITS[k], edited = Barracks.data.kits[k] || Barracks.data.names[k];
      return `<button class="bu ${k === this.bsel ? 'on' : ''}" data-bs="${k}"><span class="ico ico-${u.icon}"></span><span><b>${esc(u.name)}</b><i>${u.men.length} men · ${u.cost} pts${u.custom ? ' · custom' : edited ? ' · edited' : ''}</i></span></button>`; }).join('') +
      `<button class="bu new" id="bnew"><span class="ico">+</span><span><b>New squad</b><i>Start from the selected squad</i></span></button>`;
    $('blist').querySelectorAll('[data-bs]').forEach(b => b.addEventListener('click', () => { this.bsel = b.dataset.bs; this.renderBarracks(); }));
    $('bnew').addEventListener('click', () => this.newSquad());
    this.renderEditor();
  }
  newSquad() {
    const f = this.bfac, src = UNITS[this.bsel] || UNITS[this.squadsOf(f)[0]], d = Barracks.data;
    let n = 1; while (UNITS['cus_' + f.toLowerCase() + n]) n++;
    const id = 'cus_' + f.toLowerCase() + n, base = src.custom ? d.custom.find(c => c.id === this.bsel).base : this.bsel;
    d.custom.push({ id, f, base, name: (f === 'FNA' ? 'Combat Group ' : 'Volunteer Group ') + n, men: src.men.slice(0, 10).map(m => ({ w: m.w === 'm69' ? 'm70' : m.w, at: m.at || '' })), kit: src.kit ? { ...src.kit } : null });
    Barracks.save(); this.bsel = id; this.renderBarracks();
  }
  renderEditor() {
    const k = this.bsel, u = UNITS[k], f = this.bfac, d = Barracks.data, el = $('bedit'); if (!u) { el.innerHTML = ''; return; }
    const cus = u.custom ? d.custom.find(c => c.id === k) : null, kit = (cus ? cus.kit : d.kits[k]) || u.kit0 || u.kit || {}, ST = KIT_SQUAD_STYLES[f];
    const opt = (list, cur, names) => list.map(v => `<option value="${v}" ${v === (cur || list[0]) ? 'selected' : ''}>${esc(v === 'mixed' ? 'Mixed (as issued)' : names[v] ? names[v].name || names[v] : v)}</option>`).join('');
    const camoL = ST.camo, headL = ST.head, gearL = ST.gear;
    const rifleN = { m70ab2: 'M70AB2, underfolding stock', m70b1: 'M70B1, fixed wooden stock', akm: 'AKM-pattern import' };
    const packL = f === 'FNA' ? ['mixed', 'm77', 'bag', 'none'] : PACK_OK;
    let h = `<div class="bhead"><input id="bname" value="${esc(u.name)}" maxlength="28" aria-label="Squad name"><span class="cap">${u.cost} pts · ${u.men.length} men</span></div>
      <div class="bpics" id="bpics"></div>
      <div class="bgrid">
        <label class="cap">Uniform<select data-bk="camo">${opt(camoL, kit.camo, CAMO)}</select></label>
        <label class="cap">Headgear<select data-bk="head">${opt(headL, kit.head, HEADGEAR)}</select></label>
        <label class="cap">Webbing<select data-bk="gear">${opt(gearL, kit.gear, GEAR)}</select></label>
        <label class="cap">Pack<select data-bk="pack">${opt(packL, kit.pack, PACKS)}</select></label>
        <label class="cap">Rifle<select data-bk="rifle">${opt(RIFLE_OK[f], kit.rifle, rifleN)}</select></label>
      </div><p class="bnote" id="bnote"></p>`;
    if (cus) {
      const A = ARMS_OK[f];
      h += `<h4 class="cap">Men</h4><div class="bmen">${cus.men.map((m, i) => `<div class="bm"><span class="br">${esc(roleFor(m.w, m.at, i, f))}</span><select data-mw="${i}">${A.w.map(w => `<option value="${w}" ${w === m.w ? 'selected' : ''}>${esc(WEAPONS[w].name)}</option>`).join('')}</select><select data-ma="${i}">${A.at.map(a => `<option value="${a}" ${a === (m.at || '') ? 'selected' : ''}>${a ? esc(WEAPONS[a].name) : 'No launcher'}</option>`).join('')}</select><button data-mx="${i}" aria-label="Remove man" ${cus.men.length <= 2 ? 'disabled' : ''}>✕</button></div>`).join('')}</div>
        <div class="brow"><button class="chip" id="badd" ${cus.men.length >= 10 ? 'disabled' : ''}>Add a man</button><button class="chip danger" id="bdel">Disband squad</button></div>`;
    } else h += `<div class="brow"><span class="note">${esc(u.desc)}</span><button class="chip" id="breset">Reset to issue</button></div>`;
    el.innerHTML = h;
    const write = (key, v) => { const tgt = cus || d; if (cus) { cus.kit = { ...(cus.kit || {}), [key]: v }; } else { d.kits[k] = { ...(d.kits[k] || u.kit0 || {}), [key]: v }; } Barracks.save(); this.drawPics(); this.kitNote(); };
    el.querySelectorAll('[data-bk]').forEach(s => s.addEventListener('change', () => write(s.dataset.bk, s.value)));
    $('bname').addEventListener('change', e => { const v = e.target.value.trim().slice(0, 28); if (cus) cus.name = v || cus.name; else if (v && v !== u.name0) d.names[k] = v; else delete d.names[k]; Barracks.save(); this.renderBarracks(); });
    if (cus) {
      const re = () => { Barracks.save(); this.renderBarracks(); };
      el.querySelectorAll('[data-mw]').forEach(s => s.addEventListener('change', () => { cus.men[+s.dataset.mw].w = s.value; re(); }));
      el.querySelectorAll('[data-ma]').forEach(s => s.addEventListener('change', () => { cus.men[+s.dataset.ma].at = s.value; re(); }));
      el.querySelectorAll('[data-mx]').forEach(b => b.addEventListener('click', () => { cus.men.splice(+b.dataset.mx, 1); re(); }));
      $('badd').addEventListener('click', () => { cus.men.push({ w: 'm70', at: '' }); re(); });
      $('bdel').addEventListener('click', () => { if (!confirm(`Disband ${cus.name}?`)) return; d.custom = d.custom.filter(c => c !== cus); this.bsel = null; re(); });
    } else $('breset').addEventListener('click', () => { delete d.kits[k]; delete d.names[k]; Barracks.save(); this.renderBarracks(); });
    this.drawPics(); this.kitNote();
  }
  kitNote() {
    const sel = n => { const e = document.querySelector(`[data-bk="${n}"]`); return e && e.value; };
    const parts = [CAMO[sel('camo')], HEADGEAR[sel('head')], GEAR[sel('gear')]].filter(Boolean).map(x => `<b>${esc(x.name)}.</b> ${esc(x.note || '')}`);
    $('bnote').innerHTML = parts.join(' ') || 'Mixed: every man wears what he could find, weighted the way Territorial Defence units really looked.';
  }
  drawPics() {
    const k = this.bsel, u = UNITS[k], f = this.bfac, box = $('bpics'); if (!u || !box) return;
    box.innerHTML = '';
    u.men.slice(0, 5).forEach((m, i) => {
      const s = { id: 900 + i + (k.length * 13), role: m.role, squad: { faction: f }, alive: true, wk: m.w, atKey: m.at || null };
      s.p = makeProfile(s, 7 + i); s.kit = makeKit(f, u.kit, s); s.col = s.kit.col; s.helmet = s.kit.helm;
      const c = document.createElement('canvas'); c.width = 120; c.height = 150; drawPortrait(c, s);
      const w = document.createElement('div'); w.className = 'bpic'; w.appendChild(c);
      const cap = document.createElement('span'); cap.textContent = m.role; w.appendChild(cap); box.appendChild(w);
    });
  }
  // ---------- field manual ----------
  renderManual() {
    document.querySelectorAll('[data-mt]').forEach(b => { b.classList.toggle('on', b.dataset.mt === this.mt); if (!b.bound) { b.bound = 1; b.addEventListener('click', () => { this.mt = b.dataset.mt; this.renderManual(); }); } });
    const el = $('mtext'), E = esc;
    if (this.mt === 'basics') el.innerHTML = [...document.querySelectorAll('#help .sbox > p')].map(p => p.outerHTML).join('');
    else if (this.mt === 'controls') el.innerHTML = `<h4 class="cap">Mouse and keyboard</h4>${document.querySelector('.mkeys').outerHTML.replace('keys mkeys', 'keys')}<h4 class="cap">Touch</h4>${document.querySelector('.tkeys').outerHTML.replace('keys tkeys', 'keys')}`;
    else if (this.mt === 'pointman') el.innerHTML = POINTMAN_HELP;
    else if (this.mt === 'craft') el.innerHTML = CRAFT_HELP;
    else if (this.mt === 'kit') {
      const sw = c => `<span class="sw">${c.sw.map(x => `<i style="background:${x}"></i>`).join('')}</span>`;
      el.innerHTML = `<p>Uniforms, helmets and gear are modelled on what each side actually wore in the autumn of 1991. Federal units were uniform; Territorial Defence and volunteer units were not.</p>
        <h4 class="cap">Uniforms</h4><dl class="kdl">${Object.values(CAMO).map(c => `<dt>${sw(c)}${E(c.name)}</dt><dd>${E(c.note)}</dd>`).join('')}</dl>
        <h4 class="cap">Headgear</h4><dl class="kdl">${Object.values(HEADGEAR).map(c => `<dt>${E(c.name)}</dt><dd>${E(c.note)}</dd>`).join('')}</dl>
        <h4 class="cap">Load-bearing gear</h4><dl class="kdl">${Object.values(GEAR).map(c => `<dt>${E(c.name)}</dt><dd>${E(c.note)}</dd>`).join('')}${Object.values(PACKS).filter(p => p.note).map(c => `<dt>${E(c.name)}</dt><dd>${E(c.note)}</dd>`).join('')}</dl>`;
    } else if (this.mt === 'arms') {
      const keys = ['m70', 'm59', 'm48', 'm72', 'm84', 'm53', 'm76', 'm57', 'zolja', 'rpg7', 'osa', 'm69'];
      el.innerHTML = `<p>Small arms and support weapons. Ranges are effective ranges in the game.</p><dl class="kdl">${keys.map(k => { const w = WEAPONS[k]; return `<dt>${E(w.name)}</dt><dd>${E(ARMS_NOTE[k] || '')} <span class="note">${w.range} m${w.pen ? ' · penetration ' + w.pen + ' mm' : ''}</span></dd>`; }).join('')}</dl>`;
    }
  }
}
const CRAFT_HELP = `
<h4 class="cap">Night and weather</h4>
<p>At night your men see little beyond a hundred metres. In a firefight squad leaders send up flares, and burning wrecks light the ground around them. Call illumination rounds from Fire support to turn a patch of night into day for half a minute. Rain turns the fields to mud and slows everything off the roads. Fog shortens sight to a few dozen metres. Snow slows the march and covers the valley. Rain and snow ground helicopters; fog grounds all aircraft.</p>
<h4 class="cap">Ammunition and supply</h4>
<p>Every man carries a set number of rounds, two grenades and his rockets; every gun has its shells. The squad panel shows the ammunition left. A squad that runs low fires slowly, and a squad that runs dry stops firing. Supply trucks rearm squads within 40 metres and vehicles within 30 once they stop. A truck that runs empty refills at your start line, and units resting near the start line slowly rearm on their own.</p>
<h4 class="cap">Wounded and medics</h4>
<p>Not every man who falls is dead. A man hit in the arm or leg, or in the body if he is lucky, lies wounded and bleeds out over a minute or two. Squads of five or more carry a medic, who runs out to the nearest wounded man and patches him up for the aid post. Every squad also looks after its own: if no medic is coming, one of his mates goes to him. A man lying in the open is first dragged into cover, then treated. A mate's field dressing saves him about half the time; otherwise it stops the bleeding for another minute or so while a medic gets there. A saved man does not count against your reserves, and in a campaign he comes back for the next battle.</p>
<h4 class="cap">Buildings</h4>
<p>Order a squad onto a house and the men go in through the front door and take the windows on the walls facing the enemy. The house opens up so you can see them inside. Walls stop rifle fire, but shells and tank guns bring houses down on the men inside. Playing Point Man, you can only enter or leave a house through its door.</p>
<h4 class="cap">Firing on a position</h4>
<p>You don't have to see the enemy to shoot at him. Select a squad, tank or mortar, press Attack (<kbd>X</kbd>, or the Attack button) and click open ground, a tree line or a house. Riflemen put aimed single shots into it, machine guns fire bursts, tanks and cannon fire their main guns, and mortars drop bombs on it. A dashed orange ring marks the spot. Men hiding there get pinned down and some are hit. The fire keeps up for a minute or until you give a new order. It costs ammunition, so use it to cover a move or to clear a wood you think is held.</p>
<h4 class="cap">Close up</h4>
<p>Zoom right down to a few metres off the ground to see the fighting at a man's height. Press <kbd>C</kbd> or the <b>Follow</b> button with a squad or vehicle selected and the camera follows it, trailing behind the squad leader or the hull. <kbd>Q</kbd><kbd>E</kbd> turn the view; panning drops the follow.</p>
<h4 class="cap">Wounds</h4>
<p>Gunshot wounds show where the round went in and bleed through the uniform, fresh red at the hole and darkening as it spreads. Heavy machine guns, autocannon and shells can take off a limb or a head. Bodies lie where they fall and the ground around them darkens.</p>
<h4 class="cap">The men</h4>
<p>No two soldiers look alike. Each man's face, height and build come from his own record: skin and hair colour, grey at the temples on the older reservists, a moustache or a beard or three days' stubble, glasses, a belly on the farmers, rolled sleeves. Uniforms are worn and faded differently, and the camouflage print never falls the same way on two men. Federal conscripts still mostly wear the same issue grey-olive, but caps, packs and webbing vary; Territorial Defence men wore whatever they owned.</p>
<h4 class="cap">The valley in 1991</h4>
<p>Every village has its sign at the roadside in both alphabets. Half the houses were never rendered: orange clay block and grey concrete, rebar left standing on the roof for the next floor, plastic sheeting where the windows should be, and a TV aerial on every other chimney. In the yards stand what people drove: Yugos, Fićas, Stojadins and saloons, a white factory minibus, and the family tractor.</p>
<h4 class="cap">Driving and flying</h4>
<p>Select one of your vehicles and press <kbd>V</kbd> (or the <b>Drive</b> button) to take the controls. On foot as Point Man, walk up to one of your vehicles and press <kbd>E</kbd> or tap <b>Get in</b>; <kbd>E</kbd> or <b>Get out</b> puts you back on your feet beside it. <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> drive, the mouse turns the turret, left button fires the main gun and <kbd>Space</kbd> the machine gun, right button looks through the gunner's sight (the mouse wheel zooms it), <kbd>Tab</kbd> switches weapon, <kbd>V</kbd> or <kbd>Esc</kbd> hands it back to its crew. When you have an aircraft over the field, the <b>Fly</b> button puts you in its seat: <kbd>W</kbd><kbd>S</kbd> throttle, <kbd>A</kbd><kbd>D</kbd> bank, <kbd>E</kbd> or <kbd>Space</kbd> climb, <kbd>Q</kbd> or <kbd>Shift</kbd> descend, left button fires, <kbd>G</kbd> drops bombs, fires a guided missile, lands a lift helicopter or sends the paratroopers out. Aircraft have the fuel they had on call; when it runs out the pilot heads home. Solo play only.</p>
<h4 class="cap">The ground</h4>
<p>Every battle is fought over new country. The map number on the Skirmish page changes after each battle; the land drawn from it decides whether a river runs through, how hilly and wooded it is, where the roads go, and where the villages and hilltops worth holding lie. Type a number to fight over a map again, or share it with a friend for a linked battle.</p>
<h4 class="cap">Rounds in flight</h4>
<p>Every round is fired on its own, at the gun's real rate of fire, and flies at its real muzzle velocity: about 715 m/s from an M70, 825 from an M84, 1,000 from a 30mm. At 400 metres a rifle bullet takes over half a second to arrive, so a man can still drop or step into a ditch before it lands. Close in, a rifleman fires short bursts and the later rounds climb off the mark. Further out he fires single aimed shots. Machine gunners hold the trigger for long strings.</p>
<p>Only one round in four or five is a tracer, and it burns red-orange. Most of what is fired at you can't be seen. A miss carries on until the ground, a wall or a bank stops it: dirt jumps in soil, sparks and dust fly off stone and road, water spouts, and splinters come off trees. Tracers sometimes glance off hard ground and climb away. Every shot leaves a grey puff that hangs and drifts with the wind, and a machine gun firing long bursts builds a haze over its position.</p>
<h4 class="cap">Spotting</h4>
<p>Every man watches for himself, so a squad sees whatever any one of its men can see. A man in a wood or a wheat field is hard to spot until he moves or fires; once he opens fire, the man he is shooting at sees the flash and gives his position away. Enemies your men have spotted show through trees and walls in red, the way your own men show in blue. Both sides play by exactly the same rules: the side that keeps still in cover sees the other first, so move through open ground at a run and let one squad watch while another moves.</p>
<h4 class="cap">Enemy artillery</h4>
<p>When your men see the enemy spotting a target, or are close enough to hear the guns register, a red circle marks where the shells will fall, with a countdown until the first rounds land. Squads standing in the open pull back out of the circle on their own and return to their orders once the barrage lifts. Men in a house or a trench stay where they are and take their chances. Lying down or crouching cuts the damage from a near miss, so a pinned squad suffers less than one caught walking. The enemy pulls back out of your barrages the same way, so fire on men who are dug in, pinned down, or cannot get away.</p>
<h4 class="cap">Engineers</h4>
<p>Select engineers and press M to lay a minefield of six mines (anti-tank and anti-personnel), T to dig a fire trench facing the enemy, or B and pick a bridge to blow it. Mines arm after a few seconds and stay hidden from the enemy. A trench gives any squad that settles in it cover from the front and the flanks. A blown bridge is gone for both sides.</p>
<h4 class="cap">Civilians</h4>
<p>The villages are still lived in. People shelter at home until the fighting comes close, then run for the edge of the map, families by car if they have one. Every civilian your men kill costs ${CIV_PENALTY} command points and shakes nearby squads. Wrecked villages also pay less: a flag earns more while its houses stand. The end screen judges your conduct.</p>
<h4 class="cap">Campaign</h4>
<p>Seven battles through the autumn of 1991 into the first winter. Your company carries on from battle to battle: survivors grow steadier, the wounded your medics saved return, and the dead go on the memorial. Between battles, spend supplies to replace losses or raise new units. Win to move the front forward; lose and the battle must be fought again.</p>
<h4 class="cap">Two players</h4>
<p>One player hosts and takes the west side with their Skirmish settings; the other joins and takes the east. The host sends an invitation code by any chat app, the other player pastes it and sends back a reply code, and the two devices then connect directly with no server between them. Both machines run the same battle from the same orders, so it stays fair; there is no pause, speed-up or Point Man while linked. Some office and campus networks block direct links.</p>
<h4 class="cap">Replays</h4>
<p>After any battle, Watch replay plays it again from the start with everything revealed. The timeline along the bottom marks the battle log: blue for your side, red for the enemy. Hover to read an entry and click to jump there. Change speed with 1× to 8×.</p>`;
const ARMS_NOTE = {
  m70: 'Zastava M70, the Yugoslav Kalashnikov in 7.62×39. The AB2 has an underfolding stock; the B1 a fixed wooden one. The standard rifle of both sides.',
  m59: 'M59/66 SKS-pattern carbine with a folding bayonet and a spigot on the muzzle for rifle grenades. Common in Territorial Defence armouries.',
  m48: 'Yugoslav M48 Mauser bolt-action rifle in 7.92 mm, issued to second-line reservists from old stocks.',
  m72: 'M72 light machine gun: an M70 with a longer, heavier barrel, a bipod and a 40-round magazine.',
  m84: 'M84, the Yugoslav licence-built PKM general purpose machine gun, fed from a 100-round belt box.',
  m53: 'M53 Šarac, the Yugoslav copy of the German MG42, in 7.92 mm. Very high rate of fire.',
  m76: 'Zastava M76 semi-automatic marksman rifle in 7.92 mm with a 4× ON-M76 scope.',
  m57: 'Zastava M57 pistol, a TT-33 copy in 7.62×25. Carried by crews and launcher gunners.',
  zolja: 'M80 Zolja: a 64 mm disposable rocket launcher in a fibreglass tube, carried slung and thrown away after one shot.',
  rpg7: 'Soviet-pattern RPG-7 reusable launcher. More common on the Territorial Defence side in 1991.',
  osa: 'M79 Osa: a 90 mm reusable launcher with an optical sight and rockets in two-round packs. The best infantry anti-tank weapon in the theatre.',
  m69: 'M69 82 mm mortar, carried in three loads by its crew.',
};
const POINTMAN_HELP = `<p><b>Point Man</b> lets you take the rifle of one soldier and fight as him. Select a squad and press <kbd>V</kbd> or the <b>Take point</b> button, or open a soldier's file and choose <b>Take his place</b>.</p>
<p><b>He is not a hero.</b> His nerve is your nerve. Under fire his aim sways and drifts, the edges of the screen close in, and near misses leave his ears ringing. Steady men and veterans hold their aim; nervous recruits shake. Keep your head down and his heart rate comes back.</p>
<p><b>His squad takes its lead from him.</b> Where he goes they go, bounding from cover to cover around him. When he fires they open up on his target. If he holds steady under fire their morale holds; if he runs, they run.</p>
<p><b>Controls.</b> The camera rides over his shoulder and your aim is the centre of the screen. PC: click the battlefield to capture the mouse, then the mouse looks and aims, <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move, left button fires, right button raises the sights (first person, scoped rifles zoom further), <kbd>Q</kbd><kbd>E</kbd> turn, <kbd>Shift</kbd> to sprint, <kbd>C</kbd> to crouch or go prone, <kbd>G</kbd> to throw a grenade, <kbd>F</kbd> to order the squad to follow or hold, <kbd>V</kbd> or <kbd>Esc</kbd> to step back to command. Phone: the left stick moves (push it all the way forward to sprint), drag anywhere on the right side to look, and the buttons fire, aim, crouch and throw. Aim lightly pulls onto an enemy near the crosshair.</p>
<p><b>Under fire.</b> A round passing within a few metres of his head cracks as it goes by, before you hear the shot. The nearer it passes, the more it rattles him.</p>
<p><b>Down the sights.</b> Raising the rifle puts his eye behind the rear sight: line the front post up in the notch and the round goes there. His arms hold the rifle, follow it through a magazine change, take the recoil and sway with his breathing and his nerve, so the sights only sit still when he does. Sprinting he carries the rifle low across his chest. Through a telescopic sight you see the reticle; the mouse wheel, <kbd>+</kbd><kbd>-</kbd> or the on-screen buttons zoom it from 4× to 24×.</p>
<p><b>Only what he sees.</b> In Point Man there are no markers, labels or score on the screen: the battle is what is in front of him. His name shows for a few seconds when you take over, and the rounds left show briefly when something changes, a reload or a magazine running low. His squad calls out what they see and hear: incoming shells, contacts and which way, a man hit, the last magazine, in their own language with the English underneath. Houses near you with soldiers inside open up so you can see the men at the windows and shoot back.</p>
<p><b>Inside a house</b> he sees it as it is: walls to the ceiling, the windows his squad fights from, the doorway he came in by. The view goes to his own eyes indoors so the camera never ends up outside the walls. Press <kbd>Z</kbd> to play in first person everywhere.</p>
<p><b>When he falls</b> the view goes down with him, then lifts out of him and looks down at where he lies. The medical service's report is typed up beside the body: a front-and-back chart of every wound, numbered where it went in, with the exit where a round went through, the calibre and weapon, the range, which way it came from, and the one that killed him. The battle waits while you read it. Then take over the next man in the squad, or go back to command.</p>`;

// ---------- the menu as a tape of autumn 1991: the camcorder clock runs, the local radio reads the news ----------
const RADIO_NEWS = [
  ['Vijesti u šest: kolone prelaze most kod Lipe', 'Six o\'clock news: columns are crossing the bridge at Lipa'],
  ['Struje nema u Dobrovcu i okolnim selima od jutros', 'Dobrovac and the villages around it have had no power since this morning'],
  ['Škole zatvorene do daljnjeg', 'Schools closed until further notice'],
  ['Apel: dobrovoljni davaoci krvi neka se jave Domu zdravlja', 'Appeal: blood donors, please report to the health centre'],
  ['Hljeb od ponedjeljka samo na bonove', 'Bread by ration coupon only from Monday'],
  ['Primirje potpisano prošle sedmice se ne poštuje', 'The ceasefire signed last week is not holding'],
  ['Red za benzin ispred pumpe u Podgradu dug dva kilometra', 'The petrol queue at the Podgrad pump is two kilometres long'],
  ['Dinar pao još dvadeset posto', 'The dinar has fallen another twenty per cent'],
  ['Telefonske veze s glavnim gradom prekinute', 'Telephone lines to the capital are cut'],
  ['Traži se: crveni Fićo, registracija KV 112-48, nestao kod Brezovice', 'Missing: a red Fićo, plates KV 112-48, last seen near Brezovica'],
  ['Javljaju se roditelji vojnika na redovnom odsluženju roka', 'Parents of conscripts serving their term are asking for news'],
  ['Na našem programu do ponoći: narodna i zabavna muzika', 'On our programme until midnight: folk and pop music'],
  ['Zamračenje od 20 sati. Ne palite svjetla', 'Blackout from 20:00. Keep your lights off'],
  ['Izbjeglice iz Kosmača smještene u sportskoj dvorani', 'Refugees from Kosmač are housed in the sports hall'],
];
(function vhsMenu() {
  const rt = document.getElementById('rtext'), tc = document.getElementById('vhstc'); if (!rt || !tc) return;
  const E = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const r = RADIO_NEWS.slice().sort(() => Math.random() - 0.5);
  rt.innerHTML = r.map(([a, b]) => `${E(a)} <em>· ${E(b)}</em>`).join('<i>✦</i>');
  let t = 6 * 3600 + 12 * 60 + Math.floor(Math.random() * 40);
  const pad = n => String(n).padStart(2, '0');
  setInterval(() => { if (document.getElementById('start').hidden) return; t++; tc.textContent = `14.10.1991 ${pad(Math.floor(t / 3600) % 24)}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`; }, 1000);
})();
