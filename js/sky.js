// Sky: dithered gradient, stars and Milky Way, sun and moon, shaded cumulus, small wonders.
import { H, css, mix, mk, starLevel } from './palette.js';
import { rng, clamp, smooth } from './rng.js';

const SKYH = 152;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// A cloud is a pile of puffs painted back to front; each pixel stores a shade 1..4.
function makeCloud(R, w, h, sun) {
  const lv = new Uint8Array(w * h), puffs = [];
  const env = (u) => Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.7;
  // a continuous base: overlapping puffs along the bottom, thinner toward the ends
  for (let x = 0; x < w; ) {
    const u = x / w, r = Math.max(3, h * (0.14 + 0.24 * env(u)) * R.range(0.85, 1.15));
    puffs.push({ x: Math.min(w - r, Math.max(r, x + r * 0.5)), y: h - r * 0.45, r });
    x += r * 0.85;
  }
  // billows heaped on top, mostly toward the middle
  const n = Math.max(3, (w / 9) | 0);
  for (let i = 0; i < n; i++) {
    const u = 0.14 + 0.72 * ((i + R()) / n), e = env(u);
    const r = Math.max(3, h * (0.17 + 0.25 * e * R.range(0.55, 1)));
    const lift = e * Math.max(0, h - 2 * r - 1) * R.range(0.25, 1);
    puffs.push({ x: Math.min(w - r, Math.max(r, u * w)), y: h - r * 0.7 - lift, r });
  }
  puffs.sort((a, b) => a.y - b.y);
  for (const p of puffs) for (let y = Math.max(0, (p.y - p.r) | 0); y < Math.min(h, p.y + p.r + 1); y++) for (let x = Math.max(0, (p.x - p.r) | 0); x < Math.min(w, p.x + p.r + 1); x++) {
    const dx = (x - p.x) / p.r, dy = (y - p.y) / p.r;
    if (dx * dx + dy * dy > 1) continue;
    const l = -dy * 0.8 + sun * dx * 0.45 + ((x + y) & 1 ? 0.02 : -0.02);
    lv[y * w + x] = l > 0.5 ? 4 : l > 0.08 ? 3 : l > -0.42 ? 2 : 1;
  }
  // soft shadowed underside; only the big banks get a dark base line
  for (let x = 0; x < w; x++) { const b = (h - 1) * w + x; if (lv[b]) lv[b] = h > 34 ? 1 : 2; if (lv[b - w] > 2) lv[b - w] = 2; if (h > 34 && lv[b - 2 * w] > 3) lv[b - 2 * w] = 3; }
  const [c, cx] = mk(w, h);
  return { lv, w, h, c, cx, img: cx.createImageData(w, h) };
}

// A streak of high cloud at sunset: dusky on top, hot pink through the middle, gold along its underside.
function makeStreak(R, w, h) {
  const [c, cx] = mk(w, h + 2), ph = R() * 9;
  for (let x = 0; x < w; x++) {
    const u = x / (w - 1), e = Math.sin(Math.PI * u) ** 0.6, n = 0.6 + 0.4 * Math.sin(x * 0.21 + ph) * Math.sin(x * 0.057 + ph * 2);
    const th = Math.round(h * e * n); if (th < 1) continue;
    const top = Math.round((h - th) * 0.5 + Math.sin(x * 0.09 + ph) * 0.8);
    for (let k = 0; k < th; k++) {
      const v = k / Math.max(1, th - 1);
      cx.fillStyle = th > 2 && k === 0 ? '#8a5088' : v > 0.7 ? ((x + k) & 1 && v < 0.95 ? '#ff9a6a' : '#ffcc7c') : (x + k) & 3 ? '#ee6a80' : '#d8587c';
      cx.fillRect(x, top + k + 1, 1, 1);
    }
  }
  return { c, w, h: h + 2 };
}

