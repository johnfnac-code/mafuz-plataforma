/**
 * Refino da busca da Gabi IA: até 3 cartões, cada um com uma pergunta e
 * respostas prontas. Clicar numa resposta manda a frase como se a pessoa
 * tivesse escrito ("Prefiro no Vila da Serra"), e a Gabi refaz a seleção.
 *
 * As perguntas vêm do servidor (netlify/shared/gabiBusca.ts › montarRefinos),
 * sempre sobre o que o pedido ainda não disse e com opções que existem na
 * carteira. Só a última resposta da Gabi mostra os cartões ativos.
 */
import { SlidersHorizontal } from "lucide-react";

export type OpcaoRefino = { rotulo: string; mensagem: string };
export type RefinoGabi = { id: string; pergunta: string; opcoes: OpcaoRefino[] };

interface Props {
  refinos: RefinoGabi[];
  onEscolher: (mensagem: string) => void;
  desabilitado?: boolean;
}

const RefinosGabi = ({ refinos, onEscolher, desabilitado }: Props) => {
  if (!refinos.length) return null;
  return (
    <section aria-label="Refinar a busca" className="space-y-2.5" data-refinos-gabi>
      <div className="flex items-center gap-2 font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
        <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden />
        Refinar a busca
      </div>
      <div className="grid gap-2.5 sm:grid-cols-3">
        {refinos.slice(0, 3).map((r) => (
          <div key={r.id} className="flex flex-col gap-2.5 border border-border bg-card p-3">
            <p className="text-[13px] leading-snug text-foreground">{r.pergunta}</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={r.pergunta}>
              {r.opcoes.map((o) => (
                <button
                  key={o.rotulo}
                  type="button"
                  disabled={desabilitado}
                  onClick={() => onEscolher(o.mensagem)}
                  className="border border-border px-2.5 py-1.5 text-xs text-foreground transition-colors hover:border-foreground hover:bg-foreground hover:text-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:pointer-events-none disabled:opacity-40"
                >
                  {o.rotulo}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

export default RefinosGabi;
