// Colour helpers, time-of-day ramps and a tiny 3x5 pixel font.
import { clamp, lerp, smooth } from './rng.js';

export const H = 180;        // internal height in pixels
export const BASE = 148;     // building base line
export const KERB = 160;     // pavement/road boundary
export const FEET = 157;     // where the walker's feet are

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
export const css = (c, a) => a === undefined
  ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
  : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const shCache = new Map();
// shade a hex colour: f<1 darkens, f>1 lightens
export function sh(hex, f) {
  const k = hex + f;
  let v = shCache.get(k);
  if (!v) {
    const c = rgb(hex);
    v = f <= 1 ? css([c[0] * f, c[1] * f, c[2] * f])
      : css(mix(c, [255, 255, 255], f - 1));
    shCache.set(k, v);
  }
  return v;
}

// --- time of day: t in [0,1), 0 = midnight, .25 sunrise, .5 noon, .75 sunset
const K = (t, top, mid, hor, amb, cl) => ({ t, top: rgb(top), mid: rgb(mid), hor: rgb(hor), amb: rgb(amb), cl: cl.map(rgb) });
// cloud ramps run shadow -> highlight
const CN = ['#161e3c', '#1e2848', '#283458', '#34426a'], CD = ['#9cb0cc', '#c2d2e6', '#e2eaf4', '#fbfcff'];
const KEYS = [
  K(0.00, '#060a1c', '#0d1632', '#1c2b50', '#56639e', CN),
  K(0.19, '#060a1c', '#0d1632', '#1c2b50', '#56639e', CN),
  K(0.245, '#3a4a78', '#b07c94', '#ffbe94', '#c8a0b0', ['#6a6890', '#b08098', '#f0a890', '#ffd8b0']),
  K(0.31, '#4f90d0', '#86b8e2', '#cfe8f4', '#fff6e8', CD),
  K(0.67, '#4f90d0', '#86b8e2', '#cfe8f4', '#fff6e8', CD),
  K(0.735, '#34488a', '#b06890', '#ffa860', '#f0ac8c', ['#5a4878', '#c05a70', '#ff8c5c', '#ffd68a']),
  K(0.775, '#242c62', '#864a8a', '#f0786a', '#9a80a8', ['#40386a', '#8a4c78', '#e06c70', '#ffa080']),
  K(0.815, '#0e1640', '#252f6c', '#5a4c84', '#5c64a0', ['#232a58', '#343866', '#4e4878', '#7a5c88']),
  K(0.87, '#060a1c', '#0d1632', '#1c2b50', '#56639e', CN),
  K(1.00, '#060a1c', '#0d1632', '#1c2b50', '#56639e', CN),
];

export function timeColors(t, wx) {
  let i = 0;
  while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const f = clamp((t - a.t) / (b.t - a.t));
  let top = mix(a.top, b.top, f), mid = mix(a.mid, b.mid, f), hor = mix(a.hor, b.hor, f), amb = mix(a.amb, b.amb, f);
  let cl = a.cl.map((c, i) => mix(c, b.cl[i], f));
  // overcast pulls the sky toward a soft grey of the same brightness
  const o = clamp(wx.cloud * 0.85 + wx.fog * 0.5);
  if (o > 0) {
    const grey = (c) => { const l = c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2; return [l * 0.78 + 8, l * 0.84 + 10, l * 0.95 + 16]; };
    const gm = grey(mix(mid, hor, 0.5));
    top = mix(top, mix(grey(top), gm, 0.5), o);
    mid = mix(mid, gm, o);
    hor = mix(hor, mix(grey(hor), gm, 0.4), o);
    amb = mix(amb, [amb[0] * 0.74, amb[1] * 0.8, amb[2] * 0.9], o);
    cl = cl.map((c, i) => mix(c, grey(c).map((v) => v * (0.72 + i * 0.07)), o));
  }
  if (wx.cover > 0) amb = mix(amb, [amb[0] * 1.08 + 6, amb[1] * 1.08 + 8, amb[2] * 1.1 + 14], wx.cover * 0.6);
  return { top, mid, hor, cl, amb: amb.map((v) => Math.min(255, v)) };
}

// 0 by day, 1 at night; gloomy weather switches lights on early
export function lightLevel(t, wx) {
  const night = t < 0.5 ? 1 - smooth(0.235, 0.3, t) : smooth(0.705, 0.8, t);
  return clamp(Math.max(night, 0.62 * clamp(wx.cloud * 0.8 + wx.fog * 0.6 + wx.rain * 0.3)));
}
// how many people have gone to bed: 0 in the evening, peaks around 3am
export function sleepiness(t) {
  if (t > 0.5) return smooth(0.88, 1.0, t) * 0.5;
  return 0.5 + 0.3 * smooth(0, 0.1, t) - 0.8 * smooth(0.2, 0.27, t);
}
export const starLevel = (t) => (t < 0.5 ? 1 - smooth(0.2, 0.25, t) : smooth(0.78, 0.86, t));

// --- 3x5 font
const F = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110',
  E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101',
  I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100',
  Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111',
  0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100110101010', 7: '111001010010010',
  8: '010101010101010', 9: '010101011001110', '-': '000000111000000', '.': '000000000000010', "'": '010010000000000',
  '>': '100010001010100', '<': '001010100010001', '!': '010010010000010', '&': '010101010101011',
};
export const textW = (s) => s.length * 4 - 1;
export function text(ctx, s, x, y, col) {
  ctx.fillStyle = col;
  for (let i = 0; i < s.length; i++) {
    const g = F[s[i]];
    if (g) for (let k = 0; k < 15; k++) if (g[k] === '1') ctx.fillRect(x + i * 4 + (k % 3), y + ((k / 3) | 0), 1, 1);
  }
}

export function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  return [c, x];
}
