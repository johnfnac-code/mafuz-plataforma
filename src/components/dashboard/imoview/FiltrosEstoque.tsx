import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, X, Filter, SlidersHorizontal } from "lucide-react";
import { useImoviewTiposImovel, useImoviewCidades, useImoviewBairros, useImoviewUnidades } from "@/integrations/imoview/hooks";
import type { ImoveisQuery } from "@/integrations/imoview/types";
import { BRAND_NAME } from "@/lib/brand";

/**
 * Filtros do estoque (Painel › Estoque › Imóveis), em peça reutilizável:
 * busca + botão "Filtros" que abre o painel completo (finalidade, situação,
 * tipo, unidade, cidade, bairro, valor, condomínio, área, quartos, suítes,
 * banheiros e vagas). Usado no Estoque e no Studio de fotos.
 */

const SITUACOES = ["Disponível", "Vendido", "Alugado", "Reservado", "Pausado"];

export type FiltrosEstoqueQuery = Omit<ImoveisQuery, "numeroPagina" | "numeroRegistros">;

export function useFiltrosEstoque(aoMudar?: () => void) {
  const [finalidade, setFinalidadeS] = useState<string>("all");
  const [situacao, setSituacaoS] = useState<string>("all");
  const [tipo, setTipoS] = useState<string>("all");
  const [cidade, setCidadeS] = useState<string>("all");
  const [bairro, setBairroS] = useState<string>("all");
  const [unidade, setUnidadeS] = useState<string>("all");
  const [search, setSearchS] = useState("");
  const [valorMin, setValorMinS] = useState("");
  const [valorMax, setValorMaxS] = useState("");
  const [condoMin, setCondoMinS] = useState("");
  const [condoMax, setCondoMaxS] = useState("");
  const [areaMin, setAreaMinS] = useState("");
  const [areaMax, setAreaMaxS] = useState("");
  const [quartos, setQuartosS] = useState("any");
  const [suites, setSuitesS] = useState("any");
  const [banheiros, setBanheirosS] = useState("any");
  const [vagas, setVagasS] = useState("any");
  const [showFilters, setShowFilters] = useState(false);

  const com = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    aoMudar?.();
  };

  const tiposQ = useImoviewTiposImovel();
  const cidadesQ = useImoviewCidades();
  const unidadesQ = useImoviewUnidades();
  const bairrosQ = useImoviewBairros(cidade !== "all" ? Number(cidade) : null);

  const cidadeNome = useMemo(
    () => (cidade === "all" ? undefined : cidadesQ.data?.lista.find((c) => String(c.codigo) === cidade)?.nome),
    [cidade, cidadesQ.data],
  );
  const bairroNome = useMemo(
    () => (bairro === "all" ? undefined : bairrosQ.data?.lista.find((b) => String(b.codigo) === bairro)?.nome),
    [bairro, bairrosQ.data],
  );
  const tipoNome = useMemo(
    () => (tipo === "all" ? undefined : tiposQ.data?.lista.find((t) => String(t.codigo) === tipo)?.nome),
    [tipo, tiposQ.data],
  );

  const query: FiltrosEstoqueQuery = useMemo(() => {
    const num = (s: string) => {
      const n = parseFloat(s.replace(/\./g, "").replace(",", "."));
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    const min = (s: string) => (s === "any" ? undefined : parseInt(s, 10));
    return {
      finalidade: finalidade === "all" ? undefined : (Number(finalidade) as 1 | 2),
      tipoImovel: tipo === "all" ? undefined : Number(tipo),
      tipoImovelNome: tipoNome,
      codigoCidade: cidade === "all" ? undefined : Number(cidade),
      cidadeNome,
      codigoBairro: bairro === "all" ? undefined : Number(bairro),
      bairroNome,
      codigoUnidade: unidade === "all" ? undefined : Number(unidade),
      situacaoNome: situacao === "all" ? undefined : situacao,
      textoPesquisa: search || undefined,
      valorMinimo: num(valorMin),
      valorMaximo: num(valorMax),
      valorCondominioMinimo: num(condoMin),
      valorCondominioMaximo: num(condoMax),
      areaMinima: num(areaMin),
      areaMaxima: num(areaMax),
      quartos: min(quartos),
      suites: min(suites),
      banheiros: min(banheiros),
      vagas: min(vagas),
    };
  }, [finalidade, tipo, tipoNome, cidade, cidadeNome, bairro, bairroNome, unidade, situacao, search, valorMin, valorMax, condoMin, condoMax, areaMin, areaMax, quartos, suites, banheiros, vagas]);

  const clearAll = () => {
    setFinalidadeS("all"); setSituacaoS("all"); setTipoS("all");
    setCidadeS("all"); setBairroS("all"); setUnidadeS("all");
    setSearchS("");
    setValorMinS(""); setValorMaxS(""); setCondoMinS(""); setCondoMaxS("");
    setAreaMinS(""); setAreaMaxS("");
    setQuartosS("any"); setSuitesS("any"); setBanheirosS("any"); setVagasS("any");
    aoMudar?.();
  };

  const activeCount = [
    finalidade !== "all", situacao !== "all", tipo !== "all",
    cidade !== "all", bairro !== "all", unidade !== "all",
    valorMin !== "", valorMax !== "", condoMin !== "", condoMax !== "",
    areaMin !== "", areaMax !== "",
    quartos !== "any", suites !== "any", banheiros !== "any", vagas !== "any",
  ].filter(Boolean).length;

  return {
    valores: { finalidade, situacao, tipo, cidade, bairro, unidade, search, valorMin, valorMax, condoMin, condoMax, areaMin, areaMax, quartos, suites, banheiros, vagas },
    set: {
      finalidade: com(setFinalidadeS),
      situacao: com(setSituacaoS),
      tipo: com(setTipoS),
      cidade: com((v: string) => { setCidadeS(v); setBairroS("all"); }),
      bairro: com(setBairroS),
      unidade: com(setUnidadeS),
      search: com(setSearchS),
      valorMin: com(setValorMinS), valorMax: com(setValorMaxS),
      condoMin: com(setCondoMinS), condoMax: com(setCondoMaxS),
      areaMin: com(setAreaMinS), areaMax: com(setAreaMaxS),
      quartos: com(setQuartosS), suites: com(setSuitesS), banheiros: com(setBanheirosS), vagas: com(setVagasS),
    },
    listas: { tipos: tiposQ.data?.lista ?? [], cidades: cidadesQ.data?.lista ?? [], unidades: unidadesQ.data?.lista ?? [], bairros: bairrosQ.data?.lista ?? [], bairrosCarregando: bairrosQ.isLoading },
    query,
    activeCount,
    clearAll,
    showFilters,
    setShowFilters,
  };
}

