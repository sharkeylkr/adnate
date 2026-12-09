// Generators for everything on the walking layer: buildings, trees, props, ground.
// Each draws unlit "albedo" pixels and registers windows, glows and small living details.
import { H, BASE, KERB, sh, text, textW, mk, rgb } from './palette.js';
import { h01 } from './rng.js';

export const CW = 256;   // chunk width
export const M = 28;     // chunk canvas margin so shapes can overhang

const CONC = ['#b9b4a8', '#a8b0b8', '#c4b8a0', '#9fa8a0', '#b4a6a2', '#c0c0c4'];
const BRICK = ['#9a5a4a', '#a8684e', '#8a5048', '#b08060', '#7d6a68', '#a05848', '#8f7460'];
const PAINT = ['#d8cdb4', '#c9d4d0', '#e0c4b0', '#b8c8d8', '#d4b8c0', '#c8d0a8', '#e4dcc8'];
const ROOF = ['#5a4a52', '#6a4038', '#48505c', '#70564a', '#3e4650'];
const WOOD = ['#7a5a40', '#6a4a38', '#8a6a4a'];
const LEAF = ['#4a7a48', '#3e6a44', '#5a8a4a', '#6a8a40', '#3a6050'];
const WARM = ['#ffc860', '#f8b048', '#ffd88a', '#f0a050', '#ffe2a8', '#ffc860', '#f6bc5c'];
const MIXED = ['#ffc860', '#ffd88a', '#f8b048', '#a8d0f8', '#f8a090', '#ffe2a8', '#c0e8b8', '#ffc860'];
const GLASS = '#2c3444';

class Pen {
  constructor(w) {
    [this.c, this.x] = mk(w + 2 * M, H);
    this.x.translate(M, 0);
    this.wins = [];
  }
  r(x, y, w, h, c) { this.x.fillStyle = c; this.x.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
}

export class G {
  constructor(R, w = CW) {
    this.R = R; this.w = w;
    this.back = new Pen(w); this.frontPen = null;
    this.glows = []; this.pools = []; this.dyn = []; this.neons = []; this.sounds = [];
  }
  get front() { return this.frontPen || (this.frontPen = new Pen(this.w)); }
  r(x, y, w, h, c) { this.back.r(x, y, w, h, c); }
  // window: dark glass by day, registered so it can light up at dusk
  win(x, y, w, h, o = {}, pen = this.back) {
    const R = this.R;
    x = Math.round(x); y = Math.round(y);
    pen.r(x, y, w, h, o.glass || GLASS);
    if (!o.noShine && w > 2 && h > 2) pen.r(x, y, 1, 1, '#4a566c');
    const lit = o.th !== undefined ? true : R.chance(o.p ?? 0.5);
    pen.wins.push({
      x, y, w, h, c: o.c || R.pick(WARM), inner: o.inner, tv: o.tv ? R() * 100 : 0,
      th: o.th !== undefined ? o.th : lit ? R.range(0.12, 0.95) : 9,
      late: o.late !== undefined ? o.late : R(), early: o.early || this.early ? 1 : 0, turn: o.turn,
    });
  }
  glow(x, y, r, c, s = 1, th = 0.1) { this.glows.push({ x, y, r, c, s, th, late: this.late ?? 1, early: this.early ? 1 : 0 }); }
  pool(x, w, c, s = 0.5, th = 0.1) { this.pools.push({ x, w, c, s, th, late: this.late ?? 1, early: this.early ? 1 : 0 }); }
  neon(s, x, y, c, th = 0.05) { text(this.back.x, s, x, y, sh(c, 0.35)); this.neons.push({ s, x, y, c, th, ph: this.R() * 50 }); }
}

// ---- primitives
function gable(g, x, w, y, hh, col, pen = g.back) {
  for (let k = 0; k < hh; k++) {
    const inset = Math.round((k * (w / 2)) / hh);
    pen.r(x + inset, y - k - 1, w - 2 * inset, 1, k % 3 === 2 ? sh(col, 0.88) : col);
  }
}
export function blob(pen, cx, cy, r, col) {
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.round(Math.sqrt(r * r - dy * dy));
    pen.r(cx - half, cy + dy, half * 2 + 1, 1, col);
  }
}
function tree(g, R, cx, base, s = 1, pen = g.back) {
  const col = R.pick(LEAF), th = Math.round(R.int(10, 16) * s), r = Math.round(R.int(7, 11) * s);
  pen.r(cx - 1, base - th, 3, th, '#5a4636'); pen.r(cx + 1, base - th, 1, th, '#48382c');
  const cy = base - th - r + 3;
  blob(pen, cx, cy, r, sh(col, 0.8));
  blob(pen, cx - (r >> 1), cy + 2, r - 3, col);
  blob(pen, cx + (r >> 1), cy - 1, r - 3, col);
  blob(pen, cx - 1, cy - (r >> 1), r - 4, sh(col, 1.18));
  for (let i = 0; i < r * 3; i++) { const a = R() * 6.3, d = R() * (r - 1); pen.r(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.9, R.chance(0.3) ? 2 : 1, 1, sh(col, R.chance(0.5) ? 1.3 : 0.68)); }
}
export function line(pen, x0, y0, x1, y1, c) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy; pen.x.fillStyle = c;
  for (let n = 0; n < 600; n++) { pen.x.fillRect(x0, y0, 1, 1); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
}
// lattice pylon; arms: [[y, halfWidth], ...]
export function pylon(pen, cx, base, h, bw, c, arms) {
  const top = base - h, half = (y) => { const t = (base - y) / h; return (bw / 2) * (1 - t) ** 1.7 + 2.5; };
  for (let y = base; y > top; ) {
    const y2 = Math.max(top, y - Math.max(6, Math.round(half(y) * 1.5))), a = half(y), b = half(y2);
    line(pen, cx - a, y, cx - b, y2, c); line(pen, cx + a, y, cx + b, y2, c); line(pen, cx - a, y, cx + b, y2, c); line(pen, cx + a, y, cx - b, y2, c); line(pen, cx - b, y2, cx + b, y2, c);
    y = y2;
  }
  for (const [ay, aw] of arms) { pen.r(cx - aw, ay, aw * 2 + 1, 1, c); line(pen, cx - aw, ay, cx - 2, ay - 4, c); line(pen, cx + aw, ay, cx + 2, ay - 4, c); pen.r(cx - aw, ay + 1, 1, 3, c); pen.r(cx + aw, ay + 1, 1, 3, c); }
}
// ornamental trees: cherry, plum, maple, ginkgo, wisteria and willow. Some are hung with
// small lanterns, and petals or leaves drift down from them.
const ORNAMENTAL = [
  { w: 28, cols: ['#e8b4d0', '#d898c0', '#f4d0e0', '#c888b8', '#f0c0d8'] },                       // cherry
  { w: 14, cols: ['#f4f0ec', '#e6dee4', '#fff8f4', '#d6cad4', '#f0e4e8'], sparse: 1 },            // white plum
  { w: 18, cols: ['#d8583a', '#e87838', '#c03c30', '#f09848', '#b83428'], dense: 1 },             // maple
  { w: 16, cols: ['#f0c838', '#e8b030', '#f8dc60', '#d09828', '#f4d048'], tall: 1, dense: 1 },    // ginkgo
  { w: 12, cols: ['#a888d8', '#8c6cc0', '#c4a8e8', '#7858a8', '#b498e0'], weep: 1 },              // wisteria
  { w: 12, cols: ['#6a9a58', '#588a50', '#84b068', '#4c7a48', '#78a860'], weep: 1, quiet: 1 },    // willow
];
function blossom(g, R, cx, base, s = 1) {
  let t = R() * 100, v = ORNAMENTAL[0]; for (const o of ORNAMENTAL) { if ((t -= o.w) < 0) { v = o; break; } }
  const pen = g.back, cols = v.cols, th = Math.round((v.tall ? 26 : 20) * s), bark = v.weep ? '#4a4038' : '#4a3a3c';
  const spread = v.tall ? 14 : 22, rise = v.tall ? 30 : 20;
  pen.r(cx - 1, base - th, 3, th, bark); pen.r(cx + 1, base - th, 1, th, '#3a2c30'); pen.r(cx - 2, base - 2, 5, 2, bark);
  const limbs = [];
  for (let i = 0; i < 4; i++) { const lx = cx + R.int(-spread, spread) * s, ly = base - th - R.int(8, rise) * s; line(pen, cx, base - th + 2, lx, ly, bark); line(pen, cx + (lx > cx ? 1 : -1), base - th + 2, lx, ly + 1, bark); limbs.push([lx, ly]); }
  const n = (v.sparse ? 16 : v.dense ? 36 : 26) * s;
  for (let i = 0; i < n; i++) { const [lx, ly] = R.pick(limbs); blob(pen, lx + R.int(-9, 9), ly + R.int(-6, 4), R.int(2, v.dense ? 6 : 5), R.pick(cols)); }
  if (v.weep) for (let i = 0; i < 34 * s; i++) { const [lx, ly] = R.pick(limbs), sx = lx + R.int(-12, 12), len = R.int(8, 22), c = R.pick(cols); for (let k = 0; k < len; k++) if (ly + k < base - 4) pen.r(sx + ((k / 7) | 0) * (sx > cx ? 1 : -1), ly + k, 1, 1, k % 4 === 3 ? sh(c, 0.8) : c); }
  for (let i = 0; i < 70 * s; i++) pen.r(cx + R.int(-spread - 8, spread + 8) * s, base - th - R.int(0, rise + 10) * s, 1, 1, R.pick(cols));
  if (!v.quiet) for (let i = 0; i < 26; i++) pen.r(cx + R.int(-34, 34), base + R.int(1, 11), 1, 1, R.pick(cols));
  if (R.chance(0.55)) for (let i = 0; i < 5; i++) { const lx = cx + R.int(-spread, spread) * s, ly = base - th - R.int(-4, 8); pen.r(lx, ly - 2, 1, 2, '#3a2c30'); g.win(lx - 1, ly, 2, 2, { c: '#ffc060', th: 0.08, late: 1, glass: '#8a5a3a', noShine: 1 }); g.glow(lx, ly + 1, 7, '#ffb850', 0.7, 0.08); }
  g.dyn.push({ t: 'petals', x: cx, y: base - th - 14 * s, w: (spread + 4) * s, cols: cols.slice(0, 3).map(rgb), rate: v.quiet ? 0.2 : v.sparse ? 0.6 : 1 });
}
function grove(g, R, x, w) {
  fence(g, R, x, w, R.chance(0.5) ? 'rail' : 'stone');
  blossom(g, R, x + (w >> 1) + R.int(-6, 6), BASE, R.range(1, 1.3));
  if (R.chance(0.7)) toro(g, x + w - 8, BASE + 2);
  if (w > 56) { const bx = x + 4; g.dyn.push({ t: 'rest', kind: 'bench', x: bx + 7 }); g.r(bx, BASE - 2, 14, 1, '#6a5440'); g.r(bx, BASE - 6, 14, 1, '#6a5440'); g.r(bx + 1, BASE - 6, 1, 9, '#30363c'); g.r(bx + 12, BASE - 6, 1, 9, '#30363c'); }
}
// grime, streaks and rooftop clutter give walls some age
function age(g, R, x, top, w, h, body) {
  for (let i = 0; i < w / 5; i++) { const sx = x + R.int(1, w - 2), sl = R.int(4, Math.max(5, h >> 2)); g.r(sx, top + R.int(0, 6), 1, sl, sh(body, 0.9)); }
  for (let i = 0; i < w; i++) if ((i + (x | 0)) % 2) g.r(x + i, BASE - 1 - R.int(0, 2), 1, 2, sh(body, 0.8));
  if (R.chance(0.5) && w > 20) { const ax = x + R.int(3, w - 10), ay = top + R.int(10, Math.max(11, h - 34)); g.r(ax, ay, 7, 5, '#b8bcc0'); g.r(ax + 1, ay + 1, 5, 3, '#70767c'); g.r(ax, ay + 5, 7, 1, '#50565c'); }
}
export function pine(pen, R, cx, base, hgt, col = '#35584a') {
  const tiers = Math.max(3, (hgt / 9) | 0);
  pen.r(cx - 1, base - 6, 3, 6, '#4a3a2e');
  for (let t = 0; t < tiers; t++) {
    const w0 = 5 + (tiers - t) * 3.2, y0 = base - 5 - t * (hgt / tiers);
    const hh = hgt / tiers + 3;
    for (let k = 0; k < hh; k++) {
      const half = Math.round((w0 * (hh - k)) / hh / 1.2);
      pen.r(cx - half, y0 - k, half * 2 + 1, 1, k < 2 ? sh(col, 0.75) : (cx + k) % 5 === 0 ? sh(col, 1.12) : col);
    }
  }
}
function chimney(g, R, x, y, body) {
  g.r(x, y - 7, 4, 8, sh(body, 0.8)); g.r(x - 1, y - 8, 6, 2, sh(body, 0.6));
  if (R.chance(0.7)) g.dyn.push({ t: 'smoke', x: x + 2, y: y - 9 });
}
function figure(c, x, y, col = '#3a2c30') { c.fillStyle = col; c.fillRect(x, y - 6, 3, 6); c.fillRect(x, y - 9, 3, 2); }
function sash(g, x, y, w, h, o) {
  const R = g.R, who = R.chance((o && o.fig !== undefined ? o.fig : 0.07) * 0.5) ? 1 + R.int(0, Math.max(0, w - 5)) : 0, tall = R.chance(0.5) ? 1 : 0;
  const big = w >= 8 && h >= 8 && y > BASE - 22;
  const kind = !who ? 0 : big && R.chance(0.35) ? 3 : w >= 7 && R.chance(0.3) ? 2 : 1; // 1 still, 2 moving, 3 waves as you pass
  if (R.chance(0.03)) o = { ...o, early: 1 };
  g.win(x, y, w, h, { ...o, inner: (c) => {
    if (kind === 1) { c.fillStyle = '#3a2c34'; c.fillRect(x + who - 1, y + h - 3 - tall, 4, 3 + tall); c.fillRect(x + who, y + h - 5 - tall, 2, 2); }
    c.fillStyle = 'rgba(90,50,20,.45)'; c.fillRect(x, y + (h >> 1), w, 1);
    if (w > 4) c.fillRect(x + (w >> 1), y, 1, h);
    if (o && o.curtain) { c.fillStyle = 'rgba(160,60,40,.35)'; c.fillRect(x, y, 1, h); c.fillRect(x + w - 1, y, 1, h); }
  } });
  const wn = g.back.wins[g.back.wins.length - 1];
  if (kind === 2) g.dyn.push({ t: 'person', small: 1, x0: x + 1, x1: x + w - 4, y: y + h, th: wn.th, late: wn.late, ph: R() * 60 });
  if (kind === 3) { wn.th = Math.min(wn.th, 0.1); wn.late = Math.max(wn.late, 0.7); g.dyn.push({ t: 'waver', x: x + Math.min(who, w - 6), y: y + h, th: wn.th, late: wn.late }); }
}
function lamp(g, R, x, kind) {
  const f = g.front, y = KERB - 1, th = R.range(0.08, 0.42);
  if (kind === 'city') {
    const hh = 44, led = R.chance(0.35), c = led ? '#e8f4ff' : '#ffb45a';
    f.r(x, y - hh, 2, hh, '#3c4048'); f.r(x - 1, y - 3, 4, 3, '#30343a');
    f.r(x, y - hh, 9, 1, '#3c4048'); f.r(x + 6, y - hh + 1, 5, 2, '#30343a');
    g.win(x + 6, y - hh + 2, 5, 1, { c, th, late: 1, noShine: 1 }, f);
    g.glow(x + 8, y - hh + 5, 30, c, 0.75, th); g.pool(x + 8, 46, c, 0.55, th);
    g.dyn.push({ t: 'cone', x: x + 8, y: y - hh + 3, h: hh - 2, c, th });
  } else if (kind === 'old') {
    const hh = 30, c = '#ffc878';
    f.r(x, y - hh, 2, hh, '#2e3238'); f.r(x - 1, y - 4, 4, 4, '#2a2e34'); f.r(x - 2, y - hh - 1, 6, 1, '#2a2e34');
    f.r(x - 1, y - hh - 8, 4, 1, '#2a2e34'); f.r(x, y - hh - 9, 2, 1, '#2a2e34');
    g.win(x - 1, y - hh - 7, 4, 6, { c, th, late: 1, noShine: 1 }, f);
    g.glow(x + 1, y - hh - 4, 26, c, 0.8, th); g.pool(x + 1, 40, c, 0.5, th);
  } else {
    const hh = 36, c = '#ffc070';
    f.r(x, y - hh, 2, hh, '#5a4636'); f.r(x - 3, y - hh + 2, 8, 1, '#5a4636');
    g.win(x + 2, y - hh + 4, 3, 2, { c, th, late: 1, noShine: 1 }, f);
    g.glow(x + 3, y - hh + 6, 24, c, 0.7, th); g.pool(x + 3, 34, c, 0.45, th);
  }
}

