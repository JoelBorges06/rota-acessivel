const fs = require("node:fs");
const crypto = require("node:crypto");
const hash = crypto.createHash("sha256");
for (const file of ["app.json", "app.config.js", "package-lock.json", "updates-cert.pem",
  "scripts/runtime.cjs", "scripts/pages-adapter.cjs", "scripts/speech-volume.cjs"]) {
  hash.update(fs.readFileSync(__dirname + "/../" + file, "utf8").replace(/\r\n/g, "\n"));
}
for (const file of ["assets/icon.png", "assets/adaptive.png"]) {
  hash.update(fs.readFileSync(__dirname + "/../" + file));
}
const runtime = require("../app.json").expo.version + "-" + hash.digest("hex").slice(0, 16);
const directory = "ota/android/" + runtime;
const base = "https://joelborges06.github.io/rota-acessivel/" + directory + "/";
module.exports = { runtime, directory, base };
if (require.main === module) console.log(runtime);
