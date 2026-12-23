const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { runtime, base, directory } = require("./runtime.cjs");
const cert = fs.readFileSync(path.join(__dirname, "../updates-cert.pem"));

async function read(name) {
  assert.match(name, /^[\w.-]+$/);
  if (!process.argv.includes("--live")) {
    return fs.readFileSync(path.resolve(__dirname, "../../web/out", directory, name));
  }
  const response = await fetch(base + name + "?verify=" + Date.now(), { redirect: "error" });
  assert.equal(response.status, 200, name);
  return Buffer.from(await response.arrayBuffer());
}

async function verify() {
  const { signature, manifest } = JSON.parse(await read("manifest.json"));
  const match = /^sig="([^"]+)", keyid="main", alg="rsa-v1_5-sha256"$/.exec(signature);
  assert.ok(match);
  const sig = Buffer.from(match[1], "base64");
  assert.ok(crypto.verify("sha256", Buffer.from(manifest), cert, sig));
  assert.ok(!crypto.verify("sha256", Buffer.from(manifest + " "), cert, sig));
  const data = JSON.parse(manifest);
  assert.equal(data.runtimeVersion, runtime);
  assert.ok(Number.isFinite(Date.parse(data.createdAt)));
  if (process.env.MOBILE_REVISION) assert.equal(data.extra.revision, process.env.MOBILE_REVISION);
  for (const item of [data.launchAsset, ...data.assets]) {
    const name = item.key + item.fileExtension;
    assert.equal(item.url, base + name);
    const digest = crypto.createHash("sha256").update(await read(name)).digest();
    assert.equal(digest.toString("base64url"), item.hash);
    if (item === data.launchAsset) assert.equal(digest.toString("hex"), item.key);
  }
  console.log(runtime, data.id, data.createdAt, data.extra.revision);
}
verify().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