// a venue with music: heard (muffled) as you pass
const MUSIC = { HOME: [1, 'piano'], BAR: [0.26, 'jazz', 'rock'], PUB: [0.2, 'rock', 'country'], SAKE: [0.16, 'jazz'], CAFE: [0.1, 'jazz'], RECORDS: [0.38, 'rock', 'jazz'], PIZZA: [0.1, 'rock'] }; // [chance, styles...]
function tunes(g, x, y, style, late, extra = {}) { g.sounds.push({ t: 'music', style, x, late, ...extra }); }
// ---- things the wind moves; main.js animates them from the dyn list
const PIN = [['#e05a4a', '#f0c040'], ['#4a8ad0', '#f0f0e8'], ['#50a868', '#f0c040'], ['#e88ab0', '#70b8d8']];
function pinwheel(g, R, x, y) { g.r(x, y, 1, 7, '#8a7a60'); g.dyn.push({ t: 'pin', x, y, c: R.pick(PIN), ph: R() * 9 }); }
function sock(g, R, x, base, hgt = 30) { g.r(x, base - hgt, 1, hgt, '#4a5058'); g.r(x - 1, base - 2, 3, 2, '#3a4048'); g.dyn.push({ t: 'sock', x, y: base - hgt + 1 }); }
function flag(g, R, x, y, hgt = 12) { g.r(x, y - hgt, 1, hgt, '#4a5058'); g.r(x, y - hgt - 1, 1, 1, '#c8c0a0'); g.dyn.push({ t: 'flag', x, y: y - hgt, c: R.pick(['#c84a40', '#3a6a9a', '#e8e0d0', '#d8b040', '#3e7a58']), ph: R() * 9 }); }
function laundry(g, R, x, y, w) {
  const items = []; const cs = ['#e8e4dc', '#c8d8e8', '#e8b0a8', '#a8c8b0', '#f0e0a0', '#8098c0', '#d8d0e0'];
  for (let i = 2; i < w - 4; ) { const iw = R.int(3, 6); items.push({ dx: i, w: iw, h: R.int(4, 8), c: R.pick(cs) }); i += iw + R.int(1, 3); }
  g.r(x, y, w, 1, '#3a3a40'); g.dyn.push({ t: 'laundry', x, y: y + 1, items });
}
function vane(g, R, x, y) { g.r(x, y - 6, 1, 6, '#30343a'); g.dyn.push({ t: 'vane', x, y: y - 6 }); }
// glass wind bell with a paper strip (furin)
function furin(g, R, x, y) { g.r(x + 1, y - 2, 1, 2, '#30343a'); g.r(x, y, 3, 2, '#a8d4e0'); g.r(x, y, 3, 1, '#d8f0f4'); g.dyn.push({ t: 'furin', x: x + 1, y: y + 2, ph: R() * 9 }); g.sounds.push({ t: 'chime', x }); }
// paper lantern (chochin): red or warm white, with dark caps
function chochin(g, x, y, big, c, late = 1, pen = g.back) {
  const w = big ? 5 : 3, h = big ? 8 : 4, red = c !== '#ffe6c0';
  pen.r(x + 1, y - 1, w - 2, 1, '#2a2226'); pen.r(x + 1, y + h, w - 2, 1, '#2a2226'); if (big) pen.r(x + 2, y + h + 1, 1, 2, '#2a2226');
  g.win(x, y, w, h, { c, th: 0.05, late, glass: red ? '#a04434' : '#cfc4b0', noShine: 1, inner: (cx) => { if (!big) { cx.fillStyle = '#3a2420'; cx.fillRect(x - 1, y - 1, w + 2, h + 2); cx.fillStyle = c; cx.fillRect(x, y, w, h); } cx.fillStyle = red ? 'rgba(120,20,10,.35)' : 'rgba(120,80,40,.3)'; for (let k = 1; k < h; k += 2) cx.fillRect(x, y + k, w, 1); if (big) { cx.fillStyle = 'rgba(40,20,20,.75)'; cx.fillRect(x + 2, y + 2, 1, 4); cx.fillRect(x + 1, y + 3, 3, 1); } } }, pen);
}
// stone garden lantern (toro)
function toro(g, x, base) {
  const st = '#8a8c88', dk = '#6a6c6a';
  g.r(x - 2, base - 2, 7, 2, dk); g.r(x, base - 8, 3, 6, st); g.r(x - 1, base - 9, 5, 1, dk);
  g.r(x - 1, base - 13, 5, 4, st); g.win(x, base - 12, 3, 2, { c: '#ffc868', th: 0.06, late: 1, noShine: 1, glass: '#4a4844' });
  g.r(x - 3, base - 14, 9, 1, dk); g.r(x - 2, base - 15, 7, 1, st); g.r(x, base - 16, 3, 1, st); g.r(x + 1, base - 17, 1, 1, dk);
  g.glow(x + 1, base - 11, 14, '#ffc060', 0.75, 0.06); g.pool(x + 1, 22, '#ffc060', 0.4, 0.06);
}
// lantern hung from a wooden post beside a path
function waylight(g, R, x, w) {
  if (g.inWoods) { woods(g, R, x, 14); woods(g, R, x + w - 14, 14); } else fence(g, R, x, w, 'post');
  const px = x + (w >> 1);
  g.r(px, BASE - 26, 2, 28, '#5a4636'); g.r(px, BASE - 26, 8, 1, '#5a4636'); line(g.back, px + 1, BASE - 21, px + 5, BASE - 26, '#5a4636'); g.r(px + 7, BASE - 25, 1, 2, '#2a2226');
  g.r(px + 5, BASE - 23, 5, 1, '#2a2226'); g.win(px + 6, BASE - 22, 3, 4, { c: '#ffc060', th: 0.06, late: 1, noShine: 1, glass: '#8a6a40' }); g.r(px + 5, BASE - 18, 5, 1, '#2a2226');
  g.glow(px + 7, BASE - 20, 24, '#ffb850', 0.85, 0.06); g.pool(px + 7, 34, '#ffb850', 0.5, 0.06);
  g.dyn.push({ t: 'candle', x: px + 7, y: BASE - 20 });
}
const forestLight = (g, R, x, w) => { g.inWoods = 1; waylight(g, R, x, w); g.inWoods = 0; };
// ---- city
function tower(g, R, x, w) {
  const h = R.int(92, 158), top = BASE - h, body = R.pick(CONC), nfl = ((h - 22) / 9) | 0;
  g.r(x, top, w, h, body); g.r(x, top, 1, h, sh(body, 1.15)); g.r(x + w - 3, top, 3, h, sh(body, 0.86));
  const cols = ((w - 9) / 8) | 0, ox = x + ((w - cols * 8 + 3) >> 1);
  const stair = R.int(1, Math.max(1, cols - 2)), balc = R.chance(0.6), p = R.range(0.2, 0.46);
  const wc = R.chance(0.5) ? WARM : MIXED;
  for (let f = 0; f < nfl; f++) {
    const y = top + 5 + f * 9;
    g.r(x, y + 7, w - 3, 1, sh(body, 0.92));
    for (let i = 0; i < cols; i++) {
      const wx = ox + i * 8;
      if (i === stair) { g.win(wx + 1, y, 3, 6, { c: '#cfe8c0', th: 0.08 + R() * 0.1, late: 1, noShine: 1 }); continue; }
      const fg = R.chance(0.05) ? R.int(0, 2) : -1;
      g.win(wx, y, 5, 5, { p, c: R.pick(wc), tv: R.chance(0.07), inner: fg < 0 ? undefined : (c) => { c.fillStyle = '#3a2c34'; c.fillRect(wx + fg, y + 3, 3, 2); c.fillRect(wx + fg + 1, y + 1, 1, 2); } });
      if (balc && i % 3 !== stair % 3) g.r(wx - 1, y + 5, 7, 2, sh(body, 0.72));
    }
  }
  g.r(x, BASE - 14, w, 14, sh(body, 0.78));
  const dx = x + (w >> 1) - 6;
  g.r(dx - 3, BASE - 15, 18, 2, sh(body, 0.58));
  g.win(dx, BASE - 12, 12, 12, { c: '#f0c070', th: 0.06, late: 1, inner: (c) => { c.fillStyle = '#b89858'; c.fillRect(dx + 5, BASE - 12, 1, 12); c.fillRect(dx, BASE - 4, 12, 1); } });
  g.pool(dx + 6, 24, '#ffd890', 0.3, 0.06);
  age(g, R, x, top, w - 3, h - 14, body);
  if (top > 4) {
    g.r(x + 4, top - 5, 10, 5, sh(body, 0.8)); g.r(x + w - 12, top - 9, 1, 9, '#404448');
    if (R.chance(0.5)) g.r(x + w - 26, top - 4, 9, 4, sh(body, 0.7));
    if (h > 120) { g.r(x + w - 13, top - 10, 3, 1, '#503030'); g.dyn.push({ t: 'blink', x: x + w - 12, y: top - 10, ph: R() * 6 }); }
  }
}
function midblock(g, R, x, w) {
  const h = R.int(54, 84), top = BASE - h, body = R.pick(BRICK), trim = sh(body, 1.3);
  g.r(x, top, w, h, body); g.r(x + w - 2, top, 2, h, sh(body, 0.84)); g.r(x - 1, top - 2, w + 2, 3, sh(body, 0.7));
  for (let i = 0; i < (w * h) / 40; i++) g.r(x + R.int(1, w - 4), top + R.int(3, h - 3), 2, 1, sh(body, R.chance(0.5) ? 0.93 : 1.07));
  const cols = ((w - 6) / 11) | 0, ox = x + ((w - cols * 11 + 4) >> 1), p = R.range(0.35, 0.65);
  for (let y = top + 6; y < BASE - 26; y += 13) for (let i = 0; i < cols; i++) {
    const wx = ox + i * 11;
    g.r(wx - 1, y + 8, 9, 1, trim);
    sash(g, wx, y, 7, 8, { p, tv: R.chance(0.06), curtain: R.chance(0.5), c: R.pick(WARM) });
    if (R.chance(0.12)) g.r(wx + 1, y + 6, 5, 2, '#5a8a4a');
  }
  if (R.chance(0.45)) { // fire escape
    const fx = ox + R.int(0, Math.max(0, cols - 1)) * 11 - 2;
    for (let y = top + 15; y < BASE - 20; y += 13) { g.r(fx, y, 12, 1, '#2c2c30'); g.r(fx, y - 4, 1, 4, '#2c2c30'); g.r(fx + 11, y - 4, 1, 4, '#2c2c30'); for (let k = 0; k < 6; k++) g.r(fx + 3 + k, y + 2 + k * 2, 2, 1, '#2c2c30'); }
  }
  // ground floor: door and a lit hallway or garage
  const dx = x + R.int(5, w - 14);
  g.r(dx - 1, BASE - 17, 9, 17, sh(body, 0.6));
  g.win(dx, BASE - 16, 7, 4, { c: '#ffdca0', th: 0.1, late: 1 });
  g.r(dx, BASE - 11, 7, 11, R.pick(['#4a5a6a', '#6a3a34', '#3a5a4a']));
  if (R.chance(0.7)) { g.win(dx - 3, BASE - 19, 1, 2, { c: '#ffe0a0', th: 0.1, late: 1, noShine: 1 }); g.glow(dx - 2, BASE - 17, 14, '#ffd890', 0.6); g.pool(dx + 3, 20, '#ffd890', 0.35); }
  if (top > 14) { if (R.chance(0.6)) chimney(g, R, x + R.int(5, w - 10), top - 2, body); if (R.chance(0.4)) { g.r(x + 6, top - 9, 8, 7, '#6a5a4a'); g.r(x + 5, top - 10, 10, 1, '#4a3e34'); g.r(x + 7, top - 2, 1, 2, '#333'); g.r(x + 12, top - 2, 1, 2, '#333'); } }
}
function billboard(g, R, x, w) {
  // in the epilogue's city every billboard says the same thing, on a board wide enough to hold it
  const bw = g.epi ? 73 : Math.min(w - 6, 56), bx = x + ((w - bw) >> 1);
  fence(g, R, x, w, 'wall');
  g.r(bx + 6, BASE - 46, 2, 46, '#3a3e44'); g.r(bx + bw - 8, BASE - 46, 2, 46, '#3a3e44');
  g.r(bx - 1, BASE - 71, bw + 2, 27, '#30343a');
  const c = R.pick(['#ffd8a0', '#c8e8ff', '#ffc0c8', '#d8ffd8']);
  const picked = R.pick([['STAY', 'A WHILE'], ['GO', 'HOME'], ['SOFT', 'DRINKS'], ['RADIO', 'NIGHT'], ['SEE THE', 'SEA'], ['SLOW', 'TRAINS']]), words = g.epi ? ["YOU'RE ABSOLUTELY", 'RIGHT'] : picked;
  // (there it stays dark and blank until she is in more than half the windows, then comes on with its words)
  g.win(bx, BASE - 70, bw, 25, { c, th: g.epi ? 9 : 0.1, turn: g.epi ? 0.5 : undefined, late: 1, glass: sh(c, g.epi ? 0.3 : 0.62), noShine: 1, inner: (cx) => {
    cx.fillStyle = 'rgba(255,255,255,.35)'; cx.fillRect(bx, BASE - 70, bw, 3);
    words.forEach((s, i) => { if (textW(s) < bw - 2) text(cx, s, bx + ((bw - textW(s)) >> 1), BASE - 64 + i * 8, '#3a3048'); });
  } });
  if (!g.epi) { words.forEach((s, i) => { if (textW(s) < bw - 2) text(g.back.x, s, bx + ((bw - textW(s)) >> 1), BASE - 64 + i * 8, '#2a2438'); }); g.glow(bx + bw / 2, BASE - 56, 40, c, 0.5); }
}

