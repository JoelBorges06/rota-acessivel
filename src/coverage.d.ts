import type { Point, Obstacle } from "./routing";
export function unreported(
  path: Point[],
  alerts: Obstacle[],
): [number, number][];
