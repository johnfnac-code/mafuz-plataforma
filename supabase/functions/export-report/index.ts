import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { BRAND_NAME, BRAND_KEY } from "../_shared/brand.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: claims, error: claimsErr } = await supabase.auth.getClaims(
      authHeader.replace("Bearer ", "")
    );
    if (claimsErr || !claims?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = claims.claims.sub as string;
    const { format } = await req.json();

    // Fetch agency data
    const [leadsRes, brokersRes, propsRes] = await Promise.all([
      supabase.from("agency_leads").select("*").eq("agency_user_id", userId),
      supabase.from("agency_brokers").select("*").eq("agency_user_id", userId),
      supabase.from("properties").select("id, title, status, price, neighborhood, views_count").eq("user_id", userId),
    ]);

    const leads = leadsRes.data || [];
    const brokers = brokersRes.data || [];
    const properties = propsRes.data || [];

    // Build CSV
    const now = new Date().toLocaleDateString("pt-BR");
    let csv = `Relatório ${BRAND_NAME} - ${now}\n\n`;

    csv += "=== LEADS ===\n";
    csv += "Nome,Telefone,Email,Estágio,Prioridade,Origem,Orçamento,Criado em\n";
    leads.forEach((l: any) => {
      csv += `"${l.name}","${l.phone}","${l.email || ""}","${l.stage}","${l.priority}","${l.source || ""}","${l.budget_range || ""}","${new Date(l.created_at).toLocaleDateString("pt-BR")}"\n`;
    });

    csv += "\n=== CORRETORES ===\n";
    csv += "Nome,Email,Status,Leads Atribuídos,Fechamentos,Score\n";
    brokers.forEach((b: any) => {
      csv += `"${b.broker_name}","${b.broker_email}","${b.status}",${b.leads_assigned || 0},${b.deals_closed || 0},${b.performance_score || 0}\n`;
    });

    csv += "\n=== IMÓVEIS ===\n";
    csv += "Título,Bairro,Status,Preço,Visualizações\n";
    properties.forEach((p: any) => {
      csv += `"${p.title}","${p.neighborhood}","${p.status}",${p.price},${p.views_count || 0}\n`;
    });

    // Summary
    const wonLeads = leads.filter((l: any) => l.stage === "won").length;
    const convRate = leads.length > 0 ? Math.round((wonLeads / leads.length) * 100) : 0;
    csv += `\n=== RESUMO ===\n`;
    csv += `Total de Leads,${leads.length}\n`;
    csv += `Leads Fechados,${wonLeads}\n`;
    csv += `Taxa de Conversão,${convRate}%\n`;
    csv += `Total de Corretores,${brokers.length}\n`;
    csv += `Imóveis Publicados,${properties.filter((p: any) => p.status === "published").length}\n`;

    return new Response(csv, {
      headers: {
        ...corsHeaders,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${BRAND_KEY}-report-${now.replace(/\//g, "-")}.csv"`,
      },
    });
  } catch (e) {
    console.error("export-report error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
