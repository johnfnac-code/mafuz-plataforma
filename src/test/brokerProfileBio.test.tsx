/**
 * A biografia do corretor não tinha limite nenhum: um perfil de teste chegou a
 * 32.571 caracteres. O card da vitrine corta muito antes disso, então o excesso
 * não chega a ninguém — só engorda cada leitura do perfil.
 *
 * O teste cobre os dois lados do corte: o que se digita agora e o que já está
 * gravado (uma bio antiga de 32 mil não pode reabrir inteira, ou o primeiro
 * salvar seria recusado pelo maxLength sem explicação).
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

const BIO_LIMITE = 500;

/** Linha de broker_profiles devolvida pelo Supabase mockado. */
let brokerRow: Record<string, unknown> = {};

// Referência estável: o componente tem `useEffect(..., [user])`, e devolver um
// objeto novo a cada render faria a carga do perfil disparar em loop.
const USUARIO = { id: "corretor-1" };
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: USUARIO }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: brokerRow, error: null }) }),
      }),
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
  },
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import BrokerProfileEdit from "@/components/dashboard/BrokerProfileEdit";

const bioField = () => screen.getByPlaceholderText(/Conte um pouco sobre sua trajetória/);

describe("Biografia do corretor", () => {
  beforeEach(() => {
    brokerRow = { creci: "41880", creci_uf: "MG", bio: "" };
  });

  it("corta o que já estava gravado acima do limite", async () => {
    // Exatamente o caso do teste de mesa.
    brokerRow = { creci: "41880", creci_uf: "MG", bio: "a".repeat(32571) };
    render(<BrokerProfileEdit />);

    await waitFor(() => expect(bioField()).toBeInTheDocument());
    expect((bioField() as HTMLTextAreaElement).value).toHaveLength(BIO_LIMITE);
  });

  it("não deixa digitar além do limite", async () => {
    render(<BrokerProfileEdit />);
    await waitFor(() => expect(bioField()).toBeInTheDocument());

    fireEvent.change(bioField(), { target: { value: "x".repeat(9000) } });
    expect((bioField() as HTMLTextAreaElement).value).toHaveLength(BIO_LIMITE);
  });

  it("mostra o contador com o teto, não só o total digitado", async () => {
    render(<BrokerProfileEdit />);
    await waitFor(() => expect(bioField()).toBeInTheDocument());

    fireEvent.change(bioField(), { target: { value: "Corretor há 12 anos." } });
    expect(screen.getByText(`20/${BIO_LIMITE}`)).toBeInTheDocument();
  });

  it("declara o maxLength no próprio campo", async () => {
    render(<BrokerProfileEdit />);
    await waitFor(() => expect(bioField()).toBeInTheDocument());
    expect(bioField()).toHaveAttribute("maxlength", String(BIO_LIMITE));
  });
});

describe("CRECI no perfil do corretor", () => {
  beforeEach(() => {
    brokerRow = { creci: "41880", creci_uf: "MG", bio: "" };
  });

  it("aplica a mesma máscara do onboarding — é o número que o OCR confere", async () => {
    render(<BrokerProfileEdit />);
    const campo = await screen.findByPlaceholderText("123456");

    fireEvent.change(campo, { target: { value: "CRECI-MG 123123213213213" } });
    expect((campo as HTMLInputElement).value).toBe("123123");
  });
});
