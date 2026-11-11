import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAgencyId } from "@/hooks/useAgencyId";
import { getMainAgencyId } from "@/lib/mainAgency";
import { montarConvite } from "@/lib/conviteCorretor";
import { WHITE_STONE_BROKERS_TEAM as EQUIPE_IMOVIEW } from "@/integrations/imoview/reportDataset";
import { IconeConvite, IconeEquipe, IconeFechar, IconeWhatsApp } from "@/components/icones/IconesMafuz";

/**
 * Corretores: a equipe da MAFUZ em um lugar só.
 *  · Equipe — quem está ativo, convidado ou aguardando liberação, com gestão
 *    completa (editar, ativar, pausar, remover, reenviar convite).
 *  · Performance — leads, visitas, captações e vendas de cada um, lado a lado.
 *  · Convidar — cria o acesso e gera link + código para o corretor se cadastrar.
 */

type Corretor = {
  id: string;
  broker_name: string;
  broker_email: string;
  broker_phone: string | null;
  broker_user_id: string | null;
  creci: string | null;
  status: string;
  invited_at: string;
  joined_at: string | null;
  created_at: string;
};
type Metricas = { leads: number; visitas: number; captacoes: number; vendas: number; abertos: number };

const STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: "Ativo", cls: "border-emerald-600/40 text-emerald-700 dark:text-emerald-400" },
  invited: { label: "Convite enviado", cls: "border-sky-600/40 text-sky-700 dark:text-sky-300" },
  pending: { label: "Aguardando liberação", cls: "border-amber-500/50 text-amber-700 dark:text-amber-400" },
  inactive: { label: "Pausado", cls: "border-border text-muted-foreground" },
  rejected: { label: "Recusado", cls: "border-border text-muted-foreground" },
};
const METRICAS: { k: keyof Metricas; label: string }[] = [
  { k: "leads", label: "Leads" },
  { k: "visitas", label: "Visitas" },
  { k: "captacoes", label: "Captações" },
  { k: "vendas", label: "Vendas" },
];
const iniciais = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
const dig = (t?: string | null) => String(t || "").replace(/\D/g, "");
const wa = (fone: string | null, texto: string) => `https://wa.me/${dig(fone).replace(/^(?!55)/, "55")}?text=${encodeURIComponent(texto)}`;

function useDados(agencia: string | null, dias: number) {
  return useQuery({
    queryKey: ["gestao-corretores", agencia, dias],
    enabled: !!agencia,
    refetchInterval: 60000,
    queryFn: async () => {
      const desde = new Date(Date.now() - dias * 86400000);
      const [c, l, v] = await Promise.all([
        supabase.from("agency_brokers").select("id, broker_name, broker_email, broker_phone, broker_user_id, creci, status, invited_at, joined_at, created_at").eq("agency_user_id", agencia!).order("broker_name"),
        supabase.from("agency_leads").select("assigned_broker_id, stage, source, created_at").eq("agency_user_id", agencia!).gte("created_at", desde.toISOString()).not("assigned_broker_id", "is", null).limit(5000),
        supabase.from("appointments").select("broker_id, status, scheduled_date").gte("scheduled_date", desde.toISOString().slice(0, 10)).not("broker_id", "is", null).limit(5000),
      ]);
      const corretores = (c.data || []) as Corretor[];
      const usuarios = corretores.map((x) => x.broker_user_id).filter(Boolean) as string[];
      const p = usuarios.length
        ? await supabase.from("properties").select("user_id").in("user_id", usuarios).gte("created_at", desde.toISOString()).limit(5000)
        : { data: [] as { user_id: string }[] };
      const m = new Map<string, Metricas>();
      const de = (id: string) => m.get(id) || (m.set(id, { leads: 0, visitas: 0, captacoes: 0, vendas: 0, abertos: 0 }), m.get(id)!);
      const porUser = new Map(corretores.filter((x) => x.broker_user_id).map((x) => [x.broker_user_id!, x.id]));
      for (const r of (l.data || []) as { assigned_broker_id: string; stage: string; source: string | null }[]) {
        const x = de(r.assigned_broker_id);
        if (r.source === "whatsapp_captacao") x.captacoes++;
        else x.leads++;
        if (r.stage === "won") x.vendas++;
        if (!["won", "lost"].includes(r.stage)) x.abertos++;
      }
      for (const r of (v.data || []) as { broker_id: string; status: string }[]) {
        const id = porUser.get(r.broker_id);
        if (id && r.status !== "cancelled") de(id).visitas++;
      }
      for (const r of (p.data || []) as { user_id: string }[]) {
        const id = porUser.get(r.user_id);
        if (id) de(id).captacoes++;
      }
      return { corretores, metricas: m };
    },
  });
}

