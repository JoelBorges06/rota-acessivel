const last = new Map();
module.exports = function diagnostics(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  if (req.headers.origin !== "https://rotaacessivel.vercel.app")
    return res.status(403).end();
  const { code, platform } = req.body || {};
  if (
    !["web", "android"].includes(platform) ||
    !["interface", "promise", "route", "terrain", "address", "audio"].includes(
      code,
    ) ||
    Object.keys(req.body).length !== 2
  )
    return res.status(400).end();
  // Only fixed categories. Never log the request, URL, error text or stack.
  const key = platform + "-" + code;
  if (Date.now() - (last.get(key) || 0) > 60000) {
    last.set(key, Date.now());
    console.error(
      JSON.stringify({
        event: "rota-error",
        platform,
        code,
        build: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8),
      }),
    );
  }
  return res.status(204).end();
};
