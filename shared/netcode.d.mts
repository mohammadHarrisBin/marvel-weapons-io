export interface PredictorAck {
  error: number;
  applied: boolean;
  snap: boolean;
  snapX?: number;
  snapZ?: number;
}

export class Predictor {
  constructor(opts?: { ignore?: number; snap?: number; maxHistory?: number });
  corrX: number;
  corrZ: number;
  snaps: number;
  corrections: number;
  reset(x: number, z: number): void;
  noteFrame(seq: number, x: number, z: number): void;
  onAck(seq: number, sx: number, sz: number): PredictorAck;
  step(dt: number): { dx: number; dz: number };
}
