/**
 * Comprador que anuncia perdia o anúncio de vista.
 *
 * `/anunciar` exige apenas estar logado, então o comprador anuncia normalmente
 * e o imóvel é gravado com o `user_id` dele. Só que o menu do painel era
 * montado exclusivamente pelo PERFIL ATIVO, e "Meus Imóveis" não existia no
 * menu do comprador. Resultado: imóvel publicado, recebendo visita, e o dono
 * sem nenhum caminho para ver, editar, pausar ou responder — enquanto a tela de
 * sucesso ainda prometia "acompanhe pelo seu painel de controle".
 *
 * A agenda tinha o mesmo furo pelo outro lado: `scope="buyer"` filtra por
 * `buyer_id`, ou seja, só as visitas que a pessoa AGENDOU. As visitas
 * RECEBIDAS no imóvel dela (onde ela é `seller_id`) ficavam invisíveis.
 */

import { describe, expect, it } from "vitest";
import { withOwnerTabs, buyerCalendarScope, OWNER_TAB_KEYS } from "@/lib/dashboardTabs";

const aba = (key: string) => ({ key });

/** Menu do comprador, como era antes da correção. */
const COMPRADOR = [aba("overview"), aba("favorites"), aba("calendar"), aba("settings")];
/** Menu do corretor: já tem as abas de acervo. */
const CORRETOR = [aba("broker_overview"), aba("properties"), aba("furniture"), aba("settings")];

const chaves = (tabs: { key: string }[]) => tabs.map(t => t.key);

const OWNER = OWNER_TAB_KEYS.map(k => aba(k));

describe("withOwnerTabs", () => {
  it("dá ao comprador as abas do que ele anunciou", () => {
    const r = chaves(withOwnerTabs(COMPRADOR, OWNER));
    expect(r).toContain("properties");
    expect(r).toContain("furniture");
  });

  it("mantém o que o comprador já tinha", () => {
    const r = chaves(withOwnerTabs(COMPRADOR, OWNER));
    for (const k of ["overview", "favorites", "calendar", "settings"]) {
      expect(r).toContain(k);
    }
  });

  it("Configurações continua sendo o último item", () => {
    const r = chaves(withOwnerTabs(COMPRADOR, OWNER));
    expect(r.at(-1)).toBe("settings");
  });

  it("não duplica aba em quem já tem — corretor sai igual", () => {
    const r = withOwnerTabs(CORRETOR, OWNER);
    expect(chaves(r)).toEqual(chaves(CORRETOR));
    // Mesma referência: nada a fazer, nada a recriar.
    expect(r).toBe(CORRETOR);
  });

  it("acrescenta só o que falta", () => {
    const soComImoveis = [aba("overview"), aba("properties"), aba("settings")];
    const r = chaves(withOwnerTabs(soComImoveis, OWNER));
    expect(r.filter(k => k === "properties")).toHaveLength(1);
    expect(r).toContain("furniture");
  });

  it("sem 'settings' no menu, as abas vão para o fim sem quebrar", () => {
    const r = chaves(withOwnerTabs([aba("overview")], OWNER));
    expect(r).toEqual(["overview", "properties", "furniture"]);
  });

  it("não altera a lista original", () => {
    const original = [...COMPRADOR];
    withOwnerTabs(COMPRADOR, OWNER);
    expect(COMPRADOR).toEqual(original);
  });
});

describe("buyerCalendarScope", () => {
  it("quem anuncia vê as duas pontas — inclusive as visitas RECEBIDAS", () => {
    // `linked` cobre buyer_id, seller_id e broker_id; `buyer` só o primeiro.
    expect(buyerCalendarScope(true)).toBe("linked");
  });

  it("comprador sem anúncio segue vendo só o que agendou", () => {
    expect(buyerCalendarScope(false)).toBe("buyer");
  });
});
