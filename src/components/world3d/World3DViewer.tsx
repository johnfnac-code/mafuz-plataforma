/**
 * Mundo Real 3D — casca React da experiência.
 *
 * Monta o canvas, alimenta o motor com o catálogo publicado do Supabase e
 * organiza o HUD por cima. Toda a lógica 3D vive em `lib/world3d`; aqui só
 * existe layout, carregamento de dados e o que o usuário clica.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";

import { useIsMobile } from "@/hooks/use-mobile";
import TouchJoystick from "@/components/TouchJoystick";
import { joystickToKeys } from "@/lib/joystick";
import { fetchPropertiesForMap } from "@/lib/dbProperty";
import { toWorldProperties } from "@/lib/world3d/adapter";
import { ONBOARDING_STORAGE_KEY } from "@/lib/world3d/config";
import type { WorldEngineOptions } from "@/lib/world3d/engine/WorldEngine";

import { useWorldEngine } from "./useWorldEngine";
import { Compass } from "./hud/Compass";
import { ConstructionControl } from "./hud/ConstructionControl";
import { ControlPanel } from "./hud/ControlPanel";
import { Crosshair, ModeBars } from "./hud/ModeBars";
import { ErrorOverlay, LoadingOverlay, OnboardingOverlay } from "./hud/Overlays";
import { PoiPanel } from "./hud/PoiPanel";
import { PropertyListPanel } from "./hud/PropertyListPanel";
import { PropertySheet } from "./hud/PropertySheet";
import { StreetViewPip } from "./hud/StreetViewPip";
import { HudButton, Panel } from "./hud/primitives";

export interface World3DViewerProps extends WorldEngineOptions {
  /** Imóvel aberto automaticamente no boot (deep-link `?imovel=`). */
  initialPropertyId?: string;
  /** Para onde volta o botão de sair. */
  backHref?: string;
}

