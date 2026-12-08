/**
 * Mensagem ao usuário quando o aprimoramento de foto falha.
 *
 * Antes da W01, `enhanceWithAI` tratava toda falha com `return file`: a foto
 * voltava sem aprimorar e ninguém sabia por quê. Isso era tolerável enquanto a
 * única falha possível era erro do provedor. Com a trava de gasto passou a
 * existir uma falha ESPERADA e explicável — o teto diário da conta — e devolver
 * a foto em silêncio nesse caso leria como defeito.
 *
 * Função pura: recebe o corpo já desserializado da resposta da edge function.
 */

export interface CorpoDeErroDoEnhance {
  error?: string;
  reason?: string;
  message?: string;
  used?: number;
  limit?: number | null;
}

export const mensagemDeFalhaDoEnhance = (corpo: CorpoDeErroDoEnhance | null): string => {
  if (!corpo) return "Não foi possível aprimorar a foto. Ela foi enviada como está.";

  switch (corpo.error) {
    case "quota_excedida":
      if (corpo.reason === "quota_nao_cadastrada") {
        return "O aprimoramento está sem limite configurado. Avise a administração.";
      }
      return typeof corpo.limit === "number"
        ? `Você atingiu o limite de ${corpo.limit} aprimoramentos por dia. As fotos foram enviadas sem aprimorar.`
        : "Limite diário de aprimoramentos atingido. As fotos foram enviadas sem aprimorar.";

    case "nao_autenticado":
      return "Entre na sua conta para aprimorar fotos.";

    case "fonte_de_imagem_invalida":
      return corpo.reason === "imagem_grande_demais"
        ? "A foto é grande demais para aprimorar. Envie uma versão menor."
        : "Esta foto não pôde ser lida para aprimoramento.";

    case "openai_api_error":
      return "O serviço de aprimoramento está instável. A foto foi enviada como está.";

    default:
      return corpo.message ?? "Não foi possível aprimorar a foto. Ela foi enviada como está.";
  }
};

/**
 * Lê o corpo de um erro do `functions.invoke`.
 *
 * O supabase-js embrulha o não-2xx num FunctionsHttpError e guarda a resposta
 * em `context` — o JSON só sai de lá. Qualquer falha na leitura devolve null, e
 * o chamador cai na mensagem genérica.
 */
export const corpoDoErroDoInvoke = async (
  erro: unknown,
): Promise<CorpoDeErroDoEnhance | null> => {
  const ctx = (erro as { context?: unknown })?.context;
  if (!ctx || typeof (ctx as Response).json !== "function") return null;
  try {
    return (await (ctx as Response).json()) as CorpoDeErroDoEnhance;
  } catch {
    return null;
  }
};
