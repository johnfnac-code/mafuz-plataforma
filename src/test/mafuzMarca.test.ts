import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND, BRAND_AI_NAME, BRAND_INDEX_ACRONYM, MAFUZ_UNITS } from "@/lib/brand";
import { CONTACT } from "@/lib/contact";

/**
 * Invariantes da marca MAFUZ. Se algum destes quebrar, o site voltou a
 * carregar resquícios da base de origem ou o WhatsApp da Gabi mudou sem querer.
 */
describe("Marca MAFUZ", () => {
  it("WhatsApp oficial da Gabi em todos os botões", () => {
    expect(CONTACT.whatsappDigits).toBe("553131578732");
    expect(CONTACT.whatsappLink).toBe("https://wa.me/553131578732");
    expect(CONTACT.whatsappDisplay).toBe("+55 31 3157-8732");
  });

  it("domínio e nomes da marca", () => {
    expect(CONTACT.siteUrl).toBe("https://mafuzimoveisdeluxo.com");
    expect(BRAND.legalName).toBe("Mafuz Imóveis de Luxo");
    expect(BRAND_AI_NAME).toBe("Gabi IA");
    expect(BRAND_INDEX_ACRONYM).toBe("MFI");
  });

  it("três unidades com telefone", () => {
    expect(MAFUZ_UNITS.map((u) => u.name)).toEqual(["Vila da Serra", "Alphaville", "Lagoa Santa"]);
    for (const u of MAFUZ_UNITS) expect(u.phoneDigits).toMatch(/^5531\d{9}$/);
  });

  it("nenhum texto do código-fonte cita a marca de origem", () => {
    const proibidos = /White Stone|WHITE STONE|whitestone\.living|WS IA|Canal A\b|1\+3\+1|Grupo AALMAA/;
    const achados: string[] = [];
    const varrer = (dir: string) => {
      for (const nome of readdirSync(dir)) {
        const caminho = join(dir, nome);
        if (statSync(caminho).isDirectory()) {
          if (nome !== "test") varrer(caminho);
          continue;
        }
        if (!/\.(tsx?|css)$/.test(nome) || nome === "types.ts") continue;
        readFileSync(caminho, "utf8")
          .split("\n")
          .forEach((linha, i) => {
            const codigo = linha.trim();
            if (codigo.startsWith("//") || codigo.startsWith("*") || codigo.startsWith("/*") || codigo.startsWith("{/*")) return;
            if (proibidos.test(linha)) achados.push(`${caminho}:${i + 1}`);
          });
      }
    };
    varrer(join(process.cwd(), "src"));
    expect(achados).toEqual([]);
  });
});