export type FiltrosEstoqueEstado = ReturnType<typeof useFiltrosEstoque>;

export function BarraFiltrosEstoque({
  f,
  total,
  atualizando,
  rotuloTotal = "imóveis",
  className = "",
}: {
  f: FiltrosEstoqueEstado;
  total?: number | null;
  atualizando?: boolean;
  rotuloTotal?: string;
  className?: string;
}) {
  const { valores: v, set, listas, activeCount, clearAll, showFilters, setShowFilters } = f;
  return (
    <div className={`space-y-3 ${className}`}>
      {/* Barra de filtros — busca + toggle */}
      <Card className="p-4 space-y-3 sticky top-0 z-10 bg-card/95 backdrop-blur">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={v.search} onChange={(e) => set.search(e.target.value)} placeholder="Buscar por código, título, endereço…" className="pl-9 rounded-xl" />
          </div>
          <Button variant="outline" onClick={() => setShowFilters((s) => !s)} className="rounded-xl gap-2" aria-expanded={showFilters}>
            <Filter className="w-4 h-4" />
            Filtros
            {activeCount > 0 && (
              <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-[10px]">
                {activeCount}
              </Badge>
            )}
          </Button>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {typeof total === "number" ? `${total.toLocaleString("pt-BR")} ${rotuloTotal}` : "—"}
            {atualizando && <span className="ml-2 text-[#a8a49c]">atualizando…</span>}
          </span>
          {activeCount > 0 && (
            <Button variant="ghost" size="sm" onClick={clearAll} className="h-7">
              <X className="w-3 h-3 mr-1" />
              Limpar filtros
            </Button>
          )}
        </div>
      </Card>

      {/* Painel completo de filtros (estilo Imoview) */}
      <AnimatePresence>
        {showFilters && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <Card className="border-border/60">
              <div className="flex items-center justify-between px-5 py-3 border-b border-border/50 bg-muted/30">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <SlidersHorizontal className="w-4 h-4 text-[#a8a49c]" />
                  Filtros
                </div>
                <span className="text-xs text-muted-foreground">{activeCount > 0 ? `${activeCount} filtro(s) ativo(s)` : "Refine seu estoque"}</span>
              </div>

              <div className="px-5 py-4 border-b border-border/40">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <FieldBlock label="Finalidade">
                    <Select value={v.finalidade} onValueChange={set.finalidade}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas finalidades</SelectItem>
                        <SelectItem value="2">Venda</SelectItem>
                        <SelectItem value="1">Aluguel</SelectItem>
                      </SelectContent>
                    </Select>
                  </FieldBlock>
                  <FieldBlock label="Situação">
                    <Select value={v.situacao} onValueChange={set.situacao}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Vago/Disponível</SelectItem>
                        {SITUACOES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FieldBlock>
                  <FieldBlock label="Tipo de imóvel">
                    <Select value={v.tipo} onValueChange={set.tipo}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos tipos</SelectItem>
                        {listas.tipos.map((t) => <SelectItem key={t.codigo} value={String(t.codigo)}>{t.nome}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FieldBlock>
                  <FieldBlock label={`Unidade ${BRAND_NAME}`}>
                    <Select value={v.unidade} onValueChange={set.unidade}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas unidades</SelectItem>
                        {listas.unidades.map((u) => <SelectItem key={u.codigo} value={String(u.codigo)}>{u.nome}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FieldBlock>
                </div>
              </div>

              <div className="px-5 py-4 border-b border-border/40">
                <h5 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Localização</h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <FieldBlock label="Cidade">
                    <Select value={v.cidade} onValueChange={set.cidade}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas cidades</SelectItem>
                        {listas.cidades.map((c) => <SelectItem key={c.codigo} value={String(c.codigo)}>{c.nome}/{c.estado}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FieldBlock>
                  <FieldBlock label="Bairro">
                    <Select value={v.bairro} onValueChange={set.bairro} disabled={v.cidade === "all" || listas.bairrosCarregando}>
                      <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos bairros</SelectItem>
                        {listas.bairros.map((b) => <SelectItem key={b.codigo} value={String(b.codigo)}>{b.nome}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FieldBlock>
                </div>
              </div>

              <div className="px-5 py-4">
                <h5 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Características</h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <RangeField label="Valor imóvel (R$)" min={v.valorMin} max={v.valorMax} setMin={set.valorMin} setMax={set.valorMax} />
                  <RangeField label="Valor condomínio (R$)" min={v.condoMin} max={v.condoMax} setMin={set.condoMin} setMax={set.condoMax} />
                  <RangeField label="Área interna (m²)" min={v.areaMin} max={v.areaMax} setMin={set.areaMin} setMax={set.areaMax} />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">
                  <MinSelect label="Quartos" value={v.quartos} onChange={set.quartos} />
                  <MinSelect label="Suítes" value={v.suites} onChange={set.suites} />
                  <MinSelect label="Banheiros" value={v.banheiros} onChange={set.banheiros} />
                  <MinSelect label="Vagas" value={v.vagas} onChange={set.vagas} />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border/40 bg-muted/20">
                <Button variant="ghost" size="sm" onClick={clearAll} disabled={activeCount === 0} className="gap-2">
                  <X className="w-3.5 h-3.5" /> Limpar
                </Button>
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function FieldBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[11px] font-medium text-muted-foreground mb-1.5 block">{label}</label>
      {children}
    </div>
  );
}

function RangeField({ label, min, max, setMin, setMax }: { label: string; min: string; max: string; setMin: (v: string) => void; setMax: (v: string) => void }) {
  return (
    <FieldBlock label={label}>
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-muted-foreground">De</span>
        <Input type="number" inputMode="numeric" placeholder="0" value={min} onChange={(e) => setMin(e.target.value)} className="rounded-lg h-9 text-sm tabular-nums" />
        <span className="text-[11px] text-muted-foreground">até</span>
        <Input type="number" inputMode="numeric" placeholder="∞" value={max} onChange={(e) => setMax(e.target.value)} className="rounded-lg h-9 text-sm tabular-nums" />
      </div>
    </FieldBlock>
  );
}

function MinSelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <FieldBlock label={`${label} (mín)`}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="rounded-lg h-9"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="any">Qualquer</SelectItem>
          {[1, 2, 3, 4, 5].map((n) => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
        </SelectContent>
      </Select>
    </FieldBlock>
  );
}
