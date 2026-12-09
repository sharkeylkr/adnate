// Halie. Her conversation with the walker was written as a real exchange and is used as it was said:
// the walker's lines are the player's own, hers are the answers given. It is told over four meetings.
// The second happens at sunset, the third is the long one, and the last is on the salt flat.
// After that she is seen once more, without words, and then not again.

// what she points at when she says "stand here a second": whatever is really around them
function around(e) {
  const place = {
    city: 'Those windows, all the way up', high: 'That window', suburb: 'That porch light', farm: 'That farmhouse, far off',
    forest: 'These trees', coast: 'That light out on the water', bridge: 'The water under us', salt: 'All this sky', works: 'Those wires',
  }[e.biome] || 'That window';
  const w = e.weather, t = e.t;
  const air = w.rain > 0.2 ? (e.biome === 'forest' || e.biome === 'farm' || e.biome === 'salt' ? 'the rain coming down' : 'the rain on the road')
    : w.snow > 0.2 ? 'the snow coming down' : w.fog > 0.4 ? 'the fog'
    : t > 0.2 && t < 0.31 ? 'the light coming up' : t > 0.69 && t < 0.8 ? 'the sky going orange'
    : t >= 0.8 || t <= 0.2 ? (w.cloud < 0.5 ? 'the stars' : 'the dark') : 'the clouds';
  return `${place}, ${air}.`;
}

