// Adnate: loop, input and the frame pipeline.
import { H, BASE, FEET, css, mix, mk, timeColors, lightLevel, sleepiness, text } from './palette.js';
import { strSeed, clamp, h01 } from './rng.js';
import { World, P_FAR, P_MID, P_FG, winTurn } from './world.js';
import { CW, M } from './structures.js';
import { Fx } from './lights.js';
import { Sky } from './sky.js';
import { Weather } from './weather.js';
import { Player } from './player.js';
import { Transit } from './vehicles.js';
import { Sound } from './audio.js';
import { Life } from './life.js';
import { meeting, MEETINGS } from './halie.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c'), ctx = canvas.getContext('2d');
const q = new URLSearchParams(window.ADNATE_Q ?? location.search); // a test copy of the page can set its own options
const A = ['quiet', 'amber', 'misty', 'late', 'slow', 'paper', 'velvet', 'distant', 'woollen', 'silver', 'hazel', 'drowsy', 'lantern', 'winter', 'harbour', 'little'];
const N = ['street', 'window', 'harbour', 'station', 'field', 'tram', 'lamp', 'river', 'orchard', 'rooftop', 'bridge', 'chimney', 'garden', 'ferry', 'corner', 'hill'];
const newName = () => `${A[(Math.random() * 16) | 0]}-${N[(Math.random() * 16) | 0]}-${10 + ((Math.random() * 90) | 0)}`;

let seedName, world, sky, weather, player, transit, life, st, parts, flies, camX, W = 320, cat = null, nextCat = 50, prints = [];
const DARK = { city: 0.2, high: 0.35, works: 0.4, suburb: 0.55, coast: 0.8, bridge: 0.8, farm: 0.9, forest: 0.9, salt: 1 };
const URBAN = { city: 1, high: 1, suburb: 1, coast: 1, works: 1 };
const fx = new Fx(), sound = new Sound();
const TIMES = { night: 0.92, dusk: 0.745, bluehour: 0.79, day: 0.5, dawn: 0.25, midnight: 0.05 };

function start(name) {
  seedName = name || q.get('seed') || newName(); // a new world every time the game is opened
  const seed = strSeed(seedName);
  world = new World(seed, q.get('biome'));
  sky = new Sky(seed); sky.resize(W);
  weather = new Weather(q.get('weather') || ['rain', 'rain', 'snow'][seed % 3], q.has('weather'));
  player = new Player(+(q.get('x') || 96));
  transit = new Transit(world); life = new Life(); if (met > 0) life.nextHalie = 90; if (q.has('halie') || AT) life.nextHalie = 0; endTalk(false); gift = null; walkOn = null; $('talk').classList.remove('show'); document.body.classList.remove('talking');
  if (met === GAVE) player.pal = { ...player.pal, scarf: null }; // given or kept, either way she is gone
  document.body.classList.toggle('after', met >= GAVE); // once she is gone there is no one left to meet
  auto = 0; autoPause = 0; pausedAt = null;
  cat = null; prints = []; nextCat = q.has('cat') ? 0 : 65 + Math.random() * 40;
  // a new story opens on a long golden hour (0.72); later sessions open at dusk
  st = { dark: 0.4, L: 0, sleep: 0, t: q.has('time') ? (TIMES[q.get('time')] ?? +q.get('time')) : met <= 1 && AT !== 2 ? 0.72 : 0.735, time: 0, wx: weather, frozen: q.has('time') };
  parts = []; flies = Array.from({ length: 16 }, (_, i) => ({ x: i * 37, y: 120 + (i * 53) % 50, p: i * 1.7 }));
  camX = player.x - W * 0.4;
  st.dark = DARK[world.biomeAt(player.x)] ?? 0.5;
  if (met === MEETINGS - 1) world.callSalt(player.x, 1500);
  skyFrom = player.x; if (met === 1) world.callOpen(player.x);
  ep.stage = 0; ep.s = 0; ep.u = 0; ep.laid = null; ep.rush = 0; ep.pre = 0; ep.checked = 0; st.force = 0;
  if (EPQ && met >= GAVE) { // the test option: the world opens in the city (or, for the later stages, at its far end)
    ep.laid = world.callEpilogue(player.x, pickOpen(), true);
    if (ep.laid && (EPQ === '3' || EPQ === 'end')) { player.x = ep.laid.x1 - 80; camX = player.x - W * 0.4; }
    else if (ep.laid && EPQ === '2') { player.x = ep.laid.x1 - 500; camX = player.x - W * 0.4; }
  }
}
// the open place for the last walk: a seafront, a bridge or farmland, whichever has not been walked through
// this time; if all have, the one seen longest ago
function pickOpen() { const c = ['coast', 'bridge', 'farm']; return c.find((b) => !seen.includes(b)) || c.sort((a, b) => seen.indexOf(a) - seen.indexOf(b))[0]; }

function resize() {
  const a = innerWidth / Math.max(1, innerHeight);
  W = Math.max(240, Math.min(520, Math.ceil(H * a)));
  canvas.width = W; canvas.height = H; ctx.imageSmoothingEnabled = false;
  fx.resize(W); if (sky) sky.resize(W);
}

// ---- input
const held = new Map(); const keys = new Set(); let started = false;
// strolling: double-tap a side to keep walking that way; any touch stops it
let opening = 0, sinceBench = 20, auto = 0, autoPause = 0, pausedAt = null, lastTap = { t: 0, side: 0 }, walked = 0, tipState = 0, tipTimer = 0;
function tip(msg, secs) { if (ep.stage) return; const el = $('tip'); el.textContent = msg; el.classList.add('show'); tipTimer = secs; }
function tap(side) {
  const now = performance.now();
  if (auto) { auto = 0; autoPause = 0; $('tip').classList.remove('show'); }
  else if (now - lastTap.t < 340 && lastTap.side === side) { auto = side; pausedAt = null; if (tipState < 2) { tipState = 2; tip('strolling \u00b7 tap to stop', 5); } }
  lastTap = { t: now, side };
}
function begin() { started = true; }
// during a conversation a touch says the walker's line; once her last line is up, a touch walks on again
const leaving = () => talk && talk.phase === 'end' && talk.view == null;
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); if (talk && !leaving()) return advanceTalk(); const side = e.clientX < innerWidth / 2 ? -1 : 1; held.set(e.pointerId, side); tap(side); begin(); });
const up = (e) => held.delete(e.pointerId);
addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', () => { held.clear(); keys.clear(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (talk) { if (!e.repeat && [' ', 'Enter', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'a', 'd'].includes(e.key)) { advanceTalk(); e.preventDefault(); } return; }
  if (e.key === 'ArrowRight' || e.key === 'd') { if (!e.repeat) tap(1); keys.add(1); } else if (e.key === 'ArrowLeft' || e.key === 'a') { if (!e.repeat) tap(-1); keys.add(-1); }
  else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowUp') { board(); e.preventDefault(); } else return;
  begin();
});
addEventListener('keyup', (e) => { if (e.key === 'ArrowRight' || e.key === 'd') keys.delete(1); if (e.key === 'ArrowLeft' || e.key === 'a') keys.delete(-1); });
function board() {
  if (stuck()) return;
  if (transit.prompt) transit.request(player, W);
  else { const withHer = life.spot && life.spot.halie, giving = withHer && life.spot.gift; if (life.sit(player)) { auto = 0; if (giving) gift = { t: 0 }; else if (withHer) startTalk(); else if (!restTip) { restTip = 1; tip('touch either side to walk on', 6); } } }
}
// ---- talking with Halie. The walker's line waits to be said; hers is typed out in reply.
// met: 0-4 is the next meeting, 5 means the conversation is over and she will be seen once more, 6 means she is gone
let talk = null, gift = null, walkOn = null, met = 0, tapped = false;
// Test options. ?at=N (or ?first for N=1): open at meeting N, straight away, and nothing is remembered or
// forgotten. ?tail: the conversation opens on its last exchange.
const AT = q.has('first') ? 1 : Math.max(0, Math.min(MEETINGS + 1, +q.get('at') || 0));
// Where the story has got to: 0..MEETINGS-1 is the next meeting, then the scarf question, then one of two endings.
const GIFT = MEETINGS, GAVE = MEETINGS + 1, KEPT = MEETINGS + 2, STORE = 'adnate-story';
// The epilogue: for anyone who keeps playing after the scarf. No words. A city is laid ahead; in it she comes
// to stand in every window (1), then the street empties (2); then, somewhere open the walker has not yet been,
// she cannot stop and the street becomes copies of itself (3); the title comes up over what is left (4); black (5);
// and it all begins again. ?epilogue (=2, =3, =end) jumps to a stage.
const EPQ = q.has('epilogue') ? q.get('epilogue') || '1' : null;
const EP = { lay: 0, setup: 20, one: 40, three: 40, title: 10, black: 11 }; // black: a few seconds to fade, then a long dark pause before it begins again
const ep = { t: 0, stage: 0, s: 0, u: 0, saved: 0, laid: null, rush: 0, pre: 0, checked: 0 };
let seen = []; // the places walked through this time, oldest first
try {
  if (q.has('reset')) { localStorage.removeItem(STORE); localStorage.removeItem('adnate-halie'); }
  let v = localStorage.getItem(STORE);
  // progress saved when the story had five meetings is carried over once (its third and fourth are now one)
  if (v == null) { const old = localStorage.getItem('adnate-halie'); if (old != null) { v = [0, 1, 2, 2, 3, GIFT, GAVE, KEPT][+old] ?? 0; localStorage.setItem(STORE, String(v)); localStorage.removeItem('adnate-halie'); } }
  met = AT ? AT - 1 : +(v || 0) || 0;
  if (q.has('reset')) localStorage.removeItem('adnate-after');
  if (q.has('reset')) localStorage.removeItem('adnate-seen');
  ep.t = +localStorage.getItem('adnate-after') || 0; seen = (localStorage.getItem('adnate-seen') || '').split(',').filter(Boolean);
} catch (e) { /* no storage */ }
if (EPQ) { opening = 99; $('how').classList.remove('on'); met = q.get('scarf') === 'no' ? KEPT : GAVE; ep.t = EP.setup; seen = []; }
const keep = () => { if (AT || EPQ) return; try { localStorage.setItem(STORE, String(met)); } catch (e) { /* no storage */ } };
// the sunset meeting waits for a place with a wide sky (a seafront, a bridge, farmland), but not for ever
let skyFrom = null;
const skyOpen = () => { const g = world.segAt(player.x); return (world.openSky(g.type) && player.x > g.x0 + 220 && (g.x1 - player.x > 760 || world.openSky(world.seg(g.k + 1).type))) || player.x - (skyFrom ?? player.x) > 3600; };
const sunsetNow = () => st.t > 0.695 && st.t < 0.76 && weather.cloud < 0.7;
// The last time there are no words between them, only a question put to the walker: give her your scarf?
// Yes, and she keeps it and says so. No, and nothing is said. Either way she is not seen again.
// Walking off without answering is not an answer: she will be there again further on.
const THANKS = 'Thank you. This, I can keep.';
const closeGift = () => { if (gift && gift.ans) walkOn = { msg: "Walk on. You'll see her again. \u2192", w: 0 }; gift = null; $('pick').className = ''; $('talk').classList.remove('show'); $('who').classList.remove('show'); document.body.classList.remove('talking'); };
function give() { const g = gift; if (!g || g.given) return; g.given = 1; player.pal = { ...player.pal, scarf: null }; life.scarf = true; if (life.halie) life.halie.met = 1; met = GAVE; keep(); document.body.classList.add('after'); }
function answer(a) {
  const g = gift; if (!g || g.ans || !g.asked || g.t < g.asked + 3.4) return;
  g.ans = a; g.at = g.t; $('pick').className = ''; $('mine').classList.add('out'); swaps.mine++;
  if (a === 'no') { if (life.halie) life.halie.met = 1; met = KEPT; keep(); document.body.classList.add('after'); }
}
function updateGift(dt) {
  const g = gift; if (!g) return;
  g.t += dt;
  if (!g.ans) {
    if (!life.rest) return closeGift(); // walked on before answering
    if (!g.open && g.t > 1.2) { g.open = 1; clearLines(); layout(['Give her your scarf?'], [THANKS], 1); $('talk').classList.add('show'); document.body.classList.add('talking'); }
    if (g.open && !g.asked && g.t > 4.2) { g.asked = g.t; put('mine', 'Give her your scarf?'); } // the panel has risen and rested a moment first
    if (g.asked && g.t > g.asked + 1.6) $('pick').className = g.t > g.asked + 3.4 ? 'show live' : 'show';
    return;
  }
  const u = g.t - g.at;
  if (g.ans === 'no') { if (u > 1.4 || !life.rest) closeGift(); return; }
  if (!life.rest && u < 9) { give(); g.at = g.t - 9; return; } // walking on: let her words fade
  if (u > 1.4) give();
  if (g.given && !g.said && u > 3.2) { g.said = 1; put('hers', THANKS); }
  if (g.said && !g.signed && u > 6.6) { g.signed = 1; $('who').classList.add('show'); }
  if (u > 13.5) closeGift();
}
$('yes').addEventListener('click', (e) => { e.stopPropagation(); answer('yes'); });
$('no').addEventListener('click', (e) => { e.stopPropagation(); answer('no'); });

