import { createContext, useContext, useState, useEffect, ReactNode } from "react";

type PropertyMode = "residential" | "commercial";

// Chave usada também no bootstrap síncrono em main.tsx (evita FOUC no reload).
export const PROPERTY_MODE_KEY = "ws_property_mode";

interface PropertyModeContextType {
  mode: PropertyMode;
  toggleMode: () => void;
  setMode: (m: PropertyMode) => void;
}

const PropertyModeContext = createContext<PropertyModeContextType>({
  mode: "residential",
  toggleMode: () => {},
  setMode: () => {},
});

export const usePropertyMode = () => useContext(PropertyModeContext);

const readInitialMode = (): PropertyMode => {
  try {
    return localStorage.getItem(PROPERTY_MODE_KEY) === "commercial" ? "commercial" : "residential";
  } catch {
    return "residential";
  }
};

export const PropertyModeProvider = ({ children }: { children: ReactNode }) => {
  const [mode, setMode] = useState<PropertyMode>(readInitialMode);
  const toggleMode = () => setMode(m => m === "residential" ? "commercial" : "residential");

  // Persiste o modo e aplica o tema noir comercial globalmente (na tag <html>),
  // para que a experiência dark do modo Comercial acompanhe TODA a navegação
  // (imóveis, detalhe, etc.) e sobreviva a reloads — não apenas na home.
  useEffect(() => {
    try {
      localStorage.setItem(PROPERTY_MODE_KEY, mode);
    } catch {
      // localStorage indisponível (modo privado) — segue só com o estado em memória.
    }
    // Remove a preferência de tema anterior: Comercial/residencial é a única
    // origem do modo visual do sistema.
    // O tema claro/escuro é independente do modo de imóvel (ver lib/theme).
    document.documentElement.classList.remove("theme-focus", "theme-invert");
  }, [mode]);

  return (
    <PropertyModeContext.Provider value={{ mode, toggleMode, setMode }}>
      {children}
    </PropertyModeContext.Provider>
  );
};
