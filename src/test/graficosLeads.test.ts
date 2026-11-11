import { describe, expect, it } from "vitest";
import { agruparLeadsPorDia } from "@/components/dashboard/GraficosLeads";

describe("agruparLeadsPorDia", () => {
  const agora = new Date(2026, 8, 29, 15, 0);
  const lead = (dias: number, source: string | null) => ({
    id: `${dias}-${source}`,
    source,
    stage: "new",
    created_at: new Date(2026, 8, 29 - dias, 10, 0).toISOString(),
  });

  it("cria um balde por dia e soma por origem", () => {
    const { baldes, semanal } = agruparLeadsPorDia([lead(0, "imoview"), lead(0, "whatsapp"), lead(2, "imoview"), lead(40, "site")], 7, agora);
    expect(semanal).toBe(false);
    expect(baldes).toHaveLength(7);
    const hoje = baldes[baldes.length - 1];
    expect(hoje.total).toBe(2);
    expect(hoje.por.imoview).toBe(1);
    expect(baldes.reduce((s, b) => s + b.total, 0)).toBe(3);
  });

  it("agrupa por semana em períodos longos", () => {
    const { baldes, semanal } = agruparLeadsPorDia([lead(1, "site"), lead(80, "meta")], 90, agora);
    expect(semanal).toBe(true);
    expect(baldes.length).toBeLessThanOrEqual(14);
    expect(baldes.reduce((s, b) => s + b.total, 0)).toBe(2);
  });
});
