/**
 * Mensagens prontas que o visitante envia para a Gabi no WhatsApp.
 *
 * Um só lugar para todos os botões do site. Cada mensagem traz o que a Gabi
 * precisa para atender sem perguntar de novo: "Sou {nome}" (ela guarda o nome),
 * "Código: 12345" (ela abre a ficha do imóvel no Imoview) e "Vim pelo site"
 * (vira a origem do lead no funil). Sem travessões, no tom de quem escreve.
 */
import { CONTACT } from "@/lib/contact";

export type ImovelMsg = {
  codigo?: string | null;
  tipo?: string | null;
  titulo?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  preco?: string | null;
  url?: string | null;
};

const limpa = (t?: string | null) => String(t ?? "").replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim();
const linhas = (...l: (string | false | null | undefined)[]) => l.filter(Boolean).join("\n");

const sou = (nome?: string | null) => (limpa(nome) ? `Sou ${limpa(nome).split(" ").slice(0, 3).join(" ")}. ` : "");

const blocoImovel = (i: ImovelMsg) =>
  linhas(
    limpa(i.titulo) || [limpa(i.tipo), [limpa(i.bairro), limpa(i.cidade)].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
    limpa(i.preco) && !/consulta/i.test(limpa(i.preco)) ? `Valor: ${limpa(i.preco)}` : "",
    i.codigo ? `Código: ${limpa(i.codigo)}` : "",
    i.url || "",
  );

/** Link wa.me da Gabi com a mensagem. */
export const linkGabi = (mensagem: string) => `${CONTACT.whatsappLink}?text=${encodeURIComponent(mensagem)}`;

export const msgGeral = () => "Olá, Gabi! Vim pelo site da Mafuz e gostaria de ajuda para encontrar um imóvel.";

export const msgImovel = (i: ImovelMsg, nome?: string | null) =>
  linhas(`Olá, Gabi! ${sou(nome)}Vim pelo site da Mafuz e tenho interesse neste imóvel:`, "", blocoImovel(i), "", "Pode me passar mais detalhes?");

export const msgVisita = (i: ImovelMsg | null, p: { nome?: string | null; data?: string | null; hora?: string | null; obs?: string | null } = {}) =>
  linhas(
    `Olá, Gabi! ${sou(p.nome)}Vim pelo site da Mafuz e quero agendar uma visita${i ? ":" : "."}`,
    i ? "" : false,
    i ? blocoImovel(i) : "",
    p.data || p.hora ? `\nPreferência: ${[p.data, p.hora && `às ${p.hora}`].filter(Boolean).join(" ")}` : "\nQual o melhor dia e horário disponível?",
    p.obs ? `Observação: ${limpa(p.obs)}` : "",
  );

export const msgBusca = (descricao: string, nome?: string | null) =>
  linhas(`Olá, Gabi! ${sou(nome)}Vim pelo site da Mafuz. Estou procurando:`, limpa(descricao));

export const msgBairro = (bairro: string) => `Olá, Gabi! Vim pelo site da Mafuz. Tenho interesse em imóveis em ${limpa(bairro)}. O que vocês têm por lá?`;

export const msgAvaliacao = (a: { nome?: string | null; tipo?: string; bairro?: string; cidade?: string; area?: number; estimativa?: string }) =>
  linhas(
    `Olá, Gabi! ${sou(a.nome)}Vim pelo site da Mafuz. Fiz a avaliação do meu imóvel:`,
    [limpa(a.tipo), [limpa(a.bairro), limpa(a.cidade)].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
    a.area ? `Área: ${a.area} m²` : "",
    a.estimativa ? `Estimativa do site: ${a.estimativa}` : "",
    "",
    "Quero conversar com um corretor sobre anunciar na Mafuz.",
  );

export const msgAnuncio = (a: { nome?: string | null; tipo?: string; bairro?: string; cidade?: string; preco?: string }) =>
  linhas(
    `Olá, Gabi! ${sou(a.nome)}Acabei de enviar meu imóvel pelo Anuncie na Mafuz:`,
    [limpa(a.tipo), [limpa(a.bairro), limpa(a.cidade)].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
    a.preco ? `Valor pretendido: ${limpa(a.preco)}` : "",
    "",
    "Fico no aguardo da aprovação e do contato do corretor.",
  );