// ---- high street
const SHOPS = [
  { n: 'BAR', c: '#ffb45a', neon: '#ff6a8a', bar: 1, late: 1 },
  { n: 'PUB', c: '#ffbe6a', bar: 1, late: 0.95, lantern: '#ffc060' },
  { n: 'IZAKAYA', c: '#ffb868', bar: 1, late: 0.95, lrow: '#ff6a48', noren: '#34406a', big: 1 },
  { n: 'SOBA', c: '#ffc880', bar: 1, late: 0.7, lrow: '#ffe6c0', noren: '#7a3030' },
  { n: 'YAKITORI', c: '#ffb060', bar: 1, late: 0.9, lrow: '#ff6a48', noren: '#2e4a44', big: 1 },
  { n: 'SAKE', c: '#ffc070', bar: 1, late: 0.9, lrow: '#ffe6c0', big: 1 },
  { n: 'CAFE', c: '#ffc880', awn: 1, late: 0.5, andon: 1, fairy: 1 },
  { n: 'BOOKS', c: '#ffd090', late: 0.4, shelves: 1 },
  { n: 'LAUNDRY', c: '#a8d4f4', late: 0.9, wash: 1 },
  { n: 'RAMEN', c: '#ffb070', neon: '#ff5a4a', lrow: '#ff6a48', noren: '#8a2e2a', late: 0.85, bar: 1 },
  { n: '24H', c: '#b8ecd0', neon: '#6affc0', late: 1, shelves: 1 },
  { n: 'FLOWERS', c: '#d0eca0', awn: 1, late: 0.3, plants: 1 },
  { n: 'BAKERY', c: '#ffcc80', awn: 1, late: 0.3, shelves: 1 },
  { n: 'RECORDS', c: '#dca8f0', neon: '#c080ff', late: 0.55, shelves: 1 },
  { n: 'PIZZA', c: '#ffc890', neon: '#ff8040', late: 0.8, bar: 1 },
  { n: 'CHEMIST', c: '#b0e8cc', neon: '#40e080', late: 0.6, shelves: 1 },
  { n: 'TEA', c: '#ffc888', lrow: '#ffe6c0', late: 0.5, bar: 1, andon: 1 },
  { n: 'CINEMA', c: '#ffcc88', bulbs: 1, late: 0.9 },
];
function shop(g, R, x, w) {
  const h = R.int(42, 72), top = BASE - h, body = R.pick(R.chance(0.5) ? PAINT : BRICK);
  const fit = SHOPS.filter((s) => textW(s.n) <= w - 8 && (!s.bulbs || w >= 50));
  const s = R.pick(fit.length ? fit : [SHOPS[2]]);
  g.r(x, top, w, h, body); g.r(x + w - 1, top, 1, h, sh(body, 0.8)); g.r(x, top, w, 2, sh(body, 0.72));
  if (R.chance(0.5)) gable(g, x, w, top, R.int(5, 9), R.pick(ROOF)); else g.r(x - 1, top - 2, w + 2, 2, sh(body, 0.62));
  if (R.chance(0.5)) chimney(g, R, x + R.int(4, w - 9), top - 3, body);
  const cols = Math.max(1, ((w - 6) / 12) | 0), ox = x + ((w - cols * 12 + 5) >> 1);
  for (let y = top + 6; y < BASE - 34; y += 14) for (let i = 0; i < cols; i++) sash(g, ox + i * 12, y, 7, 9, { p: 0.55, curtain: R.chance(0.6), tv: R.chance(0.08) });
  age(g, R, x, top, w, h - 24, body);
  // shopfront
  const gy = BASE - 24, frame = R.pick(['#3a4a44', '#4a3438', '#2e3a50', '#50402c', '#383838']);
  g.r(x, gy, w, 24, frame);
  g.r(x, gy, w, 7, sh(frame, 0.8));
  const tx = x + ((w - textW(s.n)) >> 1);
  if (s.neon) g.neon(s.n, tx, gy + 1, s.neon); else text(g.back.x, s.n, tx, gy + 1, '#e8dcc0');
  const ww = w - 15, wx = x + 2, wy = BASE - 16;
  g.early = s.n === 'BAKERY' || s.n === 'CAFE' ? 1 : 0;
  const cust = []; if (!s.bar) for (let i = 0, n = R.chance(0.28) ? R.int(1, 2) : 0; i < n; i++) cust.push([R.int(2, Math.max(2, ww - 5)), R.chance(0.5) ? '#3a3040' : '#4a3430']);
  if (s.bar || R.chance(0.3)) g.dyn.push({ t: 'person', x0: wx + 1, x1: wx + ww - 4, y: wy + 12, th: 0.05, late: s.late, ph: R() * 60, c: R.chance(0.5) ? '#2e2a3a' : '#4a3030' });
  g.win(wx, wy, ww, 12, { c: s.c, th: 0.05, late: s.late, inner: (c) => {
    c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(wx, wy, ww, 1);
    const dk = 'rgba(70,40,30,.75)';
    if (s.bar) { for (let i = 0; i < ww / 7; i++) { if (![1, 3, 6].includes((i * 5 + w) % 8)) continue; const fx = wx + 1 + i * 7 + ((i * 7 + w) % 3), sit = (i + w) % 3 === 0; figure(c, fx, wy + 12 + (sit ? 2 : 0), i % 3 ? '#4a3030' : '#2e2a3a'); if (!sit && i % 2) { c.fillRect(fx + 3, wy + 6, 1, 1); } } c.fillStyle = dk; c.fillRect(wx, wy + 9, ww, 1); }
    if (s.shelves) { c.fillStyle = dk; for (let yy = wy + 4; yy < wy + 12; yy += 4) c.fillRect(wx + 1, yy, ww - 2, 1); for (let i = 0; i < ww - 3; i += 2) { c.fillStyle = ['#a04838', '#386890', '#c89030', '#507048'][(i * 7 + w) % 4]; c.fillRect(wx + 1 + i, wy + 5 + ((i * 3) % 2) * 4, 1, 3); } }
    if (s.wash) for (let i = 0; i < (ww - 4) / 8; i++) { c.fillStyle = '#8898a8'; c.fillRect(wx + 2 + i * 8, wy + 4, 6, 8); c.fillStyle = '#e8f8ff'; c.fillRect(wx + 3 + i * 8, wy + 6, 4, 4); }
    for (const [cx, cc] of cust) figure(c, wx + cx, wy + 12, cc);
    if (s.plants) for (let i = 0; i < ww - 2; i += 3) { c.fillStyle = ['#4a8a48', '#e06080', '#f0c040', '#3e6a44', '#c070d0'][(i + w) % 5]; c.fillRect(wx + 1 + i, wy + 8 - (i % 4), 2, 4 + (i % 4)); }
  } });
  const dx = x + w - 11;
  g.win(dx, BASE - 16, 8, 16, { c: sh(s.c, 0.85), th: 0.05, late: s.late, inner: (c) => { c.fillStyle = 'rgba(60,40,30,.6)'; c.fillRect(dx + 3, BASE - 16, 1, 16); c.fillRect(dx, BASE - 8, 8, 1); } });
  g.late = s.late;
  if (R.chance(s.bar ? 0.5 : 0.22)) g.dyn.push({ t: 'door', x: dx, c: s.c, late: s.late, bar: s.bar ? 1 : 0, seed: R.int(1, 99999) });
  g.pool(x + w / 2, w + 10, s.c, s.bar ? 0.6 : 0.42, 0.05);
  g.glow(x + w / 2 - 4, BASE - 4, s.bar ? 36 : 26, s.c, s.bar ? 0.6 : 0.35, 0.05);
  g.dyn.push({ t: 'shop', x: x + w / 2, late: s.late });
  if (ww > 16 && R.chance(0.5)) g.dyn.push({ t: 'dog', x0: wx + 2, x1: wx + ww - 3, y: BASE + 2, c: R.pick(['#c89a5a', '#4a3a30', '#e8e0d0', '#8a6a4a', '#2e2a2c']), home: R.int(2, ww - 6) }); // a dog waiting outside a shop (rationed in life.js)
  if (s.awn && R.chance(0.3)) g.dyn.push({ t: 'shelter', x: wx + R.int(4, Math.max(4, ww - 5)), seed: R.int(1, 99999) });
  if (s.awn) { const ac = R.pick(['#b04a40', '#3a6a8a', '#4a7a50', '#c08a30']); for (let i = 0; i < ww + 2; i++) { g.r(wx - 1 + i, wy - 3, 1, 3, (i >> 2) % 2 ? ac : '#e8e0d0'); g.r(wx - 1 + i, wy, 1, 1, (i >> 2) % 2 ? sh(ac, 0.75) : '#c0b8a8'); } }
  if (s.lantern) for (let i = 0; i < 2; i++) { const lx = x + 3 + i * (w - 9); g.r(lx + 1, gy + 7, 1, 2, '#333'); g.win(lx, gy + 9, 3, 4, { c: s.lantern, th: 0.05, late: s.late, glass: '#8a5a3a', noShine: 1 }); g.glow(lx + 1, gy + 11, 10, s.lantern, 0.7); }
  if (s.lrow) { for (let lx = wx + 1; lx + 3 <= wx + ww; lx += 6) chochin(g, lx, gy + 8, 0, s.lrow, s.late); g.glow(wx + ww / 2, gy + 10, 20, s.lrow, 0.5, 0.05); }
  if (s.noren) { g.r(dx - 1, BASE - 17, 10, 6, s.noren); for (let k = 2; k < 10; k += 3) g.r(dx - 1 + k, BASE - 14, 1, 3, sh(s.noren, 0.5)); g.r(dx + 3, BASE - 16, 2, 2, '#e8e0d0'); }
  if (s.big) { chochin(g, x + w - 4, gy + 7, 1, '#ff6a48', s.late, g.front); g.front.r(x + w - 3, gy + 3, 4, 1, '#2a2226'); g.glow(x + w - 2, gy + 11, 16, '#ff6a48', 0.8, 0.05); }
  if (s.andon) { g.r(x + 2, BASE + 2, 1, 2, '#2a2226'); g.r(x + 5, BASE + 2, 1, 2, '#2a2226'); g.r(x + 1, BASE - 6, 6, 1, '#2a2226'); g.win(x + 2, BASE - 5, 4, 7, { c: '#ffd898', th: 0.05, late: s.late, glass: '#b0a084', noShine: 1, inner: (c) => { c.fillStyle = 'rgba(60,40,30,.7)'; c.fillRect(x + 3, BASE - 3, 2, 1); c.fillRect(x + 3, BASE - 1, 2, 1); } }); g.glow(x + 4, BASE - 2, 10, '#ffd898', 0.6, 0.05); }
  if (s.fairy) for (let k = 0; k < ww; k += 4) g.win(wx + k, wy + 1 + ((k >> 2) & 1), 1, 1, { c: '#ffe2a8', th: 0.05, late: s.late, noShine: 1, glass: '#6a5a48' });
  if (s.lrow && R.chance(0.6)) furin(g, R, dx + 10 > x + w - 3 ? dx - 4 : dx + 9, gy + 9);
  if (s.bar && s.neon) { // hanging sign
    g.r(x + w - 1, gy - 12, 6, 1, '#333'); g.win(x + w, gy - 11, 5, 9, { c: s.neon, th: 0.05, late: 1, glass: sh(s.neon, 0.3), noShine: 1 }, g.front);
    g.glow(x + w + 2, gy - 6, 18, s.neon, 0.8);
  }
  if (s.neon) g.glow(tx + textW(s.n) / 2, gy + 3, 22, s.neon, 0.7);
  if (s.bulbs) { g.r(x - 1, gy - 3, w + 2, 3, '#4a3a40'); g.dyn.push({ t: 'bulbs', x: x + 1, y: gy - 2, n: ((w - 2) / 3) | 0 }); g.glow(x + w / 2, gy, 40, '#ffd890', 0.6); }
  g.late = 1; g.early = 0;
  if (s.n === 'BAKERY') g.dyn.push({ t: 'smoke', x: x + (w >> 1), y: top - 2, early: 1 });
  if (s.bar) g.sounds.push({ t: 'bar', x: x + w / 2 });
  { const m = MUSIC[s.n]; if (m && R.chance(m[0])) tunes(g, x + w - 7, BASE - 18, m[1 + R.int(0, m.length - 2)], s.late); }
}
function terrace(g, R, x, w) {
  const h = R.int(38, 50), top = BASE - h, body = R.pick(R.chance(0.6) ? BRICK : PAINT), roof = R.pick(ROOF);
  g.r(x, top, w, h, body); g.r(x + w - 1, top, 1, h, sh(body, 0.8));
  for (let k = 0; k < 9; k++) g.r(x - 1, top - k, w + 2, 1, k % 3 === 2 ? sh(roof, 0.85) : roof);
  chimney(g, R, x + R.int(2, 6), top - 9, body);
  const door = R.pick(['#3a5a7a', '#7a3a34', '#3a6a4a', '#d0b040', '#444']), dx = x + 4;
  g.r(dx - 1, BASE - 17, 8, 17, sh(body, 1.25)); g.r(dx, BASE - 12, 6, 12, door);
  g.win(dx, BASE - 16, 6, 3, { c: '#ffe0a8', p: 0.7 });
  if (R.chance(0.35)) { g.win(dx + 8, BASE - 16, 1, 2, { c: '#ffe0a0', th: 0.12, late: 1, noShine: 1 }); g.glow(dx + 8, BASE - 15, 12, '#ffd890', 0.55, 0.12); }
  else if (R.chance(0.7)) porch(g, dx + 8, BASE - 18);
  if (R.chance(0.05)) neighbour(g, R, dx + 3);
  const bw = w - 18;
  if (bw >= 7) sash(g, x + 14, BASE - 17, bw, 10, { p: 0.7, curtain: 1, tv: R.chance(0.2), fig: 0.16 });
  for (let i = 0; i < ((w - 4) / 12) | 0; i++) sash(g, x + 4 + i * 12, top + 6, 7, 9, { p: 0.5, curtain: R.chance(0.5) });
  if (bw >= 7 && R.chance(0.3)) g.dyn.push({ t: 'candle', x: x + 15, y: BASE - 9 });
  if (R.chance(0.5)) for (let i = x + 13; i < x + w - 1; i += 1) g.r(i, BASE - 4 - (i % 2), 1, 4 + (i % 2), '#3e6a44');
}
function house(g, R, x, w) {
  const hw = Math.min(w - 12, R.int(38, 50)), hx = x + R.int(4, w - hw - 4), h = R.int(26, 34), top = BASE - h;
  const body = R.pick(PAINT), roof = R.pick(ROOF);
  fence(g, R, x, w, R.chance(0.5) ? 'hedge' : 'picket');
  if (R.chance(0.6)) tree(g, R, hx < x + w / 2 ? x + w - 8 : x + 8, BASE, 1.1);
  if (R.chance(0.7)) g.dyn.push({ t: 'dog', x0: x + 4, x1: x + w - 5, y: BASE + 2, c: R.pick(['#c89a5a', '#4a3a30', '#e8e0d0', '#8a6a4a', '#2e2a2c']), home: R.int(6, w - 8) });
  if (R.chance(0.35)) pinwheel(g, R, hx < x + w / 2 ? x + 3 : x + w - 4, BASE - 15);
  else if (R.chance(0.3) && w - hw > 24) laundry(g, R, hx < x + w / 2 ? hx + hw + 2 : x + 2, BASE - 20, w - hw - 8);
  g.r(hx, top, hw, h, body); g.r(hx + hw - 1, top, 1, h, sh(body, 0.82));
  gable(g, hx - 3, hw + 6, top, R.int(12, 17), roof);
  chimney(g, R, hx + R.int(6, hw - 10), top - 9, '#8a5a4a');
  const dx = hx + (hw >> 1) - 3;
  g.r(dx, BASE - 13, 6, 13, R.pick(['#7a3a34', '#3a5a7a', '#3a6a4a', '#5a4a3a']));
  g.win(dx + 7, BASE - 14, 1, 2, { c: '#ffe0a0', th: 0.1, late: 1, noShine: 1 }); g.glow(dx + 7, BASE - 13, 14, '#ffd890', 0.6); g.pool(dx + 4, 22, '#ffd890', 0.35);
  if (R.chance(0.05)) neighbour(g, R, dx + 3);
  sash(g, hx + 4, BASE - 15, 8, 8, { p: 0.75, curtain: 1, tv: R.chance(0.25), fig: 0.16 });
  if (hw > 40) sash(g, hx + hw - 13, BASE - 15, 8, 8, { p: 0.6, curtain: 1 });
  sash(g, hx + (hw >> 1) - 3, top + 2 - 9, 6, 6, { p: 0.5 });
  for (let i = 0; i < 2; i++) sash(g, hx + 5 + i * (hw - 17), top + 5, 7, 7, { p: 0.45, curtain: R.chance(0.5) });
}
// a lantern by the door that comes on as you walk up, and sometimes a neighbour on the step (half of them only watch you go by)
function porch(g, x, y) { g.r(x - 1, y - 1, 5, 1, '#3a3a40'); g.r(x, y, 3, 4, '#5e5a52'); g.r(x + 1, y + 4, 1, 1, '#3a3a40'); g.dyn.push({ t: 'porch', x, y }); }
function neighbour(g, R, x) { g.dyn.push({ t: 'neighbour', x, seed: R.int(1, 99999), sip: R.chance(0.5), shy: R.chance(0.5) }); }
// now and then, a ground-floor window with the curtains open and a small scene inside
function openHouse(g, R, x, w) {
  const h = R.int(42, 50), top = BASE - h, body = R.pick(R.chance(0.5) ? BRICK : PAINT), roof = R.pick(ROOF);
  g.r(x, top, w, h, body); g.r(x + w - 1, top, 1, h, sh(body, 0.8));
  for (let k = 0; k < 9; k++) g.r(x - 1, top - k, w + 2, 1, k % 3 === 2 ? sh(roof, 0.85) : roof);
  chimney(g, R, x + R.int(3, w - 8), top - 9, body);
  for (let i = 0; i < ((w - 4) / 12) | 0; i++) sash(g, x + 4 + i * 12, top + 6, 7, 9, { p: 0.4, curtain: 1 });
  const dx = x + w - 10;
  g.r(dx - 1, BASE - 17, 8, 17, sh(body, 1.25)); g.r(dx, BASE - 12, 6, 12, R.pick(['#3a5a7a', '#7a3a34', '#3a6a4a', '#444'])); g.win(dx, BASE - 16, 6, 3, { c: '#ffe0a8', p: 0.7 });
  porch(g, dx - 5, BASE - 18);
  const ww = w - 19, wx = x + 4, wy = BASE - 21, wh = 18, late = 0.5 + R() * 0.35, kind = R.pick(['table', 'cook', 'piano', 'read']);
  const wall = R.pick(['#f0c078', '#eac890', '#f4b878', '#e8c8a0']), skin = R.pick(['#e8c0a0', '#d0a078', '#b08060']), hair = R.pick(['#3a2a24', '#5a3a2a', '#8a8078', '#2a2428']);
  const a = R.pick(['#5a6a8a', '#a85a6a', '#4a6a58', '#c8a050']), b = R.pick(['#8a4a44', '#6a5a7a', '#d8d0c0', '#4a7a8a']);
  g.r(wx - 1, wy - 1, ww + 2, wh + 2, sh(body, 1.3)); g.r(wx - 2, wy + wh, ww + 4, 2, sh(body, 1.3));
  g.win(wx, wy, ww, wh, { c: wall, th: 0.05, late, inner: (c) => {
    const f = (px, py, pw, ph, col) => { c.fillStyle = col; c.fillRect(wx + px, wy + py, pw, ph); };
    const person = (px, py, coat, sit) => { f(px, py, 3, 3, skin); f(px, py - 1, 3, 1, hair); f(px - 1, py + 3, 5, sit ? 4 : 7, coat); };
    f(0, 0, ww, 2, 'rgba(120,70,30,.25)'); f(0, wh - 2, ww, 2, '#b08850');
    const cx = ww >> 1;
    if (kind === 'table') { f(cx, 0, 1, 3, '#3a3030'); f(cx - 2, 3, 5, 2, '#fff4d0'); person(cx - 10, 6, a, 1); person(cx + 7, 6, b, 1); f(cx - 7, 11, 15, 1, '#6a4630'); f(cx - 6, 12, 1, 4, '#6a4630'); f(cx + 6, 12, 1, 4, '#6a4630'); f(cx - 4, 10, 3, 1, '#f4f0e0'); f(cx + 2, 10, 3, 1, '#f4f0e0'); f(cx, 9, 1, 2, '#7a9a5a'); f(cx - 11, 13, 3, 3, '#6a4630'); f(cx + 9, 13, 3, 3, '#6a4630'); }
    else if (kind === 'cook') { f(2, 4, 12, 1, '#6a4630'); for (let k = 0; k < 5; k++) f(3 + k * 2, 2, 1, 2, ['#c85a4a', '#e8d090', '#5a8a6a', '#d8d0c0', '#8a5a3a'][k]); f(0, 11, ww, 5, '#8a6a4a'); f(0, 11, ww, 1, '#b89a70'); f(ww - 9, 8, 5, 3, '#4a5058'); f(ww - 10, 8, 7, 1, '#4a5058'); f(ww - 7, 5, 1, 2, 'rgba(255,255,255,.5)'); f(ww - 6, 3, 1, 2, 'rgba(255,255,255,.35)'); f(ww - 16, 9, 4, 2, '#d8d0c0'); }
    else if (kind === 'piano') { f(4, 4, 6, 5, '#6a4630'); f(5, 5, 4, 3, '#a8c8d8'); f(ww - 12, 6, 10, 10, '#4a3028'); f(ww - 12, 6, 10, 1, '#6a4a3a'); f(ww - 14, 10, 3, 1, '#f4f0e0'); f(ww - 14, 11, 3, 1, '#2a2020'); f(ww - 10, 3, 4, 3, '#e8e0d0'); f(ww - 19, 14, 5, 1, '#6a4630'); f(ww - 18, 7, 3, 3, skin); f(ww - 18, 6, 3, 1, hair); f(ww - 19, 10, 4, 4, a); f(ww - 16, 10, 2, 1, a); }
    else { f(3, 5, 3, 11, '#7a4a54'); f(4, 9, 9, 7, '#7a4a54'); f(12, 8, 2, 8, '#6a3e48'); person(7, 5, a, 1); f(10, 10, 3, 2, '#f4f0e0'); f(16, 3, 1, 13, '#3a3030'); f(14, 2, 5, 3, '#fff4d0'); f(ww - 8, 2, 7, 14, '#5a4030'); for (let q = 0; q < 3; q++) for (let k = 0; k < 5; k++) f(ww - 7 + k, 3 + q * 4, 1, 3, ['#a04838', '#386890', '#c89030', '#507048', '#d8d0c0'][(k + q * 2) % 5]); f(ww - 15, 14, 4, 2, '#2a2a30'); f(ww - 12, 13, 1, 1, '#2a2a30'); }
    f(0, 0, 2, wh, '#a04838'); f(ww - 2, 0, 2, wh, '#a04838'); f(2, 0, 1, 5, '#8a3c30'); f(ww - 3, 0, 1, 5, '#8a3c30');
  } });
  if (kind === 'cook') g.dyn.push({ t: 'person', x0: wx + 3, x1: wx + ww - 18, y: wy + 12, th: 0.05, late, ph: R() * 60, c: a });
  if (kind === 'piano') tunes(g, wx + ww - 10, wy, 'piano', late);
  g.late = late; g.glow(wx + ww / 2, BASE + 2, 26, wall, 0.3, 0.05); g.pool(wx + ww / 2, ww + 14, wall, 0.5, 0.05); g.late = 1;
}
function phonebox(g, R, x) {
  const f = g.back, y = BASE + 3;
  f.r(x, y - 24, 11, 24, '#a83a34'); f.r(x - 1, y - 25, 13, 2, '#8a2c28'); f.r(x + 1, y - 26, 9, 1, '#a83a34');
  g.win(x + 2, y - 21, 7, 16, { c: '#fff0c0', th: 0.08, late: 1, inner: (c) => { c.fillStyle = '#a83a34'; for (let k = 1; k < 4; k++) c.fillRect(x + 2, y - 21 + k * 4, 7, 1); c.fillRect(x + 5, y - 21, 1, 16); c.fillStyle = '#3a3030'; c.fillRect(x + 6, y - 14, 2, 5); } });
  g.glow(x + 5, y - 13, 22, '#ffe8b0', 0.7, 0.08); g.pool(x + 5, 26, '#ffe8b0', 0.4, 0.08);
}

