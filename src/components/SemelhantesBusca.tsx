/**
 * Bloco "Semelhantes ao que você buscou" da página de imóveis. Aparece quando
 * a busca voltou vazia ou com poucos resultados. Ver `etapasSemelhantes`.
 */
import { useEffect, useState } from "react";
import PropertyCard from "@/components/PropertyCard";
import { fetchPublishedProperties, type PublishedListFilters } from "@/lib/dbProperty";
import { etapasSemelhantes } from "@/lib/buscaSemelhante";
import type { Property } from "@/data/properties";

interface Props {
  filtros: PublishedListFilters;
  /** Ids já exibidos na busca, para não repetir. */
  excluir?: string[];
}

const SemelhantesBusca = ({ filtros, excluir = [] }: Props) => {
  const [itens, setItens] = useState<Property[]>([]);
  const [rotulo, setRotulo] = useState("");
  const chave = JSON.stringify(filtros) + excluir.join(",");

  useEffect(() => {
    let vivo = true;
    (async () => {
      for (const etapa of etapasSemelhantes(filtros)) {
        const { items } = await fetchPublishedProperties({ from: 0, to: 11, filters: etapa.filtros, orderBy: "created_at", ascending: false }).catch(() => ({ items: [] as Property[] }));
        const novos = items.filter((p) => !excluir.includes(p.id)).slice(0, 8);
        if (novos.length >= 2) {
          if (vivo) {
            setItens(novos);
            setRotulo(etapa.rotulo);
          }
          return;
        }
      }
      if (vivo) setItens([]);
    })();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  if (itens.length === 0) return null;
  return (
    <section className="mt-14 border-t border-border/40 pt-10" aria-label="Imóveis semelhantes à sua busca">
      <h2 className="font-display text-2xl text-foreground">Semelhantes ao que você buscou</h2>
      <p className="mt-1 text-sm text-muted-foreground">{rotulo}</p>
      <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {itens.map((p, i) => (
          <PropertyCard key={p.id} property={p} index={i} />
        ))}
      </div>
    </section>
  );
};

export default SemelhantesBusca;