// The walker's line sits on the top row and hers beneath it, both always in the same place, the same size
// and from the same left edge. Lines only ever fade: the old one out, then the new one in.
const swaps = { mine: 0, hers: 0 };
function put(id, text, cls) {
  const el = $(id), n = ++swaps[id], wait = el.textContent && !el.classList.contains('out') ? 1150 : 40;
  if (el.textContent === text && !el.classList.contains('out')) { el.className = cls || ''; return; } // already showing: no need to fade it out and in
  el.classList.add('out');
  setTimeout(() => { if (n !== swaps[id]) return; el.textContent = text; el.className = cls || ''; }, wait);
}
function clearLines() { for (const id of ['mine', 'hers']) { swaps[id]++; $(id).textContent = ''; $(id).className = 'out'; } $('who').classList.remove('show'); }
// the type is a pixel font: keep it on a whole multiple of its 16-pixel grid in real screen pixels so it stays crisp
function typeSize() { const d = window.devicePixelRatio || 1, want = clamp(innerHeight * 0.05, 16, 24); return Math.max(1, Math.round(want * d / 16)) * 16 / d; }
// the panel is as tall as this meeting's longest lines need, and stays that tall throughout
function layout(mine, hers, extra) {
  const fs = typeSize(), root = document.documentElement.style, m = $('measure');
  root.setProperty('--fs', fs + 'px');
  const rows = (list) => { let r = list.length ? 1 : 0; for (const t of list) { m.textContent = t; r = Math.max(r, Math.round(m.offsetHeight / (fs * 1.2))); } m.textContent = ''; return r; };
  const a = rows(mine), b = rows(hers) + (extra || 0);
  root.setProperty('--mine', a); root.setProperty('--rows', a + b);
}
function startTalk() {
  talk = { lines: meeting(met, { biome: world.biomeAt(player.x), weather, t: st.t, kind: life.rest && life.rest.kind }), i: 0, phase: 'open', clock: 0 };
  if (q.has('tail')) { let k = talk.lines.length - 1; while (k > 0 && talk.lines[k][0] !== 'w') k--; talk.i = k; }
  clearLines(); layout(talk.lines.filter((l) => l[0] === 'w').map((l) => l[1]), talk.lines.filter((l) => l[0] !== 'w').map((l) => l[1]));
  $('talk').classList.add('show'); $('tip').classList.remove('show'); document.body.classList.add('talking');
}
// A tap does one thing only: it says the walker's line, once that line has been there long enough to read.
// Nothing can be skipped, and her words stay until the walker chooses to speak again.
function advanceTalk() {
  const t = talk; if (!t) return;
  if (t.view != null) return forth(); // while reading back, a tap steps forward again and never speaks
  if (t.phase !== 'ask' || t.clock < 2.4) return;
  tapped = true; if ($('talk').classList.contains('hint')) { $('talk').classList.remove('hint'); $('tip').classList.remove('show'); }
  $('mine').classList.remove('ask'); $('hers').classList.add('out'); swaps.hers++;
  t.i++; t.phase = 'said'; t.clock = 0;
}
// Reading a line again. The script runs in pairs (his line, her reply); `view` is the pair being re-read,
// or null when the conversation is live. While it is set nothing advances.
const livePair = (t) => t.phase === 'ask' ? t.i >> 1 : t.phase === 'answer' ? (t.i - 1) >> 1 : t.phase === 'end' ? (t.lines.length >> 1) - 1 : -1;
function showLive(t) {
  const L = t.lines, i = t.i;
  if (t.phase === 'ask') { put('mine', L[i][1], 'ask'); if (i > 0) put('hers', L[i - 1][1]); t.clock = Math.min(t.clock, 1.2); }
  else if (t.phase === 'answer') { put('mine', L[i - 1][1], 'dim'); put('hers', L[i][1]); }
  else if (t.phase === 'end') { put('mine', L[L.length - 2][1], 'dim'); put('hers', L[L.length - 1][1]); }
}
function back() {
  const t = talk; if (!t) return;
  const p = (t.view ?? livePair(t)) - 1; if (p < 0) return;
  t.view = p; put('mine', t.lines[p * 2][1]); put('hers', t.lines[p * 2 + 1][1]);
}
function forth() {
  const t = talk; if (!t || t.view == null) return;
  const p = t.view + 1;
  if (p >= livePair(t)) { t.view = null; showLive(t); } else { t.view = p; put('mine', t.lines[p * 2][1]); put('hers', t.lines[p * 2 + 1][1]); }
}
function endTalk(done) {
  if (!talk) return;
  if (done) {
    met = met + 1; keep();
    if (life.halie) life.halie.met = 1; life.nextHalie = 2; life.tries = 0; // she is ahead again almost at once: the walks between are short
    if (met === 1 && weather.kind !== 'clear') { weather.set('clear'); weather.timer = 300; } // the sky clears for the sunset meeting
    if (met === 1) { world.callOpen(player.x); skyFrom = player.x; } // and it happens somewhere the sky can be seen
    // the last meeting is out on the salt: it is laid ahead after the third, far enough to leave room for the fourth
    if (met === MEETINGS - 2) world.callSalt(player.x, 1500);
    else if (met === MEETINGS - 1) {
      const g = world.called != null ? world.seg(world.called) : null;
      if (!g || player.x > g.x1 - 500) world.callSalt(player.x, 1650); // none laid yet, or already all but past it
      else if (player.x < g.x0) life.nextHalie = Math.max(8, Math.min(60, (g.x0 - player.x) / 27 - 4)); // she is there as you arrive
      else life.nextHalie = Math.max(15, Math.min(60, (g.x1 - player.x - 800) / 27));
    }
  }
  // so nobody thinks one meeting was the whole of it: a line once they are walking again
  if (done) walkOn = { msg: met >= MEETINGS ? 'Walk on. \u2192' : "Walk on. You'll see her again. \u2192", w: 0 };
  talk = null; $('talk').classList.remove('show', 'done', 'hint'); $('back').classList.remove('on'); $('fwd').classList.remove('on'); document.body.classList.remove('talking');
}
function updateTalk(dt) {
  const t = talk; if (!t) return;
  // walking on: after her last line that is how a meeting ends; before it, she will start again next time
  if (!life.rest) return endTalk(t.phase === 'end');
  $('back').classList.toggle('on', (t.view ?? livePair(t)) > 0);
  $('fwd').classList.toggle('on', t.view != null);
  if (t.view != null) return; // reading back: the conversation waits
  t.clock += dt;
  // nothing else says how to speak, so the first line of the first meeting gets a hint if it is left waiting
  if (t.phase === 'ask' && !tapped && met === 0 && !t.told && t.clock > 6) { t.told = 1; $('talk').classList.add('hint'); tip('tap your line to say it', 10); }
  if (t.phase === 'open') { if (t.clock > 2.9) { t.phase = 'ask'; t.clock = 0; put('mine', t.lines[t.i][1], 'ask'); } } // the panel rises, then a breath before any words
  else if (t.phase === 'said') { if (t.clock > 1.7) { t.phase = 'answer'; t.clock = 0; put('hers', t.lines[t.i][1]); $('mine').classList.add('dim'); t.read = 2.6 + t.lines[t.i][1].length * 0.055; } }
  else if (t.phase === 'answer') {
    if (t.clock >= t.read) { t.i++; t.clock = 0; if (t.i < t.lines.length) { t.phase = 'ask'; put('mine', t.lines[t.i][1], 'ask'); } else { t.phase = 'end'; } }
  } else if (t.phase === 'end') { // her last line stays until the walker moves on
    $('talk').classList.add('done'); if (!t.hinted && t.clock > 4) { t.hinted = 1; tip('touch either side to walk on \u2192', 14); }
  }
}
$('talk').addEventListener('click', () => advanceTalk()); // tap anywhere in the lower third
// the dialogue panel is where thumbs rest, so after her last line a touch there walks on too
$('talk').addEventListener('pointerdown', (e) => { if (!leaving() || e.target.closest('#back, #fwd')) return; const side = e.clientX < innerWidth / 2 ? -1 : 1; held.set(e.pointerId, side); tap(side); begin(); });
$('back').addEventListener('click', (e) => { e.stopPropagation(); back(); });
$('fwd').addEventListener('click', (e) => { e.stopPropagation(); forth(); });
let restTip = 0;
// Staying a while at a bench or a rail is always answered with some small change: the weather lifts, a star
// falls, birds cross, a cat comes over, lanterns go up, or the light moves on. A second and third follow for
// anyone who stays longer, never the same one twice in a sitting.
let stayT = 0, stayN = 0, stayUsed = [];
function stay(dt) {
  if (ep.stage || !(life.rest && !life.rest.halie && !talk && !gift)) { stayT = 0; stayN = 0; stayUsed = []; return; }
  stayT += dt;
  if (stayT < [8, 24, 44][stayN] || stayN > 2) return;
  stayN++;
  const night = st.t > 0.83 || st.t < 0.2, b = world.biomeAt(player.x), opts = [];
  if (weather.kind !== 'clear' && met !== GIFT) opts.push('lift');
  if (night) opts.push('star', 'lanterns'); else if (weather.rain < 0.3) opts.push('birds');
  if (URBAN[b] && !cat) opts.push('cat');
  if (met > 1) opts.push('light');
  opts.push(night ? 'star' : 'birds');
  const pick = opts.find((o) => !stayUsed.includes(o)); if (!pick) return;
  stayUsed.push(pick); life.fired.push('stay ' + pick);
  if (pick === 'lift') { weather.set('clear'); weather.timer = 200; }
  else if (pick === 'star') { if (weather.kind !== 'clear') weather.set('clear'); sky.shoot = { x: W * (0.3 + Math.random() * 0.4), y: 10 + Math.random() * 30, a: 0, d: Math.random() < 0.5 ? 1 : -1 }; sky.nextShoot = 4; }
  else if (pick === 'lanterns') { const cx = W * (0.3 + Math.random() * 0.4); for (let i = 0; i < 10; i++) sky.lanterns.push({ x: cx + (Math.random() - 0.5) * 70, y: 138 + Math.random() * 40, v: 2.6 + Math.random() * 2.2, p: Math.random() * 6 }); }
  else if (pick === 'birds') sky.birds = { x: -40, y: 26 + Math.random() * 30, v: 17 + Math.random() * 6, n: 5 + ((Math.random() * 4) | 0) };
  else if (pick === 'cat') nextCat = 0;
  else if (pick === 'light') st.rush = 14;
}
$('ride').addEventListener('click', () => { begin(); board(); });
$('snd').addEventListener('click', () => { $('snd').classList.remove('hint'); $('snd').classList.toggle('on', sound.toggle()); });
setTimeout(() => $('snd').classList.remove('hint'), 32000);
addEventListener('resize', resize);

