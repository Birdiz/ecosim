import { createWorld } from "./sim/world";
import { step, SEASON_TICKS, OPEN_WATER, WETLAND, MOW_CANOPY_IMMUNE } from "./sim/step";
import { SPECIES, SPECIES_IDS } from "./sim/species";
import type { Cell, SpeciesId, ZoneKind } from "./sim/types";
import {
  meanPops,
  meanAbiotic,
  biodiversity,
  healthBreakdown,
  limitingFactor,
  ecosystemHealth,
  recognizedBiomes,
  waterCoverage,
  SEASONS_TO_WIN,
  COLLAPSE_SEASONS,
} from "./sim/metrics";
import { createGoalState, updateGoal } from "./sim/goal";
import type { GoalPhase } from "./sim/goal";
import { introduceSpecies } from "./actions/introduceSpecies";
import { restoreSubstrate } from "./actions/restoreSubstrate";
import type { RestoreKind } from "./actions/restoreSubstrate";
import { paintZone } from "./actions/manageZone";
import { SimClock } from "./loop";
import type { Speed } from "./loop";
import { drawGrid, ZONE_COLORS } from "./render/grid";
import { drawChart } from "./render/chart";
import type { Series } from "./render/chart";

const GRID = 16;
const PX = 24;
const HISTORY_MAX = 600;

type Tool =
  | { kind: "introduce"; species: SpeciesId }
  | { kind: "restore"; restore: RestoreKind }
  | { kind: "zone"; zone: ZoneKind };

let seed = 1;
let world = createWorld(GRID, GRID, seed);
let tool: Tool = { kind: "introduce", species: "grass" };
let painting = false;
const clock = new SimClock();
const history = new Map<SpeciesId, number[]>();
SPECIES_IDS.forEach((id) => history.set(id, []));

let goal = createGoalState();
let lastSeason = 0;
let prevPhase: GoalPhase = "playing";

// ---- DOM scaffold ----
const app = document.getElementById("app")!;
app.innerHTML = `
  <header class="hero">
    <h1>🌱 EcoSim — Rewild the Edge</h1>
    <p>Bring a dying patch at the edge of town back to life — and keep it in balance. Prototype: proving the simulation is fun.</p>
  </header>
  <section class="stage">
    <div class="objective" id="objective">🎯 Grow <b>any</b> self-sustaining food web — meadow, shrubland or forest — to <b>Thriving</b> and hold the balance for ${SEASONS_TO_WIN} seasons. A real chain needs a predator at the top.</div>
    <canvas id="grid" width="${GRID * PX}" height="${GRID * PX}"></canvas>
    <div class="legend" id="legend"></div>
    <div class="controls" id="time"></div>
    <p class="hint">Click or drag on the map to apply the selected tool. The violet edge at the top is the <b>town</b> — pollution bleeds in from there. <b>Dig a pond</b> 💧 to carve real water — it persists, wets the soil around it, and a big enough one becomes a wetland. Paint a <b>zone</b> to manage the land: 🌾 mow/graze holds a patch open against the forest; 🛡️ plant a hedge buffer near the town to soak up the pollution bleeding in. Start paused: restore the ground &amp; seed plants, then press play and watch the web find (or lose) its balance.</p>
  </section>
  <aside class="side">
    <div class="group"><h3>Introduce species</h3><div class="controls" id="species"></div></div>
    <div class="group"><h3>Restore substrate</h3><div class="controls" id="restore"></div></div>
    <div class="group"><h3>Manage zones</h3><div class="controls" id="zones"></div></div>
    <div class="group"><h3>Readout</h3><div class="readout" id="readout"></div></div>
    <div class="group"><h3>Populations over time</h3><canvas id="chart" width="336" height="150"></canvas></div>
  </aside>
  <div class="overlay hidden" id="overlay"></div>
`;

const gridCanvas = document.getElementById("grid") as HTMLCanvasElement;
const chartCanvas = document.getElementById("chart") as HTMLCanvasElement;
const gctx = gridCanvas.getContext("2d")!;
const cctx = chartCanvas.getContext("2d")!;
const readout = document.getElementById("readout")!;
const overlay = document.getElementById("overlay")!;

// ---- map legend (colours mirror render/grid.ts cellColor) ----
const legendBox = document.getElementById("legend")!;
(
  [
    ["rgb(124,106,80)", "Bare soil"],
    ["rgb(166,196,103)", "Meadow"],
    ["rgb(95,158,88)", "Shrubland"],
    ["rgb(47,107,61)", "Forest"],
    ["rgb(78,150,150)", "Wetland"],
    ["rgb(74,150,196)", "Open water"],
    ["rgb(150,128,160)", "Pollution"],
    [ZONE_COLORS.managed, "Mown zone"],
    [ZONE_COLORS.buffer, "Hedge buffer"],
  ] as [string, string][]
).forEach(([color, label]) => {
  const span = document.createElement("span");
  span.innerHTML = `<i class="chip" style="background:${color}"></i>${label}`;
  legendBox.appendChild(span);
});

