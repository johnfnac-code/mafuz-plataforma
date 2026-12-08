import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import GestaoCorretores from "@/components/dashboard/GestaoCorretores";
import { IconeConvite, IconeFechar, IconeWhatsApp } from "@/components/icones/IconesMafuz";

/**
 * Pessoas: quem acessa o painel da MAFUZ e com que tipo de acesso.
 *  · Convidar — nome, e-mail, WhatsApp e tipo de acesso. Sem código, sem CPF;
 *    CRECI é opcional. Quando a pessoa entra com esse e-mail, o acesso já vale.
 *  · Tipo de acesso — corretor, administrador ou os dois, trocado com um toque.
 *  · Desempenho — os números de cada corretor (a tela antiga de Corretores).
 */

type Papel = "corretor" | "admin" | "admin+corretor";
type Pessoa = {
  user_id: string | null;
  nome: string;
  email: string;
  telefone: string | null;
  creci: string | null;
  papel: Papel | null;
  situacao: "ativo" | "convidado" | "aguardando";
  ultimo_acesso: string | null;
  criado_em: string | null;
};

const PAPEIS: { k: Papel; label: string }[] = [
  { k: "corretor", label: "Corretor" },
  { k: "admin", label: "Administrador" },
  { k: "admin+corretor", label: "Os dois" },
];
const SITUACAO: Record<Pessoa["situacao"], { label: string; cls: string }> = {
  ativo: { label: "Ativo", cls: "border-ok/40 text-ok dark:text-emerald-400" },
  convidado: { label: "Convidado", cls: "border-sky-600/40 text-sky-700 dark:text-sky-300" },
  aguardando: { label: "Pediu acesso", cls: "border-atencao/50 text-atencao dark:text-amber-400" },
};
const ERROS: Record<string, string> = {
  sem_permissao: "Só administradores podem mudar acessos.",
  precisa_de_um_administrador: "A MAFUZ precisa de pelo menos um administrador. Promova outra pessoa antes.",
  nao_remova_a_si_mesmo: "Você não pode remover o seu próprio acesso.",
  conta_dona_da_carteira: "Esta é a conta dona da carteira e não pode ser removida.",
  nome_obrigatorio: "Informe o nome.",
  nao_e_da_equipe: "Esta pessoa não faz parte da equipe da MAFUZ.",
  senha_padrao_nao_configurada: "A senha padrão ainda não foi configurada no servidor.",
};
const traduzir = (e: unknown) => {
  const m = String((e as { message?: string })?.message || e || "");
  const k = Object.keys(ERROS).find((x) => m.includes(x));
  return k ? ERROS[k] : "Não foi possível concluir. Tente de novo.";
};
const iniciais = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
const dig = (t?: string | null) => String(t || "").replace(/\D/g, "");
const quando = (d: string | null) => (d ? new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : "nunca");
const db = supabase as unknown as { rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };

function linkDeAcesso(email: string) {
  return `${window.location.origin}/login?perfil=equipe&modo=signup&email=${encodeURIComponent(email)}`;
}
function mensagemConvite(nome: string, email: string) {
  return `Olá, ${nome.split(" ")[0]}. Seu acesso ao painel da MAFUZ está pronto. Crie sua senha com o e-mail ${email} neste link: ${linkDeAcesso(email)}`;
}

