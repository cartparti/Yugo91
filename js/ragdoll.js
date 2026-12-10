'use strict';
// ---------- verlet ragdolls for the fallen (renderer only) ----------
// joints: 0 pelvis, 1 chest, 2 head, 3 hipL, 4 kneeL, 5 ankleL, 6 hipR, 7 kneeR, 8 ankleR,
//         9 shoulderA, 10 elbowA, 11 wristA, 12 shoulderB, 13 elbowB, 14 wristB, 15 weapon butt, 16 weapon muzzle
const RJ_REST = [[0, 0.95, 0], [0, 1.42, 0], [0.015, 1.6, 0], [0, 0.92, 0.1], [0.02, 0.5, 0.1], [0, 0.1, 0.1], [0, 0.92, -0.1], [0.02, 0.5, -0.1], [0, 0.1, -0.1],
  [0, 1.41, -0.2], [0.1, 1.2, -0.24], [0.28, 1.34, -0.11], [0, 1.41, 0.2], [0.17, 1.2, 0.17], [0.48, 1.35, -0.08], [-0.05, 1.38, -0.1], [0.95, 1.41, -0.1]];
const RJ_BONE = [0, 1, 1, 0, 3, 4, 0, 5, 6, 2, 2, 2, 2, 2, 2, 2, 2];
const RJ_RAD = [0.13, 0.13, 0.11, 0.08, 0.07, 0.06, 0.08, 0.07, 0.06, 0.07, 0.05, 0.05, 0.07, 0.05, 0.05, 0.03, 0.03];
const RAG_SEG = [[0, 3], [0, 6], [3, 6], [3, 4], [4, 5], [6, 7], [7, 8], [0, 1], [1, 2], [1, 9], [1, 12], [9, 12], [9, 10], [10, 11], [12, 13], [13, 14],
  [3, 1], [6, 1], [3, 9], [6, 12], [3, 12], [6, 9], [0, 9], [0, 12], [2, 9], [2, 12], [15, 16]];
const RAG_MIN = [[3, 5, 0.42], [6, 8, 0.42], [9, 11, 0.16], [12, 14, 0.2], [0, 2, 0.5], [2, 4, 0.5], [2, 7, 0.5], [5, 8, 0.12], [4, 7, 0.1], [11, 2, 0.12], [14, 2, 0.12]];
// how much of the standing pose each joint holds while the muscles let go: ankles none (they stay planted), knees little
const RAG_TONE = [0, 0.09, 0.08, 0.03, 0.012, 0, 0.03, 0.012, 0, 0.06, 0.03, 0.02, 0.06, 0.03, 0.02, 0.02, 0.02];
// parts: [origin joint, axis from, axis to, side from, side to]
const RAG_PART = [[0, 0, 1, 6, 3], [1, 0, 1, 9, 12], [1, 1, 2, 9, 12], [3, 3, 4, 6, 3], [4, 4, 5, 6, 3], [6, 6, 7, 6, 3], [7, 7, 8, 6, 3], [9, 9, 10, 9, 12], [10, 10, 11, 9, 12], [12, 12, 13, 9, 12], [13, 13, 14, 9, 12]];

