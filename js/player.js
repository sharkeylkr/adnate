// The walker, and anyone else on foot: a small figure in a coat, with an umbrella or hood in bad weather.
import { FEET } from './palette.js';

const YOU = { coat: '#e0b040', dark: '#b88a2c', skin: '#f0c8a0', hat: '#b04a40', leg: '#3a4058', scarf: '#d85a48', umb: '#c8504a', umbDark: '#a03c3a', bob: '#e8e0d0' };
const COATS = [['#5a6a8a', '#46546e'], ['#8a4a44', '#6e3a36'], ['#4a6a58', '#3a5446'], ['#6a5a7a', '#544862'], ['#3a3e48', '#2c3038'], ['#b89a70', '#947a56'], ['#a85a6a', '#864654'], ['#4a7a8a', '#3a626e']];
const HATS = ['#3a3e48', '#6a4a3a', '#4a5a7a', '#8a8a90', '#5a3a4a', '#2e3a34'];
const UMBS = [['#3a4a6a', '#2c3a54'], ['#2e3038', '#22242a'], ['#4a7a6a', '#3a6254'], ['#d8c070', '#b09a54'], ['#8a5a8a', '#6e466e']];
export function strangerPalette(r) {
  const c = COATS[(r() * COATS.length) | 0], u = UMBS[(r() * UMBS.length) | 0];
  return { coat: c[0], dark: c[1], skin: ['#f0c8a0', '#d8a878', '#b88860', '#8a6448'][(r() * 4) | 0], hat: HATS[(r() * HATS.length) | 0], leg: ['#3a4058', '#2e3038', '#4a4038'][(r() * 3) | 0], scarf: r() < 0.4 ? ['#c8c0a0', '#6a8ab0', '#b05a4a'][(r() * 3) | 0] : null, umb: u[0], umbDark: u[1], bob: null };
}

export class Player {
  constructor(x, pal = YOU, speed = 27) { this.x = x; this.dir = 1; this.walk = 0; this.phase = 0; this.hidden = false; this.idle = 0; this.stepped = false; this.pal = pal; this.speed = speed; }
  update(dt, move) {
    this.stepped = false;
    if (move) {
      this.dir = move; this.x += move * this.speed * dt; this.walk = 1; this.idle = 0;
      const p = this.phase; this.phase = (this.phase + dt * 1.9 * (this.speed / 27)) % 1;
      if ((p < 0.25 && this.phase >= 0.25) || (p < 0.75 && this.phase >= 0.75)) this.stepped = true;
    } else { this.walk = 0; this.phase = 0; this.idle += dt; }
  }
  // lx: screen x of the feet centre. opts: { rain (umbrella), hood, seated, back (facing away), wave, y }
  draw(ctx, lx, time, o = {}) {
    if (this.hidden) return;
    const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(lx + (this.dir > 0 ? x : -x - w + 1), y, w, h); };
    const P = this.pal, y0 = (o.y ?? FEET), s = this.walk ? Math.sin(this.phase * Math.PI * 2) : 0;
    const bob = this.walk ? (Math.abs(s) > 0.7 ? -1 : 0) : (Math.sin(time * 1.6 + lx * 0.01) > 0.6 ? -1 : 0);
    const y = y0 + bob - (o.seated ? 2 : 0);
    const { coat, dark, skin, hat, leg } = P;
    // legs
    if (o.seated) { r(0, y0 - 8, 4, 2, leg); r(3, y0 - 7, 2, 6, leg); r(3, y0 - 1, 3, 1, '#2a2a30'); }
    else {
      const a = Math.round(s * 2), la = s > 0.3 ? 1 : 0, lb = s < -0.3 ? 1 : 0;
      r(-2 - a, y0 - 6, 2, 6 - lb, leg); r(-2 - a, y0 - 1 - lb, 3, 1, '#2a2a30');
      r(0 + a, y0 - 6, 2, 6 - la, leg); r(0 + a, y0 - 1 - la, 3, 1, '#2a2a30');
    }
    // coat, scarf, head
    r(-3, y - 13, 6, 8, coat); r(-3, y - 13, 1, 8, dark); r(-3, y - 6, 6, 1, dark);
    if (P.scarf) { r(-2, y - 14, 5, 1, P.scarf); r(-4, y - 14 + (this.walk && s > 0 ? 1 : 0), 2, 1, P.scarf); r(-4, y - 13, 1, 2 + (this.walk ? 1 : 0), P.scarf); }
    if (o.back) r(-2, y - 18, 4, 4, hat); else { r(-2, y - 18, 4, 4, skin); r(1, y - 17, 1, 1, '#3a3038'); }
    if (o.hood) { r(-3, y - 21, 6, 2, coat); r(-3, y - 19, 3, 5, coat); r(-3, y - 21, 1, 7, dark); r(-2, y - 22, 4, 1, dark); r(2, y - 19, 1, 1, coat); }
    else { r(-2, y - 20, 5, 3, hat); r(-3, y - 18, 1, 1, hat); if (P.bob) r(0, y - 21, 1, 1, P.bob); }
    // arms and umbrella
    if (o.rain) {
      r(1, y - 13, 2, 2, dark); r(2, y - 16, 1, 4, dark);
      r(2, y - 28, 1, 13, '#383840');
      const u = P.umb, ud = P.umbDark, tp = o.wave ? (Math.sin(time * 7) > 0 ? 2 : 0) : 0; // a little lift of the umbrella by way of hello
      r(-1, y - 31 - tp, 7, 1, u); r(-4, y - 30 - tp, 13, 1, u); r(-6, y - 29 - tp, 17, 1, u); r(-7, y - 28 - tp, 19, 1, ud);
      r(-7, y - 27 - tp, 1, 1, ud); r(-1, y - 27 - tp, 1, 1, ud); r(5, y - 27 - tp, 1, 1, ud); r(11, y - 27 - tp, 1, 1, ud); r(2, y - 32 - tp, 1, 1, '#383840');
    } else if (o.wave) { const up = Math.sin(time * 9) > 0 ? 1 : 0; r(1, y - 15, 2, 4, dark); r(2 + up, y - 19, 2, 4, dark); r(2 + up, y - 20, 2, 1, skin); }
    else if (o.back) { r(-4, y - 12, 2, 4, dark); r(3, y - 12, 2, 4, dark); r(-4, y - 9, 9, 1, dark); }
    else if (o.seated) r(0, y - 12, 4, 2, dark);
    else { const a = Math.round(s * -2); r(-1 + a, y - 12, 2, 5, dark); r(-1 + a, y - 7, 2, 1, skin); }
  }
}
