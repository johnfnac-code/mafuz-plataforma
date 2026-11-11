/**
 * Validação do cadastro de imobiliária.
 *
 * Relato do teste de mesa: "mesmo com os dados errados e mesmo eu NÃO ACEITANDO
 * nenhum desses, a conta foi enviada para a avaliação" — com CNPJ "sadasddas" e
 * CRECI-J "dsadsad".
 *
 * A regra morava dentro do componente e alimentava só o `disabled` do botão.
 * Testar por fora não alcançava as combinações inválidas, justamente porque a
 * interface não deixa chegar nelas — e eram essas que ninguém verificava. Como
 * função pura, cada regra é exercitada direto, inclusive as que o wizard
 * impede de montar na tela.
 */

import { describe, expect, it } from "vitest";
import {
  blockerForStep,
  firstBlocker,
  AGENCY_STEPS,
  type AgencyOnboardingForm,
} from "@/lib/agencyOnboardingValidation";

/** CNPJ com dígitos verificadores válidos (Banco do Brasil, dado público). */
const CNPJ_VALIDO = "00.000.000/0001-91";

const COMPLETO: AgencyOnboardingForm = {
  full_name: "João Silva",
  phone: "(31) 99999-8888",
  city: "Belo Horizonte",
  company_name: "Imobiliária Teste",
  cnpj: CNPJ_VALIDO,
  creci_j: "J-12345",
  address: "Rua dos Imóveis, 123",
  lgpd: true,
  terms: true,
};

const com = (over: Partial<AgencyOnboardingForm>): AgencyOnboardingForm => ({ ...COMPLETO, ...over });

describe("Formulário completo", () => {
  it("não tem pendência em passo nenhum", () => {
    for (const step of [0, 1, 2, 3]) {
      expect(blockerForStep(step, COMPLETO)).toBeNull();
    }
    expect(firstBlocker(COMPLETO)).toBeNull();
  });
});

describe("Passo Identificação", () => {
  const passo = AGENCY_STEPS.IDENTIFICACAO;

  it("exige nome do responsável", () => {
    expect(blockerForStep(passo, com({ full_name: "  " }))).toMatch(/nome do responsável/i);
  });

  it("exige telefone válido", () => {
    expect(blockerForStep(passo, com({ phone: "31999" }))).toBeTruthy();
  });

  it("exige cidade", () => {
    expect(blockerForStep(passo, com({ city: "" }))).toMatch(/cidade/i);
  });
});

describe("Passo Empresa — os documentos do relato", () => {
  const passo = AGENCY_STEPS.EMPRESA;

  it("recusa o CNPJ 'sadasddas' que foi aprovado no teste", () => {
    expect(blockerForStep(passo, com({ cnpj: "sadasddas" }))).toBeTruthy();
  });

  it("recusa o CRECI-J 'dsadsad' que foi aprovado no teste", () => {
    expect(blockerForStep(passo, com({ creci_j: "dsadsad" }))).toBeTruthy();
  });

  it("recusa CNPJ com dígito verificador errado", () => {
    expect(blockerForStep(passo, com({ cnpj: "00.000.000/0001-99" }))).toBeTruthy();
  });

  it("recusa CNPJ com quantidade errada de dígitos", () => {
    expect(blockerForStep(passo, com({ cnpj: "123" }))).toBeTruthy();
  });

  it("exige nome da imobiliária, CNPJ, CRECI-J e endereço", () => {
    expect(blockerForStep(passo, com({ company_name: "" }))).toMatch(/nome da imobiliária/i);
    expect(blockerForStep(passo, com({ cnpj: "" }))).toMatch(/CNPJ/);
    expect(blockerForStep(passo, com({ creci_j: "" }))).toMatch(/CRECI-J/);
    expect(blockerForStep(passo, com({ address: "a" }))).toMatch(/endereço/i);
  });

  it("aceita o CNPJ tanto mascarado quanto só com dígitos", () => {
    expect(blockerForStep(passo, com({ cnpj: "00000000000191" }))).toBeNull();
    expect(blockerForStep(passo, com({ cnpj: CNPJ_VALIDO }))).toBeNull();
  });
});

describe("Passo Termos — os aceites", () => {
  const passo = AGENCY_STEPS.TERMOS;

  it("sem LGPD, bloqueia", () => {
    expect(blockerForStep(passo, com({ lgpd: false }))).toMatch(/LGPD/);
  });

  it("sem termos de uso, bloqueia", () => {
    expect(blockerForStep(passo, com({ terms: false }))).toMatch(/termos/i);
  });

  it("sem nenhum dos dois, bloqueia — o caso exato do relato", () => {
    expect(blockerForStep(passo, com({ lgpd: false, terms: false }))).toBeTruthy();
  });
});

describe("firstBlocker — o que o envio consulta", () => {
  it("recusa o cadastro do relato: documentos inválidos e nada aceito", () => {
    const doRelato = com({ cnpj: "sadasddas", creci_j: "dsadsad", lgpd: false, terms: false });
    const r = firstBlocker(doRelato);
    expect(r).not.toBeNull();
    // Aponta o passo da empresa, que é onde está a primeira pendência.
    expect(r!.step).toBe(AGENCY_STEPS.EMPRESA);
  });

  it("pega pendência de QUALQUER passo, não só do atual", () => {
    // Este é o ponto: os aceites estão no último passo, e o envio precisa
    // enxergar pendência dos anteriores mesmo estando lá.
    expect(firstBlocker(com({ full_name: "" }))!.step).toBe(AGENCY_STEPS.IDENTIFICACAO);
    expect(firstBlocker(com({ cnpj: "" }))!.step).toBe(AGENCY_STEPS.EMPRESA);
    expect(firstBlocker(com({ terms: false }))!.step).toBe(AGENCY_STEPS.TERMOS);
  });

  it("aponta sempre o PRIMEIRO passo com problema", () => {
    const varios = com({ full_name: "", cnpj: "", terms: false });
    expect(firstBlocker(varios)!.step).toBe(AGENCY_STEPS.IDENTIFICACAO);
  });

  it("sempre devolve mensagem junto do passo — nunca recusa em silêncio", () => {
    for (const quebrado of [
      com({ full_name: "" }),
      com({ phone: "1" }),
      com({ city: "" }),
      com({ company_name: "" }),
      com({ cnpj: "xxx" }),
      com({ creci_j: "xxx" }),
      com({ address: "" }),
      com({ lgpd: false }),
      com({ terms: false }),
    ]) {
      const r = firstBlocker(quebrado);
      expect(r).not.toBeNull();
      expect(r!.message.trim().length).toBeGreaterThan(10);
    }
  });
});

describe("Passo Documentos", () => {
  it("não bloqueia — o documento é opcional e pode vir depois", () => {
    expect(blockerForStep(AGENCY_STEPS.DOCUMENTOS, COMPLETO)).toBeNull();
  });
});
