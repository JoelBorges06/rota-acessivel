import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import type { ReactNode } from "react";
const base = process.env.NEXT_PUBLIC_PAGES_PATH || "";
export const metadata = {
  title: "Rota Acessível | Planejar trajeto",
  icons: {
    icon: `${base}/rota.svg`,
    apple: `${base}/apple-touch-icon.png`,
  },
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      {/* Extensões podem adicionar atributos como cz-shortcut-listen antes da hidratação. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
