// Real Imoview integration — verified against https://api.imoview.com.br/help
// Endpoint: GET /Imovel/RetornarImoveisDisponiveis (header `chave: <API_KEY>`)
// Each item already includes a `fotos[]` array with `url`/`urlm`/`urlp`.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { identificar, negar } from "../_shared/acesso.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const IMOVIEW_BASE = "https://api.imoview.com.br";
const SOURCE = "imoview";

// "R$ 6.900.000,00" -> 6900000  |  "274,67" -> 274.67
const parseBR = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/[R$\s.]/g, "").replace(",", ".");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};

const mapType = (tipo?: string): string => {
  const t = (tipo || "").toLowerCase();
  if (t.includes("casa")) return "house";
  if (t.includes("cobertura")) return "penthouse";
  if (t.includes("apart")) return "apartment";
  if (t.includes("terreno") || t.includes("lote")) return "land";
  if (t.includes("comercial") || t.includes("sala") || t.includes("loja")) return "commercial";
  if (t.includes("rural") || t.includes("fazenda") || t.includes("sítio") || t.includes("sitio")) return "rural";
  return "apartment";
};

const collectAmenities = (item: Record<string, unknown>): string[] => {
  const map: Record<string, string> = {
    piscina: "Piscina", academia: "Academia", churrasqueira: "Churrasqueira",
    sauna: "Sauna", playground: "Playground", salaofestas: "Salão de festas",
    salaojogos: "Salão de jogos", quadraesportiva: "Quadra Poliesportiva",
    quadratenis: "Quadra de Tênis", espacogourmet: "Espaço Gourmet",
    homecinema: "Home Cinema", hidromassagem: "Hidromassagem",
    salamassagem: "Sala de Massagem", varandagourmet: "Varanda Gourmet",
    lareira: "Lareira", jardim: "Jardim", quintal: "Quintal",
    portaria24horas: "Portaria 24h", seguranca24horas: "Segurança 24h",
    interfone: "Interfone", portaoeletronico: "Portão Eletrônico",
    aguaindividual: "Água individual", gascanalizado: "Gás canalizado",
    wifi: "Wi-Fi", arcondicionado: "Ar Condicionado",
    aquecedorgas: "Aquecedor a gás", aquecedoreletrico: "Aquecedor elétrico",
    aquecedorsolar: "Aquecedor solar", closet: "Closet",
    armariocozinha: "Armário cozinha", armariobanheiro: "Armário banheiro",
    armarioquarto: "Armário quarto", lavabo: "Lavabo", dce: "DCE",
    escritorio: "Escritório", areaservico: "Área de serviço",
    vistamontanha: "Vista para montanha", vistamar: "Vista para o mar",
    vistalago: "Vista para lago", permiteanimais: "Aceita pets",
  };
  return Object.entries(map).filter(([k]) => item[k] === true).map(([, v]) => v);
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const t0 = Date.now();
  try {
    const IMOVIEW_API_KEY = Deno.env.get("IMOVIEW_API_KEY");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!IMOVIEW_API_KEY) throw new Error("IMOVIEW_API_KEY não configurada");
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error("Supabase env ausente");

    // Quem pode sincronizar: rotina agendada (x-cron-secret), outra função
    // (service role) ou administração da MAFUZ logada. A chave pública sozinha
    // não basta. Os imóveis SEMPRE ficam com a imobiliária MAFUZ, nunca com
    // quem disparou a sincronização.
    const acesso = await identificar(req);
    if (!acesso.ok) return negar(acesso.status, acesso.erro, corsHeaders);
    if (acesso.via === "usuario" && !acesso.mafuzAdmin) return negar(403, "sem_permissao", corsHeaders);

    const body = await req.json().catch(() => ({}));
    const action: string = body.action || "sync";
    // Imoview API hard-caps page size at 20. We paginate internally up to `limit`.
    // 500 keeps the run under the edge function timeout (~25 pages × ~250ms upstream + DB writes).
    const limit: number = Math.min(Math.max(1, Number(body.limit ?? 100) || 100), 500);
    const startPage: number = Math.max(1, Number(body.start_page ?? 1) || 1);
    const triggeredBy: string = acesso.via === "usuario" ? "manual" : String(body.triggered_by || "cron").slice(0, 40);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: mainAgency } = await supabase.rpc("mafuz_main_agency_id");
    const userId: string | null = (mainAgency as string | null) ?? null;

    // ── TEST connection ──
    if (action === "test") {
      const r = await fetch(`${IMOVIEW_BASE}/Imovel/RetornarImoveisDisponiveis`, {
        method: "POST",
        headers: { chave: IMOVIEW_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ numeroPagina: 1, numeroRegistros: 1 }),
      });
      const json = await r.json().catch(() => ({}));
      const ok = r.ok && typeof json?.quantidade === "number";
      return new Response(JSON.stringify({
        ok, endpoint: "/Imovel/RetornarImoveisDisponiveis",
        total: json?.quantidade ?? 0,
        sample: json?.lista?.[0]?.titulo ?? null,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: ok ? 200 : 502 });
    }

    // ── SYNC ──
    // Imoview limits 20 per page. Loop pages until we have `limit` items or run out.
    const PAGE_SIZE = 20;
    const items: Record<string, unknown>[] = [];
    let totalReported = 0;
    let pagesFetched = 0;
    let page = startPage;

    while (items.length < limit) {
      const r = await fetch(`${IMOVIEW_BASE}/Imovel/RetornarImoveisDisponiveis`, {
        method: "POST",
        headers: { chave: IMOVIEW_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ numeroPagina: page, numeroRegistros: PAGE_SIZE }),
      });
      if (!r.ok) throw new Error(`Imoview ${r.status} (page ${page}): ${(await r.text()).slice(0, 200)}`);
      const payload = await r.json();
      const lista: Record<string, unknown>[] = Array.isArray(payload?.lista) ? payload.lista : [];
      totalReported = Number(payload?.quantidade ?? totalReported);
      items.push(...lista);
      pagesFetched++;
      if (lista.length < PAGE_SIZE) break;                            // exhausted upstream
      if (totalReported > 0 && items.length >= totalReported) break;  // got everything reported
      page++;
    }
    // Trim to requested limit
    if (items.length > limit) items.length = limit;

    let inserted = 0, updated = 0, imageRows = 0;
    const errors: string[] = [];

    for (const it of items) {
      try {
        const codigo = String(it.codigo ?? "");
        if (!codigo) continue;

        const price = parseBR(it.valor) ?? 0;
        const row = {
          user_id: userId,
          external_id: codigo,
          external_source: SOURCE,
          title: (it.titulo as string) || `Imóvel ${codigo}`,
          description: (it.descricao as string) ?? null,
          property_type: mapType(it.tipo as string),
          price,
          city: ((it.cidade as string) || "Nova Lima").trim(),
          neighborhood: ((it.bairro as string) || "Não informado").trim(),
          address: [it.endereco, it.numero].filter(Boolean).join(", ") || null,
          // CEP e nome do condomínio são gold para geocoding (CEP → precisão de
          // quadra; condomínio nomeado → POI no Google Maps, geralmente cravando
          // ROOFTOP). Antes ambos eram descartados — só vínhamos com `endereco`
          // sem número, o que fazia o Google cair em APPROXIMATE (centroide de
          // bairro) e empilhar pins.
          cep: ((it.cep as string) || "").trim() || null,
          condo_name: ((it.nomecondominio as string) || "").trim() || null,
          bedrooms: Number(it.numeroquartos) || 0,
          suites: Number(it.numerosuites) || 0,
          bathrooms: Number(it.numerobanhos) || 0,
          parking_spots: Number(it.numerovagas) || 0,
          area_total: parseBR(it.arealote) ?? parseBR(it.areainterna) ?? 0,
          area_built: parseBR(it.areainterna) ?? 0,
          year_built: Number(it.anoconstrucao) || null,
          condominium_fee: parseBR(it.valorcondominio),
          iptu: parseBR(it.valoriptu),
          amenities: collectAmenities(it),
          status: "published",
          published_at: new Date().toISOString(),
        };

        // Upsert by (external_source, external_id)
        const { data: existing } = await supabase
          .from("properties")
          .select("id")
          .eq("external_source", SOURCE).eq("external_id", codigo)
          .maybeSingle();

        let propertyId: string;
        if (existing?.id) {
          const { error } = await supabase.from("properties").update(row).eq("id", existing.id);
          if (error) { errors.push(`upd ${codigo}: ${error.message}`); continue; }
          propertyId = existing.id;
          updated++;
        } else {
          if (!userId) { errors.push(`skip ${codigo}: no user`); continue; }
          const { data: created, error } = await supabase
            .from("properties").insert(row).select("id").single();
          if (error) { errors.push(`ins ${codigo}: ${error.message}`); continue; }
          propertyId = created.id;
          inserted++;
        }

        // Photos — replace set
        const fotos = Array.isArray(it.fotos) ? (it.fotos as Array<Record<string, unknown>>) : [];
        if (fotos.length) {
          await supabase.from("property_images").delete().eq("property_id", propertyId);
          const imgRows = fotos.slice(0, 40).map((p, i) => ({
            property_id: propertyId,
            user_id: userId,
            file_url: (p.url as string) || (p.urlm as string) || (p.urlp as string) || "",
            sort_order: i,
            is_cover: i === 0,
            label: (p.descricao as string) || (i === 0 ? "Capa" : `Foto ${i + 1}`),
            external_id: `${codigo}-${i}`,
          })).filter(r => r.file_url);
          if (imgRows.length) {
            const { error: iErr } = await supabase.from("property_images").insert(imgRows);
            if (iErr) errors.push(`img ${codigo}: ${iErr.message}`);
            else imageRows += imgRows.length;
          }
        }
      } catch (e) {
        errors.push((e as Error)?.message || String(e));
      }
    }

    const duration = Date.now() - t0;
    const log = {
      user_id: userId, triggered_by: triggeredBy,
      received: items.length, inserted, updated, image_rows: imageRows,
      errors: errors.slice(0, 20), endpoint: "/Imovel/RetornarImoveisDisponiveis",
      duration_ms: duration,
    };
    // `total` (tamanho da carteira no Imoview) guia o rodízio que percorre a carteira inteira.
    const { error: logErr } = await supabase.from("imoview_sync_logs").insert({ ...log, total: totalReported || null });
    if (logErr) await supabase.from("imoview_sync_logs").insert(log);

    return new Response(JSON.stringify({
      ok: true, endpoint: "/Imovel/RetornarImoveisDisponiveis",
      total: totalReported || items.length,
      received: items.length, pages_fetched: pagesFetched, start_page: startPage,
      inserted, updated, imageRows,
      duration_ms: duration, errors: errors.slice(0, 5),
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: (err as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