// ---- tool buttons ----
const toolButtons: HTMLButtonElement[] = [];
function selectTool(t: Tool, btn: HTMLButtonElement): void {
  tool = t;
  toolButtons.forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
}

const speciesBox = document.getElementById("species")!;
SPECIES_IDS.filter((id) => SPECIES[id].introducible).forEach((id) => {
  const b = document.createElement("button");
  b.innerHTML = `<span class="swatch" style="background:${SPECIES[id].color}"></span>${SPECIES[id].name}`;
  b.addEventListener("click", () => selectTool({ kind: "introduce", species: id }, b));
  speciesBox.appendChild(b);
  toolButtons.push(b);
  if (id === "grass") b.classList.add("active");
});

const restoreBox = document.getElementById("restore")!;
const restoreLabels: Record<RestoreKind, string> = {
  soil: "🟫 Soil",
  water: "💧 Dig pond",
  decontaminate: "🧪 Decontaminate",
};
(Object.keys(restoreLabels) as RestoreKind[]).forEach((kind) => {
  const b = document.createElement("button");
  b.textContent = restoreLabels[kind];
  b.addEventListener("click", () => selectTool({ kind: "restore", restore: kind }, b));
  restoreBox.appendChild(b);
  toolButtons.push(b);
});

// ---- zone tools (iter-6): persistent management designations ----
const zonesBox = document.getElementById("zones")!;
const zoneLabels: { zone: ZoneKind; label: string; swatch?: string }[] = [
  { zone: "managed", label: "🌾 Mow / graze", swatch: ZONE_COLORS.managed },
  { zone: "buffer", label: "🛡️ Hedge buffer", swatch: ZONE_COLORS.buffer },
  { zone: "none", label: "🚫 Erase zone" },
];
zoneLabels.forEach(({ zone, label, swatch }) => {
  const b = document.createElement("button");
  b.innerHTML = swatch
    ? `<span class="swatch" style="background:${swatch}"></span>${label}`
    : label;
  b.addEventListener("click", () => selectTool({ kind: "zone", zone }, b));
  zonesBox.appendChild(b);
  toolButtons.push(b);
});

// ---- time controls ----
const timeBox = document.getElementById("time")!;
const speedButtons = new Map<Speed, HTMLButtonElement>();
function setSpeed(s: Speed): void {
  clock.speed = s;
  speedButtons.forEach((b, sp) => b.classList.toggle("active", sp === s));
}
function addTimeButton(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.textContent = label;
  b.addEventListener("click", onClick);
  timeBox.appendChild(b);
  return b;
}
([
  [0, "⏸ Pause"],
  [1, "▶ 1×"],
  [2, "▶▶ 2×"],
  [3, "▶▶▶ 3×"],
] as [Speed, string][]).forEach(([s, label]) => {
  speedButtons.set(s, addTimeButton(label, () => setSpeed(s)));
});
addTimeButton("⏭ +1 season", () => {
  for (let i = 0; i < SEASON_TICKS; i++) step(world);
  pushHistory();
  advanceGoal();
  updateOverlay();
});
addTimeButton("🌿 Starter patch", () => starterPatch());
addTimeButton("↺ Reset", () => reset());
setSpeed(0);

// ---- interaction ----
function cellFromEvent(e: PointerEvent): { x: number; y: number } {
  const r = gridCanvas.getBoundingClientRect();
  const x = Math.floor(((e.clientX - r.left) / r.width) * GRID);
  const y = Math.floor(((e.clientY - r.top) / r.height) * GRID);
  return {
    x: Math.max(0, Math.min(GRID - 1, x)),
    y: Math.max(0, Math.min(GRID - 1, y)),
  };
}
function applyTool(e: PointerEvent): void {
  const { x, y } = cellFromEvent(e);
  if (tool.kind === "introduce") introduceSpecies(world, x, y, tool.species);
  else if (tool.kind === "restore") restoreSubstrate(world, x, y, tool.restore);
  else paintZone(world, x, y, tool.zone);
}
gridCanvas.addEventListener("pointerdown", (e) => {
  painting = true;
  applyTool(e);
});
gridCanvas.addEventListener("pointermove", (e) => {
  if (painting) applyTool(e);
  showCellTip(e);
});
gridCanvas.addEventListener("pointerleave", () => {
  tip.classList.add("hidden");
  gridCanvas.style.cursor = "";
});
window.addEventListener("pointerup", () => {
  painting = false;
});

