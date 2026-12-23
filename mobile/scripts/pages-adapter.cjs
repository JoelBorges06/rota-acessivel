// Pages cannot set Expo response headers. Unwrap only our static endpoint,
// leaving the native signature, runtime and asset checks in expo-updates.
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "../node_modules/expo-updates");
if (require(root + "/package.json").version !== "29.0.20") throw Error("Review Pages adapter");
const file = root + "/android/src/main/java/expo/modules/updates/loader/FileDownloader.kt";
let source = fs.readFileSync(file, "utf8");
function patch(before, after) {
  if (source.includes(after)) return;
  if (source.split(before).length !== 2) throw Error("Unexpected Expo source: " + before);
  source = source.replace(before, after);
}
patch("val responseHeaders = response.headers", `val responseHeaders = response.headers
    val pagesUrl = response.request.url
    val pagesEnvelope = if (response.code == 200 && pagesUrl.isHttps &&
      pagesUrl.host == "joelborges06.github.io" &&
      pagesUrl.encodedPath.startsWith("/rota-acessivel/ota/android/") &&
      pagesUrl.encodedPath.endsWith("/manifest.json") &&
      responseHeaders["expo-protocol-version"] == null) {
      JSONObject(response.body!!.string())
    } else null`);
patch('protocolVersionRaw = responseHeaders', 'protocolVersionRaw = if (pagesEnvelope != null) "1" else responseHeaders');
patch('signature = responseHeaders', 'signature = pagesEnvelope?.getString("signature") ?: responseHeaders');
patch('body = response.body!!.string()', 'body = pagesEnvelope?.getString("manifest") ?: response.body!!.string()');
fs.writeFileSync(file, source);