// ---- update
function update(dt) {
  st.time += dt;
  const linger = met === 1 && (talk || (life.halie && !life.halie.met)) ? 0.12 : 1; // the sunset holds while she is there
  if (!st.frozen) { const t = st.t, sp = t > 0.69 && t < 0.87 ? 0.5 : t > 0.3 && t < 0.69 ? 1.7 : t > 0.2 && t <= 0.3 ? 0.9 : met >= 2 && met < GAVE ? 0.5 : 0.8; let rate = (sp / 520) * linger;
    // the second meeting is the sunset one: a new story opens in late-afternoon light and the clock is paced so
    // that the sun is going down just as she is due
    if (met === 0 || (met === 1 && !talk && !(life.halie && !life.halie.met))) {
      const d = (((0.737 - t) % 1) + 1) % 1, left = Math.max(0, life.nextHalie) + (met === 0 ? 150 : 0) + 18;
      rate = d < 0.96 ? clamp(d / left, 0.02 / 520, 6 / 520) : 0.02 / 520;
    }
    if (st.rush > 0) { st.rush -= dt; if (met > 1) rate *= 9; } // someone stayed a while: the sky moves on as they watch
    if (closing()) { const d = (((0.805 - t) % 1) + 1) % 1; rate = d < 0.97 ? Math.min(0.02, d / 14 + 0.0004) : 0; } // the light settles at blue hour and stays
    st.t = (t + dt * rate) % 1; }
  let move = 0; for (const v of held.values()) move = v; if (keys.size) move = [...keys].pop();
  if (move) { walked += dt; if (tipState === 0 && walked > 44) { tipState = 1; tip('double-tap to keep walking', 8); } else if (tipState === 1 && walked > 170) { tipState = 3; tip('double-tap to keep walking', 9); } }
  else if (auto) {
    // a stroll pauses for a moment at each stop, in case you want the ride
    if (transit.stop && pausedAt !== transit.stop.x && Math.abs(player.x - transit.stop.x) < 3) { pausedAt = transit.stop.x; autoPause = 6; }
    if (life.halie && !life.halie.met && pausedAt !== life.halie.x && Math.abs(player.x - life.halie.x - 11) < 3) { pausedAt = life.halie.x; autoPause = 7; }
    // and at a bench, though not at every one: at most once in a while
    sinceBench += dt;
    if (life.spot && life.spot.kind === 'bench' && !life.spot.halie && pausedAt !== life.spot.x && Math.abs(player.x - life.spot.x) < 3 && sinceBench > 40) { pausedAt = life.spot.x; autoPause = 6; sinceBench = 0; }
    if (autoPause > 0) autoPause -= dt; else move = auto;
  }
  if (transit.locked) { move = 0; autoPause = 0; if (transit.v) pausedAt = transit.v.dest; }
  updateEpilogue(dt);
  if (stuck()) { if (move < 0) sorry(); move = 1; auto = 0; life.rest = null; } // she cannot stop, and cannot turn back
  if (tipTimer > 0 && (tipTimer -= dt) <= 0) $('tip').classList.remove('show');
  if (walkOn && move && !life.rest && !talk && (walkOn.w += dt) > 2.5) { tip(walkOn.msg, 10); walkOn = null; }
  // the opening is paced by walking, not by the clock: it only moves on while you are actually walking with the
  // phone held sideways, so nothing is missed while you are still turning the screen or standing about
  if (opening < 99 && move && innerWidth > innerHeight) {
    const o = (opening += dt), card = $('card'), fr = $('friend');
    if (o > 1.5) $('how').classList.remove('on');
    if (o > 6 && o < 18) card.classList.add('on');
    if (o >= 18) { card.classList.add('out'); card.classList.remove('on'); }
    if (o > 25 && o < 40) fr.classList.add('on');
    if (o >= 40) { fr.classList.remove('on'); opening = 99; }
  }
  if (life.rest && !move) player.walk = 0, player.stepped = false; else if (transit.mode !== 'ride') player.update(dt, move); else { player.walk = 0; player.stepped = false; }
  // the first stretch is just walking: no rides offered for a minute, nowhere to sit for two minutes
  // and none while Halie is waiting up ahead, so a ride can never carry the walker past her
  transit.quiet = (st.time < 60 && !q.has('x')) || !!(life.halie && !life.halie.met) || ep.stage > 0 || !!ep.laid;
  transit.noCars = ep.stage >= 2; st.empty = ep.stage >= 1 || thin() >= 1; st.thin = thin();
  transit.update(dt, player, W, camX, st.time, st.t);
  // a first ride should have turned up by a minute and a half to two minutes in; if none has, and none is close, one is put ahead
  if (transit.prompt) st.offered = 1;
  if (!st.offered && !st.placed && st.time > 88 && !q.has('x')) {
    st.placed = 1;
    let near = false; for (const r of world.routesNear(player.x)) { const d = r.x0 - player.x; if (d > -10 && d < 560) near = true; }
    if (!near) world.addStop(player.x, 1, W * 0.9);
  }
  st.early = st.t > 0.15 && st.t < 0.3;
  updateTalk(dt); updateGift(dt);
  // the second meeting is the one about the sunset, so it waits for one, and the sky clears for it
  // the sky stays clear from the first meeting until the sunset one is over
  if (met === 1 && weather.kind !== 'clear') { weather.set('clear'); weather.timer = 300; }
  // the sky clears for the last meeting, out on the salt
  if (met === MEETINGS - 1 && world.called != null && weather.kind !== 'clear') { const k = world.segIndex(player.x); if (Math.abs(k - world.called) <= 1) { weather.set('clear'); weather.timer = 400; } }
  if (met === MEETINGS - 1 && !life.halie && world.called != null && !transit.locked) { const g = world.seg(world.called); if (player.x > g.x1 + 300) world.callSalt(player.x, 1500); }
  stay(dt);
  life.update(dt, { speaking: talk && talk.phase === 'answer' && talk.clock < 2.5, early: st.time < (q.has('halie') || AT ? 60 : 120) && !q.has('x'), last: met === MEETINGS - 1, wait: met === 1 && !(sunsetNow() && skyOpen()), gift: met === GIFT, gone: met >= GAVE, noSpot: ep.stage > 0, empty: ep.stage >= 1 || thin() >= 1, thin: thin(), ghost: null, world, player, play: chunks('play', 1), camX, W, biome: world.biomeAt(player.x), weather, st, transit, moving: !!move });
  const riding = transit.locked && transit.v, dir = riding ? transit.v.dir : player.dir;
  const target = player.x - W * (dir > 0 ? (riding ? 0.36 : 0.4) : (riding ? 0.64 : 0.6));
  const prev = camX; camX += (target - camX) * (1 - Math.exp(-dt * 2.2));
  // the salt flat is never foggy: fog lifts on the way in and cannot start while the walker is there
  weather.noFog = world.biomeAt(player.x) === 'salt' || world.biomeAt(player.x + 700) === 'salt';
  if (weather.noFog && weather.kind === 'fog') { weather.set('clear'); weather.timer = 120; }
  weather.update(dt, camX - prev, W); sky.update(dt, st);
  // particles: smoke, breath
  for (const p of parts) { p.a += dt / p.life; p.x += (p.vx + weather.wind * 9) * dt; p.y -= p.vy * dt; }
  parts = parts.filter((p) => p.a < 1);
  if ((weather.snow > 0.2 || weather.cover > 0.4) && !player.hidden && Math.sin(st.time * 2.2) > 0.985) parts.push({ x: player.x + player.dir * 4, y: FEET - 15, vx: player.dir * 4, vy: 3, a: 0, life: 1.2, p: 1, s: 1, breath: 1 });
  const b = world.biomeAt(player.x); let bar = 0, fire = 0, hum = 0;
  st.biome = b; st.spin = (st.spin || 0) + dt * (0.3 + Math.abs(weather.wind) * 3);
  let chime = 0, music = null; if (life.events.includes('door-bar')) doorT = 2.6; if (doorT > 0) doorT -= dt;
  st.dark += ((DARK[b] ?? 0.5) - st.dark) * (1 - Math.exp(-dt / 6));
  // now and then a cat crosses your path
  if (cat) {
    if (cat.state === 'sit') { if ((cat.t -= dt) < 0) cat.state = 'go'; }
    else if (cat.state === 'with') { // trotting along beside you for a stretch
      const tx = player.x - player.dir * 13, dx = tx - cat.x; cat.t -= dt;
      if (Math.abs(dx) > 2) { cat.d = Math.sign(dx); cat.x += cat.d * Math.min(Math.abs(dx), 32 * dt); cat.ph += dt * 8; cat.still = 0; } else cat.still = 1;
      if (cat.t < 0 || transit.locked) { cat.state = 'sit'; cat.t = 5 + Math.random() * 6; }
    }
    else { cat.x += cat.d * 24 * dt; cat.ph += dt * 7; if (cat.state === 'come' && (cat.x - cat.tx) * cat.d >= 0) { life.fired.push('cat'); if (Math.random() < 0.5 && !life.rest) { cat.state = 'with'; cat.t = 9 + Math.random() * 8; } else { cat.state = 'sit'; cat.t = 6 + Math.random() * 9; } } }
    if (Math.abs(cat.x - player.x) > W + 60) cat = null;
  } else if (URBAN[b] && !transit.locked && (nextCat -= dt * (life.rest ? 5 : 1) * (1 - thin())) < 0) {
    nextCat = 60 + Math.random() * 60; const d = Math.random() < 0.5 ? 1 : -1;
    cat = { x: d > 0 ? camX - 14 : camX + W + 14, d, tx: life.rest ? player.x - d * 12 : player.x + (Math.random() * 60 - 10) * player.dir, state: 'come', t: 0, ph: 0, c: ['#2a2a30', '#c8843c', '#e8e0d8', '#6a6a70', '#3a3028'][(Math.random() * 5) | 0] };
  }
  // footprints in snow, ripples on wet pavement: the world keeps a record of you for a little while
  if (player.stepped && !player.hidden) {
    if (weather.cover > 0.3) { prints.push({ x: player.x + (prints.length % 2 ? 1 : -1), y: FEET + (prints.length % 2), t: st.time, snow: 1 }); if (prints.length > 130) prints.shift(); }
    else if (weather.wet > 0.5 && b !== 'farm' && b !== 'forest' && b !== 'salt') prints.push({ x: player.x, y: FEET + 1, t: st.time, snow: 0 });
  }
  while (prints.length && st.time - prints[0].t > (prints[0].snow ? 55 : 0.9)) prints.shift();
  // sound
  for (const [c] of chunks('play', 1)) for (const s of c.sounds) { const d = clamp(1 - Math.abs(c.i * CW + s.x - player.x) / 130);
    if (s.t === 'music') { const far = clamp(1 - Math.abs(c.i * CW + s.x - player.x) / 210), lv = far * (0.35 + 0.65 * far) * ((s.late ?? 1) >= st.sleep ? 1 : 0) * (s.night ? clamp((st.L - 0.5) * 4) : clamp(0.3 + st.L)) * (transit.inside && transit.etype !== 'bike' ? 0 : 1); if (lv > (music ? music.level : 0.02)) music = { style: s.style, id: c.i * 4096 + (s.x | 0), level: lv }; continue; } if (s.t === 'bar') bar = Math.max(bar, d * clamp(st.L * 2) * (doorT > 0 ? 2.2 : 1)); else if (s.t === 'hum') hum = Math.max(hum, d); else if (s.t === 'chime') chime = Math.max(chime, d); else fire = Math.max(fire, d); }
  if (player.stepped) sound.step(weather.cover > 0.45 ? 'snow' : b === 'farm' ? 'grass' : b === 'forest' ? 'leaves' : b === 'salt' ? 'salt' : weather.wet > 0.5 ? 'wet' : b === 'coast' ? 'grit' : 'stone');
  const quiet = weather.rain < 0.1 && weather.snow < 0.1 && weather.cover < 0.2;
  const birds = st.time > 60 && st.t > 0.2 && st.t < 0.33 && b !== 'salt' && b !== 'works' ? clamp(1 - Math.abs(st.t - 0.265) / 0.065) * (1 - weather.rain) : 0;
  sound.update(dt, hushed({ rain: weather.rain, wind: weather.wind, cover: weather.cover, engine: transit.engine, etype: transit.etype, inside: transit.inside && transit.etype !== 'bike', canopy: cover().rain && !player.hidden, bar, fire, hum, chime, music: spaced(music, dt), birds, drip: weather.dripping || 0, events: transit.events.concat(life.events), car: transit.carNear, sea: b === 'coast' ? 1 : b === 'bridge' ? 0.45 : 0, crickets: (b === 'farm' || b === 'forest') && quiet ? clamp(st.L * 1.5) : 0 }));
  const ride = $('ride'), label = transit.prompt || (life.spot ? (life.spot.halie ? (life.spot.kind === 'bench' ? 'SIT BESIDE HER' : 'STAND BESIDE HER') : life.spot.kind === 'bench' ? 'SIT A WHILE' : 'LEAN ON THE RAIL') : null);
  if (label) { if (ride.textContent !== label) ride.textContent = label; ride.classList.add('show'); } else ride.classList.remove('show');
}

