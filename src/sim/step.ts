import type { Cell, SpeciesId, World } from "./types";
import { SPECIES, SPECIES_IDS } from "./species";
import { edgeProximity } from "./world";

/** Ticks that make up one displayed "season".
 *  48 ticks at base=2 ticks/sec => ~24s per season at 1x (contemplative pacing).
 *  Per-tick PARAMS are unchanged, so tick-counted tests stay valid. */
export const SEASON_TICKS = 48;

const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;
const clamp01 = (v: number): number => clamp(v, 0, 1);

/** Water-depth thresholds that classify a cell's habitat. Shared by the sim
 *  (drowning + dynamics), the metrics (wetland biome) and the renderer, so the
 *  three never disagree on where a pond/wetland begins. */
export const OPEN_WATER = 0.55;
export const WETLAND = 0.2;

/**
 * All tunable constants in one place. Rates are per-tick (the fixed timestep
 * already baked in), so explicit Euler integration stays stable as long as they
 * are modest. Tuned so the three canonical demonstrations separate clearly.
 */
export const PARAMS = {
  // --- producer growth / mortality ---
  rGrass: 0.45,
  rShrub: 0.3,
  rTree: 0.26,
  mGrass: 0.015,
  mShrub: 0.008,
  mTree: 0.003,
  /** Extra mortality that only bites when suitability falls below envFloor. */
  stress: 0.18,
  envFloor: 0.3,
  /** Facilitation: a lone producer still grows at this fraction of full rate;
   *  the rest is unlocked by the successional stage below it. */
  facilFloor: 0.55,
  /** Trees cannot establish below this soil fertility (saplings die). */
  treeSoilMin: 0.35,
  /** Iter-4: stratified shading of grass. Grass is only PARTIALLY shaded by
   *  scattered shrubs (it persists in the gaps as a grass+shrub mosaic, so the
   *  rabbits that feed on it don't starve overnight), but FULLY shaded by a
   *  closed tree canopy (which legitimately excludes it — the forest climax).
   *  This turns the old instant collapse into a slow, legible succession. */
  shadeShrub: 0.55,
  shadeTree: 1.0,

  // --- herbivory (consumption coefficients) ---
  rabbitGrass: 0.45,
  /** Iter-4: rabbits also browse young woody shoots (shrub seedlings). Two
   *  effects: a brake on shrub RECRUITMENT (lagomorphs suppress woody
   *  establishment — slows, never arrests: established shrubs out-mass the
   *  browsing), and a FALLBACK food that keeps rabbits (and thus foxes) from
   *  crashing the moment grass thins during the transition. Small + low value:
   *  woody browse is a supplement, not a staple. */
  rabbitShrub: 0.06,
  rabbitShrubValue: 0.4,
  deerGrass: 0.08,
  deerShrub: 0.3,
  deerTree: 0.5, // the cascade lever: deer suppress tree saplings hard

  // --- herbivore vital rates ---
  convRabbit: 0.85,
  mRabbit: 0.06,
  /** Iter-3: rabbits self-limit far less, so the meadow carries a prey base
   *  dense enough to feed a fox (the old 0.3 starved every predator). */
  selfRabbit: 0.12,
  convDeer: 0.9,
  mDeer: 0.05,
  selfDeer: 0.35,

  // --- predation (per-predator conversion / vital rates; attack & prey value
  //     live in the PREDATION link table below) ---
  /** Iter-3: leaner, more efficient fox so the rabbit→fox chain closes, and a
   *  lower self-limit lets foxes reach a density that actually controls rabbits
   *  (the meadow's own little trophic cascade — grass recovers under foxes).
   *  Tuned (3b) so the break-even prey density (mFox / (convFox·attack) ≈ 0.088)
   *  sits well BELOW the ~0.12 rabbit density a partly-restored map actually
   *  carries — otherwise foxes hover at break-even and read as "dying" in play,
   *  even though the idealized uniform-meadow equilibrium looked fine. */
  convFox: 0.8,
  mFox: 0.035,
  selfFox: 0.18,
  convWolf: 0.7,
  mWolf: 0.05,
  selfWolf: 0.2,

  // --- abiotic ---
  soilBuild: 0.02,
  soilErode: 0.01,
  /** Vegetation cover above which bare-soil erosion stops entirely. */
  erosionCoverFull: 0.35,
  moistRate: 0.04,
  baseMoist: 0.42,
  moistVegBonus: 0.34,
  contamDecay: 0.04,
  edgeContam: 0.006,

  // --- spatial diffusion ---
  contamDiffuse: 0.04,
  /** Iter-5: soil moisture seeps laterally, so a pond keeps the soil around it
   *  damp — this is what spreads the riparian halo out beyond the standing
   *  water. A uniform moisture field diffuses to itself (no-op), so dry-land /
   *  uniform-world behaviour is unchanged. */
  moistDiffuse: 0.08,

  // --- water / hydrology (iter-5) ---
  /** Thresholds on water DEPTH that classify a cell's habitat.
   *  water ≥ openWater  → open water (pond/lake): terrestrial plants drown.
   *  wetland ≤ w < open → wetland/marsh: saturated, lush, recognized biome.
   *  w < wetland        → dry land: normal terrestrial succession. */
  openWater: OPEN_WATER,
  wetland: WETLAND,
  /** Groundwater refill: water relaxes (strongly) toward the cell's `basin`
   *  (water table) each tick. A dug pond (basin high) is spring-fed and PERSISTS
   *  as a place even as it seeps into its banks; a halo / bare puddle (basin≈0)
   *  is drained back toward 0 by the same term. This is what makes water
   *  structural rather than a transient sprinkle. */
  waterFill: 0.2,
  /** Base evaporation of standing water toward 0, before retention. */
  waterEvap: 0.06,
  /** Deep water resists evaporation (volume/surface ratio). */
  evapDepthDamp: 0.55,
  /** Riparian bank vegetation (neighbour cover) resists evaporation — vegetate
   *  the banks and the pond holds a touch fuller; bare banks let it recede. */
  evapVegDamp: 0.5,
  /** Lateral seepage of surface water to neighbours — wets the banks (the halo)
   *  and lets a fresh dig spill into a pond shape. */
  waterDiffuse: 0.08,
  /** How strongly local surface water lifts the soil-moisture target (the
   *  riparian productivity halo). With water=0 this term vanishes, so dry-land
   *  behaviour is byte-identical to iter-4. */
  waterMoistBonus: 1.0,
  /** Extra mortality on terrestrial producers submerged in open water. */
  drownMort: 0.2,

  // safety bound on any population density
  popCap: 3,
};

