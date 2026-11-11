/**
 * Painel principal do HUD: busca, atalhos de bairro, ações e ambiente.
 *
 * É o "cockpit" do corretor — tudo que muda a cena sem tocar num imóvel
 * específico mora aqui. Retrátil, porque em telas pequenas ele compete com a
 * própria vista que está vendendo.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Minus, Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MIN_FLIGHT_ALTITUDE_M,
  NEIGHBORHOOD_PRESETS,
  QUALITY_LABEL,
} from "@/lib/world3d/config";
import { searchPlaces, shortPlaceName } from "@/lib/world3d/services/geocode";
import { formatDayOfYear, formatHour } from "@/lib/world3d/sun";
import type { WorldEngine } from "@/lib/world3d/engine/WorldEngine";
import type { GeocodeHit, QualityLevel, WorldSnapshot } from "@/lib/world3d/types";

import { Chip, ControlRow, HudButton, Panel, Section } from "./primitives";

interface ControlPanelProps {
  engine: WorldEngine;
  snapshot: WorldSnapshot;
  propertyCount: number;
  listOpen: boolean;
  onToggleList: () => void;
}

export const ControlPanel = ({
  engine,
  snapshot,
  propertyCount,
  listOpen,
  onToggleList,
}: ControlPanelProps) => {
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const runSearch = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setSearchError(null);
    try {
      const hits = await searchPlaces(trimmed, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setResults(hits);
      if (!hits.length) setSearchError("Nada encontrado");
      // Resultado único (coordenada digitada) dispensa o passo de escolher.
      if (hits.length === 1) {
        engine.flyTo(hits[0].lat, hits[0].lon, 850, shortPlaceName(hits[0].label));
        setResults([]);
        setQuery("");
      }
    } catch {
      if (!controller.signal.aborted) setSearchError("Erro na busca");
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  }, [engine, query]);

  const goTo = (hit: GeocodeHit) => {
    engine.flyTo(hit.lat, hit.lon, 850, shortPlaceName(hit.label));
    setResults([]);
    setQuery("");
  };

  const copyShareLink = async () => {
    const url = engine.buildShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copiado — abre exatamente nesta vista");
    } catch {
      // Clipboard bloqueado (contexto inseguro, permissão negada): o prompt
      // ainda permite copiar à mão.
      window.prompt("Copie o link:", url);
    }
  };

  const takePhoto = () => {
    const link = document.createElement("a");
    link.download = `white-stone-3d-${Date.now()}.png`;
    link.href = engine.takeScreenshot();
    link.click();
    toast("Foto salva — pronta para enviar ao cliente");
  };

  if (collapsed) {
    return (
      <Panel className="pointer-events-auto flex items-center gap-3 px-4 py-2.5">
        <span className="font-display text-sm text-white">Mundo Real 3D</span>
        <HudButton onClick={() => setCollapsed(false)} aria-label="Expandir painel">
          <Plus className="h-3.5 w-3.5" />
        </HudButton>
      </Panel>
    );
  }

  return (
    <Panel className="pointer-events-auto w-[320px] max-w-[calc(100vw-1.75rem)] p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h1 className="font-display text-[15px] leading-tight text-white">
            Mafuz · Mundo Real 3D
          </h1>
          <p className="mt-0.5 text-[11px] text-[#8fa8bd]">
            Google Photorealistic 3D Tiles — planeta navegável
          </p>
        </div>
        <HudButton onClick={() => setCollapsed(true)} aria-label="Recolher painel">
          <Minus className="h-3.5 w-3.5" />
        </HudButton>
      </div>

      {/* ---- busca ---- */}
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7d94a8]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void runSearch();
            }}
            placeholder="endereço, bairro ou lat, lon"
            className="w-full rounded-lg border border-white/12 bg-[#141d28] py-1.5 pl-8 pr-2 text-xs text-[#e8f1f8] outline-none placeholder:text-[#6d829a] focus:border-[#8c8a85]/70"
          />
        </div>
        <HudButton variant="gold" onClick={() => void runSearch()} disabled={searching}>
          {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Ir"}
        </HudButton>
      </div>

      {(results.length > 0 || searchError) && (
        <div className="mt-1.5 max-h-[150px] overflow-auto">
          {searchError && <p className="px-2 py-1.5 text-[11.5px] text-[#8fa8bd]">{searchError}</p>}
          {results.map((hit) => (
            <button
              key={`${hit.lat},${hit.lon},${hit.label}`}
              type="button"
              onClick={() => goTo(hit)}
              className="block w-full rounded-md px-2 py-1.5 text-left text-[11.5px] text-[#c9d9e6] hover:bg-white/8"
            >
              {hit.label}
            </button>
          ))}
        </div>
      )}

      {/* ---- atalhos de bairro ---- */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {NEIGHBORHOOD_PRESETS.map((preset) => (
          <Chip
            key={preset.name}
            active={snapshot.placeName === preset.name}
            onClick={() => engine.flyTo(preset.lat, preset.lon, preset.alt, preset.name)}
          >
            {preset.name}
          </Chip>
        ))}
      </div>

      {/* ---- ações ---- */}
      <div className="mt-3 space-y-2">
        <Section title="Ações" defaultOpen>
          <div className="grid grid-cols-3 gap-1.5">
            <HudButton active={listOpen} onClick={onToggleList}>
              Imóveis {propertyCount > 0 && `(${propertyCount})`}
            </HudButton>
            <HudButton
              active={snapshot.tourActive}
              onClick={() => (snapshot.tourActive ? engine.stopTour() : engine.startTour())}
            >
              Tour
            </HudButton>
            <HudButton active={snapshot.mode === "walk"} onClick={() => engine.toggleWalkMode()}>
              Andar (R)
            </HudButton>
            <HudButton active={snapshot.freeFlight} onClick={() => engine.toggleFreeFlight()}>
              Voo livre (F)
            </HudButton>
            <HudButton active={snapshot.poiActive} onClick={() => engine.togglePoi()}>
              {snapshot.poiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Por perto"}
            </HudButton>
            <HudButton active={snapshot.routeMode} onClick={() => engine.toggleRouteMode()}>
              Rota
            </HudButton>
            <HudButton active={snapshot.cityLifeActive} onClick={() => engine.toggleCityLife()}>
              Vida urbana
            </HudButton>
            {snapshot.trafficAvailable && (
              <HudButton active={snapshot.trafficActive} onClick={() => engine.toggleTraffic()}>
                Trânsito
              </HudButton>
            )}
            <HudButton onClick={takePhoto}>Foto</HudButton>
            <HudButton onClick={() => void copyShareLink()}>Copiar link</HudButton>
          </div>
        </Section>

        {/* ---- ambiente ---- */}
        <Section title="Ambiente — sol · clima · estação">
          <ControlRow label="Hora (céu)" value={formatHour(snapshot.hour)}>
            <Slider
              value={[snapshot.hour]}
              min={0}
              max={24}
              step={0.05}
              onValueChange={([v]) => engine.setHour(v)}
            />
          </ControlRow>
          <ControlRow label="Dia do ano" value={formatDayOfYear(snapshot.dayOfYear)}>
            <Slider
              value={[snapshot.dayOfYear]}
              min={1}
              max={365}
              step={1}
              onValueChange={([v]) => engine.setDayOfYear(v)}
            />
          </ControlRow>
          <ControlRow label="Exposição" value={snapshot.exposure.toFixed(2)}>
            <Slider
              value={[snapshot.exposure]}
              min={0.4}
              max={1.8}
              step={0.05}
              onValueChange={([v]) => engine.setExposure(v)}
            />
          </ControlRow>
        </Section>

        {/* ---- desempenho ---- */}
        <Section title="Sistema — desempenho">
          <ControlRow label="Velocidade" value={`${snapshot.speed} m/s`}>
            <Slider
              value={[snapshot.speed]}
              min={15}
              max={1200}
              step={5}
              onValueChange={([v]) => engine.setSpeed(v)}
            />
          </ControlRow>
          <ControlRow label="Qualidade">
            <Select
              value={snapshot.qualityCeiling}
              onValueChange={(v) => engine.setQuality(v as QualityLevel)}
            >
              <SelectTrigger className="h-8 border-white/12 bg-[#141d28] text-xs text-[#e8f1f8]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(QUALITY_LABEL) as QualityLevel[]).map((level) => (
                  <SelectItem key={level} value={level} className="text-xs">
                    {QUALITY_LABEL[level]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ControlRow>

          {/* O automático pode ceder um nível sob carga e volta sozinho. Dizer
              isso evita a leitura de que o seletor não funcionou. */}
          {snapshot.quality !== snapshot.qualityCeiling && (
            <p className="text-[10.5px] leading-relaxed text-[#7d94a8]">
              Rodando em <b className="text-[#c9d9e6]">{QUALITY_LABEL[snapshot.quality]}</b> para
              manter a fluidez — volta para {QUALITY_LABEL[snapshot.qualityCeiling]} assim que
              sobrar folga.
            </p>
          )}

        </Section>
      </div>

      {/* ---- telemetria ---- */}
      <div className="mt-3 space-y-1 border-t border-white/10 pt-2 text-[11px] text-[#8fa8bd]">
        <div className="flex flex-wrap gap-x-3">
          <span>
            local: <b className="font-semibold text-[#e8f1f8]">{snapshot.placeName}</b>
          </span>
          <span className="tabular-nums">
            {snapshot.lat.toFixed(4)}, {snapshot.lon.toFixed(4)}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-3">
          <span className="tabular-nums">
            <b className="font-semibold text-[#e8f1f8]">{snapshot.fps}</b> fps
          </span>
          <span className="tabular-nums">
            altura <b className="font-semibold text-[#e8f1f8]">{snapshot.altitude} m</b>
          </span>
          {snapshot.weather && <span className="text-[#9fd8ff]">{snapshot.weather.label}</span>}
        </div>
        {/* A etiqueta 3D da rota pode ficar fora de quadro; aqui ela sempre aparece. */}
        {snapshot.routeSummary && (
          <div className="flex items-start gap-2 pt-0.5">
            <span className="text-[#8c8a85]">rota</span>
            <span className="flex-1 text-[#c9d9e6]">{snapshot.routeSummary}</span>
            <button
              type="button"
              onClick={() => engine.clearRoute()}
              className="shrink-0 text-[#7d94a8] underline-offset-2 hover:text-white hover:underline"
            >
              limpar
            </button>
          </div>
        )}
      </div>

      <p className="mt-2 text-[10.5px] leading-relaxed text-[#7d94a8]">
        Arraste orbita · roda dá zoom · <b>WASD</b> voa · <b>E/Q</b> sobe e desce · <b>Shift</b>{" "}
        turbo · duplo clique foca · clique no pin dourado para abrir a ficha.
      </p>
      <p className="mt-1 text-[10.5px] leading-relaxed text-[#7d94a8]">
        O voo trava em <b className="text-[#c9d9e6]">{MIN_FLIGHT_ALTITUDE_M} m</b> acima do terreno,
        cerca do topo de um prédio alto. Abaixo disso a malha 3D do Google perde definição.
        Para o nível da rua, use <b className="text-[#c9d9e6]">Andar (R)</b>.
      </p>
    </Panel>
  );
};
