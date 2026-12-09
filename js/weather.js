// Weather: a slow state machine plus rain, snow, splashes and fog.
import { H, BASE, css } from './palette.js';
import { clamp, noise1 } from './rng.js';

const KINDS = {
  clear: { rain: 0, snow: 0, fog: 0, cloud: 0.08, w: 30 },
  cloudy: { rain: 0, snow: 0, fog: 0, cloud: 0.7, w: 14 },
  rain: { rain: 0.5, snow: 0, fog: 0.08, cloud: 0.85, w: 24 },
  storm: { rain: 1, snow: 0, fog: 0.15, cloud: 1, w: 9 },
  snow: { rain: 0, snow: 0.75, fog: 0.12, cloud: 0.8, w: 17 },
  fog: { rain: 0, snow: 0, fog: 0.85, cloud: 0.5, w: 7 },
};

export class Weather {
  constructor(start = 'rain', locked = false) {
    this.kind = start; this.locked = locked;
    const k = KINDS[start];
    this.rain = k.rain; this.snow = k.snow; this.fog = k.fog; this.cloud = k.cloud;
    this.wet = k.rain > 0 ? 1 : 0; this.cover = k.snow > 0 ? 1 : 0; this.wind = 0;
    this.timer = 70 + Math.random() * 50; this.clock = Math.random() * 100;
    this.drops = Array.from({ length: 260 }, () => ({ x: Math.random() * 520, y: Math.random() * H, v: 230 + Math.random() * 130, z: Math.random() }));
    this.flakes = Array.from({ length: 200 }, () => ({ x: Math.random() * 520, y: Math.random() * H, v: 12 + Math.random() * 22, p: Math.random() * 9, z: Math.random() }));
    this.splash = []; this.drips = []; this.after = 0;
  }
  set(kind) { if (KINDS[kind]) { this.kind = kind; this.timer = 80 + Math.random() * 90; } }
  update(dt, camDx, W) {
    this.clock += dt;
    if (!this.locked && (this.timer -= dt) < 0) {
      const ok = (k) => k !== this.kind && !(k === 'fog' && this.noFog); // no fog out on the salt flat
      let tot = 0; for (const k in KINDS) if (ok(k)) tot += KINDS[k].w;
      let r = Math.random() * tot;
      for (const k in KINDS) if (ok(k) && (r -= KINDS[k].w) <= 0) { this.set(k); break; }
    }
    const k = KINDS[this.kind], e = 1 - Math.exp(-dt / 14);
    for (const p of ['rain', 'snow', 'fog', 'cloud']) this[p] += (k[p] - this[p]) * e;
    this.wind = (noise1(this.clock / 17, 5) - 0.5) * 2 * (0.6 + this.rain * 0.4);
    this.wet = clamp(this.wet + dt * (this.rain > 0.08 ? this.rain / 9 : -1 / 110));
    this.cover = clamp(this.cover + dt * (this.snow > 0.15 ? this.snow / 30 : -(1 / 75) - this.rain / 8));
    const WW = W + 40;
    if (this.rain > 0.02) {
      const sl = 40 + this.wind * 70;
      for (const d of this.drops) {
        d.y += d.v * dt; d.x += sl * dt - camDx * (0.6 + d.z * 0.8);
        if (d.y > H) { d.y -= H + Math.random() * 20; d.x = Math.random() * WW; }
        d.x = ((d.x % WW) + WW) % WW;
      }
      let n = this.rain * 70 * dt; n = (n | 0) + (Math.random() < n % 1 ? 1 : 0);
      for (let i = 0; i < n; i++) this.splash.push({ x: Math.random() * W, y: BASE + 2 + Math.random() * (H - BASE - 3), a: 0 });
    }
    // the minute after rain: everything still dripping
    if (this.rain > 0.25) this.after = 1; else this.after = Math.max(0, this.after - dt / 50);
    this.dripping = this.rain < 0.15 ? this.after : 0;
    if (this.dripping > 0.03 && Math.random() < this.dripping * 7 * dt) this.drips.push({ x: Math.random() * W, y: BASE - 12 - Math.random() * 44, v: 0, end: BASE + 2 + Math.random() * 10 });
    for (const d of this.drips) { d.v += 260 * dt; d.y += d.v * dt; d.x -= camDx; if (d.y >= d.end) { d.done = 1; this.splash.push({ x: d.x, y: d.end, a: 0 }); } }
    if (this.drips.length) this.drips = this.drips.filter((d) => !d.done);
    for (const s of this.splash) { s.a += dt; s.x -= camDx; }
    while (this.splash.length && this.splash[0].a > 0.25) this.splash.shift();
    if (this.snow > 0.02 || this.cover > 0.3) for (const f of this.flakes) {
      f.y += f.v * (0.7 + f.z * 0.7) * dt; f.x += (Math.sin(this.clock * 0.9 + f.p) * 7 + this.wind * 26) * dt - camDx * (0.5 + f.z);
      if (f.y > H) { f.y = -2; f.x = Math.random() * WW; }
      f.x = ((f.x % WW) + WW) % WW;
    }
  }
  draw(ctx, W, cols, light) {
    if (this.drips.length || (this.dripping > 0 && this.splash.length)) {
      ctx.fillStyle = 'rgba(200,220,255,0.6)';
      for (const d of this.drips) ctx.fillRect(d.x | 0, d.y | 0, 1, 2);
      if (this.rain <= 0.02) for (const s of this.splash) { const x = s.x | 0, y = s.y | 0; if (s.a < 0.1) ctx.fillRect(x, y - 1, 1, 2); else { ctx.fillRect(x - 2, y, 1, 1); ctx.fillRect(x + 2, y, 1, 1); } }
    }
    if (this.rain > 0.02) {
      const n = Math.round(this.rain * this.drops.length), sl = Math.round((40 + this.wind * 70) / 60);
      ctx.fillStyle = `rgba(${150 + light * 30},${180 + light * 20},225,${0.34 - light * 0.08})`;
      for (let i = 0; i < n; i++) { const d = this.drops[i], x = (d.x | 0) - 20, y = d.y | 0, l = d.z > 0.6 ? 4 : 3; ctx.fillRect(x, y, 1, l); if (sl) ctx.fillRect(x - sl, y - l, 1, l); }
      ctx.fillStyle = 'rgba(210,225,255,0.5)';
      for (const s of this.splash) { const x = s.x | 0, y = s.y | 0; if (s.a < 0.1) ctx.fillRect(x, y - 1, 1, 2); else { ctx.fillRect(x - 2, y, 1, 1); ctx.fillRect(x + 2, y, 1, 1); } }
    }
    if (this.snow > 0.02) {
      const n = Math.round(this.snow * this.flakes.length);
      for (let i = 0; i < n; i++) { const f = this.flakes[i]; ctx.fillStyle = f.z > 0.5 ? 'rgba(255,255,255,0.92)' : 'rgba(225,235,255,0.6)'; const s = f.z > 0.9 ? 2 : 1; ctx.fillRect((f.x | 0) - 20, f.y | 0, s, s); }
    }
    if (this.fog > 0.03) {
      ctx.fillStyle = css(cols.hor, this.fog * 0.2); ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = css(cols.hor, this.fog * 0.16); ctx.fillRect(0, 96, W, H - 96); ctx.fillRect(0, 124, W, H - 124);
    }
  }
}
