// The quiet life of the street: places to rest, passers-by, a dog at a fence, someone sheltering from rain.
import { Player, strangerPalette } from './player.js';
import { BASE, FEET, KERB } from './palette.js';
import { CW, M } from './structures.js';
import { clamp, h01 } from './rng.js';
import { bike } from './vehicles.js';
import { drawHalie } from './halie.js';

const ON_FOOT = { city: 1, high: 1, suburb: 0.7, coast: 0.8, bridge: 0.4, works: 0.3, farm: 0.25, forest: 0.12, salt: 0 };
function seeded(n) { let s = n >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

export class Life {
  constructor() { this.walkers = []; this.next = 60 + Math.random() * 40; this.rest = null; this.spot = null; this.lift = 0; this.mist = 0; this.events = []; this.fired = []; this.greets = 0; this.lastGreet = -999; this.now = 0; this.halie = null; this.nextHalie = 50; this.retry = 0; this.tries = 0; this.scarf = false; this.shift = 0; }
  // A hello from a stranger is rare: once or twice in a story, and only in its second half.
  tryGreet(wants) {
    if (!(wants || this.overdue) || !this.half) return false;
    if ((this.capped && this.greets >= 2) || this.now - this.lastGreet < (this.capped ? 150 : 360)) return false;
    this.greets++; this.lastGreet = this.now; this.fired.push('greeting');
    return true;
  }
  sit(player) { if (!this.spot || this.rest) return false; this.rest = this.spot; player.x = this.spot.x; if (this.spot.halie) player.dir = -1; return true; }
  // how the walker is drawn while resting
  pose() { return !this.rest || this.rest.kind === 'stand' ? null : this.rest.kind === 'bench' ? { seated: 1, y: BASE + 5 } : { back: 1, y: BASE + 4 }; }
  update(dt, e) {
    const { player, play, camX, W, biome, weather, st, transit, moving } = e;
    this.now = st.time; this.half = st.time > 390; this.capped = !e.gone; this.overdue = this.half && this.greets === 0 && st.time > 560; // if nobody has by then, the next person will
    this.empty = !!e.empty; // the epilogue: nobody is out
    this.thin = e.thin || 0; // and before it, after the scarf, people and animals grow fewer until there are none
    const gone = (a, b) => this.empty || (this.thin > 0 && h01(a | 0, b | 0, 77) < this.thin);
    this.events = this.late || []; this.late = []; if (this.fired.length > 400) this.fired.splice(0, 200); this.wind = weather.wind; this.snowing = weather.snow; this.speaking = !!e.speaking;
    if (this.rest && (moving || transit.locked)) this.rest = null;
    this.spot = null;
    if (!this.rest && transit.mode === 'none' && !transit.prompt) {
      // of all the benches and rails in a stretch, only the one with the best view can be used
      if (!e.early && !e.noSpot) for (const [c] of play) for (const d of c.dyn) if (d.t === 'rest' && Math.abs(c.i * CW + d.x - player.x) < 11) { const wx = c.i * CW + d.x, v = e.world.viewSpot(e.world.segIndex(wx)); if (v && Math.abs(v.x - wx) < 1) this.spot = { x: wx, kind: d.kind }; }
      const h = this.halie;
      if (h && !h.met && Math.abs(player.x - h.x) < 16) this.spot = { x: h.x + 11, kind: h.kind, halie: 1, gift: h.gift };
      else if (h && this.spot && Math.abs(this.spot.x - h.x) < 12) this.spot = null;
    }
    // Halie: now and then she is at a bench or a railing somewhere ahead
    if (this.halie) { if (Math.abs(this.halie.x - player.x) > W + 260 && !this.rest) { if (!this.halie.met) { this.nextHalie = 0; this.retry = 25; } this.halie = null; } }
    else if (!e.gone) {
      if (this.nextHalie > 0) this.nextHalie -= dt;
      const inSalt = biome === 'salt', due = this.nextHalie <= 0;
      if (due && !e.wait && !(e.last && !inSalt) && !transit.locked && (this.retry -= dt) < 0) {
        this.retry = 8; this.tries++; // she is always placed further along (to the right), never behind
        const dir = 1, c0 = Math.floor((player.x + dir * W * 0.8) / CW), ok = (wx) => !e.last || (e.world.biomeAt(wx) === 'salt' && e.world.biomeAt(wx - dir * 300) === 'salt');
        find: for (let k = 0; k < 3; k++) for (const d of e.world.chunk('play', c0 + dir * k).dyn) {
          const wx = (c0 + dir * k) * CW + d.x, ahead = (wx - player.x) * dir;
          if (d.t === 'rest' && ahead > W * 0.75 && ahead < W + 220 && !e.world.nearStop(wx, 70) && ok(wx)) { this.halie = { x: wx - 6, kind: d.kind, met: 0, gift: e.gift }; break find; }
        }
        // where there is nowhere to sit (the salt, open country) she simply stands by the way
        if (!this.halie && (inSalt || this.tries > 2 || (e.gift && this.tries > 1))) { const wx = player.x + dir * W * 0.95; if (!e.world.nearStop(wx, 90) && ok(wx)) this.halie = { x: wx, kind: 'stand', met: 0, gift: e.gift }; }
        if (this.halie) { this.tries = 0; if (e.gift) { weather.set('snow'); weather.timer = 600; } }
      }
    }
    // look up a little when you stop
    const want = this.rest ? (this.rest.halie ? 0 : 12) : player.idle > 5 && !transit.locked && !(this.halie && Math.abs(this.halie.x - player.x) < 30) ? 5 : 0; // with her the view stays level, so the two of you sit clear of the words
    this.lift += (want - this.lift) * (1 - Math.exp(-dt / 1.5));
    // mist pools in open country around dawn
    const open = biome === 'salt' ? 0 : biome === 'farm' || biome === 'forest' ? 1 : biome === 'coast' || biome === 'suburb' || biome === 'bridge' ? 0.6 : 0.2;
    const dawn = st.t > 0.17 && st.t < 0.34 ? 1 : 0;
    this.mist += (dawn * open * (1 - weather.rain) * (1 - weather.snow) - this.mist) * (1 - Math.exp(-dt / 9));
    // other people on foot, and the odd cyclist
    const rate = (ON_FOOT[biome] ?? 0) * (st.sleep > 0.42 ? 0.25 : 1) * (weather.rain > 0.7 ? 0.5 : 1);
    if (this.walkers.length < 2 && rate > 0 && !this.empty && !transit.locked && (this.next -= dt * rate * (1 - this.thin)) < 0) {
      this.next = 56 + Math.random() * 100;
      const r = seeded((Math.random() * 1e9) | 0), cyc = r() < 0.18 && biome !== 'bridge', toward = r() < 0.9;
      const dir = toward ? -player.dir : player.dir, speed = cyc ? 62 : toward ? 19 + r() * 9 : 35 + r() * 5;
      const p = new Player(dir > 0 ? camX - 24 : camX + W + 24, strangerPalette(r), speed);
      this.walkers.push({ p, dir, cyc, greet: r() < 0.3, depth: r() < 0.5 ? -2 : 1, pause: !cyc && r() < 0.2 ? 4 + r() * 6 : 0, at: player.x + (r() * 160 - 80) });
    }
    for (const w of this.walkers) {
      // some stop for a moment, to look at a window or check the time
      if (w.pause > 0 && Math.abs(w.p.x - w.at) < 2) { w.pause -= dt; w.p.update(dt, 0); w.p.dir = w.dir; } else w.p.update(dt, w.dir);
    }
    this.walkers = this.walkers.filter((w) => Math.abs(w.p.x - player.x) < W + 90);
    // dogs and people sheltering react to you
    for (const [c] of play) for (const d of c.dyn) {
      const ox = c.i * CW;
      if (d.t === 'rest') {
        // the epilogue: a figure like her on every bench and at every rail. Each is decided once, while still out of sight
        // (and once she is there she stays; the ones not yet taken are looked at again each time they are out of sight)
        if (!d.ghost && e.ghost != null) { const wx = ox + d.x; d.ghost = (wx > camX + W + 14 || wx < camX - 14) && h01(c.i, Math.round(d.x), 911) < e.ghost; }
      } else if (d.t === 'dog') {
        // dogs are rationed: one about every two and a half minutes, so a story meets three to five of them
        if (d.off) continue;
        if (d.pos === undefined && gone(c.i, d.x0)) { d.off = 1; continue; }
        if (d.pos === undefined) { if (st.time < (this.lastDog ?? -35) + ((this.dogs || 0) < Math.floor((st.time - 30) / 165) ? 15 : 95) || ((this.dogs || 0) >= 5 && this.capped)) { d.off = 1; continue; } this.lastDog = st.time; this.dogs = (this.dogs || 0) + 1; d.pos = d.x0 + d.home; d.vx = 0; }
        const near = player.x > ox + d.x0 - 70 && player.x < ox + d.x1 + 70 && !player.hidden;
        const target = near ? clamp(player.x - ox, d.x0, d.x1) : d.x0 + d.home, dx = target - d.pos;
        // once it has caught up it keeps trotting beside a walker who is still moving, instead of stopping and starting every step
        const pace = near && player.walk && !player.idle && target > d.x0 && target < d.x1;
        d.run = Math.abs(dx) > (d.run ? 0.4 : 3) || pace; if (Math.abs(dx) > 0.01) d.pos += Math.sign(dx) * Math.min(Math.abs(dx), 58 * dt); if (Math.abs(dx) > 2) d.face = Math.sign(dx); else if (pace) d.face = player.dir;
        if (near && !d.seen) { d.seen = 1; this.events.push('woof'); this.fired.push('dog'); } else if (!near) d.seen = 0;
        d.near = near; d.up = near && !d.run && player.idle > 0.6; // paws on the fence when you stop
      } else if (d.t === 'neighbour') {
        const dx = player.x - (ox + d.x); d.look = dx; const close = Math.abs(dx) < 44 && !player.hidden && st.sleep < 0.42;
        if (close && !d.asked) { d.asked = 1; d.hello = this.tryGreet(!d.shy); } else if (Math.abs(dx) > 120) { d.asked = 0; d.hello = false; }
        d.wave = close && d.hello;
        if (d.shut === undefined) d.shut = st.time < 60 || gone(c.i, d.x); // nobody is out on the step in the first minute
        d.out = !d.shut && st.sleep < 0.42 && weather.rain < 0.6;
      } else if (d.t === 'birds') {
        // pigeons on the pavement, sparrows on a fence: they go up as you walk through
        if (!d.b && (st.time < 60 || gone(c.i, d.x))) d.gone = 1;
        if (d.gone) continue;
        if (!d.b) { const r = seeded(d.seed); d.b = Array.from({ length: d.n + (d.small ? 0 : 1) }, () => ({ hx: (r() - 0.5) * 30, hy: d.small ? 0 : r() * 4, x: 0, y: 0, vx: 0, vy: 0, air: 0, ph: r() * 9 })); for (const q of d.b) { q.x = q.hx; q.y = q.hy; } }
        const dx = player.x - (ox + d.x), close = Math.abs(dx) < 20 && !player.hidden && player.walk;
        if (close && !d.up) { d.up = 1; d.t0 = st.time; this.events.push('flutter'); this.fired.push('birds'); for (const q of d.b) { q.air = 1; q.vx = (q.hx - dx * 0.3 > 0 ? 1 : -1) * (14 + Math.random() * 22) + (dx < 0 ? 12 : -12); q.vy = -(16 + Math.random() * 16); } }
        // once they have gone up they do not come back
        if (d.up && !d.gone) { let any = false; for (const q of d.b) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy -= 5 * dt; q.vx *= 1 - 0.3 * dt; if (q.y > -170) any = true; } if (!any) d.gone = 1; }
      } else if (d.t === 'shelter') {
        if (d.shut === undefined) d.shut = st.time < 60 || gone(c.i, d.x);
        const dx = player.x - (ox + d.x), want = Math.abs(dx) < 22 && !player.hidden ? -Math.sign(dx || 1) * 5 : 0;
        d.off = (d.off || 0) + (want - (d.off || 0)) * (1 - Math.exp(-dt / 0.5)); d.look = dx;
      }
    }
  }
  // unlit pixels on the walking layer, behind the street furniture
  drawPlay(s, list, time, weather, px) {
    for (const [c, cx] of list) for (const d of c.dyn) {
      const x = cx + M;
      if (d.t === 'rest' && d.ghost) {
        // she does not turn, or move over, or know you
        drawHalie(s, Math.round(x + d.x - 6), time, { dir: 1, wind: this.wind || 0, scarf: this.scarf, pose: d.kind === 'bench' ? 'seat' : 'back', y: d.kind === 'bench' ? BASE + 5 : BASE + 4 });
      } else if (d.t === 'dog' && d.pos !== undefined) {
        const dx = Math.round(x + d.pos), y = d.y, f = d.face || 1, k = d.run ? (Math.sin(time * 18) > 0 ? 1 : 0) : 0, wag = Math.sin(time * 16) > 0 ? 1 : 0;
        const r = (a, b, w, h, col) => { s.fillStyle = col || d.c; s.fillRect(dx + (f > 0 ? a : -a - w + 1), y + b, w, h); };
        const wh = d.collie ? '#e8e4dc' : null;
        if (d.up) { r(-3, -11, 5, 9); r(-3, -2, 2, 2); r(0, -2, 2, 2); r(0, -15, 5, 5); r(4, -13, 2, 2); r(1, -17, 1, 2); r(3, -17, 1, 2); r(2, -10, 4, 1); r(-5 - wag, -6, 2, 2); if (wh) { r(-1, -10, 2, 6, wh); r(4, -13, 2, 1, wh); } } // up on its hind legs at the fence
        else if (!d.run && d.near) { r(-4, -7, 7, 7); r(1, -12, 5, 5); r(5, -10, 2, 2); r(2, -14, 1, 2); r(4, -14, 1, 2); r(-6 - wag, -5, 2, 2); if (wh) r(1, -7, 2, 5, wh); } // sitting, tail going
        else if (!d.run) { r(-6, -4, 11, 4); r(4, -6, 5, 4); r(-7, -3, 1, 2); if (wh) r(4, -3, 3, 2, wh); } // lying down
        else { r(-6, -9, 12, 5); r(5, -12, 5, 5); r(9, -10, 2, 2); r(6, -14, 1, 2); r(8, -14, 1, 2); r(-6 + k, -4, 2, 4); r(-3 - k, -4, 2, 4); r(2 + k, -4, 2, 4); r(4 - k, -4, 2, 4); r(-8, -11 + k, 2, 4); if (wh) { r(2, -6, 3, 2, wh); r(5, -8, 2, 1, wh); } }
      } else if (d.t === 'neighbour' && d.out) {
        if (!d.npc) d.npc = new Player(0, strangerPalette(seeded(d.seed)));
        d.npc.dir = d.look < 0 ? -1 : 1;
        d.npc.draw(s, Math.round(x + d.x), time, { y: BASE + 4, wave: d.wave });
        if (!d.wave && d.sip) { s.fillStyle = '#e8e0d0'; s.fillRect(Math.round(x + d.x) + d.npc.dir * 3, BASE - 8, 2, 2); } // a mug
      } else if (d.t === 'birds' && d.b && !d.gone) {
        for (const q of d.b) {
          const bx = Math.round(x + d.x + q.x), by = Math.round(d.y + q.y), fd = q.hx > 0 ? 1 : -1;
          const body = d.small ? '#7a5e48' : q.ph > 6 ? '#aab0be' : q.ph > 3 ? '#8e94a4' : '#787e90', wing = d.small ? '#5a4434' : '#5a6072';
          const r = (a, b2, w2, h2, col) => { s.fillStyle = col; s.fillRect(bx + (fd > 0 ? a : -a - w2 + 1), by + b2, w2, h2); };
          if (q.air) { // in the air: body with wings beating
            const fl = Math.sin(time * 20 + q.ph) > 0;
            r(-1, -1, d.small ? 2 : 4, 2, body);
            if (fl) { r(-3, -3, 3, 2, wing); r(1, -3, 3, 2, wing); r(-4, -4, 2, 1, wing); r(3, -4, 2, 1, wing); } else { r(-4, 0, 3, 2, wing); r(2, 0, 3, 2, wing); }
          } else if (d.small) { r(0, -3, 3, 3, body); r(2, -4, 2, 2, body); r(-1, -2, 1, 1, wing); }
          else { const peck = Math.sin(time * 3 + q.ph) > 0.7 ? 1 : 0; r(-2, -4, 5, 3, body); r(-2, -3, 3, 2, wing); r(-3, -3, 1, 1, wing); r(2, -6 + peck * 2, 2, 2, body); r(2, -4 + peck, 1, 1, '#5a8a7a'); r(4, -5 + peck * 2, 1, 1, '#d8a050'); r(0, -1, 1, 1, '#c87a5a'); r(2, -1, 1, 1, '#c87a5a'); }
        }
      } else if (d.t === 'shelter' && !d.shut && weather.rain > 0.25) {
        if (!d.npc) d.npc = new Player(0, strangerPalette(seeded(d.seed)));
        d.npc.dir = d.look < 0 ? -1 : 1;
        d.npc.draw(s, Math.round(x + d.x + (d.off || 0)), time, { y: BASE + 5 });
      }
    }
  }
  drawBack(s, camX, time, cov, player) {
    if (this.halie) {
      const h = this.halie, near = Math.abs(player.x - h.x), withHer = !!(this.rest && this.rest.halie);
      // she moves over a little as you come up to the bench
      this.shift += ((h.kind === 'bench' && !h.met && near < 46 && !withHer ? -3 : withHer && h.kind === 'bench' ? -2 : 0) - this.shift) * 0.06;
      drawHalie(s, Math.round(h.x - camX + this.shift), time, {
        dir: player.x < h.x ? -1 : 1, wind: this.wind || 0, scarf: this.scarf, busy: withHer, speaking: this.speaking,
        snow: !withHer && (this.snowing || 0) > 0.2 && near > 30,
        pose: h.kind === 'bench' ? 'seat' : h.kind === 'lean' && (withHer || near > 40) ? 'back' : 'stand', y: h.kind === 'stand' ? FEET : h.kind === 'bench' ? BASE + 5 : BASE + 4,
      });
    }
    for (const w of this.walkers) if (!w.cyc && w.depth < 0) this.person(s, w, camX, time, cov, player);
  }
  drawFront(s, camX, time, cov, player) {
    for (const w of this.walkers) {
      if (w.cyc) { const x = Math.round(w.p.x - camX); bike((a, b, c, d, col) => { s.fillStyle = col; s.fillRect(a, b, c, d); }, x, KERB + 6, w.dir); w.p.walk = 0; w.p.draw(s, x - w.dir * 2, time, { seated: 1, y: KERB + 2, hood: cov.rain || cov.hood }); }
      else if (w.depth >= 0) this.person(s, w, camX, time, cov, player);
    }
  }
  person(s, w, camX, time, cov, player) {
    const near = Math.abs(w.p.x - player.x) < 34 && !player.hidden; if (near && !w.asked) { w.asked = 1; w.hello = this.tryGreet(w.greet); }
    w.p.draw(s, Math.round(w.p.x - camX), time, { y: FEET + w.depth, rain: cov.rain, hood: cov.hood, wave: w.hello && near });
  }
  lights(camX, L, glow, pool) {
    if (this.halie && L > 0.1) { glow(this.halie.x, BASE - 8, 16, '#b8d0f0', 0.45); pool(this.halie.x, FEET + 1, 26, '#b8d0f0', 0.3); }
    if (L > 0.1) for (const w of this.walkers) if (w.cyc) { glow(w.p.x + w.dir * 12, KERB - 2, 12, '#fff0c0', 0.6); pool(w.p.x + w.dir * 20, KERB + 5, 30, '#fff0c0', 0.4); }
  }
}
