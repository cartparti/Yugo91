'use strict';
// ---------- the order book, the link between two machines, and the replay ----------
// Every player action that changes the battle is a command that runs inside a fixed simulation
// tick, with the battle's own seeded dice. Two linked machines therefore run the same battle side
// by side from the same orders (lockstep), and a finished battle can be played again from its seed
// and its order book.
const TICK = 1 / 30, LINK_DELAY = 6, KEY_EVERY = 150, LINK_VER = 13;

function simCtx(g, fn) { const p = RNG; RNG = g.rng; try { return fn(); } finally { RNG = p; } }

Object.assign(Game.prototype, {
  unitById(id) { for (const u of this.units) if (u.id === id) return u; return null; },
  exec(c) {
    const T = c.t, us = (c.u || []).map(id => this.unitById(id)).filter(u => u && u.alive && u.team === T);
    switch (c.k) {
      case 'mv': {
        if (this.deploy) { let ok = 0; us.forEach((u, i) => { const o = (i - (us.length - 1) / 2) * 18; if (this.deployMove(u, c.x + Math.sin(c.a) * o, c.y - Math.cos(c.a) * o)) ok++; }); return ok ? true : 'Place your forces inside the blue zone'; }
        if (!us.length) return false;
        const cx = us.reduce((s, u) => s + u.x, 0) / us.length, cy = us.reduce((s, u) => s + u.y, 0) / us.length, ang = Math.atan2(c.y - cy, c.x - cx) + Math.PI / 2;
        us.forEach((u, i) => { const o = (i - (us.length - 1) / 2) * (us.length > 1 ? 22 : 0); let m = c.m; if (m === 'reverse' && u.kind !== 'veh') m = 'move'; u.order(c.x + Math.cos(ang) * o, c.y + Math.sin(ang) * o, m); });
        return true;
      }
      case 'afire': { if (!isFinite(c.x) || !isFinite(c.y)) return false; for (const u of us) if (u.fireAt) u.fireAt(+c.x, +c.y); return true; }
      case 'atk': { const e = this.unitById(c.e); if (!e || !e.alive) return false; for (const u of us) u.attack(e); return true; }
      case 'stop': for (const u of us) u.stop(); return true;
      case 'hold': for (const u of us) u.holdFire = !!c.on; return true;
      case 'eng': { let msg = true; for (const u of us) if (u.eng) { const r = this.logi.task(u, c.o, c.x, c.y); if (r !== true) msg = r; } return msg; }
      case 'unit': return this.inZone(T, c.x, c.y) && this.callIn(T, c.id, c.x, c.y) ? true : 'Not enough command points or still on cooldown';
      case 'arty': return this.callArty(T, c.id, c.x, c.y) ? true : 'Not enough command points or battery reloading';
      case 'air': return this.air.canTarget(T, c.id, c.x, c.y) && this.air.call(T, c.id, c.x, c.y) ? true : 'Not enough command points or aircraft not ready';
      case 'go': {
        const r = this.ready || (this.ready = [false, false]); r[T] = true;
        if (!this.pvp || (r[0] && r[1])) this.beginBattle();
        else this.log(T === this.playerTeam ? 'Deployed. Waiting for the other commander.' : 'The other commander has deployed.', -1);
        return true;
      }
      case 'key': this.applyKey(c.key, true); return true;
    }
    return false;
  },
  // one tick: the orders for this tick, then the world
  step(cmds) {
    simCtx(this, () => {
      if (cmds) for (const c of cmds) { const r = this.exec(c); if (r !== true && r && c.t === this.playerTeam && this.onCmdMsg) this.onCmdMsg(r); }
      this.update(TICK);
    });
    this.tick++;
  },
  // the state that matters, to put two machines (or a replay) back in step if they drift
  keyframe() {
    const s = [], v = [];
    for (const sq of this.squads) for (const m of sq.soldiers) s.push(m.id, m.alive ? 1 : 0, m.x, m.y, m.hp);
    for (const u of this.vehicles) if (u.alive) v.push(u.id, u.x, u.y, u.hp, u.hd);
    return { t: this.tick, uid: UID, h: this.stateHash(), s, v, p: this.points.slice(), k: this.tickets.slice(), f: this.map.flags.map(f => [f.owner, f.prog]) };
  },
  applyKey(k, hard) {
    const near = (a, b) => Math.abs(a - b) < (hard ? 1e-9 : 0.08);
    const sm = new Map(); for (let i = 0; i < k.s.length; i += 5) sm.set(k.s[i], i);
    for (const sq of this.squads) for (const m of sq.soldiers) {
      const i = sm.get(m.id); if (i === undefined || !m.alive) continue;
      if (!k.s[i + 1]) { this.blastCtx = null; m.hit(1e4, null); continue; }
      if (!near(m.x, k.s[i + 2]) || !near(m.y, k.s[i + 3])) { m.x = k.s[i + 2]; m.y = k.s[i + 3]; }
      if (!near(m.hp, k.s[i + 4])) m.hp = k.s[i + 4];
    }
    const vm = new Map(); for (let i = 0; i < k.v.length; i += 5) vm.set(k.v[i], i);
    for (const u of this.vehicles) {
      if (!u.alive) continue; const i = vm.get(u.id);
      if (i === undefined) { if (u.id < k.uid) { u.hp = 0; this.destroyVehicle(u, null, 'unknown causes'); } continue; }
      if (!near(u.x, k.v[i + 1]) || !near(u.y, k.v[i + 2])) { u.x = k.v[i + 1]; u.y = k.v[i + 2]; }
      if (!near(u.hp, k.v[i + 3])) u.hp = k.v[i + 3]; if (!near(u.hd, k.v[i + 4])) u.hd = k.v[i + 4];
    }
    this.points = k.p.slice(); this.tickets = k.k.slice();
    k.f.forEach((f, i) => { const fl = this.map.flags[i]; if (fl) { fl.owner = f[0]; fl.prog = f[1]; } });
    if (this.units.some(u => !u.alive)) this.rebuildLists();
  },
  stateHash() {
    let h = (this.tick | 0) ^ 0x811c9dc5; const mix = v => { h = Math.imul(h ^ (Math.round(v * 64) | 0), 16777619) >>> 0; };
    for (const sq of this.squads) for (const m of sq.soldiers) if (m.alive) { mix(m.x); mix(m.y); mix(m.hp); }
    for (const v of this.vehicles) if (v.alive) { mix(v.x); mix(v.y); mix(v.hp); }
    mix(this.tickets[0]); mix(this.tickets[1]); mix(this.points[0]); mix(this.points[1]);
    return h;
  },
});

