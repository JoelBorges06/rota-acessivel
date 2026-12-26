// expo-speech 14.0.8 passes volume only on web. Apply it per utterance on
// Android, without changing the user's media stream or system volume.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../node_modules/expo-speech");
if (require(root + "/package.json").version !== "14.0.8")
  throw Error("Review the speech volume adapter for this Expo version");
function patch(file, before, after) {
  const target = path.join(
    root,
    "android/src/main/java/expo/modules/speech",
    file,
  );
  const code = fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n");
  if (code.includes(after)) return;
  if (code.split(before).length !== 2)
    throw Error("Unexpected Expo source: " + file);
  fs.writeFileSync(target, code.replace(before, after));
}
patch(
  "SpeechOptions.kt",
  "@Field val rate: Float?,",
  "@Field val rate: Float?,\n  @Field val volume: Float? = null,",
);
patch(
  "SpeechModule.kt",
  "TextToSpeech.QUEUE_ADD,\n      null,",
  "TextToSpeech.QUEUE_ADD,\n      Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, (options.volume ?: 1f).coerceIn(0f, 1f)) },",
);
