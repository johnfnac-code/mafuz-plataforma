/**
 * Ligações do Studio (WS Studio trazido da Windoor) com a MAFUZ.
 *
 *  - catálogo: imóveis da MAFUZ com fotos (a imobiliária inteira, não só os
 *    do usuário: na MAFUZ quem usa o Studio é a equipe);
 *  - imagem: o mesmo aprimoramento do Studio de fotos (servidor da Gabi,
 *    OpenAI Images). A foto original nunca é alterada;
 *  - publicar no anúncio: a versão nova substitui a foto no site e a troca
 *    fica no manifesto do Studio, para sobreviver à sincronização do Imoview.
 *  - vídeo, tour 360 e tour 3D: a geração entra com a integração Higgsfield.
 */
import { supabase } from "@/integrations/supabase/client";
import { mapDbRowToProperty, type PropertyImageRow, type PropertyRow } from "@/lib/dbProperty";
import { chamarPainel } from "@/lib/gabiApi";
import { gravarManifestoStudio } from "@/lib/studioManifesto";
import type { Property } from "@/data/properties";

export const fetchMyStudioProperties = async (_userId: string): Promise<Property[]> => {
  const { data, error } = await supabase
    .from("properties")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(120);
  if (error) throw error;
  const rows = (data as unknown as PropertyRow[]) ?? [];
  if (rows.length === 0) return [];
  const { data: imgs } = await supabase
    .from("property_images")
    .select("id, property_id, file_url, is_cover, sort_order, label")
    .in("property_id", rows.map((r) => r.id as string));
  const porImovel: Record<string, PropertyImageRow[]> = {};
  for (const img of (imgs as PropertyImageRow[] | null) ?? []) (porImovel[img.property_id] ??= []).push(img);
  return rows.map((r) => mapDbRowToProperty(r, porImovel[r.id as string] ?? [])).filter((p) => p.images.length > 0);
};

/* Foto enviada agora (blob:) ou capturada vira data URL em JPEG, até 2048 px. */
const paraDataUrl = async (src: string): Promise<string> => {
  if (src.startsWith("data:") || /^https?:/.test(src)) return src;
  const img = new Image();
  img.src = src;
  await img.decode();
  const escala = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * escala);
  c.height = Math.round(img.naturalHeight * escala);
  c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.9);
};

export type ResultadoEnhance = { ok: boolean; url?: string; message?: string };

const PEDIDOS: Record<string, string> = {
  luz: "mais luz natural, brancos limpos",
  perspectiva: "corrigir a perspectiva e alinhar as verticais",
  ruido: "reduzir ruído e granulação",
  ceu: "céu azul limpo com nuvens suaves",
  retirar: "retirar o mobiliário e objetos soltos",
  staging: "home staging com mobiliário de alto padrão",
};

/** Aprimoramento real pelo servidor da Gabi. `ajustes` são os ids marcados no Studio. */
export const enhanceStudioPhoto = async (
  src: string,
  mode: "light" | "stage",
  _propertyId?: string,
  ajustes: string[] = [],
  estilo?: string,
  pedidoLivre?: string,
): Promise<ResultadoEnhance> => {
  try {
    const imagem = await paraDataUrl(src);
    const partes = ajustes.map((a) => PEDIDOS[a]).filter(Boolean);
    if (mode === "stage" && estilo) partes.push(`estilo ${estilo.toLowerCase()}`);
    if (pedidoLivre?.trim()) partes.push(pedidoLivre.trim());
    const r = await chamarPainel<{ imagem: string }>("/painel/studio/aprimorar", {
      method: "POST",
      timeoutMs: 200000,
      body: JSON.stringify({ imagem, preset: mode === "stage" ? "arrumar" : "luz", instrucao: partes.join("; ") }),
    });
    return r?.imagem ? { ok: true, url: r.imagem } : { ok: false, message: "O servidor não devolveu a imagem aprimorada." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Não foi possível aprimorar a foto. Tente novamente." };
  }
};

const paraBlob = async (src: string): Promise<Blob> => (await fetch(src)).blob();

/**
 * Publica a imagem gerada no anúncio, no lugar da foto original escolhida.
 * Exige conta da administração (política do bucket e da tabela).
 */
export const publicarNoAnuncio = async (propertyId: string, original: string, nova: string, por: string): Promise<ResultadoEnhance> => {
  try {
    const caminho = `studio/${propertyId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const up = await supabase.storage.from("property-images").upload(caminho, await paraBlob(nova), { contentType: "image/jpeg", cacheControl: "31536000" });
    if (up.error) throw new Error(up.error.message);
    const url = supabase.storage.from("property-images").getPublicUrl(caminho).data.publicUrl;
    await gravarManifestoStudio(propertyId, original, url, por);
    const upd = await supabase.from("property_images").update({ file_url: url }).eq("property_id", propertyId).eq("file_url", original);
    if (upd.error) throw new Error(upd.error.message);
    return { ok: true, url };
  } catch (e) {
    return { ok: false, message: `Não foi possível publicar: ${e instanceof Error ? e.message : "erro desconhecido"}. Confira se sua conta é da administração.` };
  }
};