// when nobody is home there is nothing to hear but the walker and a low hum
function hushed(p) { if (ep.stage >= 1) p.music = null; const q2 = ep.stage >= 2 ? 1 : ep.stage === 1 ? clamp((ep.s - (EP.one - 10)) / 10) : 0; if (q2 <= 0) return p; const k = 1 - q2; for (const n of ['rain', 'wind', 'bar', 'fire', 'chime', 'birds', 'crickets', 'engine']) if (typeof p[n] === 'number') p[n] *= k; p.hum = Math.max(p.hum || 0, 0.5 * q2); return p; }
// after the scarf the street slowly empties of people and animals: fewer and fewer over the two and a half
// minutes before the epilogue, and then none
const thin = () => (met >= GAVE ? 1 : met === GIFT ? clamp(ep.pre / EP.setup) : 0);
// from the moment she is in every window, the walker can no longer stop or turn back
// (it takes hold about fifteen seconds before the last window fills)
// once the windows are filling fast, the sky begins to clear and settle
const closing = () => ep.stage >= 2 || (ep.stage === 1 && ep.s >= 18);
const stuck = () => ep.stage >= 2 || (ep.stage === 1 && ep.s >= EP.one / 1.52 - 15);
// the one thing said in the epilogue, to anyone who tries to go back (only while there is still a street)
let sorryAt = -99;
function sorry() { if (st.time - sorryAt < 9 || ep.stage > 2) return; sorryAt = st.time; const el = $('tip'); el.textContent = "Sorry, you can't turn back now."; el.classList.add('show'); tipTimer = 5; }
function enterStage(n) {
  ep.stage = n; ep.s = 0; ep.u = 0;
  if (n === 1) { $('tip').classList.remove('show'); life.scarf = met === GAVE; nextCat = 1e9; }
  if (n === 3) $('tip').classList.remove('show');
  if (n === 3) { // from just beyond the edge of the screen, every piece of the street is the one before it again
    const from = {}; for (const [l, p] of [['far', P_FAR], ['mid', P_MID], ['play', 1], ['fg', P_FG]]) from[l] = Math.floor((Math.round(camX * p) + W + M) / CW) + 1;
    world.startEcho(from);
  }
  if (n === 4) { sound.hushAll(); const c = $('card'); c.classList.remove('out'); c.classList.add('on'); } // the title, over what is left
  if (n === 5) { document.body.classList.add('ended'); const c = $('card'); c.classList.remove('on'); c.classList.add('out'); } // and then black
}
function updateEpilogue(dt) {
  // the places walked through, from the start of the story, for choosing somewhere new at the end
  const here = world.biomeAt(player.x);
  if (!ep.stage && !ep.laid && seen[seen.length - 1] !== here) { seen = seen.filter((b) => b !== here); seen.push(here); if (!EPQ && !AT) try { localStorage.setItem('adnate-seen', seen.join(',')); } catch (e) { /* no storage */ } }
  // on the way to the scarf the street empties; and when she is there waiting, the city for the ending is laid
  // just past her and out of sight, so that it begins as soon as the scarf is answered
  if (met === GIFT && !talk) { ep.pre += dt; const h = life.halie; if (!ep.laid && !EPQ && h && h.gift && !h.met) ep.laid = world.callEpilogue(player.x, pickOpen(), false, Math.max(h.x + 260, camX + W + 90)); }
  if (met < GAVE || gift || talk) return;
  if (transit.locked) return;
  // answered somewhere other than at the city's edge (she was passed and met again later): lay it afresh, ahead
  if (!ep.checked) { ep.checked = 1; if (!EPQ && ep.laid && !ep.stage && player.x > ep.laid.x0 + 100) ep.laid = null; }
  ep.t += dt; ep.s += dt;
  if (!EPQ && ep.t - ep.saved > 10) { ep.saved = ep.t; try { localStorage.setItem('adnate-after', String(Math.round(ep.t))); } catch (e) { /* no storage */ } }
  const n = ep.stage, L = ep.laid;
  if (n === 0) {
    if (!L && ep.t >= EP.lay) ep.laid = world.callEpilogue(player.x, pickOpen()) || { x0: player.x - 300, x1: player.x + 2300 };
    else if (L && player.x > L.x0 + 200) enterStage(EPQ && EPQ !== '1' ? 2 : 1);
  } else if (n === 1) { if (ep.s >= EP.one) enterStage(2); }
  else if (n === 2) { if (player.x > L.x1 + 200) { enterStage(3); if (EPQ === 'end') ep.s = EP.three - 8; } }
  else if (n === 3) { if (ep.s >= EP.three) enterStage(4); }
  else if (n === 4) { if (ep.s >= EP.title) enterStage(5); }
  else if (n === 5) { if (ep.s >= EP.black) return restart(); }
  const g = ep.stage;
  ep.u = g === 1 ? ep.s / EP.one : g === 2 ? clamp(ep.s / 45) : g === 3 ? ep.s / EP.three : g > 3 ? 1 : 0;
  // she fills the windows over the first two thirds of her stage, and after that she is in every one
  st.force = g === 1 ? ep.u * 1.52 : g > 1 ? 1.1 : 0;
  if (closing()) { if (weather.kind !== 'clear') weather.set('clear'); weather.timer = 999; }
  // the pace begins to climb in the last ten seconds of her stage, and goes on climbing into the open place
  if ((g === 1 && ep.s >= EP.one - 10) || g === 2 || g === 3) ep.rush += dt;
  player.speed = 27 * (1 + 3.2 * clamp(ep.rush / 54) ** 1.6);
}
// It begins again: a new world, the story from its first meeting, the walker with their scarf.
function restart() {
  if (!EPQ && !AT) try { for (const k of [STORE, 'adnate-after', 'adnate-seen']) localStorage.removeItem(k); } catch (e) { /* no storage */ }
  met = 0; ep.t = 0; ep.saved = 0; seen = [];
  opening = 0; walked = 0; tipState = 0; held.clear(); keys.clear();
  const c = $('card'); c.classList.remove('on', 'out'); $('friend').classList.remove('on'); $('how').classList.add('on');
  start();
  document.body.classList.add('begin'); document.body.classList.remove('ended'); setTimeout(() => document.body.classList.remove('begin'), 5000);
  sound.wake();
}
// the copies lose a little each time round: the picture goes blocky, then runs together into flat bands
let smA = null, smB = null;
function smear(u) {
  const k = 1 + Math.floor(u * u * 13);
  if (k > 1) {
    const w = Math.ceil(W / k), h = Math.ceil(H / k);
    if (!smA || smA[0].width !== w || smA[0].height !== h) { smA = mk(w, h); smA[1].imageSmoothingEnabled = true; }
    smA[1].drawImage(canvas, 0, 0, W, H, 0, 0, w, h);
    ctx.imageSmoothingEnabled = false; ctx.drawImage(smA[0], 0, 0, w, h, 0, 0, w * k, h * k);
  }
  const a = clamp((u - 0.3) / 0.65) ** 2;
  if (a > 0.01) {
    if (!smB) { smB = mk(4, H); smB[1].imageSmoothingEnabled = true; }
    smB[1].drawImage(canvas, 0, 0, W, H, 0, 0, 4, H);
    ctx.globalAlpha = a; ctx.drawImage(smB[0], 1, 0, 1, H, 0, 0, W, H); ctx.globalAlpha = 1;
  }
}
// music stays occasional: after one venue fades out, there is most of a minute of quiet before another can start
let heard = null, hush = 0, doorT = 0;
function spaced(m, dt) {
  if (hush > 0) hush -= dt;
  if (st.time < 60 || ep.stage >= 1) return null; // the first minute is only the street; and no music comes from any door in the epilogue
  if (m && heard !== m.id) { if (hush > 0) return null; heard = m.id; }
  if (m) hush = 50;
  return m;
}
function chunks(name, p) {
  const off = Math.round(camX * p), i0 = Math.floor((off - M) / CW), i1 = Math.floor((off + W + M) / CW), out = [];
  for (let i = i0; i <= i1; i++) { const c = world.chunk(name, i); world.light(c, st.L, st.sleep, st.early, st.force || 0); out.push([c, i * CW - off - M]); }
  world.prune(name, i0, i1);
  return out;
}

