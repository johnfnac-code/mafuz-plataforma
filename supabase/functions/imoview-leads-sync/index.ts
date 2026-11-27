// imoview-leads-sync: pulls Atendimento/App_RetornarAtendimentos from Imoview
// and UPSERTs each entry into public.agency_leads (source='imoview') so leads
// flow into the CRM Kanban (AgencyLeadsKanban) in near-real-time.
//
// Deduplication: the (external_source, external_id) unique index added in
// migration 20260513050000 makes UPSERT idempotent. Subsequent cron runs only
// update changed rows.
//
// Owner: agency_user_id falls back to mafuz_main_agency_id() (config-driven).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { identificar, negar } from "../_shared/acesso.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const IMOVIEW_BASE = "https://api.imoview.com.br";
const SOURCE = "imoview";
const PAGE_SIZE = 20; // Imoview hard cap

// Termômetro Imoview → priority no agency_leads
const mapPriority = (termometro?: string): string => {
  const t = (termometro ?? "").toLowerCase();
  if (t.includes("quente")) return "high";
  if (t.includes("morno")) return "medium";
  if (t.includes("frio")) return "low";
  return "medium";
};

// Situação Imoview → stage canônico do Kanban. Os stages do app são:
// new, contacted, visit_scheduled, visit_done, negotiation, documentation, won, lost
// (vide STAGES em src/components/dashboard/AgencyLeadsKanban.tsx)
const mapStage = (situacao?: string, leadqualificado?: boolean): string => {
  const e = (situacao ?? "").toLowerCase();
  if (e.includes("perd") || e.includes("descart") || e.includes("cancel")) return "lost";
  if (e.includes("fechad") || e.includes("ganho") || e.includes("conclu") || e.includes("vendid")) return "won";
  if (e.includes("documenta")) return "documentation";
  if (e.includes("proposta") || e.includes("negoci")) return "negotiation";
  if (e.includes("visita realizada") || e.includes("realizada")) return "visit_done";
  if (e.includes("visita") || e.includes("agend")) return "visit_scheduled";
  // "qualificado" não tem stage próprio no kanban — vai pra contacted (mais maduro que new)
  if (e.includes("qualific") || leadqualificado === true) return "contacted";
  if (e.includes("em atendimento") || e.includes("contat") || e.includes("retorno")) return "contacted";
  return "new";
};

const ORDEM_ETAPAS = ["new", "contacted", "visit_scheduled", "visit_done", "negotiation", "documentation", "won"];

const pickStr = (...candidates: unknown[]): string | undefined => {
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c.trim();
  }
  return undefined;
};

// Corretor responsável no Imoview: pode vir como texto ou objeto { nome, email }.
const corretorDoAtendimento = (it: Record<string, unknown>) => {
  const c = it.corretor ?? it.corretorresponsavel ?? it.usuario;
  const obj = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
  const nome = pickStr(typeof c === "string" ? c : undefined, obj.nome, it.nomecorretor, it.corretornome);
  const email = pickStr(obj.email, it.emailcorretor, it.corretoremail);
  const unidade = pickStr(it.unidadenome, it.nomeunidade, typeof it.unidade === "string" ? it.unidade : undefined);
  return {
    external_broker_name: nome ?? null,
    external_broker_email: email ? email.toLowerCase() : null,
    external_unit: unidade ?? null,
  };
};

