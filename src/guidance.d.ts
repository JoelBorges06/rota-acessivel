import type { Point, Route, Obstacle } from "./routing";
export type Step = {
  name?: string;
  distance: number;
  maneuver: { type: string; modifier?: string; exit?: number };
};
type Cue = { at: number; text: string; turn?: boolean };
export function turnsFromSteps(steps: Step[]): NonNullable<Route["turns"]>;
export function walkingOptions(routes: unknown): Route[];
export function guidancePlan(route: Route, items: Obstacle[]): Cue[];
export function guidanceUpdate(
  path: Point[],
  events: Cue[],
  position: Point,
  accuracy: number,
  spoken: Set<string>,
  fix?: ReturnType<typeof import("./routing").track>,
  onAlert?: (message: string) => void,
  advance?: number,
): string | null;
