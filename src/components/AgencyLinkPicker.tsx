/**
 * Escolha da imobiliária no vínculo do corretor.
 *
 * Substitui o `<select>` que listava toda `agency_profiles` — inclusive as
 * linhas sem nome que apareciam como "— Belo Horizonte" (cadastros pendentes
 * abandonados no onboarding). Ver `lib/agencyDirectory.ts` para o diagnóstico.
 *
 * Três caminhos, nesta ordem:
 *   1. sugestões pela localização do corretor (mesma cidade primeiro);
 *   2. busca por nome ou cidade sobre a lista aprovada;
 *   3. "minha imobiliária não está na lista" — digita o nome, que fica gravado
 *      em `linked_company_name` sem criar vínculo, e recebe o convite para ela
 *      se cadastrar.
 *
 * O que a UI NÃO faz: criar a conta da imobiliária a partir daqui. A conta
 * depende de aprovação e de CNPJ/CRECI-J verificados, e quem responde por ela
 * é a imobiliária, não o corretor — por isso o caminho 3 registra a intenção e
 * oferece o link de cadastro em vez de abrir uma conta em nome de terceiro.
 */

import { useMemo, useState } from "react";
import { Search, Building2, MapPin, Sparkles, Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  type AgencyOption,
  type BrokerLocation,
  agencyLabel,
  filterAgencies,
  rankAgencies,
  recommendedAgencies,
  usableAgencies,
  MANUAL_AGENCY_MAX_LENGTH,
} from "@/lib/agencyDirectory";

interface AgencyLinkPickerProps {
  agencies: AgencyOption[];
  loading?: boolean;
  /** Cidade/UF do corretor — ordena as sugestões. */
  location: BrokerLocation;
  /** user_id da imobiliária escolhida, "" quando nenhuma. */
  selectedId: string;
  onSelect: (agency: AgencyOption | null) => void;
  /** Nome digitado quando a imobiliária não está na plataforma. */
  manualName: string;
  onManualName: (name: string) => void;
  /** Rota para o cadastro de imobiliária (o corretor compartilha com ela). */
  registerHref?: string;
}

const AgencyLinkPicker = ({
  agencies,
  loading,
  location,
  selectedId,
  onSelect,
  manualName,
  onManualName,
  registerHref = "/onboarding/agency",
}: AgencyLinkPickerProps) => {
  const [query, setQuery] = useState("");
  // Aberto por padrão quando já existe um nome digitado (edição de perfil).
  const [manual, setManual] = useState(() => manualName.trim().length > 0 && !selectedId);

  const disponiveis = useMemo(() => usableAgencies(agencies), [agencies]);

  const recomendadas = useMemo(
    () => recommendedAgencies(agencies, location),
    [agencies, location],
  );

  const resultados = useMemo(() => {
    const encontradas = filterAgencies(agencies, query);
    return rankAgencies(encontradas, location);
  }, [agencies, query, location]);

  const selecionada = agencies.find(a => a.user_id === selectedId) || null;

  const escolher = (a: AgencyOption) => {
    // Escolher da lista descarta o nome digitado: os dois caminhos são
    // excludentes, e manter os dois gravaria vínculo e texto solto no mesmo
    // cadastro.
    onManualName("");
    setManual(false);
    onSelect(a.user_id === selectedId ? null : a);
  };

  const abrirManual = () => {
    setManual(true);
    onSelect(null);
  };

  if (loading) {
    return (
      <div className="h-12 rounded-xl border border-input bg-background flex items-center px-3 text-sm text-muted-foreground">
        Carregando imobiliárias…
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Sugestões pela praça do corretor */}
      {!manual && recomendadas.length > 0 && !query && (
        <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 mb-2">
            <Sparkles className="w-3 h-3 text-primary" />
            {location.city ? `Perto de ${location.city}` : "Na sua região"}
          </p>
          <div className="space-y-1.5">
            {recomendadas.map(a => (
              <button
                key={a.user_id}
                type="button"
                onClick={() => escolher(a)}
                className={`w-full flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-all ${
                  a.user_id === selectedId
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border/60 bg-background text-muted-foreground hover:border-primary/40"
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0 opacity-60" />
                <span className="flex-1 truncate">{a.company_name}</span>
                {a.city && (
                  <span className="text-[10px] flex items-center gap-0.5 opacity-70 shrink-0">
                    <MapPin className="w-2.5 h-2.5" />{a.city}
                  </span>
                )}
                {a.user_id === selectedId && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
              </button>
            ))}
          </div>
        </div>
      )}

      {!manual && (
        <>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <Input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar imobiliária por nome ou cidade…"
              className="h-11 rounded-xl pl-9"
            />
          </div>

          {/* Conta as utilizáveis, não as recebidas: uma base só com cadastros
              sem nome tem `agencies.length > 0` e mesmo assim nada a oferecer —
              e a mensagem certa é "não há imobiliária aprovada", não "nenhuma
              encontrada para a sua busca". */}
          {disponiveis.length === 0 ? (
            <div className="rounded-xl border border-border/60 bg-secondary/30 px-4 py-3 text-xs text-muted-foreground">
              Ainda não há imobiliária aprovada na plataforma. Você pode seguir como autônomo
              agora e registrar o vínculo depois, nas configurações do perfil.
            </div>
          ) : resultados.length === 0 ? (
            <div className="rounded-xl border border-border/60 bg-secondary/30 px-4 py-3 text-xs text-muted-foreground">
              Nenhuma imobiliária encontrada para “{query.trim()}”.
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto rounded-xl border border-border/60 divide-y divide-border/40">
              {resultados.map(a => (
                <button
                  key={a.user_id}
                  type="button"
                  onClick={() => escolher(a)}
                  className={`w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm transition-colors ${
                    a.user_id === selectedId
                      ? "bg-primary/10 text-foreground"
                      : "text-muted-foreground hover:bg-secondary/50"
                  }`}
                >
                  <span className="flex-1 truncate">{agencyLabel(a)}</span>
                  {a.user_id === selectedId && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={abrirManual}
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-primary transition-colors"
          >
            Minha imobiliária não está na lista
          </button>
        </>
      )}

      {manual && (
        <div className="space-y-2 rounded-xl border border-border/60 bg-secondary/20 p-3">
          <label className="text-[10px] uppercase tracking-wider text-muted-foreground block">
            Nome da imobiliária
          </label>
          <Input
            value={manualName}
            onChange={e => onManualName(e.target.value.slice(0, MANUAL_AGENCY_MAX_LENGTH))}
            maxLength={MANUAL_AGENCY_MAX_LENGTH}
            placeholder="Ex: Mafuz Imóveis de Luxo"
            className="h-11 rounded-xl"
          />
          <p className="text-[10px] text-muted-foreground leading-relaxed">
            O nome fica registrado no seu perfil. O vínculo só passa a valer quando a
            imobiliária tiver conta aprovada — envie para ela o cadastro em{" "}
            <a
              href={registerHref}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-primary"
            >
              {registerHref}
            </a>
            .
          </p>
          <button
            type="button"
            onClick={() => { setManual(false); onManualName(""); }}
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-primary transition-colors"
          >
            Voltar para a lista
          </button>
        </div>
      )}

      {selecionada && (
        <p className="text-[10px] text-muted-foreground italic">
          O vínculo com {selecionada.company_name} será enviado para aprovação da imobiliária.
        </p>
      )}
    </div>
  );
};

export default AgencyLinkPicker;
