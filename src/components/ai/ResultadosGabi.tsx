import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchPropertiesByCodigos } from "@/lib/dbProperty";
import { imagemCdn } from "@/lib/imagemOtimizada";
import type { Property } from "@/data/properties";

/**
 * Os imóveis que a Gabi IA encontrou (os 5 mais compatíveis), do mais compatível
 * para o menos, cada um com o % de combinação com o pedido e os motivos. Acima,
 * o que a Gabi entendeu do pedido. Foto, título e preço vêm da ficha do site.
 */
export type ImovelGabi = {
  codigo: string;
  url?: string;
  tipo?: string;
  bairro?: string;
  cidade?: string;
  preco?: string;
  dormitorios?: number;
  suites?: number;
  area_m2?: number | null;
  match?: number;
  vagas?: number;
  motivo?: string[];
  alternativa?: boolean;
};

/** Cor do selo pelo tamanho da combinação (tokens de estado do painel). */
const tomDoMatch = (m: number) => (m >= 90 ? "text-ok" : m >= 70 ? "text-foreground" : "text-atencao");

const ResultadosGabi = ({ imoveis, entendido = [] }: { imoveis: ImovelGabi[]; entendido?: string[] }) => {
  const [fichas, setFichas] = useState<Map<string, Property>>(new Map());
  const chave = imoveis.map((i) => i.codigo).join(",");

  useEffect(() => {
    let vivo = true;
    fetchPropertiesByCodigos(chave.split(",").filter(Boolean))
      .then((lista) => {
        if (!vivo) return;
        const m = new Map<string, Property>();
        for (const p of lista) {
          m.set(p.id, p);
          if (p.code) m.set(String(p.code), p);
        }
        setFichas(m);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [chave]);

  if (!imoveis.length) return null;
  const alternativas = imoveis.every((i) => i.alternativa);

  return (
    <section className="border border-border" aria-label="Imóveis encontrados pela Gabi" data-resultados-gabi>
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <span className="font-display text-[10px] uppercase tracking-[0.24em]">
          {imoveis.length} {imoveis.length === 1 ? "imóvel" : "imóveis"} {alternativas ? "próximos do pedido" : "com mais afinidade"}
        </span>
        <span className="text-[10px] text-muted-foreground">Ordenado por combinação</span>
      </header>
      {entendido.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-4 py-2">
          <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Entendi</span>
          {entendido.map((e) => (
            <span key={e} className="bg-secondary px-2 py-0.5 text-[11px] text-foreground">{e}</span>
          ))}
        </div>
      )}
      <ol className="divide-y divide-border">
        {imoveis.map((i, idx) => {
          const f = fichas.get(i.codigo);
          const titulo = f?.title || [i.tipo, i.bairro].filter(Boolean).join(", ") || `Imóvel ${i.codigo}`;
          const local = f?.location || [i.bairro, i.cidade].filter(Boolean).join(", ");
          const preco = f?.price || i.preco || "Sob consulta";
          const foto = f?.image;
          const specs = [
            (f?.bedrooms || i.dormitorios) && `${f?.bedrooms || i.dormitorios} quartos`,
            (f?.suites || i.suites) && `${f?.suites || i.suites} suítes`,
            (f?.area || i.area_m2) && `${Math.round((f?.area || i.area_m2) as number).toLocaleString("pt-BR")} m²`,
            (f?.garages || i.vagas) && `${f?.garages || i.vagas} vagas`,
          ].filter(Boolean) as string[];
          const destino = f ? `/imovel/${f.id}` : `/imovel/${i.codigo}`;
          return (
            <li key={i.codigo}>
              <Link to={destino} className="group grid grid-cols-[34px_72px_minmax(0,1fr)] items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/40 sm:grid-cols-[40px_96px_minmax(0,1fr)_auto] sm:px-4">
                <span className="flex flex-col items-center gap-0.5" aria-label={typeof i.match === "number" ? `${i.match}% de combinação` : undefined}>
                  {typeof i.match === "number" ? (
                    <>
                      <span className={`font-display text-[15px] leading-none tabular-nums ${tomDoMatch(i.match)}`}>{i.match}%</span>
                      <span className="block h-[2px] w-7 bg-border" aria-hidden>
                        <span className="block h-full bg-foreground" style={{ width: `${Math.max(6, i.match)}%` }} />
                      </span>
                    </>
                  ) : (
                    <span className="font-display text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{idx === 0 ? "Destaque" : `#${idx + 1}`}</span>
                  )}
                </span>
                <span className="block aspect-[4/3] overflow-hidden bg-stone">
                  {foto && <img src={imagemCdn(foto, 240)} onError={(e) => { if (e.currentTarget.src !== foto) e.currentTarget.src = foto; }} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm">{titulo}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {local}
                    {i.codigo && ` · cód. ${i.codigo}`}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{[...specs, ...(i.motivo || []).slice(0, 2)].join(" · ")}</span>
                  <span className="mt-0.5 block text-sm font-medium tabular-nums sm:hidden">{preco}</span>
                </span>
                <span className="hidden text-right text-sm font-medium tabular-nums sm:block">{preco}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

export default ResultadosGabi;