/**
 * The food web as an open graph (iter-3): predators have a prey LIST, not a
 * single prey. `attack` is the mass-action capture coefficient; `value` is how
 * nourishing that prey is to the predator (small prey feed it less per capture).
 *
 *   fox  → rabbit            (specialist)
 *   wolf → deer + rabbit     (generalist apex: subsidizes on rabbits when deer
 *                             are scarce; the deer link is unchanged from iter-2
 *                             so the wolf→deer cascade behaves identically)
 *
 * Adding a link is one line here — no change to the integrator.
 */
export const PREDATION: {
  pred: SpeciesId;
  prey: SpeciesId;
  attack: number;
  value: number;
}[] = [
  { pred: "fox", prey: "rabbit", attack: 0.5, value: 1.0 },
  { pred: "wolf", prey: "deer", attack: 0.55, value: 1.0 },
  // Iter-4: the wolf crops rabbits harder (0.32→0.6). Iter-4's stratified shading
  // keeps grass — and thus rabbits — denser in mixed/woody patches; without this
  // bump the mesopredator no longer suppresses its shared prey below the fox's
  // break-even, and B2's wolf-excludes-fox realism breaks. Only active where a
  // wolf AND rabbits coexist (A1/A2/B2) — the wolf-free meadow and rabbit-free
  // forest are untouched.
  { pred: "wolf", prey: "rabbit", attack: 0.6, value: 0.55 },
];

/** Stress mortality kicks in only as suitability drops below envFloor. */
function stressMort(env: number): number {
  return PARAMS.stress * Math.max(0, PARAMS.envFloor - env);
}

/**
 * Advance the world by exactly one tick. Two passes:
 *   A) local dynamics within each cell (LV + succession + abiotic),
 *   B) spatial diffusion of mobile populations and of contamination.
 * Pure with respect to the cell grid: pass A reads only current state.
 */
