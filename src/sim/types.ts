/** The species in the first food web (clear-cut peri-urban temperate forest). */
export type SpeciesId =
  | "grass"
  | "shrub"
  | "tree"
  | "rabbit"
  | "deer"
  | "fox"
  | "wolf";

export type Trophic = "producer" | "herbivore" | "predator";

export interface SpeciesDef {
  id: SpeciesId;
  name: string;
  trophic: Trophic;
  /** CSS color for rendering / legend. */
  color: string;
  /** 0..1 fraction of the gradient a population spreads to neighbours each tick. */
  diffusion: number;
  /** Default amount added to a cell when the player introduces this species. */
  introAmount: number;
  /** Whether the player can directly introduce it (hero verb 1). */
  introducible: boolean;
}

/** One grid cell: abiotic stocks (0..1) plus population densities (>= 0). */
export interface Cell {
  soil: number;
  moisture: number;
  contamination: number;
  pop: Record<SpeciesId, number>;
}

export interface World {
  width: number;
  height: number;
  /** Row-major, length = width * height. */
  cells: Cell[];
  /** Whole simulation ticks elapsed. */
  ticks: number;
  /** Elapsed time expressed in seasons (ticks / SEASON_TICKS). */
  season: number;
}
