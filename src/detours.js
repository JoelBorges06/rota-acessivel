const { samples, rank, distanceToSegment, locate } = require("./routing");

// A via point can make the router snap an endpoint to a different street.
// Never accept a detour that skips the original start or finish.
function sameEnds(path, original) {
  return [0, -1].every((index) => {
    const p = original.at(index);
    return distanceToSegment(path.at(index), p, p) <= 2;
  });
}

// Try both sides of the worst stretch, then wider parallel streets.
function waypoints(route, obstacle) {
  const profile = samples(route.path, 0);
  if (!profile) return [];
  const { points } = profile;
  const last = points.length - 1;
  const peak = obstacle
    ? Math.min(
        last,
        Math.round(locate(route.path, obstacle.p).at / profile.step),
      )
    : route.terrain
      ? Math.round((route.terrain.start + route.terrain.end) / 2)
      : Math.round(last / 2);
  const near = Math.max(85, Math.min(300, route.m * 0.12));
  const result = [];
  for (const [index, offset] of [
    [peak, near],
    [peak, near * 2.5],
    [Math.round(last / 2), near * 4],
  ]) {
    const [lat, lon] = points[index];
    const a = points[Math.max(0, index - 4)];
    const b = points[Math.min(last, index + 4)];
    const cos = Math.cos((lat * Math.PI) / 180);
    const north = b[0] - a[0],
      east = (b[1] - a[1]) * cos;
    const length = Math.hypot(north, east);
    if (!length) continue;
    for (const sign of [1, -1]) {
      const scale = (sign * offset) / (111195 * length);
      result.push([lat + east * scale, lon - (north * scale) / cos]);
    }
  }
  return result;
}

function needsDetour(best, limit, preferences) {
  if (limit !== null && (!Number.isFinite(limit) || limit < 0)) return false;
  if (!best) return limit !== null;
  const terrain = best.route.terrain;
  return (
    best.priority.length > 0 ||
    (preferences.includes("Ladeira") && (!terrain || terrain.peak >= 3)) ||
    (preferences.includes("Subida íngreme") && (!terrain || terrain.climb > 8))
  );
}
async function detours(routes, limit, records, preferences, signal, check) {
  const extra = [];
  let partial = false;
  const result = () => ({ extra, partial });
  const best = rank(routes, records, preferences, limit)[0];
  if (!needsDetour(best, limit, preferences)) return result();
  const base =
    best?.route ??
    [...routes].sort(
      (a, b) =>
        (a.terrain?.peak ?? Infinity) - (b.terrain?.peak ?? Infinity) ||
        a.m - b.m,
    )[0];
  if (!base) return result();
  const seen = new Set(routes.map((r) => JSON.stringify(r.path)));
  const budget = AbortSignal.timeout(22000);
  const combined = AbortSignal.any([signal, budget]);
  const candidates = waypoints(base, best?.priority[0]);
  if (!candidates.length) partial = true;
  for (const [index, point] of candidates.entries()) {
    signal.throwIfAborted();
    try {
      combined.throwIfAborted();
      const options = await check(point, combined);
      combined.throwIfAborted();
      for (const route of options) {
        if (!sameEnds(route.path, base.path)) continue;
        const key = JSON.stringify(route.path);
        if (seen.has(key)) continue;
        seen.add(key);
        if (!route.terrain) partial = true;
        extra.push({ ...route, detour: true });
      }
    } catch (error) {
      signal.throwIfAborted();
      partial = true;
      if (budget.aborted || error?.status === 429 || error?.status >= 500)
        break;
    }
    if (
      index % 2 === 1 &&
      rank(extra, records, preferences, limit).some(
        (r) => !needsDetour(r, limit, preferences),
      )
    )
      break;
  }
  return result();
}
module.exports = { detours, needsDetour };
