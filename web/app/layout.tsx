import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import type { ReactNode } from "react";
export const metadata = { title: "Rota Acessível | Planejar trajeto" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
