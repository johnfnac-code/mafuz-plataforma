import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { BRAND_NAME, BRAND_AI_NAME } from "../_shared/brand.ts";
import {
  corretorSugeridoValido,
  equipeDaImobiliaria,
  escopoDoCorretor,
  filtroDaCarteira,
  perfilDoMatch,
  type EscopoDoMatch,
} from "../_shared/matchScope.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Espelha public.vitrine_cost_for — custo em créditos por faixa de preço.
const vitrineCostFor = (price: number | null): number => {
  if (price == null) return 20;
  if (price < 500_000) return 10;
  if (price < 1_000_000) return 20;
  if (price < 3_000_000) return 40;
  return 80;
};

/**
 * Vagas-crédito por imóvel. Eram 3 aqui enquanto o banco já tinha 5 (posições
 * 3..7, migration 20260713120000) e o client também contava 5: o Match mostrava
 * menos vagas livres do que havia e descartava imóvel com vaga.
 */
const VAGAS_DE_CREDITO = 5;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// deno-lint-ignore no-explicit-any
type Cliente = any;

/**
 * Imóveis publicados com vaga-crédito livre.
 *
 * `carteira` restringe aos imóveis anunciados ou captados pela equipe (item 85);
 * `null` é o mercado aberto — só para corretor autônomo.
 */
async function poolComVaga(admin: Cliente, carteira: string[] | null, excluir: Set<string>) {
  let consulta = admin
    .from("properties")
    .select("id, title, neighborhood, city, price, bedrooms, suites, bathrooms, parking_spots, area_total, area_built, property_type, amenities, vitrine_credit_cost, user_id, listing_broker_id")
    .eq("status", "published");

  if (carteira) {
    const filtro = filtroDaCarteira(carteira);
    // Equipe sem ninguém válido: pool vazio, e NÃO o catálogo inteiro.
    if (!filtro) return [];
    consulta = consulta.or(filtro);
  }

  const { data: todos } = await consulta.order("created_at", { ascending: false }).limit(120);
  // deno-lint-ignore no-explicit-any
  const lista = (todos || []) as any[];
  const ids = lista.map((p) => p.id);
  const usados: Record<string, number> = {};
  if (ids.length > 0) {
    const { data: slots } = await admin
      .from("property_vitrine_slots")
      .select("property_id")
      .in("property_id", ids)
      .eq("status", "active")
      .eq("slot_type", "credit");
    // deno-lint-ignore no-explicit-any
    (slots || []).forEach((s: any) => { usados[s.property_id] = (usados[s.property_id] || 0) + 1; });
  }

  return lista
    .filter((p) => !excluir.has(p.id) && VAGAS_DE_CREDITO - (usados[p.id] || 0) > 0)
    .slice(0, 40)
    .map((p) => ({
      ...p,
      free_slots: VAGAS_DE_CREDITO - (usados[p.id] || 0),
      vitrine_cost: p.vitrine_credit_cost ?? vitrineCostFor(p.price != null ? Number(p.price) : null),
    }));
}

// deno-lint-ignore no-explicit-any
const linhaDoImovel = (p: any) =>
  `[${p.id}] ${p.title} | ${p.neighborhood}, ${p.city} | R$ ${p.price?.toLocaleString()} | ${p.bedrooms ?? "-"}q ${p.suites ?? "-"}s ${p.bathrooms ?? "-"}b ${p.parking_spots ?? "-"}v | ${p.area_total ?? "-"}m² | ${p.property_type} | ${(p.amenities || []).slice(0, 6).join(", ")} | custo: ${p.vitrine_cost} créditos`;

type Rankeado =
  | { ok: true; summary: string; recommendations: Array<{ property_id: string; match_score: number; justification: string; broker_user_id?: string }> }
  | { ok: false; status: number; erro: string };

