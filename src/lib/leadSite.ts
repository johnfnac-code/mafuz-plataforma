/**
 * Avisa a equipe no WhatsApp, na hora, sobre um lead que chegou pelo site.
 *
 * O lead continua sendo gravado no Supabase por quem chama; isto é o alerta
 * imediato, feito pelo servidor da Gabi (`/site/lead`), que manda a mensagem
 * para a gestão e para a carteira certa (venda ou locação) e, se configurado,
 * cria o lead no Imoview.
 *
 * Endereço: VITE_GABI_LEAD_URL, ou o mesmo servidor de VITE_GABI_CHAT_URL
 * trocando /site/chat por /site/lead. Sem nenhum dos dois, não faz nada.
 * Nunca lança erro: o formulário do visitante não pode falhar por causa do alerta.
 */
import { evento } from "@/lib/rastreamento";
import { lerUtm } from "@/lib/utm";

export type LeadSite = {
  nome: string;
  telefone?: string;
  email?: string;
  finalidade?: "venda" | "aluguel" | string;
  origem: string;
  imovel?: string;
  codigo?: string;
  data?: string;
  mensagem?: string;
};

export const urlLeadSite = (): string | null => {
  const direta = import.meta.env.VITE_GABI_LEAD_URL as string | undefined;
  if (direta) return direta;
  const chat = import.meta.env.VITE_GABI_CHAT_URL as string | undefined;
  if (chat && /\/site\/chat\/?$/.test(chat)) return chat.replace(/\/site\/chat\/?$/, "/site/lead");
  return null;
};

export const avisarLeadSite = async (lead: LeadSite): Promise<boolean> => {
  // Medição (GA4 e Meta), independente do alerta.
  evento(/visita/i.test(lead.origem) ? "visita" : /anunci/i.test(lead.origem) ? "anuncio" : /avalia|calculadora/i.test(lead.origem) ? "avaliacao" : "lead", { origem: lead.origem });
  const url = urlLeadSite();
  if (!url || !lead.nome || (!lead.telefone && !lead.email)) return false;
  const utm = lerUtm();
  if (Object.keys(utm).length) lead = { ...lead, mensagem: [lead.mensagem, `Campanha: ${Object.values(utm).join(" / ")}`].filter(Boolean).join(" · ") };
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lead),
      keepalive: true,
    });
    return r.ok;
  } catch {
    return false;
  }
};
