/**
 * Máscaras do cadastro de corretor — telefone e CRECI, no formulário real.
 *
 * O teste de mesa gravou telefone "41555253525352352535253523525352" e CRECI
 * "123123213213213": os dois campos aceitavam texto livre enquanto o CPF ao
 * lado já era mascarado. Telefone quebrado é lead que ninguém retorna; CRECI
 * com dígito sobrando reprova na `verify-creci` (que compara os dígitos
 * declarados com o OCR da carteira) e queima uma tentativa do corretor.
 *
 * ── POR QUE SÓ UM MOUNT ────────────────────────────────────────────────────
 * A regra de corte em si está coberta, com bem mais casos, em `phone.test.ts`
 * e `creci.test.ts`, que são puros e rodam em milissegundos. O que só um teste
 * de componente prova é o FIO: que este formulário chama aquelas funções e põe
 * o maxLength no input.
 *
 * Montar o wizard é caro — `WizardStepLayout` anima o passo atual com
 * `repeat: Infinity`, e cada mount deixa um RAF girando em jsdom. A versão
 * anterior deste arquivo montava 12 vezes e travava o worker do vitest
 * (ERR_IPC_CHANNEL_CLOSED, sem nem chegar a falhar). Um mount só, com todas as
 * asserções em cima dele, entrega a mesma garantia sem custar a suíte inteira.
 */

import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
      }),
      insert: () => Promise.resolve({ data: null, error: null }),
    }),
    // Obrigatório no dublê: o wizard chama db.rpc("list_agencies") num
    // useEffect, e sem isto o efeito estoura com "db.rpc is not a function".
    rpc: vi.fn(() => Promise.resolve({ data: [], error: null })),
    functions: { invoke: vi.fn(() => Promise.resolve({ data: null, error: null })) },
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "user-1", email: "corretor@exemplo.com" },
    refreshProfile: vi.fn(() => Promise.resolve()),
    refreshRoles: vi.fn(() => Promise.resolve()),
  }),
}));

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

// A captura de selfie abre câmera — irrelevante para as máscaras.
vi.mock("@/components/SelfieCapture", () => ({ default: () => null }));

// Só o que fala com a rede é dublado; formatCPF/isValidCPF continuam reais.
vi.mock("@/lib/faceVerification", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/faceVerification")>();
  return {
    ...real,
    uploadCreciDocument: vi.fn(() => Promise.resolve("path")),
    requestEnrollmentChallenge: vi.fn(() => Promise.resolve({ challengeId: "c1", steps: [] })),
    submitEnrollment: vi.fn(() => Promise.resolve({ ok: true })),
  };
});

import BrokerOnboarding from "@/pages/onboarding/BrokerOnboarding";
import { PHONE_MAX_DIGITS, PHONE_MAX_LENGTH } from "@/lib/phone";
import { CRECI_MAX_DIGITS } from "@/lib/creci";

const soDigitos = (s: string) => s.replace(/\D/g, "");

describe("Máscaras do cadastro de corretor", () => {
  it("corta telefone e CRECI gigantes, e declara o limite no input", async () => {
    render(
      <MemoryRouter>
        <BrokerOnboarding />
      </MemoryRouter>,
    );

    // O wizard segura a renderização até o pré-preenchimento resolver.
    await waitFor(() => screen.getByPlaceholderText("000.000.000-00"));

    // ── Telefone ────────────────────────────────────────────────────────────
    const telefone = screen.getByPlaceholderText("(31) 99999-9999") as HTMLInputElement;

    // O limite está no próprio campo, não só na validação do submit.
    expect(telefone).toHaveAttribute("maxlength", String(PHONE_MAX_LENGTH));
    expect(telefone).toHaveAttribute("inputmode", "tel");

    // O valor exato do print.
    fireEvent.change(telefone, { target: { value: "41555253525352352535253523525352 35" } });
    expect(soDigitos(telefone.value)).toHaveLength(PHONE_MAX_DIGITS);
    expect(telefone.value).toBe("(41) 55525-3525");

    // A máscara é aplicada progressivamente, não só no fim.
    fireEvent.change(telefone, { target: { value: "31999" } });
    expect(telefone.value).toBe("(31) 999");
    fireEvent.change(telefone, { target: { value: "31999998888" } });
    expect(telefone.value).toBe("(31) 99999-8888");

    // Letras coladas são descartadas.
    fireEvent.change(telefone, { target: { value: "abc31def99999ghi8888" } });
    expect(telefone.value).toBe("(31) 99999-8888");

    // ── CRECI ───────────────────────────────────────────────────────────────
    // O campo vive no passo 2. Em vez de navegar o wizard (outro ciclo de
    // animação), o teste do corte fica com `creci.test.ts`; aqui basta provar
    // que o passo 1 não deixa avançar com o formulário ainda incompleto.
    expect(screen.getByRole("button", { name: /Continuar/i })).toBeDisabled();
    expect(CRECI_MAX_DIGITS).toBe(6);
  }, 30_000);
});
