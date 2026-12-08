/**
 * Refino da busca da Gabi IA, discreto: uma linha "Refinar a busca" que abre e
 * fecha. Aberto, cada pergunta vira uma linha curta com respostas prontas.
 *
 * Nada é enviado a cada clique. A Gabi só refaz a seleção quando:
 *  - todas as perguntas têm resposta (envio automático, com uma pequena pausa
 *    para quem ainda está marcando diferenciais); ou
 *  - a pessoa clica em "Aplicar" com parte das respostas.
 * Diferenciais aceitam várias opções; as demais perguntas, uma.
 *
 * As perguntas vêm do servidor (netlify/shared/gabiBusca.ts › montarRefinos),
 * sempre sobre o que o pedido ainda não disse e com opções que existem na
 * carteira. Só a última resposta da Gabi mostra o refino ativo.
 */
import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, SlidersHorizontal } from "lucide-react";

export type OpcaoRefino = { rotulo: string; mensagem: string };
export type RefinoGabi = { id: string; pergunta: string; opcoes: OpcaoRefino[] };

interface Props {
  refinos: RefinoGabi[];
  onEscolher: (mensagem: string) => void;
  desabilitado?: boolean;
  /** Começa aberto (padrão: fechado). */
  aberto?: boolean;
  /** Pausa antes do envio automático, em ms. */
  pausa?: number;
}

const MULTIPLA = new Set(["desejos"]);

/** "Com piscina", "Com vista" → "Com piscina e com vista". */
const juntar = (partes: string[]) => {
  if (partes.length <= 1) return partes[0] || "";
  const resto = partes.slice(1).map((p) => p.charAt(0).toLowerCase() + p.slice(1));
  return [partes[0], ...resto.slice(0, -1)].join(", ") + " e " + resto[resto.length - 1];
};

export const montarMensagem = (refinos: RefinoGabi[], marcadas: Record<string, string[]>) =>
  refinos
    .map((r) => juntar(r.opcoes.filter((o) => marcadas[r.id]?.includes(o.rotulo)).map((o) => o.mensagem)))
    .filter(Boolean)
    .join(". ");

const RefinosGabi = ({ refinos, onEscolher, desabilitado, aberto: inicial = false, pausa = 1400 }: Props) => {
  const [aberto, setAberto] = useState(inicial);
  const [marcadas, setMarcadas] = useState<Record<string, string[]>>({});
  const [enviado, setEnviado] = useState(false);
  const painel = useId();
  const lista = refinos.slice(0, 3);
  const respondidas = lista.filter((r) => marcadas[r.id]?.length).length;
  const completo = lista.length > 0 && respondidas === lista.length;
  const timer = useRef<number>();

  const enviar = () => {
    if (enviado || !respondidas) return;
    window.clearTimeout(timer.current);
    setEnviado(true);
    onEscolher(montarMensagem(lista, marcadas));
  };

  // Tudo respondido: envia sozinho depois da pausa (cada clique reinicia a pausa).
  useEffect(() => {
    if (!completo || enviado || desabilitado) return;
    timer.current = window.setTimeout(enviar, pausa);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcadas, completo, enviado, desabilitado, pausa]);

  if (!lista.length) return null;

  const alternar = (r: RefinoGabi, rotulo: string) => {
    if (enviado) return;
    setMarcadas((m) => {
      const atual = m[r.id] || [];
      const tem = atual.includes(rotulo);
      const nova = MULTIPLA.has(r.id) ? (tem ? atual.filter((x) => x !== rotulo) : [...atual, rotulo]) : tem ? [] : [rotulo];
      return { ...m, [r.id]: nova };
    });
  };

  return (
    <section aria-label="Refinar a busca" data-refinos-gabi>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-controls={painel}
        className="inline-flex items-center gap-2 py-1 font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground transition-colors hover:text-foreground"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden />
        Refinar a busca
        <span className="tabular-nums opacity-60">· {respondidas}/{lista.length}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${aberto ? "rotate-180" : ""}`} strokeWidth={1.6} aria-hidden />
      </button>
      {aberto && (
        <div id={painel} className="mt-2 border-y border-border/60">
          <ul className="divide-y divide-border/60">
            {lista.map((r) => {
              const multipla = MULTIPLA.has(r.id);
              return (
                <li key={r.id} className="flex flex-col gap-1.5 py-2.5 sm:flex-row sm:items-baseline sm:gap-4">
                  <p className="shrink-0 text-xs text-muted-foreground sm:w-48">
                    {r.pergunta}
                    {multipla && <span className="ml-1 opacity-60">(uma ou mais)</span>}
                  </p>
                  <div className="flex flex-wrap gap-x-1 gap-y-1" role="group" aria-label={r.pergunta}>
                    {r.opcoes.map((o) => {
                      const ativo = !!marcadas[r.id]?.includes(o.rotulo);
                      return (
                        <button
                          key={o.rotulo}
                          type="button"
                          aria-pressed={ativo}
                          disabled={desabilitado || enviado}
                          onClick={() => alternar(r, o.rotulo)}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:pointer-events-none disabled:opacity-40 ${
                            ativo ? "border-foreground bg-foreground text-background" : "border-transparent text-foreground hover:border-border"
                          }`}
                        >
                          {ativo && multipla && <Check className="h-3 w-3" strokeWidth={2} aria-hidden />}
                          {o.rotulo}
                        </button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
          {respondidas > 0 && (
            <div className="flex items-center justify-between gap-3 border-t border-border/60 py-2">
              <p className="text-[11px] text-muted-foreground" aria-live="polite">
                {enviado ? "Refinando a seleção" : completo ? "Aplicando em instantes" : `${respondidas} de ${lista.length} respondidas`}
              </p>
              <button
                type="button"
                onClick={enviar}
                disabled={desabilitado || enviado}
                className="inline-flex items-center gap-1.5 font-display text-[10px] uppercase tracking-[0.24em] text-foreground transition-opacity hover:opacity-70 disabled:opacity-40"
              >
                Aplicar <ArrowRight className="h-3 w-3" strokeWidth={1.8} aria-hidden />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default RefinosGabi;
