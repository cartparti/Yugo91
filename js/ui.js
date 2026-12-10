'use strict';
// ---------- input, HUD, main loop ----------
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

class UI {
  constructor() {
    this.sel = new Set(); this.marks = []; this.order = null; this.artyMode = null; this.groups = {};
    this.mouse = { x: 0, y: 0 }; this.mouseIn = false; this.box = null; this.keys = {};
    this.speed = 1; this.paused = false; this.sfx = new Sfx();
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window && innerWidth < 1000;
    document.body.classList.toggle('touch', this.touch);
    // phones get the mobile preset; anyone who had a phone on an older preset is moved to it once
    if (this.touch && loadPref('gfx') && loadPref('gfx') !== 'mobile' && !loadPref('gfxm')) savePref('gfx', 'mobile');
    if (this.touch) savePref('gfxm', '1');
    this.choice = { faction: 'FNA', diff: 1, gfx: loadPref('gfx') || (this.touch ? 'mobile' : innerWidth < 900 ? 'medium' : 'high'), gore: loadPref('gore') || 'full' };
    this.bindStart();
    this.menu = new Menu(this);
    PointMan.prototype.bindButtons.call({ ui: this });
    this.bindMenus();
    this.setupInstall();
  }
  bindStart() {
    document.querySelectorAll('[data-fac]').forEach(b => b.addEventListener('click', () => { this.choice.faction = b.dataset.fac; document.querySelectorAll('[data-fac]').forEach(x => x.classList.toggle('on', x === b)); }));
    document.querySelectorAll('[data-diff]').forEach(b => b.addEventListener('click', () => { this.choice.diff = +b.dataset.diff; document.querySelectorAll('[data-diff]').forEach(x => x.classList.toggle('on', x === b)); }));
    document.querySelectorAll('[data-gfx]').forEach(b => { b.classList.toggle('on', b.dataset.gfx === this.choice.gfx); b.addEventListener('click', () => { this.choice.gfx = b.dataset.gfx; savePref('gfx', b.dataset.gfx); document.querySelectorAll('[data-gfx]').forEach(x => x.classList.toggle('on', x === b)); }); });
    $('seed').value = Math.floor(Math.random() * 90000 + 10000);
    document.querySelectorAll('[data-gore]').forEach(b => { b.classList.toggle('on', b.dataset.gore === this.choice.gore); b.addEventListener('click', () => { this.choice.gore = b.dataset.gore; savePref('gore', b.dataset.gore); document.querySelectorAll('[data-gore]').forEach(x => x.classList.toggle('on', x === b)); }); });
    $('go').addEventListener('click', () => this.start());
    $('again').addEventListener('click', () => this.quitToMenu());
    $('rematch').addEventListener('click', () => this.restart());
    $('replay').addEventListener('click', () => { const rec = this.drv && this.drv.rec; if (rec) this.startReplay(rec); });
    $('helpbtn').addEventListener('click', () => $('help').hidden = !$('help').hidden);
    $('helpclose').addEventListener('click', () => $('help').hidden = true);
  }
  start(opts) {
    $('start').hidden = true; $('loading').hidden = false;
    this.lastOpts = opts || { ...this.menu.battleOpts(), seed: parseInt($('seed').value, 10) || 1234 };
    $('ltip').textContent = pick(TIPS);
    setTimeout(() => {
      if (!this.sfx.ac) this.sfx.init();
      const seed = this.lastOpts.seed;
      if (this.touch && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      this.game = new Game({ faction: this.choice.faction, diff: this.choice.diff, seed, gfx: this.choice.gfx, gore: this.choice.gore, ...this.lastOpts });
      this.cv = $('cv');
      try { this.r = new Renderer(this.cv, this.game); }
      catch (err) { console.error(err); $('loading').hidden = true; $('glerr').hidden = false; return; }
      this.r.resize();
      if (this.choice.faction === 'KTO') { /* player always west */ }
      this.game.onSound = (k, x, y, f) => { this.sfx.play(k, x, y, this.r.cam, f); if ((k === 'bigboom' || k === 'boom') && dist(x, y, this.r.cam.x, this.r.cam.y) < 250) this.r.shake = Math.min(6, this.r.shake + (k === 'bigboom' ? 4 : 2)); };
      this.sel.clear();
      this.buildPanels();
      if (!this.bound) { this.bindInput(); this.bound = true; }
      $('loading').hidden = true; $('hud').hidden = false;
      { const wx = this.game.wx; if (wx.def.note) this.game.log(wx.def.note, -1); if (wx.night) this.game.log('Night: your men see little beyond a hundred metres. Squad leaders put up flares in a firefight; call illumination rounds from Fire support.', -1); }
      const rp = this.replayRec, lk = this.pendingLink; this.replayRec = null; this.pendingLink = null;
      this.drv = new Driver(this.game, rp ? 'replay' : this.lastOpts.pvp ? (this.game.playerTeam === 0 ? 'host' : 'guest') : 'solo', lk);
      if (this.drv.rec) this.drv.rec.opts = { faction: this.choice.faction, diff: this.choice.diff, seed, gfx: this.choice.gfx, gore: this.choice.gore, ...this.lastOpts };
      this.game.onCmdMsg = m => this.flashMsg(m);
      document.body.classList.toggle('linked', this.drv.linked); document.body.classList.toggle('replay', !!rp);
      if (rp) { this.drv.startReplay(rp); this.game.reveal = true; this.speed = 1; this.replayUI(rp); }
      if (this.drv.linked) this.setSpeed(1);
      if (!rp) this.game.log(this.drv.linked ? `Linked battle: you command the ${FACTIONS[this.game.playerFaction].short} on the ${this.me === 0 ? 'west' : 'east'} side. Hold more flags than the ${FACTIONS[this.game.aiFaction].short} to bleed their reserves.` : `Secure the ${this.game.map.layout.river ? 'villages and the river crossings' : 'villages and the high ground'}. Hold more flags than the ${FACTIONS[this.game.aiFaction].short} to bleed their reserves.`, this.me);
      $('deploy').hidden = !this.game.deploy || !!rp; this.paused = false; $('pausedtag').hidden = true; $('pause').classList.remove('on');
      if (this.me === 1) { this.r.cam.x = this.game.map.W - 160; this.r.rotate(2); this.r.yaw = this.r.yawT; }
      if (rp && this.pendingSeek) { this.seekTo = this.pendingSeek; this.pendingSeek = 0; }
      if (this.game.deploy) { this.r.cam.x = this.me === 0 ? this.game.deploy.zone * 0.5 : this.game.map.W - this.game.deploy.zone * 0.5; this.r.dist = Math.max(this.r.dist, 520); if (!rp) { this.sel = new Set(this.game.units.filter(u => u.team === this.me)); this.refreshSel(); } }
      this.last = performance.now(); this.acc = 0; this.lastPolys = null;
      if (!this.loopOn) { this.loopOn = true; requestAnimationFrame(t => this.loop(t)); }
    }, 30);
  }
  buildPanels() {
    const g = this.game, fac = g.playerFaction, F = FACTIONS[fac];
    $('facname').textContent = F.short;
    $('enname').textContent = `Opposing: ${FACTIONS[g.aiFaction].name}`;
    $('roster').innerHTML = ROSTER[fac].map(k => { const u = UNITS[k]; return `<button class="ru" data-buy="${k}" title="${esc(u.desc)}"><span class="ico ico-${u.icon}"></span><span class="rn">${esc(u.name)}</span><span class="rc">${u.cost}</span><i class="cdbar"></i></button>`; }).join('');
    $('arty').innerHTML = ARTY[fac].filter(a => !a.illum || (g.wx && g.wx.night)).map(a => `<button class="ru art" data-arty="${a.id}" title="${esc(a.desc)}"><span class="ico ico-art"></span><span class="rn">${esc(a.name)}</span><span class="rc">${a.cost}</span><i class="cdbar"></i></button>`).join('');
    $('airl').innerHTML = (AIR[fac] || []).map(a => `<button class="ru air${g.wx && !g.wx.airOk(a.kind) ? ' grounded' : ''}" data-air="${a.id}" title="${esc(g.wx && !g.wx.airOk(a.kind) ? g.wx.airWhy() : a.desc)}"><span class="ico ico-${a.icon}"></span><span class="rn">${esc(a.name)}</span><span class="rc">${a.cost}</span><i class="cdbar"></i></button>`).join('');
    $('airl').querySelectorAll('[data-air]').forEach(b => b.addEventListener('click', () => this.startCall('air', b.dataset.air)));
    $('roster').querySelectorAll('[data-buy]').forEach(b => b.addEventListener('click', () => this.startCall('unit', b.dataset.buy)));
    $('arty').querySelectorAll('[data-arty]').forEach(b => b.addEventListener('click', () => this.startCall('arty', b.dataset.arty)));
    $('flags').innerHTML = g.map.flags.map((f, i) => `<span class="fl" data-fi="${i}" data-l="${f.letter}">${f.letter}</span>`).join('');
    $('flags').querySelectorAll('[data-fi]').forEach(b => b.addEventListener('click', () => { const f = g.map.flags[+b.dataset.fi]; this.r.cam.x = f.x; this.r.cam.y = f.y; }));
  }
  flashMsg(m) { const e = $('toast'); e.textContent = m; e.classList.add('show'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('show'), 1600); }
  updateCursor() { this.cv.style.cursor = this.artyMode || this.callUnit || this.callAir ? 'crosshair' : this.order ? 'cell' : 'default'; document.querySelectorAll('[data-arty]').forEach(b => b.classList.toggle('armed', b.dataset.arty === this.artyMode)); document.querySelectorAll('[data-buy]').forEach(b => b.classList.toggle('armed', b.dataset.buy === this.callUnit)); document.querySelectorAll('[data-air]').forEach(b => b.classList.toggle('armed', b.dataset.air === this.callAir)); document.querySelectorAll('[data-ord]').forEach(b => b.classList.toggle('armed', b.dataset.ord === this.order)); }
  bindInput() {
    const cv = $('cv');
    window.addEventListener('resize', () => this.r && this.r.resize());
    cv.addEventListener('contextmenu', e => e.preventDefault());
        cv.addEventListener('mouseleave', () => { this.mouseIn = false; });
    cv.addEventListener('mousemove', e => {
      const r = cv.getBoundingClientRect(); this.mouse.x = e.clientX - r.left; this.mouse.y = e.clientY - r.top; this.mouseIn = true;
      if (this.pm && !this.touch) { this.pm.look(e.movementX || 0, e.movementY || 0, document.pointerLockElement ? 1 : 0.8); return; }
      if (this.drag && !this.pm) { if (this.drag.btn === 1 || this.drag.pan) { this.r.panScreen(-e.movementX, -e.movementY); } else if (this.drag.btn === 0 && Math.hypot(this.mouse.x - this.drag.x, this.mouse.y - this.drag.y) > 6) this.box = { x0: Math.min(this.drag.x, this.mouse.x), y0: Math.min(this.drag.y, this.mouse.y), x1: Math.max(this.drag.x, this.mouse.x), y1: Math.max(this.drag.y, this.mouse.y) }; }
      this.hover();
    });
    cv.addEventListener('mousedown', e => {
      cv.focus();
      const r = cv.getBoundingClientRect(); this.mouse.x = e.clientX - r.left; this.mouse.y = e.clientY - r.top;
      if (this.pm) { this.pm.mouseDown(e); return; }
      if (e.button === 0 && (this.artyMode || this.callUnit || this.callAir)) { this.placeCall(); return; }
      if (e.button === 0 && this.order) { this.command(e.shiftKey); return; }
      this.drag = { x: this.mouse.x, y: this.mouse.y, btn: e.button, pan: e.button === 0 && this.keys[' '] };
    });
    window.addEventListener('mouseup', e => {
      if (this.pm) { this.pm.mouseUp(e); this.drag = null; return; }
      if (!this.drag) return;
      const d = this.drag; this.drag = null;
      if (d.btn === 0 && !d.pan) { if (this.box) this.boxSelect(e.shiftKey); else this.clickSelect(e.shiftKey); this.box = null; }
      else if (d.btn === 2) { if (this.artyMode || this.callUnit || this.callAir) this.cancelCall(); else this.command(e.shiftKey, e.ctrlKey || e.altKey); }
    });
    cv.addEventListener('dblclick', e => {
      const u = this.unitAt(this.mouse.x, this.mouse.y); if (!u || u.team !== this.me) return;
      for (const o of this.game.units) if (o.team === this.me && o.type === u.type) this.sel.add(o);
      this.refreshSel();
    });
    cv.addEventListener('wheel', e => {
      e.preventDefault(); if (this.pm) { this.pm.wheel(e.deltaY); return; } this.r.zoomAt(e.deltaY < 0 ? 1 / 1.15 : 1.15, this.mouse.x, this.mouse.y);
    }, { passive: false });
    const mini = $('mini');
    const miniGo = e => { const r = mini.getBoundingClientRect(); this.r.cam.x = (e.clientX - r.left) / r.width * this.game.map.W; this.r.cam.y = (e.clientY - r.top) / r.height * this.game.map.H; };
    mini.addEventListener('mousedown', e => { if (e.button === 2) { const r = mini.getBoundingClientRect(); const wx = (e.clientX - r.left) / r.width * this.game.map.W, wy = (e.clientY - r.top) / r.height * this.game.map.H; this.issueMove(wx, wy, e.ctrlKey ? 'fast' : 'move'); return; } miniGo(e); this.miniDrag = true; });
    mini.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('mousemove', e => { if (this.miniDrag) miniGo(e); });
    window.addEventListener('mouseup', () => this.miniDrag = false);
    window.addEventListener('keydown', e => {
      if (!this.game || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || !$('start').hidden) return;
      const k = e.key.toLowerCase(); this.keys[k] = true;
      if (!$('pausem').hidden) { if (k === 'escape') this.closePause(); return; }
      if (this.pm) { if (k === 'escape' && !e.repeat && !this.pm.dead) { this.pm.exit(); return; } this.pm.key(k, true, e); return; }
      if (k === 'v' && !e.repeat) { this.takePoint(); return; }
      if (k === 'escape' && !this.dz && !this.order && !this.artyMode && !this.callUnit && !this.callAir && !this.sel.size && $('help').hidden) { this.openPause(); return; }
      if (k === ' ') { e.preventDefault(); }
      if (k === 'p' || k === 'pause') this.togglePause();
      if (k === 'escape') { if (this.dz && !this.order && !this.artyMode && !this.callUnit && !this.callAir) this.closeDossier(); this.order = null; if (this.artyMode || this.callUnit || this.callAir) this.cancelCall(); this.updateCursor(); if (!$('help').hidden) $('help').hidden = true; }
      if (k === 'i') { if (this.dz) this.closeDossier(); else { const sq = [...this.sel].find(u => u.soldiers && u.alive); if (sq) this.openDossier(sq.soldiers.find(o => o.alive)); } }
      if (this.dz && (k === ',' || k === '<')) this.cycleDossier(-1);
      if (this.dz && (k === '.' || k === '>')) this.cycleDossier(1);
      if (k === 'a' && !e.ctrlKey) this.setOrder('amove');
      if (k === 'f') this.setOrder('fast');
      if (k === 'r') this.setOrder('reverse');
      if (k === 'q') { this.r.rotate(-1); this.followManual = true; }
      if (k === 'e') { this.r.rotate(1); this.followManual = true; }
      if (k === 'c' && !e.repeat) this.toggleFollowCam();
      if (k === 's') this.doStop();
      if (k === 'h') this.toggleHold();
      if (k === 'x') this.setOrder('attack');
      if ((k === 'm' || k === 't' || k === 'b') && [...this.sel].some(u => u.eng)) this.setOrder({ m: 'mine', t: 'dig', b: 'blow' }[k]);
      if (k === '+' || k === '=') this.setSpeed(Math.min(3, this.speed + 1));
      if (k === '-') this.setSpeed(Math.max(1, this.speed - 1));
      if (/^[1-9]$/.test(k)) {
        if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.groups[k] = [...this.sel]; this.flashMsg(`Group ${k} set`); }
        else if (this.groups[k]) { const now = performance.now(); const grp = this.groups[k].filter(u => u.alive); if (this.lastGrp === k && now - this.lastGrpT < 350 && grp.length) { this.r.cam.x = grp[0].x; this.r.cam.y = grp[0].y; } this.sel = new Set(grp); this.lastGrp = k; this.lastGrpT = now; this.refreshSel(); }
      }
      if (k === 'tab') { e.preventDefault(); const mine = this.game.units.filter(u => u.team === this.me); if (mine.length) { this.cyc = ((this.cyc || 0) + 1) % mine.length; const u = mine[this.cyc]; this.sel = new Set([u]); this.r.cam.x = u.x; this.r.cam.y = u.y; this.refreshSel(); } }
    });
    window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); this.keys[k] = false; if (this.pm) this.pm.key(k, false, e); });
    document.querySelectorAll('[data-ord]').forEach(b => b.addEventListener('click', () => {
      const o = b.dataset.ord;
      if (o === 'stop') this.doStop(); else if (o === 'hold') this.toggleHold(); else this.setOrder(o);
    }));
    $('pause').addEventListener('click', () => this.togglePause());
    $('rotbtn').addEventListener('click', () => this.r.rotate(1));
    document.querySelectorAll('[data-spd]').forEach(b => b.addEventListener('click', () => this.setSpeed(+b.dataset.spd)));
    $('vol').addEventListener('input', e => this.sfx.setVol(+e.target.value));
    $('spdcyc').addEventListener('click', () => this.setSpeed(this.speed % 3 + 1));
    $('drawer').addEventListener('click', () => this.setDrawer(!$('side').classList.contains('open')));
    $('cbok').addEventListener('click', () => { if (this.callPt) this.commitCall(this.callPt.x, this.callPt.y); });
    $('cbx').addEventListener('click', () => this.cancelCall());
    $('fsbtn').addEventListener('click', () => { const d = document; if (d.fullscreenElement) d.exitFullscreen().catch(() => {}); else if (d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().catch(() => this.flashMsg('Full screen is not available here')); else this.flashMsg('Full screen is not available here'); });
    $('dzclose').addEventListener('click', () => this.closeDossier());
    $('dzfile').addEventListener('click', () => { const o = $('dzpaper').hidden; $('dzpaper').hidden = !o; $('dossier').classList.toggle('file', o); $('dzfile').classList.toggle('on', o); this.renderDossier(true); });
    $('dzsquad').addEventListener('click', e => { const b = e.target.closest('[data-sid]'); if (!b || !this.dz) return; const s = this.dz.squad.soldiers.find(x => x.id === +b.dataset.sid); if (s) { this.openDossier(s); if (this.follow) this.follow = s; } });
    $('dzprev').addEventListener('click', () => this.cycleDossier(-1));
    $('dznext').addEventListener('click', () => this.cycleDossier(1));
    $('dzfollow').addEventListener('click', () => { this.follow = this.follow ? null : this.dz; $('dzfollow').classList.toggle('on', !!this.follow); });
    $('sel').addEventListener('pointerdown', e => { const m = e.target.closest('[data-sid]'); if (!m) return; const id = +m.dataset.sid; for (const u of this.sel) if (u.soldiers) { const s = u.soldiers.find(x => x.id === id); if (s) { this.openDossier(s); break; } } });
    $('selall').addEventListener('click', () => { this.sel = new Set(this.game.units.filter(u => u.team === this.me)); this.refreshSel(); });
    $('selnone').addEventListener('click', () => { this.sel.clear(); this.order = null; this.artyMode = null; this.updateCursor(); this.refreshSel(); });
    this.bindTouch();
  }
  // ---- touch: tap select / tap ground to move, one-finger drag pans, long-press + drag box-selects,
  //      pinch zooms, two-finger drag pans, two-finger twist rotates
  bindTouch() {
    const cv = $('cv'), T = { pts: new Map() };
    const pos = t => { const r = cv.getBoundingClientRect(); return { x: t.clientX - r.left, y: t.clientY - r.top }; };
    const two = () => { const [a, b] = [...T.pts.values()]; return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x) }; };
    cv.addEventListener('touchstart', e => {
      e.preventDefault(); if (!this.game) return; this.camGo = null;
      this.touch = true; document.body.classList.add('touch'); this.mouseIn = false; $('tip').hidden = true;
      if (this.pm) { for (const t of e.changedTouches) { const p = pos(t); this.pm.touchStart(t, p.x, p.y); } return; }
      for (const t of e.changedTouches) T.pts.set(t.identifier, pos(t));
      clearTimeout(T.lp);
      if (T.pts.size === 1) {
        const p = [...T.pts.values()][0];
        T.mode = 'tap'; T.x0 = p.x; T.y0 = p.y; T.t0 = performance.now(); T.lx = p.x; T.ly = p.y;
        T.lp = setTimeout(() => { if (T.mode === 'tap') { T.mode = 'box'; navigator.vibrate && navigator.vibrate(15); this.flashMsg('Drag to box-select'); } }, 420);
      } else if (T.pts.size === 2) { T.mode = 'pinch'; this.box = null; T.g = two(); }
    }, { passive: false });
    cv.addEventListener('touchmove', e => {
      e.preventDefault(); if (!this.game) return;
      if (this.pm) { for (const t of e.changedTouches) { const p = pos(t); this.pm.touchMoveEv(t, p.x, p.y); } return; }
      for (const t of e.changedTouches) if (T.pts.has(t.identifier)) T.pts.set(t.identifier, pos(t));
      if (T.mode === 'pinch' && T.pts.size >= 2) {
        const g = two(), o = T.g;
        if (g.d > 10 && o.d > 10) this.r.zoomAt(o.d / g.d, g.mx, g.my);
        this.r.panScreen(o.mx - g.mx, o.my - g.my);
        let da = g.ang - o.ang; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
        if (Math.abs(da) < 0.5) this.r.twist(-da);
        T.g = g; return;
      }
      if (T.pts.size !== 1) return;
      const p = [...T.pts.values()][0];
      if (T.mode === 'tap' && Math.hypot(p.x - T.x0, p.y - T.y0) > 12) { T.mode = 'pan'; clearTimeout(T.lp); }
      if (T.mode === 'pan') { this.r.panScreen(T.lx - p.x, T.ly - p.y); }
      else if (T.mode === 'box') { this.box = { x0: Math.min(T.x0, p.x), y0: Math.min(T.y0, p.y), x1: Math.max(T.x0, p.x), y1: Math.max(T.y0, p.y) }; }
      T.lx = p.x; T.ly = p.y;
    }, { passive: false });
    const end = e => {
      e.preventDefault(); if (!this.game) return;
      if (this.pm) { for (const t of e.changedTouches) this.pm.touchEnd(t); T.pts.clear(); T.mode = null; return; }
      clearTimeout(T.lp);
      const last = T.pts.size === 1 ? [...T.pts.values()][0] : null;
      for (const t of e.changedTouches) T.pts.delete(t.identifier);
      if (T.pts.size > 0) { if (T.mode === 'pinch') T.mode = 'done'; return; }
      if (e.type === 'touchcancel') { T.mode = null; this.box = null; return; }
      if (T.mode === 'tap' && last) { this.mouse.x = last.x; this.mouse.y = last.y; this.tap(); }
      else if (T.mode === 'box') {
        if (this.box && this.box.x1 - this.box.x0 + this.box.y1 - this.box.y0 > 20) this.boxSelect(true);
        else if (last) { this.mouse.x = last.x; this.mouse.y = last.y; const u = this.unitAt(last.x, last.y, this.me); if (u) { if (this.sel.has(u)) this.sel.delete(u); else this.sel.add(u); this.refreshSel(); } else this.issueMoveAt('fast'); }
        this.box = null;
      }
      T.mode = null;
    };
    cv.addEventListener('touchend', end, { passive: false });
    cv.addEventListener('touchcancel', end, { passive: false });
    // minimap: tap to look, with units selected tap-and-hold to send them there
    const mini = $('mini');
    mini.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0], r = mini.getBoundingClientRect(); this.r.cam.x = (t.clientX - r.left) / r.width * this.game.map.W; this.r.cam.y = (t.clientY - r.top) / r.height * this.game.map.H; }, { passive: false });
    mini.addEventListener('touchmove', e => { e.preventDefault(); const t = e.changedTouches[0], r = mini.getBoundingClientRect(); this.r.cam.x = clamp((t.clientX - r.left) / r.width, 0, 1) * this.game.map.W; this.r.cam.y = clamp((t.clientY - r.top) / r.height, 0, 1) * this.game.map.H; }, { passive: false });
  }
  // a single tap: arm-mode first, then own unit → select, enemy → attack, ground → move
  tap() {
    if (this.artyMode || this.callUnit || this.callAir) { this.placeCall(); return; }
    const own = this.unitAt(this.mouse.x, this.mouse.y, this.me);
    if (this.order) { this.command(false); return; }
    const hull = this.vehAt(this.mouse.x, this.mouse.y);
    if (hull && !this.sel.size) { this.sel.clear(); this.sel.add(hull); this.lastTapU = hull; this.lastTapT = performance.now(); this.refreshSel(); return; }
    const man = hull ? null : this.soldierAt(this.mouse.x, this.mouse.y);
    if (man && (man.squad.team === this.me || !man.alive || !this.sel.size)) { if (man.alive && man.squad.team === this.me) { this.sel.clear(); this.sel.add(man.squad); this.refreshSel(); } this.openDossier(man); return; }
    // tapping a squad that is already selected opens the card of the man nearest your finger
    if (own && own.soldiers && this.sel.size === 1 && this.sel.has(own) && !(this.lastTapU === own && performance.now() - this.lastTapT < 350) && performance.now() - (this.lastTapT || 0) > 450) {
      const w = this.r.s2w(this.mouse.x, this.mouse.y); let best = null, bd = 1e9; for (const o of own.soldiers) { if (!o.alive) continue; const d = w ? dist(o.x, o.y, w[0], w[1]) : 0; if (d < bd) { bd = d; best = o; } }
      if (best) { this.openDossier(best); this.lastTapT = performance.now(); this.lastTapU = null; return; }
    }
    if (own) { const now = performance.now(); if (this.lastTapU === own && now - this.lastTapT < 350) { for (const o of this.game.units) if (o.team === this.me && o.type === own.type) this.sel.add(o); } else { this.sel.clear(); this.sel.add(own); } this.lastTapU = own; this.lastTapT = now; this.refreshSel(); return; }
    if (this.sel.size) this.command(false);
  }
  issueMoveAt(mode) { if (!this.sel.size) return; const w = this.r.s2w(this.mouse.x, this.mouse.y); if (w) this.issueMove(w[0], w[1], mode); }
  // ---- app install: Claude desktop app (artifact) or browser PWA
  setupInstall() {
    const btn = $('install'), note = $('installnote');
    // browser / PWA install (Chrome, Edge, Android) when hosted on a normal site
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault(); this.pwaPrompt = e;
      if (btn.dataset.mode) return;
      btn.dataset.mode = 'pwa'; btn.textContent = 'Install app'; btn.hidden = false;
    });
    if ('serviceWorker' in navigator && location.protocol === 'https:') { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* sandboxed */ } }
    if (/iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone && location.protocol === 'https:') note.textContent = 'On iPhone or iPad: tap Share, then Add to Home Screen to install.';
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.mode;
      if (mode === 'pwa' && this.pwaPrompt) { this.pwaPrompt.prompt(); const r = await this.pwaPrompt.userChoice.catch(() => null); if (r && r.outcome === 'accepted') btn.hidden = true; return; }
      if (!this.desktop) return;
      const res = mode === 'open' ? await this.desktop.install.open().catch(() => 'failed') : await this.desktop.install.request().catch(() => 'failed');
      if (res === 'installed') { if (this.desktop.install.open) { btn.dataset.mode = 'open'; btn.textContent = 'Open desktop app'; } else btn.hidden = true; note.textContent = 'Installed. Open Fault Line \'91 from your apps.'; }
      else if (res === 'failed' || res === 'unavailable') note.textContent = 'The install did not go through. You can also use Install as app in this artifact\'s menu in the Claude desktop app.';
    });
    // Claude desktop app
    if (!window.claude || !window.claude.use) return;
    window.claude.use('desktop').then(async d => {
      if (!d) return;
      this.desktop = d;
      if (d.app && d.app.dock) { // running inside the installed app's own window
        d.app.dock.setIcon(drawAppIcon(256)).catch(() => {});
        if (d.window) d.window.setOptions({ width: 1440, height: 900, minWidth: 960, minHeight: 600, backgroundColor: '#1d1d19' }).catch(() => {});
        return;
      }
      const st = await d.install.state().catch(() => 'unavailable');
      if (st === 'available') { btn.dataset.mode = 'desktop'; btn.textContent = 'Install desktop app'; btn.hidden = false; }
      else if (st === 'installed' && d.install.open) { btn.dataset.mode = 'open'; btn.textContent = 'Open desktop app'; btn.hidden = false; }
    }).catch(() => {});
  }
  // ---- in-battle menus, deployment and point man ----
  bindMenus() {
    $('menubtn').addEventListener('click', () => this.openPause());
    $('pmresume').addEventListener('click', () => this.closePause());
    $('pmsettings').addEventListener('click', () => { const slot = $('pmslot'); if (slot.firstChild) { this.closePauseSlot(); return; } slot.appendChild($('setbox')); });
    $('pmhelp').addEventListener('click', () => { this.closePause(); $('help').hidden = false; });
    $('pmrestart').addEventListener('click', () => { this.closePause(); this.restart(); });
    $('pmquit').addEventListener('click', () => { this.closePause(); this.quitToMenu(); });
    $('dgo').addEventListener('click', () => { if (!this.game) return; this.cmd({ k: 'go' }); $('deploy').hidden = true; this.sel.clear(); this.refreshSel(); });
    $('pointbtn').addEventListener('click', () => this.takePoint());
    $('followbtn').addEventListener('click', () => this.toggleFollowCam());
    $('flybtn').addEventListener('click', () => { const c = this.myCraft(); if (c) this.fly(c); });
    $('dztake').addEventListener('click', () => { const s = this.dz; if (s && s.alive && s.squad.team === this.me) this.takePoint(s); });
  }
  openPause() { if (!this.game || this.game.over) return; this.pausedBefore = this.paused; if (!this.paused && !(this.drv && this.drv.linked)) this.togglePause(); $('pmrestart').hidden = !!(this.drv && this.drv.linked); $('pausem').hidden = false; }
  closePauseSlot() { const box = $('setbox'); if (box.parentElement.id === 'pmslot') document.querySelector('.mpage[data-page="settings"]').appendChild(box); }
  closePause() { this.closePauseSlot(); $('pausem').hidden = true; if (this.paused && !this.pausedBefore) this.togglePause(); }
  takePoint(s) {
    if (!this.game || this.game.over) return;
    if (this.game.deploy) { this.flashMsg('Begin the battle first'); return; }
    if (this.drv && this.drv.mode !== 'solo') { this.flashMsg(this.drv.linked ? 'Point Man is not available in a linked battle' : 'This is a replay'); return; }
    if (!s) { const sq = [...this.sel].find(u => u.alive && u.soldiers && u.team === this.me);
      if (!sq) { const v = [...this.sel].find(u => u.alive && u.kind === 'veh' && u.team === this.me); if (v) { this.drive(v); return; }
        const c = this.myCraft(); if (c) { this.fly(c); return; } this.flashMsg('Select a squad or a vehicle to take control'); return; } s = sq.soldiers.find(o => o.alive && o.role === 'Squad leader') || sq.soldiers.find(o => o.alive && o.w.type !== 'mortar') || sq.live[0]; }
    if (!s) return;
    if (this.pm) this.pm.enter(s); else this.pm = new PointMan(this, s);
  }
  // the controls of a vehicle, or of an aircraft you have called in
  myCraft() { const A = this.game && this.game.air; if (!A) return null; const L = A.craft.filter(c => c.alive && !c.gone && c.team === this.me && c.phase !== 'out'); return L[L.length - 1] || null; }
  drive(v) { if (this.pm) this.pm.exit(); this.pm = new Controls(this, { v }); }
  fly(c) { if (this.drv && this.drv.mode !== 'solo') { this.flashMsg('Not available in a linked battle or a replay'); return; } if (this.pm) this.pm.exit(); this.pm = new Controls(this, { c }); }
  teardown() {
    if (this.pm) this.pm.exit();
    if (this.drv && this.drv.rec && this.drv.rec.end > 60) this.lastRec = this.drv.rec;
    if (this.drv && this.drv.link) this.drv.link.close(); this.drv = null; document.body.classList.remove('linked', 'replay'); $('rbar').hidden = true;
    if (this.r) { try { this.r.dispose(); } catch (e) { console.warn(e); } }
    this.r = null; this.game = null; G = null; this.sel.clear(); this.dz = null; this.follow = null; this.order = null; this.artyMode = null; this.callUnit = null; this.callAir = null; this.callPt = null; this.camGo = null; $('callbar').hidden = true; $('log').innerHTML = ''; this.logEls = null; $('hud').classList.remove('calling', 'drawer-open');
    $('hud').hidden = true; $('end').hidden = true; $('deploy').hidden = true; $('dossier').hidden = true; $('help').hidden = true;
  }
  quitToMenu() { const lo = this.lastOpts || {}; this.teardown(); if (!lo.pvp) $('seed').value = Math.floor(Math.random() * 90000 + 10000); // a fresh map for the next battle
    $('start').hidden = false; this.menu.page(lo.pvp ? 'link' : lo.campaign ? 'campaign' : 'skirmish'); }
  startLinked(opts, link) { this.pendingLink = link; this.start(opts); }
  startReplay(rec) { this.teardown(); this.replayRec = rec; this.lastOpts = null; this.start({ ...rec.opts }); this.lastOpts = rec.opts; }
  restart() { const o = this.lastOpts; this.teardown(); this.start(o); }
  // ---- replay viewer: the battle again from its order book, everything revealed, with the log as a timeline ----
  replayUI(rec) {
    const bar = $('rbar'), N = Math.max(1, rec.end), own = rec.opts.pvp ? rec.opts.pvp.me : 0;
    bar.hidden = false;
    bar.innerHTML = `<button id="rplay" title="Pause (P)">❚❚</button><span class="rspd">${[1, 2, 4, 8].map(s => `<button data-rs="${s}"${s === 1 ? ' class="on"' : ''}>${s}×</button>`).join('')}</span>` +
      `<div id="rtl"><i id="rpos"></i>${rec.events.map(e => `<b class="${e[2] === own ? 'e0' : e[2] === 1 - own ? 'e1' : 'en'}" style="left:${(e[0] / N * 100).toFixed(2)}%" data-tip="${esc(clockStr(e[0] * TICK) + ' · ' + e[1])}"></b>`).join('')}<span id="rtip" hidden></span></div>` +
      `<span id="rclock"></span><button id="rexit">Exit replay</button>`;
    $('rplay').addEventListener('click', () => { this.togglePause(); });
    bar.querySelectorAll('[data-rs]').forEach(b => b.addEventListener('click', () => { this.speed = +b.dataset.rs; bar.querySelectorAll('[data-rs]').forEach(x => x.classList.toggle('on', x === b)); }));
    $('rexit').addEventListener('click', () => this.quitToMenu());
    const tl = $('rtl'), tip = $('rtip');
    const at = e => { const r = tl.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); };
    tl.addEventListener('pointermove', e => { const b = e.target.closest('b'); tip.hidden = !b; if (b) { tip.textContent = b.dataset.tip; tip.style.left = Math.min(at(e) * 100, 70) + '%'; } });
    tl.addEventListener('pointerleave', () => tip.hidden = true);
    tl.addEventListener('click', e => {
      const t = Math.round(at(e) * N);
      if (t >= this.game.tick) { this.seekTo = t; return; }
      this.pendingSeek = t; this.startReplay(rec); // back in time: run the battle again from the start
    });
  }
  replayTick() {
    const g = this.game, D = this.drv, rec = D.src; if (!rec) return;
    const k = Math.min(1, g.tick / Math.max(1, rec.end)); $('rpos').style.width = (k * 100).toFixed(2) + '%';
    $('rplay').textContent = this.paused ? '▶' : '❚❚';
    $('rclock').textContent = this.seekTo ? 'Fast-forwarding…' : D.done || g.over ? `${clockStr(g.time)} · end of the battle` : clockStr(g.time);
  }
  drawDeployZone() {
    const g = this.game; if (!g || !g.deploy) return;
    const r = this.r, c = r.octx, H = g.map.H, pts = [], Z = this.me === 0 ? g.deploy.zone : g.map.W - g.deploy.zone, mid = this.me === 0 ? Z * 0.5 : (Z + g.map.W) * 0.5;
    for (let y = 0; y <= H; y += H / 16) pts.push(r.w2s(Z, y, 0.5));
    c.save(); c.strokeStyle = 'rgba(120,180,245,.9)'; c.lineWidth = 2.5; c.setLineDash([10, 6]); c.beginPath(); let on = false;
    for (const p of pts) { if (!p) { on = false; continue; } if (!on) { c.moveTo(p[0], p[1]); on = true; } else c.lineTo(p[0], p[1]); } c.stroke();
    const a = r.w2s(mid, r.cam.y, 0.5); if (a) { c.setLineDash([]); c.fillStyle = 'rgba(120,180,245,.85)'; c.font = '700 13px Barlow,sans-serif'; c.textAlign = 'center'; c.fillText('DEPLOYMENT ZONE', a[0], a[1]); }
    c.restore();
  }
  setSpeed(s) { if (this.drv && this.drv.linked && s !== 1) { this.flashMsg('A linked battle runs at one speed'); s = 1; } this.speed = s; $('spdcyc').textContent = s + '×'; document.querySelectorAll('[data-spd]').forEach(b => b.classList.toggle('on', +b.dataset.spd === s)); }
  togglePause() { if (this.drv && this.drv.linked && !this.paused) { this.flashMsg('No pausing in a linked battle'); return; } this.paused = !this.paused; $('pause').classList.toggle('on', this.paused); $('pausedtag').hidden = !this.paused; }
  setOrder(o) { if (!this.sel.size) return; this.order = this.order === o ? null : o; this.artyMode = null; this.updateCursor(); }
  get me() { return this.game ? this.game.playerTeam : 0; }
  selIds() { return [...this.sel].filter(u => u.alive && u.team === this.me).map(u => u.id); }
  cmd(c) { return !!(this.drv && this.drv.queue(c)); }
  doStop() { this.cmd({ k: 'stop', u: this.selIds() }); }
  toggleHold() { const any = [...this.sel].some(u => !u.holdFire); this.cmd({ k: 'hold', u: this.selIds(), on: any }); this.flashMsg(any ? 'Hold fire' : 'Fire at will'); }
  // one of our vehicles whose hull is right under the finger or cursor: it wins over the men standing round it
  vehAt(sx, sy) {
    const g = this.game; if (!g) return null; let best = null, bd = 0;
    for (const u of g.vehicles) { if (!u.alive || u.team !== this.me) continue; const c = this.r.w2s(u.x, u.y, 1.2); if (c[2] >= 1) continue;
      const d = Math.hypot(c[0] - sx, c[1] - sy) - u.def.len * 0.75 * Math.min(3, 420 / this.r.dist) - (this.touch ? 10 : 0); if (d < bd) { bd = d; best = u; } }
    return best;
  }
  unitAt(sx, sy, team) {
    const g = this.game; let best = null, bd = this.touch ? 26 : 12;
    for (const u of g.units) {
      if (team !== undefined && u.team !== team) continue;
      if (u.team !== g.playerTeam && !g.seenU(u, g.playerTeam)) continue;
      if (u.kind === 'veh') { const c = this.r.w2s(u.x, u.y, 1.2); const d = Math.hypot(c[0] - sx, c[1] - sy) - u.def.len * 1.2 * Math.min(3, 420 / this.r.dist); if (d < bd) { bd = d; best = u; } }
      else for (const s of u.soldiers) { if (!s.alive) continue; if (u.team !== g.playerTeam && !g.seenS(s, g.playerTeam)) continue; const c = this.r.w2s(s.x, s.y, 1); const d = Math.hypot(c[0] - sx, c[1] - sy); if (d < bd) { bd = d; best = u; } }
      const m = this.r.w2s(u.x, u.y, u.kind === 'veh' ? 4.5 : 3.5);
      if (Math.abs(sx - m[0]) < (this.touch ? 22 : 14) && Math.abs(sy - (m[1] - 14)) < (this.touch ? 16 : 9)) { best = u; bd = 0; }
    }
    return best;
  }
  // the individual soldier (alive or dead) under the cursor, when zoomed in far enough to see faces
  soldierAt(sx, sy) {
    const g = this.game, r = this.r; if (!g || r.dist > 340) return null;
    let bd = clamp(2400 / r.dist, 7, 30) * (this.touch ? 1.5 : 1), best = null; const pt = g.playerTeam;
    for (const sq of g.squads) for (const s of sq.soldiers) {
      if (!s.alive || (sq.team !== pt && !g.seenS(s, pt))) continue;
      const c = r.w2s(s.x, s.y, 1.1); if (c[2] >= 1) continue; const d = Math.hypot(c[0] - sx, c[1] - sy); if (d < bd) { bd = d; best = s; }
    }
    for (const b of g.bodies) {
      if (!b.s) continue; const st = r.anim && r.anim.get(b); if (st && st.gone) continue;
      const c = r.w2s(b.x, b.y, 0.3); if (c[2] >= 1) continue; const d = Math.hypot(c[0] - sx, c[1] - sy) * 1.25; if (d < bd) { bd = d; best = b.s; }
    }
    return best;
  }
  clickSelect(add) {
    const man = this.vehAt(this.mouse.x, this.mouse.y) ? null : this.soldierAt(this.mouse.x, this.mouse.y);
    if (man) { if (man.alive && man.squad.team === this.me) { if (!add) this.sel.clear(); this.sel.add(man.squad); } this.openDossier(man); this.refreshSel(); return; }
    const u = this.unitAt(this.mouse.x, this.mouse.y, this.me);
    if (!add) this.sel.clear();
    if (u) { if (add && this.sel.has(u)) this.sel.delete(u); else this.sel.add(u); }
    this.refreshSel();
  }
  boxSelect(add) {
    if (!add) this.sel.clear();
    const b = this.box;
    for (const u of this.game.units) { if (u.team !== this.me) continue; const [x, y] = this.r.w2s(u.x, u.y); if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) this.sel.add(u); }
    this.refreshSel();
  }
  issueMove(wx, wy, mode) {
    const units = [...this.sel].filter(u => u.alive);
    if (!units.length) return;
    // deployment places the selection at once, spread in a line across the point; in battle they spread round the target
    this.cmd({ k: 'mv', u: this.selIds(), x: wx, y: wy, m: mode, a: this.r.yaw });
    if (this.game.deploy) return;
    const col = mode === 'fast' ? 'rgba(255,220,120,A)' : mode === 'amove' ? 'rgba(255,140,110,A)' : mode === 'reverse' ? 'rgba(200,160,255,A)' : 'rgba(170,240,140,A)';
    this.marks.push({ x: wx, y: wy, t: performance.now(), col }); if (this.marks.length > 6) this.marks.shift();
  }
  command(shift, fast) {
    if (!this.sel.size) return;
    const w = this.r.s2w(this.mouse.x, this.mouse.y); if (!w) return;
    const [wx, wy] = w;
    if (this.order === 'mine' || this.order === 'dig' || this.order === 'blow') {
      this.cmd({ k: 'eng', u: this.selIds(), o: this.order, x: wx, y: wy }); this.marks.push({ x: wx, y: wy, t: performance.now(), col: 'rgba(255,210,120,A)' });
      if (!shift) { this.order = null; this.updateCursor(); } return;
    }
    const enemy = this.unitAt(this.mouse.x, this.mouse.y, 1 - this.me);
    if (enemy && this.order !== 'amove' && this.order !== 'reverse' && this.order !== 'fast') {
      this.cmd({ k: 'atk', u: this.selIds(), e: enemy.id });
      this.marks.push({ x: enemy.x, y: enemy.y, t: performance.now(), col: 'rgba(255,90,70,A)' });
    } else if (this.order === 'attack') {
      // no one to be seen there: fire on the spot itself
      this.cmd({ k: 'afire', u: this.selIds(), x: wx, y: wy }); this.marks.push({ x: wx, y: wy, t: performance.now(), col: 'rgba(255,120,60,A)', area: true });
      this.flashMsg('Firing on that position');
    } else this.issueMove(wx, wy, this.order || (fast ? 'fast' : 'move'));
    if (!shift) { this.order = null; this.updateCursor(); }
  }
  // ---- call-ins: reinforcements to a landing zone you pick, fire missions on a spot you pick ----
  setDrawer(o) { $('side').classList.toggle('open', o); $('drawer').classList.toggle('on', o); $('hud').classList.toggle('drawer-open', o); }
  startCall(kind, id) {
    const g = this.game, item = kind === 'unit' ? UNITS[id] : kind === 'air' ? (AIR[g.playerFaction] || []).find(a => a.id === id) : ARTY[g.playerFaction].find(a => a.id === id);
    if (!item) return;
    if (kind === 'air' && g.wx && !g.wx.airOk(item.kind)) { this.flashMsg(g.wx.airWhy()); return; }
    if ((kind === 'unit' ? this.callUnit : kind === 'air' ? this.callAir : this.artyMode) === id) { this.cancelCall(); return; }
    if (g.points[this.me] < item.cost) { this.flashMsg(`Need ${item.cost} command points`); return; }
    if ((g.cool[this.me][id] || 0) > g.time) { this.flashMsg(`${item.name} ready in ${Math.ceil(g.cool[this.me][id] - g.time)}s`); return; }
    this.callUnit = kind === 'unit' ? id : null; this.artyMode = kind === 'arty' ? id : null; this.callAir = kind === 'air' ? id : null; this.callPt = null; this.order = null;
    if (this.touch) this.setDrawer(false);
    // if no friendly landing ground is in view, glide the camera to the nearest piece of it
    if (kind === 'unit' && this.r) {
      const c = this.r.cam, m = this.r.s2w(innerWidth / 2, innerHeight / 2) || [c.x, c.y];
      if (!g.inZone(this.me, m[0], m[1])) {
        let best = null, bd = 1e9;
        for (const z of g.callZones(this.me)) { const p = z.strip ? [clamp(m[0], z.x0 + 40, z.x1 - 40), m[1]] : [z.x, z.y], d = dist(m[0], m[1], p[0], p[1]); if (d < bd) { bd = d; best = p; } }
        if (best) this.camGo = { x: c.x + best[0] - m[0], y: c.y + best[1] - m[1] };
      }
    }
    this.updateCallbar(); this.updateCursor();
  }
  cancelCall() { this.callUnit = null; this.artyMode = null; this.callAir = null; this.callPt = null; this.updateCallbar(); this.updateCursor(); }
  callWorld() {
    if (this.callPt) return [this.callPt.x, this.callPt.y];
    if (!this.touch && this.mouseIn && this.r) return this.r.s2w(this.mouse.x, this.mouse.y);
    return null;
  }
  updateCallbar() {
    const bar = $('callbar'), g = this.game, on = !!(this.callUnit || this.artyMode || this.callAir);
    bar.hidden = !on; $('hud').classList.toggle('calling', on); if (!on) return;
    const verb = this.touch ? 'Tap' : 'Click', pt = this.callPt;
    let txt;
    if (this.callAir) {
      const a = g.air.defOf(this.me, this.callAir), ok = pt && g.air.canTarget(this.me, this.callAir, pt.x, pt.y), troops = a.kind === 'lift' || a.kind === 'drop';
      const what = { lift: 'the landing zone', drop: 'the drop zone', gunship: 'the area to hunt over', strike: 'the target for the bomb run' }[a.kind];
      txt = `<b>${esc(a.name)}</b> <i>${a.cost} CP</i><span>${!pt ? `${verb} ${what} anywhere on the map.${troops ? ' Enemy guns along the way can bring it down.' : ''}` : ok ? (troops ? 'Zone marked. Confirm to send them in.' : 'Target marked. Confirm the mission.') : 'They cannot land there: pick open ground.'}</span>`;
      $('cbok').disabled = !ok;
    } else if (this.callUnit) {
      const u = UNITS[this.callUnit], ok = pt && g.inZone(this.me, pt.x, pt.y);
      txt = `<b>${esc(u.name)}</b> <i>${u.cost} CP</i><span>${!pt ? `${verb} a landing zone inside the blue areas: your start line or a village you hold.` : ok ? 'Landing zone marked. Confirm to send them.' : 'Outside friendly ground. Pick a spot inside the blue areas.'}</span>`;
      $('cbok').disabled = !ok;
    } else {
      const a = ARTY[g.playerFaction].find(a => a.id === this.artyMode), seen = pt && g.visibleArea(pt.x, pt.y, this.me);
      txt = `<b>${esc(a.name)}</b> <i>${a.cost} CP</i><span>${!pt ? `${verb} the target area.${this.touch ? '' : ' Unobserved targets get a wider spread.'}` : seen ? 'Target observed. Confirm the fire mission.' : 'Nobody can see this spot: the rounds will land wider. Confirm to fire anyway.'}</span>`;
      $('cbok').disabled = !pt;
    }
    $('cbtext').innerHTML = txt; $('cbok').hidden = !this.touch;
  }
  placeCall() {
    const w = this.r.s2w(this.mouse.x, this.mouse.y); if (!w) return;
    if (this.touch) { this.callPt = { x: w[0], y: w[1] }; this.updateCallbar(); return; } // touch: mark first, then confirm
    this.commitCall(w[0], w[1]);
  }
  commitCall(x, y) {
    const g = this.game;
    if (this.callAir) {
      if (!g.air.canTarget(this.me, this.callAir, x, y)) { this.flashMsg('Pick open ground'); return; }
      this.cmd({ k: 'air', id: this.callAir, x, y });
      this.marks.push({ x, y, t: performance.now(), col: 'rgba(160,210,255,A)' });
    } else if (this.callUnit) {
      if (!g.inZone(this.me, x, y)) { this.flashMsg('Pick a spot inside the blue areas'); return; }
      this.cmd({ k: 'unit', id: this.callUnit, x, y });
      this.marks.push({ x, y, t: performance.now(), col: 'rgba(120,180,245,A)' });
    } else if (this.artyMode) {
      this.cmd({ k: 'arty', id: this.artyMode, x, y });
    }
    this.cancelCall();
  }
  placeArty() {
    const w = this.r.s2w(this.mouse.x, this.mouse.y); if (!w) return;
    const [wx, wy] = w;
    if (!this.game.visibleArea(wx, wy, this.me)) { this.flashMsg('Target must be in sight of your units'); return; }
    this.cmd({ k: 'arty', id: this.artyMode, x: wx, y: wy }); this.artyMode = null; this.updateCursor();
  }
  hover() {
    if (!this.game) return;
    const u = this.unitAt(this.mouse.x, this.mouse.y);
    const tip = $('tip');
    const w = this.r.s2w(this.mouse.x, this.mouse.y) || [-1, -1];
    const [wx, wy] = w;
    const t = this.game.map.inside(wx, wy) ? TP[this.game.map.typeAt(wx, wy)] : null;
    let html = '';
    const man = this.soldierAt(this.mouse.x, this.mouse.y);
    if (man) {
      const mine = man.squad.team === this.me, p = man.p, cnd = conditionOf(man);
      html = mine || !man.alive ? `<b>${esc(p.rank)} ${esc(p.first)} ${esc(p.last)}</b><span class="${mine ? 'tb' : 'tr'}">${mine ? 'Friendly' : 'Enemy'}</span><em>${esc(man.role)}, ${p.age} · ${esc(cnd.t)} · click for file</em>` : `<b>Enemy ${esc(man.role.toLowerCase())}</b><span class="tr">Enemy</span><em>${esc(man.w.name)} · click to observe</em>`;
    } else if (u) {
      const mine = u.team === this.me;
      html = `<b>${esc(u.name)}</b><span class="${mine ? 'tb' : 'tr'}">${mine ? 'Friendly' : 'Enemy'}</span>`;
      if (u.kind === 'veh') html += `<em>Armour F/S/R ${u.def.armor.f}/${u.def.armor.s}/${u.def.armor.r} mm</em>`;
      else html += `<em>${u.live.length} men · ${u.state}</em>`;
    } else if (t) {
      html = `<b>${t.n}</b><em>Cover ${Math.round((1 - t.cover) * 100)}% · Concealment ${Math.round((1 - t.conceal) * 100)}% · Elev ${Math.round(this.game.map.heightAt(wx, wy) + 180)} m</em>`;
    }
    tip.innerHTML = html; tip.hidden = !html || !this.mouseIn;
    tip.style.transform = `translate(${Math.min(this.mouse.x + 16, this.cv.clientWidth - 230)}px,${this.mouse.y + 18}px)`;
    this.cv.style.cursor = this.artyMode || this.callUnit || this.callAir ? 'crosshair' : this.order ? 'cell' : u && u.team !== this.me && this.sel.size ? 'crosshair' : 'default';
  }
  refreshSel() {
    for (const u of [...this.sel]) if (!u.alive) this.sel.delete(u);
    { const pb = $('pointbtn'), drv = [...this.sel].some(u => u.kind === 'veh') && ![...this.sel].some(u => u.soldiers), t = pb && pb.lastChild; if (t && t.nodeType === 3 && t.textContent !== (drv ? 'Drive' : 'Point')) t.textContent = drv ? 'Drive' : 'Point'; }
    const units = [...this.sel];
    const el = $('sel');
    $('hud').classList.toggle('nosel', !units.length); $('orders').classList.toggle('eng', units.some(u => u.eng));
    if (!units.length) { el.innerHTML = this.touch ? '<p class="empty">Tap a unit to select it. Press and hold, then drag, to box-select. Tap the ground to move, tap an enemy to attack.</p>' : '<p class="empty">Drag a box or click a marker to select. Right-click to move, right-click an enemy to attack.</p>'; return; }
    if (units.length === 1) {
      const u = units[0];
      if (u.kind === 'squad') {
        const lv = u.live, inC = lv.filter(s => s.covReal && s.cov < 0.78).length;
        el.innerHTML = `${bnHead(u)}<div class="sh"><b>${esc(u.name)}</b><span class="st st-${u.state}">${u.state}</span>${u.holdFire ? '<span class="st">hold fire</span>' : ''}${u.th && lv.length ? `<span class="st ${inC >= lv.length * 0.6 ? 'st-ok' : 'st-pinned'}">${inC}/${lv.length} in cover</span>` : ''}</div>
        <div class="meters"><label>Suppression<i><s style="width:${u.sup | 0}%;background:#f0b050"></s></i></label><label>Morale<i><s style="width:${clamp(u.morale, 0, 100) | 0}%;background:#9fd07a"></s></i></label><label>Ammunition<i><s style="width:${clamp(u.ammoK() * 100, 0, 100) | 0}%;background:${u.ammoK() < 0.25 ? '#e0563f' : '#d8c890'}"></s></i></label>${u.eng ? `<label>Mines · charges<b class="mv">${u.eng.mines} · ${u.eng.charges}</b></label>` : ''}</div>
        <div class="men">${u.soldiers.map(s => `<div class="man ${s.alive ? '' : 'dead'}${this.dz === s ? ' dz' : ''}" data-sid="${s.id}" title="${esc(s.p.rank)} ${esc(s.p.first)} ${esc(s.p.last)} (${s.p.age}) · ${esc(s.role)}: ${esc(s.w.name)}${s.at ? ` + ${esc(s.at.name)} ×${s.atAmmo}` : ''}${s.alive ? (s.covReal ? ` · ${coverWord(s.cov)} cover${s.covSrc ? ' (' + esc(s.covSrc) + ')' : ''}` : '') : ' · KIA'} · click for file"><span class="hb"><s class="${s.hp < 60 ? 'bl' : ''}" style="height:${clamp(s.hp, 0, 100) | 0}%"></s></span>${s.alive && s.covReal ? `<i class="cv cv-${coverWord(s.cov)}${s.duck ? ' dk' : ''}"></i>` : ''}<span class="ab">${abbr(s)}</span></div>`).join('')}</div>`;
      } else {
        const a = u.def.armor;
        el.innerHTML = `${bnHead(u)}<div class="sh"><b>${esc(u.name)}</b>${u.immobile ? '<span class="st st-pinned">immobilised</span>' : ''}${u.gunDmg ? '<span class="st st-pinned">gun damaged</span>' : ''}${u.holdFire ? '<span class="st">hold fire</span>' : ''}</div>
        <div class="meters"><label>Hull integrity<i><s style="width:${clamp(u.hp / u.def.hp * 100, 0, 100) | 0}%;background:#9fd07a"></s></i></label>${u.def.supply ? `<label>Supplies<i><s style="width:${clamp(u.cargo / u.def.supply * 100, 0, 100) | 0}%;background:#a8e0a0"></s></i></label>` : ''}</div>
        <div class="vstats"><span>Armour front <b>${a.f}</b> · side <b>${a.s}</b> · rear <b>${a.r}</b> mm</span><span>${u.def.supply ? 'Stop within 40 m of squads and vehicles to rearm them' : u.guns.map(g => `${esc(g.w.name)} ×${g.ammo}`).join(' · ')}</span><span>Top speed ${Math.round(u.def.speed * 3.6)} km/h · sight ${u.def.sight} m</span></div>`;
      }
    } else {
      el.innerHTML = `<div class="sh"><b>${units.length} units selected</b></div><div class="cards">${units.map(u => { const frac = u.kind === 'veh' ? u.hp / u.def.hp : u.live.length / u.soldiers.length; return `<div class="card"><span class="ico ico-${u.def.icon}"></span><span>${u.bn ? `<img class="bnmini" src="${bnUrl(u)}" alt="">` : ''}${esc(u.name)}${u.bn ? `<em class="bnsub">${esc(u.bn.short)}</em>` : ''}</span><i><s style="width:${clamp(frac * 100, 0, 100) | 0}%"></s></i></div>`; }).join('')}</div>`;
    }
  }
  openDossier(s) {
    this.dz = s; this.dzKey = ''; $('dossier').hidden = false; $('hud').classList.add('dzopen'); this.renderDossier(true);
    if (this.follow && this.follow !== s) this.follow = s;
  }
  // follow cam: down among the men of whatever is selected (C)
  toggleFollowCam() {
    if (this.follow && this.followClose) { this.follow = null; this.followClose = false; $('dzfollow').classList.remove('on'); $('followbtn') && $('followbtn').classList.remove('on'); this.r.dist = Math.max(this.r.dist, 140); return; }
    const u = this.dz || [...this.sel].find(u => u.alive); if (!u) { this.flashMsg('Select a unit or a man to follow'); return; }
    const s = u.soldiers ? (u.soldiers.find(o => o.alive && o.leader) || u.soldiers.find(o => o.alive)) : u; if (!s) return;
    this.follow = s; this.followClose = true; this.followManual = false; $('followbtn') && $('followbtn').classList.add('on'); this.flashMsg(`Following ${s.p ? s.p.first + ' ' + s.p.last : s.name} · C to stop`);
  }
  closeDossier() { this.dz = null; this.follow = null; $('dossier').hidden = true; $('hud').classList.remove('dzopen'); $('dzfollow').classList.remove('on'); this.refreshSel(); }
  cycleDossier(d) { const s = this.dz; if (!s) return; const L = s.squad.soldiers, i = L.indexOf(s); this.openDossier(L[(i + d + L.length) % L.length]); if (this.follow) this.follow = this.dz; }
  renderDossier(force) {
    const s = this.dz; if (!s || $('dossier').hidden) return;
    const g = this.game, p = s.p, f = FACTIONS[s.squad.faction] || FACTIONS.FNA, mine = s.squad.team === this.me, known = mine || !s.alive, cnd = conditionOf(s);
    const key = `${s.id}|${s.ammo}|${s.nades}|${p.kills}|${s.squad.soldiers.map(o => o.alive ? Math.round(o.hp / 10) : 'x').join('')}|${$('dzpaper').hidden}|${p.pv || 0}|${s.alive}|${Math.round(s.hp)}|${Math.floor(g.time / 5)}|${s.atAmmo}|${Math.round(s.fear / 5)}|${activityOf(s)}|${s.covReal ? coverWord(s.cov) : ""}${s.covSrc || ""}`;
    if (!force && key === this.dzKey) return; this.dzKey = key;
    const picKey = `${s.id}|${p.wounds.length}|${s.alive}|${known}`;
    if (this.dzPic !== picKey) { this.dzPic = picKey; const cv = $('dzpic'); drawPortrait(cv, s); if (!known) { const c = cv.getContext('2d'); c.fillStyle = 'rgba(20,20,18,.55)'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#e8e0c8'; c.font = 'bold 26px "Courier New",monospace'; c.textAlign = 'center'; c.fillText('UNKNOWN', cv.width / 2, cv.height * 0.55); } }
    $('dzfac').textContent = known ? `${f.name} · ${s.squad.faction === 'KTO' ? 'member record' : 'personnel file'}` : `Hostile combatant · ${f.short}`;
    $('dzno').textContent = known ? p.service : '';
    $('dzrank').textContent = known ? p.rank : 'Enemy';
    $('dzname').textContent = known ? `${p.first} ${p.last}` : 'Unidentified';
    $('dznick').textContent = known && p.nick ? `called "${p.nick}"` : '';
    $('dzrole').innerHTML = `${esc(s.role)} · ${esc(s.squad.name)}${s.squad.bn ? `<span class="dz-bn"><img src="${bnUrl(s.squad)}" alt="">${esc(s.squad.bn.name)}</span>` : ''}`;
    const st = $('dzstamp'); st.className = 'dz-stamp ' + (known ? cnd.k : 'unk'); st.textContent = known ? (cnd.k === 'kia' ? 'K.I.A.' : cnd.k === 'fit' ? 'Fit' : cnd.k === 'light' ? 'Wounded' : cnd.k === 'wound' ? 'Wounded' : 'Critical') : 'Observed';
    const tib = Math.max(0, (s.alive ? g.time : p.died.t) - (p.joined || 0)), acc = p.shots ? Math.round(p.hits / p.shots * 100) : 0;
    const scroll = $('dzpaper').scrollTop, E = esc;
    // live card
    const nerve = clamp(100 - s.fear, 0, 100), hpc = s.hp > 60 ? '#8fd16a' : s.hp > 30 ? '#e2c25a' : '#ff5a44', nvc = nerve > 60 ? '#a6d67e' : nerve > 30 ? '#e2b149' : '#c3513e';
    const covTxt = s.alive && known ? (s.covReal ? `${coverWord(s.cov)} cover${s.covSrc ? ': ' + E(s.covSrc) : ''}` : 'in the open') : '';
    const wName = (kitLines(s).find(l => l[0] === 'Weapon') || [0, s.w.name])[1].split(' · ')[0];
    let live = `<div class="dz-bars"><span>Health</span><i><s style="width:${clamp(s.hp, 0, 100)}%;background:${hpc}"></s></i><b>${Math.max(0, Math.round(s.hp))}%</b>`;
    if (s.alive && known) live += `<span>Nerve</span><i><s style="width:${nerve}%;background:${nvc}"></s></i><b>${s.fear > 70 ? 'Panic' : s.fear > 40 ? 'Shaken' : 'Steady'}</b>`;
    live += `</div>`;
    if (s.alive) live += `<div class="dz-now">${E(activityOf(s))}${covTxt ? ` <span>· ${covTxt}</span>` : ''}</div>`;
    else if (p.died) live += `<div class="dz-now">${E(p.died.cause)} at ${clockStr(p.died.t)}${p.died.by ? ` <span>· by ${E(p.died.by)}</span>` : ''}</div>`;
    if (known) live += `<div class="dz-kit"><span><b>${E(wName)}</b>${s.ammo !== Infinity && s.w.ammo ? ` ${s.ammo} rds` : ''}</span>${s.at ? `<span>${E(s.at.name.split(' ')[0])} ×${s.atAmmo}</span>` : ''}${s.nades ? `<span>${s.nades} grenade${s.nades > 1 ? 's' : ''}</span>` : ''}<span>${p.kills} kill${p.kills === 1 ? '' : 's'} · ${acc}% hits</span></div>`;
    $('dzlive').innerHTML = live;
    $('dzsquad').innerHTML = mine ? s.squad.soldiers.map(o => { const k = !o.alive ? 'kia' : o.hp < 35 ? 'crit' : o.hp < 75 ? 'hurt' : ''; const ab = o.role === 'Squad leader' ? 'SL' : /machine|gunner/i.test(o.role) ? (o.at ? 'AT' : 'MG') : o.at ? 'AT' : o.role.slice(0, 2).toUpperCase();
      return `<button data-sid="${o.id}" class="${k}${o === s ? ' on' : ''}" title="${E(o.p.rank + ' ' + o.p.first + ' ' + o.p.last + ' · ' + o.role)}">${ab} ${E(o.p.last.slice(0, 6))}<i style="width:${clamp(o.hp, 0, 100)}%"></i></button>`; }).join('') : '';
    if ($('dzpaper').hidden) { $('dztake').hidden = !(s.alive && mine && !s.pm && !g.deploy); return; }
    const wl = p.wounds.slice().reverse().map(w => `<div class="dz-w"><b>${clockStr(w.t)}</b><span>${w.site === 'shrapnel' ? 'Shrapnel' : w.site === 'crush' ? 'Crush injuries' : 'Gunshot, ' + E(w.site)} <span style="color:#5a4c33">(${E(w.w)})</span></span></div>`).join('');
    let html = '';
    if (known) html += `<div class="dz-sec"><h4>Personal particulars</h4><dl class="dz-grid">
      <dt>Born</dt><dd>${E(p.dob)}, ${E(p.born)}</dd><dt>Age</dt><dd>${p.age}</dd><dt>Height</dt><dd>${p.height} cm · ${p.weight} kg</dd><dt>Blood group</dt><dd>${p.blood}</dd>
      <dt>Before the war</dt><dd>${E(p.job)}</dd><dt>Service</dt><dd>${E(p.enlisted)}</dd><dt>Family</dt><dd>${E(p.family)}</dd></dl></div>`;
    html += `<div class="dz-sec"><h4>Condition</h4><div style="display:flex;justify-content:space-between"><span>${E(cnd.t)}</span><span>${Math.max(0, Math.round(s.hp))}%</span></div><div class="dz-hp ${s.hp > 60 ? 'ok' : ''}"><s style="width:${clamp(s.hp, 0, 100)}%"></s></div>${s.alive ? `<div style="display:flex;justify-content:space-between"><span>Nerve${known ? '' : ' (observed)'}</span><span>${E(activityOf(s))}</span></div><div class="dz-hp ${s.fear < 50 ? 'ok' : ''}"><s style="width:${clamp(100 - s.fear, 2, 100)}%"></s></div>${known && s.covReal ? `<div style="display:flex;justify-content:space-between"><span>Position</span><span>${coverWord(s.cov) === 'none' ? 'Exposed' : (coverWord(s.cov) === 'heavy' ? 'Heavy cover' : 'Light cover') + (s.covSrc ? ', ' + E(s.covSrc) : '')}</span></div>` : ''}` : ''}${wl || '<div class="dz-w" style="color:#3d6a2c">No wounds recorded</div>'}
      ${!s.alive && p.died ? `<div class="dz-died"><b>${E(p.died.cause)}</b> at ${clockStr(p.died.t)}${p.died.by ? `, by ${E(p.died.by)}` : ''}.${s.body ? '' : ''}</div>` : ''}</div>`;
    html += `<div class="dz-sec"><h4>Equipment</h4><dl class="dz-grid"><dt>Weapon</dt><dd>${E((kitLines(s).find(l => l[0] === 'Weapon') || [0, s.w.name])[1].split(' · ')[0])}${s.ammo !== Infinity && s.w.ammo ? ` · ${s.ammo} rds` : ''}</dd>${s.at ? `<dt>Anti-tank</dt><dd>${E(s.at.name)} ×${s.atAmmo}</dd>` : ''}${kitLines(s).filter(l => l[0] !== 'Weapon').map(l => `<dt>${l[0]}</dt><dd>${E(l[1])}</dd>`).join('')}</dl></div>`;
    if (known) html += `<div class="dz-sec"><h4>Combat record</h4><div class="dz-kills"><div><b>${p.kills}</b><span>Kills</span></div><div><b>${p.shots}</b><span>Rounds</span></div><div><b>${acc}%</b><span>Hit rate</span></div><div><b>${Math.floor(tib / 60)}:${String(Math.floor(tib % 60)).padStart(2, '0')}</b><span>In action</span></div></div>
      ${p.killed.length ? `<div class="dz-kl">${p.killed.slice().reverse().slice(0, 5).map(k => `<div><i>✝</i> ${E(k.n)} <span style="color:#6b5a3c">(${k.f}, ${clockStr(k.t)})</span></div>`).join('')}</div>` : ''}</div>
      <div class="dz-sec"><h4>Character</h4><div class="dz-traits">${p.traits.map(t => `<span title="${E(t[1])}">${E(t[0])}</span>`).join('')}</div></div>
      <div class="dz-sec"><h4>Notes</h4><p class="dz-bio">${E(p.bio)}</p></div>`;
    else html += `<div class="dz-sec"><h4>Intelligence</h4><p class="dz-bio">Identity unknown. Papers can be recovered once this soldier is down.</p></div>`;
    $('dzbody').innerHTML = html; $('dzpaper').scrollTop = scroll;
    $('dztake').hidden = !(s.alive && mine && !s.pm && !g.deploy);
  }
  hud() {
    { const fb = $('flybtn'), on = !this.pm && !!this.myCraft(); if (fb.hidden === on) fb.hidden = !on; }
    const g = this.game;
    $('pts').textContent = Math.floor(g.points[this.me]);
    const owned = g.map.flags.filter(f => f.owner === this.me).length;
    $('inc').textContent = `+${(3 + owned * 1.6).toFixed(1)}/s`;
    const ta = g.tickets[this.me], tb = g.tickets[1 - this.me];
    $('tk0').style.width = `${ta / 6}%`; $('tk1').style.width = `${tb / 6}%`;
    $('tn0').textContent = Math.ceil(ta); $('tn1').textContent = Math.ceil(tb);
    const m = Math.floor(g.time / 60), s = Math.floor(g.time % 60); $('clock').textContent = `${m}:${String(s).padStart(2, '0')}`;
    $('flags').querySelectorAll('[data-fi]').forEach(b => { const f = g.map.flags[+b.dataset.fi]; b.className = 'fl ' + (f.owner === this.me ? 'own' : f.owner === 1 - this.me ? 'en' : '') + (f.contested ? ' con' : ''); b.title = f.name; });
    const cdUpd = (sel, key, getCost) => document.querySelectorAll(sel).forEach(b => {
      const k = b.dataset[key], cool = (g.cool[this.me][k] || 0) - g.time, cost = getCost(k);
      b.classList.toggle('poor', g.points[this.me] < cost); b.classList.toggle('cool', cool > 0);
      const total = key === 'buy' ? UNITS[k].cd : key === 'air' ? g.air.defOf(this.me, k).cd : ARTY[g.playerFaction].find(a => a.id === k).cd;
      b.querySelector('.cdbar').style.width = cool > 0 ? `${cool / total * 100}%` : '0';
    });
    cdUpd('[data-buy]', 'buy', k => UNITS[k].cost);
    cdUpd('[data-arty]', 'arty', k => ARTY[g.playerFaction].find(a => a.id === k).cost);
    cdUpd('[data-air]', 'air', k => g.air.defOf(this.me, k).cost);
    this.updateLog();
    this.refreshSel(); this.renderDossier();
    if (g.over && $('end').hidden && this.drv && this.drv.mode !== 'replay') {
      $('end').hidden = false; $('hud').hidden = true;
      $('endt').textContent = g.over.win ? 'Victory' : 'Defeat';
      $('replay').hidden = !(this.drv && this.drv.rec && this.drv.rec.end > 60);
      $('endp').textContent = g.over.win ? `The ${FACTIONS[g.aiFaction].short} line has collapsed. The valley is yours after ${m} minutes of fighting.` : `Your reserves are spent. The ${FACTIONS[g.aiFaction].short} hold the valley.`;
      $('endstats').innerHTML = this.endStats(g);
      if (g.over.quit !== undefined) $('endp').textContent = g.over.quit === this.me ? 'You left the battle.' : 'The other commander has left the battle. The field is yours.';
      $('rematch').hidden = !!g.campaign || g.pvp; $('again').textContent = g.campaign ? 'Back to headquarters' : 'Main menu';
      if (g.campaign && !g.harvested) { g.harvested = true; const res = Campaign.harvest(g); $('endp').textContent += ` Your company receives ${res.gain} supplies.` + (Campaign.data.over ? ' The campaign is over.' : res.win ? ` Next: ${Campaign.battle().name}.` : ' The battle will have to be fought again.'); }
      if (this.onBattleEnd) this.onBattleEnd(g);
    }
  }
  endStats(g) {
    const me = FACTIONS[g.playerFaction].short, en = FACTIONS[g.aiFaction].short, cv = g.civ, L = g.logi, a = g.playerTeam, b = 1 - a, c = cv.conduct(a);
    const word = c >= 90 ? 'Clean. The villages will remember who spared them.' : c >= 70 ? 'Hard, but within the laws of war.' : c >= 45 ? 'Heavy-handed. Civilians paid for this battle.' : 'Ruthless. An inquiry will follow.';
    const row = (k, a, b) => `<span>${k}</span><b>${a}</b><b>${b}</b>`;
    return `<span class="h"></span><span class="h">${esc(me)}</span><span class="h">${esc(en)}</span>` +
      row('Men killed', g.dead[a] - L.saved[a], g.dead[b] - L.saved[b]) + row('Wounded saved by medics', L.saved[a], L.saved[b]) + row('Vehicles lost', g.vlost[a], g.vlost[b]) +
      row('Civilians killed', cv.killed[a], cv.killed[b]) + `<span>Civilians who got away</span><b>${cv.escaped}</b><b></b>` +
      `<div class="cs"><b>${c}</b>Conduct · ${word}</div>`;
  }
  // battle log: entries are created once and kept, so their slide-in plays once instead of restarting every frame
  updateLog() {
    const g = this.game, box = $('log'), max = this.touch ? 3 : 6;
    const live = g.logs.filter(l => g.time - l.t < 22).slice(0, max);
    if (!this.logEls) this.logEls = new Map();
    for (const [l, el] of this.logEls) if (!live.includes(l)) { el.remove(); this.logEls.delete(l); }
    live.forEach((l, i) => {
      let el = this.logEls.get(l);
      if (!el) { el = document.createElement('div'); el.className = l.team === this.me ? 'lb' : l.team === 1 - this.me ? 'lr' : ''; el.textContent = l.msg; this.logEls.set(l, el); }
      if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
      const o = clamp(1.4 - (g.time - l.t) / 16, 0, 1).toFixed(2); if (el.style.opacity !== o) el.style.opacity = o;
    });
  }
  loop(t) {
    requestAnimationFrame(tt => this.loop(tt));
    if (!this.game || $('hud').hidden && !this.game.over) { this.last = t; return; }
    const cap = +(loadPref('fps') || 60); if (cap && t - this.last < 1000 / cap - 3) return; // frame cap saves battery
    const dt = clamp((t - this.last) / 1000, 0, 0.1); this.last = t;
    this.fpsN = (this.fpsN || 0) + 1; this.fpsT = (this.fpsT || 0) + dt; if (this.fpsT > 0.5) { if (!$('fps').hidden) $('fps').textContent = `${Math.round(this.fpsN / this.fpsT)} fps · ${Math.round((this.r.rscale || 1) * 100)}%`; this.fpsN = 0; this.fpsT = 0; }
    if (this.pm) this.pm.update(this.paused ? 0 : dt);
    // camera
    const sp = 900 * dt;
    let px = 0, py = 0;
    if (this.keys['arrowup']) py -= sp; if (this.keys['arrowdown']) py += sp;
    if (this.keys['arrowleft']) px -= sp; if (this.keys['arrowright']) px += sp;
    if (this.pm) px = py = 0;
    else if (this.mouseIn && !this.drag && document.hasFocus() && loadPref('edge') !== '0') {
      const m = 10, W = this.cv.clientWidth, H = this.cv.clientHeight;
      if (this.mouse.x < m) px -= sp; else if (this.mouse.x > W - m) px += sp;
      if (this.mouse.y < m) py -= sp; else if (this.mouse.y > H - m) py += sp;
    }
    if (px || py || (this.drag && this.drag.pan)) { if (this.follow) { this.follow = null; this.followClose = false; $('dzfollow').classList.remove('on'); $('followbtn').classList.remove('on'); } }
    if ((px || py) && !this.pm) this.r.panScreen(px, py);
    if (this.camGo) { const c = this.r.cam, k = Math.min(1, dt * 3.5); c.x += (this.camGo.x - c.x) * k; c.y += (this.camGo.y - c.y) * k; if (Math.hypot(this.camGo.x - c.x, this.camGo.y - c.y) < 2) this.camGo = null; }
    if (this.follow) { const s = this.follow, b = s.alive || s.kind === 'veh' ? s : s.body; if (b) { const k = Math.min(1, dt * 4); this.r.cam.x += (b.x - this.r.cam.x) * k; this.r.cam.y += (b.y - this.r.cam.y) * k;
      // a follow camera that settles in close behind him and swings round slowly as he turns
      if (this.followClose) { const r = this.r, want = s.kind === 'veh' ? 26 : 13; r.dist += (want - r.dist) * Math.min(1, dt * 3); const hd = s.kind === 'veh' ? s.hd : (s.face || 0); if (!this.followManual) r.yawT = hd + Math.PI + Math.sin(performance.now() / 9000) * 0.5; } } }
    const D = this.drv;
    if (D && this.seekTo > this.game.tick) { // replay fast-forward: as many ticks as fit in a frame
      const t0 = performance.now(); while (this.game.tick < this.seekTo && performance.now() - t0 < 40 && D.step()) {}
      if (this.game.tick >= this.seekTo || D.done) this.seekTo = 0; this.acc = 0;
    } else if (D && !this.paused && !this.game.over) {
      this.acc += dt * this.speed;
      const step = TICK, cap = D.mode === 'replay' ? 20 : 8; let n = 0, stalled = false;
      while (this.acc >= step && n++ < cap) { if (!D.step()) { stalled = true; this.acc = Math.min(this.acc, step * 2); break; } this.acc -= step; }
      if (n >= cap) this.acc = 0;
      if (D.linked) { D.stallT = stalled ? D.stallT + dt : 0; $('stalltag').hidden = D.stallT < 1; }
    }
    if (D && D.mode === 'replay') this.replayTick();
    if (this.game.fogPolys !== this.lastPolys) { this.lastPolys = this.game.fogPolys; this.r.updateFog(); }
    this.r.draw(this, dt); this.drawDeployZone();
    this.hudT = (this.hudT || 0) - dt;
    if (this.hudT <= 0) { this.hudT = 0.2; this.hud(); this.r.drawMinimap($('mini'), this); }
  }
}

const TIPS = [
  'Shelled houses burn and sag before they fall. A building on fire will not shelter a squad for long.',
  'Zoom in and click any soldier to read his personnel file. The fallen carry their papers too.',
  'Machine guns win firefights by pinning the enemy first. Move riflemen up while the MG keeps their heads down.',
  'Never show a tank its flank. Side and rear armour are a fraction of the front.',
  'Woods and hedgerows hide your men, but only stone walls and buildings stop bullets.',
  'Artillery takes several seconds to land and scatters widely. Keep your own men clear.',
  'A burning wreck blocks sight. Use the smoke to cross open ground.',
  'Holding more flags than the enemy bleeds their reserves every second.',
  'Squads that stop pick cover facing the enemy: walls, houses, rubble, hedge banks, wrecks and folds in the ground. Cover only counts from the side it faces.',
  'If a squad is flanked it shifts position on its own. Hit it from two sides to pry it loose, or throw a grenade over the wall.',
];
// the battalion line at the top of the selection panel: patch, full designation
function bnHead(u) { const b = u.bn; if (!b) return ''; return `<div class="bnhead"><img src="${bnUrl(u)}" alt=""><span><b>${esc(b.name)}</b>${b.tac ? `<em>${/^\d+$/.test(b.tac) ? 'Vehicle ' : ''}${esc(b.tac)}</em>` : ''}</span></div>`; }
function activityOf(s) {
  if (!s.alive) return '';
  const now = G.time;
  if (s.cower) return 'Cowering, frozen';
  if (s.evade && now >= s.evade.t0) return 'Scrambling from a grenade';
  if (s.duck) return 'Ducking behind cover';
  if ((s.hold || s.dash) && s.moving) return 'Dashing for cover';
  if (s.moving) return s.pose === 'prone' ? 'Crawling' : s.run ? 'Running' : s.pose === 'crouch' ? 'Moving crouched' : 'Advancing';
  if (now - s.lastShot < 2) return s.pose === 'prone' ? 'Firing, prone' : 'Firing';
  if (s.fear > 70) return 'Pinned down';
  return s.pose === 'prone' ? 'Lying prone' : s.pose === 'crouch' ? 'Kneeling, watching' : 'Standing watch';
}
function loadPref(k) { try { return localStorage.getItem('fl91.' + k); } catch (e) { return null; } }
function savePref(k, v) { try { localStorage.setItem('fl91.' + k, v); } catch (e) { /* storage blocked */ } }
// app icon: dark olive tile, gold fault line splitting it, red/blue halves
function drawAppIcon(S) {
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), k = S / 256;
  const bg = x.createLinearGradient(0, 0, 0, S); bg.addColorStop(0, '#3b3d2a'); bg.addColorStop(1, '#1d1d17'); x.fillStyle = bg; x.fillRect(0, 0, S, S);
  const crack = [[150, -4], [138, 52], [158, 92], [120, 140], [140, 176], [104, 214], [116, 260]];
  const half = (side, col) => { x.beginPath(); x.moveTo(side ? S : 0, 0); crack.forEach(([a, b]) => x.lineTo(a * k, b * k)); x.lineTo(side ? S : 0, S); x.closePath(); x.fillStyle = col; x.fill(); };
  half(0, 'rgba(120,180,245,.16)'); half(1, 'rgba(240,96,80,.16)');
  x.strokeStyle = '#e3b54c'; x.lineWidth = 9 * k; x.lineJoin = 'miter'; x.beginPath(); crack.forEach(([a, b], i) => i ? x.lineTo(a * k, b * k) : x.moveTo(a * k, b * k)); x.stroke();
  x.fillStyle = '#efe6c8'; x.font = `900 ${92 * k}px "Big Shoulders Stencil Display", Impact, "Arial Black", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.fillText("'91", 128 * k, 222 * k);
  x.fillStyle = '#e3b54c'; x.fillRect(36 * k, 40 * k, 52 * k, 10 * k); x.fillRect(36 * k, 40 * k, 10 * k, 64 * k); x.fillRect(36 * k, 68 * k, 36 * k, 10 * k);
  return c.toDataURL('image/png');
}
function abbr(s) {
  if (s.at) return s.at === WEAPONS.osa ? 'OSA' : s.at === WEAPONS.rpg7 ? 'RPG' : 'ZOL';
  const t = s.w.type, r = s.role;
  if (r === 'Squad leader') return 'SL';
  if (t === 'mg') return 'MG'; if (t === 'sniper') return 'SN'; if (t === 'mortar') return 'MOR';
  if (r.startsWith('Crew')) return 'CRW'; if (r === 'Spotter') return 'SPT';
  return s.wk === 'm48' ? 'BLT' : s.wk === 'm59' ? 'SKS' : 'AR';
}
let ui;
window.addEventListener('DOMContentLoaded', () => { ui = new UI(); });