// Data em que o atendimento entrou no Imoview ("13/05/2026 11:58").
const CAMPOS_ENTRADA = ["datahoraentradalead", "datahorainclusao", "datahoracadastro", "datacadastro", "datacriacao", "datainclusao", "datahorainicio", "datainicio"];
const dataEntrada = (it: Record<string, unknown>): string | null => {
  for (const k of CAMPOS_ENTRADA) {
    const s = it[k];
    if (typeof s !== "string") continue;
    const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/) ?? s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) continue;
    const iso = m[0].includes("/")
      ? `${m[3]}-${m[2]}-${m[1]}T${m[4] ?? "00"}:${m[5] ?? "00"}:00-03:00`
      : `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? "00"}:${m[5] ?? "00"}:00-03:00`;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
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

    // Rotina agendada, outra função ou administração da MAFUZ. Nunca só a chave pública.
    const acesso = await identificar(req);
    if (!acesso.ok) return negar(acesso.status, acesso.erro, corsHeaders);
    if (acesso.via === "usuario" && !acesso.mafuzAdmin) return negar(403, "sem_permissao", corsHeaders);

    const body = await req.json().catch(() => ({}));
    const action: string = body.action || "sync";
    // Limite por execução. Defaut 200 (10 pages) — leads cadastrados/atualizados
    // recentes ficam no topo da listagem upstream, então puxar os 200 mais recentes
    // a cada 10min cobre a inflow esperada com folga.
    const limit: number = Math.min(Number(body.limit ?? 200), 2000);
    // start_page permite backfill em chunks. Default 1 (top da listagem).
    // Útil quando upstream tem cap por sessão (~1000 itens) e precisamos
    // continuar de onde parou: { start_page: 51 } pula as primeiras 50 pages.
    const startPage: number = Math.max(1, Number(body.start_page ?? 1));
    const triggeredBy: string = acesso.via === "usuario" ? "manual" : String(body.triggered_by || "cron").slice(0, 40);

    if (action !== "sync") {
      return new Response(JSON.stringify({ error: "unknown action", action }), {
        status: 400,
        headers: { "content-type": "application/json", ...corsHeaders },
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Resolve owner do CRM via RPC (cai no MAFUZ canonical)
    const { data: ownerId, error: ownerErr } = await supabase.rpc("mafuz_main_agency_id");
    if (ownerErr || !ownerId) throw new Error(`mafuz_main_agency_id() falhou: ${ownerErr?.message ?? "no id"}`);

    // Pagina upstream em chunks de 20
    const items: Record<string, unknown>[] = [];
    let page = 1;
    let totalReported = 0;
    let pagesFetched = 0;
    const maxPages = Math.ceil(limit / PAGE_SIZE);
    // Imoview Atendimento/RetornarAtendimentos: `finalidade` é parâmetro int não-nullable
    // (enum: 1=Aluguel, 2=Venda). Como queremos AMBOS, fazemos 2 séries de paginação,
    // uma por finalidade, e concatenamos.
    const FINALIDADES: Array<{ codigo: 1 | 2; label: "aluguel" | "venda" }> = [
      { codigo: 2, label: "venda" },   // venda primeiro (volume maior em MAFUZ)
      { codigo: 1, label: "aluguel" },
    ];

    const fetchPage = async (finalidade: 1 | 2, pageN: number): Promise<Response> => {
      const params = new URLSearchParams();
      params.set("numeroPagina", String(pageN));
      params.set("numeroRegistros", String(PAGE_SIZE));
      params.set("finalidade", String(finalidade));
      const url = `${IMOVIEW_BASE}/Atendimento/RetornarAtendimentos?${params.toString()}`;
      return fetch(url, {
        method: "GET",
        headers: { chave: IMOVIEW_API_KEY, accept: "application/json" },
      });
    };

    // from_end: começa pelas últimas páginas de cada finalidade (a listagem do
    // Imoview pode trazer os atendimentos mais novos no fim).
    const fromEnd = body.from_end === true;
    let totalPagesAcrossFinalidades = 0;
    for (const fin of FINALIDADES) {
      let pageF = startPage;
      // Cada finalidade tem o próprio orçamento: antes, a venda enchia o limite e a locação nunca era lida.
      const inicioFin = items.length;
      if (fromEnd) {
        const r0 = await fetchPage(fin.codigo, 1);
        if (r0.ok) {
          const p0 = await r0.json().catch(() => ({}));
          const paginas = Math.ceil(Number(p0?.quantidade ?? 0) / PAGE_SIZE);
          pageF = Math.max(1, paginas - maxPages + 1);
        }
      }
      while (totalPagesAcrossFinalidades < maxPages * 2) { // 2x pq são 2 finalidades
        const r = await fetchPage(fin.codigo, pageF);
        if (!r.ok) {
          // Se finalidade=1 (aluguel) falhar com 404 ou similar, tolera (talvez não haja aluguéis)
          if (fin.codigo === 1) break;
          throw new Error(`Imoview ${r.status} (${fin.label} p${pageF}): ${(await r.text()).slice(0, 200)}`);
        }
        const payload = await r.json();
        const lista: Record<string, unknown>[] = Array.isArray(payload?.lista) ? payload.lista : [];
        totalReported = Math.max(totalReported, Number(payload?.quantidade ?? 0));
        items.push(...lista);
        totalPagesAcrossFinalidades++;
        pagesFetched++;
        if (lista.length < PAGE_SIZE) break;
        if (items.length - inicioFin >= limit) break;
        pageF++;
      }
    }
    page = pagesFetched; // mantém compat com log abaixo
    if (items.length > limit * 2) items.length = limit * 2;

    let inserted = 0, updated = 0;
    const errors: string[] = [];
    let semColunasNovas = false;
    const limpar = <T extends Record<string, unknown>>(r: T) => {
      const { external_broker_name: _a, external_broker_email: _b, external_unit: _c, ...resto } = r;
      return resto;
    };

    // Converte "13/05/2026 11:58" → ISO 8601 (timestamp DB)
    const parseImoviewDate = (s?: string): string | null => {
      if (!s || typeof s !== "string") return null;
      const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
      if (!m) return null;
      const [, dd, mm, yyyy, hh = "00", mi = "00"] = m;
      const iso = `${yyyy}-${mm}-${dd}T${hh}:${mi}:00-03:00`;
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    };

    for (const it of items) {
      try {
        const codigo = String(it.codigo ?? "");
        if (!codigo) { errors.push("sem codigo"); continue; }

        // Dados do lead vêm em it.lead.{nome,email,telefone1,telefone2}
        const lead = (it.lead ?? {}) as Record<string, unknown>;
        const perfil = (it.perfil ?? {}) as Record<string, unknown>;
        const name = pickStr(lead.nome);
        const phone = pickStr(lead.telefone1, lead.telefone2);
        const email = pickStr(lead.email);

        if (!name && !phone) { errors.push(`${codigo}: sem name/phone`); continue; }

        const valorde = Number(perfil.valorde) || 0;
        const valorate = Number(perfil.valorate) || 0;
        const budgetRange = (valorde > 0 || valorate > 0)
          ? `${valorde > 0 ? `R$ ${valorde.toLocaleString("pt-BR")}` : "—"} a ${valorate > 0 ? `R$ ${valorate.toLocaleString("pt-BR")}` : "—"}`
          : null;

        const tipos = (perfil.tiposimoveis as Array<{ nome?: string }> | undefined)?.map(t => t?.nome).filter(Boolean).join(", ");
        const bairros = (perfil.bairros as Array<{ nome?: string }> | undefined)?.map(b => b?.nome).filter(Boolean).join(", ");
        const interest = pickStr(tipos, it.finalidade as string | undefined);
        const propertyInterest = pickStr(bairros);

        const row = {
          agency_user_id: ownerId,
          external_source: SOURCE,
          external_id: codigo,
          name: name ?? "(sem nome)",
          phone: phone ?? "",
          email: email ?? null,
          source: SOURCE,
          stage: mapStage(it.situacao as string | undefined, it.leadqualificado as boolean | undefined),
          priority: mapPriority(it.termometro as string | undefined),
          interest: interest ?? null,
          property_interest: propertyInterest ?? null,
          budget_range: budgetRange,
          notes: [
            it.funil ? `Funil: ${it.funil}` : null,
            it.situacao ? `Situação: ${it.situacao}` : null,
            it.midia ? `Mídia: ${it.midia}` : null,
            it.tipo ? `Tipo: ${it.tipo}` : null,
            it.corretor ? `Corretor: ${it.corretor}` : null,
            it.unidadenome ? `Unidade: ${it.unidadenome}` : null,
            it.utm ? `UTM: ${it.utm}` : null,
          ].filter(Boolean).join(" · ") || null,
          last_contact_at: parseImoviewDate(it.datahoraultimainteracao as string | undefined),
          // Corretor e unidade do Imoview: o banco liga ao corretor da equipe e avisa
          // a administração (migração 20261127120000).
          ...corretorDoAtendimento(it),
        };
        // Data real de entrada no Imoview (lead antigo não vira aviso de "lead novo").
        const entrada = dataEntrada(it);

        // UPSERT por (external_source, external_id) — idempotente.
        const { data: existing } = await supabase
          .from("agency_leads")
          .select("id, stage")
          .eq("external_source", SOURCE).eq("external_id", codigo)
          .maybeSingle();

        if (existing?.id) {
          // A etapa é do painel depois que o lead entra: o Imoview só a faz avançar
          // (antes, cada sincronização desfazia o que o corretor moveu no Pipeline).
          const { stage: etapaImoview, ...semEtapa } = row;
          const atual = String(existing.stage ?? "new");
          const avanca = etapaImoview === "lost"
            ? !["lost", "won"].includes(atual)
            : ORDEM_ETAPAS.indexOf(etapaImoview) > ORDEM_ETAPAS.indexOf(atual);
          const patch = avanca ? { ...semEtapa, stage: etapaImoview } : semEtapa;
          const { error } = await supabase.from("agency_leads").update(semColunasNovas ? limpar(patch) : patch).eq("id", existing.id);
          if (error) { errors.push(`upd ${codigo}: ${error.message}`); continue; }
          updated++;
        } else {
          const novo = entrada ? { ...row, created_at: entrada } : row;
          let { error } = await supabase.from("agency_leads").insert(semColunasNovas ? limpar(novo) : novo);
          if (error && /external_broker|external_unit|column/i.test(error.message) && !semColunasNovas) {
            semColunasNovas = true; // banco ainda sem a migração 2.11
            ({ error } = await supabase.from("agency_leads").insert(limpar(novo)));
          }
          if (error) { errors.push(`ins ${codigo}: ${error.message}`); continue; }
          inserted++;
        }
      } catch (e) {
        errors.push(`item err: ${(e as Error).message}`);
      }
    }

    const duration_ms = Date.now() - t0;

    // Log no sync_logs (reusando — endpoint distingue)
    await supabase.from("imoview_sync_logs").insert({
      endpoint: "Atendimento/(Retornar|App_Retornar)Atendimentos",
      received: items.length,
      inserted,
      updated,
      image_rows: 0,
      duration_ms,
      errors: errors.length ? errors.slice(0, 50) : null,
      triggered_by: triggeredBy,
    });

    return new Response(JSON.stringify({
      ok: true,
      received: items.length,
      inserted,
      updated,
      errors: errors.slice(0, 20),
      duration_ms,
      triggered_by: triggeredBy,
    }), { headers: { "content-type": "application/json", ...corsHeaders } });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: (e as Error).message }), {
      status: 500,
      headers: { "content-type": "application/json", ...corsHeaders },
    });
  }
});