/** Uma chamada ao modelo com saída estruturada. `comCorretor` pede o corretor escolhido. */
async function rankear(geminiKey: string, systemPrompt: string, userPrompt: string, comCorretor: boolean): Promise<Rankeado> {
  const item: Record<string, unknown> = {
    type: "object",
    properties: {
      property_id: { type: "string" },
      match_score: { type: "number", description: "0-100" },
      justification: { type: "string", description: "Por que este imóvel casa (máx. 2 frases)" },
      ...(comCorretor
        ? { broker_user_id: { type: "string", description: "id do corretor da equipe escolhido para a vaga" } }
        : {}),
    },
    required: comCorretor
      ? ["property_id", "match_score", "justification", "broker_user_id"]
      : ["property_id", "match_score", "justification"],
  };

  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${geminiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gemini-2.5-flash",
      // Ranking com critérios explícitos — sem "thinking" a latência cai de
      // ~40-60s para poucos segundos. Subir para "low" se a qualidade cair.
      reasoning_effort: "none",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      tools: [{
        type: "function",
        function: {
          name: "recommend_broker_matches",
          description: "Return top property matches (with free vitrine slots) with score and justification",
          parameters: {
            type: "object",
            properties: {
              summary: { type: "string", description: "Resumo curto (1-2 frases) sobre a leva atual de oportunidades" },
              recommendations: { type: "array", items: item },
            },
            required: ["summary", "recommendations"],
          },
        },
      }],
      tool_choice: { type: "function", function: { name: "recommend_broker_matches" } },
    }),
  });

  if (!response.ok) {
    if (response.status === 429) {
      return { ok: false, status: 429, erro: "Rate limit excedido. Tente novamente em alguns segundos." };
    }
    throw new Error(`AI gateway error: ${response.status}`);
  }

  const aiData = await response.json();
  const toolCall = aiData.choices?.[0]?.message?.tool_calls?.[0];
  if (!toolCall?.function?.arguments) {
    return { ok: true, summary: "Não foi possível gerar matches no momento.", recommendations: [] };
  }
  const parsed = JSON.parse(toolCall.function.arguments);
  return { ok: true, summary: parsed.summary || "", recommendations: parsed.recommendations || [] };
}

// deno-lint-ignore no-explicit-any
const resumoDoImovel = (p: any) => ({
  id: p.id, title: p.title, neighborhood: p.neighborhood, city: p.city,
  price: p.price, bedrooms: p.bedrooms, bathrooms: p.bathrooms,
  area_total: p.area_total, property_type: p.property_type,
});

