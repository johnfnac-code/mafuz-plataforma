import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import PropertyCard from "@/components/PropertyCard";
import PropertyCardSkeleton from "@/components/PropertyCardSkeleton";
import { MafuzMonogram } from "@/components/BrandLogo";
import { IconeWhatsApp } from "@/components/icones/IconesMafuz";
import { fetchPropertiesByCodigos } from "@/lib/dbProperty";
import { linkGabi } from "@/lib/mensagensGabi";
import type { Property } from "@/data/properties";

/**
 * Seleção personalizada: a página que a Gabi monta para um cliente com os
 * imóveis que fizeram sentido na conversa (mafuz.site/selecao?c=1,2,3&n=Ana).
 * Não entra no Google (noindex) e não pede login.
 */
const SelecaoPage = () => {
  const [sp] = useSearchParams();
  const codigos = useMemo(
    () =>
      (sp.get("c") || "")
        .split(",")
        .map((c) => c.trim())
        .filter((c) => /^[\w-]{1,40}$/.test(c))
        .slice(0, 12),
    [sp],
  );
  const nome = (sp.get("n") || "").replace(/[^\p{L}\s'-]/gu, "").trim().slice(0, 30);
  const titulo = (sp.get("t") || "").replace(/[<>]/g, "").trim().slice(0, 80);
  const [imoveis, setImoveis] = useState<Property[] | null>(null);

  useEffect(() => {
    document.title = `${nome ? `Seleção para ${nome}` : "Sua seleção"} · Mafuz Imóveis de Luxo`;
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, [nome]);

  useEffect(() => {
    let vivo = true;
    setImoveis(null);
    fetchPropertiesByCodigos(codigos)
      .then((l) => vivo && setImoveis(l))
      .catch(() => vivo && setImoveis([]));
    return () => {
      vivo = false;
    };
  }, [codigos]);

  const msg = `Olá, Gabi!${nome ? ` Sou ${nome}.` : ""} Vi a seleção que você montou para mim (${codigos.join(", ")}) e quero conversar sobre ela.`;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-[1440px] px-4 pb-20 pt-28 md:px-8 md:pt-32 lg:px-12">
        <header className="grid gap-8 border-b border-border pb-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div>
            <p className="flex items-center gap-3 font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
              <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} /> Seleção MAFUZ
            </p>
            <h1 className="mt-5 font-display text-3xl font-extralight uppercase leading-[1.05] tracking-[0.04em] md:text-5xl [text-wrap:balance]">
              {nome ? `Para ${nome}` : "Sua seleção"}
            </h1>
            <p className="mt-4 max-w-[60ch] text-[17px] leading-relaxed text-muted-foreground">
              {titulo ? `${titulo}. ` : ""}
              {imoveis && imoveis.length
                ? `${imoveis.length} ${imoveis.length === 1 ? "imóvel escolhido" : "imóveis escolhidos"} pela Gabi a partir da sua conversa com a MAFUZ.`
                : "Imóveis escolhidos pela Gabi a partir da sua conversa com a MAFUZ."}
            </p>
          </div>
          <a
            href={linkGabi(msg)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-14 items-center justify-center gap-3 bg-foreground px-7 font-display text-[11px] uppercase tracking-[0.24em] text-background transition-colors hover:bg-graphite"
          >
            <IconeWhatsApp size={17} /> Conversar sobre a seleção
          </a>
        </header>

        {imoveis === null ? (
          <div className="mt-10 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: Math.min(6, Math.max(2, codigos.length)) }).map((_, i) => (
              <PropertyCardSkeleton key={i} />
            ))}
          </div>
        ) : imoveis.length ? (
          <div className="mt-10 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {imoveis.map((p, i) => (
              <PropertyCard key={p.id} property={p} index={i} />
            ))}
          </div>
        ) : (
          <div className="mx-auto mt-16 max-w-[52ch] text-center">
            <p className="text-lg">Os imóveis desta seleção não estão mais disponíveis.</p>
            <p className="mt-3 text-muted-foreground">A carteira da MAFUZ muda todos os dias. A Gabi monta uma seleção nova em poucos minutos.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <a href={linkGabi(msg)} target="_blank" rel="noopener noreferrer" className="flex h-12 items-center gap-3 bg-foreground px-6 font-display text-[10px] uppercase tracking-[0.24em] text-background">
                <IconeWhatsApp size={15} /> Pedir nova seleção
              </a>
              <Link to="/imoveis" className="flex h-12 items-center border border-border px-6 font-display text-[10px] uppercase tracking-[0.24em] hover:border-foreground">
                Ver todos os imóveis
              </Link>
            </div>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
};

export default SelecaoPage;
