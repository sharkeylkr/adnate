// Scratch canvases and the light pass: ambient tinting, bloom, glow sprites, wet reflections.
import { H, BASE, css, rgb, mk } from './palette.js';

export class Fx {
  constructor() { this.sprites = new Map(); this.W = 0; }
  resize(W) {
    this.W = W;
    [this.S, this.Sx] = mk(W, H);   // albedo of the layer being composited
    [this.T, this.Tx] = mk(W, H);   // ambient colour masked to S
    [this.L, this.Lx] = mk(W, H);   // emissive of the current layer
    [this.E, this.Ex] = mk(W, H);   // all visible emissive, for bloom
    [this.b2, this.b2x] = mk(W >> 1, H >> 1);
    [this.b4, this.b4x] = mk(W >> 2, H >> 2);
    [this.b8, this.b8x] = mk(W >> 3, H >> 3);
    for (const x of [this.b2x, this.b4x, this.b8x]) x.imageSmoothingEnabled = true;
    const [v, vx] = mk(W, H);
    const g = vx.createRadialGradient(W / 2, H * 0.55, H * 0.45, W / 2, H * 0.55, W * 0.62);
    g.addColorStop(0, 'rgba(4,6,20,0)'); g.addColorStop(1, 'rgba(4,6,20,0.5)');
    vx.fillStyle = g; vx.fillRect(0, 0, W, H);
    this.vig = v;
  }
  // draw() paints unlit pixels; they are multiplied by the ambient colour and faded into fog
  composite(main, draw, amb, fogCol, fogA) {
    const { S, Sx, T, Tx, W } = this;
    Sx.globalCompositeOperation = 'source-over'; Sx.globalAlpha = 1;
    Sx.clearRect(0, 0, W, H);
    draw(Sx);
    Tx.globalCompositeOperation = 'copy'; Tx.fillStyle = css(amb); Tx.fillRect(0, 0, W, H);
    Tx.globalCompositeOperation = 'destination-in'; Tx.drawImage(S, 0, 0);
    Sx.globalCompositeOperation = 'multiply'; Sx.drawImage(T, 0, 0);
    if (fogA > 0.004) { Sx.globalCompositeOperation = 'source-atop'; Sx.globalAlpha = Math.min(1, fogA); Sx.fillStyle = css(fogCol); Sx.fillRect(0, 0, W, H); Sx.globalAlpha = 1; }
    Sx.globalCompositeOperation = 'source-over';
    main.drawImage(S, 0, 0);
    // anything solid in this layer hides the lights behind it
    this.Ex.globalCompositeOperation = 'destination-out'; this.Ex.drawImage(S, 0, 0); this.Ex.globalCompositeOperation = 'source-over';
  }
  // draw() paints lit pixels; they go to the screen and into the bloom buffer
  emit(main, draw) {
    const { L, Lx, W } = this;
    Lx.clearRect(0, 0, W, H);
    draw(Lx);
    main.drawImage(L, 0, 0);
    this.Ex.drawImage(L, 0, 0);
  }
  begin() { this.Ex.clearRect(0, 0, this.W, H); }
  bloom(main, strength, wide) {
    const { W, E, b2, b2x, b4, b4x, b8, b8x } = this;
    b2x.clearRect(0, 0, W, H); b2x.drawImage(E, 0, 0, W >> 1, H >> 1);
    b4x.clearRect(0, 0, W, H); b4x.drawImage(b2, 0, 0, W >> 2, H >> 2);
    b8x.clearRect(0, 0, W, H); b8x.drawImage(b4, 0, 0, W >> 3, H >> 3);
    main.save();
    main.imageSmoothingEnabled = true; main.globalCompositeOperation = 'lighter';
    main.globalAlpha = Math.min(1, strength); main.drawImage(b4, 0, 0, W, H);
    if (wide > 0.01) { main.globalAlpha = Math.min(1, wide); main.drawImage(b8, 0, 0, W, H); }
    main.restore(); main.imageSmoothingEnabled = false;
  }
  sprite(col) {
    let s = this.sprites.get(col);
    if (!s) {
      const [c, x] = mk(64, 64), k = rgb(col);
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, css(k, 0.5)); g.addColorStop(0.25, css(k, 0.26)); g.addColorStop(0.6, css(k, 0.08)); g.addColorStop(1, css(k, 0));
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      this.sprites.set(col, (s = c));
    }
    return s;
  }
  glow(main, x, y, r, col, a) {
    if (a <= 0.01 || x < -r || x > this.W + r) return;
    main.globalAlpha = Math.min(1, a);
    main.drawImage(this.sprite(col), x - r, y - r, r * 2, r * 2);
  }
  pool(main, x, y, w, col, a) {
    if (a <= 0.01 || x < -w || x > this.W + w) return;
    main.globalAlpha = Math.min(1, a);
    main.drawImage(this.sprite(col), x - w / 2, y - 7, w, 16);
  }
  // mirror what is above the ground line onto wet ground, with a little ripple
  reflect(main, canvas, time, aPave, aRoad) {
    if (aPave < 0.01 && aRoad < 0.01) return;
    for (let y = BASE + 1; y < H; y++) {
      const d = y - BASE, src = Math.round(BASE - 1 - d * 2.1);
      if (src < 0) break;
      const off = Math.round(Math.sin(time * 2.2 + y * 1.7) * (d > 12 ? 1.2 : 0.6));
      main.globalAlpha = Math.min(0.8, (d > 12 ? aRoad : aPave) * (1 - d / 60));
      main.drawImage(canvas, 0, src, this.W, 1, off, y, this.W, 1);
    }
    main.globalAlpha = 1;
  }
}
