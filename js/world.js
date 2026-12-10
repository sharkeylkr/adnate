// The endless strip: biome noise, cached chunks for each parallax layer, ground, vehicle routes.
import { H, BASE, KERB, sh, mk } from './palette.js';
import { hash, h01, rng, noise1, clamp, smooth } from './rng.js';
import { G, CW, M, BIOMES, lamp, phonebox, blob, pine, gable, line, pylon } from './structures.js';

export const MB = 141;          // mid layer base line
export const P_FAR = 0.12, P_MID = 0.4, P_FG = 1.6;
const RC = 4200;
const SEG = 2200;               // average length of one place: about 80 seconds of walking
const ORDER = ['coast', 'city', 'high', 'suburb', 'farm', 'forest'];
const FV = { coast: 0.05, city: 0.25, high: 0.44, suburb: 0.6, farm: 0.76, forest: 0.95, works: 0.25, bridge: 0.44, salt: 0.76 };
const SPECIAL = ['bridge', 'salt', 'works'];
export const SPAN = 572;        // bridge tower spacing
export const PYG = 364;         // pylon spacing in the works
const PARMS = [[12, 22], [36, 28], [60, 24]];
export const cableY = (x) => { const u = (((x % SPAN) + SPAN) % SPAN) / SPAN; return 6 + 104 * 4 * u * (1 - u); };                // one vehicle route per this many pixels
const MWIN = ['#e8b458', '#dca048', '#f0c478', '#e8b458', '#a8c4e8', '#e09880'];
const MIDC = ['#7a8296', '#868ea0', '#70788c', '#8c8490', '#808894'];

export function drawCar(pen, x, y, col, dir = 1) {
  pen.r(x, y - 6, 26, 5, col); pen.r(x + 5, y - 10, 15, 4, col);
  pen.r(x + 6, y - 9, 6, 3, '#28303c'); pen.r(x + 13, y - 9, 6, 3, '#28303c');
  pen.r(x, y - 2, 26, 1, sh(col, 0.7));
  pen.r(x + 3, y - 3, 5, 3, '#18181c'); pen.r(x + 18, y - 3, 5, 3, '#18181c');
  pen.r(dir > 0 ? x + 25 : x, y - 5, 1, 2, '#e8e0c0'); pen.r(dir > 0 ? x : x + 25, y - 5, 1, 2, '#903030');
}

function makeSnow(src, ground) {
  const w = src.width, [c, x] = mk(w, H);
  const d = src.getContext('2d').getImageData(0, 0, w, H).data;
  x.fillStyle = '#eaf0fa';
  for (let i = 0; i < w; i++) {
    let prev = d[i * 4 + 3] > 0;
    for (let y = 1; y < ground; y++) {
      const o = d[(y * w + i) * 4 + 3] > 0;
      if (o && !prev) x.fillRect(i, y, 1, (hash(i, y) & 3) ? 2 : 1);
      prev = o;
    }
  }
  return [c, x];
}

// each window's own moment to come on in the epilogue
export const winTurn = (w) => w.turn ?? (((w.x * 7 + w.y * 13) % 23) + 23) % 23 / 23;

