// Ambient sound made from filtered noise and a couple of oscillators. No audio files.
export class Sound {
  constructor() { this.on = false; this.ctx = null; this.clack = 0; this.chirp = 0; this.crackle = 0; this.sw = 0; }
  toggle() {
    if (!this.ctx) { try { this.init(); } catch (e) { return false; } }
    this.unmute();
    this.on = !this.on;
    if (this.on) this.ctx.resume();
    this.master.gain.setTargetAtTime(this.on ? 0.9 : 0, this.ctx.currentTime, 0.3);
    return this.on;
  }
  // iOS silences Web Audio when the ringer switch is off, unless the page is also playing
  // ordinary media. A looping silent clip (and the audio session hint) keeps sound on.
  unmute() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ }
    if (!this.keep) {
      const n = 8000, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
      const a = (this.keep = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))));
      a.loop = true; a.setAttribute('playsinline', ''); a.preload = 'auto';
    }
    try { if (this.on) this.keep.pause(); else { const p = this.keep.play(); if (p) p.catch(() => {}); } } catch (e) { /* ignore */ }
  }
  init() {
    const AC = window.AudioContext || window.webkitAudioContext, c = (this.ctx = new AC());
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.buf = buf;
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    const noise = (type, f, q) => {
      const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4;
      const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 0.7;
      const g = c.createGain(); g.gain.value = 0;
      s.connect(fl); fl.connect(g); g.connect(this.master); s.start();
      return { g, fl };
    };
    // rain: the original hiss and body, with a little of a softer bed and loops of individual drops landing
    this.hiss = noise('highpass', 1800); this.rainLow = noise('lowpass', 500); // the original rain: two thirds of the mix
    this.rain = noise('bandpass', 1500, 0.35);                                  // the newer layers below make up the other third
    const ticks = (secs, count, lo, hi) => {
      const n = (c.sampleRate * secs) | 0, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let k = 0; k < count; k++) {
        const at = (Math.random() * (n - c.sampleRate * hi - 1)) | 0, L = (c.sampleRate * (lo + Math.random() * (hi - lo))) | 0, amp = 0.25 + Math.random() ** 2 * 0.75;
        for (let i = 0; i < L; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.exp((-5 * i) / L);
      }
      return b;
    };
    const loop = (b, type, f, q) => {
      const s = c.createBufferSource(); s.buffer = b; s.loop = true;
      const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.master); s.start();
      return { g, fl };
    };
    this.patter = loop(ticks(5, 900, 0.003, 0.011), 'bandpass', 4200, 0.6);   // drops on the street
    this.patterLo = loop(ticks(5, 260, 0.006, 0.02), 'bandpass', 1900, 0.8);  // heavier ones, nearer
    this.taps = loop(ticks(4, 90, 0.012, 0.03), 'bandpass', 640, 1.1);        // on the umbrella, or a vehicle roof
    this.wind = noise('bandpass', 380, 0.9); this.sea = noise('lowpass', 650);
    this.murmur = noise('bandpass', 420, 1.4); this.rumble = noise('lowpass', 160);
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 52;
    const of = c.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 170;
    const og = c.createGain(); og.gain.value = 0; o.connect(of); of.connect(og); og.connect(this.master); o.start();
    this.eng = { o, g: og };
    // music heard through walls: everything goes through one muffling filter
    this.mf = c.createBiquadFilter(); this.mf.type = 'lowpass'; this.mf.frequency.value = 600; this.mf.Q.value = 0.8;
    this.mg = c.createGain(); this.mg.gain.value = 0; this.mf.connect(this.mg); this.mg.connect(this.master);
    const ws = c.createWaveShaper(), curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 4); } ws.curve = curve;
    const dl = c.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 1700; const dg = c.createGain(); dg.gain.value = 0.35;
    this.dist = c.createGain(); this.dist.connect(ws); ws.connect(dl); dl.connect(dg); dg.connect(this.mf);
    const h = c.createOscillator(); h.type = 'triangle'; h.frequency.value = 100; const hg = c.createGain(); hg.gain.value = 0; h.connect(hg); hg.connect(this.master); h.start(); this.humG = hg;
  }
  burst(freq, type, vol, dur, q = 1, att = 0.008) {
    if (!this.on) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(); s.buffer = this.buf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0006, t + att + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 1.5, att + dur + 0.05);
  }
  tone(freq, vol, dur) {
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  // quiet, rounded footfalls; each surface has its own colour
  step(surface) {
    const v = 0.85 + Math.random() * 0.3, f = 0.9 + Math.random() * 0.2;
    if (surface === 'snow') { this.burst(380 * f, 'lowpass', 0.05 * v, 0.16, 0.7, 0.03); this.burst(2400 * f, 'bandpass', 0.008 * v, 0.1, 0.8, 0.04); }
    else if (surface === 'grass') { this.burst(240 * f, 'lowpass', 0.035 * v, 0.1, 0.7, 0.02); this.burst(3000 * f, 'bandpass', 0.006 * v, 0.09, 0.5, 0.03); }
    else if (surface === 'leaves') { this.burst(200 * f, 'lowpass', 0.035 * v, 0.1, 0.7, 0.02); this.burst(4200 * f, 'bandpass', 0.011 * v, 0.07, 0.6, 0.015); }
    else if (surface === 'salt') { this.burst(340 * f, 'lowpass', 0.03 * v, 0.09, 0.7, 0.02); this.burst(3400 * f, 'bandpass', 0.012 * v, 0.05, 0.9, 0.012); }
    else if (surface === 'grit') { this.burst(300 * f, 'lowpass', 0.03 * v, 0.08, 0.7, 0.015); this.burst(1900 * f, 'bandpass', 0.009 * v, 0.06, 0.7, 0.015); }
    else if (surface === 'wet') { this.burst(280 * f, 'lowpass', 0.035 * v, 0.08, 0.7, 0.015); this.burst(2600 * f, 'bandpass', 0.009 * v, 0.12, 0.6, 0.03); }
    else { this.burst(300 * f, 'lowpass', 0.04 * v, 0.07, 0.8, 0.012); this.burst(950 * f, 'bandpass', 0.007 * v, 0.04, 1, 0.01); }
  }
  // ---- venue music. Small generative sequencers, one playing at a time.
  mnote(midi, t, dur, vol, type = 'triangle', att = 0.005, dest = this.mf) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0008, t + att + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + att + dur + 0.05);
  }
  mnoise(t, freq, type, vol, dur) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.buf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    s.connect(f); f.connect(g); g.connect(this.mf); s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  mkick(t, vol, f0 = 140) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.26);
    o.connect(g); g.connect(this.mf); o.start(t); o.stop(t + 0.3);
  }
  mstart(m) {
    let sd = (m.id * 2654435761) >>> 0;
    const r = (this.mr = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296));
    const st = m.style, S = (this.ms = { style: st, step: 0, next: this.ctx.currentTime + 0.06, mel: 4, door: 8 + r() * 10 });
    if (st === 'jazz') { S.bpm = 104 + r() * 36; S.key = 41 + ((r() * 7) | 0); S.prog = [[2, [0, 3, 7, 10]], [7, [0, 4, 7, 10]], [0, [0, 4, 7, 11]], [9, [0, 4, 7, 10]]]; S.div = 2; S.vol = 0.55; S.cut = [480, 1700]; }
    else if (st === 'rock') { S.bpm = 124 + r() * 26; S.key = 40 + ((r() * 6) | 0); S.prog = [[0, 0, 10, 5], [0, 5, 7, 5], [0, 3, 10, 5]][(r() * 3) | 0]; S.div = 4; S.vol = 0.36; S.cut = [380, 1500]; }
    else if (st === 'country') { S.bpm = 98 + r() * 18; S.key = 43 + ((r() * 6) | 0); S.prog = [0, 0, 5, 0, 7, 7, 0, 0]; S.div = 2; S.vol = 0.62; S.cut = [520, 2200]; }
    else if (st === 'rave') { S.bpm = 132 + r() * 8; S.key = 33 + ((r() * 5) | 0); S.div = 4; S.vol = 0.42; S.cut = [120, 230]; S.pat = [0, 0, 3, 0, 0, 7, 0, 3].map((v) => (r() < 0.3 ? v + 12 : v)); }
    else if (st === 'piano') { S.bpm = 70 + r() * 18; S.key = 60 + ((r() * 3) | 0) * 2 - 2; S.div = 2; S.vol = 0.8; S.cut = [700, 2800]; S.pos = 0; S.wait = 2; S.phr = this.phrase(r); }
    else { S.bpm = 64 + r() * 14; S.key = 50 + ((r() * 5) | 0); S.div = 2; S.vol = 0.85; S.cut = [700, 2600]; }
  }
  // a short stepwise tune, the sort a child practises
  phrase(r) { const p = [((r() * 5) | 0)]; for (let i = 1; i < 8; i++) p.push(Math.max(0, Math.min(9, p[i - 1] + [-2, -1, -1, 1, 1, 2, 0][(r() * 7) | 0]))); p[7] = [0, 2, 4, 7][(r() * 4) | 0]; return p; }
  mseq(S, t) {
    const r = this.mr, k = S.key, i = S.step, beat = 60 / S.bpm;
    if (S.style === 'jazz') {
      const [root, ch] = S.prog[((i / 8) | 0) % 4], nx = S.prog[(((i / 8) | 0) + 1) % 4][0], b = (i >> 1) & 3, on = !(i & 1);
      if (on) {
        const n = b === 0 ? 0 : b === 1 ? ch[1] : b === 2 ? ch[2] : nx - root + (r() < 0.5 ? 1 : -1);
        this.mnote(k + root + n - (root + n > 9 ? 12 : 0), t, beat * 0.85, 0.2, 'triangle', 0.012);
        this.mnoise(t, 7000, 'highpass', b & 1 ? 0.05 : 0.035, 0.09);
      } else if (b & 1) this.mnoise(t, 7000, 'highpass', 0.025, 0.05);
      if (r() < (on ? 0.1 : 0.26)) for (const n of [ch[1], ch[3], 14]) this.mnote(k + 12 + root + n, t, 0.3, 0.03, 'sine', 0.01);
      if (i % 16 === 0) S.phrase = r() < 0.55;
      if (S.phrase && r() < 0.42) { const sc = [0, 2, ch[1], 5, 7, 9, ch[3], 12, 14]; S.mel = Math.max(0, Math.min(8, S.mel + ((r() * 5) | 0) - 2)); this.mnote(k + 24 + root + sc[S.mel], t, 0.2 + r() * 0.3, 0.04, 'triangle', 0.02); }
    } else if (S.style === 'rock') {
      const s = i & 15, root = S.prog[((i / 16) | 0) % 4];
      if (s === 0 || s === 8 || (s === 10 && r() < 0.5)) this.mkick(t, 0.36);
      if (s === 4 || s === 12) { this.mnoise(t, 1800, 'bandpass', 0.22, 0.13); this.mnote(k + 24, t, 0.08, 0.06, 'triangle'); }
      if (!(s & 1)) this.mnoise(t, 8000, 'highpass', 0.03, 0.04);
      if (!(s & 1)) { const long = s === 0 || (s === 6 && r() < 0.4), d = long ? beat * 0.9 : 0.09; for (const n of [0, 7, 12]) this.mnote(k + 12 + root + n, t, d, 0.2, 'sawtooth', 0.004, this.dist); this.mnote(k + root, t, d + 0.05, 0.16, 'triangle'); }
    } else if (S.style === 'country') {
      const s = i & 7, root = S.prog[((i / 8) | 0) % 8], tones = [0, 4, 7, 12, 16];
      if (s === 0) this.mnote(k + root - 12, t, beat * 0.8, 0.22, 'triangle', 0.01);
      if (s === 4) this.mnote(k + root - 5, t, beat * 0.8, 0.2, 'triangle', 0.01);
      if (s === 2 || s === 6) [0, 4, 7, 12].forEach((n, j) => this.mnote(k + 12 + root + n, t + j * 0.012, 0.22, 0.03, 'triangle', 0.003));
      if (r() < 0.62) this.mnote(k + 24 + root + tones[(i * 2 + ((r() * 2) | 0)) % 5], t, 0.16, 0.035, 'square', 0.002);
      if (s === 0 && r() < 0.3) this.mnote(k + 36 + root + tones[(r() * 3) | 0], t, beat * 1.6, 0.012, 'sawtooth', 0.08);
    } else if (S.style === 'rave') {
      const s = i & 15, bar = (i >> 4) & 15, drop = bar === 7 || bar === 15;
      if (!(s & 3) && !drop) this.mkick(t, 0.9, 160);
      if ((s & 3) === 2) this.mnote(k + S.pat[(i >> 2) & 7], t, 0.13, 0.5, 'sawtooth', 0.004);
      if (s === 4 || s === 12) this.mnoise(t, 1500, 'bandpass', 0.12, 0.1);
      if (drop && !(s & 1)) this.mnote(k + 24 + S.pat[s >> 1], t, 0.1, 0.12, 'square');
    } else if (S.style === 'piano') { // someone practising: slow, a little uneven, sometimes going back over a bar
      const sc = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
      if (S.wait > 0) { S.wait--; return; }
      const n = sc[S.phr[S.pos]], late = (r() - 0.3) * 0.05;
      this.mnote(k + n, t + Math.max(0, late), 1.1, 0.1, 'triangle', 0.004); this.mnote(k + n + 12, t + Math.max(0, late), 0.4, 0.015, 'sine', 0.004);
      if (S.pos === 0) this.mnote(k - 12 + sc[S.phr[7]], t, 1.8, 0.05, 'sine', 0.01);
      S.pos++;
      if (S.pos < 8 && S.pos > 2 && r() < 0.1) { S.pos -= 2; S.wait = 2; } // a wrong turn; try that bit again
      if (S.pos >= 8) { S.pos = 0; S.wait = 3 + ((r() * 3) | 0); if (r() < 0.4) S.phr = this.phrase(r); }
    } else { // koto: sparse plucked pentatonic
      const sc = [0, 1, 5, 7, 8, 12, 13, 17, 19];
      if (r() < 0.42) { S.mel = Math.max(0, Math.min(8, S.mel + ((r() * 5) | 0) - 2)); if (r() < 0.25) this.mnote(k + sc[Math.max(0, S.mel - 1)], t - 0.06, 0.3, 0.04, 'triangle', 0.002); this.mnote(k + sc[S.mel], t, 1.3, 0.085, 'triangle', 0.002); this.mnote(k + 12 + sc[S.mel], t, 0.5, 0.02, 'sine', 0.002); }
      if (i % 16 === 0) this.mnote(k - 12, t, beat * 6, 0.05, 'sine', 0.05);
    }
  }
  music(dt, m) {
    const t = this.ctx.currentTime;
    if (!m || m.level < 0.02) { this.mg.gain.setTargetAtTime(0, t, 0.4); if (this.ms && (this.mquiet = (this.mquiet || 0) + dt) > 3) this.ms = null; return; }
    this.mquiet = 0;
    if (!this.ms || this.mid !== m.id) { this.mid = m.id; this.mstart(m); }
    const S = this.ms; let open = 0;
    if (S.style === 'rave') { S.door -= dt; if (S.door < 0) S.door = 14 + Math.random() * 16; if (S.door < 1.8) open = 1; } // someone opens the door
    this.mg.gain.setTargetAtTime(m.level * S.vol, t, 0.35);
    this.mf.frequency.setTargetAtTime(S.cut[0] + (S.cut[1] - S.cut[0]) * m.level * m.level + open * 900, t, 0.25);
    if (S.next < t - 0.4) S.next = t + 0.05;
    const beat = 60 / S.bpm;
    while (S.next < t + 0.2) {
      this.mseq(S, S.next);
      const swing = S.style === 'jazz' ? (S.step & 1 ? 0.76 : 1.24) : 1;
      S.next += (beat / S.div) * swing; S.step++;
    }
  }
  // p: rain, wind, cover, engine, etype, inside, bar, sea, crickets, fire, car
  hushAll() { if (this.ctx && this.master) { this.wasOn = this.on; this.on = false; this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 1.6); } }
  wake() { if (this.wasOn && this.ctx && this.master) { this.on = true; this.master.gain.setTargetAtTime(0.9, this.ctx.currentTime, 1.2); } this.wasOn = false; }
  update(dt, p) {
    if (!this.on) return;
    const t = this.ctx.currentTime, set = (n, v, k = 0.4) => n.gain.setTargetAtTime(Number.isFinite(v) ? v : 0, t, k);
    const muf = p.inside ? 0.5 : 1;
    this.music(dt, p.music);
    set(this.hiss.g, p.rain * 0.057 * muf); set(this.rainLow.g, p.rain * 0.107 + (p.inside ? p.rain * 0.067 : 0));
    set(this.rain.g, p.rain * 0.015 * muf);
    set(this.patter.g, Math.min(1, p.rain * 1.4) * 0.053 * muf); set(this.patterLo.g, p.rain * p.rain * 0.067 * muf);
    set(this.taps.g, p.rain * (p.inside || p.canopy ? 0.067 : 0)); this.taps.fl.frequency.setTargetAtTime(p.inside ? 330 : 640, t, 0.3);
    this.sw += dt;
    set(this.wind.g, (0.02 + Math.abs(p.wind) * 0.05 + p.cover * 0.015) * muf); this.wind.fl.frequency.setTargetAtTime(300 + Math.abs(p.wind) * 260 + Math.sin(this.sw * 0.4) * 60, t, 0.5);
    set(this.sea.g, p.sea * (0.07 + 0.06 * Math.sin(this.sw * 0.7) + 0.03 * Math.sin(this.sw * 0.31)), 0.6);
    set(this.murmur.g, p.bar * (0.07 + 0.03 * Math.sin(this.sw * 3.1) * Math.sin(this.sw * 1.3)), 0.2);
    const e = Math.max(p.engine, p.car * 0.5);
    set(this.eng.g, p.etype === 'bike' ? 0 : e * (p.etype === 'tram' ? 0.05 : 0.11), 0.2); this.eng.o.frequency.setTargetAtTime((p.etype === 'tram' ? 90 : 46) + e * 30, t, 0.3);
    set(this.rumble.g, e * 0.3, 0.2);
    set(this.humG, (p.hum || 0) * 0.022, 0.5);
    // inside a vehicle: sparse cabin sounds, and the odd bell or chime
    for (const ev of p.events || []) {
      if (ev === 'doors') this.burst(3200, 'highpass', 0.035, 0.45, 0.7, 0.06);
      else if (ev === 'depart') { if (p.etype === 'tram') { this.tone(1568, 0.03, 0.5); setTimeout(() => this.on && this.tone(1568, 0.026, 0.6), 260); } else if (p.etype === 'train') { this.tone(311, 0.03, 0.8); this.tone(370, 0.024, 0.8); } }
      else if (ev === 'arrive') { if (p.etype === 'bus') { this.tone(1319, 0.03, 0.7); this.ticks = 7; this.tick = 1.2; } else { this.tone(880, 0.022, 0.5); setTimeout(() => this.on && this.tone(698, 0.022, 0.7), 420); } }
    }
    for (const ev of p.events || []) if (ev === 'flutter') { for (let k = 0; k < 5; k++) setTimeout(() => this.burst(1800 + Math.random() * 1400, 'bandpass', 0.028, 0.05, 1.2, 0.006), k * 55 + Math.random() * 20); } else if (ev === 'door' || ev === 'door-bar') { this.burst(300, 'lowpass', 0.05, 0.12, 0.8, 0.02); if (ev === 'door') this.tone(1760, 0.012, 0.5); }
    for (const ev of p.events || []) if (ev === 'woof') { this.burst(520, 'bandpass', 0.07, 0.09, 2.5, 0.01); this.tone(190, 0.03, 0.1); setTimeout(() => { if (this.on) { this.burst(480, 'bandpass', 0.06, 0.08, 2.5, 0.01); this.tone(180, 0.025, 0.1); } }, 260); }
    // dawn chorus
    if (p.birds > 0.05 && (this.bird = (this.bird ?? 2) - dt * p.birds) < 0) {
      this.bird = 0.5 + Math.random() * 2.4; const f0 = 2600 + Math.random() * 1800, n = 2 + ((Math.random() * 4) | 0), c = this.ctx;
      for (let i = 0; i < n; i++) { const t0 = c.currentTime + i * (0.09 + Math.random() * 0.05), o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0 * (1 + (i % 2) * 0.12), t0); o.frequency.exponentialRampToValueAtTime(f0 * (0.9 + Math.random() * 0.5), t0 + 0.07); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.012 * p.birds, t0 + 0.01); g.gain.linearRampToValueAtTime(0, t0 + 0.08); o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 0.1); }
    }
    if (p.inside) {
      if ((this.rattle = (this.rattle ?? 3) - dt * (0.4 + p.engine)) < 0) { this.rattle = 3 + Math.random() * 6; const n = 2 + ((Math.random() * 3) | 0); for (let k = 0; k < n; k++) setTimeout(() => this.burst(2200 + Math.random() * 1500, 'bandpass', 0.012, 0.03, 3), k * (50 + Math.random() * 40)); }
      if ((this.creak = (this.creak ?? 6) - dt) < 0) { this.creak = 7 + Math.random() * 10; this.burst(420 + Math.random() * 200, 'bandpass', 0.014, 0.25, 6, 0.08); }
      if (this.ticks > 0 && (this.tick -= dt) < 0) { this.tick = 0.38; this.ticks--; this.burst(this.ticks & 1 ? 1900 : 1500, 'bandpass', 0.02, 0.02, 4); }
    } else this.ticks = 0;
    if (p.etype === 'train' && p.engine > 0.3 && (this.clack -= dt) < 0) { this.clack = 0.62; this.burst(160, 'lowpass', 0.3 * p.engine, 0.07); setTimeout(() => this.burst(150, 'lowpass', 0.24 * p.engine, 0.07), 110); }
    if (p.etype === 'bike' && p.engine > 0.3 && (this.clack -= dt) < 0) { this.clack = 0.16; this.burst(5000, 'highpass', 0.012, 0.02); }
    if (p.crickets > 0.05 && (this.chirp -= dt) < 0) { this.chirp = 0.5 + Math.random() * 1.4; const f = 3900 + Math.random() * 700; for (let k = 0; k < 3; k++) setTimeout(() => this.on && this.tone(f, 0.012 * p.crickets, 0.035), k * 55); }
    if (p.chime > 0.1 && (this.ching = (this.ching ?? 1) - dt * (0.25 + Math.abs(p.wind) * 2.4)) < 0) { this.ching = 1.2 + Math.random() * 3.2; const f = [659, 740, 880, 988][(Math.random() * 4) | 0]; this.tone(f, 0.012 * p.chime, 1.1); if (Math.random() < 0.3) setTimeout(() => this.on && this.tone(f * 1.5, 0.005 * p.chime, 0.8), 160); }
    if (p.fire > 0.05 && (this.crackle -= dt) < 0) { this.crackle = 0.05 + Math.random() * 0.3; this.burst(1500 + Math.random() * 3000, 'bandpass', 0.07 * p.fire, 0.03, 2); }
  }
}
