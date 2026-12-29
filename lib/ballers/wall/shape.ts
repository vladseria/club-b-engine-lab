// A cut goal as it travels: its shape and version, for the server that cuts it (./cut.ts) and the wall that draws it. Apart
// from the cutter, which brings the match engine's rules with it and stays on the server.

/** Bumped when the cut's shape or its rules change: it is part of the address, so every cache starts again. */
export const CUT_VERSION = 1;
export const PITCH_W = 300, PITCH_L = 480;

export interface GoalCut {
  v: typeof CUT_VERSION;
  /** The goal's time in the replay (ms): with the match, the goal's identity. */ at: number;
  /** The side it counts for. */ side: 0 | 1;
  score: [number, number];
  og?: 1;
  /** Index in `men` of whoever is credited (an own goal: the man it went in off). */ by: number;
  /** His short name as it was that night. */ name: string;
  /** The strike (or the last touch before it went in). */ shot: number;
  men: [side: 0 | 1, number: number][];
  /** The scoring side's touches: when, who, and where the ball was. */ touch: [t: number, man: number, x: number, y: number][];
  /** Frame times: the first, then steps. */ t: number[];
  /** Per man then the ball: x then y, each the first value then steps. */ p: number[][];
}

export const unsteps = (v: readonly number[]) => { let s = 0; return v.map(x => (s += x)); };
