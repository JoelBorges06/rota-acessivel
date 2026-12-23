const { runtime, base } = require("./scripts/runtime.cjs");

module.exports = ({ config }) => {
  if (process.env.ROTA_ANDROID_UPDATES !== "1") return { ...config, updates: { enabled: false } };
  return {
    ...config,
    runtimeVersion: runtime,
    updates: {
      enabled: true,
      url: base + "manifest.json",
      checkAutomatically: "ON_LOAD",
      fallbackToCacheTimeout: 0,
      codeSigningCertificate: "./updates-cert.pem",
      codeSigningMetadata: { keyid: "main", alg: "rsa-v1_5-sha256" },
    },
  };
};