// ---------------------------------------------------------------------------
// CORRETOR
// ---------------------------------------------------------------------------
async function matchDoCorretor(admin: Cliente, userId: string, geminiKey: string) {
  // Perfil do corretor — precisa estar APROVADO para poder ocupar vaga.
  const { data: brokerProfile } = await admin
    .from("broker_profiles")
    .select("specialty, areas_of_operation, typical_ticket, work_type, years_experience, bio, approval_status")
    .eq("user_id", userId)
    .maybeSingle();

  if (!brokerProfile) {
    return json({
      recommendations: [], escopo: "mercado",
      summary: "Complete seu perfil de corretor (especialidade, áreas de atuação, ticket) para receber matches personalizados.",
    });
  }
  if (brokerProfile.approval_status !== "approved") {
    return json({
      recommendations: [], escopo: "mercado",
      summary: "Seu cadastro está em análise. Após a aprovação, você poderá ocupar vagas na vitrine dos imóveis recomendados.",
    });
  }

  // Item 85: com vínculo ativo, a carteira das imobiliárias dele; sem, o mercado.
  const { data: vinculos } = await admin
    .from("agency_brokers")
    .select("agency_user_id")
    .eq("broker_user_id", userId)
    .eq("status", "active");
  // deno-lint-ignore no-explicit-any
  const agencias = Array.from(new Set(((vinculos || []) as any[]).map((v) => v.agency_user_id).filter(Boolean))) as string[];
  const escopo: EscopoDoMatch = escopoDoCorretor(agencias);

  let carteira: string[] | null = null;
  if (escopo === "carteira") {
    const { data: colegas } = await admin
      .from("agency_brokers")
      .select("broker_user_id")
      .in("agency_user_id", agencias)
      .eq("status", "active");
    // deno-lint-ignore no-explicit-any
    carteira = equipeDaImobiliaria(agencias, [userId, ...((colegas || []) as any[]).map((c) => c.broker_user_id)]);
  }

  // Imóveis onde o corretor JÁ ocupa vaga ativa saem do pool.
  const { data: myslots } = await admin
    .from("property_vitrine_slots")
    .select("property_id")
    .eq("broker_user_id", userId)
    .eq("status", "active");
  // deno-lint-ignore no-explicit-any
  const occupiedByMe = new Set(((myslots || []) as any[]).map((s) => s.property_id));

  const properties = await poolComVaga(admin, carteira, occupiedByMe);
  if (properties.length === 0) {
    return json({
      recommendations: [], escopo,
      summary: escopo === "carteira"
        ? "Nenhum imóvel da carteira da sua imobiliária tem vaga livre na vitrine agora. Novas vagas abrem conforme os imóveis são publicados ou as ocupações expiram."
        : "Nenhum imóvel com vaga livre na vitrine no momento. Volte em breve — novas oportunidades aparecem conforme os imóveis são publicados.",
    });
  }

  const systemPrompt = `Você é a ${BRAND_AI_NAME} — consultora de carteira de corretores de alto padrão da ${BRAND_NAME}.
Sua tarefa: analisar o perfil profissional do corretor e os imóveis COM VAGA LIVRE NA VITRINE, e devolver os melhores matches usando a tool fornecida. São imóveis nos quais o corretor pode ocupar uma vaga na vitrine (gastando créditos) para aparecer aos compradores e receber os contatos.
${escopo === "carteira" ? "Todos os imóveis listados são da carteira da(s) imobiliária(s) em que o corretor atua." : ""}

Critérios de ranking (em ordem de peso):
1. Imóvel localizado em bairro listado em "áreas de atuação" do corretor — peso máximo.
2. Preço do imóvel coerente com o "ticket médio" do corretor.
3. Tipo do imóvel alinhado à "especialidade" do corretor.
4. Imóveis recém-publicados ganham prioridade (oportunidade fresca).

Cada justificativa deve ser concisa, profissional e citar EXPLICITAMENTE o porquê do match (ex.: "Bairro Belvedere está na sua área de atuação e o ticket de R$ 5M está dentro do seu padrão"). Máximo 2 frases por justificativa. Match_score: 0–100, sendo 90+ apenas para casamento quase perfeito.

Retorne NO MÁXIMO os 10 melhores matches (match_score >= 60), do maior para o menor score. Ignore imóveis irrelevantes — é melhor devolver poucos matches fortes do que muitos fracos.`;

  const userPrompt = `PERFIL DO CORRETOR:
- Especialidade: ${brokerProfile.specialty || "(não informado)"}
- Áreas de atuação: ${(brokerProfile.areas_of_operation || []).join(", ") || "(não informado)"}
- Ticket médio: ${brokerProfile.typical_ticket || "(não informado)"}
- Modelo de trabalho: ${brokerProfile.work_type || "(não informado)"}
- Experiência: ${brokerProfile.years_experience || "(não informado)"}
- Bio: ${brokerProfile.bio || "(não informado)"}

IMÓVEIS COM VAGA LIVRE NA VITRINE (custo em créditos para ocupar no fim):
${properties.map(linhaDoImovel).join("\n")}`;

  const r = await rankear(geminiKey, systemPrompt, userPrompt, false);
  if (!r.ok) return json({ error: r.erro }, r.status);

  const recommendations = r.recommendations
    .map((rec) => {
      const prop = properties.find((p) => p.id === rec.property_id);
      if (!prop) return null;
      return {
        property_id: rec.property_id,
        match_score: Math.max(0, Math.min(100, Math.round(rec.match_score))),
        justification: rec.justification,
        vitrine_cost: prop.vitrine_cost,
        free_slots: prop.free_slots,
        property: resumoDoImovel(prop),
      };
    })
    .filter(Boolean);

  return json({ recommendations, summary: r.summary, escopo });
}