function SeletorPapel({ valor, onChange, disabled }: { valor: Papel | null; onChange: (p: Papel) => void; disabled?: boolean }) {
  return (
    <div className="inline-flex border border-border" role="radiogroup" aria-label="Tipo de acesso">
      {PAPEIS.map(({ k, label }) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={valor === k}
          disabled={disabled}
          onClick={() => valor !== k && onChange(k)}
          className={`h-8 px-3 text-[11px] transition-colors disabled:opacity-50 ${
            valor === k ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function FormConvite({ onPronto }: { onPronto: (p: { nome: string; email: string; aplicado: boolean }) => void }) {
  const { toast } = useToast();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [creci, setCreci] = useState("");
  const [papel, setPapel] = useState<Papel>("corretor");
  const [enviando, setEnviando] = useState(false);
  const campo = "h-11 w-full border border-border bg-transparent px-3 text-sm focus:border-foreground focus:outline-none";

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nome.trim().length < 2) return toast({ title: "Informe o nome", variant: "destructive" });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return toast({ title: "E-mail inválido", variant: "destructive" });
    setEnviando(true);
    const { data, error } = await db.rpc("mafuz_convidar_pessoa", {
      _email: email.trim().toLowerCase(), _nome: nome.trim(), _telefone: dig(telefone), _papel: papel, _creci: creci.trim() || null,
    });
    setEnviando(false);
    if (error) return toast({ title: "Convite não salvo", description: traduzir(error), variant: "destructive" });
    onPronto({ nome: nome.trim(), email: email.trim().toLowerCase(), aplicado: data === "aplicado" });
    setNome(""); setEmail(""); setTelefone(""); setCreci(""); setPapel("corretor");
  };

  return (
    <form onSubmit={enviar} className="grid gap-3 border border-border p-5 sm:grid-cols-2" noValidate>
      <label className="block text-xs text-muted-foreground">Nome
        <input value={nome} onChange={(e) => setNome(e.target.value)} className={`${campo} mt-1 text-foreground`} autoComplete="off" />
      </label>
      <label className="block text-xs text-muted-foreground">E-mail
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${campo} mt-1 text-foreground`} autoComplete="off" />
      </label>
      <label className="block text-xs text-muted-foreground">WhatsApp
        <input type="tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} className={`${campo} mt-1 text-foreground`} placeholder="(31) 9 0000-0000" />
      </label>
      <label className="block text-xs text-muted-foreground">CRECI (opcional)
        <input value={creci} onChange={(e) => setCreci(e.target.value)} className={`${campo} mt-1 text-foreground`} autoComplete="off" />
      </label>
      <div className="sm:col-span-2">
        <p className="mb-1.5 text-xs text-muted-foreground">Tipo de acesso</p>
        <SeletorPapel valor={papel} onChange={setPapel} />
      </div>
      <div className="sm:col-span-2">
        <button type="submit" disabled={enviando} className="h-11 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.24em] text-background disabled:opacity-50">
          {enviando ? "Salvando" : "Convidar"}
        </button>
      </div>
    </form>
  );
}

function CartaoConvite({ nome, email, aplicado, onFechar }: { nome: string; email: string; aplicado: boolean; onFechar: () => void }) {
  const { toast } = useToast();
  const texto = mensagemConvite(nome, email);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      toast({ title: "Mensagem copiada" });
    } catch {
      toast({ title: "Não foi possível copiar", description: "Selecione o texto e copie manualmente." });
    }
  };
  return (
    <div className="relative border border-ok/40 bg-ok/5 p-5">
      <button onClick={onFechar} aria-label="Fechar" className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"><IconeFechar size={16} /></button>
      <p className="font-display text-[11px] uppercase tracking-[0.24em]">{aplicado ? "Acesso atualizado" : "Convite pronto"}</p>
      <p className="mt-2 text-sm text-muted-foreground">
        {aplicado
          ? `${nome} já tinha conta. O novo tipo de acesso vale no próximo login.`
          : `Quando ${nome.split(" ")[0]} criar a senha com ${email}, o acesso entra sozinho. Envie a mensagem abaixo.`}
      </p>
      {!aplicado && (
        <>
          <p className="mt-3 select-all break-words border border-border bg-background p-3 text-sm">{texto}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={copiar} className="h-9 border border-border px-4 text-xs hover:border-foreground">Copiar mensagem</button>
          </div>
        </>
      )}
    </div>
  );
}

