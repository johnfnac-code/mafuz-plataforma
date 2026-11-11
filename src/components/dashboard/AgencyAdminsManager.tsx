import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { UserPlus, Mail, Trash2, X, ShieldCheck, Loader2, Send, Crown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

const db = supabase as any; // RPCs/tabela ainda não estão no types.ts gerado

interface AdminMember {
  id: string;
  member_user_id: string | null;
  invited_email: string;
  status: string; // 'invited' | 'active' | 'removed'
  invited_at: string;
  joined_at: string | null;
}

// Administradores da agência (co-donos). Diferente de "Acessos & Equipe"
// (TeamAccessManager → agency_brokers), que é a equipe operacional. Aqui são os
// usuários que administram o tenant com poderes plenos (modelo flat).
const AgencyAdminsManager = () => {
  const { user } = useAuth();
  const { agencyId } = useAgencyId();
  const { toast } = useToast();
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState("");

  const fetchMembers = useCallback(async () => {
    if (!agencyId) return;
    setLoading(true);
    const { data } = await db
      .from("agency_members")
      .select("id, member_user_id, invited_email, status, invited_at, joined_at")
      .eq("agency_user_id", agencyId)
      .neq("status", "removed")
      .order("invited_at", { ascending: true });
    setMembers((data as AdminMember[]) || []);
    setLoading(false);
  }, [agencyId]);

  useEffect(() => { fetchMembers(); }, [fetchMembers]);

  const inviteAdmin = async () => {
    if (!agencyId || !email.trim()) return;
    setSubmitting(true);
    try {
      const { error } = await db.rpc("invite_agency_admin", {
        p_agency_user_id: agencyId,
        p_email: email.trim().toLowerCase(),
      });
      if (error) throw error;
      toast({
        title: "Convite enviado",
        description: `${email.trim()} foi convidado como administrador. O acesso é liberado quando a pessoa entrar com esse e-mail.`,
      });
      setEmail("");
      setShowInvite(false);
      fetchMembers();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const removeAdmin = async (id: string, label: string) => {
    if (!confirm(`Remover o acesso de administrador de ${label}?`)) return;
    const { error } = await db.rpc("remove_agency_admin", { p_member_id: id });
    if (error) {
      // Inclui a guarda anti-órfão ("cannot remove the last active admin").
      toast({ title: "Não foi possível remover", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Administrador removido" });
    fetchMembers();
  };

  const activeCount = members.filter(m => m.status === "active").length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.06 }}
      className="p-6 rounded-2xl border border-border/50 bg-card"
    >
      <div className="flex items-start justify-between mb-2">
        <div>
          <h3 className="font-display text-base font-semibold text-foreground flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" /> Administradores da agência
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Co-administradores têm os mesmos poderes: imóveis, leads, corretores e configurações da agência.
          </p>
        </div>
        <Badge variant="secondary" className="text-[10px] gap-1 shrink-0">
          {activeCount} {activeCount === 1 ? "admin" : "admins"}
        </Badge>
      </div>

      <Button
        onClick={() => setShowInvite(!showInvite)}
        variant="outline"
        size="sm"
        className="rounded-xl gap-2 mt-4"
      >
        <UserPlus className="w-3.5 h-3.5" /> Convidar administrador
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
                <h4 className="text-sm font-medium text-foreground">Novo administrador</h4>
                <button onClick={() => setShowInvite(false)} className="p-1 rounded-md hover:bg-secondary/50">
                  <X className="w-3.5 h-3.5 text-muted-foreground" />
                </button>
              </div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">E-mail *</Label>
              <Input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="email@dominio.com"
                className="mt-1 h-10 rounded-xl"
                onKeyDown={e => { if (e.key === "Enter") inviteAdmin(); }}
              />
              <p className="text-[10px] text-muted-foreground mt-2">
                A pessoa precisa entrar (ou criar conta) com esse e-mail para o acesso ser ativado.
              </p>
              <Button
                onClick={inviteAdmin}
                disabled={!email.trim() || submitting}
                className="mt-4 btn-premium rounded-xl gap-2"
                size="sm"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Enviar convite
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-5 space-y-2">
        {loading ? (
          <div className="py-6 flex justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
          </div>
        ) : members.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-border/40 rounded-xl">
            <p className="text-xs text-muted-foreground">Nenhum administrador cadastrado.</p>
          </div>
        ) : (
          members.map(m => {
            const isMe = m.member_user_id && m.member_user_id === user?.id;
            return (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center gap-3 p-3 rounded-xl border border-border/40 bg-background/50 hover:border-primary/20 transition-colors"
              >
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center shrink-0">
                  {m.member_user_id === agencyId
                    ? <Crown className="w-4 h-4 text-primary" />
                    : <ShieldCheck className="w-4 h-4 text-foreground/70" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate flex items-center gap-1">
                    {m.invited_email}
                    {isMe && <span className="text-[10px] text-muted-foreground">(você)</span>}
                  </p>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                    <Mail className="w-2.5 h-2.5 shrink-0" />
                    {m.member_user_id === agencyId ? "Fundador" : "Administrador"}
                  </p>
                </div>
                <Badge variant={m.status === "active" ? "default" : "secondary"} className="text-[9px] shrink-0">
                  {m.status === "active" ? "Ativo" : "Convite pendente"}
                </Badge>
                <button
                  onClick={() => removeAdmin(m.id, m.invited_email)}
                  className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
                  title="Remover administrador"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            );
          })
        )}
      </div>

      <p className="text-[10px] text-muted-foreground/60 mt-4 leading-relaxed">
        Todos os administradores compartilham os mesmos dados e privilégios da agência. O último administrador ativo não pode ser removido.
      </p>
    </motion.div>
  );
};

export default AgencyAdminsManager;
