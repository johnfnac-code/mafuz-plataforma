/**
 * Escopo do Match de Imóveis (item 85).
 *
 * O pedido: "o recurso deve respeitar a carteira/perfil de cada usuário,
 * permitindo que corretores e imobiliárias utilizem o mecanismo de match dentro
 * dos imóveis aos quais possuem acesso/afiliação".
 *
 * Antes, o Match só existia para corretor e sugeria o catálogo publicado INTEIRO,
 * de qualquer imobiliária. A regra agora:
 *
 *   • IMOBILIÁRIA — só a carteira dela: imóveis anunciados pela própria conta ou
 *     por corretores com vínculo ativo. Para cada imóvel, a IA escolhe QUAL
 *     corretor da equipe ocupa a vaga, e quem paga é a conta da imobiliária
 *     (que recebe créditos pelo plano).
 *   • CORRETOR VINCULADO — a carteira das imobiliárias em que ele atua.
 *   • CORRETOR AUTÔNOMO — o mercado aberto. Sem vínculo não há carteira para
 *     restringir, e o marketplace liberal (docs/vitrine-corretores-spec.md §1)
 *     continua sendo a regra para ele.
 *
 * Funções puras, sem import: é o que permite ao vitest testar a regra que a edge
 * function aplica, e não uma cópia dela.
 */

export type PerfilDoMatch = "broker" | "agency";

/** Perfis que usam o Match. Proprietário e comprador não ocupam vitrine. */
export const PERFIS_COM_MATCH: readonly PerfilDoMatch[] = ["broker", "agency"];

/** Qualquer coisa que não seja "agency" é corretor — o comportamento anterior. */
export const perfilDoMatch = (bruto: unknown): PerfilDoMatch =>
  bruto === "agency" ? "agency" : "broker";

export type EscopoDoMatch = "carteira" | "mercado";

/** Corretor com vínculo ativo trabalha a carteira; sem vínculo, o mercado. */
export const escopoDoCorretor = (agenciasDoCorretor: readonly string[]): EscopoDoMatch =>
  agenciasDoCorretor.some((id) => typeof id === "string" && id.length > 0) ? "carteira" : "mercado";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * As contas cuja carteira conta: as imobiliárias e os corretores vinculados.
 * Sem repetição e sem valor vazio — um `null` no meio viraria `user_id.in.(null)`.
 */
export const equipeDaImobiliaria = (
  imobiliarias: readonly (string | null | undefined)[],
  corretores: readonly (string | null | undefined)[],
): string[] =>
  Array.from(
    new Set(
      [...imobiliarias, ...corretores].filter(
        (id): id is string => typeof id === "string" && UUID.test(id),
      ),
    ),
  );

/**
 * Filtro PostgREST que restringe `properties` à carteira.
 *
 * Um imóvel é da carteira se foi anunciado por alguém da equipe (`user_id`) OU
 * captado por alguém da equipe (`listing_broker_id`) — o corretor que capta o
 * imóvel de um particular traz esse imóvel para a imobiliária dele.
 *
 * Só aceita uuid: o valor vai para dentro de uma string de filtro, e um id
 * malformado quebraria a consulta (ou pior, mudaria o filtro). `null` quando não
 * sobra ninguém — quem chama devolve pool vazio em vez de consultar tudo.
 */
export const filtroDaCarteira = (equipe: readonly string[]): string | null => {
  const ids = equipe.filter((id) => UUID.test(id));
  if (ids.length === 0) return null;
  const lista = ids.join(",");
  return `user_id.in.(${lista}),listing_broker_id.in.(${lista})`;
};

/** O imóvel pertence à carteira? Mesma regra do filtro, para validar no código. */
export const imovelNaCarteira = (
  imovel: { user_id?: string | null; listing_broker_id?: string | null },
  equipe: readonly string[],
): boolean => {
  const conj = new Set(equipe);
  return (
    (!!imovel.user_id && conj.has(imovel.user_id)) ||
    (!!imovel.listing_broker_id && conj.has(imovel.listing_broker_id))
  );
};

/**
 * O corretor que vai ocupar a vaga, a partir da sugestão da IA.
 *
 * A IA devolve um id de texto livre, e modelo erra: inventa id, repete o de outro
 * imóvel, escolhe quem já está naquela vitrine. A sugestão só vale se for de
 * alguém da equipe que ainda não ocupa vaga no imóvel; senão cai no primeiro da
 * equipe que esteja livre. `null` quando a equipe inteira já está lá — aí o
 * imóvel sai da lista, porque não há o que ocupar.
 */
export const corretorSugeridoValido = (
  sugerido: unknown,
  equipe: readonly { user_id: string }[],
  jaOcupam: Iterable<string> = [],
): string | null => {
  const ocupados = new Set(jaOcupam);
  const livres = equipe.map((c) => c.user_id).filter((id) => !ocupados.has(id));
  if (typeof sugerido === "string" && livres.includes(sugerido)) return sugerido;
  return livres[0] ?? null;
};
