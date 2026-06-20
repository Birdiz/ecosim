import type { SpeciesId, World } from "./types";
import { SPECIES, SPECIES_IDS } from "./species";
import { OPEN_WATER, WETLAND } from "./step";

export type Totals = Record<SpeciesId, number>;

/** Mean density of each species across all cells (0..popCap). */
export function meanPops(world: World): Totals {
  const t = {} as Totals;
  for (const id of SPECIES_IDS) t[id] = 0;
  for (const cell of world.cells) {
    for (const id of SPECIES_IDS) t[id] += cell.pop[id];
  }
  const n = world.cells.length || 1;
  for (const id of SPECIES_IDS) t[id] /= n;
  return t;
}

export interface Abiotic {
  soil: number;
  moisture: number;
  contamination: number;
  /** Iter-5: mean surface-water depth across the map. */
  water: number;
}

export function meanAbiotic(world: World): Abiotic {
  let soil = 0;
  let moisture = 0;
  let contamination = 0;
  let water = 0;
  for (const cell of world.cells) {
    soil += cell.soil;
    moisture += cell.moisture;
    contamination += cell.contamination;
    water += cell.water;
  }
  const n = world.cells.length || 1;
  return {
    soil: soil / n,
    moisture: moisture / n,
    contamination: contamination / n,
    water: water / n,
  };
}

/** Fraction of the map that is a real water feature (wetland or open water).
 *  Used for the wetland-biome readout and the HUD. */
export function waterCoverage(world: World): { wetland: number; open: number } {
  let wet = 0;
  let open = 0;
  for (const cell of world.cells) {
    if (cell.water >= OPEN_WATER) open += 1;
    else if (cell.water >= WETLAND) wet += 1;
  }
  const n = world.cells.length || 1;
  return { wetland: wet / n, open: open / n };
}

/**
 * A "thriving" species is established somewhere above a small threshold.
 * Used as the headline biodiversity readout — a self-sustaining, varied web
 * is the win we are chasing.
 */
export function biodiversity(world: World, threshold = 0.03): number {
  const t = meanPops(world);
  return SPECIES_IDS.reduce((n, id) => n + (t[id] >= threshold ? 1 : 0), 0);
}

// ---------------------------------------------------------------------------
// Iteration 2 — goal / scoring core ("Find the Balance").
// Pure functions over the existing metrics above; no new world state.
// ---------------------------------------------------------------------------

/** Win/lose calibration, shared by the UI, the goal machine, and the tests. */
export const WIN_SCORE = 75;
export const HOLD_FLOOR = 70;
export const LOSE_SCORE = 20;
export const SEASONS_TO_WIN = 12;
export const COLLAPSE_SEASONS = 3;
/** A web with no balanced apex predator cannot be a victory, however green it is
 *  (the iter-3 "a real food chain, not a lawn" gate). The balance sub-score's
 *  weight already keeps such a web well under this; the cap is an explicit
 *  backstop so the gate holds even if weights are retuned. */
export const NO_PREDATOR_CAP = 68;

export type HealthTier = "thriving" | "stable" | "recovering" | "stressed" | "collapsing";

