import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { chamarPainel, GABI_BASE } from "@/lib/gabiApi";

/**
 * Qualidade das conversas da Gabi: o funil da conversa (onde avança e onde
 * para), os motivos de perda, as objeções mais ditas e o que os clientes mais
 * pedem (bairros, faixas de valor e tipos). Dados do servidor da Gabi.
 */

type Item = { nome: string; total: number };
export type Qualidade = {
  dias: number;
  conversas: number;
  funil: { etapa: string; total: number; pct: number }[];
  conversao_visita: number;
  conversao_lead: number;
  encaminhadas_corretor: number;
  perdas: Item[];
  objecoes: Item[];
  bairros: Item[];
  faixas: Item[];
  tipos: Item[];
  mensagens_ate_primeiro_imovel: number | null;
  nota_pos_visita: number | null;
  notas_pos_visita: number;
  resposta_equipe_mediana_min: number | null;
};

const titulo = "font-display text-[11px] uppercase tracking-[0.26em]";

const Lista = ({ itens, vazio }: { itens: Item[]; vazio: string }) => {
  const max = Math.max(1, ...itens.map((i) => i.total));
  return itens.length ? (
    <ul className="space-y-2.5">
      {itens.map((i) => (
        <li key={i.nome} className="grid grid-cols-[minmax(0,1fr)_40px] items-center gap-3 text-sm">
          <span className="min-w-0">
            <span className="block truncate first-letter:uppercase">{i.nome}</span>
            <span className="mt-1 block h-1 bg-muted">
              <span className="block h-full bg-foreground" style={{ width: `${Math.round((i.total / max) * 100)}%` }} />
            </span>
          </span>
          <span className="text-right text-xs tabular-nums text-muted-foreground">{i.total}</span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-muted-foreground">{vazio}</p>
  );
};

const QualidadeConversas = () => {
  const [dias, setDias] = useState(30);
  const q = useQuery({
    queryKey: ["gabi-qualidade", dias],
    queryFn: () => chamarPainel<Qualidade>(`/painel/whatsapp/qualidade?dias=${dias}`),
    enabled: !!GABI_BASE,
    refetchInterval: 5 * 60000,
    retry: 1,
  });
  const d = q.data;
  if (!GABI_BASE || q.isError) return null;

  return (
    <section className="border border-border" data-qualidade-conversas>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5 md:px-6">
        <h3 className={titulo}>Qualidade das conversas</h3>
        <div className="flex gap-1" role="group" aria-label="Período">
          {[7, 30, 90].map((x) => (
            <button
              key={x}
              onClick={() => setDias(x)}
              className={`h-8 border px-3 font-display text-[10px] uppercase tracking-[0.18em] ${dias === x ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:border-foreground"}`}
            >
              {x} dias
            </button>
          ))}
        </div>
      </header>
      {!d ? (
        <div className="h-48 animate-pulse bg-muted/40" />
      ) : (
        <div className="grid gap-px bg-border lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="bg-background px-5 py-5 md:px-6">
            <p className={`${titulo} text-muted-foreground`}>Funil da conversa</p>
            <ol className="mt-4 space-y-3">
              {d.funil.map((f, i) => (
                <li key={f.etapa} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
                  <span>
                    <span className="flex justify-between gap-3">
                      <span>{f.etapa}</span>
                      <span className="tabular-nums text-muted-foreground">{f.total.toLocaleString("pt-BR")}</span>
                    </span>
                    <span className="mt-1.5 block h-1.5 bg-muted">
                      <span className="block h-full bg-foreground" style={{ width: `${f.pct}%`, opacity: 1 - i * 0.1 }} />
                    </span>
                  </span>
                  <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{f.pct}%</span>
                </li>
              ))}
            </ol>
            <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Mensagens até o 1º imóvel</dt>
                <dd className="mt-1 font-display text-xl font-extralight tabular-nums">{d.mensagens_ate_primeiro_imovel ?? "·"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Nota do pós-visita</dt>
                <dd className="mt-1 font-display text-xl font-extralight tabular-nums">{d.nota_pos_visita !== null ? `${d.nota_pos_visita.toLocaleString("pt-BR")} / 5` : "·"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Resposta da equipe (mediana)</dt>
                <dd className="mt-1 font-display text-xl font-extralight tabular-nums">{d.resposta_equipe_mediana_min !== null ? `${d.resposta_equipe_mediana_min} min` : "·"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Encaminhadas a corretor</dt>
                <dd className="mt-1 font-display text-xl font-extralight tabular-nums">{d.encaminhadas_corretor}</dd>
              </div>
            </dl>
          </div>
          <div className="space-y-6 bg-background px-5 py-5 md:px-6">
            <div>
              <p className={`${titulo} text-muted-foreground`}>Onde as conversas param</p>
              <div className="mt-4">
                <Lista itens={d.perdas} vazio="Nenhuma conversa parada no período." />
              </div>
            </div>
            <div>
              <p className={`${titulo} text-muted-foreground`}>Objeções mais ditas</p>
              <div className="mt-4">
                <Lista itens={d.objecoes} vazio="Nenhuma objeção registrada." />
              </div>
            </div>
          </div>
          <div className="space-y-6 bg-background px-5 py-5 md:px-6">
            <div>
              <p className={`${titulo} text-muted-foreground`}>Bairros mais pedidos</p>
              <div className="mt-4">
                <Lista itens={d.bairros} vazio="Sem bairros no período." />
              </div>
            </div>
            <div>
              <p className={`${titulo} text-muted-foreground`}>Faixas de valor</p>
              <div className="mt-4">
                <Lista itens={d.faixas} vazio="Sem faixas no período." />
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default QualidadeConversas;
