// AWS Rekognition — cliente mínimo para as edge functions de verificação.
//
// Por que não um SDK: o SDK oficial da AWS é pesado demais para o runtime Deno
// das edge functions. Aqui só precisamos de duas chamadas (CompareFaces e
// DetectFaces) sobre o protocolo JSON 1.1, e a única parte não-trivial é a
// assinatura SigV4 — resolvida pelo aws4fetch, que tem alguns KB.
//
// IA generativa NÃO é usada em nenhum ponto deste arquivo: as políticas de uso
// de Gemini/OpenAI/Anthropic proíbem reconhecimento facial, e a acurácia delas
// para match de identidade não é auditável. Todo match biométrico sai daqui.
import { AwsClient } from "https://esm.sh/aws4fetch@1.0.20";

// Prefixo REKOGNITION_ em vez de AWS_ para não colidir com variáveis que o
// runtime possa reservar, e para deixar explícito o escopo da credencial:
// a IAM policy dessa chave só precisa de rekognition:CompareFaces e
// rekognition:DetectFaces.
const REGION = Deno.env.get("REKOGNITION_REGION") || "us-east-1";
const ACCESS_KEY_ID = Deno.env.get("REKOGNITION_ACCESS_KEY_ID");
const SECRET_ACCESS_KEY = Deno.env.get("REKOGNITION_SECRET_ACCESS_KEY");

export const rekognitionConfigured = () => Boolean(ACCESS_KEY_ID && SECRET_ACCESS_KEY);

/** Erro de negócio da verificação — a mensagem é segura para mostrar ao usuário. */
export class VerificationError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

let client: AwsClient | null = null;
const awsClient = () => {
  if (!rekognitionConfigured()) {
    throw new VerificationError(
      "Verificação biométrica indisponível no momento.",
      "rekognition_nao_configurado",
    );
  }
  client ??= new AwsClient({
    accessKeyId: ACCESS_KEY_ID!,
    secretAccessKey: SECRET_ACCESS_KEY!,
    region: REGION,
    service: "rekognition",
  });
  return client;
};

const call = async <T>(target: string, payload: unknown): Promise<T> => {
  const res = await awsClient().fetch(`https://rekognition.${REGION}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": `RekognitionService.${target}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text();
    // O tipo do erro vem no header x-amzn-ErrorType ou no campo __type do corpo.
    const awsType =
      res.headers.get("x-amzn-ErrorType")?.split(":")[0] ||
      (() => {
        try {
          return String(JSON.parse(body).__type || "").split("#").pop();
        } catch {
          return "";
        }
      })();

    // Os casos "a imagem não serve" são erros do usuário, não falhas nossas:
    // devolvemos texto acionável em vez de estourar um 500 genérico.
    if (awsType === "InvalidParameterException") {
      throw new VerificationError(
        "Não foi possível identificar um rosto na imagem. Refaça com o rosto centralizado e bem iluminado.",
        "rosto_nao_detectado",
      );
    }
    if (awsType === "ImageTooLargeException") {
      throw new VerificationError("A imagem é grande demais. Tente novamente.", "imagem_grande");
    }
    if (awsType === "InvalidImageFormatException") {
      throw new VerificationError("Formato de imagem não suportado. Use JPG ou PNG.", "formato_invalido");
    }
    throw new Error(`Rekognition ${target} falhou (${res.status} ${awsType}): ${body.slice(0, 300)}`);
  }

  return await res.json() as T;
};

// ---------------------------------------------------------------------------
// Conversão de imagem
// ---------------------------------------------------------------------------

/**
 * Bytes → base64. O caminho ingênuo (`String.fromCharCode(...bytes)`) estoura o
 * limite de argumentos da stack em imagens de poucos MB; por isso vai em blocos.
 */
export const bytesToBase64 = (bytes: Uint8Array): string => {
  const CHUNK = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
};

