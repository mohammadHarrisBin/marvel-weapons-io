// Client-side movement prediction and server reconciliation for the local player.
// Pure logic (no DOM, no timers) so it runs in the browser and in the tests.

/**
 * Keeps a short history of predicted positions tagged with the input sequence
 * number that was in flight, compares them with the server's authoritative
 * position when an acknowledgement arrives, and spreads any disagreement over
 * the next few frames instead of snapping.
 */
export class Predictor {
  constructor({ ignore = 0.12, snap = 6, maxHistory = 150 } = {}) {
    this.ignore = ignore;
    this.snap = snap;
    this.maxHistory = maxHistory;
    /** @type {{ s: number, x: number, z: number }[]} */
    this.history = [];
    this.corrX = 0;
    this.corrZ = 0;
    this.snaps = 0;
    this.corrections = 0;
  }

  reset(x, z) {
    this.history = [{ s: -1, x, z }];
    this.corrX = 0;
    this.corrZ = 0;
  }

  /** Record the predicted position for the most recently sent input sequence. */
  noteFrame(seq, x, z) {
    this.history.push({ s: seq, x, z });
    if (this.history.length > this.maxHistory) this.history.splice(0, this.history.length - this.maxHistory);
  }

  /**
   * Server said: after applying input `seq`, the player is at (sx, sz).
   * Returns { error, applied, snapX?, snapZ? }.
   */
  onAck(seq, sx, sz) {
    if (this.history.length === 0) return { error: 0, applied: false, snap: false };
    let ref = null;
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].s <= seq) {
        ref = this.history[i];
        break;
      }
    }
    if (!ref) return { error: 0, applied: false, snap: false };
    const ex = sx - ref.x;
    const ez = sz - ref.z;
    const mag = Math.hypot(ex, ez);
    if (mag < this.ignore) return { error: mag, applied: false, snap: false };
    if (mag > this.snap) {
      this.snaps++;
      return { error: mag, applied: false, snap: true, snapX: sx, snapZ: sz };
    }
    // Shift every prediction made after the acknowledged input, then ease the
    // accumulated offset back in over the next frames.
    for (const h of this.history) {
      if (h.s > seq) {
        h.x += ex;
        h.z += ez;
      }
    }
    this.corrX += ex;
    this.corrZ += ez;
    this.corrections++;
    return { error: mag, applied: true, snap: false };
  }

  /** Displacement to add to the predicted position this frame. */
  step(dt) {
    if (this.corrX === 0 && this.corrZ === 0) return { dx: 0, dz: 0 };
    const k = 1 - Math.exp(-10 * Math.max(0, dt));
    const dx = this.corrX * k;
    const dz = this.corrZ * k;
    this.corrX -= dx;
    this.corrZ -= dz;
    if (Math.abs(this.corrX) < 0.002) this.corrX = 0;
    if (Math.abs(this.corrZ) < 0.002) this.corrZ = 0;
    return { dx, dz };
  }
}
