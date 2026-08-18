# Plants and Spiders — Night Garden

A wave-defence incremental built with vanilla JS and a 2D canvas. You grow plants
that pay out **Sap** every second, shoot the spiders that come to eat them, and
spend the Sap between waves. When the last pot goes bare the season ends and your
score becomes **Spores** — a permanent currency that makes the next season easier.

**Play:** https://adamgiebl.github.io/PlantsAndSpiders

```
A / D    move            Click   shoot
Space    jump            R       reload
E        sow a seed, or harvest a plant in full bloom
```

## The loop

1. **Grow.** Each pot fills a growth meter on its own and climbs through six
   stages. Stage 5 pays 52× what a fresh sprout does, so the whole game is about
   keeping plants alive long enough to get big.
2. **Defend.** Every wave, spiders drop out of the dark, latch onto a plant and
   chew its growth straight back off. Growth *is* the plant's health — the same
   number the economy runs on.
3. **Harvest.** A plant in full bloom can be cut for a lump of Sap. It drops back
   to stage 2, and every harvest permanently raises the multiplier on everything
   the garden earns. This is the engine of the run: without it income plateaus
   around wave 8; with it a season keeps climbing past wave 35.
4. **Spend.** The Potting Shed opens between waves with fifteen upgrades across
   the shotgun, the garden and your kit. Costs grow geometrically, so you commit
   to a lane.
5. **Prestige.** Season score converts to Spores, spent in the Greenhouse on
   eight permanent bonuses that apply to every season after.

### Spiders

| | behaviour |
|---|---|
| **Crawler** | the baseline; walks down and bites |
| **Scout** | small, fast, fragile — unlocks wave 3 |
| **Bruiser** | slow, armoured, hits hard — wave 5 |
| **Weaver** | rappels down a silk thread, swaying — wave 7 |
| **Spitter** | stops at range and lobs acid at your plants — wave 9 |
| **Broodmother** | a boss every 5th wave; spawns scouts while it advances |

### Things that are easy to miss

- The garden is lit by three lamps painted into a lighting mask. You can shoot
  them out — the garden really does go dark where the cone was. **Floodlights**
  makes broken ones flicker back on.
- Sap drops as glowing orbs you have to walk over. **Pollen Magnet** pulls them in
  from further away; at high levels collection is effectively automatic.
- **Trimmers** auto-harvests blooms and **Scarecrow** shoots on its own, so a
  well-built garden partly runs itself.
- Starting a wave early pays an "early bird" bounty scaled to the time you skip.
- When every pot is empty you get a twelve second countdown to sow one more seed
  before the season ends.

## Running it

```bash
npm install
npm run dev      # vite dev server
npm run build    # production build into dist/
npm run deploy   # build + publish dist/ to gh-pages
npm run art      # regenerate the fabricated SVG art
```

## Layout

```
index.html            all screens and the HUD markup
src/
  main.js             boot: load assets, then hand over to the title screen
  core/               canvas, input, asset loading, helpers
  audio/              sample playback plus a few synthesised effects
  game/
    balance.js        every tuning number in the game
    Game.js           phases, the frame loop, shooting, rendering
    RunState.js       one season's state and all derived stats
    save.js           localStorage persistence
  entities/           Character, Plant, Spider, Lamp, Turret, SapOrb, Scene
  fx/                 particles, floating text, camera shake, mask glows
  ui/                 HUD, Potting Shed, screens and the Greenhouse
tools/
  generate-art.mjs    fabricates the plant stages, spider sheets and icon set
public/               images, plants, spiders, icons, sounds, manifests
```

`tools/generate-art.mjs` writes the art the rework needed but the project never
had: plant stages 5 and 6 (procedurally built from serrated palmate leaves), a
two-frame spritesheet per spider species, the scarecrow, and the whole shop icon
set. It is deterministic — re-running it produces identical files.

## License

MIT
