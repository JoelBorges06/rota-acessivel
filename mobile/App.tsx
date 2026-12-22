import React, { useEffect, useRef } from "react";
import { command, connect, endTrip } from "./navigation";
import { Text } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
const url = process.env.EXPO_PUBLIC_WEB_URL;
const origin = url?.startsWith("https://") ? new URL(url).origin : null;
export default function App() {
  const web = useRef<WebView>(null);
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
      <SafeAreaView style={{ flex: 1, backgroundColor: "#ffffff" }}>
        {url && origin ? (
          <WebView
            ref={web}
            onLoadStart={endTrip}
            onContentProcessDidTerminate={endTrip}
            onRenderProcessGone={endTrip}
            injectedJavaScriptBeforeContentLoaded="window.rotaNative=true;true;"
            injectedJavaScript="window.rotaNative=true;true;"
            onMessage={({ nativeEvent }) => {
              if (nativeEvent.url.startsWith(origin + "/"))
                command(nativeEvent.data);
            }}
            source={{ uri: url }}
            originWhitelist={[origin]}
            style={{ flex: 1 }}
          />
        ) : (
          <Text>
            Configure EXPO_PUBLIC_WEB_URL para abrir o Rota Acessível.
          </Text>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