/** Aceita data URL ou base64 puro e devolve base64 puro, validando o tamanho. */
export const normalizeImageInput = (input: string, label: string): string => {
  const base64 = input.startsWith("data:") ? input.slice(input.indexOf(",") + 1) : input;
  if (!base64) {
    throw new VerificationError(`Imagem inválida (${label}).`, "imagem_invalida");
  }
  // Rekognition recusa imagens acima de 5 MB passadas como Bytes.
  const approxBytes = (base64.length * 3) / 4;
  if (approxBytes > 5 * 1024 * 1024) {
    throw new VerificationError(
      "A imagem ficou grande demais. Tente novamente com menos zoom.",
      "imagem_grande",
    );
  }
  return base64;
};

// ---------------------------------------------------------------------------
// CompareFaces
// ---------------------------------------------------------------------------

interface CompareFacesResponse {
  FaceMatches?: Array<{ Similarity: number }>;
  UnmatchedFaces?: unknown[];
  SourceImageFace?: { Confidence: number };
}

export interface FaceComparison {
  matched: boolean;
  similarity: number;   // 0..100 — 0 quando nenhum rosto bateu
}

/**
 * Compara o rosto de `sourceB64` com o de `targetB64`.
 *
 * `SimilarityThreshold` é passado baixo de propósito: queremos que a AWS devolva
 * a similaridade real mesmo quando abaixo do nosso corte, para registrar o valor
 * na trilha de auditoria. A decisão de aprovar é nossa, comparando com o
 * `threshold` — assim dá para calibrar o corte sem ficar cego aos quase-matches.
 */
export const compareFaces = async (
  sourceB64: string,
  targetB64: string,
  threshold: number,
): Promise<FaceComparison> => {
  const out = await call<CompareFacesResponse>("CompareFaces", {
    SourceImage: { Bytes: sourceB64 },
    TargetImage: { Bytes: targetB64 },
    SimilarityThreshold: 1,
    QualityFilter: "AUTO",
  });

  const best = (out.FaceMatches ?? []).reduce((max, m) => Math.max(max, m.Similarity ?? 0), 0);
  return { matched: best >= threshold, similarity: Number(best.toFixed(2)) };
};

// ---------------------------------------------------------------------------
// DetectFaces — usado no desafio de vivacidade
// ---------------------------------------------------------------------------

export interface DetectedFace {
  confidence: number;
  yaw: number;        // negativo = rosto virado para a esquerda do observador
  pitch: number;      // negativo = queixo para baixo
  roll: number;
  sharpness: number;
  brightness: number;
  eyesOpen: boolean;
  eyesOpenConfidence: number;
}

interface DetectFacesResponse {
  FaceDetails?: Array<{
    Confidence?: number;
    Pose?: { Yaw?: number; Pitch?: number; Roll?: number };
    Quality?: { Sharpness?: number; Brightness?: number };
    EyesOpen?: { Value?: boolean; Confidence?: number };
  }>;
}

/**
 * Detecta rostos e devolve pose/qualidade. Recusa quadros com zero ou mais de um
 * rosto: dois rostos no enquadramento abrem espaço para o clássico "segurar a
 * foto do corretor ao lado do próprio rosto".
 */
export const detectSingleFace = async (imageB64: string): Promise<DetectedFace> => {
  const out = await call<DetectFacesResponse>("DetectFaces", {
    Image: { Bytes: imageB64 },
    Attributes: ["ALL"],
  });

  const faces = out.FaceDetails ?? [];
  if (faces.length === 0) {
    throw new VerificationError(
      "Nenhum rosto detectado. Centralize o rosto na câmera e tente de novo.",
      "rosto_nao_detectado",
    );
  }
  if (faces.length > 1) {
    throw new VerificationError(
      "Mais de um rosto no enquadramento. Faça a verificação sozinho(a).",
      "multiplos_rostos",
    );
  }

  const f = faces[0];
  return {
    confidence: f.Confidence ?? 0,
    yaw: f.Pose?.Yaw ?? 0,
    pitch: f.Pose?.Pitch ?? 0,
    roll: f.Pose?.Roll ?? 0,
    sharpness: f.Quality?.Sharpness ?? 0,
    brightness: f.Quality?.Brightness ?? 0,
    eyesOpen: f.EyesOpen?.Value ?? false,
    eyesOpenConfidence: f.EyesOpen?.Confidence ?? 0,
  };
};
