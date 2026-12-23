const normalize = (text = "") =>
  (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const rad = Math.PI / 180;
// Half-chord squared preserves great-circle distance order.
function proximity([a, b], [x, y]) {
  return (
    Math.sin(((a - x) * rad) / 2) ** 2 +
    Math.cos(a * rad) * Math.cos(x * rad) * Math.sin(((b - y) * rad) / 2) ** 2
  );
}
function rankAddresses(places, region, near) {
  const city = normalize(region.city),
    uf = normalize(region.uf);
  return places
    .map((place) => {
      const local = uf && normalize(place.uf) === uf;
      return {
        place,
        group: local ? (city && normalize(place.city) === city ? 0 : 1) : 2,
        distance: near ? proximity(near, place.point) : 0,
      };
    })
    .sort((a, b) => a.group - b.group || a.distance - b.distance)
    .slice(0, 6)
    .map((item) => item.place);
}
module.exports = { rankAddresses };