// ---------------------------------------------------------------------------
// IMOBILIÁRIA — item 85
// ---------------------------------------------------------------------------
async function matchDaImobiliaria(admin: Cliente, usuario: Cliente, geminiKey: string) {
  // A conta da imobiliária vem do vínculo do usuário logado (founder ou co-admin),
  // nunca de parâmetro do request.
  const { data: idsDaConta } = await usuario.rpc("my_agency_ids");
  const agencyId: string | null = Array.isArray(idsDaConta) && idsDaConta.length > 0 ? idsDaConta[0] : null;
  const vazio = { recommendations: [], equipe: [], escopo: "carteira" as EscopoDoMatch };

  if (!agencyId) {
    return json({ ...vazio, summary: "Esta conta não administra nenhuma imobiliária." });
  }

  const { data: agencia } = await admin
    .from("agency_profiles")
    .select("company_name, approval_status")
    .eq("user_id", agencyId)
    .maybeSingle();
  if (agencia?.approval_status !== "approved") {
    return json({ ...vazio, summary: "Sua imobiliária está em análise. O Match de Imóveis libera após a aprovação do cadastro." });
  }

  const { data: vinculos } = await admin
    .from("agency_brokers")
    .select("broker_user_id")
    .eq("agency_user_id", agencyId)
    .eq("status", "active");
  // deno-lint-ignore no-explicit-any
  const vinculados = ((vinculos || []) as any[]).map((v) => v.broker_user_id).filter(Boolean) as string[];

  // Só corretor APROVADO pode ir para a vitrine — o RPC recusa os outros.
  let equipe: Array<{ user_id: string; full_name: string; specialty: string | null; areas_of_operation: string[] | null; years_experience: string | null }> = [];
  if (vinculados.length > 0) {
    const { data: aprovados } = await admin
      .from("broker_profiles")
      .select("user_id")
      .in("user_id", vinculados)
      .eq("approval_status", "approved");
    // deno-lint-ignore no-explicit-any
    const idsAprovados = ((aprovados || []) as any[]).map((a) => a.user_id);
    if (idsAprovados.length > 0) {
      const { data: cards } = await admin
        .from("broker_vitrine_cards")
        .select("user_id, full_name, specialty, areas_of_operation, years_experience")
        .in("user_id", idsAprovados);
      // deno-lint-ignore no-explicit-any
      equipe = ((cards || []) as any[]).map((c) => ({ ...c, full_name: c.full_name || "Corretor" }));
    }
  }

  if (equipe.length === 0) {
    return json({
      ...vazio,
      summary: "Nenhum corretor aprovado com vínculo ativo na sua equipe. Vincule corretores em Corretores para colocá-los na vitrine.",
    });
  }

  const carteira = equipeDaImobiliaria([agencyId], vinculados);
  const properties = await poolComVaga(admin, carteira, new Set());
  const equipePublica = equipe.map(({ user_id, full_name }) => ({ user_id, full_name }));

  if (properties.length === 0) {
    return json({
      ...vazio, equipe: equipePublica,
      summary: "Nenhum imóvel da sua carteira tem vaga livre na vitrine agora.",
    });
  }

  // Quem já ocupa cada imóvel — um corretor não ocupa duas vagas no mesmo.
  const { data: ocupacoes } = await admin
    .from("property_vitrine_slots")
    .select("property_id, broker_user_id")
    .in("property_id", properties.map((p) => p.id))
    .eq("status", "active");
  const ocupantes = new Map<string, Set<string>>();
  // deno-lint-ignore no-explicit-any
  ((ocupacoes || []) as any[]).forEach((o) => {
    if (!ocupantes.has(o.property_id)) ocupantes.set(o.property_id, new Set());
    ocupantes.get(o.property_id)!.add(o.broker_user_id);
  });

  const systemPrompt = `Você é a ${BRAND_AI_NAME} — consultora de carteira de imobiliárias de alto padrão da ${BRAND_NAME}.
A imobiliária ${agencia?.company_name ?? ""} vai usar os créditos dela para colocar corretores DA EQUIPE na vitrine de imóveis DA PRÓPRIA CARTEIRA. Quem aparece na vitrine recebe o contato dos compradores daquele imóvel.

Sua tarefa: para os imóveis com vaga livre, escolher os que mais valem uma vaga e, para cada um, QUAL corretor da equipe deve ocupá-la.

Critérios (em ordem de peso):
1. Bairro do imóvel dentro das "áreas de atuação" do corretor — peso máximo.
2. Tipo do imóvel alinhado à "especialidade" do corretor.
3. Experiência do corretor compatível com o ticket do imóvel.
4. Imóveis recém-publicados ganham prioridade.

Use SOMENTE ids de corretor da lista EQUIPE. Não repita o mesmo corretor em mais de 3 imóveis — distribua a vitrine pela equipe.
Justificativa: máximo 2 frases, citando o imóvel E o corretor (ex.: "Cobertura no Belvedere, área de atuação da Ana, especialista em alto padrão"). Match_score 0–100, 90+ só para casamento quase perfeito.
Retorne NO MÁXIMO 10 matches (match_score >= 60), do maior para o menor.`;

  const userPrompt = `EQUIPE (corretores aprovados com vínculo ativo):
${equipe.map((c) => `[${c.user_id}] ${c.full_name} | especialidade: ${c.specialty || "(não informado)"} | áreas: ${(c.areas_of_operation || []).join(", ") || "(não informado)"} | experiência: ${c.years_experience || "(não informado)"}`).join("\n")}

IMÓVEIS DA CARTEIRA COM VAGA LIVRE (custo em créditos no fim):
${properties.map(linhaDoImovel).join("\n")}`;

  const r = await rankear(geminiKey, systemPrompt, userPrompt, true);
  if (!r.ok) return json({ error: r.erro }, r.status);

  const nomes = new Map(equipe.map((c) => [c.user_id, c.full_name]));
  const recommendations = r.recommendations
    .map((rec) => {
      const prop = properties.find((p) => p.id === rec.property_id);
      if (!prop) return null;
      // A sugestão do modelo só vale se for da equipe e ainda não estiver ali.
      const corretor = corretorSugeridoValido(rec.broker_user_id, equipe, ocupantes.get(prop.id) ?? []);
      if (!corretor) return null;
      return {
        property_id: rec.property_id,
        match_score: Math.max(0, Math.min(100, Math.round(rec.match_score))),
        justification: rec.justification,
        vitrine_cost: prop.vitrine_cost,
        free_slots: prop.free_slots,
        broker_user_id: corretor,
        broker_name: nomes.get(corretor) ?? "Corretor",
        ocupantes: Array.from(ocupantes.get(prop.id) ?? []),
        property: resumoDoImovel(prop),
      };
    })
    .filter(Boolean);

  return json({ recommendations, summary: r.summary, escopo: "carteira", equipe: equipePublica });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Missing authorization");

    // Item 85: o corpo diz com qual perfil a pessoa está atuando. A mesma conta
    // pode ser corretor e administrar uma imobiliária — é o perfil ATIVO no
    // painel que decide, e o servidor valida que ela de fato é aquilo.
    const body = await req.json().catch(() => ({}));
    const perfil = perfilDoMatch(body?.perfil);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiKey) {
      return json({ recommendations: [], summary: `${BRAND_AI_NAME} temporariamente indisponível.` }, 503);
    }

    const userClient = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) throw new Error("Unauthorized");

    const adminClient = createClient(supabaseUrl, serviceKey);

    return perfil === "agency"
      ? await matchDaImobiliaria(adminClient, userClient, geminiKey)
      : await matchDoCorretor(adminClient, user.id, geminiKey);
  } catch (e) {
    console.error("recommend-broker-matches error:", e);
    return json({ error: e instanceof Error ? e.message : "Unknown error" }, 500);
  }
});
