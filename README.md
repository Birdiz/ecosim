# 🌱 EcoSim — Rewild the Edge (Prototype 1)

> *"Bring a dying landscape back to life — and keep it alive."*

A positive inversion of the Ndemic "Inc." formula (Plague Inc. / Rebel Inc. / After
Inc.): instead of spreading disease across a world, you bring **one peri-urban patch** —
a clear-cut / brownfield at the scruffy edge of a town — back to a living, balanced
ecosystem. Think **Terra Nil × Plague Inc.**

This repo is **Prototype 1**, whose only job is to answer one question:
**is the underlying ecological simulation fun?** (Headless-first, deliberately minimal art.)

## Concept (locked during inception)

| Decision | Choice |
| --- | --- |
| Setting | Rewild one place — a peri-urban patch; the **town edge** is the antagonist engine |
| Tension (long-term) | Balance & collapse (heartbeat) + escalating threats + disasters |
| Audience / tone | Hybrid — gentle surface, real systemic depth |
| Time model | Real-time + pause + 1×/2×/3× + "advance one season" |
| Economy | None yet — the only constraint is ecological consequence |
| Hero verbs | **Introduce species** + **Restore the substrate** (soil / water / decontaminate) |

## The simulation

Hybrid model: aggregate **Lotka–Volterra**-style population dynamics + vegetation
**succession** (grass → shrub → tree) + **abiotic stocks** (soil, moisture, contamination)
+ a light **spatial layer** (a 16×16 grid with neighbour diffusion, so life colonises
outward). Deterministic fixed-timestep with a seeded PRNG, so runs are reproducible and
unit-testable.

The first food web — grass/shrub/tree, rabbit/deer, fox/wolf — produces the three
canonical demonstrations on its own:

- **Succession:** a restored, planted patch grows into a forest and rebuilds its soil.
- **Overbrowse collapse:** unchecked deer keep the forest from ever establishing.
- **Trophic cascade:** reintroduce wolves → deer fall → the forest is released (the
  Yellowstone story), on a visible time lag.
- Plus: **trees need restored soil** (saplings die on degraded ground), and **pollution
  concentrates at the town edge**.

## Project layout

```
src/
  sim/      rng, types, species (the food web), world (peri-urban init), step (the model), metrics
  actions/  introduceSpecies, restoreSubstrate   (the two hero verbs)
  render/   grid (Canvas cell map), chart (populations over time)
  loop.ts   fixed-timestep clock (pause / 1×/2×/3×)
  main.ts   wires sim + render + UI controls + click-to-act
tests/      sim.spec.ts (deterministic assertions), explore.spec.ts (manual traces, skipped)
```

## Run it

```bash
npm install
npm run dev        # play it
npm test           # deterministic sim assertions (the canonical demos)
npm run build      # typecheck (strict) + production build
```

In the app: start paused → **🌿 Starter patch** (or restore soil/water and seed plants
yourself) → press ▶ and watch. Introduce deer, then wolves, and watch the cascade.

> Dev note: `window.__eco` exposes `{ world, step(n), pops(), abiotic() }` for poking the
> sim from the console. Harmless; not used by the game.

## Not in this prototype (later layers — the engine already supports them)

- Stewardship-points **economy**.
- **Escalating threats** from the town edge (invasive ornamentals, road-salt runoff,
  domestic cats predating songbirds, development pressure) — slow negative modifiers.
- **Disasters** (drought / fire / disease) — sudden negative modifiers.
- Real art / PixiJS, audio, save-load, multiple biomes.

## Parking lot (open design questions)

- Make the town edge **interactive** later (parks policy, cat curfews, runoff fixes) — a
  soft "Rebel Inc. stabilization" layer?
- Full-game **win condition**: hold a self-sustaining climax state stable for N years under
  active threats (protects the "and keep it alive" identity).
- Community / civic / educational framing (citizen science, real local data).
