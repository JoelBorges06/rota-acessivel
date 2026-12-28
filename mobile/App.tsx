import React, { useEffect, useRef } from "react";
import { command, connect, endTrip } from "./navigation";
import { Share, Linking, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { locateDevice } from "./gps";
import * as Updates from "expo-updates";
const url = process.env.EXPO_PUBLIC_WEB_URL;
const origin = url?.startsWith("https://") ? new URL(url).origin : null;
const version = Updates.isEnabled
  ? `Android ${Updates.runtimeVersion?.split("-")[0]} · ${Updates.isEmbeddedLaunch ? "versão do APK" : "atualização " + Updates.updateId?.slice(0, 8)}`
  : null;
const bridge = `window.rotaNative=true;window.rotaJourney=true;window.rotaGps=true;window.rotaGpsV2=true;window.rotaVersion=${JSON.stringify(version)};window.dispatchEvent(new Event("rota-version"));
window.rotaPreviewVoice=true;window.rotaVoiceControls=true;true;`;
export default function App() {
  const web = useRef<WebView>(null);
  const [opening, setOpening] = React.useState(true);
  const finish = React.useCallback(() => setOpening(false), []);
  useEffect(
    () =>
      connect((data) => {
        web.current?.injectJavaScript(
          `if(location.origin===${JSON.stringify(origin)})window.dispatchEvent(new CustomEvent("rota-position",{detail:${JSON.stringify(data)}}));true;`,
        );
      }),
    [],
  );
  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: opening && origin ? "#00645c" : "#ffffff",
        }}
      >
        {url && origin ? (
          <View style={{ flex: 1 }}>
            <WebView
              applicationNameForUserAgent="RotaOpening/1"
              onLoadEnd={finish}
              ref={web}
              onLoadStart={endTrip}
              onContentProcessDidTerminate={endTrip}
              onRenderProcessGone={endTrip}
              injectedJavaScriptBeforeContentLoaded={bridge}
              injectedJavaScript={bridge}
              onMessage={({ nativeEvent }) => {
                // Android's WebMessageListener sends sourceOrigin without a
                // trailing slash. Older WebViews send the whole document URL.
                const source =
                  nativeEvent.url === origin ? origin + "/" : nativeEvent.url;
                if (!source?.startsWith(origin + "/")) return;
                if (
                  nativeEvent.data === "settings:permission" ||
                  nativeEvent.data === "settings:gps"
                ) {
                  if (!source.startsWith(url)) return;
                  const open =
                    nativeEvent.data === "settings:gps"
                      ? Linking.sendIntent(
                          "android.settings.LOCATION_SOURCE_SETTINGS",
                        )
                      : Linking.openSettings();
                  void open.catch(() => {});
                  return;
                }
                const request =
                  /^(location|location-auto):([a-f0-9-]{36})$/.exec(
                    nativeEvent.data,
                  );
                if (request) {
                  const [, mode, id] = request;
                  const respond = (
                    result: Awaited<ReturnType<typeof locateDevice>>,
                  ) =>
                    web.current?.injectJavaScript(
                      "if(location.href.startsWith(" +
                        JSON.stringify(url) +
                        "))window.dispatchEvent(new CustomEvent('rota-location',{detail:" +
                        JSON.stringify({ id, ...result }) +
                        "}));true;",
                    );
                  if (!source.startsWith(url)) return;
                  void locateDevice(mode === "location").then(respond, () =>
                    respond({ error: "unavailable" }),
                  );
                  return;
                }
                if (nativeEvent.data.startsWith("share:" + url + "#trajeto=")) {
                  if (
                    /^[-0-9.,]{7,80}$/.test(
                      nativeEvent.data.split("#trajeto=")[1],
                    )
                  )
                    void Share.share({
                      message:
                        "Confira este trajeto no Rota Acessível " +
                        nativeEvent.data.slice(6),
                    }).catch(() => {});
                  return;
                }
                command(nativeEvent.data);
              }}
              source={{ uri: url }}
              originWhitelist={[origin]}
              style={{ flex: 1, backgroundColor: "#00645c" }}
            />
          </View>
        ) : (
          <Text>
            Configure EXPO_PUBLIC_WEB_URL para abrir o Rota Acessível.
          </Text>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
