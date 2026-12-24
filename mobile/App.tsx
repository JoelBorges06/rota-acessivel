import React, { useEffect, useRef } from "react";
import { command, connect, endTrip } from "./navigation";
import { Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import * as Location from "expo-location";
import * as Updates from "expo-updates";
const url = process.env.EXPO_PUBLIC_WEB_URL;
const origin = url?.startsWith("https://") ? new URL(url).origin : null;
const version = Updates.isEnabled
  ? `Android ${Updates.runtimeVersion?.split("-")[0]} · ${Updates.isEmbeddedLaunch ? "versão do APK" : "atualização " + Updates.updateId?.slice(0, 8)}`
  : null;
const bridge = `window.rotaNative=true;window.rotaGps=true;window.rotaVersion=${JSON.stringify(version)};window.dispatchEvent(new Event("rota-version"));
true;`;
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
                if (!nativeEvent.url.startsWith(origin + "/")) return;
                if (/^location:[a-f0-9-]{36}$/.test(nativeEvent.data)) {
                  const id = nativeEvent.data.slice(9);
                  const respond = (coords?: Location.LocationObjectCoords) =>
                    web.current?.injectJavaScript(
                      "if(location.href.startsWith(" +
                        JSON.stringify(url) +
                        "))window.dispatchEvent(new CustomEvent('rota-location',{detail:" +
                        JSON.stringify({ id, coords }) +
                        "}));true;",
                    );
                  if (!nativeEvent.url.startsWith(url)) return;
                  void Location.requestForegroundPermissionsAsync()
                    .then(async (permission) => {
                      if (!permission.granted) return respond();
                      const fix = await Location.getCurrentPositionAsync({
                        accuracy: Location.Accuracy.High,
                      });
                      respond(fix.coords);
                    })
                    .catch(() => respond());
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
