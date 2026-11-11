import { useEffect, useRef } from "react";
import { trackPropertyAccess, type PropertyAccessSource } from "@/lib/propertyAccess";

// Dispara um evento 'view' uma única vez por imóvel carregado. O debounce real
// (30 min por usuário/sessão) vive no RPC; este ref só evita o disparo duplo do
// StrictMode e de re-renders dentro da mesma montagem.
export const useTrackPropertyView = (
  propertyId: string | undefined | null,
  source: PropertyAccessSource = "detail_page",
) => {
  const trackedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!propertyId || trackedRef.current === propertyId) return;
    trackedRef.current = propertyId;
    void trackPropertyAccess(propertyId, "view", source);
  }, [propertyId, source]);
};
