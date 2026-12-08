import { useState } from "react";
import { motion } from "framer-motion";
import { X, Phone, Mail, MessageSquare, Calendar, FileText, Clock, MapPin, DollarSign, User, ChevronRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { BRAND_LEGAL_NAME } from "@/lib/brand";
import Cliente360 from "./Cliente360";
import AtendimentoImoview from "./AtendimentoImoview";

interface Lead {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  source: string;
  property_interest: string | null;
  budget_range: string | null;
  stage: string;
  priority: string;
  notes: string | null;
  assigned_broker_id: string | null;
  last_contact_at: string | null;
  next_follow_up_at: string | null;
  lost_reason: string | null;
  created_at: string;
  updated_at: string;
  agency_user_id?: string;
}

interface Broker {
  id: string;
  broker_name: string;
}

interface Props {
  lead: Lead;
  brokers: Broker[];
  stages: { key: string; label: string }[];
  onClose: () => void;
  onUpdate: () => void;
}

const PRIORITIES = [
  { key: "high", label: "Alta", dot: "bg-red-500" },
  { key: "medium", label: "Média", dot: "bg-amber-500" },
  { key: "low", label: "Baixa", dot: "bg-green-500" },
];

const LeadDetailPanel = ({ lead, brokers, stages, onClose, onUpdate }: Props) => {
  const { toast } = useToast();
  // O campo notes é um texto único; "adicionar nota" anexa um bloco datado.
  const [history, setHistory] = useState(lead.notes || "");
  const [newNote, setNewNote] = useState("");
  const [editingAll, setEditingAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lostReason, setLostReason] = useState(lead.lost_reason || "");

  const timeSinceCreation = formatDistanceToNow(new Date(lead.created_at), { locale: ptBR, addSuffix: true });
  const timeSinceContact = lead.last_contact_at
    ? formatDistanceToNow(new Date(lead.last_contact_at), { locale: ptBR, addSuffix: true })
    : null;
  const broker = brokers.find(b => b.id === lead.assigned_broker_id);
  const priority = PRIORITIES.find(p => p.key === lead.priority);
  const currentStageIdx = stages.findIndex(s => s.key === lead.stage);

  // Toda alteração de etapa, corretor, prioridade ou motivo de perda fica no histórico do lead.
  const ACOES: Record<string, string> = { stage: "stage_changed", assigned_broker_id: "broker_assigned", priority: "priority_changed", lost_reason: "lost_reason" };
  const legivel = (field: string, v: unknown) => {
    if (field === "assigned_broker_id") return brokers.find((b) => b.id === v)?.broker_name || (v ? String(v) : "sem corretor");
    if (field === "priority") return PRIORITIES.find((p) => p.key === v)?.label || String(v ?? "");
    return v === null || v === undefined ? "" : String(v);
  };
  const updateField = async (field: string, value: any) => {
    setSaving(true);
    const anterior = (lead as unknown as Record<string, unknown>)[field];
    await supabase.from("agency_leads").update({ [field]: value, last_contact_at: new Date().toISOString() }).eq("id", lead.id);
    if (ACOES[field] && lead.agency_user_id && anterior !== value) {
      const { data } = await supabase.auth.getUser();
      await supabase.from("lead_audit_trail").insert({
        agency_user_id: lead.agency_user_id,
        lead_id: lead.id,
        action: ACOES[field],
        old_value: field === "stage" ? String(anterior ?? "") : legivel(field, anterior),
        new_value: field === "stage" ? String(value ?? "") : legivel(field, value),
        performed_by: data.user?.id ?? null,
      });
    }
    setSaving(false);
    onUpdate();
  };

  // Anexa uma nota datada ao histórico, sem fechar o painel (permite adicionar
  // várias notas em sequência). Não chama onUpdate (que fecharia o painel).
  const addNote = async () => {
    const text = newNote.trim();
    if (!text) return;
    setSaving(true);
    const stamp = new Date().toLocaleString("pt-BR", {
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
    const entry = `• [${stamp}] ${text}`;
    const updated = history ? `${history}\n${entry}` : entry;
    const { error } = await supabase.from("agency_leads").update({ notes: updated }).eq("id", lead.id);
    setSaving(false);
    if (error) { toast({ title: "Erro ao adicionar nota", description: error.message, variant: "destructive" }); return; }
    setHistory(updated);
    setNewNote("");
    toast({ title: "Nota adicionada" });
  };

  // Salva uma edição manual do histórico completo (modo "Editar").
  const saveHistory = async () => {
    setSaving(true);
    const { error } = await supabase.from("agency_leads").update({ notes: history }).eq("id", lead.id);
    setSaving(false);
    if (error) { toast({ title: "Erro ao salvar", description: error.message, variant: "destructive" }); return; }
    setEditingAll(false);
    toast({ title: "Notas salvas" });
  };

  const whatsappUrl = `https://wa.me/55${lead.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Olá ${lead.name}, aqui é da ${BRAND_LEGAL_NAME}. Gostaria de conversar sobre seu interesse imobiliário.`)}`;

  // Next best action suggestion
  const getNextAction = () => {
    const hoursSinceContact = lead.last_contact_at
      ? (Date.now() - new Date(lead.last_contact_at).getTime()) / (1000 * 60 * 60)
      : (Date.now() - new Date(lead.created_at).getTime()) / (1000 * 60 * 60);

    if (lead.stage === "new") return { text: "Fazer primeiro contato", action: "contact", urgent: hoursSinceContact > 2 };
    if (lead.stage === "contacted" && hoursSinceContact > 24) return { text: "Follow-up pendente", action: "followup", urgent: true };
    if (lead.stage === "contacted") return { text: "Propor horários de visita", action: "schedule", urgent: false };
    if (lead.stage === "visit_scheduled") return { text: "Confirmar visita com o cliente", action: "confirm", urgent: hoursSinceContact > 12 };
    if (lead.stage === "visit_done") return { text: "Registrar feedback da visita", action: "feedback", urgent: true };
    if (lead.stage === "documentation") return { text: "Verificar documentação pendente", action: "docs", urgent: false };
    if (lead.stage === "negotiation") return { text: "Acompanhar negociação", action: "negotiate", urgent: hoursSinceContact > 48 };
    return null;
  };

  const nextAction = getNextAction();

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", damping: 25, stiffness: 200 }}
      className="fixed inset-y-0 right-0 w-full max-w-md bg-background border-l border-border shadow-2xl z-50 overflow-y-auto"
    >
      {/* Header */}
      <div className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border p-4 z-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-semibold text-foreground">
              {lead.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-foreground">{lead.name}</h3>
              <p className="text-xs text-muted-foreground">Criado {timeSinceCreation}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-secondary/50 transition-colors">
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-5">
        {/* Next Best Action */}
        {nextAction && (
          <div className={`p-3 rounded-xl border ${nextAction.urgent ? "border-red-500/30 bg-red-500/5" : "border-primary/20 bg-primary/5"}`}>
            <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mb-1">Próxima ação</p>
            <p className={`text-sm font-medium ${nextAction.urgent ? "text-red-500" : "text-foreground"}`}>
              {nextAction.urgent && "⚡ "}{nextAction.text}
            </p>
          </div>
        )}

        {/* Quick Actions */}
        <div className="flex gap-2">
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer"
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-green-500/10 text-green-600 text-xs font-medium hover:bg-green-500/20 transition-colors">
            <MessageSquare className="w-3.5 h-3.5" /> WhatsApp
          </a>
          <a href={`tel:${lead.phone}`}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-blue-500/10 text-blue-600 text-xs font-medium hover:bg-blue-500/20 transition-colors">
            <Phone className="w-3.5 h-3.5" /> Ligar
          </a>
          {lead.email && (
            <a href={`mailto:${lead.email}`}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-purple-500/10 text-purple-600 text-xs font-medium hover:bg-purple-500/20 transition-colors">
              <Mail className="w-3.5 h-3.5" /> E-mail
            </a>
          )}
        </div>

        {/* Contact Info */}
        <div className="p-4 rounded-xl border border-border/50 bg-card space-y-2">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mb-2">Contato</p>
          <div className="flex items-center gap-2 text-sm">
            <Phone className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-foreground">{lead.phone}</span>
          </div>
          {lead.email && (
            <div className="flex items-center gap-2 text-sm">
              <Mail className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="text-foreground">{lead.email}</span>
            </div>
          )}
          <div className="flex items-center gap-2 text-sm">
            <Clock className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-muted-foreground">
              Último contato: {timeSinceContact || "Nunca"}
            </span>
          </div>
        </div>

        {/* Interest & Budget */}
        <div className="p-4 rounded-xl border border-border/50 bg-card space-y-3">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">Interesse</p>
          {lead.property_interest && (
            <div className="flex items-center gap-2 text-sm">
              <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="text-foreground">{lead.property_interest}</span>
            </div>
          )}
          {lead.budget_range && (
            <div className="flex items-center gap-2 text-sm">
              <DollarSign className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="text-foreground">{lead.budget_range}</span>
            </div>
          )}
          <div className="flex items-center gap-2 text-sm">
            <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-muted-foreground">Origem: {lead.source || "Manual"}</span>
          </div>
        </div>

        {/* Stage Pipeline Progress */}
        <div className="p-4 rounded-xl border border-border/50 bg-card">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mb-3">Estágio do Pipeline</p>
          <select
            value={lead.stage}
            onChange={(e) => updateField("stage", e.target.value)}
            className="w-full h-9 rounded-xl border border-input bg-background px-3 text-sm mb-3"
          >
            {stages.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          {/* Visual progress */}
          <div className="flex gap-1">
            {stages.map((s, i) => (
              <div
                key={s.key}
                className={`h-1.5 flex-1 rounded-full transition-colors ${i <= currentStageIdx ? (lead.stage === "lost" ? "bg-red-500" : "bg-primary") : "bg-secondary"}`}
              />
            ))}
          </div>
        </div>

        {/* Assignment & Priority */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Corretor</Label>
            <select
              value={lead.assigned_broker_id || ""}
              onChange={(e) => updateField("assigned_broker_id", e.target.value || null)}
              className="mt-1 w-full h-9 rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Sem corretor</option>
              {brokers.map(b => <option key={b.id} value={b.id}>{b.broker_name}</option>)}
            </select>
          </div>
          <div>
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Prioridade</Label>
            <select
              value={lead.priority}
              onChange={(e) => updateField("priority", e.target.value)}
              className="mt-1 w-full h-9 rounded-xl border border-input bg-background px-3 text-sm"
            >
              {PRIORITIES.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </div>
        </div>

        {/* Lost Reason (conditional) */}
        {lead.stage === "lost" && (
          <div className="p-4 rounded-xl border border-red-500/20 bg-red-500/5">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Motivo da perda</Label>
            <select
              value={lostReason}
              onChange={async (e) => {
                setLostReason(e.target.value);
                await updateField("lost_reason", e.target.value);
              }}
              className="mt-1 w-full h-9 rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Selecione...</option>
              <option value="pricing">Preço fora do orçamento</option>
              <option value="location">Localização não agradou</option>
              <option value="timing">Timing inadequado</option>
              <option value="credit">Crédito não aprovado</option>
              <option value="competitor">Fechou com concorrente</option>
              <option value="no_response">Sem resposta</option>
              <option value="other">Outro</option>
            </select>
          </div>
        )}

        {/* Notes / Observações — histórico + adicionar nota */}
        <div className="p-4 rounded-xl border border-border/50 bg-card space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Notas e observações</Label>
            {history && (
              <button
                onClick={() => editingAll ? saveHistory() : setEditingAll(true)}
                disabled={saving}
                className="text-[10px] font-medium text-primary hover:underline disabled:opacity-50"
              >
                {editingAll ? (saving ? "Salvando..." : "Concluir edição") : "Editar histórico"}
              </button>
            )}
          </div>

          {/* Histórico */}
          {editingAll ? (
            <Textarea
              value={history}
              onChange={(e) => setHistory(e.target.value)}
              className="rounded-xl min-h-[120px] text-sm"
              placeholder="Histórico de notas..."
            />
          ) : history ? (
            <div className="max-h-44 overflow-y-auto rounded-lg bg-secondary/30 p-3 text-sm text-foreground/90 whitespace-pre-line leading-relaxed">
              {history}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground italic">Nenhuma nota ainda. Adicione a primeira abaixo.</p>
          )}

          {/* Adicionar nova nota */}
          <div className="pt-1">
            <Textarea
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              className="rounded-xl min-h-[64px] text-sm"
              placeholder="Adicionar nota..."
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); addNote(); }
              }}
            />
            <div className="flex items-center justify-between mt-2">
              {/* Dica de atalho de teclado só faz sentido no desktop */}
              <span className="hidden md:inline text-[10px] text-muted-foreground">⌘/Ctrl + Enter para adicionar</span>
              <Button onClick={addNote} disabled={saving || !newNote.trim()} size="sm" className="rounded-xl text-xs gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" /> {saving ? "Salvando..." : "Adicionar nota"}
              </Button>
            </div>
          </div>
        </div>

        {/* Atendimento completo no Imoview (só aparece se o lead veio de lá) */}
        <AtendimentoImoview leadId={lead.id} />

        {/* Visão 360 e histórico do cliente (todas as origens, conversa da Gabi e alterações) */}
        <Cliente360 lead={{ id: lead.id, name: lead.name, phone: lead.phone, email: lead.email, created_at: lead.created_at, notes: history, source: lead.source }} />

        {/* Delete */}
        <div className="pt-2 border-t border-border/30">
          <button
            onClick={async () => {
              await supabase.from("agency_leads").delete().eq("id", lead.id);
              onUpdate();
              onClose();
              toast({ title: "Lead removido" });
            }}
            className="text-xs text-destructive/60 hover:text-destructive transition-colors"
          >
            Remover lead permanentemente
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default LeadDetailPanel;
