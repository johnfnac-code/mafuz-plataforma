/**
 * Item 85 — a regra de carteira do Match de Imóveis.
 *
 * Importa o arquivo que a EDGE FUNCTION usa (`supabase/functions/_shared`), não
 * uma cópia: o que está testado aqui é exatamente o que decide, no servidor,
 * quais imóveis cada conta vê.
 *
 * O pedido: "respeitar a carteira/perfil de cada usuário, permitindo que
 * corretores e imobiliárias utilizem o mecanismo de match dentro dos imóveis aos
 * quais possuem acesso/afiliação". Antes, o Match sugeria o catálogo publicado
 * inteiro, de qualquer imobiliária.
 */

import { describe, expect, it } from "vitest";
import {
  PERFIS_COM_MATCH,
  corretorSugeridoValido,
  equipeDaImobiliaria,
  escopoDoCorretor,
  filtroDaCarteira,
  imovelNaCarteira,
  perfilDoMatch,
} from "../../supabase/functions/_shared/matchScope";

const AG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ANA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const BIA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const FORA = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

describe("quem usa o Match", () => {
  it("corretor e imobiliária — o item pede os dois", () => {
    expect(PERFIS_COM_MATCH).toEqual(["broker", "agency"]);
  });

  it("perfil desconhecido cai em corretor, o comportamento de antes", () => {
    expect(perfilDoMatch("agency")).toBe("agency");
    expect(perfilDoMatch("broker")).toBe("broker");
    for (const bruto of [undefined, null, "", "super_admin", 42]) {
      expect(perfilDoMatch(bruto)).toBe("broker");
    }
  });
});

describe("escopo do corretor", () => {
  it("com vínculo ativo, trabalha a carteira da imobiliária", () => {
    expect(escopoDoCorretor([AG])).toBe("carteira");
  });

  it("autônomo continua no mercado aberto — sem vínculo não há carteira", () => {
    expect(escopoDoCorretor([])).toBe("mercado");
    expect(escopoDoCorretor([""])).toBe("mercado");
  });
});

describe("equipe", () => {
  it("é a imobiliária mais os corretores vinculados", () => {
    expect(equipeDaImobiliaria([AG], [ANA, BIA])).toEqual([AG, ANA, BIA]);
  });

  it("sem repetição e sem valor vazio", () => {
    /* Um null no meio viraria `user_id.in.(null)` na consulta. */
    expect(equipeDaImobiliaria([AG, AG], [ANA, null, undefined, "", ANA])).toEqual([AG, ANA]);
  });

  it("descarta id que não é uuid", () => {
    expect(equipeDaImobiliaria([AG], ["drop table", "123"])).toEqual([AG]);
  });
});

describe("filtro da carteira", () => {
  it("pega o que a equipe anunciou E o que ela captou", () => {
    /* O corretor que capta o imóvel de um particular traz esse imóvel para a
       carteira da imobiliária dele — por isso `listing_broker_id` também conta. */
    expect(filtroDaCarteira([AG, ANA])).toBe(
      `user_id.in.(${AG},${ANA}),listing_broker_id.in.(${AG},${ANA})`,
    );
  });

  it("equipe vazia não vira catálogo inteiro", () => {
    /* O erro que este `null` evita: filtro vazio → consulta sem filtro → a
       imobiliária via o marketplace todo, que é o contrário do item. */
    expect(filtroDaCarteira([])).toBeNull();
    expect(filtroDaCarteira(["nao-e-uuid"])).toBeNull();
  });

  it("não deixa texto arbitrário entrar na string do filtro", () => {
    const filtro = filtroDaCarteira([AG, "x),status.eq.(draft"]);
    expect(filtro).not.toContain("draft");
  });
});

describe("imóvel na carteira", () => {
  const equipe = [AG, ANA];

  it("anunciado pela imobiliária ou por alguém da equipe", () => {
    expect(imovelNaCarteira({ user_id: AG }, equipe)).toBe(true);
    expect(imovelNaCarteira({ user_id: ANA }, equipe)).toBe(true);
  });

  it("captado por alguém da equipe, mesmo anunciado por um particular", () => {
    expect(imovelNaCarteira({ user_id: FORA, listing_broker_id: ANA }, equipe)).toBe(true);
  });

  it("de outra imobiliária, não", () => {
    expect(imovelNaCarteira({ user_id: FORA, listing_broker_id: null }, equipe)).toBe(false);
    expect(imovelNaCarteira({}, equipe)).toBe(false);
  });
});

describe("corretor sugerido pela IA", () => {
  const equipe = [{ user_id: ANA }, { user_id: BIA }];

  it("aceita a sugestão quando é da equipe e está livre", () => {
    expect(corretorSugeridoValido(BIA, equipe)).toBe(BIA);
  });

  it("id inventado pelo modelo cai no primeiro da equipe", () => {
    /* Modelo erra id. Sem a validação, o RPC recusaria com
       "corretor_fora_da_equipe" e o card mostraria um nome que não existe. */
    expect(corretorSugeridoValido(FORA, equipe)).toBe(ANA);
    expect(corretorSugeridoValido(undefined, equipe)).toBe(ANA);
    expect(corretorSugeridoValido(123, equipe)).toBe(ANA);
  });

  it("não sugere quem já está na vitrine daquele imóvel", () => {
    expect(corretorSugeridoValido(ANA, equipe, [ANA])).toBe(BIA);
  });

  it("equipe inteira já ocupando: nada a sugerir, o imóvel sai da lista", () => {
    expect(corretorSugeridoValido(ANA, equipe, [ANA, BIA])).toBeNull();
    expect(corretorSugeridoValido(ANA, [])).toBeNull();
  });
});
