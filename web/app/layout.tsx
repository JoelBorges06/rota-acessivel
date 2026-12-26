import Diagnostics from "./diagnostics";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import Opening from "./opening";
import type { ReactNode } from "react";
const base = process.env.NEXT_PUBLIC_PAGES_PATH || "";
export const metadata = {
  title: "Rota Acessível | Planejar trajeto",
  icons: {
    icon: [
      { url: `${base}/rota-32.png`, sizes: "32x32", type: "image/png" },
      { url: `${base}/rota.svg`, sizes: "any", type: "image/svg+xml" },
    ],
    apple: { url: `${base}/apple-touch-icon.png`, sizes: "180x180" },
  },
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      {/* Extensões podem adicionar atributos como cz-shortcut-listen antes da hidratação. */}
      <body suppressHydrationWarning>
        <Diagnostics />
        <Opening />
        {children}
      </body>
    </html>
  );
}
