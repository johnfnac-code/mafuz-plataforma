/**
 * Corretores do Imoview (Integrações).
 *
 * Mostra cada nome de corretor que aparece nos atendimentos do Imoview e com quem
 * ele está ligado na equipe. A ligação é automática (e-mail ou nome); quando não
 * bate, a administração escolhe o corretor aqui e os leads abertos com esse nome
 * passam para ele na hora. Também define o rodízio (quem recebe lead do Imoview
 * sem corretor) e liga ou desliga o aviso de lead novo no sino.
 *
 * Tudo passa por funções do banco que só a administração da MAFUZ executa
 * (migração 20261127120000_mafuz_corretor_imoview_e_alertas).
 */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, RefreshCw, Link2, EyeOff, Bell, Shuffle, Check, AlertCircle, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const db = supabase as unknown as { rpc: Rpc };

export interface LinhaCorretorImoview {
  nome_imoview: string;
  leads: number;
  abertos: number;
  sem_corretor: number;
  broker_id: string | null;
  broker_name: string | null;
  vinculo: "automatico" | "vinculado" | "ignorado" | "sem_vinculo";
}

interface Corretor {
  id: string;
  broker_name: string;
  broker_email: string;
}

interface ConfigLeads {
  rodizio: { padrao?: string[]; [unidade: string]: string[] | undefined } | null;
  alertas: boolean;
}

const ROTULO: Record<LinhaCorretorImoview["vinculo"], { texto: string; classe: string }> = {
  automatico: { texto: "Automático", classe: "bg-ok/10 text-ok" },
  vinculado: { texto: "Vinculado", classe: "bg-info/10 text-info" },
  ignorado: { texto: "Vai para o rodízio", classe: "bg-secondary text-muted-foreground" },
  sem_vinculo: { texto: "Sem vínculo", classe: "bg-atencao/10 text-atencao" },
};

const erroAmigavel = (m: string) =>
  /sem_permissao/.test(m) ? "Só a administração da MAFUZ pode fazer isso." :
  /function .* does not exist|Could not find the function/i.test(m) ? "O banco ainda não tem a atualização 2.11. Rode a publicação do banco." :
  m;

/** Separa "Marcella, Raina; Thais" em itens limpos. */
export function lerEquipe(texto: string): string[] {
  return texto.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 30);
}

