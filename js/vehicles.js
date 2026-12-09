// Stops, rides and passing traffic. A ride always runs between a route's two fixed ends.
import { BASE, KERB, FEET, sh, text, textW } from './palette.js';
import { h01, clamp } from './rng.js';
import { drawCar } from './world.js';
import { Player, strangerPalette } from './player.js';

const RY = 179; // wheel line on the road
const SPEC = {
  bus: { v: 92, w: 66, h: 29, n: 1, label: 'WAIT FOR THE BUS', lit: '#f0c478' },
  tram: { v: 84, w: 88, h: 30, n: 1, label: 'WAIT FOR THE TRAM', lit: '#f4d090' },
  train: { v: 150, w: 64, h: 30, n: 3, label: 'WAIT FOR THE TRAIN', lit: '#eab868' },
  bike: { v: 64, w: 16, h: 10, n: 1, label: 'TAKE THE BIKE', lit: '#fff' },
};
const BODY = ['#b8443c', '#3a6a9a', '#3e7a58', '#d8c070', '#7a4a7a', '#c86a3a'];
const GLASS = '#28303e';

function approach(v, target, vmax, dt) {
  const d = target - v.x, s = Math.sign(d) || 1;
  const want = s * Math.min(vmax, Math.max(5, Math.abs(d) * 1.3));
  const acc = (Math.abs(want) < Math.abs(v.vel) ? 1.6 : 0.55) * vmax;
  v.vel += clamp(want - v.vel, -acc * dt, acc * dt);
  v.x += v.vel * dt;
  if ((target - v.x) * s <= 0.4) { v.x = target; v.vel = 0; return true; }
  return false;
}