export class World {
  constructor(seed, force) {
    this.seed = seed; this.force = force || null;
    this.layers = { far: new Map(), mid: new Map(), play: new Map(), fg: new Map() };
    this.routes = new Map(); this.segs = new Map(); this.called = null; this.over = null; this.edges = null; this.extra = [];
  }
  // ---- places. The strip is cut into segments of roughly 50 to 115 seconds of walking,
  // each one place. Neighbouring places sit next to each other on an urban-to-rural axis,
  // and one segment in four is a set piece (bridge, salt flat or works).
  edge(k) { return this.edges && this.edges.has(k) ? this.edges.get(k) : k === 0 ? -400 : k * SEG + Math.round((h01(this.seed, k, 501) - 0.5) * 900); } // the first place always begins behind the walker
  // In the epilogue the street stops being new: from a chosen chunk on, every chunk is the one before it again.
  // `fold` maps any place in that region back onto the chunk it copies, so the ground and horizon agree.
  startEcho(from) { this.echo = from; }
  fold(x) { const e = this.echo; if (!e || x < e.play * CW) return x; return (e.play - 1) * CW + ((((x - e.play * CW) % CW) + CW) % CW); }
  segIndex(x) { x = this.fold(x); let k = Math.floor(x / SEG); if (x < this.edge(k)) k--; else if (x >= this.edge(k + 1)) k++; return k; }
  base(k) {
    if (k === 0) return 2; // every world begins on a high street
    const n = noise1(k / 2.3, this.seed + 11) * 0.7 + noise1(k / 0.9, this.seed + 12) * 0.3;
    return Math.min(5, Math.floor(clamp((n - 0.5) * 2.2 + 0.5) * 6));
  }
  // the ordinary place a segment would be, before any set piece is laid over it
  plain(k) {
    let i = this.base(k);
    if (k !== 0 && i === this.base(k - 1)) { const j = i + (h01(this.seed, k, 502) < 0.5 ? -1 : 1); i = j < 0 ? 1 : j > 5 ? 4 : j; }
    return ORDER[i];
  }
  seg(k) {
    let g = this.segs.get(k);
    if (!g) {
      let type = this.plain(k);
      const grp = Math.floor(k / 4), pick = grp * 4 + 1 + Math.floor(h01(this.seed, grp, 503) * 2);
      if (k === pick && k !== 0 && k !== -1) {
        const t = h01(this.seed, k, 504), rural = (b) => b === 'farm' || b === 'forest';
        // a salt flat only opens out of open country, and never early in a walk
        const open = (b) => rural(b) || b === 'coast', saltOk = rural(type) && open(this.plain(k - 1)) && open(this.plain(k + 1)) && Math.abs(k) >= 5;
        type = type === 'coast' ? 'bridge' : rural(type) ? (saltOk && t < 0.9 ? 'salt' : t < 0.8 ? 'bridge' : 'works') : (t < 0.55 ? 'works' : 'bridge');
      }
      if (this.over && this.over.has(k)) type = this.over.get(k);
      g = { k, x0: this.edge(k), x1: this.edge(k + 1), type, v: FV[type] };
      this.segs.set(k, g);
    }
    return g;
  }
  segAt(x) { return this.seg(this.segIndex(x)); }
  // Bring a salt flat to the walker: used for the last meeting with Halie. It begins about `dist` pixels
  // ahead. There is always at least one whole place between here and the flat, which is made open country
  // if it is not already, so the flat is never reached straight from a town and nothing on screen changes.
  // Where the neighbouring places allow it, the flat's start is moved to the chosen point.
  callSalt(x, dist = 3700) {
    if (this.force) return null;
    this.over = this.over || new Map(); this.edges = this.edges || new Map();
    const cur = this.segIndex(x), target = Math.round(x + dist);
    let k = Math.max(this.segIndex(target), cur + 2);
    const start = Math.max(target, this.edge(k - 1) + 500);
    if (start <= this.edge(k) || this.edge(k + 1) - start >= 1300) this.edges.set(k, start);
    else { k++; }
    const open = (b) => b === 'farm' || b === 'forest' || b === 'coast';
    for (let j = k - 2; j <= k + 1; j++) this.segs.delete(j);
    const sides = [k - 1, k + 1].filter((j) => !open(this.seg(j).type));
    this.over.set(k, 'salt'); for (const j of sides) this.over.set(j, 'farm');
    for (let j = k - 2; j <= k + 1; j++) this.segs.delete(j);
    for (const m of Object.values(this.layers)) m.clear(); if (this.views) this.views.clear();
    return (this.called = k);
  }
  // Make sure there is open sky soon: used for the sunset meeting with Halie. If the walker is not already
  // well inside a place with a wide sky, the next place along becomes a seafront or a bridge, beginning a
  // little way ahead (always off screen, so nothing visible changes).
  openSky(b) { return b === 'coast' || b === 'bridge' || b === 'farm' || b === 'salt'; }
  callOpen(x) {
    if (this.force) return null;
    const cur = this.segIndex(x), g = this.seg(cur);
    if (this.openSky(g.type) && (g.x1 - x > 2000 || this.openSky(this.seg(cur + 1).type))) return cur;
    this.over = this.over || new Map(); this.edges = this.edges || new Map();
    let k = cur + 1;
    if (this.edge(k) < x + 750) k++; // too close to change without being seen
    // bring its start nearer if it is a long way off, leaving the place before it at least a short stretch
    const near = Math.round(Math.max(x + 1100, this.edge(k - 1) + 900));
    if (near < this.edge(k) - 200 && this.edge(k + 1) - near < 4200) this.edges.set(k, near);
    for (let j = k - 1; j <= k + 1; j++) this.segs.delete(j);
    if (!this.openSky(this.seg(k).type)) this.over.set(k, h01(this.seed, k, 507) < 0.55 ? 'coast' : 'bridge');
    for (let j = k - 1; j <= k + 1; j++) this.segs.delete(j);
    for (const m of Object.values(this.layers)) m.clear(); if (this.views) this.views.clear();
    return k;
  }
  // Each stretch of a biome has one place to stop: the bench or rail with the most open view behind it.
  // Every bench and rail is still drawn; only this one can be used. The choice is remembered per stretch
  // (chunks are dropped and rebuilt as the walker moves, so it cannot live on the benches themselves).
  viewSpot(k) {
    this.views = this.views || new Map();
    if (this.views.has(k)) return this.views.get(k);
    const x0 = this.edge(k), x1 = this.edge(k + 1), mid = (x0 + x1) / 2, half = Math.max(1, (x1 - x0) / 2);
    let best = null;
    for (let i = Math.floor(x0 / CW); i <= Math.floor((x1 - 1) / CW); i++) {
      const c = this.chunk('play', i);
      for (const d of c.dyn) {
        if (d.t !== 'rest') continue;
        const wx = i * CW + d.x; if (wx < x0 || wx >= x1) continue;
        // how much sky shows above head height in the 40 px either side
        const sx = Math.max(0, Math.round(M + d.x - 40)), sw = Math.min(c.base.width - sx, 80), y0 = 30, sh = BASE - 14 - y0;
        const px = c.base.getContext('2d').getImageData(sx, y0, sw, sh).data; let solid = 0;
        for (let p = 3; p < px.length; p += 16) if (px[p] > 40) solid++;
        const score = 1 - solid / (px.length / 16) - 0.12 * Math.abs(wx - mid) / half;
        if (!best || score > best.score) best = { x: wx, kind: d.kind, score };
      }
    }
    this.views.set(k, best);
    return best;
  }
  // The epilogue's two places: a stretch of city (for the windows), then an open place (for the last walk).
  // Laid ahead of the walker and out of sight, or, for the test option, right where the world begins.
  callEpilogue(x, open, here, at) {
    if (this.force) return null;
    this.over = this.over || new Map(); this.edges = this.edges || new Map();
    let k = this.segIndex(x), s;
    if (here) s = this.edge(k);
    else if (at != null) { s = Math.round(at); k = this.segIndex(s) + 1; this.edges.set(k, s); } // begin exactly here (a point out of sight): what lies beyond it becomes the city
    else { k++; if (this.edge(k) < x + 750) k++; s = Math.min(this.edge(k), Math.round(Math.max(x + 850, this.edge(k - 1) + 600))); this.edges.set(k, s); }
    const end = Math.round((here ? x : s) + 1150); // just long enough for the windows to fill before the open place
    this.edges.set(k + 1, end); this.edges.set(k + 2, Math.max(this.edge(k + 2), end + 1200));
    this.over.set(k, 'city'); this.over.set(k + 1, open); this.epi = s;
    for (let j = k - 1; j <= k + 2; j++) this.segs.delete(j);
    for (const m of Object.values(this.layers)) m.clear(); if (this.views) this.views.clear();
    return { x0: s, x1: end };
  }
  special(x) { const g = this.segAt(x); return SPECIAL.includes(g.type) ? g : null; }
  // how far inside a set piece x is, 0..1, for blending the horizon
  spw(x) { x = this.fold(x); if (SPECIAL.includes(this.force)) return { type: this.force, w: 1 }; const z = this.force ? null : this.special(x); return z ? { type: z.type, w: clamp(Math.min(x - z.x0, z.x1 - x) / 260) } : { type: null, w: 0 }; }
  biomeAt(x) { return this.force || this.segAt(this.fold(x)).type; }
  // position on the urban-to-rural axis, eased across segment edges so the horizon changes gradually
  fval(x) {
    x = this.fold(x);
    if (this.force) return FV[this.force];
    const g = this.segAt(x), d0 = x - g.x0, d1 = g.x1 - x;
    if (d0 < 300) return g.v + (this.seg(g.k - 1).v - g.v) * 0.5 * (1 - smooth(0, 300, d0));
    if (d1 < 300) return g.v + (this.seg(g.k + 1).v - g.v) * 0.5 * (1 - smooth(0, 300, d1));
    return g.v;
  }

  // ---- vehicle routes: fixed start and stop
  route(k) {
    let r = this.routes.get(k);
    if (!r) {
      const R = rng(this.seed, k, 4242);
      // the very first stop sits 50 to 60 seconds' walk from the start, so that the first stop anyone
      // sees is one they can board; its far end still leaves the usual gap before the next route
      const ra = R.int(0, 480), rb = R.int(0, 900);
      const x0 = k === 0 ? 1450 + Math.round((ra * 250) / 480) : k * RC + 520 + ra, x1 = Math.min(x0 + 1700 + rb, (k + 1) * RC - 320);
      const b = this.biomeAt(x0), t = R();
      const type = b === 'salt' ? (t < 0.65 ? 'train' : 'bike') : b === 'works' ? (t < 0.4 ? 'train' : t < 0.7 ? 'tram' : 'bus') : b === 'bridge' ? (t < 0.4 ? 'tram' : t < 0.75 ? 'bus' : 'bike')
        : b === 'city' || b === 'high' ? (t < 0.5 ? 'tram' : 'bus')
        : b === 'suburb' ? (t < 0.6 ? 'bus' : 'bike')
        : b === 'farm' ? (t < 0.45 ? 'train' : t < 0.75 ? 'bus' : 'bike')
        : b === 'forest' ? (t < 0.6 ? 'train' : 'bike')
        : (t < 0.4 ? 'bus' : t < 0.8 ? 'bike' : 'tram');
      r = { k, x0, x1, type, hue: R() };
      this.routes.set(k, r);
    }
    return r;
  }
  routesNear(x) { if (this.echo && x >= this.echo.play * CW - 200) return []; const k = Math.floor(x / RC), out = [this.route(k - 1), this.route(k), this.route(k + 1)]; for (const r of this.extra) if (x > r.x0 - RC && x < r.x1 + RC) out.push(r); return out; }
  // Put a stop a little way ahead of the walker, off screen: used so that a first ride turns up in good time.
  // Only a bus or a bike, so that no rails have to appear underfoot.
  addStop(x, dir, ahead) {
    // never beside another stop: both ends of every route count as taken, whether or not you can board there
    const busy = (p) => { for (const r of this.routesNear(p)) if (Math.abs(p - r.x0) < 350 || Math.abs(p - r.x1) < 350) return true; return false; };
    let a = Math.round(x + dir * ahead); const len = 1900 + (hash(this.seed, a, 88) % 600);
    for (let n = 0; n < 60 && (busy(a) || busy(a + dir * len)); n++) a += dir * 110;
    const b = a + dir * len, bi = this.biomeAt(a);
    const r = { k: 90000 + this.extra.length, x0: Math.min(a, b), x1: Math.max(a, b), type: bi === 'forest' || bi === 'salt' ? 'bike' : 'bus', hue: h01(this.seed, a, 89) };
    this.extra.push(r); this.layers.play.clear();
    return r;
  }
  nearStop(x, d = 60) { for (const r of this.routesNear(x)) if (Math.abs(x - r.x0) < d || Math.abs(x - r.x1) < d) return r; return null; }

