import { describe, it, expect } from "vitest";
import { framePx, coverScale, clampOffset, cropRect } from "@/lib/cropGeometry";
import { BANNER_ASPECT } from "@/lib/agencyProfile";

describe("framePx — frame de recorte", () => {
  it("avatar quadrado mantém os 232px de sempre no desktop", () => {
    // Regressão: o cropper era exclusivo do avatar com CIRCLE = 232 fixo.
    // Generalizar para o banner não pode mudar o enquadramento da foto de perfil.
    expect(framePx(1, 1440)).toEqual({ w: 232, h: 232 });
  });

  it("faixa larga ganha frame maior — 232px de largura seriam finos demais em 4:1", () => {
    expect(framePx(BANNER_ASPECT, 1440)).toEqual({ w: 400, h: 100 });
  });

  it("respeita a proporção pedida em qualquer largura", () => {
    for (const width of [360, 768, 1440]) {
      const f = framePx(BANNER_ASPECT, width);
      expect(f.w / f.h).toBeCloseTo(BANNER_ASPECT, 6);
    }
  });

  it("encolhe no celular para o diálogo não estourar, com piso de 180px", () => {
    expect(framePx(BANNER_ASPECT, 360).w).toBe(240);
    expect(framePx(BANNER_ASPECT, 280).w).toBe(180);
  });

  it("proporção vertical usa a altura como lado maior", () => {
    expect(framePx(0.5, 1440)).toEqual({ w: 116, h: 232 });
  });
});

describe("coverScale — zoom 1 preenche o frame", () => {
  it("imagem larga demais é escalada pela altura", () => {
    // 4000×1000 num frame 400×100: os dois lados batem exatamente.
    expect(coverScale({ w: 4000, h: 1000 }, { w: 400, h: 100 })).toBeCloseTo(0.1, 6);
  });

  it("foto retrato num frame 4:1 é escalada pela largura, nunca deixando tarja", () => {
    const natural = { w: 1000, h: 2000 };
    const frame = { w: 400, h: 100 };
    const scale = coverScale(natural, frame);
    expect(natural.w * scale).toBeGreaterThanOrEqual(frame.w);
    expect(natural.h * scale).toBeGreaterThanOrEqual(frame.h);
  });
});

describe("clampOffset — arraste nunca abre buraco no frame", () => {
  const natural = { w: 2000, h: 1000 };
  const frame = { w: 400, h: 100 };

  it("limita o arraste à sobra da imagem fora do frame", () => {
    // cover = max(400/2000, 100/1000) = 0.2; no zoom 4 a imagem é exibida a
    // 1600×800, sobrando (1600-400)/2 = 600px na horizontal e (800-100)/2 = 350
    // na vertical. Arrastar além disso deixaria fundo à mostra.
    const eff = coverScale(natural, frame) * 4;
    expect(clampOffset({ x: 999, y: 999 }, natural, frame, eff)).toEqual({ x: 600, y: 350 });
    expect(clampOffset({ x: -999, y: -999 }, natural, frame, eff)).toEqual({ x: -600, y: -350 });
  });

  it("sem sobra, o offset é travado em zero em vez de expor fundo", () => {
    const eff = coverScale({ w: 400, h: 100 }, frame);
    expect(clampOffset({ x: 50, y: 50 }, { w: 400, h: 100 }, frame, eff)).toEqual({ x: 0, y: 0 });
  });
});

describe("cropRect — o que o preview mostra é o que o canvas exporta", () => {
  const natural = { w: 2000, h: 500 };
  const frame = { w: 400, h: 100 };

  it("sem arraste e no zoom 1, recorta a imagem inteira (mesma proporção)", () => {
    const eff = coverScale(natural, frame); // 0.2
    expect(cropRect(natural, frame, eff, { x: 0, y: 0 })).toEqual({
      sx: 0,
      sy: 0,
      sW: 2000,
      sH: 500,
    });
  });

  it("no zoom 2 recorta a metade central", () => {
    const eff = coverScale(natural, frame) * 2;
    const r = cropRect(natural, frame, eff, { x: 0, y: 0 });
    expect(r).toEqual({ sx: 500, sy: 125, sW: 1000, sH: 250 });
  });

  it("arrastar a imagem move a janela de recorte no sentido oposto", () => {
    const eff = coverScale(natural, frame) * 2;
    const centered = cropRect(natural, frame, eff, { x: 0, y: 0 });
    const dragged = cropRect(natural, frame, eff, { x: 40, y: 0 });
    // Puxar a imagem 40px para a direita mostra uma região mais à esquerda.
    expect(dragged.sx).toBeLessThan(centered.sx);
    expect(dragged.sW).toBe(centered.sW);
  });

  it("o recorte sempre sai na proporção do frame — é o contrato do WYSIWYG", () => {
    const eff = coverScale(natural, frame) * 1.7;
    const r = cropRect(natural, frame, eff, { x: 12, y: -5 });
    expect(r.sW / r.sH).toBeCloseTo(frame.w / frame.h, 6);
    expect(r.sW / r.sH).toBeCloseTo(BANNER_ASPECT, 6);
  });
});
