export type Point = [number, number];
export type Obstacle = { type: string; p: Point; id?: string };
export type Route = { path: Point[]; m: number; min: number };
export type Result = { route: Route; alerts: Obstacle[]; priority: Obstacle[] };
export function rank(
  routes: Route[],
  records: Obstacle[],
  preferences: string[],
): Result[];
