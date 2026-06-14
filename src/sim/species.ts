import type { SpeciesDef, SpeciesId } from "./types";

/**
 * The first food web. Data-driven so adding species later is cheap.
 *
 *   producers:  grass -> shrub -> tree   (ecological succession)
 *   herbivores: rabbit (grass), deer (shrubs + tree saplings)
 *   predators:  fox (rabbit), wolf (deer)
 *
 * The deer -> tree-sapling browse link is the trophic-cascade lever:
 * unchecked deer prevent forest recovery; wolves release it.
 */
export const SPECIES: Record<SpeciesId, SpeciesDef> = {
  grass: {
    id: "grass",
    name: "Grasses & forbs",
    trophic: "producer",
    color: "#a6c267",
    diffusion: 0.12,
    introAmount: 0.25,
    introducible: true,
  },
  shrub: {
    id: "shrub",
    name: "Shrubs",
    trophic: "producer",
    color: "#5f9e58",
    diffusion: 0.06,
    introAmount: 0.18,
    introducible: true,
  },
  tree: {
    id: "tree",
    name: "Trees",
    trophic: "producer",
    color: "#2f6b3d",
    diffusion: 0.03,
    introAmount: 0.12,
    introducible: true,
  },
  rabbit: {
    id: "rabbit",
    name: "Rabbits",
    trophic: "herbivore",
    color: "#d9c2a3",
    diffusion: 0.16,
    introAmount: 0.12,
    introducible: true,
  },
  deer: {
    id: "deer",
    name: "Deer",
    trophic: "herbivore",
    color: "#c8772e",
    diffusion: 0.13,
    introAmount: 0.1,
    introducible: true,
  },
  fox: {
    id: "fox",
    name: "Foxes",
    trophic: "predator",
    color: "#e0612b",
    // Iter-3 (3b): foxes are territorial — they disperse slower than their prey,
    // so they stay with the rabbits instead of bleeding into empty cells and
    // starving. (Lower than rabbit's 0.16; was 0.15.)
    diffusion: 0.08,
    introAmount: 0.06,
    introducible: true,
  },
  wolf: {
    id: "wolf",
    name: "Wolves",
    trophic: "predator",
    color: "#8a8f99",
    diffusion: 0.1,
    introAmount: 0.05,
    introducible: true,
  },
};

export const SPECIES_IDS = Object.keys(SPECIES) as SpeciesId[];

export const PRODUCERS = SPECIES_IDS.filter((id) => SPECIES[id].trophic === "producer");
export const HERBIVORES = SPECIES_IDS.filter((id) => SPECIES[id].trophic === "herbivore");
export const PREDATORS = SPECIES_IDS.filter((id) => SPECIES[id].trophic === "predator");
