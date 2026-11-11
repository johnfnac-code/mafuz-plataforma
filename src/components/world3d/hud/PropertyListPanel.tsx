/**
 * Lista dos imóveis com pin no mundo. Clicar leva a câmera até lá e abre a ficha.
 */

import noPhotoPlaceholder from "@/assets/property-placeholder-no-photo.jpg";
import type { WorldEngine } from "@/lib/world3d/engine/WorldEngine";
import type { WorldProperty } from "@/lib/world3d/types";

import { Panel } from "./primitives";

interface PropertyListPanelProps {
  engine: WorldEngine;
  properties: WorldProperty[];
  selectedId: string | null;
  loading: boolean;
}

export const PropertyListPanel = ({
  engine,
  properties,
  selectedId,
  loading,
}: PropertyListPanelProps) => (
  <Panel className="pointer-events-auto flex max-h-[42vh] w-[320px] max-w-[calc(100vw-1.75rem)] flex-col p-3">
    <h3 className="mb-2 shrink-0 px-1 text-[13px] font-semibold text-white">
      Imóveis Mafuz
      {properties.length > 0 && (
        <span className="ml-1 font-normal text-[#8fa8bd]">({properties.length})</span>
      )}
    </h3>

    <div className="min-h-0 flex-1 overflow-auto">
      {loading && <p className="px-1 py-2 text-[11.5px] text-[#8fa8bd]">carregando catálogo…</p>}
      {!loading && properties.length === 0 && (
        <p className="px-1 py-2 text-[11.5px] text-[#8fa8bd]">
          Nenhum imóvel publicado com coordenada precisa nesta seleção.
        </p>
      )}

      {properties.map((property) => (
        <button
          key={property.id}
          type="button"
          onClick={() => engine.openProperty(property.id)}
          className={`flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors ${
            selectedId === property.id ? "bg-[#8c8a85]/15" : "hover:bg-white/8"
          }`}
        >
          <img
            src={property.images[0] ?? noPhotoPlaceholder}
            alt=""
            className="h-10 w-14 shrink-0 rounded-md object-cover"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = noPhotoPlaceholder;
            }}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] text-[#e8f1f8]">{property.name}</span>
            <span className="block text-[11.5px] font-semibold text-[#8c8a85]">
              {property.priceLabel}
            </span>
            <span className="block text-[10.5px] text-[#8fa8bd]">
              {[
                property.area > 0 && `${property.area} m²`,
                property.bedrooms > 0 && `${property.bedrooms}q`,
                property.garages > 0 && `${property.garages} vagas`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
        </button>
      ))}
    </div>
  </Panel>
);
