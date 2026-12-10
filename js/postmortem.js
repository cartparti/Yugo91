'use strict';
// ---------- the man you were: a field medical report with an anatomy chart of his wounds ----------
// Shown when your Point Man dies. Front and back figures, each wound numbered where it went in,
// the exit where a rifle round went through, and a typed line for each.

const PM_SITE = { // front-view position on a 120 x 300 figure (his left is the viewer's right)
  head: [60, 26], neck: [60, 52], chest: [52, 88], abdomen: [60, 126], pelvis: [60, 156],
  'left arm': [101, 106], 'right arm': [19, 106], 'left leg': [85, 222], 'right leg': [35, 222],
};
const PM_SITE_SC = { head: 'glava', neck: 'vrat', chest: 'grudni koš', abdomen: 'trbuh', pelvis: 'karlica', 'left arm': 'lijeva ruka', 'right arm': 'desna ruka', 'left leg': 'lijeva noga', 'right leg': 'desna noga', shrapnel: 'gelerske rane', crush: 'zatrpan' };

const PM_HALF = [[67, 46], [69, 56], [91, 62], [101, 69], [104, 80], [110, 134], [109, 142], [103, 145], [97, 140], [95, 86], [93, 126], [96, 150], [97, 166], [94, 218], [97, 278], [95, 288], [85, 289], [80, 283], [75, 200], [70, 160], [61, 146]];
function pmFigure(ox) { // a plain ink outline, as on a printed army form: one half, mirrored, so both views agree
  const pts = PM_HALF.concat(PM_HALF.slice().reverse().map(([x, y]) => [120 - x, y]));
  const body = 'M' + pts.map(([x, y]) => `${x} ${y}`).join('L') + 'Z';
  return `<g transform="translate(${ox} 0)"><circle cx="60" cy="25" r="19"/><path d="${body}"/></g>`;
}
function pmMark(x, y, n, kind, fatal) {
  const col = fatal ? '#9b1610' : '#b0281c';
  if (kind === 'exit') return `<circle cx="${x}" cy="${y}" r="4.2" fill="none" stroke="${col}" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="1.4" fill="${col}"/>`;
  if (kind === 'frag') return `<path d="M${x - 2.4} ${y - 2.4}l4.8 4.8M${x + 2.4} ${y - 2.4}l-4.8 4.8" stroke="${col}" stroke-width="1.5"/>`;
  return `<circle cx="${x}" cy="${y}" r="${fatal ? 5.5 : 4.4}" fill="${col}"/>${n ? `<text x="${x + 7}" y="${y - 5}" class="pmn">${n}</text>` : ''}`;
}
// one wound on the chart: entry where the round came from, exit on the other side for a rifle round through soft tissue
function pmWoundMarks(w, n, fatal, seed) {
  const out = []; const r = mulberry32(seed | 0);
  const front = w.rel === null || w.rel === undefined ? true : Math.abs(w.rel) < Math.PI / 2;
  const BX = 160; // back figure offset; back view mirrors left and right
  const put = (site, face, kind, jit = 3) => { const P = PM_SITE[site]; if (!P) return; let [x, y] = P; x += (r() - 0.5) * jit * 2; y += (r() - 0.5) * jit * 2;
    out.push(face ? pmMark(x, y, n, kind, fatal) : pmMark(BX + (120 - x), y, n, kind, fatal)); };
  if (w.site === 'shrapnel') { const keys = Object.keys(PM_SITE); for (let i = 0; i < 6; i++) put(keys[(r() * keys.length) | 0], front, 'frag', 9); if (n) { const P = PM_SITE.chest; out.push(`<text x="${front ? P[0] + 30 : BX + 10}" y="${P[1] - 14}" class="pmn">${n}</text>`); } return out.join(''); }
  if (w.site === 'crush') { out.push(`<rect x="34" y="40" width="52" height="140" fill="url(#pmhatch)" opacity=".8"/><rect x="${BX + 34}" y="40" width="52" height="140" fill="url(#pmhatch)" opacity=".8"/>`); if (n) out.push(`<text x="92" y="44" class="pmn">${n}</text>`); return out.join(''); }
  const aj = /arm/.test(w.site) ? 1.2 : 3; put(w.site, front, 'in', aj);
  const through = !w.hv && w.site !== 'head' ? r() < 0.55 : w.hv;
  if (through) put(w.site, !front, 'exit', aj);
  return out.join('');
}
function pmCal(w) { // calibre for the typed report, from the weapon name
  const n = (w || '').toLowerCase();
  if (/m84|pkm|m76|m48|mauser|7\.92/.test(n)) return n.includes('m84') || n.includes('pkm') ? '7.62×54R' : '7.92×57';
  if (/m53|mg ?42/.test(n)) return '7.92×57';
  if (/12\.7|dshk|nsv|hmg/.test(n)) return '12.7 mm';
  if (/20 ?mm|m55|praga|autocannon|30 ?mm/.test(n)) return n.includes('30') ? '30 mm' : '20 mm';
  if (/m57|pistol|tokarev/.test(n)) return '7.62×25';
  if (/m70|m72|m59|sks|ak|rifle|carbine/.test(n)) return '7.62×39';
  return null;
}
function pmWoundLine(w, i, fatal) {
  const E = esc, side = w.rel === null || w.rel === undefined ? '' : Math.abs(w.rel) < Math.PI / 4 ? 'from the front' : Math.abs(w.rel) > Math.PI * 0.75 ? 'from behind' : w.rel > 0 ? 'from his left' : 'from his right';
  const cal = pmCal(w.w), what = w.site === 'shrapnel' ? `Fragment wounds, ${E(w.w)}` : w.site === 'crush' ? 'Crushed under falling masonry' : `${w.hv ? 'Heavy-calibre' : 'Gunshot'} wound, ${E(w.site)}`;
  const det = [cal && w.site !== 'shrapnel' && w.site !== 'crush' ? cal : null, w.site !== 'shrapnel' && w.site !== 'crush' && w.w && w.w !== 'unknown' ? E(w.w) : null, w.d ? `${w.d} m` : null, side].filter(Boolean).join(' · ');
  return `<li class="${fatal ? 'fatal' : ''}"><b>${i}</b><div><span>${what}</span><i>${E(PM_SITE_SC[w.site] || '')} · ${clockStr(w.t)}${det ? ' · ' + det : ''}${fatal ? ' · <em>fatal</em>' : ''}</i></div></li>`;
}
function postMortemHTML(s, opts) {
  const p = s.p, E = esc, died = p.died, down = !died && p.down;
  const ws = (p.wounds || []).slice(-6); const fatalI = died ? ws.reduce((k, w, i) => w.t <= died.t + 0.01 ? i : k, ws.length - 1) : -1;
  const marks = ws.map((w, i) => pmWoundMarks(w, i + 1, i === fatalI, (w.t * 1000 + i * 97 + s.id * 13))).join('');
  const svg = `<svg viewBox="-6 -2 292 312" class="pmfig" aria-label="Anatomy chart of his wounds"><defs><pattern id="pmhatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0v5" stroke="#9b1610" stroke-width="1.4"/></pattern></defs>
    <g class="pmink">${pmFigure(0)}${pmFigure(160)}</g>${marks}
    <text x="60" y="306" class="pmlab">SPRIJEDA · FRONT</text><text x="220" y="306" class="pmlab">STRAGA · BACK</text>
    <text x="4" y="10" class="pmlr">D</text><text x="108" y="10" class="pmlr">L</text><text x="164" y="10" class="pmlr">L</text><text x="268" y="10" class="pmlr">D</text></svg>`;
  const tib = Math.max(0, (died ? died.t : (opts.t || 0)) - (p.joined || 0)), mm = Math.floor(tib / 60), ss = Math.floor(tib % 60);
  const title = down ? 'Teško ranjen · Badly wounded' : 'Poginuo · Killed in action';
  const cause = died ? died.cause : down ? 'Down and bleeding. A medic may still reach him.' : '';
  const kto = s.squad.faction === 'KTO';
  return `<div class="pmr-head"><span>${kto ? 'TERITORIJALNA ODBRANA · SANITETSKA SLUŽBA' : 'JUGOSLOVENSKA NARODNA ARMIJA · SANITETSKA SLUŽBA'}</span><span class="cy">${kto ? 'ТЕРИТОРИЈАЛНА ОДБРАНА' : 'ЈУГОСЛОВЕНСКА НАРОДНА АРМИЈА'}</span>
    <h2>${title}</h2><small>Izvještaj o ${down ? 'ranjavanju' : 'pogibiji'} · Field medical report · ${BATTLE_DATE.d}. X. ${BATTLE_DATE.y}.</small></div>
    <div class="pmr-body">${svg}
      <div class="pmr-txt">
        <dl><dt>Ime i prezime</dt><dd>${E(p.rank)} ${E(fullName(p))}</dd><dt>Rođen</dt><dd>${E(p.dob)}, ${E(p.born)} · ${p.age} god.</dd><dt>Jedinica</dt><dd>${E(s.role)} · ${E(s.squad.name)}</dd>
        <dt>Krvna grupa</dt><dd>${E(p.blood)} · ${E(p.service)}</dd><dt>Vrijeme</dt><dd>${died ? clockStr(died.t) : clockStr(opts.t || 0)} · ${mm} min ${ss} s under your command</dd>
        <dt>Uzrok</dt><dd class="cause">${E(cause)}${died && died.by ? `<br><span>by ${E(died.by)}</span>` : ''}</dd></dl>
        <ol class="pmw">${ws.length ? ws.map((w, i) => pmWoundLine(w, i + 1, i === fatalI)).join('') : '<li><div><span>No wound recorded</span></div></li>'}</ol>
        <p class="pmr-rec">${p.shots || 0} rounds fired · ${p.kills || 0} killed${p.item ? ` · He carried ${E(p.item)}.` : ''}</p>
      </div></div>
    <div class="pmr-foot">${opts.next ? `<button class="pri" id="pmrnext">Take over: ${E(RANK_ABBR[opts.next.p.rank] || '')} ${E(opts.next.p.first)} ${E(opts.next.p.last)}</button>` : ''}<button id="pmrcmd">Back to command</button></div>`;
}
