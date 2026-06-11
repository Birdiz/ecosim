import type { SpeciesId, World } from "./types";
import { SPECIES_IDS } from "./species";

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
}

export function meanAbiotic(world: World): Abiotic {
  let soil = 0;
  let moisture = 0;
  let contamination = 0;
  for (const cell of world.cells) {
    soil += cell.soil;
    moisture += cell.moisture;
    contamination += cell.contamination;
  }
  const n = world.cells.length || 1;
  return { soil: soil / n, moisture: moisture / n, contamination: contamination / n };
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

/**
 * Composite Ecosystem Health (0..100) from the existing metrics only.
 * Weighted: woody cover, biodiversity, soil, purity, and predator/prey balance —
 * the last rewards the wolf trophic cascade, which is the only way to hold a high
 * score with deer present. Calibrated against headless traces of the real sim.
 */
export function healthBreakdown(world: World): HealthBreakdown {
  const p = meanPops(world);
  const a = meanAbiotic(world);
  const biod = biodiversity(world);

  const cover = clamp01((0.6 * (p.shrub + p.tree)) / 0.45 + (0.4 * p.tree) / 0.18);
  const biodiversityScore = clamp01((biod - 2) / 4); // 2 -> 0, 6+ -> 1
  const soil = clamp01((a.soil - 0.3) / 0.6);
  const purity = clamp01((0.22 - a.contamination) / 0.22); // ~0.66 at the 0.075 floor
  const balance = p.deer < 0.02 ? 0.5 : clamp01(p.wolf / (0.4 * p.deer));

  const score =
    100 *
    (0.28 * cover + 0.24 * biodiversityScore + 0.2 * soil + 0.16 * purity + 0.12 * balance);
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

export interface LimitingFactor {
  key: "soil" | "cover" | "balance" | "biodiversity" | "purity";
  hint: string;
}

/** The weakest sub-score → the single most useful "do this next" nudge. */
export function limitingFactor(world: World): LimitingFactor {
  const b = healthBreakdown(world);
  const p = meanPops(world);
  const candidates: { key: LimitingFactor["key"]; value: number; hint: string }[] = [
    { key: "soil", value: b.soil, hint: "Soil is poor — restore soil near your plantings." },
    { key: "cover", value: b.cover, hint: "Not enough woody cover — grow shrubs, then trees." },
    {
      key: "balance",
      value: b.balance,
      hint:
        p.deer >= 0.02 && p.wolf < 0.4 * p.deer
          ? "Deer are unchecked — introduce wolves to release the forest."
          : "Bring the food web into balance.",
    },
    { key: "biodiversity", value: b.biodiversity, hint: "Low biodiversity — introduce more species." },
    { key: "purity", value: b.purity, hint: "Pollution is high — decontaminate near the town edge." },
  ];
  candidates.sort((x, y) => x.value - y.value);
  return { key: candidates[0].key, hint: candidates[0].hint };
}
