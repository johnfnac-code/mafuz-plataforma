import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import ErrorBoundary from "./components/ErrorBoundary.tsx";
import "./index.css";
import "./i18n";
import { iniciarTema } from "./lib/theme";
import { iniciarRastreamento } from "./lib/rastreamento";

iniciarTema();
iniciarRastreamento();

// Homologação e prévias (endereços *.netlify.app) não entram no Google.
if (typeof window !== "undefined" && /\.netlify\.app$/i.test(window.location.hostname)) {
  const meta = document.createElement("meta");
  meta.name = "robots";
  meta.content = "noindex, nofollow";
  document.head.appendChild(meta);
}

// Aplica o modo persistido de forma global, antes do render.
if (typeof document !== "undefined") {
  try {
    const root = document.documentElement;
    // A densidade compacta saiu da UI; a classe é removida aqui para quem
    // ficou com `ws_density_compact = 1` no localStorage não continuar preso a
    // uma página de raiz 14px sem ter mais o botão que desligava isso.
    root.classList.remove("density-compact");
    localStorage.removeItem("ws_density_compact");
    // O antigo "modo comercial" pintava o site todo de escuro; agora o tema é escolha explícita (lib/theme).
    root.classList.remove("theme-invert");
  } catch {
    // localStorage indisponível (modo privado/SSR) — ignora e usa o tema padrão.
  }
}

// Surface unhandled async errors to the user instead of silent failures
if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (e) => {
    const msg = e.reason?.message || String(e.reason);
    // Show toast only for relevant runtime errors (skip network aborts)
    if (msg && !msg.includes("AbortError") && !msg.includes("cancelled")) {
      import("./hooks/use-toast").then(({ toast }) => {
        toast({
          title: "Erro inesperado",
          description: msg.slice(0, 140),
          variant: "destructive",
        });
      });
    }
  });
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
