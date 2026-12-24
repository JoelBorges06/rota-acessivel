import type { Obstacle, Point, Route, Result } from "./routing";
export type SearchResult = { extra: Route[]; partial: boolean };
export function detours(
  routes: Route[],
  limit: number | null,
  records: Obstacle[],
  preferences: string[],
  signal: AbortSignal,
  check: (point: Point, signal: AbortSignal) => Promise<Route[]>,
): Promise<SearchResult>;

export function needsDetour(
  best: Result | undefined,
  limit: number | null,
  preferences: string[],
): boolean;
