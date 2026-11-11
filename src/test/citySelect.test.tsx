/**
 * O seletor de cidade é a correção do campo mais quebrado do cadastro: um
 * `<select>` com "Belo Horizonte", "Nova Lima" e "Outra", em que "Outra" ia
 * gravada literalmente como cidade do usuário.
 *
 * O que estes testes protegem não é a aparência: é a garantia de que o valor
 * que sai do componente ou é um município do IBGE, ou é nada. Texto digitado e
 * não confirmado não pode virar cidade — foi assim que "Outra" virou dado.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import CitySelect from "@/components/CitySelect";
import type { City } from "@/lib/cities";

const digitar = (valor: string) => {
  const campo = screen.getByRole("combobox");
  fireEvent.focus(campo);
  fireEvent.change(campo, { target: { value: valor } });
  return campo;
};

describe("CitySelect", () => {
  let escolhida: City | null | undefined;
  const onChange = vi.fn((c: City | null) => { escolhida = c; });

  beforeEach(() => {
    escolhida = undefined;
    onChange.mockClear();
  });

  const montar = (props: Partial<React.ComponentProps<typeof CitySelect>> = {}) =>
    render(<CitySelect value="" onChange={onChange} {...props} />);

  it("sugere municípios reais a partir do que foi digitado", async () => {
    montar();
    await waitFor(() => expect(screen.getByRole("combobox")).not.toBeDisabled());

    digitar("florianop");
    await waitFor(() => {
      expect(screen.getByRole("option", { name: /Florianópolis/ })).toBeInTheDocument();
    });
  });

  it("entrega ao formulário a cidade com a UF ao clicar na sugestão", async () => {
    montar();
    await waitFor(() => expect(screen.getByRole("combobox")).not.toBeDisabled());

    digitar("belo horizonte");
    const opcao = await screen.findByRole("option", { name: /Belo Horizonte/ });
    fireEvent.mouseDown(opcao);

    expect(escolhida).toEqual({ name: "Belo Horizonte", uf: "MG" });
  });

  it("não oferece nada para um nome que não existe", async () => {
    montar();
    await waitFor(() => expect(screen.getByRole("combobox")).not.toBeDisabled());

    digitar("Belo Horizontr");
    await waitFor(() => {
      expect(screen.queryByRole("option")).not.toBeInTheDocument();
      expect(screen.getByText(/Nenhum município encontrado/)).toBeInTheDocument();
    });
  });

  it("digitar por cima de uma seleção a desfaz — o formulário não segue com a antiga", async () => {
    montar({ value: "Belo Horizonte", uf: "MG" });
    await waitFor(() => expect(screen.getByRole("combobox")).not.toBeDisabled());

    digitar("sao pa");
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("navega e confirma pelo teclado", async () => {
    montar();
    await waitFor(() => expect(screen.getByRole("combobox")).not.toBeDisabled());

    const campo = digitar("nova lima");
    await screen.findByRole("option", { name: /Nova Lima/ });
    fireEvent.keyDown(campo, { key: "Enter" });

    expect(escolhida).toEqual({ name: "Nova Lima", uf: "MG" });
  });

  it("exibe o valor já gravado sem precisar de nova escolha", async () => {
    montar({ value: "Manaus", uf: "AM" });
    await waitFor(() => {
      expect(screen.getByRole("combobox")).toHaveValue("Manaus — AM");
    });
  });

  it("trata o 'Outra' herdado do select antigo como cidade não informada", async () => {
    montar({ value: "Outra" });
    await waitFor(() => expect(screen.getByRole("combobox")).not.toBeDisabled());
    // Não resolve para município nenhum: o campo pede a cidade real.
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });
});