export class Sky {
  constructor(seed) {
    this.seed = seed; this.key = ''; this.ckey = ''; this.W = 0;
    const R = rng(seed, 900);
    this.stars = Array.from({ length: 170 }, () => ({ x: R() * 640, y: R() * R() * 130, b: R(), p: R() * 9 }));
    // the Milky Way: a soft diagonal river of faint stars
    this.milky = Array.from({ length: 520 }, () => { const u = R(), g = (R() + R() + R() - 1.5) * 0.9; return { x: u * 640, y: 8 + u * 78 + g * 22, b: (1 - Math.min(1, Math.abs(g) * 1.3)) * R() }; });
    const sun = R.chance(0.5) ? 1 : -1;
    this.clouds = [];
    for (let i = 0; i < 5; i++) { const w = R.int(110, 210), h = R.int(44, 84); this.clouds.push({ ...makeCloud(R, w, h, sun), x: i * 210 + R() * 120, y: 140 - h + R.int(-4, 8), s: 0.5, k: i, big: 1 }); }
    for (let i = 0; i < 7; i++) { const w = R.int(44, 96), h = R.int(15, 28); this.clouds.push({ ...makeCloud(R, w, h, sun), x: i * 150 + R() * 100, y: R.int(12, 84), s: R.range(0.8, 1.5), k: i, big: 0 }); }
    // long thin clouds that only show when the sun is low and lights them from underneath
    this.streaks = Array.from({ length: 7 }, (_, i) => ({ ...makeStreak(R, R.int(80, 180), R.int(4, 8)), x: i * 95 + R() * 70, y: R.int(54, 122) }));
    this.shoot = null; this.nextShoot = 6 + R() * 20;
    this.plane = null; this.nextPlane = 20 + R() * 40;
    this.birds = null; this.nextBirds = 10 + R() * 30;
    this.phase = R.range(0.25, 0.85);
    this.lanterns = []; this.nextLanterns = 25 + R() * 40;
  }
  resize(W) { this.W = W; [this.c, this.x] = mk(W, SKYH); this.img = this.x.createImageData(W, SKYH); this.key = ''; }
  paint(cols) {
    const { W, img } = this, d = img.data, LV = 30;
    // when the horizon is warm (sunrise, sunset) the last of the sky above it burns gold
    const warm = clamp((cols.hor[0] - cols.hor[2] - 60) / 90), low = mix(cols.hor, [255, 222, 132], warm * 0.75);
    for (let y = 0; y < SKYH; y++) for (let x = 0; x < W; x++) {
      let f = Math.min(1, y / 128);
      f = Math.floor(f * LV + BAYER[(x & 3) + (y & 3) * 4] / 16) / LV;
      const c = f < 0.5 ? mix(cols.top, cols.mid, f / 0.5) : f < 0.84 ? mix(cols.mid, cols.hor, (f - 0.5) / 0.34) : mix(cols.hor, low, (f - 0.84) / 0.16);
      const i = (y * W + x) * 4;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    }
    this.x.putImageData(img, 0, 0);
  }
  tint(cl) {
    for (const c of this.clouds) {
      const d = c.img.data, lv = c.lv;
      for (let i = 0; i < lv.length; i++) { const l = lv[i]; if (l) { const k = cl[l - 1]; d[i * 4] = k[0]; d[i * 4 + 1] = k[1]; d[i * 4 + 2] = k[2]; d[i * 4 + 3] = 255; } }
      c.cx.putImageData(c.img, 0, 0);
    }
  }
  update(dt, st) {
    const night = starLevel(st.t) > 0.8, clear = st.wx.cloud < 0.4;
    for (const c of this.clouds) c.x += dt * (1.2 + st.wx.wind * 2.5) * c.s;
    if (this.shoot) { this.shoot.a += dt; if (this.shoot.a > 0.8) this.shoot = null; }
    else if (night && clear && (this.nextShoot -= dt * (0.5 + (st.dark || 0))) < 0) { this.shoot = { x: Math.random() * this.W, y: 8 + Math.random() * 50, a: 0, d: Math.random() < 0.5 ? 1 : -1 }; this.nextShoot = 25 + Math.random() * 60; }
    // sky lanterns released from somewhere beyond the rooftops
    for (const l of this.lanterns) { l.y -= l.v * dt; l.x += (st.wx.wind * 3 + Math.sin(l.p + l.y * 0.05) * 1.5) * dt; }
    this.lanterns = this.lanterns.filter((l) => l.y > -6);
    const fest = st.biome === 'coast' || st.biome === 'bridge' || st.biome === 'high';
    if (night && clear && fest && !st.empty && (this.nextLanterns -= dt) < 0) { this.nextLanterns = 120 + Math.random() * 160; const cx = this.W * (0.2 + Math.random() * 0.6), n = 7 + ((Math.random() * 7) | 0); for (let i = 0; i < n; i++) this.lanterns.push({ x: cx + (Math.random() - 0.5) * 70, y: 138 + Math.random() * 40, v: 2.6 + Math.random() * 2.2, p: Math.random() * 6 }); }
    if (this.plane) { this.plane.x += this.plane.v * dt; if (this.plane.x < -20 || this.plane.x > this.W + 20) this.plane = null; }
    else if (starLevel(st.t) > 0.3 && (this.nextPlane -= dt) < 0) { const d = Math.random() < 0.5 ? 1 : -1; this.plane = { x: d > 0 ? -10 : this.W + 10, y: 10 + Math.random() * 50, v: d * (7 + Math.random() * 5) }; this.nextPlane = 50 + Math.random() * 90; }
    if (this.birds) { this.birds.x += this.birds.v * dt; if (this.birds.x < -60 || this.birds.x > this.W + 60) this.birds = null; }
    else if (!night && !st.empty && st.time > 60 && st.wx.rain < 0.3 && (this.nextBirds -= dt * (1 - (st.thin || 0))) < 0) { const d = Math.random() < 0.5 ? 1 : -1; this.birds = { x: d > 0 ? -40 : this.W + 40, y: 20 + Math.random() * 50, v: d * (16 + Math.random() * 8), n: 3 + (Math.random() * 5 | 0) }; this.nextBirds = 30 + Math.random() * 60; }
  }
  draw(ctx, st, fx) {
    const { W } = this, cols = st.cols, t = st.t, time = st.time, dark = st.dark ?? 0.5;
    const key = cols.top.concat(cols.mid, cols.hor).map((v) => v >> 1).join();
    if (key !== this.key) { this.key = key; this.paint(cols); }
    const ckey = cols.cl.flat().map((v) => v >> 1).join();
    if (ckey !== this.ckey) { this.ckey = ckey; this.tint(cols.cl); }
    ctx.drawImage(this.c, 0, 0);
    const veil = clamp(1 - st.wx.cloud * 0.95 - st.wx.fog * 0.6);
    // stars: the brightest come out at dusk, the rest need real dark
    const sl = starLevel(t) * veil, early = (t < 0.5 ? 1 - smooth(0.22, 0.26, t) : smooth(0.7, 0.76, t)) * veil, lp = 0.45 + 0.55 * dark;
    if (early > 0.02) {
      const mw = sl * Math.max(0, dark - 0.35) * 1.5;
      if (mw > 0.05) {
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 6; k++) { const x = (((k * 110 + 40 - st.camX * 0.01) % 640) + 640) % 640, u = (k * 110 + 40) / 640; if (x < W + 60) { ctx.globalAlpha = mw * 0.5; ctx.drawImage(fx.sprite('#8090c8'), x - 70, 8 + u * 78 - 34, 140, 68); } }
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
        for (const s of this.milky) { const x = ((s.x - st.camX * 0.01) % 640 + 640) % 640; if (x >= W || s.y > 128) continue; ctx.fillStyle = `rgba(214,222,255,${mw * (0.2 + s.b * 0.7)})`; ctx.fillRect(x | 0, s.y | 0, 1, 1); }
      }
      for (const s of this.stars) {
        const x = ((s.x - st.camX * 0.01) % 640 + 640) % 640;
        if (x >= W) continue;
        const lvl = s.b > 0.9 ? early : sl * lp;
        if (lvl < 0.02) continue;
        const tw = 0.55 + 0.45 * Math.sin(time * (0.6 + s.b * 2) + s.p);
        const a = lvl * tw * (0.35 + s.b * 0.65) * (1 - s.y / 180);
        ctx.fillStyle = s.b > 0.93 ? `rgba(255,232,200,${a})` : s.b < 0.1 ? `rgba(190,214,255,${a})` : `rgba(240,244,255,${a})`;
        ctx.fillRect(x | 0, s.y | 0, 1, 1);
        if (s.b > 0.95) { ctx.fillStyle = `rgba(250,244,230,${a * 0.6})`; ctx.fillRect((x | 0) - 1, s.y | 0, 3, 1); ctx.fillRect(x | 0, (s.y | 0) - 1, 1, 3); }
      }
    }
    if (this.shoot && sl > 0.3) { const s = this.shoot, p = s.a / 0.8; for (let k = 0; k < 14; k++) { ctx.fillStyle = `rgba(255,250,230,${(1 - p) * (1 - k / 14) * 0.9})`; ctx.fillRect((s.x + s.d * (p * 90 - k * 1.6)) | 0, (s.y + p * 34 - k * 0.6) | 0, 1, 1); } }
    // how much of a sunset (or sunrise) it is right now, under a clear enough sky
    const low0 = (t > 0.5 ? smooth(0.68, 0.735, t) * (1 - smooth(0.765, 0.81, t)) : smooth(0.215, 0.24, t) * (1 - smooth(0.255, 0.3, t))) * veil;
    // sun
    let sunAt = null;
    if (t > 0.22 && t < 0.8) {
      const u = (t - 0.235) / 0.53, x = W * (0.08 + 0.84 * u), y = 140 - Math.sin(Math.PI * u) * 124 - (t > 0.5 ? low0 * 9 : 0); // it hangs just clear of the horizon as it sets
      sunAt = { x, y };
      const low = clamp(1 - Math.sin(Math.PI * clamp(u)) * 2.2), col = css(mix([255, 250, 224], [255, 132, 72], low));
      ctx.globalCompositeOperation = 'lighter';
      fx.glow(ctx, x, y, 50 + low * 40, low > 0.5 ? '#ff9a5a' : '#fff0c0', (0.5 + low * 0.35) * (0.25 + veil * 0.75));
      // the low sun spreads along the horizon: a wide flat wash of gold, and a rose one higher and wider still
      if (low0 > 0.02) { ctx.globalAlpha = 0.5 * low0; ctx.drawImage(fx.sprite('#ffb648'), x - W * 0.8, 96, W * 1.6, 88); ctx.globalAlpha = 0.28 * low0; ctx.drawImage(fx.sprite('#ff5a78'), x - W, 30, W * 2, 150); ctx.globalAlpha = 1; }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.3 + veil * 0.7;
      const r = 7 + Math.round(low * 3); disc(ctx, x | 0, y | 0, r, col);
      if (low > 0.3) { disc(ctx, x | 0, y | 0, r - 2, '#ffd27a'); disc(ctx, x | 0, y | 0, r - 4, '#fff0c4'); } // a low sun burns pale gold at its heart
      ctx.globalAlpha = 1;
    }
    // moon
    if (t > 0.74 || t < 0.27) {
      const u = (((t + 0.255) % 1)) / 0.52, x = W * (0.12 + 0.76 * u), y = 96 - Math.sin(Math.PI * u) * 78;
      const a = clamp(Math.sin(Math.PI * clamp(u)) * 4) * (0.15 + veil * 0.85);
      ctx.globalCompositeOperation = 'lighter'; fx.glow(ctx, x, y, 34, '#c8d8ff', 0.5 * a); ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a;
      const mx = x | 0, my = y | 0, sx = Math.round(13 * this.phase) + 2;
      for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
        if (dx * dx + dy * dy > 51) continue;
        if ((dx - sx) * (dx - sx) + (dy + 2) * (dy + 2) <= 51) continue;
        ctx.fillStyle = (dx === -3 && dy === -1) || (dx === -4 && dy === 2) || (dx === -1 && dy === 3) || (dx === -2 && dy === -4) ? '#d4d0c0' : '#f2eedc';
        ctx.fillRect(mx + dx, my + dy, 1, 1);
      }
      ctx.globalAlpha = 1; st.moon = { x, y, a };
    } else st.moon = null;
    if (this.plane && sl > 0) { const p = this.plane, on = (time * 1.2) % 1 < 0.12; ctx.fillStyle = `rgba(255,255,255,${0.7 * veil})`; ctx.fillRect(p.x | 0, p.y | 0, 1, 1); if (on) { ctx.fillStyle = `rgba(255,80,80,${veil})`; ctx.fillRect((p.x | 0) - Math.sign(p.v) * 2, p.y | 0, 1, 1); } }
    if (this.lanterns.length) {
      for (const l of this.lanterns) { if (l.y > 140) continue; const x = l.x | 0, y = l.y | 0, f = Math.sin(time * 6 + l.p) > 0.6; ctx.fillStyle = f ? '#ffd890' : '#ffb060'; ctx.fillRect(x, y, 2, 2); ctx.fillStyle = '#e8783a'; ctx.fillRect(x, y + 2, 2, 1); }
      ctx.globalCompositeOperation = 'lighter'; for (const l of this.lanterns) if (l.y <= 140) fx.glow(ctx, l.x + 1, l.y + 1, 6, '#ffa850', 0.8); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    // clouds: big banks on the horizon, smaller ones above
    const nb = 3 + Math.round(st.wx.cloud * 2), ns = 3 + Math.round(st.wx.cloud * 4);
    for (const c of this.clouds) {
      if (c.k >= (c.big ? nb : ns)) continue;
      const span = W + 300, x = (((c.x - st.camX * (c.big ? 0.035 : 0.05)) % span) + span) % span - 210;
      if (x > W || x + c.w < 0) continue;
      // at sunset the sun is never hidden: a cloud thins away as it drifts across it
      let a = 1;
      if (sunAt && low0 > 0.02 && sunAt.y > c.y - 12 && sunAt.y < c.y + c.h + 12) { const d = Math.max(x - sunAt.x, sunAt.x - (x + c.w), 0); a = 1 - clamp(low0 * 2.5) * (1 - clamp((d - 6) / 46)); }
      if (a < 0.02) continue;
      ctx.globalAlpha = a; ctx.drawImage(c.c, x | 0, c.y); ctx.globalAlpha = 1;
    }
    if (low0 > 0.03) { ctx.globalAlpha = Math.min(1, low0 * 1.1); for (const s of this.streaks) { const span = W + 260, x = (((s.x - st.camX * 0.045) % span) + span) % span - 180; if (x < W && x + s.w > 0) ctx.drawImage(s.c, x | 0, s.y); } ctx.globalAlpha = 1; }
    if (this.birds) { const b = this.birds; ctx.fillStyle = css(mix(cols.top, [20, 20, 30], 0.6), 0.8); for (let k = 0; k < b.n; k++) { const x = (b.x - Math.sign(b.v) * k * 7) | 0, y = (b.y + ((k * 13) % 9) - 4) | 0, f = Math.sin(time * 9 + k) > 0 ? 1 : 0; ctx.fillRect(x - 2, y - f, 1, 1); ctx.fillRect(x - 1, y + 1 - f, 1, 1); ctx.fillRect(x, y + 1, 1, 1); ctx.fillRect(x + 1, y + 1 - f, 1, 1); ctx.fillRect(x + 2, y - f, 1, 1); } }
  }
}
function disc(ctx, cx, cy, r, col) {
  ctx.fillStyle = col;
  for (let dy = -r; dy <= r; dy++) { const h = Math.round(Math.sqrt(r * r - dy * dy)); ctx.fillRect(cx - h, cy + dy, h * 2 + 1, 1); }
}
