/**
 * Legenda filtrável dos pontos de interesse encontrados no raio de ~1 km.
 * Clicar numa categoria some com ela na cena sem refazer a consulta.
 */

import { POI_CATEGORIES, POI_CATEGORY_KEYS } from "@/lib/world3d/config";
import type { WorldEngine } from "@/lib/world3d/engine/WorldEngine";
import type { WorldSnapshot } from "@/lib/world3d/types";

import { HudButton, Panel } from "./primitives";

export const PoiPanel = ({
  engine,
  snapshot,
}: {
  engine: WorldEngine;
  snapshot: WorldSnapshot;
}) => {
  const counts = snapshot.poiCounts ?? {};
  const hidden = new Set(snapshot.hiddenPoiCategories);

  return (
    <Panel className="pointer-events-auto w-[212px] p-3">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8fa3b5]">
        O que há por perto
      </p>

      <div className="space-y-0.5">
        {POI_CATEGORY_KEYS.map((key) => {
          const count = counts[key] ?? 0;
          const meta = POI_CATEGORIES[key];
          const off = hidden.has(key);
          return (
            <button
              key={key}
              type="button"
              disabled={count === 0}
              onClick={() => engine.togglePoiCategory(key)}
              className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-[11.5px] text-[#c9d9e6] transition-opacity hover:bg-white/8 disabled:cursor-default disabled:hover:bg-transparent"
              style={{ opacity: count === 0 ? 0.25 : off ? 0.35 : 1 }}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: meta.cssColor }}
              />
              <span className="flex-1 text-left">{meta.label}</span>
              <b className="tabular-nums text-[#8c8a85]">{count}</b>
            </button>
          );
        })}
      </div>

      <HudButton className="mt-2 w-full" onClick={() => engine.togglePoi()}>
        Ocultar
      </HudButton>
    </Panel>
  );
};