export class Transit {
  constructor(world) { this.world = world; this.mode = 'none'; this.v = null; this.cars = []; this.nextCar = 5; this.stop = null; this.prompt = null; this.timer = 0; this.waiting = new Map(); }
  get locked() { return this.mode !== 'none' && this.mode !== 'leave'; }
  // rides only go forward: you board at the left-hand end of a route and get off at the right
  findStop(px) {
    for (const r of this.world.routesNear(px)) if (Math.abs(px - r.x0) < 16) return { r, end: 0, x: r.x0 };
    return null;
  }
  request(player, W) {
    if (this.mode !== 'none' || !this.stop) return false;
    const { r, end, x } = this.stop, dir = end === 0 ? 1 : -1, sp = SPEC[r.type];
    player.x = x; player.dir = dir;
    this.v = { r, type: r.type, x, vel: 0, dir, from: x, dest: end === 0 ? r.x1 : r.x0, sp };
    if (r.type === 'bike') this.mode = 'ride';
    else { this.v.x = x - dir * (W * 0.64 + (sp.w * sp.n) / 2 + 30); this.v.vel = dir * sp.v * 0.8; this.mode = 'arrive'; }
    this.timer = 0;
    return true;
  }
  update(dt, player, W, camX, time, hour = 0.5) {
    const v = this.v;
    this.events = []; this.inside = false;
    this.stop = this.mode === 'none' && !this.quiet ? this.findStop(player.x) : null;
    this.prompt = this.stop ? SPEC[this.stop.r.type].label : null;
    if (this.mode === 'arrive') { if (approach(v, v.from, v.sp.v, dt)) { this.mode = 'board'; this.timer = 0; this.events.push('doors'); } }
    else if (this.mode === 'board') { this.timer += dt; if (this.timer > 0.55) player.hidden = true; if (this.timer > 1.3) { this.mode = 'ride'; this.events.push('depart'); } }
    else if (this.mode === 'ride') {
      const done = approach(v, v.dest, v.sp.v, dt); player.x = v.x;
      if (!v.rang && Math.abs(v.dest - v.x) < 330 && v.type !== 'bike') { v.rang = 1; this.events.push('arrive'); }
      if (done && v.type !== 'bike') this.events.push('doors');
      if (done) { if (v.type === 'bike') { this.mode = 'none'; this.v = null; } else { this.mode = 'alight'; this.timer = 0; } }
    } else if (this.mode === 'alight') { this.timer += dt; if (this.timer > 0.45) player.hidden = false; if (this.timer > 1.1) this.mode = 'leave'; }
    else if (this.mode === 'leave') { approach(v, v.dest + v.dir * 5000, v.sp.v, dt); if (Math.abs(v.x - player.x) > W + 260) { this.mode = 'none'; this.v = null; } }
    // passing traffic on roads
    const b = this.world.biomeAt(camX + W / 2), road = b !== 'forest' && b !== 'salt', rails = this.railAt(camX + W / 2);
    if ((this.nextCar -= dt) < 0) {
      this.nextCar = (b === 'farm' ? 22 : 7) + Math.random() * 16;
      if (road && !rails && this.mode === 'none' && !this.noCars) {
        const d = Math.random() < 0.5 ? 1 : -1, small = hour > 0.06 && hour < 0.26, k = Math.random(), town = b === 'city' || b === 'high' || b === 'suburb' || b === 'coast';
        // in the small hours the road belongs to the night bus and the milk float
        const kind = small && town ? (k < 0.3 ? 'float' : k < 0.6 ? 'nbus' : null) : null;
        if (small) this.nextCar *= 1.8;
        this.cars.push({ x: d > 0 ? camX - 60 : camX + W + 60, d, kind, v: kind === 'float' ? 30 : kind === 'nbus' ? 78 : 105 + Math.random() * 50, c: BODY[(Math.random() * 6) | 0], taxi: !kind && Math.random() < 0.2 });
      }
    }
    for (const c of this.cars) c.x += c.d * c.v * dt;
    this.cars = this.cars.filter((c) => c.x > camX - 300 && c.x < camX + W + 300);
    // for sound
    this.engine = 0; this.etype = null;
    if (v) { const d = Math.abs(v.x - player.x); this.engine = clamp(1 - d / (W * 0.9)) * (0.35 + 0.65 * Math.abs(v.vel) / v.sp.v); this.etype = v.type; this.inside = this.mode === 'ride'; }
    this.carNear = 0; for (const c of this.cars) this.carNear = Math.max(this.carNear, clamp(1 - Math.abs(c.x - player.x) / 200));
  }
  railAt(x) { for (const r of this.world.routesNear(x)) if ((r.type === 'tram' || r.type === 'train') && x > r.x0 - 320 && x < r.x1 + 320) return r; return null; }
  ends(camX, W, fn) { for (const r of this.world.routesNear(camX + W / 2)) for (const e of [0, 1]) { const x = e ? r.x1 : r.x0; if (x > camX - 90 && x < camX + W + 90) fn(r, e, Math.round(x - camX)); } }

