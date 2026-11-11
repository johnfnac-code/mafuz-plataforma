/**
 * Corretor responsável pelo imóvel (properties.listing_broker_id).
 *
 * Duas origens, uma coluna:
 *   • Imobiliária — a equipe dela (agency_brokers), como já era.
 *   • Proprietário particular — os corretores APROVADOS da plataforma
 *     (broker_vitrine_cards).
 *
 * A segunda origem é a novidade. /anunciar só exige login, então quem anuncia
 * costuma ser o dono do imóvel — e ele não tinha caminho nenhum até um corretor:
 * ou esperava alguém reivindicar a captação no pool, ou ficava ele próprio como
 * "corretor responsável", que era exatamente o que o painel exibia.
 *
 * Escolher também AVISA o corretor (notifications). Sem o aviso a atribuição
 * seria silenciosa: alguém viraria responsável por um imóvel sem nunca saber
 * que foi chamado.
 *
 * Acesso pelo client destipado porque listing_broker_id e broker_vitrine_cards
 * são mais novos que o types.ts gerado (UTF-16, não editável à mão) — mesmo
 * caminho de src/lib/dbCapture.ts.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, UserCheck, Search, X, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";

const db = supabase as unknown as SupabaseClient;

// Teto da lista da plataforma. Corretor aprovado ainda é recurso escasso; se um
// dia passar disto, o filtro por nome/CRECI é que faz o trabalho.
const MAX_PLATAFORMA = 300;
// Acima disto o campo de busca aparece — abaixo, rolar a lista é mais rápido.
const BUSCA_A_PARTIR_DE = 8;

export interface BrokerOption {
  user_id: string;
  name: string;
  creci: string | null;
  creci_uf?: string | null;
  specialty?: string | null;
  /** Só corretor aprovado aparece na vitrine; o da equipe pode não estar. */
  approved: boolean;
}

type Escopo = "equipe" | "plataforma";

interface Props {
  propertyId: string;
  propertyTitle?: string;
  /** Avisa o pai (painel de detalhes) para reexibir o responsável. */
  onChange?: (broker: BrokerOption | null) => void;
}

const rotulo = (b: BrokerOption) =>
  `${b.name}${b.creci ? ` · CRECI ${b.creci}${b.creci_uf ? `-${b.creci_uf}` : ""}` : ""}`;

