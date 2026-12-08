import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { BRAND_LEGAL_NAME } from "../_shared/brand.ts";
import { limitarTaxa } from "../_shared/limite.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const bloqueio = await limitarTaxa(req, "qualify-lead", 20, corsHeaders);
  if (bloqueio) return bloqueio;

  try {
    const { lead } = await req.json();
    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
    if (!GEMINI_API_KEY) {
      return new Response(
        JSON.stringify({ error: "Qualificação IA temporariamente indisponível." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const systemPrompt = `Você é um SDR inteligente da ${BRAND_LEGAL_NAME}, especializada em imóveis de luxo em Belo Horizonte e Nova Lima.
Analise o lead e retorne APENAS um JSON com:
- score: "hot" | "warm" | "cold"
- priority: "high" | "medium" | "low"  
- suggested_stage: o estágio ideal do pipeline
- next_action: a próxima ação recomendada (máx 50 chars)
- qualification_notes: observações da qualificação (máx 150 chars)

Critérios:
- HOT: orçamento >R$2M, urgência alta, interesse claro, região premium
- WARM: orçamento R$800K-2M, interesse moderado, timeline 1-6 meses
- COLD: orçamento indefinido, apenas pesquisando, sem urgência`;

    const userPrompt = `Lead:
Nome: ${lead.name}
Telefone: ${lead.phone}
Email: ${lead.email || "N/A"}
Interesse: ${lead.property_interest || "N/A"}
Orçamento: ${lead.budget_range || "N/A"}
Origem: ${lead.source || "manual"}
Notas: ${lead.notes || "N/A"}`;

    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GEMINI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [{
          type: "function",
          function: {
            name: "qualify_lead",
            description: "Qualify and score a real estate lead",
            parameters: {
              type: "object",
              properties: {
                score: { type: "string", enum: ["hot", "warm", "cold"] },
                priority: { type: "string", enum: ["high", "medium", "low"] },
                suggested_stage: { type: "string" },
                next_action: { type: "string" },
                qualification_notes: { type: "string" },
              },
              required: ["score", "priority", "suggested_stage", "next_action", "qualification_notes"],
              additionalProperties: false,
            },
          },
        }],
        tool_choice: { type: "function", function: { name: "qualify_lead" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Payment required" }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const text = await response.text();
      console.error("AI error:", response.status, text);
      return new Response(JSON.stringify({ error: "AI gateway error" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    
    if (toolCall?.function?.arguments) {
      const qualification = JSON.parse(toolCall.function.arguments);
      return new Response(JSON.stringify(qualification), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "No qualification returned" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("qualify-lead error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