export interface HealthBreakdown {
  cover: number;
  biodiversity: number;
  soil: number;
  purity: number;
  balance: number;
  score: number; // 0..100
  tier: HealthTier;
  stars: number; // 1..5
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const STARS: Record<HealthTier, number> = {
  thriving: 5,
  stable: 4,
  recovering: 3,
  stressed: 2,
  collapsing: 1,
};

export function tierOf(score: number): HealthTier {
  if (score >= WIN_SCORE) return "thriving";
  if (score >= 60) return "stable";
  if (score >= 45) return "recovering";
  if (score >= LOSE_SCORE) return "stressed";
  return "collapsing";
}

/** The healthy predator:prey density ratio. Both viable chains settle here in
 *  the real sim (fox/rabbit and wolf/(deer+rabbit) equilibria both ≈ 0.8). */
const PEAK_RATIO = 0.8;
/** Tolerance of the balance band, in natural-log-ratio units. */
const BAND_WIDTH = 0.7;
/** A predator below this fraction of the peak ratio isn't really controlling
 *  its prey — it can't unlock the win gate. */
const GATE_RATIO = 0.3 * PEAK_RATIO;

/**
 * A unimodal "balance" band over a predator:prey ratio (0..1). It PEAKS at 1
 * when the ratio is healthy (PEAK_RATIO) and falls off symmetrically in log
 * space for BOTH under-predation (prey unchecked) and over-predation (predator
 * overshoot crashing its prey) — so the score rewards genuine balance, not the
 * mere presence of a predator. A ratio of 0 (no predator) scores 0.
 */
function ratioBalance(ratio: number): number {
  if (ratio <= 0) return 0;
  const d = Math.log(ratio / PEAK_RATIO) / BAND_WIDTH;
  return Math.exp(-d * d);
}

/** Each predator's prey-density ratio and its balance-band score. */
function predatorBalance(p: Totals): {
  fox: number;
  wolf: number;
  foxRatio: number;
  wolfRatio: number;
} {
  const foxPrey = p.rabbit;
  const wolfPrey = p.deer + 0.55 * p.rabbit; // the generalist apex eats both
  const foxRatio = foxPrey > 0.02 ? p.fox / foxPrey : 0;
  const wolfRatio = wolfPrey > 0.02 ? p.wolf / wolfPrey : 0;
  return {
    fox: ratioBalance(foxRatio),
    wolf: ratioBalance(wolfRatio),
    foxRatio,
    wolfRatio,
  };
}

/** Which trophic levels (producer / herbivore / predator) are actually present. */
function trophicLevels(p: Totals, threshold = 0.03): number {
  const levels = new Set<string>();
  for (const id of SPECIES_IDS) if (p[id] >= threshold) levels.add(SPECIES[id].trophic);
  return levels.size;
}

/**
 * Composite Ecosystem Health (0..100) — iteration 3: composition-agnostic.
 * It rewards a *functioning, self-sustaining web* rather than one particular
 * climax, so a balanced meadow (grass→rabbit→fox) and a balanced forest
 * (…→deer→wolf) are both legitimate, winnable states. Sub-scores:
 *
 *   cover        living vegetative structure (grass counts; woody adds a bonus)
 *   biodiversity food-web completeness: trophic LEVELS present + species richness
 *   soil         restored fertility
 *   purity       freedom from city-edge contamination (unchanged formula)
 *   balance      best predator⇄prey pairing in a healthy ratio (fox/rabbit OR
 *                wolf/deer+rabbit) — generalized from iter-2's wolf-only term
 *
 * THE GATE: a web with no balanced apex predator cannot win. The balance weight
 * alone keeps such a web well under WIN_SCORE; NO_PREDATOR_CAP is an explicit
 * backstop. Calibrated against headless traces of the real sim.
 */
export function healthBreakdown(world: World): HealthBreakdown {
  const p = meanPops(world);
  const a = meanAbiotic(world);
  const count = biodiversity(world);

  const veg = p.grass + p.shrub + p.tree;
  const woody = p.shrub + p.tree;
  const cover = clamp01(0.65 * (veg / 0.55) + 0.35 * (woody / 0.4));

  const levels = trophicLevels(p);
  const biodiversityScore = clamp01(0.6 * (levels / 3) + 0.4 * ((count - 1) / 5));

  const soil = clamp01((a.soil - 0.3) / 0.6);
  const purity = clamp01((0.22 - a.contamination) / 0.22); // ~0.66 at the 0.075 floor

  const pb = predatorBalance(p);
  const balance = Math.max(pb.fox, pb.wolf);
  // The gate keys off the raw ratio, not the band: an OVER-predated web (high
  // ratio, low band score) still has a real predator controlling prey, so it
  // stays eligible — its low balance score just lowers the total honestly.
  const hasBalancedPredator =
    pb.foxRatio >= GATE_RATIO || pb.wolfRatio >= GATE_RATIO;

  let score =
    100 *
    (0.16 * cover + 0.22 * biodiversityScore + 0.16 * soil + 0.16 * purity + 0.3 * balance);
  if (!hasBalancedPredator) score = Math.min(score, NO_PREDATOR_CAP);
  const tier = tierOf(score);

  return {
    cover,
    biodiversity: biodiversityScore,
    soil,
    purity,
    balance,
    score,
    tier,
    stars: STARS[tier],
  };
}

export function ecosystemHealth(world: World): number {
  return healthBreakdown(world).score;
}

// ---------------------------------------------------------------------------
// Emergent biome recognition (iter-3). Biomes are NOT the win condition — the
// composite health is. They are recognition the patch *earns* as the web
// settles into a recognizable living community, surfaced as achievements.
// ---------------------------------------------------------------------------

export type Biome = "meadow" | "shrubland" | "forest" | "wetland";

/**
 * The biome(s) the patch currently qualifies as, by its dominant living
 * structure — but only once it is genuinely alive (≥2 species), so a bare
 * grass slick earns nothing. The terrestrial canopy layer is mutually exclusive
 * (meadow/shrubland/forest); wetland is an INDEPENDENT axis (iter-5) — a patch
 * can be a wet meadow or a wooded swamp — earned once a real share of the map
 * holds standing water.
 */
export function recognizedBiomes(world: World): Biome[] {
  const p = meanPops(world);
  if (biodiversity(world) < 2) return []; // earned, not handed out to a lawn
  const out: Biome[] = [];
  if (p.tree >= 0.1) out.push("forest");
  else if (p.shrub >= 0.12) out.push("shrubland");
  else if (p.grass >= 0.2) out.push("meadow");
  const wc = waterCoverage(world);
  if (wc.wetland + wc.open >= 0.12) out.push("wetland");
  return out;
}

export interface LimitingFactor {
  key: "soil" | "cover" | "balance" | "biodiversity" | "purity" | "thriving";
  hint: string;
}

/**
 * The single most useful "do this next" nudge. Biome-aware: a thriving patch is
 * told it's thriving (not to grow trees), and the balance hint names whichever
 * herbivore is actually unchecked.
 */
export function limitingFactor(world: World): LimitingFactor {
  const b = healthBreakdown(world);
  const p = meanPops(world);

  if (b.score >= WIN_SCORE) {
    return { key: "thriving", hint: "Thriving — hold the balance and keep it alive." };
  }

  const rabbitsUnchecked = p.rabbit >= 0.05 && p.fox < 0.25 * p.rabbit;
  const deerUnchecked = p.deer >= 0.02 && p.wolf < 0.4 * p.deer;
  const balanceHint = deerUnchecked
    ? "Deer are unchecked — introduce wolves to release the forest."
    : rabbitsUnchecked
      ? "Rabbits are unchecked — introduce foxes to balance the meadow."
      : "No apex predator yet — a balanced food chain needs one to thrive.";

  const candidates: { key: LimitingFactor["key"]; value: number; hint: string }[] = [
    { key: "soil", value: b.soil, hint: "Soil is poor — restore soil near your plantings." },
    {
      key: "cover",
      value: b.cover,
      hint: "Sparse cover — grow more plants; shrubs and trees raise it fastest.",
    },
    { key: "balance", value: b.balance, hint: balanceHint },
    { key: "biodiversity", value: b.biodiversity, hint: "Thin food web — introduce more species across the levels." },
    { key: "purity", value: b.purity, hint: "Pollution is high — decontaminate near the town edge." },
  ];
  candidates.sort((x, y) => x.value - y.value);
  return { key: candidates[0].key, hint: candidates[0].hint };
}
