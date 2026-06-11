/**
 * Fixed-timestep clock. The simulation advances in discrete ticks; this clock
 * decides HOW MANY ticks to run for a given amount of real elapsed time, so the
 * dynamics are independent of frame rate. Rendering stays decoupled (the caller
 * draws every animation frame regardless of how many ticks ran).
 */
export type Speed = 0 | 1 | 2 | 3;

export class SimClock {
  speed: Speed = 0;
  /** Ticks per real second at 1x. Lowered to 2 for contemplative pacing:
   *  with SEASON_TICKS=48 that is ~24s per season at 1x (12s @2x, 8s @3x). */
  base = 2;
  private acc = 0;

  /** Advance by `dtSeconds` of real time, running `stepOnce` per tick.
   *  Returns the number of ticks executed. */
  advance(dtSeconds: number, stepOnce: () => void): number {
    if (this.speed <= 0) {
      this.acc = 0;
      return 0;
    }
    this.acc += dtSeconds * this.base * this.speed;
    let n = 0;
    // Clamp catch-up so a backgrounded tab can't run thousands of ticks at once.
    while (this.acc >= 1 && n < 60) {
      stepOnce();
      this.acc -= 1;
      n++;
    }
    return n;
  }
}