// ---- fences, walls, fillers (any width)
function fence(g, R, x, w, kind) {
  if (w <= 0) return;
  if (kind === 'wall') {
    const c = R.pick(BRICK), hh = R.int(12, 18);
    g.r(x, BASE - hh, w, hh, c); g.r(x, BASE - hh - 1, w, 2, sh(c, 0.7));
    for (let i = 0; i < w * 0.4; i++) g.r(x + R.int(0, Math.max(0, w - 3)), BASE - R.int(1, hh - 2), 2, 1, sh(c, 0.9));
    if (w > 20 && R.chance(0.1)) g.dyn.push({ t: 'cat', x: x + R.int(6, w - 10), y: BASE - hh - 1, c: R.pick(['#2a2a30', '#c8843c', '#e8e0d8', '#6a6a70']), ph: R() * 9 });
    if (w > 30 && R.chance(0.6)) tree(g, R, x + R.int(10, w - 10), BASE - 6, 1.2);
  } else if (kind === 'hedge') {
    for (let i = 0; i < w; i++) { const hh = 7 + ((h01(i, x | 0) * 3) | 0); g.r(x + i, BASE - hh, 1, hh, i % 3 ? '#3e6a44' : '#4a7a48'); }
  } else if (kind === 'picket') {
    for (let i = 0; i < w; i += 3) { g.r(x + i, BASE - 8, 2, 8, '#e0dcd0'); g.r(x + i, BASE - 9, 1, 1, '#e0dcd0'); }
    g.r(x, BASE - 6, w, 1, '#c8c4b8');
  } else if (kind === 'rail') { // park / promenade railings: open view
    for (let i = 0; i < w; i += 4) g.r(x + i, BASE - 9, 1, 9, '#30363c');
    g.r(x, BASE - 9, w, 1, '#30363c'); g.r(x, BASE - 3, w, 1, '#30363c');
  } else if (kind === 'post') { // farm post and rail
    for (let i = 2; i < w; i += 12) g.r(x + i, BASE - 9, 2, 9, '#6a5440');
    g.r(x, BASE - 7, w, 1, '#7a644c'); g.r(x, BASE - 4, w, 1, '#7a644c');
  } else if (kind === 'stone') {
    for (let i = 0; i < w; i += 3) { const hh = 6 + ((h01(i, x | 0, 3) * 3) | 0); g.r(x + i, BASE - hh, 3, hh, h01(i, x | 0) > 0.5 ? '#8a8a84' : '#76766e'); }
  }
}
function park(g, R, x, w) {
  fence(g, R, x, w, 'rail');
  for (let i = 0; i < w / 26; i++) tree(g, R, x + 8 + i * 26 + R.int(-4, 4), BASE - R.int(2, 6), R.range(1, 1.5));
  if (w > 40 && R.chance(0.5)) lamp(g, R, x + (w >> 1), 'old');
  if (R.chance(0.3)) toro(g, x + 6, BASE + 2);
}
function alley(g, R, x, w) {
  fence(g, R, x, w, 'wall');
  if (w > 15 && R.chance(0.6)) laundry(g, R, x, BASE - R.int(24, 34), w);
  if (w > 16) { const bx = x + R.int(2, w - 9); g.r(bx, BASE - 9, 6, 9, '#4a5a4e'); g.r(bx - 1, BASE - 10, 8, 2, '#3a463c'); }
}

