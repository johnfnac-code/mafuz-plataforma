/**
 * Composição do menu do painel — a parte que não depende do perfil.
 *
 * ── O ERRO QUE ISTO CORRIGE ────────────────────────────────────────────────
 * O menu era montado inteiramente a partir do PERFIL ATIVO, e "Meus Imóveis"
 * existia só para proprietário, corretor e imobiliária. Mas `/anunciar` exige
 * apenas estar logado: um comprador anuncia, o imóvel é gravado com o `user_id`
 * dele, a tela de sucesso promete "acompanhe pelo seu painel de controle" — e
 * no painel dele não existe aba nenhuma que mostre aquilo.
 *
 * Resultado: anúncio publicado, recebendo visita, e o dono sem nenhum caminho
 * para ver, editar, pausar ou responder. Ser dono de um anúncio é FATO, não
 * papel — e é isso que esta função expressa.
 *
 * Fica em `lib` para ser testável sem montar a página inteira do dashboard.
 */

/** Só o que a composição precisa saber de uma aba. */
export interface DashboardTabLike {
  key: string;
}

/** Chaves das abas de quem anuncia. */
export const OWNER_TAB_KEYS = ["properties", "furniture"] as const;

/**
 * Acrescenta as abas de anunciante que faltarem, logo antes de
 * "Configurações" — que é sempre o último item do menu.
 *
 * Idempotente: perfis que já têm "properties"/"furniture" (corretor,
 * imobiliária, proprietário) saem inalterados, sem item duplicado.
 */
export const withOwnerTabs = <T extends DashboardTabLike>(
  tabs: T[],
  ownerTabs: T[],
): T[] => {
  const faltando = ownerTabs.filter(o => !tabs.some(t => t.key === o.key));
  if (faltando.length === 0) return tabs;

  const iSettings = tabs.findIndex(t => t.key === "settings");
  if (iSettings < 0) return [...tabs, ...faltando];
  return [...tabs.slice(0, iSettings), ...faltando, ...tabs.slice(iSettings)];
};

/**
 * Escopo da agenda para o perfil comprador.
 *
 * `buyer` filtra por `buyer_id` — só as visitas que a pessoa AGENDOU. Quem
 * anuncia é `seller_id` nas visitas recebidas, e essas ficavam invisíveis: o
 * dono do imóvel não via ninguém marcando visita nele. `linked` cobre as três
 * pontas (buyer/seller/broker), que é exatamente o que a RLS já libera.
 */
export const buyerCalendarScope = (ownsListings: boolean): "buyer" | "linked" =>
  ownsListings ? "linked" : "buyer";

/* ---------------------------------------------------------------------------
   Item 86 — "Minha Conta": um painel só para comprador e proprietário
   ------------------------------------------------------------------------ */

/**
 * Papéis de pessoa física.
 *
 * Comprador e proprietário NÃO são duas pessoas. É a mesma conta, e quase sempre
 * a mesma trajetória: quem vende o apartamento está comprando outro. O painel
 * tratava os dois como perfis excludentes, com dois menus que eram metades
 * complementares do que aquela pessoa precisa:
 *
 *   • como Cliente: Painel, Favoritos, Visitas — e nenhum acesso ao imóvel dela;
 *   • como Proprietário: Meus Imóveis, Móveis, MFI — e nenhum acesso aos
 *     favoritos, nem à recomendação, nem ao histórico de navegação.
 *
 * Para ver o conjunto, a pessoa tinha que trocar de perfil no meio do trabalho e
 * lembrar em qual dos dois estava. Corretor e imobiliária continuam perfis
 * separados — ali o chapéu muda o que é permitido, não só o que aparece.
 */
export const PERSONAL_ROLES = ["buyer_private", "seller_private"] as const;

/** O nome do painel único. Aparece no seletor e no cabeçalho. */
export const PERSONAL_ROLE_LABEL = "Minha Conta";

export const isPersonalRole = (role: string): boolean =>
  (PERSONAL_ROLES as readonly string[]).includes(role);

/**
 * Qual chave representa a conta pessoal desta pessoa.
 *
 * O seletor passa a oferecer UMA entrada em vez de duas, mas `activeRole`
 * continua uma string concreta — o resto do sistema (vitrine, link de indicação)
 * lê esse valor. Prefere `buyer_private` por ser o papel que toda conta pessoal
 * tem; `seller_private` cobre quem se cadastrou só para anunciar.
 *
 * `null` quando a conta não é pessoal (corretor puro, imobiliária, admin).
 */
export const personalRoleKey = (roles: string[]): string | null =>
  (PERSONAL_ROLES as readonly string[]).find(r => roles.includes(r)) ?? null;

export interface PersonalTabsOptions {
  /** A pessoa tem anúncio (imóvel ou móvel) no ar. */
  ownsListings: boolean;
  /** A pessoa se cadastrou como proprietário, mesmo sem anúncio publicado ainda. */
  declaredOwner: boolean;
}

/**
 * O menu único, montado a partir do que é VERDADE sobre a pessoa.
 *
 * `buyerTabs` entram sempre: favoritos, visitas e recomendação valem para quem
 * anuncia também — quem vende um imóvel está olhando outros.
 *
 * As abas de anunciante entram quando a pessoa tem anúncio OU se cadastrou como
 * proprietário. O segundo caso é o que faltava: quem escolheu "quero anunciar" e
 * ainda não publicou não tinha para onde ir.
 *
 * O MFI só entra com anúncio no ar. É um score DE IMÓVEL: sem imóvel, a aba abre
 * numa tela vazia que não explica o que deveria estar ali.
 */
export const personalAccountTabs = <T extends DashboardTabLike>(
  buyerTabs: T[],
  ownerTabs: T[],
  wsiTab: T | null,
  { ownsListings, declaredOwner }: PersonalTabsOptions,
): T[] => {
  let tabs = buyerTabs;
  if (ownsListings || declaredOwner) tabs = withOwnerTabs(tabs, ownerTabs);
  if (ownsListings && wsiTab && !tabs.some(t => t.key === wsiTab.key)) {
    tabs = withOwnerTabs(tabs, [wsiTab]);
  }
  return tabs;
};

/**
 * Aba de entrada da conta pessoal.
 *
 * Quem tem anúncio abre em "Meus Imóveis" — é o que essa pessoa entra no painel
 * para fazer. Quem não tem abre no "Painel", que é a visão de quem procura.
 * Antes isso vinha do perfil escolhido; agora vem do que a pessoa tem.
 */
export const personalDefaultTab = (ownsListings: boolean): "properties" | "overview" =>
  ownsListings ? "properties" : "overview";
