import type { Point } from "./routing";
type Region = { city?: string; uf?: string };
export function rankAddresses<T extends Region & { point: Point }>(
  places: T[],
  region: Region,
  near?: Point,
): T[];
