import React from "react";
import { Text } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
const url = process.env.EXPO_PUBLIC_WEB_URL;
export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#ffffff" }}>
        {url ? (
          <WebView
            source={{ uri: url }}
            originWhitelist={[new URL(url).origin]}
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