export function step(world: World): void {
  const { width, height, cells } = world;
  const P = PARAMS;

  // ---- Pass A: local dynamics ----
  const afterLocal: Cell[] = new Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const ep = edgeProximity(height, Math.floor(i / width));

    const grass = c.pop.grass;
    const shrub = c.pop.shrub;
    const tree = c.pop.tree;
    const rabbit = c.pop.rabbit;
    const deer = c.pop.deer;
    const fox = c.pop.fox;
    const wolf = c.pop.wolf;
    const { soil, moisture, contamination, water, basin } = c;

    // Environmental suitability per producer (0..1).
    const envGrass =
      clamp01(0.35 + 0.65 * soil) * moisture * (1 - 0.5 * contamination);
    const facShrub = P.facilFloor + (1 - P.facilFloor) * clamp01(grass * 3);
    const envShrub = clamp01(soil) * moisture * (1 - 0.7 * contamination) * facShrub;
    const soilForTree = clamp01((soil - P.treeSoilMin) / (1 - P.treeSoilMin));
    const facTree = P.facilFloor + (1 - P.facilFloor) * clamp01(shrub * 3);
    const envTree = soilForTree * moisture * (1 - 0.9 * contamination) * facTree;

    // Asymmetric competition: taller plants shade shorter ones. Iter-4: grass
    // feels a scattered shrub only partially (shadeShrub) but a tree canopy
    // fully (shadeTree) — so grass coexists with shrubland but is excluded by
    // closed forest.
    const occGrass = clamp01(grass + P.shadeShrub * shrub + P.shadeTree * tree);
    const occShrub = clamp01(shrub + tree);
    const occTree = clamp01(tree);

    // Herbivory (amount of each plant eaten this tick).
    const eatGrassRabbit = P.rabbitGrass * rabbit * grass;
    const eatShrubRabbit = P.rabbitShrub * rabbit * shrub; // iter-4: browse woody seedlings
    const eatGrassDeer = P.deerGrass * deer * grass;
    const eatShrubDeer = P.deerShrub * deer * shrub;
    const eatTreeDeer = P.deerTree * deer * tree;

    // Iter-5: surface water gates ALL terrestrial life — plants AND animals.
    // landFrac ramps from 1 on dry ground to 0 at open-water depth (growth
    // choked off, dispersal blocked); drown is the extra loss of anything still
    // sitting past the open-water line. Open water is simply not habitat for our
    // land species (rabbits/foxes/deer/wolves), so they don't establish on a
    // pond — aquatic life is a later iteration. With water=0 both vanish, so
    // dry-land dynamics are identical to iter-4.
    const landFrac = clamp01(1 - water / P.openWater);
    const drown = P.drownMort * clamp01((water - P.openWater) / (1 - P.openWater));

    // Producer growth (logistic, suitability-gated, water-gated).
    const gGrass = P.rGrass * grass * envGrass * (1 - occGrass) * landFrac;
    const gShrub = P.rShrub * shrub * envShrub * (1 - occShrub) * landFrac;
    const gTree = P.rTree * tree * envTree * (1 - occTree) * landFrac;

    const dGrass = (P.mGrass + stressMort(envGrass) + drown) * grass;
    const dShrub = (P.mShrub + stressMort(envShrub) + drown) * shrub;
    const dTree = (P.mTree + stressMort(envTree) + drown) * tree;

    const nGrass = grass + gGrass - dGrass - eatGrassRabbit - eatGrassDeer;
    const nShrub = shrub + gShrub - dShrub - eatShrubDeer - eatShrubRabbit;
    const nTree = tree + gTree - dTree - eatTreeDeer;

    // Predation over the open food-web graph: each link removes `attack·pred·prey`
    // from the prey and feeds `value·attack·pred·prey` into the predator's intake.
    const localPop = { grass, shrub, tree, rabbit, deer, fox, wolf };
    const preyLoss = { rabbit: 0, deer: 0 };
    const predIntake = { fox: 0, wolf: 0 };
    for (const link of PREDATION) {
      const caught = link.attack * localPop[link.pred] * localPop[link.prey];
      preyLoss[link.prey as "rabbit" | "deer"] += caught;
      predIntake[link.pred as "fox" | "wolf"] += link.value * caught;
    }

    // Herbivores (intake -> births, minus mortality, self-limit, predation).
    const deerIntake = 0.5 * eatGrassDeer + eatShrubDeer + 1.2 * eatTreeDeer;

    // (`- drown * X`: terrestrial animals can't persist on open water either.)
    const nRabbit =
      rabbit +
      P.convRabbit * (eatGrassRabbit + P.rabbitShrubValue * eatShrubRabbit) -
      P.mRabbit * rabbit -
      P.selfRabbit * rabbit * rabbit -
      preyLoss.rabbit -
      drown * rabbit;
    const nDeer =
      deer +
      P.convDeer * deerIntake -
      P.mDeer * deer -
      P.selfDeer * deer * deer -
      preyLoss.deer -
      drown * deer;

    // Predators (births from converted intake, minus mortality and self-limit).
    const nFox =
      fox + P.convFox * predIntake.fox - P.mFox * fox - P.selfFox * fox * fox - drown * fox;
    const nWolf =
      wolf +
      P.convWolf * predIntake.wolf -
      P.mWolf * wolf -
      P.selfWolf * wolf * wolf -
      drown * wolf;

    // Abiotic stocks.
    const vegCover = clamp01(grass + shrub + tree);
    // Iter-3: grassland builds soil too (deep-rooted prairie sod), so a held
    // meadow keeps fertile ground instead of slowly eroding.
    const buildFactor = clamp01(0.45 * grass + 0.6 * shrub + 1.0 * tree);
    // Bare-soil erosion fades out as cover approaches erosionCoverFull.
    const bare = clamp01(1 - vegCover / P.erosionCoverFull);
    const nSoil =
      soil + P.soilBuild * buildFactor * (1 - soil) - P.soilErode * bare * soil;
    // Iter-5: surface water lifts the local soil-moisture target (the riparian
    // halo) on top of the woody-cover bonus. water=0 ⇒ identical to iter-4.
    const moistTarget =
      P.baseMoist + P.waterMoistBonus * water + P.moistVegBonus * clamp01(shrub + tree);
    const nMoist = moisture + P.moistRate * (moistTarget - moisture);
    const nContam = contamination - P.contamDecay * contamination + P.edgeContam * ep;

    afterLocal[i] = {
      soil: clamp01(nSoil),
      moisture: clamp01(nMoist),
      contamination: clamp01(nContam),
      water, // iter-5: dynamics added in step 2; carried through for now
      basin,
      pop: {
        grass: clamp(nGrass, 0, P.popCap),
        shrub: clamp(nShrub, 0, P.popCap),
        tree: clamp(nTree, 0, P.popCap),
        rabbit: clamp(nRabbit, 0, P.popCap),
        deer: clamp(nDeer, 0, P.popCap),
        fox: clamp(nFox, 0, P.popCap),
        wolf: clamp(nWolf, 0, P.popCap),
      },
    };
  }

  // ---- Pass B: spatial diffusion (no-flux boundary) ----
  const final: Cell[] = new Array(cells.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const c = afterLocal[i];
      const nb: Cell[] = [];
      if (x > 0) nb.push(afterLocal[i - 1]);
      if (x < width - 1) nb.push(afterLocal[i + 1]);
      if (y > 0) nb.push(afterLocal[i - width]);
      if (y < height - 1) nb.push(afterLocal[i + width]);
      const n = nb.length || 1;

      // Open-water cells refuse ALL terrestrial life: neither plants nor animals
      // disperse onto a pond from its banks (without this, grass — and then the
      // rabbits/foxes that follow it — accumulate on open water). landFrac=1 on
      // dry land ⇒ diffusion unchanged there.
      const landFracTarget = clamp01(1 - c.water / P.openWater);

      const pop = {} as Record<SpeciesId, number>;
      for (const id of SPECIES_IDS) {
        const d = SPECIES[id].diffusion;
        let sum = 0;
        for (const m of nb) sum += m.pop[id];
        const mean = sum / n;
        const delta = d * (mean - c.pop[id]) * landFracTarget;
        pop[id] = clamp(c.pop[id] + delta, 0, P.popCap);
      }

      let csum = 0;
      let msum = 0;
      let wsum = 0;
      let bankVeg = 0;
      for (const m of nb) {
        csum += m.contamination;
        msum += m.moisture;
        wsum += m.water;
        bankVeg += clamp01(m.pop.grass + m.pop.shrub + m.pop.tree);
      }
      const contamination = clamp01(
        c.contamination + P.contamDiffuse * (csum / n - c.contamination),
      );
      const moisture = clamp01(
        c.moisture + P.moistDiffuse * (msum / n - c.moisture),
      );

      // Iter-5 hydrology: water refills toward its basin (a dug pond persists),
      // evaporates (less when deep, less behind a vegetated bank), and diffuses
      // laterally into neighbours (the wet halo). A halo/bare cell has basin≈0,
      // so refill turns negative and it drains back toward dry land.
      const w0 = c.water;
      const retain = clamp01(P.evapDepthDamp * w0 + P.evapVegDamp * (bankVeg / n));
      const fill = P.waterFill * (c.basin - w0);
      const diffuseW = P.waterDiffuse * (wsum / n - w0);
      const evap = P.waterEvap * w0 * (1 - retain);
      const water = clamp01(w0 + fill + diffuseW - evap);

      final[i] = {
        soil: c.soil,
        moisture,
        contamination,
        water,
        basin: c.basin,
        pop,
      };
    }
  }

  world.cells = final;
  world.ticks += 1;
  world.season = world.ticks / SEASON_TICKS;
}
