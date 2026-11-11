/**
 * Controle das fases da obra (digital twin), ancorado no rodapé.
 * Arrastar percorre terreno → fundação → estrutura → fachada → entregue.
 */

import { X } from "lucide-react";

import { Slider } from "@/components/ui/slider";
import type { WorldEngine } from "@/lib/world3d/engine/WorldEngine";

import { HudButton, Panel } from "./primitives";

export const ConstructionControl = ({
  engine,
  phase,
  propertyName,
}: {
  engine: WorldEngine;
  phase: number;
  propertyName: string;
}) => (
  <Panel className="pointer-events-auto flex w-[420px] max-w-[calc(100vw-1.75rem)] items-center gap-3 px-4 py-2.5">
    <b className="shrink-0 whitespace-nowrap text-[12px] text-[#8c8a85]">Obra · {propertyName}</b>
    <Slider
      value={[phase * 100]}
      min={0}
      max={100}
      step={1}
      onValueChange={([v]) => engine.setConstructionPhase(v / 100)}
      className="min-w-0 flex-1"
    />
    <span className="w-[92px] shrink-0 text-[11.5px] text-[#c9d9e6]">
      {engine.construction.describePhase(phase)}
    </span>
    <HudButton onClick={() => engine.construction.close()} aria-label="Fechar obra">
      <X className="h-3.5 w-3.5" />
    </HudButton>
  </Panel>
);