const PropertyBrokerAssign = ({ propertyId, propertyTitle, onChange }: Props) => {
  const [escopo, setEscopo] = useState<Escopo>("plataforma");
  const [options, setOptions] = useState<BrokerOption[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [busca, setBusca] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data: prop } = await db
        .from("properties")
        .select("user_id, listing_broker_id")
        .eq("id", propertyId)
        .maybeSingle();
      const p = prop as { user_id?: string; listing_broker_id?: string | null } | null;
      const ownerId = p?.user_id ?? null;
      if (!ownerId) { if (!cancelled) setLoading(false); return; }

      // Equipe primeiro: para a imobiliária, "corretor responsável" quer dizer
      // alguém da casa, e oferecer a plataforma inteira seria ruído.
      const { data: abs } = await db
        .from("agency_brokers")
        .select("broker_user_id, broker_name, creci")
        .eq("agency_user_id", ownerId)
        .eq("status", "active")
        .not("broker_user_id", "is", null)
        .order("broker_name", { ascending: true });
      const equipe = (abs as { broker_user_id: string; broker_name: string; creci: string | null }[]) || [];

      // A view só expõe corretor com approval_status = 'approved'.
      const { data: cards } = await db
        .from("broker_vitrine_cards")
        .select("user_id, full_name, creci, creci_uf, specialty")
        .order("full_name", { ascending: true })
        .limit(MAX_PLATAFORMA);
      const aprovados = (cards as {
        user_id: string; full_name: string | null; creci: string | null;
        creci_uf: string | null; specialty: string | null;
      }[]) || [];
      const idsAprovados = new Set(aprovados.map(c => c.user_id));

      const lista: BrokerOption[] = equipe.length > 0
        ? equipe.map(b => ({
            user_id: b.broker_user_id,
            name: b.broker_name,
            creci: b.creci,
            approved: idsAprovados.has(b.broker_user_id),
          }))
        : aprovados
            // O dono não se indica: se ele é corretor, já é o responsável.
            .filter(c => c.user_id !== ownerId)
            .map(c => ({
              user_id: c.user_id,
              name: c.full_name || "Corretor",
              creci: c.creci,
              creci_uf: c.creci_uf,
              specialty: c.specialty,
              approved: true,
            }));

      if (cancelled) return;
      setEscopo(equipe.length > 0 ? "equipe" : "plataforma");
      setOptions(lista);
      // Um listing_broker_id que não é corretor aprovado — o caso do
      // proprietário que anunciou e ficou apontando para si mesmo — conta como
      // "sem corretor", que é o que ele de fato é.
      const atual = p?.listing_broker_id ?? "";
      setSelected(
        atual && (idsAprovados.has(atual) || equipe.some(b => b.broker_user_id === atual)) ? atual : "",
      );
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [propertyId]);

  const atribuir = useCallback(async (brokerUserId: string) => {
    const anterior = selected;
    const escolhido = options.find(o => o.user_id === brokerUserId) ?? null;
    setSelected(brokerUserId);
    setSaving(true);

    const { error } = await db
      .from("properties")
      .update({ listing_broker_id: brokerUserId || null })
      .eq("id", propertyId);

    if (error) {
      setSelected(anterior);
      setSaving(false);
      toast.error("Não foi possível definir o corretor responsável");
      return;
    }

    // O aviso é o "chamar". Best-effort de propósito: a atribuição já está
    // gravada, e falhar o convite não pode desfazer o que o dono decidiu.
    if (brokerUserId && escolhido) {
      await db.from("notifications").insert({
        user_id: brokerUserId,
        type: "listing_broker_assigned",
        title: "Você foi chamado para um imóvel",
        message: propertyTitle
          ? `O anunciante indicou você como corretor responsável por "${propertyTitle}".`
          : "O anunciante indicou você como corretor responsável por um imóvel.",
        related_entity_type: "property",
        related_entity_id: propertyId,
      }).then(undefined, () => {});
    }

    setSaving(false);
    setBusca("");
    onChange?.(escolhido);
    toast.success(
      brokerUserId
        ? `${escolhido?.name ?? "Corretor"} definido como responsável`
        : "Corretor responsável removido",
    );
  }, [options, propertyId, propertyTitle, onChange, selected]);

  if (loading) return null;
  // Sem equipe e sem nenhum corretor aprovado na plataforma: não há o que
  // oferecer, e o bloco só ocuparia espaço.
  if (options.length === 0) return null;

  const termo = busca.trim().toLowerCase();
  const filtradas = termo
    ? options.filter(o =>
        o.name.toLowerCase().includes(termo) ||
        (o.creci ?? "").toLowerCase().includes(termo) ||
        (o.specialty ?? "").toLowerCase().includes(termo))
    : options;
  const atual = options.find(o => o.user_id === selected) ?? null;

  return (
    <div className="rounded-xl border border-border/40 bg-card p-4 space-y-3">
      <div className="flex items-center gap-2">
        <UserCheck className="w-4 h-4 text-primary" />
        <h4 className="text-sm font-medium text-foreground">
          {escopo === "equipe" ? "Definir corretor da equipe" : "Chamar um corretor da plataforma"}
        </h4>
        {saving && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
      </div>

      {atual ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/[0.04] px-3 py-2">
          <span className="text-sm text-foreground truncate">{rotulo(atual)}</span>
          <button
            type="button"
            onClick={() => atribuir("")}
            disabled={saving}
            title="Remover corretor responsável"
            className="p-1 rounded-md text-muted-foreground hover:text-destructive transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          {options.length > BUSCA_A_PARTIR_DE && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome, CRECI ou especialidade"
                className="w-full h-9 rounded-lg bg-background border border-border/50 text-foreground text-sm pl-9 pr-3 focus:ring-1 focus:ring-primary/20 focus:outline-none"
              />
            </div>
          )}
          <div className="max-h-52 overflow-y-auto space-y-1">
            {filtradas.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">Nenhum corretor encontrado.</p>
            ) : filtradas.map(o => (
              <button
                key={o.user_id}
                type="button"
                onClick={() => atribuir(o.user_id)}
                disabled={saving}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border/30 hover:border-primary/40 hover:bg-primary/[0.03] transition-all text-left disabled:opacity-50"
              >
                <span className="min-w-0">
                  <span className="block text-sm text-foreground truncate">{o.name}</span>
                  <span className="block text-[11px] text-muted-foreground truncate">
                    {o.creci ? `CRECI ${o.creci}${o.creci_uf ? `-${o.creci_uf}` : ""}` : "Sem CRECI informado"}
                    {o.specialty ? ` · ${o.specialty}` : ""}
                    {o.approved ? "" : " · não aprovado"}
                  </span>
                </span>
                <Check className="w-3.5 h-3.5 text-muted-foreground/40 shrink-0" />
              </button>
            ))}
          </div>
        </>
      )}

      <p className="text-[11px] text-muted-foreground leading-relaxed">
        {escopo === "equipe"
          ? "Ocupa a posição de destaque da vitrine deste imóvel. Corretor ainda não aprovado só aparece na vitrine depois da aprovação."
          : "O corretor escolhido é avisado na hora, passa a ser o responsável pelo imóvel e ocupa a posição de destaque da vitrine dele."}
      </p>
    </div>
  );
};

export default PropertyBrokerAssign;
