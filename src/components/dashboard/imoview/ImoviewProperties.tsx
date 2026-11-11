import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Home, Database, TrendingUp, Building2 } from "lucide-react";
import { useFiltrosEstoque, BarraFiltrosEstoque } from "./FiltrosEstoque";
import { useImoveisDisponiveis, useImovelDetalhes } from "@/integrations/imoview/hooks";
import type { ImoveisQuery, ImovelResumo } from "@/integrations/imoview/types";
import {
  SALES_STOCK, RENT_STOCK, SALES_TYPES, SALES_NEIGHBORHOODS, SALES_QUALITY,
  SALES_DESTINATION, SALES_SITUATION, RENT_TYPES, RENT_NEIGHBORHOODS,
} from "@/integrations/imoview/reportDataset";
import { formatBRL, formatNumber } from "@/integrations/imoview/format";
import { KpiCard } from "./shared/KpiCard";
import { DonutChart } from "./shared/DonutChart";
import { SourceBarChart } from "./shared/SourceBarChart";
import { RankingTable } from "./shared/RankingTable";
import { BRAND_NAME } from "@/lib/brand";

const PAGE_SIZE = 24;

function getCover(im: ImovelResumo): string | null {
  if (im.urlFotoPrincipal) return im.urlFotoPrincipal;
  if (im.urlfotoprincipal) return im.urlfotoprincipal;
  const f = im.fotos?.[0];
  if (!f) return null;
  return typeof f === "string" ? f : f.url ?? null;
}

function ImovelCard({ im, onOpen }: { im: ImovelResumo; onOpen: () => void }) {
  const cover = getCover(im);
  return (
    <button onClick={onOpen} className="text-left group bg-card border border-border rounded-xl overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_24px_-8px_rgba(20,20,20,0.10)]">
      <div className="relative aspect-[4/3] bg-muted">
        {cover ? (
          <img src={cover} alt={im.titulo} loading="lazy" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#f4f2ec] to-[#e8e3d8]">
            <Home className="w-10 h-10 text-[#a8a49c]/40" />
          </div>
        )}
        <span className="absolute top-2 left-2 text-[10px] font-bold tracking-wider px-2 py-1 rounded bg-foreground text-background uppercase">
          {im.finalidade}
        </span>
        {im.valor && (
          <span className="absolute bottom-2 right-2 text-xs font-semibold px-2.5 py-1 rounded bg-[#a8a49c] text-black">
            {im.valor}
          </span>
        )}
      </div>
      <div className="p-4 space-y-1">
        <h4 className="font-medium text-sm leading-snug line-clamp-2 min-h-[2.5rem]">{im.titulo}</h4>
        <p className="text-xs text-muted-foreground">{im.bairro} · {im.cidade}/{im.estado}</p>
        <div className="flex items-center gap-2 pt-1 text-[11px] text-muted-foreground">
          <span>{im.tipo}</span>
          <span>·</span>
          <span>cód {im.codigo}</span>
        </div>
      </div>
    </button>
  );
}

