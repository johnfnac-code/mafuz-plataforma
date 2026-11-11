import { motion } from "framer-motion";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import PropertyCard from "@/components/PropertyCard";
import PropertyCardSkeleton from "@/components/PropertyCardSkeleton";
import { SectionHeader } from "@/components/home/Sections";
import { fetchRegionRecommendations } from "@/lib/recommendations";
import {
  fetchPropertiesByIds,
  fetchFeaturedByCategory,
  fetchFeaturedProperties,
  matchesHeroCategory,
  type HeroCategory,
} from "@/lib/dbProperty";
import { preloadImages } from "@/lib/imagePreload";
import type { Property } from "@/data/properties";

/** Tamanho da grade — 3×3, o mesmo da antiga seção de destaques. */
const GRID_SIZE = 9;
/** Teto da edge function. Pedimos folga porque o chip do hero filtra depois. */
const RECOMMENDED_FETCH = 24;

interface Props {
  /** Âncora da seção. A home usa "imoveis" — é para onde o hero rola. */
  id?: string;
  /** Categoria ativa do hero. Recorta a lista recomendada; ausente, não filtra. */
  category?: HeroCategory;
  /** Rótulo humano da categoria, exibido sob o título. */
  categoryLabel?: string;
  /** CTAs abaixo da grade (ver todos, comparar) — quem monta é a página. */
  footer?: ReactNode;
}

// Seção única de imóveis da Home — antes eram duas ("Imóveis em Destaque" e
// "Imóveis Recomendados para Você"), mostrando estoques diferentes uma sobre a
// outra. Ficou o TÍTULO da primeira e o CONTEÚDO da segunda: a grade é a
// seleção personalizada, e o chip do hero passou a ser um FILTRO dessa seleção
// em vez de uma grade paralela. A personalização não se anuncia — ela aparece
// no resumo abaixo do título quando há o que dizer.
//
// Recomendação determinística por região (recommend-by-region): logado usa os
// marts do ETL; anônimo é personalizado pelo sessionId. A function tem cascata
// de fallback (região → cidade → global → destaques), mas ela não conhece as
// categorias do hero — o recorte por categoria acontece aqui, em memória.
//
// Quando o recorte deixa a grade curta (ex.: "Lote", que raramente aparece no
// histórico de quem navega), completamos com os destaques daquela categoria: a
// seção é a única grade da home e não pode ficar vazia por causa do filtro.
const RecommendedProperties = ({ id, category, categoryLabel, footer }: Props) => {
  const [recomendados, setRecomendados] = useState<Property[]>([]);
  const [carregandoRecomendados, setCarregandoRecomendados] = useState(true);
  const [complemento, setComplemento] = useState<Property[]>([]);
  const [carregandoComplemento, setCarregandoComplemento] = useState(false);

  // A recomendação não depende da categoria: buscamos uma vez e filtramos em
  // memória, para o clique no chip do hero não reinvocar a edge function.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { recommendations } = await fetchRegionRecommendations({ limit: RECOMMENDED_FETCH });
        if (cancelled || recommendations.length === 0) return;
        const props = await fetchPropertiesByIds(recommendations.map((r) => r.property_id));
        if (cancelled) return;
        setRecomendados(props);
        preloadImages(props.map((p) => p.image).filter(Boolean) as string[]);
      } finally {
        if (!cancelled) setCarregandoRecomendados(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const personalizados = useMemo(
    () =>
      (category ? recomendados.filter((p) => matchesHeroCategory(p, category)) : recomendados)
        .slice(0, GRID_SIZE),
    [recomendados, category],
  );

  useEffect(() => {
    if (carregandoRecomendados) return;
    if (personalizados.length >= GRID_SIZE) {
      setComplemento([]);
      return;
    }

    let cancelled = false;
    setCarregandoComplemento(true);
    (category ? fetchFeaturedByCategory(category, GRID_SIZE) : fetchFeaturedProperties(GRID_SIZE))
      .then((items) => {
        if (cancelled) return;
        setComplemento(items);
        preloadImages(items.map((m) => m.image).filter(Boolean) as string[]);
      })
      .finally(() => {
        if (!cancelled) setCarregandoComplemento(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category, carregandoRecomendados, personalizados.length]);

  const itens = useMemo(() => {
    const vistos = new Set(personalizados.map((p) => p.id));
    return [...personalizados, ...complemento.filter((p) => !vistos.has(p.id))]
      .slice(0, GRID_SIZE)
      .map((p) => ({ ...p }));
  }, [personalizados, complemento]);

  // O complemento só segura o esqueleto enquanto não há nada para mostrar —
  // com a parte personalizada em tela, ele chega sem piscar a grade inteira.
  const loading = carregandoRecomendados || (carregandoComplemento && itens.length === 0);

  return (
    <section id={id} className="bg-background py-20 md:py-28">
      <div className="mx-auto max-w-[1440px] px-4 md:px-8 lg:px-12">
        <div className="mb-12">
          <SectionHeader
            eyebrow={categoryLabel ? `Carteira · ${categoryLabel}` : "Carteira Mafuz"}
            title={
              <>
                Imóveis
                <br />
                em destaque.
              </>
            }
          />
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-x-6 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: GRID_SIZE }).map((_, i) => (
              <PropertyCardSkeleton key={`rec-sk-${i}`} />
            ))}
          </div>
        ) : itens.length > 0 ? (
          <div className="grid grid-cols-1 gap-x-6 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
            {itens.map((property, index) => (
              <PropertyCard key={property.id} property={property} index={index} />
            ))}
          </div>
        ) : (
          <div className="text-center py-16">
            <p className="text-muted-foreground">
              {categoryLabel ? (
                <>
                  Nenhum imóvel em{" "}
                  <span className="text-foreground font-medium">{categoryLabel}</span> no momento.
                </>
              ) : (
                "Nenhum imóvel disponível no momento."
              )}
            </p>
            <a href="/imoveis" className="inline-block mt-4 text-sm text-primary hover:underline">
              Ver todos os imóveis
            </a>
          </div>
        )}

        {footer}
      </div>
    </section>
  );
};

export default RecommendedProperties;