// ---------- driver: decides which orders run on which tick ----------
// solo: your orders run on the next tick and go in the order book.
// host/guest: your orders run LINK_DELAY ticks ahead on both machines; a tick waits until the other
//   machine's orders for it have arrived. The host compares a checksum every second and, if the two
//   battles have drifted apart, puts both back on the host's state.
// replay: the order book plays back; snapshots taken during the battle correct any drift.
class Driver {
  constructor(g, mode, link) {
    this.g = g; this.mode = mode; this.link = link; this.local = []; this.mine = new Map(); this.remote = new Map();
    this.hashes = new Map(); this.rhash = new Map(); this.keyT = -1e9; this.stallT = 0; this.drifts = 0;
    this.rec = mode === 'replay' ? null : { v: LINK_VER, opts: null, cmds: [], keys: [], events: [], end: 0 };
    if (this.rec) { const L = g.log.bind(g), rec = this.rec; g.log = (msg, team) => { L(msg, team); if (rec.events.length < 600 && (team === 0 || team === 1 || /captured|collaps|shot down|bridge/i.test(msg))) rec.events.push([g.tick, msg, team]); }; }
    if (link) { link.onmsg = m => this.onMsg(m); link.drain(); }
  }
  get linked() { return this.mode === 'host' || this.mode === 'guest'; }
  queue(c) { if (this.mode === 'replay') return false; c.t = this.g.playerTeam; this.local.push(c); return true; }
  record(T, cmds) { if (!this.rec) return; for (const c of cmds) this.rec.cmds.push([T, c]); if (T % KEY_EVERY === 0 && T > 0 && !this.g.deploy) this.rec.keys.push(this.g.keyframe()); this.rec.end = T + 1; }
  // run one tick if its orders are in; false means wait
  step() {
    const g = this.g, T = g.tick;
    if (this.mode === 'replay') return this.replayStep();
    if (!this.linked) { const c = this.local.splice(0); this.record(T, c); g.step(c); return true; }
    if (this.sentFor !== T) {
      this.sentFor = T; const c = this.local.splice(0);
      if (this.mode === 'host' && this.needKey) { this.needKey = false; c.push({ k: 'key', t: g.playerTeam, key: g.keyframe() }); }
      const pkt = { k: 't', t: T + LINK_DELAY, c };
      if (T % 30 === 0) { const h = g.stateHash(); this.hashes.set(T, h); pkt.h = [T, h]; this.checkHash(T); }
      this.mine.set(T + LINK_DELAY, c); this.link.send(pkt);
    }
    if (T >= LINK_DELAY && !this.remote.has(T)) return false;
    const a = this.mine.get(T) || [], b = this.remote.get(T) || [];
    const cmds = g.playerTeam === 0 ? a.concat(b) : b.concat(a); // team 0's orders first, on both machines
    this.mine.delete(T); this.remote.delete(T); this.record(T, cmds); g.step(cmds); return true;
  }
  checkHash(T) {
    if (!this.hashes.has(T) || !this.rhash.has(T)) return;
    const ok = this.hashes.get(T) === this.rhash.get(T); this.hashes.delete(T); this.rhash.delete(T);
    for (const k of this.hashes.keys()) if (k < T - 300) this.hashes.delete(k);
    if (!ok) { this.drifts++; if (this.mode === 'host' && this.g.tick - this.keyT > 90) { this.keyT = this.g.tick; this.needKey = true; } }
  }
  onMsg(m) {
    if (m.k === 't') { this.remote.set(m.t, m.c || []); if (m.h) { this.rhash.set(m.h[0], m.h[1]); this.checkHash(m.h[0]); } }
    else if (m.k === 'bye') { this.peerGone = 'left'; if (!this.g.over) { const t = this.g.playerTeam; this.g.over = { win: true, winner: t, quit: 1 - t }; this.g.log('The other commander has left the battle.', -1); } }
    else if (m.k === 'chat' && this.onChat) this.onChat(m.s);
  }
  // ---- replay ----
  startReplay(rec) {
    this.src = rec; this.ci = 0; this.ki = 0; this.done = false;
  }
  replayStep() {
    const g = this.g, T = g.tick, r = this.src; if (!r || T >= r.end) { this.done = true; return false; }
    const cmds = []; while (this.ci < r.cmds.length && r.cmds[this.ci][0] === T) cmds.push(r.cmds[this.ci++][1]);
    while (this.ci < r.cmds.length && r.cmds[this.ci][0] < T) this.ci++;
    g.step(cmds);
    while (this.ki < r.keys.length && r.keys[this.ki].t <= g.tick) { const k = r.keys[this.ki++]; if (k.t === g.tick) { if (g.stateHash() !== k.h) this.drifts++; else this.synced = (this.synced || 0) + 1; simCtx(g, () => g.applyKey(k, false)); } }
    return true;
  }
}