  chunk(layer, i) {
    const m = this.layers[layer];
    let c = m.get(i);
    if (!c) { const e = this.echo && this.echo[layer]; c = e != null && i >= e ? { ...this.chunk(layer, e - 1), i } : this['gen_' + layer](i); m.set(i, c); }
    return c;
  }
  prune(layer, lo, hi) { const m = this.layers[layer]; if (m.size > hi - lo + 5) for (const k of m.keys()) if (k < lo - 2 || k > hi + 2) m.delete(k); }

  finish(g, i, snow) {
    const c = {
      i, base: g.back.c, wins: g.back.wins.filter((w) => !w.tv), tvs: g.back.wins.filter((w) => w.tv),
      front: g.frontPen ? g.frontPen.c : null, fwins: g.frontPen ? g.frontPen.wins : [],
      glows: g.glows, pools: g.pools, dyn: g.dyn, neons: g.neons, sounds: g.sounds, key: '',
    };
    [c.emis, c.ex] = mk(c.base.width, H); c.ex.translate(M, 0);
    if (snow) [c.snow, c.sx] = makeSnow(c.base, snow);
    return c;
  }
  // repaint lit windows only when the light level or the hour moves a notch
  // `force` (0..1 and a little over) is the epilogue: windows come on regardless, each at its own moment, the ones
  // that are normally never lit included
  light(c, L, sleep, early, force = 0) {
    const key = ((L * 24) | 0) + ':' + ((sleep * 24) | 0) + (early ? 'e' : '') + (force > 0 ? ':' + ((force * 40) | 0) : '');
    if (key === c.key) return;
    c.key = key;
    const x = c.ex;
    x.clearRect(-M, 0, c.emis.width, H);
    for (const w of c.wins) if ((L > w.th && w.late >= sleep) || (w.early && early) || (force > 0 && winTurn(w) < force)) {
      x.fillStyle = w.c; x.fillRect(w.x, w.y, w.w, w.h);
      if (w.inner) w.inner(x);
    }
  }

  layout(g, R, gx0, tables, toWorld) {
    let x = 0;
    while (x < CW) {
      const b = this.biomeAt(toWorld(gx0 + x) + R.int(-40, 40)), t = tables[b];
      let tot = 0; for (const e of t.list) tot += e[1];
      let r = R() * tot, e = t.list[0];
      for (const q of t.list) { r -= q[1]; if (r <= 0) { e = q; break; } }
      // the epilogue's city always has one billboard, about where the last windows fill
      if (g.epi && x === 0 && tables === BIOMES && b === 'city' && gx0 === (Math.floor((this.epi + 650) / CW) + 1) * CW) e = t.list.find((q) => q[0].name === 'billboard') || e;
      let w = R.int(e[2], e[3]), fn = e[0];
      if (x + w > CW) { w = CW - x; if (w < e[2]) fn = t.fill; }
      fn(g, R, x, w, this, gx0 + x);
      x += w;
    }
  }