const Chip = ({ status }: { status: string }) => {
  const s = STATUS[status] || STATUS.inactive;
  return <span className={`inline-flex whitespace-nowrap border px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] ${s.cls}`}>{s.label}</span>;
};

type ConviteGerado = { nome: string; telefone: string | null; email: string; codigo: string; link: string; mensagem: string };

const GestaoCorretores = () => {
  const { agencyId } = useAgencyId();
  const qc = useQueryClient();
  const [principal, setPrincipal] = useState<string | null>(null);
  useEffect(() => {
    getMainAgencyId().then(setPrincipal);
  }, []);
  const agencia = principal || agencyId;
  const [dias, setDias] = useState(90);
  const q = useDados(agencia, dias);
  const [aba, setAba] = useState<"equipe" | "performance">("equipe");
  const [form, setForm] = useState<{ aberto: boolean; nome: string; email: string; telefone: string; creci: string; editando?: Corretor }>({ aberto: false, nome: "", email: "", telefone: "", creci: "" });
  const [gerado, setGerado] = useState<ConviteGerado | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [confirmarRemocao, setConfirmarRemocao] = useState<string | null>(null);
  const [copiado, setCopiado] = useState("");
  const [metrica, setMetrica] = useState<keyof Metricas>("leads");

  const corretores = q.data?.corretores || [];
  const met = (id: string) => q.data?.metricas.get(id) || { leads: 0, visitas: 0, captacoes: 0, vendas: 0, abertos: 0 };
  const ativos = corretores.filter((c) => c.status === "active");
  const pendentes = corretores.filter((c) => c.status === "pending");
  const convidados = corretores.filter((c) => c.status === "invited");
  const total = (k: keyof Metricas) => corretores.reduce((s, c) => s + met(c.id)[k], 0);
  const naoConvidados = useMemo(() => {
    const emails = new Set(corretores.map((c) => c.broker_email.toLowerCase()));
    const fones = new Set(corretores.map((c) => dig(c.broker_phone).slice(-9)));
    return EQUIPE_IMOVIEW.filter((u) => !(u.email && emails.has(u.email.toLowerCase())) && !fones.has(dig(u.telefone).slice(-9)));
  }, [corretores]);

  const recarregar = () => qc.invalidateQueries({ queryKey: ["gestao-corretores"] });

  const abrirConvite = (pre?: Partial<{ nome: string; email: string; telefone: string; creci: string }>) => {
    setErro("");
    setGerado(null);
    setForm({ aberto: true, nome: pre?.nome || "", email: pre?.email || "", telefone: pre?.telefone || "", creci: pre?.creci || "" });
  };
  const abrirEdicao = (c: Corretor) => {
    setErro("");
    setGerado(null);
    setForm({ aberto: true, nome: c.broker_name, email: c.broker_email, telefone: c.broker_phone || "", creci: c.creci || "", editando: c });
  };

  const gerarConvite = async (c: Pick<Corretor, "id" | "broker_email" | "broker_name" | "broker_phone">) => {
    const r = await montarConvite({ id: c.id, email: c.broker_email, nome: c.broker_name, agencia: agencia! });
    setGerado({ nome: c.broker_name, telefone: c.broker_phone, email: c.broker_email, ...r });
  };

  const salvar = async () => {
    const email = form.email.trim().toLowerCase();
    if (form.nome.trim().length < 3) return setErro("Informe o nome completo.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setErro("Informe um e-mail válido. É com ele que o corretor vai entrar.");
    if (!agencia) return setErro("Não encontrei a imobiliária da sua conta.");
    setSalvando(true);
    setErro("");
    try {
      if (form.editando) {
        const { error } = await supabase.from("agency_brokers").update({ broker_name: form.nome.trim(), broker_email: email, broker_phone: form.telefone || null, creci: form.creci || null }).eq("id", form.editando.id);
        if (error) throw error;
        setForm((f) => ({ ...f, aberto: false }));
      } else {
        if (corretores.some((c) => c.broker_email.toLowerCase() === email)) throw new Error("Este e-mail já está na equipe. Use Reenviar convite na lista.");
        const { data, error } = await supabase
          .from("agency_brokers")
          .insert({ agency_user_id: agencia, broker_name: form.nome.trim(), broker_email: email, broker_phone: form.telefone || null, creci: form.creci || null, status: "invited", invited_at: new Date().toISOString() })
          .select("id, broker_email, broker_name, broker_phone")
          .single();
        if (error) throw error;
        await gerarConvite(data as Corretor);
      }
      recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  };

  const mudarStatus = async (c: Corretor, status: string) => {
    await supabase.from("agency_brokers").update(status === "active" ? { status, joined_at: c.joined_at || new Date().toISOString() } : { status }).eq("id", c.id);
    if (status === "active" && c.broker_user_id) {
      await supabase.from("broker_profiles").update({ approval_status: "approved" } as never).eq("user_id", c.broker_user_id);
    }
    recarregar();
  };
  const remover = async (c: Corretor) => {
    await supabase.from("agency_brokers").delete().eq("id", c.id);
    setConfirmarRemocao(null);
    recarregar();
  };
  const ativarTodos = async () => {
    for (const c of pendentes) await mudarStatus(c, "active");
  };

  const copiar = async (t: string, k: string) => {
    try {
      await navigator.clipboard.writeText(t);
      setCopiado(k);
      setTimeout(() => setCopiado(""), 1500);
    } catch {
      /* sem permissão */
    }
  };

  const maxMetrica = Math.max(1, ...ativos.map((c) => met(c.id)[metrica]));
  const ranking = [...ativos].sort((a, b) => met(b.id)[metrica] - met(a.id)[metrica]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-xl text-sm text-muted-foreground">Gestão completa da equipe: convites com código, liberação de acesso e a performance de cada corretor.</p>
        <button onClick={() => abrirConvite()} className="flex h-11 items-center gap-2 bg-foreground px-5 font-display text-[10px] uppercase tracking-[0.24em] text-background">
          <IconeConvite size={15} /> Convidar corretor
        </button>
      </div>

      <div className="grid grid-cols-2 gap-px border border-border bg-border md:grid-cols-6">
        {[
          ["Ativos", ativos.length],
          ["Convites enviados", convidados.length],
          ["Aguardando liberação", pendentes.length],
          [`Leads · ${dias} dias`, total("leads")],
          [`Visitas · ${dias} dias`, total("visitas")],
          [`Vendas · ${dias} dias`, total("vendas")],
        ].map(([r, v]) => (
          <div key={String(r)} className="bg-background px-5 py-5">
            <p className="font-display text-3xl font-extralight tabular-nums leading-none">{q.isLoading ? "·" : v}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">{r}</p>
          </div>
        ))}
      </div>

      {pendentes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-amber-500/50 bg-amber-500/5 px-5 py-4">
          <p className="text-sm">
            {pendentes.length === 1 ? `${pendentes[0].broker_name} concluiu o cadastro e aguarda liberação.` : `${pendentes.length} corretores concluíram o cadastro e aguardam liberação.`}
          </p>
          <button onClick={ativarTodos} className="h-9 bg-foreground px-4 font-display text-[10px] uppercase tracking-[0.2em] text-background">
            Liberar {pendentes.length > 1 ? "todos" : "acesso"}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <div className="flex">
          {(["equipe", "performance"] as const).map((k) => (
            <button key={k} onClick={() => setAba(k)} className={`-mb-px border-b-2 px-4 py-3 font-display text-[11px] uppercase tracking-[0.22em] ${aba === k ? "border-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {k === "equipe" ? `Equipe · ${corretores.length}` : "Performance"}
            </button>
          ))}
        </div>
        <div className="mb-2 flex border border-border text-xs">
          {[30, 90, 180].map((d) => (
            <button key={d} onClick={() => setDias(d)} className={`px-3 py-1.5 ${dias === d ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
              {d} dias
            </button>
          ))}
        </div>
      </div>

      {aba === "equipe" ? (
        <div className="space-y-8">
          <section className="border border-border">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1040px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left font-display text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                    <th className="px-5 py-3 font-normal">Corretor</th>
                    <th className="py-3 font-normal">Contato</th>
                    <th className="py-3 font-normal">CRECI</th>
                    <th className="py-3 font-normal">Situação</th>
                    {METRICAS.map((m) => (
                      <th key={m.k} className="py-3 text-right font-normal">{m.label}</th>
                    ))}
                    <th className="py-3 pr-5 text-right font-normal">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {corretores.map((c) => {
                    const x = met(c.id);
                    return (
                      <tr key={c.id} className="border-b border-border last:border-0">
                        <td className="px-5 py-3">
                          <span className="flex items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-border font-display text-[11px] tracking-[0.08em]">{iniciais(c.broker_name)}</span>
                            <span className="min-w-0">
                              <span className="block truncate">{c.broker_name}</span>
                              <span className="block text-[11px] text-muted-foreground">{c.joined_at ? `Desde ${new Date(c.joined_at).toLocaleDateString("pt-BR")}` : `Convidado em ${new Date(c.invited_at || c.created_at).toLocaleDateString("pt-BR")}`}</span>
                            </span>
                          </span>
                        </td>
                        <td className="py-3 text-xs">
                          <span className="block">{c.broker_email}</span>
                          <span className="block text-muted-foreground">{c.broker_phone || "—"}</span>
                        </td>
                        <td className="py-3 text-xs text-muted-foreground">{c.creci || "—"}</td>
                        <td className="py-3"><Chip status={c.status} /></td>
                        {METRICAS.map((m) => (
                          <td key={m.k} className="py-3 text-right tabular-nums">{x[m.k]}</td>
                        ))}
                        <td className="py-3 pr-5">
                          <span className="flex flex-wrap justify-end gap-3 font-display text-[10px] uppercase tracking-[0.16em]">
                            {c.status === "pending" && <button onClick={() => mudarStatus(c, "active")} className="text-foreground underline underline-offset-4">Liberar</button>}
                            {(c.status === "invited" || c.status === "pending") && <button onClick={() => gerarConvite(c)} className="text-muted-foreground hover:text-foreground">Reenviar convite</button>}
                            {c.status === "active" && <button onClick={() => mudarStatus(c, "inactive")} className="text-muted-foreground hover:text-foreground">Pausar</button>}
                            {c.status === "inactive" && <button onClick={() => mudarStatus(c, "active")} className="text-muted-foreground hover:text-foreground">Reativar</button>}
                            <button onClick={() => abrirEdicao(c)} className="text-muted-foreground hover:text-foreground">Editar</button>
                            {confirmarRemocao === c.id ? (
                              <>
                                <button onClick={() => remover(c)} className="text-red-600">Confirmar</button>
                                <button onClick={() => setConfirmarRemocao(null)} className="text-muted-foreground">Cancelar</button>
                              </>
                            ) : (
                              <button onClick={() => setConfirmarRemocao(c.id)} className="text-muted-foreground hover:text-red-600">Remover</button>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {!corretores.length && (
                    <tr>
                      <td colSpan={9} className="px-5 py-10 text-center text-sm text-muted-foreground">
                        {q.isLoading ? "Carregando a equipe" : "Nenhum corretor na plataforma ainda. Comece convidando a equipe abaixo."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {naoConvidados.length > 0 && (
            <section>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-display text-[11px] uppercase tracking-[0.26em]">Equipe no Imoview ainda sem acesso</h3>
                <span className="text-xs text-muted-foreground">{naoConvidados.length} pessoas</span>
              </div>
              <div className="mt-3 grid gap-px border border-border bg-border sm:grid-cols-2 xl:grid-cols-3">
                {naoConvidados.map((u) => (
                  <div key={u.codigo} className="flex items-center justify-between gap-3 bg-background px-4 py-3">
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{u.nome}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[u.cargo, u.telefone].filter(Boolean).join(" · ")}</span>
                    </span>
                    <button onClick={() => abrirConvite({ nome: u.nome, email: u.email, telefone: u.telefone, creci: u.creci || "" })} className="shrink-0 font-display text-[10px] uppercase tracking-[0.18em] underline underline-offset-4">
                      Convidar
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {METRICAS.map((m) => (
              <button key={m.k} onClick={() => setMetrica(m.k)} className={`border px-4 py-2 text-xs ${metrica === m.k ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground"}`}>
                {m.label}
              </button>
            ))}
          </div>
          <section className="border border-border p-5 md:p-6">
            <p className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              Ranking · {METRICAS.find((m) => m.k === metrica)?.label} · {dias} dias
            </p>
            <ol className="mt-5 space-y-3">
              {ranking.map((c, i) => {
                const v = met(c.id)[metrica];
                return (
                  <li key={c.id} className="grid grid-cols-[24px_minmax(0,180px)_minmax(0,1fr)_48px] items-center gap-4 text-sm">
                    <span className="font-display text-xs tabular-nums text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                    <span className="truncate">{c.broker_name}</span>
                    <span className="h-2 bg-muted">
                      <span className={`block h-full transition-[width] duration-700 ${i === 0 && v ? "bg-foreground" : "bg-foreground/55"}`} style={{ width: `${(v / maxMetrica) * 100}%` }} />
                    </span>
                    <span className="text-right tabular-nums">{v}</span>
                  </li>
                );
              })}
              {!ranking.length && <li className="text-sm text-muted-foreground">Sem corretores ativos ainda.</li>}
            </ol>
          </section>
          <div className="grid gap-px border border-border bg-border sm:grid-cols-2 xl:grid-cols-3">
            {ativos.map((c) => {
              const x = met(c.id);
              const conv = x.leads ? Math.round((x.vendas / x.leads) * 100) : 0;
              return (
                <article key={c.id} className="bg-background p-5">
                  <header className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center border border-foreground font-display text-xs">{iniciais(c.broker_name)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{c.broker_name}</span>
                      <span className="block text-[11px] text-muted-foreground">{x.abertos} leads em aberto · conversão {conv}%</span>
                    </span>
                  </header>
                  <div className="mt-5 grid grid-cols-4 gap-3">
                    {METRICAS.map((m) => {
                      const maxK = Math.max(1, ...ativos.map((a) => met(a.id)[m.k]));
                      return (
                        <div key={m.k}>
                          <div className="flex h-16 items-end bg-muted/50">
                            <span className="block w-full bg-foreground/80" style={{ height: `${(x[m.k] / maxK) * 100}%` }} />
                          </div>
                          <p className="mt-2 font-display text-lg font-light tabular-nums leading-none">{x[m.k]}</p>
                          <p className="mt-1 text-[10px] text-muted-foreground">{m.label}</p>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">Leads e vendas: pipeline atribuído a cada corretor. Visitas: agenda. Captações: imóveis cadastrados pelo corretor e captações da Gabi atribuídas a ele.</p>
        </div>
      )}

      {/* Convidar / editar */}
      {form.aberto && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={form.editando ? "Editar corretor" : "Convidar corretor"}>
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto border border-border bg-background">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <p className="font-display text-[11px] uppercase tracking-[0.26em]">{gerado ? "Convite pronto" : form.editando ? "Editar corretor" : "Convidar corretor"}</p>
              <button onClick={() => setForm((f) => ({ ...f, aberto: false }))} aria-label="Fechar">
                <IconeFechar size={16} />
              </button>
            </div>
            {gerado ? (
              <div className="space-y-5 p-6">
                <p className="text-sm text-muted-foreground">Envie o link e o código para {gerado.nome.split(" ")[0]}. O cadastro só é aceito com o e-mail {gerado.email} e este código.</p>
                <div className="border border-foreground px-5 py-5 text-center">
                  <p className="font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Código de acesso</p>
                  <p className="mt-2 font-display text-4xl font-light tracking-[0.4em]">{gerado.codigo}</p>
                </div>
                <div className="break-all border border-border bg-muted/40 px-4 py-3 text-xs">{gerado.link}</div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <a href={wa(gerado.telefone, gerado.mensagem)} target="_blank" rel="noopener noreferrer" className={`flex h-11 items-center justify-center gap-2 bg-foreground font-display text-[10px] uppercase tracking-[0.2em] text-background ${gerado.telefone ? "" : "pointer-events-none opacity-30"}`}>
                    <IconeWhatsApp size={14} /> WhatsApp
                  </a>
                  <a href={`mailto:${gerado.email}?subject=${encodeURIComponent("Seu acesso à plataforma MAFUZ")}&body=${encodeURIComponent(gerado.mensagem)}`} className="flex h-11 items-center justify-center border border-border font-display text-[10px] uppercase tracking-[0.2em] hover:border-foreground">
                    E-mail
                  </a>
                  <button onClick={() => copiar(gerado.mensagem, "msg")} className="h-11 border border-border font-display text-[10px] uppercase tracking-[0.2em] hover:border-foreground">
                    {copiado === "msg" ? "Copiado" : "Copiar mensagem"}
                  </button>
                </div>
              </div>
            ) : (
              <form
                className="space-y-4 p-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  salvar();
                }}
              >
                {[
                  ["nome", "Nome completo", "text"],
                  ["email", "E-mail (login do corretor)", "email"],
                  ["telefone", "WhatsApp", "tel"],
                  ["creci", "CRECI", "text"],
                ].map(([k, rotulo, tipo]) => (
                  <label key={k} className="block">
                    <span className="text-xs text-muted-foreground">{rotulo}</span>
                    <input
                      id={`convite-${k}`}
                      type={tipo}
                      value={form[k as "nome"]}
                      onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                      className="mt-1 h-11 w-full border border-border bg-background px-3 text-sm focus:border-foreground focus:outline-none"
                    />
                  </label>
                ))}
                {erro && <p className="border border-red-500/40 bg-red-500/5 px-3 py-2 text-sm">{erro}</p>}
                <button type="submit" disabled={salvando} className="h-12 w-full bg-foreground font-display text-[10px] uppercase tracking-[0.24em] text-background disabled:opacity-40">
                  {salvando ? "Salvando" : form.editando ? "Salvar alterações" : "Convidar e gerar código"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default GestaoCorretores;