  // ---- unlit pixels behind the walker: shelters, platforms, rails
  drawBack(ctx, camX, W, time = 0, rain = false) {
    const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    for (const rt of this.world.routesNear(camX + W / 2)) {
      if (rt.type !== 'tram' && rt.type !== 'train') continue;
      const a = Math.max(0, Math.round(rt.x0 - 320 - camX)), b = Math.min(W, Math.round(rt.x1 + 320 - camX));
      if (b <= a) continue;
      if (rt.type === 'train') { r(a, 173, b - a, 7, '#5a544c'); for (let x = a - ((a + camX) % 6 | 0); x < b; x += 6) r(x, 174, 3, 6, '#4a3c30'); }
      r(a, 175, b - a, 1, '#9a9aa2'); r(a, 178, b - a, 1, '#9a9aa2');
      if (rt.type === 'tram') { r(a, 136, b - a, 1, '#2a2e36'); for (let wx = Math.ceil((a + camX) / 120) * 120; wx - camX < b; wx += 120) { const x = Math.round(wx - camX); r(x, 132, 2, KERB - 132, '#343840'); r(x - 8, 134, 18, 1, '#343840'); } }
    }
    this.ends(camX, W, (rt, e, x) => {
      const t = rt.type;
      if (t !== 'bike' && h01(rt.k, e, 91) < 0.2 && this.mode === 'none') {
        const key = rt.k * 2 + e; let n = this.waiting.get(key);
        if (!n) { let sd = (rt.k * 7919 + e * 31 + 5) >>> 0; n = new Player(0, strangerPalette(() => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296))); n.dir = e ? -1 : 1; this.waiting.set(key, n); }
        ctx.save(); n.draw(ctx, x + (t === 'train' ? 26 : -17), time, t === 'train' ? { y: BASE + 4, rain } : { y: BASE + 4 }); ctx.restore();
      }
      if (t === 'bike') {
        for (let k = -1; k < 2; k++) { r(x + k * 7 - 2, BASE - 5, 1, 8, '#3a4048'); r(x + k * 7 - 2, BASE - 6, 4, 1, '#3a4048'); r(x + k * 7 + 1, BASE - 5, 1, 8, '#3a4048'); }
        const out = this.v && this.v.type === 'bike' && this.v.r === rt && this.v.from === (e ? rt.x1 : rt.x0);
        if (!out) bike(r, x, BASE + 4, 1);
      } else if (t === 'train') {
        r(x - 60, BASE, 120, 4, '#a09a90'); r(x - 60, BASE, 120, 1, '#e8e4d8');
        r(x - 54, BASE - 24, 30, 24, '#b8a890'); for (let k = 0; k < 9; k++) r(x - 56 + k, BASE - 25 - k, 34 - k * 2, 1, k % 3 === 2 ? '#4a4048' : '#5a4a52');
        r(x - 50, BASE - 14, 6, 14, '#5a4636'); r(x - 41, BASE - 17, 11, 8, GLASS);
        r(x - 14, BASE - 22, 1, 22, '#3a4048'); r(x + 18, BASE - 22, 1, 22, '#3a4048'); r(x - 16, BASE - 24, 37, 9, '#2a3a5a');
        const nm = ['HALT', 'WESTBY', 'ELM RD', 'NORTON', 'MARSH', 'OAKHAM'][(rt.k * 2 + e + 60) % 6]; text(ctx, nm, x + 2 - (textW(nm) >> 1), BASE - 22, '#e8e4d8');
        for (const lx of [x - 20, x + 34]) { r(lx, BASE - 36, 1, 36, '#3a4048'); r(lx - 2, BASE - 37, 5, 1, '#3a4048'); }
        r(x + 4, BASE - 5, 14, 1, '#6a5440'); r(x + 5, BASE - 4, 1, 4, '#3a4048'); r(x + 16, BASE - 4, 1, 4, '#3a4048');
      } else {
        r(x - 27, BASE - 24, 34, 2, '#3a4048'); r(x - 26, BASE - 22, 1, 25, '#3a4048'); r(x + 5, BASE - 22, 1, 25, '#3a4048');
        r(x - 25, BASE - 21, 30, 15, 'rgba(150,180,200,0.28)');
        r(x - 26, BASE - 21, 8, 19, '#30343a'); r(x - 25, BASE - 20, 6, 17, '#8088a0');
        r(x - 15, BASE - 3, 16, 1, '#6a5440'); r(x - 14, BASE - 2, 1, 4, '#3a4048'); r(x - 1, BASE - 2, 1, 4, '#3a4048');
        r(x + 11, BASE - 30, 1, 33, '#3a4048');
        const s = t === 'bus' ? 'BUS' : 'TRAM', pw = textW(s) + 4;
        r(x + 12 - (pw >> 1), BASE - 37, pw, 9, t === 'bus' ? '#3a6ab0' : '#b03a34'); text(ctx, s, x + 14 - (pw >> 1), BASE - 35, '#f0f0e8');
      }
    });
  }
  // ---- unlit pixels in front of the walker: vehicles and cars
  drawFront(ctx, camX, W, player, time, hood) {
    const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    const v = this.v;
    for (const c of this.cars) {
      const x = Math.round(c.x - camX);
      if (x < -70 || x > W + 70) continue;
      if (c.kind === 'nbus') { r(x - 31, RY - 28, 62, 25, '#34507a'); r(x - 30, RY - 29, 60, 1, '#263c5c'); r(x - 31, RY - 12, 62, 1, '#263c5c'); for (let wx = x - 27; wx < x + 22; wx += 10) r(wx, RY - 25, 8, 9, GLASS); r(x - 29, RY - 3, 58, 2, '#24242a'); r(x - 23, RY - 6, 8, 6, '#18181c'); r(x + 15, RY - 6, 8, 6, '#18181c'); }
      else if (c.kind === 'float') { const f = c.d; r(x - 12, RY - 5, 24, 3, '#d8d4c8'); r(x + (f > 0 ? 4 : -12), RY - 15, 8, 10, '#e8e4d8'); r(x + (f > 0 ? 6 : -10), RY - 13, 5, 4, GLASS); r(x + (f > 0 ? -12 : 0), RY - 9, 12, 4, '#5a6a8a'); for (let k = 0; k < 5; k++) r(x + (f > 0 ? -11 : 1) + k * 2, RY - 11, 1, 2, '#f4f4f0'); r(x - 9, RY - 3, 5, 3, '#18181c'); r(x + 5, RY - 3, 5, 3, '#18181c'); r(x + (f > 0 ? 4 : -12), RY - 16, 8, 1, '#b8b4a8'); }
      else { drawCar({ r }, x - 13, RY, c.taxi ? '#d8b040' : c.c, c.d); if (c.taxi) r(x - 2, RY - 12, 5, 2, '#30343a'); }
    }
    if (!v) return;
    const x = Math.round(v.x - camX);
    if (v.type === 'bike') {
      if (this.mode === 'ride') { bike(r, x, FEET, v.dir); const d = player.dir; player.dir = v.dir; player.draw(ctx, x - v.dir * 2, time, { seated: 1, y: FEET - 4, hood }); player.dir = d; }
      return;
    }
    const sp = v.sp, col = BODY[(v.r.hue * 6) | 0], bounce = Math.abs(v.vel) > 20 && Math.sin(time * 23) > 0.93 ? 1 : 0;
    for (let i = 0; i < sp.n; i++) {
      const cx = x + (i - (sp.n - 1) / 2) * (sp.w + 2), x0 = Math.round(cx - sp.w / 2), top = RY - sp.h + bounce;
      if (x0 > W + 10 || x0 + sp.w < -10) continue;
      r(x0, top + 1, sp.w, sp.h - 4, col); r(x0 + 1, top, sp.w - 2, 1, sh(col, 0.65)); r(x0, top + 1, sp.w, 2, sh(col, 0.8));
      r(x0, top + 3, sp.w, 11, v.type === 'bus' ? col : '#e8e0cc'); r(x0, RY - 11, sp.w, 1, sh(col, 0.7));
      for (let wx = x0 + 5; wx + 8 <= x0 + sp.w - 4; wx += 10) r(wx, top + 4, 8, 9, GLASS);
      r(x0 + 2, RY - 3, sp.w - 4, 2, '#24242a');
      if (v.type !== 'tram') { r(x0 + 8, RY - 6, 8, 6, '#18181c'); r(x0 + sp.w - 16, RY - 6, 8, 6, '#18181c'); r(x0 + 10, RY - 4, 4, 2, '#5a5a62'); r(x0 + sp.w - 14, RY - 4, 4, 2, '#5a5a62'); }
      if (v.type === 'tram') { r(cx - 1, top - 7, 2, 7, '#30343a'); r(cx - 6, RY - sp.h - 8, 12, 1, '#30343a'); }
      if (v.type === 'train' && i < sp.n - 1) r(x0 + sp.w, RY - 12, 2, 3, '#24242a');
    }
  }
  // ---- lit pixels
  emitBack(ctx, camX, W, L) {
    if (L < 0.1) return;
    const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    this.ends(camX, W, (rt, e, x) => {
      if (rt.type === 'train') { r(x - 41, BASE - 17, 11, 8, '#ffd890'); r(x - 36, BASE - 17, 1, 8, '#a87840'); for (const lx of [x - 20, x + 34]) r(lx - 2, BASE - 36, 5, 2, '#ffe0a0'); }
      else if (rt.type !== 'bike') { r(x - 25, BASE - 20, 6, 17, '#c4d0f0'); r(x - 24, BASE - 17, 4, 4, '#ff9a8a'); r(x - 24, BASE - 11, 4, 1, '#8090b0'); r(x - 24, BASE - 9, 4, 1, '#8090b0'); r(x - 25, BASE - 22, 30, 1, '#e8cc98'); }
    });
  }
  emitFront(ctx, camX, W, L, time) {
    const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    if (L > 0.08) for (const c of this.cars) {
      const x = Math.round(c.x - camX);
      if (c.kind === 'nbus') { for (let wx = x - 27, k = 0; wx < x + 22; wx += 10, k++) { r(wx, RY - 25, 8, 9, '#ecc880'); if (k === 1 || k === 4) { r(wx + 2, RY - 20, 4, 4, '#4a4048'); r(wx + 3, RY - 22, 2, 2, '#4a4048'); } } r(c.d > 0 ? x + 30 : x - 31, RY - 8, 1, 3, '#fff4c8'); r(c.d > 0 ? x - 31 : x + 30, RY - 8, 1, 2, '#ff4040'); r(c.d > 0 ? x + 16 : x - 29, RY - 28, 13, 2, '#ffb040'); }
      else if (c.kind === 'float') { r(c.d > 0 ? x + 12 : x - 13, RY - 7, 1, 2, '#fff0c0'); if ((time * 1.6) % 1 < 0.5) r(x + (c.d > 0 ? 7 : -9), RY - 17, 2, 1, '#ffb040'); }
      else { r(c.d > 0 ? x + 12 : x - 13, RY - 5, 1, 2, '#fff4c8'); r(c.d > 0 ? x - 13 : x + 12, RY - 5, 1, 2, '#ff4040'); if (c.taxi) r(x - 1, RY - 12, 3, 1, '#ffe080'); }
    }
    const v = this.v;
    if (!v) return;
    const x = Math.round(v.x - camX);
    if (v.type === 'bike') { if (this.mode === 'ride' && L > 0.08) r(x + v.dir * 8, FEET - 8, 1, 1, '#fff4c8'); return; }
    const sp = v.sp, aboard = this.mode === 'ride' || (this.mode === 'board' && this.timer > 0.55) || (this.mode === 'alight' && this.timer <= 0.45);
    for (let i = 0; i < sp.n; i++) {
      const cx = x + (i - (sp.n - 1) / 2) * (sp.w + 2), x0 = Math.round(cx - sp.w / 2), top = RY - sp.h;
      if (x0 > W + 10 || x0 + sp.w < -10) continue;
      let k = 0;
      for (let wx = x0 + 5; wx + 8 <= x0 + sp.w - 4; wx += 10, k++) {
        const mine = aboard && i === ((sp.n - 1) >> 1) && k === 2;
        if (L > 0.08 || mine) r(wx, top + 4, 8, 9, sp.lit);
        if (mine) { r(wx + 2, top + 9, 5, 4, '#e0b040'); r(wx + 3, top + 6, 3, 3, '#f0c8a0'); r(wx + 3, top + 5, 4, 2, '#b04a40'); }
        else if (L > 0.08 && h01(v.r.k, i, k, 3) < 0.4) { r(wx + 2 + (k % 3), top + 9, 4, 4, '#4a4048'); r(wx + 3 + (k % 3), top + 7, 2, 2, '#4a4048'); }
      }
      if (L > 0.08) {
        const front = (v.dir > 0 && i === sp.n - 1) || (v.dir < 0 && i === 0), back = (v.dir > 0 && i === 0) || (v.dir < 0 && i === sp.n - 1);
        if (front) { r(v.dir > 0 ? x0 + sp.w - 1 : x0, RY - 8, 1, 3, '#fff4c8'); const dw = 13; r(v.dir > 0 ? x0 + sp.w - dw - 2 : x0 + 2, top + 1, dw, 2, '#ffb040'); }
        if (back) r(v.dir > 0 ? x0 : x0 + sp.w - 1, RY - 8, 1, 2, '#ff4040');
      }
    }
  }
  // glows: fn(worldX, y, radius, colour, strength), pool: fn(worldX, y, width, colour, strength)
  lights(camX, W, glow, pool) {
    this.ends(camX, W, (rt, e, sx) => {
      const x = sx + camX;
      if (rt.type === 'train') { glow(x - 36, BASE - 13, 18, '#ffd890', 0.6); for (const lx of [x - 20, x + 34]) { glow(lx, BASE - 33, 26, '#ffe0a0', 0.75); pool(lx, FEET, 44, '#ffe0a0', 0.5); } }
      else if (rt.type !== 'bike') { glow(x - 12, BASE - 14, 24, '#e4ecff', 0.4); pool(x - 12, FEET, 40, '#e4ecff', 0.35); }
    });
    for (const c of this.cars) { if (c.kind === 'float') { glow(c.x + c.d * 16, RY - 6, 12, '#fff0c0', 0.5); continue; } if (c.kind === 'nbus') { for (let d = -22; d < 26; d += 22) pool(c.x + d, FEET + 2, 34, '#ecc880', 0.16); glow(c.x + c.d * 42, RY - 6, 24, '#fff0c0', 0.9); pool(c.x + c.d * 54, RY - 2, 60, '#fff0c0', 0.6); continue; } glow(c.x + c.d * 26, RY - 4, 22, '#fff0c0', 0.8); pool(c.x + c.d * 34, RY - 2, 50, '#fff0c0', 0.6); glow(c.x - c.d * 14, RY - 4, 8, '#ff4040', 0.6); }
    const v = this.v;
    if (!v) return;
    if (v.type === 'bike') { if (this.mode === 'ride') { glow(v.x + v.dir * 12, FEET - 7, 12, '#fff0c0', 0.6); pool(v.x + v.dir * 20, FEET, 30, '#fff0c0', 0.4); } return; }
    const half = (v.sp.w * v.sp.n) / 2 + v.sp.n;
    glow(v.x + v.dir * (half + 12), RY - 6, 26, '#fff0c0', 0.9); pool(v.x + v.dir * (half + 26), RY - 2, 64, '#fff0c0', 0.7);
    glow(v.x - v.dir * half, RY - 7, 9, '#ff4040', 0.6);
    for (let d = -half + 12; d < half; d += 24) pool(v.x + d, FEET + 2, 34, v.sp.lit, 0.16);
  }
}

export function bike(r, x, y, d) {
  const c = '#2a2e34', f = '#b04a40';
  for (const wx of [x - 7, x + 3]) { r(wx + 1, y - 6, 3, 1, c); r(wx + 1, y - 1, 3, 1, c); r(wx, y - 5, 1, 4, c); r(wx + 4, y - 5, 1, 4, c); }
  r(x - 4, y - 7, 9, 1, f); r(x - 5 + (d > 0 ? 0 : 9), y - 6, 1, 3, f); r(x, y - 6, 1, 3, f);
  r(x - d * 3, y - 9, 1, 2, c); r(x - d * 3 - 1, y - 10, 3, 1, c);
  r(x + d * 5, y - 10, 1, 4, c); r(x + d * 5 - 1, y - 11, 3, 1, c);
}