  // ---- walking layer
  gen_play(i) {
    const gx0 = i * CW, R = rng(this.seed, i, 1), g = new G(R), s = this.seed;
    g.epi = this.epi != null && gx0 + CW > this.epi;
    this.ground(g, gx0);
    this.layout(g, R, gx0, BIOMES, (x) => x);
    // street furniture on a global grid so it lines up across chunks
    for (let k = Math.ceil(gx0 / 52); k * 52 < gx0 + CW; k++) {
      const wx = k * 52, x = wx - gx0, b = this.biomeAt(wx), B = BIOMES[b];
      const stop = this.nearStop(wx, 40);
      const n = B.lamp ? Math.max(1, Math.round(B.lampGap / 52)) : 0;
      if (n && k % n === 0 && !stop) lamp(g, R, x, B.lamp);
      else if (!stop && (b === 'city' || b === 'high' || b === 'suburb' || b === 'coast')) {
        const r = h01(s, k, 77), y = BASE + 3;
        if (r < 0.05 && b !== 'suburb') phonebox(g, R, x);
        else if (r < 0.15) { g.dyn.push({ t: 'rest', kind: 'bench', x: x + 7 }); g.r(x, y - 5, 14, 1, '#6a5440'); g.r(x, y - 9, 14, 1, '#6a5440'); g.r(x + 1, y - 9, 1, 9, '#30363c'); g.r(x + 12, y - 9, 1, 9, '#30363c'); }
        else if (r < 0.24) { g.r(x, y - 8, 5, 8, '#3e4a44'); g.r(x - 1, y - 9, 7, 2, '#2e3834'); }
        else if (r < 0.3) { g.r(x, y - 11, 5, 11, '#b03a34'); g.r(x - 1, y - 12, 7, 2, '#8a2c28'); g.r(x + 1, y - 8, 3, 1, '#281818'); }
        else if (r < 0.36) { g.r(x + 1, y - 6, 3, 6, '#c04a38'); g.r(x, y - 4, 5, 1, '#c04a38'); g.r(x + 1, y - 7, 3, 1, '#903428'); }
        else if (r > 0.94 && b !== 'suburb') { g.r(x, y - 17, 10, 17, '#c8ccd4'); g.r(x - 1, y - 18, 12, 1, '#8a8e96'); g.win(x + 1, y - 16, 8, 10, { c: '#cfe8f4', th: 0.05, late: 1, inner: (c) => { for (let q = 0; q < 3; q++) for (let k = 0; k < 4; k++) { c.fillStyle = ['#e05a4a', '#4a8ad0', '#f0c040', '#50a868', '#e88ab0'][(q * 3 + k + (wx >> 3)) % 5]; c.fillRect(x + 1 + k * 2, y - 15 + q * 3, 1, 2); } } }); g.r(x + 2, y - 4, 6, 2, '#30343a'); g.glow(x + 5, y - 10, 18, '#cfe8f4', 0.6, 0.05); g.pool(x + 5, 24, '#cfe8f4', 0.4, 0.05); }
        else if (r >= 0.66 && r < 0.74) g.dyn.push({ t: 'birds', x, y: BASE + 4 + ((r * 1000 | 0) % 5), n: 2 + ((r * 100 | 0) % 4), seed: (r * 1e6) | 0 });
        else if (r < 0.62 && !this.nearStop(wx, 110)) drawCar(g.front, x, KERB + 9, ['#5a6a8a', '#8a4a44', '#c8c8c0', '#3e4a44', '#b89a50', '#30343c', '#7a8a9a'][(r * 1000 | 0) % 7], r * 100 % 2 < 1 ? 1 : -1);
      }
    }
    // festoon lights along the promenade
    for (let wx = Math.ceil(gx0 / 8) * 8; wx < gx0 + CW; wx += 8) {
      const a = Math.floor(wx / 104) * 104;
      const ba = this.biomeAt(a), paper = ba === 'high' && h01(s, a / 104, 71) < 0.4;
      if ((ba !== 'coast' && !paper) || this.biomeAt(a + 104) !== ba || this.nearStop(a, 40) || this.nearStop(a + 104, 40)) continue;
      const f = (wx - a) / 104, y = 121 + Math.round(Math.sin(f * Math.PI) * 7);
      g.front.r(wx - gx0, y, 1, 1, '#30363c');
      if (paper) { // a string of paper lanterns across the street
        if (wx % 16 === 8) { const lc = (wx / 16) & 1 ? '#ff6a48' : '#ffe6c0'; g.front.r(wx - gx0, y + 1, 1, 1, '#2a2226'); g.front.r(wx - gx0 - 1, y + 5, 3, 1, '#2a2226'); g.win(wx - gx0 - 1, y + 2, 3, 3, { c: lc, th: 0.08, late: 1, noShine: 1, glass: lc === '#ff6a48' ? '#a04434' : '#cfc4b0' }, g.front); if (wx % 32 === 8) g.glow(wx - gx0, y + 3, 12, '#ff8a58', 0.55, 0.08); }
      } else if (wx % 16 === 0) g.win(wx - gx0, y + 1, 1, 1, { c: ['#ffd27a', '#ff9a8a', '#bfe3ff', '#d8ffb0'][(wx / 16) & 3], th: 0.1, late: 1, noShine: 1, glass: '#5a5048' }, g.front);
    }
    // suspension bridge: towers, main cables and hangers
    const dkc = '#3a424e';
    for (let c0 = -M; c0 < CW + M; c0++) {
      const wx = gx0 + c0;
      if (this.biomeAt(wx) !== 'bridge') continue;
      const cy = Math.round(cableY(wx));
      g.r(c0, cy, 1, 2, dkc);
      if (wx % 9 === 0) g.r(c0, cy + 2, 1, Math.max(0, BASE - 11 - cy - 2), '#4a5360');
      const m = ((wx % SPAN) + SPAN) % SPAN;
      if (m < 7 || m >= SPAN - 7) { const e = m < 7 ? m : m - (SPAN - 7); g.r(c0, 0, 1, BASE, e === 0 || e === 6 ? '#566070' : '#6a7484'); if ((m < 7 ? m + 7 : m - (SPAN - 7)) % 14 < 0) g.r(c0, 0, 1, 1, dkc); }
      else if (m < 16 || m >= SPAN - 16) { for (let y = 14; y < BASE - 16; y += 34) g.r(c0, y, 1, 3, '#566070'); }
    }
    for (let k = Math.ceil((gx0 - 20) / SPAN); k * SPAN < gx0 + CW + 20; k++) if (this.biomeAt(k * SPAN) === 'bridge') { const x = k * SPAN - gx0; g.dyn.push({ t: 'blink', x, y: 2, ph: k }); g.win(x - 9, BASE - 40, 2, 3, { c: '#ffd890', th: 0.1, late: 1, noShine: 1 }); g.win(x + 13, BASE - 40, 2, 3, { c: '#ffd890', th: 0.1, late: 1, noShine: 1 }); g.glow(x + 2, BASE - 38, 30, '#ffd890', 0.6); }
    // the works: tall pylons and a lot of wire
    const wc = '#343a44';
    for (let k = Math.ceil((gx0 - 40) / PYG); k * PYG < gx0 + CW + 40; k++) if (this.biomeAt(k * PYG) === 'works') { pylon(g.back, k * PYG - gx0, BASE, 172, 36, wc, PARMS); }
    for (let c0 = -M; c0 < CW + M; c0++) {
      const wx = gx0 + c0;
      PARMS.forEach(([ay, aw], j) => { for (const sd of [-1, 1]) for (const slack of [0, 1]) {
        const xx = wx - sd * (aw - slack * 4), a = Math.floor(xx / PYG) * PYG;
        if (this.biomeAt(a) !== 'works' || this.biomeAt(a + PYG) !== 'works') continue;
        const u = (xx - a) / PYG, y = Math.round(ay + 4 + (15 + j * 3 + slack * 9) * 4 * u * (1 - u));
        g.r(c0, y, 1, 1, wc);
        if (!slack && j === 1 && hash(this.seed, wx, 61) % 180 === 0) { g.r(c0, y - 2, 2, 2, '#22262c'); g.r(c0 + (wx & 1 ? 2 : -1), y - 2, 1, 1, '#22262c'); }
      } });
    }
    const c = this.finish(g, i, BASE + 1);
    // snow lying on the ground, with tyre tracks on the road
    const x = c.sx;
    for (let k = 0; k < c.base.width; k++) for (let y = BASE; y < H; y++) {
      const hv = hash(k + gx0, y, 5) & 31;
      const track = y === 168 || y === 169 || y === 175 || y === 176;
      if (hv > (track ? 21 : y > KERB ? 1 : 0)) { x.fillStyle = hv > 28 ? '#d6deee' : '#eaf0fa'; x.fillRect(k, y, 1, 1); }
    }
    return c;
  }
  ground(g, gx0) {
    const s = this.seed;
    for (let c = 0; c < CW; c += 4) {
      const gx = gx0 + c, b = this.biomeAt(gx + (h01(s, gx >> 2, 99) - 0.5) * 70);
      if (b === 'salt') {
        g.r(c, BASE, 4, H - BASE, '#b4b0b8');
        for (let k = 0; k < 4; k++) { const r = hash(s, gx + k, 23); if ((r & 7) === 0) g.r(c + k, BASE + 1 + ((r >> 4) % 31), 1 + ((r >> 9) & 3), 1, (r >> 12) & 1 ? '#c8c6cc' : '#9a98a4'); }
        g.r(c, BASE, 4, 1, '#c8c6cc');
      } else if (b === 'farm' || b === 'forest') {
        const fr = b === 'forest', grass = fr ? '#46663c' : '#5a8448';
        g.r(c, BASE, 4, H - BASE, grass);
        g.r(c, 152 + (h01(s, gx >> 3, 3) * 2 | 0), 4, 6, fr ? '#6a5840' : '#8a7452');
        if (fr) { g.r(c, 163, 4, H - 163, '#3c5836'); if (h01(s, gx >> 2, 8) > 0.3) g.r(c, 168, 4, 1, '#4a4034'); if (h01(s, gx >> 2, 9) > 0.3) g.r(c, 175, 4, 1, '#4a4034'); }
        else { g.r(c, 163, 4, H - 163, '#5c5862'); g.r(c, 162, 4, 1, h01(s, gx, 4) > 0.5 ? grass : '#6a6470'); }
        for (let k = 0; k < 4; k++) { const r = hash(s, gx + k, 21); if ((r & 7) === 0) g.r(c + k, BASE + 1 + ((r >> 4) % 3), 1, 2, sh(grass, 1.2)); if ((r & 0x700) === 0 && !fr) g.r(c + k, 164 + ((r >> 12) % 15), 1, 1, '#6a6670'); if (((r >> 16) & 15) === 0) g.r(c + k, BASE - 2, 1, 3, sh(grass, 0.85)); }
      } else {
        const pave = { city: '#8c8c94', high: '#9a9088', suburb: '#94948c', coast: '#b0a690', bridge: '#868c98', works: '#7c7c82' }[b] || '#8c8c94';
        g.r(c, BASE, 4, 12, pave); g.r(c, BASE, 4, 1, sh(pave, 0.78));
        if (gx % 12 === 0) g.r(c, BASE + 1, 1, 11, sh(pave, 0.9));
        g.r(c, KERB, 4, 1, sh(pave, 1.25)); g.r(c, KERB + 1, 4, 1, '#44444c');
        g.r(c, KERB + 2, 4, H - KERB - 2, '#4c4c58');
        if (((gx % 32) + 32) % 32 < 12) g.r(c, 172, 4, 1, '#a8a89c');
        if (b === 'works') for (let k = 0; k < 4; k++) { const r = hash(s, (gx + k) >> 3, 24); if ((r & 31) < 3) g.r(c + k, KERB + 4 + ((r >> 6) % 13), 1, 2, '#3c4050'); if ((hash(s, gx + k, 25) & 63) === 0) g.r(c + k, BASE + 2, 1, 9, '#6a6a70'); }
        if (b === 'bridge' && gx % 48 === 0) g.r(c, BASE, 1, H - BASE, '#5a606c');
        for (let k = 0; k < 4; k++) { const r = hash(s, gx + k, 22); if ((r & 15) === 0) g.r(c + k, KERB + 3 + ((r >> 4) % 16), 1, 1, '#565662'); if ((r & 0x3f00) === 0) g.r(c + k, BASE + 2 + ((r >> 16) % 9), 2, 1, sh(pave, 0.86)); }
      }
    }
  }