// CPU port of the soldier shader's pose for joint positions (alive poses only)
function ragPosePoint(j, A, B, C, out) {
  const ph = A[0], mv = A[1], rn = A[2], aim = A[3], cr = B[0], pr = B[1], rc = B[3], idle = 0, bone = RJ_BONE[j];
  let x = RJ_REST[j][0], y = RJ_REST[j][1], z = RJ_REST[j][2];
  const rz = (a, px, py, ox, oy) => { const c = Math.cos(a), s = Math.sin(a), dx = px - ox, dy = py - oy; return [c * dx - s * dy + ox, s * dx + c * dy + oy]; };
  const sw = Math.sin(ph), amp = (0.48 * mv + 0.2 * rn) * (1 - 0.6 * pr);
  let thL = sw * amp, thR = -sw * amp; const kb = (0.95 * mv + 0.45 * rn) * (1 - pr);
  let knL = -Math.max(0, Math.sin(ph + 1.7)) * kb - 0.08 * mv, knR = -Math.max(0, Math.sin(ph + 1.7 + Math.PI)) * kb - 0.08 * mv;
  thR += cr * 1.4; knR -= cr * 1.45; thL -= cr * 0.3; knL -= cr * 1.5;
  knL -= Math.max(0, sw) * pr * mv; knR -= Math.max(0, -sw) * pr * mv; thL += sw * 0.25 * pr * mv; thR -= sw * 0.25 * pr * mv;
  if (bone > 2.5) {
    const L = bone < 4.5, hz = L ? 0.1 : -0.1;
    if (bone === 4 || bone === 6) [x, y] = rz(L ? knL : knR, x, y, 0.02, 0.5);
    [x, y] = rz(L ? thL : thR, x, y, 0, 0.92); void hz;
  }
  if (bone === 2) { const aa = (-0.72 * (1 - aim)) + rc * 0.16 - rn * 0.25 + sw * 0.05 * mv + pr * 1.5708 + Math.sin(ph) * 0.35 * pr * mv; [x, y] = rz(aa, x, y, 0, 1.4); x -= rc * 0.07; }
  if (bone >= 1 && bone <= 2) { const lean = 0.08 * mv + 0.3 * rn + 0.12 * cr; const c = Math.cos(sw * 0.05 * mv), s = Math.sin(sw * 0.05 * mv), dy = y - 0.93, dz = z; y = c * dy - s * dz + 0.93; z = s * dy + c * dz; [x, y] = rz(-lean, x, y, 0, 0.93); }
  y += Math.abs(Math.cos(ph)) * (0.045 * mv + 0.06 * rn) * (1 - pr) - 0.42 * cr;
  if (pr > 0.001) { [x, y] = rz(-1.5708 * pr, x, y, 0, 0); y += 0.14 * pr; x -= 0.75 * pr; }
  out[0] = x; out[1] = y; out[2] = z; void idle; void C;
}

