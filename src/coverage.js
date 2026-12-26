const { locate } = require("./routing");
// A report is evidence of an obstacle, never evidence that the sidewalk is clear.
function unreported(path, alerts) {
  const length = locate(path, path[0]).total;
  const ranges = alerts
    .map(({ p }) => locate(path, p))
    .filter((x) => x.nearest <= 25)
    .map(({ at, nearest }) => {
      const reach = Math.sqrt(Math.max(0, 625 - nearest ** 2));
      return [Math.max(0, at - reach), Math.min(length, at + reach)];
    })
    .sort((a, b) => a[0] - b[0]);
  let cursor = 0;
  const gaps = [];
  for (const [start, end] of ranges) {
    if (start > cursor) gaps.push([cursor, start]);
    cursor = Math.max(cursor, end);
  }
  if (cursor < length) gaps.push([cursor, length]);
  return gaps.filter(([a, b]) => Math.round(b) > Math.round(a));
}
function confidence({ route, alerts }, settled, gap) {
  const confirmed = alerts.filter(
    (o) => o.shared && o.confirmations > 0 && !o.disputes,
  );
  const disputed = alerts.filter((o) => o.disputes > 0).length;
  const strong = confirmed.filter((o) => o.confirmations >= 2);
  const level = !settled
    ? "Em análise"
    : gap || !route.terrain || disputed || !confirmed.length
      ? "Baixa"
      : strong.length === alerts.length &&
          locate(route.path, route.path[0]).total > 0 &&
          !unreported(route.path, strong).length
        ? "Alta"
        : "Moderada";
  return { level, confirmed: confirmed.length, disputed };
}
module.exports = { unreported, confidence };