// ---- farm, forest, coast
function cottage(g, R, x, w) {
  const hw = Math.min(w - 8, R.int(40, 54)), hx = x + ((w - hw) >> 1), h = R.int(20, 26), top = BASE - h;
  const body = R.pick(['#c8c0b0', '#d8d0c0', '#a8a098', '#b8a890']), roof = R.pick(['#6a5a3a', '#5a4a52', '#7a6240']);
  fence(g, R, x, w, 'stone');
  g.r(hx, top, hw, h, body); g.r(hx + hw - 1, top, 1, h, sh(body, 0.82));
  for (let k = 0; k < 13; k++) g.r(hx - 3 + (k >> 1), top - k, hw + 6 - (k | 1) + 1, 1, k % 3 === 2 ? sh(roof, 0.85) : roof);
  chimney(g, R, hx + 4, top - 10, '#8a8078');
  const dx = hx + (hw >> 1) - 3;
  g.r(dx, BASE - 12, 6, 12, R.pick(['#4a6a8a', '#7a3a34', '#3a6a4a']));
  sash(g, hx + 4, BASE - 14, 8, 7, { th: 0.1, late: 0.6 + R() * 0.4, curtain: 1, fig: 0.25 });
  sash(g, hx + hw - 12, BASE - 14, 8, 7, { p: 0.7, curtain: 1, tv: R.chance(0.2) });
  g.glow(hx + 8, BASE - 10, 22, '#ffd27a', 0.6); g.pool(hx + 8, 26, '#ffd27a', 0.4);
  g.dyn.push({ t: 'candle', x: hx + 6, y: BASE - 9 });
  g.win(dx + 7, BASE - 14, 1, 2, { c: '#ffe0a0', th: 0.1, late: 1, noShine: 1 }); g.glow(dx + 7, BASE - 13, 12, '#ffd890', 0.5);
  if (R.chance(0.15)) tunes(g, dx + 3, BASE - 14, 'country', 0.45);
  if (R.chance(0.7)) g.dyn.push({ t: 'dog', x0: x + 3, x1: x + w - 4, y: BASE + 2, c: '#2e2a2c', collie: 1, home: R.int(5, w - 8) });
  if (R.chance(0.05)) neighbour(g, R, dx + 3);
  if (R.chance(0.4)) pinwheel(g, R, hx - 3, BASE - 13);
  if (R.chance(0.35)) furin(g, R, dx + 1, BASE - 18);
}
function barn(g, R, x, w) {
  const bw = Math.min(w - 6, 58), bx = x + ((w - bw) >> 1), h = 30, top = BASE - h, body = R.pick(['#8a3a30', '#6a4a38', '#7a3434']);
  fence(g, R, x, w, 'post');
  g.r(bx, top, bw, h, body);
  for (let i = 0; i < bw; i += 4) g.r(bx + i, top, 1, h, sh(body, 0.86));
  gable(g, bx - 2, bw + 4, top, 14, '#4a4a50');
  const dx = bx + (bw >> 1) - 9;
  g.r(dx, BASE - 20, 18, 20, sh(body, 0.7)); g.r(dx + 8, BASE - 20, 1, 20, sh(body, 0.5));
  for (let k = 0; k < 18; k++) { g.r(dx + k, BASE - 20 + k, 1, 1, '#d8d0c0'); }
  g.r(dx - 1, BASE - 21, 20, 1, '#d8d0c0');
  g.win(dx + 7, top - 6, 4, 4, { p: 0.3 });
  vane(g, R, bx + (bw >> 1), top - 14);
  g.win(dx + 8, BASE - 25, 3, 2, { c: '#ffd890', th: 0.12, late: 1, noShine: 1 }); g.glow(dx + 9, BASE - 22, 26, '#ffd890', 0.7, 0.12); g.pool(dx + 9, 36, '#ffd890', 0.45, 0.12);
  if (w - bw > 14 && R.chance(0.6)) { const sx = bx + bw + 2; g.r(sx, BASE - 9, 12, 9, '#d8c070'); g.r(sx + 1, BASE - 10, 10, 1, '#c8b060'); }
}
function field(g, R, x, w) {
  const k = R.pick(['post', 'post', 'hedge', 'stone', 'none']);
  if (k !== 'none') fence(g, R, x, w, k);
  if ((k === 'post' || k === 'stone') && R.chance(0.35)) g.dyn.push({ t: 'rest', kind: 'lean', x: x + R.int(8, w - 8) });
  if (w > 30 && k !== 'none' && R.chance(0.35)) g.dyn.push({ t: 'dog', x0: x + 4, x1: x + w - 5, y: BASE + 2, c: R.pick(['#c89a5a', '#4a3a30', '#e8e0d0', '#8a6a4a', '#2e2a2c']), collie: R.chance(0.4) ? 1 : 0, home: R.int(6, w - 10) }); // a dog along a field fence (rationed in life.js)
  if (w > 24 && R.chance(0.4)) tree(g, R, x + R.int(8, w - 8), BASE, R.range(1.1, 1.7));
  if (w > 30 && R.chance(0.25)) { const gx = x + R.int(6, w - 20); g.back.x.clearRect(gx, BASE - 10, 14, 10); for (let i = 0; i < 14; i += 13) g.r(gx + i, BASE - 11, 2, 11, '#6a5440'); g.r(gx, BASE - 9, 14, 1, '#7a644c'); g.r(gx, BASE - 4, 14, 1, '#7a644c'); for (let i = 0; i < 12; i++) g.r(gx + 1 + i, BASE - 8 + ((i * 5) / 12 | 0), 1, 1, '#7a644c'); }
  if (w > 20 && R.chance(0.07)) { const px = x + R.int(8, w - 10), s = R.pick(['SEA', 'INN', 'MILL', 'HALT']); g.r(px, BASE - 26, 2, 26, '#5a4636'); g.r(px - 8, BASE - 25, 18, 7, '#e0d8c0'); text(g.back.x, s, px + 1 - (textW(s) >> 1), BASE - 24, '#4a4038'); }
  if (w > 30 && k !== 'none' && k !== 'hedge' && R.chance(0.3)) g.dyn.push({ t: 'birds', x: x + R.int(8, w - 12), y: BASE - (k === 'post' ? 9 : 8), n: R.int(2, 4), small: 1, seed: R.int(1, 9999) });
  if (w > 30 && R.chance(0.1)) pinwheel(g, R, x + R.int(4, w - 4), BASE - 14);
  if (w > 60 && R.chance(0.09)) g.dyn.push({ t: 'horse', x: x + R.int(20, w - 24), y: BASE + 1, c: R.pick(['#7a4a30', '#4a3a34', '#b8a898', '#2e2a2c']), ph: R() * 20 });
  if (w > 40 && R.chance(0.12)) { const sx = x + R.int(10, w - 10); g.r(sx, BASE - 16, 1, 16, '#6a5440'); g.r(sx - 4, BASE - 12, 9, 1, '#6a5440'); g.r(sx - 1, BASE - 19, 3, 3, '#c8b888'); g.r(sx - 2, BASE - 20, 5, 1, '#5a4030'); g.r(sx - 2, BASE - 12, 5, 6, '#8a5a40'); }
}
function woods(g, R, x, w) {
  const n = Math.max(1, (w / 15) | 0);
  for (let i = 0; i < n; i++) { const cx = x + ((i + 0.5) * w) / n + R.int(-4, 4); pine(g.back, R, cx, BASE - R.int(0, 5), R.int(50, 120), R.pick(['#2e4e44', '#35584a', '#2a4840'])); }
  for (let i = 0; i < n; i++) { const cx = x + R.int(0, w); if (R.chance(0.6)) { blob(g.back, cx, BASE - 3, R.int(3, 5), '#3e6a44'); } }
  if (w > 50 && R.chance(0.06)) g.dyn.push({ t: 'deer', x: x + R.int(16, w - 20), y: BASE + 2, c: '#8a6a4a', ph: R() * 20 });
  if (w > 30 && R.chance(0.3)) { const lx = x + R.int(4, w - 16); g.dyn.push({ t: 'rest', kind: 'bench', x: lx + 7 }); g.r(lx, BASE - 4, 14, 4, '#5a4636'); g.r(lx + 13, BASE - 4, 1, 4, '#8a7050'); }
}
function cabin(g, R, x, w) {
  if (w > 24 && R.chance(0.6)) g.dyn.push({ t: 'dog', x0: x + 4, x1: x + w - 5, y: BASE + 2, c: R.pick(['#c89a5a', '#4a3a30', '#e8e0d0', '#8a6a4a', '#2e2a2c']), home: R.int(6, w - 10) }); // rationed in life.js
  woods(g, R, x, 14); woods(g, R, x + w - 14, 14);
  const hw = Math.min(w - 20, 44), hx = x + ((w - hw) >> 1), h = 20, top = BASE - h, body = R.pick(WOOD);
  g.r(hx, top, hw, h, body); for (let y = top + 2; y < BASE; y += 3) g.r(hx, y, hw, 1, sh(body, 0.8));
  gable(g, hx - 3, hw + 6, top, 15, '#3e3a40');
  chimney(g, R, hx + hw - 9, top - 8, '#7a7a78');
  g.r(hx + 5, BASE - 12, 6, 12, sh(body, 0.6));
  sash(g, hx + hw - 16, BASE - 14, 9, 8, { th: 0.08, late: 0.5 + R() * 0.5, c: '#ffc060', fig: 0.3 });
  g.dyn.push({ t: 'candle', x: hx + hw - 13, y: BASE - 8 });
  if (R.chance(0.18)) tunes(g, hx + 8, BASE - 14, 'country', 0.6);
  if (R.chance(0.6)) furin(g, R, hx + 13, BASE - 17);
  g.glow(hx + hw - 12, BASE - 10, 26, '#ffc060', 0.75, 0.08); g.pool(hx + hw - 12, 30, '#ffc060', 0.5, 0.08);
}
function camp(g, R, x, w) {
  woods(g, R, x, 12);
  const cx = x + (w >> 1);
  for (let k = 0; k < 12; k++) g.r(cx - 26 + k, BASE + 2 - k, 24 - k * 2 + 1, 1, k % 4 === 3 ? '#b85a30' : '#d87840');
  g.r(cx - 16, BASE - 6, 4, 8, '#5a3020');
  g.r(cx + 6, BASE + 3, 7, 2, '#5a4636');
  g.dyn.push({ t: 'fire', x: cx + 9, y: BASE + 3 });
  g.glow(cx + 9, BASE, 30, '#ff9a40', 0.9, 0.02); g.pool(cx + 9, 40, '#ff9a40', 0.6, 0.02);
  g.sounds.push({ t: 'fire', x: cx + 9 });
  woods(g, R, x + w - 12, 12);
}
function prom(g, R, x, w) { // open promenade railing with the sea beyond
  if (w > 24 && R.chance(0.3)) g.dyn.push({ t: 'dog', x0: x + 4, x1: x + w - 5, y: BASE + 2, c: R.pick(['#c89a5a', '#4a3a30', '#e8e0d0', '#8a6a4a', '#2e2a2c']), home: R.int(6, w - 10) }); // rationed in life.js
  fence(g, R, x, w, 'rail');
  g.dyn.push({ t: 'rest', kind: 'lean', x: x + (w >> 1) + R.int(-8, 8) });
  if (w > 30 && R.chance(0.4)) { const bx = x + R.int(4, w - 22); g.dyn.push({ t: 'rest', kind: 'bench', x: bx + 9 }); g.r(bx, BASE - 2, 18, 2, '#6a5440'); g.r(bx, BASE - 7, 18, 1, '#6a5440'); g.r(bx + 1, BASE - 7, 1, 9, '#30363c'); g.r(bx + 16, BASE - 7, 1, 9, '#30363c'); }
  if (w > 20 && R.chance(0.15)) { const tx = x + R.int(4, w - 6); g.r(tx, BASE - 12, 1, 14, '#30363c'); g.r(tx - 2, BASE - 15, 6, 3, '#506070'); }
  else if (w > 30 && R.chance(0.14)) sock(g, R, x + R.int(6, w - 6), BASE, 28);
  else if (w > 30 && R.chance(0.14)) flag(g, R, x + R.int(6, w - 6), BASE, 30);
}
function huts(g, R, x, w) {
  if (w > 24 && R.chance(0.45)) g.dyn.push({ t: 'dog', x0: x + 4, x1: x + w - 5, y: BASE + 2, c: R.pick(['#c89a5a', '#4a3a30', '#e8e0d0', '#8a6a4a', '#2e2a2c']), home: R.int(6, w - 10) }); // rationed in life.js
  const n = Math.max(1, (w / 17) | 0), ox = x + ((w - n * 17) >> 1);
  fence(g, R, x, w, 'rail');
  for (let i = 0; i < n; i++) {
    const hx = ox + i * 17, c = R.pick(['#e87a70', '#70b8d8', '#f0d070', '#80c898', '#e8a0c0', '#f0f0e8']);
    for (let k = 0; k < 15; k++) g.r(hx + k, BASE - 16, 1, 18, k % 4 < 2 ? c : '#f4f0e8');
    gable(g, hx - 1, 17, BASE - 16, 6, sh(c, 0.7));
    g.r(hx + 5, BASE - 10, 5, 12, sh(c, 0.6));
    if (R.chance(0.25)) g.win(hx + 6, BASE - 14, 3, 3, { c: '#ffd890', p: 0.8 });
    if (R.chance(0.3)) pinwheel(g, R, hx + 12, BASE - 28);
    for (let k = 1; k < 15; k += 3) g.win(hx + k, BASE - 16, 1, 1, { c: ['#ffd27a', '#ff9a8a', '#bfe3ff'][(k + i) % 3], th: 0.1, late: 1, noShine: 1, glass: '#5a5048' });
  }
}
function kiosk(g, R, x, w) {
  fence(g, R, x, w, 'rail');
  const kw = Math.min(w - 4, 34), kx = x + ((w - kw) >> 1), s = R.pick([{ n: 'CHIPS', c: '#ffe0a0', neon: '#ffb040' }, { n: 'ICES', c: '#ffe8f0', neon: '#ff80b0' }, { n: 'ARCADE', c: '#e0c8ff', neon: '#60d0ff' }, { n: 'TEA', c: '#ffdcb0', neon: '#ffa060' }].filter((s) => textW(s.n) <= kw - 4));
  g.r(kx, BASE - 26, kw, 28, '#e8e0d0'); g.r(kx - 2, BASE - 29, kw + 4, 4, '#3a6a8a');
  for (let i = 0; i < kw + 4; i += 4) g.r(kx - 2 + i, BASE - 25, 2, 2, '#3a6a8a');
  g.r(kx + 2, BASE - 36, kw - 4, 7, '#2a3040'); g.neon(s.n, kx + ((kw - textW(s.n)) >> 1), BASE - 35, s.neon);
  g.win(kx + 3, BASE - 21, kw - 6, 10, { c: s.c, th: 0.05, late: 0.8, inner: (c) => { figure(c, kx + (kw >> 1), BASE - 11, '#4a3838'); c.fillStyle = 'rgba(70,40,30,.7)'; c.fillRect(kx + 3, BASE - 13, kw - 6, 1); } });
  g.r(kx + 2, BASE - 11, kw - 4, 2, '#b8b0a0');
  g.glow(kx + kw / 2, BASE - 16, 30, s.c, 0.7, 0.05); g.pool(kx + kw / 2, kw + 14, s.c, 0.55, 0.05); g.glow(kx + kw / 2, BASE - 33, 20, s.neon, 0.6, 0.05);
  g.dyn.push({ t: 'shop', x: kx + kw / 2, late: 0.8 });
  pinwheel(g, R, kx - 3, BASE - 13); if (R.chance(0.6)) pinwheel(g, R, kx + kw + 2, BASE - 12);
}
function hotel(g, R, x, w) {
  const h = R.int(56, 70), top = BASE - h, body = R.pick(['#e8e0d0', '#f0d8c8', '#d0e0e8']);
  g.r(x + 1, top, w - 2, h, body); g.r(x + w - 2, top, 1, h, sh(body, 0.8)); g.r(x, top - 2, w, 3, sh(body, 0.7));
  const cols = ((w - 6) / 11) | 0, ox = x + ((w - cols * 11 + 4) >> 1);
  for (let y = top + 6; y < BASE - 24; y += 13) for (let i = 0; i < cols; i++) { sash(g, ox + i * 11, y, 7, 8, { p: 0.45, curtain: 1, fig: 0.12 }); g.r(ox + i * 11 - 1, y + 8, 9, 2, '#30363c'); }
  g.r(x + 1, BASE - 20, w - 2, 20, sh(body, 0.85));
  flag(g, R, x + 4, top - 2, 14);
  if (textW('HOTEL') < w - 6) { g.r(x + ((w - 24) >> 1), top - 9, 24, 7, '#2a3040'); g.neon('HOTEL', x + ((w - 19) >> 1), top - 8, '#ff9a70'); g.glow(x + w / 2, top - 5, 24, '#ff9a70', 0.6); }
  const dx = x + (w >> 1) - 7;
  g.win(dx, BASE - 15, 14, 15, { c: '#ffe0a8', th: 0.05, late: 1, inner: (c) => { c.fillStyle = 'rgba(80,50,30,.6)'; c.fillRect(dx + 6, BASE - 15, 2, 15); figure(c, dx + 2, BASE, '#3a3040'); if (w % 2) figure(c, dx + 10, BASE, '#4a3430'); } });
  for (let i = 0; i < 2; i++) { const wx = i ? dx + 18 : dx - 12; if (wx > x + 2 && wx + 9 < x + w - 2) sash(g, wx, BASE - 15, 9, 9, { th: 0.08, late: 0.8, curtain: 1 }); }
  if (R.chance(0.35)) tunes(g, dx + 7, BASE - 18, 'jazz', 0.7);
  g.pool(dx + 7, 34, '#ffe0a8', 0.5, 0.05); g.glow(dx + 7, BASE - 8, 26, '#ffe0a8', 0.55, 0.05);
}

