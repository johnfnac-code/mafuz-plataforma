/**
 * Item 106 — o aviso de lead/SLA nasce embaixo, também no celular.
 *
 * O `ToastViewport` do shadcn vem com `top-0` e só troca para `bottom-0` a
 * partir de `sm:`. No celular isso põe o aviso sobre a navbar — e, numa galeria
 * em tela cheia, sobre o botão de fechar. Os alertas que mais aparecem são os do
 * `useRealtimeLeadAlerts` ("Novo lead captado", "SLA em risco"): chegam sozinhos,
 * no meio do uso, exatamente quando a mão já está na tela.
 *
 * O teste olha as classes do viewport porque é ali que o bug morava, e uma
 * asserção sobre posição em jsdom (que não faz layout) não teria como ser feita
 * de outro jeito.
 */

import { describe, expect, it } from "vitest";
import { render, screen, act } from "@testing-library/react";

import { Toaster } from "@/components/ui/toaster";
import { toast } from "@/hooks/use-toast";

/** O Radix desenha o viewport como o `<ol>` dentro da região de notificações. */
const viewport = () => document.querySelector('[role="region"] > ol')!;

describe("ToastViewport", () => {
  it("está ancorado embaixo, sem exceção para telas pequenas", () => {
    render(<Toaster />);
    const classe = viewport().className;

    expect(classe).toContain("bottom-0");
    /* O que causou o item: `top-0` sem prefixo valia justamente no celular. */
    expect(classe).not.toMatch(/(^|\s)top-0(\s|$)/);
    expect(classe).not.toContain("sm:top-auto");
  });

  it("respeita a barra de gestos do iPhone", () => {
    render(<Toaster />);
    /* Sem isto o toast encosta em `bottom-0` e a parte de baixo dele — onde
       costuma ficar a ação — cai debaixo da barra de gestos, inalcançável. */
    expect(viewport().className).toContain("env(safe-area-inset-bottom)");
  });

  it("o aviso de SLA aparece dentro desse viewport", () => {
    render(<Toaster />);
    act(() => {
      toast({ title: "⚡ SLA em risco", description: 'Lead — estágio "new" excedeu 2h' });
    });

    const titulo = screen.getByText("⚡ SLA em risco");
    expect(viewport().contains(titulo)).toBe(true);
  });
});