export const World3DViewer = ({
  initialPropertyId,
  backHref = "/buscar",
  ...engineOptions
}: World3DViewerProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const { engine, snapshot } = useWorldEngine(containerRef, engineOptions);

  const [listOpen, setListOpen] = useState(false);
  const [streetViewOpen, setStreetViewOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [fading, setFading] = useState(false);
  const deepLinkDone = useRef(false);

  // ---- catálogo publicado ----
  const { data: properties = [], isLoading } = useQuery({
    queryKey: ["world3d-properties"],
    queryFn: () => fetchPropertiesForMap(),
    staleTime: 5 * 60 * 1000,
  });

  const worldProperties = useMemo(() => toWorldProperties(properties), [properties]);

  useEffect(() => {
    engine?.setProperties(worldProperties);
  }, [engine, worldProperties]);

  // Abre o imóvel do deep-link assim que ele existir no mundo (uma única vez).
  useEffect(() => {
    if (!engine || deepLinkDone.current || !initialPropertyId) return;
    if (!worldProperties.some((p) => p.id === initialPropertyId)) return;
    deepLinkDone.current = true;
    const timer = window.setTimeout(() => engine.openProperty(initialPropertyId), 2000);
    return () => window.clearTimeout(timer);
  }, [engine, worldProperties, initialPropertyId]);

  // ---- onboarding (uma vez por navegador) ----
  useEffect(() => {
    if (localStorage.getItem(ONBOARDING_STORAGE_KEY)) return;
    setShowOnboarding(true);
  }, []);

  // ---- fade nas trocas de modo ----
  const mode = snapshot?.mode;
  useEffect(() => {
    if (!mode) return;
    setFading(true);
    const timer = window.setTimeout(() => setFading(false), 450);
    return () => window.clearTimeout(timer);
  }, [mode]);

  // Sair do modo rua fecha o Street View junto — ele não faz sentido voando.
  useEffect(() => {
    if (mode !== "walk" && streetViewOpen) setStreetViewOpen(false);
  }, [mode, streetViewOpen]);

  const selectedProperty = snapshot?.selectedPropertyId
    ? worldProperties.find((p) => p.id === snapshot.selectedPropertyId)
    : undefined;

  const pointerLocked =
    snapshot?.mode === "walk" ||
    snapshot?.freeFlight ||
    (snapshot?.mode === "interior" && !snapshot.dollhouse);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#0b1016]">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Vinheta: escurece as bordas e joga o olho para o centro da cena. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-[5]"
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 62%, rgba(6,10,14,.36) 100%)",
        }}
      />

      {/* Transição de modo */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-40 bg-black transition-opacity duration-300"
        style={{ opacity: fading ? 0.85 : 0 }}
      />

      <Crosshair visible={Boolean(pointerLocked)} />

      {engine && snapshot && (
        <div className="pointer-events-none absolute inset-0 z-30">
          {/* topo-esquerda */}
          <div className="absolute left-3.5 top-3.5 max-h-[calc(100vh-1.75rem)] overflow-auto">
            <ControlPanel
              engine={engine}
              snapshot={snapshot}
              propertyCount={worldProperties.length}
              listOpen={listOpen}
              onToggleList={() => setListOpen((v) => !v)}
            />
          </div>

          {/* topo-centro */}
          <div className="absolute left-1/2 top-3.5 -translate-x-1/2">
            <ModeBars
              engine={engine}
              snapshot={snapshot}
              propertyName={selectedProperty?.name}
              streetViewOpen={streetViewOpen}
              onToggleStreetView={() => setStreetViewOpen((v) => !v)}
            />
          </div>

          {/* topo-direita */}
          <div className="absolute right-3.5 top-3.5 flex max-h-[calc(100vh-1.75rem)] flex-col items-end gap-2.5">
            <div className="pointer-events-auto flex items-center gap-2">
              <Link to={backHref}>
                <HudButton aria-label="Sair do mundo 3D">
                  <ArrowLeft className="h-3.5 w-3.5" /> Sair
                </HudButton>
              </Link>
              <Compass heading={snapshot.heading} />
            </div>

            {selectedProperty && (
              <div className="min-h-0 flex-1">
                <PropertySheet engine={engine} snapshot={snapshot} property={selectedProperty} />
              </div>
            )}
          </div>

          {/* rodapé-esquerda — joystick de toque (item 88).
              Só no celular: no desktop existe WASD, e um controle na tela ali
              cobriria a lista de imóveis por nada. Sai de cena quando a lista
              está aberta, que é o único momento em que o canto é dela.

              O motor recebe as quatro direções já resolvidas; a matemática (zona
              morta, saturação, curva, diagonal) está em `@/lib/joystick`. */}
          {isMobile && !listOpen && snapshot.status === "ready" && (
            <div className="pointer-events-auto absolute bottom-6 left-5">
              <TouchJoystick
                label="Mover pelo mundo 3D"
                onChange={(v) => engine.setTouchMove(joystickToKeys(v))}
              />
            </div>
          )}

          {/* rodapé-esquerda */}
          {listOpen && (
            <div className="absolute bottom-3.5 left-3.5">
              <PropertyListPanel
                engine={engine}
                properties={worldProperties}
                selectedId={snapshot.selectedPropertyId}
                loading={isLoading}
              />
            </div>
          )}

          {/* rodapé-centro */}
          {snapshot.constructionPhase != null && selectedProperty && (
            <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2">
              <ConstructionControl
                engine={engine}
                phase={snapshot.constructionPhase}
                propertyName={selectedProperty.name}
              />
            </div>
          )}

          {/* rodapé-direita */}
          <div className="absolute bottom-3.5 right-3.5 flex flex-col items-end gap-2.5">
            {streetViewOpen && snapshot.mode === "walk" && (
              <StreetViewPip engine={engine} onClose={() => setStreetViewOpen(false)} />
            )}
            {snapshot.poiActive && !isMobile && <PoiPanel engine={engine} snapshot={snapshot} />}
            <Panel className="px-2.5 py-1 text-[10.5px] text-[#b7c8d6]">{snapshot.attribution}</Panel>
          </div>
        </div>
      )}

      {snapshot?.status === "loading" && <LoadingOverlay />}
      {snapshot?.status === "error" && snapshot.errorMessage && (
        <ErrorOverlay message={snapshot.errorMessage} />
      )}
      {showOnboarding && snapshot?.status === "ready" && (
        <OnboardingOverlay
          onDismiss={() => {
            localStorage.setItem(ONBOARDING_STORAGE_KEY, "1");
            setShowOnboarding(false);
          }}
        />
      )}
    </div>
  );
};

export default World3DViewer;
