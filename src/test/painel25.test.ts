import { describe, expect, it } from "vitest";
import { prontidaoDasNotas, prontidaoDe, prontidaoDoPipeline } from "@/lib/prontidao";
import { origemDoLead, canalDetalhado } from "@/lib/origemLead";
import { assinaturaConvite, codigoDoConvite, normalizarCodigo } from "@/lib/conviteCorretor";
import { aplicarManifesto } from "@/lib/studioManifesto";

describe("prontidão dos leads", () => {
  it("lê a nota que a Gabi escreve nas notas do lead", () => {
    const p = prontidaoDasNotas("Origem: WhatsApp\nProntidão: 72/100 (alta) · quer fechar em até 30 dias, visita marcada\nConversa: x");
    expect(p?.pontos).toBe(72);
    expect(p?.faixa).toBe("alta");
    expect(p?.motivos).toEqual(["quer fechar em até 30 dias", "visita marcada"]);
  });
  it("sem nota da Gabi, usa os sinais do pipeline; fechado sai da fila", () => {
    const agora = Date.now();
    const novo = prontidaoDoPipeline({ stage: "new", created_at: new Date(agora - 90 * 86400000).toISOString() }, agora);
    const quente = prontidaoDoPipeline({ stage: "negotiation", priority: "high", budget_range: "3-5 mi", created_at: new Date(agora).toISOString() }, agora);
    expect(quente.pontos).toBeGreaterThan(novo.pontos);
    expect(quente.faixa).toBe("alta");
    expect(prontidaoDe({ stage: "won", notes: "Prontidão: 90/100" }).pontos).toBe(0);
  });
  it("a nota ao vivo da Gabi (por telefone) vale sobre a das notas", () => {
    const vivo = new Map([["31999990000", { fone: "5531999990000", pontos: 88, faixa: "alta" as const, motivos: ["visita marcada"] }]]);
    expect(prontidaoDe({ stage: "new", phone: "+55 (31) 99999-0000", notes: "Prontidão: 20/100" }, vivo).pontos).toBe(88);
  });
});

describe("origem do lead", () => {
  it("separa Imoview, site e WhatsApp (inclusive captação)", () => {
    expect(origemDoLead("imoview")).toBe("imoview");
    expect(origemDoLead("whatsapp_gabi")).toBe("whatsapp");
    expect(origemDoLead("whatsapp_captacao")).toBe("whatsapp");
    expect(origemDoLead("agendar_visita")).toBe("site");
    expect(canalDetalhado("whatsapp_captacao")).toBe("Captação com a Gabi");
  });
});

describe("convite de corretor", () => {
  it("código estável de 6 caracteres, sem letras ambíguas, e assinatura presa ao e-mail", async () => {
    const c = await codigoDoConvite("0b0a3c1e-1111-4222-8333-444455556666");
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(await codigoDoConvite("0b0a3c1e-1111-4222-8333-444455556666")).toBe(c);
    const h = await assinaturaConvite("Ana@Mafuz.com", c, "ag1");
    expect(h).toHaveLength(16);
    expect(await assinaturaConvite("ana@mafuz.com", c.toLowerCase(), "ag1")).toBe(h);
    expect(await assinaturaConvite("outra@mafuz.com", c, "ag1")).not.toBe(h);
    expect(normalizarCodigo(" ab-12 c9 ")).toBe("AB12C9");
  });
});

describe("Studio", () => {
  it("a ficha troca a foto original pela aprimorada", () => {
    const fotos = [{ file_url: "https://img/1.jpg" }, { file_url: "https://img/2.jpg" }];
    const r = aplicarManifesto(fotos, { versao: 1, trocas: { "https://img/2.jpg": "https://studio/2.jpg" }, historico: [] });
    expect(r.map((f) => f.file_url)).toEqual(["https://img/1.jpg", "https://studio/2.jpg"]);
  });
});