function ListaPessoas() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<"todos" | Pessoa["situacao"]>("todos");
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [confirmarRemover, setConfirmarRemover] = useState<string | null>(null);

  const { data = [], isLoading, error } = useQuery({
    queryKey: ["mafuz-pessoas"],
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await db.rpc("mafuz_listar_pessoas");
      if (error) throw error;
      return (data || []) as Pessoa[];
    },
  });

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const ordem = { aguardando: 0, ativo: 1, convidado: 2 } as const;
    return data
      .filter((p) => filtro === "todos" || p.situacao === filtro)
      .filter((p) => !q || p.nome.toLowerCase().includes(q) || p.email.includes(q))
      .sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [data, filtro, busca]);

  // Quem ainda entra com a senha padrão da equipe (selo e botão "voltar para a senha padrão").
  const { data: comSenhaPadrao = [] } = useQuery({
    queryKey: ["mafuz-pessoas-senha-padrao"],
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await db.rpc("mafuz_pessoas_senha_padrao");
      if (error) return [] as string[];
      return ((data || []) as Array<string | { mafuz_pessoas_senha_padrao: string }>).map((x) => (typeof x === "string" ? x : x.mafuz_pessoas_senha_padrao));
    },
  });
  const [confirmarSenha, setConfirmarSenha] = useState<string | null>(null);

  const contagem = (s: Pessoa["situacao"]) => data.filter((p) => p.situacao === s).length;
  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ["mafuz-pessoas"] });
    qc.invalidateQueries({ queryKey: ["mafuz-pessoas-senha-padrao"] });
  };

  /** Conta existente: volta para a senha padrão. Convidado sem conta: cria o acesso já com ela. */
  const acessoSenhaPadrao = async (p: Pessoa) => {
    const id = p.user_id || p.email;
    setOcupado(id);
    const { error } = await db.rpc("mafuz_acesso_senha_padrao", p.user_id ? { _user: p.user_id } : { _email: p.email });
    setOcupado(null);
    setConfirmarSenha(null);
    if (error) return toast({ title: "Não foi possível", description: traduzir(error), variant: "destructive" });
    toast({
      title: p.user_id ? "Senha padrão restaurada" : "Acesso criado",
      description: `${p.nome} entra com o e-mail ${p.email} e a senha padrão da equipe, e cria a própria senha no primeiro acesso.`,
    });
    recarregar();
  };

  const mudarPapel = async (p: Pessoa, papel: Papel) => {
    const id = p.user_id || p.email;
    setOcupado(id);
    const { error } = p.user_id
      ? await db.rpc("mafuz_definir_papel", { _user: p.user_id, _papel: papel })
      : await db.rpc("mafuz_convidar_pessoa", { _email: p.email, _nome: p.nome, _telefone: p.telefone, _papel: papel, _creci: p.creci });
    setOcupado(null);
    if (error) return toast({ title: "Acesso não alterado", description: traduzir(error), variant: "destructive" });
    toast({ title: "Acesso atualizado", description: `${p.nome} agora é ${PAPEIS.find((x) => x.k === papel)?.label.toLowerCase()}.` });
    recarregar();
  };

  const remover = async (p: Pessoa) => {
    setOcupado(p.user_id || p.email);
    const { error } = await db.rpc("mafuz_remover_acesso", { _user: p.user_id, _email: p.user_id ? null : p.email });
    setOcupado(null);
    setConfirmarRemover(null);
    if (error) return toast({ title: "Acesso não removido", description: traduzir(error), variant: "destructive" });
    toast({ title: "Acesso removido", description: p.nome });
    recarregar();
  };

  if (error) return <p className="border border-border p-5 text-sm text-muted-foreground">{traduzir(error)}</p>;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {([["todos", "Todos", data.length], ["aguardando", "Pediram acesso", contagem("aguardando")], ["ativo", "Ativos", contagem("ativo")], ["convidado", "Convidados", contagem("convidado")]] as const).map(([k, rotulo, n]) => (
          <button
            key={k}
            onClick={() => setFiltro(k)}
            className={`h-9 border px-3 text-xs transition-colors ${filtro === k ? "border-foreground text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}
          >
            {rotulo} <span className="ml-1 tabular-nums opacity-70">{n}</span>
          </button>
        ))}
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou e-mail" className="ml-auto h-9 w-full border border-border bg-transparent px-3 text-sm focus:border-foreground focus:outline-none sm:w-64" />
      </div>

      {isLoading ? (
        <p className="mt-6 text-sm text-muted-foreground">Carregando a equipe…</p>
      ) : !lista.length ? (
        <p className="mt-6 border border-border p-5 text-sm text-muted-foreground">Ninguém aqui ainda.</p>
      ) : (
        <ul className="mt-5 divide-y divide-border border-y border-border">
          {lista.map((p) => {
            const id = p.user_id || p.email;
            const souEu = p.user_id && p.user_id === user?.id;
            const s = SITUACAO[p.situacao];
            return (
              <li key={id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted font-display text-xs">{iniciais(p.nome)}</span>
                  <div className="min-w-0">
                    <p className="truncate text-sm">
                      {p.nome}
                      {souEu && <span className="ml-2 text-xs text-muted-foreground">(você)</span>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {p.email}
                      {p.telefone ? ` · ${p.telefone}` : ""}
                      {p.creci ? ` · CRECI ${p.creci}` : ""}
                      {p.situacao === "ativo" ? ` · último acesso ${quando(p.ultimo_acesso)}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`border px-2 py-1 text-[10px] uppercase tracking-[0.16em] ${s.cls}`}>{s.label}</span>
                  {p.user_id && comSenhaPadrao.includes(p.user_id) && (
                    <span title="Ainda entra com a senha padrão da equipe" className="border border-border px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      Senha padrão
                    </span>
                  )}
                  <SeletorPapel valor={p.situacao === "aguardando" ? null : p.papel} disabled={ocupado === id} onChange={(papel) => mudarPapel(p, papel)} />
                  {p.telefone && p.situacao === "convidado" && (
                    <a
                      href={`https://wa.me/${dig(p.telefone).replace(/^(?!55)/, "55")}?text=${encodeURIComponent(mensagemConvite(p.nome, p.email))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1.5 border border-border px-3 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      <IconeWhatsApp size={14} /> Enviar convite
                    </a>
                  )}
                  {!souEu && p.situacao !== "aguardando" && !(p.user_id && comSenhaPadrao.includes(p.user_id)) &&
                    (confirmarSenha === id ? (
                      <span className="inline-flex items-center gap-1">
                        <button onClick={() => acessoSenhaPadrao(p)} disabled={ocupado === id} className="h-8 border border-foreground px-3 text-[11px]">
                          Confirmar
                        </button>
                        <button onClick={() => setConfirmarSenha(null)} className="h-8 px-2 text-[11px] text-muted-foreground">Cancelar</button>
                      </span>
                    ) : (
                      <button
                        onClick={() => setConfirmarSenha(id)}
                        title={p.user_id ? "Para quem esqueceu a senha: a conta volta a abrir com a senha padrão da equipe" : "Cria o login agora, com a senha padrão da equipe"}
                        className="h-8 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        {p.user_id ? "Voltar à senha padrão" : "Criar acesso"}
                      </button>
                    ))}
                  {!souEu &&
                    (confirmarRemover === id ? (
                      <span className="inline-flex items-center gap-1">
                        <button onClick={() => remover(p)} className="h-8 border border-red-500/50 px-3 text-[11px] text-red-600">Confirmar</button>
                        <button onClick={() => setConfirmarRemover(null)} className="h-8 px-2 text-[11px] text-muted-foreground">Cancelar</button>
                      </span>
                    ) : (
                      <button onClick={() => setConfirmarRemover(id)} className="h-8 px-2 text-[11px] text-muted-foreground hover:text-red-600">Remover</button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Quem pediu acesso entra liberado assim que você escolher o tipo de acesso. Administrador vê toda a operação; corretor vê a própria carteira.
      </p>
    </div>
  );
}

export default function GestaoPessoas() {
  const [aba, setAba] = useState<"equipe" | "desempenho">("equipe");
  const [convidando, setConvidando] = useState(false);
  const [ultimo, setUltimo] = useState<{ nome: string; email: string; aplicado: boolean } | null>(null);
  const qc = useQueryClient();

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-xl text-sm text-muted-foreground">
          Convide pelo e-mail e escolha o tipo de acesso. Em "Criar acesso", a pessoa já entra com o e-mail e a senha padrão da equipe e cria a própria senha no primeiro acesso. Esqueceu a senha? "Voltar à senha padrão".
        </p>
        <button
          onClick={() => setConvidando((v) => !v)}
          className="inline-flex h-11 items-center gap-2 bg-foreground px-5 font-display text-[11px] uppercase tracking-[0.24em] text-background"
        >
          <IconeConvite size={16} /> {convidando ? "Fechar" : "Convidar pessoa"}
        </button>
      </header>

      {ultimo && <CartaoConvite {...ultimo} onFechar={() => setUltimo(null)} />}
      {convidando && (
        <FormConvite
          onPronto={(p) => {
            setUltimo(p);
            setConvidando(false);
            qc.invalidateQueries({ queryKey: ["mafuz-pessoas"] });
          }}
        />
      )}

      <div className="flex gap-6 border-b border-border" role="tablist">
        {([["equipe", "Equipe e acessos"], ["desempenho", "Desempenho dos corretores"]] as const).map(([k, r]) => (
          <button key={k} role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
            className={`-mb-px h-10 border-b px-1 text-xs uppercase tracking-[0.18em] ${aba === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {r}
          </button>
        ))}
      </div>

      {aba === "equipe" ? <ListaPessoas /> : <GestaoCorretores />}
    </section>
  );
}
