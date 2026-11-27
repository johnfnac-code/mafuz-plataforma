/**
 * Sitemap das páginas de imóvel (/sitemap-imoveis.xml).
 *
 * O sitemap fixo (gerado no build) lista só as páginas institucionais. Este lista
 * a ficha de cada imóvel publicado, para o Google indexar a carteira inteira no
 * domínio principal (mafuzimoveisdeluxo.com). Lê só dados públicos, com a chave
 * pública do site, e fica em cache por 1 hora na CDN da Netlify.
 */

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://gdkzyhvqyqucnbwtsryg.supabase.co").replace(/\/$/, "");
const SUPABASE_ANON =
  process.env.SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdka3p5aHZxeXF1Y25id3RzcnlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTQ2MDIsImV4cCI6MjA5NDE5MDYwMn0.RzOavqQyG_oKKZHDX7VovXMxkPNuyNEjkB_5dAVpTQg";
const SITE = (process.env.SITE_URL || "https://mafuzimoveisdeluxo.com").replace(/\/$/, "");
const MAX = 20000;
const LOTE = 1000;

export const escaparXml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c] as string);

export function montarSitemap(site: string, imoveis: Array<{ id: string; updated_at?: string | null }>) {
  const linhas = imoveis.map((p) => {
    const data = p.updated_at ? new Date(p.updated_at) : null;
    const lastmod = data && !Number.isNaN(data.getTime()) ? `\n    <lastmod>${data.toISOString().slice(0, 10)}</lastmod>` : "";
    return `  <url>\n    <loc>${escaparXml(`${site}/imovel/${p.id}`)}</loc>${lastmod}\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${linhas.join("\n")}\n</urlset>\n`;
}

export default async () => {
  const imoveis: Array<{ id: string; updated_at: string | null }> = [];
  try {
    for (let de = 0; de < MAX; de += LOTE) {
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/properties?select=id,updated_at&status=eq.published&order=updated_at.desc`,
        {
          headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}`, Range: `${de}-${de + LOTE - 1}`, "Range-Unit": "items" },
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!r.ok) break;
      const lote = (await r.json()) as Array<{ id: string; updated_at: string | null }>;
      imoveis.push(...lote);
      if (lote.length < LOTE) break;
    }
  } catch {
    // Banco fora do ar: devolve o que conseguiu (ou um sitemap vazio, que é válido).
  }
  return new Response(montarSitemap(SITE, imoveis), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Netlify-CDN-Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    },
  });
};