  // ---- middle distance
  gen_mid(i) {
    const gx0 = i * CW, R = rng(this.seed, i, 2), g = new G(R);
    const toW = (x) => x / P_MID;
    const gr = (x, w, c, y = MB) => g.r(x, y, w, 154 - y, c);
    const mwin = (x, y, o) => g.win(x, y, 2, 2, { noShine: 1, glass: '#4a5266', c: R.pick(MWIN), ...o });
    const mTower = (g, R, x, w) => {
      gr(x, w, '#5a6070');
      const bw = w - R.int(0, 4), h = R.int(38, 104), top = MB - h, body = R.pick(MIDC), p = R.range(0.14, 0.36);
      g.r(x, top, bw, h, body); g.r(x + bw - 2, top, 2, h, sh(body, 0.86));
      for (let y = top + 3; y < MB - 4; y += 4) for (let wx = x + 2; wx < x + bw - 3; wx += 4) mwin(wx, y, { p, tv: R.chance(0.03) });
      if (R.chance(0.4)) g.r(x + 3, top - 4, 6, 4, sh(body, 0.8));
      if (R.chance(0.3)) g.r(x + bw - 5, top - 8, 1, 8, '#505662');
      if (h > 84 && R.chance(0.6)) g.dyn.push({ t: 'blink', x: x + bw - 5, y: top - 9, ph: R() * 6 });
    };
    const mCrane = (g, R, x, w) => {
      mTower(g, R, x, w);
      const cx = x + (w >> 1), top = MB - 118;
      g.r(cx, top, 1, 118, '#6a6470'); g.r(cx - 14, top + 3, 44, 1, '#6a6470'); g.r(cx + 20, top + 4, 1, 12, '#6a6470');
      g.dyn.push({ t: 'blink', x: cx, y: top - 1, ph: R() * 6 });
    };
    const mHouses = (g, R, x, w) => {
      gr(x, w, '#56606a');
      for (let hx = x; hx < x + w - 10; ) {
        const hw = R.int(12, 20), h = R.int(11, 18), body = R.pick(['#9a8a84', '#a8a098', '#8c8c98', '#a09088']);
        if (R.chance(0.25)) { blob(g.back, hx + 5, MB - 9, 6, '#4a6a58'); g.r(hx + 5, MB - 4, 1, 4, '#4a4038'); hx += 11; continue; }
        g.r(hx, MB - h, hw, h, body); gable(g, hx - 1, hw + 2, MB - h, 6, R.pick(['#5a5260', '#6a5050', '#505a66']));
        mwin(hx + 3, MB - h + 3, { p: 0.6 }); if (hw > 14) mwin(hx + hw - 6, MB - h + 3, { p: 0.5 });
        mwin(hx + 3, MB - 6, { p: 0.6, tv: R.chance(0.1) });
        if (R.chance(0.3)) g.dyn.push({ t: 'smoke', x: hx + 3, y: MB - h - 7, small: 1 });
        hx += hw + R.int(0, 3);
      }
    };
    const mChurch = (g, R, x, w) => {
      mHouses(g, R, x, w);
      const cx = x + (w >> 1);
      g.r(cx - 4, MB - 40, 9, 40, '#8a8690');
      for (let k = 0; k < 16; k++) g.r(cx - 4 + (k >> 2), MB - 41 - k, 9 - (k >> 1), 1, '#5a5866');
      g.win(cx - 1, MB - 34, 3, 3, { c: '#fff0c0', th: 0.1, late: 1, noShine: 1 }); g.glow(cx, MB - 33, 9, '#fff0c0', 0.6);
    };
    const mFields = (g, R, x, w) => {
      const cols = ['#6a8a50', '#7a9450', '#8a8a4a', '#5a7a48', '#9a9058', '#6a7a44'];
      for (let y = 127; y < 154; y += 3 + ((y - 127) >> 2)) g.r(x, y, w, 154 - y, cols[(hash(this.seed, i, y, (x / 40) | 0)) % 6]);
      g.r(x, 126, w, 2, '#48664a');
      for (let k = 0; k < w / 22; k++) if (R.chance(0.5)) { const tx = x + R.int(2, w - 3), ty = R.int(125, 136); blob(g.back, tx, ty - 5, R.int(3, 5), '#48684c'); g.r(tx, ty - 1, 1, 3, '#4a4038'); }
      if (R.chance(0.5)) for (let k = 0; k < w; k++) g.r(x + k, 133 + ((k / 9) | 0) % 2, 1, 1, '#4a6648');
    };
    const turbine = (cx, base, h, r) => {
      for (let k = 0; k < h; k++) g.r(cx - (k > h * 0.6 ? 1 : 0), base - h + k, k > h * 0.6 ? 3 : 2, 1, k % 9 === 8 ? '#b8bcc6' : '#d0d4dc');
      g.r(cx - 1, base - h - 1, 4, 2, '#c0c4cc'); g.dyn.push({ t: 'turbine', x: cx + 1, y: base - h, r, ph: R() * 6 }); g.dyn.push({ t: 'blink', x: cx + 1, y: base - h - 2, ph: R() * 6 });
    };
    const mTurbines = (g, R, x, w) => { mFields(g, R, x, w); for (let cx = x + R.int(8, 20); cx < x + w - 8; cx += R.int(34, 54)) turbine(cx, R.int(128, 136), R.int(44, 64), R.int(15, 21)); };
    const mWindmill = (g, R, x, w) => {
      mFields(g, R, x, w);
      const cx = x + (w >> 1), by = 132, body = '#d0c8b8';
      for (let k = 0; k < 26; k++) { const hw = 3 + ((k * 4) / 26 | 0); g.r(cx - hw, by - 26 + k, hw * 2 + 1, 1, body); g.r(cx + hw - 1, by - 26 + k, 2, 1, sh(body, 0.8)); }
      for (let k = 0; k < 4; k++) g.r(cx - 3 + k, by - 30 + k, 7 - k * 2 + (k ? 2 : 0), 1, '#5a4a52'); g.r(cx - 4, by - 27, 9, 1, '#5a4a52');
      g.r(cx - 1, by - 6, 3, 6, '#5a4636'); mwin(cx - 1, by - 16, { c: '#ffd27a', th: 0.06, late: 0.8 }); g.glow(cx, by - 15, 10, '#ffd27a', 0.7, 0.06);
      g.dyn.push({ t: 'sails', x: cx, y: by - 27, r: 17, ph: R() * 6 });
    };
    const mFarmhouse = (g, R, x, w) => { // the far-off lit windows
      mFields(g, R, x, w);
      const hx = x + R.int(6, Math.max(6, w - 34)), y = R.int(127, 131), body = R.pick(['#c8c0b4', '#b8b0a8', '#d0c4b0']);
      blob(g.back, hx - 4, y - 8, 6, '#3e5e48'); blob(g.back, hx + 28, y - 6, 5, '#48684c');
      g.r(hx, y - 11, 20, 11, body); gable(g, hx - 1, 22, y - 11, 6, '#5a4a52');
      g.r(hx + 3, y - 20, 2, 5, '#8a8078'); g.dyn.push({ t: 'smoke', x: hx + 4, y: y - 21, small: 1 });
      mwin(hx + 3, y - 8, { c: '#ffd27a', th: 0.04, late: 0.75 + R() * 0.25 }); mwin(hx + 9, y - 8, { c: '#ffc45e', th: 0.06, late: 0.4 + R() * 0.6 }); mwin(hx + 15, y - 8, { p: 0.5 });
      mwin(hx + 4, y - 4, { c: '#ffe2a6', th: 0.05, late: 0.6 + R() * 0.4 });
      g.glow(hx + 7, y - 6, 16, '#ffd27a', 0.9, 0.05);
      g.r(hx + 22, y - 8, 12, 8, '#7a4a40'); gable(g, hx + 21, 14, y - 8, 4, '#4a4a50');
      if (R.chance(0.5)) { g.r(hx - 12, y - 16, 5, 16, '#a0a4a8'); g.r(hx - 12, y - 18, 5, 2, '#8a8e94'); }
    };
    const mPines = (g, R, x, w) => {
      gr(x, w, '#2e4a40', 132);
      for (let k = 0; k < w / 7; k++) pine(g.back, R, x + k * 7 + R.int(-2, 2), 136 - R.int(0, 8), R.int(22, 44), R.pick(['#3a5a50', '#44645a', '#3e5e56']));
      for (let k = 0; k < w / 8; k++) pine(g.back, R, x + k * 8 + R.int(-2, 2), MB + R.int(0, 3), R.int(24, 46), R.pick(['#2c4a42', '#31524a']));
    };
    const sea = (x, w) => {
      g.r(x, 120, w, 34, '#3e6088'); g.r(x, 120, w, 1, '#6a8cb0');
      for (let k = 0; k < w * 1.2; k++) g.r(x + R.int(0, w - 3), R.int(122, 147), R.int(2, 5), 1, R.chance(0.5) ? '#4a6c94' : '#36567c');
      g.dyn.push({ t: 'sea', x, w, mirror: 0.34 });
      if (w > 40 && R.chance(0.16)) turbine(x + R.int(8, w - 8), 124, R.int(30, 40), R.int(11, 14));
    };
    const mSea = (g, R, x, w) => {
      sea(x, w);
      if (R.chance(0.45)) { const bx = x + R.int(4, Math.max(5, w - 16)), by = R.int(124, 136); g.r(bx, by, 11, 2, '#3a3440'); g.r(bx + 2, by - 3, 5, 3, '#c8c0b8'); g.r(bx + 5, by - 9, 1, 6, '#3a3440'); g.win(bx + 3, by - 2, 2, 1, { c: '#ffd27a', th: 0.08, late: 1, noShine: 1 }); g.win(bx + 5, by - 10, 1, 1, { c: '#fff0d0', th: 0.08, late: 1, noShine: 1 }); g.glow(bx + 5, by - 6, 9, '#ffe0a0', 0.6); g.dyn.push({ t: 'bob', x: bx, y: by }); }
    };
    const mLight = (g, R, x, w) => {
      sea(x, w);
      const cx = x + (w >> 1);
      for (let k = 0; k < 10; k++) g.r(cx - 18 + k, 132 - k, 36 - k * 3 + R.int(0, 3), 1, k % 2 ? '#5a5a66' : '#646470');
      g.r(cx - 18, 132, 40, 22, '#565662');
      for (let k = 0; k < 34; k++) g.r(cx - 3 + (k > 20 ? 1 : 0), 122 - k, 7 - (k > 20 ? 2 : 0), 1, ((k / 7) | 0) % 2 ? '#c8504a' : '#e8e4dc');
      g.r(cx - 3, 86, 7, 1, '#3a3a44'); g.r(cx - 1, 80, 3, 2, '#3a3a44');
      g.win(cx - 2, 82, 5, 4, { c: '#fff4c0', th: 0.05, late: 1, noShine: 1 });
      g.glow(cx, 84, 20, '#fff0b0', 1, 0.05); g.dyn.push({ t: 'beam', x: cx, y: 84, ph: R() * 6 });
      g.r(cx + 8, 116, 9, 6, '#d8d0c4'); gable(g, cx + 7, 11, 116, 3, '#6a4a48'); mwin(cx + 11, 118, { c: '#ffd27a', th: 0.08, late: 0.9 });
    };
    const mPier = (g, R, x, w) => {
      sea(x, w);
      g.r(x, 131, w, 2, '#5a4a44');
      for (let k = 2; k < w; k += 8) g.r(x + k, 133, 1, 12, '#4a3c3a');
      for (let k = 5; k < w; k += 14) { g.r(x + k, 124, 1, 7, '#3a3a44'); g.win(x + k, 123, 1, 1, { c: '#ffd890', th: 0.08, late: 1, noShine: 1 }); g.glow(x + k, 124, 7, '#ffd890', 0.55); }
      if (w > 50) { const px = x + (w >> 1) - 12; g.r(px + 12, 103, 1, 8, '#4a5058'); g.dyn.push({ t: 'flag', x: px + 12, y: 103, c: '#c84a40', ph: R() * 9, small: 1 }); g.r(px, 117, 24, 14, '#d8d0c0'); gable(g, px - 1, 26, 117, 6, '#4a6a8a'); for (let k = 0; k < 4; k++) mwin(px + 3 + k * 5, 122, { c: '#ffc878', th: 0.06, late: 0.9 }); g.glow(px + 12, 124, 18, '#ffc878', 0.7); }
    };
    const mWater = (g, R, x, w) => {
      g.r(x, 119, w, 35, '#3a5878'); g.r(x, 119, w, 1, '#587898');
      for (let k = 0; k < w * 0.6; k++) g.r(x + R.int(0, w - 4), R.int(122, 150), R.int(2, 6), 1, R.chance(0.5) ? '#446688' : '#32506e');
      g.dyn.push({ t: 'sea', x, w, mirror: 0.62 });
      if (R.chance(0.25)) { const bx = x + R.int(4, Math.max(5, w - 16)), by = R.int(126, 140); g.r(bx, by, 13, 2, '#3a3440'); g.r(bx + 3, by - 3, 6, 3, '#b8b0a8'); g.win(bx + 4, by - 2, 2, 1, { c: '#ffd27a', th: 0.08, late: 1, noShine: 1 }); g.glow(bx + 5, by - 3, 9, '#ffe0a0', 0.6); }
      if (R.chance(0.2)) { const bx = x + R.int(2, w - 3), by = R.int(124, 134); g.r(bx, by - 3, 1, 4, '#3a3440'); g.dyn.push({ t: 'blink', x: bx, y: by - 4, ph: R() * 6 }); }
    };
    const mFlat = (g, R, x, w) => {
      g.r(x, 146, w, 8, '#b4b0b8');
      if (R.chance(0.1)) turbine(x + (w >> 1), 146, R.int(34, 50), R.int(12, 17));
      if (R.chance(0.08)) { const cx = x + R.int(4, Math.max(5, w - 16)); g.r(cx, 140, 12, 6, '#c8c4c0'); g.r(cx + 1, 139, 10, 1, '#a8a4a0'); g.win(cx + 2, 142, 3, 2, { c: '#ffd27a', th: 0.05, late: 0.9, noShine: 1 }); g.glow(cx + 3, 143, 10, '#ffd27a', 0.8, 0.05); }
    };
    const igr = (x, w) => g.r(x, MB - 2, w, 16, '#4c505a');
    const mChimney = (g, R, x, w) => {
      igr(x, w);
      const n = R.int(1, 3);
      for (let q = 0; q < n; q++) {
        const cx = x + ((q + 0.5) * w) / n + R.int(-3, 3), h = R.int(66, 112), top = MB - h, body = R.pick(['#8a8690', '#948c8c', '#7e8490']);
        for (let y = MB; y > top; y--) { const hw = 2 + ((y - top) / 34 | 0); g.r(cx - hw, y, hw * 2 + 1, 1, y - top < 14 && ((y - top) / 4 | 0) % 2 === 0 ? '#a85848' : body); g.r(cx + hw, y, 1, 1, sh(body, 0.75)); }
        g.dyn.push({ t: 'blink', x: Math.round(cx), y: top - 1, ph: R() * 6 }); g.dyn.push({ t: 'smoke', x: Math.round(cx), y: top - 2, big: 1 });
        g.dyn.push({ t: 'blink', x: Math.round(cx) + 3, y: top + (h >> 1), ph: R() * 6 });
      }
      g.r(x + 2, MB - 12, w - 4, 12, '#606672'); for (let k = 4; k < w - 6; k += 5) mwin(x + k, MB - 9, { p: 0.4, c: '#e8d090' });
    };
    const mCooling = (g, R, x, w) => {
      igr(x, w);
      const cx = x + (w >> 1), h = R.int(52, 70), top = MB - h, body = '#8c9098';
      for (let y = 0; y < h; y++) { const t = y / h, hw = Math.round((w / 2 - 5) * (0.62 + 0.38 * (2 * (t - 0.3)) ** 2 / 1.96 + (t > 0.3 ? 0.1 * (t - 0.3) : 0))); g.r(cx - hw, top + y, hw * 2, 1, body); g.r(cx - hw, top + y, Math.max(1, hw >> 2), 1, sh(body, 1.12)); g.r(cx + hw - Math.max(2, hw >> 1), top + y, Math.max(2, hw >> 1), 1, sh(body, 0.82)); }
      g.r(cx - (w >> 2), top, w >> 1, 1, sh(body, 0.6));
      for (let k = -1; k < 2; k++) g.dyn.push({ t: 'smoke', x: cx + k * 5, y: top - 1, big: 1 });
      g.dyn.push({ t: 'blink', x: cx - (w >> 2), y: top - 1, ph: R() * 6 });
    };
    const mRefinery = (g, R, x, w) => {
      igr(x, w);
      for (let cx = x + 3; cx < x + w - 6; cx += R.int(7, 13)) {
        const h = R.int(22, 62), cw = R.int(3, 6), body = R.pick(['#9aa0a8', '#888e98', '#a8a49c']);
        g.r(cx, MB - h, cw, h, body); g.r(cx + cw - 1, MB - h, 1, h, sh(body, 0.75)); g.r(cx, MB - h - 1, cw, 1, sh(body, 0.6));
        for (let y = MB - h + 3; y < MB - 2; y += R.int(5, 9)) { g.r(cx - 1, y, cw + 2, 1, '#565c66'); if (R.chance(0.6)) g.win(cx + cw, y - 1, 1, 1, { c: R.chance(0.8) ? '#ffe8b0' : '#b8dcff', th: 0.08, late: 1, noShine: 1, glass: '#565c66' }); }
        if (R.chance(0.5)) line(g.back, cx + cw, MB - h + 4, cx + cw + R.int(4, 9), MB - R.int(4, 20), '#565c66');
      }
      for (let y = MB - 8; y > MB - 20; y -= 5) g.r(x, y, w, 1, '#6a707a');
      if (R.chance(0.45)) { const fx2 = x + R.int(6, w - 6), top = MB - R.int(70, 96); g.r(fx2, top, 1, MB - top, '#565c66'); line(g.back, fx2, top + 20, fx2 - 5, MB, '#565c66'); line(g.back, fx2, top + 20, fx2 + 5, MB, '#565c66'); g.dyn.push({ t: 'fire', x: fx2 + 1, y: top }); g.glow(fx2, top - 3, 26, '#ff9a40', 1, 0.02); }
    };
    const mShed = (g, R, x, w) => {
      igr(x, w);
      const h = R.int(16, 26), body = R.pick(['#787e88', '#84807c', '#6c7682']);
      g.r(x + 1, MB - h, w - 2, h, body);
      for (let k = 0; k + 12 <= w - 2; k += 12) { for (let q = 0; q < 6; q++) g.r(x + 1 + k + q * 2, MB - h - 6 + q, 12 - q * 2, 1, sh(body, 0.8)); g.win(x + 2 + k, MB - h - 5, 1, 5, { c: '#e8e0b0', p: 0.6, late: 0.8, noShine: 1, glass: '#505864' }); }
      for (let k = 3; k < w - 5; k += 6) mwin(x + k, MB - h + 5, { p: 0.35, c: '#e8d8a0' });
    };
    const T = {
      bridge: { list: [[mWater, 1, 60, 120]], fill: mWater },
      salt: { list: [[mFlat, 1, 60, 120]], fill: mFlat },
      works: { list: [[mChimney, 3, 30, 56], [mCooling, 1.8, 44, 60], [mRefinery, 3, 44, 90], [mShed, 2.4, 40, 80]], fill: mShed },
      city: { list: [[mTower, 8, 20, 38], [mCrane, 0.5, 24, 34]], fill: mTower },
      high: { list: [[mHouses, 5, 40, 80], [mTower, 2.5, 20, 34], [mChurch, 0.7, 40, 60]], fill: mHouses },
      suburb: { list: [[mHouses, 7, 40, 90], [mChurch, 0.6, 40, 60], [mTower, 0.8, 20, 30]], fill: mHouses },
      farm: { list: [[mFields, 6, 50, 120], [mFarmhouse, 2.2, 60, 100], [mHouses, 0.4, 40, 60], [mTurbines, 1.3, 70, 130], [mWindmill, 0.6, 50, 80]], fill: mFields },
      forest: { list: [[mPines, 9, 40, 100], [mFarmhouse, 0.5, 60, 90]], fill: mPines },
      coast: { list: [[mSea, 7, 50, 110], [mLight, 1.1, 60, 80], [mPier, 1.4, 60, 110]], fill: mSea },
    };
    this.layout(g, R, gx0, T, toW);
    // pylons marching across the countryside
    for (let k = Math.ceil(gx0 / 130); k * 130 < gx0 + CW + 130; k++) {
      const px = k * 130, b0 = this.biomeAt(toW(px)), b1 = this.biomeAt(toW(px - 130));
      const rural = (b) => b === 'farm' || b === 'suburb';
      if (!rural(b0) || !rural(b1)) continue;
      const x = px - gx0, c = '#566070';
      g.r(x, 104, 1, 30, c); g.r(x - 5, 107, 11, 1, c); g.r(x - 3, 112, 7, 1, c); g.r(x - 2, 126, 5, 1, c); g.r(x - 1, 118, 3, 1, c);
      for (let d = 0; d < 130; d++) { const f = d / 130, sag = Math.round(Math.sin(f * Math.PI) * 7); g.r(x - 130 + d - 5, 107 + sag, 1, 1, c); g.r(x - 130 + d + 5, 107 + sag, 1, 1, c); }
    }
    // big pylons striding through the works, strung with many wires
    const PG = 150, pa = [[MB - 92, 9], [MB - 80, 12], [MB - 68, 10]], pc = '#4a5060';
    for (let k = Math.ceil((gx0 - 20) / PG); k * PG < gx0 + CW + 20; k++) if (this.biomeAt(toW(k * PG)) === 'works') pylon(g.back, k * PG - gx0, MB, 98, 20, pc, pa);
    for (let c0 = -M; c0 < CW + M; c0++) pa.forEach(([ay, aw], j) => { for (const sd of [-1, 1]) {
      const xx = gx0 + c0 - sd * aw, a = Math.floor(xx / PG) * PG;
      if (this.biomeAt(toW(a)) !== 'works' || this.biomeAt(toW(a + PG)) !== 'works') return;
      const u = (xx - a) / PG; g.r(c0, Math.round(ay + 4 + (7 + j * 2) * 4 * u * (1 - u)), 1, 1, pc);
    } });
    return this.finish(g, i, 150);
  }