// ---- draw
function render() {
  const wx = weather, time = st.time;
  const cols = (st.cols = timeColors(st.t, wx)), L = (st.L = ep.stage >= 2 ? Math.max(lightLevel(st.t, wx), clamp(ep.stage > 2 ? 1 : ep.u * 6)) : lightLevel(st.t, wx)), sleep = (st.sleep = ep.stage >= 2 ? 0 : sleepiness(st.t));
  st.camX = camX; st.W = W;
  const haze = mix(cols.hor, cols.top, 0.5), amb = cols.amb, fog = wx.fog;
  const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const lit = (o) => (L > o.th && (o.late ?? 1) >= sleep) || (o.early && st.early);
  const px = Math.round(player.x - camX), cov = cover();
  const glowQ = [], poolQ = [];
  fx.begin();
  sky.draw(ctx, st, fx);
  // a faint rainbow in the minute after daytime rain
  if (wx.after > 0.1 && wx.rain < 0.2 && L < 0.35) { ctx.save(); ctx.lineWidth = 1.4; const a = Math.min(1, wx.after * 1.5) * (0.35 - L) * (1 - wx.rain * 5) * 0.5; ['#e86a6a', '#f0a860', '#f0e080', '#80d090', '#70a8e8', '#a080d8'].forEach((c, i) => { ctx.strokeStyle = c; ctx.globalAlpha = Math.max(0, a); ctx.beginPath(); ctx.arc(W * 0.62, 168, 132 - i * 1.4, Math.PI, 2 * Math.PI); ctx.stroke(); }); ctx.restore(); }

  const back = (name, p, fogA, extra) => {
    const list = chunks(name, p);
    fx.composite(ctx, (s) => { for (const [c, x] of list) { s.drawImage(c.base, x, 0); if (c.snow && wx.cover > 0.02) { s.globalAlpha = wx.cover; s.drawImage(c.snow, x, 0); s.globalAlpha = 1; } } if (extra) extra(s, list); }, amb, name === 'play' ? cols.hor : haze, fogA);
    fx.emit(ctx, (e) => {
      for (const [c, x] of list) {
        e.globalAlpha = name === 'far' ? 0.7 : name === 'mid' ? 0.85 : 1; e.drawImage(c.emis, x, 0); e.globalAlpha = 1;
        const ox = x + M;
        if (name === 'play' && st.force > 0) for (const w of c.wins) {
          // A figure like her standing in the windows, and only there: she arrives with the light, one window at a
          // time, until it is every window. Never at street level, where a figure reads as someone to stop for.
          if (w.w < 3 || w.h < 4 || w.turn !== undefined || w.y + w.h > BASE - 15 || winTurn(w) >= st.force) continue;
          const gx = Math.round(ox + w.x + ((w.w - 3) >> 1)), gy = w.y + w.h, tall = w.h >= 7;
          e.fillStyle = '#3f2c34'; e.fillRect(gx, gy - (tall ? 7 : 4), 3, tall ? 3 : 2);
          e.fillStyle = '#8e99ad'; e.fillRect(gx, gy - (tall ? 4 : 2), 3, tall ? 4 : 2);
          if (life.scarf) { e.fillStyle = '#d85a48'; e.fillRect(gx, gy - (tall ? 4 : 2), 3, 1); }
        }
        for (const w of c.tvs) if (lit(w) || (st.force > 0 && winTurn(w) < st.force)) { const f = h01((time * 7 + w.tv) | 0, w.x); e.fillStyle = f < 0.3 ? '#9cc8ff' : f < 0.6 ? '#c8e0ff' : f < 0.8 ? '#8aa8e8' : '#ffd8c0'; e.fillRect(ox + w.x, w.y, w.w, w.h); }
        for (const n of c.neons) if (L > n.th) { const f = Math.sin(time * 31 + n.ph) > 0.992 || h01((time * 3) | 0, n.ph | 0) < 0.03; if (!f) text(e, n.s, ox + n.x, n.y, n.c); }
        for (const d of c.dyn) {
          if (d.t === 'blink') { if (L > 0.2 && (time * 0.7 + d.ph) % 1 < 0.45) { e.fillStyle = '#ff4a4a'; e.fillRect(ox + d.x, d.y, 1, 1); glowQ.push([ox + d.x, d.y, 6, '#ff4040', 0.8]); } }
          else if (d.t === 'person') { if (lit(d)) {
            // someone moving about inside: walks a little, pauses, walks back
            const cyc = (time * 0.07 + d.ph) % 2, u = cyc < 1 ? cyc : 2 - cyc, k = Math.min(1, Math.max(0, (u - 0.2) / 0.6)), fx = Math.round(ox + d.x0 + (d.x1 - d.x0) * k * k * (3 - 2 * k));
            e.fillStyle = d.c || '#3a2c34';
            if (d.small) { e.fillRect(fx, d.y - 3, 4, 3); e.fillRect(fx + 1, d.y - 5, 2, 2); } else { e.fillRect(fx, d.y - 6, 3, 6); e.fillRect(fx, d.y - 9, 3, 2); }
          } }
          else if (d.t === 'waver') { if (lit(d)) {
            const near = Math.abs(px - (ox + d.x + 2)) < 50 && !player.hidden;
            e.fillStyle = '#3a2c34'; e.fillRect(ox + d.x, d.y - 4, 5, 4); e.fillRect(ox + d.x + 1, d.y - 7, 3, 3);
            if (near && !d.asked) { d.asked = 1; d.hello = life.tryGreet(true); } else if (Math.abs(px - (ox + d.x)) > 110) { d.asked = 0; d.hello = false; }
            if (near && d.hello) { const up = Math.sin(time * 8) > 0 ? 1 : 0; e.fillRect(ox + d.x + 5, d.y - 6 - up, 2, 3); e.fillRect(ox + d.x + 5 + up, d.y - 8 - up, 2, 2); }
          } }
          else if (d.t === 'porch') { if (L > 0.12) {
            // the lantern by the door catches as you come up, flickers once, and stays on a while after you pass
            if (Math.abs(px - (ox + d.x)) < 56 && !player.hidden && st.time > 60) { if (!((d.until || 0) > time)) { d.lit0 = time; life.fired.push('porch light'); } d.until = time + 9; }
            const age = time - (d.lit0 || 0), a = clamp(((d.until || 0) - time) / 1.5) * clamp(age / 0.5) * (age > 0.25 && age < 0.4 ? 0.35 : 1);
            if (a > 0) { e.globalAlpha = a; e.fillStyle = '#ffe2a0'; e.fillRect(ox + d.x, d.y, 3, 4); e.fillStyle = '#fff6d8'; e.fillRect(ox + d.x + 1, d.y + 1, 1, 2); e.globalAlpha = 1; glowQ.push([ox + d.x + 1, d.y + 2, 30, '#ffd080', 1.1 * a]); poolQ.push([ox + d.x + 1, FEET + 1, 48, '#ffd080', 0.7 * a]); }
          } }
          else if (d.t === 'door') { if (lit({ th: 0.05, late: d.late })) {
            // now and then a door opens just as you pass: light, and the sound of inside, for a moment
            const dxp = px - (ox + d.x + 4);
            if (Math.abs(dxp) < 30 && !player.hidden && !d.armed && player.walk && st.time > 60) { d.armed = 1; if (h01(d.seed, (time / 40) | 0) < 0.6) { d.open = time; life.fired.push('door'); (life.late = life.late || []).push(d.bar ? 'door-bar' : 'door'); } } else if (Math.abs(dxp) > 90) d.armed = 0;
            const o = time - (d.open ?? -99);
            if (o < 3.2) { const a = clamp(o / 0.35) * clamp((3.2 - o) / 0.6); e.globalAlpha = a; e.fillStyle = '#fff2c8'; e.fillRect(ox + d.x, BASE - 16, 8, 16); e.fillStyle = '#3a2c34'; if (o > 0.5 && o < 2.6) { e.fillRect(ox + d.x + 3, BASE - 7, 3, 7); e.fillRect(ox + d.x + 3, BASE - 10, 3, 2); } e.globalAlpha = 1; glowQ.push([ox + d.x + 4, BASE - 8, 30, d.c, 0.9 * a]); poolQ.push([ox + d.x + 4, FEET + 1, 56, d.c, 0.8 * a]); }
          } }
          else if (d.t === 'strobe') { if (L > 0.5 && !ep.stage) { const b = (time * 2.27) | 0, on = (time * 2.27) % 1 < 0.45; if (on) { e.fillStyle = ['#ff40a0', '#40c0ff', '#a060ff', '#40ff90'][(b + d.k) & 3]; e.fillRect(ox + d.x, d.y, 5, 3); } } }
          else if (d.t === 'candle') { if (L > 0.15) { const f = h01((time * 9) | 0, d.x); e.fillStyle = f < 0.5 ? '#ffe9a0' : '#ffc860'; e.fillRect(ox + d.x, d.y - (f < 0.3 ? 1 : 0), 1, 2); glowQ.push([ox + d.x, d.y, 6 + f * 2, '#ffc060', 0.5 + f * 0.3]); } }
          else if (d.t === 'bulbs') { if (L > 0.1) for (let k = 0; k < d.n; k++) { e.fillStyle = (k + ((time * 4) | 0)) % 3 ? '#ffe9a8' : '#a07840'; e.fillRect(ox + d.x + k * 3, d.y, 1, 1); } }
          else if (d.t === 'fire') { for (let k = 0; k < 5; k++) { const hh = 2 + ((h01((time * 12) | 0, k, 4) * 5) | 0); e.fillStyle = k % 2 ? '#ffb040' : '#ff7a30'; e.fillRect(ox + d.x - 2 + k, d.y - hh, 1, hh); } e.fillStyle = '#ffe890'; e.fillRect(ox + d.x - 1, d.y - 2, 2, 2); if (Math.random() < 0.08) parts.push({ x: camX * p + ox + d.x, y: d.y - 5, vx: (Math.random() - 0.5) * 8, vy: 14, a: 0, life: 1.2, p, s: 1, spark: 1 }); }
          else if (d.t === 'smoke') { if (Math.random() < (d.big ? 0.14 : d.small ? 0.03 : 0.07)) parts.push({ x: camX * p + ox + d.x, y: d.y, vx: 2 + Math.random() * 3, vy: d.big ? 5 : d.small ? 4 : 7, a: 0, life: d.big ? 9 : d.small ? 4 : 5, p, s: d.small ? 1 : 2, big: d.big }); }
          else if (d.t === 'petals') { if (Math.random() < (0.05 + Math.abs(wx.wind) * 0.08) * (d.rate ?? 1)) parts.push({ col: d.cols, x: camX * p + ox + d.x + (Math.random() - 0.5) * 2 * d.w, y: d.y + Math.random() * 12, vx: 3 + Math.random() * 5, vy: -(7 + Math.random() * 5), a: 0, life: 5.5, p, petal: 1 + ((Math.random() * 3) | 0), ph: Math.random() * 6 }); }
        }
        for (const g of c.glows) if (lit(g)) glowQ.push([ox + g.x, g.y, g.r * (p < 1 ? 1 : 1 + fog * 0.5), g.c, g.s]);
        if (p === 1) for (const g of c.pools) if (lit(g)) poolQ.push([ox + g.x, FEET + 1, g.w, g.c, g.s]);
      }
    });
    return list;
  };

  back('far', P_FAR, 0.6 + fog * 0.3);
  const mid = back('mid', P_MID, 0.3 + fog * 0.45, (s, list) => windy(s, list, time));
  // still water mirrors the sky
  const runs = [];
  for (const [c, x] of mid) for (const d of c.dyn) if (d.t === 'sea' && d.mirror) { const a = x + M + d.x, l = runs[runs.length - 1]; if (l && Math.abs(l[1] - a) <= 1 && l[2] === d.mirror) l[1] = a + d.w; else runs.push([a, a + d.w, d.mirror]); }
  if (quality < 1) for (const [a0, b0, m] of runs) {
    const a = Math.max(0, a0), bb = Math.min(W, b0);
    if (bb <= a) continue;
    for (let y = 121; y < 154; y++) { const dd = y - 120, src = Math.round(119 - dd * 2.4); if (src < 0) break; ctx.globalAlpha = m * (1 - dd / 52); ctx.drawImage(canvas, a, src, bb - a, 1, a + Math.round(Math.sin(time * 1.5 + y * 1.3) * (0.6 + dd / 16)), y, bb - a, 1); }
    ctx.globalAlpha = 1;
  }
  // sea glitter and the lighthouse
  for (const [c, x] of mid) for (const d of c.dyn) {
    const ox = x + M + d.x;
    if (d.t === 'sea') {
      const day = 1 - L;
      for (let k = 0; k < d.w / 5; k++) { const hv = h01(c.i, k, (time * 2.5 + k * 0.37) | 0); if (hv < 0.35) r(ox + ((hv * 2.86 * d.w) | 0), 122 + ((h01(k, c.i, 9) * 24) | 0), 2, 1, css(mix(cols.hor, [255, 255, 255], 0.3), 0.18 + day * 0.25)); }
      if (st.moon) for (let k = 0; k < 14; k++) { const yy = 121 + k * 2, sx = st.moon.x + (h01(k, (time * 3) | 0) - 0.5) * (5 + k * 1.6); if (sx > ox && sx < ox + d.w) r(sx | 0, yy, 2 + (k & 1), 1, `rgba(240,240,255,${0.55 * st.moon.a})`); }
    } else if (d.t === 'beam' && L > 0.15) {
      const a = time * 0.7 + d.ph, cs = Math.cos(a), len = 170 * cs, sp = 5 + Math.abs(len) * 0.11;
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,244,190,${0.1 * L * (0.6 + fog)})`;
      ctx.beginPath(); ctx.moveTo(ox, d.y); ctx.lineTo(ox + len, d.y - sp); ctx.lineTo(ox + len, d.y + sp); ctx.fill();
      if (Math.sin(a) > 0.9) fx.glow(ctx, ox, d.y, 36, '#fff0b0', L);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
  }
  // mist lying in the low ground
  const mistA = life.mist * (0.55 + 0.45 * (1 - L));
  const mist = (n, y0, a, band) => {
    if (a < 0.02) return;
    const sp = fx.sprite('#e6ecf4');
    // a soft layer lying along the ground, then drifting banks on top of it
    for (let k = 0; k < 5; k++) { ctx.fillStyle = `rgba(226,232,242,${Math.min(0.5, a * band * (0.05 + k * 0.035))})`; ctx.fillRect(0, y0 + 6 + k * 5, W, 34 - k * 5); }
    for (let k = 0; k < n; k++) { const span = W + 320, x = (((k * 97 + time * (k % 2 ? 2.4 : -1.8) - camX * (0.45 + k * 0.05)) % span) + span) % span - 200; ctx.globalAlpha = Math.min(1, a * (0.8 + (k % 3) * 0.2)); ctx.drawImage(sp, x, y0 + (k * 13) % 24, 260, 34); ctx.drawImage(sp, x + 40, y0 + 6 + (k * 7) % 18, 180, 26); }
    ctx.globalAlpha = 1;
  };
  mist(9, 112, mistA * 2.2, 1);
  const play = back('play', 1, fog * 0.22, (s, list) => {
    life.drawPlay(s, list, time, wx, px);
    for (const [c, x] of list) for (const d of c.dyn) if (d.t === 'cat') { const cx = x + M + d.x, y = d.y, tail = Math.sin(time * 1.3 + d.ph) > 0.5 ? 1 : 0; s.fillStyle = d.c; s.fillRect(cx, y - 3, 6, 3); s.fillRect(cx + 5, y - 5, 3, 3); s.fillRect(cx + 5, y - 6, 1, 1); s.fillRect(cx + 7, y - 6, 1, 1); s.fillRect(cx - 1 - tail, y - 4 - tail, 1, 3); s.fillRect(cx - 1, y - 2, 1, 1); }
      else if (d.t === 'horse' || d.t === 'deer') {
        // the horse comes over and keeps pace along the fence for a few steps
        let off = d.off || 0;
        if (d.t === 'horse') { const want = Math.abs(px - (x + M + d.x)) < 90 && !player.hidden ? clamp(px - (x + M + d.x), -34, 34) : 0, step = Math.sign(want - off) * Math.min(Math.abs(want - off), 20 * (time - (d.last || time))); d.moving = Math.abs(step) > 0.01; if (d.moving && !d.came && want) { d.came = 1; life.fired.push('horse'); } if (!want) d.came = 0; off = d.off = off + step; d.last = time; }
        quad(s, Math.round(x + M + d.x + off), d.y, d.t, d.c, time, d.ph, px - (x + M + d.x + off), d.moving);
      }
    windy(s, list, time);
  });
  // smoke drifts up from chimneys
  for (const p of parts) { const x = Math.round(p.x - camX * p.p), y = p.y | 0; if (p.spark) r(x, y, 1, 1, `rgba(255,190,90,${1 - p.a})`); else if (p.petal) { if (p.y < FEET + 12) r(x + Math.round(Math.sin(time * 2 + p.ph) * 2), y, 1, 1, css(mix((p.col || [[232, 180, 208], [244, 208, 224], [216, 152, 192]])[p.petal - 1], amb, 0.45), Math.min(1, (1 - p.a) * 3))); } else { const s = p.s + ((p.a * (p.big ? 5 : 2.5)) | 0); r(x, y, s, s, css(mix(mix(amb, [255, 255, 255], 0.35), cols.hor, 0.3), (p.breath ? 0.4 : 0.34) * (1 - p.a))); } }

  // wet ground mirrors the street
  const b = world.biomeAt(camX + W / 2), paved = b !== 'farm' && b !== 'forest' && b !== 'salt';
  const sw = world.spw(camX + W / 2), salt = sw.type === 'salt' ? sw.w * (1 - wx.cover * 0.6) : 0;
  if (quality < 2 || salt > 0.1) fx.reflect(ctx, canvas, time, Math.max(salt * 0.74, wx.wet * (1 - wx.cover) * (paved ? 0.36 : 0)), Math.max(salt * 0.74, wx.wet * (1 - wx.cover * 0.7) * (b === 'forest' || b === 'salt' ? 0 : 0.46)));

  // footprints and ripples
  for (const f of prints) { const fx2 = Math.round(f.x - camX), age = time - f.t; if (fx2 < -4 || fx2 > W + 4) continue;
    if (f.snow) { const fa = clamp(1 - age / 55) * wx.cover; r(fx2 - 1, f.y, 3, 2, `rgba(52,62,104,${0.85 * fa})`); r(fx2 - 1, f.y + 2, 3, 1, `rgba(240,246,255,${0.5 * fa})`); }
    else { const rr = Math.round(1 + age * 7); ctx.fillStyle = `rgba(210,225,255,${0.5 * (1 - age / 0.9)})`; ctx.fillRect(fx2 - rr, f.y, 1, 1); ctx.fillRect(fx2 + rr, f.y, 1, 1); ctx.fillRect(fx2 - rr + 1, f.y + 1, 1, 1); ctx.fillRect(fx2 + rr - 1, f.y + 1, 1, 1); } }
  // walker, street furniture, vehicles
  fx.composite(ctx, (s) => {
    transit.drawBack(s, camX, W, time, cov.rain);
    if (cat) drawCat(s, Math.round(cat.x - camX), cat, time, px);
    life.drawBack(s, camX, time, cov, player);
    player.draw(s, px, time, { ...cov, ...life.pose() });
    life.drawFront(s, camX, time, cov, player);
    for (const [c, x] of play) if (c.front) s.drawImage(c.front, x, 0);
    transit.drawFront(s, camX, W, player, time, cover().rain || cover().hood);
  }, mix(amb, [255, 236, 200], clamp(L * 0.18)), cols.hor, fog * 0.12);
  // on the salt the walker has a reflection too
  if (salt > 0.2 && !player.hidden) { ctx.save(); ctx.globalAlpha = salt * 0.42; ctx.setTransform(1, 0, 0, -1, 0, 2 * FEET + 1); ctx.drawImage(fx.S, px - 16, FEET - 40, 32, 40, px - 16, FEET - 40, 32, 40); ctx.restore(); }
  fx.emit(ctx, (e) => {
    transit.emitBack(e, camX, W, L);
    for (const [c, x] of play) for (const w of c.fwins) if (lit(w)) { e.fillStyle = w.c; e.fillRect(x + M + w.x, w.y, w.w, w.h); }
    transit.emitFront(e, camX, W, L, time);
  });
  transit.lights(camX, W, (x, y, rr, c, s) => glowQ.push([x - camX, y, rr, c, s]), (x, y, w, c, s) => poolQ.push([x - camX, y, w, c, s]));
  life.lights(camX, L, (x, y, rr, c, s) => glowQ.push([x - camX, y, rr, c, s]), (x, y, w, c, s) => poolQ.push([x - camX, y, w, c, s]));
  mist(7, 122, mistA * 1.5, 0.8);

  // light: pools on the ground, halos, bloom
  ctx.globalCompositeOperation = 'lighter';
  const gl = L * (0.8 + fog * 0.7 + wx.rain * 0.25 + wx.snow * 0.3);
  for (const g of poolQ) fx.pool(ctx, g[0], g[1], g[2], g[3], g[4] * L * (0.8 + wx.wet * 0.5 + wx.cover * 0.4));
  for (const g of glowQ) fx.glow(ctx, g[0], g[1], g[2], g[3], g[4] * gl * 0.5);
  // lamp cones show up in rain, snow and fog
  const cone = L * clamp(wx.rain * 0.7 + wx.snow * 0.7 + fog) * 0.12;
  if (cone > 0.01) for (const [c, x] of play) for (const d of c.dyn) if (d.t === 'cone' && L > (d.th ?? 0)) { const cx = x + M + d.x; ctx.fillStyle = css([255, 214, 150], cone); ctx.beginPath(); ctx.moveTo(cx - 2, d.y); ctx.lineTo(cx + 2, d.y); ctx.lineTo(cx + 20, d.y + d.h); ctx.lineTo(cx - 20, d.y + d.h); ctx.fill(); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (quality < 2) fx.bloom(ctx, 0.34 + fog * 0.3, quality ? 0 : 0.3 + fog * 0.5 + wx.rain * 0.1);

  // fireflies on quiet country nights
  if ((b === 'farm' || b === 'forest') && L > 0.6 && wx.rain < 0.1 && wx.snow < 0.1 && wx.cover < 0.2) {
    ctx.globalCompositeOperation = 'lighter';
    for (const f of flies) { const k = Math.sin(time * 1.1 + f.p * 3); if (k < 0.2) continue; const x = (((f.x + Math.sin(time * 0.3 + f.p) * 20 - camX * 1.1) % (W + 40)) + W + 40) % (W + 40) - 20, y = f.y + Math.sin(time * 0.5 + f.p * 2) * 8; r(x | 0, y | 0, 1, 1, css([210, 255, 120], k)); fx.glow(ctx, x, y, 5, '#d0ff80', k * 0.7); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  // near silhouettes
  const fgl = chunks('fg', P_FG);
  fx.composite(ctx, (s) => { for (const [c, x] of fgl) s.drawImage(c.base, x, 0); }, [amb[0] * 0.45, amb[1] * 0.45, amb[2] * 0.5], cols.hor, fog * 0.05);
  wx.draw(ctx, W, cols, L);
  if ((transit.prompt || life.spot) && !player.hidden) { const y = FEET - 27 - (cover().rain ? 9 : 0) + (Math.sin(time * 4) > 0 ? 1 : 0); r(px - 2, y, 5, 1, '#fff4c8'); r(px - 1, y + 1, 3, 1, '#fff4c8'); r(px, y + 2, 1, 1, '#fff4c8'); }
  // when you stop, the view tips up a little toward the sky
  const lift = Math.round(life.lift);
  if (lift > 0) { ctx.drawImage(canvas, 0, 0, W, H - lift, 0, lift, W, H - lift); ctx.drawImage(sky.c, 0, 0, W, 1, 0, 0, W, lift); }
  if (ep.stage >= 3) smear(clamp(ep.u));
  ctx.drawImage(fx.vig, 0, 0);
}

// in rain or snow the walker is never bare-headed: umbrella when it is coming down properly, hood otherwise
function cover() {
  const w = weather, umb = w.rain > 0.3;
  return { rain: umb, hood: !umb && (w.rain > 0.04 || w.snow > 0.04) };
}
function ln(s, x0, y0, x1, y1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  for (let e = dx + dy, n = 0; n < 80; n++) { s.fillRect(x0, y0, 1, 1); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
}
// everything the wind moves: turbines, windmill sails, pinwheels, socks, flags, washing, vanes, wind bells
function windy(s, list, time) {
  const w = weather.wind, aw = Math.abs(w), dir = w < 0 ? -1 : 1, spin = st.spin;
  for (const [c, cx] of list) for (const d of c.dyn) {
    const x = cx + M + d.x, y = d.y;
    if (x < -30 || x > W + 30) continue;
    if (d.t === 'turbine') { s.fillStyle = '#dcdfe6'; for (let k = 0; k < 3; k++) { const a = spin * 1.2 + d.ph + k * 2.0944; ln(s, x, y, x + Math.cos(a) * d.r, y + Math.sin(a) * d.r); } s.fillStyle = '#9aa0aa'; s.fillRect(x, y, 1, 1); }
    else if (d.t === 'sails') { for (let k = 0; k < 4; k++) { const a = spin * 0.45 + d.ph + k * 1.5708, ca = Math.cos(a), sa = Math.sin(a); s.fillStyle = '#5a4636'; ln(s, x, y, x + ca * d.r, y + sa * d.r); s.fillStyle = '#d8d0c0'; ln(s, x + ca * 5 - sa * 2, y + sa * 5 + ca * 2, x + ca * d.r - sa * 2, y + sa * d.r + ca * 2); ln(s, x + ca * 5 - sa * 3, y + sa * 5 + ca * 3, x + ca * d.r - sa * 3, y + sa * d.r + ca * 3); } }
    else if (d.t === 'pin') { const f = ((spin * 4 + d.ph) | 0) & 1; s.fillStyle = d.c[0]; if (f) { s.fillRect(x - 2, y, 5, 1); s.fillStyle = d.c[1]; s.fillRect(x, y - 2, 1, 5); } else { for (const k of [-2, -1, 1, 2]) s.fillRect(x + k, y + k, 1, 1); s.fillStyle = d.c[1]; for (const k of [-2, -1, 1, 2]) s.fillRect(x + k, y - k, 1, 1); } s.fillStyle = '#f4f0e0'; s.fillRect(x, y, 1, 1); }
    else if (d.t === 'sock') { const len = Math.round(4 + aw * 10), lift = Math.min(1, aw * 1.8); for (let i = 1; i <= len; i++) { const yy = y + Math.round((1 - lift) * i * 0.9 + Math.sin(time * 6 + i * 0.7) * 0.7 * lift); s.fillStyle = ((i / 3) | 0) % 2 ? '#f0ece4' : '#e8703a'; s.fillRect(x + dir * i, yy, 1, i > len - 3 ? 2 : 3); } }
    else if (d.t === 'flag') { const n = d.small ? 6 : 10, hh = d.small ? 3 : 5, lift = Math.min(1, aw * 2 + 0.15); for (let i = 1; i <= n; i++) { const yy = y + Math.round((1 - lift) * i * 0.8 + Math.sin(time * 5 - i * 0.8 + d.ph) * 1.3 * lift); s.fillStyle = d.c; s.fillRect(x + dir * i, yy, 1, hh); s.fillStyle = 'rgba(0,0,0,.18)'; if (Math.sin(time * 5 - i * 0.8 + d.ph) < -0.3) s.fillRect(x + dir * i, yy, 1, hh); } }
    else if (d.t === 'laundry') { for (const it of d.items) { const sh2 = w * 3.2 + Math.sin(time * 2.4 + it.dx) * aw * 2.2; s.fillStyle = it.c; for (let r2 = 0; r2 < it.h; r2++) s.fillRect(x + it.dx + Math.round((sh2 * r2) / it.h), y + r2, it.w, 1); s.fillStyle = '#5a4636'; s.fillRect(x + it.dx, y - 1, 1, 2); s.fillRect(x + it.dx + it.w - 1, y - 1, 1, 2); } }
    else if (d.t === 'vane') { s.fillStyle = '#30343a'; s.fillRect(x - 3, y, 7, 1); s.fillRect(x + dir * 3, y - 1, 1, 3); s.fillRect(x + dir * 2, y - 1, 1, 3); s.fillRect(x - dir * 3, y - 1, 1, 2); }
    else if (d.t === 'furin') { const off = Math.round(w * 2 + Math.sin(time * 3.3 + d.ph) * aw * 1.6); s.fillStyle = '#30343a'; s.fillRect(x, y, 1, 2); s.fillStyle = '#f0e8d8'; s.fillRect(x + off, y + 2, 1, 4); s.fillStyle = '#d85a48'; s.fillRect(x + off, y + 3, 1, 1); }
  }
}
// horse or deer standing in a field; it lifts its head when you come near
function quad(s, x, y, kind, c, time, ph, dx, moving) {
  const near = Math.abs(dx) < 60 || moving, graze = !near && Math.sin(time * 0.23 + ph) > -0.2, deer = kind === 'deer';
  const f = (a, b, w, h, col) => { s.fillStyle = col || c; s.fillRect(x + a, y + b, w, h); };
  const dk = deer ? '#5a4634' : '#2a2224';
  if (deer) { f(-6, -12, 11, 4); f(-6, -8, 1, 8); f(-4, -8, 1, 8); f(2, -8, 1, 8); f(4, -8, 1, 8); f(-7, -12, 1, 2, '#e8e0d0'); }
  else { const wk = moving ? (Math.sin(time * 9) > 0 ? 1 : -1) : 0; f(-8, -14, 15, 6); f(-8 + wk, -8, 2, 8); f(-5 - wk, -8, 2, 8); f(3 + wk, -8, 2, 8); f(5 - wk, -8, 2, 8); f(-8, -1, 2, 1, dk); f(5, -1, 2, 1, dk); const fl = Math.sin(time * 2.1 + ph) > 0.8 ? 1 : 0; f(-10 - fl, -13, 2, 7 - fl, dk); }
  if (graze) { if (deer) { f(4, -11, 2, 4); f(5, -8, 2, 4); f(6, -5, 3, 2); } else { f(6, -13, 3, 5); f(8, -9, 3, 5); f(9, -5, 4, 3); f(6, -14, 2, 4, dk); } }
  else if (deer) { f(4, -17, 2, 6); f(4, -19, 4, 3); f(4, -20 - (Math.sin(time * 3 + ph) > 0.9 ? 1 : 0), 1, 1); f(5, -22, 1, 2, dk); f(7, -22, 1, 2, dk); f(6, -23, 1, 1, dk); }
  else { f(5, -19, 3, 7); f(6, -22, 5, 3); f(10, -20, 1, 2); f(6, -23, 1, 1); f(4, -19, 2, 6, dk); }
}
function drawCat(s, x, cat, time, px) {
  const f = (a, b, w, h) => s.fillRect(x + (d > 0 ? a : -a - w + 1), FEET + 1 + b, w, h);
  let d = cat.d; s.fillStyle = cat.c;
  if (cat.state === 'sit' || (cat.state === 'with' && cat.still)) { d = px > x ? 1 : -1; f(-2, -5, 4, 5); f(0, -8, 3, 3); f(0, -9, 1, 1); f(2, -9, 1, 1); f(-3 - (Math.sin(time * 1.4) > 0.6 ? 1 : 0), -1, 2, 1); }
  else { const k = Math.sin(cat.ph) > 0 ? 1 : 0; f(-4, -5, 8, 3); f(3, -7, 3, 3); f(3, -8, 1, 1); f(5, -8, 1, 1); f(-3 + k, -2, 1, 2); f(-1 - k, -2, 1, 2); f(2 + k, -2, 1, 2); f(3 - k, -2, 1, 2); f(-5, -7, 1, 3); f(-6, -8, 1, 2); }
}

let last = 0, slow = 0, quality = +(q.get('q') || 0);
function frame(now) {
  const raw = (now - last) / 1000 || 0.016, dt = Math.min(0.05, raw); last = now;
  // only if the device is really struggling (under about 20 frames a second for ten seconds or more)
  // are the costliest effects dropped; they are not brought back mid-walk
  if (raw < 0.25 && st.time > 15 && quality < 2) { slow = raw > 0.05 ? slow + 1 : Math.max(0, slow - 3); if (slow > 200) { quality++; slow = 0; } }
  // one bad frame must never stop the game: whatever goes wrong, the next frame is still asked for
  try { update(dt); render(); } catch (e) { console.error(e); }
  requestAnimationFrame(frame);
}
resize(); start(); st.L = 0; st.sleep = 0;
window.adnate = { audio: sound, ep, get prints() { return prints; }, get catState() { return cat && cat.state; }, get quality() { return quality; }, get met() { return met; }, get gift() { return gift; }, answer, back, forth, get talk() { return talk; }, advanceTalk, get life() { return life; }, get sky() { return sky; }, find(t, layer = 'play') { for (let i = 0; i < 400; i++) for (const d of world.chunk(layer, i).dyn) if (d.t === t) return i * 256 + d.x; return null; }, get st() { return st; }, get world() { return world; }, get transit() { return transit; }, get player() { return player; }, get weather() { return weather; }, tick(n, dt = 1 / 15) { for (let i = 0; i < n; i++) update(dt); }, step(n, dt = 1 / 30) { for (let i = 0; i < n; i++) update(dt); render(); }, set cam(v) { camX = v; }, get cam() { return camX; }, board, held };
requestAnimationFrame(frame);
