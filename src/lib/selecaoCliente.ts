/**
 * Link da seleção personalizada (/selecao) que o corretor monta para um cliente.
 * A página já existe (SelecaoPage): lê os códigos em `c`, o nome em `n` e o
 * título em `t`, não pede login e não entra no Google.
 */
import type { Property } from "@/data/properties";

/** Código que a página /selecao entende: o do Imoview quando existe, senão o id. */
export const codigoParaSelecao = (p: Pick<Property, "id" | "code">): string => {
  const c = String(p.code || "").trim();
  // Sem código do Imoview, o mapeamento usa o começo do id: aí só o id inteiro serve.
  return /^[\w-]{1,40}$/.test(c) && !p.id.startsWith(c) ? c : p.id;
};

export function linkSelecao(
  origem: string,
  imoveis: Pick<Property, "id" | "code">[],
  opcoes: { nome?: string; titulo?: string } = {},
): string {
  const codigos = Array.from(new Set(imoveis.map(codigoParaSelecao))).slice(0, 12);
  const sp = new URLSearchParams();
  sp.set("c", codigos.join(","));
  const nome = (opcoes.nome || "").replace(/[^\p{L}\s'-]/gu, "").trim().slice(0, 30);
  if (nome) sp.set("n", nome);
  const titulo = (opcoes.titulo || "").replace(/[<>]/g, "").trim().slice(0, 80);
  if (titulo) sp.set("t", titulo);
  return `${origem.replace(/\/$/, "")}/selecao?${sp.toString()}`;
}

/** Mensagem pronta para o WhatsApp do cliente. */
export function mensagemSelecao(link: string, nome?: string, quantidade = 0): string {
  const primeiro = (nome || "").trim().split(/\s+/)[0];
  return [
    `Olá${primeiro ? `, ${primeiro}` : ""}! Separei ${quantidade > 1 ? `${quantidade} imóveis` : "um imóvel"} da MAFUZ que combinam com o que você procura:`,
    link,
    "Me conta quais chamaram sua atenção que eu organizo as visitas.",
  ].join("\n\n");
}

/** Link do WhatsApp: com telefone abre a conversa do cliente; sem, deixa escolher o contato. */
export function linkWhatsApp(texto: string, telefone?: string): string {
  const d = String(telefone || "").replace(/\D/g, "");
  const fone = d.length >= 10 && d.length <= 11 ? `55${d}` : d.length >= 12 ? d : "";
  return `https://wa.me/${fone}?text=${encodeURIComponent(texto)}`;
}
