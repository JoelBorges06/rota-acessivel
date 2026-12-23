const fs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const { runtime, directory, base } = require("./runtime.cjs");
const { name, slug, version } = require("../app.json").expo;
const { bundle, assets } = require("../dist/metadata.json").fileMetadata.android;
const output = path.resolve(__dirname, "../../web/out", directory);
fs.mkdirSync(output, { recursive: true });

function asset(file, ext) {
  const data = fs.readFileSync(path.resolve(__dirname, "../dist", file));
  const digest = crypto.createHash("sha256").update(data).digest();
  // Expo Asset resolves images by Metro's exported key. Integrity uses SHA-256.
  const key = ext ? path.basename(file) : digest.toString("hex");
  const filename = key + (ext ? "." + ext : ".js");
  fs.writeFileSync(path.join(output, filename), data);
  return {
    key, hash: digest.toString("base64url"), url: base + filename,
    contentType: ext ? "application/octet-stream" : "application/javascript",
    fileExtension: ext ? "." + ext : ".js",
  };
}

const launchAsset = asset(bundle);
const resources = assets.map(item => asset(item.path, item.ext));
// Stable identity for repeated exports of the same mobile revision.
const revision = process.env.MOBILE_REVISION;
if (!/^[a-f0-9]{40}$/.test(revision)) throw Error("Missing mobile revision");
const uuid = crypto.createHash("sha256").update(JSON.stringify([runtime, revision, launchAsset, resources])).digest().subarray(0, 16);
uuid[6] = (uuid[6] & 15) | 80;
uuid[8] = (uuid[8] & 63) | 128;
const id = uuid.toString("hex").replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
const manifest = JSON.stringify({
  id, createdAt: new Date(process.env.MOBILE_DATE).toISOString(), runtimeVersion: runtime,
  launchAsset, assets: resources, metadata: {}, extra: { expoClient: { name, slug, version }, revision },
});
const bytes = Buffer.from(manifest);
const sig = crypto.sign("sha256", bytes, process.env.ROTA_OTA_KEY);
const cert = fs.readFileSync(path.join(__dirname, "../updates-cert.pem"));
if (!crypto.verify("sha256", bytes, cert, sig)) throw Error("OTA signature mismatch");
const signature = 'sig="' + sig.toString("base64") + '", keyid="main", alg="rsa-v1_5-sha256"';
fs.writeFileSync(path.join(output, "manifest.json"), JSON.stringify({ manifest, signature }));
console.log({ runtime, id, revision });
