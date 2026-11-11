/**
 * "Imóveis semelhantes" — o fim da página do imóvel.
 *
 * A página terminava no rodapé: quem não se interessou pelo anúncio saía do
 * site em vez de ver o vizinho um pouco mais barato. Esta seção é a
 * continuação natural da navegação — mesma finalidade, mesmo bairro (ou
 * cidade), faixa de preço próxima. Ver `fetchSimilarProperties`.
 *
 * Não renderiza nada quando não há semelhante: um título sobre uma grade vazia
 * é pior que o rodapé — anuncia que a plataforma não tem acervo.
 */

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import PropertyCard from "@/components/PropertyCard";
import PremiumDivider from "@/components/PremiumDivider";
import { fetchSimilarProperties } from "@/lib/dbProperty";
import type { Property } from "@/data/properties";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { MontarSelecao, MarcadorSelecao } from "@/components/MontarSelecao";

/** Equipe da MAFUZ: corretor, imobiliária ou administração. */
const PAPEIS_EQUIPE = ["broker", "agency", "super_admin"];

interface Props {
  /** O imóvel aberto — é dele que sai o critério de semelhança. */
  property: Property;
  limit?: number;
}

/**
 * O bairro vive dentro de `location` ("Belvedere, Belo Horizonte") — a
 * `Property` do catálogo não tem campo próprio para ele.
 */
const bairroDe = (location: string): string => (location || "").split(",")[0].trim();

const SimilarProperties = ({ property, limit = 6 }: Props) => {
  const [items, setItems] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const { roles } = useAuth();
  const equipe = (roles || []).some((r) => PAPEIS_EQUIPE.includes(String(r)));
  const [montando, setMontando] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const alternar = (id: string) =>
    setSelecionados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  const bairro = bairroDe(property.location);

  useEffect(() => {
    let ativo = true;
    setLoading(true);
    fetchSimilarProperties(
      {
        id: property.id,
        neighborhood: bairro,
        city: property.city,
        priceValue: property.priceValue,
        listingType: property.listingType,
        propertyType: property.type,
      },
      limit,
    )
      .then(r => { if (ativo) setItems(r); })
      .catch(() => { if (ativo) setItems([]); })
      .finally(() => { if (ativo) setLoading(false); });
    return () => { ativo = false; };
  }, [property.id, bairro, property.city, property.priceValue, property.listingType, property.type, limit]);

  // Sem semelhante (ou ainda carregando) a seção não existe — nada de título
  // órfão nem de esqueleto piscando no fim da página.
  if (loading || items.length === 0) return null;

  return (
    <section className="py-12 md:py-16 border-t border-border/40">
      <div className="container px-4 md:px-6 lg:px-12">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="text-center mb-10"
        >
          <h2 className="font-display text-2xl md:text-3xl lg:text-4xl font-semibold text-foreground tracking-tight">
            Imóveis semelhantes
          </h2>
          <p className="text-sm text-muted-foreground mt-2">
            {bairro
              ? `Outras opções em ${bairro} e região, na mesma faixa`
              : "Outras opções na mesma faixa"}
          </p>
          <PremiumDivider size="md" className="mt-4" />
          {equipe && !montando && (
            <Button variant="outline" size="sm" className="mt-5" onClick={() => setMontando(true)}>
              Montar seleção para um cliente
            </Button>
          )}
        </motion.div>

        {equipe && montando && (
          <MontarSelecao
            atual={property}
            semelhantes={items}
            selecionados={selecionados}
            onAlternar={alternar}
            onFechar={() => setMontando(false)}
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
          {items.map((p, i) => (
            <div key={p.id} className="relative">
              {equipe && montando && <MarcadorSelecao marcado={selecionados.has(p.id)} onClick={() => alternar(p.id)} />}
              <PropertyCard property={p} index={i} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default SimilarProperties;