// ---- bridge: railings and hangers, the cables are strung in world.js
function span(g, R, x, w) {
  for (let i = 0; i < w; i += 6) g.r(x + i, BASE - 11, 1, 11, '#3a424e');
  g.r(x, BASE - 11, w, 1, '#4a5360'); g.r(x, BASE - 6, w, 1, '#3a424e'); g.r(x, BASE - 1, w, 1, '#3a424e');
  if (R.chance(0.14)) g.dyn.push({ t: 'rest', kind: 'lean', x: x + (w >> 1) }); // a place to lean every so often, not at every span
}
// ---- salt flat: almost nothing, which is the point
function flat(g, R, x, w) {
  if (w > 60 && R.chance(0.1)) { const px = x + (w >> 1); g.r(px, BASE - 30, 2, 31, '#5a4636'); g.r(px - 7, BASE - 28, 16, 1, '#5a4636'); g.r(px - 7, BASE - 27, 1, 2, '#3a3438'); g.r(px + 8, BASE - 27, 1, 2, '#3a3438'); }
  else if (w > 60 && R.chance(0.07)) phonebox(g, R, x + (w >> 1));
  else if (w > 60 && R.chance(0.1)) sock(g, R, x + (w >> 1), BASE + 1, 30);
  else if (w > 60 && R.chance(0.07)) lamp(g, R, x + (w >> 1), 'wood');
  else if (w > 60 && R.chance(0.1)) { const bx = x + (w >> 1); g.dyn.push({ t: 'rest', kind: 'bench', x: bx + 8 }); g.r(bx, BASE - 2, 16, 1, '#6a5440'); g.r(bx, BASE - 7, 16, 1, '#6a5440'); g.r(bx + 1, BASE - 7, 1, 9, '#30363c'); g.r(bx + 14, BASE - 7, 1, 9, '#30363c'); }
}
// ---- industrial
function chain(g, R, x, w) {
  if (w <= 0) return;
  for (let i = 0; i < w; i++) for (let y = BASE - 20; y < BASE; y++) if ((i + y + (x | 0)) % 3 === 0) g.r(x + i, y, 1, 1, '#5a626c');
  for (let i = 0; i < w; i += 14) { g.r(x + i, BASE - 22, 1, 22, '#3e444c'); line(g.back, x + i, BASE - 22, x + i + 3, BASE - 25, '#3e444c'); }
  g.r(x, BASE - 21, w, 1, '#3e444c'); g.r(x, BASE - 24, w, 1, '#4a5058');
  if (w > 30 && R.chance(0.16)) sock(g, R, x + R.int(6, w - 6), BASE - 20, 16);
  if (w > 34 && R.chance(0.14)) { const bx = x + R.int(8, w - 14); g.r(bx, BASE - 5, 7, 8, '#4a4038'); g.r(bx, BASE - 3, 7, 1, '#342c28'); g.r(bx, BASE, 7, 1, '#342c28'); g.dyn.push({ t: 'fire', x: bx + 3, y: BASE - 5 }); g.glow(bx + 3, BASE - 8, 26, '#ff9a40', 0.9, 0.02); g.pool(bx + 3, 36, '#ff9a40', 0.55, 0.02); g.sounds.push({ t: 'fire', x: bx + 3 }); }
  if (w > 24 && R.chance(0.3)) { const sx = x + R.int(4, w - 12); g.r(sx, BASE - 15, 9, 7, '#e0b830'); g.r(sx + 4, BASE - 14, 1, 3, '#2a2a2a'); g.r(sx + 4, BASE - 10, 1, 1, '#2a2a2a'); }
}
function warehouse(g, R, x, w) {
  const h = R.int(34, 52), top = BASE - h, body = R.pick(['#8a9098', '#7e8a84', '#98908a', '#6e7a88', '#a09478']);
  g.r(x, top, w, h, body);
  for (let i = 0; i < w; i += 3) g.r(x + i, top, 1, h, sh(body, 0.88));
  for (let k = 0; k < 6; k++) g.r(x - 1 + k * 2, top - k - 1, w + 2 - k * 4, 1, sh(body, k % 2 ? 0.6 : 0.68));
  for (let i = 0; i < w / 4; i++) g.r(x + R.int(1, w - 2), top + R.int(2, h - 12), 1, R.int(4, 12), sh(body, 0.74));
  const dw = Math.min(26, w - 30), dx = x + R.int(4, w - dw - 22);
  g.r(dx - 1, BASE - 25, dw + 2, 25, sh(body, 0.6)); for (let y = BASE - 24; y < BASE; y += 2) g.r(dx, y, dw, 1, '#5a6068');
  const nm = R.pick(['UNIT 4', 'DEPOT', 'NO 7', 'GATE 2', 'STORES', 'DOCK 3']);
  if (textW(nm) < w - 8) text(g.back.x, nm, x + 4, top + 4, sh(body, 0.5));
  g.win(dx + (dw >> 1) - 2, BASE - 29, 5, 2, { c: '#ffb050', th: 0.1, late: 1, noShine: 1 }); g.glow(dx + (dw >> 1), BASE - 24, 30, '#ffa040', 0.8); g.pool(dx + (dw >> 1), 44, '#ffa040', 0.5);
  const ox = dx + dw + 5;
  g.r(ox, BASE - 14, 6, 14, sh(body, 0.55)); sash(g, ox + 8, BASE - 15, 7, 7, { th: 0.1, late: 0.5 + R() * 0.5, c: '#d8e8c0', fig: 0.3 });
  if (R.chance(0.13)) { tunes(g, dx + (dw >> 1), BASE - 20, 'rave', 1, { night: 1 }); for (let k = 0; k < 3; k++) { g.r(x + 5 + k * 8, top + 11, 5, 3, '#2a2e38'); g.dyn.push({ t: 'strobe', x: x + 5 + k * 8, y: top + 11, k }); } }
  if (R.chance(0.6)) { const vx = x + R.int(6, w - 8); g.r(vx, top - 10, 3, 8, '#5a6068'); g.r(vx - 1, top - 11, 5, 1, '#4a5058'); g.dyn.push({ t: 'smoke', x: vx + 1, y: top - 12 }); }
}
function tank(g, R, x, w) {
  chain(g, R, x, w);
  const tw = Math.min(w - 8, R.int(30, 46)), tx = x + ((w - tw) >> 1), h = R.int(40, 62), top = BASE - h, body = R.pick(['#b0b4b8', '#a8b0a8', '#c0b8a8', '#98a4b0']);
  for (let k = 0; k < 5; k++) g.r(tx + 5 - k, top + k, tw - 10 + k * 2, 1, sh(body, 1.1));
  g.r(tx, top + 5, tw, h - 5, body); g.r(tx, top + 5, 3, h - 5, sh(body, 1.15)); g.r(tx + tw - 6, top + 5, 6, h - 5, sh(body, 0.8)); g.r(tx + tw - 2, top + 5, 2, h - 5, sh(body, 0.66));
  for (let y = top + 14; y < BASE; y += 12) g.r(tx, y, tw, 1, sh(body, 0.75));
  for (let i = 0; i < 6; i++) g.r(tx + R.int(3, tw - 4), top + R.int(8, h - 16), 1, R.int(5, 14), '#8a6a4a');
  const lx = tx + R.int(6, tw - 12); g.r(lx, top + 2, 1, h - 2, '#4a5058'); g.r(lx + 3, top + 2, 1, h - 2, '#4a5058'); for (let y = top + 4; y < BASE; y += 3) g.r(lx + 1, y, 2, 1, '#4a5058');
  g.r(tx - 1, top + 4, tw + 2, 1, '#4a5058'); for (let i = 0; i < tw; i += 4) g.r(tx + i, top + 1, 1, 3, '#4a5058');
  g.dyn.push({ t: 'blink', x: tx + (tw >> 1), y: top - 2, ph: R() * 6 }); g.r(tx + (tw >> 1), top - 1, 1, 1, '#503030');
}
function pipes(g, R, x, w) {
  chain(g, R, x, w);
  const cs = ['#c0a030', '#a8a8b0', '#8a4a3a', '#5a7a8a'];
  for (let i = 4; i < w; i += 26) { g.r(x + i, BASE - 38, 2, 38, '#4a5058'); g.r(x + i - 3, BASE - 39, 8, 1, '#4a5058'); g.r(x + i - 3, BASE - 28, 8, 1, '#4a5058'); }
  for (let k = 0; k < 3; k++) { const c = R.pick(cs), y = BASE - 43 + k * 2; g.r(x, y + k, w, 2, c); g.r(x, y + k + 1, w, 1, sh(c, 0.75)); }
  { const c = R.pick(cs); g.r(x, BASE - 32, w, 3, c); g.r(x, BASE - 30, w, 1, sh(c, 0.72)); for (let i = 9; i < w; i += 19) g.r(x + i, BASE - 33, 2, 5, sh(c, 0.6)); }
  if (R.chance(0.5)) g.dyn.push({ t: 'smoke', x: x + R.int(6, w - 6), y: BASE - 34, small: 1 });
}
function substation(g, R, x, w) {
  chain(g, R, x, w);
  for (let i = 6; i + 16 < w; i += 22) {
    const tx = x + i; g.r(tx, BASE - 16, 14, 16, '#7a8288'); g.r(tx + 11, BASE - 16, 3, 16, '#626a70'); for (let k = 1; k < 13; k += 2) g.r(tx + k, BASE - 13, 1, 11, '#5a6268');
    for (let k = 0; k < 3; k++) { g.r(tx + 2 + k * 5, BASE - 23, 1, 7, '#c8c0b0'); g.r(tx + 1 + k * 5, BASE - 21, 3, 1, '#a09888'); g.r(tx + 1 + k * 5, BASE - 19, 3, 1, '#a09888'); }
    if (i + 38 < w) line(g.back, tx + 12, BASE - 23, tx + 24, BASE - 23, '#30363c');
  }
  g.r(x + 2, BASE - 44, 2, 44, '#4a5058'); g.r(x + w - 4, BASE - 44, 2, 44, '#4a5058'); g.r(x + 2, BASE - 44, w - 4, 2, '#4a5058');
  for (let i = 8; i < w - 6; i += 9) { g.r(x + i, BASE - 42, 1, 5, '#c8c0b0'); line(g.back, x + i, BASE - 37, x + i + R.int(-3, 3), BASE - 24, '#30363c'); }
  g.win(x + (w >> 1), BASE - 47, 2, 2, { c: '#c8e0ff', th: 0.1, late: 1, noShine: 1 }); g.glow(x + (w >> 1), BASE - 44, 26, '#b8d4ff', 0.6);
  g.sounds.push({ t: 'hum', x: x + (w >> 1) });
}
function containers(g, R, x, w) {
  chain(g, R, x, w);
  const cs = ['#b04a3a', '#3a6a9a', '#3e7a58', '#c89030', '#8a8e94', '#6a4a7a'];
  for (let row = 0; row < 3; row++) for (let i = 2 + row * 5; i + 28 < w - row * 9; i += 30) {
    if (row && R.chance(0.45)) continue;
    const c = R.pick(cs), cx = x + i, cy = BASE - (row + 1) * 13;
    g.r(cx, cy, 28, 13, c); for (let k = 2; k < 28; k += 3) g.r(cx + k, cy + 1, 1, 11, sh(c, 0.82)); g.r(cx, cy, 28, 1, sh(c, 1.2)); g.r(cx, cy + 12, 28, 1, sh(c, 0.6));
  }
}
function hut(g, R, x, w) {
  chain(g, R, x, 6); chain(g, R, x + w - 8, 8);
  const hx = x + 6; g.r(hx, BASE - 22, 18, 22, '#b8b4a8'); g.r(hx - 1, BASE - 24, 20, 3, '#4a5058');
  g.win(hx + 3, BASE - 18, 12, 8, { c: '#ffd890', th: 0.06, late: 1, inner: (c) => figure(c, hx + 8, BASE - 10, '#4a3838') });
  g.glow(hx + 9, BASE - 13, 22, '#ffd890', 0.7, 0.06); g.pool(hx + 9, 30, '#ffd890', 0.45, 0.06);
  for (let i = 0; i < w - 34; i += 4) g.r(hx + 22 + i, BASE - 10, 4, 2, (i >> 2) % 2 ? '#d8d0c0' : '#c04a38');
  g.r(hx + 20, BASE - 12, 3, 12, '#4a5058');
}
function stack(g, R, x, w) {
  chain(g, R, x, w);
  const cx = x + (w >> 1), body = R.pick(['#a8a09c', '#b0a8a0', '#989ca4']);
  g.r(cx - 12, BASE - 18, 24, 18, sh(body, 0.75)); g.r(cx - 13, BASE - 20, 26, 3, '#4a5058');
  for (let y = BASE - 20; y > -4; y--) { const hw = 4 + ((y + 4) / 40 | 0); g.r(cx - hw, y, hw * 2, 1, ((y / 14) | 0) % 5 === 1 ? '#b85a48' : body); g.r(cx + hw - 2, y, 2, 1, sh(body, 0.72)); }
  g.r(cx - 6, BASE - 60, 1, 40, '#4a5058');
}

