import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { BRAND_NAME } from "../_shared/brand.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Missing authorization");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiKey) {
      return new Response(
        JSON.stringify({ recommendations: [], summary: "Recomendações IA temporariamente indisponíveis." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get user
    const userClient = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) throw new Error("Unauthorized");

    // Get buyer profile
    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: buyerProfile } = await adminClient
      .from("buyer_profiles")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!buyerProfile) {
      return new Response(JSON.stringify({ recommendations: [], summary: "Complete seu perfil de comprador para receber recomendações." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get available properties
    //
    // Antes, esta consulta pegava os 50 imóveis MAIS RECENTES e ignorava o
    // perfil por completo — o filtro ficava todo por conta do modelo. Se os 50
    // últimos anúncios fossem de Vespasiano e o comprador quisesse Belvedere, a
    // IA não tinha o que recomendar, e a gente pagava os tokens dos 50 mesmo
    // assim. O perfil vira filtro SQL; o modelo passa a fazer só o que é dele:
    // ranquear e justificar.
    const PROPERTY_COLS =
      "id, title, neighborhood, city, price, bedrooms, suites, bathrooms, parking_spots, area_total, area_built, property_type, amenities, description, status";

    // Os critérios objetivos. Cada um só entra se o perfil realmente o informou —
    // campo vazio no perfil não pode virar filtro que zera o resultado.
    const applyHardFilters = (q: any) => {
      q = q.from("properties").select(PROPERTY_COLS).eq("status", "published");
      if (buyerProfile.interest === "rent") q = q.eq("listing_type", "rent");
      else if (buyerProfile.interest === "buy") q = q.eq("listing_type", "sale");
      if (buyerProfile.typology) q = q.eq("property_type", buyerProfile.typology);
      if (buyerProfile.price_range_min) q = q.gte("price", buyerProfile.price_range_min);
      if (buyerProfile.price_range_max) q = q.lte("price", buyerProfile.price_range_max);
      if (buyerProfile.min_bedrooms) q = q.gte("bedrooms", buyerProfile.min_bedrooms);
      if (buyerProfile.min_parking) q = q.gte("parking_spots", buyerProfile.min_parking);
      // Sem `.order()` aqui: ele devolve um PostgrestTransformBuilder, que não
      // tem mais os métodos de filtro — encadear `.in()` depois quebraria em
      // runtime. Ordenação e limite ficam no fim de cada chamada.
      return q;
    };

    const newestFirst = (q: any, n: number) => q.order("created_at", { ascending: false }).limit(n);

    // Localização é o critério de maior peso no ranking (ver systemPrompt), então
    // os bairros preferidos entram na frente da lista em vez de virar filtro
    // rígido — filtrar por eles poderia devolver zero e matar a recomendação.
    const hoods: string[] = buyerProfile.preferred_neighborhoods || [];
    const preferred = hoods.length
      ? (await newestFirst(applyHardFilters(adminClient).in("neighborhood", hoods), 30)).data ?? []
      : [];
    const rest = (await newestFirst(applyHardFilters(adminClient), 50)).data ?? [];

    const seen = new Set(preferred.map((p: any) => p.id));
    let properties = [...preferred, ...rest.filter((p: any) => !seen.has(p.id))].slice(0, 50);

    // Perfil restritivo demais para o estoque atual: melhor recomendar algo fora
    // da faixa e dizer por quê do que devolver uma lista vazia.
    if (!properties.length) {
      const { data: fallback } = await adminClient
        .from("properties")
        .select(PROPERTY_COLS)
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(50);
      properties = fallback ?? [];
    }

    if (!properties || properties.length === 0) {
      return new Response(JSON.stringify({ recommendations: [], summary: "Não há imóveis publicados no momento." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Build AI prompt
    // A lista já chega filtrada por finalidade, tipologia, faixa de preço, quartos
    // e vagas (ver a consulta acima), e ordenada com os bairros preferidos na
    // frente. Dizer isso ao modelo evita que ele gaste justificativa afirmando o
    // óbvio ("está dentro do orçamento" é verdade para todos) e o mantém no que
    // só ele faz: ler descrição e amenidades para desempatar.
    const systemPrompt = `Você é um consultor imobiliário de luxo da ${BRAND_NAME} em Belo Horizonte.
A lista de imóveis abaixo JÁ foi filtrada pelos critérios objetivos do comprador (finalidade, tipologia, faixa de preço, quartos e vagas mínimos) e vem com os bairros preferidos primeiro. Não repita esses filtros nem os cite como diferencial — todos os candidatos os atendem.
Sua tarefa é desempatar: escolha os 3 melhores usando a tool provided, olhando localização, amenidades, metragem e o que a descrição revela sobre o imóvel.
Se a lista contiver imóveis fora dos critérios (acontece quando o estoque não comporta o perfil), diga isso na justificativa em vez de omitir.
Seja conciso e sofisticado nas justificativas (máximo 2 frases cada).`;

    const userPrompt = `PERFIL DO COMPRADOR:
- Interesse: ${buyerProfile.interest}
- Finalidade: ${buyerProfile.purpose}
- Bairros preferidos: ${(buyerProfile.preferred_neighborhoods || []).join(", ")}
- Tipologia: ${buyerProfile.typology}
- Quartos mínimos: ${buyerProfile.min_bedrooms}
- Vagas mínimas: ${buyerProfile.min_parking}
- Faixa de preço: R$ ${buyerProfile.price_range_min?.toLocaleString()} – R$ ${buyerProfile.price_range_max?.toLocaleString()}
- Prazo: ${buyerProfile.timeline}
- Pagamento: ${buyerProfile.payment_method}

IMÓVEIS DISPONÍVEIS:
${properties.map(p => `[${p.id}] ${p.title} | ${p.neighborhood}, ${p.city} | R$ ${p.price?.toLocaleString()} | ${p.bedrooms}q ${p.suites}s ${p.bathrooms}b ${p.parking_spots}v | ${p.area_total}m² | ${p.property_type} | ${(p.amenities || []).join(", ")}`).join("\n")}`;

    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${geminiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gemini-2.5-flash",
        // Ranquear uma lista já filtrada, com critérios explícitos no prompt, não
        // precisa do "thinking" do 2.5 Flash — que é cobrado como token de saída
        // (US$ 2,50/M) e domina a latência. Mesma decisão já tomada em
        // `recommend-broker-matches`. Suba para "low" se a qualidade cair.
        reasoning_effort: "none",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [{
          type: "function",
          function: {
            name: "recommend_properties",
            description: "Return top 3 property recommendations with justification",
            parameters: {
              type: "object",
              properties: {
                summary: { type: "string", description: "Brief personalized summary for the buyer (1-2 sentences)" },
                recommendations: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      property_id: { type: "string" },
                      match_score: { type: "number", description: "0-100 match score" },
                      justification: { type: "string", description: "Why this property matches (max 2 sentences)" },
                    },
                    required: ["property_id", "match_score", "justification"],
                  },
                },
              },
              required: ["summary", "recommendations"],
            },
          },
        }],
        tool_choice: { type: "function", function: { name: "recommend_properties" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Tente novamente em alguns segundos." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Créditos de IA insuficientes." }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      throw new Error(`AI gateway error: ${response.status}`);
    }

    const aiData = await response.json();
    const toolCall = aiData.choices?.[0]?.message?.tool_calls?.[0];
    let result = { recommendations: [], summary: "Não foi possível gerar recomendações." };

    if (toolCall?.function?.arguments) {
      try {
        const parsed = JSON.parse(toolCall.function.arguments);
        // Enrich recommendations with property data
        const enriched = (parsed.recommendations || []).map((rec: any) => {
          const prop = properties.find(p => p.id === rec.property_id);
          return { ...rec, property: prop || null };
        }).filter((r: any) => r.property);
        result = { recommendations: enriched, summary: parsed.summary || "" };
      } catch { /* use default */ }
    }

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("recommend-properties error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
