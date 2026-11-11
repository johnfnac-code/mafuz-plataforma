import imageCompression from "browser-image-compression";

const DEFAULT_OPTIONS = {
  maxSizeMB: 1,
  maxWidthOrHeight: 2048,
  useWebWorker: true,
  fileType: "image/webp" as const,
};

// Formatos que os modelos de visão da OpenAI aceitam (usados por calculate-wsi v7.1
// e enhance-photo). AVIF/HEIC voltam como HTTP 400 — e uma única foto inválida
// derruba a análise INTEIRA do imóvel, não só aquela imagem.
const AI_SUPPORTED = ["image/jpeg", "image/png", "image/webp", "image/gif"];

// O caller monta a chave do storage a partir da extensão de `file.name`, então
// renomear junto evita gravar um conteúdo webp sob um nome `.avif`.
const withExtension = (file: File, mime: string): File => {
  const ext = mime.split("/")[1];
  if (file.name.toLowerCase().endsWith(`.${ext}`)) return file;
  const base = file.name.replace(/\.[^.]+$/, "") || "photo";
  return new File([file], `${base}.${ext}`, { type: mime });
};

export const compressImage = async (file: File): Promise<File> => {
  // Formato não suportado precisa ser re-encodado mesmo sendo pequeno: era assim
  // que AVIFs de ~45 KB escapavam do corte de tamanho e subiam intactos.
  const needsReencode = !AI_SUPPORTED.includes(file.type);
  if (file.size < 300 * 1024 && !needsReencode) return file;

  try {
    const compressed = await imageCompression(file, DEFAULT_OPTIONS);
    return withExtension(compressed, DEFAULT_OPTIONS.fileType);
  } catch {
    return file; // Fallback to original
  }
};