// [generator, weight, minWidth, maxWidth]
const any = (kind) => (g, R, x, w) => fence(g, R, x, w, kind);
export const BIOMES = {
  city: { list: [[tower, 5, 58, 92], [midblock, 4, 44, 70], [shop, 1.6, 34, 56], [billboard, 0.5, 40, 64], [alley, 0.8, 10, 26], [park, 0.4, 40, 70], [grove, 0.2, 48, 70], [openHouse, 0.18, 46, 56]], fill: alley, lamp: 'city', lampGap: 104 },
  high: { list: [[shop, 7, 32, 60], [midblock, 1.2, 44, 62], [terrace, 1.2, 30, 38], [alley, 0.5, 8, 18], [park, 0.4, 36, 60], [grove, 0.45, 48, 72], [openHouse, 0.3, 46, 56]], fill: alley, lamp: 'old', lampGap: 88 },
  suburb: { list: [[house, 5, 60, 84], [terrace, 3, 30, 38], [park, 1, 40, 80], [shop, 0.6, 36, 52], [any('hedge'), 0.6, 14, 30], [grove, 0.3, 48, 72], [openHouse, 0.45, 46, 58]], fill: any('hedge'), lamp: 'city', lampGap: 136 },
  farm: { list: [[field, 9, 50, 110], [cottage, 1.3, 58, 76], [barn, 0.9, 64, 90], [waylight, 0.5, 40, 70]], fill: any('post'), lamp: 'wood', lampGap: 420 },
  forest: { list: [[woods, 8, 30, 90], [cabin, 0.7, 72, 90], [camp, 0.35, 70, 84], [any('none'), 0.8, 20, 50], [forestLight, 0.7, 50, 70]], fill: woods, lamp: null, lampGap: 0 },
  bridge: { list: [[span, 1, 60, 110]], fill: span, lamp: 'old', lampGap: 104 },
  salt: { list: [[flat, 1, 90, 170]], fill: any('none'), lamp: null, lampGap: 0 },
  works: { list: [[warehouse, 3, 62, 100], [tank, 1.6, 44, 66], [pipes, 2, 50, 110], [substation, 1.3, 52, 84], [containers, 1.5, 44, 100], [hut, 0.5, 46, 56], [stack, 0.8, 34, 48], [chain, 2.2, 30, 80]], fill: chain, lamp: 'city', lampGap: 104 },
  coast: { list: [[prom, 7, 50, 110], [huts, 1.5, 38, 72], [kiosk, 1.2, 40, 52], [hotel, 0.8, 56, 80], [shop, 0.5, 36, 52]], fill: any('rail'), lamp: 'old', lampGap: 96 },
};
export { lamp, phonebox, tree, fence, gable, sash, chimney, figure, shop, SHOPS, WARM, MIXED, ROOF, PAINT, BRICK, CONC };
