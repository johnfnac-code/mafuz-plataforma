import { Link } from "react-router-dom";
import { IconeEarth, IconeSeta } from "@/components/icones/IconesMafuz";

/**
 * Entrada do MAFUZ Earth no painel. O simulador abre em tela cheia (/earth),
 * só com login, e fica marcado como acesso demo: a versão completa é etapa paga.
 */
export default function EarthEntrada() {
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-xl font-light uppercase tracking-[0.18em]">MAFUZ Earth</h2>
        <span className="border border-foreground/40 px-2 py-1 text-[10px] uppercase tracking-[0.24em]">Acesso demo</span>
      </div>
      <div className="grid gap-6 border border-border p-6 md:grid-cols-[1.4fr_1fr] md:p-8">
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            A região em 3D fotorrealista, com o estoque publicado da MAFUZ como pins. Clique num imóvel para ver fotos,
            valor e chamar no WhatsApp. Sem coordenada exata cadastrada, o pin fica no bairro e aparece como localização aproximada.
          </p>
          <p className="text-xs text-muted-foreground">
            Versão de demonstração. Passeio pelos imóveis, agenda e tráfego ao vivo integrados à operação ficam para a próxima etapa.
          </p>
          <Link to="/earth" className="inline-flex items-center gap-2 bg-foreground px-5 py-3 font-display text-[11px] uppercase tracking-[0.24em] text-background transition-opacity hover:opacity-85">
            Abrir o MAFUZ Earth <IconeSeta size={14} />
          </Link>
        </div>
        <div className="grid place-items-center bg-muted/40 p-6"><IconeEarth size={96} className="text-foreground/70" /></div>
      </div>
    </section>
  );
}
