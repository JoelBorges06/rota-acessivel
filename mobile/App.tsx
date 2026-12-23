import React, { useEffect, useRef } from "react";
import { command, connect, endTrip } from "./navigation";
import { Text, View } from "react-native";
import { Opening, readTarget } from "./Opening";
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
if(!window.rotaOpening){
  window.rotaOpening=true;
  const ready=()=>requestAnimationFrame(()=>{
    const logo=document.querySelector("header h1 img");
    if(!logo)return;
    const r=logo.getBoundingClientRect();
    window.ReactNativeWebView.postMessage("rota-loaded:"+JSON.stringify({
      x:(r.left+r.width/2)/innerWidth,y:(r.top+r.height/2)/innerHeight,size:r.width/innerWidth
    }));
  });
  if(window.rotaMapReady)ready();
  else window.addEventListener("rota-map-ready",ready,{once:true});
}
true;`;
export default function App() {
  const web = useRef<WebView>(null);
  const [opening, setOpening] = React.useState(true);
  const [target, setTarget] =
    React.useState<ReturnType<typeof readTarget>>(null);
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
              importantForAccessibility={
                opening ? "no-hide-descendants" : "auto"
              }
              accessibilityElementsHidden={opening}
              onError={finish}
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
                const prefix = "rota-loaded:";
                if (nativeEvent.data.startsWith(prefix)) {
                  setTarget(readTarget(nativeEvent.data.slice(prefix.length)));
                  return;
                }
                command(nativeEvent.data);
              }}
              source={{ uri: url }}
              originWhitelist={[origin]}
              style={{ flex: 1 }}
            />
            {opening && <Opening target={target} onDone={finish} />}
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
