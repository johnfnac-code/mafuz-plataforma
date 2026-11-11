import { useEffect, useState } from "react";
import { GABI_BASE } from "@/lib/gabiApi";

/**
 * Dados públicos que o servidor da Gabi entrega ao site:
 *  - imóveis com preço reduzido no Imoview (selo nos cartões e na ficha);
 *  - vídeo vertical gerado pela Gabi para o imóvel (bloco de vídeo na ficha).
 * Sem servidor configurado, os ganchos simplesmente não mostram nada.
 */

export type Reduzido = { codigo: string; preco: number; anterior: number; pct: number };

let cacheReduzidos: Promise<Map<string, Reduzido>> | null = null;

export const carregarReduzidos = (): Promise<Map<string, Reduzido>> => {
  if (!GABI_BASE) return Promise.resolve(new Map());
  if (!cacheReduzidos) {
    cacheReduzidos = fetch(`${GABI_BASE}/site/reduzidos`)
      .then((r) => (r.ok ? r.json() : { itens: [] }))
      .then((j: { itens?: Reduzido[] }) => new Map((j.itens || []).filter((i) => i.pct >= 2).map((i) => [String(i.codigo), i])))
      .catch(() => new Map());
  }
  return cacheReduzidos;
};

/** Preço reduzido de um imóvel (pelo código do Imoview), ou null. */
export const usePrecoReduzido = (codigo?: string | null): Reduzido | null => {
  const [r, setR] = useState<Reduzido | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!codigo) {
      setR(null);
      return;
    }
    carregarReduzidos().then((m) => vivo && setR(m.get(String(codigo)) || null));
    return () => {
      vivo = false;
    };
  }, [codigo]);
  return r;
};

/** Vídeo vertical da Gabi para o imóvel (só os gerados por ela). */
export const useVideoGabi = (codigo?: string | null): string | null => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    setUrl(null);
    if (!codigo || !GABI_BASE || !/^[\w-]{1,40}$/.test(codigo)) return;
    fetch(`${GABI_BASE}/site/video/${encodeURIComponent(codigo)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { url?: string | null } | null) => {
        if (vivo && j && j.url && /^https:\/\//.test(j.url)) setUrl(j.url);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [codigo]);
  return url;
};

export const brl = (v?: number | null) =>
  v ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v) : "";
