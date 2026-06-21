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

/**
 * Iter-6: a persistent management designation the player paints onto cells.
 * Unlike the one-shot brush verbs (introduce / restore), a zone keeps acting
 * every tick until erased — real landscape management.
 *   none     -> no management (default; dynamics identical to iter-5)
 *   managed  -> mowed / grazed: woody recruitment is knocked back, holding the
 *               cell open (a meadow / clearing) against succession to forest
 *   buffer   -> a depolluting hedge zone: its woody cover phytoremediates,
 *               decaying contamination faster (a sink the city-edge pollution
 *               diffuses into, sparing the patch behind it)
 */
export type ZoneKind = "none" | "managed" | "buffer";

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
  /** Iter-5: surface water depth (0..1). A real, visible, structural thing —
   *  distinct from `moisture` (soil humidity). High water = open water (a pond /
   *  lake), mid = wetland/marsh, low = dry land. Starts at 0 (dry brownfield);
   *  the player digs it. */
  water: number;
  /** Iter-5: the basin / water table the cell holds toward (0..1). Digging a
   *  pond raises both `water` and `basin`; `water` then self-refills toward
   *  `basin` each tick, so a dug pond PERSISTS as a place while a diffused halo
   *  or a bare puddle (basin≈0) evaporates away. */
  basin: number;
  /** Iter-6: the player's persistent management designation for this cell.
   *  Defaults to "none" (no management) — with it, dynamics are byte-identical
   *  to iter-5, so all prior acceptance tests hold by construction. */
  zone: ZoneKind;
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
