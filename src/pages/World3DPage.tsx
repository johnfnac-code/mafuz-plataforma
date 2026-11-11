/**
 * /mundo-3d — o planeta navegável da MAFUZ.
 *
 * A página é só a casca de deep-link: lê `?lat&lon&alt&hora&nome&imovel` da URL
 * e entrega ao viewer. Isso faz de qualquer vista um link compartilhável — o
 * corretor manda a URL e o cliente abre exatamente no mesmo ponto, com a mesma
 * hora do dia.
 */

import { useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";

import World3DViewer from "@/components/world3d/World3DViewer";

const numberParam = (value: string | null): number | undefined => {
  if (value == null) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};

const World3DPage = () => {
  const [searchParams] = useSearchParams();

  const { initialView, initialHour, initialPropertyId } = useMemo(() => {
    const lat = numberParam(searchParams.get("lat"));
    const lon = numberParam(searchParams.get("lon"));
    const altitude = numberParam(searchParams.get("alt"));
    const placeName = searchParams.get("nome") ?? undefined;

    return {
      initialView:
        lat != null && lon != null ? { lat, lon, altitude, placeName } : undefined,
      initialHour: numberParam(searchParams.get("hora")),
      initialPropertyId: searchParams.get("imovel") ?? undefined,
    };
    // Deep-link é lido só no boot: mudar a URL depois não deve remontar o mundo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A experiência é imersiva e usa scroll-lock: o body não deve rolar por baixo.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <World3DViewer
      initialView={initialView}
      initialHour={initialHour}
      initialPropertyId={initialPropertyId}
    />
  );
};

export default World3DPage;
