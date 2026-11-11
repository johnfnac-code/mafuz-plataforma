// Consulta de CEP via ViaCEP (gratuito, sem API key) para auto-preencher
// estado, cidade, bairro e rua a partir do CEP digitado. Não joga exceção —
// retorna null quando o CEP é inválido/não encontrado ou a rede falha.

export interface CepResult {
  cep: string;
  street: string;       // logradouro
  neighborhood: string; // bairro
  city: string;         // localidade
  state: string;        // uf (2 letras)
}

export const maskCep = (v: string): string => {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

export const onlyDigits = (v: string): string => v.replace(/\D/g, "");

export async function lookupCep(cepRaw: string): Promise<CepResult | null> {
  const cep = onlyDigits(cepRaw);
  if (cep.length !== 8) return null;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    if (!res.ok) return null;
    const j = await res.json();
    if (j?.erro) return null;
    return {
      cep,
      street: j.logradouro || "",
      neighborhood: j.bairro || "",
      city: j.localidade || "",
      state: j.uf || "",
    };
  } catch {
    return null;
  }
}
