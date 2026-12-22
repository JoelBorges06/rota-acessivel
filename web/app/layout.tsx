import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import type { ReactNode } from "react";
export const metadata = { title: "Rota Acessível | Planejar trajeto" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      {/* Extensões podem adicionar atributos como cz-shortcut-listen antes da hidratação. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
