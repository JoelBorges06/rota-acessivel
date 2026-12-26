import type { Point, Obstacle } from "./routing";
export function unreported(
  path: Point[],
  alerts: Obstacle[],
): [number, number][];
export function confidence(
  result: import("./routing").Result,
  settled: boolean,
  gap: boolean,
): { level: string; confirmed: number; disputed: number };
