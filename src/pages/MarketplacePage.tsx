import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Search, X, Map as MapIcon, ArrowUpDown, Loader2 } from "lucide-react";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import PropertyCard from "@/components/PropertyCard";
import PaginationBar from "@/components/PaginationBar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Property } from "@/data/properties";
import { fetchPublishedProperties, fetchPublishedNeighborhoods } from "@/lib/dbProperty";
import SemelhantesBusca from "@/components/SemelhantesBusca";
import { precisaSemelhantes } from "@/lib/buscaSemelhante";
import {
  DEFAULT_FILTERS, SORT_OPTIONS,
  countActiveFilters, filtersToSearchParams, filtersToQuery,
  searchParamsToFilters, sortToOrderBy,
  type UnifiedFilters,
} from "@/lib/propertyFilters";
import { UnifiedFiltersVertical } from "@/components/filters/UnifiedPropertyFilters";
import FiltrosRapidos from "@/components/filters/FiltrosRapidos";

const PAGE_SIZE = 24;

const MarketplacePage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState<UnifiedFilters>(() => searchParamsToFilters(searchParams));

  const [items, setItems] = useState<Property[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [neighborhoods, setNeighborhoods] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [painel, setPainel] = useState(false);

  // Distinct neighborhoods (uma vez)
  useEffect(() => {
    fetchPublishedNeighborhoods().then(setNeighborhoods).catch(() => setNeighborhoods([]));
  }, []);

  // Sync URL <-> filters (sempre que o filtro muda, atualiza URL — sem replace para preservar back)
  useEffect(() => {
    const next = filtersToSearchParams(filters);
    setSearchParams(next, { replace: true });
  }, [filters, setSearchParams]);

  // Reset para página 0 quando qualquer filtro muda
  useEffect(() => {
    setCurrentPage(0);
  }, [filters]);

  // Fetch paginado server-side (debounced)
  useEffect(() => {
    setFetching(true);
    const timeout = setTimeout(async () => {
      const sortOpt = sortToOrderBy(filters.sort);
      const { items: fetched, count } = await fetchPublishedProperties({
        from: currentPage * PAGE_SIZE,
        to: currentPage * PAGE_SIZE + PAGE_SIZE - 1,
        orderBy: sortOpt.orderBy,
        ascending: sortOpt.ascending,
        filters: filtersToQuery(filters),
      });
      setItems(fetched);
      setTotalCount(count);
      setLoading(false);
      setFetching(false);
    }, 400);
    return () => clearTimeout(timeout);
  }, [filters, currentPage]);

  const reset = () => setFilters(DEFAULT_FILTERS);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const goToPage = (page: number) => {
    setCurrentPage(Math.max(0, Math.min(totalPages - 1, page)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const activeFilterCount = countActiveFilters(filters);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      {/* Hero / Header */}
      <section className="pt-24 pb-6 md:pt-28 border-b border-border/40">
        <div className="container px-6 lg:px-12">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="flex flex-col items-center gap-1 text-center">
            <h1 className="font-display text-3xl font-extralight uppercase tracking-[0.08em] text-foreground md:text-4xl">Imóveis</h1>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="font-semibold tabular-nums text-foreground">{totalCount.toLocaleString("pt-BR")}</span>
              {totalCount === 1 ? "imóvel" : "imóveis"}
              {fetching && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground/60" />}
            </p>
          </motion.div>

          {/* Search bar */}
          <div className="mt-6 flex flex-col md:flex-row gap-3 items-stretch">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                placeholder="Buscar por bairro, endereço, código, condomínio…"
                className="pl-11 h-12 rounded-full text-base"
              />
            </div>

            <div className="flex gap-2">
              <Select value={filters.sort} onValueChange={(v) => setFilters({ ...filters, sort: v as UnifiedFilters["sort"] })}>
                <SelectTrigger className="h-12 rounded-full w-full sm:w-auto sm:min-w-[180px]">
                  <ArrowUpDown className="w-4 h-4 mr-2 text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>

              <Link to="/buscar" className="hidden sm:inline-flex">
                <Button variant="outline" className="h-12 rounded-full gap-2 px-5">
                  <MapIcon className="w-4 h-4" /> Mapa
                </Button>
              </Link>
            </div>
          </div>
          <div className="mt-4">
            <FiltrosRapidos
              value={filters}
              onChange={setFilters}
              onMais={() => setPainel(true)}
              ativosExtras={[filters.neighborhood !== "all", filters.bathrooms > 0, filters.areaRange[0] > DEFAULT_FILTERS.areaRange[0] || filters.areaRange[1] < DEFAULT_FILTERS.areaRange[1]].filter(Boolean).length}
            />
          </div>
        </div>
      </section>

      {/* Body: filters + grid */}
      <section className="container px-6 lg:px-12 py-6">
        <div className="space-y-4">
          {/* Painel completo de filtros (aberto por "Mais filtros") */}
          <div className="flex items-center justify-end">
            <Sheet open={painel} onOpenChange={setPainel}>
              <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
                <SheetHeader className="mb-6"><SheetTitle className="font-display text-xl">Filtros</SheetTitle></SheetHeader>
                <UnifiedFiltersVertical
                  value={filters}
                  onChange={setFilters}
                  neighborhoods={neighborhoods}
                  onReset={reset}
                />
              </SheetContent>
            </Sheet>
            {activeFilterCount > 0 && (
              <button onClick={reset} aria-label="Limpar filtros" className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
                <X className="w-3 h-3" /> Limpar
              </button>
            )}
          </div>

          {/* Results */}
          <div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="aspect-[4/3] rounded-2xl bg-secondary/20 animate-pulse" />
                ))}
              </div>
            ) : totalCount === 0 ? (
              <div className="text-center py-20 px-6 rounded-2xl border border-dashed border-border/60">
                <Search className="w-10 h-10 mx-auto mb-4 text-muted-foreground/50" />
                <h3 className="font-display text-xl text-foreground mb-2">Nenhum imóvel corresponde aos filtros</h3>
                <p className="text-sm text-muted-foreground mb-6">Ajuste os filtros ou peça uma busca personalizada — encontramos seu imóvel ideal em até 24h.</p>
                <div className="flex flex-wrap gap-3 justify-center">
                  <Button onClick={reset} variant="outline" className="rounded-full">Limpar filtros</Button>
                  <Link to="/contato"><Button className="btn-premium rounded-none">Falar com curadoria</Button></Link>
                </div>
              </div>
            ) : null}
            {!loading && totalCount === 0 && precisaSemelhantes(0, filtersToQuery(filters)) && <SemelhantesBusca filtros={filtersToQuery(filters)} />}
            {loading || totalCount === 0 ? null : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {items.map((p, i) => (
                    <PropertyCard key={p.id} property={p} index={i} />
                  ))}
                </div>

                <PaginationBar
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={goToPage}
                  disabled={fetching}
                  className="pt-10"
                />
                {precisaSemelhantes(totalCount, filtersToQuery(filters)) && (
                  <SemelhantesBusca filtros={filtersToQuery(filters)} excluir={items.map((p) => p.id)} />
                )}
              </>
            )}
          </div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
};

export default MarketplacePage;
