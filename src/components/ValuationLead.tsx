import { useState } from "react";
import { ArrowUpRight, Check, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { avisarLeadSite } from "@/lib/leadSite";
import { linkGabi, msgAvaliacao } from "@/lib/mensagensGabi";
import { formatPhoneBR, isValidPhoneBR, PHONE_MAX_LENGTH, PHONE_PLACEHOLDER } from "@/lib/phone";
import { formatBRL, type ValuationInput, type ValuationResult } from "@/lib/propertyValuation";
import { lerUtm } from "@/lib/utm";

const TIPOS: Record<string, string> = {
  apartment: "Apartamento",
  house: "Casa",
  penthouse: "Cobertura",
  commercial: "Comercial",
  store: "Loja",
  land: "Lote",
};

/**
 * Fim da avaliação: o proprietário deixa nome e WhatsApp e recebe o estudo
 * completo de um corretor. Vira lead de captação no painel e alerta no WhatsApp
 * da equipe, e abre a conversa com a Gabi já com a avaliação na mensagem.
 */
const ValuationLead = ({ form, result }: { form: ValuationInput; result: ValuationResult }) => {
  const [nome, setNome] = useState("");
  const [fone, setFone] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  const tipo = TIPOS[form.propertyType] || "Imóvel";
  const faixa = `${formatBRL(result.min)} a ${formatBRL(result.max)}`;
  const mensagem = msgAvaliacao({ nome, tipo, bairro: form.neighborhood, cidade: form.city, area: form.area, estimativa: faixa });

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nome.trim().length < 2) return setErro("Informe seu nome.");
    if (!isValidPhoneBR(fone)) return setErro("Informe um WhatsApp válido, com DDD.");
    setErro("");
    setEnviando(true);
    const notas = `Avaliação pelo site: ${tipo} · ${form.neighborhood}, ${form.city} · ${form.area} m² · ${form.bedrooms} quartos · estimativa ${faixa} (R$ ${result.pricePerM2.toLocaleString("pt-BR")}/m², confiança ${result.confidence}).`;
    void avisarLeadSite({ nome, telefone: fone, origem: "calculadora de valor (captação)", mensagem: notas });
    try {
      await supabase.from("leads").insert({
        name: nome.trim(),
        email: `sem-email+${fone.replace(/\D/g, "")}@mafuz.com.br`,
        phone: fone,
        city: form.city || "Belo Horizonte",
        contact_type: "valuation",
        notes: notas,
        status: "new",
        origin: "calculadora",
        origin_section: "avaliacao_instantanea",
        ...lerUtm(),
      });
    } catch {
      /* o alerta no WhatsApp da equipe já saiu */
    }
    setEnviando(false);
    setEnviado(true);
    window.open(linkGabi(mensagem), "_blank", "noopener");
  };

  if (enviado) {
    return (
      <div className="flex items-start gap-3 border border-foreground p-5">
        <Check className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="text-sm leading-relaxed">
          Recebemos sua avaliação. Um corretor da MAFUZ fala com você pelo WhatsApp com o estudo completo do seu imóvel.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="border border-border bg-card p-5 md:p-6" noValidate>
      <p className="font-display text-[11px] uppercase tracking-[0.24em]">Receba o estudo completo de um corretor</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <input
          id="avaliacao-nome"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder="Seu nome"
          autoComplete="name"
          className="h-12 border border-border bg-background px-4 text-[15px] focus:border-foreground focus:outline-none"
        />
        <input
          id="avaliacao-fone"
          value={fone}
          onChange={(e) => setFone(formatPhoneBR(e.target.value))}
          placeholder={PHONE_PLACEHOLDER}
          inputMode="tel"
          autoComplete="tel"
          maxLength={PHONE_MAX_LENGTH}
          className="h-12 border border-border bg-background px-4 text-[15px] tabular-nums focus:border-foreground focus:outline-none"
        />
        <button
          type="submit"
          disabled={enviando}
          className="inline-flex h-12 items-center justify-center gap-2 border border-foreground px-5 font-display text-[11px] uppercase tracking-[0.2em] transition-colors hover:bg-foreground hover:text-background disabled:opacity-60"
        >
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Quero o estudo <ArrowUpRight className="h-4 w-4" /></>}
        </button>
      </div>
      {erro && <p className="mt-2 text-xs text-destructive">{erro}</p>}
    </form>
  );
};

export default ValuationLead;
