import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { UserPlus, Mail, Trash2, X, Shield, Loader2, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { BRAND_NAME } from "@/lib/brand";
import {
  formatCreci,
  isValidCreci,
  CRECI_ERROR_MESSAGE,
  CRECI_MAX_DIGITS,
  CRECI_PLACEHOLDER,
} from "@/lib/creci";
import { dbErrorMessage, isUndefinedColumn } from "@/lib/dbError";

// `role` é coluna nova em agency_brokers e o types.ts gerado (UTF-16, não se
// edita à mão) ainda não a conhece — leitura e escrita passam pelo destipado.
const db = supabase as unknown as SupabaseClient;

interface Member {
  id: string;
  broker_name: string;
  broker_email: string;
  creci: string | null;
  role: string | null;
  status: string;
  invited_at: string;
  joined_at: string | null;
}

/**
 * Sugestões de função — não são mais as únicas opções.
 *
 * Era um `<select>` fechado em Corretor/Assistente/Financeiro/Marketing, e
 * quem nomeia cargo é a imobiliária: "captador", "gerente de locação",
 * "estagiário de marketing" não cabiam em nenhuma das quatro. Pior: o valor
 * escolhido nem era gravado — não havia coluna que o recebesse, e o INSERT
 * simplesmente não o mandava.
 *
 * Agora o campo é texto livre com estas opções como atalho, e o valor vai para
 * `agency_brokers.team_role` (migration 20260908120000).
 */
const ROLE_SUGGESTIONS = ["Corretor", "Assistente", "Financeiro", "Marketing", "Captador", "Gerente"];

/** Mesmos limites da CHECK constraint da coluna. */
const ROLE_MIN_LENGTH = 2;
const ROLE_MAX_LENGTH = 40;

const normalizeRole = (value: string): string | null => {
  const limpo = (value || "").trim().replace(/\s+/g, " ").slice(0, ROLE_MAX_LENGTH);
  return limpo.length >= ROLE_MIN_LENGTH ? limpo : null;
};

/** Exibição da função. Os valores antigos vêm em caixa baixa do select fechado. */
const roleLabel = (value: string | null): string => {
  const limpo = (value || "").trim();
  if (!limpo) return "Sem função definida";
  return limpo.charAt(0).toLocaleUpperCase("pt-BR") + limpo.slice(1);
};

const TeamAccessManager = () => {
  const { user } = useAuth();
  const { agencyId, loading: agencyLoading } = useAgencyId();
  const { toast } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", role: "Corretor", creci: "" });
  // Verdadeiro quando o banco ainda não tem `agency_brokers.role`. Só serve
  // para avisar quem usa o painel — a inclusão de membro continua funcionando.
  const [roleColumnMissing, setRoleColumnMissing] = useState(false);

  /**
   * `role` é coluna nova. Enquanto a migration não roda em produção, pedi-la
   * derruba o SELECT inteiro (42703) e a lista aparece vazia — como se a
   * equipe não existisse. Cai para a consulta sem ela; os membros aparecem,
   * só sem a função.
   */
  const fetchMembers = useCallback(async () => {
    if (!agencyId) return;
    setLoading(true);
    const COLUNAS_BASE = "id, broker_name, broker_email, creci, status, invited_at, joined_at";
    const { data, error } = await db
      .from("agency_brokers")
      .select(`${COLUNAS_BASE}, role`)
      .eq("agency_user_id", agencyId)
      .order("invited_at", { ascending: false });

    if (error && isUndefinedColumn(error)) {
      setRoleColumnMissing(true);
      const { data: semRole } = await db
        .from("agency_brokers")
        .select(COLUNAS_BASE)
        .eq("agency_user_id", agencyId)
        .order("invited_at", { ascending: false });
      setMembers((semRole as Member[]) || []);
    } else {
      setRoleColumnMissing(false);
      setMembers((data as Member[]) || []);
    }
    setLoading(false);
  }, [agencyId]);

  useEffect(() => { fetchMembers(); }, [fetchMembers]);

  /**
   * Traduz o erro do banco.
   *
   * O erro do supabase-js é um objeto simples, não um `Error` — a versão
   * anterior fazia `String(err)` e o toast exibia "[object Object]", que foi o
   * que o teste de mesa viu. `dbErrorMessage` lê message/details/hint.
   *
   * A RLS de agency_brokers exige que quem insere seja membro ativo da agência
   * (is_agency_member); quando não é, o Postgres devolve "new row violates
   * row-level security policy", que não diz nada a quem está usando o painel.
   */
  const inviteError = (err: unknown): string => {
    const msg = dbErrorMessage(err, "Não foi possível criar o acesso.");
    if (/row-level security|violates row-level/i.test(msg)) {
      return "Sua conta não administra uma imobiliária, então não pode incluir membros. Se você é administrador, peça a quem criou a imobiliária para te vincular como administrador.";
    }
    if (/duplicate key|already exists/i.test(msg)) {
      return "Já existe um acesso com esse e-mail nesta equipe.";
    }
    // CHECK antigo: role restrita a corretor/assistente/financeiro/marketing.
    // Só aparece se a migration que abre o campo ainda não rodou.
    if (/agency_brokers_role_check|violates check constraint/i.test(msg)) {
      return "O banco ainda restringe a função a Corretor, Assistente, Financeiro ou Marketing. Use uma dessas por enquanto — a migration que libera o texto livre está pendente.";
    }
    return msg;
  };

  const inviteMember = async () => {
    if (!agencyId || !form.name.trim() || !form.email.trim()) return;
    const funcao = normalizeRole(form.role);
    if (!funcao) {
      toast({
        title: "Informe a função",
        description: `Escreva como essa pessoa é chamada na sua equipe (mínimo ${ROLE_MIN_LENGTH} caracteres).`,
        variant: "destructive",
      });
      return;
    }
    setSubmitting(true);
    try {
      const email = form.email.trim().toLowerCase();
      const base = {
        agency_user_id: agencyId,
        broker_name: form.name.trim(),
        broker_email: email,
        creci: formatCreci(form.creci) || null,
        status: "active",
      };

      // A função escolhida no formulário era descartada no insert: o toast
      // anunciava "adicionado como Financeiro" e o banco não guardava nada.
      let { error } = await db.from("agency_brokers").insert({ ...base, role: funcao });

      // Coluna `role` ainda não existe (migration pendente): grava o acesso sem
      // ela em vez de barrar a inclusão do membro por um campo acessório.
      let funcaoGravada = true;
      if (error && isUndefinedColumn(error)) {
        funcaoGravada = false;
        setRoleColumnMissing(true);
        ({ error } = await db.from("agency_brokers").insert(base));
      }
      if (error) throw error;

      toast({
        title: "Acesso criado",
        description: funcaoGravada
          ? `${form.name} foi adicionado como ${roleLabel(funcao)}. O vínculo é ativado quando essa pessoa entrar com o e-mail ${email}.`
          : `${form.name} foi adicionado. A função ainda não é gravada (migration pendente) — o vínculo é ativado quando essa pessoa entrar com o e-mail ${email}.`,
      });
      setForm({ name: "", email: "", role: "Corretor", creci: "" });
      setShowInvite(false);
      fetchMembers();
    } catch (err: unknown) {
      toast({ title: "Erro", description: inviteError(err), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const removeMember = async (id: string, name: string) => {
    if (!confirm(`Remover acesso de ${name}?`)) return;
    const { error } = await supabase.from("agency_brokers").delete().eq("id", id);
    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Acesso removido" });
    fetchMembers();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.08 }}
      className="p-6 rounded-2xl border border-border/50 bg-card"
    >
      <div className="flex items-start justify-between mb-2">
        <div>
          <h3 className="font-display text-base font-semibold text-foreground flex items-center gap-2">
            <Shield className="w-4 h-4" /> Acessos & Equipe
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Convide membros e gerencie permissões. Toda movimentação fica integrada à conta do administrador.
          </p>
        </div>
        <Badge variant="secondary" className="text-[10px] gap-1 shrink-0">
          {members.length} {members.length === 1 ? "membro" : "membros"}
        </Badge>
      </div>

      <Button
        onClick={() => setShowInvite(!showInvite)}
        variant="outline"
        size="sm"
        className="rounded-xl gap-2 mt-4"
      >
        <UserPlus className="w-3.5 h-3.5" /> Convidar membro
      </Button>

      <AnimatePresence>
        {showInvite && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-4 p-4 rounded-xl border border-border/40 bg-muted/20">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-medium text-foreground">Novo acesso</h4>
                <button onClick={() => setShowInvite(false)} className="p-1 rounded-md hover:bg-secondary/50">
                  <X className="w-3.5 h-3.5 text-muted-foreground" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Nome *</Label>
                  <Input
                    value={form.name}
                    onChange={e => setForm({ ...form, name: e.target.value })}
                    placeholder="Nome completo"
                    className="mt-1 h-10 rounded-xl"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">E-mail *</Label>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })}
                    placeholder="email@dominio.com"
                    className="mt-1 h-10 rounded-xl"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Função *</Label>
                  {/* `list` dá as sugestões sem fechar o campo: quem tem um
                      cargo fora da lista escreve o dele. */}
                  <Input
                    value={form.role}
                    onChange={e => setForm({ ...form, role: e.target.value.slice(0, ROLE_MAX_LENGTH) })}
                    list="team-role-suggestions"
                    maxLength={ROLE_MAX_LENGTH}
                    placeholder="Ex: Corretor, Captador, Gerente de locação…"
                    className="mt-1 h-10 rounded-xl"
                  />
                  <datalist id="team-role-suggestions">
                    {ROLE_SUGGESTIONS.map(r => <option key={r} value={r} />)}
                  </datalist>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    O nome da função é seu — ela organiza a equipe e não define permissões.
                  </p>
                  {roleColumnMissing && (
                    <p className="text-[10px] text-amber-700 mt-1 italic">
                      A função ainda não é gravada neste ambiente: a migration que cria o campo
                      está pendente. O acesso é criado normalmente.
                    </p>
                  )}
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">CRECI (opcional)</Label>
                  <Input
                    value={form.creci}
                    onChange={e => setForm({ ...form, creci: formatCreci(e.target.value) })}
                    inputMode="numeric"
                    maxLength={CRECI_MAX_DIGITS}
                    placeholder={CRECI_PLACEHOLDER}
                    className="mt-1 h-10 rounded-xl"
                  />
                  {form.creci && !isValidCreci(form.creci) && (
                    <p className="text-[10px] text-amber-700 mt-1 italic">{CRECI_ERROR_MESSAGE}</p>
                  )}
                </div>
              </div>
              {/* O texto diz o que o sistema realmente faz. O botão antes
                  prometia "Um convite será enviado por e-mail" e nada era
                  enviado: o vínculo é casado quando a pessoa entra com aquele
                  e-mail. Prometer o e-mail fazia o administrador esperar por
                  uma mensagem que nunca chegava e concluir que falhou. */}
              <p className="text-[10px] text-muted-foreground/70 mt-3 leading-relaxed">
                O acesso é criado na hora. O vínculo é ativado assim que essa
                pessoa entrar na plataforma com esse mesmo e-mail — nenhum
                e-mail é disparado por aqui, avise você mesmo.
              </p>
              <Button
                onClick={inviteMember}
                disabled={!form.name || !form.email || submitting || !agencyId || agencyLoading}
                className="mt-3 btn-premium rounded-xl gap-2"
                size="sm"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Criar acesso
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Members list */}
      <div className="mt-5 space-y-2">
        {loading ? (
          <div className="py-6 flex justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
          </div>
        ) : members.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-border/40 rounded-xl">
            <p className="text-xs text-muted-foreground">Nenhum membro além do administrador.</p>
          </div>
        ) : (
          members.map(m => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center gap-3 p-3 rounded-xl border border-border/40 bg-background/50 hover:border-primary/20 transition-colors"
            >
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center text-xs font-semibold text-foreground shrink-0">
                {m.broker_name.split(" ").map(n => n[0]).slice(0, 2).join("").toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{m.broker_name}</p>
                <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                  <Mail className="w-2.5 h-2.5 shrink-0" />{m.broker_email}
                </p>
                <p className="text-[10px] text-muted-foreground/70 mt-0.5">
                  {/* Texto livre: exibe o que a imobiliária escreveu, com a
                      inicial em maiúscula para os valores antigos, que eram
                      salvos em caixa baixa pelo select fechado. */}
                  {roleLabel(m.role)}
                  {m.creci ? ` · CRECI ${m.creci}` : ""}
                </p>
              </div>
              <Badge variant={m.status === "active" ? "default" : "secondary"} className="text-[9px] shrink-0">
                {m.status === "active" ? "Ativo" : "Pendente"}
              </Badge>
              <button
                onClick={() => removeMember(m.id, m.broker_name)}
                className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                title="Remover acesso"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))
        )}
      </div>

      <p className="text-[10px] text-muted-foreground/60 mt-4 leading-relaxed">
        Como administrador da {BRAND_NAME}, você visualiza e centraliza todos os leads, visitas, propostas e métricas movimentadas pela sua equipe.
      </p>
    </motion.div>
  );
};

export default TeamAccessManager;