class Ragdoll {
  constructor(r, x, h, y, face, sc, A, B, C) {
    this.r = r; this.sc = sc; this.n = 17; this.p = new Float32Array(51); this.o = new Float32Array(51); this.gh = new Float32Array(17);
    const q = [0, 0, 0], cf = Math.cos(face), sf = Math.sin(face);
    for (let j = 0; j < 17; j++) { ragPosePoint(j, A, B, C, q); const lx = q[0] * cf - q[2] * sf, lz = q[0] * sf + q[2] * cf; this.p[j * 3] = x + lx * sc; this.p[j * 3 + 1] = h + q[1] * sc; this.p[j * 3 + 2] = y + lz * sc; }
    this.o.set(this.p);
    this.cons = RAG_SEG.map(([a, b]) => [a, b, this.restD(a, b), 1]);
    this.mins = RAG_MIN.map(([a, b, k]) => [a, b, this.restD(a, b) * k + (k < 0.2 ? 0.25 * sc : 0), 1]);
    this.t = 0; this.calm = 0; this.sleep = false; this.hidden = 0; this.wr = 0; this.wrT = 0; this.seed = Math.random() * 10;
    this.cache = new Float32Array(11 * 16); this.wcache = new Float32Array(16); this.acc = 0;
    this.face = face; this.rel = new Float32Array(51); for (let i = 0; i < 51; i++) this.rel[i] = this.p[i] - this.p[i % 3];
    this.toneK = 0; this.toneT = 0; this.limits = true;
    const f = this.fwd(0, 1, 9, 12); this.fs = (f[0] * cf + f[2] * sf) < 0 ? -1 : 1;
  }
  // the way the chest faces, from the spine and the line of the shoulders (or hips)
  fwd(a, b, l, r) {
    const p = this.p, ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], hx = p[r * 3] - p[l * 3], hy = p[r * 3 + 1] - p[l * 3 + 1], hz = p[r * 3 + 2] - p[l * 3 + 2];
    const fx = uy * hz - uz * hy, fy = uz * hx - ux * hz, fz = ux * hy - uy * hx, n = Math.hypot(fx, fy, fz) || 1, k = (this.fs || 1) / n;
    return [fx * k, fy * k, fz * k];
  }
  // knees only bend forward and elbows only back: keeps a falling man from folding like a puppet
  hinge(a, b, c, f, sign) {
    const p = this.p, A = a * 3, B = b * 3, C = c * 3, mx = (p[A] + p[C]) / 2, my = (p[A + 1] + p[C + 1]) / 2, mz = (p[A + 2] + p[C + 2]) / 2;
    const d = ((p[B] - mx) * f[0] + (p[B + 1] - my) * f[1] + (p[B + 2] - mz) * f[2]) * sign, lim = 0.015 * this.sc;
    if (d >= lim) return; const k = (lim - d) * sign;
    p[B] += f[0] * k; p[B + 1] += f[1] * k; p[B + 2] += f[2] * k;
    p[A] -= f[0] * k * 0.25; p[A + 1] -= f[1] * k * 0.25; p[A + 2] -= f[2] * k * 0.25; p[C] -= f[0] * k * 0.25; p[C + 1] -= f[1] * k * 0.25; p[C + 2] -= f[2] * k * 0.25;
  }
  restD(a, b) { const A = RJ_REST[a], B = RJ_REST[b]; return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) * this.sc; }
  kick(j, vx, vy, vz) { const k = 1 / 60; this.o[j * 3] -= vx * k; this.o[j * 3 + 1] -= vy * k; this.o[j * 3 + 2] -= vz * k; }
  kickAll(vx, vy, vz, from = 0, to = 15) { for (let j = from; j < to; j++) this.kick(j, vx, vy, vz); }
  detach(js) { const S = new Set(js); for (const c of this.cons) if (S.has(c[0]) || S.has(c[1])) c[3] = 0; for (const c of this.mins) if (S.has(c[0]) || S.has(c[1])) c[3] = 0; }
  step() {
    const p = this.p, o = this.o, dt = 1 / 60, g = -13 * dt * dt, n = this.n;
    for (let j = 0; j < n; j++) { const i = j * 3; this.gh[j] = this.r.hAt(p[i], p[i + 2]) + RJ_RAD[j] * this.sc; }
    if (this.wr > 0 && this.t < this.wrT) { // the dying: legs draw up, arms reach, the body rolls
      const w = this.wr * (1 - this.t / this.wrT), t = this.t + this.seed, k = 1 / 60;
      const up = (j, v) => { o[j * 3 + 1] -= v * k; };
      up(4, w * 2.2 * Math.max(0, Math.sin(t * 2.3))); up(7, w * 1.8 * Math.max(0, Math.sin(t * 1.9 + 2)));
      up(11, w * 2.6 * Math.max(0, Math.sin(t * 1.4 + 1))); up(14, w * 1.6 * Math.max(0, Math.sin(t * 1.1 + 4)));
      up(2, w * 1.2 * Math.max(0, Math.sin(t * 0.9))); o[3] += Math.sin(t * 0.7) * w * 0.004; o[5] -= Math.cos(t * 0.6) * w * 0.004;
    }
    for (let j = 0; j < n; j++) { const i = j * 3; const vx = (p[i] - o[i]) * 0.995, vy = (p[i + 1] - o[i + 1]) * 0.995, vz = (p[i + 2] - o[i + 2]) * 0.995; o[i] = p[i]; o[i + 1] = p[i + 1]; o[i + 2] = p[i + 2]; p[i] += vx; p[i + 1] += vy + g; p[i + 2] += vz; }
    // the last of his muscle tone: the trunk stays over the hips a moment while the knees give, then everything goes slack
    if (this.t < this.toneT) {
      const k = this.toneK * Math.pow(1 - this.t / this.toneT, 1.5), W = RAG_TONE;
      for (let j = 1; j < n; j++) { const w = W[j] * k; if (!w) continue; const i = j * 3; p[i] += (p[0] + this.rel[i] - p[i]) * w; p[i + 1] += (p[1] + this.rel[i + 1] - p[i + 1]) * w; p[i + 2] += (p[2] + this.rel[i + 2] - p[i + 2]) * w; }
    }
    for (let it = 0; it < 8; it++) {
      for (const c of this.cons) { if (!c[3]) continue; const a = c[0] * 3, b = c[1] * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, k = (d - c[2]) / d * 0.5; p[a] += dx * k; p[a + 1] += dy * k; p[a + 2] += dz * k; p[b] -= dx * k; p[b + 1] -= dy * k; p[b + 2] -= dz * k; }
      for (const c of this.mins) { if (!c[3]) continue; const a = c[0] * 3, b = c[1] * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; if (d >= c[2]) continue; const k = (d - c[2]) / d * 0.5; p[a] += dx * k; p[a + 1] += dy * k; p[a + 2] += dz * k; p[b] -= dx * k; p[b + 1] -= dy * k; p[b + 2] -= dz * k; }
      if (this.limits && (it & 1)) { const fh = this.fwd(0, 1, 6, 3), ft = this.fwd(0, 1, 9, 12);
        if (!(this.hidden & 24)) this.hinge(3, 4, 5, fh, 1); if (!(this.hidden & 96)) this.hinge(6, 7, 8, fh, 1);
        this.hinge(9, 10, 11, ft, -1); this.hinge(12, 13, 14, ft, -1); }
      for (let j = 0; j < n; j++) { const i = j * 3 + 1; if (p[i] < this.gh[j]) p[i] = this.gh[j]; }
    }
    let e = 0;
    for (let j = 0; j < n; j++) { const i = j * 3; if (p[i + 1] <= this.gh[j] + 0.01) { o[i] = lerp(o[i], p[i], 0.35); o[i + 2] = lerp(o[i + 2], p[i + 2], 0.35); if (o[i + 1] < p[i + 1] - 0.0) o[i + 1] = p[i + 1]; } const vx = p[i] - o[i], vy = p[i + 1] - o[i + 1], vz = p[i + 2] - o[i + 2]; e += vx * vx + vy * vy + vz * vz; }
    this.t += dt; this.calm = e < 2e-6 ? this.calm + 1 : 0;
    const writhing = this.wr > 0 && this.t < this.wrT;
    if (!writhing && ((this.calm > 40 && this.t > 1.5) || (this.t > 4 && e < 6e-5) || this.t > 9)) this.sleep = true;
    if (this.t > 40) this.sleep = true;
  }
  update(dt) { if (this.sleep) return false; this.acc += dt; let n = 0; while (this.acc >= 1 / 60 && n < 4) { this.acc -= 1 / 60; this.step(); n++; } if (n >= 4) this.acc = 0; this.frames(); return true; }
  settle(steps) { for (let i = 0; i < steps && !this.sleep; i++) this.step(); this.frames(); }
  joint(j) { return [this.p[j * 3], this.p[j * 3 + 1], this.p[j * 3 + 2]]; }
  // rigid frame of each part from its joints; geometry stays in rest-pose model space
  static basis(ax, ay, az, sx, sy, sz, out, off) {
    let l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
    let cx = ay * sz - az * sy, cy = az * sx - ax * sz, cz = ax * sy - ay * sx; l = Math.hypot(cx, cy, cz) || 1; cx /= l; cy /= l; cz /= l;
    const bx = cy * az - cz * ay, by = cz * ax - cx * az, bz = cx * ay - cy * ax;
    out[off] = ax; out[off + 1] = ay; out[off + 2] = az; out[off + 3] = bx; out[off + 4] = by; out[off + 5] = bz; out[off + 6] = cx; out[off + 7] = cy; out[off + 8] = cz;
  }
  frames() {
    const p = this.p, R = Ragdoll.tmp || (Ragdoll.tmp = new Float32Array(18)), sc = this.sc;
    for (let k = 0; k < 11; k++) {
      const [oj, a0, a1, s0, s1] = RAG_PART[k], A = RJ_REST;
      Ragdoll.basis(A[a1][0] - A[a0][0], A[a1][1] - A[a0][1], A[a1][2] - A[a0][2], A[s1][0] - A[s0][0], A[s1][1] - A[s0][1], A[s1][2] - A[s0][2], R, 0);
      Ragdoll.basis(p[a1 * 3] - p[a0 * 3], p[a1 * 3 + 1] - p[a0 * 3 + 1], p[a1 * 3 + 2] - p[a0 * 3 + 2], p[s1 * 3] - p[s0 * 3], p[s1 * 3 + 1] - p[s0 * 3 + 1], p[s1 * 3 + 2] - p[s0 * 3 + 2], R, 9);
      this.writeM(this.cache, k * 16, R, sc, A[oj], p[oj * 3], p[oj * 3 + 1], p[oj * 3 + 2]);
    }
    // the weapon: a free stick
    const A = RJ_REST, ax = p[48] - p[45], ay = p[49] - p[46], az = p[50] - p[47];
    let sx = -az, sz = ax; if (Math.hypot(sx, sz) < 1e-4) { sx = 1; sz = 0; }
    Ragdoll.basis(A[16][0] - A[15][0], A[16][1] - A[15][1], 0, 0, 0, 1, R, 0); Ragdoll.basis(ax, ay, az, sx, 0, sz, R, 9);
    this.writeM(this.wcache, 0, R, sc, A[15], p[45], p[46], p[47]);
  }
  writeM(out, o, R, sc, rest, px, py, pz) { // M = T(p) * (Rcur * Rrest^T) * S(sc) * T(-rest)
    const q = Ragdoll.q || (Ragdoll.q = new Float32Array(9));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) q[i * 3 + j] = R[9 + i] * R[j] + R[12 + i] * R[3 + j] + R[15 + i] * R[6 + j]; // q[i*3+j] = row i, col j
    for (let j = 0; j < 3; j++) { out[o + j * 4] = q[j] * sc; out[o + j * 4 + 1] = q[3 + j] * sc; out[o + j * 4 + 2] = q[6 + j] * sc; out[o + j * 4 + 3] = 0; }
    out[o + 12] = px - (q[0] * rest[0] + q[1] * rest[1] + q[2] * rest[2]) * sc; out[o + 13] = py - (q[3] * rest[0] + q[4] * rest[1] + q[5] * rest[2]) * sc; out[o + 14] = pz - (q[6] * rest[0] + q[7] * rest[1] + q[8] * rest[2]) * sc; out[o + 15] = 1;
  }
}

