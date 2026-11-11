import { describe, expect, it } from "vitest";
import { numeroBR, valorDoLead, somarEtapa, brlCurto, chanceDaEtapa } from "@/lib/funilValores";
import { chaveFone, agruparPorCliente, outrasOrigens } from "@/lib/clienteUnico";
import { hostOtimizavel, imagemCdn } from "@/lib/imagemOtimizada";
import { origemDoLead, ORIGEM_INFO } from "@/lib/origemLead";
import { notasComoEventos } from "@/components/dashboard/Cliente360";

describe("funil com valores", () => {
  it("lê valores em reais nos formatos do painel, do site e do Imoview", () => {
    expect(numeroBR("R$ 1.200.000")).toBe(1200000);
    expect(numeroBR("1,5 mi")).toBe(1500000);
    expect(numeroBR("500K")).toBe(500000);
    expect(numeroBR("800 mil")).toBe(800000);
    expect(numeroBR("2M")).toBe(2000000);
  });

  it("usa o ponto médio da faixa", () => {
    expect(valorDoLead("R$ 1M - 2M")).toBe(1500000);
    expect(valorDoLead("R$ 500K - 1M")).toBe(750000);
    expect(valorDoLead("R$ 1.200.000 a R$ 2.000.000")).toBe(1600000);
    expect(valorDoLead("— a R$ 3.000.000")).toBe(3000000);
    expect(valorDoLead("Até R$ 500K")).toBe(400000);
    expect(valorDoLead("Acima de R$ 10M")).toBe(12000000);
    expect(valorDoLead("")).toBeNull();
    expect(valorDoLead("a combinar")).toBeNull();
  });

  it("soma o VGV sem locação e pondera pela chance da etapa", () => {
    const r = somarEtapa(
      [
        { budget_range: "R$ 1M - 3M" },
        { budget_range: "R$ 4.000.000 a R$ 4.000.000" },
        { budget_range: null },
        { budget_range: "R$ 8.000 a R$ 12.000", interest: "rent" },
      ],
      chanceDaEtapa("negotiation"),
      0.05,
    );
    expect(r.vgv).toBe(6000000);
    expect(r.comValor).toBe(2);
    expect(r.semValor).toBe(2);
    expect(r.previsao).toBeCloseTo(6000000 * 0.6 * 0.05);
    expect(brlCurto(6000000)).toBe("R$ 6 mi");
    expect(chanceDaEtapa("qualquer", true)).toBe(0);
  });
});

describe("cliente único entre origens", () => {
  it("normaliza o telefone como a Gabi (sem 55 e sem o 9 extra)", () => {
    expect(chaveFone("+55 (31) 99999-0000")).toBe(chaveFone("3199990000"));
    expect(chaveFone("5531999990000")).toBe("3199990000");
  });

  it("agrupa leads do mesmo cliente e aponta as outras origens", () => {
    const leads = [
      { id: "a", phone: "(31) 99999-0000", source: "imoview", created_at: "2026-09-01T10:00:00Z" },
      { id: "b", phone: "5531999990000", source: "whatsapp_gabi", created_at: "2026-09-10T10:00:00Z" },
      { id: "c", phone: "31988887777", source: "site_property", created_at: "2026-09-05T10:00:00Z" },
    ];
    const grupos = agruparPorCliente(leads);
    expect(grupos).toHaveLength(2);
    const ana = grupos.find((g) => g.leads.length === 2)!;
    expect(ana.principal.id).toBe("b");
    expect(ana.origens.sort()).toEqual(["imoview", "whatsapp"]);
    const outras = outrasOrigens(leads);
    expect(outras.get("a")).toEqual(["whatsapp"]);
    expect(outras.get("c")).toBeUndefined();
  });
});

describe("Meta Ads como origem", () => {
  it("reconhece o formulário do Meta", () => {
    expect(origemDoLead("meta_lead_ads")).toBe("meta");
    expect(ORIGEM_INFO.meta.label).toBe("Meta Ads");
  });
});

describe("imagens otimizadas", () => {
  it("só otimiza fotos do Imoview e do Storage, e nunca fora do site publicado", () => {
    expect(hostOtimizavel("https://cdn.imoview.com.br/mafuz/foto.jpg")).toBe(true);
    expect(hostOtimizavel("https://abc.supabase.co/storage/v1/object/public/x.png")).toBe(true);
    expect(hostOtimizavel("https://images.unsplash.com/x")).toBe(false);
    // Nos testes (modo de desenvolvimento, localhost) a URL original é mantida.
    expect(imagemCdn("https://cdn.imoview.com.br/mafuz/foto.jpg", 800)).toBe("https://cdn.imoview.com.br/mafuz/foto.jpg");
  });
});

describe("histórico do lead", () => {
  it("transforma notas datadas e distribuição automática em eventos", () => {
    const ev = notasComoEventos("• [12/09/2026, 14:30] Cliente pediu fotos\nDistribuição automática: Marcella (12/09 15:02)");
    expect(ev).toHaveLength(2);
    expect(ev[0].detalhe).toBe("Cliente pediu fotos");
    expect(ev[1].titulo).toBe("Distribuído para Marcella");
  });
});
