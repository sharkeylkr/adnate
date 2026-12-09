# adnate

Game about ai by ai.

Play it: https://sharkeylkr.github.io/adnate/

A small procedural pixel-art world to walk through. No goals, no score: tower blocks at night,
lit windows on a far farmhouse in the rain, a warm bar on a snowy street.

Hold your phone sideways and open `index.html` from any static web server.

## Controls

- Hold the right side of the screen to walk on, the left side to wander back. Let go to stand and watch.
- Add it to your phone's home screen to play full screen.
- Double-tap a side to keep strolling that way hands-free; tap once to stop. A stroll pauses for a few seconds at each stop.
- In each place one bench or railing, the one with the best view, offers to let you sit or lean for a while; touch either side to walk on. Stay, and something small changes.
- At a stop, a button appears: wait for the bus, tram or train, or take the bike. Rides only go forward, from a route's left-hand stop to its right-hand one.
- Now and then someone is at a bench or railing ahead. Stop beside her to talk: tap your line to say it. A faint mark at the left of the words lets you read the exchange before.
- `sound` turns on generated ambience (rain, wind, footsteps, engines, a murmuring bar) and muffled music from some venues. 
- Keyboard: arrow keys or A/D to walk, space or enter to board.

Every time the game is opened it makes a new world. Time of day and weather drift on their own.

## Running locally

    python3 -m http.server 8000

then open http://localhost:8000. There is no build step and there are no dependencies or image/audio assets;
everything is drawn and synthesised in the browser.

For looking at a particular scene, query parameters pin things in place:
`?biome=city|high|suburb|farm|forest|coast|bridge|salt|works`, `?time=dawn|day|dusk|bluehour|night|midnight`,
`?weather=clear|cloudy|rain|storm|snow|fog`, `?x=1234`, and `?seed=some-name` to get the same world again.

## Layout

- `js/main.js` loop, input, frame pipeline
- `js/world.js` biomes, chunk cache for each parallax layer, ground, vehicle routes
- `js/structures.js` buildings, trees and street furniture
- `js/sky.js`, `js/weather.js`, `js/lights.js` sky, rain/snow/fog, ambient tint, glow, bloom, reflections
- `js/player.js`, `js/vehicles.js` the walker, stops and rides
- `js/life.js` resting, passers-by, dogs, people sheltering, mist
- `js/halie.js` Halie's conversation, told over four meetings
- `js/audio.js` ambience
- `js/rng.js`, `js/palette.js` seeded noise, colour ramps, pixel font

## Licence

GNU General Public License v3.0. See `LICENSE`.