Object.assign(Renderer.prototype, {
  // turn a fresh body into a ragdoll, posed as the man was when he was hit
  makeRagdoll(b, st) {
    const s = b.s, a0 = s && this.anim.get(s.id), A = this.tA, B = this.tB, C = this.tC;
    const stag = st.stagger || 0;
    if (a0) { A[0] = a0.ph; A[1] = a0.mv; A[2] = a0.rn; A[3] = a0.aim; B[0] = a0.cr; B[1] = a0.pr; B[2] = 0; B[3] = 0; } else { A.fill(0); B.fill(0); }
    if (stag) { A[1] = 0.4; A[2] = 0; A[3] = 0; B[0] = 0.75; B[1] = 0; }
    const face = a0 ? a0.face : (b.face !== undefined ? b.face : b.a), sc = SOLDIER_SCALE * (a0 ? a0.sc : 1);
    const x = st.x0 !== undefined ? st.x0 : b.x, y = st.y0 !== undefined ? st.y0 : b.y;
    const rd = new Ragdoll(this, x, this.hAt(x, y), y, face, sc, A, B, C);
    // momentum from walking or running
    const run = a0 ? a0.mv * 2.6 + a0.rn * 5 : 0; if (run) rd.kickAll(Math.cos(face) * run * 0.8, 0, Math.sin(face) * run * 0.8, 0, 17);
    const ha = b.ha !== undefined ? b.ha : Math.random() * TAU, hx = Math.cos(ha), hz = Math.sin(ha);
    if (b.br > 0 && !b.crush) { // blast: thrown and tumbling
      const d = dist(x, y, b.bx, b.by), k = clamp(1 - d / b.br, 0, 1), m = (1.2 + k * 5.5) * Math.min(1.3, b.br / 8);
      for (let j = 0; j < 17; j++) { const hgt = RJ_REST[j][1]; rd.kick(j, hx * m * rand(0.8, 1.2), (1.2 + k * 4.5) * rand(0.7, 1.2) * (0.6 + hgt * 0.35), hz * m * rand(0.8, 1.2)); }
      rd.kick(2, rand(-3, 3) * k, 0, rand(-3, 3) * k); rd.kick(5, rand(-4, 4) * k, rand(0, 3), rand(-4, 4) * k); rd.kick(14, rand(-4, 4) * k, rand(0, 3), rand(-4, 4) * k);
    } else if (b.crush) { rd.kickAll(0, -3, 0);
    } else if (stag) { // stumbles, sinks to the knees, pitches forward
      rd.kick(1, Math.cos(face) * 1.4, -0.3, Math.sin(face) * 1.4); rd.kick(2, Math.cos(face) * 1.6, 0, Math.sin(face) * 1.6); rd.toneK = 0.3; rd.toneT = 0.5;
    } else {
      // a bullet does not throw a man: he flinches from the hit, his knees go and he drops, usually forward or twisting aside
      const site = b.site || '', head = site === 'head' || site === 'neck', leg = /leg|pelvis/.test(site), arm = /arm/.test(site);
      const fx = Math.cos(face), fz = Math.sin(face), lx = -fz, lz = fx, side = Math.random() < 0.5 ? -1 : 1, prone = a0 && a0.pr > 0.5;
      const knees = (v, dn) => { rd.kick(4, fx * v, -dn, fz * v); rd.kick(7, fx * v * rand(0.7, 1.2), -dn, fz * v * rand(0.7, 1.2)); };
      if (prone) { rd.kick(2, hx * 0.5, 0.2, hz * 0.5); rd.toneK = 0.2; rd.toneT = 0.3; }
      else if (head) { // everything stops at once: he folds straight down where he stands
        rd.kick(2, hx * rand(1.0, 1.8), 0.2, hz * rand(1.0, 1.8)); knees(rand(0.8, 1.4), 0.6); rd.toneK = 0.06; rd.toneT = 0.25;
      } else if (leg) { // the leg goes from under him and he spills sideways
        const j = /left/.test(site) ? 4 : 7; rd.kick(j, -fx * 0.6 + lx * side * 0.8, -1.2, -fz * 0.6 + lz * side * 0.8);
        rd.kick(1, lx * side * 1.1 + hx * 0.3, 0, lz * side * 1.1 + hz * 0.3); rd.kick(2, lx * side * 1.3, 0, lz * side * 1.3); rd.toneK = 0.5; rd.toneT = 0.7;
      } else { // body or arm: the hit side twists back, the knees buckle, he sinks and pitches over
        const f = rand(0.5, 1.1) * (arm ? 0.6 : 1), sh = /left/.test(site) ? 9 : /right/.test(site) ? 12 : (Math.random() < 0.5 ? 9 : 12), other = sh === 9 ? 12 : 9;
        rd.kick(sh, hx * f * 1.6, 0.1, hz * f * 1.6); rd.kick(other, -hx * f * 0.4, 0, -hz * f * 0.4); rd.kick(1, hx * f * 0.7, 0, hz * f * 0.7);
        knees(rand(0.6, 1.3), rand(0.3, 0.8)); rd.kick(2, fx * rand(0.3, 1.0), 0, fz * rand(0.3, 1.0));
        rd.toneK = rand(0.45, 0.75); rd.toneT = rand(0.6, 1.1);
      }
      rd.kickAll(rand(-0.25, 0.25), 0, rand(-0.25, 0.25));
    }
    // the weapon leaves his hands
    rd.kick(15, rand(-2, 2), rand(0.5, 2.5), rand(-2, 2)); rd.kick(16, rand(-2.5, 2.5), rand(0.5, 3), rand(-2.5, 2.5));
    if (st.noGun) for (const j of [15, 16]) rd.kick(j, hx * 8, 5, hz * 8);
    // dismemberment: hidden parts and freed joints
    const m = st.mask || 0; let hid = 0;
    if (m & 1) { hid |= 1 << 4; rd.detach([5]); } if (m & 2) { hid |= (1 << 3) | (1 << 4); rd.detach([4, 5]); }
    if (m & 4) { hid |= 1 << 6; rd.detach([8]); } if (m & 8) { hid |= (1 << 5) | (1 << 6); rd.detach([7, 8]); }
    if (m & 16) { hid |= 1 << 2; rd.detach([2]); }
    if (m & 32) { hid |= (1 << 9) | (1 << 10); rd.detach([13, 14]); } if (m & 64) { hid |= (1 << 7) | (1 << 8); rd.detach([10, 11]); }
    rd.hidden = hid; rd.wr = st.wr || 0; rd.wrT = st.wrT || 0;
    st.rag = rd; st.rx0 = x; st.ry0 = y;
    if (this.g.time - b.t > 2) rd.settle(900); else rd.frames();
  },
  ragSettled(b, st) { // once he lies still: the pool forms under the chest, papers can be found where he lies
    const rd = st.rag, [cx, , cz] = rd.joint(1), [px, , pz] = rd.joint(0);
    b.x = px; b.y = pz;
    if (this.goreLevel() === 'off' || st.pooled) return; st.pooled = true;
    const fresh = this.g.time - b.t < 60;
    this.addDecal((cx + px) / 2, (cz + pz) / 2, 2, Math.random() * TAU, 0.2, st.poolS || rand(1.0, 1.5), fresh ? rand(14, 28) : 0.01);
    const moved = dist(st.rx0, st.ry0, px, pz); if (moved > 1.5 && fresh) this.addDecal((st.rx0 + px) / 2, (st.ry0 + pz) / 2, 3, Math.atan2(pz - st.ry0, px - st.rx0), 0.3, moved * 0.9 + 0.4, 0.3);
  },
  // a wounded man being dragged to cover: his shoulders follow the rescuer's hands, his legs trail
  dragRagdoll(b, rd) {
    rd.sleep = false; rd.t = Math.min(rd.t, 3); rd.calm = 0;
    const p = rd.p, o = rd.o, ang = Math.atan2(b.hy - b.dy, b.hx - b.dx), ca = Math.cos(ang), sa = Math.sin(ang), h = this.hAt(b.dx, b.dy) + 0.42 * rd.sc;
    const pin = (j, x, y, z, k) => { const i = j * 3; p[i] = lerp(p[i], x, k); p[i + 1] = lerp(p[i + 1], y, k); p[i + 2] = lerp(p[i + 2], z, k); o[i] = lerp(o[i], p[i], 0.6); o[i + 1] = lerp(o[i + 1], p[i + 1], 0.6); o[i + 2] = lerp(o[i + 2], p[i + 2], 0.6); };
    for (const [j, side] of [[9, -1], [12, 1]]) pin(j, b.dx + ca * 0.25 - sa * side * 0.2 * rd.sc, h, b.dy + sa * 0.25 + ca * side * 0.2 * rd.sc, 0.35);
    pin(2, b.dx + ca * 0.4, h + 0.08, b.dy + sa * 0.4, 0.2);
  },
  drawRagdoll(b, st, dt) {
    const rd = st.rag; if (b.drag) this.dragRagdoll(b, rd);
    // the wounded are not still: he stirs, draws a knee up, reaches for the wound
    if (b.s && b.s.p && b.s.p.down && !b.drag && this.goreLevel() !== 'off') { if (rd.sleep || rd.t > rd.wrT - 1) { st.stir = (st.stir || rand(2, 6)) - dt; if (st.stir <= 0) { st.stir = rand(3, 8); rd.sleep = false; rd.calm = 0; rd.t = 0; rd.toneT = 0; rd.wr = rand(0.25, 0.5); rd.wrT = rand(2, 4); } } }
    this.bleedBody(b, st, rd, dt);
    if (!rd.sleep) { rd.update(dt); if (rd.sleep) this.ragSettled(b, st); }
    else if (!st.pooled && this.goreLevel() !== 'off') this.ragSettled(b, st);
    if (!rd.sleep && this.g.time - b.t > 1.2 && !st.pooledEarly && this.goreLevel() !== 'off') { st.pooledEarly = true; }
    const cw = this.crowd, A = this.tA, B = this.tB, C = this.tC, age = this.g.time - b.t;
    A.fill(0); B.fill(0); C[0] = 1; C[1] = st.seed; C[2] = 1; C[3] = st.blood * Math.min(1, 0.4 + age / 8) + (this.goreLevel() !== 'off' ? (SITE_CODE[b.site] || 0) * 128 : 0);
    const M = rd.cache, E = this.ragE || (this.ragE = new Float32Array(16));
    for (let k = 0; k < 11; k++) { if (rd.hidden & (1 << k)) continue; E.set(M.subarray(k * 16, k * 16 + 16)); cw.pushM('rag' + k, E, A, B, C, st.col, st.helm, st.K); }
    E.set(M.subarray(16, 32)); // torso frame carries what is strapped to his back
    if (b.at && st.atk) cw.pushM(st.atk, E, A, B, C, st.col, st.helm, st.K);
    if (b.sl) cw.pushM('radio', E, A, B, C, st.col, st.helm, st.K);
    if (!b.civ) cw.pushM(st.gun || 'm70ab2', rd.wcache, A, B, C, st.col, st.helm, st.K);
  },
});
