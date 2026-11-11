/**
 * Os dois caminhos do "Agendar Visita" da navbar (item 108).
 *
 * O botão da navbar abria direto as três formas de contato — calendário,
 * WhatsApp, ligação — sem nunca perguntar QUAL imóvel. Na ficha de um imóvel
 * isso está certo: o imóvel é o contexto da página. Na navbar não existe
 * contexto, e as três opções levavam a um agendamento sem imóvel: o corretor
 * recebia "quer visitar" e tinha que descobrir o quê.
 *
 * As duas situações reais de quem clica ali são:
 *
 *   • JÁ ESCOLHEU — viu o imóvel antes, quer marcar. Precisa de uma busca para
 *     apontar qual, e daí segue igual à ficha do imóvel.
 *   • NÃO ESCOLHEU — quer ajuda para escolher. O imóvel não é pré-requisito;
 *     falar com um corretor é o serviço.
 *
 * Tratar as duas como uma só produzia o pior dos dois: quem já escolheu não
 * tinha como dizer, e quem não escolheu ficava sem saber se podia continuar.
 *
 * A lógica mora aqui, fora do componente, porque é ela que decide qual tela
 * abre — e essa decisão erra em silêncio: abrir a pergunta na ficha do imóvel
 * (onde a resposta é óbvia) some no meio da animação do modal.
 */

import { cityKey } from "@/lib/cities";

/** Telas do modal de agendamento. */
export type ScheduleStep = "intent" | "pick" | "options" | "calendar" | "callback" | "success";

/** Qual dos dois caminhos a pessoa escolheu. */
export type VisitIntent = "chosen" | "undecided";

/**
 * Tela inicial do modal.
 *
 * Com imóvel no contexto (ficha do imóvel, card, vitrine) a pergunta já está
 * respondida — perguntar de novo é atrito puro. Sem contexto (navbar), a
 * pergunta é o primeiro passo.
 */
export const initialScheduleStep = (propertyId?: string | null): ScheduleStep =>
  propertyId ? "options" : "intent";

/**
 * Para onde vai cada caminho.
 *
 * "Já escolhi" precisa da busca antes de qualquer contato. "Ainda não escolhi"
 * pula direto para as formas de contato: exigir um imóvel de quem acabou de
 * dizer que não tem um seria a contradição que o item aponta.
 */
export const stepForIntent = (intent: VisitIntent): ScheduleStep =>
  intent === "chosen" ? "pick" : "options";

/**
 * Subtítulo da tela de contato.
 *
 * Não é enfeite: é o que confirma à pessoa que o sistema entendeu a resposta
 * dela. Sem isso, quem escolheu um imóvel na busca chega numa tela idêntica à de
 * quem não escolheu e não tem como saber se a escolha foi registrada.
 */
export const optionsSubtitle = (
  propertyTitle?: string | null,
  intent?: VisitIntent | null,
): string => {
  if (propertyTitle) return `Imóvel: ${propertyTitle}`;
  if (intent === "undecided") return "Um corretor da MAFUZ vai te ajudar a encontrar o imóvel certo";
  return "Escolha como deseja prosseguir";
};

/** Imóvel na lista de escolha — só o que a busca precisa mostrar. */
export interface PickerProperty {
  id: string;
  title: string;
  neighborhood?: string | null;
  city?: string | null;
  price?: number | null;
  image?: string | null;
}

/** Quantos resultados a lista mostra. Acima disso a rolagem vira o problema. */
export const PICKER_LIMIT = 8;

/** A partir de quantos caracteres vale consultar o servidor. */
export const PICKER_MIN_QUERY = 2;

/**
 * Filtra a lista pelo texto digitado, ignorando acento e caixa.
 *
 * O `ilike` do Postgres é sensível a acento: quem digita "sao bento" não acha
 * "São Bento". Este filtro roda sobre o que voltou do servidor e é o que faz a
 * busca funcionar como a pessoa espera.
 *
 * Resultado ordenado por onde o texto casou: título primeiro, bairro depois,
 * cidade por último. Quem digita "Belvedere" quase sempre quer o imóvel com isso
 * no nome, não os quarenta do bairro.
 */
export const filterPickerProperties = (
  lista: PickerProperty[],
  consulta: string,
  limite = PICKER_LIMIT,
): PickerProperty[] => {
  const alvo = cityKey(consulta || "");
  if (!alvo) return lista.slice(0, limite);

  const pontuar = (p: PickerProperty): number => {
    if (cityKey(p.title || "").includes(alvo)) return 0;
    if (cityKey(p.neighborhood || "").includes(alvo)) return 1;
    if (cityKey(p.city || "").includes(alvo)) return 2;
    return -1;
  };

  return lista
    .map((p) => ({ p, nota: pontuar(p) }))
    .filter(({ nota }) => nota >= 0)
    .sort((a, b) => a.nota - b.nota)
    .slice(0, limite)
    .map(({ p }) => p);
};

/** "Bairro, Cidade · R$ 2.400.000" — e sem os separadores do que falta. */
export const pickerSubtitle = (p: PickerProperty): string => {
  const lugar = [p.neighborhood, p.city].filter((v) => v && `${v}`.trim()).join(", ");
  const preco =
    typeof p.price === "number" && p.price > 0
      ? p.price.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })
      : "";
  return [lugar, preco].filter(Boolean).join(" · ");
};