export default function ImoviewProperties() {
  const [page, setPage] = useState(1);
  const [openCodigo, setOpenCodigo] = useState<number | null>(null);
  // Guarda o resumo do card clicado para renderizar o painel de imediato,
  // mesmo quando a API de detalhes (imovelDetalhes) não retorna nada.
  const [selected, setSelected] = useState<ImovelResumo | null>(null);
  const filtros = useFiltrosEstoque(() => setPage(1));
  const params: ImoveisQuery = useMemo(
    () => ({ ...filtros.query, numeroPagina: page, numeroRegistros: PAGE_SIZE }),
    [filtros.query, page],
  );

  const { data, isLoading, isFetching, error } = useImoveisDisponiveis(params);
  const detalhes = useImovelDetalhes(openCodigo);

  const totalPages = Math.max(1, Math.ceil((data?.quantidade ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <BarraFiltrosEstoque f={filtros} total={data?.quantidade ?? null} atualizando={isFetching} />

      {/* Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-[320px] rounded-xl" />)}
        </div>
      ) : data?.lista.length ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {data.lista.map(im => <ImovelCard key={im.codigo} im={im} onOpen={() => { setSelected(im); setOpenCodigo(im.codigo); }} />)}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Anterior</Button>
              <span className="text-xs text-muted-foreground tabular-nums">página {page} de {totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Próxima</Button>
            </div>
          )}
        </>
      ) : (
        <DatasetStockOverview hasError={!!error} />
      )}

      {/* Sheet de detalhes */}
      <Sheet open={openCodigo != null} onOpenChange={(o) => { if (!o) { setOpenCodigo(null); setSelected(null); } }}>
        <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
          {(() => {
            // Sempre que houver um card selecionado, mostramos os dados do resumo
            // imediatamente. Se a API de detalhes responder, ela enriquece a view
            // (descrição completa, características). Só caímos no skeleton quando
            // não há resumo E a chamada de detalhes ainda está carregando.
            const detalhe = detalhes.data?.imovel;
            const imovel = detalhe ?? selected;
            if (!imovel) {
              return detalhes.isLoading ? (
                <div className="space-y-4 pt-6">
                  <Skeleton className="h-8 w-3/4" />
                  <Skeleton className="h-[260px] w-full" />
                  <Skeleton className="h-32" />
                </div>
              ) : (
                <div className="pt-12 text-center text-sm text-muted-foreground">Sem detalhes disponíveis.</div>
              );
            }
            return (
              <>
                <SheetHeader>
                  <SheetTitle className="font-display text-xl">{imovel.titulo}</SheetTitle>
                  <p className="text-sm text-muted-foreground">{imovel.bairro} · {imovel.cidade}/{imovel.estado}</p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Badge variant="outline">{imovel.finalidade}</Badge>
                    {imovel.situacao && <Badge variant="outline">{imovel.situacao}</Badge>}
                    <Badge variant="outline">cód {imovel.codigo}</Badge>
                    {detalhes.isFetching && !detalhe && <span className="text-[11px] text-muted-foreground self-center">carregando detalhes…</span>}
                  </div>
                </SheetHeader>
                {imovel.fotos && imovel.fotos.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 mt-4">
                    {imovel.fotos.slice(0, 8).map((f, i) => {
                      const url = typeof f === "string" ? f : f.url;
                      return <img key={i} src={url} alt="" className="w-full aspect-[4/3] object-cover rounded-lg" loading="lazy" />;
                    })}
                  </div>
                ) : getCover(imovel) ? (
                  <div className="mt-4">
                    <img src={getCover(imovel)!} alt={imovel.titulo} className="w-full aspect-[4/3] object-cover rounded-lg" loading="lazy" />
                  </div>
                ) : null}
                <div className="grid grid-cols-2 gap-3 mt-6 text-sm">
                  {[
                    ["Tipo", imovel.tipo],
                    ["Destinação", imovel.destinacao],
                    ["Valor", imovel.valor],
                    ["Condomínio", imovel.valorcondominio],
                    ["IPTU", imovel.valoriptu],
                    ["CEP", imovel.cep],
                    ["Quartos", imovel.quartos],
                    ["Suítes", imovel.suites],
                    ["Banheiros", imovel.banheiros],
                    ["Vagas", imovel.vagas],
                    ["Área priv.", imovel.areaprivativa],
                    ["Área constr.", imovel.areaconstruida],
                  ].filter(([, v]) => v != null && v !== "").map(([label, value]) => (
                    <div key={String(label)} className="flex justify-between border-b border-border/40 py-1.5">
                      <span className="text-muted-foreground">{label}</span>
                      <span className="font-medium tabular-nums">{String(value)}</span>
                    </div>
                  ))}
                </div>
                {detalhe?.caracteristicas && detalhe.caracteristicas.length > 0 && (
                  <div className="mt-6">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Características</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {detalhe.caracteristicas.map(c => (
                        <span key={c} className="text-xs px-2 py-1 rounded-none bg-muted">{c}</span>
                      ))}
                    </div>
                  </div>
                )}
                {detalhe?.descricaowebsite && (
                  <p className="mt-6 text-sm leading-relaxed text-muted-foreground whitespace-pre-line">{detalhe.descricaowebsite}</p>
                )}
              </>
            );
          })()}
        </SheetContent>
      </Sheet>
    </div>
  );
}

// =====================================================================
// Fallback do estoque baseado no Relatório Executivo — Abr/2026 
// Exibido quando a API não retorna imóveis (ex: cota/sandbox)
// =====================================================================
function DatasetStockOverview({ hasError }: { hasError: boolean }) {
  const tipoDonut = SALES_TYPES.map((t, i) => ({ name: t.tipo, value: t.volume, colorVar: `--chart-${(i % 8) + 1}` }));
  const qualidadeDonut = SALES_QUALITY.map((q, i) => ({ name: q.faixa, value: q.value, colorVar: `--chart-${(i % 8) + 1}` }));
  const destinacaoDonut = SALES_DESTINATION.map((d, i) => ({ name: d.tipo, value: d.value, colorVar: `--chart-${(i % 8) + 1}` }));
  const situacaoDonut = SALES_SITUATION.map((s, i) => ({ name: s.situacao, value: s.value, colorVar: `--chart-${(i % 8) + 1}` }));
  const bairrosBar = SALES_NEIGHBORHOODS.map((n) => ({ name: n.bairro, value: n.volume }));

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-primary/20 bg-primary/[0.04] text-xs">
        <Database className="w-3.5 h-3.5 text-primary" />
        <span>
          {hasError
            ? `API Imoview indisponível. Mostrando consolidado oficial do Relatório Executivo ${BRAND_NAME} — Abr/2026.`
            : "Sem retorno da API para os filtros. Exibindo consolidado oficial do estoque (Abr/2026)."}
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Imóveis (venda)" value={formatNumber(SALES_STOCK.disponiveis)} icon={Home} accentVar="--chart-1" size="lg" />
        <KpiCard label="VGV total" value={formatBRL(SALES_STOCK.vgv)} icon={TrendingUp} accentVar="--chart-2" size="lg" />
        <KpiCard label="Ticket médio" value={formatBRL(SALES_STOCK.ticketMedio)} icon={Building2} accentVar="--chart-3" size="lg" />
        <KpiCard label="Imóveis (aluguel)" value={formatNumber(RENT_STOCK.disponiveis)} icon={Home} accentVar="--chart-4" size="lg" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Top tipos · Venda</h4>
          <DonutChart data={tipoDonut} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Destinação</h4>
          <DonutChart data={destinacaoDonut} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Qualidade do cadastro</h4>
          <DonutChart data={qualidadeDonut} />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Situação</h4>
          <DonutChart data={situacaoDonut} />
        </Card>
      </div>

      <Card className="p-5">
        <h4 className="font-display text-lg mb-3">Top bairros · Venda</h4>
        <SourceBarChart data={bairrosBar} colorVar="--chart-1" height={Math.max(220, bairrosBar.length * 32)} />
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Tipos · Venda (volume × VGV)</h4>
          <RankingTable
            rows={SALES_TYPES as any}
            columns={[
              { key: "tipo", header: "Tipo" },
              { key: "volume", header: "Volume", align: "right", render: (r: any) => formatNumber(r.volume) },
              { key: "valor", header: "VGV", align: "right", render: (r: any) => formatBRL(r.valor) },
            ]}
            pageSize={10}
          />
        </Card>
        <Card className="p-5">
          <h4 className="font-display text-lg mb-3">Tipos · Aluguel (volume × VGA)</h4>
          <RankingTable
            rows={RENT_TYPES as any}
            columns={[
              { key: "tipo", header: "Tipo" },
              { key: "volume", header: "Volume", align: "right", render: (r: any) => formatNumber(r.volume) },
              { key: "valor", header: "VGA mensal", align: "right", render: (r: any) => formatBRL(r.valor) },
            ]}
            pageSize={10}
          />
        </Card>
      </div>

      <Card className="p-5">
        <h4 className="font-display text-lg mb-3">Top bairros · Aluguel</h4>
        <RankingTable
          rows={RENT_NEIGHBORHOODS as any}
          columns={[
            { key: "bairro", header: "Bairro" },
            { key: "volume", header: "Imóveis", align: "right", render: (r: any) => formatNumber(r.volume) },
            { key: "valor", header: "VGA mensal", align: "right", render: (r: any) => formatBRL(r.valor) },
          ]}
          pageSize={10}
        />
      </Card>
    </div>
  );
}