// ---------- the link: WebRTC with copy-and-paste codes, so no server is needed ----------
async function packCode(desc) {
  const raw = new TextEncoder().encode(JSON.stringify({ t: desc.type, s: desc.sdp, v: LINK_VER }));
  let bytes = raw, tag = 'FL0.';
  if (window.CompressionStream) { try { const cs = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw')); bytes = new Uint8Array(await new Response(cs).arrayBuffer()); tag = 'FL1.'; } catch (e) { bytes = raw; tag = 'FL0.'; } }
  let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return tag + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function unpackCode(code) {
  code = (code || '').replace(/\s+/g, ''); const tag = code.slice(0, 4); if (tag !== 'FL0.' && tag !== 'FL1.') throw new Error('That does not look like a Fault Line code.');
  let b = code.slice(4).replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '=';
  const s = atob(b), bytes = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  let out = bytes;
  if (tag === 'FL1.') { const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')); out = new Uint8Array(await new Response(ds).arrayBuffer()); }
  const o = JSON.parse(new TextDecoder().decode(out));
  if (o.v !== LINK_VER) throw new Error('The other player is on a different version of the game. Both of you reload to update.');
  return { type: o.t, sdp: o.s };
}
class Link {
  constructor() {
    this.pc = new RTCPeerConnection({ iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] });
    this.onmsg = null; this.onopen = null; this.onclose = null; this.open = false; this.queue = [];
    this.pc.onconnectionstatechange = () => { const s = this.pc.connectionState; if ((s === 'failed' || s === 'closed' || s === 'disconnected') && this.onclose) this.onclose(s); };
  }
  wire(ch) {
    this.ch = ch;
    ch.onopen = () => { this.open = true; if (this.onopen) this.onopen(); };
    ch.onclose = () => { this.open = false; if (this.onclose) this.onclose('closed'); };
    ch.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } if (m.k === 'hello' || m.k === 'start') { if (this.onctl) this.onctl(m); return; } if (this.onmsg) this.onmsg(m); else this.queue.push(m); };
  }
  gathered() {
    return new Promise(res => {
      if (this.pc.iceGatheringState === 'complete') return res();
      const done = () => { clearTimeout(to); this.pc.removeEventListener('icegatheringstatechange', chk); res(); };
      const chk = () => { if (this.pc.iceGatheringState === 'complete') done(); };
      const to = setTimeout(done, 5000); this.pc.addEventListener('icegatheringstatechange', chk);
    });
  }
  async host() { this.wire(this.pc.createDataChannel('fl91', { ordered: true })); await this.pc.setLocalDescription(await this.pc.createOffer()); await this.gathered(); return packCode(this.pc.localDescription); }
  async join(code) { this.pc.ondatachannel = e => this.wire(e.channel); await this.pc.setRemoteDescription(await unpackCode(code)); await this.pc.setLocalDescription(await this.pc.createAnswer()); await this.gathered(); return packCode(this.pc.localDescription); }
  async accept(code) { const d = await unpackCode(code); if (d.type !== 'answer') throw new Error('Paste the reply code from the other player, not your own invitation.'); await this.pc.setRemoteDescription(d); }
  send(o) { if (this.ch && this.ch.readyState === 'open') this.ch.send(JSON.stringify(o)); }
  drain() { const q = this.queue; this.queue = []; for (const m of q) if (this.onmsg) this.onmsg(m); }
  close() { try { this.send({ k: 'bye' }); } catch (e) {} setTimeout(() => { try { this.ch && this.ch.close(); this.pc.close(); } catch (e) {} }, 200); }
}

// ---------- the Two players page ----------
function renderLinkPage(menu) {
  const el = $('lnk'), ui = menu.ui, L = menu.link || (menu.link = { step: 'pick' });
  const E = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const o = menu.opts, fac = ui.choice.faction, F = FACTIONS[fac], OF = FACTIONS[fac === 'FNA' ? 'KTO' : 'FNA'];
  const sum = `${F.short} (you, west) against ${OF.short} · ${{ small: 'Patrol', std: 'Company', large: 'Battalion' }[o.size] || 'Company'} · ${{ morning: 'Morning', noon: 'Afternoon', dusk: 'Dusk', night: 'Night' }[o.hour] || 'Afternoon'} · ${o.wx === 'random' ? 'weather by chance' : { clear: 'clear', rain: 'rain', fog: 'fog', snow: 'snow' }[o.wx]} · map ${E($('seed').value)}${o.ins === 'setpiece' ? ' · set-piece deployment' : ''}`;
  const status = L.msg ? `<p class="lnote${L.err ? ' lerr' : ''}">${E(L.msg)}</p>` : '';
  const codeBox = (id, val, label) => `<label class="cap">${label}</label><div class="lcode"><textarea id="${id}" readonly rows="3">${E(val)}</textarea><button class="lcopy" data-copy="${id}">Copy</button></div>`;
  let h = '';
  if (L.step === 'pick') h = `<p class="lede">Two commanders, one valley. One of you hosts and takes the west side; the other joins and takes the east. You connect directly, phone to phone or computer to computer, by passing two codes between you in any chat app.</p>
    <div class="lpick"><button class="lbig" id="lhost"><b>Host a battle</b><span>Uses your Skirmish settings: ${E(sum)}</span></button>
    <button class="lbig" id="ljoin"><b>Join a battle</b><span>Paste the invitation code your opponent sent you.</span></button></div>
    <p class="lnote">No server stands between you. Most home and mobile networks connect; some office and campus networks block direct links. No pause, no speed-up and no Point Man in a linked battle.</p>`;
  else if (L.step === 'host') h = `<p class="lede">${E(sum)}</p>${L.offer ? codeBox('loffer', L.offer, '1 · Send this invitation to your opponent') : '<p class="lnote">Making the invitation…</p>'}
    <label class="cap">2 · Paste their reply code</label><div class="lcode"><textarea id="lans" rows="3" placeholder="FL1.…">${E(L.ansIn || '')}</textarea><button id="lacc">Connect</button></div>${status}<button class="mback2" id="lcancel">Cancel</button>`;
  else if (L.step === 'join') h = `<p class="lede">You will command the east side.</p>
    <label class="cap">1 · Paste the invitation code</label><div class="lcode"><textarea id="loff" rows="3" placeholder="FL1.…">${E(L.offIn || '')}</textarea><button id="lmk">Make reply</button></div>
    ${L.answer ? codeBox('lanswer', L.answer, '2 · Send this reply back, then wait here') : ''}${status}<button class="mback2" id="lcancel">Cancel</button>`;
  el.innerHTML = h;
  const re = () => renderLinkPage(menu), fail = e => { L.msg = e && e.message ? e.message : String(e); L.err = true; re(); };
  const reset = () => { if (L.link) L.link.close(); menu.link = { step: 'pick' }; re(); };
  el.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => { const t = $(b.dataset.copy); t.select(); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => { b.textContent = 'Copied'; }, () => { document.execCommand('copy'); b.textContent = 'Copied'; }); }));
  const lc = $('lcancel'); if (lc) lc.addEventListener('click', reset);
  const opened = (lk, role) => {
    lk.onclose = () => { if (ui.drv && ui.drv.link === lk && ui.game && !ui.game.over) { ui.drv.onMsg({ k: 'bye' }); ui.flashMsg('The link to the other commander was lost.'); } else if (!ui.game) { L.msg = 'The link closed.'; L.err = true; re(); } };
    lk.onctl = m => {
      if (m.k === 'hello' && role === 'host') {
        const b = menu.battleOpts(); delete b.force; if (b.ins !== 'setpiece') b.ins = 'line';
        const opts = { ...b, faction: fac, diff: 1, seed: parseInt($('seed').value, 10) || 1234, pvp: { me: 0 } };
        lk.send({ k: 'start', opts: { ...opts, pvp: { me: 1 } } }); menu.link = { step: 'pick' }; ui.startLinked(opts, lk);
      } else if (m.k === 'start' && role === 'guest') { menu.link = { step: 'pick' }; ui.startLinked(m.opts, lk); }
    };
    lk.onopen = () => { L.msg = 'Connected.'; L.err = false; re(); if (role === 'guest') lk.send({ k: 'hello', v: LINK_VER }); };
  };
  const lh = $('lhost'); if (lh) lh.addEventListener('click', () => {
    if (!window.RTCPeerConnection) return fail('This browser cannot make direct links.');
    const lk = new Link(); menu.link = { step: 'host', link: lk }; const M = menu.link; opened(lk, 'host'); re();
    lk.host().then(code => { M.offer = code; if (menu.link === M) re(); }, e => { M.msg = e.message; M.err = true; re(); });
  });
  const lj = $('ljoin'); if (lj) lj.addEventListener('click', () => { menu.link = { step: 'join' }; re(); });
  const la = $('lacc'); if (la) la.addEventListener('click', () => { L.msg = 'Connecting…'; L.err = false; const v = $('lans').value; L.ansIn = v; re(); L.link.accept(v).catch(fail); });
  const lm = $('lmk'); if (lm) lm.addEventListener('click', () => {
    const v = $('loff').value; if (!v.trim()) return; L.offIn = v;
    if (L.link) L.link.close(); const lk = new Link(); L.link = lk; opened(lk, 'guest'); L.msg = 'Making the reply…'; L.err = false; re();
    lk.join(v).then(code => { L.answer = code; L.msg = 'Waiting for the host to connect…'; re(); }, fail);
  });
}

// what the player is shown: everything in a replay, what his side can see otherwise
Object.assign(Game.prototype, {
  seenU(u, t) { return this.reveal || this.visibleTo(u, t); },
  seenS(s, t) { return this.reveal || this.soldierVisible(s, t); },
});