// ---- cell inspector: per-cell metrics on hover ----
const tip = document.createElement("div");
tip.className = "cell-tip hidden";
document.body.appendChild(tip);

function terrainLabel(cell: Cell): string {
  if (cell.water >= OPEN_WATER) return "💧 Open water";
  if (cell.water >= WETLAND) return "🌿 Wetland";
  const { grass, shrub, tree } = cell.pop;
  if (tree >= 0.1) return "🌳 Forest";
  if (shrub >= 0.12) return "🌿 Shrubland";
  if (grass >= 0.1) return "🌼 Meadow";
  return "🟫 Bare ground";
}

function showCellTip(e: PointerEvent): void {
  const { x, y } = cellFromEvent(e);
  const cell = world.cells[y * GRID + x];
  // Signal that mow/graze won't apply to an established forest cell (it'll be the
  // future cut/prune tool's job), so the click reads as a deliberate no-op.
  const mowBlocked =
    tool.kind === "zone" && tool.zone === "managed" && cell.pop.tree >= MOW_CANOPY_IMMUNE;
  gridCanvas.style.cursor = mowBlocked ? "not-allowed" : "";
  const species = SPECIES_IDS.filter((id) => cell.pop[id] >= 0.01)
    .map(
      (id) =>
        `<div><span class="swatch" style="background:${SPECIES[id].color}"></span>${SPECIES[id].name} <b>${cell.pop[id].toFixed(2)}</b></div>`,
    )
    .join("");
  // A closed, established canopy is immune to mowing — you graze out regen, you
  // don't fell a standing forest. Flag it so the player understands why the tool
  // isn't reopening that cell.
  const managedLabel =
    cell.pop.tree >= MOW_CANOPY_IMMUNE
      ? `<div class="tip-zone">🌾 Mown zone <span class="tip-note">— canopy too established to mow</span></div>`
      : `<div class="tip-zone">🌾 Mown / grazed zone</div>`;
  const zoneLabel: Record<ZoneKind, string> = {
    none: "",
    managed: managedLabel,
    buffer: `<div class="tip-zone">🛡️ Hedge buffer zone</div>`,
  };
  tip.innerHTML = `
    <div class="tip-head">${terrainLabel(cell)} <span class="tip-xy">(${x}, ${y})</span></div>
    ${zoneLabel[cell.zone]}
    <div class="tip-abio">Soil ${pct(cell.soil)} · Moisture ${pct(cell.moisture)} · Water ${pct(cell.water)} · Pollution ${pct(cell.contamination)}</div>
    ${species || `<div class="tip-empty">no species here</div>`}`;
  const flipX = e.clientX > window.innerWidth - 240;
  tip.style.left = `${flipX ? e.clientX - 224 : e.clientX + 16}px`;
  tip.style.top = `${Math.min(e.clientY + 16, window.innerHeight - 140)}px`;
  tip.classList.remove("hidden");
}

function starterPatch(): void {
  const c = Math.floor(GRID / 2);
  for (let y = c - 2; y <= c + 2; y++) {
    for (let x = c - 2; x <= c + 2; x++) {
      restoreSubstrate(world, x, y, "soil", 0);
      restoreSubstrate(world, x, y, "water", 0);
    }
  }
  introduceSpecies(world, c, c, "grass", 2);
  introduceSpecies(world, c, c, "shrub", 1);
}

function reset(): void {
  seed += 1;
  world = createWorld(GRID, GRID, seed);
  history.forEach((arr) => (arr.length = 0));
  goal = createGoalState();
  lastSeason = 0;
  prevPhase = "playing";
  overlay.classList.add("hidden");
  setSpeed(0);
}

// ---- history + readout ----
function pushHistory(): void {
  const p = meanPops(world);
  for (const id of SPECIES_IDS) {
    const arr = history.get(id)!;
    arr.push(p[id]);
    if (arr.length > HISTORY_MAX) arr.shift();
  }
}

// Advance the goal once for every season boundary crossed since last check.
// Called from both the frame loop AND the "+1 season" button (which bypasses it).
function advanceGoal(): void {
  const nowSeason = Math.floor(world.season);
  while (lastSeason < nowSeason && goal.phase === "playing") {
    lastSeason += 1;
    updateGoal(goal, world);
  }
}

