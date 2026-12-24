// Public map only. Keep the local Nest application out of the Vercel functions.
let nextRequest = 0;
module.exports = async function geocode(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).end();
  if (req.headers.origin !== "https://rotaacessivel.vercel.app")
    return res.status(403).end();
  const { q, lat, lon, reverse } = req.body || {};
  const lookup = reverse === true;
  if (
    !lookup &&
    (typeof q !== "string" || q.trim().length < 3 || q.length > 160)
  )
    return res.status(400).end();
  const params = new URLSearchParams(
    lookup
      ? { limit: "5" }
      : {
          q: q.trim(),
          bbox: "-74,-34,-28,6",
          limit: "24",
        },
  );
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  ) {
    params.set("lat", lat.toFixed(lookup ? 5 : 2));
    params.set("lon", lon.toFixed(lookup ? 5 : 2));
  } else if (lookup) return res.status(400).end();
  const start = Math.max(nextRequest, Date.now());
  if (start - Date.now() > 1500) return res.status(429).end();
  nextRequest = start + 1000;
  if (start > Date.now())
    await new Promise((resolve) => setTimeout(resolve, start - Date.now()));
  try {
    const endpoint = lookup ? "reverse" : "api/";
    const response = await fetch(
      "https://photon.komoot.io/" + endpoint + "?" + params,
      {
        headers: {
          "Accept-Language": "pt-BR,pt",
          "User-Agent":
            "RotaAcessivel/1.0 (+https://rotaacessivel.vercel.app/)",
        },
        signal: AbortSignal.timeout(8500),
      },
    );
    if (!response.ok)
      return res.status(response.status === 429 ? 429 : 502).end();
    const { features } = await response.json();
    if (!Array.isArray(features)) return res.status(502).end();
    return res.status(200).json({ features });
  } catch {
    return res.status(502).end();
  }
};
