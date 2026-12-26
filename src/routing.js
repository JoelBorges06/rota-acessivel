/* Coordenadas internas em [latitude, longitude]. Projeção local para trechos curtos. */
(function (root) {
  const always = new Set(["Obra na via", "Calçada bloqueada"]);
  const radians = Math.PI / 180;

  function project(point, a, b) {
    const north = 6371008.8 * radians;
    const east = north * Math.cos(point[0] * radians);
    const x = (a[1] - point[1]) * east;
    const y = (a[0] - point[0]) * north;
    const dx = (b[1] - a[1]) * east;
    const dy = (b[0] - a[0]) * north;
    const length2 = dx * dx + dy * dy;
    const fraction = length2 ? -(x * dx + y * dy) / length2 : 0;
    const t = Math.max(0, Math.min(1, fraction));
    return {
      distance: Math.hypot(x + t * dx, y + t * dy),
      fraction: t,
      length: Math.sqrt(length2),
    };
  }

  function distanceToSegment(point, a, b) {
    return project(point, a, b).distance;
  }

  function offRoute(path, point, accuracy) {
    return (
      accuracy <= 50 &&
      path.length >= 2 &&
      path
        .slice(1)
        .every(
          (b, i) =>
            distanceToSegment(point, path[i], b) > Math.max(30, accuracy),
        )
    );
  }

  function deviationMonitor() {
    let first = null,
      last = null,
      next = 0;
    return (outside, now) => {
      if (!outside) {
        first = last = null;
        return false;
      }
      if (last === null || now - last > 30000) first = now;
      last = now;
      if (now - first < 5000 || now < next) return false;
      next = now + 30000;
      first = null;
      last = null;
      return true;
    };
  }

  function locate(path, point, previous) {
    const candidates = Number.isFinite(previous) ? [] : null;
    let nearest = Infinity,
      remaining = 0,
      total = 0;
    for (let i = path.length - 1; i > 0; i--) {
      const { distance, fraction, length } = project(
        point,
        path[i - 1],
        path[i],
      );
      candidates?.push({ distance, left: total + (1 - fraction) * length });
      if (distance <= nearest) {
        nearest = distance;
        remaining = total + (1 - fraction) * length;
      }
      total += length;
    }
    // At crossings, use the last reliable fix to distinguish repeated stretches.
    if (candidates) {
      let cost = Infinity;
      for (const { distance, left } of candidates) {
        if (distance > nearest + 3) continue;
        const score = Math.abs(previous - left) + distance * 2;
        if (score < cost) {
          remaining = left;
          cost = score;
        }
      }
    }
    return { nearest, remaining, total, at: total - remaining };
  }

  // Sample by distance along the route, not nearest point: a loop can visit
  // the same coordinates twice with different remaining distances.
  function playback(path, destination = path.at(-1)) {
    const distances = [0];
    for (let i = 1; i < path.length; i++)
      distances.push(
        distances[i - 1] + project(path[i - 1], path[i - 1], path[i]).length,
      );
    const total = distances.at(-1);
    return (meters) => {
      const at = Math.min(total, Math.max(0, meters));
      let lo = 0,
        hi = path.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (distances[mid] <= at) lo = mid;
        else hi = mid;
      }
      const a = path[lo],
        b = path[hi];
      const t = (at - distances[lo]) / (distances[hi] - distances[lo] || 1);
      const position = at === total ? b : a.map((v, i) => v + (b[i] - v) * t);
      const progress = {
        at,
        total,
        remaining: total - at,
        nearest: 0,
        direct: distanceToSegment(position, destination, destination),
      };
      return { position, progress, bearing: routeBearing(path, progress, 0) };
    };
  }

  function track(path, point, destination = path.at(-1), previous) {
    return {
      ...locate(
        path,
        point,
        previous ??
          (distanceToSegment(point, path[0], path[0]) <= 12
            ? Number.MAX_SAFE_INTEGER
            : undefined),
      ),
      direct: distanceToSegment(point, destination, destination),
    };
  }

  // Follow the matched route, even when the GPS has no compass heading.
  function routeBearing(path, fix, accuracy) {
    if (!(accuracy <= 30 && fix.nearest <= 25 && fix.remaining > 5))
      return null;
    let left = fix.remaining;
    for (let i = path.length - 1; i > 0; i--) {
      const a = path[i - 1],
        b = path[i];
      left -= project(a, a, b).length;
      if (left <= 0.01) {
        const east = (b[1] - a[1]) * Math.cos(a[0] * radians);
        return (Math.atan2(east, b[0] - a[0]) / radians + 360) % 360;
      }
    }
    return null;
  }

  function navigationBearing(path, fix, accuracy, motion, previous) {
    if (!(accuracy <= 30) || (fix.remaining <= 5 && fix.direct <= 20))
      return null;
    const { heading, speed } = motion;
    if (speed != null && speed >= 0 && speed < 0.4 && previous != null)
      return previous;
    const course =
      Number.isFinite(heading) &&
      heading >= 0 &&
      heading < 360 &&
      (speed == null || speed >= 0.4)
        ? heading
        : routeBearing(path, fix, accuracy);
    if (course == null || previous == null) return course;
    // Ignore small GPS fluctuations, including when crossing north.
    const delta = ((course - previous + 540) % 360) - 180;
    return Math.abs(delta) < 7 ? previous : course;
  }

  function navigationProgress(path, point, accuracy, fix = track(path, point)) {
    const { nearest, remaining, direct } = fix;
    if (accuracy > 50) return "Localização imprecisa";
    if (nearest > Math.max(30, accuracy)) return "Fora da rota";
    if (remaining <= 20 && (accuracy > 20 || nearest > 20))
      return "Fim da rota próximo. Confira sua localização.";
    if (remaining <= 20)
      return direct <= 20
        ? "Perto do destino"
        : "Fim da rota mapeada próximo · Destino a cerca de " +
            Math.round(direct) +
            " m em linha reta";
    return "Restam cerca de " + Math.round(remaining) + " m";
  }

  function nearby(path, records, radius = 25) {
    return records.filter(({ p }) =>
      path.some(
        (end, i) => i > 0 && distanceToSegment(p, path[i - 1], end) <= radius,
      ),
    );
  }

  function evaluate(route, records, preferences) {
    const alerts = nearby(route.path, records);
    const priority = alerts.filter(
      ({ type }) => always.has(type) || preferences.includes(type),
    );
    return { route, alerts, priority };
  }

  function elevation(grid, [lat, lon]) {
    const x = (lon + 38.7) * 3600,
      y = (-12.7 - lat) * 3600;
    if (
      !grid ||
      grid.length !== 1621 * 1261 ||
      x < 0 ||
      y < 0 ||
      x >= 1620 ||
      y >= 1260
    )
      return null;
    const i = Math.floor(y) * 1621 + Math.floor(x);
    const a = x % 1,
      b = y % 1;
    const cells = [grid[i], grid[i + 1], grid[i + 1621], grid[i + 1622]];
    if (cells.includes(-32768)) return null;
    return (
      ((cells[0] * (1 - a) + cells[1] * a) * (1 - b) +
        (cells[2] * (1 - a) + cells[3] * a) * b) /
      10
    );
  }

  function samples(path, minimum = 90) {
    if (path.length < 2) return null;
    const d = [0];
    for (let i = 1; i < path.length; i++) {
      d.push(d[i - 1] + distanceToSegment(path[i], path[i - 1], path[i - 1]));
    }
    const length = d.at(-1);
    if (length <= 0 || length < minimum || length > 100000) return null;
    const n = Math.max(2, Math.ceil(length / 30)),
      step = length / n;
    const points = [];
    for (let i = 0, j = 1; i <= n; i++) {
      const pos = i * step;
      while (j < path.length - 1 && d[j] < pos) j++;
      const t = (pos - d[j - 1]) / (d[j] - d[j - 1] || 1);
      const point = path[j].map((v, k) => path[j - 1][k] * (1 - t) + v * t);
      points.push(point);
    }
    return { points, step };
  }

  function terrain(path, grid) {
    if (!grid) return null;
    const profile = samples(path);
    if (!profile) return null;
    const { points, step } = profile;
    const n = points.length - 1;
    const heights = points.map((p) =>
      typeof grid === "function" ? grid(p) : elevation(grid, p),
    );
    if (!heights.every(Number.isFinite)) return null;
    // Smooth one cell on either side before comparing rolling ~90 m sections.
    const levels = heights.map((v, i) =>
      i === 0 || i === n ? v : (heights[i - 1] + 2 * v + heights[i + 1]) / 4,
    );
    let up = 0,
      down = 0,
      peak = 0,
      climb = 0,
      start = 0,
      end = 3;
    for (let i = 1; i <= n; i++) {
      const diff = levels[i] - levels[i - 1];
      up += Math.max(diff, 0);
      down += Math.max(-diff, 0);
      if (i >= 3) {
        const grade = (100 * (levels[i] - levels[i - 3])) / (3 * step);
        if (Math.abs(grade) > peak) {
          peak = Math.abs(grade);
          start = i - 3;
          end = i;
        }
        climb = Math.max(climb, grade);
      }
    }
    return { up, down, peak, climb, levels, start, end, step };
  }

  // Assign the closest centered three-sample window to each interval.
  // Keep original street vertices between boundaries, including tight bends.
  function slopeSegments({ path, terrain: t }) {
    if (!t) return [{ path, band: "unknown" }];
    const { levels, step } = t,
      n = levels.length - 1;
    const pieces = [];
    let j = 1,
      distance = 0,
      point = path[0];
    for (let i = 0; i < n; i++) {
      const k = Math.max(0, Math.min(i - 1, n - 3));
      const grade = (Math.abs(levels[k + 3] - levels[k]) * 100) / (3 * step);
      const band = grade > 8 ? "steep" : grade >= 3 ? "moderate" : "flat";
      const direction = Math.sign(levels[k + 3] - levels[k]);
      const previous = pieces.at(-1);
      if (previous?.band !== band || previous.direction !== direction)
        pieces.push({ band, path: [point], direction, meters: 0, grade: 0 });
      const piece = pieces.at(-1);
      // Each sample represents the same length along the route.
      piece.grade =
        (piece.grade * piece.meters + grade * step) / (piece.meters + step);
      piece.meters += step;
      const line = piece.path;
      const target = (i + 1) * step;
      while (j < path.length) {
        const a = path[j - 1],
          b = path[j];
        const len = distanceToSegment(b, a, a);
        if (i < n - 1 && distance + len > target) {
          const f = (target - distance) / len;
          point = a.map((v, h) => v + (b[h] - v) * f);
          if (f > 0) line.push(point);
          break;
        }
        distance += len;
        point = b;
        if (len > 0) line.push(b);
        j++;
      }
    }
    return pieces;
  }

  function rank(routes, records, preferences, maxGrade = null) {
    // Compare the absolute peak before rounding or ranking. Unknown is not flat.
    if (maxGrade !== null) {
      routes = routes.filter(
        ({ terrain }) =>
          Number.isFinite(maxGrade) &&
          Number.isFinite(terrain?.peak) &&
          terrain.peak >= 0 &&
          terrain.peak <= maxGrade,
      );
    }
    const compare =
      preferences.includes("Ladeira") || preferences.includes("Subida íngreme");
    function slopeCost(route) {
      if (!compare) return 0;
      if (!route.terrain) return Number.MAX_VALUE;
      const { up, down, peak, climb } = route.terrain;
      if (preferences.includes("Ladeira")) return peak * 10 + up + down;
      if (preferences.includes("Subida íngreme")) return Math.max(0, climb - 8);
      return 0;
    }
    return routes
      .map((route) => evaluate(route, records, preferences))
      .sort(
        (a, b) =>
          a.priority.length - b.priority.length ||
          slopeCost(a.route) - slopeCost(b.route) ||
          a.route.m - b.route.m,
      );
  }

  const api = {
    locate,
    track,
    playback,
    routeBearing,
    navigationBearing,
    offRoute,
    deviationMonitor,
    navigationProgress,
    distanceToSegment,
    nearby,
    evaluate,
    rank,
    samples,
    terrain,
    elevation,
    slopeSegments,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.Routing = api;
})(globalThis);
