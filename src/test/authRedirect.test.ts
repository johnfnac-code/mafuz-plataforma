import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";

/**
 * O módulo tira uma foto da URL na carga (erro de OAuth só chega em navegação
 * de página inteira). Por isso cada caso reimporta com `resetModules` depois de
 * posicionar a URL — importar uma vez só testaria sempre a mesma foto.
 */
const comUrl = async (url: string) => {
  window.history.replaceState({}, "", url);
  vi.resetModules();
  return await import("@/lib/authRedirect");
};

describe("authRedirect — destino pós-login", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("guarda e devolve o destino uma única vez", async () => {
    const { rememberPostLoginDest, consumePostLoginDest } = await comUrl("/login");
    rememberPostLoginDest("/anunciar");
    expect(consumePostLoginDest()).toBe("/anunciar");
    // Consumido: um retorno de login não pode reaproveitar o destino anterior.
    expect(consumePostLoginDest()).toBe("/painel");
  });

  it("cai no dashboard quando nada foi guardado", async () => {
    const { consumePostLoginDest } = await comUrl("/login");
    expect(consumePostLoginDest()).toBe("/painel");
  });

  it("recusa destino externo, inclusive protocol-relative", async () => {
    const { safeInternalPath, rememberPostLoginDest, consumePostLoginDest } = await comUrl("/login");
    expect(safeInternalPath("https://evil.com")).toBeNull();
    expect(safeInternalPath("//evil.com")).toBeNull();
    expect(safeInternalPath("/\\evil.com")).toBeNull();
    expect(safeInternalPath("/anunciar")).toBe("/anunciar");

    rememberPostLoginDest("//evil.com");
    expect(consumePostLoginDest()).toBe("/painel");
  });

  it("aponta o redirect do provedor para a rota fixa de callback", async () => {
    const { oauthRedirectTo, OAUTH_CALLBACK_PATH } = await comUrl("/login?redirect=/anunciar");
    // Fixo de propósito: é a única URL que precisa estar na allowlist do Supabase.
    expect(oauthRedirectTo()).toBe(`${window.location.origin}${OAUTH_CALLBACK_PATH}`);
    expect(oauthRedirectTo()).not.toContain("anunciar");
  });
});

describe("authRedirect — erro devolvido pelo provedor", () => {
  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it("lê erro da query", async () => {
    const { readAuthUrlError } = await comUrl("/?error=access_denied");
    expect(readAuthUrlError()).toBe("access_denied");
  });

  it("lê erro do hash, onde o fluxo implícito costuma deixá-lo", async () => {
    const { readAuthUrlError } = await comUrl("/#error=server_error&error_description=deu%20ruim");
    expect(readAuthUrlError()).toBe("deu ruim");
  });

  it("não vê erro quando o retorno traz a sessão", async () => {
    const { readAuthUrlError } = await comUrl("/auth/callback#access_token=abc&token_type=bearer");
    expect(readAuthUrlError()).toBeNull();
  });

  it("limpa a URL só quando havia erro — nunca com token no hash", async () => {
    const comErro = await comUrl("/?error=access_denied");
    comErro.clearAuthUrlError();
    expect(window.location.search).toBe("");

    const comToken = await comUrl("/auth/callback#access_token=abc");
    comToken.clearAuthUrlError();
    expect(window.location.hash).toContain("access_token=abc");
  });
});

describe("authRedirect — mensagens", () => {
  it("traduz as falhas que o usuário pode resolver sozinho", async () => {
    const { mapAuthError } = await comUrl("/");
    expect(mapAuthError("Unsupported provider: provider is not enabled")).toMatch(/indisponível/i);
    expect(mapAuthError("access_denied")).toMatch(/cancelou/i);
    expect(mapAuthError("requested path is invalid")).toMatch(/configuração/i);
    expect(mapAuthError("manual_linking_disabled")).toMatch(/vinculação/i);
    expect(mapAuthError("identity_already_exists")).toMatch(/já está vinculada/i);
  });

  it("devolve a mensagem crua quando não conhece o erro", async () => {
    const { mapAuthError } = await comUrl("/");
    expect(mapAuthError("algo muito específico")).toBe("algo muito específico");
  });
});
