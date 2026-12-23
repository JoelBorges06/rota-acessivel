import type { Point } from "./routing";
type Region = { city?: string; uf?: string };
export function rankAddresses<
  T extends Region & { point: Point; title?: string },
>(places: T[], region: Region, near?: Point, query?: string): T[];
