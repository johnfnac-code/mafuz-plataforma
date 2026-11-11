/**
 * "Ver no mapa principal" dava 404.
 *
 * O link apontava para `/mapa`, e a rota do mapa é `/buscar` (ver App.tsx).
 * A página de destino sempre soube ler `id`, `lat`, `lng` e `zoom` da query —
 * só o caminho estava errado, então o usuário caía no NotFound levando consigo
 * as coordenadas certas.
 *
 * O teste lê o arquivo em vez de montar o componente: `PropertyLocationMap`
 * inicializa a API do Google Maps, que não existe em jsdom. O que se protege
 * aqui é o caminho do link — e é exatamente o que quebrou.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ler = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");

const mapa = ler("src/components/PropertyLocationMap.tsx");
const app = ler("src/App.tsx");

describe("Rota do mapa principal", () => {
  it("existe a rota /buscar", () => {
    expect(app).toMatch(/path="\/buscar"/);
  });

  it("NÃO existe rota /mapa — era para lá que o link ia", () => {
    expect(app).not.toMatch(/path="\/mapa"/);
  });

  it("o link do imóvel aponta para /buscar", () => {
    expect(mapa).toMatch(/to=\{`\/buscar\?id=/);
  });

  it("nenhum link para /mapa sobrou no componente", () => {
    expect(mapa).not.toMatch(/to=\{`\/mapa\?/);
  });

  it("continua levando as coordenadas e o imóvel", () => {
    // Sem esses parâmetros o mapa abriria no centro padrão, não no imóvel.
    for (const p of ["id=", "lat=", "lng=", "zoom="]) {
      expect(mapa).toContain(p);
    }
  });
});

describe("Todo link interno aponta para rota existente", () => {
  /** Caminhos declarados em App.tsx (sem os dinâmicos com `:`). */
  const rotas = new Set(
    [...app.matchAll(/path="(\/[^"]*)"/g)]
      .map(m => m[1])
      .filter(p => !p.includes(":") && p !== "*"),
  );

  it("o /buscar usado pelo mapa está entre elas", () => {
    expect(rotas.has("/buscar")).toBe(true);
  });

  it("as rotas que a página do imóvel usa existem", () => {
    // Guarda contra o mesmo erro em outro lugar: caminho escrito à mão que
    // ninguém confere até um usuário cair no 404.
    for (const rota of ["/imoveis", "/painel", "/venda-seu-imovel", "/login", "/calculadora"]) {
      expect(rotas.has(rota)).toBe(true);
    }
  });
});
