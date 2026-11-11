import { supabase } from "@/integrations/supabase/client";

/**
 * Manifesto do Studio: registro das fotos aprimoradas de cada imóvel, guardado
 * no storage público (property-images/studio/<id>/manifest.json).
 *
 * A sincronização do Imoview recria as fotos dos imóveis; o manifesto guarda a
 * troca "foto original → foto aprimorada" e a ficha do imóvel aplica a troca ao
 * abrir, então a versão publicada no Studio continua valendo depois do sync.
 */
export type ManifestoStudio = { versao: 1; trocas: Record<string, string>; historico: { original: string; nova: string; por: string; em: string }[] };

const vazio = (): ManifestoStudio => ({ versao: 1, trocas: {}, historico: [] });
const caminho = (id: string) => `studio/${id}/manifest.json`;

export async function lerManifestoStudio(propertyId: string): Promise<ManifestoStudio> {
  try {
    const url = supabase.storage.from("property-images").getPublicUrl(caminho(propertyId)).data.publicUrl;
    const r = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return vazio();
    const m = (await r.json()) as ManifestoStudio;
    return m && m.trocas ? m : vazio();
  } catch {
    return vazio();
  }
}

export async function gravarManifestoStudio(propertyId: string, original: string, nova: string, por: string) {
  const m = await lerManifestoStudio(propertyId);
  // Se a "original" já era uma versão do Studio, a troca aponta da original verdadeira.
  const raiz = Object.entries(m.trocas).find(([, v]) => v === original)?.[0] || original;
  m.trocas[raiz] = nova;
  m.historico.push({ original: raiz, nova, por, em: new Date().toISOString() });
  const blob = new Blob([JSON.stringify(m)], { type: "application/json" });
  const r = await supabase.storage.from("property-images").upload(caminho(propertyId), blob, { upsert: true, contentType: "application/json", cacheControl: "0" });
  if (r.error) throw new Error(r.error.message);
  return m;
}

/** Aplica as trocas do Studio numa lista de fotos (usado pela ficha do imóvel). */
export function aplicarManifesto<T extends { file_url: string }>(fotos: T[], m: ManifestoStudio): T[] {
  if (!m || !Object.keys(m.trocas).length) return fotos;
  return fotos.map((f) => (m.trocas[f.file_url] ? { ...f, file_url: m.trocas[f.file_url] } : f));
}