  // ---- horizon silhouettes: continuous functions of x, so chunks are only a cache
  gen_far(i) {
    const gx0 = i * CW, s = this.seed, R = rng(s, i, 3), g = new G(R);
    for (let c = -M; c < CW + M; c++) {
      const X = gx0 + c, v = this.fval(X / P_FAR);
      const urban = (1 - smooth(0.48, 0.7, v)) * smooth(0.05, 0.2, v), rural = smooth(0.5, 0.72, v), mount = smooth(0.8, 0.96, v);
      const hill = 133 - (noise1(X / 70, s + 1) * 22 + noise1(X / 23, s + 2) * 6) * (0.3 + 0.7 * rural) - mount * (noise1(X / 38, s + 3) * 42 + noise1(X / 9, s + 4) * 5);
      const cell = Math.floor(X / 7), wide = h01(s, cell >> 1, 5) < 0.45, id = wide ? (cell >> 1) * 2 + 99991 : cell;
      const bh = h01(s, id, 11), cl = noise1(X / 110, s + 5);
      const tall = bh < 0.18 ? 0 : urban * (12 + cl * cl * 78 * bh + bh * 12);
      const sp = this.spw(X / P_FAR);
      let hill2 = hill, tall2 = tall;
      if (sp.type === 'salt') { hill2 = hill + (139 - noise1(X / 60, s + 6) * 12 - noise1(X / 14, s + 7) * 2 - hill) * sp.w; tall2 = tall * (1 - sp.w); }
      else if (sp.type === 'bridge') { hill2 = hill + (136 - noise1(X / 50, s + 6) * 4 - hill) * sp.w; tall2 = tall * (1 - 0.6 * sp.w); }
      else if (sp.type === 'works') { const cm = ((X % 7) + 7) % 7, ch = h01(s, cell, 13); const ind = ch < 0.1 ? (cm > 1 && cm < 4 ? 42 + h01(s, cell, 14) * 44 : 10) : ch < 0.16 ? 30 + (cm === 0 || cm === 6 ? -4 : 0) : 8 + h01(s, cell >> 1, 15) * 14; tall2 = tall + (ind - tall) * sp.w; }
      const top = 137 - tall2;
      const y = Math.round(Math.min(hill2, top));
      if (hill2 < top) { g.r(c, y, 1, 152 - y, sp.type === 'salt' ? '#667080' : v > 0.8 ? '#586a72' : '#5e6e74'); if (mount > 0.4 && hill2 < 100) g.r(c, y, 1, Math.min(4, (100 - hill) / 3), '#aab4c4'); }
      else {
        g.r(c, y, 1, 152 - y, bh > 0.6 ? '#646c84' : '#6c7490');
        if (c >= 0 && c < CW) for (let wy = y + 2; wy < 134; wy += 3) if (h01(s, X, wy) < 0.2 && X % 2 === 0) g.win(c, wy, 1, 1, { p: 0.55, noShine: 1, glass: '#586078', c: h01(s, X, wy, 1) < 0.8 ? '#d8a860' : '#a0b8d8' });
        if (sp.type === 'works' && tall2 > 40 && ((X % 7) + 7) % 7 === 2 && c >= 0 && c < CW) g.dyn.push({ t: 'blink', x: c, y: y - 1, ph: bh * 20 });
        if (tall > 62 && X % 7 === 3 && c >= 0 && c < CW && h01(s, id, 12) < 0.4) g.dyn.push({ t: 'blink', x: c, y: y - 1, ph: bh * 20 });
      }
    }
    return this.finish(g, i, 0);
  }

