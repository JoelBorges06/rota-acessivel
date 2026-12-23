import type { Obstacle, Point, Route } from "./routing";
export type SearchResult = { extra: Route[]; partial: boolean };
export function detours(
  routes: Route[],
  limit: number,
  records: Obstacle[],
  preferences: string[],
  signal: AbortSignal,
  check: (point: Point, signal: AbortSignal) => Promise<Route[]>,
): Promise<SearchResult>;
