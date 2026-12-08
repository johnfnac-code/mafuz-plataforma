// Limite de taxa das funções abertas (trazido da Windoor, migração 20261208140000).
//
// Oito funções respondem só com a chave pública, que está no código do site, e
// chamam APIs pagas. Este teto conta chamadas por endereço (ou por conta) numa
// janela curta e devolve 429 acima dele. Protege disponibilidade e fatura.
//
// Endereço de origem: cf-connecting-ip, que a Cloudflare da Supabase define com
// o endereço real (conferido em 08/12: um x-forwarded-for forjado pelo cliente
// é descartado e esse cabeçalho continua certo). O último valor de
// x-forwarded-for, que a Windoor usava, é o proxy interno da Supabase e muda a
// cada chamada: com ele o teto nunca dispara.
//
// Rotina agendada (x-cron-secret) e outra função (service role) não entram no
// contador. Se o contador estiver indisponível, a chamada passa: o limite
// existe para evitar indisponibilidade, não para causá-la.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { iguais } from "./acesso.ts";

export const enderecoDeOrigem = (headers: Headers): string => {
  for (const nome of ["cf-connecting-ip", "sb-forwarded-for", "x-real-ip"]) {
    const v = headers.get(nome)?.split(",")[0]?.trim();
    if (v) return v;
  }
  const partes = (headers.get("x-forwarded-for") ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return partes.length ? partes[0] : "";
};

const chamadaInterna = (req: Request): boolean => {
  const cron = Deno.env.get("CRON_SECRET") || "";
  if (cron && iguais(req.headers.get("x-cron-secret") || "", cron)) return true;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization") || "");
  return !!(m && service && iguais(m[1].trim(), service));
};

/**
 * Devolve a resposta 429 pronta, ou null quando a chamada pode seguir.
 *   const bloqueio = await limitarTaxa(req, "market-ai", 20, corsHeaders);
 *   if (bloqueio) return bloqueio;
 */
export async function limitarTaxa(
  req: Request,
  funcao: string,
  limite: number,
  cors: Record<string, string>,
  janelaSegundos = 60,
): Promise<Response | null> {
  if (chamadaInterna(req)) return null;
  const ip = enderecoDeOrigem(req.headers);
  const chave = ip ? `ip:${ip}:${funcao}` : "";
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data, error } = await admin.rpc("check_rate_limit", { p_bucket: chave, p_limit: limite, p_window_seconds: janelaSegundos });
    if (error) {
      console.error("check_rate_limit falhou, liberando", error.message);
      return null;
    }
    const r = data as { allowed: boolean; retry_after?: number };
    if (r.allowed) return null;
    const espera = Math.max(1, r.retry_after ?? janelaSegundos);
    return new Response(
      JSON.stringify({ error: "limite_de_taxa", retry_after: espera, message: "Muitas requisições em pouco tempo. Aguarde alguns segundos." }),
      { status: 429, headers: { ...cors, "Content-Type": "application/json", "Retry-After": String(espera) } },
    );
  } catch (e) {
    console.error("limite de taxa indisponível, liberando", e);
    return null;
  }
}
