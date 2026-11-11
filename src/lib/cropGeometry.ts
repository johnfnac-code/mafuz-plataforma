// Geometria do editor de recorte (ImageCropper).
//
// Está separada do componente porque é o contrato entre o que o usuário vê no
// preview e o que sai no arquivo: preview e export usam ESTAS funções, então
// não há como um evoluir sem o outro. É também a única parte testável sem DOM.

export interface Size { w: number; h: number }
export interface Offset { x: number; y: number }

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// Dimensões do frame de recorte em px CSS, a partir da proporção (largura ÷
// altura) e do espaço disponível na janela. Recortes largos ganham um frame
// maior: uma faixa 4:1 dentro de 232px é fina demais para enquadrar.
export const framePx = (aspect: number, viewportWidth: number): Size => {
  const ideal = aspect >= 2 ? 400 : 232;
  const long = Math.max(180, Math.min(ideal, viewportWidth - 120));
  return aspect >= 1 ? { w: long, h: long / aspect } : { w: long * aspect, h: long };
};

// Escala em que a imagem cobre o frame inteiro (sem tarja) — o zoom 1.
export const coverScale = (natural: Size, frame: Size): number =>
  Math.max(frame.w / natural.w, frame.h / natural.h);

// Limita o arraste para que nunca sobre buraco entre a imagem e o frame.
export const clampOffset = (off: Offset, natural: Size, frame: Size, effScale: number): Offset => {
  const maxX = Math.max(0, (natural.w * effScale - frame.w) / 2);
  const maxY = Math.max(0, (natural.h * effScale - frame.h) / 2);
  return { x: clamp(off.x, -maxX, maxX), y: clamp(off.y, -maxY, maxY) };
};

// Retângulo da imagem original (em px da imagem) que está visível dentro do
// frame — os argumentos de origem do drawImage.
export const cropRect = (natural: Size, frame: Size, effScale: number, off: Offset) => {
  const sW = frame.w / effScale;
  const sH = frame.h / effScale;
  return {
    sx: natural.w / 2 - off.x / effScale - sW / 2,
    sy: natural.h / 2 - off.y / effScale - sH / 2,
    sW,
    sH,
  };
};