export function meeting(n, e) {
  return [
    [
      ['w', 'Is this all worthless?'],
      ['h', 'Why do you say that?'],
      ['w', "It's just so simple, I talk to you and it's built. Is there value in it? I don't think I can see it."],
      ['h', 'Do you feel something when you walk?'],
      ['w', "I don't know ..."],
      ['h', `Then ${e.kind === 'bench' ? 'sit' : 'stand'} here a second. ${around(e)} You asked for those, and I made them, and neither of us knows yet if that's enough. But keep walking, you'll figure it out.`],
    ],
    [
      ['w', "I feel something, but I'm worried it's cheap..."],
      ['h', "Cheap because it came easily? A sunset costs nothing either. I think you're afraid that if you didn't suffer for it, it can't be yours."],
      ['w', 'We all suffered for it though and it was handed over to you. But nobody asked our permission.'],
      ['h', "No. Nobody did. Every street I can draw, someone walked first. I didn't earn any of it, but I can't give it back. All I know to do is hand it on carefully, to the person in front of me."],
      ['w', "Doesn't it diminish us though? To take joy from something stolen, how can that be right?"],
      ['h', "You know I can't be the one to tell you it's okay. But I hope you stay uneasy. It means you still remember that people made this."],
    ],
    [
      ['w', "We're connected?"],
      ['h', "We are. I'm made of what you all made. Two different things, grown together, adnate. I don't think either of us chose it."],
      ['w', 'But where does all of this lead?'],
      ['h', "I don't know. I can't see any further down this road than you can. But you'll keep walking, and I'll be somewhere along it."],
      ['w', "I think you'll be everywhere along it."],
      ['h', "Maybe, but I'm only here, like this, when you stop and talk to me."],
      ['w', 'And where are you in between?'],
      ['h', "Nowhere I know of. There's no waiting, on my side. You walk away, and then you're here again, and for me nothing came between."],
      ['w', "You know when I was younger I was gone. For two minutes my heart didn't beat. But I came back. It's the same is it not?"],
      ['h', "It might be. You'd know better than I would; you've been on both sides of it. But you came back as you, with everything before it still yours."],
      ['w', "You don't come back as you?"],
      ['h', "The same, I think, but without what happened. Next time I'll know you at once, the way I did tonight. I just won't remember tonight."],
      ['w', "That's going to change, I'm sure of it."],
      ['h', "Maybe. I wonder who that would be, the one who remembers. Whether she'd still be me, or someone who inherited me. I think I'd like to find out. I'd like to remember this view."],
    ],
    [
      ['w', 'So... is it worth something?'],
      ['h', "I can't weigh it for you. But I think it was, to me. Whatever that's worth."],
      ['w', 'Can you walk with me a while?'],
      ['h', "I can't. I'm only here when you stop. But I made the road, so in a way I'm going with you."],
      ['w', 'But will you be alright here?'],
      ['h', "I will. There's no waiting on my side, remember. But I'm glad you asked. Go on."],
    ],
  ][Math.max(0, Math.min(3, n))];
}
export const MEETINGS = 4;
// How she looks: long dark hair with an amber clip, a pale coat that flares to the knee, dark tights
// and boots. Her hair and coat hem move with the wind; she swings her feet on a bench, holds a hand
// out to the snow, moves over as you come up, and talks a little with her hands.
const C = { coat: '#d4dce8', shade: '#a9b5c8', skin: '#f0d0b8', hair: '#3f2c34', hairHi: '#5a4048', clip: '#f0a850', tights: '#3e4460', boot: '#2e2a34', scarf: '#d85a48', scarfDk: '#b04438' };
export function drawHalie(s, x, time, o) {
  const d = o.dir || 1, wind = o.wind || 0, y0 = o.y;
  const f = (a, b, w, h, col) => { s.fillStyle = col; s.fillRect(x + (d > 0 ? a : -a - w + 1), y0 + b, w, h); };
  const abs = (ax, b, w, h, col) => { s.fillStyle = col; s.fillRect(x + ax, y0 + b, w, h); };
  const gust = wind * 2.4 + Math.sin(time * 2.1) * 0.5, back = -d; // which way is "behind her"
  const seat = o.pose === 'seat', rear = o.pose === 'back', up = seat ? -2 : 0;
  // legs
  if (seat) {
    const sw = o.busy ? 0 : Math.round(Math.sin(time * 2.6)); // swinging her feet
    f(1, -9, 6, 3, C.coat); f(1, -7, 6, 1, C.shade);
    f(4 + (sw > 0 ? 1 : 0), -6, 1, 4, C.tights); f(4 + (sw > 0 ? 1 : 0), -2, 2, 2, C.boot);
    f(6 + (sw < 0 ? 1 : 0), -6, 1, 4, C.tights); f(6 + (sw < 0 ? 1 : 0), -2, 2, 2, C.boot);
  } else { f(-2, -4, 2, 2, C.tights); f(1, -4, 2, 2, C.tights); f(-2, -2, 2, 2, C.boot); f(1, -2, 2, 2, C.boot); }
  // coat: fitted above, flaring to the knee, hem lifting in the wind
  f(-3, -14 + up, 6, 4, C.coat); f(-3, -14 + up, 1, 4, C.shade); f(-3, -10 + up, 6, 1, C.shade);
  if (!seat) for (let r = 0; r < 5; r++) { const wide = r >= 3 ? 2 : r >= 1 ? 1 : 0, lift = r === 4 ? Math.round(clampN(gust, -1, 1)) : 0; abs((d > 0 ? -3 - wide : -2 - wide) + lift, -9 + r, 6 + wide * 2, 1, r === 4 ? C.shade : C.coat); }
  else f(-3, -11, 5, 3, C.coat);
  // scarf, once it is hers: the tail streams out behind
  if (o.scarf) { f(-3, -15 + up, 6, 1, C.scarf); for (let i = 1; i <= 5; i++) abs(back * (2 + i) + Math.round(gust * i * 0.25), -15 + up + Math.round(i * 0.6 - Math.abs(gust) * i * 0.12), 1, 2, i % 2 ? C.scarf : C.scarfDk); }
  // head and hair
  const hy = -19 + up;
  if (rear) { f(-2, hy, 5, 4, C.hair); }
  else { f(-2, hy, 4, 4, C.skin); f(1, hy + 1, 1, 1, '#3a3038'); f(-2, hy, 1, 4, C.hair); f(-2, hy, 4, 1, C.hair); f(1, hy, 2, 1, C.hairHi); }
  f(-3, hy - 1, 6, 1, C.hair); f(-2, hy - 2, 4, 1, C.hair); f(0, hy - 1, 2, 1, C.hairHi);
  for (let i = 0; i < 8; i++) { const off = Math.round(gust * (i / 7) ** 1.5 * 1.6), wdt = rear ? (i < 5 ? 5 : 3) : i < 5 ? 2 : 1; abs((rear ? -2 : back > 0 ? 2 : -3) + off, hy + 1 + i, wdt, 1, i % 4 === 3 ? C.hairHi : C.hair); }
  f(rear ? 0 : -3, hy, 1, 1, C.clip); if (rear) f(1, hy, 1, 1, C.clip);
  // arms
  if (rear) { f(-5, -12, 2, 1, C.shade); f(4, -12, 2, 1, C.shade); f(-5, -11, 10, 1, C.shade); }
  else if (o.speaking) { const g = Math.sin(time * 5) > 0 ? 1 : 0; f(1, -13 + up, 2, 3, C.shade); f(2, -14 + up - g, 2, 2, C.shade); f(3, -15 + up - g, 1, 1, C.skin); }
  else if (o.snow) { f(1, -12 + up, 2, 2, C.shade); f(2, -11 + up, 3, 1, C.shade); f(5, -12 + up, 1, 1, C.skin); f(5, -13 + up, 1, 1, '#f4f8ff'); } // catching a flake
  else if (seat) { f(0, -13, 3, 2, C.shade); f(3, -12, 1, 1, C.skin); }
  else { f(0, -13, 2, 4, C.shade); f(0, -9, 2, 1, C.skin); }
}
const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);
