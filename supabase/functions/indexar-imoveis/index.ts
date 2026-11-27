// indexar-imoveis: cria e atualiza o índice semântico da carteira (busca da Gabi IA).
//
// Para cada imóvel publicado monta um texto (tipo, finalidade, bairro, condomínio,
// medidas, preço, diferenciais, título e descrição), calcula o hash e, quando o
// texto mudou ou o imóvel ainda não tem vetor, pede o embedding à OpenAI
// (text-embedding-3-small, 256 dimensões) e grava em property_search_index.
// Rodar de novo só refaz o que mudou. Sem OPENAI_API_KEY, não faz nada.
//
// Quem pode chamar: rotina (x-cron-secret), outra função (service role) ou a
// administração da MAFUZ logada. Corpo opcional: { "limite": 600 }.
import { identificar, negar } from "../_shared/acesso.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const MODELO = "text-embedding-3-small";
const DIM = 256;
const LOTE_EMBED = 100;

type Imovel = {
  id: string; title: string | null; description: string | null; property_type: string | null; listing_type: string | null;
  neighborhood: string | null; city: string | null; condo_name: string | null; price: number | null; bedrooms: number | null;
  suites: number | null; parking_spots: number | null; area_total: number | null; area_built: number | null; amenities: string[] | null;
};

const TIPO: Record<string, string> = {
  house: "casa", apartment: "apartamento", cobertura: "cobertura", penthouse: "cobertura", mansao: "mansão", studio: "studio",
  land: "lote", lote_condominio: "lote em condomínio", commercial: "imóvel comercial", sala: "sala comercial", rural: "imóvel rural",
};

/** Texto que representa o imóvel para a busca semântica. Exportado para teste. */
export function textoDoImovel(p: Imovel): string {
  const fin = p.listing_type === "rent" || p.listing_type === "season" ? "para alugar" : "à venda";
  const medidas = [
    p.bedrooms ? `${p.bedrooms} quartos` : "", p.suites ? `${p.suites} suítes` : "", p.parking_spots ? `${p.parking_spots} vagas` : "",
    p.area_built ? `${Math.round(p.area_built)} m² construídos` : "", p.area_total && p.area_total !== p.area_built ? `${Math.round(p.area_total)} m² de terreno` : "",
  ].filter(Boolean).join(", ");
  const preco = p.price ? `R$ ${Math.round(p.price).toLocaleString("pt-BR")}` : "";
  const desc = String(p.description || "").replace(/\s+/g, " ").trim().slice(0, 1400);
  return [
    `${TIPO[p.property_type || ""] || "imóvel"} ${fin} em ${[p.neighborhood, p.city].filter(Boolean).join(", ")}`,
    p.condo_name ? `condomínio ${p.condo_name}` : "",
    medidas, preco,
    (p.amenities || []).length ? `diferenciais: ${(p.amenities || []).join(", ")}` : "",
    p.title || "", desc,
  ].filter(Boolean).join(". ");
}

async function sha1(t: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 20);
}

async function embeddings(textos: string[], chave: string): Promise<number[][]> {
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const r = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODELO, input: textos, dimensions: DIM }),
    });
    if (r.ok) {
      const j = await r.json();
      return (j.data as { index: number; embedding: number[] }[]).sort((a, b) => a.index - b.index).map((d) => d.embedding);
    }
    if (r.status !== 429 && r.status < 500) throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 200)}`);
    await new Promise((ok) => setTimeout(ok, 1500 * tentativa));
  }
  throw new Error("OpenAI indisponível");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const t0 = Date.now();
  const acesso = await identificar(req);
  if (!acesso.ok) return negar(acesso.status, acesso.erro, cors);
  if (acesso.via === "usuario" && !acesso.mafuzAdmin) return negar(403, "sem_permissao", cors);

  const chave = Deno.env.get("OPENAI_API_KEY");
  if (!chave) return Response.json({ ok: false, erro: "OPENAI_API_KEY não configurada" }, { status: 503, headers: cors });
  const corpo = await req.json().catch(() => ({}));
  const limite = Math.min(Math.max(Number(corpo.limite) || 600, 1), 3000);
  const db = acesso.admin;

  try {
    // Carteira publicada inteira (em páginas de 1.000) e os hashes já indexados.
    const imoveis: Imovel[] = [];
    for (let de = 0; de < 20000; de += 1000) {
      const { data, error } = await db
        .from("properties")
        .select("id,title,description,property_type,listing_type,neighborhood,city,condo_name,price,bedrooms,suites,parking_spots,area_total,area_built,amenities")
        .eq("status", "published")
        .order("id")
        .range(de, de + 999);
      if (error) throw new Error(`properties: ${error.message}`);
      imoveis.push(...((data || []) as Imovel[]));
      if (!data || data.length < 1000) break;
    }
    const hashes = new Map<string, string>();
    for (let de = 0; de < 20000; de += 1000) {
      const { data, error } = await db.from("property_search_index").select("property_id,conteudo_hash").order("property_id").range(de, de + 999);
      if (error) throw new Error(`property_search_index: ${error.message}`);
      for (const r of data || []) hashes.set(r.property_id as string, r.conteudo_hash as string);
      if (!data || data.length < 1000) break;
    }

    const pendentes: { id: string; texto: string; hash: string }[] = [];
    for (const p of imoveis) {
      const texto = textoDoImovel(p);
      const hash = await sha1(texto);
      if (hashes.get(p.id) !== hash) pendentes.push({ id: p.id, texto, hash });
    }
    const agora = pendentes.slice(0, limite);

    let gravados = 0;
    for (let i = 0; i < agora.length; i += LOTE_EMBED) {
      const lote = agora.slice(i, i + LOTE_EMBED);
      const vetores = await embeddings(lote.map((x) => x.texto), chave);
      const linhas = lote.map((x, k) => ({
        property_id: x.id,
        conteudo: x.texto.slice(0, 4000),
        conteudo_hash: x.hash,
        embedding: `[${vetores[k].map((v) => v.toFixed(6)).join(",")}]`,
        modelo: MODELO,
        atualizado_em: new Date().toISOString(),
      }));
      const { error } = await db.from("property_search_index").upsert(linhas, { onConflict: "property_id" });
      if (error) throw new Error(`gravar índice: ${error.message}`);
      gravados += linhas.length;
    }

    return Response.json(
      { ok: true, publicados: imoveis.length, pendentes: pendentes.length, indexados_agora: gravados, faltam: pendentes.length - gravados, duracao_ms: Date.now() - t0 },
      { headers: cors },
    );
  } catch (e) {
    return Response.json({ ok: false, erro: (e as Error).message }, { status: 500, headers: cors });
  }
});
