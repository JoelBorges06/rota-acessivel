/* Coordenadas internas em [latitude, longitude]. Projeção local para trechos curtos. */
(function (root) {
  const always = new Set(["Obra na via", "Calçada bloqueada"]);
  const radians = Math.PI / 180;

  function distanceToSegment(point, a, b) {
    const north = 6371008.8 * radians;
    const east = north * Math.cos(point[0] * radians);
    const x = (a[1] - point[1]) * east;
    const y = (a[0] - point[0]) * north;
    const dx = (b[1] - a[1]) * east;
    const dy = (b[0] - a[0]) * north;
    const length2 = dx * dx + dy * dy;
    const fraction = length2 ? -(x * dx + y * dy) / length2 : 0;
    const t = Math.max(0, Math.min(1, fraction));
    return Math.hypot(x + t * dx, y + t * dy);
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

  function rank(routes, records, preferences) {
    return routes
      .map((route) => evaluate(route, records, preferences))
      .sort(
        (a, b) =>
          a.priority.length - b.priority.length || a.route.m - b.route.m,
      );
  }

  const api = { distanceToSegment, nearby, evaluate, rank };
  if (typeof module !== "undefined") module.exports = api;
  else root.Routing = api;
})(globalThis);