const CorretoresImoview = () => {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [salvando, setSalvando] = useState<string | null>(null);
  const [equipe, setEquipe] = useState<string | null>(null);

  const linhas = useQuery({
    queryKey: ["mafuz-corretores-imoview"],
    queryFn: async () => {
      const { data, error } = await db.rpc("mafuz_corretores_imoview");
      if (error) throw new Error(error.message);
      return (data as LinhaCorretorImoview[]) || [];
    },
  });

  const corretores = useQuery({
    queryKey: ["mafuz-corretores-ativos"],
    queryFn: async () => {
      const { data: ag } = await db.rpc("mafuz_main_agency_id");
      const { data, error } = await supabase
        .from("agency_brokers")
        .select("id, broker_name, broker_email")
        .eq("agency_user_id", ag as string)
        .eq("status", "active")
        .order("broker_name");
      if (error) throw new Error(error.message);
      return (data as Corretor[]) || [];
    },
  });

  const config = useQuery({
    queryKey: ["mafuz-config-leads"],
    queryFn: async () => {
      const { data, error } = await db.rpc("mafuz_config_leads", {});
      if (error) throw new Error(error.message);
      return data as ConfigLeads;
    },
  });

  const resumo = useMemo(() => {
    const l = linhas.data || [];
    return {
      nomes: l.length,
      semVinculo: l.filter((x) => x.vinculo === "sem_vinculo").length,
      leadsSemDono: l.reduce((s, x) => s + Number(x.sem_corretor || 0), 0),
    };
  }, [linhas.data]);

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["mafuz-corretores-imoview"] });
    qc.invalidateQueries({ queryKey: ["agency-leads"] });
  };

  const vincular = async (nome: string, brokerId: string | null, ignorar = false) => {
    setSalvando(nome);
    const { data, error } = await db.rpc("mafuz_vincular_corretor_imoview", { _nome_imoview: nome, _broker_id: brokerId, _ignorar: ignorar });
    setSalvando(null);
    if (error) return toast({ title: "Não foi possível salvar", description: erroAmigavel(error.message), variant: "destructive" });
    const n = Number(data || 0);
    toast({
      title: ignorar ? "Nome ignorado" : brokerId ? "Corretor vinculado" : "Vínculo removido",
      description: ignorar
        ? `Leads de "${nome}" sem corretor entram no rodízio.`
        : n > 0 ? `${n} lead${n === 1 ? "" : "s"} aberto${n === 1 ? "" : "s"} ${n === 1 ? "passou" : "passaram"} para o corretor.` : "Os próximos leads com esse nome já chegam atribuídos.",
    });
    atualizar();
  };

  const reprocessar = async () => {
    setSalvando("__reprocessar");
    const { data, error } = await db.rpc("mafuz_reprocessar_atribuicao", { _rodizio: true });
    setSalvando(null);
    if (error) return toast({ title: "Não foi possível reprocessar", description: erroAmigavel(error.message), variant: "destructive" });
    const r = (data || {}) as { pelo_imoview?: number; pelo_rodizio?: number };
    toast({ title: "Leads reprocessados", description: `${r.pelo_imoview ?? 0} pelo corretor do Imoview e ${r.pelo_rodizio ?? 0} pelo rodízio.` });
    atualizar();
  };

  const salvarConfig = async (args: { _rodizio?: unknown; _alertas?: boolean }) => {
    setSalvando("__config");
    const { error } = await db.rpc("mafuz_config_leads", args);
    setSalvando(null);
    if (error) return toast({ title: "Não foi possível salvar", description: erroAmigavel(error.message), variant: "destructive" });
    toast({ title: "Configuração salva" });
    setEquipe(null);
    qc.invalidateQueries({ queryKey: ["mafuz-config-leads"] });
  };

  const equipeAtual = (config.data?.rodizio?.padrao || []).join(", ");
  const erro = linhas.error ? erroAmigavel((linhas.error as Error).message) : null;

  return (
    <section className="rounded-3xl border border-border/60 bg-card p-6 sm:p-7" aria-labelledby="corretores-imoview-titulo">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-secondary border border-border/40 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-foreground" strokeWidth={1.5} />
          </div>
          <div>
            <h3 id="corretores-imoview-titulo" className="font-display text-lg font-semibold text-foreground">Corretores do Imoview</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-xl">
              Cada lead do Imoview chega com o corretor responsável. Quando o nome não bate com alguém da equipe,
              escolha aqui: os leads abertos passam na hora e os próximos já chegam certos.
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" className="rounded-xl gap-2 shrink-0" onClick={reprocessar} disabled={salvando === "__reprocessar"}>
          <RefreshCw className={`w-3.5 h-3.5 ${salvando === "__reprocessar" ? "animate-spin" : ""}`} strokeWidth={1.6} />
          Reprocessar leads sem corretor
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-6">
        {[
          { rotulo: "Nomes no Imoview", valor: resumo.nomes },
          { rotulo: "Sem vínculo", valor: resumo.semVinculo, alerta: resumo.semVinculo > 0 },
          { rotulo: "Leads abertos sem corretor", valor: resumo.leadsSemDono, alerta: resumo.leadsSemDono > 0 },
        ].map((k) => (
          <div key={k.rotulo} className="p-4 rounded-2xl bg-secondary/50 border border-border/30">
            <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground mb-1">{k.rotulo}</p>
            <p className={`font-display text-xl font-semibold tabular-nums ${k.alerta ? "text-atencao" : "text-foreground"}`}>
              {linhas.isLoading ? "…" : k.valor}
            </p>
          </div>
        ))}
      </div>

      {erro ? (
        <div role="alert" className="flex items-start gap-2 p-4 rounded-2xl border border-atencao/30 bg-atencao/5 text-sm text-foreground">
          <AlertCircle className="w-4 h-4 mt-0.5 text-atencao shrink-0" strokeWidth={1.6} /> {erro}
        </div>
      ) : linhas.isLoading ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-xl bg-secondary/60 animate-pulse" />)}
        </div>
      ) : (linhas.data || []).length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">
          Nenhum lead do Imoview com corretor ainda. Assim que a sincronização de atendimentos rodar, os nomes aparecem aqui.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/40">
          <table className="w-full text-sm">
            <thead className="bg-secondary/40 text-[10px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th scope="col" className="text-left font-medium px-4 py-2.5">No Imoview</th>
                <th scope="col" className="text-right font-medium px-3 py-2.5">Abertos</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Na equipe</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Situação</th>
                <th scope="col" className="px-3 py-2.5"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {(linhas.data || []).map((l) => (
                <tr key={l.nome_imoview} className="border-t border-border/30">
                  <td className="px-4 py-2.5 text-foreground font-medium">
                    {l.nome_imoview}
                    <span className="block text-[11px] text-muted-foreground font-normal">{l.leads} lead{l.leads === 1 ? "" : "s"} no total</span>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {l.abertos}
                    {Number(l.sem_corretor) > 0 && <span className="block text-[11px] text-atencao">{l.sem_corretor} sem dono</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <label className="sr-only" htmlFor={`vinc-${l.nome_imoview}`}>Corretor da equipe para {l.nome_imoview}</label>
                    <select
                      id={`vinc-${l.nome_imoview}`}
                      className="h-9 w-full min-w-[12rem] rounded-lg border border-border/60 bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring/30 disabled:opacity-60"
                      value={l.vinculo === "ignorado" ? "" : l.broker_id || ""}
                      disabled={salvando === l.nome_imoview || corretores.isLoading}
                      onChange={(e) => vincular(l.nome_imoview, e.target.value || null)}
                    >
                      <option value="">{l.vinculo === "ignorado" ? "Rodízio" : "Escolher corretor…"}</option>
                      {(corretores.data || []).map((c) => (
                        <option key={c.id} value={c.id}>{c.broker_name}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge className={`${ROTULO[l.vinculo].classe} border-0 text-[10px] uppercase tracking-wider whitespace-nowrap`}>
                      {l.vinculo === "automatico" ? <Check className="w-2.5 h-2.5 mr-1" /> : l.vinculo === "vinculado" ? <Link2 className="w-2.5 h-2.5 mr-1" /> : null}
                      {ROTULO[l.vinculo].texto}
                    </Badge>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {l.vinculo !== "ignorado" ? (
                      <Button variant="ghost" size="sm" className="h-8 rounded-lg text-xs gap-1 text-muted-foreground" onClick={() => vincular(l.nome_imoview, null, true)} disabled={salvando === l.nome_imoview}>
                        <EyeOff className="w-3 h-3" /> Ignorar
                      </Button>
                    ) : (
                      <Button variant="ghost" size="sm" className="h-8 rounded-lg text-xs gap-1 text-muted-foreground" onClick={() => vincular(l.nome_imoview, null)} disabled={salvando === l.nome_imoview}>
                        <X className="w-3 h-3" /> Desfazer
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4 mt-6">
        <div className="p-5 rounded-2xl border border-border/40 bg-secondary/30">
          <div className="flex items-center gap-2 mb-2">
            <Shuffle className="w-4 h-4 text-muted-foreground" strokeWidth={1.6} />
            <h4 className="text-sm font-semibold text-foreground">Rodízio da equipe</h4>
          </div>
          <p className="text-xs text-muted-foreground mb-3">
            Lead do Imoview sem corretor vai para quem tem menos leads abertos nas últimas 24 horas. Nomes ou e-mails, separados por vírgula.
          </p>
          {equipe === null ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-foreground">{config.isLoading ? "…" : equipeAtual || "Ninguém no rodízio"}</p>
              <Button variant="outline" size="sm" className="rounded-xl" onClick={() => setEquipe(equipeAtual)} disabled={!!config.error}>Editar</Button>
            </div>
          ) : (
            <form
              className="flex flex-col sm:flex-row gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const lista = lerEquipe(equipe);
                if (!lista.length) return toast({ title: "Inclua pelo menos uma pessoa no rodízio", variant: "destructive" });
                salvarConfig({ _rodizio: { ...(config.data?.rodizio || {}), padrao: lista } });
              }}
            >
              <label htmlFor="equipe-rodizio" className="sr-only">Equipe do rodízio</label>
              <input id="equipe-rodizio" value={equipe} onChange={(e) => setEquipe(e.target.value)} autoFocus
                className="h-9 flex-1 rounded-lg border border-border/60 bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring/30" />
              <div className="flex gap-2">
                <Button type="submit" size="sm" className="rounded-xl" disabled={salvando === "__config"}>Salvar</Button>
                <Button type="button" variant="ghost" size="sm" className="rounded-xl" onClick={() => setEquipe(null)}>Cancelar</Button>
              </div>
            </form>
          )}
        </div>
        <div className="p-5 rounded-2xl border border-border/40 bg-secondary/30">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-muted-foreground" strokeWidth={1.6} />
              <h4 className="text-sm font-semibold text-foreground" id="aviso-leads-rotulo">Aviso de lead novo</h4>
            </div>
            <Switch
              aria-labelledby="aviso-leads-rotulo"
              checked={config.data?.alertas ?? true}
              disabled={config.isLoading || !!config.error || salvando === "__config"}
              onCheckedChange={(v) => salvarConfig({ _alertas: v })}
            />
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Cada lead novo (Imoview, site, WhatsApp ou Meta Ads) aparece no sino da administração, e o corretor responsável recebe o dele.
          </p>
        </div>
      </div>
    </section>
  );
};

export default CorretoresImoview;