  // ---- foreground silhouettes passing close to the camera
  gen_fg(i) {
    const gx0 = i * CW, s = this.seed, R = rng(s, i, 4), g = new G(R), toW = (x) => x / P_FG;
    const b = this.biomeAt(toW(gx0 + 128));
    const dk = '#3a4048';
    if (b === 'farm' || b === 'forest' || b === 'suburb' || b === 'coast') {
      for (let c = 0; c < CW; c++) if (this.biomeAt(toW(gx0 + c)) !== 'salt') { const n = noise1((gx0 + c) / 9, s + 31) * noise1((gx0 + c) / 47, s + 32); const hh = Math.round(n * (b === 'suburb' ? 7 : 12)); if (hh > 1) g.r(c, H - hh, 1, hh, (c + hh) % 3 ? '#34503a' : '#3e5c40'); }
      if (b === 'coast' || b === 'farm') for (let k = 0; k < 5; k++) { const x = R.int(0, CW), hh = R.int(8, 16); g.r(x, H - hh, 1, hh, '#4a5a3a'); g.r(x - 1, H - hh - 3, 2, 4, '#5a4a34'); }
    }
    if (b === 'forest') {
      for (let k = 0; k < 2; k++) if (R.chance(0.7)) { const x = R.int(10, CW - 30), w = R.int(9, 15); g.r(x, 0, w, H, '#3a3028'); g.r(x + w - 3, 0, 3, H, '#2e2620'); for (let y = 6; y < H; y += R.int(7, 13)) g.r(x + R.int(1, w - 4), y, 2, 3, '#2e2620'); for (let q = 0; q < 5; q++) blob(g.back, x + R.int(-18, w + 18), R.int(-4, 10), R.int(8, 13), q % 2 ? '#2e4a3c' : '#284236'); }
    } else if (b === 'farm' && R.chance(0.5)) {
      const x = R.int(10, CW - 20); g.r(x, H - 22, 3, 22, '#4a3c30'); g.r(x - 30, H - 17, 64, 2, '#4a3c30'); g.r(x - 30, H - 10, 64, 2, '#4a3c30');
    } else if (b === 'works') {
      const W6 = [[170, 2, 14, 0], [230, 6, 22, 40], [290, 9, 30, 90], [200, 15, 18, 130], [260, 22, 27, 20], [340, 1, 42, 200], [210, 30, 16, 70]];
      for (let c = -M; c < CW + M; c++) for (const [sp, y0, sag, ph] of W6) { const u = ((((gx0 + c + ph) % sp) + sp) % sp) / sp; g.r(c, Math.round(y0 + sag * 4 * u * (1 - u)), 1, 1, dk); }
      if (R.chance(0.55)) { const x = R.int(30, CW - 30); g.r(x, 0, 5, H, '#30343a'); g.r(x - 22, 12, 49, 3, '#30343a'); g.r(x - 16, 30, 37, 2, '#30343a'); for (const ix of [-21, -11, 13, 23]) g.r(x + ix, 8, 2, 4, '#30343a'); g.r(x + 6, 44, 8, 13, '#30343a'); line(g.back, x - 18, 30, x, 46, '#30343a'); }
    } else if (b === 'city' || b === 'high') {
      // overhead cables sagging between unseen poles
      for (let c = -M; c < CW + M; c++) { const X = gx0 + c, f = (((X % 190) + 190) % 190) / 190; g.r(c, 4 + Math.round(Math.sin(f * Math.PI) * 9), 1, 1, dk); if (b === 'city') g.r(c, 1 + Math.round(Math.sin(f * Math.PI) * 5), 1, 1, dk); }
    }
    return this.finish(g, i, 0);
  }
}
