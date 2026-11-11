/**
 * Barras de contexto dos modos imersivos (interior, rua, voo livre) e a mira.
 *
 * Cada modo tem controles próprios e um jeito próprio de sair — deixar isso
 * explícito no topo da tela é o que evita o usuário se sentir preso quando o
 * mouse é capturado pelo pointer lock.
 */

import type { WorldEngine } from "@/lib/world3d/engine/WorldEngine";
import { useIsMobile } from "@/hooks/use-mobile";
import type { WorldSnapshot } from "@/lib/world3d/types";

import { HudButton, Panel } from "./primitives";

interface ModeBarsProps {
  engine: WorldEngine;
  snapshot: WorldSnapshot;
  propertyName?: string;
  streetViewOpen: boolean;
  onToggleStreetView: () => void;
}

export const ModeBars = ({
  engine,
  snapshot,
  propertyName,
  streetViewOpen,
  onToggleStreetView,
}: ModeBarsProps) => {
  /* No celular não há mouse para travar nem WASD: a instrução certa é a do
     arrasto e do joystick (item 88). Mesmo critério que decide mostrar o
     joystick no viewer, para a dica nunca falar de um controle que não está
     na tela. */
  const isMobile = useIsMobile();

  if (snapshot.mode === "interior") {
    return (
      <Panel className="pointer-events-auto flex flex-wrap items-center gap-2.5 px-4 py-2 text-[12px]">
        <span>
          <b className="text-[#8c8a85]">{propertyName ?? "Interior"}</b>
          {snapshot.dollhouse ? (
            <> — planta 3D · arraste para orbitar · <b>T</b> volta à 1ª pessoa</>
          ) : (
            <> — clique para travar o mouse · <b>WASD</b> anda · <b>E</b> portas · <b>T</b> planta 3D</>
          )}
        </span>
        <HudButton active={snapshot.dollhouse} onClick={() => engine.toggleDollhouse()}>
          Planta 3D (T)
        </HudButton>
        <HudButton onClick={() => engine.toggleFurniture()}>
          Móveis: {snapshot.furnitureVisible ? "ligados" : "ocultos"}
        </HudButton>
        <HudButton variant="gold" onClick={() => engine.exitInterior()}>
          Sair do imóvel
        </HudButton>
      </Panel>
    );
  }

  if (snapshot.mode === "walk") {
    return (
      <Panel className="pointer-events-auto flex flex-wrap items-center gap-2.5 px-4 py-2 text-[12px]">
        <span>
          <b className="text-[#8c8a85]">Modo rua</b>
          {isMobile ? (
            <> — arraste a tela para olhar · o joystick anda</>
          ) : (
            <> — clique para travar o mouse · <b>WASD</b> anda · <b>Shift</b> corre</>
          )}
        </span>
        <HudButton active={streetViewOpen} onClick={onToggleStreetView}>
          Street View
        </HudButton>
        <HudButton variant="gold" onClick={() => engine.toggleWalkMode()}>
          Voltar a voar (R)
        </HudButton>
      </Panel>
    );
  }

  if (snapshot.freeFlight) {
    return (
      <Panel className="pointer-events-auto flex flex-wrap items-center gap-2.5 px-4 py-2 text-[12px]">
        <span>
          <b className="text-[#8c8a85]">Voo livre</b>
          {isMobile ? (
            <> — arraste a tela para olhar · o joystick voa</>
          ) : (
            <>
              {" "}— <b>WASD</b> voa · <b>Espaço</b> sobe · <b>C</b> desce · <b>Shift</b> acelera
            </>
          )}
        </span>
        <HudButton variant="gold" onClick={() => engine.toggleFreeFlight()}>
          Sair (F)
        </HudButton>
      </Panel>
    );
  }

  return null;
};

/** Mira central — só nos modos em que o mouse controla a direção do olhar. */
export const Crosshair = ({ visible }: { visible: boolean }) => {
  if (!visible) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed left-1/2 top-1/2 z-20 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/85 shadow-[0_0_6px_rgba(0,0,0,.7)]"
    />
  );
};
