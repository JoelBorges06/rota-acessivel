export type Point = [number, number];
export function playback(
  path: Point[],
  destination?: Point,
): (meters: number) => {
  position: Point;
  progress: ReturnType<typeof track>;
  bearing: number | null;
};
export function locate(
  path: Point[],
  point: Point,
): { nearest: number; remaining: number; total: number; at: number };
export function track(
  path: Point[],
  point: Point,
  destination?: Point,
  previous?: number,
): ReturnType<typeof locate> & { direct: number };
export function navigationBearing(
  path: Point[],
  fix: ReturnType<typeof track>,
  accuracy: number,
  motion: { heading?: number | null; speed?: number | null },
  previous?: number | null,
): number | null;
export function routeBearing(
  path: Point[],
  fix: ReturnType<typeof track>,
  accuracy: number,
): number | null;
export function offRoute(
  path: Point[],
  point: Point,
  accuracy: number,
): boolean;
export function deviationMonitor(): (outside: boolean, now: number) => boolean;
export function navigationProgress(
  path: Point[],
  point: Point,
  accuracy: number,
  fix?: ReturnType<typeof track>,
): string;
export function slopeSegments(route: Route): ({ path: Point[] } & (
  | { band: "unknown" }
  | {
      band: "flat" | "moderate" | "steep";
      direction: number;
      meters: number;
      grade: number;
    }
))[];
export type Obstacle = {
  type: string;
  p: Point;
  id?: string;
  photo?: string;
  hasPhoto?: boolean;
  mine?: boolean;
  shared?: boolean;
  vote?: boolean;
  confirmations?: number;
  disputes?: number;
};
export type Terrain = {
  up: number;
  down: number;
  peak: number;
  climb: number;
  levels: number[];
  start: number;
  end: number;
  step: number;
};
export function samples(
  path: Point[],
): { points: Point[]; step: number } | null;
export function terrain(
  path: Point[],
  grid: Int16Array | ((p: Point) => number | null) | null,
): Terrain | null;
export type Route = {
  detour?: boolean;
  localTerrain?: boolean;
  turns?: { at: number; instruction: string; street?: string }[];
  path: Point[];
  m: number;
  min: number;
  terrain?: Terrain | null;
};
export type Result = { route: Route; alerts: Obstacle[]; priority: Obstacle[] };
export function rank(
  routes: Route[],
  records: Obstacle[],
  preferences: string[],
  maxGrade?: number | null,
): Result[];