// Show/hide the win/lose modal; pause exactly once on the transition.
function updateOverlay(): void {
  if (goal.phase === prevPhase) return;
  prevPhase = goal.phase;
  if (goal.phase === "playing") {
    overlay.classList.add("hidden");
    return;
  }
  setSpeed(0);
  const b = healthBreakdown(world);
  const stars = "★".repeat(b.stars) + "☆".repeat(5 - b.stars);
  const wonBiomes = recognizedBiomes(world);
  const wonLabel: Record<string, string> = {
    meadow: "wildflower meadow",
    shrubland: "shrubland",
    forest: "forest",
    wetland: "wetland",
  };
  const habitatWord = wonBiomes.length
    ? wonBiomes.map((bi) => wonLabel[bi]).join(" & ")
    : "living ecosystem";
  overlay.innerHTML =
    goal.phase === "won"
      ? `<div class="card win"><h2>🌳 Thriving!</h2><p>You held a balanced <b>${habitatWord}</b> for ${SEASONS_TO_WIN} seasons.</p><p class="final">Health ${Math.round(b.score)} · <span class="stars">${stars}</span></p><button id="ov-reset">Play again</button></div>`
      : `<div class="card lose"><h2>🥀 The patch collapsed</h2><p>${goal.lastDipReason ?? "The ecosystem couldn't recover."}</p><button id="ov-reset">Try again</button></div>`;
  overlay.classList.remove("hidden");
  overlay
    .querySelector<HTMLButtonElement>("#ov-reset")!
    .addEventListener("click", () => reset());
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
function renderReadout(): void {
  const p = meanPops(world);
  const a = meanAbiotic(world);
  const b = healthBreakdown(world);
  const wc = waterCoverage(world);
  const rows = SPECIES_IDS.map(
    (id) =>
      `<div><span class="swatch" style="background:${SPECIES[id].color}"></span>${SPECIES[id].name} <b>${p[id].toFixed(2)}</b></div>`,
  ).join("");
  const stars = "★".repeat(b.stars) + "☆".repeat(5 - b.stars);
  const biomes = recognizedBiomes(world);
  const biomeLabels: Record<string, string> = {
    meadow: "🌼 Meadow",
    shrubland: "🌿 Shrubland",
    forest: "🌳 Forest",
    wetland: "💧 Wetland",
  };
  const habitat = biomes.length
    ? biomes.map((bi) => biomeLabels[bi]).join(" · ")
    : "— still bare";
  const heldPct = Math.round((goal.heldSeasons / SEASONS_TO_WIN) * 100);
  const remaining = Math.max(0, COLLAPSE_SEASONS - goal.collapseSeasons);
  const collapse =
    b.tier === "collapsing"
      ? `<div class="danger">⚠ Collapsing — ${remaining} season${remaining === 1 ? "" : "s"} to recover</div>`
      : "";
  const hint =
    goal.phase === "playing"
      ? `<div class="hint-action">➡ ${limitingFactor(world).hint}</div>`
      : "";
  readout.innerHTML = `
    <div class="health-gauge">
      <div class="bar tier-${b.tier}"><div class="bar-fill" style="width:${Math.round(b.score)}%"></div></div>
      <div class="health-line">Health <b>${Math.round(b.score)}</b> · <span class="tier-name">${b.tier}</span> <span class="stars">${stars}</span></div>
    </div>
    <div class="held">Thriving held <b>${goal.heldSeasons}/${SEASONS_TO_WIN}</b><div class="bar held-bar"><div class="bar-fill" style="width:${heldPct}%"></div></div></div>
    ${collapse}
    ${hint}
    <div class="habitat">Habitat: <b>${habitat}</b></div>
    <div class="abiotic">Season ${world.season.toFixed(1)} · Soil ${pct(a.soil)} · Moisture ${pct(a.moisture)} · Water ${pct(wc.open + wc.wetland)} · Pollution ${pct(a.contamination)} · Biodiversity ${biodiversity(world)}/${SPECIES_IDS.length}</div>
    ${rows}
  `;
}

// ---- main animation frame ----
let last = 0;
function frame(t: number): void {
  if (last === 0) last = t;
  const dt = Math.min(0.25, (t - last) / 1000);
  last = t;

  const steps = clock.advance(dt, () => step(world));
  if (steps > 0) {
    pushHistory();
    advanceGoal();
  }
  updateOverlay();

  drawGrid(gctx, world, PX);
  const series: Series[] = SPECIES_IDS.map((id) => ({
    color: SPECIES[id].color,
    data: history.get(id)!,
  }));
  drawChart(cctx, chartCanvas.width, chartCanvas.height, series);
  renderReadout();

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug handle for headless verification (harmless; not used by the game itself).
(window as unknown as { __eco?: unknown }).__eco = {
  get world() {
    return world;
  },
  step: (n = 1) => {
    for (let i = 0; i < n; i++) step(world);
  },
  pops: () => meanPops(world),
  abiotic: () => meanAbiotic(world),
  health: () => ecosystemHealth(world),
  goal: () => goal,
};
